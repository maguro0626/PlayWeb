// Run against the local static server and a separate local wrangler dev on port 8788.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.PW_URL||'http://127.0.0.1:3035/', out=process.env.PW_PROOF||require('node:os').tmpdir();
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
  const errors=[];
  try{
    for(const id of (process.argv.length>2?process.argv.slice(2):['frostline-field','fallgunner','reversi','arcade','tetris'])){
      const p=await b.newPage({viewport:{width:320,height:568},isMobile:true,hasTouch:true,deviceScaleFactor:2,serviceWorkers:'block',locale:'ja-JP'});
      p.setDefaultTimeout(50000);
      p.on('pageerror',e=>{console.log('ERROR',e.message);errors.push(e.message)});
      const shot=name=>p.screenshot({path:out+'/'+name+'.png'});
      await p.addInitScript(()=>{
        Object.defineProperty(window,'PW_ARCADE_WORKER_URL',{get:()=> 'ws://127.0.0.1:8788',set:()=>{}});
        for(const id of ['reversi','tetris','arcade']) localStorage.setItem('pw_view_'+id,'2d');
        localStorage.setItem('pw_hall_quality','economy');
      });
      if(id==='frostline-field')await p.clock.install();
      await p.goto(base+id+'.html',{waitUntil:'domcontentloaded'});
      if(id==='frostline-field'){
        await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now()+1800)));
        const progress=()=>p.evaluate(()=>{document.getElementById('save').click();return JSON.parse(localStorage.frostline_field_v2)});
        const go=async(x,y)=>{
          const old=await progress();
          for(const [diff,a,c] of [[x-old.x,'ArrowRight','ArrowLeft'],[y-old.y,'ArrowDown','ArrowUp']]){
            const key=diff>0?a:c;
            await p.keyboard.down(key);
            await p.clock.runFor(Math.round(Math.abs(diff)*1000/145));
            await p.keyboard.up(key);
          }
          await p.keyboard.press('e');await p.clock.runFor(80);
        };
        await go(270,104);assert.equal((await progress()).wood,3);
        await p.reload({waitUntil:'domcontentloaded'});await p.keyboard.press('e');
        assert.equal((await progress()).wood,3);
        await go(448,278);assert.ok((await progress()).fueled);
        await go(600,232);await go(735,374);await go(735,470);await go(838,282);
        const v=await progress();console.log('return',v.collected,v.x,v.y,v.elapsed);assert.ok(v.done);
        await p.clock.runFor(1950);await shot('rescue');
        await p.reload({waitUntil:'domcontentloaded'});assert.ok((await progress()).done);
      }
      if(id==='fallgunner'){
        await p.tap('#dailyBtn');await p.waitForTimeout(620);
        const terrain=()=>p.evaluate(()=>[runSeed,rows.slice(0,6).map(r=>r.segs),dailyKey]);
        const original=await terrain();assert.match(original[2],/^\d{8}$/);await shot('daily');
        await p.keyboard.down('ArrowRight');await p.waitForTimeout(200);await p.keyboard.up('ArrowRight');
        // Exercise the normal result path without relying on a random collision time.
        await p.evaluate(()=>{startDeath();});await p.tap('#retryBtn');
        assert.deepEqual(await terrain(),original);
        console.log('daily',original[0],original[2]);
      }
      if(id==='reversi'){
        const cell=p.locator('#board .hint.on').first().locator('..');
        await cell.waitFor();const n=()=>p.locator('#board .disc.show:not(.ghost)').count();
        await cell.tap();assert.equal(await n(),4);
        const text=await p.locator('#statusMsg').innerText();
        console.log('preview',text);assert.match(text,/相手の候補/);
        await shot('reversi-preview');await cell.tap();await p.waitForTimeout(500);assert.ok(await n()>4);
      }
      if(id==='arcade'){
        let count=0;
        p.on('websocket',w=>{if(w.url().includes(':8788'))count++});
        await p.evaluate(async()=>{
          window.testFloor=PWArcadeNet.create(PW_ARCADE_MACHINES);
          await testFloor.connect({mode:'ws',name:'check'});
        });
        for(let i=1;i<=3;i++){
          await p.waitForFunction(()=>testFloor.live());
          assert.equal(count,i);
          await p.evaluate(()=>{
            window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
            window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
          });
        }
        await p.waitForFunction(()=>testFloor.live());assert.equal(count,4);
        await p.evaluate(()=>testFloor.disconnect());
        console.log('floor socket connections',count);
      }
      if(id==='tetris'){
        await p.tap('#vsBtn');await p.waitForSelector('#pwLoginNotice',{state:'visible'});await shot('guest');
      }
      console.log('PASS',id);await p.close();
    }
    assert.deepEqual(errors,[]);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
