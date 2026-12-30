// Exercise the 2D floor as well as the 3D tour in hall-browser.cjs.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.PW_BASE||'http://127.0.0.1:3040/';
assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+\/$/);
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
    args:['--disable-webgl','--disable-gpu']});
  try{
    const page=await browser.newPage({viewport:{width:320,height:568},deviceScaleFactor:2,
      locale:'ja-JP',serviceWorkers:'block',isMobile:true,hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      localStorage.pw_arcade_favs='{';
      localStorage.pw_arcade_recent=JSON.stringify(['tetris','shogi','tetris','removed']);
    });
    await page.goto(base+'arcade.html',{waitUntil:'domcontentloaded'});
    const shot=async tag=>{
      if(process.env.PW_PROOF)await page.screenshot({path:process.env.PW_PROOF+'/'+tag+'.jpg',quality:92});
    };
    await page.waitForSelector('#gateOffline');
    await page.waitForTimeout(650);
    await shot('gate320');
    await page.tap('#pwTabAccount');
    assert.equal(await page.getAttribute('#pwTabAccount','aria-expanded'),'true');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'pwDrawerClose');
    await page.keyboard.press('Escape');
    assert.equal(await page.getAttribute('#pwTabAccount','aria-expanded'),'false');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'pwTabAccount');
    await page.tap('#gateOffline');
    assert(await page.evaluate(()=>PW_ARCADE_MACHINES.every(m=>!!PW_MACHINE_GUIDES[m.id]?.[0])));
    await page.evaluate(()=>{
      const fire=(type,x)=>cv.dispatchEvent(new PointerEvent(type,{pointerId:12,clientX:x,clientY:242}));
      fire('pointerdown',150);fire('pointermove',202);fire('pointermove',150);
      if(tapStart)throw Error('Drag treated as tap');
      fire('pointerup',150);
      fire('pointerdown',150);fire('pointercancel',150);
      if(joy.active||tapStart)throw Error('Stuck joystick');
    });
    await page.tap('#mapToggle');
    const games=()=>page.locator('.glRow .tt').allTextContents();
    assert.equal((await games()).length,27);
    await page.tap('[data-f=recent]');
    assert.deepEqual(await games(),['テトリス','将棋']);
    await page.tap('[data-f=all]');
    await page.fill('#glSearch','りばーし');
    assert.deepEqual(await games(),['オセロ']);
    await page.tap('.glRow .fav');
    await page.fill('#glSearch','');
    await page.tap('[data-f=fav]');
    assert.deepEqual(await games(),['オセロ']);
    await page.fill('#glSearch','存在しないゲーム');
    await page.tap('#glReset');
    assert.equal(await page.inputValue('#glSearch'),'');
    assert.equal(await page.getAttribute('[data-f=all]','aria-pressed'),'true');
    assert.equal((await games()).length,27);
    // Scrolling must leave the search field in place. Typing resets only the results.
    const top=async()=>page.locator('#glSearch').evaluate(e=>e.getBoundingClientRect().top);
    const initial=await top();
    assert(await page.locator('#gameList').evaluate(e=>{e.scrollTop=300;return e.scrollTop>0}));
    assert.equal(await top(),initial);
    await page.fill('#glSearch',' ｽﾀｰ ﾘｽﾞﾑ ');
    assert.equal(await page.locator('#gameList').evaluate(e=>e.scrollTop),0);
    assert.equal(await top(),initial);
    assert.deepEqual(await games(),['スターリズム']);
    await page.locator('.glRow .detail').press('Enter');
    await page.waitForSelector('#panel.open');
    assert.match(await page.textContent('#pGuide'),/判定/);
    for(const [width,height] of [[320,568],[568,320],[844,390],[390,844]]){
      await page.setViewportSize({width,height});
      await page.waitForTimeout(400);
      const layout=await page.evaluate(()=>{
        const rect=s=>document.querySelector(s).getBoundingClientRect();
        const buttons=['#sitBtn','#recruitBtn','#specBtn','#panelClose'].map(id=>{
          const {x,y,width:w,height:h}=rect(id);
          return [id,Math.round(w),Math.round(h),document.querySelector(id).contains(document.elementFromPoint(x+w/2,y+h/2))];
        });
        return {buttons,guideAboveActions:rect('#pGuide').bottom<=rect('#sitBtn').top};
      });
      console.log(width,JSON.stringify(layout));
      assert(layout.guideAboveActions&&layout.buttons.every(([,w,h,hit])=>hit&&w>=44&&h>=44));
      await shot('seat'+width);
    }
    assert.equal(await page.evaluate(()=>document.activeElement.id),'panelClose');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#panel.open',{state:'detached'});
    assert.equal(await page.evaluate(()=>document.activeElement.id),'mapToggle');
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
