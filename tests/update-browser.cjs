// Real service worker and HTTP cache. PW_OLD points to an optional previous checkout.
// A future version is served only on a private ephemeral loopback port.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const root=path.resolve(__dirname,'..'), out=process.env.PW_PROOF;
const version=fs.readFileSync(path.join(root,'sw.js'),'utf8').match(/game-platform-cache-v(\d+)/)[1];
const next=String(Number(version)+1);
const futureHTML=fs.readFileSync(path.join(root,'arcade.html'),'utf8').replaceAll('v'+version,'v'+next).replaceAll('?v='+version,'?v='+next);
const htmlDigest=require('node:crypto').createHash('sha256').update(futureHTML).digest('hex');
const mime={'.css':'text/css','.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8',
  '.png':'image/png','.webp':'image/webp','.json':'application/json'};
let fixture='current';
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const file=url.pathname.replace(/^\/PlayWeb\//,'');
  const dir=fixture==='old' ? path.resolve(process.env.PW_OLD) : root;
  const target=path.resolve(dir,file);
  if(!target.startsWith(dir+'/')||file.startsWith('.')){res.writeHead(404);return res.end()}
  if(fixture==='error' && file==='sw.js'){res.writeHead(503);return res.end()}
  fs.readFile(target,(err,b)=>{
    if(err){res.writeHead(404);return res.end()}
    if(fixture==='next'&&file==='arcade.html')b=futureHTML;
    if(fixture==='next'&&file==='sw.js')b=b.toString()
      .replace('game-platform-cache-v'+version,'game-platform-cache-v'+next)
      .replace(/\["arcade.html",\d+,"[a-f0-9]+"\]/,JSON.stringify(['arcade.html',Buffer.byteLength(futureHTML),htmlDigest]));
    res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
    res.setHeader('Cache-Control',file==='sw.js'?'no-cache':'max-age=600');
    res.end(b);
  });
});
(async()=>{
  if(out)fs.mkdirSync(out,{recursive:true});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port+'/PlayWeb/arcade.html';
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,
      isMobile:true,hasTouch:true,locale:'ja-JP'});
    p.setDefaultTimeout(120000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{
      if(m.type()!=='error')return;
      if(fixture==='error'&&m.location().url.includes('sw.js?check='))return;
      errors.push([m.location().url,m.text().slice(0,120)]);
    });
    const snap=async id=>{if(out)await p.screenshot({path:path.join(out,id+'.png')})};
    const goto=url=>p.goto(url,{waitUntil:'domcontentloaded'});
    const ready=()=>p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const status=text=>p.waitForFunction(t=>document.getElementById('gateUpdateText')?.textContent===t,text);
    const check=async text=>{await p.tap('#gateUpdate');await status(text);assert(await p.isEnabled('#gateUpdate'));console.log(text)};
    if(process.env.PW_OLD){
      fixture='old';await goto(base);await ready();
      assert.notEqual(await p.locator('#gateVersion').allTextContents().then(a=>a[0]),'v'+version);
      await p.evaluate(async()=>{await caches.open('other-app');localStorage.pw_arcade_mode='offline'});
      console.log('old',await p.evaluate(()=>caches.keys()));
      fixture='current';
    }
    await goto(base+'?v='+version);
    await ready();
    // A clean context has no previous mode. Supply the same saved preference
    // as the old-install fixture before testing the next update.
    if(!process.env.PW_OLD)await p.evaluate(()=>localStorage.pw_arcade_mode='offline');
    await check('最新です');
    const cache=await p.evaluate(async()=>{
      const keys=await caches.keys();
      const core=await caches.open(keys.find(k=>k.startsWith('game-platform-cache-')));
      const doc=await (await core.match('arcade.html')).text();
      for(const path of ['plaza.html','pw_plaza.js','pw_ridge.js','pw_traveller.js','lib/plaza.jpg','lib/arcade-gate.webp','lib/daylight.hdr','lib/grassland.jpg','lib/grassland-normal.jpg','lib/granite_tile_diff_1k.jpg','lib/cherry.jpg','lib/three185/examples/jsm/loaders/HDRLoader.js']){
        if(!(await core.match(path))?.ok)throw Error('Missing cached asset '+path);
      }
      return [keys,doc.match(/id="gateVersion">(v\d+)/)?.[1],(await core.keys()).length];
    });
    console.log('installed',cache);assert.equal(cache[1],'v'+version);
    if(process.env.PW_OLD)assert(cache[0].includes('other-app'));
    await snap('latest');
    await goto(base);await p.waitForSelector('#gateUpdate');
    await p.waitForTimeout(600);
    for(const [width,height] of [[390,844],[320,568],[360,740],[375,812],[393,852],[430,932],
      [844,390],[667,375],[568,320],[1280,720]]){
      await p.setViewportSize({width,height});
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const dims=await p.evaluate(()=>{
        const rects=['gateUpdate','gateOnline','gateOffline','gateDownload','toPlaza'].map(id=>document.getElementById(id).getBoundingClientRect());
        const over=Math.max(...[...document.querySelectorAll('#modeGate,.gateCard,.gateBtn,#gateUpdate,#gateDownload,#toPlaza,.gateTools,.gateTx')].map(e=>e.scrollWidth-e.clientWidth));
        const card=document.querySelector('.gateTitle').getBoundingClientRect();
        return {over,buttons:rects.map(r=>[r.width,r.height]),
          visible:rects.every(r=>r.top>=46&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth),
          clear:rects.every(r=>r.bottom<=card.top||r.top>=card.bottom||r.right<=card.left||r.left>=card.right),
          atCentre:rects.map(r=>document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('a,button')?.id)};
      });
      console.log(width,JSON.stringify(dims));await snap('gate-'+width);
      assert.equal(dims.over,0);assert(dims.visible&&dims.clear&&dims.buttons.every(([w,h])=>w>=44&&h>=44));
      assert.deepEqual(dims.atCentre,['gateUpdate','gateOnline','gateOffline','gateDownload','toPlaza']);
    }
    await p.setViewportSize({width:390,height:844});
    fixture='error';await check('確認失敗・再試行');await snap('unavailable');
    fixture='current';
    await p.context().setOffline(true);
    await goto(base+'?v='+version);
    await check('通信できません');await snap('offline');
    await p.tap('#toPlaza');
    await p.waitForFunction(()=>window.PWPlaza?.stats.calls>0,null,{timeout:120000});
    console.log('offline plaza',await p.evaluate(()=>PWPlaza.stats.calls));
    await p.tap('#back');await p.waitForSelector('#gateUpdate');
    await p.context().setOffline(false);await check('最新です');
    fixture='next';
    await p.tap('#gateUpdate');
    await p.waitForURL(base+'?gate=1&v='+next,{waitUntil:'domcontentloaded'});
    assert.equal(await p.textContent('#gateVersion'),'v'+next);
    console.log('upgrade fixture',await p.evaluate(()=>caches.keys()));
    assert.equal(await p.evaluate(()=>localStorage.pw_arcade_mode),'offline');
    await p.context().setOffline(true);
    await p.tap('#gateOffline');
    await p.waitForFunction(()=>window.PWArcade3D?.active&&PWArcade3D.info().calls>0);
    const info=await p.evaluate(()=>[net.mode(),Object.values(others).filter(a=>a.npc).length,THREE.REVISION]);
    console.log('offline',info);assert.deepEqual(info,['local',3,'185']);
    await p.context().setOffline(false);
    await p.waitForFunction(()=>!!PWArcadeSound.nowPlaying());
    console.log('audio resumed',await p.evaluate(()=>PWArcadeSound.nowPlaying().id));
    await p.tap('#settingsBtn');
    await p.tap('#setTraveller');
    assert.equal(await p.getAttribute('#setTraveller','aria-pressed'),'true');
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await p.tap('#setTraveller');
    assert.equal(await p.getAttribute('#setTraveller','aria-pressed'),'false');
    await p.tap('#updateBtn');
    await p.waitForFunction(()=>document.querySelector('#updateBtn').textContent.includes('最新です'));
    console.log('settings',await p.textContent('#versionLabel'),await p.locator('#updateBtn').boundingBox());
    console.log('errors',errors);assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>server.close());
