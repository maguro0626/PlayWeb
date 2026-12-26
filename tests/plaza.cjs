// Local-only Playwright check of the path through the pavilion to the arcade.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const base=process.env.PW_BASE||'http://127.0.0.1:3050/';
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+\/$/);
const dir=process.env.PW_PROOF||'plaza-proof';
fs.mkdirSync(dir,{recursive:true});
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 try{
 const p=await b.newPage({viewport:{width:844,height:390},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block',locale:'ja-JP'});
 p.setDefaultTimeout(150000);
 const errors=[],shots=[];
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,350));console.log(errors.at(-1))}});
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
 const frame=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 async function snap(name){
   await frame();
   const data=await p.evaluate(()=>{
     const items={};
     for(const node of document.querySelectorAll('nav button,nav a,#enter,#gateOffline,#gateOnline,#toPlaza,#gateDownload,#gateUpdate,#setTraveller,#dressBtn,#settingsBtn')){
       const r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
       if(!r.width||!node.contains(hit))continue;
       items[node.id]=[r.width,r.height];
     }
     return {width:innerWidth,over:document.documentElement.scrollWidth-innerWidth,items,
       pos:window.PWPlaza?.position,stats:window.PWPlaza?.stats||window.PWArcade3D?.info()};
   });
   shots.push({name,...data});
   fs.writeFileSync(dir+'/report.json',JSON.stringify({shots,errors},null,2));
   console.log(name,data.width,data.over,data.pos?.z,data.stats?.calls,data.stats?.fps);
   for(const scale of ['css','device'])await p.screenshot({path:dir+'/'+name+'-'+data.width+(scale==='css'?'-css':'')+'.jpg',quality:95,scale,timeout:90000});
   assert.equal(data.over,0);
   for(const [id,[w,h]] of Object.entries(data.items))assert.ok(w>=44&&h>=44,id);
   return data.items;
 }
 async function orient(width){await p.setViewportSize({width,height:width===390?844:390});await p.waitForTimeout(330)}
 await p.goto(base+'arcade.html');
 await p.waitForSelector('#toPlaza');await p.waitForTimeout(610);
 for(const w of [844,390]){
   await orient(w);const controls=await snap('gate');
   for(const id of ['gateOffline','gateOnline','toPlaza','gateDownload','gateUpdate'])assert.ok(controls[id],id)
 }
 await p.tap('#toPlaza');await p.waitForFunction(()=>!!window.PWPlaza);
 assert.ok((await snap('plaza')).photo);
 await p.tap('#photo');await p.waitForSelector('#back',{state:'hidden'});
 await p.touchscreen.tap(262,566);await p.waitForSelector('#back');
 await orient(844);await snap('plaza');
 await p.mouse.move(668,223);await p.mouse.down();await p.mouse.move(767,197);
 await snap('look');
 await p.mouse.move(668,223);await p.mouse.up();
 await p.mouse.move(122,325);await p.mouse.down();await p.mouse.move(122,218);
 await p.waitForFunction(()=>PWPlaza.position.z<-2.5);await p.mouse.up();
 await snap('walk');
 await p.keyboard.down('w');await p.waitForFunction(()=>PWPlaza.position.z<-16.2);await p.keyboard.up('w');
 assert.ok((await snap('arch')).enter);
 await p.tap('#enter');await p.waitForSelector('#gateOffline');
 assert.equal(await p.evaluate(()=>localStorage.pw_traveller),'1');
 await p.tap('#gateOffline');await p.waitForFunction(()=>window.PWArcade3D?.active&&PWArcade3D.info().calls>0);
 await snap('indoors');await orient(390);await snap('indoors');
 await p.keyboard.down('ArrowUp');await frame();await p.keyboard.up('ArrowUp');
 await snap('moving');
 await p.tap('#settingsBtn');await p.waitForSelector('#settingsPop.open');
 assert.equal(await p.getAttribute('#setTraveller','aria-pressed'),'true');
 await p.tap('#setTraveller');assert.equal(await p.getAttribute('#setTraveller','aria-pressed'),'false');
 assert.equal(await p.evaluate(()=>localStorage.pw_traveller),'0');
 await snap('settings');
 assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
