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
   - レスポンシブ: モーダルは max-height:100dvh 相当＋内部スクロールで
     上下切れを防ぐ https://github.com/archetech/archon/issues/2086 、
     clamp()/min()/min-width:0 で横溢れを防ぐ
     https://github.com/chandanjainhp/iphone-local-transfer
   ============================================================ */
(function () {
  'use strict';
  var root = (typeof window !== 'undefined') ? window : globalThis;
  if (root.PWCurrency) return;

  var WALLET_KEY = 'pw_arcade_wallet_v1';
  var SKINS_KEY = 'pw_skins_v1';
  var INITIAL_COINS = 3000;
  var RATES = { N: 0.60, R: 0.25, SR: 0.12, SSR: 0.03 };
  var REFUND = { N: 100, R: 300, SR: 800, SSR: 2000 };
  var PITY_SR = 10, PITY_SSR = 30, SOFT_FROM = 20;

  /* スコア→通貨換算: coins = max(min, round(score * k))（上限なし）
     2026-12-13 本人指定「各ゲームのクリア後のお金は上限設けず、
     成果に応じて支給」。好成績はそのまま比例して伸びる。
     同日23:28 本人指定「全体的にゲームで貰えるお金を増やして」
     への対応で、全ゲーム一律 ×2 に増額した
     （k と min を2倍。slot は対象外のまま0。×2は維持）。
     メダル単価は2026-12-14本人訂正で20コイン=1メダル
     （v234の円換算は誤解釈で全廃）。スロット3枚掛け1G=60コイン
     相当のため、×2後の典型プレイ約62コイン≒3.1メダル≒約1G分
     では足りず、同日本人指示「ゲームで貰える通貨も増やしてね」
     「計算して」でさらに全ゲーム一律 ×10 に増額した
     （計算表 .qa/currency_reward_medal_20261214.md）:
       典型プレイ中央値 約62→約620コイン≒31メダル≒約10.3G分。
       好成績は概ね1,000〜1,800枚（16.7〜30G分）、長尺 tetris
       好成績は4,000枚（66.7G分）まで伸びる（成果比例のまま）。
       ガチャ単発等のコイン建て価格・還元・初期残高も同率×10
       （単発100→1,000）にして相対バランスを維持。景品交換所の
       価格はメダル建て据え置き（最高額3,000メダル=購入換算
       60,000コイン=典型約97プレイ分の長期目標）。
     未登録ゲームは汎用係数（スコア1000で約200枚）。
     minScore があるゲームは score < minScore の間 min 保証を付けず
     round(score*k) のみ（短時間死亡の min 稼ぎ＝リスク無しリターンの封じ。
     survivors 30秒即死 score450 は16枚で、稼ぎにはならない）。
     scoreCap はコイン上限ではなく「スコア自体の妥当性上限」:
     バグ・改竄的な巨大スコアで残高が壊れないための最低限の防御。
     ×10増額に合わせ scoreCap は半分にし、異常値で頭打ちになる
     コイン額はv234比×5（概ね2,250〜25,000枚）に抑えた。
     半分でも理論最大・好成績より十分上あり、通常プレイでは
     決して当たらない（taiko 理論最大120万 < cap300万、
     tetris 好成績5万 < cap25万、survivors 30分クリア76,250 <
     cap62.5万 等）。
     survivors: 典型クリア (score≈24,250) は共通873枚＋ほしの
     かけら約155⭐。かけら経済（内ガチャ単発100⭐）は内側で
     閉じているため据え置き。20分クリア級 (score≈47,750) は
     約1,719枚＋かけら約330⭐。
     asmr は1分ごとの滞在報酬（score100〜160）で約130枚/分級。
     セッション上限は asmr.html 側で30→300枚に引き上げ済み。 */
  var SCORE_RULES = {
    tetris:      { k: 0.08,   min: 100, scoreCap: 250000 },
    suica:       { k: 0.2,    min: 100, scoreCap: 125000 },
    blockblast:  { k: 0.4,    min: 100, scoreCap: 62500 },
    blockzushi:  { k: 0.1,    min: 100, scoreCap: 250000 },
    minesweeper: { k: 1,      min: 100, scoreCap: 5000 },
    snake:       { k: 4,      min: 100, scoreCap: 6250 },
    jump:        { k: 0.4,    min: 100, scoreCap: 62500 },
    survivors:   { k: 0.036,  min: 60, minScore: 1500, scoreCap: 625000 },
    taiko:       { k: 0.001,  min: 100, scoreCap: 3000000 },
    starrhythm:  { k: 0.001,  min: 100, scoreCap: 3000000 },
    bandstudio:  { k: 0.002,  min: 100, scoreCap: 1125000 },
    reversi:     { k: 10,     min: 100, scoreCap: 500 },
    shogi:       { k: 20,     min: 100, scoreCap: 500 },
    majan:       { k: 0.02,   min: 100, scoreCap: 500000 },
    hanahuda:    { k: 4,      min: 100, scoreCap: 1250 },
    daihugou:    { k: 100,    min: 100, scoreCap: 50 },
    uno:         { k: 2,      min: 100, scoreCap: 5000 },
    rpg:         { k: 0.2,    min: 100, scoreCap: 125000 },
    caring:      { k: 2,      min: 100, scoreCap: 2500 },
    mofusen:     { k: 0.2,    min: 100, scoreCap: 125000 },
    knockback:   { k: 2,      min: 100, scoreCap: 12500 },
    crepe_biyori:{ k: 2,      min: 0,   scoreCap: 100 },
    asmr:        { k: 1,      min: 100, scoreCap: 5000 },
    slot:        { k: 0,      min: 0, max: 0 }
  };
  var DEFAULT_RULE = { k: 0.2, min: 100, scoreCap: 125000 };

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
    if (!(r.k > 0)) return 0; /* slot 等、スコア報酬なし */
    var s = Math.max(0, Number(score) || 0);
    /* 異常値防御: スコア自体の妥当性上限（Infinity もここで止まる）。
       コイン側に上限は無いので、好成績は青天井で比例する。 */
    if (r.scoreCap > 0) s = Math.min(s, r.scoreCap);
    var raw = Math.round(s * r.k);
    if (r.minScore && s < r.minScore) return raw;
    return Math.max(r.min, raw);
  }
  /* survivors の token はランごとに一意（時刻+乱数）なので、ページ再読込を
     またいだ再提示でも二重付与しないよう直近100件を永続化する。
     他ゲームには決定的な token（例 daihugou 'solo:'+rounds）があり、
     永続化すると正当な次回付与を塞ぐ恐れがあるため survivors 限定。 */
  var SURV_TOKEN_KEY = 'pw_survivors_issued_v1';
  function survTokenSeen(token) {
    try {
      var s = ls(); if (!s) return false;
      var arr = JSON.parse(s.getItem(SURV_TOKEN_KEY) || '[]');
      return Array.isArray(arr) && arr.indexOf(token) >= 0;
    } catch (e) { return false; }
  }
  function survTokenRecord(token) {
    try {
      var s = ls(); if (!s) return;
      var arr = JSON.parse(s.getItem(SURV_TOKEN_KEY) || '[]');
      if (!Array.isArray(arr)) arr = [];
      arr.push(token);
      if (arr.length > 100) arr = arr.slice(arr.length - 100);
      s.setItem(SURV_TOKEN_KEY, JSON.stringify(arr));
    } catch (e) {}
  }
  /* token: 結果ごとに一意な文字列（例 gameId+':'+開始時刻）。
     同一tokenの再呼び出しは加算せず0を返す。省略時は自動生成。 */
  function earnFromScore(gameId, score, token) {
    var coins = scoreToCoins(gameId, score);
    if (coins <= 0) return 0;
    token = token || (gameId + ':' + Date.now() + ':' + Math.random().toString(36).slice(2, 8));
    if (issuedTokens[token]) return 0;
    if (gameId === 'survivors' && survTokenSeen(token)) return 0;
    issuedTokens[token] = true;
    if (gameId === 'survivors') survTokenRecord(token);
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
  /* ガチャ価格建て: 各ゲームは旧建て price:100 を渡す。報酬×10増額
     （2026-12-14）に合わせ実額は10倍（単発1,000コイン）で表示・徴収する */
  var GACHA_PRICE_SCALE = 10;
  function gachaPrice(opts) {
    return (opts && opts.price != null ? opts.price : 100) * GACHA_PRICE_SCALE;
  }
  /* 1回引く（UIなし）。不足時は null。 */
  function pullGacha(opts) {
    opts = opts || {};
    var gameId = opts.gameId, pool = opts.pool || [], price = gachaPrice(opts);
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
    else { refund = REFUND[rarity] || 100; }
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
    /* 横画面(844x390)でも上下が切れないよう、オーバーレイ側に余白を持たせ
       パネルは 100dvh 内に収めて内部スクロールにする（中央寄せのまま
       内容がはみ出すと上端へ戻れないため、max-height+overflow が必須） */
    /* z-index は共通ヘッダー(#pwHeader:99995)より上。横画面でパネル上端が
       ヘッダー裏に隠れてタイトル・閉じるが見えなくなるのを防ぐ */
    '.pwc-overlay{position:fixed;inset:0;z-index:100100;display:flex;align-items:center;justify-content:center;box-sizing:border-box;',
    'padding:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));',
    'background:rgba(4,6,18,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);',
    '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;',
    'font-family:"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif;color:#eef2ff}',
    '.pwc-panel{box-sizing:border-box;width:min(94vw,400px);max-height:calc(100dvh - 16px);overflow-y:auto;overscroll-behavior:contain;',
    '-webkit-overflow-scrolling:touch;border-radius:22px;padding:14px;',
    'background:linear-gradient(165deg,rgba(30,34,72,.94),rgba(12,14,38,.96));',
    'border:1px solid rgba(148,163,255,.35);box-shadow:0 18px 50px rgba(0,0,0,.6)}',
    /* スクロールしてもタイトルと閉じるボタンが常に見えるよう sticky 化 */
    '.pwc-head{display:flex;align-items:center;gap:8px;position:sticky;top:-14px;z-index:2;margin:-14px -14px 0;padding:10px 14px 6px;',
    'background:linear-gradient(180deg,rgba(30,34,72,.98),rgba(30,34,72,.92));border-radius:22px 22px 0 0}',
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
    '.pwc-sec{font-size:13px;font-weight:900;color:#a5b4fc;margin:14px 2px 4px}',
    /* 横画面・低背画面では横幅を使ってコンパクト化し、タイトル／閉じる／
       排出率までをスクロールなしで見せる（コレクションだけ下へスクロール） */
    '@media (orientation:landscape) and (max-height:500px){',
    '.pwc-panel{width:min(96vw,680px);max-height:calc(100dvh - 12px);padding:10px 14px;border-radius:18px}',
    '.pwc-head{top:-10px;margin:-10px -14px 0;padding:6px 14px 4px;border-radius:18px 18px 0 0}',
    '.pwc-title{font-size:16px}.pwc-close{width:44px;height:44px}',
    '.pwc-stage{min-height:0;padding:4px 0 0;gap:2px}',
    '.pwc-capsule{width:48px;height:48px;font-size:24px}',
    '.pwc-name{font-size:16px}.pwc-meta{font-size:12px;line-height:1.45}',
    '.pwc-btn{min-height:48px;margin-top:6px}.pwc-sub{min-height:44px;margin-top:6px}',
    '.pwc-rates{margin-top:6px;font-size:11px;line-height:1.5}',
    '.pwc-sec{margin:8px 2px 2px}',
    '.pwc-dex{grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:6px;margin-top:6px}',
    '.pwc-cell{min-height:62px;padding:5px 2px 4px}.pwc-cell .e{font-size:20px}.pwc-cell .n{min-height:20px}',
    '}'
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
    var price = gachaPrice(opts);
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
        /* まとめて引くボタンは無く1回ずつ引く仕様のため回数で表記する */
        '排出率 SSR 3% / SR 12% / R 25% / N 60%（10回引くまでにSR以上保証・30回引くまでにSSR天井）<br>' +
        'SR以上まであと ' + (PITY_SR - st.pity) + '回 ／ SSR天井まであと ' + (PITY_SSR - st.ssrPity) + '回';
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

  /* ---------------- 一度きりの残高リセット（god: 1,000コイン） ----------------
     2026-12-12 本人依頼。ユーザー名 god でログインした端末で一度だけ
     残高を1,000にし（報酬×10増額に合わせ旧100から換算）、フラグを立てる。フラグキーもクラウド同期対象
     （account.js syncableKey で除外されていない）なので、他端末へ
     同期された後は再リセットされない。ゲスト・他ユーザーには無影響。 */
  var RESET_FLAG = 'pw_balance_reset_god_20261212';
  var resetDone = false;
  function maybeResetGodBalance() {
    if (resetDone) return true;
    try {
      var s = ls();
      if (!s) return false;
      if (s.getItem(RESET_FLAG)) { resetDone = true; return true; }
      var acc = root.PWAccount;
      if (!acc || typeof acc.user !== 'function') return false;
      var u = acc.user();
      if (!u || !u.username) return false; /* ログイン未確定・ゲスト */
      /* ユーザー名は大文字小文字を区別せず一意（usernameLower） */
      if (String(u.username).toLowerCase() !== 'god') return false;
      var w = ensureWallet();
      var before = w.coins;
      w.coins = 1000;
      writeWallet(w);
      s.setItem(RESET_FLAG, '1');
      resetDone = true;
      /* ゲーセン側モジュール同居時も wallet() の読み直しで追従する */
      notify('balance-reset', 1000 - before);
      return true;
    } catch (e) { return false; }
  }
  /* ---------------- 一度きりの補填（unko: +2,000コイン） ----------------
     2026-12-13 本人依頼。god リセットと同方式: ユーザー名 unko で
     ログイン確定した端末で一度だけ既存残高へ +2,000 し（報酬×10増額に合わせ旧+200から換算）、フラグを立てる。
     フラグキーもクラウド同期対象（syncableKey で除外されていない）ので、
     他端末へ同期された後は再付与されない。ゲスト・他ユーザーには無影響。
     付与は earn() 経由（ゲーセン側モジュール同居時はそちらへ委譲し、
     二重管理を避ける）。メモリ上の完了フラグを先に立ててから付与し、
     notify 経由の再入でも二重付与しない。 */
  var COMPENSATE_FLAG = 'pw_compensate_unko_20261213';
  var COMPENSATE_COINS = 2000;
  var compensateDone = false;
  function maybeCompensateUnko() {
    if (compensateDone) return true;
    try {
      var s = ls();
      if (!s) return false;
      if (s.getItem(COMPENSATE_FLAG)) { compensateDone = true; return true; }
      var acc = root.PWAccount;
      if (!acc || typeof acc.user !== 'function') return false;
      var u = acc.user();
      if (!u || !u.username) return false; /* ログイン未確定・ゲスト */
      /* ユーザー名は大文字小文字を区別せず一意（usernameLower） */
      if (String(u.username).toLowerCase() !== 'unko') return false;
      compensateDone = true;
      earn(COMPENSATE_COINS, '補填');
      s.setItem(COMPENSATE_FLAG, '1');
      return true;
    } catch (e) { return false; }
  }
  (function watchOneTimeGrants() {
    function check() {
      var a = maybeResetGodBalance();
      var b = maybeCompensateUnko();
      return a && b;
    }
    if (check()) return;
    var tries = 0, gateHooked = false;
    var timer = setInterval(function () {
      tries++;
      /* PWAccount が後から読み込まれるページもあるため都度確認して接続 */
      if (!gateHooked && root.PWAccount && typeof root.PWAccount.onGateChange === 'function') {
        gateHooked = true;
        try { root.PWAccount.onGateChange(function () { check(); }); } catch (e) {}
      }
      if (check() || tries >= 240) clearInterval(timer); /* 最大約2分 */
    }, 500);
  })();

  /* ============================================================
     まじょさば内経済 v229（本人指定 2026-12-13）
     「1プレイ平均200コイン分の価値・内ガチャもその分安く」
     survivors.html は715KBで push 上限(404,048B)を超えるため、
     数値はここから window.__surv のオブジェクトを上書き注入する。
     設計: ほしのかけら経済を全体に 1/10 へ再デノミネーション
       ガチャ単発 ⭐1,000→100（共通コインガチャ100枚と同水準）
       典型クリアラン獲得 約1,550⭐→約155⭐（＋共通コイン44枚≒200）
       ショップ/キャラ/実績/ミッション/返還も同率 1/10
       既存残高・累計も 1/10（実質価値は不変・一度だけ移行）
     あわせて倍率の暴走を圧縮: 旧はステージ×難易度(段階複利)×時間
       ×継承×星屑あつめ×ラッキーで最大約586倍（30分）まで膨らみ、
       高難度周回で1ラン数百連分が手に入った。新はステージ最大1.7×
       難易度最大1.9×時間0.1（時間モードの二重取り廃止）で、
       継承等を全部盛っても基礎ジェムの約0.93倍が上限。
     const の GACHA_COST1/10 は上書きできないため、ガチャボタンだけ
     こちらの抽選（天井・確率・限界突破・返還は本体の部品を再利用）に
     差し替える。survivors.html を編集できるようになったら本体へ移すこと。
     移行マーカーは meta.lb.__econ229（loadMeta のホワイトリストで
     未知フィールドが消えるため、保存に残る既存オブジェクト内へ置く。
     lb はキャラidでしか引かれず、転生でも消えない）。 */
  var SURV_ECON = {
    gachaCost1: 100, gachaCost10: 1000, scale: 0.1, timeShard: 0.1,
    stageShard: { grass: 1, beach: 1.1, bamboo: 1.2, volcano: 1.3,
                  snow: 1.4, void: 1.5, sakura: 1.6, tenku: 1.7 },
    diffShard: { normal: 1, hard: 1.3, hell: 1.6, abyss: 1.9 }
  };
  function survScaled(v) { return v > 0 ? Math.max(1, Math.round(v * SURV_ECON.scale)) : 0; }
  function survScaleText(text) {
    return String(text).replace(/⭐([\d,]+)/g, function (m, n) {
      return '⭐' + survScaled(parseInt(n.replace(/,/g, ''), 10)).toLocaleString();
    });
  }
  function applySurvivorsEcon(sv) {
    if (!sv || sv.__econV229) return false;
    sv.__econV229 = true;
    var id, i;
    for (id in sv.UPGRADES) {
      var up = sv.UPGRADES[id];
      up.costs = up.costs.map(survScaled);
      if (up.desc) up.desc = survScaleText(up.desc);
    }
    for (id in sv.ACHIEVEMENTS) {
      var ach = sv.ACHIEVEMENTS[id];
      ach.reward = survScaled(ach.reward);
      if (id === 'shards1k' || id === 'shards10k') {
        ach.target = survScaled(ach.target);
        ach.desc = ach.desc.replace(/([\d,]+)/, survScaled(ach.target * 10).toLocaleString());
      }
    }
    for (id in sv.MISSIONS) sv.MISSIONS[id].reward = survScaled(sv.MISSIONS[id].reward);
    for (id in sv.MISSION_TIER_REWARD)
      sv.MISSION_TIER_REWARD[id] = survScaled(sv.MISSION_TIER_REWARD[id]);
    for (id in sv.CHARS) if (sv.CHARS[id].cost > 0) sv.CHARS[id].cost = survScaled(sv.CHARS[id].cost);
    for (id in sv.GACHA_REFUND) sv.GACHA_REFUND[id] = survScaled(sv.GACHA_REFUND[id]);
    for (id in SURV_ECON.stageShard) if (sv.STAGES[id]) sv.STAGES[id].shard = SURV_ECON.stageShard[id];
    for (id in SURV_ECON.diffShard) if (sv.DIFFS[id]) {
      sv.DIFFS[id].shard = SURV_ECON.diffShard[id];
      sv.DIFFS[id].sShard = 1; /* ステージ段階の複利を廃止（ステージ倍率と二重取り） */
    }
    for (id in sv.TIME_MODES) sv.TIME_MODES[id].shard = SURV_ECON.timeShard;
    /* クリアボーナス(bonus)は乗算前加算のため据え置きで実効 5/10/15 になる */

    /* 既存残高の移行（一度だけ・実質価値不変） */
    var meta = sv.meta;
    if (meta && meta.lb && !meta.lb.__econ229) {
      var sh = Math.round((meta.shards || 0) * SURV_ECON.scale);
      var earned = Math.round(((meta.stats && meta.stats.shardsEarned) || 0) * SURV_ECON.scale);
      var spent = earned - sh;
      if (spent < 0) { earned = sh; spent = 0; }
      meta.shards = sh;
      if (meta.stats) { meta.stats.shardsEarned = earned; meta.stats.shardsSpent = spent; }
      meta.lb.__econ229 = 1;
      if (sv.saveMeta) sv.saveMeta();
    }

    /* ガチャ: const 価格を避けてボタン側を差し替える */
    function fixGachaButtons() {
      var b1 = document.getElementById('gacha1Btn');
      var b10 = document.getElementById('gacha10Btn');
      if (b1) { b1.textContent = '1回引く ⭐' + SURV_ECON.gachaCost1; b1.disabled = meta.shards < SURV_ECON.gachaCost1; }
      if (b10) { b10.textContent = '10連 ⭐' + SURV_ECON.gachaCost10.toLocaleString(); b10.disabled = meta.shards < SURV_ECON.gachaCost10; }
    }
    function resolveChar(rarity) {
      var pool = sv.GACHA_POOLS[rarity];
      var cid = pool[Math.floor(Math.random() * pool.length)];
      if (meta.unlocked.indexOf(cid) < 0) { meta.unlocked.push(cid); return { id: cid, rarity: rarity, kind: 'new', refund: 0, lb: 0 }; }
      var lb = sv.lbOf(cid);
      if (lb < sv.LB_MAX) {
        var nlb = lb + 1; meta.lb[cid] = nlb;
        return { id: cid, rarity: rarity, kind: 'lb', refund: 0, lb: nlb, awaken: rarity === 'UR' && nlb >= sv.LB_MAX };
      }
      var refund = sv.GACHA_REFUND[rarity];
      meta.shards += refund;
      if (meta.stats) meta.stats.shardsEarned += refund;
      return { id: cid, rarity: rarity, kind: 'refund', refund: refund, lb: lb };
    }
    function draw(count) {
      var cost = count >= 10 ? SURV_ECON.gachaCost10 : SURV_ECON.gachaCost1 * count;
      if (meta.shards < cost) return null;
      meta.shards -= cost;
      if (meta.stats) meta.stats.shardsSpent += cost;
      var rarities = [];
      for (i = 0; i < count; i++) rarities.push(sv.rollGachaRarity());
      if (count >= 10 && !rarities.some(function (r) { return r !== 'R'; }))
        rarities[rarities.length - 1] = 'SR';
      var results = rarities.map(resolveChar);
      if (sv.saveMeta) sv.saveMeta();
      if (sv.updateShardUI) sv.updateShardUI();
      return results;
    }
    function renderResults(results) {
      var wrap = document.getElementById('gachaResults');
      if (!wrap) return;
      wrap.innerHTML = '';
      results.forEach(function (r) {
        var ch = sv.CHARS[r.id];
        var d = document.createElement('div');
        d.className = 'gachaCard rar' + r.rarity;
        d.dataset.gachaChar = r.id; d.dataset.rarity = r.rarity;
        var resTxt = r.awaken ? '🌟 フル覚醒！ イラストが変化した！'
          : r.kind === 'new' ? '✨ NEW！ 解放'
          : r.kind === 'lb' ? '⬆ 限界突破 ' + r.lb + '凸'
          : '⭐ ' + r.refund + ' 返還（5凸済）';
        if (r.awaken) d.classList.add('awaken');
        d.innerHTML = '<div class="gRar">' + r.rarity + '</div><canvas width="104" height="104"></canvas>' +
          '<div class="gName">' + ch.name + '</div><div class="gRes">' + resTxt + '</div>';
        if (sv.drawCharIcon) sv.drawCharIcon(d.querySelector('canvas'), r.id);
        wrap.appendChild(d);
      });
    }
    function onDraw(count) {
      var res = draw(count);
      if (!res) { fixGachaButtons(); return; }
      if (sv.renderGacha) sv.renderGacha(); /* 天井・残高表示を更新（結果欄は消える） */
      renderResults(res);
      fixGachaButtons();
      if (sv.showUrGachaFx) sv.showUrGachaFx(res);
      if (sv.renderTitleMeta) sv.renderTitleMeta();
    }
    var b1 = document.getElementById('gacha1Btn');
    var b10 = document.getElementById('gacha10Btn');
    if (b1) b1.onclick = function () { onDraw(1); };
    if (b10) b10.onclick = function () { onDraw(10); };
    var tabBtn = document.getElementById('gachaBtn');
    if (tabBtn && tabBtn.onclick) {
      var origTab = tabBtn.onclick;
      tabBtn.onclick = function (e) { var r = origTab.call(this, e); fixGachaButtons(); return r; };
    }
    var rates = document.querySelector('.gachaRates');
    if (rates) rates.innerHTML = survScaleText(rates.innerHTML);

    if (sv.updateShardUI) sv.updateShardUI();
    if (sv.renderTitleMeta) sv.renderTitleMeta();
    if (sv.renderShop) sv.renderShop();
    fixGachaButtons();
    return true;
  }
  (function watchSurvivorsEcon() {
    if (typeof document === 'undefined' || typeof location === 'undefined') return;
    if (!/survivors\.html$/.test(location.pathname)) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (root.__surv && document.getElementById('gacha1Btn')) {
        clearInterval(timer);
        try { applySurvivorsEcon(root.__surv); } catch (e) {}
      } else if (tries >= 100) clearInterval(timer); /* 最大約10秒 */
    }, 100);
  })();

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
    SCORE_RULES: SCORE_RULES,
    SURVIVORS_ECON: SURV_ECON
  };
})();
