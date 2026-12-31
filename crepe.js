(()=>{
 'use strict';
 const $=id=>document.getElementById(id),{clamp,foods,icons,tau}=CrepeArt;
 const {PI,sin,cos,min,max,atan2,hypot}=Math;
 const paths={
   shop:'M3 10v11h18V10M8 21v-7h6v7M2 9l2-6h16l2 6a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0M7 9l1-6m4 6V3m5 6-1-6',
   next:'M9 5l7 7-7 7',whisk:'M4 20l7-7M9 12c0-6 8-13 12-9s-3 12-9 12zM11 13l8-8M3 19l2 2',
   duel:'M3 20v-2c0-6 11-6 11 0v2H3M5 7a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M15 4a3.5 3.5 0 0 1 0 7m2 3q4 0 4 6h-4',
   book:'M12 6Q8 3 2 5v15q6-2 10 0 4-2 10 0V5q-6-2-10 1v14M5 9h4m-4 4h3m7-4h4m-4 4h3',
   home:'M3 10l9-8 9 8M5 9v12h14V9M10 21v-7h4v7',on:'M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6M19 6q6 6 0 12',
   off:'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',undo:'M9 5l-6 6 6 6m-6-6h12q6 0 6 5v3',
   camera:'M3 7h4l2-3h6l2 3h4v13H3zM8 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
   fire:'M12 2Q20 8 20 14A8 8 0 0 1 4 14l2-5 2 3q4-3 4-10M12 13q-6 8 0 9 6-1 0-9'
 };
 const svg=id=>'<svg aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24"><path d="'+paths[id]+'"/></svg>';
 document.querySelectorAll('[data-icon]').forEach(e=>e.insertAdjacentHTML('afterbegin',svg(e.dataset.icon)));
 const key='crepe_biyori_v1',box=$('box'),station=$('station'),guide=$('guide'),g=guide.getContext('2d');
 const viewKey='pw_view_crepe_biyori';
 function read(k){try{return localStorage.getItem(k)}catch{return ''}}
 function write(k,v){try{localStorage.setItem(k,v);return true}catch{return false}}
 function stored(){
   try{const v=JSON.parse(read(key));if(v&&Array.isArray(v.album)&&Number.isSafeInteger(v.count))return v}catch{}
   return {count:0,album:[],best:0}
 }
 const orders=[
   ['いちごホイップ',[0,1,6]],['バナナショコラ',[0,2,6]],['森のベリー',[1,4,7,9]],['南国ハニー',[0,3,2,8]],
   ['ベリーミルク',[0,5,1,7]],['チョコミント',[5,6,9,10]],['お花畑',[0,3,4,8,11]],['いちごパフェ',[0,1,5,6,10]],
   ['夜空のアイス',[5,4,6,11]],['フルーツ日和',[0,1,2,3,4,8]],['海辺のバカンス',[5,2,3,9,11]],['店長のお気に入り',[0,1,5,6,9,11]]
 ];
 const baseNames=['プレーン','ココア','抹茶'];
 let match;
 let sound=read('biyori_sound')!=='off',ac,noise;
 function wake(){
   if(!sound||!window.AudioContext)return;
   try{ac??=new AudioContext();if(ac.state==='suspended')ac.resume().catch(()=>{})}catch{}
 }
 function note(freq=600,len=.12,delay=0,volume=.065){
   if(!ac||!sound)return;
   const o=ac.createOscillator(),v=ac.createGain(),t=ac.currentTime+delay;
   o.frequency.value=freq;o.frequency.exponentialRampToValueAtTime(freq*1.16,t+.034);
   v.gain.setValueAtTime(.001,t);v.gain.exponentialRampToValueAtTime(volume,t+.01);v.gain.exponentialRampToValueAtTime(.001,t+len);
   o.connect(v).connect(ac.destination);o.start(t);o.stop(t+len+.01)
 }
 function rustle(pitch,len,vol=.15){
   if(!ac||!sound)return;
   if(!noise){noise=ac.createBuffer(1,ac.sampleRate,ac.sampleRate);const arr=noise.getChannelData(0);for(let j=0;j<arr.length;j++)arr[j]=Math.random()*2-1}
   const src=ac.createBufferSource(),eq=ac.createBiquadFilter(),v=ac.createGain(),t=ac.currentTime;
   src.buffer=noise;src.loop=true;eq.type='bandpass';eq.frequency.value=pitch;
   src.connect(eq).connect(v).connect(ac.destination);v.gain.setValueAtTime(.001,t);v.gain.linearRampToValueAtTime(vol,t+.034);v.gain.exponentialRampToValueAtTime(.001,t+len);
   src.start(t);src.stop(t+len)
 }
 const chime=()=>[523,659,784,1046].forEach((f,i)=>note(f,.32,.09*i));
 function soundIcon(){$('sound').innerHTML=svg(sound?'on':'off');$('sound').setAttribute('aria-pressed',String(sound))}
 soundIcon();$('sound').onclick=()=>{sound=!sound;write('biyori_sound',sound?'on':'off');soundIcon();wake();note()};
 $('shop').addEventListener('contextmenu',e=>e.preventDefault());
 $('shop').addEventListener('pointerdown',wake,{passive:true});
 const models={},metrics={fps:0,calls:0,level:0};
 let mode=read(viewKey)==='2d'?'2d':'3d',render,s,player1,albumIndex=0,notice=0,pointer,dirty=false,turn=0;
 let W,H,R,D,prev=0,delta=0,frames=0,elapsed=0,anim=0,lastDrag;
 const lite=()=>models['2d']??=CrepeScene.create2D($('world'));
 const load=()=>import('./lib/three185/three.module.min.js');
 let three;
 function prefetch(){three??=load().catch(()=>null)}
 function showMode(){$('view').textContent=mode.toUpperCase()}
 showMode();if(mode==='3d')prefetch();
 function popup(text,ms=1350){
   clearTimeout(notice);const p=$('popup');p.textContent=text;
   if(text){p.animate([{transform:'translate(-50%,10px) scale(.8)'},{transform:'translate(-50%,0) scale(1)'}],{duration:210,easing:'ease-out'});notice=setTimeout(()=>p.textContent='',ms)}
 }
 async function setWorld(){
   const token=++turn;
   if(!render)$('warming').hidden=false;
   await CrepeArt.ready;if(token!==turn||!s)return;
   if(mode==='3d'&&!models['3d']){
     prefetch();const T=await three;if(token!==turn||!s)return;
     try{
       if(!T||!window.WebGL2RenderingContext)throw Error();
       const probe=document.createElement('canvas');if(!probe.getContext('webgl2'))throw Error();
       probe.getContext('webgl2').getExtension('WEBGL_lose_context')?.loseContext();
       const r=CrepeScene.create3D(T,$('world'));models['3d']=r;
       r.screen.addEventListener('webglcontextlost',e=>{e.preventDefault();delete models['3d'];if(mode==='3d'){mode='2d';showMode();if(s){setWorld();popup('軽量表示に切り替えました')}}})
     }catch{mode='2d';showMode();popup('この端末では軽量2Dで遊べます',2400)}
   }
   render=mode==='2d'?lite():models['3d'];
   $('world').replaceChildren(...(render.backdrop?[render.backdrop,render.screen]:[render.screen]));
   metrics.level=render.level||0;metrics.fps=frames=elapsed=0;resize();prev=0;animate()
 }
 $('view').onclick=()=>{
   mode=mode==='3d'?'2d':'3d';write(viewKey,mode);showMode();
   if(mode==='3d')prefetch();if(s)setWorld()
 };
 function resize(){
   W=station.clientWidth;H=station.clientHeight;if(!W||!H||!render)return;
   R=CrepeScene.size(W,H);D=min(2,devicePixelRatio);
   guide.width=W*D;guide.height=H*D;render.resize(W,H);dirty=true;animate()
 }
 new ResizeObserver(resize).observe(station);
 const picture=i=>'<img draggable="false" alt="" src="'+icons[i]+'">';
 function button(p,id,label,cb,cls=''){
   const b=document.createElement('button');b.id=id;b.innerHTML=label;b.className=cls;
   b.onclick=()=>{wake();note(466,.08,0,.038);cb()};p.appendChild(b);return b
 }
 function modal(title,description,buttons){
   box.replaceChildren();const h=document.createElement('h2');h.textContent=title;box.append(h);
   if(description){const p=document.createElement('p');p.textContent=description;box.append(p)}
   buttons.forEach(([label,action,primary],i)=>button(box,'dialog'+i,label,()=>{box.close();action?.()},primary?'primary':''));
   box.showModal();resetClock()
 }
 function resetClock(){prev=0;delta=0;elapsed=frames=0;pointer=null;releaseTool();if(s)animate()}
 box.onclose=resetClock;
 document.addEventListener('visibilitychange',resetClock);
 window.PWAccount?.onOverlayChange?.(resetClock);
 function home(){
   s=null;turn++;popup('');$('kitchen').hidden=true;$('home').hidden=false;
   $('saved').textContent=stored().album.length;resetClock()
 }
 $('back').onclick=()=>{
   if(match){modal('対戦から退出しますか？','ゲーセンに戻ります。',[['続ける',null,true],['退出する',match.exit]]);return}
   if(s.phase==='result'||s.phase==='album'||s.phase==='weigh'||(!s.chef&&s.phase==='pour'&&!s.pour&&s.player===1))home();
   else modal('メニューに戻りますか？','作りかけのクレープは保存されません。',[['続ける',null,true],['メニューに戻る',home]])
 };
 function openAlbum(){
   const {album,best,count}=stored();
   modal('マイアルバム',album.length?'お店で '+count+' 枚 ／ 最高 '+best+' 点　・　最新12枚':'完成したクレープがここに並びます。',[['閉じる']]);
   album.forEach((item,i)=>{
     const b=button(box,'entry'+i,'',()=>{box.close();review(i)},'record');
     const a=document.createElement('span');a.innerHTML=[...new Set(item.drops.map(d=>d.i))].slice(0,4).map(picture).join('');b.append(a,document.createTextNode(item.kind==='free'?'自由作品':item.score+' 点'),document.createTextNode('›'));
     box.insertBefore(b,$('dialog0'))
   })
 }
 $('album').onclick=openAlbum;
 function review(i){
   const a=stored().album[i];if(!a)return home();
   albumIndex=i;begin(a.kind,a.order,1,a)
 }
 const handsOn=['weigh','mix','pour','spread','bake','turn','decorate','wrap'];
 function startCraft(copy={},base=0){
   const {flour=100,milk=200,egg=2,sugar=15,temp=180}=copy,portion=min(copy.portion||70,110);
   begin('free',null,1,null,{flour,milk,egg,sugar,portion,temp,blend:0,side:0,wx:0,wy:0},base)
 }
 function refresh(){dirty=true;animate()}
 function slider(el,id,label,value,min,max,step,unit,cb,short=false){
   const field=document.createElement('label');field.className='slider'+(short?' short':'');
   field.innerHTML=label+'<input type="range" id="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"><output>'+value+unit+'</output>';
   const input=field.querySelector('input');
   input.setAttribute('aria-label',label);
   if(el.className==='measures')field.append(input);
   input.oninput=()=>{field.querySelector('output').value=input.value+unit;cb(+input.value);refresh()};
   el.append(field)
 }
 function choice(el,names,id,value,change){
   names.forEach((name,i)=>{
     const b=button(el,id+i,name,()=>{change(i);ui();refresh()},value===i?'picked':'');
     b.setAttribute('aria-pressed',String(value===i))
   })
 }
 // Relative hydration and areal density. More flour or a larger ladleful
 // makes the centre thicker. Milk and mixing make it easier to spread.
 function body(c){return clamp(3*c.flour/(c.milk+50*c.egg),.61,1.7)}
 function density(c){return body(c)<.85?'さらさら':body(c)>1.2?'もったり':'なめらか'}
 function craftHeader(el){
   const c=s.chef,p=s.phase;
   if(p==='slice'){
     const counter=document.createElement('span');counter.className='readout';
     counter.textContent=foods[s.active][0]+'　'+s.slices.length+' 枚';el.append(counter);
     button(el,'recut','切り直す',()=>{s.slices=[];s.chop=0;ui();refresh()})
   }else if(p==='weigh')choice(el,baseNames,'base',s.base,i=>s.base=i);
   else if(p==='mix')el.innerHTML='<span class="summary">薄力粉 '+c.flour+' g　牛乳 '+c.milk+' ml<br>卵 '+c.egg+' 個　砂糖 '+c.sugar+' g</span>';
   else if(['pour','spread','bake','turn'].includes(p))toolBar(el,p);
   else if(p==='lift'){
     el.innerHTML='<span class="readout">'+baseNames[s.base]+'　・　'+c.portion+' ml</span>'
   }else if(p==='decorate')editBar(el);
   else if(p==='wrap'){
     choice(el,['赤しま','ミント','カカオ'],'paper',s.paper,i=>s.paper=i);
     button(el,'face',c.reverse?'裏を上':'表を上',()=>{c.reverse=!c.reverse;header();refresh()})
   }
   else el.innerHTML='<span class="summary">'+baseNames[s.base]+'　薄力粉 '+c.flour+' g　牛乳 '+c.milk+' ml<br>卵 '+c.egg+' 個　砂糖 '+c.sugar+' g　生地 '+c.portion+' ml</span>'
 }
 function craftUI(tools,act){
   const c=s.chef,p=s.phase;
   if(p==='slice'){
     $('num').textContent='下ごしらえ';
     const full=s.slices.length>=5;
     info(full?'準備完了！　盛り付けよう':'果物を上から下になぞって切ろう');
     slider(tools,'width','切る厚さ',s.thickness,3,12,1,' mm',v=>s.thickness=v);
     act('cancelCut','戻る',()=>{s.chop=0;phase('decorate')});
     act('chop','切る',cutFruit).disabled=full;
     act('useCut','使う',()=>{
       s.stock[s.active]=[...s.slices];s.chop=0;phase('decorate')
     },true).disabled=!s.slices.length
   }else if(p==='weigh'){
     tools.className='measures';
     const update=()=>info('配合を決めよう　・　'+density(c));update();
     for(const [id,name,min,max,step,unit] of [
       ['flour','薄力粉',70,150,5,' g'],['milk','牛乳',120,300,10,' ml'],
       ['egg','卵',1,3,1,' 個'],['sugar','砂糖',0,40,5,' g']])
       slider(tools,id,name,c[id],min,max,step,unit,v=>{c[id]=v;update()});
     act('reset','基本の配合',()=>startCraft({},s.base));
     act('mix',svg('whisk')+' 混ぜる',()=>phase('mix'),true)
   }else if(p==='mix'){
     info('ボウルの中で円を描いて混ぜよう');
     meter();act('weigh','配合',()=>{c.blend=0;s.auto=0;phase('weigh')});
     act('autoMix','おまかせ',()=>{s.auto=1;$('autoMix').disabled=true;animate()});
     act('rest','鉄板へ',()=>{s.auto=0;phase('pour')},true);updateBlend()
   }else if(p==='pour'){
     info(s.pan.butter?'バターを滑らせて鉄板になじませよう':'鉄板をタップして好きな位置に注ごう');
     slider(tools,'portion','生地',c.portion,40,110,5,' ml',v=>{if(!s.pouring){c.portion=v;header()}});
     act('remix','混ぜ直す',()=>phase('mix'));
     act('pour','生地を流す',pour,true)
   }else if(p==='spread'||p==='bake')workIron(tools,act);
   else if(p==='turn'){
     info('ヘラで裏返しています…')
   }else return false;
   return true
 }
 function updateBlend(){
   const q=s.chef.blend;
   $('bar').style.width=q*100+'%';$('value').textContent=Math.round(q*100)+' %';
   $('rest').disabled=q<.55;
   if(q>=1){s.auto=0;$('autoMix').disabled=true;info('だまが消えて、とろりと均一に！')}
   else if(q>=.55)info('もう少し混ぜると、だまが消えるよ')
 }
 function stir(x,y,work){
   const c=s.chef,k=.73/max(.73,hypot(x,y)),old=c.blend;
   c.wx=x*k;c.wy=y*k;
   c.blend=clamp(c.blend+work/(12*body(c)**.45));
   if(old<1&&c.blend>=1)note(930,.26);
   if(work&&performance.now()-(s.whisk??-200)>140){rustle(950,.28,.19);s.whisk=performance.now()}
   updateBlend();dirty=true
 }
 function flip(){
   if(s.phase!=='bake'||s.chef.side)return;
   s.chef.front=s.heat;s.pan.peek=false;s.pan.drag=0;s.pan.press=null;s.turning=0;rustle(1800,.45);phase('turn')
 }
 function cutFruit(){
   if(s.slices.length>=5||s.chop>0)return;
   s.slices.push(s.thickness);s.chop=.001;rustle(700,.12,.23);note(182,.073,.03);
   ui();refresh()
 }
 function craftInput(x,y,start){
   const c=s.chef;
   if(s.phase==='slice'){
     if(start){pointer.y=y;pointer.x=x}
     else if(!pointer.cut&&pointer.y-y>.46&&pointer.y>-.1&&y<.21&&Math.abs(pointer.x+.27)<.61){
       pointer.cut=true;cutFruit()
     }
   }else if(s.phase==='mix'){
     const length=start?0:min(.6,hypot(x-pointer.x,y-pointer.y));
     if(hypot(x,y)<1.03)stir(x,y,length);
     pointer.x=x;pointer.y=y
   }
 }
 function stove(){
   const c=s.chef;
   if(s.phase==='slice'&&s.chop){
     s.chop+=fixed*3.2;if(s.chop>=1)s.chop=0;dirty=true
   }else if(s.phase==='mix'&&s.auto){
     stir(.54*cos(s.t*9),.54*sin(s.t*9),fixed*5)
   }else if(s.phase==='turn'){
     s.turning=min(1,s.turning+fixed*1.33);
     if(s.turning>=1){
       s.turning=0;c.side=1;s.heat=0;s.goal=.48;s.ready=false;
       s.pan.theta=s.pan.target=-s.pan.theta;iron.start(s);phase('bake');rustle(4300,.53,.13)
     }
   }else return false;
   return true
 }
 const iron=CrepeIron;
 function toolBar(el,p){
   const h=s.pan;
   if(p==='pour'){
     button(el,'butter',h.butter?'バターをしまう':'バターを塗る',()=>{
       h.butter=!h.butter;ui();refresh()
     },h.butter?'picked':'');
     const b=document.createElement('span');b.className='readout';
     b.textContent=baseNames[s.base]+' ・ '+density(s.chef);el.append(b)
   }else if(p==='spread'){
     slider(el,'force','力加減',h.force,10,95,5,'%',v=>h.force=v);
     button(el,'extra','＋5 ml',()=>{
       if(h.portion>=125||s.auto)return;
       const t=h.tool;
       iron.dab(h,clamp(t.x,-.72,.72),clamp(t.y,-.72,.72),5);
       s.chef.portion=h.portion;h.relax=12;iron.measure(s);rustle(450,.24);updateMeter();refresh()
     })
   }else{
     if(p==='bake')button(el,'hold',h.off?'再加熱':'火を止める',()=>{
       h.off=!h.off;header();updateMeter();refresh()
     },h.off?'picked':'');
     slider(el,'temp','火力',s.chef.temp,135,225,5,'℃',v=>s.chef.temp=v);
     const temp=document.createElement('span');temp.id='actual';temp.className='readout';el.append(temp);
     temp.textContent='鉄板 '+Math.round(h.actual)+'℃'
   }
 }
 function ironMeter(){
   const p=s.pan;
   if(s.phase==='spread'){
     const ready=s.cover>=.22;
     $('bar').style.width=s.cover*100+'%';
     const mm=pointer&&p.probe!=null?p.h[p.probe]:p.thick;
     $('value').textContent=Math.round(s.cover*100)+'%　'+(pointer&&p.probe!=null?'手元':'平均')+mm.toFixed(1)+' mm';
     $('fire').disabled=!ready||!!s.auto;$('help').disabled=!!s.auto;
     $('extra').disabled=p.portion>=125||!!s.auto;$('again').disabled=!!s.auto;
     info(s.auto?'生地を薄く均一にしています':s.cover>.85?'ムラをならそう　均一さ '+Math.round(100*p.even)+'%':ready?'厚い所から薄い所へ伸ばそう':'中心から外へ、円を描いて伸ばそう')
   }else if(s.phase==='bake'){
     const dark=Math.round(p.scorched*100);
     $('needle').style.left=s.heat*100+'%';
     const readout=p.off?'加熱停止':'鉄板 '+Math.round(p.actual)+'℃';
     if($('actual').textContent!==readout)$('actual').textContent=readout;
     const state=dark>4?'焦げ '+dark+'%':s.heat<s.goal-s.zone?'焼き中':s.heat<=s.goal+s.zone?'食べ頃':'こんがり';
     $('value').textContent=p.seconds.toFixed(1)+' 秒　'+state;
     info(p.off?(s.heat>=1?'焦げすぎ防止で加熱停止':'火を止めて焼き目を確認中'):p.peek?'手前の焼き目を確認中':p.press?'ヘラで押さえています':dark>4?'火を弱めるか、鉄板から離そう':s.chef.side?'泡を押さえて、好みの焼き色に':'泡を押す・手前から上に払って返す')
   }
 }
 function resetFilm(){
   const h=s.pan;
   h.tool={x:h.cx,y:h.cy,a:0};h.relax=0;h.probe=null;
   s.chef.portion=h.portion=h.initial;
   iron.pool(h,s.chef,1);iron.measure(s);updateMeter();refresh()
 }
 function startSide(){
   s.auto=0;iron.start(s);phase('bake');rustle(5400,.75,.13)
 }
 function workIron(tools,act){
   const p=s.pan,c=s.chef;
   if(s.phase==='spread'){
     act('again','やり直し',resetFilm);
     act('help','おまかせ',()=>{s.auto=2;p.relax=0;updateMeter();animate()});
     act('fire',svg('fire')+'焼き始める',startSide,true);meter()
   }else{
     act('peek',p.peek?'戻す':'端を見る',()=>{
       p.peek=!p.peek;$('peek').textContent=p.peek?'戻す':'端を見る';$('peek').classList.toggle('picked',p.peek);
       rustle(1200,.18,.085);refresh()
     });
     act('quarter','90°回す',()=>{if(p.target===p.theta){p.target+=PI/2;p.peek=false;$('peek').textContent='端を見る';$('peek').classList.remove('picked');rustle(1400,.35,.11);refresh()}});
     if(c.side)act('stop','鉄板からおろす',lift,true);
     else act('flip','裏返す ↑',flip,true);
     meter(true)
   }
 }
 function ironInput(x,y,start,ms){
   const p=s.pan,h=pointer;
   if(s.phase==='pour'&&!s.pouring){
     if(p.butter){
       const steps=start?1:Math.ceil(hypot(x-h.x,y-h.y)*19);
       for(let j=1;j<=steps;j++)iron.butter(p,start?x:h.x+(x-h.x)*j/steps,start?y:h.y+(y-h.y)*j/steps);
       if(ms-(p.hiss||-200)>110){rustle(5700,.26,.088);p.hiss=ms}
     }else if(start&&hypot(x,y)<1.06){
       const a=min(1,.37/max(.001,hypot(x,y)));p.cx=x*a;p.cy=y*a;pour()
     }
   }else if(s.phase==='spread'&&!s.auto){
     const k=min(1,1.07/max(.001,hypot(x,y)));x*=k;y*=k;
     if(start){p.tool={x,y,a:atan2(y,x)};p.probe=iron.index(x,y)}
     else{
       const speed=hypot(x-h.x,y-h.y)/max(.01,(ms-h.ms)*.001);
       iron.stroke(p,s.chef,h.x,h.y,x,y,(ms-h.ms)*.001);iron.measure(s);
       if(speed>.12&&ms-(p.scrape||-150)>82){
         p.scrape=ms;rustle(360+min(speed*190,1000),.16,.07+p.force*.001)
       }
     }
     updateMeter()
   }else if(s.phase==='bake'){
     if(start){h.startY=y;h.hook=y<-.47&&Math.abs(x)<.92}
     const liftBy=y-h.startY;
     if(!s.chef.side&&liftBy>.45){p.press=null;flip();return}
     if(h.hook){p.drag=clamp((liftBy+.04)*2.7);p.press=null}
     else if(iron.press(p,x,y,s.chef.side)){
       const old=p.pressed;iron.flatten(p,s.chef);
       if(p.pressed>old)note(230,.07,0,.05);
       if(start)rustle(1800,.19,.07)
     }
   }
   h.x=x;h.y=y;h.ms=ms
 }
 function releaseTool(){
   const p=s?.pan;
   if(p){p.press=null;p.drag=0;if(s.phase==='spread')updateMeter()}
 }
 function ironStep(){
   const p=s.pan;
   if(s.phase==='spread'){
     if(s.auto){
       s.auto=max(0,s.auto-fixed);iron.assist(s,fixed);
       if(!s.auto){p.relax=0;note(860)}
     }else if(!pointer&&p.relax>0){
       iron.rest(p,s.chef);iron.measure(s)
     }else return false;
     updateMeter();dirty=true;return true
   }
   if(s.phase!=='bake')return false;
   const before=p.pressed;iron.tick(s,fixed);
   if(p.pressed>before){note(230,.057,0,.046);rustle(2800,.09,.12)}
   if(!s.ready&&s.heat>=s.goal-s.zone){s.ready=true;note(890,.23)}
   if(!p.off&&Math.floor(5*s.t)!==Math.floor(5*(s.t-fixed)))rustle(3200+Math.random()*1800,.41,(.023+.061*(1-s.heat))*(p.actual/180));
   updateMeter();
   if(s.heat>=1&&!p.off){p.off=true;header();$('hold').disabled=true;updateMeter();note(345,.35)}
   return true
 }
 function remember(){
   if(!s.chef)return;
   s.history.push(JSON.stringify(s.drops));if(s.history.length>24)s.history.shift()
 }
 function unselect(){s.selected=null;s.moving=false}
 function editBar(el){
   const d=s.selected;
   button(el,'move',s.moving?'＋ のせる':'動かす',()=>{
     s.moving=!s.moving;s.selected=s.moving?s.drops.at(-1):null;ui();refresh()
   },s.moving?'picked':'');
   const scale=d?.size??s.scale;
   slider(el,'scale',d?.pts||(!d&&s.active>=6&&s.active<=8)?'太さ':'大きさ',Math.round(scale*100),50,180,5,'%',v=>{
     if(d)d.size=v/100;else s.scale=v/100
   },true);
   if(d){
     $('scale').onpointerdown=remember;
     button(el,'rotate','回転',()=>{
       remember();d.a+=PI/8;
       if(d.pts)d.pts=d.pts.map(([x,y])=>[d.x+(x-d.x)*cos(PI/8)-(y-d.y)*sin(PI/8),d.y+(y-d.y)*cos(PI/8)+(x-d.x)*sin(PI/8)]);
       ingredients();refresh()
     })
   }else if(!s.moving){
     if(s.active>=1&&s.active<=3)button(el,'cut','包丁で切る',()=>{
       s.slices=[];s.chop=0;phase('slice')
     });
     else if(!s.active)button(el,'pipe',s.pipe?'絞り線':'花しぼり',()=>{s.pipe=!s.pipe;header();ingredients()});
     else button(el,'angle','角度 '+(s.angleStep*45)+'°',()=>{s.angleStep=(s.angleStep+1)%8;header()})
   }
 }
 function moveFood(x,y,start){
   if(start){
     let best=.21;
     s.selected=null;
     for(const d of s.drops){
       const length=d.pts?min(...d.pts.map(([u,v])=>hypot(u-x,v-y))):hypot(d.x-x,d.y-y);
       if(length<=best){s.selected=d;best=length}
     }
     if(s.selected){remember();pointer.dx=x-s.selected.x;pointer.dy=y-s.selected.y}
     header();ingredients();return
   }
   const d=s.selected;if(!d)return;
   let u=x-pointer.dx,v=y-pointer.dy;
   const factor=min(1,.94/max(.001,hypot(u,v)));u*=factor;v*=factor;
   if(d.pts)d.pts=d.pts.map(([a,b])=>[a+u-d.x,b+v-d.y]);
   d.x=u;d.y=v;dirty=true
 }
 function begin(kind,order,player=1,replay,chef,base=0){
   if (!replay && kind !== 'watch' && player === 1) window.PWPlays?.start('crepe_biyori');
   wake();note(640);note(840,.15,.09);popup('');resetClock();
   const v=stored();if(order==null)order=kind==='duel'?Math.floor(Math.random()*orders.length):v.count%orders.length;
   s={kind,player,order,chef,scale:1,history:[],stock:{},thickness:6,paper:0,angleStep:0,spin:0,tilt:0,zoom:1,phase:chef?'weigh':'pour',t:0,pour:0,angle:PI/2,edge:new Array(64).fill(0),heat:0,base,cover:0,
     goal:kind==='free'?.64:[.64,.71,.55][order%3],zone:kind==='free'||order<3?.115:.075,
     serve:0,active:kind==='free'?0:orders[order][1][0],drops:[],fold:0,auto:0,born:Date.now(),coins:0};
   $('waiting')?.remove();if(box.open)box.close();
   if(replay&&kind==='online')Object.assign(s,replay);
   else if(replay)Object.assign(s,replay,{phase:'album',fold:replay.fold??1,serve:1,pour:1,edge:replay.edge||new Array(64).fill(replay.cover)});
   if(s.chef)s.pan=replay?iron.restore(s.chef,replay.film):iron.create(s.chef);
   if(player===1)player1=null;
   $('home').hidden=true;$('kitchen').hidden=false;ui();setWorld()
 }
 $('craft').onclick=()=>startCraft();
 $('start').onclick=()=>begin('shop');
 $('free').onclick=()=>begin('free');
 $('duel').onclick=()=>modal('ふたり対決','ひとつの端末で交代して、同じ注文に挑戦！ 生地・焼き色・トッピングの合計点で勝負します。',[['1人目からスタート',()=>begin('duel'),true],['戻る']]);
 function header(){
   const [name,need]=orders[s.order],free=s.kind==='free';
   $('order').textContent=(['duel','online','watch'].includes(s.kind)&&s.phase!=='album'?s.player+'P　':'')+(s.chef?({weigh:'粉からつくる',mix:'生地づくり',pour:'生地を流す',bake:s.chef.side?'裏面を焼く':'表面を焼く',decorate:'盛り付け',wrap:'仕上げ'}[s.phase]||'手作りクレープ'):free?'自由につくる':name);
   const done=new Set(s.drops.map(d=>d.i));
   const recipe=$('recipe');
   recipe.className=s.chef?'skill':'';
   if(s.chef){recipe.replaceChildren();craftHeader(recipe);return}
   recipe.innerHTML=(s.kind==='online'&&s.phase!=='album'?'<div id="rival">相手<br>'+(s.rival||'準備中')+'</div>':'<div class="face"></div>')+(free?
     '<span>'+baseNames[s.base]+'生地で、お好きな一枚を！</span>':
     '<div class="requirements">'+need.map(i=>'<span class="treat '+(done.has(i)?'done':'')+'">'+picture(i)+foods[i][0]+'</span>').join('')+'</div>');
 }
 const stageNames=['pour','spread','bake','decorate','wrap'];
 function phase(name){s.phase=name;pointer=null;ui();dirty=true;animate()}
 function info(step){if($('step').textContent!==step)$('step').textContent=step}
 function meter(bake=false){
   $('tools').innerHTML='<div class="meter '+(bake?'fire':'')+'"><div id="bar"></div>'+(bake?'<i id="needle"></i>':'')+'</div><label id="value"></label>';
   if(bake){$('bar').style.left=(s.goal-s.zone)*100+'%';$('bar').style.width=s.zone*200+'%'}
   updateMeter()
 }
 function updateMeter(){
   if(s.pan)return ironMeter();
   if(s.phase==='bake'){
     $('needle').style.left=s.heat*100+'%';
     $('value').textContent=s.heat<s.goal-s.zone?'もう少し':s.heat<=s.goal+s.zone?'今だ！':s.heat<.94?'こんがり':'焦げそう'
   }else if(s.phase==='spread'){
     $('bar').style.width=s.cover*100+'%';$('value').textContent=Math.round(s.cover*100)+' %';
     $('fire').disabled=s.cover<(s.chef?.62:.97)||!!s.auto;$('help').disabled=!!s.auto||s.cover>=.99
   }
 }
 function ui(){
   const tools=$('tools'),actions=$('actions'),p=s.phase,idx=stageNames.indexOf(p);
   const act=(id,label,cb,pri=false)=>button(actions,id,label,cb,pri?'primary':'');
   tools.replaceChildren();tools.className='';actions.replaceChildren();header();
   $('num').textContent=p==='lift'?'03 / 05':idx<0?'FINISH':'0'+(idx+1)+' / 05';
   if(s.kind==='watch'){
     $('num').textContent='観戦';
     info(s.spec);
     act('watch','もう一人を見る',()=>match.togglePlayer(),true);
     act('leave','退出',match.exit);return
   }
   if(s.chef&&handsOn.includes(p))$('num').textContent='0'+(handsOn.indexOf(p)+1)+' / 08';
   if(s.chef&&(p==='lift'||(p==='bake'&&s.chef.side)))$('num').textContent='06 / 08';
   if(s.chef&&craftUI(tools,act))return;
   if(p==='pour'){
     info('鉄板を押して、生地を流そう');
     baseNames.forEach((name,i)=>button(tools,'base'+i,name,()=>{if(s.pour===0){s.base=i;ui()}},s.base===i?'picked':''));
     act('pour','生地を流す',pour,true)
   }else if(p==='spread'){
     info('外側をぐるっとなぞって広げよう');
     act('help','おまかせ',()=>{s.assisted=true;s.auto=1.6;$('help').disabled=true;animate()});
     act('fire',svg('fire')+' 焼きはじめる',()=>{s.auto=0;phase('bake');rustle(5400,.75,.12)},true);meter()
   }else if(p==='bake'){
     info('緑のところで火を止めよう！');
     meter(true);act('stop','火を止める',lift,true)
   }else if(p==='lift'){
     info('お皿にうつしています…')
   }else if(p==='decorate'){
     tools.className='grid';
     foods.forEach(([label],i)=>button(tools,'food'+i,picture(i)+label,()=>{s.active=i;unselect();header();ingredients();refresh()},'ing'));
     act('undo',svg('undo')+'戻す',()=>{
       if(s.chef){if(s.history.length)s.drops=JSON.parse(s.history.pop());s.selected=null}
       else s.drops.pop();
       header();ingredients();refresh()
     });
     if(s.chef)act('remove','外す',()=>{
       if(!s.selected)return;
       remember();s.drops.splice(s.drops.indexOf(s.selected),1);s.selected=null;
       header();ingredients();refresh()
     });
     act('wrap',(s.chef?'仕上げ':'包む')+svg('next'),()=>{unselect();popup('');phase('wrap')},true);
     ingredients()
   }else if(p==='wrap'){
     info(s.chef?'包み紙と焼き面を選ぼう':'左から右へスライドして包もう');
     act('edit','盛り直す',()=>{s.fold=0;s.rolling=false;phase('decorate')});
     if(s.chef)act('plate','皿盛り',()=>{s.fold=0;s.rolling=false;finish()});
     act('roll',s.chef?'包んで完成':'くるっと包む',roll,true)
   }else{
     const duel=s.kind==='duel',play=p==='result',free=s.kind==='free';
     info(free?'できあがり！':s.score+' 点　'+(s.score>=90?'大満足！':s.score>=70?'おいしい！':'できあがり！'));
     let desc=free?baseNames[s.base]+'生地　・　'+s.drops.length+' トッピング':
       '生地 '+s.points[0]+'　焼き色 '+s.points[1]+'　注文 '+s.points[2];
     if(s.coins)desc+='　+'+s.coins+' 枚';
     if(play&&duel&&s.player===2){
       info(player1===s.score?'引き分け！':(player1>s.score?'1P':'2P')+' の勝ち！');
       desc='1P　'+player1+' 点　　2P　'+s.score+' 点'
     }
     if(free){
       info('完成！　指で回して眺めよう');
       $('recipe').classList.add('showcase');
       slider(tools,'zoom','拡大',100,85,180,5,'%',v=>s.zoom=v/100);
       button(tools,'center','正面',()=>{s.spin=0;s.zoom=1;s.tilt=0;ui();refresh()})
     }else {tools.innerHTML='<div class="stats"></div>';tools.firstChild.textContent=desc}
     const photo=act('photo',svg('camera'),snapshot);photo.className='photo';photo.setAttribute('aria-label','写真を保存');
     if(s.kind==='online'&&play){
       act('leave','ゲーセンに戻る',match.exit,true);
     }else if(play){
       if(!duel||s.player===2)act('menu','メニュー',home);
       if(duel&&s.player===1)act('other','2人目に交代',()=>{player1=s.score;begin('duel',s.order,2)},true);
       else act('next',duel?'もう一戦':free?'もう一枚':'次の注文',()=>s.chef?startCraft(s.chef,s.base):begin(s.kind),true)
     }else{
       act('list','一覧',()=>{home();openAlbum()});
       act('more','次の一枚',()=>review((albumIndex+1)%stored().album.length),true)
     }
   }
 }
 function ingredients(){
   const i=s.active;
   const counts=new Array(foods.length).fill(0);
   for(const d of s.drops)counts[d.i]++;
   foods.forEach(([name],n)=>{
     const b=$('food'+n);
     b.classList.toggle('picked',n===i);
     b.setAttribute('aria-pressed',String(n===i));
     b.setAttribute('aria-label',name+'、'+counts[n]+'個');
     if(counts[n])b.dataset.count=counts[n];else delete b.dataset.count;
   });
   if(s.chef){
     $('undo').disabled=!s.history.length;$('remove').disabled=!s.selected;$('wrap').disabled=false;
     if(s.moving){info(s.selected?foods[s.selected.i][0]+'をドラッグで移動':'動かす具材を選ぼう');return}
     if(s.stock[i]?.length){info(foods[i][0]+'　'+s.stock[i][s.drops.filter(d=>d.i===i&&d.mm).length%s.stock[i].length]+' mm をのせよう');return}
     if(i===0&&s.pipe){info('指でなぞってクリームを絞ろう');return}
   }else $('undo').disabled=$('wrap').disabled=!s.drops.length;
   info(i>=6&&i<=8?foods[i][0]+'で線を描こう':foods[i][0]+(i===0?'をしぼろう':'をのせよう'))
 }
 function pour(){
   if(s.phase!=='pour'||s.pouring)return;
   if(s.chef){s.pan.butter=false;s.pan.initial=s.pan.portion=s.chef.portion;$('butter').disabled=$('remix').disabled=$('portion').disabled=true}
   s.pouring=true;$('pour').disabled=true;rustle(400,.65,.23);note(172,.32);animate()
 }
 function sweep(a){
   for(let j=0;j<s.edge.length;j++){
     const diff=Math.abs(atan2(sin(j*tau/64-a),cos(j*tau/64-a)));
     s.edge[j]=max(s.edge[j],clamp((.94-diff)*1.76))
   }
   const old=s.cover;s.cover=s.edge.reduce((a,b)=>a+b,0)/64;s.angle=a;
   if(old<.97&&s.cover>=.97){note(860);info('いい感じ！　火をつけよう')}
   updateMeter();dirty=true
 }
 function lift(){
   if(s.phase!=='bake')return;
   const miss=Math.abs(s.goal-s.heat);
   if(s.chef){iron.measure(s);s.chef.back=s.heat;s.pan.peek=false;s.pan.press=null;s.pan.peel=0;s.pan.drag=0}
   popup(miss<=s.zone?'焼き色ぴったり！':s.heat<s.goal?'ふんわり仕上げ':'香ばしい焼き色');
   rustle(1300,.3);note(780,.17,.15);phase('lift')
 }
 function roll(){if(s.phase==='wrap'){s.rolling=true;rustle(2100,.68,.11);animate()}}
 function finish(){
   if(s.phase!=='wrap')return;
   const need=orders[s.order][1],used=new Set(s.drops.map(d=>d.i));
   const hits=need.filter(i=>used.has(i)).length;
   const points=[Math.round((s.assisted?18:25)*s.cover),
     Math.round(35*clamp(1-max(0,Math.abs(s.heat-s.goal)-s.zone)*2.6)),
     Math.round(max(0,40*hits/need.length-4*(used.size-hits)))];
   s.points=points;s.score=points.reduce((a,b)=>a+b,0);
   const {kind,order,base,heat,cover,drops,score}=s;
   const v=stored();
   if(kind==='shop'){v.count++;v.best=max(v.best,score)}
   v.album.unshift({kind,order,base,heat,cover,drops,points,score,chef:s.chef,film:iron.pack(s.pan),fold:s.fold,paper:s.paper,edge:s.edge.map(x=>+x.toFixed(3))});v.album.length=min(v.album.length,12);
   if(!write(key,JSON.stringify(v)))popup('保存容量が足りません。写真を保存できます',3500);
   if(kind!=='free')s.coins=window.PWCurrency?.earnFromScore('crepe_biyori',score,'biyori:'+s.born)||0;
   if(kind!=='free'&&kind!=='online'&&window.PWLive?.machineId==='crepe_biyori')PWLive.result(score,'クレープ日和');
   s.finished=s.t;phase('result');chime()
 }
 function decorate(x,y,start){
   if(s.moving)return moveFood(x,y,start);
   const i=s.active,sauce=(i>=6&&i<=8)||(i===0&&s.pipe);
   if(hypot(x,y)>1.04)return;
   const a=atan2(y,x),j=Math.round((a/tau+1)*64)%64,limit=.29+.65*s.edge[j]-foods[i][2]*.71*s.scale;
   const ratio=min(1,limit/(hypot(x,y)||1));
   x=+(x*ratio).toFixed(3);y=+(y*ratio).toFixed(3);
   const last=s.drops.at(-1);
   if(!start&&lastDrag){
     if(hypot(lastDrag.x-x,lastDrag.y-y)<(sauce?.032:foods[i][2]*1.44))return;
     if(sauce&&last?.i===i&&last.pts?.length<104){
       last.pts.push([x,y]);lastDrag={x,y};dirty=true;animate();return
     }
   }
   const cap=s.chef?64:36;
   if(s.drops.length>=cap){if(start)popup('トッピングは'+cap+'個までです');return}
   if(start)remember();
   let d={i,x,y,a:+((Math.random()-.5)*1.92).toFixed(2)};
   if(s.chef){
     d.size=s.scale;d.a=s.angleStep*PI/4;
     if(s.stock[i]?.length)d.mm=s.stock[i][s.drops.filter(v=>v.i===i&&v.mm).length%s.stock[i].length]
   }
   if(sauce)d.pts=[[x,y],[x+.008,y]];
   s.drops.push(d);lastDrag={x,y};
   if(i===0||sauce)rustle(2100,.16,.054);else note(280+i*33,.095,0,.04);
   header();ingredients();dirty=true;animate()
 }
 function input(e,start=false){
   if(!s||s.kind==='watch'||!R||!render||e.pointerId!==pointer?.id)return;
   const r=station.getBoundingClientRect(),x=(e.clientX-r.left-W/2)/R,y=-(e.clientY-r.top-H/2)/(R*CrepeScene.tilt);
   const a=atan2(y,x),distance=hypot(x,y);
   if(s.pan&&['pour','spread','bake'].includes(s.phase)){ironInput(x,y,start,e.timeStamp);refresh();return}
   if(s.chef)craftInput(x,y,start);
   if(s.kind==='free'&&['result','album'].includes(s.phase)){
     if(!start){s.spin+=x-pointer.x;s.tilt=clamp(s.tilt+y-pointer.y,-.52,.29)}
     pointer.x=x;pointer.y=y
   }
   if(s.phase==='pour'&&distance<1.1)pour();
   if(s.phase==='spread'&&!s.auto&&distance>.13){
     if(pointer.a!=null){
       const delta=atan2(sin(a-pointer.a),cos(a-pointer.a));
       for(let k=.18;k<Math.abs(delta);k+=.18)sweep(pointer.a+Math.sign(delta)*k)
     }
     const before=s.cover;sweep(a);
     if(s.cover>before+.009&&s.t-(s.scrape??-1)>.1){s.scrape=s.t;rustle(650,.19,.14)}
     pointer.a=a
   }
   if(s.phase==='decorate')decorate(x,y,start);
   if(s.phase==='wrap'&&!s.rolling){
     if(start){pointer.x=x;pointer.fold=s.fold}
     s.fold=clamp(pointer.fold+(x-pointer.x)/1.24);
     if(s.fold>=.83)roll()
   }
   dirty=true;animate()
 }
 station.onpointerdown=e=>{
   if(!s||s.kind==='watch'||pointer||e.button!==0)return;
   station.setPointerCapture(e.pointerId);pointer={id:e.pointerId};lastDrag=null;input(e,true)
 };
 station.onpointermove=e=>input(e);
 station.onlostpointercapture=e=>{if(pointer?.id===e.pointerId){pointer=null;lastDrag=null;releaseTool();refresh()}};
 const fixed=1/60;
 function simulation(){
   s.t+=fixed;if(s.chef&&(stove()||ironStep()))return;
   if(s.phase==='pour'&&s.pouring){
     s.pour=min(1,s.pour+fixed*1.58);
     if(s.pan){iron.pool(s.pan,s.chef,s.pour);if(s.pour>=1)iron.measure(s)}
     if(s.pour>=1)phase('spread')
   }else if(s.phase==='spread'&&s.auto){
     s.auto=max(0,s.auto-fixed);sweep(PI/2+(s.auto-1.6)*4.2);if(!s.auto){s.edge.fill(1);sweep(PI/2)}
   }else if(s.phase==='bake'){
     s.heat=min(1,s.heat+fixed/(s.kind==='free'||s.order<3?7.5:6));
     if(!s.ready&&s.heat>=s.goal-s.zone){s.ready=true;note(890,.23)}
     if(Math.floor(s.t*5)!==Math.floor((s.t-fixed)*5))rustle(3500+Math.random()*2000,.38,.046);
     updateMeter();if(s.heat>=1){if(s.chef&&!s.chef.side)flip();else lift()}
   }else if(s.phase==='lift'){
     s.serve=min(1,s.serve+fixed*1.54);if(s.serve>=1)phase('decorate')
   }else if(s.phase==='wrap'&&s.rolling){
     s.fold=min(1,s.fold+fixed*1.36);if(s.fold>=1)finish()
   }
 }
 function overlay(){
   g.setTransform(D,0,0,D,0,0);g.clearRect(0,0,W,H);g.translate(W/2,H/2);
   const line=(x1,y1,x2,y2)=>{
     g.lineWidth=4;g.strokeStyle='#fffde9';g.lineJoin=g.lineCap='round';g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.lineTo(x2-10,y2-10);g.moveTo(x2,y2);g.lineTo(x2-10,y2+10);g.stroke()
   };
   g.shadowColor='#7a311861';g.shadowBlur=5;
   if(s.phase==='decorate'&&s.selected){
     const d=s.selected;
     g.strokeStyle='#13766a';g.lineWidth=3;g.setLineDash([5,4]);g.beginPath();
     g.arc(d.x*R,-d.y*R*CrepeScene.tilt,max(15,(foods[d.i][2]*(d.size||1)+.05)*R),0,tau);
     g.stroke();g.setLineDash([])
   }else if(s.phase==='spread'&&s.cover<.97&&(!s.pan||!pointer&&s.cover<.21)){
     g.scale(1,CrepeScene.tilt);g.strokeStyle='#fff2bcaf';g.lineWidth=2.3;
     g.setLineDash([5,7]);g.beginPath();g.arc(0,0,R*.79,0,tau);g.stroke();g.setLineDash([]);
     const a=s.t*1.94;CrepeArt.disk(g,R*.79*cos(a),R*.79*sin(a),7,'#fff9dd')
   }else if(s.phase==='wrap'&&!s.rolling){
     g.translate(R*.08*sin(s.t*4),.1*R);line(-.36*R,0,.36*R,0)
   }else if(s.phase==='bake'&&metrics.level<1){
     g.shadowBlur=0;g.lineWidth=R*.032;
     for(let i=0;i<6;i++){
       const t=(s.t*.68+i*.35)%1;g.strokeStyle='rgba(255,251,238,'+(sin(t*PI)*s.heat*.38)+')';g.beginPath();
       const x=R*(sin(i*2.4)*.64+.05*sin(t*10)),y=R*(.26-.98*t);
       g.moveTo(x,y);g.bezierCurveTo(x+R*.12,y-R*.24,x-R*.12,y-R*.19,x,y-R*.4);g.stroke()
     }
   }else if(s.phase==='result'&&s.t-s.finished<1.8){
     const t=(s.t-s.finished)/1.8;g.globalAlpha=clamp(3-3*t);
     for(let i=0;i<(metrics.level?16:53);i++){
       g.save();g.translate(R*sin(i*58.2)*t*1.62,R*(2.4*t*t-t*(2.45+cos(i*2)*1.2)));g.rotate(t*11+i*2);g.fillStyle=CrepeArt.sprinkles[i%6];g.fillRect(0,0,6,10);g.restore()
     }
     g.globalAlpha=1
   }
   g.shadowBlur=0
 }
 function animate(){if(!anim&&s&&render)anim=requestAnimationFrame(frame)}
 function frame(now){
   anim=0;
   if(!s||!render||box.open||document.hidden||window.PWAccount?.overlayOpen?.()){prev=0;return}
   const dt=prev?max(0,(now-prev)/1000):0;prev=now;delta+=dt;
   while(delta>=fixed){if(s.kind!=='watch')simulation();delta-=fixed}
   $('warming').hidden=true;
   if(s.kind==='watch'){render.draw(s);prev=0;dirty=false;return}
   const idleStove=s.phase==='bake'&&s.pan?.off&&!pointer&&s.pan.peel===+s.pan.peek&&s.pan.target===s.pan.theta;
   const active=!idleStove&&(s.phase==='slice'&&s.chop||s.phase==='turn'||s.phase==='mix'&&s.auto||s.phase==='pour'&&s.pouring||['spread','bake','lift','wrap'].includes(s.phase)||s.phase==='result'&&s.t-s.finished<1.85);
   if(dirty||active){
     const redraw=dirty||s.phase==='turn'||s.phase==='pour'||s.auto||s.rolling||s.phase==='bake'||s.phase==='lift';
     if(redraw){
       dirty=false;
       metrics.calls=render.draw(s);
       if(dt){
         elapsed+=dt;frames++;
         if(elapsed>=1.1){
           metrics.fps=+(frames/elapsed).toFixed(1);
           if(mode==='3d'&&!['result','album'].includes(s.phase)&&metrics.fps<27&&metrics.level<3){render.level=++metrics.level;render.quality(metrics.level);dirty=true}
           frames=elapsed=0
         }
       }
     }
     overlay()
   }
   if(active||dirty)animate();else{prev=0;delta=0;frames=elapsed=0;if(s.selected)return;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,guide.width,guide.height)}
 }
 function snapshot(){
   if(!render)return;
   const c=CrepeArt.canvas(1080,1240);
   render.draw(s);
   const m=min(W,H),q=render.screen.width/W,w=m*q;
   c.fillStyle='#fff6de';c.fillRect(0,0,1080,1240);
   if(render.backdrop){
     const b=render.backdrop,z=b.width/W;
     c.drawImage(b,(W-m)*.5*z,(H-m)*.5*z,m*z,m*z,30,30,1020,1020)
   }
   c.drawImage(render.screen,(W-m)*.5*q,(H-m)*.5*q,w,w,30,30,1020,1020);
   c.textAlign='center';c.fillStyle='#d52e33';c.font='bold 50px sans-serif';c.fillText('クレープ日和',540,1125);
   c.fillStyle='#236d6d';c.font='bold 33px sans-serif';c.fillText(s.kind==='free'?baseNames[s.base]+'  /  MY CRÊPE':orders[s.order][0]+'   '+s.score+' 点',540,1190);
   const a=document.createElement('a');a.href=c.canvas.toDataURL('image/png');a.download='crepe-biyori-'+Date.now()+'.png';a.click()
 }
 window.CrepeBiyori={info(){return {...metrics,mode,phase:s?.phase||'home',order:s?.order,cover:s?.cover,heat:s?.heat,score:s?.score,toppings:s?.drops.length,radius:R,recipe:s?.chef&&{...s.chef},fold:s?.fold,spin:s?.spin,scale:s?.zoom,iron:s?.pan&&iron.stats(s.pan)}}};
 function waitScreen(text){
   if(!$('waiting')){
     const node=document.createElement('section');node.id='waiting';node.innerHTML='<img src="lib/crepe.webp" alt=""><strong></strong><a href="arcade.html">ゲーセンに戻る</a>';
     $('shop').appendChild(node)
   }
   $('waiting').querySelector('strong').textContent=text;$('home').hidden=$('kitchen').hidden=true
 }
 home();
 match=CrepeMatch.join({
   state:()=>s,wait:()=>waitScreen('同じ注文で、ふたりの腕比べ！'),
   blocked:()=>waitScreen('ゲーセンの台から参加してください'),
   play:(order,seat,data)=>begin('online',order,seat+1,data),
   rival(text,other,status){
     const label=$('rival');
     if(s)s.rival=text;
     if(label)label.innerHTML='相手<br>'+text;
     if(s?.kind!=='online')return;
     if(status==='finished'&&s.phase!=='result'){
       s.phase='aborted';pointer=null;$('tools').replaceChildren();$('actions').replaceChildren();
       button($('actions'),'leave','退出',match.exit);info('対戦終了');return
     }
     if(s.phase==='result'){
       if(status==='finished'&&!s.recorded&&window.PWLive?.machineId==='crepe_biyori'){s.recorded=true;PWLive.result(s.score,'クレープ日和')}
       info(s.score+' 点　'+(other?.phase!=='result'?(status==='finished'?'対戦終了':'相手を待っています'):other.score===s.score?'引き分け！':other.score<s.score?'あなたの勝ち！':'相手の勝ち！'))
     }
   },
   watch(data,seat,order,allowed,views){
     if(!allowed){s=null;waitScreen('観戦がオフになりました');return}
     if(!s||s.kind!=='watch'||s.order!==order||s.player!==seat+1)begin('watch',order,seat+1);
     if(data)Object.assign(s,data);
     const desc=v=>v?.phase==='result'?v.score+'点':({pour:'生地',spread:'広げ中',bake:'焼き中',lift:'お皿へ',decorate:'盛り付け',wrap:'包み中'})[v?.phase]||'準備中';
     s.spec='1P '+desc(views[0])+'　2P '+desc(views[1]);ui();dirty=true;animate()
   }
 });
 if(window.PWLive?.active&&!match){
   PWLive.mount({game:'crepe_biyori',label:'クレープ日和',canvases:['#world canvas','#guide'],fps:3});
 }
})();
