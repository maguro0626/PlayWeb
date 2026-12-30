// Playback fixtures for state transitions that may fall between live captures.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.PW_BASE||'http://127.0.0.1:3040/',out=process.env.PW_PROOF;
assert.match(base,/^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/$/);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
   args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 if(out)fs.mkdirSync(out,{recursive:true});
 try{
  const errors=[];
  for(const id of ['minesweeper','snake','asmr','caring','blockzushi']){
   if(process.argv.length>2&&!process.argv.slice(2).includes(id))continue;
   const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,
     isMobile:true,hasTouch:true,serviceWorkers:'block',locale:'ja-JP'});
   p.setDefaultTimeout(120000);
   p.on('pageerror',e=>errors.push([id,e.message]));
   await p.addInitScript(id=>{
    if(['asmr','caring','blockzushi'].includes(id))localStorage.setItem('pw_view_'+id,'2d');
    if(id==='snake'){
      let queue=[],time=1;
      window.requestAnimationFrame=cb=>queue.push(cb);
      window.advance=()=>{
        const jobs=queue;queue=[];time+=33;
        for(const cb of jobs)cb(time);
      };
    }
   },id);
   await p.goto(base+id+'.html',{waitUntil:'load'});
   const snap=async label=>{if(out)await p.screenshot({path:out+'/'+label+'-'+p.viewportSize().width+'.jpg',quality:93})};
   if(id==='minesweeper'){
    await p.waitForFunction(()=>window.__ms3d?.ready);
    for(const width of [390,844]){
      await p.setViewportSize({width,height:width===390?844:390});
      await p.waitForTimeout(380);
      await p.tap('#boardScale');
      await p.waitForFunction(()=>__ms3d.state().zoom>1);
      const sizes=await p.evaluate(()=>{
        const at=__ms3d.tilePos;
        return [at(5,4).x-at(4,4).x,at(4,5).y-at(4,4).y,document.querySelector('.cell').offsetWidth];
      });
      console.log(id,width,sizes);
      assert(sizes.every(v=>v>=44));
      if(width===390){
        const pos=await p.evaluate(()=>__ms3d.tilePos(4,4));
        await p.touchscreen.tap(pos.x,pos.y);
        await p.waitForFunction(()=>__ms3d.state().opened>0);
      }
      await snap('large');
      await p.tap('#boardScale');
      await p.waitForFunction(()=>__ms3d.state().zoom===1);
      await snap('minesweeper');
    }
   }else if(id==='snake'){
    await p.waitForFunction(()=>window.__snake?.sn3d,null,{polling:200});
    await p.evaluate(()=>{advance();document.querySelector('#soloBtn').click();advance()});
    for(const width of [390,844]){
     await p.setViewportSize({width,height:width===390?844:390});
     await p.evaluate(()=>{advance();advance()});
     await snap('boost');
    }
    const result=await p.evaluate(()=>{
      const label=document.getElementById('boostLabel');
      __snake.player.mass=28;updateHUD();
      label.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:51}));
      const result=[label.textContent,__snake.joy.active];
      label.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:51}));
      return result;
    });
    assert.deepEqual(result,['加速 5.0秒',false]);
   }else if(id==='caring'){
     assert.deepEqual(await p.evaluate(()=>{
       const active=()=>{updateUI();return document.querySelector('.care-needed .a-lb')?.innerText||''};
       G.happy=0;G.hunger=4;
       const egg=active();
       G.stage='A';const play=active();
       G.isSleeping=true;const asleep=active();
       G.isSick=true;const medicine=active();
       G.isSleeping=false;G.isSick=false;G.hunger=1;
       return [egg,play,asleep,medicine,active()];
     }),['','あそぶ','','おくすり','ごはん']);
   }else if(id==='asmr'){
     assert.deepEqual(await p.evaluate(()=>{
       state.kp=249;updateHUD();
       const left=document.querySelector('.next .lk').textContent;
       state.kp+=50;updateHUD();
       return [left,state.unlocked.sand,document.querySelector('.next .lk').textContent];
     }),['あと 1pt',true,'あと 151pt']);
   }else if(id==='blockzushi'){
     assert(await p.evaluate(()=>{
       document.querySelector('#startBtn').click();
       const b=balls[0];b.x=b.r+1;b.vx=-3;b.vy=4;b.stuck=false;
       applyPU('magnet');
       const point=launchPoint(b,10);
       return b.stuck&&point.y===b.y-8&&point.x===b.r+5;
     }));
   }
   console.log(id,'passed');await p.close();
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
