// Start the repository on 3032 and wrangler dev --local on 8788.
// Three Chromium profiles, real FloorDO and GameSessionDO sockets, no cloud accounts.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.PW_BASE||'http://127.0.0.1:3032/',id='crepe_biyori',out=process.env.PW_PROOF;
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const pages=[],errors=[];
 try{
 for(const name of ['chef1','chef2','watcher']){
   const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
   p.setDefaultTimeout(20000);pages.push(p);
   p.on('pageerror',e=>{console.error(name,e.message);errors.push(e.message)});
   p.on('console',m=>{if(m.type()==='error')errors.push([name,m.text().slice(0,128),m.location()])});
   await p.addInitScript(()=>{
     Object.defineProperty(window,'PW_ARCADE_WORKER_URL',{get:()=> 'ws://127.0.0.1:8788',set:()=>{}});
     localStorage.setItem('pw_view_crepe_biyori','2d')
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
 await Promise.all([a,b].map(p=>p.waitForSelector('#pour')));
 await join(c,'spectator');await c.waitForSelector('#watch');
 const info=p=>p.evaluate(()=>[__pwSession.phase,__pwSession.round,__pwSession.seat,...['phase','order','score','toppings'].map(k=>CrepeBiyori.info()[k])]);
 const snap=async(p,n)=>{if(out)await p.screenshot({path:out+'/'+n+'.png'})};
 console.log('start',await Promise.all(pages.map(info)));
 await a.tap('#pwSessionSpecBtn');await c.waitForFunction(()=>!__pwSession.specAllowed);await a.tap('#pwSessionSpecBtn');
 await c.waitForFunction(()=>__pwSession.specAllowed);
 const cook=async(p,i)=>{
   await p.tap('#pour');await p.tap('#help');await p.tap('#fire');await p.waitForFunction(()=>CrepeBiyori.info().heat>.38);
   await p.tap('#stop');await p.tap('#food'+i);await p.tap('#station')
 };
 await Promise.all([cook(a,1),cook(b,0)]);
 await c.waitForFunction(()=>CrepeBiyori.info().toppings===1);await snap(c,'watching');
 await b.waitForFunction(()=>document.getElementById('rival').innerText.includes('飾り中'));
 await snap(b,'opponent');
 console.log('sync',await Promise.all(pages.map(info)));
 await c.tap('#watch');await c.waitForFunction(()=>document.getElementById('order').innerText.startsWith('2P'));
 await a.evaluate(()=>new Promise(resolve=>{
   const old=window.oldSocket=__pwSession._ws;
   old.addEventListener('close',()=>resolve(),{once:true});old.close()
 }));
 await a.waitForFunction(()=>__pwSession._ws!==oldSocket&&__pwSession.connected&&__pwSession.seat===0&&__pwSession._tries===0&&CrepeBiyori.info().toppings===1);
 console.log('player socket replaced with toppings intact');
 await b.reload({waitUntil:'domcontentloaded'});await b.waitForFunction(()=>window.CrepeBiyori?.info().toppings===1);
 await c.reload({waitUntil:'domcontentloaded'});await c.waitForFunction(()=>window.CrepeBiyori?.info().toppings===1);
 console.log('restored',await Promise.all(pages.map(info)));
 await Promise.all([a,b].map(async p=>{await p.tap('#wrap');await p.tap('#roll')}));
 await Promise.all(pages.map(p=>p.waitForFunction(()=>__pwSession.phase==='finished')));
 await snap(a,'winner');console.log('finish',await Promise.all(pages.map(info)));
 await a.tap('#pwSessionRematchBtn');await b.tap('#pwSessionRematchBtn');
 await Promise.all(pages.map(p=>p.waitForFunction(()=>__pwSession.round===2&&CrepeBiyori.info().phase==='pour')));
 const finish=await Promise.all(pages.map(info));console.log('rematch',finish);
 assert.ok(finish.every(v=>v[4]===finish[0][4]));
 console.log('errors',errors);assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
