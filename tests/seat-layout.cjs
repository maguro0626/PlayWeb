const {chromium}=require('playwright'),fs=require('fs');
// Start the local checkout on 3032 and a local Wrangler worker on 8788.
const out=process.argv[2]||require('os').tmpdir(), ids=process.argv.length>3?process.argv.slice(3):['taiko','starrhythm',...fs.readdirSync('.').filter(f=>f.endsWith('.html')&&fs.readFileSync(f,'utf-8').includes('arcade_live.js')).map(f=>f.slice(0,-5)).filter(i=>!['taiko','starrhythm'].includes(i))];
(async()=>{
fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
for(const id of ids){
const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
try{
p.setDefaultTimeout(25000);let errors=[];
p.on('pageerror',m=>errors.push(m.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,99))});
const music=['taiko','starrhythm'].includes(id);
await p.addInitScript(id=>{
const machine=({blockzushi:'breakout',othello:'reversi'})[id]||id;
Object.defineProperty(window,'PW_ARCADE_WORKER_URL',{get:()=> 'ws://127.0.0.1:8788',set:()=>{}});
sessionStorage.setItem('pw_arcade_session',JSON.stringify({machineId:machine,name:'QA',floor:1,ts:Date.now()}));
for(const k of [id,machine])localStorage.setItem('pw_view_'+k,'2d');
},id);
await p.goto((process.env.PW_BASE||'http://127.0.0.1:3032/')+id+'.html'+(id==='slot'?'?arcade=1&unit=slot1&no=1&setting=5':''),{waitUntil:'domcontentloaded'});
await p.waitForTimeout(650);
if(music)await p.evaluate(()=>document.getElementById('dlCancelBtn')?.click());
await p.waitForTimeout(music?2100:240);
for(const [width,height] of [[390,844],[320,568],[360,740],[375,812],[393,852],[430,932],[568,320],[667,375],[844,390],[1280,720]]){
await p.setViewportSize({width,height});await p.waitForTimeout(120);
const report=await p.evaluate(()=>{
 const chip=document.querySelector('#pwLiveSpecChip button'),header=document.getElementById('pwHeader'),rect=e=>e.getBoundingClientRect(),name=e=>e?.id||e?.className||e?.tagName;
 if(!chip)return {no:true};
 const r=rect(chip),inter=b=>Math.max(0,Math.min(b.right,r.right)-Math.max(b.left,r.left))*Math.max(0,Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top));
 const top=e=>{const b=rect(e);return e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))};
 const others=[...document.querySelectorAll('button,a,input,select,canvas,[role=button]')].filter(e=>e!==chip&&e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&inter(rect(e))>2).map(name);
 const ob=[...document.querySelectorAll('#startBtn,#optBtn,#diffSeg button,#title-menu button,#musicTools,#favBtn,#pwTabAccount,.pw-home')].filter(e=>e.checkVisibility({checkVisibilityCSS:true})&&rect(e).width&&!top(e)).map(name)
 return {chip:[r.x,r.y,r.width,r.height].map(Math.round),head:!!header?.contains(chip),tap:top(chip),over:others,ob,doc:document.documentElement.scrollWidth-innerWidth,list:document.getElementById('songList')?.clientHeight};
});
console.log(id,width,JSON.stringify(report));
if(!report.tap||report.chip[3]<24||report.doc>0||(!report.head&&id!=='slot')||
 (['blockzushi','rpg'].includes(id)&&report.ob.length)||(music&&(report.ob.length||report.list<70)))throw Error('Controls obstructed '+id+' '+width);
if((music&&[390,320,568,844].includes(width))||width===390)await p.screenshot({path:out+'/seat-'+id+'-'+width+'.jpg',quality:90,scale:'css'});
}
if(id==='blockzushi'){
 await p.setViewportSize({width:320,height:568});
 await p.tap('#diffSeg button[data-d=hard]');
 if(!(await p.locator('#diffSeg button[data-d=hard]').evaluate(b=>b.classList.contains('on'))))throw Error('difficulty selection');
 await p.tap('#startBtn');await p.waitForSelector('#titleOv',{state:'hidden'});
 if(!await p.locator('#controls #diffSeg').count())throw Error('missing selector after launch');
 console.log(id,'hard start OK');
}
if(id==='rpg'){
 await p.setViewportSize({width:568,height:320});
 await p.tap('#title-menu button:first-child');await p.waitForSelector('#slot-panel');
 await p.tap('#slot-panel > button:last-child');await p.waitForSelector('#title-menu');
 await p.evaluate(()=>{localStorage.setItem('mrise_unified_v1',JSON.stringify({name:'QA',badges:[],party:[]}));refreshContBtn()});
 await p.tap('#btn-cont');await p.waitForSelector('#slot-panel');
 if(await p.isVisible('#title-menu'))throw Error('overlapping save slots');
 await p.tap('#slot-panel > button:last-child');await p.waitForSelector('#title-menu');
 console.log(id,'slots OK');
}
if(music){
await p.setViewportSize({width:390,height:844});await p.waitForTimeout(320);
const btn=p.locator('#pwLiveSpecChip button');if(await btn.isVisible()){await btn.tap({timeout:4000});if(await btn.getAttribute('aria-pressed')!=='false')throw Error('Spectator toggle');await btn.tap({timeout:4000})}
{await p.tap('#optBtn');await p.waitForSelector('#optSheet.open');await p.tap('#optClose');console.log(id,'settings OK')}
}
if(errors.length)throw Error(errors.join(' '))
}catch(e){process.exitCode=1;console.log(id,'FAILED',e.message.slice(0,180))}finally{await p.close()}
}
}finally{await b.close()}})()
