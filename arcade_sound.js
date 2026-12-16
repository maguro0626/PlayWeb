/* ============================================================
   arcade_sound.js — ゲーセン用サウンドモジュール
   BGM: 草沢聖愛の楽曲を店内BGMとしてシャッフル再生
        （audio/bgm/<id>.pNN.js の base64 分割AACを遅延ロード、
          店内スピーカー音質に変換済み・控えめ音量・曲間クロスフェード）
   環境音（ざわめき＋遠くの筐体電子音）と効果音は WebAudio シンセ生成。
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
  var pachiBus = null;    /* スロットコーナー（パチ屋ガヤガヤ）バス */
  var sfxBus = null;      /* 効果音バス */
  var noiseBuf = null;    /* 共有ノイズバッファ（2秒） */

  var muted = false;
  var bgmEnabled = true;
  var pachiLevel = 0;      /* 0..1 スロットコーナーへの近さ（位置判定側が設定） */
  var pachiDuck = 1;       /* 遊戯中ダッキング倍率（1=通常 / 0.20=通常の1/5） */
  try {
    muted = localStorage.getItem('pw_arcade_muted') === '1';
    bgmEnabled = localStorage.getItem('pw_arcade_bgm') !== '0';
  } catch (e) { /* localStorage 不可でも動作継続 */ }

  var MASTER_LEVEL = 0.8;
  /* 曲は -21LUFS 正規化済み。店内BGMとして会話の邪魔にならない控えめ音量 */
  var BGM_LEVEL = 0.16;
  var AMB_LEVEL = 0.32;    /* setAmbience(1) 時の上限 */
  /* パチ屋ホール音（ガヤガヤ）の上限。v233で本人指示により
     旧0.55の1/4=0.1375へ下げた（デフォルトで控えめに）。
     遊戯中はダッキング0.20で旧水準の1/20=0.0275になる。
     ユーザー音量設定はミュート/BGMオンオフのみで、ホール音の
     保存値は無いため移行は不要（既存設定は上書きしない） */
  var PACHI_LEVEL = 0.1375;
  var SFX_LEVEL = 0.65;
  var CROSSFADE = 2.0;     /* 曲間クロスフェード秒 */

  /* ---------------- ユーティリティ ---------------- */
  function midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function now() { return ctx ? ctx.currentTime : 0; }

  /* BGM部品の置き場所（このスクリプトのURLから逆算、無理なら相対パス） */
  var BGM_BASE = 'audio/bgm/';
  try {
    var cs = document.currentScript;
    if (cs && cs.src && /arcade_sound\.js/.test(cs.src)) {
      BGM_BASE = cs.src.replace(/arcade_sound\.js.*$/, '') + 'audio/bgm/';
    }
  } catch (e) { /* 相対パスのまま */ }

  /* ---------------- 初期化 ---------------- */
  function init() {
    if (ctx) { if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} } return; }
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

    /* BGMバス: 店内スピーカーの柔らかさを少し足すローパス経由 */
    bgmBus = ctx.createGain(); bgmBus.gain.value = BGM_LEVEL;
    var bgmLp = ctx.createBiquadFilter();
    bgmLp.type = 'lowpass'; bgmLp.frequency.value = 5200; bgmLp.Q.value = 0.3;
    bgmBus.connect(bgmLp); bgmLp.connect(master);

    ambBus = ctx.createGain(); ambBus.gain.value = 0; ambBus.connect(master);
    pachiBus = ctx.createGain(); pachiBus.gain.value = 0; pachiBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = SFX_LEVEL; sfxBus.connect(master);

    /* 共有ノイズバッファ */
    var len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    if (ctx.state === 'suspended') ctx.resume();

    /* タブ非表示で全体停止（BGMの曲送り判定は ctx 時計基準なので
       suspend 中は進まず、復帰後にそのまま続きから鳴る） */
    document.addEventListener('visibilitychange', function () {
      if (!ctx) return;
      if (document.hidden) { ctx.suspend(); }
      else { ctx.resume(); }
    });

    /* init 前に startBgm / setAmbience が呼ばれていたらここで開始 */
    if (bgmWanted && bgmEnabled) playNextTrack(CROSSFADE);
    if (ambLevel > 0) startAmbienceNodes();
    if (pachiLevel > 0) { startPachiNodes(); applyPachiLevel(0.1); }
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
     BGM: 草沢聖愛 店内BGM（シャッフル再生）
     部品ファイル audio/bgm/<id>.p00.js, p01.js, ... を順に読み、
     曲ごとに登録した部品数を読み終えてから結合する。
     次曲は再生中に先読み（プリフェッチ）しておく。
     ============================================================ */
  var TRACKS = [
    { id: 'torikago', parts: 3,      title: '犠牲' },
    { id: 'sora', parts: 3,          title: 'constipation' },
    { id: 'trick', parts: 2,         title: 'トリックオアートリート' },
    { id: 'kenka', parts: 3,         title: '喧嘩' },
    { id: 'suiuta', parts: 4,        title: 'すいちゃんのうた' },
    { id: 'nyaan', parts: 2,         title: 'にゃーん' },
    { id: 'lovezaru', parts: 2,      title: 'Love斬る' },
    { id: 'obari', parts: 2,         title: 'オバリ♡' },
    { id: 'yamanobori', parts: 2,    title: '山登りの詩' },
    { id: 'yumenohanashi', parts: 2, title: 'ゆめのはなし' },
    { id: 'oppaiko', parts: 3,       title: 'おっぱい子ちゃん' },
    { id: 'shinryaku', parts: 2,     title: '地球侵略' },
    { id: 'itokimitoboku', parts: 2, title: 'Iとキミと僕' }
  ];

  var bgmWanted = false;   /* startBgm 済み（init前・無効化中も記憶） */
  var queue = [];          /* シャッフル済み再生待ち */
  var lastPlayedId = null;
  var failedIds = {};      /* ロード失敗した曲（このセッションでは飛ばす） */
  var current = null;      /* {track, source, gain, endAt} 再生中 */
  var prefetched = null;   /* {track, buffer} 先読み済み次曲 */
  var prefetching = false;
  var prefetchToken = 0;
  var loading = false;     /* 曲ロード中（多重起動防止） */
  var loadToken = 0;       /* 世代番号（stop/next で無効化） */
  var pollTimer = null;
  var trackChangeCbs = [];

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  /* 限定曲「おっぱい子ちゃん」は god / unko ログイン時のみ店内再生する */
  function canPlayOppai() {
    try {
      var u = window.PWAccount && PWAccount.user();
      var n = u ? String(u.username || '').toLowerCase() : '';
      return n === 'god' || n === 'unko';
    } catch (e) { return false; }
  }

  /* 次に鳴らす曲を取り出す（失敗済みは飛ばす。全部失敗なら null） */
  function takeNextTrack() {
    var guard = 0;
    while (guard++ < TRACKS.length * 2 + 2) {
      if (!queue.length) {
        queue = shuffle(TRACKS.filter(function (t) { return t.id !== 'oppaiko' || canPlayOppai(); }));
        /* 一巡目の頭が直前の曲と被ったら後ろと入れ替え */
        if (queue.length > 1 && queue[0].id === lastPlayedId) {
          var tmp = queue[0]; queue[0] = queue[1]; queue[1] = tmp;
        }
      }
      var t = queue.shift();
      if (t.id === 'oppaiko' && !canPlayOppai()) continue; /* ログイン状態が変わった場合の保険 */
      if (!failedIds[t.id]) return t;
    }
    return null;
  }

  // 圏外では保存済みの分割音源だけを読み、未取得の曲は復帰後に再試行する。
  window.addEventListener('online', function () {
    failedIds = {};
    if (!current) playNextTrack(CROSSFADE);
    else prefetchNext();
  });

  async function loadScript(src) {
    if (!navigator.onLine && !(window.caches && await caches.match(src,{ignoreSearch:true}))) {
      throw new Error('BGM part unavailable offline');
    }
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { s.remove(); resolve(); };
      s.onerror = function () { s.remove(); reject(new Error('load fail: ' + src)); };
      document.head.appendChild(s);
    });
  }

  function base64ToArrayBuffer(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function decodeAudio(arrayBuffer) {
    return new Promise(function (resolve, reject) {
      var p = ctx.decodeAudioData(arrayBuffer, resolve, reject);
      if (p && p.catch) p.catch(reject);
    });
  }

  /* Complete sets only. A failed download must not become a truncated song. */
  function loadTrackBuffer(track) {
    var idx = 0;
    function step() {
      if (idx === track.parts) return;
      var name = track.id + '.p' + String(idx++).padStart(2, '0') + '.js';
      return loadScript(BGM_BASE + name).then(step);
    }
    return step().then(function () {
      var parts = (window.PW_BGM_PARTS || {})[track.id] || [];
      if (parts.filter(Boolean).length !== track.parts) throw new Error('incomplete track: ' + track.id);
      return decodeAudio(base64ToArrayBuffer(parts.join('')));
    }).finally(function () {
      if (window.PW_BGM_PARTS) delete window.PW_BGM_PARTS[track.id];
    });
  }

  function notifyTrackChange() {
    var info = current ? { id: current.track.id, title: current.track.title } : null;
    trackChangeCbs.slice().forEach(function (cb) {
      try { cb(info); } catch (e) { /* UI側の例外で止めない */ }
    });
  }

  function fadeOutCurrent(sec) {
    if (!current) return;
    var old = current;
    current = null;
    var t = now();
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setValueAtTime(old.gain.gain.value, t);
    old.gain.gain.linearRampToValueAtTime(0, t + sec);
    try { old.source.stop(t + sec + 0.1); } catch (e) {}
    setTimeout(function () { try { old.gain.disconnect(); } catch (e) {} }, (sec + 0.3) * 1000);
  }

  function startBuffer(track, buffer, fadeSec) {
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var g = ctx.createGain();
    var t = now();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + fadeSec);
    src.connect(g); g.connect(bgmBus);
    src.start(t);
    current = { track: track, source: src, gain: g, endAt: t + buffer.duration };
    lastPlayedId = track.id;
    notifyTrackChange();
    prefetchNext();
  }

  /* 次曲を先読みしておく（失敗したらその曲を飛ばして次を先読み） */
  function prefetchNext() {
    if (prefetched || prefetching || !bgmWanted) return;
    var track = takeNextTrack();
    if (!track) return;
    prefetching = true;
    var token = ++prefetchToken;
    var gen = loadToken;
    loadTrackBuffer(track).then(function (buffer) {
      if (token !== prefetchToken) return; /* 後続の先読みが管理中 */
      prefetching = false;
      if (gen !== loadToken) return; /* stop/next で無効化された */
      prefetched = { track: track, buffer: buffer };
    }, function () {
      if (token !== prefetchToken) return;
      prefetching = false;
      failedIds[track.id] = true;
      if (gen === loadToken) prefetchNext();
    });
  }

  /* 次の曲へ進む（クロスフェード付き）。失敗した曲は飛ばし続け、
     全曲失敗したら無音で諦める（環境音・SEは維持）。 */
  function playNextTrack(fadeSec) {
    if (!ctx || !bgmWanted || !bgmEnabled || loading) return;
    if (prefetched) {
      var p = prefetched;
      prefetched = null;
      fadeOutCurrent(fadeSec);
      startBuffer(p.track, p.buffer, fadeSec);
      return;
    }
    var track = takeNextTrack();
    if (!track) return; /* 全曲ロード失敗 */
    loading = true;
    var token = ++loadToken;
    loadTrackBuffer(track).then(function (buffer) {
      if (token !== loadToken) return; /* 打ち切り済み（loading は後続が管理） */
      loading = false;
      if (!bgmWanted || !bgmEnabled) return;
      fadeOutCurrent(fadeSec);
      startBuffer(track, buffer, fadeSec);
    }, function () {
      if (token !== loadToken) return;
      loading = false;
      failedIds[track.id] = true;
      if (bgmWanted && bgmEnabled) playNextTrack(fadeSec);
    });
  }

  /* 曲の終わり際（クロスフェード分手前）で次曲へ。
     ctx 時計基準なのでタブ非表示（suspend）中は進まない。 */
  function startPoll() {
    if (pollTimer) return;
    pollTimer = setInterval(function () {
      if (!ctx || !bgmWanted || !bgmEnabled || !current || loading) return;
      if (ctx.state !== 'running') return;
      if (now() >= current.endAt - CROSSFADE) playNextTrack(CROSSFADE);
    }, 400);
  }

  /* mood 引数は旧API互換のため受けるだけ（店内BGMは曲シャッフル） */
  function startBgm(mood) {
    bgmWanted = true;
    if (!ctx || !bgmEnabled) return;
    startPoll();
    if (current || loading) return; /* 既に鳴っている／読み込み中 */
    playNextTrack(CROSSFADE);
  }

  function stopBgm() {
    bgmWanted = false;
    loadToken++;          /* 読み込み中の曲を無効化 */
    prefetched = null;
    if (!ctx) return;
    fadeOutCurrent(0.8);
    notifyTrackChange();
  }

  /* ジュークボックス用: 次曲へクロスフェード */
  function nextTrack() {
    if (!ctx || !bgmEnabled) return;
    if (!bgmWanted) { startBgm(); return; }
    startPoll();
    if (loading) { loadToken++; loading = false; } /* 読み込み中なら打ち切って次へ */
    if (!current && !prefetched && !takeNextAvailable()) {
      failedIds = {}; /* 全曲失敗状態からの明示リトライ */
    }
    playNextTrack(CROSSFADE);
  }
  function takeNextAvailable() {
    return TRACKS.some(function (t) { return !failedIds[t.id]; });
  }

  function nowPlaying() {
    return current ? { id: current.track.id, title: current.track.title } : null;
  }

  /* 曲が変わったら cb({id,title}|null)。登録直後に現在曲も一度通知する。
     戻り値は解除関数。 */
  function onTrackChange(cb) {
    if (typeof cb !== 'function') return function () {};
    trackChangeCbs.push(cb);
    try { cb(nowPlaying()); } catch (e) {}
    return function () {
      var i = trackChangeCbs.indexOf(cb);
      if (i >= 0) trackChangeCbs.splice(i, 1);
    };
  }

  /* ============================================================
     環境音: フィルタノイズのざわめき（LFOでうねり）＋
     ランダムな筐体電子音（極小・パンランダム）
     ============================================================ */
  var ambLevel = 0;        /* 0..1 */
  var ambNodes = null;     /* {srcs:[], lfos:[], blipTimer} */
  /* スロットコーナー内では通常の環境音もガヤガヤに譲る */
  function ambGainTarget() { return ambLevel * AMB_LEVEL * (1 - 0.75 * pachiLevel); }

  function setAmbience(level) {
    ambLevel = Math.max(0, Math.min(1, Number(level) || 0));
    if (!ctx) return;
    if (ambLevel > 0) {
      if (!ambNodes) startAmbienceNodes();
      ambBus.gain.cancelScheduledValues(now());
      ambBus.gain.setTargetAtTime(ambGainTarget(), now(), 0.8);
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
    ambBus.gain.setTargetAtTime(ambGainTarget(), now(), 0.8);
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
     スロットコーナー: パチ屋の爆音ガヤガヤ
     位置判定（arcade.html）が setPachiLevel(0..1) で近さを渡す。
     敷地内=1、離れるほど下がり、店内BGMと通常環境音は譲る。
     全て WebAudio 合成（外部音源なし）。多層構成:
       1. メダル/玉のジャラジャラ: 高域ノイズの粒（グレイン）を
          高密度でランダム配置＋金属倍音。たまに払い出しの雪崩
       2. 客のざわめき: 人声フォルマント帯域のノイズうねり×2層
       3. 換気音: 低域ノイズ＋電源ハム
       4. 台の電子音・告知音の断片: ランダムなビープ/チャイム/
          2音アナウンス風/停止ボタンのカチカチをパンランダムで
     技法の参照: ループノイズ＋LFO変調の環境音合成とバス構成
       https://verified-skill.com/skills/jperezdelreal/firstframestudios/procedural-audio
       https://dev.to/hexshift/how-to-generate-procedural-audio-textures-in-the-browser-no-samples-needed-332l
     金属粒の考え方（鋼球×真鍮釘の短い衝突音を粒として重ねる）:
       https://csaf.itch.io/tilt-pinball-and-pachinko-sound-effects/devlog/1741957/tilt-is-live-184-pinball-and-pachinko-sound-effects
     ============================================================ */
  var pachiNodes = null;   /* {srcs:[], lfos:[], grainTimer, fragTimer} */
  var pachiStopToken = 0;
  var pachiGrains = 0;     /* 検証用: 生成した粒の累計 */

  function pachiPan() {
    if (!ctx.createStereoPanner) return pachiBus;
    var pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.7 - 0.85;
    pan.connect(pachiBus);
    return pan;
  }

  /* メダル1枚の衝突粒: 高Qバンドパスのノイズ＋たまに金属倍音 */
  function medalGrain(t, vol) {
    var dest = pachiPan();
    noiseHit(t, 0.015 + Math.random() * 0.035, vol, dest,
      'bandpass', 3800 + Math.random() * 4700, 6 + Math.random() * 7);
    if (Math.random() < 0.3) {
      tone('sine', 2600 + Math.random() * 4200, t,
        0.03 + Math.random() * 0.06, vol * 0.35, dest);
    }
    pachiGrains++;
  }

  function scheduleGrains() {
    if (!pachiNodes) return;
    pachiNodes.grainTimer = setTimeout(function () {
      if (!pachiNodes) return;
      /* タイマが遅延しても密度が落ちないよう経過時間で粒数を補う */
      var tMs = performance.now();
      var dtMs = Math.min(600, tMs - (pachiNodes.lastGrainAt || tMs));
      pachiNodes.lastGrainAt = tMs;
      if (ctx && ctx.state === 'running' && !muted && pachiLevel > 0.02) {
        /* 密度は近さに比例。敷地内では常時ジャラジャラ鳴り続ける */
        var expect = Math.min(48, pachiLevel * 7 * Math.max(1, dtMs / 45));
        var n = Math.floor(expect) + (Math.random() < expect % 1 ? 1 : 0);
        for (var i = 0; i < n; i++) {
          medalGrain(now() + Math.random() * 0.09, 0.02 + Math.random() * 0.05);
        }
        /* たまに払い出しの雪崩（ジャラジャラーッと崩れる） */
        if (Math.random() < 0.03 * pachiLevel) {
          var m = 8 + Math.floor(Math.random() * 9);
          for (var j = 0; j < m; j++) {
            medalGrain(now() + j * (0.012 + Math.random() * 0.02),
              0.035 + Math.random() * 0.05);
          }
        }
      }
      scheduleGrains();
    }, 45);
  }

  /* 台の電子音・告知音の断片（特定機種の音は模倣しない汎用シンセ） */
  function scheduleFragments() {
    if (!pachiNodes) return;
    var wait = 500 + Math.random() * 1900;
    pachiNodes.fragTimer = setTimeout(function () {
      if (!pachiNodes) return;
      if (ctx && ctx.state === 'running' && !muted && pachiLevel > 0.05) {
        var t = now();
        var dest = pachiPan();
        var kind = Math.random();
        if (kind < 0.35) {
          /* 電子ビープ列 */
          var base = 72 + Math.floor(Math.random() * 13);
          var n = 2 + Math.floor(Math.random() * 5);
          for (var i = 0; i < n; i++) {
            tone('square', midiHz(base + [0, 4, 7, 12, 16][Math.floor(Math.random() * 5)]),
              t + i * 0.085, 0.07, 0.02, dest);
          }
        } else if (kind < 0.6) {
          /* 告知チャイム風アルペジオ */
          var root = 76 + Math.floor(Math.random() * 9);
          [0, 4, 7, 12].forEach(function (iv, i) {
            tone('triangle', midiHz(root + iv), t + i * 0.11, 0.32, 0.035, dest);
            tone('sine', midiHz(root + iv + 12), t + i * 0.11, 0.2, 0.012, dest);
          });
        } else if (kind < 0.8) {
          /* 館内アナウンスの2音チャイム風 */
          tone('sine', 659, t, 0.34, 0.03, dest);
          tone('sine', 523, t + 0.36, 0.5, 0.03, dest);
        } else {
          /* 停止ボタンのカチカチ＋リール回転のうなり */
          for (var k = 0; k < 3; k++) {
            noiseHit(t + k * (0.16 + Math.random() * 0.2), 0.03, 0.06,
              dest, 'bandpass', 2400, 2.2);
          }
          tone('sawtooth', 180 + Math.random() * 60, t, 0.5, 0.008, dest, 320);
        }
      }
      scheduleFragments();
    }, wait);
  }

  function startPachiNodes() {
    if (!ctx || pachiNodes) return;
    var nodes = { srcs: [], lfos: [], grainTimer: null, fragTimer: null };

    function noiseLayer(rate, type, freq, q, gain, lfoFreq, lfoDepth, lfoTarget) {
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf; src.loop = true; src.playbackRate.value = rate;
      var f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      var g = ctx.createGain(); g.gain.value = gain;
      src.connect(f); f.connect(g); g.connect(pachiBus);
      src.start(0, Math.random() * 1.5);
      nodes.srcs.push(src);
      if (lfoFreq) {
        var lfo = ctx.createOscillator(); lfo.frequency.value = lfoFreq;
        var lg = ctx.createGain(); lg.gain.value = lfoDepth;
        lfo.connect(lg);
        lg.connect(lfoTarget === 'freq' ? f.frequency : g.gain);
        lfo.start();
        nodes.lfos.push(lfo);
      }
      return g;
    }

    /* 層1: ジャラジャラの土台（高域ノイズを速いAMで震わせる） */
    var clatter = noiseLayer(1.3, 'highpass', 3400, 0.5, 0.05, 7.3, 0.028, 'gain');
    var am2 = ctx.createOscillator(); am2.frequency.value = 11.7;
    var am2g = ctx.createGain(); am2g.gain.value = 0.02;
    am2.connect(am2g); am2g.connect(clatter.gain); am2.start();
    nodes.lfos.push(am2);
    /* 層2: 客のざわめき（人声フォルマント帯域×2、うねり違い） */
    noiseLayer(0.8, 'bandpass', 620, 0.55, 0.11, 0.11, 190, 'freq');
    noiseLayer(0.65, 'bandpass', 1150, 0.7, 0.07, 0.17, 320, 'freq');
    /* 層3: 換気音（低域ノイズ）＋電源ハム */
    noiseLayer(0.5, 'lowpass', 260, 0.4, 0.16, 0.05, 0.04, 'gain');
    var hum = ctx.createOscillator(); hum.type = 'sine'; hum.frequency.value = 100;
    var humG = ctx.createGain(); humG.gain.value = 0.012;
    hum.connect(humG); humG.connect(pachiBus); hum.start();
    nodes.lfos.push(hum);

    pachiNodes = nodes;
    scheduleGrains();
    scheduleFragments();
  }

  function stopPachiNodes() {
    if (!pachiNodes) return;
    var nodes = pachiNodes;
    pachiNodes = null;
    if (nodes.grainTimer) clearTimeout(nodes.grainTimer);
    if (nodes.fragTimer) clearTimeout(nodes.fragTimer);
    nodes.srcs.forEach(function (s) { try { s.stop(); } catch (e) {} });
    nodes.lfos.forEach(function (s) { try { s.stop(); } catch (e) {} });
  }

  /* 近さ 0..1 を各バスへ反映（ガヤガヤ主役、BGM/環境音は譲る） */
  function applyPachiLevel(tau) {
    if (!ctx) return;
    var t = now();
    pachiBus.gain.cancelScheduledValues(t);
    pachiBus.gain.setTargetAtTime(Math.pow(pachiLevel, 1.4) * PACHI_LEVEL * pachiDuck, t, tau);
    bgmBus.gain.cancelScheduledValues(t);
    bgmBus.gain.setTargetAtTime(BGM_LEVEL * (1 - 0.88 * Math.pow(pachiLevel, 1.2)), t, tau);
    if (ambNodes) {
      ambBus.gain.cancelScheduledValues(t);
      ambBus.gain.setTargetAtTime(ambGainTarget(), t, tau);
    }
  }

  function setPachiLevel(level) {
    pachiLevel = Math.max(0, Math.min(1, Number(level) || 0));
    if (!ctx) return;
    if (pachiLevel > 0.01) {
      pachiStopToken++;
      if (!pachiNodes) startPachiNodes();
      applyPachiLevel(0.35);
    } else {
      applyPachiLevel(0.5);
      /* 離れたら少し待ってノードを止める（境界の出入りで再生成しない） */
      var token = ++pachiStopToken;
      setTimeout(function () {
        if (token === pachiStopToken && pachiLevel <= 0.01) stopPachiNodes();
      }, 2500);
    }
  }

  /* 遊戯画面（slot.html / majosaba_slot.html iframe）表示中は
     ホール音を通常の1/5（旧水準比1/20）にダッキングし、離席で
     戻す。肝心のスロット自体の効果音/BGM（主役、別AudioContext）
     は触らない。位置判定の setPachiLevel が後から来ても倍率が
     効き続けるよう applyPachiLevel 側で掛ける。 */
  function setPachiDuck(on) {
    pachiDuck = on ? 0.2 : 1;
    if (ctx) applyPachiLevel(0.35);
  }

  function pachiState() {
    return {
      level: pachiLevel,
      duck: pachiDuck,
      active: !!pachiNodes,
      gain: pachiBus ? pachiBus.gain.value : 0,
      bgmGain: bgmBus ? bgmBus.gain.value : 0,
      ambGain: ambBus ? ambBus.gain.value : 0,
      grains: pachiGrains,
      muted: muted
    };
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
      /* 再生だけ止める（bgmWanted は残し、再度ONで再開） */
      loadToken++;
      prefetched = null;
      if (ctx) { fadeOutCurrent(0.8); notifyTrackChange(); }
    } else if (bgmWanted && ctx) {
      startPoll();
      if (!current && !loading) playNextTrack(CROSSFADE);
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
    nextTrack: nextTrack,
    nowPlaying: nowPlaying,
    onTrackChange: onTrackChange,
    sfx: sfx,
    setAmbience: setAmbience,
    startAmbience: startAmbience,
    stopAmbience: stopAmbience,
    setPachiLevel: setPachiLevel,
    setPachiDuck: setPachiDuck,
    pachiState: pachiState,
    ctxState: function () { return ctx ? ctx.state : 'none'; },
    bgmState: function () {
      return { wanted: bgmWanted, enabled: bgmEnabled, muted: muted,
               playing: !!current, loading: loading,
               track: current ? current.track.title : null };
    }
  };
})();
