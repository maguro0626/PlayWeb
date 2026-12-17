// One shared order per session round. Only changed public recipes are sent.
// A snapshot also contains the measurements needed to continue after a reload.
window.CrepeMatch=(()=>{
 const game='crepe_biyori',phases=['pour','spread','bake','lift','decorate','wrap','result'];
 const n=(v,a,b)=>Number.isFinite(v)?Math.max(a,Math.min(v,b)):a;
 const int=(v,a,b)=>Math.round(n(v,a,b));
 const pack=(x,y)=>Math.round(x*100+110)*256+Math.round(y*100+110);
 const unpack=k=>[(Math.floor(k/256)-110)/100,(k%256-110)/100];
 function encode(s,round){
   const fruit=s.drops.map(d=>{
     const item=[d.i,pack(d.x,d.y),Math.round(d.a*100)];
     if(d.pts){
       const last=d.pts.length-1,count=Math.min(last,18);
       for(let j=0;j<=count;j++)item.push(pack(...d.pts[Math.round(j*last/count)]))
     }
     return item
   });
   return {board:[round,phases.indexOf(s.phase),s.base,...[s.pour,s.angle,s.heat,s.serve,s.fold].map(x=>Math.round(x*1000)),
     s.edge.map(x=>Math.round(x*100)),fruit,+!!s.assisted,s.points],score:s.score||0,finished:s.phase==='result'}
 }
 function decode(data,round){
   const a=data?.board;
   if(!Array.isArray(a)||a[0]!==round||!phases[a[1]]||!Array.isArray(a[8])||a[8].length!==64||!Array.isArray(a[9]))return;
   const phase=phases[int(a[1],0,6)],edge=a[8].map(v=>n(v,0,100)/100);
   const drops=[];
   for(const item of a[9].slice(0,36)){
     if(!Array.isArray(item)||item.length<3)continue;
     const i=int(item[0],0,11),[x,y]=unpack(int(item[1],0,56540));
     const d={i,x,y,a:n(item[2],-100,100)/100};
     if(i>=6&&i<=8)d.pts=item.slice(3,22).map(k=>unpack(int(k,0,56540)));
     if(!d.pts||d.pts.length>1)drops.push(d)
   }
   return {phase,base:int(a[2],0,2),pour:n(a[3],0,1000)/1000,angle:n(a[4],-8000,8000)/1000,heat:n(a[5],0,1000)/1000,
     serve:n(a[6],0,1000)/1000,fold:n(a[7],0,1000)/1000,edge,cover:edge.reduce((a,b)=>a+b,0)/64,drops,assisted:!!a[10],
     points:[0,1,2].map(i=>int(a[11]?.[i],0,40)),score:int(data.score,0,100),pouring:phase==='pour'&&a[3]>0}
 }
 function join(hooks){
   const m=window.PW_MATCH;if(!m||m.machineId!==game||m.npc)return;
   const watch=m.role==='spectator';
   let seatInfo;
   try{seatInfo=JSON.parse(sessionStorage.getItem('pw_arcade_session'))}catch{}
   // Player urls must be reached via an occupied arcade seat.
   if(!watch&&(!seatInfo||seatInfo.machineId!==game||Date.now()-seatInfo.ts>1800000)){
     hooks.blocked();return
   }
   const viewers=['準備','広げ中','焼き中','お皿へ','飾り中','包み中','完成'];
   let active=0,views=[],previous='',requested=false,focus=0,sentAt=0;
   const order=r=>{let k=0;for(const c of m.room)k=(k*31+c.charCodeAt(0))%12;return (k+r-1)%12};
   function update(){
     if(!active)return;
     if(api.spectator){
       hooks.watch(views[focus],focus,order(active),api.specAllowed,views);
     }else{
       const other=views[1-api.seat];
       hooks.rival(other?.phase==='result'?other.score+'点':viewers[phases.indexOf(other?.phase)]||'準備中',other,api.phase);
       if(!requested&&api.connected&&api.phase==='playing'&&views[0]?.phase==='result'&&views[1]?.phase==='result'){
         requested=true;api.finish({score:views[api.seat].score,winner:Math.sign(views[0].score-views[1].score)})
       }
     }
   }
   function init(round,data={}){
     if(active===round)return;
     active=round;views=[0,1].map(i=>decode(data[i],round));previous='';requested=false;
     if(!api.spectator)hooks.play(order(round),api.seat,views[api.seat]);
     update()
   }
   const api=PWSession.join({game,machineId:game,
     onWelcome(msg,sess){
       if(msg.spectator)sess.spectator=true;
       if(msg.phase==='waiting')return;
       if(active!==msg.round)init(msg.round,msg.snapBySeat);
       else{
         for(const i of [0,1])if(i!==api.seat)views[i]=decode(msg.snapBySeat?.[i],active);
         previous='';requested=false;update()
       }
     },
     onStart(msg){if(!msg.replay)init(api.round)},
     onSnapshot(msg){if(msg.from!==0&&msg.from!==1)return;
       const data=decode(msg.data,active);if(!data)return;views[msg.from]=data;update()},
     onRotated(){active=0},onPromoted(){active=0},
     onPresence(msg){if(active===msg.round)update()},
     onFinished(){update()},
     onStatus(){if(apiRef&&apiRef.spectator&&!apiRef.specAllowed){views=[];update()}}
   });
   var apiRef=api;
   window.__pwSession=api;document.body.classList.add('crepeRoom');
   hooks.wait();
   const timer=setInterval(()=>{
     if(!active||api.spectator||!api.connected||api.phase!=='playing'||api.round!==active)return;
     const s=hooks.state();if(!s||s.kind!=='online')return;
     const data=encode(s,active),sig=JSON.stringify(data);
     if(sig===previous||Date.now()-sentAt<110)return;
     sentAt=Date.now();previous=sig;api.snapshot(data);views[api.seat]=decode(data,active);update()
   },240);
   api.togglePlayer=()=>{focus=1-focus;update()};
   api.exit=()=>{clearInterval(timer);api.leave();location.href='arcade.html'};
   return api
 }
 return {join}
})();
