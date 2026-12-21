// Run with Playwright and Chromium against a local checkout on port 3032.
// An isolated guest inspects every hairstyle and every witch. No unlocks.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,
      hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
    p.setDefaultTimeout(90000);
    const errors=[];
    p.on("console",m=>{if(m.type()==="error")console.log(m.location().url)});
    p.on('pageerror',err=>errors.push(err.message));
    p.on('console',m=>{
      if(m.type()==='error'||/Character preview|Avatar preview|THREE.Color:/.test(m.text()))errors.push(m.text());
    });
    const load=game=>p.goto((process.env.PW_BASE||'http://127.0.0.1:3032/')+game+'.html',{waitUntil:'domcontentloaded'});
    await load('arcade');
    await p.waitForFunction(()=>window.PWArcade3D?.active);
    const stats=await p.evaluate(()=>{
      const c=document.createElement('canvas'),art=window.PWArcade3D;
      let smallest=1,largest=0;
      for(let style=0;style<AV.hairStyles.length;style++){
        if(!art.previewAvatar({style,hair:style%6,body:style%8},c,.22,false))throw Error('Avatar missing');
        const {data}=c.getContext('2d').getImageData(0,0,c.width,c.height);
        let pixels=0;
        for(let i=3;i<data.length;i+=4)if(data[i]>100)pixels++;
        const coverage=pixels/(c.width*c.height);
        smallest=Math.min(smallest,coverage);largest=Math.max(largest,coverage);
      }
      return {styles:AV.hairStyles.length,smallest,largest};
    });
    assert(stats.styles>=18&&stats.smallest>.07&&stats.largest<.86);
    console.log('avatar',stats);
    await load('survivors');
    await p.waitForFunction(()=>window.__sv3d?.isReady());
    await p.tap('#charTabBtn');
    const count=await p.evaluate(async()=>{
      const snapshot=()=>JSON.stringify([meta.char,meta.unlocked,meta.shards]);
      const initial=snapshot(),ids=Object.keys(CHARS);
      for(const id of ids){
        window.__surv.setCharView(id);
        document.getElementById('catInspect').click();
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if(!document.querySelector('#catModel[open]')||document.querySelector('#catModel [data-turn]').disabled)
          throw Error('3D view unavailable for '+id);
        const c=document.getElementById('catCanvas');
        const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let pixels=0,edge=0;
        for(let i=3;i<data.length;i+=4){
          if(data[i]<100)continue;
          pixels++;
          const n=i>>2;
          if(n<c.width||n>=c.width*(c.height-1)||n%c.width===0||n%c.width===c.width-1)edge++;
        }
        if(pixels<8000||edge>0)throw Error('Blank or clipped model '+id+' '+pixels+' '+edge);
        document.getElementById('catClose').click();
      }
      if(initial!==snapshot())throw Error('Browsing changed save state');
      return ids.length;
    });
    console.log('characters',count,'errors',errors);
    assert(count>=44);assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
