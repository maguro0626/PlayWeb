// Serve the site on localhost:3032. All movement is in a fresh offline guest.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  const out=process.env.PW_PROOF;
  if(out)fs.mkdirSync(out,{recursive:true});
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  try{
    const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,
      isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
    p.setDefaultTimeout(120000);
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error'||m.text().includes('Floor error'))errors.push(m.text().slice(0,225))});
    if(process.env.PW_HIGH)await p.addInitScript(()=>localStorage.pw_hall_quality='high');
    await p.goto((process.env.PW_BASE||'http://127.0.0.1:3032/')+'arcade.html',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>window.PWArcade3D?.active);
    await p.evaluate(()=>{
      const render=THREE.Scene.prototype.onBeforeRender;
      THREE.Scene.prototype.onBeforeRender=function(r,s,c){
        if(this.fog&&c.isPerspectiveCamera){window.room=this;window.lens=c;}
        return render.apply(this,arguments);
      };
    });
    await p.tap('#gateOffline');
    await p.waitForFunction(()=>window.room&&PWArcade3D.info().calls>0);
    const results=[];
    async function sample(tag,n=7){
      const r=await p.evaluate(async n=>{
        const f=()=>new Promise(requestAnimationFrame);
        await f();
        const cab=room.children.find(g=>g.userData.cabinet==='starrhythm');
        const t=performance.now(),pitch=[],height=[],alpha=[];
        for(let i=0;i<n;i++){
          await f();
          pitch.push(+THREE.MathUtils.radToDeg(lens.rotation.x).toFixed(3));
          height.push(+lens.position.y.toFixed(2));
          alpha.push(+cab.userData.fade.toFixed(3));
        }
        return {xy:[me.x,me.y],fps:(n*1000/(performance.now()-t)).toFixed(2),
          pitch:[Math.min(...pitch),Math.max(...pitch)],height:[Math.min(...height),Math.max(...height)],
          alpha,calls:PWArcade3D.info().calls};
      },n);
      results.push(r);
      console.log(tag,JSON.stringify(r));
      if(out)await p.screenshot({path:out+'/'+tag+'.png'});
      return r;
    }
    const move=(x,y)=>p.evaluate(([x,y])=>new Promise(r=>warpTo(x,y,r)),[x,y]);
    await sample('start');
    await p.keyboard.down('ArrowUp');await sample('walk',5);await p.keyboard.up('ArrowUp');
    await move(2555,685);
    const hidden=await sample('behind',10);
    assert(hidden.alpha.at(-1)<.02);
    const hit=await p.evaluate(()=>PWArcade3D.pick(195,300));
    console.log('through',hit);
    assert.deepEqual([hit?.x,hit?.y],[2555,450], 'coin stall behind the cabinet');
    // Cross the edge in small steps rather than skipping the transition via warp.
    const fade=await p.evaluate(async()=>{
      const cab=room.children.find(g=>g.userData.cabinet==='starrhythm');
      const samples=[];
      for(let i=0;i<19;i++){
        me.x=2625+i*7;
        await new Promise(requestAnimationFrame);
        samples.push(+cab.userData.fade.toFixed(3));
      }
      return samples;
    });
    console.log('fade',fade);
    assert(fade.filter(x=>x>.02&&x<.98).length>=4);
    assert(fade.every((a,i)=>!i||a>=fade[i-1]));
    await move(2760,685);
    const side=await sample('side',10);
    assert(side.alpha.at(-1)>.95);
    await move(2555,685);
    await p.setViewportSize({width:844,height:390});
    await sample('wide',8);
    await move(850,1240);await sample('slot',9);
    const pitches=results.flatMap(x=>x.pitch);
    assert(Math.max(...pitches)-Math.min(...pitches)<.02,'camera tilt changed');
    console.log('errors',errors);assert.deepEqual(errors,[]);
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
