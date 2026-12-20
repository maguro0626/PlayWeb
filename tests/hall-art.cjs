// Baseline and review photographs. No player data or production connections.
// PW_BASE=http://127.0.0.1:3037/ PW_PROOF=... node tests/hall-art.cjs
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const out=process.env.PW_PROOF||'hall-proof',base=process.env.PW_BASE||'http://127.0.0.1:3037/';
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+\/$/);
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
 const errors=[],shots=[];
 p.setDefaultTimeout(90000);
 p.on('pageerror',e=>{console.error(e.stack?.slice(0,320));errors.push(e.message)});
 p.on('console',m=>{if(m.type()==='error'){console.log(m.text().slice(0,560));errors.push(m.text().slice(0,190))}});
 await p.addInitScript(quality=>{
  let x=33709;Math.random=()=>((x=Math.imul(1664525,x)+1013904223>>>0)/4294967296);
  if(quality)localStorage.pw_hall_quality=quality;
 },process.env.PW_HIGH?'high':null);
 async function frames(n=3){await p.evaluate(async n=>{while(n--)await new Promise(requestAnimationFrame)},n)}
 async function snap(name){
   const width=p.viewportSize().width;
   await frames();
   const data=await p.evaluate(()=>{
     const items={};
     for(const n of document.querySelectorAll('.gateTools button,.gateBtn,#topbar button,#dressPop button,#miniToggle,#viewHall,#mapToggle,#proxSit,#proxSpec,#pwHeader button')){
       const r=n.getBoundingClientRect();
       if(r.width&&r.bottom>0&&r.top<innerHeight&&n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))items[n.id||n.innerText.slice(0,10)]=[r.width,r.height].map(Math.round)
     }
     return {x:Math.round(me.x),y:Math.round(me.y),dpr:devicePixelRatio,over:document.documentElement.scrollWidth-innerWidth,items,draw:window.PWArcade3D?.info(),quality:window.PWRenderStats?.level}
   });
   await p.screenshot({path:out+'/'+name+'-'+width+'.jpg',quality:95,scale:'device',timeout:65000});
   await p.screenshot({path:out+'/'+name+'-'+width+'-css.jpg',quality:92,scale:'css',timeout:65000});
   console.log(name,width,data.x,data.y,data.draw?.calls,data.over);
   shots.push({name,width,...data});fs.writeFileSync(out+'/shots.json',JSON.stringify({shots,errors},null,1))
 }
 const resize=async w=>{await p.setViewportSize({width:w,height:w===390?844:390});await p.waitForTimeout(310)};
 async function pair(name,first=390){
   for(const w of [first,1234-first]){if(p.viewportSize().width!==w)await resize(w);await snap(name)}
 }
 try{
  await p.goto(base+'arcade.html',{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#gateOffline');await p.evaluate(()=>document.fonts.ready);
  await pair('gate',844);
  await p.tap('#gateOffline');await p.waitForFunction(()=>window.PWArcade3D?.active&&PWArcade3D.info().calls>0);
  await pair('floor');if(!process.env.PW_SHORT){
    await resize(390);await p.keyboard.down('ArrowUp');await frames(4);await p.keyboard.up('ArrowUp');
    await p.evaluate(()=>new Promise(ok=>warpTo(2555,1070,ok)));await frames(4);
    await pair('cabinet');
    await p.evaluate(()=>new Promise(ok=>warpTo(2405,988,ok)));await frames(4);
    await pair('aisle',844);
  }
  await p.tap('#dressBtn');await p.waitForSelector('#dressPreview.model');await p.waitForFunction(()=>!previewPending);
  await pair('avatar',p.viewportSize().width);
  await p.tap('#dressZoom');await p.waitForFunction(()=>!previewPending);await snap('detail');
  assert.deepEqual(errors,[]);assert(shots.every(r=>!r.over));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
