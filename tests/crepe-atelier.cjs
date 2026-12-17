// Exercise the public controls with a touch viewport and a real WebGL context.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.PW_URL||'http://127.0.0.1:3032/',out=process.env.PW_PROOF;
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 try{
   const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
   const errors=[];
   p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
   p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}});
   p.setDefaultTimeout(40000);
   const tap=id=>p.tap('#'+id),state=()=>p.evaluate(()=>CrepeBiyori.info());
   const snap=async key=>{
     await p.waitForTimeout(250);
     if(out)await p.screenshot({path:out+'/'+key+'.png'});
     console.log(key,JSON.stringify(await state()))
   };
   async function draw(coords){
     const rect=await p.locator('#station').boundingBox(),r=(await state()).radius;
     let held=false;
     for(const [x,y] of coords){
       await p.mouse.move(rect.x+rect.width*.5+x*r,rect.y+rect.height*.5-y*r*.95);
       if(!held){await p.mouse.down();held=true}
     }
     await p.mouse.up()
   }
   const circle=(n,r)=>Array.from({length:n+1},(_,i)=>[r*Math.cos(i*Math.PI/7),r*Math.sin(i*Math.PI/7)]);
   await p.goto(base+'crepe_biyori.html?v=256',{waitUntil:'domcontentloaded'});
   const wallet=await p.evaluate(()=>PWCurrency.balance());
   await tap('craft');await p.waitForFunction(()=>CrepeBiyori.info().calls>0);
   await p.focus('#egg');await p.keyboard.press('ArrowRight');
   await p.focus('#flour');await p.keyboard.press('ArrowRight');
   await p.focus('#sugar');await p.keyboard.press('ArrowRight');
   await snap('weigh');await tap('mix');await snap('whisk');
   await draw(circle(21,.6));await snap('mix');
   assert.ok((await state()).recipe.blend>.25);
   await draw(circle(39,.62));await snap('smooth');assert.equal((await state()).recipe.blend,1);
   await tap('rest');await p.focus('#portion');await p.keyboard.press('ArrowLeft');await tap('pour');
   await p.waitForSelector('#fire');await draw(circle(14,.73));await snap('sweep');
   await tap('fire');await p.focus('#temp');await p.keyboard.press('ArrowRight');
   await p.waitForFunction(()=>CrepeBiyori.info().heat>=.55);await draw([[0,-.51],[0,.52]]);
   await p.waitForSelector('#stop');await snap('backside');
   if((await state()).phase==='bake')await tap('stop');
   await p.waitForSelector('#food0');assert.ok((await state()).recipe.front>=.55);
   await tap('pipe');await draw([[-.54,0],[-.19,.28],[.28,.32],[.52,.02]]);
   await tap('pipe');await draw([[0,0]]);await tap('move');
   await draw([[0,0],[.08,-.36]]);await tap('rotate');await p.focus('#scale');await p.keyboard.press('ArrowRight');
   await tap('remove');await tap('undo');assert.equal((await state()).toppings,2);
   await tap('food1');await tap('cut');await p.focus('#width');await p.keyboard.press('End');
   await draw([[-.26,.52],[-.26,-.45]]);await p.waitForTimeout(470);await snap('fruit');
   await tap('chop');await p.waitForTimeout(510);await tap('useCut');
   for(const [id,points] of [[1,[[-.43,.05],[.41,.05],[.0,-.24]]],[0,[[-.32,-.32],[.34,-.34],[0,.58]]],
     [2,[[-.58,-.27],[.59,-.29]]],[3,[[-.4,.4],[.41,.39]]],[5,[[0,.18]]],[4,[[-.2,.5],[.27,.41],[.18,-.5]]],[9,[[-.15,.59]]]]){
     await tap('food'+id);for(const pt of points)await draw([pt])
   }
   await tap('food6');await draw([[-.66,.05],[-.15,.62],[-.44,-.3],[.39,.48],[-.08,-.59],[.68,.07]]);
   await snap('arrange');await tap('wrap');await tap('paper1');await tap('face');assert.equal((await state()).recipe.reverse,true);await tap('face');await tap('plate');await p.waitForTimeout(1800);
   await snap('plate');assert.equal((await state()).fold,0);
   await draw([[-.3,.2],[.3,-.16]]);await p.focus('#zoom');await p.keyboard.press('End');await snap('detail');
   assert.ok((await state()).spin>.4);await tap('center');await tap('next');assert.equal((await state()).recipe.flour,105);
   await tap('back');await tap('album');await tap('entry0');
   assert.equal((await state()).fold,0);await snap('record');
   await tap('view');await snap('flat');assert.equal((await state()).mode,'2d');
   await tap('back');await tap('craft');await tap('base2');await tap('mix');await tap('autoMix');
   await p.waitForFunction(()=>CrepeBiyori.info().recipe.blend===1);
   await tap('rest');await tap('pour');await tap('help');await tap('fire');await tap('flip');await tap('stop');
   await tap('food1');await tap('station');await tap('wrap');await tap('paper1');await tap('roll');await p.waitForSelector('#photo');
   await snap('mint');assert.equal((await state()).fold,1);
   assert.equal(await p.evaluate(()=>PWCurrency.balance()),wallet);
   const album=await p.evaluate(()=>JSON.parse(localStorage.crepe_biyori_v1).album);
   assert.equal(album[0].paper,1);assert.equal(album[1].drops[1].size,1.05);
   assert.equal(album[1].drops[2].mm,12);
   console.log('errors',errors);assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
