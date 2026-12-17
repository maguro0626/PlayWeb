/* ============================================================
   arcade_gacha.js — ゲーセン内ガチャ＋コイン経済モジュール
   店内コインで回すカプセルガチャ。景品は着せ替えパーツ
   （avatar.acc / wing / cape / outfit / extra 番号、髪型は
   avatar.style 番号）と称号（avatar.title 番号）。
   カテゴリごとに1つ装備できる。入手経路は source で区別し、
   ガチャ排出は source==='gacha' のみ（crane / counter / game は
   それぞれクレーン・景品交換所・各ゲーム条件で入手）。
   保存: localStorage pw_arcade_wallet_v1（JSON一括）
   公開 API: window.PWArcadeGacha
   ============================================================ */
(function () {
  'use strict';
  var root = (typeof window !== 'undefined') ? window : globalThis;
  if (root.PWArcadeGacha) return;

  /* ---------------- 定数 ---------------- */
  var STORE_KEY = 'pw_arcade_wallet_v1';
  /* 報酬×10増額（2026-12-14）に合わせ価格・還元・初期残高も×10。
     既存残高は減らさない（新規初期残高のみ3,000） */
  var PULL_COST = 1000;
  var INITIAL_COINS = 3000;
  var RATES = { N: 0.60, R: 0.25, SR: 0.12, SSR: 0.03 };
  var REFUND = { N: 100, R: 300, SR: 800, SSR: 2000 };
  var PITY_SR = 10;    /* 10連でSR以上保証 */
  var PITY_SSR = 30;   /* 30連でSSR天井 */
  var SOFT_FROM = 20;  /* 20連目以降SSR率+2%/回 */

  /* 景品プール。id は 'accN' / 'titleN'（番号は同期仕様で固定） */
  var PRIZES = [
    /* SSR */
    { id: 'acc3',    name: '王冠',             emoji: '👑', rarity: 'SSR', type: 'acc',   acc: 3 },
    { id: 'acc4',    name: '天使の輪',         emoji: '😇', rarity: 'SSR', type: 'acc',   acc: 4 },
    { id: 'title8',  name: '伝説の客',         emoji: '✨', rarity: 'SSR', type: 'title', title: 8 },
    /* SR */
    { id: 'acc1',    name: '猫耳',             emoji: '🐱', rarity: 'SR',  type: 'acc',   acc: 1 },
    { id: 'acc10',   name: 'にゃん太帽子',     emoji: '🐾', rarity: 'SR',  type: 'acc',   acc: 10 },
    { id: 'acc11',   name: 'メイドヘッドドレス', emoji: '🤍', rarity: 'SR',  type: 'acc',   acc: 11 },
    { id: 'acc12',   name: '魔法使い帽子',     emoji: '🧙', rarity: 'SR',  type: 'acc',   acc: 12 },
    { id: 'title2',  name: 'ガチャの神',       emoji: '🔮', rarity: 'SR',  type: 'title', title: 2 },
    /* R */
    { id: 'acc2',    name: 'リボン',           emoji: '🎀', rarity: 'R',   type: 'acc',   acc: 2 },
    { id: 'acc5',    name: 'サングラス',       emoji: '🕶️', rarity: 'R',   type: 'acc',   acc: 5 },
    { id: 'acc6',    name: '星の髪飾り',       emoji: '⭐', rarity: 'R',   type: 'acc',   acc: 6 },
    { id: 'acc7',    name: 'ヘッドホン',       emoji: '🎧', rarity: 'R',   type: 'acc',   acc: 7 },
    { id: 'acc8',    name: '悪魔の角',         emoji: '😈', rarity: 'R',   type: 'acc',   acc: 8 },
    { id: 'title6',  name: '翠ちゃんの友達',   emoji: '🐈', rarity: 'R',   type: 'title', title: 6 },
    { id: 'title7',  name: '景品コレクター',   emoji: '🏆', rarity: 'R',   type: 'title', title: 7 },
    /* N */
    { id: 'acc9',    name: '花飾り',           emoji: '🌸', rarity: 'N',   type: 'acc',   acc: 9 },
    { id: 'title1',  name: '常連さん',         emoji: '☕', rarity: 'N',   type: 'title', title: 1 },
    { id: 'title3',  name: 'スロットのヌシ',   emoji: '🎰', rarity: 'N',   type: 'title', title: 3 },
    { id: 'title4',  name: '音ゲーの達人',     emoji: '🎵', rarity: 'N',   type: 'title', title: 4 },
    { id: 'title5',  name: '深夜の住人',       emoji: '🌙', rarity: 'N',   type: 'title', title: 5 },
    /* ---- 羽（avatar.wing） ---- */
    { id: 'wing1',   name: '天使の羽',         emoji: '🪽', rarity: 'SSR', type: 'wing',   wing: 1 },
    { id: 'wing5',   name: 'ドラゴンの翼',     emoji: '🐉', rarity: 'SSR', type: 'wing',   wing: 5 },
    { id: 'wing2',   name: '悪魔の羽',         emoji: '🦇', rarity: 'SR',  type: 'wing',   wing: 2 },
    { id: 'wing3',   name: '蝶の羽',           emoji: '🦋', rarity: 'SR',  type: 'wing',   wing: 3 },
    { id: 'wing4',   name: '機械の羽',         emoji: '🤖', rarity: 'R',   type: 'wing',   wing: 4 },
    /* ---- マント（avatar.cape） ---- */
    { id: 'cape3',   name: '王様マント',       emoji: '👑', rarity: 'SSR', type: 'cape',   cape: 3 },
    { id: 'cape2',   name: '魔法マント',       emoji: '🔮', rarity: 'SR',  type: 'cape',   cape: 2 },
    { id: 'cape4',   name: '星空マント',       emoji: '🌌', rarity: 'SR',  type: 'cape',   cape: 4 },
    { id: 'cape1',   name: '赤マント',         emoji: '🧣', rarity: 'R',   type: 'cape',   cape: 1 },
    /* ---- 服（avatar.outfit） ---- */
    { id: 'outfit17', name: 'サンタさん', emoji: '🎅', rarity: 'SR', type: 'outfit', outfit: 17, source: 'gacha' },
    { id: 'outfit18', name: '赤鼻のトナカイ', emoji: '🦌', rarity: 'SR', type: 'outfit', outfit: 18, source: 'gacha' },
    { id: 'outfit19', name: '星降るツリー', emoji: '🎄', rarity: 'SSR', type: 'outfit', outfit: 19, source: 'gacha' },
    { id: 'outfit5', name: 'プリンセスドレス', emoji: '👗', rarity: 'SSR', type: 'outfit', outfit: 5 },
    { id: 'outfit7', name: 'アイドル衣装',     emoji: '🎤', rarity: 'SSR', type: 'outfit', outfit: 7 },
    { id: 'outfit1', name: 'メイド服',         emoji: '🖤', rarity: 'SR',  type: 'outfit', outfit: 1 },
    { id: 'outfit4', name: '和服',             emoji: '👘', rarity: 'SR',  type: 'outfit', outfit: 4 },
    { id: 'outfit8', name: '騎士の鎧',         emoji: '🛡️', rarity: 'SR',  type: 'outfit', outfit: 8 },
    { id: 'outfit2', name: 'スーツ',           emoji: '👔', rarity: 'R',   type: 'outfit', outfit: 2 },
    { id: 'outfit3', name: 'パーカー',         emoji: '🧥', rarity: 'N',   type: 'outfit', outfit: 3 },
    { id: 'outfit6', name: '作業着',           emoji: '🦺', rarity: 'N',   type: 'outfit', outfit: 6 },
    /* ---- その他装飾（avatar.extra） ---- */
    { id: 'extra2',  name: '狐のしっぽ',       emoji: '🦊', rarity: 'SR',  type: 'extra',  extra: 2 },
    { id: 'extra1',  name: '猫のしっぽ',       emoji: '🐈', rarity: 'R',   type: 'extra',  extra: 1 },
    { id: 'extra4',  name: 'ギター',           emoji: '🎸', rarity: 'R',   type: 'extra',  extra: 4 },
    { id: 'extra6',  name: 'スライム同行',     emoji: '🫧', rarity: 'R',   type: 'extra',  extra: 6 },
    { id: 'extra8',  name: '傘',               emoji: '☂️', rarity: 'R',   type: 'extra',  extra: 8 },
    { id: 'extra3',  name: '丸メガネ',         emoji: '👓', rarity: 'N',   type: 'extra',  extra: 3 },
    { id: 'extra5',  name: 'ひよこ同行',       emoji: '🐤', rarity: 'N',   type: 'extra',  extra: 5 },
    { id: 'extra7',  name: '風船',             emoji: '🎈', rarity: 'N',   type: 'extra',  extra: 7 },
    /* ---- カウンター（景品交換所）限定: ガチャでは出ない。メダルでのみ交換可 ---- */
    { id: 'acc13',    name: '7の髪飾り',        emoji: '🎰', rarity: 'SR',  type: 'acc',    acc: 13,    counterOnly: true, medalPrice: 300 },
    { id: 'title9',   name: '換金王',           emoji: '💱', rarity: 'SR',  type: 'title',  title: 9,   counterOnly: true, medalPrice: 500 },
    { id: 'outfit9',  name: 'カジノディーラー服', emoji: '🃏', rarity: 'SR',  type: 'outfit', outfit: 9,  counterOnly: true, medalPrice: 800 },
    { id: 'extra9',   name: 'メダル袋同行',     emoji: '🪙', rarity: 'SSR', type: 'extra',  extra: 9,   counterOnly: true, medalPrice: 1200 },
    { id: 'cape5',    name: '虹マント',         emoji: '🌈', rarity: 'SSR', type: 'cape',   cape: 5,    counterOnly: true, medalPrice: 2000 },
    { id: 'wing6',    name: '黄金の羽',         emoji: '✨', rarity: 'SSR', type: 'wing',   wing: 6,    counterOnly: true, medalPrice: 3000 },
    /* ---- ガチャ新規 ---- */
    { id: 'acc14',    name: 'さくらんぼピン',   emoji: '🍒', rarity: 'R',   type: 'acc',    acc: 14,    source: 'gacha', sourceLabel: 'ガチャ限定' },
    { id: 'acc15',    name: '海賊帽',           emoji: '🏴‍☠️', rarity: 'SR',  type: 'acc',    acc: 15,    source: 'gacha', sourceLabel: 'ガチャ限定' },
    { id: 'wing7',    name: '妖精の羽',         emoji: '🧚', rarity: 'SR',  type: 'wing',   wing: 7,    source: 'gacha', sourceLabel: 'ガチャ限定' },
    { id: 'cape6',    name: '迷彩マント',       emoji: '🪖', rarity: 'R',   type: 'cape',   cape: 6,    source: 'gacha', sourceLabel: 'ガチャ限定' },
    { id: 'outfit10', name: '探偵コート',       emoji: '🕵️', rarity: 'SR',  type: 'outfit', outfit: 10, source: 'gacha', sourceLabel: 'ガチャ限定' },
    { id: 'outfit11', name: '宇宙服',           emoji: '🚀', rarity: 'SSR', type: 'outfit', outfit: 11, source: 'gacha', sourceLabel: 'ガチャ限定' },
    { id: 'extra10',  name: 'ラジカセ',         emoji: '📻', rarity: 'R',   type: 'extra',  extra: 10,  source: 'gacha', sourceLabel: 'ガチャ限定' },
    { id: 'title10',  name: '深海の探索者',     emoji: '🌊', rarity: 'SR',  type: 'title',  title: 10,  source: 'gacha', sourceLabel: 'ガチャ限定' },
    { id: 'hair14',   name: '三つ編みツイン',   emoji: '🎀', rarity: 'SR',  type: 'hair',   hair: 14,   source: 'gacha', sourceLabel: 'ガチャ限定' },
    /* ---- クレーン限定: ガチャでは出ない ---- */
    { id: 'acc16',    name: 'うさ耳カチューシャ', emoji: '🐰', rarity: 'R',   type: 'acc',    acc: 16,    source: 'crane', sourceLabel: 'クレーン限定' },
    { id: 'extra11',  name: 'くまぬい同行',     emoji: '🧸', rarity: 'R',   type: 'extra',  extra: 11,  source: 'crane', sourceLabel: 'クレーン限定' },
    { id: 'outfit12', name: 'パジャマ',         emoji: '🌙', rarity: 'SR',  type: 'outfit', outfit: 12, source: 'crane', sourceLabel: 'クレーン限定' },
    { id: 'cape7',    name: 'ふわふわ毛布マント', emoji: '🛏️', rarity: 'SR',  type: 'cape',   cape: 7,    source: 'crane', sourceLabel: 'クレーン限定' },
    { id: 'extra12',  name: 'ぱんだ同行',       emoji: '🐼', rarity: 'SR',  type: 'extra',  extra: 12,  source: 'crane', sourceLabel: 'クレーン限定' },
    { id: 'title11',  name: 'クレーン職人',     emoji: '🕹️', rarity: 'SR',  type: 'title',  title: 11,  source: 'crane', sourceLabel: 'クレーン限定' },
    { id: 'outfit13', name: 'くまきぐるみ',     emoji: '🐻', rarity: 'SSR', type: 'outfit', outfit: 13, source: 'crane', sourceLabel: 'クレーン限定' },
    { id: 'hair15',   name: 'ウルフカット',     emoji: '🐺', rarity: 'SR',  type: 'hair',   hair: 15,   source: 'crane', sourceLabel: 'クレーン限定' },
    /* ---- 景品交換所追加: メダルでのみ交換可 ---- */
    { id: 'acc17',    name: '金のメダルペンダント', emoji: '🏅', rarity: 'SR',  type: 'acc',    acc: 17,    source: 'counter', sourceLabel: '景品交換所', counterOnly: true, medalPrice: 400 },
    { id: 'hair17',   name: 'サイドポニー',     emoji: '🎗️', rarity: 'R',   type: 'hair',   hair: 17,   source: 'counter', sourceLabel: '景品交換所', counterOnly: true, medalPrice: 600 },
    { id: 'cape8',    name: 'カジノカーテンマント', emoji: '🎭', rarity: 'SR',  type: 'cape',   cape: 8,    source: 'counter', sourceLabel: '景品交換所', counterOnly: true, medalPrice: 1000 },
    { id: 'outfit14', name: 'カジノバニー服',   emoji: '🐰', rarity: 'SSR', type: 'outfit', outfit: 14, source: 'counter', sourceLabel: '景品交換所', counterOnly: true, medalPrice: 1500 },
    { id: 'title12',  name: '大富豪',           emoji: '💰', rarity: 'SSR', type: 'title',  title: 12,  source: 'counter', sourceLabel: '景品交換所', counterOnly: true, medalPrice: 2500 },
    /* ---- 各ゲーム限定: 記録達成 or 3回プレイで解放（checkGameUnlocks） ---- */
    { id: 'acc18',    name: 'テトリミノ髪飾り', emoji: '🧱', rarity: 'SR', type: 'acc',    acc: 18,    source: 'game', sourceLabel: 'テトリス限定', gameId: 'tetris', condition: 'テトリスで10000点到達 or 3回プレイ', unlock: { keys: ['tetris_best'], threshold: 10000, plays: 3 } },
    { id: 'extra13',  name: 'スイカ同行',       emoji: '🍉', rarity: 'SR', type: 'extra',  extra: 13,  source: 'game', sourceLabel: 'スイカゲーム限定', gameId: 'suica', condition: 'スイカゲームでベスト記録を作る or 3回プレイ', unlock: { keys: ['suica_best'], threshold: 1, plays: 3 } },
    { id: 'title13',  name: '数独マスター',     emoji: '🧩', rarity: 'SR', type: 'title',  title: 13,  source: 'game', sourceLabel: 'ブロック数独限定', gameId: 'blockblast', condition: 'ブロック数独で5000点到達 or 3回プレイ', unlock: { keys: ['blocksudoku_best'], threshold: 5000, plays: 3 } },
    { id: 'acc19',    name: '爆弾ピアス',       emoji: '💣', rarity: 'SR', type: 'acc',    acc: 19,    source: 'game', sourceLabel: 'マインスイーパー限定', gameId: 'minesweeper', condition: 'マインスイーパーでクリア記録を作る or 3回プレイ', unlock: { keys: ['ms_best_beginner', 'ms_best_easy'], threshold: 1, plays: 3 } },
    { id: 'extra14',  name: '白黒石同行',       emoji: '⚫', rarity: 'SR', type: 'extra',  extra: 14,  source: 'game', sourceLabel: 'オセロ限定', gameId: 'reversi', condition: 'オセロで対局記録を作る or 3回プレイ', unlock: { keys: ['reversi_record_v1'], threshold: 1, plays: 3 } },
    { id: 'title14',  name: '王将',             emoji: '☗', rarity: 'SR', type: 'title',  title: 14,  source: 'game', sourceLabel: '将棋限定', gameId: 'shogi', condition: '将棋で対局記録を作る or 3回プレイ', unlock: { keys: ['shogi_record_v1', 'pwmatch_finseen_shogi'], threshold: 1, plays: 3 } },
    { id: 'acc20',    name: '發の髪飾り',       emoji: '🀄', rarity: 'SR', type: 'acc',    acc: 20,    source: 'game', sourceLabel: '麻雀限定', gameId: 'majan', condition: '麻雀で対局記録を作る or 3回プレイ', unlock: { keys: ['majan_record_v1', 'majan_best'], threshold: 1, plays: 3 } },
    { id: 'cape9',    name: '革命マント',       emoji: '👑', rarity: 'SR', type: 'cape',   cape: 9,    source: 'game', sourceLabel: '大富豪限定', gameId: 'daihugou', condition: '大富豪で対局記録を作る or 3回プレイ', unlock: { keys: ['daihugou_stats_v1', 'daihugou_record_v1'], threshold: 1, plays: 3 } },
    { id: 'extra15',  name: '猪鹿蝶同行',       emoji: '🦋', rarity: 'SR', type: 'extra',  extra: 15,  source: 'game', sourceLabel: '花札限定', gameId: 'hanahuda', condition: '花札で対局記録を作る or 3回プレイ', unlock: { keys: ['hanahuda_record_v1'], threshold: 1, plays: 3 } },
    { id: 'title15',  name: 'ワイルドカラー',   emoji: '🌈', rarity: 'SR', type: 'title',  title: 15,  source: 'game', sourceLabel: 'UNO限定', gameId: 'uno', condition: 'UNOで対局記録を作る or 3回プレイ', unlock: { keys: ['uno_record_v1'], threshold: 1, plays: 3 } },
    { id: 'outfit15', name: 'モンスターハンター服', emoji: '⚔️', rarity: 'SR', type: 'outfit', outfit: 15, source: 'game', sourceLabel: 'モンスターライズ限定', gameId: 'rpg', condition: 'モンスターライズで記録を作る or 3回プレイ', unlock: { keys: ['rpg_record_v1', 'mrise_record_v1'], threshold: 1, plays: 3 } },
    { id: 'extra16',  name: 'たまご同行',       emoji: '🥚', rarity: 'SR', type: 'extra',  extra: 16,  source: 'game', sourceLabel: 'モンスター育成限定', gameId: 'caring', condition: 'モンスター育成で記録を作る or 3回プレイ', unlock: { keys: ['caring_record_v1', 'monster_caring_record_v1'], threshold: 1, plays: 3 } },
    { id: 'acc21',    name: '癒しのイヤーマフ', emoji: '🎧', rarity: 'SR', type: 'acc',    acc: 21,    source: 'game', sourceLabel: 'ASMR工房限定', gameId: 'asmr', condition: 'ASMR工房で記録を作る or 3回プレイ', unlock: { keys: ['asmr_record_v1'], threshold: 1, plays: 3 } },
    { id: 'title16',  name: '和太鼓マスター',   emoji: '🥁', rarity: 'SR', type: 'title',  title: 16,  source: 'game', sourceLabel: '太鼓の超人限定', gameId: 'taiko', condition: '太鼓の超人でクリア記録を作る or 3回プレイ', unlock: { keys: ['taiko_best_v1', 'taiko_clear_v1'], threshold: 1, plays: 3 } },
    { id: 'hair16',   name: 'ダブルお団子',     emoji: '⭐', rarity: 'SR', type: 'hair',   hair: 16,   source: 'game', sourceLabel: 'スターリズム限定', gameId: 'starrhythm', condition: 'スターリズムでクリア記録を作る or 3回プレイ', unlock: { keys: ['starrhythm_best_v1', 'starrhythm_clear_v1'], threshold: 1, plays: 3 } },
    { id: 'extra17',  name: 'マイク同行',       emoji: '🎤', rarity: 'SR', type: 'extra',  extra: 17,  source: 'game', sourceLabel: 'バンドスタジオ限定', gameId: 'bandstudio', condition: 'バンドスタジオで記録を作る or 3回プレイ', unlock: { keys: ['bandstudio_record_v1'], threshold: 1, plays: 3 } },
    { id: 'cape10',   name: '魔女のマント',     emoji: '🧙', rarity: 'SR', type: 'cape',   cape: 10,   source: 'game', sourceLabel: 'まじょねこサバイバーズ限定', gameId: 'survivors', condition: 'まじょねこサバイバーズでベスト記録を作る or 3回プレイ', unlock: { keys: ['majoneko_survivors_best'], threshold: 1, plays: 3 } },
    { id: 'acc22',    name: 'パドル髪飾り',     emoji: '🏓', rarity: 'SR', type: 'acc',    acc: 22,    source: 'game', sourceLabel: 'ブロック崩し限定', gameId: 'breakout', condition: 'ブロック崩しで5000点到達 or 3回プレイ', unlock: { keys: ['blockzushi_best'], threshold: 5000, plays: 3 } },
    { id: 'extra18',  name: '雲同行',           emoji: '☁️', rarity: 'SR', type: 'extra',  extra: 18,  source: 'game', sourceLabel: 'ジャンプ＆ダッシュ限定', gameId: 'jump', condition: 'ジャンプ＆ダッシュで記録を作る or 3回プレイ', unlock: { keys: ['jump_record_v1', 'jump_best'], threshold: 1, plays: 3 } },
    { id: 'title17',  name: '蛇使い',           emoji: '🐍', rarity: 'SR', type: 'title',  title: 17,  source: 'game', sourceLabel: 'スネーク限定', gameId: 'snake', condition: 'スネークでベスト記録を作る or 3回プレイ', unlock: { keys: ['snake_best_v1'], threshold: 1, plays: 3 } },
    { id: 'outfit16', name: 'にゃんこ軍服',     emoji: '🐾', rarity: 'SR', type: 'outfit', outfit: 16, source: 'game', sourceLabel: 'にゃんこ小戦争限定', gameId: 'mofusen', condition: 'にゃんこ小戦争で記録を作る or 3回プレイ', unlock: { keys: ['mofusen_record_v1'], threshold: 1, plays: 3 } },
    { id: 'wing9',    name: 'ロケット羽',       emoji: '🚀', rarity: 'SR', type: 'wing',   wing: 9,    source: 'game', sourceLabel: 'ふっとばしアリーナ限定', gameId: 'knockback', condition: 'ふっとばしアリーナで記録を作る or 3回プレイ', unlock: { keys: ['knockback_save_v1', 'knockback_record_v1'], threshold: 1, plays: 3 } },
    { id: 'title18',  name: '高設定ハンター',   emoji: '🎰', rarity: 'SR', type: 'title',  title: 18,  source: 'game', sourceLabel: 'スロット限定', gameId: 'slot', condition: 'スロットで記録を作る or 3回プレイ', unlock: { keys: ['slot_record_v1', 'pw_arcade_slot_record_v1'], threshold: 1, plays: 3 } }
  ];
  /* 既存景品への source 付与（counterOnly は景品交換所、それ以外はガチャ）。
     新規景品は定義側で明示済みなので上書きしない。 */
  PRIZES.forEach(function (p) {
    if (!p.source) p.source = p.counterOnly ? 'counter' : 'gacha';
    if (!p.sourceLabel) p.sourceLabel = p.source === 'counter' ? '景品交換所' : 'ガチャ限定';
    if (p.source === 'counter') p.counterOnly = true; /* 旧判定との互換 */
  });
  /* カテゴリ表示名（図鑑・結果表示用） */
  var TYPE_LABEL = {
    acc: 'アクセサリ', wing: '羽', cape: 'マント',
    outfit: '服', extra: '装飾', title: '称号', hair: '髪型'
  };
  var PRIZE_BY_ID = {};
  PRIZES.forEach(function (p) { PRIZE_BY_ID[p.id] = p; });
  var POOL = { N: [], R: [], SR: [], SSR: [] };
  /* ガチャの排出プールは source==='gacha' のみ
     （景品交換所・クレーン・ゲーム限定は入らない） */
  PRIZES.forEach(function (p) { if (p.source === 'gacha') POOL[p.rarity].push(p); });

  var MISSIONS = [
    { id: 'play',     label: '台で1回遊ぶ',       reward: 500, emoji: '🕹️' },
    { id: 'stamp',    label: 'スタンプを送る',     reward: 200, emoji: '💬' },
    { id: 'npc',      label: 'NPCに話しかける',    reward: 300, emoji: '🤖' },
    { id: 'gacha',    label: 'ガチャを1回回す',    reward: 300, emoji: '🎁' },
    { id: 'spectate', label: '誰かのプレイを観戦', reward: 300, emoji: '👀' },
    { id: 'omikuji',  label: 'おみくじを引く',     reward: 200, emoji: '⛩️' }
  ];
  var MISSION_BY_ID = {};
  MISSIONS.forEach(function (m) { MISSION_BY_ID[m.id] = m; });

  /* ---------------- 状態（ウォレット） ---------------- */
  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function freshWallet() {
    return {
      coins: INITIAL_COINS, pity: 0, ssrPity: 0, owned: [],
      daily: { date: todayStr(), missions: {} },
      streak: 1, lastDate: todayStr(), totalPulls: 0
    };
  }
  var W = freshWallet();
  try {
    var raw = root.localStorage && root.localStorage.getItem(STORE_KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed.coins === 'number') W = Object.assign(freshWallet(), parsed);
    }
  } catch (e) { /* localStorage 不可でもメモリ上で継続 */ }

  var listeners = [];
  /* 共通通貨（pw_currency.js）が他ゲームで残高を変えた場合に追従する。
     自分のメモリ状態が古いまま上書きしないよう、操作前に読み直す。 */
  function reloadExternal() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(STORE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed.coins === 'number') {
        /* クラウド同期で localStorage が後から差し替わることがある。
           所持品は「失われない」性質なので和集合で取り込み、残高は
           外部（共通通貨・同期）の値を採用する。以前は coins が同じだと
           読み直さず、owned は常にメモリ側で上書きしていたため、
           同期で復元された装備品が装備欄に出てこなかった。 */
        var ownedUnion = W.owned.slice();
        (Array.isArray(parsed.owned) ? parsed.owned : []).forEach(function (id) {
          if (ownedUnion.indexOf(id) < 0) ownedUnion.push(id);
        });
        var keep = { pity: W.pity, ssrPity: W.ssrPity, owned: ownedUnion,
                     daily: W.daily, streak: W.streak, lastDate: W.lastDate, totalPulls: W.totalPulls };
        W = Object.assign(freshWallet(), parsed, keep, { coins: parsed.coins });
      }
    } catch (e) {}
  }
  function save() {
    try { if (root.localStorage) root.localStorage.setItem(STORE_KEY, JSON.stringify(W)); } catch (e) {}
  }
  function notify() {
    var snap = wallet();
    listeners.forEach(function (cb) { try { cb(snap); } catch (e) {} });
  }
  /* 日付ロールオーバー: ミッションリセット＋連続来店streak */
  function rollover() {
    var t = todayStr();
    if (W.lastDate === t) return;
    var y = new Date(); y.setDate(y.getDate() - 1);
    W.streak = (W.lastDate === todayStr(y)) ? (W.streak || 0) + 1 : 1;
    W.lastDate = t;
    W.daily = { date: t, missions: {} };
    /* 連続来店ボーナス（2日目以降、最大+1,000） */
    if (W.streak >= 2) W.coins += Math.min(1000, 200 + (W.streak - 2) * 100);
    save(); notify();
  }
  rollover();

  function wallet() {
    reloadExternal();
    rollover();
    return {
      coins: W.coins, pity: W.pity, ssrPity: W.ssrPity,
      owned: W.owned.slice(),
      daily: { date: W.daily.date, missions: Object.assign({}, W.daily.missions) },
      streak: W.streak, totalPulls: W.totalPulls
    };
  }
  function addCoins(n, reason) {
    reloadExternal();
    rollover();
    n = Math.floor(Number(n) || 0);
    if (n === 0) return W.coins;
    W.coins = Math.max(0, W.coins + n);
    save(); notify();
    return W.coins;
  }
  function spendCoins(n) {
    reloadExternal();
    rollover();
    n = Math.floor(Number(n) || 0);
    if (n < 0 || W.coins < n) return false;
    W.coins -= n;
    save(); notify();
    return true;
  }
  function dailyMission(id) {
    rollover();
    var m = MISSION_BY_ID[id];
    if (!m || W.daily.missions[id]) return false;
    W.daily.missions[id] = true;
    W.coins += m.reward;
    save(); notify();
    return m.reward;
  }

  /* ---------------- 抽選 ---------------- */
  function rollRarity() {
    /* SSR天井 */
    if (W.ssrPity + 1 >= PITY_SSR) return 'SSR';
    var ssrRate = RATES.SSR;
    var pullNo = W.ssrPity + 1; /* SSRを引いてから何連目か */
    if (pullNo >= SOFT_FROM) ssrRate += (pullNo - SOFT_FROM + 1) * 0.02;
    /* SR以上保証（10連）: SSR率を保ったまま残りをSRに寄せる */
    if (W.pity + 1 >= PITY_SR) {
      return Math.random() < ssrRate / (ssrRate + RATES.SR) ? 'SSR' : 'SR';
    }
    var r = Math.random();
    if (r < ssrRate) return 'SSR';
    r -= ssrRate;
    if (r < RATES.SR) return 'SR';
    r -= RATES.SR;
    if (r < RATES.R) return 'R';
    return 'N';
  }
  function pull() {
    reloadExternal();
    rollover();
    if (W.coins < PULL_COST) return null;
    W.coins -= PULL_COST;
    var rarity = rollRarity();
    var pool = POOL[rarity];
    var prize = pool[Math.floor(Math.random() * pool.length)];
    var isNew = W.owned.indexOf(prize.id) < 0;
    var refund = 0;
    if (isNew) W.owned.push(prize.id);
    else { refund = REFUND[rarity]; W.coins += refund; }
    W.pity = (rarity === 'SR' || rarity === 'SSR') ? 0 : W.pity + 1;
    W.ssrPity = (rarity === 'SSR') ? 0 : W.ssrPity + 1;
    W.totalPulls++;
    save(); notify();
    dailyMission('gacha');
    return { prize: publicPrize(prize), isNew: isNew, refund: refund };
  }
  /* 景品の公開形（内部定義を直接渡さない） */
  function publicPrize(p) {
    return { id: p.id, name: p.name, emoji: p.emoji, rarity: p.rarity, type: p.type,
             acc: p.acc, title: p.title, hair: p.hair,
             wing: p.wing, cape: p.cape, outfit: p.outfit, extra: p.extra,
             source: p.source, sourceLabel: p.sourceLabel,
             gameId: p.gameId || null, condition: p.condition || null,
             unlock: p.unlock ? { keys: (p.unlock.keys || []).slice(),
                                  threshold: p.unlock.threshold,
                                  plays: p.unlock.plays } : null,
             counterOnly: !!p.counterOnly, medalPrice: p.medalPrice || 0,
             rate: p.source === 'gacha' ? RATES[p.rarity] / POOL[p.rarity].length : 0 };
  }
  function prizes() { return PRIZES.map(publicPrize); }
  /* カウンター（景品交換所）限定景品の一覧 */
  function counterPrizes() {
    return prizes().filter(function (p) { return p.source === 'counter'; });
  }
  /* クレーン限定景品の一覧 */
  function cranePrizes() {
    return prizes().filter(function (p) { return p.source === 'crane'; });
  }
  /* 各ゲーム限定景品の一覧 */
  function gamePrizes() {
    return prizes().filter(function (p) { return p.source === 'game'; });
  }
  /* localStorage の生値から「記録の数値」を取り出す。
     数値文字列はそのまま、JSON は score/best/wins 等の最大数値
     （該当キーが無ければ全数値の最大）、true は 1 とみなす。 */
  function recordValue(raw) {
    if (raw == null) return null;
    var s = String(raw).trim();
    if (s === '') return null;
    var n = Number(s);
    if (isFinite(n)) return n;
    var v;
    try { v = JSON.parse(s); } catch (e) { return null; }
    var KEY_RE = /score|best|wins?|clear|record|count|plays?|level|points?|total|max|high/i;
    function scan(x, keyed) {
      if (typeof x === 'number') return isFinite(x) ? x : null;
      if (x === true) return 1;
      if (Array.isArray(x)) {
        var best = null;
        x.forEach(function (el) {
          var r = scan(el, keyed);
          if (r != null && (best == null || r > best)) best = r;
        });
        return best;
      }
      if (x && typeof x === 'object') {
        var best = null, any = null;
        Object.keys(x).forEach(function (k) {
          var r = scan(x[k], KEY_RE.test(k));
          if (r == null) return;
          if (any == null || r > any) any = r;
          if (KEY_RE.test(k) && (best == null || r > best)) best = r;
        });
        return best != null ? best : (keyed ? any : null);
      }
      return null;
    }
    var r = scan(v, false);
    if (r != null) return r;
    /* 該当キーが無い JSON は全数値の最大で判定する（記録系キー前提） */
    function scanAll(x) {
      if (typeof x === 'number') return isFinite(x) ? x : null;
      if (x === true) return 1;
      if (x && typeof x === 'object') {
        var best = null;
        Object.keys(x).forEach(function (k) {
          var r2 = scanAll(x[k]);
          if (r2 != null && (best == null || r2 > best)) best = r2;
        });
        return best;
      }
      return null;
    }
    return scanAll(v);
  }
  /* 各ゲーム限定景品の解放チェック。
     記録キー（unlock.keys のいずれかが threshold 以上）か、
     pw_arcade_gameplays_v1（arcade.html 側で加算）の
     プレイ回数が unlock.plays 以上で解放。未所持のみ付与するので
     何度呼んでも二重付与にならない。新規解放リストを返す。 */
  function checkGameUnlocks() {
    reloadExternal();
    rollover();
    var plays = {};
    try {
      var raw = root.localStorage && root.localStorage.getItem('pw_arcade_gameplays_v1');
      var parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object') plays = parsed;
    } catch (e) {}
    var unlocked = [];
    PRIZES.forEach(function (p) {
      if (p.source !== 'game' || !p.unlock) return;
      if (W.owned.indexOf(p.id) >= 0) return;
      var pv = plays[p.gameId];
      var playCount = (pv && typeof pv === 'object')
        ? Number(pv.count != null ? pv.count : pv.plays) || 0
        : Number(pv) || 0;
      var ok = playCount >= (p.unlock.plays || 3);
      if (!ok && p.unlock.threshold != null) {
        ok = (p.unlock.keys || []).some(function (k) {
          var val = null;
          try { val = recordValue(root.localStorage && root.localStorage.getItem(k)); }
          catch (e) {}
          return val != null && val >= p.unlock.threshold;
        });
      }
      if (!ok) return;
      W.owned.push(p.id);
      unlocked.push({ prize: publicPrize(p), condition: p.condition });
    });
    if (unlocked.length) { save(); notify(); }
    return unlocked;
  }
  /* 景品を直接付与する（カウンター交換用）。既所持なら false */
  function grantPrize(id) {
    reloadExternal();
    rollover();
    if (!PRIZE_BY_ID[id] || W.owned.indexOf(id) >= 0) return false;
    W.owned.push(id);
    save(); notify();
    return true;
  }
  function hasPrize(id) {
    reloadExternal();
    return W.owned.indexOf(id) >= 0;
  }
  /* カテゴリ別に所持パーツ番号を返す（acc/wing/cape/outfit/extra/title/hair。
     hair は avatar.style の番号） */
  function ownedParts(type) {
    reloadExternal(); /* 同期・他タブで増えた所持品も即反映する */
    return W.owned.map(function (id) { return PRIZE_BY_ID[id]; })
      .filter(function (p) { return p && p.type === type; })
      .map(function (p) { return p[type]; }).sort(function (a, b) { return a - b; });
  }
  function ownedAcc() { return ownedParts('acc'); }
  function ownedTitles() { return ownedParts('title'); }
  function onChange(cb) { if (typeof cb === 'function') listeners.push(cb); }

  /* ============================================================
     UI（自前CSS注入・ダーク＋ネオン）
     ============================================================ */
  var CSS = [
    '.pwg-overlay{position:fixed;inset:0;z-index:1200;display:flex;align-items:center;justify-content:center;',
    'background:rgba(4,6,18,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);',
    '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;',
    'font-family:"Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif;color:#eef2ff}',
    '.pwg-panel{width:min(94vw,400px);max-height:92dvh;overflow-y:auto;border-radius:22px;padding:14px 14px 16px;',
    'background:linear-gradient(165deg,rgba(30,34,72,.92),rgba(12,14,38,.95));',
    'border:1px solid rgba(148,163,255,.35);box-shadow:0 18px 50px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.18)}',
    '.pwg-head{display:flex;align-items:center;gap:8px}',
    '.pwg-title{font-size:19px;font-weight:900;letter-spacing:.04em;text-shadow:0 0 14px rgba(244,114,182,.75)}',
    '.pwg-coins{margin-left:auto;display:flex;align-items:center;gap:5px;background:rgba(0,0,0,.4);',
    'border:1px solid rgba(252,211,77,.55);border-radius:999px;padding:5px 12px;font-weight:900;color:#fcd34d;font-size:15px}',
    '.pwg-close{width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.25);',
    'background:rgba(255,255,255,.08);color:#fff;font-size:17px;cursor:pointer;flex:none}',
    '.pwg-tabs{display:flex;gap:6px;margin:12px 0 10px}',
    '.pwg-tab{flex:1;min-height:44px;border-radius:13px;border:1px solid rgba(148,163,255,.35);cursor:pointer;',
    'background:rgba(255,255,255,.05);color:#c7d2fe;font-weight:800;font-size:14px}',
    '.pwg-tab.on{background:linear-gradient(135deg,#ec4899,#8b5cf6);color:#fff;border-color:transparent;',
    'box-shadow:0 4px 16px rgba(236,72,153,.45)}',
    /* 筐体 */
    '.pwg-machine{position:relative;margin:4px auto 0;width:250px}',
    '.pwg-dome{position:relative;height:168px;border-radius:125px 125px 18px 18px;overflow:hidden;',
    'background:radial-gradient(circle at 32% 22%,rgba(255,255,255,.35),rgba(147,197,253,.12) 45%,rgba(30,41,82,.55));',
    'border:3px solid rgba(191,219,254,.7);box-shadow:inset 0 -18px 30px rgba(0,0,0,.35),0 0 26px rgba(56,189,248,.35)}',
    '.pwg-cap{position:absolute;width:34px;height:34px;border-radius:50%;box-shadow:inset -4px -6px 8px rgba(0,0,0,.28),inset 3px 4px 6px rgba(255,255,255,.55)}',
    '.pwg-cap::after{content:"";position:absolute;left:0;right:0;top:50%;height:2px;background:rgba(0,0,0,.22)}',
    '.pwg-base{margin-top:-4px;border-radius:14px;padding:10px 12px 12px;text-align:center;',
    'background:linear-gradient(180deg,#db2777,#9d174d);border:2px solid rgba(255,255,255,.25);',
    'box-shadow:0 10px 24px rgba(0,0,0,.45),inset 0 2px 0 rgba(255,255,255,.35)}',
    '.pwg-slot{width:86px;height:52px;margin:2px auto 0;border-radius:10px;background:#1f0a16;',
    'border:2px solid rgba(0,0,0,.5);box-shadow:inset 0 6px 14px #000;position:relative;overflow:visible}',
    '.pwg-drop{position:absolute;left:50%;top:-46px;width:44px;height:44px;margin-left:-22px;border-radius:50%;',
    'box-shadow:inset -5px -7px 10px rgba(0,0,0,.3),inset 4px 5px 8px rgba(255,255,255,.6);display:none}',
    '.pwg-drop::after{content:"";position:absolute;left:0;right:0;top:50%;height:3px;background:rgba(0,0,0,.25)}',
    '.pwg-shake{animation:pwgShake .45s ease-in-out}',
    '@keyframes pwgShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-5px) rotate(-1deg)}',
    '45%{transform:translateX(5px) rotate(1deg)}70%{transform:translateX(-3px)}85%{transform:translateX(2px)}}',
    '.pwg-fall{animation:pwgFall .55s cubic-bezier(.3,1.6,.5,1) forwards}',
    '@keyframes pwgFall{0%{transform:translateY(0)}70%{transform:translateY(58px)}85%{transform:translateY(50px)}100%{transform:translateY(56px)}}',
    '.pwg-wobble{animation:pwgWobble .5s ease-in-out 2}',
    '@keyframes pwgWobble{0%,100%{transform:translateY(56px) rotate(0)}25%{transform:translateY(52px) rotate(-9deg)}75%{transform:translateY(52px) rotate(9deg)}}',
    '.pwg-glow{filter:drop-shadow(0 0 16px var(--pwg-glow,#fff))}',
    /* ボタン類 */
    '.pwg-btns{display:flex;gap:8px;margin-top:12px}',
    '.pwg-pull{flex:1;min-height:54px;border:none;border-radius:16px;cursor:pointer;font-size:16px;font-weight:900;color:#1a1005;',
    'background:linear-gradient(135deg,#fcd34d,#f59e0b);box-shadow:0 4px 0 #92400e,0 8px 20px rgba(245,158,11,.4)}',
    '.pwg-pull10{background:linear-gradient(135deg,#f9a8d4,#ec4899);color:#fff;box-shadow:0 4px 0 #9d174d,0 8px 20px rgba(236,72,153,.45)}',
    '.pwg-pull:active{transform:translateY(3px);box-shadow:0 1px 0 rgba(0,0,0,.4)}',
    '.pwg-pull:disabled{opacity:.42;filter:grayscale(.6)}',
    '.pwg-pity{margin-top:9px;font-size:12.5px;color:#a5b4fc;text-align:center;line-height:1.55}',
    '.pwg-rates{margin-top:6px;font-size:11.5px;color:#94a3b8;text-align:center}',
    /* 結果表示 */
    '.pwg-result{min-height:118px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:6px 0 0}',
    '.pwg-r-emoji{font-size:58px;line-height:1.15;animation:pwgPop .45s cubic-bezier(.2,1.8,.4,1)}',
    '@keyframes pwgPop{0%{transform:scale(.2);opacity:0}100%{transform:scale(1);opacity:1}}',
    '.pwg-r-name{font-size:19px;font-weight:900}',
    '.pwg-r-meta{font-size:13px;color:#c7d2fe}',
    '.pwg-rarity{font-weight:900;padding:2px 12px;border-radius:999px;font-size:13px;letter-spacing:.12em}',
    '.r-N{background:#475569;color:#e2e8f0}.r-R{background:#2563eb;color:#dbeafe}',
    '.r-SR{background:linear-gradient(135deg,#f59e0b,#d97706);color:#fff7ed}',
    '.r-SSR{background:linear-gradient(90deg,#f43f5e,#f59e0b,#22c55e,#3b82f6,#a855f7);color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.5)}',
    '.pwg-new{color:#fcd34d;font-weight:900}',
    '.pwg-grid10{display:grid;grid-template-columns:repeat(5,1fr);gap:7px;width:100%;padding-top:4px}',
    '.pwg-cell{border-radius:13px;padding:7px 2px 5px;text-align:center;background:rgba(255,255,255,.06);',
    'border:2px solid rgba(255,255,255,.14);animation:pwgPop .4s cubic-bezier(.2,1.8,.4,1) both}',
    '.pwg-cell .e{font-size:27px;line-height:1.2}.pwg-cell .n{font-size:10px;font-weight:700;line-height:1.25;min-height:25px}',
    '.pwg-cell.b-R{border-color:#3b82f6}.pwg-cell.b-SR{border-color:#f59e0b;box-shadow:0 0 12px rgba(245,158,11,.55)}',
    '.pwg-cell.b-SSR{border-color:#f43f5e;box-shadow:0 0 16px rgba(244,63,94,.8)}',
    /* 図鑑・ミッション */
    '.pwg-dex{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}',
    '.pwg-dex .pwg-cell{cursor:pointer;min-height:78px}',
    '.pwg-dex .pwg-cell.locked{opacity:.55;cursor:default}',
    '.pwg-dex .pwg-cell.eq{outline:3px solid #22d3ee;outline-offset:-3px}',
    '.pwg-eqtag{font-size:10px;color:#22d3ee;font-weight:900}',
    '.pwg-src{font-size:9.5px;color:#a5b4fc;line-height:1.35;margin-top:3px;word-break:break-all}',
    '.pwg-sec{font-size:13px;font-weight:900;color:#a5b4fc;margin:12px 2px 6px}',
    '.pwg-mis{display:flex;align-items:center;gap:9px;padding:9px 11px;border-radius:13px;margin-bottom:6px;',
    'background:rgba(255,255,255,.05);border:1px solid rgba(148,163,255,.25);font-size:14px}',
    '.pwg-mis.done{opacity:.55}.pwg-mis .rw{margin-left:auto;color:#fcd34d;font-weight:900;white-space:nowrap}',
    '.pwg-note{font-size:11.5px;color:#94a3b8;text-align:center;margin-top:8px;line-height:1.6}',
    '.pwg-confetti{position:absolute;inset:0;pointer-events:none}'
  ].join('');

  var CAP_COLORS = ['#f87171', '#60a5fa', '#facc15', '#4ade80', '#c084fc', '#f472b6', '#38bdf8', '#fb923c'];
  var CAP_BY_RARITY = {
    N: 'linear-gradient(180deg,#f8fafc 50%,#cbd5e1 50%)',
    R: 'linear-gradient(180deg,#60a5fa 50%,#1d4ed8 50%)',
    SR: 'linear-gradient(180deg,#fde68a 50%,#f59e0b 50%)',
    SSR: 'linear-gradient(180deg,#f43f5e,#f59e0b 34%,#22c55e 55%,#3b82f6 78%,#a855f7)'
  };
  var GLOW_BY_RARITY = { N: '#e2e8f0', R: '#60a5fa', SR: '#fbbf24', SSR: '#f472b6' };

  function openUI(opts) {
    opts = opts || {};
    var onEquip = typeof opts.onEquip === 'function' ? opts.onEquip : function () {};
    var sfx = typeof opts.sfx === 'function' ? opts.sfx : function () {};
    var avatar = Object.assign(
      { hair: 0, body: 0, style: 0, acc: 0, title: 0, wing: 0, cape: 0, outfit: 0, extra: 0 },
      opts.avatar || {});
    if (!document.getElementById('pwg-style')) {
      var st = document.createElement('style');
      st.id = 'pwg-style'; st.textContent = CSS;
      document.head.appendChild(st);
    }
    var ov = document.createElement('div');
    ov.className = 'pwg-overlay';
    ov.innerHTML =
      '<div class="pwg-panel">' +
        '<div class="pwg-head"><div class="pwg-title">🎁 カプセルガチャ</div>' +
          '<div class="pwg-coins">🪙 <span class="pwg-coin-n"></span></div>' +
          '<button class="pwg-close" aria-label="閉じる">✕</button></div>' +
        '<div class="pwg-tabs">' +
          '<button class="pwg-tab on" data-tab="gacha">ガチャ</button>' +
          '<button class="pwg-tab" data-tab="dex">図鑑 <span class="pwg-dex-pct"></span></button>' +
          '<button class="pwg-tab" data-tab="mission">ミッション</button></div>' +
        '<div class="pwg-page" data-page="gacha">' +
          '<div class="pwg-machine"><div class="pwg-dome"></div>' +
            '<div class="pwg-base"><div style="font-weight:900;font-size:14px">1回 🪙1,000</div>' +
            '<div class="pwg-slot"><div class="pwg-drop"></div></div></div></div>' +
          '<div class="pwg-result"><div class="pwg-r-meta">ハンドルを回して景品ゲット！<br>羽・マント・服・アクセサリ・称号が当たるよ</div></div>' +
          '<div class="pwg-btns"><button class="pwg-pull pwg-pull1">1回まわす<br><small>🪙1,000</small></button>' +
          '<button class="pwg-pull pwg-pull10">10連まわす<br><small>🪙10,000</small></button></div>' +
          '<div class="pwg-pity"></div>' +
          '<div class="pwg-rates">排出率 SSR 3% / SR 12% / R 25% / N 60%（10連でSR以上保証・30連でSSR天井）</div>' +
        '</div>' +
        '<div class="pwg-page" data-page="dex" style="display:none"></div>' +
        '<div class="pwg-page" data-page="mission" style="display:none"></div>' +
      '</div><canvas class="pwg-confetti"></canvas>';
    document.body.appendChild(ov);

    var $ = function (sel) { return ov.querySelector(sel); };
    var machine = $('.pwg-machine'), dome = $('.pwg-dome'), drop = $('.pwg-drop'),
        result = $('.pwg-result'), btn1 = $('.pwg-pull1'), btn10 = $('.pwg-pull10');
    /* ドーム内のカプセル山 */
    for (var i = 0; i < 26; i++) {
      var c = document.createElement('div');
      c.className = 'pwg-cap';
      var col = CAP_COLORS[i % CAP_COLORS.length];
      c.style.background = 'linear-gradient(180deg,' + col + ' 50%,#f8fafc 50%)';
      c.style.left = (8 + Math.random() * 78) + '%';
      c.style.bottom = (Math.random() * 46) + 'px';
      c.style.transform = 'rotate(' + (Math.random() * 50 - 25) + 'deg)';
      dome.appendChild(c);
    }

    var animating = false, skipFn = null;
    function refresh() {
      var w = wallet();
      $('.pwg-coin-n').textContent = w.coins.toLocaleString();
      btn1.disabled = animating || w.coins < PULL_COST;
      btn10.disabled = animating || w.coins < PULL_COST * 10;
      $('.pwg-pity').innerHTML =
        'SR以上まであと <b>' + (PITY_SR - w.pity) + '連</b> ／ SSR天井まであと <b>' + (PITY_SSR - w.ssrPity) + '連</b>' +
        (w.ssrPity + 1 >= SOFT_FROM ? '<br>🔥 SSR確率アップ中！' : '');
      $('.pwg-dex-pct').textContent =
        Math.round(PRIZES.filter(function (p) {
          return w.owned.indexOf(p.id) >= 0;
        }).length / PRIZES.length * 100) + '%';
    }
    function confetti(big) {
      var cv = $('.pwg-confetti'), g = cv.getContext('2d');
      cv.width = ov.clientWidth; cv.height = ov.clientHeight;
      var ps = [], n = big ? 160 : 60;
      for (var i = 0; i < n; i++) ps.push({
        x: cv.width / 2 + (Math.random() - .5) * 160, y: cv.height * 0.42,
        vx: (Math.random() - .5) * 9, vy: -Math.random() * 8 - 3,
        s: 4 + Math.random() * 6, r: Math.random() * Math.PI,
        col: CAP_COLORS[i % CAP_COLORS.length]
      });
      var t0 = performance.now();
      (function frame(t) {
        g.clearRect(0, 0, cv.width, cv.height);
        ps.forEach(function (p) {
          p.x += p.vx; p.y += p.vy; p.vy += 0.28; p.r += 0.12;
          g.save(); g.translate(p.x, p.y); g.rotate(p.r);
          g.fillStyle = p.col; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore();
        });
        if (t - t0 < (big ? 2200 : 1300)) requestAnimationFrame(frame);
        else g.clearRect(0, 0, cv.width, cv.height);
      })(t0);
    }
    function showResult(res) {
      var p = res.prize;
      result.innerHTML =
        '<div class="pwg-r-emoji">' + p.emoji + '</div>' +
        '<div><span class="pwg-rarity r-' + p.rarity + '">' + p.rarity + '</span></div>' +
        '<div class="pwg-r-name">' + p.name + '</div>' +
        '<div class="pwg-r-meta">' + (TYPE_LABEL[p.type] || p.type) + ' ／ ' +
          (res.isNew ? '<span class="pwg-new">NEW!</span> 図鑑から装備できるよ'
                     : '被り… 🪙' + res.refund + ' 還元') + '</div>';
      if (p.rarity === 'SSR') { confetti(true); sfx('match'); }
      else if (p.rarity === 'SR') { confetti(false); sfx('notify'); }
      else sfx('pop');
    }
    function showResult10(list) {
      var html = '<div class="pwg-grid10">';
      list.forEach(function (res, i) {
        var p = res.prize;
        html += '<div class="pwg-cell b-' + p.rarity + '" style="animation-delay:' + (i * 70) + 'ms">' +
          '<div class="e">' + p.emoji + '</div><div class="n">' + p.name + '</div>' +
          '<div class="pwg-rarity r-' + p.rarity + '" style="font-size:10px;padding:0 7px">' + p.rarity + '</div>' +
          (res.isNew ? '<div class="pwg-new" style="font-size:10px">NEW!</div>'
                     : '<div style="font-size:10px;color:#94a3b8">🪙+' + res.refund + '</div>') + '</div>';
      });
      result.innerHTML = html + '</div>';
      var best = list.some(function (r) { return r.prize.rarity === 'SSR'; }) ? 'SSR'
               : list.some(function (r) { return r.prize.rarity === 'SR'; }) ? 'SR' : 'R';
      if (best === 'SSR') { confetti(true); sfx('match'); }
      else if (best === 'SR') { confetti(false); sfx('notify'); }
      else sfx('pop');
    }
    /* 演出: シェイク→落下→揺れ+光漏れ→開封。タップでスキップ */
    function animate(rarity, done) {
      animating = true; refresh();
      machine.classList.remove('pwg-shake'); void machine.offsetWidth;
      machine.classList.add('pwg-shake');
      drop.style.display = 'none';
      drop.className = 'pwg-drop';
      sfx('coin');
      var timers = [];
      var finished = false;
      function finish() {
        if (finished) return; finished = true;
        timers.forEach(clearTimeout);
        drop.style.display = 'none';
        animating = false; skipFn = null;
        done(); refresh();
      }
      skipFn = finish;
      timers.push(setTimeout(function () {
        drop.style.background = CAP_BY_RARITY[rarity];
        drop.style.display = 'block';
        drop.classList.add('pwg-fall');
        sfx('tap');
      }, 480));
      timers.push(setTimeout(function () {
        drop.classList.remove('pwg-fall');
        drop.classList.add('pwg-wobble', 'pwg-glow');
        drop.style.setProperty('--pwg-glow', GLOW_BY_RARITY[rarity]);
        if (rarity === 'SR' || rarity === 'SSR') sfx('notify');
      }, 1080));
      timers.push(setTimeout(finish, rarity === 'SSR' ? 2100 : 1750));
    }
    btn1.addEventListener('click', function () {
      if (animating) { if (skipFn) skipFn(); return; }
      var res = pull();
      if (!res) { sfx('error'); return; }
      result.innerHTML = '<div class="pwg-r-meta">…</div>';
      animate(res.prize.rarity, function () { showResult(res); });
    });
    btn10.addEventListener('click', function () {
      if (animating) { if (skipFn) skipFn(); return; }
      if (wallet().coins < PULL_COST * 10) { sfx('error'); return; }
      var list = [];
      for (var i = 0; i < 10; i++) list.push(pull());
      var best = list.reduce(function (a, r) {
        var rank = { N: 0, R: 1, SR: 2, SSR: 3 };
        return rank[r.prize.rarity] > rank[a] ? r.prize.rarity : a;
      }, 'N');
      result.innerHTML = '<div class="pwg-r-meta">10連…！</div>';
      animate(best, function () { showResult10(list); });
    });
    ov.addEventListener('pointerdown', function (e) {
      if (animating && skipFn && e.target !== btn1 && e.target !== btn10) skipFn();
    });

    /* ---- 図鑑 ---- */
    function renderDex() {
      var w = wallet();
      /* 未所持でも名前と入手方法を表示する（？？？にしない） */
      function howTo(p) {
        var s = p.sourceLabel || '';
        if (p.source === 'counter' && p.medalPrice) s += ' メダル' + p.medalPrice.toLocaleString() + '枚';
        else if (p.condition) s += '<br>' + p.condition;
        return s;
      }
      function section(title, type) {
        var html = '<div class="pwg-sec">' + title + '</div><div class="pwg-dex">';
        PRIZES.filter(function (p) { return p.type === type; })
          .sort(function (a, b) { return a[type] - b[type]; })
          .forEach(function (p) {
            var owned = w.owned.indexOf(p.id) >= 0;
            /* hair は avatar.style が髪型番号（avatar.hair は髪色） */
            var eq = owned && (type === 'hair' ? avatar.style === p.hair
                                               : avatar[type] === p[type]);
            html += '<div class="pwg-cell b-' + p.rarity + (owned ? '' : ' locked') + (eq ? ' eq' : '') +
              '" data-prize="' + p.id + '">' +
              '<div class="e">' + p.emoji + '</div>' +
              '<div class="n">' + p.name + '</div>' +
              '<span class="pwg-rarity r-' + p.rarity + '" style="font-size:10px;padding:0 7px">' + p.rarity + '</span>' +
              '<div class="pwg-src">' + howTo(p) + '</div>' +
              (eq ? '<div class="pwg-eqtag">装備中</div>' : '') + '</div>';
          });
        return html + '</div>';
      }
      var ownedKnown = PRIZES.filter(function (p) {
        return w.owned.indexOf(p.id) >= 0;
      }).length;
      $('.pwg-page[data-page="dex"]').innerHTML =
        '<div class="pwg-note">コンプ率 ' + Math.round(ownedKnown / PRIZES.length * 100) +
        '%（' + ownedKnown + '/' + PRIZES.length + '）／ 所持品タップで装備・解除</div>' +
        section('💇 髪型', 'hair') + section('🪽 羽', 'wing') +
        section('🧣 マント', 'cape') + section('👗 服', 'outfit') +
        section('🎩 アクセサリ', 'acc') + section('✨ 装飾', 'extra') +
        section('🏷️ 称号', 'title');
      ov.querySelectorAll('[data-prize]').forEach(function (el) {
        el.addEventListener('click', function () {
          var p = PRIZE_BY_ID[el.getAttribute('data-prize')];
          if (wallet().owned.indexOf(p.id) < 0) { sfx('error'); return; }
          if (p.type === 'hair') {
            /* 髪型番号は avatar.style。解除時は無料髪型の 0 に戻す */
            avatar.style = (avatar.style === p.hair) ? 0 : p.hair;
          } else {
            avatar[p.type] = (avatar[p.type] === p[p.type]) ? 0 : p[p.type];
          }
          sfx('tap');
          /* 第3引数に全パーツ（style 含む）を渡す（旧呼び出し側は acc/title のみ参照） */
          onEquip(avatar.acc, avatar.title, Object.assign({}, avatar));
          renderDex();
        });
      });
    }
    /* ---- ミッション ---- */
    function renderMissions() {
      var w = wallet();
      var html = '<div class="pwg-note">連続来店 <b style="color:#fcd34d">' + w.streak +
        '日目</b>（2日目から来店ボーナス）／ ミッションは毎日リセット</div>';
      MISSIONS.forEach(function (m) {
        var done = !!w.daily.missions[m.id];
        html += '<div class="pwg-mis' + (done ? ' done' : '') + '"><span>' + m.emoji + '</span>' +
          '<span>' + m.label + '</span><span class="rw">' +
          (done ? '達成済み ✓' : '🪙+' + m.reward) + '</span></div>';
      });
      html += '<div class="pwg-note">コインは台で遊んだりミッションで貯まるよ</div>';
      $('.pwg-page[data-page="mission"]').innerHTML = html;
    }
    /* ---- タブ・閉じる ---- */
    ov.querySelectorAll('.pwg-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        sfx('tap');
        ov.querySelectorAll('.pwg-tab').forEach(function (t) { t.classList.toggle('on', t === tab); });
        var name = tab.getAttribute('data-tab');
        ov.querySelectorAll('.pwg-page').forEach(function (pg) {
          pg.style.display = pg.getAttribute('data-page') === name ? '' : 'none';
        });
        if (name === 'dex') renderDex();
        if (name === 'mission') renderMissions();
        refresh();
      });
    });
    function close() { ov.remove(); }
    $('.pwg-close').addEventListener('click', function () { sfx('close'); close(); });
    ov.addEventListener('pointerdown', function (e) { if (e.target === ov) close(); });
    refresh();
    return { close: close, refresh: refresh };
  }

  root.PWArcadeGacha = {
    wallet: wallet, addCoins: addCoins, spendCoins: spendCoins,
    pull: pull, prizes: prizes, ownedAcc: ownedAcc, ownedTitles: ownedTitles,
    ownedParts: ownedParts, counterPrizes: counterPrizes,
    cranePrizes: cranePrizes, gamePrizes: gamePrizes,
    checkGameUnlocks: checkGameUnlocks,
    grantPrize: grantPrize, hasPrize: hasPrize,
    dailyMission: dailyMission, missions: function () { return MISSIONS.slice(); },
    openUI: openUI, onChange: onChange,
    PULL_COST: PULL_COST
  };
})();
