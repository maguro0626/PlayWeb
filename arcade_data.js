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


ワールドは 5280×2480。左端 1280×2480 が独立したスロット棟
「ルミナスセブン」、右 4000×2480 がゲーセン。
v241（2026-12-14 本人決定）: パチンコ『P 星屑ラグーン』と
パチンコゾーン＋連絡通路（計1440幅）を廃止し、空いた分を
ゲーセンへ編入した（ゲーセン幅 2560→4000）。スロットは
左端のまま 1列5台×10列（列ピッチ230・全列南向き）。
1〜2列目=ルミナスセブン（10台）、3〜4列目=まじょさば（10台）、
5〜10列目=空き列（各機種2列ずつ）。
ゲーセン側の台配置は旧ワールド（2560×1440）の相対配置のまま
OX=1280 を足して移行する（下の変換コード参照）。東側
x3800〜5280 は拡張プロムナード、南中央 x2680〜3880／
y1580〜2340 は PrayCraft 専用コーナー用に確保済み
（PW_ARCADE_PRAYCRAFT。筐体2台はデータ登録で追加する）。
境界 x=1280 に間仕切り壁＋出入口（中心 y=1240、幅220。
5列目と6列目の間の通路中心に合わせた）。
列・機種は PW_ARCADE_ROWS / PW_ARCADE_SLOT_MODELS への
データ登録だけで増やせる（台は列定義から自動生成。
空き列は kind を 'slot' にして model を指定するだけ）。
============================================================ */
window.PW_ARCADE_OX = 1280; // ゲーセン側の旧座標→新座標オフセット
window.PW_ARCADE_WORLD = { w: 5280, h: 2480};
/* v241: スロット x0〜1280（左端）／ゲーセン x1280〜5280。
既存 slot/majo は同id継続で座標だけ -1440（セッション・
クレジット・設定配置は id キーなので不変）。
境界壁 x=1280、出入口 y1240 幅220。 */
window.PW_ARCADE_ZONES = [
{ key: 'slot', name: 'スロットゾーン', icon: '🎰', x: 0, w: 1280,
  wallX: 1280, doorY: 1240, doorHalf: 110, color: '#b91c1c', deep: '#450a0a' },
];
/* 旧名互換: PACHIYA はスロットゾーンを指す */
window.PW_ARCADE_PACHIYA = {
x: 0, w: 1280, wallX: 1280, doorY: 1240, doorHalf: 110,
name: 'ルミナスセブン',
};
/* PrayCraft 専用コーナー（確保済み空きスペース。実装は別担当）。
ゲーセン中央 x=3280 を中心に、筐体2台（サバイバル／
クリエイティブ）＋周辺の歩行・観戦スペースを確保する。
台を置くときは PW_ARCADE_MACHINES へ cabinets の座標で
1件ずつ登録するだけで、フロア・一覧・戦績・観戦に乗る。 */
window.PW_ARCADE_PRAYCRAFT = {
corner: { x: 2680, y: 1580, w: 1200, h: 760 },
cabinets: [
{ id: 'praycraft-survival', mode: 'survival', x: 3060, y: 1900 },
{ id: 'praycraft-creative', mode: 'creative', x: 3500, y: 1900 },
],
};

window.PW_ARCADE_CORNERS = [
{ key: 'puzzle', name: 'パズルコーナー', icon: '🧩', x: 30, y: 30, w: 810, h: 600, color: '#0e7490'},
{ key: 'board', name: 'ボードコーナー', icon: '♟️', x: 870, y: 30, w: 810, h: 600, color: '#92400e'},
{ key: 'card', name: 'カードコーナー', icon: '🃏', x: 1710, y: 30, w: 810, h: 600, color: '#9d174d'},
{ key: 'story', name: 'まったりコーナー', icon: '🌱', x: 30, y: 660, w: 810, h: 420, color: '#15803d'},
{ key: 'rhythm', name: '音ゲー・音楽', icon: '🎵', x: 870, y: 660, w: 810, h: 470, color: '#7c3aed'},
{ key: 'action', name: 'アクションコーナー', icon: '🕹️', x: 1710, y: 660, w: 810, h: 750, color: '#b91c1c'},
{ key: 'slot', name: 'スロットゾーン', icon: '🎰', x: 30, y: 1110, w: 810, h: 300, color: '#b45309'},
{ key: 'entrance', name: '入口ロビー', icon: '✨', x: 870, y: 1160, w: 810, h: 250, color: '#0369a1'},
/* PrayCraft 専用コーナー（絶対座標。OX変換の対象外。下の変換参照） */
{ key: 'praycraft', name: 'PrayCraftコーナー', icon: '⛏️', x: 2680, y: 1580, w: 1200, h: 760, color: '#65a30d'},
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
{ id: 'crepe_biyori', title: 'クレープ日和', emoji: '🍓', grad: 'linear-gradient(135deg,#ff5252,#ffe5bf 60%,#0c9396)', path: 'crepe_biyori.html', corner: 'story', x: 180, y: 1140, mode: 'vs', seats: 2, spectate: true},
{ id: 'rakko', title: 'ラッコダイブ！', emoji: '🦦', grad: 'linear-gradient(155deg,#86fff0,#008abd,#002941)', path: 'rakko.html', corner: 'story', x: 430, y: 1140, mode: 'vs', seats: 2, spectate: true},
/* ── 音ゲー・音楽 ── */
{ id: 'taiko', title: '太鼓の超人', emoji: '🥁', grad: 'linear-gradient(135deg,#e63946,#f59e0b)', path: 'taiko.html', corner: 'rhythm', x: 1000, y: 840, mode: 'both', seats: 2, spectate: true},
{ id: 'starrhythm', title: 'スターリズム', emoji: '⭐', grad: 'linear-gradient(135deg,#ff5d8f,#7c5cff)', path: 'starrhythm.html', corner: 'rhythm', x: 1275, y: 840, mode: 'both', seats: 2, spectate: true},
{ id: 'bandstudio', title: 'みんなのバンドスタジオ', emoji: '🎸', grad: 'linear-gradient(135deg,#f43f5e,#f59e0b 55%,#0ea5e9)', path: 'bandstudio.html', corner: 'rhythm', x: 1550, y: 840, mode: 'coop', seats: 2, spectate: true},
/* ── アクション ── */
{ id: 'survivors', title: 'まじょねこサバイバーズ', emoji: '🐱', grad: 'linear-gradient(135deg,#312e81,#7c3aed 55%,#f59e0b)', path: 'survivors.html', corner: 'action', x: 1840, y: 830, mode: 'coop', seats: 2, spectate: true},
{ id: 'breakout', title: 'ブロック崩し', emoji: '🧆', grad: 'linear-gradient(135deg,#6366f1,#7e22ce)', path: 'blockzushi.html', corner: 'action', x: 2060, y: 830, mode: 'both', seats: 2, spectate: true},
{ id: 'jump', title: 'ジャンプラン', emoji: '👟', grad: 'linear-gradient(135deg,#38bdf8,#22c55e)', path: 'jump.html', corner: 'action', x: 2280, y: 830, mode: 'both', seats: 2, spectate: true},
{ id: 'snake', title: 'スネークアリーナ', emoji: '🐍', grad: 'linear-gradient(135deg,#22c55e,#0ea5e9)', path: 'snake.html', corner: 'action', x: 1840, y: 1120, mode: 'vs', seats: 2, spectate: true},
{ id: 'mofusen', title: 'にゃんこ小戦争', emoji: '🐾', grad: 'linear-gradient(135deg,#ffb340,#ff7847)', path: 'mofusen.html', corner: 'action', x: 2060, y: 1120, mode: 'vs', seats: 2, spectate: true},
{ id: 'knockback', title: 'ふっとばしアリーナ', emoji: '💥', grad: 'linear-gradient(135deg,#f43f5e,#f59e0b 55%,#7c3aed)', path: 'knockback.html', corner: 'action', x: 2280, y: 1120, mode: 'vs', seats: 2, spectate: true},
/* ── スロット（パチ屋棟の実台は PW_ARCADE_SLOT_UNITS。
このレジストリ件は一覧・戦績・観戦のための代表エントリ。
座標は1列目中央台（slot3）＝オフラインNPCが座る位置の基準） ── */
{ id: 'slot', title: 'スロットゾーン ルミナスセブン', emoji: '🎰', grad: 'linear-gradient(135deg,#f59e0b,#ef4444 55%,#7c3aed)', path: 'slot.html', corner: 'slot', x: 480, y: 206, mode: 'both', seats: 2, spectate: true},
];

/* ── ゲーセン側を +OX へ移行（スロット棟が左端） ─────────────
スロット代表エントリと PrayCraft コーナーは絶対座標を直接持つ。
まったりコーナーは旧スロットコーナー跡地（下段）まで広げて
休憩・案内ロビーとして使う。 */
(function () {
var OX = window.PW_ARCADE_OX;
window.PW_ARCADE_CORNERS.forEach(function (c) {
if (c.key === 'slot') {
c.x = 16; c.y = 16; c.w = 1248; c.h = 2448; c.color = '#b91c1c';
} else if (c.key === 'praycraft') {
/* 絶対座標のまま（ゲーセン中央の確保スペース） */
} else {
c.x += OX;
/* v232/v233: 縦増築分（南プロムナード）までコーナー床を拡張。
台配置は旧座標のまま、床だけ南端（y2450）まで伸ばす */
if (c.key === 'story') c.h = 1790;
if (c.key === 'action') c.h = 1790;
if (c.key === 'entrance') c.h = 1290;
}
});
window.PW_ARCADE_MACHINES.forEach(function (m) {
if (m.id!== 'slot') m.x += OX;
});
})();

/* ── PrayCraft（絶対座標。OX変換の対象外なので変換後に登録） ──
path にクエリを付けると起動時の ?pw_room= 付加と衝突するため、
ワールド判定は台id（pw_machine）／?world= で行う。 */
window.PW_ARCADE_MACHINES.push(
{ id: 'praycraft-survival', title: 'PrayCraft サバイバル', emoji: '⛏️', grad: 'linear-gradient(135deg,#65a30d,#166534 55%,#0ea5e9)', path: 'praycraft.html', corner: 'praycraft', x: 3060, y: 1900, mode: 'coop', seats: 4, spectate: true},
{ id: 'praycraft-creative', title: 'PrayCraft クリエイティブ', emoji: '🧱', grad: 'linear-gradient(135deg,#f59e0b,#65a30d 55%,#0ea5e9)', path: 'praycraft.html', corner: 'praycraft', x: 3500, y: 1900, mode: 'coop', seats: 4, spectate: true}
);

/* ── パチ屋の機種レジストリ ──────────────────────────────────
機種を増やすときはここに1件足し、空き列の model に指定するだけ。
color: 列・台の主色 / deep: 筐体の深色 / accent: 発光色 /
page: 遊戯画面HTML（iframe埋め込み先） /
idPrefix: 台idの接頭辞（セッション保存キーになるので変更禁止） /
genre: 列看板のジャンル表記 / emoji: 台一覧・2D筐体の絵柄 /
shell・crown・strip: 遊戯画面（slot.html）の筐体色 /
hue: 遊戯画面2D表示の色相回転（deg）
ミッドナイトセブンは v232 の10列化で一旦撤去（定義は将来の
空き列への再導入用に保持。旧台 slot7〜12 のセッションは
arcade_slot.js が残台へ移行する）。 */
window.PW_ARCADE_SLOT_MODELS = {
luminous: {
key: 'luminous', name: 'ルミナスセブン', genre: 'ジャグラー系',
page: 'slot.html', idPrefix: 'slot', emoji: '🎰',
color: '#f59e0b', deep: '#2a1052', accent: '#a78bfa',
shell: 0x160a33, crown: 0x3a2370, strip: 0x8a5cff, hue: 0,
},
majosaba: {
key: 'majosaba', name: 'まじょさば', genre: 'アニメスロット',
page: 'majosaba_slot.html', idPrefix: 'majo', emoji: '🐱',
color: '#ec4899', deep: '#2e1065', accent: '#fbbf24',
shell: 0x2e1065, crown: 0x6d28d9, strip: 0xec4899, hue: 0,
},
midnight: {
key: 'midnight', name: 'ミッドナイトセブン', genre: 'ジャグラー系',
page: 'slot.html', idPrefix: 'slotM', emoji: '⭐',
color: '#38bdf8', deep: '#081a33', accent: '#f472b6',
shell: 0x081a33, crown: 0x0f3a70, strip: 0x38bdf8, hue: 35,
},
};

/* ── パチ屋の列レジストリ（1列5台×10列・全列南向き） ─────────
列ピッチ230（筐体奥行84＋椅子・通路146。v233で156→230へ拡張し、
椅子背後〜次列筐体の空きは約7→約81で人がすれ違える幅にした）。
台x = 150,315,480,645,810（ピッチ165）。西通路 x<102、東通路
x>918（出入口・カウンター・自販機・休憩は東通路側）。
列中心 cx=480、列枠は x80〜880。1列目 cy=206 は不変
（ルミナス5台の座標・セーブ互換を保ち、南へだけ広げる）。
kind: 'slot'（遊戯可能）| 'reserved'（空き列。偽の台は置かず、
列枠＋台座＋看板で「空き・近日導入」と分かる形に描く。
台を足すときは kind:'slot' と model を指定するだけで、
台生成・当たり判定・描画・台一覧が追随する）。
PW_ARCADE_ISLANDS は旧名互換のエイリアス（同じ配列）。 */
window.PW_ARCADE_ROWS = (function () {
/* 2026-12-13 本人指示: 各機種2列ずつ（1〜2列目ルミナスセブン10台、
3〜4列目まじょさば10台、5〜10列目空き）。台idは機種内通し番号で
slot1〜10 / majo1〜10。既存 slot1〜5・majo1〜5 は同id・同列のまま
継続するのでセッション/クレジットは移行不要で保持される。 */
/* v241: スロット10列のみ（左端 zoneX=0）。列id row1〜10、
台id slot1〜10/majo1〜10 は従来通り同id継続。 */
var zoneDefs = [
{ zone: 'slot', zoneX: 0, idPrefix: 'row', defs: [
{ kind: 'slot', model: 'luminous' },
{ kind: 'slot', model: 'luminous' },
{ kind: 'slot', model: 'majosaba' },
{ kind: 'slot', model: 'majosaba' },
] },
];
var emptyColors = ['#38bdf8', '#34d399', '#a78bfa', '#fb923c', '#f472b6', '#22d3ee', '#facc15', '#94a3b8'];
var rows = [];
zoneDefs.forEach(function (z) {
for (var i = 0; i < 10; i++) {
var d = z.defs[i] || { kind: 'reserved', model: null };
var model = d.model ? window.PW_ARCADE_SLOT_MODELS[d.model] : null;
rows.push({
id: z.idPrefix + (i + 1), row: i + 1, kind: d.kind, model: d.model,
zone: z.zone, zoneX: z.zoneX,
cx: z.zoneX + 480, cy: 206 + i * 230, cols: 5,
color: model ? model.color : emptyColors[i % emptyColors.length],
label: (i + 1) + '列目 ' + (model ? model.name : '空き（近日導入）'),
});
}
});
return rows;
})();
window.PW_ARCADE_ISLANDS = window.PW_ARCADE_ROWS;

/* 列定義から台を自動生成する。
台番号は機種ごとに1..5、id は機種の idPrefix+番号
（ルミナスセブン slot1〜5 は旧配置と同idでセーブ互換、
まじょさば majo1〜5 は新規キーで旧台と混ざらない）。
設定（1〜6）の割り当てとデータカウンター初期値は、日付シード
から決定的に生成する（arcade_slot.js）ので全端末で同じ配置。
遊戯は機種の page を全画面iframeで開く（arcade_slot.js）。 */
window.PW_ARCADE_SLOT_UNITS = (function () {
var units = [];
var perModel = {};
window.PW_ARCADE_ROWS.forEach(function (row) {
if (row.kind!== 'slot') return;
var model = window.PW_ARCADE_SLOT_MODELS[row.model];
for (var col = 0; col < row.cols; col++) {
perModel[row.model] = (perModel[row.model] || 0) + 1;
units.push({
id: (model.idPrefix || model.key) + perModel[row.model],
no: perModel[row.model],
name: model.name,
model: row.model,
kind: row.kind,
zone: row.zone,
island: row.id,
row: row.row,
face: 'S',
x: row.zoneX + 150 + col * 165,
y: row.cy,
});
}
});
return units;
})();
/* カウンター（景品交換所）: スロット棟東通路・出入口の南側。
メダル購入/換金/景品交換（arcade_slot.js）。 */
window.PW_ARCADE_COUNTERS = {
slot: { x: 1100, y: 1471 },
};
window.PW_ARCADE_SLOT_COUNTER = window.PW_ARCADE_COUNTERS.slot;

/* ── 屋台・ミニゲーム要素（arcade_fun.js） ──────────────────
筐体レジストリとは別枠の「その場で遊ぶ」要素。
宝箱は日付シードで出現場所が日替わりになる隠し要素。 */
window.PW_ARCADE_FUN_SPOTS = [
{ id: 'mogura', label: '🔨 もぐらたたき台', sub: '30秒・無料でコイン稼ぎ', action: '🔨 遊ぶ', emoji: '🔨', name: 'もぐらたたき', x: 600, y: 450, color: '#b45309'},
{ id: 'pusher', label: '🪙 コイン落とし', sub: '1枚50コイン・払い出しあり', action: '🪙 遊ぶ', emoji: '🪙', name: 'コイン落とし', x: 1275, y: 450, color: '#1d4ed8'},
{ id: 'shateki', label: '🎯 射的屋台', sub: '10発勝負・景品を撃ち落とせ', action: '🎯 遊ぶ', emoji: '🎯', name: '射的', x: 2060, y: 450, color: '#b91c1c'},
{ id: 'janken', label: '✊ じゃんけん道場', sub: 'タロウと3本先取・勝てば300コイン', action: '✊ 勝負', emoji: '✊', name: 'じゃんけん', x: 660, y: 1000, color: '#15803d'},
{ id: 'roulette', label: '🎡 抽選ルーレット', sub: '1日3回・無料の大抽選会', action: '🎡 回す', emoji: '🎡', name: 'ルーレット', x: 1000, y: 1030, color: '#7c3aed'},
];
(function () {
var OX = window.PW_ARCADE_OX;
window.PW_ARCADE_FUN_SPOTS.forEach(function (s) { s.x += OX;});
var spots = [[120, 560], [2440, 560], [2440, 1080], [856, 560], [1275, 90], [3400, 1080]];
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
// 列の東端キャップ（列番号看板柱 x900）。空き列の台座は低い
// プラットフォームとして歩ける（死んだ空間にしない）ため判定なし。
// 西端に柱を置くと西通路が列ごとに分断されるので置かない。
window.PW_ARCADE_ROWS.forEach(function (row) {
box(row.zoneX + 900, row.cy, 36, 100, row.id + 'CapR');
});
// 間仕切り壁 x=1280（出入口 y1130〜1350 だけ通れる）
[1280].forEach(function (wallX) {
var doorTop = 1240 - 110, doorBot = 1240 + 110;
box(wallX, doorTop / 2, 44, doorTop, 'zoneWallN' + wallX);
box(wallX, (doorBot + window.PW_ARCADE_WORLD.h) / 2, 44, window.PW_ARCADE_WORLD.h - doorBot, 'zoneWallS' + wallX);
});
// スロット棟内装飾: カウンター・自販機・休憩スペース・植栽
Object.keys(window.PW_ARCADE_COUNTERS).forEach(function (z) {
var counter = window.PW_ARCADE_COUNTERS[z];
box(counter.x, counter.y, 210, 84, 'prize_' + z);
});
box(1090, 321, 86, 62, 'zoneVending');
box(1090, 551, 120, 60, 'zoneRest');
[[70, 90], [70, 2400], [1190, 90], [1190, 2400], [1190, 781]].forEach(function (p) { box(p[0], p[1], 40, 40, 'plant');});
// 拡張プロムナード（東側）の植栽
[[3920, 90], [5180, 90], [3920, 2400], [5180, 2400]].forEach(function (p) { box(p[0], p[1], 40, 40, 'plant');});
// 装飾（arcade.html の DECOR と一致させること。旧座標+OX）
[[70, 90], [2490, 90], [70, 2400], [2490, 2400], [856, 90], [1704, 90], [856, 2400], [1704, 2400]]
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

/* 台を選ぶ前から、最初の操作と目的を伝える。検索用の別名は表示しない。 */
window.PW_MACHINE_GUIDES = {
  tetris:['ブロックを回してすき間を埋めよう。横一列がそろうと消えるよ。','落ちもの'],
  suica:['同じくだものを重ねて大きくしよう。高く積みすぎないように！','果物 フルーツ'],
  blockblast:['木のピースを空きマスに置こう。縦・横・3×3のどれかを埋めると消えるよ。','数独 すうどく'],
  minesweeper:['数字は周りにある地雷の数。地雷を避けて安全なマスを全部開こう。','地雷 マインスイーパー'],
  reversi:['相手の石をはさめるマスに置こう。四隅を取るとひっくり返されないよ。','リバーシ'],
  shogi:['駒を選んで移動先を指定。取った駒も使って相手の王を詰ませよう。','しょうぎ'],
  majan:['同じ牌や連続した数字を集めよう。まずは3枚組を4つと同じ牌2枚を目指そう。','まあじゃん マージャン'],
  daihugou:['場より強いカードを同じ枚数で出そう。最初に手札をなくせば大富豪！','だいふごう トランプ'],
  hanahuda:['手札と同じ月の札を場から集めよう。役ができたら、続けるか決めよう。','はなふだ こいこい'],
  uno:['場と同じ色か数字のカードを出そう。残り1枚になったら宣言を忘れずに！','ウノ'],
  rpg:['最初の相棒を選んで冒険へ。フィールドを歩いてモンスターを育てよう。','冒険 RPG'],
  caring:['おなかと気分を見ながら、ごはんや遊びでお世話をしよう。','いくせい たまご モンスター'],
  asmr:['作業台をたたいたり、なぞったり。素材を変えて音の違いを楽しもう。','工房 こうぼう 癒し'],
  crepe_biyori:['生地を薄く広げて、縁が焼けたらひっくり返そう。仕上げのトッピングも自由！','くれーぷびより 料理'],
  rakko:['泳ぐ向きを変えて真珠を集めよう。持ち帰るか、さらに深く潜るか決めよう。','海 水中'],
  taiko:['赤は太鼓の面、青はふち。音符が判定枠に重なった瞬間にたたこう。','たいこ ドラム'],
  starrhythm:['星が判定ラインに重なったら、同じレーンをタップしよう。','リズム'],
  bandstudio:['好きな曲とパートを選ぼう。最初はガイドで担当楽器の弾き方を練習できるよ。','作曲 合奏'],
  survivors:['敵の群れをかわして経験値を集めよう。レベルが上がったら強化を選ぼう。','猫 魔女'],
  breakout:['ボールの落ちる位置にバーを動かそう。跳ね返してブロックを全部消そう。','ぶろっくくずし 寿司'],
  jump:['足場の端を狙ってジャンプ！ 着地する先を見ながら走ろう。','ランナー'],
  snake:['エサを集めて体を伸ばそう。ブーストで相手の先に回り込めるよ。','へび 蛇'],
  mofusen:['お金がたまったら仲間を出撃させよう。自分の拠点を守って相手の拠点を攻めよう。','もふせん 猫'],
  knockback:['相手に近づいて攻撃！ 足場から落ちないように相手を外へふっとばそう。','格闘'],
  'praycraft-survival':['世界を歩いて素材を集めよう。ブロックを壊して、最初の拠点を作ろう。','プレイクラフト'],
  'praycraft-creative':['好きなブロックを選んで置こう。地形を生かして自由に建築しよう。','プレイクラフト'],
  slot:['メダルを入れてレバーを引き、3つのリールを止めよう。','まじょさば まじょねこ']
};
