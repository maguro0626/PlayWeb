const assert=require('node:assert/strict');
require('../dive_core.js');
const D=globalThis.DiveCore, noop=()=>{};
for(let seed=0;seed<100;seed++){
 const s=D.make(seed);let map=D.start(s);s.phase='ready';
 for(let zone=0;zone<3;zone++){
   assert.equal(s.zone,zone);assert.deepEqual(map,D.course(seed,zone));
   const gifts=map.items.filter(o=>!['ruby','puff','jelly'].includes(o.kind));
   for(let i=0;i<1800&&s.phase!=='choose'&&s.phase!=='result';i++){
     const g=gifts.find(o=>o.t>s.time+.1);
     if(g){s.tx=g.x;s.ty=g.y}
     D.tick(s,map,noop);
     if(i%121===0){
       const packet=JSON.parse(JSON.stringify(D.encode(s,17)));
       assert.equal(D.decode(packet,18,seed),null);
       const restored=D.decode(packet,17,seed);
       assert.deepEqual(D.encode(restored,17),packet);
       assert.ok(JSON.stringify(packet).length<500);
     }
   }
   if(zone<2){
     assert.equal(s.phase,'choose');const opts=D.choices(s);
     assert.notEqual(opts[0],opts[1]);
     const old=s.bank+Math.floor(s.bag*.25),score=s.score;
     const home=D.decode(D.encode(s,1),1,seed);
     D.choose(home,-1);assert.equal(home.score,score);assert.equal(home.finish,'home');
     const bad=D.choose(s,67);assert.equal(bad,undefined);assert.equal(s.phase,'choose');
     map=D.choose(s,opts[0]);assert.equal(s.bank,old);assert.equal(s.score,score)
   }else{assert.equal(s.finish,'clear');assert.ok(s.score>10000)}
 }
}
function contact(dash,shield){
 const s=D.make(111);D.start(s);s.hp=1;s.bag=400;s.bank=100;s.shield=shield;
 if(dash){assert.equal(D.dash(s,noop),true);assert.equal(D.dash(s,noop),false)}
 D.tick(s,{duration:3,items:[{id:0,x:0,y:0,t:.02,kind:'puff',phase:0,amp:0}]},noop);
 return s
}
const lost=contact(false,0),saved=contact(false,1),smash=contact(true,0);
assert.equal(lost.finish,'hurt');assert.equal(lost.score,200);
assert.equal(saved.hp,1);assert.equal(saved.shield,0);assert.equal(saved.score,500);
assert.equal(smash.hp,1);assert.equal(smash.score,620);
console.log('100 courses x 3 depths, cash out, powers, damage, guard, dash and snapshot round trips OK');

// Warn for a projected collision and clear the prompt on steering or immunity.
{
 const s=D.make(41);D.start(s);
 const o={id:0,x:0,y:0,t:.54,kind:'puff',phase:0,amp:0};
 assert.ok(D.threat(s,o));
 s.tx=.8;assert.equal(D.threat(s,o),false);
 s.tx=0;s.safe=.6;assert.equal(D.threat(s,o),false);
 s.safe=0;assert.equal(D.threat(s,{...o,kind:'pearl'}),false);
 assert.equal(D.threat(s,{...o,t:1.5}),false);
 s.taken[0]=1;assert.equal(D.threat(s,o),false);
}
