// Browser test. Local guest only. Check every supplied solution with production rules.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.PW_BASE||'http://127.0.0.1:3041/',dir=process.env.PW_PROOF;
assert.match(base,/^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/$/);
(async()=>{
 if(dir)fs.mkdirSync(dir,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,locale:'ja-JP',serviceWorkers:'block'});
  await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
  await page.routeWebSocket(/.*/,s=>s.close());
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{localStorage.pw_view_blockblast='2d'});
  await page.goto(base+'blockblast.html?solo=1',{waitUntil:'domcontentloaded'});
  const snap=async key=>{if(dir)await page.screenshot({path:dir+'/'+key+'.jpg',quality:95})};
  const tap=selector=>page.tap('#'+selector);
  const report=await page.evaluate(()=>{
    const seen=new Set();
    for(let i=1;i<=402;i++){
      const daily=i>36,id=daily?+new Date(Date.UTC(2028,0,i-36)).toISOString().slice(0,10).replaceAll('-',''):i;
      const {grid,deck}=BlockJourney.puzzle(id,daily);
      if(JSON.stringify({grid,deck})!==JSON.stringify(BlockJourney.puzzle(id,daily)))throw Error('seed '+id);
      if(!daily)seen.add(JSON.stringify(grid));
      if(deck.length!==(daily?9:Math.ceil(id/12)*3)||clearUnits(findClears(grid)))throw Error('initial '+id);
      for(const p of deck){
        if(!canPlaceAt(grid,shape(p.cells),p.x,p.y))throw Error('overlap '+id);
        for(const [x,y] of p.cells)grid[p.y+y][p.x+x]=p.color;
        for(const k of clearCellSet(findClears(grid))){
          const [x,y]=k.split(',').map(Number);grid[y][x]=0;
        }
      }
      if(grid.flat().some(Boolean))throw Error('not clear '+id);
    }
    return seen.size;
  });
  console.log('Solvable puzzles and 366 daily seeds. Distinct boards',report);
  assert.equal(report,36);
  await tap('endlessBtn');
  const saved=await page.evaluate(()=>{
    doPlace(0,0,0);
    return localStorage.blocksudoku_state;
  });
  await tap('modeBtn');await tap('journeyBtn');
  for(const [width,height] of [[390,844],[844,390],[320,568],[568,320],[1280,720]]){
    await page.setViewportSize({width,height});
    await page.waitForTimeout(180);await snap('levels'+width);
    const bad=await page.evaluate(()=>[...document.querySelectorAll('#journeyOv button')].filter(e=>{
      const r=e.getBoundingClientRect();
      return r.width<44||r.height<44||!e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }).map(e=>e.id||e.dataset.stage));
    console.log(width,bad);assert.deepEqual(bad,[]);
  }
  await page.setViewportSize({width:390,height:844});
  await tap('chapterNext');await tap('chapterNext');
  await page.tap('[data-stage="36"]');
  await tap('tipBtn');await snap('hint');
  const place=async()=>{await page.evaluate(()=>{
    const slot=tray.findIndex(p=>!p.used);
    doPlace(slot,...tray[slot].answer);
  });
    await page.waitForFunction(()=>performance.now()>=inputLockUntil && (gameOver||tray.some(p=>!p.used)),null,{timeout:5000});
  };
  await place();await tap('undoBtn');
  assert.equal(await page.evaluate(()=>piecesPlaced),0);
  for(let i=0;i<9;i++)await place();
  await page.waitForSelector('#journeyResult:not(.hidden)');await snap('result');
  assert.equal(await page.textContent('#journeyWon'),'全消し！');
  assert.equal(await page.textContent('#journeyStars'),'★☆☆');
  assert.equal(await page.evaluate(()=>localStorage.blocksudoku_state),saved);
  await tap('resultModes');await tap('dailyBtn');
  assert.equal(await page.textContent('#bestVal'),'9手');
  await tap('modeBtn');await tap('endlessBtn');
  assert.equal(await page.evaluate(()=>piecesPlaced),1);
  assert.deepEqual(errors,[]);
  console.log('Journey 36, hint/undo, daily and endless restore passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
