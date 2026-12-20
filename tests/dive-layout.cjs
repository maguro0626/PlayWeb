// Run with a PlayWeb server at PW_BASE, e.g. http://127.0.0.1:3032/
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.PW_BASE||'http://127.0.0.1:3032/',out=process.env.PW_PROOF;
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 try{
  const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
  const errors=[],rows=[];
  p.setDefaultTimeout(12000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,110))});
  await p.addInitScript(()=>{localStorage.pw_view_rakko='2d'});
  await p.goto(base+'rakko.html',{waitUntil:'domcontentloaded'});
  const check=async (name,w,h)=>{
    await p.waitForTimeout(50);
    const info=await p.evaluate(()=>{
     const rect=e=>e.getBoundingClientRect();
     const items=[...document.querySelectorAll('#dive button,#brand,.record,#score,#chain,#zone,#tip')].filter(e=>e.offsetWidth&&e.textContent.trim()&&(!document.getElementById('panel').hidden?e.closest('#paper'):true));
     const errors=[],sizes={};
     for(const [i,e] of items.entries()){
       const r=rect(e),id=e.id||e.className;
       sizes[id]=[Math.round(r.width),Math.round(r.height)];
       if(r.left<-.5||r.right>innerWidth+.5||r.top<45||r.bottom>innerHeight+.5)errors.push('clip '+id);
       if(e.tagName==='BUTTON'&&!e.contains(document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5)))errors.push('tap '+id);
       for(const f of items.slice(0,i)){const q=rect(f);
        if(Math.min(r.right,q.right)-Math.max(r.x,q.x)>1&&Math.min(r.bottom,q.bottom)-Math.max(r.y,q.y)>1)errors.push([id,f.id])}
     }
     for(const e of document.querySelectorAll('#dive,#launch,#controls,#paper,#content,#bottom,#pwHeader'))if(e.offsetWidth&&e.scrollWidth>e.clientWidth+1)errors.push('over '+e.id);
     return {sizes,errors}
    });
    rows.push({name,w,h,...info});if(info.errors.length)console.log(name,w,info.errors);
    if(out&&w===568&&name==='help')await p.screenshot({path:out+'/help.jpg',scale:'css'})
  };
  for(const [w,h] of [[320,568],[360,740],[375,812],[390,844],[393,852],[430,932],[568,320],[667,375],[844,390],[1280,720]]){
    await p.setViewportSize({width:w,height:h});await p.waitForSelector('#begin');await check('home',w,h);
    for(const n of ['help','daily','style']){
     await p.tap('#'+n);await p.waitForTimeout(260);await check(n,w,h);await p.tap('#back')
    }
    await p.tap('#begin');await check('swim',w,h);await p.tap('#pause');await p.waitForTimeout(260);await check('pause',w,h);await p.tap('#quit')
  }
  if(out)fs.writeFileSync(out+'/sizes.json',JSON.stringify(rows));
  console.log('screens',rows.length,errors);assert.deepEqual(errors,[]);assert.ok(rows.every(r=>!r.errors.length))
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
