/* モンスターライズ rpg_view.js — rpg.html から切り出し(push上限対策)。 */
/* ============================================================
   2D/3D切替（pw_view_rpg、初期値'3d'）
   - 2DはCanvas2Dの表示専用層。既存ロジック状態（FLD/BT/G）を読むだけで、
     ルール・セーブ・マルチ・エンカウント・遷移は一切変えない。
     移動入力は既存 fieldMove()/fieldAction() へそのまま渡す。
   - タイトル/マップは既存2D DOM（御三家カード/ノード表示）を流用。
   - 品質技法（コード流用なし・技法のみ）:
     3段階トゥーンランプ＋暖色フレネルリム
       https://www.maya-ndljk.com/blog/threejs-basic-toon-shader
       https://www.daveisbest.org/making-of/papercraft-outlines
     → 2Dモンスター/地形の3段陰影＋暖色リムハイライト、
       3D側はCSSの暖色グラデーション＋ビネットで適用。
   - pixelRatio上限1.75は既存全レンダラーで確認済み（2Dも同上限）。
     シャドウマップは既存が1灯1024で予算化済みのため維持し、
     2D側はブロブ影で接地感を出す（壊さない判断）。
   ============================================================ */
(function(){
'use strict';
const KEY='pw_view_rpg';
let mode='3d';
try{mode=localStorage.getItem(KEY)==='2d'?'2d':'3d'}catch(e){}
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let raf2d=0,lastDetailSp=null,lastEvoTo=null;
let dispX=null,dispY=null,roamCache=null,roamFld=null;
const imgCache={};
function monImg(sp){
  if(imgCache[sp])return imgCache[sp];
  const img=new Image();imgCache[sp]=img;
  try{
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">'+M[sp].draw()+'</svg>';
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  }catch(e){}
  return img;
}
function fitCanvas(cv){
  const r=cv.getBoundingClientRect();if(r.width<10||r.height<10)return null;
  const pr=Math.min(window.devicePixelRatio||1,1.75);
  const w=Math.round(r.width*pr),h=Math.round(r.height*pr);
  if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
  const ctx=cv.getContext('2d');ctx.setTransform(pr,0,0,pr,0,0);
  return{ctx,w:r.width,h:r.height};
}
function blob(ctx,x,y,rx,ry,a){
  ctx.save();ctx.fillStyle='rgba(10,16,8,'+(a==null?.34:a)+')';
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();ctx.restore();
}
/* 3段トゥーン陰影の帯＋暖色フレネル風リム弧 */
function toonBands(ctx,x,y,w,h,cols){
  ctx.fillStyle=cols[0];ctx.fillRect(x,y,w,h*.38);
  ctx.fillStyle=cols[1];ctx.fillRect(x,y+h*.38,w,h*.34);
  ctx.fillStyle=cols[2];ctx.fillRect(x,y+h*.72,w,h*.28);
}
function rimArc(ctx,x,y,r,a){
  ctx.save();
  const g=ctx.createLinearGradient(x-r,y-r,x+r,y+r);
  g.addColorStop(0,'rgba(255,214,140,'+(a==null?.95:a)+')');
  g.addColorStop(.55,'rgba(255,170,80,.35)');
  g.addColorStop(1,'rgba(255,170,80,0)');
  ctx.strokeStyle=g;ctx.lineWidth=Math.max(1.6,r*.045);ctx.lineCap='round';
  ctx.beginPath();ctx.arc(x,y,r,-Math.PI*.95,-Math.PI*.08);ctx.stroke();
  ctx.restore();
}
function drawMon(ctx,sp,cx,cy,size,flip,bob,alpha){
  const img=monImg(sp);
  blob(ctx,cx,cy+size*.44,size*.34,size*.09,.36);
  ctx.save();ctx.globalAlpha=alpha==null?1:alpha;
  ctx.translate(cx,cy+bob);if(flip)ctx.scale(-1,1);
  if(img.complete&&img.naturalWidth)ctx.drawImage(img,-size/2,-size/2,size,size);
  else{ctx.font=size*.6+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('❓',0,0)}
  ctx.restore();
  rimArc(ctx,cx,cy+bob,size*.36,.38);
}
function label(ctx,text,x,y,fs){
  ctx.save();ctx.font='900 '+fs+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  const w=ctx.measureText(text).width+10;
  ctx.fillStyle='rgba(8,16,32,.72)';
  ctx.beginPath();ctx.roundRect(x-w/2,y-fs*.75,w,fs*1.5,fs*.7);ctx.fill();
  ctx.fillStyle='#ffe9a8';ctx.fillText(text,x,y);ctx.restore();
}
function vignette(ctx,w,h){
  const g=ctx.createLinearGradient(0,0,0,h);
  g.addColorStop(0,'rgba(255,190,90,.12)');g.addColorStop(.35,'rgba(255,190,90,0)');
  g.addColorStop(1,'rgba(16,8,36,.16)');
  ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  const v=ctx.createRadialGradient(w/2,h*.42,Math.min(w,h)*.36,w/2,h*.5,Math.max(w,h)*.78);
  v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(8,6,24,.36)');
  ctx.fillStyle=v;ctx.fillRect(0,0,w,h);
}
/* ---------- フィールド2D（FLDを読むだけ） ---------- */
const TILE_COL={
  grass:['#57b85e','#3f9e4d','#2f7f42'],flower:['#5cb868','#46a858','#357f45'],
  path:['#d8bc82','#c9a86a','#a98850'],water:['#3fb2e8','#2a9fd8','#1a7ab8'],
  floor:['#6a6288','#554e72','#403a58'],tree:['#4a9e57','#357f42','#256030'],
  rock:['#8a8f9a','#6e7280','#52565f'],sign:['#8a6a42','#6e5432','#544026'],
  npc:['#57b85e','#3f9e4d','#2f7f42'],bldg:['#d8bc82','#c9a86a','#a98850'],
  exitN:['#4ac8e8','#2aa8d8','#1a80b0'],exitS:['#4ac8e8','#2aa8d8','#1a80b0']
};
function hash2(x,y){let h=(x*374761393+y*668265263)^0x5bf03635;h=(h^(h>>13))*1274126177;return((h^(h>>16))>>>0)/4294967296}
function genRoamers(){
  if(roamFld===FLD&&roamCache)return roamCache;
  roamFld=FLD;roamCache=[];
  if(!FLD)return roamCache;
  const loc=FLD.loc,zones=[];
  if(loc.wild&&loc.wild.length)zones.push({table:loc.wild,tiles:['grass','flower','floor'],count:4});
  if(loc.wildWater&&loc.wildWater.length)zones.push({table:loc.wildWater,tiles:['water'],count:2});
  zones.forEach((zone,zi)=>{
    const spots=[];
    for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++)
      if(zone.tiles.includes(FLD.tiles[y*FIELD_W+x])&&Math.hypot(x-FLD.px,y-FLD.py)>2.5)spots.push([x,y]);
    if(!spots.length)return;
    for(let i=0;i<zone.count;i++){
      const r1=hash2(zi*17+i*31,loc.id.length*7+i);
      const spot=spots[Math.floor(r1*spots.length)%spots.length];
      const total=zone.table.reduce((s,w)=>s+w.r,0);let rr=hash2(i*13+zi,99)*total,pick=zone.table[0];
      for(const w of zone.table){rr-=w.r;if(rr<=0){pick=w;break}}
      roamCache.push({sp:pick.sp,fx:spot[0],fy:spot[1],tx:spot[0],ty:spot[1],
        zoneTiles:zone.tiles,phase:hash2(i,zi)*6.28,wait:hash2(zi,i)*2});
    }
  });
  return roamCache;
}
function fieldWilds(dt){
  const F3=window.__MR3D&&window.__MR3D.field;
  if(F3&&F3.wilds&&F3.wilds.length&&F3.locId===FLD.loc.id)
    return F3.wilds.map(w=>({sp:w.sp,fx:w.fx,fy:w.fy,phase:w.phase||0}));
  const list=genRoamers();
  list.forEach(w=>{
    const dx=w.tx-w.fx,dy=w.ty-w.fy,d=Math.hypot(dx,dy);
    if(d<.08){
      w.wait-=dt;
      if(w.wait<=0){
        const spots=[];
        for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++)
          if(w.zoneTiles.includes(FLD.tiles[y*FIELD_W+x]))spots.push([x,y]);
        if(spots.length){const s=spots[Math.floor(Math.random()*spots.length)];w.tx=s[0];w.ty=s[1]}
        w.wait=1.2+Math.random()*2.4;
      }
    }else{w.fx+=dx/d*Math.min(d,dt*.55);w.fy+=dy/d*Math.min(d,dt*.55)}
  });
  return list;
}
let lastFieldT=0;
function drawField(now){
  const cv=$('pw2d-field');if(!cv||!FLD)return;
  const f=fitCanvas(cv);if(!f)return;
  const{ctx,w,h}=f,t=now/1000;
  const dt=Math.min(.05,lastFieldT?(now-lastFieldT)/1000:.016);lastFieldT=now;
  const tw=w/FIELD_W,th=h/FIELD_H,ts=Math.sqrt(tw*th);
  ctx.fillStyle='#1d3a24';ctx.fillRect(0,0,w,h);
  for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++){
    const tile=FLD.tiles[y*FIELD_W+x],cols=TILE_COL[tile]||TILE_COL.grass;
    const px=x*tw,py=y*th,v=hash2(x,y);
    toonBands(ctx,px,py,tw+1,th+1,v>.5?cols:[cols[1],cols[1],cols[2]]);
    ctx.strokeStyle='rgba(0,0,0,.14)';ctx.lineWidth=1;ctx.strokeRect(px+.5,py+.5,tw-1,th-1);
    ctx.save();ctx.beginPath();ctx.rect(px,py,tw,th);ctx.clip();
    if(tile==='grass'||tile==='flower'){
      ctx.strokeStyle='rgba(20,70,26,.55)';ctx.lineWidth=Math.max(1.4,ts*.035);ctx.lineCap='round';
      for(let i=0;i<5;i++){
        const gx=px+tw*(.14+.72*hash2(x*5+i,y*3)),gy=py+th*(.55+.35*hash2(x,y*5+i));
        const sway=Math.sin(t*2.2+x+i)*ts*.03;
        ctx.beginPath();ctx.moveTo(gx,gy);ctx.lineTo(gx+sway,gy-ts*.2);ctx.stroke();
      }
      if(tile==='flower'){ctx.font=ts*.42+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(['🌸','🌼','🌷'][(x+y)%3],px+tw/2,py+th/2)}
    }else if(tile==='water'){
      ctx.strokeStyle='rgba(220,245,255,.65)';ctx.lineWidth=Math.max(1.4,ts*.04);ctx.lineCap='round';
      for(let i=0;i<2;i++){
        const wy=py+th*(.32+i*.36)+Math.sin(t*2.4+x*1.3+i)*2;
        ctx.beginPath();ctx.moveTo(px+tw*.16,wy);
        ctx.quadraticCurveTo(px+tw*.5,wy-ts*.1,px+tw*.84,wy);ctx.stroke();
      }
    }else if(tile==='path'||tile==='floor'){
      ctx.fillStyle='rgba(0,0,0,.16)';
      for(let i=0;i<3;i++){ctx.beginPath();
        ctx.ellipse(px+tw*(.2+.6*hash2(x+i,y)),py+th*(.25+.5*hash2(x,y+i)),ts*.06,ts*.035,0,0,Math.PI*2);ctx.fill()}
    }
    ctx.restore();
    if(tile==='tree'){
      const cx=px+tw/2,cy=py+th/2;
      blob(ctx,cx,cy+th*.36,tw*.3,th*.1,.3);
      ctx.fillStyle='#6e4a2e';ctx.fillRect(cx-ts*.06,cy+ts*.08,ts*.12,ts*.3);
      [['#256030',0,ts*.1,.36],['#357f42',0,-ts*.04,.32],['#57b85e',-ts*.08,-ts*.18,.24]].forEach(c=>{
        ctx.fillStyle=c[0];ctx.beginPath();ctx.arc(cx+c[1],cy+c[2],ts*c[3],0,Math.PI*2);ctx.fill()});
      rimArc(ctx,cx,cy-ts*.05,ts*.34,.75);
    }else if(tile==='rock'){
      const cx=px+tw/2,cy=py+th/2;
      blob(ctx,cx,cy+th*.32,tw*.32,th*.1,.32);
      ctx.fillStyle='#6e7280';ctx.beginPath();
      ctx.moveTo(cx-ts*.34,cy+ts*.3);ctx.lineTo(cx-ts*.2,cy-ts*.18);ctx.lineTo(cx+ts*.05,cy-ts*.36);
      ctx.lineTo(cx+ts*.34,cy-ts*.05);ctx.lineTo(cx+ts*.3,cy+ts*.3);ctx.closePath();ctx.fill();
      ctx.fillStyle='#8a8f9a';ctx.beginPath();
      ctx.moveTo(cx-ts*.2,cy-ts*.18);ctx.lineTo(cx+ts*.05,cy-ts*.36);ctx.lineTo(cx+ts*.12,cy-ts*.02);
      ctx.lineTo(cx-ts*.08,cy+ts*.08);ctx.closePath();ctx.fill();
      rimArc(ctx,cx,cy,ts*.36,.6);
    }else if(tile==='sign'){
      ctx.font=ts*.62+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText('🪧',px+tw/2,py+th/2);
    }else if(tile==='exitN'||tile==='exitS'){
      const cx=px+tw/2,cy=py+th/2,pulse=.75+Math.sin(t*3.4)*.25;
      ctx.save();ctx.globalAlpha=pulse;
      ctx.fillStyle='#fff3c4';ctx.font='900 '+ts*.52+'px sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(tile==='exitN'?'⬆':'⬇',cx,cy);ctx.restore();
    }
  }
  /* 出口の行き先名（2タイル分に1回） */
  (FLD.exits||[]).forEach(ex=>{
    const dest=LOCS.find(l=>l.id===ex.to);if(!dest)return;
    const tx=ex.tiles.reduce((s,p)=>s+p[0],0)/ex.tiles.length;
    const ty=ex.tiles[0][1];
    label(ctx,(ex.dir==='north'?'⬆ ':'⬇ ')+dest.name,(tx+.5)*tw,(ty+.5)*th,Math.max(10,ts*.3));
  });
  /* 建物 */
  (FLD.bldgs||[]).forEach(b=>{
    const px=b.x*tw,py=b.y*th,cx=px+tw/2;
    blob(ctx,cx,py+th*.88,tw*.44,th*.1,.34);
    ctx.fillStyle='#f3e2bc';ctx.fillRect(px+tw*.08,py+th*.34,tw*.84,th*.56);
    ctx.fillStyle='#e8d3a8';ctx.fillRect(px+tw*.08,py+th*.66,tw*.84,th*.24);
    ctx.fillStyle='#b8503a';ctx.beginPath();
    ctx.moveTo(px+tw*.02,py+th*.38);ctx.lineTo(cx,py+th*.04);ctx.lineTo(px+tw*.98,py+th*.38);
    ctx.closePath();ctx.fill();
    ctx.fillStyle='#d86a4a';ctx.beginPath();
    ctx.moveTo(px+tw*.02,py+th*.38);ctx.lineTo(cx,py+th*.04);ctx.lineTo(cx,py+th*.38);ctx.closePath();ctx.fill();
    rimArc(ctx,cx,py+th*.42,ts*.5,.55);
    ctx.font=ts*.5+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(b.emoji,cx,py+th*.58);
    label(ctx,b.label,cx,py+th*.96,Math.max(9,ts*.26));
  });
  /* 野生モンスター（表示のみ。エンカウントは既存の草むら抽選のまま） */
  fieldWilds(dt).forEach(wd=>{
    const cx=(wd.fx+.5)*tw,cy=(wd.fy+.5)*th;
    const bob=-Math.abs(Math.sin(t*4.4+wd.phase))*ts*.09;
    drawMon(ctx,wd.sp,cx,cy,ts*1.02,false,bob,1);
    if(M[wd.sp])label(ctx,M[wd.sp].name,cx,cy+ts*.56,Math.max(9,ts*.24));
  });
  /* NPC */
  (FLD.npcs||[]).forEach(n=>{
    const cx=(n.x+.5)*tw,cy=(n.y+.5)*th;
    blob(ctx,cx,cy+th*.36,tw*.26,th*.09,.34);
    ctx.font=ts*.72+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(n.emoji||'👤',cx,cy+Math.sin(t*2.6+n.x)*1.5);
    rimArc(ctx,cx,cy,ts*.4,.7);
    if(n.name)label(ctx,n.name,cx,cy+th*.52,Math.max(9,ts*.24));
  });
  /* プレイヤー（表示位置だけ滑らかに追従、論理位置はFLD.px/py） */
  if(dispX===null||Math.hypot(dispX-FLD.px,dispY-FLD.py)>2.5){dispX=FLD.px;dispY=FLD.py}
  const k=1-Math.pow(.0001,dt);
  dispX+=(FLD.px-dispX)*k;dispY+=(FLD.py-dispY)*k;
  const pcx=(dispX+.5)*tw,pcy=(dispY+.5)*th;
  const moving=Math.hypot(FLD.px-dispX,FLD.py-dispY)>.04;
  const bobY=moving?-Math.abs(Math.sin(t*11))*ts*.07:Math.sin(t*2.4)*ts*.02;
  blob(ctx,pcx,pcy+th*.38,tw*.28,th*.1,.38);
  ctx.save();ctx.translate(pcx,pcy+bobY);
  ctx.fillStyle='#2a5aa8';ctx.beginPath();ctx.roundRect(-ts*.2,ts*.02,ts*.4,ts*.36,ts*.12);ctx.fill();
  ctx.fillStyle='#3a74c8';ctx.beginPath();ctx.roundRect(-ts*.2,ts*.02,ts*.4,ts*.16,ts*.12);ctx.fill();
  ctx.fillStyle='#ffd9b0';ctx.beginPath();ctx.arc(0,-ts*.16,ts*.24,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#e84a3a';ctx.beginPath();ctx.arc(0,-ts*.22,ts*.25,Math.PI,Math.PI*2);ctx.fill();
  ctx.fillRect(-ts*.25,-ts*.24,ts*.5,ts*.07);
  const dir=FLD.dir||[0,1],ex=dir[0]*ts*.07,ey=dir[1]*ts*.04;
  ctx.fillStyle='#26221e';
  ctx.beginPath();ctx.arc(-ts*.09+ex,-ts*.14+ey,ts*.032,0,Math.PI*2);ctx.fill();
  ctx.beginPath();ctx.arc(ts*.09+ex,-ts*.14+ey,ts*.032,0,Math.PI*2);ctx.fill();
  ctx.restore();
  rimArc(ctx,pcx,pcy+bobY-ts*.05,ts*.42,.9);
  vignette(ctx,w,h);
}
/* ---------- バトル2D（BTを読むだけ。HP/技選択は既存DOM） ---------- */
function drawBattle(now){
  const cv=$('pw2d-battle');if(!cv)return;
  const f=fitCanvas(cv);if(!f)return;
  const{ctx,w,h}=f,t=now/1000;
  const sky=ctx.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#0a1e42');sky.addColorStop(.52,'#17406e');sky.addColorStop(1,'#1d4a2a');
  ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
  ctx.fillStyle='rgba(255,242,200,.85)';
  for(let i=0;i<42;i++){
    const sx=hash2(i,7)*w,sy=hash2(3,i)*h*.5;
    ctx.globalAlpha=.35+.55*Math.abs(Math.sin(t*1.6+i));
    ctx.beginPath();ctx.arc(sx,sy,1.3,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;
  /* 遠景の丘（3段トゥーン） */
  [['#1d4a3a',.58],['#265c40',.68],['#2f7048',.8]].forEach((hill,hi)=>{
    ctx.fillStyle=hill[0];ctx.beginPath();ctx.moveTo(0,h);
    for(let x=0;x<=w;x+=w/12)
      ctx.lineTo(x,h*hill[1]-Math.sin(x/w*5.2+hi*1.7)*h*.045);
    ctx.lineTo(w,h);ctx.closePath();ctx.fill();
  });
  /* 金縁アリーナ（3段陰影＋暖色リム） */
  const ax=w/2,ay=h*.76,arx=w*.46,ary=h*.2;
  [['#2f7f42',1],['#3f9e4d',.86],['#57b85e',.7]].forEach(band=>{
    ctx.fillStyle=band[0];ctx.beginPath();
    ctx.ellipse(ax,ay,arx*band[1],ary*band[1],0,0,Math.PI*2);ctx.fill();
  });
  ctx.strokeStyle='rgba(232,185,60,.9)';ctx.lineWidth=3;
  ctx.beginPath();ctx.ellipse(ax,ay,arx,ary,0,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle='rgba(255,214,140,.55)';ctx.lineWidth=2;
  ctx.beginPath();ctx.ellipse(ax,ay,arx*.7,ary*.7,0,Math.PI*1.05,Math.PI*1.95);ctx.stroke();
  if(typeof BT!=='undefined'&&BT){
    /* 名前/Lv/HPは既存HUD（DOM）が表示する。Canvasはモンスターと場のみ */
    const size=clamp(Math.min(w*.36,h*.55),80,170);
    const e=BT.enemy,p=BT.player;
    if(e){
      const cx=w*.25,cy=h*.4,bob=-Math.abs(Math.sin(t*3.6))*7;
      drawMon(ctx,e.sp,cx,cy,size,false,e.hp>0?bob:size*.16,e.hp>0?1:.45);
      if(e.status){ctx.font='16px sans-serif';ctx.textAlign='center';
        ctx.fillText({sleep:'💤',burn:'🔥',paralysis:'⚡',poison:'☠️'}[e.status]||'',cx+size*.42,cy-size*.42)}
    }
    if(p){
      const cx=w*.75,cy=h*.62,bob=-Math.abs(Math.sin(t*3.6+1.4))*7;
      drawMon(ctx,p.sp,cx,cy,size*.94,true,p.hp>0?bob:size*.16,p.hp>0?1:.45);
      if(p.status){ctx.font='16px sans-serif';ctx.textAlign='center';
        ctx.fillText({sleep:'💤',burn:'🔥',paralysis:'⚡',poison:'☠️'}[p.status]||'',cx-size*.42,cy-size*.42)}
    }
  }
  vignette(ctx,w,h);
}
/* ---------- 切替制御 ---------- */
function stop3DLoops(){
  const M3=window.__MR3D;if(!M3)return;
  try{
    if(M3.state&&M3.state.raf){cancelAnimationFrame(M3.state.raf);M3.state.raf=0}
    if(M3.field){
      if(M3.field.raf){cancelAnimationFrame(M3.field.raf);M3.field.raf=0}
      M3.field.stick.id=null;M3.field.stick.dx=0;M3.field.stick.dy=0;
    }
    if(M3.showcase){
      if(M3.showcase.raf){cancelAnimationFrame(M3.showcase.raf);M3.showcase.raf=0}
      M3.showcase.mode='';
    }
    if(M3.state&&M3.state.evo&&M3.stopEvolution)M3.stopEvolution();
  }catch(e){}
  ['sc-title','sc-map'].forEach(id=>{const n=$(id);if(n)n.classList.remove('mr3d-on')});
  const tw=$('mr3d-title-wrap');if(tw)tw.classList.remove('on');
  const mw=$('mr3d-map-wrap');if(mw)mw.classList.remove('on');
}
function loop2d(now){
  if(mode!=='2d'){raf2d=0;return}
  raf2d=requestAnimationFrame(loop2d);
  stop3DLoops(); /* 非同期に起動した3D（タイトル/フィールド構築等）も止め続ける */
  if(curScreen==='sc-field')drawField(now);
  else if(curScreen==='sc-battle')drawBattle(now);
}
function start2d(){if(!raf2d)raf2d=requestAnimationFrame(loop2d)}
function applyMode(restart3d){
  document.body.classList.toggle('pw-view-2d',mode==='2d');
  const btn=$('pw-view-btn');
  if(btn){
    btn.textContent=mode==='3d'?'3D ▸ 2D':'2D ▸ 3D';
    btn.setAttribute('aria-pressed',mode==='2d'?'true':'false');
    btn.title=mode==='3d'?'いま3D表示。押すと2D表示':'いま2D表示。押すと3D表示';
  }
  if(mode==='2d'){
    stop3DLoops();start2d();
    if(curScreen==='sc-map'){
      const nodes=$('map-nodes');
      if(nodes&&!nodes.children.length&&typeof renderWorldMap==='function')renderWorldMap();
    }
  }else{
    if(raf2d){cancelAnimationFrame(raf2d);raf2d=0}
    if(restart3d){
      const detail=$('ov-detail'),evo=$('ov-evo');
      if(detail&&!detail.classList.contains('hidden')&&lastDetailSp&&window.__MR3D)
        window.__MR3D.viewEnter(lastDetailSp);
      else if(evo&&!evo.classList.contains('hidden')&&lastEvoTo&&window.__MR3D)
        window.__MR3D.startEvolution(lastEvoTo);
      else if(typeof showScreen==='function')showScreen(curScreen);
    }
  }
}
const viewBtn=$('pw-view-btn');
if(viewBtn)viewBtn.addEventListener('click',()=>{
  mode=mode==='3d'?'2d':'3d';
  try{localStorage.setItem(KEY,mode)}catch(e){}
  applyMode(true);
  if(typeof sfx==='function')sfx('select');
});
/* 画面遷移: 既存（3Dフック込み）の後に2D側を整える。状態は触らない */
if(typeof showScreen==='function'){
  const origShowScreen=showScreen;
  showScreen=function(id){
    const r=origShowScreen.apply(this,arguments);
    if(mode==='2d'){
      stop3DLoops();start2d();
      if(id==='sc-map'){
        const nodes=$('map-nodes');
        if(nodes&&!nodes.children.length&&typeof renderWorldMap==='function')renderWorldMap();
      }
      if(id==='sc-field'){dispX=null;dispY=null}
    }
    return r;
  };
}
/* キー移動: 2Dでは3D連続移動扱いにせず既存1マス移動へ落とす */
if(window.__MR3D&&window.__MR3D.fieldActive){
  const origFieldActive=window.__MR3D.fieldActive;
  window.__MR3D.fieldActive=()=>mode!=='2d'&&origFieldActive();
  window.__MR3D.viewMode=()=>mode;
}
/* 詳細ビューア: 2D用SVGを常に仕込み、表示はCSSで切替 */
if(typeof showDetailFull==='function'){
  const origShowDetailFull=showDetailFull;
  showDetailFull=function(m,idx,src){
    const r=origShowDetailFull.apply(this,arguments);
    if(m&&m.sp){
      lastDetailSp=m.sp;
      const wrap=$('mr3d-view-wrap');
      if(wrap&&M[m.sp]){
        wrap.style.background=M[m.sp].bg;
        let d=wrap.querySelector('.pw2d-detail-mon');
        if(!d){d=document.createElement('div');d.className='pw2d-detail-mon';wrap.appendChild(d)}
        d.innerHTML='<svg width="190" height="190" viewBox="0 0 200 200">'+M[m.sp].draw()+'</svg>';
      }
      if(mode==='2d')stop3DLoops();
    }
    return r;
  };
}
if(typeof showEvo==='function'){
  const origShowEvo=showEvo;
  showEvo=function(m,from,to){
    lastEvoTo=to;
    const r=origShowEvo.apply(this,arguments);
    if(mode==='2d')stop3DLoops();
    return r;
  };
}
/* フィールド2D入力: ドラッグ方向へ既存 fieldMove を繰り返す（タップは調べる対象方向） */
(function bindField2d(){
  const cv=$('pw2d-field');if(!cv)return;
  let pid=null,ox=0,oy=0,dx=0,dy=0,timer=0,moved=false;
  const step=()=>{
    if(mode!=='2d'||curScreen!=='sc-field')return;
    if(typeof dlgOpen==='function'&&dlgOpen())return;
    if(dx||dy){fieldMove(dx,dy);moved=true}
  };
  const start=(x,y,id)=>{
    if(mode!=='2d'||pid!==null)return;
    pid=id;ox=x;oy=y;dx=0;dy=0;moved=false;
    clearInterval(timer);timer=setInterval(step,190);
  };
  const move=(x,y,id)=>{
    if(pid!==id)return;
    const vx=x-ox,vy=y-oy;
    if(Math.hypot(vx,vy)<18){dx=0;dy=0;return}
    if(Math.abs(vx)>Math.abs(vy)){dx=Math.sign(vx);dy=0}else{dx=0;dy=Math.sign(vy)}
    if(!moved)step();
  };
  const end=(x,y,id)=>{
    if(pid!==id)return;
    const wasMoved=moved;
    pid=null;dx=0;dy=0;clearInterval(timer);timer=0;
    if(!wasMoved&&mode==='2d'&&curScreen==='sc-field'){
      /* 短いタップ: タップしたタイルが隣接ならそちらを向いて調べる */
      const r=cv.getBoundingClientRect();
      const tx=Math.floor((x-r.left)/r.width*FIELD_W);
      const ty=Math.floor((y-r.top)/r.height*FIELD_H);
      if(FLD&&Math.abs(tx-FLD.px)+Math.abs(ty-FLD.py)===1){
        FLD.dir=[tx-FLD.px,ty-FLD.py];fieldAction();
      }
    }
  };
  cv.addEventListener('pointerdown',e=>{
    start(e.clientX,e.clientY,e.pointerId);
    try{cv.setPointerCapture(e.pointerId)}catch(_){}
    e.preventDefault();
  });
  cv.addEventListener('pointermove',e=>{move(e.clientX,e.clientY,e.pointerId);e.preventDefault()});
  cv.addEventListener('pointerup',e=>end(e.clientX,e.clientY,e.pointerId));
  cv.addEventListener('pointercancel',e=>end(e.clientX,e.clientY,e.pointerId));
  /* pointermove が来ない環境（タッチのみ）向けフォールバック */
  cv.addEventListener('touchstart',e=>{
    const t=e.changedTouches[0];
    if(t){
      if(pid===null)start(t.clientX,t.clientY,'t'+t.identifier);
      else pid='t'+t.identifier; /* pointerdown先行時はタッチ側へ引き継ぐ */
    }
    e.preventDefault();
  },{passive:false});
  cv.addEventListener('touchmove',e=>{
    const t=e.changedTouches[0];
    if(t&&pid!==null){pid='t'+t.identifier;move(t.clientX,t.clientY,pid)}
    e.preventDefault();
  },{passive:false});
  const touchEnd=e=>{
    const t=e.changedTouches[0];if(t)end(t.clientX,t.clientY,'t'+t.identifier);
  };
  cv.addEventListener('touchend',touchEnd);
  cv.addEventListener('touchcancel',touchEnd);
  cv.addEventListener('contextmenu',e=>e.preventDefault());
})();
applyMode(false);
})();
