// Real touch events on a local guest session. Pin the test audio at a known
// note only after measuring real-time animation. No changes to production clocks.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const costume=process.env.PW_DRESS, is3D=costume==='3d';
const base=process.env.PW_BASE||'http://127.0.0.1:3033/', out=process.env.PW_PROOF;
assert.match(base,/^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/$/);
if(out)fs.mkdirSync(out,{recursive:true});
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  try{
    const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    await p.routeWebSocket(/.*/,s=>s.close());
    const snap=async name=>{if(out)await p.screenshot({path:out+'/'+name+'.jpg',quality:96})};
    p.setDefaultTimeout(30000);
    if(costume) await p.addInitScript(view=>{
      localStorage.pw_view_taiko=view;
      localStorage.taiko_mascot_v1=JSON.stringify({skin:'orange',unlocked:['crown','happi','bell'],wear:{hat:'crown',body:'happi',acc:'bell'}});
    },costume);
    await p.goto(base+'taiko.html?solo=1',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>!!window.__taiko);
    await p.waitForTimeout(860);
    if(await p.isVisible('#dlCancelBtn'))await p.tap('#dlCancelBtn');
    await p.waitForTimeout(450);
    const sizes=[[390,844],[844,390],[320,568],[568,320],[768,900],[1280,720]];
    for(const [width,height] of sizes){
      await p.setViewportSize({width,height});
      await p.waitForTimeout(230);
      await snap('menu'+width);
      const issues=await p.evaluate(()=>[...document.querySelectorAll('#modeSeg button,#startRow button,#musicTools,#ctrlRow button,#diffSeg button')].filter(el=>{
        const r=el.getBoundingClientRect();
        return r.width && (r.width<43.95 || r.height<43.95 || r.bottom>innerHeight+1 || r.right>innerWidth+1);
      }).map(e=>e.id+':'+e.clientWidth+'x'+e.clientHeight));
      console.log(width,'library',issues);
      assert.deepEqual(issues,[]);
    }
    await p.setViewportSize({width:390,height:844});
    // Capture the actual sprite size at the lane centre as well as the geometry API.
    await p.evaluate(()=>{
      const c=document.getElementById('cv').getContext('2d'), draw=c.drawImage;
      window.noteWidths=new Set();
      c.drawImage=function(sprite,x,y,w,h){
        const j=__taiko.judgeGeom();
        if (w===h && x>j.x && Math.abs(y+h/2-j.y)<.01) noteWidths.add(w);
        return draw.apply(this,arguments);
      };
    });
    await p.tap('#startBtn');
    await p.waitForFunction(()=>__taiko.state().playing);
    await p.waitForFunction(async()=>(await PWPlays.read('taiko'))?.plays===1);
    if(costume){
      const cat=await p.evaluate(()=>document.getElementById('mascotStage').innerHTML);
      assert(cat.includes('#ffc93c')&&cat.includes('#f7b26a')&&cat.includes('#2f6fe4'));
      assert.equal(await p.textContent('#viewBtn'),is3D?'3D':'2D');
    }
    const fps=await p.evaluate(async()=>{
      const first=performance.now();let frames=0;
      while(performance.now()-first<1400){await new Promise(requestAnimationFrame);frames++}
      return frames*1000/(performance.now()-first);
    });
    console.log(is3D?'3D real fps':'2D real fps',fps.toFixed(1));
    await p.waitForFunction(()=>__taiko.realInfo().started);
    await p.evaluate(()=>{
      const a=__taiko.diag.audioEl();
      const {song,diff}=__taiko.state();
      window.notes=__taiko.buildChart(__taiko.SONGS.find(s=>s.id===song),diff);
      window.testTime=.3;
      Object.defineProperty(a,'currentTime',{configurable:true,get:()=>testTime});
      window.realtime=performance.now.bind(performance);
    });
    for(const [i,[width,height]] of sizes.entries()){
      await p.setViewportSize({width,height});await p.waitForTimeout(410);
      const metrics=await p.evaluate(()=>{
        const rect=id=>document.getElementById(id).getBoundingClientRect();
        const stage=rect('stageWrap'), drum=__taiko.bigDrum(), j=__taiko.judgeGeom();
        const buttons=['viewBtn','muteBtn','pauseBtn','quitBtn'].map(id=>{
          const r=rect(id);return [id,r.width,r.height,document.getElementById(id).contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
        });
        return {x:stage.left+drum.x,y:stage.top+drum.y,r:drum.R,bottom:stage.bottom,stageW:stage.width,buttons,
          blocked:__taiko.stage.probe(),inside:__taiko.tapTypeAt(drum.x,drum.y),outside:__taiko.tapTypeAt(3,drum.y),
          combo:getComputedStyle(document.getElementById('festivalCombo')).display!=='none',judge:j};
      });
      const m=metrics;
      console.log(width,'drum',m.r.toFixed(1),'buttons',JSON.stringify(m.buttons));
      assert.equal(m.judge.noteR*2,31);assert.equal(m.judge.r*2,37);
      assert.equal(m.stageW,width);assert.equal(m.combo,height>=width);
      assert.equal(m.inside,'don');assert.equal(m.outside,'katsu');
      assert(m.r>=44 && m.y+m.r<=m.bottom+1 && m.bottom<=height+1 && !m.blocked.sceneErrStreak && !m.blocked.spriteKill);
      assert(m.buttons.every(([,w,h,hit])=>w>=44 && h>=44 && hit));
      const note=await p.evaluate(([i,offset])=>{
        noteWidths.clear();const n=notes[i];testTime=n.t+offset;
        performance.now=realtime;return n;
      },[i,costume ? (width===320 ? .14 : -.084) : .022]);
      await p.waitForTimeout(70);
      // Freeze the hit instant as well, independent of browser input round-trip time.
      await p.evaluate(()=>{window.strike=realtime();performance.now=()=>strike});
      await p.touchscreen.tap(note.type==='don'?m.x:5,m.y);
      const result=await p.evaluate(()=>{
        const locked=strike+100;
        performance.now=()=>locked;
        return __taiko.state();
      });
      console.log(note.type,result.lastHit,result.counts);
      assert.equal(result.lastHit,note.type);
      assert.equal(result.counts[costume?'ok':'good'],i+1);
      await p.waitForTimeout(110);
      assert.deepEqual(await p.evaluate(()=>[...noteWidths]),[31]);
      await snap((costume?'ok':'hit')+width);
      await p.evaluate(()=>{performance.now=realtime});
    }
    await p.tap('#pauseBtn');await p.waitForFunction(()=>__taiko.state().paused);
    await snap('pause');await p.tap('#resumeBtn');await p.waitForFunction(()=>!__taiko.state().paused);
    await p.tap('#muteBtn');await p.waitForFunction(()=>document.getElementById('muteBtn').getAttribute('aria-pressed')==='false');
    await p.tap('#quitBtn');await p.tap('#quitYesBtn');
    await p.waitForSelector('#startBtn');
    await p.evaluate(()=>__taiko.v118.setAuto(true));
    await p.tap('#startBtn');await p.waitForFunction(()=>__taiko.state().playing);
    await p.waitForFunction(()=>__taiko.realInfo().started);
    // Hold the chart on each milestone. Count the fireworks in the stage pass
    // separately from the lane, dancers and flying notes.
    await p.evaluate(()=>{
      const a=__taiko.diag.audioEl(), stage=TaikoFestival.stageFx;
      window.testTime=.3;
      Object.defineProperty(a,'currentTime',{configurable:true,get:()=>testTime});
      window.fxTime=realtime();
      performance.now=()=>fxTime;
      TaikoFestival.stageFx=(ctx,state)=>{
        const draw=ctx.drawImage;
        window.fireworks=0;
        ctx.drawImage=function(){fireworks++;return draw.apply(this,arguments)};
        try{stage(ctx,state)}finally{ctx.drawImage=draw}
      };
    });
    // The next ten can land while the previous pair of fireworks is still opening.
    for(const [combo,expected] of [[10,2],[20,4],[50,4],[60,0]]){
      if(combo===60)await p.emulateMedia({reducedMotion:'reduce'});
      await p.evaluate(n=>{fxTime+=n===20?55:1600;testTime=notes[n-1].t+.001},combo);
      await p.waitForFunction(n=>__taiko.state().combo===n,combo);
      await p.evaluate(async elapsed=>{
        fxTime+=elapsed;
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      },combo===20?200:435);
      assert.equal(await p.evaluate(()=>fireworks),expected);
      await snap('combo'+combo);
    }
    assert.equal(await p.evaluate(async()=>(await PWPlays.read('taiko')).plays),1);
    assert.deepEqual(errors,[]);
    console.log(costume?'Manual OK':'Manual Good', 'rotation, pause, mute, exit, fireworks, reduced motion, auto-play exclusion passed');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
