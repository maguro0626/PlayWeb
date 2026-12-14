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
// record_score / get_stats / ping / frame
// 配信: snapshot / pos / seat / stamp / stats / full / pong /
// spec_count / frame / frame_denied
//
// 観戦「画面共有」: canvas 系ゲームは着席プレイヤーが低fps JPEG フレーム
// (data URL) を {t:'frame'} で送り、DO がその台の観戦者へ中継する。
// 観戦者 (実プレイヤーのみ。NPC 観戦は数えない) の増減時は着席者へ
// {t:'spec_count'} を送り、クライアントは n>0 の間だけキャプチャする。
// フロア全体で同時ストリームは MAX_FRAME_STREAMS 台まで。

const CAPACITY = 30; // 1フロア定員
const VIEW_RADIUS = 900; // 視界半径 (ワールド座標)。これより遠い相手の位置は配信しない
const MOVE_BROADCAST_INTERVAL_MS = 200; // 位置配信は最大 5回/秒/人 に間引く
const STAMP_COOLDOWN_MS = 1500; // スタンプ連打クールダウン (1.5秒/人)
const MAX_SEATS_PER_MACHINE = 4; // 対戦台2席・協力台4席を想定した上限
const MAX_SPECTATORS_PER_MACHINE = 10; // 観戦は1台10人まで
const NAME_MAX_LEN = 24;
const MACHINE_ID_MAX_LEN = 64;
// 観戦フレーム中継の制限（無料枠と帯域の保護）
const FRAME_MAX_LEN = 120 * 1024; // img (data URL 文字列) の上限
const FRAME_MIN_INTERVAL_MS = 100; // 送信者ごとの最小送信間隔
const MAX_FRAME_STREAMS = 4; // フロア全体で同時にフレーム中継できる台数
const FRAME_STREAM_IDLE_MS = 3000; // この間フレームが来ないストリーム枠は解放する
// 観戦「状態」中継（スロット等）の制限。状態は小さいJSONで高頻度に流れる
const STATE_MAX_LEN = 8 * 1024; // payload JSON の上限
const STATE_MIN_INTERVAL_MS = 33; // 送信者ごとの最小送信間隔（約30回/秒）
// スロット実台（slot:<unitId>）は1台1席の排他。切断時は60秒席を保持し、
// 再接続で復帰、それ以降は解放する（2026-12-13 本人指示）。
const SLOT_SEAT_HOLD_MS = 60 * 1000;
function isSlotUnitMachine(machineId) {
return typeof machineId === "string" && machineId.startsWith("slot:");
}
// v241 パチンコ廃止: 旧クライアント（キャッシュ残り）が廃止台
// （代表 "pachinko" / 実台 "slot:pachiN"）へ着席・観戦しようとしても
// 受け付けない。状態・フレーム中継は着席必須なのでここで止まる。
function isRetiredPachinkoMachine(machineId) {
return machineId === "pachinko" ||
(typeof machineId === "string" && /^slot:pachi\d+$/.test(machineId));
}

// NPC（常駐の遊び相手）。台の座標は arcade_data.js のレジストリと合わせる。
const ENTRANCE = { x: 1280 + 1275, y: 1300 }; // v241: 左端スロット1280、ゲーセンは+1280（パチンコ廃止）
const NPC_TICK_MS = 700; // NPC 思考・移動の tick 間隔
const NPC_STAMP_COOLDOWN_MS = 8000; // NPC スタンプの最低間隔
// 個性パラメータ:
// prefs: コーナー好み（行き先ユーティリティの重み） / machineBonus: 台ごとの追加倍率
// speed: 移動速度 px/秒 / sit: 着席時間レンジ秒 / social: 社交性 0-1
// stampPerMin: プレイ中の独り言スタンプ頻度 / recruitRate: 募集中で座る確率
// volatility: スコアの伸びの波（大きいほどムラ） / skill: スコア水準 0-1
const NPC_DEFS = [
{ id: "npc-1", name: "タロウ", avatar: { hair: 3, body: 4, style: 1 }, p: {
prefs: { slot: 10, action: 4.5, puzzle: 3, rhythm: 2, card: 2, board: 1, story: 1 },
machineBonus: { slot: 1.6, snake: 1.4, knockback: 1.4, tetris: 1.2 },
speed: 305, sit: [70, 150], social: 0.55, stampPerMin: 0.9, recruitRate: 0.55,
volatility: 1.9, skill: 0.62,
greet: ["よろしく！", "おっ、来たな！よろしく！", "いらっしゃい！"],
accept: ["よし、やろう！", "来た！受けて立つ！", "おう、勝負だ！"],
queue: ["終わったらやろう！", "次、相手するぜ！"],
cheer: ["熱い！🔥", "いけいけ！", "すげえ！👏"],
reply: ["🔥", "いいね！👍", "やるじゃん！", "🎉"],
leave: ["よし、次いくか！", "あー楽しかった！"],
}},
{ id: "npc-2", name: "ハナコ", avatar: { hair: 5, body: 6, style: 2 }, p: {
prefs: { rhythm: 8, story: 7, puzzle: 4, card: 3, action: 2, board: 2, slot: 1 },
machineBonus: { taiko: 1.5, starrhythm: 1.5, caring: 1.4, asmr: 1.3, suica: 1.3 },
speed: 262, sit: [55, 115], social: 0.92, stampPerMin: 0.6, recruitRate: 0.4,
volatility: 1.0, skill: 0.55,
greet: ["よろしくね♪", "こんにちは〜！", "わーい、来てくれた！"],
accept: ["いいよ、やろう♪", "やった、対戦しよ！", "うん、受けるね！"],
queue: ["終わったらやろうね♪", "次で待ってるね！"],
cheer: ["すごーい！👏", "がんばれ〜！", "上手！✨"],
reply: ["👏", "すごいね！", "🎉", "いいね♪"],
leave: ["楽しかった〜♪", "また遊ぼうね"],
}},
{ id: "npc-3", name: "ジロウ", avatar: { hair: 0, body: 2, style: 0 }, p: {
prefs: { board: 9, card: 8, puzzle: 4, story: 3, slot: 2, rhythm: 1, action: 1 },
machineBonus: { shogi: 1.6, majan: 1.5, hanahuda: 1.4, reversi: 1.3 },
speed: 198, sit: [90, 180], social: 0.3, stampPerMin: 0.18, recruitRate: 0.3,
volatility: 0.45, skill: 0.7,
greet: ["よろしく。", "どうも。"],
accept: ["いいだろう。", "受けよう。", "うむ、やろう。"],
queue: ["終わったら相手しよう。", "次で待つ。"],
cheer: ["ほう…", "見事だ。", "👏"],
reply: ["👍", "うむ。", "なるほど。"],
leave: ["ふむ、悪くない。", "一息つくか。"],
}},
];
// 全23台（arcade_data.js の PW_ARCADE_MACHINES と座標・コーナー・モード・席数を一致させる）
// x,y は筐体中心。座る位置は y+70、観戦位置は y+125 付近。
const NPC_MACHINES = [
{ id: "tetris", corner: "puzzle", x: 160, y: 200, mode: "both", seats: 2 },
{ id: "suica", corner: "puzzle", x: 380, y: 200, mode: "both", seats: 2 },
{ id: "blockblast", corner: "puzzle", x: 600, y: 200, mode: "both", seats: 2 },
{ id: "minesweeper", corner: "puzzle", x: 270, y: 450, mode: "both", seats: 2 },
{ id: "reversi", corner: "board", x: 1000, y: 200, mode: "both", seats: 2 },
{ id: "shogi", corner: "board", x: 1275, y: 200, mode: "both", seats: 2 },
{ id: "majan", corner: "board", x: 1550, y: 200, mode: "both", seats: 4 },
{ id: "daihugou", corner: "card", x: 1840, y: 200, mode: "both", seats: 4 },
{ id: "hanahuda", corner: "card", x: 2060, y: 200, mode: "both", seats: 2 },
{ id: "uno", corner: "card", x: 2280, y: 200, mode: "both", seats: 4 },
{ id: "rpg", corner: "story", x: 180, y: 840, mode: "both", seats: 2 },
{ id: "caring", corner: "story", x: 430, y: 840, mode: "coop", seats: 2 },
{ id: "asmr", corner: "story", x: 660, y: 840, mode: "solo", seats: 1 },
{ id: "taiko", corner: "rhythm", x: 1000, y: 840, mode: "both", seats: 2 },
{ id: "starrhythm", corner: "rhythm", x: 1275, y: 840, mode: "both", seats: 2 },
{ id: "bandstudio", corner: "rhythm", x: 1550, y: 840, mode: "coop", seats: 4 },
{ id: "survivors", corner: "action", x: 1840, y: 830, mode: "coop", seats: 2 },
{ id: "breakout", corner: "action", x: 2060, y: 830, mode: "both", seats: 2 },
{ id: "jump", corner: "action", x: 2280, y: 830, mode: "both", seats: 2 },
{ id: "snake", corner: "action", x: 1840, y: 1120, mode: "vs", seats: 2 },
{ id: "mofusen", corner: "action", x: 2060, y: 1120, mode: "vs", seats: 2 },
{ id: "knockback", corner: "action", x: 2280, y: 1120, mode: "vs", seats: 2 },
{ id: "slot", corner: "slot", x: 480, y: 206, mode: "both", seats: 2 },
];
// v241 移行: スロット代表以外はゲーセン側へ +1280
for (const m of NPC_MACHINES) if (m.id !== "slot") m.x += 1280;
const NPC_MACHINE_BY_ID = Object.fromEntries(NPC_MACHINES.map((m) => [m.id, m]));
const NPC_SLOT_GLYPHS = ["🍇", "🔔", "🍒", "🟥7", "🟦7", "BAR", "🔁", "🐱"];
// 台ごとの戦績記録スコアの現実的な範囲 [下限, 上限]（控えめに設定し、ヌシを毎回奪わない）
const NPC_SCORE_RANGE = {
slot: [120, 850], tetris: [2500, 16000], suica: [800, 5200], blockblast: [600, 4200],
minesweeper: [300, 2400], reversi: [24, 52], shogi: [700, 2600], majan: [12000, 42000],
daihugou: [600, 3600], hanahuda: [18, 64], uno: [300, 1800], rpg: [800, 6500],
caring: [200, 1600], asmr: [100, 800], taiko: [280000, 820000], starrhythm: [240000, 760000],
bandstudio: [150000, 520000], survivors: [1200, 9800], breakout: [1500, 11000],
jump: [400, 3800], snake: [300, 2600], mofusen: [500, 4200], knockback: [400, 3200],
};
// 観戦フィードの文面（コーナー別）
const NPC_FEED_NOTES = {
slot: ["回してます", "ぶどう！", "ペカり待ち…", "熱い展開！", "もう少し…"],
puzzle: ["積んでます", "いい感じ！", "あと少し…", "連鎖狙い！", "落ち着いて…"],
board: ["考え中…", "一手進めた", "読み合い中", "形勢は五分", "ここが勝負所"],
card: ["手札と相談中", "いいカード来た", "攻めるか守るか", "流れが来てる"],
story: ["まったり育成中", "かわいい〜", "のんびり進行中", "癒される…"],
rhythm: ["リズムに乗ってる♪", "フルコンボ狙い！", "判定シビア…", "ノリノリ！"],
action: ["攻めてます！", "回避！", "コンボ継続中", "ピンチ…！", "押し切る！"],
};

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
npc: att.npc? true: false,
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
// 対戦申込の保留: "fromId->toId" -> {machineId, queue, ts}
this.pendingReqs = new Map();
// 乱入キュー: machineId -> {hostId, challengerId, session}
this.pendingMatches = new Map();
// オンラインNPCはサーバー側でも完全停止 (v244 / 本人指示「オンラインNPCなし」)。
// 以前はクライアントで隠すだけで alarm 700ms 毎に動き、席占有・台状態書換え・
// 無料枠超過(約12.3万req/日)を起こしていた。NPCはオフライン時のクライアント
// 側のみ。ここでは空のままにし、npc系メソッドは全て no-op になる。
this.npcs = new Map();
// NPC の対戦受諾待ち: challengerId -> {machineId, session, at}
this.npcAccepts = new Map();
// 入室挨拶の全体クールダウンと保留（連投防止）
this.npcGreetAt = 0;
this.npcPendingGreet = null;
// 観戦フレーム中継: machineId -> {playerId, lastAt}（同時ストリーム枠の管理）
this.frameStreams = new Map();
// フレーム送信スロットル: playerId -> 最終送信時刻 (ms)
this.lastFrameAt = new Map();
// 観戦状態の直近スナップショット: machineId -> {from, name, payload, ts}
// 観戦開始・再接続した観戦者へ即送り、途中参加でも現在状態から追随できる。
// メモリのみ（DO休止で消えても次の状態送信で復旧する）。
this.lastGameState = new Map();
// 状態送信スロットル: playerId -> 最終送信時刻 (ms)
this.lastStateAt = new Map();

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
this.ctx.storage.sql.exec(`
CREATE TABLE IF NOT EXISTS floor_log (
id INTEGER PRIMARY KEY AUTOINCREMENT,
ts INTEGER NOT NULL,
name TEXT NOT NULL DEFAULT '',
kind TEXT NOT NULL DEFAULT 'join'
);
`);
// 席状態は再起動後も残すためストレージから復元する
const saved = await this.ctx.storage.get("machines_v1");
if (saved && typeof saved === "object") {
for (const [machineId, m] of Object.entries(saved)) {
if (isRetiredPachinkoMachine(machineId)) continue; // v241 廃止台は復元しない
// NPC は再起動で入口に戻るため、残った NPC の席・観戦枠は幽霊になるので落とす
const isNpcId = (id) => typeof id === "string" && id.startsWith("npc-");
const seats = (Array.isArray(m.seats)? m.seats: []).map((s) => (isNpcId(s)? null: s));
const spectators = (Array.isArray(m.spectators)? m.spectators: []).filter((s) => !isNpcId(s));
this.machines.set(machineId, {
seats,
status: seats.some(Boolean)? (typeof m.status === "string"? m.status: "playing"): "empty",
spectators,
specOff: !!m.specOff,
// 切断席保持も復元する（期限切れは sweepSeatHolds が解放）
hold: (m.hold && typeof m.hold.until === "number" && seats.includes(m.hold.id))
? { id: m.hold.id, until: m.hold.until } : null,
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
this.sweepSeatHolds(); // 切断席保持（60秒）の期限切れを解放する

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
case "avatar":
if (att.joined) this.handleAvatar(ws, att, msg);
break;
case "record_score":
if (att.joined) this.handleRecordScore(ws, att, msg);
break;
case "game_state":
if (att.joined) this.handleGameState(ws, att, msg);
break;
case "spec_allow":
if (att.joined) this.handleSpecAllow(ws, att, msg);
break;
case "frame":
if (att.joined) this.handleFrame(ws, att, msg);
break;
case "match_req":
if (att.joined) this.handleMatchReq(ws, att, msg);
break;
case "match_res":
if (att.joined) this.handleMatchRes(ws, att, msg);
break;
case "get_log":
if (att.joined) this.handleGetLog(ws);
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
// 同一IDの後継接続が既にある場合（再接続で畳んだ旧接続の後始末）は、
// 後継が正なので席解放も退出通知もしない
const replaced = this.listPlayers().some((p) => p.ws !== ws && p.att.id === att.id);
if (replaced) return;
this.logEvent(att.name, "leave");
// 座っていた席・観戦枠を解放する。スロット実台の席だけは切断後
// 60秒保持し、再接続で復帰できるようにする。
this.leaveMachine(att, { holdSlotSeat: true });
this.cleanupMatchesOnLeave(att);
this.lastMoveBroadcastAt.delete(att.id);
this.lastStampAt.delete(att.id);
this.lastFrameAt.delete(att.id);
this.lastStateAt.delete(att.id);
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

// 同一クライアントIDの旧接続が残っていたら畳む（ページ遷移時の BFCache
// 残存ソケットやゲームページへの再接続で二重化するため。以後の配信は
// 新しい接続だけが正になる）
let wasReplacement = false;
for (const p of this.listPlayers()) {
if (p.ws !== ws && p.att.id === next.id) {
wasReplacement = true;
this.leaveMachine(p.att);
try { p.ws.close(1000, "replaced"); } catch { /* 無視 */ }
}
}
// 入室ログ（後継接続は「入室」ではないので記録しない）
if (!wasReplacement) {
this.logEvent(next.name, "join");
this.npcMaybeGreet(next); // 近くの NPC が挨拶するかもしれない
}

// 本人へスナップショット (自分以外のプレイヤー + NPC + 全台の席状態)
const others = this.listPlayers()
.filter((p) => p.ws!== ws)
.map((p) => publicPlayer(p.att));
for (const npc of this.npcs.values()) others.push(publicPlayer(npc));
this.ensureAlarm();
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
out[machineId] = { seats: [...m.seats], status: m.status, spectators: [...m.spectators], specOff: !!m.specOff,
session: m.session || null,
held: !!(m.hold && m.hold.until > Date.now()), hold: m.hold || null };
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
specOff: !!m.specOff,
session: m.session || null,
held: !!(m.hold && m.hold.until > Date.now()),
});
}

/**
* 切断席保持（スロット実台・60秒）の期限切れ解放。
* 本人が再接続して座り直していれば保持を解く。期限を過ぎたら
* 席を空け、観戦者へ spec_vacant を知らせる。
*/
sweepSeatHolds() {
const now = Date.now();
for (const [machineId, m] of this.machines.entries()) {
if (!m.hold) continue;
const holder = this.findSocket(m.hold.id);
if (holder && holder.att.machineId === machineId) {
m.hold = null; // 再接続で復帰済み
continue;
}
if (m.hold.until > now) continue;
m.seats = m.seats.map((s) => (s === m.hold.id? null: s));
m.hold = null;
this.refreshMachineStatus(m);
if (!m.seats.some(Boolean)) {
this.frameStreams.delete(machineId);
this.lastGameState.delete(machineId);
m.specOff = false;
}
this.broadcastSeat(machineId);
this.notifySpecCount(machineId);
if (!m.seats.some(Boolean)) {
for (const p of this.listPlayers()) {
if (p.att.spectating === machineId) this.send(p.ws, { t: "spec_vacant", machineId });
}
}
void this.persistMachines();
}
}

/** プレイヤーが座っている席と観戦枠をすべて外し、関係する台を配信する。
* opts.holdSlotSeat: 切断時はスロット実台の席を60秒保持する。 */
leaveMachine(att, opts = {}) {
const touched = new Set();
const heldMachines = new Set();
for (const [machineId, m] of this.machines.entries()) {
const before = JSON.stringify(m);
if (opts.holdSlotSeat && isSlotUnitMachine(machineId) && m.seats.includes(att.id)) {
// 席は残し、保持期限を付ける（再接続で復帰・期限切れで解放）
m.hold = { id: att.id, until: Date.now() + SLOT_SEAT_HOLD_MS };
heldMachines.add(machineId);
} else {
m.seats = m.seats.map((s) => (s === att.id? null: s));
if (m.hold && m.hold.id === att.id) m.hold = null;
}
m.spectators = m.spectators.filter((s) => s!== att.id);
this.refreshMachineStatus(m);
if (JSON.stringify(m)!== before) touched.add(machineId);
}
att.machineId = null;
att.spectating = null;
for (const machineId of touched) {
const m = this.machines.get(machineId);
// 同一IDの後継接続がいる場合（再接続で畳む旧接続）は空席扱いしない
const replaced = this.listPlayers().filter((p) => p.att.id === att.id).length > 1;
const vacant = m && !m.seats.some(Boolean) && !replaced;
if (vacant) {
// 着席者がいなくなった台: ストリーム枠・状態キャッシュ・観戦OFFを
// リセットし、観戦者へ「空いた」ことを知らせる（着席導線へ移れる）
this.frameStreams.delete(machineId);
this.lastGameState.delete(machineId);
m.specOff = false;
m.session = null;
}
this.broadcastSeat(machineId);
// 観戦者数・着席者が変わった台は着席者へ spec_count を知らせ直す。
// 離脱者本人は attachment が未更新の場合があるため数から除外する。
this.notifySpecCount(machineId, att.id);
if (heldMachines.has(machineId)) {
// 切断保持中: 観戦者には「再接続待ち」を知らせる（空席ではない）
for (const p of this.listPlayers()) {
if (p.att.id !== att.id && p.att.spectating === machineId) {
this.send(p.ws, { t: "spec_hold", machineId });
}
}
}
if (vacant) {
for (const p of this.listPlayers()) {
if (p.att.id !== att.id && p.att.spectating === machineId) {
this.send(p.ws, { t: "spec_vacant", machineId });
}
}
}
}
if (touched.size > 0) void this.persistMachines();
}

/** その台を観戦中の実プレイヤー数（NPC 観戦は数えない）。 */
spectatorCount(machineId, excludeId = null) {
let n = 0;
for (const p of this.listPlayers()) {
if (p.att.spectating === machineId && p.att.id !== excludeId) n++;
}
return n;
}

/** 着席中の実プレイヤーへ現在の観戦者数を知らせる（キャプチャ開始/停止の合図）。 */
notifySpecCount(machineId, excludeId = null) {
const m = this.machines.get(machineId);
if (!m) return;
const n = this.spectatorCount(machineId, excludeId);
if (n === 0) this.frameStreams.delete(machineId); // 観戦者ゼロで枠も解放
for (const seatId of m.seats) {
if (!seatId || seatId === excludeId) continue;
const p = this.findSocket(seatId);
if (p) this.send(p.ws, { t: "spec_count", machineId, n });
}
}

handleSit(ws, att, msg) {
const machineId = clampStr(String(msg.machineId?? ""), MACHINE_ID_MAX_LEN);
if (!machineId || isRetiredPachinkoMachine(machineId)) return;

// 既に別の台に座っている/観戦している場合は先に抜ける。
// 再接続直後（attachment の machineId は未復元だが席に自分のIDが
// 残っている）場合は抜けずにそのまま座り直す（空席誤判定防止）。
const alreadySeated = this.machines.get(machineId)?.seats.includes(att.id);
if ((att.machineId && att.machineId!== machineId) || att.spectating ||
(!att.machineId && !alreadySeated && [...this.machines.values()].some((mm) => mm.seats.includes(att.id)))) {
this.leaveMachine(att);
}

const m = this.getOrCreateMachine(machineId);
// スロット実台は1台1席の排他（切断保持中も含む）。
// 他プレイヤーが座っていたら着席を断り、観戦へ誘導する。
if (isSlotUnitMachine(machineId)) {
const occupant = m.seats.find((s) => s && s !== att.id);
if (occupant) {
const occ = this.findSocket(occupant);
this.send(ws, { t: "sit_denied", machineId,
name: occ? occ.att.name: "", held: !!(m.hold && m.hold.id === occupant) });
this.broadcastSeat(machineId);
return;
}
if (m.hold && m.hold.id === att.id) m.hold = null; // 再接続で復帰
}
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
// 4人台ロビー(v245): セッション成立後も定員までは募集状態を保ち、
// 3・4人目が同じセッションへ参加できる。開始通知(game_state started)で
// playing へ切り替わる。
const sitDef = NPC_MACHINE_BY_ID[machineId];
const lobbyOpen = sitDef && sitDef.seats > 2 && m.status === "recruiting" &&
  (m.session || (typeof msg.session === "string" && msg.session)) &&
  m.seats.filter(Boolean).length < sitDef.seats;
m.status = (msg.recruiting || lobbyOpen) ? "recruiting" : "playing";
// 対戦ページ遷移で一時的に空席になりsession公示が消えるため、着席時に再公示する
if (typeof msg.session === "string" && msg.session) m.session = clampStr(msg.session, 128);

const next = {...att, machineId, spectating: null, icon: "playing"};
ws.serializeAttachment(next);
this.broadcastSeat(machineId);
void this.persistMachines();
// 既に観戦者が待っている台に座った場合、即キャプチャを始められるよう知らせる
this.notifySpecCount(machineId);
}

handleStand(ws, att) {
const wasMachine = att.machineId;
this.leaveMachine(att);
ws.serializeAttachment({...att, machineId: null, spectating: null, icon: "idle"});
// 立った = 今のゲームが終わった扱いで、乱入キューがあれば発火する
if (wasMachine) this.firePendingMatch(wasMachine);
}

handleSpectate(ws, att, msg) {
const machineId = clampStr(String(msg.machineId?? ""), MACHINE_ID_MAX_LEN);
if (!machineId || isRetiredPachinkoMachine(machineId)) return;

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

// 観戦開始・再接続時は直近の状態スナップショットを即送る
// （途中参加でも現在状態から追随できる。保存時に stripHidden 済み）。
// 観戦OFFの台では状態を送らず spec_off だけ知らせる。
if (m.specOff) {
this.send(ws, { t: "spec_off", machineId, on: false });
} else {
const cached = this.lastGameState.get(machineId);
if (cached) {
this.send(ws, { t: "spectate", machineId, from: cached.from, name: cached.name,
payload: cached.payload, snapshot: true, ts: cached.ts });
}
}
this.broadcastSeat(machineId);
void this.persistMachines();
// 着席者へ観戦者数を知らせる（フレーム/状態キャプチャ開始の合図）
this.notifySpecCount(machineId);
}

handleStamp(ws, att, msg) {
const now = Date.now();
const last = this.lastStampAt.get(att.id)?? 0;
if (now - last < STAMP_COOLDOWN_MS) return; // クールダウン中は破棄
this.lastStampAt.set(att.id, now);

const stampText = clampStr(String(msg.stamp?? msg.stampId?? ""), 32);
this.broadcast({
t: "stamp",
id: att.id,
name: att.name,
stamp: stampText,
ts: now,
});
this.npcMaybeReplyStamp(att, stampText); // 近くの NPC が返事するかもしれない
}

handleAvatar(ws, att, msg) {
// 名前も受け付ける: ログイン確定が接続より遅れると join 時点では
// 「ゲスト」で入室してしまうため、確定後にクライアントが送り直す。
const name = msg.name != null ? (clampStr(msg.name, NAME_MAX_LEN) || att.name) : att.name;
const next = { ...att, name, avatar: sanitizeAvatar(msg.avatar) };
ws.serializeAttachment(next);
this.broadcast({ t: "pos", ...publicPlayer(next) }, ws);
}

// --- NPC（常駐の遊び相手） -------------------------------------------------

/** オンラインNPC停止に伴い定期alarmは張らない。旧alarmが残っていれば消す。
* 席保持の期限切れはメッセージ受信時の sweepSeatHolds で処理する。 */
ensureAlarm() {
void (async () => {
try { if (this.ctx.storage.deleteAlarm) await this.ctx.storage.deleteAlarm(); } catch { /* ignore */ }
})();
}

async alarm() {
this.sweepSeatHolds();
// NPC tick・再alarmはしない(無料枠保護)。旧デプロイの残りalarmもここで終わる。
}

/** NPC スタンプ送信（個性ごとのクールダウン付き。force は対戦受諾など優先時）。 */
npcStamp(npc, text, force = false) {
const now = Date.now();
const last = this.lastStampAt.get(npc.id) ?? 0;
if (!force && now - last < NPC_STAMP_COOLDOWN_MS) return false;
this.lastStampAt.set(npc.id, now);
this.broadcast({ t: "stamp", id: npc.id, name: npc.name, stamp: String(text).slice(0, 32), ts: now });
return true;
}

npcPick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

/** 実プレイヤーの入室に挨拶する NPC を選んで保留する（毎回はやらない）。 */
npcMaybeGreet(playerAtt) {
const now = Date.now();
if (now - this.npcGreetAt < 30000) return; // 全体クールダウン30秒
if (Math.random() > 0.75) return;
// 社交性が高く、入室位置に近い NPC を優先（ハナコが挨拶しやすい）
let best = null, bestScore = -1;
for (const npc of this.npcs.values()) {
const d = distance(npc.x, npc.y, playerAtt.x ?? ENTRANCE.x, playerAtt.y ?? ENTRANCE.y);
const s = npc.p.social * 2 - d / 1600 + Math.random() * 0.4;
if (s > bestScore) { bestScore = s; best = npc; }
}
if (!best) return;
this.npcGreetAt = now;
this.npcPendingGreet = { npcId: best.id, at: now + 1400 + Math.random() * 1600 };
}

/** プレイヤーのスタンプに、近くの NPC が確率で返答を保留する。 */
npcMaybeReplyStamp(att, stampText) {
const near = [...this.npcs.values()]
.filter((n) => distance(n.x, n.y, att.x ?? 0, att.y ?? 0) < 1150)
.sort((a, b) => b.p.social - a.p.social);
for (const npc of near) {
if (Math.random() < npc.p.social * 0.75) {
let pool = npc.p.reply;
if (/よろしく|こんにち|やっほ|hello/i.test(stampText)) pool = npc.p.greet;
else if (/🔥|🎉|👏|🏆/.test(stampText)) pool = npc.p.cheer;
npc.pendingStamp = { at: Date.now() + 800 + Math.random() * 1400, text: this.npcPick(pool) };
return; // 返事は1体だけ
}
}
}

// --- 経路探索（筐体を突っ切らない簡易グリッドA*） ---------------------------
// ワールド 5280x2480 を 40px セルに切り、筐体矩形（膨張あり）を障害物にする。
// 境界壁（出入口 y1130..1350 のみ通過可）・スロット列・カウンターも障害物。
npcPointBlocked(x, y, pad) {
for (const wallX of [1280]) {
if (Math.abs(x - wallX) < 34 + pad && (y < 1130 - pad || y > 1350 + pad)) return true;
}
for (const cx of [480]) {
for (let row = 0; row < 10; row++) {
const cy = 206 + row * 230;
if (Math.abs(x - cx) < 400 + pad && Math.abs(y - cy) < 58 + pad) return true;
}
}
for (const cx of [1100]) {
if (Math.abs(x - cx) < 100 + pad && Math.abs(y - 1471) < 40 + pad) return true;
}
return false;
}
npcCellBlocked(cx, cy) {
const x = cx * 40 + 20, y = cy * 40 + 20;
for (const m of NPC_MACHINES) {
if (Math.abs(x - m.x) < 95 && y > m.y - 85 && y < m.y + 85) return true;
}
return this.npcPointBlocked(x, y, 0);
}

/** 直線区間が筐体コアを横切らないか（経路の平滑化用。終点付近は許容）。 */
npcLineClear(x1, y1, x2, y2) {
const d = Math.hypot(x2 - x1, y2 - y1);
const steps = Math.max(1, Math.floor(d / 20));
for (let i = 1; i < steps; i++) {
const t = i / steps;
if ((1 - t) * d < 55) break; // 終点（席・観戦位置）付近は筐体に近いので許容
const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
for (const m of NPC_MACHINES) {
if (Math.abs(x - m.x) < 78 && y > m.y - 68 && y < m.y + 68) return false;
}
if (this.npcPointBlocked(x, y, -14)) return false;
}
return true;
}

/** (sx,sy) から (gx,gy) へのウェイポイント列を返す。失敗時は直線。 */
npcFindPath(sx, sy, gx, gy) {
const COLS = 132, ROWS = 62; // 5280x2480 / 40px
const clampCell = (v, max) => Math.max(0, Math.min(max - 1, v));
const start = { cx: clampCell(Math.floor(sx / 40), COLS), cy: clampCell(Math.floor(sy / 40), ROWS) };
const goal = { cx: clampCell(Math.floor(gx / 40), COLS), cy: clampCell(Math.floor(gy / 40), ROWS) };
const key = (cx, cy) => cy * COLS + cx;
const open = [{ ...start, g: 0, f: 0, parent: null }];
const seen = new Map([[key(start.cx, start.cy), open[0]]]);
const h = (cx, cy) => Math.hypot(cx - goal.cx, cy - goal.cy);
let found = null, guard = 0;
while (open.length && guard++ < 4000) {
open.sort((a, b) => a.f - b.f);
const cur = open.shift();
if (cur.cx === goal.cx && cur.cy === goal.cy) { found = cur; break; }
for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
if (!dx && !dy) continue;
const nx = cur.cx + dx, ny = cur.cy + dy;
if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
const isGoal = nx === goal.cx && ny === goal.cy;
if (!isGoal && this.npcCellBlocked(nx, ny)) continue;
if (dx && dy && (this.npcCellBlocked(cur.cx + dx, cur.cy) || this.npcCellBlocked(cur.cx, cur.cy + dy))) continue; // 角抜け防止
const g = cur.g + (dx && dy ? 1.414 : 1);
const prev = seen.get(key(nx, ny));
if (prev && prev.g <= g) continue;
const node = { cx: nx, cy: ny, g, f: g + h(nx, ny), parent: cur };
seen.set(key(nx, ny), node);
open.push(node);
}
}
if (!found) return [{ x: gx, y: gy }];
const cells = [];
for (let n = found; n; n = n.parent) cells.push(n);
cells.reverse();
let pts = cells.map((c) => ({ x: c.cx * 40 + 20, y: c.cy * 40 + 20 }));
pts.push({ x: gx, y: gy });
// 見通しの利く区間は直線に平滑化する
const smooth = [];
let from = { x: sx, y: sy };
let i = 0;
while (i < pts.length) {
let j = pts.length - 1;
while (j > i && !this.npcLineClear(from.x, from.y, pts[j].x, pts[j].y)) j--;
smooth.push(pts[j]);
from = pts[j];
i = j + 1;
}
return smooth;
}

/** NPC を目的地へ歩かせる。action: sit | spectate | visit | match */
npcWalkTo(npc, gx, gy, action, machineId) {
npc.path = this.npcFindPath(npc.x, npc.y, gx, gy);
npc.goalAction = action;
npc.targetMachine = machineId ?? null;
npc.state = "walk";
npc.icon = "idle";
}

npcBroadcastPos(npc) {
this.broadcast({ t: "pos", ...publicPlayer(npc) });
}

npcSit(npc, machineId) {
const def = NPC_MACHINE_BY_ID[machineId];
const m = this.getOrCreateMachine(machineId);
const seatLimit = def ? def.seats : MAX_SEATS_PER_MACHINE;
if (!m.seats.includes(npc.id)) {
const occupied = m.seats.filter(Boolean).length;
if (occupied >= seatLimit) return false;
const idx = m.seats.indexOf(null);
if (idx === -1) m.seats.push(npc.id); else m.seats[idx] = npc.id;
}
const othersSeated = m.seats.some((s) => s && s !== npc.id);
const canRecruit = def && def.mode !== "solo" && machineId !== "slot" && !othersSeated;
m.status = (canRecruit && Math.random() < npc.p.recruitRate) ? "recruiting" : "playing";
npc.machineId = machineId;
npc.spectating = null;
npc.icon = "playing";
npc.state = "sit";
npc.score = 0;
npc.credit = 160 + Math.floor(Math.random() * 240);
npc.sitStartedAt = Date.now();
npc.queueNoted = false;
npc.until = Date.now() + (npc.p.sit[0] + Math.random() * (npc.p.sit[1] - npc.p.sit[0])) * 1000;
npc.lastMachine = machineId;
this.broadcastSeat(machineId);
void this.persistMachines();
this.npcBroadcastPos(npc);
if (m.status === "recruiting" && Math.random() < 0.45) {
this.npcStamp(npc, npc.id === "npc-3" ? "相手を待つ。" : "対戦相手ぼしゅう中！");
}
return true;
}

/** 観戦開始: 台の spectators に入り、台の近くに立つ。 */
npcStartSpectate(npc, machineId) {
const m = this.getOrCreateMachine(machineId);
if (!m.spectators.includes(npc.id)) {
if (m.spectators.length >= MAX_SPECTATORS_PER_MACHINE) return false;
m.spectators.push(npc.id);
}
npc.spectating = machineId;
npc.machineId = null;
npc.icon = "idle";
npc.state = "spectate";
npc.until = Date.now() + (22000 + Math.random() * 35000);
this.broadcastSeat(machineId);
void this.persistMachines();
this.npcBroadcastPos(npc);
return true;
}

/** 台の混雑・人気の材料を集める。 */
npcMachineInfo(def) {
const m = this.machines.get(def.id);
const seats = m ? m.seats.filter(Boolean) : [];
const spectators = m ? m.spectators : [];
return {
def,
status: m ? m.status : "empty",
seatedHumans: seats.filter((s) => !String(s).startsWith("npc-")).length,
seatedNpcs: seats.filter((s) => String(s).startsWith("npc-")).length,
spectators: spectators.length,
full: seats.length >= def.seats,
};
}

/**
* 行き先決定（ユーティリティ方式）:
* 好み × 台ボーナス × ランダム × 混雑回避 × 募集中ボーナス × 人気 × 距離 × 直前回避。
* 観戦・訪問も社交性に応じて混ぜる。
*/
npcDecide(npc) {
const now = Date.now();
const players = this.listPlayers();
const infos = NPC_MACHINES.map((d) => this.npcMachineInfo(d));

// 募集中・人気の台を観戦しに行く（社交的な NPC ほど）
const watchable = infos.filter((i) =>
i.def.id !== npc.lastMachine && i.def.mode !== "solo" &&
(i.seatedHumans > 0) &&
(i.status === "recruiting" || i.spectators >= 1 || i.seatedHumans >= 2));
if (watchable.length && Math.random() < npc.p.social * 0.5) {
const target = watchable.sort((a, b) =>
(b.status === "recruiting") - (a.status === "recruiting") || b.spectators - a.spectators)[0];
const gx = target.def.x + (Math.random() * 160 - 80);
this.npcWalkTo(npc, gx, target.def.y + 125, "spectate", target.def.id);
return;
}

// たまにプレイヤーの近くへ挨拶しに行く（主にハナコ）
if (players.length && Math.random() < npc.p.social * 0.2) {
const p = this.npcPick(players).att;
const gx = (p.x ?? ENTRANCE.x) + (Math.random() * 160 - 80);
const gy = (p.y ?? ENTRANCE.y) + 70 + Math.random() * 40;
this.npcWalkTo(npc, Math.max(60, Math.min(5220, gx)), Math.max(80, Math.min(2420, gy)), "visit", null);
return;
}

// 着席先をユーティリティで選ぶ
let best = null, bestScore = -1;
for (const info of infos) {
if (info.full) continue;
let s = (npc.p.prefs[info.def.corner] ?? 1) * (npc.p.machineBonus[info.def.id] ?? 1);
if (info.seatedNpcs > 0) s *= 0.12; // NPC 同士で固まらない
if (info.seatedHumans > 0) {
if (info.def.mode === "solo") continue;
// 募集中なら社交性に応じて合流ボーナス、そうでなければ遠慮する
s *= info.status === "recruiting" ? (0.8 + npc.p.social * 2.2) : (0.35 + npc.p.social * 0.5);
}
if (info.spectators >= 2) s *= 1 + npc.p.social * 0.7; // 人気の台に寄る
if (info.def.id === npc.lastMachine) s *= 0.3; // 同じ台の連チャン回避
const d = distance(npc.x, npc.y, info.def.x, info.def.y);
s *= 1 / (1 + d / 1900); // 近い台を少し優先
s *= 0.55 + Math.random() * 0.95; // 気まぐれ
if (s > bestScore) { bestScore = s; best = info; }
}
if (!best) { npc.thinkUntil = now + 3000; return; }
this.npcWalkTo(npc, best.def.x, best.def.y + 70, "sit", best.def.id);
}

/** 着席終了: たまに戦績へスコアを記録し、乱入キューを発火する。 */
npcFinishSit(npc) {
const mid = npc.machineId;
const playedMs = Date.now() - npc.sitStartedAt;
if (mid && playedMs > 20000 && Math.random() < 1 / 3) {
const range = NPC_SCORE_RANGE[mid] ?? [300, 3000];
// skill で水準、volatility でムラ。控えめに寄せてヌシを毎回奪わない
const t = Math.max(0, Math.min(1, npc.p.skill * (0.45 + Math.random() * 0.75)));
const score = Math.round(range[0] + (range[1] - range[0]) * t);
this.recordScoreInternal(mid, npc.name, score);
}
this.leaveMachine(npc);
npc.state = "idle";
npc.icon = "idle";
npc.thinkUntil = Date.now() + 800 + Math.random() * 2500;
this.npcBroadcastPos(npc);
if (mid) this.firePendingMatch(mid);
}

npcEmitPlay(npc) {
const machineId = npc.machineId;
if (!machineId) return;
const def = NPC_MACHINE_BY_ID[machineId];
const corner = def ? def.corner : "action";
// 観戦者がいない時は生成しない（負荷配慮）
const watchers = this.listPlayers().filter((p) => p.att.spectating === machineId);
if (!watchers.length) return;
let payload;
if (machineId === "slot") {
const pick = () => NPC_SLOT_GLYPHS[Math.floor(Math.random() * NPC_SLOT_GLYPHS.length)];
let reels = [pick(), pick(), pick()];
let note = this.npcPick(NPC_FEED_NOTES.slot);
const r = Math.random();
if (r < 0.07) { // リーチ演出
const sym = Math.random() < 0.5 ? "🟥7" : "BAR";
reels = [sym, pick(), sym];
note = "リーチ！熱い！";
npc.credit += 15;
} else if (r < 0.2) {
reels = ["🍇", "🍇", pick()];
note = "ぶどう揃った！";
npc.credit += 8;
} else if (r < 0.3) {
reels = ["🍒", pick(), pick()];
note = "チェリー！";
npc.credit += 2;
} else {
npc.credit = Math.max(0, npc.credit - 3);
if (npc.credit === 0) { note = "メダル補充…"; npc.credit = 200; }
}
payload = { kind: "slot", reels, credit: npc.credit, note };
} else if (corner === "board" || corner === "card") {
// 盤面・カード系は「手番」の空気感で流す
const notes = NPC_FEED_NOTES[corner];
const note = Math.random() < 0.12 ? "勝負に出た！" : this.npcPick(notes);
payload = { kind: "turn", note, turn: npc.name };
} else {
// スコア系: 個性で伸びの波を変える（タロウはムラ大、ジロウは安定）
const range = NPC_SCORE_RANGE[machineId] ?? [300, 3000];
const span = range[1] - range[0];
const burst = Math.random() < 0.14 ? 2.6 : 1;
const gain = Math.round(span * 0.028 * npc.p.volatility * burst * (0.3 + Math.random()));
npc.score += gain;
let note = this.npcPick(NPC_FEED_NOTES[corner] ?? ["プレイ中"]);
if (burst > 1 && gain > span * 0.05) note = "一気に伸びた！🔥";
const best = npc.best[machineId] ?? 0;
if (npc.score > best && best > 0 && Math.random() < 0.5) note = "自己ベスト更新！🎉";
if (npc.score > best) npc.best[machineId] = npc.score;
payload = { kind: "score", score: npc.score, note };
}
const out = { t: "spectate", machineId, from: npc.id, name: npc.name, payload };
for (const p of watchers) this.send(p.ws, out);
}

npcTick() {
const now = Date.now();
// 対戦受諾待ち（少し考えてから受ける）
for (const [challengerId, acc] of this.npcAccepts) {
if (now >= acc.at) {
this.npcAccepts.delete(challengerId);
const ch = this.findSocket(challengerId);
if (ch) this.send(ch.ws, { t: "match_go", machineId: acc.machineId, session: acc.session, role: "guest", name: acc.npcName });
}
}
// 入室挨拶の実行
if (this.npcPendingGreet && now >= this.npcPendingGreet.at) {
const greeter = this.npcs.get(this.npcPendingGreet.npcId);
this.npcPendingGreet = null;
if (greeter) this.npcStamp(greeter, this.npcPick(greeter.p.greet));
}
for (const npc of this.npcs.values()) {
// スタンプ返答の実行（クールダウン中なら少し遅らせる）
if (npc.pendingStamp && now >= npc.pendingStamp.at) {
if (this.npcStamp(npc, npc.pendingStamp.text)) npc.pendingStamp = null;
else npc.pendingStamp.at = now + 3000;
}

if (npc.state === "idle") {
if (now >= npc.thinkUntil) this.npcDecide(npc);
} else if (npc.state === "walk") {
// ウェイポイントを速度×tick で辿る。位置配信は移動中のみ。
let remain = npc.p.speed * (NPC_TICK_MS / 1000);
while (remain > 0 && npc.path.length) {
const wp = npc.path[0];
const dx = wp.x - npc.x, dy = wp.y - npc.y;
const d = Math.hypot(dx, dy);
if (d <= remain) { npc.x = wp.x; npc.y = wp.y; npc.path.shift(); remain -= d; }
else { npc.x += (dx / d) * remain; npc.y += (dy / d) * remain; remain = 0; }
}
this.npcBroadcastPos(npc);
if (!npc.path.length) {
// 到着: 目的ごとの行動へ
if ((npc.goalAction === "sit" || npc.goalAction === "match") && npc.targetMachine) {
if (!this.npcSit(npc, npc.targetMachine)) {
npc.state = "idle";
npc.thinkUntil = now + 1200; // 満席だったら考え直す
}
} else if (npc.goalAction === "spectate" && npc.targetMachine) {
if (!this.npcStartSpectate(npc, npc.targetMachine)) {
npc.state = "idle";
npc.thinkUntil = now + 1200;
} else if (Math.random() < npc.p.social * 0.6) {
this.npcStamp(npc, this.npcPick(npc.p.cheer));
}
} else { // visit: 近くまで来て挨拶して一息
npc.state = "pause";
npc.until = now + 4000 + Math.random() * 5000;
if (Math.random() < 0.75) this.npcStamp(npc, this.npcPick(npc.p.greet));
}
npc.goalAction = null;
}
} else if (npc.state === "sit") {
// 観戦フィードは実況らしく間引く（6〜10秒に1回）
if (now >= (npc.nextEmitAt ?? 0)) {
npc.nextEmitAt = now + 6000 + Math.random() * 4000;
this.npcEmitPlay(npc);
}
// 独り言スタンプ（近くに人がいる時だけ）
if (Math.random() < npc.p.stampPerMin * (NPC_TICK_MS / 60000)) {
const someoneNear = this.listPlayers().some((p) =>
distance(npc.x, npc.y, p.att.x ?? 0, p.att.y ?? 0) < 1000 || p.att.spectating === npc.machineId);
if (someoneNear) {
const def = NPC_MACHINE_BY_ID[npc.machineId];
const notes = NPC_FEED_NOTES[def ? def.corner : "action"] ?? ["プレイ中"];
this.npcStamp(npc, this.npcPick(notes));
}
}
// 乱入待ちがいたら早めに切り上げる素振り
if (npc.machineId && this.pendingMatches.has(npc.machineId) && !npc.queueNoted) {
npc.queueNoted = true;
if (npc.until > now + 28000) npc.until = now + 14000 + Math.random() * 10000;
this.npcStamp(npc, npc.id === "npc-3" ? "もうすぐ終わる。" : "もうすぐ終わるよ！");
}
if (now > npc.until) {
if (Math.random() < npc.p.social * 0.5) this.npcStamp(npc, this.npcPick(npc.p.leave));
this.npcFinishSit(npc);
}
} else if (npc.state === "spectate") {
const info = npc.spectating ? this.npcMachineInfo(NPC_MACHINE_BY_ID[npc.spectating]) : null;
const stillPlaying = info && (info.seatedHumans > 0 || info.seatedNpcs > 0);
// 応援スタンプ
if (Math.random() < npc.p.social * 0.012) this.npcStamp(npc, this.npcPick(npc.p.cheer));
if (!stillPlaying || now > npc.until) {
this.leaveMachine(npc);
npc.state = "idle";
npc.thinkUntil = now + 600 + Math.random() * 2000;
this.npcBroadcastPos(npc);
}
} else if (npc.state === "pause") {
if (now > npc.until) {
npc.state = "idle";
npc.thinkUntil = now + 400;
}
}
}
}

/** NPC への対戦申込。少し考えて必ず受ける。乱入は今のゲームが終わるまで待つ。 */
handleNpcMatchReq(ws, att, npc, machineId, queue) {
if (queue && npc.state === "sit" && npc.machineId === machineId) {
this.pendingMatches.set(machineId, { hostId: npc.id, challengerId: att.id, session: crypto.randomUUID() });
this.send(ws, { t: "match_wait", machineId, name: npc.name });
this.npcStamp(npc, this.npcPick(npc.p.queue), true); // 受付の一言
return;
}
const session = crypto.randomUUID();
this.npcAccepts.set(att.id, { machineId, session, at: Date.now() + 1200, npcName: npc.name });
this.npcStamp(npc, this.npcPick(npc.p.accept), true); // 受諾前に一言
// NPC はその台へ向かう（座っていたら立ち上がって移動する）
if (npc.machineId === machineId && npc.state === "sit") return; // その台で待つ
if (npc.machineId || npc.spectating) this.leaveMachine(npc);
const target = NPC_MACHINE_BY_ID[machineId];
if (target) this.npcWalkTo(npc, target.x, target.y + 70, "match", machineId);
else { npc.state = "idle"; npc.thinkUntil = Date.now() + 1000; }
}

// --- 入退出ログ (SQLite) ---------------------------------------------------

/** 入室・退出を記録する。保持は直近 1000 件まで（古い順に間引く）。 */
logEvent(name, kind) {
try {
this.ctx.storage.sql.exec(
"INSERT INTO floor_log (ts, name, kind) VALUES (?, ?, ?)",
Date.now(), String(name || "ゲスト"), kind === "leave" ? "leave" : "join"
);
this.ctx.storage.sql.exec(
"DELETE FROM floor_log WHERE id NOT IN (SELECT id FROM floor_log ORDER BY id DESC LIMIT 1000)"
);
} catch { /* ログ失敗で本体を止めない */ }
}

/** ログの取得要求: 最新 100 件を新しい順で返す。誰でも（ゲスト含む）見られる。 */
handleGetLog(ws) {
let entries = [];
try {
const rows = this.ctx.storage.sql.exec(
"SELECT ts, name, kind FROM floor_log ORDER BY id DESC LIMIT 100"
).toArray();
entries = rows.map((r) => ({ ts: r.ts, name: r.name, kind: r.kind }));
} catch { /* 空で返す */ }
this.send(ws, { t: "log", entries });
}

// --- 観戦中継・対戦マッチング ---------------------------------------------

/** プレイヤーIDから接続中ソケットを探す。 */
findSocket(playerId) {
for (const p of this.listPlayers()) if (p.att.id === playerId) return p;
return null;
}

/**
 * ゲームページからの状態中継。観戦者 (att.spectating === machineId) へだけ送る。
 * payload は必ず stripHidden を通し、hidden 配下（他家の手牌など本人にも
 * 見えていない情報）を落とす。payload.finished === true は「今のゲーム終了」
 * を意味し、その台の乱入キューを発火させる。
 */
handleGameState(ws, att, msg) {
const machineId = clampStr(String(msg.machineId ?? att.machineId ?? ""), MACHINE_ID_MAX_LEN);
if (!machineId) return;
// 状態を送れるのはその台に着席している本人だけ（なりすまし中継防止）
const m = this.machines.get(machineId);
if (!m || att.machineId !== machineId || !m.seats.includes(att.id)) return;
// 4人台ロビーの開始通知: 募集状態を対戦中へ切り替える
if (msg.payload && msg.payload.started === true && m.status === "recruiting") {
m.status = "playing";
this.broadcastSeat(machineId);
void this.persistMachines();
}
if (m.specOff) return; // プレイヤーが観戦OFFにしている間は中継しない
const now = Date.now();
const last = this.lastStateAt.get(att.id) ?? 0;
if (now - last < STATE_MIN_INTERVAL_MS) return; // 間隔不足は黙って落とす
const payload = (msg.payload && typeof msg.payload === "object") ? stripHidden(msg.payload) : {};
let jsonLen = 0;
try { jsonLen = JSON.stringify(payload).length; } catch { return; }
if (jsonLen > STATE_MAX_LEN) return;
this.lastStateAt.set(att.id, now);
// 直近状態をキャッシュ（観戦開始・再接続時のスナップショット用）。
// 観戦OFF通知（specOff）は状態ではないのでキャッシュしない。
if (payload.specOff !== true) {
this.lastGameState.set(machineId, { from: att.id, name: att.name, payload, ts: now });
}
const out = { t: "spectate", machineId, from: att.id, name: att.name, payload, ts: now };
for (const p of this.listPlayers()) {
if (p.ws !== ws && p.att.spectating === machineId) this.send(p.ws, out);
}
if (payload.finished === true) this.firePendingMatch(machineId);
}

/**
* 観戦ON/OFF（着席プレイヤーの切替・デフォルトON）。
* OFFにすると状態中継を止め、観戦者へ spec_off を知らせる。
* ONに戻すと直近スナップショットを観戦者へ送り直す。
*/
handleSpecAllow(ws, att, msg) {
const machineId = clampStr(String(msg.machineId ?? att.machineId ?? ""), MACHINE_ID_MAX_LEN);
if (!machineId) return;
const m = this.machines.get(machineId);
if (!m || att.machineId !== machineId || !m.seats.includes(att.id)) return;
m.specOff = msg.on === false;
this.broadcastSeat(machineId);
void this.persistMachines();
for (const p of this.listPlayers()) {
if (p.ws !== ws && p.att.spectating === machineId) {
this.send(p.ws, { t: "spec_off", machineId, on: !m.specOff });
if (!m.specOff) {
const cached = this.lastGameState.get(machineId);
if (cached) {
this.send(p.ws, { t: "spectate", machineId, from: cached.from, name: cached.name,
payload: cached.payload, snapshot: true, ts: cached.ts });
}
}
}
}
}

/**
 * 観戦フレーム（低fps JPEG data URL）の中継。
 * 送信者はその台に着席している実プレイヤーのみ。サイズ・送信間隔・
 * フロア全体の同時ストリーム台数を制限し、超過時は frame_denied を返す
 * （クライアントはしばらく待って再試行する）。
 */
handleFrame(ws, att, msg) {
const machineId = clampStr(String(msg.machineId ?? ""), MACHINE_ID_MAX_LEN);
if (!machineId || att.machineId !== machineId) return;
const m = this.machines.get(machineId);
if (!m || !m.seats.includes(att.id)) return; // 着席者以外は送れない
if (m.specOff) return; // 観戦OFF中はフレームも中継しない
const img = msg.img;
if (typeof img !== "string" || img.length === 0 || img.length > FRAME_MAX_LEN) return;
if (!img.startsWith("data:image/")) return;

const now = Date.now();
const last = this.lastFrameAt.get(att.id) ?? 0;
if (now - last < FRAME_MIN_INTERVAL_MS) return; // 間隔不足は黙って落とす

// 同時ストリーム枠: 期限切れ（無送信）の枠を掃除してから数える
for (const [mid, s] of this.frameStreams) {
if (now - s.lastAt > FRAME_STREAM_IDLE_MS) this.frameStreams.delete(mid);
}
const cur = this.frameStreams.get(machineId);
if (!cur) {
if (this.frameStreams.size >= MAX_FRAME_STREAMS) {
this.send(ws, { t: "frame_denied", machineId });
return;
}
this.frameStreams.set(machineId, { playerId: att.id, lastAt: now });
} else {
cur.lastAt = now; // 協力台で複数人が送る場合は同じ枠を共有する
}
this.lastFrameAt.set(att.id, now);

const out = { t: "frame", machineId, from: att.id, img };
for (const p of this.listPlayers()) {
if (p.ws !== ws && p.att.spectating === machineId) this.send(p.ws, out);
}
}

/** 対戦申込: 送信者 (challenger) から相手 (host) へ転送する。 */
handleMatchReq(ws, att, msg) {
const toId = clampStr(String(msg.to ?? ""), 64);
const machineId = clampStr(String(msg.machineId ?? ""), MACHINE_ID_MAX_LEN);
if (!toId || !machineId || toId === att.id) return;
const npc = this.npcs.get(toId);
if (npc) { this.handleNpcMatchReq(ws, att, npc, machineId, !!msg.queue); return; }
const target = this.findSocket(toId);
if (!target) { this.send(ws, { t: "match_error", machineId, reason: "相手がフロアにいません" }); return; }
// 募集して座っている相手への参加は即成立（申込の往復なしで対戦開始）
// 4人台(v245): 最初の参加でセッションを作り、定員まで同じセッションへ
// ロビー参加できる。開始はホストの開始ボタン(CPU補充)か定員到達。
const m = this.machines.get(machineId);
if (!msg.queue && m && m.status === "recruiting" && m.seats.includes(toId)) {
const def = NPC_MACHINE_BY_ID[machineId];
const capacity = def ? def.seats : 2;
if (capacity > 2 && m.session) {
const occupied = m.seats.filter(Boolean).length;
if (occupied >= capacity) {
this.send(ws, { t: "match_error", machineId, reason: "満席です。観戦か乱入予約をどうぞ" });
return;
}
if (occupied + 1 >= capacity) m.status = "playing";
this.broadcastSeat(machineId);
this.send(ws, { t: "match_go", machineId, session: m.session, role: "guest", name: target.att.name });
return;
}
const session = crypto.randomUUID();
m.status = capacity > 2 ? "recruiting" : "playing";
m.session = session; // 観戦者がGameSessionDOへ直接購読できるよう公示
this.broadcastSeat(machineId);
this.send(ws, { t: "match_go", machineId, session, role: "guest", name: target.att.name });
this.send(target.ws, { t: "match_go", machineId, session, role: "host", name: att.name });
return;
}
const key = att.id + "->" + toId;
this.pendingReqs.set(key, { machineId, queue: !!msg.queue, ts: Date.now() });
this.send(target.ws, { t: "match_req", from: att.id, name: att.name, machineId, queue: !!msg.queue });
}

/** 対戦申込への回答。受諾で即開始 (match_go) か、乱入キューに積む。 */
handleMatchRes(ws, att, msg) {
const challengerId = clampStr(String(msg.to ?? ""), 64);
const key = challengerId + "->" + att.id;
const req = this.pendingReqs.get(key);
if (!req) return;
this.pendingReqs.delete(key);
const challenger = this.findSocket(challengerId);
if (!msg.accept) {
if (challenger) this.send(challenger.ws, { t: "match_declined", machineId: req.machineId, name: att.name });
return;
}
const session = crypto.randomUUID();
if (req.queue) {
// 乱入: 今のゲームが終わるまで challenger は待機。host の game_state
// finished / stand / 切断で firePendingMatch が match_go を配る。
this.pendingMatches.set(req.machineId, { hostId: att.id, challengerId, session });
if (challenger) this.send(challenger.ws, { t: "match_wait", machineId: req.machineId, name: att.name });
this.send(ws, { t: "match_queued", machineId: req.machineId, name: challenger ? challenger.att.name : "" });
return;
}
{ const m2 = this.getOrCreateMachine(req.machineId); m2.session = session;
const def2 = NPC_MACHINE_BY_ID[req.machineId];
m2.status = def2 && def2.seats > 2 ? "recruiting" : "playing"; this.broadcastSeat(req.machineId); }
if (challenger) this.send(challenger.ws, { t: "match_go", machineId: req.machineId, session, role: "guest", name: att.name });
this.send(ws, { t: "match_go", machineId: req.machineId, session, role: "host", name: challenger ? challenger.att.name : "" });
}

/** 乱入キューの発火: host と challenger の両方へ match_go を配る。 */
firePendingMatch(machineId) {
const pm = this.pendingMatches.get(machineId);
if (!pm) return;
this.pendingMatches.delete(machineId);
const hostNpc = this.npcs.get(pm.hostId) || null;
const host = hostNpc ? null : this.findSocket(pm.hostId);
const challenger = this.findSocket(pm.challengerId);
if ((host || hostNpc) && challenger) {
{ const m3 = this.getOrCreateMachine(machineId); m3.session = pm.session; m3.status = "playing"; this.broadcastSeat(machineId); }
this.send(challenger.ws, { t: "match_go", machineId, session: pm.session, role: "guest", name: hostNpc ? hostNpc.name : host.att.name });
if (host) this.send(host.ws, { t: "match_go", machineId, session: pm.session, role: "host", name: challenger.att.name });
} else if (challenger) {
this.send(challenger.ws, { t: "match_cancelled", machineId });
} else if (host) {
this.send(host.ws, { t: "match_cancelled", machineId });
}
}

/** 切断時に保留中の申込・乱入キューを掃除する。 */
cleanupMatchesOnLeave(att) {
for (const [key, req] of this.pendingReqs) {
if (key.startsWith(att.id + "->") || key.endsWith("->" + att.id)) this.pendingReqs.delete(key);
}
for (const [machineId, pm] of this.pendingMatches) {
if (pm.hostId === att.id || pm.challengerId === att.id) this.firePendingMatch(machineId);
}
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
this.recordScoreInternal(machineId, name, score);
}

/** 戦績記録の本体（プレイヤー・NPC 共通）。記録後は最新戦績を全員へ配信する。 */
recordScoreInternal(machineId, name, score) {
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
