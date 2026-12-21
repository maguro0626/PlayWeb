/* まじょねこサバイバーズ 本体 (2/2) — survivors_main1.js の直後に読み込むこと。 */
'use strict';
function drawPlayer(p, now){
  const ch = CHARS[p.char] || CHARS.nowa;
  const bobY = p.moving ? Math.abs(Math.sin(p.bob)) * -2.4 : Math.sin(now / 600) * 1.1;
  ctx.save(); ctx.translate(p.x, p.y + bobY);
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(0, 15 - bobY, 15, 5, 0, 0, TAU); ctx.fill();
  if (p.hurtT > 0 && Math.floor(now / 70) % 2 === 0) ctx.globalAlpha = .32; /* 11: 被弾後の無敵時間は本体を点滅させる */
  if (isAwakened(p.char)) { // 第10弾: 覚醒の金のオーラリング（本体の後ろ）
    ctx.save();
    const pulse = 1 + Math.sin(now / 380) * .05;
    const grad = ctx.createRadialGradient(0, -6, 8, 0, -6, 40 * pulse);
    grad.addColorStop(0, 'rgba(255,217,77,0)');
    grad.addColorStop(.75, 'rgba(255,217,77,.10)');
    grad.addColorStop(1, 'rgba(255,217,77,.34)');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(0, -6, 40 * pulse, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 6]); ctx.lineDashOffset = -now / 40;
    ctx.beginPath(); ctx.arc(0, -6, 31 * pulse, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  ctx.scale(p.face, 1);
  if (ch.human) { drawHumanBody(p, ch, now); } else {
  const eyeCol = ch.eye || '#ffd94d';
  // しっぽ（すいはグレーのポイント＋太くてモフモフ）
  const wag = Math.sin(now / 240) * 4;
  ctx.strokeStyle = ch.fluffy ? ch.point : ch.body; ctx.lineWidth = ch.fluffy ? 7.5 : 4.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-11, 7); ctx.quadraticCurveTo(-22, 9, -24, -2 + wag); ctx.stroke();
  // マント
  const flut = p.moving ? Math.sin(p.bob * 1.4) * 3 : Math.sin(now / 500) * 1.4;
  ctx.fillStyle = ch.cape;
  ctx.beginPath(); ctx.moveTo(-4, -4);
  ctx.quadraticCurveTo(-19 - Math.abs(flut), 6, -15 + flut, 17);
  ctx.quadraticCurveTo(-4, 13, 3, 15); ctx.quadraticCurveTo(6, 4, 4, -4); ctx.closePath(); ctx.fill();
  // 体（すいはモフモフの輪郭＋大きな体）
  if (ch.fluffy) {
    ctx.fillStyle = ch.body;
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 13.5, 2 + Math.sin(a) * 13.5, 6.4, 0, TAU); ctx.fill();
    }
  }
  if (ch.angel) { // 第16弾: 天使猫の白い翼（体の後ろ）
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    for (const s of [-1, 1]) {
      ctx.save(); ctx.translate(s * 12, 2); ctx.rotate(s * .5);
      ctx.beginPath(); ctx.ellipse(s * 5, 0, 7.5, 3.2, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(s * 4, 3.8, 5.6, 2.4, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
  if (ch.devil) { // 第16弾: 悪魔猫のコウモリ羽（体の後ろ）
    ctx.fillStyle = '#3a2150';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 10, -2);
      ctx.quadraticCurveTo(s * 21, -8, s * 22, -1);
      ctx.quadraticCurveTo(s * 18, 0, s * 17.5, 3.4);
      ctx.quadraticCurveTo(s * 14.5, .8, s * 13.4, 5.4);
      ctx.quadraticCurveTo(s * 11, 2.6, s * 10, 4);
      ctx.closePath(); ctx.fill();
    }
  }
  if (ch.fox) { // 第17弾: 九尾の妖狐猫の尾（体の後ろに扇状の5尾、白＋紫の先）
    const sway = Math.sin(now / 300) * 2;
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * .5, len = 21 - Math.abs(i - 2) * 2.4;
      const tx = Math.cos(a) * len * .9, ty = 8 + Math.sin(a) * len * .55 + sway * (i - 2) * .3;
      ctx.strokeStyle = ch.body; ctx.lineWidth = 5.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.quadraticCurveTo(tx * .5, ty + 4, tx, ty); ctx.stroke();
      ctx.fillStyle = '#c9a6ff'; ctx.beginPath(); ctx.arc(tx, ty, 3.1, 0, TAU); ctx.fill();
    }
  }
  ctx.fillStyle = ch.body; ctx.beginPath(); ctx.arc(0, 2, ch.fluffy ? 16.5 : 14.5, 0, TAU); ctx.fill();
  ctx.fillStyle = ch.belly; ctx.beginPath(); ctx.ellipse(2, 6, ch.fluffy ? 9.5 : 7.5, ch.fluffy ? 7 : 5.5, 0, 0, TAU); ctx.fill();
  // 耳
  ctx.fillStyle = ch.body;
  ctx.beginPath(); ctx.moveTo(-11, -6); ctx.lineTo(-14.5, -19); ctx.lineTo(-3.5, -11.5); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(11, -6); ctx.lineTo(14.5, -19); ctx.lineTo(3.5, -11.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = ch.earIn;
  ctx.beginPath(); ctx.moveTo(-10.6, -9); ctx.lineTo(-12.4, -16); ctx.lineTo(-6, -11.6); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(10.6, -9); ctx.lineTo(12.4, -16); ctx.lineTo(6, -11.6); ctx.closePath(); ctx.fill();
  if (ch.fluffy) { // ラグドールのポイント: 耳の先は薄いグレー
    ctx.fillStyle = ch.point;
    ctx.beginPath(); ctx.moveTo(-14.5, -19); ctx.lineTo(-12.1, -13.2); ctx.lineTo(-9, -15.2); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(14.5, -19); ctx.lineTo(12.1, -13.2); ctx.lineTo(9, -15.2); ctx.closePath(); ctx.fill();
  }
  // 顔
  if (p.blink > 0) {
    ctx.strokeStyle = eyeCol; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-8, -2); ctx.lineTo(-3, -2); ctx.moveTo(3, -2); ctx.lineTo(8, -2); ctx.stroke();
  } else {
    ctx.fillStyle = eyeCol;
    ctx.beginPath(); ctx.ellipse(-5.5, -2, 2.5, 3.5, 0, 0, TAU); ctx.ellipse(5.5, -2, 2.5, 3.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#14100a';
    ctx.beginPath(); ctx.ellipse(-5.5, -1.6, 1.1, 2.2, 0, 0, TAU); ctx.ellipse(5.5, -1.6, 1.1, 2.2, 0, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#ff8fab'; ctx.beginPath(); ctx.moveTo(-1.6, 2); ctx.lineTo(1.6, 2); ctx.lineTo(0, 3.8); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-8, 2.5); ctx.lineTo(-14.5, 1); ctx.moveTo(-8, 4.5); ctx.lineTo(-14, 5.5);
  ctx.moveTo(8, 2.5); ctx.lineTo(14.5, 1); ctx.moveTo(8, 4.5); ctx.lineTo(14, 5.5); ctx.stroke();
  // 鈴
  ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(0, 13.5, 3.4, 0, TAU); ctx.fill();
  ctx.fillStyle = '#b8860b'; ctx.beginPath(); ctx.arc(0, 14.8, 1.2, 0, TAU); ctx.fill();
  if (ch.devil) { // 第16弾: 角（帽子より先に描いて根元を帽子で隠す）
    ctx.fillStyle = '#4a2a6e';
    ctx.beginPath(); ctx.moveTo(-9, -20); ctx.quadraticCurveTo(-14, -27, -16, -34); ctx.quadraticCurveTo(-10.5, -29, -6.5, -22.5); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(9, -20); ctx.quadraticCurveTo(14, -27, 16, -34); ctx.quadraticCurveTo(10.5, -29, 6.5, -22.5); ctx.closePath(); ctx.fill();
  }
  // とんがり帽子
  ctx.fillStyle = ch.hat; ctx.beginPath(); ctx.ellipse(0, -11.5, 16.5, 4.8, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-11.5, -12.5);
  ctx.quadraticCurveTo(-7, -27, 3.5, -33);
  ctx.quadraticCurveTo(10.5, -35.5, 8.5, -27);
  ctx.quadraticCurveTo(11, -18, 11.5, -12.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = ch.band; ctx.fillRect(-11.8, -14.6, 23.6, 3.1);
  drawStar(5.5, -31.5, 4.6, now / 700, '#ffe94d');
  if (ch.angel) { // 第16弾: 光輪（帽子の上）
    ctx.strokeStyle = 'rgba(255,217,77,.4)'; ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.ellipse(0, -41, 10, 3, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(0, -41, 10, 3, 0, 0, TAU); ctx.stroke();
  }
  }
  ctx.restore();
  // オービットの月の刃（進化形ルナシールドは大きな盾刃＋シールドリング）
  const ow = p.weapons.find(w => w.id === 'orbit' || w.id === 'lunaorb');
  if (ow && S.state !== 'title') {
    const isLuna = ow.id === 'lunaorb';
    const st = WEAPONS[ow.id].lv[ow.lv - 1];
    if (isLuna) {
      ctx.save(); ctx.strokeStyle = 'rgba(201,166,255,.4)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, st.radius, 0, TAU); ctx.stroke(); ctx.restore();
    }
    for (let i = 0; i < st.count; i++) {
      const a = p.orbitAng + (i / st.count) * TAU;
      const bx = p.x + Math.cos(a) * st.radius, by = p.y + Math.sin(a) * st.radius;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(a + Math.PI / 2);
      const sc = isLuna ? 1.7 : 1;
      ctx.scale(sc, sc);
      ctx.fillStyle = isLuna ? 'rgba(201,166,255,.35)' : 'rgba(255,233,168,.28)'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, 11.5, 0, TAU); ctx.arc(5.5, -2.5, 9.5, 0, TAU);
      ctx.fillStyle = isLuna ? '#e6d5ff' : '#ffe9a8'; ctx.fill('evenodd');
      ctx.restore();
    }
  }
  // かいてんノコギリの刃（進化形ギガバズソーは刃が大きい）
  const sw2 = p.weapons.find(w => w.id === 'saw' || w.id === 'gigasaw');
  if (sw2 && S.state !== 'title') {
    const st = WEAPONS[sw2.id].lv[sw2.lv - 1];
    const bsc = (st.blade || 20) / 20;
    for (let i = 0; i < st.count; i++) {
      const a = p.sawAng + (i / st.count) * TAU;
      const bx = p.x + Math.cos(a) * st.radius, by = p.y + Math.sin(a) * st.radius;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(now / 40 + i * 2); ctx.scale(bsc, bsc);
      ctx.fillStyle = sw2.id === 'gigasaw' ? 'rgba(255,217,77,.25)' : 'rgba(215,227,242,.25)'; ctx.beginPath(); ctx.arc(0, 0, 23, 0, TAU); ctx.fill();
      ctx.fillStyle = sw2.id === 'gigasaw' ? '#ffe9a8' : '#c7d3e4';
      ctx.beginPath();
      for (let t = 0; t < 8; t++) {
        const ta = t / 8 * TAU;
        ctx.lineTo(Math.cos(ta) * 20, Math.sin(ta) * 20);
        ctx.lineTo(Math.cos(ta + .3) * 13, Math.sin(ta + .3) * 13);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5a6a82'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
  // UR専用武器「星霊のオーラ／聖域」: 常時展開する大きなオーラの円＋回る星屑
  const aw = p.weapons.find(w => w.id === 'uraura' || w.id === 'ursanct');
  if (aw && S.state !== 'title') {
    const isSanct = aw.id === 'ursanct';
    const ast = WEAPONS[aw.id].lv[aw.lv - 1];
    ctx.save();
    const pulse = 1 + Math.sin(now / 420) * .02;
    const grad = ctx.createRadialGradient(p.x, p.y, ast.radius * .55, p.x, p.y, ast.radius * pulse);
    grad.addColorStop(0, 'rgba(183,166,255,0)');
    grad.addColorStop(.8, isSanct ? 'rgba(255,157,226,.10)' : 'rgba(138,108,255,.10)');
    grad.addColorStop(1, isSanct ? 'rgba(255,157,226,.30)' : 'rgba(138,108,255,.30)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(p.x, p.y, ast.radius * pulse, 0, TAU); ctx.fill();
    ctx.strokeStyle = isSanct ? 'rgba(255,157,226,.55)' : 'rgba(183,166,255,.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, ast.radius * pulse, 0, TAU); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = now / 900 + (i / 6) * TAU;
      drawStar(p.x + Math.cos(a) * ast.radius * .92, p.y + Math.sin(a) * ast.radius * .92, 5, now / 300 + i, isSanct ? '#ff9de2' : '#d9ccff');
    }
    ctx.restore();
  }
  // 第10弾: まほうのオーブ／プラネットオーブ（周回する魔法の球体）
  const mw = p.weapons.find(w => w.id === 'morb' || w.id === 'planetorb');
  if (mw && S.state !== 'title') {
    const isPlanet = mw.id === 'planetorb';
    const mst = WEAPONS[mw.id].lv[mw.lv - 1];
    ctx.save(); ctx.strokeStyle = isPlanet ? 'rgba(255,217,77,.35)' : 'rgba(201,166,255,.3)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(p.x, p.y, mst.radius, 0, TAU); ctx.stroke(); ctx.restore();
    for (let i = 0; i < mst.count; i++) {
      const a = p.morbAng + (i / mst.count) * TAU;
      const bx = p.x + Math.cos(a) * mst.radius, by = p.y + Math.sin(a) * mst.radius;
      ctx.save(); ctx.translate(bx, by);
      const or_ = isPlanet ? 13 : 9.5;
      ctx.fillStyle = isPlanet ? 'rgba(255,217,77,.3)' : 'rgba(201,166,255,.3)'; ctx.beginPath(); ctx.arc(0, 0, or_ + 4.5, 0, TAU); ctx.fill();
      const og = ctx.createRadialGradient(-2.5, -3, 1, 0, 0, or_);
      og.addColorStop(0, '#ffffff'); og.addColorStop(.45, isPlanet ? '#ffd94d' : '#c9a6ff'); og.addColorStop(1, isPlanet ? '#c9862e' : '#5b3aa8');
      ctx.fillStyle = og; ctx.beginPath(); ctx.arc(0, 0, or_, 0, TAU); ctx.fill();
      if (isPlanet) { ctx.strokeStyle = 'rgba(255,243,201,.85)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(0, 0, or_ + 5.5, 3.6, -.35, 0, TAU); ctx.stroke(); }
      ctx.restore();
    }
  }
  if (isAwakened(p.char) && S.state !== 'title') drawAwakenPlayerExtras(p, now, bobY);
  if (p.hurtT > 0) {
    ctx.save(); ctx.globalAlpha = (p.hurtT / .35) * .38;
    ctx.fillStyle = '#ff3d55'; ctx.beginPath(); ctx.arc(p.x, p.y, 21, 0, TAU); ctx.fill(); ctx.restore();
  }
}
function draw(){
  if(S.state==='title'&&document.getElementById('catModel')?.open)return;
  if (window.__sv3d && window.__sv3d.active()) { window.__sv3d.draw(); return; } /* 3D描画層（状態・ロジックは従来どおり） */
  if (svPixi) { svPixi.draw(); return; } /* PixiJS 描画層（フェーズ3移行）。状態・ロジックは従来どおり */
  const now = performance.now();
  const shx = S.shake ? rand(-S.shake, S.shake) * .6 : 0, shy = S.shake ? rand(-S.shake, S.shake) * .6 : 0;
  const camFocus = localPlayer().alive ? localPlayer() : (alivePlayers()[0] || localPlayer());
  cam.x = camFocus.x - viewW / 2 + shx; cam.y = camFocus.y - viewH / 2 + shy;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawBackground(cam.x, cam.y);
  ctx.save(); ctx.translate(-cam.x, -cam.y);
  /* 第17弾: ビューポート外カリング。同期範囲（最大2400）は画面より遥かに広く、ゲストは画面外の
     敵・弾・ジェムまで全数描画していたのが重さの主因だった。描画だけを間引くので、
     ホストのシミュレーション・同期の正確さには一切影響しない（ホスト/ソロの描画も軽くなる） */
  const vw0 = cam.x, vw1 = cam.x + viewW, vh0 = cam.y, vh1 = cam.y + viewH;
  const inView = (x, y, m) => x > vw0 - m && x < vw1 + m && y > vh0 - m && y < vh1 + m;
  for (const c of clouds) {
    if (!inView(c.x, c.y, c.r + 30)) continue;
    ctx.globalAlpha = .34 * clamp(c.ttl / c.max, 0, 1);
    ctx.fillStyle = '#9b59d0';
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#6fe08a';
    ctx.beginPath(); ctx.arc(c.x - 16, c.y + 8, c.r * .55, 0, TAU); ctx.arc(c.x + 18, c.y - 6, c.r * .45, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
  for (const g of gems) { if (inView(g.x, g.y, 26)) drawGem(g, now); }
  for (const pk of pickups) drawChest(pk, now);
  for (const f of S.fountains) { // 回復の泉（ランダムイベント）
    if (!inView(f.x, f.y, f.r + 16)) continue;
    ctx.save(); ctx.translate(f.x, f.y);
    const fade = clamp(f.ttl / 3, 0, 1);
    ctx.globalAlpha = .32 * fade; ctx.fillStyle = '#38b6ff'; ctx.beginPath(); ctx.arc(0, 0, f.r, 0, TAU); ctx.fill();
    ctx.globalAlpha = .55 * fade; ctx.fillStyle = '#7df9ff'; ctx.beginPath(); ctx.arc(0, 0, f.r * .55, 0, TAU); ctx.fill();
    ctx.globalAlpha = .85 * fade; ctx.strokeStyle = '#bfe9ff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, f.r * (.85 + .08 * Math.sin(now / 300)), 0, TAU); ctx.stroke();
    ctx.globalAlpha = fade; ctx.font = '30px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⛲', 0, Math.sin(now / 280) * 4);
    ctx.restore();
  }
  for (const s of eshots) {
    if (!inView(s.x, s.y, 24)) continue;
    ctx.save(); ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(138,255,92,.3)'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8aff5c'; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#eaffea'; ctx.beginPath(); ctx.arc(-2, -2, 2.6, 0, TAU); ctx.fill();
    ctx.restore();
  }
  for (const e of enemies) { if (inView(e.x, e.y, e.r * 2 + 80)) drawEnemy(e, now); }
  for (const p of projs) {
    if (!inView(p.x, p.y, (p.r || 14) + 46)) continue;
    if (p.type === 'star') {
      if (p.big) { // ギャラクシーレイ: 太い銀河の光線
        ctx.save(); ctx.globalAlpha = .3; ctx.fillStyle = '#c9a6ff'; ctx.beginPath(); ctx.arc(p.x, p.y, 17, 0, TAU); ctx.fill(); ctx.restore();
        drawStar(p.x, p.y, 15, now / 90, '#b18cff'); drawStar(p.x, p.y, 8, now / 90, '#efe6ff');
      } else { drawStar(p.x, p.y, 8.5, now / 90, '#ffe94d'); drawStar(p.x, p.y, 4, now / 90, '#fff7cc'); }
    }
    else if (p.type === 'feather') { // 第16弾: 聖なる羽根（白＋金の羽根型）
      const fa = Math.atan2(p.vy || 0, p.vx || 1);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(fa); if (p.big) ctx.scale(1.5, 1.5);
      ctx.fillStyle = 'rgba(255,233,168,.4)'; ctx.beginPath(); ctx.ellipse(0, 0, 14, 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fffbe9'; ctx.beginPath(); ctx.ellipse(1, 0, 11, 4.6, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#e8b93c'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(11, 0); ctx.stroke();
      ctx.restore();
    }
    else if (p.type === 'ofuda') { // 第17弾: 神楽のお札（白い札＋赤い印。進化形は金の札）
      const fa = Math.atan2(p.vy || 0, p.vx || 1);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(fa); if (p.big) ctx.scale(1.5, 1.5);
      ctx.fillStyle = p.big ? 'rgba(255,217,77,.45)' : 'rgba(201,166,255,.4)'; ctx.beginPath(); ctx.ellipse(0, 0, 13, 8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = p.big ? '#fff3c9' : '#fdfaff'; ctx.fillRect(-8, -5, 16, 10);
      ctx.strokeStyle = p.big ? '#e8b93c' : '#8a5cff'; ctx.lineWidth = 1.2; ctx.strokeRect(-8, -5, 16, 10);
      ctx.fillStyle = '#e03a3a'; ctx.beginPath(); ctx.arc(3, 0, 2.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fdfaff'; ctx.beginPath(); ctx.arc(3, 0, 1.1, 0, TAU); ctx.fill();
      ctx.restore();
    }
    else if (p.type === 'hellorb') { // 第16弾: 地獄の火球（紫の炎に包まれた黒いオーブ）
      ctx.save(); ctx.translate(p.x, p.y); if (p.big) ctx.scale(1.6, 1.6);
      const fl = 1 + Math.sin(now / 60 + (p.seed || 0)) * .12;
      ctx.fillStyle = 'rgba(138,92,246,.35)'; ctx.beginPath(); ctx.arc(0, 0, 13 * fl, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2a1440'; ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b06cff'; ctx.beginPath(); ctx.arc(-2, -2, 3.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff5c8a'; ctx.beginPath(); ctx.arc(2.5, 2.5, 2.2, 0, TAU); ctx.fill();
      ctx.restore();
    }
    else if (p.type === 'nova') {
      if (p.big) { // UR専用バラージ: 大きな金色の星弾
        ctx.save(); ctx.globalAlpha = .3; ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(p.x, p.y, 16, 0, TAU); ctx.fill(); ctx.restore();
        drawStar(p.x, p.y, 13, now / 80, '#ffd94d'); drawStar(p.x, p.y, 6, now / 80, '#fff7cc');
      } else { drawStar(p.x, p.y, 7, now / 110, '#d9b8ff'); drawStar(p.x, p.y, 3.2, now / 110, '#fff'); }
    }
    else if (p.type === 'ice') {
      const a = Math.atan2(p.vy || 0, p.vx || 1);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
      ctx.fillStyle = 'rgba(159,232,255,.35)'; ctx.beginPath(); ctx.ellipse(0, 0, 15, 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#c9f2ff'; ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-9, -4.6); ctx.lineTo(-5, 0); ctx.lineTo(-9, 4.6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(2, 0, 2.4, 0, TAU); ctx.fill();
      ctx.restore();
    }
    else if (p.type === 'leaf') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate((p.spin || 0) + now / 90);
      ctx.fillStyle = 'rgba(110,255,160,.3)'; ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4be07a'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 5.6, .7, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#1d7a44'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-8, 3); ctx.quadraticCurveTo(0, -2, 9, -4); ctx.stroke();
      ctx.restore();
    }
    else if (p.type === 'missile') {
      const a = Math.atan2(p.vy || 0, p.vx || 1);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
      ctx.fillStyle = 'rgba(127,212,255,.35)'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill();
      ctx.fillStyle = '#d9f4ff'; ctx.beginPath(); ctx.ellipse(0, 0, 9, 4.2, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#38b6ff'; ctx.beginPath(); ctx.moveTo(4, -4.2); ctx.lineTo(10, 0); ctx.lineTo(4, 4.2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff9d5c'; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(-13, -2.4); ctx.lineTo(-13, 2.4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    else if (p.type === 'mine') {
      ctx.save(); ctx.translate(p.x, p.y);
      if (p.big) ctx.scale(1.6, 1.6); // ギャラクシーマインは巨大
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(0, 6, 11, 4, 0, 0, TAU); ctx.fill();
      const armed = (p.armT === undefined || p.armT <= 0);
      const pulse = armed && Math.sin(now / 160 + (p.spin || 0)) > .2;
      ctx.fillStyle = p.big ? '#4a2e6e' : '#3a3f5c'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fill();
      ctx.fillStyle = p.big ? '#8a6cff' : '#565e80';
      for (let t = 0; t < 6; t++) { const ta = t / 6 * TAU + (p.spin || 0); ctx.beginPath(); ctx.arc(Math.cos(ta) * 10, Math.sin(ta) * 10, 2.6, 0, TAU); ctx.fill(); }
      ctx.fillStyle = pulse ? '#ff5d5d' : '#ffd94d'; ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, TAU); ctx.fill();
      ctx.restore();
    }
    else if (p.type === 'arrow') {
      const a = Math.atan2(p.vy || 0, p.vx || 1);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
      if (p.big) { ctx.scale(1.55, 1.55); ctx.fillStyle = 'rgba(180,160,255,.4)'; ctx.beginPath(); ctx.ellipse(0, 0, 17, 8, 0, 0, TAU); ctx.fill(); } // 月光の神弓: 大きな月光の矢
      ctx.fillStyle = 'rgba(255,233,168,.35)'; ctx.beginPath(); ctx.ellipse(0, 0, 14, 6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = p.big ? '#d9ccff' : '#ffe9a8'; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(2, -3.4); ctx.lineTo(2, 3.4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = p.big ? '#8a6cff' : '#c98a5a'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(3, 0); ctx.lineTo(-10, 0); ctx.stroke();
      ctx.fillStyle = p.big ? '#b7a6ff' : '#ff8ab0'; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-15, -4.4); ctx.lineTo(-13.4, 0); ctx.lineTo(-15, 4.4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    else if (p.type === 'fan') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(now / 60 + (p.pid || 0));
      if (p.big) ctx.scale(1.5, 1.5); // ゲイルファン: 大きな暴風弾
      ctx.fillStyle = p.big ? 'rgba(140,255,200,.32)' : 'rgba(160,240,255,.3)'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill();
      ctx.strokeStyle = p.big ? '#7dffce' : '#a8ecff'; ctx.lineWidth = 2.2;
      for (let t = 0; t < 3; t++) { const ta = t / 3 * TAU; ctx.beginPath(); ctx.arc(Math.cos(ta) * 5, Math.sin(ta) * 5, 3.6, ta, ta + 3.6); ctx.stroke(); }
      ctx.restore();
    }
    else if (p.type === 'tshot') { drawStar(p.x, p.y, 6.5, now / 80, '#ffd94d'); drawStar(p.x, p.y, 3, now / 80, '#fff7cc'); }
    else if (p.type === 'turret') {
      ctx.save(); ctx.translate(p.x, p.y);
      if (p.big) ctx.scale(1.45, 1.45); // スターキャッスル: 大きな城塞タレット
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(0, 8, 14, 5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = p.big ? '#6e5a9e' : '#565e80'; ctx.beginPath(); ctx.moveTo(-11, 9); ctx.lineTo(-7, -4); ctx.lineTo(7, -4); ctx.lineTo(11, 9); ctx.closePath(); ctx.fill();
      ctx.fillStyle = p.big ? '#4a2e6e' : '#3a3f5c'; ctx.fillRect(-12, 7, 24, 4);
      const ta = Math.sin(now / 300 + (p.spin || 0)) * .5;
      ctx.save(); ctx.rotate(ta);
      ctx.fillStyle = p.big ? '#ffd94d' : '#8a6cff'; ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(4.4, -4); ctx.lineTo(-4.4, -4); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = p.big ? '#ffe94d' : '#c9a6ff'; ctx.beginPath(); ctx.arc(0, -3, 3.2, 0, TAU); ctx.fill();
      ctx.restore();
    }
    else if (p.type === 'scythe') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate((p.spin || 0) + now / 45);
      if (p.big) ctx.scale(1.5, 1.5); // ムーンレイパー: 巨大な死神の鎌
      ctx.fillStyle = p.big ? 'rgba(255,120,160,.32)' : 'rgba(201,166,255,.3)'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fill();
      ctx.fillStyle = p.big ? '#ffd9e6' : '#e6d5ff';
      ctx.beginPath(); ctx.arc(0, 0, 19, -.4, 2.2); ctx.arc(7, 3, 13.5, 2.4, -.2, true); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4, -6, 3, 0, TAU); ctx.fill();
      ctx.restore();
    }
    else if (p.type === 'patch') {
      ctx.save(); ctx.translate(p.x, p.y);
      const fl = .75 + .25 * Math.sin(now / 90 + p.x);
      if (p.big) { ctx.globalAlpha = .3 * clamp(p.ttl, 0, 1); ctx.fillStyle = '#ff9d3d'; ctx.beginPath(); ctx.arc(0, 0, p.r * 1.18 * fl, 0, TAU); ctx.fill(); } // プロミネンス: 外周の太陽コロナ
      ctx.globalAlpha = .5 * clamp(p.ttl, 0, 1);
      ctx.fillStyle = p.big ? '#ff7a2e' : '#ff5d3d'; ctx.beginPath(); ctx.arc(0, 0, p.r * fl, 0, TAU); ctx.fill();
      ctx.globalAlpha = .65 * clamp(p.ttl, 0, 1);
      ctx.fillStyle = '#ff9d5c'; ctx.beginPath(); ctx.arc(0, 0, p.r * .62 * fl, 0, TAU); ctx.fill();
      ctx.fillStyle = p.big ? '#fff3c9' : '#ffd94d'; ctx.beginPath(); ctx.arc(0, 0, p.r * .3 * fl, 0, TAU); ctx.fill();
      ctx.restore();
    }
    else if (p.type === 'wave') {
      ctx.save();
      ctx.strokeStyle = 'rgba(127,212,255,.75)'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, p.r - 6), 0, TAU); ctx.stroke();
      ctx.restore();
    }
    else if (p.type === 'vortex') {
      ctx.save(); ctx.translate(p.x, p.y);
      const rr = p.r || 110, col = p.big ? '#ff9de2' : '#8a6cff';
      ctx.globalAlpha = .15; ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.fill();
      ctx.globalAlpha = .85; ctx.strokeStyle = p.big ? '#ffc4ec' : '#b7a6ff'; ctx.lineWidth = 3;
      for (let s = 0; s < 3; s++) {
        const a0 = now / (p.big ? 240 : 330) + (p.spin || 0) + s * (TAU / 3);
        ctx.beginPath(); ctx.arc(0, 0, Math.max(8, rr * (.85 - s * .22)), a0, a0 + 2.3); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0b0620'; ctx.beginPath(); ctx.arc(0, 0, Math.max(6, rr * .16), 0, TAU); ctx.fill();
      ctx.strokeStyle = '#e6d5ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, Math.max(6, rr * .16), 0, TAU); ctx.stroke();
      ctx.restore();
    }
    else if (p.type === 'thorn') {
      ctx.save(); ctx.translate(p.x, p.y);
      const rr = p.r || 150, fade = clamp(p.ttl, 0, 1);
      ctx.globalAlpha = .3 * fade; ctx.fillStyle = p.big ? '#1c1030' : '#241a33';
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.fill();
      ctx.globalAlpha = .85 * fade; ctx.strokeStyle = p.big ? '#ff7ad9' : '#e58bb1'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, rr * .97, 0, TAU); ctx.stroke();
      ctx.globalAlpha = .95 * fade; ctx.fillStyle = '#0d0a14';
      const spikes = p.big ? 18 : 12;
      for (let i = 0; i < spikes; i++) {
        const a = (i / spikes) * TAU + (p.spin || 0);
        ctx.save(); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(rr - 5, -5.5); ctx.lineTo(rr + 13, 0); ctx.lineTo(rr - 5, 5.5); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      const roses = p.big ? 5 : 3;
      for (let i = 0; i < roses; i++) {
        const a = (p.spin || 0) * 1.7 + i * 2.4, d = i === 0 ? 0 : rr * .45;
        const rx = Math.cos(a) * d, ry = Math.sin(a) * d, s = (p.big ? 13 : 10) * (i === 0 ? 1.3 : .9);
        ctx.fillStyle = '#17101f'; ctx.beginPath(); ctx.arc(rx, ry, s, 0, TAU); ctx.fill();
        ctx.fillStyle = '#3d2438'; ctx.beginPath(); ctx.arc(rx, ry, s * .62, 0, TAU); ctx.fill();
        ctx.fillStyle = '#e58bb1'; ctx.beginPath(); ctx.arc(rx, ry, s * .3, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    else if (p.type === 'fam') {
      ctx.save(); ctx.translate(p.x, p.y);
      const fl = Math.sin(now / 70 + (p.seed || 0) * 5) * .5;
      if (p.big) { // 使い魔ドラゴン: 大きな緑の子ドラゴン
        ctx.scale(1.65, 1.65);
        ctx.fillStyle = '#2e8a5a';
        for (const s of [-1, 1]) { ctx.save(); ctx.scale(s, 1); ctx.rotate(-fl * .45);
          ctx.beginPath(); ctx.ellipse(11, -2, 9, 4.6, .4, 0, TAU); ctx.fill(); ctx.restore(); }
        ctx.strokeStyle = '#2e8a5a'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-7, 4); ctx.quadraticCurveTo(-15, 7, -16, 0); ctx.stroke();
        ctx.fillStyle = '#4be07a'; ctx.beginPath(); ctx.ellipse(0, 1, 10.5, 9, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#b8f4cd'; ctx.beginPath(); ctx.ellipse(1.5, 3.5, 5.5, 5, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffe9a8';
        ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(-8.5, -13); ctx.lineTo(-2.5, -8.5); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(8.5, -13); ctx.lineTo(2.5, -8.5); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#7a1f1f'; ctx.beginPath(); ctx.arc(-3.4, -1.5, 1.9, 0, TAU); ctx.arc(3.4, -1.5, 1.9, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.moveTo(-3, 3.4); ctx.lineTo(-2, 6); ctx.lineTo(-.8, 3.4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(3, 3.4); ctx.lineTo(2, 6); ctx.lineTo(.8, 3.4); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = '#e8e2d2';
        for (const s of [-1, 1]) { ctx.save(); ctx.scale(s, 1); ctx.rotate(-fl * .35);
          ctx.beginPath(); ctx.ellipse(10, 0, 8, 4.4, .5, 0, TAU); ctx.fill(); ctx.restore(); }
        ctx.fillStyle = '#f7f2df'; ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#f7f2df';
        ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(-8, -12); ctx.lineTo(-2, -8); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(8, -12); ctx.lineTo(2, -8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(-3.2, -1, 1.6, 0, TAU); ctx.arc(3.2, -1, 1.6, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ff9d3c'; ctx.beginPath(); ctx.moveTo(-1.8, 1.6); ctx.lineTo(1.8, 1.6); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    else if (p.type === 'mfall') {
      /* 第10弾: 隕石の落下予告サークル＋上空から落ちてくる岩 */
      const k = clamp(p.fallT / (p.fallMax || .55), 0, 1);
      ctx.save();
      ctx.globalAlpha = .45 + .3 * Math.sin(now / 60);
      ctx.strokeStyle = '#ff9d5c'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.aoe * (1 - k * .25), 0, TAU); ctx.stroke();
      ctx.globalAlpha = .18; ctx.fillStyle = '#ff9d5c';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.aoe * (1 - k * .25), 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
      const rx = p.x + k * 110, ry = p.y - k * 175;
      ctx.fillStyle = 'rgba(255,157,92,.35)'; ctx.beginPath(); ctx.arc(rx, ry, p.big ? 19 : 13, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffb37c'; ctx.beginPath(); ctx.arc(rx, ry, p.big ? 13 : 9, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff3c9'; ctx.beginPath(); ctx.arc(rx - 2, ry - 2, 3.5, 0, TAU); ctx.fill();
      ctx.restore();
    }
    else if (p.type === 'bfly') {
      /* 第10弾: 魔法の蝶（羽ばたき） */
      ctx.save(); ctx.translate(p.x, p.y);
      const fl = Math.sin(now / 60 + (p.seed || 0) * 7) * .6;
      if (p.big) ctx.scale(1.5, 1.5);
      for (const s of [-1, 1]) {
        ctx.save(); ctx.scale(s, 1); ctx.rotate(fl * .5);
        ctx.fillStyle = p.big ? 'rgba(255,157,226,.8)' : 'rgba(201,166,255,.8)';
        ctx.beginPath(); ctx.ellipse(7, -2, 7.5, 4.6, -.5, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(6, 3.4, 5.5, 3.4, .5, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#2c1e4f'; ctx.beginPath(); ctx.ellipse(0, 0, 2.2, 5, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    else { ctx.fillStyle = 'rgba(255,160,90,.35)'; ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffd9a0'; ctx.beginPath(); ctx.arc(p.x, p.y, 6.5, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, TAU); ctx.fill(); }
  }
  for (const pl of activePlayers()) {
    if (pl.alive) drawPlayer(pl, now);
    else { // ダウン中マーカー
      ctx.save(); ctx.translate(pl.x, pl.y);
      ctx.globalAlpha = .55 + .3 * Math.sin(now / 200);
      ctx.font = '900 20px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('💫', 0, 4);
      ctx.restore();
    }
    if (coopMode) { // 協力時は名前ラベル
      ctx.save();
      ctx.font = '900 11px sans-serif'; ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3;
      const label = (pl === localPlayer() ? '▼ ' : '') + CHARS[pl.char].name;
      ctx.strokeText(label, pl.x, pl.y - 44);
      ctx.fillStyle = pl === localPlayer() ? '#ffe9a8' : '#bfe9ff';
      ctx.fillText(label, pl.x, pl.y - 44);
      ctx.restore();
    }
  }
  for (const f of fx) {
    /* 第17弾: エフェクトも画面外は描かない（bolt は x/y を持たず pts の終端で判定する） */
    const fxp = f.x !== undefined ? f : (f.pts && f.pts.length ? f.pts[f.pts.length - 1] : null);
    if (fxp && !inView(fxp.x, fxp.y, (f.type === 'pillar' || f.type === 'bolt') ? 380 : (f.range || f.r || 120) + 60)) continue;
    const al = clamp(f.ttl / f.max, 0, 1);
    if (f.type === 'bolt') {
      ctx.save(); ctx.globalAlpha = al;
      ctx.strokeStyle = '#ffe94d'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
      for (const pass of [7, 3]) {
        if (pass === 3) { ctx.strokeStyle = '#fffbe8'; ctx.lineWidth = 1.6; }
        ctx.beginPath();
        for (let i = 0; i < f.pts.length; i++) {
          const pt = f.pts[i];
          if (i === 0) { ctx.moveTo(pt.x, pt.y); continue; }
          const pv = f.pts[i - 1], mxp = (pv.x + pt.x) / 2 + rand(-9, 9), myp = (pv.y + pt.y) / 2 + rand(-9, 9);
          ctx.lineTo(mxp, myp); ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    } else if (f.type === 'cone') {
      ctx.save(); ctx.globalAlpha = al * .34; ctx.fillStyle = '#ff8a3d';
      ctx.beginPath(); ctx.moveTo(f.x, f.y);
      ctx.arc(f.x, f.y, f.range, f.ang - .62, f.ang + .62); ctx.closePath(); ctx.fill(); ctx.restore();
    } else if (f.type === 'slash') {
      /* 第7弾: 黒雷の斬撃（基礎形は前方の扇、進化形は全方位の輪） */
      ctx.save(); ctx.translate(f.x, f.y);
      if (f.full) {
        const rr = f.range * (1.12 - al * .22);
        ctx.globalAlpha = al * .4; ctx.strokeStyle = '#8a7dff'; ctx.lineWidth = 13;
        ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
        ctx.globalAlpha = al; ctx.strokeStyle = '#0d0a18'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
        ctx.strokeStyle = '#e6e8ff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, rr * .93, 0, TAU); ctx.stroke();
      } else {
        ctx.rotate(f.ang);
        const rr = f.range * (1.06 - al * .14);
        ctx.globalAlpha = al * .5; ctx.fillStyle = '#241a3d';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, rr, -.85, .85); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = al; ctx.strokeStyle = '#c9ccff'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, rr * .94, -.85, .85); ctx.stroke();
        ctx.strokeStyle = '#0d0a18'; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(0, 0, rr * .8, -.8, .8); ctx.stroke();
      }
      ctx.restore();
    } else if (f.type === 'stamp') {
      /* 第7弾: 巨大な肉球スタンプの落下 */
      ctx.save(); ctx.translate(f.x, f.y);
      const k = 1 - al, sc = 1.35 - .35 * k, rr = f.r || 100;
      ctx.scale(sc, sc); ctx.globalAlpha = Math.min(1, al * 1.9) * .95;
      ctx.fillStyle = 'rgba(255,157,184,.25)';
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff8fab';
      ctx.beginPath(); ctx.ellipse(0, rr * .24, rr * .5, rr * .38, 0, 0, TAU); ctx.fill();
      for (let i = 0; i < 4; i++) {
        const ta = -.95 + i * .63;
        const tx = Math.sin(ta) * rr * .64, ty = -Math.cos(ta) * rr * .5 + rr * .02;
        ctx.save(); ctx.translate(tx, ty); ctx.rotate(ta);
        ctx.beginPath(); ctx.ellipse(0, 0, rr * .16, rr * .23, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.beginPath(); ctx.ellipse(-rr * .16, rr * .12, rr * .14, rr * .09, -.5, 0, TAU); ctx.fill();
      ctx.restore();
    } else if (f.type === 'ring') {
      /* FX再構築: 二重衝撃波＋放射スポーク＋白芯。拡大しながら細く消える */
      const rr = f.r * (1.28 - al * .34), prog = 1 - al;
      ctx.save();
      ctx.globalAlpha = al * .28; ctx.fillStyle = f.color;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr * .92, 0, TAU); ctx.fill();
      ctx.globalAlpha = al * .95; ctx.strokeStyle = f.color; ctx.lineWidth = 2 + 7 * al;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, TAU); ctx.stroke();
      ctx.globalAlpha = al * .8; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6 + 2.4 * al;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr * .82, 0, TAU); ctx.stroke();
      ctx.globalAlpha = al * .55; ctx.strokeStyle = f.color; ctx.lineWidth = 2.4;
      for (let si = 0; si < 10; si++) { const sa = si / 10 * TAU + prog * .7;
        ctx.beginPath(); ctx.moveTo(f.x + Math.cos(sa) * rr * .72, f.y + Math.sin(sa) * rr * .72);
        ctx.lineTo(f.x + Math.cos(sa) * rr * 1.08, f.y + Math.sin(sa) * rr * 1.08); ctx.stroke(); }
      ctx.restore();
    } else if (f.type === 'beam') {
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.ang);
      const wdt = f.big ? 34 : 20;
      ctx.globalAlpha = al * .4; ctx.fillStyle = f.big ? '#ff9de2' : '#b7a6ff';
      ctx.fillRect(0, -wdt, f.range, wdt * 2);
      ctx.globalAlpha = al;
      const grd = ctx.createLinearGradient(0, 0, f.range, 0);
      grd.addColorStop(0, 'rgba(255,255,255,.95)'); grd.addColorStop(.45, 'rgba(160,220,255,.8)'); grd.addColorStop(.75, 'rgba(255,160,230,.55)'); grd.addColorStop(1, 'rgba(255,217,77,.12)');
      ctx.fillStyle = grd; ctx.fillRect(0, -wdt * .34, f.range, wdt * .68);
      ctx.restore();
    } else if (f.type === 'pillar') {
      ctx.save(); ctx.globalAlpha = al * .5;
      const grd = ctx.createLinearGradient(0, f.y - 320, 0, f.y + 10);
      grd.addColorStop(0, 'rgba(160,220,255,0)'); grd.addColorStop(1, 'rgba(190,230,255,.9)');
      ctx.fillStyle = grd; ctx.fillRect(f.x - 17, f.y - 320, 34, 330);
      ctx.globalAlpha = al; ctx.strokeStyle = '#bde6ff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(f.x, f.y + 12, 44 * (1.2 - al * .2), 13, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }
  for (const p of parts) {
    if (!inView(p.x, p.y, 24)) continue;
    const pa = clamp(p.ttl / p.max, 0, 1), ps = p.size * (.45 + .75 * pa);
    ctx.globalAlpha = pa; ctx.fillStyle = p.color; ctx.strokeStyle = p.color;
    if (p.shape === 'spark') { /* 速度方向へ伸びる火花トレイル */
      ctx.lineWidth = Math.max(1.2, ps * .55); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x - p.vx * .045, p.y - p.vy * .045); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, ps * .42, 0, TAU); ctx.fill();
    } else if (p.shape === 'star') { drawStar(p.x, p.y, ps * 1.7, p.rot || 0, p.color); }
    else if (p.shape === 'shard') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
      ctx.fillRect(-ps, -ps * .45, ps * 2, ps * .9); ctx.restore();
    } else { /* グロー芯＋外周の二層ドット */
      ctx.globalAlpha = pa * .3; ctx.beginPath(); ctx.arc(p.x, p.y, ps * 2.1, 0, TAU); ctx.fill();
      ctx.globalAlpha = pa; ctx.beginPath(); ctx.arc(p.x, p.y, ps, 0, TAU); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.font = '900 13.5px sans-serif';
  for (const t of texts) {
    if (!inView(t.x, t.y, 70)) continue;
    ctx.globalAlpha = clamp(t.ttl / t.max, 0, 1);
    ctx.font = `900 ${Math.round(t.size * (1 + .55 * (t.pop || 0)))}px sans-serif`; /* 05: 出現直後に膨らんで収まるポップ */
    ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.lineWidth = 3.4; ctx.strokeText(t.txt, t.x, t.y);
    ctx.fillStyle = t.color; ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  ctx.fillStyle = vigGrad; ctx.fillRect(0, 0, viewW, viewH);
  if (S.hurtFlash > 0) { ctx.fillStyle = `rgba(255,45,70,${S.hurtFlash * .3})`; ctx.fillRect(0, 0, viewW, viewH); }
  const meDraw = localPlayer();
  if (meDraw.hp > 0 && meDraw.hp < maxHp(meDraw) * .25 && S.state === 'play') {
    ctx.fillStyle = `rgba(255,30,50,${.07 + .05 * Math.sin(now / 200)})`; ctx.fillRect(0, 0, viewW, viewH);
  }
  drawChestGuides(now);
  drawPartnerGuide(now);
  drawRadar(now);
}
/* 宝箱ガイド：画面外の宝箱へ画面端の矢印（方向＋距離）を表示する */
function computeChestGuides(){
  const M = 46, cx = viewW / 2, cy = viewH / 2;
  return pickups.map(pk => {
    const sx = pk.x - cam.x, sy = pk.y - cam.y;
    const offscreen = !(sx >= -20 && sx <= viewW + 20 && sy >= -20 && sy <= viewH + 20);
    return {
      x: pk.x, y: pk.y, sx, sy, offscreen,
      ang: Math.atan2(sy - cy, sx - cx),
      gx: clamp(sx, M, viewW - M), gy: clamp(sy, M, viewH - M),
      dist: Math.max(1, Math.round(Math.hypot(pk.x - (cam.x + cx), pk.y - (cam.y + cy)) / 50))
    };
  });
}
function drawChestGuides(now){
  if (!pickups.length || S.state === 'title') return;
  for (const g of computeChestGuides()) {
    if (!g.offscreen) continue; // 画面内はビーコンで案内
    const { ang, gx, gy, dist } = g;
    const bob = Math.sin(now / 220) * 4;
    ctx.save(); ctx.translate(gx + Math.cos(ang) * bob, gy + Math.sin(ang) * bob);
    ctx.fillStyle = 'rgba(255,253,248,.93)'; // 第13弾: クリーム色チップ
    ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#F5A623'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.stroke();
    ctx.font = '17px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🎁', 0, -5);
    // 矢印（宝箱の方向）
    ctx.save(); ctx.rotate(ang);
    ctx.fillStyle = '#F5A623';
    ctx.beginPath(); ctx.moveTo(19, 0); ctx.lineTo(9, -6); ctx.lineTo(9, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#8A5A00'; ctx.font = '900 11px sans-serif';
    ctx.fillText(dist + 'm', 0, 14);
    ctx.restore();
  }
}

/* ── 第12弾: 相方のオフスクリーンマーカー（宝箱ガイドと同じ流儀。協力時のみ） ── */
const PARTNER_COLOR = '#2FA8E0'; // 第13弾: クリーム色レーダー上でも見える濃いスカイ
function computePartnerGuideRaw(){
  if (!coopMode) return null;
  const pt = partnerPlayer(); if (!pt) return null;
  const M = 56, cx = viewW / 2, cy = viewH / 2;
  const sx = pt.x - cam.x, sy = pt.y - cam.y;
  const offscreen = !(sx >= -20 && sx <= viewW + 20 && sy >= -20 && sy <= viewH + 20);
  if (!offscreen) return null; // 画面内は名前ラベルで分かるので出さない
  return {
    x: pt.x, y: pt.y, sx, sy, offscreen: true,
    ang: Math.atan2(sy - cy, sx - cx),
    gx: clamp(sx, M, viewW - M), gy: clamp(sy, M, viewH - M),
    dist: Math.max(1, Math.round(Math.hypot(pt.x - (cam.x + cx), pt.y - (cam.y + cy)) / 50)),
    downed: !pt.alive, reviveT: Math.max(0, Math.ceil(pt.reviveT)), char: pt.char
  };
}
function computePartnerGuide(){ return radarOn() ? computePartnerGuideRaw() : null; }
const _pIconCache = {};
function partnerIconCanvas(charId){
  if (!_pIconCache[charId]) {
    const c = document.createElement('canvas'); c.width = c.height = 104;
    try { drawCharIcon(c, charId); } catch (e) { /* アイコンが描けなくてもマーカー自体は出す */ }
    _pIconCache[charId] = c;
  }
  return _pIconCache[charId];
}
function drawPartnerGuide(now){
  if (S.state === 'title') return;
  const g = computePartnerGuide();
  if (!g) return;
  const { ang, gx, gy, dist } = g;
  const bob = Math.sin(now / 220) * 4;
  ctx.save(); ctx.translate(gx + Math.cos(ang) * bob, gy + Math.sin(ang) * bob);
  ctx.fillStyle = 'rgba(255,253,248,.93)'; // 第13弾: クリーム色チップ
  ctx.beginPath(); ctx.arc(0, 0, 25, 0, TAU); ctx.fill();
  if (g.downed) ctx.globalAlpha = .6 + .4 * Math.sin(now / 160); // ダウン中は点滅で目立たせる
  ctx.strokeStyle = g.downed ? '#FF5C8A' : PARTNER_COLOR; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(0, 0, 25, 0, TAU); ctx.stroke();
  ctx.globalAlpha = 1;
  // 相方キャラのアイコン（円形クリップ）
  ctx.save(); ctx.beginPath(); ctx.arc(0, -3, 16.5, 0, TAU); ctx.clip();
  ctx.drawImage(partnerIconCanvas(g.char), 24, 24, 56, 56, -16.5, -19.5, 33, 33);
  ctx.restore();
  if (g.downed) { ctx.font = '13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('💫', 14, 11); }
  // 矢印（相方の方向）
  ctx.save(); ctx.rotate(ang);
  ctx.fillStyle = g.downed ? '#FF5C8A' : PARTNER_COLOR;
  ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(10, -6); ctx.lineTo(10, 6); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = '900 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3;
  const label = g.downed ? `ダウン中 ${g.reviveT}秒` : dist + 'm';
  ctx.strokeText(label, 0, 15);
  ctx.fillStyle = g.downed ? '#E14E6E' : '#3D3355';
  ctx.fillText(label, 0, 15);
  ctx.restore();
}

/* ── 第12弾: レーダー型ミニマップ（中心＝自分、半径1200の固定レンジ） ── */
const RADAR_RANGE = 1200, RADAR_R = 46;
function computeRadarDotsRaw(){
  const me = localPlayer(); if (!me) return [];
  const dots = [], maxPx = RADAR_R - 7, k = maxPx / RADAR_RANGE;
  const push = (kind, wx, wy, color, r) => {
    const dx = wx - me.x, dy = wy - me.y, d = Math.hypot(dx, dy);
    let px = dx * k, py = dy * k; const pd = Math.hypot(px, py);
    if (pd > maxPx) { px = px / pd * maxPx; py = py / pd * maxPx; }
    dots.push({ kind, rx: Math.round(px * 10) / 10, ry: Math.round(py * 10) / 10, dist: Math.round(d), color, r, clamped: d > RADAR_RANGE });
  };
  if (coopMode) { const pt = partnerPlayer(); if (pt) push('partner', pt.x, pt.y, pt.alive ? PARTNER_COLOR : '#FF5C8A', 5); }
  for (const pk of pickups) if (pk.kind === 'chest') push('chest', pk.x, pk.y, '#F5A623', 3.6);
  for (const f of S.fountains) push('fountain', f.x, f.y, '#29B7E8', 3.6);
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.type === 'boss') push('boss', e.x, e.y, '#ff5252', 5);
    else if (e.gold) push('gold', e.x, e.y, '#F5A623', 4.2);
    else if (e.type === 'miniboss') push('miniboss', e.x, e.y, '#ff7a5c', 4);
    else if (e.elite) push('elite', e.x, e.y, '#FF9230', 3.4);
  }
  return dots;
}
function computeRadarDots(){ return radarOn() ? computeRadarDotsRaw() : []; }
function drawRadar(now){
  if (!radarOn() || S.state !== 'play') return;
  const cxp = viewW - 60, cyp = viewH - 128, R = RADAR_R; // 右下・フレンド👥ボタンの上
  ctx.save();
  ctx.beginPath(); ctx.arc(cxp, cyp, R, 0, TAU);
  ctx.fillStyle = 'rgba(255,253,248,.88)'; ctx.fill(); // 第13弾: クリーム色のレーダー面
  ctx.save(); ctx.clip();
  ctx.strokeStyle = 'rgba(238,90,150,.16)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cxp, cyp, R / 2, 0, TAU); ctx.stroke();
  for (const d of computeRadarDotsRaw()) {
    const x = cxp + d.rx, y = cyp + d.ry;
    if (d.kind === 'chest') { // 宝箱は金の◆
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = d.color; ctx.fillRect(-d.r * .78, -d.r * .78, d.r * 1.56, d.r * 1.56);
      ctx.restore();
    } else {
      if (d.kind === 'boss' || d.kind === 'gold') { // 大物は淡いグローで目立たせる
        ctx.save(); ctx.globalAlpha = .32 + .18 * Math.sin(now / 240);
        ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(x, y, d.r + 3.4, 0, TAU); ctx.fill(); ctx.restore();
      }
      if (d.kind === 'partner' && d.color === '#FF5C8A') ctx.globalAlpha = .6 + .4 * Math.sin(now / 160); // ダウン中の相方は点滅
      ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(x, y, d.r, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(61,51,85,.35)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  ctx.restore();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; // 第13弾: 白フチ＋ピンクのステッカー風リング
  ctx.beginPath(); ctx.arc(cxp, cyp, R, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#FF7BAC'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cxp, cyp, R, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#F2508B'; ctx.beginPath(); ctx.arc(cxp, cyp, 3.2, 0, TAU); ctx.fill(); // 中心＝自分
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(cxp, cyp, 3.2, 0, TAU); ctx.stroke();
  ctx.restore();
}

/* ══════════════ PixiJS 描画層（フェーズ3移行: メインステージのみ） ══════════════
   状態・ルール・セーブ・協力通信は従来どおりで、draw() の中身だけを PixiJS (WebGL) で描く。
   肖像・カード等の小 Canvas（heroCanvas / urFxCanvas / 104×104 群）は静的描画のため対象外（2D のまま）。
   敵・プレイヤーは既存の 2D 描画関数（drawEnemy / drawPlayer / drawGem）をオフスクリーンへ
   焼いてテクスチャ化し、スプライトプールで再利用する（mofusen 方式）。アニメは位相を
   量子化して複数フレームを焼き、進行に合わせて切り替える。弾は種類別の焼きテクスチャ＋
   回転・拡縮をスプライトで再現。範囲系（wave/vortex/thorn 等）と fx は Graphics で描く。
   lib/pixi_loader.js の読込に失敗した環境／ソフトウェア GL では svPixi が null のままとなり、
   従来の Canvas2D 描画にフォールバックする。 */
var svPixi = null; window.svPixi = null;
function SvPixi(stage, view){
  var P = window.PIXI, PW = window.PWPixi;
  this.stage = stage; this.view = view;
  this._texCache = {};
  var root = stage.root;
  function layer(parent){ var c = new P.Container(); (parent || root).addChild(c); return c; }
  function gfx(parent){ var g = new P.Graphics(); (parent || root).addChild(g); return g; }
  this.bgSprite = new P.Sprite(); root.addChild(this.bgSprite);
  this.skyGlow = new P.Sprite(PW.radialTexture(256, [[0, 'rgba(255,246,200,.8)'], [.27, 'rgba(255,240,180,.25)'], [.78, 'rgba(255,240,180,0)'], [1, 'rgba(255,240,180,0)']]));
  root.addChild(this.skyGlow);
  this.bgG = gfx(root);
  this.patchPool = this._mkPool(layer());
  this.world = layer();
  this.gCloud = gfx(this.world);
  this.gemPool = this._mkPool(layer(this.world));
  this.beaconPool = this._mkPool(layer(this.world));
  this.chestPool = this._mkPool(layer(this.world));
  this.gMid = gfx(this.world);
  this.enemyPool = this._mkPool(layer(this.world));
  this.gEnemyFx = gfx(this.world);
  this.projPool = this._mkPool(layer(this.world));
  this.projLightPool = this._mkPool(layer(this.world));
  this.projG = gfx(this.world);
  this.playerPool = this._mkPool(layer(this.world));
  this.gPlayerFx = gfx(this.world);
  this.weaponPool = this._mkPool(layer(this.world));
  this.gFx = gfx(this.world);
  this.beamPool = this._mkPool(layer(this.world));
  this.partPool = this._mkPool(layer(this.world));
  this.textPoolW = this._mkTextPool(layer(this.world), false);
  this.emojiPoolW = this._mkTextPool(layer(this.world), true);
  this.vigSprite = new P.Sprite(); root.addChild(this.vigSprite);
  this.gFlash = gfx(root);
  this.guideLayer = layer();
  this.gGuide = gfx(this.guideLayer);
  this.guideTextPool = this._mkTextPool(this.guideLayer, false);
  this.guideEmojiPool = this._mkTextPool(this.guideLayer, true);
  this.pIconBox = new P.Container(); this.guideLayer.addChild(this.pIconBox);
  this.pIconSprite = new P.Sprite(); this.pIconSprite.anchor.set(.5, .5); this.pIconBox.addChild(this.pIconSprite);
  this.pIconMask = new P.Graphics(); this.pIconBox.addChild(this.pIconMask);
  this.pIconSprite.mask = this.pIconMask;
  this.pIconTexKey = '';
  this.gRadar = gfx(root);
  this._bgStageKey = ''; this._vigKey = '';
}
SvPixi.prototype._mkPool = function(layer){
  return { arr: [], i: 0, layer: layer };
};
SvPixi.prototype._next = function(pool){
  var P = window.PIXI;
  var sp = pool.arr[pool.i];
  if (!sp) { sp = new P.Sprite(); sp.anchor.set(.5, .5); pool.layer.addChild(sp); pool.arr[pool.i] = sp; }
  pool.i++; sp.visible = true; sp.alpha = 1; sp.rotation = 0; sp.scale.set(1, 1); sp.tint = 0xffffff;
  return sp;
};
SvPixi.prototype._flush = function(pool){
  for (var j = pool.i; j < pool.arr.length; j++) pool.arr[j].visible = false;
  pool.i = 0;
};
SvPixi.prototype._mkTextPool = function(layer, emoji){
  return { arr: [], i: 0, layer: layer, emoji: emoji };
};
SvPixi.prototype._nextText = function(pool, str, x, y, size, fillCss, alpha, strokeCss){
  var PW = window.PWPixi;
  var tx = pool.arr[pool.i];
  if (!tx) {
    tx = PW.text('', pool.emoji ? { stroke: null, strokeThickness: 0 } : {});
    pool.layer.addChild(tx); pool.arr[pool.i] = tx;
  }
  pool.i++;
  tx.text = String(str);
  tx.style.fontSize = size;
  tx.style.fill = fillCss != null ? PW.int(fillCss) : 0xffffff;
  if (!pool.emoji) { tx.style.stroke = strokeCss || 'rgba(0,0,0,0.65)'; tx.style.strokeThickness = Math.max(2, size * .25); }
  tx.position.set(x, y);
  tx.alpha = Math.max(0, Math.min(1, alpha == null ? 1 : alpha));
  tx.scale.set(1, 1); tx.visible = true;
  return tx;
};
SvPixi.prototype._flushText = function(pool){
  for (var j = pool.i; j < pool.arr.length; j++) pool.arr[j].visible = false;
  pool.i = 0;
};
/* 既存 2D 描画関数をオフスクリーン ctx へ差し替えてテクスチャに焼く（2倍解像度・原点中心） */
SvPixi.prototype._bake = function(key, half, painter){
  if (this._texCache[key]) return this._texCache[key];
  var P = window.PIXI, SS = 2;
  var cv2 = document.createElement('canvas');
  cv2.width = cv2.height = Math.ceil(half * 2 * SS);
  var g2 = cv2.getContext('2d');
  g2.setTransform(SS, 0, 0, SS, half * SS, half * SS);
  var old = ctx; ctx = g2;
  try { painter(); } catch (e) {}
  ctx = old;
  var t = P.Texture.from(cv2);
  this._texCache[key] = t;
  return t;
};
SvPixi.prototype._starTex = function(colIn, colOut){
  var PW = window.PWPixi;
  return PW.canvasTex('svstar|' + colIn + '|' + colOut, 48, 48, function(g){
    function star(r, col){
      g.beginPath();
      for (var i = 0; i < 10; i++) {
        var rr = i % 2 === 0 ? r : r * .48, a = i * Math.PI / 5 - Math.PI / 2;
        var px = 24 + Math.cos(a) * rr, py = 24 + Math.sin(a) * rr;
        i === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
      }
      g.closePath(); g.fillStyle = col; g.fill();
    }
    star(20, colOut); star(9.5, colIn);
  });
};
SvPixi.prototype.onResize = function(){
  if (!viewW || !viewH) return;
  this.stage.resize(viewW, viewH);
  this.view.style.width = viewW + 'px'; this.view.style.height = viewH + 'px';
  this._vigKey = '';
};
/* ── 敵テクスチャ: drawEnemy を位相量子化して焼く（エリート装飾・HPバー等は別レイヤーで描く） ── */
SvPixi.prototype._enemyTex = function(e, tb){
  var isBoss = e.type === 'boss' || e.type === 'miniboss';
  var key = 'e|' + e.type + '|' + Math.round(e.r * 2) + '|' + (isBoss ? S.stage : '') + '|' + tb;
  var half = Math.max(72, Math.ceil(e.r * 2 + 30));
  var bakeNow = tb * 110 + 55, type = e.type, r = e.r;
  return this._bake(key, half, function(){
    drawEnemy({ type: type, x: 0, y: 0, r: r, wob: tb * 1.13, fuse: -1, flash: 0, slowT: 0, slow: false, freezeT: 0, elite: false, gold: false, hp: 1, maxHp: 1 }, bakeNow);
  });
};
/* ── プレイヤーテクスチャ: drawPlayer 本体（武器は別レイヤー）を位相量子化して焼く ── */
SvPixi.prototype._playerTex = function(p, now){
  var ch = CHARS[p.char] || CHARS.nowa;
  var awaken = isAwakened(p.char) ? 1 : 0;
  var blink = p.blink > 0 ? 1 : 0;
  var tb = Math.floor(now / 140) % 8;
  var bb = p.moving ? Math.floor(((p.bob % Math.PI) + Math.PI) % Math.PI / (Math.PI / 8)) % 8 : tb;
  var key = 'p|' + p.char + '|' + p.face + '|' + blink + '|' + (p.moving ? 'm' + bb : 'i' + tb) + '|' + awaken;
  var charId = p.char, face = p.face, moving = !!p.moving;
  var bobV = moving ? bb * (Math.PI / 8) + Math.PI / 16 : p.bob;
  var bakeNow = tb * 140 + 70;
  return this._bake(key, 68, function(){
    var fake = { x: 0, y: 0, char: charId, face: face, bob: bobV, moving: moving, blink: blink, hurtT: 0, weapons: [], orbitAng: 0, sawAng: 0, morbAng: 0 };
    var oldState = S.state;
    if (awaken) S.state = 'play'; /* 覚醒装飾は title では描かれないため、焼き時だけ play 相当にして取り込む（同期・保存には無関係な表示専用の一時切替） */
    try { drawPlayer(fake, bakeNow); } catch (err) {}
    S.state = oldState;
  });
};
/* ── 弾テクスチャ: 種類別に原画（回転0・等倍）を焼き、回転/拡縮/点滅はスプライトで再現 ── */
SvPixi.prototype._projTex = function(type, big){
  var key = 'pr|' + type + '|' + (big ? 1 : 0);
  var half = (type === 'scythe') ? 42 : (type === 'patch') ? 42 : (type === 'vortex') ? 106 : (type === 'thorn') ? 120 : (type === 'mfall') ? 46 : 32;
  return this._bake(key, half, function(){
    var p = { type: type, big: big, seed: 0, spin: 0, pid: 0, r: type === 'patch' ? 30 : type === 'vortex' ? 100 : type === 'thorn' ? 100 : 0, ttl: 1, aoe: 40, fallT: 0, fallMax: .55, x: 0, y: 0 };
    var now = 0;
    if (type === 'star') {
      if (big) { ctx.save(); ctx.globalAlpha = .3; ctx.fillStyle = '#c9a6ff'; ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU); ctx.fill(); ctx.restore(); drawStar(0, 0, 15, 0, '#b18cff'); drawStar(0, 0, 8, 0, '#efe6ff'); }
      else { drawStar(0, 0, 8.5, 0, '#ffe94d'); drawStar(0, 0, 4, 0, '#fff7cc'); }
    } else if (type === 'feather') {
      ctx.save(); if (big) ctx.scale(1.5, 1.5);
      ctx.fillStyle = 'rgba(255,233,168,.4)'; ctx.beginPath(); ctx.ellipse(0, 0, 14, 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fffbe9'; ctx.beginPath(); ctx.ellipse(1, 0, 11, 4.6, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#e8b93c'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(11, 0); ctx.stroke();
      ctx.restore();
    } else if (type === 'ofuda') {
      ctx.save(); if (big) ctx.scale(1.5, 1.5);
      ctx.fillStyle = big ? 'rgba(255,217,77,.45)' : 'rgba(201,166,255,.4)'; ctx.beginPath(); ctx.ellipse(0, 0, 13, 8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = big ? '#fff3c9' : '#fdfaff'; ctx.fillRect(-8, -5, 16, 10);
      ctx.strokeStyle = big ? '#e8b93c' : '#8a5cff'; ctx.lineWidth = 1.2; ctx.strokeRect(-8, -5, 16, 10);
      ctx.fillStyle = '#e03a3a'; ctx.beginPath(); ctx.arc(3, 0, 2.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fdfaff'; ctx.beginPath(); ctx.arc(3, 0, 1.1, 0, TAU); ctx.fill();
      ctx.restore();
    } else if (type === 'hellorb') {
      ctx.fillStyle = 'rgba(138,92,246,.35)'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2a1440'; ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b06cff'; ctx.beginPath(); ctx.arc(-2, -2, 3.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff5c8a'; ctx.beginPath(); ctx.arc(2.5, 2.5, 2.2, 0, TAU); ctx.fill();
    } else if (type === 'nova') {
      if (big) { ctx.save(); ctx.globalAlpha = .3; ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(0, 0, 16, 0, TAU); ctx.fill(); ctx.restore(); drawStar(0, 0, 13, 0, '#ffd94d'); drawStar(0, 0, 6, 0, '#fff7cc'); }
      else { drawStar(0, 0, 7, 0, '#d9b8ff'); drawStar(0, 0, 3.2, 0, '#fff'); }
    } else if (type === 'ice') {
      ctx.fillStyle = 'rgba(159,232,255,.35)'; ctx.beginPath(); ctx.ellipse(0, 0, 15, 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#c9f2ff'; ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-9, -4.6); ctx.lineTo(-5, 0); ctx.lineTo(-9, 4.6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(2, 0, 2.4, 0, TAU); ctx.fill();
    } else if (type === 'leaf') {
      ctx.fillStyle = 'rgba(110,255,160,.3)'; ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4be07a'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 5.6, .7, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#1d7a44'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-8, 3); ctx.quadraticCurveTo(0, -2, 9, -4); ctx.stroke();
    } else if (type === 'missile') {
      ctx.fillStyle = 'rgba(127,212,255,.35)'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill();
      ctx.fillStyle = '#d9f4ff'; ctx.beginPath(); ctx.ellipse(0, 0, 9, 4.2, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#38b6ff'; ctx.beginPath(); ctx.moveTo(4, -4.2); ctx.lineTo(10, 0); ctx.lineTo(4, 4.2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff9d5c'; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(-13, -2.4); ctx.lineTo(-13, 2.4); ctx.closePath(); ctx.fill();
    } else if (type === 'mine') {
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(0, 6, 11, 4, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = big ? '#4a2e6e' : '#3a3f5c'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fill();
      ctx.fillStyle = big ? '#8a6cff' : '#565e80';
      for (var t = 0; t < 6; t++) { var ta = t / 6 * TAU; ctx.beginPath(); ctx.arc(Math.cos(ta) * 10, Math.sin(ta) * 10, 2.6, 0, TAU); ctx.fill(); }
    } else if (type === 'arrow') {
      if (big) { ctx.fillStyle = 'rgba(180,160,255,.4)'; ctx.beginPath(); ctx.ellipse(0, 0, 17, 8, 0, 0, TAU); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,233,168,.35)'; ctx.beginPath(); ctx.ellipse(0, 0, 14, 6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = big ? '#d9ccff' : '#ffe9a8'; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(2, -3.4); ctx.lineTo(2, 3.4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = big ? '#8a6cff' : '#c98a5a'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(3, 0); ctx.lineTo(-10, 0); ctx.stroke();
      ctx.fillStyle = big ? '#b7a6ff' : '#ff8ab0'; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-15, -4.4); ctx.lineTo(-13.4, 0); ctx.lineTo(-15, 4.4); ctx.closePath(); ctx.fill();
    } else if (type === 'fan') {
      ctx.fillStyle = big ? 'rgba(140,255,200,.32)' : 'rgba(160,240,255,.3)'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill();
      ctx.strokeStyle = big ? '#7dffce' : '#a8ecff'; ctx.lineWidth = 2.2;
      for (var t2 = 0; t2 < 3; t2++) { var ta2 = t2 / 3 * TAU; ctx.beginPath(); ctx.arc(Math.cos(ta2) * 5, Math.sin(ta2) * 5, 3.6, ta2, ta2 + 3.6); ctx.stroke(); }
    } else if (type === 'tshot') {
      drawStar(0, 0, 6.5, 0, '#ffd94d'); drawStar(0, 0, 3, 0, '#fff7cc');
    } else if (type === 'turret') {
      ctx.save(); if (big) ctx.scale(1.45, 1.45);
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(0, 8, 14, 5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = big ? '#6e5a9e' : '#565e80'; ctx.beginPath(); ctx.moveTo(-11, 9); ctx.lineTo(-7, -4); ctx.lineTo(7, -4); ctx.lineTo(11, 9); ctx.closePath(); ctx.fill();
      ctx.fillStyle = big ? '#4a2e6e' : '#3a3f5c'; ctx.fillRect(-12, 7, 24, 4);
      ctx.fillStyle = big ? '#ffd94d' : '#8a6cff'; ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(4.4, -4); ctx.lineTo(-4.4, -4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = big ? '#ffe94d' : '#c9a6ff'; ctx.beginPath(); ctx.arc(0, -3, 3.2, 0, TAU); ctx.fill();
      ctx.restore();
    } else if (type === 'scythe') {
      ctx.fillStyle = big ? 'rgba(255,120,160,.32)' : 'rgba(201,166,255,.3)'; ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fill();
      ctx.fillStyle = big ? '#ffd9e6' : '#e6d5ff';
      ctx.beginPath(); ctx.arc(0, 0, 19, -.4, 2.2); ctx.arc(7, 3, 13.5, 2.4, -.2, true); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-4, -6, 3, 0, TAU); ctx.fill();
    } else if (type === 'patch') {
      if (big) { ctx.globalAlpha = .3; ctx.fillStyle = '#ff9d3d'; ctx.beginPath(); ctx.arc(0, 0, p.r * 1.18, 0, TAU); ctx.fill(); }
      ctx.globalAlpha = .5; ctx.fillStyle = big ? '#ff7a2e' : '#ff5d3d'; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, TAU); ctx.fill();
      ctx.globalAlpha = .65; ctx.fillStyle = '#ff9d5c'; ctx.beginPath(); ctx.arc(0, 0, p.r * .62, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = big ? '#fff3c9' : '#ffd94d'; ctx.beginPath(); ctx.arc(0, 0, p.r * .3, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    } else if (type === 'vortex') {
      var col = big ? '#ff9de2' : '#8a6cff';
      ctx.globalAlpha = .15; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 100, 0, TAU); ctx.fill();
      ctx.globalAlpha = .85; ctx.strokeStyle = big ? '#ffc4ec' : '#b7a6ff'; ctx.lineWidth = 3;
      for (var s = 0; s < 3; s++) { ctx.beginPath(); ctx.arc(0, 0, Math.max(8, 100 * (.85 - s * .22)), s * (TAU / 3), s * (TAU / 3) + 2.3); ctx.stroke(); }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0b0620'; ctx.beginPath(); ctx.arc(0, 0, 16, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#e6d5ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 16, 0, TAU); ctx.stroke();
    } else if (type === 'thorn') {
      ctx.globalAlpha = .3; ctx.fillStyle = big ? '#1c1030' : '#241a33'; ctx.beginPath(); ctx.arc(0, 0, 100, 0, TAU); ctx.fill();
      ctx.globalAlpha = .85; ctx.strokeStyle = big ? '#ff7ad9' : '#e58bb1'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, 97, 0, TAU); ctx.stroke();
      ctx.globalAlpha = .95; ctx.fillStyle = '#0d0a14';
      var spikes = big ? 18 : 12;
      for (var i2 = 0; i2 < spikes; i2++) {
        var a = (i2 / spikes) * TAU;
        ctx.save(); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(95, -5.5); ctx.lineTo(113, 0); ctx.lineTo(95, 5.5); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      var roses = big ? 5 : 3;
      for (var i3 = 0; i3 < roses; i3++) {
        var a3 = i3 * 2.4, d3 = i3 === 0 ? 0 : 45;
        var rx = Math.cos(a3) * d3, ry = Math.sin(a3) * d3, sr = (big ? 13 : 10) * (i3 === 0 ? 1.3 : .9);
        ctx.fillStyle = '#17101f'; ctx.beginPath(); ctx.arc(rx, ry, sr, 0, TAU); ctx.fill();
        ctx.fillStyle = '#3d2438'; ctx.beginPath(); ctx.arc(rx, ry, sr * .62, 0, TAU); ctx.fill();
        ctx.fillStyle = '#e58bb1'; ctx.beginPath(); ctx.arc(rx, ry, sr * .3, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (type === 'fam') {
      if (big) {
        ctx.scale(1.65, 1.65);
        ctx.fillStyle = '#2e8a5a';
        for (var s4 = -1; s4 <= 1; s4 += 2) { ctx.save(); ctx.scale(s4, 1);
          ctx.beginPath(); ctx.ellipse(11, -2, 9, 4.6, .4, 0, TAU); ctx.fill(); ctx.restore(); }
        ctx.strokeStyle = '#2e8a5a'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-7, 4); ctx.quadraticCurveTo(-15, 7, -16, 0); ctx.stroke();
        ctx.fillStyle = '#4be07a'; ctx.beginPath(); ctx.ellipse(0, 1, 10.5, 9, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#b8f4cd'; ctx.beginPath(); ctx.ellipse(1.5, 3.5, 5.5, 5, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffe9a8';
        ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(-8.5, -13); ctx.lineTo(-2.5, -8.5); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(8.5, -13); ctx.lineTo(2.5, -8.5); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#7a1f1f'; ctx.beginPath(); ctx.arc(-3.4, -1.5, 1.9, 0, TAU); ctx.arc(3.4, -1.5, 1.9, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.moveTo(-3, 3.4); ctx.lineTo(-2, 6); ctx.lineTo(-.8, 3.4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(3, 3.4); ctx.lineTo(2, 6); ctx.lineTo(.8, 3.4); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = '#e8e2d2';
        for (var s5 = -1; s5 <= 1; s5 += 2) { ctx.save(); ctx.scale(s5, 1);
          ctx.beginPath(); ctx.ellipse(10, 0, 8, 4.4, .5, 0, TAU); ctx.fill(); ctx.restore(); }
        ctx.fillStyle = '#f7f2df'; ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(-8, -12); ctx.lineTo(-2, -8); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(8, -12); ctx.lineTo(2, -8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#14100a'; ctx.beginPath(); ctx.arc(-3.2, -1, 1.6, 0, TAU); ctx.arc(3.2, -1, 1.6, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ff9d3c'; ctx.beginPath(); ctx.moveTo(-1.8, 1.6); ctx.lineTo(1.8, 1.6); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
      }
    } else if (type === 'mfall') {
      ctx.strokeStyle = '#ff9d5c'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,157,92,.4)'; ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.fill();
    } else if (type === 'bfly') {
      if (big) ctx.scale(1.5, 1.5);
      for (var s6 = -1; s6 <= 1; s6 += 2) {
        ctx.save(); ctx.scale(s6, 1);
        ctx.fillStyle = big ? 'rgba(255,157,226,.8)' : 'rgba(201,166,255,.8)';
        ctx.beginPath(); ctx.ellipse(7, -2, 7.5, 4.6, -.5, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(6, 3.4, 5.5, 3.4, .5, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#2c1e4f'; ctx.beginPath(); ctx.ellipse(0, 0, 2.2, 5, 0, 0, TAU); ctx.fill();
    } else { /* 標準オーブ */
      ctx.fillStyle = 'rgba(255,160,90,.35)'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd9a0'; ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
    }
  });
};
/* 隕石の岩・武器パーツ等の小テクスチャ */
SvPixi.prototype._miscTex = function(kind){
  var PW = window.PWPixi, self = this;
  if (kind === 'rock') return this._bake('misc|rock', 24, function(){
    ctx.fillStyle = 'rgba(255,157,92,.35)'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffb37c'; ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff3c9'; ctx.beginPath(); ctx.arc(-2, -2, 3.5, 0, TAU); ctx.fill();
  });
  if (kind === 'rockBig') return this._bake('misc|rockBig', 24, function(){
    ctx.fillStyle = 'rgba(255,157,92,.35)'; ctx.beginPath(); ctx.arc(0, 0, 19, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffb37c'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff3c9'; ctx.beginPath(); ctx.arc(-2, -2, 3.5, 0, TAU); ctx.fill();
  });
  if (kind === 'blade') return this._bake('misc|blade', 20, function(){
    ctx.fillStyle = 'rgba(255,233,168,.28)'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 11.5, 0, TAU); ctx.arc(5.5, -2.5, 9.5, 0, TAU);
    ctx.fillStyle = '#ffe9a8'; ctx.fill('evenodd');
  });
  if (kind === 'bladeLuna') return this._bake('misc|bladeLuna', 20, function(){
    ctx.fillStyle = 'rgba(201,166,255,.35)'; ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 11.5, 0, TAU); ctx.arc(5.5, -2.5, 9.5, 0, TAU);
    ctx.fillStyle = '#e6d5ff'; ctx.fill('evenodd');
  });
  if (kind === 'saw') return this._bake('misc|saw', 26, function(){
    ctx.fillStyle = 'rgba(215,227,242,.25)'; ctx.beginPath(); ctx.arc(0, 0, 23, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c7d3e4'; ctx.beginPath();
    for (var t = 0; t < 8; t++) { var ta = t / 8 * TAU; ctx.lineTo(Math.cos(ta) * 20, Math.sin(ta) * 20); ctx.lineTo(Math.cos(ta + .3) * 13, Math.sin(ta + .3) * 13); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5a6a82'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
  });
  if (kind === 'sawGiga') return this._bake('misc|sawGiga', 26, function(){
    ctx.fillStyle = 'rgba(255,217,77,.25)'; ctx.beginPath(); ctx.arc(0, 0, 23, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath();
    for (var t = 0; t < 8; t++) { var ta = t / 8 * TAU; ctx.lineTo(Math.cos(ta) * 20, Math.sin(ta) * 20); ctx.lineTo(Math.cos(ta + .3) * 13, Math.sin(ta + .3) * 13); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5a6a82'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
  });
  if (kind === 'orb') return this._bake('misc|orb', 16, function(){
    ctx.fillStyle = 'rgba(201,166,255,.3)'; ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.fill();
    var og = ctx.createRadialGradient(-2.5, -3, 1, 0, 0, 9.5);
    og.addColorStop(0, '#ffffff'); og.addColorStop(.45, '#c9a6ff'); og.addColorStop(1, '#5b3aa8');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(0, 0, 9.5, 0, TAU); ctx.fill();
  });
  if (kind === 'orbPlanet') return this._bake('misc|orbPlanet', 22, function(){
    ctx.fillStyle = 'rgba(255,217,77,.3)'; ctx.beginPath(); ctx.arc(0, 0, 17.5, 0, TAU); ctx.fill();
    var og = ctx.createRadialGradient(-2.5, -3, 1, 0, 0, 13);
    og.addColorStop(0, '#ffffff'); og.addColorStop(.45, '#ffd94d'); og.addColorStop(1, '#c9862e');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,243,201,.85)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(0, 0, 18.5, 3.6, -.35, 0, TAU); ctx.stroke();
  });
  if (kind === 'auraViolet') return PW.canvasTex('svauraV', 256, 256, function(g){
    var gr = g.createRadialGradient(128, 128, 70, 128, 128, 128);
    gr.addColorStop(0, 'rgba(183,166,255,0)'); gr.addColorStop(.8, 'rgba(138,108,255,.10)'); gr.addColorStop(1, 'rgba(138,108,255,.30)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  });
  if (kind === 'auraSanct') return PW.canvasTex('svauraS', 256, 256, function(g){
    var gr = g.createRadialGradient(128, 128, 70, 128, 128, 128);
    gr.addColorStop(0, 'rgba(183,166,255,0)'); gr.addColorStop(.8, 'rgba(255,157,226,.10)'); gr.addColorStop(1, 'rgba(255,157,226,.30)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  });
  if (kind === 'beamCore') return PW.canvasTex('svbeam', 128, 16, function(g){
    var gr = g.createLinearGradient(0, 0, 128, 0);
    gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.45, 'rgba(160,220,255,.8)'); gr.addColorStop(.75, 'rgba(255,160,230,.55)'); gr.addColorStop(1, 'rgba(255,217,77,.12)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 16);
  });
  if (kind === 'pillarGrad') return PW.vGradTexture(34, 330, [[0, 'rgba(160,220,255,0)'], [1, 'rgba(190,230,255,.9)']]);
  if (kind === 'beacon') return PW.vGradTexture(18, 200, [[0, 'rgba(255,217,77,0)'], [1, 'rgba(255,217,77,.5)']]);
  if (kind === 'patch') return PW.canvasTex('svpatch', 128, 84, function(g){
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(64, 42, 62, 40, 0, 0, TAU); g.fill();
  });
  if (kind === 'planetRings') return PW.canvasTex('svrings', 160, 110, function(g){
    g.strokeStyle = 'rgba(201,166,255,.75)'; g.lineWidth = 4; g.beginPath(); g.ellipse(80, 55, 52, 15, -.42, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,217,77,.4)'; g.lineWidth = 2; g.beginPath(); g.ellipse(80, 55, 62, 19, -.42, 0, TAU); g.stroke();
  });
  if (kind === 'discHard') return PW.radialTexture(64, [[0, 'rgba(255,255,255,1)'], [.78, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
  return null;
};
/* ── 背景（画面空間）: 2D版 drawBackground と同じ計算 ── */
SvPixi.prototype._drawBackground = function(now){
  var PW = window.PWPixi;
  var pal = stageDef().pal;
  if (this._bgStageKey !== S.stage) {
    this._bgStageKey = S.stage;
    this.bgSprite.texture = PW.vGradTexture(4, 256, [[0, pal.top], [.55, pal.mid], [1, pal.bot]]);
  }
  this.bgSprite.position.set(0, 0);
  this.bgSprite.width = viewW; this.bgSprite.height = viewH;
  var camX = cam.x, camY = cam.y;
  var g = this.bgG; g.clear();
  var skyR = pal.sky === 'sun' ? 40 : 27;
  this.skyGlow.position.set(viewW - 200, -10); this.skyGlow.width = 210; this.skyGlow.height = 210;
  var sc = PW.color(pal.skyCol);
  g.beginFill(sc.c, sc.a); g.drawCircle(viewW - 92, 84, skyR); g.endFill();
  if (pal.sky === 'moon' || pal.sky === 'redmoon') {
    g.beginFill(0x78503c, .35); g.drawCircle(viewW - 103, 76, 6); g.endFill();
  }
  if (pal.sky === 'mistmoon') {
    g.beginFill(0xe6f5dc, .10);
    for (var i = 0; i < 3; i++) g.drawRect(0, 60 + i * 90 + Math.sin(now / 3000 + i) * 8, viewW, 26);
    g.endFill();
  }
  if (pal.sky === 'planet') {
    var rs = this._next(this.patchPool);
    rs.texture = this._miscTex('planetRings'); rs.anchor.set(.5, .5);
    rs.position.set(viewW - 92, 84); rs.width = 160; rs.height = 110;
  }
  var cell = 115, ox = camX * .35, oy = camY * .35;
  var sx0 = Math.floor((camX * .35) / cell) - 1, sy0 = Math.floor((camY * .35) / cell) - 1;
  var nx = Math.ceil(viewW / cell) + 2, ny = Math.ceil(viewH / cell) + 2;
  var f1 = PW.color(pal.flower1);
  for (var i2 = 0; i2 < nx; i2++) for (var j2 = 0; j2 < ny; j2++) {
    var gx = sx0 + i2, gy = sy0 + j2, h = hash2(gx, gy);
    if (h < .62) continue;
    var px = gx * cell + h * 70 - ox, py = gy * cell + hash2(gy, gx) * 70 - oy;
    var tw = .35 + .65 * Math.abs(Math.sin(now / 900 + h * 9));
    if (h > .9) { g.beginFill(f1.c, .5 * tw * f1.a); g.drawCircle(px, py, 2.2); g.endFill(); }
    else { g.beginFill(0x9fd8ff, .5 * tw); g.drawCircle(px, py, 1.5); g.endFill(); }
  }
  var gg = 46;
  var wx0 = Math.floor(camX / gg) - 1, wy0 = Math.floor(camY / gg) - 1;
  var gx2 = Math.ceil(viewW / gg) + 2, gy2 = Math.ceil(viewH / gg) + 2;
  var dc = PW.color(pal.decoCol), f2 = PW.color(pal.flower2);
  for (var i3 = 0; i3 < gx2; i3++) for (var j3 = 0; j3 < gy2; j3++) {
    var cx2 = wx0 + i3, cy2 = wy0 + j3, hh = hash2(cx2 * 3 + 11, cy2 * 7 + 5);
    var qx = cx2 * gg + hh * 26 - camX, qy = cy2 * gg + hash2(cy2, cx2) * 26 - camY;
    if (pal.deco === 'grass') {
      if (hh < .42) {
        g.lineStyle(1.6, dc.c, dc.a);
        g.moveTo(qx, qy); g.lineTo(qx - 2.5, qy - 6);
        g.moveTo(qx + 3, qy); g.lineTo(qx + 3.5, qy - 7.5);
        g.moveTo(qx + 6, qy); g.lineTo(qx + 9, qy - 5.5);
      } else if (hh > .93) {
        var fc = hh > .97 ? f1 : f2;
        g.beginFill(fc.c, .36 * fc.a); g.drawCircle(qx, qy, 1.7); g.endFill();
      }
    } else if (pal.deco === 'sand') {
      if (hh < .5) { g.beginFill(dc.c, dc.a); g.drawCircle(qx, qy, 1.8); g.drawCircle(qx + 7, qy + 3, 1.3); g.endFill(); }
      else if (hh > .94) { g.lineStyle(1.6, f1.c, f1.a); g.arc(qx, qy, 4.5, Math.PI * 1.05, Math.PI * 1.95); }
    } else if (pal.deco === 'bamboo') {
      if (hh < .3) {
        g.lineStyle(3, dc.c, dc.a); g.moveTo(qx, qy); g.lineTo(qx + 2, qy - 17);
        g.lineStyle(1.4, dc.c, dc.a); g.moveTo(qx - 2, qy - 9); g.lineTo(qx + 5, qy - 9);
      } else if (hh > .93) { g.beginFill(f1.c, .36 * f1.a); g.drawCircle(qx, qy, 1.7); g.endFill(); }
    } else if (pal.deco === 'lava') {
      if (hh < .34) {
        var gl = .5 + .5 * Math.sin(now / 800 + hh * 20);
        g.lineStyle(2, dc.c, (.35 + .4 * gl) * dc.a);
        g.moveTo(qx, qy); g.lineTo(qx + 8, qy + 4); g.lineTo(qx + 15, qy + 1); g.lineTo(qx + 21, qy + 7);
      } else if (hh > .95) { g.beginFill(f1.c, .38 * f1.a); g.drawCircle(qx, qy, 1.7); g.endFill(); }
    } else if (pal.deco === 'snow') {
      if (hh < .4) {
        g.beginFill(dc.c, .55 * dc.a); g.drawEllipse(qx, qy, 7, 2.6); g.endFill();
        g.beginFill(dc.c, .9 * dc.a); g.drawCircle(qx + 4, qy - 2, 1.3); g.endFill();
      } else if (hh > .94) {
        g.lineStyle(1.3, f2.c, f2.a);
        for (var k = 0; k < 3; k++) { var a = k * Math.PI / 3; g.moveTo(qx - Math.cos(a) * 4, qy - Math.sin(a) * 4); g.lineTo(qx + Math.cos(a) * 4, qy + Math.sin(a) * 4); }
      }
    } else if (pal.deco === 'void') {
      if (hh < .38) {
        var tw2 = .4 + .6 * Math.abs(Math.sin(now / 700 + hh * 14));
        var st2 = this._next(this.patchPool);
        st2.texture = this._starTex('#ffffff', hh > .2 ? pal.flower2 : pal.flower1);
        st2.position.set(qx, qy); st2.width = st2.height = 6.5; st2.rotation = hh * 3; st2.alpha = tw2 * .45;
      } else if (hh > .95) {
        g.beginFill(dc.c, .3 * dc.a);
        g.moveTo(qx - 5, qy); g.lineTo(qx + 1, qy - 5); g.lineTo(qx + 6, qy + 1); g.lineTo(qx, qy + 4); g.closePath(); g.endFill();
      }
    }
  }
  var bg2 = 190;
  var bx0 = Math.floor(camX / bg2) - 1, by0 = Math.floor(camY / bg2) - 1;
  var pc = PW.color(pal.patch);
  for (var i4 = 0; i4 < Math.ceil(viewW / bg2) + 2; i4++) for (var j4 = 0; j4 < Math.ceil(viewH / bg2) + 2; j4++) {
    var cx3 = bx0 + i4, cy3 = by0 + j4;
    if (hash2(cx3 * 13, cy3 * 17) < .45) continue;
    var ps = this._next(this.patchPool);
    ps.texture = this._miscTex('patch');
    ps.tint = pc.c; ps.alpha = pc.a;
    ps.position.set(cx3 * bg2 + 90 - camX, cy3 * bg2 + 90 - camY);
    ps.width = 190; ps.height = 124; ps.rotation = hash2(cx3, cy3) * 3;
  }
};
/* ── メイン描画: 2D版 draw() と同じ順序・同じカリング ── */
SvPixi.prototype.draw = function(){
  var PW = window.PWPixi;
  var now = performance.now();
  if (this.stage.w !== viewW || this.stage.h !== viewH) this.onResize();
  var shx = S.shake ? rand(-S.shake, S.shake) * .6 : 0, shy = S.shake ? rand(-S.shake, S.shake) * .6 : 0;
  var camFocus = localPlayer().alive ? localPlayer() : (alivePlayers()[0] || localPlayer());
  cam.x = camFocus.x - viewW / 2 + shx; cam.y = camFocus.y - viewH / 2 + shy;
  this.world.position.set(-cam.x, -cam.y);
  this._drawBackground(now);
  var vw0 = cam.x, vw1 = cam.x + viewW, vh0 = cam.y, vh1 = cam.y + viewH;
  function inView(x, y, m){ return x > vw0 - m && x < vw1 + m && y > vh0 - m && y < vh1 + m; }
  var gA = this.gCloud; gA.clear();
  var gB = this.gMid; gB.clear();
  var gE = this.gEnemyFx; gE.clear();
  var gP = this.projG; gP.clear();
  var gPF = this.gPlayerFx; gPF.clear();
  var gF = this.gFx; gF.clear();
  var ci, cj;
  for (ci = 0; ci < clouds.length; ci++) {
    var c = clouds[ci];
    if (!inView(c.x, c.y, c.r + 30)) continue;
    var ca = .34 * clamp(c.ttl / c.max, 0, 1);
    gA.beginFill(0x9b59d0, ca); gA.drawCircle(c.x, c.y, c.r); gA.endFill();
    gA.beginFill(0x6fe08a, ca);
    gA.drawCircle(c.x - 16, c.y + 8, c.r * .55); gA.drawCircle(c.x + 18, c.y - 6, c.r * .45); gA.endFill();
  }
  for (ci = 0; ci < gems.length; ci++) {
    var gm = gems[ci];
    if (!inView(gm.x, gm.y, 26)) continue;
    var tier = gm.val >= 25 ? 25 : gm.val >= 5 ? 5 : 1;
    var gs = this._next(this.gemPool);
    gs.texture = this._bake('gem|' + tier, 27, (function(tv){ return function(){ drawGem({ x: 0, y: 0, ph: 0, val: tv }, 0); }; })(tier));
    gs.position.set(gm.x, gm.y + Math.sin(now / 240 + gm.ph) * 3.4);
    gs.width = gs.height = 54;
  }
  for (ci = 0; ci < pickups.length; ci++) {
    var pk = pickups[ci];
    var py2 = pk.y + Math.sin(pk.ph) * 3;
    var pulse = .6 + .4 * Math.sin(now / 300 + pk.ph);
    var bc = this._next(this.beaconPool);
    bc.texture = this._miscTex('beacon'); bc.anchor.set(0, 0);
    bc.position.set(pk.x - 9, py2 - 190); bc.width = 18; bc.height = 200; bc.alpha = pulse;
    var cs2 = this._next(this.chestPool);
    cs2.texture = this._bake('chest', 30, function(){
      ctx.globalAlpha = .45 + .35 * .8;
      ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(0, 13, 24 + 4 * .8, 8, 0, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(0, 15, 17, 5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-15, -4, 30, 17);
      ctx.fillStyle = '#a06a33'; ctx.fillRect(-15, -11, 30, 9);
      ctx.fillStyle = '#ffd94d'; ctx.fillRect(-2.5, -11, 5, 24); ctx.fillRect(-15, -3.5, 30, 3);
      ctx.beginPath(); ctx.arc(0, 1, 3.6, 0, TAU); ctx.fillStyle = '#fff2b0'; ctx.fill();
    });
    cs2.position.set(pk.x, py2); cs2.width = cs2.height = 60;
    if (Math.sin(now / 200 + pk.ph) > .55) {
      var cst = this._next(this.weaponPool);
      cst.texture = this._starTex('#fff7cc', '#ffe94d');
      cst.position.set(pk.x + 13, py2 - 13); cst.width = cst.height = 12; cst.rotation = now / 300;
    }
  }
  for (ci = 0; ci < S.fountains.length; ci++) {
    var f = S.fountains[ci];
    if (!inView(f.x, f.y, f.r + 16)) continue;
    var fade = clamp(f.ttl / 3, 0, 1);
    gB.beginFill(0x38b6ff, .32 * fade); gB.drawCircle(f.x, f.y, f.r); gB.endFill();
    gB.beginFill(0x7df9ff, .55 * fade); gB.drawCircle(f.x, f.y, f.r * .55); gB.endFill();
    gB.lineStyle(3, 0xbfe9ff, .85 * fade);
    gB.drawCircle(f.x, f.y, f.r * (.85 + .08 * Math.sin(now / 300)));
    this._nextText(this.emojiPoolW, '⛲', f.x, f.y + Math.sin(now / 280) * 4, 30, null, fade);
  }
  for (ci = 0; ci < eshots.length; ci++) {
    var s = eshots[ci];
    if (!inView(s.x, s.y, 24)) continue;
    gB.beginFill(0x8aff5c, .3); gB.drawCircle(s.x, s.y, 12); gB.endFill();
    gB.beginFill(0x8aff5c, 1); gB.drawCircle(s.x, s.y, 7); gB.endFill();
    gB.beginFill(0xeaffea, 1); gB.drawCircle(s.x - 2, s.y - 2, 2.6); gB.endFill();
  }
  var tbE = Math.floor(now / 110) % 6;
  for (ci = 0; ci < enemies.length; ci++) {
    var e = enemies[ci];
    if (!inView(e.x, e.y, e.r * 2 + 80)) continue;
    var es = this._next(this.enemyPool);
    es.texture = this._enemyTex(e, tbE);
    var eHalf = Math.max(72, Math.ceil(e.r * 2 + 30));
    es.position.set(e.x, e.y); es.width = es.height = eHalf * 2;
    if (e.elite) {
      if (e.gold) { gE.beginFill(0xffd750, .3); gE.drawCircle(e.x, e.y, e.r * 1.3); gE.endFill(); }
      gE.lineStyle(e.gold ? 3.6 : 2.6, 0xffd94d, .7 + .3 * Math.sin(now / 180 + e.wob));
      gE.drawCircle(e.x, e.y, e.r * 1.2);
      this._nextText(this.emojiPoolW, e.gold ? '⭐' : '👑', e.x, e.y - e.r - 5, 13, null, 1);
    }
    if (e.flash > 0) { gE.beginFill(0xffffff, Math.min(.75, e.flash / .09 * .75)); gE.drawCircle(e.x, e.y, e.r * 1.05); gE.endFill(); }
    if (e.slowT > 0 || e.slow) { gE.beginFill(0x8fd8ff, .38); gE.drawCircle(e.x, e.y, e.r * 1.08); gE.endFill(); }
    if (e.freezeT > 0) {
      gE.beginFill(0xbfeaff, .55); gE.drawCircle(e.x, e.y, e.r * 1.12); gE.endFill();
      gE.lineStyle(1.6, 0xe8fbff, .9);
      gE.moveTo(e.x - e.r * .5, e.y - e.r * .7); gE.lineTo(e.x - e.r * .1, e.y + e.r * .2); gE.lineTo(e.x - e.r * .55, e.y + e.r * .6);
      gE.moveTo(e.x + e.r * .55, e.y - e.r * .6); gE.lineTo(e.x + e.r * .15, e.y + e.r * .3);
    }
    if ((e.type === 'ghost' || e.type === 'boss' || e.type === 'miniboss' || e.type === 'golem' || e.type === 'shell' || e.type === 'snowman' || e.type === 'meteor' || e.type === 'wraith' || e.type === 'armor' || e.type === 'ameba' || e.elite) && e.hp < e.maxHp) {
      var w = e.r * 2;
      gE.beginFill(0x000000, .5); gE.drawRect(e.x - e.r, e.y - e.r - 12, w, 5); gE.endFill();
      gE.beginFill(0xff5d7a, 1); gE.drawRect(e.x - e.r, e.y - e.r - 12, w * clamp(e.hp / e.maxHp, 0, 1), 5); gE.endFill();
    }
  }
  for (ci = 0; ci < projs.length; ci++) {
    var p = projs[ci];
    if (!inView(p.x, p.y, (p.r || 14) + 46)) continue;
    if (p.type === 'wave') {
      gP.lineStyle(7, 0x7fd4ff, .75); gP.drawCircle(p.x, p.y, p.r);
      gP.lineStyle(2.4, 0xffffff, .5); gP.drawCircle(p.x, p.y, Math.max(1, p.r - 6));
      continue;
    }
    var ps2 = this._next(this.projPool);
    ps2.texture = this._projTex(p.type, !!p.big);
    ps2.position.set(p.x, p.y);
    var ang = Math.atan2(p.vy || 0, p.vx || 1);
    if (p.type === 'star' || p.type === 'tshot') { ps2.width = ps2.height = 64; ps2.rotation = now / (p.type === 'star' ? 90 : 80); }
    else if (p.type === 'nova') { ps2.width = ps2.height = 64; ps2.rotation = now / (p.big ? 80 : 110); }
    else if (p.type === 'feather' || p.type === 'ofuda' || p.type === 'ice' || p.type === 'missile' || p.type === 'arrow') { ps2.width = ps2.height = 64; ps2.rotation = ang; }
    else if (p.type === 'leaf') { ps2.width = ps2.height = 64; ps2.rotation = (p.spin || 0) + now / 90; }
    else if (p.type === 'fan') { ps2.width = ps2.height = 64; ps2.rotation = now / 60 + (p.pid || 0); if (p.big) ps2.scale.set(1.5, 1.5); }
    else if (p.type === 'scythe') { ps2.width = ps2.height = 84; ps2.rotation = (p.spin || 0) + now / 45; if (p.big) ps2.scale.set(1.5, 1.5); }
    else if (p.type === 'hellorb') { var fl = 1 + Math.sin(now / 60 + (p.seed || 0)) * .12; ps2.width = ps2.height = 64; ps2.scale.set(fl * (p.big ? 1.6 : 1), fl * (p.big ? 1.6 : 1)); }
    else if (p.type === 'mine') {
      ps2.width = ps2.height = 64; if (p.big) ps2.scale.set(1.6, 1.6);
      var armed = (p.armT === undefined || p.armT <= 0);
      var pulseOn = armed && Math.sin(now / 160 + (p.spin || 0)) > .2;
      var ml = this._next(this.projLightPool);
      ml.texture = this._miscTex('discHard'); ml.tint = pulseOn ? 0xff5d5d : 0xffd94d;
      ml.position.set(p.x, p.y); ml.width = ml.height = 7.2; if (p.big) ml.scale.set(1.6, 1.6);
    }
    else if (p.type === 'turret') { ps2.width = ps2.height = 64; }
    else if (p.type === 'patch') {
      var fl2 = .75 + .25 * Math.sin(now / 90 + p.x);
      ps2.width = ps2.height = 84;
      var sc3 = (p.r * fl2) / 30; ps2.scale.set(sc3, sc3); ps2.alpha = clamp(p.ttl, 0, 1);
    }
    else if (p.type === 'vortex') {
      ps2.width = ps2.height = 212;
      var sc4 = (p.r || 110) / 100; ps2.scale.set(sc4, sc4);
      ps2.rotation = now / (p.big ? 240 : 330) + (p.spin || 0);
    }
    else if (p.type === 'thorn') {
      ps2.width = ps2.height = 240;
      var sc5 = (p.r || 150) / 100; ps2.scale.set(sc5, sc5);
      ps2.rotation = p.spin || 0; ps2.alpha = clamp(p.ttl, 0, 1);
    }
    else if (p.type === 'fam') { ps2.width = ps2.height = 64; }
    else if (p.type === 'mfall') {
      var k = clamp(p.fallT / (p.fallMax || .55), 0, 1);
      ps2.width = ps2.height = 92;
      var sc6 = p.aoe * (1 - k * .25) / 40; ps2.scale.set(sc6, sc6);
      ps2.alpha = .45 + .3 * Math.sin(now / 60);
      var rk = this._next(this.projPool);
      rk.texture = this._miscTex(p.big ? 'rockBig' : 'rock');
      rk.position.set(p.x + k * 110, p.y - k * 175); rk.width = rk.height = 48;
    }
    else if (p.type === 'bfly') { ps2.width = ps2.height = 64; }
    else { ps2.width = ps2.height = 64; }
  }
  var apl = activePlayers();
  for (ci = 0; ci < apl.length; ci++) {
    var pl = apl[ci];
    if (pl.alive) {
      var pls = this._next(this.playerPool);
      pls.texture = this._playerTex(pl, now);
      pls.position.set(pl.x, pl.y); pls.width = pls.height = 136;
      if (pl.hurtT > 0 && Math.floor(now / 70) % 2 === 0) pls.alpha = .32;
      if (pl.hurtT > 0) { gPF.beginFill(0xff3d55, (pl.hurtT / .35) * .38); gPF.drawCircle(pl.x, pl.y, 21); gPF.endFill(); }
      if (S.state !== 'title') this._drawWeapons(pl, now, gPF);
    } else {
      this._nextText(this.emojiPoolW, '💫', pl.x, pl.y + 4, 20, null, .55 + .3 * Math.sin(now / 200));
    }
    if (coopMode) {
      var label = (pl === localPlayer() ? '▼ ' : '') + CHARS[pl.char].name;
      this._nextText(this.textPoolW, label, pl.x, pl.y - 44, 11, pl === localPlayer() ? '#ffe9a8' : '#bfe9ff', 1, 'rgba(0,0,0,.7)');
    }
  }
  for (ci = 0; ci < fx.length; ci++) {
    var f2x = fx[ci];
    var fxp = f2x.x !== undefined ? f2x : (f2x.pts && f2x.pts.length ? f2x.pts[f2x.pts.length - 1] : null);
    if (fxp && !inView(fxp.x, fxp.y, (f2x.type === 'pillar' || f2x.type === 'bolt') ? 380 : (f2x.range || f2x.r || 120) + 60)) continue;
    var al = clamp(f2x.ttl / f2x.max, 0, 1);
    if (f2x.type === 'bolt') {
      var pts = [];
      for (cj = 0; cj < f2x.pts.length; cj++) {
        var pt = f2x.pts[cj];
        if (cj === 0) { pts.push([pt.x, pt.y]); continue; }
        var pv = f2x.pts[cj - 1];
        pts.push([(pv.x + pt.x) / 2 + rand(-9, 9), (pv.y + pt.y) / 2 + rand(-9, 9)]);
        pts.push([pt.x, pt.y]);
      }
      for (var pass = 0; pass < 2; pass++) {
        gF.lineStyle(pass === 0 ? 3 : 1.6, pass === 0 ? 0xffe94d : 0xfffbe8, al);
        gF.moveTo(pts[0][0], pts[0][1]);
        for (cj = 1; cj < pts.length; cj++) gF.lineTo(pts[cj][0], pts[cj][1]);
      }
    } else if (f2x.type === 'cone') {
      gF.beginFill(0xff8a3d, al * .34);
      gF.moveTo(f2x.x, f2x.y); gF.arc(f2x.x, f2x.y, f2x.range, f2x.ang - .62, f2x.ang + .62); gF.lineTo(f2x.x, f2x.y); gF.endFill();
    } else if (f2x.type === 'slash') {
      if (f2x.full) {
        var rr = f2x.range * (1.12 - al * .22);
        gF.lineStyle(13, 0x8a7dff, al * .4); gF.drawCircle(f2x.x, f2x.y, rr);
        gF.lineStyle(5, 0x0d0a18, al); gF.drawCircle(f2x.x, f2x.y, rr);
        gF.lineStyle(2, 0xe6e8ff, al); gF.drawCircle(f2x.x, f2x.y, rr * .93);
      } else {
        var rr2 = f2x.range * (1.06 - al * .14);
        gF.beginFill(0x241a3d, al * .5);
        gF.moveTo(f2x.x, f2x.y); gF.arc(f2x.x, f2x.y, rr2, f2x.ang - .85, f2x.ang + .85); gF.lineTo(f2x.x, f2x.y); gF.endFill();
        gF.lineStyle(4, 0xc9ccff, al); gF.arc(f2x.x, f2x.y, rr2 * .94, f2x.ang - .85, f2x.ang + .85);
        gF.lineStyle(2.4, 0x0d0a18, al); gF.arc(f2x.x, f2x.y, rr2 * .8, f2x.ang - .8, f2x.ang + .8);
      }
    } else if (f2x.type === 'stamp') {
      var kk = 1 - al, sc7 = 1.35 - .35 * kk, rr3 = f2x.r || 100;
      gF.beginFill(0xff9db8, Math.min(1, al * 1.9) * .95 * .25); gF.drawCircle(f2x.x, f2x.y, rr3 * sc7); gF.endFill();
      gF.beginFill(0xff8fab, Math.min(1, al * 1.9) * .95);
      gF.drawEllipse(f2x.x, f2x.y + rr3 * .24 * sc7, rr3 * .5 * sc7, rr3 * .38 * sc7);
      for (cj = 0; cj < 4; cj++) {
        var ta3 = -.95 + cj * .63;
        gF.drawEllipse(f2x.x + Math.sin(ta3) * rr3 * .64 * sc7, f2x.y + (-Math.cos(ta3) * rr3 * .5 + rr3 * .02) * sc7, rr3 * .16 * sc7, rr3 * .23 * sc7);
      }
      gF.endFill();
      gF.beginFill(0xffffff, Math.min(1, al * 1.9) * .95 * .75);
      gF.drawEllipse(f2x.x - rr3 * .16 * sc7, f2x.y + rr3 * .12 * sc7, rr3 * .14 * sc7, rr3 * .09 * sc7); gF.endFill();
    } else if (f2x.type === 'ring') {
      var rc = PW.color(f2x.color);
      gF.lineStyle(3.5, rc.c, al * .8 * rc.a); gF.drawCircle(f2x.x, f2x.y, f2x.r * (1.15 - al * .15));
    } else if (f2x.type === 'beam') {
      var wdt = f2x.big ? 34 : 20;
      var bg2s = this._next(this.beamPool);
      bg2s.texture = PW.rectTexture(); bg2s.tint = f2x.big ? 0xff9de2 : 0xb7a6ff;
      bg2s.anchor.set(0, .5); bg2s.position.set(f2x.x, f2x.y); bg2s.rotation = f2x.ang;
      bg2s.width = f2x.range; bg2s.height = wdt * 2; bg2s.alpha = al * .4;
      var bc2 = this._next(this.beamPool);
      bc2.texture = this._miscTex('beamCore');
      bc2.anchor.set(0, .5); bc2.position.set(f2x.x, f2x.y); bc2.rotation = f2x.ang;
      bc2.width = f2x.range; bc2.height = wdt * .68; bc2.alpha = al;
    } else if (f2x.type === 'pillar') {
      var pg = this._next(this.beamPool);
      pg.texture = this._miscTex('pillarGrad');
      pg.anchor.set(.5, 1); pg.position.set(f2x.x, f2x.y + 10); pg.width = 34; pg.height = 330; pg.alpha = al * .5;
      gF.lineStyle(3, 0xbde6ff, al);
      gF.drawEllipse(f2x.x, f2x.y + 12, 44 * (1.2 - al * .2), 13);
    }
  }
  for (ci = 0; ci < parts.length; ci++) {
    var pp = parts[ci];
    if (!inView(pp.x, pp.y, 20)) continue;
    var psp = this._next(this.partPool);
    var pa2 = clamp(pp.ttl / pp.max, 0, 1), ps2 = pp.size * (.5 + .8 * pa2);
    psp.texture = this._miscTex('discHard');
    psp.tint = PW.int(pp.color);
    psp.position.set(pp.x, pp.y);
    if (pp.shape === 'spark') { psp.width = ps2 * 4.6; psp.height = ps2 * 1.1; psp.rotation = Math.atan2(pp.vy, pp.vx); }
    else if (pp.shape === 'shard') { psp.width = ps2 * 2.6; psp.height = ps2 * 1.2; psp.rotation = pp.rot || 0; }
    else if (pp.shape === 'star') { psp.width = psp.height = ps2 * 3.4; psp.rotation = pp.rot || 0; }
    else { psp.width = psp.height = ps2 * 2.7; psp.rotation = 0; }
    psp.alpha = pa2;
  }
  for (ci = 0; ci < texts.length; ci++) {
    var t = texts[ci];
    if (!inView(t.x, t.y, 70)) continue;
    var ttx = this._nextText(this.textPoolW, t.txt, t.x, t.y, Math.round(t.size * (1 + .55 * (t.pop || 0))), t.color, clamp(t.ttl / t.max, 0, 1), 'rgba(0,0,0,.65)');
    ttx.style.strokeThickness = 3.4;
  }
  this._flush(this.patchPool); this._flush(this.gemPool); this._flush(this.beaconPool);
  this._flush(this.chestPool); this._flush(this.enemyPool); this._flush(this.projPool);
  this._flush(this.projLightPool); this._flush(this.playerPool); this._flush(this.weaponPool);
  this._flush(this.beamPool); this._flush(this.partPool);
  this._flushText(this.textPoolW); this._flushText(this.emojiPoolW);
  /* ── 画面空間: ビネット・被弾フラッシュ・ガイド・レーダー ── */
  var vigKey = 'vig|' + Math.round(100 * Math.min(viewW, viewH) / Math.max(viewW, viewH));
  if (this._vigKey !== vigKey) {
    this._vigKey = vigKey;
    var ratio = (Math.min(viewW, viewH) * .42) / (Math.max(viewW, viewH) * .78);
    this.vigSprite.texture = PW.canvasTex(vigKey, 256, 256, function(g){
      var gr = g.createRadialGradient(128, 128, 128 * ratio, 128, 128, 128);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(2,3,14,.55)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    });
  }
  var L = Math.max(viewW, viewH) * 1.56;
  this.vigSprite.position.set(viewW / 2 - L / 2, viewH / 2 - L / 2);
  this.vigSprite.width = L; this.vigSprite.height = L;
  var gf = this.gFlash; gf.clear();
  if (S.hurtFlash > 0) { gf.beginFill(0xff2d46, S.hurtFlash * .3); gf.drawRect(0, 0, viewW, viewH); gf.endFill(); }
  var meDraw = localPlayer();
  if (meDraw.hp > 0 && meDraw.hp < maxHp(meDraw) * .25 && S.state === 'play') {
    gf.beginFill(0xff1e32, .07 + .05 * Math.sin(now / 200)); gf.drawRect(0, 0, viewW, viewH); gf.endFill();
  }
  this._drawGuides(now);
  this._drawRadar(now);
  this.stage.render();
};
/* プレイヤーの周回武器（オービット/ノコギリ/オーラ/オーブ）を状態角度から配置する */
SvPixi.prototype._drawWeapons = function(p, now, gPF){
  var PW = window.PWPixi, ci;
  var ow = p.weapons.find(function(w){ return w.id === 'orbit' || w.id === 'lunaorb'; });
  if (ow) {
    var isLuna = ow.id === 'lunaorb';
    var st = WEAPONS[ow.id].lv[ow.lv - 1];
    if (isLuna) { gPF.lineStyle(2.5, 0xc9a6ff, .4); gPF.drawCircle(p.x, p.y, st.radius); }
    for (ci = 0; ci < st.count; ci++) {
      var a = p.orbitAng + (ci / st.count) * TAU;
      var bs = this._next(this.weaponPool);
      bs.texture = this._miscTex(isLuna ? 'bladeLuna' : 'blade');
      bs.position.set(p.x + Math.cos(a) * st.radius, p.y + Math.sin(a) * st.radius);
      bs.rotation = a + Math.PI / 2;
      bs.width = bs.height = 40; if (isLuna) bs.scale.set(1.7, 1.7);
    }
  }
  var sw2 = p.weapons.find(function(w){ return w.id === 'saw' || w.id === 'gigasaw'; });
  if (sw2) {
    var st2 = WEAPONS[sw2.id].lv[sw2.lv - 1];
    var bsc = (st2.blade || 20) / 20;
    for (ci = 0; ci < st2.count; ci++) {
      var a2 = p.sawAng + (ci / st2.count) * TAU;
      var ss = this._next(this.weaponPool);
      ss.texture = this._miscTex(sw2.id === 'gigasaw' ? 'sawGiga' : 'saw');
      ss.position.set(p.x + Math.cos(a2) * st2.radius, p.y + Math.sin(a2) * st2.radius);
      ss.rotation = now / 40 + ci * 2;
      ss.width = ss.height = 52; ss.scale.set(bsc, bsc);
    }
  }
  var aw = p.weapons.find(function(w){ return w.id === 'uraura' || w.id === 'ursanct'; });
  if (aw) {
    var isSanct = aw.id === 'ursanct';
    var ast = WEAPONS[aw.id].lv[aw.lv - 1];
    var pulse = 1 + Math.sin(now / 420) * .02;
    var as = this._next(this.weaponPool);
    as.texture = this._miscTex(isSanct ? 'auraSanct' : 'auraViolet');
    as.position.set(p.x, p.y);
    as.width = as.height = ast.radius * pulse * 2;
    gPF.lineStyle(2, isSanct ? 0xff9de2 : 0xb7a6ff, .55); gPF.drawCircle(p.x, p.y, ast.radius * pulse);
    for (ci = 0; ci < 6; ci++) {
      var a3 = now / 900 + (ci / 6) * TAU;
      var stx = this._next(this.weaponPool);
      stx.texture = this._starTex('#fff7cc', isSanct ? '#ff9de2' : '#d9ccff');
      stx.position.set(p.x + Math.cos(a3) * ast.radius * .92, p.y + Math.sin(a3) * ast.radius * .92);
      stx.width = stx.height = 12; stx.rotation = now / 300 + ci;
    }
  }
  var mw = p.weapons.find(function(w){ return w.id === 'morb' || w.id === 'planetorb'; });
  if (mw) {
    var isPlanet = mw.id === 'planetorb';
    var mst = WEAPONS[mw.id].lv[mw.lv - 1];
    gPF.lineStyle(1.6, isPlanet ? 0xffd94d : 0xc9a6ff, isPlanet ? .35 : .3);
    gPF.drawCircle(p.x, p.y, mst.radius);
    for (ci = 0; ci < mst.count; ci++) {
      var a4 = p.morbAng + (ci / mst.count) * TAU;
      var os = this._next(this.weaponPool);
      os.texture = this._miscTex(isPlanet ? 'orbPlanet' : 'orb');
      os.position.set(p.x + Math.cos(a4) * mst.radius, p.y + Math.sin(a4) * mst.radius);
      os.width = os.height = isPlanet ? 44 : 32;
    }
  }
};
/* 宝箱ガイド・相方ガイド（2D版 drawChestGuides / drawPartnerGuide と同じ計算結果を使う） */
SvPixi.prototype._drawGuides = function(now){
  var PW = window.PWPixi;
  var g = this.gGuide; g.clear();
  this.pIconBox.visible = false;
  if (pickups.length && S.state !== 'title') {
    var guides = computeChestGuides();
    for (var i = 0; i < guides.length; i++) {
      var gd = guides[i];
      if (!gd.offscreen) continue;
      var bob = Math.sin(now / 220) * 4;
      var gx = gd.gx + Math.cos(gd.ang) * bob, gy = gd.gy + Math.sin(gd.ang) * bob;
      g.beginFill(0xfffdf8, .93); g.drawCircle(gx, gy, 24); g.endFill();
      g.lineStyle(2.2, 0xf5a623, 1); g.drawCircle(gx, gy, 24);
      this._nextText(this.guideEmojiPool, '🎁', gx, gy - 5, 17, null, 1);
      g.beginFill(0xf5a623, 1);
      g.moveTo(gx + Math.cos(gd.ang) * 19 - Math.sin(gd.ang) * 0, gy + Math.sin(gd.ang) * 19);
      g.lineTo(gx + Math.cos(gd.ang) * 9 - Math.sin(gd.ang) * -6 * 1, gy + Math.sin(gd.ang) * 9 + Math.cos(gd.ang) * -6);
      g.lineTo(gx + Math.cos(gd.ang) * 9 - Math.sin(gd.ang) * 6, gy + Math.sin(gd.ang) * 9 + Math.cos(gd.ang) * 6);
      g.closePath(); g.endFill();
      this._nextText(this.guideTextPool, gd.dist + 'm', gx, gy + 14, 11, '#8A5A00', 1, 'rgba(255,255,255,0)');
    }
  }
  if (S.state !== 'title') {
    var pg2 = computePartnerGuide();
    if (pg2) {
      var bob2 = Math.sin(now / 220) * 4;
      var px2 = pg2.gx + Math.cos(pg2.ang) * bob2, py3 = pg2.gy + Math.sin(pg2.ang) * bob2;
      g.beginFill(0xfffdf8, .93); g.drawCircle(px2, py3, 25); g.endFill();
      g.lineStyle(2.4, pg2.downed ? 0xff5c8a : 0x2fa8e0, pg2.downed ? (.6 + .4 * Math.sin(now / 160)) : 1);
      g.drawCircle(px2, py3, 25);
      var iconCv = partnerIconCanvas(pg2.char);
      var ikey = 'pi|' + pg2.char;
      if (this.pIconTexKey !== ikey) { this.pIconTexKey = ikey; this.pIconSprite.texture = window.PIXI.Texture.from(iconCv); }
      this.pIconBox.visible = true;
      this.pIconBox.position.set(px2, py3);
      this.pIconSprite.position.set(0, -3); this.pIconSprite.width = 33; this.pIconSprite.height = 33;
      this.pIconMask.clear(); this.pIconMask.beginFill(0xffffff, 1); this.pIconMask.drawCircle(0, -3, 16.5); this.pIconMask.endFill();
      if (pg2.downed) this._nextText(this.guideEmojiPool, '💫', px2 + 14, py3 + 11, 13, null, 1);
      g.beginFill(pg2.downed ? 0xff5c8a : 0x2fa8e0, 1);
      var ca = Math.cos(pg2.ang), sa = Math.sin(pg2.ang);
      g.moveTo(px2 + ca * 20, py3 + sa * 20);
      g.lineTo(px2 + ca * 10 - sa * -6, py3 + sa * 10 + ca * -6);
      g.lineTo(px2 + ca * 10 - sa * 6, py3 + sa * 10 + ca * 6);
      g.closePath(); g.endFill();
      var label2 = pg2.downed ? 'ダウン中 ' + pg2.reviveT + '秒' : pg2.dist + 'm';
      this._nextText(this.guideTextPool, label2, px2, py3 + 15, 11, pg2.downed ? '#E14E6E' : '#3D3355', 1, 'rgba(255,255,255,.9)');
    }
  }
  this._flushText(this.guideTextPool); this._flushText(this.guideEmojiPool);
};
/* レーダー（2D版 drawRadar と同じドット計算を使う） */
SvPixi.prototype._drawRadar = function(now){
  var g = this.gRadar; g.clear();
  if (!radarOn() || S.state !== 'play') return;
  var cxp = viewW - 60, cyp = viewH - 128, R = RADAR_R;
  g.beginFill(0xfffdf8, .88); g.drawCircle(cxp, cyp, R); g.endFill();
  g.lineStyle(1, 0xee5a96, .16); g.drawCircle(cxp, cyp, R / 2);
  var dots = computeRadarDotsRaw();
  for (var i = 0; i < dots.length; i++) {
    var d = dots[i];
    var x = cxp + d.rx, y = cyp + d.ry;
    var dc = window.PWPixi.color(d.color);
    if (d.kind === 'chest') {
      g.beginFill(dc.c, dc.a);
      g.moveTo(x, y - d.r * 1.1); g.lineTo(x + d.r * 1.1, y); g.lineTo(x, y + d.r * 1.1); g.lineTo(x - d.r * 1.1, y); g.closePath(); g.endFill();
    } else {
      if (d.kind === 'boss' || d.kind === 'gold') { g.beginFill(dc.c, .32 + .18 * Math.sin(now / 240)); g.drawCircle(x, y, d.r + 3.4); g.endFill(); }
      var al = (d.kind === 'partner' && d.color === '#FF5C8A') ? .6 + .4 * Math.sin(now / 160) : 1;
      g.beginFill(dc.c, al * dc.a); g.drawCircle(x, y, d.r); g.endFill();
      g.lineStyle(1, 0x3d3355, .35); g.drawCircle(x, y, d.r);
    }
  }
  g.lineStyle(5, 0xffffff, 1); g.drawCircle(cxp, cyp, R);
  g.lineStyle(2.5, 0xff7bac, 1); g.drawCircle(cxp, cyp, R);
  g.beginFill(0xf2508b, 1); g.drawCircle(cxp, cyp, 3.2); g.endFill();
  g.lineStyle(1.6, 0xffffff, 1); g.drawCircle(cxp, cyp, 3.2);
};
/* Pixi 読込（失敗時は svPixi = null のまま 2D フォールバック） */
(function svBootPixi(){
  if (!window.PWLoadPixi || !window.PWPixi) return;
  window.PWLoadPixi().then(function(){
    try {
      var pcv = document.getElementById('pixiCanvas');
      var st = window.PWPixi.createStage(pcv, { background: 0x070a1c, maxDpr: 2, force: !!window.__svForcePixi });
      if (!st) return;
      svPixi = new SvPixi(st, pcv);
      window.svPixi = svPixi;
      pcv.style.display = 'block';
      svPixi.onResize();
    } catch (e) { svPixi = null; window.svPixi = null; }
  }).catch(function(){});
})();

/* ═══════════════ 3D描画層（Three.js r185） ═══════════════
   描画だけを3D化する。ルール・当たり判定・セーブ・マルチ・入力は不変。
   モデル方針（2026-12-12 全面作り直し）:
   - 敵29種は種ごとに専用造形（耳・翼・尻尾・目・装備まで）をプリミティブから
     頂点カラー付き1ジオメトリへマージし、種ごとに InstancedMesh 1ドローコール。
     羽ばたく翼だけ別インスタンス（左右共通1ドローコール）でアニメーションする。
     大群でもドローコールは「画面内の種数＋数本」に収まる。
   - 地形装飾は Kenney Nature Kit（CC0 1.0, https://kenney.nl/assets/nature-kit ）
     の GLB パック（lib/kenney_nature.b64、RPGと共用）を自前パーサで読み、
     モデルごとに InstancedMesh 化。読込前/失敗時はプロシージャル装飾で代替。
   - 主人公・相方は部位マージ＋関節グループで歩行/詠唱/尻尾/翼をアニメーション。
   2Dへ切り替えると従来のPixi/Canvas描画にそのまま戻る。状態は失わない。 */
(function sv3dBoot(){
  var viewMode = '3d';
  try { var saved = localStorage.getItem('pw_view_survivors'); if (saved === '2d' || saved === '3d') viewMode = saved; } catch (e) {}
  var btn = document.createElement('button');
  btn.id = 'svViewBtn'; btn.type = 'button'; btn.title = '3D/2D表示切替';
  btn.setAttribute('aria-label', '3D/2D表示切替');
  document.body.appendChild(btn);
  var T = null, ready = false, loading = false;
  var renderer, scene, camera, dummy, tmpV, tmpC, tmpC2;
  var ground, groundTex, stars, moon, decoMeshes = [], decoTileX = 1e9, decoTileY = 1e9;
  var inst = {}, playerViews = [], chestPool = [], fountainPool = [], fxPool = {}, partPoints, sparkPoints;
  var curStage = '', camFocus = { x: 0, y: 0, init: false };
  var overlay = document.createElement('canvas'); overlay.id = 'sv3dOverlay';
  document.body.appendChild(overlay);
  var octx = overlay.getContext('2d');

  var ENEMY_COL = { mouse:'#5a4a72', bat:'#3d2b5c', slime:'#4be07a', slimeS:'#7be495', shroom:'#c95d7a', ghost:'#e88a3c',
    crab:'#e06426', jelly:'#ff9de2', shell:'#b98a52', kappa:'#3f9e63', lantern:'#ffb37c', crow:'#23233d', magma:'#ff5d3d',
    golem:'#7d7060', imp:'#c22f4e', snowman:'#eef4fb', icefox:'#a8d8ff', penguin:'#2b3a55', wraith:'#b7a6ff', meteor:'#8a6a52',
    starbit:'#ffd94d', tenbit:'#fff3c9', bee:'#f2c53d', ameba:'#3ed6a5', amebaS:'#7dffce', frog:'#4a9e4d', armor:'#5a6a42',
    miniboss:'#8a3a5c', boss:'#4a2e6e' };
  var FLY = { bat:34, crow:40, bee:30, ghost:22, jelly:26, wraith:30, starbit:36, tenbit:38, lantern:24 };
  var HOP = { slime:1, slimeS:1, frog:1, penguin:1, ameba:1, amebaS:1, mouse:1 };
  /* 翼インスタンスを持つ種（羽ばたき速度・翼の色・大きさ） */
  var WINGED = { bat:{ spd:52, col:'#6a4a9e', s:1.15 }, crow:{ spd:74, col:'#2c2c4a', s:1.2 },
    bee:{ spd:34, col:'#dff4ff', s:.72 }, imp:{ spd:58, col:'#7a2a4e', s:.8 },
    tenbit:{ spd:66, col:'#ffffff', s:1.0 }, devil2:{ spd:60, col:'#4a2a6e', s:1 } };
  /* モデル高さ（半径比）。HPバー・王冠の位置決め用 */
  var EHEIGHT = { mouse:1.5, bat:1.7, slime:1.45, slimeS:1.45, shroom:2.15, ghost:2.2, crab:1.25,
    jelly:1.9, shell:1.9, kappa:1.95, lantern:2.3, crow:1.6, magma:1.5, golem:2.5, imp:1.9,
    snowman:2.6, icefox:1.65, penguin:2.0, wraith:2.4, meteor:2.5, starbit:1.9, tenbit:1.9,
    bee:1.5, ameba:1.5, amebaS:1.5, frog:1.5, armor:1.8, miniboss:2.7, boss:2.9 };
  var PROJ_COL = { star:'#ffe94d', nova:'#d9b8ff', tshot:'#ffd94d', comet:'#ffb37c', hellorb:'#b06cff', feather:'#fffbe9',
    ofuda:'#fdfaff', ice:'#9fe8ff', leaf:'#4be07a', missile:'#d9f4ff', arrow:'#ffe9a8', fan:'#a8ecff', scythe:'#e6d5ff',
    bfly:'#ff9de2', fam:'#ffd9a0', mfall:'#ff9d5c', mine:'#565e80', turret:'#8a6cff', patch:'#ff7a2e', vortex:'#8a6cff',
    thorn:'#e58bb1', wave:'#7fd4ff' };
  function projFamily(t){
    if (t === 'patch' || t === 'vortex' || t === 'thorn' || t === 'wave') return 'disc';
    if (t === 'mine' || t === 'turret') return 'box';
    if (t === 'ice' || t === 'arrow' || t === 'missile' || t === 'feather') return 'cone';
    if (t === 'hellorb' || t === 'fam' || t === 'mfall' || t === 'comet') return 'sphere';
    return 'octa';
  }
  var colCache = {};
  function col(hex){
    if (!colCache[hex]) {
      var m = /^rgba?\((\d+),(\d+),(\d+)/.exec(hex || '');
      colCache[hex] = m ? new T.Color(+m[1] / 255, +m[2] / 255, +m[3] / 255) : new T.Color(hex);
    }
    return colCache[hex];
  }

  function makeInst(geo, mat, cap){
    var m = new T.InstancedMesh(geo, mat, cap);
    /* r128: setColorAt はその時点の count で色バッファを作るため、先に上限分を確保する */
    m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.instanceColor.setUsage(T.DynamicDrawUsage);
    m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(m); return m;
  }
  function stdMat(opts){ return new T.MeshStandardMaterial(Object.assign({ roughness:.62, metalness:.05, flatShading:true }, opts || {})); }
  function basicMat(opts){ return new T.MeshBasicMaterial(opts || {}); }
  /* 頂点カラー用マテリアル（マージ済みモデル全般。instanceColor は乗算ティント） */
  var vcMatCache = null, vcBasicCache = null;
  function vcMat(){ if (!vcMatCache) vcMatCache = new T.MeshStandardMaterial({ vertexColors:true, roughness:.58, metalness:.04, flatShading:true }); return vcMatCache; }
  function vcBasic(){ if (!vcBasicCache) vcBasicCache = new T.MeshBasicMaterial({ vertexColors:true }); return vcBasicCache; }

  /* ── 造形キット ──
     プリミティブを色付きで積み、頂点カラー付き1ジオメトリへマージする。
     1モデル=1ドローコール（InstancedMesh でも通常 Mesh でも同じ）にするための土台。
     座標系: 正面 +Z、上 +Y。敵モデルは「半径1・地面 y=0」に正規化して作る。 */
  function kit(){
    var parts = [];
    function push(geo, color, x, y, z, sx, sy, sz, rx, ry, rz){
      parts.push({ geo:geo, color:color, x:x || 0, y:y || 0, z:z || 0,
        sx:sx == null ? 1 : sx, sy:sy == null ? (sx == null ? 1 : sx) : sy, sz:sz == null ? (sx == null ? 1 : sx) : sz,
        rx:rx || 0, ry:ry || 0, rz:rz || 0 });
    }
    var k = {
      round:function(c,x,y,z,w,h,d){
        push(new T.SphereGeometry(1,20,14),c,x,y,z,w,h,d);return k;
      },
      curve:function(c,pts,r){
        const path=new T.CatmullRomCurve3(pts.map(v=>new T.Vector3(...v)));
        push(new T.TubeGeometry(path,10,r,5,false),c,0,0,0);return k;
      },
      felt:function(c,y,scale,rings){
        const pos=[],idx=[],n=36,g=new T.BufferGeometry();
        rings.forEach(([r,h,offset],j)=>{
          for(let i=0;i<n;i++){
            const a=i*Math.PI*2/n;
            pos.push(Math.cos(a)*r+offset,h+.056*r*Math.sin(2*a-.7),Math.sin(a)*r);
            if(j>0){
              const b=j*n+i,d=j*n+(i+1)%n;
              idx.push(b-n,b,d,d,d-n,b-n);
            }
          }
        });
        g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
        g.computeVertexNormals();push(g,c,0,y,0,scale,scale,scale);return k;
      },
      sph:function(c,x,y,z,sx,sy,sz,rx,ry,rz){ push(new T.SphereGeometry(1,10,8),c,x,y,z,sx,sy,sz,rx,ry,rz); return k; },
      sphS:function(c,x,y,z,sx,sy,sz,rx,ry,rz){ push(new T.SphereGeometry(1,8,6),c,x,y,z,sx,sy,sz,rx,ry,rz); return k; },
      cone:function(c,x,y,z,sx,sy,sz,rx,ry,rz){ push(new T.ConeGeometry(1,1,9),c,x,y,z,sx,sy,sz,rx,ry,rz); return k; },
      cone6:function(c,x,y,z,sx,sy,sz,rx,ry,rz){ push(new T.ConeGeometry(1,1,6),c,x,y,z,sx,sy,sz,rx,ry,rz); return k; },
      box:function(c,x,y,z,sx,sy,sz,rx,ry,rz){ push(new T.BoxGeometry(1,1,1),c,x,y,z,sx,sy,sz,rx,ry,rz); return k; },
      cyl:function(c,x,y,z,sx,sy,sz,rx,ry,rz){ push(new T.CylinderGeometry(1,1,1,9),c,x,y,z,sx,sy,sz,rx,ry,rz); return k; },
      cylT:function(c,x,y,z,rt,rb,h,rx,ry,rz){ push(new T.CylinderGeometry(rt,rb,h,11),c,x,y,z,1,1,1,rx,ry,rz); return k; },
      torus:function(c,x,y,z,r,tube,rx,ry,rz,arc){ push(new T.TorusGeometry(r,tube,6,14,arc || TAU),c,x,y,z,1,1,1,rx,ry,rz); return k; },
      octa:function(c,x,y,z,sx,sy,sz,rx,ry,rz){ push(new T.OctahedronGeometry(1),c,x,y,z,sx,sy,sz,rx,ry,rz); return k; },
      dode:function(c,x,y,z,sx,sy,sz,rx,ry,rz){ push(new T.DodecahedronGeometry(1),c,x,y,z,sx,sy,sz,rx,ry,rz); return k; },
      /* 平面ポリゴン（翼・ヒレ・葉）。pts は [x,y,z] の列、扇状に張る */
      fan:function(c,pts){
        var pos = [];
        for (var i = 1; i < pts.length - 1; i++) {
          pos.push(pts[0][0],pts[0][1],pts[0][2], pts[i][0],pts[i][1],pts[i][2], pts[i+1][0],pts[i+1][1],pts[i+1][2]);
        }
        var g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        push(g, c, 0, 0, 0, 1, 1, 1, 0, 0, 0); return k;
      },
      // Keep the shared vertices of curved surfaces on player models. Other
      // geometry consumers (including instanced enemies) keep their prior layout.
      iris:function(c,x,y,z,w,h,d){
        const lens=new T.SphereGeometry(1,22,16);
        const color=[],p=lens.attributes.position,base=col(c);
        const shade=new T.Color('#261833'),light=new T.Color('#fff1bc');
        for(let i=0;i<p.count;i++){
          const dy=p.getY(i),t=base.clone();
          t.lerp(shade,Math.min(1,Math.max(0,.44+dy*.92)));
          t.lerp(light,Math.max(0,-dy-.36)*.82);
          t.lerp(shade,Math.max(0,.58-p.getZ(i))*1.16);
          color.push(t.r,t.g,t.b);
        }
        lens.setAttribute('color',new T.Float32BufferAttribute(color,3));
        push(lens,c,x,y,z,w,h,d);return k;
      },
      build:function(indexed=false){
        const indices=[];
        var posA = [], norA = [], colA = [], m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler();
        parts.forEach(function(p){
          var g = !indexed && p.geo.index ? p.geo.toNonIndexed() : p.geo;
          if(indexed){
            const offset=posA.length/3,src=g.index;
            const n=src?src.count:g.attributes.position.count;
            for(let j=0;j<n;j++)indices.push(offset+(src?src.getX(j):j));
          }
          e.set(p.rx, p.ry, p.rz); q.setFromEuler(e);
          m4.compose(new T.Vector3(p.x, p.y, p.z), q, new T.Vector3(p.sx, p.sy, p.sz));
          g.applyMatrix4(m4);
          var pa = g.attributes.position, na = g.attributes.normal, cc = col(p.color);
          for (var i = 0; i < pa.count; i++) {
            posA.push(pa.getX(i), pa.getY(i), pa.getZ(i));
            norA.push(na.getX(i), na.getY(i), na.getZ(i));
            const colors=g.attributes.color;
            if(colors)colA.push(colors.getX(i),colors.getY(i),colors.getZ(i));
            else colA.push(cc.r, cc.g, cc.b);
          }
          if (g !== p.geo) g.dispose();
          p.geo.dispose();
        });
        var out = new T.BufferGeometry();
        out.setAttribute('position', new T.Float32BufferAttribute(posA, 3));
        out.setAttribute('normal', new T.Float32BufferAttribute(norA, 3));
        out.setAttribute('color', new T.Float32BufferAttribute(colA, 3));
        if(indexed)out.setIndex(indices);
        return out;
      }
    };
    return k;
  }
  /* 両目（白目＋瞳＋ハイライト）。正面 +Z 前提 */
  function kitEyes(k, x, y, z, s, iris, angry){
    [-1, 1].forEach(function(sd){
      k.sphS('#ffffff', sd * x, y, z, s, s * 1.18, s * .55);
      k.sphS(iris || '#241a33', sd*x, y-s*.06, z+s*.42, s*.77, s*.94, s*.35);
      k.sphS('#1a102e',sd*x, y+s*.05,z+s*.65, s*.48,s*.62,s*.21);
      k.sphS('#fffbe6',sd*x-s*.27,y+s*.39,z+s*.8,s*.24,s*.24,s*.13);
      k.octa('#b3edff',sd*x+s*.24,y-s*.38,z+s*.77,s*.13,s*.18,s*.12);
      if (angry) k.box('#241a33', sd * x, y + s * 1.12, z + s * .3, s * 1.5, s * .34, s * .3, 0, 0, sd * -.5);
    });
  }
  function kitFeet(k, c, x, z, s){
    k.sphS(c, -x, s * .42, z, s * .95, s * .48, s * 1.35);
    k.sphS(c,  x, s * .42, z, s * .95, s * .48, s * 1.35);
  }

  /* ── 敵モデル（種ごと専用造形・半径1正規化） ── */
  function enemyGeo(type){
    var k = kit(), C = ENEMY_COL[type] || '#8a6cff';
    switch (type) {
    case 'mouse': /* かげねずみ: 丸耳・長い尻尾・前歯 */
      k.sph(C, 0, .62, -.08, .82, .68, .95);
      k.sph('#8a76a8', 0, .5, .32, .55, .48, .55);
      k.cone('#6a5688', 0, .66, .78, .34, .62, .34, 1.35);
      k.sphS('#ff9db8', 0, .62, 1.08, .11, .1, .1);
      k.box('#ffffff', 0, .44, .98, .14, .18, .06);
      [-1,1].forEach(function(s){
        k.sphS(C, s * .48, 1.22, .18, .34, .36, .14);
        k.sphS('#e58bb1', s * .48, 1.22, .3, .2, .22, .07);
        k.cyl('#d8cfe8', s * .62, .6, .92, .016, .55, .016, 0, 0, s * 1.35);
      });
      kitEyes(k, .3, .88, .72, .13, '#ff5c8a');
      for (var i = 0; i < 5; i++) k.sphS('#e58bb1', Math.sin(i * .7) * .28, .3 + i * .16, -.92 - i * .17, .09 - i * .012, .09 - i * .012, .16);
      kitFeet(k, '#4a3a63', .42, .5, .3);
      break;
    case 'bat': /* よるコウモリ: 大耳・牙（翼は別インスタンス） */
      k.sph(C, 0, .78, 0, .72, .78, .66);
      k.sph('#5c4480', 0, .58, .34, .46, .5, .4);
      [-1,1].forEach(function(s){
        k.cone(C, s * .42, 1.62, 0, .26, .78, .26, 0, 0, s * -.22);
        k.cone('#b06cff', s * .42, 1.56, .1, .14, .5, .12, 0, 0, s * -.22);
        k.cone('#ffffff', s * .16, .62, .66, .07, .2, .07, Math.PI);
        k.sphS('#4a3570', s * .3, .14, .3, .16, .12, .24);
      });
      kitEyes(k, .27, 1.02, .56, .15, '#ffd94d');
      k.torus('#3d2b5c', 0, .78, .6, .2, .05, .5, 0, 0, Math.PI);
      break;
    case 'slime': case 'slimeS': case 'magma': case 'ameba': case 'amebaS': {
      var core = type === 'magma' ? '#ffd94d' : (type.indexOf('ameba') === 0 ? '#b8ffe0' : '#d8ffb0');
      var dark = type === 'magma' ? '#8f2a1a' : (type.indexOf('ameba') === 0 ? '#1e8a68' : '#2e9e52');
      k.sph(C, 0, .62, 0, .95, .78, .9);
      k.sph(core, 0, .52, .18, .5, .42, .46);
      k.sphS('#ffffff', -.38, 1.08, .52, .2, .13, .1, -.5, 0, .5);
      k.sphS(C, .3, 1.32, -.1, .2, .24, .2);
      k.sphS(C, -.14, 1.42, .16, .13, .17, .13);
      if (type === 'magma') {
        k.dode('#5c1a10', -.55, .95, .45, .3, .24, .24, .4, .6);
        k.dode('#5c1a10', .58, .7, .4, .26, .3, .22, .2, 1.1);
        k.dode('#3d1008', .1, 1.28, -.3, .34, .22, .3, .7, .3);
        k.cone('#ffb37c', 0, 1.52, 0, .18, .42, .18);
      }
      if (type.indexOf('ameba') === 0) {
        k.sphS(C, -.85, .5, .2, .34, .3, .3); k.sphS(C, .88, .42, -.15, .3, .26, .28);
        k.sphS(core, .45, .95, .55, .14, .14, .1); k.sphS(core, -.5, .8, .6, .11, .11, .09);
      }
      kitEyes(k, .32, .82, .78, .14, dark);
      k.torus(dark, 0, .52, .86, .16, .045, .35, 0, Math.PI, Math.PI);
      break; }
    case 'shroom': /* どくキノコ: 斑点傘・怒り顔 */
      k.cylT('#f2e2c8', 0, .55, 0, .42, .58, 1.05);
      k.sph('#e8d3ae', 0, .34, .3, .4, .36, .3);
      k.sph(C, 0, 1.42, 0, 1.05, .62, 1.0);
      k.cyl('#a83a5c', 0, 1.18, 0, .98, .16, .94);
      [[-.5,1.78,.3,.2],[.42,1.86,-.15,.24],[.05,1.98,.42,.17],[-.72,1.5,-.3,.15],[.78,1.52,.28,.14]].forEach(function(p){
        k.sphS('#fff3e0', p[0], p[1], p[2], p[3], p[3] * .5, p[3]);
      });
      kitEyes(k, .26, .78, .46, .13, '#7a1f3d', true);
      k.torus('#7a1f3d', 0, .42, .55, .13, .04, .4, 0, 0, Math.PI);
      [-1,1].forEach(function(s){ k.sphS('#f2e2c8', s * .62, .62, .15, .17, .3, .17, 0, 0, s * .5); });
      kitFeet(k, '#c9a878', .34, .3, .3);
      break;
    case 'ghost': /* かぼちゃゴースト: 南瓜頭＋裾の波 */
      k.cylT('#f4f0ff', 0, .72, 0, .72, .98, 1.45);
      for (var gi = 0; gi < 7; gi++) {
        var ga = gi / 7 * TAU;
        k.cone('#e2dcf5', Math.cos(ga) * .82, .16, Math.sin(ga) * .82, .24, .42, .24, Math.PI);
      }
      k.sph('#e88a3c', 0, 1.78, 0, .62, .56, .58);
      k.cyl('#3f7a3a', 0, 2.32, 0, .1, .26, .1, 0, 0, .25);
      [-1,1].forEach(function(s){
        k.cone('#3d2b1a', s * .26, 1.92, .5, .15, .24, .08, Math.PI, 0, s * .3);
        k.sphS('#f4f0ff', s * .88, 1.05, .25, .2, .34, .2, 0, 0, s * -.7);
      });
      k.box('#3d2b1a', 0, 1.56, .55, .5, .16, .08);
      k.box('#ffd94d', -.14, 1.56, .6, .1, .12, .04); k.box('#ffd94d', .16, 1.56, .6, .1, .12, .04);
      break;
    case 'crab': /* よこあるきガニ: 大鋏・眼柄・脚 */
      k.sph(C, 0, .58, 0, 1.0, .55, .78);
      k.sph('#f08a4a', 0, .72, .3, .7, .4, .5);
      [-1,1].forEach(function(s){
        k.cyl('#c24e1e', s * .3, 1.05, .55, .06, .42, .06, -.3, 0, s * -.25);
        k.sphS('#ffffff', s * .38, 1.28, .62, .15, .17, .12);
        k.sphS('#241a33', s * .38, 1.3, .73, .08, .1, .05);
        k.sph(C, s * 1.02, .78, .62, .4, .44, .36);
        k.cone('#f08a4a', s * 1.14, 1.22, .68, .2, .52, .2, 0, 0, s * -.35);
        k.cone('#f08a4a', s * .9, 1.18, .72, .15, .42, .15, 0, 0, s * .3);
        for (var li = 0; li < 3; li++)
          k.cyl('#c24e1e', s * (1.0 + li * .06), .3, -.15 - li * .34, .07, .85, .07, .5 + li * .35, 0, s * 1.15);
      });
      k.torus('#8f3410', 0, .5, .74, .18, .05, .4, 0, Math.PI, Math.PI);
      break;
    case 'jelly': /* うみクラゲ: 傘＋触手 */
      k.sph(C, 0, 1.15, 0, .92, .78, .88);
      k.sph('#ffc7ec', 0, 1.32, .2, .55, .45, .5);
      k.cyl('#e87ac2', 0, .82, 0, .88, .2, .84);
      for (var ji = 0; ji < 8; ji++) {
        var ja = ji / 8 * TAU, jx = Math.cos(ja) * .62, jz = Math.sin(ja) * .62;
        k.cyl('#ff9de2', jx, .42, jz, .07, .85, .07, Math.sin(ja) * .22, 0, -Math.cos(ja) * .22);
        k.sphS('#ffc7ec', jx * 1.12, .04, jz * 1.12, .1, .12, .1);
      }
      kitEyes(k, .3, 1.22, .8, .13, '#8a2a6e');
      k.sphS('#ff7ac2', -.52, 1.02, .68, .14, .09, .07); k.sphS('#ff7ac2', .52, 1.02, .68, .14, .09, .07);
      break;
    case 'shell': /* おおヤドカリ: 螺旋貝＋鋏 */
      k.sph('#8a5a3a', 0, .5, .35, .62, .5, .6);
      k.sph(C, -.1, 1.05, -.35, .95, .9, .9);
      k.torus('#8a6238', -.1, 1.05, -.32, .62, .17, 0, .5, 0);
      k.torus('#d9b078', -.1, 1.05, -.3, .38, .14, 0, .5, 0);
      k.sphS('#6e4a26', -.1, 1.05, -.28, .24, .24, .2);
      [-1,1].forEach(function(s){
        k.cyl('#6e4a26', s * .26, .98, .72, .05, .36, .05, -.35, 0, s * -.2);
        k.sphS('#ffffff', s * .32, 1.18, .8, .13, .15, .1);
        k.sphS('#241a33', s * .32, 1.2, .9, .07, .09, .05);
        k.sph('#a06a3a', s * .72, .55, .72, .3, .34, .28);
        k.cone('#d9b078', s * .8, .92, .76, .14, .36, .14, 0, 0, s * -.3);
        for (var li2 = 0; li2 < 2; li2++)
          k.cyl('#6e4a26', s * .78, .26, .1 - li2 * .45, .06, .7, .06, .4 + li2 * .5, 0, s * 1.2);
      });
      break;
    case 'kappa': /* かっぱ: 皿・嘴・甲羅 */
      k.sph(C, 0, .72, 0, .68, .72, .6);
      k.sph('#c9e8b0', 0, .6, .38, .44, .52, .32);
      k.sph('#2e7a4a', 0, .85, -.42, .62, .66, .34);
      k.sph(C, 0, 1.58, .05, .52, .48, .48);
      k.cyl('#bfe8ff', 0, 2.02, .05, .4, .12, .4);
      k.cyl('#7fd4ff', 0, 2.06, .05, .3, .08, .3);
      k.cone('#e8b93c', 0, 1.5, .58, .2, .42, .16, 1.45);
      [-1,1].forEach(function(s){
        k.sphS(C, s * .78, .95, .2, .18, .36, .18, 0, 0, s * .55);
        k.sphS('#2e7a4a', s * .92, .62, .28, .2, .1, .24);
      });
      kitEyes(k, .24, 1.7, .46, .12, '#14402a');
      kitFeet(k, '#2e7a4a', .36, .35, .32);
      break;
    case 'lantern': /* ちょうちんオバケ: 提灯体・舌・取っ手 */
      k.sph(C, 0, 1.15, 0, .78, .95, .74);
      for (var li3 = -2; li3 <= 2; li3++)
        k.torus('#e8873c', 0, 1.15 + li3 * .34, 0, .8 - Math.abs(li3) * .13, .045, Math.PI / 2);
      k.cyl('#5c3a1e', 0, 2.14, 0, .34, .16, .34);
      k.cyl('#5c3a1e', 0, .16, 0, .3, .14, .3);
      k.torus('#8a5a2b', 0, 2.42, 0, .26, .05);
      kitEyes(k, .3, 1.42, .68, .15, '#7a2a10', true);
      k.box('#7a2a10', 0, 1.05, .72, .44, .2, .07);
      k.sph('#ff5c8a', 0, .72, .74, .17, .34, .09);
      [-1,1].forEach(function(s){ k.sphS(C, s * .86, 1.2, .1, .16, .3, .16, 0, 0, s * .8); });
      break;
    case 'crow': /* よるガラス: 嘴・尾羽（翼は別） */
      k.sph(C, 0, .82, 0, .66, .72, .85);
      k.sph('#3a3a5c', 0, .66, .38, .46, .5, .48);
      k.sph(C, 0, 1.42, .42, .44, .42, .44);
      k.cone('#e8b93c', 0, 1.36, .98, .17, .55, .17, 1.5);
      k.cone('#4a4a72', 0, 1.82, .3, .2, .42, .2, -.5);
      for (var ci = -1; ci <= 1; ci++)
        k.box('#1a1a2e', ci * .24, .52, -1.05, .3, .09, .85, .42, ci * .22);
      kitEyes(k, .24, 1.52, .78, .12, '#ff5c5c');
      [-1,1].forEach(function(s){ k.cyl('#e8b93c', s * .26, .16, .3, .045, .34, .045); });
      break;
    case 'golem': case 'meteor': {
      var rock = type === 'meteor' ? '#6e5138' : '#7d7060', rockD = type === 'meteor' ? '#4a3524' : '#57493a';
      var glow = type === 'meteor' ? '#ffb37c' : '#7df9ff';
      k.dode(rock, 0, .95, 0, .95, 1.0, .82, .2, .5);
      k.dode(rockD, 0, 2.02, .08, .56, .5, .52, .4, .9);
      k.box(rockD, 0, 1.82, .48, .72, .2, .2);
      [-1,1].forEach(function(s){
        k.dode(rock, s * 1.12, 1.25, .05, .42, .85, .42, .3, s * .4);
        k.dode(rockD, s * 1.22, .42, .18, .46, .42, .46, .6, .2);
        k.dode(rock, s * .52, .3, .22, .42, .34, .5, .1, s * .7);
        k.sphS(glow, s * .24, 2.05, .54, .11, .13, .07);
        k.cone6(rockD, s * .62, 2.28, -.1, .2, .55, .2, 0, 0, s * -.35);
      });
      k.octa(glow, 0, 1.15, .78, .2, .3, .12);
      if (type === 'meteor') {
        k.cone('#ff8a3d', -.5, 2.35, -.35, .2, .6, .2, -.5, 0, .4);
        k.cone('#ffd94d', .42, 2.3, -.4, .15, .5, .15, -.6, 0, -.3);
        k.dode('#8a6a52', -.85, 1.85, -.3, .3, .3, .3, .8, .4);
      } else {
        k.sphS('#4a7a52', -.55, 1.72, .3, .3, .16, .26);
        k.sphS('#5c9e63', .6, 1.5, -.35, .26, .14, .22);
      }
      break; }
    case 'imp': /* こあくま: 角・尻尾・三叉槍（翼は別） */
      k.sph(C, 0, .68, 0, .62, .66, .56);
      k.sph('#e88aa0', 0, .56, .34, .4, .46, .3);
      k.sph(C, 0, 1.42, .05, .52, .48, .48);
      [-1,1].forEach(function(s){
        k.cone('#f2e2c8', s * .42, 1.92, 0, .15, .52, .15, 0, 0, s * -.45);
        k.cone(C, s * .58, 1.42, 0, .16, .42, .1, 0, 0, s * -1.25);
        k.sphS(C, s * .7, .88, .25, .16, .32, .16, 0, 0, s * .6);
      });
      kitEyes(k, .24, 1.5, .48, .13, '#ffd94d', true);
      k.cone('#ffffff', -.14, 1.22, .52, .06, .18, .06, Math.PI);
      k.cone('#ffffff', .14, 1.22, .52, .06, .18, .06, Math.PI);
      for (var ti = 0; ti < 4; ti++) k.sphS('#8f1f3d', Math.sin(ti * .8) * .3, .35 + ti * .15, -.55 - ti * .16, .08, .08, .13);
      k.cone('#8f1f3d', .32, 1.05, -1.15, .16, .34, .07, -.6);
      k.cyl('#5c3a1e', .82, 1.0, .35, .045, 1.7, .045, 0, 0, -.12);
      [-.14, 0, .14].forEach(function(dx){ k.cone('#d7e3f2', .92 + dx, 1.98, .35, .05, .34, .05); });
      kitFeet(k, '#8f1f3d', .34, .32, .28);
      break;
    case 'snowman': /* ゆきダルマ: 3段・マフラー・バケツ */
      k.sph(C, 0, .55, 0, .95, .62, .88);
      k.sph('#ffffff', 0, 1.32, 0, .68, .6, .62);
      k.sph(C, 0, 2.08, 0, .5, .48, .46);
      k.cyl('#c22f4e', 0, 1.72, 0, .52, .22, .5);
      k.box('#c22f4e', .48, 1.32, .42, .26, .62, .1, .15, 0, -.12);
      k.box('#ffd94d', .48, 1.02, .46, .26, .12, .1);
      k.cylT('#5a6a7a', 0, 2.62, 0, .4, .34, .44);
      k.cyl('#43525f', 0, 2.42, 0, .52, .09, .52);
      k.cone('#ff8a3d', 0, 2.04, .62, .11, .48, .11, 1.5);
      kitEyes(k, .2, 2.22, .42, .1, '#241a33');
      [-1,1].forEach(function(s){
        k.cyl('#6e4a26', s * .85, 1.5, .1, .05, .85, .05, 0, 0, s * 1.05);
        k.cyl('#6e4a26', s * 1.18, 1.78, .1, .035, .34, .035, 0, 0, s * .5);
      });
      k.sphS('#241a33', 0, 1.42, .6, .08, .08, .05);
      k.sphS('#241a33', 0, 1.18, .62, .08, .08, .05);
      break;
    case 'icefox': /* こおりキツネ: 尖耳・大尻尾・氷晶 */
      k.sph(C, 0, .62, -.05, .78, .64, .92);
      k.sph('#e8f6ff', 0, .5, .3, .52, .46, .55);
      k.sph(C, 0, 1.08, .55, .5, .46, .48);
      k.cone('#e8f6ff', 0, .96, 1.05, .24, .55, .22, 1.4);
      k.sphS('#2b3a55', 0, .92, 1.3, .09, .08, .08);
      [-1,1].forEach(function(s){
        k.cone(C, s * .34, 1.62, .45, .2, .62, .16, 0, 0, s * -.18);
        k.cone('#7fd4ff', s * .34, 1.56, .55, .1, .4, .08, 0, 0, s * -.18);
      });
      kitEyes(k, .24, 1.16, .96, .12, '#2b6ea8');
      for (var fi = 0; fi < 4; fi++)
        k.sph(C, Math.sin(fi * .55) * .22, .55 + fi * .3, -.85 - fi * .2, .34 - fi * .03, .4 - fi * .03, .34);
      k.sph('#ffffff', .16, 1.78, -1.55, .24, .3, .26);
      k.octa('#bfe9ff', -.5, 1.25, -.3, .14, .3, .14, .3, 0, .4);
      k.octa('#dff4ff', .45, 1.35, -.45, .11, .24, .11, -.2, 0, -.5);
      kitFeet(k, '#7fb6dd', .4, .5, .3);
      break;
    case 'penguin': /* たたかうペンギン: 白腹・鉢巻・フリッパー */
      k.sph(C, 0, .95, 0, .78, 1.0, .7);
      k.sph('#ffffff', 0, .82, .38, .55, .78, .42);
      k.cyl('#c22f4e', 0, 1.72, .05, .6, .2, .56);
      k.box('#c22f4e', -.62, 1.45, -.2, .16, .55, .07, .2, 0, .3);
      k.octa('#ffd94d', 0, 1.72, .62, .13, .16, .07);
      k.cone('#ff8a3d', 0, 1.38, .72, .17, .42, .15, 1.45);
      kitEyes(k, .27, 1.52, .58, .13, '#241a33', true);
      [-1,1].forEach(function(s){
        k.sph(C, s * .85, .95, .12, .2, .55, .34, 0, 0, s * .35);
        k.sph('#ff8a3d', s * .36, .1, .48, .3, .11, .42);
      });
      break;
    case 'wraith': /* ほしの亡霊: フード・星屑の裾 */
      k.cylT('#8a76c9', 0, .85, 0, .62, 1.0, 1.7);
      for (var wi = 0; wi < 7; wi++) {
        var wa = wi / 7 * TAU;
        k.cone('#6a55b0', Math.cos(wa) * .85, .18, Math.sin(wa) * .85, .24, .5, .24, Math.PI);
      }
      k.sph(C, 0, 1.95, 0, .58, .55, .54);
      k.sph('#241a3d', 0, 1.92, .3, .44, .44, .36);
      k.cone('#6a55b0', 0, 2.52, -.12, .44, .8, .44, -.35);
      [-1,1].forEach(function(s){
        k.sphS('#7df9ff', s * .2, 2.0, .62, .1, .14, .06);
        k.sphS('#8a76c9', s * .82, 1.25, .3, .17, .36, .17, 0, 0, s * -.65);
        k.octa('#ffd94d', s * .95, .92, .42, .11, .16, .11);
      });
      k.octa('#ffe94d', 0, 1.28, .72, .16, .24, .1);
      k.octa('#c9a6ff', -.55, .55, .55, .1, .15, .1);
      k.octa('#c9a6ff', .6, .7, .4, .09, .13, .09);
      break;
    case 'starbit': case 'tenbit': {
      var starC = type === 'tenbit' ? '#fff3c9' : '#ffd94d', starD = type === 'tenbit' ? '#e8b93c' : '#e89a1e';
      k.octa(starC, 0, .95, 0, .85, 1.0, .8);
      k.octa('#ffffff', 0, .95, .3, .45, .55, .4);
      for (var si2 = 0; si2 < 5; si2++) {
        var sa = si2 / 5 * TAU + .5;
        k.cone6(starD, Math.cos(sa) * .78, .95 + Math.sin(sa) * .78, -.08, .2, .55, .2, 0, 0, sa - Math.PI / 2);
      }
      kitEyes(k, .26, 1.05, .66, .13, '#8a5a10');
      k.torus('#8a5a10', 0, .76, .72, .14, .04, .35, 0, Math.PI, Math.PI);
      if (type === 'tenbit') {
        k.torus('#ffd94d', 0, 2.05, 0, .42, .07, Math.PI / 2.3);
        k.sphS('#ff9db8', -.5, .88, .6, .13, .09, .07); k.sphS('#ff9db8', .5, .88, .6, .13, .09, .07);
      }
      break; }
    case 'bee': /* かぜハチ: 縞・針（翼は別） */
      k.sph(C, 0, .72, 0, .72, .66, .88);
      k.torus('#3d2b1a', 0, .72, -.18, .7, .13);
      k.torus('#3d2b1a', 0, .72, -.58, .56, .12);
      k.sph('#ffe9a8', 0, .6, .42, .5, .46, .44);
      k.cone('#3d2b1a', 0, .72, -1.15, .16, .5, .16, -1.5);
      [-1,1].forEach(function(s){
        k.cyl('#3d2b1a', s * .24, 1.32, .55, .035, .42, .035, -.5, 0, s * -.4);
        k.sphS('#ffd94d', s * .4, 1.52, .68, .09, .09, .09);
      });
      kitEyes(k, .27, .88, .78, .14, '#3d2b1a');
      k.sphS('#ff9db8', -.48, .66, .7, .12, .08, .06); k.sphS('#ff9db8', .48, .66, .7, .12, .08, .06);
      break;
    case 'frog': /* どくガエル: 目玉・頬袋・毒斑 */
      k.sph(C, 0, .58, 0, .92, .66, .85);
      k.sph('#c9e8a0', 0, .42, .35, .58, .42, .5);
      [-1,1].forEach(function(s){
        k.sphS(C, s * .42, 1.18, .42, .24, .24, .22);
        k.sphS('#ffffff', s * .42, 1.24, .56, .17, .18, .12);
        k.sphS('#241a33', s * .42, 1.26, .68, .09, .11, .06);
        k.sph('#8ad65c', s * .68, .62, .55, .26, .24, .2);
        k.sph(C, s * .88, .38, -.35, .34, .3, .55);
        k.sph('#2e6e2e', s * .55, .14, .62, .3, .12, .4);
      });
      k.torus('#1e4a1e', 0, .62, .82, .34, .05, .3, 0, Math.PI, Math.PI);
      k.sphS('#7a3aa8', -.5, 1.05, -.3, .18, .12, .16);
      k.sphS('#7a3aa8', .35, 1.12, -.5, .14, .1, .13);
      k.sphS('#a86ae0', .05, 1.2, -.15, .11, .09, .1);
      break;
    case 'armor': /* よろいカブト: 甲羅・大角・脚 */
      k.sph(C, 0, .78, -.1, .95, .72, 1.0);
      k.sph('#7a8a52', 0, .95, -.28, .8, .55, .8);
      k.box('#3d4a26', 0, 1.08, -.28, .09, .3, 1.25);
      [-1,1].forEach(function(s){
        k.torus('#3d4a26', s * .45, .98, -.25, .5, .06, 0, s * .5, 0);
        for (var ai = 0; ai < 3; ai++)
          k.cyl('#2e3a1e', s * .95, .32, .45 - ai * .5, .07, .8, .07, .45 - ai * .4, 0, s * 1.2);
      });
      k.sph('#3d4a26', 0, .66, .78, .5, .44, .42);
      k.cone('#2e3a1e', 0, 1.35, 1.05, .14, 1.05, .14, .85);
      k.cone('#2e3a1e', 0, 1.78, 1.42, .11, .5, .11, -.5);
      k.cone('#2e3a1e', -.3, 1.5, 1.3, .08, .4, .08, -.4, 0, .55);
      k.cone('#2e3a1e', .3, 1.5, 1.3, .08, .4, .08, -.4, 0, -.55);
      kitEyes(k, .26, .82, 1.12, .12, '#ffd94d', true);
      break;
    case 'miniboss': case 'boss': {
      var boss = type === 'boss';
      var robe = boss ? '#4a2e6e' : '#8a3a5c', robeD = boss ? '#2e1a4a' : '#5c2440';
      var trim = boss ? '#ffd94d' : '#ffb3d9';
      k.cylT(robe, 0, .88, 0, .66, 1.02, 1.76);
      k.cyl(robeD, 0, .16, 0, 1.04, .3, .98);
      k.torus(trim, 0, .34, 0, .98, .07, Math.PI / 2);
      k.sph(robe, 0, 1.62, 0, .74, .62, .66);
      k.sph('#f2d8c8', 0, 2.28, .14, .58, .56, .54);
      k.cone(robeD, 0, 2.72, -.26, .52, .88, .52, -.38);
      k.cyl(trim, 0, 2.56, .04, .54, .15, .52);
      [-1,1].forEach(function(s){
        k.cone('#f2e2c8', s * .62, 2.72, .05, .17, .72, .17, 0, 0, s * -.55);
        k.sph(robe, s * .84, 1.56, .25, .27, .56, .27, 0, 0, s * .45);
        k.sphS('#f2d8c8', s * 1.04, 1.04, .42, .2, .22, .2);
        k.cone6(robeD, s * .78, 2.15, -.45, .24, .8, .24, -.4, 0, s * -.3);
        if (boss) {
          k.fan('#3a2160', [[s * .7, 2.1, -.4], [s * 1.85, 2.65, -.85], [s * 1.55, 1.7, -.95], [s * 1.15, 1.95, -.8], [s * .75, 1.35, -.55]]);
        }
      });
      if (boss) k.cone('#e8e2f2', 0, 1.92, .48, .36, .68, .26, Math.PI);
      kitEyes(k, .25, 2.36, .62, .14, boss ? '#ff5c8a' : '#7a1f3d', true);
      k.box('#7a2a3d', 0, 2.08, .64, .3, .1, .06);
      k.cone('#ffffff', -.1, 1.98, .66, .05, .16, .05, Math.PI);
      k.cone('#ffffff', .1, 1.98, .66, .05, .16, .05, Math.PI);
      k.octa(trim, 0, 1.62, .68, .2, .3, .12);
      k.torus(trim, 0, 1.88, .42, .4, .06, .7);
      if (boss) {
        for (var bi = 0; bi < 5; bi++) {
          var ba = (bi - 2) * .42;
          k.cone6('#ffd94d', Math.sin(ba) * .5, 3.18 + (2 - Math.abs(bi - 2)) * .1, Math.cos(ba) * .42 - .05, .13, .42, .13, 0, 0, -ba * .5);
        }
        k.octa('#ff5c8a', 0, 3.32, .42, .14, .2, .1);
      } else {
        k.sphS('#ffb3d9', -.42, 2.22, .52, .14, .09, .07);
        k.sphS('#ffb3d9', .42, 2.22, .52, .14, .09, .07);
      }
      break; }
    default:
      k.sph(C, 0, .9, 0, .95, .9, .9);
      kitEyes(k, .32, 1.05, .82, .14, '#241a33');
    }
    return k.build();
  }
  /* 翼（+X方向へ伸びる。左翼は scale.x 負で鏡像） */
  function wingGeo(){
    var k = kit();
    k.fan('#ffffff', [[0,0,.34],[1.35,.22,-.28],[1.02,-.04,-.62],[.62,.02,-.5],[.3,-.04,-.66],[0,0,-.34]]);
    k.fan('#cfc8e8', [[0,-.02,.3],[.95,.1,-.2],[.7,-.06,-.5],[.3,-.05,-.58],[0,-.02,-.3]]);
    k.cyl('#8a82b8', .62, .1, .02, .05, 1.35, .05, 0, .42, 1.32);
    k.cone('#8a82b8', 1.32, .24, -.3, .07, .3, .07, 0, 0, -1.1);
    return k.build();
  }
  /* エリート王冠 */
  function crownGeo(){
    var k = kit();
    k.cyl('#ffd94d', 0, 0, 0, .52, .3, .52);
    k.torus('#e89a1e', 0, -.14, 0, .52, .07, Math.PI / 2);
    for (var i = 0; i < 6; i++) {
      var a = i / 6 * TAU;
      k.cone6('#ffe94d', Math.cos(a) * .44, .34, Math.sin(a) * .44, .13, .44, .13);
    }
    k.octa('#ff5c8a', 0, .02, .54, .13, .18, .08);
    k.octa('#7df9ff', .5, .02, .16, .1, .14, .07);
    k.octa('#7df9ff', -.5, .02, .16, .1, .14, .07);
    return k.build();
  }
  /* ジェム（縦長クリスタル＋暗い輪郭帯＋白い先端。白基調で instanceColor が色を決める。
     背景の石・キノコと見分けられるよう、丸い塊ではなく尖ったシルエットにする） */
  function gemGeo(){
    var k = kit();
    k.octa('#ffffff', 0, 0, 0, .78, 1.38, .78);
    k.octa('#ffffff', 0, 1.02, 0, .3, .58, .3);
    k.torus('#241a3d', 0, -.05, 0, .74, .1, Math.PI / 2);
    return k.build();
  }

  /* Each conifer is one indexed mesh. The tiers break into drooping sprays;
     the undersides stay dark on stages lit from below. */
  function moonFir(){
    const pine=kit();
    pine.cylT('#795347',0,.42,0,.026,.073,.89);
    for(let row=0;row<6;row++){
      const h=.16+row*.145,r=.38-row*.051,n=9-Math.floor(row/2);
      for(let i=0;i<n;i++){
        const a=i*TAU/n+row*2.27,d=r*(.8+.36*hash2(row,i)),da=3.9/n;
        const tip=[Math.cos(a)*d,h+hash2(i+73,row)*.076,Math.sin(a)*d];
        const ridge=[tip[0]*.58,h+.102,tip[2]*.58];
        const light=['#27615b','#237262','#2e8366','#589556','#7fa95e','#a4bf7d'][row];
        for(const side of [-1,1]){
          const edge=[Math.cos(a+da*side)*d*.75,h+.048,Math.sin(a+da*side)*d*.75];
          pine.fan(row>2?'#286450':'#144747',[[0,h+.29,0],edge,ridge]);
          pine.fan(side===1?light:'#34775f',[ridge,edge,tip]);
          pine.fan(light,[edge,tip,[(edge[0]+tip[0])*.64,h-.025,(edge[2]+tip[2])*.64]]);
        }
      }
    }
    return pine.build(true);
  }
  /* One tuft contains curled blades and star-shaped wildflowers. Keeping
     low flowers below the player silhouette distinguishes them from gems. */
  function moorGrass(){
    const clump=kit();
    for(let i=0;i<19;i++){
      const a=i*2.39996,x=Math.cos(a),z=Math.sin(a),r=hash2(i,4)*20;
      const h=4+hash2(i+7,9)*8,w=.83+hash2(i,5)*.77;
      const base=[x*r,0,z*r],tip=[x*(r+9),h,z*(r+9)];
      const l=[x*(r+3)-z*w,h*.67,z*(r+3)+x*w],b=[x*(r+3)+z*w,h*.67,z*(r+3)-x*w];
      clump.fan('#244e50',[base,l,b]);
      clump.fan(i%4?'#448457':'#92af68',[tip,b,l]);
      if(i>=3)continue;
      const c=[x*r,h+2,z*r];
      clump.fan('#31643e',[base,c,[base[0]+1,0,base[2]]]);
      for(let j=0;j<5;j++){
        const p=j*TAU/5,v=(d,r)=>[c[0]+Math.cos(p+d)*r,c[1]+.23*r,c[2]+Math.sin(p+d)*r];
        clump.fan(i?'#db97be':'#e4ddaf',[c,v(-.58,1.42),v(0,2.76),v(.58,1.42)]);
      }
    }
    return clump.build(true);
  }
  function groundTexture(pal){
    var c = document.createElement('canvas'); c.width = c.height = 512;
    var g = c.getContext('2d'), i, x, y;
    const moonlit=pal.sky==='moon'&&pal.deco==='grass';
    g.fillStyle = moonlit?'#23463e':pal.bot; g.fillRect(0, 0, 512, 512);
    if(moonlit){
      // Bake moonlight and moss at two scales. Wrap every patch at both seams.
      for(let j=0;j<85;j++){
        const radius=8+hash2(j,123)*83;
        const cx=hash2(j,65)*512,cy=hash2(j,85)*512;
        for(const dx of [-512,0,512])for(const dy of [-512,0,512]){
          const x=cx+dx,y=cy+dy;
          if(x+radius<0||y+radius<0||x-radius>512||y-radius>512)continue;
          const spot=g.createRadialGradient(x,y,0,x,y,radius);
          spot.addColorStop(0,j%3?'rgba(5,19,48,.73)':'rgba(123,157,95,.46)');
          spot.addColorStop(1,j%3?'rgba(5,19,48,0)':'rgba(123,157,95,0)');
          g.fillStyle=spot;g.fillRect(x-radius,y-radius,2*radius,2*radius);
        }
      }
    }
    /* 大きな色ムラ（タイル境界をまたいで描いて継ぎ目を消す） */
    for (i = 0; i < 46; i++) {
      x = hash2(i, 3) * 512; y = hash2(i, 5) * 512;
      var r = 46 + hash2(i, 9) * 120;
      g.fillStyle = i % 3 === 0 ? pal.mid : pal.decoCol;
      g.globalAlpha = moonlit?.05:.1 + hash2(i, 11) * .14;
      [-512, 0, 512].forEach(function(ox){ [-512, 0, 512].forEach(function(oy){
        g.beginPath(); g.ellipse(x + ox, y + oy, r, r * .62, hash2(i, 17) * 3, 0, TAU); g.fill();
      }); });
    }
    /* 草の筆致・砂粒・雪のきらめき等の細部 */
    g.lineCap = 'round';
    for (i = 0; i < (moonlit?3072:1050); i++) {
      x = hash2(i, 23) * 512; y = hash2(i, 29) * 512;
      var kind = i % (moonlit?53:17);
      if (kind === 0) { /* 花（ジェムと紛れないよう小さく薄く） */
        g.globalAlpha = .24; g.fillStyle = i % 34 === 0 ? pal.flower1 : pal.flower2;
        for (var pi = 0; pi < 5; pi++) {
          g.beginPath(); g.arc(x + Math.cos(pi / 5 * TAU) * 2.2, y + Math.sin(pi / 5 * TAU) * 2.2, 1.5, 0, TAU); g.fill();
        }
        g.fillStyle = '#fff3c9'; g.beginPath(); g.arc(x, y, 1.1, 0, TAU); g.fill();
      } else if (kind < 4) { /* 小石・きらめき */
        g.globalAlpha = .04 + hash2(i, 31) * .07; g.fillStyle = pal.flower2;
        g.beginPath(); g.arc(x, y, .8 + hash2(i, 37) * 1.1, 0, TAU); g.fill();
      } else { /* 草・地面の流れ */
        g.globalAlpha = .2 + hash2(i, 41) * .3; g.strokeStyle = pal.decoCol;
        g.lineWidth = (moonlit?.72:1.6) + hash2(i, 43) * 1.6;
        var a = hash2(i, 47) * TAU, l = 5 + hash2(i, 53) * 9;
        if(moonlit){
          g.strokeStyle=i%4?'#11373b':'#748b54';
          a=.71+.97*Math.sin((x+y)*TAU/128)+a*.16;
          l*=.74;
        }
        g.beginPath(); g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * l * .5, y + Math.sin(a) * l * .5 - 2.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    if (pal.aurora) {
      // Seamless luminous bands reflected in the ice, baked once per stage.
      g.globalCompositeOperation = 'screen';
      for (let k = 0; k < 3; k++) {
        g.strokeStyle = ['#38ffce','#51cfff','#c28bff'][k];
        for (let line = 0; line < 15; line++) {
          g.globalAlpha = .14 * (1 - line / 15);
          g.lineWidth = line ? 2.5 : 5;
          g.beginPath();
          for (let u = 0; u <= 512; u += 2) {
            const a = u / 512 * TAU;
            const v = 114 + 135 * k + 38 * Math.sin(a + k) + 15 * Math.cos(3 * a) - line * (2 + Math.sin(2 * a));
            g.lineTo(u, v);
          }
          g.stroke();
        }
      }
    }
    var tex = new T.CanvasTexture(c); tex.colorSpace=T.SRGBColorSpace;
    tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(14, 14);
    tex.anisotropy = 4;
    return tex;
  }

  var softShadowTex = null;
  function shadowTexture(){
    if (softShadowTex) return softShadowTex;
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(64, 64, 6, 64, 64, 62);
    gr.addColorStop(0, 'rgba(0,0,0,.8)'); gr.addColorStop(.5, 'rgba(0,0,0,.34)'); gr.addColorStop(.82, 'rgba(0,0,0,.1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    softShadowTex = new T.CanvasTexture(c);
    return softShadowTex;
  }
  function buildPlayerView(){
    var root = new T.Group(), inner = new T.Group(); root.add(inner);
    var shadow = new T.Mesh(new T.PlaneGeometry(52, 52),
      basicMat({ map:shadowTexture(), transparent:true, opacity:.5, depthWrite:false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = .7; root.add(shadow);
    /* 足元の魔法陣リング（外輪＋ルーン石） */
    var ringG = new T.Group(); ringG.position.y = 1.1; root.add(ringG);
    var ring = new T.Mesh(new T.RingGeometry(21, 24.5, 40), basicMat({ color:0xffd94d, transparent:true, opacity:.75, depthWrite:false, side:T.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ringG.add(ring);
    var ring2 = new T.Mesh(new T.RingGeometry(16.5, 17.6, 40), basicMat({ color:0xffffff, transparent:true, opacity:.4, depthWrite:false, side:T.DoubleSide }));
    ring2.rotation.x = -Math.PI / 2; ringG.add(ring2);
    var rk = kit();
    for (var i = 0; i < 8; i++) {
      var a = i / 8 * TAU;
      const x=Math.cos(a),z=Math.sin(a);
      rk.octa('#fff7cd',x*27.6,0,z*27.6, i%2?2.5:4,.8,1.55,0,-a);
      rk.octa('#fff8de',x*27.6,0,z*27.6,.95,.85,2.6,0,-a);
      for(let j=1;j<=3;j++){
        const u=a+j*TAU/32;
        rk.octa('#93edff',Math.cos(u)*26,.1,Math.sin(u)*26,.66,.6,.66);
      }
    }
    var runes = new T.Mesh(rk.build(),basicMat({vertexColors:true,transparent:true,
      blending:T.AdditiveBlending,opacity:.92,depthWrite:false}));
    ringG.add(runes);
    scene.add(root);
    return { root:root, inner:inner, ring:ring, ringG:ringG, charKey:'', wandStar:null, wandGlow:null, anim:{}, orbitPool:[] };
  }
  let fabric;
  function fillPlayerView(v, p){
    var ch = CHARS[p.char] || CHARS.nowa;
    var key = p.char + (isAwakened(p.char) ? '|aw' : '');
    if (v.charKey === key) return;
    v.charKey = key;
    if(!fabric)fabric=new T.MeshStandardMaterial({vertexColors:true,roughness:.64,metalness:.02});
    v.inner.traverse(n=>{
      if(!n.isMesh)return;
      n.geometry.dispose();
      if(n.material!==fabric&&n.material!==vcBasicCache&&n.material!==vcMatCache)n.material.dispose();
    });
    v.inner.clear();
    v.wandStar=null;v.wandGlow=null;
    var awakened = isAwakened(p.char);
    var human = ch.human, skin = '#ffd9c2', hair = '#1c1c26';
    var iris = ch.eye || ch.band || '#ffd94d';
    var anim = {}; v.anim = anim;
    function mesh(k, parent, mat){
      var m = new T.Mesh(k.build(true), mat || fabric);
      (parent || v.inner).add(m); return m;
    }
    function group(x, y, z, parent){
      var g = new T.Group(); g.position.set(x, y, z); (parent || v.inner).add(g); return g;
    }
    /* ── 静止部（マント・衣装・頭・帽子）を1メッシュへ ── */
    var k = kit();
    /* マント（2枚重ね＋襟） */
    k.cylT(ch.cape,0,20,-10,8.5,15.5,26,.34);
    k.cone(ch.hat, 0, 24, -13.5, 12.5, 30, 7, .38);
    k.torus(ch.band, 0, 33, -3, 10.5, 2.6, 1.15);
    // A brass-edged swallowtail follows the back of the cape. Merge with
    // the body to avoid a draw per piece of trim.
    for(const side of [-1,1]){
      k.curve('#d4914d',[[side*6,31,-11],[side*11,19,-20],[side*12,9,-25]],.55);
      k.curve('#ffe2a0',[[0,22,-23],[side*4,17,-25],[side*7,15,-26]],.48);
      k.octa('#ffc468',side*6,14,-26,1,1.68,.81);
    }
    k.torus('#edac53',0,19,-24,3,.58,-.4);
    k.octa('#fff4a9',0,19,-24,1.43,2.13,1.4);
    if (human) {
      /* 人型: 衣装＋頭（肌）＋髪 */
      if (human === 'rua') {
        k.cone('#23232e', 0, 17, 0, 14.5, 30, 12.5);
        k.sph('#2e2e3a', 0, 27, 2, 11, 10, 9.5);
        k.sph('#e58bb1', 0, 30, 10.5, 3.4, 2.6, 1.6);
        k.octa('#ffd94d', 0, 27.5, 11.5, 1.8, 2.4, 1);
        k.torus('#e58bb1', 0, 13.5, 0, 12.8, 1.7, Math.PI / 2);
      } else {
        k.cyl('#23232e', 0, 12, 0, 9.5, 16, 8.5);
        k.sph('#2e3444', 0, 27, 1, 11.5, 11, 10);
        k.box('#8a94a6', 0, 20, 9.8, 12, 2.2, 1.2);
        k.octa('#bfe9ff', 0, 30, 10.8, 1.7, 2.3, 1);
      }
      k.round(skin, 0, 42, 1, 12.5, 12, 11.5);
      if (human === 'rua') { /* 黒髪ボブ */
        k.sph(hair, 0, 46, -3.5, 13.6, 13, 12);
        k.sph(hair, 0, 51, 5.5, 12.2, 6.5, 8);
        k.sph(hair, -12.4, 38, 1, 4.6, 11, 6);
        k.sph(hair, 12.4, 38, 1, 4.6, 11, 6);
        k.octa('#ff7bac', -9, 52, 9, 2, 2.8, 1.2);
      } else { /* 黒髪パーマ */
        [[-9,52,2,6.5],[-3,55,3,7],[4,55,2,7],[10,52,1,6.2],[-11,47,-2,5.6],[11,47,-2,5.6],[0,53,-5,7.4],[-6,49,7,5.4],[6,49,7,5.4]].forEach(function(c){
          k.sph(hair, c[0], c[1], c[2], c[3], c[3] * .92, c[3]);
        });
      }
      const gaze=kit();
      for(const s of [-1,1]){
        const x=4.9*s;
        gaze.round('#fff6ee',x,0,0,2.93,3.74,1.61);
        gaze.iris(human==='rua'?'#a75180':'#3967ab',x*.95,.2,.7,2.49,3.4,1.52);
        gaze.round('#22182b',x*.95,.56,1.22,1.49,2.34,1.36);
        gaze.sph('#ffffff',x*.95-.86,1.93,2.26,.79,.86,.39);
        gaze.sph('#fff6d4',x*.95+.78,-.96,2.37,.42,.42,.24);
        gaze.curve(hair,[[x-2.8,1.2,.3],[x-1.7,3.1,.8],[x,3.6,1],[x+1.7,3.1,.8],[x+2.8,1.2,.3]],.34);
        gaze.curve(hair,[[x+s,3.4,.9],[x+s*2.55,2.8,.7],[x+s*3.52,3.6,.38]],.32);
        k.sph('#ffb3c8',s*8.2,39.4,9.55,2.4,1.18,.74,0,.55*s);
        if(human==='rua'){
          k.sph(hair,s*7.3,50.6,10.8,2.6,5.2,2.7,0,0,s*.47);
          k.curve('#544565',[[s*4,54.4,12.6],[s*6.7,52.3,13.46],[s*8.6,48.2,13.04]],.22);
        }
      }
      anim.gaze=mesh(gaze);anim.gaze.position.set(0,42.3,11.53);
      k.torus('#c25e7e', 0, 38.6, 12.2, 1.9, .5, .3, 0, Math.PI, Math.PI);
    } else {
      /* 猫型: ドレス＋お腹＋頭 */
      k.felt(ch.cape,0,1,[[.2,6.6,0],[14.5,6.6,0],[15.6,7.6,0],[15.4,9.2,0],[12.2,18,0],[11.4,25,0],[9.6,30,0],[.5,31,0]]);
      k.felt(ch.band,0,1,[[15.7,7.5,0],[15.9,8.3,0],[15.55,9.7,0]]);
      k.felt(ch.hat,0,1,[[12.8,16.7,0],[13,17.5,0],[12.3,19.7,0]]);
      k.sph(ch.body, 0, 24, 1, 12.5, 11.5, 11);
      k.round(ch.belly, 0, 23.5, 9.2, 7.6, 6.3, 3.8);
      k.torus(ch.band, 0, 27.5, 6.5, 7.5, 1.9, 1.05);
      k.octa('#ffd94d', 0, 26, 12.6, 2.1, 2.9, 1.2);
      if (ch.fluffy) { /* すい: 長毛の裾 */
        for (var fi = 0; fi < 9; fi++) {
          var fa = fi / 9 * TAU;
          k.cone(ch.body, Math.cos(fa) * 13, 8, Math.sin(fa) * 11, 5.2, 15, 5.2, Math.sin(fa) * .3, 0, -Math.cos(fa) * .3);
        }
      }
      k.round(ch.body, 0, 41, 1, 15.3, 13.4, 13.3);
      const velvet=ch.point || ch.belly;
      k.round(velvet,0,36.1,11.8,8.1,5.5,4.5);
      k.sph('#ff8798',0,38.5,16.5,1.65,1.1,1);
      for(const s of [-1,1]){
        k.curve('#5b2743',[[0,37.9,16.7],[s*.65,36.7,16.6],[s*2.6,36.2,16.1],[s*3.7,37,16]],.38);
        k.sph('#ff88a2',s*10,38.2,11.1,2.7,1.45,.87,0,.62*s);
        for(let i=0;i<3;i++){
          k.curve('#f9dce7',[[s*8.1,37.8-i,12.1],[s*13.4,38-i*1.7,12.5],[s*17.5,39-i*2.5,10.4]],.17);
        }
        if(ch.fluffy||ch.fox){
          for(let i=0;i<3;i++)k.cone(ch.body,s*(13-i),38-i*2.8,4.5,2.3,8.4,3.6,0,0,s*(1.36-i*.31));
        }
        if(['chai','mugi','cocoa','kinako','sora','goma'].includes(p.char)){
          for(let i=0;i<2;i++)k.sph(ch.hat,s*(13.5-i*.7),42-i*2.7,6.8,3.7,.69,1.3,0,s*1.1,s*.15);
        }
      }
      const gaze=kit();
      for(const s of [-1,1]){
        const x=s*5.75;
        gaze.round('#181328',x,0,-.4,4.55,5.4,2.45);
        gaze.round('#fff4e5',x,-.45,0,4.24,4.8,2.46);
        gaze.iris(iris,x*.96,.12,.8,3.93,4.74,2.48);
        gaze.round('#231733',x*.96,.5,1.58,2.45,3.77,2.23);
        gaze.sph('#ffffff',x*.96-1.1,2.3,3.32,1.32,1.36,.72);
        gaze.sph('#fff4d5',x*.96+1.12,-1.4,3.34,.58,.58,.47);
        gaze.curve('#fff2cd',[[x*.96-1.65,-3,2.32],[x*.96,-3.59,2.46],[x*.96+1.65,-3,2.32]],.21);
        gaze.curve('#201529',[[x+s*1.8,4.6,1],[x+s*3.55,3.12,1],[x+s*5.11,3.9,.26]],.42);
        gaze.curve('#201529',[[x-3.9,1.7,.6],[x-2.5,4.2,.88],[x,5,1],[x+2.5,4.2,.88],[x+3.9,1.7,.6]],.5);
      }
      // Wrap the lenses around the cheeks at the temples. Flattening the
      // outer edge keeps the eye in the face in three-quarter views.
      anim.gaze=mesh(gaze);
      const eyes=anim.gaze.geometry,points=eyes.attributes.position;
      for(let i=0;i<points.count;i++){
        const dx=points.getX(i),z=points.getZ(i);
        points.setZ(i,z*.73+(33-dx*dx)*.032);
      }
      eyes.computeVertexNormals();
      anim.gaze.position.set(0,43.2,13.38);
      if (ch.fox) k.sph('#ffd94d', 0, 31.5, 12, 2.7, 2.7, 2.2);
    }
    // The felt brim and crown have different profiles, with an asymmetric fold.
    var hatS = human ? .72 : 1, hatY = human ? 56 : 52.5;
    const h=hatS;
    k.felt(ch.hat,hatY,h,[[.1,-1,0],[15.6,-1,0],[18,-.4,0],[18.5,.5,0],[16.7,1.6,0],[11.8,2,0],
      [11,5,.2],[9,10,0],[7.8,13,-.7],[6.7,14,.2],[5.2,18,1.1],[3.5,21,2.8],[2.5,23,4],[.1,24,5]]);
    k.felt(ch.band,hatY,h,[[12,1.7,0],[12,2.2,0],[10.6,6.5,.15],[10.3,6.8,.17]]);
    k.felt(ch.band,hatY,h,[[18,-.65,0],[18.7,.25,0],[18.5,.85,0]]);
    k.torus('#ffdb77',0,hatY+4.3*h,11.7*h,2.9*h,.72*h,.31);
    k.octa(ch.earIn,0,hatY+4.3*h,12.4*h,1.9*h,2.55*h,1.8*h);
    for(let i=-2;i<3;i++){
      const x=i*3.5;
      k.octa('#fff2bb',x*h,hatY+(i%2?8:9.65)*h,Math.sqrt(88-x*x)*h,.57*h,1.06*h,.54*h);
    }
    // Motifs follow each character's name and nature. Merge with the body
    // so that ornament count doesn't add a draw per petal or gem.
    const id=p.char,trim=ch.band||'#ffda72',ribbon=ch.earIn||'#ffb0cb';
    // Brass chain, baguette stones and a four-point clasp around the felt brim.
    // Mesh together with the hat so the detail adds no material switches.
    for(let j=0;j<18;j++){
      const a=TAU*j/18;
      k.octa(j%3?'#ffe19a':ch.earIn,Math.cos(a)*18.35*h,hatY+.45*h,
        Math.sin(a)*18.35*h,.79*h,(j%3?.48:1.51)*h,.79*h);
    }
    const tone=ch.eye||trim;
    const jewel=(x,y,z,size,c)=>{
      k.octa(c,x,y,z,size,size*1.43,size*.65);
      k.octa('#fff6cc',x-.27*size,y+.34*size,z+.42*size,.19*size,.39*size,.23*size);
    };
    const flower=(x,y,z,r,color)=>{
      for(let j=0;j<5;j++){
        const a=j*Math.PI*.4;
        k.sph(color,x+Math.sin(a)*r*.55,y+Math.cos(a)*r*.55,z,r*.38,r*.59,1.22,0,0,-a);
      }
      k.sph('#ffce63',x,y,z+1.19,r*.35,r*.35,1.2);
    };
    const bow=(x,y,z,color)=>{
      for(const s of [-1,1]){
        k.sph(color,x+s*3.4,y+1,z,4,2.5,1.8,0,0,s*.38);
        k.box(color,x+s*2.7,y-2.8,z,2.6,6,1,0,0,s*.47);
      }
      jewel(x,y,z+1.8,1.75,'#ffe09a');
    };
    if(['sakura','hanami','momo','anzu','kaede','mint','ame'].includes(id)){
      const petals={sakura:'#ff89ba',hanami:'#fff8fa',momo:'#f64491',anzu:'#ff934c',kaede:'#ff6b29',mint:'#7cf6be',ame:'#9dbdfc'};
      const side=id==='momo'||id==='kaede'?1:-1;
      for(let i=0;i<3;i++){
        k.sph('#55b789',side*(13-i),hatY+9+i*1.8,8,1.6,4.3,1,0,0,side*(-.7+i*.32));
      }
      flower(side*10.5,hatY+6,10,5.6,petals[id]);
      flower(side*5.8,hatY+4.3,12.7,3.45,'#ffeabb');
      if(id==='hanami')flower(10.5,hatY+5.5,9,4.2,petals.sakura);
    }else if(['luna','yami','yozora','nebula','sumi','devil','tsumugi'].includes(id)){
      const crescent=id==='luna'||id==='yozora'?'#ffdf73':'#d9a3ff';
      k.torus(crescent,-8,hatY+10.1,10,4.4,1.52,0,-.24,.98,Math.PI*1.37);
      jewel(-6.3,hatY+10,11.8,1.78,'#fff0a8');
      for(let j=0;j<3;j++){
        const x=11+j*2;
        k.curve(crescent,[[x,hatY,9],[x+.3,hatY-j-2,10],[x,hatY-4-j*1.1,10]],.2);
        jewel(x,hatY-4.9-j*1.1,10,1.1,j%2?trim:tone);
      }
    }else if(['polaris','rin','yukine','aurora','sui','shio','sora'].includes(id)){
      const n=id==='polaris'||id==='aurora'?5:3;
      for(let i=0;i<n;i++){
        const a=i-(n-1)*.5;
        jewel(-9+a*2.65,hatY+8.6-Math.abs(a)*1.45,9.8+a*.8,2.9-Math.abs(a)*.61,
          i%2?'#b0f7ff':id==='aurora'?'#ffadf9':'#52d7fe');
      }
      for(const s of [-1,1])for(let i=0;i<3;i++){
        k.sph(i%2?'#ccdeff':'#fffcf7',s*(4+i*4),28.2+i*.5,12.4-i*1.6,3.5,3.1,2.59);
      }
      jewel(0,26.4,16.5,2.85,'#69d4f2');
    }else if(['sol','celestia','astra','seira','angel','hikari','hotaru','rutile','tamamo'].includes(id)){
      const n=id==='sol'||id==='celestia'?9:5;
      for(let i=0;i<n;i++){
        const a=(i-(n-1)*.5)*.23;
        k.cone('#ffca44',10*Math.sin(a),hatY+8.5,10*Math.cos(a),1.85,6+3*Math.cos(a*8),1.74,0,0,-a*.6);
        jewel(11.5*Math.sin(a),hatY+6,11.5*Math.cos(a),.93,tone);
      }
      if(id==='hotaru'||id==='seira')for(let i=0;i<4;i++)jewel(-9-i*2,28-i*3,11-i*1.4,1.2,'#fff89c');
    }else if(['milk','pudding','moca','kinako','cocoa','maro','azuki','kohaku','rua'].includes(id)){
      bow(id==='milk'||id==='moca'?10:-10,hatY+5,10,id==='milk'?'#e45796':ch.cape);
      if(!human){
        for(const s of [-1,1])k.curve('#fff5e4',[[s*3,16,14],[s*6,14.4,13],[s*9.6,16,10]],.55);
      }
    }else if(id!=='nowa'&&!human){
      for(let i=0;i<3;i++){
        k.sph(i%2?ribbon:trim,-11-i*1.7,hatY+8+i,10-i,1.6,5+i,1.2,0,0,.4+i*.22);
      }
      jewel(-9.8,hatY+5,11.5,2.4,'#fbc260');
    }
    // Collar brooch, double tails and stitched cape hem.
    for(const s of [-1,1]){
      k.sph(ch.band,3.6*s,27.3,13.4,4.3,2.35,1.6,0,0,.26*s);
      k.box(ch.band,2.65*s,24.7,13.5,2.7,6,.9,0,0,.48*s);
    }
    k.octa('#fff3a1',0,27.1,15,2.3,2.65,1.5);
    if(!human){
      for(let i=-3;i<=3;i++){
        let a=i*.375;
        k.octa(ch.band,Math.sin(a)*14.9,12.5,Math.cos(a)*14.9,.84,1.46,.84);
      }
    }
    if (ch.devil) [-1, 1].forEach(function(s){ k.cone('#4a2a6e', s * 12, 56, 0, 3.4, 12, 3.4, 0, 0, s * -.55); });
    mesh(k);
    /* 帽子の先（揺れる） */
    anim.hatTip = group(2.6*h, hatY + 20*h, 0);
    var hk = kit();
    hk.felt(ch.hat,0,h,[[4.1,0,-.6],[3.7,1.5,.36],[3.2,3.6,1.5],[2.4,5.7,3.2],[1.5,7,5],[.1,7.4,8]]);
    hk.sph('#ffe94d',8*h,7.3*h,0,1.1,1.1,1.1);
    hk.curve('#ffdc86',[[8*h,7.3*h,0],[10*h,6*h,1],[11*h,4*h,2]],.26);
    hk.octa(ch.band,11*h,2.45*h,2.1,1.55,2.2,1.6);
    mesh(hk, anim.hatTip);
    /* 耳（ぴこぴこ） */
    anim.earL = group(-10, human ? 54 : 51, 0); anim.earR = group(10, human ? 54 : 51, 0);
    [-1, 1].forEach(function(s){
      var ek = kit(), earCol = ch.fluffy ? (ch.point || ch.body) : (human ? hair : ch.body);
      ek.cone(earCol, s * 1.2, 6.4, 0, 5.6, 14.5, 5.2, 0, 0, s * -.16);
      ek.cone(ch.earIn, s * 1.2, 5.6, 3.1, 3, 9, 2.6, 0, 0, s * -.16);
      ek.cone(earCol, s * 2.6, 13.2, 0, 1.5, 4.6, 1.5, 0, 0, s * -.4);
      mesh(ek, s < 0 ? anim.earL : anim.earR);
    });
    /* 腕（右手に杖／太刀） */
    function buildArm(side){
      var g = group(side * 13, 29, 2);
      var ak = kit();
      var sleeve = human ? (human === 'rua' ? '#23232e' : '#2e3444') : ch.cape;
      var paw = human ? skin : ch.belly;
      ak.cone(sleeve, side * 2.4, -6, .8, 5.4, 13, 5.4, .25, 0, side * .32);
      ak.cylT(ch.band,side*3.75,-10.2,2.07,4.2,4.75,2.2,.25,0,side*.32);
      ak.cylT('#ffe6a1',side*4,-11.22,2.42,4.76,4.8,.55,.25,0,side*.32);
      ak.round(paw,side*4.56,-13.42,2.46,3.59,3.65,3.6);
      if(!human&&side<0){
        ak.sph('#fa93ad',-4.56,-14.02,5.79,1.48,1.19,.47);
        for(let i=-1;i<=1;i++)ak.sph('#ffb6c9',-4.56+i*1.62,-12.28-i*i*.53,5.76-i*i*.35,.63,.72,.42);
      }
      if (side > 0) {
        if (human === 'taichi') { /* 黒雷の太刀 */
          ak.cyl('#17171f', 5.2, -11, 4.4, 1.1, 9, 1.1, .9, 0, -.5);
          ak.box('#d7e3f2', 9.5, -3.5, 10.5, 1.1, 26, 3.4, .9, 0, -.5);
          ak.cyl('#8a94a6', 6.6, -8.2, 6.4, 2.6, 1.1, 2.6, .9, 0, -.5);
        } else { /* 星の杖 */
          ak.cyl('#673759',5.94,-5.42,4.93,1.23,22,1.23,.55,0,-.42);
          for(let i=-2;i<=2;i++){
            const t=i*2.55;
            ak.cyl('#ffce69',5.94+.408*t,-5.42+.779*t,4.93+.477*t,1.32,.7,1.32,.55,0,-.42);
          }
          ak.octa('#ffd279',1.48,-14,-.3,1.86,2.6,1.86,.55,0,-.42);
          ak.sph('#ffd279',8.27,-.13,8.3,2.36,2.7,2.36);
        }
      }
      mesh(ak, g);
      if (side > 0 && human !== 'taichi') {
        // A convex facet runs down each ray. Close the back so the gem is
        // legible from both sides while the player turns or casts.
        const crystal=kit(),orbit=kit(),r=awakened?6.94:6.1;
        const ray=(i,scale,z)=>{
          const a=Math.PI/2+i*Math.PI/5,d=r*scale*(i%2?.485:1);
          return [d*Math.cos(a),d*Math.sin(a),z];
        };
        for(let j=0;j<10;j++){
          const a=ray(j,1,0),b=ray(j+1,1,0);
          const c=ray(j,.83,.65),d=ray(j+1,.83,.65);
          crystal.fan(j%2?'#ffad41':'#fffcc3',[a,b,d,c]);
          crystal.fan(j%2?'#ffce54':'#fff695',[[0,0,2.52],c,d]);
          crystal.fan(j%2?'#fff4a0':'#ffa945',[[0,0,-2.26],b,a]);
        }
        crystal.octa('#fffdeb',0,0,2.55,1.03,1.37,.68);
        orbit.torus('#dc8437',0,0,-.65,r+1.2,.69);
        orbit.torus('#fff0a4',0,0,-.28,r+1.24,.48);
        for(let j=0;j<5;j++){
          const [x,y]=ray(2*j+1,2.48,0);
          orbit.octa('#ffe69f',x,y,0,1.29,1.61,1,0,0,2*j*Math.PI/5);
          orbit.octa(awakened?'#fe82c8':'#64edff',x,y,.72,.84,1.14,.7,0,0,2*j*Math.PI/5);
        }
        v.wandStar=mesh(crystal,g,vcBasic());
        v.wandStar.position.set(10.4,7.6,11.4);
        v.wandGlow=mesh(orbit,g,vcBasic());
        v.wandGlow.position.copy(v.wandStar.position);
      } else if (side > 0) { v.wandStar = null; v.wandGlow = null; }
      return g;
    }
    anim.armL = buildArm(-1); anim.armR = buildArm(1);
    /* 脚 */
    function buildLeg(side){
      var g = group(side * 6.8, 13, 1.5);
      var lk = kit();
      var legCol = human ? (human === 'rua' ? skin : '#23232e') : ch.body;
      lk.cyl(legCol, 0, -5.5, 0, 3.9, 11, 3.9);
      lk.round(ch.hat,0,-10,3.8,4.7,3.9,7.1);
      lk.cyl(ch.band,0,-7.5,0,4.5,1.7,4.5);
      lk.round(ch.band,0,-12.6,4,4.8,1.45,7.2);
      lk.octa('#fff1af',0,-9.2,10.6,1.3,1.6,.94);
      mesh(lk, g);
      return g;
    }
    anim.legL = buildLeg(-1); anim.legR = buildLeg(1);
    /* 尻尾 */
    anim.tail = group(0, 15, -11);
    var tk = kit();
    if (ch.fox) { /* 九尾 */
      for (var ti = 0; ti < 9; ti++) {
        var ta = (ti - 4) * .34;
        tk.cone(ch.body, Math.sin(ta) * 17, 15 + Math.cos(ta) * 7, -7 - Math.abs(ti - 4) * 1.2, 5.6, 30, 5.6, -.35, 0, -ta);
        tk.cone(ch.earIn, Math.sin(ta) * 24.5, 27 + Math.cos(ta) * 8.5, -10.5 - Math.abs(ti - 4) * 1.2, 3.4, 11, 3.4, -.35, 0, -ta);
      }
    } else if (ch.devil) {
      for (var di = 0; di < 5; di++) tk.sph('#3a2a52', Math.sin(di * .7) * 4, di * 4.6, -3 - di * 2.6, 2.1, 2.1, 3);
      tk.cone('#8a5cff', 3.4, 24, -15, 3.6, 8, 1.6, -.5);
    } else {
      var tailCol = ch.fluffy ? (ch.point || ch.body) : (human ? hair : ch.body);
      var tw = ch.fluffy ? 6.4 : 3.6;
      for (var si = 0; si < 6; si++) {
        var tt = si / 5;
        tk.sph(tailCol, Math.sin(tt * 1.9) * 5.5, tt * 21, -2 - Math.sin(tt * 2.4) * 7.5,
          tw * (1 - tt * .35), tw * (1 - tt * .3), tw * 1.25);
      }
      tk.sph(ch.belly, 5.2, 22.5, -8.6, tw * .72, tw * .8, tw * .9);
    }
    mesh(tk, anim.tail);
    /* 翼（天使・悪魔） */
    if (ch.angel || ch.devil) {
      anim.wingL = group(-9, 32, -8); anim.wingR = group(9, 32, -8);
      [-1, 1].forEach(function(s){
        var wk = kit();
        if (ch.angel) {
          for (var wi = 0; wi < 5; wi++)
            wk.sph(wi % 2 ? '#fff3db' : '#ffffff',s*(15.4-wi*.83),11-wi*4,-5-wi*.6,
              3.8,15-wi*1.45,2.4,-.06,0,-s*(.98+wi*.17));
          for(let w=0;w<3;w++)wk.sph('#fffcf5',s*8,7-w*4,-1,3.2,8.3,2.5,0,0,-s*(.81+w*.22));
        } else {
          wk.fan('#4a2a6e', [[0, 6, 0], [s * 27, 19, -7], [s * 21, 5, -10], [s * 14, 9, -8], [s * 9, 1, -6], [0, -5, -3]]);
          wk.cyl('#2e1a4a', s * 13, 12.5, -3.5, 1.3, 27, 1.3, 0, .25, s * 1.12);
        }
        var wm = mesh(wk, s < 0 ? anim.wingL : anim.wingR);
        if (ch.devil) wm.material = new T.MeshStandardMaterial({ vertexColors:true, roughness:.6, flatShading:true, side:T.DoubleSide });
      });
    }
    if (ch.angel || awakened) { /* 光輪 */
      var haloK = kit();
      haloK.torus('#ffd94d', 0, 0, 0, 10.5, 1.5);
      anim.halo = mesh(haloK, v.inner, vcBasic());
      anim.halo.position.set(0, human ? 66 : 72, 0);
      anim.halo.userData.base=anim.halo.position.y;
      anim.halo.rotation.x = Math.PI / 2.25;
    }
    if (awakened) { /* 覚醒オーラ */
      var auraK = kit();
      auraK.torus(ch.band || '#ffd94d', 0, 0, 0, 21, .9);
      for (var ai = 0; ai < 6; ai++) {
        var aa = ai / 6 * TAU;
        auraK.octa('#ffe94d', Math.cos(aa) * 21, 0, Math.sin(aa) * 21, 2, 3.2, 2);
      }
      anim.aura = mesh(auraK, v.inner, vcBasic());
      anim.aura.position.y = 30; anim.aura.rotation.x = Math.PI / 2.5;
    }
    v.ring.material.color.set(ch.band || '#ffd94d');
  }

  function sectorGeo(inner, outer, half){
    var pts = [], N = 18, i, a;
    for (i = 0; i < N; i++) {
      var a0 = -half + (2 * half) * i / N, a1 = -half + (2 * half) * (i + 1) / N;
      pts.push(Math.cos(a0) * inner, 0, Math.sin(a0) * inner, Math.cos(a0) * outer, 0, Math.sin(a0) * outer, Math.cos(a1) * outer, 0, Math.sin(a1) * outer);
      pts.push(Math.cos(a0) * inner, 0, Math.sin(a0) * inner, Math.cos(a1) * outer, 0, Math.sin(a1) * outer, Math.cos(a1) * inner, 0, Math.sin(a1) * inner);
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    g.computeVertexNormals(); return g;
  }

  function init(THREE){
    T = THREE;
    var cv3 = document.createElement('canvas'); cv3.id = 'sv3dCanvas';
    document.body.appendChild(cv3);
    renderer = new T.WebGLRenderer({ canvas:cv3, antialias:true, alpha:false, stencil:false, powerPreference:'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.shadowMap.enabled = false;
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(52, 1, 10, 5200);
    dummy = new T.Object3D(); tmpV = new T.Vector3(); tmpC = new T.Color(); tmpC2 = new T.Color();
    scene.add(new T.HemisphereLight(0xcdd8ff, 0x2a3a2e, .82));
    var sun = new T.DirectionalLight(0xfff2d8, 1.12); sun.position.set(420, 760, 260); scene.add(sun);
    var rim = new T.DirectionalLight(0x8ab6ff, .38); rim.position.set(-520, 380, -460); scene.add(rim);
    var magic = new T.PointLight(0xb7a6ff, .85, 620); magic.name = 'magic'; scene.add(magic);
    ground = new T.Mesh(new T.PlaneGeometry(4400, 4400), new T.MeshLambertMaterial({ color:0xffffff }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = 0; scene.add(ground);
    /* 星空 */
    var sp = new Float32Array(420 * 3);
    for (var i = 0; i < 420; i++) {
      var a = hash2(i, 31) * TAU, r = 900 + hash2(i, 37) * 1500;
      sp[i * 3] = Math.cos(a) * r; sp[i * 3 + 1] = 320 + hash2(i, 41) * 950; sp[i * 3 + 2] = Math.sin(a) * r;
    }
    var sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(sp, 3));
    stars = new T.Points(sg, new T.PointsMaterial({ color:0xdfe8ff, size:3.4, sizeAttenuation:false, transparent:true, opacity:.85, fog:false, depthWrite:false }));
    stars.frustumCulled = false; scene.add(stars);
    moon = new T.Mesh(new T.SphereGeometry(86, 20, 16), basicMat({ color:0xfdf3c4, fog:false }));
    scene.add(moon);
    var moonGlow = new T.Mesh(new T.SphereGeometry(128, 20, 16), basicMat({ color:0xfdf3c4, transparent:true, opacity:.14, fog:false, depthWrite:false }));
    moon.add(moonGlow);
    /* 装飾フォールバック（Kenney 読込前/失敗時。針葉樹・結晶・石柱の造形キット） */
    var treeK = kit();
    treeK.cyl('#6a4028', 0, 14, 0, 4.5, 30, 5.5);
    treeK.cone('#2e7a52', 0, 46, 0, 24, 52, 24);
    treeK.cone('#35965f', 0, 72, 0, 18, 44, 18);
    treeK.cone('#42b06e', 0, 94, 0, 12, 34, 12);
    var crysK = kit();
    crysK.octa('#b7a6ff', 0, 26, 0, 13, 30, 13, .15, .4);
    crysK.octa('#8a7dff', 13, 15, 6, 8, 18, 8, -.3, .9, .35);
    crysK.octa('#d9ccff', -12, 11, -4, 6, 13, 6, .4, .2, -.4);
    crysK.dode('#5c5478', 0, 4, 0, 17, 7, 15, .3, .7);
    var pilK = kit();
    pilK.box('#8a8f9a', 0, 5, 0, 24, 10, 24);
    pilK.cyl('#a8adb8', 0, 38, 0, 9, 58, 9);
    pilK.box('#8a8f9a', 0, 70, 0, 23, 9, 23);
    pilK.octa('#ffd94d', 0, 84, 0, 6, 10, 6);
    decoMeshes = [
      makeInst(treeK.build(), vcMat(), 240),
      makeInst(crysK.build(), vcMat(), 240),
      makeInst(pilK.build(), vcMat(), 240)
    ];
    /* 草むら（小物レイヤー） */
    const foliageMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
    inst.grass=makeInst(moorGrass(),foliageMat,520);
    inst.fir=makeInst(moonFir(),foliageMat,220);
    const shade=new T.PlaneGeometry(1,1);shade.rotateX(-Math.PI/2);
    inst.decoShade=makeInst(shade,basicMat({map:shadowTexture(),transparent:true,opacity:.78,depthWrite:false}),220);
    inst.decoShade.instanceColor=null;
    /* 敵: 種ごとに専用モデルを InstancedMesh 化（画面内の種数だけドローコール） */
    inst.enemy = {};
    Object.keys(ENEMY_COL).forEach(function(t){
      var m = makeInst(enemyGeo(t), vcMat(), 400);
      m.visible = false;
      inst.enemy[t] = m;
    });
    inst.wings = makeInst(wingGeo(), new T.MeshStandardMaterial({
      vertexColors:true, roughness:.55, flatShading:true, side:T.DoubleSide }), 400);
    inst.wings.visible = false;
    inst.crowns = makeInst(crownGeo(), vcBasic(), 400);
    inst.rings = makeInst(new T.RingGeometry(.86, 1, 36),
      basicMat({ transparent:true, opacity:.65, depthWrite:false, side:T.DoubleSide }), 64);
    inst.shadows = makeInst(new T.PlaneGeometry(2.3, 2.3),
      basicMat({ map:shadowTexture(), transparent:true, opacity:.52, depthWrite:false }), 420);
    /* HPバー: 背景だけ半透明だと透明パスで後から描かれて前景を覆い、
       中ボスのバーが黒い線にしか見えなかった（v229修正）。両方を透明＋
       renderOrderで前景を後に描き、depthTest無効で木や敵に埋もれさせない。
       前景色は2D表示と同じピンクに統一 */
    inst.hpBg = makeInst(new T.PlaneGeometry(1, 1), basicMat({ color:0x2a0f1c, transparent:true, opacity:.78, depthWrite:false, depthTest:false, side:T.DoubleSide }), 400);
    inst.hpFg = makeInst(new T.PlaneGeometry(1, 1), basicMat({ color:0xff5d7a, transparent:true, opacity:1, depthWrite:false, depthTest:false, side:T.DoubleSide }), 400);
    inst.hpBg.renderOrder = 40; inst.hpFg.renderOrder = 41;
    inst.gems = makeInst(gemGeo(), vcBasic(), 460);
    inst.gemGlow = makeInst(new T.RingGeometry(.72, 1, 28),
      basicMat({ transparent:true, opacity:.55, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending }), 460);
    /* 拾える物だけが持つ光柱（背景装飾には無い記号。1ドローコール） */
    inst.gemBeam = makeInst(new T.CylinderGeometry(.3, .58, 1, 10, 1, true),
      basicMat({ transparent:true, opacity:.17, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending }), 460);
    inst.eshots = makeInst(new T.SphereGeometry(7.5, 12, 9), basicMat({ color:0x8aff5c }), 180);
    inst.clouds = makeInst(new T.SphereGeometry(1, 14, 10), basicMat({ color:0x9b59d0, transparent:true, opacity:.3, depthWrite:false }), 90);
    inst.pOcta = makeInst(new T.OctahedronGeometry(1), basicMat({}), 340);
    inst.pSphere = makeInst(new T.SphereGeometry(1, 14, 10), basicMat({}), 340);
    inst.pCone = makeInst(new T.ConeGeometry(.55, 2.1, 10), basicMat({}), 340);
    inst.pBox = makeInst(new T.BoxGeometry(1.5, 1.5, 1.5), stdMat({}), 340);
    inst.pDisc = makeInst(new T.RingGeometry(.8, 1, 40), basicMat({ transparent:true, opacity:.55, depthWrite:false, side:T.DoubleSide }), 340);
    inst.orbit = makeInst(new T.OctahedronGeometry(1), basicMat({}), 80);
    /* パーティクル（既存 parts を Points で）＋蛍 */
    var pp = new Float32Array(560 * 3), pc = new Float32Array(560 * 3);
    var pg = new T.BufferGeometry();
    pg.setAttribute('position', new T.BufferAttribute(pp, 3).setUsage(T.DynamicDrawUsage));
    pg.setAttribute('color', new T.BufferAttribute(pc, 3).setUsage(T.DynamicDrawUsage));
    partPoints = new T.Points(pg, new T.PointsMaterial({ size:11, vertexColors:true, transparent:true, opacity:.98, depthWrite:false }));
    partPoints.frustumCulled = false; scene.add(partPoints);
    var fp = new Float32Array(200 * 3);
    for (var j = 0; j < 200; j++) { fp[j * 3] = (hash2(j, 51) - .5) * 1900; fp[j * 3 + 1] = 14 + hash2(j, 53) * 130; fp[j * 3 + 2] = (hash2(j, 57) - .5) * 1900; }
    var fg2 = new T.BufferGeometry(); fg2.setAttribute('position', new T.BufferAttribute(fp, 3));
    sparkPoints = new T.Points(fg2, new T.PointsMaterial({ color:0xffe9a8, size:4.6, transparent:true, opacity:.75, depthWrite:false, blending:T.AdditiveBlending }));
    sparkPoints.frustumCulled = false; scene.add(sparkPoints);
    /* 宝箱・泉プール（造形キットでマージ。宝箱=本体+蓋+光柱+輪、泉=石造+水+噴水+雫） */
    for (var k = 0; k < 5; k++) {
      var chest = new T.Group();
      var ck = kit();
      ck.box('#7a4a24', 0, 13, 0, 38, 22, 29);
      [-7, 0, 7].forEach(function(dy){ ck.box('#8a5a2e', 0, 13 + dy, 14.8, 38.6, 5.4, 1.2); });
      [-16.5, 16.5].forEach(function(dx){
        ck.box('#5c3a1a', dx, 13, 0, 4.6, 23, 30);
        ck.box('#ffd94d', dx, 13, 15.2, 5, 23, 1.4);
        ck.sph('#5c3a1a', dx * .82, 2.2, 11, 4, 3, 4);
        ck.sph('#5c3a1a', dx * .82, 2.2, -11, 4, 3, 4);
      });
      ck.box('#ffd94d', 0, 13, 15.1, 7.5, 23.5, 1.6);
      ck.box('#e89a1e', 0, 23.5, 0, 39, 2.6, 30);
      ck.box('#ffe9a8', 0, 16.5, 16.4, 9, 11, 2.4);
      ck.octa('#ff5c8a', 0, 17.5, 18.2, 2.6, 3.8, 1.6);
      ck.cyl('#5c3a1a', 0, 12.6, 17.8, 1.5, 2.6, 1.5, Math.PI / 2);
      chest.add(new T.Mesh(ck.build(), vcMat()));
      var lidG = new T.Group(); lidG.position.set(0, 24, -14); chest.add(lidG);
      var lk = kit();
      for (var li4 = 0; li4 < 5; li4++) {
        var la = li4 / 4 * Math.PI;
        lk.box(li4 % 2 ? '#96622f' : '#a86e36', 0, Math.sin(la) * 12.5, 14 - Math.cos(la) * 14,
          38, 3.4, 8.6, la - Math.PI / 2);
      }
      [-16.5, 0, 16.5].forEach(function(dx){
        for (var lj = 0; lj < 5; lj++) {
          var lb = lj / 4 * Math.PI;
          lk.box('#ffd94d', dx, Math.sin(lb) * 13.4, 14 - Math.cos(lb) * 14.6, dx === 0 ? 7.5 : 5, 2.2, 8.8, lb - Math.PI / 2);
        }
      });
      lk.octa('#7df9ff', 0, 15.5, 14, 3.4, 5, 3.4);
      lk.octa('#ff9de2', -11, 12.8, 14, 2.4, 3.6, 2.4);
      lk.octa('#b8ff9d', 11, 12.8, 14, 2.4, 3.6, 2.4);
      lidG.add(new T.Mesh(lk.build(), vcMat()));
      var beacon = new T.Mesh(new T.CylinderGeometry(8, 14, 165, 14, 1, true),
        basicMat({ color:0xffd94d, transparent:true, opacity:.13, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending }));
      beacon.position.y = 92; chest.add(beacon);
      var cring = new T.Mesh(new T.RingGeometry(27, 32, 36), basicMat({ color:0xffd94d, transparent:true, opacity:.8, depthWrite:false, side:T.DoubleSide }));
      cring.rotation.x = -Math.PI / 2; cring.position.y = 1.4; chest.add(cring);
      var cglow = new T.Mesh(new T.SphereGeometry(17, 14, 10),
        basicMat({ color:0xffd94d, transparent:true, opacity:.14, depthWrite:false, blending:T.AdditiveBlending }));
      cglow.position.y = 22; chest.add(cglow);
      chest.visible = false; scene.add(chest);
      chestPool.push({ g:chest, lid:lidG, ring:cring, glow:cglow, beacon:beacon });
      /* 泉（半径74基準で造形し、実半径へスケール） */
      var fount = new T.Group();
      var fk = kit();
      fk.cyl('#5c6e7d', 0, 7, 0, 74, 14, 74);
      fk.torus('#8aa2b5', 0, 14.5, 0, 70, 6, Math.PI / 2);
      fk.cyl('#43525f', 0, 2.5, 0, 80, 5, 80);
      for (var fi2 = 0; fi2 < 8; fi2++) {
        var fa2 = fi2 / 8 * TAU;
        fk.box(fi2 % 2 ? '#8a9dab' : '#6e8091', Math.cos(fa2) * 72, 8, Math.sin(fa2) * 72, 15, 15, 9, 0, -fa2);
        fk.octa('#7df9ff', Math.cos(fa2 + .39) * 74, 19, Math.sin(fa2 + .39) * 74, 3.4, 5.4, 3.4);
      }
      fk.cyl('#8a9dab', 0, 30, 0, 11, 34, 11);
      fk.cylT('#a8bcc9', 0, 52, 0, 30, 12, 11);
      fk.torus('#c9dbe8', 0, 57.5, 0, 28, 3.6, Math.PI / 2);
      fk.cyl('#8a9dab', 0, 66, 0, 6.5, 16, 6.5);
      fk.octa('#7df9ff', 0, 82, 0, 7.5, 13, 7.5);
      fount.add(new T.Mesh(fk.build(), vcMat()));
      var disc = new T.Mesh(new T.CircleGeometry(67, 36),
        basicMat({ color:0x1e9fe8, transparent:true, opacity:.82, depthWrite:false }));
      disc.rotation.x = -Math.PI / 2; disc.position.y = 15.4; fount.add(disc);
      var disc2 = new T.Mesh(new T.CircleGeometry(26, 28),
        basicMat({ color:0x38b6ff, transparent:true, opacity:.85, depthWrite:false }));
      disc2.rotation.x = -Math.PI / 2; disc2.position.y = 58.2; fount.add(disc2);
      var jetK = kit();
      jetK.cone('#bfe9ff', 0, 26, 0, 7.5, 52, 7.5);
      jetK.cone('#7df9ff', 0, 18, 0, 12, 36, 12);
      for (var ji2 = 0; ji2 < 8; ji2++) {
        var ja2 = ji2 / 8 * TAU;
        jetK.cone('#bfe9ff', Math.cos(ja2) * 17, 34, Math.sin(ja2) * 17, 3.2, 42, 3.2,
          Math.sin(ja2) * .62, 0, -Math.cos(ja2) * .62);
      }
      var jet = new T.Mesh(jetK.build(),
        basicMat({ vertexColors:true, transparent:true, opacity:.62, depthWrite:false, blending:T.AdditiveBlending }));
      jet.position.y = 58; fount.add(jet);
      var dropK = kit();
      for (var di2 = 0; di2 < 20; di2++) {
        var da = di2 / 20 * TAU;
        dropK.sphS('#dff6ff', Math.cos(da) * (34 + (di2 % 3) * 11), 26 + (di2 % 4) * 9, Math.sin(da) * (34 + (di2 % 3) * 11), 2.5, 3.6, 2.5);
      }
      var drops = new T.Mesh(dropK.build(),
        basicMat({ vertexColors:true, transparent:true, opacity:.85, depthWrite:false, blending:T.AdditiveBlending }));
      fount.add(drops);
      var fring = new T.Mesh(new T.RingGeometry(84, 90, 44),
        basicMat({ color:0xbfe9ff, transparent:true, opacity:.7, depthWrite:false, side:T.DoubleSide }));
      fring.rotation.x = -Math.PI / 2; fring.position.y = 1.8; fount.add(fring);
      fount.visible = false; scene.add(fount);
      fountainPool.push({ g:fount, disc:disc, ring:fring, jet:jet, drops:drops });
    }
    /* fxプール */
    function pool(n, make){ var arr = []; for (var i2 = 0; i2 < n; i2++) { var m = make(); m.visible = false; m.frustumCulled = false; scene.add(m); arr.push(m); } return arr; }
    fxPool.ring = pool(42, function(){ var m = new T.Mesh(new T.RingGeometry(.88, 1, 44), basicMat({ transparent:true, opacity:.8, depthWrite:false, side:T.DoubleSide })); m.rotation.x = -Math.PI / 2; return m; });
    fxPool.sector = pool(20, function(){ return new T.Mesh(sectorGeo(.12, 1, .85), basicMat({ transparent:true, opacity:.5, depthWrite:false, side:T.DoubleSide })); });
    fxPool.beam = pool(14, function(){ return new T.Mesh(new T.BoxGeometry(1, 1, 1), basicMat({ transparent:true, opacity:.65, depthWrite:false, blending:T.AdditiveBlending })); });
    fxPool.pillar = pool(14, function(){ return new T.Mesh(new T.CylinderGeometry(17, 26, 340, 16, 1, true), basicMat({ color:0xbde6ff, transparent:true, opacity:.4, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending })); });
    fxPool.stamp = pool(8, function(){
      var g2 = new T.Group();
      var main = new T.Mesh(new T.SphereGeometry(1, 16, 12), basicMat({ color:0xff8fab, transparent:true, opacity:.85, depthWrite:false }));
      main.scale.set(.5, .16, .4); main.position.set(0, .1, .24); g2.add(main);
      for (var t2 = 0; t2 < 4; t2++) {
        var ta = -.95 + t2 * .63, toe = new T.Mesh(new T.SphereGeometry(1, 12, 9), main.material);
        toe.scale.set(.16, .1, .23); toe.position.set(Math.sin(ta) * .64, .08, -Math.cos(ta) * .5 + .02); g2.add(toe);
      }
      return g2;
    });
    fxPool.bolt = pool(16, function(){
      var g3 = new T.BufferGeometry();
      g3.setAttribute('position', new T.BufferAttribute(new Float32Array(24 * 3), 3).setUsage(T.DynamicDrawUsage));
      return new T.Line(g3, new T.LineBasicMaterial({ color:0xffe94d, transparent:true, opacity:.95 }));
    });
    playerViews = [buildPlayerView(), buildPlayerView()];
    ready = true;
    if(modelDialog.open)paintFigure();
    applyStage(true); onResize(); applyVisibility();
    loadKenneyDeco();
  }

  /* ── Kenney Nature Kit（CC0）装飾 ──
     lib/kenney_nature.b64（RPGと共用の GLB 連結パック、出典・ライセンスは
     lib/kenney_nature_LICENSE.txt）を自前パーサで読み、モデルごとに
     頂点カラー付きジオメトリへマージして InstancedMesh 化する。
     葉色は脱色気味に焼き、ステージごとの instanceColor ティントで染め分ける。 */
  var KENNEY_PACK = [
    ['tree_default',0,6960],['tree_oak',6960,10640],['tree_pineDefaultA',17600,10932],
    ['tree_pineRoundA',28532,10504],['tree_cone',39036,8024],['tree_fat',47060,4264],
    ['tree_small',51324,4916],['tree_palm',56240,9884],['tree_default_fall',66124,12252],
    ['tree_default_dark',78376,6968],['tree_pineTallA',85344,5400],['rock_largeA',90744,5572],
    ['rock_largeC',96316,5280],['rock_smallA',101596,2496],['rock_tallA',104092,8492],
    ['stone_largeA',112584,4944],['plant_bush',117528,3144],['plant_bushSmall',120672,2288],
    ['plant_bushLarge',122960,4596],['flower_redA',127556,5340],['flower_yellowA',132896,5352],
    ['flower_purpleA',138248,5344],['mushroom_red',143592,3920],['mushroom_tanGroup',147512,8536],
    ['sign',156048,4180],['log',164528,10372],['stump_round',174900,4308],
    ['campfire_stones',179208,12156],['cactus_tall',207780,6800],['statue_obelisk',216708,3624]
  ];
  var kenneyMeshes = {}, kenneyReady = false, kenneyLoading = false;
  /* ステージ別装飾セット [モデル, 重み, 基準スケール] とティント */
  var DECO_SETS = {
    grass:  { fol:[.66,.92,.7], rock:[.92,.95,1.0], items:[
      ['fir',.2,78],['fir',.14,92],['fir',.12,74],['plant_bushLarge',.15,120],
      ['rock_smallA',.1,110],['mushroom_tanGroup',.08,150],['stump_round',.07,120],['log',.07,110],['flower_purpleA',.07,120]] },
    beach:  { fol:[.85,1.05,.75], rock:[1.12,.98,.78], items:[
      ['tree_palm',.26,96],['plant_bush',.16,120],['rock_largeA',.14,105],['flower_yellowA',.12,120],
      ['log',.12,110],['cactus_tall',.1,120],['stone_largeA',.1,105]] },
    bamboo: { fol:[.6,1.12,.68], rock:[.85,.95,.9], items:[
      ['tree_pineTallA',.3,118],['tree_cone',.2,104],['mushroom_red',.12,150],['stone_largeA',.12,100],
      ['plant_bushLarge',.12,120],['sign',.07,120],['statue_obelisk',.07,104]] },
    volcano:{ fol:[.5,.34,.3], rock:[.88,.6,.48], items:[
      ['rock_tallA',.26,112],['rock_largeC',.2,108],['statue_obelisk',.14,104],['stump_round',.12,120],
      ['campfire_stones',.14,130],['tree_default_dark',.14,92]] },
    snow:   { fol:[.72,.95,1.18], rock:[.95,1.02,1.12], items:[
      ['tree_pineDefaultA',.3,104],['tree_pineRoundA',.22,104],['rock_largeA',.16,105],
      ['stone_largeA',.14,100],['plant_bush',.1,120],['log',.08,110]] },
    void:   { fol:[.85,.62,1.35], rock:[.8,.72,1.15], items:[
      ['statue_obelisk',.28,112],['rock_tallA',.24,112],['mushroom_red',.14,150],
      ['flower_purpleA',.14,120],['tree_default_dark',.2,92]] },
    sakura: { fol:[1.25,.82,1.05], rock:[1.02,.94,1.0], items:[
      ['tree_default_fall',.34,94],['flower_redA',.16,120],['plant_bushLarge',.16,120],
      ['stone_largeA',.12,100],['sign',.1,120],['flower_purpleA',.12,120]] },
    aurora: { fol:[.54,1.26,1.36], rock:[.75,1.08,1.35], items:[
      ['statue_obelisk',.24,112],['stone_largeA',.24,98],['tree_small',.16,86],
      ['flower_purpleA',.16,120],['plant_bush',.2,100]] },
    tenku:  { fol:[1.12,.95,1.22], rock:[1.05,.98,1.1], items:[
      ['statue_obelisk',.24,112],['tree_small',.2,90],['flower_yellowA',.16,120],
      ['stone_largeA',.16,100],['plant_bush',.12,120],['flower_purpleA',.12,120]] }
  };
  function kenneyRemap(name, r, g, b){
    if (name === 'tree_default_fall' && r > .8 && g > .4 && g < .75) return [.99, .66, .8]; /* 桜色へ */
    if (g > r * 1.12 && g >= b * .92) { /* 葉・草: 落ち着いた緑に焼いてティントで染める */
      var l = Math.min(1, g);
      return [.34 + .26 * l, .62 + .24 * l, .38 + .24 * l];
    }
    if (r > g && g > b && r > .55) return [.52, .36, .24]; /* 幹・木材 */
    if (Math.abs(r - g) < .14 && Math.abs(g - b) < .18) return [r * 1.12, g * 1.12, b * 1.14]; /* 岩・石 */
    return [r, g, b]; /* 花・キノコ等の鮮やかな色はそのまま */
  }
  function parseGlb(bytes, off, len, name){
    var dv = new DataView(bytes.buffer, bytes.byteOffset + off, len);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not glb');
    var jsonLen = dv.getUint32(12, true);
    var json = JSON.parse(new TextDecoder().decode(bytes.subarray(off + 20, off + 20 + jsonLen)));
    var binOff = off + 20 + jsonLen + 8;
    function accessor(idx){
      var acc = json.accessors[idx], bv = json.bufferViews[acc.bufferView];
      var comp = { 5126:Float32Array, 5123:Uint16Array, 5125:Uint32Array, 5121:Uint8Array }[acc.componentType];
      var ncomp = { SCALAR:1, VEC2:2, VEC3:3, VEC4:4 }[acc.type];
      var start = binOff + (bv.byteOffset || 0) + (acc.byteOffset || 0);
      /* Kenney GLB は位置+法線インターリーブ（byteStride=24）なので剥がして読む */
      var compSize = comp.BYTES_PER_ELEMENT;
      var stride = bv.byteStride || compSize * ncomp;
      var srcLen = Math.floor((bv.byteLength - (acc.byteOffset || 0)) / compSize);
      var src = new comp(bytes.buffer, bytes.byteOffset + start, srcLen);
      var out = new comp(acc.count * ncomp), step = stride / compSize;
      for (var i = 0; i < acc.count; i++)
        for (var j = 0; j < ncomp; j++) out[i * ncomp + j] = src[i * step + j];
      return { arr:out, ncomp:ncomp, count:acc.count };
    }
    var posA = [], norA = [], colA = [];
    var m4 = new T.Matrix4(), nm = new T.Matrix3(), v = new T.Vector3();
    function walk(nodeIdx, parentM){
      var node = json.nodes[nodeIdx];
      var local = new T.Matrix4();
      if (node.matrix) local.fromArray(node.matrix);
      else local.compose(
        new T.Vector3().fromArray(node.translation || [0, 0, 0]),
        new T.Quaternion().fromArray(node.rotation || [0, 0, 0, 1]),
        new T.Vector3().fromArray(node.scale || [1, 1, 1]));
      var world = new T.Matrix4().multiplyMatrices(parentM, local);
      if (node.mesh != null) {
        json.meshes[node.mesh].primitives.forEach(function(prim){
          var pos = accessor(prim.attributes.POSITION);
          var nor = prim.attributes.NORMAL != null ? accessor(prim.attributes.NORMAL) : null;
          var idx = prim.indices != null ? accessor(prim.indices) : null;
          var mat = json.materials && prim.material != null ? json.materials[prim.material] : null;
          var bc = mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorFactor;
          var rgb = bc ? kenneyRemap(name, bc[0], bc[1], bc[2]) : [.95, .9, .82];
          nm.getNormalMatrix(world);
          var n = idx ? idx.count : pos.count;
          for (var i = 0; i < n; i++) {
            var vi = idx ? idx.arr[i] : i;
            v.set(pos.arr[vi * 3], pos.arr[vi * 3 + 1], pos.arr[vi * 3 + 2]).applyMatrix4(world);
            posA.push(v.x, v.y, v.z);
            if (nor) {
              v.set(nor.arr[vi * 3], nor.arr[vi * 3 + 1], nor.arr[vi * 3 + 2]).applyMatrix3(nm).normalize();
              norA.push(v.x, v.y, v.z);
            } else norA.push(0, 1, 0);
            colA.push(rgb[0], rgb[1], rgb[2]);
          }
        });
      }
      (node.children || []).forEach(function(c){ walk(c, world); });
    }
    var sceneDef = json.scenes[json.scene || 0];
    sceneDef.nodes.forEach(function(n){ walk(n, new T.Matrix4()); });
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(posA, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(norA, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colA, 3));
    return geo;
  }
  function loadKenneyDeco(){
    if (kenneyReady || kenneyLoading || !window.fetch) return;
    kenneyLoading = true;
    fetch('lib/kenney_nature.b64').then(function(r){
      if (!r.ok) throw new Error('kenney fetch ' + r.status);
      return r.text();
    }).then(function(b64){
      var bin = atob(b64.replace(/\s+/g, ''));
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      KENNEY_PACK.forEach(function(entry){
        try {
          var m = makeInst(parseGlb(bytes, entry[1], entry[2], entry[0]), vcMat(), 220);
          m.visible = false;
          kenneyMeshes[entry[0]] = m;
        } catch (e) { /* 個別モデル失敗はそのモデルだけ欠ける */ }
      });
      kenneyReady = Object.keys(kenneyMeshes).length > 0;
      if(kenneyReady)kenneyMeshes.fir=inst.fir;
      decoTileX = 1e9; /* 次フレームで配置し直す */
    }).catch(function(){ kenneyLoading = false; /* フォールバック装飾のまま継続 */ });
  }

  function applyStage(force){
    if (!ready || (!force && curStage === S.stage)) return;
    curStage = S.stage;
    var pal = stageDef().pal;
    scene.background = new T.Color(pal.top);
    scene.fog = new T.FogExp2(new T.Color(pal.top).getHex(), .00036);
    if (groundTex) groundTex.dispose();
    groundTex = groundTexture(pal);
    ground.material.map = groundTex; ground.material.needsUpdate = true;
    moon.material.color.set(pal.skyCol);
    decoTileX = 1e9; /* 装飾を作り直す */
  }

  function rebuildDeco(fx0, fy0){
    var tx = Math.round(fx0 / 170), ty = Math.round(fy0 / 170);
    if (tx === decoTileX && ty === decoTileY) return;
    decoTileX = tx; decoTileY = ty;
    var set = DECO_SETS[S.stage] || DECO_SETS.grass;
    var gx, gy, h, x, y, s, shadeCount=0;
    function cast(x,z,width){
      setInst(inst.decoShade,shadeCount++,x-width*.094,.25,z-width*.082,
        width*1.22,1,width*.85,-.6);
    }
    if (kenneyReady) {
      decoMeshes.forEach(function(m){ m.visible = false; m.count = 0; });
      var counts = {};
      Object.keys(kenneyMeshes).forEach(function(name){ counts[name] = 0; kenneyMeshes[name].visible = false; });
      var totalW = 0;
      set.items.forEach(function(it){ totalW += it[1]; });
      for (gx = tx - 6; gx <= tx + 6; gx++) for (gy = ty - 6; gy <= ty + 6; gy++) {
        h = hash2(gx * 3 + 11, gy * 5 + 7);
        if (h < .47) continue;
        var pick = hash2(gx + 61, gy - 37) * totalW, item = set.items[0];
        for (var ii = 0; ii < set.items.length; ii++) {
          pick -= set.items[ii][1];
          if (pick <= 0) { item = set.items[ii]; break; }
        }
        var mesh = kenneyMeshes[item[0]];
        if (!mesh || counts[item[0]] >= 220) continue;
        x = gx * 170 + hash2(gx, gy) * 140;
        y = gy * 170 + hash2(gy, gx + 99) * 140;
        /* 背景装飾は拾えるジェムより暗く小さく: 石系は0.62倍・輝度0.45倍、
           花・キノコも0.8倍・0.68倍に落として前景と階層を分ける */
        var isRock = /^(rock|stone|statue|campfire)/.test(item[0]);
        var isSmall = /^(flower|mushroom)/.test(item[0]);
        s = item[2] * (.78 + hash2(gx + 40, gy) * .55) * (isRock ? .62 : isSmall ? .8 : 1);
        dummy.position.set(x, 0, y);
        dummy.rotation.set(0, hash2(gx, gy + 3) * TAU, 0);
        dummy.scale.set(s, s * (.9 + hash2(gx - 8, gy + 4) * .3), s);
        dummy.updateMatrix();
        mesh.setMatrixAt(counts[item[0]], dummy.matrix);
        cast(x,y,s*(isSmall?.31:isRock?.76:1.01));
        var tint = /^(tree|plant|cactus)/.test(item[0]) ? set.fol
          : isRock ? set.rock : [1, 1, 1];
        var vary = (.88 + hash2(gx + 17, gy + 23) * .24) * (isRock ? .45 : isSmall ? .68 : .92);
        tmpC.setRGB(tint[0] * vary, tint[1] * vary, tint[2] * vary);
        mesh.setColorAt(counts[item[0]], tmpC);
        counts[item[0]]++;
      }
      Object.keys(kenneyMeshes).forEach(function(name){
        var m = kenneyMeshes[name];
        m.count = counts[name]; m.visible = counts[name] > 0;
        if (counts[name] > 0) uploadInst(m, counts[name]);
      });
    } else {
      /* フォールバック: プロシージャル針葉樹・結晶・石柱 */
      var fcounts = [0, 0, 0];
      for (gx = tx - 6; gx <= tx + 6; gx++) for (gy = ty - 6; gy <= ty + 6; gy++) {
        h = hash2(gx * 3 + 11, gy * 5 + 7);
        if (h < .45) continue;
        var kind = h < .72 ? 0 : (h < .88 ? 1 : 2);
        if (fcounts[kind] >= 240) continue;
        x = gx * 170 + hash2(gx, gy) * 140;
        y = gy * 170 + hash2(gy, gx + 99) * 140;
        s = (.8 + hash2(gx + 40, gy) * .65) * (kind === 1 ? .7 : kind === 2 ? .8 : 1);
        dummy.position.set(x, 0, y);
        dummy.rotation.set(0, hash2(gx, gy + 3) * TAU, 0);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        decoMeshes[kind].setMatrixAt(fcounts[kind], dummy.matrix);
        cast(x,y,s*78);
        var ft = kind === 0 ? set.fol : kind === 1 ? [.42, .42, .5] : set.rock;
        var fdim = kind === 2 ? .5 : 1;
        tmpC.setRGB(ft[0] * fdim, ft[1] * fdim, ft[2] * fdim);
        decoMeshes[kind].setColorAt(fcounts[kind], tmpC);
        fcounts[kind]++;
      }
      decoMeshes.forEach(function(m, i){
        m.count = fcounts[i]; m.visible = fcounts[i] > 0;
        if (fcounts[i] > 0) uploadInst(m, fcounts[i]);
      });
    }
    finishInst(inst.decoShade,shadeCount);
    /* 小物レイヤー: 草むら（細かい密度感を1ドローコールで） */
    var grassN = 0, gtx = Math.round(fx0 / 88), gty = Math.round(fy0 / 88);
    for (gx = gtx - 11; gx <= gtx + 11 && grassN < 520; gx++)
      for (gy = gty - 11; gy <= gty + 11 && grassN < 520; gy++) {
        if (hash2(gx * 7 + 3, gy * 11 + 5) < (S.stage==='grass'?.36:.7)) continue;
        x = gx * 88 + hash2(gx + 31, gy) * 72;
        y = gy * 88 + hash2(gy + 47, gx) * 72;
        s = .75 + hash2(gx + 53, gy + 59) * .8;
        dummy.position.set(x, 0, y);
        dummy.rotation.set(0, hash2(gx, gy + 71) * TAU, 0);
        dummy.scale.set(s, s * (0.85 + hash2(gx + 67, gy) * .5), s);
        dummy.updateMatrix();
        inst.grass.setMatrixAt(grassN, dummy.matrix);
        var gv = .8 + hash2(gx + 73, gy + 79) * .4;
        tmpC.setRGB(set.fol[0] * gv, set.fol[1] * gv, set.fol[2] * gv);
        inst.grass.setColorAt(grassN, tmpC);
        grassN++;
      }
    inst.grass.count = grassN; inst.grass.visible = grassN > 0;
    if (grassN > 0) uploadInst(inst.grass, grassN);
  }

  function setInst(mesh, idx, x, y, z, sx, sy, sz, ry, rx, rz){
    dummy.position.set(x, y, z); dummy.rotation.set(rx || 0, ry || 0, rz || 0); dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix(); mesh.setMatrixAt(idx, dummy.matrix);
  }
  /* 部分アップロード: needsUpdateだけだと容量全体（敵29種×400等で毎フレーム約507KB、
     装飾再構築時は約693KB）がGPUへ再送され移動中のカクつきになる。使用分だけ
     addUpdateRangeでまとめて送る。 */
  function uploadInst(mesh, n){
    mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.clearUpdateRanges(); mesh.instanceColor.addUpdateRange(0, n * 3);
      mesh.instanceColor.needsUpdate = true;
    }
  }
  function finishInst(mesh, n){ mesh.count = n; uploadInst(mesh, n); }

  function draw(){
    if (!ready) return;
    var now = performance.now();
    applyStage(false);
    var shx = S.shake ? rand(-S.shake, S.shake) * .6 : 0, shy = S.shake ? rand(-S.shake, S.shake) * .6 : 0;
    var focus = localPlayer().alive ? localPlayer() : (alivePlayers()[0] || localPlayer());
    cam.x = focus.x - viewW / 2 + shx; cam.y = focus.y - viewH / 2 + shy; /* ガイド/レーダー計算と互換 */
    if (!camFocus.init || Math.hypot(focus.x - camFocus.x, focus.y - camFocus.y) > 700) { camFocus.x = focus.x; camFocus.y = focus.y; camFocus.init = true; }
    else { camFocus.x += (focus.x - camFocus.x) * .16; camFocus.y += (focus.y - camFocus.y) * .16; }
    var dist = Math.max(viewW, viewH) * .92 + 180;
    var cullR = dist * 1.15;
    var camH = viewH * .68 + 80, camBack = viewH * .54 + 64;
    camera.position.set(camFocus.x + shx, camH, camFocus.y + camBack + shy);
    camera.lookAt(camFocus.x + shx, 0, camFocus.y - viewH * .06 + shy);
    /* 地面はカメラ中心に常時追従し、テクスチャUVオフセットでワールド固定する。
       旧方式（180単位スナップ）はタイル周期 4400/14=314.3 と一致せず、移動のたび
       テクスチャ位相が最大134単位跳んで「切り替わる」ように見えた。UVオフセットは
       uniform更新のみで再アップロードなし（技法: three.js discourse の looping map /
       RepeatWrapping+offset による無限スクロール）。 */
    ground.position.set(camFocus.x, 0, camFocus.y);
    if (groundTex) {
      var gtile = 4400 / 14;
      groundTex.offset.set(((camFocus.x / gtile) % 1 + 1) % 1, ((-camFocus.y / gtile) % 1 + 1) % 1);
    }
    stars.position.set(camFocus.x, 0, camFocus.y);
    moon.position.set(camFocus.x - dist * .85, 620, camFocus.y - dist * 1.35);
    sparkPoints.position.set(camFocus.x, Math.sin(now / 900) * 8, camFocus.y);
    sparkPoints.rotation.y = now / 60000;
    var magic = scene.getObjectByName('magic');
    if (magic) magic.position.set(focus.x, 90, focus.y);
    rebuildDeco(camFocus.x, camFocus.y);

    /* ── 敵（種ごと専用モデル＋種別アニメーション） ── */
    var cnt = {}, crownN = 0, shadowN = 0, hpN = 0, wingN = 0, ringN = 0;
    Object.keys(inst.enemy).forEach(function(t){ cnt[t] = 0; });
    var qYaw = new T.Quaternion(), qFlap = new T.Quaternion();
    var AXIS_Y = new T.Vector3(0, 1, 0), AXIS_Z = new T.Vector3(0, 0, 1);
    for (var ei = 0; ei < enemies.length; ei++) {
      var e = enemies[ei];
      if (Math.abs(e.x - camFocus.x) > cullR || Math.abs(e.y - camFocus.y) > cullR) continue;
      var mesh = inst.enemy[e.type] || inst.enemy.slime;
      var idx = cnt[e.type] != null ? cnt[e.type]++ : cnt.slime++;
      if (idx >= 400) continue;
      var flyH = FLY[e.type] || 0;
      var t = e.type, ph = e.wob || 0;
      /* 種別モーション: 跳ね・うねり・よちよち・回転・浮遊 */
      var hop = 0, squash = 1, roll = Math.sin(now / 210 + ph) * .05, pitch = 0, yawOff = 0;
      if (t === 'slime' || t === 'slimeS' || t === 'magma' || t === 'ameba' || t === 'amebaS') {
        var sq = Math.sin(now / 135 + ph);
        hop = Math.abs(Math.sin(now / 135 + ph + .6)) * e.r * .34;
        squash = 1 + sq * .16;
      } else if (t === 'frog') {
        hop = Math.pow(Math.abs(Math.sin(now / 240 + ph)), 1.6) * e.r * .95;
        pitch = Math.sin(now / 240 + ph) * .22;
        squash = 1 + Math.sin(now / 240 + ph + 1.2) * .1;
      } else if (t === 'penguin' || t === 'kappa' || t === 'snowman') {
        roll = Math.sin(now / 150 + ph) * .17;
        hop = Math.abs(Math.sin(now / 150 + ph)) * e.r * .12;
      } else if (t === 'mouse' || t === 'icefox' || t === 'imp') {
        hop = Math.abs(Math.sin(now / 95 + ph)) * e.r * .3;
        pitch = .14 + Math.sin(now / 95 + ph) * .08;
      } else if (t === 'jelly') {
        squash = 1 + Math.sin(now / 190 + ph) * .2;
        hop = Math.sin(now / 260 + ph) * e.r * .22;
      } else if (t === 'ghost' || t === 'wraith' || t === 'lantern') {
        hop = Math.sin(now / 330 + ph) * e.r * .3;
        roll = Math.sin(now / 270 + ph) * .12;
      } else if (t === 'starbit' || t === 'tenbit') {
        hop = Math.sin(now / 210 + ph) * e.r * .34;
        yawOff = Math.sin(now / 480 + ph) * .7;
        roll = Math.sin(now / 300 + ph) * .3;
      } else if (t === 'crab') {
        yawOff = Math.sin(now / 380 + ph) * .85;
        hop = Math.abs(Math.sin(now / 120 + ph)) * e.r * .14;
      } else if (t === 'golem' || t === 'meteor' || t === 'armor' || t === 'shell') {
        hop = Math.abs(Math.sin(now / 300 + ph)) * e.r * .07;
        roll = Math.sin(now / 300 + ph) * .055;
      } else if (t === 'boss' || t === 'miniboss') {
        hop = Math.sin(now / 420 + ph) * e.r * .08;
        roll = Math.sin(now / 520 + ph) * .045;
      } else if (flyH) {
        hop = Math.sin(now / 170 + ph) * e.r * .3;
        pitch = .16;
      } else {
        hop = Math.abs(Math.sin(now / 160 + ph)) * e.r * .18;
      }
      if (e.freezeT > 0) { hop = 0; squash = 1; roll = 0; }
      var bodyY = flyH + hop;
      var yaw = Math.atan2(focus.x - e.x, focus.y - e.y) + yawOff;
      setInst(mesh, idx, e.x, bodyY, e.y,
        e.r * squash, e.r * (2 - squash), e.r * squash, yaw, pitch, roll);
      /* ティント（頂点カラーへの乗算）: 金・凍結・鈍足・被弾フラッシュ */
      if (e.gold) tmpC.setRGB(1.75, 1.32, .42);
      else if (e.freezeT > 0) tmpC.setRGB(.62, .88, 1.3);
      else if (e.slowT > 0) tmpC.setRGB(.78, .95, 1.18);
      else tmpC.setRGB(1, 1, 1);
      if (e.flash > 0) {
        var fl = Math.min(1, e.flash * 9);
        tmpC.setRGB(tmpC.r + (2.4 - tmpC.r) * fl, tmpC.g + (2.4 - tmpC.g) * fl, tmpC.b + (2.4 - tmpC.b) * fl);
      }
      mesh.setColorAt(idx, tmpC);
      /* 翼（羽ばたき） */
      var wing = WINGED[t];
      if (wing && wingN < 398) {
        var flap = .18 + Math.sin(now / wing.spd + ph * 3) * .78;
        var ws = e.r * wing.s;
        qYaw.setFromAxisAngle(AXIS_Y, yaw);
        for (var s2 = -1; s2 <= 1; s2 += 2) {
          qFlap.setFromAxisAngle(AXIS_Z, flap);
          dummy.quaternion.copy(qYaw).multiply(qFlap);
          var rx = Math.cos(yaw), rz = -Math.sin(yaw), fx2 = Math.sin(yaw), fz2 = Math.cos(yaw);
          dummy.position.set(
            e.x + rx * e.r * .52 * s2 - fx2 * e.r * .12,
            bodyY + e.r * (t === 'bee' ? 1.32 : 1.18),
            e.y + rz * e.r * .52 * s2 - fz2 * e.r * .12);
          dummy.scale.set(s2 * ws, ws, ws);
          dummy.updateMatrix();
          inst.wings.setMatrixAt(wingN, dummy.matrix);
          tmpC2.copy(col(wing.col));
          if (e.flash > 0) tmpC2.lerp(col('#ffffff'), Math.min(1, e.flash * 9));
          inst.wings.setColorAt(wingN, tmpC2);
          wingN++;
        }
        dummy.rotation.set(0, 0, 0);
      }
      var headY = bodyY + e.r * (EHEIGHT[t] || 2);
      if (e.elite && crownN < 400) {
        setInst(inst.crowns, crownN++, e.x, headY + 6 + Math.sin(now / 260 + ph) * 3, e.y,
          e.r * .95, e.r * .95, e.r * .95, now / 520 + ph, 0, 0);
      }
      if ((e.elite || t === 'boss' || t === 'miniboss') && ringN < 64) {
        var rr2 = e.r * (1.5 + Math.sin(now / 300 + ph) * .1);
        setInst(inst.rings, ringN, e.x, 1.6, e.y, rr2, rr2, 1, 0, -Math.PI / 2, 0);
        inst.rings.setColorAt(ringN, col(t === 'boss' ? '#ff5c8a' : '#ffd94d'));
        ringN++;
      }
      if (shadowN < 420)
        setInst(inst.shadows, shadowN++, e.x, .8, e.y,
          e.r * (flyH ? .82 : 1.04), e.r * (flyH ? .82 : 1.04), 1, 0, -Math.PI / 2, 0);
      if (e.hp < e.maxHp && t !== 'boss' && hpN < 400) {
        /* 中ボスは頭上バーも大きく太く（残量が一目で読めること） */
        var big = (t === 'miniboss');
        var w = big ? Math.max(92, e.r * 2.6) : Math.max(30, e.r * 1.8);
        var frac = Math.max(0, e.hp / e.maxHp), hy = headY + (big ? 18 : 13);
        dummy.position.set(e.x, hy, e.y); dummy.quaternion.copy(camera.quaternion); dummy.scale.set(w, big ? 10 : 5.5, 1);
        dummy.updateMatrix(); inst.hpBg.setMatrixAt(hpN, dummy.matrix);
        tmpV.setFromMatrixColumn(camera.matrix, 0);
        dummy.position.set(e.x - tmpV.x * w * (1 - frac) / 2, hy - tmpV.y * w * (1 - frac) / 2, e.y - tmpV.z * w * (1 - frac) / 2);
        dummy.scale.set(Math.max(.1, w * frac), big ? 7 : 3.6, 1); dummy.updateMatrix();
        inst.hpFg.setMatrixAt(hpN, dummy.matrix);
        /* makeInst の instanceColor は0初期化で、色を入れないと材質色×0=黒になる
           （前景が黒く潰れて見えなかった真因。v229修正） */
        tmpC2.setRGB(1, 1, 1);
        inst.hpBg.setColorAt(hpN, tmpC2); inst.hpFg.setColorAt(hpN, tmpC2);
        dummy.rotation.set(0, 0, 0); hpN++;
      }
    }
    Object.keys(inst.enemy).forEach(function(t){
      inst.enemy[t].visible = cnt[t] > 0;
      finishInst(inst.enemy[t], Math.min(cnt[t], 400));
    });
    inst.wings.visible = wingN > 0;
    finishInst(inst.wings, wingN);
    finishInst(inst.crowns, crownN); finishInst(inst.rings, ringN);
    finishInst(inst.shadows, shadowN); finishInst(inst.hpBg, hpN); finishInst(inst.hpFg, hpN);

    /* ── ジェム・敵弾・毒雲 ── */
    var gemN = 0;
    for (var gi = 0; gi < gems.length && gemN < 460; gi++) {
      var g = gems[gi];
      if (Math.abs(g.x - camFocus.x) > cullR || Math.abs(g.y - camFocus.y) > cullR) continue;
      var gs = g.val >= 25 ? 15 : g.val >= 5 ? 11.4 : 8.6;
      var gemCol = g.val >= 25 ? '#ff6ce5' : g.val >= 5 ? '#4dff88' : '#39d5ff';
      var bob = Math.sin(now / 240 + (g.ph || 0));
      setInst(inst.gems, gemN, g.x, 22 + bob * 4.6, g.y,
        gs, gs, gs, now / 300 + (g.ph || 0), 0, Math.sin(now / 340 + (g.ph || 0)) * .14);
      tmpC.copy(col(gemCol)).multiplyScalar(1.35);
      inst.gems.setColorAt(gemN, tmpC);
      var gr2 = gs * (1.6 + bob * .22);
      setInst(inst.gemGlow, gemN, g.x, 1.5, g.y, gr2, gr2, 1, 0, -Math.PI / 2, 0);
      inst.gemGlow.setColorAt(gemN, tmpC);
      setInst(inst.gemBeam, gemN, g.x, 30, g.y, gs, 60, gs, 0, 0, 0);
      inst.gemBeam.setColorAt(gemN, col(gemCol));
      gemN++;
    }
    finishInst(inst.gemGlow, gemN);
    finishInst(inst.gemBeam, gemN);
    finishInst(inst.gems, gemN);
    var esN = 0;
    for (var si = 0; si < eshots.length && esN < 180; si++) {
      var sh = eshots[si];
      setInst(inst.eshots, esN++, sh.x, 24, sh.y, 1 + Math.sin(now / 90 + si) * .18, 1, 1, 0, 0, 0);
    }
    finishInst(inst.eshots, esN);
    var clN = 0;
    for (var ci = 0; ci < clouds.length && clN < 90; ci++) {
      var c = clouds[ci];
      setInst(inst.clouds, clN++, c.x, 16, c.y, c.r, c.r * .42, c.r, now / 1400 + ci, 0, 0);
    }
    finishInst(inst.clouds, clN);

    /* ── 弾・範囲 ── */
    var pc = { octa:0, sphere:0, cone:0, box:0, disc:0 };
    for (var pi = 0; pi < projs.length; pi++) {
      var p = projs[pi], pf = projFamily(p.type);
      if (pc[pf] >= 340) continue;
      if (Math.abs(p.x - camFocus.x) > cullR || Math.abs(p.y - camFocus.y) > cullR) continue;
      var pidx = pc[pf]++;
      var big = p.big ? 1.55 : 1;
      if (pf === 'disc') {
        var rr = (p.r || 90) * (p.type === 'wave' ? 1 : .98);
        setInst(inst.pDisc, pidx, p.x, 2.2, p.y, rr, rr, 1, 0, -Math.PI / 2, 0);
      } else if (pf === 'box') {
        setInst(inst.pBox, pidx, p.x, p.type === 'turret' ? 17 : 10, p.y, 11 * big, 11 * big, 11 * big, (p.spin || 0) + now / 900, 0, 0);
      } else if (pf === 'cone') {
        dummy.position.set(p.x, 27, p.y);
        tmpV.set(p.vx || 1, 0, p.vy || 0).normalize();
        dummy.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), tmpV);
        dummy.scale.set(11 * big, 13 * big, 11 * big); dummy.updateMatrix();
        inst.pCone.setMatrixAt(pidx, dummy.matrix); dummy.rotation.set(0, 0, 0);
      } else if (pf === 'sphere') {
        var py = p.type === 'mfall' ? 26 + Math.max(0, (p.fallT || 0)) * 420 : 27 + Math.sin(now / 180 + (p.seed || 0)) * 4;
        setInst(inst.pSphere, pidx, p.x, py, p.y, 11 * big, 11 * big, 11 * big, now / 300, 0, 0);
      } else {
        setInst(inst.pOcta, pidx, p.x, 27 + Math.sin(now / 160 + pi) * 3, p.y, 10.5 * big, 14 * big, 10.5 * big, now / 130 + pi, now / 210, 0);
      }
      var mesh = pf === 'octa' ? inst.pOcta : pf === 'sphere' ? inst.pSphere : pf === 'cone' ? inst.pCone : pf === 'box' ? inst.pBox : inst.pDisc;
      mesh.setColorAt(pidx, col(PROJ_COL[p.type] || '#ffe94d'));
    }
    finishInst(inst.pOcta, pc.octa); finishInst(inst.pSphere, pc.sphere); finishInst(inst.pCone, pc.cone);
    finishInst(inst.pBox, pc.box); finishInst(inst.pDisc, pc.disc);

    /* ── 宝箱・泉 ── */
    chestPool.forEach(function(cv, i){
      var pk = pickups[i];
      cv.g.visible = !!pk;
      if (pk) {
        cv.g.position.set(pk.x, 2.5 + Math.sin(now / 420 + (pk.ph || 0)) * 2.6, pk.y);
        cv.g.rotation.y = Math.sin(now / 900 + (pk.ph || 0)) * .22;
        cv.lid.rotation.x = -.05 - Math.max(0, Math.sin(now / 620 + (pk.ph || 0))) * .09;
        var pulse = 1 + Math.sin(now / 300 + (pk.ph || 0)) * .12;
        cv.ring.scale.set(pulse, pulse, 1);
        cv.glow.scale.setScalar(1 + Math.sin(now / 380 + (pk.ph || 0)) * .16);
        cv.beacon.material.opacity = .1 + Math.sin(now / 460 + (pk.ph || 0)) * .04;
      }
    });
    fountainPool.forEach(function(fv, i){
      var f = S.fountains[i];
      fv.g.visible = !!f;
      if (f) {
        var fs = f.r / 74;
        fv.g.position.set(f.x, 0, f.y);
        fv.g.scale.set(fs, fs, fs);
        fv.jet.scale.set(1, 1 + Math.sin(now / 240) * .14, 1);
        fv.jet.rotation.y = now / 1400;
        fv.drops.rotation.y = -now / 900;
        fv.drops.position.y = Math.sin(now / 300) * 3;
        fv.disc.material.opacity = .76 + Math.sin(now / 360) * .1;
        var frs = 1 + Math.sin(now / 320) * .045;
        fv.ring.scale.set(frs, frs, 1);
      }
    });

    /* ── プレイヤー＋周回武器 ── */
    var orbN = 0;
    activePlayers().forEach(function(pl, i){
      var v = playerViews[i];
      fillPlayerView(v, pl);
      v.root.visible = true;
      v.root.position.set(pl.x, 0, pl.y);
      var bobY = pl.moving ? Math.abs(Math.sin(now / 130)) * 4.5 : Math.sin(now / 480) * 1.6;
      v.inner.position.y = bobY;
      v.inner.rotation.y = Math.atan2(pl.dirX || 0, pl.dirY || 1);
      v.inner.rotation.x = pl.alive ? (pl.moving ? .1 : 0) : -1.25;
      var sq = pl.moving ? 1 + Math.sin(now / 130) * .045 : 1;
      v.inner.scale.set(1.28 * sq, 1.28 * (2 - sq), 1.28 * sq);
      if (pl.hurtT > 0) v.inner.scale.multiplyScalar(1.07);
      if (v.ringG) v.ringG.rotation.y = now / 1900;
      v.ring.material.opacity = pl.alive ? .55 + .3 * Math.sin(now / 300) : .2;
      if(v.wandStar){
        v.wandStar.rotation.set(-.32+.16*Math.sin(now/550),.38*Math.sin(now/670),.14*Math.sin(now/470));
        v.wandGlow.rotation.copy(v.wandStar.rotation);
        v.wandGlow.scale.setScalar(1+.045*Math.sin(now/320));
      }
      /* 関節アニメーション: 歩行の腕脚・詠唱の杖・尻尾・耳・帽子・翼 */
      var an = v.anim || {}, walk = Math.sin(now / 130), idle = Math.sin(now / 480);
      if (an.armL) an.armL.rotation.x = pl.moving ? walk * .8 : idle * .1;
      if (an.armR) an.armR.rotation.x = !pl.alive ? 0
        : (S.state === 'play' ? -.72 + Math.sin(now / 270) * .34 : (pl.moving ? -walk * .8 : -idle * .1));
      if (an.legL) an.legL.rotation.x = pl.moving ? -walk * .85 : 0;
      if (an.legR) an.legR.rotation.x = pl.moving ? walk * .85 : 0;
      if (an.tail) {
        an.tail.rotation.y = Math.sin(now / (pl.moving ? 210 : 520)) * .34;
        an.tail.rotation.x = pl.moving ? -.12 + Math.sin(now / 130) * .07 : Math.sin(now / 640) * .06;
      }
      if (an.hatTip) an.hatTip.rotation.z = Math.sin(now / (pl.moving ? 150 : 560)) * .13;
      var twitch = Math.sin(now / 880 + i * 2.1) > .965 ? Math.sin(now / 26) * .3 : 0;
      if(an.gaze){
        const blink=Math.min(1,Math.abs((now+i*739)%3600-3500)/100);
        an.gaze.scale.y=.045+.955*blink*blink*(3-2*blink);
      }
      if (an.earL) an.earL.rotation.z = twitch;
      if (an.earR) an.earR.rotation.z = -twitch * .7;
      if (an.wingL && an.wingR) {
        var flapP = Math.sin(now / (pl.moving ? 150 : 330)) * .3;
        an.wingL.rotation.z = flapP; an.wingR.rotation.z = -flapP;
      }
      if (an.halo) { an.halo.rotation.z = now / 900; an.halo.position.y = an.halo.userData.base + Math.sin(now / 300)*.55; }
      if (an.aura) { an.aura.rotation.z = now / 620; an.aura.scale.setScalar(1 + Math.sin(now / 340) * .05); }
      if (S.state === 'title' || !pl.alive) return;
      /* 周回系（orbit/saw/morb/aura）を立体で再現 */
      [['orbit','lunaorb',pl.orbitAng,'#ffe9a8'], ['saw','gigasaw',pl.sawAng,'#c7d3e4'], ['morb','planetorb',pl.morbAng,'#c9a6ff']].forEach(function(spec){
        var w = pl.weapons.find(function(x){ return x.id === spec[0] || x.id === spec[1]; });
        if (!w) return;
        var st = WEAPONS[w.id].lv[w.lv - 1];
        for (var oi = 0; oi < st.count && orbN < 80; oi++) {
          var a = spec[2] + (oi / st.count) * TAU;
          var bs = (w.id === 'lunaorb' || w.id === 'gigasaw' || w.id === 'planetorb') ? 17 : 12;
          setInst(inst.orbit, orbN, pl.x + Math.cos(a) * st.radius, 30 + Math.sin(now / 220 + oi * 2) * 5, pl.y + Math.sin(a) * st.radius,
            bs, bs * 1.25, bs, now / 150 + oi, now / 200, 0);
          inst.orbit.setColorAt(orbN, col(spec[3])); orbN++;
        }
      });
      var aw = pl.weapons.find(function(x){ return x.id === 'uraura' || x.id === 'ursanct'; });
      if (aw && orbN < 80) {
        var ast = WEAPONS[aw.id].lv[aw.lv - 1];
        for (var ai = 0; ai < 8 && orbN < 80; ai++) {
          var aa = now / 900 + (ai / 8) * TAU;
          setInst(inst.orbit, orbN, pl.x + Math.cos(aa) * ast.radius * .94, 22 + Math.sin(now / 300 + ai) * 7, pl.y + Math.sin(aa) * ast.radius * .94, 8, 11, 8, now / 200, 0, 0);
          inst.orbit.setColorAt(orbN, col(aw.id === 'ursanct' ? '#ff9de2' : '#d9ccff')); orbN++;
        }
      }
    });
    if (!coopMode) playerViews[1].root.visible = false;
    finishInst(inst.orbit, orbN);

    /* ── fx ── */
    var used = { ring:0, sector:0, beam:0, pillar:0, stamp:0, bolt:0 };
    for (var fi = 0; fi < fx.length; fi++) {
      var f = fx[fi], al = clamp(f.ttl / (f.max || 1), 0, 1);
      if (f.type === 'ring' && used.ring < fxPool.ring.length) {
        var rm = fxPool.ring[used.ring++];
        rm.visible = true; rm.position.set(f.x, 3, f.y);
        var rs = f.r * (1.18 - al * .18); rm.scale.set(rs, rs, 1);
        rm.material.color.set(f.color || '#ffe94d'); rm.material.opacity = al * .85;
      } else if ((f.type === 'cone' || f.type === 'slash') && used.sector < fxPool.sector.length) {
        var sm = fxPool.sector[used.sector++];
        sm.visible = true; sm.position.set(f.x, 4, f.y);
        sm.rotation.y = -(f.ang || 0);
        var ss = (f.range || 120) * (f.full ? 1 : 1.05 - al * .1);
        sm.scale.set(ss, 1, ss);
        sm.material.color.set(f.type === 'cone' ? '#ff8a3d' : '#8a7dff'); sm.material.opacity = al * .5;
        if (f.full && used.ring < fxPool.ring.length) {
          var rm2 = fxPool.ring[used.ring++];
          rm2.visible = true; rm2.position.set(f.x, 5, f.y); rm2.scale.set(ss, ss, 1);
          rm2.material.color.set('#c9ccff'); rm2.material.opacity = al * .8;
        }
      } else if (f.type === 'beam' && used.beam < fxPool.beam.length) {
        var bm = fxPool.beam[used.beam++];
        bm.visible = true;
        bm.position.set(f.x + Math.cos(f.ang) * f.range / 2, 30, f.y + Math.sin(f.ang) * f.range / 2);
        bm.rotation.y = -f.ang;
        bm.scale.set(f.range, f.big ? 15 : 10, f.big ? 30 : 19);
        bm.material.color.set(f.big ? '#ff9de2' : '#b7a6ff'); bm.material.opacity = al * .6;
      } else if (f.type === 'pillar' && used.pillar < fxPool.pillar.length) {
        var pm = fxPool.pillar[used.pillar++];
        pm.visible = true; pm.position.set(f.x, 170, f.y); pm.material.opacity = al * .45;
      } else if (f.type === 'stamp' && used.stamp < fxPool.stamp.length) {
        var stm = fxPool.stamp[used.stamp++];
        stm.visible = true; stm.position.set(f.x, 2, f.y);
        var k2 = 1 - al, sc2 = (f.r || 100) * (1.3 - .3 * k2);
        stm.scale.set(sc2, sc2, sc2);
      } else if (f.type === 'bolt' && f.pts && f.pts.length > 1 && used.bolt < fxPool.bolt.length) {
        var lm = fxPool.bolt[used.bolt++];
        lm.visible = true; lm.material.opacity = al;
        var pos = lm.geometry.attributes.position, n = 0;
        for (var bi = 0; bi < f.pts.length && n < 24; bi++) {
          var pt = f.pts[bi];
          var lift = bi === f.pts.length - 1 ? 24 : 300 - bi * 40;
          pos.setXYZ(n++, pt.x + rand(-7, 7), Math.max(20, lift), pt.y + rand(-7, 7));
          if (bi < f.pts.length - 1 && n < 24) {
            var nx = f.pts[bi + 1];
            pos.setXYZ(n++, (pt.x + nx.x) / 2 + rand(-16, 16), 170, (pt.y + nx.y) / 2 + rand(-16, 16));
          }
        }
        lm.geometry.setDrawRange(0, n); pos.needsUpdate = true;
      }
    }
    Object.keys(fxPool).forEach(function(key){
      fxPool[key].forEach(function(m, i){ if (i >= used[key]) m.visible = false; });
    });

    /* ── パーティクル ── */
    var ppos = partPoints.geometry.attributes.position, pcol = partPoints.geometry.attributes.color, pn = 0;
    for (var ppi = 0; ppi < parts.length && pn < 560; ppi++) {
      var pt2 = parts[ppi];
      ppos.setXYZ(pn, pt2.x, 14 + (1 - clamp(pt2.ttl / pt2.max, 0, 1)) * 58 + (pt2.shape === 'star' ? 12 : 0), pt2.y);
      tmpC.set(pt2.color); pcol.setXYZ(pn, tmpC.r, tmpC.g, tmpC.b); pn++;
    }
    partPoints.geometry.setDrawRange(0, pn);
    ppos.clearUpdateRanges(); ppos.addUpdateRange(0, pn * 3); ppos.needsUpdate = true;
    pcol.clearUpdateRanges(); pcol.addUpdateRange(0, pn * 3); pcol.needsUpdate = true;

    PWStage.draw(window.THREE, renderer, scene, camera, 'survivors');
    drawOverlay(now);
  }

  function project(x, y, z){
    tmpV.set(x, z || 0, y).project(camera);
    return { x:(tmpV.x * .5 + .5) * viewW, y:(-tmpV.y * .5 + .5) * viewH, behind:tmpV.z > 1 };
  }
  function drawOverlay(now){
    octx.setTransform(DPR, 0, 0, DPR, 0, 0);
    octx.clearRect(0, 0, viewW, viewH);
    /* ダメージ数字・名前・ダウン表示（投影） */
    octx.textAlign = 'center';
    for (var i = 0; i < texts.length; i++) {
      var t = texts[i], pr = project(t.x, t.y, 56);
      if (pr.behind || pr.x < -70 || pr.x > viewW + 70 || pr.y < -40 || pr.y > viewH + 40) continue;
      octx.globalAlpha = clamp(t.ttl / t.max, 0, 1);
      octx.font = '900 ' + Math.round(t.size * (1 + .55 * (t.pop || 0))) + 'px sans-serif';
      octx.strokeStyle = 'rgba(0,0,0,.65)'; octx.lineWidth = 3.4;
      octx.strokeText(t.txt, pr.x, pr.y);
      octx.fillStyle = t.color; octx.fillText(t.txt, pr.x, pr.y);
    }
    octx.globalAlpha = 1;
    activePlayers().forEach(function(pl){
      var pr2 = project(pl.x, pl.y, 96);
      if (pr2.behind) return;
      if (!pl.alive) {
        octx.font = '900 20px sans-serif'; octx.globalAlpha = .6 + .3 * Math.sin(now / 200);
        octx.fillText('💫', pr2.x, pr2.y); octx.globalAlpha = 1;
      } else if (coopMode) {
        octx.font = '900 11px sans-serif';
        var label = (pl === localPlayer() ? '▼ ' : '') + CHARS[pl.char].name;
        octx.strokeStyle = 'rgba(0,0,0,.7)'; octx.lineWidth = 3; octx.strokeText(label, pr2.x, pr2.y);
        octx.fillStyle = pl === localPlayer() ? '#ffe9a8' : '#bfe9ff'; octx.fillText(label, pr2.x, pr2.y);
      }
    });
    /* 被弾フラッシュ・低HP警告 */
    if (S.hurtFlash > 0) { octx.fillStyle = 'rgba(255,45,70,' + (S.hurtFlash * .3) + ')'; octx.fillRect(0, 0, viewW, viewH); }
    var me = localPlayer();
    if (me.hp > 0 && me.hp < maxHp(me) * .25 && S.state === 'play') {
      octx.fillStyle = 'rgba(255,30,50,' + (.07 + .05 * Math.sin(now / 200)) + ')'; octx.fillRect(0, 0, viewW, viewH);
    }
    /* 宝箱ガイド・相方ガイド・レーダーは既存2D描画を流用（ctx差し替え） */
    var savedCtx = ctx; ctx = octx;
    try { drawChestGuides(now); drawPartnerGuide(now); drawRadar(now); } catch (e) {}
    ctx = savedCtx;
  }

  function onResize(){
    overlay.width = Math.floor(viewW * DPR); overlay.height = Math.floor(viewH * DPR);
    overlay.style.width = viewW + 'px'; overlay.style.height = viewH + 'px';
    if (!ready) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(viewW, viewH);
    camera.aspect = viewW / Math.max(1, viewH);
    camera.updateProjectionMatrix();
  }
  function applyVisibility(){
    btn.textContent = viewMode === '3d' ? '🧊 3D' : '🖼 2D';
    var pcv = document.getElementById('pixiCanvas');
    if (viewMode === '3d' && ready) {
      renderer.domElement.style.display = 'block'; overlay.style.display = 'block';
      if (pcv) pcv.style.display = 'none';
    } else {
      if (ready) renderer.domElement.style.display = 'none';
      overlay.style.display = 'none';
      if (pcv && typeof svPixi !== 'undefined' && svPixi) pcv.style.display = 'block';
    }
  }
  function ensureThree(){
    if (ready || loading || !window.PWLoadThree) return;
    loading = true;
    window.PWLoadThree().then(function(THREE){
      try { init(THREE); } catch (e) { ready = false; viewMode = '2d'; applyVisibility(); }
    }).catch(function(){ viewMode = '2d'; applyVisibility(); });
  }
  function setView(mode){
    viewMode = mode === '2d' ? '2d' : '3d';
    try { localStorage.setItem('pw_view_survivors', viewMode); } catch (e) {}
    if (viewMode === '3d') ensureThree();
    applyVisibility();
  }
  btn.addEventListener('click', function(){ setView(viewMode === '3d' ? '2d' : '3d'); });
  btn.addEventListener('touchstart', function(e){ e.stopPropagation(); }, { passive:true });
  // Show exactly the battle model, independently of ownership and formation.
  let fitting;
  function portrait(id,yaw,canvas){
    if(!ready||!CHARS[id])return false;
    if(!fitting){
      const root=new T.Scene(),target=new T.WebGLRenderTarget(512,512,{samples:2});
      target.texture.colorSpace=T.SRGBColorSpace;
      const cam=new T.OrthographicCamera(-46,46,46,-46,1,500);
      cam.position.set(0,50,200);cam.lookAt(0,40,0);
      root.add(new T.HemisphereLight(0xffeddb,0xcabaea,1.4));
      for(const [c,k,x,y,z] of [[0xfff4e3,2.1,-4,4,6],[0xfda4e4,3.2,3,6,-6],[0x80d6ff,2.2,-6,1,-4]]){
        const l=new T.DirectionalLight(c,k);l.position.set(x,y,z);root.add(l);
      }
      const view={inner:new T.Group(),ring:{material:{color:new T.Color()}}};
      root.add(view.inner);
      fitting={root,target,cam,view,raw:new Uint8Array(512*512*4)};
    }
    const {root,target,cam,view,raw}=fitting;
    fillPlayerView(view,{char:id});
    view.inner.rotation.y=yaw;
    view.anim.armR.rotation.x=-.33;view.anim.armL.rotation.z=-.2;
    if(view.wandStar){
      view.wandStar.rotation.set(.26,.08,-.14);
      view.wandGlow.rotation.copy(view.wandStar.rotation);
    }
    root.environment=scene.environment;root.environmentIntensity=.36;
    const previous=renderer.getRenderTarget(),color=renderer.getClearColor(new T.Color());
    const alpha=renderer.getClearAlpha();
    try{
      renderer.setRenderTarget(target);renderer.setClearColor(0,0);
      renderer.render(root,cam);
      renderer.readRenderTargetPixels(target,0,0,512,512,raw);
      const ctx=canvas.getContext('2d'),img=ctx.createImageData(512,512);
      for(let y=0;y<512;y++)img.data.set(raw.subarray(y*2048,(y+1)*2048),(511-y)*2048);
      ctx.putImageData(img,0,0);
      return true;
    }finally{
      renderer.setRenderTarget(previous);renderer.setClearColor(color,alpha);
    }
  }
  const modelDialog=document.getElementById('catModel');
  const catCanvas=document.getElementById('catCanvas');
  let yaw=.18,modelId,drag=null,queued=false;
  function paintFigure(){
    if(queued)return;
    queued=true;
    requestAnimationFrame(()=>{
      queued=false;
      if(!modelDialog.open)return;
      let ok=false;
      try{ok=portrait(modelId,yaw,catCanvas)}catch(e){console.warn('Character preview',e)}
      if(!ok){
        const c=catCanvas.getContext('2d');c.save();c.scale(512/104,512/104);
        drawCharIcon(catCanvas,modelId);c.restore();
      }
      modelDialog.querySelectorAll('[data-turn]').forEach(b=>b.disabled=!ok);
    });
  }
  function inspect(id){
    modelId=id;yaw=.18;
    document.getElementById('catModelLabel').textContent=CHARS[id].name;
    modelDialog.showModal();ensureThree();paintFigure();
  }
  for(const b of modelDialog.querySelectorAll('[data-turn]')){
    b.onclick=()=>{yaw+=Number(b.dataset.turn)*Math.PI/4;paintFigure()};
  }
  catCanvas.onpointerdown=e=>{if(e.isPrimary){drag={x:e.clientX,yaw};catCanvas.setPointerCapture(e.pointerId)}};
  catCanvas.onpointermove=e=>{if(drag&&e.isPrimary){yaw=drag.yaw+(e.clientX-drag.x)*.022;paintFigure()}};
  catCanvas.onlostpointercapture=()=>{drag=null};
  document.getElementById('catClose').onclick=()=>modelDialog.close();
  window.__sv3d = {
    inspect,
    active:function(){ return viewMode === '3d' && ready; },
    draw:draw, onResize:onResize, setView:setView,
    getView:function(){ return viewMode; },
    isReady:function(){ return ready; },
    _scene:function(){ return scene; }, _renderer:function(){ return renderer; },
    info:function(){ var lp = localPlayer(); return { state:S.state, time:S.time, kills:S.kills,
      enemies:enemies.length, gems:gems.length, projs:projs.length, px:Math.round(lp.x), py:Math.round(lp.y), hp:Math.round(lp.hp) }; }
  };
  applyVisibility();
  if (viewMode === '3d') ensureThree();
})();

/* ── メインループ ── */
let lastT = performance.now(), simDebt = 0;
const SIM_STEP = 1 / 60;
document.addEventListener('visibilitychange', () => { lastT = performance.now(); simDebt = 0; });
function frame(now){
  requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000; lastT = now;
  /* 軽量化: プレイ中だけ FPS を実測して自動品質に渡す（dt はクランプ前の生値） */
  if (S.state === 'play' || (NET.role === 'guest' && NET.inGame)) qSample(now, dt);
  else { qFrames = 0; qWindowT = 0; qUpStreak = 0; }
  dt = document.hidden ? 0 : Math.min(1, Math.max(0, dt));
  /* 音声ウォッチドッグ（約1秒ごと）。止まった AudioContext の resume と、無い/閉じた場合の
     再生成を試す（疑わしいコンテキストの作り直しはジェスチャ側の ensureAudio(true) が担当）。
     第18弾: 従来は AC が null だとウォッチドッグが何もせず、復旧トリガーが消える経路があった */
  if (now - (frame._aw || 0) > 1000) { frame._aw = now; if (!muted && (!AC || AC.state !== 'running')) ensureAudio(false); }
  /* 01/14: ヒットストップ（dt=0）とスローモーション（dt×0.35）。実時間dtでタイマーを進める */
  let jdt = dt;
  if (JUICE.hitstopT > 0) { JUICE.hitstopT -= dt; jdt = 0; }
  else if (JUICE.slowT > 0) { JUICE.slowT -= dt; jdt = dt * .35; }
  JUICE.tick(dt);
  if (NET.role === 'guest' && NET.inGame) {
    simDebt = 0;
    guestFrame(jdt);
  } else if (S.state === 'play') {
    simDebt += jdt;
    while (simDebt >= SIM_STEP && S.state === 'play') {
      simDebt -= SIM_STEP;
      update(SIM_STEP);
      if (JUICE.hitstopT > 0) { simDebt = 0; break; }
    }
    if (S.state !== 'play') simDebt = 0;
  } else {
    simDebt = 0;
    for (const f of fx) f.ttl -= dt;
    fx = fx.filter(f => f.ttl > 0); stepParts(dt);
  }
  draw();
}
requestAnimationFrame(frame);
updateHud();

/* ── Service Worker ── */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(() => {
      console.log('Service Worker registered!');
    }).catch(() => {});
  });
}

/* ═══════════════ メタ進行UI（キャラ選択・ショップ） ═══════════════ */
/* 第7弾: 人型キャラのアイコン（バストアップ） */
function drawCharIconHuman(c, ch){
  const isRua = ch.human === 'rua';
  const skin = isRua ? '#ffe6d4' : '#ffdcc0';
  const hair = isRua ? '#16161f' : '#0f0f15';
  c.save(); c.translate(52, 56);
  // 肩・服
  c.fillStyle = isRua ? '#1d1d28' : '#14141d';
  c.beginPath();
  c.moveTo(-27, 48); c.quadraticCurveTo(-25, 20, -13, 15); c.lineTo(13, 15); c.quadraticCurveTo(25, 20, 27, 48); c.closePath(); c.fill();
  if (isRua) {
    c.fillStyle = '#e9e9f2'; c.fillRect(-6, 16, 12, 11);
    c.fillStyle = '#0a0a10'; c.fillRect(-8, 12.6, 16, 3.4);
    c.fillStyle = '#e58bb1'; c.beginPath(); c.arc(0, 14.3, 3, 0, TAU); c.fill();
    // 第16弾: 猫耳（髪色の耳＋ピンクの内耳）。後ろ髪より先に描いて根元を隠す
    c.fillStyle = hair;
    c.beginPath(); c.moveTo(-21, -26); c.lineTo(-26, -48); c.lineTo(-4, -34); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(21, -26); c.lineTo(26, -48); c.lineTo(4, -34); c.closePath(); c.fill();
    c.fillStyle = ch.earIn;
    c.beginPath(); c.moveTo(-20.2, -30); c.lineTo(-23.4, -43.4); c.lineTo(-9.4, -34.4); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(20.2, -30); c.lineTo(23.4, -43.4); c.lineTo(9.4, -34.4); c.closePath(); c.fill();
    // 黒髪ボブの後ろ髪
    c.fillStyle = hair;
    c.beginPath();
    c.moveTo(-25.5, 24);
    c.quadraticCurveTo(-27.5, -6, -22.5, -24);
    c.quadraticCurveTo(-14, -43, 0, -43);
    c.quadraticCurveTo(14, -43, 22.5, -24);
    c.quadraticCurveTo(27.5, -6, 25.5, 24);
    c.quadraticCurveTo(0, 30, -25.5, 24);
    c.closePath(); c.fill();
  } else {
    c.fillStyle = '#2b2b38';
    c.beginPath(); c.moveTo(-7.5, 15); c.lineTo(0, 26); c.lineTo(7.5, 15); c.closePath(); c.fill();
    // 第16弾: 猫耳（髪色の耳＋内耳）。後ろ髪より先に描いて根元を隠す
    c.fillStyle = hair;
    c.beginPath(); c.moveTo(-17, -22); c.lineTo(-21, -44); c.lineTo(-3, -29); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(17, -22); c.lineTo(21, -44); c.lineTo(3, -29); c.closePath(); c.fill();
    c.fillStyle = ch.earIn;
    c.beginPath(); c.moveTo(-16.4, -25.6); c.lineTo(-19, -39.6); c.lineTo(-7.6, -29.4); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(16.4, -25.6); c.lineTo(19, -39.6); c.lineTo(7.6, -29.4); c.closePath(); c.fill();
    // 黒髪パーマの後ろ髪
    c.fillStyle = hair;
    c.beginPath();
    c.moveTo(-21, -2); c.quadraticCurveTo(-22.5, -24, -10, -33);
    c.quadraticCurveTo(0, -37, 10, -33);
    c.quadraticCurveTo(22.5, -24, 21, -2);
    c.quadraticCurveTo(10, -6, 0, -5.4);
    c.quadraticCurveTo(-10, -6, -21, -2);
    c.closePath(); c.fill();
  }
  // 顔
  c.fillStyle = skin; c.beginPath(); c.arc(0, -7, 19.5, 0, TAU); c.fill();
  c.beginPath(); c.arc(-19, -6, 4, 0, TAU); c.arc(19, -6, 4, 0, TAU); c.fill();
  if (isRua) {
    // 前髪（目の上）
    c.fillStyle = hair;
    c.beginPath();
    c.moveTo(-19.5, -9);
    c.quadraticCurveTo(-20, -29.5, 0, -30);
    c.quadraticCurveTo(20, -29.5, 19.5, -9);
    c.quadraticCurveTo(9.5, -14.8, 0, -14.2);
    c.quadraticCurveTo(-9.5, -14.8, -19.5, -9);
    c.closePath(); c.fill();
    // 星のヘアピン
    c.fillStyle = '#e58bb1';
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? 5 : 2.4, a = i * Math.PI / 5 - Math.PI / 2;
      const px = 17.5 + Math.cos(a) * rr, py = -21 + Math.sin(a) * rr;
      i === 0 ? c.moveTo(px, py) : c.lineTo(px, py);
    }
    c.closePath(); c.fill();
    // 大きな猫目
    for (const s of [-1, 1]) {
      c.fillStyle = '#241722';
      c.beginPath(); c.ellipse(s * 8.2, -5.4, 4.4, 6.2, 0, 0, TAU); c.fill();
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(s * 8.2 - 1.3, -7.6, 1.7, 0, TAU); c.fill();
      c.beginPath(); c.arc(s * 8.2 + 1.4, -3.4, .9, 0, TAU); c.fill();
      c.strokeStyle = '#241722'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(s * 12, -10.4); c.lineTo(s * 14, -12.2); c.stroke();
    }
    c.fillStyle = 'rgba(255,130,165,.5)';
    c.beginPath(); c.ellipse(-12.4, .6, 4.2, 2.2, 0, 0, TAU); c.ellipse(12.4, .6, 4.2, 2.2, 0, 0, TAU); c.fill();
    c.strokeStyle = '#c25e7e'; c.lineWidth = 2;
    c.beginPath(); c.arc(0, .4, 2.6, .25, Math.PI - .25); c.stroke();
  } else {
    // パーマのカール
    c.fillStyle = hair;
    const curls = [[-14.5, -24.5, 6.4], [-7.4, -28.5, 7.2], [0, -30, 7.6], [7.4, -28.5, 7.2], [14.5, -24.5, 6.4], [-10.5, -19.5, 5], [10.5, -19.5, 5], [0, -22.5, 5.6]];
    for (const [cx, cy, cr] of curls) { c.beginPath(); c.arc(cx, cy, cr, 0, TAU); c.fill(); }
    c.strokeStyle = '#17110d'; c.lineWidth = 2.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-12.4, -14.4); c.lineTo(-4.4, -15.2); c.moveTo(4.4, -15.2); c.lineTo(12.4, -14.4); c.stroke();
    for (const s of [-1, 1]) {
      c.fillStyle = '#17110d';
      c.beginPath(); c.ellipse(s * 8.2, -6, 3.8, 4.5, 0, 0, TAU); c.fill();
      c.fillStyle = '#fff';
      c.beginPath(); c.arc(s * 8.2 - 1.1, -7.6, 1.3, 0, TAU); c.fill();
      c.strokeStyle = '#17110d'; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(s * 4, -10.2); c.lineTo(s * 12.4, -10.6); c.stroke();
    }
    c.strokeStyle = '#a86a4a'; c.lineWidth = 2;
    c.beginPath(); c.arc(2, .2, 3.4, .3, Math.PI * .75); c.stroke();
    c.fillStyle = '#d7e3f2'; c.beginPath(); c.arc(21.5, -3.4, 1.7, 0, TAU); c.fill();
  }
  c.restore();
}
/* 第10弾: 覚醒イラストのアイコン装飾（104×104キャンバス上に重ねる。金リング＋きらめき＋キャラ別） */
function drawAwakenIcon(c, charId){
  const star2 = (x, y, r, rot, col) => {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? r : r * .48, a = rot + i * Math.PI / 5 - Math.PI / 2;
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      i === 0 ? c.moveTo(px, py) : c.lineTo(px, py);
    }
    c.closePath(); c.fillStyle = col; c.fill();
  };
  c.save();
  // 共通: 金の二重リング＋きらめき
  c.strokeStyle = 'rgba(255,217,77,.35)'; c.lineWidth = 7;
  c.beginPath(); c.arc(52, 54, 46, 0, TAU); c.stroke();
  c.strokeStyle = '#ffd94d'; c.lineWidth = 2.6;
  c.beginPath(); c.arc(52, 54, 46, 0, TAU); c.stroke();
  c.strokeStyle = '#fff3c9'; c.lineWidth = 1.2;
  c.beginPath(); c.arc(52, 54, 41.5, 0, TAU); c.stroke();
  star2(14, 18, 4.6, .4, '#ffd94d'); star2(90, 24, 3.8, 1.1, '#fff3c9'); star2(88, 84, 4.2, .2, '#ffd94d'); star2(13, 80, 3.4, .9, '#ffe94d');
  if (charId === 'celestia') {
    // 光輪＋翼＋星の冠
    c.strokeStyle = '#ffd94d'; c.lineWidth = 3.4;
    c.beginPath(); c.ellipse(52, 7, 17, 5, 0, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.95)';
    for (const s of [-1, 1]) {
      c.save(); c.translate(52 + s * 38, 58); c.rotate(s * .55);
      c.beginPath(); c.ellipse(s * 7, 0, 11, 4.6, 0, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(s * 5, 5.4, 8, 3.4, 0, 0, TAU); c.fill();
      c.restore();
    }
    star2(52, 16, 5.4, .3, '#ffd94d');
  } else if (charId === 'nebula') {
    // 周回する星＋星雲グロー
    c.fillStyle = 'rgba(138,108,255,.22)'; c.beginPath(); c.arc(52, 54, 40, 0, TAU); c.fill();
    star2(20, 44, 4.4, .5, '#7df9ff'); star2(84, 40, 4, 1.2, '#ff9de2'); star2(70, 88, 4.6, .1, '#ffe94d');
    c.fillStyle = '#7df9ff'; c.beginPath(); c.arc(30, 82, 3.4, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(125,249,255,.8)'; c.lineWidth = 1.4;
    c.beginPath(); c.ellipse(30, 82, 7, 2.4, -.4, 0, TAU); c.stroke();
  } else if (charId === 'rua') {
    // 金の薔薇の髪飾り＋花びら＋金のチョーカー
    c.fillStyle = '#ffd94d'; c.beginPath(); c.arc(74, 30, 6.4, 0, TAU); c.fill();
    c.fillStyle = '#c22f4e'; c.beginPath(); c.arc(74, 30, 4.2, 0, TAU); c.fill();
    c.fillStyle = '#e58bb1'; c.beginPath(); c.arc(74, 30, 2.2, 0, TAU); c.fill();
    c.fillStyle = 'rgba(229,139,177,.85)';
    for (const [px, py, pr] of [[16, 62, .4], [88, 62, 1.1], [24, 88, .9], [80, 92, .2]]) {
      c.save(); c.translate(px, py); c.rotate(pr);
      c.beginPath(); c.ellipse(0, 0, 4.4, 2.4, 0, 0, TAU); c.fill(); c.restore();
    }
    c.fillStyle = '#ffd94d'; c.beginPath(); c.arc(52, 74, 3.4, 0, TAU); c.fill();
    c.fillStyle = '#7df9ff'; c.beginPath(); c.arc(52, 74, 1.8, 0, TAU); c.fill();
  } else if (charId === 'taichi') {
    // 黒雷（両脇）＋銀の装飾
    c.lineJoin = 'round';
    for (const s of [-1, 1]) {
      const bx = 52 + s * 40, by = 22;
      c.strokeStyle = '#241a4f'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(bx, by); c.lineTo(bx - s * 5, by + 15); c.lineTo(bx + s * 2, by + 18); c.lineTo(bx - s * 4.5, by + 34); c.stroke();
      c.strokeStyle = '#8a7dff'; c.lineWidth = 2.2;
      c.beginPath(); c.moveTo(bx, by); c.lineTo(bx - s * 5, by + 15); c.lineTo(bx + s * 2, by + 18); c.lineTo(bx - s * 4.5, by + 34); c.stroke();
    }
    star2(64, 84, 4.2, .3, '#d7e3f2');
    c.fillStyle = '#d7e3f2'; c.beginPath(); c.arc(40, 86, 2.4, 0, TAU); c.fill();
  } else if (charId === 'sui') {
    // 宝石の首輪＋大きなリボン＋モフモフ増量
    c.fillStyle = 'rgba(255,255,255,.9)';
    for (const [px, py] of [[16, 40], [88, 40], [12, 62], [92, 62]]) { c.beginPath(); c.arc(px, py, 5.6, 0, TAU); c.fill(); }
    const gems = ['#7df9ff', '#ff9de2', '#ffd94d', '#ff9de2', '#7df9ff'];
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (.22 + .14 * i), gx = 52 + Math.cos(a) * 24, gy = 62 + Math.sin(a) * 24;
      c.fillStyle = gems[i]; c.beginPath(); c.arc(gx, gy, 3.1, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(gx - 1, gy - 1, 1.1, 0, TAU); c.fill();
    }
    c.fillStyle = '#ff8fab';
    c.beginPath(); c.moveTo(76, 18); c.lineTo(64, 11); c.lineTo(65.4, 22); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(76, 18); c.lineTo(88, 11); c.lineTo(86.6, 22); c.closePath(); c.fill();
    c.fillStyle = '#ffd94d'; c.beginPath(); c.arc(76, 18, 3.2, 0, TAU); c.fill();
  } else if (charId === 'angel') {
    // 第16弾: 大きな光輪＋三段の白翼＋金の羽のきらめき
    c.strokeStyle = '#ffd94d'; c.lineWidth = 4;
    c.beginPath(); c.ellipse(52, 6, 20, 6, 0, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.97)';
    for (const s of [-1, 1]) {
      c.save(); c.translate(52 + s * 36, 52); c.rotate(s * .5);
      c.beginPath(); c.ellipse(s * 9, 0, 13, 5.4, 0, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(s * 7, 6.4, 10, 4, 0, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(s * 5, 12, 7.4, 3, 0, 0, TAU); c.fill();
      c.restore();
    }
    star2(52, 15, 5.6, .3, '#ffd94d');
  } else if (charId === 'devil') {
    // 第16弾: 大きな角＋コウモリ羽＋紫の炎
    for (const s of [-1, 1]) {
      c.fillStyle = '#5b2a8f';
      c.beginPath(); c.moveTo(52 + s * 15, 34); c.quadraticCurveTo(52 + s * 21, 16, 52 + s * 12, 10); c.quadraticCurveTo(52 + s * 9, 22, 52 + s * 8, 32); c.closePath(); c.fill();
      c.fillStyle = '#3a2150';
      c.beginPath();
      c.moveTo(52 + s * 30, 52);
      c.quadraticCurveTo(52 + s * 48, 42, 52 + s * 49, 55);
      c.quadraticCurveTo(52 + s * 43, 55, 52 + s * 42, 62);
      c.quadraticCurveTo(52 + s * 37, 58, 52 + s * 35, 66);
      c.quadraticCurveTo(52 + s * 31, 61, 52 + s * 30, 64);
      c.closePath(); c.fill();
      c.fillStyle = 'rgba(176,108,255,.8)';
      c.beginPath(); c.ellipse(52 + s * 26, 88, 3.4, 5.4, s * .3, 0, TAU); c.fill();
    }
    star2(52, 90, 4.4, .5, '#b06cff');
  } else if (charId === 'tamamo') {
    // 第17弾: 九尾の増尾（金の先）＋大きな神楽鈴＋紫の霊炎
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * .55, len = 44 - Math.abs(i - 2) * 5;
      const tx = 52 + Math.cos(a) * len, ty = 66 + Math.sin(a) * len * .6;
      c.strokeStyle = '#fdfaff'; c.lineWidth = 10; c.lineCap = 'round';
      c.beginPath(); c.moveTo(52, 66); c.quadraticCurveTo(52 + (tx - 52) * .5, ty + 8, tx, ty); c.stroke();
      c.fillStyle = '#ffd94d'; c.beginPath(); c.arc(tx, ty, 5.2, 0, TAU); c.fill();
    }
    c.fillStyle = '#ffd94d'; c.beginPath(); c.arc(52, 88, 6.4, 0, TAU); c.fill();
    c.fillStyle = '#c22f4e'; c.beginPath(); c.arc(52, 88, 2.6, 0, TAU); c.fill();
    c.fillStyle = 'rgba(176,108,255,.85)';
    c.beginPath(); c.ellipse(18, 30, 3.6, 5.6, .3, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(86, 30, 3.6, 5.6, -.3, 0, TAU); c.fill();
    star2(52, 14, 5, .4, '#c9a6ff');
  }
  c.restore();
}
function drawCharIcon(cnv, charId){
  const c = cnv.getContext('2d'); const ch = CHARS[charId] || CHARS.nowa;
  c.clearRect(0, 0, 104, 104);
  if (ch.human) { drawCharIconHuman(c, ch); if (isAwakened(charId)) drawAwakenIcon(c, charId); return; }
  c.save(); c.translate(52, 60);
  c.fillStyle = ch.body;
  c.beginPath(); c.moveTo(-18, -8); c.lineTo(-24, -30); c.lineTo(-6, -18); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(18, -8); c.lineTo(24, -30); c.lineTo(6, -18); c.closePath(); c.fill();
  c.fillStyle = ch.earIn;
  c.beginPath(); c.moveTo(-17, -12); c.lineTo(-20, -25); c.lineTo(-9, -17); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(17, -12); c.lineTo(20, -25); c.lineTo(9, -17); c.closePath(); c.fill();
  if (ch.fluffy) { // 耳の先のグレーポイント＋モフモフの輪郭
    c.fillStyle = ch.point;
    c.beginPath(); c.moveTo(-24, -30); c.lineTo(-20.3, -20.6); c.lineTo(-15.2, -24.2); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(24, -30); c.lineTo(20.3, -20.6); c.lineTo(15.2, -24.2); c.closePath(); c.fill();
    c.fillStyle = ch.body;
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU;
      c.beginPath(); c.arc(Math.cos(a) * 21.5, 2 + Math.sin(a) * 21.5, 9.5, 0, TAU); c.fill();
    }
  }
  if (ch.angel) { // 第16弾: 天使猫の白い翼（体の後ろ）
    c.fillStyle = 'rgba(255,255,255,.95)';
    for (const s of [-1, 1]) {
      c.save(); c.translate(s * 20, 4); c.rotate(s * .5);
      c.beginPath(); c.ellipse(s * 8, 0, 12, 5, 0, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(s * 6, 6, 9, 3.6, 0, 0, TAU); c.fill();
      c.restore();
    }
  }
  if (ch.devil) { // 第16弾: 悪魔猫のコウモリ羽（体の後ろ）
    c.fillStyle = '#3a2150';
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(s * 16, -4);
      c.quadraticCurveTo(s * 34, -14, s * 36, -2);
      c.quadraticCurveTo(s * 30, -1, s * 29, 5);
      c.quadraticCurveTo(s * 24, 1, s * 22, 8);
      c.quadraticCurveTo(s * 18, 4, s * 16, 6);
      c.closePath(); c.fill();
    }
  }
  if (ch.fox) { // 第17弾: 九尾の妖狐猫の尾（体の後ろに扇状の5尾、白＋紫の先）
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * .52, len = 34 - Math.abs(i - 2) * 4;
      const tx = Math.cos(a) * len, ty = 12 + Math.sin(a) * len * .62;
      c.strokeStyle = ch.body; c.lineWidth = 8.6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(0, 12); c.quadraticCurveTo(tx * .5, ty + 6, tx, ty); c.stroke();
      c.fillStyle = '#c9a6ff'; c.beginPath(); c.arc(tx, ty, 4.6, 0, TAU); c.fill();
    }
  }
  c.fillStyle = ch.body; c.beginPath(); c.arc(0, 2, ch.fluffy ? 26 : 24, 0, TAU); c.fill();
  c.fillStyle = ch.belly; c.beginPath(); c.ellipse(3, 9, 12, 8.5, 0, 0, TAU); c.fill();
  c.fillStyle = ch.eye || '#ffd94d';
  c.beginPath(); c.ellipse(-9, -2, 4, 5.6, 0, 0, TAU); c.ellipse(9, -2, 4, 5.6, 0, 0, TAU); c.fill();
  c.fillStyle = '#14100a';
  c.beginPath(); c.ellipse(-9, -1.4, 1.8, 3.4, 0, 0, TAU); c.ellipse(9, -1.4, 1.8, 3.4, 0, 0, TAU); c.fill();
  c.fillStyle = '#ff8fab'; c.beginPath(); c.moveTo(-2.6, 3.4); c.lineTo(2.6, 3.4); c.lineTo(0, 6.4); c.closePath(); c.fill();
  c.fillStyle = ch.hat; c.beginPath(); c.ellipse(0, -19, 27, 7.6, 0, 0, TAU); c.fill();
  c.beginPath(); c.moveTo(-19, -20); c.quadraticCurveTo(-11, -44, 6, -54); c.quadraticCurveTo(17, -57, 14, -44); c.quadraticCurveTo(18, -29, 19, -20); c.closePath(); c.fill();
  c.fillStyle = ch.band; c.fillRect(-19.5, -23.4, 39, 5);
  if (ch.angel) { // 第16弾: 光輪（帽子の上に金の輪）
    c.strokeStyle = 'rgba(255,217,77,.35)'; c.lineWidth = 6;
    c.beginPath(); c.ellipse(0, -52, 13, 3.6, 0, 0, TAU); c.stroke();
    c.strokeStyle = '#ffd94d'; c.lineWidth = 3;
    c.beginPath(); c.ellipse(0, -52, 13, 3.6, 0, 0, TAU); c.stroke();
  }
  if (ch.devil) { // 第16弾: 角（帽子の両脇から）
    c.fillStyle = '#4a2a6e';
    c.beginPath(); c.moveTo(-15, -24); c.quadraticCurveTo(-23, -34, -25, -44); c.quadraticCurveTo(-17, -38, -10, -28); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(15, -24); c.quadraticCurveTo(23, -34, 25, -44); c.quadraticCurveTo(17, -38, 10, -28); c.closePath(); c.fill();
  }
  c.restore();
  if (isAwakened(charId)) drawAwakenIcon(c, charId);
}
function renderStages(){
  const row = $('stageRow'); if (!row) return;
  row.innerHTML = '';
  for (const id of STAGE_ORDER) {
    const st = STAGES[id];
    const unlocked = stageUnlocked(id);
    const cleared = meta.stageClears.includes(id);
    const best = stageBestRec(id, false);
    const marks = DIFF_ORDER.map(d => diffCleared(id, d) ? DIFFS[d].icon : '・').join('');
    const b = document.createElement('button');
    b.className = 'stageCard' + (meta.stageSel === id ? ' sel' : '') + (unlocked ? '' : ' locked');
    b.dataset.stage = id;
    b.innerHTML = `<div class="stIcon">${unlocked ? st.icon : '🔒'}</div><div class="stName">${st.name}</div><div class="stDesc">${unlocked ? st.desc : '前のステージをクリアで解放'}</div><div class="stBest">${unlocked ? (cleared ? '👑 クリア済' : '★'.repeat(STAGE_ORDER.indexOf(id) + 1) + ' 難易度') : '―'}${best ? `<br>ベスト ${fmtTime(best.time)}` : ''}${unlocked && cleared ? `<br>難易度 ${marks}` : ''}</div>`;
    b.onclick = () => {
      initAudio();
      if (!unlocked) return;
      meta.stageSel = id; S.stage = id; saveMeta();
      renderTitleMeta(); showBest();
    };
    row.appendChild(b);
  }
  renderDiff();
  renderTimeModes();
}
/* ── 第17弾: 制限時間モードのカード ── */
function renderTimeModes(){
  const row = $('timeRow'); if (!row) return;
  row.innerHTML = '';
  const cur = TIME_MODES[meta.timeMode] ? meta.timeMode : 600;
  for (const sec of TIME_MODE_ORDER) {
    const tm = TIME_MODES[sec];
    const b = document.createElement('button');
    b.className = 'stageCard diffCard' + (cur === sec ? ' sel' : '');
    b.dataset.timemode = sec;
    b.innerHTML = `<div class="stIcon">⏱</div><div class="stName">${tm.name}</div><div class="stDesc">${sec}秒 生き残ればクリア<br>かけら ×${tm.shard}・ボーナス ⭐${tm.bonus}</div><div class="stBest"></div>`;
    b.onclick = () => {
      initAudio();
      meta.timeMode = sec; saveMeta();
      renderTitleMeta(); showBest();
    };
    row.appendChild(b);
  }
}
/* 難易度カード（選択中ステージ用） */
function renderDiff(){
  const row = $('diffRow'); if (!row) return;
  row.innerHTML = '';
  const stageId = STAGES[meta.stageSel] ? meta.stageSel : 'grass';
  const cur = curDiff();
  const fm = v => v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
  for (const d of DIFF_ORDER) {
    const dd = DIFFS[d];
    const eff = diffAt(stageId, d); /* 第19弾: 表示も選択中ステージでの実効倍率に追随 */
    const unlocked = diffUnlocked(stageId, d);
    const cleared = diffCleared(stageId, d);
    const b = document.createElement('button');
    b.className = 'stageCard diffCard' + (cur === d ? ' sel' : '') + (unlocked ? '' : ' locked');
    b.dataset.diff = d;
    const lockMsg = DIFF_ORDER.indexOf(d) <= 0 ? 'ステージ自体が<br>まだ解放されていない' : `このステージの<br>${DIFFS[DIFF_ORDER[DIFF_ORDER.indexOf(d) - 1]].name}クリアで解放`;
    b.innerHTML = `<div class="stIcon">${unlocked ? dd.icon : '🔒'}</div><div class="stName">${dd.name}</div><div class="stDesc">${unlocked ? `敵HP ×${fm(eff.hp)}・攻撃 ×${fm(eff.dmg)}<br>かけら ×${fm(eff.shard)}` : lockMsg}</div><div class="stBest">${cleared ? '👑 クリア済' : ''}</div>`;
    b.onclick = () => {
      initAudio();
      if (!diffUnlocked(stageId, d)) return;
      meta.diff = d; saveMeta();
      renderTitleMeta();
    };
    row.appendChild(b);
  }
}
/* ═══ 第8弾: タブ遷移（ソシャゲ風アプリシェル） ═══ */
const TAB_PAGES = { home: 'homeScr', chars: 'charScr', gacha: 'gachaScr', shop: 'shopScr', ach: 'achScr', dex: 'dexScr' };
let curTab = 'home';
function showTab(name){
  if (!TAB_PAGES[name]) name = 'home';
  curTab = name;
  for (const k in TAB_PAGES) { const el = $(TAB_PAGES[k]); if (el) el.classList.toggle('show', k === name); }
  for (const b of document.querySelectorAll('#tabBar .tabBtn')) b.classList.toggle('show', b.dataset.tab === name);
  if (name === 'shop') renderShop();
  else if (name === 'gacha') renderGacha();
  else if (name === 'ach') renderAch();
  else if (name === 'dex') renderDex();
  else if (name === 'chars') renderChars();
  else if (name === 'home') renderHome();
  const pages = $('tabPages'); if (pages) pages.scrollTop = 0;
}
/* ── ホーム描画: 選択中キャラのヒーロー表示＋今日のミッションチップ ── */
function renderHome(){
  const hc = $('heroCanvas');
  if (hc) drawCharIcon(hc, meta.char);
  const ch = CHARS[meta.char] || CHARS.nowa;
  const rar = charRarity(meta.char);
  const hn = $('heroName');
  if (hn) hn.innerHTML = `${ch.name}` + (rar ? ` <span class="cdRar" style="color:${RARITY_COLORS[rar]}">${rar}</span>` : '') + (lbOf(meta.char) > 0 ? ` <span style="color:#F5A623;font-size:16px">★${lbOf(meta.char)}</span>` : '');
  const hs = $('heroSub');
  if (hs) hs.textContent = ch.desc;
  renderApologyBox();
  const wrap = $('homeDaily'); if (!wrap) return;
  wrap.innerHTML = '';
  /* 第10弾: 今日のラッキーキャラのチップ */
  {
    const lid = luckyCharId(), lc = CHARS[lid];
    const b = document.createElement('button');
    b.className = 'dailyChip lucky';
    b.dataset.lucky = lid;
    b.innerHTML = `<span class="dcTier" style="background:#2e7a3d;color:#eaffea">🍀 ラッキー</span><span class="dcName">今日のラッキー: ${lc ? lc.name : ''}</span><span class="dcProg">${meta.char === lid ? 'かけら+15% 適用中！' : 'このキャラで かけら+15%'}</span>`;
    b.onclick = () => { initAudio(); showTab('chars'); };
    wrap.appendChild(b);
  }
  const d = ensureDaily();
  for (const id of d.ids) {
    const ms = MISSIONS[id]; if (!ms) continue;
    const prog = Math.min(ms.target, d.prog[id] || 0);
    const done = prog >= ms.target, claimed = d.claimed.includes(id);
    const b = document.createElement('button');
    b.className = 'dailyChip' + (done && !claimed ? ' done' : '') + (claimed ? ' claimed' : '');
    b.dataset.mission = id;
    b.innerHTML = `<span class="dcTier t${ms.tier}">${MISSION_TIER_NAME[ms.tier]}</span><span class="dcName">${ms.name}</span><span class="dcProg">${claimed ? '✔ 受取済' : done ? `⭐${ms.reward} 受取可！` : `${prog.toLocaleString()} / ${ms.target.toLocaleString()}`}</span>`;
    b.onclick = () => { initAudio(); showTab('ach'); };
    wrap.appendChild(b);
  }
}
/* ── キャラ選択（第8弾刷新）: 詳細パネル＋レアリティ絞り込み＋並び替え ── */
let charView = null;          // 詳細パネルに表示中のキャラ（未所持でも表示だけはできる）
let charFilter = 'ALL';       // ALL / UR / SSR / SR / R
let charOwnedOnly = false;
let charSort = 'rarity';      // rarity / name / lb
const RARITY_RANK = { UR: 4, SSR: 3, SR: 2, R: 1 };
function charRarityEff(id){ return charRarity(id) || 'R'; }
function charAbilityLines(ch){
  const out = [];
  const pct = v => (v > 0 ? '+' : '') + Math.round(v) + '%';
  if (ch.atk && ch.atk !== 1) out.push(`攻撃 ${pct((ch.atk - 1) * 100)}`);
  if (ch.hp) out.push(`最大HP ${ch.hp > 0 ? '+' : ''}${ch.hp}`);
  if (ch.spd && ch.spd !== 1) out.push(`移動速度 ${pct((ch.spd - 1) * 100)}`);
  if (ch.mag && ch.mag !== 1) out.push(`磁石範囲 ×${ch.mag}`);
  if (ch.xp && ch.xp !== 1) out.push(`経験値 ×${ch.xp}`);
  if (ch.proj) out.push(`弾数 +${ch.proj}`);
  if (ch.crit) out.push(`クリティカル率 +${Math.round(ch.crit * 100)}%`);
  if (ch.critd) out.push(`クリティカルダメージ +${Math.round(ch.critd * 100)}%`);
  if (ch.cdr && ch.cdr !== 1) out.push(`全武器クールダウン -${Math.round((1 - ch.cdr) * 100)}%`);
  if (ch.gemv && ch.gemv !== 1) out.push(`ジェム価値 ×${ch.gemv}`);
  if (ch.knock && ch.knock !== 1) out.push(`ノックバック ×${ch.knock}`);
  if (ch.regen) out.push(`自然回復 ${ch.regen}/秒`);
  if (ch.berserk) out.push('ピンチ（HP30%未満）で火力1.5倍');
  if (!out.length) out.push('バランス型（補正なし）');
  return out;
}
function charExclusiveWeapon(id){
  for (const wid in WEAPONS) if (WEAPONS[wid].onlyChar === id && !WEAPONS[wid].evo) return wid;
  return null;
}
function renderChars(){
  const row = $('charRow'); if (!row) return;
  if (!charView || !CHARS[charView]) charView = meta.char;
  /* フィルタ/ソートUIの選択状態 */
  for (const b of document.querySelectorAll('#charFilters .fBtn[data-f]')) b.classList.toggle('sel', b.dataset.f === charFilter);
  for (const b of document.querySelectorAll('#charFilters .fBtn[data-s]')) b.classList.toggle('sel', b.dataset.s === charSort);
  const ob = $('charOwnedBtn'); if (ob) ob.classList.toggle('sel', charOwnedOnly);
  /* 詳細パネル */
  const det = $('charDetail');
  const id = charView, ch = CHARS[id];
  const unlocked = meta.unlocked.includes(id);
  const lb = lbOf(id);
  const rar = charRarity(id);
  const startW = WEAPONS[ch.start];
  const excl = charExclusiveWeapon(id);
  const abil = charAbilityLines(ch).map(s => `<span>${s}</span>`).join('');
  det.innerHTML =
    `<div class="cdHead"><button id="catInspect" type="button" aria-label="キャラを3Dで見る"><canvas width="104" height="104"></canvas><span>3Dで見る</span></button><div>` +
    `<div class="cdName">${ch.name}</div>` +
    `<div class="cdRar" style="color:${rar ? RARITY_COLORS[rar] : '#8A7CA8'}">${rar ? rar + ' レア' : '初期キャラ'}</div>` +
    `<div class="cdRow" style="margin-top:4px">${unlocked ? (meta.char === id ? '✔ <b>出発キャラに選択中</b>' : '所持済み') : '🔒 未所持（ガチャで入手）'}</div>` +
    `</div></div>` +
    `<div class="cdDesc">${ch.desc}</div>` +
    `<div class="cdAbil">${abil}</div>` +
    `<div class="cdRow">開始武器： <b>${startW ? startW.icon + ' ' + startW.name : ''}</b>` +
    (excl ? `<br>専用武器： <b>${WEAPONS[excl].icon} ${WEAPONS[excl].name}</b>（このキャラ専用）` : (rar === 'UR' ? '<br>UR専用武器が使用可能' : '')) +
    (unlocked ? `<br>限界突破： <b>★${lb}</b> / ${LB_MAX}（与ダメージ +${4 * lb}% ・ 最大HP +${3 * lb}%）` : '') +
    (isAwakened(id) ? `<br><span style="color:#CE7A02;font-weight:900">✨ 覚醒イラスト解放済み（5凸）</span><br><span style="color:#CE7A02;font-weight:900">🌟 覚醒ボーナス発動中： ${awakenBonusText()}</span>` : (rar === 'UR' && unlocked ? `<br><span style="color:#8B5CF6">🌟 5凸で覚醒： イラスト変化＋能力大幅アップ（${awakenBonusText()}）</span>` : '')) +
    (unlocked && isLuckyChar(id) ? `<br><span style="color:#0E9F76;font-weight:900">🍀 今日のラッキーキャラ（このキャラのランは かけら+15%）</span>` : '') +
    `</div>` +
    (unlocked
      ? (meta.char === id ? '' : `<button class="bigBtn" id="charUseBtn">このキャラで出発する</button>`)
      : `<button class="subBtn" id="charGachaBtn">🎰 ガチャで入手する</button>`);
  drawCharIcon(det.querySelector('canvas'), id);
  $('catInspect').onclick=()=>window.__sv3d.inspect(id);
  const useBtn = $('charUseBtn');
  if (useBtn) useBtn.onclick = () => { initAudio(); meta.char = id; saveMeta(); renderTitleMeta(); };
  const gBtn = $('charGachaBtn');
  if (gBtn) gBtn.onclick = () => { initAudio(); gachaLastResults = []; showTab('gacha'); };
  /* カードグリッド（絞り込み＋並び替え） */
  let ids = Object.keys(CHARS);
  if (charFilter !== 'ALL') ids = ids.filter(x => charRarityEff(x) === charFilter);
  if (charOwnedOnly) ids = ids.filter(x => meta.unlocked.includes(x));
  ids.sort((a, b) => {
    if (charSort === 'name') return CHARS[a].name.localeCompare(CHARS[b].name, 'ja');
    if (charSort === 'lb') return (lbOf(b) - lbOf(a)) || (RARITY_RANK[charRarityEff(b)] - RARITY_RANK[charRarityEff(a)]);
    return (RARITY_RANK[charRarityEff(b)] - RARITY_RANK[charRarityEff(a)]) || CHARS[a].name.localeCompare(CHARS[b].name, 'ja');
  });
  row.innerHTML = '';
  for (const cid of ids) {
    const c = CHARS[cid];
    const unl = meta.unlocked.includes(cid);
    const clb = lbOf(cid);
    const b = document.createElement('button');
    b.className = 'charCard' + (meta.char === cid ? ' sel' : '') + (charView === cid && meta.char !== cid ? ' view' : '');
    b.dataset.char = cid;
    b.style.borderTopColor = RARITY_COLORS[charRarityEff(cid)];
    b.innerHTML = `<canvas width="104" height="104"></canvas><div class="chName">${unl ? c.name + (isLuckyChar(cid) ? ' 🍀' : '') + (isAwakened(cid) ? ' ✨' : '') : '？？？'}</div><div class="lbStars">${clb > 0 ? '★'.repeat(clb) : ''}</div><div class="chCost">${unl ? (meta.char === cid ? '✔ 選択中' : charRarityEff(cid)) : '🔒 ' + charRarityEff(cid)}</div>`;
    drawCharIcon(b.querySelector('canvas'), cid);
    if (!unl) b.querySelector('canvas').style.filter = 'brightness(0) opacity(.5)';
    b.onclick = () => {
      initAudio();
      charView = cid;
      if (unl) { meta.char = cid; saveMeta(); renderTitleMeta(); }
      else renderChars();
    };
    row.appendChild(b);
  }
}
/* ── 第11弾: かけら残高表示の集約 ──
   上部バー（#topShards）と各タブの残高表示を必ず同じ値に同期する。
   かけらが増減する経路はすべてこの関数（またはこれを呼ぶ render 系）を通すこと */
function updateShardUI(){
  const s = meta.shards;
  const ts = $('topShards'); if (ts) ts.textContent = `⭐ ${s.toLocaleString()}`;
  const fmt = `⭐ ほしのかけら： ${s.toLocaleString()}`;
  for (const id of ['shopShardBox', 'achShardBox']) { const el = $(id); if (el) el.textContent = fmt; }
}
function renderTitleMeta(){
  if (S.state === 'title') { P.char = meta.char; S.stage = STAGES[meta.stageSel] ? meta.stageSel : 'grass'; }
  renderStages();
  updateShardUI();
  const tn = $('topTitleName');
  if (tn) tn.textContent = `👑 ${TITLES[meta.title] ? TITLES[meta.title].name : TITLES.rookie.name}` + ((meta.inherit | 0) > 0 ? ` ・ 🌟継承Lv${meta.inherit}` : '');
  const badge = $('achBadge');
  if (badge) {
    const c = claimableRewards();
    badge.textContent = c.count > 0 ? `🎁×${c.count}` : '';
  }
  renderHome();
  renderChars();
}
function renderShop(){
  updateShardUI();
  const list = $('shopList'); list.innerHTML = '';
  for (const id in UPGRADES) {
    const up = UPGRADES[id], lv = meta.upgrades[id] || 0, maxed = lv >= up.max;
    const cost = maxed ? null : up.costs[lv];
    const row = document.createElement('div'); row.className = 'shopRow';
    row.innerHTML = `<div class="sIcon">${up.icon}</div><div class="sInfo"><div class="sName">${up.name}</div><div class="sDesc">${up.desc}</div><div class="sPips">${'●'.repeat(lv)}${'○'.repeat(up.max - lv)}</div></div>`;
    const btn = document.createElement('button'); btn.className = 'buyBtn';
    btn.dataset.upgrade = id;
    btn.textContent = maxed ? 'MAX' : `⭐ ${cost}`;
    btn.disabled = maxed || meta.shards < cost;
    btn.onclick = () => { buyUpgrade(id); };
    row.appendChild(btn);
    list.appendChild(row);
  }
}
function buyUpgrade(id){
  const up = UPGRADES[id]; if (!up) return false;
  const lv = meta.upgrades[id] || 0;
  if (lv >= up.max) return false;
  const cost = up.costs[lv];
  if (meta.shards < cost) return false;
  meta.shards -= cost; meta.stats.shardsSpent += cost; meta.upgrades[id] = lv + 1; saveMeta();
  renderShop(); renderTitleMeta();
  return true;
}
$('shopBtn').onclick = () => { initAudio(); showTab('shop'); };
$('shopCloseBtn').onclick = () => { showTab('home'); };
$('homeTabBtn').onclick = () => { initAudio(); showTab('home'); };
$('charTabBtn').onclick = () => { initAudio(); showTab('chars'); };
$('howtoBtn').onclick = () => { initAudio(); $('howtoScr').classList.add('show'); };
$('howtoCloseBtn').onclick = () => { $('howtoScr').classList.remove('show'); };
/* ── 第19弾: 継承Lvリセットのお知らせ（補填があった場合に一度だけ表示し、閉じたら二度と出ない） ── */
function showPrestigeResetNotice(){
  const amt = meta.prestigeResetNotice | 0;
  if (amt <= 0) return;
  const lv = Math.round(amt / 10000);
  $('prestigeResetText').innerHTML =
    `⚔️ <b>難易度バランスの大型調整</b>を行いました。<br>` +
    `これに伴い、全プレイヤーの<b>継承レベルを Lv1 にリセット</b>しました。<br>` +
    `失った継承レベル（<b>${lv}レベル分</b>）の補填として、<b>⭐${amt.toLocaleString()}</b> を付与しました（ほしのかけら残高に加算済みです）。<br>` +
    `ハード以上の難易度はこれまでより大幅に手ごわくなっています。継承・ショップ強化・限界突破を積み上げて、少しずつ挑戦してください！`;
  $('prestigeResetScr').classList.add('show');
}
$('prestigeResetCloseBtn').onclick = () => {
  $('prestigeResetScr').classList.remove('show');
  meta.prestigeResetNotice = 0; saveMeta(); updateShardUI();
};
showPrestigeResetNotice();
/* キャラ絞り込み・並び替えボタン */
for (const b of document.querySelectorAll('#charFilters .fBtn[data-f]')) {
  b.onclick = () => { initAudio(); charFilter = b.dataset.f; renderChars(); };
}
for (const b of document.querySelectorAll('#charFilters .fBtn[data-s]')) {
  b.onclick = () => { initAudio(); charSort = b.dataset.s; renderChars(); };
}
$('charOwnedBtn').onclick = () => { initAudio(); charOwnedOnly = !charOwnedOnly; renderChars(); };
/* ── キャラガチャ（第3弾＋第5弾改定、第16弾で確率・UR天井を変更）: キャラの入手はガチャのみ。
   確率 UR 0.1% / SSR 2% / SR 17.5% / R 80.4%。天井は SSR 90連・UR 500連の二重管理。
   キャラと衣装の抽選は共通コイン。被りは限界突破（最大5凸） ── */
// Cache transitions can briefly pair this game with the old shard-priced module.
const GACHA_COST1 = 1000;
const GACHA_COST10 = GACHA_COST1 * 10;
const GACHA_PITY_MAX = 90, GACHA_PITY_UR = 500;
const GACHA_REFUND = { R: 20, SR: 60, SSR: 200, UR: 500 }; // 5凸後のかけら返還
const GACHA_POOLS = { R: [], SR: [], SSR: [], UR: [] };
for (const id in CHARS) {
  const r = CHARS[id].rarity;
  if (r && GACHA_POOLS[r]) GACHA_POOLS[r].push(id);
}
/* ── お詫び補填キャンペーン（2026-11-20 の1日だけ） ──
   セーブデータ消失事故への補填。期間中はガチャ確率UP（UR 0.5% / SSR 4% /
   SR 17.5% / R 78%）＋天井の引き下げ（SSR 30連 / UR 100連）＋対象アカウントへ
   詫び石 ⭐500,000 を配布。詫び石は v70 の旧額 ⭐50,000 で受け取り済みの人にも
   差額（⭐450,000）だけ追加で受け取れるよう、累計受け取り済み額
   （meta.apologyGift20261120）で管理する。
   対象は 2026-11-20 00:00 (JST) より前に作成されたアカウントのみ
   （PWAccount.myCreatedAt() で判定）。リンクサーガ側と同一仕様 */
const APOLOGY_END = Date.parse('2026-11-20T23:59:59+09:00');
const APOLOGY_ACCOUNT_CUTOFF = Date.parse('2026-11-20T00:00:00+09:00');
const APOLOGY_SHARDS = 500000;      /* 詫び石の受け取り総額（増額後） */
const APOLOGY_SHARDS_V70 = 50000;   /* v70 公開時の旧額（旧フラグのみの人の受け取り済み額） */
const GACHA_RATES = { UR: .001, SSR: .02, SR: .175, R: .804 };   /* 通常: UR 0.1% / SSR 2% / SR 17.5% / R 80.4% */
const GACHA_RATES_UP = { UR: .005, SSR: .04, SR: .175, R: .78 };   /* 補填期間中: UR 0.5% / SSR 4% / SR 17.5% / R 78% */
const GACHA_PITY_SSR_UP = 30, GACHA_PITY_UR_UP = 100;              /* 補填期間中の天井: SSR 30連 / UR 100連 */
function apologyActive(now){ return (typeof now === 'number' ? now : Date.now()) < APOLOGY_END; }
/* 現在時刻から実効確率を選ぶ純粋関数（期間中だけ UP 確率） */
function gachaRatesAt(now){ return apologyActive(now) ? GACHA_RATES_UP : GACHA_RATES; }
/* 現在時刻から実効天井を選ぶ純粋関数（期間中だけ引き下げ。ミス回数自体は保持される） */
function gachaPityAt(now){ return apologyActive(now) ? { ssr: GACHA_PITY_SSR_UP, ur: GACHA_PITY_UR_UP } : { ssr: GACHA_PITY_MAX, ur: GACHA_PITY_UR }; }
function apologyEligible(){
  try {
    if (!window.PWAccount || typeof PWAccount.myCreatedAt !== 'function') return false;
    const ca = PWAccount.myCreatedAt();
    return typeof ca === 'number' && isFinite(ca) && ca < APOLOGY_ACCOUNT_CUTOFF;
  } catch (e) { return false; }
}
/* 詫び石の累計受け取り済み額: 数値フィールドに正の値があればその値、無ければ
   旧フラグが立っている場合に v70 の旧額を受け取り済みとみなす。どちらも無ければ 0
   （サニタイザは未設定を 0 で補完するため、0 は「数値フィールド無し」と同じ扱い。
   新方式で受け取った人は必ず正の値が入るので取り違えは起きない） */
function apologyClaimedAmount(){
  const g = meta.apologyGift20261120;
  if (typeof g === 'number' && isFinite(g) && g > 0) return Math.min(APOLOGY_SHARDS, Math.floor(g));
  if (meta.apology20261120) return APOLOGY_SHARDS_V70;
  return 0;
}
/* あと受け取れる額（総額 − 受け取り済み額） */
function apologyRemaining(){ return Math.max(0, APOLOGY_SHARDS - apologyClaimedAmount()); }
function claimApologyGift(){
  if (!apologyActive()) return false;
  const amount = apologyRemaining();
  if (amount <= 0) return false;
  if (!apologyEligible()) return false;
  meta.shards += amount;
  meta.stats.shardsEarned += amount; /* 意見対応: 補填分も累計獲得に数える（残高との不整合防止） */
  meta.apologyGift20261120 = APOLOGY_SHARDS;
  meta.apology20261120 = true;
  saveMeta();
  updateShardUI();
  renderApologyBox();
  return true;
}
function renderApologyBox(){
  const box = $('apologyBox');
  if (!box) return;
  if (!apologyActive()) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = '';
  const claimed = apologyClaimedAmount();
  const remaining = apologyRemaining();
  /* 読みやすさ調整: 見出し＋1文ごとの改行に分割（内容・数値・条件は従来どおり） */
  const head = '<div class="apologyCard"><div class="apologyTitle">📢 お詫びと補填のお知らせ</div>';
  if (remaining <= 0) {
    box.innerHTML = head + '<button class="bigBtn" disabled>🎁 お詫びのほしのかけら ⭐' + APOLOGY_SHARDS.toLocaleString() + ' 受け取り済み</button>' +
      '<div class="apologyNote">このたびはご迷惑をおかけしました。<br>ほしのかけらは残高に加算済みです。</div></div>';
    return;
  }
  if (apologyEligible()) {
    const label = claimed > 0
      ? '🎁 お詫び（追加分）：ほしのかけら ⭐' + remaining.toLocaleString() + ' 受け取り'
      : '🎁 お詫び：ほしのかけら ⭐' + remaining.toLocaleString() + ' 受け取り';
    const note = claimed > 0
      ? 'お詫びを増額しました。<br>前回受け取った分との差額を受け取れます。<br>・本日限りです'
      : 'セーブデータの不具合へのお詫びです。<br>・本日限りです<br>・1回だけ受け取れます';
    box.innerHTML = head + '<button class="bigBtn" id="apologyBtn">' + label + '</button>' +
      '<div class="apologyNote">' + note + '</div></div>';
    $('apologyBtn').onclick = () => { initAudio(); const amt = apologyRemaining(); if (claimApologyGift()) showToast('🎁 お詫びのほしのかけら ⭐' + amt.toLocaleString() + ' を受け取りました'); };
    return;
  }
  box.innerHTML = head + '<button class="bigBtn" disabled>🎁 お詫び：ほしのかけら ⭐' + APOLOGY_SHARDS.toLocaleString() + '</button>' +
    '<div class="apologyNote">対象は 2026年11月20日より前に作成されたアカウントです。<br>（ログイン中のアカウントの作成日時で判定します）</div></div>';
}
/* ログイン状態が確定したら対象判定を描き直す（ゲスト→ログインの遷移に追随） */
if (window.PWAccount && typeof PWAccount.onGateChange === 'function') {
  try { PWAccount.onGateChange(() => { try { renderApologyBox(); } catch (e) {} }); } catch (e) {}
}
function rollGachaRarity(){
  const pityMax = gachaPityAt(); // 実効天井（お詫び補填期間中は SSR 30連 / UR 100連に引き下げ）
  if (meta.gachaPityUR >= pityMax.ur) { meta.gachaPityUR = 0; meta.gachaPity = 0; return 'UR'; } // UR天井: 天井連数外したら次の1回はUR確定
  if (meta.gachaPity >= pityMax.ssr) { meta.gachaPity = 0; meta.gachaPityUR++; return 'SSR'; } // SSR天井: 天井連数外したら次の1回はSSR確定
  const r = Math.random();
  const RATES = gachaRatesAt();
  const rar = r < RATES.UR ? 'UR' : r < RATES.UR + RATES.SSR ? 'SSR' : r < RATES.UR + RATES.SSR + RATES.SR ? 'SR' : 'R';
  if (rar === 'UR') { meta.gachaPityUR = 0; meta.gachaPity = 0; }
  else if (rar === 'SSR') { meta.gachaPity = 0; meta.gachaPityUR++; }
  else { meta.gachaPity++; meta.gachaPityUR++; }
  return rar;
}
function resolveGachaChar(rarity){
  const pool = GACHA_POOLS[rarity];
  const id = pool[Math.floor(Math.random() * pool.length)];
  if (!meta.unlocked.includes(id)) { meta.unlocked.push(id); return { id, rarity, kind: 'new', refund: 0, lb: 0 }; }
  const lb = lbOf(id);
  if (lb < LB_MAX) { const nlb = lb + 1; meta.lb[id] = nlb; return { id, rarity, kind: 'lb', refund: 0, lb: nlb, awaken: rarity === 'UR' && nlb >= LB_MAX }; }
  const refund = GACHA_REFUND[rarity];
  meta.shards += refund;
  meta.stats.shardsEarned += refund; /* 意見対応: 返還分も累計獲得に数える（残高との不整合防止） */
  return { id, rarity, kind: 'refund', refund, lb };
}
function gachaDraw(count){
  if (count !== 1 && count !== 10) return null;
  const wallet = window.PWCurrency;
  const cost = GACHA_COST1 * count;
  if (!wallet || !wallet.canAfford(cost)) return null;
  const before = {
    gachaPity: meta.gachaPity, gachaPityUR: meta.gachaPityUR, shards: meta.shards,
    unlocked: meta.unlocked.slice(), lb: { ...meta.lb }, stats: { ...meta.stats }
  };
  if (!wallet.spend(cost, 'まじょねこ キャラガチャ')) {
    showToast('コイン残高を確認できませんでした');
    return null;
  }
  try {
    const rarities = Array.from({ length: count }, () => rollGachaRarity());
    if (count === 10 && rarities.every(r => r === 'R')) rarities[9] = 'SR';
    const results = rarities.map(resolveGachaChar);
    if (!saveMeta()) throw new Error('キャラの保存に失敗しました');
    return results;
  } catch (error) {
    Object.assign(meta, before);
    wallet.earn(cost, 'キャラガチャ 保存失敗の返金');
    showToast('保存できませんでした。コイン残高をご確認ください');
    return null;
  } finally {
    updateShardUI();
    updateSummonBalance();
  }
}
function updateSummonBalance(){
  const balance = window.PWCurrency?.balance();
  const ok = Number.isFinite(balance);
  $('gachaCoinBox').textContent = ok ? '🪙 共通コイン ' + balance.toLocaleString() : '残高を確認できません';
  $('gacha1Btn').disabled = !ok || balance < GACHA_COST1;
  $('gacha10Btn').disabled = !ok || balance < GACHA_COST10;
  $('gachaNeed').textContent = ok && balance < GACHA_COST1
    ? 'あと' + (GACHA_COST1 - balance).toLocaleString() + 'コインで1回引けます' : '';
}
window.PWCurrency?.onChange(updateSummonBalance);
let gachaLastResults = [];
function renderGacha(){
  updateShardUI();
  /* 確率表示は実効確率（補填期間中はUP確率）と必ず一致させる */
  const ratesNow = gachaRatesAt();
  const fmtPct = v => String(Math.round(v * 10000) / 100) + '%';
  const setRate = (id, label, v) => { const e = $(id); if (e) e.textContent = label + ' ' + fmtPct(v); };
  setRate('rateUR', 'UR', ratesNow.UR); setRate('rateSSR', 'SSR', ratesNow.SSR);
  setRate('rateSR', 'SR', ratesNow.SR); setRate('rateR', 'R', ratesNow.R);
  const upBanner = $('gachaUpBanner');
  if (upBanner) upBanner.style.display = apologyActive() ? '' : 'none';
  /* 天井の説明文も実効天井（補填期間中は緩和値）と一致させる */
  const pityRule = $('gachaPityRule');
  if (pityRule) {
    const pm = gachaPityAt();
    pityRule.innerHTML = `・天井： SSRは${pm.ssr}連外すと次の1回で <b>SSR確定</b>（天井まで最大${pm.ssr + 1}連）／ URは${pm.ur}連外すと次の1回で <b>UR確定</b>（最大${pm.ur + 1}連）` + (apologyActive() ? '（期間限定で緩和中）' : '');
  }
  const pl = gachaPityLeft();
  $('gachaPity').textContent = `🎯 SSR天井まで あと ${pl.ssr} 連 ／ UR天井まで あと ${pl.ur} 連（あと○連＝その連数以内に必ず確定が出る）`;
  $('gacha1Btn').textContent = '1回引く 🪙' + GACHA_COST1.toLocaleString();
  $('gacha10Btn').textContent = '10連 🪙' + GACHA_COST10.toLocaleString();
  updateSummonBalance();
  const wrap = $('gachaResults'); wrap.innerHTML = '';
  for (const r of gachaLastResults) {
    const ch = CHARS[r.id];
    const d = document.createElement('div');
    d.className = 'gachaCard rar' + r.rarity;
    d.dataset.gachaChar = r.id; d.dataset.rarity = r.rarity;
    const resTxt = r.awaken ? '🌟 フル覚醒！ イラストが変化した！' : r.kind === 'new' ? '✨ NEW！ 解放' : r.kind === 'lb' ? `⬆ 限界突破 ${r.lb}凸` : `⭐ ${r.refund} 返還（5凸済）`;
    if (r.awaken) { d.classList.add('awaken'); if (!r.awakenShown) { r.awakenShown = true; showToast('🌟 フル覚醒！ イラストが変化した！'); } }
    d.innerHTML = `<div class="gRar">${r.rarity}</div><canvas width="104" height="104"></canvas><div class="gName">${ch.name}</div><div class="gRes">${resTxt}</div>`;
    drawCharIcon(d.querySelector('canvas'), r.id);
    wrap.appendChild(d);
  }
}
$('gachaBtn').onclick = () => { initAudio(); gachaLastResults = []; showTab('gacha'); };
$('gachaCloseBtn').onclick = () => { showTab('home'); renderTitleMeta(); };
$('gacha1Btn').onclick = () => { initAudio(); const res = gachaDraw(1); if (res) { gachaLastResults = res; sfx.chest(); renderGacha(); showUrGachaFx(res); } };
$('gacha10Btn').onclick = () => { initAudio(); const res = gachaDraw(10); if (res) { gachaLastResults = res; sfx.chest(); renderGacha(); showUrGachaFx(res); } };
/* ── 第19弾: ガチャでURが出た時だけの神々しい特別演出。
   単発・10連を問わず、その回でURが1体でも出たら1回だけ発火する（天井確定経由でも
   「URが出た」事実で発火）。結果カードは先に通常どおり描画され、演出はその上に被さる。
   タップでスキップでき、自動でも約3秒で閉じて結果表示に合流する ── */
let urFxActive = false, urFxTimer = null, urFxCount = 0;
function showUrGachaFx(results){
  const urs = (results || []).filter(r => r.rarity === 'UR');
  if (!urs.length) return;
  urFxActive = true; urFxCount++;
  // Character icons use a 104-unit drawing space even on the high-DPI reveal.
  const portrait = $('urFxCanvas');
  const ink = portrait.getContext('2d');
  ink.save();
  ink.scale(portrait.width / 104, portrait.height / 104);
  drawCharIcon(portrait, urs[0].id);
  ink.restore();
  $('urFxName').textContent = urs.map(r => CHARS[r.id].name).join(' ＆ ');
  const parts = $('urFxParts'); parts.innerHTML = '';
  for (let i = 0; i < 26; i++) {
    const s = document.createElement('span');
    s.className = 'urP';
    const sz = 5 + Math.random() * 9;
    s.style.width = sz + 'px'; s.style.height = sz + 'px';
    s.style.left = (4 + Math.random() * 92) + '%';
    s.style.animationDelay = (Math.random() * 1.1) + 's';
    parts.appendChild(s);
  }
  $('urFxScr').classList.add('show');
  sfx.urFanfare();
  clearTimeout(urFxTimer);
  urFxTimer = setTimeout(hideUrGachaFx, 3000);
}
function hideUrGachaFx(){
  if (!urFxActive) return;
  urFxActive = false;
  clearTimeout(urFxTimer);
  $('urFxScr').classList.remove('show');
}
$('urFxScr').onclick = () => { initAudio(); hideUrGachaFx(); };
/* ── 星の継承（転生）パネル ── */
function renderRebirth(){
  const lv = meta.inherit | 0;
  const upStages = Object.keys(UPGRADES).reduce((a, id) => a + (meta.upgrades[id] || 0), 0);
  $('rebirthNow').textContent = `🌟 継承Lv ${lv}（与ダメージ +${3 * lv}% ／ かけら獲得 +${5 * lv}%）`;
  let cond;
  if (lv >= INHERIT_MAX) cond = '継承Lvは上限（20）に達しています。これ以上は転生できません。';
  else if (meta.rebirthReady) cond = '✅ 転生できます（転生権あり）。転生は条件を達成するたびに1回だけ。転生すると権利は消費され、次の転生には条件の再達成が必要です。';
  else cond = `🔒 次の転生には条件の再達成が必要です： いずれかのステージを「ヘル」でクリア、または最初の${REBIRTH_STAGES.length}ステージを「ノーマル」でクリアすると、転生権が1回分もらえます（前回の転生以降のクリアが対象）。`;
  $('rebirthDetail').innerHTML =
    `${cond}<br>` +
    `<span class="lose">【失うもの】パワーアップの強化段階 すべて（現在 ${upStages} 段階・星の加護ふくむ）／ 所持ほしのかけら ⭐${meta.shards} → 0</span><br>` +
    `<span class="keep">【残るもの】キャラ解放・限界突破・ガチャ天井カウンタ・実績とミッション・図鑑・統計・ステージと難易度のクリア記録・称号</span><br>` +
    `<span class="gain">【得るもの】継承Lv +1 → 恒久で 与ダメージ +3%・ほしのかけら獲得 +5%（累積・上限Lv${INHERIT_MAX}）</span>`;
  $('rebirthGoBtn').disabled = !canRebirth();
  $('rebirthGoBtn').textContent = lv >= INHERIT_MAX ? '🌟 継承Lv MAX' : (meta.rebirthReady ? '🌟 転生する' : '🔒 転生権がありません');
  $('rebirthStep1').style.display = 'block';
  $('rebirthStep2').style.display = 'none';
}
$('rebirthBtn').onclick = () => { initAudio(); renderRebirth(); $('rebirthScr').classList.add('show'); };
$('rebirthCloseBtn').onclick = () => { $('rebirthScr').classList.remove('show'); };
$('rebirthGoBtn').onclick = () => {
  initAudio();
  if (!canRebirth()) return;
  $('rebirthStep1').style.display = 'none';
  $('rebirthStep2').style.display = 'block';
};
$('rebirthCancelBtn').onclick = () => { $('rebirthStep1').style.display = 'block'; $('rebirthStep2').style.display = 'none'; };
$('rebirthYesBtn').onclick = () => {
  initAudio();
  if (doRebirth()) {
    sfx.win();
    $('rebirthScr').classList.remove('show');
    renderTitleMeta();
    showBanner(`🌟 星の継承！ 継承Lv ${meta.inherit} になった`);
  } else {
    renderRebirth();
  }
};
/* ── 実績パネル描画 ── */
function fmtProgVal(a, v){
  if (a.fmt === 'time') return fmtTime(Math.floor(v));
  return v.toLocaleString();
}
function renderAch(){
  ensureDaily();
  updateShardUI();
  const cab = $('claimAllBtn');
  if (cab) {
    const c = claimableRewards();
    cab.disabled = c.count === 0;
    cab.textContent = c.count > 0 ? `🎁 まとめて受け取る（${c.count}件・⭐${c.total.toLocaleString()}）` : '🎁 まとめて受け取る';
    const cr = $('claimAllResult'); if (cr) cr.textContent = '';
  }
  const tRow = $('titleRow'); tRow.innerHTML = '';
  const cnt = achCount();
  for (const id in TITLES) {
    const t = TITLES[id];
    const ok = cnt >= t.need;
    const b = document.createElement('button');
    b.className = 'charCard' + (meta.title === id ? ' sel' : '');
    b.dataset.title = id;
    b.innerHTML = `<div class="chName">👑 ${t.name}</div><div class="chDesc">${ok ? (meta.title === id ? '✔ 名乗っている' : 'タップで名乗る') : `実績 ${t.need} 件達成で解放（現在 ${cnt} 件）`}</div>`;
    b.onclick = () => { initAudio(); if (selectTitle(id)) { sfx.pickup(); renderAch(); } };
    tRow.appendChild(b);
  }
  const d = ensureDaily();
  const dList = $('dailyList'); dList.innerHTML = '';
  for (const id of d.ids) {
    const ms = MISSIONS[id]; if (!ms) continue;
    const prog = Math.min(ms.target, d.prog[id] || 0);
    const done = prog >= ms.target, claimed = d.claimed.includes(id);
    const rowEl = document.createElement('div'); rowEl.className = 'shopRow';
    rowEl.innerHTML = `<div class="shopInfo"><div class="shopName">📅 【${MISSION_TIER_NAME[ms.tier]}】 ${ms.name}</div><div class="shopDesc">進捗 ${prog.toLocaleString()} / ${ms.target.toLocaleString()} ・ 報酬 ⭐${ms.reward}</div></div>`;
    const btn = document.createElement('button'); btn.className = 'buyBtn';
    btn.textContent = claimed ? '✔ 受取済' : done ? `⭐ ${ms.reward} 受取` : '進行中';
    btn.disabled = claimed || !done;
    btn.onclick = () => { initAudio(); if (claimDaily(id)) sfx.chest(); };
    rowEl.appendChild(btn); dList.appendChild(rowEl);
  }
  const aList = $('achList'); aList.innerHTML = '';
  for (const id in ACHIEVEMENTS) {
    const a = ACHIEVEMENTS[id];
    const cur = Math.min(a.target, Math.floor(a.get()));
    const done = achDone(id), claimed = meta.achClaimed.includes(id);
    const rowEl = document.createElement('div'); rowEl.className = 'shopRow';
    rowEl.innerHTML = `<div class="shopInfo"><div class="shopName">${done ? '🏆' : '🔒'} ${a.name}</div><div class="shopDesc">${a.desc}（${fmtProgVal(a, cur)} / ${fmtProgVal(a, a.target)}）・ 報酬 ⭐${a.reward}</div></div>`;
    const btn = document.createElement('button'); btn.className = 'buyBtn';
    btn.textContent = claimed ? '✔ 受取済' : done ? `⭐ ${a.reward} 受取` : '未達成';
    btn.disabled = claimed || !done;
    btn.onclick = () => { initAudio(); if (claimAch(id)) sfx.chest(); };
    rowEl.appendChild(btn); aList.appendChild(rowEl);
  }
}
$('achBtn').onclick = () => { initAudio(); showTab('ach'); };
$('achCloseBtn').onclick = () => { showTab('home'); renderTitleMeta(); };
$('claimAllBtn').onclick = () => {
  initAudio();
  const r = claimAllRewards();
  if (r.count > 0) {
    sfx.chest();
    $('claimAllResult').textContent = `🎁 ${r.count}件の報酬 ⭐${r.total.toLocaleString()} を受け取った！`;
    showToast(`🎁 ⭐${r.total.toLocaleString()} を受け取った！`);
  }
};
/* ── 図鑑・統計パネル ── */
function renderStats(){
  const g = $('statsGrid'); if (!g) return;
  const st = meta.stats;
  const items = [
    [st.kills.toLocaleString(), '総撃破数'], [st.gems.toLocaleString(), '総ジェム獲得'],
    [st.shardsEarned.toLocaleString(), '総かけら獲得'], [(st.shardsSpent || 0).toLocaleString(), '総かけら消費'], [st.runs.toLocaleString(), '総プレイ回数'],
    [fmtDur(st.playTime), '総プレイ時間'], ['Lv ' + st.bestLevel, '最高到達レベル'],
    [st.evos.toLocaleString(), '総進化回数'], [st.bossKills.toLocaleString(), '総ボス撃破'],
    [st.clears.toLocaleString(), 'クリア回数'], [st.coopClears.toLocaleString(), '協力クリア'],
    [fmtTime(st.endlessBest), 'エンドレス最長'], [Object.keys(meta.dex.weapons).length + ' 種', '集めた武器'],
    [(meta.inherit | 0) > 0 ? 'Lv ' + meta.inherit : '―', '継承Lv（星の継承）'],
    [STAGE_ORDER.filter(s => diffCleared(s, 'hell')).length + ' / ' + STAGE_ORDER.length, 'ヘルクリア']
  ];
  g.innerHTML = items.map(([v, k]) => `<div class="statBox"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');
}
function renderDex(){
  renderStats();
  const eList = $('dexEnemies'); eList.innerHTML = '';
  let seen = 0;
  const eTotal = Object.keys(ENEMY_TYPES).length;
  for (const id in ENEMY_TYPES) {
    const info = ENEMY_DEX[id] || { name: id, icon: '❓', desc: '' };
    const cnt = meta.dex.enemies[id];
    const found = cnt !== undefined;
    if (found) seen++;
    const card = document.createElement('div'); card.className = 'dexCard';
    card.dataset.enemy = id;
    card.innerHTML = found
      ? `<div class="dexIcon">${info.icon}</div><div class="dexName">${info.name}</div><div class="dexDesc">${info.desc}<br>撃破 ${cnt} 体</div>`
      : `<div class="dexIcon sil">${info.icon}</div><div class="dexName">？？？</div><div class="dexDesc">まだ出会っていない</div>`;
    eList.appendChild(card);
  }
  $('dexEnemyCount').textContent = seen + ' / ' + eTotal;
  const wList = $('dexWeapons'); wList.innerHTML = '';
  let owned = 0;
  const wTotal = Object.keys(WEAPONS).length;
  for (const id in WEAPONS) {
    const w = WEAPONS[id];
    const has = !!meta.dex.weapons[id];
    if (has) owned++;
    const card = document.createElement('div'); card.className = 'dexCard' + (w.evo ? ' evoDex' : '');
    card.dataset.weapon = id;
    card.innerHTML = has
      ? `<div class="dexIcon">${w.icon}</div><div class="dexName">${w.evo ? '⚡' : ''}${w.name}</div><div class="dexDesc">${w.desc}</div>`
      : `<div class="dexIcon sil">${w.icon}</div><div class="dexName">？？？</div><div class="dexDesc">${w.evo ? '進化武器：まだ見ていない' : 'まだ手に入れていない'}</div>`;
    wList.appendChild(card);
  }
  $('dexWeaponCount').textContent = owned + ' / ' + wTotal;
  const cList = $('dexChars'); cList.innerHTML = '';
  let cOwned = 0;
  const cTotal = Object.keys(CHARS).length;
  for (const id in CHARS) {
    const ch = CHARS[id];
    const has = meta.unlocked.includes(id);
    if (has) cOwned++;
    const lb = lbOf(id);
    const rar = charRarity(id);
    const card = document.createElement('div'); card.className = 'dexCard' + (rar === 'SSR' || rar === 'UR' ? ' evoDex' : '');
    card.dataset.char = id;
    card.innerHTML = has
      ? `<canvas width="104" height="104"></canvas><div class="dexName">${rar ? `<span style="color:${RARITY_COLORS[rar]};font-weight:900">${rar}</span> ` : ''}${ch.name}${lb > 0 ? ` <span style="color:#F5A623">凸${lb}</span>` : ''}</div><div class="dexDesc">${ch.desc}</div>`
      : `<canvas width="104" height="104" class="sil"></canvas><div class="dexName">？？？</div><div class="dexDesc">ガチャで入手できる${rar ? `（${rar}）` : ''}キャラ</div>`;
    cList.appendChild(card);
    drawCharIcon(card.querySelector('canvas'), id);
  }
  $('dexCharCount').textContent = cOwned + ' / ' + cTotal;
}
$('dexBtn').onclick = () => { initAudio(); showTab('dex'); };
$('dexCloseBtn').onclick = () => { showTab('home'); renderTitleMeta(); };
$('coopBtn').onclick = () => {
  if (window.PWSolo) return; /* ソロモード時はマルチ無効 */
  initAudio();
  $('lobbyScr').classList.add('show');
  if (!peerAvailable()) setLobbyStatus('<span class="err">オンライン機能を読み込めませんでした。通信環境を確認してください。</span>');
};

/* ═══════════════ 協力プレイ（PeerJS・ホスト権威） ═══════════════
   ホストが全シミュレーションを実行し、約10Hzでスナップショットを配信。
   ゲストは入力ベクトルだけを送り、スナップショットを補間描画する。
   XPはチーム共有。レベルアップは両者の選択がそろうまで全員停止。
   協力のベスト記録はソロ用キーとは別のキーに保存する。 */
const PEER_PREFIX = 'playweb-sv-';
const PEER_OPTS = { config: { iceServers: [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
] } };
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; /* I,O,0,1 を除外 */
function genRoomCode(){
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
  return code;
}
function peerAvailable(){ return typeof window.Peer !== 'undefined'; }
function setLobbyStatus(html){ $('lobbyStatus').innerHTML = html; }
function sendNet(obj){ if (NET.conn && NET.conn.open) { try { NET.conn.send(obj); } catch (e) {} } }
function startHeartbeat(){ stopHeartbeat(); NET.heartbeatTimer = setInterval(() => sendNet({ t: 'ping' }), 8000); }
function stopHeartbeat(){ if (NET.heartbeatTimer) clearInterval(NET.heartbeatTimer); NET.heartbeatTimer = null; }
function armConnTimer(msg){
  disarmConnTimer();
  NET.connTimer = setTimeout(() => { if (!NET.active) setLobbyStatus('<span class="err">' + msg + '</span>'); }, 25000);
}
function disarmConnTimer(){ if (NET.connTimer) clearTimeout(NET.connTimer); NET.connTimer = null; }
function cleanupNet(){
  stopHeartbeat(); disarmConnTimer();
  if (NET.retryTimer) { clearTimeout(NET.retryTimer); NET.retryTimer = null; }
  if (NET.conn) { try { NET.conn.close(); } catch (e) {} NET.conn = null; }
  if (NET.peer) { try { NET.peer.destroy(); } catch (e) {} NET.peer = null; }
  NET.role = null; NET.active = false; NET.inGame = false; NET.guestReady = false;
  NET.reconnecting = false; NET.started = false; NET.snap = null;
  /* 終了した部屋のコードを残すと friends.js が旧コードを拾って死んだ部屋へ
     招待してしまうため必ず消す */
  window.PW_ROOM_CODE = '';
  const rcEl = $('roomCodeText'); if (rcEl) rcEl.textContent = '';
  const rcWrap = $('roomCodeWrap'); if (rcWrap) rcWrap.style.display = 'none';
}
function setupConn(c){
  const stale = NET.conn;
  if (stale && stale !== c) { try { stale.close(); } catch (e) {} }
  NET.conn = c;
  c.on('data', msg => { if (NET.conn !== c) return; handleNetData(msg); });
  c.on('open', () => { if (NET.conn !== c) return; disarmConnTimer(); });
  c.on('close', () => { if (NET.conn !== c) return; onConnClose(); });
  c.on('error', () => {});
}
function onConnClose(){
  stopHeartbeat();
  if (NET.role === 'host') {
    if (NET.inGame) {
      P2.ai = true;
      $('netStatus').textContent = '⚠ 相方が切断中… AIが操作しています（再接続待ち）';
      autoPickGuest();
    } else if (NET.started === false) {
      NET.guestReady = false;
      $('coopStartBtn').style.display = 'none';
      setLobbyStatus('相手が切断しました。参加を待っています…');
    }
  } else if (NET.role === 'guest') {
    if (NET.inGame) {
      $('netStatus').textContent = '⚠ 接続が切れました。再接続しています…';
      scheduleGuestReconnect();
    } else {
      setLobbyStatus('<span class="err">ホストとの接続が切れました。</span>');
    }
  }
}
function hostCreateRoom(codeArg, pwRetry){
  if (window.PWSolo) return; /* ソロモード時はマルチ無効 */
  if (!peerAvailable()) { setLobbyStatus('<span class="err">オンライン機能を読み込めませんでした。通信環境を確認してください。</span>'); return; }
  cleanupNet();
  NET.role = 'host';
  NET.code = (typeof codeArg === 'string' && codeArg.length === 6) ? codeArg.toUpperCase() : genRoomCode();
  try { NET.peer = new Peer(PEER_PREFIX + NET.code, PEER_OPTS); }
  catch (e) { setLobbyStatus('<span class="err">接続の作成に失敗しました。</span>'); NET.role = null; return; }
  /* Peer の 'open' が来ないまま「作成中」で固まらないようタイムアウトを張る */
  const hostPeer = NET.peer; let hostOpened = false;
  setTimeout(() => {
    if (NET.peer === hostPeer && !hostOpened){
      cleanupNet();
      setLobbyStatus('<span class="err">接続を確立できませんでした（部屋の作成がタイムアウトしました）。通信環境を確認してもう一度お試しください。</span>');
    }
  }, 15000);
  NET.peer.on('open', () => {
    hostOpened = true;
    window.PW_ROOM_CODE = NET.code;
    $('roomCodeWrap').style.display = 'block';
    setLobbyStatus('相手の参加を待っています…');
  });
  NET.peer.on('connection', c => {
    setupConn(c);
    if (!NET.active) armConnTimer('相手との接続を確立できませんでした。相手にもう一度参加してもらうか、ネットワーク環境を変えてお試しください。');
  });
  NET.peer.on('error', err => {
    if (err && err.type === 'unavailable-id') { try { NET.peer.destroy(); } catch (e) {} if ((pwRetry || 0) < 10) setTimeout(() => hostCreateRoom(codeArg, (pwRetry || 0) + 1), 700); else setLobbyStatus('<span class="err">部屋を作成できませんでした。もう一度お試しください。</span>'); }
  });
}
function guestJoin(code){
  if (window.PWSolo) return; /* ソロモード時はマルチ無効 */
  if (!peerAvailable()) { setLobbyStatus('<span class="err">オンライン機能を読み込めませんでした。通信環境を確認してください。</span>'); return; }
  cleanupNet();
  NET.role = 'guest'; NET.code = code;
  try { NET.peer = new Peer(undefined, PEER_OPTS); }
  catch (e) { setLobbyStatus('<span class="err">接続の作成に失敗しました。</span>'); NET.role = null; return; }
  const joinPeer = NET.peer;
  const joinDeadline = Date.now() + 20000;
  let joinPeerOpen = false, joinConnOpen = false, joinFailed = false;
  const tryJoinConnect = () => {
    const c = NET.peer.connect(PEER_PREFIX + code, { reliable: true });
    setupConn(c);
    c.on('open', () => { joinConnOpen = true; NET.active = true; sendNet({ t: 'hello', char: meta.char, vw: window.innerWidth, vh: window.innerHeight }); startHeartbeat(); });
    armConnTimer('接続を確立できませんでした。ネットワーク環境を変えてもう一度お試しください。');
  };
  NET.peer.on('open', () => { joinPeerOpen = true; tryJoinConnect(); });
  /* ゲスト側 Peer の 'open' 自体が来ない場合も固まらないようにする */
  setTimeout(() => {
    if (NET.peer === joinPeer && !joinPeerOpen){
      cleanupNet();
      setLobbyStatus('<span class="err">接続を確立できませんでした（タイムアウト）。通信環境を確認してもう一度お試しください。</span>');
    }
  }, 15000);
  NET.peer.on('error', err => {
    if (err && err.type === 'peer-unavailable' && !NET.inGame && !joinFailed){
      /* ホストの Peer 登録が間に合っていないだけのことがあるため即失敗にせず、
         同じ Peer から最大20秒ほど再接続を試みてから失敗にする */
      if (!joinConnOpen && Date.now() < joinDeadline){
        setLobbyStatus('接続しています…（部屋を探しています）');
        setTimeout(() => { if (NET.peer === joinPeer && !joinConnOpen && !joinFailed && NET.role === 'guest') tryJoinConnect(); }, 1500);
        return;
      }
      /* 意見対応: 部屋が見つからない場合は原因に合った文言で確定させる。
         以前はここで文言を出しても接続タイマー（25秒）が残っており、後から
         汎用文言「接続を確立できませんでした。コードが正しいか…」に上書きされ、
         30〜40秒待たされた末に原因違いの案内になっていた。タイマーを解除し、
         Peer も破棄して参加処理をここで終了する */
      joinFailed = true;
      cleanupNet();
      setLobbyStatus('<span class="err">部屋が見つかりませんでした（ホストが退出した可能性があります）。もう一度招待してもらってください。</span>');
    }
  });
  setLobbyStatus('接続しています…');
}
/* ===== ゲーセン対戦の自動接続（PW_MATCH） =====
   ゲーセンで対戦/協力が成立して遷移してきた場合、決定的ルームコード
   PW_MATCH_CODE でホストは部屋作成・ゲストは自動参加する。
   PeerJS 読込（friends.js 経由）を最大約10秒待つ。ソロモードでは何もしない。 */
(function pwArcadeAutoJoin() {
  var m = window.PW_MATCH;
  if (!m || window.PWSolo) return;
  if (m.npc) { /* CPU対戦/協力NPCが無いのでソロ画面のまま */ return; }
  return; /* v246: ゲーセン協力はGameSessionDO(末尾アダプタ)へ移行 */
  var code = window.PW_MATCH_CODE || m.code;
  if (!code) return;
  var tries = 0;
  function attempt() {
    if (true && typeof Peer === 'undefined') {
      if (window.PWFriends && PWFriends.ensurePeerLib) { try { PWFriends.ensurePeerLib(); } catch (e) {} }
      if (++tries <= 20) { setTimeout(attempt, 500); return; }
    }
    try { $('lobbyScr').classList.add('show'); } catch (e) {}
    if (m.role === 'host') hostCreateRoom(code); else guestJoin(code);
  }
  function kick() { setTimeout(attempt, 300); }
  if (document.readyState === 'complete') kick();
  else window.addEventListener('load', kick);
})();
function scheduleGuestReconnect(){
  if (NET.retryTimer) clearTimeout(NET.retryTimer);
  NET.reconnecting = true; NET.retryCount = 0;
  const attempt = () => {
    if (NET.role !== 'guest' || !NET.reconnecting) return;
    NET.retryCount++;
    if (NET.retryCount > 20) { NET.reconnecting = false; guestHostGone(); return; }
    NET.retryTimer = setTimeout(attempt, 5000);
    try {
      if (NET.peer) { try { NET.peer.destroy(); } catch (e) {} }
      NET.peer = new Peer(undefined, PEER_OPTS);
      NET.peer.on('open', () => {
        const c = NET.peer.connect(PEER_PREFIX + NET.code, { reliable: true });
        setupConn(c);
        c.on('open', () => { NET.reconnecting = false; sendNet({ t: 'hello', char: meta.char, rejoin: true, vw: window.innerWidth, vh: window.innerHeight }); startHeartbeat(); $('netStatus').textContent = ''; });
      });
      NET.peer.on('error', err => {
        if (err && err.type === 'peer-unavailable') { NET.reconnecting = false; guestHostGone(); }
      });
    } catch (e) {}
  };
  NET.retryTimer = setTimeout(attempt, 1500);
}
function guestHostGone(){
  if (NET.retryTimer) { clearTimeout(NET.retryTimer); NET.retryTimer = null; }
  NET.reconnecting = false;
  quitToTitle();
  $('bestBox').innerHTML = '⚠ ホストとの接続が切れました（協力プレイは終了しました）';
}
function startCoopGame(){
  initAudio();
  coopMode = true; NET.inGame = true; NET.started = true;
  NET_DPR_CAP = 1.5; resize(); /* 第14弾: 協力中は描画を軽量化 */
  snapWpCache = [null, null]; /* 武器/パッシブの差分送信キャッシュをリセット（全量送る） */
  resetGame();
  S.state = 'play';
  $('lobbyScr').classList.remove('show'); $('titleScr').classList.remove('show'); $('endScr').classList.remove('show');
  $('hud').style.display = 'block'; $('bossWrap').style.display = 'none';
  $('netStatus').textContent = P2.ai ? '⚠ 相方が切断中… AIが操作しています（再接続待ち）' : '';
  sendNet({ t: 'start', hostChar: P.char, stage: S.stage, diff: S.difficulty, mode: S.timeMode }); /* 第17弾: 制限時間モードも同期 */
  sendNet(buildSnapshot());
  renderWeaponsBar(); updateHud();
}
/* ── 第14弾: 協力スナップショットの軽量化 ──
   従来は敵・弾・ジェムを「名前付きオブジェクトの配列」で全数送っており、敵300体規模で
   1通あたり約47KB（10Hzで約470KB/s）になっていた。対策:
   1) タプル配列化＋数値の量子化（敵 [id, 種類idx, x, y, hp, maxHp, r, 被弾flash×100, フラグ(slow/elite/gold), wob×100, fuse×10]、
      弾 [id, 種類idx, x, y, vx, vy, spin×100, r, armT×10, big]、ジェム [x, y, val]）
   2) 同期範囲の限定: どちらかのプレイヤーから syncRadius() 内にあるものだけ送る
      （エリート/金エリート/ボスは遠くても常に送る）。ホストのシミュレーションは全数従来どおり。
   3) 武器/パッシブは変化した時だけ送る（players[].wp、無変化なら null）。 */
const ENEMY_TYPE_LIST = Object.keys(ENEMY_TYPES);
const ENEMY_TYPE_IDX = {}; ENEMY_TYPE_LIST.forEach((t, i) => { ENEMY_TYPE_IDX[t] = i; });
const PROJ_TYPE_LIST = ['star', 'comet', 'arrow', 'fan', 'ice', 'leaf', 'nova', 'mine', 'missile', 'wave', 'fam', 'turret', 'scythe', 'patch', 'vortex', 'thorn', 'mfall', 'bfly', 'tshot', 'feather', 'hellorb', 'ofuda']; /* 第16弾・第17弾: 末尾に追加（既存インデックス不変） */
const PROJ_TYPE_IDX = {}; PROJ_TYPE_LIST.forEach((t, i) => { PROJ_TYPE_IDX[t] = i; });
let snapWpCache = [null, null];
function syncRadius(){
  let hd = Math.hypot(viewW || 800, viewH || 600);
  if (NET.guestView) hd = Math.max(hd, Math.hypot(NET.guestView.w, NET.guestView.h));
  return clamp(hd / 2 + 420, 1300, 2400);
}
function buildSnapshot(){
  const R = syncRadius(), R2 = R * R, RP = R + 250, RP2 = RP * RP;
  const pls = activePlayers();
  const nearAny = (x, y, r2) => { for (const p of pls) { if (dist2(x, y, p.x, p.y) <= r2) return true; } return false; };
  return {
    t: 'state', stage: S.stage, diff: S.difficulty, mode: S.timeMode, fountains: S.fountains.map(f => ({ x: Math.round(f.x), y: Math.round(f.y), r: f.r, ttl: Math.round(f.ttl * 10) / 10 })),
    time: S.time, kills: S.kills, gemsCollected: Math.floor(S.gemsCollected),
    team: { level: P.level, xp: Math.floor(P.xp), xpNext: P.xpNext },
    phase: S.state, endless: S.endless, cleared: S.cleared,
    boss: (S.bossRef && !S.bossRef.dead) ? { hp: S.bossRef.hp, maxHp: S.bossRef.maxHp, mini: false }
      : (S.miniRef && !S.miniRef.dead) ? { hp: S.miniRef.hp, maxHp: S.miniRef.maxHp, mini: true } : null,
    players: pls.map((p, i) => {
      const wk = JSON.stringify(p.weapons) + '|' + JSON.stringify(p.passives);
      let wp = null;
      if (snapWpCache[i] !== wk) { snapWpCache[i] = wk; wp = { weapons: p.weapons.map(w => ({ id: w.id, lv: w.lv })), passives: p.passives }; }
      return {
        x: Math.round(p.x), y: Math.round(p.y), hp: Math.ceil(p.hp), mhp: maxHp(p),
        face: p.face, dirX: p.dirX, dirY: p.dirY, moving: p.moving, char: p.char,
        alive: p.alive, reviveT: Math.max(0, Math.ceil(p.reviveT)), hurtT: p.hurtT, orbitAng: p.orbitAng,
        wp
      };
    }),
    enemies: enemies.filter(e => !e.dead && (e.elite || e.gold || e === S.bossRef || e === S.miniRef || nearAny(e.x, e.y, R2))).map(e => [
      e.eid, ENEMY_TYPE_IDX[e.type], Math.round(e.x), Math.round(e.y), Math.ceil(e.hp), Math.ceil(e.maxHp), Math.round(e.r),
      Math.round(e.flash * 100), (e.slowT > 0 ? 1 : 0) | (e.elite ? 2 : 0) | (e.gold ? 4 : 0), Math.round(e.wob * 100), e.fuse < 0 ? -1 : Math.round(e.fuse * 10)
    ]),
    projs: projs.filter(p => nearAny(p.x, p.y, RP2)).map(p => {
      const ti = PROJ_TYPE_IDX[p.type];
      const a = [p.pid, ti === undefined ? -1 : ti, Math.round(p.x), Math.round(p.y), Math.round(p.vx), Math.round(p.vy), Math.round((p.spin || 0) * 100), Math.round(p.r || 0), Math.round((p.armT || 0) * 10), p.big || 0];
      if (ti === undefined) a.push(p.type); /* 未知の種類は文字列で送る（将来の武器追加への保険） */
      return a;
    }),
    gems: gems.filter(g => nearAny(g.x, g.y, R2)).map(g => [Math.round(g.x), Math.round(g.y), g.val]),
    pickups: pickups.map(pk => ({ x: Math.round(pk.x), y: Math.round(pk.y) }))
  };
}
function handleNetData(msg){
  if (!msg || !msg.t || msg.t === 'ping') return;
  if (NET.role === 'host') hostOnData(msg);
  else if (NET.role === 'guest') guestOnData(msg);
}
function hostOnData(msg){
  if (msg.t === 'hello') {
    NET.guestChar = CHARS[msg.char] ? msg.char : 'nowa';
    NET.guestReady = true; NET.active = true;
    if (msg.vw && msg.vh) NET.guestView = { w: msg.vw, h: msg.vh }; /* 第14弾: 同期範囲の計算に使う */
    snapWpCache = [null, null]; /* 再接続したゲストには武器/パッシブを全量送り直す */
    startHeartbeat();
    if (NET.inGame) {
      P2.ai = false;
      $('netStatus').textContent = '';
      if (S.state === 'levelup' && lvPhase && !lvPhase.guestDone) sendNet({ t: 'choices', picks: lvPhase.guestChoices });
      sendNet(buildSnapshot());
    } else {
      $('coopStartBtn').style.display = 'inline-block';
      setLobbyStatus(`相手（${CHARS[NET.guestChar].name}）が接続しました！「協力スタート」で開始できます。`);
    }
  } else if (msg.t === 'input') {
    if (!P2.ai) { P2.input.x = clamp(msg.dx || 0, -1, 1); P2.input.y = clamp(msg.dy || 0, -1, 1); }
  } else if (msg.t === 'pick') {
    if (lvPhase && !lvPhase.guestDone && S.state === 'levelup') {
      applyPick(P2, lvPhase.guestChoices[msg.idx | 0]);
      lvPhase.guestDone = true;
      checkLvDone();
    }
  } else if (msg.t === 'skip') {
    /* 第17弾: ゲストのスキップ（何も適用せず完了扱い） */
    if (lvPhase && !lvPhase.guestDone && S.state === 'levelup') {
      lvPhase.guestDone = true;
      checkLvDone();
    }
  } else if (msg.t === 'reroll') {
    /* 第17弾: ゲストの再抽選リクエスト（ホストが引き直して送り返す） */
    if (lvPhase && !lvPhase.guestDone && S.state === 'levelup') {
      lvPhase.guestChoices = rollPicks(P2);
      sendNet({ t: 'choices', picks: lvPhase.guestChoices, reroll: true });
    }
  } else if (msg.t === 'chestpick') {
    if (S.state === 'chest' && S.chestPicker === P2) applyChestChoice(P2, ['lv', 'rare', 'gems'].includes(msg.which) ? msg.which : 'rare');
  } else if (msg.t === 'buy') {
    /* 行商人ねこ: ゲストの購入リクエストをホスト権威で検証して適用する */
    const item = MERCHANT_ITEMS[msg.idx | 0];
    if (item && performance.now() <= S.merchantUntil && !S.merchantGuestBought && Math.floor(S.gemsCollected) >= item.cost) {
      S.gemsCollected = Math.max(0, S.gemsCollected - item.cost);
      S.merchantGuestBought = true;
      applyMerchantEffect(P2, item.id);
    }
  }
}
function guestOnData(msg){
  if (msg.t === 'start') {
    NET.active = true; NET.inGame = true; NET.started = true;
    coopMode = true;
    NET_DPR_CAP = 1.5; resize(); /* 第14弾: 協力中は描画を軽量化 */
    if (STAGES[msg.stage]) S.stage = msg.stage;
    if (DIFFS[msg.diff]) S.difficulty = msg.diff; // 難易度はホストの選択に従う
    if (TIME_MODES[msg.mode]) S.timeMode = msg.mode; // 第17弾: 制限時間モードもホストに従う
    S.fountains = []; S.pendingLv = false; S.pendingLvFree = 0; S.pendingChoices = null; S.pendingChest = null; S.pendingGuestChest = false; closeMerchant();
    hideBanner(); /* ゲスト開始も resetGame を通らないため、ここで前ランのバナーを消す */
    renderEnemyMap.clear(); renderProjMap.clear();
    resetPlayer(P, CHARS[msg.hostChar] ? msg.hostChar : 'nowa', null);
    resetPlayer(P2, meta.char, meta.upgrades);
    if (!window.__pwSession?.spectator) dexWeapon(P2.weapons[0].id);
    P.level = 1; P.xp = 0; P.xpNext = xpForLevel(1);
    enemies = []; projs = []; gems = []; parts = []; texts = []; clouds = []; fx = []; pickups = []; eshots = [];
    S.time = 0; S.kills = 0; S.cleared = false; S.endless = false; S.timeCountedAt = 0;
    S.gemsCollected = 0; S.shardsPaid = 0; S.clearBonusPaid = false; S.startGemPaid = false; S.shardFrozen = false; S.runShardGain = 0; S.guestBoss = null; S.statsCounted = false; applySnapshot._lk = 0; applySnapshot._lg = 0; applySnapshot._lv = undefined; applySnapshot._boss = false;
    lvOps = freshLvOps(); lvSession = null; /* 第17弾: ゲスト側も再抽選/スキップ回数をリセット（第18弾: ゲスト自身のショップ段階で決まる） */
    S.state = 'play';
    $('lobbyScr').classList.remove('show'); $('titleScr').classList.remove('show'); $('endScr').classList.remove('show');
    $('hud').style.display = 'block'; $('bossWrap').style.display = 'none';
    $('netStatus').textContent = '';
    renderWeaponsBar();
  } else if (msg.t === 'state') {
    applySnapshot(msg);
  } else if (msg.t === 'choices') {
    /* 行商人を開いている間は選択画面を後回しにする（店が後ろに隠れて買えなくなるため）。
       保留した選択肢は closeMerchant 後の flushPendingLevelUp で表示する */
    if (S.merchant) { S.pendingChoices = msg; return; }
    S.state = 'levelup';
    if (!msg.reroll) { sfx.levelup(); applySnapshot._lvSndT = performance.now(); } /* 第14弾: ゲスト側のレベルアップ音（再抽選の応答では鳴らさない） */
    if (!msg.picks || !msg.picks.length) {
      /* 仕様変更（第19弾相当）: 自分の選択肢が無い場合はカードを出さず待機表示のみ。
         ホスト側では最初から完了扱いになっており、ホストの選択が終われば resume で復帰する */
      closeLvSession();
      $('lvCards').innerHTML = '';
      const w = $('lvWait'); w.style.display = 'block'; w.textContent = 'ホストの選択を待っています…';
      $('levelScr').classList.add('show');
      return;
    }
    const guestWaitFn = () => {
      closeLvSession();
      $('lvCards').innerHTML = '';
      const w = $('lvWait'); w.style.display = 'block'; w.textContent = 'ホストの選択を待っています…';
    };
    showPickUI(P2, msg.picks, pk => {
      if (pk.kind === 'evo') { meta.stats.evos++; saveMeta(); addDailyProg('evo', 1); const ev2 = EVOLUTIONS[pk.id]; if (ev2) dexWeapon(ev2.to); }
      if (pk.kind === 'weapon') dexWeapon(pk.id);
      sendNet({ t: 'pick', idx: msg.picks.indexOf(pk) });
      guestWaitFn();
    }, () => { sendNet({ t: 'skip' }); guestWaitFn(); }); /* 第17弾: ゲストのスキップ（何も適用されない） */
  } else if (msg.t === 'chest') {
    /* 行商人を開いている間は宝箱画面を後回しにする（レベルアップ選択肢の保留と同じ方式）。
       保留した宝箱は closeMerchant 後の flushPendingChest で表示する */
    if (S.merchant) { S.pendingGuestChest = true; return; }
    S.state = 'chest';
    sfx.chest(); /* 第14弾: ゲスト側の宝箱音 */
    $('chestScr').classList.add('show');
  } else if (msg.t === 'resume') {
    closeLvSession();
    $('levelScr').classList.remove('show');
    $('lvWait').style.display = 'none';
    if (S.state === 'levelup') S.state = 'play';
  } else if (msg.t === 'endless') {
    S.endless = true; $('endScr').classList.remove('show'); S.state = 'play';
    showBanner('🌌 エンドレスモード！ 限界に挑戦');
  } else if (msg.t === 'event') {
    guestOnEvent(msg);
  } else if (msg.t === 'end') {
    if (window.__pwSession?.spectator) {
      showEndScreen(!!msg.cleared, false, 0);
      $('endShards').textContent = $('endCoins').textContent = '';
      $('guestEndNote').textContent = '観戦中';
      return;
    }
    const isNew = saveBest(!!msg.cleared);
    const gain = awardShards(!!msg.cleared);
    recordRunStats(!!msg.cleared);
    /* フレンド戦績（friends.js）へ協力記録（ゲスト側） */
    if (coopMode && window.PWFriends && PWFriends.recordMatch) PWFriends.recordMatch('coop', { cleared: !!msg.cleared });
    showEndScreen(!!msg.cleared, isNew, gain);
  }
}
const renderEnemyMap = new Map(), renderProjMap = new Map();
function applySnapshot(snap){
  NET.snap = snap;
  if (snap.stage && STAGES[snap.stage]) S.stage = snap.stage;
  if (snap.diff && DIFFS[snap.diff]) S.difficulty = snap.diff;
  if (TIME_MODES[snap.mode]) S.timeMode = snap.mode;
  S.fountains = (snap.fountains || []).map(f => ({ x: f.x, y: f.y, r: f.r, ttl: f.ttl, max: 25 }));
  S.time = snap.time; S.kills = snap.kills; S.gemsCollected = snap.gemsCollected || 0;
  S.endless = !!snap.endless; S.cleared = !!snap.cleared;
  P.level = snap.team.level; P.xp = snap.team.xp; P.xpNext = snap.team.xpNext;
  /* ゲスト側の実績統計: スナップショットの差分で概算する */
  if (applySnapshot._lk === undefined) { applySnapshot._lk = S.kills; applySnapshot._lg = S.gemsCollected; }
  const dk = S.kills - applySnapshot._lk, dg = Math.floor(S.gemsCollected) - Math.floor(applySnapshot._lg);
  if (!window.__pwSession?.spectator && dk > 0) { meta.stats.kills += dk; addDailyProg('kills', dk); metaDirty = true; }
  if (!window.__pwSession?.spectator && dg > 0) { meta.stats.gems += dg; addDailyProg('gems', dg); metaDirty = true; sfx.pickup(); /* 第14弾: ゲスト側のジェム取得音 */ }
  applySnapshot._lk = S.kills; applySnapshot._lg = S.gemsCollected;
  if (!window.__pwSession?.spectator) checkDailyMarks();
  S.guestBoss = snap.boss || null;
  $('bossWrap').style.display = snap.boss ? 'block' : 'none';
  if (snap.boss) $('bossName').textContent = snap.boss.mini ? '👹 ' + stageDef().miniName : '👑 ' + stageDef().bossName;
  /* 第14弾: ゲスト側の効果音。ゲストは描画専用パスで、sfx の発火箇所（ホスト側シミュレーション）を
     一切通らないため無音だった。スナップショットの差分から拾える音はここで鳴らす */
  const meP = players[1], ptP = players[0], smP = snap.players[1], spP = snap.players[0];
  if (smP && meP && meP._snapInit) {
    if (meP.alive && smP.alive && smP.hp < meP.hp - .5 && performance.now() - (applySnapshot._hurtSnd || 0) > 160) { applySnapshot._hurtSnd = performance.now(); sfx.hurt(); }
    if (meP.alive && !smP.alive) sfx.boom();                                  /* 自分がダウン */
    else if (!meP.alive && smP.alive) sfx.levelup();                          /* 自分が復活 */
    if (ptP && spP) {
      if (ptP.alive && !spP.alive) beep(220, 110, .25, 'sawtooth', .3);       /* 相方がダウン */
      else if (!ptP.alive && spP.alive) beep(660, 990, .12, 'sine', .25);     /* 相方が復活 */
    }
  }
  if (applySnapshot._lv !== undefined && snap.team.level > applySnapshot._lv && performance.now() - (applySnapshot._lvSndT || 0) > 3000) sfx.levelup();
  applySnapshot._lv = snap.team.level;
  if (snap.boss && !applySnapshot._boss) sfx.boss();
  applySnapshot._boss = !!snap.boss;
  snap.players.forEach((sp, i) => {
    const p = players[i]; if (!p) return;
    p.tx = sp.x; p.ty = sp.y;
    if (!p._snapInit) { p.x = sp.x; p.y = sp.y; p._snapInit = true; }
    p.hp = sp.hp; p.snapMaxHp = sp.mhp; p.char = sp.char; p.face = sp.face;
    p.dirX = sp.dirX; p.dirY = sp.dirY; p.moving = sp.moving; p.hurtT = sp.hurtT;
    p.alive = sp.alive; p.reviveT = sp.reviveT; p.orbitAng = sp.orbitAng;
    if (sp.wp) { p.weapons = sp.wp.weapons; p.passives = sp.wp.passives || {}; } /* 第14弾: 武器/パッシブは変化時のみ届く */
    if (sp.moving) p.bob += .18;
  });
  /* 第17弾: スタンプ方式で掃引する。従来は Set と [...keys()] と [...values()] を10Hzで
     毎回割り当てており GC 負荷になっていた。敵・弾・ジェムのオブジェクトと配列を使い回す */
  const stamp = (applySnapshot._stamp = (applySnapshot._stamp || 0) + 1);
  for (const se of snap.enemies) { /* 第14弾: タプル [id, 種類idx, x, y, hp, maxHp, r, flash×100, flags, wob×100, fuse×10] */
    const etype = ENEMY_TYPE_LIST[se[1]];
    let e = renderEnemyMap.get(se[0]);
    if (!e) { e = { eid: se[0], dead: false, vx: 0, vy: 0, hitCd: 0, orbitCd: 0, slowT: 0 }; renderEnemyMap.set(se[0], e); e.x = se[2]; e.y = se[3]; e.tx = se[2]; e.ty = se[3]; dexSee(etype); } // 図鑑の遭遇記録は新規の敵だけ（従来は全敵×10Hzで呼んでいた）
    e._st = stamp;
    e.tx = se[2]; e.ty = se[3]; e.type = etype; e.hp = se[4]; e.maxHp = se[5]; e.r = se[6];
    e.flash = se[7] / 100; e.slow = !!(se[8] & 1); e.elite = !!(se[8] & 2); e.gold = !!(se[8] & 4); e.wob = se[9] / 100; e.fuse = se[10] < 0 ? -1 : se[10] / 10;
  }
  for (const [id, e] of renderEnemyMap) if (e._st !== stamp) renderEnemyMap.delete(id);
  enemies.length = 0; for (const e of renderEnemyMap.values()) enemies.push(e);
  let sawNewProj = false;
  for (const sp of snap.projs) { /* 第14弾: タプル [id, 種類idx, x, y, vx, vy, spin×100, r, armT×10, big] */
    let pr = renderProjMap.get(sp[0]);
    if (!pr) { pr = {}; renderProjMap.set(sp[0], pr); pr.x = sp[2]; pr.y = sp[3]; sawNewProj = true; }
    pr._st = stamp;
    pr.tx = sp[2]; pr.ty = sp[3];
    pr.ax = sp[2]; pr.ay = sp[3]; pr.at = performance.now(); /* デッドレコニングのアンカー */
    pr.type = sp[1] >= 0 ? PROJ_TYPE_LIST[sp[1]] : sp[10]; pr.vx = sp[4]; pr.vy = sp[5]; pr.spin = sp[6] / 100; pr.r = sp[7]; pr.armT = sp[8] / 10; pr.big = sp[9];
  }
  if (sawNewProj) sfx.shoot(); /* 第14弾: ゲスト側の発射音（sfx.shoot 内で70msに間引き） */
  for (const [id, pr] of renderProjMap) if (pr._st !== stamp) renderProjMap.delete(id);
  projs.length = 0; for (const pr of renderProjMap.values()) projs.push(pr);
  /* ジェムはプール配列のオブジェクトを使い回す（従来は毎回 map で全数新規生成していた） */
  const gemPool = applySnapshot._gemPool || (applySnapshot._gemPool = []);
  for (let i = 0; i < snap.gems.length; i++) {
    const g = snap.gems[i];
    if (gemPool[i]) { gemPool[i].x = g[0]; gemPool[i].y = g[1]; gemPool[i].val = g[2]; gemPool[i].ph = i * 1.37; }
    else gemPool[i] = { x: g[0], y: g[1], val: g[2], ph: i * 1.37 };
  }
  gemPool.length = snap.gems.length;
  gems = gemPool;
  pickups = snap.pickups.map(pk => ({ x: pk.x, y: pk.y, kind: 'chest', ph: performance.now() / 300 }));
  if (snap.phase === 'play') {
    if (S.state === 'levelup') { closeLvSession(); $('levelScr').classList.remove('show'); $('lvWait').style.display = 'none'; }
    if (S.state === 'chest') $('chestScr').classList.remove('show');
    if (S.state !== 'over' && S.state !== 'clear') S.state = 'play';
  } else if (snap.phase === 'levelup') S.state = 'levelup';
  else if (snap.phase === 'chest') S.state = 'chest';
  const wkey = JSON.stringify(P2.weapons) + '|' + JSON.stringify(P2.passives);
  if (applySnapshot._wk !== wkey) { applySnapshot._wk = wkey; renderWeaponsBar(); }
  updateHud();
}
function guestFrame(dt){
  const k = Math.min(1, dt * 14);
  for (const p of players) {
    if (p._snapInit) { p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; }
    p.blink -= dt; if (p.blink < -2.5) p.blink = .12;
  }
  for (const e of enemies) { if (e.tx !== undefined) { e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; } }
  /* 第14弾: 弾はデッドレコニング（アンカー＋速度で外挿し、スナップショットで補正）。
     単純な追随補間だと弾が遅れて見えていた */
  const pnow = performance.now();
  for (const pr of projs) {
    if (pr.at !== undefined) {
      const age = Math.min((pnow - pr.at) / 1000, .35);
      const gx = pr.ax + pr.vx * age, gy = pr.ay + pr.vy * age, kk = Math.min(1, dt * 22);
      pr.x += (gx - pr.x) * kk; pr.y += (gy - pr.y) * kk;
    }
  }
  const iv = readLocalInput();
  const now = performance.now();
  const key = iv.x.toFixed(2) + ',' + iv.y.toFixed(2);
  if (NET.conn && NET.conn.open && (key !== NET.lastInputVal || now - NET.lastInputSent > 250)) {
    NET.lastInputVal = key; NET.lastInputSent = now;
    sendNet({ t: 'input', dx: iv.x, dy: iv.y });
  }
  for (const f of fx) f.ttl -= dt;
  fx = fx.filter(f => f.ttl > 0);
  S.shake = Math.max(0, S.shake - dt * 26);
  S.hurtFlash = Math.max(0, S.hurtFlash - dt * 1.6);
}
$('lobbyBackBtn').onclick = () => {
  $('lobbyScr').classList.remove('show');
  if (!NET.inGame) cleanupNet();
  $('roomCodeWrap').style.display = 'none';
  $('coopStartBtn').style.display = 'none';
  setLobbyStatus('対戦・協力はゲーセンで『募集して座る』か、募集中の台に『参加する』で始まります。');
};
ensureDaily();
renderTitleMeta();

/* ── テスト用フック ── */
window.__surv = {
  S, P, P2, players, meta, NET, WEAPONS, PASSIVES, CHARS, UPGRADES, STAGES, STAGE_ORDER,
  get enemies(){ return enemies; }, get gems(){ return gems; }, get projs(){ return projs; }, get eshots(){ return eshots; },
  get pickups(){ return pickups; }, get coopMode(){ return coopMode; },
  start: startGame, hurt: n => damagePlayer(P, n), hurtP2: n => damagePlayer(P2, n),
  gainXp: n => gainXp(n), setTime: s => { S.time = s; },
  spawn: t => spawnEnemy(t), spawnElite: t => spawnEnemy(t, undefined, undefined, 1, true),
  spawnAt: (t, x, y) => spawnEnemy(t, x, y), boss: () => spawnBoss(), miniBoss: () => spawnMiniBoss(),
  pause: pauseGame, resume: resumeGame, pauseFromLevelUp, get lvPaused(){ return lvPaused; },
  xpForLevel, maxHp: () => maxHp(), dmgMul: () => dmgMul(), moveSpeed: () => moveSpeed(), magnetR: () => magnetR(), xpMul: () => xpMul(),
  hpScale, dmgScale, critRate: () => critRate(), critDmgMul: () => critDmgMul(), cdMul: () => cdMul(), gemValMul: () => gemValMul(),
  MAX_WLV, MAX_PASSIVES, lbOf, LB_MAX, GACHA_POOLS, gachaDraw, renderGacha, rollGachaRarity,
  /* お詫び補填（2026-11-20）: 確率UP・詫び石 */
  GACHA_RATES, GACHA_RATES_UP, gachaRatesAt, APOLOGY_END, APOLOGY_ACCOUNT_CUTOFF, APOLOGY_SHARDS,
  APOLOGY_SHARDS_V70, GACHA_PITY_MAX, GACHA_PITY_SSR_UP, GACHA_PITY_UR_UP, gachaPityAt,
  apologyActive, apologyEligible, apologyClaimedAmount, apologyRemaining, claimApologyGift, renderApologyBox,
  /* 第19弾: URガチャ演出 */
  showUrGachaFx, hideUrGachaFx, get urFxActive(){ return urFxActive; }, get urFxCount(){ return urFxCount; },
  /* 第5弾: レアリティ・UR天井・新価格・UR専用武器 */
  charRarity, isURChar, RARITY_COLORS, GACHA_COST1, GACHA_COST10, GACHA_REFUND, GACHA_PITY_UR,
  stageDef, stageUnlocked, stageBestRec,
  setStage: id => { if (STAGES[id]) { meta.stageSel = id; S.stage = id; saveMeta(); renderTitleMeta(); } },
  spawnChest: (x, y) => { pickups.push({ x: x !== undefined ? x : P.x + 1500, y: y !== undefined ? y : P.y, kind: 'chest', ph: 0 }); },
  chestGuides: () => computeChestGuides(),
  setPlayerPos: (x, y) => { P.x = x; P.y = y; },
  givePassive: (id, lv) => { P.passives[id] = lv; },
  giveWeapon: (id, lv) => { const o = P.weapons.find(w => w.id === id); if (o) o.lv = lv || 5; else P.weapons.push({ id, lv: lv || 5 }); renderWeaponsBar(); },
  setShards: n => { meta.shards = n; saveMeta(); renderTitleMeta(); },
  buyUpgrade, renderShop, renderTitleMeta, renderStages,
  selectChar: id => { if (CHARS[id]) { if (!meta.unlocked.includes(id)) meta.unlocked.push(id); meta.char = id; saveMeta(); renderTitleMeta(); } },
  hostCreateRoom, guestJoin, startCoopGame, buildSnapshot, handleNetData, applySnapshot,
  renderWeaponsBar, openPassiveDetail, syncRadius, /* 第14弾 */
  quitToTitle,
  /* バナー表示リセット／中断ランの統計記録／ドロワー連動ポーズ（回帰テスト用） */
  showBanner, hideBanner, recordRunStats, settleAbortedRun,
  isAccountUiOpen, syncDrawerPause, get drawerPaused(){ return drawerPaused; },
  EVOLUTIONS, ACHIEVEMENTS, MISSIONS, TITLES, ENEMY_TYPES, ENEMY_DEX,
  buildPool, rollPicks, applyPick, showPickUI, achDone, claimAch, claimDaily, ensureDaily,
  missionsForDate, dailyKeyStr, achCount, selectTitle, addDailyProg, renderAch, saveMeta,
  /* 第8弾: 報酬再設計・一括受け取り・天井表示・タブUI・キャラ選択刷新 */
  claimAllRewards, claimableRewards, gachaPityLeft, MISSION_TIER_REWARD, MISSION_TIER_NAME,
  showTab, renderHome, renderChars, charAbilityLines, charExclusiveWeapon,
  get curTab(){ return curTab; }, get charView(){ return charView; },
  setCharView: id => { if (CHARS[id]) { charView = id; renderChars(); } },
  setCharFilter: f => { charFilter = f; renderChars(); },
  setCharSort: s => { charSort = s; renderChars(); },
  setCharOwnedOnly: v => { charOwnedOnly = !!v; renderChars(); },
  renderDex, renderStats, fmtDur, dexSee, dexKill, dexWeapon, luckMul, damageEnemy,
  /* 第6弾: 宝箱抑制・武器詳細カード */
  CHEST_FIELD_MAX, ELITE_CHEST_RATE, MINIBOSS_CHEST_RATE, LUCK_CHEST_BONUS, chestCount, dropChest, killEnemy,
  openWeaponDetail, closeWeaponDetail, weaponDetailRows, get wDetailId(){ return wDetailId; },
  dmgMulFor: p => dmgMul(p), gemValMulFor: p => gemValMul(p), maxHpFor: p => maxHp(p),
  /* 第4弾: 難易度・転生・ランダムイベント */
  DIFFS, DIFF_ORDER, diffDef, diffAt, diffUnlocked, diffCleared, curDiff, renderDiff,
  setDifficulty: d => { if (DIFFS[d]) { meta.diff = d; S.difficulty = d; saveMeta(); renderTitleMeta(); } },
  INHERIT_MAX, inheritDmgMul, inheritShardMul, rebirthEligible, canRebirth, doRebirth, renderRebirth,
  EVENT_KINDS, triggerEvent, guestOnEvent, MERCHANT_ITEMS, buyMerchant, openMerchant, closeMerchant, flushPendingLevelUp,
  flushPendingChest, tickMerchant,
  get fountains(){ return S.fountains; }, get merchant(){ return S.merchant; },
  awardShards, saveBest, gameOver,
  /* 第10弾: 覚醒イラスト・ラッキーキャラ・星屑ラッシュ */
  isAwakened, AWAKEN_BONUS, awakenBonusText, luckyCharId, isLuckyChar, drawCharIcon, guestOnEvent,
  get gemRushT(){ return S.gemRushT; }, setGemRushT: s => { S.gemRushT = s; },
  /* 第11弾: 残高集約・フィナーレ（無限強化・星屑の大袋は仕様変更で廃止） */
  updateShardUI, spawnFinaleElites,
  get finaleSpawned(){ return S.finaleSpawned; }, get nextFinaleAt(){ return S.nextFinaleAt; },
  /* 第12弾: 相方マーカー・レーダーミニマップ */
  partnerPlayer, computePartnerGuide, computeRadarDots, radarOn, setRadar: v => setRadarEnabled(v),
  RADAR_RANGE,
  /* 第17弾: アイテム枠8種・再抽選/スキップ・宝箱・制限時間モード・新ショップ・新ステージ/キャラ */
  LV_OP_MAX, lvOpLimit, freshLvOps, get lvOps(){ return lvOps; }, set lvOps(v){ lvOps = v; }, get lvSession(){ return lvSession; }, renderLvOps,
  levelUpSequence, openChest, applyChestChoice,
  TIME_MODES, TIME_MODE_ORDER, timeModeDef, clearTime, renderTimeModes,
  setTimeMode: sec => { if (TIME_MODES[sec]) { meta.timeMode = sec; S.timeMode = sec; saveMeta(); renderTitleMeta(); } },
  get hudCache(){ return hudCache; },
  /* ジェム圧縮（意見対応）: 滞留ジェムの合算。合計経験値不変の機械検証用フック */
  compressGems, GEM_COMPRESS_LIMIT, GEM_COMPRESS_TARGET, GEM_MERGE_RADIUS, GEM_LINGER_SEC, dropGems,
  addGem: (x, y, val, age) => { const g = { x, y, val, vx: 0, vy: 0, ph: 0, age: age || 0 }; gems.push(g); return g; },
  clearGems: () => { gems = []; },
  gemTotal: () => gems.reduce((s, g) => s + g.val, 0)
};


