// Explicit low-power view. Reuses the physics, camera projection and hit timing.
window.DiveFlat=function(host){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),D=DiveCore;
 const icon=new Image();icon.src='lib/dive.png';
 host.prepend(canvas);
 const stats={frames:0,quality:'2D'};
 function ball(x,y,r,c,line,w=2){
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
  if(c){ctx.fillStyle=c;ctx.fill()}
  if(line){ctx.strokeStyle=line;ctx.lineWidth=w;ctx.stroke()}
 }
 let W,H;
 function render(s,map,time,dt,menu){
  if(W!==host.clientWidth||H!==host.clientHeight){
   W=host.clientWidth;H=host.clientHeight;
   const d=Math.min(2,devicePixelRatio);
   canvas.width=W*d;canvas.height=H*d;ctx.scale(d,d)
  }
  const col=['#1bd5da','#44a1dd','#945fda'][s.zone],k=Math.min(W/390,H/360),wide=W/H>1.21;
  const g=ctx.createRadialGradient(W*.5,-H*.1,1,W*.5,0,H+W*.28);
  g.addColorStop(0,'#deffff');g.addColorStop(.26,col);g.addColorStop(1,'#001d49');
  ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  for(let i=0;i<44;i++)ball((Math.sin(i*414+time*.05)+1)*W*.5,H-((i*93+time*17)%H),k*(2+i%5),null,'#affaff73',1);
  if(menu){
    const x=wide?W*.29:W*.5,y=H*.49,r=Math.min(W*.38,H*.218*(wide?1.63:1));
    ctx.save();ball(x,y,r,'#73ffff','#dfffff',6);ctx.clip();
    if(icon.naturalWidth)ctx.drawImage(icon,x-r,y-r,2*r,2*r);
    ctx.restore();return
  }
  const t=s.phase==='ready'?0:s.time;
  for(let i=map.items.length-1;i>=0;i--){
    const o=map.items[i],dt=o.t-t;if(s.taken[i]||dt<-.35||dt>5.5)continue;
    const [u,v]=D.position(o,t),z=1/(1+.72*dt);
    const x=W*(.5+.3725*u*z),y=H*(.36+(.24-.2415*v)*z),r=k*(.34+z)*Math.min(1,(dt+.35)*5);
    ctx.globalAlpha=Math.min(1,z*2);
    if(o.kind==='ring')ball(x,y,32*r,null,'#ffe340',5*r);
    else if(o.kind==='pearl'||o.kind==='gold'){
      ball(x,y,9*r,o.kind==='gold'?'#ffc224':'#94eeff','#fff',2*r);ball(x-r*3,y-r*3,r*3,'white')
    }else{
      ctx.font=31*r+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(({puff:'🐡',jelly:'🪼',chest:'🎁',ruby:'♦️'})[o.kind],x,y)
    }
  }
  ctx.globalAlpha=s.safe?.58:1;
  const x=W*(.5+s.x*.3725),y=H*(.6-s.y*.2415);
  ctx.save();ctx.translate(x,y);ctx.scale(k,k);ctx.rotate((s.tx-s.x)*.44);
  if(s.dash||s.shield)ball(0,0,38,'#36fff35c','white',3);
  for(const i of [-1,1]){
   ball(i*10,22+i*Math.sin(time*15)*4,8,'#37e0d8');ball(i*20,0,7,'#bb7440');ball(i*15,-21,6,'#bb7440')
  }
  ball(0,5,17,'#8d4725');ball(0,-2,17,['#f43','#8470eb','#ef83c3','#fe3','#6d6'][s.hue]);
  ball(0,-12,18,'#d38d4f');
  ctx.fillStyle='#064b5f';ctx.fillRect(-18,-16,36,6);ctx.fillStyle='#ffe44d';ctx.fillRect(-6,-4,12,20);
  ctx.restore();ctx.globalAlpha=1;stats.frames++
 }
 return {canvas,stats,render,burst(){}}
};
