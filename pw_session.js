/* ============================================================
   PlayWeb 共通セッションSDK (pw_session.js / v244)
   GameSessionDO (1対戦=1インスタンス) への接続を全ゲーム共通化する。
   募集→参加→開始バリア→同期→観戦→再戦→切断再接続 をここで担い、
   ゲーム側はアダプタ(入力送信/状態描画)だけ書く。使い方は
   ~/workspace/.qa/multi_sdk_guide.md 参照。

   var s = PWSession.join({ game:'tetris', machineId:'tetris',
     onStart:function(ev){}, onAction:function(ev){},
     onSnapshot:function(ev){}, onEvent:function(ev){},
     onState:function(ev){}, onPresence:function(ev){},
     onFinished:function(ev){}, onStatus:function(text){} });
   s.ready(); s.action({i:12}); s.snapshot({cells:[...],score:0});
   s.event('garbage',{n:2}); s.finish({score:0}); s.rematch();
   s.setSpectateAllowed(false);
   URLに pw_room が無ければ null を返す(ソロ/CPUは従来通り)。
   pw_role=spectator なら観戦購読になる。
   ============================================================ */
(function () {
  'use strict';
  var WORKER_URL = (typeof window !== 'undefined' && window.PW_ARCADE_WORKER_URL) ||
    'wss://playweb-arcade.hapushilu.workers.dev';

  function clientId() {
    try {
      var id = localStorage.getItem('pw_arcade_client_id');
      if (!id) {
        id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
          : 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
        localStorage.setItem('pw_arcade_client_id', id);
      }
      return id;
    } catch (e) { return 'c-anon'; }
  }
  function myName() {
    try {
      var sess = JSON.parse(sessionStorage.getItem('pw_arcade_session') || 'null');
      if (sess && sess.name) return sess.name;
    } catch (e) {}
    try {
      if (window.PWAccount && PWAccount.user) {
        var u = PWAccount.user();
        if (u && (u.username || u.name)) return u.username || u.name;
      }
    } catch (e) {}
    return 'ゲスト';
  }
  function getToken() {
    try {
      if (window.PWAccount && PWAccount.getIdToken) return PWAccount.getIdToken();
    } catch (e) {}
    return Promise.resolve(null);
  }

  /* 状態チップ: 接続状態・席・観戦者数・観戦ON/OFF・再戦を画面に見せる。
     導線が画面に見えない=未完成、という本人指摘への共通対策。 */
  function mountChip(api, opts) {
    if (opts.chip === false) return null;
    var old = document.getElementById('pwSessionChip');
    if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'pwSessionChip';
    box.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 54px);transform:translateX(-50%);z-index:9998;display:flex;gap:8px;align-items:center;background:rgba(16,18,34,.92);color:#fff;border:1px solid rgba(255,211,77,.7);border-radius:999px;padding:7px 12px;font-size:13px;font-weight:700;max-width:94vw;box-shadow:0 8px 24px rgba(0,0,0,.4)';
    var label = document.createElement('span');
    label.id = 'pwSessionStatus';
    label.textContent = '接続中…';
    var spec = document.createElement('button');
    spec.type = 'button';
    spec.id = 'pwSessionSpecBtn';
    spec.style.cssText = 'min-height:36px;border-radius:999px;border:1px solid #888;background:transparent;color:#fff;padding:0 12px;font-weight:700;cursor:pointer';
    spec.textContent = '👀 0人 観戦OK';
    spec.onclick = function () { api.setSpectateAllowed(!api.specAllowed); };
    var rematch = document.createElement('button');
    rematch.type = 'button';
    rematch.id = 'pwSessionRematchBtn';
    rematch.style.cssText = 'display:none;min-height:36px;border-radius:999px;border:0;background:#ffd34d;color:#222;padding:0 14px;font-weight:800;cursor:pointer';
    rematch.textContent = '↻ 再戦';
    rematch.onclick = function () { api.rematch(); rematch.textContent = '申込済'; };
    box.appendChild(label); box.appendChild(spec); box.appendChild(rematch);
    // Reuse the header row so the HUD never covers the board or music chart.
    function dock() {
      var header = document.getElementById('pwHeader');
      if (!header || !box.isConnected) return;
      header.insertBefore(box, header.querySelector('.pw-tabs'));
      var css = document.createElement('style');
      css.textContent = [
        '#pwHeader:has(#pwSessionChip){gap:5px;padding-inline:5px}',
        '#pwHeader:has(#pwSessionChip) .pw-gtitle{display:none}',
        '#pwHeader #pwSessionChip{position:static!important;transform:none!important;flex:1;min-width:0;padding:0!important;gap:4px!important;background:none!important;box-shadow:none!important;border:none!important}',
        '#pwSessionStatus{min-width:0;flex:1;line-height:1.24;font-size:12px;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
        '#pwHeader #pwSessionChip button{flex:none;min-width:0;width:auto;white-space:nowrap;padding:0 7px!important;font-size:12px!important}',
        '@media(max-width:600px){#pwHeader:has(#pwSessionChip) #pwTabMain{display:none}#pwHeader:has(#pwSessionChip) #pwTabAccount{font-size:0;padding:0;width:34px}#pwHeader:has(#pwSessionChip) #pwTabAccount:before{content:"人";font-size:14px}}'
      ].join('');
      document.head.appendChild(css);
    }
    document.body.appendChild(box);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', dock);
    else dock();
    return { label: label, spec: spec, rematch: rematch };
  }

  function join(opts) {
    opts = opts || {};
    var params = new URLSearchParams(location.search);
    var room = opts.room || params.get('pw_room');
    if (!room) return null;
    var role = opts.role || params.get('pw_role') || 'guest';
    var spectator = role === 'spectator' || params.get('pw_spectate') === '1';
    var game = opts.game || params.get('pw_machine') || 'generic';

    var api = {
      room: room, role: role, game: game, spectator: spectator,
      seat: -1, phase: 'connecting', round: 1, seq: 0, hostSeat: 0, capacity: 2,
      spectators: 0, specAllowed: true, connected: false,
      serverOffset: 0, // サーバー時刻 - ローカル時刻(welcome/start/presenceで更新)
      _ws: null, _tries: 0, _closed: false, _queue: [],
      _lastPong: Date.now(), _pingTimer: null,
    };
    var chip = null;
    function status(text) {
      if (spectator && !api.specAllowed && api.connected) text = '観戦OFF';
      if (chip) { chip.label.textContent = text; chip.label.title = text; }
      if (opts.onStatus) try { opts.onStatus(text, api); } catch (e) {}
    }
    var curtain;
    function refreshChip() {
      if (spectator && !api.specAllowed) {
        if (!curtain) {
          curtain = document.createElement('div');
          curtain.id = 'pwSpecPaused';
          curtain.setAttribute('role','status');
          curtain.style.cssText = 'position:fixed;inset:0;z-index:2147483646;display:grid;align-content:center;justify-items:center;gap:24px;padding:16px;text-align:center;font:bold 16px/1.8 sans-serif;color:#fff;background:#10192e';
          curtain.textContent = 'プレイヤーが観戦をオフにしています。再開すると自動で映ります。';
          var back = document.createElement('a');
          back.href = 'arcade.html'; back.textContent = 'ゲーセンに戻る';
          back.style.cssText = 'padding:12px 24px;background:#ffd34d;color:#192340;border-radius:24px;text-decoration:none';
          curtain.appendChild(back);
          document.body.appendChild(curtain);
        }
      } else if (curtain) { curtain.remove(); curtain = null; }
      if (!chip) return;
      chip.spec.textContent = '👀 ' + api.spectators + '人 ' + (api.specAllowed ? '観戦OK' : '観戦OFF');
      chip.spec.disabled = spectator;
      chip.spec.style.display = '';
      if (spectator) chip.spec.textContent = '👀 ' + api.spectators + '人';
      chip.rematch.style.display = (!spectator && api.phase === 'finished' && !document.getElementById('pwTurn')) ? '' : 'none';
      if (api.phase !== 'finished') chip.rematch.textContent = '↻ 再戦';
    }
    chip = mountChip(api, opts);
    refreshChip();

    function send(obj) {
      if (api._closed || suspended) return false;
      if (api.connected && api._ws && api._ws.readyState === 1) {
        try { api._ws.send(JSON.stringify(obj)); return true; } catch (e) {}
      }
      if (obj.t !== 'snapshot') api._queue.push(obj); // スナップショットは最新だけでよい
      return false;
    }
    api.ready = function () { send({ t: 'ready' }); };
    api.action = function (data) { send({ t: 'action', data: data || {} }); };
    api.snapshot = function (data) { send({ t: 'snapshot', data: data || {} }); };
    api.event = function (kind, data) { send({ t: 'event', kind: kind, data: data || {} }); };
    api.finish = function (data) {
      send({ t: 'finish', data: data || {} });
      if (window.PWLive && PWLive.finish) try { PWLive.finish(); } catch (e) {}
    };
    api.rematch = function () { send({ t: 'rematch' }); };
    api.setSpectateAllowed = function (on) {
      api.specAllowed = !!on;
      send({ t: 'spec_allow', on: !!on });
      if (window.PWLive && PWLive.setSpectateAllowed) try { PWLive.setSpectateAllowed(!!on); } catch (e) {}
      refreshChip();
    };
    api.leave = function () { send({ t: 'leave' }); api.close(); };
    api.close = function () {
      if (curtain) { curtain.remove(); curtain = null; }
      api._closed = true;
      disposeLink();
      api._queue = [];
    };

    api.serverNow = function () { return Date.now() + api.serverOffset; };
    function handle(msg) {
      if (msg.seq && msg.seq > api.seq) api.seq = msg.seq;
      if (typeof msg.serverNow === 'number')
        api.serverOffset = msg.serverNow - Date.now();
      // Older relays may include the winner's hand in a result snapshot.
      if (opts.game === 'majan' && msg.snapshot?.result &&
          (spectator || msg.snapshot.result.winner !== api.seat)) {
        delete msg.snapshot.result.hand;
      }
      switch (msg.t) {
        case 'pong': api._lastPong = Date.now(); return;
        case 'welcome': {
          api.connected = true; api._tries = 0;
          var backlog = api._queue; api._queue = [];
          if (msg.round === api.round) backlog.forEach(function (o) { send(o); });
          spectator = api.spectator = !!msg.spectator;
          api.seat = msg.seat; api.phase = msg.phase; api.round = msg.round;
          if (typeof msg.hostSeat === 'number') api.hostSeat = msg.hostSeat;
          if (msg.capacity) api.capacity = msg.capacity;
          api.spectators = msg.spectators || 0;
          api.specAllowed = !msg.specOff;
          status(msg.phase === 'finished' ? '対戦終了' : spectator ? '観戦中' :
            msg.phase === 'playing' ? '対戦中（再接続しました）' : '相手の参加を待っています…');
          refreshChip();
          if (opts.onWelcome) opts.onWelcome(msg, api);
          // ログ再送分を順に適用
          (msg.log || []).forEach(function (e) {
            // The welcome snapshot already includes the start barrier. Replaying
            // it here would clear the board and lose the resumed round number.
            if (e.kind === 'start') return;
            handle({ t: 'event', seq: e.seq,
                     from: e.from, kind: e.kind, data: e.data, replay: true });
          });
          if (!spectator && opts.autoReady !== false) api.ready();
          return;
        }
        case 'promoted': {
          role = api.role = msg.seat === api.hostSeat ? 'host' : 'guest';
          spectator = false; api.spectator = false; api.seat = msg.seat;
          status('乱入成立！次のゲームから参加します');
          refreshChip();
          if (opts.onPromoted) opts.onPromoted(msg, api);
          api.ready();
          return;
        }
        case 'queued':
          status('⚔️ ' + (msg.reason || '乱入予約しました'));
          if (opts.onQueued) opts.onQueued(msg, api);
          return;
        case 'rotated': {
          spectator = true; api.spectator = true; api.seat = -1;
          status('👀 ' + (msg.reason || '観戦に回ります'));
          refreshChip();
          if (opts.onRotated) opts.onRotated(msg, api);
          return;
        }
        case 'host_migrated': {
          api.hostSeat = msg.hostSeat;
          status(msg.hostSeat === api.seat ? 'ホストを引き継ぎました' : 'ホストが交代しました');
          if (opts.onHostMigrated) opts.onHostMigrated(msg, api);
          return;
        }
        case 'presence': {
          api.phase = msg.phase; api.round = msg.round;
          if (typeof msg.hostSeat === 'number') api.hostSeat = msg.hostSeat;
          if (msg.capacity) api.capacity = msg.capacity;
          api.spectators = msg.spectators || 0;
          api.specAllowed = !msg.specOff;
          var seats = msg.seats || [];
          var held = seats.some(function (s) { return s && s.held; });
          if (held && api.phase === 'playing') status('相手の再接続を待っています…（60秒保持）');
          else if (api.phase === 'waiting') {
            var filled = seats.filter(Boolean).length;
            var cap = msg.capacity || 2;
            status(cap > 2
              ? 'ロビー ' + filled + '/' + cap + '人（ホストが開始できます）'
              : filled >= 2 ? '開始の準備中…' : '相手の参加を待っています…');
          } else if (api.phase === 'playing') status(spectator ? '👀 観戦中' : '対戦中');
          refreshChip();
          if (opts.onPresence) opts.onPresence(msg, api);
          return;
        }
        case 'start': {
          api.phase = 'playing'; api.round = msg.round;
          status(spectator ? '👀 観戦中' : '対戦開始！');
          refreshChip();
          var wait = Math.max(0, (msg.startAt || 0) - api.serverNow());
          var socket = api._ws;
          setTimeout(function () {
            if (!api.connected || api._ws !== socket || api.phase !== 'playing' || api.round !== msg.round ||
                (api.spectator && !api.specAllowed)) return;
            if (!api.spectator) window.PWPlays?.match(opts.machineId || game, msg.round);
            if (opts.onStart) opts.onStart(msg, api);
          }, Math.min(wait, 1500));
          return;
        }
        case 'action': if (opts.onAction) opts.onAction(msg, api); return;
        case 'state': if (opts.onState) opts.onState(msg, api); return;
        case 'snapshot': if (opts.onSnapshot) opts.onSnapshot(msg, api); return;
        case 'event': if (opts.onEvent) opts.onEvent(msg, api); return;
        case 'rejected':
          status('⚠️ ' + (msg.reason || '操作を受け付けられませんでした'));
          if (opts.onRejected) opts.onRejected(msg, api);
          return;
        case 'finished': {
          api.phase = 'finished';
          status(msg.reason === 'disconnect' ? '相手が戻らなかったため終了しました'
            : msg.reason === 'leave' ? '相手が退出しました' : '対戦終了');
          refreshChip();
          if (window.PWLive && PWLive.finish) try { PWLive.finish(); } catch (e) {}
          if (opts.onFinished) opts.onFinished(msg, api);
          return;
        }
        case 'rematch_vote':
          status('再戦の申し込み ' + msg.votes + '/' + msg.need);
          // A sleeping relay can forget that both players are still connected.
          // Renew the existing seats once if the unanimous vote did not start a round.
          if (msg.votes === msg.need && !spectator && api.phase === 'finished') {
            var votedRound = api.round, votedLink = api._ws;
            setTimeout(function () {
              if (!api.connected || api._ws !== votedLink || api.round !== votedRound ||
                  api.phase !== 'finished' || api._closed || suspended) return;
              status('再戦の準備中…');
              try { votedLink.close(1000, 'renew seat'); } catch (e) {}
            }, 3000);
          }
          return;
        case 'barrier_timeout':
          api.phase = 'waiting';
          status('⚠️ ' + (msg.reason || '相手が来ませんでした'));
          if (opts.onBarrierTimeout) opts.onBarrierTimeout(msg, api);
          return;
        case 'spec_off':
          api.specAllowed = msg.on !== false;
          if (spectator) status(api.specAllowed ? '観戦中' : '観戦OFF');
          if (opts.onSpectateChange) opts.onSpectateChange(api.specAllowed, api);
          refreshChip();
          return;
        case 'spec_count':
          api.spectators = msg.n | 0; refreshChip(); return;
        case 'error':
          status('⚠️ ' + (msg.reason || '接続できませんでした'));
          return;
      }
    }

    var retry = null, suspended = false;
    function disposeLink() {
      clearTimeout(retry); retry = null;
      clearInterval(api._pingTimer); api._pingTimer = null;
      var old = api._ws;
      api._ws = null; api.connected = false;
      if (old) {
        old.onopen = old.onmessage = old.onerror = old.onclose = null;
        try { old.close(); } catch (e) {}
      }
    }
    function schedule() {
      if (api._closed || suspended || retry !== null) return;
      var base = Math.min(1000 * Math.pow(2, api._tries++), 8000);
      retry = setTimeout(function () { retry = null; connect(); }, base * (.5 + Math.random()));
    }
    function connect() {
      if (api._closed || suspended || api._ws) return;
      var url = WORKER_URL.replace(/\/?$/, '') + '/ws/session?id=' + encodeURIComponent(room);
      var ws;
      try { ws = new WebSocket(url); } catch (e) { return schedule(); }
      api._ws = ws;
      function lost() {
        if (api._ws !== ws) return;
        disposeLink();
        status('接続が切れました。再接続しています…');
        schedule();
      }
      // Browsers may wait ~30s for the closing handshake. Do not spend
      // half of the 60s seat reservation waiting for the close event.
      var began = Date.now(), pingAt = began;
      api._lastPong = began;
      api._pingTimer = setInterval(function () {
        if (api._ws !== ws) return;
        var now = Date.now();
        if (ws.readyState >= 2 || (!api.connected && now - began > 20000) ||
            now - api._lastPong > 45000) return lost();
        if (api.connected && now - pingAt >= 20000) {
          pingAt = now;
          try { ws.send(JSON.stringify({ t: 'ping', ts: now })); } catch (e) { lost(); }
        }
      }, 1000);
      ws.onopen = function () {
        // Firebase restores its user asynchronously on each navigation.
        var account = window.PWAccount;
        var local = /^ws:\/\/(localhost|127\.0\.0\.1):/.test(WORKER_URL);
        var authReady = !spectator && !local && account && account.gateState?.() === 'pending'
          ? new Promise(function (resolve) { account.onGateChange(function (s) { if (s !== 'pending') resolve(); }); })
          : Promise.resolve();
        authReady.then(getToken).catch(function () { return null; }).then(function (token) {
          if (api._ws !== ws || ws.readyState !== WebSocket.OPEN) return;
          ws.send(JSON.stringify({
            t: 'hello', game: game, machineId: opts.machineId || game,
            role: role, spectate: role === "spectator" || params.get("pw_spectate") === "1", name: myName(),
            clientId: clientId(), token: token || undefined,
            lastSeq: api.seq || 0,
          }));
        }).catch(lost);
      };
      ws.onmessage = function (ev) {
        if (api._ws !== ws) return;
        var msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
        api._lastPong = Date.now();
        handle(msg);
      };
      ws.onclose = function (ev) {
        if (ev.code === 4001 || ev.code === 4002) { api.close(); status(ev.code === 4001 ? '参加にはログインが必要です' : '接続が終了しました'); return; }
        if (ev.reason === 'replaced') {
          api.close(); status('別の画面で対戦が開かれました'); return;
        }
        lost();
      };
      ws.onerror = lost;
    }
    window.addEventListener('pagehide', function () {
      suspended = true;
      disposeLink();
    });
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted || !suspended || api._closed) return;
      suspended = false; connect();
    });
    connect();
    return api;
  }

  window.PWSession = { join: join };
})();
