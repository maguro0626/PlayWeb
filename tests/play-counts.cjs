// Local-only browser verification. PW_BASE=http://127.0.0.1:3033/ node tests/play-counts.cjs
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.env.PW_BASE || 'http://127.0.0.1:3033/';
const out=process.env.PW_PROOF;
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):\d+\/$/);
if(out)fs.mkdirSync(out,{recursive:true});
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
    args:['--disable-webgl','--disable-gpu','--disable-dev-shm-usage']});
  try{
    const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'ja-JP',
      isMobile:true,hasTouch:true,deviceScaleFactor:2,serviceWorkers:'block'});
    const errors=[];
    ctx.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    await ctx.route('**/*',route=>{
      const url=route.request().url();
      if(!url.startsWith(base))return route.abort();
      if(url.startsWith(base+'plays-fixture'))return route.fulfill({contentType:'text/html',body:
        '<!doctype html><script src="pw_plays.js"></script><script src="pw_session.js"></script>'});
      return route.continue();
    });
    await ctx.addInitScript(()=>{
      if (location.hostname!=='127.0.0.1' && location.hostname!=='localhost') return;
      localStorage.pw_view_tetris='2d';
      localStorage.pw_view_taiko='2d';
      localStorage.pw_view_starrhythm='2d';
      localStorage.pw_view_minesweeper='2d';
      if(location.pathname==='/plays-fixture'){
        // Simulate the server's start barrier without joining a real game.
        window.WebSocket=class{send(){} close(){}};
      }
    });
    const p=await ctx.newPage();
    p.setDefaultTimeout(20000);
    const go=path=>p.goto(base+path,{waitUntil:'domcontentloaded'});
    const shot=async name=>{if(out)await p.screenshot({path:out+'/'+name+'.jpg',quality:95})};
    const counts=()=>p.evaluate(async()=>Object.fromEntries((await PWPlays.read()).map(r=>[r.id,r.plays])));
    const waitFor=(id,n)=>p.waitForFunction(async([id,n])=>(await PWPlays.read(id))?.plays===n,[id,n]);
    await go('tetris.html?solo=1');
    assert.deepEqual(await counts(),{});
    await p.tap('#startBtn');
    await p.keyboard.press('ArrowLeft');
    await waitFor('tetris',1);
    await p.tap('#pauseBtn');await p.tap('#resumeBtn');
    assert.deepEqual(await counts(),{tetris:1});
    await p.reload();
    assert.deepEqual(await counts(),{tetris:1});
    await p.tap('#startBtn');
    await waitFor('tetris',2);
    await go('minesweeper.html?solo=1');
    await p.tap('#flagMode');
    await p.locator('#board .cell').first().tap();
    assert.deepEqual(await counts(),{tetris:2});
    await p.tap('#flagMode');
    await p.locator('#board .cell').nth(20).tap();
    await waitFor('minesweeper',1);
    await p.tap('#face');
    assert.deepEqual(await counts(),{tetris:2,minesweeper:1});

    await go('arcade.html?gate=1');
    await p.tap('#gateOffline');await p.tap('#settingsBtn');await p.tap('#openPlayStats');
    await p.waitForSelector('#playExport:enabled');
    assert.match(await p.innerText('#playSummary'),/3回.*2ゲーム/);
    assert.match(await p.innerText('#playRows li:first-child'),/テトリス[\s\S]*2 回/);
    assert.match(await p.innerText('#playRows li:nth-child(2)'),/マインスイーパ[\s\S]*1 回/);
    const ids=await p.evaluate(()=>[...new Set([
      ...PW_ARCADE_MACHINES.filter(m=>m.id!=='slot').map(m=>m.id),...PW_ARCADE_FUN_SPOTS.map(m=>m.id),
      ...PW_ARCADE_SLOT_UNITS.map(m=>'slot-'+m.model),'crane'
    ])]);
    for(const [width,height] of [[390,844],[844,390],[320,568],[568,320]]){
      await p.setViewportSize({width,height});
      await p.waitForTimeout(300);
      const metrics=await p.evaluate(()=>{
        const dialog=document.getElementById('playStats');
        const buttons=[...dialog.querySelectorAll('button')].map(b=>{
          const r=b.getBoundingClientRect();
          return [b.id,r.width,r.height,b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
        });
        return {buttons,overflow:dialog.scrollWidth-dialog.clientWidth};
      });
      console.log(width,metrics);
      assert.equal(metrics.overflow,0);
      for(const [id,w,h,hit] of metrics.buttons)assert(w>=44&&h>=44&&hit,id);
      await shot('plays'+width);
    }
    const [download]=await Promise.all([p.waitForEvent('download'),p.tap('#playExport')]);
    assert.equal(download.suggestedFilename(),'PlayWeb-plays.csv');
    const csv=fs.readFileSync(await download.path(),'utf8');
    const lines=csv.split('\r\n');
    assert.match(lines.shift(),/^\uFEFF"ゲームID","ゲーム名","プレイ回数"/);
    assert.match(lines[0],/^"tetris","テトリス","2","\d{4}-.*Z"$/);
    assert.match(lines[1],/^"minesweeper","マインスイーパ","1","\d{4}-.*Z"$/);
    assert.deepEqual(lines.map(s=>s.split('"')[1]).sort(),ids.sort());
    assert(lines.slice(2).every(s=>s.endsWith(',"0",""')));
    console.log('CSV',lines.length,'games');
    await p.tap('#playStatsClose');
    assert(!await p.isVisible('#playStats'));

    await go('plays-fixture?pw_room=test&pw_role=spectator');
    const session=async spectator=>p.evaluate(spectator=>{
      window.started=0;
      const api=PWSession.join({game:'uno',panel:false,onStart(){window.started++}});
      window.emit=msg=>api._ws.onmessage({data:JSON.stringify(msg)});
      emit({t:'welcome',seat:spectator?-1:0,phase:'waiting',round:1,spectator});
      PWPlays.start('uno');
    },spectator);
    const round=async n=>{
      const prev=await p.evaluate(n=>{
        const prev=window.started;
        emit({t:'start',round:n});
        return prev;
      },n);
      await p.waitForFunction(prev=>window.started>prev,prev);
    };
    await session(true);await round(1);
    assert.deepEqual(await counts(),{tetris:2,minesweeper:1});
    await go('plays-fixture?pw_room=test&pw_role=host');
    await session(false);
    assert.deepEqual(await counts(),{tetris:2,minesweeper:1});
    await round(1);await round(1);await round(2);
    await p.evaluate(()=>emit({t:'welcome',seat:0,phase:'playing',round:2,spectator:false,log:[{kind:'start'}]}));
    assert.deepEqual(await counts(),{tetris:2,minesweeper:1,uno:2});

    await go('plays-fixture?pw_room=test&pw_npc=test');
    await p.evaluate(()=>{PWPlays.once('reversi',1);PWPlays.once('reversi',1);PWPlays.once('reversi',2)});
    await waitFor('reversi',2);
    const other=await ctx.newPage();
    await other.goto(base+'plays-fixture');
    await Promise.all([p,other].map(tab=>tab.evaluate(()=>{
      for(let i=0;i<10;i++)PWPlays.start('jump');
    })));
    await waitFor('jump',20);
    assert.deepEqual(await counts(),{tetris:2,minesweeper:1,uno:2,reversi:2,jump:20});
    await p.setViewportSize({width:390,height:844});
    for(const id of ['taiko','starrhythm']){
      for(const auto of [true,false]){
        await go(id+'.html?solo=1');
        await p.waitForFunction(()=>!!(window.__taiko||window.__sr));
        await p.waitForTimeout(850);
        if(await p.isVisible('#dlCancelBtn'))await p.tap('#dlCancelBtn');
        if(auto)await p.evaluate(()=>window.__taiko?__taiko.v118.setAuto(true):__sr.setAuto(true));
        await p.tap('#startBtn');
        await p.waitForFunction(()=>(window.__taiko||window.__sr).state().playing);
        if(auto) assert.equal((await counts())[id],undefined,id+' autoplay excluded');
        else await waitFor(id,1);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('Play counts, first move, reload, CSV, spectator, reconnect, NPC, simultaneous tabs and autoplay passed.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
