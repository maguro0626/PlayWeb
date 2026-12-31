/* まじょねこサバイバーズ 本体 (1/2) — survivors.html から切り出し(push上限対策)。
   survivors_main2.js と連続して読み込むこと。順序を入れ替えると壊れる。 */
'use strict';
/* ═══════════════ まじょねこサバイバーズ ═══════════════ */
const cv = document.getElementById('game');
let ctx = cv.getContext('2d'); /* Pixi移行: テクスチャ焼き時に ctx を一時差し替えるため let（描画先の切替のみで意味は不変） */
let viewW = 0, viewH = 0, DPR = 1, bgGrad = null, vigGrad = null;
var NET_DPR_CAP = 2; /* 第14弾: 協力中は描画負荷軽減のため 1.5 に下げる（resize() 初回実行時点で参照できるよう var で宣言） */
var Q_DPR_CAP = 2; /* 軽量化: 自動品質が下げる描画解像度の上限（Q_DPR_STEPS と連動） */
function resize(){
  DPR = Math.min(window.devicePixelRatio || 1, NET_DPR_CAP, Q_DPR_CAP);
  viewW = window.innerWidth; viewH = window.innerHeight;
  cv.width = Math.floor(viewW * DPR); cv.height = Math.floor(viewH * DPR);
  cv.style.width = viewW + 'px'; cv.style.height = viewH + 'px';
  bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
  bgGrad.addColorStop(0, '#0a1030'); bgGrad.addColorStop(.55, '#0d1a3a'); bgGrad.addColorStop(1, '#10261f');
  vigGrad = ctx.createRadialGradient(viewW/2, viewH/2, Math.min(viewW, viewH)*.42, viewW/2, viewH/2, Math.max(viewW, viewH)*.78);
  vigGrad.addColorStop(0, 'rgba(0,0,0,0)'); vigGrad.addColorStop(1, 'rgba(2,3,14,.55)');
  if (typeof svPixi !== 'undefined' && svPixi) svPixi.onResize();
  if (window.__sv3d) window.__sv3d.onResize();
}
/* ── 軽量化: 自動品質。プレイ中の FPS を測り、落ちたら演出量と描画解像度を
   段階的に下げ、余裕が続けば段階的に戻す（妻の端末など弱い環境の救済）。
   QLEVEL 0=通常 / 1=中 / 2=軽量 ── */
let QLEVEL = 0;
const Q_DPR_STEPS = [2, 1.5, 1.15];
const Q_PART_STEPS = [1, .6, .35];
let qFrames = 0, qWindowT = 0, qUpStreak = 0;
function applyQuality(lv){
  lv = Math.max(0, Math.min(2, lv));
  if (lv === QLEVEL) return;
  QLEVEL = lv;
  Q_DPR_CAP = Q_DPR_STEPS[lv];
  resize();
}
function qSample(now, rawDt){
  if (rawDt > .25) { qFrames = 0; qWindowT = now; return; } /* タブ復帰直後などの異常な間隔は捨てる */
  if (!qWindowT) qWindowT = now;
  qFrames++;
  const el = now - qWindowT;
  if (el < 2500) return;
  const fps = qFrames * 1000 / el;
  qFrames = 0; qWindowT = now;
  if (fps < 45) { qUpStreak = 0; applyQuality(QLEVEL + 1); }
  else if (fps > 57) { if (++qUpStreak >= 2) { applyQuality(QLEVEL - 1); qUpStreak = 0; } }
  else qUpStreak = 0;
}
window.addEventListener('resize', resize); resize();

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
function hash2(x, y){ let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function fmtTime(s){ s = Math.floor(s); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
function fmtDur(sec){ sec = Math.max(0, Math.floor(sec || 0)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h > 0 ? h + '時間' + m + '分' : m + '分' + (sec % 60) + '秒'; }

/* ── サウンド (WebAudio) ── */
let AC = null, masterGain = null;
let muted = localStorage.getItem('majoneko_mute') === '1';
/* ── 第18弾: 音声復旧を ensureAudio() に集約 ──
   第14弾の対策（'interrupted' の resume／'closed' の作り直し／1秒ウォッチドッグ／タップ時 initAudio）を
   入れても実機で「消えたまま戻らない」報告が続いたため、残っていた経路を潰す：
   (1)【running表示でも無音】iOS では割り込みの後、state が 'running' に戻っても実際は無音のままの
       ことがある。従来は statechange を監視しておらず、ウォッチドッグ（state!=='running' の時だけ
       作動）が満足して二度と回復しなかった。→ 'interrupted'（と running からの 'suspended'）を
       検知して「疑わしい」印を付け、次のジェスチャ/画面復帰で作り直す。
   (2)【AC=null の固定化】生成に失敗して AC が null のままだと、ウォッチドッグ（AC 前提）も
       beep（早期 return）も何もせず、復旧トリガーが消える。→ ウォッチドッグと beep の両方から
       ensureAudio を駆動する。
   (3)【グラフの世代不整合】生成の途中失敗で AC と masterGain が別世代を指す余地があった。
       → グラフ（ctx＋マスターゲイン）は一括で作り、両方そろった時だけ差し替える。
   (4)【復帰イベント不足】pageshow（bfcache 復帰）／focus／touchend／click でも復旧する。
       リスナーは全て capture＋常時登録（once や条件分岐で消えない）。 */
let audioSuspect = false;    // 割り込みを経験した印。作り直すまで「running でも無音かも」として扱う
let audioWasRunning = false; // 現行コンテキストが一度でも running になったか（生成直後の suspended と区別する）
let lastBeepEnsure = 0;      // beep 経由の復旧試行のスロットル
function buildAudio(){
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return false;
  let ctx = null, g = null;
  try {
    ctx = new Ctor();
    g = ctx.createGain(); g.gain.value = muted ? 0 : 0.16; g.connect(ctx.destination);
  } catch (e) {
    if (ctx) { try { ctx.close(); } catch (e2) {} }
    return false; // 失敗時は AC/masterGain を触らない（世代の不整合を作らない）
  }
  AC = ctx; masterGain = g; audioWasRunning = ctx.state === 'running';
  ctx.onstatechange = () => {
    if (ctx !== AC) return; // 旧コンテキストのイベントは無視
    if (ctx.state === 'running') audioWasRunning = true;
    else if (ctx.state === 'interrupted') audioSuspect = true;
    else if (ctx.state === 'suspended' && audioWasRunning) audioSuspect = true;
    else if (ctx.state === 'closed') audioSuspect = true;
  };
  return true;
}
function destroyAudio(){
  const old = AC; AC = null; masterGain = null; audioWasRunning = false;
  if (old) { try { old.onstatechange = null; } catch (e) {} try { const p = old.close(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
}
function resumeAudio(){
  if (AC && AC.state !== 'running') { try { const p = AC.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
}
/* 音声の初期化／復旧の唯一の入口（冪等）。hard=true（ジェスチャ・画面復帰のタイミング）では、
   割り込み経験のあるコンテキストを作り直してから resume する（ジェスチャ中なら新コンテキストは
   そのまま鳴らせる状態で始まる）。hard=false（ウォッチドッグ・beep 経由）は resume と
   無い場合の生成だけを行い、作り直しはジェスチャ側に任せる */
function ensureAudio(hard){
  if (AC && AC.state === 'closed') destroyAudio();
  if (!AC) { if (!buildAudio()) return; audioSuspect = false; }
  else if (hard && audioSuspect) { destroyAudio(); if (!buildAudio()) return; audioSuspect = false; }
  resumeAudio();
}
function initAudio(){ ensureAudio(true); }
/* どのタップでも（ジェスチャ起点で）音声を初期化/復旧する。協力ゲストは招待受諾→
   自動参加の流れでゲーム内のボタンを押さないまま始まるため、これが無いと無音だった。
   capture で先に受け、対象要素側の preventDefault の影響を受けないようにする */
window.addEventListener('pointerdown', () => ensureAudio(true), { capture: true, passive: true });
window.addEventListener('touchstart', () => ensureAudio(true), { capture: true, passive: true });
window.addEventListener('touchend', () => ensureAudio(true), { capture: true, passive: true });
window.addEventListener('click', () => ensureAudio(true), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  /* 復帰した時点で止まっている（'interrupted'/'suspended'）場合は、非表示中に割り込みが
     起きたものとして作り直し対象にする。statechange が届いていなくても拾うための保険。
     非表示のたびに無条件で疑うと、通常のタブ切替でも作り直しが頻発するため、
     「復帰時に状態が落ちている時だけ」に限定する（running のままなら何もしない） */
  if (AC && AC.state !== 'running') audioSuspect = true;
  ensureAudio(true);
});
window.addEventListener('pageshow', e => { if (e.persisted) audioSuspect = true; ensureAudio(true); }); // bfcache 復帰
window.addEventListener('focus', () => ensureAudio(true));
/* 軽量化: SFX の同時発音数に上限を設ける。大量ヒット時に AudioNode が
   積み上がって弱い端末で処理落ちするのを防ぐ（上限到達時は新規発音を落とす） */
let beepActive = 0, beepLastStart = 0;
const BEEP_MAX = 24;
function beep(f0, f1, dur, type, vol, delay){
  if (muted) return;
  if (beepActive >= BEEP_MAX) {
    /* 終了通知が来ないまま固まった場合の保険: 1秒以上新規発音が無ければ数え直す */
    if (performance.now() - beepLastStart > 1000) beepActive = 0;
    else return;
  }
  /* 第18弾: 発音側からも復旧を駆動する。AC が無い/閉じた/止まっている時はまず ensureAudio を
     試す（300ms スロットル）。これが無いと「AC=null のまま誰も復旧しない」状態が固定化する */
  if (!AC || AC.state !== 'running') {
    const nowE = performance.now();
    if (nowE - lastBeepEnsure > 300) { lastBeepEnsure = nowE; ensureAudio(false); }
    if (!AC) return;
  }
  try {
    const t = AC.currentTime + (delay || 0);
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    g.gain.setValueAtTime(vol || .5, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g); g.connect(masterGain); o.start(t); o.stop(t + dur + .02);
    beepActive++; beepLastStart = performance.now();
    o.onended = function () { if (beepActive > 0) beepActive--; };
  } catch (e) { /* 1回の再生エラーで音全体やフレーム処理を止めない */ }
}
let lastShootSnd = 0, pickupCombo = 0, lastPickupSnd = 0;
const sfx = {
  shoot(){ const n = performance.now(); if (n - lastShootSnd < 70) return; lastShootSnd = n; beep(740, 420, .06, 'square', .12); },
  pickup(){ const n = performance.now(); if (n - lastPickupSnd < 45) return; lastPickupSnd = n; pickupCombo = Math.min(pickupCombo + 1, 24); beep(760 + pickupCombo * 36, 1180 + pickupCombo * 40, .07, 'sine', .22); },
  hurt(){ beep(200, 70, .18, 'sawtooth', .5); },
  thunder(){ beep(1400, 120, .14, 'sawtooth', .2); },
  boom(){ beep(160, 40, .25, 'triangle', .5); },
  levelup(){ [523, 659, 784, 1047].forEach((f, i) => beep(f, f, .16, 'triangle', .4, i * .07)); },
  chest(){ [392, 523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, f, .18, 'triangle', .38, i * .08)); },
  /* 第19弾: UR排出時のファンファーレ（上昇アルペジオ＋高音のきらめき。beep がミュート時は無音） */
  urFanfare(){ [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => beep(f, f, .34, 'triangle', .34, i * .09)); [2637, 3136].forEach((f, i) => beep(f, f, .5, 'sine', .16, .55 + i * .14)); },
  boss(){ [110, 110, 165, 98].forEach((f, i) => beep(f, f * .9, .3, 'sawtooth', .42, i * .22)); },
  win(){ [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => beep(f, f, .22, 'triangle', .4, i * .11)); }
};
/* ── 第12弾: レーダーミニマップ＋相方マーカーの表示設定（ポーズ画面で切替、保存する） ── */
let radarEnabled = localStorage.getItem('majoneko_radar') !== '0';
function radarOn(){ return radarEnabled; }
function setRadarEnabled(v){
  radarEnabled = !!v; localStorage.setItem('majoneko_radar', v ? '1' : '0');
  const b = document.getElementById('radarBtn');
  if (b) b.textContent = '🗺 マップ表示：' + (v ? 'ON' : 'OFF');
}
function setMuted(m){
  muted = m; localStorage.setItem('majoneko_mute', m ? '1' : '0');
  if (masterGain) masterGain.gain.value = m ? 0 : 0.16;
  document.getElementById('muteBtn').textContent = m ? '🔇' : '🔊';
  document.getElementById('titleMuteBtn').textContent = m ? '🔇 サウンド OFF' : '🔊 サウンド ON';
}

/* ── 入力 ── */
const keys = {};
window.PWInput?.onReset(() => { for (const k in keys) keys[k] = false; joy.active=false; joy.id=null; joy.dx=joy.dy=0; stickBase.style.display=stickKnob.style.display='none'; });
window.addEventListener('keydown', e => {
  if (window.PWInput?.blocked(e)) return;
  keys[e.key.toLowerCase()] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
  if (document.getElementById('wDetailScr').classList.contains('show') && (e.key === 'Escape' || e.key.toLowerCase() === 'p')) { closeWeaponDetail(); return; }
  if ((e.key === 'Escape' || e.key.toLowerCase() === 'p') && S.state === 'play') pauseGame();
  else if ((e.key === 'Escape' || e.key.toLowerCase() === 'p') && S.state === 'levelup') pauseFromLevelUp();
  else if ((e.key === 'Escape' || e.key.toLowerCase() === 'p') && S.state === 'pause') resumeGame();
});
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
const joy = { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
const stickBase = document.getElementById('stickBase'), stickKnob = document.getElementById('stickKnob');
cv.addEventListener('touchstart', e => {
  e.preventDefault();
  const t = e.changedTouches[0];
  if (joy.active) return;
  joy.active = true; joy.id = t.identifier; joy.ox = t.clientX; joy.oy = t.clientY; joy.dx = 0; joy.dy = 0;
  stickBase.style.left = t.clientX + 'px'; stickBase.style.top = t.clientY + 'px'; stickBase.style.display = 'block';
  stickKnob.style.left = t.clientX + 'px'; stickKnob.style.top = t.clientY + 'px'; stickKnob.style.display = 'block';
}, { passive: false });
cv.addEventListener('touchmove', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (!joy.active || t.identifier !== joy.id) continue;
    let dx = t.clientX - joy.ox, dy = t.clientY - joy.oy;
    const d = Math.hypot(dx, dy), max = 46;
    if (d > max) { dx = dx / d * max; dy = dy / d * max; }
    joy.dx = dx / max; joy.dy = dy / max;
    stickKnob.style.left = (joy.ox + dx) + 'px'; stickKnob.style.top = (joy.oy + dy) + 'px';
  }
}, { passive: false });
function joyEnd(e){
  for (const t of e.changedTouches) {
    if (joy.active && t.identifier === joy.id) { joy.active = false; joy.dx = 0; joy.dy = 0; stickBase.style.display = 'none'; stickKnob.style.display = 'none'; }
  }
}
cv.addEventListener('touchend', joyEnd); cv.addEventListener('touchcancel', joyEnd);

/* ── 定義 ── */
const WEAPONS = {
  compass: { name: '極光の羅針盤', icon: '🧭', desc: '狙った敵を起点に星を放射。次の斉射で隙間を埋める', lv: [
    { dmg: 10, cd: 1.16, count: 4, pierce: 0 }, { dmg: 13, cd: 1.10, count: 5, pierce: 0 },
    { dmg: 16, cd: 1.02, count: 6, pierce: 1 }, { dmg: 20, cd: .96, count: 7, pierce: 1 },
    { dmg: 25, cd: .90, count: 8, pierce: 2 } ] },
  star:    { name: 'スターボルト', icon: '⭐', desc: '最寄りの敵へ星の弾を自動発射', lv: [
    { dmg: 12, cd: .85, count: 1, pierce: 0 }, { dmg: 17, cd: .82, count: 1, pierce: 0 },
    { dmg: 21, cd: .78, count: 2, pierce: 0 }, { dmg: 27, cd: .72, count: 2, pierce: 0 },
    { dmg: 34, cd: .65, count: 3, pierce: 1 } ] },
  comet:   { name: 'コメット', icon: '☄️', desc: '敵を追尾して爆発する彗星弾', lv: [
    { dmg: 20, cd: 1.6, count: 1, aoe: 55 }, { dmg: 26, cd: 1.5, count: 1, aoe: 60 },
    { dmg: 32, cd: 1.4, count: 2, aoe: 65 }, { dmg: 40, cd: 1.3, count: 2, aoe: 72 },
    { dmg: 52, cd: 1.15, count: 3, aoe: 80 } ] },
  orbit:   { name: 'ムーンオービット', icon: '🌙', desc: '周囲を回る月の刃が触れた敵を斬る', lv: [
    { dmg: 10, count: 2, radius: 74, rot: 2.7 }, { dmg: 13, count: 2, radius: 80, rot: 2.9 },
    { dmg: 16, count: 3, radius: 86, rot: 3.1 }, { dmg: 20, count: 4, radius: 94, rot: 3.3 },
    { dmg: 26, count: 5, radius: 102, rot: 3.6 } ] },
  thunder: { name: 'サンダーチェイン', icon: '⚡', desc: '近くの敵へ次々と連鎖する雷', lv: [
    { dmg: 18, cd: 2.2, chains: 2 }, { dmg: 25, cd: 2.05, chains: 3 },
    { dmg: 32, cd: 1.9, chains: 3 }, { dmg: 42, cd: 1.7, chains: 4 },
    { dmg: 55, cd: 1.5, chains: 5 } ] },
  flame:   { name: 'フレイムウェーブ', icon: '🔥', desc: '向いている方向へ扇状の炎を放つ', lv: [
    { dmg: 16, cd: 2.4, range: 155 }, { dmg: 22, cd: 2.25, range: 165 },
    { dmg: 28, cd: 2.1, range: 175 }, { dmg: 36, cd: 1.95, range: 190 },
    { dmg: 46, cd: 1.8, range: 205 } ] },
  bolt:    { name: 'ライトニングボルト', icon: '🌩️', desc: '最寄りの敵1体に落雷（単体大ダメージ＋小範囲）', lv: [
    { dmg: 45, cd: 2.6, aoe: 48 }, { dmg: 58, cd: 2.45, aoe: 54 },
    { dmg: 74, cd: 2.3, aoe: 60 }, { dmg: 94, cd: 2.1, aoe: 66 },
    { dmg: 121, cd: 1.9, aoe: 74 } ] },
  ice:     { name: 'アイスランス', icon: '❄️', desc: '貫通する氷の槍を連射。当たった敵は鈍足になる', lv: [
    { dmg: 11, cd: .52, pierce: 2, slow: .45, slowDur: 1.3 }, { dmg: 14, cd: .48, pierce: 3, slow: .48, slowDur: 1.4 },
    { dmg: 18, cd: .44, pierce: 3, slow: .5, slowDur: 1.5 }, { dmg: 23, cd: .4, pierce: 4, slow: .52, slowDur: 1.6 },
    { dmg: 30, cd: .35, pierce: 5, slow: .55, slowDur: 1.8 } ] },
  leaf:    { name: 'ブーメランリーフ', icon: '🍃', desc: '往復する葉の刃。行きも帰りも当たる', lv: [
    { dmg: 14, count: 1, range: 235 }, { dmg: 18, count: 1, range: 255 },
    { dmg: 23, count: 2, range: 275 }, { dmg: 29, count: 2, range: 300 },
    { dmg: 38, count: 3, range: 330 } ] },
  nova:    { name: 'スターダストノヴァ', icon: '💫', desc: '一定間隔で全方位に星屑を一斉発射', lv: [
    { dmg: 13, cd: 3.2, count: 8 }, { dmg: 16, cd: 3.0, count: 10 },
    { dmg: 20, cd: 2.8, count: 13 }, { dmg: 25, cd: 2.55, count: 16 },
    { dmg: 32, cd: 2.3, count: 20 } ] },
  trap:    { name: 'ほしくずトラップ', icon: '✴️', desc: '足元に星の地雷を設置。敵が近づくと爆発', lv: [
    { dmg: 35, cd: 2.6, aoe: 62, max: 3 }, { dmg: 46, cd: 2.4, aoe: 68, max: 4 },
    { dmg: 60, cd: 2.2, aoe: 74, max: 5 }, { dmg: 78, cd: 2.0, aoe: 82, max: 6 },
    { dmg: 101, cd: 1.8, aoe: 92, max: 8 } ] },
  saw:     { name: 'かいてんノコギリ', icon: '🪚', desc: '周囲を高速で回る巨大ノコギリ。近接を寄せつけない', lv: [
    { dmg: 14, count: 1, radius: 84, rot: 4.4 }, { dmg: 18, count: 1, radius: 92, rot: 4.8 },
    { dmg: 24, count: 2, radius: 98, rot: 5.2 }, { dmg: 31, count: 2, radius: 106, rot: 5.6 },
    { dmg: 40, count: 3, radius: 116, rot: 6.1 } ] },
  missile: { name: 'みちびきミサイル', icon: '🚀', desc: '別々の敵を狙う誘導ミサイルを一斉発射', lv: [
    { dmg: 16, cd: 1.9, count: 2, aoe: 42 }, { dmg: 21, cd: 1.8, count: 3, aoe: 46 },
    { dmg: 27, cd: 1.7, count: 4, aoe: 50 }, { dmg: 35, cd: 1.55, count: 5, aoe: 55 },
    { dmg: 46, cd: 1.4, count: 7, aoe: 62 } ] },
  wave:    { name: 'じめんウェーブ', icon: '🌊', desc: '足元から広がる衝撃波の輪が敵をなぎ払う', lv: [
    { dmg: 21, cd: 3.4, range: 190 }, { dmg: 28, cd: 3.2, range: 215 },
    { dmg: 36, cd: 3.0, range: 240 }, { dmg: 46, cd: 2.8, range: 270 },
    { dmg: 60, cd: 2.5, range: 305 } ] },
  familiar:{ name: '使い魔ミミ', icon: '🦉', desc: '小さな使い魔が飛び回って敵を突っつく', lv: [
    { dmg: 13, cd: 5.5, count: 1, dur: 5 }, { dmg: 17, cd: 5.2, count: 1, dur: 5.6 },
    { dmg: 22, cd: 5.0, count: 2, dur: 5.6 }, { dmg: 29, cd: 4.7, count: 2, dur: 6.2 },
    { dmg: 38, cd: 4.4, count: 3, dur: 6.8 } ] },
  arrow:   { name: 'ホーミングアロー', icon: '🏹', desc: '敵を追いかける魔法の矢を連射する', lv: [
    { dmg: 14, cd: .6, count: 2 }, { dmg: 18, cd: .55, count: 3 },
    { dmg: 23, cd: .5, count: 3 }, { dmg: 29, cd: .45, count: 4 },
    { dmg: 38, cd: .4, count: 5 } ] },
  rain:    { name: 'サンダーレイン', icon: '🌦️', desc: '周囲の敵にランダムで雷の雨を降らせる', lv: [
    { dmg: 24, cd: 3.0, count: 3, aoe: 42 }, { dmg: 30, cd: 2.85, count: 4, aoe: 46 },
    { dmg: 38, cd: 2.7, count: 5, aoe: 50 }, { dmg: 48, cd: 2.5, count: 6, aoe: 54 },
    { dmg: 62, cd: 2.3, count: 8, aoe: 60 } ] },
  fan:     { name: 'せんぷうショット', icon: '🪭', desc: '扇状に風の弾をばらまく近距離ショット', lv: [
    { dmg: 9, cd: .95, count: 5 }, { dmg: 12, cd: .9, count: 6 },
    { dmg: 15, cd: .85, count: 7 }, { dmg: 19, cd: .8, count: 8 },
    { dmg: 25, cd: .72, count: 10 } ] },
  turret:  { name: 'まほうタレット', icon: '🗼', desc: '自動で敵を撃ち続ける魔法タレットを設置', lv: [
    { dmg: 13, cd: 6.5, dur: 10, rate: .55, max: 2 }, { dmg: 17, cd: 6.2, dur: 12, rate: .5, max: 2 },
    { dmg: 22, cd: 5.9, dur: 13, rate: .46, max: 3 }, { dmg: 28, cd: 5.6, dur: 15, rate: .42, max: 3 },
    { dmg: 36, cd: 5.2, dur: 18, rate: .38, max: 4 } ] },
  scythe:  { name: 'ムーンサイス', icon: '🌛', desc: '大きく回転しながら往復する月の鎌', lv: [
    { dmg: 28, count: 1, range: 280 }, { dmg: 36, count: 1, range: 300 },
    { dmg: 46, count: 2, range: 320 }, { dmg: 58, count: 2, range: 345 },
    { dmg: 76, count: 3, range: 380 } ] },
  trail:   { name: 'フレイムトレイル', icon: '🎇', desc: '移動した場所に炎の道を残して敵を焼く', lv: [
    { dmg: 6, cd: .24, r: 40, dur: 2.6 }, { dmg: 8, cd: .22, r: 44, dur: 3 },
    { dmg: 11, cd: .2, r: 49, dur: 3.4 }, { dmg: 14, cd: .18, r: 53, dur: 3.7 },
    { dmg: 18, cd: .16, r: 58, dur: 4.1 } ] },
  /* ── 第6弾: 新武器2種 ── */
  vortex:  { name: 'グラビティヴォルテックス', icon: '🕳️', desc: '最寄りの敵の場所に重力場を発生。敵を引き寄せながら渦の中で削り続ける', lv: [
    { dmg: 10, cd: 4.2, radius: 110, dur: 3.2, max: 1 }, { dmg: 13, cd: 4.0, radius: 118, dur: 3.5, max: 1 },
    { dmg: 17, cd: 3.8, radius: 126, dur: 3.8, max: 2 }, { dmg: 22, cd: 3.6, radius: 136, dur: 4.2, max: 2 },
    { dmg: 29, cd: 3.3, radius: 148, dur: 4.6, max: 3 } ] },
  beam:    { name: 'プリズムビーム', icon: '🔆', desc: '最寄りの敵へ虹色のレーザーを放ち、直線上の敵をまとめて貫く', lv: [
    { dmg: 30, cd: 2.2, count: 1, range: 520 }, { dmg: 38, cd: 2.1, count: 1, range: 540 },
    { dmg: 48, cd: 2.0, count: 2, range: 560 }, { dmg: 60, cd: 1.9, count: 2, range: 580 },
    { dmg: 76, cd: 1.75, count: 3, range: 620 } ] },
  /* ── 第10弾: 新武器4種 ── */
  mshower: { name: 'メテオシャワー', icon: '☄️', desc: '敵の群れの頭上に隕石を降らせ、着弾地点に燃える大地を残す', lv: [
    { dmg: 30, cd: 3.4, count: 2, aoe: 70, burn: 6, burnDur: 2.5 }, { dmg: 38, cd: 3.25, count: 2, aoe: 76, burn: 8, burnDur: 2.7 },
    { dmg: 48, cd: 3.1, count: 3, aoe: 82, burn: 10, burnDur: 2.9 }, { dmg: 60, cd: 2.95, count: 3, aoe: 90, burn: 13, burnDur: 3.1 },
    { dmg: 76, cd: 2.8, count: 4, aoe: 98, burn: 17, burnDur: 3.4 } ] },
  frost:   { name: 'フロストノヴァ', icon: '🧊', desc: '自分の周囲に冷気の衝撃波。範囲内の敵にダメージ＋凍結（完全停止）', lv: [
    { dmg: 16, cd: 3.6, range: 130, freeze: .7 }, { dmg: 21, cd: 3.45, range: 140, freeze: .8 },
    { dmg: 27, cd: 3.3, range: 150, freeze: .9 }, { dmg: 34, cd: 3.15, range: 162, freeze: 1.0 },
    { dmg: 44, cd: 3.0, range: 175, freeze: 1.2 } ] },
  bfly:    { name: 'ホーミングバタフライ', icon: '🦋', desc: '魔法の蝶が近くの敵を追いかけて体当たりし続ける', lv: [
    { dmg: 12, cd: 3.2, count: 2, dur: 4.5 }, { dmg: 15, cd: 3.05, count: 3, dur: 4.8 },
    { dmg: 19, cd: 2.9, count: 3, dur: 5.2 }, { dmg: 24, cd: 2.75, count: 4, dur: 5.6 },
    { dmg: 31, cd: 2.6, count: 5, dur: 6 } ] },
  morb:    { name: 'まほうのオーブ', icon: '🔮', desc: '自分の周りをゆっくり回る魔法の球体。触れた敵をはじき飛ばす', lv: [
    { dmg: 14, count: 2, radius: 66, rot: 2.2 }, { dmg: 18, count: 2, radius: 72, rot: 2.35 },
    { dmg: 23, count: 3, radius: 78, rot: 2.5 }, { dmg: 29, count: 3, radius: 85, rot: 2.65 },
    { dmg: 37, count: 4, radius: 92, rot: 2.8 } ] }
};
/* ── 進化武器（Lv10＋対応パッシブで進化。lv 配列は全段同一の完成形ステータス） ── */
function evoLv(st){ return [st, st, st, st, st]; }
WEAPONS.galaxy =    { name: 'ギャラクシーレイ', icon: '🌌', desc: '太い銀河の光線がすべてを貫く', evo: true, lv: evoLv({ dmg: 46, cd: .6, count: 4, pierce: 99 }) };
WEAPONS.zeus =      { name: 'ゼウスサンダー', icon: '⛈️', desc: '神の雷が9連鎖する', evo: true, lv: evoLv({ dmg: 78, cd: 1.25, chains: 9 }) };
WEAPONS.lunaorb =   { name: 'ルナシールドオーブ', icon: '🛡️', desc: '巨大な月の盾刃が敵を弾き飛ばす', evo: true, lv: evoLv({ dmg: 38, count: 6, radius: 122, rot: 3.9 }) };
WEAPONS.meteor =    { name: 'メテオストーム', icon: '🌠', desc: '隕石の嵐が大爆発をまき散らす', evo: true, lv: evoLv({ dmg: 74, cd: 1.0, count: 5, aoe: 112 }) };
WEAPONS.inferno =   { name: 'インフェルノウェーブ', icon: '🌋', desc: '地獄の炎が広範囲を焼き尽くす', evo: true, lv: evoLv({ dmg: 68, cd: 1.55, range: 265 }) };
WEAPONS.blizzard =  { name: 'ブリザードランス', icon: '🥶', desc: '凍結級の吹雪の槍。敵はほぼ止まる', evo: true, lv: evoLv({ dmg: 42, cd: .3, pierce: 99, slow: .82, slowDur: 2.6 }) };
WEAPONS.typhoon =   { name: 'タイフーンリーフ', icon: '🌀', desc: '嵐の葉が戦場を旋回する', evo: true, lv: evoLv({ dmg: 54, count: 5, range: 430 }) };
WEAPONS.supernova = { name: 'スーパーノヴァ', icon: '✨', desc: '超新星爆発の星屑が全方位を覆う', evo: true, lv: evoLv({ dmg: 44, cd: 1.9, count: 32, pierce: 1 }) };
WEAPONS.tempest =   { name: 'テンペストボルト', icon: '🌪️', desc: '嵐の落雷が4体を同時に討つ', evo: true, lv: evoLv({ dmg: 128, cd: 1.7, count: 4, aoe: 84 }) };
WEAPONS.galaxmine = { name: 'ギャラクシーマイン', icon: '💥', desc: '銀河級の爆発をまき散らす星の地雷', evo: true, lv: evoLv({ dmg: 150, cd: 1.5, aoe: 132, max: 12 }) };
WEAPONS.gigasaw =   { name: 'ギガバズソー', icon: '⚙️', desc: '巨大ノコギリ4枚が回転して近寄る敵を切り刻む', evo: true, lv: evoLv({ dmg: 58, count: 4, radius: 148, rot: 6.6, blade: 30 }) };
WEAPONS.starfleet = { name: 'スターフリート', icon: '🛸', desc: '星の艦隊が12発の誘導弾を一斉発射', evo: true, lv: evoLv({ dmg: 62, cd: 1.15, count: 12, aoe: 72 }) };
WEAPONS.bigbang =   { name: 'ビッグバンウェーブ', icon: '🪐', desc: '宇宙創生の衝撃波が広大な範囲をなぎ払う', evo: true, lv: evoLv({ dmg: 88, cd: 2.1, range: 430 }) };
WEAPONS.dragon =    { name: '使い魔ドラゴン', icon: '🐉', desc: '子ドラゴン4匹が飛び回って群れを焼き払う', evo: true, lv: evoLv({ dmg: 56, cd: 3.8, count: 4, dur: 8.5 }) };
/* ── 第4弾: 第2弾武器6種の進化形 ── */
WEAPONS.moonbow =   { name: '月光の神弓', icon: '🌙', desc: '月光の矢が敵を貫きながら追い続ける', evo: true, lv: evoLv({ dmg: 64, cd: .3, count: 7, pierce: 3 }) };
WEAPONS.tenrai =    { name: '天雷の裁き', icon: '⚡', desc: '天の雷が13連の裁きを降らせる', evo: true, lv: evoLv({ dmg: 108, cd: 1.8, count: 13, aoe: 82 }) };
WEAPONS.galefan =   { name: 'ゲイルファン', icon: '🌪️', desc: '暴風の扇が15連の貫通弾をまき散らす', evo: true, lv: evoLv({ dmg: 44, cd: .55, count: 15, pierce: 4 }) };
WEAPONS.starcannon= { name: 'スターキャッスル', icon: '🏰', desc: '星の城塞タレット7基が高速で撃ちまくる', evo: true, lv: evoLv({ dmg: 64, cd: 4.0, dur: 26, rate: .27, max: 7 }) };
WEAPONS.moonreaper= { name: 'ムーンレイパー', icon: '☠️', desc: '死神の月鎌5枚が戦場を往復する', evo: true, lv: evoLv({ dmg: 128, count: 5, range: 470 }) };
WEAPONS.prominence= { name: 'プロミネンス', icon: '☀️', desc: '太陽の炎の絨毯が広大に燃え広がる', evo: true, lv: evoLv({ dmg: 34, cd: .12, r: 88, dur: 6.5 }) };
/* ── 第5弾: URキャラ専用の超強力武器（URキャラでプレイ中のみレベルアップ候補に出る） ── */
WEAPONS.urjudge =   { name: '星屑の審判', icon: '⚖️', desc: '【UR専用】星の裁きが画面内の敵すべてに落ちる', ur: true, lv: [
  { dmg: 95, cd: 3.6, range: 1150 }, { dmg: 120, cd: 3.4, range: 1150 },
  { dmg: 150, cd: 3.2, range: 1200 }, { dmg: 185, cd: 3.0, range: 1200 },
  { dmg: 230, cd: 2.8, range: 1250 } ] };
WEAPONS.uraura =    { name: '星霊のオーラ', icon: '🌠', desc: '【UR専用】常時展開する星霊のオーラが触れた敵を焼き続ける', ur: true, lv: [
  { dmg: 20, radius: 150 }, { dmg: 27, radius: 165 },
  { dmg: 35, radius: 180 }, { dmg: 45, radius: 195 },
  { dmg: 58, radius: 215 } ] };
WEAPONS.urbarrage = { name: '星屑バラージ', icon: '💥', desc: '【UR専用】全方位に超高威力の星弾を大量連射する', ur: true, lv: [
  { dmg: 24, cd: 1.6, count: 16, pierce: 2 }, { dmg: 30, cd: 1.5, count: 19, pierce: 2 },
  { dmg: 38, cd: 1.4, count: 22, pierce: 3 }, { dmg: 47, cd: 1.3, count: 25, pierce: 3 },
  { dmg: 58, cd: 1.2, count: 28, pierce: 4 } ] };
/* ── 第6弾: 新武器2種の進化形 ── */
WEAPONS.horizon =   { name: 'イベントホライズン', icon: '🌑', desc: '全てを飲み込む特異点。巨大な重力場が群れを集めて潰し続ける', evo: true, lv: evoLv({ dmg: 68, cd: 2.8, radius: 215, dur: 6.5, max: 3 }) };
WEAPONS.prismend =  { name: 'プリズムエンド', icon: '🌈', desc: '虹の裁き。5方向の極太レーザーが戦場を焼き尽くす', evo: true, lv: evoLv({ dmg: 175, cd: 1.5, count: 5, range: 740 }) };
WEAPONS.urwrath =   { name: '星神の怒り', icon: '🌟', desc: '【UR専用・進化】星神の怒りが戦場のすべてを裁く', evo: true, ur: true, lv: evoLv({ dmg: 480, cd: 2.2, range: 1400 }) };
WEAPONS.ursanct =   { name: '星霊の聖域', icon: '🔮', desc: '【UR専用・進化】巨大な聖域が敵を焼き、動きを鈍らせる', evo: true, ur: true, lv: evoLv({ dmg: 130, radius: 290 }) };
WEAPONS.urstorm =   { name: '星屑の大嵐', icon: '🌌', desc: '【UR専用・進化】46発の星弾が全方位を嵐のように貫く', evo: true, ur: true, lv: evoLv({ dmg: 115, cd: .95, count: 46, pierce: 99 }) };
/* ── 第7弾: キャラ完全専用武器（onlyChar: そのキャラでプレイ中のみ候補に出る。開始武器） ── */
WEAPONS.thornrain = { name: '黒薔薇の棘雨', icon: '🌹', desc: '【るあ専用】黒薔薇の棘が敵の群れに降り注ぎ、ダメージ＋鈍足を与える', onlyChar: 'rua', lv: [
  { dmg: 26, cd: 3.4, range: 130, dur: 1.6, slow: .45, slowDur: .7 }, { dmg: 34, cd: 3.2, range: 140, dur: 1.7, slow: .46, slowDur: .75 },
  { dmg: 44, cd: 3.0, range: 150, dur: 1.8, slow: .48, slowDur: .8 }, { dmg: 56, cd: 2.8, range: 165, dur: 2.0, slow: .5, slowDur: .85 },
  { dmg: 72, cd: 2.6, range: 180, dur: 2.2, slow: .52, slowDur: .9 } ] };
WEAPONS.darkslash = { name: '黒雷の太刀', icon: '🗡️', desc: '【たいち専用】巨大な黒雷の斬撃が前方を貫き、命中した敵から黒い雷が連鎖する', onlyChar: 'taichi', lv: [
  { dmg: 55, cd: 2.6, range: 210, chains: 2 }, { dmg: 70, cd: 2.5, range: 220, chains: 3 },
  { dmg: 88, cd: 2.4, range: 235, chains: 3 }, { dmg: 110, cd: 2.3, range: 250, chains: 4 },
  { dmg: 140, cd: 2.1, range: 265, chains: 5 } ] };
WEAPONS.pawstamp =  { name: 'にくきゅうスタンプ', icon: '🐾', desc: '【すい専用】巨大な肉球スタンプが敵の群れに落ち、範囲ダメージ＋大きなノックバック', onlyChar: 'sui', lv: [
  { dmg: 70, cd: 3.2, aoe: 95, count: 1 }, { dmg: 90, cd: 3.05, aoe: 102, count: 1 },
  { dmg: 115, cd: 2.9, aoe: 110, count: 1 }, { dmg: 145, cd: 2.75, aoe: 118, count: 1 },
  { dmg: 185, cd: 2.6, aoe: 128, count: 1 } ] };
WEAPONS.noir =      { name: 'エターナルノワール', icon: '🥀', desc: '【るあ専用・進化】永遠の黒薔薇園が広大に残り続け、棘が敵を刻み鈍らせ続ける', evo: true, onlyChar: 'rua', lv: evoLv({ dmg: 120, cd: 2.6, range: 300, dur: 4.5, slow: .6, slowDur: .8 }) };
WEAPONS.tenha =     { name: '天覇黒雷剣', icon: '⚔️', desc: '【たいち専用・進化】全方位の回転斬りが周囲を断ち、黒雷が8連鎖する', evo: true, onlyChar: 'taichi', lv: evoLv({ dmg: 210, cd: 2.4, range: 300, chains: 8 }) };
WEAPONS.mofu =      { name: 'モフモフキングダム', icon: '👑', desc: '【すい専用・進化】肉球スタンプが連続で落ち、命中数に応じて少し回復する', evo: true, onlyChar: 'sui', lv: evoLv({ dmg: 260, cd: 2.2, aoe: 170, count: 3 }) };
/* ── 第16弾: 天使猫・悪魔猫の専用武器 ── */
WEAPONS.holyfeather = { name: 'ホーリーフェザー', icon: '🪶', desc: '【セラフィア専用】聖なる羽根が近くの敵を貫き、光で浄化する', onlyChar: 'angel', lv: [
  { dmg: 30, cd: 1.5, count: 3, pierce: 2 }, { dmg: 38, cd: 1.42, count: 3, pierce: 2 },
  { dmg: 48, cd: 1.34, count: 4, pierce: 3 }, { dmg: 60, cd: 1.26, count: 5, pierce: 3 },
  { dmg: 76, cd: 1.15, count: 6, pierce: 4 } ] };
WEAPONS.hellorb = { name: 'ヘルオーブ', icon: '👿', desc: '【ルシフェル専用】地獄の火球が敵を追い、爆発して燃焼の炎を残す', onlyChar: 'devil', lv: [
  { dmg: 42, cd: 2.2, count: 1, aoe: 82, burn: 10, burnDur: 2.2 }, { dmg: 54, cd: 2.1, count: 1, aoe: 88, burn: 13, burnDur: 2.4 },
  { dmg: 68, cd: 2.0, count: 1, aoe: 94, burn: 16, burnDur: 2.6 }, { dmg: 86, cd: 1.9, count: 1, aoe: 100, burn: 20, burnDur: 2.8 },
  { dmg: 108, cd: 1.8, count: 2, aoe: 108, burn: 25, burnDur: 3.0 } ] };
WEAPONS.seraphim = { name: 'セラフィムレイ', icon: '👼', desc: '【セラフィア専用・進化】熾天使の羽根の大群が戦場を光で満たす', evo: true, onlyChar: 'angel', lv: evoLv({ dmg: 95, cd: .95, count: 12, pierce: 6 }) };
WEAPONS.pandemonium = { name: 'パンデモニウム', icon: '😈', desc: '【ルシフェル専用・進化】万魔殿の業火。巨大な火球が爆ぜ、戦場を地獄に変える', evo: true, onlyChar: 'devil', lv: evoLv({ dmg: 200, cd: 1.7, count: 2, aoe: 150, burn: 48, burnDur: 3.6 }) };
/* ── 第17弾: 九尾の妖狐猫タマモの専用武器 ── */
WEAPONS.kagura = { name: '神楽の鈴', icon: '🔔', desc: '【タマモ専用】神楽のお札が近くの敵へ扇状に飛び、次々と貫く', onlyChar: 'tamamo', lv: [
  { dmg: 34, cd: 1.35, count: 3, pierce: 3 }, { dmg: 43, cd: 1.28, count: 3, pierce: 3 },
  { dmg: 54, cd: 1.2, count: 4, pierce: 4 }, { dmg: 68, cd: 1.12, count: 5, pierce: 4 },
  { dmg: 86, cd: 1.05, count: 6, pierce: 5 } ] };
WEAPONS.yaoyorozu = { name: '八百万の神楽', icon: '🎐', desc: '【タマモ専用・進化】八百万のお札の大群が戦場を白く染め、すべてを貫く', evo: true, onlyChar: 'tamamo', lv: evoLv({ dmg: 105, cd: .9, count: 14, pierce: 8 }) };
/* ── 第10弾: 新武器4種の進化形 ── */
WEAPONS.gmeteor =   { name: 'グランメテオフォール', icon: '🌋', desc: '巨大隕石の豪雨が戦場を焼き払い、長い炎を残す', evo: true, lv: evoLv({ dmg: 150, cd: 2.2, count: 7, aoe: 130, burn: 30, burnDur: 4 }) };
WEAPONS.abzero =    { name: 'アブソリュートゼロ', icon: '❄️', desc: '絶対零度の衝撃波。広範囲の敵を長時間凍結させる', evo: true, lv: evoLv({ dmg: 85, cd: 2.4, range: 235, freeze: 2.2 }) };
WEAPONS.bflystorm = { name: 'バタフライストーム', icon: '🌸', desc: '蝶の大群が敵を追い回し、消える時に爆発する', evo: true, lv: evoLv({ dmg: 48, cd: 2.0, count: 8, dur: 7, aoe: 78 }) };
WEAPONS.planetorb = { name: 'プラネットオーブ', icon: '🪐', desc: '惑星級のオーブ6個が周回し、触れた敵を大きくはじき飛ばす', evo: true, lv: evoLv({ dmg: 55, count: 6, radius: 118, rot: 3.2 }) };
/* ── 進化ペア: 基礎武器 →（必要パッシブ）→ 進化形。全ての基礎武器に進化あり ── */
const EVOLUTIONS = {
  star:    { req: 'multi', to: 'galaxy' },
  thunder: { req: 'haste', to: 'zeus' },
  orbit:   { req: 'guard', to: 'lunaorb' },
  comet:   { req: 'critd', to: 'meteor' },
  flame:   { req: 'power', to: 'inferno' },
  ice:     { req: 'boots', to: 'blizzard' },
  leaf:    { req: 'magnet', to: 'typhoon' },
  nova:    { req: 'xpp',   to: 'supernova' },
  bolt:    { req: 'crit',  to: 'tempest' },
  trap:    { req: 'magnet', to: 'galaxmine' },
  saw:     { req: 'power', to: 'gigasaw' },
  missile: { req: 'multi', to: 'starfleet' },
  wave:    { req: 'heart', to: 'bigbang' },
  familiar:{ req: 'xpp',   to: 'dragon' },
  arrow:   { req: 'multi', to: 'moonbow' },
  rain:    { req: 'haste', to: 'tenrai' },
  fan:     { req: 'knock', to: 'galefan' },
  turret:  { req: 'regen', to: 'starcannon' },
  scythe:  { req: 'crit',  to: 'moonreaper' },
  trail:   { req: 'vital', to: 'prominence' },
  vortex:  { req: 'magnet', to: 'horizon' },
  beam:    { req: 'crit',  to: 'prismend' },
  urjudge: { req: 'critd', to: 'urwrath' },
  uraura:  { req: 'guard', to: 'ursanct' },
  urbarrage:{ req: 'multi', to: 'urstorm' },
  thornrain:{ req: 'critd', to: 'noir' },
  darkslash:{ req: 'haste', to: 'tenha' },
  pawstamp: { req: 'regen', to: 'mofu' },
  mshower: { req: 'power', to: 'gmeteor' },
  frost:   { req: 'guard', to: 'abzero' },
  bfly:    { req: 'multi', to: 'bflystorm' },
  morb:    { req: 'knock', to: 'planetorb' },
  holyfeather: { req: 'crit', to: 'seraphim' },
  hellorb: { req: 'power', to: 'pandemonium' },
  kagura: { req: 'luck', to: 'yaoyorozu' }
};
/* ── 武器レベル上限10（第3弾）: Lv6〜10 は Lv5 を基準に自動でデータを足す ──
   成長ルール: 威力 +10%/段（複利）／再使用 -3%/段／範囲・半径 +3%/段／
   連鎖は Lv7・Lv9 で +1／貫通は Lv8 で +1（99は除く）／弾数は Lv8・Lv10 で +1
   （オービット系は半径成長＋Lv10で+1枚、使い魔は Lv8・Lv10 で +1）／設置上限は Lv7・Lv9 で +1 */
const MAX_WLV = 10;
(function extendWeaponLevels(){
  for (const id in WEAPONS) {
    const w = WEAPONS[id];
    if (w.evo) { while (w.lv.length < MAX_WLV) w.lv.push(w.lv[0]); continue; }
    const base = w.lv[w.lv.length - 1];
    for (let k = 1; k <= MAX_WLV - 5; k++) {
      const s = Object.assign({}, base);
      if (s.dmg !== undefined) s.dmg = Math.round(base.dmg * Math.pow(1.10, k));
      if (s.cd !== undefined) s.cd = Math.max(.1, +(base.cd * Math.pow(.97, k)).toFixed(3));
      if (s.aoe !== undefined) s.aoe = Math.round(base.aoe * (1 + .03 * k));
      if (s.range !== undefined) s.range = Math.round(base.range * (1 + .03 * k));
      if (s.radius !== undefined) s.radius = Math.round(base.radius * (1 + .03 * k));
      if (s.rot !== undefined) s.rot = +(base.rot * (1 + .02 * k)).toFixed(2);
      if (s.chains !== undefined) s.chains = base.chains + (k >= 2 ? 1 : 0) + (k >= 4 ? 1 : 0);
      if (s.pierce !== undefined && base.pierce < 90) s.pierce = base.pierce + (k >= 3 ? 1 : 0);
      if (s.slow !== undefined) s.slow = Math.min(.7, +(base.slow + .02 * k).toFixed(2));
      if (s.slowDur !== undefined) s.slowDur = +(base.slowDur * (1 + .04 * k)).toFixed(2);
      if (s.dur !== undefined) s.dur = +(base.dur * (1 + .05 * k)).toFixed(2);
      if (s.max !== undefined) s.max = base.max + (k >= 2 ? 1 : 0) + (k >= 4 ? 1 : 0);
      if (s.rate !== undefined) s.rate = Math.max(.15, +(base.rate * Math.pow(.97, k)).toFixed(3));
      if (s.r !== undefined) s.r = Math.round(base.r * (1 + .03 * k));
      if (s.burn !== undefined) s.burn = Math.round(base.burn * Math.pow(1.10, k));
      if (s.burnDur !== undefined) s.burnDur = +(base.burnDur * (1 + .05 * k)).toFixed(2);
      if (s.freeze !== undefined) s.freeze = Math.min(2, +(base.freeze + .05 * k).toFixed(2));
      if (s.count !== undefined) {
        if (id === 'orbit' || id === 'saw' || id === 'morb') s.count = base.count + (k >= 5 ? 1 : 0);
        else s.count = base.count + (k >= 3 ? 1 : 0) + (k >= 5 ? 1 : 0);
      }
      w.lv.push(s);
    }
  }
})();
const MAX_WEAPONS = 6;
const MAX_PASSIVES = 8; /* 第17弾: アイテム枠（パッシブ）を8種に増加（第16弾で6種化） */
const PASSIVES = {
  boots:  { name: 'はやてのブーツ', icon: '👢', max: 5, desc: '移動速度 +7%' },
  magnet: { name: 'ほしの磁石', icon: '🧲', max: 5, desc: 'ジェムを引き寄せる範囲 +30' },
  heart:  { name: 'まもりの心臓', icon: '❤️', max: 5, desc: '最大HP +20（+20回復）' },
  power:  { name: 'ちからの結晶', icon: '💪', max: 5, desc: '全ての攻撃力 +10%' },
  multi:  { name: 'ぶんしんの鈴', icon: '🔔', max: 3, desc: '弾の数 +1（星・彗星・ノヴァ）' },
  regen:  { name: 'つきの雫', icon: '💧', max: 5, desc: '毎秒HP +0.6 回復' },
  xpp:    { name: 'けいけんの実', icon: '🍀', max: 5, desc: 'ジェム取得量 +15%' },
  guard:  { name: 'まもりの鈴', icon: '🎐', max: 5, desc: '受けるダメージ -6%' },
  crit:   { name: 'きらめきレンズ', icon: '🔍', max: 5, desc: 'クリティカル率 +4%' },
  critd:  { name: 'つきの牙', icon: '🌙', max: 5, desc: 'クリティカルダメージ +25%' },
  haste:  { name: 'はやてのオルゴール', icon: '🎵', max: 5, desc: '武器の再使用 -6%（速く撃てる）' },
  gemval: { name: 'おうごんの鈴', icon: '🛎️', max: 5, desc: 'ジェムの価値 +20%（経験値が増える）' },
  knock:  { name: 'はじきの指輪', icon: '💍', max: 5, desc: 'ノックバック +35%' },
  thorns: { name: 'とげのマント', icon: '🌹', max: 5, desc: 'ダメージを受けると周囲の敵に反射ダメージ' },
  luck:   { name: 'ラッキーダイス', icon: '🎲', max: 3, desc: 'エリート出現率アップ・宝箱ドロップ率 +5%/Lv' },
  vital:  { name: 'せいめいの実', icon: '🌰', max: 5, desc: 'ジェム25個拾うごとにHP +2×Lv 回復' }
};
/* ── キャラ定義（ステータス補正＋描画カラー） ── */
const CHARS = {
  nowa:  { name: 'ノワ',   desc: '黒猫・バランス型', cost: 0,   hp: 0,   atk: 1,    spd: 1,    mag: 1,   xp: 1,   proj: 0, crit: 0,   start: 'star',    body: '#17171f', belly: '#26262f', earIn: '#e58bb1', hat: '#5b3aa8', band: '#ffd94d', cape: '#4b2e83' },
  milk:  { name: 'ミルク', desc: '白猫：速い・磁石広い・HP低め', cost: 100, rarity: 'R', hp: -20, atk: 1,    spd: 1.12, mag: 1.4, xp: 1,   proj: 0, crit: 0,   start: 'star',    body: '#f2eee6', belly: '#ffffff', earIn: '#ff9db8', hat: '#e58bb1', band: '#fff2b0', cape: '#7fb6dd' },
  cocoa: { name: 'ココア', desc: '茶猫：HP・攻撃が高い・遅い', cost: 150, rarity: 'R', hp: 40,  atk: 1.15, spd: .92,  mag: 1,   xp: 1,   proj: 0, crit: 0,   start: 'orbit',   body: '#6b4226', belly: '#8a5a33', earIn: '#ffb37c', hat: '#b3541e', band: '#ffe9a8', cape: '#7a2e2e' },
  sora:  { name: 'ソラ',   desc: '青猫：弾数+1・経験値◎・攻撃低め', cost: 200, rarity: 'R', hp: 0, atk: .9,   spd: 1,    mag: 1,   xp: 1.2, proj: 1, crit: 0,   start: 'star',    body: '#2b4a7a', belly: '#3a63a0', earIn: '#9fd8ff', hat: '#274b8f', band: '#8be9ff', cape: '#1e6f5c' },
  moca:  { name: 'モカ',   desc: 'ミルクティー猫：磁石◎・俊足・初期武器はリーフ', cost: 300, rarity: 'R', hp: -10, atk: 1,    spd: 1.06, mag: 1.55, xp: 1.05, proj: 0, crit: 0,   start: 'leaf',    body: '#d9b98c', belly: '#efdcbb', earIn: '#c98a5a', hat: '#8a6d3b', band: '#fff3c9', cape: '#5d8a4a' },
  polaris: { name: 'ポラリス', desc: '極地の案内猫：極光の羅針盤で全方位を守る・移動速度+8%', cost: 650, rarity: 'SR', hp: 5, atk: 1, spd: 1.08, mag: 1.13, xp: 1, proj: 0, crit: .02, start: 'compass', body: '#344384', belly: '#d6fff7', earIn: '#ed9dfa', hat: '#1e697b', band: '#9affe6', cape: '#7450cb' },
  hikari:{ name: 'ヒカリ', desc: '金猫：攻撃◎・落雷スタート・少し遅い', cost: 350, rarity: 'SR', hp: 10,  atk: 1.22, spd: .95,  mag: 1,   xp: 1,   proj: 0, crit: .03, start: 'bolt',    body: '#e8b93c', belly: '#f7dd8a', earIn: '#ff9d5c', hat: '#c22f4e', band: '#fff7cc', cape: '#8f1d3a' },
  yami:  { name: 'ヤミ',   desc: '闇猫：クリティカル◎・雷スタート・HP低め', cost: 400, rarity: 'SR', hp: -25, atk: 1.05, spd: 1.04, mag: .9,  xp: 1,   proj: 0, crit: .1,  start: 'thunder', body: '#241430', belly: '#3a2150', earIn: '#b06cff', hat: '#12081f', band: '#b06cff', cape: '#2c1052' },
  rin:   { name: 'リン',   desc: '銀猫：最速・アイスランス開始・磁石狭め', cost: 450, rarity: 'SR', hp: -10, atk: 1,    spd: 1.17, mag: .85, xp: 1.1, proj: 0, crit: .04, start: 'ice',     body: '#aebdd0', belly: '#d7e3f2', earIn: '#7fd4ff', hat: '#3d5a80', band: '#c9f2ff', cape: '#274b8f' },
  anzu:  { name: 'アンズ', desc: '杏色猫：ジェムの価値◎・ミサイル開始', cost: 500, rarity: 'SR', hp: 0,   atk: 1,    spd: 1.02, mag: 1,   xp: .95, proj: 0, crit: 0,   gemv: 1.35, start: 'missile', body: '#f0c08a', belly: '#ffe3c2', earIn: '#ff9d7a', hat: '#d2691e', band: '#ffe9a8', cape: '#b3541e' },
  goma:  { name: 'ゴマ',   desc: '灰猫：ノックバック特化・ウェーブ開始', cost: 600, rarity: 'SR', hp: 10,  atk: .95,  spd: 1,    mag: 1,   xp: 1,   proj: 0, crit: 0,   knock: 1.9, start: 'wave',   body: '#6e6e78', belly: '#9a9aa6', earIn: '#c9c9d4', hat: '#3a3f5c', band: '#ffd94d', cape: '#23233d' },
  mugi:  { name: 'ムギ',   desc: '麦色猫：ピンチ（HP3割未満）で火力1.5倍・炎開始', cost: 700, rarity: 'SR', hp: 10, atk: 1, spd: 1, mag: 1, xp: 1, proj: 0, crit: 0, berserk: 1, start: 'flame', body: '#d9a84e', belly: '#f2d492', earIn: '#c97b2f', hat: '#7a9a3d', band: '#fff3c9', cape: '#4a7a2e' },
  yukine:{ name: 'ユキネ', desc: '白長毛猫：自然回復◎・HP高め・遅い／使い魔開始', cost: 800, rarity: 'SR', hp: 30, atk: 1, spd: .9, mag: 1.1, xp: 1, proj: 0, crit: 0, regen: 1.3, start: 'familiar', body: '#eef2f7', belly: '#ffffff', earIn: '#a8d8ff', hat: '#5b7fa8', band: '#dff2ff', cape: '#3d5a80' },
  /* ── ガチャ限定SSR（ショップでは買えない） ── */
  seira: { name: 'セイラ', desc: '【SSR・ガチャ限定】星詠み猫：全武器CD-12%・クリ率+8%・クリダメ+50%・攻撃+15%', cost: 0, rarity: 'SSR', gacha: true, hp: 10, atk: 1.15, spd: 1.02, mag: 1, xp: 1, proj: 0, crit: .08, critd: .5, cdr: .88, start: 'thunder', body: '#2a1e4f', belly: '#453273', earIn: '#ffd94d', hat: '#ffd94d', band: '#7a5cff', cape: '#31205e' },
  astra: { name: 'アストラ', desc: '【SSR・ガチャ限定】星屑猫：ジェム価値×1.6・経験値+35%・攻撃+20%・磁石◎', cost: 0, rarity: 'SSR', gacha: true, hp: 0, atk: 1.2, spd: 1, mag: 1.3, xp: 1.35, proj: 0, crit: .03, gemv: 1.6, start: 'comet', body: '#e8dcff', belly: '#ffffff', earIn: '#ff9de2', hat: '#7a5cff', band: '#ffe94d', cape: '#5b3aa8' },
  /* ── 第5弾: 新キャラ14体（R×5／SR×5／SSR×2／UR×2）。入手はガチャのみ ── */
  chai:   { name: 'チャイ', desc: '【R】茶トラ猫：攻撃+8%・俊足', cost: 0, rarity: 'R', hp: 0, atk: 1.08, spd: 1.05, mag: 1, xp: 1, proj: 0, crit: .02, start: 'fan', body: '#e08a3c', belly: '#f7cf9a', earIn: '#ffb37c', hat: '#8a5a2e', band: '#ffe9a8', cape: '#a8542e' },
  sumi:   { name: 'スミ', desc: '【R】墨色猫：HP高め・重い一撃・遅い', cost: 0, rarity: 'R', hp: 25, atk: 1.05, spd: .94, mag: 1, xp: 1, proj: 0, crit: 0, knock: 1.25, start: 'wave', body: '#3a3a42', belly: '#55555f', earIn: '#9a9aa6', hat: '#23232e', band: '#c9c9d4', cape: '#17171f' },
  pudding:{ name: 'プリン', desc: '【R】黄色猫：経験値+15%・磁石やや広い', cost: 0, rarity: 'R', hp: -5, atk: .98, spd: 1.02, mag: 1.15, xp: 1.15, proj: 0, crit: 0, start: 'arrow', body: '#f2d06b', belly: '#fdf0b8', earIn: '#ff9d7a', hat: '#c9862e', band: '#fff7cc', cape: '#b3541e' },
  shio:   { name: 'シオ', desc: '【R】白灰猫：クリティカル+5%・氷の槍', cost: 0, rarity: 'R', hp: 0, atk: 1, spd: 1.03, mag: .95, xp: 1, proj: 0, crit: .05, start: 'ice', body: '#cfd6dd', belly: '#eef2f7', earIn: '#a8d8ff', hat: '#5b7fa8', band: '#dff2ff', cape: '#3d5a80' },
  maro:   { name: 'マロ', desc: '【R】栗色猫：ノックバック+40%・地雷使い', cost: 0, rarity: 'R', hp: 10, atk: 1.02, spd: 1, mag: 1, xp: 1, proj: 0, crit: 0, knock: 1.4, start: 'trap', body: '#8a5a2e', belly: '#b98a52', earIn: '#ffd9a8', hat: '#5d3a1a', band: '#ffe9a8', cape: '#4a7a2e' },
  sakura: { name: 'サクラ', desc: '【SR】桃色猫：自然回復+HP・使い魔の癒し手', cost: 0, rarity: 'SR', hp: 20, atk: 1, spd: 1, mag: 1.05, xp: 1.05, proj: 0, crit: 0, regen: .8, start: 'familiar', body: '#f7c8d8', belly: '#ffeef5', earIn: '#ff8fab', hat: '#e58bb1', band: '#ffffff', cape: '#c95d8a' },
  houji:  { name: 'ホウジ', desc: '【SR】焙じ茶猫：ピンチで火力1.5倍・攻撃+10%', cost: 0, rarity: 'SR', hp: 5, atk: 1.1, spd: 1, mag: 1, xp: 1, proj: 0, crit: .03, berserk: 1, start: 'flame', body: '#7a4a26', belly: '#a06a38', earIn: '#ffb37c', hat: '#4a2c12', band: '#ffd94d', cape: '#5d1f1f' },
  mint:   { name: 'ミント', desc: '【SR】若芽色猫：全武器CD-6%・クリ率+4%・雷の雨', cost: 0, rarity: 'SR', hp: 0, atk: 1.05, spd: 1.06, mag: 1, xp: 1, proj: 0, crit: .04, cdr: .94, start: 'rain', body: '#7fcfa8', belly: '#c9f2dd', earIn: '#4be07a', hat: '#2e7a52', band: '#dfffe9', cape: '#1e6f5c' },
  kinako: { name: 'キナコ', desc: '【SR】きなこ猫：ジェム価値×1.3・経験値+10%・ミサイル', cost: 0, rarity: 'SR', hp: 0, atk: 1, spd: 1, mag: 1.1, xp: 1.1, proj: 0, crit: 0, gemv: 1.3, start: 'missile', body: '#dcb96a', belly: '#f7e7b8', earIn: '#c9862e', hat: '#a8742c', band: '#fff3c9', cape: '#7a9a3d' },
  tsumugi:{ name: 'ツムギ', desc: '【SR】紫灰猫：弾数+1・磁石◎・ノヴァ使い', cost: 0, rarity: 'SR', hp: -10, atk: .95, spd: 1.02, mag: 1.2, xp: 1.05, proj: 1, crit: .02, start: 'nova', body: '#8d84a8', belly: '#bdb4d4', earIn: '#d9a6ff', hat: '#4a3f6e', band: '#e6d5ff', cape: '#31205e' },
  luna:   { name: 'ルーナ', desc: '【SSR・ガチャ限定】月詠み猫：全武器CD-10%・クリダメ+40%・攻撃+18%・月の鎌', cost: 0, rarity: 'SSR', gacha: true, hp: 10, atk: 1.18, spd: 1.03, mag: 1, xp: 1.05, proj: 0, crit: .06, critd: .4, cdr: .90, start: 'scythe', body: '#23234d', belly: '#3d3d75', earIn: '#b7a6ff', hat: '#ffd94d', band: '#23234d', cape: '#191938' },
  sol:    { name: 'ソル', desc: '【SSR・ガチャ限定】太陽猫：攻撃+25%・HP+30・ノックバック◎・落雷', cost: 0, rarity: 'SSR', gacha: true, hp: 30, atk: 1.25, spd: .98, mag: 1, xp: 1, proj: 0, crit: .04, knock: 1.5, start: 'bolt', body: '#f59e42', belly: '#ffd9a0', earIn: '#ff6b4a', hat: '#c22f2f', band: '#fff7cc', cape: '#8f1d1d' },
  celestia:{ name: 'セレスティア', desc: '【UR・ガチャ限定】星霊猫：攻撃+50%・全武器CD-18%・クリ率+15%・クリダメ+50%。UR専用武器「星屑の審判」で開幕', cost: 0, rarity: 'UR', gacha: true, hp: 25, atk: 1.5, spd: 1.04, mag: 1.1, xp: 1.1, proj: 0, crit: .15, critd: .5, cdr: .82, start: 'urjudge', body: '#f5f0ff', belly: '#ffffff', earIn: '#ff9de2', hat: '#ffd94d', band: '#ff7ad9', cape: '#7a5cff' },
  nebula: { name: 'ネビュラ', desc: '【UR・ガチャ限定】星雲猫：経験値+60%・ジェム価値×2.2・速度+12%・攻撃+30%。UR専用武器「星屑バラージ」で開幕', cost: 0, rarity: 'UR', gacha: true, hp: 0, atk: 1.3, spd: 1.12, mag: 1.35, xp: 1.6, proj: 0, crit: .05, gemv: 2.2, start: 'urbarrage', body: '#2c1450', belly: '#4a2a80', earIn: '#7df9ff', hat: '#12081f', band: '#7df9ff', cape: '#1a0b38' },
  /* ── 第6弾: 新キャラ2体（SR×1／SSR×1）。入手はガチャのみ ── */
  kaede:  { name: 'カエデ', desc: '【SR】紅葉猫：俊足+8%・クリ率+5%・攻撃+5%。重力場「グラビティヴォルテックス」で開幕', cost: 0, rarity: 'SR', hp: 0, atk: 1.05, spd: 1.08, mag: 1, xp: 1, proj: 0, crit: .05, start: 'vortex', body: '#c2512e', belly: '#e88a5c', earIn: '#ffd9a8', hat: '#7a2e1a', band: '#ffe9a8', cape: '#8f4a1d' },
  aurora: { name: 'オーロラ', desc: '【SSR・ガチャ限定】極光猫：全武器CD-8%・経験値+20%・攻撃+12%・磁石+15%。「プリズムビーム」で開幕', cost: 0, rarity: 'SSR', gacha: true, hp: 5, atk: 1.12, spd: 1.03, mag: 1.15, xp: 1.2, proj: 0, crit: .04, cdr: .92, start: 'beam', body: '#173d33', belly: '#2a6e5c', earIn: '#7dffce', hat: '#0f2a3d', band: '#a8ecff', cape: '#123a5c' },
  /* ── 第9弾: 新キャラ2体（SR×1／SSR×1）。入手はガチャのみ ── */
  hanami: { name: 'ハナミ', desc: '【SR・ガチャ限定】花見猫：攻撃+10%・速度+6%・クリ率+5%。「ブーメランリーフ」で開幕', cost: 0, rarity: 'SR', gacha: true, hp: 0, atk: 1.1, spd: 1.06, mag: 1, xp: 1, proj: 0, crit: .05, start: 'leaf', body: '#f2a7c3', belly: '#ffd9ec', earIn: '#ff8fb8', hat: '#c2517a', band: '#ffe9f2', cape: '#8f2e5c' },
  yozora: { name: 'ヨゾラ', desc: '【SSR・ガチャ限定】夜空猫：全武器CD-10%・経験値+25%・攻撃+15%・磁石+20%。「スターダストノヴァ」で開幕', cost: 0, rarity: 'SSR', gacha: true, hp: 10, atk: 1.15, spd: 1.02, mag: 1.2, xp: 1.25, proj: 0, crit: .04, cdr: .90, start: 'nova', body: '#1c1440', belly: '#2e2366', earIn: '#ffd94d', hat: '#0f0a2e', band: '#c9a6ff', cape: '#241a4f' },
  /* ── 第7弾: 家族モデルUR 3体（専用人型/モフモフ描画＋キャラ完全専用武器） ── */
  rua:    { name: 'るあ', desc: '【UR・ガチャ限定】黒髪ボブの美少女（猫耳）：攻撃+42%・全武器CD-16%・クリ率+12%・クリダメ+55%・速度+5%。専用武器「黒薔薇の棘雨」で開幕', cost: 0, rarity: 'UR', gacha: true, hp: 0, atk: 1.42, spd: 1.05, mag: 1, xp: 1, proj: 0, crit: .12, critd: .55, cdr: .84, start: 'thornrain', human: 'rua', body: '#1a1a22', belly: '#26262f', earIn: '#e58bb1', hat: '#17171f', band: '#e58bb1', cape: '#23232e' },
  taichi: { name: 'たいち', desc: '【UR・ガチャ限定】黒髪パーマの美男子（猫耳）：攻撃+38%・最大HP+60・速度+10%・ノックバック×1.6・自然回復◎。専用武器「黒雷の太刀」で開幕', cost: 0, rarity: 'UR', gacha: true, hp: 60, atk: 1.38, spd: 1.1, mag: 1, xp: 1, proj: 0, crit: 0, knock: 1.6, regen: .8, start: 'darkslash', human: 'taichi', body: '#1a1a22', belly: '#26262f', earIn: '#9db8d8', hat: '#101016', band: '#8a94a6', cape: '#14141c' },
  sui:    { name: 'すい', desc: '【UR・ガチャ限定】ラグドールの翠（白毛・青い目・モフモフ）：ジェム価値×2.0・経験値+50%・磁石×1.6・自然回復◎・速度+5%・攻撃+10%。専用武器「にくきゅうスタンプ」で開幕', cost: 0, rarity: 'UR', gacha: true, hp: 0, atk: 1.1, spd: 1.05, mag: 1.6, xp: 1.5, proj: 0, crit: 0, gemv: 2.0, regen: 1.5, start: 'pawstamp', fluffy: true, eye: '#3f9be0', point: '#b9c4d4', body: '#f7f4ee', belly: '#ffffff', earIn: '#ffc4d6', hat: '#8fa8c8', band: '#bcd8f5', cape: '#7d94b5' },
  /* ── 第10弾: 新キャラ3体（R×1／SR×1／SSR×1）。入手はガチャのみ ── */
  azuki:  { name: 'あずき', desc: '【R】小豆色の猫：磁石+30%・のんびり屋。「まほうのオーブ」で開幕', cost: 0, rarity: 'R', hp: 5, atk: 1, spd: .98, mag: 1.3, xp: 1, proj: 0, crit: 0, start: 'morb', body: '#8a4a3a', belly: '#c98a72', earIn: '#ffb37c', hat: '#6e2f2a', band: '#ffd9a8', cape: '#4a2e4e' },
  kohaku: { name: 'こはく', desc: '【SR】琥珀色の猫：経験値+15%・速度+5%。「ホーミングバタフライ」で開幕', cost: 0, rarity: 'SR', hp: 0, atk: 1.02, spd: 1.05, mag: 1, xp: 1.15, proj: 0, crit: .02, start: 'bfly', body: '#d9903f', belly: '#f7cf9a', earIn: '#ffe1a8', hat: '#a85f1e', band: '#fff3c9', cape: '#7a4a12' },
  rutile: { name: 'ルチル', desc: '【SSR・ガチャ限定】宝石の猫：攻撃+18%・クリ率+6%。「メテオシャワー」で開幕', cost: 0, rarity: 'SSR', gacha: true, hp: 0, atk: 1.18, spd: 1, mag: 1.05, xp: 1, proj: 0, crit: .06, start: 'mshower', body: '#e8cf7a', belly: '#fdf3cf', earIn: '#ff9d7a', hat: '#8a6d1e', band: '#fff7cc', cape: '#5d4a8a' },
  /* ── 第16弾: 新UR 2体（天使猫・悪魔猫、専用武器つき） ── */
  angel:  { name: 'セラフィア', desc: '【UR・ガチャ限定】天使猫（白＋金・光輪と羽）：攻撃+30%・全武器CD-12%・クリ率+8%・クリダメ+40%・自然回復。専用武器「ホーリーフェザー」で開幕', cost: 0, rarity: 'UR', gacha: true, hp: 20, atk: 1.3, spd: 1.05, mag: 1.1, xp: 1.1, proj: 0, crit: .08, critd: .4, cdr: .88, regen: .6, start: 'holyfeather', angel: true, eye: '#4db2ff', body: '#fdf6ec', belly: '#ffffff', earIn: '#ffd94d', hat: '#e8b93c', band: '#fff3c9', cape: '#f7e7bd' },
  devil:  { name: 'ルシフェル', desc: '【UR・ガチャ限定】悪魔猫（黒＋紫・角とコウモリ羽）：攻撃+45%・クリ率+12%・クリダメ+35%・ノックバック◎。専用武器「ヘルオーブ」で開幕', cost: 0, rarity: 'UR', gacha: true, hp: -10, atk: 1.45, spd: 1.06, mag: 1, xp: 1.05, proj: 0, crit: .12, critd: .35, knock: 1.2, start: 'hellorb', devil: true, eye: '#ff5c8a', body: '#241a33', belly: '#3a2a52', earIn: '#b06cff', hat: '#4a2a6e', band: '#8a5cff', cape: '#1c0f2e' },
  /* ── 第17弾: 新キャラ4体（R／SR／SSR／UR 各1体）。入手はガチャのみ ── */
  momo:   { name: 'モモ', desc: '【R】桃色猫：磁石+20%・経験値+10%・のんびり屋。「ムーンオービット」で開幕', cost: 0, rarity: 'R', hp: 5, atk: 1, spd: 1.02, mag: 1.2, xp: 1.1, proj: 0, crit: 0, start: 'orbit', body: '#f7b8c4', belly: '#ffeef2', earIn: '#ff8fab', hat: '#e58bb1', band: '#ffffff', cape: '#c95d8a' },
  ame:    { name: 'アメ', desc: '【SR】雨上がり猫：全武器CD-5%・磁石+15%・速度+4%・クリ率+3%。「フロストノヴァ」で開幕', cost: 0, rarity: 'SR', hp: 0, atk: 1.05, spd: 1.04, mag: 1.15, xp: 1.05, proj: 0, crit: .03, cdr: .95, start: 'frost', body: '#7fb6dd', belly: '#dff2ff', earIn: '#a8ecff', hat: '#3d5a80', band: '#7df9ff', cape: '#274b8f' },
  hotaru: { name: 'ホタル', desc: '【SSR・ガチャ限定】蛍猫：攻撃+16%・クリ率+7%・経験値+15%・磁石+10%。「ホーミングバタフライ」で開幕', cost: 0, rarity: 'SSR', gacha: true, hp: 5, atk: 1.16, spd: 1.02, mag: 1.1, xp: 1.15, proj: 0, crit: .07, start: 'bfly', eye: '#c6ff7d', body: '#1e4028', belly: '#2f5d3a', earIn: '#b8ff9d', hat: '#0f2a18', band: '#d8ffb0', cape: '#173d1e' },
  tamamo: { name: 'タマモ', desc: '【UR・ガチャ限定】九尾の妖狐猫（白＋紫・九尾と神楽鈴）：攻撃+42%・全武器CD-14%・クリ率+10%・クリダメ+45%・経験値+15%。専用武器「神楽の鈴」で開幕', cost: 0, rarity: 'UR', gacha: true, hp: 15, atk: 1.42, spd: 1.05, mag: 1.15, xp: 1.15, proj: 0, crit: .10, critd: .45, cdr: .86, start: 'kagura', fox: true, eye: '#b06cff', body: '#f5efff', belly: '#ffffff', earIn: '#c9a6ff', hat: '#7a3aa8', band: '#ffd94d', cape: '#5b2a8f' }
};
/* ── 恒久アップグレード（ショップ） ── */
const UPGRADES = {
  atk:  { name: 'こうげきアップ', icon: '⚔️', max: 5, costs: [20, 35, 55, 80, 110],  desc: '攻撃力 +5% / 段階' },
  hp:   { name: 'たいりょくアップ', icon: '❤️', max: 5, costs: [20, 35, 55, 80, 110],  desc: '最大HP +10 / 段階' },
  spd:  { name: 'スピードアップ', icon: '👟', max: 8, costs: [20, 35, 55, 80, 110, 150, 200, 260],  desc: '移動速度 +3% / 段階' },
  mag:  { name: 'マグネットアップ', icon: '🧲', max: 5, costs: [20, 35, 55, 80, 110],  desc: '磁石範囲 +20% / 段階' },
  xp:   { name: 'けいけんアップ', icon: '🍀', max: 5, costs: [25, 40, 60, 85, 120],  desc: '経験値 +10% / 段階' },
  bell: { name: '復活の鈴', icon: '🔔', max: 2, costs: [150, 300], desc: 'ラン中、倒れてもHP50%で自動復活（段階ごとに+1回）' },
  crit: { name: 'クリティカルアップ', icon: '🔍', max: 5, costs: [30, 50, 75, 105, 140], desc: 'クリティカル率 +3% / 段階' },
  startxp: { name: 'スタートダッシュ', icon: '🌟', max: 3, costs: [40, 70, 110], desc: 'ラン開始直後から経験値 +10 / 段階（序盤が速い）' },
  blessing: { name: '星の加護', icon: '🌟', max: 10, costs: [2000, 3000, 4500, 6500, 9000, 12000, 16000, 21000, 27000, 34000], desc: '攻撃力 +2% / 段階（星の加護。全10段階で総額⭐135,000）' },
  /* ── 第17弾: かけらの新しい消費先5ライン（合計⭐86,300の受け皿）。いずれも星の継承（転生）で
     他の強化と同様にリセットされる。価格は「通常月の収入（数万⭐）では一気に買えず、
     貯めた分で少しずつ進む」水準に設定（最安ライン全段でも⭐13,800〜） ── */
  gemup:    { name: '星屑あつめ', icon: '💰', max: 5, costs: [1000, 2000, 3500, 5500, 8500], desc: 'ほしのかけらの獲得 +5% / 段階（精算時に乗算。全5段階で総額⭐20,500）' },
  xpring:   { name: '経験の指輪', icon: '💍', max: 5, costs: [800, 1500, 2600, 4200, 6500], desc: '経験値 +6% / 段階（けいけんアップと乗算。全5段階で総額⭐15,600）' },
  mag2:     { name: '星屑マグネット', icon: '🧲', max: 5, costs: [700, 1300, 2300, 3700, 5800], desc: '磁石範囲 +12% / 段階（マグネットアップと乗算。全5段階で総額⭐13,800）' },
  startgem: { name: '星屑ポケット', icon: '👝', max: 4, costs: [1200, 2400, 4200, 6800], desc: 'ラン精算時にジェム +25 / 段階をボーナス加算（全4段階で総額⭐14,600）' },
  guard2:   { name: '星屑の鎧', icon: '🛡️', max: 5, costs: [1200, 2200, 3600, 5800, 9000], desc: '受けるダメージ -3% / 段階（長時間モードのお供に。全5段階で総額⭐21,800）' },
  /* ── 第18弾: レベルアップ選択の「再抽選」「スキップ」はショップ強化で解放する仕様に変更。
     未購入（Lv0）では使えず、段階ごとに 1プレイあたりの使用回数が +1（最大2回）。
     他の全ラインと同様、星の継承（転生）でリセットされる。
     価格: 第17弾ラインの価格帯（1段階⭐700〜9,000）に合わせ、機能解放系として
     Lv1=⭐1,500／Lv2=⭐4,000（各ライン総額⭐5,500、2ライン合計⭐11,000）に設定 ── */
  reroll:   { name: '再抽選', icon: '🔀', max: 2, costs: [1500, 4000], desc: 'レベルアップ選択の「🔀 再抽選」が使える回数 +1 / 段階（1プレイあたり。未購入では使えません）' },
  skipop:   { name: 'スキップ', icon: '⏭', max: 2, costs: [1500, 4000], desc: 'レベルアップ選択の「⏭ スキップ」が使える回数 +1 / 段階（1プレイあたり。未購入では使えません）' }
};
/* ── 実績（get() は現在の進捗値を返す。達成で claim すると報酬のかけら） ── */
const ACHIEVEMENTS = {
  firstkill:  { name: 'はじめての撃破', desc: '敵を1体倒す', reward: 50, target: 1, get: () => meta.stats.kills },
  kills1k:    { name: '千体斬り', desc: '累計1,000体撃破', reward: 300, target: 1000, get: () => meta.stats.kills },
  kills10k:   { name: '万体斬り', desc: '累計10,000体撃破', reward: 1000, target: 10000, get: () => meta.stats.kills },
  kills50k:   { name: '星屑の死神', desc: '累計50,000体撃破', reward: 2500, target: 50000, get: () => meta.stats.kills },
  cleargrass: { name: '草原の夜明け', desc: '星空の草原をクリア', reward: 200, target: 1, get: () => meta.stageClears.includes('grass') ? 1 : 0 },
  clearbeach: { name: '夕日の勝者', desc: '夕焼けビーチをクリア', reward: 300, target: 1, get: () => meta.stageClears.includes('beach') ? 1 : 0 },
  clearbamboo:{ name: '霧を抜けて', desc: '霧の竹林神社をクリア', reward: 400, target: 1, get: () => meta.stageClears.includes('bamboo') ? 1 : 0 },
  clearvolcano:{ name: '灼熱の征服者', desc: '火山の遺跡をクリア', reward: 500, target: 1, get: () => meta.stageClears.includes('volcano') ? 1 : 0 },
  clearsnow:  { name: '吹雪の勇者', desc: 'ゆきの雪原をクリア', reward: 600, target: 1, get: () => meta.stageClears.includes('snow') ? 1 : 0 },
  clearvoid:  { name: '虚空の覇者', desc: 'ほしくずの虚空をクリア', reward: 800, target: 1, get: () => meta.stageClears.includes('void') ? 1 : 0 },
  clearsakura:{ name: '桜の覇者', desc: '桜の宵宮をクリア', reward: 1000, target: 1, get: () => meta.stageClears.includes('sakura') ? 1 : 0 },
  clearaurora: { name: '極夜の水先案内人', desc: '極光の星海をクリア', reward: 1500, target: 1, get: () => meta.stageClears.includes('aurora') ? 1 : 0 },
  cleartenku: { name: '天宮の覇者', desc: '星屑の天宮をクリア', reward: 1200, target: 1, get: () => meta.stageClears.includes('tenku') ? 1 : 0 },
  clearall:   { name: '八つの軌跡', desc: '8ステージをクリア', reward: 1500, target: 8, get: () => meta.stageClears.length },
  evofirst:   { name: '進化の目覚め', desc: '武器を初めて進化させる', reward: 300, target: 1, get: () => meta.stats.evos },
  evo10:      { name: '進化マスター', desc: '武器を10回進化させる', reward: 1000, target: 10, get: () => meta.stats.evos },
  level20:    { name: 'レベル20到達', desc: '1ランでレベル20に到達', reward: 300, target: 20, get: () => meta.stats.bestLevel },
  level30:    { name: 'レベル30到達', desc: '1ランでレベル30に到達', reward: 800, target: 30, get: () => meta.stats.bestLevel },
  endless15:  { name: 'エンドレス15分', desc: 'エンドレスで15分生存', reward: 500, target: 900, fmt: 'time', get: () => meta.stats.endlessBest },
  endless20:  { name: 'エンドレス20分', desc: 'エンドレスで20分生存', reward: 1200, target: 1200, fmt: 'time', get: () => meta.stats.endlessBest },
  coopclear:  { name: '協力の絆', desc: '協力プレイでクリア', reward: 400, target: 1, get: () => meta.stats.coopClears },
  allchars:   { name: 'みんな集合！', desc: 'キャラを全て解放', reward: 1000, target: 44, get: () => meta.unlocked.length },
  shards1k:   { name: 'かけらコレクター', desc: 'ほしのかけら累計1,000獲得', reward: 500, target: 1000, get: () => meta.stats.shardsEarned },
  shards10k:  { name: 'かけらマスター', desc: 'ほしのかけら累計10,000獲得', reward: 2000, target: 10000, get: () => meta.stats.shardsEarned },
  gems10k:    { name: 'ジェムハンター', desc: 'ジェム累計10,000個収集', reward: 600, target: 10000, get: () => meta.stats.gems },
  boss50:     { name: 'ボスハンター', desc: 'ボス・中ボス累計50体撃破', reward: 800, target: 50, get: () => meta.stats.bossKills },
  runs50:     { name: 'ベテランまじょねこ', desc: '50回プレイ', reward: 600, target: 50, get: () => meta.stats.runs },
  /* ── 第10弾: 実績3件追加 ── */
  evo25:      { name: '進化の錬金術師', desc: '武器を累計25回進化させる', reward: 1500, target: 25, get: () => meta.stats.evos },
  gems50k:    { name: 'ジェムマスター', desc: 'ジェム累計50,000個収集', reward: 1200, target: 50000, get: () => meta.stats.gems },
  playtime2h: { name: '歴戦のまじょねこ', desc: '累計プレイ時間2時間', reward: 1000, target: 7200, fmt: 'time', get: () => meta.stats.playTime }
};
/* ── 称号（実績の達成件数で解放。ゲームプレイ効果なし） ── */
const TITLES = {
  rookie:     { name: '見習いまじょねこ', need: 0 },
  hunter:     { name: '夜の狩人', need: 4 },
  starseeker: { name: '星屑ハンター', need: 8 },
  moonhero:   { name: '月夜の勇者', need: 12 },
  starlord:   { name: '星屑の覇者', need: 16 },
  legend:     { name: '伝説のまじょねこ', need: 20 }
};
/* ── デイリーミッション（日付シードで毎日3件を決定） ── */
/* 第8弾: 報酬を現行経済（ガチャ単発⭐1,000）に合わせて再設計。
   tier1=⭐200（かんたん）／tier2=⭐350（ふつう）／tier3=⭐600（むずかしい）。
   毎日「各tierから1件ずつ」選ばれるので、3件の合計は毎日ちょうど⭐1,150 になる */
const MISSION_TIER_REWARD = { 1: 200, 2: 350, 3: 600 };
const MISSION_TIER_NAME = { 1: 'かんたん', 2: 'ふつう', 3: 'むずかしい' };
const MISSIONS = {
  kills300:  { name: '敵を300体倒す', stat: 'kills', target: 300, tier: 1, reward: 200 },
  gems400:   { name: 'ジェムを400個集める', stat: 'gems', target: 400, tier: 1, reward: 200 },
  survive300:{ name: '1ランで5分生き残る', stat: 'time', target: 300, tier: 1, reward: 200 },
  level12:   { name: 'レベル12に到達する', stat: 'level', target: 12, tier: 1, reward: 200 },
  kills800:  { name: '敵を800体倒す', stat: 'kills', target: 800, tier: 2, reward: 350 },
  level15:   { name: 'レベル15に到達する', stat: 'level', target: 15, tier: 2, reward: 350 },
  boss2:     { name: 'ボス・中ボスを2体倒す', stat: 'boss', target: 2, tier: 2, reward: 350 },
  chest2:    { name: '宝箱を2個開ける', stat: 'chest', target: 2, tier: 2, reward: 350 },
  kills1200: { name: '敵を1,200体倒す', stat: 'kills', target: 1200, tier: 2, reward: 350 },
  gems1200:  { name: 'ジェムを1200個集める', stat: 'gems', target: 1200, tier: 3, reward: 600 },
  survive480:{ name: '1ランで8分生き残る', stat: 'time', target: 480, tier: 3, reward: 600 },
  level22:   { name: 'レベル22に到達する', stat: 'level', target: 22, tier: 3, reward: 600 },
  evo1:      { name: '武器を1回進化させる', stat: 'evo', target: 1, tier: 3, reward: 600 },
  boss4:     { name: 'ボス・中ボスを4体倒す', stat: 'boss', target: 4, tier: 3, reward: 600 }
};
function dailyKeyStr(d){
  d = d || new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function hashStr(s){ let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function missionsForDate(key){
  let seed = hashStr('majoneko-daily-' + key);
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
  /* 第8弾: tierごとに1件ずつ選出（合計報酬は毎日⭐1,150で一定） */
  const out = [];
  for (const tier of [1, 2, 3]) {
    const ids = Object.keys(MISSIONS).filter(id => MISSIONS[id].tier === tier);
    if (ids.length) out.push(ids[next() % ids.length]);
  }
  return out;
}
function ensureDaily(){
  const key = dailyKeyStr();
  if (!meta.daily || meta.daily.date !== key || !Array.isArray(meta.daily.ids) || !meta.daily.ids.length) {
    meta.daily = { date: key, ids: missionsForDate(key), prog: {}, claimed: [] };
    saveMeta();
  }
  return meta.daily;
}
function addDailyProg(stat, n){
  const d = ensureDaily();
  let changed = false;
  for (const id of d.ids) {
    const ms = MISSIONS[id];
    if (!ms || ms.stat !== stat || d.claimed.includes(id)) continue;
    const cur = d.prog[id] || 0;
    if (cur >= ms.target) continue;
    d.prog[id] = Math.min(ms.target, cur + n);
    changed = true;
  }
  if (changed) metaDirty = true;
}
/* time / level 系は「その日の最大値」で進捗を更新する */
function checkDailyMarks(){
  const d = ensureDaily();
  for (const id of d.ids) {
    const ms = MISSIONS[id];
    if (!ms || d.claimed.includes(id)) continue;
    if (ms.stat === 'time') d.prog[id] = Math.max(d.prog[id] || 0, Math.min(ms.target, Math.floor(S.time)));
    else if (ms.stat === 'level') d.prog[id] = Math.max(d.prog[id] || 0, Math.min(ms.target, P.level));
  }
}
function achDone(id){ const a = ACHIEVEMENTS[id]; return !!a && a.get() >= a.target; }
function achCount(){ return Object.keys(ACHIEVEMENTS).filter(id => achDone(id)).length; }
function claimAch(id){
  if (!achDone(id) || meta.achClaimed.includes(id)) return false;
  meta.achClaimed.push(id);
  meta.shards += ACHIEVEMENTS[id].reward;
  meta.stats.shardsEarned += ACHIEVEMENTS[id].reward; /* 意見対応: 残高＝累計獲得−累計消費 を常に一致させる */
  saveMeta();
  renderAch(); renderTitleMeta();
  return true;
}
function claimDaily(id){
  const d = ensureDaily();
  const ms = MISSIONS[id];
  if (!ms || !d.ids.includes(id) || d.claimed.includes(id) || (d.prog[id] || 0) < ms.target) return false;
  d.claimed.push(id);
  meta.shards += ms.reward;
  meta.stats.shardsEarned += ms.reward; /* 意見対応: 残高＝累計獲得−累計消費 を常に一致させる */
  saveMeta();
  renderAch(); renderTitleMeta();
  return true;
}
/* ── 第8弾: 報酬の一括受け取り ── */
function claimableRewards(){
  let total = 0, count = 0;
  for (const id in ACHIEVEMENTS) {
    if (achDone(id) && !meta.achClaimed.includes(id)) { total += ACHIEVEMENTS[id].reward; count++; }
  }
  const d = ensureDaily();
  for (const id of d.ids) {
    const ms = MISSIONS[id];
    if (ms && !d.claimed.includes(id) && (d.prog[id] || 0) >= ms.target) { total += ms.reward; count++; }
  }
  return { total, count };
}
function claimAllRewards(){
  ensureDaily();
  let total = 0, count = 0;
  for (const id in ACHIEVEMENTS) {
    if (achDone(id) && !meta.achClaimed.includes(id)) { meta.achClaimed.push(id); total += ACHIEVEMENTS[id].reward; count++; }
  }
  const d = ensureDaily();
  for (const id of d.ids) {
    const ms = MISSIONS[id];
    if (ms && !d.claimed.includes(id) && (d.prog[id] || 0) >= ms.target) { d.claimed.push(id); total += ms.reward; count++; }
  }
  if (count > 0) { meta.shards += total; meta.stats.shardsEarned += total; saveMeta(); } /* 意見対応: 累計獲得にも加算（残高との不整合防止） */
  renderAch(); renderTitleMeta();
  return { total, count };
}
/* ── 第8弾: 天井までの残り連数（内部カウンタの定義と一致させる）
   gachaPity = 「SSRが出ていない連続連数」。90に達した次の1回が確定枠なので、
   「あと N 連」= その N 連目で必ず確定が出る、という意味で N = 91 - pity とする ── */
function gachaPityLeft(){
  /* お詫び補填期間中は緩和後の実効天井で残り連数を出す（最低1＝次の1回で確定） */
  const p = gachaPityAt();
  return { ssr: Math.max(1, p.ssr + 1 - meta.gachaPity), ur: Math.max(1, p.ur + 1 - meta.gachaPityUR) };
}
function selectTitle(id){
  if (!TITLES[id] || achCount() < TITLES[id].need) return false;
  meta.title = id;
  saveMeta();
  renderTitleMeta();
  return true;
}

/* ── ステージ定義（出現テーブルは [敵, 重み] の時間帯別3フェーズ） ── */
const STAGE_ORDER = ['grass', 'beach', 'bamboo', 'volcano', 'snow', 'void', 'sakura', 'tenku', 'aurora'];
// Keep the original eight-stage rebirth requirement for existing progress.
const REBIRTH_STAGES = STAGE_ORDER.slice(0, 8);
const STAGES = {
  grass:   { name: '星空の草原', icon: '🌌', desc: '月夜の草原。はじまりの場所', mul: 1, shard: 1,
             bossName: 'よるのぬし', miniName: 'かげのきりさき', bossArt: 'owl',
             pal: { top: '#0a1030', mid: '#0d1a3a', bot: '#10261f', deco: 'grass', decoCol: 'rgba(46,110,80,.55)', flower1: '#ffb3ec', flower2: '#a8c8ff', patch: 'rgba(4,10,24,.16)', sky: 'moon', skyCol: '#fdf3c4' },
             pool: [ [['mouse', 1]],
                     [['mouse', .55], ['slime', .25], ['bat', .2]],
                     [['mouse', .3], ['bat', .22], ['slime', .18], ['shroom', .18], ['ghost', .12], ['bee', .12]] ] },
  beach:   { name: '夕焼けビーチ', icon: '🌅', desc: '夕日の砂浜。カニとクラゲの大行進', mul: 1.35, shard: 1.3,
             bossName: 'うみのおおぬし', miniName: 'おおやどかり', bossArt: 'crab',
             pal: { top: '#3a1030', mid: '#7a2d4a', bot: '#8a5a33', deco: 'sand', decoCol: 'rgba(255,220,160,.5)', flower1: '#ffffff', flower2: '#ffd9a0', patch: 'rgba(60,20,10,.14)', sky: 'sun', skyCol: '#ffb37c' },
             pool: [ [['crab', 1]],
                     [['crab', .5], ['slime', .25], ['jelly', .25], ['frog', .15]],
                     [['crab', .3], ['jelly', .24], ['bat', .16], ['slime', .12], ['shell', .18], ['frog', .14]] ] },
  bamboo:  { name: '霧の竹林神社', icon: '🎋', desc: '霧深い竹林。提灯のあかりに誘われる', mul: 1.75, shard: 1.6,
             bossName: 'もりのおおぬし', miniName: 'ぬえのつかい', bossArt: 'lantern',
             pal: { top: '#0a2018', mid: '#0f3324', bot: '#12331a', deco: 'bamboo', decoCol: 'rgba(80,180,110,.4)', flower1: '#ffe9a8', flower2: '#bfe9c9', patch: 'rgba(210,255,230,.05)', sky: 'mistmoon', skyCol: '#e8f5d8' },
             pool: [ [['kappa', 1]],
                     [['kappa', .5], ['lantern', .25], ['crow', .25]],
                     [['kappa', .28], ['lantern', .24], ['crow', .2], ['ghost', .16], ['shroom', .12], ['ameba', .14], ['frog', .1]] ] },
  volcano: { name: '火山の遺跡', icon: '🌋', desc: '灼熱の遺跡。最強の影がうごめく', mul: 2.2, shard: 2,
             bossName: 'ほのおのおおぬし', miniName: 'ようがんの番人', bossArt: 'golem',
             pal: { top: '#1c0505', mid: '#330d0a', bot: '#170a06', deco: 'lava', decoCol: 'rgba(255,110,40,.55)', flower1: '#ff9d5c', flower2: '#ff5d3d', patch: 'rgba(0,0,0,.3)', sky: 'redmoon', skyCol: '#ff6b4a' },
             pool: [ [['imp', .6], ['magma', .4]],
                     [['imp', .35], ['magma', .35], ['bat', .15], ['golem', .15]],
                     [['imp', .24], ['magma', .26], ['golem', .22], ['ghost', .16], ['crow', .12], ['armor', .14]] ] },
  snow:    { name: 'ゆきの雪原', icon: '❄️', desc: '吹雪の雪原。こおりの獣が牙をむく', mul: 2.6, shard: 2.4,
             bossName: 'ゆきのおおぬし', miniName: 'こおりの番人', bossArt: 'snowman',
             pal: { top: '#13253e', mid: '#274b63', bot: '#7fa8bf', deco: 'snow', decoCol: 'rgba(230,245,255,.6)', flower1: '#ffffff', flower2: '#bfe6ff', patch: 'rgba(255,255,255,.1)', sky: 'moon', skyCol: '#eaf6ff' },
             pool: [ [['penguin', 1]],
                     [['penguin', .5], ['icefox', .3], ['snowman', .2]],
                     [['penguin', .26], ['icefox', .24], ['snowman', .24], ['bat', .12], ['ghost', .14], ['armor', .12]] ] },
  void:    { name: 'ほしくずの虚空', icon: '🌠', desc: '星屑の虚空。星の果ての試練', mul: 3.2, shard: 3,
             bossName: 'こくうのおおぬし', miniName: 'ほしくずの守護者', bossArt: 'void',
             pal: { top: '#05030f', mid: '#0d0621', bot: '#1a0b38', deco: 'void', decoCol: 'rgba(160,120,255,.5)', flower1: '#ffd94d', flower2: '#c9a6ff', patch: 'rgba(120,80,255,.08)', sky: 'planet', skyCol: '#c9a6ff' },
             pool: [ [['starbit', 1]],
                     [['starbit', .45], ['wraith', .3], ['meteor', .25], ['ameba', .15]],
                     [['starbit', .3], ['wraith', .26], ['meteor', .24], ['crow', .1], ['imp', .1], ['ameba', .14]] ] },
  /* ── 第9弾: 新ステージ「桜の宵宮」（虚空クリアで解放。最難・かけら×3.6） ── */
  sakura:  { name: '桜の宵宮', icon: '🌸', desc: '桜舞う宵の宮。花びらと影の祝祭', mul: 3.8, shard: 3.6,
             bossName: 'さくらのおおぬし', miniName: 'はなのまもりびと', bossArt: 'lantern',
             pal: { top: '#2a0f2e', mid: '#4a1a3a', bot: '#1c1024', deco: 'grass', decoCol: 'rgba(255,170,210,.5)', flower1: '#ffd9ec', flower2: '#ffb3d9', patch: 'rgba(255,180,220,.08)', sky: 'moon', skyCol: '#ffe3f2' },
             pool: [ [['shroom', 1]],
                     [['shroom', .4], ['ghost', .3], ['lantern', .3]],
                     [['shroom', .24], ['ghost', .22], ['lantern', .2], ['crow', .14], ['bat', .1], ['ameba', .1]] ] },
  /* ── 第17弾: 新ステージ「星屑の天宮」（桜の宵宮クリアで解放。最難・かけら×4.4） ── */
  tenku:   { name: '星屑の天宮', icon: '🏛️', desc: '雲の上の星屑神殿。天使の星屑と古の守護者が待つ', mul: 4.6, shard: 4.4,
             bossName: 'てんくうのおおぬし', miniName: 'てんくうの守護者', bossArt: 'void',
             pal: { top: '#170f33', mid: '#38235f', bot: '#1d1436', deco: 'void', decoCol: 'rgba(255,217,77,.45)', flower1: '#ffe9a8', flower2: '#c9a6ff', patch: 'rgba(255,217,77,.07)', sky: 'planet', skyCol: '#ffd94d' },
             pool: [ [['tenbit', 1]],
                     [['tenbit', .45], ['starbit', .3], ['wraith', .25]],
                     [['tenbit', .26], ['starbit', .22], ['wraith', .2], ['armor', .14], ['meteor', .1], ['golem', .08]] ] },
  aurora:  { name: '極光の星海', icon: '🌌', desc: '凍った海に星が降る。氷狐の突進と流星をすり抜けよう', mul: 5.45, shard: 5.3,
             bossName: '極夜の白翼', miniName: '凍星の番人', bossArt: 'owl',
             pal: { top: '#081633', mid: '#17415a', bot: '#0c2342', deco: 'snow', decoCol: 'rgba(64,224,213,.36)', flower1: '#95ffeb', flower2: '#bcacff', patch: 'rgba(70,195,206,.1)', sky: 'planet', skyCol: '#59ffe1', aurora: true },
             pool: [ [['icefox', .46], ['starbit', .54]],
                     [['icefox', .32], ['wraith', .23], ['jelly', .22], ['meteor', .23]],
                     [['icefox', .2], ['tenbit', .17], ['armor', .14], ['meteor', .2], ['wraith', .16], ['snowman', .13]] ] }
};
function stageDef(){ return STAGES[S.stage] || STAGES.grass; }
function stageUnlocked(id){
  const i = STAGE_ORDER.indexOf(id);
  if (i <= 0) return true;
  return meta.stageClears.includes(STAGE_ORDER[i - 1]);
}

/* ── 難易度階梯（第4弾＋第5弾でアビス追加）: ノーマル／ハード／ヘル／アビス。前難易度クリアで次が解放 ── */
const DIFF_ORDER = ['normal', 'hard', 'hell', 'abyss'];
/* ── 第19弾: 難易度の大強化（ノーマルは完全に従来どおり）。
   ハード以上は「難易度倍率（ステージ1基準）× ステージ進行係数（ステージindexの冪）」で決まる。
   後ろのステージほど同じ難易度でも別格に強くなり、継承・ショップ・限界突破の重要性が上がる設計。
   hp/dmg/shard はステージ1（草原）での値、sHp/sDmg/sShard はステージが1つ進むごとの倍率。
   ノーマルは全ステージで係数1（＝従来値と完全一致）を保証する ── */
const DIFFS = {
  normal: { name: 'ノーマル', icon: '🌱', hp: 1,   dmg: 1,   shard: 1,   sHp: 1,    sDmg: 1,    sShard: 1 },
  hard:   { name: 'ハード',   icon: '🔥', hp: 12,  dmg: 2.6, shard: 2.4, sHp: 1.30, sDmg: 1.16, sShard: 1.08 },
  hell:   { name: 'ヘル',     icon: '💀', hp: 32,  dmg: 5.5, shard: 4.2, sHp: 1.38, sDmg: 1.20, sShard: 1.10 },
  abyss:  { name: 'アビス',   icon: '🕳️', hp: 85,  dmg: 11,  shard: 7.0, sHp: 1.46, sDmg: 1.24, sShard: 1.12 }
};
/* 指定ステージ×難易度の実効倍率 {name, icon, hp, dmg, shard} を返す */
function diffAt(stageId, d){
  const dd = DIFFS[d] || DIFFS.normal;
  const idx = Math.max(0, STAGE_ORDER.indexOf(stageId));
  if (idx === 0 || !dd.sHp || dd.sHp === 1) return { name: dd.name, icon: dd.icon, hp: dd.hp, dmg: dd.dmg, shard: dd.shard };
  return {
    name: dd.name, icon: dd.icon,
    hp: dd.hp * Math.pow(dd.sHp, idx),
    dmg: dd.dmg * Math.pow(dd.sDmg, idx),
    shard: dd.shard * Math.pow(dd.sShard, idx)
  };
}
function diffDef(){ return diffAt(S.stage, S.difficulty); }
/* ── 第17弾: 制限時間モード（10分／20分／30分）。クリア条件はその時間まで生存。
   敵の強さ・湧きは分ベースのカーブをそのまま延長し、「クリア後の加速（従来の600秒超）」は
   選択モードのクリア時刻を起点に読み替える。かけら倍率とクリアボーナスは時間比（×1/×2/×3）。
   難易度（ハード/ヘル/アビス）とは独立に併用できる。ベスト記録はモード別キーで分離する ── */
const TIME_MODES = {
  600:  { sec: 600,  name: '10分', shard: 1, bonus: 50 },
  1200: { sec: 1200, name: '20分', shard: 2, bonus: 100 },
  1800: { sec: 1800, name: '30分', shard: 3, bonus: 150 }
};
const TIME_MODE_ORDER = [600, 1200, 1800];
function timeModeDef(){ return TIME_MODES[S.timeMode] || TIME_MODES[600]; }
function clearTime(){ return timeModeDef().sec; }
function diffCleared(stageId, d){
  if (((meta.diffClears || {})[stageId] || []).includes(d)) return true;
  if (d === 'normal') return meta.stageClears.includes(stageId); // 移行前の記録・直接書換えにも追随
  return false;
}
function diffUnlocked(stageId, d){
  if (!stageUnlocked(stageId)) return false;
  const i = DIFF_ORDER.indexOf(d);
  if (i <= 0) return true;
  return diffCleared(stageId, DIFF_ORDER[i - 1]);
}
/* 現在の選択ステージで有効な難易度（未解放なら解放済みの最上位に落とす） */
function curDiff(){
  const stageId = STAGES[meta.stageSel] ? meta.stageSel : 'grass';
  let d = DIFFS[meta.diff] ? meta.diff : 'normal';
  while (!diffUnlocked(stageId, d) && d !== 'normal') d = DIFF_ORDER[DIFF_ORDER.indexOf(d) - 1];
  return d;
}
/* ── 転生「星の継承」（第4弾）: 継承Lvごとに与ダメ+3%・かけら獲得+5%（上限Lv20） ── */
const INHERIT_MAX = 20;
function inheritDmgMul(){ return 1 + .03 * Math.max(0, Math.min(INHERIT_MAX, meta.inherit | 0)); }
function inheritShardMul(){ return 1 + .05 * Math.max(0, Math.min(INHERIT_MAX, meta.inherit | 0)); }
function rebirthEligible(){
  const hellAny = STAGE_ORDER.some(s => diffCleared(s, 'hell'));
  const allNormal = REBIRTH_STAGES.every(s => meta.stageClears.includes(s));
  return hellAny || allNormal;
}
/* 第18弾: 転生は「条件を新たに達成するたびに1回だけ」。クリア記録（保持される）ではなく
   転生権フラグ（meta.rebirthReady）で判定する。権は saveBest のクリア記録時に、
   前回転生以降の実績（rbHell / rbStages）が条件を満たすと付与され、転生で消費される */
function canRebirth(){ return !!meta.rebirthReady && (meta.inherit | 0) < INHERIT_MAX; }
function doRebirth(){
  if (!canRebirth()) return false;
  meta.upgrades = {};       // メタショップの強化段階（星の加護を含む）を全リセット
  meta.stats.shardsSpent += meta.shards; // 意見対応: 転生で失う残高は消費側に寄せ、残高＝獲得−消費 を保つ
  meta.shards = 0;          // 所持かけらも0に
  meta.inherit = (meta.inherit | 0) + 1;
  meta.rebirthReady = false; // 転生権を消費
  meta.rbHell = false; meta.rbStages = []; // 次回の転生には条件の再達成が必要
  saveMeta();
  updateShardUI(); // 第11弾: 転生リセットの直後に残高表示を同期
  return true;
}

/* ── メタ進行の保存 ── */
const META_KEY = 'majoneko_survivors_meta';
const COOP_BEST_KEY = 'majoneko_survivors_best_coop';
let meta = loadMeta();
function loadMeta(){
  let m = null;
  try { m = JSON.parse(localStorage.getItem(META_KEY) || 'null'); } catch (e) {}
  if (!m || typeof m !== 'object') m = {};
  const st = (m.stats && typeof m.stats === 'object') ? m.stats : {};
  const dy = (m.daily && typeof m.daily === 'object') ? m.daily : {};
  // Preserve inherited levels, currency and the player's existing rebirth progress.
  // prestigeResetV1 stays true in the normalized save for older clients.
  const nonnegative = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
  /* 第18弾: 転生権（rebirthReady）の移行判定。旧セーブにはフィールドが無いため、
     現在のクリア記録で条件を満たしていれば「1回分は転生できる」状態で開始する */
  const migDc = (m.diffClears && typeof m.diffClears === 'object') ? m.diffClears : {};
  const migSc = Array.isArray(m.stageClears) ? m.stageClears.filter(s => STAGES[s]) : [];
  const migReady = STAGE_ORDER.some(s => Array.isArray(migDc[s]) && migDc[s].includes('hell'))
    || REBIRTH_STAGES.every(s => migSc.includes(s));
  const out = {
    shards: nonnegative(m.shards),
    upgrades: (m.upgrades && typeof m.upgrades === 'object') ? m.upgrades : {},
    unlocked: Array.isArray(m.unlocked) && m.unlocked.length ? m.unlocked : ['nowa'],
    char: CHARS[m.char] ? m.char : 'nowa',
    stageClears: Array.isArray(m.stageClears) ? m.stageClears.filter(s => STAGES[s]) : [],
    stageSel: STAGES[m.stageSel] ? m.stageSel : 'grass',
    /* 第4弾拡張: 難易度別クリア記録。旧セーブの stageClears は「ノーマルクリア」として移行する */
    diffClears: (() => {
      const dc = (m.diffClears && typeof m.diffClears === 'object') ? m.diffClears : {};
      const out = {};
      for (const s of STAGE_ORDER) out[s] = Array.isArray(dc[s]) ? dc[s].filter(d => DIFFS[d]) : [];
      const sc = Array.isArray(m.stageClears) ? m.stageClears.filter(s => STAGES[s]) : [];
      for (const s of sc) if (!out[s].includes('normal')) out[s].push('normal');
      return out;
    })(),
    diff: DIFFS[m.diff] ? m.diff : 'normal',
    /* 第17弾: 制限時間モードの選択（旧セーブは10分で移行） */
    timeMode: TIME_MODES[m.timeMode] ? m.timeMode : 600,
    /* 第4弾拡張: 転生「星の継承」の継承Lv */
    inherit: Math.max(0, Math.min(INHERIT_MAX, m.inherit | 0)),
    /* 第19弾: 継承リセット移行の適用済みフラグと、お知らせ用の補填額（表示後に0へ戻す） */
    prestigeResetV1: true,
    prestigeResetNotice: Math.max(0, m.prestigeResetNotice | 0),
    /* 第18弾: 転生権と「前回転生以降のクリア進捗」。転生は条件を新たに達成するたび1回だけ。
       rebirthReady=転生権の有無 / rbHell=転生以降にヘル以上をクリアしたか / rbStages=転生以降にクリアしたステージ */
    rebirthReady: typeof m.rebirthReady === 'boolean' ? m.rebirthReady : migReady,
    rbHell: !!m.rbHell,
    rbStages: Array.isArray(m.rbStages) ? m.rbStages.filter(s => STAGES[s]) : [],
    /* 第1弾拡張の新フィールド（旧セーブは初期値で補完） */
    stats: {
      kills: st.kills | 0, gems: st.gems | 0, evos: st.evos | 0, bossKills: st.bossKills | 0,
      clears: st.clears | 0, coopClears: st.coopClears | 0, endlessBest: st.endlessBest | 0,
      bestLevel: st.bestLevel | 0, shardsEarned: nonnegative(st.shardsEarned), runs: st.runs | 0,
      playTime: st.playTime | 0, shardsSpent: nonnegative(st.shardsSpent)
    },
    /* 第3弾拡張: 限界突破（キャラid→凸数）とガチャ天井カウンタ（SSRが出てからの連数） */
    lb: (m.lb && typeof m.lb === 'object') ? m.lb : {},
    gachaPity: Math.max(0, m.gachaPity | 0),
    /* 第5弾拡張: UR天井カウンタ（URが出てからの連数） */
    gachaPityUR: Math.max(0, m.gachaPityUR | 0),
    /* お詫び補填（2026-11-20）: 詫び石を受け取り済みかどうか */
    apology20261120: !!m.apology20261120,
    /* お詫び補填の増額: 詫び石の累計受け取り済み額（数値）。旧セーブは未設定=0で補完
       （受け取り済み額の最終判定は apologyClaimedAmount() 側で旧フラグも見る） */
    apologyGift20261120: Math.max(0, m.apologyGift20261120 | 0),
    /* 第2弾拡張: 図鑑（敵は撃破数、武器は所持フラグ）。未知のキーは描画側で無視する */
    dex: {
      enemies: (m.dex && typeof m.dex.enemies === 'object' && m.dex.enemies) ? m.dex.enemies : {},
      weapons: (m.dex && typeof m.dex.weapons === 'object' && m.dex.weapons) ? m.dex.weapons : {}
    },
    achClaimed: Array.isArray(m.achClaimed) ? m.achClaimed.filter(id => ACHIEVEMENTS[id]) : [],
    daily: {
      date: typeof dy.date === 'string' ? dy.date : '',
      ids: Array.isArray(dy.ids) ? dy.ids.filter(id => MISSIONS[id]) : [],
      prog: (dy.prog && typeof dy.prog === 'object') ? dy.prog : {},
      claimed: Array.isArray(dy.claimed) ? dy.claimed.filter(id => MISSIONS[id]) : []
    },
    title: TITLES[m.title] ? m.title : 'rookie'
  };
  /* ── 意見対応（2026-11-22 QA: 残高と累計獲得の差900）: 統計の不整合の是正移行。
     実績・ミッション報酬や補填・ガチャ返還など、過去に「残高だけ増えて累計獲得に
     数えられなかった」付与がある既存セーブでは 残高 ≠ 累計獲得−累計消費 になっている。
     残高（経済）は一切変えず、差分を累計側へ寄せて表示の定義を揃える:
     残高が上回れば差分を累計獲得へ、獲得−消費が上回れば（転生で残高を失った等）
     差分を累計消費へ加算する。是正があった場合のみ書き戻し、二重是正は起きない ── */
  {
    const diff = out.shards - (out.stats.shardsEarned - out.stats.shardsSpent);
    if (diff > 0) out.stats.shardsEarned += diff;
    else if (diff < 0) out.stats.shardsSpent += -diff;
    if (diff !== 0) { try { localStorage.setItem(META_KEY, JSON.stringify(out)); } catch (e) {} }
  }
  return out;
}
function saveMeta(){ try { localStorage.setItem(META_KEY, JSON.stringify(meta)); return true; } catch (e) { return false; } }
let metaDirty = false;
if (!meta.unlocked.includes(meta.char)) meta.char = 'nowa';
const ENEMY_TYPES = {
  mouse:  { hp: 9,  spd: 57,  dmg: 8,  r: 13, xp: 1 },
  bat:    { hp: 6,  spd: 110, dmg: 6,  r: 11, xp: 1 },
  slime:  { hp: 16, spd: 45,  dmg: 9,  r: 15, xp: 1 },
  slimeS: { hp: 7,  spd: 62,  dmg: 6,  r: 10, xp: 1 },
  shroom: { hp: 11, spd: 43,  dmg: 6,  r: 13, xp: 1 },
  ghost:  { hp: 48, spd: 34,  dmg: 15, r: 22, xp: 3 },
  crab:   { hp: 14, spd: 66,  dmg: 9,  r: 14, xp: 1 },
  jelly:  { hp: 26, spd: 30,  dmg: 10, r: 16, xp: 2 },
  shell:  { hp: 60, spd: 26,  dmg: 13, r: 19, xp: 3 },
  kappa:  { hp: 20, spd: 52,  dmg: 10, r: 14, xp: 2 },
  lantern:{ hp: 15, spd: 48,  dmg: 8,  r: 13, xp: 2 },
  crow:   { hp: 8,  spd: 124, dmg: 7,  r: 11, xp: 1 },
  magma:  { hp: 18, spd: 42,  dmg: 10, r: 15, xp: 2 },
  golem:  { hp: 120, spd: 22, dmg: 20, r: 26, xp: 5 },
  imp:    { hp: 7,  spd: 128, dmg: 7,  r: 10, xp: 1 },
  snowman:{ hp: 78, spd: 30,  dmg: 16, r: 21, xp: 3 },
  icefox: { hp: 13, spd: 138, dmg: 9,  r: 12, xp: 2 },
  penguin:{ hp: 24, spd: 60,  dmg: 11, r: 14, xp: 2 },
  wraith: { hp: 58, spd: 50,  dmg: 17, r: 18, xp: 4 },
  meteor: { hp: 170, spd: 23, dmg: 22, r: 26, xp: 6 },
  starbit:{ hp: 8,  spd: 126, dmg: 8,  r: 10, xp: 2 },
  tenbit: { hp: 22, spd: 118, dmg: 12, r: 12, xp: 3 },
  bee:    { hp: 5,  spd: 168, dmg: 6,  r: 9,  xp: 1 },
  ameba:  { hp: 34, spd: 42,  dmg: 10, r: 17, xp: 2 },
  amebaS: { hp: 8,  spd: 86,  dmg: 6,  r: 9,  xp: 1 },
  frog:   { hp: 24, spd: 56,  dmg: 8,  r: 14, xp: 2 },
  armor:  { hp: 300, spd: 20, dmg: 18, r: 27, xp: 6 },
  miniboss:{ hp: 430, spd: 44, dmg: 20, r: 36, xp: 25 },
  boss:   { hp: 1425, spd: 40, dmg: 24, r: 46, xp: 0 }
};
/* ── 図鑑用の表示情報（名前・アイコン・ひとこと） ── */
const ENEMY_DEX = {
  mouse:  { name: 'かげねずみ', icon: '🐭', desc: '草原の影を駆ける小影' },
  bat:    { name: 'よるコウモリ', icon: '🦇', desc: 'ふらふら飛んで急接近' },
  slime:  { name: 'ほしスライム', icon: '🟢', desc: '倒すと2体に分裂する' },
  slimeS: { name: 'ちびスライム', icon: '🟢', desc: '分裂した小さなスライム' },
  shroom: { name: 'どくキノコ', icon: '🍄', desc: '近づくと自爆して毒霧をまく' },
  ghost:  { name: 'かぼちゃゴースト', icon: '🎃', desc: 'ゆっくり迫る硬いお化け' },
  crab:   { name: 'よこあるきガニ', icon: '🦀', desc: '横歩きで翻弄してくる' },
  jelly:  { name: 'うみクラゲ', icon: '🪼', desc: 'ふよふよ漂う海の刺客' },
  shell:  { name: 'おおヤドカリ', icon: '🐚', desc: '大きな貝殻の硬い守り' },
  kappa:  { name: 'かっぱ', icon: '🥒', desc: '竹林の川辺に棲む妖怪' },
  lantern:{ name: 'ちょうちんオバケ', icon: '🏮', desc: '提灯のあかりで誘い込む' },
  crow:   { name: 'よるガラス', icon: '🐦‍⬛', desc: '最速クラスの黒い翼' },
  magma:  { name: 'マグマスライム', icon: '🌋', desc: '倒すと爆発する灼熱体' },
  golem:  { name: 'いわゴーレム', icon: '🗿', desc: '岩山のような巨体と怪力' },
  imp:    { name: 'こあくまインプ', icon: '😈', desc: '小さく素早い火山の悪魔' },
  snowman:{ name: 'ゆきダルマ', icon: '⛄', desc: '雪原に立つ不気味な雪だるま' },
  icefox: { name: 'こおりキツネ', icon: '🦊', desc: '吹雪より速い氷の狐' },
  penguin:{ name: 'たたかうペンギン', icon: '🐧', desc: 'よちよち歩きの雪原戦士' },
  wraith: { name: 'ほしの亡霊', icon: '👻', desc: '虚空を漂う星の亡霊' },
  meteor: { name: 'いんせきゴーレム', icon: '☄️', desc: '隕石が意思を持った巨像' },
  starbit:{ name: 'ほしくず', icon: '⭐', desc: '意思を持った星のかけら' },
  tenbit: { name: 'てんしの星屑', icon: '🌟', desc: '天宮を守る翼もつ星屑。速くてしぶとい' },
  bee:    { name: 'かぜハチ', icon: '🐝', desc: '風のように速い小さな羽音' },
  ameba:  { name: 'ぶんれつアメーバ', icon: '🦠', desc: '倒すと3体に分裂する' },
  amebaS: { name: 'ちびアメーバ', icon: '🦠', desc: '分裂した小さなアメーバ' },
  frog:   { name: 'どくガエル', icon: '🐸', desc: '距離をとって毒弾を吐く' },
  armor:  { name: 'よろいカブト', icon: '🪲', desc: '鎧の甲羅でダメージを軽減する' },
  miniboss:{ name: '中ボス', icon: '👹', desc: '各ステージを守る強敵' },
  boss:   { name: 'おおぬし', icon: '👑', desc: '3分ごとに現れる夜の主' }
};
/* ── 図鑑の記録 ── */
function dexSee(type){ if (ENEMY_TYPES[type] && meta.dex.enemies[type] === undefined) { meta.dex.enemies[type] = 0; metaDirty = true; } }
function dexKill(type){ if (!ENEMY_TYPES[type]) return; meta.dex.enemies[type] = (meta.dex.enemies[type] || 0) + 1; metaDirty = true; }
function dexWeapon(id){ if (WEAPONS[id] && !meta.dex.weapons[id]) { meta.dex.weapons[id] = 1; metaDirty = true; } }
function luckLv(){ return Math.max(P.passives.luck || 0, coopMode ? (P2.passives.luck || 0) : 0); }
function luckMul(){ return 1 + .3 * luckLv(); }
/* ── 状態 ── */
const S = {
  state: 'title', time: 0, kills: 0, cleared: false, endless: false,
  spawnT: 0, bossIdx: 0, nextBossAt: 180, bossRef: null, shake: 0, hurtFlash: 0, timeScale: 1,
  gemsCollected: 0, shardsPaid: 0, clearBonusPaid: false, startGemPaid: false, lastShardGain: 0, statsCounted: false, timeCountedAt: 0,
  /* 第15弾: 精算はクリア時点で確定（shardFrozen が立ったら以後のエンドレス分は変換しない）。runShardGain はこのランの精算合計（表示用） */
  shardFrozen: false, runShardGain: 0,
  eidSeq: 0, pidSeq: 0, snapT: 0, chestPicker: null,
  stage: 'grass', nextMiniAt: 70, miniIdx: 0, nextSurgeAt: 75,
  /* 第4弾: 難易度とランダムイベント */
  difficulty: 'normal', nextEventAt: 120, fountains: [], gemRushT: 0,
  /* 第17弾: 制限時間モード（秒）。ホスト/ソロは meta.timeMode、ゲストは開始メッセージに従う */
  timeMode: 600,
  merchant: null, merchantUntil: 0, merchantGuestBought: false,
  /* 行商人とレベルアップの競合対策: 店を開いている間に発生したレベルアップは
     消費せず保留し（pendingLv / pendingLvFree）、店を閉じてから出す。
     協力ゲスト宛の選択肢（pendingChoices）も同様に店を閉じるまで保留する */
  pendingLv: false, pendingLvFree: 0, pendingChoices: null,
  /* 宝箱も同じ競合対策: 店を開いている間に拾った宝箱は pendingChest に保留し、
     店を閉じてから開封画面を出す。協力ゲスト宛の宝箱通知は pendingGuestChest に保留する */
  pendingChest: null, pendingGuestChest: false,
  /* 第11弾: フィナーレ（金のエリート）の出現管理 */
  finaleSpawned: 0, nextFinaleAt: 750
};
/* プレイヤー生成。mf = 自分のメタ補正（upgrades）。ゲスト機体はキャラ補正のみ（mf=null） */
function makePlayer(){
  return {
    x: 0, y: 0, r: 15, hp: 100, level: 1, xp: 0, xpNext: 3,
    face: 1, dirX: 1, dirY: 0, moving: false, bob: 0, blink: 0, hurtT: 0,
    weapons: [{ id: 'star', lv: 1 }], passives: {}, cds: {}, orbitAng: 0, sawAng: 0, morbAng: 0,
    char: 'nowa', alive: true, reviveT: 0, bellUsed: 0, ai: false, gemCnt: 0,
    input: { x: 0, y: 0 }, tx: 0, ty: 0, snapMaxHp: 0,
    mAtk: 1, mSpd: 1, mMag: 1, mXp: 1, mHp: 0, mBell: 0, mCrit: 0, mInh: 1,
    buffAtkT: 0, buffMagT: 0
  };
}
const players = [makePlayer(), makePlayer()];
const P = players[0];   // ホスト／ソロの自機（チームXP・レベルはここに保持）
const P2 = players[1];  // 協力時のゲスト機体（ゲスト側では自分の描画プロキシ）
let coopMode = false;   // 協力ラン中か（ホスト権威 or ゲスト描画）
/* ── 協力ネット状態（本体はファイル後半） ── */
const NET = {
  role: null, peer: null, conn: null, code: '', active: false, inGame: false,
  guestChar: 'nowa', guestReady: false, reconnecting: false, retryTimer: null, retryCount: 0,
  heartbeatTimer: null, connTimer: null, lastInputSent: 0, lastInputVal: '', snap: null, started: false
};
let lvPhase = null;     // 協力レベルアップの待ち合わせ状態
function resetPlayer(p, charId, mf){
  const up = mf || {};
  p.char = CHARS[charId] ? charId : 'nowa';
  p.mAtk = 1 + .05 * (up.atk || 0) + .02 * (up.blessing || 0); p.mSpd = 1 + .03 * (up.spd || 0);
  p.mMag = (1 + .20 * (up.mag || 0)) * (1 + .12 * (up.mag2 || 0)); /* 第17弾: 星屑マグネット */
  p.mXp = (1 + .10 * (up.xp || 0)) * (1 + .06 * (up.xpring || 0)); /* 第17弾: 経験の指輪 */
  p.mGuardUp = .03 * (up.guard2 || 0); /* 第17弾: 星屑の鎧（被ダメージ軽減率） */
  p.mHp = 10 * (up.hp || 0); p.mBell = up.bell || 0; p.mCrit = .03 * (up.crit || 0);
  p.mInh = mf ? inheritDmgMul() : 1; // 星の継承ボーナスは自分のメタを持つ機体（ホスト/ソロ自機・ゲスト自機プロキシ）にのみ適用
  p.buffAtkT = 0; p.buffMagT = 0;
  p.x = 0; p.y = 0; p.face = 1; p.dirX = 1; p.dirY = 0; p.moving = false; p.hurtT = 0;
  p.weapons = [{ id: (CHARS[p.char] && CHARS[p.char].start) || 'star', lv: 1 }]; p.passives = {}; p.cds = {}; p.orbitAng = 0; p.sawAng = 0; p.morbAng = 0;
  p.alive = true; p.reviveT = 0; p.bellUsed = 0; p.ai = false; p.gemCnt = 0;
  p.input.x = 0; p.input.y = 0; p.snapMaxHp = 0; p._snapInit = false; p.tx = 0; p.ty = 0;
  p.hp = maxHp(p);
}
function localPlayer(){ return (typeof NET !== 'undefined' && NET.role === 'guest') ? P2 : P; }
/* 第12弾: 協力時の相方（自分でない方のプレイヤー） */
function partnerPlayer(){ return localPlayer() === P ? P2 : P; }
function alivePlayers(){ return players.filter(p => p.alive && (coopMode || p === P)); }
function activePlayers(){ return coopMode ? players : [P]; }
let enemies = [], projs = [], gems = [], parts = [], texts = [], clouds = [], fx = [], pickups = [], eshots = [];
const cam = { x: 0, y: 0 };

/* キャラのレアリティ（第5弾: R／SR／SSR／UR の4段階。ノワは初期キャラでレアリティなし） */
const RARITY_COLORS = { R: '#2B9FD8', SR: '#9B59E8', SSR: '#E8930C', UR: '#F04BA0' }; // 第13弾: 明背景でも読める濃さに
function charRarity(id){ return (CHARS[id] && CHARS[id].rarity) || null; }
function isURChar(p){ return !!p && charRarity(p.char) === 'UR'; }

/* 限界突破（ガチャの被りで最大5凸）: 1凸ごとに与ダメージ+4%・最大HP+3% */
const LB_MAX = 5;
function lbOf(charId){ const n = (meta.lb && meta.lb[charId]) | 0; return Math.max(0, Math.min(LB_MAX, n)); }
/* ── 第10弾: UR 5凸「覚醒イラスト」判定（URキャラが限界突破MAXで豪華イラストに変わる） ── */
function isAwakened(charId){ const ch = CHARS[charId]; return !!ch && ch.rarity === 'UR' && lbOf(charId) >= LB_MAX; }
/* ── 第16弾: 覚醒（UR 5凸）はイラスト変化に加えて能力も大幅アップ。
   ステータス計算（dmgMul / cdMul / critRate / critDmgMul / maxHp / moveSpeed）に isAwakened 経由で乗る ── */
const AWAKEN_BONUS = { dmg: 1.5, cd: .85, crit: .10, critd: .5, hp: 1.25, spd: 1.08 };
function awakenBonusText(){ return `与ダメージ ×${AWAKEN_BONUS.dmg}・全武器CD -${Math.round((1 - AWAKEN_BONUS.cd) * 100)}%・クリティカル率 +${Math.round(AWAKEN_BONUS.crit * 100)}%・クリティカルダメージ +${Math.round(AWAKEN_BONUS.critd * 100)}%・最大HP ×${AWAKEN_BONUS.hp}・移動速度 +${Math.round((AWAKEN_BONUS.spd - 1) * 100)}%`; }
/* ── 第10弾: 日替わりラッキーキャラ（日付シードで決定的に所持キャラから1体。そのキャラのランは かけら+15%） ── */
function luckyCharId(){
  const ids = (meta.unlocked || []).filter(id => CHARS[id]);
  if (!ids.length) return 'nowa';
  return ids[hashStr('majoneko-lucky-' + dailyKeyStr()) % ids.length];
}
function isLuckyChar(charId){ return !!charId && charId === luckyCharId(); }
function maxHp(p){ p = p || P; if (p.snapMaxHp) return p.snapMaxHp; const base = 100 + (CHARS[p.char] ? CHARS[p.char].hp : 0) + 20 * (p.passives.heart || 0) + p.mHp; const lb = lbOf(p.char); let hv = lb ? Math.floor(base * (1 + .03 * lb)) : base; if (isAwakened(p.char)) hv = Math.floor(hv * AWAKEN_BONUS.hp); return hv; }
function moveSpeed(p){ p = p || P; return 168 * (1 + .07 * (p.passives.boots || 0)) * (CHARS[p.char] ? CHARS[p.char].spd : 1) * p.mSpd * (isAwakened(p.char) ? AWAKEN_BONUS.spd : 1); }
function magnetR(p){ p = p || P; return (72 + 30 * (p.passives.magnet || 0)) * (CHARS[p.char] ? CHARS[p.char].mag : 1) * p.mMag * (p.buffMagT > 0 ? 1.6 : 1); }
function dmgMul(p){ p = p || P; let m = (1 + .10 * (p.passives.power || 0)) * (CHARS[p.char] ? CHARS[p.char].atk : 1) * p.mAtk * (p.mInh || 1) * (1 + .04 * lbOf(p.char)); if (p.buffAtkT > 0) m *= 1.2; if (CHARS[p.char] && CHARS[p.char].berserk && p.hp > 0 && p.hp < maxHp(p) * .3) m *= 1.5; if (isAwakened(p.char)) m *= AWAKEN_BONUS.dmg; return m; }
function projBonus(p){ p = p || P; return (p.passives.multi || 0) + (CHARS[p.char] ? CHARS[p.char].proj : 0); }
function xpMul(p){ p = p || P; return (1 + .15 * (p.passives.xpp || 0)) * (CHARS[p.char] ? CHARS[p.char].xp : 1) * p.mXp; }
function critRate(p){ p = p || P; return .05 + .04 * (p.passives.crit || 0) + (CHARS[p.char] ? (CHARS[p.char].crit || 0) : 0) + (p.mCrit || 0) + (isAwakened(p.char) ? AWAKEN_BONUS.crit : 0); }
function critDmgMul(p){ p = p || P; return 1.6 + .25 * (p.passives.critd || 0) + (CHARS[p.char] ? (CHARS[p.char].critd || 0) : 0) + (isAwakened(p.char) ? AWAKEN_BONUS.critd : 0); }
function cdMul(p){ p = p || P; return Math.pow(.94, p.passives.haste || 0) * (CHARS[p.char] ? (CHARS[p.char].cdr || 1) : 1) * (isAwakened(p.char) ? AWAKEN_BONUS.cd : 1); }
function gemValMul(p){ p = p || P; return (1 + .2 * (p.passives.gemval || 0)) * (CHARS[p.char] ? (CHARS[p.char].gemv || 1) : 1); }
function xpForLevel(l){ return Math.max(2, Math.floor((5 + (l - 1) * 4 + Math.pow(l - 1, 1.8) * 1.3) * .6)); }

function resetGame(){
  ensureDaily();
  S.time = 0; S.kills = 0; S.cleared = false; S.endless = false;
  S.spawnT = 0; S.bossIdx = 0; S.nextBossAt = 180; S.bossRef = null; S.miniRef = null; S.shake = 0; S.hurtFlash = 0;
  if (typeof JUICE !== 'undefined') JUICE.reset();
  S.gemsCollected = 0; S.shardsPaid = 0; S.clearBonusPaid = false; S.startGemPaid = false; S.lastShardGain = 0; S.statsCounted = false; S.timeCountedAt = 0;
  S.shardFrozen = false; S.runShardGain = 0;
  S.eidSeq = 0; S.pidSeq = 0; S.snapT = 0; S.chestPicker = null; lvPhase = null;
  lvOps = freshLvOps(); lvSession = null; /* 第17弾: 再抽選/スキップ回数はラン毎リセット（第18弾: 回数は自機のショップ段階で決まる） */
  S.nextMiniAt = 70; S.miniIdx = 0; S.nextSurgeAt = 75; /* 序盤の引き締め: 初回の中ボス/サージを前倒し（以後は従来間隔） */
  /* 第4弾: 難易度はホスト/ソロが選択に従い、ランダムイベントも初期化 */
  if (NET.role !== 'guest') { S.difficulty = curDiff(); S.timeMode = TIME_MODES[meta.timeMode] ? meta.timeMode : 600; }
  S.nextEventAt = rand(90, 150); S.fountains = []; S.gemRushT = 0;
  S.merchantGuestBought = false; S.merchantUntil = 0;
  S.pendingLv = false; S.pendingLvFree = 0; S.pendingChoices = null; S.pendingChest = null; S.pendingGuestChest = false; /* 保留レベルアップ・宝箱はランをまたがない */
  S.finaleSpawned = 0; S.nextFinaleAt = clearTime() + 150; /* 第17弾: エンドレスのフィナーレ初回はクリア時刻+150秒（10分モードでは従来どおり750秒） */
  closeMerchant();
  /* ラン開始時の表示リセット: 前ランのウェーブ/イベントバナー（例「影の群れが押し寄せる！」）が
     リトライ直後の新ランに残らないよう、バナー文・タイマーを消し、ボスバー等の付随表示も初期化する */
  hideBanner();
  { const bw = document.getElementById('bossWrap'); if (bw) bw.style.display = 'none';
    const sm = document.getElementById('spectateMsg'); if (sm) sm.style.display = 'none'; }
  if (!coopMode || NET.role !== 'guest') S.stage = STAGES[meta.stageSel] ? meta.stageSel : 'grass';
  resetPlayer(P, meta.char, meta.upgrades);
  P.level = 1; P.xp = 10 * (meta.upgrades.startxp || 0); P.xpNext = xpForLevel(1);
  if (coopMode) { resetPlayer(P2, NET.guestChar || 'nowa', null); P2.x = 70; P2.y = 0; }
  if (NET.role !== 'guest') dexWeapon(P.weapons[0].id);
  enemies = []; projs = []; gems = []; parts = []; texts = []; clouds = []; fx = []; pickups = []; eshots = [];
  pickupCombo = 0;
  refreshStageGrad();
}

/* ── スポーン ──
   スケーリング設計（第3弾で難化: 本人要望「ヌルゲーすぎる」対応。序盤は緩やか、後半は急峻に）:
   - 敵HP: 分 m に対して 1 + 0.45m + 0.09m²（2分で約2.3倍＝従来並み、10分で約14.5倍）。エンドレスは追加で強く加速（×(1 + 0.55/分 + 0.15/分²)）。
   - 敵攻撃: 1 + 0.09m（エンドレス +0.16/分）。ステージ倍率はHPに全乗せ、攻撃は平方根で緩やかに。
   - 出現密度: 間隔は 1.02s→0.26s へ短縮、バッチは最大12体。380体キャップで間引き（性能維持）。
   - エリート: 2分以降 2%→終盤 5%（HP×10・攻撃×1.5・報酬大）。中ボス: 初回70秒・以後170秒ごと。サージ: 初回75秒・以後40秒ごとに包囲湧き（最大20体）。
   - 序盤の引き締め（意見対応）: 開始〜180秒は敵HPに最大+25%の係数と出現間隔の最大2割短縮が乗り、180秒で従来曲線へ合流する。 */
function stageMul(){ return stageDef().mul; }
function hpScale(){
  const m = S.time / 60;
  let s = 1 + m * .45 + m * m * .09;
  /* 序盤の引き締め（意見対応・本人GO）: 開始直後は敵HP +25%、180秒かけて通常の曲線へ
     滑らかに合流する。180秒以降は従来のスケーリングと完全に同一で、終盤や
     難易度倍率（diffDef）には波及しない。全難易度共通（ノーマルも序盤だけ対象） */
  if (S.time < 180) s *= 1 + .25 * (1 - S.time / 180);
  if (S.time > clearTime()) { const em = (S.time - clearTime()) / 60; s *= 1 + em * .55 + em * em * .15; } /* 第17弾: 加速の起点はモードのクリア時刻 */
  return s * stageMul() * diffDef().hp;
}
function dmgScale(){
  const m = S.time / 60;
  let s = 1 + m * .09;
  if (S.time > clearTime()) s += (S.time - clearTime()) / 60 * .16;
  return s * Math.sqrt(stageMul()) * diffDef().dmg;
}
function eliteChance(){
  const t = S.time;
  if (t < 120) return 0;
  if (t < 300) return .02;
  if (t < clearTime()) return .035;
  return .055;
}
function pickType(){
  const pool = stageDef().pool;
  const ph = S.time < 100 ? 0 : S.time < 300 ? 1 : 2;
  const table = pool[ph];
  let tot = 0; for (const [, w] of table) tot += w;
  let r = Math.random() * tot;
  for (const [ty, w] of table) { r -= w; if (r <= 0) return ty; }
  return table[0][0];
}
function spawnEnemy(type, x, y, scaleMul, elite){
  if (enemies.length >= 380) return null;
  const base = ENEMY_TYPES[type];
  const foc = alivePlayers()[0] || P;
  const a = rand(0, TAU), d = Math.hypot(viewW, viewH) / 2 + rand(60, 140);
  const hs = hpScale() * (scaleMul || 1);
  const e = {
    eid: ++S.eidSeq,
    type, x: x !== undefined ? x : foc.x + Math.cos(a) * d, y: y !== undefined ? y : foc.y + Math.sin(a) * d,
    hp: base.hp * hs, maxHp: base.hp * hs,
    spd: base.spd * rand(.85, 1.15) * (1 + Math.min(.45, S.time / 1600)), dmg: base.dmg * dmgScale(),
    r: base.r, xp: base.xp, vx: 0, vy: 0, flash: 0, hitCd: 0, orbitCd: 0, sawCd: 0, famCd: 0, auraCd: 0, wob: rand(0, TAU),
    fuse: -1, summonT: 5, dead: false, slowT: 0, slowMul: 1, elite: !!elite, shootT: rand(1, 2.4),
    morbCd: 0, bflyCd: 0, freezeT: 0
  };
  if (e.elite) { e.hp *= 10; e.maxHp = e.hp; e.r *= 1.55; e.xp *= 5; e.dmg *= 1.5; e.spd *= .95; }
  enemies.push(e); dexSee(type); return e;
}
function spawnBoss(){
  const idx = S.bossIdx;
  const foc = alivePlayers()[0] || P;
  const a = rand(0, TAU), d = Math.hypot(viewW, viewH) / 2 + 120;
  const b = spawnEnemy('boss', foc.x + Math.cos(a) * d, foc.y + Math.sin(a) * d, 1);
  if (!b) return;
  const mul = (1 + idx * .85) * (1 + S.time / 900);
  b.hp = 1425 * mul * stageMul() * diffDef().hp; b.maxHp = b.hp; b.spd = 40 + idx * 2;
  S.bossRef = b; S.bossIdx++;
  showBanner(`⚠ ${stageDef().bossName} あらわる！ ⚠`);
  sfx.boss();
  document.getElementById('bossName').textContent = '👑 ' + stageDef().bossName;
  document.getElementById('bossWrap').style.display = 'block';
}
function spawnMiniBoss(){
  const foc = alivePlayers()[0] || P;
  const a = rand(0, TAU), d = Math.hypot(viewW, viewH) / 2 + 100;
  const b = spawnEnemy('miniboss', foc.x + Math.cos(a) * d, foc.y + Math.sin(a) * d, 1 + S.miniIdx * .5);
  if (!b) return;
  S.miniIdx++;
  S.miniRef = b; /* v229: 中ボスも画面上部バーで残量を見せる（updateHudが表示） */
  showBanner(`⚠ 中ボス「${stageDef().miniName}」あらわる！`);
  sfx.boss();
}
/* ── 第11弾: フィナーレの金のエリート ──
   通常エリートより少し硬く（scaleMul 1.5 × エリート補正 × 追加1.5倍）、
   倒すと宝箱確定（場の上限時はジェム120に変換）＋大量ジェム */
function spawnFinaleElites(n){
  const foc = alivePlayers()[0] || P;
  let spawned = 0;
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU), d = rand(400, 520);
    const e = spawnEnemy(pickType(), foc.x + Math.cos(a) * d, foc.y + Math.sin(a) * d, 1.5, true);
    if (e) { e.gold = true; e.hp *= 1.5; e.maxHp = e.hp; spawned++; }
  }
  if (spawned > 0) { showBanner('🌟 フィナーレ！ 金のエリートがあらわれた！'); sfx.boss(); }
  return spawned;
}
function updateSpawning(dt){
  /* 第11弾: フィナーレ。クリア制は残り90秒から30秒ごとに1体ずつ計3体、
     エンドレスはクリア以降150〜210秒ごとに2体。updateSpawning はホスト/ソロ側でのみ呼ばれる。
     第17弾: 開始時刻はモードのクリア時刻−90秒に相対配置（10分モードでは従来どおり510秒） */
  if (S.endless) {
    if (S.time >= S.nextFinaleAt) { S.nextFinaleAt = S.time + rand(150, 210); spawnFinaleElites(2); }
  } else if (!S.cleared && S.time >= clearTime() - 90) {
    const due = Math.min(3, Math.floor((S.time - (clearTime() - 90)) / 30) + 1);
    while (S.finaleSpawned < due) { if (spawnFinaleElites(1) > 0) S.finaleSpawned++; else break; }
  }
  if (S.time >= S.nextBossAt && !S.bossRef) { spawnBoss(); S.nextBossAt += 180; }
  if (S.bossRef && S.bossRef.dead) S.bossRef = null;
  if (S.time >= S.nextMiniAt) { spawnMiniBoss(); S.nextMiniAt += 170; }
  if (S.time >= S.nextSurgeAt) { // サージ：プレイヤーを囲むように一斉出現
    S.nextSurgeAt += 40;
    const foc = alivePlayers()[0] || P;
    const n = Math.min(20, 8 + Math.floor(S.time / 55));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-.2, .2), d = rand(380, 460);
      spawnEnemy(pickType(), foc.x + Math.cos(a) * d, foc.y + Math.sin(a) * d);
    }
    if (n >= 8) showBanner('🌪️ 影の群れが押し寄せる！');
  }
  S.spawnT -= dt;
  if (S.spawnT <= 0) {
    /* 序盤の引き締め（意見対応・本人GO）: 出現間隔は開始直後に約2割短く（密度アップ）、
       180秒かけて従来の間隔へ合流する。180秒以降は従来と完全に同一 */
    const earlyMul = S.time < 180 ? .8 + .2 * (S.time / 180) : 1;
    const interval = clamp(1.02 - S.time * .0013, .26, 1.02) * earlyMul;
    S.spawnT = interval;
    const batch = Math.min(12, 1 + Math.floor(S.time / 60));
    const ec = eliteChance() * luckMul();
    for (let i = 0; i < batch; i++) {
      const ty = pickType();
      spawnEnemy(ty, undefined, undefined, 1, Math.random() < ec);
    }
  }
}

/* ═══════════════ ランダムイベント（第4弾） ═══════════════
   90〜150秒間隔でランダムに1つ発生。ホスト/ソロのシミュレーション側が決定し、
   協力時は {t:'event'} でゲストにも同じイベントを告知する（実体はスナップショットで同期）。 */
const EVENT_KINDS = ['gemrain', 'starfall', 'merchant', 'surge', 'fountain', 'gemrush'];
function trimGems(){ if (gems.length > 420) { compressGems(); if (gems.length > 420) gems.splice(0, gems.length - 420); } }
function triggerEvent(kind){
  if (NET.role === 'guest') return null;
  if (S.state !== 'play') return null;
  if (!kind || !EVENT_KINDS.includes(kind)) {
    /* 行商人が開いている間は再抽選しない。敵が既に大群（220体以上）の時は「大発生」を外す（終盤の過剰な飽和を防ぐ） */
    const pool = EVENT_KINDS.filter(k => !(k === 'merchant' && S.merchant) && !(k === 'surge' && enemies.length >= 220));
    kind = pool[(Math.random() * pool.length) | 0];
  }
  const foc = alivePlayers()[0] || P;
  const payload = { t: 'event', kind };
  if (kind === 'gemrain') {
    showBanner('💎 ジェムの雨が降ってきた！');
    for (const p of alivePlayers()) {
      for (let i = 0; i < 36; i++) {
        const a = rand(0, TAU), d = rand(30, 280);
        gems.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, val: Math.random() < .25 ? 5 : 1, vx: 0, vy: 0, ph: rand(0, TAU) });
      }
    }
    trimGems();
  } else if (kind === 'starfall') {
    const a = rand(0, TAU), x = foc.x + Math.cos(a) * 200, y = foc.y + Math.sin(a) * 200;
    showBanner('🌠 流れ星が落ちてきた！');
    for (let i = 0; i < 3; i++) gems.push({ x: x + rand(-16, 16), y: y + rand(-16, 16), val: 25, vx: 0, vy: 0, ph: rand(0, TAU) });
    for (let i = 0; i < 8; i++) gems.push({ x: x + rand(-30, 30), y: y + rand(-30, 30), val: 5, vx: 0, vy: 0, ph: rand(0, TAU) });
    for (let i = 0; i < 10; i++) gems.push({ x: x + rand(-46, 46), y: y + rand(-46, 46), val: 1, vx: 0, vy: 0, ph: rand(0, TAU) });
    fx.push({ type: 'ring', x, y, r: 90, ttl: .5, max: .5, color: '#ffe94d' });
    trimGems();
    payload.x = Math.round(x); payload.y = Math.round(y);
  } else if (kind === 'surge') {
    showBanner('🌪️ 大発生！ 倒せばジェムたっぷり！');
    const n = 18 + ((Math.random() * 8) | 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-.15, .15), d = rand(360, 470);
      const e = spawnEnemy(pickType(), foc.x + Math.cos(a) * d, foc.y + Math.sin(a) * d);
      if (e) e.rich = 1;
    }
  } else if (kind === 'fountain') {
    const a = rand(0, TAU);
    const f = { x: foc.x + Math.cos(a) * 190, y: foc.y + Math.sin(a) * 190, r: 74, ttl: 25, max: 25 };
    S.fountains.push(f);
    showBanner('⛲ 回復の泉が湧いた！ 中にとどまると回復');
    payload.x = Math.round(f.x); payload.y = Math.round(f.y);
  } else if (kind === 'gemrush') {
    /* 第10弾: 星屑ラッシュ。30秒間、ジェムの価値（経験値・かけら換算）が2倍 */
    S.gemRushT = 30;
    showBanner('✨ 星屑ラッシュ！ 30秒間 ジェムの価値2倍！');
    fx.push({ type: 'ring', x: foc.x, y: foc.y, r: 90, ttl: .5, max: .5, color: '#ffd94d' });
  } else if (kind === 'merchant') {
    S.merchantUntil = performance.now() + 15000;
    S.merchantGuestBought = false;
    showBanner('🐱 行商人ねこが やってきた！');
    openMerchant();
  }
  if (coopMode && NET.role === 'host') sendNet(payload);
  return kind;
}
/* ゲスト側: ホストからのイベント告知を受けてバナー/UIだけ再現する（実体はスナップショット同期） */
function guestOnEvent(msg){
  if (!msg) return;
  if (msg.kind === 'gemrain') showBanner('💎 ジェムの雨が降ってきた！');
  else if (msg.kind === 'starfall') {
    showBanner('🌠 流れ星が落ちてきた！');
    if (typeof msg.x === 'number') fx.push({ type: 'ring', x: msg.x, y: msg.y, r: 90, ttl: .5, max: .5, color: '#ffe94d' });
  }
  else if (msg.kind === 'surge') showBanner('🌪️ 大発生！ 倒せばジェムたっぷり！');
  else if (msg.kind === 'gemrush') showBanner('✨ 星屑ラッシュ！ 30秒間 ジェムの価値2倍！');
  else if (msg.kind === 'fountain') showBanner('⛲ 回復の泉が湧いた！ 中にとどまると回復');
  else if (msg.kind === 'merchant') {
    S.merchantUntil = performance.now() + 15000;
    showBanner('🐱 行商人ねこが やってきた！');
    openMerchant();
  }
}
/* ── 行商人ねこ: ラン中のジェムで買う一時バフ（1回の訪問で1人1つまで・制限時間15秒） ── */
const MERCHANT_ITEMS = [
  { id: 'atk',  icon: '🧪', name: 'ちからの香',     desc: '攻撃力 +20%（3分間）',     cost: 60 },
  { id: 'heal', icon: '🍰', name: 'まほうのケーキ', desc: 'HPを全回復する',           cost: 40 },
  { id: 'mag',  icon: '🧲', name: 'ほしの磁石・大', desc: '磁石の範囲 +60%（3分間）', cost: 50 }
];
function applyMerchantEffect(p, id){
  if (!p) return;
  if (id === 'atk') { p.buffAtkT = 180; addText(p.x, p.y - 34, '攻撃+20%！', '#ffd94d', 16); }
  else if (id === 'heal') { p.hp = maxHp(p); addText(p.x, p.y - 34, 'HP全回復！', '#7dffce', 16); addParts(p.x, p.y, 14, '#7dffce', 140, 4); }
  else if (id === 'mag') { p.buffMagT = 180; addText(p.x, p.y - 34, '磁石範囲アップ！', '#7df9ff', 16); }
}
function openMerchant(){
  S.merchant = { bought: false };
  renderMerchant();
  const el = document.getElementById('merchantScr');
  if (el) el.style.display = 'block';
  clearInterval(openMerchant._iv);
  tickMerchant._last = performance.now();
  openMerchant._iv = setInterval(tickMerchant, 120);
  tickMerchant();
}
function tickMerchant(){
  if (!S.merchant) { clearInterval(openMerchant._iv); return; }
  const now = performance.now();
  const dtMs = tickMerchant._last ? Math.max(0, now - tickMerchant._last) : 0;
  tickMerchant._last = now;
  /* 宝箱の開封画面が出ている間は、店の制限時間を進めない（締め切りを経過分だけ後ろへずらす）。
     通常は保留化の仕組みで店と宝箱は重ならないが、協力ゲスト側で宝箱の表示中に
     行商人イベントが届いた場合でも、選んでいる間に時間切れにならないための保証 */
  if (S.state === 'chest' && dtMs > 0) S.merchantUntil += dtMs;
  const left = Math.max(0, (S.merchantUntil - now) / 1000);
  const tt = document.getElementById('merchantTimeText');
  if (tt) tt.textContent = `あと ${Math.ceil(left)} 秒`;
  const fl = document.getElementById('merchantTimeFill');
  if (fl) fl.style.width = (left / 15 * 100) + '%';
  renderMerchantCosts();
  if (left <= 0) closeMerchant();
}
/* 店が閉じた後に、保留していたレベルアップを表示する（closeMerchant から呼ぶ）。
   ゲスト宛の選択肢だけは、スナップショットで state が 'levelup' に同期されている場合も届ける */
function flushPendingLevelUp(){
  if (S.merchant) return;
  if (S.pendingChoices) {
    if (S.state === 'play' || S.state === 'levelup') {
      const msg = S.pendingChoices; S.pendingChoices = null;
      guestOnData(msg);
    }
    return;
  }
  if (S.state !== 'play') return;
  if (S.pendingLvFree > 0) { S.pendingLvFree--; levelUpSequence({ free: true }); return; }
  if (S.pendingLv) {
    S.pendingLv = false;
    if (P.xp >= P.xpNext) levelUpSequence();
  }
}
/* 店が閉じた後に、保留していた宝箱を表示する（closeMerchant から呼ぶ）。
   宝箱を開いたら true を返す（保留レベルアップは宝箱を閉じてから出すため、
   レベルアップ側の flush は呼び出し元で後回しにされる） */
function flushPendingChest(){
  if (S.merchant) return false;
  if (S.pendingGuestChest) {
    /* 協力ゲスト: ホストから届いていた宝箱通知を、店を閉じた今になって表示する */
    S.pendingGuestChest = false;
    S.state = 'chest';
    sfx.chest();
    document.getElementById('chestScr').classList.add('show');
    return true;
  }
  if (S.pendingChest) {
    const picker = S.pendingChest; S.pendingChest = null;
    openChest(picker);
    return true;
  }
  return false;
}
function closeMerchant(){
  const wasOpen = !!S.merchant;
  S.merchant = null;
  clearInterval(openMerchant._iv);
  tickMerchant._last = 0;
  const el = document.getElementById('merchantScr');
  if (el) el.style.display = 'none';
  /* 店を閉じたら、店の間に後回しにした宝箱→レベルアップの順に出す（購入・買わない・時間切れの全経路共通）。
     宝箱が開いた場合、保留レベルアップは宝箱を閉じた後（applyChestChoice の末尾）に出る */
  if (wasOpen && !flushPendingChest()) flushPendingLevelUp();
}
function renderMerchant(){
  const wrap = document.getElementById('merchantItems');
  if (!wrap) return;
  wrap.innerHTML = '';
  MERCHANT_ITEMS.forEach((item, i) => {
    const b = document.createElement('button');
    b.className = 'mItem'; b.dataset.merchant = item.id;
    b.innerHTML = `<div class="mIcon">${item.icon}</div><div class="mName">${item.name}</div><div class="mDesc">${item.desc}</div><div class="mCost">💎 ${item.cost}</div>`;
    b.onclick = () => { initAudio(); buyMerchant(i); };
    wrap.appendChild(b);
  });
  renderMerchantCosts();
}
function renderMerchantCosts(){
  const g = document.getElementById('merchantGems');
  if (g) g.textContent = `所持ジェム 💎 ${Math.floor(S.gemsCollected)}（買うと終了時のかけらが減るよ）`;
  const wrap = document.getElementById('merchantItems');
  if (!wrap) return;
  [...wrap.children].forEach((b, i) => { b.disabled = !S.merchant || S.merchant.bought || Math.floor(S.gemsCollected) < MERCHANT_ITEMS[i].cost; });
}
function buyMerchant(idx){
  const item = MERCHANT_ITEMS[idx];
  if (!item || !S.merchant || S.merchant.bought) return false;
  if (Math.floor(S.gemsCollected) < item.cost) return false;
  if (NET.role === 'guest') {
    /* ゲストは購入リクエストを送るだけ（実効果と正式な支払いはホスト権威）。表示用に先行して引く */
    S.gemsCollected = Math.max(0, S.gemsCollected - item.cost);
    S.merchant.bought = true;
    sendNet({ t: 'buy', idx });
    closeMerchant();
    showBanner(`🐱 ${item.name} を買った！`);
    return true;
  }
  S.gemsCollected = Math.max(0, S.gemsCollected - item.cost);
  S.merchant.bought = true;
  applyMerchantEffect(localPlayer(), item.id);
  closeMerchant();
  showBanner(`🐱 ${item.name} を買った！`);
  sfx.chest();
  return true;
}
document.getElementById('merchantCloseBtn').onclick = () => { closeMerchant(); };

/* ── 演出（ジュース）レイヤー: ルール・数値・セーブ・通信には触らず、手応えだけを足す ──
   01 ヒットストップ / 05 数字ポップ / 06 キルコンボ / 09 ジェムのHUD吸い込み＋バッジ弾み /
   11 被弾点滅 / 12 遅れて減るHPゴーストバー / 14 ボス撃破スローモーション / 15 レベルアップ文字 */
const JUICE = {
  hitstopT: 0, slowT: 0, combo: 0, comboT: 0, comboPop: 0, flyN: 0, ghostHp: null, ghostDelay: 0,
  hitstop(s){ this.hitstopT = Math.max(this.hitstopT, Math.min(s, .14)); },
  slowmo(s){ this.slowT = Math.max(this.slowT, Math.min(s, .8)); },
  reset(){ this.hitstopT = 0; this.slowT = 0; this.combo = 0; this.comboT = 0; this.comboPop = 0; this.ghostHp = null; this.ghostDelay = 0; const c = document.getElementById('comboText'); if (c) c.style.display = 'none'; },
  onKill(e){
    this.combo++; this.comboT = 2.4; this.comboPop = 1;
    if (e.type === 'boss') { this.hitstop(.12); this.slowmo(.7); }
    else if (e.type === 'miniboss') { this.hitstop(.08); this.slowmo(.4); }
    else if (e.elite) this.hitstop(.05);
    if (this.combo > 0 && this.combo % 25 === 0) { const lp = localPlayer(); if (lp) addText(lp.x, lp.y - 56, this.combo + ' COMBO!', '#ffd94d', 24); }
  },
  tick(dt){ /* 実時間で進める（ヒットストップ/スロー中も表示は止めない） */
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    this.comboPop = Math.max(0, this.comboPop - dt * 5);
    const c = document.getElementById('comboText');
    if (c) {
      if (this.combo >= 3 && this.comboT > 0) {
        c.style.display = 'block';
        const s = (1 + this.comboPop * .45).toFixed(3);
        c.style.transform = `translateX(-50%) scale(${s})`;
        const txt = this.combo + ' COMBO!';
        if (c.textContent !== txt) c.textContent = txt;
      } else c.style.display = 'none';
    }
  },
  bumpBadge(){
    const b = document.getElementById('lvBadge'); if (!b) return;
    b.classList.add('bump'); setTimeout(() => b.classList.remove('bump'), 140);
  },
  flyGem(wx, wy){ /* 09: 拾ったジェムがXPバー/Lvバッジへ飛び、届くとバッジが弾む（ワールド内マグネットとは別のHUD演出） */
    if (this.flyN >= 6) return;
    if (typeof QLEVEL !== 'undefined' && QLEVEL === 2 && Math.random() < .5) return;
    const layer = document.getElementById('hudFly'), badge = document.getElementById('lvBadge');
    if (!layer || !badge || typeof cam === 'undefined') return;
    const lr = layer.getBoundingClientRect(), br = badge.getBoundingClientRect();
    if (!lr.width) return;
    const sx = wx - cam.x, sy = wy - cam.y + 46; /* hud はヘッダー分(46px)下から始まる */
    const tx = br.left - lr.left + br.width / 2 - 5, ty = br.top - lr.top + br.height / 2 - 5;
    const d = document.createElement('div'); d.className = 'hudFlyDot';
    d.style.left = '0px'; d.style.top = '0px'; d.style.transform = `translate(${sx}px,${sy}px)`;
    layer.appendChild(d); this.flyN++;
    const anim = d.animate([
      { transform: `translate(${sx}px,${sy}px) scale(1)`, opacity: 1 },
      { transform: `translate(${(sx + tx) / 2}px,${Math.min(sy, ty) - 42}px) scale(.9)`, opacity: 1, offset: .55 },
      { transform: `translate(${tx}px,${ty}px) scale(.45)`, opacity: .9 }
    ], { duration: 380, easing: 'cubic-bezier(.3,.6,.4,1)' });
    const done = () => { d.remove(); this.flyN = Math.max(0, this.flyN - 1); this.bumpBadge(); };
    if (anim && anim.finished) anim.finished.then(done).catch(done); else setTimeout(done, 400);
  }
};
window.__JUICE = JUICE;

/* ── ダメージ ── */
function addText(x, y, txt, color, size){
  /* 軽量化: 最軽量時は通常ダメージ数字（数値のみ）を間引く。
     クリティカル等の文字列表示は残す */
  if (QLEVEL === 2 && typeof txt === 'number' && Math.random() < .6) return;
  if (texts.length > 46) texts.shift();
  texts.push({ x: x + rand(-6, 6), y, txt, color: color || '#fff', size: size || 14, ttl: .8, max: .8, pop: 1 });
}
/* FX再構築(2026-12-12): 形(星/破片/火花/丸)・重力・抗力・回転を持つ粒子。
   技法: 固定上限プール＋明暗混色＋短寿命 (github.com/lucemia/game-dna /
   github.com/renegaderocks/horde-times の pooled Points 方式を考え方のみ採用)。
   parts は 2D/Pixi/3D(Points) 共通なので全モードに効く。上限520で大群でもfps維持。 */
function addParts(x, y, n, color, spd, size, opt){
  opt = opt || {};
  n = Math.max(1, Math.round(n * Q_PART_STEPS[QLEVEL])); /* 軽量化: 自動品質で発生数を絞る */
  const cols = opt.colors || [color];
  for (let i = 0; i < n; i++) {
    if (parts.length >= 520) return;
    const a = (opt.ang != null ? opt.ang + rand(-(opt.spread || .7), opt.spread || .7) : rand(0, TAU));
    const v = rand(spd * .25, spd) * (opt.fast && i % 4 === 0 ? 1.55 : 1);
    const life = rand(.34, opt.life || .78);
    const shape = opt.shape || (i % 7 === 0 ? 'star' : i % 5 === 0 ? 'shard' : i % 3 === 0 ? 'spark' : 'dot');
    parts.push({ x: x + rand(-3, 3), y: y + rand(-3, 3),
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - (opt.up != null ? opt.up : 34),
      ttl: life, max: life, color: cols[i % cols.length],
      size: rand(size * .55, size * 1.25), shape,
      grav: opt.grav != null ? opt.grav : 150, drag: opt.drag != null ? opt.drag : 2.6,
      rot: rand(0, TAU), vr: rand(-9, 9) });
  }
}
function stepParts(dt){
  for (const p of parts) {
    const dr = Math.exp(-(p.drag != null ? p.drag : 2.6) * dt);
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= dr; p.vy = p.vy * dr + (p.grav != null ? p.grav : 150) * dt;
    p.rot = (p.rot || 0) + (p.vr || 0) * dt; p.ttl -= dt;
  }
  parts = parts.filter(p => p.ttl > 0);
}
function dropGems(x, y, xp){
  let rest = xp;
  while (rest >= 25) { gems.push({ x: x + rand(-14, 14), y: y + rand(-14, 14), val: 25, vx: 0, vy: 0, ph: rand(0, TAU), age: 0 }); rest -= 25; }
  while (rest >= 5) { gems.push({ x: x + rand(-14, 14), y: y + rand(-14, 14), val: 5, vx: 0, vy: 0, ph: rand(0, TAU), age: 0 }); rest -= 5; }
  while (rest >= 1) { gems.push({ x: x + rand(-16, 16), y: y + rand(-16, 16), val: 1, vx: 0, vy: 0, ph: rand(0, TAU), age: 0 }); rest -= 1; }
  if (gems.length > 420) { compressGems(); if (gems.length > 420) gems.splice(0, gems.length - 420); }
}
/* ── ジェム圧縮（意見対応 2026-11-22 qa_otaku01） ──
   大発生の後などに未回収ジェムが地面に大量に残り、画面が数百個のジェムで埋まる問題への対策。
   地面のジェム数が上限を超えたら、「地面に残り続けているジェム」だけを対象に、
   近くのジェム同士を合算して既存階梯（1=青／5=緑／25=ピンク）の高額ジェムへまとめる。
   合算は 25/5/1 への再分解で行うため合計経験値は厳密に不変。落下・生成仕様、敵のドロップ量、
   磁石の範囲・回収仕様は一切変更しない。
   圧縮対象の条件（即回収できる状況のジェムを勝手に動かさないため）:
     ・生成から GEM_LINGER_SEC 秒以上 経過して地面に滞留している
     ・全プレイヤーの磁石範囲（+余裕 GEM_SAFE_MARGIN）より外にある（吸着中・回収圏内は除外）
     ・宝箱の全回収フラグ（vac）付きでない、死んでいない
   協力ゲストはホスト権威（スナップショット同期）なので圧縮しない。 */
const GEM_COMPRESS_LIMIT = 150;   // 地面ジェムがこの数を超えたら圧縮を試みる
const GEM_COMPRESS_TARGET = 120;  // 圧縮で目指す上限
const GEM_MERGE_RADIUS = 110;     // 「近くのジェム」とみなす距離
const GEM_LINGER_SEC = 3;         // 滞留とみなす経過秒数
const GEM_SAFE_MARGIN = 30;       // 磁石範囲に足す安全余裕（この内側のジェムは触らない）
function gemPiecesFor(sum){ // 合計 sum を既存階梯 25/5/1 に分解した額面リスト（合計は厳密に不変）
  const out = []; let r = sum;
  while (r >= 25) { out.push(25); r -= 25; }
  while (r >= 5) { out.push(5); r -= 5; }
  while (r >= 1) { out.push(1); r -= 1; }
  return out;
}
function gemEligibleForCompress(g){
  if (!g || g.dead || g.vac) return false;
  if ((g.age || 0) < GEM_LINGER_SEC) return false;
  for (const p of alivePlayers()) {
    const mr = magnetR(p) + GEM_SAFE_MARGIN;
    if (dist2(g.x, g.y, p.x, p.y) <= mr * mr) return false;
  }
  return true;
}
function mergeGemGroup(group){ // group を重心1点の高額ジェム群へ置き換える。合計 val は不変。減った個数を返す
  let sum = 0, cx = 0, cy = 0, maxAge = 0;
  for (const g of group) { sum += g.val; cx += g.x * g.val; cy += g.y * g.val; if ((g.age || 0) > maxAge) maxAge = g.age || 0; }
  const pieces = gemPiecesFor(sum);
  if (pieces.length >= group.length) return 0;
  cx /= sum; cy /= sum;
  const dead = new Set(group);
  gems = gems.filter(g => !dead.has(g));
  for (const v of pieces) gems.push({ x: cx + rand(-10, 10), y: cy + rand(-10, 10), val: v, vx: 0, vy: 0, ph: rand(0, TAU), age: maxAge });
  return group.length - pieces.length;
}
function compressGems(){
  if (NET.role === 'guest') return 0;
  if (gems.length <= GEM_COMPRESS_LIMIT) return 0;
  let removed = 0, guard = 0;
  /* 第1段: 近接クラスタごとに合算（最も滞留したジェムを種に、半径内の対象ジェムをまとめる） */
  while (gems.length > GEM_COMPRESS_TARGET && guard++ < 80) {
    const elig = gems.filter(gemEligibleForCompress);
    if (elig.length < 2) break;
    elig.sort((a, b) => (b.age || 0) - (a.age || 0));
    const seed = elig[0];
    const cluster = elig.filter(g => dist2(g.x, g.y, seed.x, seed.y) <= GEM_MERGE_RADIUS * GEM_MERGE_RADIUS);
    if (cluster.length < 2) break; // 種が孤立 → 第2段（全体合算）へ
    const n = mergeGemGroup(cluster);
    if (n <= 0) break;
    removed += n;
  }
  /* 第2段: 散らばって近接合算できない場合も上限以下にするため、滞留の古い順にまとめて合算する
     （対象条件は第1段と同じ＝滞留＋磁石圏外のみ。位置は合算グループの重心） */
  guard = 0;
  while (gems.length > GEM_COMPRESS_TARGET && guard++ < 80) {
    const elig = gems.filter(gemEligibleForCompress);
    if (elig.length < 2) break;
    elig.sort((a, b) => (b.age || 0) - (a.age || 0) || a.val - b.val);
    const chunk = []; let sum = 0;
    for (const g of elig) { chunk.push(g); sum += g.val; if (sum >= 25 || chunk.length >= 25) break; }
    if (chunk.length < 2) break;
    const n = mergeGemGroup(chunk);
    if (n <= 0) break;
    removed += n;
  }
  return removed;
}
/* ── 宝箱ドロップ（第6弾・運営調整で大幅に抑制） ──
   エリート 8%（ラッキーダイスで +5%/Lv）／中ボス 50%／ボスは確定。
   場に出ている宝箱は最大2個まで: 上限時は宝箱ではなく経験値ジェムの小山に変換する */
const CHEST_FIELD_MAX = 2;
const ELITE_CHEST_RATE = .08, MINIBOSS_CHEST_RATE = .5, LUCK_CHEST_BONUS = .05;
function chestCount(){ let n = 0; for (const pk of pickups) if (pk.kind === 'chest') n++; return n; }
function dropChest(x, y, gemFallback){
  if (chestCount() >= CHEST_FIELD_MAX) { dropGems(x, y, gemFallback || 30); return false; }
  pickups.push({ x, y, kind: 'chest', ph: 0 });
  return true;
}
function damageEnemy(e, dmg, kx, ky, src){
  if (e.dead) return;
  let crit = false;
  if (src && Math.random() < critRate(src)) { crit = true; dmg *= critDmgMul(src); }
  if (e.type === 'armor') dmg *= .55; // よろいカブトの甲羅は全ダメージを軽減
  e.hp -= dmg; e.flash = crit ? .15 : .09; /* 07: クリティカルはフラッシュを強く・長く */
  if (kx) { const km = src ? (1 + .35 * (src.passives.knock || 0)) * (CHARS[src.char] ? (CHARS[src.char].knock || 1) : 1) : 1; e.vx += kx * km; e.vy += ky * km; }
  if (crit) addText(e.x, e.y - e.r - 6, Math.round(dmg) + '!', '#ff9d3c', 19);
  else addText(e.x, e.y - e.r - 4, Math.round(dmg), dmg >= 40 ? '#ffd94d' : '#ffffff', dmg >= 40 ? 17 : 13.5);
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e){
  if (e.dead) return;
  e.dead = true; S.kills++;
  JUICE.onKill(e); /* 01/06/14: ヒットストップ・コンボ・ボス撃破スロー（演出のみ） */
  meta.stats.kills++; metaDirty = true; addDailyProg('kills', 1); dexKill(e.type);
  if (e.type === 'boss' || e.type === 'miniboss') { meta.stats.bossKills++; addDailyProg('boss', 1); }
  if (e.rich) dropGems(e.x, e.y, 12); // 「大発生」イベントの敵はジェム多め
  const colors = { mouse: '#5a5f7d', bat: '#8a6cff', slime: '#4be0b0', slimeS: '#4be0b0', shroom: '#c084fc', ghost: '#ffb347', boss: '#ff8ab0',
    crab: '#ff8a5c', jelly: '#7fd4ff', shell: '#d9c9a8', kappa: '#4be07a', lantern: '#ffb37c', crow: '#5a6cff',
    magma: '#ff5d3d', golem: '#a89a86', imp: '#ff6b9d', miniboss: '#c084fc',
    snowman: '#eaf6ff', icefox: '#a8e6ff', penguin: '#ffd94d', wraith: '#c9a6ff', meteor: '#a89a86', starbit: '#ffe94d',
    bee: '#ffd94d', ameba: '#7be495', amebaS: '#7be495', frog: '#5cd65c', armor: '#8a94a6' };
  /* FX再構築: 敵ファミリー別パレット（水棲=泡青/火山=炎/雪=氷白/虚空=紫星/森=緑金…）。
     段階強化: 通常16→エリート36→中ボス64→ボス120＋多重リング。コンボでも増える */
  const fam = { crab:['#ff8a5c','#ffd0a8','#7fd4ff','#5a2c18'], jelly:['#7fd4ff','#d8f6ff','#38b6ff','#123a5c'],
    shell:['#d9c9a8','#fff3d0','#8a7a5c','#3a2c18'], kappa:['#4be07a','#c8ffd8','#1a7a3c','#0d2c18'],
    magma:['#ff5d3d','#ffd23d','#ff2d00','#2a0d08'], imp:['#ff6b9d','#ffd23d','#c2185b','#2a0d1c'],
    golem:['#a89a86','#e8e0d0','#6a5f4c','#241c12'], meteor:['#ffb37c','#ffe9a8','#8a7a6a','#1c1410'],
    snowman:['#eaf6ff','#ffffff','#a8e6ff','#2c4a6a'], icefox:['#a8e6ff','#ffffff','#38b6ff','#123a5c'],
    penguin:['#ffd94d','#ffffff','#38b6ff','#1c2c4a'], wraith:['#c9a6ff','#ffffff','#6d28d9','#12062a'],
    starbit:['#ffe94d','#ffffff','#ffb800','#4a2c00'], ghost:['#ffb347','#fff3d0','#c9a6ff','#2a1c3c'],
    bat:['#8a6cff','#d8ccff','#3a2c7a','#0d0820'], crow:['#5a6cff','#a8c8ff','#1c244a','#080c1c'],
    slime:['#4be0b0','#d0fff0','#1a9a72','#0d2c22'], slimeS:['#4be0b0','#d0fff0','#1a9a72','#0d2c22'],
    ameba:['#7be495','#e0ffd8','#2c9a4c','#0d2c18'], amebaS:['#7be495','#e0ffd8','#2c9a4c','#0d2c18'],
    frog:['#5cd65c','#e0ffd0','#1a7a2c','#0d2c12'], bee:['#ffd94d','#ffffff','#3a2c10','#1c1408'],
    shroom:['#c084fc','#f0d8ff','#7a3ca8','#1c0d2c'], lantern:['#ffb37c','#ffe9a8','#ff7a2e','#3c1c08'],
    mouse:['#9aa0c0','#e8eaf8','#5a5f7d','#141824'], armor:['#c8d2e8','#ffffff','#8a94a6','#141c2e'],
    boss:['#ff8ab0','#ffd94d','#ffffff','#2a2140'], miniboss:['#c084fc','#ffd94d','#ffffff','#1c0d2c'] };
  const pal = e.gold ? ['#ffd94d','#fff7a8','#ffffff','#7a4a00'] : (fam[e.type] || [colors[e.type] || '#aaa', '#ffffff', '#2a2140']);
  const comboBoost = Math.min(14, Math.floor((JUICE.combo || 0) / 8));
  const killN = e.type === 'boss' ? 110 : e.type === 'miniboss' ? 62 : e.elite ? 36 : 15 + comboBoost;
  addParts(e.x, e.y, killN, pal[0], e.type === 'boss' ? 340 : e.elite ? 240 : 185, e.type === 'boss' ? 6 : 4.8,
    { colors: pal, life: e.type === 'boss' ? 1.15 : .85, fast: true, up: 46 });
  if (e.elite || e.type === 'miniboss' || e.type === 'boss')
    fx.push({ type: 'ring', x: e.x, y: e.y, r: e.type === 'boss' ? 190 : e.type === 'miniboss' ? 130 : 86,
      ttl: .5, max: .5, color: e.gold ? '#ffd94d' : pal[0] });
  if (e.type === 'boss') {
    S.shake = Math.max(S.shake, 16); sfx.boom();
    addParts(e.x, e.y, 30, '#ffffff', 380, 5.5, { shape: 'spark', life: .9, fast: true });
    addParts(e.x, e.y, 22, '#2a2140', 240, 7, { shape: 'shard', life: 1.2, grav: 320 });
    fx.push({ type: 'ring', x: e.x, y: e.y, r: 270, ttl: .75, max: .75, color: '#ffffff' });
    fx.push({ type: 'ring', x: e.x, y: e.y, r: 130, ttl: .45, max: .45, color: '#ffd94d' });
    dropGems(e.x, e.y, 130);
    dropChest(e.x, e.y, 60); // ボスは確定（場の上限時はジェムに変換）
    showBanner(`👑 ${stageDef().bossName} を たおした！`);
    document.getElementById('bossWrap').style.display = 'none';
    if (S.bossRef === e) S.bossRef = null;
    return;
  }
  if (e.type === 'miniboss') {
    if (S.miniRef === e) S.miniRef = null;
    S.shake = Math.max(S.shake, 7); sfx.boom();
    dropGems(e.x, e.y, 60);
    if (Math.random() < MINIBOSS_CHEST_RATE && dropChest(e.x, e.y, 40)) showBanner('🎁 中ボスをたおした！ 宝箱だ！');
    else showBanner('💎 中ボスをたおした！');
    return;
  }
  if (e.elite) { // エリート報酬：大量ジェム＋まれに宝箱（8%＋幸運で+5%/Lv）
    if (e.gold) { // 第11弾: 金のエリートは宝箱確定（場の上限時はジェム120に変換）＋大量ジェム
      dropGems(e.x, e.y, e.xp + 80);
      if (dropChest(e.x, e.y, 120)) showBanner('🎁 金のエリートが宝箱を落とした！');
    } else {
      dropGems(e.x, e.y, e.xp + 25);
      if (Math.random() < ELITE_CHEST_RATE + LUCK_CHEST_BONUS * luckLv() && dropChest(e.x, e.y, 30)) showBanner('🎁 エリートが宝箱を落とした！');
    }
  }
  if (e.type === 'slime') {
    for (let i = 0; i < 2; i++) {
      const s = spawnEnemy('slimeS', e.x + rand(-16, 16), e.y + rand(-16, 16), 1);
      if (s) { s.hp = ENEMY_TYPES.slimeS.hp * hpScale(); s.maxHp = s.hp; }
    }
    dropGems(e.x, e.y, e.xp + bonusDrop());
  } else if (e.type === 'ameba') {
    for (let i = 0; i < 3; i++) {
      const s = spawnEnemy('amebaS', e.x + rand(-18, 18), e.y + rand(-18, 18), 1);
      if (s) { s.hp = ENEMY_TYPES.amebaS.hp * hpScale(); s.maxHp = s.hp; }
    }
    dropGems(e.x, e.y, e.xp + bonusDrop());
  } else if (e.type === 'shroom') {
    explodeShroom(e); dropGems(e.x, e.y, e.xp + bonusDrop());
  } else if (e.type === 'magma') {
    explodeMagma(e); dropGems(e.x, e.y, e.xp + bonusDrop());
  } else if (!e.elite) {
    dropGems(e.x, e.y, e.xp + bonusDrop());
  } else if (e.type !== 'slime' && e.type !== 'shroom' && e.type !== 'magma') {
    dropGems(e.x, e.y, e.xp);
  }
}
/* 通常敵は確率で 2〜5 値の追加ジェムを落とす（時間経過で確率アップ） */
function bonusDrop(){ return Math.random() < .35 + Math.min(.25, S.time / 2400) ? 2 + Math.floor(Math.random() * 4) : 0; }
function explodeMagma(e){
  addParts(e.x, e.y, 18, '#ff7a3d', 220, 5);
  fx.push({ type: 'ring', x: e.x, y: e.y, r: 62, ttl: .22, max: .22, color: '#ff7a3d' });
  sfx.boom();
  for (const p of alivePlayers()) {
    if (dist2(p.x, p.y, e.x, e.y) < 62 * 62) damagePlayer(p, 16 * dmgScale());
  }
}
function explodeShroom(e){
  clouds.push({ x: e.x, y: e.y, r: 72, ttl: 3.5, max: 3.5 });
  addParts(e.x, e.y, 16, '#b06cff', 190, 5);
  sfx.boom();
}
function damagePlayer(p, dmg){
  if (!p || !p.alive || p.hurtT > 0 || S.state !== 'play') return;
  dmg *= 1 - .06 * (p.passives.guard || 0);   // まもりの鈴
  dmg *= 1 - (p.mGuardUp || 0);              // 第17弾: 星屑の鎧（ショップ恒久強化）
  p.hp -= dmg; p.hurtT = .35;
  if ((p.passives.thorns || 0) > 0) { // とげのマント: 周囲の敵へ反射ダメージ
    const ref = dmg * .5 * p.passives.thorns + 4;
    fx.push({ type: 'ring', x: p.x, y: p.y, r: 110, ttl: .22, max: .22, color: '#ff8ab0' });
    for (const e of enemies) {
      if (e.dead) continue;
      if (dist2(p.x, p.y, e.x, e.y) < 120 * 120) {
        const ka = Math.atan2(e.y - p.y, e.x - p.x);
        damageEnemy(e, ref, Math.cos(ka) * 170, Math.sin(ka) * 170, p);
      }
    }
  }
  if (p === localPlayer()) { S.hurtFlash = .55; S.shake = Math.max(S.shake, 5); }
  sfx.hurt();
  addParts(p.x, p.y, 8, '#ff5d7a', 170, 4);
  if (p.hp <= 0) { p.hp = 0; onPlayerDown(p); }
}
/* プレイヤーが倒れたとき：協力なら観戦→30秒復活、ソロなら復活の鈴 or ゲームオーバー */
function onPlayerDown(p){
  if (coopMode) {
    p.alive = false; p.reviveT = 30;
    showBanner(`💫 ${CHARS[p.char].name} が ダウン！`);
    if (players.every(q => !q.alive)) gameOver(false);
  } else if (p.bellUsed < (p.mBell || 0)) {
    p.bellUsed++; p.hp = Math.floor(maxHp(p) * .5); p.hurtT = 1.2;
    showBanner(`🔔 復活の鈴が ${CHARS[p.char].name} を救った！`);
    sfx.levelup();
    addParts(p.x, p.y, 22, '#ffe94d', 200, 4.5);
  } else {
    gameOver(false);
  }
}

/* ── 武器 ── */
function nearestEnemy(x, y, maxD, exclude){
  let best = null, bd = maxD * maxD;
  for (const e of enemies) {
    if (e.dead || (exclude && exclude.has(e))) continue;
    const d = dist2(x, y, e.x, e.y);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
function fireWeapons(dt){
  for (const p of activePlayers()) {
    if (!p.alive) continue;
    for (const w of p.weapons) fireWeapon(p, w, dt);
  }
}
/* 第7弾: 敵が一番密集している場所を探す（棘雨・スタンプの落下地点）。exclude は既に狙った地点の配列 */
function densestCluster(cx, cy, radius, maxDist, exclude){
  const cands = [];
  for (const e of enemies) { if (!e.dead && dist2(cx, cy, e.x, e.y) < maxDist * maxDist) cands.push(e); }
  if (!cands.length) return null;
  const step = Math.max(1, Math.ceil(cands.length / 48));
  let best = null, bestN = -1;
  for (let i = 0; i < cands.length; i += step) {
    const e = cands[i];
    if (exclude && exclude.some(pt => dist2(pt.x, pt.y, e.x, e.y) < radius * radius * .64)) continue;
    let n = 0;
    for (const o of cands) if (dist2(e.x, e.y, o.x, o.y) < radius * radius) n++;
    if (n > bestN) { bestN = n; best = e; }
  }
  return best || cands[0];
}
function fireWeapon(p, w, dt){
  const st = WEAPONS[w.id].lv[w.lv - 1];
  const dm = dmgMul(p);
  if (w.id === 'orbit' || w.id === 'lunaorb') {
    const isLuna = w.id === 'lunaorb';
    const br = isLuna ? 24 : 15, kb = isLuna ? 340 : 130;
    p.orbitAng += st.rot * dt;
    for (const e of enemies) {
      if (e.dead || e.orbitCd > 0) continue;
      for (let i = 0; i < st.count; i++) {
        const a = p.orbitAng + (i / st.count) * TAU;
        const bx = p.x + Math.cos(a) * st.radius, by = p.y + Math.sin(a) * st.radius;
        if (dist2(bx, by, e.x, e.y) < (br + e.r) * (br + e.r)) {
          e.orbitCd = .38;
          const ka = Math.atan2(e.y - p.y, e.x - p.x);
          damageEnemy(e, st.dmg * dm, Math.cos(ka) * kb, Math.sin(ka) * kb, p);
          break;
        }
      }
    }
    return;
  }
  if (w.id === 'uraura' || w.id === 'ursanct') {
    /* UR専用: 常時展開オーラ。範囲内の敵へ0.35秒ごとに継続ダメージ（進化形は鈍足つき） */
    const isSanct = w.id === 'ursanct';
    for (const e of enemies) {
      if (e.dead || e.auraCd > 0) continue;
      if (dist2(p.x, p.y, e.x, e.y) < (st.radius + e.r) * (st.radius + e.r)) {
        e.auraCd = .35;
        const ka = Math.atan2(e.y - p.y, e.x - p.x);
        damageEnemy(e, st.dmg * dm, Math.cos(ka) * 60, Math.sin(ka) * 60, p);
        if (isSanct) { e.slowT = Math.max(e.slowT, .45); e.slowMul = Math.min(e.slowMul, .7); }
        if (Math.random() < .3) addParts(e.x, e.y, 2, isSanct ? '#ff9de2' : '#b7a6ff', 70, 3);
      }
    }
    return;
  }
  if (w.id === 'morb' || w.id === 'planetorb') {
    /* 第10弾: まほうのオーブ。自分の周りをゆっくり回る球体が接触ダメージ＋強ノックバック（進化形は惑星級） */
    const isPlanet = w.id === 'planetorb';
    const br = isPlanet ? 24 : 17, kb = isPlanet ? 400 : 260;
    p.morbAng += st.rot * dt;
    for (const e of enemies) {
      if (e.dead || e.morbCd > 0) continue;
      for (let i = 0; i < st.count; i++) {
        const a = p.morbAng + (i / st.count) * TAU;
        const bx = p.x + Math.cos(a) * st.radius, by = p.y + Math.sin(a) * st.radius;
        if (dist2(bx, by, e.x, e.y) < (br + e.r) * (br + e.r)) {
          e.morbCd = .42;
          const ka = Math.atan2(e.y - p.y, e.x - p.x);
          damageEnemy(e, st.dmg * dm, Math.cos(ka) * kb, Math.sin(ka) * kb, p);
          addParts(bx, by, 3, isPlanet ? '#ffd94d' : '#c9a6ff', 120, 3);
          break;
        }
      }
    }
    return;
  }
  p.cds[w.id] = (p.cds[w.id] || 0) - dt;
  if (p.cds[w.id] > 0) return;
  if (w.id === 'compass') {
    const target = nearestEnemy(p.x, p.y, 610);
    if (!target) { p.cds[w.id] = .1; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const n = st.count + projBonus(p);
    // Keep a centre shot aimed at the threat, interleave the next volley.
    const base = Math.atan2(target.y - p.y, target.x - p.x);
    const offset = w.halfStep ? Math.PI / n : 0;
    w.halfStep = !w.halfStep;
    for (let i = 0; i < n; i++) {
      const a = base + i * TAU / n + (i ? offset : 0);
      projs.push({ pid: ++S.pidSeq, own: p, type: 'star', x: p.x, y: p.y,
        vx: Math.cos(a) * 560, vy: Math.sin(a) * 560, dmg: st.dmg * dm,
        pierce: st.pierce, ttl: 1.12, hitSet: new Set() });
    }
    sfx.shoot();
  } else if (w.id === 'star' || w.id === 'galaxy') {
    const isGal = w.id === 'galaxy';
    const tgt = nearestEnemy(p.x, p.y, 640);
    if (!tgt) { p.cds[w.id] = .12; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const n = st.count + projBonus(p);
    for (let i = 0; i < n; i++) {
      const t2 = i === 0 ? tgt : (nearestEnemy(p.x, p.y, 640, new Set([tgt])) || tgt);
      const a = Math.atan2(t2.y - p.y, t2.x - p.x) + (i - (n - 1) / 2) * .09;
      projs.push({ pid: ++S.pidSeq, own: p, type: 'star', x: p.x, y: p.y, vx: Math.cos(a) * (isGal ? 780 : 540), vy: Math.sin(a) * (isGal ? 780 : 540), dmg: st.dmg * dm, pierce: st.pierce, ttl: isGal ? 1.3 : 1.1, big: isGal ? 1 : 0, hitSet: new Set() });
    }
    sfx.shoot();
  } else if (w.id === 'comet' || w.id === 'meteor') {
    if (!nearestEnemy(p.x, p.y, 700)) { p.cds[w.id] = .15; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const n = st.count + projBonus(p);
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      projs.push({ pid: ++S.pidSeq, own: p, type: 'comet', x: p.x + Math.cos(a) * 18, y: p.y + Math.sin(a) * 18, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130, dmg: st.dmg * dm, aoe: st.aoe, ttl: 2.6, seed: rand(0, TAU) });
    }
    sfx.shoot();
  } else if (w.id === 'thunder' || w.id === 'zeus') {
    const first = nearestEnemy(p.x, p.y, 540);
    if (!first) { p.cds[w.id] = .15; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const hitSet = new Set(); let cur = first; const pts = [{ x: p.x, y: p.y - 10 }];
    for (let c = 0; c < st.chains && cur; c++) {
      pts.push({ x: cur.x, y: cur.y });
      hitSet.add(cur);
      damageEnemy(cur, st.dmg * dm, 0, 0, p);
      addParts(cur.x, cur.y, 5, '#ffe94d', 150, 3.5);
      cur = nearestEnemy(cur.x, cur.y, 155, hitSet);
    }
    fx.push({ type: 'bolt', pts, ttl: .16, max: .16 });
    sfx.thunder();
  } else if (w.id === 'urjudge' || w.id === 'urwrath') {
    /* UR専用: 画面内（range内）の敵すべてに星の落雷＋ノックバック */
    const targets = enemies.filter(e => !e.dead && dist2(p.x, p.y, e.x, e.y) < st.range * st.range);
    if (!targets.length) { p.cds[w.id] = .2; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const kb = w.id === 'urwrath' ? 320 : 240;
    let drawn = 0;
    for (const e of targets) {
      const ka = Math.atan2(e.y - p.y, e.x - p.x);
      damageEnemy(e, st.dmg * dm, Math.cos(ka) * kb, Math.sin(ka) * kb, p);
      if (drawn < 36) { // エフェクトは近い36体まで（大群でも重くしない）
        fx.push({ type: 'bolt', pts: [{ x: e.x + rand(-10, 10), y: e.y - 330 }, { x: e.x, y: e.y }], ttl: .2, max: .2 });
        drawn++;
      }
      if (Math.random() < .4) addParts(e.x, e.y, 3, '#ffe94d', 140, 3.5);
    }
    fx.push({ type: 'ring', x: p.x, y: p.y, r: 60, ttl: .25, max: .25, color: '#ff9de2' });
    sfx.thunder(); beep(70, 40, .3, 'triangle', .4);
  } else if (w.id === 'bolt' || w.id === 'tempest') {
    const isTempest = w.id === 'tempest';
    const tgt = nearestEnemy(p.x, p.y, 640);
    if (!tgt) { p.cds[w.id] = .15; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const targets = [tgt];
    if (isTempest) { // 進化形は近い敵を最大 count 体まで同時に討つ
      const used = new Set([tgt]);
      while (targets.length < st.count) {
        const nx = nearestEnemy(p.x, p.y, 640, used);
        if (!nx) break;
        used.add(nx); targets.push(nx);
      }
    }
    for (const t2 of targets) {
      fx.push({ type: 'bolt', pts: [{ x: t2.x + rand(-14, 14), y: t2.y - 320 }, { x: t2.x, y: t2.y }], ttl: .2, max: .2 });
      fx.push({ type: 'ring', x: t2.x, y: t2.y, r: st.aoe, ttl: .2, max: .2, color: isTempest ? '#c9a6ff' : '#ffe94d' });
      damageEnemy(t2, st.dmg * dm, 0, 0, p);
      for (const e of enemies) {
        if (e.dead || e === t2) continue;
        if (dist2(t2.x, t2.y, e.x, e.y) < st.aoe * st.aoe) damageEnemy(e, st.dmg * dm * .5, 0, 0, p);
      }
      addParts(t2.x, t2.y, 8, isTempest ? '#c9a6ff' : '#ffe94d', 170, 4);
    }
    sfx.thunder(); beep(90, 45, .22, 'triangle', .4);
  } else if (w.id === 'rain' || w.id === 'tenrai') {
    const isTenrai = w.id === 'tenrai';
    const inRange = enemies.filter(e => !e.dead && dist2(p.x, p.y, e.x, e.y) < 460 * 460);
    if (!inRange.length) { p.cds[w.id] = .2; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const picked = new Set();
    const n = Math.min(st.count, inRange.length);
    for (let i = 0; i < n; i++) {
      let t = null;
      for (let tries = 0; tries < 8 && !t; tries++) { const c = inRange[(Math.random() * inRange.length) | 0]; if (!picked.has(c)) t = c; }
      if (!t) t = inRange[i % inRange.length];
      picked.add(t);
      fx.push({ type: 'bolt', pts: [{ x: t.x + rand(-10, 10), y: t.y - 300 }, { x: t.x, y: t.y }], ttl: .18, max: .18 });
      fx.push({ type: 'ring', x: t.x, y: t.y, r: st.aoe, ttl: .18, max: .18, color: isTenrai ? '#ffe94d' : '#8fd8ff' });
      damageEnemy(t, st.dmg * dm, 0, 0, p);
      for (const e of enemies) {
        if (e.dead || e === t) continue;
        if (dist2(t.x, t.y, e.x, e.y) < st.aoe * st.aoe) damageEnemy(e, st.dmg * dm * .5, 0, 0, p);
      }
      addParts(t.x, t.y, 5, isTenrai ? '#ffe94d' : '#8fd8ff', 150, 3.5);
    }
    sfx.thunder();
  } else if (w.id === 'arrow' || w.id === 'moonbow') {
    const isBow = w.id === 'moonbow';
    if (!nearestEnemy(p.x, p.y, 700)) { p.cds[w.id] = .12; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const n = st.count + projBonus(p);
    const used = new Set();
    for (let i = 0; i < n; i++) {
      const tgt = nearestEnemy(p.x, p.y, 700, used) || nearestEnemy(p.x, p.y, 700);
      if (tgt) used.add(tgt);
      const a = Math.atan2(p.dirY, p.dirX) + (i - (n - 1) / 2) * .3;
      projs.push({ pid: ++S.pidSeq, own: p, type: 'arrow', x: p.x, y: p.y, vx: Math.cos(a) * 250, vy: Math.sin(a) * 250, dmg: st.dmg * dm, pierce: st.pierce || 0, ttl: 2.4, tgt: tgt || null, seed: rand(0, TAU), big: isBow ? 1 : 0, hitSet: new Set() });
    }
    beep(700, 1050, .05, 'square', .08);
  } else if (w.id === 'fan' || w.id === 'galefan') {
    const tgt = nearestEnemy(p.x, p.y, 520);
    if (!tgt) { p.cds[w.id] = .12; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const baseA = Math.atan2(tgt.y - p.y, tgt.x - p.x);
    const n = st.count + projBonus(p);
    for (let i = 0; i < n; i++) {
      const a = baseA + (i - (n - 1) / 2) * .16;
      projs.push({ pid: ++S.pidSeq, own: p, type: 'fan', x: p.x, y: p.y, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620, dmg: st.dmg * dm, pierce: st.pierce !== undefined ? st.pierce : 1, ttl: .42, big: w.id === 'galefan' ? 1 : 0, hitSet: new Set() });
    }
    beep(480, 900, .06, 'triangle', .1);
  } else if (w.id === 'ice' || w.id === 'blizzard') {
    const tgt = nearestEnemy(p.x, p.y, 660);
    if (!tgt) { p.cds[w.id] = .1; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const baseA = Math.atan2(tgt.y - p.y, tgt.x - p.x);
    const n = (w.id === 'blizzard' ? 2 : 1) + projBonus(p);
    for (let i = 0; i < n; i++) {
      const a = baseA + (i - (n - 1) / 2) * .11;
      projs.push({ pid: ++S.pidSeq, own: p, type: 'ice', x: p.x, y: p.y, vx: Math.cos(a) * 580, vy: Math.sin(a) * 580, dmg: st.dmg * dm, pierce: st.pierce, ttl: 1.15, slow: st.slow, slowDur: st.slowDur, hitSet: new Set() });
    }
    beep(1150, 1500, .05, 'sine', .1);
  } else if (w.id === 'leaf' || w.id === 'typhoon') {
    const tgt = nearestEnemy(p.x, p.y, 700);
    p.cds[w.id] = 1.5 * cdMul(p);
    const baseA = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.atan2(p.dirY, p.dirX);
    for (let i = 0; i < st.count; i++) {
      const a = baseA + (i - (st.count - 1) / 2) * .38;
      projs.push({ pid: ++S.pidSeq, type: 'leaf', x: p.x, y: p.y, vx: Math.cos(a) * 530, vy: Math.sin(a) * 530, dmg: st.dmg * dm, ttl: 3.2, owner: p, phase: 'out', traveled: 0, range: st.range, hitSet: new Set(), spin: rand(0, TAU) });
    }
    beep(520, 760, .07, 'triangle', .12);
  } else if (w.id === 'nova' || w.id === 'supernova' || w.id === 'urbarrage' || w.id === 'urstorm') {
    const isUR = w.id === 'urbarrage' || w.id === 'urstorm';
    p.cds[w.id] = st.cd * cdMul(p);
    const n = st.count + projBonus(p);
    const off = rand(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * TAU;
      projs.push({ pid: ++S.pidSeq, own: p, type: 'nova', x: p.x, y: p.y, vx: Math.cos(a) * (isUR ? 520 : 430), vy: Math.sin(a) * (isUR ? 520 : 430), dmg: st.dmg * dm, pierce: st.pierce || 0, ttl: isUR ? 1.0 : .85, big: isUR ? 1 : 0, hitSet: new Set() });
    }
    fx.push({ type: 'ring', x: p.x, y: p.y, r: 44, ttl: .22, max: .22, color: '#c9a6ff' });
    beep(880, 1320, .1, 'sine', .16);
  } else if (w.id === 'flame' || w.id === 'inferno') {
    p.cds[w.id] = st.cd * cdMul(p);
    const fa = Math.atan2(p.dirY, p.dirX);
    fx.push({ type: 'cone', x: p.x, y: p.y, ang: fa, range: st.range, ttl: .22, max: .22 });
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d > st.range + e.r) continue;
      let da = Math.atan2(e.y - p.y, e.x - p.x) - fa;
      while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
      if (Math.abs(da) < .62) damageEnemy(e, st.dmg * dm, Math.cos(fa) * 110, Math.sin(fa) * 110, p);
    }
    for (let i = 0; i < 10; i++) {
      if (Math.random() >= Q_PART_STEPS[QLEVEL]) continue; /* 軽量化: 自動品質で発生数を絞る */
      const a = fa + rand(-.5, .5), v = rand(120, st.range * 1.4);
      parts.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ttl: rand(.2, .45), max: .45, color: ['#ff9d5c', '#ff5d3d', '#ffd94d'][i % 3], size: rand(3, 6) });
    }
    beep(300, 90, .18, 'sawtooth', .14);
  } else if (w.id === 'trap' || w.id === 'galaxmine') {
    const mineCount = projs.filter(q => q.type === 'mine' && q.own === p).length;
    if (mineCount >= st.max) { p.cds[w.id] = .3; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    projs.push({ pid: ++S.pidSeq, own: p, type: 'mine', x: p.x + rand(-24, 24), y: p.y + rand(-24, 24), vx: 0, vy: 0, dmg: st.dmg * dm, aoe: st.aoe, ttl: 24, armT: .5, spin: rand(0, TAU), big: w.id === 'galaxmine' ? 1 : 0 });
    beep(340, 220, .06, 'square', .1);
  } else if (w.id === 'saw' || w.id === 'gigasaw') {
    // 常時回転する近接武器（fireWeapons から毎フレーム呼ばれる）
    p.sawAng += st.rot * dt;
    for (const e of enemies) {
      if (e.dead || e.sawCd > 0) continue;
      for (let i = 0; i < st.count; i++) {
        const a = p.sawAng + (i / st.count) * TAU;
        const bx = p.x + Math.cos(a) * st.radius, by = p.y + Math.sin(a) * st.radius;
        if (dist2(bx, by, e.x, e.y) < ((st.blade || 21) + e.r) * ((st.blade || 21) + e.r)) {
          e.sawCd = .32;
          const ka = Math.atan2(e.y - p.y, e.x - p.x);
          damageEnemy(e, st.dmg * dm, Math.cos(ka) * 210, Math.sin(ka) * 210, p);
          addParts(bx, by, 3, '#d7e3f2', 130, 3);
          break;
        }
      }
    }
    return;
  } else if (w.id === 'missile' || w.id === 'starfleet') {
    if (!nearestEnemy(p.x, p.y, 720)) { p.cds[w.id] = .15; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const n = st.count + projBonus(p);
    const used = new Set();
    for (let i = 0; i < n; i++) {
      const tgt = nearestEnemy(p.x, p.y, 720, used) || nearestEnemy(p.x, p.y, 720);
      if (tgt) used.add(tgt);
      const a = rand(0, TAU);
      projs.push({ pid: ++S.pidSeq, own: p, type: 'missile', x: p.x, y: p.y - 6, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90 - 60, dmg: st.dmg * dm, aoe: st.aoe, ttl: 2.4, tgt: tgt || null, seed: rand(0, TAU) });
    }
    sfx.shoot(); beep(980, 1400, .07, 'square', .09);
  } else if (w.id === 'wave' || w.id === 'bigbang') {
    p.cds[w.id] = st.cd * cdMul(p);
    projs.push({ pid: ++S.pidSeq, own: p, type: 'wave', x: p.x, y: p.y, vx: 0, vy: 0, dmg: st.dmg * dm, r: 18, range: st.range, ttl: st.range / 330 + .1, hitSet: new Set() });
    fx.push({ type: 'ring', x: p.x, y: p.y, r: 30, ttl: .25, max: .25, color: '#7fd4ff' });
    beep(180, 60, .3, 'sine', .3);
  } else if (w.id === 'familiar' || w.id === 'dragon') {
    p.cds[w.id] = st.cd * cdMul(p);
    const n = st.count;
    for (let i = 0; i < n; i++) {
      projs.push({ pid: ++S.pidSeq, own: p, type: 'fam', x: p.x + rand(-20, 20), y: p.y - 26 + rand(-8, 8), vx: 0, vy: 0, dmg: st.dmg * dm, ttl: st.dur, seed: rand(0, TAU), big: w.id === 'dragon' ? 1 : 0 });
    }
    beep(660, 990, .09, 'sine', .14);
  } else if (w.id === 'turret' || w.id === 'starcannon') {
    const tCount = projs.filter(q => q.type === 'turret' && q.own === p).length;
    if (tCount >= st.max) { p.cds[w.id] = .4; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    projs.push({ pid: ++S.pidSeq, own: p, type: 'turret', x: p.x + rand(-30, 30), y: p.y + rand(-30, 30), vx: 0, vy: 0, dmg: st.dmg * dm, ttl: st.dur, rate: st.rate, fireT: .3, spin: rand(0, TAU), big: w.id === 'starcannon' ? 1 : 0 });
    beep(300, 500, .07, 'square', .1);
  } else if (w.id === 'scythe' || w.id === 'moonreaper') {
    const tgt = nearestEnemy(p.x, p.y, 720);
    p.cds[w.id] = 1.9 * cdMul(p);
    const baseA = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.atan2(p.dirY, p.dirX);
    for (let i = 0; i < st.count; i++) {
      const a = baseA + (i - (st.count - 1) / 2) * .5;
      projs.push({ pid: ++S.pidSeq, type: 'scythe', x: p.x, y: p.y, vx: Math.cos(a) * 470, vy: Math.sin(a) * 470, dmg: st.dmg * dm, ttl: 3.6, owner: p, phase: 'out', traveled: 0, range: st.range, hitSet: new Set(), spin: rand(0, TAU), big: w.id === 'moonreaper' ? 1 : 0 });
    }
    beep(240, 480, .09, 'sawtooth', .12);
  } else if (w.id === 'trail' || w.id === 'prominence') {
    p.cds[w.id] = st.cd * cdMul(p);
    if (!p.moving) return; // 動いている間だけ炎の道を残す
    projs.push({ pid: ++S.pidSeq, own: p, type: 'patch', x: p.x, y: p.y + 6, vx: 0, vy: 0, dmg: st.dmg * dm, r: st.r, ttl: st.dur, tickT: 0, big: w.id === 'prominence' ? 1 : 0 });
  } else if (w.id === 'vortex' || w.id === 'horizon') {
    /* 第6弾: 重力場を最寄りの敵の位置に設置。上限到達中は置かない */
    const active = projs.filter(q => q.type === 'vortex' && q.own === p).length;
    if (active >= st.max) { p.cds[w.id] = .3; return; }
    const tgt = nearestEnemy(p.x, p.y, 760);
    if (!tgt) { p.cds[w.id] = .2; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    projs.push({ pid: ++S.pidSeq, own: p, type: 'vortex', x: tgt.x, y: tgt.y, vx: 0, vy: 0, dmg: st.dmg * dm, r: st.radius, ttl: st.dur, tickT: 0, spin: rand(0, TAU), big: w.id === 'horizon' ? 1 : 0 });
    beep(150, 55, .28, 'sine', .22);
  } else if (w.id === 'beam' || w.id === 'prismend') {
    /* 第6弾: 直線レーザー。最寄りの敵から順に count 本を別々の敵へ向けて撃つ */
    const isEnd = w.id === 'prismend';
    const first = nearestEnemy(p.x, p.y, st.range + 60);
    if (!first) { p.cds[w.id] = .15; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const used = new Set(); const targets = [];
    let cur = first;
    while (cur && targets.length < st.count) { targets.push(cur); used.add(cur); cur = nearestEnemy(p.x, p.y, st.range + 60, used); }
    const width = isEnd ? 46 : 30;
    for (const t2 of targets) {
      const a = Math.atan2(t2.y - p.y, t2.x - p.x);
      const ca = Math.cos(a), sa = Math.sin(a);
      fx.push({ type: 'beam', x: p.x, y: p.y, ang: a, range: st.range, ttl: .18, max: .18, big: isEnd ? 1 : 0 });
      for (const e of enemies) {
        if (e.dead) continue;
        const ex = e.x - p.x, ey = e.y - p.y;
        const along = ex * ca + ey * sa;
        if (along < -e.r || along > st.range + e.r) continue;
        const perp = Math.abs(-ex * sa + ey * ca);
        if (perp < width + e.r) damageEnemy(e, st.dmg * dm, ca * 120, sa * 120, p);
      }
    }
    beep(1250, 280, .16, 'sawtooth', .12);
  } else if (w.id === 'thornrain' || w.id === 'noir') {
    /* 第7弾・るあ専用: 敵の群れの上に黒薔薇の棘ゾーンを発生させる（継続ダメージ＋鈍足。進化形は広く長く残る薔薇園） */
    const isNoir = w.id === 'noir';
    const tgt = densestCluster(p.x, p.y, st.range, 780);
    if (!tgt) { p.cds[w.id] = .25; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    projs.push({ pid: ++S.pidSeq, own: p, type: 'thorn', x: tgt.x, y: tgt.y, vx: 0, vy: 0, dmg: st.dmg * dm, r: st.range, ttl: st.dur, tickT: 0, slow: st.slow, slowDur: st.slowDur, spin: rand(0, TAU), big: isNoir ? 1 : 0 });
    fx.push({ type: 'ring', x: tgt.x, y: tgt.y, r: st.range * .6, ttl: .3, max: .3, color: '#e58bb1' });
    addParts(tgt.x, tgt.y, isNoir ? 16 : 10, '#2a2438', 120, 4);
    addParts(tgt.x, tgt.y, 6, '#e58bb1', 90, 3);
    beep(520, 240, .16, 'triangle', .14);
  } else if (w.id === 'darkslash' || w.id === 'tenha') {
    /* 第7弾・たいち専用: 黒雷の斬撃。基礎形は前方扇状の大斬撃、進化形は全方位の回転斬り。命中した敵から黒雷が連鎖 */
    const isTenha = w.id === 'tenha';
    if (!nearestEnemy(p.x, p.y, st.range + 90)) { p.cds[w.id] = .15; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const fa = Math.atan2(p.dirY, p.dirX);
    fx.push({ type: 'slash', x: p.x, y: p.y, ang: fa, range: st.range, ttl: .24, max: .24, full: isTenha ? 1 : 0 });
    const hitSet = new Set();
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d > st.range + e.r) continue;
      if (!isTenha) {
        let da = Math.atan2(e.y - p.y, e.x - p.x) - fa;
        while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
        if (Math.abs(da) > .85) continue;
      }
      hitSet.add(e);
      const ka = Math.atan2(e.y - p.y, e.x - p.x);
      damageEnemy(e, st.dmg * dm, Math.cos(ka) * 260, Math.sin(ka) * 260, p);
      if (Math.random() < .5) addParts(e.x, e.y, 3, '#8a7dff', 150, 3.5);
    }
    /* 黒雷の連鎖: 命中した敵から近くの未命中へ飛ぶ（威力半分） */
    let cur = hitSet.size ? [...hitSet][hitSet.size - 1] : null;
    const pts = cur ? [{ x: cur.x, y: cur.y }] : [];
    for (let c = 0; c < st.chains && cur; c++) {
      const nx = nearestEnemy(cur.x, cur.y, 165, hitSet);
      if (!nx) break;
      hitSet.add(nx);
      pts.push({ x: nx.x, y: nx.y });
      damageEnemy(nx, st.dmg * dm * .5, 0, 0, p);
      addParts(nx.x, nx.y, 4, '#4a3d8f', 130, 3.5);
      cur = nx;
    }
    if (pts.length > 1) fx.push({ type: 'bolt', pts, ttl: .18, max: .18 });
    S.shake = Math.max(S.shake, isTenha ? 6 : 4);
    beep(160, 60, .22, 'sawtooth', .2); sfx.thunder();
  } else if (w.id === 'pawstamp' || w.id === 'mofu') {
    /* 第7弾・すい専用: 巨大な肉球スタンプが敵の群れに落ちる（範囲＋大ノックバック）。進化形は連続スタンプ＋命中数で微回復 */
    const isMofu = w.id === 'mofu';
    const first = densestCluster(p.x, p.y, st.aoe, 740);
    if (!first) { p.cds[w.id] = .25; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const usedPts = [];
    let totalHits = 0;
    for (let sIdx = 0; sIdx < (st.count || 1); sIdx++) {
      const tgt = sIdx === 0 ? first : densestCluster(p.x, p.y, st.aoe, 740, usedPts);
      if (!tgt) break;
      usedPts.push({ x: tgt.x, y: tgt.y });
      fx.push({ type: 'stamp', x: tgt.x, y: tgt.y, r: st.aoe, ttl: .34, max: .34 });
      fx.push({ type: 'ring', x: tgt.x, y: tgt.y, r: st.aoe * .8, ttl: .28, max: .28, color: '#ff9db8' });
      for (const e of enemies) {
        if (e.dead) continue;
        if (dist2(tgt.x, tgt.y, e.x, e.y) < (st.aoe + e.r) * (st.aoe + e.r)) {
          const ka = Math.atan2(e.y - tgt.y, e.x - tgt.x);
          damageEnemy(e, st.dmg * dm, Math.cos(ka) * 400, Math.sin(ka) * 400, p);
          totalHits++;
          if (Math.random() < .4) addParts(e.x, e.y, 2, '#ffc4d6', 110, 3);
        }
      }
    }
    if (isMofu && totalHits > 0 && p.alive) { // モフモフの癒し: 命中1体につき+2、1回あたり最大+30
      const heal = Math.min(30, totalHits * 2);
      if (heal > 0 && p.hp < maxHp(p)) { p.hp = Math.min(maxHp(p), p.hp + heal); addText(p.x, p.y - 32, '+' + heal, '#7be495', 15); }
    }
    S.shake = Math.max(S.shake, 5);
    beep(220, 70, .2, 'sine', .3);
  } else if (w.id === 'holyfeather' || w.id === 'seraphim') {
    /* 第16弾・セラフィア専用: 聖なる羽根を近くの敵へ（貫通・複数同時） */
    const isSer = w.id === 'seraphim';
    const tgt = nearestEnemy(p.x, p.y, 660);
    if (!tgt) { p.cds[w.id] = .12; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const n = st.count + projBonus(p);
    for (let i = 0; i < n; i++) {
      const t2 = i === 0 ? tgt : (nearestEnemy(p.x, p.y, 660, new Set([tgt])) || tgt);
      const a = Math.atan2(t2.y - p.y, t2.x - p.x) + (i - (n - 1) / 2) * .08;
      projs.push({ pid: ++S.pidSeq, own: p, type: 'feather', x: p.x, y: p.y, vx: Math.cos(a) * 600, vy: Math.sin(a) * 600, dmg: st.dmg * dm, pierce: st.pierce, ttl: 1.15, big: isSer ? 1 : 0, spin: a, hitSet: new Set() });
    }
    beep(880, 1320, .1, 'sine', .08);
  } else if (w.id === 'hellorb' || w.id === 'pandemonium') {
    /* 第16弾・ルシフェル専用: 追尾する地獄の火球（爆発＋燃焼ゾーン） */
    if (!nearestEnemy(p.x, p.y, 720)) { p.cds[w.id] = .15; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const n = st.count || 1;
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      projs.push({ pid: ++S.pidSeq, own: p, type: 'hellorb', x: p.x + Math.cos(a) * 18, y: p.y + Math.sin(a) * 18, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120, dmg: st.dmg * dm, aoe: st.aoe, burn: st.burn * dm, burnDur: st.burnDur, ttl: 2.8, seed: rand(0, TAU), big: w.id === 'pandemonium' ? 1 : 0 });
    }
    beep(140, 70, .2, 'sawtooth', .12);
  } else if (w.id === 'kagura' || w.id === 'yaoyorozu') {
    /* 第17弾・タマモ専用: 神楽のお札が近くの敵へ扇状に飛び、貫通する（進化形は八百万の大群） */
    const isEvo = w.id === 'yaoyorozu';
    const tgt = nearestEnemy(p.x, p.y, 700);
    if (!tgt) { p.cds[w.id] = .12; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const n = st.count + projBonus(p);
    const baseA = Math.atan2(tgt.y - p.y, tgt.x - p.x);
    for (let i = 0; i < n; i++) {
      const a = baseA + (n > 1 ? (i / (n - 1) - .5) * .42 : 0);
      projs.push({ pid: ++S.pidSeq, own: p, type: 'ofuda', x: p.x, y: p.y, vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, dmg: st.dmg * dm, pierce: st.pierce, ttl: 1.05, big: isEvo ? 1 : 0, spin: a, hitSet: new Set() });
    }
    beep(1180, 1560, .07, 'sine', .1);
  } else if (w.id === 'mshower' || w.id === 'gmeteor') {
    /* 第10弾: メテオシャワー。敵の群れの頭上に隕石を落とし、着弾地点に燃焼ゾーンを残す（進化形は巨大・多数） */
    const isGrand = w.id === 'gmeteor';
    const first = densestCluster(p.x, p.y, st.aoe, 800);
    if (!first) { p.cds[w.id] = .25; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    const usedPts = [];
    for (let i = 0; i < st.count; i++) {
      const tgt = i === 0 ? first : densestCluster(p.x, p.y, st.aoe, 800, usedPts);
      if (!tgt) break;
      usedPts.push({ x: tgt.x, y: tgt.y });
      projs.push({ pid: ++S.pidSeq, own: p, type: 'mfall', x: tgt.x, y: tgt.y, vx: 0, vy: 0, dmg: st.dmg * dm, aoe: st.aoe, burn: st.burn * dm, burnDur: st.burnDur, ttl: 5, fallT: .55, fallMax: .55, big: isGrand ? 1 : 0 });
    }
    beep(180, 60, .25, 'sawtooth', .12);
  } else if (w.id === 'frost' || w.id === 'abzero') {
    /* 第10弾: フロストノヴァ。周囲へ冷気の衝撃波: ダメージ＋凍結（完全停止） */
    const isAbs = w.id === 'abzero';
    let any = false;
    for (const e of enemies) { if (!e.dead && dist2(p.x, p.y, e.x, e.y) < (st.range + 60) * (st.range + 60)) { any = true; break; } }
    if (!any) { p.cds[w.id] = .15; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    fx.push({ type: 'ring', x: p.x, y: p.y, r: st.range, ttl: .32, max: .32, color: '#9fe8ff' });
    fx.push({ type: 'ring', x: p.x, y: p.y, r: st.range * .55, ttl: .24, max: .24, color: '#e8fbff' });
    for (const e of enemies) {
      if (e.dead) continue;
      if (dist2(p.x, p.y, e.x, e.y) < (st.range + e.r) * (st.range + e.r)) {
        const ka = Math.atan2(e.y - p.y, e.x - p.x);
        damageEnemy(e, st.dmg * dm, Math.cos(ka) * 90, Math.sin(ka) * 90, p);
        e.freezeT = Math.max(e.freezeT || 0, st.freeze);
        if (Math.random() < .5) addParts(e.x, e.y, 3, '#bfeaff', 90, 3);
      }
    }
    S.shake = Math.max(S.shake, isAbs ? 4 : 2);
    beep(1400, 500, .18, 'sine', .16);
  } else if (w.id === 'bfly' || w.id === 'bflystorm') {
    /* 第10弾: ホーミングバタフライ。敵を追う蝶を放つ（進化形は消滅時に爆発） */
    if (!nearestEnemy(p.x, p.y, 760)) { p.cds[w.id] = .15; return; }
    p.cds[w.id] = st.cd * cdMul(p);
    for (let i = 0; i < st.count; i++) {
      projs.push({ pid: ++S.pidSeq, own: p, type: 'bfly', x: p.x + rand(-22, 22), y: p.y - 24 + rand(-8, 8), vx: rand(-60, 60), vy: rand(-60, 60), dmg: st.dmg * dm, aoe: st.aoe || 0, ttl: st.dur, seed: rand(0, TAU), big: w.id === 'bflystorm' ? 1 : 0 });
    }
    beep(760, 1180, .08, 'sine', .1);
  }
}
function updateProjectiles(dt){
  for (const p of projs) {
    p.ttl -= dt;
    if (p.type === 'comet' || p.type === 'hellorb') {
      const tgt = nearestEnemy(p.x, p.y, 460);
      if (tgt) {
        const want = Math.atan2(tgt.y - p.y, tgt.x - p.x), cur = Math.atan2(p.vy, p.vx);
        let da = want - cur; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
        const na = cur + clamp(da, -7.5 * dt, 7.5 * dt), sp = Math.min(Math.hypot(p.vx, p.vy) + 620 * dt, 430);
        p.vx = Math.cos(na) * sp; p.vy = Math.sin(na) * sp;
      }
      if (Math.random() < .6 * Q_PART_STEPS[QLEVEL]) parts.push({ x: p.x, y: p.y, vx: rand(-16, 16), vy: rand(-16, 16), ttl: .3, max: .3, color: p.type === 'hellorb' ? '#c77dff' : '#ffb37c', size: 3 });
    }
    if (p.type === 'mfall') {
      /* 第10弾: 隕石。fallT の間は予告サークルのみ、0で着弾して爆発＋燃焼ゾーンを残す */
      p.fallT -= dt;
      if (p.fallT > 0) continue;
      p.dead = true;
      explodeMeteor(p);
      continue;
    }
    if (p.type === 'mine') {
      if (p.ttl <= 0) { explodeMine(p); p.dead = true; continue; }
      p.armT -= dt;
      if (p.armT <= 0) {
        for (const e of enemies) {
          if (!e.dead && dist2(p.x, p.y, e.x, e.y) < (46 + e.r) * (46 + e.r)) { explodeMine(p); p.dead = true; break; }
        }
      }
      continue;
    }
    if (p.type === 'wave') {
      if (p.ttl <= 0) { p.dead = true; continue; }
      p.r += 330 * dt;
      for (const e of enemies) {
        if (e.dead || p.hitSet.has(e)) continue;
        const d = Math.sqrt(dist2(p.x, p.y, e.x, e.y));
        if (Math.abs(d - p.r) < 30 + e.r) {
          p.hitSet.add(e);
          const ka = Math.atan2(e.y - p.y, e.x - p.x);
          damageEnemy(e, p.dmg, Math.cos(ka) * 170, Math.sin(ka) * 170, p.own);
        }
      }
      if (p.r >= p.range) p.dead = true;
      continue;
    }
    if (p.type === 'fam') {
      if (p.ttl <= 0) { p.dead = true; continue; }
      const o = p.own;
      const tgt = nearestEnemy(p.x, p.y, 540);
      let tx, ty;
      if (tgt) { tx = tgt.x; ty = tgt.y; }
      else if (o) { const wt = performance.now() / 700 + p.seed; tx = o.x + Math.cos(wt) * 46; ty = o.y - 30 + Math.sin(wt) * 10; }
      else { tx = p.x; ty = p.y; }
      const dx = tx - p.x, dy = ty - p.y, dd = Math.hypot(dx, dy) || 1, sp = 440;
      p.vx += (dx / dd * sp - p.vx) * Math.min(1, dt * 7);
      p.vy += (dy / dd * sp - p.vy) * Math.min(1, dt * 7);
      p.x += p.vx * dt; p.y += p.vy * dt;
      for (const e of enemies) {
        if (e.dead || e.famCd > 0) continue;
        if (dist2(p.x, p.y, e.x, e.y) < (13 + e.r) * (13 + e.r)) {
          e.famCd = .45;
          damageEnemy(e, p.dmg, p.vx * .3, p.vy * .3, p.own);
          addParts(e.x, e.y, 2, '#ffe9a8', 80, 2.5);
        }
      }
      continue;
    }
    if (p.type === 'bfly') {
      /* 第10弾: 蝶は敵を追尾して体当たり（敵ごとに0.4秒のヒット間隔）。進化形は寿命で爆発 */
      if (p.ttl <= 0) { p.dead = true; if (p.big) explodeBfly(p); continue; }
      const o = p.own;
      const tgt = nearestEnemy(p.x, p.y, 560);
      let tx, ty;
      if (tgt) { tx = tgt.x; ty = tgt.y; }
      else if (o) { const wt = performance.now() / 650 + p.seed; tx = o.x + Math.cos(wt) * 52; ty = o.y - 26 + Math.sin(wt * 1.3) * 14; }
      else { tx = p.x; ty = p.y; }
      const dx = tx - p.x, dy = ty - p.y, dd = Math.hypot(dx, dy) || 1, sp = 470;
      p.vx += (dx / dd * sp - p.vx) * Math.min(1, dt * 6);
      p.vy += (dy / dd * sp - p.vy) * Math.min(1, dt * 6);
      p.x += p.vx * dt; p.y += p.vy * dt;
      for (const e of enemies) {
        if (e.dead || e.bflyCd > 0) continue;
        if (dist2(p.x, p.y, e.x, e.y) < (14 + e.r) * (14 + e.r)) {
          e.bflyCd = .4;
          damageEnemy(e, p.dmg, p.vx * .25, p.vy * .25, p.own);
          addParts(e.x, e.y, 2, '#ffc4ec', 80, 2.5);
        }
      }
      continue;
    }
    if (p.type === 'missile') {
      const tgt = (p.tgt && !p.tgt.dead) ? p.tgt : nearestEnemy(p.x, p.y, 540);
      if (tgt) {
        const want = Math.atan2(tgt.y - p.y, tgt.x - p.x), cur = Math.atan2(p.vy, p.vx);
        let da = want - cur; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
        const na = cur + clamp(da, -10.5 * dt, 10.5 * dt), sp = Math.min(Math.hypot(p.vx, p.vy) + 950 * dt, 570);
        p.vx = Math.cos(na) * sp; p.vy = Math.sin(na) * sp;
      }
      if (Math.random() < .7 * Q_PART_STEPS[QLEVEL]) parts.push({ x: p.x, y: p.y, vx: rand(-12, 12), vy: rand(-12, 12), ttl: .25, max: .25, color: '#7fd4ff', size: 2.6 });
    }
    if (p.type === 'arrow') {
      const tgt = (p.tgt && !p.tgt.dead) ? p.tgt : nearestEnemy(p.x, p.y, 560);
      if (tgt) {
        const want = Math.atan2(tgt.y - p.y, tgt.x - p.x), cur = Math.atan2(p.vy, p.vx);
        let da = want - cur; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
        const na = cur + clamp(da, -9 * dt, 9 * dt), sp = Math.min(Math.hypot(p.vx, p.vy) + 900 * dt, 600);
        p.vx = Math.cos(na) * sp; p.vy = Math.sin(na) * sp;
      }
    }
    if (p.type === 'turret') {
      if (p.ttl <= 0) { p.dead = true; continue; }
      p.fireT -= dt;
      if (p.fireT <= 0) {
        const tgt = nearestEnemy(p.x, p.y, 430);
        if (tgt) {
          p.fireT = p.rate;
          const a = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          projs.push({ pid: ++S.pidSeq, own: p.own, type: 'tshot', x: p.x, y: p.y - 8, vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, dmg: p.dmg, pierce: 0, ttl: .8, hitSet: new Set() });
          beep(900, 1300, .04, 'square', .05);
        } else p.fireT = .15;
      }
      continue;
    }
    if (p.type === 'patch') {
      if (p.ttl <= 0) { p.dead = true; continue; }
      p.tickT -= dt;
      if (p.tickT <= 0) {
        p.tickT = .3;
        for (const e of enemies) {
          if (e.dead) continue;
          if (dist2(p.x, p.y, e.x, e.y) < (p.r + e.r) * (p.r + e.r)) {
            damageEnemy(e, p.dmg, 0, 0, p.own);
            if (Math.random() < .5) addParts(e.x, e.y, 1, '#ff9d5c', 60, 3);
          }
        }
      }
      continue;
    }
    if (p.type === 'thorn') {
      /* 第7弾: 黒薔薇の棘ゾーン。0.5秒ごとに範囲内へダメージ＋鈍足（薔薇園は長く残る） */
      if (p.ttl <= 0) { p.dead = true; continue; }
      p.tickT -= dt;
      if (p.tickT <= 0) {
        p.tickT = .5;
        for (const e of enemies) {
          if (e.dead) continue;
          if (dist2(p.x, p.y, e.x, e.y) < (p.r + e.r) * (p.r + e.r)) {
            damageEnemy(e, p.dmg, 0, 0, p.own);
            e.slowT = Math.max(e.slowT, p.slowDur); e.slowMul = Math.min(e.slowMul, 1 - p.slow);
            if (Math.random() < .35) addParts(e.x, e.y, 2, '#e58bb1', 60, 3);
          }
        }
      }
      continue;
    }
    if (p.type === 'vortex') {
      /* 重力場: 範囲内の敵を中心へ引き寄せ、0.4秒ごとにダメージ。ボス級は引き寄せに強い */
      if (p.ttl <= 0) { p.dead = true; continue; }
      p.tickT -= dt;
      const doTick = p.tickT <= 0;
      if (doTick) p.tickT = .4;
      for (const e of enemies) {
        if (e.dead) continue;
        const d2 = dist2(p.x, p.y, e.x, e.y);
        if (d2 >= (p.r + e.r) * (p.r + e.r)) continue;
        const d = Math.sqrt(d2) || 1;
        const pull = (e.type === 'boss' || e.type === 'miniboss') ? 26 : e.elite ? 70 : 175;
        if (d > 14) { e.x += (p.x - e.x) / d * pull * dt; e.y += (p.y - e.y) / d * pull * dt; }
        if (doTick) damageEnemy(e, p.dmg, 0, 0, p.own);
      }
      continue;
    }
    if ((p.type === 'leaf' || p.type === 'scythe') && p.owner) {
      p.spin += dt * 11;
      if (p.phase === 'out') {
        p.traveled += Math.hypot(p.vx, p.vy) * dt;
        if (p.traveled >= p.range) { p.phase = 'back'; p.hitSet.clear(); }
      } else {
        const dx = p.owner.x - p.x, dy = p.owner.y - p.y, d = Math.hypot(dx, dy) || 1;
        const sp = 560;
        p.vx = dx / d * sp; p.vy = dy / d * sp;
        if (d < 30) p.dead = true;
      }
    }
    // 低fps時でも弾が敵をすり抜けないよう移動をサブステップ化
    const steps = Math.max(1, Math.ceil(dt / .02)), sdt = dt / steps;
    for (let s = 0; s < steps && !p.dead; s++) {
      p.x += p.vx * sdt; p.y += p.vy * sdt;
      for (const e of enemies) {
        if (e.dead) continue;
        if (p.hitSet && p.hitSet.has(e)) continue;
        const rr = (p.big ? 17 : (p.type === 'star' || p.type === 'nova' ? 9 : 11)) + e.r;
        if (dist2(p.x, p.y, e.x, e.y) < rr * rr) {
          if (p.type === 'comet' || p.type === 'missile' || p.type === 'hellorb') { if (p.type === 'hellorb') explodeHell(p); else explodeComet(p); p.dead = true; }
          else {
            damageEnemy(e, p.dmg, p.vx * .18, p.vy * .18, p.own || p.owner);
            if (p.hitSet) p.hitSet.add(e);
            if (p.type === 'ice') {
              e.slowT = Math.max(e.slowT, p.slowDur); e.slowMul = Math.min(e.slowMul, 1 - p.slow);
              addParts(e.x, e.y, 3, '#9fe8ff', 90, 3);
            }
            if (p.type === 'leaf' || p.type === 'scythe') { /* 往復とも当たる：貫通扱い */ }
            else if (p.pierce > 0) { p.pierce--; } else { p.dead = true; }
          }
          break;
        }
      }
    }
    if (p.ttl <= 0 && !p.dead) { p.dead = true; if (p.type === 'comet' || p.type === 'missile') explodeComet(p); if (p.type === 'hellorb') explodeHell(p); if (p.type === 'mine') explodeMine(p); }
  }
  projs = projs.filter(p => !p.dead);
}
/* 第10弾: 隕石の着弾（範囲ダメージ＋燃焼ゾーンを残す） */
function explodeMeteor(p){
  addParts(p.x, p.y, 14, '#ffb37c', 210, 4);
  addParts(p.x, p.y, 8, '#ff7a2e', 150, 3.5);
  fx.push({ type: 'ring', x: p.x, y: p.y, r: p.aoe, ttl: .22, max: .22, color: '#ff9d5c' });
  for (const e of enemies) if (!e.dead && dist2(p.x, p.y, e.x, e.y) < (p.aoe + e.r) * (p.aoe + e.r)) damageEnemy(e, p.dmg, (e.x - p.x) * 1.6, (e.y - p.y) * 1.6, p.own);
  if (p.burn > 0) projs.push({ pid: ++S.pidSeq, own: p.own, type: 'patch', x: p.x, y: p.y, vx: 0, vy: 0, dmg: p.burn, r: Math.round(p.aoe * .8), ttl: p.burnDur, tickT: 0, big: p.big ? 1 : 0 });
  S.shake = Math.max(S.shake, p.big ? 5 : 3);
  sfx.boom();
}
/* 第10弾: バタフライストームの消滅爆発 */
function explodeBfly(p){
  addParts(p.x, p.y, 10, '#ffc4ec', 170, 3.5);
  fx.push({ type: 'ring', x: p.x, y: p.y, r: p.aoe, ttl: .2, max: .2, color: '#ff9de2' });
  for (const e of enemies) if (!e.dead && dist2(p.x, p.y, e.x, e.y) < (p.aoe + e.r) * (p.aoe + e.r)) damageEnemy(e, p.dmg, (e.x - p.x) * 1.4, (e.y - p.y) * 1.4, p.own);
  beep(520, 900, .08, 'sine', .1);
}
function explodeMine(p){
  addParts(p.x, p.y, 14, '#ffe94d', 210, 4);
  fx.push({ type: 'ring', x: p.x, y: p.y, r: p.aoe, ttl: .2, max: .2, color: '#ffe94d' });
  for (const e of enemies) if (!e.dead && dist2(p.x, p.y, e.x, e.y) < p.aoe * p.aoe) damageEnemy(e, p.dmg, (e.x - p.x) * 2, (e.y - p.y) * 2, p.own);
  sfx.boom();
}
function explodeComet(p){
  addParts(p.x, p.y, 12, '#ff9d5c', 200, 4);
  fx.push({ type: 'ring', x: p.x, y: p.y, r: p.aoe, ttl: .18, max: .18, color: '#ffb37c' });
  for (const e of enemies) if (!e.dead && dist2(p.x, p.y, e.x, e.y) < p.aoe * p.aoe) damageEnemy(e, p.dmg, (e.x - p.x) * 2.2, (e.y - p.y) * 2.2, p.own);
  sfx.boom();
}
/* 第16弾: ヘルオーブの爆発（範囲ダメージ＋燃焼ゾーンを残す） */
function explodeHell(p){
  addParts(p.x, p.y, 12, '#b06cff', 200, 4);
  addParts(p.x, p.y, 7, '#5b2a8f', 140, 3.5);
  fx.push({ type: 'ring', x: p.x, y: p.y, r: p.aoe, ttl: .2, max: .2, color: '#b06cff' });
  for (const e of enemies) if (!e.dead && dist2(p.x, p.y, e.x, e.y) < p.aoe * p.aoe) damageEnemy(e, p.dmg, (e.x - p.x) * 2, (e.y - p.y) * 2, p.own);
  if (p.burn > 0) projs.push({ pid: ++S.pidSeq, own: p.own, type: 'patch', x: p.x, y: p.y, vx: 0, vy: 0, dmg: p.burn, r: Math.round(p.aoe * .8), ttl: p.burnDur, tickT: 0, big: p.big ? 1 : 0 });
  sfx.boom();
}

/* ── 敵・雲・ジェム更新 ── */
function nearestAlivePlayer(x, y){
  let best = null, bd = Infinity;
  for (const p of alivePlayers()) { const d = dist2(x, y, p.x, p.y); if (d < bd) { bd = d; best = p; } }
  return best;
}
function updateEnemies(dt){
  for (const e of enemies) {
    if (e.dead) continue;
    e.flash = Math.max(0, e.flash - dt); e.hitCd -= dt; e.orbitCd -= dt; e.sawCd -= dt; e.famCd -= dt; e.auraCd -= dt; e.morbCd -= dt; e.bflyCd -= dt;
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowMul = 1; }
    if (e.freezeT > 0) { // 第10弾: 凍結中は完全停止（行動・攻撃なし。ノックバックの滑りだけ残る）
      e.freezeT -= dt;
      e.x += e.vx * dt; e.y += e.vy * dt;
      e.vx *= Math.pow(.0015, dt); e.vy *= Math.pow(.0015, dt);
      continue;
    }
    const tp = nearestAlivePlayer(e.x, e.y);
    if (!tp) break;
    const dx = tp.x - e.x, dy = tp.y - e.y, d = Math.hypot(dx, dy) || 1;
    let mx = dx / d, my = dy / d;
    if (e.type === 'bat') { const s = Math.sin(S.time * 6 + e.wob); mx += -dy / d * s * .55; my += dx / d * s * .55; }
    if (e.type === 'crab') { const s = Math.sin(S.time * 3.4 + e.wob); mx += -dy / d * s * .85; my += dx / d * s * .85; }
    if (e.type === 'crow') { const s = Math.sin(S.time * 8.5 + e.wob); mx += -dy / d * s * .5; my += dx / d * s * .5; }
    if (e.type === 'lantern' || e.type === 'jelly') { const s = Math.sin(S.time * 2.1 + e.wob); mx += -dy / d * s * .3; my += dx / d * s * .3; }
    if (e.type === 'bee') { const s = Math.sin(S.time * 11 + e.wob * 3); mx += -dy / d * s * .7; my += dx / d * s * .7; }
    if (e.type === 'frog') { // どくガエル: 距離を保ちながら毒弾を吐く
      if (d < 210) { mx = -mx; my = -my; }
      else if (d < 290) { mx *= .15; my *= .15; }
      e.shootT -= dt;
      if (e.shootT <= 0 && d < 400) {
        e.shootT = 2.4;
        const sa = Math.atan2(tp.y - e.y, tp.x - e.x);
        eshots.push({ x: e.x, y: e.y - 4, vx: Math.cos(sa) * 265, vy: Math.sin(sa) * 265, dmg: e.dmg * 1.2, ttl: 2.2 });
        addParts(e.x, e.y - 4, 3, '#8aff5c', 70, 3);
      }
    }
    if (e.type === 'shroom') {
      if (e.fuse < 0 && d < 52) e.fuse = .45;
      if (e.fuse >= 0) { e.fuse -= dt; if (e.fuse < 0 && !e.dead) { killEnemy(e); continue; } }
    }
    if (e.type === 'boss') {
      e.summonT -= dt;
      if (e.summonT <= 0) { e.summonT = 6; for (let i = 0; i < 3; i++) spawnEnemy(pickType(), e.x + rand(-70, 70), e.y + rand(-70, 70), 1); }
    }
    const spdEff = e.spd * (e.slowT > 0 ? e.slowMul : 1);
    e.x += (mx * spdEff + e.vx) * dt; e.y += (my * spdEff + e.vy) * dt;
    e.vx *= Math.pow(.0015, dt); e.vy *= Math.pow(.0015, dt);
    if (d < e.r + tp.r && e.hitCd <= 0) {
      e.hitCd = .65;
      tp.x += (dx / d) * 14; tp.y += (dy / d) * 14;
      damagePlayer(tp, e.dmg);
    }
  }
  // 敵同士の軽い分離
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i]; if (a.dead) continue;
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j]; if (b.dead) continue;
      const rr = a.r + b.r, d2 = dist2(a.x, a.y, b.x, b.y);
      if (d2 < rr * rr && d2 > .01) {
        const dd = Math.sqrt(d2), push = (rr - dd) / dd * .5;
        const px = (b.x - a.x) * push, py = (b.y - a.y) * push;
        a.x -= px; a.y -= py; b.x += px; b.y += py;
      }
    }
  }
  enemies = enemies.filter(e => !e.dead);
  for (const c of clouds) c.ttl -= dt;
  clouds = clouds.filter(c => c.ttl > 0);
  for (const c of clouds) {
    for (const p of alivePlayers()) {
      if (dist2(p.x, p.y, c.x, c.y) < (c.r - 6) * (c.r - 6)) {
        p.hp -= 13 * dt;
        if (Math.random() < dt * 6) addParts(p.x, p.y - 8, 1, '#b06cff', 60, 4);
        if (p.hp <= 0) { p.hp = 0; onPlayerDown(p); }
      }
    }
  }
}
/* 敵の弾（どくガエルの毒弾など）。ホスト側でのみシミュレーションする */
function updateEshots(dt){
  for (const s of eshots) {
    s.ttl -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.ttl <= 0) { s.dead = true; continue; }
    for (const p of alivePlayers()) {
      if (dist2(s.x, s.y, p.x, p.y) < (9 + p.r) * (9 + p.r)) {
        s.dead = true;
        damagePlayer(p, s.dmg);
        addParts(s.x, s.y, 5, '#8aff5c', 110, 3.5);
        break;
      }
    }
  }
  eshots = eshots.filter(s => !s.dead);
}
function updateGems(dt){
  for (const g of gems) {
    g.age = (g.age || 0) + dt; // ジェム圧縮の滞留判定用に滞在時間を積算する
    // 最も近いプレイヤーの磁石に引かれ、そのプレイヤーが拾う（XPはチーム共有）
    let bp = null, bd2 = Infinity, bmr = 0;
    for (const p of alivePlayers()) {
      const mr = g.vac ? 1e9 : magnetR(p), d2 = dist2(g.x, g.y, p.x, p.y); /* 第17弾: vac（宝箱の全回収）は磁石範囲無制限で最寄りプレイヤーへ */
      if (d2 < mr * mr && d2 < bd2) { bd2 = d2; bp = p; bmr = mr; }
    }
    if (bp) {
      const d = Math.sqrt(bd2) || 1, sp = g.vac ? 1500 : 460 * (1 - d / (bmr + 60)) + 130;
      g.x += (bp.x - g.x) / d * sp * dt; g.y += (bp.y - g.y) / d * sp * dt;
      if (bd2 < (bp.r + 13) * (bp.r + 13)) {
        g.dead = true; sfx.pickup(); JUICE.flyGem(g.x, g.y); /* 09: HUDへの吸い込み演出 */
        const rushMul = S.gemRushT > 0 ? 2 : 1; // 第10弾: 星屑ラッシュ中はジェムの価値2倍（経験値・かけら換算の両方）
        S.gemsCollected += g.val * rushMul;
        meta.stats.gems++; metaDirty = true; addDailyProg('gems', 1);
        gainXp(g.val * rushMul * gemValMul(bp) * xpMul(bp));
        addParts(g.x, g.y, 3, '#7df9ff', 90, 3);
        if ((bp.passives.vital || 0) > 0) { // せいめいの実: ジェム25個ごとに回復
          bp.gemCnt = (bp.gemCnt || 0) + 1;
          if (bp.gemCnt >= 25) {
            bp.gemCnt = 0;
            bp.hp = Math.min(maxHp(bp), bp.hp + 2 * bp.passives.vital);
            addParts(bp.x, bp.y - 10, 4, '#7dffce', 80, 3);
          }
        }
      }
    }
  }
  gems = gems.filter(g => !g.dead);
  compressGems(); // 地面に残り続けるジェムだけを合算圧縮（合計経験値は不変・磁石/回収仕様は不変）
  if (performance.now() - lastPickupSnd > 500) pickupCombo = 0;
  for (const pk of pickups) {
    pk.ph += dt * 3;
    for (const p of alivePlayers()) {
      if (dist2(pk.x, pk.y, p.x, p.y) < 34 * 34) { pk.dead = true; openChest(p); break; }
    }
  }
  pickups = pickups.filter(p => !p.dead);
}
function gainXp(v){
  P.xp += v;
  if (P.xp >= P.xpNext && S.state === 'play') levelUpSequence();
}

/* ── レベルアップ / 宝箱 ── */
/* ── 仕様変更（第19弾相当）: 第11弾の終盤対策「無限強化」「星屑の大袋」は廃止。
   プールが尽きたら水増しせず、選択肢が無いレベルアップでは選択画面自体を出さない
   （レベルと経験値の進行だけが進み、ゲームは中断しない）。 ── */
function buildPool(p){
  const pool = [];
  for (const id in WEAPONS) {
    if (WEAPONS[id].evo) continue; // 進化形は通常候補に出さない（進化でのみ入手）
    if (WEAPONS[id].ur && !isURChar(p)) continue; // UR専用武器はURキャラの本人にだけ出す
    if (WEAPONS[id].onlyChar && p.char !== WEAPONS[id].onlyChar) continue; // キャラ完全専用武器はそのキャラの本人にだけ出す（第7弾）
    const owned = p.weapons.find(w => w.id === id);
    if (!owned && p.weapons.length < MAX_WEAPONS) pool.push({ kind: 'weapon', id, isNew: true });
    else if (owned && owned.lv < MAX_WLV) pool.push({ kind: 'weapon', id, isNew: false });
  }
  const passiveKinds = Object.keys(p.passives).filter(k => (p.passives[k] || 0) > 0).length;
  for (const id in PASSIVES) {
    const cur = p.passives[id] || 0;
    if (cur >= PASSIVES[id].max) continue;
    if (cur === 0 && passiveKinds >= MAX_PASSIVES) continue; /* 第17弾: 新規パッシブは8種まで（所持済みのレベルアップは継続可） */
    pool.push({ kind: 'passive', id });
  }
  /* 進化候補: Lv10到達＋対応パッシブ所持のときだけ出現 */
  for (const base in EVOLUTIONS) {
    const ev = EVOLUTIONS[base];
    const owned = p.weapons.find(w => w.id === base);
    if (owned && owned.lv >= MAX_WLV && (p.passives[ev.req] || 0) >= 1 && !p.weapons.some(w => w.id === ev.to)) {
      pool.push({ kind: 'evo', id: base });
    }
  }
  return pool;
}
function rollPicks(p){
  const pool = buildPool(p);
  const picks = [];
  /* 進化候補は金枠として必ず先頭に提示する */
  const evoIdx = pool.findIndex(x => x.kind === 'evo');
  if (evoIdx >= 0) picks.push(pool.splice(evoIdx, 1)[0]);
  while (picks.length < 3 && pool.length) picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  /* 水増しはしない: プールが尽きていれば 0〜2 個の実在する選択肢だけを返す */
  return picks;
}
/* ── 第17弾: レベルアップ選択の「再抽選」「スキップ」 ──
   回数はラン毎にリセットされるローカル管理（協力時は各プレイヤーが自分の分を持つ）。
   スキップは「そのまま無し」＝報酬なしで選択を終えるだけ（レベル自体は既に上がっている）。
   経験値・かけら精算（shardFrozen）には一切触れないので、既存の経済と矛盾しない。
   ゲストの再抽選はホスト権威: ゲストは {t:'reroll'} を送り、ホストが引き直して返す。
   ゲストのスキップは {t:'skip'} でホストに完了だけを伝える（何も適用しない）。
   ── 第18弾: 使える回数はショップ強化「再抽選」「スキップ」の段階で決まる ──
   未購入（Lv0）では使えず、Lv1で1回/プレイ・Lv2で2回/プレイ（上限2回は従来どおり）。
   協力時も各プレイヤーが自分のショップ段階に応じた回数を持つ（lvOps は常に自機の meta から作る）。 */
const LV_OP_MAX = 2; // 1プレイあたりの上限（ショップ強化の最大段階と一致）
const LV_OP_UPGRADE = { reroll: 'reroll', skip: 'skipop' }; // lvOps のキー → UPGRADES のキー
function lvOpLimit(kind){ return Math.max(0, Math.min(LV_OP_MAX, meta.upgrades[LV_OP_UPGRADE[kind]] || 0)); }
function freshLvOps(){ return { skip: lvOpLimit('skip'), reroll: lvOpLimit('reroll') }; }
let lvOps = freshLvOps();
let lvSession = null; // { player, cb, skipFn } 選択UIを開いている間だけ有効
function renderLvOps(){
  const row = $('lvOps'), note = $('lvOpsNote'); if (!row) return;
  if (!lvSession) { row.style.display = 'none'; if (note) note.style.display = 'none'; return; }
  row.style.display = 'flex'; if (note) note.style.display = 'block';
  const rb = $('lvRerollBtn'), sb = $('lvSkipBtn');
  const rMax = lvOpLimit('reroll'), sMax = lvOpLimit('skip');
  if (rMax <= 0) { rb.textContent = '🔒 再抽選（未解放）'; rb.disabled = true; }
  else { rb.textContent = `🔀 再抽選（あと${lvOps.reroll}回）`; rb.disabled = lvOps.reroll <= 0; }
  if (sMax <= 0) { sb.textContent = '🔒 スキップ（未解放）'; sb.disabled = true; }
  else { sb.textContent = `⏭ スキップ（あと${lvOps.skip}回）`; sb.disabled = lvOps.skip <= 0; }
  if (note) {
    const locked = [];
    if (rMax <= 0) locked.push('再抽選');
    if (sMax <= 0) locked.push('スキップ');
    note.textContent = locked.length
      ? `🔒 ${locked.join('・')}はショップの「パワーアップ」で解放・強化できます（スキップは報酬なし）`
      : '再抽選・スキップは ショップ強化の段階ぶんだけ 1プレイに使えます（スキップは報酬なし）';
  }
}
function closeLvSession(){ lvSession = null; renderLvOps(); }
/* カードUIを表示し、選択されたら cb(pk) を呼ぶ。player は表示用（Lv表示）のビルド参照。
   skipFn は「スキップ」が押されたときに選択を正常終了させる処理（呼び出し側が用意する） */
function showPickUI(player, picks, cb, skipFn){
  lvSession = { player, cb, skipFn };
  const wrap = document.getElementById('lvCards'); wrap.innerHTML = '';
  document.getElementById('lvWait').style.display = 'none';
  for (const pk of picks) {
    const b = document.createElement('button'); b.className = 'card';
    if (pk.kind === 'evo') {
      const ev = EVOLUTIONS[pk.id], ew = WEAPONS[ev.to], bw = WEAPONS[pk.id];
      b.classList.add('evoCard');
      b.innerHTML = `<div class="cIcon">${ew.icon}</div><div class="cName">⚡進化！ ${ew.name}</div><div class="cLv">✨ ${bw.name} が進化する！</div><div class="cDesc">${ew.desc}</div>`;
    } else if (pk.kind === 'weapon') {
      const w = WEAPONS[pk.id], owned = player.weapons.find(x => x.id === pk.id);
      if (pk.isNew) b.classList.add('newCard');
      let evoBadge = '';
      const evW = EVOLUTIONS[pk.id];
      if (evW && (player.passives[evW.req] || 0) >= 1 && !player.weapons.some(x => x.id === evW.to)) {
        /* 第16弾: 進化パッシブを既に持っている武器には目印（Lv10到達で進化候補に出る） */
        const curLv = owned ? owned.lv : 0;
        evoBadge = `<div class="evoBadge">${curLv >= MAX_WLV - 1 ? '⚡ 進化素材そろってる！' : '⚡ ' + PASSIVES[evW.req].name + '所持中（Lv10で進化）'}</div>`;
        b.classList.add('evoReadyCard');
      }
      b.innerHTML = `<div class="cIcon">${w.icon}</div><div class="cName">${w.name}</div><div class="cLv">${pk.isNew ? '✨ 新しい武器！' : 'Lv ' + (owned ? owned.lv : 0) + ' → ' + ((owned ? owned.lv : 0) + 1)}</div><div class="cDesc">${w.desc}</div>` + evoBadge;
    } else if (pk.kind === 'passive') {
      const ps = PASSIVES[pk.id], cur = player.passives[pk.id] || 0;
      let evoBadge = '';
      /* 第16弾: 所持している武器の進化に必要なパッシブには目印（Lv10なら「進化できる！」、未満なら「進化素材」） */
      const evKeys = Object.keys(EVOLUTIONS).filter(k => EVOLUTIONS[k].req === pk.id && player.weapons.some(x => x.id === k) && !player.weapons.some(x => x.id === EVOLUTIONS[k].to));
      if (evKeys.length) {
        const readyKey = evKeys.find(k => (player.weapons.find(x => x.id === k) || {}).lv >= MAX_WLV);
        if (readyKey) {
          evoBadge = `<div class="evoBadge">⚡ これで進化できる！<br>（${WEAPONS[readyKey].name}）</div>`;
          b.classList.add('evoReadyCard');
        } else {
          const w0 = player.weapons.find(x => x.id === evKeys[0]);
          evoBadge = `<div class="evoBadge sub">🧬 ${WEAPONS[evKeys[0]].name}（Lv${w0.lv}）の進化素材</div>`;
        }
      }
      b.innerHTML = `<div class="cIcon">${ps.icon}</div><div class="cName">${ps.name}</div><div class="cLv">Lv ${cur} → ${cur + 1}</div><div class="cDesc">${ps.desc}</div>` + evoBadge;
    } else if (pk.id === 'heal') {
      b.innerHTML = `<div class="cIcon">🍰</div><div class="cName">まほうのケーキ</div><div class="cLv">回復</div><div class="cDesc">HPを40回復する</div>`;
    } else {
      b.innerHTML = `<div class="cIcon">💎</div><div class="cName">ほしのカケラ</div><div class="cLv">ボーナス</div><div class="cDesc">経験値ジェムをその場で15個分ゲット</div>`;
    }
    b.onclick = () => { cb(pk); };
    wrap.appendChild(b);
  }
  document.getElementById('levelScr').classList.add('show');
  const lpb = document.getElementById('lvPauseBtn'); if (lpb) lpb.style.display = coopMode ? 'none' : ''; /* ポーズ導線はソロ専用（協力は同期のためポーズ不可） */
  renderLvOps();
}
document.getElementById('lvRerollBtn').onclick = () => {
  initAudio();
  if (!lvSession || lvOps.reroll <= 0) return;
  if (coopMode && NET.role === 'guest') {
    /* ゲストの再抽選はホストが引き直す（権威はホスト）。応答の choices で再描画される */
    lvOps.reroll--; renderLvOps();
    $('lvRerollBtn').disabled = true; // 連打防止（応答で再描画される）
    sendNet({ t: 'reroll' });
    beep(520, 880, .08, 'sine', .15);
    return;
  }
  lvOps.reroll--;
  beep(520, 880, .08, 'sine', .15);
  showPickUI(lvSession.player, rollPicks(lvSession.player), lvSession.cb, lvSession.skipFn);
};
document.getElementById('lvSkipBtn').onclick = () => {
  initAudio();
  if (!lvSession || lvOps.skip <= 0) return;
  lvOps.skip--;
  const fn = lvSession.skipFn;
  closeLvSession();
  beep(330, 262, .08, 'sine', .12);
  if (fn) fn();
};
function applyPick(p, pk){
  if (!pk) return;
  if (pk.kind === 'evo') {
    const ev = EVOLUTIONS[pk.id];
    const owned = ev && p.weapons.find(x => x.id === pk.id);
    if (owned) {
      owned.id = ev.to; owned.lv = MAX_WLV;
      if (p === localPlayer()) { meta.stats.evos++; metaDirty = true; saveMeta(); addDailyProg('evo', 1); dexWeapon(ev.to); }
      if (S.state !== 'over') showBanner('⚡ ' + WEAPONS[ev.to].name + ' に進化！');
      sfx.chest();
    }
  } else if (pk.kind === 'weapon') {
    const owned = p.weapons.find(x => x.id === pk.id);
    if (owned) owned.lv = Math.min(MAX_WLV, owned.lv + 1);
    else if (p.weapons.length < MAX_WEAPONS) p.weapons.push({ id: pk.id, lv: 1 });
    if (p === localPlayer()) dexWeapon(pk.id);
  } else if (pk.kind === 'passive') {
    p.passives[pk.id] = Math.min(PASSIVES[pk.id].max, (p.passives[pk.id] || 0) + 1);
    if (pk.id === 'heart') p.hp = Math.min(maxHp(p), p.hp + 20);
  } else if (pk.id === 'heal') {
    p.hp = Math.min(maxHp(p), p.hp + 40);
  } else {
    P.xp += 15; // チーム共有XPへ
  }
  if (p === localPlayer()) renderWeaponsBar();
}
/* 1レベル分を消費して選択フェーズへ（協力時は両者の選択を待ち合わせる）
   第17弾: opts.free（宝箱の「即時レベルアップ」）のときは経験値を一切消費しない。
   レベルは上がり、選択も通常どおり行えるが、貯まっていたXPはそのまま残る。
   free の回はチェーン（XPが次の必要量以上でも自動で次のレベルアップに入る）を抑止し、
   宝箱1回＝レベルアップ選択1回分にちょうど収める（残りのXPは次のジェム取得時に通常判定される） */
let lvFreePick = false;
/* 仕様変更（第19弾相当）: 選択肢が1つも無いレベルアップでは選択画面を出さない。
   レベルと経験値の進行だけが進み、ゲームは中断しない。保留中の連続レベルアップで
   途中にプールが尽きた場合も、残りは画面なしでそのまま消化する（スタックしない）。
   宝箱の「即時レベルアップ」（free）も同じ経路: プールが空なら レベル+1 だけで終わる。
   協力時: 選択肢が無い側は最初から完了扱いにする。ゲストの選択肢が空でも choices は送り、
   ゲスト側はカード無しの待機画面になる（resume で揃って復帰する）。両者とも空なら
   フェーズ自体を発生させない。 */
function levelUpSequence(opts){
  const free = !!(opts && opts.free);
  /* 行商人を開いている間はレベルアップ画面を出さない。店は z-index 8 でレベル画面（10）より
     後ろに隠れ、制限時間15秒も壁時計で進み続けるため、そのまま出すと買えなくなる。
     ここでは XP・レベルをまだ消費せず保留だけ記録し、closeMerchant 後の flush で改めて通す。
     連続レベルアップ分は XP に残っているので、flush 後のチェーンで順に消化される */
  if (S.merchant) {
    if (free) S.pendingLvFree = (S.pendingLvFree || 0) + 1;
    else S.pendingLv = true;
    return 'deferred';
  }
  if (!free) { P.xp -= P.xpNext; if (P.xp < 0) P.xp = 0; }
  P.level++; P.xpNext = xpForLevel(P.level);
  addText(P.x, P.y - 54, 'LEVEL UP!', '#8be9ff', 27); JUICE.bumpBadge(); /* 15: 光の柱（既存fx）に大きな文字を重ねる */
  lvFreePick = free;
  if (coopMode && NET.role === 'host') {
    const hostPicks = rollPicks(P);
    const guestPicks = rollPicks(P2);
    if (!hostPicks.length && !guestPicks.length) {
      /* 両者とも選択肢なし: フェーズを発生させず、保留分も画面なしで消化する。
         checkLvDone のチェーンから呼ばれた場合は 'levelup' 状態のままなので、
         終端では必ずプレイへ戻し、ゲストへも resume を送って待機を解除する */
      if (!lvFreePick && P.xp >= P.xpNext) { levelUpSequence(); return; }
      lvFreePick = false;
      if (S.state === 'levelup') { S.state = 'play'; sendNet({ t: 'resume' }); }
      return;
    }
    S.state = 'levelup'; sfx.levelup();
    for (const p of alivePlayers()) fx.push({ type: 'pillar', x: p.x, y: p.y, ttl: .8, max: .8 });
    lvPhase = { hostDone: !hostPicks.length, guestDone: !guestPicks.length, guestChoices: guestPicks };
    sendNet({ t: 'choices', picks: guestPicks });
    const hostDoneFn = () => {
      lvPhase.hostDone = true;
      closeLvSession();
      document.getElementById('lvCards').innerHTML = '';
      document.getElementById('lvWait').style.display = 'block';
      checkLvDone();
    };
    if (hostPicks.length) {
      showPickUI(P, hostPicks, pk => { applyPick(P, pk); hostDoneFn(); }, hostDoneFn); /* スキップ時も同じ完了処理（何も適用しない） */
    } else {
      /* ホスト側は選ぶものがない: 待機表示だけ出す（lvOps は出さない） */
      closeLvSession();
      document.getElementById('lvCards').innerHTML = '';
      document.getElementById('lvWait').style.display = 'block';
      const lpb2 = document.getElementById('lvPauseBtn'); if (lpb2) lpb2.style.display = 'none'; /* 協力の待機中はポーズ導線を出さない */
      document.getElementById('levelScr').classList.add('show');
    }
  } else if (coopMode && NET.role === 'guest') {
    // ゲスト側はホストからの choices 受信で UI を出す（ここには来ない想定の保険）
    S.state = 'levelup';
  } else {
    const picks = rollPicks(P);
    if (!picks.length) {
      /* 選択肢なし: 画面を出さずレベルだけ進める。保留分も画面なしで消化する。
         finishLevelUp のチェーンから呼ばれた場合は 'levelup' 状態のままなので、
         終端では必ずプレイへ戻す（gainXp 経由なら元々 'play' で無害） */
      if (!lvFreePick && P.xp >= P.xpNext) { levelUpSequence(); return; }
      lvFreePick = false;
      S.state = 'play';
      return;
    }
    S.state = 'levelup'; sfx.levelup();
    for (const p of alivePlayers()) fx.push({ type: 'pillar', x: p.x, y: p.y, ttl: .8, max: .8 });
    showPickUI(P, picks, pk => { applyPick(P, pk); finishLevelUp(); }, () => finishLevelUp()); /* スキップ: 何も選ばず終了 */
  }
}
function finishLevelUp(){
  closeLvSession();
  document.getElementById('levelScr').classList.remove('show');
  if (!lvFreePick && P.xp >= P.xpNext) {
    /* チェーン先が店の都合で保留された場合は、画面なしでプレイに戻る（保留は店を閉じた時に出る） */
    if (levelUpSequence() === 'deferred') { lvFreePick = false; S.state = 'play'; }
    return;
  }
  lvFreePick = false;
  S.state = 'play';
  flushPendingLevelUp();
}
function checkLvDone(){
  if (!lvPhase || !lvPhase.hostDone || !lvPhase.guestDone) return;
  lvPhase = null;
  closeLvSession();
  document.getElementById('levelScr').classList.remove('show');
  document.getElementById('lvWait').style.display = 'none';
  if (!lvFreePick && P.xp >= P.xpNext) {
    /* チェーン先が店の都合で保留された場合は、ゲストの待機を resume で解除してプレイに戻る */
    if (levelUpSequence() === 'deferred') { lvFreePick = false; S.state = 'play'; sendNet({ t: 'resume' }); }
    return;
  }
  lvFreePick = false;
  S.state = 'play';
  sendNet({ t: 'resume' });
  flushPendingLevelUp();
}
/* ゲストが切断したままなら、その分の選択を自動で済ませる */
function autoPickGuest(){
  if (lvPhase && !lvPhase.guestDone) {
    applyPick(P2, lvPhase.guestChoices[0]);
    lvPhase.guestDone = true;
    checkLvDone();
  }
  if (S.state === 'chest' && S.chestPicker === P2) { S.chestPicker = null; S.state = 'play'; }
}
function openChest(picker){
  /* 行商人を開いている間は宝箱画面を出さない。宝箱画面（z-10）が店（z-8）の上に被さり、
     店の制限時間も進み続けて買えなくなるため、拾った宝箱は保留し、店を閉じてから出す
     （レベルアップの保留と同じ方式。閉店時に flushPendingChest が改めてここを通す） */
  if (S.merchant) { S.pendingChest = picker; return 'deferred'; }
  S.state = 'chest'; sfx.chest();
  if (picker === localPlayer()) addDailyProg('chest', 1);
  S.chestPicker = picker;
  if (coopMode && NET.role === 'host' && picker === P2) {
    sendNet({ t: 'chest' }); // ゲスト本人が選ぶ
    return;
  }
  if (coopMode && NET.role === 'guest') return; // ゲスト側は {t:'chest'} 受信で開く
  document.getElementById('chestScr').classList.add('show');
}
function applyChestChoice(p, which){
  document.getElementById('chestScr').classList.remove('show');
  S.chestPicker = null;
  if (which === 'lv') {
    /* 第17弾: 宝箱のレベルアップは「経験値そのまま」で1回選択できる（XP消費なし）。
       仕様変更（第19弾相当）: 強化プールが空のときに選んでも事故にならないよう、
       その場合は levelUpSequence 側で「レベル+1だけ進み、選択画面は出ない」扱いになる
       （選択肢自体は常時表示のままにする設計） */
    S.state = 'play';
    levelUpSequence({ free: true });
  } else if (which === 'gems') {
    /* 第17弾: フィールドの全経験値ジェムを吸い寄せて回収する（vac フラグ→ updateGems が高速で引き寄せる）。
       回収は通常の取得経路を通るので、協力時はチーム共有XPにそのまま入る */
    let n = 0;
    for (const g of gems) { if (!g.dead && !g.vac) { g.vac = true; n++; } }
    showBanner(`💎 フィールドのジェム ${n}個が吸い寄せられてくる！`);
    sfx.pickup();
    S.state = 'play';
  } else {
    const w = p.weapons[Math.floor(Math.random() * p.weapons.length)];
    if (w && w.lv < MAX_WLV) { w.lv++; showBanner(`🔮 ${WEAPONS[w.id].name} が Lv${w.lv} に強化！`); }
    else { p.hp = maxHp(p); dropGems(p.x, p.y, 40); showBanner('🔮 最大強化ずみ！ HP全回復＋ジェム'); }
    if (p === localPlayer()) renderWeaponsBar();
    S.state = 'play';
  }
  /* 店を開いている間に保留されていたレベルアップがあれば、宝箱を閉じたここで出す
     （上の分岐でレベルアップ画面が開いた場合は、flush 側の状態チェックで何もしない） */
  flushPendingLevelUp();
}
document.getElementById('chestLvBtn').onclick = () => {
  if (NET.role === 'guest') { document.getElementById('chestScr').classList.remove('show'); sendNet({ t: 'chestpick', which: 'lv' }); return; }
  applyChestChoice(S.chestPicker || P, 'lv');
};
document.getElementById('chestRareBtn').onclick = () => {
  if (NET.role === 'guest') { document.getElementById('chestScr').classList.remove('show'); sendNet({ t: 'chestpick', which: 'rare' }); return; }
  applyChestChoice(S.chestPicker || P, 'rare');
};
document.getElementById('chestGemBtn').onclick = () => {
  if (NET.role === 'guest') { document.getElementById('chestScr').classList.remove('show'); sendNet({ t: 'chestpick', which: 'gems' }); return; }
  applyChestChoice(S.chestPicker || P, 'gems');
};

/* ── ゲームフロー ── */
const $ = id => document.getElementById(id);
/* ── 第8弾: トースト表示（一括受け取りの結果など） ── */
let toastTimer = 0;
function showToast(msg){
  const t = $('toast'); if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
function showBanner(txt){
  const b = $('banner'); b.textContent = txt; b.style.opacity = 1;
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(() => { b.style.opacity = 0; }, 2400);
}
/* バナーを即座に消す（文言・残りタイマーごと）。ラン開始/タイトル復帰で前ランの表示を持ち越さないために使う */
function hideBanner(){
  const b = $('banner'); if (!b) return;
  clearTimeout(showBanner._t); showBanner._t = null;
  b.textContent = ''; b.style.opacity = 0;
}
function renderWeaponsBar(){
  const me = localPlayer();
  const bar = $('weaponsBar'); bar.innerHTML = '';
  for (const w of me.weapons) {
    const d = document.createElement('div'); d.className = 'wIcon';
    d.innerHTML = WEAPONS[w.id].icon + `<span>${w.lv}</span>`;
    d.title = WEAPONS[w.id].name + '（タップで詳細）';
    d.dataset.weapon = w.id;
    d.onclick = () => { initAudio(); openWeaponDetail(w.id); };
    bar.appendChild(d);
  }
  /* 第14弾: 取得したパッシブ（アイテム）も武器行の上に丸アイコン＋レベルで表示する */
  const pb = $('passivesBar'); pb.innerHTML = '';
  for (const id of Object.keys(me.passives)) {
    const lv = me.passives[id] || 0, def = PASSIVES[id];
    if (!lv || !def) continue;
    const d = document.createElement('div'); d.className = 'pIcon';
    d.innerHTML = def.icon + `<span>${lv}</span>`;
    d.title = def.name + '（タップで詳細）';
    d.dataset.passive = id;
    d.onclick = () => { initAudio(); openPassiveDetail(id); };
    pb.appendChild(d);
  }
}
/* パッシブの「現在レベルでの累計効果」表記（効果量は実装値に合わせる） */
function passiveEffectLine(p, id, lv){
  switch (id) {
    case 'boots': return `移動速度 +${7 * lv}%`;
    case 'magnet': return `ジェム引き寄せ範囲 +${30 * lv}（現在の実効範囲 ${Math.round(magnetR(p))}）`;
    case 'heart': return `最大HP +${20 * lv}`;
    case 'power': return `全ての攻撃力 +${10 * lv}%`;
    case 'multi': return `弾の数 +${lv}（星・彗星・ノヴァなど）`;
    case 'regen': return `HP回復 +${(.6 * lv).toFixed(1)} / 秒`;
    case 'xpp': return `ジェム取得量 +${15 * lv}%`;
    case 'guard': return `受けるダメージ -${6 * lv}%`;
    case 'crit': return `クリティカル率 +${4 * lv}%`;
    case 'critd': return `クリティカルダメージ +${25 * lv}%`;
    case 'haste': return `武器の再使用時間 ×${Math.pow(.94, lv).toFixed(2)}（約 ${Math.round((1 - Math.pow(.94, lv)) * 100)}% 短縮）`;
    case 'gemval': return `ジェムの価値 +${20 * lv}%`;
    case 'knock': return `ノックバック +${35 * lv}%`;
    case 'thorns': return `反射ダメージ = 受けるダメージ × ${(0.5 * lv).toFixed(1)} + 4`;
    case 'luck': return `宝箱ドロップ率 +${5 * lv}% ／ エリートが出やすくなる`;
    case 'vital': return `ジェム25個拾うごとに HP +${2 * lv} 回復`;
    default: return PASSIVES[id] ? PASSIVES[id].desc : '';
  }
}
/* パッシブ詳細カード（第14弾）: 武器詳細と同じオーバーレイ・同じポーズ挙動で開く */
function openPassiveDetail(id){
  const p = localPlayer();
  const def = PASSIVES[id], lv = p.passives[id] || 0;
  if (!def || !lv) return;
  wDetailId = null;
  const evoKey = Object.keys(EVOLUTIONS).find(k => EVOLUTIONS[k].req === id);
  const evoHtml = evoKey ? `<div class="wdEvo">⚡ このパッシブは ${WEAPONS[evoKey].icon} <b>${WEAPONS[evoKey].name}</b> の進化（→ ${WEAPONS[EVOLUTIONS[evoKey].to].name}）に必要だよ</div>` : '';
  $('wDetailBody').innerHTML =
    `<div class="wdHead"><div class="wdIcon passive">${def.icon}</div><div><div class="wdName">${def.name}</div><div class="wdTags">パッシブ（アイテム） ・ Lv ${lv} / ${def.max}</div></div></div>` +
    `<div class="wdDesc">${def.desc}（1レベルごとの効果）</div>` +
    `<div class="wdStats"><div class="wdStat"><div class="k">現在レベル</div><div class="v">Lv ${lv} / ${def.max}</div></div></div>` +
    `<div class="wdEvo">✨ 現在の効果（累計）： ${passiveEffectLine(p, id, lv)}</div>` +
    evoHtml;
  $('wDetailScr').classList.add('show');
  if (!coopMode && S.state === 'play') { S.state = 'wdetail'; wDetailPaused = true; }
}
/* ── 武器詳細カード（第6弾）: プレイ中に下部HUDの武器アイコンをタップすると開く。
   数値は現在のLv・パッシブ・キャラ補正・一時バフ込みの実効値で計算する。
   ソロでは開いている間だけゲームを止める（state='wdetail'）。
   協力中はゲームを止めず、閉じるまで表示し続ける（自分の画面だけ止めると同期がずれるため） ── */
const WD_PROJ_IDS = { compass: 1, star: 1, galaxy: 1, comet: 1, meteor: 1, arrow: 1, moonbow: 1, fan: 1, galefan: 1, nova: 1, supernova: 1, urbarrage: 1, urstorm: 1, missile: 1, starfleet: 1, holyfeather: 1, seraphim: 1, kagura: 1, yaoyorozu: 1 };
const WD_FIXED_CD = { leaf: 1.5, typhoon: 1.5, scythe: 1.9, moonreaper: 1.9 };
let wDetailId = null, wDetailPaused = false;
function weaponDetailRows(p, w){
  const def = WEAPONS[w.id], st = def.lv[w.lv - 1], rows = [];
  rows.push(['威力（実効）', '' + Math.round(st.dmg * dmgMul(p))]);
  if (st.cd) rows.push(['クールダウン', (st.cd * cdMul(p)).toFixed(2) + ' 秒']);
  else if (WD_FIXED_CD[w.id]) rows.push(['クールダウン', (WD_FIXED_CD[w.id] * cdMul(p)).toFixed(2) + ' 秒']);
  if (w.id === 'orbit' || w.id === 'lunaorb') rows.push(['ヒット間隔', '0.38 秒']);
  if (w.id === 'saw' || w.id === 'gigasaw') rows.push(['ヒット間隔', '0.32 秒']);
  if (w.id === 'uraura' || w.id === 'ursanct') rows.push(['ヒット間隔', '0.35 秒']);
  if (w.id === 'vortex' || w.id === 'horizon') rows.push(['ヒット間隔', '0.4 秒']);
  if (w.id === 'thornrain' || w.id === 'noir') rows.push(['ヒット間隔', '0.5 秒']);
  if (w.id === 'morb' || w.id === 'planetorb') rows.push(['ヒット間隔', '0.42 秒']);
  if (st.freeze !== undefined) rows.push(['凍結時間', st.freeze + ' 秒']);
  if (st.burn !== undefined) rows.push(['燃焼ダメージ', '' + Math.round(st.burn * dmgMul(p)) + ' / 0.3秒（' + st.burnDur + ' 秒）']);
  if (st.count !== undefined) rows.push(['弾数・個数', '' + (st.count + (WD_PROJ_IDS[w.id] ? projBonus(p) : 0))]);
  if (w.id === 'ice' || w.id === 'blizzard') rows.push(['弾数', '' + ((w.id === 'blizzard' ? 2 : 1) + projBonus(p))]);
  if (st.chains !== undefined) rows.push(['連鎖数', '' + st.chains]);
  if (st.pierce !== undefined) rows.push(['貫通', st.pierce >= 99 ? 'すべて' : '' + st.pierce]);
  if (st.aoe !== undefined) rows.push(['爆発範囲', '' + st.aoe]);
  if (st.range !== undefined) rows.push(['射程・範囲', '' + st.range]);
  if (st.radius !== undefined) rows.push(['範囲（半径）', '' + st.radius]);
  if (st.rot !== undefined) rows.push(['回転速度', '' + st.rot]);
  if (st.slow !== undefined) rows.push(['鈍足効果', Math.round(st.slow * 100) + '% ／ ' + st.slowDur + ' 秒']);
  if (st.max !== undefined) rows.push(['設置上限', '' + st.max]);
  if (st.dur !== undefined) rows.push(['持続時間', st.dur + ' 秒']);
  if (st.rate !== undefined) rows.push(['連射間隔', st.rate + ' 秒']);
  if (st.r !== undefined) rows.push(['炎の半径', '' + st.r]);
  return rows;
}
function openWeaponDetail(id){
  const p = localPlayer();
  const w = p.weapons.find(x => x.id === id);
  if (!w || !WEAPONS[id]) return;
  const def = WEAPONS[id];
  wDetailId = id;
  const rows = weaponDetailRows(p, w);
  let tags = 'Lv ' + w.lv + ' / ' + MAX_WLV;
  if (def.ur) tags += ' ・ <span class="wdTagUR">UR専用武器</span>';
  if (def.onlyChar) tags += ' ・ <span class="wdTagUR">' + (CHARS[def.onlyChar] ? CHARS[def.onlyChar].name : '') + '専用武器</span>';
  if (def.evo) tags += ' ・ <span class="wdTagEvo">進化武器</span>';
  let evoHtml = '';
  const ev = EVOLUTIONS[id];
  if (ev) {
    const ew = WEAPONS[ev.to], ps = PASSIVES[ev.req];
    const hasPs = (p.passives[ev.req] || 0) >= 1;
    const lvOk = w.lv >= MAX_WLV;
    evoHtml = `<div class="wdEvo">⚡ 進化先： ${ew.icon} <b>${ew.name}</b><br>条件： 武器Lv10 ${lvOk ? '<span class="have">✓ 到達</span>' : `<span class="lack">（現在 Lv${w.lv}）</span>`} ／ 必要パッシブ ${ps.icon} ${ps.name} ${hasPs ? '<span class="have">✓ 所持</span>' : '<span class="lack">✗ 未所持</span>'}</div>`;
  } else if (def.evo) {
    const baseId = Object.keys(EVOLUTIONS).find(k => EVOLUTIONS[k].to === id);
    evoHtml = `<div class="wdEvo">⚡ <b>進化武器</b>${baseId ? `（${WEAPONS[baseId].icon} ${WEAPONS[baseId].name} から進化）` : ''}。これ以上の進化はないよ</div>`;
  }
  $('wDetailBody').innerHTML =
    `<div class="wdHead"><div class="wdIcon${def.evo ? ' evo' : ''}">${def.icon}</div><div><div class="wdName">${def.name}</div><div class="wdTags">${tags}</div></div></div>` +
    `<div class="wdDesc">${def.desc}</div>` +
    `<div class="wdStats">${rows.map(r => `<div class="wdStat"><div class="k">${r[0]}</div><div class="v">${r[1]}</div></div>`).join('')}</div>` +
    evoHtml;
  $('wDetailScr').classList.add('show');
  if (!coopMode && S.state === 'play') { S.state = 'wdetail'; wDetailPaused = true; }
}
function closeWeaponDetail(){
  $('wDetailScr').classList.remove('show');
  wDetailId = null;
  if (wDetailPaused) { wDetailPaused = false; if (S.state === 'wdetail') S.state = 'play'; }
}
$('wDetailCloseBtn').onclick = () => closeWeaponDetail();
$('wDetailScr').addEventListener('click', e => { if (e.target === $('wDetailScr')) closeWeaponDetail(); });
function startGame(){
  initAudio();
  coopMode = false;
  resetGame();
  window.PWPlays?.start('survivors');
  S.state = 'play';
  $('titleScr').classList.remove('show');
  $('endScr').classList.remove('show');
  $('lobbyScr').classList.remove('show');
  $('hud').style.display = 'block';
  $('bossWrap').style.display = 'none';
  $('partnerWrap').style.display = 'none';
  $('spectateMsg').style.display = 'none';
  renderWeaponsBar(); updateHud();
  /* ドロワーを開いたまま開始された場合は、開閉の遷移が無いのでここで連動ポーズに入る */
  drawerUiWasOpen = isAccountUiOpen();
  if (drawerUiWasOpen && !coopMode && S.state === 'play') { drawerPaused = true; S.state = 'drawerpause'; }
  if (isLuckyChar(P.char)) showToast('🍀 今日のラッキーキャラ！ このランは かけら+15%');
  if (isAwakened(P.char)) showToast('✨ 覚醒イラストで出発！');
}
function pauseGame(){
  if (S.state !== 'play' || coopMode) return;
  S.state = 'pause';
  $('pauseInfo').textContent = `生存 ${fmtTime(S.time)} ／ 撃破 ${S.kills} ／ Lv ${P.level}`;
  $('pauseScr').classList.add('show');
}
/* ── 意見対応: レベルアップ選択中でもポーズできるようにする。
   選択モーダル（z-index 10）がポーズボタン（HUD）を覆い、連鎖中はポーズできず
   選択直後に被弾死する報告への対策。モーダル内のボタン（と Esc/P）から
   ポーズ画面へ移り、再開すると選択肢を保持したまま選択画面へ戻る。
   ゲームの進行・バランスには触れない（停止中は従来のポーズと同じく更新が止まる）。
   協力時は同期の都合で従来どおりポーズ不可のため、この導線もソロ専用 ── */
let lvPaused = false;
function pauseFromLevelUp(){
  if (S.state !== 'levelup' || coopMode) return false;
  lvPaused = true;
  $('levelScr').classList.remove('show');
  S.state = 'pause';
  $('pauseInfo').textContent = `生存 ${fmtTime(S.time)} ／ 撃破 ${S.kills} ／ Lv ${P.level}`;
  $('pauseScr').classList.add('show');
  return true;
}
function resumeGame(){
  if (S.state !== 'pause') return;
  $('pauseScr').classList.remove('show');
  if (lvPaused) { lvPaused = false; S.state = 'levelup'; $('levelScr').classList.add('show'); return; }
  S.state = 'play';
}
/* ── アカウントドロワー／意見モーダル連動ポーズ ──
   account.js のドロワー（#pwDrawerWrap.open）と意見モーダル（#pwFbWrap.open）が
   開いている間、ソロのランを一時停止し、閉じたら再開する。account.js 側に開閉
   イベントは無い（PWAccount.drawerOpen() と DOM の .open が正）ため、
   MutationObserver＋定期チェックで survivors.html 内で完結させる。将来
   account.js に onDrawerChange 等が追加された場合はそれも購読する。
   協力時は既存仕様に合わせる: pauseGame() が coopMode ではポーズしないのと
   同じ方針で連動ポーズもしない（ホストを止めると同期が崩れるため）。
   手動ポーズ・レベルアップ等の停止中に開いた場合はその停止を奪わない
   （閉じても勝手に再開しない）。停止は専用 state 'drawerpause' で表し、
   ポーズ画面は出さない */
let drawerPaused = false;
let drawerUiWasOpen = false;
function isAccountUiOpen(){
  try { if (window.PWAccount && typeof PWAccount.drawerOpen === 'function' && PWAccount.drawerOpen()) return true; } catch (e) {}
  const dw = document.getElementById('pwDrawerWrap');
  if (dw && dw.classList && dw.classList.contains('open')) return true;
  const fb = document.getElementById('pwFbWrap');
  if (fb && fb.classList && fb.classList.contains('open')) return true;
  return false;
}
function syncDrawerPause(){
  const open = isAccountUiOpen();
  if (open === drawerUiWasOpen) return;
  drawerUiWasOpen = open;
  if (open) {
    if (!coopMode && S.state === 'play') { drawerPaused = true; S.state = 'drawerpause'; }
  } else if (drawerPaused) {
    drawerPaused = false;
    if (S.state === 'drawerpause') S.state = 'play';
  }
}
(function initDrawerPause(){
  try {
    const api = window.PWAccount;
    const hook = api && (api.onDrawerChange || api.onDrawerToggle);
    if (typeof hook === 'function') hook.call(api, () => { try { syncDrawerPause(); } catch (e) {} });
  } catch (e) {}
  try {
    if (typeof MutationObserver === 'function' && document.body) {
      new MutationObserver(() => { try { syncDrawerPause(); } catch (e) {} })
        .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true });
    }
  } catch (e) {}
  try { setInterval(() => { try { syncDrawerPause(); } catch (e) {} }, 250); } catch (e) {}
})();
/* 中断したランの統計記録: ポーズ→タイトル等の「やめる」経路でも、そのランを
   プレイ回数・統計へ記録する。通常終了（gameOver→recordRunStats）と二重計上に
   ならないよう、加算は recordRunStats 本来のガード（statsCounted／timeCountedAt の
   差分方式）に任せる。クリア扱いにはせず（clearedRun=false）、かけら等の報酬も
   従来仕様どおり中断時は付与しない（awardShards は呼ばない）。
   タイトル滞在中（ラン無し）やロビーから呼ばれた場合は何もしない */
function settleAbortedRun(){
  if (window.__pwSession?.spectator) return false;
  if (S.state === 'title') return false;
  recordRunStats(false);
  if (S.time >= 1 || S.kills > 0) saveBest(false);
  return true;
}
function quitToTitle(){
  settleAbortedRun(); /* cleanupNet で coopMode/NET が消える前に、中断ランを記録する */
  drawerPaused = false; /* ドロワーを開いたまま終了しても、閉じた時に再開させない */
  lvPaused = false; /* レベルアップ経由のポーズから戻っても、次回再開で選択画面を復元しない */
  hideBanner();
  cleanupNet();
  S.pendingLv = false; S.pendingLvFree = 0; S.pendingChoices = null; S.pendingChest = null; S.pendingGuestChest = false; /* タイトルへ戻る時に保留レベルアップ・宝箱は出さない */
  closeMerchant();
  closeWeaponDetail();
  coopMode = false;
  NET_DPR_CAP = 2; resize(); /* 第14弾: 協力終了時は描画解像度を元に戻す */
  S.state = 'title';
  $('pauseScr').classList.remove('show'); $('endScr').classList.remove('show');
  $('levelScr').classList.remove('show'); $('chestScr').classList.remove('show'); $('lobbyScr').classList.remove('show');
  $('hud').style.display = 'none'; $('titleScr').classList.add('show');
  $('netStatus').textContent = '';
  showBest(); renderTitleMeta();
}
function stageBestKey(coop){ return (coop ? COOP_BEST_KEY : 'majoneko_survivors_best') + '_' + S.stage + (S.timeMode && S.timeMode !== 600 ? '_' + S.timeMode : ''); } /* 第17弾: 20/30分モードは別キー（10分は従来キーと互換） */
function readBest(key){
  let b = null;
  try { b = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
  return b;
}
function saveBest(clearedRun){
  const rec = { time: Math.floor(S.time), kills: S.kills, level: P.level };
  let isNew = false;
  const keys = [stageBestKey(coopMode)];
  if (S.stage === 'grass') keys.push(coopMode ? COOP_BEST_KEY : 'majoneko_survivors_best'); // 旧キー互換（草原は従来キーにも書く）
  for (const key of keys) {
    const best = readBest(key);
    if (!best || rec.time > best.time || (rec.time === best.time && rec.kills > best.kills)) {
      try { localStorage.setItem(key, JSON.stringify(rec)); } catch (e) {}
      isNew = true;
    }
  }
  if (clearedRun) {
    let dirty = false;
    if (!meta.stageClears.includes(S.stage)) { meta.stageClears.push(S.stage); dirty = true; }
    /* 難易度別クリア記録（未解放の下位難易度はあり得ないが、保険として下位も埋める） */
    const dc = meta.diffClears[S.stage] || (meta.diffClears[S.stage] = []);
    for (const d of DIFF_ORDER) {
      if (!dc.includes(d)) { dc.push(d); dirty = true; }
      if (d === S.difficulty) break;
    }
    /* 第18弾: 転生権の進捗。前回転生以降のクリア実績で条件（ヘルクリア or 全ステージノーマルクリア）を
       新たに満たした時点で、転生権を1回分だけ付与する（累積のクリア記録では再付与しない） */
    if (DIFF_ORDER.indexOf(S.difficulty) >= DIFF_ORDER.indexOf('hell') && !meta.rbHell) { meta.rbHell = true; dirty = true; }
    if (!meta.rbStages.includes(S.stage)) { meta.rbStages.push(S.stage); dirty = true; }
    if (!meta.rebirthReady && (meta.rbHell || REBIRTH_STAGES.every(s => meta.rbStages.includes(s)))) { meta.rebirthReady = true; dirty = true; }
    if (dirty) saveMeta();
  }
  return isNew;
}
function stageBestRec(stageId, coop, modeSec){
  const ms = modeSec || meta.timeMode || 600; /* 第17弾: 既定は選択中モードのベストを表示 */
  const key = (coop ? COOP_BEST_KEY : 'majoneko_survivors_best') + '_' + stageId + (ms !== 600 ? '_' + ms : '');
  let b = readBest(key);
  if (!b && stageId === 'grass' && ms === 600) b = readBest(coop ? COOP_BEST_KEY : 'majoneko_survivors_best');
  return b;
}
function showBest(){
  const st = STAGES[meta.stageSel] ? meta.stageSel : 'grass';
  const best = stageBestRec(st, false), cbest = stageBestRec(st, true);
  let txt = best ? `🏆 ${STAGES[st].name} ベスト： 生存 ${fmtTime(best.time)} ／ 撃破 ${best.kills} ／ Lv ${best.level}` : '';
  if (cbest) txt += (txt ? '<br>' : '') + `🤝 協力ベスト： 生存 ${fmtTime(cbest.time)} ／ 撃破 ${cbest.kills} ／ Lv ${cbest.level}`;
  $('bestBox').innerHTML = txt;
}
/* ラン終了時のかけら精算：集めたジェム総量（未精算分）＋クリアボーナス50
   倍率: ステージ倍率 × 難易度倍率 × 星の継承ボーナス
   第15弾: 精算はクリア達成の瞬間（10分生存）に確定する。クリア精算が済んだランでは
   S.shardFrozen が立ち、エンドレス継続後に稼いだジェム/スコアは ほしのかけら に変換しない。
   クリア前に死亡した場合は従来どおり、その時点までの分を精算する */
function awardShards(clearedRun){
  let gain = 0;
  if (!S.shardFrozen) {
    gain = Math.max(0, Math.floor(S.gemsCollected) - S.shardsPaid);
    if (!S.startGemPaid) { gain += 25 * (meta.upgrades.startgem || 0); S.startGemPaid = true; } /* 第17弾: 星屑ポケット（精算ごとに1回だけ加算） */
    if (clearedRun && !S.clearBonusPaid) { gain += timeModeDef().bonus; S.clearBonusPaid = true; } /* 第17弾: クリアボーナスは時間比（50/100/150） */
    let shardMulAll = stageDef().shard * diffDef().shard * inheritShardMul() * timeModeDef().shard * (1 + .05 * (meta.upgrades.gemup || 0)); /* 第17弾: モード倍率（×1/×2/×3）と星屑あつめ */
    if (isLuckyChar(P.char)) shardMulAll *= 1.15; // 第10弾: 今日のラッキーキャラで遊ぶと かけら+15%
    gain = Math.floor(gain * shardMulAll);
    if (clearedRun) S.shardFrozen = true; // クリア時点で精算を確定。以後のエンドレス分は対象外
  }
  S.shardsPaid = Math.floor(S.gemsCollected);
  S.lastShardGain = gain;
  S.runShardGain = (S.runShardGain || 0) + gain; // このランの精算合計（リザルト表示用）
  meta.shards += gain;
  meta.stats.shardsEarned += gain;
  saveMeta();
  updateShardUI(); // 第11弾: ラン精算の直後に残高表示を同期
  return gain;
}
/* ラン終了時の実績統計（クリア後のエンドレス→死亡でも二重に数えない） */
function recordRunStats(clearedRun){
  meta.stats.bestLevel = Math.max(meta.stats.bestLevel, P.level);
  const tNow = Math.floor(S.time);
  meta.stats.playTime += Math.max(0, tNow - (S.timeCountedAt || 0)); // 総プレイ時間（クリア→エンドレス継続でも差分だけ加算）
  S.timeCountedAt = tNow;
  if (S.time > clearTime()) meta.stats.endlessBest = Math.max(meta.stats.endlessBest, Math.floor(S.time));
  if (!S.statsCounted) {
    S.statsCounted = true;
    meta.stats.runs++;
    if (clearedRun) {
      meta.stats.clears++;
      if (coopMode) meta.stats.coopClears++;
    }
  }
  saveMeta();
}
function gameOver(clearedRun){
  if (S.state === 'over') return;
  S.pendingLv = false; S.pendingLvFree = 0; S.pendingChoices = null; S.pendingChest = null; S.pendingGuestChest = false; /* 終了時に保留レベルアップ・宝箱は出さない */
  closeMerchant();
  closeWeaponDetail();
  const isNew = saveBest(clearedRun);
  const gain = awardShards(clearedRun);
  recordRunStats(clearedRun);
  /* フレンド戦績（friends.js）へ協力記録 */
  if (coopMode && window.PWFriends && PWFriends.recordMatch) PWFriends.recordMatch('coop', { cleared: !!clearedRun });
  if (coopMode && NET.role === 'host') { sendNet(buildSnapshot()); sendNet({ t: 'end', cleared: clearedRun }); }
  showEndScreen(clearedRun, isNew, gain);
}
function showEndScreen(clearedRun, isNew, gain){
  const myName = CHARS[localPlayer().char].name;
  if (clearedRun) {
    S.state = 'clear'; sfx.win();
    $('endTitle').textContent = '🌅 夜明けが来た！';
    const nIdx = STAGE_ORDER.indexOf(S.stage), nextSt = nIdx >= 0 && nIdx < STAGE_ORDER.length - 1 ? STAGES[STAGE_ORDER[nIdx + 1]] : null;
    const unlockMsg = nextSt && stageUnlocked(STAGE_ORDER[nIdx + 1]) ? `<br>🗺️ 新ステージ「${nextSt.name}」が解放された！` : '';
    const dIdx = DIFF_ORDER.indexOf(S.difficulty), nextDiff = dIdx >= 0 && dIdx < DIFF_ORDER.length - 1 ? DIFFS[DIFF_ORDER[dIdx + 1]] : null;
    const diffMsg = S.difficulty !== 'normal'
      ? `<br>⚔️ 難易度「${diffDef().name}」をクリア！`
      : (nextDiff ? `<br>⚔️ 難易度「${nextDiff.name}」が解放された！` : '');
    $('endMsg').innerHTML = (coopMode ? `${timeModeDef().name}生き抜いた！ 2人で無事に朝を迎えたよ。` : `${timeModeDef().name}生き抜いた！ ${myName}は無事に朝を迎えたよ。`) + unlockMsg + diffMsg;
    $('endBtns').style.display = 'none'; $('clearBtns').style.display = 'block';
  } else {
    S.state = 'over'; sfx.boom(); S.shake = 12;
    $('endTitle').textContent = '💫 ゲームオーバー';
    /* ゲームオーバー文のステージ名は固定文にせず、実際に倒れたステージ名を使う
       （以前は夕焼けビーチ等でも常に「星の草原」と表示されていた） */
    $('endMsg').textContent = coopMode ? `2人は${stageDef().name}で力尽きた…` : `${myName}は${stageDef().name}で力尽きた…`;
    $('endBtns').style.display = 'block'; $('clearBtns').style.display = 'none';
  }
  if (NET.role === 'guest') { // ゲストは再戦・継続を選べない（ホストが決める）
    $('endBtns').style.display = 'none'; $('clearBtns').style.display = 'none';
    $('guestEndBtns').style.display = 'block';
    $('guestEndNote').textContent = window.__pwSession && !clearedRun ? '画面上の「再戦」からもう一度遊べます' : clearedRun ? 'エンドレスで続けるかはホストが選びます' : '再戦はホストが選びます';
  } else {
    $('guestEndBtns').style.display = 'none';
  }
  /* 第15弾: かけら精算はクリア時点で確定済み。エンドレス分の扱いを正直に表示する */
  if (clearedRun) $('endMsg').innerHTML += '<br>🌌 エンドレスで続けても ほしのかけら は増えません（エンドレス中のスコアは対象外）';
  else if (S.endless) $('endMsg').innerHTML += '<br>🌌 エンドレス中のスコアは ほしのかけら 対象外です（クリア時点で精算済み）';
  $('endTime').textContent = fmtTime(S.time);
  $('endKills').textContent = S.kills;
  $('endLevel').textContent = P.level;
  $('endBest').textContent = isNew ? '🏆 ベスト記録更新！' : '';
  const totalGain = (typeof S.runShardGain === 'number') ? S.runShardGain : gain;
  if (S.endless) $('endShards').textContent = `⭐ ほしのかけら +${totalGain}（クリア時点までの分・所持 ${meta.shards}）`;
  else if (clearedRun) $('endShards').textContent = `⭐ ほしのかけら +${totalGain}（クリア時点の精算・所持 ${meta.shards}）`;
  else $('endShards').textContent = `⭐ ほしのかけら +${totalGain}（所持 ${meta.shards}）`;
  $('endScr').classList.add('show');
}
$('startBtn').onclick = startGame;
$('retryBtn').onclick = () => {
  if (coopMode && window.__pwSession) {
    window.__pwSession.rematch();
    $('endMsg').textContent = '再戦を申し込みました。相方の参加を待っています。';
    return;
  }
  $('endScr').classList.remove('show');
  if (coopMode && NET.role === 'host') startCoopGame(); else startGame();
};
$('endTitleBtn').onclick = quitToTitle;
$('guestTitleBtn').onclick = quitToTitle;
$('resumeBtn').onclick = resumeGame;
$('quitBtn').onclick = quitToTitle;
$('radarBtn').onclick = () => setRadarEnabled(!radarOn());
$('pauseBtn').onclick = () => { if (S.state === 'play') pauseGame(); };
$('lvPauseBtn').onclick = () => { initAudio(); pauseFromLevelUp(); };
$('endlessBtn').onclick = () => {
  S.endless = true; $('endScr').classList.remove('show'); S.state = 'play';
  if (coopMode && NET.role === 'host') sendNet({ t: 'endless' });
  showBanner('🌌 エンドレスモード！ 限界に挑戦');
};
$('finishBtn').onclick = () => { $('clearBtns').style.display = 'none'; $('endBtns').style.display = 'block'; $('endTitle').textContent = '🌅 クリア！'; };
$('muteBtn').onclick = () => { initAudio(); setMuted(!muted); };
$('titleMuteBtn').onclick = () => { initAudio(); setMuted(!muted); };
setMuted(muted); setRadarEnabled(radarEnabled); showBest();

/* 第17弾: HUDのDOM書き込みは「値が変わった時だけ」に抑制する。
   従来はホスト毎フレーム／ゲスト10Hzで textContent・style を無条件に書き直しており、
   レイアウト再計算の火種になっていた。表示内容は従来と同一 */
const hudCache = {};
function hudText(key, el, val){ if (hudCache[key] !== val) { hudCache[key] = val; el.textContent = val; } }
function hudWidth(key, el, val){ if (hudCache[key] !== val) { hudCache[key] = val; el.style.width = val; } }
function hudStyle(key, el, prop, val){ if (hudCache[key] !== val) { hudCache[key] = val; el.style[prop] = val; } }
function updateHud(){
  const me = localPlayer();
  $('hpFill').classList.toggle('critical',me.hp>0&&me.hp<=maxHp(me)*.25);
  hudWidth('hpW', $('hpFill'), clamp(me.hp / maxHp(me) * 100, 0, 100).toFixed(1) + '%');
  { /* 12: 遅れて減るHPゴーストバー（回復時は即追随、減少時は0.45秒待ってからゆっくり追う） */
    const mh = maxHp(me), nowMs = performance.now(), dts = Math.min(.05, (nowMs - (updateHud._gT || nowMs)) / 1000); updateHud._gT = nowMs;
    if (JUICE.ghostHp === null || me.hp >= JUICE.ghostHp) { JUICE.ghostHp = me.hp; JUICE.ghostDelay = 0; }
    else {
      JUICE.ghostDelay += dts;
      if (JUICE.ghostDelay > .45) JUICE.ghostHp = Math.max(me.hp, JUICE.ghostHp - mh * .3 * dts);
    }
    hudWidth('hpG', $('hpGhost'), clamp(JUICE.ghostHp / mh * 100, 0, 100).toFixed(1) + '%');
  }
  hudText('hpT', $('hpText'), `${Math.ceil(me.hp)} / ${maxHp(me)}`);
  hudWidth('xpW', $('xpFill'), clamp(P.xp / P.xpNext * 100, 0, 100).toFixed(1) + '%');
  hudText('lv', $('lvBadge'), 'Lv ' + P.level);
  hudText('tm', $('timerText'), fmtTime(S.time) + (S.endless ? ' ∞' : ''));
  hudStyle('tmC', $('timerText'), 'color', (!S.endless && S.time > clearTime() - 60) ? '#ffd94d' : '#fff');
  hudText('kl', $('killText'), '💀 ' + S.kills);
  /* v229: 上部バーはボス優先・いなければ中ボス。表示/名前もここで一元管理 */
  const boss = (NET.role === 'guest') ? S.guestBoss
    : (S.bossRef && !S.bossRef.dead ? S.bossRef
    : (S.miniRef && !S.miniRef.dead ? S.miniRef : null));
  if (boss) {
    hudStyle('bsD', $('bossWrap'), 'display', 'block');
    hudWidth('bsW', $('bossFill'), clamp(boss.hp / boss.maxHp * 100, 0, 100).toFixed(1) + '%');
    if (NET.role !== 'guest')
      hudText('bsN', $('bossName'), boss === S.bossRef
        ? '👑 ' + stageDef().bossName : '👹 ' + stageDef().miniName);
  } else hudStyle('bsD', $('bossWrap'), 'display', 'none');
  if (coopMode) {
    const partner = (NET.role === 'guest') ? P : P2;
    hudStyle('pwD', $('partnerWrap'), 'display', 'block');
    hudText('pn', $('partnerName'), (NET.role === 'guest' ? 'ホスト' : 'ゲスト') + '：' + CHARS[partner.char].name + (partner.alive ? '' : `（ダウン…復活まで ${Math.ceil(partner.reviveT)}秒）`));
    hudWidth('pfW', $('partnerFill'), clamp(partner.hp / maxHp(partner) * 100, 0, 100).toFixed(1) + '%');
    const sm = $('spectateMsg');
    if (!me.alive) {
      hudStyle('smD', sm, 'display', 'block');
      const html = `💫 ダウン中…<br>復活まで あと ${Math.ceil(me.reviveT)} 秒`;
      if (hudCache.smH !== html) { hudCache.smH = html; sm.innerHTML = html; }
    } else hudStyle('smD', sm, 'display', 'none');
  }
}

/* ── メイン更新 ── */
function readLocalInput(){
  let mx = 0, my = 0;
  if (keys['w'] || keys['arrowup']) my -= 1;
  if (keys['s'] || keys['arrowdown']) my += 1;
  if (keys['a'] || keys['arrowleft']) mx -= 1;
  if (keys['d'] || keys['arrowright']) mx += 1;
  if (joy.active && (Math.abs(joy.dx) > .12 || Math.abs(joy.dy) > .12)) { mx = joy.dx; my = joy.dy; }
  return { x: mx, y: my };
}
function movePlayer(p, iv, dt){
  const ml = Math.hypot(iv.x, iv.y);
  p.moving = ml > .05 && p.alive;
  if (p.moving) {
    const nx = iv.x / (ml > 1 ? ml : 1), ny = iv.y / (ml > 1 ? ml : 1);
    p.x += nx * moveSpeed(p) * dt; p.y += ny * moveSpeed(p) * dt;
    p.dirX = nx; p.dirY = ny;
    if (Math.abs(nx) > .15) p.face = nx > 0 ? 1 : -1;
    p.bob += dt * 11;
  }
  p.blink -= dt; if (p.blink < -rand(2.2, 4)) p.blink = .12;
  p.hurtT = Math.max(0, p.hurtT - dt);
  const rg = .6 * (p.passives.regen || 0) + (CHARS[p.char] ? (CHARS[p.char].regen || 0) : 0);
  if (rg > 0 && p.alive) p.hp = Math.min(maxHp(p), p.hp + rg * dt);
}
function update(dt){
  S.time += dt;
  checkDailyMarks();
  if (metaDirty) { S._metaT = (S._metaT || 0) + dt; if (S._metaT > 4) { S._metaT = 0; metaDirty = false; saveMeta(); } }
  if (!S.cleared && S.time >= clearTime()) { S.cleared = true; gameOver(true); return; }
  // 移動：自機はローカル入力、協力ゲスト機は受信入力（切断中はAIがホストに追従）
  movePlayer(P, readLocalInput(), dt);
  if (coopMode) {
    if (P2.ai) {
      const dx = P.x - P2.x, dy = P.y - P2.y, d = Math.hypot(dx, dy);
      movePlayer(P2, d > 70 ? { x: dx / d, y: dy / d } : { x: 0, y: 0 }, dt);
    } else {
      movePlayer(P2, P2.input, dt);
    }
    // 復活タイマー
    for (const p of players) {
      if (!p.alive && p.reviveT > 0) {
        p.reviveT -= dt;
        if (p.reviveT <= 0 && players.some(q => q !== p && q.alive)) {
          p.alive = true; p.hp = Math.floor(maxHp(p) * .5); p.hurtT = 1;
          showBanner(`✨ ${CHARS[p.char].name} が 復活！`);
          addParts(p.x, p.y, 18, '#7dffce', 170, 4);
        }
      }
    }
  }
  updateSpawning(dt);
  /* 第4弾: ランダムイベント（90〜150秒間隔。ホスト/ソロのシミュレーション側でのみ発火。
     クリア直前（残り15秒）は発火せず、エンドレスでは通常どおり発火する） */
  if (S.time >= S.nextEventAt) {
    S.nextEventAt = S.time + rand(90, 150);
    if (S.endless || S.time < clearTime() - 15) triggerEvent();
  }
  /* 第4弾: 回復の泉（範囲内にとどまると毎秒回復）と一時バフの残り時間 */
  for (let i = S.fountains.length - 1; i >= 0; i--) {
    const f = S.fountains[i];
    f.ttl -= dt;
    if (f.ttl <= 0) { S.fountains.splice(i, 1); continue; }
    for (const p of alivePlayers()) {
      if (dist2(p.x, p.y, f.x, f.y) < f.r * f.r) {
        p.hp = Math.min(maxHp(p), p.hp + 16 * dt);
        if (Math.random() < dt * 5) addParts(p.x, p.y - 12, 1, '#7df9ff', 60, 3);
      }
    }
  }
  for (const p of activePlayers()) {
    if (p.buffAtkT > 0) p.buffAtkT = Math.max(0, p.buffAtkT - dt);
    if (p.buffMagT > 0) p.buffMagT = Math.max(0, p.buffMagT - dt);
  }
  if (S.gemRushT > 0) S.gemRushT = Math.max(0, S.gemRushT - dt); // 第10弾: 星屑ラッシュの残り時間
  fireWeapons(dt);
  updateProjectiles(dt);
  updateEnemies(dt);
  updateEshots(dt);
  if (S.state !== 'play') return; // 敵の毒などで終了した場合はここまで
  updateGems(dt);
  // 協力：約10Hzでスナップショット配信
  if (coopMode && NET.role === 'host') {
    S.snapT -= dt;
    if (S.snapT <= 0) { S.snapT = .1; sendNet(buildSnapshot()); }
  }
  for (const t of texts) { t.y -= 44 * dt; t.ttl -= dt; t.pop = Math.max(0, (t.pop || 0) - dt * 5); }
  texts = texts.filter(t => t.ttl > 0);
  stepParts(dt);
  for (const f of fx) f.ttl -= dt;
  fx = fx.filter(f => f.ttl > 0);
  S.shake = Math.max(0, S.shake - dt * 26);
  S.hurtFlash = Math.max(0, S.hurtFlash - dt * 1.6);
  updateHud();
}

/* ═══════════════ 描画 ═══════════════ */
function drawStar(x, y, r, rot, color){
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * .48, a = rot + i * Math.PI / 5 - Math.PI / 2;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fillStyle = color; ctx.fill();
}
let stageGradKey = '';
function refreshStageGrad(){
  const pal = stageDef().pal;
  bgGrad = ctx.createLinearGradient(0, 0, 0, viewH || 800);
  bgGrad.addColorStop(0, pal.top); bgGrad.addColorStop(.55, pal.mid); bgGrad.addColorStop(1, pal.bot);
  stageGradKey = S.stage;
}
function drawBackground(camX, camY){
  if (stageGradKey !== S.stage) refreshStageGrad();
  const pal = stageDef().pal;
  ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, viewW, viewH);
  // 空の天体（画面固定の遠景）: 月／夕日／霧月／赤月
  const skyR = pal.sky === 'sun' ? 40 : 27;
  const mg = ctx.createRadialGradient(viewW - 92, 84, 8, viewW - 92, 84, 100);
  mg.addColorStop(0, 'rgba(255,246,200,.8)'); mg.addColorStop(.35, 'rgba(255,240,180,.25)'); mg.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = mg; ctx.fillRect(viewW - 200, -10, 210, 210);
  ctx.beginPath(); ctx.arc(viewW - 92, 84, skyR, 0, TAU); ctx.fillStyle = pal.skyCol; ctx.fill();
  if (pal.sky === 'moon' || pal.sky === 'redmoon') {
    ctx.beginPath(); ctx.arc(viewW - 103, 76, 6, 0, TAU); ctx.fillStyle = 'rgba(120,80,60,.35)'; ctx.fill();
  }
  if (pal.sky === 'mistmoon') { // 霧の帯
    ctx.fillStyle = 'rgba(230,245,220,.10)';
    for (let i = 0; i < 3; i++) ctx.fillRect(0, 60 + i * 90 + Math.sin(performance.now() / 3000 + i) * 8, viewW, 26);
  }
  if (pal.sky === 'planet') { // 虚空の惑星: 輪のある天体
    ctx.strokeStyle = 'rgba(201,166,255,.75)'; ctx.lineWidth = 4; ctx.beginPath();
    ctx.ellipse(viewW - 92, 84, 52, 15, -.42, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,217,77,.4)'; ctx.lineWidth = 2; ctx.beginPath();
    ctx.ellipse(viewW - 92, 84, 62, 19, -.42, 0, TAU); ctx.stroke();
  }
  // パララックス層（遠景のきらめき）
  const cell = 115, ox = camX * .35, oy = camY * .35;
  const sx0 = Math.floor((camX * .35) / cell) - 1, sy0 = Math.floor((camY * .35) / cell) - 1;
  const nx = Math.ceil(viewW / cell) + 2, ny = Math.ceil(viewH / cell) + 2;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const gx = sx0 + i, gy = sy0 + j, h = hash2(gx, gy);
    if (h < .62) continue;
    const px = gx * cell + h * 70 - ox, py = gy * cell + hash2(gy, gx) * 70 - oy;
    const tw = .35 + .65 * Math.abs(Math.sin(performance.now() / 900 + h * 9));
    ctx.globalAlpha = .5 * tw;
    ctx.fillStyle = h > .9 ? pal.flower1 : '#9fd8ff';
    ctx.beginPath(); ctx.arc(px, py, h > .9 ? 2.2 : 1.5, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // 地面テクスチャ（ワールド固定・ステージで変化）
  const g = 46;
  const wx0 = Math.floor(camX / g) - 1, wy0 = Math.floor(camY / g) - 1;
  const gx2 = Math.ceil(viewW / g) + 2, gy2 = Math.ceil(viewH / g) + 2;
  for (let i = 0; i < gx2; i++) for (let j = 0; j < gy2; j++) {
    const cx = wx0 + i, cy = wy0 + j, h = hash2(cx * 3 + 11, cy * 7 + 5);
    const px = cx * g + h * 26 - camX, py = cy * g + hash2(cy, cx) * 26 - camY;
    if (pal.deco === 'grass') {
      if (h < .42) {
        ctx.strokeStyle = pal.decoCol; ctx.lineWidth = 1.6; ctx.beginPath();
        ctx.moveTo(px, py); ctx.lineTo(px - 2.5, py - 6);
        ctx.moveTo(px + 3, py); ctx.lineTo(px + 3.5, py - 7.5);
        ctx.moveTo(px + 6, py); ctx.lineTo(px + 9, py - 5.5); ctx.stroke();
      } else if (h > .93) {
        ctx.fillStyle = h > .97 ? pal.flower1 : pal.flower2;
        ctx.globalAlpha = .36;
        ctx.beginPath(); ctx.arc(px, py, 1.7, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      }
    } else if (pal.deco === 'sand') {
      if (h < .5) {
        ctx.fillStyle = pal.decoCol;
        ctx.beginPath(); ctx.arc(px, py, 1.8, 0, TAU); ctx.arc(px + 7, py + 3, 1.3, 0, TAU); ctx.fill();
      } else if (h > .94) { // 貝がら
        ctx.strokeStyle = pal.flower1; ctx.lineWidth = 1.6; ctx.beginPath();
        ctx.arc(px, py, 4.5, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      }
    } else if (pal.deco === 'bamboo') {
      if (h < .3) { // 竹の切り株・節
        ctx.strokeStyle = pal.decoCol; ctx.lineWidth = 3; ctx.beginPath();
        ctx.moveTo(px, py); ctx.lineTo(px + 2, py - 17); ctx.stroke();
        ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(px - 2, py - 9); ctx.lineTo(px + 5, py - 9); ctx.stroke();
      } else if (h > .93) {
        ctx.fillStyle = pal.flower1; ctx.globalAlpha = .36;
        ctx.beginPath(); ctx.arc(px, py, 1.7, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      }
    } else if (pal.deco === 'lava') {
      if (h < .34) { // 溶岩の亀裂（ほのかに明滅）
        const gl = .5 + .5 * Math.sin(performance.now() / 800 + h * 20);
        ctx.strokeStyle = pal.decoCol; ctx.globalAlpha = .35 + .4 * gl; ctx.lineWidth = 2; ctx.beginPath();
        ctx.moveTo(px, py); ctx.lineTo(px + 8, py + 4); ctx.lineTo(px + 15, py + 1); ctx.lineTo(px + 21, py + 7); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (h > .95) {
        ctx.fillStyle = pal.flower1; ctx.globalAlpha = .38;
        ctx.beginPath(); ctx.arc(px, py, 1.7, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      }
    } else if (pal.deco === 'snow') {
      if (h < .4) { // 雪のきらめきと吹きだまり
        ctx.fillStyle = pal.decoCol; ctx.globalAlpha = .55;
        ctx.beginPath(); ctx.ellipse(px, py, 7, 2.6, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = .9; ctx.beginPath(); ctx.arc(px + 4, py - 2, 1.3, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      } else if (h > .94) { // 氷の結晶
        ctx.strokeStyle = pal.flower2; ctx.lineWidth = 1.3; ctx.beginPath();
        for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; ctx.moveTo(px - Math.cos(a) * 4, py - Math.sin(a) * 4); ctx.lineTo(px + Math.cos(a) * 4, py + Math.sin(a) * 4); }
        ctx.stroke();
      }
    } else if (pal.deco === 'void') {
      if (h < .38) { // 星屑のかけら（明滅）
        const tw = .4 + .6 * Math.abs(Math.sin(performance.now() / 700 + h * 14));
        ctx.fillStyle = h > .2 ? pal.flower2 : pal.flower1; ctx.globalAlpha = tw * .45;
        drawStar(px, py, 2.6, h * 3, ctx.fillStyle); ctx.globalAlpha = 1;
      } else if (h > .95) { // 小さな浮遊岩
        ctx.fillStyle = pal.decoCol; ctx.globalAlpha = .3;
        ctx.beginPath(); ctx.moveTo(px - 5, py); ctx.lineTo(px + 1, py - 5); ctx.lineTo(px + 6, py + 1); ctx.lineTo(px, py + 4); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
      }
    }
  }
  // 大きなパッチ
  const bg2 = 190;
  const bx0 = Math.floor(camX / bg2) - 1, by0 = Math.floor(camY / bg2) - 1;
  ctx.fillStyle = pal.patch;
  for (let i = 0; i < Math.ceil(viewW / bg2) + 2; i++) for (let j = 0; j < Math.ceil(viewH / bg2) + 2; j++) {
    const cx = bx0 + i, cy = by0 + j;
    if (hash2(cx * 13, cy * 17) < .45) continue;
    ctx.beginPath(); ctx.ellipse(cx * bg2 + 90 - camX, cy * bg2 + 90 - camY, 95, 62, hash2(cx, cy) * 3, 0, TAU); ctx.fill();
  }
}
function drawGem(g, now){
  /* 拾える物だけの記号: 影＋発光リング＋暗い輪郭＋白芯＋きらめき。
     背景の石・花（小さく薄く描く）と一目で区別できるようにする */
  const bobY = Math.sin(now / 240 + g.ph) * 3.4;
  const s = g.val >= 25 ? 12.5 : g.val >= 5 ? 9.5 : 7;
  const col = g.val >= 25 ? '#ff6ce5' : g.val >= 5 ? '#4dff88' : '#39d5ff';
  const pulse = .6 + .4 * Math.sin(now / 240 + g.ph);
  ctx.save();
  ctx.fillStyle = 'rgba(10,8,30,.4)';
  ctx.beginPath(); ctx.ellipse(g.x, g.y + s * 1.25, s * .85, s * .3, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha = .35 + .4 * pulse; ctx.strokeStyle = col; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.ellipse(g.x, g.y + s * 1.25, s * (1.15 + .18 * pulse), s * .42, 0, 0, TAU); ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.translate(g.x, g.y + bobY); ctx.rotate(Math.PI / 4);
  ctx.globalAlpha = .32; ctx.fillStyle = col; ctx.fillRect(-s * 1.05, -s * 1.05, s * 2.1, s * 2.1);
  ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.fillRect(-s * .68, -s * .68, s * 1.36, s * 1.36);
  ctx.strokeStyle = 'rgba(24,16,52,.9)'; ctx.lineWidth = 2.2;
  ctx.strokeRect(-s * .68, -s * .68, s * 1.36, s * 1.36);
  ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fillRect(-s * .3, -s * .3, s * .6, s * .6);
  ctx.restore();
  if (Math.sin(now / 320 + g.ph * 2) > .45)
    drawStar(g.x + s * .95, g.y + bobY - s * .95, s * .42, now / 400, '#ffffff');
}
function drawChest(pk, now){
  const y = pk.y + Math.sin(pk.ph) * 3;
  // 光の柱ビーコン（遠くからでも宝箱の場所が分かる）
  const pulse = .6 + .4 * Math.sin(now / 300 + pk.ph);
  const grd = ctx.createLinearGradient(0, y - 190, 0, y + 10);
  grd.addColorStop(0, 'rgba(255,217,77,0)'); grd.addColorStop(1, `rgba(255,217,77,${.5 * pulse})`);
  ctx.fillStyle = grd; ctx.fillRect(pk.x - 9, y - 190, 18, 200);
  ctx.save(); ctx.globalAlpha = .45 + .35 * pulse;
  ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.ellipse(pk.x, pk.y + 13, 24 + 4 * pulse, 8, 0, 0, TAU); ctx.stroke();
  ctx.restore();
  ctx.save(); ctx.translate(pk.x, y);
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(0, 15, 17, 5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-15, -4, 30, 17);
  ctx.fillStyle = '#a06a33'; ctx.fillRect(-15, -11, 30, 9);
  ctx.fillStyle = '#ffd94d'; ctx.fillRect(-2.5, -11, 5, 24); ctx.fillRect(-15, -3.5, 30, 3);
  ctx.beginPath(); ctx.arc(0, 1, 3.6, 0, TAU); ctx.fillStyle = '#fff2b0'; ctx.fill();
  if (Math.sin(now / 200 + pk.ph) > .55) drawStar(13, -13, 5, now / 300, '#ffe94d');
  ctx.restore();
}

/* ボス描画（ステージで姿が変わる。中ボスは小型のフクロウ） */
function drawBossArt(e, now){
  const art = e.type === 'miniboss' ? 'owl' : stageDef().bossArt;
  if (e.type === 'miniboss') ctx.scale(.8, .8);
  if (art === 'snowman') { // ゆきのおおぬし: 巨大雪だるま
    const sway = Math.sin(now / 500 + e.wob) * .05;
    ctx.save(); ctx.rotate(sway);
    ctx.fillStyle = '#e8f2fa'; ctx.beginPath(); ctx.arc(0, 26, 40, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f6fbff'; ctx.beginPath(); ctx.arc(0, -18, 30, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = 5; ctx.beginPath();
    ctx.moveTo(-28, 6); ctx.lineTo(-52, -12); ctx.moveTo(28, 6); ctx.lineTo(52, -12); ctx.stroke();
    ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(-10, -24, 3.6, 0, TAU); ctx.arc(10, -24, 3.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(17, -15); ctx.lineTo(0, -12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a6ea8'; ctx.beginPath(); ctx.arc(0, 12, 3.4, 0, TAU); ctx.arc(0, 28, 3.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#274b63'; ctx.fillRect(-20, -52, 40, 8);
    ctx.fillStyle = '#33597a'; ctx.fillRect(-13, -78, 26, 27);
    ctx.fillStyle = '#a8e6ff'; ctx.beginPath(); ctx.arc(13, -64, 4, 0, TAU); ctx.fill();
    ctx.restore();
    return;
  }
  if (art === 'void') { // こくうのおおぬし: 星を従えた闇の球体
    const pul = 1 + Math.sin(now / 600) * .05;
    ctx.save(); ctx.scale(pul, pul);
    const vg = ctx.createRadialGradient(0, 0, 6, 0, 0, 48);
    vg.addColorStop(0, '#2a1052'); vg.addColorStop(.7, '#12082e'); vg.addColorStop(1, '#05030f');
    ctx.fillStyle = vg; ctx.beginPath(); ctx.arc(0, 0, 46, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(201,166,255,.8)'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.ellipse(0, 6, 58, 17, -.35 + Math.sin(now / 900) * .06, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#c9a6ff'; ctx.beginPath(); ctx.arc(-13, -8, 5.5, 0, TAU); ctx.arc(14, -2, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-13, -8, 2, 0, TAU); ctx.arc(14, -2, 1.5, 0, TAU); ctx.fill();
    for (let k = 0; k < 5; k++) {
      const a = now / 1400 + k * (TAU / 5);
      drawStar(Math.cos(a) * 56, Math.sin(a) * 30 - 4, 4.5, now / 300 + k, k % 2 ? '#ffd94d' : '#c9a6ff');
    }
    ctx.restore();
    return;
  }
  if (art === 'crab') {
    const wig = Math.sin(now / 300 + e.wob) * .1;
    ctx.strokeStyle = '#a03d14'; ctx.lineWidth = 6;
    for (const s of [-1, 1]) for (let l = 0; l < 3; l++) {
      ctx.beginPath(); ctx.moveTo(s * 26, 12 + l * 8); ctx.lineTo(s * (48 + l * 6), 26 + l * 8 + Math.sin(now / 140 + l) * 4); ctx.stroke();
    }
    ctx.fillStyle = '#c2521e';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.translate(s * 52, -22 + Math.sin(now / 260 + s) * 4); ctx.rotate(s * (.35 + wig));
      ctx.beginPath(); ctx.arc(0, 0, 21, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f2eee6'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * 20, -14); ctx.lineTo(s * 22, 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c2521e'; ctx.restore();
    }
    ctx.fillStyle = '#e06426'; ctx.beginPath(); ctx.ellipse(0, 4, 44, 32, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f07b3a'; ctx.beginPath(); ctx.ellipse(0, -2, 36, 24, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#a03d14'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-12, -20); ctx.lineTo(-10, -36); ctx.moveTo(12, -20); ctx.lineTo(10, -36); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-10, -38, 8, 0, TAU); ctx.arc(10, -38, 8, 0, TAU); ctx.fill();
    ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(-10, -38, 4, 0, TAU); ctx.arc(10, -38, 4, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#7a2d0c'; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.arc(0, 8, 12, .2 * Math.PI, .8 * Math.PI); ctx.stroke();
    return;
  }
  if (art === 'lantern') {
    ctx.fillStyle = '#5a4632'; ctx.fillRect(-9, -52, 18, 9);
    const gl2 = .75 + .25 * Math.sin(now / 400);
    ctx.fillStyle = 'rgba(255,179,124,' + gl2 + ')'; ctx.beginPath(); ctx.ellipse(0, 0, 38, 46, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(200,110,40,.65)'; ctx.lineWidth = 3;
    for (const rx of [-24, -12, 0, 12, 24]) { ctx.beginPath(); ctx.moveTo(rx, -43); ctx.quadraticCurveTo(rx * 1.3, 0, rx, 43); ctx.stroke(); }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-13, -8, 10, 0, TAU); ctx.arc(14, -8, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(-13, -8, 5, 0, TAU); ctx.arc(14, -8, 3.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff5d6e'; ctx.beginPath(); ctx.ellipse(0, 22, 6, 11, 0, 0, TAU); ctx.fill();
    drawStar(0, -34, 6, now / 500, '#ffd94d');
    return;
  }
  if (art === 'golem') {
    ctx.fillStyle = '#574c40';
    ctx.beginPath(); ctx.ellipse(-40, 26, 20, 28, .2, 0, TAU); ctx.ellipse(40, 26, 20, 28, -.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#6a5f52'; ctx.beginPath();
    ctx.moveTo(-40, 38); ctx.lineTo(-44, -20); ctx.quadraticCurveTo(0, -40, 44, -20); ctx.lineTo(40, 38); ctx.closePath(); ctx.fill();
    const gl3 = .6 + .4 * Math.sin(now / 350);
    ctx.strokeStyle = 'rgba(255,122,61,' + gl3 + ')'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-38, -4); ctx.lineTo(-10, 8); ctx.lineTo(-16, 30); ctx.moveTo(14, -26); ctx.lineTo(24, 2); ctx.lineTo(12, 24); ctx.stroke();
    ctx.fillStyle = '#7d7060'; ctx.beginPath(); ctx.arc(0, -42, 24, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff9d3c'; ctx.beginPath(); ctx.arc(-9, -42, 4.6, 0, TAU); ctx.arc(9, -42, 4.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff5d3d'; ctx.beginPath(); ctx.arc(0, -64, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,122,61,' + gl3 + ')'; ctx.beginPath(); ctx.arc(0, -58, 3.6, 0, TAU); ctx.fill();
    return;
  }
  // owl（よるのぬし）
    const flap = Math.sin(now / 420) * .14;
    ctx.fillStyle = '#141830';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.scale(s, 1); ctx.rotate(flap);
      ctx.beginPath(); ctx.ellipse(40, 6, 26, 13, .5, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#1d2138'; ctx.beginPath(); ctx.ellipse(0, 2, 39, 43, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-30, -28); ctx.lineTo(-38, -52); ctx.lineTo(-14, -38); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(30, -28); ctx.lineTo(38, -52); ctx.lineTo(14, -38); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2c3050'; ctx.beginPath(); ctx.ellipse(0, -12, 27, 22, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(-12, -14, 8.5, 0, TAU); ctx.arc(12, -14, 8.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#0a0a12';
    ctx.beginPath(); ctx.arc(-12, -13, 4, 0, TAU); ctx.arc(12, -13, 4, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#0a0a12'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(-21, -26); ctx.lineTo(-4, -21); ctx.moveTo(21, -26); ctx.lineTo(4, -21); ctx.stroke();
    ctx.fillStyle = '#ff9d3c'; ctx.beginPath(); ctx.moveTo(-4, -6); ctx.lineTo(4, -6); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    drawStar(0, 20, 8, .4, 'rgba(255,217,77,.75)');
}
function drawEnemy(e, now){
  ctx.save(); ctx.translate(e.x, e.y);
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(0, e.r * .82, e.r * .85, e.r * .32, 0, 0, TAU); ctx.fill();
  if (e.elite) {
    ctx.save();
    if (e.gold) { // 第11弾: 金のエリートは金色のグロー＋太いリング＋⭐で区別する
      ctx.fillStyle = 'rgba(255,215,80,.30)';
      ctx.beginPath(); ctx.arc(0, 0, e.r * 1.3, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = e.gold ? '#ffe94d' : '#ffd94d'; ctx.lineWidth = e.gold ? 3.6 : 2.6;
    ctx.globalAlpha = .7 + .3 * Math.sin(now / 180 + e.wob);
    ctx.beginPath(); ctx.arc(0, 0, e.r * 1.2, 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1; ctx.font = '13px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(e.gold ? '⭐' : '👑', 0, -e.r - 5);
    ctx.restore();
  }
  const w = Math.sin(now / 160 + e.wob * 7);
  if (e.type === 'mouse') {
    ctx.strokeStyle = '#2c3049'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(-11, 4); ctx.quadraticCurveTo(-22, 8 + w * 3, -27, 1 + w * 4); ctx.stroke();
    ctx.fillStyle = '#454b68';
    ctx.beginPath(); ctx.arc(-8, -9, 5.5, 0, TAU); ctx.arc(6, -10, 5.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c98aa4';
    ctx.beginPath(); ctx.arc(-8, -9, 2.6, 0, TAU); ctx.arc(6, -10, 2.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3a3f5c'; ctx.beginPath(); ctx.ellipse(0, 1, 14.5, 10.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4a5173'; ctx.beginPath(); ctx.arc(9, -2, 7.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff5d6e'; ctx.beginPath(); ctx.arc(11.5, -3.5, 1.7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff9db0'; ctx.beginPath(); ctx.arc(16, 0, 1.9, 0, TAU); ctx.fill();
  } else if (e.type === 'bat') {
    const flap = Math.sin(now / 55 + e.wob * 9) * .55;
    ctx.fillStyle = '#4a3d80';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.scale(s, 1); ctx.rotate(-flap * .5);
      ctx.beginPath(); ctx.moveTo(4, -2);
      ctx.quadraticCurveTo(16, -13 - flap * 7, 25, -4 - flap * 9);
      ctx.quadraticCurveTo(19, 0, 20, 4); ctx.quadraticCurveTo(13, 1, 11, 5);
      ctx.quadraticCurveTo(7, 1, 4, 3); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#2c2440'; ctx.beginPath(); ctx.arc(0, 0, 10.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2c2440';
    ctx.beginPath(); ctx.moveTo(-7, -7); ctx.lineTo(-5, -14); ctx.lineTo(-2, -8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, -7); ctx.lineTo(5, -14); ctx.lineTo(2, -8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff5d6e'; ctx.beginPath(); ctx.arc(-3.6, -1.5, 1.8, 0, TAU); ctx.arc(3.6, -1.5, 1.8, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(-3, 3.4); ctx.lineTo(-1.6, 6.4); ctx.lineTo(-.4, 3.4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(3, 3.4); ctx.lineTo(1.6, 6.4); ctx.lineTo(.4, 3.4); ctx.closePath(); ctx.fill();
  } else if (e.type === 'slime' || e.type === 'slimeS') {
    const sq = 1 + Math.sin(now / 240 + e.wob * 8) * .09;
    ctx.scale(1 / sq, sq);
    ctx.fillStyle = 'rgba(64,224,176,.78)';
    ctx.beginPath(); ctx.ellipse(0, 1, e.r, e.r * .88, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.beginPath(); ctx.ellipse(-e.r * .34, -e.r * .34, e.r * .3, e.r * .18, -.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#0c3a2c';
    ctx.beginPath(); ctx.arc(-e.r * .3, -1, e.r * .11, 0, TAU); ctx.arc(e.r * .3, -1, e.r * .11, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#0c3a2c'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, e.r * .16, e.r * .26, .15 * Math.PI, .85 * Math.PI); ctx.stroke();
  } else if (e.type === 'shroom') {
    const fuseFlash = e.fuse >= 0 && Math.sin(now / 40) > 0;
    ctx.fillStyle = '#e9e1cf'; ctx.beginPath();
    ctx.moveTo(-6, 12); ctx.quadraticCurveTo(-7, 0, -5, -3); ctx.lineTo(5, -3); ctx.quadraticCurveTo(7, 0, 6, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#14213d';
    ctx.beginPath(); ctx.arc(-2.6, 3.5, 1.5, 0, TAU); ctx.arc(2.6, 3.5, 1.5, 0, TAU); ctx.fill();
    ctx.fillStyle = fuseFlash ? '#ff4d4d' : '#8b46c7';
    ctx.beginPath(); ctx.arc(0, -2, 14.5, Math.PI, 0); ctx.quadraticCurveTo(14.5, 3, 0, 3); ctx.quadraticCurveTo(-14.5, 3, -14.5, -2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath(); ctx.arc(-6, -8, 2.6, 0, TAU); ctx.arc(4.5, -11, 2, 0, TAU); ctx.arc(8.5, -5, 1.6, 0, TAU); ctx.fill();
  } else if (e.type === 'ghost') {
    ctx.fillStyle = '#f08c1e';
    ctx.beginPath(); ctx.arc(0, -3, 21, Math.PI, 0);
    ctx.lineTo(21, 12);
    for (let i = 0; i < 4; i++) { ctx.quadraticCurveTo(21 - i * 10.5 - 2.6, 6, 21 - i * 10.5 - 5.25, 12); ctx.quadraticCurveTo(21 - i * 10.5 - 7.9, 18, 21 - (i + 1) * 10.5, 12); }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(160,80,10,.45)'; ctx.lineWidth = 2;
    for (const rx of [-11, 0, 11]) { ctx.beginPath(); ctx.moveTo(rx, -22); ctx.quadraticCurveTo(rx * 1.25, 0, rx, 11); ctx.stroke(); }
    ctx.fillStyle = '#6b4423'; ctx.save(); ctx.translate(2, -25); ctx.rotate(.25); ctx.fillRect(-3, -5, 6, 7); ctx.restore();
    ctx.fillStyle = '#ffe94d';
    ctx.beginPath(); ctx.moveTo(-11, -9); ctx.lineTo(-5, -9); ctx.lineTo(-8, -3); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(11, -9); ctx.lineTo(5, -9); ctx.lineTo(8, -3); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-9, 5); ctx.lineTo(-5.5, 1.6); ctx.lineTo(-2, 5); ctx.lineTo(1, 1.6); ctx.lineTo(4, 5); ctx.lineTo(7, 1.6); ctx.lineTo(9.5, 5); ctx.lineTo(9.5, 8); ctx.lineTo(-9, 8); ctx.closePath(); ctx.fill();
  } else if (e.type === 'crab') {
    ctx.strokeStyle = '#c2521e'; ctx.lineWidth = 3;
    for (const s of [-1, 1]) for (let l = 0; l < 3; l++) {
      ctx.beginPath(); ctx.moveTo(s * 10, 4 + l * 3); ctx.lineTo(s * (17 + l * 2), 9 + l * 3 + Math.sin(now / 90 + l) * 1.6); ctx.stroke();
    }
    ctx.fillStyle = '#e06426';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.translate(s * 19, -8 + Math.sin(now / 200 + s) * 1.5); ctx.rotate(s * .3);
      ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f2eee6'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * 7, -5); ctx.lineTo(s * 8, 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e06426'; ctx.restore();
    }
    ctx.fillStyle = '#f07b3a'; ctx.beginPath(); ctx.ellipse(0, 2, 15.5, 11.5, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#c2521e'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-5, -8); ctx.lineTo(-4, -15); ctx.moveTo(5, -8); ctx.lineTo(4, -15); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4, -16, 3.4, 0, TAU); ctx.arc(4, -16, 3.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(-4, -16, 1.7, 0, TAU); ctx.arc(4, -16, 1.7, 0, TAU); ctx.fill();
  } else if (e.type === 'jelly') {
    const pu = 1 + Math.sin(now / 300 + e.wob * 5) * .08;
    ctx.strokeStyle = 'rgba(127,212,255,.75)'; ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(i * 5.5, 8);
      ctx.quadraticCurveTo(i * 5.5 + Math.sin(now / 240 + i * 1.3 + e.wob) * 4, 15, i * 5.5 + Math.sin(now / 200 + i) * 5, 21); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(127,212,255,.55)';
    ctx.beginPath(); ctx.arc(0, 2, 16 * pu, Math.PI, 0); ctx.quadraticCurveTo(16 * pu, 9, 0, 9); ctx.quadraticCurveTo(-16 * pu, 9, -16 * pu, 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.ellipse(-6, -5, 4.5, 3, -.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#0d2f45';
    ctx.beginPath(); ctx.arc(-5, 1, 1.9, 0, TAU); ctx.arc(5, 1, 1.9, 0, TAU); ctx.fill();
  } else if (e.type === 'shell') {
    ctx.fillStyle = '#e8dcc0'; ctx.beginPath(); ctx.ellipse(6, 6, 9, 7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff8fab'; ctx.beginPath(); ctx.arc(13, 2, 2, 0, TAU); ctx.arc(16, 4, 1.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c9a86a'; ctx.beginPath(); ctx.arc(-2, -2, 17, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#9a7a3f'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(-2, -2, 12.5, .6, 4.4); ctx.stroke();
    ctx.beginPath(); ctx.arc(-2, -2, 8, 2.4, 6.2); ctx.stroke();
    ctx.beginPath(); ctx.arc(-2, -2, 3.8, 4.2, 8); ctx.stroke();
    ctx.fillStyle = '#8a6a2f'; ctx.beginPath(); ctx.arc(-14, 8, 3.4, 0, TAU); ctx.fill();
  } else if (e.type === 'kappa') {
    ctx.fillStyle = '#2e7d4f'; ctx.beginPath(); ctx.ellipse(0, 3, 12.5, 11, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f2e6b8'; ctx.beginPath(); ctx.ellipse(0, 5, 6.5, 5.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#35a05f'; ctx.beginPath(); ctx.arc(0, -7, 9.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#bfe8ff'; ctx.beginPath(); ctx.ellipse(0, -13.5, 6.5, 2.8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8fd0ff'; ctx.beginPath(); ctx.ellipse(0, -13.5, 3.6, 1.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(-4, -8, 1.9, 0, TAU); ctx.arc(4, -8, 1.9, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8b93c'; ctx.beginPath(); ctx.moveTo(-2.6, -3.4); ctx.lineTo(2.6, -3.4); ctx.lineTo(0, -1); ctx.closePath(); ctx.fill();
  } else if (e.type === 'lantern') {
    const sw = Math.sin(now / 500 + e.wob * 4) * 2;
    ctx.fillStyle = '#5a4632'; ctx.fillRect(-4, -19, 8, 4);
    ctx.fillStyle = '#ffb37c'; ctx.beginPath(); ctx.ellipse(0, 0, 13.5, 16, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(200,110,40,.6)'; ctx.lineWidth = 1.4;
    for (const rx of [-8, -4, 0, 4, 8]) { ctx.beginPath(); ctx.moveTo(rx, -15); ctx.quadraticCurveTo(rx * 1.3, 0, rx, 15); ctx.stroke(); }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(sw * .3, -3, 6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(sw * .3, -3, 3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff5d6e'; ctx.beginPath(); ctx.ellipse(sw * .3, 8.5, 2.6, 4.2, 0, 0, TAU); ctx.fill();
  } else if (e.type === 'crow') {
    const flap = Math.sin(now / 45 + e.wob * 9) * .6;
    ctx.fillStyle = '#23233d';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.scale(s, 1); ctx.rotate(-flap * .45);
      ctx.beginPath(); ctx.moveTo(3, -1); ctx.quadraticCurveTo(14, -11 - flap * 6, 22, -3 - flap * 8);
      ctx.quadraticCurveTo(15, 1, 9, 4); ctx.quadraticCurveTo(5, 1, 3, 3); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#17172a'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 8.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffb37c'; ctx.beginPath(); ctx.moveTo(9, -2); ctx.lineTo(16, 0); ctx.lineTo(9, 2.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(4, -2.4, 1.8, 0, TAU); ctx.fill();
  } else if (e.type === 'magma') {
    const sq = 1 + Math.sin(now / 200 + e.wob * 8) * .1;
    ctx.scale(1 / sq, sq);
    ctx.fillStyle = 'rgba(70,26,20,.92)';
    ctx.beginPath(); ctx.ellipse(0, 1, e.r, e.r * .88, 0, 0, TAU); ctx.fill();
    const gl = .6 + .4 * Math.sin(now / 300 + e.wob * 9);
    ctx.strokeStyle = 'rgba(255,122,61,' + gl + ')'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-8, -4); ctx.lineTo(-2, 1); ctx.lineTo(-5, 7); ctx.moveTo(3, -7); ctx.lineTo(6, -1); ctx.lineTo(11, 3); ctx.stroke();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(-4.5, -2, 2, 0, TAU); ctx.arc(4.5, -2, 2, 0, TAU); ctx.fill();
  } else if (e.type === 'golem') {
    ctx.fillStyle = '#6a5f52';
    ctx.beginPath(); ctx.ellipse(-14, 10, 8, 10, .2, 0, TAU); ctx.ellipse(14, 10, 8, 10, -.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#7d7060'; ctx.beginPath();
    ctx.moveTo(-15, 14); ctx.lineTo(-17, -8); ctx.quadraticCurveTo(0, -16, 17, -8); ctx.lineTo(15, 14); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#4a4136'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-15, -2); ctx.lineTo(-4, 3); ctx.lineTo(-7, 12); ctx.moveTo(6, -10); ctx.lineTo(10, 0); ctx.lineTo(5, 9); ctx.stroke();
    ctx.fillStyle = '#8a7c6a'; ctx.beginPath(); ctx.arc(0, -16, 10, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff9d3c'; ctx.beginPath(); ctx.arc(-4, -16, 2.1, 0, TAU); ctx.arc(4, -16, 2.1, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff5d3d'; ctx.beginPath(); ctx.arc(0, -24, 3, 0, TAU); ctx.fill();
  } else if (e.type === 'imp') {
    const fl = Math.sin(now / 60 + e.wob * 8) * .4;
    ctx.fillStyle = '#8f1d3a';
    for (const s of [-1, 1]) { ctx.save(); ctx.scale(s, 1); ctx.rotate(-fl * .4);
      ctx.beginPath(); ctx.moveTo(3, -2); ctx.quadraticCurveTo(11, -9 - fl * 4, 16, -3); ctx.quadraticCurveTo(10, 1, 6, 3); ctx.closePath(); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = '#c22f4e'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5c1224';
    ctx.beginPath(); ctx.moveTo(-7, -6); ctx.lineTo(-10, -13); ctx.lineTo(-3, -9); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, -6); ctx.lineTo(10, -13); ctx.lineTo(3, -9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe94d'; ctx.beginPath(); ctx.arc(-3.4, -1, 1.7, 0, TAU); ctx.arc(3.4, -1, 1.7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-2.4, 3.6); ctx.lineTo(-1.2, 6); ctx.lineTo(0, 3.6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(2.4, 3.6); ctx.lineTo(1.2, 6); ctx.lineTo(0, 3.6); ctx.closePath(); ctx.fill();
  } else if (e.type === 'snowman') {
    ctx.fillStyle = '#dfeef8'; ctx.beginPath(); ctx.arc(0, 9, e.r * .92, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f6fbff'; ctx.beginPath(); ctx.arc(0, -8, e.r * .68, 0, TAU); ctx.fill();
    ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(-4.5, -10, 1.7, 0, TAU); ctx.arc(4.5, -10, 1.7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(9, -5); ctx.lineTo(0, -3.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a6ea8'; ctx.beginPath(); ctx.arc(0, 4, 1.8, 0, TAU); ctx.arc(0, 12, 1.8, 0, TAU); ctx.fill();
    ctx.fillStyle = '#274b63'; ctx.fillRect(-9, -24, 18, 3.6);
    ctx.fillStyle = '#33597a'; ctx.fillRect(-6, -33, 12, 10);
  } else if (e.type === 'icefox') {
    const wag = Math.sin(now / 130 + e.wob * 9) * .35;
    ctx.strokeStyle = '#bfe9ff'; ctx.lineWidth = 3.4; ctx.beginPath();
    ctx.moveTo(-8, 4); ctx.quadraticCurveTo(-17, 2 + wag * 6, -19, -6 + wag * 5); ctx.stroke();
    ctx.fillStyle = '#dff3ff'; ctx.beginPath(); ctx.ellipse(0, 1, 12, 8.6, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-7, -5); ctx.lineTo(-9, -14); ctx.lineTo(-2.5, -8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, -5); ctx.lineTo(9, -14); ctx.lineTo(2.5, -8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8fd0f5'; ctx.beginPath(); ctx.moveTo(-7, -6.4); ctx.lineTo(-8, -11.4); ctx.lineTo(-4.4, -8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, -6.4); ctx.lineTo(8, -11.4); ctx.lineTo(4.4, -8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1b3a55'; ctx.beginPath(); ctx.arc(-3.4, -1, 1.6, 0, TAU); ctx.arc(3.4, -1, 1.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5aa7dd'; ctx.beginPath(); ctx.arc(0, 2.2, 1.5, 0, TAU); ctx.fill();
  } else if (e.type === 'penguin') {
    const wd = Math.sin(now / 170 + e.wob * 7) * .12; ctx.rotate(wd);
    ctx.fillStyle = '#22304a'; ctx.beginPath(); ctx.ellipse(0, 1, 11, 13, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f4f8ff'; ctx.beginPath(); ctx.ellipse(0, 4, 7, 9, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#22304a';
    ctx.beginPath(); ctx.moveTo(-10, -2); ctx.quadraticCurveTo(-16, 3, -12, 8); ctx.quadraticCurveTo(-9, 4, -8.6, 0); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(10, -2); ctx.quadraticCurveTo(16, 3, 12, 8); ctx.quadraticCurveTo(9, 4, 8.6, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(-3.4, -5, 1.6, 0, TAU); ctx.arc(3.4, -5, 1.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.moveTo(-2.6, -2.4); ctx.lineTo(2.6, -2.4); ctx.lineTo(0, .6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff9d3c'; ctx.beginPath(); ctx.ellipse(-4.6, 14.6, 3.6, 1.7, 0, 0, TAU); ctx.ellipse(4.6, 14.6, 3.6, 1.7, 0, 0, TAU); ctx.fill();
  } else if (e.type === 'wraith') {
    ctx.globalAlpha = .88;
    ctx.fillStyle = '#241543';
    ctx.beginPath(); ctx.arc(0, -3, 17, Math.PI, 0);
    ctx.lineTo(17, 13);
    for (let i = 0; i < 4; i++) { ctx.quadraticCurveTo(17 - i * 8.5 - 2.1, 7, 17 - i * 8.5 - 4.25, 13); ctx.quadraticCurveTo(17 - i * 8.5 - 6.4, 19, 17 - (i + 1) * 8.5, 13); }
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#c9a6ff'; ctx.beginPath(); ctx.ellipse(-5.6, -5, 2.5, 3.6, 0, 0, TAU); ctx.ellipse(5.6, -5, 2.5, 3.6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#0a0518'; ctx.beginPath(); ctx.ellipse(0, 4.5, 3.4, 4.6, 0, 0, TAU); ctx.fill();
    drawStar(0, -19, 4.6, now / 600, '#ffd94d');
  } else if (e.type === 'meteor') {
    ctx.save(); ctx.rotate(Math.sin(now / 900 + e.wob) * .14);
    ctx.fillStyle = '#4a3f35'; ctx.beginPath();
    ctx.moveTo(-e.r, 6); ctx.lineTo(-e.r * .6, -e.r * .7); ctx.lineTo(2, -e.r); ctx.lineTo(e.r * .8, -e.r * .4); ctx.lineTo(e.r, e.r * .5); ctx.lineTo(e.r * .3, e.r * .9); ctx.lineTo(-e.r * .5, e.r * .8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5d4f42'; ctx.beginPath(); ctx.arc(-6, -4, 6.5, 0, TAU); ctx.arc(8, 6, 5, 0, TAU); ctx.fill();
    const gl4 = .5 + .5 * Math.sin(now / 300 + e.wob * 6);
    ctx.strokeStyle = 'rgba(160,120,255,' + (.4 + .5 * gl4) + ')'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-14, 10); ctx.lineTo(-4, 0); ctx.lineTo(-10, -12); ctx.moveTo(6, 14); ctx.lineTo(12, 2); ctx.stroke();
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(-3, -1, 2, 0, TAU); ctx.arc(5, -3, 2, 0, TAU); ctx.fill();
    ctx.restore();
  } else if (e.type === 'starbit') {
    const tw = .7 + .3 * Math.sin(now / 160 + e.wob * 11);
    ctx.globalAlpha = tw;
    drawStar(0, 0, 11, now / 260 + e.wob, '#ffe98a');
    drawStar(0, 0, 5.4, now / 260 + e.wob, '#fff7cc');
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#8a6d1f'; ctx.beginPath(); ctx.arc(-2.6, -1, 1.3, 0, TAU); ctx.arc(2.6, -1, 1.3, 0, TAU); ctx.fill();
  } else if (e.type === 'bee') {
    const flap = Math.sin(now / 40 + e.wob * 9) * .7;
    ctx.fillStyle = 'rgba(230,245,255,.65)';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.scale(s, 1); ctx.rotate(-flap * .5);
      ctx.beginPath(); ctx.ellipse(6, -6, 6.5, 3.4, -.5, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#e8b93c'; ctx.beginPath(); ctx.ellipse(0, 1, 9.5, 7.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2c2410';
    ctx.beginPath(); ctx.ellipse(-3.4, 1, 2.4, 6.8, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(3.2, 1, 2.4, 6.8, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-12.5, 1); ctx.lineTo(-8.6, -1.4); ctx.lineTo(-8.6, 3.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(7, -1.5, 2.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff5d6e'; ctx.beginPath(); ctx.arc(7.8, -1.2, .9, 0, TAU); ctx.fill();
  } else if (e.type === 'ameba' || e.type === 'amebaS') {
    const sq = 1 + Math.sin(now / 210 + e.wob * 8) * .13;
    ctx.scale(1 / sq, sq);
    ctx.fillStyle = e.type === 'ameba' ? 'rgba(123,228,149,.8)' : 'rgba(123,228,149,.7)';
    ctx.beginPath(); ctx.ellipse(0, 1, e.r, e.r * .9, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(30,90,50,.55)';
    ctx.beginPath(); ctx.arc(-e.r * .3, 0, e.r * .2, 0, TAU); ctx.arc(e.r * .28, e.r * .22, e.r * .15, 0, TAU); ctx.arc(e.r * .1, -e.r * .3, e.r * .11, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.ellipse(-e.r * .38, -e.r * .36, e.r * .26, e.r * .15, -.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#0c3a22';
    ctx.beginPath(); ctx.arc(-e.r * .26, -e.r * .05, e.r * .09, 0, TAU); ctx.arc(e.r * .3, -e.r * .05, e.r * .09, 0, TAU); ctx.fill();
  } else if (e.type === 'frog') {
    const hop = Math.abs(Math.sin(now / 260 + e.wob * 6)) * 3;
    ctx.translate(0, -hop);
    ctx.fillStyle = '#3f9e4d'; ctx.beginPath(); ctx.ellipse(-9, 8, 6, 3.6, -.4, 0, TAU); ctx.ellipse(9, 8, 6, 3.6, .4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4cb85c'; ctx.beginPath(); ctx.ellipse(0, 2, 13.5, 10.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d9f4c2'; ctx.beginPath(); ctx.ellipse(0, 5.5, 8, 6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#4cb85c'; ctx.beginPath(); ctx.arc(-6.5, -6, 4.6, 0, TAU); ctx.arc(6.5, -6, 4.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-6.5, -6.5, 3.4, 0, TAU); ctx.arc(6.5, -6.5, 3.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(-6.5, -6.5, 1.7, 0, TAU); ctx.arc(6.5, -6.5, 1.7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8aff5c'; ctx.beginPath(); ctx.ellipse(0, 1.5, 3.4, 2.6, 0, 0, TAU); ctx.fill(); // 毒ぶくろ
    ctx.strokeStyle = '#2c6e38'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 1, 6.5, .3 * Math.PI, .7 * Math.PI); ctx.stroke();
  } else if (e.type === 'armor') {
    ctx.fillStyle = '#4a4f5c';
    for (const s of [-1, 1]) for (let l = 0; l < 3; l++) {
      ctx.beginPath(); ctx.ellipse(s * (e.r + 3), 4 + l * 6, 5, 3, s * .5, 0, TAU); ctx.fill();
    }
    const gl = .5 + .5 * Math.sin(now / 400 + e.wob * 5);
    ctx.fillStyle = '#788194'; ctx.beginPath(); ctx.ellipse(0, 2, e.r, e.r * .86, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(30,34,44,.6)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(0, 2, e.r * .68, e.r * .58, 0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 2, e.r * .36, e.r * .3, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#9aa6ba'; ctx.beginPath(); ctx.ellipse(-e.r * .3, -e.r * .34, e.r * .3, e.r * .16, -.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#565e70'; ctx.beginPath(); ctx.moveTo(-4, -e.r * .8); ctx.lineTo(0, -e.r * 1.18); ctx.lineTo(4, -e.r * .8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,217,77,' + (.35 + .4 * gl) + ')'; ctx.beginPath(); ctx.arc(-4.5, e.r * .28, 2, 0, TAU); ctx.arc(4.5, e.r * .28, 2, 0, TAU); ctx.fill();
  } else if (e.type === 'tenbit') {
    /* 第17弾: てんしの星屑（翼の生えた星屑。金のグロー＋白い小翼＋星型ボディ） */
    const fl = Math.sin(now / 120 + e.wob * 9) * .3;
    ctx.fillStyle = 'rgba(255,217,77,.3)'; ctx.beginPath(); ctx.arc(0, 0, e.r * 1.5, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.translate(s * (e.r + 2), -2); ctx.rotate(s * (.4 + fl));
      ctx.beginPath(); ctx.ellipse(s * 5, 0, 7, 3, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    drawStar(0, 0, e.r + 2, now / 500 + e.wob, '#ffd94d');
    drawStar(0, 0, (e.r + 2) * .55, now / 500 + e.wob, '#fff3c9');
    ctx.fillStyle = '#7a4a12'; ctx.beginPath(); ctx.arc(-3, -1, 1.6, 0, TAU); ctx.arc(3, -1, 1.6, 0, TAU); ctx.fill();
  } else if (e.type === 'boss' || e.type === 'miniboss') {
    drawBossArt(e, now);
  }
  ctx.restore();
  if (e.flash > 0) {
    ctx.save(); ctx.globalAlpha = Math.min(.75, e.flash / .09 * .75);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 1.05, 0, TAU); ctx.fill(); ctx.restore();
  }
  if (e.slowT > 0 || e.slow) { // アイスランスの鈍足表示
    ctx.save(); ctx.globalAlpha = .38;
    ctx.fillStyle = '#8fd8ff'; ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 1.08, 0, TAU); ctx.fill(); ctx.restore();
  }
  if (e.freezeT > 0) { // 第10弾: 凍結表示（氷に閉じ込められた見た目）
    ctx.save(); ctx.globalAlpha = .55;
    ctx.fillStyle = '#bfeaff'; ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 1.12, 0, TAU); ctx.fill();
    ctx.globalAlpha = .9; ctx.strokeStyle = '#e8fbff'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(e.x - e.r * .5, e.y - e.r * .7); ctx.lineTo(e.x - e.r * .1, e.y + e.r * .2); ctx.lineTo(e.x - e.r * .55, e.y + e.r * .6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(e.x + e.r * .55, e.y - e.r * .6); ctx.lineTo(e.x + e.r * .15, e.y + e.r * .3); ctx.stroke();
    ctx.restore();
  }
  if ((e.type === 'ghost' || e.type === 'boss' || e.type === 'miniboss' || e.type === 'golem' || e.type === 'shell' || e.type === 'snowman' || e.type === 'meteor' || e.type === 'wraith' || e.type === 'armor' || e.type === 'ameba' || e.elite) && e.hp < e.maxHp) {
    const w = e.r * 2;
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(e.x - e.r, e.y - e.r - 12, w, 5);
    ctx.fillStyle = '#ff5d7a'; ctx.fillRect(e.x - e.r, e.y - e.r - 12, w * clamp(e.hp / e.maxHp, 0, 1), 5);
  }
}
/* 第7弾: 人型キャラ（るあ=黒髪ボブの美少女／たいち=黒髪パーマの美男子）のちびキャラ描画。
   drawPlayer の transform（原点=足元中心, scale=向き）の中で描く */
function drawHumanBody(p, ch, now){
  const isRua = ch.human === 'rua';
  const skin = isRua ? '#ffe6d4' : '#ffdcc0';
  const hair = isRua ? '#16161f' : '#0f0f15';
  const step = p.moving ? Math.sin(p.bob * 2) * 2.2 : 0;
  // 脚＋靴
  ctx.fillStyle = isRua ? '#23232e' : '#191922';
  ctx.fillRect(-7.5, 6 - Math.max(0, step), 5.6, 8);
  ctx.fillRect(1.9, 6 - Math.max(0, -step), 5.6, 8);
  ctx.fillStyle = '#0a0a10';
  ctx.fillRect(-8.4, 13 - Math.max(0, step), 7.2, 3.4);
  ctx.fillRect(1.4, 13 - Math.max(0, -step), 7.2, 3.4);
  // 胴体（黒基調の服）
  ctx.fillStyle = isRua ? '#1d1d28' : '#14141d';
  ctx.beginPath();
  ctx.moveTo(-9, -3); ctx.lineTo(9, -3); ctx.lineTo(10.5, 8); ctx.lineTo(-10.5, 8); ctx.closePath(); ctx.fill();
  if (isRua) { // 白インナー＋チョーカー＋ピンクのリボン（Y2K）
    ctx.fillStyle = '#e9e9f2'; ctx.fillRect(-3.4, -3, 6.8, 5.5);
    ctx.fillStyle = '#0a0a10'; ctx.fillRect(-4.8, -4.8, 9.6, 2.1);
    ctx.fillStyle = '#e58bb1'; ctx.beginPath(); ctx.arc(0, -3.7, 1.8, 0, TAU); ctx.fill();
  } else { // 開襟＋シルバーのボタン（クール）
    ctx.fillStyle = '#2b2b38';
    ctx.beginPath(); ctx.moveTo(-4.6, -3); ctx.lineTo(0, 3.6); ctx.lineTo(4.6, -3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c9ccd8'; ctx.beginPath(); ctx.arc(0, 5.8, 1.3, 0, TAU); ctx.fill();
  }
  // 腕（袖＋手）
  const armSw = p.moving ? Math.sin(p.bob * 2) * 2.4 : Math.sin(now / 600) * .8;
  ctx.strokeStyle = isRua ? '#1d1d28' : '#14141d'; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-8.6, -1); ctx.lineTo(-11.4, 6 + armSw); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8.6, -1); ctx.lineTo(11.4, 6 - armSw); ctx.stroke();
  ctx.strokeStyle = skin; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(-11.4, 6 + armSw); ctx.lineTo(-12.1, 8.8 + armSw); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(11.4, 6 - armSw); ctx.lineTo(12.1, 8.8 - armSw); ctx.stroke();
  if (isRua) {
    // 第16弾: 猫耳（髪色の耳＋ピンクの内耳）。後ろ髪より先に描いて根元を隠す
    ctx.fillStyle = hair;
    ctx.beginPath(); ctx.moveTo(-10.5, -23); ctx.lineTo(-13.5, -34.5); ctx.lineTo(-2.5, -26.5); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(10.5, -23); ctx.lineTo(13.5, -34.5); ctx.lineTo(2.5, -26.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = ch.earIn;
    ctx.beginPath(); ctx.moveTo(-10.2, -25.4); ctx.lineTo(-12, -31.6); ctx.lineTo(-5.4, -26.8); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(10.2, -25.4); ctx.lineTo(12, -31.6); ctx.lineTo(5.4, -26.8); ctx.closePath(); ctx.fill();
    // 黒髪ボブの後ろ髪: 丸みのあるシルエット、サイドはまっすぐ肩まで（ふわっとさせない）
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.moveTo(-13.6, 3);
    ctx.quadraticCurveTo(-14.6, -12, -12.4, -19.5);
    ctx.quadraticCurveTo(-9.5, -28.5, 0, -28.5);
    ctx.quadraticCurveTo(9.5, -28.5, 12.4, -19.5);
    ctx.quadraticCurveTo(14.6, -12, 13.6, 3);
    ctx.quadraticCurveTo(0, 6.8, -13.6, 3);
    ctx.closePath(); ctx.fill();
  } else {
    // 第16弾: 猫耳（髪色の耳＋内耳）。後ろ髪より先に描いて根元を隠す
    ctx.fillStyle = hair;
    ctx.beginPath(); ctx.moveTo(-9.5, -22); ctx.lineTo(-12, -32.5); ctx.lineTo(-2, -25.5); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(9.5, -22); ctx.lineTo(12, -32.5); ctx.lineTo(2, -25.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = ch.earIn;
    ctx.beginPath(); ctx.moveTo(-9.2, -24.2); ctx.lineTo(-10.6, -30.2); ctx.lineTo(-4.8, -25.6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(9.2, -24.2); ctx.lineTo(10.6, -30.2); ctx.lineTo(4.8, -25.6); ctx.closePath(); ctx.fill();
    // 黒髪パーマの後ろ髪: 短めで頭に沿う
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.moveTo(-12.2, -5);
    ctx.quadraticCurveTo(-13.2, -19, -8, -25);
    ctx.quadraticCurveTo(0, -29.5, 8, -25);
    ctx.quadraticCurveTo(13.2, -19, 12.2, -5);
    ctx.quadraticCurveTo(6, -9, 0, -8.4);
    ctx.quadraticCurveTo(-6, -9, -12.2, -5);
    ctx.closePath(); ctx.fill();
  }
  // 頭（顔）
  ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(0, -14.5, 10.8, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(-10.6, -13.5, 2.3, 0, TAU); ctx.arc(10.6, -13.5, 2.3, 0, TAU); ctx.fill();
  if (isRua) {
    // 前髪（目の上でまっすぐ）
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.moveTo(-10.8, -14.6);
    ctx.quadraticCurveTo(-11.2, -25.8, 0, -26.2);
    ctx.quadraticCurveTo(11.2, -25.8, 10.8, -14.6);
    ctx.quadraticCurveTo(5, -18.4, 0, -18);
    ctx.quadraticCurveTo(-5, -18.4, -10.8, -14.6);
    ctx.closePath(); ctx.fill();
    drawStar(11.6, -20.5, 3.1, .4, '#e58bb1'); // 星のヘアピン
    if (p.blink > 0) {
      ctx.strokeStyle = '#241722'; ctx.lineWidth = 1.7;
      ctx.beginPath(); ctx.moveTo(-7.2, -12.6); ctx.lineTo(-2.4, -12.6); ctx.moveTo(2.4, -12.6); ctx.lineTo(7.2, -12.6); ctx.stroke();
    } else {
      // 大きな猫目（縦長の瞳＋ハイライト＋まつげ）
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#241722';
        ctx.beginPath(); ctx.ellipse(s * 4.9, -12.4, 2.7, 3.9, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(s * 4.9 - .8, -13.8, 1.05, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(s * 4.9 + .9, -10.9, .55, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#241722'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(s * 7.3, -15.2); ctx.lineTo(s * 8.6, -16.3); ctx.stroke();
      }
    }
    // ほっぺ＋小さな口
    ctx.fillStyle = 'rgba(255,130,165,.5)';
    ctx.beginPath(); ctx.ellipse(-7.4, -8.4, 2.6, 1.4, 0, 0, TAU); ctx.ellipse(7.4, -8.4, 2.6, 1.4, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#c25e7e'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(0, -7.6, 1.6, .25, Math.PI - .25); ctx.stroke();
  } else {
    // パーマの前髪: うねるカールを並べる
    ctx.fillStyle = hair;
    const curls = [[-8.6, -22.6, 3.9], [-4.4, -24.6, 4.3], [0, -25.4, 4.5], [4.4, -24.6, 4.3], [8.6, -22.6, 3.9], [-6.4, -19.8, 3.1], [6.4, -19.8, 3.1], [0, -21.4, 3.4]];
    for (const [cx, cy, cr] of curls) { ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.fill(); }
    // 眉＋クールな細目
    ctx.strokeStyle = '#17110d'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-7.4, -16.8); ctx.lineTo(-2.6, -17.4); ctx.moveTo(2.6, -17.4); ctx.lineTo(7.4, -16.8); ctx.stroke();
    if (p.blink > 0) {
      ctx.beginPath(); ctx.moveTo(-7, -12.4); ctx.lineTo(-2.6, -12.4); ctx.moveTo(2.6, -12.4); ctx.lineTo(7, -12.4); ctx.stroke();
    } else {
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#17110d';
        ctx.beginPath(); ctx.ellipse(s * 4.8, -12.2, 2.3, 2.7, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(s * 4.8 - .7, -13.2, .8, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#17110d'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(s * 2.4, -14.6); ctx.lineTo(s * 7.2, -14.9); ctx.stroke(); // まぶたのライン
      }
    }
    // 口（少しだけ笑う）＋銀のピアス
    ctx.strokeStyle = '#a86a4a'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(1.2, -7.4, 2, .3, Math.PI * .75); ctx.stroke();
    ctx.fillStyle = '#d7e3f2'; ctx.beginPath(); ctx.arc(11.9, -11.4, 1, 0, TAU); ctx.fill();
  }
}
/* 第10弾: 覚醒イラスト（UR 5凸）のゲーム内エフェクト。本体の後・ワールド座標でキャラ別の豪華装飾を描く */
function drawAwakenPlayerExtras(p, now, bobY){
  const cx = p.x, cy = p.y + bobY;
  // 共通: 回る金のきらめき
  for (let i = 0; i < 3; i++) {
    const a = now / 650 + (i / 3) * TAU;
    drawStar(cx + Math.cos(a) * 30, cy - 8 + Math.sin(a) * 22, 3.6, now / 300 + i, i % 2 ? '#ffd94d' : '#fff3c9');
  }
  if (p.char === 'celestia') {
    // 光輪＋翼＋星の冠
    ctx.save();
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy - 50, 15, 4.6, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,217,77,.4)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(cx, cy - 50, 15, 4.6, 0, 0, TAU); ctx.stroke();
    const flap = Math.sin(now / 260) * .18;
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.translate(cx + s * 17, cy - 12); ctx.rotate(s * (.5 + flap));
      ctx.beginPath(); ctx.ellipse(s * 8, 0, 10.5, 4.2, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(s * 6, 4.5, 7.5, 3.2, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    drawStar(cx, cy - 40, 5, now / 500, '#ffd94d');
    ctx.restore();
  } else if (p.char === 'nebula') {
    // 周回する星と小惑星＋星雲のグロー
    ctx.save();
    const grad = ctx.createRadialGradient(cx, cy - 6, 6, cx, cy - 6, 42);
    grad.addColorStop(0, 'rgba(138,108,255,0)');
    grad.addColorStop(1, 'rgba(138,108,255,.28)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(cx, cy - 6, 42, 0, TAU); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const a = now / 800 + (i / 3) * TAU;
      const ox = cx + Math.cos(a) * 32, oy = cy - 8 + Math.sin(a) * 13;
      if (i === 0) { ctx.fillStyle = '#7df9ff'; ctx.beginPath(); ctx.arc(ox, oy, 3.4, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(125,249,255,.7)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(ox, oy, 6.4, 2.2, -.4, 0, TAU); ctx.stroke(); }
      else drawStar(ox, oy, 3.4, now / 260 + i * 2, i === 1 ? '#ff9de2' : '#ffe94d');
    }
    ctx.restore();
  } else if (p.char === 'rua') {
    // 舞う薔薇の花びら＋金の薔薇の髪飾り
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const ph = ((now / 26 + i * 37) % 52);
      const px = cx + Math.sin(now / 700 + i * 1.9) * 24, py = cy - 34 + ph;
      ctx.save(); ctx.translate(px, py); ctx.rotate(now / 300 + i * 1.7); ctx.globalAlpha = .85 * (1 - ph / 60);
      ctx.fillStyle = i % 2 ? '#e58bb1' : '#c22f4e';
      ctx.beginPath(); ctx.ellipse(0, 0, 3.6, 2.1, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    const gx = cx + 13.5 * p.face, gy = cy - 27;
    ctx.fillStyle = '#8a6d1e'; ctx.beginPath(); ctx.arc(gx, gy, 4.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(gx, gy, 3.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c22f4e'; ctx.beginPath(); ctx.arc(gx, gy, 1.9, 0, TAU); ctx.fill();
    ctx.restore();
  } else if (p.char === 'taichi') {
    // 黒雷のオーラ（両脇に瞬く黒い稲妻）
    ctx.save(); ctx.lineJoin = 'round';
    for (const s of [-1, 1]) {
      const flick = Math.sin(now / 47 + s * 2.4) > -.2 ? 1 : .25;
      const bx = cx + s * 21, by = cy - 26;
      ctx.globalAlpha = flick;
      ctx.strokeStyle = '#241a4f'; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - s * 4, by + 11); ctx.lineTo(bx + s * 1.5, by + 13); ctx.lineTo(bx - s * 3.5, by + 25); ctx.stroke();
      ctx.strokeStyle = '#8a7dff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - s * 4, by + 11); ctx.lineTo(bx + s * 1.5, by + 13); ctx.lineTo(bx - s * 3.5, by + 25); ctx.stroke();
    }
    ctx.restore();
  } else if (p.char === 'sui') {
    // モフモフ増量の綿雲＋宝石のきらめき＋大きなリボン
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + now / 2400;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 19, cy + 1 + Math.sin(a) * 15, 5.4, 0, TAU); ctx.fill();
    }
    // リボン（帽子の横）
    const rx = cx + 14, ry = cy - 33;
    ctx.fillStyle = '#ff8fab';
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 8, ry - 5); ctx.lineTo(rx - 7.4, ry + 4.4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + 8, ry - 5); ctx.lineTo(rx + 7.4, ry + 4.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(rx, ry, 2.7, 0, TAU); ctx.fill();
    // 宝石のきらめき
    drawStar(cx - 10, cy + 12, 3.2, now / 280, '#7df9ff');
    drawStar(cx + 11, cy + 9, 2.6, now / 280 + 2, '#ff9de2');
    ctx.restore();
  } else if (p.char === 'angel') {
    // 第16弾: 大きな光輪＋ゆらめく白翼＋金の羽
    ctx.save();
    ctx.strokeStyle = 'rgba(255,217,77,.4)'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.ellipse(cx, cy - 52, 17, 5.2, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.ellipse(cx, cy - 52, 17, 5.2, 0, 0, TAU); ctx.stroke();
    const flap = Math.sin(now / 240) * .2;
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.translate(cx + s * 16, cy - 10); ctx.rotate(s * (.45 + flap));
      ctx.beginPath(); ctx.ellipse(s * 9, 0, 12, 4.6, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(s * 7, 5.4, 9, 3.6, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    drawStar(cx - 14, cy + 10, 3, now / 300, '#ffd94d');
    ctx.restore();
  } else if (p.char === 'devil') {
    // 第16弾: コウモリ羽＋紫の炎のオーラ
    ctx.save();
    for (const s of [-1, 1]) {
      const fl = Math.sin(now / 130 + s * 2.1) * 1.6;
      ctx.fillStyle = 'rgba(138,92,246,.75)';
      ctx.beginPath(); ctx.ellipse(cx + s * 13, cy + 8, 3.4, 6.4 + fl, s * .25, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3a2150';
      ctx.save(); ctx.translate(cx + s * 15, cy - 8); ctx.rotate(s * (.35 + Math.sin(now / 300) * .1));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * 15, -8, s * 17, 2);
      ctx.quadraticCurveTo(s * 12, 2, s * 11, 7);
      ctx.quadraticCurveTo(s * 7, 3, s * 5, 10);
      ctx.quadraticCurveTo(s * 2, 5, 0, 8);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  } else if (p.char === 'tamamo') {
    // 第17弾: 周回するお札＋紫の霊炎＋金の尾先のきらめき
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const a = now / 700 + (i / 3) * TAU;
      const ox = cx + Math.cos(a) * 30, oy = cy - 6 + Math.sin(a) * 16;
      ctx.save(); ctx.translate(ox, oy); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = '#fdfaff'; ctx.fillRect(-4.4, -6.4, 8.8, 12.8);
      ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 1.2; ctx.strokeRect(-4.4, -6.4, 8.8, 12.8);
      ctx.fillStyle = '#e03a3a'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, TAU); ctx.fill();
      ctx.restore();
    }
    for (const s of [-1, 1]) {
      const fl = Math.sin(now / 150 + s * 2.3) * 1.4;
      ctx.fillStyle = 'rgba(176,108,255,.7)';
      ctx.beginPath(); ctx.ellipse(cx + s * 20, cy + 10, 3.2, 6 + fl, s * .25, 0, TAU); ctx.fill();
    }
    drawStar(cx - 16, cy + 14, 3, now / 300, '#ffd94d');
    drawStar(cx + 17, cy + 12, 2.6, now / 300 + 2, '#c9a6ff');
    ctx.restore();
  }
}
