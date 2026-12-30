// Play a paid round in an ephemeral guest profile only.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.PW_BASE||'http://127.0.0.1:3040/',out=process.env.PW_PROOF,flat=!!process.env.PW_FLAT;
assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+\/$/);
if(out)fs.mkdirSync(out,{recursive:true});
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:[flat?'--disable-webgl':'--enable-unsafe-swiftshader']});
  try{
    const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true,locale:'ja-JP',serviceWorkers:'block'});
    p.setDefaultTimeout(100000);
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.goto(base+'arcade.html',{waitUntil:'domcontentloaded'});
    await p.tap('#gateOffline');
    await p.waitForFunction(()=>!!window.THREE);
    await p.evaluate(()=>PWCraneDebug.openCrane());
    if(!flat)await p.waitForFunction(()=>crane3.ready);
    await p.tap('#craneRight');
    for(const width of [390,844]){
      if(width===844)await p.setViewportSize({width,height:390});
      await p.waitForTimeout(440);
      const data=await p.evaluate(()=>{
        const buttons=[...document.querySelectorAll('#craneModal button')].map(b=>{
          const r=b.getBoundingClientRect();
          return [b.id,Math.round(r.width),Math.round(r.height),b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
        });
        return {buttons,draws:crane3.renderer?.info.render.calls,ready:crane3.ready};
      });
      console.log(width,JSON.stringify(data));
      if(out){
        fs.writeFileSync(out+'/crane-'+width+'.json',JSON.stringify(data));
        await p.screenshot({path:out+'/crane-'+width+'.jpg',quality:91});
      }
      if(!process.env.PW_BASELINE)assert(data.buttons.every(([,w,h,hit])=>hit&&w>=44&&h>=44));
    }
    if(!process.env.PW_BASELINE){
      const before=await p.evaluate(()=>PWArcadeGacha.wallet().coins);
      await p.tap('#craneDrop');
      assert.equal(await p.evaluate(()=>PWArcadeGacha.wallet().coins),before-500);
      await p.waitForFunction(()=>crane3.state==='grab');
      await p.evaluate(()=>PWCraneDebug.closeCrane());
      await p.waitForTimeout(650);await p.evaluate(()=>PWCraneDebug.openCrane());
      await p.waitForFunction(()=>crane3.state==='idle');
      await p.tap('#craneClose');
      assert.deepEqual(errors,[]);console.log('round complete');
    }
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
