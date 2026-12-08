/* ============================================================
   PlayWeb 仮想ゲームセンター ― プレゼンスアダプタ
   ------------------------------------------------------------
   フロアの「人がいる感覚」を供給する抽象層。2モード切替式:

   - local モード（デフォルト）: NPC客だけのローカルシミュレーション。
     サーバー無しでフロアが完全に動作する。
   - ws モード: Cloudflare Workers + Durable Objects（FloorDO）に
     WebSocket 接続する。window.PW_ARCADE_WORKER_URL に
     wss://... の URL を設定すると自動でこちらになる。
     未設定なら local モード（フェーズ1の既定）。

   プロトコル（ws モード。cloudflare/README.md と一致させる）:
     送信 {t:'join'|'move'|'sit'|'stand'|'spectate'|'stamp'|
           'record_score'|'get_stats'|'ping'}
     受信 {t:'snapshot'|'pos'|'seat'|'stamp'|'stats'|'full'|'pong'}

   観戦は「映像」ではなく操作・状態の中継が原則。spectate イベントは
   {machineId, kind, payload} を運ぶ。payload に隠し情報（手牌など
   プレイ本人にも見えていない情報）は絶対に含めない（マスク前提）。

   台戦績はこのアダプタ越しに読み書きする。フェーズ1の保存先は
   localStorage（pw_arcade_stats_v1）。フェーズ2で DO の SQLite に
   差し替える場合も、呼び出し側（arcade.html）は変更不要。
   ============================================================ */
(function () {
  'use strict';
  var WORKER_URL = (typeof window !== 'undefined' && window.PW_ARCADE_WORKER_URL) || '';
  var STATS_KEY = 'pw_arcade_stats_v1';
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
    var seats = {};              // machineId -> {status, occupants:[ids]}
    machines.forEach(function (m) { seats[m.id] = { status: 'empty', occupants: [] }; });
    var ws = null, wsFloor = 1, simTimer = null, spectating = null;

    function on(evt, cb) { (listeners[evt] = listeners[evt] || []).push(cb); }
    function emit(evt, data) { (listeners[evt] || []).slice().forEach(function (cb) { try { cb(data); } catch (e) {} }); }

    /* ---------- ローカルシミュレーション（NPC） ---------- */
    var npcs = [];
    function spawnNPCs() {
      var A = window.PW_ARCADE_AVATAR;
      var n = 5 + Math.floor(Math.random() * 4); // 5〜8人
      for (var i = 0; i < n; i++) {
        var p = {
          id: 'npc' + i, npc: true,
          name: NPC_NAMES[i % NPC_NAMES.length],
          avatar: { hair: i % 4, body: i % A.npcBodyColors.length, style: i % A.hairStyles.length, npc: true },
          x: 300 + Math.random() * 1900, y: 300 + Math.random() * 900,
          tx: 0, ty: 0, state: 'walk', machineId: null, waitUntil: 0, nextAct: Date.now() + 1000 + Math.random() * 3000,
        };
        p.tx = p.x; p.ty = p.y;
        npcs.push(p); players[p.id] = p;
      }
    }
    function pickTarget(p) {
      // 6割はどこかの台へ、4割はフロア内をうろうろ
      if (Math.random() < 0.6) {
        var m = machines[Math.floor(Math.random() * machines.length)];
        p.tx = m.x + (Math.random() * 60 - 30); p.ty = m.y + 78;
        p.targetMachine = m.id;
      } else {
        p.tx = 120 + Math.random() * 2300; p.ty = 140 + Math.random() * 1180;
        p.targetMachine = null;
      }
      p.state = 'walk';
    }
    function npcTick() {
      var now = Date.now();
      npcs.forEach(function (p) {
        if (p.state === 'sit') {
          if (now > p.waitUntil) {
            // 離席
            if (p.machineId) updateSeat(p.machineId, p.id, false);
            p.machineId = null; p.state = 'idle'; p.nextAct = now + 600 + Math.random() * 1600;
            emit('pos', p);
          } else if (spectating === p.machineId || true) {
            // 着席中はプレイ状態イベントを流す（観戦の試験実装）
            if (Math.random() < 0.06) emitSpectate(p);
          }
          return;
        }
        if (p.state === 'idle') { if (now > p.nextAct) pickTarget(p); return; }
        // walk
        var dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy);
        if (d < 8) {
          if (p.targetMachine && seats[p.targetMachine] && seats[p.targetMachine].occupants.length === 0) {
            p.machineId = p.targetMachine; p.state = 'sit';
            p.x = machines.find(function (m) { return m.id === p.machineId; }).x; p.y = p.y;
            p.waitUntil = now + 9000 + Math.random() * 16000;
            updateSeat(p.machineId, p.id, true);
          } else { p.state = 'idle'; p.nextAct = now + 1200 + Math.random() * 2600; }
          emit('pos', p); return;
        }
        var sp = 150 * 0.12; // 100ms ティック換算
        p.x += dx / d * Math.min(sp, d); p.y += dy / d * Math.min(sp, d);
        emit('pos', p);
        if (Math.random() < 0.004) emit('stamp', { id: p.id, stamp: window.PW_ARCADE_STAMPS[Math.floor(Math.random() * 6)] });
      });
    }
    function emitSpectate(p) {
      var m = machines.find(function (x) { return x.id === p.machineId; });
      if (!m || !m.spectate) return;
      var payload;
      if (m.id === 'slot') {
        var syms = ['🍒', '🔔', '🍋', '⭐', '7️⃣', '🍇'];
        payload = { kind: 'slot', reels: [0, 0, 0].map(function () { return syms[Math.floor(Math.random() * syms.length)]; }),
                    credit: Math.floor(Math.random() * 900) + 50, note: Math.random() < 0.12 ? 'ボーナス確定！' : '回転中…' };
      } else if (m.corner === 'board' || m.corner === 'card') {
        payload = { kind: 'turn', note: p.name + ' が一手打ちました', turn: Math.floor(Math.random() * 60) + 1 };
      } else {
        payload = { kind: 'score', score: Math.floor(Math.random() * 90000) + 1000, note: 'プレイ中…' };
      }
      emit('spectate', { machineId: m.id, from: p.id, payload: payload });
    }
    function updateSeat(machineId, pid, sit) {
      var s = seats[machineId]; if (!s) return;
      if (sit) { if (s.occupants.indexOf(pid) < 0) s.occupants.push(pid); }
      else s.occupants = s.occupants.filter(function (x) { return x !== pid; });
      s.status = s.occupants.length ? 'playing' : 'empty';
      emit('seat', { machineId: machineId, status: s.status, occupants: s.occupants.slice() });
    }

    /* ---------- WebSocket モード ---------- */
    function wsSend(obj) { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(obj)); } catch (e) {} } }
    function connectWS() {
      return new Promise(function (resolve) {
        try { ws = new WebSocket(WORKER_URL + (WORKER_URL.indexOf('?') >= 0 ? '&' : '?') + 'floor=' + wsFloor); }
        catch (e) { mode = 'local'; startLocal(); return resolve(api); }
        ws.onopen = function () {
          wsSend({ t: 'join', name: me.name, avatar: me.avatar });
          resolve(api);
        };
        ws.onmessage = function (ev) {
          var msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
          if (msg.t === 'snapshot') {
            players = {}; (msg.players || []).forEach(function (p) { players[p.id] = p; });
            if (msg.seats) seats = msg.seats;
            emit('snapshot', snapshot());
          } else if (msg.t === 'pos') { if (players[msg.p.id]) Object.assign(players[msg.p.id], msg.p); else players[msg.p.id] = msg.p; emit('pos', msg.p); }
          else if (msg.t === 'seat') { if (seats[msg.machineId]) { seats[msg.machineId].status = msg.status; seats[msg.machineId].occupants = msg.occupants || []; } emit('seat', msg); }
          else if (msg.t === 'stamp') emit('stamp', msg);
          else if (msg.t === 'spectate') emit('spectate', msg);
          else if (msg.t === 'stats') emit('stats', msg);
          else if (msg.t === 'full') { wsFloor = msg.suggestFloor || (wsFloor + 1); emit('full', msg); try { ws.close(); } catch (e) {} connectWS(); }
        };
        ws.onclose = function () { /* フェーズ1: 再接続は手動（画面の再読み込み） */ };
        ws.onerror = function () { try { ws.close(); } catch (e) {} };
      });
    }
    function startLocal() { spawnNPCs(); simTimer = setInterval(npcTick, 100); }

    function snapshot() {
      return { mode: mode, floor: wsFloor, me: me, players: Object.keys(players).map(function (k) { return players[k]; }), seats: seats };
    }

    var api = {
      mode: function () { return mode; },
      on: on,
      connect: function (opts) {
        me = { id: 'me', name: opts.name || 'ゲスト', avatar: opts.avatar || { hair: 0, body: 1, style: 0 },
               x: 1275, y: 1300, state: 'idle', machineId: null, npc: false };
        players.me = me;
        if (mode === 'ws') return connectWS().then(function () { emit('snapshot', snapshot()); return api; });
        startLocal();
        emit('snapshot', snapshot());
        return Promise.resolve(api);
      },
      disconnect: function () { if (simTimer) clearInterval(simTimer); if (ws) try { ws.close(); } catch (e) {} },
      snapshot: snapshot,
      players: function () { return players; },
      /* フロアメンバー一覧（メンバーパネル用データ境界）。
         ローカルモードでは自分＋NPC、ws モードでは実プレイヤーが同じ形で返る。
         state: 'playing'|'walking'|'idle'（着席は seats から解決する） */
      members: function () {
        return Object.keys(players).map(function (k) {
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
      sit: function (machineId) { if (me) me.machineId = machineId; updateSeat(machineId, 'me', true); if (mode === 'ws') wsSend({ t: 'sit', machineId: machineId }); },
      stand: function () { if (me && me.machineId) { updateSeat(me.machineId, 'me', false); me.machineId = null; } if (mode === 'ws') wsSend({ t: 'stand' }); },
      setRecruiting: function (machineId, onFlag) {
        var s = seats[machineId]; if (!s) return;
        s.status = onFlag ? 'recruiting' : (s.occupants.length ? 'playing' : 'empty');
        emit('seat', { machineId: machineId, status: s.status, occupants: s.occupants.slice() });
        if (mode === 'ws') wsSend({ t: 'recruit', machineId: machineId, on: !!onFlag });
      },
      spectate: function (machineId) {
        spectating = machineId;
        if (mode === 'ws') { wsSend({ t: 'spectate', machineId: machineId }); return; }
        /* ローカルモード: 誰も座っていない台を観戦したら、NPC客が
           デモプレイに座る（観戦フィードが必ず流れるようにする試験実装） */
        if (machineId && seats[machineId] && seats[machineId].occupants.length === 0) {
          var m = machines.find(function (x) { return x.id === machineId; });
          var p = npcs.find(function (n) { return n.state !== 'sit'; });
          if (m && p) {
            p.x = m.x; p.y = m.y + 78; p.machineId = machineId; p.state = 'sit';
            p.waitUntil = Date.now() + 25000;
            updateSeat(machineId, p.id, true);
            emit('pos', p);
          }
        }
      },
      /* ── 台戦績（同期アダプタ越し） ── */
      getStats: function (machineId) { return normStats(stats, machineId); },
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
