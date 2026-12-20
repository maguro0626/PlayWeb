// Start the repository on 3032 and wrangler dev --local on 8788.
// Three Chromium profiles, real FloorDO and GameSessionDO sockets, no cloud accounts.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.PW_BASE||'http://127.0.0.1:3032/',id='rakko',out=process.env.PW_PROOF;
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const pages=[],errors=[];
 try{
 for(const name of ['diver1','diver2','watcher']){
   const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
   p.setDefaultTimeout(20000);pages.push(p);
   p.on('pageerror',e=>{console.error(name,e.message);errors.push(e.message)});
   p.on('console',m=>{if(m.type()==='error')errors.push([name,m.text().slice(0,128),m.location()])});
   await p.addInitScript(()=>{
     Object.defineProperty(window,'PW_ARCADE_WORKER_URL',{get:()=> 'ws://127.0.0.1:8788',set:()=>{}});
     localStorage.setItem('pw_view_rakko','2d')
   });
   await p.goto(base+'arcade.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async name=>{
     const net=window.floorNet=PWArcadeNet.create(PW_ARCADE_MACHINES);
     net.on('match_go',m=>window.offer=m);
     await net.connect({mode:'ws',name})
   },name)
 }
 const [a,b,c]=pages;
 const host=await a.evaluate(id=>{floorNet.setRecruiting(id,true);floorNet.sit(id);return localStorage.pw_arcade_client_id},id);
 await b.waitForFunction(id=>floorNet.seats()[id]?.status==='recruiting',id);
 await b.evaluate(([host,id])=>floorNet.requestMatch(host,id,false),[host,id]);
 await Promise.all([a,b].map(p=>p.waitForFunction(()=>window.offer?.session)));
 const room=await a.evaluate(()=>offer.session);assert.equal(room,await b.evaluate(()=>offer.session));
 console.log('matched');
 const join=async (p,role)=>{
   await p.evaluate(([machineId,name])=>sessionStorage.setItem('pw_arcade_session',JSON.stringify({machineId,name,floor:1,ts:Date.now()})),[id,role]);
   await p.goto(base+id+'.html?pw_room='+encodeURIComponent(room)+'&pw_role='+role+'&pw_machine='+id,{waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__pwSession?.connected)
 };
 await join(a,'host');await join(b,'guest');

 await Promise.all([a,b].map(p=>p.waitForFunction(()=>window.Rakko?.info().phase==='swim')));
 await join(c,'spectator');await c.waitForSelector('#watch');
 const info=p=>p.evaluate(()=>{const s=Rakko.info();return [__pwSession.phase,__pwSession.round,__pwSession.seat,s.phase,s.seed,s.score,s.pearls,s.zone,s.focus,s.x]});
 const snap=async(p,n)=>{if(out)await p.screenshot({path:out+'/'+n+'.png',scale:'css'})};
 const all=()=>Promise.all(pages.map(info));
 console.log('start',await all());
 await a.tap('#pwSessionSpecBtn');await c.waitForFunction(()=>!__pwSession.specAllowed);await a.tap('#pwSessionSpecBtn');
 await c.waitForFunction(()=>__pwSession.specAllowed);
 await a.waitForFunction(()=>Rakko.info().pearls>=2);
 await a.tap('#dash');await a.touchscreen.tap(336,350);
 await c.waitForFunction(()=>Rakko.info().x>.7&&Rakko.info().pearls>=2);await snap(c,'watching');
 await b.waitForFunction(()=>document.getElementById('rival').innerText.includes('点'));
 await snap(b,'opponent');
 console.log('sync',await all());
 await c.tap('#watch');await c.waitForFunction(()=>Rakko.info().focus===1);
 await a.evaluate(()=>new Promise(resolve=>{
   const old=window.oldSocket=__pwSession._ws;
   old.addEventListener('close',()=>resolve(),{once:true});old.close()
 }));
 await a.waitForFunction(()=>__pwSession._ws!==oldSocket&&__pwSession.connected&&__pwSession.seat===0&&__pwSession._tries===0&&Rakko.info().pearls>=2);
 await b.reload({waitUntil:'domcontentloaded'});await b.waitForFunction(()=>window.Rakko?.info().pearls>=2);
 await c.reload({waitUntil:'domcontentloaded'});await c.waitForFunction(()=>window.Rakko?.info().x>.7&&Rakko.info().pearls>=2);
 console.log('restored',await all());
 await Promise.all([a,b].map(async p=>{
  await p.waitForFunction(()=>['choose','result'].includes(Rakko.info().phase),null,{timeout:40000});
  if(await p.isVisible('#cash'))await p.tap('#cash')
 }));
 await Promise.all(pages.map(p=>p.waitForFunction(()=>__pwSession.phase==='finished')));
 await snap(a,'winner');const results=await all();console.log('finish',results);
 assert.equal(results[0][5],results[2][5]);assert.equal(results[0][3],'result');
 assert.equal(await c.evaluate(()=>localStorage.rakko_save_v1),undefined);
 await a.tap('#pwSessionRematchBtn');await b.tap('#pwSessionRematchBtn');
 await Promise.all(pages.map(p=>p.waitForFunction(()=>__pwSession.round===2&&Rakko.info().phase==='swim')));
 const finish=await all();console.log('rematch',finish);
 assert.ok(finish.every(v=>v[4]===finish[0][4]&&v[4]!==results[0][4]));
 console.log('errors',errors);assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
