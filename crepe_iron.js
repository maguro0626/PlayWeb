// A 29 cm hotplate. Volume is stored as depth in mm at equally spaced sites.
// The spreader transfers batter between sites under its blade, never filling
// sectors merely because the pointer passed through the same angle.
window.CrepeIron=(()=>{
 'use strict';
 const {min,max,abs,sqrt,hypot,atan2,PI,sin,cos,round,exp}=Math;
 const {clamp,tau}=CrepeArt;
 const N=81,K=N*N,R=(N-1)*.5,ml=(145/R)**2/1000,wet=.147;
 const field=()=>new Float32Array(K),X=field(),Y=field(),dist=field(),noise=field(),rim=field(),sites=[];
 const index=(x,y)=>round((1-clamp(y,-1,1))*R)*N+round((1+clamp(x,-1,1))*R);
 const random=CrepeArt.rng(791);
 for(let i=0;i<K;i++){
   const x=X[i]=i%N/R-1,y=Y[i]=1-Math.floor(i/N)/R,r=dist[i]=hypot(x,y);
   noise[i]=random()-.5;
   const a=atan2(y,x);
   if(r<=.966+.007*sin(16*a)+.005*sin(39*a)+noise[i]*.008)sites.push(i)
 }
 const scratch=field(),nearby=new Uint16Array(K),weight=field();
 const viscosity=c=>clamp((3*c.flour/(c.milk+50*c.egg))**.68*(1.3-.3*c.blend),.66,1.68);
 function create(c){
   return {h:field(),fat:field(),trail:field(),face:[field(),field()],rate:field(),dent:field(),rev:0,oilRev:0,
     butter:false,bx:-.3,by:.18,cx:0,cy:0,force:55,tool:{x:0,y:0,a:0},portion:c.portion,
     thick:0,even:0,seconds:0,actual:c.temp,theta:0,target:0,peel:0,peek:false,drag:0,
     press:null,released:0,pressed:0,marks:[],hot:0,scorched:0,assisted:false}
 }
 function butter(p,x,y){
   const a=min(1,.89/max(.001,hypot(x,y)));p.bx=x*a;p.by=y*a;
   for(const i of sites){
     const q=1-((X[i]-p.bx)**2+(Y[i]-p.by)**2)/.026;
     if(q>0)p.fat[i]=min(1,p.fat[i]+q*(.39+noise[i]*.19))
   }
   p.oilRev++;p.rev++
 }
 function pool(p,c,t){
   const size=.364*sqrt(c.portion/70/viscosity(c))*(.27+.73*t**.46);
   const h=p.h;p.trail.fill(0);
   let volume=0;
   for(const i of sites){
     const x=X[i]-p.cx,y=Y[i]-p.cy;
     const v=clamp((1-(x*x+y*y)/(size*size)) * 3.8+.065*noise[i]);
     volume+=h[i]=v*(1+.11*v+.018*noise[i])
   }
   const factor=c.portion*t/(max(.001,volume)*ml);
   for(const i of sites)h[i]*=factor;
   p.tool={x:p.cx,y:p.cy,a:0};p.rev++
 }
 // Symmetric flux across cell boundaries. Empty patches only get filled by
 // batter that actually reaches them. The iron's lip is a no-flux boundary.
 for(const i of sites)rim[i]=1;
 function level(p,k){
   const h=p.h;
   scratch.fill(0);
   for(const i of sites){
     const d=h[i];
     if(rim[i+1]){const v=(d-h[i+1])*k;scratch[i]-=v;scratch[i+1]+=v}
     if(rim[i+N]){const v=(d-h[i+N])*k;scratch[i]-=v;scratch[i+N]+=v}
   }
   for(const i of sites)h[i]+=scratch[i]
 }
 function dab(p,x,y,amount){
   let total=0;
   for(const i of sites)total+=weight[i]=max(0,1-((X[i]-x)**2+(Y[i]-y)**2)/.054);
   if(total>0){
     for(const i of sites)p.h[i]+=amount*weight[i]/(total*ml);
     p.portion+=amount;p.rev++
   }
 }
 // Blade sweeps perpendicular to the drag. Excess rolls along its leading
 // edge; the trailing film depends on pressure, speed and viscosity.
 function stroke(p,c,x,y,u,v,seconds){
   const dx=u-x,dy=v-y,d=hypot(dx,dy);
   if(d<.0005)return;
   const fx=dx/d,fy=dy/d,rx=fy,ry=-fx;
   const along=clamp((x*rx+y*ry)*.31,-.24,.24);
   const viscosityRatio=viscosity(c),speed=clamp(d/max(.009,seconds),.12,5);
   const gap=(1.54-.009*p.force)*viscosityRatio**.47*(.94+.041*speed);
   const n=Math.ceil(d*R*1.2),step=d*R/n;
   const h=p.h;
   for(let j=1;j<=n;j++){
     const ax=x+dx*j/n-rx*along,ay=y+dy*j/n-ry*along;
     let count=0,load=0,demand=0,front=0;
     for(const i of sites){
       const a=X[i]-ax,b=Y[i]-ay,l=a*rx+b*ry;
       if(abs(l)>.504)continue;
       const z=a*fx+b*fy;
       if(z<-.079||z>.093)continue;
       const soft=clamp((.506-abs(l))*24);
       // At a hard press the bar scrapes very thin ridges into the film.
       const target=gap*(1+.065*sin(l*125)+.073*noise[i]+.08*l);
       const pull=max(0,h[i]-target)*soft*min(1,step*.94/viscosityRatio)*clamp((.08-z)*17);
       load+=pull;h[i]-=pull;
       demand+=scratch[i]=max(0,target-h[i])*soft*clamp((.088-z)*18);
       front+=weight[i]=max(0,1-abs(z-.062)*26)*soft*(1+.20*l);
       nearby[count++]=i
     }
     const filled=demand?min(1,load/demand):0,overflow=max(0,load-demand);
     if(count){
       for(let l=0;l<count;l++){
         const i=nearby[l];
         h[i]+=scratch[i]*filled+overflow*(front>0?weight[i]/front:1/count);
         const depth=(X[i]-ax)*rx+(Y[i]-ay)*ry;
         if(h[i]>wet)p.trail[i]=.5+.31*sin(depth*89+step*.3)+.16*sin(depth*152)+.12*noise[i]
       }
     }
   }
   p.relax=15;p.tool={x:u-rx*along,y:v-ry*along,a:atan2(ry,rx)};
   p.probe=index(u-fx*.09,v-fy*.09);
   level(p,.055/viscosityRatio);p.rev++
 }
 function rest(p,c){
   // Thin films stick while deep ridges run down under their own weight.
   const h=p.h;
   for(const i of sites)weight[i]=clamp((h[i]-.41)/2.4,.18,1);
   const k=.14/viscosity(c);
   scratch.fill(0);
   for(const i of sites)for(let j=0;j<2;j++){
     const o=i+(j?N:1);if(!rim[o])continue;
     const v=(h[i]-h[o])*max(weight[i],weight[o])*k;
     scratch[i]-=v;scratch[o]+=v
   }
   for(const i of sites)h[i]+=scratch[i];
   p.relax--;p.rev++
 }
 function measure(s){
   const p=s.pan,h=p.h;
   let sum=0,count=0,sq=0;
   s.edge.fill(0);
   for(const i of sites){
     if(h[i]<wet)continue;
     const angle=atan2(s.chef.side?-Y[i]:Y[i],X[i])+p.theta;
     const j=(round(angle/tau*64)%64+64)%64;
     s.edge[j]=max(s.edge[j],clamp((dist[i]-.31)/.655));
     sum+=h[i];sq+=h[i]*h[i];count++
   }
   p.thick=sum/max(1,count);
   p.even=clamp(p.thick/sqrt(max(.001,sq/max(1,count))));
   s.cover=count/sites.length
 }
 function assist(s,dt){
   const p=s.pan;
   const q=clamp(1-s.auto/2),a=q*tau*1.55,r=.44+q*.34;
   const x=r*cos(a),y=r*sin(a),o=p.autoPt||[0,0];
   stroke(p,s.chef,...o,x,y,dt);
   p.autoPt=[x,y];
   // Gradually even out the remaining excess with a constant-gap finishing pass.
   const avg=p.portion/(ml*sites.length),f=clamp(dt*6*q);
   for(const i of sites)p.h[i]+=(avg-p.h[i])*f;
   if(!s.auto)p.autoPt=null;
   measure(s)
 }
 function position(p,x,y,side){
   const a=cos(p.theta),b=sin(p.theta);
   return [a*x+b*y,(side?-1:1)*(a*y-b*x)]
 }
 function press(p,x,y,side){
   const [u,v]=position(p,x,y,side),idx=index(u,v);
   if(p.h[idx]<wet||hypot(x,y)>1)return false;
   p.press={x,y,u,v};p.rev++;return true
 }
 function rates(p,c){
   const a=cos(p.theta),b=sin(p.theta),mirror=c.side?-1:1;
   p.active=0;
   for(const i of sites){
     const h=p.h[i];if(h<wet){p.rate[i]=0;continue}
     const x=a*X[i]-b*Y[i]*mirror,y=b*X[i]+a*Y[i]*mirror;
     // A hotter ring above the burner, a cold gap by the handle and retained heat.
     const radiant=.88+.29*exp(-((dist[i]-.60)**2)/.043)+.11*x-.12*y+.08*sin(6*x+3*y);
     const water=clamp((1.06/(.24+.76*h))**.55,.38,1.64);
     const edge=dist[i]>.86?1+.19*clamp((dist[i]-.86)*10):1;
     p.rate[i]=radiant*water*edge*(1+p.fat[i]*.22+noise[i]*.084);
     p.active++
   }
 }
 function start(s){
   const p=s.pan,c=s.chef;
   p.off=false;p.seconds=0;p.actual-=c.side?2:12*clamp(p.portion/70,.7,1.4);
   p.peek=false;p.peel=p.drag=0;p.press=null;p.marks=[];p.rev++;
   rates(p,c);
   const rnd=CrepeArt.rng(748);
   for(let j=0;j<155;j++){
     const i=sites[Math.floor(rnd()*sites.length)];
     if(p.h[i]<wet||dist[i]>.92)continue;
     p.marks.push({i,x:X[i],y:Y[i],at:.09+.37*rnd(),r:.013+.04*rnd()**2,life:.16+.17*rnd(),popped:false})
   }
 }
 function bubble(p,c,b){
   if(b.popped)return 0;
   const q=(p.face[c.side][b.i]-b.at)/b.life;
   return q>0&&q<1?sin(PI*q):0
 }
 function flatten(p,c){
   if(!p.press)return;
   for(const b of p.marks){
     if(bubble(p,c,b)>0&&hypot(p.press.u-b.x,p.press.v-b.y)<.163){
       b.popped=true;p.pressed++;p.dent[b.i]=1
     }
   }
 }
 function tick(s,dt){
   const p=s.pan,c=s.chef;
   if(!p.off){p.seconds+=dt;p.actual+=(c.temp-p.actual)*dt*1.47}
   if(p.target!==p.theta){
     p.theta+=min(dt*3.82,p.target-p.theta);
     rates(p,c)
   }
   const peel=max(p.peek?1:0,p.drag);
   p.peel+=clamp(peel-p.peel,-dt*5.6,dt*5.6);
   const surface=p.face[c.side],force=p.press;
   const base=p.off?0:dt/(c.side?8.1:11.25)*2**((p.actual-180)/49)*(.86+c.sugar*.0095);
   const f=sin(p.theta),g=cos(p.theta);
   let sum=0,scorched=0,peak=0;
   for(const i of sites){
     if(!p.rate[i])continue;
     const y=f*X[i]+g*Y[i]*(c.side?-1:1);
     const weight=force?clamp(1-((X[i]-force.u)**2+(Y[i]-force.v)**2)/.028):0;
     const hot=base*p.rate[i]*(1+weight*1.7)*(p.peel>0&&y<-.92+.41*p.peel?.06:1);
     const v=surface[i]=min(1.4,surface[i]+hot);
     sum+=v;peak=max(peak,v);if(v>.942)scorched++
   }
   if(force)flatten(p,c);
   p.hot=peak;p.scorched=scorched/max(1,p.active);
   s.heat=clamp(sum/max(1,p.active));p.rev++
 }
 // Album stores only a 41x41 quantised surface and orientation, never the
 // working buffers or a framebuffer. Earlier albums have no plate data.
 function pack(p){
   if(!p)return;
   let bits='';
   for(let y=0;y<N;y+=2)for(let x=0;x<N;x+=2){
     const n=y*N+x;
     const h=round(clamp(Math.cbrt(p.h[n]/16))*15),a=round(clamp(p.face[0][n]/1.4)*63),b=round(clamp(p.face[1][n]/1.4)*63);
     bits+=String.fromCharCode(h*16+(a>>2),(a%4)*64+b)
   }
   return [btoa(bits),p.theta]
 }
 function restore(c,data){
   if(!Array.isArray(data)||typeof data[0]!=='string'||data[0].length!==4484)return;
   const p=create(c);let bits;
   try{bits=atob(data[0])}catch{return}
   if(bits.length!==3362)return;
   let n=0;
   for(let y=0;y<N;y+=2)for(let x=0;x<N;x+=2){
     const i=y*N+x,a=bits.charCodeAt(n++),b=bits.charCodeAt(n++);
     p.h[i]=16*((a>>4)/15)**3;p.face[0][i]=((a%16)*4+(b>>6))*1.4/63;p.face[1][i]=(b%64)*1.4/63
   }
   for(const arr of [p.h,...p.face]){
     for(let y=0;y<N;y+=2)for(let x=1;x<N;x+=2){const i=y*N+x;arr[i]=(arr[i-1]+arr[i+1])*.5}
     for(let y=1;y<N;y+=2)for(let x=0;x<N;x++){const i=y*N+x;arr[i]=(arr[i-N]+arr[i+N])*.5}
   }
   const volume=p.h.reduce((sum,h)=>sum+h,0)*ml;
   const ratio=volume?clamp(c.portion/volume,.5,2):1;
   for(let i=0;i<K;i++)p.h[i]*=ratio;
   p.theta=p.target=Number(data[1])||0;p.rev++;return p
 }
 function stats(p){
   const total=p.h.reduce((a,v)=>a+v,0)*ml;
   return {ml:+total.toFixed(3),mm:+p.thick.toFixed(2),even:+p.even.toFixed(3),temp:round(p.actual),
     off:!!p.off,seconds:+p.seconds.toFixed(2),pressed:p.pressed,peel:p.peel,theta:p.theta,scorch:p.scorched,peak:p.hot,
     fat:p.fat.reduce((a,v)=>a+v,0)/sites.length,probe:p.h[p.probe]||0}
 }
 return {N,K,R,X,Y,dist,noise,sites,wet,ml,index,position,create,pool,butter,dab,stroke,rest,measure,assist,level,press,flatten,start,tick,bubble,pack,restore,stats}
})();
