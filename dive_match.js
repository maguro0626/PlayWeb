// The two seats share a seed. Only each diver's changing state and loot mask are sent.
window.DiveMatch=function(hooks){
 const game='rakko',m=window.PW_MATCH,D=DiveCore;
 if(!m||m.machineId!==game||m.npc||new URLSearchParams(location.search).has('solo'))return null;
 let seat;
 try{seat=JSON.parse(sessionStorage.pw_arcade_session)}catch{}
 if(m.role!=='spectator'&&(seat?.machineId!==game||!(Date.now()-seat.ts<1800000))){
   hooks.wait('ゲーセンの台から参加してください');return null
 }
 let active=0,views=[],focus=0,previous='',sent=0,requested=false,seed,api;
 function refresh(){
   if(!active||!api)return;
   if(api.spectator){hooks.watch(api.specAllowed?views[focus]:null,focus,views[1-focus]);return}
   const other=views[1-api.seat],mine=views[api.seat];
   hooks.rival(other,api.phase==='finished');
   if(!requested&&api.connected&&api.phase==='playing'&&mine?.phase==='result'&&other?.phase==='result'){
     requested=true;api.finish({winner:Math.sign(views[0].score-views[1].score),score:mine.score})
   }
 }
 function init(round,data={}){
   if(active===round)return;
   active=round;seed=round;
   for(const c of m.room)seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
   views=[0,1].map(i=>D.decode(data[i],round,seed));previous='';requested=false;sent=0;
   if(!api.spectator)hooks.play(seed,views[api.seat],m.room+'-'+round);
   refresh()
 }
 hooks.wait('相手を待っています…');
 api=PWSession.join({game,machineId:game,
   onWelcome(msg){
     if(msg.phase==='waiting')return;
     if(active!==msg.round)init(msg.round,msg.snapBySeat);
     else{
       for(const i of [0,1])if(i!==api.seat)views[i]=D.decode(msg.snapBySeat?.[i],active,seed);
       previous='';requested=false;refresh()
     }
   },
   onStart(){init(api.round)},
   onSnapshot(msg){
     if(msg.from!==0&&msg.from!==1)return;
     if(active!==api.round&&api.spectator)init(api.round);
     const d=D.decode(msg.data,active,seed);
     if(d){views[msg.from]=d;refresh()}
   },
   onRotated(){active=0;hooks.wait('次のダイブを準備中')},
   onPromoted(){active=0;hooks.wait('参加を待っています')},
   onPresence(){refresh()},onFinished(){refresh()},
   onSpectateChange(on){if(!on&&api.spectator)views=[];refresh()},
   onStatus(_,session){if(session.spectator&&!session.specAllowed){views=[];refresh()}}
 });
 window.__pwSession=api;
 const timer=setInterval(()=>{
   if(!active||api.spectator||!api.connected||api.phase!=='playing'||api.round!==active)return;
   const s=hooks.state();if(!s)return;
   const data=D.encode(s,active),sig=JSON.stringify(data);
   if(previous===sig&&(s.phase!=='result'||Date.now()-sent<1600))return;
   sent=Date.now();previous=sig;api.snapshot(data);views[api.seat]=D.decode(data,active,seed);refresh()
 },230);
 api.togglePlayer=()=>{focus=1-focus;refresh()};
 api.exit=()=>{clearInterval(timer);api.leave();location.href='arcade.html'};
 return api
};
