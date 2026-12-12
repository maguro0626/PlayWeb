/* ============================================================
   arcade_slot.js — ゲーセン内スロットコーナー
   ------------------------------------------------------------
   スロットはゲームページへ遷移せず、フロアに設置された複数台に
   その場で座って遊ぶ。台ごとに設定（1〜6）が割り当てられ、
   日付シードで日毎に更新される（全端末で同じ配置）。
   設定は直接表示せず、データカウンター（総回転・BIG/REG・差枚）
   と示唆（高設定の可能性）で読ませる実機の作法に寄せる。

   メダル経済（本物の流れ）:
     共通コイン → メダル購入（1コイン=10メダル、10枚単位）
     → 遊戯（ベット・払い出しはメダル）
     → カウンターで換金（10メダル=1コイン、端数はメダルで残る）
     → 景品交換（メダルでのみ買える限定景品）

   抽選・リール制御・払い出しは slot.html の実機水準ロジック
   （設定別抽選テーブル、引き込み制御、ペカリ告知、BIG/REG
   ボーナス内部）を踏襲。表示＝判定を守る。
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
  var SESSION_KEY = 'pw_slot_sessions_v1';
  var DAY_STATS_KEY = 'pw_slot_day_stats_v1';
  var UNITS = (root.PW_ARCADE_SLOT_UNITS || []).slice();
  var COUNTER_POS = root.PW_ARCADE_SLOT_COUNTER || { x: 745, y: 1340 };

  /* 図柄とリール配列（slot.html と同一） */
  var REELS = [
    ['A','P','G','C','G','P','E','G','R','P','G','C','P','M','G','P','B','G','R','P','E'],
    ['B','P','G','P','E','G','R','P','G','M','P','A','G','P','R','E','P','G','R','P','P'],
    ['P','G','E','P','G','B','P','G','R','P','A','G','P','M','G','P','E','G','R','P','P']
  ];
  var LINES = [[1,1,1],[0,0,0],[2,2,2],[0,1,2],[2,1,0]];
  var BET_LINES = { 1: [0], 2: [0,1,2], 3: [0,1,2,3,4] };
  var SYM_VIEW = {
    A: { t: '7', cls: 'symA' }, B: { t: '7', cls: 'symB' }, R: { t: 'BAR', cls: 'symR' },
    G: { t: '🍇', cls: 'symE' }, E: { t: '🔔', cls: 'symE' }, C: { t: '🍒', cls: 'symE' },
    P: { t: '↻', cls: 'symP' }, M: { t: '🐱', cls: 'symE' }
  };

  /* 抽選テーブル（設定1〜6・slot.html と同一の公表スペック準拠値） */
  var DENOM = 65536;
  var REPLAY_W = 7700;
  var GRAPE_W  = [9450, 9450, 9450, 9450, 9450, 9975];
  var RARE_W   = 60;
  var BIG_W    = [240, 243, 243, 253, 253, 257];
  var REG_W    = [149, 164, 198, 208, 257, 257];
  var SOLO_BIG_W = [168, 170, 172, 175, 179, 181];
  var SOLO_REG_W = [104, 114, 138, 146, 180, 180];
  var CHERRY_TOTAL_W = 1986;
  var PAY = { grape: 8, grapeBonus: 14, bell: 14, mascot: 10 };
  var BIG_NET_CAP = 244, REG_NET_CAP = 100;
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

  /* ---------------- 日替わり設定＋データカウンター ----------------
     設定は「1〜6が1台ずつ」を日付シードでシャッフルして割り当てる。
     高設定（6）が毎日どこかの台に入るので、データを読み比べて
     台を選ぶ楽しみになる。カウンター初期値も同じシードで決定的に
     生成し、全端末で同じ数字が見える。 */
  function settingsForDate(dateStr) {
    var rng = mulberry32(hashStr('pw-slot-settings:' + dateStr));
    var arr = [1, 2, 3, 4, 5, 6];
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    var map = {};
    UNITS.forEach(function (u, i) { map[u.id] = arr[i % arr.length]; });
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
    return { games: games, big: big, reg: reg, diff: diff };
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

  /* 自分の今日の実績（台ごと）を初期値に足して表示する */
  function loadDayStats() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(DAY_STATS_KEY);
      var p = raw ? JSON.parse(raw) : null;
      if (p && p.date === todayStr() && p.units) return p;
    } catch (e) {}
    return { date: todayStr(), units: {} };
  }
  function saveDayStats(ds) {
    try { if (root.localStorage) root.localStorage.setItem(DAY_STATS_KEY, JSON.stringify(ds)); } catch (e) {}
  }
  function addDayStat(unitId, d) {
    var ds = loadDayStats();
    var u = ds.units[unitId] || (ds.units[unitId] = { games: 0, big: 0, reg: 0, diff: 0 });
    u.games += d.games || 0; u.big += d.big || 0; u.reg += d.reg || 0; u.diff += d.diff || 0;
    saveDayStats(ds);
  }
  function unitsInfo(dateStr) {
    dateStr = dateStr || todayStr();
    var settings = settingsForDate(dateStr);
    var ds = dateStr === todayStr() ? loadDayStats() : { units: {} };
    return UNITS.map(function (u) {
      var setting = settings[u.id];
      var base = baseStatsForDate(dateStr, u.id, setting);
      var mine = ds.units[u.id] || { games: 0, big: 0, reg: 0, diff: 0 };
      var stats = {
        games: base.games + mine.games, big: base.big + mine.big,
        reg: base.reg + mine.reg, diff: base.diff + mine.diff
      };
      return {
        id: u.id, no: u.no, name: u.name, x: u.x, y: u.y,
        setting: setting, stats: stats, hint: hintFor(stats)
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

  /* ---------------- 台セッション（クレジット・持ち越し等） ---------------- */
  function loadSessions() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(SESSION_KEY);
      var p = raw ? JSON.parse(raw) : null;
      if (p && typeof p === 'object') return p;
    } catch (e) {}
    return {};
  }
  function saveSession(unitId, sess) {
    var all = loadSessions();
    all[unitId] = sess;
    try { if (root.localStorage) root.localStorage.setItem(SESSION_KEY, JSON.stringify(all)); } catch (e) {}
  }
  function freshSession() {
    return {
      credit: 0, mode: 'normal', heldBonus: null, announced: false,
      sgLeft: 0, jac: 0, jacLeft: 0, regLeft: 0, bonusNet: 0,
      freeNext: false, totalGames: 0, lastPos: [3, 10, 17]
    };
  }

  /* ---------------- 抽選・リール制御（slot.html 踏襲） ---------------- */
  function buildTable(setting, mode) {
    var s = clamp(setting, 1, 6) - 1;
    if (mode === 'sg')  return [ {k:'grape',w:34000}, {k:'replay',w:11916}, {k:'cherry',w:800}, {k:'bell',w:60}, {k:'mascot',w:60}, {k:'hase',w:DENOM-34000-11916-800-60-60} ];
    if (mode === 'jac') return [ {k:'grape',w:56000}, {k:'replay',w:800}, {k:'cherry',w:800}, {k:'hase',w:DENOM-56000-800-800} ];
    if (mode === 'reg') return [ {k:'grape',w:48000}, {k:'replay',w:1200}, {k:'cherry',w:800}, {k:'hase',w:DENOM-48000-1200-800} ];
    var chBig = BIG_W[s] - SOLO_BIG_W[s], chReg = REG_W[s] - SOLO_REG_W[s];
    var cherrySolo = CHERRY_TOTAL_W - chBig - chReg;
    var list = [
      { k:'replay', w: REPLAY_W },
      { k:'grape', w: GRAPE_W[s] },
      { k:'cherry', w: cherrySolo },
      { k:'bell', w: RARE_W },
      { k:'mascot', w: RARE_W },
      { k:'big', w: SOLO_BIG_W[s], bonus:'big', via:'solo' },
      { k:'reg', w: SOLO_REG_W[s], bonus:'reg', via:'solo' },
      { k:'cherry', w: chBig, bonus:'big', via:'cherry' },
      { k:'cherry', w: chReg, bonus:'reg', via:'cherry' }
    ];
    var used = list.reduce(function (a, e) { return a + e.w; }, 0);
    list.push({ k:'hase', w: DENOM - used });
    return list;
  }
  function drawFlag(setting, mode, heldBonus) {
    var table = buildTable(setting, mode);
    var r = Math.random() * DENOM, acc = 0, hit = { k:'hase' };
    for (var i = 0; i < table.length; i++) { acc += table[i].w; if (r < acc) { hit = table[i]; break; } }
    var flag = { role: hit.k, bonus: hit.bonus || null, via: hit.via || null };
    if (heldBonus && flag.bonus) {
      flag.bonus = null; flag.via = null;
      if (flag.role === 'big' || flag.role === 'reg') flag.role = 'hase';
    }
    return flag;
  }
  function planAnnouncement(carried) {
    var r = Math.random(), timing;
    if (carried) timing = r < 0.80 ? 'lever' : 'stop3';
    else timing = r < 0.25 ? 'lever' : r < 0.30 ? 'stop1' : r < 0.40 ? 'stop2' : 'stop3';
    var p = Math.random();
    var pattern = p < 0.85 ? 'steady' : p < 0.93 ? 'blink' : p < 0.98 ? 'fade' : 'rainbow';
    return { timing: timing, pattern: pattern };
  }
  function symAt(reel, idx) { return REELS[reel][((idx % 21) + 21) % 21]; }
  function windowAt(reel, midIdx) { return [symAt(reel, midIdx - 1), symAt(reel, midIdx), symAt(reel, midIdx + 1)]; }
  function lineSyms(windows, li) { var L = LINES[li]; return [windows[0][L[0]], windows[1][L[1]], windows[2][L[2]]]; }
  function evalWinsL(windows, bet) {
    var out = { grape:false, bell:false, mascot:false, replay:false, big:false, reg:false, cherryPay:0, winLines:[] };
    var lines = BET_LINES[clamp(bet || 3, 1, 3)];
    lines.forEach(function (li) {
      var t = lineSyms(windows, li).join('');
      if (t === 'GGG') { out.grape = true; out.winLines.push(li); }
      else if (t === 'EEE') { out.bell = true; out.winLines.push(li); }
      else if (t === 'MMM') { out.mascot = true; out.winLines.push(li); }
      else if (t === 'PPP') { out.replay = true; out.winLines.push(li); }
      else if (t === 'AAA') { out.big = true; out.winLines.push(li); }
      else if (t === 'BBB') { out.reg = true; out.winLines.push(li); }
      if (windows[0][LINES[li][0]] === 'C') out.cherryPay = 1;
    });
    return out;
  }
  function evalWins(windows) { return evalWinsL(windows, 3); }
  function hasPayWin(w) { return w.grape || w.bell || w.mascot || w.replay || w.big || w.reg || w.cherryPay > 0; }
  function bonusSymOf(bonus) { return bonus === 'big' ? 'A' : 'B'; }
  function isReachMe(windows) {
    if (hasPayWin(evalWins(windows))) return false;
    function fam(s) { return s === 'A' || s === 'B' || s === 'R'; }
    for (var li = 0; li < 5; li++) {
      var t = lineSyms(windows, li);
      var f = t.filter(fam).length;
      if ((f >= 2 && t[0] !== t[2]) || f === 3) return true;
      if (t.join('') === 'RRR') return true;
      var j = t.join('');
      if (j === 'AAR' || j === 'RAA' || j === 'BBR' || j === 'RBB' || j === 'ARA' || j === 'BRB') return true;
    }
    return false;
  }
  function isChanceEye(windows) {
    if (hasPayWin(evalWins(windows))) return false;
    if (isReachMe(windows)) return true;
    var g = 0;
    windows.forEach(function (win) { win.forEach(function (s) { if (s === 'G') g++; }); });
    return g >= 3;
  }
  function linesAliveFor(windows, reelIdx, candWin, sym) {
    var test = windows.slice(); test[reelIdx] = candWin;
    var alive = 0, tenpai = 0, centerAlive = 0, centerTenpai = 0;
    for (var li = 0; li < 5; li++) {
      var L = LINES[li], ok = true, stoppedCount = 0, match = 0;
      for (var r = 0; r < 3; r++) {
        if (!test[r]) continue;
        stoppedCount++;
        if (test[r][L[r]] === sym) match++; else { ok = false; break; }
      }
      if (ok && stoppedCount > 0) {
        alive++;
        var isTenpai = stoppedCount === 2 && match === 2;
        if (isTenpai) tenpai++;
        if (li === 0) { centerAlive++; if (isTenpai) centerTenpai++; }
      }
    }
    return { alive: alive, tenpai: tenpai, centerAlive: centerAlive, centerTenpai: centerTenpai };
  }
  function chooseSlip(reelIdx, pressIdx, ctx) {
    var flag = ctx.flag;
    var wantSym = flag.role === 'grape' ? 'G' : flag.role === 'bell' ? 'E'
      : flag.role === 'mascot' ? 'M' : flag.role === 'replay' ? 'P' : null;
    var bonus = flag.bonus || ctx.heldBonus || null;
    var bSym = bonus ? bonusSymOf(bonus) : null;
    var best = 0, bestScore = -1e9;
    for (var s = 0; s <= 4; s++) {
      var mid = pressIdx - s;
      var win = windowAt(reelIdx, mid);
      var test = ctx.stopped.slice(); test[reelIdx] = win;
      var allStopped = test.every(function (w) { return !!w; });
      var score = -s * 2 + Math.random() * 0.5;
      if (allStopped) {
        var w = evalWins(test);
        var flagWin =
          (flag.role === 'grape' && w.grape) || (flag.role === 'bell' && w.bell) ||
          (flag.role === 'mascot' && w.mascot) || (flag.role === 'replay' && w.replay) ||
          (flag.role === 'cherry' && w.cherryPay > 0) ||
          (bonus === 'big' && w.big) || (bonus === 'reg' && w.reg);
        if (hasPayWin(w) && !flagWin) score -= 100000;
        if (flagWin && w.winLines) {
          if (w.winLines.indexOf(0) >= 0) score += 1500;
          else if (w.winLines.indexOf(1) >= 0 || w.winLines.indexOf(2) >= 0) score += 900;
        }
        if (w.grape && flag.role === 'grape') score += 50000;
        if (w.bell && flag.role === 'bell') score += 50000;
        if (w.mascot && flag.role === 'mascot') score += 50000;
        if (w.replay && flag.role === 'replay') score += 50000;
        if (w.cherryPay && flag.role === 'cherry') score += 50000 + w.cherryPay * 100;
        if (w.big && bonus === 'big') score += 90000;
        if (w.reg && bonus === 'reg') score += 90000;
        if (!hasPayWin(w)) {
          if (bonus && isReachMe(test)) score += 4000;
          else if (flag.role === 'grape' && isChanceEye(test)) score += 3000;
          else if (flag.role === 'cherry' && isChanceEye(test)) score += 2000;
          else if (!bonus && ctx.makeReach && isReachMe(test)) score += 3500;
          if (bSym) score += linesAliveFor(test, reelIdx, win, bSym).tenpai * 60;
        }
      } else {
        var targets = [];
        if (wantSym) targets.push([wantSym, flag.role]);
        if (bSym) targets.push([bSym, 'bonus']);
        if (reelIdx === 0) {
          if (flag.role === 'cherry') {
            var killsBonus = bSym ? linesAliveFor(ctx.stopped, 0, win, bSym).alive === 0 : false;
            if (!killsBonus) {
              if (win[1] === 'C') score += 30000;
              else if (win.indexOf('C') >= 0) score += 20000;
            }
          } else if (win.indexOf('C') >= 0) score -= 60000;
        }
        var targetEvals = [];
        targets.forEach(function (tg) {
          var a = linesAliveFor(ctx.stopped, reelIdx, win, tg[0]);
          targetEvals.push({ tag: tg[1], a: a });
          if (a.alive === 0) score -= 20000;
          else {
            score += a.alive * 120 + a.tenpai * 500;
            if (tg[1] === 'bonus') score += a.centerAlive * 160 + a.centerTenpai * 300;
          }
        });
        var bEv = null, sEv = null;
        targetEvals.forEach(function (e) { if (e.tag === 'bonus') bEv = e; else sEv = e; });
        if (bEv && sEv) {
          if (bEv.a.alive > 0 && sEv.a.alive === 0) score += 1000;
          else if (bEv.a.alive === 0 && sEv.a.alive > 0) score -= 1000;
        }
        var stoppedIdx = ctx.stopped.map(function (w2, i) { return w2 ? i : -1; })
          .filter(function (i) { return i >= 0; });
        if (stoppedIdx.length === 1) {
          var rem = [0, 1, 2].filter(function (i) { return i !== reelIdx && i !== stoppedIdx[0]; })[0];
          var base = ctx.stopped.slice(); base[reelIdx] = win;
          var dead = 0;
          for (var p = 0; p < 21; p++) {
            var alivePress = false;
            for (var s2 = 0; s2 <= 4 && !alivePress; s2++) {
              var t2 = base.slice(); t2[rem] = windowAt(rem, p - s2);
              var w2 = evalWins(t2);
              var fw = (flag.role === 'grape' && w2.grape) || (flag.role === 'bell' && w2.bell) ||
                (flag.role === 'mascot' && w2.mascot) || (flag.role === 'replay' && w2.replay) ||
                (flag.role === 'cherry' && w2.cherryPay > 0) ||
                (bonus === 'big' && w2.big) || (bonus === 'reg' && w2.reg);
              if (!hasPayWin(w2) || fw) alivePress = true;
            }
            if (!alivePress) dead++;
          }
          if (dead > 0) score -= 80000 + dead * 1000;
        }
        if (bSym) score += linesAliveFor(ctx.stopped, reelIdx, win, bSym).tenpai * 200;
      }
      if (score > bestScore) { bestScore = score; best = s; }
    }
    return best;
  }
  function payoutOf(wins, mode) {
    var p = 0;
    var inBonus = mode === 'sg' || mode === 'jac' || mode === 'reg';
    if (wins.grape) p += inBonus ? PAY.grapeBonus : PAY.grape;
    if (wins.bell) p += PAY.bell;
    if (wins.mascot) p += PAY.mascot;
    p += wins.cherryPay || 0;
    return p;
  }

  /* ---------------- フック（arcade.html から注入） ---------------- */
  var hooks = {
    sfx: function () {}, toast: function () {}, closeSheets: function () {},
    refreshCoinPill: function () {}, equipPrize: function () {},
    warpTo: function () {}, getSlotSeat: function () { return null; },
    spectateSlot: function () {}
  };
  function setHooks(h) { Object.assign(hooks, h || {}); }

  /* ---------------- UI ---------------- */
  var CSS = [
    '.pwslot-ov{position:fixed;inset:0;z-index:70;display:none;align-items:flex-end;justify-content:center;',
    'background:rgba(4,6,18,.62);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);',
    '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;',
    'font-family:"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif;color:#eef2ff}',
    '.pwslot-ov.show{display:flex}',
    '.pwslot-panel{width:min(580px,100%);max-height:calc(100dvh - 40px);overflow-y:auto;overscroll-behavior:contain;',
    'background:linear-gradient(180deg,#241245,#12082b);border:1px solid rgba(251,191,36,.45);border-bottom:none;',
    'border-radius:24px 24px 0 0;padding:10px 16px calc(16px + env(safe-area-inset-bottom));',
    'box-shadow:0 -16px 48px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.22)}',
    '.pwslot-panel::before{content:"";display:block;width:46px;height:5px;border-radius:99px;background:rgba(255,255,255,.35);margin:2px auto 10px}',
    '.pwslot-head{display:flex;align-items:center;gap:9px}',
    '.pwslot-title{font-size:19px;font-weight:900;letter-spacing:.02em}',
    '.pwslot-sub{font-size:12.5px;color:#c4b5fd;font-weight:700;line-height:1.55;margin-top:3px}',
    '.pwslot-x{margin-left:auto;width:40px;height:40px;flex:none;border-radius:50%;border:1px solid rgba(255,255,255,.3);',
    'background:rgba(255,255,255,.08);color:#fff;font-size:16px;cursor:pointer}',
    '.pwslot-bal{display:flex;gap:8px;flex-wrap:wrap;margin:11px 0}',
    '.pwslot-bal .b{flex:1;min-width:130px;background:rgba(0,0,0,.38);border:1px solid rgba(251,191,36,.4);',
    'border-radius:14px;padding:8px 12px;font-weight:900;font-size:15px;font-variant-numeric:tabular-nums}',
    '.pwslot-bal .b small{display:block;font-size:10.5px;color:#fcd34d;font-weight:800;letter-spacing:.06em}',
    '.pwslot-unit{display:flex;align-items:center;gap:11px;width:100%;text-align:left;cursor:pointer;color:#fff;',
    'background:linear-gradient(135deg,rgba(76,29,149,.75),rgba(30,10,60,.9));border:1px solid rgba(251,191,36,.35);',
    'border-radius:16px;padding:11px 13px;margin-bottom:9px;min-height:64px}',
    '.pwslot-unit:active{transform:scale(.99)}',
    '.pwslot-unit .no{flex:none;width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;',
    'background:linear-gradient(135deg,#f59e0b,#ef4444);font-weight:900;font-size:17px;box-shadow:0 4px 14px rgba(239,68,68,.4)}',
    '.pwslot-unit .mid{flex:1;min-width:0}',
    '.pwslot-unit .nm{font-weight:900;font-size:15px}',
    '.pwslot-unit .dc{font-size:12px;color:#c4b5fd;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.5}',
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
    '.pwslot-prize .ds{font-size:11.5px;color:#c4b5fd;font-weight:700}',
    '.pwslot-prize button{flex:none;min-height:48px;padding:0 14px;border-radius:13px;border:none;cursor:pointer;',
    'background:linear-gradient(135deg,#f59e0b,#ef4444);color:#fff;font-weight:900;font-size:13.5px}',
    '.pwslot-prize button[disabled]{opacity:.45;background:rgba(255,255,255,.14)}',
    /* 遊戯画面 */
    '.pwslot-machine{background:linear-gradient(180deg,#2a1052,#150833);border:2px solid rgba(251,191,36,.55);',
    'border-radius:20px;padding:12px;margin-top:10px;box-shadow:inset 0 1px 0 rgba(255,255,255,.2),0 14px 34px rgba(0,0,0,.5)}',
    '.pwslot-lampRow{display:flex;align-items:center;gap:10px}',
    '.pwslot-lamp{width:34px;height:34px;flex:none;border-radius:50%;background:#334155;border:3px solid #f59e0b;',
    'display:flex;align-items:center;justify-content:center;font-size:16px;transition:background .12s}',
    '.pwslot-lamp.on{background:#fde68a;box-shadow:0 0 26px 8px rgba(253,224,71,.85);animation:pwslotPeka .32s infinite alternate}',
    '@keyframes pwslotPeka{from{transform:scale(1)}to{transform:scale(1.14)}}',
    '.pwslot-zone{flex:1;text-align:center;font-weight:900;font-size:15px;color:#fde68a;min-height:22px}',
    '.pwslot-dc{display:flex;gap:6px;margin-top:9px}',
    '.pwslot-dc .c{flex:1;background:#05070f;border:1px solid rgba(103,232,249,.5);border-radius:10px;',
    'padding:5px 4px;text-align:center;font-variant-numeric:tabular-nums}',
    '.pwslot-dc .k{font-size:9.5px;color:#67e8f9;font-weight:800;letter-spacing:.05em}',
    '.pwslot-dc .v{font-size:15px;font-weight:900}',
    '.pwslot-reels{display:flex;gap:8px;background:#f8fafc;border:4px solid #f59e0b;border-radius:16px;',
    'padding:8px;margin-top:10px;box-shadow:inset 0 0 0 2px rgba(0,0,0,.15)}',
    '.pwslot-reel{flex:1;height:144px;overflow:hidden;border-radius:10px;background:linear-gradient(180deg,#e2e8f0,#fff 30%,#fff 70%,#e2e8f0);',
    'position:relative}',
    '.pwslot-strip{position:absolute;left:0;right:0;top:0;will-change:transform}',
    '.pwslot-cell{height:56px;display:flex;align-items:center;justify-content:center;font-weight:900}',
    '.pwslot-cell.mid{background:rgba(251,191,36,.3);box-shadow:inset 0 2px 0 rgba(245,158,11,.7),inset 0 -2px 0 rgba(245,158,11,.7)}',
    '.pwslot-cell.win{background:rgba(253,224,71,.75)}',
    '.symA{color:#dc2626;font-size:46px;text-shadow:0 2px 0 rgba(0,0,0,.18)}',
    '.symB{color:#2563eb;font-size:46px;text-shadow:0 2px 0 rgba(0,0,0,.18)}',
    '.symR{color:#111827;font-size:25px;letter-spacing:.04em}',
    '.symE{font-size:38px}',
    '.symP{color:#059669;font-size:40px}',
    '.pwslot-credit{display:flex;gap:6px;margin-top:10px}',
    '.pwslot-credit .c{flex:1;background:#05070f;border:1px solid rgba(251,191,36,.5);border-radius:10px;',
    'padding:5px 4px;text-align:center;font-variant-numeric:tabular-nums}',
    '.pwslot-credit .k{font-size:9.5px;color:#fcd34d;font-weight:800}',
    '.pwslot-credit .v{font-size:18px;font-weight:900;color:#fde68a}',
    '.pwslot-ctrl{display:flex;gap:8px;margin-top:11px;align-items:stretch}',
    '.pwslot-bet{display:flex;flex-direction:column;gap:6px}',
    '.pwslot-bet button{min-height:44px;padding:0 13px;border-radius:12px;border:1px solid rgba(255,255,255,.3);',
    'background:rgba(255,255,255,.09);color:#fff;font-weight:900;font-size:13px;cursor:pointer}',
    '.pwslot-bet button.on{background:rgba(251,191,36,.35);border-color:#f59e0b;color:#fde68a}',
    '.pwslot-lever{flex:1;min-height:74px;border:none;border-radius:18px;cursor:pointer;color:#fff;',
    'background:linear-gradient(180deg,#ef4444,#991b1b);font-size:19px;font-weight:900;',
    'box-shadow:0 6px 0 #450a0a,0 14px 26px rgba(239,68,68,.35)}',
    '.pwslot-lever:active{transform:translateY(4px);box-shadow:0 2px 0 #450a0a}',
    '.pwslot-lever[disabled]{opacity:.45}',
    '.pwslot-stops{display:flex;gap:8px;margin-top:9px}',
    '.pwslot-stop{flex:1;min-height:54px;border-radius:50%;border:3px solid rgba(255,255,255,.4);cursor:pointer;',
    'font-size:15px;font-weight:900;color:#fff;box-shadow:0 5px 0 rgba(0,0,0,.45)}',
    '.pwslot-stop:active{transform:translateY(3px);box-shadow:0 2px 0 rgba(0,0,0,.45)}',
    '.pwslot-stop[disabled]{opacity:.35}',
    '.pwslot-msg{min-height:24px;text-align:center;font-weight:900;font-size:14.5px;color:#fde68a;margin-top:9px}',
    '@media (max-height:520px) and (orientation:landscape){',
    '.pwslot-reel{height:132px}.pwslot-cell{height:44px}.symA,.symB{font-size:36px}.symE{font-size:30px}',
    '.pwslot-lever{min-height:72px}.pwslot-stop{min-height:50px}}'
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

  /* オーバーレイは1枚を使い回す（コーナー／遊戯／カウンター） */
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
    if (play && play.spinning) { hooks.toast('回転中は離席できないよ', false); return; }
    settleCredit();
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
    if (play) updatePlayUI();
  }
  if (root.PWCurrency && root.PWCurrency.onChange) {
    root.PWCurrency.onChange(function () { refreshAllBalances(); hooks.refreshCoinPill(); });
  }

  /* ---------------- コーナー画面（台一覧） ---------------- */
  function openCorner() {
    openOverlay();
    view = 'corner';
    hooks.sfx('open');
    panel.innerHTML = '';
    panel.appendChild(head('🎰 スロットコーナー',
      '台ごとに設定が違う。設定は日替わりで、データカウンターと示唆で台を選ぼう。遊戯はメダル制（1コイン=10メダル）。'));
    panel.appendChild(balanceBar());
    var infos = unitsInfo();
    infos.forEach(function (info) {
      var b = el('button', 'pwslot-unit');
      b.dataset.unit = info.id;
      var no = el('span', 'no', info.no + '番');
      var mid = el('span', 'mid');
      mid.appendChild(el('div', 'nm', info.name + ' ' + info.no + '番台'));
      var st = info.stats;
      var gosen = (st.big + st.reg) > 0 ? Math.round(st.games / (st.big + st.reg)) : 0;
      mid.appendChild(el('div', 'dc',
        '総回転 ' + fmt(st.games) + 'G ／ BIG ' + st.big + ' ／ REG ' + st.reg +
        ' ／ 合算 1/' + gosen + ' ／ 差枚 ' + (st.diff >= 0 ? '+' : '') + fmt(st.diff)));
      var hint = el('span', 'pwslot-hint h' + info.hint.level, info.hint.label);
      b.append(no, mid, hint);
      b.onclick = function () { openUnit(info.id); };
      panel.appendChild(b);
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
      'メダルはカウンターで購入・換金。換金前にメダルでしか買えない限定景品もあるよ。'));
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

  /* ---------------- 遊戯 ---------------- */
  var play = null; // {unit, info, sess, bet, spinning, reels:[{pos,state,finalMid,win}], flag, announce, lampOn, raf, lastLeverAt}
  function settleCredit() {
    if (!play) return;
    if (play.sess && play.sess.credit > 0) {
      setMedals(medals() + play.sess.credit);
      play.sess.credit = 0;
      saveSession(play.unit.id, play.sess);
    }
    play = null;
  }
  function openUnit(unitId) {
    var info = unitsInfo().filter(function (i) { return i.id === unitId; })[0];
    if (!info) return;
    openOverlay();
    view = 'play';
    hooks.sfx('sit');
    var sessions = loadSessions();
    var sess = Object.assign(freshSession(), sessions[unitId] || {});
    play = {
      unit: info, info: info, sess: sess, bet: 3, spinning: false,
      reels: [0, 1, 2].map(function (r) {
        return { pos: sess.lastPos[r] || 0, state: 'idle', finalMid: null, win: null, stopAt: 0, fromPos: 0 };
      }),
      flag: null, announce: null, lampOn: !!sess.announced, stoppedCount: 0,
      raf: 0, lastLeverAt: 0, msg: ''
    };
    renderPlay();
  }
  function renderPlay() {
    var info = play.info, sess = play.sess;
    panel.innerHTML = '';
    panel.appendChild(head('🎰 ' + info.name + ' ' + info.no + '番台',
      '設定は日替わり。データと示唆で台を読むのが勝負どころ。'));
    panel.appendChild(balanceBar());
    var machine = el('div', 'pwslot-machine');
    var lampRow = el('div', 'pwslot-lampRow');
    var lamp = el('div', 'pwslot-lamp' + (play.lampOn ? ' on' : ''), '💡');
    lamp.id = 'pwslotLamp';
    var zone = el('div', 'pwslot-zone', zoneText());
    zone.id = 'pwslotZone';
    lampRow.append(lamp, zone);
    machine.appendChild(lampRow);
    var dc = el('div', 'pwslot-dc');
    dc.id = 'pwslotDc';
    machine.appendChild(dc);
    var reelsEl = el('div', 'pwslot-reels');
    play.reels.forEach(function (reel, r) {
      var col = el('div', 'pwslot-reel');
      var strip = el('div', 'pwslot-strip');
      strip.id = 'pwslotStrip' + r;
      col.appendChild(strip);
      reelsEl.appendChild(col);
    });
    machine.appendChild(reelsEl);
    var credit = el('div', 'pwslot-credit');
    credit.innerHTML =
      '<div class="c"><div class="k">CREDIT（メダル）</div><div class="v" id="pwslotCredit">0</div></div>' +
      '<div class="c"><div class="k">BET</div><div class="v" id="pwslotBet">3</div></div>' +
      '<div class="c"><div class="k">払い出し</div><div class="v" id="pwslotPay">0</div></div>';
    machine.appendChild(credit);
    var msg = el('div', 'pwslot-msg', play.msg || defaultMsg());
    msg.id = 'pwslotMsg';
    machine.appendChild(msg);
    var ctrl = el('div', 'pwslot-ctrl');
    var betCol = el('div', 'pwslot-bet');
    [1, 2, 3].forEach(function (n) {
      var b = el('button', play.bet === n ? 'on' : '', n + '枚掛け');
      b.dataset.bet = n;
      b.onclick = function () { if (!play.spinning && play.sess.mode === 'normal') { play.bet = n; hooks.sfx('tap'); updatePlayUI(); } };
      betCol.appendChild(b);
    });
    var lever = el('button', 'pwslot-lever', '🕹️ レバー');
    lever.id = 'pwslotLever';
    lever.onclick = leverOn;
    ctrl.append(betCol, lever);
    machine.appendChild(ctrl);
    var stops = el('div', 'pwslot-stops');
    ['左', '中', '右'].forEach(function (label, r) {
      var b = el('button', 'pwslot-stop', 'STOP ' + label);
      b.id = 'pwslotStop' + r;
      b.style.background = ['#dc2626', '#d97706', '#059669'][r];
      b.disabled = true;
      b.onclick = function () { stopReel(r); };
      stops.appendChild(b);
    });
    machine.appendChild(stops);
    panel.appendChild(machine);
    /* メダル投入・購入・離席 */
    var insertRow = el('div', 'pwslot-amt');
    [10, 50, 100].forEach(function (n) {
      var b = el('button', '', '投入 +' + n + 'メダル');
      b.onclick = function () { insertMedals(n); };
      insertRow.appendChild(b);
    });
    var buyBtn = el('button', '', '購入 10コイン\n→ 100メダル');
    buyBtn.onclick = function () {
      var r = buyMedals(10);
      if (r.ok) { hooks.sfx('coin'); hooks.toast('🎰 メダル +100枚', false); }
      else { hooks.sfx('error'); hooks.toast('🪙 コインが足りないよ', false); }
      refreshAllBalances();
    };
    insertRow.appendChild(buyBtn);
    panel.appendChild(insertRow);
    var row = el('div', 'pwslot-btnrow');
    var back = el('button', 'pwslot-sub2', '🎰 台一覧へ（精算）');
    back.onclick = function () {
      if (play.spinning) { hooks.toast('回転中は離席できないよ', false); return; }
      settleCredit(); openCorner();
    };
    var counterBtn = el('button', 'pwslot-sub2', '💱 カウンターへ（精算）');
    counterBtn.onclick = function () {
      if (play.spinning) { hooks.toast('回転中は離席できないよ', false); return; }
      settleCredit(); openCounter();
    };
    row.append(back, counterBtn);
    panel.appendChild(row);
    drawReels();
    updatePlayUI();
  }
  function zoneText() {
    if (!play) return '';
    var sess = play.sess;
    if (sess.mode === 'sg') return '🎉 BIG BONUS 小役ゲーム 残り' + sess.sgLeft + 'G' + (sess.jac ? '（JAC ' + sess.jac + '/3）' : '');
    if (sess.mode === 'jac') return '🎉 BIG BONUS JACゲーム 残り' + sess.jacLeft + 'G';
    if (sess.mode === 'reg') return '🎉 REG BONUS 残り' + sess.regLeft + 'G';
    if (sess.heldBonus) return '💡 ボーナス確定！7を狙え';
    return 'ルミナスセブン';
  }
  function defaultMsg() {
    if (!play) return '';
    if (play.sess.credit <= 0 && medals() <= 0) return 'メダルを購入して投入しよう（10コイン=100メダル）';
    if (play.sess.credit <= 0) return 'メダルを投入しよう';
    return 'レバーを叩こう！';
  }
  function insertMedals(n) {
    if (!play || play.spinning) return;
    var take = Math.min(n, medals());
    if (take <= 0) { hooks.sfx('error'); hooks.toast('メダルが足りないよ。カウンターで購入しよう', false); return; }
    setMedals(medals() - take);
    play.sess.credit += take;
    saveSession(play.unit.id, play.sess);
    hooks.sfx('coin');
    updatePlayUI();
  }
  function updatePlayUI() {
    if (!play || view !== 'play') return;
    var sess = play.sess;
    var creditEl = document.getElementById('pwslotCredit');
    if (creditEl) creditEl.textContent = fmt(sess.credit);
    var betEl = document.getElementById('pwslotBet');
    if (betEl) betEl.textContent = sess.freeNext ? 'FREE' : (sess.mode === 'normal' ? play.bet : 2);
    var zone = document.getElementById('pwslotZone');
    if (zone) zone.textContent = zoneText();
    var lamp = document.getElementById('pwslotLamp');
    if (lamp) lamp.classList.toggle('on', !!play.lampOn);
    var dc = document.getElementById('pwslotDc');
    if (dc) {
      var info = unitsInfo().filter(function (i) { return i.id === play.unit.id; })[0] || play.info;
      play.info = info;
      var st = info.stats;
      dc.innerHTML =
        '<div class="c"><div class="k">総回転</div><div class="v">' + fmt(st.games) + 'G</div></div>' +
        '<div class="c"><div class="k">BIG</div><div class="v" style="color:#fca5a5">' + st.big + '</div></div>' +
        '<div class="c"><div class="k">REG</div><div class="v" style="color:#93c5fd">' + st.reg + '</div></div>' +
        '<div class="c"><div class="k">差枚</div><div class="v" style="color:' + (st.diff >= 0 ? '#4ade80' : '#f87171') + '">' +
          (st.diff >= 0 ? '+' : '') + fmt(st.diff) + '</div></div>' +
        '<div class="c"><div class="k">示唆</div><div class="v" style="font-size:11px;line-height:1.5">' +
          info.hint.label.replace('高設定の可能性 ', '') + '</div></div>';
    }
    panel.querySelectorAll('.pwslot-bet button').forEach(function (b) {
      b.classList.toggle('on', Number(b.dataset.bet) === play.bet);
      b.disabled = play.spinning || sess.mode !== 'normal';
    });
    var lever = document.getElementById('pwslotLever');
    if (lever) lever.disabled = play.spinning;
    play.reels.forEach(function (reel, r) {
      var b = document.getElementById('pwslotStop' + r);
      if (b) b.disabled = !(play.spinning && reel.state === 'spinning');
    });
    refreshBalancesOnly();
  }
  function refreshBalancesOnly() {
    if (!panel) return;
    panel.querySelectorAll('[data-bal="coins"]').forEach(function (e) { e.textContent = fmt(coins()); });
    panel.querySelectorAll('[data-bal="medals"]').forEach(function (e) { e.textContent = fmt(medals()); });
  }
  function setMsg(text) {
    play.msg = text;
    var m = document.getElementById('pwslotMsg');
    if (m) m.textContent = text;
  }
  function setPay(n) {
    var p = document.getElementById('pwslotPay');
    if (p) p.textContent = fmt(n);
  }

  /* リール描画: pos（中段インデックスの実数位置）から窓を描く。
     停止時は pos が整数＝判定ウィンドウと完全一致する。 */
  function drawReels(winLines) {
    if (!play) return;
    play.reels.forEach(function (reel, r) {
      var strip = document.getElementById('pwslotStrip' + r);
      if (!strip) return;
      var cellH = strip.parentElement.clientHeight / 3 || 56;
      var base = Math.floor(reel.pos);
      var frac = reel.pos - base;
      var html = '';
      for (var i = -2; i <= 3; i++) {
        var idx = base + i;
        var sym = symAt(r, idx);
        var viewSym = SYM_VIEW[sym];
        var row = i + 1; // 0=上 1=中 2=下（表示範囲内）
        var isWin = false;
        if (winLines && row >= 0 && row <= 2) {
          winLines.forEach(function (li) { if (LINES[li][r] === row) isWin = true; });
        }
        html += '<div class="pwslot-cell' + (row === 1 ? ' mid' : '') + (isWin ? ' win' : '') +
          '" style="height:' + cellH + 'px"><span class="' + viewSym.cls + '">' + viewSym.t + '</span></div>';
      }
      strip.innerHTML = html;
      /* i=-2 のセルが最上部。pos=base+frac のとき中段セル(i=0)が
         窓の真ん中に来るよう持ち上げる */
      strip.style.transform = 'translateY(' + (-(1 + frac) * cellH) + 'px)';
    });
  }

  function leverOn() {
    if (!play || play.spinning) return;
    var sess = play.sess;
    var now = Date.now();
    if (now - play.lastLeverAt < 700) return;
    var betAmt = sess.freeNext ? 0 : (sess.mode === 'normal' ? play.bet : 2);
    if (sess.credit < betAmt) {
      /* クレジット不足はメダルから自動投入を試みる */
      var need = betAmt - sess.credit;
      var take = Math.min(need + 47, medals());
      if (take > 0) {
        setMedals(medals() - take);
        sess.credit += take;
      }
    }
    if (sess.credit < betAmt) {
      hooks.sfx('error');
      setMsg('メダルが足りないよ。購入・投入しよう');
      updatePlayUI();
      return;
    }
    play.lastLeverAt = now;
    sess.credit -= betAmt;
    sess.freeNext = false;
    sess.totalGames++;
    var carried = !!sess.heldBonus;
    play.flag = drawFlag(play.info.setting, sess.mode, sess.heldBonus);
    play.betAmt = betAmt;
    play.makeReach = Math.random() < 0.18;
    play.stoppedCount = 0;
    play.announce = null;
    if (play.flag.bonus && !sess.heldBonus) {
      sess.heldBonus = play.flag.bonus;
      play.announce = planAnnouncement(false);
    } else if (carried && !sess.announced) {
      play.announce = planAnnouncement(true);
    }
    play.spinning = true;
    play.reels.forEach(function (reel) {
      reel.state = 'spinning';
      reel.finalMid = null; reel.win = null;
      reel.speed = 0;
    });
    setPay(0);
    setMsg(sess.mode === 'normal' ? 'リール回転中…STOPで止めよう' : 'ボーナス中！ぶどうを揃えよう');
    hooks.sfx('tap');
    if (play.announce && play.announce.timing === 'lever') peka();
    saveSession(play.unit.id, sess);
    updatePlayUI();
    play.lastT = performance.now();
    cancelAnimationFrame(play.raf);
    play.raf = requestAnimationFrame(spinFrame);
  }
  function peka() {
    if (!play || play.lampOn) return;
    play.lampOn = true;
    play.sess.announced = true;
    hooks.sfx('notify');
    setTimeout(function () { hooks.sfx('match'); }, 120);
    setMsg('💡 ペカッ！ボーナス確定！7を狙え！');
    updatePlayUI();
  }
  function spinFrame(t) {
    if (!play || !play.spinning) return;
    var dt = Math.min(0.05, (t - play.lastT) / 1000);
    play.lastT = t;
    var anyMoving = false;
    play.reels.forEach(function (reel) {
      if (reel.state === 'spinning') {
        anyMoving = true;
        reel.speed = Math.min(28, (reel.speed || 0) + 150 * dt);
        /* テンパイ時は最後の1リールを少しスローに（煽り） */
        var slow = play.tenpaiSlow && play.stoppedCount === 2 ? 0.55 : 1;
        reel.pos -= reel.speed * slow * dt;
      } else if (reel.state === 'stopping') {
        anyMoving = true;
        var k = clamp((t - reel.stopStart) / reel.stopDur, 0, 1);
        var ease = 1 - Math.pow(1 - k, 3);
        reel.pos = reel.fromPos + (reel.targetPos - reel.fromPos) * ease;
        if (k >= 1) {
          reel.pos = reel.finalMid;
          reel.state = 'stopped';
          onReelStopped(reel);
        }
      }
    });
    drawReels();
    if (anyMoving) play.raf = requestAnimationFrame(spinFrame);
  }
  function stopReel(r) {
    if (!play || !play.spinning) return;
    var reel = play.reels[r];
    if (reel.state !== 'spinning') return;
    var sess = play.sess;
    var pressIdx = Math.round(reel.pos);
    var stopped = play.reels.map(function (x) { return x.win; });
    var slip = chooseSlip(r, pressIdx, {
      flag: play.flag, heldBonus: sess.heldBonus, stopped: stopped, makeReach: play.makeReach
    });
    reel.finalMid = pressIdx - slip;
    reel.win = windowAt(r, reel.finalMid);
    /* 目標位置: 現在位置から下向き（pos減少方向）に進んで finalMid へ。
       行き過ぎていたら1周回して合わせる（表示＝判定を守る） */
    var target = reel.finalMid;
    while (target > reel.pos - 0.6) target -= 21;
    reel.fromPos = reel.pos;
    reel.targetPos = target;
    var dist = reel.fromPos - target;
    reel.stopDur = clamp(dist / 28 * 1000, 110, 420);
    reel.stopStart = performance.now();
    reel.state = 'stopping';
    hooks.sfx('pop');
    updatePlayUI();
  }
  function onReelStopped(reel) {
    play.stoppedCount++;
    var sess = play.sess;
    sess.lastPos = play.reels.map(function (x) { return ((Math.round(x.pos) % 21) + 21) % 21; });
    /* 告知タイミング */
    if (play.announce && play.announce.timing === 'stop' + play.stoppedCount) peka();
    /* テンパイ煽り */
    if (play.stoppedCount === 2) {
      var stopped = play.reels.map(function (x) { return x.win; });
      var bSym = sess.heldBonus ? bonusSymOf(sess.heldBonus) : null;
      play.tenpaiSlow = !!(bSym && stopped.some(function (w) { return w; }) &&
        [0, 1, 2].some(function (r) {
          return !stopped[r] && linesAliveFor(stopped, r, stopped.filter(Boolean)[0], bSym).tenpai > 0;
        }));
      if (play.tenpaiSlow) setMsg('テンパイ…！');
    }
    if (play.stoppedCount >= 3) finishGame();
    updatePlayUI();
  }
  function finishGame() {
    var sess = play.sess;
    play.spinning = false;
    play.tenpaiSlow = false;
    var windows = play.reels.map(function (x) { return x.win; });
    var mode = sess.mode;
    var wins = mode === 'normal' ? evalWinsL(windows, play.betAmt || play.bet) : evalWins(windows);
    var pay = payoutOf(wins, mode);
    drawReels(wins.winLines);
    /* ボーナス中の純増管理 */
    if (mode !== 'normal') sess.bonusNet += pay - (play.betAmt || 0);
    /* 統計（自分の今日の実績） */
    var statDelta = { games: 1, big: 0, reg: 0, diff: pay - (play.betAmt || 0) };
    var wonBonus = wins.big ? 'big' : wins.reg ? 'reg' : null;
    if (wonBonus && mode === 'normal') {
      statDelta[wonBonus] = 1;
      sess.heldBonus = null;
      sess.announced = false;
      play.lampOn = false;
      sess.bonusNet = 0;
      if (wonBonus === 'big') { sess.mode = 'sg'; sess.sgLeft = 30; sess.jac = 0; sess.jacLeft = 0; }
      else { sess.mode = 'reg'; sess.regLeft = 12; }
      hooks.sfx('match');
      setMsg(wonBonus === 'big' ? '🎉 赤7揃い！BIG BONUS突入！' : '🎉 青7揃い！REG BONUS突入！');
    } else if (mode === 'sg' || mode === 'jac') {
      var capHit = sess.bonusNet >= BIG_NET_CAP;
      if (mode === 'jac') {
        if (wins.replay) sess.freeNext = true;
        sess.jacLeft--;
        if (sess.jacLeft <= 0 && sess.sgLeft <= 0) endBonus('BIG BONUS終了');
        else if (sess.jacLeft <= 0) sess.mode = 'sg';
      } else {
        sess.sgLeft--;
        if (wins.replay && sess.jac < 3) { sess.jac++; sess.jacLeft = 8; sess.mode = 'jac'; }
        else if (sess.sgLeft <= 0) endBonus('BIG BONUS終了');
      }
      if (capHit && sess.mode !== 'normal') endBonus('BIG BONUS終了（純増上限）');
    } else if (mode === 'reg') {
      if (wins.replay) sess.freeNext = true;
      sess.regLeft--;
      if (sess.bonusNet >= REG_NET_CAP || sess.regLeft <= 0) endBonus('REG BONUS終了');
    }
    if (wins.replay && mode === 'normal') sess.freeNext = true;
    addDayStat(play.unit.id, statDelta);
    /* 払い出し（カウントアップ） */
    if (pay > 0) {
      hooks.sfx('coin');
      var shown = 0;
      var step = Math.max(1, Math.ceil(pay / 12));
      var iv = setInterval(function () {
        shown = Math.min(pay, shown + step);
        setPay(shown);
        if (shown >= pay) clearInterval(iv);
      }, 45);
      sess.credit += pay;
      if (!wonBonus) {
        setMsg(wins.grape ? '🍇 ぶどう +' + pay + '枚' :
          wins.bell ? '🔔 ベル +' + pay + '枚' :
          wins.mascot ? '🐱 マスコット +' + pay + '枚' :
          wins.cherryPay ? '🍒 チェリー +' + pay + '枚' : '+' + pay + '枚');
      }
    } else if (wins.replay) {
      setMsg('↻ リプレイ！次ゲーム無料');
    } else if (!wonBonus && sess.mode === 'normal' && !sess.heldBonus) {
      setMsg(isChanceEye(windows) ? 'チャンス目…？' : 'ハズレ。次こそ！');
    } else if (sess.heldBonus && !wonBonus) {
      setMsg('💡 ボーナス確定中！7を狙え');
    }
    saveSession(play.unit.id, sess);
    updatePlayUI();
    function endBonus(label) {
      setMsg('🎉 ' + label + '（純増 +' + Math.max(0, sess.bonusNet) + '枚）');
      hooks.toast('🎰 ' + label + ' 純増 +' + Math.max(0, sess.bonusNet) + '枚', false);
      sess.mode = 'normal';
      sess.sgLeft = 0; sess.jac = 0; sess.jacLeft = 0; sess.regLeft = 0;
    }
  }

  /* ---------------- 公開 API ---------------- */
  root.PWArcadeSlot = {
    units: UNITS,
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
    setHooks: setHooks,
    onMedalsChange: function (cb) { if (typeof cb === 'function') medalListeners.push(cb); },
    /* 3Dフロア表示用: 座っている台とペカり中の台 */
    seatUnit: function () { return play ? play.unit.id : null; },
    lampUnit: function () { return play && play.lampOn ? play.unit.id : null; },
    isOpen: function () { return !!view; }
  };
})();
