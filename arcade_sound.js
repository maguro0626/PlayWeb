/* ============================================================
   arcade_sound.js — ゲーセン用サウンドモジュール
   音源ファイル不使用、WebAudio シンセ生成のみ。
   BGM 3ムード（pop / jazz / calm、クロスフェード切替）＋
   環境音（ざわめき＋遠くの筐体電子音）＋効果音。
   公開 API: window.PWArcadeSound
   ============================================================ */
(function () {
  'use strict';
  if (window.PWArcadeSound) return;

  /* ---------------- 状態 ---------------- */
  var ctx = null;
  var master = null;      /* 全体の出口（コンプレッサ手前） */
  var bgmBus = null;      /* BGM バス */
  var ambBus = null;      /* 環境音バス */
  var sfxBus = null;      /* 効果音バス */
  var noiseBuf = null;    /* 共有ノイズバッファ（2秒） */

  var muted = false;
  var bgmEnabled = true;
  try {
    muted = localStorage.getItem('pw_arcade_muted') === '1';
    bgmEnabled = localStorage.getItem('pw_arcade_bgm') !== '0';
  } catch (e) { /* localStorage 不可でも動作継続 */ }

  var MASTER_LEVEL = 0.8;
  var BGM_LEVEL = 0.32;    /* マスター比で控えめ（目安 -18dB 前後） */
  var AMB_LEVEL = 0.5;     /* setAmbience(1) 時の上限 */
  var SFX_LEVEL = 0.9;

  /* ---------------- ユーティリティ ---------------- */
  function midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function now() { return ctx ? ctx.currentTime : 0; }
  /* 決定的な擬似乱数（メロディ生成を毎ループ同じにする） */
  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /* ---------------- 初期化 ---------------- */
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();

    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 24;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.18;
    comp.connect(ctx.destination);

    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_LEVEL;
    master.connect(comp);

    bgmBus = ctx.createGain(); bgmBus.gain.value = BGM_LEVEL; bgmBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 0; ambBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = SFX_LEVEL; sfxBus.connect(master);

    /* 共有ノイズバッファ */
    var len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    if (ctx.state === 'suspended') ctx.resume();

    document.addEventListener('visibilitychange', function () {
      if (!ctx) return;
      if (document.hidden) { ctx.suspend(); }
      else { ctx.resume(); }
    });

    startScheduler();
    /* init 前に startBgm / setAmbience が呼ばれていたらここで開始 */
    if (pendingMood && bgmEnabled) startBgm(pendingMood);
    if (ambLevel > 0) startAmbienceNodes();
  }

  /* ---------------- 基本シンセ部品 ---------------- */
  /* 単音: type 波形、freq Hz、t 開始時刻、dur 秒、vol、dest、任意で glideTo */
  function tone(type, freq, t, dur, vol, dest, glideTo) {
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, glideTo), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  /* ノイズバースト: フィルタ付き */
  function noiseHit(t, dur, vol, dest, filterType, freq, q) {
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    var f = ctx.createBiquadFilter();
    f.type = filterType || 'bandpass';
    f.frequency.value = freq || 1800;
    f.Q.value = q || 0.9;
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  /* ============================================================
     BGM
     2デッキ方式でクロスフェード。スケジューラは lookahead
     （25ms 間隔で 0.12 秒先まで予約）。
     ============================================================ */
  var MOODS = {
    /* pop: C - Am - F - G 系（Aメロ）→ F - G - Em - Am（Bメロ）。明るいチップチューン */
    pop: {
      bpm: 132, swing: 0,
      bars: [
        { root: 48, tones: [60, 64, 67, 71] },  /* Cmaj7 */
        { root: 45, tones: [57, 60, 64, 67] },  /* Am7   */
        { root: 41, tones: [53, 57, 60, 64] },  /* Fmaj7 */
        { root: 43, tones: [55, 59, 62, 65] },  /* G7    */
        { root: 41, tones: [53, 57, 60, 64] },  /* Fmaj7 */
        { root: 43, tones: [55, 59, 62, 65] },  /* G7    */
        { root: 40, tones: [52, 55, 59, 62] },  /* Em7   */
        { root: 45, tones: [57, 60, 64, 67] }   /* Am7   */
      ],
      leadWave: 'square', leadVol: 0.11, leadDensity: 0.62,
      bassWave: 'triangle', bassVol: 0.30,
      bassSteps: [0, 4, 8, 12], bassAlt: [0, 7, 12, 7],
      kickSteps: [0, 8], snareSteps: [4, 12], hatSteps: [2, 6, 10, 14], hatVol: 0.05,
      padVol: 0.028, compSteps: null, seed: 12345
    },
    /* jazz: Dm7 - G7 - Cmaj7 - A7（2-5-1）スウィング。スロットコーナー向け */
    jazz: {
      bpm: 112, swing: 0.32,
      bars: [
        { root: 38, tones: [50, 53, 57, 60] },  /* Dm7   */
        { root: 43, tones: [53, 55, 59, 62] },  /* G7    */
        { root: 48, tones: [52, 55, 59, 62] },  /* Cmaj7 */
        { root: 45, tones: [52, 55, 57, 61] },  /* A7    */
        { root: 38, tones: [50, 53, 57, 60] },  /* Dm7   */
        { root: 43, tones: [53, 55, 59, 62] },  /* G7    */
        { root: 48, tones: [52, 55, 59, 64] },  /* Cmaj9 */
        { root: 43, tones: [53, 59, 62, 65] }   /* G7sus */
      ],
      leadWave: 'triangle', leadVol: 0.15, leadDensity: 0.5,
      bassWave: 'sine', bassVol: 0.42,
      bassSteps: [0, 4, 8, 12], bassAlt: [0, 4, 7, 11], /* ウォーキング風 */
      kickSteps: [0], snareSteps: [], hatSteps: [0, 4, 8, 12], hatVol: 0.035,
      padVol: 0.0, compSteps: [4, 10], seed: 777
    },
    /* calm: 4度堆積（C-F-Bb-Eb 系）の浮遊感。まったりコーナー向け */
    calm: {
      bpm: 72, swing: 0,
      bars: [
        { root: 36, tones: [48, 53, 58, 63] },  /* C-F-Bb-Eb */
        { root: 41, tones: [53, 58, 63, 68] },  /* F-Bb-Eb-Ab */
        { root: 39, tones: [51, 56, 61, 66] },  /* Eb-Ab-Db-Gb */
        { root: 43, tones: [55, 60, 65, 70] },  /* G-C-F-Bb */
        { root: 36, tones: [48, 53, 58, 63] },
        { root: 34, tones: [46, 51, 56, 61] },  /* Bb-Eb-Ab-Db */
        { root: 41, tones: [53, 58, 63, 68] },
        { root: 38, tones: [50, 55, 60, 65] }   /* D-G-C-F */
      ],
      leadWave: 'sine', leadVol: 0.13, leadDensity: 0.3,
      bassWave: 'sine', bassVol: 0.34,
      bassSteps: [0, 8], bassAlt: [0, 7],
      kickSteps: [], snareSteps: [], hatSteps: [], hatVol: 0,
      padVol: 0.05, compSteps: null, seed: 4242
    }
  };

  var decks = [];          /* 再生中デッキ（クロスフェード中は2つ） */
  var currentMood = null;  /* 現在（または遷移先）の mood */
  var pendingMood = null;  /* init 前に要求された mood */
  var schedulerTimer = null;

  function makeDeck(mood) {
    var g = ctx.createGain();
    g.gain.value = 0;
    g.connect(bgmBus);
    return {
      mood: mood, def: MOODS[mood], gain: g,
      step: 0,               /* 通算16分ステップ */
      nextTime: now() + 0.06,
      dying: false
    };
  }

  function startBgm(mood) {
    if (!MOODS[mood]) mood = 'pop';
    if (mood === currentMood && decks.length) return;
    currentMood = mood;
    pendingMood = mood;
    if (!ctx || !bgmEnabled) return;
    var t = now();
    /* 旧デッキをフェードアウトして止める */
    decks.forEach(function (d) {
      d.dying = true;
      d.gain.gain.cancelScheduledValues(t);
      d.gain.gain.setValueAtTime(d.gain.gain.value, t);
      d.gain.gain.linearRampToValueAtTime(0, t + 1.5);
    });
    var deck = makeDeck(mood);
    deck.gain.gain.linearRampToValueAtTime(1, t + 1.5);
    decks.push(deck);
  }

  function stopBgm() {
    currentMood = null;
    pendingMood = null;
    if (!ctx) return;
    var t = now();
    decks.forEach(function (d) {
      d.dying = true;
      d.gain.gain.cancelScheduledValues(t);
      d.gain.gain.setValueAtTime(d.gain.gain.value, t);
      d.gain.gain.linearRampToValueAtTime(0, t + 0.8);
    });
  }

  function startScheduler() {
    if (schedulerTimer) return;
    schedulerTimer = setInterval(function () {
      if (!ctx || ctx.state !== 'running') return;
      var horizon = now() + 0.12;
      decks = decks.filter(function (d) {
        if (d.dying && d.nextTime < now() - 0.2) {
          try { d.gain.disconnect(); } catch (e) {}
          return false;
        }
        return true;
      });
      decks.forEach(function (deck) {
        var spb = 60 / deck.def.bpm / 4; /* 16分音符の秒数 */
        var guard = 0;
        while (deck.nextTime < horizon && guard++ < 64) {
          scheduleStep(deck, deck.step, deck.nextTime, spb);
          deck.step++;
          deck.nextTime += spb;
        }
        if (deck.nextTime < now() - 0.5) deck.nextTime = now() + 0.05; /* 復帰時の暴走防止 */
      });
    }, 25);
  }

  function scheduleStep(deck, step, t, spb) {
    var def = deck.def;
    var bar = Math.floor(step / 16) % 8;
    var s16 = step % 16;
    var chord = def.bars[bar];
    /* スウィング: 奇数16分を遅らせる */
    if (def.swing && s16 % 2 === 1) t += spb * def.swing;
    var dest = deck.gain;

    /* パッド: 小節頭でコードトーンを長く */
    if (s16 === 0 && def.padVol > 0) {
      chord.tones.forEach(function (m) {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.value = midiHz(m);
        var dur = spb * 16;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(def.padVol, t + dur * 0.3);
        g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(dest);
        o.start(t); o.stop(t + dur + 0.05);
      });
    }

    /* コンピング（jazz のコード刻み） */
    if (def.compSteps && def.compSteps.indexOf(s16) >= 0) {
      chord.tones.slice(0, 3).forEach(function (m) {
        tone('triangle', midiHz(m + 12), t, spb * 1.8, 0.045, dest);
      });
    }

    /* ベース */
    var bi = def.bassSteps.indexOf(s16);
    if (bi >= 0) {
      var semis = def.bassAlt[bi % def.bassAlt.length];
      tone(def.bassWave, midiHz(chord.root + semis), t, spb * 3.4, def.bassVol, dest);
    }

    /* ドラム */
    if (def.kickSteps.indexOf(s16) >= 0) {
      var ko = ctx.createOscillator();
      var kg = ctx.createGain();
      ko.type = 'sine';
      ko.frequency.setValueAtTime(130, t);
      ko.frequency.exponentialRampToValueAtTime(45, t + 0.11);
      kg.gain.setValueAtTime(0.5, t);
      kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      ko.connect(kg); kg.connect(dest);
      ko.start(t); ko.stop(t + 0.16);
    }
    if (def.snareSteps.indexOf(s16) >= 0) {
      noiseHit(t, 0.09, 0.13, dest, 'bandpass', 1900, 0.8);
    }
    if (def.hatSteps.indexOf(s16) >= 0) {
      noiseHit(t, 0.035, def.hatVol, dest, 'highpass', 7500, 0.7);
    }

    /* リード: コードトーン＋オクターブから決定的に選ぶ。
       8小節で同じフレーズに戻るので「曲」として聞こえる。 */
    var r = rng(def.seed + bar * 131 + s16 * 17)();
    var onBeat = (s16 % 2 === 0);
    var density = onBeat ? def.leadDensity : def.leadDensity * 0.45;
    if (r < density) {
      var r2 = rng(def.seed * 3 + bar * 57 + s16 * 29)();
      var toneIdx = Math.floor(r2 * chord.tones.length) % chord.tones.length;
      var oct = r2 > 0.82 ? 12 : 0;
      var m = chord.tones[toneIdx] + 12 + oct;
      var len = (s16 % 4 === 0) ? spb * 3.2 : spb * 1.7;
      tone(def.leadWave, midiHz(m), t, len, def.leadVol, dest);
      /* pop は薄くハモる（完全5度上を小さく） */
      if (deck.mood === 'pop' && s16 % 8 === 0) {
        tone('square', midiHz(m + 7), t, len, def.leadVol * 0.35, dest);
      }
    }
  }

  /* ============================================================
     環境音: フィルタノイズのざわめき（LFOでうねり）＋
     ランダムな筐体電子音（極小・パンランダム）
     ============================================================ */
  var ambLevel = 0;        /* 0..1 */
  var ambNodes = null;     /* {srcs:[], lfos:[], blipTimer} */

  function setAmbience(level) {
    ambLevel = Math.max(0, Math.min(1, Number(level) || 0));
    if (!ctx) return;
    if (ambLevel > 0) {
      if (!ambNodes) startAmbienceNodes();
      ambBus.gain.cancelScheduledValues(now());
      ambBus.gain.setTargetAtTime(ambLevel * AMB_LEVEL, now(), 0.8);
    } else {
      stopAmbience();
    }
  }

  function startAmbienceNodes() {
    if (!ctx || ambNodes) return;
    var nodes = { srcs: [], lfos: [], blipTimer: null };

    /* 層1: 低いざわめき（ローパス＋ゆっくりした音量LFO） */
    var src1 = ctx.createBufferSource();
    src1.buffer = noiseBuf; src1.loop = true;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.4;
    var g1 = ctx.createGain(); g1.gain.value = 0.16;
    var lfo1 = ctx.createOscillator(); lfo1.frequency.value = 0.07;
    var lfoG1 = ctx.createGain(); lfoG1.gain.value = 0.05;
    lfo1.connect(lfoG1); lfoG1.connect(g1.gain);
    src1.connect(lp); lp.connect(g1); g1.connect(ambBus);
    src1.start(); lfo1.start();
    nodes.srcs.push(src1); nodes.lfos.push(lfo1);

    /* 層2: 人声帯域のうねり（バンドパス＋フィルタ周波数LFO） */
    var src2 = ctx.createBufferSource();
    src2.buffer = noiseBuf; src2.loop = true; src2.playbackRate.value = 0.7;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
    var g2 = ctx.createGain(); g2.gain.value = 0.045;
    var lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.13;
    var lfoG2 = ctx.createGain(); lfoG2.gain.value = 260;
    lfo2.connect(lfoG2); lfoG2.connect(bp.frequency);
    src2.connect(bp); bp.connect(g2); g2.connect(ambBus);
    src2.start(0, 1.0); lfo2.start();
    nodes.srcs.push(src2); nodes.lfos.push(lfo2);

    ambNodes = nodes;
    ambBus.gain.cancelScheduledValues(now());
    ambBus.gain.setTargetAtTime(ambLevel * AMB_LEVEL, now(), 0.8);
    scheduleBlip();
  }

  function scheduleBlip() {
    if (!ambNodes) return;
    var wait = 900 + Math.random() * 3200;
    ambNodes.blipTimer = setTimeout(function () {
      if (!ambNodes) return;
      if (ctx && ctx.state === 'running' && ambLevel > 0) {
        /* 遠くの筐体: 短い電子音を1〜3音、パンランダム・極小音量 */
        var scale = [72, 76, 79, 81, 84, 88];
        var base = scale[Math.floor(Math.random() * scale.length)];
        var n = 1 + Math.floor(Math.random() * 3);
        var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        var dest = ambBus;
        if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(ambBus); dest = pan; }
        for (var i = 0; i < n; i++) {
          var m = base + [0, 4, 7, 12][Math.floor(Math.random() * 4)];
          tone('square', midiHz(m), now() + i * 0.09, 0.07, 0.012, dest);
        }
      }
      scheduleBlip();
    }, wait);
  }

  function startAmbience() { setAmbience(ambLevel > 0 ? ambLevel : 0.6); }

  function stopAmbience() {
    ambLevel = 0;
    if (!ctx || !ambNodes) return;
    var nodes = ambNodes;
    ambNodes = null;
    if (nodes.blipTimer) clearTimeout(nodes.blipTimer);
    ambBus.gain.cancelScheduledValues(now());
    ambBus.gain.setTargetAtTime(0, now(), 0.4);
    setTimeout(function () {
      nodes.srcs.forEach(function (s) { try { s.stop(); } catch (e) {} });
      nodes.lfos.forEach(function (s) { try { s.stop(); } catch (e) {} });
    }, 1600);
  }

  /* ============================================================
     効果音
     ============================================================ */
  var sfxActive = 0;
  var SFX_MAX = 12;
  var lastStepAt = 0;
  var stepAlt = false;

  function sfx(name) {
    if (!ctx || muted) return;
    if (ctx.state === 'suspended') ctx.resume();
    if (name === 'step') {
      var tNow = performance.now();
      if (tNow - lastStepAt < 110) return; /* 足音は間引く */
      lastStepAt = tNow;
    }
    if (sfxActive >= SFX_MAX) return;
    sfxActive++;
    setTimeout(function () { sfxActive--; }, 600);

    var t = now();
    var d = sfxBus;
    switch (name) {
      case 'tap': /* UIタップ: 短いクリック＋小さなサイン */
        noiseHit(t, 0.03, 0.08, d, 'highpass', 3000, 0.7);
        tone('sine', 880, t, 0.05, 0.06, d, 660);
        break;
      case 'open': /* パネル開く: 上昇スイープ */
        tone('sine', 520, t, 0.16, 0.09, d, 980);
        tone('triangle', 1040, t + 0.05, 0.12, 0.04, d, 1560);
        break;
      case 'close': /* パネル閉じる: 下降スイープ */
        tone('sine', 880, t, 0.14, 0.08, d, 460);
        break;
      case 'sit': /* 着席コイン: 金属的な2音 */
        coinTone(t, d);
        tone('triangle', 660, t + 0.09, 0.18, 0.07, d);
        break;
      case 'coin': /* コイン投入 */
        coinTone(t, d);
        break;
      case 'stamp': /* スタンプ送信ポップ */
        tone('sine', 300, t, 0.12, 0.16, d, 900);
        noiseHit(t, 0.04, 0.05, d, 'bandpass', 1200, 1.2);
        break;
      case 'pop': /* 吹き出し */
        tone('sine', 500, t, 0.09, 0.1, d, 950);
        break;
      case 'notify': /* 対戦申込通知: 2音チャイム */
        tone('sine', 1046, t, 0.22, 0.11, d);
        tone('sine', 1568, t + 0.13, 0.3, 0.11, d);
        break;
      case 'match': /* 対戦決定: 上昇アルペジオ＋締め */
        [60, 64, 67, 72].forEach(function (m, i) {
          tone('square', midiHz(m), t + i * 0.07, 0.22, 0.09, d);
        });
        tone('triangle', midiHz(79), t + 0.3, 0.4, 0.1, d);
        tone('triangle', midiHz(72), t + 0.3, 0.4, 0.07, d);
        break;
      case 'warp': /* ワープ: 上下スイープ */
        tone('sawtooth', 240, t, 0.32, 0.05, d, 1400);
        tone('sine', 1400, t + 0.28, 0.22, 0.07, d, 420);
        noiseHit(t, 0.3, 0.03, d, 'bandpass', 1600, 2.5);
        break;
      case 'error': /* 拒否: 低い2音 */
        tone('square', 196, t, 0.14, 0.07, d);
        tone('square', 165, t + 0.13, 0.2, 0.07, d);
        break;
      case 'step': /* 足音: ごく小さいノイズ、左右で音程を変える */
        stepAlt = !stepAlt;
        noiseHit(t, 0.045, 0.022, d, 'lowpass', stepAlt ? 700 : 560, 0.6);
        break;
      default:
        break;
    }
  }

  function coinTone(t, d) {
    /* 金属コイン: 高域の非整数倍音を短く */
    tone('square', 2093, t, 0.09, 0.07, d);
    tone('square', 2637, t + 0.055, 0.22, 0.07, d);
    tone('sine', 4186, t + 0.055, 0.16, 0.03, d);
    noiseHit(t, 0.03, 0.04, d, 'highpass', 6000, 0.7);
  }

  /* ---------------- 設定 ---------------- */
  function setMuted(m) {
    muted = !!m;
    try { localStorage.setItem('pw_arcade_muted', muted ? '1' : '0'); } catch (e) {}
    if (master) {
      master.gain.cancelScheduledValues(now());
      master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, now(), 0.05);
    }
  }
  function isMuted() { return muted; }

  function setBgmEnabled(on) {
    bgmEnabled = !!on;
    try { localStorage.setItem('pw_arcade_bgm', bgmEnabled ? '1' : '0'); } catch (e) {}
    if (!bgmEnabled) {
      var keep = currentMood;
      stopBgm();
      currentMood = null;
      pendingMood = keep; /* 再度ONにした時に戻す */
    } else if (pendingMood) {
      var m = pendingMood;
      currentMood = null;
      startBgm(m);
    }
  }
  function isBgmEnabled() { return bgmEnabled; }

  window.PWArcadeSound = {
    init: init,
    setMuted: setMuted,
    isMuted: isMuted,
    setBgmEnabled: setBgmEnabled,
    isBgmEnabled: isBgmEnabled,
    startBgm: startBgm,
    stopBgm: stopBgm,
    sfx: sfx,
    setAmbience: setAmbience,
    startAmbience: startAmbience,
    stopAmbience: stopAmbience
  };
})();
