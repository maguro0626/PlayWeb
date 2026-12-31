// Guest-only, local regression for the song picker and the transition into play.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.env.PW_BASE||'http://127.0.0.1:3033/', out=process.env.PW_PROOF;
assert.match(base,/^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/$/);
if(out) fs.mkdirSync(out,{recursive:true});

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
  try {
    const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
    const errors=[], issues=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    await p.routeWebSocket(/.*/,s=>s.close());
    const snap=async name=>{if(out) await p.screenshot({path:out+'/'+name+'.jpg',quality:94});};
    p.setDefaultTimeout(30000);
    await p.goto(base+'taiko.html?solo=1',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>!!window.__taiko);
    await p.evaluate(()=>{
      window.audioErrorToasts=[];
      const toast=document.getElementById('toast');
      new MutationObserver(()=>{
        if(toast.textContent.includes('音源を読み込めませんでした'))audioErrorToasts.push(toast.textContent);
      }).observe(toast,{childList:true});
    });
    await p.waitForTimeout(860);
    if(await p.isVisible('#dlCancelBtn')) await p.tap('#dlCancelBtn');
    await p.waitForTimeout(450);

    const expectSong=async(id,diff='normal')=>{
      await p.waitForTimeout(250);
      const state=await p.evaluate(()=>{
        const active=[...document.querySelectorAll('#songList .songTile.on')];
        const song=active[0]?.dataset.song;
        return {
          selected:active.map(t=>t.dataset.song),
          detail:document.getElementById('songDetail').dataset.track,
          title:document.querySelector('#songDetail .sdTtl')?.textContent===window.__PW_TAIKO_SONGS__.find(s=>s.id===song)?.title,
          diff:document.querySelector('#diffSeg button.on')?.dataset.d
        };
      });
      assert.deepEqual(state,{selected:[id],detail:id,title:true,diff});
    };
    const checkTargets=async selector=>{
      const bad=await p.evaluate(selector=>selector.split(',').flatMap(query=>{
        const targets=[...document.querySelectorAll(query)];
        if(!targets.length) return [[innerWidth,query,'missing']];
        return targets.flatMap(el=>{
          const r=el.getBoundingClientRect();
          const center=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          if(r.width>=43.95&&r.height>=43.95&&r.top>=-1&&r.left>=-1&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1&&el.contains(center)) return [];
          return [[innerWidth,el.id||el.textContent,r.width,r.height,r.x,r.y,center?.id||center?.className]];
        });
      }),selector);
      if(bad.length) console.log('Target issues',bad);
      issues.push(...bad);
    };
    for(const [width,height] of [[844,390],[320,568],[568,320],[768,900],[1280,720],[390,844]]){
      await p.setViewportSize({width,height});
      await expectSong('amenoshita');
      await checkTargets('#pickCat,#musicTools,#muteBtn,#pickFilter,#genreTabs button,#songList .songTile.on,#pickNext,#pickPrev,#diffSeg button,#favBtn,#startBtn,#optBtn');
      await snap('menu'+width);
    }
    await p.tap('#pickNext');
    await expectSong('volatile');
    await p.tap('#pickPrev');
    await expectSong('amenoshita');
    await p.keyboard.press('ArrowRight');
    await expectSong('volatile');
    await p.keyboard.press('ArrowLeft');
    await expectSong('amenoshita');
    await p.tap('.songTile[data-song=volatile]');
    await expectSong('volatile');

    // Chromium's native touch pipeline includes pointer capture and synthetic clicks.
    const cdp=await p.context().newCDPSession(p);
    const swipe=async dx=>{
      const {x,y}=await p.evaluate(()=>{
        const box=document.querySelector('#songList .songTile.on').getBoundingClientRect();
        return {x:box.x+box.width/2,y:box.y+box.height/2};
      });
      for(let i=0;i<=5;i++){
        await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:x+dx*i/5,y}]});
      }
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    };
    await swipe(-96);
    await expectSong('industrial');
    await swipe(96);
    await expectSong('volatile');
    await p.tap('#pickPrev');
    await expectSong('amenoshita');
    await p.tap('#genreTabs [data-g=ロック]');
    await expectSong('volatile');
    await snap('genre');
    await p.tap('#favBtn');
    await p.tap('#pickFilter');
    await p.waitForSelector('#pickFilters[open]');
    await checkTargets('#pickFilters button');
    await snap('filters');
    await p.keyboard.press('ArrowRight');
    await expectSong('volatile');
    await p.tap('#filterChips [data-f=fav]');
    assert.equal(await p.isVisible('#pickFilters'),false);
    assert.equal(await p.locator('#songList .songTile').count(),1);
    await expectSong('volatile');
    await p.tap('#favBtn');
    await p.waitForSelector('#pickReset');
    assert.equal(await p.locator('.songTile').count(),0);
    assert(await p.isDisabled('#startBtn'));
    await checkTargets('#pickReset');
    await snap('empty');
    await p.tap('#pickReset');
    assert.equal(await p.getAttribute('#genreTabs .on','data-g'),'すべて');
    assert.equal(await p.getAttribute('#filterChips .on','data-f'),'all');
    await expectSong('volatile');
    await p.tap('#pickCat');
    await p.tap('#mascotModal [data-skin=orange]');
    await p.tap('#mascotClose');
    await p.waitForSelector('#pickCat svg [fill="#f7b26a"]');
    await p.tap('#optBtn');
    await p.waitForSelector('#optSheet.open');
    await p.keyboard.press('ArrowRight');
    await expectSong('volatile');
    await p.tap('#optClose');
    await p.tap('#diffSeg button[data-d=easy]');
    await p.setViewportSize({width:844,height:390});
    await expectSong('volatile','easy');
    await snap('selected');
    await p.tap('#startBtn');
    await p.waitForFunction(()=>__taiko.state().playing&&__taiko.realInfo().started);
    const {song,diff}=await p.evaluate(()=>__taiko.state());
    assert.deepEqual({song,diff},{song:'volatile',diff:'easy'});
    assert(await p.locator('#mascotStage svg [fill="#f7b26a"]').count()>0);
    await snap('play');
    assert.deepEqual(await p.evaluate(()=>audioErrorToasts),[]);
    assert.deepEqual(errors,[]);
    assert.deepEqual(issues,[]);
    console.log('Song selection, swipe, keyboard, filters, rotation, costume and start passed.');
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
