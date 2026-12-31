/* ============================================================
   PlayWeb ゲーセン ― 屋台・ミニゲーム要素（arcade_fun.js）
   もぐらたたき / 射的 / コイン落とし / 抽選ルーレット /
   NPCじゃんけん / 隠し宝箱（日替わり出現）
   報酬は共通財布（PWArcadeGacha）へ。1日の獲得上限で経済を守る。

   技法メモ（git参照・コード流用なし）:
   - もぐら: 空き穴だけから選ぶスポーン＋残り時間で出現間隔と
     出現時間を短縮する難易度ランプ、コンボとベスト保存
     https://dev48v.medium.com/i-built-whac-a-mole-in-vanilla-js-timers-random-spawns-de8dce7db4fb
   - ルーレット: 当選セグメントを先に決め cubic ease-out で
     その角度へ止める spinToItem 方式、セグメント通過ティック
     https://github.com/crazytim/spin-wheel/
   - コイン落とし: 往復する押し板＋円同士の押し合い物理で
     手前の縁から落とす（本格物理エンジン不使用の軽量版）
     https://github.com/gildas-lormeau?tab=repositories （coin-pusher-2000）
   ============================================================ */
(function () {
  'use strict';
  var STORE = 'pw_arcade_fun_v1';
  function today() { return new Date().toDateString(); }
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) {}
    if (!s || s.date !== today()) {
      s = { date: today(), earned: {}, rouletteSpins: 0, jankenWins: 0, chestOpened: false, best: (s && s.best) || {} };
      save(s);
    }
    return s;
  }
  function save(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) {} }
  function gacha() { return window.PWArcadeGacha || null; }
  function balance() { var g = gacha(); return g ? g.wallet().coins : 0; }
  function sfx(n) { if (typeof window.sfx === 'function') window.sfx(n); }
  /* 1日の獲得上限つきでコイン付与。実際に付与した額を返す */
  function earnCapped(game, n, cap, reason) {
    var s = load();
    var got = s.earned[game] || 0;
    var pay = Math.max(0, Math.min(n, cap - got));
    if (pay > 0) {
      s.earned[game] = got + pay; save(s);
      var g = gacha(); if (g) g.addCoins(pay, reason);
      if (typeof window.refreshCoinPill === 'function') window.refreshCoinPill();
    }
    return pay;
  }
  function spend(n) {
    var g = gacha();
    if (!g || !g.spendCoins(n)) return false;
    if (typeof window.refreshCoinPill === 'function') window.refreshCoinPill();
    return true;
  }

  /* ── モーダル共通シェル ── */
  var modal = null, bodyEl = null, titleEl = null, cleanup = null;
  function ensureModal() {
    if (modal) return;
    modal = document.createElement('div');
    modal.id = 'funModal';
    modal.setAttribute('role','dialog');
    modal.setAttribute('aria-modal','true');
    modal.setAttribute('aria-labelledby','funTitle');
    modal.style.cssText = 'position:fixed;inset:0;z-index:65;display:none;align-items:center;justify-content:center;background:rgba(4,6,18,.68);padding:10px;box-sizing:border-box';
    modal.innerHTML =
      '<div class="glass" style="width:min(400px,96vw);max-height:94dvh;overflow-y:auto;border-radius:22px;padding:16px;text-align:center;box-sizing:border-box">' +
      '<div id="funTitle" style="font-weight:900;font-size:17px"></div>' +
      '<div id="funBody" style="margin-top:10px"></div>' +
      '<button class="subbtn" id="funClose" style="width:100%;margin-top:10px;min-height:44px">閉じる</button></div>';
    document.body.appendChild(modal);
    bodyEl = modal.querySelector('#funBody');
    titleEl = modal.querySelector('#funTitle');
    modal.querySelector('#funClose').onclick = close;
    modal.addEventListener('keydown',function(e){ if(e.key==='Escape')close(); });
    modal.addEventListener('pointerdown', function (e) { if (e.target === modal) close(); });
  }
  function open(title) {
    ensureModal();
    if (cleanup) { cleanup(); cleanup = null; }
    titleEl.textContent = title;
    bodyEl.innerHTML = '';
    modal.style.display = 'flex';
    modal.firstElementChild.scrollTop = 0;
    modal.querySelector('#funClose').focus({preventScroll:true});
    sfx('open');
  }
  function close() {
    if (cleanup) { cleanup(); cleanup = null; }
    if (modal) modal.style.display = 'none';
    sfx('close');
  }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d; }
  function crisp(cv,g) {
    var ratio = Math.min(2,Math.ceil(window.devicePixelRatio || 1));
    cv.width*=ratio;cv.height*=ratio;g.scale(ratio,ratio);
  }
  function msg(t) {
    var m = bodyEl.querySelector('.funMsg');
    if (m) m.textContent = t;
  }
  var MSG = '<div class="funMsg" role="status" style="min-height:24px;font-weight:800;font-size:14.5px;margin-top:8px;line-height:1.5"></div>';

  /* ============================================================
     1) もぐらたたき台（30秒・無料・スコア→コイン）
     ============================================================ */
  function openMogura() {
    open('🔨 もぐらたたき台');
    var s = load();
    bodyEl.appendChild(el(
      '<div style="font-size:13px;font-weight:700;opacity:.85">30秒でたたこう！ 金の星は5点、爆弾は−3点<br>ベスト: ' + (s.best.mogura || 0) + '点／報酬は1日1,000コインまで</div>' +
      '<div style="display:flex;justify-content:space-between;font-weight:900;font-size:16px;margin:8px 2px"><span>⏱ <span id="mgTime">30</span></span><span>スコア <span id="mgScore">0</span></span><span>コンボ <span id="mgCombo">0</span></span></div>' +
      '<div id="mgGrid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px"></div>' + MSG +
      '<button class="bigbtn" id="mgStart" style="width:100%;margin-top:6px;min-height:48px">スタート</button>'));
    var grid = bodyEl.querySelector('#mgGrid');
    var holes = [];
    for (var i = 0; i < 9; i++) {
      var b = document.createElement('button');
      b.style.cssText = 'aspect-ratio:1;border:none;border-radius:50%;font-size:44px;cursor:pointer;background:radial-gradient(circle at 50% 65%,#3f2a1a 55%,#7c4a2d 78%,#a06a3f);box-shadow:inset 0 -8px 14px rgba(0,0,0,.55);touch-action:manipulation;-webkit-tap-highlight-color:transparent';
      b.textContent = '';
      b.setAttribute('aria-label','穴 ' + (i+1));
      grid.appendChild(b);
      holes.push({ btn: b, label: b.getAttribute('aria-label'), kind: null, hideAt: 0 });
    }
    var playing = false, score = 0, combo = 0, endAt = 0, raf = 0, spawnTimer = 0;
    holes.forEach(function (h) {
      h.btn.onclick = function () {
        if (!playing || !h.kind) { if (playing) { combo = 0; sync(); } return; }
        if(Date.now()>=endAt){ finish(); return; }
        if (h.kind === 'bomb') { score = Math.max(0, score - 3); combo = 0; h.btn.textContent = '💥'; sfx('error'); }
        else {
          combo++;
          score += (h.kind === 'gold' ? 5 : 1) + (combo >= 10 ? 1 : 0);
          h.btn.textContent = '💫'; sfx('pop');
        }
        h.kind = null; h.btn.setAttribute('aria-label',h.label);
        setTimeout(function () { if (!h.kind) h.btn.textContent = ''; }, 180);
        sync();
      };
    });
    function sync() {
      bodyEl.querySelector('#mgScore').textContent = score;
      bodyEl.querySelector('#mgCombo').textContent = combo;
    }
    function spawn() {
      if (!playing) return;
      var free = holes.filter(function (h) { return !h.kind; });
      var remain = Math.max(0, endAt - Date.now());
      var progress = 1 - remain / 30000; // 0→1 で難化
      if (free.length) {
        var h = free[Math.floor(Math.random() * free.length)];
        var r = Math.random();
        h.kind = r < 0.1 ? 'gold' : (r < 0.2 ? 'bomb' : 'mole');
        h.btn.dataset.kind = h.kind;
        h.btn.textContent = h.kind === 'gold' ? '🌟' : (h.kind === 'bomb' ? '💣' : '🐹');
        h.btn.setAttribute('aria-label',h.kind === 'gold' ? '金の星' : h.kind === 'bomb' ? '爆弾' : 'もぐら');
        var upMs = (1150 - progress * 550) * (0.8 + Math.random() * 0.4);
        h.hideAt = Date.now() + upMs;
      }
      var interval = 720 - progress * 380;
      spawnTimer = setTimeout(spawn, interval * (0.75 + Math.random() * 0.5));
    }
    function loop() {
      if (!playing) return;
      raf = requestAnimationFrame(loop);
      var remain = Math.max(0, endAt - Date.now());
      bodyEl.querySelector('#mgTime').textContent = Math.ceil(remain / 1000);
      var now = Date.now();
      holes.forEach(function (h) {
        if (h.kind && now > h.hideAt) {
          if (h.kind !== 'bomb') combo = 0;
          h.kind = null; h.btn.setAttribute('aria-label',h.label); h.btn.textContent = ''; sync();
        }
      });
      if (remain <= 0) finish();
    }
    function finish() {
      playing = false;
      clearTimeout(spawnTimer); cancelAnimationFrame(raf);
      holes.forEach(function (h) { h.kind = null; h.btn.setAttribute('aria-label',h.label); h.btn.textContent = ''; });
      var st = load();
      var isBest = score > (st.best.mogura || 0);
      if (isBest) { st.best.mogura = score; save(st); }
      var pay = earnCapped('mogura', score * 10, 1000, 'もぐらたたき');
      msg('終了！ ' + score + '点' + (isBest ? '（ベスト更新！）' : '') + ' → 🪙 +' + pay + (pay < score * 10 ? '（本日の上限）' : ''));
      sfx('match');
      bodyEl.querySelector('#mgStart').textContent = 'もう1回';
      bodyEl.querySelector('#mgStart').disabled = false;
    }
    bodyEl.querySelector('#mgStart').onclick = function () {
      score = 0; combo = 0; playing = true;
      window.PWPlays?.start('mogura');
      endAt = Date.now() + 30000;
      this.disabled = true; this.textContent = 'プレイ中'; sync(); msg('10コンボから1点プラス！');
      spawn(); loop();
    };
    cleanup = function () { playing = false; clearTimeout(spawnTimer); cancelAnimationFrame(raf); };
  }

  /* ============================================================
     2) 射的屋台（10発・動く的・景品ポイント→コイン）
     ============================================================ */
  function openShateki() {
    open('🎯 射的屋台');
    bodyEl.appendChild(el(
      '<div style="font-size:13px;font-weight:700;opacity:.85">動く景品をタップで撃て！10発勝負<br>🧸🦄50点 🍭20点 🎈10点／報酬は1日1,000コインまで</div>' +
      '<canvas id="shCv" width="360" height="300" style="width:100%;border-radius:14px;margin-top:8px;background:linear-gradient(180deg,#450a0a,#7f1d1d 60%,#991b1b);touch-action:manipulation"></canvas>' +
      '<div style="display:flex;justify-content:space-between;font-weight:900;font-size:16px;margin-top:6px"><span>🔫 残り <span id="shShots">10</span></span><span>スコア <span id="shScore">0</span></span></div>' + MSG +
      '<button class="bigbtn" id="shStart" style="width:100%;margin-top:6px;min-height:48px">スタート</button>'));
    var cv = bodyEl.querySelector('#shCv'), g = cv.getContext('2d');
    crisp(cv,g);
    var PRIZES = [
      { em: '🧸', pts: 50, r: 24, sp: 55 }, { em: '🍭', pts: 20, r: 20, sp: 85 },
      { em: '🎈', pts: 10, r: 19, sp: 115 }, { em: '🍭', pts: 20, r: 20, sp: 95 },
      { em: '🎈', pts: 10, r: 19, sp: 130 }, { em: '🦄', pts: 50, r: 24, sp: 65 },
    ];
    var ending = false, targets = [], shots = 0, score = 0, playing = false, raf = 0, last = 0, flashes = [];
    function reset() {
      targets = PRIZES.map(function (p, i) {
        return { em: p.em, pts: p.pts, r: p.r, x: 40 + i * 56, y: 62 + (i % 3) * 78, vx: (i % 2 ? -1 : 1) * p.sp, alive: true, wob: Math.random() * 6 };
      });
    }
    function draw(now) {
      g.clearRect(0, 0, 360, 300);
      var curtain = g.createLinearGradient(0,0,0,300);
      curtain.addColorStop(0,'#09253f');curtain.addColorStop(1,'#10868c');
      g.fillStyle = curtain; g.fillRect(0,0,360,300);
      for(var k=0;k<12;k++){
        g.fillStyle=k%2?'#f34b62':'#fff3d0';
        g.fillRect(k*30,0,30,16);
        g.beginPath();g.arc(k*30+15,16,15,0,Math.PI);g.fill();
      }
      g.fillStyle = 'rgba(253,230,138,.9)';
      for (var i = 0; i < 9; i++) { g.beginPath(); g.arc(22 + i * 40, 18, 5, 0, 7); g.fill(); }
      [62, 140, 218].forEach(function (y) { g.fillStyle = '#071e39'; g.fillRect(0,y+25,360,14);
        g.fillStyle='#e87537';g.fillRect(0,y+23,360,10);
        g.fillStyle='#ffdb70';g.fillRect(0,y+23,360,4); });
      g.textAlign = 'center'; g.textBaseline = 'middle';
      targets.forEach(function (t) {
        if (!t.alive) return;
        g.fillStyle='#04173575';g.beginPath();g.ellipse(t.x,t.y+22,t.r,4,0,0,7);g.fill();
        g.fillStyle='#fff';g.font = (t.r * 1.7) + 'px sans-serif';
        g.fillText(t.em, t.x, t.y + Math.sin(now / 300 + t.wob) * 3);
      });
      flashes = flashes.filter(function (f) { return now - f.at < 260; });
      flashes.forEach(function (f) {
        g.strokeStyle = 'rgba(253,230,138,' + (1 - (now - f.at) / 260) + ')';
        g.lineWidth = 3;
        g.beginPath(); g.arc(f.x, f.y, 10 + (now - f.at) / 9, 0, 7); g.stroke();
        if (f.text) { g.fillStyle = '#fde68a'; g.font = '900 18px sans-serif'; g.fillText(f.text, f.x, f.y - 26); }
      });
    }
    function loop(ts) {
      if (!playing) return;
      raf = requestAnimationFrame(loop);
      var dt = Math.min(0.05, (ts - last) / 1000 || 0.016); last = ts;
      targets.forEach(function (t) {
        if (!t.alive) return;
        t.x += t.vx * dt;
        if (t.x < t.r + 4) { t.x = t.r + 4; t.vx = Math.abs(t.vx); }
        if (t.x > 360 - t.r - 4) { t.x = 360 - t.r - 4; t.vx = -Math.abs(t.vx); }
      });
      draw(ts);
    }
    reset(); draw(0);
    cv.addEventListener('pointerdown', function (e) {
      if (!playing || ending || shots <= 0 || !e.isPrimary) return;
      var rect = cv.getBoundingClientRect();
      var x = (e.clientX - rect.left) / rect.width * 360;
      var y = (e.clientY - rect.top) / rect.height * 300;
      shots--;
      bodyEl.querySelector('#shShots').textContent = shots;
      sfx('pop');
      var hit = null, nearest = Infinity;
      targets.forEach(function (t) {
        var dist = Math.hypot(t.x - x, t.y - y);
        if (t.alive && dist < nearest && dist < Math.max(22 * 360 / rect.width, t.r + 8)) {
          hit = t; nearest = dist;
        }
      });
      if (hit) {
        hit.alive = false; score += hit.pts;
        flashes.push({ x: hit.x, y: hit.y, at: performance.now(), text: '+' + hit.pts });
        bodyEl.querySelector('#shScore').textContent = score;
        sfx('match');
      } else {
        flashes.push({ x: x, y: y, at: performance.now(), text: '' });
      }
      if (shots <= 0 || targets.every(function (t) { return !t.alive; })) {
        ending = true; setTimeout(finish, 450);
      }
    });
    function finish() {
      if (!playing) return;
      playing = false; cancelAnimationFrame(raf);
      var pay = earnCapped('shateki', score * 10, 1000, '射的屋台');
      msg('終了！ ' + score + '点 → 🪙 +' + pay + (pay < score * 10 ? '（本日の上限）' : ''));
      bodyEl.querySelector('#shStart').textContent = 'もう1回';
      bodyEl.querySelector('#shStart').disabled = false;
    }
    bodyEl.querySelector('#shStart').onclick = function () {
      ending = false; shots = 10; score = 0; playing = true; last = performance.now();
      window.PWPlays?.start('shateki');
      bodyEl.querySelector('#shShots').textContent = shots;
      bodyEl.querySelector('#shScore').textContent = 0;
      this.disabled = true; this.textContent = 'プレイ中'; msg('狙って撃て！');
      reset(); loop(last);
    };
    cleanup = function () { playing = false; cancelAnimationFrame(raf); };
  }

  /* ============================================================
     3) コイン落とし（メダルプッシャー）
     1枚50コインで投入、手前の縁から落ちた分が払い出し。
     横の溝に落ちた分は没収。1日の純増上限800コイン。
     ============================================================ */
  function openPusher() {
    open('🪙 コイン落とし');
    bodyEl.appendChild(el(
      '<div style="font-size:13px;font-weight:700;opacity:.85">タップした位置からコインを落とそう（1枚50コイン）<br>手前に落ちたら払い出し！横の溝は没収…</div>' +
      '<canvas id="puCv" width="360" height="340" style="width:100%;border-radius:14px;margin-top:8px;background:linear-gradient(180deg,#172554,#1e3a8a 55%,#172554);touch-action:manipulation"></canvas>' +
      '<div style="display:flex;justify-content:space-between;font-weight:900;font-size:15px;margin-top:6px"><span>残高 <span id="puBal"></span>🪙</span><span>払い出し <span id="puOut">0</span>枚</span></div>' + MSG));
    var cv = bodyEl.querySelector('#puCv'), g = cv.getContext('2d');
    crisp(cv,g);
    var W = 360, H = 340, R = 15;
    var coins = [], raf = 0, last = 0, debt = 0, elapsed = 0, active = false, outCount = 0, dropX = W / 2, alive = true;
    // 初期の山（無料の景品コイン）
    for (var i = 0; i < 42; i++) {
      coins.push({ x: 60 + (i % 7) * 40 + (Math.random() * 10 - 5), y: 150 + Math.floor(i / 7) * 30, vx: 0, vy: 0, gold: i % 11 === 0 });
    }
    function plateY(now) { return 108 + Math.sin(now / 900) * 26; } // 押し板の前端
    function sync() {
      bodyEl.querySelector('#puBal').textContent = balance().toLocaleString();
      bodyEl.querySelector('#puOut').textContent = outCount;
    }
    sync(); msg('台をタップしてコイン投入！');
    function step(ts) {
      if (!alive) return;
      raf = requestAnimationFrame(step);
      debt += Math.min(0.1,(ts-(last || ts))/1000); last = ts;
      while(debt >= 1/60){
        debt -= 1/60; elapsed += 1000/60;
        if(active)advance(1/60,plateY(elapsed));
      }
      draw(ts, plateY(elapsed));
    }
    function advance(dt,py){
      coins.forEach(function (c) {
        c.vy += 60 * dt; // 緩い重力（奥→手前）
        c.x += c.vx * dt; c.y += c.vy * dt;
        c.vx *= 0.92; c.vy *= 0.9;
        // 押し板: 板の前端より奥のコインを押し出す
        if (c.y < py + R && c.y > py - 60) { c.y = py + R; c.vy = Math.max(c.vy, 26); }
        if (c.y < 66) { c.y = 66; c.vy = Math.abs(c.vy) * 0.4; }
      });
      // 円同士の押し合い（2回反復で安定化）
      for (var it = 0; it < 2; it++) {
        for (var a = 0; a < coins.length; a++) for (var b = a + 1; b < coins.length; b++) {
          var A = coins[a], B = coins[b];
          var dx = B.x - A.x, dy = B.y - A.y;
          var d2 = dx * dx + dy * dy, min = R * 2 - 2;
          if (d2 > 0.01 && d2 < min * min) {
            var d = Math.sqrt(d2), push = (min - d) / 2;
            dx /= d; dy /= d;
            A.x -= dx * push; A.y -= dy * push;
            B.x += dx * push; B.y += dy * push;
          }
        }
      }
      // 落下判定
      coins = coins.filter(function (c) {
        if (c.y > H - 26) { // 手前の払い出し口
          outCount++;
          var pay = earnCapped('pusher', c.gold ? 250 : 50, 800 + spentToday(), 'コイン落とし');
          if (pay > 0) { sfx('match'); msg('🎉 ' + (c.gold ? '金コイン！' : 'コイン') + '払い出し +' + pay + '🪙'); }
          sync();
          return false;
        }
        if (c.x < 26 || c.x > W - 26) { // 横の溝
          if (c.y > 120) { msg('あーっ、横の溝に落ちた…'); sfx('error'); return false; }
          c.x = Math.max(26, Math.min(W - 26, c.x));
        }
        return true;
      });
      if (!coins.length) active = false;
    }
    function spentToday() {
      var s = load();
      return s.pusherSpent || 0;
    }
    function draw(now, py) {
      g.clearRect(0, 0, W, H);
      var lane = g.createLinearGradient(0,0,0,H);
      lane.addColorStop(0,'#0a2643');lane.addColorStop(.56,'#118994');lane.addColorStop(1,'#053959');
      g.fillStyle=lane;g.fillRect(0,0,W,H);
      // 横の溝
      g.fillStyle = '#0b1226'; g.fillRect(0, 120, 24, H - 120); g.fillRect(W - 24, 120, 24, H - 120);
      g.fillStyle = '#f87171'; g.font = '800 11px sans-serif'; g.textAlign = 'center';
      g.save(); g.translate(12, 240); g.rotate(-Math.PI / 2); g.fillText('没収ゾーン', 0, 0); g.restore();
      g.save(); g.translate(W - 12, 240); g.rotate(Math.PI / 2); g.fillText('没収ゾーン', 0, 0); g.restore();
      // 払い出し口
      g.fillStyle = '#f59e0b'; g.fillRect(24, H - 22, W - 48, 22);
      g.fillStyle = '#451a03'; g.font = '900 13px sans-serif';
      g.fillText('▼ 払い出し口 ▼', W / 2, H - 7);
      // 押し板
      var grad = g.createLinearGradient(0, py - 64, 0, py);
      grad.addColorStop(0, '#334155'); grad.addColorStop(1, '#94a3b8');
      g.fillStyle = grad; g.fillRect(24, py - 64, W - 48, 64);
      g.fillStyle = '#fde68a'; g.font = '900 15px sans-serif';
      for(var i=0;i<12;i++){
        g.fillStyle=i%2?'#82e5dd':'#ffdc5c';
        g.fillRect(31+25*i,py-9,21,5);
      }
      // 投入ガイド
      g.strokeStyle = 'rgba(253,230,138,.65)'; g.lineWidth = 2; g.setLineDash([5, 5]);
      g.beginPath(); g.moveTo(dropX, 8); g.lineTo(dropX, 58); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#fde68a';
      g.beginPath(); g.moveTo(dropX - 7, 58); g.lineTo(dropX + 7, 58); g.lineTo(dropX, 70); g.closePath(); g.fill();
      // コイン
      coins.slice().sort(function (a, b) { return a.y - b.y; }).forEach(function (c) {
        var cg = g.createRadialGradient(c.x - 5, c.y - 6, 3, c.x, c.y, R);
        if (c.gold) { cg.addColorStop(0, '#fef9c3'); cg.addColorStop(1, '#d97706'); }
        else { cg.addColorStop(0, '#fef3c7'); cg.addColorStop(1, '#b45309'); }
        g.fillStyle='#4e2315';g.beginPath();g.arc(c.x,c.y+3,R,0,7);g.fill();
        g.fillStyle = cg;
        g.beginPath(); g.arc(c.x, c.y, R, 0, 7); g.fill();
        g.strokeStyle = 'rgba(120,53,15,.8)'; g.lineWidth = 2; g.stroke();
        g.strokeStyle='#fff5b0';g.lineWidth=1.6;g.beginPath();g.arc(c.x,c.y,R-3,0,7);g.stroke();
        g.fillStyle = 'rgba(120,53,15,.85)'; g.font = '900 13px sans-serif';
        g.fillText(c.gold ? '★' : '●', c.x, c.y + 5);
      });
    }
    cv.addEventListener('pointermove', function (e) {
      var rect = cv.getBoundingClientRect();
      dropX = Math.max(40, Math.min(W - 40, (e.clientX - rect.left) / rect.width * W));
    });
    cv.addEventListener('pointerdown', function (e) {
      var rect = cv.getBoundingClientRect();
      dropX = Math.max(40, Math.min(W - 40, (e.clientX - rect.left) / rect.width * W));
      if (!e.isPrimary || e.button !== 0) return;
      if (!spend(50)) { msg('🪙 コインが足りない（1枚50コイン）'); sfx('error'); return; }
      window.PWPlays?.once('pusher', cv);
      var s = load(); s.pusherSpent = (s.pusherSpent || 0) + 50; save(s);
      active = true;
      coins.push({ x: dropX, y: 74, vx: 0, vy: 40, gold: Math.random() < 0.06 });
      sfx('pop'); sync();
    });
    raf = requestAnimationFrame(step);
    cleanup = function () { alive = false; cancelAnimationFrame(raf); };
  }

  /* ============================================================
     4) 抽選ルーレット（1日3回・無料）
     ============================================================ */
  function openRoulette() {
    open('🎡 抽選ルーレット');
    var SEG = [
      { label: '50', coins: 50, col: '#38bdf8' }, { label: 'はずれ', coins: 0, col: '#475569' },
      { label: '200', coins: 200, col: '#4ade80' }, { label: '100', coins: 100, col: '#f472b6' },
      { label: '1000', coins: 1000, col: '#fbbf24' }, { label: 'はずれ', coins: 0, col: '#475569' },
      { label: '300', coins: 300, col: '#a78bfa' }, { label: '500', coins: 500, col: '#fb923c' },
    ];
    var WEIGHTS = [22, 18, 16, 18, 3, 13, 7, 3];
    bodyEl.appendChild(el(
      '<div style="font-size:13px;font-weight:700;opacity:.85">1日3回まで無料で回せる大抽選会！</div>' +
      '<div style="position:relative;width:min(300px,84vw);margin:10px auto 0">' +
      '<div style="position:absolute;left:50%;top:-6px;transform:translateX(-50%);font-size:30px;z-index:2">▼</div>' +
      '<canvas id="roCv" width="300" height="300" style="width:100%;display:block"></canvas></div>' +
      '<div style="font-weight:900;font-size:15px;margin-top:6px">残り <span id="roLeft"></span> 回</div>' + MSG +
      '<button class="bigbtn" id="roSpin" style="width:100%;margin-top:6px;min-height:50px">🎡 回す！</button>'));
    var cv = bodyEl.querySelector('#roCv'), g = cv.getContext('2d');
    crisp(cv,g);
    var rot = 0, spinning = false, raf = 0;
    function left() { return Math.max(0, 3 - load().rouletteSpins); }
    function sync() {
      bodyEl.querySelector('#roLeft').textContent = left();
      bodyEl.querySelector('#roSpin').disabled = spinning || left() <= 0;
    }
    function draw() {
      var cx = 150, cy = 150, r = 142, seg = Math.PI * 2 / SEG.length;
      g.clearRect(0, 0, 300, 300);
      SEG.forEach(function (s, i) {
        var a0 = rot + i * seg, a1 = a0 + seg;
        g.fillStyle = s.col;
        g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, a0, a1); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2; g.stroke();
        g.save();
        g.translate(cx, cy); g.rotate(a0 + seg / 2);
        g.fillStyle = s.coins?'#071e39':'#fff'; g.font = '900 19px sans-serif'; g.textAlign = 'right';
        g.shadowColor = 'rgba(255,255,255,.25)'; g.shadowBlur = 2;
        g.fillText(s.label, r - 25, 7);
        g.restore();
      });
      g.strokeStyle='#ffce55';g.lineWidth=7;g.beginPath();g.arc(cx,cy,r+3,0,7);g.stroke();
      for(var k=0;k<32;k++){
        var a = rot+k*Math.PI/16;
        g.fillStyle=k%2?'#fffce6':'#ff803e';g.beginPath();g.arc(cx+145*Math.cos(a),cy+145*Math.sin(a),2.5,0,7);g.fill();
      }
      g.fillStyle = '#1e293b'; g.beginPath(); g.arc(cx, cy, 34, 0, 7); g.fill();
      g.strokeStyle = '#fde68a'; g.lineWidth = 3; g.stroke();
      g.font = '26px sans-serif'; g.textAlign = 'center'; g.fillText('🎡', cx, cy + 9);
    }
    draw(); sync();
    if (left() <= 0) msg('今日の抽選は終了！また明日来てね');
    bodyEl.querySelector('#roSpin').onclick = function () {
      if (spinning || left() <= 0) return;
      var s = load(); s.rouletteSpins++; save(s);
      window.PWPlays?.start('roulette');
      // 当選を先に決めて、そのセグメントが針（真上）に来る角度へ止める
      var total = WEIGHTS.reduce(function (a, b) { return a + b; }, 0);
      var pick = Math.random() * total, idx = 0;
      while (pick > WEIGHTS[idx]) { pick -= WEIGHTS[idx]; idx++; }
      var seg = Math.PI * 2 / SEG.length;
      var targetMod = -Math.PI / 2 - (idx * seg + seg / 2) + (Math.random() - 0.5) * seg * 0.6;
      var start = rot;
      var target = start + Math.PI * 2 * 5 + ((targetMod - start) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      var t0 = performance.now(), dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 4200, lastSeg = -1;
      spinning = true; sync(); msg('回ってる…！');
      // Settle exactly once, even if the player leaves during the spin.
      var prize = SEG[idx];
      var pay = prize.coins ? earnCapped('roulette', prize.coins, 10000, '抽選ルーレット') : 0;
      (function anim(now) {
        var t = Math.min(1, (now - t0) / dur);
        var ease = 1 - Math.pow(1 - t, 4); // quartic ease-out
        rot = start + (target - start) * ease;
        var cur = Math.floor(((rot % (Math.PI * 2)) + Math.PI * 2) / seg);
        if (cur !== lastSeg) { lastSeg = cur; if (t < 0.97) sfx('pop'); }
        draw();
        if (t < 1) { raf = requestAnimationFrame(anim); return; }
        spinning = false;
        if (prize.coins > 0) {
          msg('🎉 ' + prize.coins + 'コイン当選！ 🪙 +' + pay);
          sfx('match');
          if (window.PWPixiFx) window.PWPixiFx.confetti();
        } else {
          msg(left() ? 'はずれ… あと' + left() + '回！' : 'はずれ…また明日！');
          sfx('error');
        }
        sync();
      })(t0);
    };
    cleanup = function () { cancelAnimationFrame(raf); };
  }

  /* ============================================================
     5) NPCじゃんけん道場（タロウと3本先取）
     ============================================================ */
  function openJanken() {
    open('✊ じゃんけん道場');
    var HANDS = ['✊', '✌️', '✋'];
    var NAMES = ['グー', 'チョキ', 'パー'];
    bodyEl.appendChild(el(
      '<div style="font-size:13px;font-weight:700;opacity:.85">タロウと3本先取！勝てば300コイン（1日2勝まで報酬）<br>タロウはグーを出しがちらしい…？</div>' +
      '<div style="display:flex;justify-content:space-around;align-items:center;margin:14px 0 4px">' +
      '<div><div style="font-size:56px" id="jkMe">❔</div><div style="font-weight:900">あなた <span id="jkMeScore">0</span></div></div>' +
      '<div style="font-weight:900;font-size:20px">VS</div>' +
      '<div><div style="font-size:56px" id="jkNpc">🤖</div><div style="font-weight:900">タロウ <span id="jkNpcScore">0</span></div></div></div>' + MSG +
      '<div style="display:flex;gap:8px;margin-top:6px">' +
      HANDS.map(function (h, i) {
        return '<button class="bigbtn jkHand" data-i="' + i + '" style="flex:1;min-height:58px;font-size:30px">' + h + '</button>';
      }).join('') + '</div>'));
    var me = 0, npc = 0, busy = false, over = false, timer;
    var retry=document.createElement('button');
    retry.className='bigbtn'; retry.hidden=true; retry.textContent='もう一度勝負';
    retry.onclick=openJanken;
    bodyEl.appendChild(retry);
    cleanup=function(){ clearTimeout(timer); };
    msg('じゃーんけーん…');
    bodyEl.querySelectorAll('.jkHand').forEach(function (btn) {
      btn.onclick = function () {
        if (busy || over) return;
        busy = true;
        window.PWPlays?.once('janken', HANDS);
        var mine = +btn.dataset.i;
        // タロウの傾向: グー45% チョキ30% パー25%（読み合い要素）
        var r = Math.random();
        var theirs = r < 0.45 ? 0 : (r < 0.75 ? 1 : 2);
        bodyEl.querySelector('#jkMe').textContent = '🌀';
        bodyEl.querySelector('#jkNpc').textContent = '🌀';
        msg('ぽん！');
        sfx('pop');
        timer=setTimeout(function () {
          bodyEl.querySelector('#jkMe').textContent = HANDS[mine];
          bodyEl.querySelector('#jkNpc').textContent = HANDS[theirs];
          var diff = (mine - theirs + 3) % 3; // 0あいこ 1負け 2勝ち（グー>チョキ>パー>グー）
          if (diff === 0) { msg('あいこ！もう1回'); }
          else if (diff === 2) { me++; msg('勝ち！ ' + NAMES[mine] + ' vs ' + NAMES[theirs]); sfx('match'); }
          else { npc++; msg('負け… ' + NAMES[mine] + ' vs ' + NAMES[theirs]); sfx('error'); }
          bodyEl.querySelector('#jkMeScore').textContent = me;
          bodyEl.querySelector('#jkNpcScore').textContent = npc;
          busy = false;
          if (me >= 3 || npc >= 3) {
            over = true;
            btn.parentNode.hidden=true;btn.parentNode.style.display='none';
            retry.hidden=false;
            if (me >= 3) {
              var s = load();
              if (s.jankenWins < 2) {
                s.jankenWins++; save(s);
                var pay = earnCapped('janken', 300, 600, 'じゃんけん道場');
                msg('🏆 勝利！ 🪙 +' + pay + '');
                if (window.PWPixiFx) window.PWPixiFx.confetti();
              } else {
                msg('🏆 勝利！（今日の報酬は上限到達）');
              }
            } else {
              msg('タロウの勝ち！「また来いよ！」');
            }
          }
        }, 550);
      };
    });
  }

  /* ============================================================
     6) 隠し宝箱（日替わりでフロアのどこかに出現・1日1回）
     ============================================================ */
  function openChest() {
    open('🎁 隠し宝箱');
    var s = load();
    if (s.chestOpened) {
      bodyEl.appendChild(el('<div style="font-size:64px">📦</div>' + MSG));
      msg('今日の宝箱はもう開けたよ。また明日、どこかに現れる…');
      return;
    }
    bodyEl.appendChild(el(
      '<div style="font-size:76px" id="chBox">🎁</div>' +
      '<div style="font-size:13px;font-weight:700;opacity:.85">フロアの隅に隠れてた宝箱を見つけた！</div>' + MSG +
      '<button class="bigbtn" id="chOpen" style="width:100%;margin-top:6px;min-height:50px">開ける！</button>'));
    msg('中身は…？');
    bodyEl.querySelector('#chOpen').onclick = function () {
      this.disabled = true;
      var st = load();
      if(st.chestOpened){openChest();return}
      st.chestOpened = true; save(st);
      var coins = 500 + Math.floor(Math.random() * 1010); // 500〜1500
      var pay = earnCapped('chest', coins, 1500, '隠し宝箱');
      bodyEl.querySelector('#chBox').textContent = '💰';
      msg('🎉 コインがざくざく！ 🪙 +' + pay);
      sfx('match');
      if (window.PWPixiFx) window.PWPixiFx.confetti();
      this.textContent='開封済み';
    };
  }

  var OPENERS = {
    mogura: openMogura, shateki: openShateki, pusher: openPusher,
    roulette: openRoulette, janken: openJanken, chest: openChest,
  };
  window.PWArcadeFun = {
    open: function (id) { if (OPENERS[id]) OPENERS[id](); },
    close: close,
    isOpen: function(){return !!modal && modal.style.display === 'flex';},
    chestOpenedToday: function () { return !!load().chestOpened; },
  };
})();
