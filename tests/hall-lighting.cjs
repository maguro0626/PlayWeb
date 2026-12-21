// Separate from the walk benchmark. Compare the first rendered frame of the
// two presets at the same location, then exercise the actual slow-GPU path.
const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const base=process.env.PW_BASE||'http://127.0.0.1:3037/';
assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+\/$/);
const out=process.env.PW_PROOF||'hall-lighting';
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  const errors=[];
  try{
    for(const [width,height] of [[390,844],[844,390]])for(const preset of ['light','high']){
      const p=await b.newPage({viewport:{width,height},deviceScaleFactor:2,isMobile:true,
        hasTouch:true,locale:'ja-JP',serviceWorkers:'block'});
      p.setDefaultTimeout(90000);
      p.on('pageerror',e=>errors.push(e.message.slice(0,500)));
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,500))});
      await p.addInitScript(q=>localStorage.pw_hall_quality=q,preset);
      await p.goto(base+'arcade.html',{waitUntil:'domcontentloaded'});
      await p.waitForFunction(()=>window.PWArcade3D?.active);
      await p.evaluate(()=>{
        const real=PWArcade3D.frame;
        window.restoreHall=()=>{PWArcade3D.frame=real};
        // Pose a single offline NPC directly behind the player. Deliberately
        // freeze the first picture only. Do not count it as a timing sample.
        const npc={id:'npc-check',npc:true,name:'位置確認',x:2555,y:1198,
          state:'idle',face:1,walkPh:0,avatar:{style:0,hair:3,body:1}};
        PWArcade3D.frame=st=>{
          if(window.held)return;
          st.folks=[npc,...st.folks.filter(f=>f.id==='me')];
          real(st);
          if(!window.first){
            window.first={level:PWRenderStats.level,dpr:PWRenderStats.dpr,...PWArcade3D.info()};
            window.held=true;
          }
        };
      });
      await p.tap('#gateOffline');
      await p.waitForFunction(()=>window.held);
      const shot=async name=>p.screenshot({path:out+'/'+name+'-'+width+'.jpg',quality:95,scale:'device'});
      const data=await p.evaluate(()=>window.first);
      console.log(width,preset,data);
      assert.equal(data.level,preset==='light'?1:0);
      await shot(preset);
      await p.evaluate(()=>window.held=false);
      if(preset==='high'){
        // On SwiftShader check the real-time progression, including an
        // independent observation of the renderer's actual shadow flag.
        await p.evaluate(()=>{
          window.samples=[];
          const draw=THREE.Scene.prototype.onAfterRender;
          THREE.Scene.prototype.onAfterRender=function(r,s,c){
            if(this.fog&&c.isPerspectiveCamera&&samples.at(-1)?.level!==PWRenderStats.level){
              samples.push({level:PWRenderStats.level,dpr:r.getPixelRatio(),shadow:r.shadowMap.enabled});
            }
            return draw.apply(this,arguments)
          };
        });
        await p.waitForFunction(()=>window.samples.at(-1)?.level===3);
        const result=await p.evaluate(()=>({history:PWRenderStats.history,samples}));
        console.log('fallback',width,JSON.stringify(result));
        assert.deepEqual(result.history.slice(0,3).map(f=>f.level),[0,1,2]);
        assert(result.history.slice(0,3).every(f=>f.fps<24));
        const levels=result.samples;
        assert(levels.at(-1).dpr<data.dpr&&!levels.at(-1).shadow);
        assert(levels.some(s=>s.level===2&&s.shadow));
        await shot('fallback');
      }else{
        await p.evaluate(()=>restoreHall());
        await p.tap('#viewHall');
        await p.waitForFunction(()=>localStorage.pw_hall_view==='wide');
        await p.waitForTimeout(1700);await shot('wide');
        await p.tap('#viewHall');
        await p.waitForFunction(()=>localStorage.pw_hall_view==='close');
        await p.tap('#dressBtn');await p.waitForSelector('#dressPreview.model');
        const styles=p.locator('#styleRow button');
        const last=styles.last();await last.scrollIntoViewIfNeeded();
        await p.waitForTimeout(320);
        const ok=await last.evaluate(el=>{
          const r=el.getBoundingClientRect();
          return r.width>=44&&r.height>=44&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        });
        assert(ok,'last style must be reachable');
        await shot('scroll');
        await styles.nth(13).tap();
        await p.waitForFunction(()=>savedAvatar.style===13&&!previewPending);
        console.log('scroll and style 13 OK',width);
        await p.tap('#dressClose');
        await p.waitForSelector('#dressPop.open',{state:'detached'});
        await p.evaluate(()=>new Promise(resolve=>warpTo(2555,1070,resolve)));
        await p.waitForFunction(()=>document.querySelector('#proxChip.show #proxSit')?.textContent.includes('踊る'));
        await p.waitForTimeout(650);
        const coins=()=>p.evaluate(()=>PWCurrency.balance());
        const start=await coins();
        await p.tap('#proxSit');await p.waitForFunction(()=>danceUntil>Date.now());
        await p.waitForFunction(c=>PWCurrency.balance()>=c+200,start,{timeout:12000});
        await shot('dance');assert.equal(await coins(),start+200);
        const until=await p.evaluate(()=>danceUntil);
        await p.tap('#proxSit');await p.waitForFunction(t=>danceUntil>t,until);
        await p.waitForTimeout(2200);assert.equal(await coins(),start+200);
        console.log('dance + daily reward, no duplicates',width,start,await coins());
      }
      await p.close();assert.deepEqual(errors,[]);
    }
  }finally{console.log('errors',errors);await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
