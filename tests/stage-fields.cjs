const {chromium}=require('playwright'),fs=require('node:fs');
const assert=require('node:assert/strict');
const out=process.env.PW_PROOF||'field-proof',base=process.env.PW_BASE||'http://127.0.0.1:3040/';
assert.match(base,/^http:\/\/(?:localhost|127\.0\.0\.1):[0-9]+\/$/);
const targets=['crepe_biyori','rakko','survivors','rpg','suica','praycraft','creative'];
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']}); fs.mkdirSync(out,{recursive:true});
 try{
 for(const id of process.argv.length>2?process.argv.slice(2):targets){
  assert(targets.includes(id));
  console.log(id);const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
  p.setDefaultTimeout(150000);const err=[];
  p.on('pageerror',e=>err.push(e.message));p.on('console',m=>{if(m.type()==='error')err.push(m.text().slice(0,170))});
  try{
  await p.addInitScript(()=>{
   let seed=13045;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
   const gl=WebGL2RenderingContext.prototype;let calls=0;window.records=[];
   for(const key of ['drawElementsInstanced','drawElements','drawArraysInstanced','drawArrays']){
    const fn=gl[key];gl[key]=function(...args){calls++;return fn.apply(this,args)}
   }
   function tick(){if(calls)records.push([performance.now(),calls]);calls=0;requestAnimationFrame(tick)}requestAnimationFrame(tick);
  });
  await p.goto(base+(id==='creative'?'praycraft.html?local=1&world=creative':id+'.html')+(id==='praycraft'?'?local=1':id==='rakko'?'?solo=1':''),{waitUntil:'domcontentloaded'});
  const wait=t=>p.waitForTimeout(t),click=async(...selectors)=>{for(const s of selectors)await p.locator(s).first().evaluate(e=>e.click())};
  const move=async k=>{await p.keyboard.down(k);await wait(630);await p.keyboard.up(k)};
  await wait(600);
  if(id==='rpg'){await click('#title-menu button','.slot-card','#intro-s1 button','.starter-card','#btn-confirm');await wait(950);await click(...Array(4).fill('#dlg-btn'));await move('ArrowRight')}
  if(id==='survivors'){await click('#startBtn');await move('ArrowRight')}
  if(id==='praycraft'||id==='creative'){await p.waitForSelector('#btnMenu',{timeout:90000});await move('w')}
  if(id==='rakko'){await click('#daily','#today');await p.waitForFunction(()=>Rakko.info().phase==='swim');await click('#dash')}
  if(id==='crepe_biyori'){await click('#free','#base2','#pour','#help','#fire','#stop','#food1');await p.tap('#station');await click('#food2');const r=await p.locator('#station').boundingBox();await p.touchscreen.tap(r.x+r.width*.5+55,r.y+r.height*.5-35)}
  if(id==='suica'){await click('#startBtn');await p.keyboard.press('Space');await wait(920);await p.keyboard.press('ArrowRight');await p.keyboard.press('Space')}
  for(const width of [390,844]){
   if(width===844)await p.setViewportSize({width,height:390});await wait(620);
   const data=await p.evaluate(async()=>{
    const begin=performance.now();
    do{await new Promise(r=>requestAnimationFrame(r))}while(performance.now()-begin<1100||records.filter(x=>x[0]>begin).length<3&&performance.now()-begin<5500);
    const list=records.filter(x=>x[0]>begin),times=list.map(x=>x[0]),calls=list.map(x=>x[1]).sort((a,b)=>a-b);
    const buttons=[...document.querySelectorAll('button,[role=button]')].map(el=>{let {x,y,width:w,height:h}=el.getBoundingClientRect();if(w>1&&h>1&&el.contains(document.elementFromPoint(x+w/2,y+h/2)))return [el.id||el.innerText.slice(0,10),Math.round(w),Math.round(h)]}).filter(Boolean);
    return {fps:times.length>1?(times.length-1)*1000/(times.at(-1)-times[0]):null,draws:calls[calls.length>>1],buttons,text:document.body.innerText.slice(0,100),list}
   });const path=out+'/'+id+'-'+width;
   await p.screenshot({path:path+'.jpg',quality:93});
   fs.writeFileSync(path+'.json',JSON.stringify({...data,err},null,1));console.log(width,data.text,data.draws,data.fps,err[0])
  }
  assert.deepEqual(err,[]);
  if(id==='creative'||id==='praycraft'){
    await p.waitForFunction(()=>window.PrayCraft);
    const result=await p.evaluate(async creative=>{
      const {player,raycast,blockAt}=PrayCraft;
      player.pitch=-1.25;
      const hit=raycast(4);
      if(!hit)return false;
      const button=document.getElementById('btnMine');
      button.dispatchEvent(new PointerEvent('pointerdown'));
      if(!creative)await new Promise(requestAnimationFrame);
      const cue=document.getElementById('mineCue');
      const ok=creative?blockAt(hit.x,hit.y,hit.z)===0:!cue.hidden&&cue.textContent.length>0;
      button.dispatchEvent(new PointerEvent('pointerup'));
      return ok;
    },id==='creative');
    assert(result,id+' mining');
    console.log(id,'mining passed');
  }
  }catch(e){process.exitCode=1;console.log(id,'error',e.message,err);await p.screenshot({path:out+'/'+id+'-error.jpg',scale:'css'}).catch(()=>{})}
  finally{await p.close()}
 }
 }finally{await b.close()}
})()
