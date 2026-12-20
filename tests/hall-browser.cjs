// Serve the repository on 127.0.0.1:3032 and run with Playwright + Chromium.
// The browser uses an isolated offline guest. No credentials or save fixtures.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  const out=process.env.PW_PROOF;
  if(out)fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,
      isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
    p.setDefaultTimeout(90000);
    const errors=[];
    p.on("console",m=>{if(m.type()==="error")console.log(m.location().url)});
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error'||m.text().includes('Floor error'))errors.push(m.text().slice(0,200))});
    const snap=async name=>{if(out)await p.screenshot({path:out+'/'+name+'.png'})};
    await p.goto((process.env.PW_BASE||'http://127.0.0.1:3032/')+'arcade.html',{waitUntil:'domcontentloaded'});
    await p.tap('#gateOffline');
    await p.waitForFunction(()=>window.PWArcade3D?.active&&PWArcade3D.info().calls>0);
    assert.equal(await p.evaluate(()=>THREE.REVISION),'185');
    const measure=async name=>{
      const data=await p.evaluate(async()=>{
        const frame=()=>new Promise(f=>requestAnimationFrame(f));
        const sample=[];
        await frame();
        const start=performance.now();
        for(let i=0;i<8;i++){await frame();sample.push(PWArcade3D.info().calls);}
        const rate=8000/(performance.now()-start);
        return {rate,calls:sample,dpr:PWRenderStats.dpr,level:PWRenderStats.level,
          over:document.documentElement.scrollWidth-innerWidth,
          buttons:["#viewHall","#miniToggle","#mapToggle"].map(q=>{
            const r=document.querySelector(q).getBoundingClientRect();
            return [r.width,r.height];
          })};
      });
      console.log(name,JSON.stringify(data));
      assert.equal(data.over,0);
      for(const [w,h] of data.buttons)assert.ok(w>=44&&h>=44);
      assert.ok(data.calls.every(n=>n>0));
    };
    await measure('portrait');await snap('portrait');
    // The upper portion of the centre monitor is hundreds of world units
    // behind the cabinet when projected onto the ground instead of the mesh.
    const hit=await p.evaluate(()=>PWArcade3D.pick(195,330));
    console.log('monitor',hit);
    assert.equal(hit?.cabinet,'starrhythm');
    await p.touchscreen.tap(195,330);
    await p.waitForSelector('#panel.open');
    assert.equal(await p.textContent('#pTitle'),'スターリズム');
    await snap('machine');
    await p.tap('#panelClose');
    await p.waitForSelector('#panel.open',{state:'detached'});
    await p.setViewportSize({width:844,height:390});
    await measure('landscape');await snap('landscape');
    await p.tap('#viewHall');
    assert.equal(await p.evaluate(()=>localStorage.pw_hall_view),'wide');
    await measure('overview');
    await p.tap('#miniToggle');
    assert.ok(await p.isVisible('#mini'));
    await p.tap('#mapToggle');
    assert.ok(await p.isVisible('#glSearch'));
    assert.equal(await p.locator('.glRow .illustration').count(),26);
    for(const [width,height] of [[844,390],[320,568],[360,740],[375,812],[390,844],[393,852],[430,932],[1280,720]]){
      await p.setViewportSize({width,height});
      const dims=await p.evaluate(()=> {
        const read=s=>[...document.querySelectorAll(s)].reduce((n,e)=>Math.max(n,e.scrollWidth-e.clientWidth),0);
        const r=document.querySelector('.glRow .play').getBoundingClientRect();
        return {overflow:read('#mapBox,.mapHead,#topbar,#glTools,#glFilters,.glRow'),visible:r.bottom<=innerHeight,play:[r.width,r.height]};
      });
      console.log(width,dims);
      assert.equal(dims.overflow,0);
      assert.ok(dims.visible);
      if(width===390)await snap('games');
    }
    await p.fill('#glSearch','スターリズム');
    await p.waitForFunction(()=>document.querySelectorAll('.glRow').length===1);
    assert.equal(await p.locator('.glRow .illustration').count(),1);
    await p.fill('#glSearch','ラッコダイブ');await p.waitForFunction(()=>document.querySelectorAll('.glRow').length===1);
    await p.setViewportSize({width:390,height:844});await snap('list-rakko');
    await p.tap('.glRow .play');await p.waitForSelector('#sitBtn');await snap('seat-rakko');
    await p.tap('#sitBtn');await p.waitForURL(/rakko.html.*solo=1/);await p.waitForSelector('#begin');
    console.log('errors',errors);assert.deepEqual(errors,[]);
  } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
