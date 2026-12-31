// PW_BASE=http://127.0.0.1:3033/ PW_PROOF=../scratch/ed-final node tests/taiko-editor.cjs
// Local-only editing session. No Firebase, user session or submissions.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.PW_BASE || 'http://127.0.0.1:3033/';
const out = process.env.PW_PROOF;
assert.match(base,/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+\/$/);
if (out) fs.mkdirSync(out,{recursive:true});

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium',
    args:['--disable-webgl','--disable-dev-shm-usage']});
  try {
    const p = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,
      isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
    const errors = [];
    p.on('pageerror',e => errors.push(e.message));
    p.setDefaultTimeout(20000);
    await p.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    await p.addInitScript(() => { localStorage.pw_view_taiko = '2d'; });
    const snap = async name => {
      if (out) await p.screenshot({path:out+'/'+name+'.jpg',quality:94});
    };
    const load = async () => {
      await p.goto(base+'taiko.html',{waitUntil:'domcontentloaded'});
      await p.waitForFunction(() => !!window.__taiko);
      await p.waitForTimeout(850);
      if (await p.isVisible('#dlCancelBtn')) await p.tap('#dlCancelBtn');
      // Verify a guest can't open the editor before simulating the local editor account.
      assert.equal(await p.evaluate(() => {
        __taiko.editor.open();
        return __taiko.editor.state();
      }),null);
      await p.evaluate(() => { PWAccount.user = () => ({username:'unko'}); });
    };
    const state = () => p.evaluate(() => __taiko.editor.state());
    const check = async (width,height) => {
      await p.setViewportSize({width,height}); await p.waitForTimeout(260);
      const dims = await p.evaluate(() => {
        const inspect = [];
        const panel = document.getElementById('editorPanel');
        for (const el of panel.querySelectorAll('button, #edScrollTrack, select, input, canvas')) {
          const r = el.getBoundingClientRect();
          if (!r.width) continue;
          const hit = document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
          inspect.push({id:el.id || el.innerText,w:r.width,h:r.height,visible:el.contains(hit) &&
            r.left>=0 && r.right<=innerWidth && r.top>=46 && r.bottom<=innerHeight});
        }
        return {overflow:panel.scrollWidth-panel.clientWidth,
          bad:inspect.filter(x=> !x.visible || x.w<44 || x.h<44),
          timeline:inspect.find(x=>x.id==='edCanvas'), grid:inspect.find(x=>x.id==='64分')};
      });
      await snap('editor'+width);
      console.log(width,dims);
      assert.deepEqual(dims.bad,[]);
      assert.equal(dims.overflow,0);
    };
    await load();
    const legacy = [[0,'don'],[1,'katsu'],[1.5,'don'],[4,'katsu']];
    await p.evaluate(notes => {
      localStorage.taiko_custom_charts_v1 = JSON.stringify({amenoshita:{easy:{notes}}});
      __taiko.editor.open('amenoshita','easy');
    },legacy);
    assert.deepEqual((await state()).notes,legacy);
    const grid = n => p.tap('[data-snap="'+n+'"]');
    const tool = t => p.tap('[data-tool="'+t+'"]');
    const point = async index => {
      const r = await p.locator('#edCanvas').boundingBox();
      return [r.x+(index+.5)*44,r.y+r.height/2];
    };
    const tap = async i => p.touchscreen.tap(...await point(i));
    const drag = async (a,b) => {
      await p.mouse.move(...await point(a)); await p.mouse.down();
      await p.mouse.move(...await point(b),{steps:3}); await p.mouse.up();
    };
    await grid(.25);
    assert.equal((await state()).cellW,176);
    await tool('katsu'); await tap(1);
    await tool('don'); await drag(2,3);
    const notes = [[0,'don'],[.25,'katsu'],[.5,'don'],[.75,'don'],...legacy.slice(1)];
    assert.deepEqual((await state()).notes,notes);
    await p.tap('#edUndoBtn'); assert.equal((await state()).notes.length,5);
    await p.tap('#edRedoBtn'); assert.deepEqual((await state()).notes,notes);
    await tool('erase'); await tap(1);
    assert.deepEqual((await state()).notes,notes.filter(n=>n[0]!==.25));
    await p.tap('#edUndoBtn'); await tool('select'); await drag(3,5);
    assert.deepEqual((await state()).sel,{step:1.25});
    await p.tap('#edUndoBtn');
    for (const [w,h] of [[390,844],[844,390],[320,568],[568,320],[375,667],[667,375]]) await check(w,h);
    await tool('erase'); await tap(1); await p.tap('#edUndoBtn');
    await p.tap('#edSaveBtn');
    assert.equal((await state()).dirty,false);
    await p.setViewportSize({width:390,height:844});
    await load();
    await p.evaluate(() => __taiko.editor.open('amenoshita','easy'));
    assert.deepEqual((await state()).notes,notes);
    assert.equal((await state()).snap,.25);
    await p.tap('#edExportBtn');
    const saved = JSON.parse(await p.inputValue('#edIoText'));
    assert.deepEqual(saved.notes,notes);
    await snap('export');
    await p.tap('#edIoCancelBtn');
    const read = async obj => {
      await p.tap('#edImportBtn'); await p.fill('#edIoText',JSON.stringify(obj));
      await p.tap('#edIoDoBtn'); await p.waitForSelector('#edIoModal.hidden',{state:'attached'});
    };
    await read({...saved,notes:legacy});
    assert.deepEqual((await state()).notes,legacy);
    await read(saved); assert.deepEqual((await state()).notes,notes);
    await grid(.5); await grid(1); await grid(.25);
    assert.deepEqual((await state()).notes,notes);
    await p.tap('#edPlayBtn');
    await p.waitForFunction(()=>__taiko.editor.playState().seDon>=4 && __taiko.editor.playState().seKatsu>=3);
    const preview = await p.evaluate(()=>__taiko.editor.playState());
    console.log('preview',preview);
    assert.equal(preview.seKatsu,3);
    await snap('preview');
    await p.tap('#edPlayBtn');
    assert.equal((await p.evaluate(()=>__taiko.editor.playState())).playing,false);
    await p.tap('#edTestBtn');
    await p.waitForFunction(()=>__taiko.testPlay() && __taiko.state().playing);
    assert.deepEqual(await p.evaluate(()=>__taiko.chartSteps()),notes);
    await p.evaluate(()=>__taiko.editor.back());
    assert.deepEqual((await state()).notes,notes);
    assert.equal((await state()).snap,.25);
    // Test every tempo transition in existing tracks using fractional positions.
    const timings = await p.evaluate(() => __taiko.SONGS.filter(s=>s.segs).flatMap(song =>
      song.segs.map(seg => {
        const steps = [-.25,0,.25,.5,.75].map(extra => [seg.from+extra,'don']);
        const values = __taiko.official.times(song.id,steps);
        return {id:song.id,bpm:seg.bpm,values,
          inverse:values.map(([step,t])=>Math.abs(__taiko.gridStepAt(song,t)-step))};
      })));
    assert(timings.length>=2);
    for (const {bpm,values,inverse} of timings) {
      assert(values[0][1]<values[1][1]);
      for (let i=2;i<values.length;i++) assert(Math.abs(values[i][1]-values[i-1][1]-15/bpm/4)<1e-9);
      assert(inverse.every(delta=>delta<1e-8));
    }
    assert.deepEqual(errors,[]);
    console.log('64th notes, legacy charts, preview, test play and',timings.length,'BPM changes passed');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
