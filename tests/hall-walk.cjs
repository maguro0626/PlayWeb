// Start a local server, then run PW_BASE=http://127.0.0.1:3037/ PW_PROOF=... node tests/hall-walk.cjs
// Uses real elapsed time and actual hall renders. No screenshots during the timing windows.
'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const base=new URL(process.env.PW_BASE||'http://127.0.0.1:3037/');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname),'Use a local copy only');
const out=process.env.PW_PROOF;
if(out)fs.mkdirSync(out,{recursive:true});
const report=[],issues=[];
const save=()=>{if(out)fs.writeFileSync(path.join(out,'hall-walk.json'),JSON.stringify(report,null,2))};
async function check(browser,width,height){
 const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
 const row={width,height,errors:[],controls:{},screens:[],performance:{}};
 report.push(row);
 try{
  p.setDefaultTimeout(45000);
  p.on('pageerror',e=>row.errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error'||/Avatar preview|Floor error/.test(m.text()))row.errors.push(m.text().slice(0,225))});
  const snap=async name=>{
    if(!out)return;
    const file=width+'-'+name+'.jpg';
    await p.screenshot({path:path.join(out,file),quality:94,scale:'device'});
    row.screens.push(file);
  };
  const controls=async(name,selectors)=>{
   const data=await p.evaluate(selectors=>{
    const list=[];
    const dims=e=>{const r=e.getBoundingClientRect(),cx=r.x+r.width/2,cy=r.y+r.height/2;
      if(!r.width||!r.height||!e.checkVisibility({checkVisibilityCSS:true,checkOpacity:true}))return;
      const id=e.id||e.getAttribute('aria-label')||e.innerText.slice(0,14)||e.parentElement.id;
      const hit=e.contains(document.elementFromPoint(cx,cy));
      list.push({id,w:r.width,h:r.height,hit,x:r.x,y:r.y})
    };
    document.querySelectorAll(selectors).forEach(dims);
    const overflow=Math.max(0,document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('#topbar,#dressItems,#dressPop,.gateCard,.mapHead,#panel')].filter(e=>e.offsetWidth).map(e=>e.scrollWidth-e.clientWidth));
    return {list,overflow};
   },selectors);
   row.controls[name]=data;
   assert.ok(data.list.length>0,name+' missing interaction targets');
   if(data.overflow>1)issues.push(width+' '+name+' overflow '+data.overflow);
   for(const [i,{id,w,h,x,y,hit}] of data.list.entries()){
    if(w<44||h<44||!hit)issues.push(width+' '+name+' '+id+' '+w+'x'+h+(!hit?' obstructed':''))
    if(x<-.5||y<-.5||x+w>width+.5||y+h>height+.5)issues.push(width+' '+name+' '+id+' outside viewport');
    for(const other of data.list.slice(i+1)){
     if(x<other.x+other.w&&x+w>other.x&&y<other.y+other.h&&y+h>other.y)
      issues.push(width+' '+name+' '+id+' overlaps '+other.id)
    }
   }
  };
  const tap=q=>p.tap(q);
  await p.goto(new URL('arcade.html',base).href,{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#gateOffline');
  await p.waitForTimeout(620);
  const header='#pwHeader .pw-home,#pwTabMain,#pwTabAccount';
  await controls('entry',header+',#gateDownload,#gateUpdate,#gateOnline,#gateOffline');
  await snap('entry');
  await tap('#gateOffline');
  await p.waitForFunction(()=>window.PWArcade3D?.active&&PWArcade3D.info()?.calls>0);
  row.device=await p.evaluate(()=>{
    const canvas=document.getElementById('cv3D'),gl=canvas.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
    // Count only the main 3D perspective scene. The reflected hall and bloom pass
    // are separate renders. PWRenderStats includes their draw calls in the main frame.
    const render=THREE.Scene.prototype.onAfterRender;
    window.walkMeter={n:0};
    THREE.Scene.prototype.onAfterRender=function(renderer,scene,camera){
      if(this.fog&&camera.isPerspectiveCamera&&renderer.domElement===canvas){
        walkMeter.n++;walkMeter.pitch=THREE.MathUtils.radToDeg(camera.rotation.x)
      }
      return render.apply(this,arguments)
    };
    return {revision:THREE.REVISION,dpr:devicePixelRatio,gpu:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER)};
  });
  assert.equal(row.device.revision,'185');
  await p.waitForFunction(()=>walkMeter.n>=5);
  const measure=async name=>{
    const m=await p.evaluate(async()=>{
      const frame=()=>new Promise(r=>requestAnimationFrame(r));
      await frame();
      const start=performance.now(),origin=[me.x,me.y],calls=[],pitch=[],levels=[],dpr=[],intervals=[];
      let count=walkMeter.n,last=start;
      do{
       await frame();
       if(walkMeter.n!==count){
         const now=performance.now();
         intervals.push(now-last);last=now;
         count=walkMeter.n;calls.push(PWArcade3D.info().calls);pitch.push(walkMeter.pitch);
         levels.push(PWRenderStats.level);dpr.push(PWRenderStats.dpr);
       }
      }while((performance.now()-start<2500||calls.length<6)&&performance.now()-start<16000);
      const elapsed=performance.now()-start,range=xs=>[Math.min(...xs),Math.max(...xs)];
      return {origin,end:[me.x,me.y],elapsed,frames:calls.length,fps:calls.length*1000/elapsed,
       intervals,calls,draws:range(calls),pitch:range(pitch),level:range(levels),renderRatio:range(dpr)};
    });
    row.performance[name]=m;
    console.log(width,name,m.fps.toFixed(2),m.draws,m.frames,m.origin,m.end,m.pitch,m.level,m.renderRatio);save();
    assert.ok(m.frames>=6&&m.draws[0]>0);
    if(m.pitch[1]-m.pitch[0]>.02)issues.push(width+' camera pitch changed');
    return m
  };
  await controls('floor',header+',#topbar button,#miniToggle,#mapToggle,#viewHall');
  const standing=await measure('idle');
  assert.deepEqual(standing.origin,standing.end);
  await snap('idle');
  // Gentle horizontal drag using the on-screen stick. Release after a real walk.
  await p.mouse.move(68,Math.round(height*.66));await p.mouse.down();
  await p.mouse.move(83,Math.round(height*.66));
  await p.waitForFunction(()=>me.moving);
  const walk=await measure('walk');
  assert.ok(walk.end[0]-walk.origin[0]>10);
  await snap('walk');
  await p.mouse.up();
  await p.waitForFunction(()=>!me.moving);
  await tap('#miniToggle');
  await p.locator('#warpBtns button').filter({hasText:'入口ロビー'}).tap();
  await p.waitForFunction(([x,y])=>Math.hypot(me.x-x,me.y-y)<5,standing.origin);
  if(await p.isVisible('#mini'))await tap('#miniToggle');
  await p.waitForTimeout(1400);
  const target=row.cabinet=await p.evaluate(()=>{
    for(let i=0;i<14;i++){
      const x=Math.floor(innerWidth/2),y=Math.round(innerHeight*(.39+(i%2?-1:1)*Math.ceil(i/2)*.035));
      if(PWArcade3D.pick(x,y)?.cabinet==='starrhythm'&&document.elementFromPoint(x,y)?.id==='cv')return {x,y};
    }
  });
  assert.ok(target,'No visible cabinet at the centre of the entrance');
  await p.touchscreen.tap(target.x,target.y);
  await p.waitForSelector('#panel.open');
  assert.equal(await p.textContent('#pTitle'),'スターリズム');
  await p.waitForTimeout(430);await controls('cabinet','#panelClose,#sitBtn,#specBtn,#recruitBtn');
  await snap('cabinet');await tap('#panelClose');
  await p.waitForSelector('#panel.open',{state:'detached'});
  await tap('#viewHall');await p.waitForFunction(()=>localStorage.pw_hall_view==='wide');
  await p.waitForTimeout(1100);await snap('wide');await tap('#viewHall');
  await p.waitForFunction(()=>localStorage.pw_hall_view!=='wide');
  await tap('#dressBtn');await p.waitForSelector('#dressPreview.model');
  const ready=()=>p.waitForFunction(()=>!previewPending);
  await ready();await p.waitForTimeout(360);
  await controls('avatar','#dressClose,#turnLeft,#turnRight,#dressPoses button,#hairRow button,#bodyRow button');
  const canvas=()=>p.evaluate(()=>dressCanvas.toDataURL());
  const original=await canvas(),angle=await p.evaluate(()=>avatarYaw);
  await snap('avatar');await tap('#turnLeft');await ready();
  assert.ok(original!==await canvas(),'Avatar did not turn');
  assert.ok(await p.evaluate(()=>avatarYaw)<angle);
  await tap('#dressZoom');await ready();await p.waitForSelector('#dressPreview.portrait');await snap('portrait');
  await tap('#turnRight');await ready();await tap('#dressZoom');await ready();
  assert.ok(Math.abs(await p.evaluate(()=>avatarYaw)-angle)<1e-6);
  assert.ok(!await p.isVisible('#dressPreview.portrait'));
  const selected=()=>p.locator('#bodyRow [aria-pressed="true"]').getAttribute('aria-label');
  const color=await selected();
  await tap('#bodyRow [aria-pressed="false"]');await ready();
  assert.notEqual(await selected(),color);
  await p.getByRole('button',{name:color,exact:true}).tap();await ready();
  assert.equal(await selected(),color);
  await tap('[data-pose="1"]');await ready();
  assert.equal(await p.getAttribute('[data-pose="1"]','aria-pressed'),'true');
  await tap('#dressClose');await p.waitForSelector('#dressPop.open',{state:'detached'});
  await tap('#pwTabAccount');await p.waitForSelector('#pwDrawerWrap.open');
  await tap('#pwTabMain');await p.waitForSelector('#pwDrawerWrap.open',{state:'detached'});
  // Walk straight towards the centre machine. The dance pad is closer first.
  const approach=async(name,y)=>{
    const oy=Math.round(height*.60);
    await p.mouse.move(68,oy);await p.mouse.down();await p.mouse.move(68,oy-18);
    await p.waitForFunction(y=>me.y<=y,y,{timeout:15000});
    await p.mouse.up();await p.waitForFunction(()=>!me.moving);
    await p.waitForSelector('#proxChip.show');
    await p.waitForTimeout(350);
    const info=await p.evaluate(()=>({x:me.x,y:me.y,name:document.querySelector('#proxName').textContent,
      action:document.querySelector('#proxSit').textContent}));
    row[name]=info;console.log(width,name,info);
    await controls(name,'#proxSit,#proxSpec,#miniToggle,#viewHall,#mapToggle');
    await snap(name);return info
  };
  const dance=await approach('dance',1095);
  assert.match(dance.action,/踊る/);
  const seat=await approach('seat',958);
  assert.match(seat.name,/スターリズム/);assert.match(seat.action,/座る/);
  await tap('#proxSit');await p.waitForSelector('#panel.open');
  assert.equal(await p.textContent('#pTitle'),'スターリズム');
  await tap('#panelClose');await p.waitForSelector('#panel.open',{state:'detached'});
  console.log(width,'walk + machine + overview + avatar + header + dance to seat OK',row.errors);
  row.complete=true;
 }catch(e){
  row.errors.push(e.message.slice(0,360));console.error(width,row.errors);
  if(out)await p.screenshot({path:path.join(out,width+'-fail.jpg'),scale:'css'}).catch(()=>{})
 }finally{save();await p.close()}
}
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 try{
   for(const [w,h] of [[390,844],[844,390]])await check(b,w,h)
 }finally{await b.close()}
 console.log('Control or camera issues',issues);
 assert.ok(report.every(x=>x.complete&&!x.errors.length));
 assert.deepEqual(issues,[]);
})().catch(e=>{console.error(e);process.exitCode=1});
