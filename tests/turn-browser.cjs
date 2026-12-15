// Launch with PlayWeb on loopback:3032 and the local Worker on 8788.
// Needs Playwright and Chromium. No production account or saved game is used.
const {chromium}=require('playwright'), assert=require('node:assert/strict');
const output=process.env.PW_PROOF || require('node:os').tmpdir();
require('node:fs').mkdirSync(output,{recursive:true});
const games=process.argv.length>2?process.argv.slice(2):['shogi','majan','hanahuda','daihugou','uno','reversi'];
const root='http://127.0.0.1:3032/';
const testId=k=>'[data-testid="'+k+'"]';
const caps=['uno','majan','daihugou'];
async function check(b,id){
 const pages=[],events=[],errors=[];
 try{
 for(const role of ['host','guest','spectator']){
  const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,locale:'ja-JP',serviceWorkers:'block'});
  pages.push(p);p.setDefaultTimeout(14000);const msgs=[];events.push(msgs);
  p.on('dialog',d=>d.accept());
  p.on('response',r=>{if(r.status()>=400)console.log(id,r.status(),r.url().slice(0,110))});
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.location().url+' '+m.text().slice(0,120))});
  p.on('websocket',ws=>ws.on('framereceived',({payload})=>{if(!ws.url().includes('session')||payload==='pong')return;const m=JSON.parse(payload);msgs.push(m);if(m.t==='rejected')console.log('rejected',m.reason)}));
  await p.addInitScript(id=>{
    Object.defineProperty(window,'PW_ARCADE_WORKER_URL',{get:()=> 'ws://127.0.0.1:8788',set:()=>{}});
    localStorage.setItem('pw_view_'+id,'2d');
  },id);
  // Actual floor client. No simulated responses or production credentials.
  await p.goto(root+'arcade.html',{waitUntil:'domcontentloaded'});
  await p.evaluate(async role=>{
    const net=window.floorNet=PWArcadeNet.create(PW_ARCADE_MACHINES);
    net.on('match_go',m=>window.offer=m);
    await net.connect({mode:'ws',name:role});
  },role);
 }
 const [h,g,s]=pages;
 const hostId=await h.evaluate(machine=>{
   floorNet.setRecruiting(machine,true);floorNet.sit(machine);return localStorage.pw_arcade_client_id
 },id);
 await g.waitForFunction(id=>floorNet.seats()[id]?.status==='recruiting',id);
 await g.evaluate(([host,id])=>floorNet.requestMatch(host,id,false),[hostId,id]);
 await Promise.all([h,g].map(p=>p.waitForFunction(()=>window.offer?.session)));
 const room=await h.evaluate(()=>offer.session);
 assert.equal(room,await g.evaluate(()=>offer.session));
 console.log(id,'matched via arcade_net',await h.evaluate(()=>offer.role),await g.evaluate(()=>offer.role));
 const enter=(p,role)=>p.goto(root+id+'.html?pw_machine='+id+'&pw_role='+role+'&pw_room='+room,{waitUntil:'domcontentloaded'});
 await enter(h,'host');await h.waitForFunction(()=>window.__pwSession?.seat===0);
 await enter(g,'guest');await g.waitForFunction(()=>window.__pwSession?.seat===1);
 await enter(s,'spectator');await s.waitForFunction(()=>window.__pwSession?.connected);
 if(caps.includes(id))await h.tap(testId('pw-start'));
 const shot=(p,x)=>p.screenshot({path:output+'/'+id+'-net-'+x+'.png'});
 if(id==='reversi'){
  const count=p=>p.locator('.disc.show').count();
  await h.waitForSelector('.cell:has(.hint.on)');
  let moves=0;
  while(moves<60){
   if(await h.evaluate(()=>__pwSession.phase==='finished'))break;
   const p=await h.locator('.cell:has(.hint.on)').count()?h:g;
   const hint=p.locator('.cell:has(.hint.on)').first();
   await hint.tap();
   if(await p.locator('.cell.pending').count())await p.locator('.cell.pending').first().tap();
   moves++;
   await Promise.all(pages.map(p=>p.waitForFunction(n=>document.querySelectorAll('.disc.show').length===n,4+moves)));
   if(moves===7){await shot(s,'play');await reconnect(h,0);await reconnect(g,1);await reconnect(s,-1)}
   if(await h.evaluate(()=>__pwSession.phase==='finished'))break;
   await h.waitForTimeout(180);
  }
  console.log(id,'moves',moves,'pieces',await Promise.all(pages.map(count)));
  await shot(s,'end');await h.tap('#pwSessionRematchBtn');await g.tap('#pwSessionRematchBtn');
  await Promise.all(pages.map(p=>p.waitForFunction(()=>__pwSession.round===2 && document.querySelectorAll('.disc.show').length===4)));
 }else{
  await Promise.all(pages.map(p=>p.waitForFunction(()=>window.__pwTurn?.state?.phase==='play')));
  const player=async()=>{for(let n=0;n<60;n++){
   const t=await h.evaluate(()=>__pwTurn.state.turn);if(t<2)return pages[t];await h.waitForTimeout(140);
  }throw Error('CPU did not finish')};
  const p=await player();
  const t=k=>p.locator(testId(k)).first();
  const seq=await s.evaluate(()=>__pwSession.seq);
  await shot(p,'start');
  for(const [width,height] of [[320,568],[360,740],[375,812],[393,852],[430,932],[844,390],[390,844]]){
    await p.setViewportSize({width,height});await p.waitForTimeout(105);
    console.log(id,'layout',width,await p.evaluate(()=>[...document.querySelectorAll('#pwTurn,.pwt-main,.pwt-hand,.pwt-actions,.pwt-players,.pwt-sq:first-child,.pwt-btn:first-child')].map(e=>[e.className,e.clientWidth,e.clientHeight,e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight].join('/')).join(' ')));
    if(width===844||width===320)await shot(p,width);
  }
  if(id==='shogi'){
   for(const r of [6,5]){await p.tap('.pwt-sq[data-r="'+r+'"][data-c="4"]');await p.waitForTimeout(175)}
  }else if(id==='uno'){
   await t('pw-draw').tap();
  }else if(id==='daihugou'){
   if(await p.evaluate(()=>!!__pwTurn.state.field))await t('pw-pass').tap();
   else {await t('pw-hand-card').tap();await p.waitForTimeout(175);await t('pw-play').tap()}
  }else if(id==='hanahuda'){
   const card=await p.evaluate(()=>{let a=__pwTurn.state;return a.hands[__pwSession.seat].find(x=>a.field.filter(y=>y.m===x.m).length!==2)?.id});
   await p.tap(testId('pw-hand-card')+'[data-id="'+card+'"]');
  }else if(id==='majan'){
   await t('pw-hand-tile').tap();await p.waitForTimeout(200);await t('pw-hand-tile').tap();
  }
  await Promise.all(pages.map(p=>p.waitForFunction(seq=>window.__pwSession.seq>seq,seq)));
  const summary=()=>Promise.all(pages.map(p=>p.evaluate(()=>{const a=__pwTurn.state;return [__pwSession.seq,a.turn,a.moveNo,a.handCounts,a.hands?.map(x=>x?.length??null)]})));
  console.log(id,'progress',JSON.stringify(await summary()));
  if(id!=='shogi')assert.ok(await s.evaluate(()=>__pwTurn.state.hands.every(x=>x===null)));
  await shot(s,'play');
  for(let i of [1,2,0])await reconnect(pages[i],i===2?-1:i);
  console.log(id,'reconnected',JSON.stringify(await summary()));
  await h.tap(testId('pw-resign'));
  if(caps.includes(id)){
    await g.waitForFunction(()=>__pwTurn.state.players[0].cpu);
    await g.tap(testId('pw-resign'));
    if(id==='majan') {
      for(let n=0;n<18;n++){
        await h.waitForFunction(()=>__pwSession.phase==='finished'||(__pwTurn.state.sub==='handEnd' && __pwTurn.state.players[1].cpu),null,{timeout:35000});
        if(await h.evaluate(()=>__pwSession.phase==='finished'))break;
        const previous=await h.evaluate(()=>__pwSession.seq);
        await h.tap(testId('pw-next-hand'));
        await h.waitForFunction(seq=>__pwSession.seq>seq,previous,{timeout:30000});
      }
    }
  }
  await Promise.all(pages.map(p=>p.waitForFunction(()=>__pwSession.phase==='finished',null,{timeout:35000})));
  console.log(id,'finished',await h.evaluate(()=>[__pwTurn.state.moveNo,__pwSession.seq]));
  if(id==='majan')assert.ok(!events[2].some(m=>m.snapshot?.result?.hand));
  await shot(g,'end');
  await h.tap(testId('pw-rematch'));await g.tap(testId('pw-rematch'));
  await Promise.all(pages.map(p=>p.waitForFunction(()=>__pwSession.round===2 && __pwTurn.state?.round===2)));
 }
 async function reconnect(p,seat){
  await p.evaluate(()=>{window.previousSocket=__pwSession._ws;previousSocket.close()});
  await p.waitForFunction(seat=>previousSocket!==__pwSession._ws&&__pwSession.connected&&__pwSession.seat===seat&&__pwSession.phase==='playing',seat);
  await p.waitForTimeout(350);
  assert.ok(events[seat===-1?2:seat].filter(m=>m.t==='welcome').length>=2);
 }
 await shot(g,'round2');assert.equal(errors.length,0);console.log('PASS',id,'round2',JSON.stringify(errors))
 }catch(e){console.log('FAIL',id,e.message.slice(0,350),e.stack.split('\n').find(l=>l.includes('turn.cjs')),errors.slice(0,4),events.map(x=>x.slice(-4).map(m=>m.t)));for(const p of pages.slice(0,2))console.log(await p.evaluate(()=>document.body.innerText.slice(-175)).catch(()=>''));process.exitCode=1}
 finally{await Promise.all(pages.map(p=>p.context().close()))}
}
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});try{for(const game of games)await check(b,game)}finally{await b.close()}})()
