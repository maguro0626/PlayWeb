// PlayWeb 仮想ゲームセンター - FloorDO (Durable Object)
//
// 1フロア = 1インスタンス。担当:
// - 参加/退出管理 (プレイヤーID・名前・アバター番号パーツ・状態アイコン)
// - 位置中継 (視界内フィルタ + スロットル)
// - 台の席状態 (empty | playing | recruiting) と着席/観戦
// - スタンプ中継 (連打クールダウン)
// - 台戦績の SQLite 保存 (ハイスコア保持者・今日のランキング・総プレイ回数)
//
// 無料枠対策:
// - WebSocket Hibernation API (ctx.acceptWebSocket) を使う。
// 接続中でもメッセージが無い間は DO が休止でき、duration 課金
// (Free 枠の上限消費) を抑えられる。通常の addEventListener 方式は使わない。
// - プレイヤー情報は WebSocket の attachment に保存する。
// 休止から復帰しても ctx.getWebSockets() + deserializeAttachment() で
// 復元できるため、メモリ上の Map だけに依存しない。
//
// プロトコル (JSON, README.md と一致):
// 受信: join / move / sit / stand / spectate / stamp /
// record_score / get_stats / ping
// 配信: snapshot / pos / seat / stamp / stats / full / pong

const CAPACITY = 30; // 1フロア定員
const VIEW_RADIUS = 900; // 視界半径 (ワールド座標)。これより遠い相手の位置は配信しない
const MOVE_BROADCAST_INTERVAL_MS = 200; // 位置配信は最大 5回/秒/人 に間引く
const STAMP_COOLDOWN_MS = 1500; // スタンプ連打クールダウン (1.5秒/人)
const MAX_SEATS_PER_MACHINE = 4; // 対戦台2席・協力台4席を想定した上限
const MAX_SPECTATORS_PER_MACHINE = 10; // 観戦は1台10人まで
const NAME_MAX_LEN = 24;
const MACHINE_ID_MAX_LEN = 64;

// ---------------------------------------------------------------------------
// ユーティリティ
// ---------------------------------------------------------------------------

function clampStr(value, maxLen) {
if (typeof value!== "string") return "";
return value.slice(0, maxLen);
}

function finiteOr(value, fallback) {
const n = Number(value);
return Number.isFinite(n)? n: fallback;
}

function distance(ax, ay, bx, by) {
const dx = ax - bx;
const dy = ay - by;
return Math.sqrt(dx * dx + dy * dy);
}

/** JST (Asia/Tokyo) の YYYY-MM-DD を返す。daily_ranking の day キー用。 */
function todayJst() {
// UTC+9 固定で十分 (JST は DST なし)
return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
* 観戦中継用サニタイザ。
*
*
* 観戦者には「プレイヤー本人に見えている情報」だけを中継する。
* 麻雀の他家の手牌など、本人にも見えていない隠し情報はサーバ側で落とす。
* 具体的には、ゲーム状態オブジェクト中の `hidden` フィールドと、
* キー名が `hidden` で始まる / `_hidden` で終わるフィールドを再帰的に除去して
* から spectate 中継する。ゲーム側は秘匿したい情報を必ず hidden 配下に
* 入れる規約とする (クライアント側のマスクに頼らない)。
*/
function stripHidden(value) {
if (Array.isArray(value)) return value.map(stripHidden);
if (value && typeof value === "object") {
const out = {};
for (const [key, v] of Object.entries(value)) {
if (key === "hidden" || key.startsWith("hidden") || key.endsWith("_hidden")) {
continue;
}
out[key] = stripHidden(v);
}
return out;
}
return value;
}

/** アバターは「番号パーツの組み合わせ」だけを同期する (画像そのものは送らない)。 */
function sanitizeAvatar(avatar) {
const src = avatar && typeof avatar === "object"? avatar: {};
const out = {};
for (const [key, v] of Object.entries(src)) {
if (Object.keys(out).length >= 16) break;
const n = Number(v);
if (Number.isFinite(n)) out[clampStr(key, 16)] = Math.trunc(n);
}
return out;
}

function publicPlayer(att) {
return {
id: att.id,
name: att.name,
avatar: att.avatar?? {},
icon: att.icon?? "idle", // 状態アイコン: idle | playing | recruiting 等
x: att.x?? 0,
y: att.y?? 0,
machineId: att.machineId?? null,
spectating: att.spectating?? null,
};
}

// ---------------------------------------------------------------------------
// FloorDO
// ---------------------------------------------------------------------------

export class FloorDO {
/**
* @param {DurableObjectState} ctx
* @param {object} env
*/
constructor(ctx, env) {
this.ctx = ctx;
this.env = env;
this.floor = 1;
/** @type {Map<string, {seats: (string|null)[], status: string, spectators: string[]}>} */
this.machines = new Map();
// 位置配信スロットル: playerId -> 最終配信時刻 (ms)
this.lastMoveBroadcastAt = new Map();
// スタンプクールダウン: playerId -> 最終送信時刻 (ms)
this.lastStampAt = new Map();

this.ctx.blockConcurrencyWhile(async () => {
// 台戦績テーブル (SQLite storage backend)
this.ctx.storage.sql.exec(`
CREATE TABLE IF NOT EXISTS machine_stats (
machine_id TEXT PRIMARY KEY,
holder_name TEXT NOT NULL DEFAULT '',
high_score INTEGER NOT NULL DEFAULT 0,
plays INTEGER NOT NULL DEFAULT 0
);
`);
this.ctx.storage.sql.exec(`
CREATE TABLE IF NOT EXISTS daily_ranking (
machine_id TEXT NOT NULL,
day TEXT NOT NULL,
name TEXT NOT NULL,
score INTEGER NOT NULL DEFAULT 0,
PRIMARY KEY (machine_id, day, name)
);
`);
// 席状態は再起動後も残すためストレージから復元する
const saved = await this.ctx.storage.get("machines_v1");
if (saved && typeof saved === "object") {
for (const [machineId, m] of Object.entries(saved)) {
this.machines.set(machineId, {
seats: Array.isArray(m.seats)? m.seats: [],
status: typeof m.status === "string"? m.status: "empty",
spectators: Array.isArray(m.spectators)? m.spectators: [],
});
}
}
});
}

// --- 接続管理 -----------------------------------------------------------

async fetch(request) {
const upgrade = request.headers.get("Upgrade");
if (!upgrade || upgrade.toLowerCase()!== "websocket") {
return new Response("Expected WebSocket upgrade", { status: 426});
}
this.floor = finiteOr(request.headers.get("X-Floor-Number"), 1);

const pair = new WebSocketPair();
const [client, server] = Object.values(pair);

// Hibernation API: addEventListener ではなく acceptWebSocket で受け付ける
this.ctx.acceptWebSocket(server);
server.serializeAttachment({
joined: false,
id: null,
name: "",
avatar: {},
icon: "idle",
x: 0,
y: 0,
machineId: null,
spectating: null,
});

return new Response(null, { status: 101, webSocket: client});
}

/** 現在接続中の (join 済み) プレイヤー一覧を attachment から復元する。 */
listPlayers() {
const players = [];
for (const ws of this.ctx.getWebSockets()) {
const att = safeAttachment(ws);
if (att?.joined && att.id) players.push({ ws, att});
}
return players;
}

send(ws, obj) {
try {
ws.send(JSON.stringify(obj));
} catch {
// 切断済みソケットへの送信失敗は無視する
}
}

broadcast(obj, exceptWs = null) {
for (const { ws} of this.listPlayers()) {
if (ws!== exceptWs) this.send(ws, obj);
}
}

// --- WebSocket ハンドラ (Hibernation API) --------------------------------

async webSocketMessage(ws, message) {
let msg;
try {
msg = JSON.parse(typeof message === "string"? message: "");
} catch {
return; // JSON でないメッセージは破棄
}
if (!msg || typeof msg.t!== "string") return;

const att = safeAttachment(ws)?? { joined: false};

switch (msg.t) {
case "ping":
this.send(ws, { t: "pong", ts: finiteOr(msg.ts, Date.now())});
break;
case "join":
this.handleJoin(ws, att, msg);
break;
case "move":
if (att.joined) this.handleMove(ws, att, msg);
break;
case "sit":
if (att.joined) this.handleSit(ws, att, msg);
break;
case "stand":
if (att.joined) this.handleStand(ws, att);
break;
case "spectate":
if (att.joined) this.handleSpectate(ws, att, msg);
break;
case "stamp":
if (att.joined) this.handleStamp(ws, att, msg);
break;
case "record_score":
if (att.joined) this.handleRecordScore(ws, att, msg);
break;
case "get_stats":
this.handleGetStats(ws, msg);
break;
default:
break; // 未知のタイプは無視
}
}

async webSocketClose(ws) {
const att = safeAttachment(ws);
if (att?.joined && att.id) {
// 座っていた席・観戦枠を解放する
this.leaveMachine(att);
this.lastMoveBroadcastAt.delete(att.id);
this.lastStampAt.delete(att.id);
this.broadcast({ t: "pos", id: att.id, gone: true}, ws);
}
}

async webSocketError(ws) {
try {
ws.close(1011, "WebSocket error");
} catch {
// 既に閉じている場合は無視
}
}

// --- 各メッセージ処理 ------------------------------------------------------

handleJoin(ws, att, msg) {
// 定員チェック: 満員時は次フロアを案内して切断する
const current = this.listPlayers().filter((p) => p.ws!== ws).length;
if (!att.joined && current >= CAPACITY) {
this.send(ws, { t: "full", floor: this.floor, suggestFloor: this.floor + 1});
try {
ws.close(1013, "Floor is full"); // 1013 = Try Again Later
} catch {
// 無視
}
return;
}

const next = {
...att,
joined: true,
id: clampStr(String(msg.id?? ""), 64) || crypto.randomUUID(),
name: clampStr(msg.name?? "", NAME_MAX_LEN) || "ゲスト",
avatar: sanitizeAvatar(msg.avatar),
icon: clampStr(msg.icon?? "idle", 32) || "idle",
x: finiteOr(msg.x, 0),
y: finiteOr(msg.y, 0),
};
ws.serializeAttachment(next);

// 本人へスナップショット (自分以外のプレイヤー + 全台の席状態)
const others = this.listPlayers()
.filter((p) => p.ws!== ws)
.map((p) => publicPlayer(p.att));
this.send(ws, {
t: "snapshot",
floor: this.floor,
capacity: CAPACITY,
you: next.id,
players: others,
machines: this.machinesSnapshot(),
});

// 他の全員へ参加を位置情報として通知
this.broadcast({ t: "pos",...publicPlayer(next)}, ws);
}

handleMove(ws, att, msg) {
const next = {
...att,
x: finiteOr(msg.x, att.x?? 0),
y: finiteOr(msg.y, att.y?? 0),
icon: msg.icon? clampStr(msg.icon, 32): att.icon,
};
ws.serializeAttachment(next);

// スロットル: 配信は最大 5回/秒/人。受信自体は随時受け付け、
// 自分の最新座標 (attachment) は常に更新しておく。
const now = Date.now();
const last = this.lastMoveBroadcastAt.get(next.id)?? 0;
if (now - last < MOVE_BROADCAST_INTERVAL_MS) return;
this.lastMoveBroadcastAt.set(next.id, now);

// 視界内フィルタ: 送信者から VIEW_RADIUS 以内の相手にだけ届ける
const payload = { t: "pos",...publicPlayer(next)};
for (const p of this.listPlayers()) {
if (p.ws === ws) continue;
if (distance(next.x, next.y, p.att.x?? 0, p.att.y?? 0) <= VIEW_RADIUS) {
this.send(p.ws, payload);
}
}
}

getOrCreateMachine(machineId) {
let m = this.machines.get(machineId);
if (!m) {
m = { seats: [], status: "empty", spectators: []};
this.machines.set(machineId, m);
}
return m;
}

machinesSnapshot() {
const out = {};
for (const [machineId, m] of this.machines.entries()) {
out[machineId] = { seats: [...m.seats], status: m.status, spectators: [...m.spectators]};
}
return out;
}

async persistMachines() {
await this.ctx.storage.put("machines_v1", this.machinesSnapshot());
}

refreshMachineStatus(m) {
const occupied = m.seats.filter(Boolean).length;
if (occupied === 0) m.status = "empty";
else if (m.status === "empty") m.status = "playing";
// recruiting は sit 時に明示された場合のみ。stand では playing に戻す
if (occupied > 0 && m.status!== "recruiting") m.status = "playing";
}

broadcastSeat(machineId) {
const m = this.machines.get(machineId);
if (!m) return;
this.broadcast({
t: "seat",
machineId,
seats: [...m.seats],
status: m.status,
spectators: [...m.spectators],
});
}

/** プレイヤーが座っている席と観戦枠をすべて外し、関係する台を配信する。 */
leaveMachine(att) {
const touched = new Set();
for (const [machineId, m] of this.machines.entries()) {
const before = JSON.stringify(m);
m.seats = m.seats.map((s) => (s === att.id? null: s));
m.spectators = m.spectators.filter((s) => s!== att.id);
this.refreshMachineStatus(m);
if (JSON.stringify(m)!== before) touched.add(machineId);
}
att.machineId = null;
att.spectating = null;
for (const machineId of touched) this.broadcastSeat(machineId);
if (touched.size > 0) void this.persistMachines();
}

handleSit(ws, att, msg) {
const machineId = clampStr(String(msg.machineId?? ""), MACHINE_ID_MAX_LEN);
if (!machineId) return;

// 既に別の台に座っている/観戦している場合は先に抜ける
if (att.machineId!== machineId || att.spectating) this.leaveMachine(att);

const m = this.getOrCreateMachine(machineId);
let seatIdx = m.seats.indexOf(att.id);
if (seatIdx === -1) {
seatIdx = m.seats.indexOf(null);
if (seatIdx === -1) {
if (m.seats.length >= MAX_SEATS_PER_MACHINE) return; // 満席
m.seats.push(att.id);
seatIdx = m.seats.length - 1;
} else {
m.seats[seatIdx] = att.id;
}
}
// 対戦相手を募集したい場合は sit に recruiting: true を付ける
m.status = msg.recruiting? "recruiting": "playing";

const next = {...att, machineId, spectating: null, icon: "playing"};
ws.serializeAttachment(next);
this.broadcastSeat(machineId);
void this.persistMachines();
}

handleStand(ws, att) {
this.leaveMachine(att);
ws.serializeAttachment({...att, machineId: null, spectating: null, icon: "idle"});
}

handleSpectate(ws, att, msg) {
const machineId = clampStr(String(msg.machineId?? ""), MACHINE_ID_MAX_LEN);
if (!machineId) return;

// spectate: false で観戦終了
if (msg.on === false) {
this.leaveMachine({...att});
ws.serializeAttachment({...att, spectating: null});
return;
}

if (att.machineId || att.spectating!== machineId) this.leaveMachine(att);

const m = this.getOrCreateMachine(machineId);
if (!m.spectators.includes(att.id)) {
if (m.spectators.length >= MAX_SPECTATORS_PER_MACHINE) return; // 観戦満員
m.spectators.push(att.id);
}
ws.serializeAttachment({...att, spectating: machineId});

// 観戦開始時に現在のゲーム状態を中継する場合は、
// 必ず stripHidden() を通し、`hidden` 配下の情報 (他家の手牌など
// プレイ本人にも見えていない情報) を落としてから送ること。
// フェーズ1ではゲーム状態そのものの中継は未実装で、席状態のみ返す。
// 将来 state 中継を追加する際はこの場所で stripHidden(msg.state) を使う。
this.broadcastSeat(machineId);
void this.persistMachines();
}

handleStamp(ws, att, msg) {
const now = Date.now();
const last = this.lastStampAt.get(att.id)?? 0;
if (now - last < STAMP_COOLDOWN_MS) return; // クールダウン中は破棄
this.lastStampAt.set(att.id, now);

this.broadcast({
t: "stamp",
id: att.id,
name: att.name,
stamp: clampStr(String(msg.stamp?? msg.stampId?? ""), 32),
ts: now,
});
}

// --- 台戦績 (SQLite) -------------------------------------------------------

queryStats(machineId) {
const statRows = this.ctx.storage.sql
.exec(
"SELECT holder_name, high_score, plays FROM machine_stats WHERE machine_id =?",
machineId,
)
.toArray();
const day = todayJst();
const rankingRows = this.ctx.storage.sql
.exec(
"SELECT name, score FROM daily_ranking WHERE machine_id =? AND day =? ORDER BY score DESC LIMIT 10",
machineId,
day,
)
.toArray();
const s = statRows[0]?? { holder_name: "", high_score: 0, plays: 0};
return {
t: "stats",
machineId,
holderName: s.holder_name,
highScore: s.high_score,
plays: s.plays,
day,
daily: rankingRows.map((r) => ({ name: r.name, score: r.score})),
};
}

handleRecordScore(ws, att, msg) {
const machineId = clampStr(String(msg.machineId?? ""), MACHINE_ID_MAX_LEN);
if (!machineId) return;
const score = Math.max(0, Math.trunc(finiteOr(msg.score, 0)));
const name = clampStr(msg.name?? att.name?? "", NAME_MAX_LEN) || "ゲスト";
const day = todayJst();
const sql = this.ctx.storage.sql;

// 通算: プレイ回数 +1、ハイスコアを超えたら保持者 (台のヌシ) を更新
sql.exec(
`INSERT INTO machine_stats (machine_id, holder_name, high_score, plays)
VALUES (?,?,?, 1)
ON CONFLICT(machine_id) DO UPDATE SET
plays = plays + 1,
holder_name = CASE WHEN excluded.high_score > high_score THEN excluded.holder_name ELSE holder_name END,
high_score = MAX(high_score, excluded.high_score)`,
machineId,
name,
score,
);

// 今日のランキング: 同一プレイヤーは自己ベストのみ残す
sql.exec(
`INSERT INTO daily_ranking (machine_id, day, name, score)
VALUES (?,?,?,?)
ON CONFLICT(machine_id, day, name) DO UPDATE SET
score = MAX(score, excluded.score)`,
machineId,
day,
name,
score,
);

// 記録した本人 + 同じ台を見ている人へ最新戦績を返す
// (フェーズ1では簡易にフロア全員へ配信する)
this.broadcast(this.queryStats(machineId));
}

handleGetStats(ws, msg) {
const machineId = clampStr(String(msg.machineId?? ""), MACHINE_ID_MAX_LEN);
if (!machineId) return;
this.send(ws, this.queryStats(machineId));
}
}

function safeAttachment(ws) {
try {
return ws.deserializeAttachment();
} catch {
return null;
}
}
