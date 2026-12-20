// Actual browser input, no game state injection or virtual clock. Follow the pearl trail.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.PW_BASE||'http://127.0.0.1:3032/',out=process.env.PW_PROOF;
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 try{
  const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const errors=[];p.setDefaultTimeout(40000);
  p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});p.on('console',m=>{if(m.type()==='error')errors.push([m.text().slice(0,120),m.location()])});
  const snap=async n=>{if(out)await p.screenshot({path:out+'/'+n+'.jpg',quality:94,scale:'css'})};
  await p.goto(base+'rakko.html?solo=1',{waitUntil:'domcontentloaded'});
  const state=()=>p.evaluate(()=>{const {taken,...s}=Rakko.info();return s});
  await p.waitForFunction(()=>window.Rakko?.info().stats.frames>=3);await snap('start');
  const balance=()=>p.evaluate(()=>PWCurrency.balance());
  const before=await balance();
  assert.equal((await state()).view,'3d');
  await p.tap('#daily');await p.tap('#today');const seed=(await state()).seed;
  const sea=await p.locator('#sea').boundingBox();
  for(let zone=0;zone<3;zone++){
    await p.waitForFunction(z=>Rakko.info().phase==='swim'&&Rakko.info().zone===z,zone);
    const items=await p.evaluate(()=>Rakko.course().filter(o=>!['ruby','puff','jelly'].includes(o.kind)));
    let want=-1,photo=false,boost=0,clicks=0;
    const until=Date.now()+70000;
    while(Date.now()<until){
      const s=await state();
      if(s.phase!=='swim')break;
      if(s.time>2&&s.charge>=1&&s.time>boost){
       await p.tap('#dash');boost=s.time+2;continue
      }
      if(!photo&&s.time>5&&s.time<13){photo=true;await snap('sea'+zone);console.log('stats',zone,s.stats)}
      const next=items.find(o=>o.t>=s.time+.23);
      if(next&&next.id!==want){
       want=next.id;await p.touchscreen.tap(sea.x+sea.width*(.5+next.x*.3725),sea.y+sea.height*(.6-next.y*.2415));clicks++
      }
      await p.waitForTimeout(70)
    }
    const s=await state();console.log('end',zone,s.phase,s.hp,s.score,s.pearls,s.top,clicks,s.finish);
    await p.waitForTimeout(350);await snap('port'+zone);
    if(zone!==2){
      assert.equal(s.phase,'choose');
      const picks=await p.locator('.skill').evaluateAll(els=>els.map(e=>e.id));
      const pref=['pick2','pick5','pick0','pick3','pick1','pick4'].find(n=>picks.includes(n));
      await p.tap('#'+pref)
    }else assert.equal(s.finish,'clear')
  }
  const last=await state();assert.ok(last.score>0);console.log('coins',before,await balance(),'score',last.score);
  assert.ok((await balance())>before);
  await p.tap('#again');assert.equal((await state()).seed,seed);
  await p.tap('#pause');await p.tap('#quit');await p.tap('#style');await p.tap('#dye1');
  await p.reload({waitUntil:'domcontentloaded'});await p.waitForFunction(()=>window.Rakko?.info().hue===1);
  assert.equal(await p.evaluate(()=>JSON.parse(localStorage.rakko_save_v1).best),last.score);
  console.log('replay and scarf restored, errors',errors);assert.deepEqual(errors,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
