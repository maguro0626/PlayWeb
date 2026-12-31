(async function(){
'use strict';
const D=DiveCore,$=id=>document.getElementById(id),host=$('sea'),dive=$('dive');
const saveKey='rakko_save_v1',dyes=['#e63d2d','#8b6cff','#ec5aa7','#ffc435','#21bc85'],targets=[0,500,2000,4500,9000];
const names=['サンゴ','すみれ','もも','ひまわり','ミント'];
const read=(key,def)=>{try{return localStorage.getItem(key)??def}catch{return def}};
const write=(key,value)=>{try{localStorage.setItem(key,value)}catch{}};
let saved={best:0,hue:0,day:0,today:0,won:[]};
try{Object.assign(saved,JSON.parse(read(saveKey,'{}')))}catch{}
const persist=()=>write(saveKey,JSON.stringify(saved));
const num=x=>Number(x).toLocaleString('ja-JP'),day=()=>Number(new Date(Date.now()+32400000).toISOString().slice(0,10).replaceAll('-',''));
const title='ラッコダイブ！',swatches=()=>targets.filter(n=>n<=saved.best).length;
let s=D.make(0),map=null,world,scene3,flat,mode='menu',match=null,paused=false,watching=false,focus=0;
let run='',rival=null,finished=false,earned=0,newColor=false,record=false,dayKey=0,announced=false;
let lastX=0,lastY=0,time=0,prev=0,acc=0,ptr=null,lastTap=-1,renderAt=0,tune=0,noteAt=0,muted=read('rakko_mute','0')==='1',audio;
const keys=new Set(),tones=[0,4,7,11,12,16,19,23];
function unlock(){
 if(muted)return;
 try{
   if(!audio)audio=new (window.AudioContext||window.webkitAudioContext)();
   if(audio.state==='suspended')audio.resume().catch(()=>{})
 }catch{}
}
function tone(n,vol=.056,len=.36,delay=0,slide=0,type='sine'){
 if(muted||!audio||watching)return;
 const a=audio,t=a.currentTime+delay,hz=261.626*2**(n/12),o=a.createOscillator(),g=a.createGain();
 o.type=type;o.frequency.setValueAtTime(hz,t);
 if(slide)o.frequency.exponentialRampToValueAtTime(hz*2**(slide/12),t+len*.68);
 g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+.008);
 g.gain.exponentialRampToValueAtTime(.0001,t+len);
 o.connect(g);g.connect(a.destination);o.start(t);o.stop(t+len+.02)
}
function tuneStep(){
 if(time<noteAt||watching||muted)return;
 noteAt=time+[.325,.294,.269][s.zone];
 const n=tune++%32,root=[-12,-15,-19,-17][n>>3];
 if(n%4===0)tone(root-12,.063,1.22);
 if(n%8!==3)tone(root+[12,19,24,0,16,19,26,19][n%8],.024,.68,0,0,'triangle')
}
function emit(type,x,y,value){
 if(type==='go'||type==='gate'){
  [0,7,12,16].forEach((n,i)=>tone(n,.066,.52,.073*i));return
 }
 world.burst(type,x,y);
 if(type==='hit'){
  tone(-6,.18,.41,0,-26,'triangle');
  $('fx').animate([{boxShadow:'inset 0 0 90px #ff4223'},{boxShadow:'none'}],380)
 }else if(type==='dash')tone(-8,.15,.5,0,30);
 else{
  const n=tones[(Math.max(1,s.combo)-1)%8]+5;
  tone(n,.076,.38,0,1);tone(n+12,.018,.4,.038);
  if(value>=100)tone(n+7,.06,.49,.089)
 }
 if(!value&&type!=='hit')return;
 const el=document.createElement('b');el.textContent=type==='hit'?(s.hp?'!':'×'):'+'+value;
 el.style.cssText='left:'+D.clamp(50+37.25*x,11,89)+'%;top:'+(55-24.15*y)+'%;color:'+(type==='hit'?'#ff8269':value>=100?'#ffed4a':'#fff');
 $('fx').append(el);el.onanimationend=()=>el.remove();setTimeout(()=>el.remove(),1100)
}
function btn(id,text,gold=false){return '<button id="'+id+'" class="'+(gold?'gold':'')+'">'+text+'</button>'}
function modal(tag,heading,body){
 $('caption').textContent=tag;$('heading').textContent=heading;
 $('content').innerHTML=body;$('panel').hidden=false;$('paper').scrollTop=0;
 keys.clear();ptr=null
}
function close(){prev=0;$('panel').hidden=true}
function sync(){
 $('best').textContent=num(saved.best);dive.style.setProperty('--trim',dyes[s.hue]);
 $('sound').textContent=muted?'♪×':'♫';$('sound').setAttribute('aria-pressed',String(!muted));
 $('view').textContent=world===flat?'2D':'3D'
}
function menu(){
 mode='menu';paused=false;watching=false;map=null;s=D.make(0);s.hue=saved.hue;
 $('home').hidden=false;$('hud').hidden=true;$('fx').replaceChildren();close();sync()
}
function guide(){
 modal('HOW TO DIVE','遊び方',
 '<div class="guide"><div><b>泳ぐ</b>　画面をなぞって上下左右に移動。タップでも移動できます。PCは矢印キーか WASD。</div>'+
 '<div><b>真珠の道</b>　続けて拾うと最大2倍！ 金の輪でダッシュが回復します。</div>'+
 '<div><b>ダッシュ</b>　右下かダブルタップ、空白キーで突進。フグやクラゲを弾き飛ばし、赤い宝石を狙おう。</div>'+
 '<div><b>持ち帰る？</b>　次へ進むと手持ちの25%を確保。力尽きると残りは¼に。最深部を抜ければ残りが1.5倍！</div>'+
 '<div>ふたりで遊ぶときはオンラインのゲーセンでこの台から募集してね。</div></div>'+btn('back','わかった',true));
 $('back').onclick=close
}
function scarves(){
 modal('DRESS UP','スカーフを選ぶ',targets.map((n,i)=>btn('dye'+i,'<i class="dot" style="--trim:'+dyes[i]+'"></i>　'+names[i]+(s.hue===i?'　✓':n>saved.best?'　'+num(n)+'点で解放':''))).join('')+btn('back','戻る'));
 targets.forEach((n,i)=>{
  $('dye'+i).disabled=n>saved.best;
  $('dye'+i).onclick=()=>{saved.hue=s.hue=i;persist();sync();close();tone(12)}
 });
 $('back').onclick=close
}
function show(){
 $('home').hidden=true;$('hud').hidden=false;$('pause').hidden=!!match;
 $('dash').hidden=watching;$('watch').hidden=!watching;$('rival').hidden=!match;
 $('fx').replaceChildren();close();paused=false;announced=false;ptr=null;keys.clear();acc=0;lastTap=-1;tune=0;
}
function start(kind,seed,restore,id){
 if (!restore) window.PWPlays?.start('rakko');
 unlock();mode=kind;dayKey=kind==='daily'?(id||day()):0;watching=false;
 run='rakko:'+(kind==='online'?id:Date.now());finished=false;rival=null;
 s=restore||D.make(seed??(dayKey||Math.floor(Math.random()*4294967296)));
 if(!restore){s.hue=saved.hue;map=D.start(s);s.phase='ready'}
 else map=D.course(s.seed,s.zone);
 show();tone(0);if(s.phase==='choose')gate();if(s.phase==='result')result();hud()
}
function gate(){
 const picks=D.choices(s);
 modal('DEPTH 0'+(s.zone+1)+'  /  03','さらに潜る？',
  '<p>次は「'+D.zones[s.zone+1]+'」<br>道具を選ぶと手持ちの25%を確保して出発</p><div class="duo">'+
  picks.map(n=>'<button class="skill" id="pick'+n+'">'+D.perks[n][0]+'<small>'+D.perks[n][1]+'</small></button>').join('')+'</div>'+
  '<p>確保済み '+num(s.bank)+'点　手持ち '+num(s.bag)+'点</p>'+btn('cash',num(s.score)+'点で帰る',true)+
  (match?'<small id="clock"></small>':''));
 for(const n of picks)$('pick'+n).onclick=()=>take(n);
 $('cash').onclick=()=>take(-1)
}
function take(n){
 if(watching||s.phase!=='choose')return;
 const next=D.choose(s,n);
 if(next){map=next;s.phase='ready';show();tone(7)}else result()
}
function recordResult(){
 if(announced||watching)return;
 announced=true;earned=0;record=false;newColor=false;
 if(!Array.isArray(saved.won))saved.won=[];
 if(saved.won.includes(run))return;
 const old=swatches();record=s.score>saved.best;saved.best=Math.max(s.score,saved.best);newColor=swatches()>old;
 if(mode==='daily'){saved.today=Math.max(s.score,saved.day===dayKey?saved.today:0);saved.day=dayKey}
 if(match)saved.won=[...saved.won.slice(-15),run];
 persist();earned=window.PWCurrency?.earnFromScore('rakko',s.score,run)||0;
 if(window.PWLive?.machineId==='rakko')PWLive.result(s.score,title);
 (s.finish==='hurt'?[3,0,-5]:[0,4,7,12,16,19]).forEach((n,i)=>tone(n,.09,.6,i*.097));
}
function duelText(){
 if(!finished)return '相手のゴールを待っています…';
 if(!rival||rival.phase!=='result')return '対戦終了';
 return (s.score===rival.score?'引き分け':s.score>rival.score?'あなたの勝ち！':'相手の勝ち')+'　相手 '+num(rival.score)+'点'
}
function result(){
 recordResult();
 const detail=({hurt:'力尽きた… 手持ちの25%を回収',clear:'最深部ボーナスで手持ちが1.5倍！',home:'お宝を全部持ち帰った！'})[s.finish]||'対戦終了';
 modal(record?'NEW BEST':'DIVE LOG',s.finish==='clear'?'3つの海を制覇！':s.finish==='hurt'?'救助されました':'無事に帰還！',
 '<div><div class="points">'+num(s.score)+' 点</div>'+detail+'</div><p>お宝 '+s.pearls+'個　最高 '+s.top+'連続<br>獲得コイン ＋'+num(earned)+(newColor?'<br>新しいスカーフを解放！':'')+
 (dayKey?'<br>今日の海のベスト '+num(saved.today)+'点':'')+'</p>'+
 (match?'<p id="winner">'+duelText()+'</p>'+btn('exit','ゲーセンへ') :
 btn('again','同じ海に再挑戦',true)+'<div class="duo">'+btn('shuffle','別の海へ')+btn('quit','タイトル')+'</div>'));
 if(match){$('exit').onclick=match.exit;return}
 $('again').onclick=()=>start(mode,s.seed,null,dayKey);
 $('shuffle').onclick=()=>start('solo');$('quit').onclick=menu
}
function toggleMute(){muted=!muted;write('rakko_mute',muted?'1':'0');sync();unlock();tone(12)}
function pause(){
 if(mode==='menu'||paused||match||!['ready','swim'].includes(s.phase))return;
 paused=true;modal('PAUSE','ひと休み',btn('resume','泳ぐのを続ける',true)+btn('mute',muted?'音を出す':'音を消す')+btn('quit','ダイブをやめる'));
 $('resume').onclick=()=>{unlock();paused=false;close()};$('quit').onclick=menu;
 $('mute').onclick=()=>{toggleMute();$('mute').textContent=muted?'音を出す':'音を消す'}
}
function wait(msg){
 mode='wait';$('hud').hidden=$('home').hidden=true;
 modal('PEARL DIVE',msg,'<p>同じ海でスコア勝負！<br>なぞって移動、ダッシュで敵を弾こう。</p>'+btn('exit','ゲーセンへ'));
 $('exit').onclick=()=>{if(match)match.exit();else location.href='arcade.html'}
}
function watch(view,i,other){
 if(!view){if(mode!=='wait')wait('観戦データを待っています');return}
 if(!watching||mode!=='watch'||view.seed!==s.seed||view.zone!==s.zone||focus!==i){
   map=D.course(view.seed,view.zone);mode='watch';watching=true;focus=i;show()
 }
 s=view;rival=other;$('watch').textContent=(i+1)+'P 観戦中 ⇄';hud()
}
function hud(){
 $('score').textContent=num(s.score);$('hp').textContent='♥'.repeat(s.hp)+(s.shield?' ◯':'');
 $('zone').textContent=(s.zone+1)+'/3 '+D.zones[s.zone];
 $('meter').firstElementChild.style.transform='scaleX('+(s.phase==='ready'?0:Math.min(1,s.time/map.duration))+')';
 $('chain').textContent=s.combo>1?s.combo+' CHAIN':'';
 if(match)$('rival').textContent=rival?'相手 '+num(rival.score)+'点'+(rival.phase==='result'?' ・終了':''):'相手 準備中';
 $('call').textContent=s.phase==='ready'?Math.ceil(1.8-s.time):s.phase==='result'?(s.finish==='hurt'?'救助':'帰還'):s.phase==='choose'?'道具選び':s.time<.5?'GO!':'';
 $('aim').hidden=watching||Math.hypot(s.tx-s.x,s.ty-s.y)<.07;
 if(!$('aim').hidden){$('aim').style.left=50+37.25*s.tx+'%';$('aim').style.top=60-24.15*s.ty+'%'}
 const danger=!watching&&map.items.some(o=>D.threat(s,o));
 $('tip').classList.toggle('danger',danger);
 $('dash').style.setProperty('--fill',s.charge*100+'%');$('dash').classList.toggle('ready',s.charge>=.999);
 $('dash').textContent=s.dash?'無敵！':s.charge>=.999?'» ダッシュ':Math.ceil((1-s.charge)/(D.has(s,1)?.34:.17))+' 秒';
 $('tip').textContent=danger?(s.charge>=.999?'！ いまダッシュ':'！ 敵をよけよう'):watching?'お宝 '+s.pearls+' 個':s.phase==='ready'||s.time<4&&s.zone===0?'なぞって移動\n真珠を追いかけよう':s.zone===0&&s.time<7?'敵はダッシュで弾こう！':(s.bank?'確保 '+num(s.bank)+'点\n':'')+D.perks.filter((_,i)=>D.has(s,i)&&i!==2&&(i!==5||s.shield)).map(p=>p[0]).join('・')
}
const canSwim=()=>!paused&&!watching&&mode!=='menu'&&mode!=='wait'&&['ready','swim'].includes(s.phase)&&!window.PWAccount?.overlayOpen?.();
function dash(){unlock();if(canSwim())D.dash(s,emit)}
host.onpointerdown=e=>{
 if(!canSwim()||e.button!==0||ptr)return;
 unlock();host.setPointerCapture(e.pointerId);
 ptr={id:e.pointerId,x:e.clientX,y:e.clientY,tx:s.tx,ty:s.ty,moved:false}
};
host.onpointermove=e=>{
 if(!ptr||e.pointerId!==ptr.id||!canSwim())return;
 const dx=e.clientX-ptr.x,dy=e.clientY-ptr.y;
 if(!ptr.moved&&Math.hypot(dx,dy)<4)return;
 ptr.moved=true;
 const scale=Math.min(host.clientWidth,host.clientHeight);
 s.tx=D.clamp(ptr.tx+dx/Math.min(scale*.39,host.clientWidth*.32),-1,1);
 s.ty=D.clamp(ptr.ty-dy/Math.min(scale*.35,host.clientHeight*.25),-1,1)
};
host.onpointerup=e=>{
 if(ptr?.id!==e.pointerId)return;
 if(!ptr.moved&&canSwim()){
  const now=performance.now(),r=host.getBoundingClientRect();
  if(now-lastTap<285&&lastTap>=0&&Math.hypot(e.clientX-lastX,e.clientY-lastY)<40){dash();lastTap=-1}
  else{
   lastTap=now;lastX=e.clientX;lastY=e.clientY;s.tx=D.clamp(((e.clientX-r.left)/r.width-.5)/.3725,-1,1);
   s.ty=D.clamp((.6-(e.clientY-r.top)/r.height)/.2415,-1,1)
  }
 }else lastTap=-1;
 ptr=null
};
host.onlostpointercapture=e=>{if(ptr?.id===e.pointerId)ptr=null};
window.addEventListener('keydown',e=>{
 if(e.altKey||e.metaKey||e.ctrlKey||window.PWAccount?.overlayOpen?.())return;
 if(e.code==='Escape'){if(paused)$('resume').click();else pause();return}
 if(!canSwim())return;
 if(e.code==='Space'){if(!e.repeat)dash();e.preventDefault()}
 if(/^(Arrow(Up|Down|Left|Right)|Key[WASD])$/.test(e.code)){keys.add(e.code);e.preventDefault()}
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',()=>{keys.clear();ptr=null;pause()});
document.addEventListener('visibilitychange',()=>{prev=0;if(document.hidden)pause()});
window.PWAccount?.onOverlayChange?.(e=>{prev=0;if(e.open)pause()});
const held=(a,b)=>Number(keys.has(a)||keys.has(b));
function step(){
 const phase=s.phase;
 if(keys.size&&phase==='swim'){
  s.tx=D.clamp(s.tx+(held('ArrowRight','KeyD')-held('ArrowLeft','KeyA'))*.049,-1,1);
  s.ty=D.clamp(s.ty+(held('ArrowUp','KeyW')-held('ArrowDown','KeyS'))*.056,-1,1)
 }
 D.tick(s,map,emit);
 if(phase!==s.phase){if(s.phase==='result')result();if(s.phase==='choose')gate()}
 if(match&&s.phase==='choose'){
   $('clock').textContent=Math.ceil(12-s.choice)+'秒後に自動で帰還';
   if(s.choice>=12)take(-1)
 }
}
function frame(now){
 requestAnimationFrame(frame);
 if(document.hidden||(!match&&window.PWAccount?.overlayOpen?.())){prev=0;return}
 const dt=prev?D.clamp((now-prev)*.001,0,.5):0;prev=now;
 if(!paused)time+=dt;
 const rest=mode==='menu'||mode==='wait';
 if(!rest&&!paused&&!watching&&s.phase!=='result'&&(match||s.phase!=='choose')&&(!match||match.connected&&match.phase==='playing')){
   acc+=dt;while(acc>=D.step){acc-=D.step;step()}
   if(s.phase==='swim')tuneStep();hud()
 }
 if((rest||paused||s.phase==='choose'||s.phase==='result')&&now-renderAt< (rest?33:100))return;
 renderAt=now;world.render(s,map,time,dt,rest)
}
async function setView(useFlat){
 $('view').disabled=true;
 try{
  if(!useFlat&&!scene3){
   scene3=await DiveWorld(host);
   scene3.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();pause();setView(true)});
   scene3.canvas.addEventListener('webglcontextrestored',()=>{if(read('pw_view_rakko','3d')!=='2d')setView(false)})
  }
 }catch{useFlat=true}
 if(useFlat&&!flat)flat=DiveFlat(host);
 world=useFlat?flat:scene3;
 for(const el of host.children)el.hidden=world.canvas!==el;
 $('view').disabled=false;sync()
}
$('begin').onclick=()=>start('solo');
$('daily').onclick=()=>{const d=day();modal('DAILY DIVE','今日の海',
 '<p>今日は何度でも同じコースに挑めます。<br>毎日 午前0時（日本時間）に更新</p><div>本日のベスト　'+num(saved.day===d?saved.today:0)+' 点</div>'+btn('today','挑戦する',true)+btn('back','戻る'));
 $('today').onclick=()=>start('daily');$('back').onclick=close};
$('style').onclick=scarves;$('help').onclick=guide;$('sound').onclick=toggleMute;
$('view').onclick=async()=>{await setView(world!==flat);write('pw_view_rakko',world===flat?'2d':'3d')};
$('dash').onclick=dash;$('watch').onclick=()=>match.togglePlayer();$('pause').onclick=pause;
document.addEventListener('pointerdown',unlock,{passive:true});
await setView(read('pw_view_rakko','3d')==='2d');
menu();$('loading').hidden=true;
match=DiveMatch({wait,watch,state:()=>mode==='online'?s:null,play:(seed,restore,id)=>start('online',seed,restore,id),
 rival(other,done){
  rival=other;finished=done;
  if(done&&mode==='online'&&s.phase!=='result'){mode='wait';wait('対戦終了');return}
  if($('winner'))$('winner').textContent=duelText()
 }});
if(window.PWLive?.active&&!match)PWLive.mount({game:'rakko',label:title,canvases:['#sea canvas'],fps:3});
window.Rakko={
 info:()=>({...s,taken:s.taken.slice(),mode,watching,focus,paused,view:world===flat?'2d':'3d',stats:{...world.stats}}),
 course:()=>map?.items.map(o=>({...o}))
};
requestAnimationFrame(frame)
})();
