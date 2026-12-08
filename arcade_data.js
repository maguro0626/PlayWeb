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
isNew true で入口の新台コーナーにも展示される
============================================================ */
window.PW_ARCADE_WORLD = { w: 2560, h: 1440};

window.PW_ARCADE_CORNERS = [
{ key: 'puzzle', name: 'パズルコーナー', icon: '🧩', x: 30, y: 30, w: 810, h: 600, color: '#0e7490'},
{ key: 'board', name: 'ボードコーナー', icon: '♟️', x: 870, y: 30, w: 810, h: 600, color: '#92400e'},
{ key: 'card', name: 'カードコーナー', icon: '🃏', x: 1710, y: 30, w: 810, h: 600, color: '#9d174d'},
{ key: 'story', name: 'まったりコーナー', icon: '🌱', x: 30, y: 660, w: 810, h: 420, color: '#15803d'},
{ key: 'rhythm', name: '音ゲー・音楽', icon: '🎵', x: 870, y: 660, w: 810, h: 470, color: '#7c3aed'},
{ key: 'action', name: 'アクションコーナー', icon: '🕹️', x: 1710, y: 660, w: 810, h: 750, color: '#b91c1c'},
{ key: 'slot', name: 'スロットコーナー', icon: '🎰', x: 30, y: 1110, w: 810, h: 300, color: '#b45309'},
{ key: 'entrance', name: '入口・新台コーナー', icon: '✨', x: 870, y: 1160, w: 810, h: 250, color: '#0369a1'},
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
/* ── スロット（入口近くのスロットコーナー。新台として入口にも展示） ── */
{ id: 'slot', title: 'スロットホール', emoji: '🎰', grad: 'linear-gradient(135deg,#f59e0b,#ef4444 55%,#7c3aed)', path: 'slot.html', corner: 'slot', x: 330, y: 1260, mode: 'both', seats: 2, spectate: true, isNew: true},
];

/* 入口・新台コーナーの展示位置（isNew の台をここにも小さく並べる） */
window.PW_ARCADE_NEW_SHELF = { x: 1000, y: 1245, gap: 150};

/* ── アバター ──────────────────────────────────────────────
着せ替えは「番号の組み合わせ」だけを同期する（通信量を抑える）。
パーツ解放（実績連動）はフェーズ2。フェーズ1は初期パーツのみ。 */
window.PW_ARCADE_AVATAR = {
hairColors: ['#3b2f2f', '#8b5a2b', '#d9a441', '#5b8dd9', '#d95b8a', '#555f6e'],
bodyColors: ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#ec4899', '#14b8a6', '#f97316'],
hairStyles: ['normal', 'cap', 'twin', 'mohawk'],
/* NPC用: 色味を落としたグレー系パレット＋ "NPC" 表記で区別する */
npcBodyColors: ['#6b7280', '#78716c', '#64748b', '#71717a'],
};

window.PW_ARCADE_STAMPS = ['👍', '🎉', '👏', '🔥', '😆', '🙏', '💪', '👀', '🎰', '🏆', '😴', '✋'];
