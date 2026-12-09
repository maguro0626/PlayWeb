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
   - PWLive.result(score, note): スコアを台戦績（DO SQLite）に記録し、
     観戦フィードへ最終結果を流して finished を立てる（乱入キューの発火点）
   - PWLive.finish(): スコア無しで「今のゲーム終了」だけを知らせる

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
  }

  var stub = {
    active: false,
    state: function () {}, result: function () {}, finish: function () {},
  };
  window.PWLive = stub;

  var sess = null;
  try { sess = JSON.parse(sessionStorage.getItem('pw_arcade_session') || 'null'); } catch (e) {}
  if (!sess || !sess.machineId || (Date.now() - (sess.ts || 0)) > 30 * 60 * 1000) return;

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

  function connect() {
    try { ws = new WebSocket(WORKER_URL + '?floor=' + (sess.floor || 1)); }
    catch (e) { return schedule(); }
    ws.onopen = function () {
      open = true; tries = 0;
      send({ t: 'join', id: clientId(), name: sess.name || 'ゲスト', avatar: sess.avatar || { hair: 0, body: 1, style: 0 }, x: 0, y: 0 });
      send({ t: 'sit', machineId: sess.machineId, recruiting: !!sess.recruiting });
      if (pendingFinish) { pendingFinish = false; api.finish(); }
    };
    ws.onclose = function () { open = false; schedule(); };
    ws.onerror = function () { try { ws.close(); } catch (e) {} };
    ws.onmessage = function (ev) {
      var msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
      /* プレイ中に届いた対戦・乱入の申込は、最小限のトーストで受ける/断る。
         受諾した乱入は、このゲームの result()/finish() で発火する。 */
      if (msg.t === 'match_req') { showReqToast(msg); return; }
      if (msg.t === 'match_go' || msg.t === 'match_cancelled') {
        try { window.dispatchEvent(new CustomEvent('pw-match', { detail: msg })); } catch (e) {}
      }
    };
  }
  function schedule() {
    if (tries++ >= 5) return;               // 諦め上限（ページ滞在中のみ）
    setTimeout(connect, Math.min(1000 * tries, 5000));
  }
  /* 遷移時は BFCache 残存で接続が二重化しないよう明示的に閉じる */
  window.addEventListener('pagehide', function () {
    tries = 99;
    try { if (ws) ws.close(); } catch (e) {}
  });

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

  var api = {
    active: true,
    machineId: sess.machineId,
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
  };
  window.PWLive = api;
  connect();
})();
