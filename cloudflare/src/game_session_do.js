// PlayWeb GameSessionDO — 1対戦=1インスタンス (v244, マルチ第0〜1波)
// 役割: 開始バリア / 席管理(切断60秒保持) / スナップショット+イベントログ /
// 観戦購読(途中参加で即追随) / 隠し情報allowlist投影 / 再接続(seq再送) /
// Firebase IDトークン検証(PrayCraftDO方式)。
// 無料枠配慮: 常時tickなし。alarmは席保持期限・バリア期限の最寄り1本だけ。
// 受信はデルタ/バッチ前提で、同一送信者のsnapshotは最小間隔で間引く。
// 権威: reversi はDOが合法手検証する。tetris/汎用は各自ローカル+
// イベント/盤面投影の中継(allowlistで公開フィールドだけ通す)。
// v245 第2波: shogi/majan/uno/daihugou/hanahuda は turn_games.js の
// DO権威エンジン(山札・手札はDOのみ保持、プレイヤー別投影で秘匿遮断、
// 4人台ロビー+CPU補充、切断代打、乱入は次のゲームから)。
// v247 第4波: 音ゲー2本(taiko/starrhythm)を移行。開始バリア+サーバー時刻
// 同期(serverNow)で同時開始、判定バッチ2Hz(snapshot)、選曲同期、
// 観戦は譜面再現(ホスト判定列を観戦側チャートへ適用)。rhythm:true は
// ホスト移譲対象外(選曲ホストが途中で替わると曲が壊れるため)。
// v246 第3波: リアルタイム系12本(suica/blockblast/minesweeper/breakout/
// jump/snake/mofusen/knockback/survivors/rpg/caring/bandstudio)を移行。
// 対戦パズル=各自ローカル+盤面投影、共有世界/協力=ホスト権威+
// スナップショット中継。既存ゲームprotocolは data.p に包んで中継し、
// 秘匿情報(手牌等)を持たないゲームだけを対象とする。ホスト切断時は
// 5秒の復帰猶予後に次席へホスト移譲(host_migrated)する。
import { TURN_CAPACITY, isTurnGame, createTurnGame, projectTurn, actTurn,
         cpuStepTurn, cpuPendingTurn, takeoverTurn } from "./turn_games.js";

const MAX_SEATS = 4;
const MAX_SPECTATORS = 10;
const SEAT_HOLD_MS = 60 * 1000;
const BARRIER_TIMEOUT_MS = 30 * 1000;
const LOG_KEEP = 200;
const SNAP_MIN_INTERVAL_MS = 90; // 約11Hz上限(デルタ前提)
const FIREBASE_PROJECT = "playweb-cfbc5";
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

let jwksCache = { keys: null, at: 0 };
async function getJwks() {
  if (jwksCache.keys && Date.now() - jwksCache.at < 3600 * 1000) return jwksCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error("jwks fetch failed");
  const data = await res.json();
  jwksCache = { keys: data.keys || [], at: Date.now() };
  return jwksCache.keys;
}
function b64urlToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function verifyIdToken(token) {
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  let header, payload;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  } catch { return null; }
  if (header.alg !== "RS256") return null;
  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < now - 60) return null;
  if (payload.aud !== FIREBASE_PROJECT) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT}`) return null;
  if (!payload.sub || typeof payload.sub !== "string") return null;
  const keys = await getJwks();
  const jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", key, b64urlToBytes(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1]));
  return ok ? payload.sub : null;
}

const clampStr = (v, n) => typeof v === "string" ? v.slice(0, n) : "";
const isObj = v => v && typeof v === "object" && !Array.isArray(v);

// allowlist投影: ゲームごとに「送ってよい公開フィールド」だけ通す。
// 未登録ゲームは汎用allowlist(score/note等)。hidden系は原理的に通らない。
// リアルタイム系: 容量と方式。coop=途中参加可(空席があれば即参加)、
// vs=対戦中の新規参加は乱入キュー(次のゲームから)。
const REALTIME = {
  suica: { cap: 2 }, blockblast: { cap: 2 }, minesweeper: { cap: 2 },
  breakout: { cap: 2 }, jump: { cap: 2 }, snake: { cap: 2, fixedHost: true },
  mofusen: { cap: 2 }, knockback: { cap: 2 },
  survivors: { cap: 2, coop: true }, rpg: { cap: 2 },
  caring: { cap: 2, coop: true }, bandstudio: { cap: 2, coop: true },
  taiko: { cap: 2, rhythm: true }, starrhythm: { cap: 2, rhythm: true },
};
const HOST_MIGRATE_MS = 5000;
function capacityOf(game) {
  return TURN_CAPACITY[game] || (REALTIME[game] && REALTIME[game].cap) || 2;
}
const ALLOW = {
  tetris: ["cells", "rows", "score", "lines", "level", "combo", "note", "finished", "winner"],
  reversi: ["board", "turn", "log", "lastMove", "black", "white", "finished", "winner"],
  // ターン制5本はエンジン投影(projectTurn)がallowlistそのもの。snapshot経路は使わない
  shogi: ["turn", "finished", "winner"], majan: ["turn", "finished", "winner"],
  uno: ["turn", "finished", "winner"], daihugou: ["turn", "finished", "winner"],
  hanahuda: ["turn", "finished", "winner"],
  _generic: ["score", "lines", "note", "turn", "finished", "winner", "cells", "board", "rows"],
};
function project(game, data) {
  if (!isObj(data)) return {};
  const out = {};
  // リアルタイム系の既存protocol包み。秘匿情報を持たないゲーム限定で、
  // サイズ上限(64KB)だけをDOで強制する。hidden系キーは落とす。
  if (REALTIME[game] && isObj(data.p)) {
    try {
      const s = JSON.stringify(data.p);
      if (s.length <= 65536) {
        const p = JSON.parse(s);
        for (const k of Object.keys(p))
          if (/^hidden|_hidden$/i.test(k)) delete p[k];
        out.p = p;
      }
    } catch { /* 壊れた包みは捨てる */ }
  }
  const keys = ALLOW[game] || ALLOW._generic;
  for (const k of keys) {
    if (!(k in data)) continue;
    const v = data[k];
    // サイズ暴走防止: 文字列/配列の上限
    if (typeof v === "string" && v.length > 4096) continue;
    if (Array.isArray(v) && v.length > 512) continue;
    out[k] = v;
  }
  if (typeof data.score === "number") out.score = data.score;
  if (data.finished) out.finished = true;
  return out;
}

// ---- reversi 権威ルール (BLACK=1, WHITE=2) ----
function revInitial() {
  const b = new Array(64).fill(0);
  b[27] = 2; b[28] = 1; b[35] = 1; b[36] = 2;
  return b;
}
function revFlips(board, i, color) {
  if (board[i] !== 0) return null;
  const r = i >> 3, c = i & 7, opp = color === 1 ? 2 : 1, flips = [];
  for (const [dr, dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
    const line = [];
    let rr = r + dr, cc = c + dc;
    while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && board[rr * 8 + cc] === opp) {
      line.push(rr * 8 + cc); rr += dr; cc += dc;
    }
    if (line.length && rr >= 0 && rr < 8 && cc >= 0 && cc < 8 && board[rr * 8 + cc] === color)
      flips.push(...line);
  }
  return flips.length ? flips : null;
}
function revHasMove(board, color) {
  for (let i = 0; i < 64; i++) if (revFlips(board, i, color)) return true;
  return false;
}
function revState(s) {
  let black = 0, white = 0;
  for (const v of s.board) { if (v === 1) black++; else if (v === 2) white++; }
  return { board: s.board.slice(), turn: s.turn, log: s.log.slice(-80),
           lastMove: s.lastMove, black, white,
           finished: s.finished, winner: s.winner };
}

export class GameSessionDO {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env;
    // 休止を起こさない自動ping応答(ハートビート)
    try {
      if (ctx.setWebSocketAutoResponse && typeof WebSocketRequestResponsePair !== "undefined") {
        ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
      }
    } catch { /* ローカルシム等では未対応でもよい */ }
    this.game = null; this.machineId = null;
    this.phase = "waiting"; // waiting | playing | finished
    this.round = 1; this.seq = 0;
    this.seats = []; // {id,uid,name,ready,connected,holdUntil,rematch}
    this.spectators = new Map(); // id -> {name}
    this.specOff = false;
    this.snapshot = null; // {from, data, seq, ts} 公開投影の最新
    this.snapBySeat = {}; // seatIdx -> data (tetris両盤面)
    this.log = []; // {seq, from, kind, data, ts}
    this.rev = null;
    this.turn = null; // ターン制DO権威エンジンの状態(秘匿情報を含む。投影なしで送らない)
    this.queued = []; // 乱入キュー(次のゲームから参加)
    this.hostStart = false; // 4人台: ホストの開始ボタン(CPU補充)
    this.hostSeat = 0; // ホスト権威系の現在のホスト席(移譲で変わる)
    this.migrateAt = 0; // ホスト切断時の移譲期限(復帰猶予)
    this.barrierDeadline = 0;
    this.lastSnapAt = new Map();
    this.ctx.blockConcurrencyWhile(async () => {
      try {
        const saved = await this.ctx.storage.get("session_v1");
        if (saved && typeof saved === "object") {
          this.game = saved.game || null; this.machineId = saved.machineId || null;
          this.phase = saved.phase || "waiting"; this.round = saved.round || 1;
          this.seq = saved.seq || 0; this.seats = Array.isArray(saved.seats) ? saved.seats : [];
          this.snapshot = saved.snapshot || null; this.snapBySeat = saved.snapBySeat || {};
          this.log = Array.isArray(saved.log) ? saved.log.slice(-LOG_KEEP) : [];
          this.rev = saved.rev || null; this.specOff = !!saved.specOff;
          this.turn = saved.turn || null; this.queued = Array.isArray(saved.queued) ? saved.queued : [];
          this.hostSeat = saved.hostSeat | 0;
          this.migrateAt = saved.migrateAt || 0;
          this.barrierDeadline = saved.barrierDeadline || 0;
          this.hostStart = !!saved.hostStart;
          // Hibernation keeps sockets alive. Rebuild volatile membership from attachments.
          for (const s of this.seats) if (s) s.connected = false;
          for (const { att } of this.listSockets()) {
            if (att.spectator) this.spectators.set(att.id, { name: att.name });
            else if (this.seats[att.seat]?.id === att.id) {
              this.seats[att.seat].connected = true;
              this.seats[att.seat].holdUntil = 0;
            }
          }
        }
      } catch { /* 復元失敗時は新規 */ }
    });
  }

  async persist() {
    try {
      await this.ctx.storage.put("session_v1", {
        game: this.game, machineId: this.machineId, phase: this.phase,
        round: this.round, seq: this.seq, seats: this.seats,
        snapshot: this.snapshot, snapBySeat: this.snapBySeat,
        log: this.log.slice(-LOG_KEEP), rev: this.rev, specOff: this.specOff,
        turn: this.turn, queued: this.queued, hostSeat: this.hostSeat,
        migrateAt: this.migrateAt, barrierDeadline: this.barrierDeadline, hostStart: this.hostStart,
      });
    } catch { /* 保存失敗で対戦を止めない */ }
  }

  async fetch(request) {
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade.toLowerCase() !== "websocket")
      return new Response("Expected WebSocket upgrade", { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const local = this.env.PW_LOCAL_PLAY === "1" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(new URL(request.url).hostname);
    server.serializeAttachment({ local, joined: false, id: null, seat: -1, spectator: false });
    return new Response(null, { status: 101, webSocket: client });
  }

  listSockets() {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      let att = null;
      try { att = ws.deserializeAttachment(); } catch { /* ignore */ }
      if (att && att.joined) out.push({ ws, att });
    }
    return out;
  }
  send(ws, obj) { try { ws.send(JSON.stringify(obj)); } catch { /* ignore */ } }
  broadcast(obj, exceptWs = null) {
    // Only membership/control messages can reach a paused spectator.
    const control = ["presence", "spec_off", "barrier_timeout"].includes(obj.t);
    for (const { ws, att } of this.listSockets()) {
      if (ws === exceptWs || (att.spectator && this.specOff && !control)) continue;
      this.send(ws, obj);
    }
  }
  publicSeats() {
    return this.seats.map((s, i) => s ? {
      seat: i, name: s.name, ready: !!s.ready, connected: !!s.connected,
      held: !s.connected && s.holdUntil > Date.now(),
    } : null);
  }
  presence() {
    return { t: "presence", phase: this.phase, round: this.round,
             seats: this.publicSeats(), spectators: this.spectators.size,
             specOff: this.specOff, queued: this.queued.length, serverNow: Date.now(),
             hostSeat: this.hostSeat, capacity: capacityOf(this.game) };
  }
  currentSnapshot() {
    if (this.game === "reversi" && this.rev) return revState(this.rev);
    if (isTurnGame(this.game) && this.turn) return projectTurn(this.turn, -1);
    return this.snapshot ? this.snapshot.data : null;
  }
  // プレイヤー別投影。観戦者は公開情報のみ(手牌は原理的に送られない)
  snapshotFor(seat, spectator) {
    if (isTurnGame(this.game) && this.turn)
      return projectTurn(this.turn, spectator ? -1 : seat);
    return this.currentSnapshot();
  }
  broadcastTurnState(fromSeat) {
    const entry = { seq: ++this.seq };
    for (const p of this.listSockets()) {
      if (p.att.spectator && this.specOff) continue;
      this.send(p.ws, { t: "state", seq: entry.seq, from: fromSeat,
                        snapshot: this.snapshotFor(p.att.seat, p.att.spectator) });
    }
    if (this.turn && this.turn.phase === "finished" && this.phase !== "finished") {
      this.phase = "finished";
      this.broadcast({ t: "finished", reason: "normal", winner: this.turn.winner,
                       resultText: this.turn.resultText, round: this.round });
      this.broadcast(this.presence());
    }
    void this.persist();
  }
  // CPU補充・代打の手を進める。麻雀の局終了は人間の「次局へ」を待つ。
  cpuLoop() {
    let guard = 0, advanced = false;
    while (this.turn && this.phase === "playing" && guard++ < 400) {
      if (this.game === "majan" && this.turn.sub === "handEnd") break;
      if (!cpuPendingTurn(this.turn)) break;
      if (!cpuStepTurn(this.turn)) break;
      advanced = true;
    }
    // 連続するCPU手は同一タスクで完結。人間の判断待ちか終局時に1回だけ配信・保存する。
    if (advanced) this.broadcastTurnState(this.turn.turn);
  }

  async scheduleAlarm() {
    let next = 0;
    const now = Date.now();
    for (const s of this.seats)
      if (s && !s.connected && s.holdUntil > now) next = next ? Math.min(next, s.holdUntil) : s.holdUntil;
    if (this.phase === "waiting" && this.barrierDeadline > now)
      next = next ? Math.min(next, this.barrierDeadline) : this.barrierDeadline;
    if (this.migrateAt > now)
      next = next ? Math.min(next, this.migrateAt) : this.migrateAt;
    try {
      if (next) await this.ctx.storage.setAlarm(next);
      else if (this.ctx.storage.deleteAlarm) await this.ctx.storage.deleteAlarm();
    } catch { /* ignore */ }
  }

  async alarm() {
    const now = Date.now();
    let changed = false;
    // ホスト移譲: 復帰猶予を過ぎてもホストが戻らなければ次席へ移す。
    // 旧ホストの席は60秒保持のまま(戻ればゲストとして復帰)。
    if (this.migrateAt && this.migrateAt <= now) {
      this.migrateAt = 0;
      const host = this.seats[this.hostSeat];
      if (this.phase === "playing" && REALTIME[this.game] && !REALTIME[this.game].fixedHost && (!host || !host.connected)) {
        const nextSeat = this.seats.findIndex((s, i) => s && s.connected && i !== this.hostSeat);
        if (nextSeat >= 0) {
          const prev = this.hostSeat;
          this.hostSeat = nextSeat;
          const entry = this.appendLog(-1, "host_migrated", { hostSeat: nextSeat, prevSeat: prev });
          this.broadcast({ t: "host_migrated", seq: entry.seq, hostSeat: nextSeat, prevSeat: prev,
                           snapshot: this.currentSnapshot(), snapBySeat: this.snapBySeat });
          changed = true;
        }
      }
    }
    for (let i = 0; i < this.seats.length; i++) {
      const s = this.seats[i];
      if (s && !s.connected && s.holdUntil && s.holdUntil <= now) {
        // 席保持切れ: ターン制は2人戦=不戦敗/4人戦=CPU代打、その他は不戦敗
        if (this.phase === "playing" && isTurnGame(this.game) && this.turn) {
          takeoverTurn(this.turn, i);
          this.seats[i] = null; changed = true;
          this.broadcastTurnState(i);
          this.cpuLoop();
        } else if (this.phase === "playing" && REALTIME[this.game] && !REALTIME[this.game].fixedHost &&
                   this.seats.some((s2, j) => s2 && s2.connected && j !== i)) {
          // リアルタイム系で相手が残っている場合は対戦を終わらせず席だけ空ける
          // (ホスト移譲済み/協力の途中参加で補充できる)。乱入キューがあれば昇格。
          this.seats[i] = null; changed = true;
          if (this.hostSeat === i) {
            const ns = this.seats.findIndex(s2 => s2 && s2.connected);
            if (ns >= 0) this.hostSeat = ns;
          }
          if (REALTIME[this.game].coop) this.promoteQueued();
        } else if (this.phase === "playing") {
          this.phase = "finished";
          this.broadcast({ t: "finished", reason: "disconnect", loserSeat: i, round: this.round });
          this.seats[i] = null; changed = true;
        } else { this.seats[i] = null; changed = true; }
      }
    }
    if (this.phase === "waiting" && this.barrierDeadline && this.barrierDeadline <= now) {
      // 開始バリア不成立: 無言の待ち画面にせず理由を通知して募集へ戻す
      const filled = this.seats.filter(Boolean).length;
      // 4人台ロビーはホストがCPU補充で開始できるので1人でも待てる
      if (filled < (capacityOf(this.game) > 2 ? 1 : 2)) {
        this.broadcast({ t: "barrier_timeout", reason: "相手が来ませんでした。ゲーセンで募集し直してください" });
        this.barrierDeadline = 0; changed = true;
      }
    }
    if (changed) { this.broadcast(this.presence()); await this.persist(); }
    await this.scheduleAlarm();
  }

  async webSocketMessage(ws, message) {
    let msg;
    try { msg = JSON.parse(typeof message === "string" ? message : ""); } catch { return; }
    if (!msg || typeof msg.t !== "string") return;
    if (msg.t === "ping") { this.send(ws, { t: "pong", ts: msg.ts || Date.now() }); return; }
    let att = null;
    try { att = ws.deserializeAttachment(); } catch { /* ignore */ }
    if (msg.t === "hello") {
      if (!att || att.joined || att.joining) return;
      ws.serializeAttachment({ ...att, joining: true });
      return this.onHello(ws, msg, att.local);
    }
    if (!att || !att.joined) return;
    switch (msg.t) {
      case "ready": return this.onReady(ws, att);
      case "action": return this.onAction(ws, att, msg);
      case "snapshot": return this.onSnapshot(ws, att, msg);
      case "event": return this.onEvent(ws, att, msg);
      case "rematch": return this.onRematch(ws, att);
      case "finish": return this.onFinish(ws, att, msg);
      case "spec_allow": return this.onSpecAllow(ws, att, msg);
      case "leave": return this.onLeave(ws, att);
    }
  }

  async onHello(ws, msg, local) {
    const game = clampStr(msg.game, 32) || "generic";
    const name = clampStr(msg.name, 24) || "ゲスト";
    // 本人確認: Firebase IDトークンがあれば検証してuidを席に紐付ける。
    // Guest spectators remain read-only. Local play requires an explicit Wrangler binding.
    let uid = null;
    if (msg.token) { try { uid = await verifyIdToken(msg.token); } catch { uid = null; } }
    const clientId = clampStr(msg.clientId, 64);
    const identity = uid ? "uid:" + uid : (clientId ? "cid:" + clientId : null);
    const wantSpectate = msg.spectate === true || msg.role === "spectator";
    if (ws.readyState !== 1) return;
    if (!wantSpectate && !uid && !local) {
      this.send(ws, { t: "error", reason: "参加にはログインが必要です" });
      ws.close(4001, "login required");
      return;
    }
    if (!this.game) { this.game = game; this.machineId = clampStr(msg.machineId, 64) || game; }
    if (game !== this.game) { ws.close(4002, "game mismatch"); return; }
    // 乱入: 対戦中/終了後の新規参加者は観戦+次ゲームの席予約になる。
    // 協力系(coop)は空席があれば途中参加OK(スナップショット追随)。
    const existingSeat = identity ? this.seats.findIndex(s => s && s.id === identity) : -1;
    const isCoop = !!(REALTIME[this.game] && REALTIME[this.game].coop);
    const hasFreeSeat = this.seats.filter(Boolean).length < capacityOf(this.game);
    const intrude = !wantSpectate && identity && existingSeat < 0 &&
      this.phase !== "waiting" && !(isCoop && hasFreeSeat && this.phase === "playing");


    if (wantSpectate || !identity || intrude) {
      if (this.spectators.size >= MAX_SPECTATORS && !this.spectators.has(identity || clientId)) {
        this.send(ws, { t: "error", reason: "観戦が満員です" }); return;
      }
      const sid = identity || clientId || ("spec-" + Math.random().toString(36).slice(2));
      if (intrude && !this.queued.some(q => q.id === identity))
        this.queued.push({ id: identity, name });
      this.spectators.set(sid, { name });
      ws.serializeAttachment({ joined: true, id: sid, seat: -1, spectator: true, name, queued: !!intrude });
      this.sendWelcome(ws, -1, true, msg.lastSeq);
      if (intrude) this.send(ws, { t: "queued", reason: "乱入予約しました。次のゲームから参加できます" });
      this.broadcast(this.presence(), ws);
      this.send(ws, { t: "spec_count", n: this.spectators.size });
      if (intrude) await this.persist();
      return;
    }

    // 既存席(再接続)か新規席か。role host=seat0 / guest=seat1 を優先。
    let seatIdx = this.seats.findIndex(s => s && s.id === identity);
    if (seatIdx < 0) {
      const want = msg.role === "host" ? 0 : msg.role === "guest" ? 1 : -1;
      if (want >= 0 && !this.seats[want]) seatIdx = want;
      else seatIdx = this.seats.findIndex(s => !s);
      const maxSeats = capacityOf(this.game);
      if (seatIdx < 0 && this.seats.length < maxSeats) { this.seats.push(null); seatIdx = this.seats.length - 1; }
      if (seatIdx < 0) {
        if (isTurnGame(this.game) || REALTIME[this.game]) { // 満席は乱入キューへ
          if (this.spectators.size >= MAX_SPECTATORS && !this.spectators.has(identity)) {
            this.send(ws, { t: "error", reason: "観戦が満員です" }); return;
          }
          if (!this.queued.some(q => q.id === identity)) this.queued.push({ id: identity, name });
          this.spectators.set(identity, { name });
          ws.serializeAttachment({ joined: true, id: identity, seat: -1, spectator: true, name, queued: true });
          this.sendWelcome(ws, -1, true, msg.lastSeq);
          this.send(ws, { t: "queued", reason: "満席のため乱入予約しました。次のゲームから参加できます" });
          this.broadcast(this.presence(), ws);
          await this.persist();
          return;
        }
        this.send(ws, { t: "error", reason: "席が満員です。観戦で入ってください" }); return;
      }
      this.seats[seatIdx] = { id: identity, uid: uid || null, name, ready: false,
                              connected: true, holdUntil: 0, rematch: false };
    } else {
      const s = this.seats[seatIdx];
      s.connected = true; s.holdUntil = 0; s.name = name;
      if (uid) s.uid = uid;
      if (seatIdx === this.hostSeat) this.migrateAt = 0; // ホスト復帰で移譲取消
    }
    // 同一席の旧接続を畳む
    for (const p of this.listSockets())
      if (p.ws !== ws && p.att.seat === seatIdx) { try { p.ws.close(1000, "replaced"); } catch { /* ignore */ } }
    ws.serializeAttachment({ joined: true, id: identity, seat: seatIdx, spectator: false, name });
    if (this.phase === "waiting" && !this.barrierDeadline)
      this.barrierDeadline = Date.now() + BARRIER_TIMEOUT_MS;
    this.sendWelcome(ws, seatIdx, false, msg.lastSeq);
    this.broadcast(this.presence());
    await this.persist(); await this.scheduleAlarm();
    this.maybeStart();
  }

  sendWelcome(ws, seatIdx, spectator, lastSeq) {
    // 途中参加・再接続: スナップショット即送 + 未受信ログ再送
    // The current projected board supersedes old moves. Never replay a hidden interval.
    const missed = (!spectator && !this.rev && !this.turn && typeof lastSeq === "number" && lastSeq > 0)
      ? this.log.filter(e => e.seq > lastSeq && e.kind !== "start") : [];
    this.send(ws, {
      t: "welcome", game: this.game, machineId: this.machineId,
      seat: seatIdx, spectator, phase: this.phase, round: this.round,
      seq: this.seq, seats: this.publicSeats(),
      spectators: this.spectators.size, specOff: this.specOff,
      queued: this.queued.length, capacity: capacityOf(this.game), hostSeat: this.hostSeat,
      serverNow: Date.now(),
      snapshot: this.specOff && spectator ? null : this.snapshotFor(seatIdx, spectator),
      snapBySeat: this.specOff && spectator ? {} : this.snapBySeat,
      log: missed,
    });
    if (this.specOff && spectator) this.send(ws, { t: "spec_off", on: false });
  }

  onReady(ws, att) {
    if (att.seat < 0 || !this.seats[att.seat]) return;
    this.seats[att.seat].ready = true;
    this.broadcast(this.presence());
    void this.persist();
    this.maybeStart();
  }

  maybeStart() {
    if (this.phase !== "waiting") return;
    const filled = this.seats.filter(Boolean);
    const capacity = capacityOf(this.game);
    if (capacity > 2) {
      // 4人台ロビー: 全員そろうか、ホストの開始ボタン(CPU補充)で開始
      if (!filled.length) return;
      if (!filled.every(s => s.ready && s.connected)) return;
      if (filled.length < capacity && !this.hostStart) return;
    } else {
      if (filled.length < 2) return;
      if (!filled.every(s => s.ready && s.connected)) return;
    }
    this.phase = "playing";
    this.barrierDeadline = 0;
    this.hostStart = false;
    for (const s of this.seats) if (s) s.rematch = false;
    if (this.game === "reversi")
      this.rev = { board: revInitial(), turn: 1, log: [], lastMove: null, finished: false, winner: null };
    if (isTurnGame(this.game)) {
      const humans = [], names = {};
      this.seats.forEach((s, i) => { if (s) { humans.push(i); names[i] = s.name; } });
      this.turn = createTurnGame(this.game, humans, names, this.round);
    }
    this.snapBySeat = {}; this.snapshot = null;
    const seed = (Math.random() * 0xffffffff) >>> 0;
    this.seq++;
    this.log = [];
    this.log.push({ seq: this.seq, from: -1, kind: "start", data: { round: this.round, seed }, ts: Date.now() });
    for (const p of this.listSockets()) {
      if (p.att.spectator && this.specOff) continue;
      this.send(p.ws, { t: "start", round: this.round, seed, startAt: Date.now() + 700,
                        serverNow: Date.now(),
                        seq: this.seq, snapshot: this.snapshotFor(p.att.seat, p.att.spectator) });
    }
    this.broadcast(this.presence());
    void this.persist(); void this.scheduleAlarm();
    if (isTurnGame(this.game)) this.cpuLoop();
  }

  appendLog(from, kind, data) {
    this.seq++;
    const entry = { seq: this.seq, from, kind, data, ts: Date.now() };
    this.log.push(entry);
    if (this.log.length > LOG_KEEP) this.log = this.log.slice(-LOG_KEEP);
    return entry;
  }

  onAction(ws, att, msg) {
    if (att.seat < 0) return;
    const data = isObj(msg.data) ? msg.data : {};
    // reversi: DO権威で合法手検証
    if (this.game === "reversi") return this.onReversiMove(ws, att, data);
    if (isTurnGame(this.game)) {
      if (this.phase === "waiting" && data.kind === "start") {
        if (att.seat !== 0) { this.send(ws, { t: "rejected", reason: "開始できるのはホストだけです" }); return; }
        this.hostStart = true;
        this.maybeStart();
        return;
      }
      if (this.phase !== "playing" || !this.turn) {
        this.send(ws, { t: "rejected", reason: "対局中ではありません", snapshot: this.snapshotFor(att.seat, false) });
        return;
      }
      const r = actTurn(this.turn, att.seat, data);
      if (!r.ok) {
        this.send(ws, { t: "rejected", reason: r.error || "その操作はできません",
                        snapshot: this.snapshotFor(att.seat, false) });
        return;
      }
      this.broadcastTurnState(att.seat);
      this.cpuLoop();
      return;
    }
    const entry = this.appendLog(att.seat, "action", project(this.game, data));
    this.broadcast({ t: "action", seq: entry.seq, from: att.seat, data: entry.data }, ws);
    this.send(ws, { t: "ack", seq: entry.seq });
    void this.persist();
  }

  onReversiMove(ws, att, data) {
    if (this.phase !== "playing" || !this.rev) {
      this.send(ws, { t: "rejected", reason: "対局中ではありません" }); return;
    }
    const color = att.seat === 0 ? 1 : 2;
    const i = data.i | 0;
    if (this.rev.turn !== color || i < 0 || i > 63 || !revFlips(this.rev.board, i, color)) {
      // 不正手: 権威盤面で矯正する
      this.send(ws, { t: "rejected", reason: "その手は打てません", snapshot: revState(this.rev) });
      return;
    }
    const flips = revFlips(this.rev.board, i, color);
    this.rev.board[i] = color;
    for (const f of flips) this.rev.board[f] = color;
    this.rev.log.push([color, i >> 3, i & 7]);
    this.rev.lastMove = [i >> 3, i & 7];
    let next = color === 1 ? 2 : 1;
    if (!revHasMove(this.rev.board, next)) {
      if (!revHasMove(this.rev.board, color)) {
        this.rev.finished = true;
        const st = revState(this.rev);
        this.rev.winner = st.black > st.white ? 1 : st.white > st.black ? 2 : 0;
        this.phase = "finished";
      } else {
        next = color; // パス: 手番は戻る
        this.rev.log.push([next === 1 ? 2 : 1, -1, -1]);
      }
    }
    this.rev.turn = next;
    const entry = { seq: ++this.seq };
    // 全員(着手者含む)へ権威状態。着手者は楽観表示との差分だけ直す
    this.broadcast({ t: "state", seq: entry.seq, from: att.seat, data: { i }, snapshot: revState(this.rev) });
    if (this.phase === "finished")
      this.broadcast({ t: "finished", reason: "normal", winner: this.rev.winner, round: this.round });
    void this.persist();
  }

  onSnapshot(ws, att, msg) {
    if (att.seat < 0) return;
    const now = Date.now();
    const last = this.lastSnapAt.get(att.id) || 0;
    const minInterval = REALTIME[this.game] ? 50 : SNAP_MIN_INTERVAL_MS; // 20Hz上限
    if (now - last < minInterval) return; // デルタ前提の間引き
    this.lastSnapAt.set(att.id, now);
    const data = project(this.game, msg.data);
    let jsonLen = 0;
    try { jsonLen = JSON.stringify(data).length; } catch { return; }
    if (jsonLen > (REALTIME[this.game] ? 65536 : 8192)) return;
    this.seq++;
    this.snapshot = { from: att.seat, data, seq: this.seq, ts: now };
    this.snapBySeat[att.seat] = data;
    if (!this.specOff) {
      // 相手プレイヤー+観戦者へ。送信者本人へは返さない
      for (const p of this.listSockets())
        if (p.ws !== ws) this.send(p.ws, { t: "snapshot", seq: this.seq, from: att.seat, data });
    } else {
      for (const p of this.listSockets())
        if (p.ws !== ws && !p.att.spectator)
          this.send(p.ws, { t: "snapshot", seq: this.seq, from: att.seat, data });
    }
  }

  onEvent(ws, att, msg) {
    if (att.seat < 0) return;
    const kind = clampStr(msg.kind, 32) || "event";
    const data = project(this.game, msg.data);
    // 高頻度入力/進捗はログ・永続化しない(無料枠と書込み保護)。
    // 再接続追随は最新スナップショットが担う。
    const pt = data.p && data.p.t;
    if (pt === "input" || pt === "prog" || pt === "score") {
      this.seq++;
      this.broadcast({ t: "event", seq: this.seq, from: att.seat, kind, data }, ws);
      return;
    }
    // 攻撃等の即時イベントはログに残し再接続で追随できる
    const entry = this.appendLog(att.seat, kind, data);
    this.broadcast({ t: "event", seq: entry.seq, from: att.seat, kind, data }, ws);
    this.send(ws, { t: "ack", seq: entry.seq });
    if (data.finished) this.onFinish(ws, att, { data });
    void this.persist();
  }

  onFinish(ws, att, msg) {
    if (att.seat < 0 || this.phase === "finished") return;
    this.phase = "finished";
    const data = project(this.game, isObj(msg.data) ? msg.data : {});
    const entry = this.appendLog(att.seat, "finished", data);
    this.broadcast({ t: "finished", seq: entry.seq, from: att.seat,
                     reason: "normal", data, round: this.round });
    this.broadcast(this.presence());
    void this.persist();
  }

  onRematch(ws, att) {
    if (att.seat < 0 || !this.seats[att.seat]) return;
    if (this.phase !== "finished") return;
    this.seats[att.seat].rematch = true;
    const filled = this.seats.filter(Boolean);
    this.broadcast({ t: "rematch_vote", from: att.seat,
                     votes: filled.filter(s => s.rematch).length, need: filled.length });
    if (filled.length >= 1 && filled.every(s => s.rematch) &&
        (filled.length >= 2 || capacityOf(this.game) > 2)) {
      // 乱入ローテーション: 満席で乱入キューがある場合、ホスト以外の席を
      // 観戦+キュー末尾へ回し、乱入者を次のゲームへ入れる(勝ち残り方式)。
      const watching = new Set(this.listSockets().filter(p => p.att.spectator).map(p => p.att.id));
      this.queued = this.queued.filter(q => watching.has(q.id));
      if (this.queued.length && filled.length >= capacityOf(this.game)) {
        const evictIdx = this.seats.findIndex((s, i) => s && i !== this.hostSeat);
        if (evictIdx >= 0) {
          const ev = this.seats[evictIdx];
          this.seats[evictIdx] = null;
          this.spectators.set(ev.id, { name: ev.name });
          const sock = this.listSockets().find(p => p.att.id === ev.id && p.att.seat === evictIdx);
          if (sock) {
            sock.ws.serializeAttachment({ joined: true, id: ev.id, seat: -1,
              spectator: true, name: ev.name, queued: true });
            this.send(sock.ws, { t: "rotated",
              reason: "乱入者が入るため観戦に回ります。次の次に参加できます" });
          }
          if (!this.queued.some(q => q.id === ev.id))
            this.queued.push({ id: ev.id, name: ev.name });
        }
      }
      this.promoteQueued();
      this.round++;
      this.phase = "waiting";
      this.hostStart = capacityOf(this.game) > 2; // 再戦はCPU補充で即開始
      for (const s of this.seats) if (s) { s.ready = true; s.rematch = false; }
      this.barrierDeadline = Date.now() + BARRIER_TIMEOUT_MS;
      this.maybeStart();
    }
    void this.persist();
  }

  // 乱入キューを空席へ昇格させる(次のゲームから参加)
  promoteQueued() {
    const capacity = capacityOf(this.game);
    while (this.queued.length) {
      let seatIdx = this.seats.findIndex(s => !s);
      if (seatIdx < 0 && this.seats.length < capacity) { this.seats.push(null); seatIdx = this.seats.length - 1; }
      if (seatIdx < 0) break;
      const q = this.queued.shift();
      const sock = this.listSockets().find(p => p.att.id === q.id && p.att.spectator);
      if (!sock) continue; // 既にいない人は飛ばす
      this.spectators.delete(q.id);
      this.seats[seatIdx] = { id: q.id, uid: null, name: q.name, ready: true,
                              connected: true, holdUntil: 0, rematch: false };
      sock.ws.serializeAttachment({ joined: true, id: q.id, seat: seatIdx, spectator: false, name: q.name });
      this.send(sock.ws, { t: "promoted", seat: seatIdx });
      this.sendWelcome(sock.ws, seatIdx, false, 0);
    }
    this.broadcast(this.presence());
  }

  onSpecAllow(ws, att, msg) {
    if (att.seat < 0) return;
    this.specOff = msg.on === false;
    this.broadcast({ t: "spec_off", on: !this.specOff });
    if (!this.specOff) {
      for (const p of this.listSockets()) if (p.att.spectator) {
        if (isTurnGame(this.game) || this.game === "reversi")
          this.send(p.ws, { t: "state", seq: this.seq, from: -1, snapshot: this.snapshotFor(-1, true) });
        else
          this.send(p.ws, { t: "snapshot", seq: this.seq, from: -1,
                            data: null, snapBySeat: this.snapBySeat });
      }
    }
    this.broadcast(this.presence());
    void this.persist();
  }

  onLeave(ws, att) {
    if (att.seat >= 0 && this.seats[att.seat]) {
      const wasPlaying = this.phase === "playing";
      this.seats[att.seat] = null;
      if (wasPlaying && isTurnGame(this.game) && this.turn) {
        takeoverTurn(this.turn, att.seat);
        this.broadcastTurnState(att.seat);
        this.cpuLoop();
      } else if (wasPlaying) {
        this.phase = "finished";
        this.broadcast({ t: "finished", reason: "leave", loserSeat: att.seat, round: this.round });
      }
    }
    if (att.queued) this.queued = this.queued.filter(q => q.id !== att.id);
    if (att.spectator) this.spectators.delete(att.id);
    this.broadcast(this.presence());
    void this.persist();
  }

  async webSocketClose(ws, code) {
    // Older Workers compatibility dates require the server half of the close handshake.
    try { ws.close(code === 1000 ? code : 1000, "closed"); } catch {}
    let att = null;
    try { att = ws.deserializeAttachment(); } catch { /* ignore */ }
    if (!att || !att.joined) return;
    // 後継接続がある場合はそちらが正
    const replaced = this.listSockets().some(p => p.ws !== ws && p.att.id === att.id && p.att.spectator === att.spectator);
    if (replaced) return;
    if (att.spectator) {
      this.spectators.delete(att.id);
      this.broadcast(this.presence());
      return;
    }
    if (att.seat >= 0 && this.seats[att.seat]?.id === att.id) {
      // 切断=即離席にせず60秒保持。相手・観戦者へ再接続待ち表示
      this.seats[att.seat].connected = false;
      this.seats[att.seat].holdUntil = Date.now() + SEAT_HOLD_MS;
      // 部分的な観戦用データから新ワールドを作らせず、スネークも席保持期限まで復帰を待つ。
      if (this.phase === "playing" && REALTIME[this.game] && !REALTIME[this.game].rhythm &&
          !REALTIME[this.game].fixedHost && att.seat === this.hostSeat)
        this.migrateAt = Date.now() + HOST_MIGRATE_MS;
      this.broadcast(this.presence());
      await this.persist(); await this.scheduleAlarm();
    }
  }
  async webSocketError(ws) { try { ws.close(1011, "error"); } catch { /* ignore */ } }
}
