// Local guest session only. Check the actual sprite draws, not just the effect queue.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=process.env.PW_BASE||'http://127.0.0.1:3033/';
assert.match(base,/^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/$/);

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
  try {
    const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
    await p.routeWebSocket(/.*/,s=>s.close());
    await p.addInitScript(()=>{
      localStorage.pw_view_taiko='2d';
      window.latency=0;
      Object.defineProperties(AudioContext.prototype,{
        baseLatency:{get:()=>0}, outputLatency:{get:()=>window.latency}
      });
    });
    await p.goto(base+'taiko.html?solo=1',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>!!window.__taiko);
    await p.waitForTimeout(860);
    if(await p.isVisible('#dlCancelBtn'))await p.tap('#dlCancelBtn');
    await p.tap('#pickFilter');
    await p.tap('#filterChips [data-f=unplayed]');
    await p.tap('#startBtn');
    await p.waitForFunction(()=>__taiko.realInfo().started);
    const chart=await p.evaluate(()=>{
      const {song,diff}=__taiko.state();
      window.testSongTime=.3;
      const audio=__taiko.diag.audioEl();
      Object.defineProperty(audio,'currentTime',{configurable:true,get:()=>testSongTime});
      window.realNow=performance.now.bind(performance);
      window.testNow=realNow();
      performance.now=()=>testNow;
      const lane=TaikoFestival.lane;
      TaikoFestival.lane=(ctx,s)=>{
        window.faces=[]; window.shells=[]; window.liveChart=s.chart;
        window.queue=s.flying.length;
        return lane(ctx,s);
      };
      for (const id of ['cv','festivalFlight']) {
        const c=document.getElementById(id).getContext('2d'), draw=c.drawImage;
        c.drawImage=function(sprite,x,y,w,h) {
          // Cached 220px bursts at 1.5x. Only count visible petals, not the retained queue.
          if (id==='cv' && sprite.width===330 && sprite.height===330 && this.globalAlpha>.01)
            shells.push({w,alpha:this.globalAlpha});
          if (sprite.width===164 && sprite.height===164 && w===h && w<=31) {
            faces.push({id,x:x+w/2,y:y+h/2,w});
          }
          return draw.apply(this,arguments);
        };
      }
      return __taiko.buildChart(__taiko.SONGS.find(s=>s.id===song),diff).slice(0,14);
    });
    const frame=async ms=>p.evaluate(async ms=>{
      testNow+=ms;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return {
        ...__taiko.state(),faces,shells,queue,judge:__taiko.judgeGeom(),dt:__taiko.lastJudgeDt(),
        pulse:+document.getElementById('soulCircle').style.scale,
        gain:document.getElementById('festivalCombo').dataset.gain
      };
    },ms);
    const prepare=async(i,delay=0,offset=0,lat=0)=>{
      await p.evaluate(([t,offset,lat])=>{
        testSongTime=t; latency=lat; __taiko.setJudgeOffset(offset);
      },[chart[i].t+delay,offset,lat]);
      return frame(0); // give the miss sweep a chance to run before input
    };
    const press=async i=>p.keyboard.press(chart[i].type==='don'?'f':'d');
    const tap=async i=>{
      const point=await p.evaluate(don=>{
        const r=document.getElementById('stageWrap').getBoundingClientRect(),d=__taiko.bigDrum();
        return [r.left+(don?d.x:5),r.top+d.y];
      },chart[i].type==='don');
      await p.touchscreen.tap(...point);
    };
    const upper=s=>s.faces.filter(f=>f.id==='festivalFlight');
    const first=await prepare(0);
    assert.equal(first.song,'amenoshita');
    assert.equal(first.diff,'normal');
    await tap(0);
    const launch=await frame(30);
    assert.deepEqual(launch.counts,{good:1,ok:0,bad:0});
    assert.equal(launch.gain,'+300');
    assert(launch.faces.some(f=>f.id==='cv'&&f.w<31&&f.x>launch.judge.x&&f.y<launch.judge.y));
    assert(launch.faces.some(f=>f.id==='cv'&&f.w===31));
    const arc=await frame(125);
    assert.equal(upper(arc).length,1);
    assert(upper(arc)[0].y<0);
    const near=await frame(225);
    assert(upper(near)[0].x>upper(arc)[0].x);
    const land=await frame(110);
    assert(land.pulse>1);
    assert.equal(upper(land).length,0);
    await frame(300);

    // Same normal 160ms window for taps and the preceding sweep, even with calibration.
    assert.equal((await prepare(1,.170,-100)).counts.bad,0);
    await press(1);
    const calibrated=await frame(100);
    assert.equal(calibrated.counts.good,2);
    assert(Math.abs(calibrated.dt+.070)<1e-6);
    assert.equal((await prepare(2,.195,0,.045)).counts.bad,0);
    await tap(2);
    const double=await frame(150);
    assert.equal(double.counts.ok,1);
    assert.equal(double.gain,'+100');
    assert.equal(upper(double).length,2);
    assert(Math.abs(double.dt+.15)<1e-6);
    await frame(700);
    // A miss must never launch a successful note or retain the last combo.
    const missed=await prepare(3,.066,100);
    assert.deepEqual(missed.counts,{good:2,ok:1,bad:1});
    assert.equal(missed.combo,0);
    assert.equal(missed.queue,0);
    await p.setViewportSize({width:844,height:390});
    await p.waitForTimeout(400);
    await prepare(4,-.092);
    await press(4);
    const wide=await frame(170);
    assert.equal(wide.counts.ok,2);
    assert.equal(upper(wide).length,1);
    await frame(720);
    await p.emulateMedia({reducedMotion:'reduce'});
    await prepare(5);await tap(5);
    const reduced=await frame(175);
    assert.equal(reduced.counts.good,3);
    assert.equal(reduced.queue,0);
    assert.equal(reduced.shells.length,0);
    assert.equal(upper(reduced).length,0);
    await p.emulateMedia({reducedMotion:'no-preference'});
    await p.evaluate(()=>{document.getElementById('effectSelect').value='quiet'});
    await prepare(6);await press(6);
    const quiet=await frame(200);
    assert.equal(quiet.counts.good,4);
    assert.equal(quiet.queue,0);
    assert.equal(quiet.shells.length,0);
    assert.equal(upper(quiet).length,0);
    assert.equal(quiet.score,1400);
    console.log('Tap/key, Good and OK, two simultaneous flights, landing, offsets, miss, motion preferences passed');
    // A short, synthetic four-hit phrase in the isolated page. Never modify the saved chart.
    await p.evaluate(()=>{
      document.getElementById('effectSelect').value='normal';
      window.originTime=testSongTime+.6;
      for (let i=7;i<=10;i++) {
        liveChart[i].t=originTime+(i-7)*.105;
        liveChart[i].type=i%2?'don':'katsu';
      }
      testSongTime=originTime;
    });
    await frame(900);
    await p.keyboard.press('f');
    const before=await frame(104);
    assert(before.shells.length>=2);
    await p.evaluate(()=>{testSongTime=originTime+.105});
    await frame(1);
    await p.keyboard.press('d');
    const after=await frame(3);
    assert(after.shells.length>before.shells.length,'the previous burst disappeared on the second hit');
    assert(after.shells[0].w>=before.shells[0].w,'the first ring restarted');
    assert(after.shells[0].alpha>before.shells[0].alpha*.9,'abrupt fade on the second hit');
    // Late OK followed 15 ms later by a Good.
    await p.evaluate(()=>{testSongTime=originTime+.300});
    await frame(192);
    await p.keyboard.press('j');
    const third=await frame(15);
    assert.equal(third.counts.ok,3);
    await p.evaluate(()=>{testSongTime=originTime+.315});
    await p.keyboard.press('k');
    const fourth=await frame(40);
    assert.equal(fourth.counts.good,7);
    assert(fourth.shells.length>=4);
    assert.equal(fourth.queue,4);
    assert((await frame(300)).shells.length>0,'no afterglow');
    assert.equal((await frame(400)).shells.length,0,'stale burst');
    console.log('105ms repeat and alternating Good/OK, continuity, afterglow and cleanup passed');
    await p.evaluate(()=>{performance.now=realNow;__taiko.finishNow()});
    await p.tap('#resRetry');
    await p.waitForFunction(()=>__taiko.state().playing);
    assert.equal(await p.evaluate(()=>__taiko.state().song),first.song);
    await p.evaluate(()=>__taiko.finishNow());
    await p.tap('#resBack');
    await p.waitForSelector('#wrapEl.shelf #startBtn');
    assert.equal(await p.evaluate(()=>__taiko.v118.filter()),'unplayed');
    assert.equal(await p.locator('#songList .songTile.on').count(),1);
    assert.equal(await p.locator('#songList [data-song=amenoshita]').count(),0);
    const next=await p.getAttribute('#songList .songTile.on','data-song');
    assert.equal(await p.getAttribute('#songDetail','data-track'),next);
    assert.deepEqual(errors,[]);
    console.log('Unplayed filter retained. Retry kept the original song, back refreshed the filtered list.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
