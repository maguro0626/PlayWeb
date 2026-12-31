const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.PW_URL||'http://127.0.0.1:3034/';
(async()=>{const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});try{
const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
await p.routeWebSocket(/.*/,s=>s.close());
const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&m.location().url.startsWith(base))errors.push(m.text().slice(0,126))});
await p.addInitScript(()=>{localStorage.setItem('pw_view_taiko','3d');window.sounds=[];
 const run=AudioBufferSourceNode.prototype.start;
 AudioBufferSourceNode.prototype.start=function(...args){if(this.buffer?.numberOfChannels===2)sounds.push([this.buffer.duration,this.playbackRate.value]);return run.apply(this,args)}
});
p.setDefaultTimeout(24000);
const open=async()=>{
 await p.goto(base+'taiko.html',{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>!!window.__taiko);
 await p.waitForTimeout(620);if(await p.locator('#dlCancelBtn').isVisible())await p.click('#dlCancelBtn');
 await p.click('#optBtn');await p.waitForSelector('#hitLevel')
};
await open();if(process.env.PW_PROOF)await p.screenshot({path:process.env.PW_PROOF+'/options.png'});
assert.equal(await p.inputValue('#effectSelect'),'normal');
for(const v of ['quiet','festive','normal']) {
 await p.selectOption('#effectSelect',v);
 assert.equal(await p.evaluate(()=>localStorage.pw_taiko_effects),v);
}
console.log('initial',await p.inputValue('#seSetSel'),await p.inputValue('#hitLevel'),await p.locator('#tryDon').boundingBox());
for(const id of ['hide','jingle','hall','temple','dry']){
 await p.selectOption('#seSetSel',id);await p.waitForTimeout(350);
 const prev=await p.evaluate(()=>sounds.length);
 await p.tap('#tryDon');await p.tap('#tryKat');
 const s=await p.evaluate(()=>sounds.slice(-2));console.log(id,s);assert.equal(await p.evaluate(()=>sounds.length),prev+2)
}
for(let v of [0,250,135]){
 await p.locator('#hitLevel').fill(String(v));await p.waitForTimeout(50);
 let n=await p.evaluate(()=>sounds.length);await p.tap('#tryDon');assert.equal((await p.evaluate(()=>sounds.length))-n,v?1:0)
}
await open();assert.equal(await p.inputValue('#seSetSel'),'dry');assert.equal(await p.inputValue('#hitLevel'),'135');
for(const [width,height] of [[390,844],[320,568],[375,667],[568,320],[844,390]]){
 await p.setViewportSize({width,height});await p.waitForTimeout(450);
 const info=await p.evaluate(async()=>{
  const s=document.getElementById('optSheet'),values=[];
  for (const e of s.querySelectorAll('button,select,input,#offsetVal')){
   if(!e.offsetWidth)continue;
   e.scrollIntoView({block:'center',behavior:'instant'});await new Promise(r=>requestAnimationFrame(r));
   const b=e.getBoundingClientRect(),target=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
   values.push([e.id||e.innerText,Math.round(b.width*10)/10,b.height,e.contains(target)])
  }
  document.getElementById('tryDon').scrollIntoView({block:'center',behavior:'instant'});
  return {over:s.scrollWidth-s.clientWidth,values}
 });
 console.log('dims',width,JSON.stringify(info));
 if(process.env.PW_PROOF)await p.screenshot({path:process.env.PW_PROOF+'/t-'+width+'.png'});
 assert(info.values.length===16&&info.over<1&&info.values.every(([,w,h,hit])=>w>=44&&h>=44&&hit))
}
console.log('restored 135 dry',errors);assert.deepEqual(errors,[]);
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})
