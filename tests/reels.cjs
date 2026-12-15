// Use the actual reel tables from both pages. No random sample or simulated payouts.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
function read(page,start,end,api) {
  const html = fs.readFileSync(path.join(__dirname,'..',page+'.html'),'utf8');
  return Function('const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));\n'+html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)))+'\nreturn {'+api+'}')();
}
const l = read('slot','const BET_LINES','const PAY =','chooseSlip,windowAt,evalWinsL,hasPayWin,REELS,BONUS_PATTERNS,lineSyms');
const m = read('majosaba_slot','const REEL_ARR','/*REEL-END*/','chooseStop,lineComplete,anyPayLine');
const orders = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
function sweep(name,positions,test) {
  let n=0, bad=0;
  for (const order of orders) for(const a of positions[0]) for(const b of positions[1]) for(const c of positions[2]) {
    n++;
    if(!test([a,b,c],order)) {
      if(!bad) console.log('First failure',order,[a,b,c]);
      bad++;
    }
  }
  console.log(name,n,'failed',bad);
  if (bad) process.exitCode=1;
}
const all=n=>Array.from({length:3},()=>Array.from({length:n},(_,i)=>i));
function spin(p,order,role,heldBonus=null,makeReach=false) {
  const stopped=[null,null,null];
  for(const i of order) {
    const slip=l.chooseSlip(i,p[i],{flag:{role},heldBonus,stopped,makeReach,bonusGrape:role==='grape'});
    assert(slip>=0&&slip<=4);
    stopped[i]=l.windowAt(i,p[i]-slip);
  }
  return stopped;
}
for(const reach of [false,true]) sweep('miss reach='+reach,all(21),(p,o)=>!l.hasPayWin(l.evalWinsL(spin(p,o,'hase',null,reach),3)));
sweep('grape',all(21),(p,o)=>l.evalWinsL(spin(p,o,'grape'),2).grape);
for(const [bonus,patterns] of Object.entries(l.BONUS_PATTERNS)) for(const pattern of patterns) {
  const aim=pattern.map((sym,i)=>l.REELS[i].flatMap((s,j)=>sym===s?[0,1,2,3,4].map(k=>(j+k)%21):[]));
  sweep('1BET '+pattern.join(''),aim,(p,o)=>{
    const w=spin(p,o,'hase',bonus);
    return l.evalWinsL(w,1).winLines.some(i=>l.lineSyms(w,i).join('')===pattern.join(''));
  });
}
for(const target of [null,'B','G']) sweep('majo '+target,all(20),(p,o)=>{
  const s=[null,null,null];
  for(const i of o)s[i]=m.chooseStop(i,p[i],target,s,p).stop;
  return target?m.lineComplete(s,target):!m.anyPayLine(s);
});
