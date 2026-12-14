/* ============================================================
   arcade_slot.js — パチ屋「ルミナスセブン」棟の台・経済・入口
   ------------------------------------------------------------
   パチ屋棟（ワールド左1280）に1列5台×10列で設置された複数台。
   1〜2列目=ルミナスセブン10台（slot1〜10）、3〜4列目=まじょさば
   アニメスロット10台（majo1〜10）、5〜10列目=空き列（近日導入）。
   既存 slot1〜5・majo1〜5 は同id継続でセッション保持。
   台ごとに設定（1〜6）が割り当てられ、日付シードで日毎に更新
   される（全端末で同じ配置）。設定は直接表示せず、データ
   カウンター（総回転・BIG/REG・差枚）と示唆で読ませる。

   遊戯画面は機種ごとの本体HTML（ジャグラー系=元の slot.html
   そのもの／まじょさば=majosaba_slot.html）を全画面オーバーレイ
   に埋め込んで使う。簡易リールの再実装はしない（v228で廃止）。
   台番号・設定・データ・メダル財布は URL パラメータ＋共有
   localStorage で引き継ぐ（まじょさばも同じ受け渡し方式）:
     - 設定: arcade_slot.js が日替わり抽選し ?setting= で注入
     - データ: 決定的な初期値（base）を ?base= で渡し、自分の
       実績デルタは pw_slot_day_stats_v1 に slot.html 側が書く
     - 財布: pw_slot_medals_v1 を両者が単一財布として使う
     - セッション（ボーナス/フラグ保持）: slot.html 側が
       pw_slot_sessions_v1 に台ごとに保存する
     - 離席: slot.html から postMessage で親へ通知し、フロアの
       同じ台の前に戻る（戻る導線は1つ）

   メダル経済（本物の流れ）:
     共通コイン → メダル購入（20コイン=1メダル、1枚単位）
     → 遊戯（ベット・払い出しはメダル）
     → カウンターで換金（1メダル=20コイン、端数なし）
     → 景品交換（メダルでのみ買える限定景品）
   メダル単価は20コイン=1メダル（2026-12-14 本人訂正。v234の
   「メダル1枚=20円・共通コイン1枚=200円換算」は誤解釈で、
   円換算表示は全廃した）。既存のメダル残高・共通コイン残高の
   枚数は減らさない（メダルの実質価値が上がる方向なので補填
   不要）。景品価格はメダル建てのまま据え置き（メダル収入=
   スロット払出との比は不変のため）。典型プレイ報酬約64コイン
   ≒メダル約3枚分で、3枚掛け1G=60コイン相当の経済感。

   保存: pw_slot_medals_v1 / pw_slot_sessions_v1 /
         pw_slot_day_stats_v1（いずれもクラウド同期対象キー）
   公開 API: window.PWArcadeSlot

   ── スロット観戦リアルタイム化（2026-12-13 本人指示） ──
   他プレイヤーが打っている台をリアルタイム観戦できる。映像配信
   ではなく操作・状態の中継で観戦者端末に再現する既存方式
   （Cloudflare Workers+Durable Objects）に載せる:
   - 台ごとに machineId='slot:<unitId>' で着席・観戦する
     （代表エントリ 'slot' は一覧・戦績・オフラインNPC観戦用）。
   - 遊戯中: 本体iframe → postMessage {type:'pwslot-state', state}
     をこのラッパーが検証・間引きして net.sendGameState() で中継。
     観戦者がいない間は送らない（観戦者数 spec_count で判定）。
   - 観戦中: このラッパーの観戦オーバーレイが状態からリール・
     ランプ・液晶・CREDIT/WIN/BET・ボーナス/ATを再現描画する。
   - 観戦ON/OFFはプレイヤー切替（デフォルトON、pw_slot_spec_on_v1
     に保存）。観戦者数は遊戯画面上のチップに常時表示。
   - 遅延・切断時は「再接続中」表示、復帰時はサーバーの直近
     スナップショット＋再送で状態復元。台が空いたら観戦画面から
     そのまま着席できる。ゲスト観戦可。オンラインNPCなし維持
     （NPC観戦はオフラインの既存シミュレーションのみ）。
   本体側の最小フック仕様は下の「観戦プロトコル」コメント参照。
   ============================================================ */
(function () {
  'use strict';
  var root = (typeof window !== 'undefined') ? window : globalThis;
  if (root.PWArcadeSlot) return;

  /* ---------------- 定数 ---------------- */
  var MEDAL_KEY = 'pw_slot_medals_v1';
  var BALL_KEY = 'pw_pachinko_balls_v1'; /* パチンコ玉財布（1玉=4コイン） */
  var DAY_STATS_KEY = 'pw_slot_day_stats_v1';
  var SESSION_KEY = 'pw_slot_sessions_v1';
  var UNITS = (root.PW_ARCADE_SLOT_UNITS || []).slice();
  var MODELS = root.PW_ARCADE_SLOT_MODELS || {};
  var ROWS = (root.PW_ARCADE_ROWS || root.PW_ARCADE_ISLANDS || []).slice();
  var COUNTER_POS = root.PW_ARCADE_SLOT_COUNTER || { x: 2540, y: 1471 };
  var COUNTERS = root.PW_ARCADE_COUNTERS || { slot: COUNTER_POS, pachinko: { x: 1100, y: 1471 } };

  /* 抽選スペック（slot.html と同一の公表スペック準拠値。
     ここではデータカウンター初期値と示唆の生成にだけ使う。
     遊戯の抽選そのものは slot.html 側が実行する） */
  var DENOM = 65536;
  var GRAPE_W  = [9450, 9450, 9450, 9450, 9450, 9975];
  var BIG_W    = [240, 243, 243, 253, 253, 257];
  var REG_W    = [149, 164, 198, 208, 257, 257];
  /* 機械割の目安（データカウンター初期値の生成用） */
  var PAYOUT_RATE = [0.97, 0.98, 0.99, 1.028, 1.053, 1.094];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  /* ---------------- 廃止台のデータ移行（v232 10列化） ----------------
     旧12台（ルミナス6＋ミッドナイト6）→ 新10台（各5台）。
     slot1〜5 は同idでそのまま継続。廃止台 slot6・slot7〜12 の
     セッション（クレジット／ボーナス・フラグ保持）は、空いている
     残存ジャグラー台へ丸ごと移す。移し先が無ければクレジット分を
     メダル財布へ返して消す（メダルを失わせない）。
     当日実績デルタ（day stats）の廃止台分は、他台へ混ぜると
     データカウンターが歪むため破棄する（財布・セッションは保持）。
     冪等: 移行後は廃止キーが消えるので二重実行しても何も起きない。 */
  function migrateRetiredUnits() {
    try {
      if (!root.localStorage) return;
      var alive = {};
      UNITS.forEach(function (u) { alive[u.id] = u; });
      var rawS = root.localStorage.getItem(SESSION_KEY);
      var sessions = rawS ? JSON.parse(rawS) : null;
      if (sessions && typeof sessions === 'object') {
        var targets = UNITS.filter(function (u) { return u.model === 'luminous'; });
        var changed = false;
        Object.keys(sessions).forEach(function (id) {
          if (alive[id]) return;
          var sess = sessions[id];
          delete sessions[id];
          changed = true;
          if (!sess || typeof sess !== 'object') return;
          var meaningful = (sess.credit > 0) || sess.heldBonus || sess.inBonus || sess.lampOn;
          if (!meaningful) return;
          var dest = targets.filter(function (u) {
            var cur = sessions[u.id];
            return !cur || !(cur.credit > 0 || cur.heldBonus || cur.inBonus || cur.lampOn);
          })[0];
          if (dest) {
            sessions[dest.id] = sess;
          } else if (sess.credit > 0) {
            var rawM = root.localStorage.getItem(MEDAL_KEY);
            var wallet = rawM ? JSON.parse(rawM) : null;
            var have = wallet && typeof wallet.medals === 'number' ? wallet.medals : 0;
            root.localStorage.setItem(MEDAL_KEY, JSON.stringify({ medals: have + Math.floor(sess.credit) }));
          }
        });
        if (changed) root.localStorage.setItem(SESSION_KEY, JSON.stringify(sessions));
      }
      var rawD = root.localStorage.getItem(DAY_STATS_KEY);
      var ds = rawD ? JSON.parse(rawD) : null;
      if (ds && ds.units && typeof ds.units === 'object') {
        var changedD = false;
        Object.keys(ds.units).forEach(function (id) {
          if (!alive[id]) { delete ds.units[id]; changedD = true; }
        });
        if (changedD) root.localStorage.setItem(DAY_STATS_KEY, JSON.stringify(ds));
      }
    } catch (e) {}
  }
  migrateRetiredUnits();

  /* ---------------- 日替わり設定＋データカウンター ----------------
     設定は機種ごとに日付シードでシャッフルして割り当てる
     （全端末で同じ配置・日替わり）。各機種10台（2列）では
     設定の内訳を [1,2,2,3,3,4,4,5,5,6] とし、設定6は毎日必ず
     1台、高設定（4〜6）は4台入れる。5台以下では従来通り
     1〜6から抽選し設定6を保証する。カウンター初期値も同じ
     シードで決定的に生成し、全端末で同じ数字が見える。 */
  function settingsForDate(dateStr) {
    var map = {};
    var byModel = {};
    UNITS.forEach(function (u) {
      if (u.kind === 'pachinko') return; /* パチンコは設定なし（データカウンターのみ） */
      var m = u.model || 'luminous';
      (byModel[m] = byModel[m] || []).push(u);
    });
    Object.keys(byModel).forEach(function (model) {
      var seedKey = model === 'luminous'
        ? 'pw-slot-settings:' + dateStr
        : 'pw-slot-settings:' + dateStr + ':' + model;
      var rng = mulberry32(hashStr(seedKey));
      var n = byModel[model].length;
      /* 10台: 内訳固定でシャッフル。6台以下: 1〜6から抽選（従来） */
      var arr = n > 6
        ? [1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 2, 3, 4, 5, 6].slice(0, n)
        : [1, 2, 3, 4, 5, 6];
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(rng() * (i + 1));
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      var picked = arr.slice(0, Math.min(n, arr.length));
      if (n >= 2 && picked.indexOf(6) < 0) {
        picked[picked.length - 1] = 6; // 設定6は毎日必ず1台
      }
      byModel[model].forEach(function (u, i) { map[u.id] = picked[i % picked.length]; });
    });
    return map;
  }
  function baseStatsForDate(dateStr, unitId, setting) {
    var rng = mulberry32(hashStr('pw-slot-stats:' + dateStr + ':' + unitId));
    var games = 600 + Math.floor(rng() * 3600);
    var s = setting - 1;
    function count(w) {
      var mean = games * w / DENOM;
      var sd = Math.sqrt(Math.max(1, mean));
      return Math.max(0, Math.round(mean + (rng() * 2 - 1) * sd * 1.4));
    }
    var big = count(BIG_W[s]);
    var reg = count(REG_W[s]);
    var diff = Math.round(games * 3 * (PAYOUT_RATE[s] - 1) + (rng() * 2 - 1) * 420);
    /* 遊戯画面（slot.html）の台データ表示に必要な補助項目も
       決定的に生成して base として渡す */
    var bonus = big + reg;
    var cur = bonus > 0 ? Math.floor(rng() * Math.min(900, games / bonus * 1.6)) : Math.floor(rng() * 600);
    var grape = Math.round(games * GRAPE_W[s] / DENOM * (0.92 + rng() * 0.16));
    var cherry = Math.round(games * 1986 / DENOM * (0.9 + rng() * 0.2));
    return { games: games, big: big, reg: reg, diff: diff, cur: cur, grape: grape, cherry: cherry };
  }
  /* データから高設定（4〜6）の可能性を推定する示唆。
     BIG/REG回数の尤度を各設定で計算する簡易ベイズ推定
     （設定判別ツールの考え方を翻案。断定はしない）。 */
  function hintFor(stats) {
    if (!stats || stats.games < 300) return { label: 'データ不足', level: 0, pHigh: 0.5 };
    var logL = [];
    for (var s = 0; s < 6; s++) {
      var pb = BIG_W[s] / DENOM, pr = REG_W[s] / DENOM;
      var ll = stats.big * Math.log(pb) + (stats.games - stats.big) * Math.log(1 - pb)
             + stats.reg * Math.log(pr) + (stats.games - stats.reg) * Math.log(1 - pr);
      logL.push(ll);
    }
    var mx = Math.max.apply(null, logL);
    var ex = logL.map(function (v) { return Math.exp(v - mx); });
    var sum = ex.reduce(function (a, b) { return a + b; }, 0);
    var pHigh = (ex[3] + ex[4] + ex[5]) / sum;
    var level = pHigh >= 0.65 ? 3 : pHigh >= 0.48 ? 2 : pHigh >= 0.32 ? 1 : 0;
    var label = ['高設定の可能性 低', '高設定の可能性 やや低', '高設定の可能性 中', '高設定の可能性 高'][level];
    return { label: label, level: level, pHigh: pHigh };
  }

  /* 自分の今日の実績（台ごと）。書くのは遊戯画面（slot.html）側で、
     ここでは初期値に足して表示するだけ。 */
  function loadDayStats() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(DAY_STATS_KEY);
      var p = raw ? JSON.parse(raw) : null;
      if (p && p.date === todayStr() && p.units) return p;
    } catch (e) {}
    return { date: todayStr(), units: {} };
  }
  /* パチンコのデータカウンター初期値（設定なし・決定的生成で全端末同じ）。
     総回転・大当たり回数・現在回転・差玉。 */
  function basePachiStatsForDate(dateStr, unitId) {
    var rng = mulberry32(hashStr('pw-pachi-stats:' + dateStr + ':' + unitId));
    var games = 800 + Math.floor(rng() * 3200);
    var big = Math.max(0, Math.round(games / 320 + (rng() * 2 - 1) * 2.2));
    var cur = Math.floor(rng() * 700);
    var diff = Math.round((rng() * 2 - 1) * 9000 + big * 420 - games * 1.1);
    return { games: games, big: big, reg: 0, diff: diff, cur: cur, grape: 0, cherry: 0 };
  }
  function unitsInfo(dateStr) {
    dateStr = dateStr || todayStr();
    var settings = settingsForDate(dateStr);
    var ds = dateStr === todayStr() ? loadDayStats() : { units: {} };
    return UNITS.map(function (u) {
      var isPachi = u.kind === 'pachinko';
      var setting = isPachi ? null : settings[u.id];
      var base = isPachi ? basePachiStatsForDate(dateStr, u.id)
        : baseStatsForDate(dateStr, u.id, setting);
      var mine = ds.units[u.id] || {};
      var stats = {
        games: base.games + (mine.games || 0), big: base.big + (mine.big || 0),
        reg: base.reg + (mine.reg || 0), diff: base.diff + (mine.diff || 0),
        cur: mine.cur != null ? mine.cur : base.cur,
        grape: base.grape + (mine.grape || 0), cherry: base.cherry + (mine.cherry || 0)
      };
      var model = MODELS[u.model] || {};
      return {
        id: u.id, no: u.no, name: u.name, model: u.model, island: u.island,
        kind: u.kind || 'slot', zone: u.zone || 'slot',
        row: u.row, face: u.face, x: u.x, y: u.y,
        page: model.page || 'slot.html', genre: model.genre || '', emoji: model.emoji || '🎰',
        setting: setting, base: base, stats: stats,
        /* 示唆はジャグラー系のBIG/REG尤度。アニメスロットには
           当てはまらないので「新台」表示に留める。パチンコは設定なし */
        hint: isPachi
          ? { label: '🩵 パチンコ', level: 2, pHigh: 0.5 }
          : u.model === 'majosaba'
          ? { label: '✨ 新台', level: 2, pHigh: 0.5 }
          : hintFor(stats)
      };
    });
  }

  /* ---------------- メダル経済 ---------------- */
  function loadMedals() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(MEDAL_KEY);
      var p = raw ? JSON.parse(raw) : null;
      if (p && typeof p.medals === 'number') return Math.max(0, Math.floor(p.medals));
    } catch (e) {}
    return 0;
  }
  function saveMedals(n) {
    try { if (root.localStorage) root.localStorage.setItem(MEDAL_KEY, JSON.stringify({ medals: Math.max(0, Math.floor(n)) })); } catch (e) {}
  }
  var medalListeners = [];
  function medals() { return loadMedals(); }
  function setMedals(n) {
    saveMedals(n);
    medalListeners.forEach(function (cb) { try { cb(loadMedals()); } catch (e) {} });
    refreshAllBalances();
  }
  /* メダル単価: 20コイン=1メダル（2026-12-14 本人訂正）。
     購入・換金とも1メダル単位で端数なし。既存残高の枚数は不変。 */
  var COINS_PER_MEDAL = 20;
  /* メダル購入: 20コイン=1メダル（20の倍数でない分は使わない） */
  function buyMedals(coins) {
    coins = Math.floor(Number(coins) || 0);
    var got = Math.floor(coins / COINS_PER_MEDAL);
    if (got <= 0) return { ok: false, reason: 'amount' };
    var spent = got * COINS_PER_MEDAL;
    if (!root.PWCurrency || !root.PWCurrency.spend(spent, 'メダル購入')) {
      return { ok: false, reason: 'coins' };
    }
    setMedals(loadMedals() + got);
    return { ok: true, medals: loadMedals(), got: got, spent: spent };
  }
  /* 換金: 1メダル=20コイン（1枚単位・端数なし） */
  function cashOut(medalAmount) {
    var have = loadMedals();
    var want = medalAmount == null ? have : Math.min(have, Math.floor(Number(medalAmount) || 0));
    if (want <= 0) return { ok: false, reason: 'amount', medals: have };
    var gotCoins = want * COINS_PER_MEDAL;
    setMedals(have - want);
    if (root.PWCurrency) root.PWCurrency.earn(gotCoins, 'メダル換金');
    return { ok: true, coins: gotCoins, medals: loadMedals(), used: want };
  }

  /* ---------------- パチンコ玉経済 ----------------
     1玉=4コイン。購入・換金とも1玉単位・端数なし。円表示禁止。
     景品の玉払いは 1メダル=20コイン=5玉 の同価値換算
     （既存景品のメダル建て価格は据え置き）。既存のコイン/メダル
     残高は減らさない（玉財布は新規キーで0から）。 */
  var COINS_PER_BALL = 4;
  var BALLS_PER_MEDAL = COINS_PER_MEDAL / COINS_PER_BALL; // 5
  function loadBalls() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(BALL_KEY);
      var p = raw ? JSON.parse(raw) : null;
      if (p && typeof p.balls === 'number') return Math.max(0, Math.floor(p.balls));
      if (typeof p === 'number') return Math.max(0, Math.floor(p));
    } catch (e) {}
    return 0;
  }
  function saveBalls(n) {
    /* 本体 pachinko.html と共有するため数値文字列で保存する
       （読み込みは旧JSON形式 {balls:n} も許容） */
    try { if (root.localStorage) root.localStorage.setItem(BALL_KEY, String(Math.max(0, Math.floor(n)))); } catch (e) {}
  }
  var ballListeners = [];
  function balls() { return loadBalls(); }
  function setBalls(n) {
    saveBalls(n);
    ballListeners.forEach(function (cb) { try { cb(loadBalls()); } catch (e) {} });
    refreshAllBalances();
  }
  function buyBalls(coins) {
    coins = Math.floor(Number(coins) || 0);
    var got = Math.floor(coins / COINS_PER_BALL);
    if (got <= 0) return { ok: false, reason: 'amount' };
    var spent = got * COINS_PER_BALL;
    if (!root.PWCurrency || !root.PWCurrency.spend(spent, 'パチンコ玉購入')) {
      return { ok: false, reason: 'coins' };
    }
    setBalls(loadBalls() + got);
    return { ok: true, balls: loadBalls(), got: got, spent: spent };
  }
  function cashOutBalls(ballAmount) {
    var have = loadBalls();
    var want = ballAmount == null ? have : Math.min(have, Math.floor(Number(ballAmount) || 0));
    if (want <= 0) return { ok: false, reason: 'amount', balls: have };
    var gotCoins = want * COINS_PER_BALL;
    setBalls(have - want);
    if (root.PWCurrency) root.PWCurrency.earn(gotCoins, 'パチンコ玉換金');
    return { ok: true, coins: gotCoins, balls: loadBalls(), used: want };
  }

  /* ---------------- フック（arcade.html から注入） ---------------- */
  var hooks = {
    sfx: function () {}, toast: function () {}, closeSheets: function () {},
    refreshCoinPill: function () {}, equipPrize: function () {},
    warpTo: function () {}, getSlotSeat: function () { return null; },
    spectateSlot: function () {}, onSeatUnit: function () {}, onLeaveUnit: function () {},
    net: null, /* arcade.html が net アダプタを注入（着席・観戦・中継） */
  };
  function net() { return hooks.net || null; }
  function machineIdForUnit(unitId) { return 'slot:' + unitId; }
  function unitIdFromMachine(machineId) {
    return (typeof machineId === 'string' && machineId.indexOf('slot:') === 0)
      ? machineId.slice(5) : null;
  }
  /* 台の着席状況。オンラインは実プレイヤーのみ（NPCは net 側で遮断済み）、
     オフラインはNPC着席台も占有として扱う（同じ席に座れない排他）。 */
  function unitSeat(unitId) {
    var n = net();
    var s = n && n.seats ? n.seats()[machineIdForUnit(unitId)] : null;
    var occ = s ? (s.occupants || []).slice() : [];
    var others = occ.filter(function (id) { return id !== 'me'; });
    var name = null;
    if (others.length && n && n.players) {
      var ps = n.players();
      Object.keys(ps).forEach(function (k) { if (ps[k].id === others[0]) name = ps[k].name; });
    }
    return { occupied: others.length > 0, mine: occ.indexOf('me') >= 0,
             npc: others.length > 0 && String(others[0]).indexOf('npc-') === 0,
             held: !!(s && s.held),
             spectators: s ? (s.spectators || 0) : 0, specOff: !!(s && s.specOff),
             occupantName: name };
  }
  function setHooks(h) { Object.assign(hooks, h || {}); }

  /* ---------------- UI（台一覧・カウンター） ---------------- */
  var CSS = [
    '.pwslot-ov{position:fixed;inset:0;z-index:70;display:none;align-items:flex-end;justify-content:center;',
    'background:rgba(4,6,18,.62);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);',
    '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;',
    'font-family:"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif;color:#eef2ff}',
    '.pwslot-ov.show{display:flex}',
    '.pwslot-panel{width:min(580px,100%);max-height:calc(100dvh - 40px);overflow-y:auto;overscroll-behavior:contain;',
    'background:linear-gradient(180deg,#2b0f14,#160608);border:1px solid rgba(251,191,36,.5);border-bottom:none;',
    'border-radius:24px 24px 0 0;padding:10px 16px calc(16px + env(safe-area-inset-bottom));',
    'box-shadow:0 -16px 48px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.22)}',
    '.pwslot-panel::before{content:"";display:block;width:46px;height:5px;border-radius:99px;background:rgba(255,255,255,.35);margin:2px auto 10px}',
    '.pwslot-head{display:flex;align-items:center;gap:9px}',
    '.pwslot-title{font-size:19px;font-weight:900;letter-spacing:.02em}',
    '.pwslot-sub{font-size:12.5px;color:#fcd9a8;font-weight:700;line-height:1.55;margin-top:3px}',
    '.pwslot-x{margin-left:auto;width:44px;height:44px;flex:none;border-radius:50%;border:1px solid rgba(255,255,255,.3);',
    'background:rgba(255,255,255,.08);color:#fff;font-size:16px;cursor:pointer}',
    '.pwslot-bal{display:flex;gap:8px;flex-wrap:wrap;margin:11px 0}',
    '.pwslot-bal .b{flex:1;min-width:130px;background:rgba(0,0,0,.38);border:1px solid rgba(251,191,36,.4);',
    'border-radius:14px;padding:8px 12px;font-weight:900;font-size:15px;font-variant-numeric:tabular-nums}',
    '.pwslot-bal .b small{display:block;font-size:10.5px;color:#fcd34d;font-weight:800;letter-spacing:.06em}',
    '.pwslot-island{font-size:13px;font-weight:900;color:#fde68a;letter-spacing:.08em;margin:14px 2px 7px;',
    'display:flex;align-items:center;gap:8px}',
    '.pwslot-island::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,rgba(251,191,36,.55),transparent)}',
    '.pwslot-empty{display:flex;align-items:center;gap:9px;min-height:44px;padding:8px 13px;margin-bottom:7px;',
    'border:1px dashed rgba(255,255,255,.28);border-radius:14px;color:#cbd5e1;font-size:13.5px;font-weight:800;',
    'background:rgba(255,255,255,.04)}',
    '.pwslot-empty .dot{flex:none;width:12px;height:12px;border-radius:50%;box-shadow:0 0 10px currentColor}',
    '.pwslot-unit{display:flex;align-items:center;gap:11px;width:100%;text-align:left;cursor:pointer;color:#fff;',
    'background:linear-gradient(135deg,rgba(127,29,29,.55),rgba(40,8,10,.92));border:1px solid rgba(251,191,36,.35);',
    'border-radius:16px;padding:11px 13px;margin-bottom:9px;min-height:64px}',
    '.pwslot-unit:active{transform:scale(.99)}',
    '.pwslot-unit .no{flex:none;width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;',
    'background:linear-gradient(135deg,#f59e0b,#ef4444);font-weight:900;font-size:15px;box-shadow:0 4px 14px rgba(239,68,68,.4)}',
    '.pwslot-unit .mid{flex:1;min-width:0}',
    '.pwslot-unit .nm{font-weight:900;font-size:15px}',
    '.pwslot-unit .dc{font-size:12px;color:#fcd9a8;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.5}',
    '.pwslot-hint{flex:none;font-size:11px;font-weight:900;padding:5px 9px;border-radius:999px;border:1px solid}',
    '.pwslot-hint.h3{color:#fde68a;border-color:#f59e0b;background:rgba(245,158,11,.22)}',
    '.pwslot-hint.h2{color:#a7f3d0;border-color:#10b981;background:rgba(16,185,129,.16)}',
    '.pwslot-hint.h1{color:#bfdbfe;border-color:#3b82f6;background:rgba(59,130,246,.14)}',
    '.pwslot-hint.h0{color:#cbd5e1;border-color:#64748b;background:rgba(100,116,139,.16)}',
    '.pwslot-btnrow{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}',
    '.pwslot-big{flex:1;min-height:52px;min-width:130px;border:none;border-radius:16px;font-size:16px;font-weight:900;cursor:pointer;color:#fff;',
    'background:linear-gradient(135deg,#f59e0b,#ef4444);box-shadow:0 4px 0 #7f1d1d,0 10px 22px rgba(239,68,68,.3)}',
    '.pwslot-big:active{transform:translateY(3px);box-shadow:0 1px 0 #7f1d1d}',
    '.pwslot-big[disabled]{opacity:.45}',
    '.pwslot-sub2{min-height:52px;padding:0 16px;border-radius:16px;border:1px solid rgba(255,255,255,.3);',
    'background:rgba(255,255,255,.08);color:#fff;font-size:14.5px;font-weight:800;cursor:pointer}',
    '.pwslot-sub2[disabled]{opacity:.45}',
    '.pwslot-tabs{display:flex;gap:6px;margin:12px 0 4px}',
    '.pwslot-tabs button{flex:1;min-height:46px;border-radius:13px;border:1px solid rgba(255,255,255,.25);',
    'background:rgba(255,255,255,.07);color:#fff;font-size:14.5px;font-weight:900;cursor:pointer}',
    '.pwslot-tabs button.on{background:rgba(251,191,36,.3);border-color:#f59e0b;color:#fde68a}',
    '.pwslot-amt{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0}',
    '.pwslot-amt button{flex:1;min-width:74px;min-height:50px;border-radius:14px;border:1px solid rgba(251,191,36,.5);',
    'background:rgba(245,158,11,.14);color:#fde68a;font-size:14px;font-weight:900;cursor:pointer;line-height:1.35}',
    '.pwslot-amt button[disabled]{opacity:.4}',
    '.pwslot-prize{display:flex;align-items:center;gap:11px;background:rgba(255,255,255,.06);',
    'border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:10px 12px;margin-bottom:9px}',
    '.pwslot-prize .em{font-size:30px;flex:none}',
    '.pwslot-prize .mid{flex:1;min-width:0}',
    '.pwslot-prize .nm{font-weight:900;font-size:14.5px}',
    '.pwslot-prize .ds{font-size:11.5px;color:#fcd9a8;font-weight:700}',
    '.pwslot-prize button{flex:none;min-height:48px;padding:0 14px;border-radius:13px;border:none;cursor:pointer;',
    'background:linear-gradient(135deg,#f59e0b,#ef4444);color:#fff;font-weight:900;font-size:13.5px}',
    '.pwslot-prize button[disabled]{opacity:.45;background:rgba(255,255,255,.14)}',
    '.pwslot-occ{flex:none;font-size:11px;font-weight:900;padding:5px 9px;border-radius:999px;border:1px solid}',
    '.pwslot-occ.live{color:#fda4af;border-color:#f43f5e;background:rgba(244,63,94,.18)}',
    '.pwslot-occ.free{color:#a7f3d0;border-color:#10b981;background:rgba(16,185,129,.14)}',
    /* 遊戯画面（slot.html 埋め込み） */
    '.pwslot-frame{position:fixed;inset:0;z-index:100000;display:none;background:#0d0620}',
    '.pwslot-frame.show{display:block}',
    '.pwslot-frame iframe{width:100%;height:100%;border:0;display:block}',
    /* 遊戯中の観戦チップ（観戦者数＋ON/OFF切替。44px以上） */
    '.pwslot-specchip{position:fixed;right:8px;top:50%;transform:translateY(-50%);z-index:100001;display:none;',
    'min-width:52px;min-height:52px;padding:6px 8px;border-radius:16px;border:1px solid rgba(255,255,255,.4);',
    'background:rgba(10,8,28,.82);color:#fff;font-weight:900;font-size:13px;line-height:1.25;cursor:pointer;',
    '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}',
    '.pwslot-specchip.show{display:block}',
    '.pwslot-specchip.off{opacity:.75;border-style:dashed}',
    '.pwslot-specchip small{display:block;font-size:10px;color:#fcd34d;font-weight:800}',
    /* 観戦オーバーレイ（状態再現描画。映像ではない） */
    '.pwslot-spec{position:fixed;inset:0;z-index:100002;display:none;background:radial-gradient(120% 90% at 50% 0%,#2e1065 0%,#0d0620 62%);',
    'color:#fff;font-family:"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif;',
    '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;overflow-y:auto;overscroll-behavior:contain}',
    '.pwslot-spec.show{display:block}',
    '.pwslot-spec-in{width:min(560px,100%);margin:0 auto;padding:calc(12px + env(safe-area-inset-top)) 14px calc(18px + env(safe-area-inset-bottom))}',
    '.pwslot-spec-head{display:flex;align-items:center;gap:9px}',
    '.pwslot-spec-title{font-size:18px;font-weight:900}',
    '.pwslot-spec-sub{font-size:12.5px;color:#fcd9a8;font-weight:700;margin-top:2px}',
    '.pwslot-livepill{flex:none;font-size:11.5px;font-weight:900;padding:6px 10px;border-radius:999px;border:1px solid #f43f5e;background:rgba(244,63,94,.2);color:#fecdd3}',
    '.pwslot-livepill.wait{border-color:#f59e0b;background:rgba(245,158,11,.18);color:#fde68a}',
    '.pwslot-livepill.off{border-color:#64748b;background:rgba(100,116,139,.25);color:#cbd5e1}',
    '.pwslot-lcd{margin-top:12px;min-height:64px;border-radius:16px;border:1px solid rgba(251,191,36,.45);',
    'background:linear-gradient(160deg,rgba(88,28,135,.85),rgba(30,10,60,.95));display:flex;align-items:center;justify-content:center;',
    'text-align:center;padding:10px 14px;font-size:19px;font-weight:900;letter-spacing:.04em;text-shadow:0 2px 10px rgba(0,0,0,.6)}',
    '.pwslot-reels{display:flex;gap:10px;margin-top:12px}',
    '.pwslot-reel{flex:1;background:linear-gradient(180deg,#f8fafc,#cbd5e1);border-radius:14px;overflow:hidden;',
    'box-shadow:inset 0 14px 18px rgba(15,23,42,.35),inset 0 -14px 18px rgba(15,23,42,.35),0 8px 22px rgba(0,0,0,.45)}',
    '.pwslot-cell{height:64px;display:flex;align-items:center;justify-content:center;font-size:34px;font-weight:900;color:#1e293b;line-height:1}',
    '.pwslot-cell.side{opacity:.45;font-size:28px}',
    '.pwslot-cell.mid{border-top:2px solid rgba(244,63,94,.55);border-bottom:2px solid rgba(244,63,94,.55);background:rgba(255,255,255,.55)}',
    '.pwslot-cell .r7{color:#dc2626}.pwslot-cell .b7{color:#2563eb}.pwslot-cell .bar{font-size:22px;letter-spacing:.06em;color:#0f172a}',
    '.pwslot-specrow{display:flex;align-items:center;gap:10px;margin-top:12px}',
    '.pwslot-lamp{flex:none;width:58px;height:58px;border-radius:50%;border:2px solid rgba(255,255,255,.35);',
    'background:radial-gradient(circle at 38% 34%,rgba(255,255,255,.5),rgba(100,116,139,.55) 62%);',
    'display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;color:rgba(255,255,255,.85)}',
    '.pwslot-lamp.on{background:radial-gradient(circle at 38% 34%,#fff7cc,#fbbf24 55%,#f59e0b);color:#7c2d12;',
    'box-shadow:0 0 34px 8px rgba(251,191,36,.75);border-color:#fde68a}',
    '.pwslot-nums{flex:1;display:flex;gap:8px}',
    '.pwslot-num{flex:1;background:rgba(0,0,0,.42);border:1px solid rgba(251,191,36,.4);border-radius:13px;padding:7px 8px;text-align:center}',
    '.pwslot-num small{display:block;font-size:10px;color:#fcd34d;font-weight:800;letter-spacing:.08em}',
    '.pwslot-num b{font-size:21px;font-variant-numeric:tabular-nums}',
    '.pwslot-mode{margin-top:10px;text-align:center;font-size:15px;font-weight:900;color:#fde68a;min-height:22px}',
    '.pwslot-feed{margin-top:10px;font-size:13px;color:#e2e8f0;line-height:1.65;min-height:44px}',
    '.pwslot-feed div{border-bottom:1px dashed rgba(255,255,255,.14);padding:2px 0}'
  ].join('\n');
  var styleEl = null;
  function ensureStyle() {
    if (styleEl) return;
    styleEl = document.createElement('style');
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function coins() { return root.PWCurrency ? root.PWCurrency.balance() : 0; }
  function fmt(n) { return Number(n || 0).toLocaleString(); }

  /* オーバーレイは1枚を使い回す（台一覧／カウンター） */
  var ov = null, panel = null, view = null; // view: 'corner'|'play'|'counter'
  function ensureOverlay() {
    ensureStyle();
    if (ov) return ov;
    ov = el('div', 'pwslot-ov');
    panel = el('div', 'pwslot-panel');
    ov.appendChild(panel);
    ov.addEventListener('pointerdown', function (e) { if (e.target === ov) closeAll(); });
    document.body.appendChild(ov);
    return ov;
  }
  function openOverlay() {
    ensureOverlay();
    hooks.closeSheets(null);
    ov.classList.add('show');
  }
  function closeAll() {
    if (view === 'play') { leaveUnit(); return; }
    view = null;
    if (ov) ov.classList.remove('show');
    hooks.sfx('close');
  }
  function head(title, sub) {
    var h = el('div', 'pwslot-head');
    var left = el('div');
    left.appendChild(el('div', 'pwslot-title', title));
    if (sub) left.appendChild(el('div', 'pwslot-sub', sub));
    var x = el('button', 'pwslot-x', '✕');
    x.onclick = closeAll;
    h.append(left, x);
    return h;
  }
  function balanceBar(zone) {
    var bar = el('div', 'pwslot-bal');
    var c = el('div', 'b'); c.innerHTML = '<small>🪙 共通コイン</small><span data-bal="coins">' + fmt(coins()) + '</span> <small>枚</small>';
    bar.appendChild(c);
    if (zone !== 'pachinko') {
      var m = el('div', 'b'); m.innerHTML = '<small>🎰 メダル（20コイン=1枚）</small><span data-bal="medals">' + fmt(medals()) + '</span> <small>枚</small>';
      bar.appendChild(m);
    }
    if (zone !== 'slot') {
      var b = el('div', 'b'); b.innerHTML = '<small>🩵 パチンコ玉（4コイン=1玉）</small><span data-bal="balls">' + fmt(balls()) + '</span> <small>玉</small>';
      bar.appendChild(b);
    }
    return bar;
  }
  function refreshAllBalances() {
    if (!panel) return;
    panel.querySelectorAll('[data-bal="coins"]').forEach(function (e) { e.textContent = fmt(coins()); });
    panel.querySelectorAll('[data-bal="medals"]').forEach(function (e) { e.textContent = fmt(medals()); });
    panel.querySelectorAll('[data-bal="balls"]').forEach(function (e) { e.textContent = fmt(balls()); });
  }
  if (root.PWCurrency && root.PWCurrency.onChange) {
    root.PWCurrency.onChange(function () { refreshAllBalances(); hooks.refreshCoinPill(); });
  }

  /* ---------------- 台一覧（ゾーン別） ---------------- */
  var cornerZone = 'slot';
  function openCorner(zone, silent) {
    if (typeof zone === 'boolean') { silent = zone; zone = cornerZone; }
    cornerZone = zone === 'pachinko' ? 'pachinko' : 'slot';
    openOverlay();
    view = 'corner';
    if (!silent) hooks.sfx('open');
    panel.innerHTML = '';
    if (cornerZone === 'pachinko') {
      panel.appendChild(head('🩵 パチンコゾーン',
        '1列5台×10列。1〜2列目がパチンコ10台、3〜10列目は空き列。設定はなく、データカウンター（総回転・大当たり・差玉）で台を選ぼう。玉は4コイン=1玉。'));
    } else {
      panel.appendChild(head('🎰 スロットゾーン ルミナスセブン',
        '1列5台×10列。各機種2列ずつ（ルミナスセブン10台・まじょさば10台）で、台ごとに設定が日替わり。データカウンターと示唆で台を選ぼう。メダルは20コイン=1枚（3枚掛け1G=60コイン相当）。'));
    }
    panel.appendChild(balanceBar(cornerZone));
    var infos = unitsInfo();
    ROWS.filter(function (r) { return (r.zone || 'slot') === cornerZone; }).forEach(function (rowDef) {
      var model = MODELS[rowDef.model] || {};
      if (rowDef.kind === 'reserved') {
        var empty = el('div', 'pwslot-empty');
        var dot = el('span', 'dot');
        dot.style.background = rowDef.color || '#64748b';
        empty.append(dot, el('span', '', rowDef.row + '列目　空き ― 近日導入（新台準備中）'));
        panel.appendChild(empty);
        return;
      }
      panel.appendChild(el('div', 'pwslot-island',
        (model.emoji || '🎰') + ' ' + rowDef.row + '列目 ' + (model.name || rowDef.label) +
        (model.genre ? '（' + model.genre + '）' : '')));
      infos.filter(function (i) { return i.island === rowDef.id; }).forEach(function (info) {
        var b = el('button', 'pwslot-unit');
        b.dataset.unit = info.id;
        var no = el('span', 'no', info.no + '番');
        if (model.color) no.style.background = 'linear-gradient(135deg,' + model.color + ',' + (model.accent || '#ef4444') + ')';
        var mid = el('span', 'mid');
        mid.appendChild(el('div', 'nm', info.name + ' ' + info.no + '番台'));
        var st = info.stats;
        if (info.kind === 'pachinko') {
          mid.appendChild(el('div', 'dc',
            '総回転 ' + fmt(st.games) + '回 ／ 大当たり ' + st.big + '回 ／ 現在 ' + fmt(st.cur) +
            '回 ／ 差玉 ' + (st.diff >= 0 ? '+' : '') + fmt(st.diff) + '玉'));
        } else if (info.model === 'majosaba') {
          mid.appendChild(el('div', 'dc', 'アニメスロット ／ 設定は日替わり ／ データは台で確認'));
        } else {
          var gosen = (st.big + st.reg) > 0 ? Math.round(st.games / (st.big + st.reg)) : 0;
          mid.appendChild(el('div', 'dc',
            '総回転 ' + fmt(st.games) + 'G ／ BIG ' + st.big + ' ／ REG ' + st.reg +
            ' ／ 合算 1/' + gosen + ' ／ 差枚 ' + (st.diff >= 0 ? '+' : '') + fmt(st.diff)));
        }
        var seatInfo = unitSeat(info.id);
        if (seatInfo.occupied) {
          mid.appendChild(el('div', 'dc',
            '🔴 ' + (seatInfo.occupantName || 'プレイヤー') + ' がプレイ中' +
            (seatInfo.spectators ? ' ／ 👀 観戦 ' + seatInfo.spectators + '人' : '') +
            (seatInfo.specOff ? ' ／ 観戦OFF' : '')));
        }
        var hint = el('span', 'pwslot-hint h' + info.hint.level, info.hint.label);
        var occ = el('span', 'pwslot-occ ' + (seatInfo.occupied ? 'live' : 'free'),
          seatInfo.occupied ? '👀 観戦する' : '🟢 空き');
        b.append(no, mid, hint, occ);
        b.onclick = function () { openUnit(info.id); };
        panel.appendChild(b);
      });
    });
    var row = el('div', 'pwslot-btnrow');
    var counterBtn = el('button', 'pwslot-big', '💱 カウンター（購入・換金・景品）');
    counterBtn.onclick = function () { openCounter(null, cornerZone); };
    row.appendChild(counterBtn);
    var otherBtn = el('button', 'pwslot-sub2',
      cornerZone === 'pachinko' ? '🎰 スロットゾーンへ' : '🩵 パチンコゾーンへ');
    otherBtn.onclick = function () {
      var z = cornerZone === 'pachinko' ? 'slot' : 'pachinko';
      if (hooks.warpTo) hooks.warpTo(z === 'pachinko' ? 980 : 2420, 1240);
      openCorner(z);
    };
    row.appendChild(otherBtn);
    var seat = hooks.getSlotSeat && hooks.getSlotSeat();
    var occupiedUnit = infos.filter(function (i) {
      return i.zone === cornerZone && unitSeat(i.id).occupied;
    })[0];
    if (occupiedUnit || (seat && seat.occupants && seat.occupants.length)) {
      var specBtn = el('button', 'pwslot-sub2', '👀 観戦');
      specBtn.onclick = function () {
        if (occupiedUnit) { openSpectate(occupiedUnit.id); return; }
        closeAll(); hooks.spectateSlot(); /* オフラインNPC観戦 */
      };
      row.appendChild(specBtn);
    }
    panel.appendChild(row);
    panel.appendChild(el('div', 'pwslot-sub', cornerZone === 'pachinko'
      ? '玉はカウンターで購入・換金（1玉=4コイン）。景品は玉でも交換できるよ（1メダル=5玉換算）。3〜10列目は空き列で、新台を順次導入予定。'
      : 'メダルはカウンターで購入・換金。換金前にメダルでしか買えない限定景品もあるよ。5〜10列目は空き列で、新台を順次導入予定。'));
  }

  /* ---------------- カウンター（景品交換所） ---------------- */
  var counterTab = 'buy';
  var counterZone = 'slot';
  function openCounter(tab, zone) {
    openOverlay();
    view = 'counter';
    if (tab) counterTab = tab;
    counterZone = zone === 'pachinko' ? 'pachinko' : zone === 'slot' ? 'slot' : cornerZone;
    cornerZone = counterZone;
    hooks.sfx('open');
    renderCounter();
  }
  function renderCounter() {
    panel.innerHTML = '';
    var isPachi = counterZone === 'pachinko';
    panel.appendChild(head(isPachi ? '💱 パチンコカウンター（景品交換所）' : '💱 カウンター（景品交換所）',
      isPachi
        ? '玉は4コイン=1玉。購入も換金も1玉単位で端数なし（換金は1玉=4コイン）。景品は玉でも交換できる（1メダル=5玉換算）。'
        : 'メダルは20コイン=1枚。購入も換金も1メダル単位で端数なし（換金は1メダル=20コイン）。景品はメダルでのみ交換できる限定品。'));
    panel.appendChild(balanceBar(counterZone));
    var tabs = el('div', 'pwslot-tabs');
    [['buy', isPachi ? '🩵 玉購入' : '🎰 メダル購入'], ['cash', '🪙 換金'], ['prize', '🧸 景品交換']].forEach(function (t) {
      var b = el('button', counterTab === t[0] ? 'on' : '', t[1]);
      b.dataset.tab = t[0];
      b.onclick = function () { counterTab = t[0]; hooks.sfx('tap'); renderCounter(); };
      tabs.appendChild(b);
    });
    panel.appendChild(tabs);
    var body = el('div');
    body.id = 'pwslotCounterBody';
    panel.appendChild(body);
    if (counterTab === 'buy') { if (isPachi) renderBuyBalls(body); else renderBuy(body); }
    else if (counterTab === 'cash') { if (isPachi) renderCashBalls(body); else renderCash(body); }
    else renderPrizes(body);
    var row = el('div', 'pwslot-btnrow');
    var back = el('button', 'pwslot-sub2', '台一覧へ戻る');
    back.onclick = function () { openCorner(counterZone); };
    row.appendChild(back);
    panel.appendChild(row);
  }
  function renderBuy(body) {
    body.appendChild(el('div', 'pwslot-sub', '共通コインでメダルを買う（20コイン=1メダル、1枚単位）。'));
    var amt = el('div', 'pwslot-amt');
    [20, 100, 200, 1000, 2000].forEach(function (c) {
      var b = el('button', '', fmt(c) + 'コイン\n→ ' + fmt(c / COINS_PER_MEDAL) + 'メダル');
      b.disabled = coins() < c;
      b.onclick = function () {
        var r = buyMedals(c);
        if (r.ok) { hooks.sfx('coin'); hooks.toast('🎰 メダル +' + fmt(r.got) + '枚（残り ' + fmt(r.medals) + '枚）', false); }
        else { hooks.sfx('error'); hooks.toast('🪙 コインが足りないよ。他のゲームで稼ごう', false); }
        renderCounter();
      };
      amt.appendChild(b);
    });
    body.appendChild(amt);
  }
  function renderCash(body) {
    var have = medals();
    var canCoins = have * COINS_PER_MEDAL;
    body.appendChild(el('div', 'pwslot-sub',
      'メダル ' + fmt(have) + '枚 → 最大 ' + fmt(canCoins) +
      'コインに換金できる（1メダル=20コイン、1枚単位で端数なし）。'));
    var amt = el('div', 'pwslot-amt');
    [1, 5, 10, 50].forEach(function (m) {
      var b = el('button', '', fmt(m) + 'メダル\n→ ' + fmt(m * COINS_PER_MEDAL) + 'コイン');
      b.disabled = have < m;
      b.onclick = function () { doCash(m); };
      amt.appendChild(b);
    });
    var all = el('button', '', '全部換金\n→ ' + fmt(canCoins) + 'コイン');
    all.disabled = canCoins <= 0;
    all.onclick = function () { doCash(null); };
    amt.appendChild(all);
    body.appendChild(amt);
    function doCash(m) {
      var r = cashOut(m);
      if (r.ok) { hooks.sfx('coin'); hooks.toast('🪙 ' + fmt(r.used) + 'メダル → ' + fmt(r.coins) + 'コインに換金（メダル残り ' + fmt(r.medals) + '枚）', false); }
      else { hooks.sfx('error'); hooks.toast('換金できるメダルが足りないよ（1枚単位）', false); }
      renderCounter();
    }
  }
  function renderBuyBalls(body) {
    body.appendChild(el('div', 'pwslot-sub', '共通コインでパチンコ玉を買う（4コイン=1玉、1玉単位）。'));
    var amt = el('div', 'pwslot-amt');
    [100, 500, 1000, 2000, 4000].forEach(function (c) {
      var b = el('button', '', fmt(c) + 'コイン\n→ ' + fmt(c / COINS_PER_BALL) + '玉');
      b.disabled = coins() < c;
      b.onclick = function () {
        var r = buyBalls(c);
        if (r.ok) { hooks.sfx('coin'); hooks.toast('🩵 玉 +' + fmt(r.got) + '玉（残り ' + fmt(r.balls) + '玉）', false); }
        else { hooks.sfx('error'); hooks.toast('🪙 コインが足りないよ。他のゲームで稼ごう', false); }
        renderCounter();
      };
      amt.appendChild(b);
    });
    body.appendChild(amt);
  }
  function renderCashBalls(body) {
    var have = balls();
    var canCoins = have * COINS_PER_BALL;
    body.appendChild(el('div', 'pwslot-sub',
      '玉 ' + fmt(have) + '玉 → 最大 ' + fmt(canCoins) +
      'コインに換金できる（1玉=4コイン、1玉単位で端数なし）。'));
    var amt = el('div', 'pwslot-amt');
    [25, 100, 250, 500].forEach(function (m) {
      var b = el('button', '', fmt(m) + '玉\n→ ' + fmt(m * COINS_PER_BALL) + 'コイン');
      b.disabled = have < m;
      b.onclick = function () { doCashBalls(m); };
      amt.appendChild(b);
    });
    var all = el('button', '', '全部換金\n→ ' + fmt(canCoins) + 'コイン');
    all.disabled = canCoins <= 0;
    all.onclick = function () { doCashBalls(null); };
    amt.appendChild(all);
    body.appendChild(amt);
    function doCashBalls(m) {
      var r = cashOutBalls(m);
      if (r.ok) { hooks.sfx('coin'); hooks.toast('🪙 ' + fmt(r.used) + '玉 → ' + fmt(r.coins) + 'コインに換金（玉残り ' + fmt(r.balls) + '玉）', false); }
      else { hooks.sfx('error'); hooks.toast('換金できる玉が足りないよ（1玉単位）', false); }
      renderCounter();
    }
  }
  function renderPrizes(body) {
    var isPachi = counterZone === 'pachinko';
    body.appendChild(el('div', 'pwslot-sub', isPachi
      ? 'ここでしか買えない限定景品。玉でも交換できるよ（価格は1メダル=5玉換算）。'
      : 'ここでしか買えない限定景品。換金する前にメダルで交換しよう。'));
    var g = root.PWArcadeGacha;
    var list = g && g.counterPrizes ? g.counterPrizes() : [];
    if (!list.length) { body.appendChild(el('div', 'pwslot-sub', '景品は準備中…')); return; }
    list.forEach(function (p) {
      var owned = g.hasPrize && g.hasPrize(p.id);
      var row = el('div', 'pwslot-prize');
      row.appendChild(el('span', 'em', p.emoji));
      var mid = el('span', 'mid');
      mid.appendChild(el('div', 'nm', p.name + '（' + p.rarity + '）'));
      var typeLabel = { acc: 'アクセサリ', wing: '羽', cape: 'マント', outfit: '服', extra: '装飾', title: '称号' }[p.type] || p.type;
      var price = isPachi ? p.medalPrice * BALLS_PER_MEDAL : p.medalPrice;
      var unitLabel = isPachi ? '玉' : 'メダル';
      var have = isPachi ? balls() : medals();
      mid.appendChild(el('div', 'ds', typeLabel + ' ／ カウンター限定 ／ ' +
        (isPachi ? '玉で交換可（' + fmt(p.medalPrice) + 'メダル相当）' : 'メダルでのみ交換可')));
      row.appendChild(mid);
      var b = el('button', '', owned ? '所持済み' : fmt(price) + unitLabel);
      b.disabled = owned || have < price;
      b.onclick = function () {
        if ((isPachi ? balls() : medals()) < price) { hooks.sfx('error'); return; }
        if (isPachi) setBalls(balls() - price); else setMedals(medals() - price);
        if (g.grantPrize(p.id)) {
          hooks.sfx('match');
          hooks.equipPrize(p);
          hooks.toast('🧸 ' + p.name + ' を交換して装備したよ！', false);
        } else {
          if (isPachi) setBalls(balls() + price); else setMedals(medals() + price);
          hooks.sfx('error');
        }
        renderCounter();
      };
      row.appendChild(b);
      body.appendChild(row);
    });
  }

  /* ---------------- 観戦プロトコル（本体iframe ⇄ ラッパー） ----------------
     本体 → 親 postMessage（同一オリジン）:
       { type:'pwslot-state', v:1, unit, ev, state:{...} }
       ev: 'snapshot'|'bet'|'lever'|'stop'|'payout'|'bonus'|'at'|'idle'
       state（公開情報のみ。抽選フラグ等の隠し情報は絶対に入れない）:
         phase   'idle'|'bet'|'spinning'|'stopping'|'payout'|...
         sym     中段図柄コード×3（'7R'|'7B'|'BAR'|'grape'|'bell'|
                 'cherry'|'replay'|'cat'|'star'|'gem' 等、絵文字可）
         pos     リール停止位置×3（0..20、strip と併用で上下段も再現）
         spin    回転中フラグ×3（bool）
         strip   図柄配列×3（snapshot時に1回送ればよい。任意）
         credit / win / bet / medals / games / diff  数値
         lamp    告知ランプ点灯 bool
         lcd     液晶表示テキスト（演出状態。任意）
         mode    'normal'|'big'|'reg'|'at'|'cz' 等
         modeLeft ボーナス/AT残りゲーム数（任意）
         note    フィード用短文（任意。遊戯画面には出さない）
       送信タイミング: ベット/レバー/各停止/払出/ボーナス・AT突入と
       終了/ランプ点灯のたび。回転中の連続送信は不要（観戦側が
       spin フラグで回転を再現する）。
     親 → 本体 postMessage:
       { type:'pwslot-spec', n, on }  観戦者数と観戦ON/OFFの通知
       { type:'pwslot-req-state' }    現在状態の snapshot 再送要求
     ラッパーは state を検証・正規化し、観戦者がいる間だけ
     約20回/秒上限に間引いて中継する。観戦側は同じ state から
     リール・ランプ・液晶・数値を再現描画する。 */
  var SPEC_ON_KEY = 'pw_slot_spec_on_v1';
  function loadSpecOn() {
    try { return !root.localStorage || root.localStorage.getItem(SPEC_ON_KEY) !== '0'; }
    catch (e) { return true; }
  }
  var specOn = loadSpecOn();       // 観戦ON/OFF（デフォルトON）
  var mySpecN = 0;                 // 自分の台の観戦者数
  var lastMyState = null;          // 直近の自分の状態（再送用キャッシュ）
  var lastSentAt = 0, pendingState = null, pendingTimer = null;

  function clampInt(v, lo, hi) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return lo;
    return Math.max(lo, Math.min(hi, n));
  }
  function cleanStr(v, max) {
    return typeof v === 'string' ? v.slice(0, max) : '';
  }
  function cleanSym(v) {
    var s = cleanStr(v, 8);
    return s || '・';
  }
  /* 本体から来た state を安全な形に正規化する（未知キーは捨てる） */
  function sanitizeSlotState(raw, unitId, model) {
    if (!raw || typeof raw !== 'object') return null;
    var sym = Array.isArray(raw.sym) ? raw.sym : [];
    var pos = Array.isArray(raw.pos) ? raw.pos : [];
    var spin = Array.isArray(raw.spin) ? raw.spin : [];
    var strip = null;
    if (Array.isArray(raw.strip)) {
      strip = raw.strip.slice(0, 3).map(function (col) {
        return Array.isArray(col) ? col.slice(0, 21).map(cleanSym) : [];
      });
      if (!strip.some(function (c) { return c.length; })) strip = null;
    }
    var isPachi = raw.kind === 'pachinko' || /^pachi\d+$/.test(unitId || raw.unit || '');
    var out = {
      kind: isPachi ? 'pachinko' : 'slot', v: 1,
      unit: cleanStr(raw.unit, 24) || unitId || '',
      model: cleanStr(raw.model, 24) || model || '',
      ev: cleanStr(raw.ev, 16),
      phase: cleanStr(raw.phase, 16),
      sym: [cleanSym(sym[0]), cleanSym(sym[1]), cleanSym(sym[2])],
      pos: [0, 1, 2].map(function (i) {
        return pos[i] == null ? null : clampInt(pos[i], 0, 20);
      }),
      spin: [!!spin[0], !!spin[1], !!spin[2]],
      credit: clampInt(raw.credit, 0, 999999),
      win: clampInt(raw.win, 0, 999999),
      bet: clampInt(raw.bet, 0, 99),
      medals: raw.medals == null ? null : clampInt(raw.medals, 0, 99999999),
      games: raw.games == null ? null : clampInt(raw.games, 0, 999999),
      diff: raw.diff == null ? null : clampInt(raw.diff, -999999, 999999),
      lamp: !!raw.lamp,
      lcd: cleanStr(raw.lcd, 60),
      mode: cleanStr(raw.mode, 24) || 'normal',
      modeLeft: raw.modeLeft == null ? null : clampInt(raw.modeLeft, 0, 9999),
      note: cleanStr(raw.note, 60),
      /* パチンコ公開情報（持玉/保留/リーチ/大当たり/ラウンド/総回転/差玉） */
      balls: raw.balls == null ? (raw.mochidama == null ? null : clampInt(raw.mochidama, 0, 9999999))
        : clampInt(raw.balls, 0, 9999999),
      hold: raw.hold == null ? (raw.holds == null
          ? (raw.reserve == null ? null : clampInt(raw.reserve, 0, 99))
          : clampInt(raw.holds, 0, 99))
        : clampInt(raw.hold, 0, 99),
      reach: raw.reach === true ? true : cleanStr(raw.reach, 24) || false,
      jackpot: !!(raw.jackpot || raw.bigBonus || raw.atari),
      round: raw.round == null ? null : clampInt(raw.round, 0, 99),
      totalGames: raw.totalGames == null
        ? (raw.spins == null
            ? (raw.games == null ? null : clampInt(raw.games, 0, 999999))
            : clampInt(raw.spins, 0, 999999))
        : clampInt(raw.totalGames, 0, 999999),
      diffBalls: raw.diffBalls == null ? (raw.diff == null ? null : clampInt(raw.diff, -9999999, 9999999))
        : clampInt(raw.diffBalls, -9999999, 9999999),
    };
    if (isPachi) {
      if (out.games == null) out.games = out.totalGames;
      if (out.diff == null) out.diff = out.diffBalls;
      if (out.lamp === false && out.jackpot) out.lamp = true;
      /* 本体は図柄を送らないため、大当たり図柄だけ digit から再現 */
      if (raw.digit != null && !out.sym[0]) {
        var dg = String(clampInt(raw.digit, 0, 9));
        out.sym = [dg, dg, dg];
      }
      if (!out.lcd) out.lcd = out.jackpot ? '🌈 大当たり！' : out.reach ? '🔥 リーチ！' : '🩵 パチンコ';
    }
    if (strip) out.strip = strip;
    if (raw.specOff === true) out.specOff = true;
    return out;
  }
  var GLYPHS = {
    '7R': '7', '7B': '7', 'BAR': 'BAR', 'grape': '🍇', 'bell': '🔔',
    'cherry': '🍒', 'replay': '🔁', 'cat': '🐱', 'star': '⭐',
    'gem': '💎', 'moon': '🌙', 'heart': '💖', 'clover': '🍀',
    'A': '7', 'B': '7', 'R': 'BAR', 'G': '🍇', 'E': '🔔', 'C': '🍒',
    'P': '🔁', 'M': '🐱',
  };
  function glyphFor(sym) { return GLYPHS[sym] || sym || '・'; }

  /* 自分の状態を観戦者へ中継（観戦者がいる間だけ・約20回/秒上限） */
  function forwardMyState(state, immediate) {
    lastMyState = state;
    if (!playingUnit || !specOn || mySpecN <= 0) return;
    var n = net();
    if (!n || !n.sendGameState) return;
    var now = Date.now();
    var wait = 50 - (now - lastSentAt);
    if (immediate || wait <= 0) {
      if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
      pendingState = null;
      lastSentAt = now;
      n.sendGameState(machineIdForUnit(playingUnit.id), state);
      return;
    }
    pendingState = state;
    if (!pendingTimer) {
      pendingTimer = setTimeout(function () {
        pendingTimer = null;
        if (pendingState) forwardMyState(pendingState, true);
      }, wait);
    }
  }
  function postToUnit(msg) {
    try {
      if (frameEl && frameEl.contentWindow) {
        frameEl.contentWindow.postMessage(msg, root.location.origin);
      }
    } catch (e) {}
  }
  function notifyUnitSpec() {
    postToUnit({ type: 'pwslot-spec', n: mySpecN, on: specOn });
  }

  /* 遊戯画面上の観戦チップ（観戦者数表示＋ON/OFF切替） */
  var specChip = null;
  function ensureSpecChip() {
    ensureStyle();
    if (specChip) return specChip;
    specChip = el('button', 'pwslot-specchip');
    specChip.type = 'button';
    specChip.onclick = function () { setSpecOn(!specOn); };
    document.body.appendChild(specChip);
    return specChip;
  }
  function renderSpecChip() {
    if (!specChip) return;
    specChip.classList.toggle('show', !!playingUnit);
    specChip.classList.toggle('off', !specOn);
    specChip.innerHTML = '';
    specChip.appendChild(el('span', '', specOn ? '👀 ' + mySpecN + '人' : '👀 OFF'));
    specChip.appendChild(el('small', '', specOn ? '観戦OK' : '観戦OFF'));
    specChip.title = specOn
      ? '観戦中 ' + mySpecN + '人（タップで観戦OFF）'
      : '観戦OFF中（タップで観戦ON）';
  }
  function setSpecOn(onFlag) {
    specOn = !!onFlag;
    try { if (root.localStorage) root.localStorage.setItem(SPEC_ON_KEY, specOn ? '1' : '0'); } catch (e) {}
    var n = net();
    if (playingUnit && n) {
      var mid = machineIdForUnit(playingUnit.id);
      if (!specOn && n.sendGameState) {
        /* 旧サーバーでも観戦側がOFFに気づけるよう先に通知してから止める */
        n.sendGameState(mid, { kind: 'slot', v: 1, unit: playingUnit.id, specOff: true });
      }
      if (n.setSpecAllow) n.setSpecAllow(mid, specOn);
      if (specOn && lastMyState) forwardMyState(lastMyState, true);
    }
    notifyUnitSpec();
    renderSpecChip();
    hooks.toast(specOn ? '👀 観戦ONにしたよ' : '👀 観戦OFFにしたよ', false);
  }

  /* ---------------- 観戦オーバーレイ（状態再現描画） ---------------- */
  var specWrap = null, specEls = null;
  var spectating = null;      // {info, status, state, feed:[], lastAt}
  var spinTimer = null, spinTick = 0;
  var SPIN_CYCLE = ['🍇', '🔔', '7', '🍒', 'BAR', '🔁', '🐱', '⭐'];
  function ensureSpecView() {
    ensureStyle();
    if (specWrap) return;
    specWrap = el('div', 'pwslot-spec');
    var inner = el('div', 'pwslot-spec-in');
    var head = el('div', 'pwslot-spec-head');
    var left = el('div');
    left.style.flex = '1'; left.style.minWidth = '0';
    var title = el('div', 'pwslot-spec-title', '👀 観戦中');
    var sub = el('div', 'pwslot-spec-sub', '');
    left.append(title, sub);
    var pill = el('span', 'pwslot-livepill wait', '⏳ 状態待ち');
    var x = el('button', 'pwslot-x', '✕');
    x.onclick = function () { closeSpectate(); };
    head.append(left, pill, x);
    var lcd = el('div', 'pwslot-lcd', '🎰');
    var reels = el('div', 'pwslot-reels');
    var cells = [];
    for (var r = 0; r < 3; r++) {
      var reel = el('div', 'pwslot-reel');
      var col = [];
      ['side', 'mid', 'side'].forEach(function (cls) {
        var c = el('div', 'pwslot-cell ' + cls, '・');
        reel.appendChild(c); col.push(c);
      });
      reels.appendChild(reel); cells.push(col);
    }
    var row = el('div', 'pwslot-specrow');
    var lamp = el('div', 'pwslot-lamp', 'BONUS');
    var nums = el('div', 'pwslot-nums');
    var numEls = {};
    var numLabels = {};
    [['credit', 'CREDIT'], ['win', 'WIN'], ['bet', 'BET']].forEach(function (pair) {
      var box = el('div', 'pwslot-num');
      var lab = el('small', '', pair[1]);
      box.appendChild(lab);
      var b = el('b', '', '0');
      box.appendChild(b);
      nums.appendChild(box);
      numEls[pair[0]] = b;
      numLabels[pair[0]] = lab;
    });
    row.append(lamp, nums);
    var mode = el('div', 'pwslot-mode', '');
    var feed = el('div', 'pwslot-feed');
    var btnRow = el('div', 'pwslot-btnrow');
    var sitBtn = el('button', 'pwslot-big', '🪑 この台に座る');
    sitBtn.style.display = 'none';
    sitBtn.onclick = function () {
      if (!spectating) return;
      var unitId = spectating.info.id;
      closeSpectate();
      openUnit(unitId);
    };
    var closeBtn = el('button', 'pwslot-sub2', '観戦をやめる');
    closeBtn.onclick = function () { closeSpectate(); };
    btnRow.append(sitBtn, closeBtn);
    inner.append(head, lcd, reels, row, mode, feed, btnRow);
    specWrap.appendChild(inner);
    document.body.appendChild(specWrap);
    specEls = { title: title, sub: sub, pill: pill, lcd: lcd, cells: cells,
                lamp: lamp, nums: numEls, numLabels: numLabels, mode: mode, feed: feed, sitBtn: sitBtn };
  }
  function cellGlyph(cell, sym) {
    cell.innerHTML = '';
    var span = el('span', sym === '7R' || sym === 'A' ? 'r7'
      : sym === '7B' || sym === 'B' ? 'b7'
      : sym === 'BAR' || sym === 'R' ? 'bar' : '', glyphFor(sym));
    cell.appendChild(span);
  }
  function modeLabel(st) {
    if (!st) return '';
    if (st.kind === 'pachinko') {
      var parts = [];
      if (st.jackpot) parts.push('🌈 大当たり中' + (st.round != null ? ' ' + st.round + 'R' : ''));
      else if (st.reach) parts.push('🔥 リーチ' + (typeof st.reach === 'string' ? '（' + st.reach + '）' : ''));
      var modeNames = { jackpot: '大当たり', kakuhen: '確変中', jitan: '時短中',
                        right: '右打ち', normal: '通常' };
      if (st.mode && st.mode !== 'normal' && st.mode !== 'jackpot') {
        parts.push(modeNames[st.mode] || st.mode);
      }
      if (st.hold != null) parts.push('保留 ' + st.hold);
      if (st.games != null) parts.push('総回転 ' + fmt(st.games) + '回');
      if (st.diff != null) parts.push('差玉 ' + (st.diff >= 0 ? '+' : '') + fmt(st.diff) + '玉');
      return parts.join(' ／ ');
    }
    var m = st.mode || 'normal';
    var left = st.modeLeft != null ? ' 残り' + st.modeLeft + 'G' : '';
    if (m === 'big') return '🌈 BIGボーナス中' + left;
    if (m === 'reg') return '✨ REGボーナス中' + left;
    if (m === 'bonus') return '🌈 ボーナス中' + left;
    if (m === 'at') return '⭐ AT中' + left;
    if (m === 'cz') return '🔥 CZ中' + left;
    if (st.lamp) return '💡 告知ランプ点灯中';
    return st.games != null ? '総回転 ' + fmt(st.games) + 'G' : '';
  }
  function renderSpectate() {
    if (!spectating || !specEls) return;
    var info = spectating.info, st = spectating.state;
    var seatInfo = unitSeat(info.id);
    specEls.title.textContent = '👀 ' + info.name + ' ' + info.no + '番台を観戦中';
    specEls.sub.textContent =
      (seatInfo.occupantName ? seatInfo.occupantName + ' がプレイ中' : 'プレイ中') +
      (seatInfo.spectators ? ' ／ 観戦 ' + seatInfo.spectators + '人' : '');
    var status = spectating.status;
    var pill = specEls.pill;
    pill.className = 'pwslot-livepill' +
      (status === 'live' ? '' : status === 'off' || status === 'vacant' ? ' off' : ' wait');
    pill.textContent = status === 'live' ? '● LIVE'
      : status === 'reconnect' ? '🔄 再接続中…'
      : status === 'off' ? '👀 観戦OFF'
      : status === 'vacant' ? '🪑 空きました'
      : '⏳ 状態待ち';
    specEls.sitBtn.style.display = status === 'vacant' ? '' : 'none';
    specEls.lcd.textContent = status === 'off' ? '👀 プレイヤーが観戦OFFにしています'
      : status === 'vacant' ? '🪑 台が空きました。座れるよ！'
      : (st && st.lcd) || (info.emoji || '🎰') + ' ' + info.name;
    for (var r = 0; r < 3; r++) {
      var col = specEls.cells[r];
      if (st && st.spin[r]) {
        /* 回転中は観戦側で図柄を回して再現（停止で実図柄に合流） */
        var strip = st.strip && st.strip[r] && st.strip[r].length ? st.strip[r] : null;
        for (var k = 0; k < 3; k++) {
          var idx = spinTick + r * 3 + k;
          cellGlyph(col[k], strip ? strip[idx % strip.length]
            : SPIN_CYCLE[idx % SPIN_CYCLE.length]);
        }
      } else if (st) {
        var strip2 = st.strip && st.strip[r] && st.strip[r].length ? st.strip[r] : null;
        var p = st.pos[r];
        if (strip2 && p != null) {
          cellGlyph(col[0], strip2[(p + strip2.length - 1) % strip2.length]);
          cellGlyph(col[1], strip2[p % strip2.length]);
          cellGlyph(col[2], strip2[(p + 1) % strip2.length]);
        } else {
          cellGlyph(col[0], '・');
          cellGlyph(col[1], st.sym[r]);
          cellGlyph(col[2], '・');
        }
      }
    }
    var isPachi = info.kind === 'pachinko' || (st && st.kind === 'pachinko');
    specEls.lamp.textContent = isPachi ? '大当り' : 'BONUS';
    specEls.lamp.classList.toggle('on', !!(st && (st.lamp || st.jackpot)));
    if (specEls.numLabels) {
      specEls.numLabels.credit.textContent = isPachi ? '持玉' : 'CREDIT';
      specEls.numLabels.win.textContent = isPachi ? '保留' : 'WIN';
      specEls.numLabels.bet.textContent = isPachi ? 'ラウンド' : 'BET';
    }
    specEls.nums.credit.textContent = st ? fmt(isPachi && st.balls != null ? st.balls : st.credit) : '0';
    specEls.nums.win.textContent = st ? fmt(isPachi && st.hold != null ? st.hold : st.win) : '0';
    specEls.nums.bet.textContent = st ? fmt(isPachi && st.round != null ? st.round : st.bet) : '0';
    specEls.mode.textContent = modeLabel(st);
    specEls.feed.innerHTML = '';
    spectating.feed.slice(0, 4).forEach(function (line) {
      specEls.feed.appendChild(el('div', '', line));
    });
    var spinning = !!(st && st.spin.some(Boolean));
    if (spinning && !spinTimer) {
      spinTimer = setInterval(function () { spinTick++; renderSpectate(); }, 90);
    } else if (!spinning && spinTimer) {
      clearInterval(spinTimer); spinTimer = null;
    }
  }
  var npcSimTimer = null;
  function stopNpcSim() { if (npcSimTimer) { clearInterval(npcSimTimer); npcSimTimer = null; } }
  /* オフラインNPCのパチンコ観戦シミュレーション（オンラインでは使わない） */
  function startNpcPachiSim(info) {
    stopNpcSim();
    var ballsN = 800 + Math.floor(Math.random() * 2400);
    var games = info.stats.games;
    var tick = function () {
      if (!spectating || spectating.info.id !== info.id) { stopNpcSim(); return; }
      games += 1 + Math.floor(Math.random() * 3);
      ballsN = Math.max(0, ballsN + Math.floor((Math.random() - 0.46) * 90));
      var reach = Math.random() < 0.22;
      var jackpot = Math.random() < 0.03;
      var d = function () { return String(1 + Math.floor(Math.random() * 9)); };
      var sym = jackpot ? ['7', '7', '7'] : reach ? [d(), d(), ''] : [d(), d(), d()];
      if (reach && !jackpot) sym[2] = sym[0];
      spectating.state = sanitizeSlotState({
        kind: 'pachinko', unit: info.id, ev: jackpot ? 'bonus' : reach ? 'reach' : 'idle',
        phase: jackpot ? 'jackpot' : 'playing', sym: sym,
        spin: [!jackpot, !jackpot, !jackpot],
        balls: ballsN, hold: Math.floor(Math.random() * 5),
        reach: reach, jackpot: jackpot, round: jackpot ? 1 + Math.floor(Math.random() * 10) : null,
        games: games, diff: ballsN - 2000,
        lcd: jackpot ? '🌈 大当たり！' : reach ? '🔥 リーチ！' : '🩵 パチンコ',
        mode: jackpot ? '大当たり' : '通常',
        note: jackpot ? '🌈 大当たり！' : reach ? '🔥 リーチ！' : '',
      }, info.id, info.model);
      spectating.status = 'live';
      spectating.lastAt = Date.now();
      var line = spectating.state.note;
      if (line && spectating.feed[0] !== line) spectating.feed.unshift(line);
      renderSpectate();
    };
    tick();
    npcSimTimer = setInterval(tick, 1100);
  }
  /* オフラインNPCのスロット観戦シミュレーション */
  function startNpcSlotSim(info) {
    stopNpcSim();
    var credit = 120 + Math.floor(Math.random() * 300);
    var games = info.stats.games;
    var tick = function () {
      if (!spectating || spectating.info.id !== info.id) { stopNpcSim(); return; }
      games += 1;
      var bonus = Math.random() < 0.04;
      var win = bonus ? 0 : (Math.random() < 0.3 ? [2, 3, 5, 8, 15][Math.floor(Math.random() * 5)] : 0);
      credit = Math.max(0, credit - 3 + win);
      var syms = info.model === 'majosaba' ? ['🐱', '⭐', '🌙', '🐾', '✨'] : ['🍇', '🍒', '🔔', '7', 'BAR'];
      var pick = function () { return syms[Math.floor(Math.random() * syms.length)]; };
      spectating.state = sanitizeSlotState({
        unit: info.id, ev: bonus ? 'bonus' : win ? 'payout' : 'stop',
        phase: bonus ? 'bonus' : 'playing',
        sym: bonus ? ['7', '7', '7'] : [pick(), pick(), pick()],
        spin: [false, false, false], credit: credit, win: win, bet: 3,
        lamp: bonus, games: games, diff: credit - 200,
        lcd: bonus ? '🌈 ボーナス！' : (info.name || 'スロット'),
        mode: bonus ? 'ボーナス' : '通常',
        note: bonus ? '🌈 ボーナス！' : win ? '🎉 ' + win + '枚払い出し' : '',
      }, info.id, info.model);
      spectating.status = 'live';
      spectating.lastAt = Date.now();
      var line = spectating.state.note;
      if (line && spectating.feed[0] !== line) spectating.feed.unshift(line);
      renderSpectate();
    };
    tick();
    npcSimTimer = setInterval(tick, 1300);
  }
  function openSpectate(unitId) {
    var info = unitsInfo().filter(function (i) { return i.id === unitId; })[0];
    if (!info) return;
    ensureSpecView();
    hooks.closeSheets(null);
    if (ov) ov.classList.remove('show');
    spectating = { info: info, status: 'waiting', state: null, feed: [], lastAt: 0 };
    var seatInfo = unitSeat(unitId);
    if (seatInfo.npc && info.kind === 'pachinko') {
      startNpcPachiSim(info);
    } else if (seatInfo.npc) {
      startNpcSlotSim(info);
    } else {
      var n = net();
      if (n && n.spectate) n.spectate(machineIdForUnit(unitId));
    }
    hooks.sfx('open');
    specWrap.classList.add('show');
    renderSpectate();
  }
  function closeSpectate() {
    if (!spectating) return;
    stopNpcSim();
    spectating = null;
    if (spinTimer) { clearInterval(spinTimer); spinTimer = null; }
    var n = net();
    if (n && n.spectate) n.spectate(null);
    if (specWrap) specWrap.classList.remove('show');
    hooks.sfx('close');
  }
  /* net イベント受け口（arcade.html から配線） */
  function onSpecState(ev) {
    if (!spectating || !ev || ev.machineId !== machineIdForUnit(spectating.info.id)) return;
    var payload = ev.payload || {};
    if (payload.specOff === true) { spectating.status = 'off'; renderSpectate(); return; }
    var st = sanitizeSlotState(payload, spectating.info.id, spectating.info.model);
    if (!st) return;
    /* strip は snapshot でだけ来ることがあるので前回分を引き継ぐ */
    if (!st.strip && spectating.state && spectating.state.strip) st.strip = spectating.state.strip;
    spectating.state = st;
    spectating.lastAt = Date.now();
    if (spectating.status !== 'vacant') spectating.status = 'live';
    var line = st.note || (st.jackpot ? '🌈 大当たり！' + (st.round != null ? ' ' + st.round + 'R' : '')
      : st.reach ? '🔥 リーチ！'
      : st.ev === 'payout' && st.win > 0 ? '🎉 ' + st.win + '枚払い出し'
      : st.ev === 'bonus' ? '🌈 ボーナス！'
      : st.ev === 'at' ? '⭐ AT突入！' : '');
    if (line && spectating.feed[0] !== line) spectating.feed.unshift(line);
    renderSpectate();
  }
  function onSpecCount(ev) {
    if (!playingUnit || !ev || ev.machineId !== machineIdForUnit(playingUnit.id)) return;
    var was = mySpecN;
    mySpecN = Math.max(0, ev.n | 0);
    renderSpecChip();
    notifyUnitSpec();
    if (mySpecN > 0 && was === 0) {
      /* 観戦者が来たら直近状態を即送り、本体にも再送を要求する */
      if (lastMyState) forwardMyState(lastMyState, true);
      postToUnit({ type: 'pwslot-req-state' });
    }
  }
  function onSpecOff(ev) {
    if (!spectating || !ev || ev.machineId !== machineIdForUnit(spectating.info.id)) return;
    spectating.status = ev.on ? 'waiting' : 'off';
    renderSpectate();
  }
  /* 席排他で着席を断られた（同時着席の競合）: 遊戯画面を閉じて観戦へ */
  function onSitDenied(ev) {
    if (!ev) return;
    var unitId = unitIdFromMachine(ev.machineId);
    if (!unitId) return;
    hooks.toast('🪑 ' + (ev.name || 'ほかのプレイヤー') + ' が先に座っているよ。観戦しよう', false);
    if (playingUnit && playingUnit.id === unitId) {
      /* iframeを閉じる（離席宣言はサーバー未着席のため不要だが状態を戻す） */
      view = null;
      playingUnit = null;
      mySpecN = 0;
      lastMyState = null;
      renderSpecChip();
      if (root.PWArcadeSound && root.PWArcadeSound.setPachiDuck) root.PWArcadeSound.setPachiDuck(false);
      if (frameWrap) frameWrap.classList.remove('show');
      if (frameEl) frameEl.src = 'about:blank';
    }
    openSpectate(unitId);
  }
  /* プレイヤー切断で席保持中（60秒）: 観戦画面は再接続待ち表示 */
  function onSpecHold(ev) {
    if (!spectating || !ev || ev.machineId !== machineIdForUnit(spectating.info.id)) return;
    spectating.status = 'reconnect';
    renderSpectate();
  }
  function onSpecVacant(ev) {
    if (!spectating || !ev || ev.machineId !== machineIdForUnit(spectating.info.id)) return;
    spectating.status = 'vacant';
    renderSpectate();
  }
  function onSeatChange(ev) {
    /* 台一覧を開いている間は着席状況を静かに追随させる */
    if (view === 'corner' && ev && unitIdFromMachine(ev.machineId)) openCorner(cornerZone, true);
    if (!spectating || !ev || ev.machineId !== machineIdForUnit(spectating.info.id)) return;
    var seatInfo = unitSeat(spectating.info.id);
    if (!seatInfo.occupied && !seatInfo.mine) spectating.status = 'vacant';
    else if (seatInfo.held) spectating.status = 'reconnect';
    else if (spectating.status === 'vacant' || spectating.status === 'reconnect') {
      spectating.status = spectating.state ? 'live' : 'waiting';
    }
    renderSpectate();
  }
  /* オンライン⇄オフライン切替時: オフラインでは実プレイヤー観戦を閉じ
     （NPC観戦はオフライン既存経路）、オンライン復帰時は着席し直す */
  function onModeChange(mode) {
    if (mode !== 'ws') {
      closeSpectate();
      mySpecN = 0;
      renderSpecChip();
      notifyUnitSpec();
      return;
    }
    if (playingUnit) {
      var n = net();
      if (n && n.sit) {
        n.sit(machineIdForUnit(playingUnit.id));
        if (n.setSpecAllow) n.setSpecAllow(machineIdForUnit(playingUnit.id), specOn);
      }
      postToUnit({ type: 'pwslot-req-state' });
    }
  }
  function onConn(live) {
    if (spectating) {
      if (!live) spectating.status = 'reconnect';
      else if (spectating.status === 'reconnect') {
        /* 再接続時は net が観戦を復元し、サーバーが直近状態を送り直す */
        spectating.status = spectating.state ? 'live' : 'waiting';
      }
      renderSpectate();
    }
    if (live && playingUnit && specOn && mySpecN > 0 && lastMyState) {
      forwardMyState(lastMyState, true);
      postToUnit({ type: 'pwslot-req-state' });
    }
  }

  /* ---------------- 遊戯（機種本体HTMLを全画面で開く） ----------------
     ジャグラー系=slot.html／まじょさば=majosaba_slot.html。
     受け渡しは共通: ?arcade=1&unit=&no=&row=&name=&model=&setting=&base=
     離席は本体から postMessage {type:'pwslot-leave'}（戻る導線1つ）、
     ランプ告知 {type:'pwslot-lamp',on}、メダル変動 {type:'pwslot-medals'}、
     観戦状態 {type:'pwslot-state',ev,state}（上のプロトコル参照）。
     財布 pw_slot_medals_v1 は両本体と単一財布で共有する。 */
  var frameWrap = null, frameEl = null;
  var playingUnit = null; // unitsInfo の1件
  var lampOn = false;
  function ensureFrame() {
    ensureStyle();
    if (frameWrap) return;
    frameWrap = el('div', 'pwslot-frame');
    frameEl = document.createElement('iframe');
    frameEl.title = 'スロット遊戯画面';
    frameEl.setAttribute('allow', 'autoplay');
    frameWrap.appendChild(frameEl);
    document.body.appendChild(frameWrap);
    frameEl.addEventListener('load', function () {
      notifyUnitSpec();
      postToUnit({ type: 'pwslot-req-state' });
    });
    root.addEventListener('message', function (e) {
      if (e.origin !== root.location.origin) return;
      var d = e.data || {};
      if (d.type === 'pwslot-leave') leaveUnit();
      else if (d.type === 'pwslot-lamp') {
        lampOn = !!d.on;
        if (playingUnit && lastMyState && lastMyState.lamp !== lampOn) {
          var next = Object.assign({}, lastMyState, { lamp: lampOn });
          forwardMyState(next, true);
        }
      }
      else if (d.type === 'pwslot-medals' || d.type === 'pwslot-balls') refreshAllBalances();
      else if (d.type === 'pwslot-state' && playingUnit) {
        if (d.unit && d.unit !== playingUnit.id) return;
        var raw = Object.assign({}, d.state || {}, { ev: d.ev || (d.state && d.state.ev) });
        var st = sanitizeSlotState(raw, playingUnit.id, playingUnit.model);
        if (!st) return;
        if (!st.strip && lastMyState && lastMyState.strip) st.strip = lastMyState.strip;
        var immediate = ['bet', 'lever', 'stop', 'payout', 'bonus', 'at', 'snapshot',
          'reach', 'jackpot', 'round', 'hold', 'shoot']
          .indexOf(st.ev) >= 0 || st.jackpot || !!st.reach;
        forwardMyState(st, immediate);
      }
    });
  }
  function openUnit(unitId) {
    var info = unitsInfo().filter(function (i) { return i.id === unitId; })[0];
    if (!info) return;
    /* 他プレイヤー/NPCが打っている台は着席でなく観戦へ（タップ/一覧/近接共通。
       同じ席にほかの人が座れない排他。切断保持中も観戦導線） */
    var seat0 = unitSeat(unitId);
    if (seat0.occupied) {
      openSpectate(unitId); /* 実プレイヤー／オフラインNPC観戦 */
      return;
    }
    ensureFrame();
    ensureSpecChip();
    hooks.closeSheets(null);
    if (ov) ov.classList.remove('show');
    view = 'play';
    playingUnit = info;
    lampOn = false;
    mySpecN = 0;
    lastMyState = null;
    /* 台単位で着席を宣言（他端末に「プレイ中」が見え、観戦できる） */
    var n = net();
    if (n && n.sit) {
      n.sit(machineIdForUnit(info.id));
      if (n.setSpecAllow) n.setSpecAllow(machineIdForUnit(info.id), specOn);
    }
    renderSpecChip();
    /* 遊戯中はホール音を通常の1/5（旧水準比1/20）に。両機種共通経路 */
    if (root.PWArcadeSound && root.PWArcadeSound.setPachiDuck) root.PWArcadeSound.setPachiDuck(true);
    hooks.sfx('sit');
    hooks.onSeatUnit(info);
    var q = new URLSearchParams({
      arcade: '1',
      from: 'arcade',
      unit: info.id,
      no: String(info.no),
      row: String(info.row || ''),
      name: info.name,
      model: info.model || 'luminous',
      base: [info.base.games, info.base.big, info.base.reg, info.base.diff,
             info.base.cur, info.base.grape, info.base.cherry].join(',')
    });
    /* パチンコは設定なし。スロットだけ setting を渡す */
    if (info.kind !== 'pachinko') q.set('setting', String(info.setting));
    frameEl.title = info.name + ' ' + info.no + '番台 遊戯画面';
    /* 先に表示してから読み込む（非表示のまま初期化すると
       本体側のキャンバスサイズが0になる） */
    frameWrap.classList.add('show');
    frameEl.src = (info.page || 'slot.html') + '?' + q.toString();
  }
  function leaveUnit() {
    if (view !== 'play') return;
    var info = playingUnit;
    view = null;
    playingUnit = null;
    lampOn = false;
    mySpecN = 0;
    lastMyState = null;
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
    pendingState = null;
    renderSpecChip();
    /* 離席を宣言（観戦者には空席通知が届き、着席導線へ移れる） */
    var n = net();
    if (n && n.stand) n.stand();
    if (root.PWArcadeSound && root.PWArcadeSound.setPachiDuck) root.PWArcadeSound.setPachiDuck(false);
    if (frameWrap) frameWrap.classList.remove('show');
    if (frameEl) frameEl.src = 'about:blank';
    hooks.sfx('close');
    refreshAllBalances();
    hooks.refreshCoinPill();
    if (info) hooks.onLeaveUnit(info);
  }

  /* ---------------- 公開 API ---------------- */
  root.PWArcadeSlot = {
    units: UNITS,
    rows: ROWS,
    counterPos: COUNTER_POS,
    unitsInfo: unitsInfo,
    settingsForDate: settingsForDate,
    hintFor: hintFor,
    medals: medals,
    buyMedals: buyMedals,
    cashOut: cashOut,
    /* メダル単価（20コイン=1メダル） */
    COINS_PER_MEDAL: COINS_PER_MEDAL,
    balls: balls,
    buyBalls: buyBalls,
    cashOutBalls: cashOutBalls,
    COINS_PER_BALL: COINS_PER_BALL,
    BALLS_PER_MEDAL: BALLS_PER_MEDAL,
    counters: COUNTERS,
    cornerZone: function () { return cornerZone; },
    openCorner: openCorner,
    openUnit: openUnit,
    openCounter: openCounter,
    closeAll: closeAll,
    leaveUnit: leaveUnit,
    setHooks: setHooks,
    /* 観戦（arcade.html の net イベントから配線する） */
    openSpectate: openSpectate,
    closeSpectate: closeSpectate,
    spectatingUnit: function () { return spectating ? spectating.info.id : null; },
    unitSeat: unitSeat,
    specOn: function () { return specOn; },
    setSpecOn: setSpecOn,
    onSpecState: onSpecState,
    onSpecCount: onSpecCount,
    onSpecOff: onSpecOff,
    onSpecVacant: onSpecVacant,
    onSpecHold: onSpecHold,
    onSitDenied: onSitDenied,
    onSeatChange: onSeatChange,
    onConn: onConn,
    onModeChange: onModeChange,
    /* テスト用（純粋関数） */
    _spec: {
      machineIdForUnit: machineIdForUnit,
      unitIdFromMachine: unitIdFromMachine,
      sanitizeSlotState: sanitizeSlotState,
      glyphFor: glyphFor,
    },
    onMedalsChange: function (cb) { if (typeof cb === 'function') medalListeners.push(cb); },
    onBallsChange: function (cb) { if (typeof cb === 'function') ballListeners.push(cb); },
    /* 3Dフロア表示用: 座っている台とペカり中の台 */
    seatUnit: function () { return playingUnit ? playingUnit.id : null; },
    lampUnit: function () { return playingUnit && lampOn ? playingUnit.id : null; },
    isOpen: function () { return !!view; }
  };
})();
