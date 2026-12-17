const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 try{
 const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,deviceScaleFactor:2,isMobile:true,locale:'ja-JP',serviceWorkers:'block'});
 const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.error(e)});p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}});
 const v='257',tag=(process.env.PW_PROOF||'.')+'/'+(process.env.FLAT?'lite-':'hot-'),tap=id=>p.tap('#'+id),info=()=>p.evaluate(()=>CrepeBiyori.info());
 await p.goto((process.env.PW_URL||'http://127.0.0.1:3032/')+'crepe_biyori.html?v='+v,{waitUntil:'domcontentloaded'});
 const snap=async label=>{await p.waitForTimeout(220);await p.screenshot({path:tag+label+'.png'});console.log(label,JSON.stringify(await info()))};
 const drag=async pts=>{
   const rect=await p.locator('#station').boundingBox(),r=(await info()).radius;
   for(let j=0;j<pts.length;j++){
     const [x,y]=pts[j];await p.mouse.move(rect.x+rect.width/2+x*r,rect.y+rect.height/2-y*r*.95);
     if(j===0)await p.mouse.down()
   }await p.mouse.up()
 };
 if(process.env.FLAT)await tap('view');
 const circle=(r,n=20)=>Array.from({length:n+1},(_,i)=>[r*Math.cos(i*2*Math.PI/n),r*Math.sin(i*2*Math.PI/n)]);
 await tap('craft');await tap('mix');await tap('autoMix');
 await p.waitForFunction(()=>CrepeBiyori.info().recipe.blend===1);
 await tap('rest');await tap('butter');await drag([[0,0],...circle(.41,12),...circle(.73,14)]);await snap('butter');
 assert.ok((await info()).iron.fat>.18);
 await tap('pour');await p.waitForSelector('#help');await snap('pour');
 await drag([[.1,0],[.36,0]]);await snap('dab');const short=(await info()).cover;
 await drag([[.4,0],[.88,0]]);await snap('pull');assert.ok((await info()).cover>short+.08);
 await tap('again');await p.focus('#force');await p.keyboard.press('ArrowLeft');
 await drag(circle(.64));await snap('trail');await tap('extra');await snap('extra');
 assert.equal((await info()).iron.ml,75);
 await drag(circle(.75));await snap('spread');
 assert.ok((await info()).cover>.72);assert.equal((await info()).iron.ml,75);
 await tap('fire');await p.focus('#temp');await p.keyboard.press('Home');
 await p.waitForFunction(()=>CrepeBiyori.info().heat>=.23);
 await tap('hold');const held=(await info()).heat;await snap('bake');await tap('quarter');await p.waitForFunction(()=>CrepeBiyori.info().iron.theta>=Math.PI/2-.001);
 await drag([[-.6,.12],[-.18,.12],[.18,.12],[.62,.12]]);
 await snap('press');await tap('peek');await p.waitForFunction(()=>CrepeBiyori.info().iron.peel>.9);
 await snap('peek');await tap('peek');assert.equal((await info()).heat,held);await tap('hold');
 await p.focus('#temp');await p.keyboard.press('End');
 await p.waitForFunction(()=>CrepeBiyori.info().heat>.54);
 await drag([[0,-.77],[0,-.45],[0,.2]]);
 await p.waitForSelector('#stop');await snap('flip');
 if((await info()).phase==='bake')await tap('stop');
 await p.waitForSelector('#food1');await snap('plate');await tap('wrap');await tap('face');await snap('reverse');await tap('face');await tap('plate');
 await p.waitForTimeout(1900);await snap('served');await tap('menu');await tap('album');await tap('entry0');await snap('album');
 assert.ok(Math.abs((await info()).iron.ml-75)<.02);assert.equal((await info()).recipe.portion,75);
 console.log('errors',errors);assert.deepEqual(errors,[]);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
