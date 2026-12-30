// Serve the game at PW_URL and run the local Cloudflare Worker on 8788.
// Run with GAME=tetris, GAME=blockblast, or GAME=blockblast SOLO=1.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.PW_URL||'http://127.0.0.1:3034/',id=process.env.GAME||'tetris',solo=process.env.SOLO;
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+\/$/);
assert(['tetris','blockblast'].includes(id));
(async()=>{
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:[process.env.PW_FLAT?'--disable-webgl':'--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const pages=[],errors=[];
try{
 for(const name of (solo?['host','watcher']:['host','guest','watcher'])){
   const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'block'});
   p.setDefaultTimeout(105000);pages.push(p);
   p.on('pageerror',e=>{console.log(name,e.message);errors.push(e.message)});
   p.on('console',m=>{if(m.type()==='error')errors.push([name,m.text().slice(0,140)])});
   await p.addInitScript(({id,flat})=>{
     Object.defineProperty(window,'PW_ARCADE_WORKER_URL',{get:()=> 'ws://127.0.0.1:8788',set:()=>{}});
     if(flat)localStorage.setItem('pw_view_'+id,'2d');
     localStorage.setItem('pw_hall_quality','light');
   },{id,flat:!!process.env.PW_FLAT||(!solo&&name!=='watcher')});
   await p.goto(base+'arcade.html',{waitUntil:'domcontentloaded'});
   await p.evaluate(async name=>{net.on('match_go',m=>window.offer=m);net.on('frame',m=>window.nframes=(window.nframes||0)+1);if(name==='watcher'){document.getElementById('gateOnline').click()}else await net.connect({mode:'ws',name})},name);
 }
 const [a,b]=pages,c=pages.at(-1);
 // The watcher may still be preparing its floor when the players sit.
 await c.waitForFunction(()=>net.mode()==='ws'&&net.live());
 const host=await a.evaluate(([id,solo])=>{if(!solo)net.setRecruiting(id,true);net.sit(id);return localStorage.pw_arcade_client_id},[id,solo]);
 if(!solo){
   await b.waitForFunction(id=>net.seats()[id]?.status==='recruiting',id);
   await b.evaluate(([host,id])=>net.requestMatch(host,id,false),[host,id]);
   await Promise.all([a,b].map(p=>p.waitForFunction(()=>window.offer?.session)));
   console.log('matched')
 }
 if(solo){
   await a.evaluate(machineId=>sessionStorage.setItem('pw_arcade_session',JSON.stringify({machineId,name:'host',floor:1,ts:Date.now()})),id);
   await a.goto(base+id+'.html',{waitUntil:'domcontentloaded'});
 }else await Promise.all([a,b].map(async p=>{
   await p.waitForURL(/pw_room=/);
   await p.waitForFunction(()=>window.__pwSession?.connected)
 }));
 if(solo)await a.evaluate(()=>document.querySelector('#endlessBtn,#startBtn').click());
 else await a.waitForFunction(()=>__pwSession.phase==='playing');
 await a.waitForTimeout(1250);
 if(id==='tetris')await a.keyboard.press('Space');
 if(id==='blockblast')await a.evaluate(()=>doPlace(0,1,1));
 await c.waitForFunction(([id,solo])=>solo?net.seats()[id]?.occupants.length:net.seats()[id]?.session,[id,solo]);
 console.log('seats',await c.evaluate(id=>net.seats()[id].occupants.length,id));
 await c.evaluate(id=>openPanel(MACHINES.find(m=>m.id===id)),id);await c.click('#specBtn');
 const snap=async n=>{
  for(const p of (!solo&&id==='blockblast'?[a,b,c]:[])){
   const state=await p.evaluate(()=>{
    const node=document.querySelector('#pwOppPanel button'),r=node.getBoundingClientRect();
    const panel=document.querySelector('#pwOppPanel');
    return [r.width,r.height,node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),panel.scrollWidth-panel.clientWidth,panel.scrollHeight-panel.clientHeight]
   });
   console.log('panel',n,state);assert(state[0]>=44&&state[1]>=44&&state[2]&&state[3]<=1&&state[4]<=1);
  }
  return process.env.PW_PROOF && c.screenshot({path:process.env.PW_PROOF+'/'+(solo?'solo-':'race-')+id+'-'+n+'.png'})};
 if(!solo){
   await c.waitForURL(/pw_role=spectator/,{waitUntil:'domcontentloaded'});await c.waitForFunction(()=>window.__pwSession?.connected);
   await c.waitForTimeout(1550);
   const state=()=>c.evaluate(()=>({seat:__pwSession.seat,phase:__pwSession.phase,asSpec:__pwSession.spectator,panel:document.getElementById('pwOppPanel')?.innerText,overlay:document.getElementById('onlineOv')?.offsetWidth,grid:typeof grid!=='undefined'&&grid?.flat().filter(Boolean).length}));
   console.log('watch',await state());await snap('watch');await c.setViewportSize({width:844,height:390});await c.waitForTimeout(350);await snap('wide');await c.setViewportSize({width:390,height:844});console.log('errors',errors.slice(0,4));
   assert((await state()).asSpec);
   if(id==='blockblast'){
     assert.match((await state()).panel,/ホスト.*ゲスト/);
     assert.equal(await c.locator('#pw3dCv').count(),0,'No unused 3D practice board under the spectator panel');
   }
   if(id==='tetris'){assert.equal((await state()).overlay,0);assert((await state()).grid>0)}
   await a.evaluate(()=>__pwSession.setSpectateAllowed(false));await c.waitForSelector('#pwSpecPaused');
   if(id==='tetris')await a.keyboard.press('Space');
   await a.waitForTimeout(350);await a.evaluate(()=>__pwSession.setSpectateAllowed(true));await c.waitForSelector('#pwSpecPaused',{state:'detached'});
   await c.waitForTimeout(300);console.log('resumed',await state());
   await c.reload({waitUntil:'domcontentloaded'});await c.waitForFunction(()=>window.__pwSession?.connected);
   await c.waitForTimeout(920);console.log('rejoin',await state());
   if(id==='tetris'){assert((await state()).grid>0);await a.keyboard.press('Space');await c.waitForFunction(()=>grid.flat().filter(Boolean).length>=12)}
   await a.evaluate(()=>__pwSession.finish({score:0}));
   await c.waitForFunction(()=>__pwSession.phase==='finished');
   await Promise.all([a,b].map(p=>p.evaluate(()=>__pwSession.rematch())));
   await c.waitForFunction(()=>__pwSession.round>1);await c.waitForTimeout(1800);console.log('rematch',await state());
 }else{
   await a.waitForTimeout(3700);
   await c.waitForSelector('#specView img.on',{state:'visible'});
   const rect=await c.locator('#specView img.on').boundingBox();
   assert(rect.width>120 && rect.height>120);
   console.log('live',rect);
   await snap('watch');
   await c.waitForFunction(()=>window.nframes>=1);
   await c.click('#specClose');
   await a.waitForFunction(()=>PWLive.specCount===0);
 }
 console.log('errors',errors.slice(0,4));assert.deepEqual(errors,[])
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
