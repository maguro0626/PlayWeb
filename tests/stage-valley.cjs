// Freeze only the test clock for photo pairs. PW_BENCH=1 releases it for live samples.
const {chromium}=require('playwright'),fs=require('node:fs');
const base=process.env.PW_BASE||'http://127.0.0.1:3040/',dir=process.env.PW_PROOF||'valley-proof';
require('node:assert/strict').match(base,/^http:\/\/(?:localhost|127\.0\.0\.1):[0-9]+\/$/);
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 fs.mkdirSync(dir,{recursive:true});
 try{
 for(const id of ['jump','mofusen'].filter(id=>process.argv.length===2||process.argv.slice(2).includes(id))){
  const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
  p.setDefaultTimeout(135000);
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,1200))}});
  console.log(id,'enter',Date.now());
  await p.addInitScript(()=>{
   let seed=807;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
   // Turn draws off in the setup phase only. Hold the game clock during screenshots.
   const raf=requestAnimationFrame.bind(window);
   let held=true,queue=[],clock=1;
   window.requestAnimationFrame=cb=>held?queue.push(cb):raf(cb);
   window.pwAdvanceFrame=(dt,n=1)=>{
    for(let i=0;i<n;i++){
     clock+=dt;
     const jobs=queue;queue=[];
     for(const cb of jobs)cb(clock);
    }
   };
   window.pwReleaseClock=()=>{held=false;for(const cb of queue)raf(cb);queue=[]};
  });
  await p.goto(base+id+'.html',{waitUntil:'load'});
  await p.waitForFunction(()=>!!window.THREE&&!!window.PWStage,null,{polling:100});
  await p.waitForTimeout(570);
  console.log(id,'ready');
  const events=await p.evaluate(id=>{
   const events=window.events=[];
   window.pwTap=sel=>{
    const el=document.querySelector(sel);if(!el)throw new Error(sel+' not found');
    const r=el.getBoundingClientRect();events.push([sel,Math.round(r.width),Math.round(r.height)]);
    if(sel==='#jump-btn')el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
    else el.click();
   };
   const draw=PWStage.draw;
   window.redraw=()=>{
    window.allow=true;
    pwAdvanceFrame(16);
    window.allow=false;
   };
   PWStage.draw=function(...args){if(window.allow){draw(...args);window.last3d=args}};
   pwAdvanceFrame(16,3);
   if(id==='jump'){
    pwTap('#start-btn');pwAdvanceFrame(33,34);pwTap('#jump-btn');pwAdvanceFrame(16.67,12);
   }else{
    pwTap('#btnStage');pwTap('.stageBtn,.stage-card,.stageCard');pwAdvanceFrame(50,4);pwTap('#ub_mofu');pwAdvanceFrame(50,22);
   }
   return events;
  },id);
  console.log(id,'actions',JSON.stringify(events));
  await p.waitForTimeout(970);
  for(const width of [390,844]){
   if(width===844){await p.setViewportSize({width,height:390});await p.waitForTimeout(600)}
   const data=await p.evaluate(id=>{
    pwAdvanceFrame(8,2);redraw();
    if(!window.last3d)throw Error('No 3D');
    const [T,r,s,c]=last3d;
    let runner=null;
    if(id==='jump'){
      const jump=document.querySelector('#jump-btn').getBoundingClientRect();
      const field=document.querySelector('#game-container').getBoundingClientRect();
      if(document.getElementById('pwHeader').getBoundingClientRect().top!==0)throw Error('Navigation moved');
      if(jump.width<44||jump.height<44||jump.top<field.bottom-1||jump.bottom>innerHeight)
        throw Error('Jump button obstructs course or falls outside viewport');
      // Check the projected character after jumping and again on rotation.
      // The camera formerly aimed beyond the left edge on narrow phones.
      const centre=jp3d.char.g.getWorldPosition(new T.Vector3()).project(c);
      runner={x:(centre.x+1)*.5,y:(1-centre.y)*.5};
      if(!(runner.x>.12&&runner.x<.54&&runner.y>.08&&runner.y<.92))
        throw Error('Runner outside safe frame '+JSON.stringify(runner));
    }
    return {runner,dpr:devicePixelRatio,stats:PWStageStats,model:window.PWStage?.surfaceStats?.(),overflow:document.documentElement.scrollWidth-innerWidth,
     canvas:[r.domElement.offsetWidth,r.domElement.offsetHeight],draws:r.info.render.calls,triangles:r.info.render.triangles,
     buttons:[...document.querySelectorAll('button')].map(el=>[el.id||el.innerText.slice(0,13),el.offsetWidth,el.offsetHeight]).filter(e=>e[1]>0),
     text:document.body.innerText.slice(0,320)};
   },id);
   const file=dir+'/'+id+'-'+width;
   console.log(file,Date.now(),data.draws,data.canvas);
   await p.screenshot({path:file+'.jpg',quality:92,scale:'device'});
   await p.screenshot({path:file+'-css.jpg',quality:92,scale:'css'});
   fs.writeFileSync(file+'.json',JSON.stringify({id,width,events,errors,...data},null,1));
  }
  if (process.env.PW_BENCH || dir==='before') {
    const stats=await p.evaluate(async()=>{
      // Release the actual game loop. These timestamps are real, unlike the photos.
      const r=last3d[1], log=[];
      const draw=PWStage.draw;
      PWStage.draw=function(...args){
        draw(...args);
        if(window.allow){
          const gl=r.getContext();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
          log.push([performance.now(),r.info.render.calls,r.getPixelRatio(),PWStageStats.level]);
          if(log.length>=4)window.allow=false;
        }
      };
      window.allow=true;
      pwReleaseClock();
      const until=performance.now()+35000;while(log.length<4&&performance.now()<until)await new Promise(a=>setTimeout(a,120));
      if(log.length<2)throw Error("Missing live frames");return {log,fps:1000*(log.length-1)/(log.at(-1)[0]-log[0][0])};
    });
    fs.writeFileSync(dir+'/'+id+'-realtime.json',JSON.stringify(stats,null,1));console.log(id,'fps',stats.fps);
  }
  await p.close();
  require('node:assert/strict').deepEqual(errors,[]);
 }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
