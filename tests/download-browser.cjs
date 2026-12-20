// Uses a real loopback HTTP server, service worker and persistent browser CacheStorage.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const root=path.resolve(__dirname,'..'),out=process.env.PW_PROOF;
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.png':'image/png','.mp3':'audio/mpeg','.webp':'image/webp','.json':'application/json','.css':'text/css'};
const requests=[];
let delay=85;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost'),file=decodeURIComponent(url.pathname.replace(/^\/PlayWeb\//,''));
 const target=path.resolve(root,file);
 if(!target.startsWith(root+'/')||file.startsWith('.')){res.writeHead(404);return res.end()}
 fs.readFile(target,(err,b)=>{
  if(err){res.writeHead(404);return res.end()}
  requests.push(file);
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');
  res.setHeader('Cache-Control',file==='sw.js'?'no-cache':'max-age=600');
  setTimeout(()=>res.end(b),file.startsWith('audio/')?delay:0);
 });
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 try{
 const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP'});
 p.setDefaultTimeout(90000);
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,160))});
 if(out)fs.mkdirSync(out,{recursive:true});
 const snap=async id=>{if(out)await p.screenshot({path:path.join(out,id+'.png')})};
 const go=()=>p.goto('http://127.0.0.1:'+server.address().port+'/PlayWeb/arcade.html',{waitUntil:'domcontentloaded'});
 const status=t=>p.waitForFunction(t=>document.getElementById('packStatus').textContent===t,t);
 const read=()=>p.evaluate(()=>['packPct','packBytes','packRate','packRemaining','packAction'].map(id=>document.getElementById(id).textContent));
 await go();await p.tap('#gateDownload');await status('ダウンロードの準備完了');
 console.log('first',await read());
 for(const [width,height] of [[320,568],[360,740],[375,812],[393,852],[430,932],[568,320],[844,390],[1280,720],[390,844]]){
  await p.setViewportSize({width,height});
  const data=await p.evaluate(()=>{
   const nodes=[...document.querySelectorAll('#packDialog,#packChoice button,#packAction,.packStats')];
   const r=document.querySelector('#packAction').getBoundingClientRect();
   return [Math.max(...nodes.map(n=>n.scrollWidth-n.clientWidth)),r.height,r.bottom<=innerHeight,document.querySelector('#packDialog').scrollHeight-document.querySelector('#packDialog').clientHeight];
  });
  console.log(width,data);assert.equal(data[0],0);assert(data[1]>=44);
  if([320,390,844].includes(width))await snap('download-'+width);
 }
 await p.tap('[data-pack="2"]');
 await p.tap('#packAction');
 await p.waitForFunction(()=>document.querySelector('#packRate').textContent.includes('MB/s'));
 console.log('downloading',await read());await snap('speed');
 await p.tap('#packAction');await status('一時停止中');await snap('pause');
 const keys=()=>p.evaluate(async()=> (await (await caches.open('playweb-content-v1')).keys()).map(r=>new URL(r.url).pathname.slice(9)));
 const have=await keys();console.log('paused',have.length,await read());assert(have.length>0);
 requests.length=0;delay=0;
 await p.reload({waitUntil:'domcontentloaded'});await p.tap('#gateDownload');
 await p.waitForFunction(()=>!document.querySelector('#packAction').disabled);
 await p.tap('[data-pack="2"]');await p.tap('#packAction');
 await status('保存完了');
 const again=requests.filter(f=>have.includes(f));
 console.log('complete',await read(),'redownloaded',again.length);
 assert.equal(again.length,0);await snap('saved');
 const count=await p.evaluate(async()=>[...(await caches.keys())].reduce(async (n,k)=>(await n)+(await (await caches.open(k)).keys()).length,Promise.resolve(0)));
 console.log('stored',count);
 assert(count>350);
 requests.length=0;
 await p.tap('#packClose');await go();await p.waitForFunction(()=>window.PWArcade3D?.active);
 await p.context().setOffline(true);await go();await p.waitForFunction(()=>window.PWArcade3D?.active);
 const proof=await p.evaluate(async()=>{
  const data=[];
  for(const path of ['./','arcade.html?mode=offline','starrhythm.html?from=arcade','taiko_main.js','survivors_main2.js?v=251','audio/parts/nyaan.p00.js','otome_images/CG_kaito_01.png','lib/three185/three.module.min.js']){
   const r=await fetch(path);data.push([path,r.status,(await r.arrayBuffer()).byteLength]);
  }
  const sound=await fetch('otome_sounds/title_theme.mp3',{headers:{Range:'bytes=100-299'}});
  return [data,sound.status,(await sound.arrayBuffer()).byteLength];
 });
 console.log('offline',proof);
 assert(proof[0].every(([,s,n])=>s===200&&n>100));assert.equal(proof[1],206);assert.equal(proof[2],200);
 // A fresh navigation must not rely on the login scripts being in the HTTP cache.
 const sdk=()=>p.evaluate(()=>[PWAccount.sdkState(),PWAccount.gateState(),document.querySelectorAll('script[src*="gstatic.com/firebasejs/"]').length]);
 const offline=['unavailable','sdk-down',0];
 assert.deepEqual(await sdk(),offline);
 await p.goto(new URL('rakko.html?solo=1',p.url()).href,{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.Rakko?.info().stats.frames>0);
 assert.equal(await p.evaluate(()=>Rakko.info().view),'3d');
 await p.tap('#begin');await p.waitForFunction(()=>Rakko.info().score>0);
 console.log('offline dive',await p.evaluate(()=>[Rakko.info().view,Rakko.info().score]));
 await p.goto(new URL('crepe_biyori.html?solo=1',p.url()).href,{waitUntil:'domcontentloaded'});
 await p.waitForSelector('#start');
 assert.deepEqual(await sdk(),offline);
 await p.tap('#view');await p.tap('#start');await p.tap('#pour');await p.tap('#help');
 await p.tap('#fire');await p.waitForFunction(()=>CrepeBiyori.info().heat>.55);await p.tap('#stop');
 await p.tap('#food1');await p.tap('#station');await p.tap('#wrap');await p.tap('#roll');await p.waitForSelector('#photo');
 const outcome=()=>p.evaluate(()=>[CrepeBiyori.info().phase,CrepeBiyori.info().score,PWCurrency.balance(),localStorage.getItem('crepe_biyori_v1')]);
 const before=await outcome();assert.equal(before[0],'result');assert.equal(JSON.parse(before[3]).album.length,1);
 await snap('crepe-offline');
 await p.context().setOffline(false);await p.waitForFunction(()=>PWAccount.gateState()==='guest');
 await p.context().setOffline(true);await p.context().setOffline(false);await p.waitForTimeout(500);
 const restored=await sdk();console.log('offline, restored',offline,restored,before.slice(0,3));
 assert.deepEqual(restored,['ready','guest',2]);assert.deepEqual(await outcome(),before);
 const assets=requests.filter(f=>f!=='sw.js');
 console.log('asset requests on revisit',assets,'errors',errors);
 assert.deepEqual(assets,[]);assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
