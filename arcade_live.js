/* ============================================================
   PlayWeb 仮想ゲームセンター ― ゲームページ側ライブ連携
   ------------------------------------------------------------
   ゲーセンのフロア（arcade.html）で台に座って遷移してきた時だけ
   動作する。各ゲームページはこのファイルを読み込み、必要に応じて
   window.PWLive を呼ぶだけでよい（未連携のゲームでは何も起きない）。

   役割:
   - フロアと同じクライアントIDで Worker に再接続し、台に座り直す
     （プレイヤーのアバターは「その台でプレイ中」として残る）
   - PWLive.state(payload): プレイ状態を観戦者へ中継する。
     payload に hidden キーを含めてはいけない（サーバー側でも
     stripHidden で落とすが、送る側でも入れないのが原則）。
     形式は arcade.html の観戦シートに合わせる:
       スロット: { kind:'slot', reels:[...], credit, note }
       ターン制: { kind:'turn', note, turn }
       その他:   { kind:'score', score, note }
       盤面系:   { kind:'board', game:'reversi' 等, ... }（下記スキーマ）
   - PWLive.result(score, note): スコアを台戦績（DO SQLite）に記録し、
     観戦フィードへ最終結果を流して finished を立てる（乱入キューの発火点）
   - PWLive.finish(): スコア無しで「今のゲーム終了」だけを知らせる
   - PWLive.mount({game, label, canvases, getState, fps}):
     観戦キャプチャの明示登録（任意）。canvases はセレクタ配列、
     getState は公開状態 payload を返す関数（DOM系ゲーム用）。
     登録しなくても machineId から自動判定する。

   観戦「画面共有」:
   - サーバーから {t:'spec_count', n} が届き、実プレイヤーの観戦者が
     いる間だけキャプチャする（n=0 で完全停止し、負荷ゼロに戻る）。
   - canvas 系: 表示中 canvas 群を相対位置で合成 → 長辺480px →
     JPEG(0.6) → {t:'frame', img} 送信。アクション/音ゲーは7fps、
     その他4fps。前フレームと同一なら送らない。
     WebGL canvas は preserveDrawingBuffer 未設定だと drawImage が
     真っ白になるため、全 canvas を captureStream + <video> 経由で
     取得する（2D canvas でも同じ経路で問題ない）。
   - DOM 系8本（minesweeper/reversi/shogi/majan/daihugou/hanahuda/
     uno/caring）: 1秒ポーリングで「公開情報だけ」を DOM から抽出し
     {kind:'board', game, ...} を送る。手牌など隠し情報の要素は
     一切読まない（枚数だけは公開情報として送る）。
   - ASMR は観戦OFF（キャプチャも状態送信もしない）。

   対戦マッチング経由の起動では URL に ?pw_room=<session>&pw_role=
   host|guest が付く。window.PW_ROOM_CODE / window.PW_MATCH に
   展開するので、ルームコード方式のゲームはそのまま合流できる。
   ============================================================ */
(function () {
  'use strict';
  var WORKER_URL = (typeof window !== 'undefined' && window.PW_ARCADE_WORKER_URL) ||
    'wss://playweb-arcade.hapushilu.workers.dev';

  /* マッチング起動パラメータの展開（セッションが無くても行う） */
  var params = new URLSearchParams(location.search);
  var room = params.get('pw_room');
  if (room) {
    window.PW_ROOM_CODE = room;
    window.PW_MATCH = { room: room, role: params.get('pw_role') || 'guest', machineId: params.get('pw_machine') || null, npc: params.get('pw_npc') || null };
    /* セッションUUIDから決定的に6文字ルームコードを導出する。
       ホストはこのコードで部屋を作り、ゲストはこのコードへ自動参加する
       （各ゲームの部屋コード方式にそのまま合流できる）。 */
    var CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var h1 = 2166136261, h2 = 42424242;
    for (var i = 0; i < room.length; i++) {
      h1 = Math.imul(h1 ^ room.charCodeAt(i), 16777619);
      h2 = Math.imul(h2 ^ room.charCodeAt(i), 2654435761);
    }
    var code = '';
    var seed = (h1 >>> 0) * 4294967296 + (h2 >>> 0);
    for (var j = 0; j < 6; j++) {
      seed = (seed * 1103515245 + 12345) % 9007199254740991;
      code += CODE_CHARS[Math.floor(seed / 65536) % CODE_CHARS.length];
    }
    window.PW_MATCH_CODE = code;
    window.PW_MATCH.code = code;
  }

  var stub = {
    active: false,
    state: function () {}, result: function () {}, finish: function () {},
    mount: function () {}, setSpectateAllowed: function () {},
    spectateAllowed: function () { return true; }, specCount: 0,
  };
  window.PWLive = stub;

  var sess = null;
  try { sess = JSON.parse(sessionStorage.getItem('pw_arcade_session') || 'null'); } catch (e) {}
  var sessValid = !!(sess && sess.machineId && (Date.now() - (sess.ts || 0)) <= 30 * 60 * 1000);

  /* 戻る導線は account.js のホームボタン（🕹️→arcade.html）に一本化。
     ここで別ボタンを重ねると画面を塞ぐため出さない。 */
  // A spectator joins the session read-only. Never send a floor sit or
  // publish the spectator's screen, even after a refresh.
  if (!sessValid || params.get('pw_role') === 'spectator' || params.get('pw_spectate') === '1') return;
  if (params.get('pw_machine') && params.get('pw_machine') !== sess.machineId) return;
  if ((window.PW_GAME === 'crepe_biyori' || window.PW_GAME === 'rakko') &&
      (sess.machineId !== window.PW_GAME || params.has('solo') || params.get('pw_role') === 'spectator')) return;

  function clientId() {
    try {
      var id = localStorage.getItem('pw_arcade_client_id');
      if (!id) {
        id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
          : 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
        localStorage.setItem('pw_arcade_client_id', id);
      }
      return id;
    } catch (e) { return undefined; }
  }

  var ws = null, open = false, tries = 0, lastStateAt = 0, pendingFinish = false;
  function send(obj) { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(obj)); } catch (e) {} } }

  var suspended = false, retryTimer = null;
  function connect() {
    if (suspended || ws) return;
    try { ws = new WebSocket(WORKER_URL + '?floor=' + (sess.floor || 1)); }
    catch (e) { return schedule(); }
    var current = ws;
    ws.onopen = function () {
      if (ws !== current) return;
      open = true; tries = 0;
      send({ t: 'join', id: clientId(), name: sess.name || 'ゲスト', avatar: sess.avatar || { hair: 0, body: 1, style: 0 }, x: 0, y: 0 });
      send({ t: 'sit', machineId: sess.machineId, recruiting: !!sess.recruiting,
             session: new URLSearchParams(location.search).get('pw_room') || undefined });
      if (!specAllowed) send({t:'spec_allow',machineId:sess.machineId,on:false});
      if (pendingFinish) { pendingFinish = false; api.finish(); }
    };
    ws.onclose = function () {
      if (ws !== current) return;
      ws = null; open = false; stopCapture(); setSpecCount(0); schedule();
    };
    ws.onerror = function () { try { current.close(); } catch (e) {} };
    ws.onmessage = function (ev) {
      if (ws !== current) return;
      var msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
      /* プレイ中に届いた対戦・乱入の申込は、最小限のトーストで受ける/断る。
         受諾した乱入は、このゲームの result()/finish() で発火する。 */
      if (msg.t === 'match_req') { showReqToast(msg); return; }
      if (msg.t === 'spec_count' && msg.machineId === sess.machineId) {
        setSpecCount(msg.n | 0); return;
      }
      if (msg.t === 'frame_denied' && msg.machineId === sess.machineId) {
        /* フロアの同時ストリーム枠が満杯。少し待って再試行する */
        deniedUntil = Date.now() + 5000;
        stopFrameTimer();
        setTimeout(function () { if (specN > 0 && open) startCapture(); }, 5100);
        return;
      }
      if (msg.t === 'match_go') {
        try { window.dispatchEvent(new CustomEvent('pw-match', { detail: msg })); } catch (e) {}
        /* F1修正(v244): 募集ホストはゲームページで待っている。match_goを
           CustomEvent発火だけで終わらせるとリスナーが無く対戦が始まらない
           (監査で全ゲーム不成立を確認)。pw_room付きで再読込して対戦へ移る。
           既に同じ部屋にいる場合だけ何もしない。 */
        var curRoom = new URLSearchParams(location.search).get('pw_room');
        if (msg.session && curRoom !== msg.session) {
          showToastLive('⚔️ ' + (msg.name || '相手') + ' さんが参加しました！対戦を開始します');
          try {
            var s2 = JSON.parse(sessionStorage.getItem('pw_arcade_session') || 'null') || {};
            s2.machineId = msg.machineId || sess.machineId;
            s2.recruiting = false; s2.ts = Date.now();
            sessionStorage.setItem('pw_arcade_session', JSON.stringify(s2));
          } catch (e) {}
          var u = new URL(location.href);
          u.searchParams.set('pw_room', msg.session);
          u.searchParams.set('pw_role', msg.role || 'host');
          u.searchParams.set('pw_machine', msg.machineId || sess.machineId);
          u.searchParams.delete('pw_npc');
          setTimeout(function () { location.href = u.toString(); }, 650);
        }
        return;
      }
      if (msg.t === 'match_cancelled') {
        showToastLive('対戦はキャンセルになりました');
        try { window.dispatchEvent(new CustomEvent('pw-match', { detail: msg })); } catch (e) {}
      }
    };
  }
  function schedule() {
    if (suspended || retryTimer !== null) return;
    retryTimer = setTimeout(function () {
      retryTimer = null;
      connect();
    }, Math.min(1000 * ++tries, 8000));
  }
  window.addEventListener('pagehide', function () {
    suspended = true;
    clearTimeout(retryTimer); retryTimer = null;
    var previous = ws;
    ws = null; open = false; stopCapture(); setSpecCount(0);
    try { if (previous) previous.close(); } catch (e) {}
  });
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted || !suspended) return;
    suspended = false; tries = 0; connect();
  });

  function showToastLive(text) {
    var old = document.getElementById('pwLiveToast');
    if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'pwLiveToast';
    box.style.cssText = 'position:fixed;left:50%;bottom:76px;transform:translateX(-50%);z-index:9999;background:rgba(20,22,38,.97);color:#fff;border:1px solid #ffd34d;border-radius:14px;padding:12px 16px;font-size:15px;font-weight:700;max-width:92vw;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.5)';
    box.textContent = text;
    document.body.appendChild(box);
    setTimeout(function () { if (box.parentNode) box.remove(); }, 3500);
  }

  /* 観戦チップ共通UI(F5修正): 観戦者数+ON/OFFを全ゲームに出す。
     pw_session.js のチップがある対戦中は二重表示を避けて隠す。 */
  var specAllowed = true, chipEl = null, chipBtn = null;
  function mountSpecChip() {
    if (document.getElementById('pwLiveSpecChip')) return;
    chipEl = document.createElement('div');
    chipEl.id = 'pwLiveSpecChip';
    // Keep the audience control in the navigation row. Floating controls
    // obscure play, options and rotation buttons on touchscreens.
    var style=document.createElement('style');
    style.textContent = [
      '#pwHeader:has(#pwLiveSpecChip){padding-inline:7px;gap:6px}',
      '#pwHeader #pwLiveSpecChip{position:static;flex:none;margin-left:auto;display:flex;align-items:center}',
      '#pwHeader #pwLiveSpecChip+.pw-tabs{margin-left:0}',
      '#pwHeader:has(#pwSessionChip) #pwLiveSpecChip{display:none!important}',
      '#pwHeader #pwLiveSpecChip button{display:block;position:static;width:auto;height:35px;min-width:0;max-width:none;margin:0;padding:0 10px;border:1px solid #efce70;border-radius:20px;background:#292334;color:#fff2bc;font:bold 12px/1.15 system-ui;white-space:nowrap;cursor:pointer;box-shadow:none;letter-spacing:0}',
      '#pwHeader #pwLiveSpecChip button[aria-pressed=false]{color:#ddd;border-color:#868497;background:#212437}',
      '@media(max-width:535px){#pwHeader:has(#pwLiveSpecChip) #pwTabMain{display:none}#pwHeader:has(#pwLiveSpecChip) #pwTabAccount{height:34px;width:34px;font-size:0;padding:0}#pwHeader:has(#pwLiveSpecChip) #pwTabAccount:before{content:"👤";font-size:15px}#pwHeader:has(#pwLiveSpecChip) .pw-gtitle{font-size:13px}}',
      '@media(max-width:360px){#pwHeader #pwLiveSpecChip button{padding-inline:6px;font-size:11px}}'
    ].join('');
    document.head.appendChild(style);
    chipBtn = document.createElement('button');
    chipBtn.type = 'button';
    chipBtn.onclick = function () { api.setSpectateAllowed(!specAllowed); };
    chipEl.appendChild(chipBtn);
    var header=document.getElementById('pwHeader');
    if(document.body.classList.contains('arcade-mode') && document.getElementById('machTools')){
      document.getElementById('machTools').appendChild(chipEl);
    }else if(header)header.insertBefore(chipEl, header.querySelector('.pw-tabs'));
    else {
      // Some hosts install the header after this script has run.
      var observer=new MutationObserver(function(){
        var anchor=document.getElementById('pwHeader');
        if(!anchor)return;
        observer.disconnect();
        anchor.insertBefore(chipEl,anchor.querySelector('.pw-tabs'));
      });
      observer.observe(document.body,{childList:true});
    }
    refreshSpecChip();
  }
  function refreshSpecChip() {
    if (!chipBtn) return;
    chipBtn.textContent = '👀 ' + specN + '人 ' + (specAllowed ? '観戦OK' : '観戦OFF');
    chipBtn.setAttribute('aria-pressed', String(specAllowed));
    chipBtn.setAttribute('aria-label', '観戦者' + specN + '人。観戦を' + (specAllowed ? 'オフ' : 'オン') + 'にする');
  }

  function showReqToast(msg) {
    var old = document.getElementById('pwLiveReq');
    if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'pwLiveReq';
    box.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9999;background:rgba(20,22,38,.97);color:#fff;border:1px solid #ffd34d;border-radius:14px;padding:12px 14px;font-size:14px;max-width:92vw;box-shadow:0 10px 30px rgba(0,0,0,.5)';
    var text = document.createElement('div');
    text.textContent = '⚔️ ' + (msg.name || '誰か') + ' さんから' + (msg.queue ? '乱入（次のゲームから）' : '対戦') + 'の申し込み！';
    var row = document.createElement('div');
    row.style.cssText = 'margin-top:9px;display:flex;gap:8px';
    var ok = document.createElement('button');
    ok.textContent = '受ける';
    ok.style.cssText = 'flex:1;min-height:40px;border-radius:10px;border:0;background:#ffd34d;color:#222;font-weight:700';
    var ng = document.createElement('button');
    ng.textContent = '断る';
    ng.style.cssText = 'min-height:40px;padding:0 16px;border-radius:10px;border:1px solid #888;background:transparent;color:#fff';
    ok.onclick = function () { send({ t: 'match_res', to: msg.from, accept: true }); box.remove(); };
    ng.onclick = function () { send({ t: 'match_res', to: msg.from, accept: false }); box.remove(); };
    row.appendChild(ok); row.appendChild(ng);
    box.appendChild(text); box.appendChild(row);
    document.body.appendChild(box);
    setTimeout(function () { if (box.parentNode) box.remove(); }, 30000);
  }

  /* ============================================================
     観戦キャプチャ基盤
     ============================================================ */
  var FAST_FPS = { taiko: 1, starrhythm: 1, survivors: 1, jump: 1, knockback: 1, mofusen: 1 };
  /* machineId -> canvas セレクタ群（優先順のグループ。最初に表示中が
     見つかったグループだけを合成する。空グループは「最大の表示中
     canvas を自動選択」を意味する） */
  var CANVAS_TABLE = {
    tetris:     [['#tt3dCanvas','#tt3dFx'], ['.tt-pixi'], ['#board', '#hold', '#next', '#oppBoard']],
    suica:      [['#threeCanvas'], ['#pixiCanvas', '#nextPixiCanvas'], ['#game', '#nextCanvas']],
    blockblast: [['#pw3dCv'], ['#cv', '#oppCv']],
    rpg:        [['[id^="mr3d-"] canvas'], []],
    taiko:      [['#cv3d','#cv'], ['#cv']],
    starrhythm: [['#cv3d','#cv'], ['#cv']],
    bandstudio: [['#bs3dCv'], ['#stagePixiCv', '#scorePixiCv'], ['#stageCv', '#scoreCv']],
    survivors:  [['#sv3dCanvas','#sv3dOverlay'], ['#pixiCanvas'], ['#game']],
    blockzushi: [['#threeCanvas'], ['#pixiCanvas'], ['#gameCanvas']],
    jump:       [['#threeCanvas'], ['#pixiCanvas'], ['#gameCanvas']],
    snake:      [['#threeCanvas'], ['#pixiCanvas'], ['#cv']],
    mofusen:    [['#threeCanvas'], ['#pixiCanvas'], ['#cv']],
    knockback:  [['#glCanvas', '#cv']],
    slot:       [[]],
    breakout:   [[]],
  };
  var BOARD_GAMES = { minesweeper: 1, reversi: 1, shogi: 1, majan: 1, daihugou: 1, hanahuda: 1, uno: 1, caring: 1 };
  /* v246: GameSessionDO移行済み。セッション対戦中は状態投影が観戦の正で、
     Canvasフレーム中継はフォールバックへ降格(ソロ観戦時のみ使う)。 */
  var SESSION_GAMES = { crepe_biyori: 1, rakko: 1, reversi: 1, tetris: 1, shogi: 1, majan: 1, uno: 1, daihugou: 1, hanahuda: 1,
    suica: 1, blockblast: 1, minesweeper: 1, breakout: 1, jump: 1, snake: 1, mofusen: 1,
    knockback: 1, survivors: 1, rpg: 1, caring: 1, bandstudio: 1,
    taiko: 1, starrhythm: 1 }; /* v247: 音ゲーも譜面再現観戦が正 */
  function inSession() {
    try { return !!new URLSearchParams(location.search).get('pw_room'); } catch (e) { return false; }
  }

  var mountOpts = null;      // PWLive.mount() の登録内容
  var specN = 0;             // 実プレイヤー観戦者数
  var deniedUntil = 0;       // frame_denied 後の再試行待ち
  var frameTimer = null, boardTimer = null;
  var lastFrameHash = '', lastBoardJson = '';
  var videoMap = new Map();  // canvas -> {video, stream, track}
  var offCanvas = null;

  function gameId() { return (mountOpts && mountOpts.game) || sess.machineId; }
  function isBoardGame() {
    if (mountOpts && typeof mountOpts.getState === 'function') return true;
    return !!BOARD_GAMES[gameId()];
  }
  function isFrameGame() {
    if (gameId() === 'asmr') return false;          // ASMR は観戦OFF
    if (mountOpts && mountOpts.canvases) return true;
    return !!CANVAS_TABLE[gameId()];
  }

  function setSpecCount(n) {
    var was = specN;
    specN = n;
    api.specCount = n;
    refreshSpecChip();
    if (n > 0 && specAllowed && !(SESSION_GAMES[gameId()] && inSession())) {
      startCapture();
      /* 途中参加者へ強制1枚/1状態(F2暫定): 静止画面でも真っ黒にしない */
      if (n > was) { lastFrameHash = ''; lastBoardJson = ''; captureFrame(); pollBoard(); }
    } else stopCapture();
  }

  function startCapture() {
    if (!specAllowed || gameId() === 'asmr') return;
    if (SESSION_GAMES[gameId()] && inSession()) return; /* 状態投影観戦が正 */
    if (isFrameGame() && !frameTimer) {
      lastFrameHash = '';
      var fps = (mountOpts && mountOpts.fps) || (FAST_FPS[gameId()] ? 7 : 4);
      frameTimer = setInterval(captureFrame, Math.round(1000 / fps));
      captureFrame();
    }
    if (isBoardGame() && !boardTimer) {
      lastBoardJson = '';
      boardTimer = setInterval(pollBoard, 1000);
      pollBoard();
    }
  }
  function stopFrameTimer() {
    if (frameTimer) { clearInterval(frameTimer); frameTimer = null; }
  }
  function stopCapture() {
    stopFrameTimer();
    if (boardTimer) { clearInterval(boardTimer); boardTimer = null; }
    videoMap.forEach(function (entry) {
      try { if (entry.track) entry.track.stop(); } catch (e) {}
      try { entry.video.pause(); entry.video.srcObject = null; } catch (e) {}
    });
    videoMap.clear();
    lastFrameHash = ''; lastBoardJson = '';
  }

  /* 表示中の canvas 群を集める */
  function visibleCanvases() {
    function visible(c){
      const style=getComputedStyle(c);
      return style.visibility!=='hidden' && style.display!=='none' && style.opacity!=='0';
    }
    var groups;
    if (mountOpts && mountOpts.canvases) groups = [mountOpts.canvases];
    else groups = CANVAS_TABLE[gameId()] || [[]];
    for (var gi = 0; gi < groups.length; gi++) {
      var sels = groups[gi], found = [];
      if (!sels.length) {
        /* 自動選択: 表示中で最大面積の canvas 1枚 */
        var best = null, bestArea = 0;
        document.querySelectorAll('canvas').forEach(function (c) {
          var r = c.getBoundingClientRect();
          var area = r.width * r.height;
          if (visible(c) && r.width >= 80 && r.height >= 80 && area > bestArea) { best = c; bestArea = area; }
        });
        if (best) found = [best];
      } else {
        var seen = new Set();
        sels.forEach(function (sel) {
          document.querySelectorAll(sel).forEach(function (c) {
            if (c.tagName !== 'CANVAS' || seen.has(c) || !visible(c)) return;
            var r = c.getBoundingClientRect();
            if (r.width >= 24 && r.height >= 24) { seen.add(c); found.push(c); }
          });
        });
      }
      if (found.length) return found;
    }
    return [];
  }

  /* canvas -> 描画可能な video（captureStream 経由）。
     WebGL の preserveDrawingBuffer 未設定でも現在の絵が取れる。 */
  function videoFor(canvas) {
    var entry = videoMap.get(canvas);
    if (entry) return entry;
    if (typeof canvas.captureStream !== 'function') return null;
    var stream;
    try { stream = canvas.captureStream(0); }
    catch (e) { try { stream = canvas.captureStream(); } catch (e2) { return null; } }
    var track = stream.getVideoTracks()[0] || null;
    var video = document.createElement('video');
    video.muted = true; video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.srcObject = stream;
    var p = video.play();
    if (p && p.catch) p.catch(function () {});
    entry = { video: video, stream: stream, track: track };
    videoMap.set(canvas, entry);
    return entry;
  }

  function hashStr(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i += 997) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return s.length + ':' + h;
  }

  // Copy the public game plane before WebGL discards the colour buffer.
  // No GPU readback on the normal path without an audience. A retained
  // taiko stage only draws once, so it needs its own small poster.
  var liveLayers=new WeakMap(),sessionView=inSession();
  function keepLayer(c,once){
    if ((!specN&&!once)||!specAllowed||sessionView||!isFrameGame()||!c.width||!c.height)return;
    var item=liveLayers.get(c),now=performance.now();
    if(item&&!once&&now-item.at<(FAST_FPS[gameId()]?110:205))return;
    const scale=Math.min(1,480/Math.max(c.width,c.height));
    if(!item)item={surface:document.createElement('canvas')};
    var dst=item.surface;
    dst.width=Math.round(c.width*scale);dst.height=Math.round(c.height*scale);
    try{
      dst.getContext('2d').drawImage(c,0,0,dst.width,dst.height);
      item.at=now;item.once=once;liveLayers.set(c,item);
    }catch(_){}
  }
  var captureQueued = false;
  function captureFrame() {
    /* F2暫定修正: WebGL(Pixi)はpreserveDrawingBuffer無効だと合成後に
       描画バッファが消え、captureStream経由が真っ暗になる(監査実測)。
       ゲームのrAF描画直後(同一フレーム内)に直接drawImageすれば掴める。 */
    if (captureQueued) return;
    captureQueued = true;
    requestAnimationFrame(function () {
      captureQueued = false;
      captureFrameNow();
    });
  }
  function captureFrameNow() {
    if (!open || specN <= 0 || !specAllowed) return;
    if (Date.now() < deniedUntil) return;
    var canvases = visibleCanvases();
    if (!canvases.length) return;
    /* 消えた canvas の stream を片付ける */
    videoMap.forEach(function (entry, c) {
      if (canvases.indexOf(c) < 0 || !c.isConnected) {
        try { if (entry.track) entry.track.stop(); } catch (e) {}
        try { entry.video.pause(); entry.video.srcObject = null; } catch (e) {}
        videoMap.delete(c);
      }
    });
    var rects = canvases.map(function (c) { return c.getBoundingClientRect(); });
    var minX = Math.min.apply(null, rects.map(function (r) { return r.left; }));
    var minY = Math.min.apply(null, rects.map(function (r) { return r.top; }));
    var maxX = Math.max.apply(null, rects.map(function (r) { return r.right; }));
    var maxY = Math.max.apply(null, rects.map(function (r) { return r.bottom; }));
    var bw = maxX - minX, bh = maxY - minY;
    if (bw < 24 || bh < 24) return;
    var scale = Math.min(1, 480 / Math.max(bw, bh));
    if (!offCanvas) offCanvas = document.createElement('canvas');
    offCanvas.width = Math.max(2, Math.round(bw * scale));
    offCanvas.height = Math.max(2, Math.round(bh * scale));
    var ctx = offCanvas.getContext('2d');
    ctx.fillStyle = '#10101c';
    ctx.fillRect(0, 0, offCanvas.width, offCanvas.height);
    var drew = 0;
    canvases.forEach(function (c, i) {
      var r = rects[i];
      /* まず直接drawImage(rAF直後ならWebGLでも掴める)。失敗時のみ
         captureStream+video経路へフォールバックする。 */
      try {
        var layer=liveLayers.get(c);
        var source=layer&&(layer.once||performance.now()-layer.at<1800)?layer.surface:c;
        ctx.drawImage(source, (r.left - minX) * scale, (r.top - minY) * scale, r.width * scale, r.height * scale);
        drew++;
        return;
      } catch (e) {}
      var entry = videoFor(c);
      if (!entry) return;
      try { if (entry.track && entry.track.requestFrame) entry.track.requestFrame(); } catch (e) {}
      var v = entry.video;
      if (v.readyState < 2 || !v.videoWidth) return;
      try {
        ctx.drawImage(v, (r.left - minX) * scale, (r.top - minY) * scale, r.width * scale, r.height * scale);
        drew++;
      } catch (e) {}
    });
    if (!drew) return;
    var img = offCanvas.toDataURL('image/jpeg', 0.6);
    if (img.length > 115 * 1024) img = offCanvas.toDataURL('image/jpeg', 0.42);
    if (img.length > 120 * 1024) return;      // サーバー上限を超えるものは送らない
    var h = hashStr(img);
    if (h === lastFrameHash) return;          // 変化なし
    lastFrameHash = h;
    send({ t: 'frame', machineId: sess.machineId, img: img });
  }

  /* ============================================================
     DOM系ゲームの公開状態抽出
     スキーマ（PWSpecView.showBoard と一致）:
     共通: { kind:'board', game, note? }
     reversi:     { cells:64文字 'B'|'W'|'.'（最後手は小文字 b/w）, black, white, status }
     minesweeper: { w, h, cells:文字列（'#'未開 'F'旗 '0'-'8'数字 'X'地雷）, mines, time, msg }
     shogi:       { cells:81要素（null | {o:'player'|'npc', k:漢字, p:成}）,
                    captured:{player:[{k,n}], npc:[{k,n}]}, labels:{player,npc}, last:[r,c]|null }
     majan:       { discards:{s:[牌コード],n:[],e:[],w:[]}, melds:{s:[牌コード],...},
                    dora:[牌コード], players:{s:{name,score,wind,turn,riichi},...},
                    handCounts:{s,n,e,w}, round, wall }
                    牌コード: '3m'|'5p'|'7s'|'1z'（z:1東2南3西4北5白6發7中）+ 赤は 'r' 接尾
     daihugou:    { field:['♠3','JOKER',...], last, status, round,
                    players:[{name,count,turn,finished}] }
     hanahuda:    { field:[札id], fieldNames:[名前], caps:{player:[光,種,短,カス],cpu:[...]},
                    scores:{player,cpu}, totals:{player,cpu}, deck, cpuHand }
     uno:         { top:{color,value}|null, activeColor, draw, dir,
                    players:[{name,count,turn}] }
     caring:      { name, stage, age, weight, hunger:0-100, happy:0-100, status }
     ============================================================ */
  function txt(sel) {
    var el = document.querySelector(sel);
    return el ? (el.textContent || '').trim() : '';
  }
  function num(sel) {
    var n = parseInt(txt(sel).replace(/[^0-9-]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  }

  var EXTRACTORS = {
    reversi: function () {
      var cells = document.querySelectorAll('#board .cell');
      if (cells.length !== 64) return null;
      var s = '';
      cells.forEach(function (cell) {
        var disc = cell.querySelector('.disc');
        if (!disc || !disc.classList.contains('show')) { s += '.'; return; }
        var w = disc.classList.contains('white');
        var last = cell.classList.contains('last');
        s += w ? (last ? 'w' : 'W') : (last ? 'b' : 'B');
      });
      return { kind: 'board', game: 'reversi', cells: s,
               black: num('#blackCount'), white: num('#whiteCount'), status: txt('#statusMsg') };
    },

    minesweeper: function () {
      var cells = document.querySelectorAll('#board .cell');
      if (!cells.length) return null;
      var board = document.getElementById('board');
      var cols = 0;
      try { cols = getComputedStyle(board).gridTemplateColumns.split(' ').filter(Boolean).length; } catch (e) {}
      if (!cols || cells.length % cols) cols = Math.round(Math.sqrt(cells.length));
      var s = '';
      cells.forEach(function (c) {
        var t = (c.textContent || '').trim();
        if (c.classList.contains('boom') || c.classList.contains('mine')) s += 'X';
        else if (c.classList.contains('flag') || t === '🚩') s += 'F';
        else if (c.classList.contains('open')) s += /^[1-8]$/.test(t) ? t : '0';
        else s += '#';
      });
      return { kind: 'board', game: 'minesweeper', w: cols, h: cells.length / cols, cells: s,
               mines: txt('#mineCount'), time: txt('#timer'), msg: txt('#msg') };
    },

    shogi: function () {
      var cellEls = document.querySelectorAll('#shogi-board .cell');
      if (cellEls.length !== 81) return null;
      var cells = new Array(81).fill(null), last = null;
      cellEls.forEach(function (cell) {
        var r = +cell.dataset.r, c = +cell.dataset.c;
        if (isNaN(r) || isNaN(c)) return;
        if (cell.classList.contains('last-to')) last = [r, c];
        var pw = cell.querySelector('.piece-wrap');
        if (!pw) return;
        var k = pw.querySelector('.piece-kanji');
        cells[r * 9 + c] = {
          o: pw.classList.contains('npc') ? 'npc' : 'player',
          k: k ? k.textContent.trim() : '?',
          p: !!(k && k.classList.contains('promoted')),
        };
      });
      function caps(sel) {
        var out = [];
        document.querySelectorAll(sel + ' .hand-piece').forEach(function (hp) {
          var k = hp.querySelector('.hk'), n = hp.querySelector('.hand-count');
          out.push({ k: k ? k.textContent.trim() : '?', n: n ? (parseInt(n.textContent, 10) || 1) : 1 });
        });
        return out;
      }
      return { kind: 'board', game: 'shogi', cells: cells, last: last,
               captured: { player: caps('#player-hand-mini'), npc: caps('#npc-hand-mini') },
               labels: { player: txt('#label-player-text'), npc: txt('#label-npc-text') } };
    },

    majan: function () {
      if (!document.getElementById('disc-s')) return null;
      var KANJI_NUM = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
      var HONOR = { '東': 1, '南': 2, '西': 3, '北': 4, '白': 5, '發': 6, '発': 6, '中': 7 };
      function tileCode(el) {
        /* data-tile があればそれが正（副露・ドラ表示）。捨て牌は suit クラスと
           SVG の文字/ピップ数から復元する */
        var dt = el.getAttribute('data-tile');
        if (dt) return dt + (el.classList.contains('aka') ? 'r' : '');
        var suit = el.classList.contains('t-m') ? 'm' : el.classList.contains('t-p') ? 'p'
                 : el.classList.contains('t-s') ? 's' : 'z';
        var text = (el.textContent || '').trim();
        var n = 0;
        if (suit === 'm') n = KANJI_NUM[text.charAt(0)] || 0;
        else if (suit === 'z') n = HONOR[text.charAt(0)] || 0;
        else if (el.querySelector('ellipse')) n = 1;                    // 一索（鳥）
        else {
          var groups = el.querySelectorAll('svg > g').length;
          n = groups > 0 ? groups : 1;                                  // 一筒はピップ群なし
        }
        return (n || '?') + suit + (el.classList.contains('aka') ? 'r' : '');
      }
      var discards = {}, melds = {}, players = {}, handCounts = {};
      ['s', 'n', 'e', 'w'].forEach(function (pos) {
        discards[pos] = [];
        document.querySelectorAll('#disc-' + pos + ' .dtile').forEach(function (el) {
          discards[pos].push(tileCode(el));
        });
        melds[pos] = [];
        document.querySelectorAll('#melds-' + pos + ' .mtile, #melds-' + pos + ' .tile-back').forEach(function (el) {
          melds[pos].push(el.classList.contains('tile-back') ? 'back' : tileCode(el));
        });
        var panel = document.querySelector('#panel-' + pos + ' .ppanel');
        players[pos] = panel ? {
          name: (panel.querySelector('.nm') || {}).textContent || '',
          score: (panel.querySelector('.sc') || {}).textContent || '',
          wind: (panel.querySelector('.wb') || {}).textContent || '',
          turn: panel.classList.contains('turn'),
          riichi: !!panel.querySelector('.rb'),
        } : null;
        /* 手牌は枚数だけ（中身の要素は読まない） */
        var handEl = document.getElementById(pos === 's' ? 'hand-south' : 'hand-' + pos);
        handCounts[pos] = handEl ? handEl.children.length : 0;
      });
      var dora = [];
      document.querySelectorAll('#dora-display [data-tile]').forEach(function (el) { dora.push(tileCode(el)); });
      return { kind: 'board', game: 'majan', discards: discards, melds: melds, dora: dora,
               players: players, handCounts: handCounts,
               round: txt('#round-label'), wall: txt('#wall-count') };
    },

    daihugou: function () {
      var table = document.getElementById('table-cards');
      if (!table) return null;
      var field = [];
      table.querySelectorAll('.pcard').forEach(function (c) {
        if (c.querySelector('.jtxt')) { field.push('JOKER'); return; }
        var r = c.querySelector('.corner.tl .r'), s = c.querySelector('.corner.tl .s');
        field.push(((s && s.textContent) || '') + ((r && r.textContent) || ''));
      });
      var players = [{ name: 'あなた', count: num('#my-left'), turn: false, finished: false }];
      document.querySelectorAll('#cpu-row .cpu').forEach(function (cpu) {
        players.push({
          name: ((cpu.querySelector('.nm') || {}).textContent || 'CPU').trim(),
          count: parseInt(((cpu.querySelector('.cnt') || {}).textContent || '').replace(/[^0-9]/g, ''), 10) || 0,
          turn: cpu.classList.contains('turn'),
          finished: cpu.classList.contains('dim'),
        });
      });
      return { kind: 'board', game: 'daihugou', field: field, players: players,
               last: txt('#last-player'), status: txt('#status-bar'), round: txt('#round-label') };
    },

    hanahuda: function () {
      var fieldEl = document.getElementById('field-cards');
      if (!fieldEl) return null;
      var NAMES = ['松に鶴','松に赤短','松のカス','松のカス','梅に鶯','梅に赤短','梅のカス','梅のカス','桜に幕','桜に赤短','桜のカス','桜のカス','藤に不如帰','藤に短冊','藤のカス','藤のカス','菖蒲に八橋','菖蒲に短冊','菖蒲のカス','菖蒲のカス','牡丹に蝶','牡丹に青短','牡丹のカス','牡丹のカス','萩に猪','萩に短冊','萩のカス','萩のカス','芒に月','芒に雁','芒のカス','芒のカス','菊に盃','菊に青短','菊のカス','菊のカス','紅葉に鹿','紅葉に青短','紅葉のカス','紅葉のカス','柳に小野道風','柳に燕','柳に短冊','柳のカス','桐に鳳凰','桐のカス','桐のカス','桐のカス'];
      var field = [], fieldNames = [];
      fieldEl.querySelectorAll('.hana-card[data-id]').forEach(function (c) {
        var id = parseInt(c.getAttribute('data-id'), 10);
        if (isNaN(id)) return;
        field.push(id);
        fieldNames.push(NAMES[id] || ('札' + id));
      });
      function caps(sel) {
        var out = [];
        document.querySelectorAll(sel + ' .cap-group .n').forEach(function (n) {
          out.push(parseInt(n.textContent, 10) || 0);
        });
        return out;
      }
      return { kind: 'board', game: 'hanahuda', field: field, fieldNames: fieldNames,
               caps: { player: caps('#player-caps'), cpu: caps('#cpu-caps') },
               scores: { player: txt('#score-player'), cpu: txt('#score-cpu') },
               totals: { player: txt('#total-player'), cpu: txt('#total-cpu') },
               deck: txt('#deck-label'), cpuHand: txt('#cpu-hand-count') };
    },

    uno: function () {
      var wrap = document.getElementById('discard-wrap');
      if (!wrap) return null;
      var top = null;
      var card = wrap.querySelector('.uno-card');
      if (card) {
        var color = 'wild';
        ['red', 'blue', 'green', 'yellow'].forEach(function (c) {
          if (card.classList.contains('card-' + c)) color = c;
        });
        var val = card.querySelector('.card-value');
        top = { color: color, value: val ? val.textContent.trim() : (color === 'wild' ? 'WILD' : '?') };
      }
      var activeColor = '';
      ['red', 'blue', 'green', 'yellow'].forEach(function (c) {
        if (wrap.classList.contains('discard-glow-' + c)) activeColor = c;
      });
      var players = [{ name: 'あなた', count: num('#p-count'), turn: false }];
      document.querySelectorAll('#npc-area .npc-slot').forEach(function (slot) {
        players.push({
          name: ((slot.querySelector('.npc-name') || {}).textContent || 'CPU').trim(),
          count: parseInt(((slot.querySelector('.npc-card-count-txt') || {}).textContent || '').replace(/[^0-9]/g, ''), 10) || 0,
          turn: slot.classList.contains('active-turn'),
        });
      });
      return { kind: 'board', game: 'uno', top: top, activeColor: activeColor,
               draw: txt('#draw-count'), dir: txt('#dir-badge'), players: players };
    },

    caring: function () {
      if (!document.getElementById('mon-name-disp')) return null;
      function gauge(sel) {
        var bar = document.querySelector(sel + ' i');
        var w = bar ? parseFloat(bar.style.width) : NaN;
        return isNaN(w) ? null : Math.round(w);
      }
      return { kind: 'board', game: 'caring',
               name: txt('#mon-name-disp'), stage: txt('#stage-disp'),
               age: txt('#age-display'), weight: txt('#weight-display'),
               hunger: gauge('#hunger-bar'), happy: gauge('#happy-bar'),
               status: txt('#status-text') };
    },
  };

  function pollBoard() {
    if (!open || specN <= 0 || gameId() === 'asmr') return;
    var payload = null;
    try {
      if (mountOpts && typeof mountOpts.getState === 'function') payload = mountOpts.getState();
      else if (EXTRACTORS[gameId()]) payload = EXTRACTORS[gameId()]();
    } catch (e) { payload = null; }
    if (!payload || typeof payload !== 'object') return;
    if (!payload.kind) payload.kind = 'board';
    if (!payload.game) payload.game = gameId();
    var json;
    try { json = JSON.stringify(payload); } catch (e) { return; }
    if (json === lastBoardJson) return;         // 変化時のみ
    lastBoardJson = json;
    api.state(payload);
  }

  var api = {
    active: true,
    machineId: sess.machineId,
    specCount: 0,
    state: function (payload) {
      var now = Date.now();
      if (now - lastStateAt < 150) return;   // 中継スロットル
      lastStateAt = now;
      send({ t: 'game_state', machineId: sess.machineId, payload: payload || {} });
    },
    result: function (score, note) {
      send({ t: 'record_score', machineId: sess.machineId, name: sess.name || 'ゲスト', score: Math.max(0, Math.trunc(score || 0)) });
      send({ t: 'game_state', machineId: sess.machineId, payload: { kind: 'score', score: score || 0, note: note || 'ゲーム終了', finished: true } });
    },
    finish: function () {
      if (!open) { pendingFinish = true; return; }
      send({ t: 'game_state', machineId: sess.machineId, payload: { kind: 'score', score: 0, note: 'ゲーム終了', finished: true } });
    },
    /* 観戦キャプチャの明示登録。ゲームページ側が canvas セレクタや
       公開状態の取得関数を渡せる（未登録でも machineId で自動判定）。 */
    keepLayer: keepLayer,
    mount: function (opts) {
      mountOpts = opts || {};
      if (specN > 0) { stopCapture(); startCapture(); }
    },
    /* 観戦ON/OFF共通配線(F5)。DOのspec_allowへ送り、キャプチャも止める */
    setSpectateAllowed: function (on) {
      specAllowed = !!on;
      send({ t: 'spec_allow', machineId: sess.machineId, on: !!on });
      if (!on) stopCapture();
      else if (specN > 0) { lastFrameHash = ''; lastBoardJson = ''; startCapture(); }
      refreshSpecChip();
    },
    spectateAllowed: function () { return specAllowed; },
  };
  window.PWLive = api;
  /* 全ゲーム終了通知の共通配線(F3): ゲーム側が pw:game-finished を
     発火するか PWLive.finish/result を呼べば乱入キューが発火する。
     pw_session.js 経由の終了もここへ集約される。 */
  window.addEventListener('pw:game-finished', function (ev) {
    var d = (ev && ev.detail) || {};
    if (typeof d.score === 'number') api.result(d.score, d.note);
    else api.finish();
  });
  if (document.body) mountSpecChip();
  else document.addEventListener('DOMContentLoaded', mountSpecChip);
  connect();
})();
