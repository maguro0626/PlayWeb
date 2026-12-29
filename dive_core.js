// Only the seed, diver and collected item numbers travel over the wire.
// Course positions and motion are identical in 2D, WebGL and spectating.
(function(root){
'use strict';
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const zones=['日だまりの珊瑚礁','蒼い月の遺跡','星くずの深淵'];
const perks=[
 ['真珠の磁石','真珠を引き寄せる範囲が広がる','magnet'],
 ['潮のジェット','ダッシュの回復が2倍速になる','jet'],
 ['貝のお守り','ハートを2個回復。最大5個','heart'],
 ['虹のレンズ','拾う真珠がすべて1.5倍の得点','prism'],
 ['長い追い風','ダッシュが1.6倍長く続く','wind'],
 ['ソーダの泡','一度だけダメージを防ぐ','bubble']
];
function random(seed){
 let v=seed>>>0;
 return ()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v/4294967296};
}
function course(seed,zone){
 const rng=random(seed+zone*89137),items=[],step=[.47,.4,.35][zone],count=48+zone*6;
 const point=(t,x,y,kind,amp=0)=>items.push({id:items.length,t,x,y,kind,amp,phase:rng()*6.28});
 let a=[0,0],b=[0,0];
 for(let i=0;i<count;i++){
  const j=i%6,block=Math.floor(i/6);
  if(j===0){
   a=b;
   let x=i===0?0:clamp(a[0]+(rng()>.5?1:-1)*(1+Math.floor(rng()*2)),-2,2);
   if(x===a[0]&&i)x-=Math.sign(x);
   b=[x,i===0?0:Math.floor(rng()*3)-1];
  }
  const t=2.55+i*step,k=Math.min(1,j*.25+.25),blend=k*k*(3-2*k);
  const x=(a[0]+blend*(b[0]-a[0]))*.416,y=(a[1]+blend*(b[1]-a[1]))*.61;
  const kind=j===5?(block%3===2?'chest':'ring'):j===4&&block%2?'gold':'pearl';
  point(t,x,y,kind);
  if(i<6)continue;
  if(j===2||j===5||(zone&&j===0)){
   const sign=x>.1?-1:x<-.1?1:rng()>.5?1:-1;
   point(t,clamp(x+sign*(.49+rng()*.27),-.93,.93),y*.9,block%2?'jelly':'puff',zone*.047);
   if(j===5||zone===2&&j===2)point(t,x,clamp(y+(y>=0?-1:1)*.82,-.9,.9),'puff');
  }
  // The shortcut crosses a guard. A dash turns a dangerous side trip into bonus loot.
  if(j===3&&block%2===1){
   const sx=x>0?-.78:.78;
   point(t-.12,sx,-.16,'jelly',.12);point(t+.11,sx,-.16,'ruby');
  }
 }
 return {items,duration:2.55+count*step+.8};
}
function make(seed){
 return {seed:seed>>>0,zone:0,hp:3,x:0,y:0,tx:0,ty:0,bank:0,bag:0,score:0,top:0,
  time:0,combo:0,last:-5,pearls:0,shield:0,dash:0,charge:1,safe:0,phase:'ready',powers:0,finish:'',choice:0,taken:[],hue:0};
}
const has=(s,p)=>!!(s.powers&(1<<p));
function start(s){
 Object.assign(s,{time:0,phase:'swim',x:0,y:0,tx:0,ty:0,combo:0,last:-5,safe:0,dash:0,charge:1,taken:[],choice:0});
 return course(s.seed,s.zone);
}
function choices(s){
 const pool=perks.map((_,i)=>i).filter(i=>i===2?s.hp<5:i===5?!s.shield:!has(s,i));
 const rng=random(s.seed+(s.zone+1)*921373);
 const pick=()=>pool.splice(Math.floor(rng()*pool.length),1)[0];
 return [pick(),pick()];
}
function end(s,result){
 if(s.phase==='result')return;
 s.finish=result;s.phase='result';s.dash=0;
 if(result==='clear')s.bag=Math.round(s.bag*1.5);
 if(result==='hurt')s.bag=Math.floor(s.bag*.25);
 s.score=s.bank+s.bag;
}
function choose(s,n){
 if(s.phase!=='choose')return;
 if(n<0){end(s,'home');return}
 if(!choices(s).includes(n))return;
 s.powers|=1<<n;
 if(n===2)s.hp=Math.min(5,s.hp+2);
 if(n===5)s.shield=1;
 const save=Math.floor(s.bag*.25);
 s.bank+=save;s.bag-=save;s.zone++;
 return start(s);
}
function dash(s,fx){
 if(s.phase!=='swim'||s.charge<.999||s.dash>0)return false;
 s.charge=0;s.dash=has(s,4)?1.68:1.05;fx('dash',s.x,s.y);return true;
}
function position(o,t){
 return [o.x+Math.sin(o.phase+2.85*t)*o.amp,o.y+(o.kind==='jelly'?.085*Math.sin(o.phase+2.34*t):0)]
}
// Project an unchanged stick or touch target to the centre of the next
// collision window. This is a hint only, never part of the saved world.
function threat(s,o){
 if(s.phase!=='swim'||s.taken[o.id]||(o.kind!=='puff'&&o.kind!=='jelly'))return false;
 const lead=o.t-s.time;
 if(lead<-.17||lead>.86||s.safe>0||s.dash>0)return false;
 const t=Math.max(0,lead),f=Math.exp(-16*t);
 const [x,y]=position(o,s.time+t);
 return Math.hypot((x-s.tx-(s.x-s.tx)*f)*1.33,y-s.ty-(s.y-s.ty)*f)<=.26
}
const step=1/60;
function tick(s,level,emit){
 if(s.phase==='ready'){s.time+=step;if(s.time>=1.8){s.time=0;s.phase='swim';emit('go',0,0)}return}
 if(s.phase==='choose'){s.choice+=step;return}
 if(s.phase!=='swim')return;
 const dt=step;s.time+=dt;s.safe=Math.max(0,s.safe-dt);s.dash=Math.max(0,s.dash-dt);
 if(!s.dash)s.charge=Math.min(1,s.charge+dt*(has(s,1)?.34:.17));
 const f=1-Math.exp(-dt*(s.dash?25:16));
 s.x+=(s.tx-s.x)*f;s.y+=(s.ty-s.y)*f;
 if(s.time-s.last>1.35)s.combo=0;
 for(const o of level.items){
   if(s.taken[o.id]||o.t-s.time>.145||o.t-s.time<-.17)continue;
   const [x,y]=position(o,s.time),enemy=o.kind==='puff'||o.kind==='jelly';
   const d=Math.hypot((x-s.x)*1.33,y-s.y);
   if(enemy){
     if(d>(s.dash?.58:.26))continue;
     s.taken[o.id]=1;
     if(s.dash){s.bag+=120;emit('smash',x,y,120)}
     else if(!s.safe){
       if(s.shield)s.shield=0;else s.hp--;
       s.combo=0;s.safe=1.75;emit('hit',x,y);
       if(s.hp<=0){end(s,'hurt');return}
     }
   }else{
     const reach=o.kind==='ring'?.46:o.kind==='chest'?.415:.365;
     if(d>reach+(s.dash?.29:0)+(has(s,0)?.19:0))continue;
     s.taken[o.id]=1;s.last=s.time;s.combo++;s.top=Math.max(s.combo,s.top);s.pearls++;
     const mult=1+Math.min(4,Math.floor(s.combo/6))*.25;
     const value=({pearl:20,gold:55,chest:180,ring:70,ruby:380})[o.kind];
     const gain=Math.round(value*mult*(1+s.zone*.5)*(has(s,3)?1.5:1));
     s.bag+=gain;s.charge=Math.min(1,s.charge+(o.kind==='ring'?.48:.028));
     emit(o.kind,x,y,gain);
   }
   s.score=s.bag+s.bank;
 }
 if(s.time>level.duration){
   if(s.zone===2)end(s,'clear');
   else{s.phase='choose';s.choice=0;s.dash=0;emit('gate',0,0)}
 }
}
const keys=['zone','hp','x','y','tx','ty','bank','bag','score','top','time','combo','pearls','shield','dash','charge','safe','powers','choice','hue','last'];
const limits=[[0,2],[0,5],[-1,1],[-1,1],[-1,1],[-1,1],[0,50000],[0,50000],[0,100000],[0,90],[0,35],[0,90],[0,240],[0,1],[0,2],[0,1],[0,2],[0,63],[0,60],[0,4],[-5,35]];
const phases=['ready','swim','choose','result'],finishes=['','home','hurt','clear'];
function encode(s,round){
 const bits=Array.from({length:Math.ceil(s.taken.length/24)},(_,i)=>s.taken.slice(i*24,i*24+24).reduce((n,b,j)=>n|(b<<j),0));
 return {score:s.score,finished:s.phase==='result',board:[round,phases.indexOf(s.phase),finishes.indexOf(s.finish),keys.map(k=>Math.round((s[k]||0)*1000)),bits]};
}
function decode(data,round,seed){
 const b=data?.board;
 if(!Array.isArray(b)||b[0]!==round||!Number.isInteger(b[1])||!phases[b[1]]||!Array.isArray(b[3])||b[3].length!==keys.length||!Array.isArray(b[4])||!b[3].every(Number.isFinite))return null;
 const s=make(seed);s.phase=phases[b[1]];s.finish=finishes[b[2]]||'';
 keys.forEach((k,i)=>s[k]=clamp(b[3][i]/1000,...limits[i]));
 for(const k of ['zone','hp','shield','hue','powers','score','combo','bank','bag'])s[k]=Math.round(s[k]);
 b[4].slice(0,7).forEach((v,i)=>{if(Number.isSafeInteger(v))for(let j=0;j<24;j++)if(v&(1<<j))s.taken[24*i+j]=1});
 return s;
}
root.DiveCore={clamp,zones,perks,random,course,make,start,choices,choose,dash,step,tick,position,threat,encode,decode,has};
})(globalThis);
