// Run with Chromium, Playwright and the local PlayWeb checkout at port 3032.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
const dir=process.env.PW_PROOF;
if(dir)fs.mkdirSync(dir,{recursive:true});
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 try {
  const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ja-JP',deviceScaleFactor:2,serviceWorkers:'block'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error'||/Avatar preview|THREE.Color:|Floor error/.test(m.text()))errors.push(m.text())});
  p.setDefaultTimeout(60000);
  const snap=async n=>{if(dir)await p.screenshot({path:dir+'/'+n+'.jpg',quality:94,scale:'css'})};
  await p.goto('http://127.0.0.1:3032/arcade.html',{waitUntil:'domcontentloaded'});
  await p.tap('#gateOffline');
  await p.waitForFunction(()=>window.PWArcade3D?.active);
  await p.tap('#dressBtn');
  await p.waitForSelector('#dressPreview.model');
  const done=()=>p.waitForFunction(()=>!previewPending);
  const tap=async q=>{await p.tap(q);await done()};
  const save=()=>p.evaluate(()=>localStorage.pw_arcade_avatar);
  const initial=await save();
  const seen=new Set();
  for(const pose of [0,1,2]){
    await tap('[data-pose="'+pose+'"]');
    assert.equal(await p.getAttribute('[data-pose="'+pose+'"]','aria-pressed'),'true');
    const pixels=await p.evaluate(()=>dressCanvas.toDataURL());
    assert(!seen.has(pixels));seen.add(pixels);
    if(dir)fs.writeFileSync(dir+'/pose'+pose+'.png',Buffer.from(pixels.split(',')[1],'base64'));
    await snap('pose'+pose);
  }
  await tap('#turnLeft');await tap('#dressZoom');await snap('portrait');await tap('#dressZoom');await tap('#turnRight');
  assert.equal(await save(),initial);
  await tap('#styleRow button:nth-child(8)');
  await tap('#hairRow button:nth-child(5)');
  await tap('#bodyRow button:nth-child(8)');
  await tap('[data-pose="1"]');
  const avatar=JSON.parse(await save());assert.deepEqual([avatar.hair,avatar.body,avatar.style],[4,7,7]);
  for(const [width,height] of [[390,844],[320,568],[360,740],[375,812],[393,852],[430,932],[568,320],[844,390],[1280,720]]){
    await p.setViewportSize({width,height});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const sizes=await p.evaluate(()=>{
      const panel=document.getElementById('dressPop'),items=document.getElementById('dressItems');
      const box=e=>e.getBoundingClientRect(),r=box(panel),c=box(dressCanvas),area=box(items);
      const buttons=[...panel.querySelectorAll('button')];
      items.scrollTop=items.scrollHeight;
      const fixed=box(dressCanvas).top===c.top;
      items.scrollTop=0;
      return {min:Math.min(...buttons.map(e=>Math.min(box(e).width,box(e).height))),
        overflow:Math.max(items.scrollWidth-items.clientWidth,document.documentElement.scrollWidth-innerWidth,r.right-innerWidth,r.bottom-innerHeight,-r.left,-r.top),
        preview:[c.width,c.height],list:area.height,fixed,
        clipped:buttons.filter(e=>e.scrollWidth>e.clientWidth+2||e.scrollHeight>e.clientHeight+2).map(e=>e.innerText)};
    });
    console.log(width,JSON.stringify(sizes));
    await snap('screen-'+width);
    assert(sizes.min>=24&&sizes.overflow<1&&sizes.list>60&&sizes.preview[1]>110&&sizes.fixed);
    assert.deepEqual(sizes.clipped,[]);
  }
  await p.tap('#dressClose');await p.waitForTimeout(600);
  const pose=await p.evaluate(()=>[me.x,me.y]);
  await p.keyboard.down('ArrowRight');await p.waitForTimeout(1200);await p.keyboard.up('ArrowRight');
  await p.waitForTimeout(650);
  const next=await p.evaluate(()=>[me.x,me.y]);
  console.log('walking',pose,next);assert.notDeepEqual(pose,next);
  await snap('return');
  console.log('errors',errors);assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
