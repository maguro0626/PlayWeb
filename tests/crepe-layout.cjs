// Compact phone, wide phone and desktop layouts for each atelier action.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 try{
   const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
   const tap=id=>p.tap('#'+id);
   const audit=async phase=>{
     for(const [width,height] of [[320,568],[360,740],[375,812],[393,852],[430,932],[844,390],[568,320],[1280,720],[390,844]]){
       await p.setViewportSize({width,height});await p.waitForTimeout(50);
       const data=await p.evaluate(()=>{
         const issues=[],visible=[],sizes={};
         for(const e of document.querySelectorAll('#shop,#shop section,#shop button,#shop div,#shop input,#shop strong,#shop h1,#shop label')){
           if(!e.clientWidth)continue;
           const r=e.getBoundingClientRect(),id=e.id||e.className||e.tagName;
           if(e.scrollWidth-e.clientWidth>1||r.left< -1||r.right>innerWidth+1||r.bottom>innerHeight+1||r.top<43)
             issues.push([id,e.scrollWidth-e.clientWidth,Math.round(r.bottom)]);
           if(e.matches('button,input')){
             for(const [name,a] of visible)if(r.left<a.right-1&&r.right>a.left+1&&r.top<a.bottom-1&&r.bottom>a.top+1)issues.push([name,id]);
             visible.push([id,r]);sizes[id]=[Math.round(r.width),Math.round(r.height)]
           }
         }
         return {issues,sizes}
       });
       if(data.issues.length){errors.push([phase,width,data.issues]);console.log('overflow',phase,width,data.issues)}
       if(width===390)console.log(phase,data.sizes);
       if(process.env.PW_PROOF&&[320,390,844,568].includes(width)&&!['bake','pour','spread'].includes(phase))
         await p.screenshot({path:process.env.PW_PROOF+'/layout-'+phase+width+'.png'})
     }
   };
   await p.goto((process.env.PW_URL||'http://127.0.0.1:3032/')+'crepe_biyori.html?v=256',{waitUntil:'domcontentloaded'});
   await tap('view');await audit('home');await tap('craft');await audit('weigh');
   await tap('mix');await audit('mix');await tap('autoMix');
   await p.waitForFunction(()=>CrepeBiyori.info().recipe.blend===1);
   await tap('rest');await audit('pour');await tap('pour');await p.waitForSelector('#help');await audit('spread');
   await tap('help');await tap('fire');await audit('bake');await tap('flip');await tap('stop');
   await tap('food1');await audit('fruit');await tap('cut');await tap('chop');await audit('cut');
   await tap('useCut');await tap('station');await tap('move');await audit('move');
   await tap('wrap');await audit('paper');await tap('plate');await audit('plate');
   console.log('errors',errors);assert.deepEqual(errors,[])
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
