/* ============================================================
   pw_currency.js — PlayWeb 全ゲーム共通通貨＋共通ガチャ基盤
   財布はゲーセンコインと同一: localStorage 'pw_arcade_wallet_v1'
   の coins を共有する（arcade_gacha.js の wallet 形式を保持し、
   pity / owned / daily 等の他フィールドは一切壊さない）。
   スキン所持: localStorage 'pw_skins_v1'
     { gameId: { owned:[id...], equipped:id|null, pity, ssrPity, pulls } }

   参照した技法（コード流用なし、設計のみ）:
   - バナーごとに独立した天井カウンタを持ち、確率・天井を
     UIに常時表示する: https://git.bachmannj.ch/Fretux/linuxdistro-roguelite/src/commit/fdde7f9d80734c42382bc19ae93cc4735780dfcf/gacha.md
   - 残高確認→消費→抽選→付与を1トランザクションとして扱い、
     不足時は消費せず不足を返す: https://deepwiki.com/qinfyy/of-ps/5.4-gacha-system
   - 通貨は「ラベル付き数値」として台帳で一元管理し、表示は
     購読で追従する: https://archive.org/details/github.com-Flaque-merchant.js_-_2017-12-02_20-47-30
   ============================================================ */
(function () {
  'use strict';
  var root = (typeof window !== 'undefined') ? window : globalThis;
  if (root.PWCurrency) return;

  var WALLET_KEY = 'pw_arcade_wallet_v1';
  var SKINS_KEY = 'pw_skins_v1';
  var INITIAL_COINS = 300;
  var RATES = { N: 0.60, R: 0.25, SR: 0.12, SSR: 0.03 };
  var REFUND = { N: 10, R: 30, SR: 80, SSR: 200 };
  var PITY_SR = 10, PITY_SSR = 30, SOFT_FROM = 20;

  /* スコア→通貨換算: coins = clamp(round(score * k), min, max)
     1プレイで概ね5〜50枚になるようゲームごとに係数を定義。
     未登録ゲームは汎用係数（スコア1000で約10枚）。 */
  var SCORE_RULES = {
    tetris:      { k: 0.004,  min: 5, max: 50 },
    suica:       { k: 0.01,   min: 5, max: 50 },
    blockblast:  { k: 0.02,   min: 5, max: 50 },
    blockzushi:  { k: 0.005,  min: 5, max: 50 },
    minesweeper: { k: 0.05,   min: 5, max: 50 },
    snake:       { k: 0.2,    min: 5, max: 50 },
    jump:        { k: 0.02,   min: 5, max: 50 },
    survivors:   { k: 0.002,  min: 5, max: 50 },
    taiko:       { k: 0.00005,min: 5, max: 50 },
    starrhythm:  { k: 0.00005,min: 5, max: 50 },
    bandstudio:  { k: 0.0001, min: 5, max: 50 },
    reversi:     { k: 0.5,    min: 5, max: 50 },
    shogi:       { k: 1,      min: 5, max: 50 },
    majan:       { k: 0.001,  min: 5, max: 50 },
    hanahuda:    { k: 0.2,    min: 5, max: 50 },
    daihugou:    { k: 5,      min: 5, max: 50 },
    uno:         { k: 0.1,    min: 5, max: 50 },
    rpg:         { k: 0.01,   min: 5, max: 50 },
    caring:      { k: 0.1,    min: 5, max: 50 },
    mofusen:     { k: 0.01,   min: 5, max: 50 },
    knockback:   { k: 0.1,    min: 5, max: 50 },
    asmr:        { k: 0.05,   min: 5, max: 50 },
    slot:        { k: 0,      min: 0, max: 0 }
  };
  var DEFAULT_RULE = { k: 0.01, min: 5, max: 50 };

  /* ---------------- 財布（共通） ---------------- */
  function ls() { try { return root.localStorage || null; } catch (e) { return null; } }
  function readWallet() {
    var s = ls(), raw = null;
    try { raw = s && s.getItem(WALLET_KEY); } catch (e) {}
    if (raw) {
      try {
        var p = JSON.parse(raw);
        if (p && typeof p.coins === 'number') return p;
      } catch (e) {}
    }
    return null;
  }
  function ensureWallet() {
    var w = readWallet();
    if (w) return w;
    w = { coins: INITIAL_COINS, pity: 0, ssrPity: 0, owned: [],
          daily: { date: '', missions: {} }, streak: 1, lastDate: '', totalPulls: 0 };
    writeWallet(w);
    return w;
  }
  function writeWallet(w) {
    var s = ls();
    try { if (s) s.setItem(WALLET_KEY, JSON.stringify(w)); } catch (e) {}
  }
  /* ゲーセン側モジュールが同居している場合はそちらのメモリ状態を
     正として委譲し、二重管理（表示の食い違い）を防ぐ。 */
  function gachaMod() { return root.PWArcadeGacha || null; }

  var listeners = [];
  var lastBalance = null;
  function balance() {
    var g = gachaMod();
    if (g) return g.wallet().coins;
    return ensureWallet().coins;
  }
  function notify(reason, delta) {
    var b = balance();
    lastBalance = b;
    listeners.slice().forEach(function (cb) {
      try { cb(b, delta || 0, reason || ''); } catch (e) {}
    });
    updatePills(b, delta || 0);
  }
  function earn(n, reason) {
    n = Math.floor(Number(n) || 0);
    if (n <= 0) return balance();
    var g = gachaMod();
    if (g) g.addCoins(n, reason);
    else { var w = ensureWallet(); w.coins = Math.max(0, w.coins + n); writeWallet(w); }
    notify(reason || 'earn', n);
    return balance();
  }
  function spend(n, reason) {
    n = Math.floor(Number(n) || 0);
    if (n < 0) return false;
    if (n === 0) return true;
    var g = gachaMod();
    var ok;
    if (g) ok = g.spendCoins(n);
    else {
      var w = ensureWallet();
      if (w.coins < n) return false;
      w.coins -= n; writeWallet(w); ok = true;
    }
    if (ok) notify(reason || 'spend', -n);
    return ok;
  }
  function canAfford(n) { return balance() >= Math.floor(Number(n) || 0); }
  function onChange(cb) {
    if (typeof cb !== 'function') return function () {};
    listeners.push(cb);
    return function () {
      var i = listeners.indexOf(cb);
      if (i >= 0) listeners.splice(i, 1);
    };
  }
  /* 他タブ・他ゲームでの増減を購読へ流す */
  if (root.addEventListener) {
    root.addEventListener('storage', function (e) {
      if (e.key !== WALLET_KEY) return;
      var b = balance();
      if (b !== lastBalance) notify('sync', b - (lastBalance == null ? b : lastBalance));
    });
  }
  /* ゲーセン側の増減（ミッション等）も購読へ流す */
  var hookedGacha = false;
  function hookGacha() {
    var g = gachaMod();
    if (!g || hookedGacha) return;
    hookedGacha = true;
    g.onChange(function (w) {
      if (w.coins !== lastBalance) notify('arcade', w.coins - (lastBalance == null ? w.coins : lastBalance));
    });
  }

  /* ---------------- スコア→通貨（重複付与防止つき） ---------------- */
  var issuedTokens = {};
  function scoreToCoins(gameId, score) {
    var r = SCORE_RULES[gameId] || DEFAULT_RULE;
    var s = Math.max(0, Number(score) || 0);
    if (r.max <= 0) return 0;
    return Math.max(r.min, Math.min(r.max, Math.round(s * r.k)));
  }
  /* token: 結果ごとに一意な文字列（例 gameId+':'+開始時刻）。
     同一tokenの再呼び出しは加算せず0を返す。省略時は自動生成。 */
  function earnFromScore(gameId, score, token) {
    var coins = scoreToCoins(gameId, score);
    if (coins <= 0) return 0;
    token = token || (gameId + ':' + Date.now() + ':' + Math.random().toString(36).slice(2, 8));
    if (issuedTokens[token]) return 0;
    issuedTokens[token] = true;
    /* トークン肥大防止 */
    var keys = Object.keys(issuedTokens);
    if (keys.length > 200) keys.slice(0, keys.length - 200).forEach(function (k) { delete issuedTokens[k]; });
    earn(coins, gameId + ' スコア報酬');
    return coins;
  }

  /* ---------------- スキン所持 ---------------- */
  function readSkins() {
    var s = ls(), raw = null;
    try { raw = s && s.getItem(SKINS_KEY); } catch (e) {}
    if (raw) { try { var p = JSON.parse(raw); if (p && typeof p === 'object') return p; } catch (e) {} }
    return {};
  }
  function writeSkins(all) {
    var s = ls();
    try { if (s) s.setItem(SKINS_KEY, JSON.stringify(all)); } catch (e) {}
  }
  function skinState(gameId) {
    var all = readSkins();
    var st = all[gameId] || { owned: [], equipped: null, pity: 0, ssrPity: 0, pulls: 0 };
    if (!Array.isArray(st.owned)) st.owned = [];
    return st;
  }
  function saveSkinState(gameId, st) {
    var all = readSkins();
    all[gameId] = st;
    writeSkins(all);
  }
  function ownedSkins(gameId) { return skinState(gameId).owned.slice(); }
  function equippedSkin(gameId) { return skinState(gameId).equipped || null; }
  function equipSkin(gameId, id) {
    var st = skinState(gameId);
    if (id !== null && st.owned.indexOf(id) < 0) return false;
    st.equipped = id;
    saveSkinState(gameId, st);
    return true;
  }

  /* ---------------- 共通ガチャ ---------------- */
  function rollRarity(st, poolByRarity) {
    var has = function (r) { return poolByRarity[r] && poolByRarity[r].length > 0; };
    if (has('SSR') && st.ssrPity + 1 >= PITY_SSR) return 'SSR';
    var ssrRate = has('SSR') ? RATES.SSR : 0;
    var pullNo = st.ssrPity + 1;
    if (has('SSR') && pullNo >= SOFT_FROM) ssrRate += (pullNo - SOFT_FROM + 1) * 0.02;
    if ((has('SR') || has('SSR')) && st.pity + 1 >= PITY_SR) {
      if (!has('SR')) return 'SSR';
      if (!has('SSR')) return 'SR';
      return Math.random() < ssrRate / (ssrRate + RATES.SR) ? 'SSR' : 'SR';
    }
    /* プールに無いレアリティの確率は下位へ繰り下げる */
    var order = ['SSR', 'SR', 'R', 'N'];
    var rates = { SSR: ssrRate, SR: RATES.SR, R: RATES.R, N: RATES.N };
    var r = Math.random(), acc = 0, last = 'N';
    for (var i = 0; i < order.length; i++) {
      var rar = order[i];
      if (!has(rar)) continue;
      last = rar;
      acc += rates[rar];
      if (r < acc) return rar;
    }
    return last;
  }
  /* 1回引く（UIなし）。不足時は null。 */
  function pullGacha(opts) {
    opts = opts || {};
    var gameId = opts.gameId, pool = opts.pool || [], price = opts.price == null ? 100 : opts.price;
    if (!gameId || !pool.length) return null;
    if (!spend(price, (opts.title || gameId) + 'ガチャ')) return null;
    var byRarity = { N: [], R: [], SR: [], SSR: [] };
    pool.forEach(function (p) { (byRarity[p.rarity] || byRarity.N).push(p); });
    var st = skinState(gameId);
    var rarity = rollRarity(st, byRarity);
    var cand = byRarity[rarity];
    var prize = cand[Math.floor(Math.random() * cand.length)];
    var isNew = st.owned.indexOf(prize.id) < 0;
    var refund = 0;
    if (isNew) st.owned.push(prize.id);
    else { refund = REFUND[rarity] || 10; }
    st.pity = (rarity === 'SR' || rarity === 'SSR') ? 0 : st.pity + 1;
    st.ssrPity = (rarity === 'SSR') ? 0 : st.ssrPity + 1;
    st.pulls = (st.pulls || 0) + 1;
    saveSkinState(gameId, st);
    if (refund > 0) earn(refund, 'ガチャ被り還元');
    return { prize: prize, rarity: rarity, isNew: isNew, refund: refund, price: price };
  }

  /* ---------------- UI（ピル＋ガチャ） ---------------- */
  var CSS = [
    '.pwc-pill{display:inline-flex;align-items:center;gap:5px;background:rgba(10,8,28,.78);',
    'border:1px solid rgba(252,211,77,.6);border-radius:999px;padding:5px 13px;min-height:36px;',
    'font-weight:900;color:#fcd34d;font-size:15px;font-family:"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif;',
    '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}',
    '.pwc-pill .pwc-delta{font-size:12px;opacity:0;transition:opacity .25s}',
    '.pwc-pill.pwc-pop{animation:pwcPop .35s cubic-bezier(.2,1.8,.4,1)}',
    '@keyframes pwcPop{0%{transform:scale(1)}40%{transform:scale(1.14)}100%{transform:scale(1)}}',
    '.pwc-overlay{position:fixed;inset:0;z-index:1300;display:flex;align-items:center;justify-content:center;',
    'background:rgba(4,6,18,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);',
    '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;',
    'font-family:"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif;color:#eef2ff}',
    '.pwc-panel{width:min(94vw,400px);max-height:92dvh;overflow-y:auto;border-radius:22px;padding:14px;',
    'background:linear-gradient(165deg,rgba(30,34,72,.94),rgba(12,14,38,.96));',
    'border:1px solid rgba(148,163,255,.35);box-shadow:0 18px 50px rgba(0,0,0,.6)}',
    '.pwc-head{display:flex;align-items:center;gap:8px}',
    '.pwc-title{font-size:18px;font-weight:900;text-shadow:0 0 14px rgba(244,114,182,.7)}',
    '.pwc-close{margin-left:auto;width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.25);',
    'background:rgba(255,255,255,.08);color:#fff;font-size:17px;cursor:pointer;flex:none}',
    '.pwc-stage{min-height:170px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:10px 0 2px;text-align:center}',
    '.pwc-capsule{width:76px;height:76px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:38px;',
    'box-shadow:inset -8px -10px 16px rgba(0,0,0,.3),inset 6px 8px 12px rgba(255,255,255,.55);position:relative}',
    '.pwc-capsule::after{content:"";position:absolute;left:0;right:0;top:50%;height:3px;background:rgba(0,0,0,.22)}',
    '.pwc-shake{animation:pwcShake .5s ease-in-out}',
    '@keyframes pwcShake{0%,100%{transform:translateX(0) rotate(0)}20%{transform:translateX(-7px) rotate(-6deg)}',
    '45%{transform:translateX(7px) rotate(6deg)}70%{transform:translateX(-4px) rotate(-3deg)}85%{transform:translateX(3px)}}',
    '.pwc-reveal{animation:pwcReveal .5s cubic-bezier(.2,1.8,.4,1)}',
    '@keyframes pwcReveal{0%{transform:scale(.2);opacity:0}100%{transform:scale(1);opacity:1}}',
    '.pwc-rarity{font-weight:900;padding:2px 12px;border-radius:999px;font-size:13px;letter-spacing:.12em}',
    '.pwc-r-N{background:#475569;color:#e2e8f0}.pwc-r-R{background:#2563eb;color:#dbeafe}',
    '.pwc-r-SR{background:linear-gradient(135deg,#f59e0b,#d97706);color:#fff7ed}',
    '.pwc-r-SSR{background:linear-gradient(90deg,#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7);color:#fff}',
    '.pwc-name{font-size:19px;font-weight:900}.pwc-meta{font-size:13px;color:#c7d2fe;line-height:1.6}',
    '.pwc-new{color:#fcd34d;font-weight:900}',
    '.pwc-btn{width:100%;min-height:54px;border:none;border-radius:16px;cursor:pointer;font-size:16px;font-weight:900;',
    'color:#1a1005;background:linear-gradient(135deg,#fcd34d,#f59e0b);box-shadow:0 4px 0 #92400e;margin-top:10px}',
    '.pwc-btn:active{transform:translateY(3px);box-shadow:0 1px 0 rgba(0,0,0,.4)}',
    '.pwc-btn:disabled{opacity:.42;filter:grayscale(.6)}',
    '.pwc-sub{width:100%;min-height:48px;border-radius:14px;cursor:pointer;font-size:14px;font-weight:800;margin-top:8px;',
    'background:rgba(255,255,255,.07);border:1px solid rgba(148,163,255,.4);color:#dbeafe}',
    '.pwc-rates{margin-top:9px;font-size:11.5px;color:#94a3b8;text-align:center;line-height:1.6}',
    '.pwc-dex{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin-top:8px}',
    '.pwc-cell{border-radius:13px;padding:7px 2px 5px;text-align:center;background:rgba(255,255,255,.06);',
    'border:2px solid rgba(255,255,255,.14);cursor:pointer;min-height:76px}',
    '.pwc-cell .e{font-size:26px;line-height:1.2}.pwc-cell .n{font-size:10px;font-weight:700;line-height:1.25;min-height:25px}',
    '.pwc-cell.locked{opacity:.5;cursor:default}.pwc-cell.eq{outline:3px solid #22d3ee;outline-offset:-3px}',
    '.pwc-cell.b-R{border-color:#3b82f6}.pwc-cell.b-SR{border-color:#f59e0b}.pwc-cell.b-SSR{border-color:#f43f5e}',
    '.pwc-sec{font-size:13px;font-weight:900;color:#a5b4fc;margin:14px 2px 4px}'
  ].join('');
  function injectCSS() {
    if (typeof document === 'undefined' || document.getElementById('pwc-style')) return;
    var st = document.createElement('style');
    st.id = 'pwc-style'; st.textContent = CSS;
    document.head.appendChild(st);
  }
  var pills = [];
  function updatePills(b, delta) {
    pills = pills.filter(function (p) { return p.el.isConnected !== false; });
    pills.forEach(function (p) {
      p.num.textContent = b.toLocaleString();
      if (delta) {
        p.delta.textContent = (delta > 0 ? '+' : '') + delta;
        p.delta.style.color = delta > 0 ? '#4ade80' : '#f87171';
        p.delta.style.opacity = '1';
        clearTimeout(p.t);
        p.t = setTimeout(function () { p.delta.style.opacity = '0'; }, 1400);
        p.el.classList.remove('pwc-pop'); void p.el.offsetWidth;
        p.el.classList.add('pwc-pop');
      }
    });
  }
  /* 残高ピルを el（省略時はbody右上固定）に付ける */
  function mountPill(el) {
    if (typeof document === 'undefined') return null;
    injectCSS(); hookGacha();
    var pill = document.createElement('span');
    pill.className = 'pwc-pill';
    pill.innerHTML = '🪙 <span class="pwc-num"></span><span class="pwc-delta"></span>';
    if (el) el.appendChild(pill);
    else {
      pill.style.cssText = 'position:fixed;top:calc(8px + env(safe-area-inset-top));right:10px;z-index:900';
      document.body.appendChild(pill);
    }
    var rec = { el: pill, num: pill.querySelector('.pwc-num'), delta: pill.querySelector('.pwc-delta'), t: null };
    pills.push(rec);
    rec.num.textContent = balance().toLocaleString();
    lastBalance = balance();
    return pill;
  }

  var CAP_BY_RARITY = {
    N: 'linear-gradient(180deg,#f8fafc 50%,#cbd5e1 50%)',
    R: 'linear-gradient(180deg,#60a5fa 50%,#1d4ed8 50%)',
    SR: 'linear-gradient(180deg,#fde68a 50%,#f59e0b 50%)',
    SSR: 'linear-gradient(180deg,#f43f5e,#f59e0b 34%,#22c55e 55%,#3b82f6 78%,#a855f7)'
  };
  /* 共通ガチャUI。opts: {gameId,title,pool,price,onEquip(id),sfx(name)} */
  function openGacha(opts) {
    opts = opts || {};
    if (typeof document === 'undefined') return null;
    injectCSS(); hookGacha();
    var price = opts.price == null ? 100 : opts.price;
    var pool = opts.pool || [];
    var sfx = typeof opts.sfx === 'function' ? opts.sfx : function () {};
    var onEquip = typeof opts.onEquip === 'function' ? opts.onEquip : function () {};
    var ov = document.createElement('div');
    ov.className = 'pwc-overlay';
    ov.innerHTML =
      '<div class="pwc-panel">' +
        '<div class="pwc-head"><div class="pwc-title">🎁 ' + (opts.title || 'ガチャ') + '</div>' +
        '<button class="pwc-close" aria-label="閉じる">✕</button></div>' +
        '<div style="display:flex;justify-content:center;margin-top:8px"><span class="pwc-pill-slot"></span></div>' +
        '<div class="pwc-stage"><div class="pwc-capsule" style="background:' + CAP_BY_RARITY.N + '">🎁</div>' +
        '<div class="pwc-meta">1回 🪙' + price + '（全ゲーム共通コイン）</div></div>' +
        '<button class="pwc-btn pwc-pull">1回まわす 🪙' + price + '</button>' +
        '<div class="pwc-rates"></div>' +
        '<div class="pwc-sec">コレクション（タップで装備・解除）</div><div class="pwc-dex"></div>' +
      '</div>';
    document.body.appendChild(ov);
    mountPill(ov.querySelector('.pwc-pill-slot'));
    var stage = ov.querySelector('.pwc-stage');
    var btn = ov.querySelector('.pwc-pull');
    var animating = false;
    function refresh() {
      var st = skinState(opts.gameId);
      btn.disabled = animating || !canAfford(price);
      btn.textContent = canAfford(price) ? '1回まわす 🪙' + price
        : 'コイン不足（あと 🪙' + (price - balance()) + '）他のゲームで稼ごう';
      ov.querySelector('.pwc-rates').innerHTML =
        '排出率 SSR 3% / SR 12% / R 25% / N 60%（10連でSR以上保証・30連でSSR天井）<br>' +
        'SR以上まであと ' + (PITY_SR - st.pity) + '連 ／ SSR天井まであと ' + (PITY_SSR - st.ssrPity) + '連';
      var dex = ov.querySelector('.pwc-dex');
      dex.innerHTML = '';
      pool.forEach(function (p) {
        var owned = st.owned.indexOf(p.id) >= 0;
        var eq = st.equipped === p.id;
        var cell = document.createElement('div');
        cell.className = 'pwc-cell b-' + p.rarity + (owned ? '' : ' locked') + (eq ? ' eq' : '');
        cell.innerHTML = '<div class="e">' + (owned ? (p.emoji || '🎁') : '❔') + '</div>' +
          '<div class="n">' + (owned ? p.name : '？？？') + '</div>' +
          '<span class="pwc-rarity pwc-r-' + p.rarity + '" style="font-size:10px;padding:0 7px">' + p.rarity + '</span>' +
          (eq ? '<div style="font-size:10px;color:#22d3ee;font-weight:900">装備中</div>' : '');
        cell.addEventListener('click', function () {
          if (!owned) { sfx('error'); return; }
          var next = eq ? null : p.id;
          equipSkin(opts.gameId, next);
          sfx('tap');
          onEquip(next);
          refresh();
        });
        dex.appendChild(cell);
      });
    }
    btn.addEventListener('click', function () {
      if (animating) return;
      var res = pullGacha(opts);
      if (!res) { sfx('error'); refresh(); return; }
      animating = true; refresh();
      stage.innerHTML = '<div class="pwc-capsule pwc-shake" style="background:' +
        CAP_BY_RARITY[res.rarity] + '">🎁</div><div class="pwc-meta">…</div>';
      sfx('coin');
      setTimeout(function () {
        var p = res.prize;
        stage.innerHTML =
          '<div class="pwc-capsule pwc-reveal" style="background:' + CAP_BY_RARITY[res.rarity] + '">' +
            (p.emoji || '🎁') + '</div>' +
          '<div><span class="pwc-rarity pwc-r-' + res.rarity + '">' + res.rarity + '</span></div>' +
          '<div class="pwc-name">' + p.name + '</div>' +
          '<div class="pwc-meta">' + (p.desc || '') +
            (res.isNew ? '<br><span class="pwc-new">NEW!</span> 下のコレクションから装備できるよ'
                       : '<br>被り… 🪙' + res.refund + ' 還元') + '</div>';
        sfx(res.rarity === 'SSR' || res.rarity === 'SR' ? 'notify' : 'pop');
        animating = false;
        refresh();
      }, 650);
    });
    function close() { ov.remove(); }
    ov.querySelector('.pwc-close').addEventListener('click', function () { sfx('close'); close(); });
    ov.addEventListener('pointerdown', function (e) { if (e.target === ov) close(); });
    refresh();
    return { close: close, refresh: refresh };
  }

  hookGacha();
  lastBalance = balance();

  root.PWCurrency = {
    balance: balance,
    earn: earn,
    spend: spend,
    canAfford: canAfford,
    onChange: onChange,
    mountPill: mountPill,
    earnFromScore: earnFromScore,
    scoreToCoins: scoreToCoins,
    openGacha: openGacha,
    pullGacha: pullGacha,
    ownedSkins: ownedSkins,
    equippedSkin: equippedSkin,
    equipSkin: equipSkin,
    RATES: RATES, REFUND: REFUND,
    SCORE_RULES: SCORE_RULES
  };
})();
