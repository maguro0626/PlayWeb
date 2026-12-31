// Isolated local guests. PW_BASE=http://127.0.0.1:3040/ PW_PROOF=... node tests/stage-action.cjs [game ...]
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const base=process.env.PW_BASE||'http://127.0.0.1:3040/',dir=process.env.PW_PROOF||'action-proof';
assert.match(base,/^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/$/);
const launch={
 taiko:'#startBtn',starrhythm:'#startBtn',bandstudio:'[data-go=play]',caring:'.action-btn.light',
 asmr:'#startBtn',knockback:'#ladderBtn',snake:'#soloBtn',blockzushi:'#startBtn',
 slot:'',majosaba_slot:''
};
const targets=process.argv.length>2?process.argv.slice(2):Object.keys(launch);
const qs={slot:'?arcade=1&unit=slot1&no=1&setting=5',majosaba_slot:'?arcade=1&unit=majo1&no=1&setting=5'};
// Measure the first uninterrupted span through each projected control centre.
// Ray priority, enlarged hit proxies and viewport clipping all affect the result.
function cabinetTargets(){
 const api=window.__SLOT3D||window.__MAJO_UI;
 const centers=api.centers?.()||api.layout().centers;
 const targets={};
 for(const [act,{x,y}]of Object.entries(centers)){
   function scan(dx,dy){
     let d=0;
     while(++d<140){
       const a=x+d*dx,b=y+d*dy;
       if(a<0||a>=innerWidth||b<0||b>=innerHeight||api.pickAt(a,b)!==act)break;
     }
     return d-1;
   }
   targets[act]={w:scan(-1,0)+scan(1,0)+1,h:scan(0,-1)+scan(0,1)+1,hit:api.pickAt(x,y)===act};
 }
 return targets;
}
function instrument(config){
 if(config.slot)localStorage.setItem('pw_slot_medals_v1',JSON.stringify({medals:40}));
 let seed=59569987;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 const hook=WebGL2RenderingContext.prototype,canvases=new Set(),log=[];
 let draw=0;
 for(const key of ['drawElementsInstanced','drawElements','drawArraysInstanced','drawArrays']){
  const orig=hook[key];hook[key]=function(...args){canvases.add(this.canvas);draw++;return orig.apply(this,args)};
 }
 // Taiko keeps a single WebGL stage on slow GPUs. Measure the actual
 // moving note layer separately instead of counting idle browser frames.
 const overlay=[];
 if(config.taiko){
  // This suite profiles WebGL explicitly. The default is now the illustrated festival.
  localStorage.setItem('pw_view_taiko','3d');
  const context=CanvasRenderingContext2D.prototype,clear=context.clearRect;
  context.clearRect=function(...args){
   if(this.canvas.id==='cv'){overlay.push(performance.now());if(overlay.length>360)overlay.shift()}
   return clear.apply(this,args)
  };
 }
 const next=()=>{
  if(draw){log.push([performance.now(),draw]);if(log.length>360)log.shift();draw=0}
  requestAnimationFrame(next)
 };
 requestAnimationFrame(next);
 window.glSample=()=>({log,overlay,canvases:[...canvases].map(c=>[c.id||c.className,c.offsetWidth,c.offsetHeight])});
}
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 fs.mkdirSync(dir,{recursive:true});
 let failed=0;
 try{
 for(const id of targets){
  assert(Object.hasOwn(launch,id));
  const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
  const events=[],errors=[];
  p.on('pageerror',e=>errors.push((e.stack||e.message).slice(0,420)));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,740))});
  p.setDefaultTimeout(60000);
  const tap=async(sel,opt=false)=>{
   // Animated menu buttons may never stop moving. Use the DOM click handler
   // for navigation and real touchscreen input on pointer-driven controls.
   const pointer=['#cv','#btnAtk','#boostBtn','.action-btn.light'].includes(sel);
   const r=await p.evaluate(({sel,pointer})=>{
    const el=document.querySelector(sel);
    if(!el||!el.offsetWidth||!el.offsetHeight)return null;
    el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    const {x,y,width,height}=el.getBoundingClientRect();
    if(!pointer)el.click();
    return {x,y,width,height};
   },{sel,pointer});
   if(!r&&opt)return false;
   if(!r)throw Error('Hidden: '+sel);
   if(pointer)await p.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
   events.push([sel,Math.round(r.width),Math.round(r.height)]);
   return true
  };
  const key=async k=>{await p.keyboard.press(k);events.push([k])};
  try{
   await p.addInitScript(instrument,{slot:!!qs[id],taiko:id==='taiko'});
   await p.goto(base+id+'.html'+(qs[id]||''),{waitUntil:'domcontentloaded',timeout:90000});
   await p.waitForTimeout(560);
   if(id==='taiko'||id==='starrhythm'){await tap('#dlCancelBtn',true);await p.waitForTimeout(680)}
   if(launch[id])await tap(launch[id]);
   if(id==='taiko')await p.waitForFunction(()=>window.__taiko?.state().playing &&
     glSample().canvases.some(([name,w,h])=>name==='cv3d'&&w>0&&h>0));
   if(id==='bandstudio'){
    await tap('#tutSkip',true);
    await tap('.song-card');await tap('#startPlayBtn');await tap('#guideStart');
   }
   if(id==='caring')await tap('.action-btn.light');
   if(id==='knockback'){await tap('.ladBtn.cur');await tap('#fightBtn')}
   if(qs[id]){
    await p.waitForTimeout(800);
    await key('m');
    // The cabinet inserts three medals one by one and ignores a premature lever.
    if(id==='slot')await p.evaluate(async()=>{
     for(let i=0;i<4;i++)await new Promise(resolve=>setTimeout(resolve,100));
    });
    await key('Space');
   }
   if(id==='blockzushi')await key('Space');
   // PW_DRUM_LAYOUT=1 adds compact phone and tablet cases to the two standard views.
   const widths=id==='taiko'&&process.env.PW_DRUM_LAYOUT?[390,844,700,1024,568]:[390,844];
   for(const width of widths){
    if(width!==390)await p.setViewportSize({width,height:({844:390,700:330,1024:640,568:320})[width]});
    await p.waitForTimeout(520);
    if(id==='taiko')await key('f');
    if(id==='starrhythm')await key('d');
    if(id==='knockback')await tap('#btnAtk',true);
    if(id==='snake')await tap('#boostBtn',true);
    if(id==='asmr')await tap('#cv');
    if(id==='bandstudio')await key('ArrowDown');
    if(width===844&&qs[id])for(const k of id==='slot'?'123':'zxc')await key(k);
    const data=await p.evaluate(async id=>{
     const start=performance.now();
     const next=()=>new Promise(r=>requestAnimationFrame(r));
     do{
      await next();
      const {log,overlay}=glSample();
      if((log.filter(e=>e[0]>start).length>=5||overlay.filter(t=>t>start).length>=5)&&performance.now()-start>1150)break
     }while(performance.now()-start<5500);
     const {log,overlay,canvases}=glSample(),timing=log.filter(e=>e[0]>start);
     const ticks=overlay.filter(t=>t>start);
     const notesFps=ticks.length>=2?1000*(ticks.length-1)/(ticks.at(-1)-ticks[0]):null;
     const calls=timing.map(row=>row[1]).sort((a,b)=>a-b);
     const times=timing.map(row=>row[0]);
     const fps=times.length>1?1000*(times.length-1)/(times.at(-1)-times[0]):null;
     const buttons=[];
     for(const el of document.querySelectorAll('button,[role=button]')){
      const r=el.getBoundingClientRect();
      if(!r.width||!r.height||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))continue;
      buttons.push([el.id||el.innerText.trim().slice(0,15),Math.round(r.width),Math.round(r.height)])
     }
     const progress={};
     if(id==='asmr')progress.points=Number(document.getElementById('kpVal').textContent);
     if(id==='caring')progress.light=document.getElementById('light-icon').textContent;
     if(id==='slot')progress.games=JSON.parse(localStorage.getItem('pw_slot_sessions_v1')||'{}').slot1?.sinceBonusGames;
     if(id==='majosaba_slot'){
      const ui=window.__MAJO_UI?.ui();
      if(ui)Object.assign(progress,{games:ui.games,spinning:ui.spinning});
     }
     return {progress,dpr:devicePixelRatio,notesFps,noteFrames:ticks.length,model:window.PWStageStats?.profile||window.PWRenderStats?.revision,grade:window.PWStage?.surfaceStats?.(),canvases,fps,
      draws:calls[Math.floor(calls.length/2)]??log.at(-1)?.[1],timing,buttons,overflow:document.documentElement.scrollWidth-innerWidth,
      text:document.body.innerText.slice(0,220)};
    },id);
    if(id==='taiko'&&width>=540){
     const hud=data.hud=await p.evaluate(()=>{
      const ids=['hudLeft','hudSongWrap','hudSong','soulCircle','ctrlRow','stageWrap'];
      return Object.fromEntries(ids.map(k=>{
       const r=document.getElementById(k).getBoundingClientRect();
       return [k,[r.left,r.top,r.right,r.bottom].map(Math.round)];
      }));
     });
     assert(hud.hudSongWrap[2]<=hud.soulCircle[0]&&hud.soulCircle[2]<hud.ctrlRow[0],'song, gauge or controls overlap');
     assert(hud.ctrlRow[3]<=hud.stageWrap[1]&&hud.hudLeft[2]<=hud.hudSongWrap[0]&&hud.hudSong[2]>hud.hudSong[0],'HUD clips the stage');
    }
    if(qs[id]){
     data.controls=await p.evaluate(cabinetTargets);
     for(const name of ['maxbet','bet1','lever','stop0','stop1','stop2','lend']){
      const target=data.controls[name];
      assert(target?.hit&&target.w>=44&&target.h>=44,id+' '+name+' '+JSON.stringify(target));
     }
    }
    const filename=dir+'/'+id+'-'+width;
    await p.screenshot({path:filename+'.jpg',quality:92,scale:'device'});
    fs.writeFileSync(filename+'.json',JSON.stringify({id,width,events,errors,...data},null,1));
    const visible=data.canvases.some(c=>c[1]>0&&c[2]>0);
    console.log(id,width,data.fps?.toFixed(2)||'-',data.draws,data.timing.length,JSON.stringify(data.canvases),visible?'':'hidden',JSON.stringify(data.grade||{}),errors[0]||'');
    if(!visible||errors.length)failed++
   }
  }catch(e){failed++;console.log('FAILED',id,e.message.slice(0,240),events,errors);await p.screenshot({path:dir+'/'+id+'-failed.jpg',scale:'css'}).catch(()=>{})}
  finally{await p.close()}
 }
 }finally{await b.close()}
 if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
