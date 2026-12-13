/* ============================================================
   arcade_slot.js — パチ屋「ルミナスセブン」棟の台・経済・入口
   ------------------------------------------------------------
   パチ屋棟（ワールド左1280）に1列5台×10列で設置された複数台。
   1列目=ジャグラー系（ルミナスセブン5台）、2列目=まじょさば
   アニメスロット5台、3〜10列目=空き列（近日導入）。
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
     共通コイン → メダル購入（1コイン=10メダル、10枚単位）
     → 遊戯（ベット・払い出しはメダル）
     → カウンターで換金（10メダル=1コイン、端数はメダルで残る）
     → 景品交換（メダルでのみ買える限定景品）

   保存: pw_slot_medals_v1 / pw_slot_sessions_v1 /
         pw_slot_day_stats_v1（いずれもクラウド同期対象キー）
   公開 API: window.PWArcadeSlot
   ============================================================ */
(function () {
  'use strict';
  var root = (typeof window !== 'undefined') ? window : globalThis;
  if (root.PWArcadeSlot) return;

  /* ---------------- 定数 ---------------- */
  var MEDAL_KEY = 'pw_slot_medals_v1';
  var DAY_STATS_KEY = 'pw_slot_day_stats_v1';
  var SESSION_KEY = 'pw_slot_sessions_v1';
  var UNITS = (root.PW_ARCADE_SLOT_UNITS || []).slice();
  var MODELS = root.PW_ARCADE_SLOT_MODELS || {};
  var ROWS = (root.PW_ARCADE_ROWS || root.PW_ARCADE_ISLANDS || []).slice();
  var COUNTER_POS = root.PW_ARCADE_SLOT_COUNTER || { x: 1100, y: 1471 };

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
     設定は機種ごとに1〜6を日付シードでシャッフルして割り当てる。
     1列5台のため毎日どれか1設定が欠けるが、設定6だけは必ず
     1台入れる（欠けるのは1〜5のどれか、日替わり）。
     ルミナスセブンは従来シードを維持する。カウンター初期値も
     同じシードで決定的に生成し、全端末で同じ数字が見える。 */
  function settingsForDate(dateStr) {
    var map = {};
    var byModel = {};
    UNITS.forEach(function (u) {
      var m = u.model || 'luminous';
      (byModel[m] = byModel[m] || []).push(u);
    });
    Object.keys(byModel).forEach(function (model) {
      var seedKey = model === 'luminous'
        ? 'pw-slot-settings:' + dateStr
        : 'pw-slot-settings:' + dateStr + ':' + model;
      var rng = mulberry32(hashStr(seedKey));
      var arr = [1, 2, 3, 4, 5, 6];
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(rng() * (i + 1));
        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      var n = byModel[model].length;
      var picked = arr.slice(0, Math.min(n, arr.length));
      if (n >= 2 && n < arr.length && picked.indexOf(6) < 0) {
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
  function unitsInfo(dateStr) {
    dateStr = dateStr || todayStr();
    var settings = settingsForDate(dateStr);
    var ds = dateStr === todayStr() ? loadDayStats() : { units: {} };
    return UNITS.map(function (u) {
      var setting = settings[u.id];
      var base = baseStatsForDate(dateStr, u.id, setting);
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
        row: u.row, face: u.face, x: u.x, y: u.y,
        page: model.page || 'slot.html', genre: model.genre || '', emoji: model.emoji || '🎰',
        setting: setting, base: base, stats: stats,
        /* 示唆はジャグラー系のBIG/REG尤度。アニメスロットには
           当てはまらないので「新台」表示に留める */
        hint: u.model === 'majosaba'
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
  /* メダル購入: 1コイン = 10メダル（10枚単位） */
  function buyMedals(coins) {
    coins = Math.floor(Number(coins) || 0);
    if (coins <= 0) return { ok: false, reason: 'amount' };
    if (!root.PWCurrency || !root.PWCurrency.spend(coins, 'メダル購入')) {
      return { ok: false, reason: 'coins' };
    }
    setMedals(loadMedals() + coins * 10);
    return { ok: true, medals: loadMedals(), got: coins * 10 };
  }
  /* 換金: 10メダル = 1コイン（10枚単位、端数はメダルで残る） */
  function cashOut(medalAmount) {
    var have = loadMedals();
    var want = medalAmount == null ? have : Math.min(have, Math.floor(Number(medalAmount) || 0));
    var units10 = Math.floor(want / 10);
    if (units10 <= 0) return { ok: false, reason: 'amount', medals: have };
    setMedals(have - units10 * 10);
    if (root.PWCurrency) root.PWCurrency.earn(units10, 'メダル換金');
    return { ok: true, coins: units10, medals: loadMedals(), used: units10 * 10 };
  }

  /* ---------------- フック（arcade.html から注入） ---------------- */
  var hooks = {
    sfx: function () {}, toast: function () {}, closeSheets: function () {},
    refreshCoinPill: function () {}, equipPrize: function () {},
    warpTo: function () {}, getSlotSeat: function () { return null; },
    spectateSlot: function () {}, onSeatUnit: function () {}, onLeaveUnit: function () {}
  };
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
    /* 遊戯画面（slot.html 埋め込み） */
    '.pwslot-frame{position:fixed;inset:0;z-index:100000;display:none;background:#0d0620}',
    '.pwslot-frame.show{display:block}',
    '.pwslot-frame iframe{width:100%;height:100%;border:0;display:block}'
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
  function balanceBar() {
    var bar = el('div', 'pwslot-bal');
    var c = el('div', 'b'); c.innerHTML = '<small>🪙 共通コイン</small><span data-bal="coins">' + fmt(coins()) + '</span>';
    var m = el('div', 'b'); m.innerHTML = '<small>🎰 メダル</small><span data-bal="medals">' + fmt(medals()) + '</span>';
    bar.append(c, m);
    return bar;
  }
  function refreshAllBalances() {
    if (!panel) return;
    panel.querySelectorAll('[data-bal="coins"]').forEach(function (e) { e.textContent = fmt(coins()); });
    panel.querySelectorAll('[data-bal="medals"]').forEach(function (e) { e.textContent = fmt(medals()); });
  }
  if (root.PWCurrency && root.PWCurrency.onChange) {
    root.PWCurrency.onChange(function () { refreshAllBalances(); hooks.refreshCoinPill(); });
  }

  /* ---------------- 台一覧 ---------------- */
  function openCorner() {
    openOverlay();
    view = 'corner';
    hooks.sfx('open');
    panel.innerHTML = '';
    panel.appendChild(head('🎰 パチ屋ルミナスセブン',
      '1列5台×10列。列ごとに機種が違い、台ごとに設定が日替わり。データカウンターと示唆で台を選ぼう。遊戯はメダル制（1コイン=10メダル）。'));
    panel.appendChild(balanceBar());
    var infos = unitsInfo();
    ROWS.forEach(function (rowDef) {
      var model = MODELS[rowDef.model] || {};
      if (rowDef.kind !== 'slot') {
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
        if (info.model === 'majosaba') {
          mid.appendChild(el('div', 'dc', 'アニメスロット ／ 設定は日替わり ／ データは台で確認'));
        } else {
          var gosen = (st.big + st.reg) > 0 ? Math.round(st.games / (st.big + st.reg)) : 0;
          mid.appendChild(el('div', 'dc',
            '総回転 ' + fmt(st.games) + 'G ／ BIG ' + st.big + ' ／ REG ' + st.reg +
            ' ／ 合算 1/' + gosen + ' ／ 差枚 ' + (st.diff >= 0 ? '+' : '') + fmt(st.diff)));
        }
        var hint = el('span', 'pwslot-hint h' + info.hint.level, info.hint.label);
        b.append(no, mid, hint);
        b.onclick = function () { openUnit(info.id); };
        panel.appendChild(b);
      });
    });
    var row = el('div', 'pwslot-btnrow');
    var counterBtn = el('button', 'pwslot-big', '💱 カウンター（購入・換金・景品）');
    counterBtn.onclick = function () { openCounter(); };
    row.appendChild(counterBtn);
    var seat = hooks.getSlotSeat && hooks.getSlotSeat();
    if (seat && seat.occupants && seat.occupants.length) {
      var specBtn = el('button', 'pwslot-sub2', '👀 観戦');
      specBtn.onclick = function () { closeAll(); hooks.spectateSlot(); };
      row.appendChild(specBtn);
    }
    panel.appendChild(row);
    panel.appendChild(el('div', 'pwslot-sub',
      'メダルはカウンターで購入・換金。換金前にメダルでしか買えない限定景品もあるよ。3〜10列目は空き列で、新台を順次導入予定。'));
  }

  /* ---------------- カウンター（景品交換所） ---------------- */
  var counterTab = 'buy';
  function openCounter(tab) {
    openOverlay();
    view = 'counter';
    if (tab) counterTab = tab;
    hooks.sfx('open');
    renderCounter();
  }
  function renderCounter() {
    panel.innerHTML = '';
    panel.appendChild(head('💱 カウンター（景品交換所）',
      'メダル購入は1コイン=10メダル。換金は10メダル=1コイン（端数はメダルで残る）。景品はメダルでのみ交換できる限定品。'));
    panel.appendChild(balanceBar());
    var tabs = el('div', 'pwslot-tabs');
    [['buy', '🎰 メダル購入'], ['cash', '🪙 換金'], ['prize', '🧸 景品交換']].forEach(function (t) {
      var b = el('button', counterTab === t[0] ? 'on' : '', t[1]);
      b.dataset.tab = t[0];
      b.onclick = function () { counterTab = t[0]; hooks.sfx('tap'); renderCounter(); };
      tabs.appendChild(b);
    });
    panel.appendChild(tabs);
    var body = el('div');
    body.id = 'pwslotCounterBody';
    panel.appendChild(body);
    if (counterTab === 'buy') renderBuy(body);
    else if (counterTab === 'cash') renderCash(body);
    else renderPrizes(body);
    var row = el('div', 'pwslot-btnrow');
    var back = el('button', 'pwslot-sub2', '🎰 台一覧へ戻る');
    back.onclick = openCorner;
    row.appendChild(back);
    panel.appendChild(row);
  }
  function renderBuy(body) {
    body.appendChild(el('div', 'pwslot-sub', '共通コインでメダルを買う（10枚単位）。'));
    var amt = el('div', 'pwslot-amt');
    [1, 5, 10, 50, 100].forEach(function (c) {
      var b = el('button', '', c + 'コイン\n→ ' + fmt(c * 10) + 'メダル');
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
    var canCoins = Math.floor(have / 10);
    body.appendChild(el('div', 'pwslot-sub',
      'メダル ' + fmt(have) + '枚 → 最大 ' + fmt(canCoins) + 'コインに換金できる（端数 ' + (have % 10) + '枚はメダルで残る）。'));
    var amt = el('div', 'pwslot-amt');
    [100, 500, 1000].forEach(function (m) {
      var b = el('button', '', fmt(m) + 'メダル\n→ ' + fmt(m / 10) + 'コイン');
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
      else { hooks.sfx('error'); hooks.toast('換金できるメダルが足りないよ（10枚単位）', false); }
      renderCounter();
    }
  }
  function renderPrizes(body) {
    body.appendChild(el('div', 'pwslot-sub', 'ここでしか買えない限定景品。換金する前にメダルで交換しよう。'));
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
      mid.appendChild(el('div', 'ds', typeLabel + ' ／ カウンター限定'));
      row.appendChild(mid);
      var b = el('button', '', owned ? '所持済み' : fmt(p.medalPrice) + 'メダル');
      b.disabled = owned || medals() < p.medalPrice;
      b.onclick = function () {
        if (medals() < p.medalPrice) { hooks.sfx('error'); return; }
        setMedals(medals() - p.medalPrice);
        if (g.grantPrize(p.id)) {
          hooks.sfx('match');
          hooks.equipPrize(p);
          hooks.toast('🧸 ' + p.name + ' を交換して装備したよ！', false);
        } else {
          setMedals(medals() + p.medalPrice); // 付与失敗時は返金
          hooks.sfx('error');
        }
        renderCounter();
      };
      row.appendChild(b);
      body.appendChild(row);
    });
  }

  /* ---------------- 遊戯（機種本体HTMLを全画面で開く） ----------------
     ジャグラー系=slot.html／まじょさば=majosaba_slot.html。
     受け渡しは共通: ?arcade=1&unit=&no=&row=&name=&model=&setting=&base=
     離席は本体から postMessage {type:'pwslot-leave'}（戻る導線1つ）、
     ランプ告知 {type:'pwslot-lamp',on}、メダル変動 {type:'pwslot-medals'}。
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
    root.addEventListener('message', function (e) {
      if (e.origin !== root.location.origin) return;
      var d = e.data || {};
      if (d.type === 'pwslot-leave') leaveUnit();
      else if (d.type === 'pwslot-lamp') lampOn = !!d.on;
      else if (d.type === 'pwslot-medals') refreshAllBalances();
    });
  }
  function openUnit(unitId) {
    var info = unitsInfo().filter(function (i) { return i.id === unitId; })[0];
    if (!info) return;
    ensureFrame();
    hooks.closeSheets(null);
    if (ov) ov.classList.remove('show');
    view = 'play';
    playingUnit = info;
    lampOn = false;
    /* 遊戯中はホール音を通常の1/5（旧水準比1/20）に。両機種共通経路 */
    if (root.PWArcadeSound && root.PWArcadeSound.setPachiDuck) root.PWArcadeSound.setPachiDuck(true);
    hooks.sfx('sit');
    hooks.onSeatUnit(info);
    var q = new URLSearchParams({
      arcade: '1',
      unit: info.id,
      no: String(info.no),
      row: String(info.row || ''),
      name: info.name,
      model: info.model || 'luminous',
      setting: String(info.setting),
      base: [info.base.games, info.base.big, info.base.reg, info.base.diff,
             info.base.cur, info.base.grape, info.base.cherry].join(',')
    });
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
    openCorner: openCorner,
    openUnit: openUnit,
    openCounter: openCounter,
    closeAll: closeAll,
    leaveUnit: leaveUnit,
    setHooks: setHooks,
    onMedalsChange: function (cb) { if (typeof cb === 'function') medalListeners.push(cb); },
    /* 3Dフロア表示用: 座っている台とペカり中の台 */
    seatUnit: function () { return playingUnit ? playingUnit.id : null; },
    lampUnit: function () { return playingUnit && lampOn ? playingUnit.id : null; },
    isOpen: function () { return !!view; }
  };
})();
