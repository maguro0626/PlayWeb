/* スターリズム 本体 — starrhythm.html から切り出し(push上限対策)。
   先に starrhythm_data.js を読み込むこと。 */
/*__SR_MAIN__*/
(function () {
'use strict';
/* ================================================================
   スターリズム — 4レーン落下式リズムゲーム（実音源22曲）
   譜面は曲データから決定的に生成する（同じ曲・同じ難易度＝同じ譜面）。
   v155: シンセ生成曲5曲とシンセ再生経路を全廃し、全曲が実音源になった。
   ================================================================ */
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/* midiHz はシンセ再生専用だったため v155 で除去（参照ゼロを確認済み） */
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, k) { return a + (b - a) * k; }

var LANE_COLORS = ['#ff5d8f', '#3fd6ff', '#ffd94d', '#9d6bff'];
var LANE_KEYS = ['d', 'f', 'j', 'k'];
var FLICK_COL = '#ff4d6d'; /* フリック専用色（ローズレッド。プロセカのピンク／ガルパの赤系フリックの作法に倣った専用色で、レーン色＝桃/水色/黄/紫とは別系統。フリックは専用色の本体＋大きなシェブロン（山形の矢印）で描く） */
var LONG_STRIPE_PX = 34; /* ロングノーツ本体に流れる縞の周期(px) */
var JUDGE_LINE_H = 7; /* 判定ライン（バー上端）の描画太さ(px)。「どこで叩くか」が
   一目で分かるよう太くし、白い芯と暗い下地でコントラストを確保する */
var JUDGE_BAR_H = 24; /* 判定バーの高さ(px)：レーン幅いっぱいの薄い1本の帯（ボタン風パッドではない） */
var JUDGE_FONT_PX = 16; /* 判定ポップのフォントサイズ（小さく目立たなく） */
var JUDGE_POP_MS = 380; /* 判定ポップの表示時間(ms) */

/* 曲データ SONGS は starrhythm_data.js へ切り出し済み(push上限対策) */
var SONGS = window.__PW_SR_SONGS__;
function songById(id) { for (var i = 0; i < SONGS.length; i++) if (SONGS[i].id === id) return SONGS[i]; return SONGS[0]; }

/* 曲のステップ数・曲長などの基礎データを返す。
   v155: シンセ曲の全廃に伴い、フレーズ展開（seq/phrases/scale）の経路は除去。
   全曲が実音源のため、ここは実音源の計算だけになった */
function buildSongData(song) {
  /* 実音源：1拍=4ステップ（16分グリッド）。全拍数ぶんだけ生成し、最後の拍より先には置かない。
     区間グリッド曲（segs あり）は最終区間のグリッドで総ステップ数を数える */
  var aStepDur = 60 / song.bpm / 4;
  var aTotal = (song.segs && song.segs.length) ? songTotalSteps(song)
    : Math.max(4, Math.floor((song.duration - song.offset) / (60 / song.bpm))) * 4;
  return { stepDur: aStepDur, totalSteps: aTotal, duration: song.duration, melEvents: {}, melSteps: {}, bassByBar: [], bars: aTotal / 16, audio: true, offset: song.offset };
}

/* ---------------- 難易度と譜面生成（決定的） ---------------- */
var DIFFS = {
  easy:   { label: 'EASY',   grid: 4, pAccent: 0.90, pOff: 0.50, minGap: 4, pLong: 0.14, pFlick: 0,    pChord: 0,    judge: { p: 0.055, g: 0.105, good: 0.165 }, approach: 1.9 },
  normal: { label: 'NORMAL', grid: 2, pAccent: 0.85, pOff: 0.22, minGap: 2, pLong: 0.20, pFlick: 0.10, pChord: 0.28, judge: { p: 0.045, g: 0.090, good: 0.145 }, approach: 1.6 },
  hard:   { label: 'HARD',   grid: 1, pAccent: 0.92, pOff: 0.36, minGap: 1, pLong: 0.30, pFlick: 0.22, pChord: 0.50, judge: { p: 0.038, g: 0.078, good: 0.125 }, approach: 1.35 }
};
/* フリックの方向指定は廃止済み：フリックノーツの dir は常に null で、
   どの方向へのスワイプ／矢印キーでも成功する（flickAttempt が方向を見ない） */
/* ---------------- サビ区間とオンセット ----------------
   解析データ（music_map）の chorus（秒）/ steps（16分ステップごとの
   オンセット強度 0-9）を曲定義に埋め込み済み。
   v155: シンセ曲のフレーズ構成からサビ区間を導出する経路は除去した。 */
var CHORUS_MUL = { easy: 1.12, normal: 1.22, hard: 1.50 }; /* サビの密度倍率（最低難易度は上げ幅を小さく） */
function chorusRangesSec(song, data) {
  return song.chorus || [];
}
function inChorusRanges(ranges, tSec) {
  for (var i = 0; i < ranges.length; i++) if (tSec >= ranges[i][0] && tSec < ranges[i][1]) return true;
  return false;
}
function onsetAt(song, step) {
  if (!song.steps || step < 0 || step >= song.steps.length) return 0;
  return song.steps.charCodeAt(step) - 48;
}
/* 追加オンセット（xon）：粗い解析（steps）では強度0でも精密解析で実オンセットが
   見つかったステップ。hard でのみ強度3として扱い、密度を実在する音で上げる */
function xonAt(song, step) {
  if (!song.xon || step < 0 || step >= song.xon.length) return 0;
  return song.xon.charCodeAt(step) === 49 ? 3 : 0;
}
/* ステップごとの時刻微調整（delta）：グリッド時刻から実オンセットへのズレ（秒）。
   base64 字母で 2.5ms 刻み・±80ms を符号化（解析側で生成）。全難易度共通で、
   ノーツの構成には使わず時刻だけをずらす */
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
   区間が無い曲は従来通りの単一グリッドで、以下の変換は従来の計算式と
   浮動小数点まで完全一致する。
   gridTime: ステップ（小数可）→ 時刻（秒）／ gridStepAt: その逆変換 ／
   songTotalSteps: 曲長から決まる最終ステップ番号（区間曲専用）。 */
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
/* ボーカル強度（vst）：歌もの曲のみ持つ、ボーカル帯域のオンセット強度 0〜9。
   ※v116 の教訓：歌声合成の同名関数と衝突すると宣言の後勝ちでこちらが
     上書きされ譜面生成が NaN 例外で死ぬため、この名前は単独で保つこと
     （歌声合成 vocalAt 自体は v155 で除去済み） */
function vocalStrAt(song, step) {
  if (!song.vst || step < 0 || step >= song.vst.length) return 0;
  var n = song.vst.charCodeAt(step) - 48;
  return (n >= 0 && n <= 9) ? n : 0;
}
/* オンセット強度→配置確率（[強7-9, 強5-6, 中3-4, 弱1-2]。強度0には原則置かない。
   弱い音は高難易度の埋め草程度に留める） */
var ONSET_P = {
  easy:   [0.95, 0.75, 0.35, 0],
  normal: [0.97, 0.85, 0.55, 0.12],
  hard:   [1.00, 0.98, 0.90, 0.45]
};
function onsetProb(diffKey, s) {
  if (s <= 0) return 0;
  var t = ONSET_P[diffKey];
  return s >= 7 ? t[0] : (s >= 5 ? t[1] : (s >= 3 ? t[2] : t[3]));
}
/* 同時押しは最大2ノーツまで（左右の親指で同時に押せる数）に制限する。
   生成側は元々 最大2 を想定しているが、将来の生成変更や複合パターンで
   3つ以上が同じステップに重なった場合の最終ガードとして、ステップごとに
   ロング＞フリック＞タップの優先で2つに絞る（決定的・並びはレーン順に戻す） */
function capSimultaneous(notes) {
  var out = [], i = 0;
  var pri = { long: 0, flick: 1, tap: 2 };
  while (i < notes.length) {
    var j = i;
    while (j + 1 < notes.length && notes[j + 1].step === notes[i].step) j++;
    var grp = notes.slice(i, j + 1);
    if (grp.length > 2) {
      grp.sort(function (a, b) { return pri[a.type] - pri[b.type]; });
      grp = grp.slice(0, 2);
      grp.sort(function (a, b) { return a.lane - b.lane; });
    }
    for (var k = 0; k < grp.length; k++) out.push(grp[k]);
    i = j + 1;
  }
  return out;
}
/* ロングノーツの占有ルール（本人の確定仕様。同時押し上限2の数え方の徹底）：
   1) 同じレーンで、ロングの持続区間（頭より後・ケツより前）の途中に他のノーツが
      挟まってはならない（保持中の指と正面衝突するため）。他レーンの途中ノーツは
      可（複合パターンは維持する）。ロング同士が同一レーンで重なる場合も後発を落とす。
   2) ロングは開始ステップから終了ステップまで（途中も末尾も）ずっと1枠を占有
      し続ける。各ステップで「そのステップでアクティブなロング数（途中＋その
      ステップで終わるもの）＋そのステップに始まるノーツ数」が上限2を超えない
      よう、開始側を優先度（ロング＞フリック＞タップ）で間引く。保持中のロングが
      ある間は新規は1つまで（ロング＋同時2つ＝指3本、は禁止）。 */
function enforceLongRules(notes) {
  var longs = [];
  notes.forEach(function (n) { if (n.type === 'long') longs.push(n); });
  if (!longs.length) return notes;
  /* ステップ判定（頭・尻のステップも含む）：同一レーンでロングの区間ステップ
     [開始, 終了] に頭が入る他ノーツは落とす。旧版は厳密な内側（頭<step<尻）だけを
     見ていたため、尻ステップと同レーン・同時刻のノーツ（実音源 hard で64件発生：
     hard は lastStep をロング終端まで進めないため終端ステップに同レーンの
     タップ/フリック/次ロングが生成されていた）を取りこぼしていた */
  var kept = notes.filter(function (n) {
    for (var i = 0; i < longs.length; i++) {
      var L = longs[i];
      if (L === n || L.lane !== n.lane) continue;
      if (L.step <= n.step && n.step <= L.step + L.lenSteps) return false;
    }
    return true;
  });
  /* 時刻ベース最終ガード：delta 吸着（±80ms）でステップ上は区間外でも実時刻が
     ロング区間 [頭時刻, 尻時刻] に入るケースを、実時刻で構造的に除去する。
     時刻順に走査し、先に確定したロングと同レーンで頭時刻が区間内（両端含む）に
     入るノーツ（タップ/フリック/別ロングの頭）は落とす */
  kept.sort(function (a, b) { return (a.t - b.t) || (a.step - b.step) || (a.lane - b.lane); });
  var liveLongs = { 0: [], 1: [], 2: [], 3: [] };
  kept = kept.filter(function (n) {
    var arr = liveLongs[n.lane];
    for (var i = 0; i < arr.length; i++) {
      var L = arr[i];
      if (n.t >= L.t - 1e-6 && n.t <= L.t + L.lenSec + 1e-6) return false;
    }
    if (n.type === 'long') arr.push(n);
    return true;
  });
  /* ロングが占有するステップ：開始より後〜終了ステップまで（途中＋末尾）。
     開始ステップ自身は「始まるノーツ」として数えるのでここには含めない */
  var blockAt = {};
  kept.forEach(function (n) {
    if (n.type !== 'long') return;
    for (var s = n.step + 1; s <= n.step + n.lenSteps; s++) blockAt[s] = (blockAt[s] || 0) + 1;
  });
  var pri = { long: 0, flick: 1, tap: 2 };
  var sorted = kept.slice().sort(function (a, b) { return (a.step - b.step) || (a.lane - b.lane); });
  var out = [], i = 0;
  while (i < sorted.length) {
    var j = i;
    while (j + 1 < sorted.length && sorted[j + 1].step === sorted[i].step) j++;
    var grp = sorted.slice(i, j + 1);
    var allow = 2 - (blockAt[sorted[i].step] || 0);
    if (allow < 0) allow = 0;
    if (grp.length > allow) {
      grp.sort(function (a, b) { return (pri[a.type] - pri[b.type]) || (a.lane - b.lane); });
      grp = grp.slice(0, allow);
      grp.sort(function (a, b) { return a.lane - b.lane; });
    }
    for (var k = 0; k < grp.length; k++) out.push(grp[k]);
    i = j + 1;
  }
  return out;
}
function buildChart(song, diffKey) {
  /* v155: シンセ曲の全廃により、譜面生成は実音源経路（buildAudioChart）だけになった。
     旧シンセ経路（メロディ主軸の生成）は除去済み */
  return buildAudioChart(song, diffKey);
}
/* 実音源曲の譜面生成（決定的）：解析データのオンセット強度に駆動されて配置する。
   強いオンセットに優先して置き、弱いステップは高難易度の埋め草程度、強度0には置かない。
   ロングは強いオンセットで始まり、次の強いオンセットか小節境界で終わる。
   サビ区間は密度が上がり、同時押し/フリック/ロングの比率も少し上がる */
function buildAudioChart(song, diffKey) {
  var P = DIFFS[diffKey];
  var hard = diffKey === 'hard';
  var data = buildSongData(song);
  var rng = mulberry32(hashStr('sr:' + song.id + ':' + diffKey));
  var chRanges = song.chorus || [];
  var notes = [];
  var lastStep = -9999, prevLane = 1, sameLaneRun = 0;
  var longBody = null; /* hard の複合パターン用：保持中ロングの {start, end, lane} */
  var lastBodyTap = -9999;
  function pickLaneAudio(accent) {
    var lane;
    if (accent && rng() < 0.38) {
      lane = Math.floor(rng() * 4);
    } else {
      var mv = rng() < 0.32 ? 2 : 1;
      lane = prevLane + (rng() < 0.5 ? -mv : mv);
      if (lane < 0 || lane > 3) lane = prevLane - (lane - prevLane);
    }
    lane = clamp(lane, 0, 3);
    if (lane === prevLane) { sameLaneRun++; if (sameLaneRun >= 2 && rng() < 0.75) { lane = clamp(lane + (lane >= 2 ? -1 : 1), 0, 3); sameLaneRun = 0; } }
    else sameLaneRun = 0;
    prevLane = lane;
    return lane;
  }
  function mkNote(step, lane, type, lenSteps, dir) {
    /* 時刻はグリッド＋ステップごとの微調整（delta）で実オンセットへスナップ。
       ロングは尾のデルタも長さに吸収し、ケツの時刻も実オンセットに合うようにする */
    var dHead = stepDelta(song, step);
    var dTail = lenSteps > 0 ? stepDelta(song, step + lenSteps) : dHead;
    if (song.segs) {
      /* 区間グリッド：頭と尻をそれぞれの区間のグリッドで時刻化する */
      var gHead = gridTime(song, step);
      var gTail = lenSteps > 0 ? gridTime(song, step + lenSteps) : gHead;
      return { step: step, t: gHead + dHead, lane: lane, type: type, lenSteps: lenSteps, lenSec: (gTail - gHead) + (dTail - dHead), dir: dir, state: 'wait', res: null, headRes: null, unheld: 0, group: -1 };
    }
    return { step: step, t: song.offset + step * data.stepDur + dHead, lane: lane, type: type, lenSteps: lenSteps, lenSec: lenSteps * data.stepDur + (dTail - dHead), dir: dir, state: 'wait', res: null, headRes: null, unheld: 0, group: -1 };
  }
  for (var step = 4; step < data.totalSteps - 4; step++) {
    if (step % P.grid !== 0) continue;
    /* hard の複合パターン：ロング保持中の本体ステップでは、強いオンセット（6+）にだけ
       別レーンのタップを重ねる。保持しながら叩く譜面で密度と音楽性が両立する */
    if (hard && longBody) {
      if (step >= longBody.end) longBody = null;
      else {
        if (step >= longBody.start + 4 && step <= longBody.end - 2 && step - lastBodyTap >= 2
            && onsetAt(song, step) >= 5 && rng() < 0.70) {
          var bl = pickLaneAudio(false);
          if (bl === longBody.lane) bl = (bl + 1 + Math.floor(rng() * 3)) % 4;
          notes.push(mkNote(step, bl, 'tap', 0, null));
          lastBodyTap = step;
        }
        continue;
      }
    }
    if (step - lastStep < P.minGap) continue;
    var rawStr = onsetAt(song, step);
    var str = rawStr;
    /* hard：粗解析で強度0でも精密解析で実オンセットがあるステップ（xon）を強度3として拾う */
    if (str <= 0 && hard) str = xonAt(song, step);
    var ch = inChorusRanges(chRanges, song.segs ? gridTime(song, step) : song.offset + step * data.stepDur);
    var p = onsetProb(diffKey, str);
    if (step % 16 === 0 && str >= 5) p = Math.max(p, 0.9); /* 小節頭の強い音は逃さない */
    if (ch) p *= CHORUS_MUL[diffKey]; /* サビは少し難しく */
    /* 歌もの（vst あり）・hard：ボーカルの立ち上がりを優先し、伴奏だけの
       オンセットは間引いて「歌とズレた譜面」を減らす */
    if (hard && song.vst) {
      var vs = vocalStrAt(song, step);
      if (vs >= 5) p = Math.min(1, p * 1.3);
      else if (rawStr >= 1 && vs <= 0) p *= (ch ? 0.85 : 0.72); /* 伴奏のみは少しだけ間引く（密度を落としすぎない） */
    }
    if (p > 1) p = 1;
    if (rng() >= p) continue;
    var accent = step % 4 === 0;
    var lane = pickLaneAudio(accent);
    var type = 'tap', lenSteps = 0, dir = null;
    /* ロングの開始：hard はフレーズの頭（ひときわ強い音 8+／小節頭／休符明け）ほど
       始まりやすくし、音楽のまとまりの切れ目から伸ばす。それ以外は従来どおり */
    var longOk = accent && str >= 6;
    var longMul = 1;
    if (hard) longMul = (str >= 8 || step % 16 === 0 || step - lastStep >= 6) ? 1.5 : 1.0;
    if (longOk && rng() < P.pLong * longMul * (ch ? 1.3 : 1)) {
      type = 'long';
      /* 終端は「次の強いオンセット」か「小節境界」の早い方に合わせる */
      lenSteps = 0;
      for (var j = step + 4; j <= step + 16; j += 2) {
        if (onsetAt(song, j) >= 6 || j % 16 === 0) { lenSteps = j - step; break; }
      }
      if (!lenSteps) lenSteps = 8;
      if (step + lenSteps > data.totalSteps - 2) lenSteps = data.totalSteps - 2 - step;
      if (lenSteps < 4) { type = 'tap'; lenSteps = 0; }
    } else if (P.pFlick > 0 && step % 4 === 0 && rng() < (hard ? (str >= 7 ? 0.55 : (str >= 5 ? 0.30 : (str >= 3 ? 0.10 : 0.02))) : P.pFlick) * (ch ? 1.4 : 1)) {
      /* フリック：hard は強度に比例して目立つ音ほど置きやすくし、アクセントと一致させる */
      type = 'flick';
      rng(); /* 方向指定は廃止（どの方向に弾いても成功）。乱数消費だけ残し、他のノーツの配置を従来譜面から変えない */
      dir = null;
    }
    notes.push(mkNote(step, lane, type, lenSteps, dir));
    if (hard && type === 'long') longBody = { start: step, end: step + lenSteps, lane: lane };
    /* 同時押し（ロングの頭には付けない。サビでは拍ステップにも付けて密度を上げる。
       easy は通常同時押しなしだが、サビの小節頭だけ稀に付けて「サビは少し特別」にする。
       hard は強いオンセット（5+）のステップに限定し、その代わり確率を上げる） */
    var chordStep = (step % 16 === 0) || (hard && step % 8 === 0) || (ch && step % 4 === 0);
    var chordP = ch ? (diffKey === 'easy' ? 0.18 : Math.min(1, P.pChord * 1.5)) : P.pChord;
    var chordOk = chordStep;
    if (hard) { chordOk = (step % 16 === 0) || (str >= 3 && (chordStep || str >= 8)); chordP = ch ? 0.9 : 0.6; }
    if (type !== 'long' && chordP > 0 && chordOk && rng() < chordP) {
      var lane2 = (lane + 1 + Math.floor(rng() * 3)) % 4;
      notes.push(mkNote(step, lane2, 'tap', 0, null));
    }
    lastStep = (type === 'long' && !hard) ? step + lenSteps : step;
  }
  notes.sort(function (a, b) { return (a.step - b.step) || (a.lane - b.lane); });
  notes = capSimultaneous(notes); /* 同時押しは最大2つまで */
  var beforeRules = notes;
  notes = enforceLongRules(notes); /* ロングの同一レーン区間と全区間（途中・末尾含む）の占有を上限内に */
  /* 占有ルールで間引いた分は、近くの空きステップ（強いオンセット優先）に単発タップで
     補い、密度（特にロングが集まるサビ）を落とさない。補う先でも占有ルール
     （アクティブなロング＋開始 ≤ 2）と同一レーン区間ルールを守る。乱数は使わず決定的に選ぶ */
  (function () {
    if (beforeRules.length === notes.length) return;
    var removed = beforeRules.filter(function (n) { return notes.indexOf(n) < 0; });
    if (!removed.length) return;
    var startsAt = {}, activeAt = {}, occupied = {}, longsByLane = { 0: [], 1: [], 2: [], 3: [] };
    notes.forEach(function (n) {
      startsAt[n.step] = (startsAt[n.step] || 0) + 1;
      occupied[n.step + ':' + n.lane] = true;
      if (n.type === 'long') {
        longsByLane[n.lane].push(n);
        for (var s2 = n.step + 1; s2 <= n.step + n.lenSteps; s2++) activeAt[s2] = (activeAt[s2] || 0) + 1;
      }
    });
    removed.sort(function (a, b) { return a.step - b.step; });
    removed.forEach(function (rm) {
      var best = null;
      for (var d = 0; d <= 10 && !best; d++) {
        var cand = [];
        [rm.step - d, rm.step + d].forEach(function (s) {
          if (s < 4 || s >= data.totalSteps - 4) return;
          var on = onsetAt(song, s);
          if (on < 3) return;
          if ((startsAt[s] || 0) + (activeAt[s] || 0) >= 2) return;
          for (var lane = 0; lane < 4; lane++) {
            if (occupied[s + ':' + lane]) continue;
            var inside = false;
            /* リフィル先ガード：ステップ内側に加え、delta 適用後の実時刻が同レーンの
               ロング区間 [頭時刻, 尻時刻]（両端含む）に入る候補も弾く（尻ステップへの
               再混入と、delta で時刻だけ区間内に入るケースの両方を防ぐ） */
            var ct = (song.segs ? gridTime(song, s) : song.offset + s * data.stepDur) + stepDelta(song, s);
            for (var q = 0; q < longsByLane[lane].length; q++) { var L = longsByLane[lane][q]; if ((s > L.step && s < L.step + L.lenSteps) || (ct >= L.t - 1e-6 && ct <= L.t + L.lenSec + 1e-6)) { inside = true; break; } }
            if (inside) continue;
            cand.push({ s: s, lane: lane, on: on });
          }
        });
        if (cand.length) { cand.sort(function (a, b) { return (b.on - a.on) || (a.s - b.s) || (a.lane - b.lane); }); best = cand[0]; }
      }
      if (best) {
        var nn = mkNote(best.s, best.lane, 'tap', 0, null);
        notes.push(nn);
        startsAt[best.s] = (startsAt[best.s] || 0) + 1;
        occupied[best.s + ':' + best.lane] = true;
      }
    });
    notes.sort(function (a, b) { return (a.step - b.step) || (a.lane - b.lane); });
  })();
  /* リフィル後にも時刻ベース最終ガードをもう一度通し、構造的に重なり0を保証する */
  notes = enforceLongRules(notes);
  var g = 0;
  for (var i = 0; i < notes.length;) {
    var j = i;
    while (j + 1 < notes.length && notes[j + 1].step === notes[i].step) j++;
    if (j > i) { for (var k = i; k <= j; k++) notes[k].group = g; g++; }
    i = j + 1;
  }
  var counts = { tap: 0, long: 0, flick: 0 };
  var totalWeight = 0;
  notes.forEach(function (n) { counts[n.type]++; n.weight = 1; totalWeight += n.weight; });
  return { notes: notes, counts: counts, totalWeight: Math.max(1, totalWeight), data: data };
}
/* 判定：dt秒ずれ → 'PERFECT'|'GREAT'|'GOOD'|null */
function judgeFor(dt, diffKey) {
  var J = DIFFS[diffKey].judge;
  var a = Math.abs(dt);
  if (a <= J.p) return 'PERFECT';
  if (a <= J.g) return 'GREAT';
  if (a <= J.good) return 'GOOD';
  return null;
}
var JUDGE_FACTOR = { PERFECT: 1, GREAT: 0.7, GOOD: 0.4, MISS: 0 };
var CLEAR_LINE = 70, FEVER_ON = 80, FEVER_OFF = 55;
function gaugeDelta(res, totalNotes) {
  var n = Math.max(1, totalNotes);
  if (res === 'PERFECT') return 150 / n;
  if (res === 'GREAT') return 105 / n;
  if (res === 'GOOD') return 45 / n;
  return -6;
}
function makeResult(counts, gauge, acc) {
  var clear = gauge >= CLEAR_LINE;
  var rank = acc >= 0.97 ? 'SS' : (acc >= 0.93 ? 'S' : (acc >= 0.87 ? 'A' : (acc >= 0.78 ? 'B' : (acc >= 0.65 ? 'C' : 'D'))));
  if (!clear && (rank === 'SS' || rank === 'S' || rank === 'A')) rank = 'B';
  var fc = counts.miss === 0 && (counts.perfect + counts.great + counts.good) > 0;
  var ap = fc && counts.great === 0 && counts.good === 0;
  return { acc: acc, clear: clear, rank: rank, fullCombo: fc, allPerfect: ap };
}

/* ---------------- セーブ（ベスト記録） ----------------
   account.js のクラウドマージが読み込み後に localStorage へ書き戻すため、
   読み込み時に1回だけ読む方式では後着した良い記録を取りこぼす。
   太鼓と同じく、メモリ保持＋union（大きい方）＋再描画フックで対策する。 */
var SAVE_KEY = 'starrhythm_best_v1';
var saveCache = null;
/* ベスト記録のマージ：スコアは高い方、FC/AP フラグは達成したことがあれば残す */
function mergeBestRec(a, b) {
  if (!a || typeof a.s !== 'number') return (b && typeof b.s === 'number') ? b : a;
  if (!b || typeof b.s !== 'number') return a;
  var hi = a.s >= b.s ? a : b;
  var out = { s: hi.s, r: hi.r };
  if (a.fc || b.fc) out.fc = 1;
  if (a.ap || b.ap) out.ap = 1;
  return out;
}
function loadSave() {
  var s = {};
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) {}
  if (!s.best || typeof s.best !== 'object') s.best = {};
  if (saveCache && saveCache.best) {
    Object.keys(saveCache.best).forEach(function (k) {
      var a = saveCache.best[k];
      if (a && typeof a.s === 'number') s.best[k] = mergeBestRec(s.best[k], a);
    });
  }
  saveCache = { best: Object.assign({}, s.best) };
  return s;
}
function storeSave(o) {
  var cur = loadSave();
  Object.keys(cur.best).forEach(function (k) {
    var a = cur.best[k];
    if (a && typeof a.s === 'number') o.best[k] = mergeBestRec(o.best[k], a);
  });
  saveCache = { best: Object.assign({}, o.best) };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(o)); } catch (e) {}
}
function bestKey(songId, diff) { return songId + ':' + diff; }
function getBest(songId, diff) { var s = loadSave(); var v = s.best[bestKey(songId, diff)]; return (v && typeof v.s === 'number') ? v : null; }

/* ---------------- v118 新要素：スタンプ／統計／お気に入り／レーティング／デイリー ---------------- */
var STAMPS_KEY = 'starrhythm_stamps_v1';
var STATS_KEY = 'starrhythm_stats_v1';
var FAV_KEY = 'starrhythm_fav_v1';
var MISS_LIMIT = { easy: 10, normal: 5, hard: 3 }; /* ミッション②のミス上限 */
function loadStamps() { try { var o = JSON.parse(localStorage.getItem(STAMPS_KEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; } }
function storeStamps(o) { try { localStorage.setItem(STAMPS_KEY, JSON.stringify(o)); } catch (e) {} }
function loadStats() { try { var o = JSON.parse(localStorage.getItem(STATS_KEY) || '{}'); return { plays: o.plays | 0, notes: o.notes | 0, sec: o.sec | 0 }; } catch (e) { return { plays: 0, notes: 0, sec: 0 }; } }
function storeStats(o) { try { localStorage.setItem(STATS_KEY, JSON.stringify(o)); } catch (e) {} }
function loadFavs() { try { var a = JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function storeFavs(a) { try { localStorage.setItem(FAV_KEY, JSON.stringify(a)); } catch (e) {} }
function isFav(id) { return loadFavs().indexOf(id) >= 0; }
function toggleFav(id) { var a = loadFavs(); var i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else a.push(id); storeFavs(a); return i < 0; }
/* ローカル日付 "YYYY-MM-DD" */
function dailyDateStr(d) { d = d || new Date(); var p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
/* デイリーチャレンジ曲：日付文字列の単純ハッシュ（文字コードを ×31 で累積）% 曲数 で決定的に選出 */
function dailySongFor(dateStr) {
  var h = 0;
  for (var i = 0; i < dateStr.length; i++) h = (h * 31 + dateStr.charCodeAt(i)) >>> 0;
  var idx = h % SONGS.length;
  while (!songVisible(SONGS[idx])) idx = (idx + 1) % SONGS.length;
  return SONGS[idx];
}
/* レーティング：chartValue = Lv × 係数（AP 1.10 / FC 1.05 / SS・S 1.00 / A 0.92 /
   B 0.80 / C 0.60 / D 0.50）。レーティング = 上位15譜面の chartValue 平均 ×10 */
function chartValueOf(rec, lv) {
  if (!rec || typeof rec.s !== 'number') return 0;
  var k = rec.ap ? 1.10 : (rec.fc ? 1.05 : (rec.r === 'SS' || rec.r === 'S') ? 1.00 : rec.r === 'A' ? 0.92 : rec.r === 'B' ? 0.80 : rec.r === 'C' ? 0.60 : 0.50);
  return lv * k;
}
function ratingTitle(r) { return r < 10 ? 'ビギナー' : r < 25 ? 'レギュラー' : r < 40 ? 'アドバンス' : r < 55 ? 'エキスパート' : r < 70 ? 'マスター' : r < 85 ? 'グランドマスター' : 'レジェンド'; }
function computeRating() {
  var s = loadSave();
  var vals = [];
  Object.keys(s.best).forEach(function (k) {
    var parts = k.split(':'); var sg = songById(parts[0]);
    if (!sg || !sg.level || !(parts[1] in sg.level)) return;
    var v = chartValueOf(s.best[k], sg.level[parts[1]]);
    if (v > 0) vals.push(v);
  });
  vals.sort(function (a, b) { return b - a; });
  var top = vals.slice(0, 15);
  if (!top.length) return { rating: 0, title: ratingTitle(0), count: 0, top: [] };
  var avg = top.reduce(function (a, b) { return a + b; }, 0) / top.length;
  var r = Math.round(avg * 10 * 10) / 10;
  return { rating: r, title: ratingTitle(r), count: vals.length, top: top };
}
/* スタンプ進捗（全曲×3難易度×3種＋デイリー達成日数） */
function stampProgress() {
  var st = loadStamps();
  var got = 0, total = SONGS.length * 3 * 3;
  SONGS.forEach(function (sg) { ['easy', 'normal', 'hard'].forEach(function (d) { var e = st[sg.id + ':' + d]; if (e) got += (e.c ? 1 : 0) + (e.m ? 1 : 0) + (e.s ? 1 : 0); }); });
  var days = st.daily ? Object.keys(st.daily).length : 0;
  return { got: got, total: total, days: days };
}
/* FAST/LATE 集計：judgeLog = [{dt, res}]（dt = ノーツ時刻 − タップ時刻。+ は早叩き=FAST、− は遅叩き=LATE。MISS は記録しない） */
var judgeLog = [];
function recordJudgeDt(res, dt) { if (res === 'PERFECT' || res === 'GREAT' || res === 'GOOD') judgeLog.push({ dt: dt, res: res }); }
function judgeStatsCalc() {
  var by = { PERFECT: { fast: 0, late: 0 }, GREAT: { fast: 0, late: 0 }, GOOD: { fast: 0, late: 0 } };
  var hist = [0, 0, 0, 0, 0, 0, 0, 0];
  judgeLog.forEach(function (e) {
    if (by[e.res]) { if (e.dt >= 0) by[e.res].fast++; else by[e.res].late++; }
    var b = Math.floor((e.dt + 0.16) / 0.04); if (b < 0) b = 0; if (b > 7) b = 7; hist[b]++;
  });
  return { by: by, hist: hist, total: judgeLog.length };
}

/* ---------------- オーディオ（全て合成） ---------------- */
var AC = null, master = null, seBus = null, noiseBuf = null;
var muted = false;
try { muted = localStorage.getItem('starrhythm_mute') === '1'; } catch (e) {}
function ensureAudio() {
  try {
    if (!AC) {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      master = AC.createGain();
      master.connect(AC.destination);
      applyMasterGain();
      /* 効果音専用バス：曲（master）とは独立に音量を決められるようにし、
         コンプレッサーで大音量時のクリッピング／歪みを抑える */
      seBus = AC.createGain();
      seBus.gain.value = 1;
      var seComp = null;
      try { seComp = AC.createDynamicsCompressor(); } catch (e2) {}
      if (seComp) {
        seComp.threshold.value = -14; seComp.ratio.value = 12; seComp.attack.value = 0.002; seComp.release.value = 0.12;
        seBus.connect(seComp); seComp.connect(AC.destination);
      } else seBus.connect(AC.destination);
      noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (AC.state === 'suspended') AC.resume();
  } catch (e) {}
}
function setMuted(m) {
  muted = m;
  try { localStorage.setItem('starrhythm_mute', m ? '1' : '0'); } catch (e) {}
  applyMasterGain(); /* ミュート／曲音量／シンセプレビュー中の控えめ音量をまとめて反映 */
  if (audioEl) audioEl.muted = m;
  var b = document.getElementById('muteBtn');
  if (b) b.textContent = m ? '🔇' : '🔊';
}
function toneAt(freq, t, dur, type, vol, slideTo, dest) {
  if (!AC) return;
  var o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest || master);
  o.start(t); o.stop(t + dur + 0.05);
}
function noiseAt(t, dur, fType, freq, q, vol, dest) {
  if (!AC || !noiseBuf) return;
  var src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  src.playbackRate.value = 0.7 + Math.random() * 0.6;
  var f = AC.createBiquadFilter(); f.type = fType; f.frequency.value = freq; f.Q.value = q;
  var g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(dest || master);
  src.start(t); src.stop(t + dur + 0.05);
}
function kickAt(t, vol) { toneAt(150, t, 0.13, 'sine', vol, 44); }
function snareAt(t, vol) { noiseAt(t, 0.11, 'bandpass', 1800, 0.9, vol); toneAt(190, t, 0.07, 'triangle', vol * 0.5, 120); }
/* ハット：タップSEのクリック成分（ハイパス5000Hz・0.03秒の鋭いノイズ）と
   聞き分けがつくよう、高域クリックではなく中域バンドパス＋長めの胴鳴りにする。
   「カッ」ではなく「チッ／シッ」と伴奏側に聞こえる音色に統一（全曲共通の対策） */
function hatAt(t, vol, open) { noiseAt(t, open ? 0.18 : 0.06, 'bandpass', open ? 3400 : 2800, 0.7, vol); }
/* クラップ：乾いた破裂音は打撃音と紛らわしいので、帯域を下げて柔らかい
   三角波の胴を足し、「パチッ」ではなく温かい「パン」に寄せる */
function clapAt(t, vol) { noiseAt(t, 0.10, 'bandpass', 950, 1.2, vol); noiseAt(t + 0.02, 0.14, 'bandpass', 1250, 1.1, vol * 0.7); toneAt(240, t, 0.05, 'triangle', vol * 0.25); }
/* タップ音（判定SE）：5種類から選べる（starrhythm_tapse に保存）。
   全て WebAudio 合成で、伴奏の楽器（キック=下降サイン150→44Hz / スネア=BP1800 /
   ハット=BP2800・3400 / クラップ=BP950・1250 / メロディ=スケール音の持続音）と
   帯域・減衰・波形・ピッチ変化の向きをずらし、伴奏とも互いとも聞き分けられる設計。
   どの種類でもレーンごとに音程が上がり、押したレーンが耳でも分かる */
var TAP_SE_KEY = 'starrhythm_tapse';
var TAP_SES = [
  { id: 'classic', name: 'クラシック' }, /* 従来音：サイン 540〜870Hz＋HP5000のクリック */
  { id: 'blip', name: 'ブリップ' },     /* 矩形波の短い下降チャープ 920〜1430Hz・55ms */
  { id: 'wood', name: 'ウッド' },       /* 木質ノック：サインの速い減衰 830〜1040Hz・50ms */
  { id: 'bell', name: 'ベル' },         /* ベル：基音＋非整数倍音（×2.76）の長い余韻 */
  { id: 'pop', name: 'ポップ' }         /* 泡ポップ：サインの上昇スライド 290→640Hz〜 */
];
var tapSe = 'classic';
try { var tse0 = localStorage.getItem(TAP_SE_KEY); if (TAP_SES.some(function (s) { return s.id === tse0; })) tapSe = tse0; } catch (e) {}
function setTapSe(id) {
  if (!TAP_SES.some(function (s) { return s.id === id; })) return;
  tapSe = id;
  try { localStorage.setItem(TAP_SE_KEY, id); } catch (e) {}
  document.querySelectorAll('#seSeg button').forEach(function (x) { x.classList.toggle('on', x.dataset.se === id); });
}
/* 音量設定（選曲画面のスライダーで調整し、その場で試聴できる）：
   ・曲の音量 starrhythm_musicvol = 0〜100%（デフォルト100%）。シンセ曲は master
     ゲイン、実音源曲は audio 要素の volume に効く。サビプレビューにも即反映される。
   ・効果音の音量 starrhythm_sevol_pct = 0〜200%（デフォルト140%）。SEは専用バス
     （seBus、コンプレッサー経由）を通すため、曲とは独立に大きくできる。
     旧3段階設定（starrhythm_sevol：0.55/1/1.5）は初回のみ 90%/140%/190% へ引き継ぐ。
   実音源曲は audio 要素が鳴るため、従来のSEゲインでは曲に埋もれて「押した
   手応え」が耳で得られなかった。基礎ゲインもさらに引き上げ、曲をはっきり
   上回って聞こえる水準にする（最大200%でもコンプレッサーで歪みを抑える） */
var SE_VOL_KEY = 'starrhythm_sevol'; /* 旧キー（移行用） */
var SE_PCT_KEY = 'starrhythm_sevol_pct';
var MUSIC_VOL_KEY = 'starrhythm_musicvol';
var sePct = 140;
try {
  var sp0 = parseInt(localStorage.getItem(SE_PCT_KEY), 10);
  if (!(sp0 >= 0 && sp0 <= 200)) {
    var oldSv = parseFloat(localStorage.getItem(SE_VOL_KEY));
    sp0 = oldSv === 0.55 ? 90 : oldSv === 1.5 ? 190 : 140;
  }
  sePct = sp0;
} catch (e) {}
var musicVolPct = 100;
try { var mv0 = parseInt(localStorage.getItem(MUSIC_VOL_KEY), 10); if (mv0 >= 0 && mv0 <= 100) musicVolPct = mv0; } catch (e) {}
function musicVol() { return musicVolPct / 100; }
function applyMasterGain() {
  if (!master) return;
  /* v155: シンセプレビュー廃止に伴い、プレビュー時の減音は実音源側
     （audioEl.volume）だけになったため、ここは曲音量のみで決まる */
  master.gain.value = muted ? 0 : 0.9 * musicVol();
}
function applyMusicVol() {
  applyMasterGain();
  if (audioEl) { try { audioEl.volume = (typeof preview !== 'undefined' && preview && preview.kind === 'audio') ? musicVol() * PREVIEW_VOL : musicVol(); } catch (e) {} }
}
function setSeVolPct(p) {
  p = Math.round(+p);
  if (!(p >= 0)) p = 0;
  if (p > 200) p = 200;
  sePct = p;
  try { localStorage.setItem(SE_PCT_KEY, String(p)); } catch (e) {}
  syncVolUI();
}
function setMusicVolPct(p) {
  p = Math.round(+p);
  if (!(p >= 0)) p = 0;
  if (p > 100) p = 100;
  musicVolPct = p;
  try { localStorage.setItem(MUSIC_VOL_KEY, String(p)); } catch (e) {}
  applyMusicVol();
  syncVolUI();
}
function seV(vol) { return vol * sePct / 100; }
function laneTapSound(lane) {
  if (!AC) return;
  var t = AC.currentTime;
  if (tapSe === 'blip') { var bf = 920 + lane * 170; toneAt(bf, t, 0.055, 'square', seV(0.125), bf * 0.62, seBus); }
  else if (tapSe === 'wood') { toneAt(830 + lane * 70, t, 0.05, 'sine', seV(0.27), null, seBus); noiseAt(t, 0.018, 'bandpass', 1500, 1.5, seV(0.065), seBus); }
  else if (tapSe === 'bell') { var ef = 1240 + lane * 150; toneAt(ef, t, 0.30, 'sine', seV(0.155), null, seBus); toneAt(ef * 2.76, t, 0.13, 'sine', seV(0.06), null, seBus); }
  else if (tapSe === 'pop') { toneAt(290 + lane * 35, t, 0.085, 'sine', seV(0.26), 640 + lane * 70, seBus); }
  else { toneAt(540 + lane * 110, t, 0.09, 'sine', seV(0.20), null, seBus); noiseAt(t, 0.03, 'highpass', 5000, 0.7, seV(0.105), seBus); }
}
function hitSound(res) { if (!AC) return; var t = AC.currentTime; if (res === 'PERFECT') { toneAt(1320, t, 0.1, 'sine', seV(0.18), null, seBus); toneAt(1980, t, 0.12, 'sine', seV(0.105), null, seBus); } else if (res === 'GREAT') toneAt(990, t, 0.09, 'sine', seV(0.145), null, seBus); else if (res === 'GOOD') toneAt(660, t, 0.08, 'sine', seV(0.11), null, seBus); }
function flickSound() { if (!AC) return; var t = AC.currentTime; noiseAt(t, 0.13, 'bandpass', 900, 1.0, seV(0.27), seBus); toneAt(300, t, 0.13, 'sawtooth', seV(0.085), 1400, seBus); }

/* v155: 歌声シンセ（vocalAt / VOWELS）とシンセ伴奏スケジューラ（scheduleStep）は、
   それを使うシンセ曲5曲の全廃に伴い除去した。残る22曲は全て実音源で、
   再生は下の実音源経路だけを使う */

/* ---------------- 実音源の読み込みと再生 ----------------
   曲データは audio/parts/<id>.pNN.js（base64 AAC を分割したもの）を選曲時に初めて読み込み、
   連番順に結合して復元し、Blob → ObjectURL → 共有の Audio 要素で再生する。演奏の時計は audio.currentTime。 */
var audioEl = null;
var audioURLs = {};     /* id -> ObjectURL（生成済みキャッシュ） */
var audioLoading = {};  /* id -> [cb]（読み込み中） */
var curAudioActive = false;  /* 現在の演奏が実音源かどうか */
var audioStartedFlag = false; /* audio 要素が実際に鳴り始めたか */
var audioEndedFlag = false;
var audioPlayTimer = null;
var audioNeedTap = false;    /* 自動再生ブロック時のタップ再試行フラグ */
var audioPrimed = false;
var audioGen = 0;            /* 再生所有者の世代。prime の非同期完了が後から始まったプレビュー／演奏を止めないための判定用 */
function ensureAudioEl() {
  if (audioEl) return audioEl;
  audioEl = document.createElement('audio');
  audioEl.preload = 'auto';
  audioEl.style.display = 'none';
  if (document.body) document.body.appendChild(audioEl);
  audioEl.addEventListener('playing', function () { audioStartedFlag = true; audioNeedTap = false; });
  audioEl.addEventListener('ended', function () { audioEndedFlag = true; });
  return audioEl;
}
function b64ToBlobURL(b64) {
  var bin = atob(b64);
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/mp4' }));
}
/* 分割パートが全て揃っていれば連番順に結合した base64 を返し、無ければ null を返す */
function assembledAudioB64(song) {
  var parts = window.PW_AUDIO_PARTS && window.PW_AUDIO_PARTS[song.id];
  if (!parts || !song.parts) return null;
  var b64 = '';
  for (var i = 0; i < song.parts; i++) {
    if (typeof parts[i] !== 'string') return null;
    b64 += parts[i];
  }
  return b64;
}
/* パートが全て揃っているかだけを軽く見る（結合文字列を作らない）。
   判定のたびに数MBの base64 を結合し直すと、選曲・プレビュー切り替えの
   瞬間に大きな文字列確保と GC が走ってヒッチの原因になるため */
function audioPartsComplete(song) {
  var parts = window.PW_AUDIO_PARTS && window.PW_AUDIO_PARTS[song.id];
  if (!parts || !song.parts) return false;
  for (var i = 0; i < song.parts; i++) if (typeof parts[i] !== 'string') return false;
  return true;
}
/* ObjectURL キャッシュの上限。全曲分の Blob を掴んだままにするとメモリを
   圧迫し続け、メモリ上限の厳しい端末（iOS Safari 等）ではページごと
   落とされる原因になるため、最近使った数曲だけ残して古いものは
   revokeObjectURL で解放する。解放した曲は選曲時にパートを読み直せば
   再生成できる（パートは SW キャッシュから速く戻る） */
var AUDIO_URL_CAP = 3;
function evictAudioURLs(keepId) {
  if (srDlRunning) return; /* 一括ダウンロード中は全曲 ready の契約を守る（解放は演奏開始時にまとめて行う） */
  var ids = Object.keys(audioURLs);
  if (ids.length <= AUDIO_URL_CAP) return;
  var prot = {};
  if (keepId) prot[keepId] = 1;
  if (curSong) prot[curSong.id] = 1;
  if (preview && preview.songId) prot[preview.songId] = 1;
  if (audioEl && audioEl.src) {
    for (var i = 0; i < ids.length; i++) if (audioURLs[ids[i]] === audioEl.src) prot[ids[i]] = 1;
  }
  for (var j = 0; j < ids.length && Object.keys(audioURLs).length > AUDIO_URL_CAP; j++) {
    var id = ids[j];
    if (prot[id] || !audioURLs[id]) continue;
    try { URL.revokeObjectURL(audioURLs[id]); } catch (e) {}
    delete audioURLs[id];
  }
}
/* 結合済み base64 を ObjectURL 化してキャッシュする（成功したらパート文字列は解放する） */
function cacheAudioURL(song, b64) {
  audioURLs[song.id] = b64ToBlobURL(b64);
  if (window.PW_AUDIO_PARTS) delete window.PW_AUDIO_PARTS[song.id];
  evictAudioURLs(song.id);
  return audioURLs[song.id];
}
function audioDataReady(song) { return !!audioURLs[song.id] || audioPartsComplete(song); }
/* パートファイル（audio/parts/<id>.pNN.js）の読み込み。
   script タグ方式をやめ、fetch でテキストとして取得して base64 本体だけを
   抽出する方式に変更した（太鼓で実証済みの方式に統一）。script 方式では
   読み込んだ文字列が Script（コンパイル済みコード）側に固定され、
   PW_AUDIO_PARTS への参照を落としても GC で回収されなかった（実測：
   選曲をまたいで1曲あたり約7〜14MBが残留し続け、一括DL後はヒープが
   約100MB増えたまま戻らなかった。太鼓で実機のメモリ逼迫→描画劣化→
   WebContent クラッシュの主因と確定したものと同型）。fetch 方式の文字列は
   通常のヒープ対象で、cacheAudioURL が参照を落とせば回収される。SW の
   キャッシュ経路は script 読込と同一（同じ URL への GET で、SW の応答
   分岐も同じ）。fetch が使えない／抽出できない場合は従来の script 方式に
   フォールバックする（その場合も読み終えたタグは除去する）。 */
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
  if (typeof window.PW_AUDIO_PARTS[song.id][idx] === 'string' && window.PW_AUDIO_PARTS[song.id][idx]) return Promise.resolve();
  var viaFetch = (typeof fetch === 'function')
    ? fetch(partFileUrl(song, idx)).then(function (res) {
        if (!res || !res.ok) throw new Error('part fetch failed');
        return res.text();
      }).then(function (text) {
        var payload = extractPartPayload(text);
        if (payload === null) throw new Error('part format');
        window.PW_AUDIO_PARTS[song.id][idx] = payload;
      })
    : Promise.reject(new Error('no fetch'));
  return viaFetch.catch(function () { return loadPartViaScript(song, idx); });
}
function loadAudioTrack(song, cb) {
  if (audioURLs[song.id]) { /* LRU：使った曲は末尾へ付け替える */
    var u = audioURLs[song.id]; delete audioURLs[song.id]; audioURLs[song.id] = u;
    cb(null, u); return;
  }
  var ready = assembledAudioB64(song);
  if (ready !== null) {
    try { cb(null, cacheAudioURL(song, ready)); } catch (e) { cb(e); }
    return;
  }
  if (audioLoading[song.id]) { audioLoading[song.id].push(cb); return; }
  audioLoading[song.id] = [cb];
  var done = function (err, url) {
    var cbs = audioLoading[song.id] || [];
    delete audioLoading[song.id];
    cbs.forEach(function (f) { f(err, url); });
  };
  var total = song.parts || 0;
  if (!total) { done(new Error('no audio parts')); return; }
  var remaining = total, failed = false, finished = false;
  var onPart = function (ok) {
    if (finished) return;
    if (!ok) failed = true;
    if (--remaining > 0) return;
    finished = true;
    if (failed) { done(new Error('load failed')); return; }
    var b64 = assembledAudioB64(song);
    if (b64 === null) { done(new Error('no audio data')); return; }
    try { done(null, cacheAudioURL(song, b64)); } catch (e) { done(e); }
  };
  try {
    for (var i = 0; i < total; i++) {
      (function (idx) {
        loadPartData(song, idx).then(function () { onPart(true); }, function () { onPart(false); });
      })(i);
    }
  } catch (e) { done(e); }
}
/* ---------------- 楽曲データの更新チェック＆一括ダウンロード ----------------
   起動時にデータ版数（AUDIO_REV）と端末の保存済み版数を比べ、新しい音源データが
   ある時だけ Wi-Fi 推奨ポップアップを出す。「わかった」で全曲の音源データを
   先読みして Service Worker のランタイムキャッシュに載せ（loadAudioTrack 経由で
   ObjectURL 化まで済ませる）、完了したらそのまま遊べる。「やめる」はポータルへは
   戻らず、ポップアップを閉じてそのまま遊べる（太鼓と同仕様）。ダウンロード中に
   閉じた場合は裏で継続し、完了してもポップアップは再表示しない。未完了のまま
   閉じた場合は次回起動時に再案内する。
   更新が不要な場合は何も出さない。
   ★ 新しい曲（実音源）を追加したら AUDIO_REV を必ず上げること。 */
var AUDIO_REV = 8;
var AUDIO_DL_KEY = 'starrhythm_audio_dl_rev';
function audioDlSongs() { return SONGS.filter(function (s) { return s.audio && s.parts; }); }
function audioDlTotalParts() { return audioDlSongs().reduce(function (a, s) { return a + (s.parts | 0); }, 0); }
function audioDlSizeText() { return '約' + Math.round(audioDlTotalParts() * 292500 / 1048576) + 'MB'; }
function audioDlRev() { try { return parseInt(localStorage.getItem(AUDIO_DL_KEY), 10) || 0; } catch (e) { return 0; } }
function audioDlMarkDone() { try { localStorage.setItem(AUDIO_DL_KEY, String(AUDIO_REV)); } catch (e) {} }
var srDlRunning = false;
var srDlDismissed = false; /* 「やめる」で閉じた後は、完了/失敗してもポップアップ側を触らない */
function startAudioDownload() {
  if (srDlRunning) return;
  srDlRunning = true;
  var songs = audioDlSongs();
  var totalParts = audioDlTotalParts();
  var doneParts = 0, doneSongs = 0;
  var bar = $('dlBar'), txt = $('dlProg'), okBtn = $('dlOkBtn'), msg = $('dlMsg');
  if (okBtn) okBtn.classList.add('hidden');
  if (msg) msg.textContent = 'ダウンロード中です。そのままお待ちください…';
  function upd() {
    if (bar) bar.style.width = (totalParts ? Math.round(doneParts / totalParts * 100) : 100) + '%';
    if (txt) txt.textContent = doneSongs + '/' + songs.length + ' 曲 ・ ' + doneParts + '/' + totalParts + ' ファイル';
  }
  upd();
  var idx = 0;
  function next() {
    if (idx >= songs.length) {
      srDlRunning = false;
      audioDlMarkDone();
      var m = $('dlModal'); if (m) m.classList.add('hidden');
      if (!srDlDismissed) showToast('🎵 楽曲データのダウンロードが完了しました');
      return;
    }
    var song = songs[idx++];
    if (audioDataReady(song)) { doneParts += song.parts; doneSongs++; upd(); next(); return; }
    loadAudioTrack(song, function (err) {
      if (err) {
        srDlRunning = false;
        if (srDlDismissed) return; /* 閉じた後に失敗しても、画面へは出さない（次回起動時に再案内） */
        if (msg) msg.innerHTML = '⚠ ダウンロードに失敗しました。通信環境のよい場所でリトライしてください。';
        if (okBtn) { okBtn.textContent = 'リトライ'; okBtn.classList.remove('hidden'); }
        return;
      }
      doneParts += song.parts; doneSongs++; upd(); next();
    });
  }
  next();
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
       裏で継続させ、完了/失敗のどちらでもポップアップは再表示しない */
    srDlDismissed = true;
    m.classList.add('hidden');
  });
  m.classList.remove('hidden');
}
/* トースト（読み込み中・失敗などの通知） */
var toastTimer = null;
function showToast(msg, ms) {
  var el = $('audioToast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.add('hidden'); }, ms || 2600);
}
/* iOS 等の自動再生制限対策：ユーザー操作のタイミングで要素を一度鳴らして止め、
   以後のプログラム再生を許可させる（音量0で実行するので聞こえない） */
function primeAudioEl() {
  if (playing || preview || !audioEl || !audioEl.src || audioPrimed) return; /* プレビュー再生中は要素を止めない */
  var gen = audioGen, src = audioEl.src;
  /* prime の play() 完了は非同期で、その間に選曲プレビューや演奏が始まっている
     ことがある。世代・src が変わっていたら要素の所有者は移っているので、
     後から pause／音量上書きをして曲を止めない（「曲が聞こえない」対策） */
  var settle = function (ok) {
    if (gen !== audioGen || !audioEl || audioEl.src !== src || playing || preview) return;
    if (ok) { try { audioEl.pause(); audioEl.currentTime = 0; } catch (e) {} audioPrimed = true; }
    audioEl.volume = musicVol();
  };
  try {
    audioEl.volume = 0;
    var p = audioEl.play();
    if (p && p.then) p.then(function () { settle(true); }).catch(function () { settle(false); });
    else settle(true);
  } catch (e) { settle(false); }
}
document.addEventListener('pointerdown', function () {
  ensureAudio(); /* ユーザー操作のタイミングで AudioContext を起こしておく（iOS 対策） */
  primeAudioEl();
  if (previewNeedTap && preview && preview.kind === 'audio' && audioEl) {
    /* 自動再生がブロックされたサビプレビューを、ユーザー操作のタイミングで再試行する */
    previewNeedTap = false;
    audioEl.volume = musicVol() * PREVIEW_VOL;
    try { audioEl.currentTime = preview.start + 0.02; } catch (e) {}
    var pp = null;
    try { pp = audioEl.play(); } catch (e) {}
    if (pp && pp.catch) pp.catch(function () { previewNeedTap = true; });
  }
  if (audioNeedTap && playing && curAudioActive && audioEl) {
    audioEl.volume = musicVol();
    var p = audioEl.play();
    if (p && p.catch) p.catch(function () {});
  }
}, true);
/* 実音源の再生セットアップ：カウントダウン終了（startCtx）に合わせて鳴らし始める */
function setupAudioPlayback(song) {
  var el = ensureAudioEl();
  stopAudioEl();
  audioGen++; /* prime の遅延完了がこの演奏を止めないように世代を進める */
  curAudioActive = true;
  audioEndedFlag = false;
  audioStartedFlag = false;
  /* プレビューで読み込み済みの同じ曲なら src を貼り直さない。貼り直すと
     再デコードが走って readyState が落ち、カウントダウン後も数秒鳴らない／
     端末によっては鳴り出さないことがある（「曲が聞こえない」対策） */
  if (el.src !== audioURLs[song.id]) el.src = audioURLs[song.id];
  try { el.currentTime = playStartOffset; } catch (e) {} /* 練習モードはサビ位置へシークして開始 */
  el.muted = muted;
  el.volume = musicVol(); /* prime 等で 0 のまま残っていても演奏音量に戻す */
  audioPrimed = false;
  var delayMs = Math.max(0, (startCtx - AC.currentTime) * 1000);
  audioPlayTimer = setTimeout(function () {
    audioPlayTimer = null;
    if (!playing || !curSong || curSong.id !== song.id) return;
    if (!el.play) return;
    el.volume = musicVol();
    var p = el.play();
    if (p && p.catch) p.catch(function () {
      audioNeedTap = true;
      showToast('音が出ないときは画面をタップしてね', 3200);
    });
    /* 拒否されなくても止まったまま（自動再生制限・読み込み遅延）の場合は
       タップ再試行を有効にして案内する */
    setTimeout(function () {
      if (playing && curSong && curSong.id === song.id && curAudioActive && !paused && el.paused && !el.ended) {
        audioNeedTap = true;
        showToast('音が出ないときは画面をタップしてね', 3200);
      }
    }, 800);
  }, delayMs);
}
function stopAudioEl() {
  if (audioPlayTimer) { clearTimeout(audioPlayTimer); audioPlayTimer = null; }
  if (audioEl) { try { audioEl.pause(); } catch (e) {} }
  curAudioActive = false;
  audioStartedFlag = false;
  audioNeedTap = false;
}

/* ---------------- 選曲中のサビプレビュー ----------------
   曲を選んでいる間、その曲のサビ区間（chorus データの最初の区間）を
   控えめな音量で流す。実音源曲は共有 Audio 要素をサビ位置へシークして
   区間内ループ、シンセ曲はスケジューラでサビ開始ステップから最大15秒。
   演奏開始・曲の切り替え・モード切替・画面を離れたら止める。
   iOS の自動再生制限に配慮し、開始は選曲タップのジェスチャ内から行い、
   ブロックされた場合は次の pointerdown で再試行する */
var preview = null; /* { songId, kind:'audio', start, end, timer, song }（v155: シンセプレビュー廃止で kind は 'audio' のみ） */
var previewNeedTap = false;
var PREVIEW_VOL = 0.6;
function previewRange(song) {
  var data = buildSongData(song);
  var ranges = chorusRangesSec(song, data);
  if (ranges.length) return { start: ranges[0][0], end: ranges[0][1], data: data };
  var s0 = data.duration * 0.3; /* サビが無い曲の保険：中盤を少しだけ */
  return { start: s0, end: Math.min(data.duration, s0 + 15), data: data };
}
function startPreview(song) {
  if (!song || playing) return;
  if (preview && preview.songId === song.id) return; /* 同じ曲は継続 */
  stopPreview();
  var r = previewRange(song);
  if (song.audio) {
    preview = { songId: song.id, kind: 'audio', start: r.start, end: r.end, timer: null, song: song };
    var begin = function () {
      if (!preview || preview.songId !== song.id || playing) return;
      audioGen++; /* prime の遅延完了がこのプレビューを止めないように世代を進める */
      var el = ensureAudioEl();
      if (el.src !== audioURLs[song.id]) el.src = audioURLs[song.id]; /* 読み込み済みなら貼り直さない */
      el.muted = muted;
      el.volume = musicVol() * PREVIEW_VOL;
      try { el.currentTime = preview.start + 0.02; } catch (e) {}
      var p = null;
      try { p = el.play(); } catch (e) {}
      if (p && p.catch) p.catch(function () { previewNeedTap = true; });
      preview.timer = setInterval(function () {
        if (!preview || preview.kind !== 'audio' || !audioEl) return;
        if (!audioEl.paused && isFinite(audioEl.currentTime) && audioEl.currentTime >= preview.end - 0.05) {
          try { audioEl.currentTime = preview.start + 0.02; } catch (e) {} /* サビ区間内をループ */
        }
      }, 200);
    };
    if (audioDataReady(song)) { loadAudioTrack(song, function () {}); begin(); }
    else loadAudioTrack(song, function (err) { if (!err) begin(); });
    return;
  }
  /* v155: シンセ曲のプレビュー経路は曲の全廃に伴い除去。全曲が実音源で、
     プレビューは上の audio 経路だけになった */
}
function stopPreview() {
  if (!preview) { previewNeedTap = false; return; }
  if (preview.timer) { clearInterval(preview.timer); preview.timer = null; }
  if (preview.kind === 'audio' && audioEl) {
    try { audioEl.pause(); } catch (e) {}
    try { audioEl.volume = musicVol(); } catch (e) {} /* 本編再生用に音量を戻す */
  }
  preview = null;
  previewNeedTap = false;
}

/* ---------------- ゲーム状態 ---------------- */
function $(id) { return document.getElementById(id); }
var wrapEl = $('wrapEl'), cv = $('cv'), ctx = cv.getContext('2d');
var mode = 'solo';
var selSong = 'cipher', selDiff = 'normal'; /* v155: 既定曲は旧 starlight（削除済み）から先頭の実音源曲 cipher へ */
var playing = false, songTime = 0, startCtx = 0, schedTimer = null, nextStep = 0;
var timeOverride = null; /* テスト用：songTime を手動で進める */
var curSong = null, curBuilt = null, chart = [], totalWeight = 1;
var scoreF = 0, combo = 0, maxCombo = 0, gauge = 20, fever = false;
var counts = { perfect: 0, great: 0, good: 0, miss: 0 };
var accSum = 0; /* Σ(weight × factor) */
var practiceOn = false, autoOn = false; /* 選曲画面のトグル（練習／オートプレイ） */
var curPlayOpts = { practice: false, auto: false, test: false, custom: false }; /* 演奏開始時点のスナップショット */
var playStartOffset = 0; /* 練習モードの開始位置（秒）。通常は 0 */
var startOffsetOverride = null; /* テストプレイ専用のやり直しが指定する開始位置（秒）。beginPlay で消費して null に戻す */
var paused = false, pauseStartCtx = 0, audioPendingStart = false; /* ポーズ管理（対戦中はポーズ不可：pauseBtn を出さない） */
var prevBestScore = null; /* NEW RECORD の差分表示用 */
var songFilter = 'all'; /* 選曲の絞り込みチップ */
var selGenre = 'すべて'; /* v120: ジャンルタブ（太鼓と同形式）。既存 genre 文字列から分類する */
function songCat(s) {
  var g = (s && s.genre) || '';
  if (g.indexOf('ボーカル') >= 0) return 'ボーカル';
  if (g.indexOf('和風') >= 0) return '和風';
  if (g.indexOf('ロック') >= 0) return 'ロック';
  if (g.indexOf('エレクトロ') >= 0 || g.indexOf('ドラムン') >= 0) return 'エレクトロ';
  if (g.indexOf('ポップ') >= 0) return 'ポップ';
  return 'その他';
}
var GENRE_ORDER = ['ボーカル', 'ポップ', 'ロック', 'エレクトロ', '和風', 'その他'];
function genreList() {
  var seen = {};
  SONGS.forEach(function (s) { seen[songCat(s)] = 1; });
  var out = ['すべて'];
  GENRE_ORDER.forEach(function (g) { if (seen[g]) out.push(g); });
  return out;
}
function renderGenreTabs() {
  var box = $('genreTabs');
  if (!box) return;
  box.innerHTML = genreList().map(function (g) {
    return '<button type="button" data-g="' + g + '"' + (g === selGenre ? ' class="on"' : '') + '>' + g + '</button>';
  }).join('');
  box.querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () { selGenre = b.dataset.g; renderGenreTabs(); renderSongList(); });
  });
}
var heldLane = [0, 0, 0, 0]; /* レーンごとの押下数（タッチ＋キー合算） */
/* レーンごとの「仮想保持」期限（曲時刻）。pointercancel／lostpointercapture で
   ポインター追跡が OS・ブラウザに打ち切られた場合、プレイヤーは指を離して
   いないことが多い（指が画面に残ったままイベントだけが止まる）。その場合は
   本人のリリースではないので、この期限まではレーンを保持中として扱い、
   期限内の再タッチでそのまま継続できるようにする */
var virtHoldUntil = [0, 0, 0, 0];
var keyHeld = {};
var laneFlash = [0, 0, 0, 0];
var sparks = [], rings = [], bgParts = [], flashes = [];
var starFx = [], pillars = [], shootStars = []; /* 演出用：星屑・レーンの光の柱・流れ星 */
var comboPulseT = -1e9; /* コンボ節目（50ごと）のステージ演出開始時刻 */
var comboT0 = 0; /* コンボが増えた時刻（ポップ演出用） */
var judgePop = null, milestone = null;
var CW = 0, CH = 0, DPR = 1;

/* 描画キャッシュ（ジオメトリ依存のものは fitCanvas で破棄する）。
   毎フレーム CanvasGradient を作り直したり全画面の放射グラデーションを
   塗ったりすると、演奏中に一定の負荷と GC が積み上がって「一瞬カクつく」
   原因になるため、静的なものは使い回し、大きなグローはスプライト化する */
var gradCacheSR = {};
var noteSpriteCache = {};
var judgeBarMemo = { key: '', rect: null, segs: null };
function fitCanvas() {
  var r = $('stageWrap').getBoundingClientRect();
  DPR = Math.min(2, window.devicePixelRatio || 1);
  CW = Math.max(280, r.width); CH = Math.max(160, r.height);
  cv.width = Math.round(CW * DPR); cv.height = Math.round(CH * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  gradCacheSR = {}; noteSpriteCache = {}; judgeBarMemo.key = '';
}
window.addEventListener('resize', fitCanvas);

/* ---------------- レーン形状 ---------------- */
/* 判定ラインはキャンバス下端から「バー高さ＋僅かな余白」の位置に置く。
   旧仕様（CH*0.80）はバー下に約20%もの無駄な余白が残り、レーンが窮屈だった。
   バー下の余白はグローと両端ダイヤが収まる最小限（14px）に詰め、
   浮いた分はすべてレーンの長さ（＝ノーツの視認距離）に回す */
function judgeY() { return CH - JUDGE_BAR_H - 14; }
function fieldTopY() { return 10; }
function halfWAt(y) {
  var k = clamp((y - fieldTopY()) / Math.max(1, judgeY() - fieldTopY()), 0, 1);
  /* v152: 奥（上端）は判定ライン幅の約20%まで「狭めた」。v151 で約43%へ
     広げたのは本人の意図と逆だった（2026-11-28、実機スクショへの赤線指示：
     上端の幅は判定バーの約0.20倍・下端は現行どおり・奥はもっと遠く）。
     狭い上端＋深い透視（DEPTH_R）で「遠くに収束する」形にする。
     判定ライン位置の幅（k=1 で CW*0.475）は不変で、タップの
     レーン判定（laneFromX は判定ライン形状のみ参照）にも影響しない */
  return lerp(CW * 0.095, CW * 0.475, k);
}
function laneCenterX(lane, y) { var hw = halfWAt(y); return CW / 2 + (lane - 1.5) * (hw * 2 / 4); }
function laneWidthAt(y) { return halfWAt(y) * 2 / 4; }
function laneAtPoint(x, y) {
  var hw = halfWAt(y);
  var left = CW / 2 - hw;
  var l = Math.floor((x - left) / (hw * 2 / 4));
  return clamp(l, 0, 3);
}
/* 落下速度設定（starrhythm_speed に保存。譜面タイミング・判定は変えず、
   ノーツが見えている時間＝アプローチ時間だけが変わる。マルチでは各自の設定で表示） */
var SPEED_KEY = 'starrhythm_speed';
var SPEEDS = [0.8, 1, 1.25, 1.5, 2];
var speedMul = 1;
try { var sv0 = parseFloat(localStorage.getItem(SPEED_KEY)); if (SPEEDS.indexOf(sv0) >= 0) speedMul = sv0; } catch (e) {}
function approachSec() { return DIFFS[selDiff].approach / speedMul; }
function setSpeed(v) {
  if (SPEEDS.indexOf(v) < 0) return;
  speedMul = v;
  try { localStorage.setItem(SPEED_KEY, String(v)); } catch (e) {}
  document.querySelectorAll('#speedSeg button').forEach(function (x) { x.classList.toggle('on', parseFloat(x.dataset.s) === v); });
}
/* ノーツの大きさ設定（starrhythm_notesize に保存）。描画スケールだけを変え、
   判定は時刻ベースのままなので当たり判定・タイミングには影響しない */
var NOTE_SIZE_KEY = 'starrhythm_notesize';
var NOTE_SIZES = [0.85, 1, 1.15, 1.3];
var noteSize = 1;
try { var ns0 = parseFloat(localStorage.getItem(NOTE_SIZE_KEY)); if (NOTE_SIZES.indexOf(ns0) >= 0) noteSize = ns0; } catch (e) {}
function setNoteSize(v) {
  if (NOTE_SIZES.indexOf(v) < 0) return;
  noteSize = v;
  try { localStorage.setItem(NOTE_SIZE_KEY, String(v)); } catch (e) {}
  document.querySelectorAll('#sizeSeg button').forEach(function (x) { x.classList.toggle('on', parseFloat(x.dataset.ns) === v); });
}
/* 判定タイミング調整（starrhythm_offset に保存、-100〜+100ms を 5ms 刻み）。
   入力時刻を offset ぶんずらして判定する：端末や指の癖で「いつも少し早い/遅い」
   と感じる場合の補正用。+ は入力を遅く扱う（早く叩いてしまう人向け）、
   - は入力を早く扱う（遅れて叩いてしまう人向け）。描画位置は変えない */
var JUDGE_OFFSET_KEY = 'starrhythm_offset';
var judgeOffsetMs = 0;
try { var jo0 = parseInt(localStorage.getItem(JUDGE_OFFSET_KEY), 10); if (isFinite(jo0)) judgeOffsetMs = clamp(Math.round(jo0 / 5) * 5, -100, 100); } catch (e) {}
function offsetLabel() { return judgeOffsetMs === 0 ? '±0ms' : ((judgeOffsetMs > 0 ? '+' : '−') + Math.abs(judgeOffsetMs) + 'ms'); }
function setJudgeOffset(ms) {
  if (!isFinite(ms)) return;
  judgeOffsetMs = clamp(Math.round(ms / 5) * 5, -100, 100);
  try { localStorage.setItem(JUDGE_OFFSET_KEY, String(judgeOffsetMs)); } catch (e) {}
  var el = $('offsetVal'); if (el) el.textContent = offsetLabel();
}
/* 判定に使う実効時刻：入力が起きた瞬間の曲時刻 jt に、調整 offset を加える */
function effJudgeTime(jt) { return jt + judgeOffsetMs / 1000; }
function offsetLabelFor(ms) { return ms === 0 ? '±0ms' : ((ms > 0 ? '+' : '−') + Math.abs(ms) + 'ms'); }
var lastJudgeDt = null; /* テスト用：直近の判定ズレ（秒） */

/* ---------------- 判定キャリブレーション ----------------
   端末の音声出力遅延と指の癖を実測し、判定オフセット（starrhythm_offset）へ
   自動反映する。BPM100・12拍のクリックに合わせて大きなパッドを叩いてもらい、
   各タップのズレを実際の判定時計（songTimeAt）と同じ経路で測る。ズレ e
   （拍より遅れて叩く＝＋）に対し、オフセットは −e とする（手動設定の符号
   規約どおり：遅れて叩いてしまう人には − を付けて入力を早く扱う）。
   最初の2タップは捨て、外れ値を除いた中央値で決める。 */
var CALIB_BPM = 100, CALIB_BEATS = 12, CALIB_LEAD = 0.9, CALIB_INTERVAL = 60 / CALIB_BPM;
var calib = null; /* { t0, byBeat:{beatIndex:errSec}, finished, result } */
function calibMedian(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s.length ? s[Math.floor(s.length / 2)] : 0; }
/* キャリブ時計：拍0を 0 とする。songTimeAt のシンセ経路（getOutputTimestamp で
   「聞こえている時刻」に合わせる）と同じ換算で、開始点だけ calib.t0 に置き換える */
function calibTimeAt(tsMs) {
  if (!AC || !calib) return 0;
  if (typeof tsMs === 'number' && isFinite(tsMs) && AC.getOutputTimestamp) {
    try {
      var o = AC.getOutputTimestamp();
      if (o && isFinite(o.contextTime) && isFinite(o.outputTimestamp)) return o.contextTime + (tsMs - o.outputTimestamp) / 1000 - calib.t0;
    } catch (e) {}
  }
  return AC.currentTime - calib.t0;
}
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
  if (AC.state === 'suspended') AC.resume();
  calib = { t0: AC.currentTime + CALIB_LEAD, byBeat: {}, finished: false, result: null };
  for (var k = 0; k < CALIB_BEATS; k++) toneAt(k % 4 === 0 ? 1560 : 1040, calib.t0 + k * CALIB_INTERVAL, 0.07, 'square', 0.14);
  $('calibResult').textContent = '';
  $('calibProg').textContent = 'クリックに合わせてタップ！（0 / ' + CALIB_BEATS + '）';
  $('calibPad').textContent = '✦ ここをタップ';
  calibUiState('measuring');
  requestAnimationFrame(calibTick);
}
function calibTick() {
  if (!calib || calib.finished) return;
  var jt = AC ? AC.currentTime - calib.t0 : 0;
  var pad = $('calibPad');
  if (pad) pad.classList.toggle('on', jt >= 0 && (jt % CALIB_INTERVAL) < 0.12);
  if (jt > (CALIB_BEATS - 1) * CALIB_INTERVAL + CALIB_INTERVAL * 0.6) { finishCalib(); return; }
  requestAnimationFrame(calibTick);
}
function calibTapAt(tsMs) {
  if (!calib || calib.finished) return;
  var jt = calibTimeAt(tsMs);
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
/* 曲時計と壁時計（performance.now）の対応付け。stepGame が毎フレーム更新する。
   入力イベントの timeStamp（実際に触れた瞬間）から、その瞬間の曲時刻を逆算するのに使う */
var clockSyncPerf = 0, clockSyncSong = 0;
var audioClockCT = -1, audioClockPerf = 0; /* 実音源時計の平滑化用：最後に観測した currentTime とその壁時刻 */
function songTimeAt(tsMs) {
  if (!playing || paused || timeOverride !== null || typeof tsMs !== 'number' || !isFinite(tsMs)) return songTime;
  /* シンセ曲：AudioContext の出力タイムスタンプで「聞こえている時刻」に合わせる
     （出力レイテンシも含めて補正される） */
  if (AC && !curAudioActive && AC.getOutputTimestamp) {
    try {
      var o = AC.getOutputTimestamp();
      if (o && isFinite(o.contextTime) && isFinite(o.outputTimestamp)) return o.contextTime + (tsMs - o.outputTimestamp) / 1000 - startCtx + playStartOffset;
    } catch (e) {}
  }
  /* 実音源／フォールバック：曲時計は壁時計と 1:1 で進むので、最終同期点から外挿する */
  if (clockSyncPerf > 0) {
    var t = clockSyncSong + (tsMs - clockSyncPerf) / 1000;
    /* 実音源は端末の出力レイテンシぶん「聞こえる音」が時計より遅れる。
       音に合わせて叩いたタップが dt≈0 になるよう、その分だけ判定時刻を戻す
       （AudioContext の outputLatency を目安に上限60msでクランプ） */
    if (curAudioActive && AC) { var lat = AC.outputLatency || 0; if (lat > 0.06) lat = 0.06; if (lat > 0) t -= lat; }
    return t;
  }
  return songTime;
}
/* 遠近感のある落下：本格的な透視投影（1/Z）で落とす。
   ノーツはワールド空間を等速で手前へ進み、画面上の位置と大きさは
   どちらも 1/Z（奥行きの逆数）に比例する。奥では小さく・ゆっくり、
   手前では大きく・速く見える。x座標はレーン中心線（台形の斜め）に沿う。
   判定は時刻ベースのままなので、タイミング自体は変わらない。 */
var NOTE_TOP = -14, DEPTH_R = 7.0; /* v152: 出現位置は判定ラインの 7 倍遠く
   （v151 の 5 倍からさらに深化。本人の赤線指示「奥はもっと遠く」に合わせ、
   上端の狭小化とセットで強く収束する遠近感にする）。
   ノーツが見えている時間（アプローチ時間）自体は approachSec() のままで
   変えていない。判定は時刻ベースのままなのでタイミングは変わらない。
   NOTE_TOP は画面上端すれすれにする：旧値 -34 では出現後しばらく（アプローチの
   約25%）ノーツが画面の外にいて「突然現れる」感触の原因になっていた */
function perspU(q) {
  var iz = 1 / (DEPTH_R - (DEPTH_R - 1) * clamp(q, -0.2, 1.25));
  var iz0 = 1 / DEPTH_R;
  return (iz - iz0) / (1 - iz0);
}
function noteY(t) {
  var q = 1 - (t - songTime) / approachSec(); /* 進行度：0=出現位置（奥） → 1=判定ライン */
  return lerp(NOTE_TOP, judgeY(), perspU(q));
}
function depthFromY(y) { return clamp((y - NOTE_TOP) / Math.max(1, judgeY() - NOTE_TOP), 0, 1); }
function scaleFromY(y) { return lerp(0.15, 1.05, depthFromY(y)); } /* v152: 出現時の大きさを透視（1/Z）と一致させた 1.05/DEPTH_R = 1.05/7 = 0.15。奥のノーツが本当に小さく見え、近づくほど大きく育つ */

/* 絞り込みチップの適用（現在選択中の難易度の Lv / 記録で判定する） */
function filteredSongs() {
  return SONGS.filter(function (sg) {
    if (!songVisible(sg)) return false;
    if (selGenre !== 'すべて' && songCat(sg) !== selGenre) return false; /* v120: ジャンル×絞り込みチップの併用 */
    var b = getBest(sg.id, selDiff);
    switch (songFilter) {
      case 'fav': return isFav(sg.id);
      case 'lv1': return sg.level[selDiff] <= 5;
      case 'lv2': return sg.level[selDiff] >= 6 && sg.level[selDiff] <= 8;
      case 'lv3': return sg.level[selDiff] >= 9;
      case 'unplayed': return !b;
      case 'cleared': return !!b && b.r !== 'D'; /* D はクリアライン未達の記録として扱う */
      case 'fc': return !!b && !!b.fc;
      default: return true;
    }
  });
}
/* 曲選択UI：選択中は大きなジャケット＋情報パネル、下にジャケットのタイルが並ぶ */
function renderSongList() {
  if (!songVisible(songById(selSong))) selSong = 'cipher';
  renderGenreTabs();
  refreshEditorGate();
  var s = songById(selSong);
  var d = buildSongData(s);
  var best = getBest(s.id, selDiff);
  var bst = best ? '<div class="bst"><div class="sc">' + best.s.toLocaleString() + '</div><span class="rk">' + best.r + 'ランク</span>'
      + (best.ap ? '<br><span class="rk ap">ALL PERFECT</span>' : (best.fc ? '<br><span class="rk fc">FULL COMBO</span>' : '')) + '</div>'
    : '<div class="bst"><span class="none">この難易度は<br>未プレイ</span></div>';
  $('songDetail').dataset.track = selSong;
  $('songDetail').innerHTML = '<div class="dRow"><div class="jacketBig ' + s.jk + '">' + s.emo + '</div>'
    + '<div class="dInfo"><div class="dTitle">' + s.title + '</div>'
    + '<div class="dArtist">♪ ' + s.artist + '</div>'
    + '<div class="dMeta">' + s.genre + ' ・ BPM ' + Math.round(s.bpm) + ' ・ 約' + Math.round(d.duration) + '秒 ・ ' + DIFFS[selDiff].label + ' Lv' + s.level[selDiff] + (s.audio ? ' ・ 🎵実音源' : '') + '</div>'
    + '<div class="dDesc">' + s.desc + '</div></div>' + bst + '<button id="favBtn" type="button" class="' + (isFav(s.id) ? 'on' : '') + '" title="お気に入り">' + (isFav(s.id) ? '★' : '☆') + '</button></div>'
    + (s.audio ? '<div class="dCredit">' + (s.suno ? '🎤 自作曲（草沢聖愛）' : s.credit) + '</div>' : '')
    + (hasCustomChart(s.id, selDiff)
      ? '<div class="srcRow"><button type="button" class="srcChip' + (chartSrcFor(s.id, selDiff) === 'official' ? ' on' : '') + '" data-src="official">公式' + (officialEntry(s.id, selDiff) ? '（承認譜面）' : '') + '</button><button type="button" class="srcChip' + (chartSrcFor(s.id, selDiff) === 'custom' ? ' on' : '') + '" data-src="custom">🛠 カスタム</button></div>'
      : (officialEntry(s.id, selDiff) ? '<div class="srcRow"><span class="srcChip on" style="cursor:default">✏️ 承認譜面で演奏します</span></div>' : ''));
  var fb = $('favBtn');
  if (fb) fb.addEventListener('click', function () { toggleFav(selSong); renderSongList(); });
  document.querySelectorAll('#songDetail .srcChip[data-src]').forEach(function (b) {
    b.addEventListener('click', function () { setChartSrc(selSong, selDiff, b.dataset.src); renderSongList(); blip(); });
  });
  /* レーティング表示 */
  var ri = computeRating();
  $('ratingInfo').innerHTML = 'レーティング <b>' + ri.rating.toFixed(1) + '</b> ・ 称号 <b>' + ri.title + '</b>' + (ri.count ? '（対象 ' + ri.count + ' 譜面）' : '（まだ記録なし）');
  /* デイリーチャレンジ表示 */
  var ds = dailySongFor(dailyDateStr());
  var dst = loadStamps();
  var dDone = dst.daily && dst.daily[dailyDateStr()] === ds.id;
  $('dailyBanner').innerHTML = '📅 今日のチャレンジ：<b>' + ds.title + '</b>' + (dDone ? ' <span class="done">✔ クリア済み</span>' : '（クリアでスタンプ）');
  if (s.audio) loadAudioTrack(s, function () {}); /* 選曲時点で先行読み込み（開始を速くする） */
  var html = '';
  filteredSongs().forEach(function (sg) {
    var b2 = getBest(sg.id, selDiff);
    html += '<button class="songTile' + (sg.id === selSong ? ' on' : '') + '" data-song="' + sg.id + '"><span class="jacket ' + sg.jk + '">' + sg.emo + '</span><span class="tNm">' + (sg.audio ? '🎵' : '') + (sg.id === ds.id ? '📅' : '') + sg.title + '</span><span class="tRk">' + (b2 ? b2.r + 'ランク' : '未プレイ') + (b2 && b2.ap ? ' <span class="mAp">👑AP</span>' : (b2 && b2.fc ? ' <span class="mFc">✨FC</span>' : '')) + (officialEntry(sg.id, selDiff) ? ' ✏️' : '') + '</span></button>';
  });
  $('songList').innerHTML = html;
  document.querySelectorAll('.songTile').forEach(function (b) {
    b.addEventListener('click', function () { ensureAudio(); selSong = b.dataset.song; renderSongList(); blip(); startPreview(songById(selSong)); /* 選曲タップのジェスチャ内でサビ再生を始める */ });
  });
  document.querySelectorAll('#diffSeg button').forEach(function (b) {
    b.innerHTML = DIFFS[b.dataset.d].label + ' <span class="lv">Lv' + s.level[b.dataset.d] + '</span>';
  });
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
    if (drag && drag.moved > 6) el.__pwDraggedAt = Date.now();
    drag = null;
  });
  el.addEventListener('click', function (e) {
    if (el.__pwDraggedAt && Date.now() - el.__pwDraggedAt < 350) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}
pwDragScroll($('songList'), 'y'); /* v119: 一覧は折り返しグリッド＋縦スクロールに変更 */
pwDragScroll($('genreTabs'), 'x'); /* v120: ジャンルタブもドラッグスクロール＋クリック誤発防止 */
function blip() { if (!AC) return; toneAt(660, AC.currentTime, 0.07, 'sine', seV(0.12), null, seBus); }
document.querySelectorAll('#diffSeg button').forEach(function (b) {
  b.addEventListener('click', function () {
    document.querySelectorAll('#diffSeg button').forEach(function (x) { x.classList.remove('on'); });
    b.classList.add('on'); selDiff = b.dataset.d; renderSongList();
  });
});
document.querySelectorAll('#speedSeg button').forEach(function (b) {
  b.classList.toggle('on', parseFloat(b.dataset.s) === speedMul);
  b.addEventListener('click', function () { ensureAudio(); setSpeed(parseFloat(b.dataset.s)); blip(); });
});
document.querySelectorAll('#seSeg button').forEach(function (b) {
  b.classList.toggle('on', b.dataset.se === tapSe);
  b.addEventListener('click', function () { ensureAudio(); setTapSe(b.dataset.se); laneTapSound(1); /* 試聴 */ });
});
/* 音量スライダー（曲の音量／効果音の音量）：動かしたその場で反映・試聴できる */
var mvRange = $('musicVolRange'), svRange = $('seVolRange');
function syncVolUI() {
  if (mvRange) { mvRange.value = musicVolPct; var mvEl = $('musicVolVal'); if (mvEl) mvEl.textContent = musicVolPct + '%'; }
  if (svRange) { svRange.value = sePct; var svEl = $('seVolVal'); if (svEl) svEl.textContent = sePct + '%'; }
}
if (mvRange) mvRange.addEventListener('input', function () {
  ensureAudio();
  setMusicVolPct(parseInt(mvRange.value, 10) || 0); /* 再生中のサビプレビューにも即反映される */
  if (!preview && !playing) { var s = songById(selSong); if (s) startPreview(s); /* 鳴っていなければテスト再生を始める */ }
});
var lastSeTestAt = 0;
if (svRange) {
  svRange.addEventListener('input', function () {
    ensureAudio();
    setSeVolPct(parseInt(svRange.value, 10) || 0);
    var now = performance.now();
    if (now - lastSeTestAt > 110) { lastSeTestAt = now; laneTapSound(1); /* ドラッグ中も間引いて試聴 */ }
  });
  svRange.addEventListener('change', function () { laneTapSound(1); /* 離したタイミングでも試聴 */ });
}
syncVolUI();
document.querySelectorAll('#sizeSeg button').forEach(function (b) {
  b.classList.toggle('on', parseFloat(b.dataset.ns) === noteSize);
  b.addEventListener('click', function () { ensureAudio(); setNoteSize(parseFloat(b.dataset.ns)); blip(); });
});
document.querySelectorAll('#offsetSeg button').forEach(function (b) {
  b.addEventListener('click', function () { ensureAudio(); setJudgeOffset(judgeOffsetMs + parseInt(b.dataset.off, 10)); blip(); });
});
{ var ov0 = $('offsetVal'); if (ov0) { ov0.textContent = offsetLabel(); ov0.addEventListener('click', function () { setJudgeOffset(0); }); } }
/* ---- v118 新要素の配線 ---- */
document.querySelectorAll('#filterSeg button').forEach(function (b) {
  b.addEventListener('click', function () {
    document.querySelectorAll('#filterSeg button').forEach(function (x) { x.classList.remove('on'); });
    b.classList.add('on'); songFilter = b.dataset.f; renderSongList();
  });
});
$('dailyBanner').addEventListener('click', function () { ensureAudio(); selSong = dailySongFor(dailyDateStr()).id; renderSongList(); startPreview(songById(selSong)); });
$('randomBtn').addEventListener('click', function () {
  var list = filteredSongs();
  if (!list.length) { showToast('絞り込みに合う曲がありません', 2200); return; }
  ensureAudio();
  selSong = list[Math.floor(Math.random() * list.length)].id;
  renderSongList(); blip(); startPreview(songById(selSong));
});
$('practiceTgl').addEventListener('click', function () { practiceOn = !practiceOn; $('practiceTgl').classList.toggle('on', practiceOn); if (practiceOn) { autoOn = false; $('autoTgl').classList.remove('on'); } });
$('autoTgl').addEventListener('click', function () { autoOn = !autoOn; $('autoTgl').classList.toggle('on', autoOn); if (autoOn) { practiceOn = false; $('practiceTgl').classList.remove('on'); } });
/* ---------------- 「やめる」確認ポップアップ（誤タップ防止） ----------------
   ソロ：押した時点でポーズ扱いにして演奏を止め、確認中は進めない。
   「続ける」＝演奏に復帰（ポーズメニューから来た場合はポーズ画面のまま）。
   対戦：投了の確認として出す（対戦はこちらだけでは止められないので進行は止めず、
   着地は従来の投了フローと同じ）。 */
var quitConfirmCtx = null;
function showQuitConfirm(fromPauseMenu) {
  quitConfirmCtx = { online: mode === 'online', wasPaused: paused || !!fromPauseMenu };
  $('quitModalTitle').textContent = quitConfirmCtx.online ? '投了して対戦を終了しますか？' : '本当にやめますか？';
  $('quitModalYes').textContent = quitConfirmCtx.online ? '投了する' : 'やめる';
  $('quitModal').classList.remove('hidden');
}
function hideQuitConfirm() {
  var m = $('quitModal'); if (m) m.classList.add('hidden');
  quitConfirmCtx = null;
}
function doQuitConfirmed(ctx) {
  /* 従来の「やめる」処理そのもの（投了通知→停止→着地） */
  if (ctx.online) { sendNet({ t: 'leave' }); }
  $('pausePanel').classList.add('hidden');
  paused = false;
  stopSong(true);
  if (ctx.online) { opp.fin = null; oppLeft = true; }
  else if (typeof edSession !== 'undefined' && edSession) returnToEditor(); /* テストプレイをやめたらエディタへ戻る */
}
$('quitModalYes').addEventListener('click', function () {
  var ctx = quitConfirmCtx || { online: mode === 'online', wasPaused: false };
  hideQuitConfirm();
  doQuitConfirmed(ctx);
});
$('quitModalNo').addEventListener('click', function () {
  var ctx = quitConfirmCtx;
  hideQuitConfirm();
  /* ポーズメニューから来た場合はポーズ画面のまま。演奏中から来た場合だけ再開する */
  if (ctx && !ctx.online && !ctx.wasPaused) resumeGame();
});
$('pauseBtn').addEventListener('click', function () { pauseGame(); });
$('pauseResumeBtn').addEventListener('click', function () { resumeGame(); });
$('pauseRestartBtn').addEventListener('click', function () { restartSong(); });
$('pauseTestTopBtn').addEventListener('click', function () { restartSongWithOffset(0); });
$('pauseTestStartBtn').addEventListener('click', function () { restartSongWithOffset((typeof edTestData !== 'undefined' && edTestData) ? edTestData.startPos : 0); });
$('pauseQuitBtn').addEventListener('click', function () { showQuitConfirm(true); });
$('stampBtn').addEventListener('click', function () {
  var st = loadStamps();
  var html = '';
  SONGS.forEach(function (sg) {
    if (!songVisible(sg)) return;
    ['easy', 'normal', 'hard'].forEach(function (d) {
      var e = st[sg.id + ':' + d] || {};
      html += '<div class="rowLine"><b>' + sg.title + '</b> ' + DIFFS[d].label + '<span class="stamps3">' + (e.c ? '🟢' : '⚪') + (e.m ? '🟢' : '⚪') + (e.s ? '🟢' : '⚪') + '</span></div>';
    });
  });
  var pr = stampProgress();
  html += '<div class="rowLine">進捗 <b>' + pr.got + ' / ' + pr.total + '</b> ・ デイリー達成 <b>' + pr.days + '日</b>（左から クリア／ミス≤閾値／フルコンボ）</div>';
  $('stampList').innerHTML = html;
  $('stampModal').classList.remove('hidden');
});
$('stampCloseBtn').addEventListener('click', function () { $('stampModal').classList.add('hidden'); });
$('statsBtn').addEventListener('click', function () {
  var ri = computeRating(); var stats = loadStats(); var pr = stampProgress();
  var hrs = Math.floor(stats.sec / 3600), mins = Math.floor((stats.sec % 3600) / 60);
  $('statsBody').innerHTML = '<div class="rowLine">レーティング <b>' + ri.rating.toFixed(1) + '</b> ・ 称号 <b>' + ri.title + '</b></div>'
    + '<div class="rowLine">プレイ回数 <b>' + stats.plays + '</b> 回 ・ 判定ノーツ数 <b>' + stats.notes.toLocaleString() + '</b></div>'
    + '<div class="rowLine">総プレイ時間 <b>' + (hrs ? hrs + '時間' : '') + mins + '分</b>（' + stats.sec.toLocaleString() + '秒）</div>'
    + '<div class="rowLine">スタンプ <b>' + pr.got + ' / ' + pr.total + '</b> ・ デイリー達成 <b>' + pr.days + '日</b></div>';
  $('statsModal').classList.remove('hidden');
});
$('statsCloseBtn').addEventListener('click', function () { $('statsModal').classList.add('hidden'); });
$('calibBtn').addEventListener('click', function () { openCalib(); });
$('calibCancelBtn').addEventListener('click', function () { closeCalib(); });
$('calibStartBtn').addEventListener('click', function () { startCalib(); });
$('calibRetryBtn').addEventListener('click', function () { startCalib(); });
$('calibApplyBtn').addEventListener('click', function () { applyCalib(); });
$('calibPad').addEventListener('pointerdown', function (e) { e.preventDefault(); calibTapAt(e.timeStamp); });
document.querySelectorAll('#modeSeg button').forEach(function (b) {
  b.addEventListener('click', function () {
    if (window.PWSolo && b.dataset.m === 'online') return; /* ソロモード時はオンライン対戦へ入らない */
    document.querySelectorAll('#modeSeg button').forEach(function (x) { x.classList.remove('on'); });
    b.classList.add('on'); mode = b.dataset.m;
    stopPreview();
    $('soloPane').classList.toggle('hidden', mode !== 'solo');
    $('onlinePane').classList.toggle('hidden', mode !== 'online');
    if (playing) stopSong(true);
    wrapEl.classList.remove('ingame');
    $('resultPanel').classList.add('hidden');
    resetStage();
  });
});
window.addEventListener('focus', renderSongList);
document.addEventListener('visibilitychange', function () { if (document.hidden) stopPreview(); else renderSongList(); });
setTimeout(renderSongList, 2000); setTimeout(renderSongList, 5000);

/* ---------------- 演奏の開始・終了 ---------------- */
var startPending = false;
function setStartLoading(on) {
  var b = $('startBtn');
  if (b) { b.disabled = on; b.textContent = on ? '🎵 曲を読み込み中…' : '▶ 演奏スタート'; }
  if (on) showToast('🎵 曲を読み込み中…', 4000);
}
function startSong() {
  stopPreview();
  ensureAudio();
  if (!AC) return;
  var song = songById(selSong);
  /* v155: 全曲が実音源になったため、旧シンセ曲の即時開始ショートカットは除去 */
  if (audioDataReady(song)) {
    loadAudioTrack(song, function () {}); /* ObjectURL 化まで済ませる（同期） */
    beginPlay(song);
    return;
  }
  if (startPending) return;
  startPending = true;
  setStartLoading(true);
  var reqId = song.id;
  loadAudioTrack(song, function (err) {
    startPending = false;
    setStartLoading(false);
    if (err) { showToast('曲の読み込みに失敗しました。もう一度お試しください', 3200); return; }
    if (selSong === reqId && !playing && $('srEditorPanel').classList.contains('hidden')) beginPlay(songById(reqId)); /* 読み込み中にエディタが開かれていたら、裏で演奏を始めない */
  });
}
/* 練習モードの開始位置：最初のサビ開始秒（chorus[0][0]）。無ければ曲の30% */
function practiceStartSec(song) {
  var ranges = chorusRangesSec(song, buildSongData(song));
  if (ranges.length && ranges[0][0] > 1) return ranges[0][0];
  return buildSongData(song).duration * 0.3;
}
function beginPlay(song) {
  curSong = song;
  evictAudioURLs(song.id); /* 演奏開始の節目で Blob URL を最近の数曲へ絞り、メモリを解放する */
  /* v121: 譜面の解決順は テストプレイ（エディタ）> カスタム（ソロ＆選択時）>
     承認譜面 > 自動生成。対戦は常に公式側（resolvePlayChart が担保） */
  /* テストプレイ中は、セッションが保持するテスト譜面（edTestData）を常に使う。
     消費型だとリスタートや再開の経路によっては生成譜面へ差し替わってしまうため、
     セッションが終わるまで保持し、どの開始・再開経路でも同じテスト譜面になる */
  var testReq = null;
  if (typeof edSession !== 'undefined' && edSession && typeof edTestData !== 'undefined' && edTestData
      && edSession.songId === song.id && edSession.diff === selDiff
      && edTestData.songId === song.id && edTestData.diff === selDiff) {
    testReq = edTestData;
  } else if (editorTest && editorTest.songId === song.id && editorTest.diff === selDiff) {
    testReq = editorTest; /* セッション外の単発指定（従来経路） */
  }
  editorTest = null;
  curBuilt = testReq ? buildFromSteps(curSong, selDiff, testReq.notes) : resolvePlayChart(curSong, selDiff);
  chart = curBuilt.notes;
  totalWeight = curBuilt.totalWeight;
  /* カスタム譜面での演奏は公式記録にしない（スコアは公式にならない） */
  var customPlay = !testReq && mode === 'solo' && chartSrcFor(song.id, selDiff) === 'custom' && !!customEntry(song.id, selDiff);
  /* 演奏オプションの確定：対戦中は練習/オート/ポーズを使わない（通常プレイ固定） */
  curPlayOpts = { practice: mode === 'solo' && practiceOn && !testReq, auto: mode === 'solo' && autoOn && !testReq, test: !!testReq, custom: customPlay };
  /* テストプレイ専用のやり直し（restartSongWithOffset）が開始位置を指定していたらそれを使う。
     それ以外は従来通り：テスト開始地点（testReq.startPos）／練習位置／0 */
  /* v247: startOffsetOverrideはマルチ途中復帰/観戦途中参加のシークにも使う */
  playStartOffset = (startOffsetOverride != null) ? startOffsetOverride
    : (testReq ? testReq.startPos : (curPlayOpts.practice ? practiceStartSec(song) : 0));
  startOffsetOverride = null; /* 使い切り（次の通常開始へ持ち越さない） */
  paused = false; audioPendingStart = false;
  judgeLog = [];
  prevBestScore = null;
  { var pb = getBest(song.id, selDiff); if (pb) prevBestScore = pb.s; }
  scoreF = 0; combo = 0; maxCombo = 0; gauge = 20; fever = false; accSum = 0;
  counts = { perfect: 0, great: 0, good: 0, miss: 0 };
  heldLane = [0, 0, 0, 0]; keyHeld = {}; virtHoldUntil = [0, 0, 0, 0]; pointers = {};
  laneFlash = [0, 0, 0, 0]; sparks = []; rings = []; starFx = []; pillars = []; shootStars = []; flashes = []; judgePop = null; milestone = null;
  bgParts = initBg(curSong.theme);
  pwCoinToken = 'starrhythm:' + Date.now() + ':' + Math.random().toString(36).slice(2, 9); pwCoinEarned = 0;
  playing = true;
  // 選曲グリッドの解除をMutationObserverより先に行い、演奏用の高さで測る。
  if (!curPlayOpts.auto && !curPlayOpts.test && !window.__pwSpectating) window.PWPlays?.start('starrhythm');
  wrapEl.classList.remove('shelf','matchShelf');
  wrapEl.classList.add('playing');
  wrapEl.classList.add('ingame');
  $('resultPanel').classList.add('hidden');
  $('pausePanel').classList.add('hidden');
  $('quitBtn').classList.remove('hidden');
  $('pauseBtn').classList.toggle('hidden', mode !== 'solo'); /* ポーズはソロのみ（対戦中はポーズ不可） */
  $('hudSong').textContent = curSong.title + '（' + DIFFS[selDiff].label + '）' + (curPlayOpts.test ? ' 🧪 テストプレイ' : (curPlayOpts.auto ? ' 🤖 オートプレイ中' : (curPlayOpts.practice ? ' 📝 練習' : (curPlayOpts.custom ? ' 🛠 カスタム譜面' : ''))));
  if (mode === 'online') { $('vsRow').classList.remove('hidden'); resetVs(); }
  fitCanvas();
  audioClockCT = -1; audioClockPerf = 0; /* 実音源時計の平滑化を曲ごとにリセット */
  startCtx = AC.currentTime + 3.2; /* 3秒カウントダウン */
  nextStep = playStartOffset > 0 ? Math.max(0, Math.floor(playStartOffset / curBuilt.data.stepDur)) : 0;
  if (schedTimer) clearInterval(schedTimer);
  setupAudioPlayback(song); /* 実音源：カウントダウン後に Audio を再生（v155: シンセ先行スケジューラ scheduleAhead は除去） */
  updateHUD(true);
}
function stopSong(toMenu) {
  playing = false;
  paused = false; audioPendingStart = false;
  startOffsetOverride = null; /* やり直し指定の持ち越し防止（restartSongWithOffset は stopSong の後に指定する） */
  $('pausePanel').classList.add('hidden');
  hideQuitConfirm();
  $('pauseBtn').classList.add('hidden');
  stopAudioEl();
  if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  wrapEl.classList.remove('playing');
  $('quitBtn').classList.add('hidden');
  if (toMenu) { wrapEl.classList.remove('ingame'); $('resultPanel').classList.add('hidden'); resetStage(); }
}
/* ---------------- ポーズ＆リスタート（ソロのみ。対戦中はポーズ不可） ---------------- */
function pauseGame() {
  if (!playing || paused || mode !== 'solo') return;
  paused = true;
  pauseStartCtx = AC ? AC.currentTime : 0;
  if (schedTimer) { clearInterval(schedTimer); schedTimer = null; } /* 念のための掃除（v155以降スケジューラは使わない） */
  if (audioPlayTimer) { clearTimeout(audioPlayTimer); audioPlayTimer = null; audioPendingStart = true; } /* カウントダウン中の実音源は再開時に鳴らす */
  else if (curAudioActive && audioEl) { try { audioEl.pause(); } catch (e) {} }
  /* テストプレイ中だけ、専用のやり直し2項目（初めから／テスト開始地点から）を出す。通常演奏・対戦では出さない */
  var isTestPlay = !!(curPlayOpts && curPlayOpts.test);
  $('pauseTestTopBtn').classList.toggle('hidden', !isTestPlay);
  $('pauseTestStartBtn').classList.toggle('hidden', !isTestPlay);
  $('pausePanel').classList.remove('hidden');
}
function resumeGame() {
  if (!paused) return;
  paused = false;
  $('pausePanel').classList.add('hidden');
  if (!AC) return;
  /* 曲時計（songTimeAt の外挿元 startCtx）をポーズ時間ぶん後ろへずらし、
     実音源の再生位置と譜面時計がずれないようにする */
  startCtx += AC.currentTime - pauseStartCtx;
  if (curAudioActive && audioEl) {
    if (audioPendingStart) {
      audioPendingStart = false;
      var p = null; try { p = audioEl.play(); } catch (e) {}
      if (p && p.catch) p.catch(function () { audioNeedTap = true; });
    } else { var p2 = null; try { p2 = audioEl.play(); } catch (e) {} if (p2 && p2.catch) p2.catch(function () {}); }
  }
}
function restartSong() {
  if (mode !== 'solo') return;
  $('pausePanel').classList.add('hidden');
  paused = false;
  stopSong(true);
  startSong(); /* 同曲・同難易度をカウントダウンから即再開 */
}
/* テストプレイ専用のやり直し：開始位置（秒）を指定して即再開する。
   0 ＝「⏮ 初めから」、edTestData.startPos ＝「⏪ テスト開始地点から」。
   テスト譜面（edTestData）とセッション（edSession）は保持され、記録も残らない（curPlayOpts.test のまま）。
   ポーズメニューとリザルトの両方から使う */
function restartSongWithOffset(offsetSec) {
  if (mode !== 'solo' || !curPlayOpts.test) return;
  $('pausePanel').classList.add('hidden');
  $('resultPanel').classList.add('hidden');
  paused = false;
  stopSong(true);
  startOffsetOverride = offsetSec; /* stopSong で消えた後に指定し、beginPlay が消費する */
  startSong();
}
function resetStage() {
  chart = []; scoreF = 0; combo = 0; gauge = 20; fever = false;
  counts = { perfect: 0, great: 0, good: 0, miss: 0 };
  judgePop = null; milestone = null; sparks = []; rings = []; starFx = []; pillars = []; shootStars = []; flashes = [];
  $('hudSong').textContent = '';
  $('vsRow').classList.add('hidden');
  updateHUD(true);
}
function finishSong() {
  if (!playing) return;
  playing = false;
  paused = false;
  $('pausePanel').classList.add('hidden');
  hideQuitConfirm();
  $('pauseBtn').classList.add('hidden');
  stopAudioEl();
  if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  $('quitBtn').classList.add('hidden');
  var totalScore = Math.floor(scoreF);
  var res = makeResult(counts, gauge, accSum / totalWeight);
  var prevBest = getBest(selSong, selDiff);
  var isBest = !prevBest || totalScore > prevBest.s;
  /* 練習／オートプレイ／テストプレイ／カスタム譜面はベスト・スタンプ・統計・デイリー等の公式記録を一切残さない */
  var recordable = mode === 'solo' && !curPlayOpts.practice && !curPlayOpts.auto && !curPlayOpts.test && !curPlayOpts.custom;
  if ((recordable || mode === 'online') && !window.__pwSpectating) {
    var s = loadSave();
    s.best[bestKey(selSong, selDiff)] = mergeBestRec(s.best[bestKey(selSong, selDiff)], { s: totalScore, r: res.rank, fc: res.fullCombo ? 1 : 0, ap: res.allPerfect ? 1 : 0 });
    storeSave(s);
  }
  if (recordable) {
    /* 楽曲ミッション＆スタンプ：①クリア ②ミス≤閾値 ③フルコンボ */
    var st = loadStamps();
    var sk = selSong + ':' + selDiff;
    var ent = st[sk] || {};
    if (res.clear) ent.c = 1;
    if (counts.miss <= MISS_LIMIT[selDiff]) ent.m = 1;
    if (res.fullCombo) ent.s = 1;
    st[sk] = ent;
    /* デイリーチャレンジ：今日の曲をクリアで daily スタンプ */
    if (res.clear && dailySongFor(dailyDateStr()).id === selSong) {
      if (!st.daily) st.daily = {};
      st.daily[dailyDateStr()] = selSong;
    }
    storeStamps(st);
    /* プレイ統計（通常プレイのみ） */
    var stats = loadStats();
    stats.plays++;
    stats.notes += counts.perfect + counts.great + counts.good + counts.miss;
    stats.sec += Math.round(curBuilt ? curBuilt.data.duration : 0);
    storeStats(stats);
  }
  /* 共通コイン付与（スコア連動＋クリアで+10枚相当。オート/テストは対象外、
     カスタム譜面・練習・対戦は通常通り。tokenで二重付与防止） */
  pwCoinEarned = 0;
  if (window.PWCurrency && !curPlayOpts.auto && !curPlayOpts.test && !window.__pwSpectating) {
    pwCoinEarned = PWCurrency.earnFromScore('starrhythm', totalScore + (res.clear ? 200000 : 0), pwCoinToken);
  }
  renderSongList();
  if (mode === 'online') { finishOnline(res, totalScore, isBest); return; }
  showResult(res, totalScore, recordable && isBest, null);
}
/* リザルト画面に星や音符の粒子を舞わせる（クリア時のみ・最大30個） */
function spawnResultFx(res) {
  if (!res.clear) return;
  var p = $('resultPanel');
  var glyphs = ['✦', '★', '♪', '✧'];
  var cols = ['#ffd94d', '#ff5d8f', '#3fd6ff', '#c084fc', '#ffffff'];
  var n = res.allPerfect ? 30 : (res.fullCombo ? 26 : 20);
  for (var i = 0; i < n; i++) {
    var sp = document.createElement('span');
    sp.className = 'rfx';
    sp.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
    sp.style.left = (3 + Math.random() * 92) + '%';
    sp.style.fontSize = (11 + Math.random() * 13) + 'px';
    sp.style.color = cols[Math.floor(Math.random() * cols.length)];
    if (sp.style.setProperty) sp.style.setProperty('--sway', (Math.random() * 70 - 35) + 'px');
    sp.style.animationDuration = (2.4 + Math.random() * 1.6) + 's';
    sp.style.animationDelay = (Math.random() * 1.1) + 's';
    p.appendChild(sp);
  }
}
function showResult(res, totalScore, isBest, vsInfo) {
  var p = $('resultPanel');
  var html = '';
  if (res.allPerfect) html += '<div class="fcBig ap">👑 ALL PERFECT!!</div>';
  else if (res.fullCombo) html += '<div class="fcBig">✨ FULL COMBO!</div>';
  html += '<div class="stamp ' + (res.clear ? 'ok' : 'ng') + '">' + (res.clear ? '🎉 クリア！' : '失敗…') + '</div>'
    + '<div class="rank' + (res.rank === 'SS' ? ' ss' : '') + '">' + res.rank + '</div>'
    + '<div class="rscore">' + totalScore.toLocaleString() + ' 点</div>'
    + (pwCoinEarned > 0 ? '<div class="pwCoinLine">🪙 +' + pwCoinEarned + ' コイン獲得！' + (res.clear ? '（クリアボーナス込み）' : '') + ' 残高 ' + (window.PWCurrency ? PWCurrency.balance().toLocaleString() : '-') + '</div>' : '')
    + '<div class="rdetail"><span class="pj">PERFECT ' + counts.perfect + '</span> ・ <span class="gj">GREAT ' + counts.great + '</span> ・ <span class="oj">GOOD ' + counts.good + '</span> ・ <span class="mj">MISS ' + counts.miss + '</span><br>最大コンボ ' + maxCombo + ' ・ ゲージ ' + Math.round(gauge) + '%'
    + (isBest ? '<br><span style="color:var(--gold);font-weight:900;font-size:17px">🎉 NEW RECORD!（+' + (totalScore - (prevBestScore || 0)).toLocaleString() + '点）</span>' : '') + '</div>';
  /* FAST/LATE（判定別の早・遅カウント＋dtヒストグラム8ビン。MISSは含めない） */
  var js = judgeStatsCalc();
  if (js.total > 0) {
    var mx = Math.max.apply(null, js.hist.concat([1]));
    var bars = js.hist.map(function (v) { return '<i style="height:' + Math.max(2, Math.round(v / mx * 42)) + 'px"></i>'; }).join('');
    html += '<div class="rdetail" style="width:100%;max-width:320px">FAST/LATE<br>'
      + '<span class="pj">PERFECT</span> 早' + js.by.PERFECT.fast + ' / 遅' + js.by.PERFECT.late
      + ' ・ <span class="gj">GREAT</span> 早' + js.by.GREAT.fast + ' / 遅' + js.by.GREAT.late
      + ' ・ <span class="oj">GOOD</span> 早' + js.by.GOOD.fast + ' / 遅' + js.by.GOOD.late
      + '<div class="histRow">' + bars + '</div><div class="histLbl"><span>遅</span><span></span><span></span><span></span><span></span><span></span><span></span><span>早</span></div></div>';
  }
  if (curPlayOpts.test) html += '<div class="rdetail" style="font-weight:900;color:var(--cyan)">🧪 テストプレイ（記録は残りません）</div>';
  else if (curPlayOpts.auto) html += '<div class="rdetail" style="font-weight:900;color:var(--cyan)">🤖 オートプレイ（記録は残りません）</div>';
  else if (curPlayOpts.practice) html += '<div class="rdetail" style="font-weight:900;color:var(--cyan)">📝 練習モード（記録は残りません）</div>';
  else if (curPlayOpts.custom) html += '<div class="rdetail" style="font-weight:900;color:var(--cyan)">🛠 カスタム譜面のため記録は残りません</div>';
  if (vsInfo) html += '<div class="rdetail" style="font-size:16px;font-weight:900;color:var(--txt)">' + vsInfo + '</div>';
  html += '<div class="rbtns">' + (typeof edSession !== 'undefined' && edSession ? '<button class="btn" id="resEdBack">🛠 エディタに戻る</button><button class="btn blue" id="resTestTop">⏮ 初めから</button>' : '') + '<button class="btn" id="resRetry">もう一度</button><button class="btn sub" id="resBack">曲選択へ</button></div>';
  p.innerHTML = html;
  p.classList.remove('hidden');
  spawnResultFx(res);
  if (typeof edSession !== 'undefined' && edSession && $('resEdBack')) $('resEdBack').addEventListener('click', function () {
    p.classList.add('hidden');
    wrapEl.classList.remove('playing');
    wrapEl.classList.remove('ingame');
    resetStage();
    returnToEditor();
  });
  if (typeof edSession !== 'undefined' && edSession && $('resTestTop')) $('resTestTop').addEventListener('click', function () {
    p.classList.add('hidden');
    restartSongWithOffset(0); /* テストプレイ専用：初めからやり直し（「もう一度」はテスト開始地点から） */
  });
  $('resRetry').addEventListener('click', function () {
    p.classList.add('hidden');
    if (mode === 'online') { requestRematch(); } else { startSong(); }
  });
  $('resBack').addEventListener('click', function () {
    p.classList.add('hidden');
    if (typeof edSession !== 'undefined' && edSession) { edSession = null; editorTest = null; edTestData = null; } /* 選曲へ戻るならエディタ復帰は破棄 */
    if (mode === 'online') leaveOnline();
    wrapEl.classList.remove('playing');
    wrapEl.classList.remove('ingame');
    resetStage();
    if (mode === 'solo') startPreview(songById(selSong)); /* 選曲に戻ったらサビプレビュー再開 */
  });
}

/* ---------------- 判定の適用 ---------------- */
function applyJudge(nt, res) {
  nt.res = res;
  var key = res === 'PERFECT' ? 'perfect' : (res === 'GREAT' ? 'great' : (res === 'GOOD' ? 'good' : 'miss'));
  counts[key]++;
  accSum += nt.weight * JUDGE_FACTOR[res];
  if (res === 'MISS') {
    combo = 0;
  } else {
    combo++; if (combo > maxCombo) maxCombo = combo;
    comboT0 = performance.now();
    var feverMult = fever ? 1.1 : 1;
    scoreF += (1000000 / totalWeight) * nt.weight * JUDGE_FACTOR[res] * feverMult;
    hitSound(res);
  }
  gauge = clamp(gauge + gaugeDelta(res, chart.length), 0, 100);
  judgePop = { res: res, t0: performance.now(), lane: nt.lane };
  /* MISS でヒットと同じ強さに光らせると「当たった」と誤読するため弱める */
  laneFlash[nt.lane] = res === 'MISS' ? 0.35 : 1;
  if (res !== 'MISS') {
    spawnSparks(nt.lane, res);
    if (combo > 0 && combo % 50 === 0) comboPulseT = performance.now(); /* コンボ節目：ステージ側が弾む */
  } else spawnMissFx(nt.lane);
  updateHUD(false);
  sendProg();
}
/* ヒットエフェクト再構築（2026-12-12）。
   旧版の不具合: (1) 3Dノーツ中心が判定ラインより上に投影されるのに火花・
   リングだけ判定ライン上に出て中心がずれていた。(2) 3D光柱（半径がレーン
   幅の約半分・高さ8.5ワールド・不透明度0.34）が判定直後のレーンを覆い、
   次のノーツを隠した。(3) リングが縦0.42倍の楕円で「潰れた輪」に見え、
   PERFECT二重リングは life 負値で alpha>1 になり描画が不定だった。
   (4) 火花は点描画で小さく寿命が長く残留し、空タップ／MISS は無反応か
   ヒットと同じ発光で誤読した。
   新版は判定中心（ノーツ中心＝判定ライン上のレーン中心）を単一の発生点とし、
   閃光→衝撃波リング（easeOutCubic・真円）→ストリーク火花（減衰＋重力・
   短寿命）→短い光柱の4層。技法出典（コード流用なし）:
   - 閃光＋火花＋衝撃波リングの多層バースト／プール再利用
     https://www.shanebrumback.com/tutorials/particle-system-3d-blast-effect.html
   - 加算合成パーティクル＋衝撃波リング＋色の階層
     https://threejsdemos.com/demos/particles/fireworks
   - レセプター発光＋判定別フィードバック（音ゲー事例）
     https://github.com/claracmy/osu-mania */
function spawnSparks(lane, res) {
  var x = laneCenterX(lane, judgeY()), y = judgeY();
  var lw = laneWidthAt(y);
  var perfect = res === 'PERFECT';
  /* 1) 閃光：発生点の芯。90msで消えるので次のノーツを隠さない */
  flashes.push({ x: x, y: y, life: 0, max: perfect ? 0.13 : 0.10, r: Math.min(lw * (perfect ? 0.62 : 0.48), 72), col: perfect ? '#ffd94d' : LANE_COLORS[lane], a0: perfect ? 0.85 : 0.6 });
  if (flashes.length > 10) flashes.shift();
  /* 2) 衝撃波リング：真円・easeOutCubic。横画面の巨大レーンでも広がりすぎないよう上限付き */
  rings.push({ x: x, y: y, life: 0, delay: 0, max: 0.30, maxR: Math.min(lw * (perfect ? 0.78 : 0.60), 84), w: perfect ? 4 : 3, col: LANE_COLORS[lane], a0: 0.95 });
  if (perfect) rings.push({ x: x, y: y, life: 0, delay: 0.06, max: 0.34, maxR: Math.min(lw * 0.98, 104), w: 2.5, col: '#ffffff', a0: 0.8 });
  if (rings.length > 14) rings.splice(0, rings.length - 14);
  /* 3) ストリーク火花：判定中心から上半球へ。減衰で止まり短寿命で残留しない */
  var n = perfect ? 22 : (res === 'GREAT' ? 14 : 9);
  for (var i = 0; i < n; i++) {
    var a = -Math.PI / 2 + (Math.random() - 0.5) * 2.3;
    var sp = 170 + Math.random() * 310;
    var col = (perfect && i % 3 === 0) ? '#ffd94d' : (i % 4 === 0 ? '#ffffff' : LANE_COLORS[lane]);
    sparks.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: 0.26 + Math.random() * 0.20, col: col, size: 2.0 + Math.random() * 1.8 });
  }
  if (sparks.length > 260) sparks.splice(0, sparks.length - 260);
  /* 4) 光柱：短く薄く。3D時はノーツの背後の面で描く（drawFx / sr3dRender） */
  pillars.push({ lane: lane, life: 0, col: LANE_COLORS[lane] });
  if (pillars.length > 8) pillars.shift();
  if (perfect) { /* 星屑バースト */
    for (var j = 0; j < 8; j++) {
      var a2 = Math.random() * 6.28, sp2 = 70 + Math.random() * 200;
      starFx.push({ x: x, y: y - 4, vx: Math.cos(a2) * sp2, vy: Math.sin(a2) * sp2 - 110, life: 0, max: 0.42 + Math.random() * 0.22, rot: Math.random() * 3.14, vr: (Math.random() - 0.5) * 9, size: 4.5 + Math.random() * 5.5, col: j % 2 ? '#ffd94d' : '#ffffff' });
    }
    if (starFx.length > 90) starFx.splice(0, starFx.length - 90);
  }
}
/* 空タップ：判定に届かなくても「触れた」ことは小さな波紋で返す（無反応にしない） */
function spawnTapRipple(lane) {
  var x = laneCenterX(lane, judgeY()), y = judgeY(), lw = laneWidthAt(y);
  rings.push({ x: x, y: y, life: 0, delay: 0, max: 0.24, maxR: lw * 0.36, w: 2, col: LANE_COLORS[lane], a0: 0.45 });
  if (rings.length > 14) rings.splice(0, rings.length - 14);
  flashes.push({ x: x, y: y, life: 0, max: 0.09, r: lw * 0.30, col: LANE_COLORS[lane], a0: 0.35 });
  if (flashes.length > 10) flashes.shift();
}
/* MISS：灰色の破片が下へ落ちるだけ。光柱・閃光は出さずヒットと混同させない */
function spawnMissFx(lane) {
  var x = laneCenterX(lane, judgeY()), y = judgeY();
  for (var i = 0; i < 7; i++) {
    sparks.push({ x: x + (Math.random() - 0.5) * laneWidthAt(y) * 0.5, y: y, vx: (Math.random() - 0.5) * 90, vy: 30 + Math.random() * 80, life: 0, max: 0.32 + Math.random() * 0.15, col: '#8f8fa8', size: 1.8 + Math.random() * 1.2, miss: true });
  }
  if (sparks.length > 260) sparks.splice(0, sparks.length - 260);
}

/* ---------------- 入力と判定 ---------------- */
function nearestInLane(lane, types, jt) {
  var J = DIFFS[selDiff].judge;
  var best = null, bestAbs = Infinity;
  for (var i = 0; i < chart.length; i++) {
    var nt = chart[i];
    if (nt.t - jt > J.good) break;
    if (nt.state !== 'wait' || nt.lane !== lane) continue;
    if (types.indexOf(nt.type) < 0) continue;
    var a = Math.abs(nt.t - jt);
    if (a <= J.good && a < bestAbs) { best = nt; bestAbs = a; }
  }
  return best;
}
/* 判定は「入力が実際に起きた瞬間の曲時刻 jt」で行う。jt 省略時は現在の songTime。
   以前は描画フレーム更新後の songTime で判定していたため、タッチがフレーム間に
   落ちると最大1フレーム分（60fpsで約17ms）古い時計で判定され、系統的な
   遅れ＋ばらつきが混入していた。呼び出し側は event.timeStamp から逆算した
   songTimeAt() を渡すこと（実機FB「判定がまだ少しおかしい」への対策） */
function pressLane(lane, jtRaw) {
  laneFlash[lane] = Math.max(laneFlash[lane], 0.55);
  if (!playing || paused || curPlayOpts.auto) return; /* ポーズ中／オートプレイ中は入力を判定に使わない */
  ensureAudio();
  laneTapSound(lane);
  if (songTime < 0) return;
  var jt = effJudgeTime(typeof jtRaw === 'number' ? jtRaw : songTime);
  var nt = nearestInLane(lane, ['tap', 'long'], jt);
  if (!nt) { spawnTapRipple(lane); return; } /* 空タップも小さく反応させる */
  lastJudgeDt = nt.t - jt; /* テスト用：直近の判定ズレ（秒） */
  var res = judgeFor(nt.t - jt, selDiff);
  if (!res) return;
  recordJudgeDt(res, nt.t - jt); /* FAST/LATE 集計（ロングは頭の判定で記録） */
  if (nt.type === 'tap') { nt.state = 'done'; applyJudge(nt, res); }
  else { nt.state = 'holding'; nt.headRes = res; nt.unheld = 0; spawnSparks(lane, res); }
}
function worseJudge(a, b) { return JUDGE_FACTOR[a] <= JUDGE_FACTOR[b] ? a : b; }
/* レーンの押下を1つ終わらせる共通処理。
   interrupted=false（pointerup／keyup＝本人が離した）: 仮想保持は残さない。
   interrupted=true（pointercancel／lostpointercapture＝追跡の途絶）: 指が画面に
   残っていることがあるため、押下数が0になったレーンに1秒の仮想保持を残す */
function laneHoldEnd(lane, interrupted) {
  heldLane[lane] = Math.max(0, heldLane[lane] - 1);
  if (!interrupted) virtHoldUntil[lane] = 0;
  else if (heldLane[lane] === 0) virtHoldUntil[lane] = songTime + 1.0;
}
/* ロング終端のリリース判定：終端のタイミングで離すのが正解。
   窓（タップ判定窓と同じ幅）の中で離せば、頭の判定と離し判定の悪い方で確定。
   窓より前なら何もしない（猶予内の再押下で継続、超えたら updateLongs が切断）。
   窓を過ぎてから離した場合も、終端の瞬間まで押し続けていたのなら保持成功として
   確定する（プロセカ／ガルパの作法：終端まで保持すればロングは完走する。
   「押しているのに切れる」不具合の主因だったため、押し続けを終端MISSにはしない）。 */
function releaseLane(lane, jtRaw) {
  if (!playing) return;
  if (heldLane[lane] > 0) return; /* まだ他の指/キーがそのレーンを押している */
  var J = DIFFS[selDiff].judge;
  var jt = effJudgeTime(typeof jtRaw === 'number' ? jtRaw : songTime);
  for (var i = 0; i < chart.length; i++) {
    var nt = chart[i];
    if (nt.type !== 'long' || nt.state !== 'holding' || nt.lane !== lane) continue;
    var tailT = nt.t + nt.lenSec;
    if (jt >= tailT - J.good && jt <= tailT + J.good) {
      var rel = judgeFor(jt - tailT, selDiff) || 'GOOD';
      nt.state = 'done';
      applyJudge(nt, worseJudge(nt.headRes || 'GOOD', rel));
    } else if (jt > tailT + J.good) {
      /* 終端を過ぎてからのリリース＝終端まで保持していた証拠。保持成功として
         頭の判定で確定する（フレーム側の完走処理より先に離しイベントが届いた場合） */
      nt.state = 'done';
      applyJudge(nt, nt.headRes || 'GOOD');
    }
  }
}
function flickAttempt(dir, prefLane, jtRaw) {
  /* 方向指定は廃止：dir 引数は呼び出し互換のために受けるだけで、判定には使わない。
     どの方向へのフリック（スワイプ／矢印キー）でも、最も近いフリックノーツに当たる */
  if (!playing || paused || curPlayOpts.auto || songTime < 0) return;
  var J = DIFFS[selDiff].judge;
  var jt = effJudgeTime(typeof jtRaw === 'number' ? jtRaw : songTime);
  var best = null, bestAbs = Infinity;
  for (var i = 0; i < chart.length; i++) {
    var nt = chart[i];
    if (nt.t - jt > J.good) break;
    if (nt.state !== 'wait' || nt.type !== 'flick') continue;
    var a = Math.abs(nt.t - jt);
    if (prefLane !== null && prefLane !== undefined && nt.lane !== prefLane) a += 0.001; /* スワイプ開始レーンのノーツを優先 */
    if (Math.abs(nt.t - jt) <= J.good && a < bestAbs) { best = nt; bestAbs = a; }
  }
  if (!best) return;
  var res = judgeFor(best.t - jt, selDiff);
  if (!res) return;
  recordJudgeDt(res, best.t - jt); /* FAST/LATE 集計 */
  best.state = 'done';
  flickSound();
  applyJudge(best, res);
}
function sweepMiss() {
  if (!playing || songTime < 0) return;
  if (window.__pwSpectating) return; /* v247: 観戦はホスト判定列で進む */
  var J = DIFFS[selDiff].judge;
  for (var i = 0; i < chart.length; i++) {
    var nt = chart[i];
    if (nt.t - songTime > J.good) break;
    if (nt.state === 'wait' && songTime - nt.t > J.good) { nt.state = 'missed'; applyJudge(nt, 'MISS'); }
  }
}
function updateLongs(dtF) {
  if (!playing) return;
  var J = DIFFS[selDiff].judge;
  for (var i = 0; i < chart.length; i++) {
    var nt = chart[i];
    if (nt.type !== 'long') continue;
    if (nt.state === 'holding') {
      var tailT = nt.t + nt.lenSec;
      /* 保持中かどうか：実際の押下に加え、追跡が途絶えた直後の仮想保持の
         期限内も「押している」として扱う（本人が離したわけではないため） */
      var laneHeld = heldLane[nt.lane] > 0 || curPlayOpts.auto || songTime < virtHoldUntil[nt.lane];
      /* 終端の瞬間まで押し続けていたら保持成功として頭の判定で完走する
         （プロセカ／ガルパの作法。「押しているのに切れる」不具合の主因対策で、
         押し続けを終端MISSにはしない）。離していた場合は従来どおり終端MISS */
      if (songTime >= tailT + J.good) {
        if (laneHeld) { nt.state = 'done'; applyJudge(nt, nt.headRes || 'GOOD'); }
        else { nt.state = 'broken'; applyJudge(nt, 'MISS'); }
        continue;
      }
      if (laneHeld) {
        nt.unheld = 0;
        /* 保持中の火花は毎秒一定数（旧版は50%/フレームでfps依存だった） */
        nt.fxAcc = (nt.fxAcc || 0) + dtF * 26;
        while (nt.fxAcc >= 1) {
          nt.fxAcc -= 1;
          var x = laneCenterX(nt.lane, judgeY());
          sparks.push({ x: x + (Math.random() - 0.5) * 16, y: judgeY(), vx: (Math.random() - 0.5) * 70, vy: -150 - Math.random() * 140, life: 0, max: 0.30, col: LANE_COLORS[nt.lane], size: 1.9 });
        }
        if (sparks.length > 260) sparks.splice(0, sparks.length - 260);
      } else {
        nt.unheld += dtF;
        /* 猶予0.20秒：本当に離した場合の切断までの猶予（猶予内の再押下で unheld は
           リセットされる）。pointercancel 等の途絶は仮想保持（1秒）が先に効くので、
           ここに来るのは仮想保持も切れた後か、本人が離した場合だけ */
        if (nt.unheld > 0.20) { nt.state = 'broken'; applyJudge(nt, 'MISS'); }
      }
    }
  }
}
function updateFever() {
  if (!fever && gauge >= FEVER_ON) { fever = true; milestone = { n: 'FEVER', t0: performance.now() }; }
  else if (fever && gauge < FEVER_OFF) fever = false;
}

/* ポインター入力（タッチ／マウス共通） */
/* 長押しコールアウト／コンテキストメニューを抑止する（iOS でロングノーツ保持中に
   「コピー」等のポップアップが出て演奏の邪魔にならないように。CSS の
   -webkit-touch-callout:none / user-select:none と対で効かせる） */
document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
var pointers = {};
var stageWrap = $('stageWrap');
stageWrap.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  /* ポインターキャプチャ：指がステージの外へ出ても move/up/cancel が必ずここへ
     届くようにする（暗黙キャプチャの無いマウス等で pointerup を取りこぼし、
     押下状態が残留するのを防ぐ。タッチの暗黙キャプチャとも競合しない）。
     対象はキャンバス上の演奏タッチだけにする：リザルトパネル等のボタン上で
     キャプチャすると click の宛先が stageWrap に移り、ボタンが反応しなくなるため */
  if (e.target === cv) { try { stageWrap.setPointerCapture(e.pointerId); } catch (err) {} }
  var r = stageWrap.getBoundingClientRect();
  var x = e.clientX - r.left, y = e.clientY - r.top;
  var lane = laneFromX(x); /* レーンは判定バーの並び（レーン列）で決める */
  var jt = songTimeAt(e.timeStamp); /* 実際に触れた瞬間の曲時刻で判定する */
  var pt = { lane: lane, x0: x, y0: y, flickDone: false, hold: false };
  pointers[e.pointerId] = pt;
  heldLane[lane]++;
  virtHoldUntil[lane] = 0; /* 実際の押下があれば仮想保持は不要 */
  pressLane(lane, jt);
  /* この押下でロングの保持が始まった指は「保持中の指」として記録する。
     保持中の指のわずかな移動（ドリフト）がフリック判定を暴発させ、保持中の
     指でフリックノーツを誤って消費する干渉を防ぐ（pointermove 側で参照） */
  for (var i = 0; i < chart.length; i++) {
    var n2 = chart[i];
    if (n2.t - jt > DIFFS[selDiff].judge.good) break;
    if (n2.type === 'long' && n2.state === 'holding' && n2.lane === lane) { pt.hold = true; break; }
  }
});
stageWrap.addEventListener('pointermove', function (e) {
  var pt = pointers[e.pointerId];
  if (!pt || pt.flickDone || pt.hold) return; /* 保持中の指はフリックを発動しない */
  var r = stageWrap.getBoundingClientRect();
  var dx = (e.clientX - r.left) - pt.x0, dy = (e.clientY - r.top) - pt.y0;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return;
  var dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  pt.flickDone = true;
  flickAttempt(dir, pt.lane, songTimeAt(e.timeStamp));
});
function pointerEnd(e) {
  var pt = pointers[e.pointerId];
  if (!pt) return;
  delete pointers[e.pointerId];
  /* pointerup＝本人が離した。pointercancel／lostpointercapture＝追跡の途絶
     （指は画面に残っていることがある）ので、仮想保持つきで終わらせる */
  laneHoldEnd(pt.lane, e.type !== 'pointerup');
  releaseLane(pt.lane, songTimeAt(e.timeStamp));
}
stageWrap.addEventListener('pointerup', pointerEnd);
stageWrap.addEventListener('pointercancel', pointerEnd);
stageWrap.addEventListener('lostpointercapture', pointerEnd); /* キャプチャ喪失時も確実に離し処理する（pointerEnd は二重呼び出し安全） */
/* Safari（特にホーム画面アプリ）対策：キャンバスへのタッチは Touch Events 側でも
   既定動作を止め、スクロール／ズームのジェスチャとしてタッチが奪われて
   pointercancel になるのを防ぐ（touch-action の効きが弱い環境への二重化）。
   対象はキャンバスだけ：ポーズ画面等のボタンは click が必要なため止めない */
stageWrap.addEventListener('touchstart', function (e) { if (e.target === cv) e.preventDefault(); }, { passive: false });
stageWrap.addEventListener('touchmove', function (e) { if (e.target === cv) e.preventDefault(); }, { passive: false });
window.PWInput?.onReset(() => { heldLane.fill(0); keyHeld={}; pointers={}; virtHoldUntil.fill(0); });
document.addEventListener('keydown', function (e) {
  if (window.PWInput?.blocked(e)) return;
  var tag = (document.activeElement && document.activeElement.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  var k = (e.key || '').toLowerCase();
  var li = LANE_KEYS.indexOf(k);
  if (li >= 0) {
    if (!e.repeat && !keyHeld[k]) { keyHeld[k] = true; heldLane[li]++; pressLane(li, songTimeAt(e.timeStamp)); }
    return;
  }
  if (k.indexOf('arrow') === 0) {
    e.preventDefault();
    if (!e.repeat) flickAttempt(k.replace('arrow', ''), null, songTimeAt(e.timeStamp));
  }
});
document.addEventListener('keyup', function (e) {
  var k = (e.key || '').toLowerCase();
  var li = LANE_KEYS.indexOf(k);
  if (li >= 0 && keyHeld[k]) { keyHeld[k] = false; laneHoldEnd(li, false); releaseLane(li, songTimeAt(e.timeStamp)); }
});
$('startBtn').addEventListener('click', function () { startSong(); });
$('quitBtn').addEventListener('click', function () {
  if (!playing) return;
  if (mode !== 'online') pauseGame(); /* 確認中は演奏を進めない（実質ポーズ扱い） */
  showQuitConfirm(false);
});
$('muteBtn').addEventListener('click', function () { ensureAudio(); setMuted(!muted); });
/* オプションシート（v119）：絶対配置で被せるだけなので、開閉しても
   一覧のスクロール位置やスタートボタンの位置は一切動かない */
function closeOptSheet() { var s = $('optSheet'); if (s) { s.classList.remove('open'); s.setAttribute('aria-hidden', 'true'); } }
$('optBtn').addEventListener('click', function () { var s = $('optSheet'); var open = s.classList.toggle('open'); s.setAttribute('aria-hidden', open ? 'false' : 'true'); });
$('optClose').addEventListener('click', closeOptSheet);
$('startBtn').addEventListener('click', closeOptSheet);
document.querySelectorAll('#modeSeg button').forEach(function (b) { b.addEventListener('click', closeOptSheet); });
setMuted(muted);

/* ---------------- ゲーム進行（フレーム単位） ---------------- */
/* オートプレイ：全ノーツを最高判定で自動処理する（タップ/フリックは時刻ちょうど、
   ロングは頭を押して終端まで保持し続ける扱い）。入力は判定に使わない */
function autoPlayStep() {
  if (!curPlayOpts.auto || songTime < 0) return;
  for (var i = 0; i < chart.length; i++) {
    var nt = chart[i];
    if (nt.t - songTime > 0.001) break;
    if (nt.state === 'wait' && songTime >= nt.t) {
      if (nt.type === 'long') { nt.state = 'holding'; nt.headRes = 'PERFECT'; nt.unheld = 0; recordJudgeDt('PERFECT', 0); spawnSparks(nt.lane, 'PERFECT'); }
      else { nt.state = 'done'; recordJudgeDt('PERFECT', 0); applyJudge(nt, 'PERFECT'); }
    }
  }
}
function stepGame(dtF) {
  if (!playing || !AC || paused) return; /* ポーズ中は時計を凍結する */
  if (timeOverride !== null) songTime = timeOverride;
  else if (curAudioActive && audioEl) {
    /* 実音源：時計は audio.currentTime。再生が始まるまではカウントダウン側で 0 に留める。
       currentTime はブラウザによって更新粒度が粗く（数百ms間隔のこともある）、
       そのまま使うとノーツが「止まっては飛ぶ」動きになり気持ち悪さの原因になる。
       値が変わった瞬間に同期し直し、変わらない間は壁時計で外挿して滑らかに進める */
    if (audioEndedFlag && curBuilt) songTime = curBuilt.data.duration + 1.0;
    else if (audioStartedFlag) {
      var act = audioEl.currentTime;
      /* 一時停止中・終了時・シーク直後は currentTime そのものに同期し、
         再生中で値が据え置きの間だけ壁時計で外挿する（止まったまま
         外挿し続けると時計が先行してしまうため、停止中は同期点を更新し続ける） */
      if (audioEl.paused || audioEl.ended || act !== audioClockCT) { audioClockCT = act; audioClockPerf = performance.now(); songTime = act; }
      else songTime = audioClockCT + (performance.now() - audioClockPerf) / 1000;
    }
    else songTime = Math.min(AC.currentTime - startCtx + playStartOffset, playStartOffset);
  }
  else songTime = AC.currentTime - startCtx + playStartOffset;
  if (timeOverride === null) { clockSyncPerf = performance.now(); clockSyncSong = songTime; } /* 入力イベント時刻→曲時刻の換算用 */
  autoPlayStep();
  sweepMiss();
  updateLongs(dtF);
  updateFever();
  /* 進行バーは width ではなく transform で伸ばす（width の毎フレーム変更は
     レイアウト再計算を誘発しうるため。見た目は同一） */
  var pf = progFillEl || (progFillEl = $('progFill'));
  if (pf && curBuilt) pf.style.transform = 'scaleX(' + clamp(songTime / curBuilt.data.duration, 0, 1) + ')';
  if (curBuilt && songTime > curBuilt.data.duration + 0.9) finishSong();
}

/* ---------------- HUD ---------------- */
var lastHud = {};
var progFillEl = null;
/* コンボ表示の「弾む」演出。従来は void el.offsetWidth で強制リフローを
   起こして CSS アニメーションを再起動しており、ヒットのたび（＝演奏中
   ずっと）にレイアウト計算が走ってヒッチの原因になっていた。
   Web Animations で同じキーフレームを再生し、リフローを起こさない */
function popComboEl(el) {
  el.classList.remove('pop');
  if (el.animate) {
    try { el.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' }); return; } catch (e) {}
  }
  void el.offsetWidth; el.classList.add('pop');
}
function updateHUD(force) {
  var sc = String(Math.floor(scoreF)), cb = combo >= 2 ? combo + ' コンボ' : '', gp = Math.round(gauge) + '%';
  if (force || lastHud.sc !== sc) { $('hudScore').textContent = sc.replace(/\B(?=(\d{3})+(?!\d))/g, ','); lastHud.sc = sc; }
  if (force || lastHud.cb !== cb) {
    var el = $('hudCombo'); el.textContent = cb; lastHud.cb = cb;
    if (cb) popComboEl(el);
  }
  if (force || lastHud.gp !== gp || lastHud.fv !== fever) {
    $('gaugeFill').style.width = gauge + '%';
    $('gaugePct').textContent = gp;
    $('gaugeWrap').classList.toggle('fever', fever);
    $('feverLbl').classList.toggle('hidden', !fever);
    lastHud.gp = gp; lastHud.fv = fever;
  }
  if (mode === 'online') {
    $('vsMeScore').textContent = Math.floor(scoreF).toLocaleString();
    $('vsMeCombo').textContent = combo >= 2 ? combo + 'コンボ' : '';
    $('vsMeGauge').style.width = gauge + '%';
  }
}

/* ---------------- 描画（Canvas） ---------------- */
function initBg(theme) {
  var arr = [];
  for (var i = 0; i < 20; i++) arr.push({ x: Math.random(), y: Math.random(), s: 0.4 + Math.random() * 1.1, ph: Math.random() * 6.28, sp: 0.008 + Math.random() * 0.03, glyph: Math.random() < 0.22, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 1.6 });
  return arr;
}
/* 4点の星（キラキラ）を中心 (x,y)・半径 r・回転 rot で描く */
function starPath(x, y, r, rot) {
  ctx.beginPath();
  for (var i = 0; i < 8; i++) {
    var ang = rot + i * Math.PI / 4;
    var rr = (i % 2 === 0) ? r : r * 0.34;
    var px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}
var lastFrame = performance.now();
function draw() {
  requestAnimationFrame(draw);
  var now = performance.now();
  var dt = Math.min(0.05, (now - lastFrame) / 1000); lastFrame = now;
  if (!CW) fitCanvas();
  stepGame(dt);
  for (var l = 0; l < 4; l++) laneFlash[l] = Math.max(0, laneFlash[l] - dt * 4.5);
  drawScene(now / 1000, dt);
}
function roundRectPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
/* サビ区間の見た目：背景を温かい金〜桃色に寄せて「サビに入った」と分かるようにする。
   大きな文字表示はしない。FEVER（スコア連動の虹色）とは別系統の穏やかな色づきにし、
   区間境界では chorusMix が滑らかに追従して切り替わる */
var chorusMix = 0, chorusCacheSong = null, chorusCacheRanges = [];
function chorusActiveNow() {
  if (!curSong) return false;
  if (chorusCacheSong !== curSong) { chorusCacheSong = curSong; chorusCacheRanges = chorusRangesSec(curSong, buildSongData(curSong)); }
  return inChorusRanges(chorusCacheRanges, songTime);
}
/* ジオメトリが静的なグラデーションはオブジェクトを使い回す（生成自体は
   軽くても、毎フレームの確保→破棄が GC を誘発する） */
function cachedGradSR(key, make) {
  if (!gradCacheSR) gradCacheSR = {};
  if (!gradCacheSR[key]) gradCacheSR[key] = make();
  return gradCacheSR[key];
}
function hexToRgbStr(hex) {
  return parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16);
}
/* 大きな放射グローは円盤スプライト（中心 alpha=1 → 外周 0）を焼いて
   drawImage で貼る。全画面の放射グラデーションフィルはソフト描画で
   特に重く、演奏中のフレーム落ちの主因になるため */
var glowSpriteCache = {};
function glowSprite(rgb) {
  if (rgb in glowSpriteCache) return glowSpriteCache[rgb];
  var sp = null;
  try {
    var S = 128;
    var c = document.createElement('canvas');
    if (c && typeof c.getContext === 'function') {
      c.width = S; c.height = S;
      var x = c.getContext('2d');
      if (x && typeof x.createRadialGradient === 'function') {
        var g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
        g.addColorStop(0, 'rgba(' + rgb + ',1)');
        g.addColorStop(1, 'rgba(' + rgb + ',0)');
        x.fillStyle = g; x.fillRect(0, 0, S, S);
        sp = c;
      }
    }
  } catch (e) { sp = null; }
  if (Object.keys(glowSpriteCache).length > 16) glowSpriteCache = {};
  glowSpriteCache[rgb] = sp;
  return sp;
}
function drawGlow(cx, cy, rx, ry, rgb, alpha) {
  var sp = glowSprite(rgb);
  if (sp) {
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(sp, cx - rx, cy - ry, rx * 2, ry * 2);
    ctx.restore();
    return;
  }
  var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
  g.addColorStop(0, 'rgba(' + rgb + ',' + clamp(alpha, 0, 1) + ')');
  g.addColorStop(1, 'rgba(' + rgb + ',0)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
}
function drawScene(t, dt) {
  /* 3D表示：レーン奥行き・ノーツ・星空ステージはThree.jsが描き、2Dキャンバスは
     判定バー／判定ライン（形は従来どおり）・判定ポップ・火花だけの透明オーバーレイ。
     判定・同期・入力は一切変えず、切替しても曲・状態はそのまま続く */
  if (sr3dActive()) {
    ctx.clearRect(0, 0, CW, CH);
    if (pwSkin3dDirty) pwSkinApply3D();
    sr3dRender(t, dt);
    drawJudgeBar(t);
    drawFx(t, dt);
    drawJudgePop(t);
    if (playing && songTime < 0) {
      var n3 = Math.ceil(-songTime);
      var frac3 = 1 - ((-songTime) % 1);
      ctx.save();
      ctx.globalAlpha = clamp(frac3 * 1.6, 0, 1);
      ctx.font = '900 ' + Math.round(74 * (0.8 + 0.3 * frac3)) + 'px sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(0,0,0,.6)';
      ctx.strokeText(String(n3), CW / 2, CH / 2 + 24);
      ctx.fillStyle = '#ffd94d'; ctx.fillText(String(n3), CW / 2, CH / 2 + 24);
      ctx.restore();
    }
    if (!playing && !chart.length) {
      ctx.save();
      ctx.font = '900 20px sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(253,250,255,.9)';
      ctx.fillText('曲を選んで演奏スタート！', CW / 2, CH * 0.44);
      ctx.font = '600 13px sans-serif'; ctx.fillStyle = 'rgba(253,250,255,.55)';
      ctx.fillText('落ちてくるノーツを判定ラインで叩こう', CW / 2, CH * 0.44 + 24);
      ctx.restore();
    }
    return;
  }
  var theme = curSong ? curSong.theme : 'pop';
  /* 背景は「背景dim＋レーン不透明」の作法（プロセカの背景の明るさ↓／
     レーンの不透明度↑、osu!のbackground dim 80〜100%相当）でほぼ無地の
     暗色に落とし、レーンとノーツだけが際立つ明度差を作る。
     テーマ色はごく薄い色味としてだけ残す（2026-12-12 背景整理） */
  var g = cachedGradSR('bg:' + theme, function () {
    var gr = ctx.createLinearGradient(0, 0, 0, CH);
    if (theme === 'rock') { gr.addColorStop(0, '#070204'); gr.addColorStop(0.6, '#0d0308'); gr.addColorStop(1, '#12040a'); }
    else if (theme === 'electro') { gr.addColorStop(0, '#030214'); gr.addColorStop(0.6, '#06041e'); gr.addColorStop(1, '#09052a'); }
    else { gr.addColorStop(0, '#05031a'); gr.addColorStop(0.6, '#0a0624'); gr.addColorStop(1, '#0e0830'); }
    return gr;
  });
  ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
  drawBackdrop(theme, t, dt);
  pwSkinBackdrop(t);
  /* サビの色づき（背景の上に薄く重ねる。ノーツやレーンの視認性は保つ） */
  var cTgt = (playing && chorusActiveNow()) ? 1 : 0;
  chorusMix += (cTgt - chorusMix) * Math.min(1, (dt || 0.016) * 2.5);
  if (Math.abs(cTgt - chorusMix) < 0.02) chorusMix = cTgt;
  if (chorusMix > 0.01) {
    var cg2 = cachedGradSR('chorus', function () {
      var gr2 = ctx.createLinearGradient(0, 0, 0, CH);
      gr2.addColorStop(0, 'rgba(255,166,66,0.05)');
      gr2.addColorStop(0.55, 'rgba(255,93,143,0.025)');
      gr2.addColorStop(1, 'rgba(255,166,66,0.035)');
      return gr2;
    });
    ctx.save();
    ctx.globalAlpha = chorusMix;
    ctx.fillStyle = cg2; ctx.fillRect(0, 0, CW, CH);
    ctx.restore();
  }
  /* ビートに合わせた奥のグロー（放射フィル→円盤スプライト） */
  if (playing && curSong) {
    var beat = 60 / curSong.bpm;
    var bp = 1 - ((songTime % beat) / beat);
    if (songTime >= 0) {
      drawGlow(CW / 2, judgeY(), CW * 0.75, CW * 0.75, fever ? '255,120,80' : '150,110,255', 0.07 * bp + (fever ? 0.05 : 0));
    }
  }
  drawJacketPanel(t);
  drawField(t);
  drawNotes(t);
  drawFx(t, dt);
  drawJudgePop(t);
  /* カウントダウン */
  if (playing && songTime < 0) {
    var n = Math.ceil(-songTime);
    var frac = 1 - ((-songTime) % 1);
    ctx.save();
    ctx.globalAlpha = clamp(frac * 1.6, 0, 1);
    ctx.font = '900 ' + Math.round(74 * (0.8 + 0.3 * frac)) + 'px sans-serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(0,0,0,.6)';
    ctx.strokeText(String(n), CW / 2, CH / 2 + 24);
    ctx.fillStyle = '#ffd94d'; ctx.fillText(String(n), CW / 2, CH / 2 + 24);
    ctx.restore();
  }
  if (!playing && !chart.length) {
    ctx.save();
    ctx.font = '900 20px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(253,250,255,.9)';
    ctx.fillText('曲を選んで演奏スタート！', CW / 2, CH * 0.44);
    ctx.font = '600 13px sans-serif'; ctx.fillStyle = 'rgba(253,250,255,.55)';
    ctx.fillText('落ちてくるノーツを判定ラインで叩こう', CW / 2, CH * 0.44 + 24);
    ctx.restore();
  }
}
function drawBackdrop(theme, t, dt) {
  if (!bgParts.length) bgParts = initBg(theme);
  var i, q;
  var sg = curSong || songById(selSong);
  /* 星雲：曲色の大きな柔らかいグローがゆっくり漂う（明度は控えめに） */
  var nebCols = [sg.jcol[0], sg.jcol[1], theme === 'rock' ? '#f59e0b' : '#7c5cff'];
  for (i = 0; i < 3; i++) {
    var nx = CW * (0.5 + 0.42 * Math.sin(t * 0.11 + i * 2.1));
    var ny = CH * (0.24 + 0.2 * Math.cos(t * 0.09 + i * 1.7));
    var nr = CW * (0.55 + 0.1 * Math.sin(t * 0.13 + i));
    drawGlow(nx, ny, nr, nr, hexToRgbStr(nebCols[i]), 0.04); /* 全画面の放射フィル×3は重いためスプライト化 */
  }
  if (theme === 'rock') {
    for (i = 0; i < 3; i++) { /* スポットライト */
      var bx = CW * (0.22 + i * 0.28), sway = Math.sin(t * 0.6 + i * 2.1) * 0.35;
      var grad = ctx.createLinearGradient(bx, 0, bx + sway * 120, CH);
      grad.addColorStop(0, 'rgba(255,120,80,.05)'); grad.addColorStop(1, 'rgba(255,120,80,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(bx - 7, 0); ctx.lineTo(bx + 7, 0); ctx.lineTo(bx + sway * 120 + 46, CH); ctx.lineTo(bx + sway * 120 - 46, CH); ctx.closePath(); ctx.fill();
    }
    /* 足元の炎のグロー */
    drawGlow(CW / 2, CH * 1.02, CW * 0.72, CW * 0.72, '255,110,50', 0.06);
    ctx.fillStyle = 'rgba(255,170,80,.32)';
    for (i = 0; i < bgParts.length; i++) {
      var p = bgParts[i];
      p.y -= p.sp * dt * 14; p.x += Math.sin(t * 2 + p.ph) * 0.0004;
      if (p.y < -0.03) { p.y = 1.03; p.x = Math.random(); }
      ctx.beginPath(); ctx.arc(p.x * CW, p.y * CH, 1.9 * p.s, 0, 6.29); ctx.fill();
    }
  } else if (theme === 'electro') {
    /* オーロラのリボン（上空をゆらめく光の帯） */
    for (var rb = 0; rb < 2; rb++) {
      ctx.beginPath();
      var baseY = CH * (0.10 + rb * 0.09);
      for (var sx = 0; sx <= 12; sx++) {
        var px2 = CW * sx / 12;
        var py2 = baseY + Math.sin(t * 0.7 + sx * 0.8 + rb * 1.9) * 13 + Math.sin(t * 0.31 + sx * 0.35) * 8;
        if (sx === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
      }
      ctx.strokeStyle = rb === 0 ? 'rgba(94,234,212,.032)' : 'rgba(192,132,252,.026)';
      ctx.lineWidth = 15 - rb * 5; ctx.lineCap = 'round'; ctx.stroke();
    }
    /* 地平線グリッド */
    ctx.strokeStyle = 'rgba(90,200,255,.045)'; ctx.lineWidth = 1;
    var hz = judgeY() + 26;
    for (i = 0; i < 6; i++) { var gy = hz + i * i * 3.2; ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(CW, gy); ctx.stroke(); }
    for (i = -6; i <= 6; i++) { ctx.beginPath(); ctx.moveTo(CW / 2 + i * 16, hz); ctx.lineTo(CW / 2 + i * 74, CH); ctx.stroke(); }
    for (i = 0; i < bgParts.length; i++) {
      var p = bgParts[i];
      p.y -= p.sp * dt * 5;
      if (p.y < -0.03) { p.y = 1.03; p.x = Math.random(); }
      var tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.4 + p.ph));
      ctx.globalAlpha = tw * 0.30;
      ctx.fillStyle = '#a5f3fc';
      if (p.glyph) ctx.fillRect(p.x * CW - 1.6 * p.s, p.y * CH - 1.6 * p.s, 3.2 * p.s, 3.2 * p.s); /* データビット */
      else { ctx.beginPath(); ctx.arc(p.x * CW, p.y * CH, 1.8 * p.s, 0, 6.29); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
  } else if (theme === 'wa') {
    /* 月 */
    var mg = ctx.createRadialGradient(CW * 0.8, CH * 0.13, 4, CW * 0.8, CH * 0.13, 66);
    mg.addColorStop(0, 'rgba(255,244,214,.16)'); mg.addColorStop(0.35, 'rgba(255,244,214,.05)'); mg.addColorStop(1, 'rgba(255,244,214,0)');
    ctx.fillStyle = mg; ctx.fillRect(0, 0, CW, CH);
    ctx.fillStyle = 'rgba(255,248,225,.42)';
    ctx.beginPath(); ctx.arc(CW * 0.8, CH * 0.13, 21, 0, 6.29); ctx.fill();
    /* 桜の花びら：回転しながらひらひら落ちる */
    var petCols = ['#ffd7e8', '#ffb7d5', '#fff0f6'];
    for (i = 0; i < bgParts.length; i++) {
      var p = bgParts[i];
      p.y += p.sp * dt * 5.2; p.x += Math.sin(t * 1.1 + p.ph) * 0.0009 + 0.00022; p.rot += p.vr * dt;
      if (p.y > 1.04) { p.y = -0.04; p.x = Math.random(); }
      if (p.x > 1.05) p.x = -0.05;
      var px = p.x * CW, py = p.y * CH, r = 4.6 * p.s + 2;
      ctx.save();
      ctx.translate(px, py); ctx.rotate(p.rot);
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = petCols[Math.floor(p.ph * 10) % 3];
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(r * 0.95, -r * 0.25, 0, r);
      ctx.quadraticCurveTo(-r * 0.95, -r * 0.25, 0, -r);
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  } else { /* pop / idol：星屑と音符が舞う */
    for (i = 0; i < bgParts.length; i++) {
      var p = bgParts[i];
      p.y -= p.sp * dt * 6; p.x += Math.sin(t * 0.8 + p.ph) * 0.00035;
      if (p.y < -0.04) { p.y = 1.04; p.x = Math.random(); }
      var tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.8 + p.ph));
      if (p.glyph) {
        ctx.globalAlpha = tw * 0.18;
        ctx.fillStyle = theme === 'idol' ? '#ffc7dd' : '#ffd9ec';
        ctx.font = Math.round(15 * p.s + 6) + 'px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(p.ph > 3.4 && theme === 'idol' ? '♥' : '♪', p.x * CW, p.y * CH);
        ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = tw * 0.40;
        ctx.fillStyle = '#fff';
        var r = 1.7 * p.s;
        ctx.beginPath();
        ctx.moveTo(p.x * CW, p.y * CH - r * 2);
        ctx.quadraticCurveTo(p.x * CW, p.y * CH, p.x * CW + r * 2, p.y * CH);
        ctx.quadraticCurveTo(p.x * CW, p.y * CH, p.x * CW, p.y * CH + r * 2);
        ctx.quadraticCurveTo(p.x * CW, p.y * CH, p.x * CW - r * 2, p.y * CH);
        ctx.quadraticCurveTo(p.x * CW, p.y * CH, p.x * CW, p.y * CH - r * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }
  /* 流れ星（rock以外・たまに） */
  if (theme !== 'rock' && shootStars.length < 1 && Math.random() < dt * 0.05) {
    shootStars.push({ x: CW * (0.15 + Math.random() * 0.6), y: CH * Math.random() * 0.22, life: 0, max: 0.75, vx: -(150 + Math.random() * 130), vy: 95 + Math.random() * 60 });
  }
  var ssn = 0;
  for (i = 0; i < shootStars.length; i++) {
    var s = shootStars[i];
    s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.life >= s.max) continue;
    shootStars[ssn++] = s;
    var a = Math.sin(Math.PI * clamp(s.life / s.max, 0, 1)) * 0.35;
    var tail = 0.16;
    var sgr = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * tail, s.y - s.vy * tail);
    sgr.addColorStop(0, 'rgba(255,255,255,' + a + ')'); sgr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = sgr; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * tail, s.y - s.vy * tail); ctx.stroke();
  }
  shootStars.length = ssn;
}
/* 背景中央のジャケットパネル（オリジナルグラデーション＋絵文字）。
   レーンの消失点付近に置き、ノーツがその手前を落ちてくる構図にする */
function drawJacketPanel(t) {
  var s = songById(selSong);
  var pw = CW * 0.56, ph = judgeY() * 0.44;
  var px = (CW - pw) / 2, py = 2;
  ctx.save();
  /* パネル背後のグロー（曲色。放射フィルはスプライトで代替） */
  ctx.save();
  ctx.beginPath(); ctx.rect(px - pw * 0.3, py - 10, pw * 1.6, ph + 20); ctx.clip();
  drawGlow(CW / 2, py + ph / 2, pw * 0.85, pw * 0.85, hexToRgbStr(s.jcol[0]), 0.08);
  ctx.restore();
  var g = cachedGradSR('jacket:' + s.id, function () {
    var gr = ctx.createLinearGradient(px, py, px + pw, py + ph);
    gr.addColorStop(0, s.jcol[0]); gr.addColorStop(1, s.jcol[1]);
    return gr;
  });
  /* 遠方のノーツはこのパネルの手前を落ちてくる。パネルが明るく大きいと
     小さな遠方ノーツ（特にロングの尾側）が紛れて見えなくなるため、
     不透明度と高さを抑え、ノーツ側のコントラストを優先する */
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = g;
  roundRectPath(px, py, pw, ph, 12); ctx.fill();
  /* パネル内部：✦のモチーフ格子＋流れる光沢（クリップ内） */
  ctx.save();
  roundRectPath(px, py, pw, ph, 12); ctx.clip();
  ctx.globalAlpha = 0.05; ctx.fillStyle = '#fff';
  var gap = 26, drift = (t * 7) % gap;
  for (var gx = px - gap + drift; gx < px + pw + gap; gx += gap) {
    for (var gy = py - gap + ((gx / gap) % 2) * gap * 0.5; gy < py + ph + gap; gy += gap) {
      starPath(gx, gy, 3.4, t * 0.6 + gx * 0.05); ctx.fill();
    }
  }
  var swx = px - pw * 0.4 + ((t * 0.55) % 1.6) * pw;
  var swg = ctx.createLinearGradient(swx, py, swx + pw * 0.34, py + ph);
  swg.addColorStop(0, 'rgba(255,255,255,0)'); swg.addColorStop(0.5, 'rgba(255,255,255,.08)'); swg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = 1; ctx.fillStyle = swg;
  ctx.fillRect(px, py, pw, ph);
  ctx.restore();
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,255,255,.18)';
  roundRectPath(px, py, pw, ph, 12); ctx.stroke();
  ctx.globalAlpha = 0.15;
  ctx.font = Math.round(pw * 0.34) + 'px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(s.emo, CW / 2, py + ph * 0.52);
  ctx.globalAlpha = 0.17 + 0.04 * Math.sin(t * 2.2);
  ctx.font = '900 ' + Math.round(13 + pw * 0.012) + 'px sans-serif';
  ctx.fillStyle = '#fff';
  ctx.fillText(s.title, CW / 2, py + ph * 0.78);
  ctx.restore();
}
function drawField(t) {
  var topY = fieldTopY(), jy = judgeY();
  var botY = jy + JUDGE_BAR_H; /* レーン面は判定バーの下端で終わる */
  var hwT = halfWAt(topY), hwB = halfWAt(botY);
  var cx = CW / 2;
  /* レーン面（台形）：ほぼ無地の暗色で不透明にし、ノーツ直下だけを
     暗く保つ「コントラスト回廊」にする。背後のジャケットパネルの
     明るさ・文字が透けて遠方ノーツの視認を邪魔しない */
  var lg = cachedGradSR('laneSurf', function () {
    var gr = ctx.createLinearGradient(0, topY, 0, botY);
    gr.addColorStop(0, 'rgba(5,3,16,.99)');
    gr.addColorStop(0.75, 'rgba(9,6,28,.98)');
    gr.addColorStop(1, 'rgba(15,9,40,.98)');
    return gr;
  });
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.moveTo(cx - hwT, topY); ctx.lineTo(cx + hwT, topY);
  ctx.lineTo(cx + hwB, botY); ctx.lineTo(cx - hwB, botY);
  ctx.closePath(); ctx.fill();
  /* レーンごとの色味とヒット時のフラッシュ */
  for (var l = 0; l < 4; l++) {
    var x0t = cx + (l - 2) * (hwT * 2 / 4), x1t = cx + (l - 1) * (hwT * 2 / 4);
    var x0b = cx + (l - 2) * (hwB * 2 / 4), x1b = cx + (l - 1) * (hwB * 2 / 4);
    ctx.fillStyle = hexA(LANE_COLORS[l], 0.030 + laneFlash[l] * 0.34);
    ctx.beginPath();
    ctx.moveTo(x0t, topY); ctx.lineTo(x1t, topY); ctx.lineTo(x1b, botY); ctx.lineTo(x0b, botY);
    ctx.closePath(); ctx.fill();
  }
  /* FEVER 時はレーン面全体が虹色に色づく */
  if (fever) {
    ctx.fillStyle = 'hsla(' + ((t * 90) % 360) + ',95%,62%,.045)';
    ctx.beginPath();
    ctx.moveTo(cx - hwT, topY); ctx.lineTo(cx + hwT, topY);
    ctx.lineTo(cx + hwB, botY); ctx.lineTo(cx - hwB, botY);
    ctx.closePath(); ctx.fill();
  }
  /* 消失点のグロー（奥がほんのり光って奥行きを強調） */
  var vg = cachedGradSR('vanish', function () {
    var gr = ctx.createRadialGradient(cx, topY + 4, 2, cx, topY + 4, CW * 0.34);
    gr.addColorStop(0, 'rgba(210,200,255,.07)'); gr.addColorStop(1, 'rgba(210,200,255,0)');
    return gr;
  });
  ctx.fillStyle = vg; ctx.fillRect(cx - CW * 0.34, topY, CW * 0.68, CW * 0.34);
  /* 外側レールのネオン発光（太い淡い光＋細い芯の二重描き） */
  for (var d = 0; d <= 4; d += 4) {
    var xt = cx + (d - 2) * (hwT * 2 / 4), xb = cx + (d - 2) * (hwB * 2 / 4);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(150,170,255,.20)'; ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.moveTo(xt, topY); ctx.lineTo(xb, botY); ctx.stroke();
    ctx.strokeStyle = 'rgba(225,232,255,.8)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(xt, topY); ctx.lineTo(xb, botY); ctx.stroke();
  }
  pwSkinRails(topY, botY, hwT, hwB, cx);
  /* 仕切り線（グロー。グラデーションは5本共通で使い回す） */
  ctx.lineWidth = 1.6;
  var dg = cachedGradSR('divider', function () {
    var gr = ctx.createLinearGradient(0, topY, 0, botY);
    gr.addColorStop(0, 'rgba(160,170,255,.05)');
    gr.addColorStop(0.8, 'rgba(190,200,255,.30)');
    gr.addColorStop(1, 'rgba(220,230,255,.62)');
    return gr;
  });
  for (var d = 0; d <= 4; d++) {
    var xt = cx + (d - 2) * (hwT * 2 / 4), xb = cx + (d - 2) * (hwB * 2 / 4);
    ctx.strokeStyle = dg;
    ctx.beginPath(); ctx.moveTo(xt, topY); ctx.lineTo(xb, botY); ctx.stroke();
  }
  /* 横の流れ線：透視に沿って奥から手前へ流れる光のライン（手前ほど明るく太く） */
  if (playing && songTime >= 0) {
    var ap = approachSec();
    var seg = ap / 6;
    for (var sIdx = 0; sIdx < 6; sIdx++) {
      var tt = Math.ceil(songTime / seg) * seg + sIdx * seg;
      var yy = noteY(tt);
      if (yy < topY || yy > jy) continue;
      var dk = depthFromY(yy);
      ctx.strokeStyle = 'rgba(190,205,255,' + (0.025 + 0.085 * dk) + ')';
      ctx.lineWidth = 1 + 1.1 * dk;
      var hw = halfWAt(yy);
      ctx.beginPath(); ctx.moveTo(cx - hw, yy); ctx.lineTo(cx + hw, yy); ctx.stroke();
    }
  }
  /* 判定バーはレーン幅いっぱいの1本の帯：描画は drawJudgeBar に一本化。
     ここでは後段（ダイヤ・光だまり）が使う pulse だけ用意する */
  var pulse = 0.72 + 0.28 * Math.sin(t * 4.2);
  drawJudgeBar(t);
  /* 両端のダイヤ */
  for (var sgn = -1; sgn <= 1; sgn += 2) {
    var dx = cx + sgn * (hwB + 10);
    ctx.save();
    ctx.translate(dx, jy); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = pwSkinCur ? pwSkinCur.accent : 'rgba(255,217,77,' + (0.55 + 0.45 * pulse) + ')';
    ctx.fillRect(-4.5, -4.5, 9, 9);
    ctx.restore();
  }
  /* 判定ラインの光だまり（床面ににじむ反射光。ヒットでレーン色が強まる）。
     グラデーション形状は静的なので最大 alpha で作って使い回し、
     強さは globalAlpha で調整する（alpha は線形に効くため見た目は同一） */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  var pool = cachedGradSR('pool', function () {
    var gr = ctx.createRadialGradient(cx, jy, 4, cx, jy, hwB * 1.25);
    gr.addColorStop(0, 'rgba(200,190,255,0.26)');
    gr.addColorStop(1, 'rgba(200,190,255,0)');
    return gr;
  });
  ctx.globalAlpha = (0.06 + 0.045 * pulse + (fever ? 0.04 : 0)) / 0.26;
  ctx.fillStyle = pool;
  ctx.beginPath(); ctx.ellipse(cx, jy, hwB * 1.25, 30, 0, 0, 6.29); ctx.fill();
  for (var pl = 0; pl < 4; pl++) {
    if (laneFlash[pl] < 0.03) continue;
    var pcx = laneCenterX(pl, jy);
    ctx.globalAlpha = laneFlash[pl];
    ctx.fillStyle = cachedGradSR('poolLane:' + pl, function () {
      var gr = ctx.createRadialGradient(pcx, jy, 2, pcx, jy, laneWidthAt(jy) * 0.95);
      gr.addColorStop(0, hexA(LANE_COLORS[pl], 0.30));
      gr.addColorStop(1, hexA(LANE_COLORS[pl], 0));
      return gr;
    });
    ctx.beginPath(); ctx.ellipse(pcx, jy, laneWidthAt(jy) * 0.95, 24, 0, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}
function hexA(hex, a) {
  var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
}
/* ロング本体の点列プールと輪郭トレース（毎フレームの生成を避ける）。
   対象の点列は longCurPts/longCurN で渡す（旧・関数内クロージャと同じ形） */
var longPtsPool = [];
var longCurPts = null, longCurN = 0;
function traceBody() {
  var pts = longCurPts, n = longCurN;
  ctx.beginPath();
  ctx.moveTo(pts[0].cx - pts[0].hw, pts[0].y);
  for (var li2 = 1; li2 < n; li2++) ctx.lineTo(pts[li2].cx - pts[li2].hw, pts[li2].y);
  for (var ri2 = n - 1; ri2 >= 0; ri2--) ctx.lineTo(pts[ri2].cx + pts[ri2].hw, pts[ri2].y);
  ctx.closePath();
}
function drawNotes(t) {
  if (!playing && !chart.length) return;
  var jy = judgeY();
  var ap = approachSec();
  var i, nt, y;
  /* 同時押しの連結線 */
  ctx.strokeStyle = 'rgba(255,255,255,.80)'; ctx.lineWidth = 3;
  for (i = 0; i < chart.length; i++) {
    nt = chart[i];
    if (nt.group < 0 || nt.state === 'done' || nt.state === 'missed' || nt.state === 'broken') continue;
    if (nt.t - songTime > ap) break;
    if (i + 1 < chart.length && chart[i + 1].group === nt.group && chart[i + 1].step === nt.step) {
      var y1 = noteY(nt.t);
      if (y1 < -40 || y1 > jy + 44) continue;
      ctx.beginPath();
      ctx.moveTo(laneCenterX(nt.lane, y1), y1);
      ctx.lineTo(laneCenterX(chart[i + 1].lane, y1), y1);
      ctx.stroke();
    }
  }
  /* ロングのボディ（ノーツ本体より先に描く） */
  for (i = 0; i < chart.length; i++) {
    nt = chart[i];
    if (nt.type !== 'long') continue;
    if (nt.state === 'done' || nt.state === 'missed' || nt.state === 'broken') continue;
    if (nt.t - songTime > ap) break;
    var headY = nt.state === 'holding' ? jy : noteY(nt.t);
    var tailY = noteY(nt.t + nt.lenSec);
    /* ★根因修正：以前は「尾が画面上端より50px以上上ならボディごと描かない」
       という条件があり、頭が画面に入ってからも尾がその閾値を超えるまで
       ボディが一切出ず、その後いきなり帯がポップインしていた（実測：頭が
       55px入った時点でボディ中点は背景色のまま）。ボディは頭さえ画面の
       近くにあれば常時描く。画面より上の部分はキャンバスが自然に切り取る */
    if (headY < -46) continue;
    var top = Math.min(headY, tailY), bot = Math.max(headY, tailY);
    var holding = nt.state === 'holding';
    /* 遠近に沿ったテーパー帯：奥ほど細く、中心線はレーンの斜めに沿う */
    var segN = Math.max(2, Math.ceil((bot - top) / 26));
    /* 点列は使い回しプールへ書く（毎フレームの配列＋オブジェクト生成と
       クロージャ生成が GC を誘発していたため） */
    var pts = longPtsPool, pn = segN + 1;
    for (var si = 0; si <= segN; si++) {
      var yy2 = top + (bot - top) * si / segN;
      var cy2 = clamp(yy2, 0, jy);
      /* 遠方でも最小の太さを保証する：出現直後から「帯＝ロング」と分かるよう、
         帯の半幅は手前レーン幅の16%を下限にする（透視で細くなりすぎるのを防ぐ） */
      var hwF = Math.max(laneWidthAt(cy2) * 0.34, laneWidthAt(jy) * 0.16) * noteSize;
      var pt = pts[si] || (pts[si] = { y: 0, cx: 0, hw: 0 });
      pt.y = yy2; pt.cx = laneCenterX(nt.lane, cy2); pt.hw = hwF;
    }
    longCurPts = pts; longCurN = pn;
    var pu = 0.88 + 0.12 * Math.sin(t * 5.2 + nt.step * 0.7); /* ロングの脈動 */
    /* 暗いハロー（帯の外側に影を敷き、明るい背景・ジャケット上でも輪郭が立つように） */
    ctx.strokeStyle = 'rgba(6,3,18,0.50)';
    ctx.lineWidth = 7;
    traceBody(); ctx.stroke();
    /* 本体：背景に埋もれないよう不透明度と明るさを底上げ（遠方＝帯の先端側も濃く保ち、
       出現した瞬間からロングだと分かるようにする） */
    var bg2 = ctx.createLinearGradient(0, top, 0, bot);
    bg2.addColorStop(0, hexA(LANE_COLORS[nt.lane], (holding ? 0.98 : 0.90) * pu + 0.06));
    bg2.addColorStop(1, hexA(LANE_COLORS[nt.lane], (holding ? 0.90 : 0.74) * pu + 0.05));
    ctx.fillStyle = bg2;
    traceBody(); ctx.fill();
    /* 流れる縞：エネルギーが手前（下）へ流れるアニメーションで、
       「押さえ続ける帯」だと流れで分かるようにする */
    var minCx = 1e9, maxCx = -1e9, maxHw = 0;
    for (var pi2 = 0; pi2 < pn; pi2++) {
      if (pts[pi2].cx < minCx) minCx = pts[pi2].cx;
      if (pts[pi2].cx > maxCx) maxCx = pts[pi2].cx;
      if (pts[pi2].hw > maxHw) maxHw = pts[pi2].hw;
    }
    ctx.save();
    traceBody(); ctx.clip();
    var flowOff = (t * 175) % LONG_STRIPE_PX;
    ctx.fillStyle = 'rgba(255,255,255,' + (holding ? 0.30 : 0.20) + ')';
    for (var fy = top - LONG_STRIPE_PX + flowOff; fy < bot; fy += LONG_STRIPE_PX) {
      ctx.fillRect(minCx - maxHw - 2, fy, (maxCx - minCx) + maxHw * 2 + 4, 7);
    }
    ctx.restore();
    /* 中心の明るい芯（帯の中心線に沿って引く） */
    ctx.strokeStyle = 'rgba(255,255,255,' + (holding ? 0.35 : 0.18) + ')';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(pts[0].cx, pts[0].y);
    for (var ki2 = 1; ki2 < pn; ki2++) ctx.lineTo(pts[ki2].cx, pts[ki2].y);
    ctx.stroke();
    /* 縁のライン：太く強く（レーン色＋白の二重） */
    ctx.strokeStyle = hexA(LANE_COLORS[nt.lane], holding ? 0.95 : 0.80);
    ctx.lineWidth = 2.4; traceBody(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (holding ? 0.55 : 0.30) + ')';
    ctx.lineWidth = 1; traceBody(); ctx.stroke();
    if (holding) {
      ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(pts[0].cx, pts[0].y);
      for (var ci2 = 1; ci2 < pn; ci2++) ctx.lineTo(pts[ci2].cx, pts[ci2].y);
      ctx.stroke();
    }
  }
  /* ノーツ本体 */
  for (i = 0; i < chart.length; i++) {
    nt = chart[i];
    if (nt.state === 'done' || nt.state === 'missed' || nt.state === 'broken') continue;
    if (nt.t - songTime > ap) break;
    y = noteY(nt.t);
    if (y < -44) continue;
    if (nt.type === 'long') { /* 終端キャップは保持中も含め常時見えるように先に描く */
      var ty = noteY(nt.t + nt.lenSec);
      if (ty > -44) drawNoteCap(nt, ty);
    }
    if (nt.type === 'long' && nt.state === 'holding') continue; /* 保持中は頭を表示しない */
    /* 残像（トレイル）：少し前の位置に薄いゴーストを2枚 */
    if (playing && y > 6) {
      for (var gi = 2; gi >= 1; gi--) {
        var gy2 = noteY(nt.t + gi * 0.045);
        if (gy2 < -30 || gy2 > y - 5) continue;
        var gv = noteVisual(nt, gy2);
        ctx.save();
        ctx.globalAlpha = gi === 2 ? 0.04 : 0.09;
        ctx.fillStyle = gv.color;
        roundRectPath(gv.x - gv.w / 2, gy2 - gv.h / 2, gv.w, gv.h, gv.h / 2); ctx.fill();
        ctx.restore();
      }
    }
    drawNote(nt, y, t);
  }
}
/* ノーツの描画パラメータ（遠近スケール込み）。テストからも参照する単一の出所。
   横幅はその奥行きでのレーン幅に比例（透視どおり）、厚みは 1/Z スケールで変化する。
   x はレーン中心線の上＝奥では中央寄り、手前では外側へ斜めに移動する。 */
function noteVisual(nt, y) {
  var yy = clamp(y, 0, judgeY());
  var scale = scaleFromY(y); /* 奥 0.15 → 判定ライン 1.05（透視 1/Z と一致） */
  var isF = nt.type === 'flick';
  return {
    x: laneCenterX(nt.lane, yy), y: y, scale: scale, flick: isF, long: nt.type === 'long', size: noteSize,
    w: laneWidthAt(yy) * 0.88 * (isF ? 1.22 : 1) * noteSize,
    h: 25 * scale * (isF ? 1.3 : 1) * noteSize,
    color: isF ? FLICK_COL : LANE_COLORS[nt.lane]
  };
}
/* ノーツ描画のスプライト化：タップ／ロング頭／フリックの見た目は
   ジオメトリが決まれば静的なので、標準サイズで一度だけオフスクリーンに
   焼いて drawImage で貼る。従来は1ノーツあたりグラデーション2〜3個＋
   パス多数を毎フレーム生成しており、密集地帯でヒッチの主因になっていた。
   焼けない環境（テスト用のスタブ等）では従来のベクタ描画に落ちる */
var NOTE_SPR_W = 176, NOTE_SPR_H = 52, NOTE_SPR_PAD = 14, NOTE_SPR_SS = 2;
function bakeNoteSprite(col, flick, isLong) {
  var W = NOTE_SPR_W, H = NOTE_SPR_H, P = NOTE_SPR_PAD;
  var topPad = flick ? Math.ceil(H * 1.34) + 6 : P;
  var totalW = W + P * 2, totalH = topPad + H + P;
  var c = document.createElement('canvas');
  c.width = Math.round(totalW * NOTE_SPR_SS); c.height = Math.round(totalH * NOTE_SPR_SS);
  var x = c.getContext('2d');
  x.scale(NOTE_SPR_SS, NOTE_SPR_SS);
  var cx = P + W / 2, cy = topPad + H / 2;
  function sprRR(rx, ry, rw, rh, r) {
    x.beginPath();
    x.moveTo(rx + r, ry);
    x.arcTo(rx + rw, ry, rx + rw, ry + rh, r);
    x.arcTo(rx + rw, ry + rh, rx, ry + rh, r);
    x.arcTo(rx, ry + rh, rx, ry, r);
    x.arcTo(rx, ry, rx + rw, ry, r);
    x.closePath();
  }
  /* グロー二重（暗いレーン面の上で輪郭が立つよう強める） */
  x.fillStyle = hexA(col, 0.24); sprRR(cx - W / 2 - 9, cy - H / 2 - 9, W + 18, H + 18, (H + 18) / 2); x.fill();
  x.fillStyle = hexA(col, 0.58); sprRR(cx - W / 2 - 4, cy - H / 2 - 4, W + 8, H + 8, (H + 8) / 2); x.fill();
  if (flick) {
    /* 大シェブロン：白縁→専用色→白い芯 */
    function chev(topY, halfW, baseY) {
      x.beginPath(); x.moveTo(cx - halfW, baseY); x.lineTo(cx, topY); x.lineTo(cx + halfW, baseY);
    }
    x.lineJoin = 'round'; x.lineCap = 'round';
    chev(cy - H * 1.04, W * 0.34, cy + H * 0.30); x.lineWidth = H * 0.60; x.strokeStyle = 'rgba(255,255,255,.95)'; x.stroke();
    chev(cy - H * 1.04, W * 0.34, cy + H * 0.30); x.lineWidth = H * 0.42; x.strokeStyle = col; x.stroke();
    chev(cy - H * 1.04, W * 0.34, cy + H * 0.30); x.lineWidth = H * 0.14; x.strokeStyle = 'rgba(255,255,255,.9)'; x.stroke();
  }
  /* 本体グラデーション */
  var g = x.createLinearGradient(0, cy - H / 2, 0, cy + H / 2);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.28, col); g.addColorStop(1, col);
  x.fillStyle = g; sprRR(cx - W / 2, cy - H / 2, W, H, H / 2); x.fill();
  /* 上半分の光沢 */
  var gl = x.createLinearGradient(0, cy - H / 2, 0, cy + 1);
  gl.addColorStop(0, 'rgba(255,255,255,.5)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gl; sprRR(cx - W / 2 + 2, cy - H / 2 + 1.5, W - 4, H / 2 - 1, H / 4); x.fill();
  x.lineWidth = 1.6; x.strokeStyle = 'rgba(255,255,255,.9)';
  sprRR(cx - W / 2, cy - H / 2, W, H, H / 2); x.stroke();
  if (flick) {
    x.lineJoin = 'round'; x.lineCap = 'round';
    x.beginPath(); x.moveTo(cx - W * 0.19, cy + H * 0.20); x.lineTo(cx, cy - H * 0.24); x.lineTo(cx + W * 0.19, cy + H * 0.20);
    x.lineWidth = H * 0.20; x.strokeStyle = 'rgba(255,255,255,.92)'; x.stroke();
  } else if (isLong) {
    x.lineWidth = 2.6; x.strokeStyle = 'rgba(255,255,255,.95)';
    sprRR(cx - W / 2 - 3.5, cy - H / 2 - 3.5, W + 7, H + 7, (H + 7) / 2); x.stroke();
    x.lineWidth = 1.4; x.strokeStyle = hexA(col, 0.9);
    sprRR(cx - W / 2 - 6.5, cy - H / 2 - 6.5, W + 13, H + 13, (H + 13) / 2); x.stroke();
    x.fillStyle = 'rgba(255,255,255,.92)';
    sprRR(cx - W * 0.3, cy - 5.4, W * 0.6, 4.2, 2.1); x.fill();
    sprRR(cx - W * 0.3, cy + 1.2, W * 0.6, 4.2, 2.1); x.fill();
  } else {
    x.fillStyle = 'rgba(255,255,255,.97)';
    sprRR(cx - W * 0.3, cy - 3, W * 0.6, 6, 3); x.fill();
  }
  return { c: c, w: totalW, h: totalH, ax: cx / totalW, ay: cy / totalH };
}
function getNoteSprite(col, flick, isLong, lane) {
  var key = flick ? 'flick' : (isLong ? 'long' : 'tap') + lane;
  if (key in noteSpriteCache) return noteSpriteCache[key];
  var sp = null;
  try {
    var probe = document.createElement('canvas');
    var pctx = probe && typeof probe.getContext === 'function' ? probe.getContext('2d') : null;
    if (pctx && typeof pctx.createLinearGradient === 'function' && typeof pctx.arcTo === 'function') sp = bakeNoteSprite(col, flick, isLong);
  } catch (e) { sp = null; }
  noteSpriteCache[key] = sp;
  return sp;
}
function drawNote(nt, y, t) {
  var v = noteVisual(nt, y);
  var w = v.w, h = v.h, x = v.x;
  var col = v.color;
  var sp = getNoteSprite(col, v.flick, v.long, nt.lane);
  if (sp) {
    var dw = sp.w * (w / NOTE_SPR_W), dh = sp.h * (h / NOTE_SPR_H);
    if (v.flick) { var pu3 = 1 + 0.05 * Math.sin(t * 9); dw *= pu3; dh *= pu3; }
    ctx.drawImage(sp.c, x - sp.ax * dw, y - sp.ay * dh, dw, dh);
    return;
  }
  ctx.save();
  if (v.flick) {
    /* フリック：専用色の本体＋大きなシェブロンで描く（drawFlickMark） */
    drawFlickMark(x, y, nt.dir, t, w, h);
    ctx.restore();
    return;
  }
  /* グロー（外側の柔らかい光＋内側の強い光の二重） */
  ctx.fillStyle = hexA(col, 0.24);
  roundRectPath(x - w / 2 - 9, y - h / 2 - 9, w + 18, h + 18, (h + 18) / 2); ctx.fill();
  ctx.fillStyle = hexA(col, 0.58);
  roundRectPath(x - w / 2 - 4, y - h / 2 - 4, w + 8, h + 8, (h + 8) / 2); ctx.fill();
  /* 本体グラデーション */
  var g = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.28, col);
  g.addColorStop(1, col);
  ctx.fillStyle = g;
  roundRectPath(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  /* 上半分の光沢 */
  var gl = ctx.createLinearGradient(0, y - h / 2, 0, y + 1);
  gl.addColorStop(0, 'rgba(255,255,255,.5)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  roundRectPath(x - w / 2 + 2, y - h / 2 + 1.5, w - 4, h / 2 - 1, h / 4); ctx.fill();
  ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,255,255,.9)';
  roundRectPath(x - w / 2, y - h / 2, w, h, h / 2); ctx.stroke();
  if (nt.type === 'long') {
    /* ロングの頭：白リング＋レーン色リングの二重リングと、二本線の芯で
       タップノーツと出現直後から明確に見分けられるようにする */
    ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(255,255,255,.95)';
    roundRectPath(x - w / 2 - 3.5, y - h / 2 - 3.5, w + 7, h + 7, (h + 7) / 2); ctx.stroke();
    ctx.lineWidth = 1.4; ctx.strokeStyle = hexA(col, 0.9);
    roundRectPath(x - w / 2 - 6.5, y - h / 2 - 6.5, w + 13, h + 13, (h + 13) / 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    roundRectPath(x - w * 0.3, y - 5.4, w * 0.6, 4.2, 2.1); ctx.fill();
    roundRectPath(x - w * 0.3, y + 1.2, w * 0.6, 4.2, 2.1); ctx.fill();
  } else {
    /* 中央の芯 */
    ctx.fillStyle = 'rgba(255,255,255,.97)';
    roundRectPath(x - w * 0.3, y - 3, w * 0.6, 6, 3); ctx.fill();
  }
  ctx.restore();
}
function drawNoteCap(nt, y) {
  /* 終端マーカー：ヘッド（横長の錠剤型ノーツ）と混同しないよう、丸いリング＋
     中央のエンドバー（太い横線）で「ここで終わる／離す」を一目で示す */
  var yy = clamp(y, 0, judgeY());
  var w = laneWidthAt(yy);
  var x = laneCenterX(nt.lane, yy);
  var col = LANE_COLORS[nt.lane];
  /* 終端が近づいたら大きく脈動して「ここで離す」の合図にする */
  var dtTail = (nt.t + nt.lenSec) - songTime;
  var near = playing ? clamp(1 - Math.abs(dtTail) / 0.6, 0, 1) : 0;
  var sc = 1 + 0.38 * near * (0.72 + 0.28 * Math.sin(performance.now() / 55));
  var r = Math.max(6.5, w * 0.17) * noteSize;
  ctx.save();
  ctx.translate(x, y); ctx.scale(sc, sc);
  /* 外側のグロー（近づくほど白く強く） */
  ctx.fillStyle = near > 0.03 ? 'rgba(255,255,255,' + (0.30 * near + 0.10) + ')' : hexA(col, 0.22);
  ctx.beginPath(); ctx.arc(0, 0, r * 1.6, 0, Math.PI * 2); ctx.fill();
  /* 本体：レーン色の円盤 */
  var cg = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.2, 0, 0, r);
  cg.addColorStop(0, '#ffffff');
  cg.addColorStop(0.35, col);
  cg.addColorStop(1, col);
  ctx.fillStyle = near > 0.45 ? '#ffffff' : cg;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  /* 白いリング（終端の輪郭） */
  ctx.lineWidth = Math.max(2.4, r * 0.24);
  ctx.strokeStyle = near > 0.45 ? '#ffd94d' : 'rgba(255,255,255,.95)';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  /* エンドバー：中央の太い横線＝「ここが最後」の印 */
  ctx.fillStyle = near > 0.45 ? col : 'rgba(255,255,255,.95)';
  roundRectPath(-r * 0.62, -r * 0.17, r * 1.24, r * 0.34, r * 0.17); ctx.fill();
  ctx.restore();
}
/* フリックノーツの本体：プロセカ／ガルパの作法に倣い、「専用色のノーツ本体＋
   大きなシェブロン（山形の矢印）」で描く。プロセカは淡ピンクのバーの上に
   ピンクの太いシェブロンが立ち上がり、ガルパは赤系ノーツに矢印マークが付く。
   ここでは本体をタップと同じ錠剤型の質感（グロー＋グラデーション＋光沢＋白縁）に
   そろえて色だけを専用色（FLICK_COL＝ローズレッド）にし、本体の上へ白縁つきの
   太いシェブロンを大きくせり出させる。本体の上にも白いシェブロンの芯を重ね、
   遠方でも「矢印のついた専用ノーツ」と一目で分かるようにする。
   判定は方向不問（どの方向に弾いても成功）のままで、シェブロンは上向きを
   代表形とする。dir 引数は互換のため受けるが使わない */
function drawFlickMark(x, y, dir, t, w, h) {
  var pulse = 1 + 0.05 * Math.sin(t * 9); /* 小さく脈動して専用ノーツの存在感を出す */
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);
  ctx.translate(-x, -y);
  /* グロー（タップノーツと同じ二重の柔らかい光、色は専用色） */
  ctx.fillStyle = hexA(FLICK_COL, 0.24);
  roundRectPath(x - w / 2 - 9, y - h / 2 - 9, w + 18, h + 18, (h + 18) / 2); ctx.fill();
  ctx.fillStyle = hexA(FLICK_COL, 0.58);
  roundRectPath(x - w / 2 - 4, y - h / 2 - 4, w + 8, h + 8, (h + 8) / 2); ctx.fill();
  /* シェブロン（本体の後ろから立ち上がる太い山形）：白縁→専用色→白い芯の3重描き */
  function chevronPath(topY, halfW, baseY) {
    ctx.beginPath();
    ctx.moveTo(x - halfW, baseY);
    ctx.lineTo(x, topY);
    ctx.lineTo(x + halfW, baseY);
  }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  chevronPath(y - h * 1.04, w * 0.34, y + h * 0.30);
  ctx.lineWidth = h * 0.60; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.stroke();
  chevronPath(y - h * 1.04, w * 0.34, y + h * 0.30);
  ctx.lineWidth = h * 0.42; ctx.strokeStyle = FLICK_COL; ctx.stroke();
  chevronPath(y - h * 1.04, w * 0.34, y + h * 0.30);
  ctx.lineWidth = h * 0.14; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.stroke();
  /* 本体：タップと同じ錠剤型グラデーション（色は専用色） */
  var g = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.28, FLICK_COL);
  g.addColorStop(1, FLICK_COL);
  ctx.fillStyle = g;
  roundRectPath(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  var gl = ctx.createLinearGradient(0, y - h / 2, 0, y + 1);
  gl.addColorStop(0, 'rgba(255,255,255,.5)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  roundRectPath(x - w / 2 + 2, y - h / 2 + 1.5, w - 4, h / 2 - 1, h / 4); ctx.fill();
  ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,255,255,.9)';
  roundRectPath(x - w / 2, y - h / 2, w, h, h / 2); ctx.stroke();
  /* 本体の上の白いシェブロン（矢印マークの芯）：上部の大シェブロンと対で読ませる */
  chevronPath(y - h * 0.24, w * 0.19, y + h * 0.20);
  ctx.lineWidth = h * 0.20; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.stroke();
  ctx.restore();
}
/* 判定バーはレーン幅いっぱいに横たわる「1本の薄い帯」：バーの上端がそのまま
   判定ラインで、ノーツはバーの上端に重なった瞬間に判定される。
   4つのボタン状パッドは存在しない。タップは「バーのそのレーン部分を触る」
   イメージで、入力はレーン列（laneFromX）で受ける。形状の単一の出所はここ。
   judgeBarRect() がバー全体の単一矩形、judgeBarSegs() はその区切りを返す
   （テストからも参照する） */
function judgeBarRect() {
  /* 形状はキャンバスサイズだけに依存する。毎フレーム（描画・入力の両方から）
     呼ばれて新規オブジェクトを量産していたため、サイズが変わるまで
     メモ化して同じオブジェクトを使い回す（値は従来と同一） */
  var key = CW + 'x' + CH;
  if (judgeBarMemo.key !== key) {
    var jy = judgeY(), hw = halfWAt(jy), cx = CW / 2;
    judgeBarMemo.rect = { x: cx - hw, y: jy, w: hw * 2, h: JUDGE_BAR_H, cx: cx };
    var segs = [];
    for (var l = 0; l < 4; l++) {
      var x0 = judgeBarMemo.rect.x + l * (judgeBarMemo.rect.w / 4), x1 = judgeBarMemo.rect.x + (l + 1) * (judgeBarMemo.rect.w / 4);
      segs.push({ lane: l, x: x0, y: judgeBarMemo.rect.y, w: x1 - x0, h: judgeBarMemo.rect.h, cx: (x0 + x1) / 2 });
    }
    judgeBarMemo.segs = segs;
    judgeBarMemo.key = key;
  }
  return judgeBarMemo.rect;
}
function judgeBarSegs() {
  judgeBarRect();
  return judgeBarMemo.segs;
}
/* バーのレーン区切り（旧パッド矩形）：入力判定はレーン列で行い、これは表示用 */
function padRect(lane) {
  var s = judgeBarSegs()[lane];
  return { x: s.x, y: s.y, w: s.w, h: s.h, cx: s.cx };
}
/* X座標→レーンは常に判定バーの並びで決める。バーの触った部分とレーンが一致して直感的 */
function laneFromX(x) {
  var hw = halfWAt(judgeY());
  return clamp(Math.floor((x - (CW / 2 - hw)) / (hw * 2 / 4)), 0, 3);
}
function drawJudgeBar(t) {
  /* 判定バー：レーン幅いっぱいに横たわる1本の薄い帯として描く。
     ボタン風の箱・角丸・枠・影・押し込み表現は一切使わない。
     ヒット／押下のフィードバックは「バーのそのレーン部分が発光する」形で表し、
     レーンの光柱（drawFx）と合わせて表現する。
     キー文字（D/F/J/K）は表示しない（キーボード操作自体は従来どおり有効）。 */
  var bar = judgeBarRect();
  var jy = bar.y, hwB = bar.w / 2, cx = bar.cx;
  var pulse = 0.72 + 0.28 * Math.sin(t * 4.2);
  var jg = cachedGradSR('judgeJG', function () {
    var gr = ctx.createLinearGradient(cx - hwB, 0, cx + hwB, 0);
    gr.addColorStop(0, '#ff5d8f'); gr.addColorStop(0.5, '#c084fc'); gr.addColorStop(1, '#3fd6ff');
    return gr;
  });
  ctx.save();
  /* バー全体の下地グロー（平らな光のにじみ。浮き出た影ではない） */
  ctx.globalAlpha = 0.30 * pulse;
  ctx.fillStyle = jg;
  ctx.fillRect(bar.x - 4, bar.y - 3, bar.w + 8, bar.h + 6);
  ctx.globalAlpha = 1;
  /* バー本体：全体を1枚で塗る（レーンごとに分けない） */
  var bg = cachedGradSR('judgeBG', function () {
    var gr = ctx.createLinearGradient(0, bar.y, 0, bar.y + bar.h);
    gr.addColorStop(0, 'rgba(14,9,34,.97)');
    gr.addColorStop(0.5, 'rgba(8,5,24,.97)');
    gr.addColorStop(1, 'rgba(4,2,14,.98)');
    return gr;
  });
  ctx.fillStyle = bg;
  ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  /* ネオンの色味を全体に薄く載せる */
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = jg;
  ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  ctx.globalAlpha = 1;
  /* サビの色づき（chorusMix）をバーにも反映 */
  if (chorusMix > 0.01) {
    ctx.fillStyle = 'rgba(255,150,80,' + (0.22 * chorusMix) + ')';
    ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  }
  /* FEVER 時はバー全体が虹色に色づく */
  if (fever) {
    ctx.fillStyle = 'hsla(' + ((t * 90) % 360) + ',95%,62%,.16)';
    ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
  }
  /* ヒット／押下中：バーの該当レーン部分だけが発光する（沈み込み表現はしない） */
  var segs = judgeBarSegs();
  for (var l = 0; l < 4; l++) {
    var r = segs[l];
    var held = heldLane[l] > 0 || songTime < virtHoldUntil[l];
    var fl = laneFlash[l];
    if (held) {
      ctx.fillStyle = hexA(LANE_COLORS[l], 0.42);
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    if (fl > 0.02) {
      ctx.fillStyle = hexA(LANE_COLORS[l], fl * 0.62);
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
  }
  /* バーのレーン区切り線：境界にだけ入る、さりげない細い仕切り */
  ctx.fillStyle = 'rgba(255,255,255,.30)';
  for (var b = 1; b < 4; b++) {
    var bx = bar.x + b * (bar.w / 4);
    ctx.fillRect(bx - 0.75, bar.y + 3, 1.5, bar.h - 6);
  }
  /* バー全体のフレーム（1本の帯としての輪郭。FEVER 時は虹色に光る） */
  ctx.lineWidth = 2;
  ctx.strokeStyle = fever
    ? 'hsla(' + (((t * 150) % 360) | 0) + ',100%,72%,' + (0.85 + 0.15 * pulse) + ')'
    : (pwSkinCur ? pwSkinCur.accent : jg);
  ctx.globalAlpha = fever ? 1 : 0.75 + 0.25 * pulse;
  ctx.strokeRect(bar.x, bar.y, bar.w, bar.h);
  ctx.globalAlpha = 1;
  ctx.restore();
  /* 判定ライン：バーの上端を横切る光の線（ここに重なった瞬間が判定） */
  drawJudgeLine(t, cx, hwB, jy, jg, pulse);
}
function drawJudgeLine(t, cx, hwB, jy, jg, pulse) {
  /* 判定ラインの強調描画：太く明るいライン＋グロー＋白い芯＋流れる輝き＋
     レーン境界マーカーで、背景や FEVER 演出の中でも一目で分かるようにする。
     位置は従来どおりバー上端（jy）そのもの＝判定タイミングは不変 */
  ctx.save();
  /* 暗い下地（明るいレーン面・FEVER演出の上でもラインが埋もれないよう対比を作る） */
  ctx.fillStyle = 'rgba(6,3,18,.55)';
  ctx.fillRect(cx - hwB - 3, jy - JUDGE_LINE_H / 2 - 2.5, hwB * 2 + 6, JUDGE_LINE_H + 5);
  /* グロー（ぼかした太い光の下地） */
  ctx.globalAlpha = 0.45 + 0.20 * pulse;
  ctx.fillStyle = jg;
  ctx.fillRect(cx - hwB - 3, jy - 6, hwB * 2 + 6, 12);
  /* 本体ライン（太さ JUDGE_LINE_H px） */
  ctx.globalAlpha = 1;
  ctx.fillStyle = jg;
  ctx.fillRect(cx - hwB - 2, jy - JUDGE_LINE_H / 2, hwB * 2 + 4, JUDGE_LINE_H);
  /* 中心の白い芯 */
  ctx.fillStyle = 'rgba(255,255,255,.97)';
  ctx.fillRect(cx - hwB - 2, jy - 1.3, hwB * 2 + 4, 2.6);
  /* 流れる輝き（ライン上を光が走る） */
  var shimX = cx - hwB - 60 + ((t * 300) % (hwB * 2 + 120));
  var shimG = ctx.createLinearGradient(shimX - 60, 0, shimX + 60, 0);
  shimG.addColorStop(0, 'rgba(255,255,255,0)');
  shimG.addColorStop(0.5, 'rgba(255,255,255,.8)');
  shimG.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shimG;
  ctx.fillRect(shimX - 60, jy - JUDGE_LINE_H / 2, 120, JUDGE_LINE_H);
  /* レーン境界マーカー（区切り位置を示す白い三角） */
  ctx.fillStyle = '#ffffff';
  for (var b = 0; b <= 4; b++) {
    var bx = cx + (b - 2) * (hwB * 2 / 4);
    ctx.beginPath();
    ctx.moveTo(bx, jy - 12);
    ctx.lineTo(bx - 5.5, jy - JUDGE_LINE_H / 2 - 0.5);
    ctx.lineTo(bx + 5.5, jy - JUDGE_LINE_H / 2 - 0.5);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
var PILLAR_H = 0.34; /* 光柱の高さ（画面高比）。旧0.46＋高不透明度は次ノーツを隠した */
function pillarGrad(col) {
  return cachedGradSR('pillar:' + col, function () {
    var pg = ctx.createLinearGradient(0, judgeY() - CH * PILLAR_H, 0, judgeY());
    pg.addColorStop(0, hexA(col, 0));
    pg.addColorStop(1, hexA(col, 1));
    return pg;
  });
}
function drawFx(t, dt) {
  /* パーティクル類はその場で詰め直す（順序維持・GC回避）。全層加算合成で
     「光」として重ね、暗い下地の上でも芯が白く抜けるようにする */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  /* レーンの光の柱（短く薄く。3D時はノーツ背後の面で描くためここでは寿命だけ進める） */
  var pn = 0;
  for (var pi = 0; pi < pillars.length; pi++) {
    var p = pillars[pi];
    p.life += dt;
    if (p.life >= 0.24) continue;
    pillars[pn++] = p;
    if (!sr3dActive()) {
      var pk = 1 - p.life / 0.24;
      var pcx = laneCenterX(p.lane, judgeY()), pw = laneWidthAt(judgeY()) * 0.74;
      ctx.globalAlpha = pk * pk * 0.40;
      ctx.fillStyle = pillarGrad(p.col);
      ctx.fillRect(pcx - pw / 2, judgeY() - CH * PILLAR_H, pw, CH * PILLAR_H);
    }
  }
  pillars.length = pn;
  /* 閃光（芯） */
  var fn = 0;
  for (var fi = 0; fi < flashes.length; fi++) {
    var f = flashes[fi];
    f.life += dt;
    if (f.life >= f.max) continue;
    flashes[fn++] = f;
    var fk = f.life / f.max;
    drawGlow(f.x, f.y, f.r * (0.55 + 0.65 * fk), f.r * (0.55 + 0.65 * fk), hexToRgbStr(f.col), f.a0 * (1 - fk) * (1 - fk));
    ctx.globalAlpha = f.a0 * (1 - fk);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(f.x, f.y, Math.max(1.5, f.r * 0.16 * (1 - fk * 0.6)), 0, 6.29); ctx.fill();
  }
  flashes.length = fn;
  /* 衝撃波リング（真円・easeOutCubic・遅延は描画せず待つ） */
  var rn = 0;
  for (var ri = 0; ri < rings.length; ri++) {
    var r = rings[ri];
    r.life += dt;
    if (r.life >= r.delay + r.max) continue;
    rings[rn++] = r;
    if (r.life < r.delay) continue;
    var rk = (r.life - r.delay) / r.max;
    var ease = 1 - Math.pow(1 - rk, 3);
    ctx.globalAlpha = clamp(r.a0 * Math.pow(1 - rk, 1.4), 0, 1);
    ctx.strokeStyle = r.col;
    ctx.lineWidth = Math.max(0.8, r.w * (1 - rk * 0.75));
    ctx.beginPath(); ctx.arc(r.x, r.y, 5 + (r.maxR - 5) * ease, 0, 6.29); ctx.stroke();
  }
  rings.length = rn;
  /* ストリーク火花（頭→尾の線。減衰＋重力、短寿命） */
  var sn = 0;
  for (var si2 = 0; si2 < sparks.length; si2++) {
    var s = sparks[si2];
    s.life += dt;
    var drag = Math.max(0, 1 - 2.6 * dt);
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.vx *= drag; s.vy = s.vy * drag + (s.miss ? 300 : 640) * dt;
    if (s.life >= s.max) continue;
    sparks[sn++] = s;
    var sk = 1 - s.life / s.max;
    ctx.globalAlpha = clamp(sk * 1.15, 0, 1);
    ctx.strokeStyle = s.col;
    ctx.lineWidth = Math.max(0.7, s.size * sk);
    ctx.beginPath();
    ctx.moveTo(s.x - s.vx * 0.032, s.y - s.vy * 0.032);
    ctx.lineTo(s.x, s.y);
    ctx.stroke();
  }
  sparks.length = sn;
  /* 星屑（PERFECT バースト） */
  var tn = 0;
  for (var ti = 0; ti < starFx.length; ti++) {
    var s2 = starFx[ti];
    s2.life += dt;
    s2.x += s2.vx * dt; s2.y += s2.vy * dt; s2.vy += 420 * dt; s2.rot += s2.vr * dt;
    if (s2.life >= s2.max) continue;
    starFx[tn++] = s2;
    ctx.globalAlpha = clamp(1 - s2.life / s2.max, 0, 1);
    ctx.fillStyle = s2.col;
    starPath(s2.x, s2.y, s2.size * (1 - s2.life / s2.max * 0.4), s2.rot); ctx.fill();
  }
  starFx.length = tn;
  ctx.restore();
  ctx.globalAlpha = 1;
  /* FEVER の枠グロー */
  if (fever) {
    ctx.save();
    ctx.strokeStyle = 'hsla(' + ((t * 160) % 360) + ',100%,65%,.8)';
    ctx.lineWidth = 3;
    roundRectPath(2, 2, CW - 4, CH - 4, 16); ctx.stroke();
    ctx.restore();
  }
}
function drawJudgePop(t) {
  /* v151: コンボ表示は HUD バーの「N コンボ」だけに一本化した（太鼓と
     同じ方針）。従来ここにあった右上のキャンバス大表示はレーン右上＝
     ノーツの通過域に重なるため廃止。コンボの弾み演出は HUD 側の
     popComboEl が担う */
  /* FEVER 開始のセンターフラッシュ（コンボ節目の「○○ COMBO!」表示は本人の指示で廃止済み） */
  if (milestone) {
    var mk = (performance.now() - milestone.t0) / 780;
    if (mk >= 1) milestone = null;
    else {
      ctx.save();
      ctx.globalAlpha = mk < 0.15 ? mk / 0.15 : (1 - (mk - 0.15) / 0.85);
      var ms = 1 + 0.5 * (1 - mk);
      ctx.translate(CW / 2, CH * 0.34); ctx.scale(ms, ms);
      ctx.font = '900 34px sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(10,4,30,.7)';
      ctx.strokeText('🔥 FEVER!!', 0, 0);
      ctx.fillStyle = '#ffb84d';
      ctx.fillText('🔥 FEVER!!', 0, 0);
      ctx.restore();
    }
  }
  /* 判定ポップ：ノーツの視認を妨げないよう小さく・短く・装飾控えめに。
     種類の判別は色＋太字で保つ（PERFECT=金 / GREAT=桃 / GOOD=緑 / MISS=灰） */
  if (!judgePop) return;
  var k = (performance.now() - judgePop.t0) / JUDGE_POP_MS;
  if (k >= 1) { judgePop = null; return; }
  var res = judgePop.res;
  var scale = 1 + 0.22 * Math.exp(-k * 9);
  ctx.save();
  ctx.globalAlpha = k < 0.65 ? 1 : 1 * (1 - (k - 0.65) / 0.35);
  ctx.translate(CW / 2, judgeY() - 96); ctx.scale(scale, scale);
  ctx.font = '900 ' + JUDGE_FONT_PX + 'px sans-serif'; ctx.textAlign = 'center';
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,.88)';
  ctx.strokeText(res, 0, 0);
  if (res === 'PERFECT') {
    ctx.shadowColor = 'rgba(255,205,60,.8)'; ctx.shadowBlur = 5;
    ctx.fillStyle = '#ffd94d';
    ctx.fillText(res, 0, 0);
    ctx.shadowBlur = 0;
  } else if (res === 'GREAT') { ctx.shadowColor = 'rgba(255,122,193,.6)'; ctx.shadowBlur = 3; ctx.fillStyle = '#ff7ac1'; ctx.fillText(res, 0, 0); ctx.shadowBlur = 0; }
  else if (res === 'GOOD') { ctx.fillStyle = '#4ade80'; ctx.fillText(res, 0, 0); }
  else { ctx.fillStyle = '#8f8fa8'; ctx.fillText(res, 0, 0); }
  ctx.restore();
}
/* ================================================================
   3D表示（Three.js r185 / lib/three_loader.js の PWLoadThree）
   技法出典（コード流用なし）:
   - ノーツ位置を曲時刻から毎フレーム再計算する方式
     https://paprika3d.com/docs/guides/make-a-rhythm-game
   - ネオンレーン＋ビートに同期するフロアパルス
     https://kimyihyung.github.io/portfolio/games/neon-pulse/
   - 閃光＋火花＋衝撃波の多層ヒット演出（spawnSparks 側のコメント参照）
   - 背景整理（2026-12-12「背景ごちゃごちゃしすぎて見づらい」対応）:
     プロセカの「背景の明るさ↓＋レーンの不透明度↑でレーンを黒くし
     ノーツと背景色が被らないようにする」設計
     https://appmedia.jp/pjsekai/6483982
     osu!の background dim（プレイフィールド自体を暗くする。推奨92%・
     blur併用）https://github.com/fuyukiSmkw/osu-skin-KaKKeY/releases
     https://osu.ppy.sh/wiki/en/Client/Interface/Visual_settings
     ノーツ直下だけを暗く保つ contrast corridor／近黒の床＋淡い
     レーン発光で判定付近のコントラスト比を保つ考え方
     https://macmyths.com/which-synth-riders-settings-make-difficult-custom-and-official-tracks-easier-to-read/
     背景は「note stream が一番明るい要素」になるよう不透明面＋
     vignette＋readability gradient で抑える
     https://github.com/Ednk-1312/haptic-tiles-ios
     （いずれも技法のみ参照、コード流用なし）

   設計（2026-12-12 再構築）: 旧版は奥行き60の透視レーンにノーツを
   寝かせたため、2Dより奥で小さく・手前で急加速し、ノーツの厚みも
   潰れて「見にくい」状態だった。本人の指示どおり配置はそのままに、
   アセットと演出だけを3Dでリッチにする:
   - カメラは完全正面・固定。ワールド座標＝画面ピクセル（z=0面が
     1:1で投影される距離にカメラを置く）。透視の歪みはゼロ。
   - レーン台形・ノーツの中心／幅／高さ・落下軌道は2Dの
     halfWAt / noteY / noteVisual をそのまま使い、3Dメッシュ
     （押し出し成形の立体ノーツ）をその矩形に正確に合わせる。
     奥行きで小さく／歪んで見える表現は撤去した。
   - 3Dの奥行きは背景ステージと判定時の光柱面・閃光ライトだけに使う。
     背景整理後は、残すのは暗く落とした星空・曲スクリーン・
     スピーカータワーのシルエットだけ。発光リング／光柱／クリスタル／
     スポット光錐・器具／音響パネル／トラス／吊り星／デッキ／星雲グローは
     非表示にし、レーン背面はほぼ無地の暗色（コントラスト回廊）にする。
     判定・同期・入力・セーブ・マルチには触れない（描画層のみ）。
   - ステージ造形（2026-12-12 高品質化）: 外部アセットは一切使わず、
     全て手続き生成（Canvasテクスチャ＝星雲/カーボン/グリル/コーン/
     床/パネル、押し出し・旋盤・チューブ等の造形）。静的部は材質
     ごとに統合し、ステージ材質は軽い Phong にして fps を守る。
     ライセンス対象素材なし（Three.js 本体は既存の MIT のまま）。
     スピーカーは面取り筐体＋サラウンド/コーン/ダストキャップ/
     ツイーター/ポート/LED/ネジ/ケーブル、照明はトラス＋吊り星＋
     スポット器具、背景は星雲＋音響パネル＋ステージデッキ。
     配置はレーン台形の外側（奥行き z<0）に限られ、レーン形・
     判定ライン・ノーツ軌道/大きさ/速度には触れない。
   ================================================================ */
var SR_VIEW_KEY = 'pw_view_starrhythm';
var srView = '3d';
try { var srV0 = localStorage.getItem(SR_VIEW_KEY); if (srV0 === '2d' || srV0 === '3d') srView = srV0; } catch (e) {}
var sr3d = null, sr3dLoading = false, sr3dFailed = false;
function sr3dActive() {
  if (srView !== '3d' || !sr3d) return false;
  var w = $('stageWrap');
  return !!(w && w.clientWidth > 10 && w.clientHeight > 10);
}
function srViewLabel() {
  var b = $('viewBtn');
  /* 2D時は3Dキャンバス自体を隠す。隠さないと最後の3Dフレームが
     2Dレーンの下に残像として残る（太鼓側 setPwView と同じ扱い） */
  var c = $('cv3d'); if (c) c.style.display = srView === '3d' ? 'block' : 'none';
  if (!b) return;
  b.textContent = srView === '3d' ? '✦ 3D' : '2D';
  b.classList.toggle('is2d', srView !== '3d');
  b.setAttribute('aria-pressed', srView === '3d' ? 'true' : 'false');
}
function srSetView(v, persist) {
  srView = v === '2d' ? '2d' : '3d';
  if (persist !== false) { try { localStorage.setItem(SR_VIEW_KEY, srView); } catch (e) {} }
  srViewLabel();
  if (srView === '3d') sr3dEnsure();
}
function sr3dEnsure() {
  if (sr3d || sr3dLoading || typeof PWLoadThree !== 'function') {
    if (typeof PWLoadThree !== 'function' && !sr3d) sr3dFail();
    return;
  }
  sr3dLoading = true;
  PWLoadThree().then(function (THREE) {
    sr3dLoading = false;
    try { sr3dBuild(THREE); } catch (err) { sr3dFail(); }
  }).catch(function () { sr3dLoading = false; sr3dFail(); });
}
function sr3dFail() {
  /* 読み込めない環境では無言で2Dのままにせず、表示を2Dに切り替えて明示する */
  sr3dFailed = true;
  if (srView === '3d') srSetView('2d', false);
}
/* 画面ピクセル→ワールド変換。z=0 面が1:1投影。z<0 の背景は
   k=(camZ-z)/camZ 倍に拡大して置くと画面上の位置・大きさが設計どおりになる */
function sr3dK(z) { return (sr3d.camZ - z) / sr3d.camZ; }
function sr3dPos(obj, sx, sy, z) {
  var k = sr3dK(z);
  obj.position.set((sx - CW / 2) * k, (CH / 2 - sy) * k, z);
  return k;
}
function sr3dBuild(THREE) {
  var canvas = $('cv3d');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = false;
  if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03020a);
  scene.fog = new THREE.Fog(0x04030e, 700, 2200);
  var camera = new THREE.PerspectiveCamera(38, 1, 1, 4000);
  var S = { THREE: THREE, renderer: renderer, scene: scene, camera: camera, w: 0, h: 0, songId: '', camZ: 800, lastNotes: [], v3: new THREE.Vector3(), v3b: new THREE.Vector3() };
  sr3d = S; /* sr3dK / sr3dPos が参照するため先に公開する */
  /* 環境光・色ライトは背景を落とすため弱める。ノーツは自発光を上げて
     明るさを保つので、明度差はむしろ広がる */
  scene.add(new THREE.AmbientLight(0x8f82c8, 0.30));
  var key = new THREE.DirectionalLight(0xffffff, 0.95); key.position.set(180, 420, 600); scene.add(key);
  S.pinkLight = new THREE.PointLight(0xff5d8f, 0.35, 1400); S.pinkLight.position.set(-320, 160, 120); scene.add(S.pinkLight);
  S.cyanLight = new THREE.PointLight(0x3fd6ff, 0.35, 1400); S.cyanLight.position.set(320, 160, 120); scene.add(S.cyanLight);
  S.judgeLight = new THREE.PointLight(0xc084fc, 0.8, 700); S.judgeLight.position.set(0, -200, 160); scene.add(S.judgeLight);
  function std(col, rough, metal, emissive, ei) {
    return new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: metal, emissive: emissive || 0x000000, emissiveIntensity: ei || 0 });
  }
  /* ライトは従来構成のまま（種類を増やすとシェーダが重くなるため） */
  /* ---- 手続きテクスチャ＆素材（外部アセット不使用） ---- */
  function makeTex(w, h, draw, repX, repY) {
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    draw(cv.getContext('2d'), w, h);
    var tx = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
    if (repX) { tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(repX, repY || repX); }
    tx.anisotropy = 2;
    return tx;
  }
  S.makeTex = makeTex;
  // 鏡面のステージとマットなノーツは別の材質を維持。
  function envStd(col, rough, metal, emissive, ei, envI) {
    return new THREE.MeshStandardMaterial({
      color:col, roughness:rough, metalness:metal, emissive:emissive||0,
      emissiveIntensity:ei||0, envMapIntensity:envI??1
    });
  }
  /* 静的パーツを材質ごとに1メッシュへ統合（ドローコール削減） */
  function mergeParts(parts) {
    var byMat = new Map();
    parts.forEach(function (p) {
      var g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
      var m4 = p.m4 || new THREE.Matrix4().compose(
        new THREE.Vector3(p.x || 0, p.y || 0, p.z || 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx || 0, p.ry || 0, p.rz || 0)),
        new THREE.Vector3(p.sx === undefined ? 1 : p.sx, p.sy === undefined ? 1 : p.sy, p.sz === undefined ? 1 : p.sz));
      g.applyMatrix4(m4);
      if (!byMat.has(p.m)) byMat.set(p.m, []);
      byMat.get(p.m).push(g);
    });
    var grp = new THREE.Group();
    byMat.forEach(function (geos, mat) {
      var total = 0;
      geos.forEach(function (g) { total += g.getAttribute('position').count; });
      var pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
      var off = 0;
      geos.forEach(function (g) {
        var n = g.getAttribute('position').count;
        pos.set(g.getAttribute('position').array, off * 3);
        if (g.getAttribute('normal')) nor.set(g.getAttribute('normal').array, off * 3);
        if (g.getAttribute('uv')) uv.set(g.getAttribute('uv').array, off * 2);
        off += n;
      });
      var mg = new THREE.BufferGeometry();
      mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      mg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      mg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      grp.add(new THREE.Mesh(mg, mat));
    });
    return grp;
  }
  S.mergeParts = mergeParts;
  S.envStd = envStd;
  /* 星雲背景 */
  S.nebulaTex = makeTex(512, 512, function (x, w, h) {
    var g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1c1441'); g.addColorStop(0.55, '#0e0b29'); g.addColorStop(1, '#080724');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    var blobs = [[120, 130, 190, '255,93,143'], [400, 110, 200, '63,214,255'], [256, 300, 240, '124,92,255']];
    blobs.forEach(function (b) {
      var rg = x.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
      rg.addColorStop(0, 'rgba(' + b[3] + ',.05)'); rg.addColorStop(0.6, 'rgba(' + b[3] + ',.018)'); rg.addColorStop(1, 'rgba(' + b[3] + ',0)');
      x.fillStyle = rg; x.fillRect(0, 0, w, h);
    });
    for (var i = 0; i < 110; i++) {
      x.globalAlpha = 0.10 + ((i * 37) % 10) / 30;
      x.fillStyle = i % 7 === 0 ? '#ffd94d' : (i % 5 === 0 ? '#9be7ff' : '#ffffff');
      var r = (i % 11 === 0) ? 1.8 : 1;
      x.beginPath(); x.arc((i * 173) % w, (i * 269) % h, r, 0, 6.29); x.fill();
    }
    x.globalAlpha = 1;
    var vg = x.createRadialGradient(256, 256, 180, 256, 256, 380);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,4,.72)');
    x.fillStyle = vg; x.fillRect(0, 0, w, h);
  });
  /* カーボン織り（筐体・バッフル） */
  S.carbonTex = makeTex(128, 128, function (x, w, h) {
    x.fillStyle = '#14101f'; x.fillRect(0, 0, w, h);
    for (var yy = 0; yy < 8; yy++) for (var xx = 0; xx < 8; xx++) {
      var horiz = (xx + yy) % 2 === 0;
      var g = horiz ? x.createLinearGradient(xx * 16, yy * 16, xx * 16, yy * 16 + 16)
                    : x.createLinearGradient(xx * 16, yy * 16, xx * 16 + 16, yy * 16);
      g.addColorStop(0, '#241d3d'); g.addColorStop(0.5, '#3a2f63'); g.addColorStop(1, '#17122a');
      x.fillStyle = g; x.fillRect(xx * 16 + 0.5, yy * 16 + 0.5, 15, 15);
    }
  }, 3, 3);
  /* ヘアライン金属（トラス・フレーム・レール鞘） */
  S.brushedTex = makeTex(256, 64, function (x, w, h) {
    x.fillStyle = '#2a2444'; x.fillRect(0, 0, w, h);
    for (var i = 0; i < 340; i++) {
      x.strokeStyle = 'rgba(' + (i % 3 ? '190,180,255' : '90,80,150') + ',' + (0.05 + (i % 7) * 0.02) + ')';
      var yy = (i * 29) % h;
      x.beginPath(); x.moveTo(0, yy); x.lineTo(w, yy + ((i % 5) - 2)); x.stroke();
    }
  }, 2, 1);
  /* スピーカグリル（パンチングホール） */
  S.grilleTex = makeTex(128, 128, function (x, w, h) {
    x.fillStyle = '#191331'; x.fillRect(0, 0, w, h);
    for (var yy = 0; yy < 16; yy++) for (var xx = 0; xx < 16; xx++) {
      var cx2 = xx * 8 + (yy % 2 ? 6 : 2), cy2 = yy * 8 + 4;
      x.fillStyle = '#05030f'; x.beginPath(); x.arc(cx2, cy2, 2.1, 0, 6.29); x.fill();
      x.fillStyle = 'rgba(200,190,255,.35)'; x.beginPath(); x.arc(cx2 - 0.8, cy2 - 0.9, 0.8, 0, 6.29); x.fill();
    }
  }, 4, 4);
  /* ウーファーコーン（同心リブ＋放射リブ。旋盤UVのv方向が半径方向） */
  S.coneTex = makeTex(256, 128, function (x, w, h) {
    var g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#3d2f78'); g.addColorStop(0.5, '#241a52'); g.addColorStop(1, '#171038');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (var i = 0; i < 14; i++) {
      x.fillStyle = i % 2 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.28)';
      x.fillRect(0, i * 9.2, w, 4.2);
    }
    for (var j = 0; j < 48; j++) {
      x.fillStyle = 'rgba(190,175,255,.13)';
      x.fillRect(j * 5.33, 0, 1.6, h);
    }
  });
  /* レーン床（暗いカーボン＋微細グリッド。ノーツの読み取りを邪魔しない濃さ） */
  S.floorTex = makeTex(256, 512, function (x, w, h) {
    var g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#050316'); g.addColorStop(0.6, '#08051f'); g.addColorStop(1, '#0d082b');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (var yy = 0; yy < 32; yy++) for (var xx = 0; xx < 16; xx++) {
      x.fillStyle = (xx + yy) % 2 ? 'rgba(255,255,255,.008)' : 'rgba(0,0,0,.10)';
      x.fillRect(xx * 16, yy * 16, 16, 16);
    }
    x.strokeStyle = 'rgba(160,150,255,.035)'; x.lineWidth = 1;
    for (var gy = 0; gy <= 16; gy++) { x.beginPath(); x.moveTo(0, gy * 32); x.lineTo(w, gy * 32); x.stroke(); }
    var sheen = x.createLinearGradient(0, 0, w, 0);
    sheen.addColorStop(0, 'rgba(255,93,143,.018)'); sheen.addColorStop(0.5, 'rgba(255,255,255,.01)'); sheen.addColorStop(1, 'rgba(63,214,255,.018)');
    x.fillStyle = sheen; x.fillRect(0, 0, w, h);
  });
  /* 音響パネル（発光スリット込みで描き、Basic材質で軽く） */
  S.panelTexFor = function (glowCss) {
    return makeTex(128, 256, function (x, w, h) {
      x.fillStyle = '#120b2c'; x.fillRect(0, 0, w, h);
      for (var i = 0; i < 6; i++) {
        var px = 10 + i * 20;
        var g = x.createLinearGradient(px, 0, px + 12, 0);
        g.addColorStop(0, '#1d1444'); g.addColorStop(0.5, '#2c1f63'); g.addColorStop(1, '#150d33');
        x.fillStyle = g; x.fillRect(px, 6, 12, h - 12);
      }
      x.fillStyle = glowCss;
      for (var j = 0; j < 5; j++) x.fillRect(20 + j * 20, 10, 2.4, h - 20);
    });
  };
  /* デッキ前面LED（横グラデーション＋ドット） */
  S.deckTex = makeTex(512, 64, function (x, w, h) {
    x.fillStyle = '#100a28'; x.fillRect(0, 0, w, h);
    var g = x.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#ff5d8f'); g.addColorStop(0.35, '#9d6bff'); g.addColorStop(0.65, '#3fd6ff'); g.addColorStop(1, '#ffd94d');
    x.fillStyle = g; x.fillRect(0, 8, w, 5);
    for (var i = 0; i < 64; i++) { x.globalAlpha = 0.5 + (i % 4) * 0.14; x.beginPath(); x.arc(6 + i * 8, 34, 2.6, 0, 6.29); x.fill(); }
    x.globalAlpha = 1; x.fillStyle = 'rgba(255,255,255,.16)'; x.fillRect(0, h - 6, w, 2);
  });
  /* ガラス斜め反射（スクリーン面） */
  S.sheenTex = makeTex(256, 256, function (x, w, h) {
    x.clearRect(0, 0, w, h);
    var g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(0.32, 'rgba(255,255,255,.18)');
    g.addColorStop(0.48, 'rgba(255,255,255,0)'); g.addColorStop(0.72, 'rgba(255,255,255,.10)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  });
  /* 丸い星スプライト */
  S.sparkTex = makeTex(64, 64, function (x) {
    var g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.85)');
    g.addColorStop(0.55, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    x.fillStyle = 'rgba(255,255,255,.55)';
    x.fillRect(30.6, 2, 2.8, 60); x.fillRect(2, 30.6, 60, 2.8);
  });
  S.matMetal = envStd(0x4d4670, 0.34, 0.85); S.matMetal.map = S.brushedTex;
  S.matDarkMetal = envStd(0x322c52, 0.42, 0.8); S.matDarkMetal.map = S.brushedTex;
  S.matCarbon = envStd(0x554e7d, 0.5, 0.35, 0x000000, 0, 0.45); S.matCarbon.map = S.carbonTex;
  S.matBlack = envStd(0x0b0718, 0.62, 0.2);
  S.woofers = []; S.ledMats = []; S.lensMats = []; S.hangStars = [];
  /* 星空（背景の奥行き。レーン面より後ろだけに置き、ノーツには触れない） */
  var starN = 130, pos = new Float32Array(starN * 3), scol = new Float32Array(starN * 3);
  var palette = [new THREE.Color(0xffffff), new THREE.Color(0xffd94d), new THREE.Color(0x9be7ff), new THREE.Color(0xffb7d5)];
  for (var i = 0; i < starN; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 2600;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 1900;
    pos[i * 3 + 2] = -520 - Math.random() * 700;
    var c = palette[i % palette.length];
    scol[i * 3] = c.r; scol[i * 3 + 1] = c.g; scol[i * 3 + 2] = c.b;
  }
  var starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(scol, 3));
  S.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 3.5, map: S.sparkTex, vertexColors: true, transparent: true, opacity: 0.34, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(S.stars);
  /* 近景の大きめ星（視差のある2層目） */
  var starN2 = 22, pos2 = new Float32Array(starN2 * 3), scol2 = new Float32Array(starN2 * 3);
  for (var i2s = 0; i2s < starN2; i2s++) {
    pos2[i2s * 3] = (Math.random() - 0.5) * 2200;
    pos2[i2s * 3 + 1] = (Math.random() - 0.5) * 1700;
    pos2[i2s * 3 + 2] = -300 - Math.random() * 260;
    var c2s = palette[i2s % palette.length];
    scol2[i2s * 3] = c2s.r; scol2[i2s * 3 + 1] = c2s.g; scol2[i2s * 3 + 2] = c2s.b;
  }
  var starGeo2 = new THREE.BufferGeometry();
  starGeo2.setAttribute('position', new THREE.BufferAttribute(pos2, 3));
  starGeo2.setAttribute('color', new THREE.BufferAttribute(scol2, 3));
  S.stars2 = new THREE.Points(starGeo2, new THREE.PointsMaterial({ size: 6, map: S.sparkTex, vertexColors: true, transparent: true, opacity: 0.20, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(S.stars2);
  /* 星雲背景面（手続きテクスチャ） */
  S.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: S.nebulaTex, color: 0xede9ff, toneMapped: false, fog: false, depthWrite: false }));
  scene.add(S.backdrop);
  /* レーン面：2D drawField と同じ台形を、頂点カラーの立体面として作る。
     形は sr3dLayout が halfWAt から毎リサイズ時に正確に合わせる。
     台形の縁には厚みのあるネオンレール（押し出し）を付け、面自体は
     ノーツの読み取りを邪魔しない暗さに保つ */
  function quadMesh(mat) {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    var m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    scene.add(m);
    return m;
  }
  S.quadMesh = quadMesh;
  S.field = quadMesh(new THREE.MeshBasicMaterial({ map: S.floorTex, color: 0xa49dc4, fog: false }));
  S.field.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
  S.laneTints = [];
  for (var l = 0; l < 4; l++) {
    S.laneTints.push(quadMesh(new THREE.MeshBasicMaterial({ color: new THREE.Color(LANE_COLORS[l]), transparent: true, opacity: 0.03, depthWrite: false, fog: false })));
  }
  /* 仕切り線（細い面）と外側ネオンレール（発光する押し出し棒） */
  S.dividers = [];
  for (var d = 0; d <= 4; d++) {
    S.dividers.push(quadMesh(new THREE.MeshBasicMaterial({ color: 0xcdd8ff, transparent: true, opacity: d === 0 || d === 4 ? 0 : 0.30, depthWrite: false, fog: false })));
  }
  S.rails = [0xff5d8f, 0x3fd6ff].map(function (col) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 14), envStd(col, 0.22, 0.15, col, 1.05, 0.5));
    m.frustumCulled = false; scene.add(m); return m;
  });
  /* レールの金属鞘＋端キャップ＋留めボルト（レーン縁の造形。位置・形は従来どおり） */
  S.railCases = [0, 1].map(function () {
    var m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 10), S.matDarkMetal);
    m.frustumCulled = false; scene.add(m); return m;
  });
  S.railCaps = [];
  [0xff5d8f, 0x3fd6ff].forEach(function (col) {
    for (var e = 0; e < 2; e++) {
      var cap = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), envStd(col, 0.2, 0.3, col, 1.2, 0.6));
      cap.frustumCulled = false; scene.add(cap); S.railCaps.push(cap);
    }
  });
  S.railBolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 10), S.matMetal, 24);
  S.railBolts.frustumCulled = false; scene.add(S.railBolts);
  /* 消失点グロー＋判定ライン下の光だまり（加算スプライト） */
  S.glowTex = (function () {
    var cv2 = document.createElement('canvas'); cv2.width = cv2.height = 128;
    var x2 = cv2.getContext('2d');
    var g2 = x2.createRadialGradient(64, 64, 0, 64, 64, 64);
    g2.addColorStop(0, 'rgba(255,255,255,1)'); g2.addColorStop(0.4, 'rgba(255,255,255,.45)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
    x2.fillStyle = g2; x2.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv2);
  })();
  function glowSprite3d(col, opacity) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: S.glowTex, color: col, transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    m.frustumCulled = false; scene.add(m); return m;
  }
  S.glowSprite3d = glowSprite3d;
  S.vanishGlow = glowSprite3d(0xd2c8ff, 0.06);
  S.judgeGlow = glowSprite3d(0x9d7bff, 0.12);
  /* ビート／流れ線：2D drawField の横流れ線と同じ位置（noteY）に流す */
  S.beatBars = [];
  for (var b = 0; b < 8; b++) {
    var bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xbdd2ff, transparent: true, opacity: 0.2, depthWrite: false, fog: false }));
    bar.frustumCulled = false; bar.visible = false; scene.add(bar); S.beatBars.push(bar);
  }
  /* 奥のステージ：発光リング＋曲スクリーン＋スピーカータワー。
     すべてレーン面（z=0）より後ろ。画面上の配置は sr3dLayout が決める */
  S.ring1 = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 10, 72), envStd(0xff5d8f, 0.22, 0.45, 0xff5d8f, 0.85, 0.8));
  scene.add(S.ring1);
  S.ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.80, 0.013, 10, 64), envStd(0x3fd6ff, 0.22, 0.45, 0x3fd6ff, 0.85, 0.8));
  scene.add(S.ring2);
  /* 背景整理：発光リング＋マーキー電球はレーン背面の情報量が多いため非表示 */
  S.ring1.visible = false; S.ring2.visible = false;
  /* マーキー電球（リング子要素のインスタンス。リング拡縮・回転に追従） */
  [[S.ring1, 1, 44, 0xffd94d], [S.ring2, 0.80, 36, 0xffffff]].forEach(function (cfg) {
    var beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.021, 8, 6),
      envStd(0xffffff, 0.25, 0.1, cfg[3], 1.5), cfg[2]);
    var m4 = new THREE.Matrix4();
    for (var bi2 = 0; bi2 < cfg[2]; bi2++) {
      var ang = bi2 / cfg[2] * Math.PI * 2;
      m4.makeTranslation(Math.cos(ang) * cfg[1], Math.sin(ang) * cfg[1], 0.012);
      beads.setMatrixAt(bi2, m4);
    }
    beads.instanceMatrix.needsUpdate = true;
    cfg[0].add(beads);
  });
  S.screenCanvas = document.createElement('canvas'); S.screenCanvas.width = 512; S.screenCanvas.height = 288;
  S.screenTex = new THREE.CanvasTexture(S.screenCanvas);
  if (THREE.SRGBColorSpace) S.screenTex.colorSpace = THREE.SRGBColorSpace;
  S.screenFrame = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.06), envStd(0x1c1738, 0.38, 0.7, 0x7c5cff, 0.05, 0.9));
  S.screenFrame.material.map = S.brushedTex;
  scene.add(S.screenFrame);
  S.screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: S.screenTex, color: 0x9a94b8, transparent: true, opacity: 0.16, fog: false }));
  scene.add(S.screen);
  /* スクリーンのLED縁取り＋コーナーブラケット＋ガラス反射 */
  S.screenTrimMat = envStd(0x9d6bff, 0.25, 0.2, 0x9d6bff, 1.25);
  S.ledMats.push(S.screenTrimMat);
  S.screenTrims = [0, 1, 2, 3].map(function () {
    var m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), S.screenTrimMat);
    m.frustumCulled = false; scene.add(m); return m;
  });
  S.screenCorners = [0, 1, 2, 3].map(function () {
    var m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), S.matMetal);
    m.frustumCulled = false; scene.add(m); return m;
  });
  S.screenSheen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: S.sheenTex, transparent: true, opacity: 0.10, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  S.screenSheen.frustumCulled = false; scene.add(S.screenSheen);
  /* 背景整理：スクリーンの枠・LED縁取り・コーナー・ガラス反射は非表示
     （枠はライティングで明るい板に見えてしまうため）。
     スクリーン本体だけを暗く残す */
  S.screenFrame.visible = false;
  S.screenTrims.forEach(function (m) { m.visible = false; });
  S.screenCorners.forEach(function (m) { m.visible = false; });
  S.screenSheen.visible = false;
  /* スピーカータワー：面取り筐体＋バッフル＋サラウンド/旋盤コーン/
     ダストキャップ＋ホーンツイーター＋バスレフポート＋LED＋ネジ＋
     フライングフレーム＋ケーブル＋台座（全て手続き造形） */
  var cabShape = new THREE.Shape();
  (function () {
    var w2 = 0.15, h2 = 0.17, r2 = 0.035;
    cabShape.moveTo(-w2 + r2, -h2); cabShape.lineTo(w2 - r2, -h2); cabShape.absarc(w2 - r2, -h2 + r2, r2, -Math.PI / 2, 0, false);
    cabShape.lineTo(w2, h2 - r2); cabShape.absarc(w2 - r2, h2 - r2, r2, 0, Math.PI / 2, false);
    cabShape.lineTo(-w2 + r2, h2); cabShape.absarc(-w2 + r2, h2 - r2, r2, Math.PI / 2, Math.PI, false);
    cabShape.lineTo(-w2, -h2 + r2); cabShape.absarc(-w2 + r2, -h2 + r2, r2, Math.PI, Math.PI * 1.5, false);
  })();
  var cabGeo = new THREE.ExtrudeGeometry(cabShape, { depth: 0.19, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 2, curveSegments: 6 });
  cabGeo.translate(0, 0, -0.095);
  var baffleGeo = new THREE.PlaneGeometry(0.255, 0.295);
  var surroundGeo = new THREE.TorusGeometry(0.104, 0.019, 10, 28);
  var conePts = [];
  [[0.102, 0], [0.096, 0.014], [0.082, 0.028], [0.062, 0.040], [0.042, 0.048], [0.034, 0.052]].forEach(function (p) { conePts.push(new THREE.Vector2(p[0], p[1])); });
  var wooferGeo = new THREE.LatheGeometry(conePts, 28);
  var capGeo = new THREE.SphereGeometry(0.040, 16, 12);
  var hornGeo = new THREE.CylinderGeometry(0.046, 0.020, 0.045, 24, 1, true);
  var domeGeo = new THREE.SphereGeometry(0.021, 16, 12);
  var portGeo = new THREE.CylinderGeometry(0.027, 0.027, 0.02, 20);
  var ledGeo = new THREE.BoxGeometry(0.011, 0.28, 0.012);
  var plateGeo = new THREE.BoxGeometry(0.09, 0.020, 0.008);
  S.towers = [-1, 1].map(function (sgn) {
    var accent = sgn < 0 ? 0xff5d8f : 0x3fd6ff;
    var tower = new THREE.Group();
    /* 外側のスピーカーだけ縁を照らし、中央のレーンには装飾を重ねない */
    var cabMat = envStd(0xb5ade2, 0.26, 0.56, accent, 0.078, 1.1); cabMat.map = S.carbonTex;
    var baffleMat = envStd(0xaa9ac5, 0.56, 0.23, 0x000000, 0, 0.35); baffleMat.map = S.grilleTex;
    var coneMat = envStd(0xd4cfeb, 0.3, 0.43, accent, 0.115, 1.15); coneMat.map = S.coneTex; coneMat.side = THREE.DoubleSide;
    var surroundMat = envStd(0x342b48, 0.55, 0.15, accent, 0.064);
    var capMat = envStd(new THREE.Color(accent).multiplyScalar(0.38).getHex(), 0.24, 0.55, accent, 0.16, 1.0);
    var ledMat = envStd(accent, 0.25, 0.1, accent, 0.35); S.ledMats.push(ledMat);
    var screwPos = [], parts = [];
    for (var k = 0; k < 3; k++) {
      var cy3 = -0.36 + k * 0.36;
      parts.push({ g: cabGeo, m: cabMat, y: cy3 });
      parts.push({ g: baffleGeo, m: baffleMat, y: cy3, z: 0.112 });
      /* ウーファー一式（ビートで微振動させるためグループ化） */
      var wf = mergeParts([
        { g: surroundGeo, m: surroundMat },
        { g: wooferGeo, m: coneMat, z: 0.004, rx: -Math.PI / 2 },
        { g: capGeo, m: capMat, z: -0.019, sz: 0.76 },
        { g: new THREE.TorusGeometry(0.124, 0.005, 8, 36), m: ledMat, z: 0.002 }
      ]);
      wf.position.set(0, cy3 - 0.032, 0.116);
      tower.add(wf); S.woofers.push(wf);
      /* ホーンツイーター＋ドーム／バスレフポート＋プレート＋側面LED */
      parts.push({ g: hornGeo, m: S.matDarkMetal, y: cy3 + 0.118, z: 0.122, rx: Math.PI / 2 });
      parts.push({ g: domeGeo, m: capMat, y: cy3 + 0.118, z: 0.112, sz: 0.6 });
      parts.push({ g: portGeo, m: S.matBlack, x: -sgn * 0.088, y: cy3 - 0.128, z: 0.114, rx: Math.PI / 2 });
      parts.push({ g: new THREE.TorusGeometry(0.027, 0.004, 8, 20), m: S.matMetal, x: -sgn * 0.088, y: cy3 - 0.128, z: 0.122 });
      parts.push({ g: plateGeo, m: ledMat, x: sgn * 0.055, y: cy3 - 0.142, z: 0.116 });
      parts.push({ g: ledGeo, m: ledMat, x: sgn * 0.141, y: cy3, z: 0.10 });
      [[-0.125, -0.145], [0.125, -0.145], [-0.125, 0.145], [0.125, 0.145]].forEach(function (sp) {
        screwPos.push([sp[0], cy3 + sp[1], 0.118]);
      });
    }
    var screws = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.008, 10), S.matMetal, screwPos.length);
    var m4s = new THREE.Matrix4(), q4 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
    screwPos.forEach(function (sp, si3) {
      m4s.compose(new THREE.Vector3(sp[0], sp[1], sp[2]), q4, new THREE.Vector3(1, 1, 1));
      screws.setMatrixAt(si3, m4s);
    });
    screws.instanceMatrix.needsUpdate = true; tower.add(screws);
    /* フライングフレーム＋台座＋脚＋ケーブル（静的部は材質ごとに統合） */
    [-1, 1].forEach(function (fx) {
      parts.push({ g: new THREE.BoxGeometry(0.018, 1.14, 0.03), m: S.matDarkMetal, x: fx * 0.175, z: 0.02 });
    });
    [-0.57, 0.57].forEach(function (fy) {
      parts.push({ g: new THREE.BoxGeometry(0.37, 0.022, 0.03), m: S.matDarkMetal, y: fy, z: 0.02 });
    });
    parts.push({ g: new THREE.BoxGeometry(0.40, 0.045, 0.30), m: S.matDarkMetal, y: -0.615 });
    parts.push({ g: new THREE.BoxGeometry(0.40, 0.010, 0.012), m: ledMat, y: -0.60, z: 0.155 });
    [-0.16, 0.16].forEach(function (fx2) {
      parts.push({ g: new THREE.CylinderGeometry(0.028, 0.034, 0.035, 12), m: S.matBlack, x: fx2, y: -0.655, z: 0.08 });
    });
    var cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sgn * 0.10, -0.48, -0.10),
      new THREE.Vector3(sgn * 0.24, -0.62, -0.06),
      new THREE.Vector3(sgn * 0.30, -0.86, 0.02),
      new THREE.Vector3(sgn * 0.20, -1.02, 0.10)
    ]);
    parts.push({ g: new THREE.TubeGeometry(cableCurve, 20, 0.011, 7), m: S.matBlack });
    tower.add(mergeParts(parts));
    tower.rotation.y = -sgn * 0.26;
    scene.add(tower);
    return tower;
  });
  /* 両脇の光柱＋頂点オーブ（ビートで明滅。レーン外側だけ） */
  S.stagePillars = [];
  for (var p = 0; p < 6; p++) {
    var side = p % 2 === 0 ? -1 : 1;
    var col = side < 0 ? 0xff5d8f : 0x3fd6ff;
    var pil = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 1, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    pil.userData = { side: side, row: Math.floor(p / 2) };
    scene.add(pil); S.stagePillars.push(pil);
    var orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.038), envStd(col, 0.18, 0.3, col, 1.05, 1.0));
    /* 八面体は面法線でファセットが出るため flatShading 不要（シェーダ種類削減） */
    orb.userData = { side: side, row: Math.floor(p / 2), orb: true, ph: p * 1.3 };
    scene.add(orb); S.stagePillars.push(orb);
    /* オーブの軌道リング（2本交差、統合済み） */
    var cageMat = envStd(col, 0.25, 0.6, col, 0.45, 0.9);
    var cage = mergeParts([0, Math.PI / 2.6].map(function (rx) {
      return { g: new THREE.TorusGeometry(0.056, 0.004, 6, 28), m: cageMat, rx: rx + 0.5 };
    }));
    cage.userData = { side: side, row: Math.floor(p / 2), cage: true, ph: p * 1.3 };
    scene.add(cage); S.stagePillars.push(cage);
    /* 台座（円錐台＋発光リング） */
    var base = mergeParts([
      { g: new THREE.CylinderGeometry(0.045, 0.085, 0.09, 16), m: S.matDarkMetal },
      { g: new THREE.TorusGeometry(0.072, 0.008, 8, 28), m: envStd(col, 0.25, 0.2, col, 1.3), y: 0.045, rx: Math.PI / 2 },
      { g: new THREE.CylinderGeometry(0.052, 0.062, 0.018, 16), m: envStd(col, 0.3, 0.1, col, 0.9), y: -0.02 }
    ]);
    base.userData = { side: side, row: Math.floor(p / 2), base: true };
    scene.add(base); S.stagePillars.push(base);
  }
  /* 浮遊クリスタル（レーン外側の余白にだけ漂わせる） */
  S.crystals = [];
  for (var ci = 0; ci < 10; ci++) {
    var ccol = [0xff5d8f, 0x3fd6ff, 0xffd94d, 0x9d6bff][ci % 4];
    var cryMat = envStd(new THREE.Color(ccol).multiplyScalar(0.32).getHex(), 0.16, 0.35, ccol, 0.42, 1.1);
    /* 不透明＋面法線ファセット（シェーダ種類とソート負荷を削減） */
    var cry = new THREE.Mesh(new THREE.OctahedronGeometry(1), cryMat);
    /* 稜線＋内側コアで宝石らしく */
    var edges = new THREE.LineSegments(new THREE.EdgesGeometry(cry.geometry),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, fog: false }));
    edges.scale.set(1.01, 1.01, 1.01); cry.add(edges);
    var core2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), envStd(0xffffff, 0.2, 0.1, ccol, 1.8));
    cry.add(core2);
    cry.userData = { ph: ci * 1.37, side: ci % 2 === 0 ? -1 : 1, row: ci };
    scene.add(cry); S.crystals.push(cry);
  }
  /* スポットライトの光錐（上部から。薄く、ノーツの上には重ねない濃さ） */
  S.spots = [];
  for (var si = 0; si < 4; si++) {
    var scol2 = [0xff5d8f, 0xffd94d, 0x3fd6ff, 0x9d6bff][si];
    var cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: scol2, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    cone2.userData = { idx: si };
    scene.add(cone2); S.spots.push(cone2);
  }
  /* スポット器具（ヨーク＋缶＋レンズ＋バンドア）。光錐の上端に置く */
  S.fixtures = [0xff5d8f, 0xffd94d, 0x3fd6ff, 0x9d6bff].map(function (col, fi2) {
    var parts = [];
    var canMat = envStd(0x241a52, 0.4, 0.7, col, 0.10, 0.9); canMat.map = S.brushedTex;
    var lensMat = envStd(col, 0.2, 0.1, col, 2.0); S.lensMats.push(lensMat);
    var doorMat = envStd(0x17102e, 0.6, 0.5); doorMat.side = THREE.DoubleSide;
    var canM = new THREE.Matrix4().compose(new THREE.Vector3(0, 0, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.62, 0, (fi2 - 1.5) * -0.16)),
      new THREE.Vector3(1, 1, 1));
    function canPart(geo, mat, x, y, z, rx, rz) {
      var local = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, 0, rz || 0)),
        new THREE.Vector3(1, 1, 1));
      parts.push({ g: geo, m: mat, m4: canM.clone().multiply(local) });
    }
    parts.push({ g: new THREE.BoxGeometry(0.012, 0.11, 0.02), m: S.matDarkMetal, x: -0.062, y: 0.03 });
    parts.push({ g: new THREE.BoxGeometry(0.012, 0.11, 0.02), m: S.matDarkMetal, x: 0.062, y: 0.03 });
    parts.push({ g: new THREE.BoxGeometry(0.14, 0.016, 0.02), m: S.matDarkMetal, y: 0.09 });
    parts.push({ g: new THREE.BoxGeometry(0.035, 0.05, 0.035), m: S.matMetal, y: 0.12 });
    canPart(new THREE.CylinderGeometry(0.052, 0.042, 0.13, 20), canMat, 0, 0, 0);
    canPart(new THREE.TorusGeometry(0.052, 0.008, 8, 24), S.matMetal, 0, 0.065, 0, Math.PI / 2);
    canPart(new THREE.CircleGeometry(0.047, 24), lensMat, 0, 0.066, 0, -Math.PI / 2);
    canPart(new THREE.CircleGeometry(0.020, 16), envStd(0xffffff, 0.2, 0.0, 0xffffff, 2.2), 0, 0.068, 0, -Math.PI / 2);
    [-1, 1].forEach(function (bd) {
      canPart(new THREE.PlaneGeometry(0.10, 0.07), doorMat, bd * 0.075, 0.085, 0, 0, bd * 0.7);
    });
    [-0.062, 0.062].forEach(function (kx) {
      parts.push({ g: new THREE.CylinderGeometry(0.016, 0.016, 0.02, 10), m: S.matMetal, x: kx, rz: Math.PI / 2 });
    });
    var g = mergeParts(parts);
    g.userData = { idx: fi2 };
    scene.add(g);
    return g;
  });
  /* 音響パネル壁（両脇・最奥） */
  S.panels = [-1, 1].map(function (sgn) {
    var col = sgn < 0 ? 0xff5d8f : 0x3fd6ff;
    var g = new THREE.Group();
    var pm = new THREE.MeshBasicMaterial({ map: S.panelTexFor(sgn < 0 ? '#ff5d8f' : '#3fd6ff'), color: 0x6f68a0, fog: false });
    g = mergeParts([
      { g: new THREE.BoxGeometry(1, 1, 0.05), m: pm },
      { g: new THREE.BoxGeometry(1.04, 0.025, 0.07), m: S.matDarkMetal, y: 0.51 },
      { g: new THREE.BoxGeometry(1.04, 0.025, 0.07), m: S.matDarkMetal, y: -0.51 }
    ]);
    g.userData = { side: sgn };
    scene.add(g);
    return g;
  });
  /* 照明トラス（上下コード＋斜材＋縦材） */
  S.truss = (function () {
    var parts = [];
    function bar(x1, y1, x2, y2, r) {
      var len = Math.hypot(x2 - x1, y2 - y1);
      parts.push({ g: new THREE.CylinderGeometry(r, r, len, 8), m: S.matMetal,
        x: (x1 + x2) / 2, y: (y1 + y2) / 2, rz: Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2 });
    }
    bar(-0.55, 0.035, 0.55, 0.035, 0.009);
    bar(-0.55, -0.035, 0.55, -0.035, 0.009);
    var nSeg = 14;
    for (var ti3 = 0; ti3 <= nSeg; ti3++) {
      var tx = -0.55 + ti3 / nSeg * 1.1;
      bar(tx, -0.035, tx, 0.035, 0.005);
      if (ti3 < nSeg) {
        var tx2 = -0.55 + (ti3 + 1) / nSeg * 1.1;
        if (ti3 % 2 === 0) bar(tx, -0.035, tx2, 0.035, 0.0045);
        else bar(tx, 0.035, tx2, -0.035, 0.0045);
      }
    }
    [-0.55, 0.55].forEach(function (ex) {
      parts.push({ g: new THREE.BoxGeometry(0.02, 0.11, 0.05), m: S.matDarkMetal, x: ex });
    });
    var g = mergeParts(parts);
    scene.add(g);
    return g;
  })();
  /* トラスから吊る星オーナメント（両脇のみ。レーン上には吊らない） */
  var starShape = new THREE.Shape();
  for (var sp2 = 0; sp2 < 10; sp2++) {
    var ang2 = sp2 / 10 * Math.PI * 2 - Math.PI / 2;
    var rad2 = sp2 % 2 === 0 ? 1 : 0.45;
    var px2 = Math.cos(ang2) * rad2, py2 = Math.sin(ang2) * rad2;
    if (sp2 === 0) starShape.moveTo(px2, py2); else starShape.lineTo(px2, py2);
  }
  starShape.closePath();
  var starOrnGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 1 });
  starOrnGeo.translate(0, 0, -0.11);
  [[-0.44, 0.16, 0xffd94d], [-0.345, 0.24, 0xff5d8f], [0.345, 0.20, 0x3fd6ff], [0.44, 0.13, 0x9d6bff]].forEach(function (cfg, hi) {
    var g = new THREE.Group();
    var wire = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 1, 6), S.matMetal);
    wire.position.y = -0.5; g.add(wire);
    var star = new THREE.Mesh(starOrnGeo, envStd(cfg[2], 0.22, 0.4, cfg[2], 1.1, 0.9));
    star.position.y = -1.06; g.add(star);
    g.userData = { fx: cfg[0], drop: cfg[1], ph: hi * 1.9, star: star };
    scene.add(g); S.hangStars.push(g);
  });
  /* ステージデッキ（前面LED＋段差。レーン台形の後ろ） */
  S.deck = (function () {
    var topMat = envStd(0x7a72b0, 0.5, 0.4, 0x000000, 0, 0.5); topMat.map = S.carbonTex;
    var parts = [
      { g: new THREE.BoxGeometry(1, 0.16, 0.34), m: topMat },
      { g: new THREE.PlaneGeometry(1, 0.16), m: new THREE.MeshBasicMaterial({ map: S.deckTex, fog: false }), z: 0.172 },
      { g: new THREE.BoxGeometry(1.01, 0.018, 0.36), m: S.matMetal, y: 0.085 }
    ];
    [-1, 1].forEach(function (sgn) {
      for (var st = 0; st < 2; st++) {
        parts.push({ g: new THREE.BoxGeometry(0.10, 0.05 + st * 0.045, 0.30), m: S.matDarkMetal,
          x: sgn * (0.55 + st * 0.02), y: -0.055 + st * 0.02, z: 0.02 });
      }
    });
    var g = mergeParts(parts);
    scene.add(g);
    return g;
  })();
  /* 星雲の色だまり（上部両隅・加算） */
  S.nebulaGlows = [glowSprite3d(0xff5d8f, 0.10), glowSprite3d(0x3fd6ff, 0.10)];
  /* 背景整理（2026-12-12）：光柱・オーブ・クリスタル・スポット光錐／器具・
     音響パネル・照明トラス・吊り星・ステージデッキ・星雲グローは全て非表示。
     残す背景は暗い星空・暗い曲スクリーン・スピーカーのシルエットだけにし、
     レーン背面はほぼ無地の暗色にする。配置計算（sr3dLayout）と
     アニメーション（sr3dRender）はそのまま回るが描画されない */
  S.stagePillars.forEach(function (o) { o.visible = false; });
  S.crystals.forEach(function (o) { o.visible = false; });
  S.spots.forEach(function (o) { o.visible = false; });
  S.fixtures.forEach(function (o) { o.visible = false; });
  S.panels.forEach(function (o) { o.visible = false; });
  S.truss.visible = false;
  // Keep ornament centres on the side walls, clear of the four lanes.
  S.hangStars.forEach(function(o){ o.visible=true; });
  S.deck.visible = false;
  S.nebulaGlows.forEach(function (o) { o.material.opacity = .095; });
  /* ---- ノーツ用プール（毎フレーム生成しない） ----
     ノーツは押し出し成形の立体ピル。単位形状（幅3×高さ1）を
     noteVisual の w/h に合わせて拡縮するので、外形矩形と中心は
     2Dノーツと完全一致し、厚み・光沢・白芯だけが3Dになる */
  /* ノーツは背景を落としたぶん自発光・グロー・不透明度を上げ、
     画面で一番明るい要素にする（大きさ・軌道・速度は不変） */
  S.laneMats = LANE_COLORS.map(function (hex) {
    var c = new THREE.Color(hex);
    return std(c.clone().multiplyScalar(0.95).getHex(), 0.32, 0.05, c.getHex(), 0.92);
  });
  S.flickMat = std(new THREE.Color(FLICK_COL).multiplyScalar(0.95).getHex(), 0.32, 0.05, new THREE.Color(FLICK_COL).getHex(), 1.05);
  S.coreMat = std(0xf5f0ff, 0.22, 0.05, 0xffffff, 0.85);
  S.longMats = LANE_COLORS.map(function (hex) {
    var c = new THREE.Color(hex);
    var m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.97, fog: false });
    return m;
  });
  S.glowMats = LANE_COLORS.map(function (hex) {
    return new THREE.MeshBasicMaterial({ map: S.glowTex, color: new THREE.Color(hex), transparent: true, opacity: 0.66, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  });
  S.flickGlowMat = new THREE.MeshBasicMaterial({ map: S.glowTex, color: new THREE.Color(FLICK_COL), transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  function pool(n, maker) {
    var a = [];
    for (var i2 = 0; i2 < n; i2++) { var o = maker(); o.visible = false; o.frustumCulled = false; scene.add(o); a.push(o); }
    return a;
  }
  /* ピル形状：幅3・高さ1・両端半円。押し出し深さ0.34＋面取りで立体感を出す */
  var pillShape = new THREE.Shape();
  pillShape.moveTo(-1, -0.5); pillShape.lineTo(1, -0.5);
  pillShape.absarc(1, 0, 0.5, -Math.PI / 2, Math.PI / 2, false);
  pillShape.lineTo(-1, 0.5);
  pillShape.absarc(-1, 0, 0.5, Math.PI / 2, Math.PI * 1.5, false);
  var pillGeo = new THREE.ExtrudeGeometry(pillShape, { depth: 0.30, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.055, bevelSegments: 2, curveSegments: 20 });
  pillGeo.translate(0, 0, -0.15);
  var coreGeo = new THREE.BoxGeometry(1.8, 0.20, 0.10);
  var glossGeo = new THREE.PlaneGeometry(2.7, 0.42);
  var glossMat = new THREE.MeshBasicMaterial({ map: S.glowTex, color: 0xffffff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  function makeNoteGroup(isFlick, isLong) {
    var g = new THREE.Group();
    var glow = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 1.9), S.glowMats[0]);
    glow.position.z = -0.30; g.add(glow);
    if (isLong) { /* ロング頭の二重リング（2Dと同じ白＋レーン色の輪郭） */
      var ringW = new THREE.Mesh(pillGeo, S.coreMat); ringW.scale.set(1.06, 1.30, 0.55); ringW.position.z = -0.10; g.add(ringW);
    }
    var body = new THREE.Mesh(pillGeo, isFlick ? S.flickMat : S.laneMats[0]);
    g.add(body);
    var gloss = new THREE.Mesh(glossGeo, glossMat); gloss.position.set(0, 0.22, 0.30); g.add(gloss);
    if (isLong) {
      [-0.16, 0.16].forEach(function (oy) {
        var bar2 = new THREE.Mesh(coreGeo, S.coreMat); bar2.position.set(0, oy, 0.26); bar2.scale.y = 0.8; g.add(bar2);
      });
    } else if (!isFlick) {
      var core = new THREE.Mesh(coreGeo, S.coreMat); core.position.z = 0.26; g.add(core);
    }
    g.userData = { body: body, glow: glow };
    return g;
  }
  S.tapPool = pool(48, function () { return makeNoteGroup(false, false); });
  S.longHeadPool = pool(16, function () { return makeNoteGroup(false, true); });
  /* フリック：ピル本体＋押し出しシェブロン（2Dと同じ山形・白縁） */
  var chevShape = new THREE.Shape();
  chevShape.moveTo(-1.05, -0.55); chevShape.lineTo(0, 0.62); chevShape.lineTo(1.05, -0.55);
  chevShape.lineTo(0.72, -0.55); chevShape.lineTo(0, 0.24); chevShape.lineTo(-0.72, -0.55);
  chevShape.closePath();
  var chevGeo = new THREE.ExtrudeGeometry(chevShape, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 1 });
  S.flickPool = pool(20, function () {
    var g = makeNoteGroup(true, false);
    var chevW = new THREE.Mesh(chevGeo, S.coreMat);
    chevW.scale.set(1.14, 1.14, 0.7); chevW.position.set(0, 0.78, -0.06); g.add(chevW);
    var chev = new THREE.Mesh(chevGeo, S.flickMat);
    chev.position.set(0, 0.78, 0.02); g.add(chev);
    var chevCore = new THREE.Mesh(chevGeo, S.coreMat);
    chevCore.scale.set(0.55, 0.55, 0.5); chevCore.position.set(0, 0.10, 0.28); g.add(chevCore);
    return g;
  });
  /* ロング本体：2Dと同じテーパー帯を帯状ジオメトリで（芯の帯も併せて） */
  function ribbonMesh(mat) {
    var seg = 12, g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.BufferAttribute(new Float32Array((seg + 1) * 2 * 3), 3));
    var idx = [];
    for (var s3 = 0; s3 < seg; s3++) { var a3 = s3 * 2; idx.push(a3, a3 + 1, a3 + 2, a3 + 1, a3 + 3, a3 + 2); }
    g2.setIndex(idx);
    var m = new THREE.Mesh(g2, mat);
    m.frustumCulled = false;
    return m;
  }
  S.longPool = pool(16, function () {
    var g = new THREE.Group();
    var body = ribbonMesh(S.longMats[0]); g.add(body);
    var core = ribbonMesh(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, depthWrite: false, fog: false }));
    core.position.z = 0.06; g.add(core);
    g.userData = { body: body, core: core };
    return g;
  });
  /* 終端キャップ：カメラを向いた円柱＋白リング＋エンドバー（2D drawNoteCap と同じ形） */
  S.capPool = pool(16, function () {
    var g = new THREE.Group();
    var disc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.42, 28), S.laneMats[0]);
    disc.rotation.x = Math.PI / 2; g.add(disc);
    var ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.13, 10, 36), S.coreMat);
    ring.position.z = 0.22; g.add(ring);
    var bar3 = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.34, 0.16), S.coreMat);
    bar3.position.z = 0.30; g.add(bar3);
    g.userData = { disc: disc, ring: ring, bar: bar3 };
    return g;
  });
  S.linkPool = pool(12, function () {
    return new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, depthWrite: false, fog: false }));
  });
  /* ヒット光柱：ノーツの背後（z<0）に置くグラデーション面。
     旧円柱のようにレーンを覆わず、薄く短く消える */
  S.pillarTex = (function () {
    var cv3 = document.createElement('canvas'); cv3.width = 64; cv3.height = 128;
    var x3 = cv3.getContext('2d');
    var gv = x3.createLinearGradient(0, 0, 0, 128);
    gv.addColorStop(0, 'rgba(255,255,255,0)'); gv.addColorStop(1, 'rgba(255,255,255,1)');
    x3.fillStyle = gv; x3.fillRect(0, 0, 64, 128);
    var gh = x3.createLinearGradient(0, 0, 64, 0);
    gh.addColorStop(0, 'rgba(0,0,0,1)'); gh.addColorStop(0.25, 'rgba(0,0,0,0)');
    gh.addColorStop(0.75, 'rgba(0,0,0,0)'); gh.addColorStop(1, 'rgba(0,0,0,1)');
    x3.globalCompositeOperation = 'destination-out';
    x3.fillStyle = gh; x3.fillRect(0, 0, 64, 128);
    return new THREE.CanvasTexture(cv3);
  })();
  S.fxPillars = pool(8, function () {
    return new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: S.pillarTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  });
  sr3dScreenUpdate(true);
  sr3dLayout();
}
function sr3dScreenUpdate(force) {
  if (!sr3d) return;
  var s = curSong || songById(selSong);
  if (!s || (!force && sr3d.songId === s.id)) return;
  sr3d.songId = s.id;
  var x = sr3d.screenCanvas.getContext('2d');
  var g = x.createLinearGradient(0, 0, 512, 288);
  g.addColorStop(0, s.jcol[0]); g.addColorStop(1, s.jcol[1]);
  x.fillStyle = g; x.fillRect(0, 0, 512, 288);
  x.fillStyle = 'rgba(3,1,12,.96)'; x.fillRect(0, 0, 512, 288);
  /* 背景整理：同心リング・イコライザー・走査線・星は描かず、曲色の
     にじみと絵文字・曲名だけを薄く残す（遠方ノーツを邪魔しない） */
  [[110, 70, s.jcol[0]], [410, 60, s.jcol[1]]].forEach(function (nb) {
    var rg2 = x.createRadialGradient(nb[0], nb[1], 0, nb[0], nb[1], 170);
    rg2.addColorStop(0, nb[2]); rg2.addColorStop(1, 'rgba(0,0,0,0)');
    x.globalAlpha = 0.10; x.fillStyle = rg2; x.fillRect(0, 0, 512, 288);
  });
  x.globalAlpha = 0.34; x.textAlign = 'center';
  x.font = '92px sans-serif'; x.fillText(s.emo, 256, 138);
  x.globalAlpha = 0.55;
  x.font = '900 34px sans-serif'; x.fillStyle = '#ffffff';
  x.fillText(s.title, 256, 205);
  x.font = '700 20px sans-serif'; x.fillStyle = 'rgba(255,255,255,.38)';
  x.fillText('✦ STAR RHYTHM ✦', 256, 244);
  x.globalAlpha = 1;
  sr3d.screenTex.needsUpdate = true;
}
/* 四角形メッシュの4頂点を画面座標（左上・右上・右下・左下）で置く */
function sr3dSetQuad(mesh, pts, z) {
  var pa = mesh.geometry.getAttribute('position'), k = sr3dK(z);
  for (var i = 0; i < 4; i++) {
    pa.setXYZ(i, (pts[i][0] - CW / 2) * k, (CH / 2 - pts[i][1]) * k, z);
  }
  pa.needsUpdate = true;
}
/* レイアウト：カメラ正面固定（z=0面が画面ピクセルと1:1）。
   レーン台形・仕切り・レールは2D drawField と同じ座標に置き、
   ステージアセットはその後ろの奥行きに画面設計どおり配置する */
function sr3dLayout() {
  var S = sr3d;
  if (!S || !CW || !CH) return;
  var cam = S.camera;
  cam.aspect = CW / CH;
  cam.fov = 38;
  S.camZ = (CH / 2) / Math.tan(cam.fov * Math.PI / 360);
  cam.position.set(0, 0, S.camZ);
  cam.lookAt(0, 0, 0);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  var topY = fieldTopY(), jy = judgeY(), botY = jy + JUDGE_BAR_H, cx = CW / 2;
  var hwT = halfWAt(topY), hwB = halfWAt(botY);
  /* 背景面 */
  var bk = sr3dPos(S.backdrop, cx, CH / 2, -900);
  S.backdrop.scale.set(CW * 1.6 * bk, CH * 1.6 * bk, 1);
  /* レーン台形（2Dと同一座標） */
  sr3dSetQuad(S.field, [[cx - hwT, topY], [cx + hwT, topY], [cx + hwB, botY], [cx - hwB, botY]], -6);
  for (var l = 0; l < 4; l++) {
    sr3dSetQuad(S.laneTints[l], [
      [cx + (l - 2) * (hwT / 2), topY], [cx + (l - 1) * (hwT / 2), topY],
      [cx + (l - 1) * (hwB / 2), botY], [cx + (l - 2) * (hwB / 2), botY]], -4);
  }
  for (var d = 0; d <= 4; d++) {
    var xt = cx + (d - 2) * (hwT / 2), xb = cx + (d - 2) * (hwB / 2);
    sr3dSetQuad(S.dividers[d], [[xt - 0.8, topY], [xt + 0.8, topY], [xb + 0.8, botY], [xb - 0.8, botY]], -2);
  }
  /* 外側ネオンレール：台形の斜辺に沿った立体の棒＋金属鞘＋端キャップ＋ボルト */
  var boltIdx = 0, boltM4 = new THREE.Matrix4(), boltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  [-1, 1].forEach(function (sgn, ri) {
    var rail = S.rails[ri];
    var x1 = cx + sgn * hwT, x2 = cx + sgn * hwB;
    var len = Math.hypot(x2 - x1, botY - topY);
    sr3dPos(rail, (x1 + x2) / 2, (topY + botY) / 2, 2);
    rail.scale.set(2.2, len, 1);
    rail.rotation.z = Math.atan2(x2 - x1, botY - topY);
    var casing = S.railCases[ri];
    sr3dPos(casing, (x1 + x2) / 2 + sgn * 2.6, (topY + botY) / 2, -3);
    casing.scale.set(5.2, len, 1);
    casing.rotation.z = rail.rotation.z;
    [[x1, topY], [x2, botY]].forEach(function (pt, ei) {
      var cap = S.railCaps[ri * 2 + ei];
      sr3dPos(cap, pt[0], pt[1], 2);
      var cr3 = ei === 0 ? 4.2 : 5.2;
      cap.scale.set(cr3, cr3, cr3 * 0.8);
    });
    for (var bn = 0; bn < 12; bn++) {
      var bf = (bn + 0.5) / 12;
      var bx = x1 + (x2 - x1) * bf + sgn * 2.6, by = topY + (botY - topY) * bf;
      boltM4.compose(new THREE.Vector3(bx - cx, CH / 2 - by, 3), boltQ, new THREE.Vector3(1.5, 2.2, 1.5));
      S.railBolts.setMatrixAt(boltIdx++, boltM4);
    }
  });
  S.railBolts.instanceMatrix.needsUpdate = true;
  sr3dPos(S.vanishGlow, cx, topY + 6, -8);
  S.vanishGlow.scale.set(CW * 0.62, CW * 0.40, 1);
  sr3dPos(S.judgeGlow, cx, jy, -8);
  S.judgeGlow.scale.set(hwB * 2.5, 74, 1);
  /* 奥ステージ：曲スクリーン＋発光リング（レーン上部中央の後ろ。
     2Dジャケットパネルと同じく遠方ノーツを邪魔しない濃さに抑える） */
  var scrW = Math.min(CW * 0.66, CH * 0.62), scrH = scrW * 0.5625;
  var scrY = Math.max(scrH / 2 + 4, CH * 0.20);
  var sk = sr3dPos(S.screen, cx, scrY, -430);
  S.screen.scale.set(scrW * sk, scrH * sk, 1);
  var fk = sr3dPos(S.screenFrame, cx, scrY, -448);
  S.screenFrame.scale.set((scrW + 14) * fk, (scrH + 14) * fk, 90);
  var shk = sr3dPos(S.screenSheen, cx, scrY, -424);
  S.screenSheen.scale.set(scrW * shk, scrH * shk, 1);
  /* LED縁取り（上下左右）＋コーナーブラケット */
  var tk3 = sr3dK(-436);
  [[cx, scrY - scrH / 2 - 8, scrW + 18, 3], [cx, scrY + scrH / 2 + 8, scrW + 18, 3],
   [cx - scrW / 2 - 8, scrY, 3, scrH + 18], [cx + scrW / 2 + 8, scrY, 3, scrH + 18]].forEach(function (tr, tri) {
    var tm = S.screenTrims[tri];
    sr3dPos(tm, tr[0], tr[1], -436);
    tm.scale.set(tr[2] * tk3, tr[3] * tk3, 6);
  });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (cn, cni) {
    var cm = S.screenCorners[cni];
    sr3dPos(cm, cx + cn[0] * (scrW / 2 + 8), scrY + cn[1] * (scrH / 2 + 8), -432);
    cm.scale.set(16 * tk3, 16 * tk3, 10);
    cm.rotation.z = Math.PI / 4;
  });
  [S.ring1, S.ring2].forEach(function (ring, ri2) {
    var rk2 = sr3dPos(ring, cx, scrY, -470 - ri2 * 26);
    var rr = Math.max(scrW, scrH) * 0.66 * rk2;
    ring.scale.set(rr, rr, rr);
    ring.userData.baseScale = rr;
  });
  S.towers.forEach(function (tower, ti2) {
    var sgn2 = ti2 === 0 ? -1 : 1;
    var tk = sr3dPos(tower, cx + sgn2 * CW * 0.425, CH * 0.50, -360);
    var ts = Math.min(CW, CH) * 0.56 * tk;
    tower.scale.set(ts, ts, ts);
  });
  S.stagePillars.forEach(function (po) {
    var row = po.userData.row, side = po.userData.side;
    var px = cx + side * CW * (0.405 + row * 0.02);
    if (po.userData.orb || po.userData.cage) {
      po.userData.sx = px; po.userData.sy = CH * (0.16 + row * 0.05); po.userData.z = -300 - row * 70;
      var ok = sr3dPos(po, po.userData.sx, po.userData.sy, po.userData.z);
      var os = Math.min(CW, CH) * ok;
      po.scale.set(os, os, os);
    } else if (po.userData.base) {
      var bk2 = sr3dPos(po, px, CH * 0.905, -300 - row * 70);
      var bs2 = Math.min(CW, CH) * 0.72 * bk2;
      po.scale.set(bs2, bs2, bs2);
    } else {
      var pk2 = sr3dPos(po, px, CH * 0.52, -300 - row * 70);
      po.scale.set(Math.min(CW, CH) * pk2, CH * 0.78 * pk2, Math.min(CW, CH) * pk2);
    }
  });
  S.crystals.forEach(function (cry) {
    cry.userData.sx = cx + cry.userData.side * CW * (0.355 + (cry.userData.row % 3) * 0.04);
    cry.userData.sy = CH * (0.14 + (cry.userData.row % 5) * 0.17);
    cry.userData.z = -210 - (cry.userData.row % 4) * 60;
    var ck = sr3dPos(cry, cry.userData.sx, cry.userData.sy, cry.userData.z);
    var cs = (5.5 + (cry.userData.row % 3) * 2.2) * ck;
    cry.scale.set(cs, cs * 1.5, cs);
  });
  S.spots.forEach(function (cone, si2) {
    var ck2 = sr3dPos(cone, cx + (si2 - 1.5) * CW * 0.30, CH * 0.30, -330);
    cone.scale.set(CW * 0.34 * ck2, CH * 0.72 * ck2, CW * 0.34 * ck2);
    cone.rotation.z = Math.PI + (si2 - 1.5) * 0.18;
  });
  S.fixtures.forEach(function (fx3, fi3) {
    var fk3 = sr3dPos(fx3, cx + (fi3 - 1.5) * CW * 0.30, CH * 0.075, -330);
    var fs = Math.min(CW, CH) * 0.58 * fk3;
    fx3.scale.set(fs, fs, fs);
  });
  S.panels.forEach(function (pn) {
    var pk3 = sr3dPos(pn, cx + pn.userData.side * CW * 0.445, CH * 0.50, -540);
    pn.scale.set(CW * 0.17 * pk3, CH * 0.80 * pk3, Math.min(CW, CH) * pk3);
    pn.rotation.y = -pn.userData.side * 0.18;
  });
  var trk = sr3dPos(S.truss, cx, CH * 0.035, -390);
  var trs = CW * 1.02 * trk;
  S.truss.scale.set(trs, trs, trs);
  S.hangStars.forEach(function (hs) {
    var hk = sr3dPos(hs, cx + hs.userData.fx * CW, CH * 0.045, -380);
    var hsc = CH * hs.userData.drop * hk;
    hs.scale.set(hsc, hsc, hsc);
    var size=Math.min(CW,CH)*.034*hk/hsc;
    hs.userData.star.scale.setScalar(size);
    hs.userData.star.rotation.z=Math.PI;
  });
  var dkk = sr3dPos(S.deck, cx, CH * 0.955, -250);
  S.deck.scale.set(CW * 1.25 * dkk, CH * 0.62 * dkk, Math.min(CW, CH) * dkk);
  S.nebulaGlows.forEach(function (ng, ngi) {
    sr3dPos(ng, cx + (ngi === 0 ? -1 : 1) * CW * 0.38, CH * 0.14, -700);
    ng.scale.set(CW * 0.85, CW * 0.85, 1);
  });
  /* ライト位置も画面基準へ */
  S.pinkLight.position.set(-CW * 0.7, CH * 0.3, 160);
  S.cyanLight.position.set(CW * 0.7, CH * 0.3, 160);
  S.judgeLight.position.set(0, CH / 2 - jy, 170);
}
function sr3dRender(t, dt) {
  var S = sr3d;
  if (!S) return;
  if (S.w !== CW || S.h !== CH) {
    S.w = CW; S.h = CH;
    S.renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
    S.renderer.setSize(CW, CH, false);
    sr3dLayout();
  }
  sr3dScreenUpdate(false);
  var ap = approachSec();
  var bpm = curSong ? curSong.bpm : 120;
  var beat = 60 / bpm;
  var bp = (playing && songTime >= 0) ? 1 - ((songTime % beat) / beat) : 0.35 + 0.3 * Math.sin(t * 2.2);
  /* カメラは常時正面固定。揺らすのは背景アセットだけ（ノーツは1pxも動かさない） */
  var comboK = clamp(1 - (performance.now() - comboPulseT) / 650, 0, 1);
  var comboPulse = comboK * comboK;
  S.stars.rotation.z = t * 0.004;
  S.stars2.rotation.z = -t * 0.007;
  S.stars2.material.opacity = 0.14 + bp * 0.08 + comboPulse * 0.06;
  /* スピーカー振動・LED/レンズ明滅・吊り星の揺れ（背景のみ、ビート同期） */
  var wfPulse = 1 + bp * 0.045 + comboPulse * 0.05;
  for (var wi = 0; wi < S.woofers.length; wi++) S.woofers[wi].scale.set(wfPulse, wfPulse, 1);
  for (var li2 = 0; li2 < S.ledMats.length; li2++) S.ledMats[li2].emissiveIntensity = 0.16 + bp * 0.12 + comboPulse * 0.16;
  for (var fi4 = 0; fi4 < S.lensMats.length; fi4++) S.lensMats[fi4].emissiveIntensity = 0.4 + bp * 0.3 + comboPulse * 0.3;
  for (var hi2 = 0; hi2 < S.hangStars.length; hi2++) {
    var hs2 = S.hangStars[hi2];
    hs2.rotation.z = Math.sin(t * 0.9 + hs2.userData.ph) * 0.07;
    hs2.userData.star.rotation.y = Math.sin(t * 1.3 + hs2.userData.ph) * 0.55;
    hs2.userData.star.material.emissiveIntensity=.46+.34*bp+.7*comboPulse;
  }
  S.ring1.rotation.z = t * 0.14;
  S.ring2.rotation.z = -t * 0.20;
  var ringPulse = 1 + bp * 0.03 + comboPulse * 0.16 + (fever ? 0.025 * Math.sin(t * 9) : 0);
  [S.ring1, S.ring2].forEach(function (ring) {
    var bs = (ring.userData.baseScale || 1) * ringPulse;
    ring.scale.set(bs, bs, bs);
  });
  S.ring1.material.emissiveIntensity = 0.2 + bp * 0.15 + chorusMix * 0.1 + comboPulse * 0.3;
  S.ring2.material.emissiveIntensity = 0.2 + bp * 0.15 + comboPulse * 0.3;
  S.screen.material.opacity = 0.15 + bp * 0.02 + chorusMix * 0.03;
  S.judgeGlow.material.opacity = 0.09 + bp * 0.06 + (fever ? 0.07 : 0) + comboPulse * 0.14;
  S.judgeLight.intensity = 0.7 + bp * 0.6 + (fever ? 0.45 : 0) + comboPulse * 0.9;
  S.pinkLight.intensity = 0.30 + bp * 0.18 + comboPulse * 0.25;
  S.cyanLight.intensity = 0.30 + (1 - bp) * 0.15 + comboPulse * 0.25;
  for (var pi = 0; pi < S.stagePillars.length; pi++) {
    var po = S.stagePillars[pi];
    if (po.userData.orb) {
      po.rotation.y = t * 1.6 + pi;
      sr3dPos(po, po.userData.sx, po.userData.sy + Math.sin(t * 1.8 + po.userData.ph) * 7, po.userData.z);
    } else if (po.userData.cage) {
      po.rotation.y = t * 0.9 + po.userData.ph;
      po.rotation.x = Math.sin(t * 0.7 + po.userData.ph) * 0.35;
      sr3dPos(po, po.userData.sx, po.userData.sy + Math.sin(t * 1.8 + po.userData.ph) * 7, po.userData.z);
    } else if (!po.userData.base) po.material.opacity = 0.008 + bp * 0.015 + comboPulse * 0.04;
  }
  for (var ci = 0; ci < S.crystals.length; ci++) {
    var cry = S.crystals[ci];
    cry.rotation.y = t * 1.1 + cry.userData.ph;
    cry.rotation.x = Math.sin(t * 0.9 + cry.userData.ph) * 0.5;
    sr3dPos(cry, cry.userData.sx, cry.userData.sy + Math.sin(t * 1.5 + cry.userData.ph) * 9, cry.userData.z);
  }
  for (var si = 0; si < S.spots.length; si++) {
    S.spots[si].visible=fever||comboPulse>.05;
    S.spots[si].material.opacity = .018 + bp*.012 + comboPulse*.028;
    S.spots[si].rotation.z = Math.PI + (si - 1.5) * 0.18 + Math.sin(t * 0.55 + si * 1.7) * 0.10;
  }
  for (var l = 0; l < 4; l++) {
    var held = heldLane[l] > 0 || songTime < virtHoldUntil[l];
    /* 2D drawField のレーン色味（0.030+flash*0.34）と同水準 */
    S.laneTints[l].material.opacity = 0.030 + laneFlash[l] * 0.34 + (held ? 0.12 : 0) + (fever ? 0.02 : 0);
  }
  /* 流れ線：2D drawField と同じ分割・同じ noteY 位置 */
  var bi = 0;
  if (playing && songTime >= 0) {
    var seg = ap / 6;
    for (var sIdx = 0; sIdx < 6 && bi < S.beatBars.length; sIdx++) {
      var tt = Math.ceil(songTime / seg) * seg + sIdx * seg;
      var yy = noteY(tt);
      if (yy < fieldTopY() || yy > judgeY()) continue;
      var bb = S.beatBars[bi++];
      bb.visible = true;
      sr3dPos(bb, CW / 2, yy, -1);
      bb.scale.set(halfWAt(yy) * 2, 1 + 1.1 * depthFromY(yy), 1);
      bb.material.opacity = 0.025 + 0.085 * depthFromY(yy);
    }
  }
  for (; bi < S.beatBars.length; bi++) S.beatBars[bi].visible = false;
  /* ---- ノーツ：2D drawNotes と同じ条件・同じ noteY / noteVisual で置く。
     中心・幅・高さ・軌道・速度は2Dと完全同一（立体なのは厚みと質感だけ） ---- */
  var ti = 0, fi = 0, li = 0, cai = 0, lki = 0, lhi = 0;
  var jy = judgeY();
  S.lastNotes.length = 0;
  function placeNote(g, v, lane, isFlick) {
    g.visible = true;
    g.userData.body.material = isFlick ? S.flickMat : S.laneMats[lane];
    g.userData.glow.material = isFlick ? S.flickGlowMat : S.glowMats[lane];
    sr3dPos(g, v.x, v.y, 10);
    /* 単位形状は幅3×高さ1。z=10 の投影拡大ぶんを割り引いて画面寸法を一致させる */
    var k = sr3dK(10);
    g.scale.set(v.w / 3 * k, v.h * k, v.h * k);
    S.lastNotes.push({ lane: lane, type: isFlick ? 'flick' : 'tap', x: v.x, y: v.y, w: v.w, h: v.h });
  }
  if (playing || chart.length) {
    for (var i = 0; i < chart.length; i++) {
      var nt = chart[i];
      if (nt.state === 'done' || nt.state === 'missed' || nt.state === 'broken') continue;
      if (nt.t - songTime > ap) break;
      var y = noteY(nt.t);
      if (y < -44 && nt.type !== 'long') continue;
      /* 同時押しリンク（2Dと同じ中心同士を結ぶ） */
      if (nt.group >= 0 && i + 1 < chart.length && chart[i + 1].group === nt.group && chart[i + 1].step === nt.step && lki < S.linkPool.length && y >= -40 && y <= jy + 44) {
        var lk = S.linkPool[lki++];
        var lx1 = laneCenterX(nt.lane, clamp(y, 0, jy)), lx2 = laneCenterX(chart[i + 1].lane, clamp(y, 0, jy));
        lk.visible = true;
        sr3dPos(lk, (lx1 + lx2) / 2, y, 4);
        lk.scale.set(Math.abs(lx2 - lx1), 3, 1);
      }
      if (nt.type === 'long') {
        var headY = nt.state === 'holding' ? jy : y;
        var tailY = noteY(nt.t + nt.lenSec);
        if (headY >= -46 && li < S.longPool.length) {
          var lg = S.longPool[li++];
          lg.visible = true;
          lg.userData.body.material = S.longMats[nt.lane];
          lg.userData.core.material.opacity = nt.state === 'holding' ? 0.55 : 0.38;
          /* 2D drawNotes のテーパー帯と同じ点列（半幅の下限も同一） */
          var top = Math.min(headY, tailY), bot = Math.max(headY, tailY), segN = 12;
          [lg.userData.body, lg.userData.core].forEach(function (mesh, mi) {
            var pa = mesh.geometry.getAttribute('position');
            for (var si3 = 0; si3 <= segN; si3++) {
              var yy3 = top + (bot - top) * si3 / segN;
              var cy3 = clamp(yy3, 0, jy);
              var hwF = Math.max(laneWidthAt(cy3) * 0.34, laneWidthAt(jy) * 0.16) * noteSize * (mi === 0 ? 1 : 0.30);
              var ccx = laneCenterX(nt.lane, cy3);
              pa.setXYZ(si3 * 2, ccx - hwF - CW / 2, CH / 2 - yy3, 6);
              pa.setXYZ(si3 * 2 + 1, ccx + hwF - CW / 2, CH / 2 - yy3, 6);
            }
            pa.needsUpdate = true;
          });
          lg.position.set(0, 0, 0);
        }
        if (tailY > -44 && cai < S.capPool.length) {
          var cap = S.capPool[cai++];
          var yy4 = clamp(tailY, 0, jy);
          var near = playing ? clamp(1 - Math.abs((nt.t + nt.lenSec) - songTime) / 0.6, 0, 1) : 0;
          var sc = 1 + 0.38 * near * (0.72 + 0.28 * Math.sin(performance.now() / 55));
          var r = Math.max(6.5, laneWidthAt(yy4) * 0.17) * noteSize * sc;
          cap.visible = true;
          cap.userData.disc.material = near > 0.45 ? S.coreMat : S.laneMats[nt.lane];
          sr3dPos(cap, laneCenterX(nt.lane, yy4), tailY, 12);
          var ck3 = sr3dK(12);
          cap.scale.set(r * ck3, r * ck3, r * ck3);
        }
        if (nt.state === 'holding') continue;
        if (y < -44) continue;
        if (lhi < S.longHeadPool.length) placeNote(S.longHeadPool[lhi++], noteVisual(nt, y), nt.lane, false);
      } else if (nt.type === 'flick') {
        if (fi < S.flickPool.length) {
          var v = noteVisual(nt, y);
          var pu = 1 + 0.05 * Math.sin(t * 9); /* 2Dフリックと同じ脈動 */
          v.w *= pu; v.h *= pu;
          placeNote(S.flickPool[fi++], v, nt.lane, true);
        }
      } else if (ti < S.tapPool.length) {
        placeNote(S.tapPool[ti++], noteVisual(nt, y), nt.lane, false);
      }
    }
  }
  for (; ti < S.tapPool.length; ti++) S.tapPool[ti].visible = false;
  for (; fi < S.flickPool.length; fi++) S.flickPool[fi].visible = false;
  for (; lhi < S.longHeadPool.length; lhi++) S.longHeadPool[lhi].visible = false;
  for (; li < S.longPool.length; li++) S.longPool[li].visible = false;
  for (; cai < S.capPool.length; cai++) S.capPool[cai].visible = false;
  for (; lki < S.linkPool.length; lki++) S.linkPool[lki].visible = false;
  /* ヒット光柱：ノーツ背後の薄い面（pillars の寿命は drawFx が進める） */
  var fxi = 0;
  for (var fp = 0; fp < pillars.length && fxi < S.fxPillars.length; fp++) {
    var pl = pillars[fp];
    var fx = S.fxPillars[fxi++];
    var pk3 = 1 - pl.life / 0.24;
    fx.visible = true;
    fx.material.color.set(pl.col);
    fx.material.opacity = pk3 * pk3 * 0.52;
    sr3dPos(fx, laneCenterX(pl.lane, jy), jy - CH * PILLAR_H / 2, -3);
    fx.scale.set(laneWidthAt(jy) * 0.80, CH * PILLAR_H, 1);
  }
  for (; fxi < S.fxPillars.length; fxi++) S.fxPillars[fxi].visible = false;
  PWStage.draw(window.THREE, S.renderer, S.scene, S.camera, 'starrhythm');
}
/* 切替ボタン（演奏中でも曲・判定・状態を失わずに切り替わる） */
(function () {
  var b = $('viewBtn');
  if (b) b.addEventListener('click', function () { srSetView(srView === '3d' ? '2d' : '3d'); });
  srViewLabel();
  if (srView === '3d') sr3dEnsure();
  window.PWSR3D = {
    view: function () { return srView; },
    ready: function () { return !!sr3d; },
    info: function () {
      if (!sr3d) return null;
      var c = $('cv3d');
      return { canvas: [c.width, c.height], dpr: window.devicePixelRatio, calls: sr3d.renderer.info.render.calls, tris: sr3d.renderer.info.render.triangles };
    },
    active: function () { return sr3dActive(); },
    judgeScreen: function () {
      if (!sr3d) return null;
      var hw = halfWAt(judgeY());
      sr3d.v3.set(-hw, CH / 2 - judgeY(), 0).project(sr3d.camera);
      sr3d.v3b.set(hw, CH / 2 - judgeY(), 0).project(sr3d.camera);
      return {
        leftX: (sr3d.v3.x + 1) / 2 * CW, rightX: (sr3d.v3b.x + 1) / 2 * CW,
        y: (1 - sr3d.v3.y) / 2 * CH, judgeY: judgeY(), CW: CW, CH: CH,
        expectLeft: CW / 2 - hw, expectRight: CW / 2 + hw
      };
    },
    /* 直近フレームに置いた3Dノーツの画面矩形（2D noteVisual との照合用） */
    notes: function () { return sr3d ? sr3d.lastNotes.slice() : []; },
    fx: function () { return { sparks: sparks.length, rings: rings.length, flashes: flashes.length, pillars: pillars.length }; },
    state: function () { return { playing: playing, songTime: songTime, CW: CW, CH: CH, judgeY: judgeY(), laneCenters: [0, 1, 2, 3].map(function (l) { return laneCenterX(l, judgeY()); }) }; },
    /* 3D配置と2D noteVisual の最大偏差（px）。0なら完全一致 */
    measure: function () {
      if (!sr3d) return null;
      var placed = sr3d.lastNotes, ap = approachSec(), expect = [];
      for (var i = 0; i < chart.length; i++) {
        var nt = chart[i];
        if (nt.state === 'done' || nt.state === 'missed' || nt.state === 'broken') continue;
        if (nt.t - songTime > ap) break;
        var y = noteY(nt.t);
        if (y < -44 || (nt.type === 'long' && nt.state === 'holding')) continue;
        var v = noteVisual(nt, y);
        expect.push({ lane: nt.lane, x: v.x, y: v.y, w: v.w, h: v.h });
      }
      var m = { placed: placed.length, expect: expect.length, matched: 0, maxDx: 0, maxDy: 0, maxDw: 0, maxDh: 0, sample: placed.slice(0, 4) };
      placed.forEach(function (p) {
        var best = null, bd = 1e9;
        expect.forEach(function (e) { var d = Math.abs(e.x - p.x) + Math.abs(e.y - p.y); if (d < bd) { bd = d; best = e; } });
        if (best && bd < 2) {
          m.matched++;
          m.maxDx = Math.max(m.maxDx, Math.abs(best.x - p.x));
          m.maxDy = Math.max(m.maxDy, Math.abs(best.y - p.y));
          m.maxDw = Math.max(m.maxDw, Math.abs(best.w - p.w));
          m.maxDh = Math.max(m.maxDh, Math.abs(best.h - p.h));
        }
      });
      return m;
    },
    spawnFx: function (lane, res) {
      spawnSparks(lane, res || 'PERFECT');
      return { ring: rings.length ? { x: rings[0].x, y: rings[0].y, maxR: rings[0].maxR } : null, flash: flashes.length ? { x: flashes[0].x, y: flashes[0].y } : null, expectX: laneCenterX(lane, judgeY()), expectY: judgeY() };
    }
  };
})();
/* ============================================================
   共通通貨＋スターリズムスキンガチャ（pw_currency.js）
   技法参照（コード流用なし）: レセプター/レーン寸法を固定したまま
   装飾レイヤーだけ差し替える作法は osu!mania スキニングガイド、
   スキンを設定データとして分離する構成は OpenTaiko / PyTaiko を参照。
   スキンはレーン外枠レール・判定バー枠・背景テーマのみ。
   ノーツ色/大きさ/軌道/速度・レーン形・判定ラインは不変。
   ============================================================ */
var PW_SR_SKINS = [
  { id:'sr_sakura', name:'さくらステージ', emoji:'🌸', rarity:'N', desc:'桜色のレールと花びら背景', accent:'#ff8ac2', accent2:'#ffc2dd', bg:'#2a1024', motif:'petal' },
  { id:'sr_mint', name:'ミントソーダ', emoji:'🫧', rarity:'N', desc:'爽やかミントのフレーム', accent:'#2ee6a8', accent2:'#b8ffe8', bg:'#06231c', motif:'bubble' },
  { id:'sr_lemon', name:'レモンポップ', emoji:'🍋', rarity:'N', desc:'明るいレモンイエロー', accent:'#ffd94d', accent2:'#fff3b3', bg:'#262005', motif:'star' },
  { id:'sr_sunset', name:'サンセットライブ', emoji:'🌇', rarity:'R', desc:'夕焼けオレンジのステージ', accent:'#ff8a3c', accent2:'#ff5d8f', bg:'#2b1206', motif:'star' },
  { id:'sr_deepsea', name:'深海アリーナ', emoji:'🐠', rarity:'R', desc:'深海ブルーの背景テーマ', accent:'#3fa7d6', accent2:'#9be7ff', bg:'#06182e', motif:'bubble' },
  { id:'sr_gold', name:'ゴールドステージ', emoji:'👑', rarity:'SR', desc:'金色に輝くレール', accent:'#f5c542', accent2:'#fff0b3', bg:'#241a05', motif:'coin' },
  { id:'sr_aurora', name:'オーロラドーム', emoji:'🌌', rarity:'SR', desc:'極光色のドームテーマ', accent:'#2ee6c8', accent2:'#7c5cff', bg:'#06222a', motif:'star' },
  { id:'sr_rainbow', name:'レインボーフィーバー', emoji:'🌈', rarity:'SSR', desc:'伝説の虹色レール', accent:'#ff5d8f', accent2:'#3fd6ff', bg:'#1a0a2e', motif:'rainbow' }
];
var pwSkinCur = null, pwSkin3dDirty = true, pwCoinToken = '', pwCoinEarned = 0;
function pwSkinById(id) { for (var i = 0; i < PW_SR_SKINS.length; i++) if (PW_SR_SKINS[i].id === id) return PW_SR_SKINS[i]; return null; }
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
  if (!sr3d || !sr3d.scene) { pwSkin3dDirty = true; return; }
  var S = sr3d, s = pwSkinCur;
  /* 外枠レール/キャップ/トリム/ライト/背景のみ。ノーツ・レーン面素材は不変 */
  (S.rails || []).forEach(function (m, i) {
    var def = i === 0 ? '#ff5d8f' : '#3fd6ff';
    if (m.material.color) m.material.color.set(s ? (i === 0 ? s.accent : s.accent2) : def);
    if (m.material.emissive) m.material.emissive.set(s ? (i === 0 ? s.accent : s.accent2) : def);
  });
  (S.railCaps || []).forEach(function (m, i) {
    var def = i < 2 ? '#ff5d8f' : '#3fd6ff';
    if (m.material.color) m.material.color.set(s ? (i < 2 ? s.accent : s.accent2) : def);
    if (m.material.emissive) m.material.emissive.set(s ? (i < 2 ? s.accent : s.accent2) : def);
  });
  if (S.screenTrimMat) {
    if (S.screenTrimMat.color) S.screenTrimMat.color.set(s ? s.accent : '#9d6bff');
    if (S.screenTrimMat.emissive) S.screenTrimMat.emissive.set(s ? s.accent : '#9d6bff');
  }
  if (S.pinkLight) S.pinkLight.color.set(s ? s.accent : '#ff5d8f');
  if (S.cyanLight) S.cyanLight.color.set(s ? s.accent2 : '#3fd6ff');
  if (S.scene.background && S.scene.background.set) S.scene.background.set(s ? s.bg : '#03020a');
}
function pwSkinBackdrop(t) {
  if (!pwSkinCur) return;
  var s = pwSkinCur;
  ctx.save();
  ctx.globalAlpha = 0.20; ctx.fillStyle = s.bg; ctx.fillRect(0, 0, CW, CH);
  ctx.globalAlpha = 0.55; ctx.fillStyle = s.accent;
  /* 画面両端のモチーフ列（レーン台形の外側の余白だけ） */
  for (var i = 0; i < 12; i++) {
    var my = (i + 0.5) * CH / 12 + Math.sin(t * 1.3 + i * 1.7) * 3;
    [14, CW - 14].forEach(function (mx) {
      if (s.motif === 'rainbow') ctx.fillStyle = 'hsl(' + ((i * 36 + t * 40) % 360) + ',90%,68%)';
      ctx.beginPath();
      if (s.motif === 'petal') ctx.ellipse(mx, my, 5, 3, i, 0, 6.29);
      else if (s.motif === 'bubble' || s.motif === 'coin') ctx.arc(mx, my, 3.6, 0, 6.29);
      else { ctx.moveTo(mx, my - 5); ctx.lineTo(mx + 2, my - 1); ctx.lineTo(mx + 5, my); ctx.lineTo(mx + 2, my + 1); ctx.lineTo(mx, my + 5); ctx.lineTo(mx - 2, my + 1); ctx.lineTo(mx - 5, my); ctx.lineTo(mx - 2, my - 1); ctx.closePath(); }
      ctx.fill();
    });
  }
  ctx.globalAlpha = 0.85; ctx.strokeStyle = s.accent; ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, CW - 3, CH - 3);
  ctx.restore();
}
function pwSkinRails(topY, botY, hwT, hwB, cx) {
  if (!pwSkinCur) return;
  var s = pwSkinCur;
  ctx.save();
  ctx.lineCap = 'round';
  [-1, 1].forEach(function (sgn) {
    ctx.strokeStyle = sgn < 0 ? s.accent : s.accent2;
    ctx.globalAlpha = 0.30; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(cx + sgn * hwT, topY); ctx.lineTo(cx + sgn * hwB, botY); ctx.stroke();
    ctx.globalAlpha = 0.95; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(cx + sgn * hwT, topY); ctx.lineTo(cx + sgn * hwB, botY); ctx.stroke();
  });
  /* 上辺の飾りライン（レーン形は不変） */
  ctx.globalAlpha = 0.9; ctx.strokeStyle = s.accent; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx - hwT, topY); ctx.lineTo(cx + hwT, topY); ctx.stroke();
  ctx.restore();
}
(function pwCurrencyInit() {
  if (!window.PWCurrency) return;
  var slot = $('pwCoinSlot'); if (slot) PWCurrency.mountPill(slot);
  pwSkinApply(PWCurrency.equippedSkin('starrhythm'));
  var btn = $('pwSkinBtn');
  if (btn) btn.addEventListener('click', function () {
    PWCurrency.openGacha({ gameId: 'starrhythm', title: 'スターリズムスキンガチャ', pool: PW_SR_SKINS, price: 100,
      onEquip: function (id) { pwSkinApply(id); },
      sfx: function () { try { blip(); } catch (e) {} } });
  });
  window.__pwSrSkin = { pool: PW_SR_SKINS, current: function () { return pwSkinCur && pwSkinCur.id; },
    apply: pwSkinApply, earned: function () { return pwCoinEarned; } };
})();

fitCanvas();
renderSongList();
initAudioDl(); /* 楽曲データの更新チェック（更新がある時だけポップアップ） */
requestAnimationFrame(draw);

/* ---------------- オンライン対戦（PeerJS・フレンド招待制は friends.js が担う） ---------------- */
var PEER_PREFIX = 'playweb-sr-';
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
  window.PW_ROOM_CODE = roomCode;
  setOnlineStatus('部屋を作成中…');
  try { peer = new Peer(PEER_PREFIX + roomCode, PEER_OPTS); } catch (e) { setOnlineStatus('<span class="err">接続の作成に失敗しました。</span>'); return; }
  peer.on('open', function () {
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
  var joinConnOpen = false;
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
  peer.on('open', function () { tryJoinConnect(); });
  peer.on('error', function (err) {
    if (!err || err.type !== 'peer-unavailable') return;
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
  sendNet({ t: 'prog', score: Math.floor(scoreF), combo: combo, gauge: Math.round(gauge), done: playing ? 0 : 1 });
}
function finishOnline(res, totalScore, isBest) {
  if (progTimer) { clearInterval(progTimer); progTimer = null; }
  var myFin = { score: totalScore, perfect: counts.perfect, great: counts.great, good: counts.good, miss: counts.miss, maxCombo: maxCombo, gauge: Math.round(gauge) };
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
    document.querySelectorAll('#diffSeg button').forEach(function (x) { x.classList.toggle('on', x.dataset.d === selDiff); });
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
    game: 'starrhythm', machineId: 'starrhythm',
    getSel: function () { return { song: selSong, diff: selDiff }; },
    applySel: function (song, diff) {
      selSong = songById(song).id; selDiff = DIFFS[diff] ? diff : 'normal';
      document.querySelectorAll('#diffSeg button').forEach(function (x) { x.classList.toggle('on', x.dataset.d === selDiff); });
      try { loadAudioTrack(songById(selSong), function () {}); } catch (e) {} /* 選曲同期時点で先読み */
      renderSongList();
    },
    preload: function (song) { try { loadAudioTrack(songById(song), function () {}); } catch (e) {} },
    audioReady: function (song) { try { return audioDataReady(songById(song)); } catch (e) { return true; } },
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
    setSeek: function (sec) { startOffsetOverride = sec; },
    restoreProg: function (p) {
      scoreF = p.score || 0; combo = p.combo || 0;
      maxCombo = p.maxCombo || maxCombo;
      if (typeof p.gauge === 'number') gauge = p.gauge;
      if (p.counts) counts = Object.assign({}, counts, p.counts);
      updateHUD(true);
    },
    applyRemoteJudge: function (idx, res) {
      var nt = chart[idx];
      if (!nt || nt.state === 'done' || nt.state === 'missed' || nt.state === 'broken') return false;
      nt.state = res === 'MISS' ? 'missed' : 'done';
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
               mode: mode, oppScore: opp.score, oppCombo: opp.combo,
               myScore: Math.floor(scoreF), counts: Object.assign({}, counts) };
    },
    debugHit: function (n, res) {
      var c = 0;
      for (var i = 0; i < chart.length && c < n; i++) {
        if (chart[i].state === 'wait' && chart[i].type !== 'long' && chart[i].t >= songTime - 0.1) {
          chart[i].state = 'done'; applyJudge(chart[i], res); c++;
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

/* テスト用フック */
/* ================================================================
   v121: 譜面エディタ／カスタム譜面／公式譜面の承認置き換え（スターリズム版）
   ----------------------------------------------------------------
   太鼓 v120 の仕組みをスターリズムのノーツモデル（4レーン×ステップ、
   種別 tap/long/flick）に最適化したもの。
   - カスタム譜面: localStorage キー starrhythm_custom_charts_v1
     {songId: {diff: {notes: [[step, lane, type, len?], ...], updatedAt}}}
     type は 'tap'|'long'|'flick'、len は long の長さ（ステップ数）。
     （素キーなので account.js の既存同期にそのまま乗る）
   - 公式の置き換え: Firestore official_charts/sr__{songId}__{diff} を
     PWAccount.fetchOfficialCharts() で取得し、starrhythm_official_cache_v1
     にキャッシュ。太鼓分（{songId}__{diff}）とは名前空間で分ける。
     取得できない時はキャッシュ、それも無ければ自動生成。
   - 演奏時の解決順: テストプレイ > （ソロ＆カスタム選択時）カスタム >
     承認譜面 > 自動生成。対戦は常に公式側（承認譜面 or 生成）。
   - エディタの入口はユーザー名 god のログイン時のみ表示する。
   - エディタでも譜面ルールを破らせない（edCheckPlace）：
     同時ノーツ最大2／ロング区間 [開始,終了] の同レーンに他ノーツ不可／
     ロング占有中は「新たに始まるノーツ＋占有中ロング ≤ 2」。
   ================================================================ */
var SR_CUSTOM_CHARTS_KEY = 'starrhythm_custom_charts_v1';
var SR_OFFICIAL_CACHE_KEY = 'starrhythm_official_cache_v1';
var SR_OFFICIAL_PREFIX = 'sr__';
var chartSrcSel = null; /* {songId__diff: 'official'|'custom'} 公式/カスタムの選択（localStorage に保持）。初期化順の都合で遅延生成 */
var officialMap = null; /* {key: {notes, fromName, approvedAt}} / null=未取得 */
var editorTest = null; /* {songId, diff, notes, startPos} 次の beginPlay で消費されるテストプレイ */
var edTestData = null; /* テストプレイ中の譜面 {songId, diff, notes, startPos}。消費せず edSession がある間は保持し、リスタートでも差し替わらないようにする（セッション終了時に一緒に破棄） */
function chartKey(songId, diff) { return songId + '__' + diff; }
function srOfficialKey(songId, diff) { return SR_OFFICIAL_PREFIX + songId + '__' + diff; }
function edLoadJsonKey(key, def) { try { var o = JSON.parse(localStorage.getItem(key) || 'null'); return (o && typeof o === 'object') ? o : def; } catch (e) { return def; } }
function edSaveJsonKey(key, obj) { try { localStorage.setItem(key, JSON.stringify(obj)); } catch (e) {} }
function loadCustomCharts() { return edLoadJsonKey(SR_CUSTOM_CHARTS_KEY, {}); }
function customEntry(songId, diff) { var all = loadCustomCharts(); return (all[songId] && all[songId][diff]) || null; }
function hasCustomChart(songId, diff) { return !!customEntry(songId, diff); }
function saveCustomEntry(songId, diff, notes) {
  var all = loadCustomCharts();
  if (!all[songId]) all[songId] = {};
  all[songId][diff] = { notes: notes, updatedAt: Date.now() };
  edSaveJsonKey(SR_CUSTOM_CHARTS_KEY, all);
}
function deleteCustomEntry(songId, diff) {
  var all = loadCustomCharts();
  if (all[songId]) { delete all[songId][diff]; if (!Object.keys(all[songId]).length) delete all[songId]; }
  edSaveJsonKey(SR_CUSTOM_CHARTS_KEY, all);
}
var SR_SRC_SEL_KEY = 'starrhythm_chartsrc_v1'; /* 公式/カスタムの選択を曲×難易度ごとに保持する */
function loadSrcSel() { if (!chartSrcSel) chartSrcSel = edLoadJsonKey(SR_SRC_SEL_KEY, {}); return chartSrcSel; }
function chartSrcFor(songId, diff) { return loadSrcSel()[chartKey(songId, diff)] === 'custom' ? 'custom' : 'official'; }
function setChartSrc(songId, diff, src) { loadSrcSel()[chartKey(songId, diff)] = src; edSaveJsonKey(SR_SRC_SEL_KEY, chartSrcSel); }
function officialEntry(songId, diff) { return officialMap ? (officialMap[srOfficialKey(songId, diff)] || null) : null; }
/* 保存形式 [step, lane, type, len?] の正規化（long 以外は len を落とす） */
function srNormStepNote(p) {
  var type = (p[2] === 'long' || p[2] === 'flick') ? p[2] : 'tap';
  if (type === 'long') return [+p[0], Math.round(+p[1]) || 0, 'long', Math.max(2, Math.round(+p[3]) || 4)];
  return [+p[0], Math.round(+p[1]) || 0, type];
}
function srStepsFromBuilt(built) {
  return built.notes.map(function (n) {
    return n.type === 'long' ? [n.step, n.lane, 'long', n.lenSteps] : [n.step, n.lane, n.type];
  });
}
/* ステップ列 → 演奏用譜面オブジェクト。生成譜面と全く同じ時刻計算
   （実音源: offset + step*stepDur + stepDelta、ロング尾の delta も吸収）を
   通すので、カスタム／承認譜面でも v110〜v115 の同期補正がそのまま効く。
   生成時と同じ capSimultaneous + enforceLongRules を最終ガードとして通し、
   読み込みデータがルールを破っていても演奏譜面は必ずルール内になる */
function buildFromSteps(song, diff, arr) {
  var data = buildSongData(song);
  var notes = (arr || []).map(function (p) {
    var np = srNormStepNote(p);
    var step = np[0], lane = clamp(np[1], 0, 3), type = np[2];
    var lenSteps = type === 'long' ? np[3] : 0;
    var t, lenSec;
    if (song.audio) {
      var dHead = stepDelta(song, step);
      var dTail = lenSteps > 0 ? stepDelta(song, step + lenSteps) : dHead;
      if (song.segs) {
        var gHead = gridTime(song, step);
        var gTail = lenSteps > 0 ? gridTime(song, step + lenSteps) : gHead;
        t = gHead + dHead;
        lenSec = (gTail - gHead) + (dTail - dHead);
      } else {
        t = song.offset + step * data.stepDur + dHead;
        lenSec = lenSteps * data.stepDur + (dTail - dHead);
      }
    } else {
      t = step * data.stepDur;
      lenSec = lenSteps * data.stepDur;
    }
    return { step: step, t: t, lane: lane, type: type, lenSteps: lenSteps, lenSec: lenSec, dir: null, state: 'wait', res: null, headRes: null, unheld: 0, group: -1 };
  });
  notes.sort(function (a, b) { return (a.step - b.step) || (a.lane - b.lane); });
  notes = capSimultaneous(notes); /* 同時押しは最大2つまで */
  notes = enforceLongRules(notes); /* ロングの同一レーン区間と全区間の占有を上限内に */
  var g = 0;
  for (var i = 0; i < notes.length;) {
    var j = i;
    while (j + 1 < notes.length && notes[j + 1].step === notes[i].step) j++;
    if (j > i) { for (var k = i; k <= j; k++) notes[k].group = g; g++; }
    i = j + 1;
  }
  var counts = { tap: 0, long: 0, flick: 0 };
  var totalWeight = 0;
  notes.forEach(function (n) { counts[n.type]++; n.weight = 1; totalWeight += n.weight; });
  return { notes: notes, counts: counts, totalWeight: Math.max(1, totalWeight), data: data };
}
function resolvePlayChart(song, diff) {
  if (mode === 'solo' && chartSrcFor(song.id, diff) === 'custom') {
    var ce = customEntry(song.id, diff);
    if (ce) return buildFromSteps(song, diff, ce.notes);
  }
  var oe = officialEntry(song.id, diff);
  if (oe) return buildFromSteps(song, diff, oe.notes);
  return buildChart(song, diff);
}
function refreshOfficialCharts() {
  if (!window.PWAccount || !PWAccount.fetchOfficialCharts) return;
  PWAccount.fetchOfficialCharts().then(function (map) {
    if (map) {
      officialMap = map;
      try { localStorage.setItem(SR_OFFICIAL_CACHE_KEY, JSON.stringify(map)); } catch (e) {}
      renderSongList();
    }
  }).catch(function () {});
}
(function initSrOfficialCache() {
  try {
    var c = JSON.parse(localStorage.getItem(SR_OFFICIAL_CACHE_KEY) || 'null');
    if (c && typeof c === 'object') officialMap = c;
  } catch (e) {}
})();
refreshOfficialCharts();

/* ---- エディタ解放ゲート（ユーザー名 god のみ） ---- */
function isEditorUser() {
  try {
    var u = window.PWAccount && PWAccount.user();
    return !!u && String(u.username || '').toLowerCase() === 'god';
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

/* ---------------- 譜面エディタ本体（マリオメーカー式） ----------------
   タイムラインは実ゲームと同じ縦長形式：横=4レーン、縦軸=時間。
   実ゲームではノーツが上から降ってくるので、譜面は「下が先頭（ステップ0）、
   上へ行くほど後のステップ」という向きで表示する（時間の流れは下→上）。
   ステージは縦スクロールで譜面を行き来する。
   ノーツは [step, lane, type, len] の配列で保持する（len は long のみ）。 */
var ed = null; /* {songId, diff, notes, tool, snap, cellH, undo:[], redo:[], sel:{step,lane}|null, longDraft:{step,lane,end}|null, dirty} */
var edPlay = { playing: false, time: 0, raf: 0, timer: null, fromStep: 0, t0: 0, nextStep: 0, follow: true, selfScroll: false, sfxList: null, sfxIdx: 0, sfxCount: 0, startScrollTop: null };
var edGeom = { laneW: 80, left0: 52, W: 360 };
var ED_ZOOMS = [6, 10, 16, 24, 36];
var ED_RULER_W = 52; /* 左端のスライド専用スペース：指で掴んで上下に動かすと譜面がスクロールする（ノーツ操作にはならない）。小節番号・オンセット表示もここに併記する */
var ED_PAD = 15; /* 譜面の上下の余白(px) */
/* 譜面全体の content 高さ */
function edContentH() { return edTotalSteps() * ed.cellH + ED_PAD * 2; }
/* ステップ境界線の content Y（ステップ s の開始側＝下側の線）。s が大きいほど上（Y は小さい） */
function edStepLineY(step) { return (edTotalSteps() - step) * ed.cellH + ED_PAD; }
/* ステップ中心の content Y */
function edStepCenterY(step) { return edStepLineY(step) - ed.cellH / 2; }
/* content Y → ステップ（小数）。ポインタ変換とテストが使う共通の式 */
function edRawStepFromContentY(contentY) { return (edStepLineY(0) - contentY) / ed.cellH - 0.5; }
/* 今見えている範囲でいちばん早い（小さい）ステップ＝画面の下端側のステップ */
function edViewBottomStep() {
  var w = $('srEdStageWrap');
  if (!w || !ed) return 0;
  return clamp(Math.floor(edTotalSteps() - (w.scrollTop + w.clientHeight - ED_PAD) / ed.cellH), 0, edTotalSteps());
}
/* 今ビューポートの中心に来ているステップ（小数）。ズームのアンカー計算に使う */
function edCenterStep() {
  var w = $('srEdStageWrap');
  if (!w || !ed) return 0;
  return edTotalSteps() - (w.scrollTop + (w.clientHeight || 0) / 2 - ED_PAD) / ed.cellH;
}
/* ズーム変更：今見ている位置（選択中ノーツがあればそのステップ、無ければ
   ビューポート中心のステップ）が画面中心のままになるよう scrollTop を付け替える */
function edZoomTo(newCellH) {
  if (!ed || !newCellH || newCellH === ed.cellH) return;
  var anchor = (ed.sel && typeof ed.sel.step === 'number') ? ed.sel.step : edCenterStep();
  ed.cellH = newCellH;
  $('srEdZoomVal').textContent = ed.cellH;
  edRender(); /* 先に content の高さを新しいズームで確定させる */
  var w = $('srEdStageWrap');
  if (w) {
    var max = Math.max(0, edContentH() - (w.clientHeight || 0));
    w.scrollTop = clamp(edStepLineY(anchor) - (w.clientHeight || 0) / 2, 0, max);
  }
  edRender();
}
/* x 座標がスライド専用領域（左端のスライドスペース）かどうか */
function edIsScrollArea(x) { return x < ED_RULER_W; }
/* 譜面の先頭（ステップ0側＝画面の下）までスクロールする */
function edScrollToStart() {
  var w = $('srEdStageWrap');
  if (w) w.scrollTop = w.scrollHeight;
  if (ed) edRender();
}
var ED_LONG_MIN = 2, ED_LONG_MAX = 256;
var edSession = null; /* テストプレイへ出る前のエディタ状態。終わったらここへ戻る */
function edSong() { return songById(ed.songId); }
function edData() { return buildSongData(edSong()); }
function edTotalSteps() { return edData().totalSteps + 16; }
function edHeadTime(step) {
  var song = edSong(), d = edData();
  return song.audio ? (song.segs ? gridTime(song, step) + stepDelta(song, step) : song.offset + step * d.stepDur + stepDelta(song, step)) : (step * d.stepDur);
}
function edCloneNotes(notes) { return (notes || []).map(function (p) { return p.slice(); }); }
function edLoadChart() {
  var ce = customEntry(ed.songId, ed.diff);
  if (ce) ed.notes = ce.notes.map(function (p) { return srNormStepNote(p); });
  else {
    var oe = officialEntry(ed.songId, ed.diff);
    if (oe) ed.notes = oe.notes.map(function (p) { return srNormStepNote(p); });
    else ed.notes = srStepsFromBuilt(buildChart(edSong(), ed.diff));
  }
  edSortNotes();
  ed.undo = []; ed.redo = []; ed.sel = null; ed.longDraft = null; ed.dirty = false;
}
function openEditor(songId, diff) {
  if (!isEditorUser()) return;
  stopPreview();
  if (playing) stopSong(true);
  edStopPlayback();
  edSession = null; /* 新しく開くなら、テストプレイ復帰用の控えは破棄する */
  editorTest = null; edTestData = null;
  var sid = songId || selSong;
  var df = diff || selDiff;
  ed = { songId: sid, diff: df, notes: [], tool: 'tap', mode: 'add', snap: 1, cellH: 10, undo: [], redo: [], sel: null, longDraft: null, dirty: false };
  edLoadChart();
  edShowPanel(null); /* 譜面の先頭（ステップ0＝画面の下）から見せる */
}
function edShowPanel(scrollTop) {
  $('srEdSongSel').innerHTML = SONGS.map(function (s) { return '<option value="' + s.id + '"' + (s.id === ed.songId ? ' selected' : '') + '>' + s.emo + ' ' + s.title + '</option>'; }).join('');
  $('srEdDiffSel').innerHTML = Object.keys(DIFFS).map(function (k) { return '<option value="' + k + '"' + (k === ed.diff ? ' selected' : '') + '>' + DIFFS[k].label + '</option>'; }).join('');
  edSyncPalette();
  document.querySelectorAll('#srEditorPanel .edSnap').forEach(function (b) { b.classList.toggle('on', parseFloat(b.dataset.snap) === ed.snap); });
  $('srEdZoomVal').textContent = ed.cellH;
  $('srEditorPanel').classList.remove('hidden');
  edRender(); /* 先に中身の高さを確定させてからスクロール位置を復元する */
  var w = $('srEdStageWrap');
  if (w) { if (scrollTop == null) w.scrollTop = w.scrollHeight; /* 指定なし＝譜面の先頭（下）から見せる */ else w.scrollTop = scrollTop; }
  edRender();
}
function closeEditor() {
  edStopPlayback();
  edExitDisarm();
  var upm = $('srEdUploadModal'); if (upm) upm.classList.add('hidden');
  $('srEditorPanel').classList.add('hidden');
  ed = null;
  renderSongList();
}
/* エディタを終了する（未保存の変更がある時は2タップで確認する） */
var edExitArmed = false, edExitTimer = null;
function edExitDisarm() {
  edExitArmed = false;
  if (edExitTimer) { clearTimeout(edExitTimer); edExitTimer = null; }
  var b1 = $('srEdClose'), b2 = $('srEdExitBtn');
  if (b1) b1.textContent = '✕';
  if (b2) b2.textContent = '🚪 終了する';
}
function requestCloseEditor() {
  if (!ed) return;
  if (!ed.dirty || edExitArmed) { closeEditor(); return; }
  edExitArmed = true;
  showToast('未保存の変更があります。もう一度「終了」を押すと、変更を残さずに終了します', 3000);
  var b1 = $('srEdClose'), b2 = $('srEdExitBtn');
  if (b1) b1.textContent = '⚠';
  if (b2) b2.textContent = '⚠ 本当に終了する';
  if (edExitTimer) clearTimeout(edExitTimer);
  edExitTimer = setTimeout(edExitDisarm, 3500);
}
/* テストプレイからエディタへ戻る（曲・難易度・ノーツ・スクロール位置を復元） */
function returnToEditor() {
  if (!edSession) return;
  var s = edSession;
  edSession = null;
  editorTest = null;
  edTestData = null;
  stopPreview();
  ed = { songId: s.songId, diff: s.diff, notes: edCloneNotes(s.notes), tool: s.tool, mode: s.mode, snap: s.snap, cellH: s.cellH, undo: s.undo.slice(), redo: s.redo.slice(), sel: null, longDraft: null, dirty: s.dirty };
  edShowPanel(s.scrollTop);
  showToast('🛠 エディタに戻りました', 1600);
}
function edLaneCX(lane) { return edGeom.left0 + lane * edGeom.laneW + edGeom.laneW / 2; }
function edRender() {
  if (!ed) return;
  var wrap = $('srEdStageWrap'), inner = $('srEdStageInner'), cv = $('srEdCanvas');
  if (!wrap || !cv) return;
  var song = edSong(), d = edData();
  var total = edTotalSteps();
  inner.style.height = edContentH() + 'px';
  var W = wrap.clientWidth, H = Math.max(120, wrap.clientHeight || 160);
  var off = wrap.scrollTop;
  var dpr = window.devicePixelRatio || 1;
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  var x = cv.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  edGeom.W = W;
  edGeom.laneW = (W - ED_RULER_W) / 4;
  edGeom.left0 = ED_RULER_W;
  var laneW = edGeom.laneW, left0 = edGeom.left0;
  /* content Y（ステップ境界線）。ステップが大きいほど上＝Y は小さい */
  function Y(step) { return (total - step) * ed.cellH + ED_PAD; }
  x.fillStyle = '#0d0920'; x.fillRect(0, 0, W, H);
  /* 見えているステップ範囲（st0=小さい側＝画面の下、st1=大きい側＝画面の上） */
  var st1 = Math.min(total, Math.ceil(total - (off - ED_PAD) / ed.cellH) + 1);
  var st0 = Math.max(0, Math.floor(total - (off + H - ED_PAD) / ed.cellH) - 1);
  /* サビ区間の陰影（横帯） */
  var chRanges = chorusRangesSec(song, d);
  if (chRanges.length) {
    x.fillStyle = 'rgba(255,201,60,.07)';
    chRanges.forEach(function (sg) {
      var sa = song.audio ? (song.segs ? gridStepAt(song, sg[0]) : (sg[0] - song.offset) / d.stepDur) : sg[0] / d.stepDur;
      var sb = song.audio ? (song.segs ? gridStepAt(song, sg[1]) : (sg[1] - song.offset) / d.stepDur) : sg[1] / d.stepDur;
      var yTop = Y(sb) - off;
      if (yTop + (sb - sa) * ed.cellH > 0 && yTop < H) x.fillRect(left0, yTop, W - left0, (sb - sa) * ed.cellH);
    });
  }
  /* レーン（縦の帯） */
  for (var l = 0; l < 4; l++) {
    var lx = left0 + l * laneW;
    x.fillStyle = hexA(LANE_COLORS[l], l % 2 ? 0.045 : 0.075);
    x.fillRect(lx, 0, laneW, H);
    x.strokeStyle = 'rgba(255,255,255,.14)';
    x.beginPath(); x.moveTo(lx + laneW, 0); x.lineTo(lx + laneW, H); x.stroke();
  }
  /* 曲の終わりより先（ステップ範囲外）は暗くして、編集できる範囲と区別する */
  var yEnd = Y(d.totalSteps) - off;
  if (yEnd > 0) {
    x.fillStyle = 'rgba(0,0,0,.45)';
    x.fillRect(left0, 0, W - left0, Math.min(yEnd, H));
  }
  /* 左端のスライド専用スペース：レーンとは違う地色にして「ここは掴んで
     上下にスライドする場所」と一目で分かるようにする。金色のサムが
     「今どの辺を見ているか」を示す。小節番号とオンセット表示もここに併記 */
  x.fillStyle = '#20164e';
  x.fillRect(0, 0, ED_RULER_W, H);
  {
    var sH = edContentH();
    var sTrackH = Math.max(1, H - 8);
    var sThumbH = Math.min(sTrackH, Math.max(30, H * H / sH));
    var sMaxOff = Math.max(1, sH - H);
    var sThumbY = 4 + clamp(off / sMaxOff, 0, 1) * Math.max(0, sTrackH - sThumbH);
    x.fillStyle = 'rgba(255,201,60,.20)';
    rr(3, sThumbY, ED_RULER_W - 6, sThumbH, 6); x.fill();
    x.strokeStyle = 'rgba(255,201,60,.45)';
    rr(3, sThumbY, ED_RULER_W - 6, sThumbH, 6); x.stroke();
  }
  x.fillStyle = 'rgba(255,255,255,.5)';
  x.font = 'bold 13px sans-serif';
  x.fillText('↕', ED_RULER_W / 2 - 6, 18);
  x.fillText('↕', ED_RULER_W / 2 - 6, H - 8);
  if (H >= 180) {
    x.save();
    x.translate(ED_RULER_W / 2 + 4, H / 2);
    x.rotate(-Math.PI / 2);
    x.fillStyle = 'rgba(255,255,255,.34)';
    x.font = 'bold 11px sans-serif';
    x.textAlign = 'center';
    x.fillText('スライド', 0, 0);
    x.restore();
  }
  x.strokeStyle = 'rgba(255,255,255,.30)';
  x.beginPath(); x.moveTo(ED_RULER_W, 0); x.lineTo(ED_RULER_W, H); x.stroke();
  if (song.audio) {
    x.fillStyle = 'rgba(255,255,255,.35)';
    for (var st = st0; st < st1; st++) {
      var v = onsetAt(song, st);
      if (v > 0) x.fillRect(ED_RULER_W - 3 - v * 1.4, Y(st) - ed.cellH / 2 - off - 1.5, v * 1.4, 3);
    }
  }
  /* マス目（横線）。小節番号は線の上側（その小節が広がる向き）に書く */
  for (var i = st0; i <= st1; i++) {
    var gy = Y(i) - off;
    x.strokeStyle = i % 4 === 0 ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.06)';
    x.beginPath(); x.moveTo(left0, gy); x.lineTo(W, gy); x.stroke();
    if (i % 16 === 0) { x.fillStyle = 'rgba(255,255,255,.45)'; x.font = '9px sans-serif'; x.fillText(String(i / 4 + 1), 3, gy - 3); }
  }
  /* 譜面の範囲マーカー：先頭（下）＝「はじめ」、曲の終わり（上）＝「おわり」 */
  var yStart = Y(0) - off;
  if (yStart >= -2 && yStart <= H + 2) {
    x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 1.6;
    x.beginPath(); x.moveTo(left0, yStart); x.lineTo(W, yStart); x.stroke();
    x.fillStyle = '#ffc93c'; x.font = 'bold 9px sans-serif';
    x.fillText('はじめ', 2, yStart - 3);
  }
  if (yEnd >= -2 && yEnd <= H + 2) {
    x.strokeStyle = 'rgba(255,201,60,.8)'; x.lineWidth = 1.6;
    if (x.setLineDash) x.setLineDash([5, 4]);
    x.beginPath(); x.moveTo(left0, yEnd); x.lineTo(W, yEnd); x.stroke();
    if (x.setLineDash) x.setLineDash([]);
    x.fillStyle = '#ffc93c'; x.font = 'bold 9px sans-serif';
    x.fillText('おわり', 2, yEnd - 3);
    x.font = '10px sans-serif';
    x.fillText('曲のおわり', left0 + 6, yEnd - 5);
  }
  /* 角丸パスのローカル版（本編の roundRectPath は本編用 ctx を掴むため使えない） */
  function rr(rx, ry, rw, rh, rad) {
    x.beginPath();
    x.moveTo(rx + rad, ry);
    x.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
    x.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
    x.arcTo(rx, ry + rh, rx, ry, rad);
    x.arcTo(rx, ry, rx + rw, ry, rad);
    x.closePath();
  }
  /* ノーツの見た目は実ゲームに寄せる：タップ＝白→レーン色グラデの錠剤型＋白い芯、
     ロング＝帯（半透明＋二重の縁線＋縞）＋頭の二重リング＋尾の丸マーカー＋エンドバー、
     フリック＝専用色の錠剤型＋白いシェブロン（∧） */
  function edDrawNote(cy, lane, type, lenSteps, ghost) {
    var cx = edLaneCX(lane);
    var col = type === 'flick' ? FLICK_COL : LANE_COLORS[lane];
    var pw = laneW * 0.88 * (type === 'flick' ? 1.18 : 1);
    var ph = clamp(ed.cellH * 1.7, 15, 27) * (type === 'flick' ? 1.25 : 1);
    if (type === 'long') {
      /* 尾は頭より上（後のステップ側）に来る */
      var ty = cy - lenSteps * ed.cellH;
      var bw = laneW * 0.52;
      x.fillStyle = hexA(col, ghost ? 0.22 : 0.5);
      x.fillRect(cx - bw / 2, ty, bw, Math.max(2, cy - ty));
      x.strokeStyle = hexA(col, ghost ? 0.5 : 0.95); x.lineWidth = 2;
      x.beginPath(); x.moveTo(cx - bw / 2, cy); x.lineTo(cx - bw / 2, ty); x.moveTo(cx + bw / 2, cy); x.lineTo(cx + bw / 2, ty); x.stroke();
      x.strokeStyle = hexA(col, ghost ? 0.22 : 0.38); x.lineWidth = 1;
      for (var sy = ty + LONG_STRIPE_PX / 2; sy < cy - 2; sy += LONG_STRIPE_PX) { x.beginPath(); x.moveTo(cx - bw / 2 + 2, sy); x.lineTo(cx + bw / 2 - 2, sy); x.stroke(); }
      /* 尾：丸い終端マーカー＋中央のエンドバー（実ゲームの終端と同じ印） */
      var tr = clamp(laneW * 0.17, 6.5, 13);
      x.beginPath(); x.arc(cx, ty, tr, 0, Math.PI * 2);
      x.fillStyle = hexA(col, ghost ? 0.45 : 1); x.fill();
      x.lineWidth = 2.4; x.strokeStyle = 'rgba(255,255,255,.95)'; x.stroke();
      x.fillStyle = 'rgba(255,255,255,.95)';
      rr(cx - tr * 0.62, ty - tr * 0.17, tr * 1.24, tr * 0.34, tr * 0.17); x.fill();
    }
    var g = x.createLinearGradient(0, cy - ph / 2, 0, cy + ph / 2);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.28, col); g.addColorStop(1, col);
    x.fillStyle = ghost ? hexA(col, 0.45) : g;
    rr(cx - pw / 2, cy - ph / 2, pw, ph, ph / 2); x.fill();
    x.lineWidth = 1.6; x.strokeStyle = 'rgba(255,255,255,.9)';
    rr(cx - pw / 2, cy - ph / 2, pw, ph, ph / 2); x.stroke();
    if (type === 'flick') {
      var cw2 = pw * 0.30, ch2 = ph * 0.34;
      x.beginPath();
      x.moveTo(cx - cw2, cy + ch2 * 0.6); x.lineTo(cx, cy - ch2); x.lineTo(cx + cw2, cy + ch2 * 0.6);
      x.moveTo(cx - cw2 * 0.62, cy + ch2 * 1.2); x.lineTo(cx, cy - ch2 * 0.42); x.lineTo(cx + cw2 * 0.62, cy + ch2 * 1.2);
      x.lineWidth = 2.6; x.strokeStyle = '#fff'; x.lineJoin = 'round'; x.stroke();
    } else if (type === 'long') {
      x.lineWidth = 2.2; x.strokeStyle = 'rgba(255,255,255,.95)';
      rr(cx - pw / 2 - 3, cy - ph / 2 - 3, pw + 6, ph + 6, (ph + 6) / 2); x.stroke();
      x.lineWidth = 1.2; x.strokeStyle = hexA(col, 0.9);
      rr(cx - pw / 2 - 5.5, cy - ph / 2 - 5.5, pw + 11, ph + 11, (ph + 11) / 2); x.stroke();
      x.fillStyle = 'rgba(255,255,255,.92)';
      rr(cx - pw * 0.3, cy - 4.6, pw * 0.6, 3.6, 1.8); x.fill();
      rr(cx - pw * 0.3, cy + 1, pw * 0.6, 3.6, 1.8); x.fill();
    } else {
      x.fillStyle = 'rgba(255,255,255,.88)';
      rr(cx - pw * 0.3, cy - 2.6, pw * 0.6, 5.2, 2.6); x.fill();
    }
  }
  ed.notes.forEach(function (p) {
    if (p[0] + (p[2] === 'long' ? p[3] : 0) < st0 - 1 || p[0] > st1 + 1) return;
    var cy = Y(p[0]) - ed.cellH / 2 - off;
    edDrawNote(cy, p[1], p[2], p[2] === 'long' ? p[3] : 0, false);
    if (ed.sel && ed.sel.step === p[0] && ed.sel.lane === p[1]) {
      x.strokeStyle = '#ffc93c'; x.lineWidth = 3;
      var cx2 = edLaneCX(p[1]);
      var ph2 = clamp(ed.cellH * 1.7, 15, 27);
      var lenPx = (p[2] === 'long' ? p[3] * ed.cellH : 0);
      x.strokeRect(cx2 - laneW * 0.47, cy - lenPx - ph2 / 2 - 4, laneW * 0.94, lenPx + ph2 + 8);
    }
  });
  if (ed.longDraft) {
    var dp = ed.longDraft;
    var dcy = Y(dp.step) - ed.cellH / 2 - off;
    edDrawNote(dcy, dp.lane, 'long', Math.max(0, dp.end - dp.step), true);
  }
  if (edPlay.playing || edPlay.time > 0) {
    var py = Y(song.audio ? (song.segs ? gridStepAt(song, edPlay.time) : (edPlay.time - song.offset) / d.stepDur) : edPlay.time / d.stepDur) - off;
    if (py >= -2 && py <= H + 2) {
      x.strokeStyle = '#ffc93c'; x.lineWidth = 2.5;
      x.beginPath(); x.moveTo(left0, py); x.lineTo(W, py); x.stroke();
    }
  }
  var srcLbl = customEntry(ed.songId, ed.diff) ? 'カスタム譜面を編集中' : (officialEntry(ed.songId, ed.diff) ? '承認譜面をもとに編集' : '公式譜面をもとに編集');
  var hint = '';
  if (ed.longDraft) hint = ' ・ ロングの終わりの場所をタップしてね（やめるときは別の道具を選んでね）';
  else if (ed.sel) {
    var sn = ed.notes[edIndexAt(ed.sel.step, ed.sel.lane)];
    if (sn && sn[2] === 'long') hint = ' ・ ロングの後ろの端を引っぱると長さが変わるよ';
  }
  var barTotal = Math.max(1, Math.ceil(d.totalSteps / 16));
  var centerStep = total - (off + H / 2 - ED_PAD) / ed.cellH;
  var barNow = clamp(Math.floor(clamp(centerStep, 0, d.totalSteps) / 16) + 1, 1, barTotal);
  $('srEdInfo').textContent = song.title + '（' + DIFFS[ed.diff].label + '） ・ ノーツ ' + ed.notes.length + '音 ・ ' + srcLbl + (ed.dirty ? ' ・ 未保存の変更あり' : '') + ' ・ 📍' + barNow + ' / ' + barTotal + ' 小節' + hint;
  $('srEdUndoBtn').disabled = !ed.undo.length;
  $('srEdRedoBtn').disabled = !ed.redo.length;
  $('srEdPlayBtn').textContent = edPlay.playing ? '⏸ 停止' : '▶ 再生';
}
function edPushUndo() {
  ed.undo.push(JSON.stringify(ed.notes));
  if (ed.undo.length > 100) ed.undo.shift();
  ed.redo = [];
  ed.dirty = true;
}
function edSortNotes() { ed.notes.sort(function (a, b) { return (a[0] - b[0]) || (a[1] - b[1]); }); }
function edUndo() {
  if (!ed || !ed.undo.length) return;
  ed.redo.push(JSON.stringify(ed.notes));
  ed.notes = JSON.parse(ed.undo.pop());
  ed.sel = null; ed.longDraft = null; ed.dirty = true;
  edRender();
}
function edRedo() {
  if (!ed || !ed.redo.length) return;
  ed.undo.push(JSON.stringify(ed.notes));
  ed.notes = JSON.parse(ed.redo.pop());
  ed.sel = null; ed.longDraft = null; ed.dirty = true;
  edRender();
}
function edIndexAt(step, lane) {
  for (var i = 0; i < ed.notes.length; i++) if (ed.notes[i][0] === step && ed.notes[i][1] === lane) return i;
  return -1;
}
/* ---- 譜面ルールの強制（置けるかどうか。置けない理由を優しい言葉で返す） ---- */
function edCheckPlace(step, lane, type, len, exclIdx) {
  if (!ed) return 'エディタが開いていません';
  if (step < 0 || lane < 0 || lane > 3) return '置けない場所だよ';
  var endStep = step + (type === 'long' ? len : 0);
  if (endStep > edData().totalSteps) return '曲の終わりを過ぎちゃうよ';
  if (type === 'long' && (len < ED_LONG_MIN || len > ED_LONG_MAX)) return 'ロングの長さが変だよ';
  var i, n, nEnd;
  for (i = 0; i < ed.notes.length; i++) {
    if (i === exclIdx) continue;
    n = ed.notes[i];
    if (n[1] !== lane) continue;
    nEnd = n[0] + (n[2] === 'long' ? n[3] : 0);
    if (type === 'long' && n[2] === 'long') { if (step <= nEnd && n[0] <= endStep) return 'ロングが重なっちゃうよ'; }
    else if (type === 'long') { if (n[0] >= step && n[0] <= endStep) return 'ロングの途中には置けないよ'; }
    else if (n[2] === 'long') { if (step >= n[0] && step <= nEnd) return 'ロングの途中には置けないよ'; }
    else if (n[0] === step) return 'もうノーツがあるよ';
  }
  /* 実音源は delta で頭時刻が前後するため、ステップで区間外でも実時刻が
     同レーンのロング区間 [頭時刻, 尻時刻] に入る配置も弾く（生成側の最終
     ガードと同じ観点） */
  if (edSong().audio) {
    var candT = edHeadTime(step), candTail = type === 'long' ? edHeadTime(endStep) : candT;
    for (i = 0; i < ed.notes.length; i++) {
      if (i === exclIdx) continue;
      n = ed.notes[i];
      if (n[1] !== lane) continue;
      var nT = edHeadTime(n[0]);
      if (n[2] === 'long') {
        var nTail = edHeadTime(n[0] + n[3]);
        if (candT >= nT - 1e-6 && candT <= nTail + 1e-6) return 'ロングの途中には置けないよ';
      }
      if (type === 'long' && nT >= candT - 1e-6 && nT <= candTail + 1e-6) return 'ロングの途中には置けないよ';
    }
  }
  /* 占有：そのステップで「始まるノーツ＋占有中のロング」が2を超えないこと。
     ロングを置く場合は、区間の全ステップで自分が占有する分も数える */
  function occAt(s) {
    var c = 0;
    for (var j = 0; j < ed.notes.length; j++) {
      if (j === exclIdx) continue;
      var m = ed.notes[j];
      if (m[0] === s) c++;
      if (m[2] === 'long' && m[0] < s && s <= m[0] + m[3]) c++;
    }
    return c;
  }
  if (occAt(step) + 1 > 2) return 'ここは指が足りなくなっちゃうよ';
  if (type === 'long') {
    for (var s = step + 0.5; s <= endStep; s += 0.5) {
      if (occAt(s) + 1 > 2) return 'ここは指が足りなくなっちゃうよ';
    }
  }
  return null;
}
function edReject(msg) {
  showToast(msg, 1800);
  if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) {} }
}
/* パレット（モード行・ノーツ種別行）と追従ボタンの見た目を現在状態に合わせる */
function edSyncPalette() {
  document.querySelectorAll('#srEditorPanel .edMode').forEach(function (b) { b.classList.toggle('on', !!ed && b.dataset.mode === ed.mode); });
  document.querySelectorAll('#srEditorPanel .edPal').forEach(function (b) { b.classList.toggle('on', !!ed && b.dataset.tool === ed.tool); });
  var fb = $('srEdFollowBtn');
  if (fb) fb.textContent = edPlay.follow ? '🎯 追従中' : '🎯 追従する';
}
/* チェックを通してから置く（アンドゥは呼び出し側で積む） */
function edApplyPlace(step, lane, type, len) {
  ed.notes.push(type === 'long' ? [step, lane, 'long', len] : [step, lane, type]);
  edSortNotes();
}
/* ---- ポインタ操作 ---- */
var edDrag = null; /* {note, mode:'move'|'resize', undoPushed} */
var edErasing = false;
var edDraftDrag = false;
var edScrollDrag = null;
function edPointerPos(e) {
  var wrap = $('srEdStageWrap');
  var r = wrap.getBoundingClientRect();
  var contentY = (e.clientY - r.top) + wrap.scrollTop;
  var x = e.clientX - r.left;
  var lane = clamp(Math.floor((x - edGeom.left0) / edGeom.laneW), 0, 3);
  return { rawStep: edRawStepFromContentY(contentY), lane: lane, ruler: x < ED_RULER_W, slide: x < ED_RULER_W, y: e.clientY - r.top };
}
function edSnapStep(raw) {
  var s = Math.round(raw / ed.snap) * ed.snap;
  return Math.max(0, Math.round(s * 2) / 2);
}
function edHitNote(rawStep, lane) {
  var best = null;
  for (var i = 0; i < ed.notes.length; i++) {
    var n = ed.notes[i];
    if (n[1] !== lane) continue;
    if (Math.abs(n[0] - rawStep) <= 0.51) return { idx: i, zone: 'head' };
    if (n[2] === 'long' && rawStep > n[0] && rawStep <= n[0] + n[3]) {
      if (!best) best = { idx: i, zone: rawStep >= n[0] + n[3] - 0.51 ? 'tail' : 'body' };
    }
  }
  return best;
}
function edCanvasDown(e) {
  if (!ed) return;
  e.preventDefault();
  var wrap0 = $('srEdStageWrap');
  var pos = edPointerPos(e);
  if (pos.ruler) {
    /* スライド専用領域（左端のスライドスペース）：どのモードでもノーツ操作にせず、
       スクロールだけ受け付ける（スライドしようとしてノーツに触れる事故を防ぐ） */
    edScrollDrag = { y: e.clientY, st: wrap0.scrollTop };
    /* スライド操作はユーザーの意思：再生中でも追従を切る */
    if (edPlay.playing && edPlay.follow) { edPlay.follow = false; edSyncPalette(); }
    return;
  }
  edStopPlayback();
  if (ed.mode === 'erase') {
    edErasing = true;
    var hitE = edHitNote(pos.rawStep, pos.lane);
    if (hitE) {
      edPushUndo();
      edDrag = { undoPushed: true };
      ed.notes.splice(hitE.idx, 1);
      ed.sel = null;
      edRender();
    }
    return;
  }
  if (ed.mode === 'select') {
    /* 選択モード：タップ＝選択、ドラッグ＝移動／長さ変更。配置はしない */
    var hit = edHitNote(pos.rawStep, pos.lane);
    if (hit) {
      var n = ed.notes[hit.idx];
      ed.sel = { step: n[0], lane: n[1] };
      edDrag = { note: n, mode: hit.zone === 'tail' ? 'resize' : 'move', undoPushed: false };
    } else {
      ed.sel = null;
    }
    edRender();
    return;
  }
  /* 追加モード：タップ＝配置だけ（選択・移動はしない） */
  var st = edSnapStep(pos.rawStep);
  if (ed.tool === 'long') {
    if (ed.longDraft && ed.longDraft.lane === pos.lane) {
      var len = st - ed.longDraft.step;
      if (len >= ED_LONG_MIN) {
        var msg = edCheckPlace(ed.longDraft.step, pos.lane, 'long', len, -1);
        if (msg) { edReject(msg); return; }
        edPushUndo();
        edApplyPlace(ed.longDraft.step, pos.lane, 'long', len);
        ed.longDraft = null;
        edRender();
      } else {
        ed.longDraft = { step: st, lane: pos.lane, end: st };
        edDraftDrag = true;
        edRender();
      }
      return;
    }
    ed.longDraft = { step: st, lane: pos.lane, end: st };
    edDraftDrag = true;
    edRender();
    return;
  }
  /* タップ／フリックの配置 */
  if (edIndexAt(st, pos.lane) >= 0) { edReject('ここにはもうノーツがあるよ'); return; }
  var msg2 = edCheckPlace(st, pos.lane, ed.tool, 0, -1);
  if (msg2) { edReject(msg2); return; }
  edPushUndo();
  edApplyPlace(st, pos.lane, ed.tool, 0);
  edRender();
}
function edCanvasMove(e) {
  if (!ed) return;
  if (edScrollDrag) {
    $('srEdStageWrap').scrollTop = edScrollDrag.st - (e.clientY - edScrollDrag.y);
    return;
  }
  var pos = edPointerPos(e);
  if (edErasing) {
    var hit = edHitNote(pos.rawStep, pos.lane);
    if (hit) {
      if (!edDrag || !edDrag.undoPushed) { edPushUndo(); edDrag = { undoPushed: true }; }
      ed.notes.splice(hit.idx, 1);
      edRender();
    }
    return;
  }
  if (edDraftDrag && ed.longDraft) {
    ed.longDraft.end = Math.max(ed.longDraft.step, edSnapStep(pos.rawStep));
    edRender();
    return;
  }
  if (!edDrag || !edDrag.note) return;
  var note = edDrag.note;
  var idx = ed.notes.indexOf(note);
  if (idx < 0) { edDrag = null; return; }
  if (edDrag.mode === 'resize') {
    var newLen = clamp(edSnapStep(pos.rawStep) - note[0], ED_LONG_MIN, ED_LONG_MAX);
    if (newLen !== note[3]) {
      if (!edCheckPlace(note[0], note[1], 'long', newLen, idx)) {
        if (!edDrag.undoPushed) { edPushUndo(); edDrag.undoPushed = true; }
        note[3] = newLen;
        ed.sel = { step: note[0], lane: note[1] };
        edRender();
      }
    }
    return;
  }
  /* move：レーンもステップも自由に動ける。通過できない場所では止まる */
  var nStep = edSnapStep(pos.rawStep);
  var nLane = pos.lane;
  if (nStep === note[0] && nLane === note[1]) return;
  if (!edCheckPlace(nStep, nLane, note[2], note[2] === 'long' ? note[3] : 0, idx)) {
    if (!edDrag.undoPushed) { edPushUndo(); edDrag.undoPushed = true; }
    note[0] = nStep; note[1] = nLane;
    edSortNotes();
    ed.sel = { step: nStep, lane: nLane };
    edRender();
  }
}
function edCanvasUp() {
  if (ed && edDraftDrag && ed.longDraft) {
    var len = ed.longDraft.end - ed.longDraft.step;
    if (len >= ED_LONG_MIN) {
      var msg = edCheckPlace(ed.longDraft.step, ed.longDraft.lane, 'long', len, -1);
      if (!msg) {
        edPushUndo();
        edApplyPlace(ed.longDraft.step, ed.longDraft.lane, 'long', len);
        ed.longDraft = null;
      } else {
        edReject(msg); /* 下書きは残すので、終わりの場所を選び直せる */
      }
    }
    edRender();
  }
  edDrag = null;
  edErasing = false;
  edDraftDrag = false;
  edScrollDrag = null;
}
/* ---- エディタ内プレビュー再生（記録には一切触れない） ---- */
function edPlayStart() {
  if (!ed) return;
  ensureAudio();
  var song = edSong(), d = edData();
  var startStep = edViewBottomStep(); /* 見えている範囲の下端（いちばん早いステップ）から再生 */
  edPlay.fromStep = startStep;
  /* 再生を始めた時の表示位置を覚える（ストップでここへ戻る） */
  var wrapS = $('srEdStageWrap');
  edPlay.startScrollTop = wrapS ? wrapS.scrollTop : null;
  /* 再生開始時は追従ON。ヒット音リスト（時刻順）を用意し、開始位置より前の分は読み飛ばす */
  edPlay.follow = true;
  edPlay.sfxCount = 0;
  edPlay.sfxList = ed.notes.map(function (n) { return { time: edHeadTime(n[0]), lane: n[1], type: n[2] }; }).sort(function (a, b) { return a.time - b.time; });
  edPlay.sfxIdx = 0;
  var startTime = edHeadTime(startStep);
  while (edPlay.sfxIdx < edPlay.sfxList.length && edPlay.sfxList[edPlay.sfxIdx].time < startTime - 0.02) edPlay.sfxIdx++;
  edSyncPalette();
  if (song.audio) {
    var begin = function () {
      if (!ed) return;
      var el = ensureAudioEl();
      if (!audioURLs[song.id]) return;
      el.src = audioURLs[song.id];
      el.muted = muted;
      el.volume = musicVol();
      try { el.currentTime = song.segs ? gridTime(song, startStep) : song.offset + startStep * d.stepDur; } catch (e) {}
      var p = null;
      try { p = el.play(); } catch (e) {}
      if (p && p.catch) p.catch(function () {});
      edPlay.playing = true;
      edPlay.raf = requestAnimationFrame(edPlayTick);
      edRender();
    };
    if (audioDataReady(song)) { loadAudioTrack(song, function () {}); begin(); }
    else {
      showToast('音源を読み込んでいます…', 2000);
      loadAudioTrack(song, function (err) { if (!err) begin(); });
    }
  }
  /* v155: シンセ曲用のエディタ再生（edSynthTick／scheduleStep 駆動）は曲の全廃に伴い除去 */
}
function edPlayTick() {
  if (!ed || !edPlay.playing) return;
  var song = edSong(), d = edData();
  edPlay.time = audioEl ? audioEl.currentTime : 0;
  if (audioEl && audioEl.ended) { edStopPlayback(); return; }
  edRender();
  /* プレビューでもノーツが判定位置に来たらヒット音を鳴らす
     （通常演奏と同じ laneTapSound/flickSound＝同じ音量設定に従う） */
  if (edPlay.sfxList) {
    while (edPlay.sfxIdx < edPlay.sfxList.length && edPlay.sfxList[edPlay.sfxIdx].time <= edPlay.time + 0.001) {
      var sn = edPlay.sfxList[edPlay.sfxIdx++];
      if (sn.type === 'flick') flickSound(); else laneTapSound(sn.lane);
      edPlay.sfxCount++;
    }
  }
  /* 追従はユーザーが手でスクロールしたら切れる（勝手に戻さない）。
     再生ヘッドは下から上へ進むので、ヘッドを画面の下寄りに置いて
     これから来るノーツ（ヘッドより上）が見える位置へ送る */
  var wrap = $('srEdStageWrap');
  var py = edStepLineY(song.audio ? (song.segs ? gridStepAt(song, edPlay.time) : (edPlay.time - song.offset) / d.stepDur) : edPlay.time / d.stepDur);
  if (edPlay.follow && (py < wrap.scrollTop + 30 || py > wrap.scrollTop + wrap.clientHeight - 30)) {
    edPlay.selfScroll = true;
    wrap.scrollTop = clamp(py - wrap.clientHeight + 90, 0, Math.max(0, edContentH() - wrap.clientHeight));
  }
  edPlay.raf = requestAnimationFrame(edPlayTick);
}
/* restore=true は「ユーザーがストップした」時だけ：再生を始めたフレームへ表示を戻す。
   曲の終わりまで再生し切った時（edPlayTick からの呼び出し）は戻さない */
function edStopPlayback(restore) {
  if (edPlay.timer) { clearInterval(edPlay.timer); edPlay.timer = null; }
  if (edPlay.raf) cancelAnimationFrame(edPlay.raf);
  if (edPlay.playing && ed && edSong().audio && audioEl) {
    try { audioEl.pause(); } catch (e) {}
  }
  var wasPlaying = edPlay.playing;
  edPlay.playing = false;
  edPlay.time = 0;
  var backTo = (restore && wasPlaying) ? edPlay.startScrollTop : null;
  edPlay.startScrollTop = null;
  if (ed) {
    if (backTo != null) { var w = $('srEdStageWrap'); if (w) w.scrollTop = backTo; }
    edRender();
  }
}
/* ---- テストプレイ（記録抑制の経路：curPlayOpts.test） ---- */
function edTestPlay() {
  if (!ed) return;
  edStopPlayback();
  var song = edSong(), d = edData();
  var wrap = $('srEdStageWrap');
  var startStep = edViewBottomStep(); /* 見えている範囲の下端（いちばん早いステップ）からテストプレイ */
  var startPos = song.audio ? (song.segs ? gridTime(song, startStep) : song.offset + startStep * d.stepDur) : startStep * d.stepDur;
  edTestData = {
    songId: ed.songId, diff: ed.diff,
    notes: edCloneNotes(ed.notes),
    startPos: startPos
  };
  editorTest = edTestData;
  /* テストプレイが終わったらエディタへ戻れるよう、今の編集状態を丸ごと控える */
  edSession = {
    songId: ed.songId, diff: ed.diff, notes: edCloneNotes(ed.notes),
    tool: ed.tool, mode: ed.mode, snap: ed.snap, cellH: ed.cellH,
    undo: ed.undo.slice(), redo: ed.redo.slice(), dirty: ed.dirty,
    scrollTop: wrap.scrollTop, startPos: startPos
  };
  var sid = ed.songId, df = ed.diff;
  $('srEditorPanel').classList.add('hidden');
  ed = null;
  mode = 'solo';
  selSong = sid; selDiff = df;
  renderSongList();
  ensureAudio();
  startSong();
}
/* ---- 保存／アップロード／公式に戻す／書き出し・読み込み ---- */
function edSave() {
  if (!ed) return;
  saveCustomEntry(ed.songId, ed.diff, ed.notes.map(function (p) { return srNormStepNote(p); }));
  setChartSrc(ed.songId, ed.diff, 'custom');
  ed.dirty = false;
  edExitDisarm();
  showToast('💾 カスタム譜面として保存しました', 2200);
  edRender();
}
function edUpload() {
  if (!ed) return;
  if (!window.PWAccount || !PWAccount.user()) { showToast('アップロードにはログインが必要です', 2400); return; }
  if (!PWAccount.submitChartSubmission) { showToast('アップロードできませんでした', 2400); return; }
  edSave();
  var song = edSong();
  showToast('📤 アップロードしています…', 2000);
  PWAccount.submitChartSubmission({
    game: 'starrhythm',
    songId: ed.songId, diff: ed.diff, songTitle: song.title,
    notes: ed.notes.map(function (p) { return srNormStepNote(p); })
  }).then(function (r) {
    showToast(r && r.ok ? '📤 アップロードしました！承認されると公式譜面になります' : 'アップロードできませんでした' + (r && r.msg ? '（' + r.msg + '）' : ''), 3000);
  });
}
var edRevertArmed = false;
function edRevert() {
  if (!ed) return;
  var btn = $('srEdRevertBtn');
  if (!customEntry(ed.songId, ed.diff)) { showToast('この譜面のカスタムはまだありません', 2200); return; }
  if (!edRevertArmed) {
    edRevertArmed = true;
    btn.textContent = '⚠ 本当にカスタムを消しますか？（もう一度タップで実行）';
    showToast('⚠ もう一度「公式に戻す」を押すと、カスタムを消して公式譜面に戻します', 3200);
    setTimeout(function () { edRevertArmed = false; btn.textContent = '公式に戻す'; }, 3500);
    return;
  }
  edRevertArmed = false;
  btn.textContent = '公式に戻す';
  deleteCustomEntry(ed.songId, ed.diff);
  setChartSrc(ed.songId, ed.diff, 'official');
  edLoadChart();
  edRender();
  showToast('公式譜面に戻しました（カスタムは削除されました）', 2600);
}
function edExport() {
  if (!ed) return;
  $('srEdIoTtl').textContent = '📋 譜面の書き出し';
  $('srEdIoNote').textContent = 'このテキストをコピーして保存しておくと、バックアップや共有ができます。';
  $('srEdIoText').value = JSON.stringify({ app: 'playweb-starrhythm-chart', v: 1, song: ed.songId, diff: ed.diff, notes: ed.notes.map(function (p) { return srNormStepNote(p); }) });
  $('srEdIoDoBtn').classList.add('hidden');
  $('srEdIoCopyBtn').classList.remove('hidden');
  $('srEdIoModal').classList.remove('hidden');
}
function edImportOpen() {
  if (!ed) return;
  $('srEdIoTtl').textContent = '📥 譜面の読み込み';
  $('srEdIoNote').textContent = '書き出したテキストを貼り付けて「この内容で読み込む」を押してください。今の編集内容は置き換わります（もどるで戻せます）。ルールに合わないノーツは入りません。';
  $('srEdIoText').value = '';
  $('srEdIoDoBtn').classList.remove('hidden');
  $('srEdIoCopyBtn').classList.add('hidden');
  $('srEdIoModal').classList.remove('hidden');
}
function edImportDo() {
  if (!ed) return;
  var obj = null;
  try { obj = JSON.parse($('srEdIoText').value); } catch (e) {}
  if (!obj || obj.app !== 'playweb-starrhythm-chart' || !Array.isArray(obj.notes)) { showToast('読み込めませんでした（形式が違います）', 2400); return; }
  var parsed = [];
  for (var i = 0; i < obj.notes.length; i++) {
    var p = obj.notes[i];
    if (!Array.isArray(p) || typeof p[0] !== 'number' || !(p[0] >= 0) || typeof p[1] !== 'number' || p[1] < 0 || p[1] > 3) { showToast('読み込めませんでした（ノーツの形式が違います）', 2400); return; }
    if (p[2] !== 'tap' && p[2] !== 'long' && p[2] !== 'flick') { showToast('読み込めませんでした（ノーツの種類が違います）', 2400); return; }
    if (p[2] === 'long' && (typeof p[3] !== 'number' || p[3] < ED_LONG_MIN || p[3] > ED_LONG_MAX)) { showToast('読み込めませんでした（ロングの長さが違います）', 2400); return; }
    parsed.push(srNormStepNote([Math.round(p[0] * 2) / 2, Math.round(p[1]), p[2], p[3]]));
  }
  parsed.sort(function (a, b) { return (a[0] - b[0]) || (a[1] - b[1]); });
  /* ルールに合うものだけを順に入れる（合わないものは数えて知らせる） */
  edPushUndo();
  var keep = ed.notes;
  ed.notes = [];
  var skipped = 0;
  parsed.forEach(function (p) {
    if (edCheckPlace(p[0], p[1], p[2], p[2] === 'long' ? p[3] : 0, -1)) { skipped++; return; }
    ed.notes.push(p);
  });
  if (!ed.notes.length && parsed.length) { ed.notes = keep; ed.undo.pop(); showToast('読み込めませんでした（ルールに合うノーツがありませんでした）', 2600); return; }
  edSortNotes();
  ed.sel = null; ed.longDraft = null;
  $('srEdIoModal').classList.add('hidden');
  edRender();
  showToast('📥 読み込みました' + (skipped ? '（' + skipped + '音はルールに合わず入りませんでした）' : '') + '。保存ボタンで確定します', 3000);
}
/* ---- エディタの配線 ---- */
$('editorBtn').addEventListener('click', function () { ensureAudio(); openEditor(); });
$('srEdClose').addEventListener('click', function () { requestCloseEditor(); });
$('srEdExitBtn').addEventListener('click', function () { requestCloseEditor(); });
$('srEdSongSel').addEventListener('change', function () {
  if (!ed) return;
  ed.songId = this.value;
  edStopPlayback();
  edLoadChart();
  edScrollToStart();
});
$('srEdDiffSel').addEventListener('change', function () {
  if (!ed) return;
  ed.diff = this.value;
  edStopPlayback();
  edLoadChart();
  edScrollToStart();
});
document.querySelectorAll('#srEditorPanel .edPal').forEach(function (b) {
  b.addEventListener('click', function () {
    if (!ed) return;
    var tool = b.dataset.tool;
    /* 種別の変更は選択モード専用：選択中のノーツの種類を変える。
       追加モードで押した場合は「次に置く種類」の切り替えだけ（変換しない） */
    if (ed.mode === 'select' && ed.sel) {
      var idx = edIndexAt(ed.sel.step, ed.sel.lane);
      if (idx >= 0 && ed.notes[idx][2] !== tool) {
        var n = ed.notes[idx];
        var newLen = tool === 'long' ? 4 : 0;
        var msg = edCheckPlace(n[0], n[1], tool, newLen, idx);
        if (msg) { edReject(msg); return; }
        edPushUndo();
        n[2] = tool; n[3] = newLen;
        ed.tool = tool;
        edSyncPalette();
        edRender();
        return;
      }
    }
    if (tool !== 'long') ed.longDraft = null;
    ed.tool = tool;
    if (ed.mode === 'erase') ed.mode = 'add';
    edSyncPalette();
    edRender();
  });
});
document.querySelectorAll('#srEditorPanel .edMode').forEach(function (b) {
  b.addEventListener('click', function () {
    if (!ed) return;
    ed.mode = b.dataset.mode;
    if (ed.mode !== 'add') ed.longDraft = null;
    edSyncPalette();
    edRender();
  });
});
$('srEdFollowBtn').addEventListener('click', function () {
  edPlay.follow = !edPlay.follow;
  edSyncPalette();
});
/* 再生中のユーザー側スクロールを検出したら追従を切る（自分の自動スクロールは除外） */
$('srEdStageWrap').addEventListener('scroll', function () {
  if (edPlay.selfScroll) { edPlay.selfScroll = false; return; }
  if (edPlay.playing && edPlay.follow) { edPlay.follow = false; edSyncPalette(); }
});
$('srEdStageWrap').addEventListener('wheel', function () {
  if (edPlay.playing && edPlay.follow) { edPlay.follow = false; edSyncPalette(); }
}, { passive: true });
document.querySelectorAll('#srEditorPanel .edSnap').forEach(function (b) {
  b.addEventListener('click', function () {
    if (!ed) return;
    ed.snap = parseFloat(b.dataset.snap);
    document.querySelectorAll('#srEditorPanel .edSnap').forEach(function (y) { y.classList.toggle('on', parseFloat(y.dataset.snap) === ed.snap); });
  });
});
$('srEdZoomIn').addEventListener('click', function () {
  if (!ed) return;
  var i = ED_ZOOMS.indexOf(ed.cellH);
  if (i < ED_ZOOMS.length - 1) edZoomTo(ED_ZOOMS[i + 1]); /* 今見ている位置を保ったまま拡大 */
});
$('srEdZoomOut').addEventListener('click', function () {
  if (!ed) return;
  var i = ED_ZOOMS.indexOf(ed.cellH);
  if (i > 0) edZoomTo(ED_ZOOMS[i - 1]); /* 今見ている位置を保ったまま縮小 */
});
$('srEdUndoBtn').addEventListener('click', edUndo);
$('srEdRedoBtn').addEventListener('click', edRedo);
$('srEdPlayBtn').addEventListener('click', function () { if (edPlay.playing) edStopPlayback(true); else edPlayStart(); });
$('srEdTestBtn').addEventListener('click', edTestPlay);
$('srEdHomeBtn').addEventListener('click', function () { edScrollToStart(); }); /* 譜面の先頭（下端）へ一発ジャンプ */
$('srEdSaveBtn').addEventListener('click', edSave);
$('srEdUploadBtn').addEventListener('click', function () {
  if (!ed) return;
  /* 誤タップ防止：即送信せず、対象（曲・難易度・ノーツ数）を見せて確認してから送る */
  var song = edSong();
  $('srEdUploadText').textContent = '曲：' + song.title + '\n難易度：' + DIFFS[ed.diff].label + '\nノーツ数：' + ed.notes.length + '\n公式譜面の承認申請として送信します。';
  $('srEdUploadModal').classList.remove('hidden');
});
$('srEdUploadYes').addEventListener('click', function () {
  $('srEdUploadModal').classList.add('hidden');
  edUpload();
});
$('srEdUploadNo').addEventListener('click', function () {
  $('srEdUploadModal').classList.add('hidden');
});
$('srEdRevertBtn').addEventListener('click', edRevert);
$('srEdExportBtn').addEventListener('click', edExport);
$('srEdImportBtn').addEventListener('click', edImportOpen);
$('srEdIoDoBtn').addEventListener('click', edImportDo);
$('srEdIoCopyBtn').addEventListener('click', function () {
  var t = $('srEdIoText');
  t.select();
  try { document.execCommand('copy'); } catch (e) {}
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t.value).catch(function () {});
  showToast('コピーしました', 1600);
});
$('srEdIoClose').addEventListener('click', function () { $('srEdIoModal').classList.add('hidden'); });
$('srEdIoCancelBtn').addEventListener('click', function () { $('srEdIoModal').classList.add('hidden'); });
/* pointerdown はキャンバスではなくラッパーで受ける：スティッキー表示のキャンバスは
   表示幅ちょうどのため、右端ぎわの列がキャンバスの外（ラッパー）に当たって
   反応しなくなるのを防ぐ（座標計算は元々ラッパー基準） */
$('srEdStageWrap').addEventListener('pointerdown', edCanvasDown);
window.addEventListener('pointermove', edCanvasMove);
window.addEventListener('pointerup', edCanvasUp);
$('srEdStageWrap').addEventListener('scroll', function () { if (ed && !edPlay.playing) edRender(); });

window.__sr = {
  SONGS: SONGS, DIFFS: DIFFS, buildSongData: buildSongData, buildChart: buildChart,
  judgeFor: judgeFor, gaugeDelta: gaugeDelta, makeResult: makeResult, JUDGE_FACTOR: JUDGE_FACTOR,
  mulberry32: mulberry32,
  gridTime: gridTime, gridStepAt: gridStepAt, songSegs: songSegs, songTotalSteps: songTotalSteps,
  state: function () { return { playing: playing, songTime: songTime, score: Math.floor(scoreF), combo: combo, maxCombo: maxCombo, gauge: gauge, fever: fever, counts: counts, chartLen: chart.length, held: heldLane.slice() }; },
  startSolo: function (songId, diff) { mode = 'solo'; selSong = songId; selDiff = diff; startSong(); },
  pressLane: function (lane) { heldLane[lane]++; virtHoldUntil[lane] = 0; pressLane(lane); },
  pressLaneAt: function (lane, jt) { heldLane[lane]++; virtHoldUntil[lane] = 0; pressLane(lane, jt); },
  releaseLane: function (lane) { laneHoldEnd(lane, false); releaseLane(lane); },
  releaseLaneAt: function (lane, jt) { laneHoldEnd(lane, false); releaseLane(lane, jt); },
  /* pointercancel 等の「追跡の途絶」を再現するフック：本人のリリースではない
     終了として押下を1つ外し、仮想保持（1秒）を残す */
  interruptLane: function (lane) { laneHoldEnd(lane, true); releaseLane(lane); },
  virtHoldUntil: function () { return virtHoldUntil.slice(); },
  flick: function (dir) { flickAttempt(dir, null); },
  flickAt: function (dir, jt) { flickAttempt(dir, null, jt); },
  songTimeAt: function (ts) { return songTimeAt(ts); },
  getJudgeOffset: function () { return judgeOffsetMs; },
  setJudgeOffset: function (ms) { setJudgeOffset(ms); },
  lastJudgeDt: function () { return lastJudgeDt; },
  calib: {
    open: openCalib, start: startCalib, tapAt: calibTapAt, tick: calibTick, compute: calibCompute,
    apply: applyCalib, close: closeCalib, timeAt: calibTimeAt,
    state: function () { return calib ? { active: true, finished: calib.finished, taps: Object.keys(calib.byBeat).length, result: calib.result } : { active: false }; }
  },
  getNoteSize: function () { return noteSize; },
  setNoteSize: function (v) { setNoteSize(v); },
  noteSizes: function () { return NOTE_SIZES.slice(); },
  previewInfo: function () { return preview ? { songId: preview.songId, kind: preview.kind, start: preview.start, end: preview.end } : null; },
  startPreview: function (id) { startPreview(songById(id)); },
  stopPreview: function () { stopPreview(); },
  setTime: function (t) { timeOverride = t; },
  clearTime: function () { timeOverride = null; },
  step: function (dtF) { stepGame(dtF || 1 / 60); },
  upcoming: function (within) {
    var out = [];
    for (var i = 0; i < chart.length; i++) {
      var nt = chart[i];
      if (nt.state !== 'wait') continue;
      if (nt.t - songTime > within) break;
      out.push({ i: i, t: nt.t, lane: nt.lane, type: nt.type, dir: nt.dir, lenSec: nt.lenSec });
    }
    return out;
  },
  finishNow: function () { if (playing) { finishSong(); } },
  flickColor: FLICK_COL,
  /* v155: scheduleStep / vocalCalls のテスト公開は、シンセ再生経路の除去に伴い廃止 */
  judgeBar: function () { return judgeBarSegs(); },
  judgeBarRect: function () { return judgeBarRect(); },
  judgeBarH: function () { return JUDGE_BAR_H; },
  perspU: perspU,
  noteVisual: function (nt) { return noteVisual(nt, noteY(nt.t)); },
  noteYAt: function (t) { return noteY(t); },
  judgeYAt: function () { return judgeY(); },
  padRect: function (lane) { return padRect(lane); },
  laneFromX: function (x) { return laneFromX(x); },
  noteState: function (i) { return chart[i] ? chart[i].state : null; },
  getSpeed: function () { return speedMul; },
  setSpeed: function (v) { setSpeed(v); },
  getTapSe: function () { return tapSe; },
  tapSound: function (lane) { laneTapSound(lane); },
  setTapSe: function (id) { setTapSe(id); },
  getSeVol: function () { return sePct / 100; },
  getSePct: function () { return sePct; },
  setSeVolPct: function (p) { setSeVolPct(p); },
  getMusicVolPct: function () { return musicVolPct; },
  setMusicVolPct: function (p) { setMusicVolPct(p); },
  tapSes: function () { return TAP_SES.map(function (s) { return s.id; }); },
  judgeFontPx: function () { return JUDGE_FONT_PX; },
  judgePopMs: function () { return JUDGE_POP_MS; },
  chorusOf: function (id) { var s = songById(id); return chorusRangesSec(s, buildSongData(s)); },
  onsetAt: function (id, step) { return onsetAt(songById(id), step); },
  chorusMul: function () { return CHORUS_MUL; },
  chorusMixNow: function () { return chorusMix; },
  approachSec: function () { return approachSec(); },
  audioInfo: function () { return { active: curAudioActive, started: audioStartedFlag, ended: audioEndedFlag, duration: (audioEl && isFinite(audioEl.duration)) ? audioEl.duration : null, currentTime: audioEl ? audioEl.currentTime : null, paused: audioEl ? audioEl.paused : null }; },
  audioReady: function (id) { var s = songById(id); return s.audio ? audioDataReady(s) : null; },
  audioDl: { rev: function () { return AUDIO_REV; }, storedRev: audioDlRev, totalParts: audioDlTotalParts, sizeText: audioDlSizeText, songs: function () { return audioDlSongs().map(function (s) { return s.id; }); } },
  audioEl: function () { return audioEl; },
  padInfo: function (lane) { var p = padRect(lane), s = judgeBarSegs()[lane]; return { pad: p, seg: s, same: p.x === s.x && p.y === s.y && p.w === s.w && p.h === s.h, judgeY: judgeY() }; },
  toastVisible: function () { var el = $('audioToast'); return !!el && !el.classList.contains('hidden'); },
  /* v118 新要素 */
  judgeStats: function () { return judgeStatsCalc(); },
  rating: function () { return computeRating(); },
  chartValueOf: function (rec, lv) { return chartValueOf(rec, lv); },
  ratingTitle: function (r) { return ratingTitle(r); },
  stamps: function () { return loadStamps(); },
  stampProgress: function () { return stampProgress(); },
  stats: function () { return loadStats(); },
  favs: function () { return loadFavs(); },
  toggleFav: function (id) { var r = toggleFav(id); renderSongList(); return r; },
  dailySong: function (ds) { return dailySongFor(ds || dailyDateStr()).id; },
  dailyDateStr: function () { return dailyDateStr(); },
  setFilter: function (f) { songFilter = f; renderSongList(); return filteredSongs().map(function (s) { return s.id; }); },
  setGenre: function (g) { selGenre = g; renderSongList(); return filteredSongs().map(function (s) { return s.id; }); },
  genreList: genreList,
  songCat: songCat,
  filteredIds: function () { return filteredSongs().map(function (s) { return s.id; }); },
  setPractice: function (on) { practiceOn = !!on; if (on) autoOn = false; },
  setAuto: function (on) { autoOn = !!on; if (on) practiceOn = false; },
  playOpts: function () { return { practice: curPlayOpts.practice, auto: curPlayOpts.auto, test: !!curPlayOpts.test, custom: !!curPlayOpts.custom, practiceToggle: practiceOn, autoToggle: autoOn, startOffset: playStartOffset }; },
  pause: function () { pauseGame(); },
  resume: function () { resumeGame(); },
  restart: function () { restartSong(); },
  restartTestTop: function () { restartSongWithOffset(0); },
  restartTestStart: function () { restartSongWithOffset((typeof edTestData !== 'undefined' && edTestData) ? edTestData.startPos : 0); },
  pauseTestBtns: function () { return { top: !$('pauseTestTopBtn').classList.contains('hidden'), start: !$('pauseTestStartBtn').classList.contains('hidden') }; },
  isPaused: function () { return paused; },
  practiceStartSec: function (id) { return practiceStartSec(songById(id)); },
  getBest: function (id, diff) { return getBest(id, diff); },
  /* v121: 譜面エディタ／公式譜面置き換え（テスト用） */
  editor: {
    isUser: isEditorUser, open: openEditor, close: closeEditor,
    state: function () { return ed ? { song: ed.songId, diff: ed.diff, notes: edCloneNotes(ed.notes), tool: ed.tool, mode: ed.mode, snap: ed.snap, cellH: ed.cellH, cellW: ed.cellH, dirty: ed.dirty, undoLen: ed.undo.length, redoLen: ed.redo.length, sel: ed.sel, draft: ed.longDraft } : null; },
    hasSession: function () { return !!edSession; },
    testData: function () { return edTestData ? { song: edTestData.songId, diff: edTestData.diff, notes: edCloneNotes(edTestData.notes), startPos: edTestData.startPos } : null; },
    stepY: function (step) { return ed ? edStepCenterY(step) : null; },
    stepLineY: function (step) { return ed ? edStepLineY(step) : null; },
    rawStepAt: function (contentY) { return ed ? edRawStepFromContentY(contentY) : null; },
    bottomStep: function () { return ed ? edViewBottomStep() : null; },
    scrollInfo: function () {
      if (!ed) return null;
      var w = $('srEdStageWrap');
      var viewH = w ? (w.clientHeight || 0) : 0;
      var cH = edContentH();
      var max = w ? Math.max(0, w.scrollHeight - viewH) : 0;
      var thumbH = viewH ? Math.max(26, viewH * viewH / cH) : 0;
      var thumbY = (w && max > 0 && viewH > thumbH) ? clamp(w.scrollTop / max, 0, 1) * (viewH - thumbH) : 0;
      var d = edData();
      var barTotal = Math.max(1, Math.ceil(d.totalSteps / 16));
      var centerStep = edTotalSteps() - ((w ? w.scrollTop + viewH / 2 : 0) - ED_PAD) / ed.cellH;
      var barNow = clamp(Math.floor(clamp(centerStep, 0, d.totalSteps) / 16) + 1, 1, barTotal);
      return { scrollTop: w ? w.scrollTop : 0, max: max, contentH: cH, thumbH: thumbH, thumbY: thumbY, barNow: barNow, barTotal: barTotal, posText: barNow + ' / ' + barTotal + ' 小節' };
    },
    returnToEditor: returnToEditor,
    setTool: function (t) { if (!ed) return; if (t === 'erase') ed.mode = 'erase'; else { ed.tool = t; if (ed.mode === 'erase') ed.mode = 'add'; } edSyncPalette(); },
    setMode: function (m) { if (!ed) return; ed.mode = m; if (m !== 'add') ed.longDraft = null; edSyncPalette(); },
    canPlace: function (step, lane, type, len) { return ed ? edCheckPlace(step, lane, type, len || 0, -1) : 'no editor'; },
    place: function (step, lane, type, len) {
      if (!ed) return false;
      if (edCheckPlace(step, lane, type, len || 0, -1)) return false;
      edPushUndo(); edApplyPlace(step, lane, type, len || 0); edRender();
      return true;
    },
    eraseAt: function (step, lane) {
      if (!ed) return false;
      var hit = edHitNote(step, lane);
      if (!hit) return false;
      var gone = ed.notes[hit.idx];
      edPushUndo(); ed.notes.splice(hit.idx, 1);
      if (ed.sel && ed.sel.step === gone[0] && ed.sel.lane === gone[1]) ed.sel = null;
      edRender();
      return true;
    },
    moveNote: function (step, lane, toStep, toLane) {
      if (!ed) return false;
      var idx = edIndexAt(step, lane);
      if (idx < 0) return false;
      var n = ed.notes[idx];
      if (edCheckPlace(toStep, toLane, n[2], n[2] === 'long' ? n[3] : 0, idx)) return false;
      edPushUndo(); n[0] = toStep; n[1] = toLane; edSortNotes(); edRender();
      return true;
    },
    setLongLen: function (step, lane, len) {
      if (!ed) return false;
      var idx = edIndexAt(step, lane);
      if (idx < 0 || ed.notes[idx][2] !== 'long') return false;
      if (edCheckPlace(step, lane, 'long', len, idx)) return false;
      edPushUndo(); ed.notes[idx][3] = len; edRender();
      return true;
    },
    save: edSave, upload: edUpload, undo: edUndo, redo: edRedo,
    centerStep: function () { return ed ? edCenterStep() : null; },
    zoomIn: function () { if (!ed) return; var i = ED_ZOOMS.indexOf(ed.cellH); if (i < ED_ZOOMS.length - 1) edZoomTo(ED_ZOOMS[i + 1]); },
    zoomOut: function () { if (!ed) return; var i = ED_ZOOMS.indexOf(ed.cellH); if (i > 0) edZoomTo(ED_ZOOMS[i - 1]); },
    slideInfo: function () { return { slideW: ED_RULER_W, rulerW: ED_RULER_W, geomW: edGeom.W, laneW: ed ? edGeom.laneW : null, left0: edGeom.left0 }; },
    isScrollX: function (x) { return edIsScrollArea(x); },
    testPlay: edTestPlay, playStart: edPlayStart, playStop: function () { edStopPlayback(true); }, /* 停止ボタンと同じ（開始フレームへ戻る） */
    jumpToStart: function () { if (ed) edScrollToStart(); },
    playState: function () { return { playing: edPlay.playing, time: edPlay.time, follow: edPlay.follow, sfxCount: edPlay.sfxCount }; }
  },
  official: {
    map: function () { return officialMap; },
    entry: officialEntry,
    refresh: refreshOfficialCharts,
    resolve: function (songId, diff) { return resolvePlayChart(songById(songId), diff).notes.map(function (n) { return n.type === 'long' ? [n.step, n.lane, 'long', n.lenSteps] : [n.step, n.lane, n.type]; }); },
    resolveNotes: function (songId, diff) { return resolvePlayChart(songById(songId), diff).notes; },
    buildFromSteps: function (songId, diff, arr) { return buildFromSteps(songById(songId), diff, arr); },
    setSrc: function (songId, diff, src) { setChartSrc(songId, diff, src); renderSongList(); },
    srcFor: chartSrcFor,
    custom: function (songId, diff) { var e = customEntry(songId, diff); return e ? e.notes : null; }
  }
};
})();
