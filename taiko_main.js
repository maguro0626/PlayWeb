/* 太鼓の超人 本体 — taiko.html から切り出し(push上限対策)。
   先に taiko_data.js と taiko_3d.js を読み込むこと。 */
/*__TAIKO_MAIN__*/
(function () {
'use strict';
/* ================================================================
   太鼓リズム — 太鼓リズムゲーム（WebAudio合成のオリジナル曲）
   譜面は曲データから決定的に生成する（同じ曲・同じ難易度＝同じ譜面）。
   ================================================================ */
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

/* 曲データ SONGS は taiko_data.js へ切り出し済み(push上限対策) */
var SONGS = window.__PW_TAIKO_SONGS__;
function songById(id) { for (var i = 0; i < SONGS.length; i++) if (SONGS[i].id === id) return SONGS[i]; return SONGS[0]; }

/* 実音源曲の曲データ：16分音符グリッドを最初の拍（offset）から曲の終わりまで敷く */
function realSongData(song) {
  var stepDur = 60 / song.bpm / 4;
  var totalSteps = songTotalSteps(song);
  return { stepDur: stepDur, totalSteps: totalSteps, duration: song.duration, melEvents: {}, melSteps: {}, bassByBar: [], bars: totalSteps / 16, real: true };
}

/* v155: 全曲が実音源曲になったため、曲データは常に実音源用を返す。
   シンセ曲のフレーズ展開（mel／scale／seq からのメロディ生成）は除去した */
function buildSongData(song) {
  return realSongData(song);
}

/* ---------------- 難易度と譜面生成（決定的） ---------------- */
var DIFFS = {
  easy:   { label: 'かんたん',   grid: 4, pAccent: 0.85, pOff: 0.55, minGap: 4, good: 0.095, bad: 0.190, approach: 1.9 },
  normal: { label: 'ふつう',     grid: 2, pAccent: 0.80, pOff: 0.22, minGap: 2, good: 0.075, bad: 0.160, approach: 1.9 },
  hard:   { label: 'むずかしい', grid: 1, pAccent: 0.96, pOff: 0.60, minGap: 1, good: 0.058, bad: 0.130, runLen: 5, approach: 1.55 },
  /* おに：密度を大幅に上げ、長い連打(runLen)で難しくする。同時打ち（ペア）は廃止（2026-11-22 本人指示）。
     精密解析で拾った追加オンセット(xon)と確率引き上げで単発の密度と連打で難しくする。
     approach はノーツの見え始めから判定までの秒数（短いほど速く流れる） */
  oni:    { label: 'おに',       grid: 1, pAccent: 1.00, pOff: 0.96, minGap: 1, good: 0.048, bad: 0.108, runLen: 9, approach: 1.32 },
  /* うら：その曲の「おに」をランクA以上でクリアすると解放（曲ごと）。
     譜面は buildChartUra が全オンセット採用＋32分連打で生成する。
     既存4難易度の生成ロジックには一切触れない */
  ura:    { label: 'うら',       grid: 1, pAccent: 1.00, pOff: 1.00, minGap: 1, good: 0.042, bad: 0.095, runLen: 16, approach: 1.1 }
};
/* ---------------- サビ区間とオンセット ----------------
   chorus は全曲が持つサビ区間（秒）の配列（音量エネルギーの解析で特定）。
   譜面生成と演奏中の見た目で共用する。 */
function inChorus(song, t) {
  var c = song.chorus;
  if (!c) return false;
  for (var i = 0; i < c.length; i++) { if (t >= c[i][0] && t < c[i][1]) return true; }
  return false;
}
/* 実音源曲のオンセット強度（0〜9）：steps の step 番目の文字。範囲外は 0 */
function onsetStr(song, step) {
  var s = song.steps;
  if (!s || step < 0 || step >= s.length) return 0;
  var v = s.charCodeAt(step) - 48;
  return (v >= 0 && v <= 9) ? v : 0;
}
/* 追加オンセット（xon）：粗い解析（steps）では強度0になったが、精密解析では
   実オンセットが見つかったステップ。hard/おに でのみ強度3として扱い、
   同時押し廃止で減る密度を「実在する音」で補う。かんたん/ふつう は読まない */
function xonStr(song, step) {
  var x = song.xon;
  if (!x || step < 0 || step >= x.length) return 0;
  return x.charCodeAt(step) === 49 ? 3 : 0;
}
/* ステップごとの時刻微調整（delta）：グリッド時刻から実オンセットへのズレ（秒）。
   delta は base64 字母で 2.5ms 刻み・±80ms を符号化した文字列（解析側で生成）。
   全難易度共通。ノーツの「置く/置かない」の判断には使わず、時刻だけをずらす */
var DELTA_ALPHA = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+/';
function stepDelta(song, step) {
  var d = song.delta;
  if (!d || step < 0 || step >= d.length) return 0;
  var idx = DELTA_ALPHA.indexOf(d[step]);
  if (idx < 0) return 0;
  return (idx - 32) * 0.0025;
}
/* ---------------- 区間グリッド（テンポが途中で変わる曲への対応） ----------------
   曲は任意で segs: [{from, bpm, off}] を持つ。from は区間の開始ステップ
   （ステップ番号は曲を通して連続）、bpm/off はその区間のグリッド
   （off はステップ 0 をその区間のグリッドで外挿した時刻）。
   区間が無い曲は従来通りの単一グリッドで、以下の変換は従来の計算式
   （offset + step * (60/bpm/4) 等）と浮動小数点まで完全一致する。
   gridTime: ステップ（小数可）→ 時刻（秒）／ gridStepAt: その逆変換 ／
   songTotalSteps: 曲長から決まる最終ステップ番号。
   将来 3 区間以上の曲が来ても segs に足すだけでよい。 */
function songSegs(song) {
  if (song._segs) return song._segs;
  var list = [{ from: 0, off: song.offset || 0, sd: 60 / song.bpm / 4 }];
  if (song.segs) {
    for (var i = 0; i < song.segs.length; i++) {
      var sg = song.segs[i];
      list.push({ from: sg.from, off: sg.off, sd: 60 / sg.bpm / 4 });
    }
  }
  song._segs = list;
  return list;
}
function gridTime(song, step) {
  var segs = songSegs(song);
  var j = 0;
  for (var i = 1; i < segs.length; i++) { if (step >= segs[i].from) j = i; else break; }
  return segs[j].off + step * segs[j].sd;
}
function gridStepAt(song, t) {
  var segs = songSegs(song);
  var j = 0;
  for (var i = 1; i < segs.length; i++) { if (t >= segs[i].off + segs[i].from * segs[i].sd) j = i; else break; }
  return (t - segs[j].off) / segs[j].sd;
}
function songTotalSteps(song) {
  var segs = songSegs(song);
  var last = segs[segs.length - 1];
  return Math.max(0, last.from + Math.floor((song.duration - (last.off + last.from * last.sd)) / last.sd));
}
/* 生成譜面の32分スナップ：オンセット（グリッド＋delta）の時刻に最も近い
   32分（0.5ステップ）グリッド位置を返す。区間グリッド上でもそのまま使える */
function snapStep32(song, step) {
  return Math.round(gridStepAt(song, gridTime(song, step) + stepDelta(song, step)) * 2) / 2;
}
/* ボーカル強度（vst）：歌もの曲のみ持つ、ボーカル帯域のオンセット強度 0〜9 */
function vocalStr(song, step) {
  var v = song.vst;
  if (!v || step < 0 || step >= v.length) return 0;
  var n = v.charCodeAt(step) - 48;
  return (n >= 0 && n <= 9) ? n : 0;
}
/* オンセット強度→配置確率（難易度別、添字が強度 0〜9）。強度 0 は常に 0＝置かない */
var DIFF_KEYS = ['easy', 'normal', 'hard', 'oni', 'ura'];
/* 旧・大音符の乱数消費互換シム用テーブル：既存4難易度の譜面（乱数列＝ステップ/種別）を一切変えないため、
   従来の大音符抽選が消費していた乱数だけを同じ条件で消費する。大音符そのものは生成しない */
var LEGACY_ROLL_PROB = { easy: 0, normal: 0.16, hard: 0.27, oni: 0.42 };
/* 初回 renderSongList（新システム定義より前に走る）から参照される定数はここで先行定義する */
var FILTERS = [['all', 'すべて'], ['fav', '★お気に入り'], ['lv5', 'Lv〜5'], ['lv68', 'Lv6〜8'], ['lv9', 'Lv9〜'], ['unplayed', '未プレイ'], ['cleared', 'クリア済'], ['fc', 'フルコンボ']];
var RANK_COEF = { S: 1.00, A: 0.92, B: 0.80, C: 0.60, D: 0.35 };
var ONSET_P = {
  easy:   [0, 0, 0, 0, 0.55, 0.70, 0.85, 0.95, 0.98, 1.00],
  normal: [0, 0.10, 0.14, 0.18, 0.45, 0.60, 0.75, 0.90, 0.97, 1.00],
  hard:   [0, 0.50, 0.60, 0.70, 0.84, 0.92, 0.98, 1.00, 1.00, 1.00],
  oni:    [0, 0.88, 0.92, 0.95, 0.98, 1.00, 1.00, 1.00, 1.00, 1.00],
  ura:    [0, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00]
};
/* サビ区間の確率倍率（難易度別）。最低難易度では上げ幅を小さくする */
var CHORUS_MUL = { easy: 1.15, normal: 1.30, hard: 1.90, oni: 2.30, ura: 2.60 };
/* 実音源曲の譜面生成（決定的・オンセット駆動）：実際に音が鳴っているステップ
   （steps の強度）に優先して置き、弱いステップは高難易度の埋め草程度、
   強度 0 には原則置かない。サビ区間は強度を引き上げ＋確率倍率で少し
   難しくし、大音符・連打も寄せる。同時打ちは廃止済みで、hard/おに は
   精密解析の追加オンセット（xon）を拾って密度を上げる。ノーツは
   オンセットに最も近い32分グリッド位置へスナップして置き、時刻は
   グリッド時刻そのものにする（v145〜）。最初の1小節は導入として空け、
   曲の最後の拍より後には置かない。シード固定のためマルチ対戦でも両端末で
   同じ譜面になる。 */
/* 山登りの詩（おに）専用の作り直し v2（妻の体感 Lv6 → 新方式でも Lv8 へ）:
   v142 版は「サビの均一フィル＋同種別寄せ」で単調な連打が増え、妻の体感
   （Lv6）より表示（Lv8）が過大だった。v2 は妻作2譜面（Love斬る／
   ゆめのはなし おに）の作譜スタイル分析に寄せて作り直す:
   - フィル位置はグリッド上の空きステップだけ（同時押しなし・最小間隔1）:
     サビは 16 分の流れを基本に、フレーズ末（16ステップ周期の末尾）の
     強度 0 フィルだけを息継ぎとして残す。3ステップ間隔は片方を抜いて
     2,1／1,2 のリズムにし、4ステップ間隔は中央を抜いて 1,2,1 にする。
     サビ外は「生成の抽選で落ちた実オンセット（強度>0／xon）」とボーカル
     強度 5 以上の位置を拾い、長い空白はボーカル強度 6 以上の拍位置に
     1 音置いて流れを切らさない。最初／最後のノーツの外側にある強い
     実オンセット（強度4以上）も拾う。強度 0 のフィルは従来の規律どおり
     サビ内かボーカル強度 5 以上の位置だけ。
   - 種別は同種別 2〜3 音のセルを基本に切替率が約 0.45 になるよう決め、
     同種別 6 連では必ず反転する。連打区間の内部切替が少ないまま長く
     なりそうな時は強制的に切り替え、均一な単調連打は作らない。
   決定的（シード固定）。他の曲・他の難易度には一切触れない。 */
function arrangeYamanoboriOni(song, notes) {
  var stepDur = 60 / song.bpm / 4;
  var rng = mulberry32(hashStr('taiko:' + song.id + ':oni:arrange2'));
  var occ = {};
  notes.forEach(function (n) { occ[n.step] = true; });
  var addSet = {};
  var i, st;
  function tryAdd(st2) {
    if (occ[st2] || addSet[st2]) return;
    addSet[st2] = true;
  }
  for (i = 1; i < notes.length; i++) {
    var a = notes[i - 1], b = notes[i], gap = b.step - a.step;
    if (Math.floor(a.step) + 1 >= b.step) continue; /* 間に置ける整数ステップが無い */
    for (st = Math.floor(a.step) + 1; st < b.step; st++) {
      var gt = gridTime(song, st);
      var ch = inChorus(song, gt);
      var str = Math.max(onsetStr(song, st), xonStr(song, st));
      var vs = vocalStr(song, st);
      if (ch) {
        /* サビ: フレーズ末（16ステップ周期の末尾）の強度0フィルは息継ぎとして残す */
        if (st % 16 === 15 && str === 0) continue;
        if (gap <= 2) { tryAdd(st); continue; }
        /* 3ステップ間隔で両方とも強度0なら片方を抜いて 2,1／1,2 のリズムに */
        if (gap === 3) {
          var strN = Math.max(onsetStr(song, st + 1), xonStr(song, st + 1));
          if (st === a.step + 1 && str === 0 && strN === 0 && rng() < 0.5) continue;
          tryAdd(st); continue;
        }
        /* 4ステップ間隔は中央を抜いて 1,2,1 のリズムにする（強度0の中央のみ） */
        if (gap === 4) { if (!(st === a.step + 2 && str === 0)) tryAdd(st); continue; }
        /* 長い空白も流れを切らないよう埋める（息継ぎ位置を除く） */
        tryAdd(st);
      } else {
        if (str >= 1) { tryAdd(st); continue; }        /* 落ちた実オンセット */
        if (vs >= 5) { tryAdd(st); continue; }          /* ボーカルの山 */
        /* 長い空白の流れ維持: 中央寄りの拍位置に 1 音だけ */
        if (gap >= 5 && vs >= 6 && st % 4 === 0 && st - a.step >= 2 && b.step - st >= 2) tryAdd(st);
      }
    }
  }
  /* 導入と終端: 最初／最後のノーツの外側に強い実オンセット（強度4以上）が
     生成の抽選で落ちていれば拾い、譜面の範囲を音楽本来の長さに合わせる */
  var stepsPerBar = (song.beatsPerBar || 4) * 4;
  var lastStepLim = Math.floor(gridStepAt(song, song.duration - 0.2));
  var firstStep = notes[0].step, lastStep = notes[notes.length - 1].step;
  for (st = stepsPerBar; st <= lastStepLim; st++) {
    if (st >= firstStep && st <= lastStep) continue;
    if (Math.max(onsetStr(song, st), xonStr(song, st)) >= 4) tryAdd(st);
  }
  var addSteps = Object.keys(addSet).map(Number).sort(function (x, y) { return x - y; });
  if (!addSteps.length) return notes;
  var adds = addSteps.map(function (st2) {
    return { step: st2, t: gridTime(song, st2), type: 'don', judged: 0, res: null }; /* 追加ノーツもグリッド時刻そのもの（delta は掛けない、v145） */
  });
  var merged = notes.concat(adds).sort(function (x, y) { return x.step - y.step; });
  /* 種別決め: 直前の種別とその連続長を見て、セル（2〜3音）単位で切り替える。
     連打区間（間隔1以下）の内部切替率が低いまま長くなりそうな時は強制的に
     切り替え、均一な単調連打（plain）を作らない。種別用に別の乱数列を使い、
     フィル側の調整で種別が組み替わらないようにする */
  var typeRng = mulberry32(hashStr('taiko:' + song.id + ':oni:arrange2t'));
  var prevType = null, runLen = 0, prevStep = null, sLen = 0, sSw = 0;
  for (i = 0; i < merged.length; i++) {
    var n = merged[i];
    var inStream = prevStep !== null && (n.step - prevStep) <= 1.01;
    if (!addSet[n.step]) { /* 既存ノーツは種別を変えない（統計の数え直しのみ） */
      if (inStream) { sLen++; if (n.type !== prevType) sSw++; } else { sLen = 1; sSw = 0; }
      if (n.type === prevType) runLen++; else { prevType = n.type; runLen = 1; }
      prevStep = n.step;
      continue;
    }
    var str2 = Math.max(onsetStr(song, n.step), xonStr(song, n.step));
    var type;
    if (prevType === null) type = (typeRng() < 0.5 ? 'don' : 'katsu');
    else {
      var pSwitch = runLen >= 5 ? 1 : (runLen >= 3 ? 0.75 : (runLen === 2 ? 0.5 : 0.4));
      /* 単調連打の防止: 長い連打区間で切替が少ない時は強制切替 */
      if (inStream && sLen >= 6 && sSw / Math.max(1, sLen - 1) <= 0.32) pSwitch = 1;
      else if (inStream && sLen >= 12 && sSw / Math.max(1, sLen - 1) <= 0.42) pSwitch = 1;
      type = (typeRng() < pSwitch) ? (prevType === 'don' ? 'katsu' : 'don') : prevType;
      /* 強いオンセットはドンで受ける（連続 6 以上になる場合を除く） */
      if (str2 >= 7 && type !== 'don' && !(prevType === 'don' && runLen >= 5) && typeRng() < 0.5) type = 'don';
    }
    n.type = type;
    if (inStream) { sLen++; if (type !== prevType) sSw++; } else { sLen = 1; sSw = 0; }
    if (type === prevType) runLen++; else { prevType = type; runLen = 1; }
    prevStep = n.step;
  }
  return merged;
}
/* Iとキミと僕（おに）専用アレンジ（2026-12-14 追加、本人の「おに難易度9相当」指示）:
   この曲はオンセットが偶数ステップ（8分位置）に91%集中し、素の生成おには
   394ノーツ・密度4.59/秒・表示Lv6（raw 6.17）にしかならない。山登りの詩の
   前例（arrangeYamanoboriOni）と同じ方式で、妻作譜面のスタイル指針
   （グリッド補完20〜33%・連打5〜7・切替率0.40〜0.44寄せ・サビに連打を寄せる）
   に沿って空きステップを補完する:
   - サビは16分の流れを基本に埋めるが、8ステップ周期末尾（st%8===7）の
     強度0フィルは息継ぎとして残し、連打が平均6前後で切れるようにする
     （BPM182の高速曲なので息継ぎは1拍でなく半拍周期）。
   - サビ外は「生成の抽選で落ちた実オンセット」とボーカル強度5以上の位置
     だけを拾い、長い空白はボーカル強度6以上の拍位置に1音置いて流れを切らさない。
   - 種別は同種別2〜3音のセルを基本に、追加ノーツの切替確率を前例より
     低め（0.22/0.35/0.60/0.80）にして全体の切替率を妻水準へ寄せる。
     均一な単調連打の防止は前例と同じ。
   結果: 584ノーツ・密度6.81/秒・グリッド補完29.8%・連打平均6.3（最長12）・
   切替率0.48・raw Lv 8.77 → 表示Lv9（Love斬るおに=Lv8基準、オバリ♡ raw 9.37
   より少し易しい9）。決定的（シード固定）。他の曲・他の難易度には一切触れない。 */
function arrangeItokimitobokuOni(song, notes) {
  var rng = mulberry32(hashStr('taiko:' + song.id + ':oni:arrange2'));
  var occ = {};
  notes.forEach(function (n) { occ[n.step] = true; });
  var addSet = {};
  var i, st;
  function tryAdd(st2) {
    if (occ[st2] || addSet[st2]) return;
    addSet[st2] = true;
  }
  for (i = 1; i < notes.length; i++) {
    var a = notes[i - 1], b = notes[i], gap = b.step - a.step;
    if (Math.floor(a.step) + 1 >= b.step) continue; /* 間に置ける整数ステップが無い */
    for (st = Math.floor(a.step) + 1; st < b.step; st++) {
      var gt = gridTime(song, st);
      var ch = inChorus(song, gt);
      var str = Math.max(onsetStr(song, st), xonStr(song, st));
      var vs = vocalStr(song, st);
      if (ch) {
        /* サビ: 8ステップ周期末尾の強度0フィルは息継ぎとして残す（連打を切る） */
        if (st % 8 === 7 && str === 0) continue;
        if (gap <= 2) { tryAdd(st); continue; }
        /* 3ステップ間隔で両方とも強度0なら片方を抜いて 2,1／1,2 のリズムに */
        if (gap === 3) {
          var strN = Math.max(onsetStr(song, st + 1), xonStr(song, st + 1));
          if (st === a.step + 1 && str === 0 && strN === 0 && rng() < 0.5) continue;
          tryAdd(st); continue;
        }
        /* 4ステップ間隔は中央を抜いて 1,2,1 のリズムにする（強度0の中央のみ） */
        if (gap === 4) { if (!(st === a.step + 2 && str === 0)) tryAdd(st); continue; }
        /* 長い空白も流れを切らないよう埋める（息継ぎ位置を除く） */
        tryAdd(st);
      } else {
        if (str >= 1) { tryAdd(st); continue; }        /* 落ちた実オンセット */
        if (vs >= 5) { tryAdd(st); continue; }          /* ボーカルの山 */
        /* 長い空白の流れ維持: 中央寄りの拍位置に 1 音だけ */
        if (gap >= 5 && vs >= 6 && st % 4 === 0 && st - a.step >= 2 && b.step - st >= 2) tryAdd(st);
      }
    }
  }
  /* 導入と終端: 最初／最後のノーツの外側に強い実オンセット（強度4以上）が
     生成の抽選で落ちていれば拾い、譜面の範囲を音楽本来の長さに合わせる */
  var stepsPerBar = (song.beatsPerBar || 4) * 4;
  var lastStepLim = Math.floor(gridStepAt(song, song.duration - 0.2));
  var firstStep = notes[0].step, lastStep = notes[notes.length - 1].step;
  for (st = stepsPerBar; st <= lastStepLim; st++) {
    if (st >= firstStep && st <= lastStep) continue;
    if (Math.max(onsetStr(song, st), xonStr(song, st)) >= 4) tryAdd(st);
  }
  var addSteps = Object.keys(addSet).map(Number).sort(function (x, y) { return x - y; });
  if (!addSteps.length) return notes;
  var adds = addSteps.map(function (st2) {
    return { step: st2, t: gridTime(song, st2), type: 'don', judged: 0, res: null }; /* 追加ノーツもグリッド時刻そのもの（delta は掛けない、v145） */
  });
  var merged = notes.concat(adds).sort(function (x, y) { return x.step - y.step; });
  /* 種別決め: 直前の種別とその連続長を見て、セル（2〜3音）単位で切り替える。
     切替確率は前例より低めにして全体の切替率を妻水準（0.40〜0.44）へ寄せる。
     連打区間（間隔1以下）の内部切替率が低いまま長くなりそうな時は強制的に
     切り替え、均一な単調連打（plain）を作らない。種別用に別の乱数列を使う */
  var typeRng = mulberry32(hashStr('taiko:' + song.id + ':oni:arrange2t'));
  var prevType = null, runLen = 0, prevStep = null, sLen = 0, sSw = 0;
  for (i = 0; i < merged.length; i++) {
    var n = merged[i];
    var inStream = prevStep !== null && (n.step - prevStep) <= 1.01;
    if (!addSet[n.step]) { /* 既存ノーツは種別を変えない（統計の数え直しのみ） */
      if (inStream) { sLen++; if (n.type !== prevType) sSw++; } else { sLen = 1; sSw = 0; }
      if (n.type === prevType) runLen++; else { prevType = n.type; runLen = 1; }
      prevStep = n.step;
      continue;
    }
    var str2 = Math.max(onsetStr(song, n.step), xonStr(song, n.step));
    var type;
    if (prevType === null) type = (typeRng() < 0.5 ? 'don' : 'katsu');
    else {
      var pSwitch = runLen >= 5 ? 1 : (runLen >= 4 ? 0.80 : (runLen === 3 ? 0.60 : (runLen === 2 ? 0.35 : 0.22)));
      /* 単調連打の防止: 長い連打区間で切替が少ない時は強制切替 */
      if (inStream && sLen >= 6 && sSw / Math.max(1, sLen - 1) <= 0.32) pSwitch = 1;
      else if (inStream && sLen >= 12 && sSw / Math.max(1, sLen - 1) <= 0.42) pSwitch = 1;
      type = (typeRng() < pSwitch) ? (prevType === 'don' ? 'katsu' : 'don') : prevType;
      /* 強いオンセットはドンで受ける（連続 6 以上になる場合を除く） */
      if (str2 >= 7 && type !== 'don' && !(prevType === 'don' && runLen >= 5) && typeRng() < 0.5) type = 'don';
    }
    n.type = type;
    if (inStream) { sLen++; if (type !== prevType) sSw++; } else { sLen = 1; sSw = 0; }
    if (type === prevType) runLen++; else { prevType = type; runLen = 1; }
    prevStep = n.step;
  }
  return merged;
}
function buildChartReal(song, diffKey) {
  if (diffKey === 'ura') return buildChartUra(song);
  var P = DIFFS[diffKey];
  var stepDur = 60 / song.bpm / 4;
  var stepsPerBar = (song.beatsPerBar || 4) * 4;
  var totalSteps = songTotalSteps(song);
  var rng = mulberry32(hashStr('taiko:' + song.id + ':' + diffKey));
  var notes = [];
  var lastStep = -9999;
  var lastPos = -9999;
  for (var step = stepsPerBar; step <= totalSteps; step++) {
    if (step % P.grid !== 0) continue;
    if (step - lastStep < P.minGap) continue;
    var t = gridTime(song, step);
    if (t > song.duration - 0.2) break; /* 最後の拍以降・終端ギリギリには置かない */
    var rawStr = onsetStr(song, step);
    var str = rawStr;
    /* hard/おに：粗解析で強度0でも精密解析で実オンセットがあるステップ（xon）を強度3として拾う */
    if (str <= 0 && (diffKey === 'hard' || diffKey === 'oni')) str = xonStr(song, step);
    var ch = inChorus(song, t);
    var p;
    if (str <= 0) {
      /* 強度 0 には置かない（旧・サビの拍位置フィルは廃止：実オンセットの xon で代替） */
      p = 0;
    } else {
      var effStr = ch ? Math.min(9, str + (diffKey === 'oni' ? 3 : (diffKey === 'hard' ? 2 : 1))) : str; /* サビは強度を引き上げて読む（おに3段・むずかしい2段） */
      p = ONSET_P[diffKey][effStr];
      if (ch) p = Math.min(0.995, p * CHORUS_MUL[diffKey]);
      /* 歌もの（vst あり）・hard/おに：ボーカルの立ち上がりを優先し、伴奏だけの
         オンセットは間引いて「歌とズレた譜面」を減らす */
      if (song.vst && (diffKey === 'hard' || diffKey === 'oni')) {
        var vs = vocalStr(song, step);
        if (vs >= 5) p = Math.min(0.995, p * 1.3);
        /* 伴奏のみは少しだけ間引く（密度を落としすぎない。おに は飽和しやすいので間引きを弱める） */
        else if (rawStr >= 1 && vs <= 0) p *= (diffKey === 'oni' ? (ch ? 0.93 : 0.88) : (ch ? 0.85 : 0.72));
      }
    }
    if (rng() >= p) continue;
    var barStart = step % stepsPerBar === 0;
    var accent = str >= 6; /* 強いオンセット＝アクセント */
    var r = rng();
    var type = (str >= 5) ? (r < 0.62 ? 'don' : 'katsu') : (r < 0.42 ? 'don' : 'katsu');
    var n = notes.length, runLim = P.runLen || 3, run = 0;
    while (run < runLim && run < n && notes[n - 1 - run].type === type) run++;
    if (run >= runLim) type = (type === 'don') ? 'katsu' : 'don';
    else if (ch && n > 0 && rng() < (diffKey === 'oni' ? 0.45 : (diffKey === 'hard' ? 0.38 : 0.30))) {
      /* サビは連打寄せ：直前と同じ種別を、連続上限の範囲で維持しやすくする（高難易度ほど強く） */
      var pt = notes[n - 1].type, pr = 0;
      while (pr < runLim && pr < n && notes[n - 1 - pr].type === pt) pr++;
      if (pr < runLim) type = pt;
    }
    /* 旧・大音符抽選の乱数消費だけを再現する互換シム（譜面のステップ/種別を変えないため）。
       大音符は生成しない（v118 で概念自体を廃止） */
    var legacyRoll = false;
    if (LEGACY_ROLL_PROB[diffKey] > 0 && barStart) legacyRoll = rng() < LEGACY_ROLL_PROB[diffKey] * (str >= 7 ? 1.8 : 0.7) * (ch ? 1.3 : 1);
    if (!legacyRoll && diffKey === 'oni' && accent) legacyRoll = rng() < 0.22 * (ch ? 1.3 : 1);
    /* ノーツは32分（0.5ステップ）グリッドへスナップして置く（v145）：
       オンセット時刻（グリッド＋delta）に最も近い32分位置を選び、ノーツの
       時刻はその位置のグリッド時刻そのものにする。連続 delta でノーツ間隔が
       場所ごとに揺れるのをやめ、妻の自作譜面と同じ等間隔の配置に統一する。
       直前のノーツと同じ32分位置に重なった場合は置かない（同時扱いの回避）。
       置く/置かないの抽選と lastStep の進みは従来通り（整数ステップ基準） */
    var pos = snapStep32(song, step);
    if (pos !== lastPos) {
      notes.push({ step: pos, t: gridTime(song, pos), type: type, judged: 0, res: null });
      lastPos = pos;
    }
    lastStep = step;
    /* 同時打ち（ペア）は廃止済み：密度は xon・確率・連打で作る */
  }
  if (diffKey === 'oni' && song.id === 'yamanobori') notes = arrangeYamanoboriOni(song, notes);
  if (diffKey === 'oni' && song.id === 'itokimitoboku') notes = arrangeItokimitobokuOni(song, notes);
  return notes;
}
function buildChart(song, diffKey) {
  /* v155: 全曲が実音源曲になったため、譜面生成は常に実音源経路。
     シンセ曲用の生成分岐（メロディ駆動）は除去した */
  return buildChartReal(song, diffKey);
}
/* 判定：dt秒ずれ → 'good'|'ok'|null(不可窓の外) */
function judgeFor(dt, diffKey) {
  var P = DIFFS[diffKey];
  var a = Math.abs(dt);
  if (a <= P.good) return 'good';
  if (a <= P.bad) return 'ok';
  return null;
}
function scoreFor(res) {
  return res === 'good' ? 300 : (res === 'ok' ? 100 : 0);
}
var CLEAR_LINE = 70;
function gaugeDelta(res, totalNotes) {
  if (res === 'good') return 125 / Math.max(1, totalNotes);
  if (res === 'ok') return 55 / Math.max(1, totalNotes);
  return -4.5;
}
function makeResult(counts, gauge, totalNotes) {
  var total = Math.max(1, totalNotes);
  var acc = (counts.good + counts.ok * 0.5) / total;
  var clear = gauge >= CLEAR_LINE;
  var rank = acc >= 0.95 ? 'S' : (acc >= 0.88 ? 'A' : (acc >= 0.75 ? 'B' : (acc >= 0.60 ? 'C' : 'D')));
  if (!clear && (rank === 'S' || rank === 'A')) rank = 'B';
  return { acc: acc, clear: clear, rank: rank };
}

/* ---------------- セーブ（ベスト記録） ----------------
   account.js のクラウドマージが読み込み後に localStorage へ書き戻すため、
   読み込み時に1回だけ読む方式では後着した良い記録を取りこぼす。
   reaction.html と同じく、メモリ保持＋union（大きい方）＋再描画フックで対策する。 */
var SAVE_KEY = 'taiko_best_v1';
var saveCache = null;
/* v122: 称号（段位）ラダーのデータ。need=-1 は「おに全曲」を表す。
   描画セクションの renderSongList() 初期呼び出し（このファイルの前方）から
   参照されるため、関数群（後方）より前にここで定義しておく */
var DAN_LADDER = [
  { name: '見習い', kind: null, need: 0 },
  { name: '初段', kind: 'oni', need: 1 },
  { name: '二段', kind: 'oni', need: 3 },
  { name: '三段', kind: 'oni', need: 5 },
  { name: '四段', kind: 'oni', need: 8 },
  { name: '五段', kind: 'oni', need: 11 },
  { name: '六段', kind: 'oni', need: 14 },
  { name: '七段', kind: 'oni', need: 17 },
  { name: '八段', kind: 'oni', need: 20 },
  { name: '九段', kind: 'oni', need: -1 },
  { name: '十段', kind: 'ura', need: 3 },
  { name: '達人', kind: 'ura', need: 10 }
];
var RANK_VAL = { S: 5, A: 4, B: 3, C: 2, D: 1 };
function rankVal(r) { return RANK_VAL[r] || 0; }
function loadSave() {
  var s = {};
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) {}
  if (!s.best || typeof s.best !== 'object') s.best = {};
  if (!s.rank || typeof s.rank !== 'object') s.rank = {};
  if (saveCache && saveCache.best) {
    Object.keys(saveCache.best).forEach(function (k) {
      if (typeof saveCache.best[k] === 'number' && (typeof s.best[k] !== 'number' || saveCache.best[k] > s.best[k])) s.best[k] = saveCache.best[k];
    });
  }
  if (saveCache && saveCache.rank) {
    Object.keys(saveCache.rank).forEach(function (k) {
      if (rankVal(saveCache.rank[k]) > rankVal(s.rank[k])) s.rank[k] = saveCache.rank[k];
    });
  }
  saveCache = { best: Object.assign({}, s.best), rank: Object.assign({}, s.rank) };
  return s;
}
function storeSave(o) {
  var cur = loadSave();
  if (!o.best || typeof o.best !== 'object') o.best = {};
  if (!o.rank || typeof o.rank !== 'object') o.rank = {};
  Object.keys(cur.best).forEach(function (k) { if (typeof cur.best[k] === 'number' && (typeof o.best[k] !== 'number' || cur.best[k] > o.best[k])) o.best[k] = cur.best[k]; });
  Object.keys(cur.rank).forEach(function (k) { if (rankVal(cur.rank[k]) > rankVal(o.rank[k])) o.rank[k] = cur.rank[k]; });
  saveCache = { best: Object.assign({}, o.best), rank: Object.assign({}, o.rank) };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(o)); } catch (e) {}
}
function bestKey(songId, diff) { return songId + ':' + diff; }
function getBest(songId, diff) { var s = loadSave(); var v = s.best[bestKey(songId, diff)]; return typeof v === 'number' ? v : null; }
function getRank(songId, diff) { var s = loadSave(); var v = s.rank[bestKey(songId, diff)]; return typeof v === 'string' ? v : null; }

/* ---------------- オーディオ（全て合成） ---------------- */
var AC = null, master = null, noiseBuf = null;
var muted = false;
try { muted = localStorage.getItem('taiko_mute') === '1'; } catch (e) {}
function ensureAudio() {
  try {
    if (!AC) {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      /* v136: 診断ログ用に AudioContext の状態遷移を記録する。特に
         suspended への遷移は「シンセ時計が止まる／SE が無音になる」事故の
         直接の手がかりになるため即時フラッシュで残す */
      if (AC.addEventListener) {
        try { AC.addEventListener('statechange', function () { diagLog('ac-state', { st: AC.state }, AC.state === 'suspended'); }); } catch (e) {}
      }
      master = AC.createGain();
      master.gain.value = muted ? 0 : 0.9;
      master.connect(AC.destination);
      noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (AC.state === 'suspended') acResumeLogged('ensure');
    edSeBusReady(); /* v157: エディタSEバスを AC と一緒に用意しておく（未使用時は無音の素通り） */
  } catch (e) {}
  if (startVoiceAb && !startVoiceBuf) decodeStartVoice(); /* 開始ボイスのデコード再試行 */
  if (Object.keys(comboVoiceAb).length && !comboVoiceAllReady()) decodeComboVoices(); /* 節目ボイスのデコード再試行 */
}
/* v156: AudioContext の resume 試行と成否を診断ログへ残す。
   着信・通知・ロック画面で iOS が AC を suspended／interrupted にすると、
   曲（シンセ時計）と打鍵 SE が無音のまま固まる。従来は resume() を投げる
   だけで結果を見ていなかったため、「試したのに戻らなかった」ケースが
   ログに残らなかった。試行は遷移の初回だけ、成功は失敗が続いた後の
   復帰時だけ、失敗は10回連続時点で1回だけ記録し、連打で埋めない */
var acResumeFails = 0, acResumeAttemptLogged = false;
function acResumeLogged(why) {
  if (!AC || AC.state === 'running') return;
  if (!acResumeAttemptLogged) {
    acResumeAttemptLogged = true;
    diagLog('ac-resume', { why: why, from: AC.state }, true);
  }
  var p = null;
  try { p = AC.resume(); } catch (e) {
    acResumeFails++;
    if (acResumeFails === 10) diagLog('ac-resume-ng', { why: why, err: String((e && e.message) || e).slice(0, 60), fails: acResumeFails }, true);
    return;
  }
  if (p && p.then) p.then(function () {
    if (AC.state === 'running') {
      if (acResumeFails > 0 || acResumeAttemptLogged) diagLog('ac-resume-ok', { why: why, fails: acResumeFails }, true);
      acResumeFails = 0; acResumeAttemptLogged = false;
    } else {
      acResumeFails++;
      if (acResumeFails === 10) diagLog('ac-resume-ng', { why: why, st: AC.state, fails: acResumeFails }, true);
    }
  }, function (e) {
    acResumeFails++;
    if (acResumeFails === 10) diagLog('ac-resume-ng', { why: why, err: String((e && e.message) || e).slice(0, 60), fails: acResumeFails }, true);
  });
}
function setMuted(m) {
  muted = m;
  try { localStorage.setItem('taiko_mute', m ? '1' : '0'); } catch (e) {}
  if (master) master.gain.value = m ? 0 : 0.9;
  /* 実音源にもミュートを効かせる。ただし待機ゲート中の曲要素は、全体の
     ミュート解除で待機中の消音まで解けてしまわないよう、消音を再固定する */
  Object.keys(realAudio).forEach(function (k) { var r = realAudio[k]; if (r && r.el) { if (r.el === songGateEl) silenceRealEl(r.el); else r.el.muted = m; } });
  var b = document.getElementById('muteBtn');
  if (b) { b.textContent = m ? '🔇' : '🔊'; b.setAttribute('aria-pressed', String(!m)); }
}
function toneAt(freq, t, dur, type, vol, slideTo) {
  if (!AC) return;
  var o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  /* v157: 出力先は通常 master。エディタ内SEだけ playHit が一時的に
     seDestNode（エディタ専用バス）へ差し替える */
  o.connect(g); g.connect(seDestNode || master);
  o.start(t); o.stop(t + dur + 0.05);
}
function noiseAt(t, dur, fType, freq, q, vol, atk) {
  if (!AC || !noiseBuf) return;
  var src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  src.playbackRate.value = 0.7 + Math.random() * 0.6;
  var f = AC.createBiquadFilter(); f.type = fType; f.frequency.value = freq; f.Q.value = q;
  var g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + (atk || 0.004));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(seDestNode || master);
  src.start(t); src.stop(t + dur + 0.05);
}
/* 伴奏ドラムは打撃SE（ドン/カツ）と必ず別音色にする（実機FB：曲中の音と自分の打音が紛らわしい）。
   キックはドンより短く・低く・打面スナップなし。スネアはカツのノイズ帯域2600Hzから
   1オクターブ以上下げ、アタックを柔らかく長めにして「シャッ」と聞こえるようにする。
   ハットもアタックを少し柔らかくし、クリックではなく「チッ」という粒に寄せる。 */
function kickAt(t, vol) { toneAt(118, t, 0.10, 'sine', vol, 40); }
function snareAt(t, vol) { noiseAt(t, 0.16, 'bandpass', 1050, 0.7, vol, 0.018); toneAt(165, t, 0.09, 'triangle', vol * 0.45, 105); }
function hatAt(t, vol, open) { noiseAt(t, open ? 0.15 :  0.05, 'highpass', 7600, 0.7, vol, open ? 0.012 : 0.010); }
/* 太鼓の音（プレイヤーの打撃専用。伴奏には使わない）: ドン=面（低く太く）/ カツ=縁（高く締まる）
   音色セットを5種から選べる（設定は端末に保存）。どのセットも「鋭いアタック＋短い減衰」で
   打った音だと分かる形にし、伴奏側の音（キック=短く低いサイン、スネア=1050Hz帯で
   アタックの柔らかいノイズ、大太鼓=スナップなしの長い胴鳴り、鈴=高域の純音）とは
   帯域・減衰・アタックのどれかで必ず聞き分けられるように設計している。 */
/* -- 標準：従来の太鼓の音 -- */
function donStd(t, vol) { toneAt(168, t, 0.24, 'sine', vol, 57); noiseAt(t, 0.03, 'lowpass', 900, 0.6, vol * 0.35); }
function katsuStd(t, vol) { toneAt(640, t, 0.10, 'square', vol * 0.5, 300); noiseAt(t, 0.05, 'bandpass', 2600, 1.2, vol * 0.7); }
/* -- 木の音：木魚の胴鳴り＋拍子木の乾いたクリック -- */
function donWood(t, vol) {
  toneAt(340, t, 0.10, 'triangle', vol * 0.9, 190);
  toneAt(660, t, 0.05, 'sine', vol * 0.32);
  noiseAt(t, 0.03, 'bandpass', 1900, 5, vol * 0.8);
}
function katsuWood(t, vol) {
  noiseAt(t, 0.022, 'bandpass', 3400, 7, vol);
  toneAt(1150, t, 0.04, 'triangle', vol * 0.45, 820);
}
/* -- 電子音：シンセパーカッション。速いピッチドロップ＋金属的なピング -- */
function donElec(t, vol) {
  toneAt(240, t, 0.16, 'sine', vol, 52);
  noiseAt(t, 0.018, 'highpass', 4200, 0.7, vol * 0.45);
}
function katsuElec(t, vol) {
  toneAt(1240, t, 0.07, 'square', vol * 0.32, 780);
  noiseAt(t, 0.03, 'bandpass', 5200, 2, vol * 0.55);
}
/* -- 軽い音：高めで短く、小気味よいポップな打音 -- */
function donLight(t, vol) {
  toneAt(262, t, 0.13, 'sine', vol * 0.85, 148);
  toneAt(524, t, 0.06, 'triangle', vol * 0.28);
}
function katsuLight(t, vol) {
  toneAt(1046, t, 0.06, 'triangle', vol * 0.5, 784);
  noiseAt(t, 0.02, 'highpass', 6000, 0.7, vol * 0.3);
}
/* -- 重い音：低く長く、ドスッと沈む打音 -- */
function donHeavy(t, vol) {
  toneAt(120, t, 0.32, 'sine', vol, 36);
  toneAt(74, t, 0.26, 'triangle', vol * 0.38, 32);
  noiseAt(t, 0.045, 'lowpass', 600, 0.6, vol * 0.55);
}
function katsuHeavy(t, vol) {
  toneAt(392, t, 0.11, 'square', vol * 0.48, 215);
  noiseAt(t, 0.06, 'bandpass', 1500, 1.4, vol * 0.7);
}
var SE_SETS = [
  { id: 'standard', label: '標準' },
  { id: 'wood', label: '木の音' },
  { id: 'elec', label: '電子音' },
  { id: 'light', label: '軽い音' },
  { id: 'heavy', label: '重い音' }
];
var SE_IMPL = {
  standard: { don: donStd, katsu: katsuStd },
  wood: { don: donWood, katsu: katsuWood },
  elec: { don: donElec, katsu: katsuElec },
  light: { don: donLight, katsu: katsuLight },
  heavy: { don: donHeavy, katsu: katsuHeavy }
};
var toneKits=window.PWTaikoTones;
toneKits.kits.forEach(function(k){
  SE_SETS.push({id:k[0],label:k[1]});
  function sample(rim){
    return function(t,v){toneKits.play(AC,seDestNode||master,k[0],rim,t,v)};
  }
  SE_IMPL[k[0]]={don:sample(false),katsu:sample(true)};
});
var hitLevel=1, hitBus=null;
try {
  var savedHitLevel=localStorage.getItem('taiko_hit_level');
  if(savedHitLevel!==null&&Number.isFinite(+savedHitLevel))hitLevel=clamp(+savedHitLevel,0,2.5);
} catch(_){}
function prepareHitBus(){
  if(!AC)return;
  toneKits.prepare(AC,seSet);
  if(hitBus)return;
  hitBus=AC.createGain();hitBus.gain.value=hitLevel;
  // Zero look-ahead. Leave quiet hits linear and round off loud transients
  // independently from the music, preview and spoken countdown.
  var soft=AC.createWaveShaper(),curve=new Float32Array(2049);
  var headroom=AC.createGain();headroom.gain.value=.2;
  for(var i=0;i<curve.length;i++){
    var v=(i/1024-1)*5,a=Math.abs(v);
    curve[i]=a<=.64?v:Math.sign(v)*(.64+.33*Math.tanh((a-.64)/.33));
  }
  soft.curve=curve;hitBus.connect(headroom);headroom.connect(soft);soft.connect(master);
}
function setHitLevel(n){
  hitLevel=clamp(n,0,2.5);
  if(hitBus)hitBus.gain.setTargetAtTime(hitLevel,AC.currentTime,.004);
  $('hitLevel').value=Math.round(hitLevel*100);
  $('hitReadout').textContent=Math.round(hitLevel*100)+'%';
  try{localStorage.setItem('taiko_hit_level',String(hitLevel))}catch(_){}
}
function kitHit(type,t,v){
  if(!AC||hitLevel===0)return;
  if(!hitBus)prepareHitBus();
  var dest=seDestNode;
  seDestNode=dest||hitBus;
  try{SE_IMPL[seSet][type](t,v)}finally{seDestNode=dest}
}
var SE_SET_KEY = 'taiko_se_set';
var seSet = 'hide';
try { var savedSeSet = localStorage.getItem(SE_SET_KEY); if (savedSeSet && SE_IMPL[savedSeSet]) seSet = savedSeSet; } catch (e) {}
function setSeSet(id) {
  if (!SE_IMPL[id]) return false;
  seSet = id;
  prepareHitBus();
  try { localStorage.setItem(SE_SET_KEY, id); } catch (e) {}
  try { var sel = document.getElementById('seSetSel'); if (sel) sel.value = id; } catch (e) {}
  return true;
}
/* セット切り替え時の試聴：ドン→カツを続けて1回ずつ鳴らす */
function previewSeSet() {
  ensureAudio();
  if (!AC) return;
  prepareHitBus();
  var t = AC.currentTime;
  donAt(t, 0.8);
  katsuAt(t + 0.22, 0.65);
}
/* 打撃SEの入口：選択中のセットへ振り分ける（伴奏からは呼ばない） */
function donAt(t, vol) { kitHit('don',t,vol); }
function katsuAt(t, vol) { kitHit('katsu',t,vol); }
/* 和風曲の伴奏専用：大太鼓（ドンより低く長く、打面のスナップがない柔らかい胴鳴り）と
   鈴（カツと無関係な高域の純音の重なり。拍子木や締太鼓のようなクリック系は使わない） */
function oodaikoAt(t, vol) { toneAt(104, t, 0.40, 'sine', vol, 38); }
function suzuAt(t, vol) {
  toneAt(4720, t, 0.20, 'sine', vol * 0.36);
  toneAt(6310, t, 0.15, 'sine', vol * 0.24);
  toneAt(8450, t, 0.10, 'sine', vol * 0.14);
  noiseAt(t, 0.12, 'highpass', 6800, 0.7, vol * 0.30, 0.02);
}
function playHit(type) {
  if (!AC) return;
  var t = AC.currentTime;
  /* v157: エディタ内（プレビュー再生中／テストプレイ中）だけ、打撃SEを
     エディタ専用バス（ゲイン＋リミッタ）経由にする。通常プレイ・対戦・
     練習・オートは従来どおり master 直行で、音量バランスは一切変わらない */
  if (edSeContext() && edSeBusReady()) {
    seDestNode = edSeIn;
    try { if (type === 'don') donAt(t, 0.8); else katsuAt(t, 0.65); }
    finally { seDestNode = null; }
  } else {
    if (type === 'don') donAt(t, 0.8); else katsuAt(t, 0.65);
  }
}

/* ---------------- v157: エディタ専用ドン・カツ音量 ----------------
   本人の要望「エディターではドンカッの音をもっと大きくできるように」への対応。
   従来、エディタのプレビュー／テストプレイの打撃SEは本編と完全に同じ経路
   （playHit → master(0.9) → destination、リミッタなし）で、エディタ側で
   音量を上げる手段がなかった。新設するエディタ専用バス
   （GainNode → DynamicsCompressor → master）へ、エディタ内でのみ
   playHit の出力先を差し替え、バスのゲインをスライダー（50〜200%、
   既定100%・端末に保存）で持ち上げる。本編の経路には手を入れない。
   リミッタは上げた分が destination でクリップしないための安全弁：
   既定100%ではドンのピーク（約0.8）が閾値（-1dB≒0.89）をほぼ超えず
   実質素通り＝今までと同じ聞こえ方。200%時はバス入力ピーク約1.7〜2.0を
   約0.95まで圧縮し、master(0.9) 経由で約0.86 < 1.0 に収まる計算 */
var seDestNode = null; /* toneAt/noiseAt の一時的な出力先（playHit の同期実行中だけ立てる） */
var edSeIn = null, edSeComp = null; /* エディタSEバス（AC 生成後に遅延生成） */
var ED_SE_VOL_KEY = 'taiko_ed_se_vol';
var edSeVol = 1;
try { var savedEdSeVol = parseFloat(localStorage.getItem(ED_SE_VOL_KEY)); if (savedEdSeVol >= 0.5 && savedEdSeVol <= 2) edSeVol = savedEdSeVol; } catch (e) {}
function edSeContext() {
  /* エディタのプレビュー再生中か、エディタのテストプレイ中だけ true。
     testPlayActive はエディタ由来のテストプレイ専用フラグ（本編の
     練習モード practiceMode とは別物） */
  if (typeof testPlayActive !== 'undefined' && testPlayActive) return true;
  if (typeof edPlay !== 'undefined' && edPlay && edPlay.playing) return true;
  return false;
}
function edSeBusReady() {
  if (!AC || !master) return false;
  if (!edSeIn) {
    try {
      edSeIn = AC.createGain();
      edSeIn.gain.value = edSeVol;
      edSeComp = AC.createDynamicsCompressor();
      edSeComp.threshold.value = -1;
      edSeComp.knee.value = 4;
      edSeComp.ratio.value = 12;
      edSeComp.attack.value = 0.002;
      edSeComp.release.value = 0.12;
      edSeIn.connect(edSeComp);
      prepareHitBus();edSeComp.connect(hitBus);
    } catch (e) { edSeIn = null; edSeComp = null; return false; }
  }
  return true;
}
function setEdSeVol(v, save) {
  v = Math.min(2, Math.max(0.5, +v || 1));
  edSeVol = v;
  if (edSeIn) edSeIn.gain.value = v;
  if (save) { try { localStorage.setItem(ED_SE_VOL_KEY, String(v)); } catch (e) {} }
  var sl = document.getElementById('edSeVol'), lb = document.getElementById('edSeVolVal');
  if (sl) sl.value = String(Math.round(v * 100));
  if (lb) lb.textContent = Math.round(v * 100) + '%';
  return v;
}
/* スライダーを離した時の試聴：エディタバス経由でドン→カツを鳴らす */
function edSePreview() {
  ensureAudio();
  if (!AC || !edSeBusReady()) return;
  var t = AC.currentTime;
  seDestNode = edSeIn;
  try { donAt(t, 0.8); katsuAt(t + 0.18, 0.65); }
  finally { seDestNode = null; }
}

/* ---------------- 歌声シンセ（フォルマント合成） ----------------
   本物の歌声ファイルは使わず、鋸波を母音のフォルマント（共鳴）へ通し、
   ビブラートと音節の立ち上がり/切りで「ラララ」と歌うリード音を作る。 */
var FORMANTS = {
  a: [730, 1090, 2440], i: [270, 2290, 3010], u: [300, 870, 2240], e: [530, 1840, 2480], o: [570, 840, 2410]
};
var VOWELS = ['a', 'i', 'u', 'e', 'o'];
var vocalHits = 0; /* 歌声パートがスケジュールされた回数（テスト検証用） */
function vocalAt(midi, t, dur, vowel) {
  if (!AC) return;
  var f0 = midiHz(midi);
  var fm = FORMANTS[vowel] || FORMANTS.a;
  var src = AC.createOscillator(); src.type = 'sawtooth';
  src.frequency.setValueAtTime(f0 * 0.994, t);
  src.frequency.exponentialRampToValueAtTime(f0, t + 0.05);
  /* ビブラート：発声から少し遅れて深くなる */
  var lfo = AC.createOscillator(); lfo.frequency.value = 5.6;
  var lfoG = AC.createGain();
  lfoG.gain.setValueAtTime(0, t);
  lfoG.gain.linearRampToValueAtTime(f0 * 0.011, t + Math.min(0.30, dur * 0.6));
  lfo.connect(lfoG); lfoG.connect(src.frequency);
  /* 音節のエンベロープ：立ち上がりは柔らかく、語尾は少し残して切る */
  var g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.42, t + 0.055);
  g.gain.setValueAtTime(0.42, t + Math.max(0.055, dur - 0.045));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(g);
  /* 母音のフォルマント（3つのバンドパスを並列に混ぜる） */
  var fg = [1.0, 0.55, 0.26];
  for (var i = 0; i < 3; i++) {
    var bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fm[i]; bp.Q.value = i === 0 ? 5.5 : 9;
    var bg = AC.createGain(); bg.gain.value = fg[i];
    g.connect(bp); bp.connect(bg); bg.connect(master);
  }
  src.start(t); src.stop(t + dur + 0.05);
  lfo.start(t); lfo.stop(t + dur + 0.05);
}
/* メロディをどの声で鳴らすか（曲データの vocal 指定で歌声シンセに振り分ける） */
function melodyVoice(song) { return song.vocal ? 'vocal' : song.wave; }

/* 曲の1ステップ分をスケジュールする */
function scheduleStep(song, data, step, t) {
  var ev = data.melEvents[step];
  if (ev) {
    var mDur = Math.min(ev.len * data.stepDur * 0.92, 1.6);
    if (melodyVoice(song) === 'vocal') { vocalHits++; vocalAt(ev.midi, t, mDur, VOWELS[(step >> 1) % VOWELS.length]); }
    else toneAt(midiHz(ev.midi), t, mDur, song.wave, song.theme === 'rock' ? 0.16 : 0.20);
  }
  var bar = Math.floor(step / 16), bs = step % 16;
  var root = data.bassByBar[bar];
  if (root) {
    if (song.theme === 'wafu') { if (bs === 0 || bs === 8) toneAt(midiHz(root), t, data.stepDur * 6, 'triangle', 0.30); }
    else if (song.theme === 'idol') { if (bs % 2 === 0) toneAt(midiHz(root), t, data.stepDur * 1.9, 'triangle', 0.20); }
    else if (song.theme === 'jazz') {
      if (bs % 4 === 0) toneAt(midiHz(root), t, data.stepDur * 3.6, 'triangle', 0.30);
      if (bs === 8) toneAt(midiHz(root + 7), t, data.stepDur * 3.2, 'triangle', 0.23);
      if (bs === 12) toneAt(midiHz(root + 4), t, data.stepDur * 3.0, 'triangle', 0.21);
    }
    else if (bs % 4 === 0) toneAt(midiHz(root), t, data.stepDur * 3.4, song.theme === 'rock' ? 'triangle' : 'square', song.theme === 'rock' ? 0.26 : 0.13);
  }
  var fill = (bs >= 12) && ((bar + 1) % 4 === 0);
  if (song.theme === 'wafu') {
    if (bs === 0 || bs === 8) oodaikoAt(t, 0.42);
    if (bs === 4 || bs === 12) suzuAt(t, 0.30);
    if (bs % 4 === 2) hatAt(t, 0.05, false);
  } else if (song.theme === 'chip') {
    if (bs % 4 === 0) kickAt(t, 0.5);
    if (bs === 4 || bs === 12) snareAt(t, 0.32);
    if (bs % 2 === 0) hatAt(t, 0.10, false);
    if (fill && bs >= 12) snareAt(t, 0.22);
  } else if (song.theme === 'idol') { /* 四つ打ち＋クラップでアイドルポップらしく */
    if (bs % 4 === 0) kickAt(t, 0.55);
    if (bs === 4 || bs === 12) snareAt(t, 0.40);
    if (bs % 2 === 0) hatAt(t, 0.09, bs === 14);
    if (bs === 0 && bar % 4 === 0) noiseAt(t, 0.4, 'bandpass', 5600, 0.5, 0.12);
    if (fill && bs >= 12) snareAt(t, 0.24);
  } else if (song.theme === 'jazz') { /* ライドとブラシでスウィング感 */
    if (bs % 2 === 0) hatAt(t, bs % 4 === 0 ? 0.13 : 0.07, false);
    if (bs === 4 || bs === 12) snareAt(t, 0.15);
    if (bs === 0) kickAt(t, 0.22);
    if (bs === 14) hatAt(t, 0.10, true);
  } else { /* rock */
    if (bs === 0 || bs === 8 || bs === 10) kickAt(t, 0.62);
    if (bs === 4 || bs === 12) snareAt(t, 0.42);
    if (bs % 2 === 0) hatAt(t, 0.13, bs === 14);
    if (bs === 0 && bar % 4 === 0) noiseAt(t, 0.35, 'bandpass', 5200, 0.5, 0.10);
    if (fill && bs >= 12) snareAt(t, 0.26);
  }
}

/* ---------------- 実音源（フリーBGM／Suno曲）の読み込みと再生 ----------------
   音声は AAC の base64 を分割した audio/parts/<id>.pNN.js（NN は 00 からの連番、
   各ファイルが window.PW_AUDIO_PARTS['<id>'][NN] に断片を設定する）として格納され、
   選曲時に初めて全分割を並列で遅延読み込みし、連番順に結合して復元する。
   base64 → Blob(audio/mp4) → ObjectURL → HTMLAudioElement で再生し、
   演奏の時計は audio.currentTime を使う。
   v155 で全曲が実音源曲になり、この経路が唯一の再生経路になった。 */
var realAudio = {}; /* id -> {state:'loading'|'ready'|'error', url, el} */
var realPlayTimer = null;  /* カウントダウン後に再生を始めるタイマー */
var realStartPerf = 0;     /* 再生開始予定の performance.now()（カウントダウン中の時計用） */
var realStarted = false;   /* 実音源の再生が始まったか */
var realFrozen = false;    /* 画面を離れて自動一時停止中か（時計を凍結する） */
var pendingStart = false;  /* 読み込み完了後に自動で演奏開始するか */
var toastTimer = null;
function toast(msg) {
  var el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
}
function realState(song) { var r = realAudio[song.id]; return r ? r.state : 'none'; }
/* 分割ファイルが全て揃っていれば、連番順に結合した base64 を返す（揃わなければ null） */
function realJoinedBase64(song) {
  var arr = window.PW_AUDIO_PARTS && window.PW_AUDIO_PARTS[song.id];
  if (!arr || typeof song.parts !== 'number' || song.parts < 1) return null;
  for (var i = 0; i < song.parts; i++) if (typeof arr[i] !== 'string') return null;
  return arr.join('');
}
/* ================================================================
   v132: 実音源のメモリ解放（2026-11-23 実機で iOS Safari の WebContent
   クラッシュ「問題が繰り返し起きました」が演奏中に発生した件への対応）
   ----------------------------------------------------------------
   監査で見つかった保持漏れ:
   (1) Blob URL は生成するだけで revokeObjectURL が一度も呼ばれず、
       演奏／プレビューした全曲分の Blob（m4a 実データ）と Audio 要素が
       realAudio に残り続けていた。
   (2) 音源パートの base64 文字列（全178パート・合計約6,900万字）が
       window.PW_AUDIO_PARTS に読み込まれたまま解放されず、曲を
       切り替えるたびに増え続けていた。
   方針: 実音源の保持は常時1曲だけ（再生中／プレビュー中／読込中の曲）。
   他の曲は要素・Blob をその都度破棄し、パート文字列も「直近1曲分」
   だけ残して他は落とす。必要になったら SW キャッシュから読み直す。
   ================================================================ */
function dropSongParts(songId) {
  if (window.PW_AUDIO_PARTS) { try { delete window.PW_AUDIO_PARTS[songId]; } catch (e) { window.PW_AUDIO_PARTS[songId] = undefined; } }
}
function dropOtherSongParts(keepId) {
  if (!window.PW_AUDIO_PARTS) return;
  Object.keys(window.PW_AUDIO_PARTS).forEach(function (id) { if (id !== keepId) dropSongParts(id); });
}
function releaseRealAudio(songId, dropParts) {
  var r = realAudio[songId];
  if (!r) return;
  delete realAudio[songId];
  if (r.el) {
    if (songGateEl === r.el) ungateRealEl(); /* ゲートの見張り対象なら先に畳む */
    try { r.el.pause(); } catch (e) {}
    try { r.el.removeAttribute('src'); } catch (e) {}
    try { r.el.src = ''; r.el.load(); } catch (e) {} /* デコード済みメディアデータを解放させる */
  }
  if (r.url) { try { URL.revokeObjectURL(r.url); } catch (e) {} r.url = null; }
  if (dropParts !== false) dropSongParts(songId);
}
function releaseOtherRealAudio(keepId) {
  Object.keys(realAudio).forEach(function (id) { if (id !== keepId) releaseRealAudio(id); });
}
var lastRealSongId = null; /* 直近に読み込んだ実音源曲（保持キャッシュの対象） */
function releaseAllRealAudio() {
  /* 保持は常時最大1曲：直近の曲だけは要素・Blob・パート文字列を
     キャッシュとして残し（同じ曲の再演奏・プレビューを即座にする）、
     それ以外を解放する。上限は ensureRealAudio が曲切替時に担保する */
  Object.keys(realAudio).forEach(function (id) { if (id !== lastRealSongId) releaseRealAudio(id, false); });
}
function ensureRealAudio(song) {
  if (!song || !song.real) return true;
  lastRealSongId = song.id;
  var r = realAudio[song.id];
  if (r && r.state === 'ready') return true;
  if (r && r.state === 'loading') return false;
  /* v132: 新しい曲の読込を始める前に、他の曲のメディアとパート文字列を解放する */
  releaseOtherRealAudio(song.id);
  dropOtherSongParts(song.id);
  r = realAudio[song.id] = { state: 'loading', url: null, el: null };
  var done = function (ok, b64) {
    if (realAudio[song.id] !== r) return; /* v132: 読込中に解放されたエントリの完了通知は捨てる */
    if (ok) buildRealEl(song, r, b64);
    else {
      r.state = 'error';
      pendingStart = false;
      toast('音源を読み込めませんでした。通信環境を確認して、もう一度「演奏スタート」を押してください'); showDlNotice();
      renderSongList();
    }
  };
  var joined = realJoinedBase64(song);
  if (joined !== null) { done(true, joined); return realState(song) === 'ready'; }
  var total = (typeof song.parts === 'number' && song.parts > 0) ? song.parts : 0;
  if (!total) { done(false); return false; }
  var remain = total, failed = false, finished = false;
  var onPart = function (ok) {
    if (finished) return;
    if (!ok) failed = true;
    if (--remain > 0) return;
    finished = true;
    var b64 = failed ? null : realJoinedBase64(song);
    done(b64 !== null, b64);
  };
  try {
    for (var i = 0; i < total; i++) {
      (function (idx) {
        loadPartData(song, idx).then(function () { onPart(true); }, function () { onPart(false); });
      })(i);
    }
  } catch (e) { done(false); }
  return false;
}
function buildRealEl(song, r, b64) {
  try {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mp4' }));
    /* v132: 生成が終わる前にこの曲のエントリが解放されていたら、作った
       Blob URL は即座に破棄して登録しない（解放漏れの再発防止） */
    if (realAudio[song.id] !== r) { try { URL.revokeObjectURL(url); } catch (e) {} return; }
    var el = document.createElement('audio');
    el.src = url;
    el.preload = 'auto';
    el.muted = muted;
    r.url = url; r.el = el;
    /* v132: パートの base64 文字列は「この曲の分だけ」保持する（同じ曲の
       再演奏・リスタートを即座にするため）。他の曲の分は ensureRealAudio
       が曲切替時に落とすので、保持量は常時1曲分に bounded される */
    /* メタデータ（長さ）が確定して初めて ready とする */
    var markReady = function () {
      if (r.state === 'ready') return;
      if (realAudio[song.id] !== r) return; /* 解放済みエントリの遅延コールバックは無視 */
      r.state = 'ready';
      renderSongList();
      if (pendingStart) { pendingStart = false; startSong(); }
    };
    el.addEventListener('loadedmetadata', markReady);
    el.addEventListener('ended', function () { if (playing && curSong && curSong.id === song.id) finishSong(); });
    el.addEventListener('error', function () {
      // 連続で曲を送ったとき、解放した旧曲の load() が出す通知を無視する。
      if (realAudio[song.id] !== r) return;
      if (r.state !== 'ready') {
        r.state = 'error';
        pendingStart = false;
        toast('音源を読み込めませんでした。通信環境を確認して、もう一度「演奏スタート」を押してください'); showDlNotice();
        renderSongList();
      } else if (playing && curSong && curSong.id === song.id) { toast('音源を再生できませんでした'); stopSong(true); }
    });
    /* v136: 診断ログ用に音源要素の異常系イベントを記録する（ゲーム動作には
       一切関与しない）。実機で「音が止まった／プロセスが無言で死んだ」時に、
       直前に要素が stalled／waiting／suspend を出していたかを追うため。
       suspend は通常の読み込み完了でも出るため、種別ごとに3秒で間引く */
    var diagAudioEv = function (kind) {
      return function () {
        var d = { k: kind, id: song.id, rs: el.readyState, ns: el.networkState };
        if (kind === 'error') d.ec = el.error ? el.error.code : 0;
        diagLogThrottled('aev:' + kind + ':' + song.id, 3000, 'audio-ev', d);
      };
    };
    el.addEventListener('stalled', diagAudioEv('stalled'));
    el.addEventListener('waiting', diagAudioEv('waiting'));
    el.addEventListener('suspend', diagAudioEv('suspend'));
    el.addEventListener('error', diagAudioEv('error'));
    if (el.readyState >= 1) markReady();
  } catch (e) {
    r.state = 'error';
    pendingStart = false;
    toast('音源を読み込めませんでした。通信環境を確認して、もう一度「演奏スタート」を押してください'); showDlNotice();
    renderSongList();
  }
}
/* ---------------- 楽曲データの更新チェック＆一括ダウンロード ----------------
   起動時にデータ版数（AUDIO_REV）と端末の保存済み版数を比べ、新しい音源データが
   ある時だけ Wi-Fi 推奨ポップアップを出す。「わかった」で全曲のパートファイルを
   先読みして Service Worker のランタイムキャッシュに載せ、完了したらそのまま遊べる。
   「やめる」はポータルへは戻らず、ポップアップを閉じてそのまま遊べる（QA報告
   2026-11-22 で「やめる」を押すとポータルへ戻ってしまうと指摘があり変更。
   旧仕様は test_audio_dl_browser.js 側に期待値として残っていたため、そちらも
   新仕様に合わせてある）。ダウンロード中に閉じた場合は裏で継続し、完了しても
   ポップアップは再表示しない。未完了のまま閉じた場合は次回起動時に再案内する。
   更新が不要な場合は何も出さない。
   ★ 新しい曲（実音源）を追加したら AUDIO_REV を必ず上げること。 */
var AUDIO_REV = 8;
var AUDIO_DL_KEY = 'taiko_audio_dl_rev';
function audioDlSongs() { return SONGS.filter(function (s) { return s.real && s.parts; }); }
function audioDlTotalParts() { return audioDlSongs().reduce(function (a, s) { return a + (s.parts | 0); }, 0); }
function audioDlSizeText() { return '約' + Math.round(audioDlTotalParts() * 292500 / 1048576) + 'MB'; }
function audioDlRev() { try { return parseInt(localStorage.getItem(AUDIO_DL_KEY), 10) || 0; } catch (e) { return 0; } }
function audioDlMarkDone() { try { localStorage.setItem(AUDIO_DL_KEY, String(AUDIO_REV)); } catch (e) {} }
function songPartsPresent(song) {
  var parts = window.PW_AUDIO_PARTS && window.PW_AUDIO_PARTS[song.id];
  if (!parts) return false;
  for (var i = 0; i < song.parts; i++) if (typeof parts[i] !== 'string' || !parts[i]) return false;
  return true;
}
/* パートファイル（audio/parts/<id>.pNN.js）の読み込み。
   v134: script タグ方式をやめ、fetch でテキストとして取得して base64 本体
   だけを抽出する方式に変更した。script 方式では読み込んだ文字列が
   Script（コンパイル済みコード）側に固定され、PW_AUDIO_PARTS への参照を
   落としても GC で回収されなかった（Chrome で実測：1曲・約370万字の読込で
   約7MBが残留し続け、全18曲分では約90MBが残留した）。つまり v132 で
   「パート文字列を落とす」対策を入れても、エンジン側の保持で実メモリは
   減っていなかった。演奏した曲の数だけヒープが増え続ける構造で、実機の
   メモリ逼迫（キャンバス劣化・WebContent クラッシュ）の主因とみられる。
   fetch 方式の文字列は通常のヒープ対象で、参照を落とせば回収される
   （同じ実測で残留ゼロを確認）。SW のキャッシュ経路は script 読込と同一
   （同じ URL への GET で、SW の応答分岐も同じ）。fetch が使えない／
   抽出できない場合は従来の script 方式にフォールバックする。 */
function partFileUrl(song, idx) { return 'audio/parts/' + song.id + '.p' + ('0' + idx).slice(-2) + '.js'; }
function extractPartPayload(text) {
  var m = typeof text === 'string' ? text.match(/\]='([A-Za-z0-9+/=]+)';?\s*$/) : null;
  return m ? m[1] : null;
}
function loadPartViaScript(song, idx) {
  return new Promise(function (resolve, reject) {
    var sc = document.createElement('script');
    sc.src = partFileUrl(song, idx);
    sc.onload = function () { try { sc.remove(); } catch (e) {} resolve(); };
    sc.onerror = function () { try { sc.remove(); } catch (e) {} reject(new Error('load failed: ' + sc.src)); };
    (document.head || document.body).appendChild(sc);
  });
}
function loadPartData(song, idx) {
  window.PW_AUDIO_PARTS = window.PW_AUDIO_PARTS || {};
  if (!window.PW_AUDIO_PARTS[song.id]) window.PW_AUDIO_PARTS[song.id] = [];
  // 選曲を切り替えるとキャッシュの参照先が変わる。開始時の配列にだけ書く。
  var parts = window.PW_AUDIO_PARTS[song.id];
  if (typeof parts[idx] === 'string' && parts[idx]) return Promise.resolve();
  var viaFetch = (typeof fetch === 'function')
    ? fetch(partFileUrl(song, idx)).then(function (res) {
        if (!res || !res.ok) throw new Error('part fetch failed');
        return res.text();
      }).then(function (text) {
        var payload = extractPartPayload(text);
        if (payload === null) throw new Error('part format');
        parts[idx] = payload;
      })
    : Promise.reject(new Error('no fetch'));
  return viaFetch.catch(function () { return loadPartViaScript(song, idx); });
}
function loadPartScriptDl(song, idx) {
  return loadPartData(song, idx);
}
function loadSongPartsDl(song) {
  if (songPartsPresent(song)) return Promise.resolve();
  window.PW_AUDIO_PARTS = window.PW_AUDIO_PARTS || {};
  if (!window.PW_AUDIO_PARTS[song.id]) window.PW_AUDIO_PARTS[song.id] = [];
  var jobs = [];
  for (var i = 0; i < song.parts; i++) {
    if (typeof window.PW_AUDIO_PARTS[song.id][i] === 'string' && window.PW_AUDIO_PARTS[song.id][i]) continue;
    jobs.push(loadPartScriptDl(song, i));
  }
  return Promise.all(jobs).then(function () {
    if (!songPartsPresent(song)) throw new Error('parts incomplete: ' + song.id);
  });
}
var dlRunning = false;
var dlDismissed = false; /* 「やめる」で閉じた後は、完了/失敗してもポップアップ側を触らない */
/* fix6: 「やめる」後に開始できず理由が分からない状態をなくす案内バー。
   開始導線（演奏スタート＝その曲だけ読み込み）と再ダウンロード導線を常時見せる */
function showDlNotice() { var n = $('dlNotice'); if (n) n.classList.remove('hidden'); }
function hideDlNotice() { var n = $('dlNotice'); if (n) n.classList.add('hidden'); }
function startAudioDownload() {
  if (dlRunning) return;
  dlRunning = true;
  var songs = audioDlSongs();
  var totalParts = audioDlTotalParts();
  var doneParts = 0, doneSongs = 0;
  var bar = $('dlBar'), txt = $('dlProg'), okBtn = $('dlOkBtn'), cancelBtn = $('dlCancelBtn'), msg = $('dlMsg');
  if (okBtn) okBtn.classList.add('hidden');
  if (cancelBtn) cancelBtn.classList.remove('hidden');
  if (msg) msg.textContent = 'ダウンロード中です。そのままお待ちください…';
  function upd() {
    if (bar) bar.style.width = (totalParts ? Math.round(doneParts / totalParts * 100) : 100) + '%';
    if (txt) txt.textContent = doneSongs + '/' + songs.length + ' 曲 ・ ' + doneParts + '/' + totalParts + ' ファイル';
  }
  upd();
  var chain = Promise.resolve();
  /* 各曲のパート文字列は、その曲の読込が終わった時点で即 dropSongParts する。
     文字列の役割は SW キャッシュを温めることだけで、保持し続ける意味はない。
     全曲分を抱えると約4,800万字（JSヒープ換算で約90MB）のピークになり、
     実機（iPhone Safari）のメモリ逼迫→キャンバス劣化／WebContent クラッシュの
     一因になるため、ピークを1曲分（約500万字）に抑える（2026-11-23 計測で確認） */
  songs.forEach(function (song) {
    chain = chain.then(function () {
      window.PW_AUDIO_PARTS = window.PW_AUDIO_PARTS || {};
      var arr = window.PW_AUDIO_PARTS[song.id] || [];
      var before = 0;
      for (var i = 0; i < song.parts; i++) if (typeof arr[i] === 'string' && arr[i]) before++;
      if (before >= song.parts) { doneParts += song.parts; doneSongs++; upd(); dropSongParts(song.id); return null; }
      return loadSongPartsDl(song).then(function () { doneParts += (song.parts - before); doneSongs++; upd(); dropSongParts(song.id); });
    });
  });
  chain.then(function () {
    dlRunning = false;
    audioDlMarkDone();
    /* v132: 一括DLで全曲分（約6,900万字）の base64 文字列をメモリに
       抱えたままにしない。実体は SW キャッシュ（ディスク）にあるので、
       完了時点で文字列キャッシュは全て落とす（演奏時に読み直す） */
    window.PW_AUDIO_PARTS = {};
    var m = $('dlModal'); if (m) m.classList.add('hidden');
    hideDlNotice();
    if (!dlDismissed) toast('🎵 楽曲データのダウンロードが完了しました');
  }).catch(function () {
    dlRunning = false;
    if (dlDismissed) { showDlNotice(); return; } /* 閉じた後の失敗は案内バーで知らせる */
    if (msg) msg.innerHTML = '⚠ ダウンロードに失敗しました。通信環境のよい場所でリトライしてください。';
    if (okBtn) { okBtn.textContent = 'リトライ'; okBtn.classList.remove('hidden'); }
    if (cancelBtn) cancelBtn.classList.remove('hidden');
  });
}
function initAudioDl() {
  if (window.PW_MATCH && !window.PW_MATCH.npc) return; /* v247: 対戦/観戦中は更新ダイアログで画面を塞がない(次回ソロで出す) */
  if (audioDlRev() >= AUDIO_REV) return; /* 更新なし：何も出さず通常起動 */
  var m = $('dlModal'); if (!m) return;
  var sz = $('dlSize'); if (sz) sz.textContent = audioDlSizeText();
  var okBtn = $('dlOkBtn'), cancelBtn = $('dlCancelBtn');
  if (okBtn) okBtn.addEventListener('click', startAudioDownload);
  if (cancelBtn) cancelBtn.addEventListener('click', function () {
    /* 「やめる」: ポータルへ戻らず、この画面に留まる。ダウンロード中なら
       裏で継続させ、完了/失敗のどちらでもポップアップは再表示しない。
       代わりに案内バーを出し、開始方法と再ダウンロード導線を見せる */
    dlDismissed = true;
    m.classList.add('hidden');
    if (!dlRunning) showDlNotice();

  });
  var noticeBtn = $('dlNoticeBtn');
  if (noticeBtn) noticeBtn.addEventListener('click', function () {
    dlDismissed = false;
    hideDlNotice();
    var ok2 = $('dlOkBtn'); if (ok2) { ok2.textContent = 'わかった'; ok2.classList.remove('hidden'); }
    var cb2 = $('dlCancelBtn'); if (cb2) cb2.classList.remove('hidden');
    m.classList.remove('hidden');
  });
  m.classList.remove('hidden');
}
/* iOS Safari はタップの瞬間に play() しておかないと後の再生が拒否されるため、
   開始タップの中で一度 play→pause して再生許可を得ておく。
   【2026-11-23 再発対応・多層化】v111 は「プライム中 volume=0」、v129 は
   「プライム中 muted=true＋Promise settle で pause＆消音復帰」にしたが、
   本人の iPhone では実音源曲（特に冒頭から音量の大きい Suno 曲）で今も
   カウントダウン中に曲が聞こえた。v129 の設計の弱点は2つ：
   (a) 消音が muted プロパティ1本頼みで、効きが端末側の解釈に左右される。
   (b) pause が play() の Promise 解決待ちで、解決が遅れた分だけ要素が
       「再生中」のまま残る。さらに settle は待機の途中で消音を先に戻して
       いたため、その後の待機時間は「止まっているから無音」だけが頼りだった。
   そこで今回は「待機中、曲要素は可聴状態になり得ない」ことを多層で保証する：
   1. 待機ゲート：startSong が実音源を開始する瞬間から fireRealStart が
      開けるまでの間、曲要素を silenceRealEl で無音に固定する。消音は
      muted プロパティ＋defaultMuted＋muted 属性＋volume=0 の4点同時で、
      どれか1つの解釈が端末で外れても他が効く。
   2. 待機中は要素を再生状態に置かない：プライムは play() の直後に同じ
      同期処理の中で pause() する（Promise の解決を待たない）。再生許可の
      取得（iOS の unlock）とデコーダの温め（開始位置へのシークは一時
      停止したまま行う）だけが目的で、待機区間に「再生中」の時間を作らない。
   3. 見張りタイマー：待機中は 100ms ごとにゲート対象を再消音し、万一
      何らかの経路で再生状態になっていたら即 pause し直す。
   4. ゲートを開けるのは fireRealStart だけ（停止時は stopRealAudio が
      ゲートを畳んで通常状態へ戻す）。全体ミュート切替（setMuted）も
      ゲート対象には消音を再適用し、待機中の解除を許さない。
   開始ボイスと打撃 SE は WebAudio（master）側の音なので、このゲートの
   影響を受けず待機中も鳴ってよい（止めるのは曲だけ）。 */
var songGateEl = null;      /* 待機ゲートで無音に固定している曲要素 */
var songGateTimer = null;   /* 待機中の見張りタイマー */
var songGateGen = 0;        /* ゲートの世代（古い見張りの無効化用） */
function silenceRealEl(el) {
  if (!el) return;
  try {
    el.volume = 0;
    el.muted = true;
    el.defaultMuted = true;
    if (el.setAttribute) el.setAttribute('muted', '');
  } catch (e) {}
}
function unsilenceRealEl(el) {
  if (!el) return;
  try {
    if (el.removeAttribute) el.removeAttribute('muted');
    el.defaultMuted = false;
    el.muted = muted;
    el.volume = 1;
  } catch (e) {}
}
function gateRealEl(el) {
  ungateRealEl(); /* 前のゲート（見張り）があれば畳んでから張り直す */
  if (!el) return;
  songGateEl = el;
  var g = ++songGateGen;
  silenceRealEl(el);
  var iv = setInterval(function () {
    if (g !== songGateGen || songGateEl !== el) { clearInterval(iv); if (songGateTimer === iv) songGateTimer = null; return; }
    silenceRealEl(el); /* 消音を毎回かけ直す（外部から戻されていても再固定） */
    if (!realStarted && !el.paused) { try { el.pause(); } catch (e) {} } /* 待機中に再生状態なら即止める */
  }, 100);
  songGateTimer = iv;
}
function ungateRealEl() {
  if (songGateTimer) { clearInterval(songGateTimer); songGateTimer = null; }
  songGateEl = null;
  songGateGen++;
}
/* 再生許可（unlock）と温めのためのプライム。無音固定した要素を play() し、
   Promise の解決を待たず同じ同期処理で即 pause() するので、待機区間に
   「再生中」の時間そのものを作らない。消音の解除は一切しない（ゲート側の
   仕事）。旧実装の settle（待機途中で消音を戻す処理）は廃止した */
function primeRealEl(el) {
  if (!el) return;
  silenceRealEl(el);
  try {
    var p = el.play();
    if (p && p.catch) p.catch(function () {});
  } catch (e) {}
  try { el.pause(); } catch (e) {}
}
function stopRealAudio() {
  if (realPlayTimer) { clearTimeout(realPlayTimer); realPlayTimer = null; }
  pendingStart = false;
  realStarted = false;
  realFrozen = false;
  var els = [];
  if (songGateEl) els.push(songGateEl);
  ungateRealEl(); /* 待機ゲートを畳む（見張り停止＋世代無効化） */
  if (curSong && curSong.real) {
    var r = realAudio[curSong.id];
    if (r && r.el && els.indexOf(r.el) < 0) els.push(r.el);
  }
  els.forEach(function (el) {
    try { el.pause(); } catch (e) {}
    unsilenceRealEl(el); /* ゲートの消音を残さない（通常状態へ戻す） */
  });
}
/* ---------------- 演奏開始ボイス（本人の声「始まるぞ」） ----------------
   演奏開始の合図として、カウントダウン待機の開始時点で一度鳴らす。
   音源は本人がアップロードした短い AAC（2.4秒）を base64 化した
   audio/voice_start.js（window.PW_VOICE_START）を遅延ロードし、WebAudio の
   master 経由（＝打撃 SE と同じ音量経路で、ミュートもそのまま効く）で再生
   する。曲音源ではないので AUDIO_REV の対象にはしない（更新チェックと
   一括ダウンロードは曲パートだけを見るため、悪影響はない）。 */
var startVoiceAb = null;      /* デコード前の ArrayBuffer */
var startVoiceBuf = null;     /* デコード済み AudioBuffer */
var startVoiceState = 'none'; /* none|loading|ready|error */
var startVoiceSrc = null;     /* 再生中の BufferSource（停止用） */
var startVoicePlays = 0;      /* 実際に鳴らした回数（検証用） */
var startVoiceWanted = 0;     /* 鳴らしたい開始回のトークン（ロード完了後の遅延再生の照合用） */
var startVoiceWaiters = [];
function flushStartVoiceWaiters(ok) {
  var ws = startVoiceWaiters; startVoiceWaiters = [];
  ws.forEach(function (f) { try { f(ok); } catch (e) {} });
}
function buildStartVoiceAb() {
  try {
    var bin = atob(window.PW_VOICE_START);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    startVoiceAb = bytes.buffer;
  } catch (e) { startVoiceState = 'error'; }
}
var startVoiceDecoding = false;
function decodeStartVoice() {
  if (startVoiceBuf || startVoiceDecoding) return;
  if (!startVoiceAb || !AC) return; /* AC ができたら ensureAudio 側から再試行される */
  startVoiceDecoding = true;
  try {
    var p = AC.decodeAudioData(startVoiceAb.slice(0));
    if (p && p.then) p.then(function (buf) {
      startVoiceDecoding = false;
      startVoiceBuf = buf; startVoiceState = 'ready';
      flushStartVoiceWaiters(true);
    }, function () { startVoiceDecoding = false; startVoiceState = 'error'; flushStartVoiceWaiters(false); });
    else startVoiceDecoding = false;
  } catch (e) { startVoiceDecoding = false; startVoiceState = 'error'; flushStartVoiceWaiters(false); }
}
function ensureStartVoice(done) {
  if (startVoiceBuf) { if (done) done(true); return; }
  if (startVoiceState === 'error') { if (done) done(false); return; }
  if (done) startVoiceWaiters.push(done);
  if (startVoiceAb) { decodeStartVoice(); return; }
  if (window.PW_VOICE_START) { buildStartVoiceAb(); decodeStartVoice(); return; }
  if (startVoiceState === 'loading' || startVoiceState === 'error') return;
  startVoiceState = 'loading';
  try {
    var sc = document.createElement('script');
    sc.src = 'audio/voice_start.js';
    sc.onload = function () {
      if (window.PW_VOICE_START) { buildStartVoiceAb(); decodeStartVoice(); }
      else { startVoiceState = 'error'; flushStartVoiceWaiters(false); }
    };
    sc.onerror = function () { startVoiceState = 'error'; flushStartVoiceWaiters(false); };
    (document.head || document.body).appendChild(sc);
  } catch (e) { startVoiceState = 'error'; flushStartVoiceWaiters(false); }
}
function playStartVoice() {
  var token = ++startVoiceWanted;
  var fire = function (immediate) {
    if (token !== startVoiceWanted || !playing) return; /* 別の開始に移った／既に止めた */
    if (!immediate && !(songTime < countdownEndPos())) return; /* 遅れて届いた分は待機中だけ鳴らす */
    if (!startVoiceBuf || !AC || !master) return;
    try {
      stopStartVoice();
      var src = AC.createBufferSource();
      src.buffer = startVoiceBuf;
      src.connect(master);
      src.start();
      startVoiceSrc = src;
      startVoicePlays++;
    } catch (e) {}
  };
  if (startVoiceBuf) fire(true);
  else ensureStartVoice(function (ok) { if (ok) fire(false); });
}
function stopStartVoice() {
  startVoiceWanted++; /* 保留中の遅延再生を無効化する */
  if (startVoiceSrc) { try { startVoiceSrc.stop(); } catch (e) {} startVoiceSrc = null; }
}
/* ---------------- コンボ節目ボイス（本人の声） ----------------
   50/100/200/300/400/500/600/700/800/900/1000 コンボ到達時とフルコンボ
   達成時に、本人の短い掛け声を曲に重ねて鳴らす（曲の再生には一切
   干渉しない）。音源は audio/voice_combo.js（window.PW_VOICE_COMBO =
   {c50,c100,c200,c300,c500,c1000,fc}）と audio/voice_combo2.js
   （window.PW_VOICE_COMBO2 = {c400,c600,c700,c800,c900}）の base64 AAC
   を遅延ロードし、開始ボイスと同じく WebAudio の master 経由（＝SE と
   同じ音量経路）で再生する。2ファイルに分けたのは push のファイル
   サイズ上限対策。曲音源ではないので AUDIO_REV の対象外。
   v154: 400/600/700/800/900 の節目を追加し、1000 の音源を新しい
   録音（1000.m4a）に差し替えた。
   節目ボイスは applyJudge でコンボが節目ちょうどに到達した瞬間に1回
   だけ鳴る（コンボは1ずつ増えるので二重発火しない）。ミスでコンボが
   途切れた後に同じ節目へ再到達したら、その時も鳴る。 */
var COMBO_VOICE_AT = { 50: 'c50', 100: 'c100', 200: 'c200', 300: 'c300', 400: 'c400', 500: 'c500', 600: 'c600', 700: 'c700', 800: 'c800', 900: 'c900', 1000: 'c1000' };
var comboVoiceAb = {};     /* key -> ArrayBuffer（デコード前） */
var comboVoiceBuf = {};    /* key -> AudioBuffer（デコード済み） */
var comboVoiceState = 'none'; /* none|loading|ready|error */
var comboVoiceSrc = null;  /* 再生中の節目ボイス（次の節目で止める） */
var comboVoicePlays = {};  /* key -> 鳴らした回数（検証用） */
var comboVoiceWaiters = [];
function flushComboVoiceWaiters(ok) {
  var ws = comboVoiceWaiters; comboVoiceWaiters = [];
  ws.forEach(function (f) { try { f(ok); } catch (e) {} });
}
function comboVoiceAllReady() {
  return ['c50', 'c100', 'c200', 'c300', 'c400', 'c500', 'c600', 'c700', 'c800', 'c900', 'c1000', 'fc'].every(function (k) { return !!comboVoiceBuf[k]; });
}
function buildComboVoiceAb() {
  try {
    var pack = {};
    [window.PW_VOICE_COMBO, window.PW_VOICE_COMBO2].forEach(function (p) {
      if (!p) return;
      Object.keys(p).forEach(function (k) { pack[k] = p[k]; });
    });
    Object.keys(pack).forEach(function (k) {
      var bin = atob(pack[k]);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      comboVoiceAb[k] = bytes.buffer;
    });
  } catch (e) { comboVoiceState = 'error'; }
}
var comboVoiceDecoding = false;
function decodeComboVoices() {
  if (comboVoiceDecoding || !AC) return;
  var keys = Object.keys(comboVoiceAb).filter(function (k) { return !comboVoiceBuf[k]; });
  if (!keys.length) {
    if (Object.keys(comboVoiceAb).length) { comboVoiceState = 'ready'; flushComboVoiceWaiters(true); }
    return;
  }
  comboVoiceDecoding = true;
  var remain = keys.length, failed = false;
  var step = function () {
    if (--remain > 0) return;
    comboVoiceDecoding = false;
    if (!failed && comboVoiceAllReady()) { comboVoiceState = 'ready'; flushComboVoiceWaiters(true); }
    else if (failed) { comboVoiceState = 'error'; flushComboVoiceWaiters(false); }
  };
  keys.forEach(function (k) {
    try {
      var p = AC.decodeAudioData(comboVoiceAb[k].slice(0));
      if (p && p.then) p.then(function (buf) { comboVoiceBuf[k] = buf; step(); }, function () { failed = true; step(); });
      else step();
    } catch (e) { failed = true; step(); }
  });
}
/* 節目ボイスのパック定義（v154: ファイルサイズ上限のため2ファイルに分割。
   両方そろって初めてデコードに進む） */
var COMBO_VOICE_PACKS = [
  { src: 'audio/voice_combo.js', global: 'PW_VOICE_COMBO', loading: false },
  { src: 'audio/voice_combo2.js', global: 'PW_VOICE_COMBO2', loading: false }
];
function comboVoicePacksReady() {
  return COMBO_VOICE_PACKS.every(function (p) { return !!window[p.global]; });
}
function loadComboVoicePack(p) {
  if (window[p.global] || p.loading) return;
  p.loading = true;
  try {
    var sc = document.createElement('script');
    sc.src = p.src;
    sc.onload = function () {
      p.loading = false;
      if (comboVoicePacksReady()) { buildComboVoiceAb(); decodeComboVoices(); }
    };
    sc.onerror = function () { p.loading = false; comboVoiceState = 'error'; flushComboVoiceWaiters(false); };
    (document.head || document.body).appendChild(sc);
  } catch (e) { p.loading = false; comboVoiceState = 'error'; flushComboVoiceWaiters(false); }
}
function ensureComboVoices(done) {
  if (comboVoiceAllReady()) { if (done) done(true); return; }
  if (comboVoiceState === 'error') { if (done) done(false); return; }
  if (done) comboVoiceWaiters.push(done);
  if (Object.keys(comboVoiceAb).length) { decodeComboVoices(); return; }
  if (comboVoicePacksReady()) { buildComboVoiceAb(); decodeComboVoices(); return; }
  comboVoiceState = 'loading';
  COMBO_VOICE_PACKS.forEach(loadComboVoicePack);
}
/* 節目ボイスを1回鳴らす。needPlaying=true（コンボ節目）は演奏中だけ鳴らし、
   false（フルコンボ）は結果表示のタイミングで鳴らす */
function playComboVoice(key, needPlaying) {
  var fire = function () {
    if (needPlaying && !playing) return;
    var buf = comboVoiceBuf[key];
    if (!buf || !AC || !master) return;
    try {
      if (comboVoiceSrc) { try { comboVoiceSrc.stop(); } catch (e) {} comboVoiceSrc = null; }
      var src = AC.createBufferSource();
      src.buffer = buf;
      src.connect(master);
      src.start();
      comboVoiceSrc = src;
      comboVoicePlays[key] = (comboVoicePlays[key] || 0) + 1;
    } catch (e) {}
  };
  if (comboVoiceBuf[key]) fire();
  else ensureComboVoices(function (ok) { if (ok) fire(); });
}
/* ---------------- ゲーム状態 ---------------- */
function $(id) { return document.getElementById(id); }
var wrapEl = $('wrapEl'), cv = $('cv'), ctx = cv.getContext('2d');
var mode = 'solo';
var selSong = 'amenoshita', selDiff = 'normal'; /* v155: 既定曲は旧既定の matsuri（削除済み）から実音源曲へ付け替え */
var playing = false, songTime = 0, startCtx = 0, schedTimer = null, nextStep = 0;
var chorusMix = 0; /* サビ演出の混ざり具合（0〜1、区間の出入りでなめらかに遷移） */
var curSong = null, curData = null, chart = [], notePtr = 0;
var score = 0, combo = 0, maxCombo = 0, gauge = 0, counts = { good: 0, ok: 0, bad: 0 };
var popups = [], drumPulse = { don: 0, katsu: 0 }, particles = [];
var comboShown = 0, comboPopT = 0; /* コンボ大表示の弾みアニメ用 */
var drumWaves = []; /* 大太鼓を叩いた時の波紋（上限つき） */
var zoneFlash = { don: 0, katsu: 0 }, hitFx = [], bursts = [];
var effectSelect = $('effectSelect');
try { effectSelect.value = localStorage.getItem('pw_taiko_effects') || 'normal'; } catch(e) {}
if (!effectSelect.value) effectSelect.value = 'normal';
effectSelect.onchange = function () {
  try { localStorage.setItem('pw_taiko_effects', effectSelect.value); } catch(e) {}
};
var flyNotes = [], gaugeFlyRect = null; /* 叩けたノーツが魂ゲージへ飛ぶ演出（固定プール） */
var lastHitType = null; /* 直近の打撃種別（テスト検証用） */
var CW = 0, CH = 0, DPR = 1;
var dprCap = 2; /* 裏解像度の上限。端末が DPR 2 のバッファを保持できない状態が
   プローブで繰り返し検出された時だけ段階的に下がる（通常は常に 2） */

/* ================================================================
   v135: 実機診断ログ（リングバッファ）
   ----------------------------------------------------------------
   実機（iPhone Safari / WKWebView）でしか起きない描画障害は、こちらの
   検証環境では再現できないことがある。次に実機で起きた時に「その瞬間
   何が起きていたか」を後から読めるよう、寸法・プローブ・修復・例外
   などのイベントを localStorage の専用キーに時刻つきで残す。
   設計: メモリ上の配列に貯め、localStorage への書き込みは2秒に1回
   までに間引く（重要イベントと画面が隠れる瞬間は即時）。上限200件・
   数十KB以内。演奏中の記録は既に計算済みの値の写しだけで、レイアウト
   計測などの重い処理は一切しない。通常プレイの見た目には出さない
   （閲覧はオプションシート内の「📋 診断ログ」から）。
   ================================================================ */
var DIAG_KEY = 'taiko_diag_v1';
var DIAG_MAX = 200;
var diagBuf = [];
var diagDirty = false, diagLastWrite = 0, diagLoaded = false, diagThrottleMap = {};
/* v136: 表示ボックス（キャンバス要素とステージ枠）の実寸キャッシュ。
   内部寸法（CW/CH・裏解像度）が正常でも「表示だけ縮む」ケースを切り分ける
   ため、全イベントのスナップショットに載せる。getBoundingClientRect は
   レイアウト計測なので毎イベント測らず、fit／プローブ／tick のタイミングで
   だけ更新し、スナップショットはキャッシュの写しを返す（演奏中の追加
   計測は tick の時だけ、という制約を守るための相乗り方式） */
var diagBox = { bw: 0, bh: 0, sw: 0, sh: 0 };
function diagBoxRefresh() {
  try {
    var r = cv.getBoundingClientRect();
    diagBox.bw = Math.round(r.width * 10) / 10; diagBox.bh = Math.round(r.height * 10) / 10;
    var sw = $('stageWrap');
    if (sw) { var q = sw.getBoundingClientRect(); diagBox.sw = Math.round(q.width * 10) / 10; diagBox.sh = Math.round(q.height * 10) / 10; }
  } catch (e) {}
}
/* v136: devicePixelRatio の生値の変化監視。ensureCanvasSize の期待値は
   fitCanvas が確定した DPR で固定する（下記）ため、環境側の DPR が動いても
   「ズレた状態で自己整合」せず、変化は dpr-env として切り分けられる */
var diagLastRdpr = window.devicePixelRatio || 1;
function diagDprWatch() {
  var r = window.devicePixelRatio || 1;
  if (r !== diagLastRdpr) {
    var from = diagLastRdpr; diagLastRdpr = r;
    diagLog('dpr-env', { from: from, to: r }, true);
  }
}
function diagLoad() {
  if (diagLoaded) return;
  diagLoaded = true;
  try {
    var raw = localStorage.getItem(DIAG_KEY);
    if (raw) { var arr = JSON.parse(raw); if (Object.prototype.toString.call(arr) === '[object Array]') diagBuf = arr.slice(-DIAG_MAX); }
  } catch (e) {}
}
function diagSnap() {
  var s = { cw: CW, ch: CH, vw: cv ? cv.width : 0, vh: cv ? cv.height : 0, dpr: DPR, rdpr: window.devicePixelRatio || 1, bw: diagBox.bw, bh: diagBox.bh, sw: diagBox.sw, sh: diagBox.sh };
  try { if (ctx && ctx.getTransform) { var tm = ctx.getTransform(); s.ta = Math.round(tm.a * 100) / 100; s.td = Math.round(tm.d * 100) / 100; } } catch (e) {}
  return s;
}
function diagFlush() {
  if (!diagDirty) return;
  diagDirty = false; diagLastWrite = performance.now();
  try { localStorage.setItem(DIAG_KEY, JSON.stringify(diagBuf)); } catch (e) {}
}
function diagLog(ev, data, urgent) {
  try {
    diagLoad();
    var e = { t: Date.now(), ev: ev, s: diagSnap() };
    if (data) for (var k in data) e[k] = data[k];
    diagBuf.push(e);
    if (diagBuf.length > DIAG_MAX) diagBuf.splice(0, diagBuf.length - DIAG_MAX);
    diagDirty = true;
    if (urgent || performance.now() - diagLastWrite > 2000) diagFlush();
  } catch (err) {}
}
/* 同種イベントの連発でログが埋まらないよう、キーごとに最小間隔を空ける */
function diagLogThrottled(key, gapMs, ev, data) {
  var now = performance.now();
  if (diagThrottleMap[key] && now - diagThrottleMap[key] < gapMs) return;
  diagThrottleMap[key] = now;
  diagLog(ev, data);
}
function diagText() {
  diagLoad();
  return diagBuf.map(function (e) {
    var parts = [new Date(e.t).toISOString(), e.ev];
    for (var k in e) {
      if (k === 't' || k === 'ev' || k === 's') continue;
      parts.push(k + '=' + e[k]);
    }
    if (e.s) parts.push('cw=' + e.s.cw, 'ch=' + e.s.ch, 'vw=' + e.s.vw, 'vh=' + e.s.vh, 'dpr=' + e.s.dpr, 'rdpr=' + e.s.rdpr, 'bw=' + e.s.bw, 'bh=' + e.s.bh, 'sw=' + e.s.sw, 'sh=' + e.s.sh, 'ta=' + e.s.ta, 'td=' + e.s.td);
    return parts.join(' ');
  }).join('\n');
}
/* ================================================================
   v136: 診断ログ v2 拡張（2026-11-23、v135 ログが実機障害を捉えた件）
   ----------------------------------------------------------------
   v135 のログが捉えた実機障害（オバリ♡ おに・開始約30秒で無言死）は、
   寸法・変換・DPR が完全に正常なまま、probe-fail／reinit／error の記録も
   ゼロで、ページが hidden→再起動していた。つまりキャンバス劣化でも
   自己修復の誤作動でもなく、プロセスが無言で死んだパターン。しかも本人
   申告では同じセッションで「枠は通常・中身だけ約1/2」の縮小が実際に
   起きていた。内部の数値が正常なのに表示だけ縮むなら、残る検出手段は
   (1) 生きている間の定期記録（ハートビート）、(2) 表示ボックスの実寸、
   (3) 環境側（生 DPR・ビューポート）の変動記録、しかない。v2 では：
   - tick: 演奏中のみ約5秒ごとのハートビート（ループと音が生きていたか、
     何秒で死んだか、メモリ代理指標）。連続 tick は状態署名が同じ間は
     1件に圧縮し、200件の枠を圧迫しない。
   - 表示ボックス実寸（bw/bh/sw/sh）を全スナップショットに追加。
   - 音源要素の error/stalled/waiting/suspend と AudioContext の
     statechange を記録。
   - 生 devicePixelRatio（rdpr）を全スナップショットに追加し、変化は
     dpr-env として記録。visualViewport の resize も記録する。
   - 本人の環境はホーム画面に追加した standalone PWA と判明。standalone
     では演奏キャンバスの DPR 上限を 1.5 に抑える（後段の初期化で適用）。
   ================================================================ */
/* メモリ代理指標: performance.memory が無い環境（iOS）でも保持量を追う */
function diagPartsChars() {
  var n = 0;
  try {
    var P = window.PW_AUDIO_PARTS;
    if (P) for (var id in P) { var a = P[id]; if (a) for (var i = 0; i < a.length; i++) if (typeof a[i] === 'string') n += a[i].length; }
  } catch (e) {}
  return n;
}
function diagBlobUrls() {
  var n = 0;
  try { for (var id in realAudio) if (realAudio[id] && realAudio[id].url) n++; } catch (e) {}
  return n;
}
function diagOffscreenPx() {
  var px = 0;
  function addC(c) { if (c && c.width && c.height) px += c.width * c.height; }
  try {
    var k, v;
    for (k in bgSpriteCache) addC(bgSpriteCache[k]);
    for (k in laneSpriteCache) { v = laneSpriteCache[k]; if (v) addC(v.c); }
    for (k in drumSpriteCache) { v = drumSpriteCache[k]; if (v) { if (v.body) addC(v.body.c); if (v.face) addC(v.face.c); if (v.faceLit) addC(v.faceLit.c); } }
    for (k in noteSprites) { v = noteSprites[k]; if (v) addC(v.c); }
  } catch (e) {}
  return px;
}
/* ハートビート: draw() から毎フレーム呼ばれ、約5秒に1回だけ記録する。
   連続する tick は、音源の状態署名（readyState／paused／音時計が進んで
   いるか）が同じ間は最後の1件を最新値で上書きする（n は圧縮回数）。
   署名が変われば新しい tick として残るので、「音が止まったのにループは
   生きていた」のような遷移も追える */
var diagTickLastAt = 0, diagTickEntry = null;
function diagTick(now) {
  if (now - diagTickLastAt < 5000) return;
  diagTickLastAt = now;
  try {
    diagBoxRefresh();
    var isReal = !!(curSong && curSong.real);
    var act = 0, ars = -1, apz = -1;
    if (isReal) {
      var rel = realAudio[curSong.id];
      if (rel && rel.el) {
        ars = rel.el.readyState; apz = rel.el.paused ? 1 : 0;
        act = realStarted ? rel.el.currentTime : realLeadTime();
      }
    } else if (AC) {
      act = AC.currentTime - startCtx;
    }
    var data = {
      st: Math.round(songTime * 10) / 10,
      pn: Math.round(now / 100) / 10,
      act: Math.round(act * 10) / 10,
      cb: combo,
      acs: AC ? AC.state : '',
      pc: diagPartsChars(),
      bu: diagBlobUrls(),
      opx: Math.round(diagOffscreenPx() / 1000),
      vvs: window.visualViewport ? Math.round(window.visualViewport.scale * 100) / 100 : 0,
      iw: window.innerWidth, ih: window.innerHeight,
      /* v156: 直近1秒の平均FPS／曲時計の増分異常（0続き・急増）／自動軽量化レベル */
      fps: fpsRing.length ? fpsRing[fpsRing.length - 1] : 0,
      cz: ctZero, cj: ctJump, aq: autoQLevel
    };
    if (isReal) { data.ars = ars; data.apz = apz; }
    var last = diagBuf.length ? diagBuf[diagBuf.length - 1] : null;
    /* 署名: 実音源は readyState／paused／「前回 tick から音時計が進んだか」。
       音が止まれば adv が 1→0 に変わり、圧縮を破って新しい tick が残る */
    var adv = 1;
    if (isReal && last && last === diagTickEntry && last.ev === 'tick' && typeof last.act === 'number') adv = (act - last.act) > 1 ? 1 : 0;
    var sig = isReal ? ('r' + ars + '/' + apz + '/' + adv) : 's';
    if (last && last === diagTickEntry && last.ev === 'tick' && last.sig === sig && (Date.now() - last.t) < 20000) {
      last.t = Date.now();
      last.s = diagSnap();
      for (var k in data) last[k] = data[k];
      last.n = (last.n || 1) + 1;
      diagDirty = true;
      if (performance.now() - diagLastWrite > 2000) diagFlush();
      return;
    }
    data.sig = sig; data.n = 1;
    diagLog('tick', data);
    diagTickEntry = diagBuf.length ? diagBuf[diagBuf.length - 1] : null;
  } catch (e) {}
}
window.addEventListener('error', function (e) { diagLog('error', { msg: String((e && e.message) || '').slice(0, 120) }, true); });
window.addEventListener('unhandledrejection', function (e) { var r = e && e.reason; diagLog('reject', { msg: String((r && r.message) || r || '').slice(0, 120) }, true); });
document.addEventListener('visibilitychange', function () {
  diagLog('vis', { h: document.hidden ? 1 : 0 }, !!document.hidden);
  if (document.hidden) diagFlush(); /* ページが殺される前に残す */
  else acResumeLogged('vis'); /* v156: 復帰時（着信・通知の割り込み明け）に AudioContext の再開を試みる */
});
if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('controllerchange', function () { diagLog('sw-controller', {}, true); });
/* v136: standalone（ホーム画面アプリ）特有のビューポート変動を捉える。
   visualViewport の resize はスクロールやツールバー出入りでも発火しうる
   ため1秒に間引く（値が変わった瞬間の記録が目的） */
if (window.visualViewport) window.visualViewport.addEventListener('resize', function () {
  canvasProbeASAP = true; /* 変化直後はプローブ間引きを待たず即時に1回走らせる */
  var vv = window.visualViewport;
  diagLogThrottled('vv', 1000, 'vv-resize', { iw: window.innerWidth, ih: window.innerHeight, vvw: Math.round(vv.width), vvh: Math.round(vv.height), vvs: Math.round(vv.scale * 100) / 100, vvo: Math.round(vv.offsetTop) });
});
/* 間引きで保留された分を定期的に書き出す（ページが突然死しても直前数秒の
   記録が残るように。dirty の時だけ書くので通常時の負荷はない） */
setInterval(function () { if (diagDirty) diagFlush(); }, 5000);
diagLog('boot', { ua: String(navigator.userAgent || '').slice(0, 90) });
/* ================================================================
   v156: 診断ログ v3 拡張（2026-11-28、妻の iPhone 14 Plus・standalone で
   演奏中に止まる／落ちる件の対策便）
   ----------------------------------------------------------------
   v2 の tick は「生きている間の定期記録」だが、プロセスが無言で死ぬと
   最後の tick 以後の空白が残るだけだった。v3 では死そのものの痕跡を残す:
   - prev-crash: 演奏開始時に sessionStorage へ立てた生存フラグが次回
     起動時に残っていたら「前回は演奏中に終了した」と記録する。正常終了
     （完奏・やめる）では必ず消すので、残っている＝演奏中にページごと
     死んだ／捨てられた証拠になる。
   - FPS リングバッファ: 演奏中1秒ごとの平均 FPS を直近20秒分保持し、
     tick に最新値を、曲終了時に全列を fps-ring として残す。「徐々に
     重くなって死んだ」のか「突然死」だったのかを切り分ける。
   - 曲時計（audio.currentTime）のフレーム間増分の異常カウンタ: 再生中
     なのに増分 0 が続く（時計の凍結＝デコーダ／要素の停止）と、フレー
     ム時間の3倍超の急増（ジャンプ）を数え、tick に cz／cj として載せる。
   - pagehide／pageshow の記録（vis は v136 から有り）。
   あわせて、この FPS 実績を使った自動軽量化（autoq）: 直近の曲の
   終盤2秒平均が 45fps 未満なら次曲から解像度上限 1.5＋演出量半減を
   適用する。適用は必ず曲間（startSong の確定時点）だけで、演奏中の
   解像度変更はしない（ステージロック設計と矛盾させない）。手動の
   軽量モード（上限1.25）とは min で共存する。適用レベルは端末に
   保存し、起動直後の1曲目から効かせる。
   ================================================================ */
var SONG_ALIVE_KEY = 'taiko_song_alive_v1';
function songAliveMark(on) {
  try {
    if (on) sessionStorage.setItem(SONG_ALIVE_KEY, JSON.stringify({ id: selSong, diff: selDiff, t: Date.now() }));
    else sessionStorage.removeItem(SONG_ALIVE_KEY);
  } catch (e) {}
}
try {
  var alivePrev = sessionStorage.getItem(SONG_ALIVE_KEY);
  if (alivePrev) {
    sessionStorage.removeItem(SONG_ALIVE_KEY);
    var apPrev = {};
    try { apPrev = JSON.parse(alivePrev) || {}; } catch (e) {}
    diagLog('prev-crash', { id: apPrev.id || '', diff: apPrev.diff || '', at: apPrev.t || 0 }, true);
  }
} catch (e) {}
/* ---- FPS リングバッファ（演奏中・1秒ごとの平均） ---- */
var fpsRing = [];        /* 直近20秒分（時系列） */
var fpsSongSecs = [];    /* 現在の曲の全秒列（fps-ring ダンプと autoq 判定用） */
var fpsAccN = 0, fpsAccT = 0;
function fpsSample(rawDt) {
  if (!playing || paused) { fpsAccN = 0; fpsAccT = 0; return; }
  if (!(rawDt > 0) || rawDt > 0.25) return; /* 非表示復帰直後などの異常間隔は捨てる */
  fpsAccN++; fpsAccT += rawDt;
  if (fpsAccT >= 1) {
    var v = Math.round((fpsAccN / fpsAccT) * 10) / 10;
    fpsRing.push(v); if (fpsRing.length > 20) fpsRing.shift();
    fpsSongSecs.push(v);
    fpsAccN = 0; fpsAccT = 0;
  }
}
function fpsRingDump(why) {
  if (!fpsSongSecs.length) return;
  diagLog('fps-ring', { why: why, s: fpsSongSecs.join(',') });
}
/* ---- 曲時計の増分異常カウンタ ---- */
var ctPrev = null, ctZero = 0, ctJump = 0;
function ctReset() { ctPrev = null; ctZero = 0; ctJump = 0; }
function ctSample(ct, frameDt) {
  if (ctPrev === null) { ctPrev = ct; return; }
  var d = ct - ctPrev; ctPrev = ct;
  if (d < -0.01) return;             /* シーク等での巻き戻しは異常に数えない */
  if (d <= 0.0005) ctZero++;         /* 再生中なのに時計が進んでいない */
  else if (d > Math.max(0.12, frameDt * 3)) ctJump++;   /* フレーム時間に比べて急増 */
}
/* ---- 自動軽量化（autoq） ---- */
var AUTOQ_DPR = 1.5;
var autoQLevel = 0;
try { autoQLevel = localStorage.getItem('taiko_autoq_v1') === '1' ? 1 : 0; } catch (e) {}
function fxScale() { return autoQLevel > 0 ? 0.5 : 1; }
function autoQEvaluate() {
  /* 前の曲の FPS 実績から、この曲へ適用するレベルを決める（曲間専用）。
     終盤2秒平均が 45 未満で一段下げ、曲全体 57 以上＋終盤 55 以上で戻す。
     それ以外は現状維持（ヒステリシスで往復させない） */
  if (fpsSongSecs.length >= 2) {
    var n = fpsSongSecs.length;
    var last2 = (fpsSongSecs[n - 1] + fpsSongSecs[n - 2]) / 2;
    var sum = 0; for (var i = 0; i < n; i++) sum += fpsSongSecs[i];
    var avg = sum / n;
    var next = autoQLevel;
    if (last2 < 45) next = 1;
    else if (avg >= 57 && last2 >= 55) next = 0;
    if (next !== autoQLevel) {
      autoQLevel = next;
      try { localStorage.setItem('taiko_autoq_v1', String(next)); } catch (e) {}
      diagLog('autoq', { lv: next, f2: Math.round(last2 * 10) / 10, fa: Math.round(avg * 10) / 10 }, true);
    }
  }
  fpsSongSecs = [];
  fpsAccN = 0; fpsAccT = 0;
}
/* ---- 演奏中のクラウド同期ホールド（account.js の窓口） ---- */
var syncHoldOn = false;
function taikoSyncHold(on) {
  if (on === syncHoldOn) return;
  syncHoldOn = on;
  try { if (window.PWAccount && PWAccount.setSyncHold) PWAccount.setSyncHold(on); } catch (e) {}
}
window.addEventListener('pagehide', function () {
  diagLog('pagehide', {}, true);
  fpsRingDump('pagehide');
  diagFlush(); /* ページが殺される前に残す */
});
window.addEventListener('pageshow', function (e) {
  diagLog('pageshow', { per: (e && e.persisted) ? 1 : 0 }, true);
});
/* v136: standalone（ホーム画面に追加したアプリ）表示では、演奏キャンバスの
   DPR 上限を 1.5 に抑える。本人の環境は standalone PWA と判明しており、
   「内部の数値は正常なのに表示だけ縮む」症状は WKWebView のコンポジット／
   GPU 側の劣化とみられる。裏解像度を 2→1.5 にするとテクスチャ量は
   約44%減り、コンポジット負荷も下がる（鮮明さはわずかに下がる）。
   プローブ連敗時の段階フォールバック（dprCap を下げる既存経路）とは
   同じ変数を共有し、初期値を 1.5 にするだけなので競合しない
   （フォールバックは 1.5→1 へ続く）。ブラウザ表示では従来どおり上限2 */
var isStandalone = false;
try { isStandalone = (window.navigator.standalone === true) || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches); } catch (e) {}
if (isStandalone && dprCap > 1.5) {
  var dprCapFrom = dprCap;
  dprCap = 1.5;
  diagLog('dpr', { from: dprCapFrom, to: 1.5, why: 'standalone' }, true);
}
/* v136: 軽量モード（手動トグル、オプション内）。ON の間は環境によらず
   実効 DPR 上限を 1.25 にする（standalone の 1.5・プローブ連敗の段階
   フォールバックとは「実効値 = min(健全上限, 軽量上限)」で統合し、
   健全側の dprCap 自体は書き換えないので競合しない）。Safari タブでも
   ラグが残る場合の受け皿。保存キー taiko_light_mode、既定 OFF */
var lightMode = false;
try { lightMode = localStorage.getItem('taiko_light_mode') === '1'; } catch (e) {}
function dprCapEff() {
  var c = lightMode ? Math.min(dprCap, 1.25) : dprCap;
  if (autoQLevel > 0) c = Math.min(c, AUTOQ_DPR); /* v156: 自動軽量化の解像度上限（曲間のみで切替） */
  return c;
}
if (lightMode) diagLog('dpr', { from: dprCap, to: dprCapEff(), why: 'light' }, true);
function setLightMode(on, why) {
  var before = dprCapEff();
  lightMode = !!on;
  try { localStorage.setItem('taiko_light_mode', lightMode ? '1' : '0'); } catch (e) {}
  var after = dprCapEff();
  if (before !== after) diagLog('dpr', { from: before, to: after, why: why || (lightMode ? 'light-on' : 'light-off') }, true);
  renderLightTgl();
  /* 実効上限が変わったら即座に反映。演奏中ピン留め時は fitCanvas が寸法
     維持で早期 return するため、解像度だけを作り直す経路を使う */
  if (playing && stagePinned) forceCanvasReinit();
  else fitCanvas('light');
}
function renderLightTgl() {
  var b = $('lightTgl');
  if (!b) return;
  b.classList.toggle('on', lightMode);
  b.textContent = lightMode ? '🪶 軽量モード ON（いま軽量）' : '🪶 軽量モード OFF（通常画質）';
}
var APPROACH = 1.9; /* 音符が見えてから判定までの秒数（既定値） */
var curApproach = APPROACH; /* 演奏中の難易度別アプローチ（startSong で DIFFS から設定） */

/* 演奏中ステージ寸法の固定（2026-11-23 実機報告「プレイ途中で画面が急に小さくなり、バグる」対策）:
   iPhone Safari はアドレスバー／下部バーの出入りで 100dvh が変わり、flex:1 の
   ステージが縮んで resize が発火する。ここで無条件に再計測すると CW/CH が変わり、
   レーン・判定・ノーツの座標系が曲の途中で丸ごとずれて崩れる。
   対策は2段構え: (1) 演奏中（ingame）はステージの高さを px で固定し、dvh 変動の
   影響そのものを断つ。(2) fitCanvas は ingame 中、高さだけの変動（＝バーの出入り）
   では再計算しない。幅が大きく変わった場合（回転など）だけ再計測して固定し直す。 */
var stagePinned = false;
function lockStageSize(pinH) {
  var sw = $('stageWrap');
  if (!sw || !CH) return;
  /* v135: ピン高さは原則として fitCanvas が決めた CH をそのまま使う。
     rect を読み直すと、レイアウト遷移中は CH と違う高さでピンしてしまい、
     キャンバスが CSS で引き伸ばされて（ぼやけ・寸法ズレ）見える原因になる。
     引数なし（テストフック等）の場合だけ従来どおり rect から決める */
  var h = (pinH && pinH > 0) ? pinH : sw.getBoundingClientRect().height;
  if (h > 0) { sw.style.flex = 'none'; sw.style.height = h + 'px'; stagePinned = true; }
}
function unlockStageSize() {
  var sw = $('stageWrap');
  if (sw) { sw.style.flex = ''; sw.style.height = ''; }
  stagePinned = false;
}
function fitCanvas(src) {
  if (typeof src !== 'string') src = 'call';
  var beforeCw = CW, beforeCh = CH, beforeDpr = DPR, beforePin = stagePinned;
  var beforeVw = cv.width, beforeVh = cv.height;
  var ingameNow = wrapEl.classList.contains('ingame');
  if (ingameNow && stagePinned) {
    var rw = $('stageWrap').getBoundingClientRect().width;
    if (Math.abs(rw - CW) < 60) return; /* バーの出入り等の高さ変動では寸法を変えない */
    unlockStageSize(); /* 回転など幅の大きな変化だけ、再計測して固定し直す */
  }
  if (!ingameNow) unlockStageSize();
  var r = $('stageWrap').getBoundingClientRect();
  DPR = Math.min(dprCapEff(), window.devicePixelRatio || 1);
  CW = Math.max(280, r.width); CH = Math.max(160, r.height);
  cv.width = Math.round(CW * DPR); cv.height = Math.round(CH * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  gradCache = {};
  bgSpriteCache = {};
  laneSpriteCache = {};
  if (ingameNow) {
    lockStageSize(CH);
    var flight = $('festivalFlight');
    $("cv3d").style.clipPath = "inset(" + laneGeom().top + "px 0 0)";
    flight.width = Math.ceil(CW * DPR); flight.height = Math.ceil(100 * DPR);
    flight.getContext('2d').setTransform(DPR, 0, 0, DPR, 0, flight.height);
    gaugeFlyRect = null;
    if (CW !== beforeCw || CH !== beforeCh) flyNotes.length = 0;
  }
  diagBoxRefresh(); /* v136: 表示ボックス実寸の相乗り更新（fit のスナップショットに載せる） */
  /* v135: 寸法が実際に変わった時だけ診断ログに残す（呼ぶだけでは残さない） */
  if (CW !== beforeCw || CH !== beforeCh || DPR !== beforeDpr || stagePinned !== beforePin) {
    diagLog('fit', { src: src, fcw: beforeCw, fch: beforeCh, fdpr: beforeDpr, pin: stagePinned ? 1 : 0 });
  } else if (playing && cv.width === beforeVw && cv.height === beforeVh) {
    /* v136: 寸法不変でも cv.width への代入自体がビットマップを消去する
       （＝実質的な再初期化）。演奏中にこれが無言で起きると「直したはずの
       記録が無い」空白になるため、同寸法の再代入も fit として残す */
    diagLogThrottled('fitsame', 5000, 'fit', { src: src, same: 1, pin: stagePinned ? 1 : 0 });
  }
}
window.addEventListener('resize', function () { canvasProbeASAP = true; fitCanvas('resize'); });
window.addEventListener('orientationchange', function () { canvasProbeASAP = true;
  /* 回転直後は rect がまだ古いことがあるため、少し待ってから固定をやり直す */
  setTimeout(function () { unlockStageSize(); fitCanvas('orient'); }, 80);
});

/* ================================================================
   v132: キャンバス寸法の自己修復
   （2026-11-23 実機報告「演奏中にキャンバス内容だけが左上の約半分に
   縮んで描かれる」への対応。WebContent クラッシュと同セッションの
   可能性が高く、メモリ逼迫時に iOS Safari が canvas の裏バッファを
   リセット／縮小する劣化とみられる）
   ----------------------------------------------------------------
   実機スクショの縮小率は幅・高さともほぼ正確に 1/2 で、これは
   「CW/CH（座標系）は正しいのに、裏解像度 cv.width/height が
   CW*DPR から外れた（＝変換行列が単位行列に戻った）」状態の特徴。
   cv.width への代入は変換行列をリセットするため、ブラウザ側の
   バッファ再割当てでも同じ状態になり得る。従来は fitCanvas が
   resize 等のイベントでしか走らず、draw は CW=0 の時しか呼ばない
   ため、一度ズレると曲が終わるまで直らなかった。
   対策: 描画ループから毎フレーム軽く照合し、ズレていれば座標系
   （CW/CH・判定・時計）には触れず裏解像度と変換だけを復元する。
   枠との照合はレイアウト負荷（getBoundingClientRect が HUD の
   変更を契機に再計算を強いる）を避けて間引く: 選曲中は15フレーム、
   演奏中は45フレームに1回だけ行い、演奏中の扱いは stage_lock の
   仕様（高さ変動では再計算しない）を守る: 幅 60px 超のズレ、または
   ピン留めしたはずの高さと rect が 60px 超ずれている「ピン破損」時
   だけ再計測する。
   ================================================================ */
var canvasCheckFrame = 0;
/* ================================================================
   v134: 実ビットマップのプローブ検出（2026-11-23 実機で v132/v133 の
   対策後も「縮む」「止まる」「落ちる」が継続した件への対応）
   ----------------------------------------------------------------
   v132 の自己修復は cv.width/cv.height と ctx.getTransform() の照合に
   依存していた。しかし iOS Safari がメモリ逼迫時に裏バッファを破棄／
   縮小する劣化では、属性値（width/height）と JS 側の変換行列の状態は
   「設定した値」のまま報告され続け、実際のビットマップだけが失われる
   ことがある。その場合どの照合も正常と判定し、縮んだ表示が直らない。
   そこで検出を「属性を読む」から「実際に描いて読み戻す」に変える：
   右下隅 3x3 デバイス px にマジック色を描き、同じ同期処理の中で
   getImageData で読み戻して一致を見れば、ビットマップの実在と寸法が
   証明できる。ビットマップが縮んでいれば描画は範囲外で切り捨てられ、
   読み戻しは透明（不一致）になる。破棄されて真っ白でも、描画自体は
   受け付けられるため一致し（＝描画系は健全で、シーン再描画で戻る）、
   誤検出にはならない。プローブは描画ループの先頭で書き、同じフレームの
   シーン描画が上書きするので画面には残らない。
   修復は「作り直し」：width/height を再代入してビットマップを再割当て
   し、変換とキャッシュを初期化する。再代入後もプローブが失敗し続ける
   （＝端末がその寸法のバッファを保持できない）場合は、dprCap を段階的
   に下げて保持できる寸法まで落とす（通常時は一切発動しない）。
   ================================================================ */
/* ================================================================
   v135: プローブ／自己修復の監査結果と保守化（2026-11-23、v134 適用後も
   「更新後1曲目（Love斬る）の途中」で実機再現した件への対応）
   ----------------------------------------------------------------
   v134 のプローブを実機の誤作動経路という観点で洗い直した結果：
   【欠陥1】単発の読み戻し不一致で即 forceCanvasReinit が走り、3回連続で
     DPR まで落としていた。誤検出が短時間に重なれば、健全な端末でも
     演奏中に再割当て（＝一瞬の暗転とキャッシュ全消去によるヒッチ）と
     解像度低下が起きる。
   【欠陥2】プローブの状態隔離が不完全だった。save/restore はしていたが
     継承した globalAlpha / globalCompositeOperation / 影 / clip を
     初期化していなかった。ensureCanvasSize は draw() の先頭＝前フレームの
     drawScene が残した状態の上で走り、drawScene は try/catch 隔離のため
     例外が save/restore の途中で起きると状態が残留しうる（globalAlpha の
     使用箇所18件・clip の使用あり）。alpha<1 や clip が残れば、健全な
     ビットマップでも読み戻しが不一致になり【欠陥1】と連鎖する。
   【欠陥3】判定が 3x3 の先頭1ピクセル依存で、閾値もきつく、端末差
     （色空間の丸め・プリマルチプライ）や1pxの汚染で反転しえた。
   【健全だった点】読み戻し座標の換算：getImageData は変換行列の影響を
     受けず、bw/bh はプローブ直前の寸法照合で cv.width/height との一致が
     保証される。描く場所と読む場所がズレる経路はない。
   【forceCanvasReinit の副作用】CW/CH・ピン・譜面時計には触れず安全。
     ただし再割当てはビットマップを消すため、誤発動自体が可視の障害に
     なる。delete cv.width/height は、属性がシャドウされた状態を外す
     ために必要な操作（テスト障害モデルCで実証）なので残す。
   対策（保守化）：
   - プローブは状態を完全隔離（alpha／合成／影を既定値へ）し、判定は
     3x3 の過半数（5px以上）の投票制＋閾値を緩和。単一ピクセルでは決めない。
   - ensureCanvasSize の先頭で、フレームをまたいで残った alpha／合成を
     検出して既定値へ戻し、診断ログに残す（残留そのものも障害の兆候）。
   - 修復は「間隔（300ms以上）を空けた3回の連続失敗」で初めて1回だけ。
     再初期化の最小間隔は1.5秒。再初期化しても直らない（次の確認でも
     失敗する）ことが2回続いて初めて DPR を一段下げる。
   - 健全なプローブが続く間はプローブ間隔を広げ（演奏中30→90フレーム）、
     getImageData の同期読み戻し自体の負荷も下げる。
   ================================================================ */
var canvasProbeFrame = 0, canvasProbeFails = 0, canvasRepairCount = 0;
/* プローブ即時実行フラグ（resize／visualViewport 変化の直後は間隔を待たず
   次の ensureCanvasSize で1回走らせる。変化直後こそ劣化が起きやすい） */
var canvasProbeASAP = false;
var probeConfirmFails = 0, probeLastCountedAt = 0, probeHealthyStreak = 0, probeReinitMisses = 0, lastReinitAt = 0;
var PROBE_CONFIRM_N = 3;            /* 修復に必要な「間隔を空けた連続失敗」の回数 */
var PROBE_CONFIRM_GAP_MS = 300;     /* 数える失敗同士の最小間隔（同一過渡の二重数え防止） */
var PROBE_REINIT_MIN_GAP_MS = 1500; /* 再初期化の最小間隔（連発防止） */
function canvasBitmapProbe(bw, bh) {
  /* 戻り値 { ok, skip?, rgba（中心px）, hits（マゼンタ一致px数） } */
  try {
    if (!ctx.getImageData || bw < 8 || bh < 8) return { ok: true, skip: true }; /* 読めない環境では不明＝健全扱い（修復ループにしない） */
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    ctx.fillStyle = 'rgb(255,0,255)';
    ctx.fillRect(bw - 3, bh - 3, 3, 3);
    var d = ctx.getImageData(bw - 3, bh - 3, 3, 3).data;
    ctx.restore();
    var hits = 0;
    for (var i = 0; i < d.length; i += 4) {
      if (d[i] > 180 && d[i + 1] < 100 && d[i + 2] > 180 && d[i + 3] > 180) hits++;
    }
    return { ok: hits >= 5, rgba: [d[16], d[17], d[18], d[19]], hits: hits };
  } catch (e) { try { ctx.restore(); } catch (e2) {} return { ok: true, skip: true }; }
}
function forceCanvasReinit() {
  try { delete cv.width; delete cv.height; } catch (e) {}
  DPR = Math.min(dprCapEff(), window.devicePixelRatio || 1);
  cv.width = Math.round(CW * DPR); cv.height = Math.round(CH * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  gradCache = {}; bgSpriteCache = {}; laneSpriteCache = {};
  canvasRepairCount++;
}
function ensureCanvasSize() {
  if (!CW || !CH) { fitCanvas(); return; }
  diagDprWatch(); /* v136: 環境側 DPR の変化は dpr-env として記録（ここでは採用しない） */
  /* v136: 期待値は fitCanvas が確定した時点の CW/CH/DPR で固定する。
     従来は毎フレーム live な devicePixelRatio から期待値を組み直していた
     ため、環境側の DPR がズレると期待値も一緒にズレて「自己整合」し、
     検出も修復も発動しないまま表示だけがおかしくなりえた（実機ログで
     寸法・変換の記録が正常なまま縮小が起きていた件の説明になりうる）。
     DPR の再確定は fitCanvas（と作り直し時の forceCanvasReinit）だけが行う */
  var bw = Math.round(CW * DPR), bh = Math.round(CH * DPR);
  if (cv.width !== bw || cv.height !== bh) {
    /* 属性が正直にズレている型：従来どおり即座に裏解像度と変換だけを復元する */
    diagLogThrottled('dim', 5000, 'dim-fix', { fw: cv.width, fh: cv.height, tw: bw, th: bh });
    cv.width = bw; cv.height = bh;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    gradCache = {}; bgSpriteCache = {}; laneSpriteCache = {};
    return;
  }
  if (ctx.getTransform) {
    try {
      var tm = ctx.getTransform();
      if (Math.abs(tm.a - DPR) > 0.01 || Math.abs(tm.d - DPR) > 0.01) {
        diagLogThrottled('tm', 5000, 'transform-fix', { fa: Math.round(tm.a * 100) / 100, fd: Math.round(tm.d * 100) / 100 });
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      }
    } catch (e) {}
  }
  /* v135: フレーム先頭の ctx 状態の正常化。drawScene は save/restore の対で
     描く前提だが、例外隔離（try/catch）で途中終了すると globalAlpha 等が
     残留しうる。残留は描画そのものもプローブ判定も歪めるため、既定値へ
     戻して診断ログに残す（残留の発生自体が障害の手がかりになる） */
  if (ctx.globalAlpha !== 1 || ctx.globalCompositeOperation !== 'source-over') {
    diagLogThrottled('leak', 5000, 'state-leak', { alpha: ctx.globalAlpha, gco: ctx.globalCompositeOperation });
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  /* v135: 実ビットマップのプローブ（保守化版）。単発の不一致では何もせず、
     間隔を空けた連続失敗が確定して初めて作り直す。健全な間は間隔を広げる */
  canvasProbeFrame++;
  /* 間隔（v136 間引き）: getImageData の読み戻しは GPU パイプラインの同期を
     強制し、iOS では周期的な引っかかりの原因になりうる。演奏中は開始直後
     から90フレーム間隔、健全が20回続いたら300フレームまで広げる。
     resize／visualViewport 変化の直後は ASAP フラグで即時に1回走らせる */
  var probeEvery = playing ? (probeHealthyStreak >= 20 ? 300 : 90) : 90;
  if (canvasProbeASAP) { canvasProbeASAP = false; canvasProbeFrame = probeEvery; }
  if (canvasProbeFrame >= probeEvery) {
    canvasProbeFrame = 0;
    diagBoxRefresh(); /* v136: 表示ボックス実寸はプローブのタイミングに相乗りして更新 */
    var pr = canvasBitmapProbe(bw, bh);
    if (pr.ok) {
      if (probeConfirmFails > 0) diagLog('probe-recover', { n: probeConfirmFails });
      probeConfirmFails = 0; canvasProbeFails = 0; probeReinitMisses = 0;
      probeHealthyStreak++;
    } else {
      probeHealthyStreak = 0;
      var nowMs = performance.now();
      if (nowMs - probeLastCountedAt >= PROBE_CONFIRM_GAP_MS) {
        probeLastCountedAt = nowMs;
        probeConfirmFails++; canvasProbeFails = probeConfirmFails;
        diagLog('probe-fail', { rgba: pr.rgba ? pr.rgba.join(',') : '', hits: pr.hits, n: probeConfirmFails });
        if (probeConfirmFails >= PROBE_CONFIRM_N && nowMs - lastReinitAt >= PROBE_REINIT_MIN_GAP_MS) {
          probeConfirmFails = 0; canvasProbeFails = 0;
          lastReinitAt = nowMs;
          probeReinitMisses++;
          var stepped = 0;
          if (probeReinitMisses >= 2 && dprCap > 1) {
            /* 作り直しても保持できないことが2回続いた場合だけ一段下げる */
            var oldCap = dprCap;
            dprCap = Math.max(1, dprCap - 0.5);
            probeReinitMisses = 0;
            stepped = 1;
            diagLog('dpr', { from: oldCap, to: dprCap }, true);
          }
          diagLog('reinit', { why: 'probe', miss: probeReinitMisses, stepped: stepped }, true);
          forceCanvasReinit();
          return;
        }
      }
    }
  }
  canvasCheckFrame++;
  if (canvasCheckFrame < (playing ? 45 : 15)) return;
  canvasCheckFrame = 0;
  var sw = $('stageWrap');
  if (!sw) return;
  var r = sw.getBoundingClientRect();
  if (!r.width || !r.height) return;
  if (!wrapEl.classList.contains('ingame')) {
    if (Math.abs(r.width - CW) > 2 || Math.abs(r.height - CH) > 2) fitCanvas();
    return;
  }
  if (!stagePinned) { fitCanvas(); return; }
  if (Math.abs(r.width - CW) > 60) { fitCanvas(); return; }
  var pinnedH = parseFloat(sw.style.height) || 0;
  if (pinnedH && Math.abs(r.height - pinnedH) > 60) { unlockStageSize(); fitCanvas(); }
}
/* 演奏開始直後（カウントダウン中）に寸法を取り直す: 開始タップの瞬間は
   Safari のツールバー出入り等でレイアウトが遷移中のことがあり、その一瞬の
   rect で測ると縮んだ寸法がピン留めされてしまう。遷移が落ち着く頃に
   8px 超のズレがあれば測り直す。ノーツ位置は時刻基準で毎フレーム算出
   されるため、カウントダウン中の再計測は判定・同期に影響しない
   v135: 適用は「拡大方向だけ」に限定する。ツールバーが現れる方向へ遷移が
   進むと rect は開始時より小さくなり、その値で測り直すとステージ全体が
   一段小さい寸法で曲の終わりまで固定されてしまう（開始直後の実機報告
   「1曲目の途中で画面がおかしくなった」の一因になりうる）。縮小方向は
   診断ログに残すだけで適用しない（曲が終わればピン自体が解除される） */
function recheckStartSize() {
  if (!playing || !wrapEl.classList.contains('ingame')) return;
  if (songTime > playStartPos + 1) return; /* カウントダウン（実音源/シンセとも約3.2秒）の範囲だけ */
  var sw = $('stageWrap');
  if (!sw) return;
  var r = sw.getBoundingClientRect();
  if (!r.width || !r.height) return;
  diagBoxRefresh(); /* v136: rect を読むタイミングに相乗り */
  var dw = Math.round(r.width - CW), dh = Math.round(r.height - CH);
  if (dw > 8 || dh > 8) {
    diagLog('recheck', { dw: dw, dh: dh, applied: 1 });
    unlockStageSize(); fitCanvas('recheck');
  } else if (dw < -8 || dh < -8) {
    diagLog('recheck', { dw: dw, dh: dh, applied: 0 });
  }
}

/* 曲選択UI（本家風：ジャンルタブ＋ジャケットカード＋選択中パネル） */
var SONG_COLORS = { amenoshita: ['#2e8fb2', '#123a5e'], volatile: ['#e2543e', '#5e1030'], industrial: ['#8a93a6', '#2c3140'], torikago: ['#7a4fd0', '#2a1450'], sora: ['#d08a3e', '#5e2f10'], trick: ['#e2793e', '#3d1450'], kenka: ['#d43d3d', '#571010'], suiuta: ['#ff8fb2', '#7a2a4e'], nyaan: ['#f5a83d', '#6d3a10'], shiningstar: ['#ffd23e', '#8f5a10'], tsukitookami: ['#5a6bd8', '#141a3e'], halzion: ['#f5a8c0', '#7a2a4e'], burningheart: ['#f43d2e', '#5e0f08'], maou12345: ['#3ec6d4', '#103a5e'], utakata: ['#8ad0c2', '#1d4a44'], still: ['#7a6bd8', '#241a4e'], lovezaru: ['#ff5d8f', '#6d1030'], obari: ['#ff7ab8', '#7a1040'], yamanobori: ['#4f9d69', '#173d24'], yumenohanashi: ['#8f7fe0', '#1d1440'], oppaiko: ['#ff9ecb', '#8f2a5e'], shinryaku: ['#7dffb0', '#14532d'], itokimitoboku: ['#3b82f6', '#172554'] };
/* ジャケットアート：曲ごとのモチーフを Canvas で手続き生成する（dataURL化して使い回す。
   生成できない環境では null を返し、CSSグラデーションの従来表示にフォールバックする） */
var jacketCache = {};
function jacketArt(song) {
  if (Object.prototype.hasOwnProperty.call(jacketCache, song.id)) return jacketCache[song.id];
  var url = null;
  try {
    var c = document.createElement('canvas');
    if (!c || typeof c.getContext !== 'function' || typeof c.toDataURL !== 'function') { jacketCache[song.id] = null; return null; }
    var S = 144;
    c.width = S; c.height = S;
    var x = c.getContext('2d');
    var cols = SONG_COLORS[song.id] || ['#888', '#444'];
    var g = x.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, cols[0]); g.addColorStop(1, cols[1]);
    x.fillStyle = g; x.fillRect(0, 0, S, S);
    var rng = mulberry32(hashStr('jk:' + song.id));
    var rg = x.createRadialGradient(S * 0.3, S * 0.24, 4, S * 0.3, S * 0.24, S * 0.95);
    rg.addColorStop(0, 'rgba(255,255,255,.34)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = rg; x.fillRect(0, 0, S, S);
    var i;
    if (song.theme === 'wafu') {
      /* 提灯と波紋と桜 */
      x.fillStyle = 'rgba(255,236,180,.92)';
      x.beginPath(); x.arc(S * 0.72, S * 0.30, S * 0.16, 0, 6.29); x.fill();
      x.fillStyle = 'rgba(120,30,20,.55)';
      x.fillRect(S * 0.62, S * 0.115, S * 0.20, S * 0.035);
      x.fillRect(S * 0.62, S * 0.45, S * 0.20, S * 0.035);
      x.strokeStyle = 'rgba(255,255,255,.42)'; x.lineWidth = 2.5;
      for (i = 0; i < 3; i++) { x.beginPath(); x.arc(S * (0.26 + i * 0.05), S * (0.88 - i * 0.015), S * (0.30 - i * 0.05), 3.35, 5.9); x.stroke(); }
      x.fillStyle = 'rgba(255,180,205,.85)';
      for (i = 0; i < 7; i++) { x.beginPath(); x.ellipse(rng() * S, rng() * S, 4.5, 3, rng() * 3, 0, 6.29); x.fill(); }
    } else if (song.theme === 'chip') {
      /* ピクセルブロックとスキャンライン */
      for (var gy = 0; gy < 9; gy++) for (var gx = 0; gx < 9; gx++) {
        if (rng() < 0.30) { x.fillStyle = 'rgba(255,255,255,' + (0.05 + rng() * 0.16).toFixed(2) + ')'; x.fillRect(gx * 16 + 2, gy * 16 + 2, 12, 12); }
      }
      x.fillStyle = 'rgba(10,14,50,.35)';
      for (i = 0; i < S; i += 4) x.fillRect(0, i, S, 1);
      x.fillStyle = 'rgba(160,220,255,.85)';
      x.fillRect(S * 0.18, S * 0.60, S * 0.64, 3);
    } else if (song.theme === 'rock') {
      /* 斜めストライプと稲妻 */
      x.strokeStyle = 'rgba(255,255,255,.30)'; x.lineWidth = 5;
      for (i = -2; i < 3; i++) { x.beginPath(); x.moveTo(S * 0.1 + i * S * 0.3, S); x.lineTo(S * 0.45 + i * S * 0.3, 0); x.stroke(); }
      x.fillStyle = 'rgba(255,225,120,.95)';
      x.beginPath();
      x.moveTo(S * 0.58, S * 0.06); x.lineTo(S * 0.38, S * 0.52); x.lineTo(S * 0.52, S * 0.52); x.lineTo(S * 0.40, S * 0.95); x.lineTo(S * 0.68, S * 0.42); x.lineTo(S * 0.54, S * 0.42);
      x.closePath(); x.fill();
    } else if (song.theme === 'idol') {
      /* 星とキラキラ */
      var star = function (cx, cy, r, col) { x.fillStyle = col; x.beginPath(); for (var si = 0; si < 10; si++) { var aa = -1.57 + si * 0.628, rr = si % 2 ? r * 0.45 : r; var px = cx + Math.cos(aa) * rr, py = cy + Math.sin(aa) * rr; if (si) x.lineTo(px, py); else x.moveTo(px, py); } x.closePath(); x.fill(); };
      star(S * 0.70, S * 0.30, S * 0.17, 'rgba(255,240,170,.95)');
      star(S * 0.24, S * 0.62, S * 0.11, 'rgba(255,255,255,.82)');
      star(S * 0.78, S * 0.74, S * 0.09, 'rgba(255,190,220,.9)');
      x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 2;
      for (i = 0; i < 5; i++) { var kx = rng() * S, ky = rng() * S, kr = 4 + rng() * 4; x.beginPath(); x.moveTo(kx - kr, ky); x.lineTo(kx + kr, ky); x.moveTo(kx, ky - kr); x.lineTo(kx, ky + kr); x.stroke(); }
    } else { /* jazz：三日月と五線 */
      x.fillStyle = 'rgba(240,246,255,.95)';
      x.beginPath();
      x.arc(S * 0.68, S * 0.32, S * 0.20, 0, 6.29);
      x.arc(S * 0.765, S * 0.255, S * 0.165, 0, 6.29);
      x.fill('evenodd');
      x.strokeStyle = 'rgba(255,255,255,.4)'; x.lineWidth = 2;
      for (i = 0; i < 5; i++) { x.beginPath(); x.moveTo(S * 0.08, S * (0.62 + i * 0.055)); x.lineTo(S * 0.92, S * (0.56 + i * 0.055)); x.stroke(); }
      x.fillStyle = 'rgba(255,230,170,.92)';
      x.beginPath(); x.ellipse(S * 0.34, S * 0.665, 6, 4.4, -0.4, 0, 6.29); x.fill();
      x.fillRect(S * 0.385, S * 0.445, 2.6, S * 0.21);
    }
    /* 周囲を落として質感を出す＋斜めの光沢 */
    var vg = x.createRadialGradient(S / 2, S / 2, S * 0.34, S / 2, S / 2, S * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.34)');
    x.fillStyle = vg; x.fillRect(0, 0, S, S);
    var gl = x.createLinearGradient(0, 0, S * 0.4, S);
    gl.addColorStop(0, 'rgba(255,255,255,.30)'); gl.addColorStop(0.35, 'rgba(255,255,255,.05)'); gl.addColorStop(0.6, 'rgba(255,255,255,0)');
    x.fillStyle = gl; x.fillRect(0, 0, S, S);
    url = c.toDataURL('image/png');
  } catch (e) { url = null; }
  jacketCache[song.id] = url;
  return url;
}
var selGenre = 'すべて';
function genreList() {
  var cats = ['すべて'];
  SONGS.forEach(function (s) { if (cats.indexOf(s.cat) < 0) cats.push(s.cat); });
  return cats;
}
/* 難易度レベル（★の数）：実際にプレイされる公式側の譜面を複合指標で
   決定的に算出する（2026-11-24 第2次振り直し：妻（unko）の体感評価を
   正解データとして詰め直した）。
   基準は妻作の Love斬る（おに）内蔵承認譜面で、その複合スコアをちょうど
   Lv8.0 としてスケーリングする（上限10に対し、基準より難しい譜面の
   ために 9〜10 を空ける）。うらのみ上限12。
   正解データ（妻の体感）：Love斬る おに=8／ゆめのはなし おに=7／
   山登りの詩 おに（v142版）=6／オバリ♡ おに=9。第1次式（ステップ単位の
   密度中心）は、中低速＋均一連打の譜面を過大評価し、高速で不規則な
   譜面を過小評価したため、次の「実時間ベース」の指標に置き換えた：
   ・速度負荷 speedLoad：ノート間隔を秒換算し exp(-間隔/0.08) の平均。
     16分音符でも BPM で実時間の詰まり具合が違うことを拾う（高速曲の
     過小評価の是正）。
   ・間隔変化率 gapChangeRate：隣り合う間隔（ステップ数）が変わる割合。
     1・2・3ステップを不規則に行き来する譜面（オバリ♡型）は読み替え
     負荷が高く、一定間隔の壁は低い。
   ・裏拍率 oddRate：奇数16分位置のノート割合（シンコペーション）。
   ・高速切替率 swFastRate：0.135秒以下の間隔でのドン/カツ切替割合。
   ・単調連打の割引 plainShare：8連以上の連打のうち内部の切替率が
     0.3以下の「単調な連打」が占める割合を割り引く（均一な連打の
     過大評価の是正。切替の多い連打は割り引かない）。
   ピーク密度（4秒窓）は速度負荷とほぼ重なるため第2次では不採用。
   譜面そのものは一切変更しない（読むだけ）。曲×難易度でメモ化する。 */
function levelChartNotes(song, diff) {
  var oe = null;
  try { oe = officialEntry(song.id, diff); } catch (e) {}
  if (oe && oe.notes) return notesFromSteps(song, oe.notes);
  return notesFromSteps(song, stepsFromChart(buildChart(song, diff)));
}
function chartHardness(song, diff) {
  var notes = levelChartNotes(song, diff);
  var d = buildSongData(song);
  var n = notes.length;
  if (!n || !(d.duration > 0)) return 0;
  var density = n / d.duration;
  var odd = 0, spSum = 0, swFast = 0, fastPairs = 0, gapCh = 0, trans = 0;
  var plainNotes = 0, runStart = 0, runSw = 0;
  var i, nt, pv, g, gs;
  function closeRun(end) { /* notes[runStart .. end-1] が1区間 */
    var len = end - runStart;
    if (len >= 8 && runSw / (len - 1) <= 0.3) plainNotes += len;
  }
  for (i = 0; i < n; i++) {
    nt = notes[i];
    if ((nt.step % 2) !== 0) odd++;
    if (i > 0) {
      pv = notes[i - 1];
      g = nt.t - pv.t;         /* 実時間の間隔（秒） */
      gs = nt.step - pv.step;  /* グリッド間隔（ステップ） */
      spSum += Math.exp(-g / 0.08);
      if (g <= 0.135) { fastPairs++; if (pv.type !== nt.type) swFast++; }
      if (i > 1) { trans++; if (Math.abs(gs - (pv.step - notes[i - 2].step)) > 0.01) gapCh++; }
      if (gs <= 1.01) { if (pv.type !== nt.type) runSw++; }
      else { closeRun(i); runStart = i; runSw = 0; }
    }
  }
  closeRun(n);
  var gaps = Math.max(1, n - 1);
  var speedLoad = spSum / gaps;
  var oddRate = odd / n;
  var swFastRate = fastPairs ? swFast / fastPairs : 0;
  var gapChangeRate = trans ? gapCh / trans : 0;
  var plainShare = plainNotes / n;
  var mult = (1
    + 3.00 * speedLoad
    + 0.55 * oddRate
    + 0.10 * swFastRate
    + 1.30 * gapChangeRate)
    * (1 - 0.85 * plainShare);
  return density * mult * Math.pow(1.32 / DIFFS[diff].approach, 0.5);
}
var LV_REF = null; /* 基準譜面（Love斬る おに）の複合スコア */
function lvRefScore() {
  if (LV_REF === null) {
    var s = songById('lovezaru');
    LV_REF = (s && s.id === 'lovezaru') ? chartHardness(s, 'oni') : 0;
    if (!(LV_REF > 0)) LV_REF = 1;
  }
  return LV_REF;
}
var _lvMemo = {};
function diffLevelBase(song, diff) {
  var key = song.id + '__' + diff;
  if (_lvMemo[key] != null) return _lvMemo[key];
  var raw = 1 + 7 * Math.pow(chartHardness(song, diff) / lvRefScore(), 0.8);
  var lv = clamp(Math.round(raw), 1, diff === 'ura' ? 12 : 10);
  var idx = DIFF_KEYS.indexOf(diff);
  if (idx > 0) lv = Math.max(lv, diffLevelBase(song, DIFF_KEYS[idx - 1])); /* 曲内単調性の保証 */
  _lvMemo[key] = lv;
  return lv;
}
/* 個別譜面の表示レベル上書き（本人の指示による。算出式・譜面データは
   一切変えない）。2026-11-28: ゆめのはなし おに は算出値が Lv7
   （raw 7.024）だが体感に合わせて表示を Lv6 に固定する。
   上書きは diffLevel の参照側（表示・絞り込み・レイティング等）だけに
   効かせ、曲内単調性の連鎖（うら の下限など）は算出値ベースのままに
   するため、連鎖計算は diffLevelBase 側で行う */
var LV_OVERRIDES = { 'yumenohanashi__oni': 6 };
function diffLevel(song, diff) {
  var lv = diffLevelBase(song, diff);
  var ov = LV_OVERRIDES[song.id + '__' + diff];
  return ov != null ? ov : lv;
}
function starStr(lv) { if (lv > 10) return '★★★★★★★★★★+'; var s = ''; for (var i = 0; i < 10; i++) s += i < lv ? '★' : '☆'; return s; }
/* 難易度ピル内の星は2段（5個×2段＝計10個）で出す。Lv11以上（うら）は
   2段目の末尾に小さい「+」を添えて starStr の「10星+」と意味を揃える */
function pillStarRows(lv) {
  var f = Math.max(0, Math.min(10, lv)), r1 = '', r2 = '', i;
  for (i = 0; i < 5; i++) r1 += i < f ? '★' : '☆';
  for (i = 5; i < 10; i++) r2 += i < f ? '★' : '☆';
  if (lv > 10) r2 += '<span class="lvPlus">+</span>';
  return '<span class="stRow">' + r1 + '</span><span class="stRow">' + r2 + '</span>';
}
function renderGenreTabs() {
  var html = '';
  genreList().forEach(function (c) {
    html += '<button data-g="' + c + '"' + (c === selGenre ? ' class="on"' : '') + '>' + c + '</button>';
  });
  $('genreTabs').innerHTML = html;
  document.querySelectorAll('#genreTabs button').forEach(function (b) {
    b.addEventListener('click', function () { ensureAudio(); pendingStart = false; selGenre = b.dataset.g; renderSongList(); blip(); });
  });
}
function renderSongList() {
  // 結果保存で「未プレイ」から外れても、「もう一度」は直前の曲を維持する。
  if (wrapEl.classList.contains('ingame')) return;
  if (!songVisible(songById(selSong))) selSong = 'amenoshita';
  renderGenreTabs();
  renderFilterChips();
  renderRatingBar();
  refreshEditorGate();
  // 選曲画面だけ表示中の曲とスタート対象を同期。譜面テスト・対戦の指定は優先する。
  var choices = SONGS.filter(function (s) {
    return songVisible(s) && (selGenre === 'すべて' || s.cat === selGenre) && songMatchesFilter(s);
  });
  if (mode === 'solo' && !playing && !edSession && !testPlayActive && !pendingStart) {
    if (choices.length && !choices.some(function (s) { return s.id === selSong; })) {
      stopPreview();
      selSong = choices[0].id;
    } else if (!choices.length) stopPreview();
    if (selDiff === 'ura' && !isUraUnlocked(selSong)) {
      selDiff = 'oni'; renderSongList(); return;
    }
  }
  /* 再描画（ロード後2秒/5秒・フォーカス復帰時など）でスクロール位置が先頭に戻らないよう保持する */
  var slEl = $('songList');
  var keepScroll = slEl ? (slEl.scrollTop || 0) : 0;
  var html = '';
  var dailyId = dailySongId();
  var cm = loadClearMap(); /* FC／全良の目印用にクリアマップを1回だけ読む */
  choices.forEach(function (s) {
    var best = getBest(s.id, selDiff);
    var rank = getRank(s.id, selDiff);
    var cols = SONG_COLORS[s.id] || ['#888', '#444'];
    var art = jacketArt(s);
    var isDaily = s.id === dailyId;
    /* v120: スターリズムと同形式のタイル（ジャケット＋曲名＋ランク）。✏️ は承認譜面の印 */
    var ce = cm[stampKey(s.id, selDiff)];
    var mk = ce ? (ce.p ? '<span class="pf"> 👑全良</span>' : (ce.f ? ' FC' : '')) : '';
    html += '<button class="songTile' + (s.id === selSong ? ' on' : '') + (isDaily ? ' daily' : '') + '" data-song="' + s.id + '" style="--sc:' + cols[0] + ';--sc2:' + cols[1] + '"><span class="jacket"' + (art ? ' style="background-image:url(' + art + ')"' : '') + '>' + s.emo + '</span><span class="tNm">' + (isFav(s.id) ? '★' : '') + (s.real ? '🎵' : '') + (isDaily ? '📅' : '') + s.title + '</span><span class="tRk">' + (best === null ? '未プレイ' : rank + 'ランク') + (officialEntry(s.id, selDiff) ? ' ✏️' : '') + mk + '</span></button>';
  });
  if (!html) html = '<div class="pickEmpty">条件に合う曲がありません<button type="button" id="pickReset">すべての曲を表示</button></div>';
  $('songList').innerHTML = html;
  if ($('pickReset')) $('pickReset').onclick = function () { selFilter = 'all'; selGenre = 'すべて'; renderSongList(); };
  if (slEl && keepScroll) slEl.scrollTop = keepScroll;
  document.querySelectorAll('.songTile').forEach(function (b) {
    b.addEventListener('click', function () { ensureAudio(); pendingStart = false; selSong = b.dataset.song; var sg = songById(selSong); if (sg.real) ensureRealAudio(sg); renderSongList(); blip(); });
  });
  renderSongDetail();
}
/* PC対応：スクロール領域をホイール／マウスドラッグでも動かせるようにする共通処理。
   タッチはブラウザ標準のスクロールに任せ、ドラッグ直後のクリック（曲選択）は抑止する */
function pwDragScroll(el, axis) {
  if (!el || el.__pwDragScroll) return;
  el.__pwDragScroll = true;
  var horizontal = (axis === 'x');
  el.addEventListener('wheel', function (e) {
    var d = horizontal ? (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) : e.deltaY;
    if (e.deltaMode === 1) d *= 16; /* Firefox の行単位を px に換算 */
    if (!d) return;
    var before = horizontal ? el.scrollLeft : el.scrollTop;
    if (horizontal) el.scrollLeft = before + d; else el.scrollTop = before + d;
    if ((horizontal ? el.scrollLeft : el.scrollTop) !== before) e.preventDefault();
  }, { passive: false });
  var drag = null;
  el.addEventListener('pointerdown', function (e) {
    /* v132: 新しい押下が来たら前回ドラッグのクリック抑止は解除する。
       抑止は「そのドラッグ自身に続く click」だけが対象で、ドラッグ直後に
       行われた別ジェスチャの正規タップまで巻き込んではならない */
    el.__pwSuppressClickAt = 0;
    if (e.pointerType === 'touch' || e.button) return;
    drag = { pos: horizontal ? e.clientX : e.clientY, scroll: horizontal ? el.scrollLeft : el.scrollTop, moved: 0 };
  });
  window.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var delta = (horizontal ? e.clientX : e.clientY) - drag.pos;
    if (Math.abs(delta) > 3) drag.moved = Math.abs(delta);
    if (drag.moved) { if (horizontal) el.scrollLeft = drag.scroll - delta; else el.scrollTop = drag.scroll - delta; }
  });
  window.addEventListener('pointerup', function () {
    if (drag && drag.moved > 6) { el.__pwDraggedAt = Date.now(); el.__pwSuppressClickAt = Date.now(); }
    drag = null;
  });
  el.addEventListener('click', function (e) {
    /* 抑止は一回限り（消費したら解除）。pointerdown でも解除されるため、
       ドラッグの click が来なかった場合に次のタップを巻き込まない */
    if (el.__pwSuppressClickAt && Date.now() - el.__pwSuppressClickAt < 1000) { el.__pwSuppressClickAt = 0; e.preventDefault(); e.stopPropagation(); }
  }, true);
}
/* 選曲の横送りは taiko_select.js がタッチ・マウスを共通処理する。 */
pwDragScroll($('genreTabs'), 'x');
pwDragScroll($('diffSeg'), 'x'); /* v120 追加4: 難易度スライドもドラッグ対応＋クリック誤発防止 */

/* ================================================================
   v132: 難易度ピルのタップ取りこぼし対策
   （2026-11-22 otaku01 報告「かんたんを選んでもふつうで始まることがある」）
   ----------------------------------------------------------------
   根本原因: #diffSeg は横スライド（ドラッグスクロール）可能な行で、
   難易度選択はピルの click イベント一本頼みだった。タップの瞬間に
   ポインタが 6px 超滑ると pwDragScroll が「ドラッグ後のクリック」と
   みなして直後の click を capture 段階で抑止し、加えてスクロールで
   ピル自体が指の下からずれて click の対象からも外れるため、setDiff が
   一度も呼ばれず selDiff が既定値 'normal'（ふつう）のまま残る。
   滑った時だけ壊れる間欠性と一致し、既定曲「まつり太鼓」は曲タイルを
   踏まずに始められるため症状がこの曲で目立った。
   対策: pointerdown で押したピルを記録し、pointerup 時点の移動量が
   タップ範囲（24px 以内）なら click を待たずその場で選択を確定する。
   本物のスライド（24px 超）は従来どおり選択しない。確定済みタップに
   続く click は二重適用しない（キーボード／プログラムからの click は
   pointerdown を経ないため、従来の click ハンドラがそのまま効く）。
   ================================================================ */
var diffTapPending = null; /* {d, x, y} pointerdown 中の難易度ピル候補 */
var diffTapCommitted = null; /* {d, t} pointerup で確定済みのタップ */
(function initDiffTapCommit() {
  var seg = $('diffSeg');
  if (!seg) return;
  function pillDiff(e) {
    var t = e && e.target;
    var b = t && t.closest ? t.closest('button[data-d]') : null;
    return b && b.dataset && b.dataset.d ? b.dataset.d : null;
  }
  seg.addEventListener('pointerdown', function (e) {
    var d = pillDiff(e);
    diffTapPending = d ? { d: d, x: e.clientX || 0, y: e.clientY || 0 } : null;
  });
  seg.addEventListener('pointerup', function (e) {
    var p = diffTapPending; diffTapPending = null;
    if (!p) return;
    var dx = (e.clientX || 0) - p.x, dy = (e.clientY || 0) - p.y;
    if (dx * dx + dy * dy > 24 * 24) return; /* スライド操作では選択しない */
    diffTapCommitted = { d: p.d, t: Date.now() };
    ensureAudio(); setDiff(p.d); blip();
  });
  seg.addEventListener('pointercancel', function () { diffTapPending = null; });
})();

/* ================================================================
   v120: 譜面エディタ／カスタム譜面／公式譜面の承認置き換え
   ----------------------------------------------------------------
   - カスタム譜面: localStorage キー taiko_custom_charts_v1
     {songId: {diff: {notes: [[step, 'don'|'katsu'], ...], updatedAt}}}
     （素キーなので account.js の既存同期にそのまま乗る）
   - 公式の置き換え: Firestore official_charts/{songId__diff} を
     PWAccount.fetchOfficialCharts() で取得し、taiko_official_cache_v1 に
     キャッシュ。取得できない時はキャッシュ、それも無ければ内蔵の
     承認譜面（BUILTIN_OFFICIAL）、最後に自動生成。
   - 演奏時の解決順: テストプレイ > （ソロ＆カスタム選択時）カスタム >
     承認譜面 > 自動生成。対戦は常に公式側（承認譜面 or 生成）。
   - エディタの入口はユーザー名 unko のログイン時のみ表示する。
   ================================================================ */
var CUSTOM_CHARTS_KEY = 'taiko_custom_charts_v1';
var OFFICIAL_CACHE_KEY = 'taiko_official_cache_v1';
var chartSrcSel = {}; /* {songId__diff: 'official'|'custom'} 画面上の選択（保存しない） */
var officialMap = null; /* {key: {notes, fromName, approvedAt}} / null=未取得 */
/* 内蔵公式譜面 BUILTIN_OFFICIAL は taiko_data.js へ切り出し済み */
var BUILTIN_OFFICIAL = window.__PW_TAIKO_BUILTIN_OFFICIAL__;
var edTestData = null; /* {notes, startPos} テストプレイ中の譜面。リスタートでも差し替わらないよう消費せず、テストセッション中（edSession がある間）は保持し、セッション終了時に edSession と一緒に破棄する。startPos はテストプレイ開始時にエディタで見ていた位置（＝テスト開始地点、秒） */
var testRestartPos = null; /* テストプレイ専用やり直し（初めから／開始地点から）で次回 startSong にだけ使う開始位置（秒）。playStartPos を決めた時点で消費して null に戻す */
var testPlayActive = false;
var customPlayActive = false; /* v122: カスタム譜面で演奏中（公式記録にしない） */
var resultFromTest = false; /* v122: 直前のリザルトがエディタのテストプレイか */
var edSession = null; /* v122: テストプレイ前のエディタ状態スナップショット（戻る用） */
function chartKey(songId, diff) { return songId + '__' + diff; }
function loadCustomCharts() { return loadJsonKey(CUSTOM_CHARTS_KEY, {}); }
function customEntry(songId, diff) { var all = loadCustomCharts(); return (all[songId] && all[songId][diff]) || null; }
function hasCustomChart(songId, diff) { return !!customEntry(songId, diff); }
function saveCustomEntry(songId, diff, notes) {
  var all = loadCustomCharts();
  if (!all[songId]) all[songId] = {};
  all[songId][diff] = { notes: notes, updatedAt: Date.now() };
  try {
    localStorage.setItem(CUSTOM_CHARTS_KEY, JSON.stringify(all));
    return true;
  } catch (e) { return false; }
}
function deleteCustomEntry(songId, diff) {
  var all = loadCustomCharts();
  if (all[songId]) { delete all[songId][diff]; if (!Object.keys(all[songId]).length) delete all[songId]; }
  saveJsonKey(CUSTOM_CHARTS_KEY, all);
}
function chartSrcFor(songId, diff) { return chartSrcSel[chartKey(songId, diff)] === 'custom' ? 'custom' : 'official'; }
function setChartSrc(songId, diff, src) { chartSrcSel[chartKey(songId, diff)] = src; }
function officialEntry(songId, diff) {
  var k = chartKey(songId, diff);
  if (officialMap && officialMap[k]) return officialMap[k];
  return BUILTIN_OFFICIAL[k] || null;
}
function stepsFromChart(chartArr) {
  return chartArr.map(function (n) { return [n.step, n.type]; }).sort(function (a, b) { return a[0] - b[0]; });
}
/* ステップ列 → 演奏用ノーツ列（カスタム／承認／テストプレイ等の
   ユーザー作成譜面専用経路）。
   時刻はグリッド通り厳密に t = gridTime(step) とする（単一グリッド曲では
   offset + step*stepDur と同一。stepDelta は掛けない）。delta は「自動生成
   譜面のノーツを実オンセットへ寄せる」ための生成側専用の補正で、場所ごとに
   ±80ms 級で揺れる。これをユーザー譜面にも掛けると、エディタで等間隔に
   置いたノーツが演奏では場所によって詰まったり開いたり（32分間隔では
   順序が入れ替わる級）してしまうため、WYSIWYG（エディタで見た間隔＝
   流れる間隔）を優先し、グリッド一貫性で統一する。
   グリッド自体は offset（全曲一様の位相補正）で曲に合っている。
   生成譜面も v145 からは32分グリッドへスナップしグリッド時刻で置くため、
   ユーザー譜面・生成譜面とも時刻はグリッド通りで統一されている */
function notesFromSteps(song, arr) {
  var d = buildSongData(song);
  var out = (arr || []).map(function (p) {
    var step = +p[0];
    var t = song.real ? gridTime(song, step) : (step * d.stepDur);
    return { step: step, t: t, type: p[1] === 'katsu' ? 'katsu' : 'don', judged: 0, res: null };
  });
  out.sort(function (a, b) { return (a.t - b.t) || (a.step - b.step); });
  return out;
}
function resolvePlayChart(song, diff) {
  if (mode === 'solo' && chartSrcFor(song.id, diff) === 'custom') {
    var ce = customEntry(song.id, diff);
    if (ce) return notesFromSteps(song, ce.notes);
  }
  var oe = officialEntry(song.id, diff);
  if (oe) return notesFromSteps(song, oe.notes);
  return buildChart(song, diff);
}
function refreshOfficialCharts() {
  if (!window.PWAccount || !PWAccount.fetchOfficialCharts) return;
  PWAccount.fetchOfficialCharts().then(function (map) {
    if (map) {
      officialMap = map;
      _lvMemo = {}; /* 公式譜面が差し替わったらレベルも追随させる */
      LV_REF = null;
      try { localStorage.setItem(OFFICIAL_CACHE_KEY, JSON.stringify(map)); } catch (e) {}
      renderSongList();
    }
  }).catch(function () {});
}
(function initOfficialCache() {
  try {
    var c = JSON.parse(localStorage.getItem(OFFICIAL_CACHE_KEY) || 'null');
    if (c && typeof c === 'object') officialMap = c;
  } catch (e) {}
})();
refreshOfficialCharts();

/* ---- エディタ解放ゲート（ユーザー名 unko のみ） ---- */
function isEditorUser() {
  try {
    var u = window.PWAccount && PWAccount.user();
    return !!u && String(u.username || '').toLowerCase() === 'unko';
  } catch (e) { return false; }
}
function refreshEditorGate() {
  var b = $('editorBtn');
  if (b) b.classList.toggle('hidden', !isEditorUser());
}
if (window.PWAccount && PWAccount.onGateChange) PWAccount.onGateChange(function () { refreshEditorGate(); refreshOfficialCharts(); renderSongList(); });
refreshEditorGate();

/* ---- 限定曲ゲート：「おっぱい子ちゃん」は god / unko のみに表示 ---- */
function canSeeOppai() {
  try {
    var u = window.PWAccount && PWAccount.user();
    var n = u ? String(u.username || '').toLowerCase() : '';
    return n === 'god' || n === 'unko';
  } catch (e) { return false; }
}
function songVisible(s) { return !s || s.id !== 'oppaiko' || canSeeOppai(); }

/* ---- 難易度スライド（追加4）：ピル行を描き、選択中を中央へ寄せる ---- */
function renderDiffSeg() {
  var seg = $('diffSeg');
  if (!seg) return;
  var s = songById(selSong);
  var cm = loadClearMap(); /* FC／全良の目印用 */
  seg.innerHTML = DIFF_KEYS.map(function (df) {
    var locked = df === 'ura' && !isUraUnlocked(s.id);
    var cls = (df === selDiff ? 'on' : '') + (locked ? ' locked' : '');
    var ce = cm[stampKey(s.id, df)];
    var mk = (!locked && ce) ? (ce.p ? ' <span class="dmk pf">全良</span>' : (ce.f ? ' <span class="dmk">FC</span>' : '')) : '';
    var lv = locked ? '🔒 おにA以上で解放' : 'Lv' + diffLevel(s, df) + mk + pillStarRows(diffLevel(s, df));
    return '<button type="button" data-d="' + df + '"' + (cls ? ' class="' + cls.trim() + '"' : '') + '>' + DIFFS[df].label + '<span class="lv">' + lv + '</span></button>';
  }).join('');
  seg.querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () {
      /* v132: pointerup で確定済みのタップは二重適用しない */
      if (diffTapCommitted && diffTapCommitted.d === b.dataset.d && Date.now() - diffTapCommitted.t < 600) { diffTapCommitted = null; return; }
      ensureAudio(); setDiff(b.dataset.d); blip();
    });
  });
  seg.querySelectorAll('button').forEach(function (b) {
    b.setAttribute('aria-pressed', String(b.classList.contains('on')));
    if (b.classList.contains('locked')) b.querySelector('.lv').textContent = '未解放';
  });
  var on = seg.querySelector('button.on');
  if (on && seg.scrollWidth > seg.clientWidth) {
    var target = on.offsetLeft - (seg.clientWidth - on.clientWidth) / 2;
    seg.scrollLeft = Math.max(0, target);
  }
}

/* ---------------- 譜面エディタ本体（マリオメーカー式） ---------------- */
var ed = null; /* {songId, diff, notes:[[step,type]], tool, snap, cellW, undo:[], redo:[], sel:{step}|null, dirty} */
var edPlay = { playing: false, time: 0, raf: 0, timer: null, fromStep: 0, t0: 0, nextStep: 0, follow: true, followSL: 0, seNotes: null, seIdx: 0, startSL: null }; /* startSL: 再生を始めた時の表示位置（停止時に戻るため） */
var edPlayPan = null; /* 再生中のキャンバスドラッグ（パン）候補 {x, sl, moved} */
var edSeCount = { don: 0, katsu: 0 }; /* エディタのプレビュー/テストプレイで鳴らした打撃SE数（検証用） */
var ED_ZOOMS = [10, 16, 24, 36, 44, 64, 88, 128, 176];
var ED_FINEST = 0.25; /* 64分音符 */
function edSong() { return songById(ed.songId); }
function edData() { return buildSongData(edSong()); }
function edTotalSteps() { return edData().totalSteps + 16; }
function edLoadChart() {
  var ce = customEntry(ed.songId, ed.diff);
  ed.custom = !!ce;
  if (ce) ed.notes = ce.notes.map(function (p) { return [+p[0], p[1] === 'katsu' ? 'katsu' : 'don']; });
  else {
    var oe = officialEntry(ed.songId, ed.diff);
    if (oe) ed.notes = oe.notes.map(function (p) { return [+p[0], p[1] === 'katsu' ? 'katsu' : 'don']; });
    else ed.notes = stepsFromChart(buildChart(edSong(), ed.diff));
  }
  ed.undo = []; ed.redo = []; ed.sel = null; ed.dirty = false;
  edSelectFineGrid();
}
function edSelectFineGrid() {
  if (ed.notes.some(function (n) { return n[0] % .5 !== 0; })) {
    ed.snap = ED_FINEST;
    ed.cellW = 44 / ed.snap;
  }
  edSyncTools();
}
function openEditor(songId, diff) {
  if (!isEditorUser()) return;
  stopPreview();
  if (playing) stopSong(true);
  edStopPlayback();
  var sid = songId || selSong;
  var df = diff || selDiff;
  if (df === 'ura' && !isUraUnlocked(sid)) df = 'oni';
  ed = { songId: sid, diff: df, notes: [], tool: 'don', snap: 1, cellW: 16, undo: [], redo: [], sel: null, dirty: false };
  edLoadChart();
  edSyncUi();
  $('editorPanel').classList.remove('hidden');
  var w = $('edStageWrap');
  if (w) w.scrollLeft = 0;
  edRender();
}
/* エディタの選択UI（曲・難易度セレクト／パレット／スナップ／ズーム表示）を ed に同期する */
function edSyncUi() {
  if (!ed) return;
  $('edSongSel').innerHTML = SONGS.map(function (s) { return '<option value="' + s.id + '"' + (s.id === ed.songId ? ' selected' : '') + '>' + s.emo + ' ' + s.title + '</option>'; }).join('');
  $('edDiffSel').innerHTML = DIFF_KEYS.map(function (k) { return '<option value="' + k + '"' + (k === ed.diff ? ' selected' : '') + '>' + DIFFS[k].label + '</option>'; }).join('');
  edSyncTools();
  setEdSeVol(edSeVol, false);
}
function edSyncTools() {
  document.querySelectorAll('.edPal,.edSnap').forEach(function (b) {
    var active = b.dataset.tool ? b.dataset.tool === ed.tool : +b.dataset.snap === ed.snap;
    b.classList.toggle('on', active);
    b.setAttribute('aria-pressed', String(active));
  });
}
function closeEditor() {
  edStopPlayback();
  $('editorPanel').classList.add('hidden');
  ed = null;
  renderSongList();
}
/* v122: エディタを終了する導線。未保存の変更がある場合は2段階で確認する */
var edExitArmed = false;
function requestCloseEditor() {
  if (!ed) { closeEditor(); return; }
  if (ed.dirty && !edExitArmed) {
    edExitArmed = true;
    toast('未保存の変更があります。もう一度押すと終了します');
    var b = $('edExitBtn');
    if (b) b.textContent = '終了？';
    setTimeout(function () {
      edExitArmed = false;
      var b2 = $('edExitBtn');
      if (b2) b2.textContent = '終了';
    }, 3500);
    return;
  }
  edExitArmed = false;
  var b3 = $('edExitBtn');
  if (b3) b3.textContent = '終了';
  closeEditor();
}
/* v122: テストプレイ終了後にエディタへ戻る（曲・難易度・ノーツ・スクロール位置を復元） */
function returnToEditor() {
  if (!edSession) return;
  var s = edSession;
  edSession = null;
  edTestData = null;
  resultFromTest = false;
  stopSong(false);
  var p = $('resultPanel');
  if (p) p.classList.add('hidden');
  wrapEl.classList.remove('playing');
  wrapEl.classList.remove('ingame');
  resetStage();
  ed = { songId: s.songId, diff: s.diff, notes: s.notes.map(function (p2) { return [+p2[0], p2[1]]; }), tool: s.tool, snap: s.snap, cellW: s.cellW, undo: [], redo: [], sel: null, dirty: s.dirty };
  edSyncUi();
  ed.custom = !!customEntry(ed.songId, ed.diff);
  $('editorPanel').classList.remove('hidden');
  edRender();
  var w = $('edStageWrap');
  if (w) w.scrollLeft = s.scrollLeft || 0;
  edRender();
}
/* 保存単位は従来通り16分を1とする。グリッドの最初のマスの中央が時刻0。
   ノーツ・波形・再生カーソル・タップに共通の原点を使う。 */
function edOrigin() { return ed.snap * ed.cellW / 2; }
function edStepAtLeft(wrap) { return Math.max(0, Math.floor(wrap.scrollLeft / ed.cellW / ed.snap) * ed.snap); }
function edLaneHeight(h) { return Math.min(90, Math.max(44, h - 80)); }
function edRender() {
  if (!ed) return;
  var wrap = $('edStageWrap'), inner = $('edStageInner'), cv = $('edCanvas');
  var song = edSong(), d = edData(), total = edTotalSteps();
  var W = wrap.clientWidth, H = wrap.clientHeight;
  if (!W || !H) return;
  inner.style.width = Math.ceil(total * ed.cellW) + 'px';
  var off = wrap.scrollLeft;
  var dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  var x = cv.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  var laneY = Math.round(H / 2), laneH = edLaneHeight(H);
  var top = laneY - laneH / 2, bottom = top + laneH;
  var st0 = Math.max(0, Math.floor(off / ed.cellW) - 1);
  var st1 = Math.min(total, Math.ceil((off + W) / ed.cellW) + 1);
  function at(step) { return step * ed.cellW + edOrigin() - off; }
  x.fillStyle = '#0d1320'; x.fillRect(0, 0, W, H);
  if (song.real && song.chorus) {
    x.fillStyle = '#fbc05015';
    song.chorus.forEach(function (sg) {
      var a = at(gridStepAt(song, sg[0])), b = at(gridStepAt(song, sg[1]));
      if (b > 0 && a < W) x.fillRect(a, 0, b - a, H);
    });
  }
  x.fillStyle = '#ffffff0d'; x.fillRect(0, top, W, laneH);
  var cell = ed.cellW * ed.snap;
  for (var step = st0; step < st1; step += ed.snap) {
    var gx = step * ed.cellW - off;
    if (gx < -2 || gx >= W) continue;
    x.fillStyle = step % 4 === 0 ? '#7dbbffac' : step % 1 === 0 ? '#92b3dc68' : '#92b3dc30';
    x.fillRect(gx, top, step % 4 === 0 ? 2 : 1, laneH);
    if (step % 4 === 0) {
      x.fillStyle = '#bfccde'; x.font = '11px system-ui';
      x.fillText(String(Math.floor(step / 16) + 1) + '.' + (step / 4 % 4 + 1), gx + 4, top - 7);
    }
    if (step % 1 === 0 && song.real) {
      var v = onsetStr(song, step);
      if (v > 0) {
        x.fillStyle = '#7199d283';
        x.fillRect(gx + 1, bottom + 1, ed.cellW - 2, Math.min(42, bottom - laneY, H - bottom - 22) * v / 9);
      }
    }
  }
  x.fillStyle = '#9aafc9'; x.font = '11px system-ui'; x.textAlign = 'center';
  x.fillText('‹  左右にスライド  ›', W / 2, H - 8);
  x.textAlign = 'left';
  if (!off) { x.fillStyle = '#82e6bc'; x.fillText('はじめ', 10, H - 8); }
  if (wrap.scrollWidth - W - off < 1) { x.fillStyle = '#ffae90'; x.fillText('おわり', W - 44, H - 8); }
  var R = Math.min(17, cell * .39);
  ed.notes.forEach(function (p) {
    var cx = at(p[0]);
    if (cx < -R || cx > W + R) return;
    x.beginPath(); x.arc(cx, laneY, R, 0, Math.PI * 2);
    x.fillStyle = p[1] === 'katsu' ? '#5ea0ff' : '#ff6656'; x.fill();
    if (R >= 5) {
      x.lineWidth = Math.min(2, R * .18); x.strokeStyle = '#ffffffde'; x.stroke();
      x.beginPath(); x.arc(cx, laneY, R * .38, 0, Math.PI * 2); x.fillStyle = '#ffffffe6'; x.fill();
    }
    if (ed.sel && Math.abs(ed.sel.step - p[0]) < 1e-9) {
      x.beginPath(); x.arc(cx, laneY, R + 3, 0, Math.PI * 2); x.lineWidth = 2; x.strokeStyle = '#ffd873'; x.stroke();
    }
  });
  if (edPlay.playing || edPlay.time > 0) {
    var px = at(song.real ? gridStepAt(song, edPlay.time) : (edPlay.time / d.stepDur));
    x.fillStyle = '#ffda72'; x.fillRect(px - 1, 0, 2, H);
  }
  $('edInfo').textContent = ed.notes.length + '音 ・ ' + (ed.custom ? 'カスタム' : '公式') + (ed.dirty ? ' ・ 未保存' : '');
  edUploadBtnRefresh();
  $('edUndoBtn').disabled = !ed.undo.length;
  $('edRedoBtn').disabled = !ed.redo.length;
  $('edZoomOut').disabled = ed.cellW <= ED_ZOOMS[0];
  $('edZoomIn').disabled = ed.cellW >= ED_ZOOMS[ED_ZOOMS.length - 1];
  $('edZoomVal').textContent = ed.cellW;
  $('edPlayBtn').textContent = edPlay.playing ? 'Ⅱ 停止' : '▶ 再生';
  var fb = $('edFollowBtn');
  fb.classList.toggle('hidden', !edPlay.playing);
  fb.classList.toggle('on', !!edPlay.follow);
  fb.textContent = edPlay.follow ? '追従中' : '追従する';
  edUpdateScrollBar();
}
/* スライドできる範囲の可視化：#edScrollTrack 全体を譜面全体に見立て、
   サムの位置と幅で「今どの辺を・どれだけの範囲で見ているか」を示す。
   あわせて現在位置を小節数でも表示する（16ステップ＝1小節） */
function edUpdateScrollBar() {
  var wrap = $('edStageWrap'), thumb = $('edScrollThumb'), pos = $('edScrollPos');
  if (!wrap || !thumb || !pos) return;
  var sw = wrap.scrollWidth, cw = wrap.clientWidth, sl = wrap.scrollLeft;
  var max = Math.max(0, sw - cw);
  var track = $('edScrollTrack');
  var thumbWidth = Math.min(track.clientWidth, Math.max(26, track.clientWidth * cw / sw));
  thumb.style.width = thumbWidth + 'px';
  thumb.style.left = (max ? sl / max * (track.clientWidth - thumbWidth) : 0) + 'px';
  var totalBars = Math.max(1, Math.ceil(edTotalSteps() / 16));
  var curBar = Math.floor(edStepAtLeft(wrap) / 16) + 1;
  pos.textContent = curBar + ' / ' + totalBars + ' 小節';
  track.setAttribute('aria-valuemin','1');
  track.setAttribute('aria-valuemax',totalBars);
  track.setAttribute('aria-valuenow',curBar);
  track.setAttribute('aria-valuetext',pos.textContent);
}
/* ズーム変更：今見ている位置（ビューポート中心のステップ）を保ったまま拡縮する。
   中心ステップを旧 cellW で求めておき、新 cellW で同じ中心になるよう scrollLeft を再計算する */
function edSetZoom(nw) {
  if (!ed || nw === ed.cellW) return;
  var wrap = $('edStageWrap');
  var cw = wrap.clientWidth || 0;
  var centerStep = wrap.scrollLeft ? (wrap.scrollLeft + cw / 2) / ed.cellW : 0;
  ed.cellW = nw;
  $('edZoomVal').textContent = nw;
  edRender(); /* 先に内側の幅を新しいズームで確定させてからスクロール位置を合わせる */
  wrap.scrollLeft = Math.max(0, Math.round(centerStep * nw - cw / 2));
  edRender();
}
function edPushUndo() {
  ed.undo.push(JSON.stringify(ed.notes));
  if (ed.undo.length > 100) ed.undo.shift();
  ed.redo = [];
  ed.dirty = true;
}
function edSortNotes() { ed.notes.sort(function (a, b) { return a[0] - b[0]; }); }
function edUndo() {
  if (!ed || !ed.undo.length) return;
  ed.redo.push(JSON.stringify(ed.notes));
  ed.notes = JSON.parse(ed.undo.pop());
  ed.sel = null; ed.dirty = true;
  edRender();
}
function edRedo() {
  if (!ed || !ed.redo.length) return;
  ed.undo.push(JSON.stringify(ed.notes));
  ed.notes = JSON.parse(ed.redo.pop());
  ed.sel = null; ed.dirty = true;
  edRender();
}
function edNoteIdxNear(rawStep) {
  var best = -1, bd = ed.snap / 2;
  for (var i = 0; i < ed.notes.length; i++) {
    var dd = Math.abs(ed.notes[i][0] - rawStep);
    if (dd < bd) { bd = dd; best = i; }
  }
  return best;
}
var edDrag = null; /* {idx, origStep, moved, undoPushed} */
var edErasing = false;
var edScrollDrag = null; /* ルーラー（上部の小節番号帯）ドラッグでタイムラインを左右へ動かす */
/* 中央レーンの外ではスクロールだけを行う。 */
function edIsSlideZone(y, wrapH) {
  return Math.abs(y - wrapH / 2) > edLaneHeight(wrapH) / 2;
}
function edPointerStep(e) {
  var wrap = $('edStageWrap');
  return (e.clientX - $('edCanvas').getBoundingClientRect().left + wrap.scrollLeft - edOrigin()) / ed.cellW;
}
function edSnapStep(raw) {
  return clamp(Math.round(raw / ed.snap) * ed.snap, 0, edTotalSteps() - ed.snap);
}
function edCanvasDown(e) {
  if (!ed) return;
  e.preventDefault();
  var wrap0 = $('edStageWrap');
  var wr = wrap0.getBoundingClientRect();
  if (edIsSlideZone(e.clientY - wr.top, wrap0.clientHeight)) { /* ルーラー帯とレーン上下はスライド専用：つかんで左右へ移動 */
    edScrollDrag = { x: e.clientX, sl: wrap0.scrollLeft };
    if (edPlay.playing) edPlay.follow = false; /* 再生中でもユーザー操作を優先する */
    return;
  }
  if (edPlay.playing) {
    /* 改善3: 再生中はキャンバスのドラッグで譜面をパンできる（自動追従は切る）。
       動かさず離したタップは従来どおり再生停止として扱う */
    edPlayPan = { x: e.clientX, sl: wrap0.scrollLeft, moved: false };
    return;
  }
  var raw = edPointerStep(e);
  var idx = edNoteIdxNear(raw);
  if (ed.tool === 'erase') {
    edErasing = true;
    if (idx >= 0) { edPushUndo(); edDrag = { undoPushed: true }; ed.notes.splice(idx, 1); ed.sel = null; edRender(); }
    return;
  }
  if (ed.tool === 'select') {
    /* 改善2: 選択モードはノーツの選択と移動だけ。空きマスでは何も置かない */
    if (idx >= 0) {
      ed.sel = { step: ed.notes[idx][0] };
      edDrag = { idx: idx, origStep: ed.notes[idx][0], moved: false, undoPushed: false };
    } else {
      ed.sel = null;
    }
    edRender();
    return;
  }
  /* 改善2: 追加モード（ドン/カツ）は空きマスにだけ置く。
     既存ノーツをタップしても選択・移動はしない */
  var step = edSnapStep(raw);
  edDrag = { paint: true, type: ed.tool, lastStep: step, undoPushed: false };
  if (!ed.notes.some(function (n) { return Math.abs(n[0] - step) < 1e-9; })) {
    edPushUndo();
    edDrag.undoPushed = true;
    ed.notes.push([step, ed.tool]);
    edSortNotes();
  }
  edRender();
}
function edCanvasMove(e) {
  if (!ed) return;
  if (edScrollDrag) {
    $('edStageWrap').scrollLeft = edScrollDrag.sl - (e.clientX - edScrollDrag.x);
    return;
  }
  if (edPlayPan) {
    var pdx = e.clientX - edPlayPan.x;
    if (Math.abs(pdx) > 6) { edPlayPan.moved = true; edPlay.follow = false; }
    if (edPlayPan.moved) $('edStageWrap').scrollLeft = edPlayPan.sl - pdx;
    return;
  }
  var raw = edPointerStep(e);
  if (edErasing) {
    var idx = edNoteIdxNear(raw);
    if (idx >= 0) {
      if (!edDrag || !edDrag.undoPushed) { edPushUndo(); edDrag = { undoPushed: true }; }
      ed.notes.splice(idx, 1);
      edRender();
    }
    return;
  }
  if (!edDrag) return;
  if (edDrag.paint) {
    /* 改善2: 追加モードのドラッグ＝なぞったマスへ連続配置（1ストローク=1アンドゥ）。
       既存ノーツのあるマスは上書きしない */
    var pstep = edSnapStep(raw);
    if (pstep !== edDrag.lastStep) {
      var dir = pstep > edDrag.lastStep ? 1 : -1;
      var cur = edDrag.lastStep;
      var guard = 0;
      while (cur !== pstep && guard < 96) {
        cur += dir * ed.snap;
        guard++;
        var cs = cur;
        if (!ed.notes.some(function (n) { return Math.abs(n[0] - cs) < 1e-9; })) {
          if (!edDrag.undoPushed) { edPushUndo(); edDrag.undoPushed = true; }
          ed.notes.push([cs, edDrag.type]);
        }
        if ((dir > 0 && cur >= pstep) || (dir < 0 && cur <= pstep)) break;
      }
      edDrag.lastStep = pstep;
      edSortNotes();
      edRender();
    }
    return;
  }
  var step = edSnapStep(raw);
  if (ed.notes[edDrag.idx] && step !== ed.notes[edDrag.idx][0]) {
    if (!edDrag.undoPushed) { edPushUndo(); edDrag.undoPushed = true; }
    edDrag.moved = true;
    /* 移動先に既にノーツがあれば重ねず、そのノーツを消してから動かす */
    var cur = ed.notes[edDrag.idx];
    if (!cur) return;
    for (var i = ed.notes.length - 1; i >= 0; i--) {
      if (i !== edDrag.idx && Math.abs(ed.notes[i][0] - step) < 1e-9) ed.notes.splice(i, 1);
    }
    if (edDrag.idx >= ed.notes.length) edDrag.idx = ed.notes.indexOf(cur);
    cur[0] = step;
    ed.sel = { step: step };
    edSortNotes();
    edDrag.idx = ed.notes.indexOf(cur);
    edRender();
  }
}
function edCanvasUp() {
  if (edPlayPan) {
    var panMoved = edPlayPan.moved;
    edPlayPan = null;
    if (!panMoved) edStopPlayback(); /* 再生中のタップ（動かさず離す）は従来どおり停止 */
  }
  edDrag = null;
  edErasing = false;
  edScrollDrag = null;
}
/* ---- エディタ内プレビュー再生（記録には一切触れない） ---- */
function edPlayStart() {
  if (!ed) return;
  ensureAudio();
  var song = edSong(), d = edData();
  var wrap = $('edStageWrap');
  var startStep = edStepAtLeft(wrap);
  edPlay.fromStep = startStep;
  edPlay.startSL = wrap.scrollLeft; /* 停止した時に「再生を始めたフレーム」へ戻すため記録 */
  /* 改善1: プレビューでもノーツが判定位置に来たら打撃SEを鳴らす。
     時刻換算は演奏用ノーツ生成（notesFromSteps）と同一経路を通す */
  edSeCount = { don: 0, katsu: 0 };
  edPlay.follow = true;
  edPlay.followSL = wrap.scrollLeft;
  var startTime = song.real ? gridTime(song, startStep) : (startStep * d.stepDur);
  edPlay.seNotes = notesFromSteps(song, ed.notes).map(function (n) { return { t: n.t, type: n.type }; });
  edPlay.seIdx = 0;
  while (edPlay.seIdx < edPlay.seNotes.length && edPlay.seNotes[edPlay.seIdx].t < startTime) edPlay.seIdx++;
  edPlay.time = startTime;
  if (song.real) {
    ensureRealAudio(song);
    var begin = function () {
      if (!ed) return;
      var r = realAudio[song.id];
      if (!r || !r.el) return;
      try {
        r.el.currentTime = gridTime(song, startStep);
        var p = r.el.play();
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
      edPlay.playing = true;
      edPlay.raf = requestAnimationFrame(edPlayTick);
      edRender();
    };
    if (realState(song) === 'ready') begin();
    else {
      toast('音源を読み込んでいます…');
      var iv = setInterval(function () {
        if (!ed) { clearInterval(iv); return; }
        if (realState(song) === 'ready') { clearInterval(iv); begin(); }
      }, 200);
    }
  } else {
    if (!AC) { toast('音が出せませんでした'); return; }
    edPlay.playing = true;
    edPlay.t0 = AC.currentTime + 0.06;
    edPlay.nextStep = startStep;
    edPlay.timer = setInterval(edSynthTick, 25);
    edPlay.raf = requestAnimationFrame(edPlayTick);
    edRender();
  }
}
function edSynthTick() {
  if (!edPlay.playing || !ed) return;
  var song = edSong(), d = edData();
  var ahead = AC.currentTime + 0.15;
  while (edPlay.nextStep < d.totalSteps) {
    var when = edPlay.t0 + (edPlay.nextStep - edPlay.fromStep) * d.stepDur;
    if (when > ahead) break;
    scheduleStep(song, d, edPlay.nextStep, Math.max(when, AC.currentTime - 0.05));
    edPlay.nextStep++;
  }
  if (edPlay.nextStep >= d.totalSteps && AC.currentTime > edPlay.t0 + (d.totalSteps - edPlay.fromStep) * d.stepDur + 0.3) edStopPlayback(true); /* 自然終了：位置は戻さない */
}
function edPlayTick() {
  if (!ed || !edPlay.playing) return;
  var song = edSong(), d = edData();
  if (song.real) {
    var r = realAudio[song.id];
    edPlay.time = r && r.el ? r.el.currentTime : 0;
    if (r && r.el && r.el.ended) { edStopPlayback(true); return; } /* 自然終了：位置は戻さない */
  } else {
    edPlay.time = edPlay.fromStep * d.stepDur + Math.max(0, AC.currentTime - edPlay.t0);
  }
  /* 改善1: 判定位置を通過したノーツの打撃SE（通常演奏と同じセット・音量経路） */
  if (edPlay.seNotes) {
    while (edPlay.seIdx < edPlay.seNotes.length && edPlay.seNotes[edPlay.seIdx].t <= edPlay.time) {
      var sn = edPlay.seNotes[edPlay.seIdx++];
      playHit(sn.type);
      edSeCount[sn.type]++;
    }
  }
  edRender();
  /* 改善3: 自動追従は follow の時だけ。ユーザーがスクロールしたら勝手に戻さない */
  if (edPlay.follow) {
    var wrap = $('edStageWrap');
    var px = (song.real ? gridStepAt(song, edPlay.time) : (edPlay.time / d.stepDur)) * ed.cellW + edOrigin();
    if (px < wrap.scrollLeft || px > wrap.scrollLeft + wrap.clientWidth - 60) {
      wrap.scrollLeft = Math.max(0, px - 40);
      edPlay.followSL = wrap.scrollLeft;
    }
  }
  edPlay.raf = requestAnimationFrame(edPlayTick);
}
/* fromEnd=true は「最後まで再生し終わった」自然終了。その場合は表示位置を戻さない。
   ユーザー操作で止めた時は、再生を始めたフレーム（startSL）へ表示を戻す */
function edStopPlayback(fromEnd) {
  edPlayPan = null;
  var restoreSL = (!fromEnd && ed && edPlay.startSL != null) ? edPlay.startSL : null;
  if (edPlay.timer) { clearInterval(edPlay.timer); edPlay.timer = null; }
  if (edPlay.raf) cancelAnimationFrame(edPlay.raf);
  if (edPlay.playing && ed) {
    var song = edSong();
    if (song.real) {
      var r = realAudio[song.id];
      if (r && r.el) { try { r.el.pause(); } catch (e) {} }
    }
  }
  edPlay.playing = false;
  edPlay.time = 0;
  edPlay.startSL = null;
  if (restoreSL != null) { var w = $('edStageWrap'); if (w) w.scrollLeft = restoreSL; }
  if (ed) edRender();
}
/* ---- テストプレイ（練習モードと同じ記録抑制の経路） ---- */
function edTestPlay() {
  if (!ed) return;
  edStopPlayback();
  var song = edSong(), d = edData();
  var wrap = $('edStageWrap');
  var startStep = edStepAtLeft(wrap);
  edTestData = {
    notes: ed.notes.map(function (p) { return [+p[0], p[1]]; }),
    startPos: song.real ? gridTime(song, startStep) : startStep * d.stepDur
  };
  /* v122: 終了後にエディタへ戻れるよう、状態をスナップショットしておく */
  edSession = {
    songId: ed.songId, diff: ed.diff,
    notes: ed.notes.map(function (p) { return [+p[0], p[1]]; }),
    tool: ed.tool, snap: ed.snap, cellW: ed.cellW, dirty: ed.dirty,
    scrollLeft: wrap.scrollLeft || 0
  };
  var sid = ed.songId, df = ed.diff;
  $('editorPanel').classList.add('hidden');
  ed = null;
  mode = 'solo';
  selSong = sid; selDiff = df;
  renderSongList();
  startSong();
}
/* ---- 保存／アップロード／公式に戻す／書き出し・読み込み ---- */
function edSave() {
  if (!ed) return;
  if (!saveCustomEntry(ed.songId, ed.diff, ed.notes)) {
    toast('保存できませんでした。端末の空き容量をご確認ください。');
    return;
  }
  ed.custom = true;
  setChartSrc(ed.songId, ed.diff, 'custom');
  ed.dirty = false;
  toast('💾 カスタム譜面として保存しました');
  edRender();
}
/* v122 追加指示: アップロードも誤タップ防止のため、押したら即送信せず
   対象（曲・難易度・ノーツ数）を表示して確認を挟む */
function edUpload() {
  if (!ed) return;
  if (!window.PWAccount || !PWAccount.user()) { toast('アップロードにはログインが必要です'); return; }
  if (!PWAccount.submitChartSubmission) { toast('アップロードできませんでした'); return; }
  var song = edSong();
  $('edUploadBody').textContent = '「' + song.title + '」（' + DIFFS[ed.diff].label + '）の譜面・' + ed.notes.length + '音をアップロードしますか？';
  $('edUploadModal').classList.remove('hidden');
}
/* v132: 送信済み表示（アップロードボタンのラベル）の照合キー。
   送信した譜面の署名と現在の譜面が一致する間だけ「送信済み」を出す */
var edUploadDoneKey = null;
function edNotesSig() {
  if (!ed) return '';
  var h = 0;
  for (var i = 0; i < ed.notes.length; i++) { var p = ed.notes[i]; h = ((h * 31) + Math.round((+p[0] || 0) * 10) + (p[1] === 'katsu' ? 1 : 0)) >>> 0; }
  return ed.songId + '|' + ed.diff + '|' + ed.notes.length + '|' + h;
}
function edUploadBtnRefresh() {
  var b = $('edUploadBtn');
  if (!b) return;
  b.textContent = (ed && edUploadDoneKey && edUploadDoneKey === edNotesSig()) ? '承認待ち' : '承認を依頼';
}
/* v132: 送信の成否を握り潰さない（2026-11-23「アップロードしたのに
   承認欄が0件」への対応）。旧実装は「送信する」を押した瞬間にモーダルを
   閉じ、結果は2.6秒のトーストだけだったため、失敗（firestore/
   invalid-argument 等）に気付けなかった。新実装は結果が確定するまで
   モーダルを閉じず、失敗時は理由をモーダル内に残して再送できるように
   し、成功時はモーダルを閉じて成功トースト＋ボタンの「送信済み」表示で
   送信済みであることを残す。Promise の予期せぬ reject も catch する */
function edDoUpload() {
  if (!ed) return Promise.resolve(false);
  edSave();
  var song = edSong();
  var yes = $('edUploadYesBtn'), no = $('edUploadNoBtn'), body = $('edUploadBody');
  if (yes) yes.disabled = true;
  if (no) no.disabled = true;
  if (body) body.textContent = '📤 アップロードしています…';
  var fail = function (msg) {
    if (body) body.textContent = '⚠ アップロードできませんでした（' + msg + '）。通信環境を確認して、もう一度「送信する」を押してください。\n対象：「' + song.title + '」（' + DIFFS[ed.diff].label + '）・' + ed.notes.length + '音';
    if (yes) yes.disabled = false;
    if (no) no.disabled = false;
    toast('アップロードできませんでした（' + msg + '）');
    return false;
  };
  if (!window.PWAccount || !PWAccount.submitChartSubmission) return Promise.resolve(fail('送信機能が読み込まれていません'));
  var p;
  try {
    p = PWAccount.submitChartSubmission({
      songId: ed.songId, diff: ed.diff, songTitle: song.title,
      notes: ed.notes.map(function (p2) { return [+p2[0], p2[1]]; })
    });
  } catch (e) { return Promise.resolve(fail('送信処理でエラーが発生しました')); }
  return Promise.resolve(p).then(function (r) {
    if (r && r.ok) {
      edUploadDoneKey = edNotesSig();
      $('edUploadModal').classList.add('hidden');
      if (yes) yes.disabled = false;
      if (no) no.disabled = false;
      edUploadBtnRefresh();
      toast('📤 アップロードしました！承認されると公式譜面になります');
      return true;
    }
    return fail((r && r.msg) || '送信できませんでした');
  }, function () { return fail('送信処理でエラーが発生しました'); });
}
var edRevertArmed = false;
function edRevert() {
  if (!ed) return;
  var btn = $('edRevertBtn');
  if (!customEntry(ed.songId, ed.diff)) { toast('この譜面のカスタムはまだありません'); return; }
  if (!edRevertArmed) {
    edRevertArmed = true;
    toast('もう一度押すとカスタム譜面が削除されます');
    btn.textContent = '削除する？';
    setTimeout(function () { edRevertArmed = false; btn.textContent = '公式に戻す'; }, 3500);
    return;
  }
  edRevertArmed = false;
  btn.textContent = '公式に戻す';
  deleteCustomEntry(ed.songId, ed.diff);
  setChartSrc(ed.songId, ed.diff, 'official');
  edLoadChart();
  edRender();
  toast('公式譜面に戻しました（カスタムは削除されました）');
}
function edExport() {
  if (!ed) return;
  $('edIoTtl').textContent = '📋 譜面の書き出し';
  $('edIoNote').textContent = 'このテキストをコピーして保存しておくと、バックアップや共有ができます。';
  $('edIoText').value = JSON.stringify({ app: 'playweb-taiko-chart', v: 1, song: ed.songId, diff: ed.diff, notes: ed.notes.map(function (p) { return [+p[0], p[1]]; }) });
  $('edIoDoBtn').classList.add('hidden');
  $('edIoCopyBtn').classList.remove('hidden');
  $('edIoModal').classList.remove('hidden');
}
function edImportOpen() {
  if (!ed) return;
  $('edIoTtl').textContent = '📥 譜面の読み込み';
  $('edIoNote').textContent = '書き出したテキストを貼り付けて「この内容で読み込む」を押してください。今の編集内容は置き換わります（もどるで戻せます）。';
  $('edIoText').value = '';
  $('edIoDoBtn').classList.remove('hidden');
  $('edIoCopyBtn').classList.add('hidden');
  $('edIoModal').classList.remove('hidden');
}
function edImportDo() {
  if (!ed) return;
  var obj = null;
  try { obj = JSON.parse($('edIoText').value); } catch (e) {}
  if (!obj || obj.app !== 'playweb-taiko-chart' || !Array.isArray(obj.notes)) { toast('読み込めませんでした（形式が違います）'); return; }
  var notes = [];
  for (var i = 0; i < obj.notes.length; i++) {
    var p = obj.notes[i];
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || p[0] < 0) { toast('読み込めませんでした（ノーツの形式が違います）'); return; }
    notes.push([Math.round(p[0] / ED_FINEST) * ED_FINEST, p[1] === 'katsu' ? 'katsu' : 'don']);
  }
  edPushUndo();
  ed.notes = notes;
  edSortNotes();
  edSelectFineGrid();
  ed.sel = null;
  $('edIoModal').classList.add('hidden');
  edRender();
  toast('📥 読み込みました（保存ボタンで確定します）');
}
/* ---- エディタの配線 ---- */
$('editorBtn').addEventListener('click', function () { ensureAudio(); openEditor(); });
$('edClose').addEventListener('click', function () { requestCloseEditor(); });
$('edExitBtn').addEventListener('click', function () { requestCloseEditor(); });
$('edSongSel').addEventListener('change', function () {
  if (!ed) return;
  edStopPlayback();
  ed.songId = this.value;
  if (ed.diff === 'ura' && !isUraUnlocked(ed.songId)) ed.diff = 'oni';
  $('edDiffSel').value = ed.diff;
  edLoadChart();
  $('edStageWrap').scrollLeft = 0;
  edRender();
});
$('edDiffSel').addEventListener('change', function () {
  if (!ed) return;
  var v = this.value;
  if (v === 'ura' && !isUraUnlocked(ed.songId)) {
    toast('🔒 うらは「おに」をランクA以上でクリアすると解放されます');
    this.value = ed.diff;
    return;
  }
  ed.diff = v;
  edStopPlayback();
  edLoadChart();
  $('edStageWrap').scrollLeft = 0;
  edRender();
});
document.querySelectorAll('.edPal').forEach(function (b) {
  b.addEventListener('click', function () {
    if (!ed) return;
    var tool = b.dataset.tool;
    /* 改善2: 追加モード（ドン/カツ）と選択モード（えらぶ）を明確に分ける。
       選択モードでノーツ選択中にドン/カツを押した時だけ、そのノーツの色変更として扱い、
       モードは選択のまま維持する。それ以外はモード切替 */
    if (ed.tool === 'select' && ed.sel && (tool === 'don' || tool === 'katsu')) {
      var idx = edNoteIdxNear(ed.sel.step);
      if (idx >= 0 && ed.notes[idx][1] !== tool) {
        edPushUndo();
        ed.notes[idx][1] = tool;
        edRender();
      }
      return;
    }
    ed.tool = tool;
    if (tool !== 'select') ed.sel = null;
    edSyncTools();
    edRender();
  });
});
document.querySelectorAll('.edSnap').forEach(function (b) {
  b.addEventListener('click', function () {
    if (!ed) return;
    ed.snap = parseFloat(b.dataset.snap);
    edSyncTools();
    /* 最初は各マスを44pxに拡大。手動ズームで広い範囲も見渡せる。 */
    edSetZoom(44 / ed.snap);
    edRender();
  });
});
$('edZoomIn').addEventListener('click', function () {
  if (!ed) return;
  var i = ED_ZOOMS.indexOf(ed.cellW);
  if (i < ED_ZOOMS.length - 1) edSetZoom(ED_ZOOMS[i + 1]);
});
$('edZoomOut').addEventListener('click', function () {
  if (!ed) return;
  var i = ED_ZOOMS.indexOf(ed.cellW);
  if (i > 0) edSetZoom(ED_ZOOMS[i - 1]);
});
$('edUndoBtn').addEventListener('click', edUndo);
$('edRedoBtn').addEventListener('click', edRedo);
$('edPlayBtn').addEventListener('click', function () { if (edPlay.playing) edStopPlayback(); else edPlayStart(); });
$('edTestBtn').addEventListener('click', edTestPlay);
/* v157: エディタ内ドン・カツ音量スライダー（input で即反映＋保存、離した時に試聴） */
$('edSeVol').addEventListener('input', function () { setEdSeVol(parseInt(this.value, 10) / 100, true); });
$('edSeVol').addEventListener('change', function () { edSePreview(); });
$('edSaveBtn').addEventListener('click', edSave);
$('edUploadBtn').addEventListener('click', edUpload);
$('edUploadYesBtn').addEventListener('click', function () { edDoUpload(); }); /* v132: モーダルは送信結果が確定してから閉じる（edDoUpload 側で制御） */
$('edUploadNoBtn').addEventListener('click', function () { $('edUploadModal').classList.add('hidden'); });
$('edUploadModal').addEventListener('click', function (e) { if (e.target === this) this.classList.add('hidden'); });
$('edRevertBtn').addEventListener('click', edRevert);
$('edExportBtn').addEventListener('click', edExport);
$('edImportBtn').addEventListener('click', edImportOpen);
$('edIoClose').addEventListener('click', function () { $('edIoModal').classList.add('hidden'); });
$('edIoCancelBtn').addEventListener('click', function () { $('edIoModal').classList.add('hidden'); });
$('edIoDoBtn').addEventListener('click', edImportDo);
$('edIoCopyBtn').addEventListener('click', function () {
  var ta = $('edIoText');
  ta.select();
  var done = function () { toast('コピーしました'); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(done, function () { try { document.execCommand('copy'); done(); } catch (e) {} });
  else { try { document.execCommand('copy'); done(); } catch (e) {} }
});
(function wireEditorCanvas() {
  var cv = $('edCanvas');
  cv.addEventListener('pointerdown', edCanvasDown);
  window.addEventListener('pointermove', function (e) { if (edDrag || edErasing || edScrollDrag || edPlayPan) edCanvasMove(e); });
  window.addEventListener('pointerup', edCanvasUp);
  window.addEventListener('pointercancel', edCanvasUp);
  var wrap = $('edStageWrap');
  var rafPend = false;
  wrap.addEventListener('scroll', function () {
    if (!ed) return;
    /* 改善3: 再生中に、追従側が設定した位置と違うスクロールが起きたら
       ユーザー操作とみなして自動追従を切る（スクロールバー操作などの受け皿） */
    if (edPlay.playing && edPlay.follow && Math.abs(wrap.scrollLeft - edPlay.followSL) > 2) edPlay.follow = false;
    if (rafPend) return;
    rafPend = true;
    requestAnimationFrame(function () { rafPend = false; edRender(); });
  });
  wrap.addEventListener('wheel', function (e) {
    if (!ed) return;
    if (edPlay.playing) edPlay.follow = false;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { wrap.scrollLeft += e.deltaY; e.preventDefault(); }
  }, { passive: false });
  window.addEventListener('resize', function () { if (ed) edRender(); });
  /* スクロールバーのトラックをタップ／ドラッグすると、その位置へ移動できる
     （バーを触る＝スライド範囲そのものを触る、という分かりやすさのため） */
  var track = $('edScrollTrack');
  if (track) {
    track.addEventListener('keydown', function (e) {
      if (!ed) return;
      if (e.key === 'Home') wrap.scrollLeft = 0;
      else if (e.key === 'End') wrap.scrollLeft = wrap.scrollWidth;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') wrap.scrollLeft += (e.key === 'ArrowRight' ? 1 : -1) * 16 * ed.cellW;
      else return;
      e.preventDefault();
    });
    var scrubbing = false;
    var scrubTo = function (clientX) {
      var r = track.getBoundingClientRect();
      if (r.width <= 0) return;
      var thumb = $('edScrollThumb').offsetWidth;
      var ratio = (clientX - r.left - thumb / 2) / Math.max(1, r.width - thumb);
      var max = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
      wrap.scrollLeft = Math.min(max, Math.max(0, ratio * max));
      if (edPlay.playing) edPlay.follow = false;
    };
    track.addEventListener('pointerdown', function (e) {
      if (!ed) return;
      scrubbing = true;
      try { track.setPointerCapture(e.pointerId); } catch (err) {}
      scrubTo(e.clientX);
      e.preventDefault();
    });
    track.addEventListener('pointermove', function (e) { if (scrubbing) scrubTo(e.clientX); });
    track.addEventListener('pointerup', function () { scrubbing = false; });
    track.addEventListener('pointercancel', function () { scrubbing = false; });
  }
})();
/* 譜面の先頭（初め位置）へ一発でスクロール移動する。スクラブと同じく、
   プレビュー再生中なら自動追従は切っておく（追従に引き戻されないため） */
function edJumpToTop() {
  if (!ed) return;
  var w = $('edStageWrap');
  if (w) w.scrollLeft = 0;
  if (edPlay.playing) edPlay.follow = false;
  edRender();
}
$('edJumpTopBtn').addEventListener('click', edJumpToTop);
$('edFollowBtn').addEventListener('click', function () {
  if (!ed || !edPlay.playing) return;
  edPlay.follow = true;
  var song = edSong(), d = edData();
  var wrap = $('edStageWrap');
  var px = (song.real ? gridStepAt(song, edPlay.time) : (edPlay.time / d.stepDur)) * ed.cellW + edOrigin();
  wrap.scrollLeft = Math.max(0, px - 40);
  edPlay.followSL = wrap.scrollLeft;
  edRender();
});
/* 選択中の曲を大きく見せるパネル（v120: スターリズムと同形式に統一）。
   難易度選択はパネル内の行ではなく、下のスライド式 #diffSeg が担う。
   パネルには選択中難易度のベスト／スタンプと、公式／カスタム切替チップを出す */
function renderSongDetail() {
  var s = songById(selSong);
  var d = buildSongData(s);
  var cols = SONG_COLORS[s.id] || ['#888', '#444'];
  var detEl = $('songDetail');
  detEl.style.setProperty('--sc', cols[0]);
  detEl.style.setProperty('--sc2', cols[1]);
  var sdArt = jacketArt(s);
  var realTag = '';
  if (s.real) {
    var rst = realState(s);
    realTag = rst === 'ready' ? ' ・ 🎵実音源' : (rst === 'loading' ? ' ・ ⏳音源読み込み中…' : (rst === 'error' ? ' ・ ⚠音源の読込に失敗' : ' ・ 🎵実音源'));
  }
  if (s.id === dailySongId()) realTag += ' ・ 📅今日のチャレンジ';
  var off = officialEntry(s.id, selDiff);
  if (off) realTag += '<span class="offBadge">✏️ 承認譜面</span>';
  var best = getBest(s.id, selDiff);
  var rank = getRank(s.id, selDiff);
  var st = getStamp(s.id, selDiff);
  var stMark = '';
  if (st && (st.c || st.m || st.s)) {
    stMark = '<div class="sdStamps">' + (st.c ? '✅ クリア' : '') + (st.m ? ' 🎯 ノーミス少' : '') + (st.s ? ' 👑 高ランク' : '') + '</div>';
  }
  var bst = best === null
    ? '<div class="bst"><span class="none">' + DIFFS[selDiff].label + '<br>未プレイ</span></div>'
    : '<div class="bst"><div class="sc">🏆 ' + best.toLocaleString() + '</div><span>' + DIFFS[selDiff].label + '</span>' + (rank ? '<span class="rk">' + rank + '</span>' : '') + (hasPerfect(s.id, selDiff) ? '<div class="bstMark pf">👑 全良</div>' : (hasFc(s.id, selDiff) ? '<div class="bstMark">🎉 フルコンボ</div>' : '')) + '</div>';
  var srcRow = '';
  if (hasCustomChart(s.id, selDiff)) {
    var cur = chartSrcFor(s.id, selDiff);
    srcRow = '<div class="srcRow"><button type="button" class="srcChip' + (cur === 'official' ? ' on' : '') + '" data-src="official">公式' + (off ? '（承認譜面）' : '') + '</button><button type="button" class="srcChip' + (cur === 'custom' ? ' on' : '') + '" data-src="custom">🛠 カスタム</button></div>';
  }
  var creditHtml = s.credit ? '<div class="sdCredit">' + (s.suno ? '🎵 草沢聖愛（自作曲）' : s.credit) + '</div>' : '';
  $('songDetail').dataset.track = selSong;
  detEl.innerHTML = '<span class="sdTag">▶ 選択中</span><span class="sdJk" style="--sc:' + cols[0] + ';--sc2:' + cols[1] + (sdArt ? ';background-image:url(' + sdArt + ')' : '') + '">' + s.emo + '</span><span class="sdMain"><div class="sdTtl">' + s.title + '</div><div class="sdMeta">' + s.genre + ' ・ BPM ' + Math.round(s.bpm) + ' ・ 約' + Math.round(d.duration) + '秒 ・ ' + DIFFS[selDiff].label + ' ' + starStr(diffLevel(s, selDiff)) + (s.vocal ? ' ・ 🎤歌声シンセ' : '') + realTag + '</div><button id="favBtn">' + (isFav(s.id) ? '★ お気に入り中（タップで解除）' : '☆ お気に入りに追加') + '</button>' + stMark + srcRow + creditHtml + '</span>' + bst + mascotDetailHtml();
  detEl.querySelectorAll('.srcChip').forEach(function (b) {
    b.addEventListener('click', function () { setChartSrc(selSong, selDiff, b.dataset.src); renderSongList(); });
  });
  var mb = $('sdMascotBtn');
  if (mb) mb.addEventListener('click', function () { renderMascotModal(); $('mascotModal').classList.remove('hidden'); });
  var fb = $('favBtn');
  if (fb) fb.addEventListener('click', function () { var on = toggleFav(selSong); toast(on ? '★ お気に入りに追加しました' : 'お気に入りを解除しました'); renderSongList(); });
  var fav = $('favBtn');
  fav.setAttribute('aria-pressed', String(isFav(selSong)));
  fav.setAttribute('aria-label', isFav(selSong) ? 'お気に入りから外す' : 'お気に入りに追加');
  fav.textContent = isFav(selSong) ? '★' : '☆';
  var stats = document.createElement('div');
  stats.className = 'pickStats';
  var seconds = Math.round(d.duration);
  stats.textContent = s.cat + '　' + Math.round(s.bpm) + ' BPM　' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  fav.before(stats);
  var records = document.createElement('section');
  records.className = 'pickRecords';
  records.setAttribute('aria-label', '難易度ごとの自己ベスト');
  records.innerHTML = DIFF_KEYS.map(function (key) {
    var value = getBest(s.id,key);
    var bestLabel = key === 'ura' && !isUraUnlocked(s.id) ? '未解放'
      : value == null ? '未プレイ' : value.toLocaleString() + ' 点';
    return '<div data-d="' + key + '" class="' + (selDiff === key ? 'current' : '') + '">' +
      DIFFS[key].label + '<strong>' + bestLabel + '</strong></div>';
  }).join('');
  detEl.append(records);
  renderDiffSeg();
}
function setDiff(df) {
  if (!DIFFS[df]) return;
  if (df === 'ura' && !isUraUnlocked(selSong)) { toast('🔒 うらは「おに」をランクA以上でクリアすると解放されます'); return; }
  selDiff = df;
  renderSongList();
}
function blip() { if (!AC) return; toneAt(660, AC.currentTime, 0.07, 'sine', 0.08); }
document.querySelectorAll('#modeSeg button').forEach(function (b) {
  b.addEventListener('click', function () {
    if (window.PWSolo && b.dataset.m === 'online') return; /* ソロモード時はオンライン対戦へ入らない */
    document.querySelectorAll('#modeSeg button').forEach(function (x) { x.classList.remove('on'); });
    b.classList.add('on'); mode = b.dataset.m;
    $('soloPane').classList.toggle('hidden', mode !== 'solo');
    $('onlinePane').classList.toggle('hidden', mode !== 'online');
    if (playing) stopSong(true);
    wrapEl.classList.remove('ingame');
    $('resultPanel').classList.add('hidden');
    resetStage();
  });
});
/* 長押しコールアウト抑止（CSS の -webkit-touch-callout:none と対で効かせる）。
   入力欄（対戦コード・エディタの書き出し/読み込み欄）では通常通り許可する */
document.addEventListener('contextmenu', function (e) {
  var t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  e.preventDefault();
});
window.addEventListener('focus', renderSongList);
document.addEventListener('visibilitychange', function () { if (!document.hidden) renderSongList(); });
/* 画面を離れたら実音源を一時停止し、戻ったら再開する（時計も一緒に止まる） */
document.addEventListener('visibilitychange', function () {
  if (!curSong || !curSong.real || !playing) return;
  var r = realAudio[curSong.id];
  if (!r || !r.el) return;
  if (document.hidden) {
    if (realStarted && !r.el.paused) { try { r.el.pause(); } catch (e) {} realFrozen = true; }
  } else if (realFrozen) {
    realFrozen = false;
    try { var p = r.el.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
});
setTimeout(renderSongList, 2000); setTimeout(renderSongList, 5000);

/* ---------------- 演奏の開始・終了 ---------------- */
function startSong() {
  ensureAudio();
  ensureDisplayFont();
  prepareHitBus();
  warmPlayuiSprites(); /* 判定文字・数字・舞台等の焼き込みを演奏前に済ませる */
  if (!AC) return;
  stopPreview();
  paused = false;
  var pp0 = $('pausePanel');
  if (pp0) pp0.classList.add('hidden');
  curSong = songById(selSong);
  if (curSong.real && realState(curSong) !== 'ready') {
    /* 実音源が未読込なら読み込み、完了後に自動で開始する（失敗時はトーストで知らせる） */
    pendingStart = true;
    ensureRealAudio(curSong);
    /* 読み込みが同期的に完了した場合、markReady 経由で既に開始済み（playing=true）
       なので、ここで二重に開始処理を走らせない */
    if (playing) return;
    if (realState(curSong) !== 'ready') { toast('選んだ曲の音源を読み込んでいます…終わったら自動で始まります'); return; }
    pendingStart = false;
  }
  curData = buildSongData(curSong);
  /* v156: 演奏セッションの開始処理（ここから先は開始が確定している）。
     - autoQEvaluate: 前曲の FPS 実績で自動軽量化レベルを決める（曲間のみ。
       この後の initParticles／fitCanvas から新しいレベルが効く）
     - taikoSyncHold(true): 演奏中はクラウド同期を止める（終了時に一括送信）
     - songAliveMark(true): 演奏中にページごと死んだ場合の痕跡を立てる
     - ctReset: 曲時計の増分異常カウンタを初期化する */
  autoQEvaluate();
  taikoSyncHold(true);
  songAliveMark(true);
  ctReset();
  /* v120: 譜面の解決順 = テストプレイ（エディタ） > カスタム（ソロ＆選択時） >
     承認譜面（official_charts） > 自動生成。対戦は常に公式側。
     テスト譜面は消費しない：ポーズのリスタートやリザルトの「もう一度」でも
     同じテスト譜面で始まり、テストセッションが終わるまで保持される */
  var et120 = (edSession && edTestData && selSong === edSession.songId && selDiff === edSession.diff) ? edTestData : null;
  testPlayActive = !!et120;
  edSeCount = { don: 0, katsu: 0 };
  if (et120) chart = notesFromSteps(curSong, et120.notes);
  else chart = resolvePlayChart(curSong, selDiff);
  /* v122: カスタム譜面（ソロで選択中）で演奏する場合は公式記録にしない。
     承認されて公式譜面になった譜面を「公式」で演奏すれば通常通り記録される */
  customPlayActive = !et120 && mode === 'solo' && chartSrcFor(curSong.id, selDiff) === 'custom' && !!customEntry(curSong.id, selDiff);
  resultFromTest = false;
  curApproach = (DIFFS[selDiff] && DIFFS[selDiff].approach) || APPROACH;
  /* 練習モード（ソロのみ）：最初のサビ開始秒（無ければ曲の30%）から開始し、
     それより前のノーツは判定済み扱いで読み飛ばす */
  /* テストプレイ専用のやり直しが指定されていれば、その開始位置を最優先する
     （初めから＝0／テスト開始地点から＝edTestData.startPos）。ここで消費するので、
     実音源の読み込み待ちで startSong が呼ばれ直しても上書き指定は保持される */
  /* v247: マルチ途中復帰/観戦途中参加のシーク位置(pw_rhythm.jsが設定) */
  playStartPos = (window.__pwSeekPos != null) ? window.__pwSeekPos
    : et120 ? (testRestartPos != null ? testRestartPos : et120.startPos) : (isPracticePlay() ? practiceStartPos(curSong) : 0);
  window.__pwSeekPos = null;
  testRestartPos = null;
  notePtr = 0;
  if (playStartPos > 0) {
    while (notePtr < chart.length && chart[notePtr].t < playStartPos) { chart[notePtr].judged = 2; notePtr++; }
  }
  score = 0; combo = 0; maxCombo = 0; gauge = 0;
  counts = { good: 0, ok: 0, bad: 0 };
  judgeDts = [];
  lastHitType = null;
  lastJudgeDt = null;
  drumPulse.don = drumPulse.katsu = 0;
  vocalHits = 0;
  celebrations.length = 0;
  milestoneShown = 0;
  popups = []; hitFx = []; bursts = []; flyNotes = []; drumWaves = []; comboShown = 0; particles = initParticles(curSong.theme);
  mascotHopT = mascotSadT = mascotJoyT = -1e9; /* マスコットのリアクション状態も曲ごとにリセット */
  pwCoinToken = 'taiko:' + Date.now() + ':' + Math.random().toString(36).slice(2, 9); pwCoinEarned = 0;
  laneTime = songTime = playStartPos - 3.2;
  playing = true;
  if (!testPlayActive && !window.__pwSpectating && !isAutoPlay()) window.PWPlays?.start('taiko');
  $('festivalPlayer').textContent = $('plName').textContent || 'ゲスト';
  // 選曲グリッドの解除をMutationObserverより先に行い、演奏用の高さで測る。
  wrapEl.classList.remove('shelf','matchShelf');
  wrapEl.classList.add('playing');
  wrapEl.classList.add('ingame');
  $('resultPanel').classList.add('hidden');
  $('quitBtn').classList.remove('hidden');
  var ab = $('autoBadge');
  if (ab) ab.classList.toggle('hidden', !isAutoPlay());
  /* 本家構成：左に難易度札、右上に曲名＋ジャンルタグを常時表示 */
  $('hudDiff').textContent = DIFFS[selDiff].label + ' Lv' + diffLevel(curSong, selDiff);
  $('hudSong').textContent = curSong.title + (isPracticePlay() ? ' ・練習' : '') + (isAutoPlay() ? ' ・オート' : '') + (testPlayActive ? ' ・テスト' : '') + (customPlayActive ? ' ・カスタム' : '');
  $('hudGenre').textContent = curSong.genre || '';
  if (mode === 'online') { $('vsRow').classList.remove('hidden'); resetVs(); }
  fitCanvas();
  diagLog('song-start', { id: selSong, diff: selDiff }, true); /* v135: 寸法確定後に記録（スナップショットが実寸になる） */
  /* v132: 開始直後の寸法再確認（レイアウト遷移中の一瞬の rect で測って
     縮んだ寸法が固定されるのを防ぐ。カウントダウン中にだけ効く） */
  setTimeout(recheckStartSize, 400);
  setTimeout(recheckStartSize, 1200);
  // 初回の舞台生成・シェーダー準備は曲時計を動かす前に済ませる。
  if (pwView3D() && CW && CH) {
    try {
      if (pwSkin3dDirty) pwSkinApply3D();
      pw3dRender(performance.now()/1000, 0, laneGeom(), 'normal', curSong.theme, true);
    } catch (err) { pw3dFail(err); }
  }
  playStartVoice(); /* 開始ボイス：カウントダウン待機の開始時点で鳴らす（曲本体は待機が終わるまで鳴らない） */
  if (curSong.real) {
    /* 実音源：カウントダウン後に HTMLAudio を再生し、時計は audio.currentTime に切り替える。
       練習モードでは開始位置へシークしてから再生する */
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
    var rr = realAudio[curSong.id];
    realStarted = false;
    realFrozen = false;
    realStartPerf = performance.now() + 3200;
    /* 待機ゲート：この瞬間から本再生開始まで、曲要素を無音に固定する。
       プレビュー等の残響が万一残っていても、ゲート＋即 pause で入口で止め、
       開始位置へのシークは一時停止したまま行う（デコーダの温めを兼ねる） */
    gateRealEl(rr.el);
    try { rr.el.pause(); } catch (e) {}
    try { rr.el.currentTime = playStartPos; } catch (e) {}
    primeRealEl(rr.el);
    if (realPlayTimer) clearTimeout(realPlayTimer);
    realPlayTimer = setTimeout(fireRealStart, Math.max(0,realStartPerf - performance.now()));
  } else {
    /* シンセ：スケジューラの開始位置を開始位置ぶんずらす（songTime が開始位置から始まる） */
    startCtx = AC.currentTime + 3.2 - playStartPos; /* 3秒カウントダウン */
    nextStep = Math.max(0, Math.floor(playStartPos / curData.stepDur));
    if (schedTimer) clearInterval(schedTimer);
    schedTimer = setInterval(scheduleAhead, 25);
  }
  updateHUD(true);
}

/* 実音源の再生開始（カウントダウン終了時）。「やめる」確認でカウントダウンを
   凍結／再開する際にも同じ開始処理を再予約するため、関数として切り出してある */
function fireRealStart() {
  realPlayTimer = null;
  if (!playing || !curSong || !curSong.real) return;
  var rr = realAudio[curSong.id];
  if (!rr || !rr.el) return;
  realStarted = true;
  // 同じ位置への再シークは再生開始時に復号済みバッファを捨てる。
  // 待機中に位置が変化した場合だけ補正する。
  ungateRealEl();
  if (Math.abs(rr.el.currentTime - playStartPos) > .002) {
    try { rr.el.currentTime = playStartPos; } catch (e) {}
  }
  unsilenceRealEl(rr.el);
  var p = null;
  try { p = rr.el.play(); } catch (e) {}
  if (p && p.catch) p.catch(function () {
    if (playing && curSong && curSong.real) { toast('再生を開始できませんでした。もう一度お試しください'); stopSong(true); }
  });
}
function scheduleAhead() {
  if (!playing || !AC) return;
  var ahead = AC.currentTime + 0.15;
  while (true) {
    var st = startCtx + nextStep * curData.stepDur;
    if (st > ahead) break;
    if (nextStep < curData.totalSteps) scheduleStep(curSong, curData, nextStep, Math.max(st, AC.currentTime - 0.05));
    nextStep++;
    if (nextStep > curData.totalSteps + 32) { clearInterval(schedTimer); schedTimer = null; break; }
  }
}
function stopSong(toMenu) {
  if (playing) diagLog('song-end', { id: selSong, diff: selDiff, fin: 0 }, true);
  /* v156: 正常な終了（やめる）なので生存フラグを消し、FPS 全列を残して、
     同期ホールドを解除する（解除で未送信分が一括送信される） */
  songAliveMark(false);
  if (playing) fpsRingDump('stop');
  taikoSyncHold(false);
  playing = false;
  paused = false;
  testPlayActive = false;
  customPlayActive = false;
  quitConfirmOpen = false;
  var qm0 = $('quitModal'); if (qm0) qm0.classList.add('hidden');
  if (toMenu) { edSession = null; edTestData = null; } /* 選曲へ戻る通常導線ではエディタ復帰セッションとテスト譜面を破棄する */
  var pp8 = $('pausePanel'); if (pp8) pp8.classList.add('hidden');
  var ab8 = $('autoBadge'); if (ab8) ab8.classList.add('hidden');
  stopStartVoice(); /* 開始ボイスが鳴っていれば一緒に止める */
  stopRealAudio();
  /* v132: 選曲へ戻る時は実音源の保持を全て解放する（要素・Blob URL・
     パート文字列）。リザルトの「もう一度」は stopSong を通らないので、
     同じ曲の再演奏では読み直しにならない */
  if (toMenu) releaseAllRealAudio();
  if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  wrapEl.classList.remove('playing');
  $('quitBtn').classList.add('hidden');
  if (toMenu) { wrapEl.classList.remove('ingame'); unlockStageSize(); $('resultPanel').classList.add('hidden'); resetStage(); }
}
function resetStage() {
  chart = []; popups = []; hitFx = []; bursts = []; flyNotes = []; score = 0; combo = 0; gauge = 0;
  counts = { good: 0, ok: 0, bad: 0 };
  $('hudSong').textContent = '';
  $('hudDiff').textContent = '';
  $('hudGenre').textContent = '';
  $('vsRow').classList.add('hidden');
  updateHUD(true);
}
function finishSong() {
  if (!playing) return;
  diagLog('song-end', { id: selSong, diff: selDiff, fin: 1 }, true);
  /* レイアウト（.playing/.ingame）はリザルト表示中も維持し、「曲選択へ」で初めて戻す */
  playing = false;
  paused = false;
  quitConfirmOpen = false;
  var qm9 = $('quitModal'); if (qm9) qm9.classList.add('hidden');
  var pp9 = $('pausePanel');
  if (pp9) pp9.classList.add('hidden');
  stopRealAudio();
  if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  $('quitBtn').classList.add('hidden');
  var res = makeResult(counts, gauge, chart.length);
  var totalScore = score;
  var prevBest = getBest(selSong, selDiff);
  var suppressed = recordsSuppressed(); /* 練習・オートはベスト/スタンプ/統計を一切更新しない */
  var isBest = false;
  lastPrevBest = prevBest;
  lastBestDiff = 0;
  if (!suppressed) {
    isBest = prevBest === null || totalScore > prevBest;
    if (isBest && prevBest !== null) lastBestDiff = totalScore - prevBest;
    var s = loadSave(); var bk = bestKey(selSong, selDiff);
    if (isBest) s.best[bk] = totalScore;
    if (rankVal(res.rank) > rankVal(s.rank[bk])) s.rank[bk] = res.rank;
    storeSave(s);
    if (mode === 'solo') {
      if (res.clear) markClearFc(selSong, selDiff, counts.bad === 0 && (counts.good + counts.ok) > 0, counts.good === chart.length && chart.length > 0);
      awardStamps(selSong, selDiff, res, counts.bad);
      addStats(counts.good + counts.ok + counts.bad, Math.min(Math.max(songTime, 0), curData.duration));
      checkMascotUnlocks(true); /* v122: 着せ替えアイテムの新規解放をトーストで知らせる */
    }
  }
  /* v156: 完奏＝正常終了。生存フラグを消し、FPS 全列を残して、同期
     ホールドを解除する（記録の書き込みはこの上で完了済み。解除で
     演奏前〜結果までの未送信分が一括で1回送られる） */
  songAliveMark(false);
  fpsRingDump('finish');
  taikoSyncHold(false);
  resultFromTest = testPlayActive && !!edSession; /* v122: テストプレイのリザルトには「エディタに戻る」を出す */
  /* 共通コイン付与（スコア連動＋クリアで+10枚相当。オート/テストは対象外、
     カスタム譜面・練習・対戦は通常通り。tokenで二重付与防止） */
  pwCoinEarned = 0;
  if (window.PWCurrency && !isAutoPlay() && !testPlayActive && !window.__pwSpectating) {
    pwCoinEarned = PWCurrency.earnFromScore('taiko', totalScore + (res.clear ? 200000 : 0), pwCoinToken);
  }
  var upper = $('festivalFlight').getContext('2d');
  upper.clearRect(0, -101, CW, 102);
  $('soulCircle').style.scale = '';
  $('festivalCombo').dataset.gain = '';
  updateHUD(true);
  if (mode === 'online') { finishOnline(res, totalScore, isBest); return; }
  showResult(res, totalScore, isBest, null);
}
function showResult(res, totalScore, isBest, vsInfo) {
  var p = $('resultPanel');
  var totalJudged = counts.good + counts.ok + counts.bad;
  /* クリア時は紙吹雪（色紙26枚まで）＋背後の光の放射で達成感を出す */
  var conf = '';
  if (res.clear) {
    var confCols = ['#ffc93c', '#ff5a48', '#5ea0ff', '#4ade80', '#ff8ac2', '#fff7ea'];
    var confHtml = '';
    for (var ci = 0; ci < 26; ci++) {
      confHtml += '<i style="left:' + (Math.random() * 97).toFixed(1) + '%;background:' + confCols[ci % confCols.length] + ';animation-duration:' + (2.3 + Math.random() * 1.5).toFixed(2) + 's;animation-delay:' + (Math.random() * 0.6).toFixed(2) + 's"></i>';
    }
    conf = '<div class="confetti">' + confHtml + '</div>';
  }
  var html = '<div class="rays"></div>' + conf + '<div class="stamp ' + (res.clear ? 'ok' : 'ng') + '">' + (res.clear ? '✨ クリア！' : '失敗…') + '</div>'
    + '<div class="rank">' + res.rank + '</div>'
    + (counts.bad === 0 && totalJudged > 0 ? '<div class="fcBig">🎉 FULL COMBO！</div>' : '')
    + '<div class="rscore">' + totalScore.toLocaleString() + ' 点</div>'
    + '<div class="accLine">正確さ ' + Math.round(res.acc * 100) + '% ・ 魂ゲージ ' + Math.round(gauge) + '%</div>'
    + (pwCoinEarned > 0 ? '<div class="pwCoinLine">🪙 +' + pwCoinEarned + ' コイン獲得！' + (res.clear ? '（クリアボーナス込み）' : '') + ' 残高 ' + (window.PWCurrency ? PWCurrency.balance().toLocaleString() : '-') + '</div>' : '')
    + '<div class="rdetail">良 ' + counts.good + ' ・ 可 ' + counts.ok + ' ・ 不可 ' + counts.bad + '<br>最大コンボ ' + maxCombo + '</div>';
  if (isAutoPlay()) html += '<div class="rdetail" style="font-weight:900;color:#7dd3fc">🤖 オートプレイ（記録は残りません）</div>';
  else if (customPlayActive) html += '<div class="rdetail" style="font-weight:900;color:#f0abfc">🎨 カスタム譜面のため記録は残りません</div>';
  else if (isPracticePlay()) html += '<div class="rdetail" style="font-weight:900;color:#f5b942">🔁 練習モード（記録は残りません）</div>';
  else if (isBest) html += '<div class="newRec">🎉 NEW RECORD!</div><div class="rdetail">' + (lastPrevBest === null ? '初記録！' : '前回ベスト ' + lastPrevBest.toLocaleString() + ' 点 → +' + lastBestDiff.toLocaleString() + '点') + '</div>';
  html += histHtml();
  if (vsInfo) html += '<div class="rdetail" style="font-size:16px;font-weight:900;color:var(--txt)">' + vsInfo + '</div>';
  html += '<div class="rbtns"><button class="btn" id="resRetry">もう一度</button><button class="btn sub" id="resBack">曲選択へ</button></div>';
  if (resultFromTest) html += '<div class="rbtns"><button class="btn" id="resRetryTop">⏮ 初めから</button><button class="btn blue" id="resEdBack" style="flex:1">🛠 エディタに戻る</button></div>';
  p.innerHTML = html;
  p.classList.remove('hidden');
  if (counts.bad === 0 && totalJudged > 0) playComboVoice('fc', false); /* フルコンボボイスは大表示と同時に鳴らす */
  $('resRetry').addEventListener('click', function () {
    p.classList.add('hidden');
    if (mode === 'online') { requestRematch(); } else { startSong(); }
  });
  /* テストプレイのリザルト専用：「もう一度」はテスト開始地点から、「⏮ 初めから」は曲の先頭から */
  var rtp = $('resRetryTop');
  if (rtp) rtp.addEventListener('click', function () {
    p.classList.add('hidden');
    restartTestFromTop();
  });
  var eb = $('resEdBack');
  if (eb) eb.addEventListener('click', function () { returnToEditor(); });
  $('resBack').addEventListener('click', function () {
    p.classList.add('hidden');
    edSession = null; edTestData = null; resultFromTest = false;
    if (mode === 'online') leaveOnline();
    wrapEl.classList.remove('playing');
    wrapEl.classList.remove('ingame');
    resetStage();
    renderSongList();
  });
}


/* 判定タイミング調整（taiko_offset に保存、-100〜+100ms を 5ms 刻み）。
   スターリズムと同じ作法：入力時刻を offset ぶんずらして判定する。端末や指の
   癖で「いつも少し早い/遅い」と感じる場合の補正用。+ は入力を遅く扱う
   （早く叩いてしまう人向け）、- は入力を早く扱う（遅れて叩いてしまう人向け） */
var JUDGE_OFFSET_KEY = 'taiko_offset';
var judgeOffsetMs = 0;
var lastJudgeDt = null;
try { var jo0 = parseInt(localStorage.getItem(JUDGE_OFFSET_KEY), 10); if (isFinite(jo0)) judgeOffsetMs = clamp(Math.round(jo0 / 5) * 5, -100, 100); } catch (e) {}
function offsetLabel() { return judgeOffsetMs === 0 ? '±0ms' : ((judgeOffsetMs > 0 ? '+' : '−') + Math.abs(judgeOffsetMs) + 'ms'); }
function setJudgeOffset(ms) {
  if (!isFinite(ms)) return;
  judgeOffsetMs = clamp(Math.round(ms / 5) * 5, -100, 100);
  try { localStorage.setItem(JUDGE_OFFSET_KEY, String(judgeOffsetMs)); } catch (e) {}
  var el = $('offsetVal'); if (el) el.textContent = offsetLabel();
}
function offsetLabelFor(ms) { return ms === 0 ? '±0ms' : ((ms > 0 ? '+' : '−') + Math.abs(ms) + 'ms'); }

/* ---------------- 判定キャリブレーション ----------------
   端末の音声出力遅延と指の癖を実測し、判定オフセット（taiko_offset）へ自動反映する。
   BPM100・12拍のクリックに合わせて大きなパッドを叩いてもらい、各タップのズレを
   実際の判定時計（judgeTimeNow）と同じ出力遅延補償で測る。ズレ e（拍より遅れて
   叩く＝＋）に対し、オフセットは −e とする（手動設定の符号規約どおり：
   遅れて叩いてしまう人には − を付けて入力を早く扱う）。最初の2タップは捨て、
   外れ値を除いた中央値で決める。 */
var CALIB_BPM = 100, CALIB_BEATS = 12, CALIB_LEAD = 0.9, CALIB_INTERVAL = 60 / CALIB_BPM;
var calib = null; /* { t0, byBeat:{beatIndex:errSec}, finished, result } */
function calibMedian(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s.length ? s[Math.floor(s.length / 2)] : 0; }
function calibLat() { var lat = 0; if (AC) { lat = (AC.outputLatency || 0) + (AC.baseLatency || 0); if (lat > 0.06) lat = 0.06; if (lat < 0) lat = 0; } return lat; }
/* キャリブ時計：拍0を 0 とし、judgeTimeNow と同じ遅延補償をかけた現在時刻 */
function calibNow() { return (AC && calib) ? (AC.currentTime - calib.t0) - calibLat() : 0; }
function calibCompute() {
  if (!calib) return null;
  var beats = Object.keys(calib.byBeat).map(Number).sort(function (a, b) { return a - b; });
  var errs = beats.map(function (k) { return calib.byBeat[k]; });
  if (errs.length > 2) errs = errs.slice(2); /* 最初の2タップは捨てる */
  if (errs.length < 4) return null;
  var med = calibMedian(errs);
  var kept = errs.filter(function (e) { return Math.abs(e - med) <= 0.06; }); /* 外れ値除去 */
  if (kept.length < 4) kept = errs;
  var m2 = calibMedian(kept);
  return { offsetMs: clamp(Math.round((-m2 * 1000) / 5) * 5, -100, 100), errMs: Math.round(m2 * 1000), used: kept.length, total: errs.length };
}
function calibUiState(state) {
  $('calibStartBtn').classList.toggle('hidden', state !== 'ready');
  $('calibApplyBtn').classList.toggle('hidden', state !== 'done');
  $('calibRetryBtn').classList.toggle('hidden', state !== 'done');
}
function openCalib() {
  ensureAudio();
  stopPreview();
  calib = null;
  $('calibResult').textContent = '';
  $('calibProg').textContent = '「計測スタート」を押してね';
  $('calibPad').textContent = '🎯 判定キャリブレーション';
  calibUiState('ready');
  $('calibModal').classList.remove('hidden');
}
function closeCalib() { calib = null; $('calibModal').classList.add('hidden'); }
function startCalib() {
  ensureAudio();
  if (!AC) return;
  if (AC.state === 'suspended') acResumeLogged('calib');
  calib = { t0: AC.currentTime + CALIB_LEAD, byBeat: {}, finished: false, result: null };
  for (var k = 0; k < CALIB_BEATS; k++) toneAt(k % 4 === 0 ? 1560 : 1040, calib.t0 + k * CALIB_INTERVAL, 0.07, 'square', 0.14);
  $('calibResult').textContent = '';
  $('calibProg').textContent = 'クリックに合わせてタップ！（0 / ' + CALIB_BEATS + '）';
  $('calibPad').textContent = '🥁 ここをタップ';
  calibUiState('measuring');
  requestAnimationFrame(calibTick);
}
function calibTick() {
  if (!calib || calib.finished) return;
  var jt = calibNow();
  var pad = $('calibPad');
  if (pad) pad.classList.toggle('on', jt >= 0 && (jt % CALIB_INTERVAL) < 0.12);
  if (jt > (CALIB_BEATS - 1) * CALIB_INTERVAL + CALIB_INTERVAL * 0.6) { finishCalib(); return; }
  requestAnimationFrame(calibTick);
}
function calibTap() {
  if (!calib || calib.finished) return;
  var jt = calibNow();
  if (jt < -0.3) return;
  var k = Math.round(jt / CALIB_INTERVAL);
  if (k < 0 || k >= CALIB_BEATS) return;
  var e = jt - k * CALIB_INTERVAL;
  if (Math.abs(e) > CALIB_INTERVAL / 2) return;
  if (calib.byBeat[k] === undefined || Math.abs(e) < Math.abs(calib.byBeat[k])) calib.byBeat[k] = e;
  var pad = $('calibPad');
  if (pad) { pad.classList.add('tap'); setTimeout(function () { if (pad) pad.classList.remove('tap'); }, 110); }
  $('calibProg').textContent = 'クリックに合わせてタップ！（' + Object.keys(calib.byBeat).length + ' / ' + CALIB_BEATS + '）';
}
function finishCalib() {
  if (!calib || calib.finished) return;
  calib.finished = true;
  calib.result = calibCompute();
  var pad = $('calibPad'); if (pad) { pad.classList.remove('on'); pad.textContent = '🎯 判定キャリブレーション'; }
  if (calib.result) {
    var r = calib.result;
    $('calibProg').textContent = '計測おわり（' + r.used + 'タップで判定）';
    $('calibResult').textContent = 'あなたのタップは拍より平均 ' + (r.errMs > 0 ? '+' : r.errMs < 0 ? '−' : '±') + Math.abs(r.errMs) + 'ms ' + (r.errMs > 0 ? '遅れ' : r.errMs < 0 ? '早め' : '') + '気味でした。判定調整を ' + offsetLabelFor(r.offsetMs) + ' にすると音にピッタリ合います（いまは ' + offsetLabel() + '）。';
  } else {
    $('calibProg').textContent = '計測おわり';
    $('calibResult').textContent = 'タップが足りませんでした。もう一度、クリックに合わせて12拍タップしてみてください。';
  }
  calibUiState('done');
}
function applyCalib() {
  if (calib && calib.result) setJudgeOffset(calib.result.offsetMs);
  closeCalib();
}

/* ---------------- 入力と判定 ---------------- */
/* 判定専用の現在時刻：描画ループの songTime（最大1フレーム古い）ではなく、
   入力ハンドラ実行時点のライブ時計を読むことでフレーム量子化誤差（0〜17ms）を消す。
   さらに出力レイテンシ（聞こえている音は時計より遅れて届く）を差し引く：
   音に合わせて叩いたタップが dt≈0 になるようにする（上限60msでクランプ）。 */
function judgeTimeNow() {
  var t;
  if (curSong && curSong.real) {
    var rel = realAudio[curSong.id];
    if (realFrozen) t = songTime;
    else if (realStarted && rel && rel.el) t = rel.el.currentTime;
    else t = realLeadTime();
  } else if (AC) {
    t = AC.currentTime - startCtx;
  } else t = songTime;
  return correctedJudgeTime(t);
}
// 見逃しと実打で補正前後の時刻を混ぜると、打てる間に不可が確定してしまう。
function correctedJudgeTime(t) { return t - calibLat() + judgeOffsetMs / 1000; }
function hit(type) {
  if (!playing || paused) return;
  // 音源の準備や打音生成にかかる時間はタップの遅れに含めない。
  var jt = judgeTimeNow();
  ensureAudio();
  playHit(type, false);
  if (testPlayActive) edSeCount[type]++;
  lastHitType = type;
  drumPulse[type] = 1;
  zoneFlash[type] = 1;
  drumWaves.push({ t0: performance.now(), don: type === 'don', col: type === 'don' ? '255,150,110' : '140,190,255' });
  if (drumWaves.length > 5) drumWaves.splice(0, drumWaves.length - 5);
  if (isAutoPlay()) return; /* オートプレイ中はプレイヤー入力を判定に使わない */
  if (jt < 0) return;
  // フレーム間に期限を過ぎた音を先に処理し、新しいコンボが後から切れないようにする。
  sweepMiss(jt);
  var P = DIFFS[selDiff];
  var best = null, bestAbs = Infinity;
  for (var i = notePtr; i < chart.length; i++) {
    var nt = chart[i];
    if (nt.t - jt > P.bad) break;
    if (nt.judged) continue;
    if (nt.type !== type) continue;
    var a = Math.abs(nt.t - jt);
    if (a <= P.bad && a < bestAbs) { best = nt; bestAbs = a; }
  }
  if (!best) return;
  lastJudgeDt = best.t - jt; /* テスト用：直近の判定ズレ（秒） */
  var res = judgeFor(best.t - jt, selDiff);
  if (!res) return;
  best.judged = 1; best.res = res;
  judgeDts.push({ dt: best.t - jt, res: res }); /* FAST/LATE 集計用（符号付き） */
  applyJudge(best, res);
}
function applyJudge(nt, res) {
  if (res === 'good' || res === 'ok') {
    combo++; if (combo > maxCombo) maxCombo = combo;
    score += scoreFor(res);
    counts[res]++;
    gauge = clamp(gauge + gaugeDelta(res, chart.length), 0, 100);
    spawnPopup(nt, res);
    spawnHitFx(nt, res);
    if (combo % 10 === 0) {
      // 演奏中の節目は別々に残す。シークで一度に進んだ分だけ同じフレームにまとめる。
      var tick = performance.now();
      var prev = celebrations[celebrations.length - 1];
      if (prev && tick - prev.t0 < 30) prev.combo = combo;
      else celebrations.push({ t0:tick, combo:combo });
      if (celebrations.length > 5) celebrations.shift();
    }
    /* マスコット「にゃん太」のリアクション（updateMascotAnim が拾う） */
    mascotHopT = performance.now();
    if (combo > 0 && combo % 50 === 0) mascotJoyT = mascotHopT; /* 50コンボごとの喜びモーション */
    var cvKey = COMBO_VOICE_AT[combo];
    if (cvKey) playComboVoice(cvKey, true); /* コンボ節目ボイス（節目ちょうどに到達した時だけ1回） */
  } else {
    counts.bad++;
    combo = 0;
    gauge = clamp(gauge + gaugeDelta('bad', chart.length), 0, 100);
    spawnPopup(nt, 'bad');
    mascotSadT = performance.now(); /* ミスでは小さくしょんぼり揺れる */
  }
  updateHUD(false);
  sendProg();
}

function sweepMiss(jt) {
  if (!playing || songTime < 0 || isAutoPlay()) return;
  if (jt === undefined) jt = correctedJudgeTime(songTime);
  if (window.__pwSpectating) return; /* v247: 観戦はホスト判定列で進む */
  var P = DIFFS[selDiff];
  while (notePtr < chart.length) {
    var nt = chart[notePtr];
    if (nt.judged) { notePtr++; continue; }
    if (jt - nt.t > P.bad) { nt.judged = 2; nt.res = 'bad'; applyJudge(nt, 'bad'); notePtr++; continue; }
    break;
  }
}
/* レーン帯の配置（描画と演出で共有） */
// ノーツ、判定、立体舞台とタッチ入力はすべて同じ座標系を使う。
function laneGeom() {
  var wide = matchMedia('(orientation:landscape) and (min-width:540px)').matches;
  var h = wide ? clamp(CH * .302, 66, 192) : clamp(CH * .20, 80, Math.min(CW * .31, 156));
  var top = Math.round(h * .18);
  var panel = wide ? Math.round(Math.min(CW * .25, h * 2.15)) : 0;
  return { top: top, panel: panel, y: top + h * .44, h: h,
    judgeX: panel ? panel + h * .51 : Math.max(48, CW * .16) };
}
function bigDrumGeom() {
  var lg = laneGeom(), top = lg.top + lg.h + 6;
  var avail = CH - top;
  var R = Math.max(40, Math.min(CW * .36, avail * (lg.panel ? .452 : .368), 218));
  return {x:CW / 2, y:top + (lg.panel ? avail * .50 : Math.min(avail - R - 12, avail * .635)), R:R, top:top};
}
/* タップ位置→種別：大太鼓の円の内側=ドン、外側=カツ */
function tapTypeAt(px, py) {
  var bd = bigDrumGeom();
  var dx = px - bd.x, dy = py - bd.y;
  return (dx * dx + dy * dy <= bd.R * bd.R) ? 'don' : 'katsu';
}
function spawnPopup(nt, res) {
  /* 判定文字は判定枠真上・レーン外に出す（描画側で位置を決める）。
     ノーツに重ねないことが譜面の読みやすさの前提 */
  popups.push({ txt: res === 'good' ? '良' : (res === 'ok' ? '可' : '不可'), col: res === 'good' ? '#ffb03a' : (res === 'ok' ? '#ffffff' : '#9db8d8'), t0: performance.now(), res: res });
  if (popups.length > 8) popups.shift();
}
/* 魂ゲージ右端の「魂」円の中心を Canvas 座標へ写す（飛翔ノーツの終着点。
   本家では叩けたノーツはゲージ充填位置ではなく右端の魂円へ飛んで終着する）。
   DOM の rect 読みは寸法変化時と2秒ごとの更新だけに抑える。
   負の y は上帯の Canvas が受け持つ */
function gaugeFlyTarget(nowMs) {
  var key = CW + 'x' + CH;
  if (!gaugeFlyRect || gaugeFlyRect.key !== key || nowMs - gaugeFlyRect.at > 2000) {
    try {
      var sc = $('soulCircle'), sw = $('stageWrap');
      if (sc && sw) {
        var gr = sc.getBoundingClientRect(), sr = sw.getBoundingClientRect();
        if (gr.width > 0 && sr.width > 0) {
          gaugeFlyRect = {
            key: key, at: nowMs,
            r: sc.offsetWidth / 2, x: gr.left + gr.width / 2 - sr.left,
            y: gr.top + gr.height / 2 - sr.top
          };
        }
      }
    } catch (e) { /* 取得できなければ下の既定位置を使う */ }
  }
  if (!gaugeFlyRect) return { x: CW - 26, y: -16 };
  return { x: gaugeFlyRect.x, y: gaugeFlyRect.y, r:gaugeFlyRect.r };
}
function spawnHitFx(nt, res) {
  var lg = laneGeom();
  var nowMs = performance.now();
  // 隣の音が近づくたびに開きかけの花火を縮めず、打撃時の音間隔を保持する。
  var index = chart.indexOf(nt, notePtr), next = index >= 0 ? chart[index + 1] : null;
  hitFx.push({ don: nt.type === 'don', res: res, gain: scoreFor(res),
    interval: next ? Math.max(0, next.t - nt.t) : Infinity, phase: combo * 2.39996,
    x: lg.judgeX, y: lg.y, t0: nowMs, col: nt.type === 'don' ? '229,56,26' : '75,204,190' });
  if (hitFx.length > 24) hitFx.shift();
  /* 本家再現：良／可で叩けたノーツだけが判定枠から跳ね上がり、画面上部を
     右へ飛んで魂ゲージ右端の「魂」円へ終着する。不可では飛ばない。
     固定プール上限24で、描画は焼き込みスプライトのみ */
  if (window.TaikoFestival && (effectSelect.value === 'quiet' || matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  if (res === 'good' || res === 'ok') {
    var target = gaugeFlyTarget(nowMs);
    flyNotes.push({
      don: nt.type === 'don', good: res === 'good', expr: noteExpr(), t0: nowMs,
      crowded: flyNotes.length >= 3 && nowMs - flyNotes[flyNotes.length - 3].t0 < 450,
      x0: lg.judgeX, y0: lg.y, x1: target.x, y1: target.y, targetR: target.r || 19,
      /* 旧描画にフォールバックした時の制御点 */
      cx: lg.judgeX + clamp((target.x - lg.judgeX) * 0.24, 14, 60),
      cy: target.y - 6
    });
    if (flyNotes.length > 24) flyNotes.shift();
  }
  if (window.TaikoFestival) return;
  var n = Math.max(3, Math.round(10 * fxScale())); /* v156: 自動軽量化中は破片の生成数を半減 */
  for (var i = 0; i < n; i++) {
    var a = Math.random() * 6.283, sp = 40 + Math.random() * 140;
    bursts.push({ x: lg.judgeX, y: lg.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, t0: nowMs, life: 380 + Math.random() * 240, col: nt.type === 'don' ? '#e5381a' : '#4bccbe', r: 2 + Math.random() * 2.6, ang: a, star: i % 4 === 3 });
  }
  if (bursts.length > 72) bursts.splice(0, bursts.length - 72); /* 固定プール上限 */
}
var stageWrap = $('stageWrap');
stageWrap.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  var r = stageWrap.getBoundingClientRect();
  /* 大太鼓の中心からの距離で判定：円の内側=ドン、外側=カツ */
  hit(tapTypeAt(e.clientX - r.left, e.clientY - r.top));
});
document.addEventListener('keydown', function (e) {
  if (window.PWInput?.blocked(e)) return;
  if (e.repeat) return;
  var tag = (document.activeElement && document.activeElement.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  var k = (e.key || '').toLowerCase();
  if (k === 'f' || k === 'j') hit('don');
  else if (k === 'd' || k === 'k') hit('katsu');
});
$('startBtn').addEventListener('click', function () { startSong(); });
$('quitBtn').addEventListener('click', function () { openQuitConfirm(); }); /* v122: 即終了せず確認ポップアップを挟む */
$('quitYesBtn').addEventListener('click', function () { closeQuitConfirm(true); });
$('quitNoBtn').addEventListener('click', function () { closeQuitConfirm(false); });
$('quitModal').addEventListener('click', function (e) { if (e.target === this) closeQuitConfirm(false); });
$('muteBtn').addEventListener('click', function () { ensureAudio(); setMuted(!muted); });
/* オプションシート（v119）：絶対配置で被せるだけなので、開閉しても
   一覧のスクロール位置やスタートボタンの位置は一切動かない */
function closeOptSheet() { var s = $('optSheet'); if (s) { s.classList.remove('open'); s.setAttribute('aria-hidden', 'true'); } }
$('optBtn').addEventListener('click', function () { var s = $('optSheet'); var open = s.classList.toggle('open'); s.setAttribute('aria-hidden', open ? 'false' : 'true'); });
$('optClose').addEventListener('click', closeOptSheet);
$('startBtn').addEventListener('click', closeOptSheet);
document.querySelectorAll('#modeSeg button').forEach(function (b) { b.addEventListener('click', closeOptSheet); });
setMuted(muted);
var seSelEl = $('seSetSel');
if (seSelEl) {
  for(const [id,name] of toneKits.kits.slice().reverse())seSelEl.insertBefore(new Option(name,id),seSelEl.firstChild);
  setHitLevel(hitLevel);
  $('hitLevel').oninput=function(){setHitLevel(+this.value/100)};
  $('hitLevel').onchange=previewSeSet;
  $('tryDon').onclick=function(){ensureAudio();playHit('don')};
  $('tryKat').onclick=function(){ensureAudio();playHit('katsu')};
  seSelEl.value = seSet;
  seSelEl.addEventListener('change', function () { if (setSeSet(seSelEl.value)) previewSeSet(); });
}
document.querySelectorAll('#offsetSeg button').forEach(function (b) {
  b.addEventListener('click', function () { ensureAudio(); setJudgeOffset(judgeOffsetMs + parseInt(b.dataset.off, 10)); blip(); });
});
var offValEl = $('offsetVal');
if (offValEl) { offValEl.textContent = offsetLabel(); offValEl.addEventListener('click', function () { setJudgeOffset(0); }); }
$('calibBtn').addEventListener('click', function () { openCalib(); });
/* v135: 診断ログの閲覧（オプション内だけ。通常プレイには出さない） */
$('diagBtn').addEventListener('click', function () {
  var w = $('diagWrap'); if (!w) return;
  var willShow = w.classList.contains('hidden');
  w.classList.toggle('hidden', !willShow);
  if (willShow) { diagFlush(); $('diagText').value = diagText() || '（まだ記録がありません）'; }
});
$('diagCopy').addEventListener('click', function () {
  var ta = $('diagText'); if (!ta) return;
  ta.focus(); ta.select();
  try { if (navigator.clipboard) navigator.clipboard.writeText(ta.value); } catch (e) {}
  try { document.execCommand('copy'); } catch (e) {}
});
$('diagClear').addEventListener('click', function () {
  diagBuf = []; diagDirty = true; diagFlush();
  var ta = $('diagText'); if (ta) ta.value = '';
});
$('calibClose').addEventListener('click', function () { closeCalib(); });
$('calibCancelBtn').addEventListener('click', function () { closeCalib(); });
$('calibStartBtn').addEventListener('click', function () { startCalib(); });
$('calibRetryBtn').addEventListener('click', function () { startCalib(); });
$('calibApplyBtn').addEventListener('click', function () { applyCalib(); });
$('calibPad').addEventListener('pointerdown', function (e) { e.preventDefault(); calibTap(); });

/* ---------------- HUD ---------------- */
var lastHud = {};
var progFillEl = null;
/* 進行バーは width の毎フレーム書き換え（レイアウト計算が走る）ではなく
   transform: scaleX で進める。要否参照もキャッシュする */
function setProgFrac(frac) {
  var pf = progFillEl || (progFillEl = $('progFill'));
  if (pf) pf.style.transform = 'scaleX(' + clamp(frac, 0, 1) + ')';
}
function updateHUD(force) {
  /* v154: コンボ表示はステージ内（レーン下・右）の大表示だけに一本化
     （v151 で実施。本人の指示「コンボ数ふたつも要らない。下だけ残して」）。
     HUD側のコンボピルは廃止。対戦の vsRow コンボは対戦情報として別に残る */
  var sc = String(score), gp = Math.round(gauge) + '%';
  /* スコア表示は追従カウンタ（drawScene）が滑らかに進める。ここでは
     強制時（開始・リセット）だけ実スコアへ即座に合わせる */
  if (force) { displayScore = score; $('hudScore').textContent = sc.replace(/\B(?=(\d{3})+(?!\d))/g, ','); lastHud.sc = sc; }
  if (force || lastHud.gp !== gp) {
    $('gaugeFill').style.width = gauge + '%';
    $('gaugeFill').style.setProperty('--soul-rest', (100 - gauge) + '%');
    $('gaugePct').textContent = gp;
    $('gaugeWrap').classList.toggle('clear', gauge >= CLEAR_LINE);
    lastHud.gp = gp;
  }
  if (mode === 'online') {
    $('vsMeScore').textContent = score.toLocaleString();
    $('vsMeCombo').textContent = combo >= 2 ? combo + 'コンボ' : '';
    $('vsMeGauge').style.width = gauge + '%';
  }
}

/* ---------------- 描画（Canvas） ---------------- */
function initParticles(theme) {
  var arr = [];
  var n = fxScale() < 1 ? 18 : 34; /* v156: 自動軽量化中は背景パーティクルを減らす */
  for (var i = 0; i < n; i++) arr.push({ x: Math.random(), y: Math.random(), s: 0.4 + Math.random() * 0.9, ph: Math.random() * 6.28, sp: 0.02 + Math.random() * 0.05 });
  return arr;
}
// Some media clocks repeat the same sample position for the first few
// callbacks. Only interpolate the lane. Judgement always reads the device.
var laneTime = 0;
function followStartClock(dt) {
  var d=songTime-playStartPos;
  if (!playing || paused || realFrozen || !curSong.real || d<-.55 || d>.4 || dt>.09) {
    laneTime=songTime;return;
  }
  if (!realStarted) {
    laneTime=songTime-.024*clamp(1+d/.55,0,1);
  } else {
    var fade=clamp(1-Math.max(0,d)/.4,0,1);
    var expected=laneTime + dt;
    var correction=clamp((songTime-expected)*.23,-dt*.55,dt*.55);
    laneTime=clamp(expected+correction,songTime-.024*fade,songTime+.022*fade);
  }
}
var lastFrame = performance.now();
function draw() {
  requestAnimationFrame(draw);
  var now = performance.now();
  var rawDt = (now - lastFrame) / 1000;
  var dt = Math.min(0.05, rawDt); lastFrame = now;
  fpsSample(rawDt); /* v156: FPS リングバッファ（演奏中のみ蓄積） */
  if (!CW) fitCanvas();
  ensureCanvasSize(); /* v132: 裏解像度／変換／枠とのズレを自己修復（寸法が合っていれば読み取りのみ） */
  if (paused) {
    songTime = pausedSongTime; /* ポーズ中は譜面時計を凍結する */
  } else if (playing && curSong && curSong.real) {
    /* 実音源の時計：再生中は audio.currentTime、カウントダウン中は予定時刻からの経過、
       自動一時停止中は凍結する */
    var rel = realAudio[curSong.id];
    if (realFrozen) { /* songTime は据え置き */ }
    else if (realStarted && rel && rel.el) { songTime = rel.el.currentTime; ctSample(rel.el.currentTime, dt); /* v156: 曲時計の増分異常を数える */ }
    else songTime = realLeadTime();
    autoAdvance();
    sweepMiss();
    setProgFrac(songTime / curData.duration);
    if (songTime > curData.duration + 0.9) { finishSong(); }
  } else if (playing && AC) {
    songTime = AC.currentTime - startCtx;
    autoAdvance();
    sweepMiss();
    setProgFrac(songTime / curData.duration);
    if (songTime > curData.duration + 0.9) { finishSong(); }
  }
  followStartClock(rawDt);
  drumPulse.don = Math.max(0, drumPulse.don - dt * 5);
  drumPulse.katsu = Math.max(0, drumPulse.katsu - dt * 5);
  if (playing && !paused) diagTick(now); /* v136: 診断ハートビート（約5秒間隔・内部で間引き） */
  zoneFlash.don = Math.max(0, zoneFlash.don - dt * 4.2);
  zoneFlash.katsu = Math.max(0, zoneFlash.katsu - dt * 4.2);
  /* v134: 描画系の例外隔離。rAF は先頭で再登録済みのため例外でループ自体は
     止まらないが、毎フレーム同じ箇所で投げ続けると画面だけ凍る。シーン描画が
     30フレーム連続で失敗したら、スプライト経路を切り離してベクタ描画の
     フォールバックに落とし、自己回復させる（見た目の系統は同じ） */
  try { updateMascotAnim(now); } catch (e) {}
  try { drawScene(now / 1000, dt); sceneErrStreak = 0; }
  catch (e) {
    sceneErrStreak++;
    if (sceneErrStreak >= 30 && !spriteKill) { spriteKill = true; sceneErrStreak = 0; }
  }
}
var sceneErrStreak = 0, spriteKill = false;

/* fitCanvas 側がサイズ変更時に破棄するキャッシュ置き場（現行プレイ画面は
   グラデーションを使わないため中身は空のまま） */
var gradCache = {};
/* 背景は静止画なのでオフスクリーンに焼いて使い回し、毎フレームは drawImage だけにする */
var bgSpriteCache = {};
function getBgSprite(theme, state, stageTop) {
  if (spriteKill) return null;
  var key = theme + ':' + (state || 'normal') + ':' + CW + 'x' + CH + ':' + Math.round(stageTop || 0);
  if (bgSpriteCache[key]) return bgSpriteCache[key];
  var sp = null;
  try {
    var c = document.createElement('canvas');
    if (c && typeof c.getContext === 'function') {
      c.width = Math.max(2, Math.round(CW)); c.height = Math.max(2, Math.round(CH));
      var x = c.getContext('2d');
      if (x) {
        /* 完全マット：背景は暗いベタ塗り1色（グラデーション・ビネットなし）。
           明度を落とし、暗いレーン帯とノーツが主役になる階層にする */
        x.fillStyle = theme === 'chip' ? '#11163a' : (theme === 'rock' ? '#1d1016' : (theme === 'idol' ? '#2a1028' : (theme === 'jazz' ? '#0d1526' : '#20101c')));
        x.fillRect(0, 0, CW, CH);
        /* 祭りステージ（下半分）も同じ静止画へ焼き込み、
           毎フレームの大きな転写を1枚に抑える */
        if (stageTop) {
          x.save(); x.translate(0, stageTop);
          drawStageArt(x, state || 'normal', stageTop);
          x.restore();
        }
        sp = c;
      }
    }
  } catch (e) { sp = null; }
  if (Object.keys(bgSpriteCache).length > 6) bgSpriteCache = {};
  bgSpriteCache[key] = sp;
  return sp;
}
/* 角丸パスの context 指定版（roundRect は本画面の ctx 専用のため、焼き込み用） */
function rrPath(x, px, py, w, h, r) {
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r);
  x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r);
  x.arcTo(px, py, px + w, py, r);
  x.closePath();
}
/* レーン帯の静的部分。本家実測どおり暗色マットベタ＋小節線のみ
   （木レール・暖簾目・溝・グラデーション・ハイライト・落ち影なし）。
   フィーバー時は面全体を暗い赤橙ベタへ色替えする（脈動・発光なし）。
   (CW, CH, laneY, laneH) キーでオフスクリーンへ焼いて使い回す */
function drawLaneBandStatic(x, W, laneY, laneH, judgeX, state) {
  var fever = state === 'fever';
  var top = laneY - laneH / 2;
  x.fillStyle = fever ? '#641c12' : '#2e1418';
  x.fillRect(0, top, W, laneH);
  /* 上下の境界線（平坦な細線のみ） */
  x.fillStyle = fever ? '#a03a24' : '#4a2a30';
  x.fillRect(0, top, W, 2);
  x.fillRect(0, top + laneH - 2, W, 2);
  /* 小節線（薄い縦線のみ） */
  x.strokeStyle = 'rgba(255,255,255,.13)'; x.lineWidth = 1.4;
  for (var bx = judgeX + 72; bx < W - 6; bx += 72) {
    x.beginPath(); x.moveTo(bx, top + 4); x.lineTo(bx, top + laneH - 4); x.stroke();
  }
  /* 判定位置の縦線（枠の上下へ伸ばし、中心合わせを読みやすくする） */
  x.fillStyle = 'rgba(255,255,255,.22)';
  x.fillRect(judgeX - 1, top + 2, 2, laneH - 4);
}
var laneSpriteCache = {};
function getLaneSprite(laneY, laneH, judgeX, state) {
  if (spriteKill) return null;
  var key = (state || 'normal') + ':' + CW + 'x' + CH + ':' + laneY.toFixed(1) + ':' + laneH.toFixed(1);
  if (key in laneSpriteCache) return laneSpriteCache[key];
  var sp = null;
  try {
    var y0 = Math.floor(laneY - laneH / 2) - 2;
    var y1 = Math.ceil(laneY + laneH / 2) + 2;
    var c = document.createElement('canvas');
    if (c && typeof c.getContext === 'function') {
      c.width = Math.max(2, Math.round(CW * DPR)); c.height = Math.max(2, Math.round((y1 - y0) * DPR));
      var x = c.getContext('2d');
      if (x) {
        x.setTransform(DPR, 0, 0, DPR, 0, -y0 * DPR);
        drawLaneBandStatic(x, CW, laneY, laneH, judgeX, state);
        sp = { c: c, y0: y0, h: y1 - y0 };
      }
    }
  } catch (e) { sp = null; }
  if (Object.keys(laneSpriteCache).length > 4) laneSpriteCache = {};
  laneSpriteCache[key] = sp;
  return sp;
}
/* グロー系スプライトは完全マット化で全廃（変数は診断・統計の参照用に残す） */
var glowSpriteCacheT = {};
/* ============================================================
   プレイ画面UI（2026-12-10 本家実測ベースで再作り直し）
   譜面の読みやすさ絶対優先・完全マット：ベタ塗り＋白縁＋黒輪郭のみ。
   ハイライト・光沢グラデーション・内影・ベベル・落ち影・ハロー・
   発光は全要素から除去した。本家実測の目標値:
   ノーツ直径31px・判定枠外径37px（本人の実機指定でv203以前の実寸へ復帰）、
   ドン#E5381A／カッ#4BCCBE、白縁≒直径8%・黒輪郭≒3.5%、顔は直径40%幅の
   黒線画、判定文字は判定枠真上・高さ画面高3.5〜5%。
   毎フレームは drawImage と scale/alpha のみ。shadowBlur・filter・
   毎フレームのグラデーション生成・fillText はプレイ中ループから排除
   （フォント未着時の一時フォールバックと spriteKill 時の平坦描画を除く）。
   キャッシュは全て上限つき（無制限増殖禁止）。
   ============================================================ */
var DISPLAY_FONT = "'TaikoDisplay','Hiragino Maru Gothic ProN','Hiragino Kaku Gothic ProN',sans-serif";
// 演奏用は縦横・解像度・表示モードにかかわらず v270 と同じ CSS px。
function noteRadius() { return 15.5; }
function judgeRadius() { return 18.5; }
function judgeTextPx() { return Math.round(clamp((CH || 600) * 0.045, 20, 38)); }
function comboDigitPx() { return (CH >= CW) ? 42 : 36; }
var displayFontReady = false, displayFontTried = false;
function ensureDisplayFont() {
  if (displayFontReady || displayFontTried) return;
  displayFontTried = true;
  try {
    if (document.fonts && document.fonts.load) {
      document.fonts.load('800 40px "TaikoDisplay"', '良可不可魂０１２３４５６７８９コンボ！ドンカツ').then(function () {
        displayFontReady = true;
        /* フォント到着前に焼かれた文字入りスプライトを捨てて焼き直させる */
        judgeSpriteCache = {}; digitSpriteCache = {}; comboLabelCache = {}; bannerSpriteCache = {};
        drumSpriteCache = {}; guideSpriteCache = {};
        warmPlayuiSprites();
      }, function () { /* 読めなければシステム丸ゴシックのまま（表示は止めない） */ });
    }
  } catch (e) {}
}
ensureDisplayFont();
/* 見た目の状態（ルールは変えず既存のゲージ・コンボ・サビから分岐するだけ） */
var lastPlayState = '';
function playStateNow() {
  if (!playing) return 'normal';
  if (gauge >= CLEAR_LINE && chorusMix > 0.5) return 'fever';
  if (gauge >= CLEAR_LINE || combo >= 50) return 'good';
  return 'normal';
}
function applyPlayStateClass(st) {
  if (st === lastPlayState) return;
  lastPlayState = st;
  var m = $('mascotStage');
  if (m) { m.classList.toggle('good', st === 'good'); m.classList.toggle('fever', st === 'fever'); }
}
function easeOutElastic(k) {
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  var c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * k) * Math.sin((k * 10 - 0.75) * c4) + 1;
}
/* 文字スプライトの汎用焼き込み：暗い縁取り＋ベタ塗りのみ（影・グラデーションなし）。
   2倍解像度で焼き、論理サイズを返す。displayFont 未着の固定語は焼かない
   （呼び出し側が null を受けてシステムフォントで一時描画する） */
function bakeTextSprite(text, px, col, fontStack, ss) {
  try {
    var SS = ss || 2, pad = Math.ceil(px * 0.22);
    var c = document.createElement('canvas');
    var x = c.getContext('2d');
    if (!x) return null;
    var font = '800 ' + px + 'px ' + (fontStack || DISPLAY_FONT);
    x.font = font;
    var tw = x.measureText(text).width;
    var W = Math.ceil(tw) + pad * 2, H = Math.ceil(px * 1.24) + pad * 2;
    c.width = W * SS; c.height = H * SS;
    x.scale(SS, SS);
    x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    var cx = W / 2, cy = H / 2 + px * 0.04;
    /* 完全マット：暗い縁取り＋ベタ塗りのみ（落ち影・白縁・縦グラデーションなし） */
    x.strokeStyle = '#1a0d08'; x.lineWidth = Math.max(3, px * 0.18);
    x.strokeText(text, cx, cy);
    x.fillStyle = col;
    x.fillText(text, cx, cy);
    return { c: c, w: W, h: H };
  } catch (e) { return null; }
}
/* 判定文字（良／可／不可）：本家比の大きさ（画面高3.5〜5%）でランクごとに焼く */
var judgeSpriteCache = {};
function getJudgeSprite(res) {
  if (!displayFontReady || spriteKill) return null;
  var px = judgeTextPx();
  var key = res + ':' + px;
  if (judgeSpriteCache[key]) return judgeSpriteCache[key];
  var sp = null;
  if (res === 'good') sp = bakeTextSprite('良', px, '#ffb03a');
  else if (res === 'ok') sp = bakeTextSprite('可', Math.round(px * 0.92), '#ffffff');
  else sp = bakeTextSprite('不可', Math.round(px * 0.82), '#9db8d8');
  if (Object.keys(judgeSpriteCache).length > 9) judgeSpriteCache = {};
  judgeSpriteCache[key] = sp;
  return sp;
}
/* コンボ全角数字：色段階4 × 10桁の固定キャッシュ（値ごとの焼き直しなし）。
   色はベタ塗り単色（グラデーションなし） */
var FW_DIGITS = '０１２３４５６７８９';
var COMBO_STAGES = ['#ffffff', '#ffc93c', '#ff9a3c', '#ff6a3c'];
function comboStage() { return combo >= 100 ? 3 : (combo >= 50 ? 2 : (combo >= 30 ? 1 : 0)); }
var digitSpriteCache = {}, comboLabelCache = {}, bannerSpriteCache = {};
function getDigitSprite(d, stage) {
  if (!displayFontReady || spriteKill) return null;
  var px = comboDigitPx();
  var key = stage + ':' + d + ':' + px;
  if (digitSpriteCache[key]) return digitSpriteCache[key];
  var sp = bakeTextSprite(FW_DIGITS.charAt(d), px, COMBO_STAGES[stage], null, 1.5);
  if (Object.keys(digitSpriteCache).length > 80) digitSpriteCache = {};
  digitSpriteCache[key] = sp;
  return sp;
}
function getComboLabelSprite(stage) {
  if (!displayFontReady || spriteKill) return null;
  if (comboLabelCache[stage]) return comboLabelCache[stage];
  var sp = bakeTextSprite('コンボ', 16, COMBO_STAGES[stage], null, 1.5);
  comboLabelCache[stage] = sp;
  return sp;
}
/* 節目バナー（50コンボごと）：譜面・大太鼓と競合しないよう小さく。上限8枚 */
function getBannerSprite(n) {
  if (!displayFontReady || spriteKill) return null;
  if (bannerSpriteCache[n]) return bannerSpriteCache[n];
  var s = String(n), fw = '';
  for (var i = 0; i < s.length; i++) fw += FW_DIGITS.charAt(+s.charAt(i));
  var sp = bakeTextSprite(fw + 'コンボ！', 22, COMBO_STAGES[3], null, 1.5);
  if (Object.keys(bannerSpriteCache).length > 8) bannerSpriteCache = {};
  bannerSpriteCache[n] = sp;
  return sp;
}
var milestoneShown = 0, milestoneT = -1e9, celebrations = [];
var displayScore = 0;
/* バースト形状スプライト（リング／星／雫）：色ごとに1枚 */
var shapeSpriteCache = {};
function getShapeSprite(kind, col) {
  if (spriteKill) return null;
  var key = kind + ':' + col;
  if (shapeSpriteCache[key]) return shapeSpriteCache[key];
  var sp = null;
  try {
    var S = 64, c = document.createElement('canvas');
    c.width = S; c.height = S;
    var x = c.getContext('2d');
    if (x) {
      /* 完全マット：平坦な輪・星・雫のみ（放射グラデーション・白芯・ハイライトなし） */
      if (kind === 'ring') {
        x.beginPath(); x.arc(32, 32, 27, 0, 6.29);
        x.lineWidth = 6; x.strokeStyle = 'rgba(' + col + ',.95)'; x.stroke();
      } else if (kind === 'star') {
        x.translate(32, 32);
        x.fillStyle = col;
        x.beginPath();
        for (var i = 0; i < 8; i++) {
          var a = i * Math.PI / 4, r1 = i % 2 ? 9 : 28;
          var px = Math.cos(a) * r1, py = Math.sin(a) * r1;
          if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
        }
        x.closePath(); x.fill();
      } else { /* drop */
        x.translate(32, 32);
        x.fillStyle = col;
        x.beginPath(); x.ellipse(0, 0, 23, 10, 0, 0, 6.29); x.fill();
      }
      sp = c;
    }
  } catch (e) { sp = null; }
  if (Object.keys(shapeSpriteCache).length > 10) shapeSpriteCache = {};
  shapeSpriteCache[key] = sp;
  return sp;
}
/* 平面二重円の判定枠◎（通常／フィーバー）：外径37px（v203以前の実寸）。
   ハロー・内側淡面・影・三角装飾なし。フィーバーは外円の色替えのみ */
var frameSpriteCache = {};
function getFrameSprite(state, laneH) {
  if (spriteKill) return null;
  var R = judgeRadius(laneH || 100);
  var key = state + ':' + Math.round(R * 2);
  if (frameSpriteCache[key]) return frameSpriteCache[key];
  var sp = null;
  try {
    var pad = 4, L = (R + pad) * 2, SS = 2;
    var c = document.createElement('canvas');
    c.width = Math.round(L * SS); c.height = Math.round(L * SS);
    var x = c.getContext('2d');
    x.scale(SS, SS);
    var cx = L / 2, cy = L / 2;
    var lw = Math.max(3, R * 0.13);
    x.beginPath(); x.arc(cx, cy, R - lw / 2, 0, 6.29);
    x.lineWidth = lw; x.strokeStyle = state === 'fever' ? '#ffc93c' : '#ffffff'; x.stroke();
    x.beginPath(); x.arc(cx, cy, R * 0.72, 0, 6.29);
    x.lineWidth = Math.max(2, R * 0.07); x.strokeStyle = 'rgba(255,255,255,.55)'; x.stroke();
    x.beginPath(); x.arc(cx, cy, 2, 0, 6.29);
    x.fillStyle = 'rgba(255,255,255,.55)'; x.fill();
    sp = { c: c, size: L };
  } catch (e) { sp = null; }
  if (Object.keys(frameSpriteCache).length > 8) frameSpriteCache = {};
  frameSpriteCache[key] = sp;
  return sp;
}
/* 踊り子（法被のシルエット＋色）：舞台の左右で拍に合わせて跳ねる */
var dancerSpriteCache = {};
function getDancerSprite(variant) {
  if (spriteKill) return null;
  if (dancerSpriteCache[variant]) return dancerSpriteCache[variant];
  var sp = null;
  try {
    var W = 46, H = 58, SS = 2;
    var c = document.createElement('canvas');
    c.width = W * SS; c.height = H * SS;
    var x = c.getContext('2d');
    x.scale(SS, SS);
    var happi = variant ? '#b03a30' : '#33507e';
    x.lineCap = 'round';
    /* 腕（万歳） */
    x.strokeStyle = happi; x.lineWidth = 6;
    x.beginPath(); x.moveTo(16, 26); x.lineTo(6, 12); x.stroke();
    x.beginPath(); x.moveTo(30, 26); x.lineTo(40, 12); x.stroke();
    x.strokeStyle = '#d9b48c'; x.lineWidth = 4.4;
    x.beginPath(); x.moveTo(6, 12); x.lineTo(4, 7); x.stroke();
    x.beginPath(); x.moveTo(40, 12); x.lineTo(42, 7); x.stroke();
    /* 脚 */
    x.strokeStyle = '#33200f'; x.lineWidth = 5.4;
    x.beginPath(); x.moveTo(19, 44); x.lineTo(15, 54); x.stroke();
    x.beginPath(); x.moveTo(27, 44); x.lineTo(31, 54); x.stroke();
    /* 法被（ベタ塗り。グラデーションなし） */
    x.fillStyle = happi;
    x.beginPath();
    x.moveTo(14, 22); x.lineTo(32, 22); x.lineTo(35, 46); x.lineTo(11, 46);
    x.closePath(); x.fill();
    x.strokeStyle = 'rgba(58,28,8,.6)'; x.lineWidth = 1.4; x.stroke();
    x.fillStyle = '#d8cbb2'; x.fillRect(12.5, 34, 21, 4);
    x.beginPath(); x.arc(23, 28, 3.6, 0, 6.29); x.fillStyle = '#d8cbb2'; x.fill();
    /* 頭＋鉢巻き */
    x.beginPath(); x.arc(23, 14, 8, 0, 6.29); x.fillStyle = '#d9b48c'; x.fill();
    x.strokeStyle = 'rgba(58,28,8,.45)'; x.lineWidth = 1.2; x.stroke();
    x.fillStyle = variant ? '#d8cbb2' : '#b03a30'; x.fillRect(14.6, 8.4, 16.8, 4.6);
    x.beginPath(); x.arc(23, 10.7, 2, 0, 6.29); x.fillStyle = variant ? '#b03a30' : '#d8cbb2'; x.fill();
    x.fillStyle = '#33200f';
    x.beginPath(); x.arc(20, 15.4, 1.1, 0, 6.29); x.fill();
    x.beginPath(); x.arc(26, 15.4, 1.1, 0, 6.29); x.fill();
    x.strokeStyle = '#33200f'; x.lineWidth = 1.3;
    x.beginPath(); x.arc(23, 16.4, 2.6, 0.25, Math.PI - 0.25); x.stroke();
    sp = { c: c, w: W, h: H };
  } catch (e) { sp = null; }
  dancerSpriteCache[variant] = sp;
  return sp;
}
/* 祭りステージ（下半分）の絵：背景スプライトへ状態別に焼き込む。
   完全マット＋減光（ベタ塗りのみ、放射光線・ハロー・暖簾帯なし）で
   レーンとノーツが主役になる階層にする。
   x は stageTop だけ平行移動済みの context、ローカル座標で描く */
function drawStageArt(x, state, topY) {
  var H = Math.max(40, CH - topY);
  {
    {
      var fever = state === 'fever', good = state !== 'normal';
      x.fillStyle = fever ? '#3d1a24' : (good ? '#331a2c' : '#2b1626');
      x.fillRect(0, 0, CW, H);
      /* 櫓のシルエット（左右） */
      [0.06, 0.94].forEach(function (fx) {
        var tx = CW * fx, tw = Math.min(88, CW * 0.19), th = H * 0.62, ty = H * 0.80 - th;
        x.fillStyle = 'rgba(26,10,16,.72)';
        x.fillRect(tx - tw / 2, ty + th * 0.20, tw, th * 0.80);
        /* 浅い屋根＋軒 */
        x.beginPath();
        x.moveTo(tx - tw * 0.78, ty + th * 0.22); x.lineTo(tx, ty + th * 0.05); x.lineTo(tx + tw * 0.78, ty + th * 0.22);
        x.lineTo(tx + tw * 0.62, ty + th * 0.22); x.lineTo(tx, ty + th * 0.11); x.lineTo(tx - tw * 0.62, ty + th * 0.22);
        x.closePath(); x.fill();
        x.fillRect(tx - tw * 0.62, ty + th * 0.20, tw * 1.24, 4);
        /* 櫓の横桟 */
        x.fillStyle = 'rgba(216,203,178,.14)';
        x.fillRect(tx - tw / 2, ty + th * 0.48, tw, 3);
        x.fillRect(tx - tw / 2, ty + th * 0.72, tw, 3);
        x.fillStyle = 'rgba(201,160,90,.55)';
        for (var li = 0; li < 4; li++) {
          x.beginPath(); x.arc(tx - tw * 0.3 + (li % 2) * tw * 0.6, ty + th * (0.38 + Math.floor(li / 2) * 0.24), 3, 0, 6.29); x.fill();
        }
      });
      /* 提灯の列（たわんだ紐に沿って。ハローなし・減光したベタ塗り） */
      var rows = 2;
      for (var row = 0; row < rows; row++) {
        var baseY = 16 + row * Math.max(26, H * 0.13);
        var sag = 14 + row * 5;
        x.strokeStyle = 'rgba(20,8,10,.55)'; x.lineWidth = 1.6;
        x.beginPath(); x.moveTo(-6, baseY);
        x.quadraticCurveTo(CW / 2, baseY + sag * 2, CW + 6, baseY); x.stroke();
        var n = Math.max(5, Math.round(CW / 64));
        for (var i = 0; i < n; i++) {
          var fx2 = (i + 0.5) / n;
          var lx = fx2 * CW;
          var ly = baseY + sag * 2 * (1 - Math.pow(2 * fx2 - 1, 2)) + 12;
          var col = (i + row) % 3 === 0 ? '#a85a44' : ((i + row) % 3 === 1 ? '#b08d4f' : '#a04a56');
          x.fillStyle = col;
          x.beginPath(); x.ellipse(lx, ly, 9.5, 12, 0, 0, 6.29); x.fill();
          x.strokeStyle = 'rgba(90,30,10,.35)'; x.lineWidth = 1;
          x.beginPath(); x.ellipse(lx, ly, 4.6, 12, 0, 0, 6.29); x.stroke();
          x.fillStyle = 'rgba(60,20,10,.85)';
          x.fillRect(lx - 4.5, ly - 14.5, 9, 3.4); x.fillRect(lx - 4.5, ly + 11.4, 9, 3.4);
        }
      }
      /* 舞台の床（板張り。ベタ塗り） */
      var floorY = H * 0.80;
      x.fillStyle = '#4a3220'; x.fillRect(0, floorY, CW, H - floorY);
      x.strokeStyle = 'rgba(58,28,8,.4)'; x.lineWidth = 1.4;
      for (var pi = 1; pi < 4; pi++) {
        var py = floorY + (H - floorY) * pi / 4;
        x.beginPath(); x.moveTo(0, py); x.lineTo(CW, py); x.stroke();
      }
      for (var vi = 0; vi <= 10; vi++) {
        x.beginPath(); x.moveTo(CW * vi / 10, floorY);
        x.lineTo(CW * (vi / 10 - 0.5) * 1.35 + CW / 2, H); x.stroke();
      }
      x.fillStyle = 'rgba(216,203,178,.18)'; x.fillRect(0, floorY, CW, 2.4);
      /* 紙吹雪（決定的配置。発光なし・数を絞って減光） */
      var confCols = ['#b08d4f', '#a05a74', '#5a7a94', '#b8ab90'];
      var confN = fever ? 28 : (good ? 18 : 10);
      for (var ci = 0; ci < confN; ci++) {
        var hx = (hashStr('cfx' + ci) % 1000) / 1000 * CW;
        var hy = (hashStr('cfy' + ci) % 1000) / 1000 * H * 0.78;
        x.save(); x.translate(hx, hy); x.rotate((hashStr('cfr' + ci) % 360) * Math.PI / 180);
        x.globalAlpha = 0.35;
        x.fillStyle = confCols[ci % 4];
        x.fillRect(-3, -1.8, 6, 3.6);
        x.restore();
      }
      x.globalAlpha = 1;
      /* 観客の頭（最下段のシルエット） */
      x.fillStyle = 'rgba(18,6,12,.88)';
      var heads = Math.max(7, Math.round(CW / 52));
      for (var hi = 0; hi < heads; hi++) {
        var hxx = (hi + 0.5) / heads * CW + ((hashStr('hd' + hi) % 13) - 6);
        var hr = 13 + (hashStr('hr' + hi) % 7);
        x.beginPath(); x.arc(hxx, H + hr * 0.24, hr, 0, 6.29); x.fill();
      }
    }
  }
}
/* 固定文・記号の焼き込み（案内文／ハート／音符） */
var guideSpriteCache = {};
function getGuideSprite(key) {
  if (spriteKill) return null;
  if (guideSpriteCache[key]) return guideSpriteCache[key];
  var sp = null;
  var sys = "'Hiragino Maru Gothic ProN','Hiragino Kaku Gothic ProN',sans-serif";
  if (key === 'guide') sp = bakeTextSprite('音符が判定枠に重なったら叩こう！', 15, '#ffffff', sys);
  else if (key === 'menu1') sp = bakeTextSprite('曲を選んで演奏スタート！', 21, '#ffffff', sys);
  else if (key === 'menu2') sp = bakeTextSprite('上のレーンを音符が流れてくるよ', 13, '#ffffff', sys);
  else if (key === 'heart' || key === 'note') {
    try {
      var c = document.createElement('canvas'); c.width = 64; c.height = 64;
      var x = c.getContext('2d');
      if (key === 'heart') {
        x.translate(32, 34); x.scale(1.55, 1.55);
        x.fillStyle = '#c44a72';
        x.beginPath();
        x.moveTo(0, 10);
        x.bezierCurveTo(-16, -4, -9, -16, 0, -7);
        x.bezierCurveTo(9, -16, 16, -4, 0, 10);
        x.fill();
      } else {
        x.font = '800 42px ' + sys; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillStyle = 'rgba(160,175,220,.8)';
        x.fillText('♪', 32, 34);
      }
      sp = { c: c, w: 32, h: 32 };
    } catch (e) { sp = null; }
  }
  guideSpriteCache[key] = sp;
  return sp;
}
function drawGuideSprite(key, cx, cy, scale) {
  var sp = getGuideSprite(key);
  if (!sp) return false;
  var s = scale || 1;
  ctx.drawImage(sp.c, cx - sp.w * s / 2, cy - sp.h * s / 2, sp.w * s, sp.h * s);
  return true;
}
/* 演奏前の焼き込み（選曲中／開始直後）。演奏中に初めて焼くことによる
   フレーム落ちを避ける。フォント未着の文字は焼かず、到着時に焼き直す */
var playuiWarmed = false;
function warmPlayuiSprites() {
  try {
    getDancerSprite(0); getDancerSprite(1);
    getShapeSprite('ring', '255,110,90'); getShapeSprite('ring', '87,183,232');
    getShapeSprite('star', '#ff8a6a'); getShapeSprite('star', '#57b7e8');
    getShapeSprite('drop', '#ff8a6a'); getShapeSprite('drop', '#57b7e8'); getShapeSprite('drop', '#ffb03a');
    ['guide', 'menu1', 'menu2', 'katsuL', 'katsuR', 'outer', 'heart', 'note'].forEach(getGuideSprite);
    if (CW && CH) {
      var lg = laneGeom();
      getFrameSprite('normal', lg.h); getFrameSprite('fever', lg.h);
      for (var ne = 0; ne < 3; ne++) { getNoteSprite(true, ne, lg.h); getNoteSprite(false, ne, lg.h); }
      var stageTop = lg.y + lg.h / 2 + 8;
      var theme = curSong ? curSong.theme : 'wafu';
      getBgSprite(theme, 'normal', stageTop);
      getBgSprite(theme, 'good', stageTop);
      getBgSprite(theme, 'fever', stageTop);
      getLaneSprite(lg.y, lg.h, lg.judgeX, 'normal');
      getLaneSprite(lg.y, lg.h, lg.judgeX, 'fever');
    }
    if (displayFontReady) {
      getJudgeSprite('good'); getJudgeSprite('ok'); getJudgeSprite('bad');
      for (var st = 0; st < 4; st++) {
        getComboLabelSprite(st);
        for (var d = 0; d < 10; d++) getDigitSprite(d, st);
      }
      playuiWarmed = true;
    }
  } catch (e) {}
}
/* スプライトキャッシュの棚卸し（性能報告・テスト用） */
function playuiStats() {
  var px = 0, counts = {};
  function add(name, obj) {
    var n = 0;
    Object.keys(obj).forEach(function (k) {
      var v = obj[k];
      var c = v && (v.c || v);
      if (c && c.width) { px += c.width * c.height; n++; }
    });
    counts[name] = n;
  }
  add('judge', judgeSpriteCache); add('digit', digitSpriteCache);
  add('comboLabel', comboLabelCache); add('banner', bannerSpriteCache);
  add('shape', shapeSpriteCache); add('frame', frameSpriteCache);
  add('dancer', dancerSpriteCache);
  add('guide', guideSpriteCache); add('lane', laneSpriteCache);
  add('bg', bgSpriteCache); add('note', noteSprites);
  counts.drum = 0;
  Object.keys(drumSpriteCache).forEach(function (k) {
    var e = drumSpriteCache[k];
    if (!e) return;
    [e.body, e.face, e.faceLit, e.label].forEach(function (sp) {
      if (sp && sp.c) { px += sp.c.width * sp.c.height; counts.drum++; }
    });
  });
  return {
    fontReady: displayFontReady, state: lastPlayState,
    spritePx: px, spriteMB: Math.round(px * 4 / 1048576 * 100) / 100,
    mainPx: cv.width * cv.height, mainMB: Math.round(cv.width * cv.height * 4 / 1048576 * 100) / 100,
    counts: counts, bursts: bursts.length, hitFx: hitFx.length, flyNotes: flyNotes.length, popups: popups.length
  };
}
function festivalBarTime(bar) {
  var step = bar * (curSong.beatsPerBar || 4) * 4;
  return curSong.real ? gridTime(curSong, step) : step * curData.stepDur;
}
function drawFestival(t, lg, playState, use3d) {
  var now = performance.now();
  var step = curSong.real ? gridStepAt(curSong, laneTime) : laneTime / curData.stepDur;
  var endStep = curSong.real ? gridStepAt(curSong, laneTime + curApproach) : (laneTime + curApproach) / curData.stepDur;
  while (popups.length && now - popups[0].t0 >= 500) popups.shift();
  while (celebrations.length && now - celebrations[0].t0 >= 1080) celebrations.shift();
  while (flyNotes.length && now - flyNotes[0].t0 >= 680) flyNotes.shift();
  while (hitFx.length && now - hitFx[0].t0 >= 680) hitFx.shift();
  while (drumWaves.length && now - drumWaves[0].t0 >= 520) drumWaves.shift();
  var barSteps = (curSong.beatsPerBar || 4) * 4;
  var state = {
    w:CW, h:CH, dpr:DPR, lg:lg, use3d:use3d, parade:isAutoPlay() || window.__pwSpectating, drum:bigDrumGeom(),
    radius:noteRadius(), targetRadius:judgeRadius(), fxScale:fxScale(), effects:effectSelect.value, celebrations:celebrations,
    now:now, beat:step / 4, score:displayScore, combo:combo, fever:playState === 'fever',
    difficulty:$('hudDiff').textContent, chart:chart, first:notePtr, time:laneTime, approach:curApproach,
    firstBar:Math.floor(step / barSteps), lastBar:Math.ceil(endStep / barSteps), barTime:festivalBarTime,
    hits:hitFx, popups:popups, flying:flyNotes
  };
  if (!use3d) ctx.clearRect(0, 0, CW, CH);
  TaikoFestival.stage(ctx, state);
  if (!use3d) { pwSkinBackdrop(t); if (!state.parade) drawBigDrum(t); }
  if (use3d && pw3d.holdStage) {
    // 固定した3D舞台でも空打ちを含め、面と縁を打ち分けた瞬間が分かるようにする。
    var bd = state.drum;
    if (drumPulse.don || drumPulse.katsu) {
      ctx.save();
      ctx.beginPath(); ctx.arc(bd.x,bd.y,bd.R * .88,0,Math.PI*2);
      ctx.fillStyle = 'rgba(255,91,37,' + drumPulse.don * .33 + ')'; ctx.fill();
      ctx.strokeStyle = 'rgba(47,227,255,' + drumPulse.katsu * .88 + ')';
      ctx.lineWidth = bd.R * .125; ctx.stroke();
      ctx.restore();
    }
    drawDrumRipples(bd);
  }
  TaikoFestival.stageFx(ctx, state);
  TaikoFestival.lane(ctx, state);
  pwSkinLaneFrame(lg.top + lg.h / 2, lg.h);
  var age = now - milestoneT;
  if (milestoneShown >= 50 && age >= 0 && age < 900) {
    var banner = getBannerSprite(milestoneShown);
    if (banner) {
      var bx = lg.panel ? CW * .21 : CW * .5;
      ctx.globalAlpha = Math.min(1, (900 - age) / 240);
      ctx.drawImage(banner.c, bx - banner.w/2, lg.top + lg.h + 5, banner.w, banner.h);
    }
  }
  if (songTime < countdownEndPos()) drawGuideSprite('guide', CW / 2, lg.top + lg.h + 22);
}
function drawScene(t, dt) {
  var theme = curSong ? curSong.theme : 'wafu';
  var nowMs0 = performance.now();
  /* 50コンボごとのバナー。譜面を動かさず舞台側だけで祝う。 */
  if (playing && combo >= 50 && combo % 50 === 0 && combo !== milestoneShown) {
    milestoneShown = combo; milestoneT = nowMs0;
  }
  if (combo < milestoneShown) milestoneShown = 0;
  ctx.save();
  /* スコア追従カウンタ（表示値が実スコアへ滑らかに追いつく。DOM書き込みは整数が変わる時だけ） */
  if (playing && displayScore !== score) {
    var diff = score - displayScore;
    var step = Math.max(1, Math.round(Math.abs(diff) * Math.min(1, dt * 9)));
    displayScore += diff > 0 ? Math.min(diff, step) : -Math.min(-diff, step);
    var scTxt = String(displayScore).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var hs = $('hudScore');
    if (hs && hs.textContent !== scTxt) hs.textContent = scTxt;
  }
  /* 状態（通常／好調／フィーバー）は既存のゲージ・コンボ・サビから分岐するだけ。
     背景＋祭りステージは状態別に1枚へ焼き込み済み */
  var lg = laneGeom(), laneY = lg.y, laneH = lg.h, judgeX = lg.judgeX;
  var chorusTarget = (playing && curSong && inChorus(curSong, songTime)) ? 1 : 0;
  chorusMix += clamp(chorusTarget - chorusMix, -dt * 2.2, dt * 2.2);
  var playState = playStateNow();
  applyPlayStateClass(playState);
  var stageTop = laneY + laneH / 2 + 8;
  /* 3D表示: 舞台・レーン・ノーツ・判定枠・大太鼓は Three.js が描き、
     2Dキャンバスは透明化して判定文字・コンボ・飛翔ノーツ（魂円へ）・
     ヒット演出だけを重ねる。判定・時計・入力には一切触れない。
     3Dが未読込／失敗時は従来の2D描画へそのまま落ちる */
  var use3d = pwView3D();
  if (use3d) {
    ctx.clearRect(-6, -6, CW + 12, CH + 12);
    if (pwSkin3dDirty) pwSkinApply3D();
    try { pw3dRender(t, dt, lg, playState, theme); }
    catch (e) { pw3dFail(e); use3d = false; }
  }
  if (playing && window.TaikoFestival && !spriteKill) {
    try { drawFestival(t, lg, playState, use3d); }
    finally { ctx.restore(); }
    return;
  }
  if (!use3d) {
  var bgSp = getBgSprite(theme, playState, stageTop);
  if (bgSp) ctx.drawImage(bgSp, -6, -6, CW + 12, CH + 12);
  else {
    ctx.fillStyle = theme === 'chip' ? '#11163a' : (theme === 'rock' ? '#1d1016' : (theme === 'idol' ? '#2a1028' : (theme === 'jazz' ? '#0d1526' : '#20101c')));
    ctx.fillRect(-6, -6, CW + 12, CH + 12);
    ctx.fillStyle = playState === 'fever' ? '#3d1a24' : '#2b1626';
    ctx.fillRect(0, stageTop, CW, CH - stageTop);
  }
  drawBackdrop(theme, t, dt);
  pwSkinBackdrop(t);
  /* 踊り子：状態で人数が変わり、拍に合わせて跳ねる（drawImage のみ） */
  var dancerN = playState === 'fever' ? 6 : (playState === 'good' ? 4 : 2);
  var dancerH = clamp(CH * 0.105, 34, 66);
  var floorLine = stageTop + (CH - stageTop) * 0.80;
  var beatPh = 0;
  if (playing && curData) {
    var stepF2 = (curSong && curSong.real) ? gridStepAt(curSong, songTime) : (songTime / curData.stepDur);
    beatPh = stepF2 / 4 - Math.floor(stepF2 / 4);
  } else beatPh = (t * 1.6) % 1;
  for (var di = 0; di < dancerN; di++) {
    var dsp = getDancerSprite(di % 2);
    if (!dsp) break;
    var side = di % 2 === 0 ? -1 : 1;
    var rank = Math.floor(di / 2);
    var dx = CW / 2 + side * CW * (0.40 - rank * 0.105);
    var bob = Math.abs(Math.sin((beatPh + (di % 2) * 0.5) * Math.PI));
    var dScale = dancerH / dsp.h * (playState === 'fever' ? 1.08 : 1);
    var dw = dsp.w * dScale, dh = dsp.h * dScale;
    ctx.drawImage(dsp.c, dx - dw / 2, floorLine - dh - bob * dancerH * 0.10, dw, dh);
  }
  drawBigDrum(t);
  /* ── ノーツレーン帯（暗色マットベタ。フィーバーは色替えのみで脈動なし） ── */
  var laneSp = getLaneSprite(laneY, laneH, judgeX, playState === 'fever' ? 'fever' : 'normal');
  if (laneSp) ctx.drawImage(laneSp.c, 0, laneSp.y0, CW, laneSp.h);
  else { ctx.save(); drawLaneBandStatic(ctx, CW, laneY, laneH, judgeX, playState); ctx.restore(); }
  pwSkinLaneFrame(laneY, laneH);
  /* 判定枠は音符より先に描く（音符が枠に隠れないように） */
  drawDrum(judgeX, laneY, laneH, playState);
  }
  // 重い端末では描画済みの立体舞台を保持し、ノーツは毎フレーム手前で動かす。
  if (!use3d || pw3d.holdStage) {
  /* 流れる音符（常に太鼓より手前に描く） */
  if (playing || chart.length) {
    for (var i = 0; i < chart.length; i++) {
      var nt = chart[i];
      if (nt.judged) continue;
      var remain = nt.t - laneTime;
      if (remain < -0.25) continue;
      if (remain > curApproach) break;
      var x = judgeX + (remain / curApproach) * (CW - judgeX + 40);
      var ny = laneY;
      drawNote(x, ny, nt, laneH);
    }
  }
  } /* !use3d（2D描画）ここまで。以降は3D／2D共通のオーバーレイ演出 */
  // Paired paper fans frame the festival stage. Never enter the note lane.
  if (playing && CH>340 && CW>260) {
    ctx.save();
    for (var side=-1;side<=1;side+=2) {
      ctx.save();ctx.translate(side<0?0:CW,stageTop+10);ctx.scale(-side,1);
      var fan=Math.min(CW*.19,CH*.125);
      for (var j=0;j<10;j++) {
        var rad=j*Math.PI/20;
        ctx.fillStyle=j%2?'#c43726':'#f1c66f';
        ctx.beginPath();ctx.arc(0,0,fan,rad,rad+.159);ctx.arc(0,0,fan*.32,rad+.159,rad,true);ctx.closePath();ctx.fill();
        ctx.lineWidth=1.6;ctx.strokeStyle='#642933';
        ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(fan*Math.cos(rad),fan*Math.sin(rad));ctx.stroke();
      }
      ctx.strokeStyle='#ffdc80';ctx.lineWidth=3;
      ctx.beginPath();ctx.arc(0,0,fan*.91,0,1.57);ctx.stroke();ctx.restore();
    }
    ctx.restore();
  }
  if (playing && use3d && pw3d.holdStage && drumWaves.length) {
    var bd=bigDrumGeom(),ms=performance.now();
    ctx.save();
    for(var wv of drumWaves){
      var k=(ms-wv.t0)/310;if(k<0||k>1)continue;
      ctx.strokeStyle='rgba('+wv.col+','+(.85*(1-k))+')';ctx.lineWidth=4+5*(1-k);
      ctx.beginPath();ctx.arc(bd.x,bd.y,bd.R*(.34+.52*Math.sqrt(k)),0,Math.PI*2);ctx.stroke();
    }
    ctx.restore();
  }
  /* ヒットリング。生存フィルタは filter() の新規配列割り当てをやめ、
     順序を保ったままその場で詰め直す（毎フレームの GC 圧を下げる） */
  var nowMs = performance.now();
  var hw = 0, fi;
  for (fi = 0; fi < hitFx.length; fi++) { if (nowMs - hitFx[fi].t0 < 380) hitFx[hw++] = hitFx[fi]; }
  hitFx.length = hw;
  for (fi = 0; fi < hitFx.length; fi++) {
    var f = hitFx[fi];
    var k = (nowMs - f.t0) / 380;
    /* 平坦な輪1つだけ（中心閃光・二重リングなし）。後続ノーツに被らないよう
       最大でもノーツ直径の約1.9倍までに抑える */
    var ringSp = getShapeSprite('ring', f.col);
    var noteDia = noteRadius(laneH) * 2;
    ctx.save();
    if (ringSp) {
      ctx.globalAlpha = (1 - k) * 0.9;
      var rs = noteDia * (1.05 + k * 0.85);
      ctx.drawImage(ringSp, f.x - rs / 2, f.y - rs / 2, rs, rs);
    } else {
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.beginPath(); ctx.arc(f.x, f.y, noteDia * (0.52 + k * 0.42), 0, 6.29);
      ctx.strokeStyle = 'rgba(' + f.col + ',1)'; ctx.lineWidth = 4 * (1 - k) + 1; ctx.stroke();
    }
    ctx.restore();
  }
  /* ヒット時の飛沫（進行方向に伸びる雫）と星屑（その場詰め直し） */
  var bw = 0, bi;
  for (bi = 0; bi < bursts.length; bi++) { if (nowMs - bursts[bi].t0 < bursts[bi].life) bursts[bw++] = bursts[bi]; }
  bursts.length = bw;
  for (bi = 0; bi < bursts.length; bi++) {
    var b = bursts[bi];
    var age = (nowMs - b.t0) / 1000, k = (nowMs - b.t0) / b.life;
    var bx = b.x + b.vx * age, by = b.y + b.vy * age + 150 * age * age;
    /* 雫／星は焼き込み形状の回転＋拡大＋alpha のみ（固定プール・上限72） */
    var bsp = getShapeSprite(b.star ? 'star' : 'drop', b.col);
    ctx.save();
    ctx.globalAlpha = 1 - k;
    if (bsp) {
      var bs = b.r * (b.star ? 5.2 : 4.6) * (1 - k * 0.35);
      ctx.translate(bx, by); ctx.rotate((b.ang || 0) + (b.star ? k * 1.6 : 0));
      ctx.drawImage(bsp, -bs / 2, -bs / 2, bs, bs);
    } else {
      ctx.fillStyle = b.col;
      ctx.beginPath(); ctx.arc(bx, by, b.r, 0, 6.29); ctx.fill();
    }
    ctx.restore();
  }
  /* 叩けたノーツの飛翔：判定枠から跳ね上がり上部を右へ飛んで、魂ゲージ
     右端の「魂」円へ約500msの二次ベジェ弧で終着する。直径31pxから
     約13pxへ縮小して上端付近で消える。
     焼き込み済みマットスプライトの drawImage＋座標/スケール/alpha のみ */
  var fw = 0, fj;
  for (fj = 0; fj < flyNotes.length; fj++) { if (nowMs - flyNotes[fj].t0 < 500) flyNotes[fw++] = flyNotes[fj]; }
  flyNotes.length = fw;
  for (fj = 0; fj < flyNotes.length; fj++) {
    var fn = flyNotes[fj];
    var fk = (nowMs - fn.t0) / 500;
    var fe = 1 - Math.pow(1 - fk, 2.2);
    var fu = 1 - fe;
    var fx = fu * fu * fn.x0 + 2 * fu * fe * fn.cx + fe * fe * fn.x1;
    var fy = fu * fu * fn.y0 + 2 * fu * fe * fn.cy + fe * fe * fn.y1;
    var fScale = fk < 0.12 ? 1 + fk / 0.12 * 0.08 : 1.08 - (fk - 0.12) / 0.88 * 0.66;
    var fAlpha = fk < 0.72 ? 1 : 1 - (fk - 0.72) / 0.28;
    var fnSp = getNoteSprite(fn.don, fn.expr, laneH);
    ctx.save();
    ctx.globalAlpha = fAlpha;
    if (fnSp) {
      var fSize = fnSp.size * fScale;
      ctx.drawImage(fnSp.c, fx - fSize / 2, fy - fSize / 2, fSize, fSize);
    } else {
      paintNote(ctx, fx, fy, noteRadius(laneH) * fScale, fn.don, fn.expr);
    }
    ctx.restore();
  }
  /* 判定ポップ：判定枠の真上（レーン外）に固定し、入ってくるノーツと
     重ねない。横画面はレーン上端が16pxしかないため画面上端で止める
     （それでも枠中心より上で、ノーツ上端には届かない）。
     OutElastic 約500ms、拡大＋alpha のみ */
  var nowP = now2();
  var pw = 0, pi;
  for (pi = 0; pi < popups.length; pi++) { if (nowP - popups[pi].t0 < 500) popups[pw++] = popups[pi]; }
  popups.length = pw;
  for (pi = 0; pi < popups.length; pi++) {
    var p = popups[pi];
    var ageMs = nowP - p.t0;
    var initS = p.res === 'good' ? 0.5 : (p.res === 'ok' ? 0.68 : 0.85);
    var popS, popA;
    if (ageMs < 250) { popS = initS + (1 - initS) * easeOutElastic(ageMs / 250); popA = 1; }
    else { var k2p = (ageMs - 250) / 250; popS = 1 - k2p * 0.10; popA = 1 - k2p * k2p; }
    var jsp = getJudgeSprite(p.res);
    var laneTop = laneY - laneH / 2;
    ctx.save();
    ctx.globalAlpha = popA;
    if (jsp) {
      var py = Math.max(jsp.h * popS / 2 + 1, laneTop - jsp.h * popS / 2 - 2);
      ctx.drawImage(jsp.c, judgeX - jsp.w * popS / 2, py - jsp.h * popS / 2, jsp.w * popS, jsp.h * popS);
    } else {
      /* フォント未着／スプライト不可時の一時描画（システム丸ゴシック） */
      var jpx = judgeTextPx();
      var py2 = Math.max(jpx * 0.7, laneTop - jpx * 0.7 - 2);
      ctx.font = '900 ' + Math.round(jpx * popS) + 'px ' + DISPLAY_FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = 5; ctx.strokeStyle = '#1a0d08';
      ctx.strokeText(p.txt, judgeX, py2);
      ctx.fillStyle = p.col; ctx.fillText(p.txt, judgeX, py2);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();
  }
  /* 節目バナー（50コンボごと、約900ms）：小さく、レーン直下に置く。
     コンボ大表示は左、大太鼓は中央のため、横画面はその間へ寄せる */
  var bannerAge = nowMs - milestoneT;
  if (playing && milestoneShown >= 50 && bannerAge >= 0 && bannerAge < 900) {
    var bsp2 = getBannerSprite(milestoneShown);
    if (bsp2) {
      var bk = bannerAge / 900;
      var bs2 = bk < 0.28 ? (0.55 + 0.45 * easeOutElastic(bk / 0.28)) : 1;
      var bx2 = (CH < CW) ? CW * 0.27 : CW / 2;
      ctx.save();
      ctx.globalAlpha = bk < 0.7 ? 1 : 1 - (bk - 0.7) / 0.3;
      ctx.drawImage(bsp2.c, bx2 - bsp2.w * bs2 / 2, stageTop + 24 - bsp2.h * bs2 / 2, bsp2.w * bs2, bsp2.h * bs2);
      ctx.restore();
    }
  }
  /* コンボ大表示（レーン下・左。本家は左パネルに最大の数字で出すため、
     縦画面の大太鼓タップを前提に左下へ翻訳した）：
     全角太数字の焼き込みスプライトを並べ、色段階と潰し伸ばしで弾む。
     値ごとの焼き直しはしない（桁スプライトの組み合わせのみ） */
  if (playing && combo >= 5) {
    if (combo !== comboShown) { comboShown = combo; comboPopT = nowMs; }
    var popQ = Math.max(0, 1 - (nowMs - comboPopT) / 170);
    var digitPx = comboDigitPx();
    var cx = 18, cy = laneY + laneH / 2 + digitPx * 0.95;
    var stage = comboStage();
    var digits = String(combo);
    var adv = Math.round(digitPx * 0.84);
    var totalW = digits.length * adv;
    var drawn = false;
    if (displayFontReady && !spriteKill) {
      drawn = true;
      for (var dgi = 0; dgi < digits.length; dgi++) {
        var dsp2 = getDigitSprite(+digits.charAt(dgi), stage);
        if (!dsp2) { drawn = false; break; }
        var dcx = cx + adv / 2 + dgi * adv;
        var dsx = 1 - 0.10 * popQ, dsy = 1 + 0.28 * popQ;
        ctx.drawImage(dsp2.c, dcx - dsp2.w * dsx / 2, cy - dsp2.h * dsy / 2, dsp2.w * dsx, dsp2.h * dsy);
      }
      if (drawn) {
        var lsp = getComboLabelSprite(stage);
        if (lsp) ctx.drawImage(lsp.c, cx, cy + digitPx * 0.52, lsp.w, lsp.h);
      }
    }
    if (!drawn) {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.font = '900 ' + Math.round(digitPx * (1 + 0.28 * popQ)) + 'px ' + DISPLAY_FONT;
      ctx.lineWidth = 6; ctx.strokeStyle = '#1a0d08'; ctx.lineJoin = 'round';
      ctx.strokeText(combo + '', cx, cy + 10);
      ctx.fillStyle = COMBO_STAGES[stage];
      ctx.fillText(combo + '', cx, cy + 10);
      ctx.font = '800 12px sans-serif'; ctx.fillStyle = 'rgba(255,247,234,.85)';
      ctx.fillText('コンボ', cx, cy + 30);
      ctx.restore();
    }
  } else if (comboShown !== 0) { comboShown = 0; }
  /* カウントダウン待機中（3・2・1 の数字表示は廃止済み。案内文だけ残す） */
  if (playing && songTime < countdownEndPos()) {
    if (!drawGuideSprite('guide', CW / 2, laneY + laneH / 2 + 20)) {
      ctx.save();
      ctx.font = '800 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,247,234,.9)';
      ctx.fillText('音符が判定枠に重なったら叩こう！', CW / 2, laneY + laneH / 2 + 24);
      ctx.restore();
    }
  }
  if (!playing && !chart.length) {
    if (!drawGuideSprite('menu1', CW / 2, laneY)) {
      ctx.save();
      ctx.font = '900 20px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,247,234,.92)';
      ctx.fillText('曲を選んで演奏スタート！', CW / 2, laneY + 7);
      ctx.restore();
    }
    drawGuideSprite('menu2', CW / 2, laneY + laneH / 2 + 24);
  }
  ctx.restore();
}
function now2() { return performance.now(); }
var bgFx = { fw: [], nextFw: 2.5 }; /* 和風テーマの花火（打ち上げ間隔と同時数を制限） */
function drawBackdrop(theme, t, dt) {
  if (!particles.length) particles = initParticles(theme);
  var i, p;
  if (theme === 'wafu') {
    /* 月（ベタ塗り。グローなし） */
    ctx.fillStyle = '#cbb98f';
    ctx.beginPath(); ctx.arc(CW * 0.84, 44, 15, 0, 6.29); ctx.fill();
    /* 流れる雲 */
    ctx.fillStyle = 'rgba(255,205,215,.05)';
    for (i = 0; i < 2; i++) {
      var clx = ((t * 9 + i * 190) % (CW + 190)) - 95, cly = 34 + i * 46;
      ctx.beginPath();
      ctx.ellipse(clx, cly, 46, 10, 0, 0, 6.29);
      ctx.ellipse(clx + 26, cly + 3, 32, 8, 0, 0, 6.29);
      ctx.ellipse(clx - 28, cly + 3, 30, 7, 0, 0, 6.29);
      ctx.fill();
    }
    /* 花火（たまに打ち上がる。明るさは控えめにしてノーツの邪魔をしない） */
    if (t > bgFx.nextFw && bgFx.fw.length < 2) {
      bgFx.fw.push({ x: CW * (0.16 + Math.random() * 0.6), y: CH * (0.10 + Math.random() * 0.15), t0: t, col: ['255,190,90', '255,150,190', '140,200,255'][Math.floor(Math.random() * 3)] });
      bgFx.nextFw = t + 3.2 + Math.random() * 3.4;
    }
    bgFx.fw = bgFx.fw.filter(function (f) { return t - f.t0 < 1.9; });
    bgFx.fw.forEach(function (f) {
      var k = (t - f.t0) / 1.9;
      var fr = 54 * (1 - Math.pow(1 - k, 2.2));
      ctx.strokeStyle = 'rgba(' + f.col + ',' + ((1 - k) * 0.32).toFixed(3) + ')';
      ctx.lineWidth = 1.8;
      for (var fi = 0; fi < 12; fi++) {
        var fa = fi / 12 * 6.283 + 0.26;
        ctx.beginPath();
        ctx.moveTo(f.x + Math.cos(fa) * fr * 0.70, f.y + Math.sin(fa) * fr * 0.70 + k * k * 9);
        ctx.lineTo(f.x + Math.cos(fa) * fr, f.y + Math.sin(fa) * fr + k * k * 11);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(' + f.col + ',' + ((1 - k) * 0.35).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(f.x, f.y, 2.6, 0, 6.29); ctx.fill();
    });
    /* 提灯（ベタ塗り・減光。ハローなし） */
    for (i = 0; i < 5; i++) {
      var lx = CW * (0.12 + i * 0.19), ly = 26 + Math.sin(t * 0.9 + i * 1.7) * 4;
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, ly - 14); ctx.stroke();
      ctx.fillStyle = i % 2 ? '#a85a44' : '#b08d4f';
      ctx.beginPath(); ctx.ellipse(lx, ly, 11, 14, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(60,20,10,.8)'; ctx.fillRect(lx - 6, ly - 17, 12, 4); ctx.fillRect(lx - 6, ly + 13, 12, 4);
    }
    /* 桜の花びら */
    ctx.fillStyle = 'rgba(201,140,160,.45)';
    particles.forEach(function (q) {
      q.y += q.sp * dt * 2.2; q.x += Math.sin(t + q.ph) * 0.00022;
      if (q.y > 1.05) { q.y = -0.05; q.x = Math.random(); }
      ctx.beginPath(); ctx.ellipse(q.x * CW, q.y * CH, 4.5 * q.s, 3 * q.s, q.ph + t * 0.7, 0, 6.29); ctx.fill();
    });
  } else if (theme === 'chip') {
    ctx.strokeStyle = 'rgba(110,140,255,.12)'; ctx.lineWidth = 1;
    var off = (t * 30) % 34;
    for (i = -1; i < CW / 34 + 1; i++) { ctx.beginPath(); ctx.moveTo(i * 34 + off, 0); ctx.lineTo(i * 34 + off - 20, CH); ctx.stroke(); }
    for (i = 0; i < CH / 34 + 1; i++) { ctx.beginPath(); ctx.moveTo(0, i * 34); ctx.lineTo(CW, i * 34); ctx.stroke(); }
    ctx.fillStyle = 'rgba(160,180,220,.55)';
    particles.forEach(function (q) {
      var tw = 0.3 + 0.4 * Math.abs(Math.sin(t * 1.6 + q.ph));
      ctx.globalAlpha = tw; ctx.fillRect(q.x * CW, q.y * CH, 2.4, 2.4); ctx.globalAlpha = 1;
    });
    /* パララックス星屑（奥の層がゆっくり流れる） */
    ctx.fillStyle = 'rgba(150,190,255,.55)';
    particles.forEach(function (q) {
      var px = ((q.x + t * 0.006 * q.s) % 1) * CW;
      ctx.globalAlpha = 0.16 + 0.26 * Math.abs(Math.sin(t * 0.9 + q.ph));
      ctx.fillRect(px, q.y * CH, 1.6, 1.6);
    });
    ctx.globalAlpha = 1;
  } else if (theme === 'rock') { /* rock：スピーカーと火の粉（スポットライトなし） */
    /* スピーカーのシルエット */
    ctx.fillStyle = 'rgba(0,0,0,.4)';
    [8, CW - 46].forEach(function (sx) {
      roundRect(sx, CH - 74, 38, 74, 4); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + 19, CH - 52, 11, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.arc(sx + 19, CH - 20, 14, 0, 6.29); ctx.fill();
      ctx.strokeStyle = 'rgba(201,130,90,.25)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx + 19, CH - 20, 14 + Math.sin(t * 7 + sx) * 1.5, 0, 6.29); ctx.stroke();
    });
    /* 足元のイコライザー */
    for (i = 0; i < 14; i++) {
      var ebw = CW / 14, ebh = (Math.sin(t * 3.2 + i * 1.35) * 0.5 + 0.5) * CH * 0.13 + 5;
      ctx.fillStyle = 'rgba(201,110,80,.08)';
      ctx.fillRect(i * ebw + 2, CH - ebh, ebw - 4, ebh);
    }
    ctx.fillStyle = 'rgba(201,140,90,.5)';
    particles.forEach(function (q) {
      q.y -= q.sp * dt * 1.4; q.x += Math.sin(t * 2 + q.ph) * 0.0003;
      if (q.y < -0.05) { q.y = 1.05; q.x = Math.random(); }
      ctx.beginPath(); ctx.arc(q.x * CW, q.y * CH, 2 * q.s, 0, 6.29); ctx.fill();
    });
  } else if (theme === 'idol') { /* マーキーライトとキラキラ・ハート（スポットライトなし） */
    /* ステージ上のマーキーライト（ベタ塗り・白ハイライト点なし） */
    for (i = 0; i < 9; i++) {
      var mx = CW * (i + 0.5) / 9, mtw = 0.35 + 0.4 * Math.abs(Math.sin(t * 3.4 + i * 1.1));
      ctx.globalAlpha = mtw;
      ctx.fillStyle = i % 3 === 0 ? '#b08d4f' : (i % 3 === 1 ? '#a05a74' : '#5a7a94');
      ctx.beginPath(); ctx.arc(mx, 9, 3, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
    particles.forEach(function (q, qi) {
      q.y -= q.sp * dt * 0.9; q.x += Math.sin(t * 1.5 + q.ph) * 0.00035;
      if (q.y < -0.05) { q.y = 1.05; q.x = Math.random(); }
      var px = q.x * CW, py = q.y * CH, tw = 0.3 + 0.4 * Math.abs(Math.sin(t * 2.2 + q.ph));
      ctx.globalAlpha = tw;
      if (qi % 6 === 0) { drawGuideSprite('heart', px, py - 6, 0.55 * q.s + 0.25); }
      else {
        ctx.strokeStyle = 'rgba(216,190,140,.7)'; ctx.lineWidth = 1.6;
        var sr = 3.6 * q.s + 1.5;
        ctx.beginPath(); ctx.moveTo(px - sr, py); ctx.lineTo(px + sr, py); ctx.moveTo(px, py - sr); ctx.lineTo(px, py + sr); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
  } else if (theme === 'jazz') { /* 月と漂う音符（グロー・スポットライトなし） */
    ctx.fillStyle = '#b8c4dc';
    ctx.beginPath(); ctx.arc(CW * 0.8, 46, 17, 0, 6.29); ctx.fill();
    /* 街のシルエットと窓明かり（決定的に配置） */
    for (i = 0; i < 12; i++) {
      var jbw = CW / 12, jbh = 24 + (hashStr('jz' + i) % 44);
      ctx.fillStyle = 'rgba(3,5,14,.55)';
      ctx.fillRect(i * jbw, CH - jbh, jbw - 2, jbh);
      ctx.fillStyle = 'rgba(201,170,110,.4)';
      for (var wnd = 0; wnd < 3; wnd++) {
        if (hashStr('jw' + i + ':' + wnd) % 3 === 0) {
          ctx.fillRect(i * jbw + 4 + (hashStr('jx' + i + ':' + wnd) % Math.max(2, Math.floor(jbw) - 10)), CH - jbh + 6 + (hashStr('jy' + i + ':' + wnd) % Math.max(2, jbh - 14)), 2.4, 3);
        }
      }
    }
    particles.forEach(function (q, qi) {
      q.y -= q.sp * dt * 0.55; q.x += Math.sin(t * 0.8 + q.ph) * 0.00025;
      if (q.y < -0.05) { q.y = 1.05; q.x = Math.random(); }
      var px2 = q.x * CW, py2 = q.y * CH;
      if (qi % 5 === 0) {
        ctx.globalAlpha = 0.5 + 0.4 * Math.abs(Math.sin(t + q.ph));
        drawGuideSprite('note', px2, py2, 0.6 * q.s + 0.3);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = 'rgba(200,215,255,.55)';
        ctx.beginPath(); ctx.arc(px2, py2, 1.8 * q.s, 0, 6.29); ctx.fill();
      }
    });
  }
}
/* ノーツのスプライト：完全マット。単色ベタ＋白縁（直径の約8%）＋
   黒輪郭（約3.5%）＋小さな黒線画の顔（目と口のみ）。ハイライト・
   球面グラデーション・内影・顔面グラデーション・落ち影・ハロー・
   ノーツ内文字は全て除去した。直径は31px固定（v203以前の実寸）。
   表情3種×2色×半径バケットで焼いて使い回す。作れない環境では
   null → 同じ絵の平坦ベクタ描画に落ちる */
var noteSprites = {};
function paintNote(x, cx, cy, r, don, expr) {
  var D = r * 2;
  /* 黒輪郭（最外）→白縁→色面の平坦な三重円 */
  x.beginPath(); x.arc(cx, cy, r, 0, 6.29);
  x.fillStyle = '#1a0d08'; x.fill();
  x.beginPath(); x.arc(cx, cy, r - D * 0.035, 0, 6.29);
  x.fillStyle = '#ffffff'; x.fill();
  x.beginPath(); x.arc(cx, cy, r - D * 0.035 - D * 0.08, 0, 6.29);
  x.fillStyle = don ? '#e5381a' : '#4bccbe'; x.fill();
  /* 顔：直径の約40%幅の黒線画（目と口のみ。表情変化も平坦に） */
  x.strokeStyle = '#1a0d08'; x.fillStyle = '#1a0d08'; x.lineCap = 'round';
  var ex = D * 0.11, ey = cy - D * 0.05, lw = Math.max(1.6, D * 0.045);
  if (expr === 0) {
    x.beginPath(); x.arc(cx - ex, ey, D * 0.035, 0, 6.29); x.fill();
    x.beginPath(); x.arc(cx + ex, ey, D * 0.035, 0, 6.29); x.fill();
    x.lineWidth = lw;
    x.beginPath(); x.arc(cx, cy + D * 0.02, D * 0.09, 0.3, Math.PI - 0.3); x.stroke();
  } else if (expr === 1) {
    x.lineWidth = lw;
    x.beginPath(); x.arc(cx - ex, ey + D * 0.03, D * 0.055, Math.PI * 1.08, Math.PI * 1.92); x.stroke();
    x.beginPath(); x.arc(cx + ex, ey + D * 0.03, D * 0.055, Math.PI * 1.08, Math.PI * 1.92); x.stroke();
    x.beginPath(); x.arc(cx, cy + D * 0.03, D * 0.10, 0.15, Math.PI - 0.15);
    x.closePath(); x.fill();
  } else {
    x.lineWidth = lw;
    x.beginPath(); x.arc(cx - ex, ey + D * 0.04, D * 0.065, Math.PI * 1.05, Math.PI * 1.95); x.stroke();
    x.beginPath(); x.arc(cx + ex, ey + D * 0.04, D * 0.065, Math.PI * 1.05, Math.PI * 1.95); x.stroke();
    x.beginPath(); x.ellipse(cx, cy + D * 0.10, D * 0.09, D * 0.11, 0, 0, 6.29); x.fill();
  }
}
function makeNoteSprite(don, expr, r) {
  var pad = 2;
  var L = (r + pad) * 2, SS = 2;
  var c = document.createElement('canvas');
  c.width = Math.round(L * SS); c.height = Math.round(L * SS);
  var x = c.getContext('2d');
  x.scale(SS, SS);
  paintNote(x, L / 2, L / 2, r, don, expr);
  return { c: c, size: L };
}
function getNoteSprite(don, expr, laneH) {
  if (spriteKill) return null;
  var r = Math.round(noteRadius(laneH || 100) * 2) / 2;
  var key = (don ? 'd' : 'k') + expr + ':' + r;
  if (key in noteSprites) return noteSprites[key];
  var sp = null;
  try { sp = makeNoteSprite(don, expr, r); } catch (e) { sp = null; }
  if (Object.keys(noteSprites).length > 24) noteSprites = {};
  noteSprites[key] = sp;
  return sp;
}
function noteExpr() {
  if (combo >= 100 || lastPlayState === 'fever') return 2;
  if (combo >= 30) return 1;
  return 0;
}
function drawNote(x, y, nt, laneH) {
  var sp = getNoteSprite(nt.type === 'don', noteExpr(), laneH);
  if (sp) {
    ctx.drawImage(sp.c, x - sp.size / 2, y - sp.size / 2, sp.size, sp.size);
    return;
  }
  /* スプライト不可時も同じマットな絵を直接描く */
  ctx.save();
  paintNote(ctx, x, y, noteRadius(laneH || 100), nt.type === 'don', noteExpr());
  ctx.restore();
}
/* 判定位置の枠：平面二重円だけにし、ノーツの中心が重なる瞬間が
   判定だと一目で分かるようにする（ハロー・発光なし） */
function drawDrum(x, y, laneH, state) {
  var pd = drumPulse.don, pk = drumPulse.katsu;
  var JR = judgeRadius(laneH);
  ctx.save();
  /* 入力反応は面の平坦な色替えのみ（空打ちでも反応する。発光なし）。
     ノーツより先に描くため、判定中のノーツは隠れない */
  if (pd > 0.03) {
    ctx.globalAlpha = pd * 0.5;
    ctx.beginPath(); ctx.arc(x, y, JR * 0.92, 0, 6.29);
    ctx.fillStyle = '#e5381a'; ctx.fill();
    ctx.globalAlpha = 1;
  }
  /* 平面二重円の判定枠◎（焼き込み。叩いた瞬間だけ僅かに膨らむ） */
  var frameSp = getFrameSprite(state === 'fever' ? 'fever' : 'normal', laneH);
  var fScale = 1 + pd * 0.04 + pk * 0.03;
  if (frameSp) {
    var fs = frameSp.size * fScale;
    ctx.drawImage(frameSp.c, x - fs / 2, y - fs / 2, fs, fs);
  } else {
    ctx.beginPath(); ctx.arc(x, y, JR - 2, 0, 6.29);
    ctx.lineWidth = 4; ctx.strokeStyle = state === 'fever' ? '#ffc93c' : '#ffffff'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, JR * 0.72, 0, 6.29);
    ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.stroke();
  }
  if (pk > 0.03) {
    ctx.globalAlpha = pk * 0.9;
    ctx.beginPath(); ctx.arc(x, y, JR - 2, 0, 6.29);
    ctx.lineWidth = 4.6; ctx.strokeStyle = '#4bccbe'; ctx.stroke();
    ctx.globalAlpha = 1;
  }
  /* スキン装飾：判定円の外側の点線リングのみ（円自体・寸法は不変） */
  if (pwSkinCur) {
    ctx.globalAlpha = 0.75; ctx.strokeStyle = pwSkinCur.accent; ctx.lineWidth = 2;
    if (ctx.setLineDash) ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.arc(x, y, JR + 5, 0, 6.29); ctx.stroke();
    if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
/* 大太鼓の静的部分（台座・胴・革の巻き込み・鋲）はスプライトに焼いて
   使い回す。実物の長胴太鼓を正面から見た造形：木の胴の輪、革面の縁を
   留める鋲の列、下に台座の脚。完全マット（光沢・グラデーションなし）で、
   動く部分（面の沈み・色替え）だけを毎フレーム重ねる */
var drumSpriteCache = {};
function makeDrumBodySprite(R, standK) {
  /* standK: 台座の脚の長さ係数。横画面はステージ高が乏しく脚が画面下で
     切れるため短い台座にする（タップ境界Rには無関係の見た目だけ） */
  var padX = R * 0.18, padTop = R * 0.08, padBot = R * 0.42 * standK + 3;
  var W = (R + padX) * 2, H = padTop + R * 2 + padBot, SS = 2;
  var c = document.createElement('canvas');
  c.width = Math.round(W * SS); c.height = Math.round(H * SS);
  var x = c.getContext('2d');
  x.scale(SS, SS);
  var cx = W / 2, cy = padTop + R;
  var footY = cy + R * (1 + 0.37 * standK), crossY = cy + R * (1 + 0.13 * standK);
  /* 台座（太鼓の後ろに脚と横木。平坦な二色） */
  x.lineCap = 'round';
  for (var si = -1; si <= 1; si += 2) {
    x.strokeStyle = '#4a2a18'; x.lineWidth = R * 0.14;
    x.beginPath();
    x.moveTo(cx + si * R * 0.38, cy + R * 0.62);
    x.lineTo(cx + si * R * 0.82, footY - R * 0.03);
    x.stroke();
    x.strokeStyle = '#6e4630'; x.lineWidth = R * 0.075;
    x.beginPath();
    x.moveTo(cx + si * R * 0.38, cy + R * 0.62);
    x.lineTo(cx + si * R * 0.82, footY - R * 0.03);
    x.stroke();
    /* 脚の足 */
    x.strokeStyle = '#4a2a18'; x.lineWidth = R * 0.09;
    x.beginPath();
    x.moveTo(cx + si * R * 0.82 - R * 0.14, footY);
    x.lineTo(cx + si * R * 0.82 + R * 0.14, footY);
    x.stroke();
  }
  x.strokeStyle = '#54301c'; x.lineWidth = R * 0.085;
  x.beginPath();
  x.moveTo(cx - R * 0.68, crossY);
  x.lineTo(cx + R * 0.68, crossY);
  x.stroke();
  /* 胴（朱漆の木。ベタ塗り＋木目のうっすらした線） */
  x.beginPath(); x.arc(cx, cy, R, 0, 6.29);
  x.fillStyle = '#7a2415'; x.fill();
  x.save();
  x.beginPath(); x.arc(cx, cy, R, 0, 6.29); x.clip();
  x.strokeStyle = 'rgba(42,9,3,.28)'; x.lineWidth = 2.2;
  for (var wi = 0; wi < 5; wi++) {
    var wy = cy - R * 0.72 + wi * R * 0.36;
    x.beginPath();
    x.moveTo(cx - R, wy);
    x.bezierCurveTo(cx - R * 0.4, wy + R * 0.07, cx + R * 0.35, wy - R * 0.06, cx + R, wy + R * 0.03);
    x.stroke();
  }
  x.restore();
  x.lineWidth = 2.5; x.strokeStyle = 'rgba(0,0,0,.55)';
  x.beginPath(); x.arc(cx, cy, R, 0, 6.29); x.stroke();
  /* 革の巻き込み（面の革が胴の縁へ回り込む部分） */
  x.beginPath(); x.arc(cx, cy, R * 0.945, 0, 6.29);
  x.fillStyle = '#d9c49a'; x.fill();
  x.lineWidth = 1.5; x.strokeStyle = 'rgba(110,75,35,.55)'; x.stroke();
  /* 鋲（革を留める黒鉄の鋲の列。ベタ塗り） */
  var byouN = 28, byouR = Math.max(2.4, R * 0.034);
  for (var i = 0; i < byouN; i++) {
    var a = i / byouN * 6.283 + 0.11;
    var sx = cx + Math.cos(a) * R * 0.905, sy = cy + Math.sin(a) * R * 0.905;
    x.beginPath(); x.arc(sx, sy, byouR, 0, 6.29);
    x.fillStyle = '#2e2e33'; x.fill();
    x.lineWidth = 1; x.strokeStyle = 'rgba(0,0,0,.6)'; x.stroke();
  }
  return { c: c, w: W, h: H, ax: cx, ay: cy };
}
function makeFaceSprite(R, lit) {
  var fr = R * 0.86, pad = 4, L = (fr + pad) * 2, SS = 2;
  var c = document.createElement('canvas');
  c.width = Math.round(L * SS); c.height = Math.round(L * SS);
  var x = c.getContext('2d');
  x.scale(SS, SS);
  var cx = L / 2, cy = L / 2;
  /* 革面はベタ塗り（グラデーション・内影・発光なし。lit は色替えのみ） */
  x.beginPath(); x.arc(cx, cy, fr, 0, 6.29);
  x.fillStyle = lit ? '#f8e9c6' : '#efe3c8'; x.fill();
  x.strokeStyle = 'rgba(130,90,45,.4)'; x.lineWidth = 1.5;
  x.beginPath(); x.arc(cx, cy, fr * 0.985, 0, 6.29); x.stroke();
  x.strokeStyle = 'rgba(170,130,80,.10)'; x.lineWidth = 2;
  x.beginPath(); x.arc(cx, cy, fr * 0.72, 0, 6.29); x.stroke();
  return { c: c, size: L };
}
function getDrumSprites(R) {
  var standK = (CH >= CW) ? 1 : 0.3;
  var key = Math.round(R * 2) / 2 + '_' + standK;
  if (drumSpriteCache[key]) return drumSpriteCache[key];
  var entry = null;
  try {
    var probe = document.createElement('canvas');
    var pctx = probe && typeof probe.getContext === 'function' ? probe.getContext('2d') : null;
    if (pctx) {
      var rk = Math.round(R * 2) / 2;
      entry = { body: makeDrumBodySprite(rk, standK), face: makeFaceSprite(rk, false), faceLit: makeFaceSprite(rk, true), R: rk };
    }
  } catch (e) { entry = null; }
  if (Object.keys(drumSpriteCache).length > 4) drumSpriteCache = {};
  drumSpriteCache[key] = entry;
  return entry;
}
/* 太鼓の描画本体（下部の大太鼓用。drumPulse の叩き演出は判定枠とも連動する）。
   面に文字は置かない。ドンの反応は革面の沈み＋色替え、カツの反応は
   胴と革の巻き込みの輪の色替えで示す */
function drawDrumBody(x, y, R) {
  var sps = getDrumSprites(R);
  if (!sps) { drawDrumBodyVector(x, y, R); return; }
  var pd = drumPulse.don, pk = drumPulse.katsu;
  ctx.save();
  /* 叩いた瞬間の押し込み変形 */
  ctx.translate(x, y);
  ctx.scale(1 + pd * 0.028 - pk * 0.008, 1 - pd * 0.034);
  ctx.translate(-x, -y);
  /* 台座＋胴＋鋲（スプライト） */
  ctx.drawImage(sps.body.c, x - sps.body.ax, y - sps.body.ay, sps.body.w, sps.body.h);
  /* 縁の色替え（カツ。胴と革の巻き込みの輪へ平坦な青緑を重ねる） */
  if (pk > 0.2) {
    ctx.beginPath(); ctx.arc(x, y, R * 0.93, 0, 6.29);
    ctx.strokeStyle = 'rgba(75,204,190,' + (0.55 * pk).toFixed(3) + ')';
    ctx.lineWidth = R * 0.13; ctx.stroke();
  }
  /* 革面（スプライト。通常→色替え版をパルスでクロスフェードし、沈みをずらす） */
  var sink = pd * 2.2;
  ctx.drawImage(sps.face.c, x - sps.face.size / 2, y + sink - sps.face.size / 2, sps.face.size, sps.face.size);
  if (pd > 0.15) {
    ctx.save();
    ctx.globalAlpha = clamp((pd - 0.15) * 1.8, 0, 1);
    ctx.drawImage(sps.faceLit.c, x - sps.faceLit.size / 2, y + sink - sps.faceLit.size / 2, sps.faceLit.size, sps.faceLit.size);
    ctx.restore();
  }
  ctx.restore();
}
function drawDrumBodyVector(x, y, R) {
  var pd = drumPulse.don, pk = drumPulse.katsu;
  ctx.save();
  /* 叩いた瞬間の押し込み変形（面の沈みと連動） */
  ctx.translate(x, y);
  ctx.scale(1 + pd * 0.028 - pk * 0.008, 1 - pd * 0.034);
  ctx.translate(-x, -y);
  /* 台座（スプライト不可時のみ） */
  var standK = (CH >= CW) ? 1 : 0.3;
  ctx.lineCap = 'round';
  for (var si = -1; si <= 1; si += 2) {
    ctx.strokeStyle = '#4a2a18'; ctx.lineWidth = R * 0.14;
    ctx.beginPath();
    ctx.moveTo(x + si * R * 0.38, y + R * 0.62);
    ctx.lineTo(x + si * R * 0.82, y + R * (1 + 0.34 * standK));
    ctx.stroke();
  }
  ctx.strokeStyle = '#54301c'; ctx.lineWidth = R * 0.085;
  ctx.beginPath();
  ctx.moveTo(x - R * 0.68, y + R * (1 + 0.13 * standK));
  ctx.lineTo(x + R * 0.68, y + R * (1 + 0.13 * standK));
  ctx.stroke();
  /* 胴（ベタ塗り） */
  ctx.beginPath(); ctx.arc(x, y, R, 0, 6.29);
  ctx.fillStyle = '#7a2415'; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.stroke();
  /* 革の巻き込み */
  ctx.beginPath(); ctx.arc(x, y, R * 0.945, 0, 6.29);
  ctx.fillStyle = '#d9c49a'; ctx.fill();
  /* 鋲の列 */
  var byouR = Math.max(2.4, R * 0.034);
  for (var i = 0; i < 28; i++) {
    var a = i / 28 * 6.283 + 0.11;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * R * 0.905, y + Math.sin(a) * R * 0.905, byouR, 0, 6.29);
    ctx.fillStyle = '#2e2e33'; ctx.fill();
  }
  /* 縁の色替え（カツ） */
  if (pk > 0.2) {
    ctx.beginPath(); ctx.arc(x, y, R * 0.93, 0, 6.29);
    ctx.strokeStyle = 'rgba(75,204,190,' + (0.55 * pk).toFixed(3) + ')';
    ctx.lineWidth = R * 0.13; ctx.stroke();
  }
  /* 革面（ドン。叩くと沈んで平坦に色替え） */
  var sink = pd * 2.2;
  ctx.beginPath(); ctx.arc(x, y + sink, R * 0.86, 0, 6.29);
  ctx.fillStyle = pd > 0.2 ? '#f8e9c6' : '#efe3c8'; ctx.fill();
  ctx.strokeStyle = 'rgba(130,90,45,.4)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
}
/* 下部の大太鼓。外側エリアの色分け・札・境界リングは置かない
   （本人の指示。タップ判定は従来通り円の内=ドン／外=カツ） */
function drawBigDrum(t) {
  var bd = bigDrumGeom();
  /* 太鼓本体（台座付きの実物の和太鼓。面に文字なし） */
  drawDrumBody(bd.x, bd.y, bd.R);
  pwSkinDrumDecor(bd.x, bd.y, bd.R);
  drawDrumRipples(bd);
}
function drawDrumRipples(bd) {
  /* 叩いた時の波紋（面から広がる輪＋外周の衝撃波） */
  var wNow = performance.now();
  drumWaves = drumWaves.filter(function (w) { return wNow - w.t0 < 520; });
  drumWaves.forEach(function (w) {
    var k = (wNow - w.t0) / 520;
    ctx.save();
    ctx.globalAlpha = (1 - k) * 0.55;
    ctx.beginPath(); ctx.arc(bd.x, bd.y, bd.R * (0.30 + 0.62 * k), 0, 6.29);
    ctx.strokeStyle = 'rgba(' + w.col + ',1)'; ctx.lineWidth = 2.4 * (1 - k) + 0.6; ctx.stroke();
    ctx.globalAlpha = (1 - k) * 0.30;
    ctx.beginPath(); ctx.arc(bd.x, bd.y, bd.R * (1.0 + 0.30 * k), 0, 6.29);
    ctx.strokeStyle = 'rgba(' + w.col + ',1)'; ctx.lineWidth = 3 * (1 - k) + 0.6; ctx.stroke();
    ctx.restore();
  });
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
/* ---- 3D表示は taiko_3d.js へ切り出し済み(push上限対策)。
   実行タイミングは従来どおりこの位置。状態値は getter で常時最新を渡す ---- */
var __pw3d = window.__PW_TAIKO_3D__({
  clamp: clamp, $: $, toast: toast, laneGeom: laneGeom,
  gridStepAt: gridStepAt, bigDrumGeom: bigDrumGeom, mascotSkin: mascotSkin, loadMascot: loadMascot,
  get CW() { return CW; }, get CH() { return CH; },
  get curSong() { return curSong; }, get curData() { return curData; },
  get chart() { return chart; }, get playing() { return playing; },
  get laneTime() { return laneTime; }, get songTime() { return songTime; }, get combo() { return combo; },
  get curApproach() { return curApproach; }, get drumWaves() { return drumWaves; },
  get drumPulse() { return drumPulse; }, get hitFx() { return hitFx; },
  get festivalLane() { return !!window.TaikoFestival && !spriteKill && playing; },
  get wrapEl() { return wrapEl; }
});
var pw3d = __pw3d.pw3d, pwView3D = __pw3d.pwView3D,
    pw3dRender = __pw3d.pw3dRender, pw3dFail = __pw3d.pw3dFail;

/* ============================================================
   共通通貨＋太鼓スキンガチャ（pw_currency.js）
   技法参照（コード流用なし）: スキンを「装飾レイヤーの差し替え」として
   分離し譜面要素に触れない構成は OpenTaiko / PyTaiko のスキン分離、
   レセプター寸法を固定したまま装飾だけ替える作法は osu!mania
   スキニングガイドを参照（URLは報告参照）。
   スキンは胴の意匠・レーン枠・判定円外リング・背景テーマのみ。
   ノーツ色/大きさ/軌道/速度・判定枠寸法・レーン形は不変。
   ============================================================ */
var PW_TAIKO_SKINS = [
  { id:'tk_sakura', name:'桜吹雪の胴', emoji:'🌸', rarity:'N', desc:'桜色の胴飾りと花びら背景', accent:'#ff8ac2', accent2:'#ffc2dd', bg:'#2a1220', motif:'petal' },
  { id:'tk_wave', name:'青海波の胴', emoji:'🌊', rarity:'N', desc:'藍の波模様フレーム', accent:'#3fa7d6', accent2:'#9be7ff', bg:'#0d1b2e', motif:'wave' },
  { id:'tk_matcha', name:'抹茶の胴', emoji:'🍵', rarity:'N', desc:'深緑の落ち着いた意匠', accent:'#7fb069', accent2:'#cfe8b8', bg:'#14231a', motif:'leaf' },
  { id:'tk_sunset', name:'夕焼け祭り', emoji:'🌇', rarity:'R', desc:'夕空オレンジの提灯色', accent:'#ff8a3c', accent2:'#ffd34d', bg:'#2b1408', motif:'lantern' },
  { id:'tk_indigo', name:'藍染め夜祭り', emoji:'🏮', rarity:'R', desc:'藍と朱の夜祭りテーマ', accent:'#5b8cff', accent2:'#ff6b5e', bg:'#0c1230', motif:'lantern' },
  { id:'tk_gold', name:'金箔の胴', emoji:'👑', rarity:'SR', desc:'金箔と黒漆の高級意匠', accent:'#f5c542', accent2:'#fff0b3', bg:'#241a05', motif:'coin' },
  { id:'tk_aurora', name:'オーロラ太鼓', emoji:'🌌', rarity:'SR', desc:'極光グリーンの背景テーマ', accent:'#2ee6c8', accent2:'#7c5cff', bg:'#06222a', motif:'star' },
  { id:'tk_rainbow', name:'虹色超人太鼓', emoji:'🌈', rarity:'SSR', desc:'伝説の虹色フレーム', accent:'#ff5d8f', accent2:'#3fd6ff', bg:'#1a0a2e', motif:'rainbow' }
];
var pwSkinCur = null, pwSkin3dDirty = true, pwCoinToken = '', pwCoinEarned = 0;
function pwSkinById(id) { for (var i = 0; i < PW_TAIKO_SKINS.length; i++) if (PW_TAIKO_SKINS[i].id === id) return PW_TAIKO_SKINS[i]; return null; }
function pwSkinApply(id) {
  pwSkinCur = pwSkinById(id);
  pwSkin3dDirty = true;
  var root = document.documentElement;
  if (pwSkinCur) {
    root.classList.add('pw-skin-on');
    root.style.setProperty('--pwSkinAccent', pwSkinCur.accent);
    root.style.setProperty('--pwSkinAccent2', pwSkinCur.accent2);
    root.style.setProperty('--pwSkinGlow', pwSkinCur.accent + '55');
  } else root.classList.remove('pw-skin-on');
}
function pwSkinApply3D() {
  pwSkin3dDirty = false;
  if (!pw3d.ready || !pw3d.mats || !pw3d.scene) { pwSkin3dDirty = true; return; }
  var M = pw3d.mats, s = pwSkinCur;
  function setEmissive(mat, hex, inten) { if (mat && mat.emissive) { mat.emissive.set(hex); if (inten != null) mat.emissiveIntensity = inten; } }
  function setColor(mat, hex) { if (mat && mat.color) mat.color.set(hex); }
  /* 胴（drumBody/vermillion）・提灯・レール・床・背景のみ。ノーツ/判定素材は不変 */
  setColor(M.drumBody, s ? s.accent : '#ffffff');
  setColor(M.vermillion, s ? s.accent2 : '#ffffff');
  setEmissive(M.lanternA, s ? s.accent : '#ff9a44');
  setEmissive(M.lanternB, s ? s.accent2 : '#f0643c');
  setEmissive(M.rail, s ? s.accent : '#ff8a3c');
  setEmissive(M.floor, s ? s.accent : '#ff7a3c');
  setColor(M.stud, s ? s.accent : '#3a3a42');
  if (pw3d.scene.background && pw3d.scene.background.set) pw3d.scene.background.set(s ? s.bg : '#20101c');
}
function pwSkinBackdrop(t) {
  if (!pwSkinCur) return;
  var s = pwSkinCur;
  ctx.save();
  ctx.globalAlpha = 0.16; ctx.fillStyle = s.bg; ctx.fillRect(0, 0, CW, CH);
  ctx.globalAlpha = 0.5; ctx.fillStyle = s.accent;
  /* 画面端のモチーフ列（レーン帯の上下の余白だけ。譜面には重ねない） */
  for (var i = 0; i < 14; i++) {
    var mx = (i + 0.5) * CW / 14, my = 12 + Math.sin(t * 1.4 + i * 1.3) * 3;
    if (s.motif === 'rainbow') ctx.fillStyle = 'hsl(' + ((i * 36 + t * 40) % 360) + ',90%,68%)';
    ctx.beginPath();
    if (s.motif === 'petal' || s.motif === 'leaf') ctx.ellipse(mx, my, 5, 3, i, 0, 6.29);
    else if (s.motif === 'wave') ctx.arc(mx, my, 4, Math.PI, 6.29);
    else ctx.arc(mx, my, s.motif === 'coin' ? 4 : 3, 0, 6.29);
    ctx.fill();
  }
  ctx.globalAlpha = 0.85; ctx.strokeStyle = s.accent; ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, CW - 3, CH - 3);
  ctx.restore();
}
function pwSkinLaneFrame(laneY, laneH) {
  if (!pwSkinCur) return;
  ctx.save();
  ctx.globalAlpha = 0.9; ctx.fillStyle = pwSkinCur.accent;
  ctx.fillRect(0, laneY - laneH / 2 - 3, CW, 3);
  ctx.fillRect(0, laneY + laneH / 2, CW, 3);
  ctx.globalAlpha = 0.55; ctx.fillStyle = pwSkinCur.accent2;
  for (var x = 14; x < CW; x += 36) {
    ctx.beginPath(); ctx.arc(x, laneY - laneH / 2 - 8, 2.4, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.arc(x, laneY + laneH / 2 + 8, 2.4, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}
function pwSkinDrumDecor(x, y, R) {
  if (!pwSkinCur) return;
  var s = pwSkinCur;
  ctx.save();
  /* 胴の外周リング＋鋲の色替え（革面・タップ境界は不変） */
  ctx.globalAlpha = 0.92; ctx.strokeStyle = s.accent; ctx.lineWidth = Math.max(3, R * 0.055);
  ctx.beginPath(); ctx.arc(x, y, R * 0.975, 0, 6.29); ctx.stroke();
  ctx.fillStyle = s.accent2;
  for (var i = 0; i < 28; i++) {
    var a = i / 28 * 6.283 + 0.11;
    if (s.motif === 'rainbow') ctx.fillStyle = 'hsl(' + (i * 13) + ',90%,68%)';
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * R * 0.905, y + Math.sin(a) * R * 0.905, Math.max(2.4, R * 0.034), 0, 6.29); ctx.fill();
  }
  ctx.restore();
}
(function pwCurrencyInit() {
  if (!window.PWCurrency) return;
  var slot = $('pwCoinSlot'); if (slot) PWCurrency.mountPill(slot);
  pwSkinApply(PWCurrency.equippedSkin('taiko'));
  var btn = $('pwSkinBtn');
  if (btn) btn.addEventListener('click', function () {
    PWCurrency.openGacha({ gameId: 'taiko', title: '太鼓スキンガチャ', pool: PW_TAIKO_SKINS, price: 100,
      onEquip: function (id) { pwSkinApply(id); },
      sfx: function () { try { blip(); } catch (e) {} } });
  });
  window.__pwTaikoSkin = { pool: PW_TAIKO_SKINS, current: function () { return pwSkinCur && pwSkinCur.id; },
    apply: pwSkinApply, earned: function () { return pwCoinEarned; } };
})();

fitCanvas();
renderSongList();
requestAnimationFrame(draw);

/* ---------------- オンライン対戦（PeerJS・フレンド招待制は friends.js が担う） ---------------- */
var PEER_PREFIX = 'playweb-tk-';
var PEER_OPTS = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' }, { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }, { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }] } };
var peer = null, conn = null, isHost = false, roomCode = '', heartbeatTimer = null, connTimer = null;
var opp = { score: 0, combo: 0, gauge: 0, fin: null };
var oppLeft = false, recorded = false, progTimer = null;
function genRoomCode() { var C = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; var s = ''; for (var i = 0; i < 6; i++) s += C.charAt(Math.floor(Math.random() * C.length)); return s; }
function peerAvailable() { return typeof window.Peer !== 'undefined'; }
function sendNet(o) { if (conn && conn.open) { try { conn.send(o); } catch (e) {} } }
function setOnlineStatus(html) { var el = $('onlineStatus'); if (el) el.innerHTML = html; }
function startHeartbeat() { stopHeartbeat(); heartbeatTimer = setInterval(function () { sendNet({ t: 'ping' }); }, 8000); }
function stopHeartbeat() { if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; } }
function armConnTimer(msg) { clearTimeout(connTimer); connTimer = setTimeout(function () { if (!conn || !conn.open) setOnlineStatus('<span class="err">' + msg + '</span>'); }, 25000); }
function disarmConnTimer() { clearTimeout(connTimer); }
function gateOk() {
  if (window.PWFriends && PWFriends.gateState) {
    var g = PWFriends.gateState();
    if (g === 'guest' || g === 'sdk-down') { setOnlineStatus('<span class="err">オンライン対戦にはログインが必要です。</span>'); return false; }
  }
  return true;
}
function setupConn(c) {
  conn = c;
  c.on('data', onNetData);
  c.on('open', function () { disarmConnTimer(); startHeartbeat(); });
  c.on('close', function () { if (conn === c) onNetDisconnected(); });
  c.on('error', function () { if (conn === c) onNetDisconnected(); });
}
function teardownOnline() {
  stopHeartbeat(); clearTimeout(connTimer);
  if (progTimer) { clearInterval(progTimer); progTimer = null; }
  try { if (conn) conn.close(); } catch (e) {}
  try { if (peer) peer.destroy(); } catch (e) {}
  conn = null; peer = null;
  /* 終了した部屋のコードを残すと friends.js が死んだ部屋へ招待してしまうため必ず消す */
  window.PW_ROOM_CODE = '';
}
function resetVs() {
  opp = { score: 0, combo: 0, gauge: 0, fin: null };
  oppLeft = false; recorded = false;
  $('vsOppScore').textContent = '0'; $('vsOppCombo').textContent = ''; $('vsOppGauge').style.width = '0%';
  $('vsMeScore').textContent = '0'; $('vsMeCombo').textContent = ''; $('vsMeGauge').style.width = '0%';
}
function hostRoom(codeArg) {
  if (window.PWSolo) return; /* ソロモード時はマルチ無効 */
  if (!peerAvailable()) { setOnlineStatus('<span class="err">オンライン機能を読み込めませんでした。</span>'); return; }
  if (!gateOk()) return;
  teardownOnline(); isHost = true; roomCode = (typeof codeArg === 'string' && codeArg.length === 6) ? codeArg.toUpperCase() : genRoomCode();
  setOnlineStatus('部屋を作成中…');
  try { peer = new Peer(PEER_PREFIX + roomCode, PEER_OPTS); } catch (e) { setOnlineStatus('<span class="err">接続の作成に失敗しました。</span>'); return; }
  /* Peer の 'open' が来ないまま「部屋を作成中…」で固まらないよう15秒タイムアウトを張る。
     部屋コードの公開（PW_ROOM_CODE）はブローカー登録が確定する 'open' 後に行う
     （登録前に招待が飛ぶと、実在する部屋でもゲストが peer-unavailable になるため） */
  var hostPeer = peer, hostOpened = false;
  setTimeout(function () {
    if (peer === hostPeer && !hostOpened) {
      teardownOnline();
      setOnlineStatus('<span class="err">接続を確立できませんでした（部屋の作成がタイムアウトしました）。通信環境を確認してもう一度お試しください。</span>');
    }
  }, 15000);
  peer.on('open', function () {
    hostOpened = true;
    window.PW_ROOM_CODE = roomCode;
    $('leaveBtn').classList.remove('hidden');
    setOnlineStatus('相手の参加を待っています…');
  });
  peer.on('connection', function (c) { setupConn(c); armConnTimer('相手との接続を確立できませんでした。'); });
  peer.on('error', function (err) { if (err && err.type === 'unavailable-id') { if ((hostRoom._pwRetry = (hostRoom._pwRetry || 0) + 1) <= 8) setTimeout(function () { hostRoom(codeArg); }, 800); else setOnlineStatus('<span class="err">接続できませんでした。ゲーセンからもう一度お試しください。</span>'); } });
  peer.on('disconnected', function () { try { peer.reconnect(); } catch (e) {} });
}
function joinRoom(codeArg) {
  if (window.PWSolo) return; /* ソロモード時はマルチ無効 */
  if (!peerAvailable()) { setOnlineStatus('<span class="err">オンライン機能を読み込めませんでした。</span>'); return; }
  if (!gateOk()) return;
  var code = ((typeof codeArg === 'string' && codeArg) ? codeArg : '').trim().toUpperCase();
  if (code.length !== 6) { setOnlineStatus('<span class="err">接続できませんでした。</span>'); return; }
  teardownOnline(); isHost = false; roomCode = code;
  setOnlineStatus('接続中…');
  try { peer = new Peer(undefined, PEER_OPTS); } catch (e) { setOnlineStatus('<span class="err">接続の作成に失敗しました。</span>'); return; }
  var joinPeer = peer;
  var joinDeadline = Date.now() + 20000;
  var joinPeerOpen = false, joinConnOpen = false;
  function tryJoinConnect() {
    armConnTimer('接続を確立できませんでした。');
    var c = peer.connect(PEER_PREFIX + code, { reliable: true });
    setupConn(c);
    c.on('open', function () {
      joinConnOpen = true;
      $('leaveBtn').classList.remove('hidden');
      sendNet({ t: 'hello' });
      setOnlineStatus('接続しました。ホストの開始を待っています…');
    });
  }
  peer.on('open', function () { joinPeerOpen = true; tryJoinConnect(); });
  /* ゲスト側 Peer の 'open' 自体が来ない場合も固まらないようにする */
  setTimeout(function () {
    if (peer === joinPeer && !joinPeerOpen) {
      teardownOnline();
      setOnlineStatus('<span class="err">接続を確立できませんでした（タイムアウト）。通信環境を確認してもう一度お試しください。</span>');
    }
  }, 15000);
  peer.on('error', function (err) {
    if (!err || err.type !== 'peer-unavailable') return;
    /* 招待は Firestore で先行するため、ホストのブローカー登録前に参加すると
       実在する部屋でも peer-unavailable になる。約1.5秒間隔で最大約20秒リトライする */
    if (!joinConnOpen && Date.now() < joinDeadline) {
      setOnlineStatus('接続中…（部屋を探しています）');
      setTimeout(function () { if (peer === joinPeer && !joinConnOpen) tryJoinConnect(); }, 1500);
      return;
    }
    setOnlineStatus('<span class="err">部屋が見つかりませんでした。</span>');
  });
}
/* ===== ゲーセン対戦の自動接続（PW_MATCH） =====
   ゲーセンで対戦/協力が成立して遷移してきた場合、決定的ルームコード
   PW_MATCH_CODE でホストは部屋作成・ゲストは自動参加する。
   PeerJS 読込（friends.js 経由）を最大約10秒待つ。ソロモードでは何もしない。 */
(function pwArcadeAutoJoin() {
  var m = window.PW_MATCH;
  if (!m || window.PWSolo) return;
  if (m.npc) { /* CPU対戦/協力NPCが無いのでソロ画面のまま */ return; }
  if (window.PWRhythm) return; /* v247: ゲーセン対戦はGameSessionDO(pw_rhythm.js)。旧PeerJS経路は使わない */
  var code = window.PW_MATCH_CODE || m.code;
  if (!code) return;
  var tries = 0;
  function attempt() {
    if (true && typeof Peer === 'undefined') {
      if (window.PWFriends && PWFriends.ensurePeerLib) { try { PWFriends.ensurePeerLib(); } catch (e) {} }
      if (++tries <= 20) { setTimeout(attempt, 500); return; }
    }
    try { var b=document.querySelector('button[data-m="online"]'); if (b) b.click(); } catch (e) {}
    if (m.role === 'host') hostRoom(code); else joinRoom(code);
  }
  function kick() { setTimeout(attempt, 300); }
  if (document.readyState === 'complete') kick();
  else window.addEventListener('load', kick);
})();
function leaveOnline() {
  sendNet({ t: 'leave' });
  teardownOnline();
  window.PW_ROOM_CODE = '';
  $('leaveBtn').classList.add('hidden');
  $('vsStartBtn').classList.add('hidden');
  setOnlineStatus('');
  if (playing) stopSong(true);
  resetStage();
}
function hostStartMatch() {
  resetVs();
  sendNet({ t: 'start', song: selSong, diff: selDiff });
  setOnlineStatus('対戦開始！');
  beginOnlineSong();
}
function beginOnlineSong() {
  startSong();
  if (progTimer) clearInterval(progTimer);
  progTimer = setInterval(sendProg, 500); /* v247: 判定バッチ2Hz */
}
function sendProg() {
  if (mode !== 'online' || !conn) return;
  sendNet({ t: 'prog', score: score, combo: combo, gauge: Math.round(gauge), done: playing ? 0 : 1 });
}
function finishOnline(res, totalScore, isBest) {
  if (progTimer) { clearInterval(progTimer); progTimer = null; }
  var myFin = { score: totalScore, good: counts.good, ok: counts.ok, bad: counts.bad, maxCombo: maxCombo, gauge: Math.round(gauge) };
  sendNet({ t: 'fin', fin: myFin });
  if (opp.fin || oppLeft) showVsResult(res, myFin, isBest);
  else {
    var p = $('resultPanel');
    p.innerHTML = '<div class="rdetail" style="font-size:16px">あなたのスコア <b style="color:var(--txt)">' + totalScore.toLocaleString() + '</b><br>相手の終了を待っています…</div>';
    p.classList.remove('hidden');
    pendingVs = { res: res, myFin: myFin, isBest: isBest };
  }
}
var pendingVs = null;
function showVsResult(res, myFin, isBest) {
  pendingVs = null;
  var o = opp.fin;
  var verdict, result;
  if (oppLeft || !o) { verdict = '🏆 あなたの勝ち！（相手が退出）'; result = 'win'; }
  else if (myFin.score > o.score) { verdict = '🏆 あなたの勝ち！'; result = 'win'; }
  else if (myFin.score < o.score) { verdict = '相手の勝ち…'; result = 'lose'; }
  else if (maxCombo > o.maxCombo) { verdict = '🏆 あなたの勝ち！（コンボ差）'; result = 'win'; }
  else if (maxCombo < o.maxCombo) { verdict = '相手の勝ち…（コンボ差）'; result = 'lose'; }
  else { verdict = '引き分け'; result = 'draw'; }
  var vsInfo = verdict + '<br>あなた ' + myFin.score.toLocaleString() + ' 点 vs 相手 ' + (o ? o.score.toLocaleString() : '-') + ' 点';
  showResult(res, myFin.score, !!isBest, vsInfo);
  if (!recorded) {
    recorded = true;
    if (window.PWFriends && PWFriends.recordMatch) PWFriends.recordMatch(result);
  }
}
function requestRematch() {
  if (isHost) { hostStartMatch(); }
  else { sendNet({ t: 'rematch' }); setOnlineStatus('再戦をリクエストしました…'); }
}
function onNetData(m) {
  if (!m || m.t === 'ping') return;
  if (m.t === 'hello') {
    if (isHost) {
      $('vsStartBtn').classList.remove('hidden');
      setOnlineStatus('相手が参加しました！「対戦スタート」を押してください。');
    }
    return;
  }
  if (m.t === 'start') {
    selSong = songById(m.song).id; selDiff = DIFFS[m.diff] ? m.diff : 'normal';
    var sgs = songById(selSong);
    if (sgs.real) ensureRealAudio(sgs); /* 実音源は先に読み込み始め、完了後に startSong が自動開始する */
    renderSongList();
    setOnlineStatus('対戦開始！');
    beginOnlineSong();
    return;
  }
  if (m.t === 'prog') {
    opp.score = m.score; opp.combo = m.combo; opp.gauge = m.gauge;
    $('vsOppScore').textContent = Number(m.score).toLocaleString();
    $('vsOppCombo').textContent = m.combo >= 2 ? m.combo + 'コンボ' : '';
    $('vsOppGauge').style.width = m.gauge + '%';
    return;
  }
  if (m.t === 'fin') {
    opp.fin = m.fin;
    if (pendingVs) showVsResult(pendingVs.res, pendingVs.myFin, pendingVs.isBest);
    return;
  }
  if (m.t === 'rematch') { if (isHost) hostStartMatch(); return; }
  if (m.t === 'leave') { onOppLeft(); return; }
}
function onOppLeft() {
  oppLeft = true;
  setOnlineStatus('<span class="err">相手が退出しました。</span>');
  if (pendingVs) showVsResult(pendingVs.res, pendingVs.myFin, pendingVs.isBest);
}
function onNetDisconnected() {
  setOnlineStatus('<span class="err">接続が切れました。</span>');
  if (playing || pendingVs) onOppLeft();
}
$('leaveBtn').addEventListener('click', function () { leaveOnline(); });
$('vsStartBtn').addEventListener('click', function () { $('vsStartBtn').classList.add('hidden'); hostStartMatch(); });

/* v247 第4波: GameSessionDO移行(開始バリア+時計同期+判定バッチ2Hz+譜面再現観戦)。
   本体はIIFE内のため状態はconfigアクセサで渡し、protocol関数はローカルへ代入する。 */
if (window.PWRhythm) {
  var pwRt = PWRhythm.attach({
    game: 'taiko', machineId: 'taiko',
    getSel: function () { return { song: selSong, diff: selDiff }; },
    applySel: function (song, diff) {
      selSong = songById(song).id; selDiff = DIFFS[diff] ? diff : 'normal';
      var sgs = songById(selSong);
      if (sgs.real) ensureRealAudio(sgs); /* 選曲同期時点で先読みし同時開始のズレを防ぐ */
      renderSongList();
    },
    preload: function (song) { var s = songById(song); if (s.real) ensureRealAudio(s); },
    audioReady: function (song) { var s = songById(song); return !s.real || realState(s) === 'ready'; },
    getDuration: function (song) { return songById(song).duration || 0; },
    isPlaying: function () { return playing; },
    getSongTime: function () { return songTime; },
    getCounts: function () { return counts; },
    getMaxCombo: function () { return maxCombo; },
    getMode: function () { return mode; },
    setHost: function (v) { isHost = v; },
    setConn: function (c) { conn = c; },
    status: setOnlineStatus,
    onNetData: onNetData,
    resetVs: resetVs,
    begin: beginOnlineSong,
    stopSong: function () { stopSong(true); },
    setSeek: function (sec) { window.__pwSeekPos = sec; },
    restoreProg: function (p) {
      score = p.score || 0; combo = p.combo || 0;
      maxCombo = p.maxCombo || maxCombo;
      if (typeof p.gauge === 'number') gauge = p.gauge;
      if (p.counts) counts = Object.assign({}, counts, p.counts);
      updateHUD(true);
    },
    applyRemoteJudge: function (idx, res) {
      var nt = chart[idx];
      if (!nt || nt.judged) return false;
      nt.judged = res === 'bad' ? 2 : 1; nt.res = res;
      applyJudge(nt, res);
      return true;
    },
    chartIndex: function (nt) { return chart.indexOf(nt); },
    getOppFin: function () { return opp.fin; },
    setOppFin: function (f) { opp.fin = f; },
    getOppLeft: function () { return oppLeft; },
    setOppLeft: function (v) { oppLeft = v; },
    getPendingVs: function () { return pendingVs; },
    setPendingVs: function (v) { pendingVs = v; },
    showVsResult: showVsResult,
    origLeave: leaveOnline,
    origFinishOnline: finishOnline,
    getState: function () {
      return { playing: playing, songTime: songTime, selSong: selSong, selDiff: selDiff,
               mode: mode, oppScore: opp.score, oppCombo: opp.combo, myScore: score,
               counts: Object.assign({}, counts) };
    },
    debugHit: function (n, res) {
      var c = 0;
      for (var i = 0; i < chart.length && c < n; i++) {
        if (!chart[i].judged && chart[i].t >= songTime - 0.1) {
          chart[i].judged = 1; chart[i].res = res; applyJudge(chart[i], res); c++;
        }
      }
      return c;
    },
    debugFinish: function () { if (playing) finishSong(); },
    debugPickShortest: function () {
      /* 検証用: 観戦・再接続の間に自然終了しないよう最長曲を選ぶ */
      var songs = SONGS.filter(function (s) { return s.duration; })
        .slice().sort(function (a, b) { return b.duration - a.duration; });
      selSong = songs[0].id; selDiff = 'easy'; renderSongList();
      return { id: songs[0].id, duration: songs[0].duration };
    },
  });
  if (pwRt) {
    sendNet = pwRt.sendNet;
    hostStartMatch = pwRt.hostStartMatch;
    requestRematch = pwRt.requestRematch;
    leaveOnline = pwRt.leaveOnline;
    finishOnline = pwRt.finishOnline;
    applyJudge = pwRt.wrapApplyJudge(applyJudge);
  }
}

/* ================================================================
   v118 新システム：うら譜面生成／解放条件／FAST・LATE／レーティング／
   楽曲ミッション＆スタンプ／デイリーチャレンジ／お気に入り／絞り込み／
   ランダム選曲／練習モード／ポーズ＆リスタート／オートプレイ／プレイ統計
   （キャラ・ガチャ・バトル・ジェム経済は v118 で全撤去。
     旧キャラ系セーブは今後読み書きしない）
   ================================================================ */
/* ---------------- うら譜面（実音源）：全オンセット在庫を最大限採用し、
   強い区間では半ステップ（32分）連打を許容する。step は分数になり得るが
   時刻 t でソートして返すため判定・描画は従来どおり t 基準で破綻しない ---------------- */
function buildChartUra(song) {
  var stepDur = 60 / song.bpm / 4;
  var stepsPerBar = (song.beatsPerBar || 4) * 4;
  var totalSteps = songTotalSteps(song);
  var rng = mulberry32(hashStr('taiko:' + song.id + ':ura'));
  var notes = [];
  var lastPos = -9999;
  function consider(pos, str) {
    if (str <= 0) return;
    if (pos - lastPos < 0.5) return;
    var t = gridTime(song, pos);
    if (t > song.duration - 0.2) return;
    var r = rng();
    var type = (str >= 5) ? (r < 0.62 ? 'don' : 'katsu') : (r < 0.42 ? 'don' : 'katsu');
    var n = notes.length, run = 0;
    while (run < 12 && run < n && notes[n - 1 - run].type === type) run++;
    if (run >= 12) type = (type === 'don') ? 'katsu' : 'don';
    notes.push({ step: pos, t: t, type: type, judged: 0, res: null }); /* うらの位置は元々32分グリッド上：時刻はグリッド時刻そのもの（delta は掛けない、v145） */
    lastPos = pos;
  }
  for (var step = stepsPerBar; step <= totalSteps; step++) {
    var t0 = gridTime(song, step);
    if (t0 > song.duration - 0.2) break;
    var ch = inChorus(song, t0);
    var str = onsetStr(song, step);
    if (str <= 0) str = xonStr(song, step);
    var eff = ch ? Math.min(9, str + 3) : str;
    if (str >= 1) consider(step, eff); /* 強度1以上は原則全採用 */
    /* 半ステップ（32分）：サビ or 前後どちらかが強いオンセットの区間だけ */
    var strN = (step + 1 <= totalSteps) ? Math.max(onsetStr(song, step + 1), xonStr(song, step + 1)) : 0;
    if ((ch || eff >= 6 || strN >= 6) && (eff >= 3 || strN >= 3)) {
      if (ch || rng() < 0.85) consider(step + 0.5, Math.max(eff, strN));
    }
  }
  notes.sort(function (a, b) { return (a.t - b.t) || (a.step - b.step); });
  return notes;
}
/* ---------------- 新セーブ群（stamps / fav / stats / clear） ---------------- */
var STAMPS_KEY = 'taiko_stamps_v1', FAV_KEY = 'taiko_fav_v1', STATS_KEY = 'taiko_stats_v1', CLEAR_KEY = 'taiko_clear_v1';
function loadJsonKey(k, def) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return (v && typeof v === 'object') ? v : def; } catch (e) { return def; } }
function saveJsonKey(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
var stampsCache = null;
function loadStamps() {
  if (stampsCache) return stampsCache;
  var s = loadJsonKey(STAMPS_KEY, {});
  if (!s.daily || typeof s.daily !== 'object') s.daily = {};
  stampsCache = s;
  return s;
}
function storeStamps() { if (stampsCache) saveJsonKey(STAMPS_KEY, stampsCache); }
function stampKey(songId, diff) { return songId + ':' + diff; }
function getStamp(songId, diff) { var s = loadStamps(); var v = s[stampKey(songId, diff)]; return (v && typeof v === 'object') ? v : null; }
var MISS_THRESH = { easy: 10, normal: 7, hard: 5, oni: 3, ura: 2 };
function awardStamps(songId, diff, res, badCount) {
  var s = loadStamps();
  var k = stampKey(songId, diff);
  var cur = s[k] || {};
  if (res.clear) cur.c = 1;
  if (badCount <= MISS_THRESH[diff]) cur.m = 1;
  if (res.rank === 'S') cur.s = 1;
  s[k] = cur;
  if (res.clear && dailySongId() === songId) { if (!s.daily) s.daily = {}; s.daily[dateStr(new Date())] = songId; }
  storeStamps();
}
function stampProgress() {
  var s = loadStamps();
  var got = 0, total = SONGS.length * DIFF_KEYS.length * 3;
  SONGS.forEach(function (sg) { DIFF_KEYS.forEach(function (d) { var st = s[stampKey(sg.id, d)]; if (st) { if (st.c) got++; if (st.m) got++; if (st.s) got++; } }); });
  return { got: got, total: total };
}
function loadClearMap() { return loadJsonKey(CLEAR_KEY, {}); }
function markClearFc(songId, diff, isFc, isPerfect) {
  var m = loadClearMap();
  var k = stampKey(songId, diff);
  var e = m[k] || {};
  e.c = 1;
  if (isFc) e.f = 1;
  if (isPerfect) e.p = 1; /* 全良（良のみ・可不可ゼロ）。過去分は遡って付けない */
  m[k] = e;
  saveJsonKey(CLEAR_KEY, m);
}
function hasCleared(songId, diff) {
  var m = loadClearMap();
  var e = m[stampKey(songId, diff)];
  if (e && e.c) return true;
  if (rankVal(getRank(songId, diff)) >= 4) return true; /* 旧セーブ互換：A以上はクリア時のみ付く */
  var st = getStamp(songId, diff);
  return !!(st && st.c);
}
function hasFc(songId, diff) { var m = loadClearMap(); var e = m[stampKey(songId, diff)]; return !!(e && e.f); }
function hasPerfect(songId, diff) { var m = loadClearMap(); var e = m[stampKey(songId, diff)]; return !!(e && e.p); }
/* ---------------- うら解放条件：その曲の「おに」をランクA以上でクリア ---------------- */
function isUraUnlocked(songId) { return rankVal(getRank(songId, 'oni')) >= 4; }
/* ---------------- デイリーチャレンジ曲：日付文字列の決定的ハッシュで選出 ---------------- */
function dateStr(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function dailySongId(ds) {
  var str = ds || dateStr(new Date());
  var h = 0;
  for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0; /* 文字コード×31 の累積ハッシュ */
  var idx = h % SONGS.length;
  while (!songVisible(SONGS[idx])) idx = (idx + 1) % SONGS.length;
  return SONGS[idx].id;
}
/* ---------------- お気に入り ---------------- */
function loadFavs() { var a = loadJsonKey(FAV_KEY, []); return Array.isArray(a) ? a : []; }
function isFav(id) { return loadFavs().indexOf(id) >= 0; }
function toggleFav(id) {
  var a = loadFavs();
  var i = a.indexOf(id);
  if (i >= 0) a.splice(i, 1); else a.push(id);
  saveJsonKey(FAV_KEY, a);
  return i < 0;
}
/* ---------------- プレイ統計（通常プレイのみ） ---------------- */
function loadStats() { var s = loadJsonKey(STATS_KEY, {}); return { plays: s.plays | 0, notes: s.notes | 0, sec: s.sec | 0 }; }
function addStats(notesJudged, sec) {
  var s = loadStats();
  s.plays++; s.notes += notesJudged; s.sec += Math.max(0, Math.round(sec));
  saveJsonKey(STATS_KEY, s);
}
/* ---------------- レーティング ---------------- */
/* RANK_COEF は新システム定義部（ONSET_P 直前）で定義済み */
function chartValue(songId, diff) {
  var best = getBest(songId, diff);
  if (best === null) return 0;
  var lv = diffLevel(songById(songId), diff);
  var rank = getRank(songId, diff);
  var coef = rank ? (RANK_COEF[rank] || 0.50) : 0.50; /* ランク記録が無いベストは「クリアのみ」扱い */
  var v = lv * coef;
  if (hasFc(songId, diff)) v *= 1.05;
  return v;
}
function ratingTitle(r) { return r < 10 ? 'ビギナー' : (r < 25 ? 'レギュラー' : (r < 40 ? 'アドバンス' : (r < 55 ? 'エキスパート' : (r < 70 ? 'マスター' : (r < 85 ? 'グランドマスター' : 'レジェンド'))))); }
function ratingInfo() {
  var vals = [];
  SONGS.forEach(function (sg) { DIFF_KEYS.forEach(function (d) { var v = chartValue(sg.id, d); if (v > 0) vals.push(v); }); });
  vals.sort(function (a, b) { return b - a; });
  var top = vals.slice(0, 15);
  if (!top.length) return { rating: 0, title: 'ビギナー', count: 0 };
  var sum = 0;
  top.forEach(function (v) { sum += v; });
  var rating = Math.round((sum / top.length) * 10 * 10) / 10;
  return { rating: rating, title: ratingTitle(rating), count: top.length };
}
/* ---------------- 絞り込みチップとランダム選曲 ---------------- */
var selFilter = 'all';
var FILTERS = [['all', 'すべて'], ['fav', '★お気に入り'], ['lv5', 'Lv〜5'], ['lv68', 'Lv6〜8'], ['lv9', 'Lv9〜'], ['unplayed', '未プレイ'], ['cleared', 'クリア済'], ['fc', 'フルコンボ']];
function songMatchesFilter(s) {
  var lv = diffLevel(s, selDiff);
  switch (selFilter) {
    case 'fav': return isFav(s.id);
    case 'lv5': return lv <= 5;
    case 'lv68': return lv >= 6 && lv <= 8;
    case 'lv9': return lv >= 9;
    case 'unplayed': return getBest(s.id, selDiff) === null;
    case 'cleared': return hasCleared(s.id, selDiff);
    case 'fc': return hasFc(s.id, selDiff);
    default: return true;
  }
}
function renderFilterChips() {
  var el = $('filterChips');
  if (!el) return;
  el.innerHTML = FILTERS.map(function (f) { return '<button data-f="' + f[0] + '"' + (f[0] === selFilter ? ' class="on"' : '') + '>' + f[1] + '</button>'; }).join('');
  el.querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () { pendingStart = false; selFilter = b.dataset.f; renderSongList(); blip(); });
  });
}
function randomPick() {
  var pool = SONGS.filter(function (s) { return songVisible(s) && (selGenre === 'すべて' || s.cat === selGenre) && songMatchesFilter(s); });
  if (!pool.length) { toast('条件に合う曲がありません'); return; }
  var s = pool[Math.floor(Math.random() * pool.length)];
  selSong = s.id;
  if (s.real) ensureRealAudio(s);
  renderSongList();
  toast('🎲 ' + s.title);
}
/* ---------------- 練習／オート／ポーズ／FAST・LATE ---------------- */
var practiceMode = false, autoMode = false, paused = false, pausedSongTime = 0, playStartPos = 0;
var judgeDts = []; /* {dt, res} dt = ノーツ時刻 − 判定時刻（+ = 早押し FAST / − = 遅押し LATE）。lastJudgeDt と同じ符号規約 */
var lastPrevBest = null, lastBestDiff = 0;
function isPracticePlay() { return practiceMode && mode === 'solo'; }
function isAutoPlay() { return autoMode && !testPlayActive && mode === 'solo'; }
function recordsSuppressed() { return isPracticePlay() || isAutoPlay() || testPlayActive || customPlayActive || !!window.__pwSpectating; }
function practiceStartPos(song) {
  if (song.chorus && song.chorus.length) return song.chorus[0][0];
  return buildSongData(song).duration * 0.3;
}
function countdownEndPos() { return playStartPos; }
// 読み込み負荷で発火が遅れても、譜面だけが先行して巻き戻らないようにする。
function realLeadTime() {
  return playStartPos + Math.min(0, (performance.now() - realStartPerf) / 1000);
}
function fastLateStats() {
  var g = { fast: 0, late: 0 }, o = { fast: 0, late: 0 }, bins = [0, 0, 0, 0, 0, 0, 0, 0];
  judgeDts.forEach(function (e) {
    var tgt = e.res === 'good' ? g : o;
    if (e.dt > 0) tgt.fast++; else if (e.dt < 0) tgt.late++;
    bins[clamp(Math.floor((e.dt + 0.16) / 0.04), 0, 7)]++;
  });
  return { good: g, ok: o, bins: bins };
}
function histHtml() {
  var st = fastLateStats();
  var max = Math.max.apply(null, st.bins.concat([1]));
  var bars = st.bins.map(function (n) { return '<span class="histBar" style="height:' + Math.max(8, Math.round(n / max * 100)) + '%"></span>'; }).join('');
  return '<div class="flLine">良 FAST ' + st.good.fast + ' / LATE ' + st.good.late + ' ・ 可 FAST ' + st.ok.fast + ' / LATE ' + st.ok.late + '</div><div class="histWrap">' + bars + '</div><div class="histLbl"><span>◀ FAST（早）</span><span>LATE（遅）▶</span></div>';
}
function autoAdvance() {
  if (!isAutoPlay() || !playing || paused) return;
  while (notePtr < chart.length) {
    var nt = chart[notePtr];
    if (nt.t > songTime) break;
    if (!nt.judged) {
      nt.judged = 1; nt.res = 'good';
      judgeDts.push({ dt: 0, res: 'good' });
      applyJudge(nt, 'good');
    }
    notePtr++;
  }
}
/* ポーズ：対戦中はポーズ不可（従来仕様どおり。オンラインでは呼び出し側でも無効化する） */
function setPaused(on) {
  if (!playing || mode === 'online') return;
  if (on && songTime < countdownEndPos()) return; /* カウントダウン中はポーズしない */
  if (on === paused) return;
  paused = on;
  var pp = $('pausePanel');
  if (pp) pp.classList.toggle('hidden', !paused);
  /* テストプレイ専用のやり直し行は、テストプレイ中のポーズでだけ出す */
  var tpr = $('tpRestartRow');
  if (tpr) tpr.classList.toggle('hidden', !(paused && testPlayActive));
  if (paused) {
    pausedSongTime = songTime;
    if (curSong && curSong.real) {
      var r = realAudio[curSong.id];
      if (r && r.el && realStarted) { try { r.el.pause(); } catch (e) {} }
    } else if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  } else {
    if (curSong && curSong.real) {
      var r2 = realAudio[curSong.id];
      if (r2 && r2.el && realStarted) { try { var pr = r2.el.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} }
    } else if (AC) {
      /* シンセ時計は startCtx をずらして再開する（譜面時計とスケジューラが一緒に止まる） */
      startCtx = AC.currentTime - pausedSongTime;
      if (schedTimer) clearInterval(schedTimer);
      schedTimer = setInterval(scheduleAhead, 25);
    }
    songTime = pausedSongTime;
  }
}
function restartSong() {
  if (mode === 'online' || !curSong) return;
  paused = false;
  var pp = $('pausePanel');
  if (pp) pp.classList.add('hidden');
  stopSong(false);
  startSong(); /* 同曲・同難易度をカウントダウンから即再開 */
}
/* テストプレイ専用のやり直し（ポーズメニュー／リザルトからのみ呼ぶ）。
   「初めから」は開始位置 0、「テスト開始地点から」はテストプレイ開始時に
   edTestData.startPos へ記録した地点を使う。どちらも edTestData／edSession は
   保持したまま startSong し直すので、テスト譜面は維持され、記録も残らず、
   「やめる」からエディタへ戻れる（v124 のセッション保持仕様は壊さない） */
function restartTestFromTop() {
  if (!testPlayActive || !edTestData) return;
  testRestartPos = 0;
  restartSong();
}
function restartTestFromStartPoint() {
  if (!testPlayActive || !edTestData) return;
  testRestartPos = edTestData.startPos;
  restartSong();
}
/* ---------------- 「やめる」確認（v122 追加指示） ----------------
   演奏中の「やめる」（ポーズメニューの「やめる」も）は誤タップ防止のため、
   即座に終了せず確認ポップアップを挟む。確認中はポーズと同じ仕組みで
   譜面時計を凍結する（カウントダウン中でも効くよう、setPaused の制限を
   受けない専用の凍結／再開を使う。実音源のカウントダウンは開始タイマーを
   止めて残り時間を保持し、シンセは startCtx をずらして再開する）。
   対戦中はポーズ不可の従来仕様どおり凍結せず、文面だけ投了用にする
   （確定時は従来の leave＝投了フローそのまま）。 */
var quitConfirmOpen = false, quitWasPaused = false, quitFrozenAt = 0, quitRealRemain = 0;
function freezeForQuitConfirm() {
  quitFrozenAt = performance.now();
  pausedSongTime = songTime;
  paused = true; /* draw ループが songTime を pausedSongTime に固定し、hit() も止まる */
  if (curSong && curSong.real) {
    if (realStarted) {
      var r = realAudio[curSong.id];
      if (r && r.el) { try { r.el.pause(); } catch (e) {} }
    } else if (realPlayTimer) {
      clearTimeout(realPlayTimer); realPlayTimer = null;
      quitRealRemain = Math.max(0, realStartPerf - quitFrozenAt);
    }
  } else if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
}
function unfreezeForQuitConfirm() {
  paused = false;
  if (curSong && curSong.real) {
    if (realStarted) {
      var r = realAudio[curSong.id];
      if (r && r.el) { try { var pr = r.el.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {} }
    } else {
      realStartPerf = performance.now() + quitRealRemain;
      if (realPlayTimer) clearTimeout(realPlayTimer);
      realPlayTimer = setTimeout(fireRealStart, quitRealRemain);
    }
  } else if (AC) {
    startCtx = AC.currentTime - pausedSongTime;
    if (schedTimer) clearInterval(schedTimer);
    schedTimer = setInterval(scheduleAhead, 25);
  }
  songTime = pausedSongTime;
}
function openQuitConfirm() {
  if (!playing || quitConfirmOpen) return;
  quitConfirmOpen = true;
  quitWasPaused = paused;
  var online = (mode === 'online');
  $('quitModalMsg').textContent = online ? '投了しますか？（対戦をやめて、相手の勝ちになります）' : '本当にやめますか？';
  $('quitYesBtn').textContent = online ? '投了する' : 'やめる';
  if (!online && !paused) freezeForQuitConfirm();
  var pp = $('pausePanel');
  if (pp) pp.classList.add('hidden');
  $('quitModal').classList.remove('hidden');
}
function closeQuitConfirm(doQuit) {
  if (!quitConfirmOpen) return;
  quitConfirmOpen = false;
  $('quitModal').classList.add('hidden');
  if (doQuit) { doQuitSong(); return; }
  /* 「続ける」：ポーズ経由で開いた場合はポーズ画面へ戻し、それ以外は演奏を再開する */
  if (quitWasPaused) {
    var pp = $('pausePanel');
    if (pp) pp.classList.remove('hidden');
  } else if (mode !== 'online' && playing) {
    unfreezeForQuitConfirm();
  }
}
function doQuitSong() {
  if (testPlayActive && edSession) { returnToEditor(); return; } /* テストプレイはエディタへ戻る */
  paused = false;
  var pp = $('pausePanel');
  if (pp) pp.classList.add('hidden');
  if (mode === 'online') { sendNet({ t: 'leave' }); }
  stopSong(true);
  if (mode === 'online') { opp.fin = null; oppLeft = true; }
}
/* ---------------- スタンプ帳／記録モーダル／レーティング表示 ---------------- */
function renderStampBook() {
  var el = $('stampBody');
  if (!el) return;
  var pr = stampProgress();
  var html = '<p class="note">スタンプ ' + pr.got + ' / ' + pr.total + ' 個（曲×難易度ごとに クリア／ミス≤閾値／ランクS の3種）</p>';
  SONGS.forEach(function (s) {
    if (!songVisible(s)) return;
    html += '<div class="stampSong"><b>' + s.emo + ' ' + s.title + '</b>';
    DIFF_KEYS.forEach(function (d) {
      var st = getStamp(s.id, d);
      var lock = (d === 'ura' && !isUraUnlocked(s.id));
      html += '<div class="stampRow"><span>' + DIFFS[d].label + (lock ? ' 🔒' : '') + '</span><span>' + (st && st.c ? '✅クリア' : '⬜クリア') + ' ' + (st && st.m ? '✅ミス≤' + MISS_THRESH[d] : '⬜ミス≤' + MISS_THRESH[d]) + ' ' + (st && st.s ? '✅ランクS' : '⬜ランクS') + '</span></div>';
    });
    html += '</div>';
  });
  var st2 = loadStamps();
  var dkeys = Object.keys(st2.daily || {}).sort();
  html += '<p class="note">📅 デイリーチャレンジ達成日：' + (dkeys.length ? dkeys.join('、') : 'まだありません') + '</p>';
  el.innerHTML = html;
}
function renderRecords() {
  var el = $('recordsBody');
  if (!el) return;
  var ri = ratingInfo();
  var st = loadStats();
  var pr = stampProgress();
  el.innerHTML = '<div class="recBig">レーティング ' + ri.rating.toFixed(1) + '</div>'
    + '<div class="recLine">称号：<b>' + ri.title + '</b>（上位 ' + ri.count + ' 譜面で算出）</div>'
    + '<div class="recLine">総プレイ ' + st.plays + ' 回 ・ 判定ノーツ ' + st.notes.toLocaleString() + ' ・ 演奏時間 ' + Math.floor(st.sec / 60) + '分' + (st.sec % 60) + '秒</div>'
    + '<div class="recLine">スタンプ ' + pr.got + ' / ' + pr.total + ' 個</div>';
}
function renderRatingBar() {
  var el = $('ratingVal');
  if (el) { var ri = ratingInfo(); el.textContent = ri.rating.toFixed(1) + '（' + ri.title + '）'; }
  var dl = $('dailyLine');
  if (dl) dl.textContent = '📅 今日のチャレンジ：' + songById(dailySongId()).title;
  renderPlayerLine();
}
/* ---------------- v122: 称号（段位） ----------------
   タイトル行に「プレイヤー名 ・ 称号」を表示する。称号はクリア実績
   （taiko_clear_v1／ベスト記録に基づく hasCleared）から自動で決まる段位制で、
   最高称号は「達人」。レーティングの数値・称号は従来通り記録モーダルにも残る */
/* DAN_LADDER のデータ定義はファイル前方（SAVE_KEY 直後）にある */
function danCondText(e) {
  if (!e.kind) return 'はじめの称号';
  if (e.kind === 'oni') return e.need < 0 ? 'おに 全曲クリア' : 'おに ' + e.need + '曲クリア';
  return 'うら ' + e.need + '曲クリア';
}
function danCounts() {
  var o = 0, u = 0;
  SONGS.forEach(function (s) { if (hasCleared(s.id, 'oni')) o++; if (hasCleared(s.id, 'ura')) u++; });
  return { oni: o, ura: u, total: SONGS.length };
}
function danAchieved(e, c) {
  if (!e.kind) return true;
  if (e.kind === 'oni') return c.oni >= (e.need < 0 ? c.total : e.need);
  return c.ura >= e.need;
}
function danInfo() {
  var c = danCounts();
  var idx = 0;
  DAN_LADDER.forEach(function (e, i) { if (danAchieved(e, c)) idx = i; });
  var next = (idx + 1 < DAN_LADDER.length) ? DAN_LADDER[idx + 1] : null;
  var remain = null;
  if (next) {
    var have = next.kind === 'ura' ? c.ura : c.oni;
    var need = next.need < 0 ? c.total : next.need;
    remain = Math.max(0, need - have);
  }
  return { idx: idx, name: DAN_LADDER[idx].name, counts: c, next: next, remain: remain };
}
function playerName() {
  try {
    var u = window.PWAccount && PWAccount.user();
    if (u && u.username) return String(u.username);
  } catch (e) {}
  return 'ゲスト';
}
function renderPlayerLine() {
  var n = $('plName'); if (n) n.textContent = playerName();
  var d = $('plDan'); if (d) d.textContent = danInfo().name;
}
function renderDanModal() {
  var el = $('danBody');
  if (!el) return;
  var di = danInfo();
  var html = '<p class="note">今の称号は <b style="color:var(--gold)">' + di.name + '</b>（おに ' + di.counts.oni + '曲 ・ うら ' + di.counts.ura + '曲クリア）</p>';
  if (di.next) html += '<p class="note">次の称号「' + di.next.name + '」まで：' + (di.next.kind === 'ura' ? 'うら' : 'おに') + ' あと ' + di.remain + '曲クリア</p>';
  else html += '<p class="note">🎉 最高称号に到達しています！</p>';
  DAN_LADDER.forEach(function (e, i) {
    var st = i < di.idx ? '✅ 達成' : (i === di.idx ? '⭐ 現在' : '未達成');
    html += '<div class="danRow' + (i === di.idx ? ' cur' : '') + '"><span class="danName">' + e.name + '</span><span class="danCond">' + danCondText(e) + '</span><span class="danState">' + st + '</span></div>';
  });
  el.innerHTML = html;
}
/* ---------------- v122: マスコット「にゃん太」＋着せ替え ----------------
   バチを持った猫マスコットを SVG で手続き描画する（外部画像なし）。
   着せ替えアイテムは条件クリアで解放され、保存は同期セーブの素キー
   taiko_mascot_v1 = {unlocked:[...], wear:{hat, body, acc}, skin:'cream'}
   （skin は肌の色。解放条件なしでいつでも変更できる） */
var MASCOT_KEY = 'taiko_mascot_v1';
function anyDiffCleared(songId) { return DIFF_KEYS.some(function (d) { return hasCleared(songId, d); }); }
function mascotCondCtx() {
  var any = 0, fc = 0, sRank = 0;
  SONGS.forEach(function (s) {
    var cleared = false, f = false;
    DIFF_KEYS.forEach(function (d) {
      if (hasCleared(s.id, d)) cleared = true;
      if (hasFc(s.id, d)) f = true;
      if (getRank(s.id, d) === 'S') sRank = 1;
    });
    if (cleared) any++;
    if (f) fc++;
  });
  var dc = danCounts();
  return { oni: dc.oni, ura: dc.ura, total: dc.total, any: any, fc: fc, sRank: sRank };
}
var MASCOT_ITEMS = [
  { slot: 'hat', id: 'cap', name: '🧢 キャップ', condText: 'おにを1曲クリア', test: function (c) { return c.oni >= 1; } },
  { slot: 'hat', id: 'hachimaki', name: '🎌 はちまき', condText: '「Amenoshita2」をむずかしい以上でクリア', test: function () { return hasCleared('amenoshita', 'hard') || hasCleared('amenoshita', 'oni') || hasCleared('amenoshita', 'ura'); } }, /* v155: 旧条件の「まつり太鼓」は曲ごと削除されたため、同じ和風の実音源曲 Amenoshita2 へ付け替え。解放済みの人は unlocked 保存により保持される */
  { slot: 'hat', id: 'crown', name: '👑 おうかん', condText: 'うらを1曲クリア', test: function (c) { return c.ura >= 1; } },
  { slot: 'body', id: 'happi', name: '🎆 はっぴ', condText: '10曲クリア（難易度はどれでも）', test: function (c) { return c.any >= 10; } },
  { slot: 'body', id: 'sailor', name: '🎀 セーラーふく', condText: '「Love斬る」をクリア（難易度はどれでも）', test: function () { return anyDiffCleared('lovezaru'); } },
  { slot: 'body', id: 'tux', name: '🤵 タキシード', condText: '全曲クリア（難易度はどれでも）', test: function (c) { return c.any >= c.total; } },
  { slot: 'acc', id: 'bell', name: '🔔 すずの首輪', condText: 'フルコンボを1回', test: function (c) { return c.fc >= 1; } },
  { slot: 'acc', id: 'scarf', name: '🧣 マフラー', condText: '「オバリ♡」をクリア（難易度はどれでも）', test: function () { return anyDiffCleared('obari'); } },
  { slot: 'acc', id: 'glasses', name: '🕶 サングラス', condText: 'ランクSを1回取る', test: function (c) { return c.sRank >= 1; } }
];
var MASCOT_SLOTS = [['hat', '🧢 かぶりもの'], ['body', '👕 ふく'], ['acc', '✨ アクセサリ']];
/* 肌の色（体毛色）：着せ替えアイテムの解放条件とは切り離し、最初から全色に
   変更できる（本人の指定）。fur=体毛色、line=輪郭色、ear=耳の内側・ほっぺ、
   eye=目と口の色（暗い体毛色では目が埋もれないよう琥珀色にする）。
   保存は taiko_mascot_v1 の skin フィールド（旧セーブには無いので既定色） */
var MASCOT_SKINS = [
  { id: 'cream', name: 'クリーム', fur: '#fff6e8', line: '#d9b98c', ear: '#ffb3c1', eye: '#33302b' },
  { id: 'white', name: 'しろ', fur: '#ffffff', line: '#c9ced8', ear: '#ffb3c1', eye: '#33302b' },
  { id: 'orange', name: 'みかん', fur: '#f7b26a', line: '#d18a3e', ear: '#ffb3c1', eye: '#33302b' },
  { id: 'brown', name: 'ちゃいろ', fur: '#b07a4a', line: '#7d5230', ear: '#ffb3c1', eye: '#33302b' },
  { id: 'gray', name: 'グレー', fur: '#a8adb8', line: '#747a88', ear: '#ffb3c1', eye: '#33302b' },
  { id: 'black', name: 'くろ', fur: '#454052', line: '#232030', ear: '#c98bb0', eye: '#ffc93c' },
  { id: 'pink', name: 'ピンク', fur: '#ffd3e0', line: '#e79fb8', ear: '#ff9fb8', eye: '#33302b' },
  { id: 'blue', name: 'みずいろ', fur: '#bfe0f5', line: '#7fb2d9', ear: '#ffb3c1', eye: '#33302b' }
];
function mascotSkin() {
  var id = loadMascot().skin;
  /* 起動直後は MASCOT_SKINS の代入より先に mascotSVG が呼ばれることがある
     （選曲リストの初期描画）ため、未初期化時は既定色を返す */
  if (typeof MASCOT_SKINS === 'undefined') return { id: 'cream', name: 'クリーム', fur: '#fff6e8', line: '#d9b98c', ear: '#ffb3c1', eye: '#33302b' };
  for (var i = 0; i < MASCOT_SKINS.length; i++) if (MASCOT_SKINS[i].id === id) return MASCOT_SKINS[i];
  return MASCOT_SKINS[0];
}
function mascotSetSkin(id) {
  var ok = MASCOT_SKINS.some(function (sk) { return sk.id === id; });
  if (!ok) return false;
  var m = loadMascot();
  m.skin = id;
  saveMascot(m);
  renderMascotStage();
  return true;
}
function loadMascot() {
  var m = loadJsonKey(MASCOT_KEY, {});
  if (!Array.isArray(m.unlocked)) m.unlocked = [];
  if (!m.wear || typeof m.wear !== 'object') m.wear = { hat: null, body: null, acc: null };
  return m;
}
function saveMascot(m) { saveJsonKey(MASCOT_KEY, m); }
function checkMascotUnlocks(announce) {
  var m = loadMascot();
  var ctx = mascotCondCtx();
  var news = [];
  MASCOT_ITEMS.forEach(function (it) {
    if (m.unlocked.indexOf(it.id) < 0 && it.test(ctx)) { m.unlocked.push(it.id); news.push(it); }
  });
  if (news.length) {
    saveMascot(m);
    if (announce) toast('🎁 着せ替えアイテムをゲット！ ' + news.map(function (it) { return it.name; }).join(' ・ '));
  }
  return news;
}
function mascotWear(slot, id) {
  var m = loadMascot();
  if (id && m.unlocked.indexOf(id) < 0) return false;
  m.wear[slot] = id || null;
  saveMascot(m);
  renderMascotStage();
  return true;
}
function mascotSVG(size) {
  var w = loadMascot().wear || {};
  var s = size || 52;
  var sk = mascotSkin();
  var cream = sk.fur, line = '#34201e', pink = sk.ear, eye = sk.eye;
  var g = '';
  g += '<path d="M76 84 q18 -2 15 -20" fill="none" stroke="' + cream + '" stroke-width="7" stroke-linecap="round"/>';
  g += '<line x1="25" y1="66" x2="9" y2="42" stroke="#c98d4e" stroke-width="4.5" stroke-linecap="round"/><circle cx="9" cy="42" r="3.4" fill="#e2543e"/>';
  g += '<line x1="75" y1="66" x2="91" y2="42" stroke="#c98d4e" stroke-width="4.5" stroke-linecap="round"/><circle cx="91" cy="42" r="3.4" fill="#e2543e"/>';
  g += '<ellipse cx="50" cy="80" rx="24" ry="17" fill="' + cream + '" stroke="' + line + '" stroke-width="1.6"/>';
  if (w.body === 'happi') {
    g += '<path d="M27 74 a24 17 0 0 1 46 0 l-2 14 a24 10 0 0 1 -42 0 z" fill="#2f6fe4"/>';
    g += '<path d="M50 63 l0 30" stroke="#ffffff" stroke-width="2.4"/>';
    g += '<path d="M31 84 q19 8 38 0" stroke="#f5b921" stroke-width="3.4" fill="none"/>';
  } else if (w.body === 'sailor') {
    g += '<path d="M27 74 a24 17 0 0 1 46 0 l-2 14 a24 10 0 0 1 -42 0 z" fill="#33408f"/>';
    g += '<path d="M40 64 l10 9 l10 -9 l-3 -3 q-7 3 -14 0 z" fill="#ffffff"/>';
    g += '<path d="M46 71 l4 5 l4 -5 l-4 2.6 z" fill="#e63946"/>';
  } else if (w.body === 'tux') {
    g += '<path d="M27 74 a24 17 0 0 1 46 0 l-2 14 a24 10 0 0 1 -42 0 z" fill="#26222b"/>';
    g += '<path d="M42 63 l8 12 l8 -12 l-8 -2.4 z" fill="#ffffff"/>';
    g += '<path d="M44 66 l6 3 l-6 3 z M56 66 l-6 3 l6 3 z" fill="#e63946"/>';
  }
  g += '<ellipse cx="38" cy="96" rx="7" ry="3.6" fill="' + cream + '" stroke="' + line + '" stroke-width="1.2"/>';
  g += '<ellipse cx="62" cy="96" rx="7" ry="3.6" fill="' + cream + '" stroke="' + line + '" stroke-width="1.2"/>';
  g += '<circle cx="25" cy="66" r="5" fill="' + cream + '" stroke="' + line + '" stroke-width="1.2"/>';
  g += '<circle cx="75" cy="66" r="5" fill="' + cream + '" stroke="' + line + '" stroke-width="1.2"/>';
  // 大きな顔、小さな法被。帽子・アクセサリーも顔と同じ座標で拡大。
  g += '<g transform="translate(50 58) scale(1.30 1.08) translate(-50 -58)">';
  g += '<path d="M31 25 L37 6 L48 19 Z" fill="' + cream + '" stroke="' + line + '" stroke-width="1.6" stroke-linejoin="round"/>';
  g += '<path d="M69 25 L63 6 L52 19 Z" fill="' + cream + '" stroke="' + line + '" stroke-width="1.6" stroke-linejoin="round"/>';
  g += '<path d="M35 20 L38 11 L44 18 Z" fill="' + pink + '"/>';
  g += '<path d="M65 20 L62 11 L56 18 Z" fill="' + pink + '"/>';
  g += '<circle cx="50" cy="36" r="22" fill="' + cream + '" stroke="' + line + '" stroke-width="1.6"/>';
  g += '<ellipse cx="33" cy="45" rx="4.4" ry="2.8" fill="' + pink + '" opacity=".65"/>';
  g += '<ellipse cx="67" cy="45" rx="4.4" ry="2.8" fill="' + pink + '" opacity=".65"/>';
  if (w.acc === 'glasses') {
    g += '<rect x="29" y="29" width="17" height="11" rx="4" fill="#1f2430"/>';
    g += '<rect x="54" y="29" width="17" height="11" rx="4" fill="#1f2430"/>';
    g += '<path d="M46 33 h8" stroke="#1f2430" stroke-width="2.6"/>';
    g += '<path d="M31.5 31.5 h6 M56.5 31.5 h6" stroke="rgba(255,255,255,.5)" stroke-width="1.6"/>';
  } else {
    g += '<circle cx="41" cy="35" r="2.7" fill="' + eye + '"/><circle cx="59" cy="35" r="2.7" fill="' + eye + '"/>';
    g += '<circle cx="41.9" cy="34.1" r="0.9" fill="#ffffff"/><circle cx="59.9" cy="34.1" r="0.9" fill="#ffffff"/>';
  }
  g += '<ellipse cx="50" cy="41.5" rx="2.5" ry="1.8" fill="#f27d93"/>';
  g += '<path d="M50 43.4 q-2.6 3 -5.6 1.2 M50 43.4 q2.6 3 5.6 1.2" fill="none" stroke="' + eye + '" stroke-width="1.5" stroke-linecap="round"/>';
  g += '<path d="M28 40 l-9 -1.6 M29 45 l-9 1.8 M72 40 l9 -1.6 M71 45 l9 1.8" stroke="' + line + '" stroke-width="1.3" stroke-linecap="round"/>';
  if (w.hat === 'cap') {
    g += '<path d="M28.5 27 a21.5 21.5 0 0 1 43 0 z" fill="#e63946"/>';
    g += '<ellipse cx="50" cy="27.5" rx="17" ry="3.6" fill="#b91c1c"/>';
    g += '<circle cx="50" cy="6.5" r="2.6" fill="#b91c1c"/>';
  } else if (w.hat === 'hachimaki') {
    g += '<path d="M28.5 24 q21.5 -7 43 0 l0 7.5 q-21.5 -6.6 -43 0 z" fill="#ffffff" stroke="#d8cfc0" stroke-width="1"/>';
    g += '<circle cx="50" cy="24.6" r="3.4" fill="#e63946"/>';
    g += '<path d="M71 26 q7 1 8 7 M71 30 q6 2 6.6 8" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>';
  } else if (w.hat === 'crown') {
    g += '<path d="M33 17 L38 3 L46 12 L50 1 L54 12 L62 3 L67 17 Z" fill="#ffc93c" stroke="#d97706" stroke-width="1.4" stroke-linejoin="round"/>';
    g += '<circle cx="50" cy="11" r="2.2" fill="#e2543e"/><circle cx="40" cy="12.6" r="1.6" fill="#5ea0ff"/><circle cx="60" cy="12.6" r="1.6" fill="#5ea0ff"/>';
  }
  g += '</g>';
  if (w.acc === 'bell') {
    g += '<path d="M36 55 q14 7 28 0" fill="none" stroke="#e63946" stroke-width="3.6"/>';
    g += '<circle cx="50" cy="60.5" r="4.6" fill="#ffc93c" stroke="#d97706" stroke-width="1.2"/>';
    g += '<path d="M46.4 59.4 h7.2" stroke="#d97706" stroke-width="1.2"/>';
  } else if (w.acc === 'scarf') {
    g += '<path d="M33 53 q17 8 34 0 l0 6 q-17 7 -34 0 z" fill="#e2543e"/>';
    g += '<path d="M60 58 l3.4 12 l-7 1.4 l-2 -11.4 z" fill="#c93a26"/>';
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -6 100 108" width="' + s + '" height="' + Math.round(s * 1.02) + '" role="img" aria-label="マスコット にゃん太">' + g + '</svg>';
}
function renderMascotStage() {
  var svg = mascotSVG(176);
  $('mascotStage').innerHTML = svg;
  if (window.TaikoFestival) TaikoFestival.dress(svg);
  if ($('pickCat')) $('pickCat').innerHTML = svg;
  if (pw3d) pw3d.builtKey = '';
}
/* ---------------- マスコット「にゃん太」の演奏中アニメーション ----------------
   既存の rAF ループ（draw）から毎フレーム呼ばれ、#mascotStage の transform を
   書き換えるだけ（追加のタイマー／rAF は作らない。文字列が変わった時だけ書く）。
   拍のバウンスは曲の時計 songTime から位相を取るので、実音源／シンセ共通で
   BPM に同期し、ポーズ中は songTime が凍結するため一緒に止まる。
   着せ替えは内側の SVG（mascotSVG が wear を反映）なので、transform は着せ替え
   状態にそのまま追随する。 */
var mascotHopT = -1e9, mascotSadT = -1e9, mascotJoyT = -1e9; /* リアクション発生時刻（performance.now 基準） */
var mascotLastTf = '', mascotStageElCache = null;
function updateMascotAnim(now, tSong) {
  if (!mascotStageElCache) mascotStageElCache = $('mascotStage');
  var el = mascotStageElCache;
  if (!el) return;
  var st = (typeof tSong === 'number') ? tSong : songTime;
  var tf = '';
  if (playing && curData && st >= 0) {
    /* 拍（4ステップ）ごとのバウンス＋左右交互の足踏み傾け */
    var stepF = (curSong && curSong.real) ? gridStepAt(curSong, st) : (st / curData.stepDur);
    if (stepF < 0) stepF = 0;
    var beatF = stepF / 4, ph = beatF - Math.floor(beatF);
    var bounce = Math.sin(ph * Math.PI);
    var ty = -2 * bounce;
    var rot = (Math.floor(beatF) % 2 ? -1 : 1) * 2.4 * bounce;
    var sc = 1, tx = 0;
    /* ノーツを叩いた直後のはね（180ms で減衰） */
    var hk = 1 - (now - mascotHopT) / 180;
    if (hk > 0) { ty -= 3 * hk * hk; sc += 0.05 * hk; }
    /* ミスのしょんぼり揺れ（260ms で減衰） */
    var sk = 1 - (now - mascotSadT) / 260;
    if (sk > 0) { tx += Math.sin((now - mascotSadT) / 28) * 1.8 * sk; rot -= 3 * sk; }
    /* 50コンボごとの喜び（620ms：大きくはねて左右に揺れる） */
    var jk = (now - mascotJoyT) / 620;
    if (jk >= 0 && jk < 1) {
      var js = Math.sin(jk * Math.PI);
      ty -= 5 * js;
      rot += Math.sin(jk * Math.PI * 4) * 5 * (1 - jk);
      sc += 0.09 * js;
    }
    tf = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) rotate(' + rot.toFixed(1) + 'deg) scale(' + sc.toFixed(3) + ')';
  } else if (wrapEl.classList.contains('ingame')) {
    /* カウントダウン／リザルト等の待機中は小さくゆらゆら */
    var sw = Math.sin(now / 620);
    tf = 'translateY(' + (-1.2 * Math.abs(sw)).toFixed(1) + 'px) rotate(' + (1.6 * sw).toFixed(1) + 'deg)';
  }
  if (tf !== mascotLastTf) { mascotLastTf = tf; el.style.transform = tf; }
}
function mascotDetailHtml() {
  return '<button type="button" class="sdMascot" id="sdMascotBtn" aria-label="にゃん太の着せ替え">' + mascotSVG(46) + '<span class="sdMascotLbl">👗 着せ替え</span></button>';
}
function renderMascotModal() {
  var el = $('mascotBody');
  if (!el) return;
  var m = loadMascot();
  var html = '<div class="mascotPrev">' + mascotSVG(118) + '<div class="note">太鼓マスコット「にゃん太」。条件をクリアすると着せ替えアイテムが増えます</div></div>';
  var curSkin = mascotSkin();
  html += '<div class="mascotSlotLbl">🎨 はだのいろ（いつでも変更できます）</div><div class="mascotChips">';
  MASCOT_SKINS.forEach(function (sk) {
    html += '<button type="button" class="mascotChip skinChip' + (curSkin.id === sk.id ? ' on' : '') + '" data-skin="' + sk.id + '"><span class="skinDot" style="background:' + sk.fur + '"></span>' + sk.name + '</button>';
  });
  html += '</div>';
  MASCOT_SLOTS.forEach(function (sl) {
    html += '<div class="mascotSlotLbl">' + sl[1] + '</div><div class="mascotChips">';
    html += '<button type="button" class="mascotChip' + (!m.wear[sl[0]] ? ' on' : '') + '" data-slot="' + sl[0] + '" data-item="">なし</button>';
    MASCOT_ITEMS.forEach(function (it) {
      if (it.slot !== sl[0]) return;
      if (m.unlocked.indexOf(it.id) >= 0) {
        html += '<button type="button" class="mascotChip' + (m.wear[sl[0]] === it.id ? ' on' : '') + '" data-slot="' + sl[0] + '" data-item="' + it.id + '">' + it.name + '</button>';
      } else {
        html += '<span class="mascotChip locked">🔒 ' + it.name + '<br><span style="font-size:10px">' + it.condText + '</span></span>';
      }
    });
    html += '</div>';
  });
  el.innerHTML = html;
  el.querySelectorAll('button.mascotChip[data-slot]').forEach(function (b) {
    b.addEventListener('click', function () {
      mascotWear(b.dataset.slot, b.dataset.item || null);
      renderMascotModal();
      renderSongList();
    });
  });
  el.querySelectorAll('button.mascotChip[data-skin]').forEach(function (b) {
    b.addEventListener('click', function () {
      mascotSetSkin(b.dataset.skin);
      renderMascotModal();
      renderSongList();
    });
  });
}
(function initDanMascot() {
  var db = $('danBtn');
  if (db) db.addEventListener('click', function () { renderDanModal(); $('danModal').classList.remove('hidden'); });
  var dc = $('danClose');
  if (dc) dc.addEventListener('click', function () { $('danModal').classList.add('hidden'); });
  var dm = $('danModal');
  if (dm) dm.addEventListener('click', function (e) { if (e.target === this) this.classList.add('hidden'); });
  var mc = $('mascotClose');
  if (mc) mc.addEventListener('click', function () { $('mascotModal').classList.add('hidden'); });
  var mm = $('mascotModal');
  if (mm) mm.addEventListener('click', function (e) { if (e.target === this) this.classList.add('hidden'); });
  if (window.PWAccount && PWAccount.onGateChange) PWAccount.onGateChange(function () { renderPlayerLine(); });
  renderPlayerLine();
  renderMascotStage();
  checkMascotUnlocks(false);
})();
/* ---------------- 新UIの配線と選曲プレビュー（旧 initCharaUi から移設） ---------------- */
(function initV118Ui() {
  var pt = $('practiceTgl');
  if (pt) pt.addEventListener('click', function () { practiceMode = !practiceMode; pt.classList.toggle('on', practiceMode); pt.textContent = '練習（サビから）' + (practiceMode ? ' ON' : ' OFF'); blip(); });
  var at = $('autoTgl');
  if (at) at.addEventListener('click', function () { autoMode = !autoMode; at.classList.toggle('on', autoMode); at.textContent = '🤖 オートプレイ（お手本）' + (autoMode ? ' ON' : ' OFF'); blip(); });
  var lt = $('lightTgl');
  if (lt) { renderLightTgl(); lt.addEventListener('click', function () { setLightMode(!lightMode); blip(); }); }
  var rb = $('randomBtn');
  if (rb) rb.addEventListener('click', function () { ensureAudio(); randomPick(); });
  var sb = $('stampBtn');
  if (sb) sb.addEventListener('click', function () { renderStampBook(); $('stampModal').classList.remove('hidden'); });
  var sc = $('stampClose');
  if (sc) sc.addEventListener('click', function () { $('stampModal').classList.add('hidden'); });
  var sm = $('stampModal');
  if (sm) sm.addEventListener('click', function (e) { if (e.target === this) this.classList.add('hidden'); });
  var rc = $('recordsBtn');
  if (rc) rc.addEventListener('click', function () { renderRecords(); $('recordsModal').classList.remove('hidden'); });
  var rcx = $('recordsClose');
  if (rcx) rcx.addEventListener('click', function () { $('recordsModal').classList.add('hidden'); });
  var rm = $('recordsModal');
  if (rm) rm.addEventListener('click', function (e) { if (e.target === this) this.classList.add('hidden'); });
  var pb = $('pauseBtn');
  if (pb) pb.addEventListener('click', function () { setPaused(true); });
  var rs = $('resumeBtn');
  if (rs) rs.addEventListener('click', function () { setPaused(false); });
  var rt = $('restartBtn');
  if (rt) rt.addEventListener('click', function () { restartSong(); });
  var tpt = $('tpRestartTopBtn');
  if (tpt) tpt.addEventListener('click', function () { restartTestFromTop(); });
  var tps = $('tpRestartStartBtn');
  if (tps) tps.addEventListener('click', function () { restartTestFromStartPoint(); });
  var pq = $('pauseQuitBtn');
  if (pq) pq.addEventListener('click', function () { openQuitConfirm(); }); /* v122: ポーズの「やめる」も確認を挟む */
  renderRatingBar();
  /* 選曲プレビュー：曲タイルのタップ（既存ハンドラで selSong 更新済み）を受けて開始。
     v119/v120 の選曲画面再構成でカードのクラスが .songCard → .songTile に変わった際、
     ここのセレクタが旧クラスのまま残り、プレビューが一切始まらない不具合があった
     （2026-11-23 本人報告で発覚）。タイルのクラス名を変える時はここも合わせること */
  $('songList').addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('.songTile') : null;
    if (!b) return;
    startPreview(songById(b.dataset.song));
  });
  document.querySelectorAll('#modeSeg button').forEach(function (b) {
    b.addEventListener('click', function () { stopPreview(); });
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stopPreview(); });
})();

/* ---------------- 選曲プレビュー（サビ再生） ----------------
   曲カードを選んだタップの流れの中で開始する（iOS の自動再生制限に配慮）。
   実音源：実音声をサビ開始へシークし、区間内をループ再生（音量60%）。
   シンセ：スケジューラをサビ開始ステップから回し、最長15秒で停止（master を60%に）。
   演奏開始・モード切替・モーダル表示・画面を離れた時点で必ず止める。 */
var preview = null;
function chorusSeg(song) {
  if (!song || !song.chorus || !song.chorus.length) return null;
  var bestSeg = null;
  song.chorus.forEach(function (sg) { if (!bestSeg || (sg[1] - sg[0]) > (bestSeg[1] - bestSeg[0])) bestSeg = sg; });
  return bestSeg;
}
function startPreview(song) {
  if (playing || !song || !AC) return;
  if (preview && preview.song === song && !preview.waiting) return;
  stopPreview();
  var seg = chorusSeg(song);
  if (!seg) return;
  if (song.real) {
    preview = { song: song, kind: 'real', seg: seg, waiting: true, timer: null };
    if (realState(song) !== 'ready') {
      ensureRealAudio(song);
      var waitTimer = setInterval(function () {
        if (!preview || preview.song !== song || playing || selSong !== song.id) { clearInterval(waitTimer); return; }
        if (realState(song) === 'ready') { clearInterval(waitTimer); preview.waiting = false; beginRealPreview(song, seg); }
        else if (realState(song) === 'error') stopPreview();
      }, 250);
      preview.timer = waitTimer;
      return;
    }
    preview.waiting = false;
    beginRealPreview(song, seg);
  } else {
    var data = buildSongData(song);
    var startStep = Math.floor(seg[0] / data.stepDur);
    var startPos = startStep * data.stepDur;
    var endPos = Math.min(seg[1], startPos + 15);
    preview = { song: song, kind: 'synth', seg: [startPos, endPos], data: data, nextStep: startStep, startCtx: AC.currentTime + 0.08 - startPos, schedTimer: null };
    if (master) master.gain.value = muted ? 0 : 0.54;
    preview.schedTimer = setInterval(previewSched, 25);
  }
}
function beginRealPreview(song, seg) {
  var r = realAudio[song.id];
  if (!r || !r.el) { preview = null; return; }
  /* 待機ゲート中の曲要素はプレビューでも鳴らさない（通常は演奏開始時点で
     プレビューが止まるため到達しないが、競合時の最後の砦として明示する） */
  if (songGateEl && r.el === songGateEl) { preview = null; return; }
  var el = r.el;
  el.volume = 0.6;
  try { el.currentTime = seg[0]; } catch (e) {}
  var p = null;
  try { p = el.play(); } catch (e) {}
  if (p && p.catch) p.catch(function () {});
  var loopTimer = setInterval(function () {
    if (!preview || preview.song !== song || preview.kind !== 'real') { clearInterval(loopTimer); return; }
    if (playing) { stopPreview(); return; }
    try { if (el.currentTime >= seg[1] - 0.08 || el.ended) el.currentTime = seg[0]; } catch (e) {}
  }, 200);
  if (preview) preview.timer = loopTimer;
}
function previewSched() {
  if (!preview || preview.kind !== 'synth' || !AC) return;
  var ahead = AC.currentTime + 0.15;
  while (true) {
    var pos = preview.nextStep * preview.data.stepDur;
    if (pos >= preview.seg[1]) { stopPreview(); return; }
    var st = preview.startCtx + pos;
    if (st > ahead) break;
    if (preview.nextStep < preview.data.totalSteps) scheduleStep(preview.song, preview.data, preview.nextStep, Math.max(st, AC.currentTime - 0.05));
    preview.nextStep++;
  }
}
function stopPreview() {
  if (!preview) return;
  var pv = preview; preview = null;
  if (pv.timer) clearInterval(pv.timer);
  if (pv.schedTimer) clearInterval(pv.schedTimer);
  if (pv.kind === 'real') {
    var r = realAudio[pv.song.id];
    if (r && r.el) { try { r.el.pause(); } catch (e) {} try { r.el.volume = 1; } catch (e) {} }
  }
  if (pv.kind === 'synth' && master) master.gain.value = muted ? 0 : 0.9;
}

/* 起動時：楽曲データの更新チェック（更新がある時だけポップアップ） */
initAudioDl();
/* 開始ボイスの音源だけ先読みしておく（デコードは AC ができた時に行う） */
ensureStartVoice();
/* コンボ節目ボイスのパックも先読みしておく */
ensureComboVoices();

/* テスト用フック */
window.__taiko = {
  SONGS: SONGS, DIFFS: DIFFS, buildSongData: buildSongData, buildChart: buildChart,
  judgeFor: judgeFor, scoreFor: scoreFor, gaugeDelta: gaugeDelta, makeResult: makeResult,
  mulberry32: mulberry32, melodyVoice: melodyVoice, FORMANTS: FORMANTS, VOWELS: VOWELS,
  diffLevel: diffLevel, diffLevelBase: diffLevelBase, starStr: starStr, getRank: getRank, genreList: genreList,
  inChorus: inChorus, onsetStr: onsetStr, chorusMix: function () { return chorusMix; },
  gridTime: gridTime, gridStepAt: gridStepAt, songSegs: songSegs, songTotalSteps: songTotalSteps,
  judgeGeom: function () { var lg = laneGeom(); return { r: judgeRadius(lg.h), noteR: noteRadius(lg.h), x: lg.judgeX, y: lg.y, laneH: lg.h }; },
  playui: { stats: playuiStats, state: playStateNow, fontReady: function () { return displayFontReady; } },
  state: function () { return { playing: playing, songTime: songTime, laneTime: laneTime, score: score, combo: combo, maxCombo: maxCombo, gauge: gauge, counts: counts, chartLen: chart.length, lastHit: lastHitType, practice: practiceMode, auto: autoMode, paused: paused, startPos: playStartPos, vocal: vocalHits, song: curSong ? curSong.id : selSong, diff: selDiff, genre: selGenre, real: curSong ? !!curSong.real : !!songById(selSong).real, chorus: (playing && curSong) ? inChorus(curSong, songTime) : false }; },
  bigDrum: function () { var bd = bigDrumGeom(); return { x: bd.x, y: bd.y, R: bd.R, top: bd.top }; },
  tapTypeAt: tapTypeAt,
  realInfo: function (songId) { var s = songById(songId || selSong); if (!s.real) return null; var r = realAudio[s.id]; return { state: r ? r.state : 'none', duration: r && r.el ? r.el.duration : null, currentTime: r && r.el ? r.el.currentTime : null, muted: r && r.el ? !!r.el.muted : null, paused: r && r.el ? !!r.el.paused : null, volume: r && r.el ? r.el.volume : null, started: realStarted }; },
  seekReal: function (sec) { var r = curSong && realAudio[curSong.id]; if (r && r.el) { try { r.el.currentTime = sec; } catch (e) {} } },
  selectSong: function (songId) { selSong = songById(songId).id; var sg = songById(selSong); if (sg.real) ensureRealAudio(sg); renderSongList(); },
  SE_SETS: SE_SETS,
  seSet: function () { return seSet; },
  setSeSet: setSeSet,
  previewSeSet: previewSeSet,
  playHit: playHit,
  edSe: function () { return { vol: edSeVol, busGain: edSeIn ? edSeIn.gain.value : null, hasComp: !!edSeComp, ctx: edSeContext() }; },
  setEdSeVol: function (v) { return setEdSeVol(v, true); },
  startSolo: function (songId, diff) { mode = 'solo'; selSong = songId; selDiff = diff; startSong(); },
  hit: hit,
  finishNow: function () { if (playing) { songTime = curData.duration + 1; finishSong(); } },
  v118: {
    isUraUnlocked: isUraUnlocked, dailySongId: dailySongId, dateStr: dateStr,
    rating: ratingInfo, ratingTitle: ratingTitle, chartValue: chartValue,
    stamps: loadStamps, stampProgress: stampProgress, MISS_THRESH: MISS_THRESH,
    favs: loadFavs, toggleFav: toggleFav, stats: loadStats,
    hasCleared: hasCleared, hasFc: hasFc, hasPerfect: hasPerfect, markClearFc: markClearFc, fastLate: fastLateStats, judgeDts: function () { return judgeDts; },
    setPractice: function (v) { practiceMode = !!v; }, practice: function () { return practiceMode; },
    setAuto: function (v) { autoMode = !!v; }, auto: function () { return autoMode; },
    setPaused: setPaused, paused: function () { return paused; }, restart: restartSong,
    setFilter: function (f) { selFilter = f; renderSongList(); }, filter: function () { return selFilter; }
  },
  previewState: function () { return preview ? { active: true, song: preview.song.id, kind: preview.kind, seg: preview.seg, waiting: !!preview.waiting } : { active: false }; },
  startVoice: function () { return { state: startVoiceState, bufReady: !!startVoiceBuf, plays: startVoicePlays }; },
  comboVoice: function () { return { state: comboVoiceState, readyKeys: Object.keys(comboVoiceBuf), plays: comboVoicePlays }; },
  songGate: function () { return { active: !!songGateEl, gen: songGateGen, watching: !!songGateTimer }; },
  stage: { size: function () { return { CW: CW, CH: CH, pinned: stagePinned }; }, fit: fitCanvas, lock: lockStageSize, unlock: unlockStageSize, stopToMenu: function () { stopSong(true); },
    repair: ensureCanvasSize, recheckStart: recheckStartSize,
    probe: function () { return { fails: canvasProbeFails, confirm: probeConfirmFails, misses: probeReinitMisses, healthy: probeHealthyStreak, repairs: canvasRepairCount, dprCap: dprCap, spriteKill: spriteKill, sceneErrStreak: sceneErrStreak }; },
    canvasInfo: function () { return { cvW: cv.width, cvH: cv.height, DPR: DPR }; } },
  diag: { text: diagText, log: diagLog, entries: function () { return diagBuf.slice(); }, clear: function () { diagBuf = []; diagDirty = true; diagFlush(); },
    state: function () { return { standalone: isStandalone, dprCap: dprCap, dprEff: dprCapEff(), light: lightMode, rdpr: window.devicePixelRatio || 1, lastRdpr: diagLastRdpr, ac: AC ? AC.state : 'none', box: { bw: diagBox.bw, bh: diagBox.bh, sw: diagBox.sw, sh: diagBox.sh } }; },
    /* v156: 診断 v3 の状態（FPS リング／曲時計の異常カウンタ／自動軽量化／生存フラグ／同期ホールド／Canvas 棚卸し） */
    v3: function () { return { fpsRing: fpsRing.slice(), fpsSong: fpsSongSecs.slice(), ct: { prev: ctPrev, zero: ctZero, jump: ctJump }, autoQ: autoQLevel, fx: fxScale(), alive: (function () { try { return sessionStorage.getItem(SONG_ALIVE_KEY); } catch (e) { return null; } })(), syncHold: syncHoldOn, acFails: acResumeFails }; },
    canvasInv: function () { var main = cv.width * cv.height; return { domCount: document.querySelectorAll('canvas').length, mainPx: main, mainW: cv.width, mainH: cv.height, edW: ($('edCanvas') || {}).width || 0, edH: ($('edCanvas') || {}).height || 0, offPx: Math.round(diagOffscreenPx()), partsChars: diagPartsChars(), blobUrls: diagBlobUrls() }; },
    setAutoQ: function (lv) { autoQLevel = lv ? 1 : 0; try { localStorage.setItem('taiko_autoq_v1', String(autoQLevel)); } catch (e) {} },
    setLight: function (on) { setLightMode(!!on, 'test'); },
    audioEl: function (songId) { var r = realAudio[songId || (curSong ? curSong.id : selSong)]; return r ? r.el : null; },
    acSuspend: function () { if (AC && AC.suspend) { AC.suspend(); return true; } return false; },
    acResume: function () { if (AC && AC.resume) { AC.resume(); return true; } return false; } },
  audioMem: function () { return { entries: Object.keys(realAudio), states: Object.keys(realAudio).map(function (id) { return id + ':' + realAudio[id].state; }), partsSongs: window.PW_AUDIO_PARTS ? Object.keys(window.PW_AUDIO_PARTS) : [] }; },
  startPreview: startPreview,
  stopPreview: stopPreview,
  chorusSeg: chorusSeg,
  getJudgeOffset: function () { return judgeOffsetMs; },
  setJudgeOffset: setJudgeOffset,
  lastJudgeDt: function () { return lastJudgeDt; },
  calib: {
    open: openCalib, start: startCalib, tap: calibTap, tick: calibTick, compute: calibCompute,
    apply: applyCalib, close: closeCalib, now: calibNow,
    state: function () { return calib ? { active: true, finished: calib.finished, taps: Object.keys(calib.byBeat).length, result: calib.result } : { active: false }; }
  },
  audioDl: { rev: function () { return AUDIO_REV; }, storedRev: audioDlRev, totalParts: audioDlTotalParts, sizeText: audioDlSizeText, songs: function () { return audioDlSongs().map(function (s) { return s.id; }); }, present: function (id) { var s = songById(id); return s ? songPartsPresent(s) : false; } },
  /* v120: 譜面エディタ／公式譜面置き換え（テスト用） */
  editor: {
    isUser: isEditorUser, open: openEditor, close: closeEditor,
    state: function () { return ed ? { song: ed.songId, diff: ed.diff, notes: ed.notes.map(function (p) { return [p[0], p[1]]; }), tool: ed.tool, snap: ed.snap, cellW: ed.cellW, dirty: ed.dirty, undoLen: ed.undo.length, redoLen: ed.redo.length, sel: ed.sel } : null; },
    setTool: function (t) { if (ed) ed.tool = t; },
    place: function (step, type) { if (!ed) return; edPushUndo(); ed.notes.push([step, type || ed.tool]); edSortNotes(); edRender(); },
    eraseAt: function (step) { if (!ed) return false; var i = edNoteIdxNear(step); if (i < 0) return false; edPushUndo(); ed.notes.splice(i, 1); edRender(); return true; },
    moveNote: function (from, to) { if (!ed) return false; var i = edNoteIdxNear(from); if (i < 0) return false; edPushUndo(); ed.notes[i][0] = to; edSortNotes(); edRender(); return true; },
    save: edSave, upload: edUpload, doUpload: edDoUpload, uploadDone: function () { return !!ed && !!edUploadDoneKey && edUploadDoneKey === edNotesSig(); }, undo: edUndo, redo: edRedo,
    testPlay: edTestPlay, playStart: edPlayStart, playStop: edStopPlayback,
    jumpTop: edJumpToTop,
    testData: function () { return edTestData ? { startPos: edTestData.startPos, notes: edTestData.notes.map(function (p) { return [+p[0], p[1]]; }) } : null; },
    setZoom: edSetZoom, isSlideZone: edIsSlideZone,
    playState: function () { return { playing: edPlay.playing, time: edPlay.time, follow: edPlay.follow, seDon: edSeCount.don, seKatsu: edSeCount.katsu, startSL: edPlay.startSL }; },
    session: function () { return edSession ? { song: edSession.songId, diff: edSession.diff, notes: edSession.notes.length, scrollLeft: edSession.scrollLeft, dirty: edSession.dirty } : null; },
    scrollInfo: function () { var w = $('edStageWrap'), t = $('edScrollThumb'), pe = $('edScrollPos'); return { scrollLeft: w ? w.scrollLeft : 0, max: w ? Math.max(0, w.scrollWidth - w.clientWidth) : 0, thumbLeft: t ? t.style.left : '', thumbWidth: t ? t.style.width : '', posText: pe ? pe.textContent : '' }; },
    back: returnToEditor,
    requestClose: requestCloseEditor
  },
  official: {
    map: function () { return officialMap; },
    entry: officialEntry,
    refresh: refreshOfficialCharts,
    resolve: function (songId, diff) { return resolvePlayChart(songById(songId), diff).map(function (n) { return [n.step, n.type]; }); },
    times: function (songId, arr) { return notesFromSteps(songById(songId), arr).map(function (n) { return [n.step, n.t]; }); },
    setSrc: function (songId, diff, src) { setChartSrc(songId, diff, src); renderSongList(); },
    srcFor: chartSrcFor,
    custom: function (songId, diff) { var e = customEntry(songId, diff); return e ? e.notes : null; }
  },
  /* v122: 称号（段位）／マスコット着せ替え／カスタム譜面の記録抑制（テスト用） */
  dan: { ladder: DAN_LADDER, info: danInfo, counts: danCounts, condText: danCondText },
  mascot: {
    items: MASCOT_ITEMS.map(function (it) { return { slot: it.slot, id: it.id, name: it.name, condText: it.condText }; }),
    skins: MASCOT_SKINS, skin: mascotSkin, setSkin: mascotSetSkin,
    state: loadMascot, svg: mascotSVG, check: checkMascotUnlocks, wear: mascotWear, ctx: mascotCondCtx,
    animAt: function (tSong, nowMs) { updateMascotAnim(nowMs == null ? performance.now() : nowMs, tSong); return mascotLastTf; },
    animState: function () { return { tf: mascotLastTf, hopT: mascotHopT, sadT: mascotSadT, joyT: mascotJoyT }; }
  },
  setSongTime: function (t) { songTime = t; },
  sweepMiss: sweepMiss,
  customPlay: function () { return customPlayActive; },
  testPlay: function () { return testPlayActive; },
  tpRestart: { top: restartTestFromTop, startPoint: restartTestFromStartPoint },
  chartSteps: function () { return chart.map(function (n) { return [n.step, n.type]; }); },
  quitConfirm: { isOpen: function () { return quitConfirmOpen; }, open: openQuitConfirm, close: closeQuitConfirm }
};
})();
