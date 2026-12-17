// PlayWeb on http://127.0.0.1:3032. Check both narrow phones and desktop.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const base=process.env.PW_URL||'http://127.0.0.1:3032/',out=process.env.PW_PROOF;
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const errors=[];
 try{
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2,locale:'ja-JP',serviceWorkers:'block'});
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,130))});
 p.setDefaultTimeout(60000);
 const snap=async name=>{if(out)await p.screenshot({path:out+'/'+name+'.png'})};
 const audit=async screen=>{
   for(const [width,height] of [[320,568],[360,740],[375,812],[393,852],[430,932],[844,390],[1280,720],[390,844]]){
     await p.setViewportSize({width,height});await p.waitForTimeout(150);
     const d=await p.evaluate(()=>{
       const r=x=>document.querySelector(x).getBoundingClientRect(),buttons=[...document.querySelectorAll('#shop button')].filter(x=>x.clientWidth),over=[];
       for(const e of document.querySelectorAll('#shop,#shop section,#shop button,#shop div,#shop strong,#shop h1')){
         if(!e.clientWidth)continue;
         const rect=e.getBoundingClientRect();
         if(e.scrollWidth-e.clientWidth>1||rect.right>innerWidth+1||rect.left< -1||rect.bottom>innerHeight+1||rect.top<45)
           over.push([e.id||e.className||e.tagName,e.scrollWidth-e.clientWidth,Math.round(rect.bottom)])
       }
       const boxes=buttons.map(b=>b.getBoundingClientRect());
       for(let i=0;i<boxes.length;i++)for(let j=0;j<i;j++){
         const x=boxes[i],y=boxes[j];
         if(x.left<y.right&&x.right>y.left&&x.top<y.bottom&&x.bottom>y.top)over.push([buttons[i].id,buttons[j].id])
       }
       const first=['#start','#food0','#pour','#next'].find(q=>document.querySelector(q)?.clientWidth);
       return [over,Math.min(...boxes.map(x=>Math.min(x.width,x.height))),first&&[first,r(first).width,r(first).height],r('#station').height];
     });
     console.log(screen,width,JSON.stringify(d));
     if(d[0].length||d[1]<24)errors.push(screen+width+JSON.stringify(d));
     if([320,844,1280,390].includes(width))await snap(screen+width)
   }
 };
 if(!process.env.QUICK){
   await p.goto(base+'arcade.html?v=254',{waitUntil:'domcontentloaded'});await p.tap('#gateOffline');await p.waitForFunction(()=>window.PWArcade3D?.active&&PWArcade3D.info().calls>0);
   await p.evaluate(()=>new Promise(r=>warpTo(1460,1258,r)));await p.waitForTimeout(1700);await snap('cabinet');
   await p.tap('#mapToggle');await p.fill('#glSearch','クレープ');assert.equal(await p.locator('.glRow').count(),1);
   await snap('games');await p.tap('.glRow .play');await p.waitForSelector('#panel.open');await snap('panel');await p.tap('#sitBtn');await p.waitForURL(/crepe_biyori.html/);
 }else await p.goto(base+'crepe_biyori.html',{waitUntil:'domcontentloaded'});
 await p.waitForSelector('#start');await audit('title');
 await p.tap('#view');await p.tap('#sound');await p.tap('#free');await p.tap('#base2');await audit('pour');
 await p.tap('#pour');await p.tap('#help');await p.tap('#fire');await p.tap('#stop');await p.waitForSelector('#food0');await audit('topping');
 for(let k=0;k<12;k++){await p.tap('#food'+k);const r=await p.locator('#station').boundingBox();
   await p.touchscreen.tap(r.x+r.width*.5+86*Math.sin(k*2.4),r.y+r.height*.5+82*Math.cos(k*2.4))}
 await p.tap('#undo');assert.equal(await p.evaluate(()=>CrepeBiyori.info().toppings),11);
 await p.tap('#wrap');await p.tap('#edit');await p.tap('#wrap');await p.tap('#roll');
 await p.waitForSelector('#photo');await audit('free');
 await p.reload({waitUntil:'domcontentloaded'});await p.tap('#album');await p.tap('#entry0');assert.equal(await p.textContent('#view'),'2D');await p.tap('#back');
 await p.tap('#duel');await p.tap('#dialog0');
 const orders=[];
 for(let i=0;i<2;i++){
   orders.push(await p.evaluate(()=>CrepeBiyori.info().order));await p.tap('#pour');await p.tap('#help');await p.tap('#fire');await p.tap('#stop');
   await p.tap('#food1');await p.tap('#station');await p.tap('#wrap');await p.tap('#roll');await p.waitForSelector('#photo');
   if(!i)await p.tap('#other')
 }
 assert.equal(orders[0],orders[1]);await snap('duel');
 console.log('duel',orders,await p.innerText('#step'),'errors',errors);assert.deepEqual(errors,[])
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
