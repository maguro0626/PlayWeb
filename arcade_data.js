/* ============================================================
PlayWeb 仮想ゲームセンター ― 台レジストリ＆フロア定義
------------------------------------------------------------
ゲーム1本 = このレジストリの1件。
新作を追加するときは PW_ARCADE_MACHINES に1件足すだけで、
フロアに台が並び、台パネル・戦績・観戦の対象になる。
フロア本体（arcade.html）のコード変更は不要。

フィールド:
id ゲームID（ポータルの GAMES と一致させる）
title 表示名
emoji 筐体のアイコン（絵柄は後日差し替え可能）
grad 筐体のグラデーション（ポータルと同一）
path 起動先HTML（実在チェックは test_arcade_registry.js）
corner 所属コーナーのキー（PW_ARCADE_CORNERS）
x, y フロア上の筐体中心座標（ワールド座標）
mode 'solo' | 'vs' | 'coop' | 'both'
ゲストは solo のみ着席可。vs/coop/both はログイン必須。
seats 対戦/協力の席数（solo は 1）
spectate 観戦可否（操作・状態の中継で再現する方式）


ワールドは 3840×1440。左 1280×1440 全体が独立したパチ屋
「ルミナスセブン」棟、右 2560×1440 が従来のゲーセン。
ゲーセン側の座標は旧ワールド（2560×1440）の相対配置のまま
OX=1280 を足して移行する（下の変換コード参照）。
境界 x=1280 に間仕切り壁＋出入口（中心 y=1080、幅220）。
パチ屋の島・機種は PW_ARCADE_ISLANDS / PW_ARCADE_SLOT_MODELS
へのデータ登録だけで増やせる（台は島定義から自動生成）。
============================================================ */
window.PW_ARCADE_OX = 1280; // ゲーセン側の旧座標→新座標オフセット
window.PW_ARCADE_WORLD = { w: 3840, h: 1440};
window.PW_ARCADE_PACHIYA = {
x: 0, w: 1280, wallX: 1280, doorY: 1080, doorHalf: 110,
name: 'ルミナスセブン',
};

window.PW_ARCADE_CORNERS = [
{ key: 'puzzle', name: 'パズルコーナー', icon: '🧩', x: 30, y: 30, w: 810, h: 600, color: '#0e7490'},
{ key: 'board', name: 'ボードコーナー', icon: '♟️', x: 870, y: 30, w: 810, h: 600, color: '#92400e'},
{ key: 'card', name: 'カードコーナー', icon: '🃏', x: 1710, y: 30, w: 810, h: 600, color: '#9d174d'},
{ key: 'story', name: 'まったりコーナー', icon: '🌱', x: 30, y: 660, w: 810, h: 420, color: '#15803d'},
{ key: 'rhythm', name: '音ゲー・音楽', icon: '🎵', x: 870, y: 660, w: 810, h: 470, color: '#7c3aed'},
{ key: 'action', name: 'アクションコーナー', icon: '🕹️', x: 1710, y: 660, w: 810, h: 750, color: '#b91c1c'},
{ key: 'slot', name: 'パチ屋ルミナスセブン', icon: '🎰', x: 30, y: 1110, w: 810, h: 300, color: '#b45309'},
{ key: 'entrance', name: '入口ロビー', icon: '✨', x: 870, y: 1160, w: 810, h: 250, color: '#0369a1'},
];

window.PW_ARCADE_MACHINES = [
/* ── パズル ── */
{ id: 'tetris', title: 'テトリス', emoji: '🧱', grad: 'linear-gradient(135deg,#06b6d4,#2563eb)', path: 'tetris.html', corner: 'puzzle', x: 160, y: 200, mode: 'both', seats: 2, spectate: true},
{ id: 'suica', title: 'スイカゲーム', emoji: '🍉', grad: 'linear-gradient(135deg,#4ade80,#16a34a 55%,#ef4444)', path: 'suica.html', corner: 'puzzle', x: 380, y: 200, mode: 'both', seats: 2, spectate: true},
{ id: 'blockblast', title: 'ブロック数独', emoji: '🧩', grad: 'linear-gradient(135deg,#f59e0b,#db2777 55%,#2563eb)', path: 'blockblast.html', corner: 'puzzle', x: 600, y: 200, mode: 'both', seats: 2, spectate: true},
{ id: 'minesweeper', title: 'マインスイーパ', emoji: '💣', grad: 'linear-gradient(135deg,#f43f5e,#881337)', path: 'minesweeper.html', corner: 'puzzle', x: 270, y: 450, mode: 'both', seats: 2, spectate: true},
/* ── ボード ── */
{ id: 'reversi', title: 'オセロ', emoji: '⚫', grad: 'linear-gradient(135deg,#e4e4e7,#71717a)', path: 'reversi.html', corner: 'board', x: 1000, y: 200, mode: 'both', seats: 2, spectate: true},
{ id: 'shogi', title: '将棋', emoji: '☗', grad: 'linear-gradient(135deg,#fde68a,#d97706)', path: 'shogi.html', corner: 'board', x: 1275, y: 200, mode: 'both', seats: 2, spectate: true},
{ id: 'majan', title: '麻雀', emoji: '🀄', grad: 'linear-gradient(135deg,#065f46,#022c22)', path: 'majan.html', corner: 'board', x: 1550, y: 200, mode: 'both', seats: 4, spectate: true},
/* ── カード ── */
{ id: 'daihugou', title: '大富豪', emoji: '👑', grad: 'linear-gradient(135deg,#facc15,#b45309)', path: 'daihugou.html', corner: 'card', x: 1840, y: 200, mode: 'both', seats: 4, spectate: true},
{ id: 'hanahuda', title: '花札', emoji: '🎴', grad: 'linear-gradient(135deg,#881337,#450a0a)', path: 'hanahuda.html', corner: 'card', x: 2060, y: 200, mode: 'both', seats: 2, spectate: true},
{ id: 'uno', title: 'UNO', emoji: '🎨', grad: 'linear-gradient(135deg,#ef4444,#eab308 55%,#2563eb)', path: 'uno.html', corner: 'card', x: 2280, y: 200, mode: 'both', seats: 4, spectate: true},
/* ── まったり（育成・物語・癒し） ── */
{ id: 'rpg', title: 'モンスターライズ', emoji: '⚔️', grad: 'linear-gradient(135deg,#dc2626,#7f1d1d)', path: 'rpg.html', corner: 'story', x: 180, y: 840, mode: 'both', seats: 2, spectate: true},
{ id: 'caring', title: '育成ゲーム', emoji: '🥚', grad: 'linear-gradient(135deg,#f9a8d4,#ec4899)', path: 'caring.html', corner: 'story', x: 430, y: 840, mode: 'coop', seats: 2, spectate: true},
{ id: 'asmr', title: 'ASMR工房', emoji: '🎧', grad: 'linear-gradient(135deg,#a78bfa,#f9a8d4 55%,#fde68a)', path: 'asmr.html', corner: 'story', x: 660, y: 840, mode: 'solo', seats: 1, spectate: false},
/* ── 音ゲー・音楽 ── */
{ id: 'taiko', title: '太鼓の超人', emoji: '🥁', grad: 'linear-gradient(135deg,#e63946,#f59e0b)', path: 'taiko.html', corner: 'rhythm', x: 1000, y: 840, mode: 'both', seats: 2, spectate: true},
{ id: 'starrhythm', title: 'スターリズム', emoji: '⭐', grad: 'linear-gradient(135deg,#ff5d8f,#7c5cff)', path: 'starrhythm.html', corner: 'rhythm', x: 1275, y: 840, mode: 'both', seats: 2, spectate: true},
{ id: 'bandstudio', title: 'みんなのバンドスタジオ', emoji: '🎸', grad: 'linear-gradient(135deg,#f43f5e,#f59e0b 55%,#0ea5e9)', path: 'bandstudio.html', corner: 'rhythm', x: 1550, y: 840, mode: 'coop', seats: 4, spectate: true},
/* ── アクション ── */
{ id: 'survivors', title: 'まじょねこサバイバーズ', emoji: '🐱', grad: 'linear-gradient(135deg,#312e81,#7c3aed 55%,#f59e0b)', path: 'survivors.html', corner: 'action', x: 1840, y: 830, mode: 'coop', seats: 2, spectate: true},
{ id: 'breakout', title: 'ブロック崩し', emoji: '🧆', grad: 'linear-gradient(135deg,#6366f1,#7e22ce)', path: 'blockzushi.html', corner: 'action', x: 2060, y: 830, mode: 'both', seats: 2, spectate: true},
{ id: 'jump', title: 'ジャンプラン', emoji: '👟', grad: 'linear-gradient(135deg,#38bdf8,#22c55e)', path: 'jump.html', corner: 'action', x: 2280, y: 830, mode: 'both', seats: 2, spectate: true},
{ id: 'snake', title: 'スネークアリーナ', emoji: '🐍', grad: 'linear-gradient(135deg,#22c55e,#0ea5e9)', path: 'snake.html', corner: 'action', x: 1840, y: 1120, mode: 'vs', seats: 2, spectate: true},
{ id: 'mofusen', title: 'にゃんこ小戦争', emoji: '🐾', grad: 'linear-gradient(135deg,#ffb340,#ff7847)', path: 'mofusen.html', corner: 'action', x: 2060, y: 1120, mode: 'vs', seats: 2, spectate: true},
{ id: 'knockback', title: 'ふっとばしアリーナ', emoji: '💥', grad: 'linear-gradient(135deg,#f43f5e,#f59e0b 55%,#7c3aed)', path: 'knockback.html', corner: 'action', x: 2280, y: 1120, mode: 'vs', seats: 2, spectate: true},
/* ── スロット（パチ屋棟の実台は PW_ARCADE_SLOT_UNITS。
このレジストリ件は一覧・戦績・観戦のための代表エントリ。
座標は島A南列中央台＝NPCが座る位置の基準） ── */
{ id: 'slot', title: 'パチ屋ルミナスセブン', emoji: '🎰', grad: 'linear-gradient(135deg,#f59e0b,#ef4444 55%,#7c3aed)', path: 'slot.html', corner: 'slot', x: 450, y: 372, mode: 'both', seats: 2, spectate: true},
];

/* ── ゲーセン側を +OX へ移行（パチ屋棟を左に増築） ──────────
スロット代表エントリだけはパチ屋内の座標を直接持つ。
まったりコーナーは旧スロットコーナー跡地（下段）まで広げて
休憩・案内ロビーとして使う。 */
(function () {
var OX = window.PW_ARCADE_OX;
window.PW_ARCADE_CORNERS.forEach(function (c) {
if (c.key === 'slot') {
c.x = 16; c.y = 16; c.w = 1248; c.h = 1408; c.color = '#b91c1c';
} else {
c.x += OX;
if (c.key === 'story') c.h = 750; // 下段（旧スロット跡地）まで拡張
}
});
window.PW_ARCADE_MACHINES.forEach(function (m) {
if (m.id!== 'slot') m.x += OX;
});
})();

/* ── パチ屋の機種レジストリ ──────────────────────────────────
機種を増やすときはここに1件＋島を1件足すだけ。
color: 島・台の主色 / deep: 筐体の深色 / accent: 発光色 /
shell・crown・strip: 遊戯画面（slot.html）の筐体色 /
hue: 遊戯画面2D表示の色相回転（deg） */
window.PW_ARCADE_SLOT_MODELS = {
luminous: {
key: 'luminous', name: 'ルミナスセブン',
color: '#f59e0b', deep: '#2a1052', accent: '#a78bfa',
shell: 0x160a33, crown: 0x3a2370, strip: 0x8a5cff, hue: 0,
},
midnight: {
key: 'midnight', name: 'ミッドナイトセブン',
color: '#38bdf8', deep: '#081a33', accent: '#f472b6',
shell: 0x081a33, crown: 0x0f3a70, strip: 0x38bdf8, hue: 35,
},
};

/* ── パチ屋の島レジストリ ────────────────────────────────────
島 = 背中合わせ2列（北向き列＋南向き列）。cols は1列の台数。
kind: 'slot'（遊戯可能）| 'reserved'（近日導入の予約島。
偽の台は置かず、島枠＋告知だけ描く）。
島を増やすときはここに1件足すだけで台・判定・描画が追随する。 */
window.PW_ARCADE_ISLANDS = [
{ id: 'islandA', kind: 'slot', model: 'luminous', cx: 450, cy: 330, cols: 3, label: 'ルミナスセブン島'},
{ id: 'islandB', kind: 'slot', model: 'midnight', cx: 450, cy: 660, cols: 3, label: 'ミッドナイトセブン島'},
{ id: 'islandP', kind: 'reserved', model: null, cx: 450, cy: 960, cols: 3, label: 'パチンココーナー 近日導入'},
];

/* 島定義から台を自動生成する。
台番号は機種ごとに1..、id は slot1.. の通し（既存セーブ互換のため
ルミナスセブンが slot1〜6、ミッドナイトが slot7〜12）。
設定（1〜6）の割り当てとデータカウンター初期値は、日付シード
から決定的に生成する（arcade_slot.js）ので全端末で同じ配置。
遊戯は元の slot.html を全画面で開く（arcade_slot.js）。 */
window.PW_ARCADE_SLOT_UNITS = (function () {
var units = [];
var serial = 0;
var perModel = {};
window.PW_ARCADE_ISLANDS.forEach(function (isl) {
if (isl.kind!== 'slot') return;
var model = window.PW_ARCADE_SLOT_MODELS[isl.model];
for (var side = 0; side < 2; side++) {
for (var col = 0; col < isl.cols; col++) {
serial++;
perModel[isl.model] = (perModel[isl.model] || 0) + 1;
units.push({
id: 'slot' + serial,
no: perModel[isl.model],
name: model.name,
model: isl.model,
island: isl.id,
face: side === 0? 'N': 'S',
x: isl.cx + (col - (isl.cols - 1) / 2) * 170,
y: isl.cy + (side === 0? -42: 42),
});
}
}
});
return units;
})();
/* カウンター（景品交換所）: パチ屋内・出入口の南側。
メダル購入・換金・景品交換 */
window.PW_ARCADE_SLOT_COUNTER = { x: 1075, y: 1252};

/* ── 屋台・ミニゲーム要素（arcade_fun.js） ──────────────────
筐体レジストリとは別枠の「その場で遊ぶ」要素。
宝箱は日付シードで出現場所が日替わりになる隠し要素。 */
window.PW_ARCADE_FUN_SPOTS = [
{ id: 'mogura', label: '🔨 もぐらたたき台', sub: '30秒・無料でコイン稼ぎ', action: '🔨 遊ぶ', emoji: '🔨', name: 'もぐらたたき', x: 600, y: 450, color: '#b45309'},
{ id: 'pusher', label: '🪙 コイン落とし', sub: '1枚5コイン・払い出しあり', action: '🪙 遊ぶ', emoji: '🪙', name: 'コイン落とし', x: 1275, y: 450, color: '#1d4ed8'},
{ id: 'shateki', label: '🎯 射的屋台', sub: '10発勝負・景品を撃ち落とせ', action: '🎯 遊ぶ', emoji: '🎯', name: '射的', x: 2060, y: 450, color: '#b91c1c'},
{ id: 'janken', label: '✊ じゃんけん道場', sub: 'タロウと3本先取・勝てば30コイン', action: '✊ 勝負', emoji: '✊', name: 'じゃんけん', x: 660, y: 1000, color: '#15803d'},
{ id: 'roulette', label: '🎡 抽選ルーレット', sub: '1日3回・無料の大抽選会', action: '🎡 回す', emoji: '🎡', name: 'ルーレット', x: 1000, y: 1030, color: '#7c3aed'},
];
(function () {
var OX = window.PW_ARCADE_OX;
window.PW_ARCADE_FUN_SPOTS.forEach(function (s) { s.x += OX;});
var spots = [[120, 560], [2440, 560], [2440, 1080], [856, 560], [1275, 90]];
var d = new Date();
var seed = d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate();
var p = spots[seed % spots.length];
window.PW_ARCADE_CHEST = { x: p[0] + OX, y: p[1]};
})();

/* 新台コーナーは v228 で撤去。旧参照が残っていても壊れないよう null。 */
window.PW_ARCADE_NEW_SHELF = null;

/* ── アバター ──────────────────────────────────────────────
着せ替えは「番号の組み合わせ」だけを同期する（通信量を抑える）。
パーツ解放（実績連動）はフェーズ2。フェーズ1は初期パーツのみ。 */
window.PW_ARCADE_AVATAR = {
hairColors: ['#3b2f2f', '#8b5a2b', '#d9a441', '#5b8dd9', '#d95b8a', '#555f6e'],
bodyColors: ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#ec4899', '#14b8a6', '#f97316'],
hairStyles: ['normal', 'cap', 'twin', 'mohawk', 'long', 'ponytail', 'bun', 'twintail', 'bob', 'afro', 'regent', 'braid', 'short', 'hime', 'twinbraid', 'wolf', 'spacebuns', 'sidepony'],
/* NPC用: 色味を落としたグレー系パレット＋ "NPC" 表記で区別する */
npcBodyColors: ['#6b7280', '#78716c', '#64748b', '#71717a'],
};

window.PW_ARCADE_STAMPS = ['👍', '🎉', '👏', '🔥', '😆', '🙏', '💪', '👀', '🎰', '🏆', '😴', '✋'];

/* ── 当たり判定（筐体・装飾にめり込まない） ──────────────────
円（キャラ）vs AABB（筐体・装飾）の押し戻し。椅子・ベンチ・
ダンスフロアは座る/踊る場所なので判定に入れない。
技法: 円と矩形の最近点＋中心が内部なら最小移動ベクトル(MTV)で
押し戻す定番方式（noonat "Intersection Tests in 2D" の
Hit.delta 方式を翻案）。 */
(function () {
var OX = window.PW_ARCADE_OX;
var boxes = [];
function box(cx, cy, w, h, id) {
boxes.push({ x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2, id: id || ''});
}
// 筐体本体（3D: 152×92）。椅子（y+98）は着席位置なので除外
// スロットは代表エントリではなく実台（複数台）に判定を付ける
window.PW_ARCADE_MACHINES.forEach(function (m) { if (m.id!== 'slot') box(m.x, m.y, 152, 92, m.id);});
(window.PW_ARCADE_SLOT_UNITS || []).forEach(function (u) { box(u.x, u.y, 96, 84, u.id);});
// 島の端キャップ（看板柱）と予約島（パチンコ）の島枠
window.PW_ARCADE_ISLANDS.forEach(function (isl) {
var halfW = (isl.cols - 1) / 2 * 170 + 78;
if (isl.kind === 'reserved') {
box(isl.cx, isl.cy, halfW * 2, 150, 'reservedIsland');
} else {
box(isl.cx - halfW - 6, isl.cy, 44, 176, isl.id + 'CapL');
box(isl.cx + halfW + 6, isl.cy, 44, 176, isl.id + 'CapR');
}
});
// 間仕切り壁（出入口 y970〜1190 だけ通れる）
var P = window.PW_ARCADE_PACHIYA;
var doorTop = P.doorY - P.doorHalf, doorBot = P.doorY + P.doorHalf;
box(P.wallX, doorTop / 2, 44, doorTop, 'pachiyaWallN');
box(P.wallX, (doorBot + 1440) / 2, 44, 1440 - doorBot, 'pachiyaWallS');
// パチ屋内装飾: カウンター・景品棚・自販機・休憩ベンチ脇の植栽
var counter = window.PW_ARCADE_SLOT_COUNTER;
box(counter.x, counter.y, 210, 84, 'prize');
box(1075, 1128, 210, 44, 'prizeShelf');
box(1090, 300, 86, 62, 'pachiyaVending');
box(1090, 470, 120, 60, 'pachiyaRest');
[[70, 90], [70, 1360], [1190, 90], [1190, 1360]].forEach(function (p) { box(p[0], p[1], 40, 40, 'plant');});
// 装飾（arcade.html の DECOR と一致させること。旧座標+OX）
[[70, 90], [2490, 90], [70, 1360], [2490, 1360], [856, 90], [1704, 90], [856, 1360], [1704, 1360]]
.forEach(function (p) { box(p[0] + OX, p[1], 40, 40, 'plant');});
[[1960, 1330], [2050, 1330], [2140, 1330]].forEach(function (p) { box(p[0] + OX, p[1], 64, 58, 'gacha');});
box(1520 + OX, 1168, 120, 40, 'rankBoard');
box(1740 + OX, 1268, 92, 56, 'jukebox');
box(1520 + OX, 1272, 132, 44, 'omikuji');
box(875 + OX, 1306, 86, 62, 'vending');
box(2280 + OX, 1318, 150, 96, 'crane');
box(700 + OX, 645, 170, 32, 'bulletin');
box(2280 + OX, 480, 120, 84, 'purikura');
box(358 + OX, 976, 20, 20, 'photoPole'); box(502 + OX, 976, 20, 20, 'photoPole');
box(1025 + OX, 1346, 18, 18, 'archPole'); box(1525 + OX, 1346, 18, 18, 'archPole');
// 入口ロビーの案内板（旧スロット跡地の休憩・案内ロビー）
box(430 + OX, 1210, 220, 48, 'guideBoard');
// 屋台・ミニゲーム要素（arcade_fun.js）。宝箱は拾う物なので判定なし
(window.PW_ARCADE_FUN_SPOTS || []).forEach(function (s) { box(s.x, s.y, 150, 84, 'fun_' + s.id);});

function clamp(v, a, b) { return Math.max(a, Math.min(b, v));}
/* 円がどの箱とも重なっているか */
function blocked(x, y, r) {
for (var i = 0; i < boxes.length; i++) {
var b = boxes[i];
var nx = clamp(x, b.x1, b.x2), ny = clamp(y, b.y1, b.y2);
var dx = x - nx, dy = y - ny;
if (dx * dx + dy * dy < r * r) return b;
}
return null;
}
/* p {x,y} を箱の外へ押し戻す（破壊的）。押し戻したら true */
function resolve(p, r) {
var moved = false;
for (var iter = 0; iter < 3; iter++) {
var hit = false;
for (var i = 0; i < boxes.length; i++) {
var b = boxes[i];
var nx = clamp(p.x, b.x1, b.x2), ny = clamp(p.y, b.y1, b.y2);
var dx = p.x - nx, dy = p.y - ny;
var d2 = dx * dx + dy * dy;
if (d2 >= r * r) continue;
hit = true; moved = true;
if (d2 > 0.0001) {
var d = Math.sqrt(d2);
p.x = nx + dx / d * r;
p.y = ny + dy / d * r;
} else {
// 中心が箱の中: 最も浅い辺から出す（MTV）
var left = p.x - b.x1, right = b.x2 - p.x, top = p.y - b.y1, bot = b.y2 - p.y;
var m = Math.min(left, right, top, bot);
if (m === left) p.x = b.x1 - r;
else if (m === right) p.x = b.x2 + r;
else if (m === top) p.y = b.y1 - r;
else p.y = b.y2 + r;
}
}
if (!hit) break;
}
return moved;
}
window.PW_ARCADE_COLLIDE = { boxes: boxes, blocked: blocked, resolve: resolve};
})();
