/* ============================================================
   PlayWeb 仮想ゲームセンター ― プレゼンスアダプタ
   ------------------------------------------------------------
   フロアの「人がいる感覚」を供給する抽象層。2モード切替式:

   - local モード（デフォルト）: サーバー無しのローカル動作。
     フロアにいるのは自分だけ（NPC客は置かない仕様。ユーザー指示で全廃）。
     フェーズ2で ws 接続されると実プレイヤーが同じ形で現れる。
   - ws モード: Cloudflare Workers + Durable Objects（FloorDO）に
     WebSocket 接続する。window.PW_ARCADE_WORKER_URL に
     wss://... の URL を設定すると自動でこちらになる。
     未設定なら local モード（フェーズ1の既定）。

   プロトコル（ws モード。cloudflare/README.md と一致させる）:
     送信 {t:'join'|'move'|'sit'|'stand'|'spectate'|'stamp'|
           'record_score'|'get_stats'|'ping'}
     受信 {t:'snapshot'|'pos'|'seat'|'stamp'|'stats'|'full'|'pong'}

   観戦は操作・状態の中継が原則。spectate イベントは
   {machineId, kind, payload} を運ぶ。payload に隠し情報（手牌など
   プレイ本人にも見えていない情報）は絶対に含めない（マスク前提）。
   canvas 系ゲームは低fps JPEG フレームも中継され、'frame' イベント
   {machineId, img(data URL), from} で届く（表示は PWSpecView 担当）。

   スロット観戦（2026-12-13）: パチ屋の実台は台ごとに
   machineId='slot:<unitId>'（例 slot:slot3 / slot:majo2）で
   着席・観戦・状態中継する。代表エントリ 'slot' は一覧・戦績・
   オフラインNPC観戦用に残す。状態送信は sendGameState()、
   観戦可否は setSpecAllow()（デフォルトON）。着席者には
   'spec_count' {machineId,n}、観戦者には 'spec_off'/'spec_vacant'
   が届く。観戦開始・再接続時はサーバーが直近状態（スナップ
   ショット）を spectate イベントで送り直す。

   台戦績はこのアダプタ越しに読み書きする。フェーズ1の保存先は
   localStorage（pw_arcade_stats_v1）。フェーズ2で DO の SQLite に
   差し替える場合も、呼び出し側（arcade.html）は変更不要。
   ============================================================ */
(function () {
  'use strict';
  var WORKER_URL = (typeof window !== 'undefined' && window.PW_ARCADE_WORKER_URL) || '';
  var STATS_KEY = 'pw_arcade_stats_v1';
  /* 台戦績の初期データ（ヌシ・今日のランキング）用の名前プール。
     フロアに現れる NPC ではなく「台の記録データ」の名前として使う。 */
  var NPC_NAMES = ['常連のタロウ', 'ねこ好き', 'メダル職人', 'ゆったり派', '対戦待ち', '見習い店員', 'ご近所さん', 'スコアラー', 'のんびり客', '連コイン派'];

  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

  /* ── 台戦績ストア（ローカル保存） ─────────────────────── */
  function loadStats() {
    try { var s = JSON.parse(localStorage.getItem(STATS_KEY) || 'null'); if (s && typeof s === 'object') return s; } catch (e) {}
    return null;
  }
  function saveStats(s) { try { localStorage.setItem(STATS_KEY, JSON.stringify(s)); } catch (e) {} }
  function seedStats(machines) {
    var s = loadStats(); if (s) return s;
    s = {};
    machines.forEach(function (m, i) {
      // The new recipe game starts without a fabricated high score.
      if (m.id === 'crepe_biyori' || m.id === 'rakko') { normStats(s,m.id); return; }
      var base = 40 + ((i * 137) % 900);
      s[m.id] = {
        plays: base,
        holder: { name: NPC_NAMES[i % NPC_NAMES.length], score: 1000 + ((i * 7919) % 90000) },
        today: { day: todayStr(), list: [
          { name: NPC_NAMES[(i + 3) % NPC_NAMES.length], score: 500 + ((i * 3313) % 40000) },
          { name: NPC_NAMES[(i + 6) % NPC_NAMES.length], score: 300 + ((i * 1717) % 20000) },
        ] },
      };
    });
    saveStats(s); return s;
  }
  function normStats(store, id) {
    var st = store[id]; if (!st) { st = store[id] = { plays: 0, holder: null, today: { day: todayStr(), list: [] } }; }
    if (!st.today || st.today.day !== todayStr()) st.today = { day: todayStr(), list: [] };
    return st;
  }

  /* ── アダプタ本体 ─────────────────────────────────────── */
  function createAdapter(machines) {
    var listeners = {};
    var stats = seedStats(machines);
    var mode = WORKER_URL ? 'ws' : 'local';
    var me = null;               // {id, name, avatar, x, y, state, machineId}
    var players = {};            // id -> player（自分を含む）
    var seats = {};              // machineId -> {status, occupants:[ids], spectators:n}
    machines.forEach(function (m) { seats[m.id] = { status: 'empty', occupants: [], spectators: 0 }; });
    /* スロット実台（slot:<unitId>）等、レジストリ外の machineId も
       席を持てるよう遅延生成する */
    function seatOf(machineId) {
      if (!seats[machineId]) seats[machineId] = { status: 'empty', occupants: [], spectators: 0 };
      return seats[machineId];
    }
    var specAllowWanted = {};    // machineId -> bool（再接続時に送り直す観戦可否）
    var ws = null, wsFloor = 1, simTimer = null, spectating = null;
    var myServerId = null;       // サーバー（DO）が割り当てる自分の接続ID
    /* 端末ごとに永続するクライアントID。フロア→ゲームページ遷移後も
       同じIDで再接続し、席とマッチングの同一性を保つ。 */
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
    var serverLive = false;      // サーバーから snapshot を受信済みか（実接続の証拠）
    var wantConnected = false;   // 自動再接続の意思（pagehideで落とす）
    var reconnectTimer = null;
    var reconnectDelay = 1000;
    var serverStats = {};        // ws モードの台戦績キャッシュ（DO SQLite から受信）
    var recruitWanted = {};      // machineId -> bool（sit の recruiting フラグ用）

    function on(evt, cb) { (listeners[evt] = listeners[evt] || []).push(cb); }
    function emit(evt, data) { (listeners[evt] || []).slice().forEach(function (cb) { try { cb(data); } catch (e) {} }); }

    /* ---------- ローカルモード ----------
       NPC客は置かない（ユーザー指示で全廃）。ローカルでは players は
       自分のみ。台戦績の初期データ（ヌシ等の名前）は「台の記録データ」
       であってフロアの NPC ではないため、seedStats 側に残している。 */
    function updateSeat(machineId, pid, sit) {
      /* オフラインNPC（タロウ）が代表エントリ 'slot' に座ったら、
         実台 slot3 の席も占有する（同じ席に座れない排他＋観戦導線） */
      if (machineId === 'slot' && isNpcId(pid)) updateSeat('slot:slot3', pid, sit);
      var s = seatOf(machineId);
      if (sit) { if (s.occupants.indexOf(pid) < 0) s.occupants.push(pid); }
      else s.occupants = s.occupants.filter(function (x) { return x !== pid; });
      s.status = s.occupants.length ? 'playing' : 'empty';
      emit('seat', { machineId: machineId, status: s.status, occupants: s.occupants.slice(), spectators: s.spectators || 0 });
    }

    /* ---------- WebSocket モード ----------
       サーバー（FloorDO）の実プロトコルとクライアント内部表現の変換は
       すべてこのアダプタで吸収する（arcade.html は変更不要）。
       サーバー形式の要点:
       - snapshot: { you, players: 他人のみ, machines: {id:{seats:[id|null], status, spectators}} }
       - pos:      { t:'pos', ...player本体 } または { t:'pos', id, gone:true }
       - seat:     { t:'seat', machineId, seats:[id|null], status, spectators }
       - stamp:    { t:'stamp', id: サーバーID, stamp }
       - stats:    { t:'stats', machineId, holderName, highScore, plays, day, daily:[{name,score}] }
       - プレイヤーの状態は icon（idle/playing）で届くため、移動の有無から
         クライアント形式の state（walk/sit/idle）へ変換する。 */
    function wsSend(obj) { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(obj)); } catch (e) {} } }
    /* v232: オンラインではNPC客を表示しない。サーバー（FloorDO）は
       NPC（タロウ/ハナコ/ジロウ）を snapshot/pos/seat/stamp で
       送ってくるため、クライアント側で全経路を遮断する。
       オフライン（local）のNPCは下のクライアントシミュレーション
       が従来通り徘徊・着席・観戦・対戦を担う。 */
    var NPC_IDS = { 'npc-1': 1, 'npc-2': 1, 'npc-3': 1 };
    var NPC_NAMES_SET = { 'タロウ': 1, 'ハナコ': 1, 'ジロウ': 1 };
    function isNpcId(id) { return typeof id === 'string' && (id.indexOf('npc-') === 0 || !!NPC_IDS[id]); }
    function isNpcPlayer(sp) { return !!sp && (!!sp.npc || isNpcId(sp.id)); }
    function seatStatus(status, occupants) {
      // NPCだけが座っていた台はオンラインでは「空き」に戻す
      // （募集/参加/観戦の導線がNPC前提で壊れないように）
      if (!occupants.length) return 'empty';
      return status || 'playing';
    }
    function convPlayer(sp, prev) {
      var state = 'idle';
      if (sp.machineId) state = 'sit';
      else if (prev && (prev.x !== sp.x || prev.y !== sp.y)) state = 'walk';
      else if (prev && prev.state === 'walk' && sp.icon !== 'playing') state = 'walk';
      return { id: sp.id, name: sp.name, avatar: sp.avatar, x: sp.x, y: sp.y,
               state: state, machineId: sp.machineId || null, npc: !!sp.npc };
    }
    function convOccupants(ids) {
      return (ids || []).filter(Boolean).filter(function (id) { return !isNpcId(id); })
        .map(function (id) { return id === myServerId ? 'me' : id; });
    }
    // Register once per floor client, including after reconnects and floor changes.
    var restoreOnline = false;
    window.addEventListener('pagehide', function () {
      restoreOnline = wantConnected;
      wantConnected = serverLive = false;
      clearTimeout(reconnectTimer); reconnectTimer = null;
      var old = ws; ws = null;
      try { if (old) old.close(); } catch (e) {}
    });
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted || !restoreOnline) return;
      restoreOnline = false;
      if (mode === 'ws' && !wantConnected) { wantConnected = true; connectWS(); }
    });
    function connectWS() {
      return new Promise(function (resolve) {
        try { ws = new WebSocket(WORKER_URL + (WORKER_URL.indexOf('?') >= 0 ? '&' : '?') + 'floor=' + wsFloor); }
        catch (e) { mode = 'local'; startLocal(); return resolve(api); }
        var current = ws;
        ws.onopen = function () {
          if (ws !== current) return resolve(api);
          wsSend({ t: 'join', id: clientId(), name: me.name, avatar: me.avatar, x: Math.round(me.x), y: Math.round(me.y) });
          // 再接続時は着席・観戦の希望状態を復元する
          if (me.machineId) wsSend({ t: 'sit', machineId: me.machineId, recruiting: !!recruitWanted[me.machineId] });
          if (me.machineId && specAllowWanted[me.machineId] === false) {
            wsSend({ t: 'spec_allow', machineId: me.machineId, on: false });
          }
          if (spectating) wsSend({ t: 'spectate', machineId: spectating });
          resolve(api);
        };
        ws.onmessage = function (ev) {
          if (ws !== current) return;
          var msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
          if (msg.t === 'snapshot') {
            serverLive = true;
            reconnectDelay = 1000;
            myServerId = msg.you || myServerId;
            var keep = { me: me };
            (msg.players || []).forEach(function (sp) {
              if (sp.id !== myServerId && !isNpcPlayer(sp)) keep[sp.id] = convPlayer(sp, players[sp.id]);
            });
            players = keep;
            if (msg.machines) Object.keys(msg.machines).forEach(function (mid) {
              var m = msg.machines[mid];
              var occ = convOccupants(m.seats);
              seats[mid] = { status: seatStatus(m.status, occ), occupants: occ,
                             spectators: (m.spectators || []).filter(function (id) { return !isNpcId(id); }).length,
                             specOff: !!m.specOff, held: !!m.held, session: m.session || null };
            });
            emit('conn', { live: true });
            emit('snapshot', snapshot());
          } else if (msg.t === 'pos') {
            if (msg.id === myServerId) return;
            if (isNpcPlayer(msg)) {
              if (players[msg.id]) { delete players[msg.id]; emit('pos', { id: msg.id, gone: true }); }
              return;
            }
            if (msg.gone) { delete players[msg.id]; emit('pos', { id: msg.id, gone: true }); return; }
            var p = convPlayer(msg, players[msg.id]);
            players[msg.id] = p;
            emit('pos', p);
          }
          else if (msg.t === 'seat') {
            var occ2 = convOccupants(msg.seats);
            var st2 = seatStatus(msg.status, occ2);
            var seat2 = seatOf(msg.machineId);
            seat2.status = st2; seat2.occupants = occ2;
            seat2.spectators = (msg.spectators || []).filter(function (id) { return !isNpcId(id); }).length;
            seat2.specOff = !!msg.specOff;
            seat2.held = !!msg.held;
            seat2.session = msg.session || null;
            emit('seat', { machineId: msg.machineId, status: st2, occupants: occ2.slice(), spectators: seat2.spectators, specOff: seat2.specOff, held: seat2.held, session: seat2.session });
          }
          else if (msg.t === 'stamp') { if (msg.id !== myServerId && !isNpcId(msg.id)) emit('stamp', { id: msg.id, stamp: msg.stamp }); }
          else if (msg.t === 'spectate') { if (!isNpcId(msg.from)) emit('spectate', msg); }
          else if (msg.t === 'spec_count') emit('spec_count', { machineId: msg.machineId, n: msg.n | 0 });
          else if (msg.t === 'spec_off') emit('spec_off', { machineId: msg.machineId, on: !!msg.on });
          else if (msg.t === 'spec_vacant') emit('spec_vacant', { machineId: msg.machineId });
          else if (msg.t === 'spec_hold') emit('spec_hold', { machineId: msg.machineId });
          else if (msg.t === 'sit_denied') {
            /* スロット席排他: 先に座っていた人がいた。楽観着席を取り消す */
            if (me && me.machineId === msg.machineId) me.machineId = null;
            var sd = seatOf(msg.machineId);
            sd.occupants = sd.occupants.filter(function (id) { return id !== 'me'; });
            emit('sit_denied', { machineId: msg.machineId, name: msg.name || '', held: !!msg.held });
          }
          else if (msg.t === 'pong') emit('pong', { ts: msg.ts });
          else if (msg.t === 'frame') emit('frame', { machineId: msg.machineId, img: msg.img, from: msg.from });
          else if (msg.t === 'stats') {
            serverStats[msg.machineId] = {
              plays: msg.plays || 0,
              holder: msg.highScore ? { name: msg.holderName, score: msg.highScore } : null,
              today: { day: msg.day || todayStr(), list: msg.daily || [] },
            };
            emit('stats', { machineId: msg.machineId, stats: serverStats[msg.machineId] });
          }
          else if (msg.t === 'full') { wsFloor = msg.suggestFloor || (wsFloor + 1); emit('full', msg); try { ws.close(); } catch (e) {} connectWS(); }
          else if (msg.t.indexOf('match_') === 0) { if (!isNpcId(msg.from) && !isNpcId(msg.to)) emit(msg.t, msg); }
          else if (msg.t === 'log') emit('log', { entries: (msg.entries || []).filter(function (e) { return !NPC_NAMES_SET[e.name]; }) });
        };
        ws.onclose = function () {
          resolve(api);
          if (ws !== current) return;
          ws = null;
          serverLive = false;
          emit('conn', { live: false });
          // 自動再接続（サーバー更新・回線切替・スリープ復帰で切れても戻る）
          if (wantConnected && !reconnectTimer) {
            reconnectTimer = setTimeout(function () {
              reconnectTimer = null;
              if (wantConnected) connectWS();
            }, reconnectDelay);
            reconnectDelay = Math.min(8000, reconnectDelay * 2);
          }
        };
        ws.onerror = function () { try { current.close(); } catch (e) {} };
      });
    }
    /* ---------- オフラインNPC ----------
       v232: オンラインではNPC客を表示しない（サーバー側NPCは
       上のフィルタで遮断）。オフラインでは同じ3人がクライアント
       側シミュレーションで歩き回り、台に座って遊ぶ。
       観戦（実プレイシミュレーション）とNPC対戦申込がそのまま使える。 */
    /* タロウはスロット棟（左端）の実台に座る。
       ハナコ/ジロウはゲーセン側。オンラインではNPC自体が出ない。 */
    var OX = (window.PW_ARCADE_OX || 1280);
    var WORLDW = ((window.PW_ARCADE_WORLD || {}).w || 5280);
    /* 境界壁（x=1280）を越える移動は出入口（y=1240）経由にする */
    function routePoints(fx, fy, tx, ty) {
      var bounds = [OX];
      var pts = [];
      var dir = tx > fx ? 1 : -1;
      var crossed = bounds.filter(function (b) { return dir > 0 ? (fx < b && tx >= b) : (fx > b && tx <= b); });
      if (dir < 0) crossed.reverse();
      crossed.forEach(function (b) {
        pts.push([b - dir * 90, 1240]);
        pts.push([b + dir * 80, 1240]);
      });
      pts.push([tx, ty]);
      return pts;
    }
    var LOCAL_NPCS = [
      { id: 'npc-1', name: 'タロウ', avatar: { hair: 1, body: 5, style: 1 }, speed: 300, sitMin: 18000, sitMax: 42000, pachiya: true },
      { id: 'npc-2', name: 'ハナコ', avatar: { hair: 3, body: 6, style: 2 }, speed: 260, sitMin: 22000, sitMax: 52000 },
      { id: 'npc-3', name: 'ジロウ', avatar: { hair: 5, body: 7, style: 3 }, speed: 200, sitMin: 28000, sitMax: 64000 },
    ];
    var npcState = {};
    function startLocal() {
      stopLocal();
      LOCAL_NPCS.forEach(function (def, i) {
        var p = { id: def.id, name: def.name, avatar: def.avatar, npc: true,
                  x: def.pachiya ? 980 : OX + 1100 + (i - 1) * 180,
                  y: def.pachiya ? 1240 : 1180, state: 'idle', machineId: null };
        players[def.id] = p;
        npcState[def.id] = { def: def, phase: 'idle', until: Date.now() + 1500 + i * 2500, tx: p.x, ty: p.y, machineId: null, path: [] };
      });
      simTimer = setInterval(tickLocalNpcs, 700);
      emit('snapshot', snapshot());
    }
    function stopLocal() {
      if (simTimer) { clearInterval(simTimer); simTimer = null; }
      LOCAL_NPCS.forEach(function (def) {
        var st = npcState[def.id];
        if (st && st.machineId) updateSeat(st.machineId, def.id, false);
        delete players[def.id];
        delete npcState[def.id];
      });
    }
    /* 筐体・装飾を避けて歩く: 目的地への方向＋近傍コライダからの
       反発（ステアリング）で進み、最後に円vsAABBで押し戻す。
       700ms tick の大きな移動は小刻みに分割してすり抜けを防ぐ。 */
    function npcStep(p, tx, ty, dist) {
      var COL = window.PW_ARCADE_COLLIDE;
      var remain = dist;
      while (remain > 0) {
        var stepLen = Math.min(18, remain);
        remain -= stepLen;
        var dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
        var vx = dx / d, vy = dy / d;
        if (COL) {
          for (var i = 0; i < COL.boxes.length; i++) {
            var b = COL.boxes[i];
            var nx = Math.max(b.x1, Math.min(p.x, b.x2));
            var ny = Math.max(b.y1, Math.min(p.y, b.y2));
            var ox = p.x - nx, oy = p.y - ny;
            var od = Math.hypot(ox, oy);
            var range = 86;
            if (od < range) {
              var w = (1 - od / range) * 2.2;
              if (od < 0.01) { ox = vx; oy = vy; od = 1; }
              vx += ox / od * w; vy += oy / od * w;
            }
          }
        }
        var vl = Math.hypot(vx, vy) || 1;
        p.x += vx / vl * stepLen;
        p.y += vy / vl * stepLen;
        p.x = Math.max(40, Math.min(WORLDW - 40, p.x));
        p.y = Math.max(64, Math.min(((window.PW_ARCADE_WORLD || {}).h || 2480) - 30, p.y));
        if (COL) COL.resolve(p, 26);
        if (Math.hypot(tx - p.x, ty - p.y) < 6) break;
      }
    }
    function tickLocalNpcs() {
      var now = Date.now();
      LOCAL_NPCS.forEach(function (def) {
        var p = players[def.id], st = npcState[def.id];
        if (!p || !st) return;
        if (st.phase === 'walk') {
          var arrive = function () {
            if (st.path && st.path.length) {
              var nxt = st.path.shift();
              st.tx = nxt[0]; st.ty = nxt[1]; p.state = 'walk';
              return;
            }
            if (st.machineId) {
              st.phase = 'sit'; p.state = 'sit'; p.machineId = st.machineId;
              updateSeat(st.machineId, def.id, true);
              st.until = now + def.sitMin + Math.random() * (def.sitMax - def.sitMin);
            } else { st.phase = 'idle'; p.state = 'idle'; st.until = now + 2000 + Math.random() * 4000; }
          };
          var dx = st.tx - p.x, dy = st.ty - p.y, d = Math.hypot(dx, dy);
          var step = def.speed * 0.7;
          if (d <= step) {
            p.x = st.tx; p.y = st.ty;
            arrive();
          } else {
            npcStep(p, st.tx, st.ty, step);
            p.state = 'walk';
            if (Math.hypot(st.tx - p.x, st.ty - p.y) <= 26) arrive();
          }
          emit('pos', { id: p.id, name: p.name, avatar: p.avatar, npc: true, x: Math.round(p.x), y: Math.round(p.y), state: p.state, machineId: p.machineId });
        } else if (now >= st.until) {
          if (st.phase === 'sit') {
            updateSeat(st.machineId, def.id, false);
            st.machineId = null; p.machineId = null; p.state = 'idle'; st.phase = 'idle';
            st.until = now + 1500 + Math.random() * 3000;
            emit('pos', { id: p.id, name: p.name, avatar: p.avatar, npc: true, x: Math.round(p.x), y: Math.round(p.y), state: 'idle', machineId: null });
          } else {
            // 次の行き先: 7割は台、3割は徘徊
            var destX = null, destY = null;
            if (def.pachiya) {
              /* タロウ: スロット20台の実台から選ぶ。
                 席は slot:<unitId> で排他され、観戦導線に乗る */
              var units = window.PW_ARCADE_SLOT_UNITS || [];
              if (Math.random() < 0.78 && units.length) {
                var u = units[(Math.random() * units.length) | 0];
                st.machineId = 'slot:' + u.id; destX = u.x; destY = u.y + 84;
              } else {
                st.machineId = null;
                var COL2 = window.PW_ARCADE_COLLIDE, tries2 = 0;
                do {
                  destX = 120 + Math.random() * 1020;
                  destY = 160 + Math.random() * 2220;
                } while (COL2 && COL2.blocked(destX, destY, 40) && ++tries2 < 12);
              }
            } else {
              var pool = machines.filter(function (mm) {
                return mm.id !== 'slot';
              });
              if (Math.random() < 0.72 && pool.length) {
                var m = pool[(Math.random() * pool.length) | 0];
                st.machineId = m.id; destX = m.x; destY = m.y + 98;
              } else {
                st.machineId = null;
                var COL = window.PW_ARCADE_COLLIDE, tries = 0;
                do {
                  destX = OX + 200 + Math.random() * 3560;
                  destY = 300 + Math.random() * 1250;
                } while (COL && COL.blocked(destX, destY, 40) && ++tries < 12);
              }
            }
            var pts = routePoints(p.x, p.y, destX, destY);
            st.tx = pts[0][0]; st.ty = pts[0][1];
            st.path = pts.slice(1);
            st.phase = 'walk';
          }
        }
      });
    }

    function snapshot() {
      // オンラインではNPCを人数・一覧にも出さない（防御的フィルタ）
      var list = Object.keys(players).map(function (k) { return players[k]; });
      if (mode === 'ws') list = list.filter(function (p) { return !isNpcPlayer(p); });
      return { mode: mode, floor: wsFloor, me: me, players: list, seats: seats };
    }

    var api = {
      mode: function () { return mode; },
      live: function () { return serverLive; },
      on: on,
      connect: function (opts) {
        me = { id: 'me', name: opts.name || 'ゲスト', avatar: opts.avatar || { hair: 0, body: 1, style: 0 },
               x: OX + 1275, y: 1300, state: 'idle', machineId: null, npc: false };
        players.me = me;
        if (opts.mode) mode = (opts.mode === 'ws' && WORKER_URL) ? 'ws' : 'local';
        if (mode === 'ws') { wantConnected = true; return connectWS().then(function () { emit('snapshot', snapshot()); return api; }); }
        startLocal();
        emit('snapshot', snapshot());
        return Promise.resolve(api);
      },
      /* オンライン⇄オフラインの途中切替 */
      setMode: function (m) {
        var next = (m === 'ws' && WORKER_URL) ? 'ws' : 'local';
        if (next === mode && (next === 'local' || wantConnected)) return Promise.resolve(api);
        wantConnected = false;
        if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
        if (ws) { try { ws.close(); } catch (e) {} ws = null; }
        stopLocal();
        serverLive = false; spectating = null;
        Object.keys(players).forEach(function (k) { if (k !== 'me') delete players[k]; });
        Object.keys(seats).forEach(function (mid) { seats[mid] = { status: 'empty', occupants: [], spectators: 0 }; });
        if (me) me.machineId = null;
        mode = next;
        /* 切替の瞬間に旧フロアの住人（オンライン化ならNPC）を消す。
           snapshot到着を待つとNPCが残って見えるため即時emitする。 */
        emit('snapshot', snapshot());
        if (mode === 'ws') { wantConnected = true; return connectWS().then(function () { emit('snapshot', snapshot()); return api; }); }
        startLocal();
        emit('snapshot', snapshot());
        return Promise.resolve(api);
      },
      disconnect: function () { wantConnected = false; if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; } stopLocal(); if (ws) try { ws.close(); } catch (e) {} },
      snapshot: snapshot,
      players: function () { return players; },
      /* フロアメンバー一覧（メンバーパネル用データ境界）。
         オフラインでは自分+NPC3人、オンラインでは実プレイヤーのみ
         （NPC名は一覧に残さない）。
         state: 'playing'|'walking'|'idle'（着席は seats から解決する） */
      members: function () {
        return Object.keys(players).filter(function (k) {
          return mode !== 'ws' || !isNpcPlayer(players[k]);
        }).map(function (k) {
          var p = players[k];
          var mid = null;
          Object.keys(seats).forEach(function (mk) { if (seats[mk].occupants.indexOf(p.id) >= 0) mid = mk; });
          var st = 'idle';
          if (mid) st = 'playing';
          else if (p.state === 'sit') { st = 'playing'; mid = p.machineId || null; }
          else if (p.state === 'walk') st = 'walking';
          return { id: p.id, name: p.name, avatar: p.avatar, npc: !!p.npc, state: st,
                   machineId: mid || p.machineId || null, x: p.x, y: p.y };
        });
      },
      seats: function () { return seats; },
      sendMove: function (x, y, state) {
        if (me) { me.x = x; me.y = y; if (state) me.state = state; }
        if (mode === 'ws') wsSend({ t: 'move', x: Math.round(x), y: Math.round(y), state: state });
      },
      sendStamp: function (stamp) { emit('stamp', { id: 'me', stamp: stamp }); if (mode === 'ws') wsSend({ t: 'stamp', stamp: stamp }); },
      updateAvatar: function (avatar) { if (me) me.avatar = avatar; if (mode === 'ws') wsSend({ t: 'avatar', avatar: avatar }); },
      /* ログイン確定が接続より遅れた場合の名前追従。
         Firebase Auth は非同期に確定するため、接続時点では名前が
         「ゲスト」のまま join してしまうことがある。確定後にここで
         サーバーへ名前を送り直し、他クライアントへ pos で伝播させる。
         再接続時の join でも me.name（更新済み）が使われる。 */
      updateName: function (name) {
        if (!me || !name || me.name === name) return;
        me.name = name;
        if (players.me) players.me.name = name;
        if (mode === 'ws') wsSend({ t: 'avatar', avatar: me.avatar, name: name });
        emit('snapshot', snapshot());
      },
      sit: function (machineId) {
        if (me) me.machineId = machineId;
        updateSeat(machineId, 'me', true);
        if (mode === 'ws') {
          wsSend({ t: 'sit', machineId: machineId, recruiting: !!recruitWanted[machineId] });
          if (specAllowWanted[machineId] === false) wsSend({ t: 'spec_allow', machineId: machineId, on: false });
        }
      },
      stand: function () { if (me && me.machineId) { updateSeat(me.machineId, 'me', false); me.machineId = null; } if (mode === 'ws') wsSend({ t: 'stand' }); },
      setRecruiting: function (machineId, onFlag) {
        var s = seats[machineId]; if (!s) return;
        recruitWanted[machineId] = !!onFlag;
        s.status = onFlag ? 'recruiting' : (s.occupants.length ? 'playing' : 'empty');
        emit('seat', { machineId: machineId, status: s.status, occupants: s.occupants.slice() });
        // サーバーは sit メッセージの recruiting フラグで募集状態を切り替える
        if (mode === 'ws' && me && me.machineId === machineId) wsSend({ t: 'sit', machineId: machineId, recruiting: !!onFlag });
      },
      spectate: function (machineId) {
        if (mode === 'ws') {
          if (machineId) wsSend({ t: 'spectate', machineId: machineId });
          else if (spectating) wsSend({ t: 'spectate', machineId: spectating, on: false });
          spectating = machineId;
          return;
        }
        spectating = machineId;
        /* ローカルモード: 実プレイヤーがいないため観戦フィードは流れない
           （NPC観戦は arcade_npcplay の実プレイシミュレーション担当）。 */
      },
      spectating: function () { return spectating; },
      /* プレイ状態を観戦者へ中継する（着席中の台のみサーバーが通す）。
         payload に hidden 系キーを入れないこと（サーバーでも落とす）。 */
      sendGameState: function (machineId, payload) {
        if (mode === 'ws' && machineId) wsSend({ t: 'game_state', machineId: machineId, payload: payload || {} });
      },
      /* 観戦ON/OFF（プレイヤー切替・デフォルトON）。OFFの間サーバーは
         状態中継を止め、観戦者へ spec_off を知らせる。 */
      setSpecAllow: function (machineId, onFlag) {
        specAllowWanted[machineId] = !!onFlag;
        if (mode === 'ws') wsSend({ t: 'spec_allow', machineId: machineId, on: !!onFlag });
      },
      ping: function () { if (mode === 'ws') wsSend({ t: 'ping', ts: Date.now() }); },
      /* ── その場対戦マッチング（ws モードのみ実働） ──
         requestMatch: 相手へ申込。queue=true は乱入（次のゲームから）。
         応答・結果は match_req / match_go / match_wait / match_queued /
         match_declined / match_cancelled / match_error イベントで届く。 */
      requestMatch: function (toId, machineId, queue) {
        if (mode === 'ws') {
          if (isNpcId(toId)) return; // オンラインではNPC対戦は無い
          wsSend({ t: 'match_req', to: toId, machineId: machineId, queue: !!queue }); return;
        }
        if (players[toId] && players[toId].npc) {
          setTimeout(function () {
            emit('match_go', { machineId: machineId, session: 'npc-' + Date.now().toString(36), role: 'host' });
          }, 900);
        }
      },
      respondMatch: function (toId, accept) {
        if (mode === 'ws') wsSend({ t: 'match_res', to: toId, accept: !!accept });
      },
      myServerId: function () { return myServerId; },
      /* 入退出ログの取得。結果は 'log' イベント {entries:[{ts,name,kind}]}
         （新しい順）で届く。サーバーに保存されるので、自分が不在の間の
         出入りも後から見られる。 */
      getLog: function () {
        if (mode === 'ws') { wsSend({ t: 'get_log' }); return; }
        emit('log', { entries: [{ ts: Date.now(), name: me.name, kind: 'join' }] });
      },
      /* ── 台戦績（同期アダプタ越し） ── */
      getStats: function (machineId) {
        if (mode === 'ws') {
          // DO SQLite が正本。未取得なら要求だけ出し、応答(stats)でパネルが再描画される
          if (!serverStats[machineId]) { serverStats[machineId] = { plays: 0, holder: null, today: { day: todayStr(), list: [] } }; wsSend({ t: 'get_stats', machineId: machineId }); }
          return serverStats[machineId];
        }
        return normStats(stats, machineId);
      },
      recordPlay: function (machineId, canRecord) {
        var st = normStats(stats, machineId); st.plays++; saveStats(stats);
        emit('stats', { machineId: machineId, stats: st });
        return st;
      },
      recordScore: function (machineId, name, score, canRecord) {
        if (!canRecord) return normStats(stats, machineId); // ゲストは戦績に残らない
        var st = normStats(stats, machineId);
        if (!st.holder || score > st.holder.score) st.holder = { name: name, score: score };
        st.today.list.push({ name: name, score: score });
        st.today.list.sort(function (a, b) { return b.score - a.score; });
        st.today.list = st.today.list.slice(0, 10);
        saveStats(stats);
        if (mode === 'ws') wsSend({ t: 'record_score', machineId: machineId, name: name, score: score });
        emit('stats', { machineId: machineId, stats: st });
        return st;
      },
    };
    return api;
  }

  window.PWArcadeNet = { create: createAdapter, WORKER_URL: WORKER_URL };
})();
