// Local isolated guests only. BASE=http://127.0.0.1:3040/ node tests/stage-tables.cjs output [game ...]
const fs=require('node:fs'),{chromium}=require('playwright');
const base=process.env.BASE||'http://127.0.0.1:3040/',dir=process.argv[2]||'stage-proof',all='reversi tetris suica minesweeper blockblast shogi hanahuda majan daihugou uno'.split(' ');
const targets=process.argv.length>3?process.argv.slice(3):all;
require('node:assert').match(base,/^http:\/\/(localhost|127\.0\.0\.1):[0-9]+\/$/);
const launch={suica:'#startBtn',tetris:'#startBtn',reversi:'#modeLocal',shogi:'#mode-local',majan:'#start-btn',hanahuda:'#btn-start',uno:'.start-btn',daihugou:'.start-btn',blockblast:'#endlessBtn'};

(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
fs.mkdirSync(dir,{recursive:true});
try{
for(const id of targets){
 require('node:assert').ok(all.includes(id));
 const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'}),events=[],errors=[];
 try{
 p.on('pageerror',e=>errors.push((e.stack||e.message).slice(0,400)));p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,640))});p.setDefaultTimeout(90000);
 await p.addInitScript(()=>{
  let seed=12324;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);let draw=0,log=[],gls=new Set(),hook=WebGL2RenderingContext.prototype;
  for(const name of ['drawElementsInstanced','drawElements','drawArraysInstanced','drawArrays']){
   const fn=hook[name];hook[name]=function(...args){gls.add(this.canvas);draw++;return fn.apply(this,args)}
  }
  const frame=(t)=>{if(draw){log.push([t,draw]);if(log.length>100)log.shift()}draw=0;requestAnimationFrame(frame)};
  requestAnimationFrame(frame);
  window.resetFrames=()=>log=[];window.probe=()=>{const l=log.slice(-15);return {frames:log.length,rate:l.length>1?+((l.length-1)*1000/(l.at(-1)[0]-l[0][0])).toFixed(2):0,draws:l.at(-1)?.[1]||draw,canvases:[...gls].map(c=>[c.id||c.className,c.offsetWidth,c.offsetHeight]),model:window.PWStageStats?.profile||window.PWRenderStats?.revision,grade:window.PWStage?.surfaceStats?.(),w:document.documentElement.scrollWidth-innerWidth}}
 });

 await p.goto(base+id+'.html',{waitUntil:'domcontentloaded',timeout:90000});
 const click=async sel=>{let ok=await p.evaluate(sel=>{let e=[...document.querySelectorAll(sel)].find(e=>e.offsetWidth&&!e.disabled);if(e){e.click();return true}return false},sel);if(ok)events.push(sel);return ok};
 await p.waitForTimeout(690);
 if(launch[id])require('node:assert').ok(await click(launch[id]));await p.waitForTimeout(900);
 if(id==='tetris'){await p.keyboard.press('Space');events.push('Space')}
 if(id==='suica'){await p.touchscreen.tap(187,394);events.push('drop')}
 if(id==='minesweeper')await click('.cell');
 await p.waitForTimeout(900);
 if(id==='majan')await p.waitForFunction(()=>window.__MAJAN3D?.handScreen().length>=13,null,{timeout:75000});
 if(id==='uno')await p.waitForFunction(()=>G.phase==='playing'&&G.players[0].hand.length>=7,null,{timeout:75000});
 await p.waitForTimeout(850);
 const pt=await p.evaluate(id=>{
 if(id==='reversi'){const m=legalMoves(board,turn)[0];return __pw3d.project(m.r,m.c)}
 if(id==='shogi')return PW3D.projectCell(6,4);
 if(id==='hanahuda')return __pw3d.project(playerHand[0].id);
 if(id==='majan')return __MAJAN3D.handScreen()[2];
 if(id==='daihugou')return PW3D_DAIHUGOU.handScreenPos((playableOptions(game.players[0])[0]?.cards[0]||game.players[0].hand[0]).id);
 if(id==='uno')return __uno3d.project(G.players[0].hand.findIndex(c=>canPlay(c,topCard(),G.activeColor)))||__uno3d.projectDraw();
 if(id==='blockblast')return __pw3d.project(-3.15,-.27,7.05)
 },id);
 if(pt){
 if(id==='blockblast'){const dest=await p.evaluate(()=>__pw3d.project(-1,.3,-1));await p.mouse.move(pt.x,pt.y);await p.mouse.down();await p.mouse.move(dest.x,dest.y,{steps:3});await p.mouse.up()}
 else await p.touchscreen.tap(pt.x,pt.y);
 events.push(JSON.stringify(pt))
 }
 for(const width of [390,844]){
 if(width===844)await p.setViewportSize({width,height:390});
 await p.evaluate(()=>resetFrames());
 await p.waitForTimeout(1250);
 await p.evaluate(async()=>{for(let i=0;i<2;i++)await new Promise(requestAnimationFrame)});
 const tag=id+'-'+width;
 const data=await p.evaluate(()=>({...probe(),name:document.title,text:document.body.innerText.slice(0,270),btn:[...document.querySelectorAll('button,[role=button]')].filter(e=>e.offsetWidth).slice(-13).map(e=>[e.id||e.className,e.innerText.slice(0,12),e.offsetWidth,e.offsetHeight])}));
 await p.screenshot({path:dir+'/'+tag+'.jpg',scale:'device',quality:91,timeout:90000});
 fs.writeFileSync(dir+'/'+tag+'.json',JSON.stringify({id,events,errors,...data},null,1));
 if(errors.length||!data.canvases.some(c=>c[1]&&c[2])||!data.draws||!events.length||
    (data.grade&&data.grade.compiled===0))process.exitCode=1;
 console.log(tag,data.frames,data.draws,data.rate,JSON.stringify(data.canvases).slice(0,95),events.join(' '),errors.length?JSON.stringify(errors).slice(0,140):'')
 }
 }catch(e){process.exitCode=1;console.log(id,'FAILED',e.message.slice(0,146),errors.slice(0,1))}finally{await p.close()}
}
}finally{await b.close()}
})();
