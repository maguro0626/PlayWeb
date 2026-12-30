// Local-only guests. The on-floor stalls use Canvas 2D and the same wallet as the hall.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.PW_BASE||'http://127.0.0.1:3040/',out=process.env.PW_PROOF;
assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+\/$/);
if(out)fs.mkdirSync(out,{recursive:true});
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--disable-webgl']});
  try{
    for(const width of [390,844]){
      const p=await b.newPage({viewport:{width,height:width===390?844:390},deviceScaleFactor:2,hasTouch:true,isMobile:true,locale:'ja-JP',serviceWorkers:'block'});
      const errors=[];p.on('pageerror',e=>errors.push(e.message));
      await p.goto(base+'arcade.html',{waitUntil:'domcontentloaded'});
      await p.tap('#gateOffline');
      const open=id=>p.evaluate(id=>PWArcadeFun.open(id),id);
      const close=()=>p.tap('#funClose');
      const state=()=>p.evaluate(()=>JSON.parse(localStorage.pw_arcade_fun_v1));
      const coins=()=>p.evaluate(()=>PWArcadeGacha.wallet().coins);
      const tapCanvas=async selector=>{
        const c=p.locator(selector);
        await c.scrollIntoViewIfNeeded();
        const r=await c.boundingBox();await p.touchscreen.tap(r.x+r.width*.5,r.y+r.height*.33);
      };
      for(const id of ['mogura','shateki','pusher','roulette','janken','chest']){
        await open(id);
        if(id==='mogura'){
          await p.tap('#mgStart');
          await p.waitForFunction(()=>[...document.querySelectorAll('#mgGrid button')].some(b=>['🌟','🐹'].includes(b.textContent)));
          await p.evaluate(()=>[...document.querySelectorAll('#mgGrid button')].find(b=>['🌟','🐹'].includes(b.textContent)).click());
          assert(Number(await p.textContent('#mgScore'))>0);
        }else if(id==='shateki'){
          await p.tap('#shStart');await tapCanvas('#shCv');
          assert.equal(await p.textContent('#shShots'),'9');
        }else if(id==='pusher'){
          await tapCanvas('#puCv');assert.equal((await state()).pusherSpent,50);
        }else if(id==='roulette'){
          await p.tap('#roSpin');assert.equal((await state()).rouletteSpins,1);
        }else if(id==='janken'){
          await p.tap('.jkHand');await p.waitForTimeout(620);
        }else{
          await p.tap('#chOpen');assert((await state()).chestOpened);
        }
        await p.waitForTimeout(200);
        const sizes=await p.evaluate(()=>{
          const shell=document.querySelector('#funModal>.glass');
          for(const el of shell.querySelectorAll('button, canvas, #funTitle')){
            const r=el.getBoundingClientRect();
            if(r.width && !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))throw Error(el.id+' covered');
          }
          const rects=[...shell.querySelectorAll('button')].filter(b=>b.offsetWidth).map(b=>b.getBoundingClientRect());
          return [shell.scrollWidth-shell.clientWidth,shell.scrollHeight-shell.clientHeight,Math.min(...rects.map(r=>r.width)),Math.min(...rects.map(r=>r.height))].map(Math.round);
        });
        console.log(width,id,sizes);
        if(out)await p.screenshot({path:out+'/'+id+'-'+width+'.jpg',quality:91});
        if(process.env.PW_BASELINE!=='1')assert(sizes[0]<=1&&sizes[1]<=1&&sizes[2]>=44&&sizes[3]>=44);
        await close();
      }
      if(process.env.PW_BASELINE!=='1'){
        const paid=await coins();await open('chest');assert.equal(await p.locator('#chOpen').count(),0);assert.equal(await coins(),paid);await close();
        await open('janken');await p.tap('.jkHand');await close();await open('mogura');await p.waitForTimeout(600);await close();
        await open('roulette');await p.tap('#roSpin');await close();assert.equal((await state()).rouletteSpins,2);
        await open('roulette');await p.tap('#roSpin');await p.waitForTimeout(4400);
        assert(await p.isDisabled('#roSpin'));assert.equal((await state()).rouletteSpins,3);
        await close();
      }
      assert.deepEqual(errors,[]);await p.close();
    }
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
