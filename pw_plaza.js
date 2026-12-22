// Daybreak Court. Coordinates are metres, the entrance faces the positive Z axis.
import * as T from 'three';
import {HDRLoader} from './lib/three185/examples/jsm/loaders/HDRLoader.js';
import {mergeGeometries} from './lib/three185/examples/jsm/utils/BufferGeometryUtils.js';
const $=id=>document.getElementById(id),pi=Math.PI,tau=2*pi;
const {sin,cos,abs,hypot,max,min}=Math;
let seed=9371;
const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
const vec=(x,y,z)=>new T.Vector3(x,y,z);
const smooth=(x,a,b)=>T.MathUtils.smoothstep(x,a,b);
const height=(x,z)=>.12*smooth(hypot(x,z),3,18)*(sin(x*.43)+sin(z*.69)*cos(x*.25))*(1-smooth(-z,13,17))+.9*smooth(abs(x),9,25)*cos(.18*z+.6);
const lit=(color,metalness,roughness,extra)=>new T.MeshStandardMaterial({color,metalness,roughness,...extra});
const gold=lit(0xe6b168,.87,.24),edge=lit(0xffdc89,.77,.18),teal=lit(0x173b3c,.61,.34),ivory=lit(0xf5e1bd,.21,.46),recess=lit(0x513429,.7,.38);
const shine=lit(0xffdb82,.25,.18,{emissive:0xffc35d,emissiveIntensity:1.6});
function stones(scene){
  // Bake the local transforms of the masonry and ornaments once. One mesh per finish.
  const groups=new Map();
  function piece(g,m,x,y,z,rx=0,ry=0,rz=0){
    if(!groups.has(m))groups.set(m,[]);
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')));
    g.translate(x,y,z);g.deleteAttribute('uv');
    groups.get(m).push(g.index?g.toNonIndexed():g);
  }
  function disc(x,y,z,r,h,m,rt=r){
    piece(new T.CylinderGeometry(rt,r,h,80),m,x,y+h*.5,z);
  }
  function ring(x,y,z,r,d,m,vertical=false){
    piece(new T.TorusGeometry(r,d,7,96),m,x,y,z,vertical?0:pi*.5);
  }
  const Z=-22;
  // Footing, enamel, brass rim and 72 individually angled minute markings.
  disc(0,-.065,0,1.32,.141,recess,1.28);disc(0,.076,0,1.28,.034,gold,1.25);
  disc(0,.11,0,1.227,.012,teal);
  for(const [r,d,m] of [[1.19,.024,edge],[1.13,.009,ivory],[1.015,.024,gold],[.98,.011,edge],[.92,.007,ivory],[.39,.021,gold],[.35,.009,ivory]])ring(0,.124,0,r,d,m);
  for(let i=0;i<72;i++){
    const t=tau*i/72;
    piece(new T.BoxGeometry(i%3?.008:.022,.006,i%3?.04:.075),i%3?gold:edge,sin(t)*1.088,.126,cos(t)*1.088,0,t);
    if(i%9===0)piece(new T.ConeGeometry(.081,.52,4),gold,sin(t)*.64,.129,cos(t)*.64,pi*.5,t);
  }
  for(let i=0;i<7;i++) {
    disc(0,i*.115-.075,Z,5.45-i*.31,.117,ivory);
    ring(0,i*.115+.02,Z,5.42-i*.31,.032,gold);
  }
  disc(0,.724,Z,3.57,.036,teal);
  // Sweep a tapered, fluted, arched cross-section along a spline.
  function blade(path,depth,finish){
    const curve=new T.CatmullRomCurve3(path.map(([x,y,z])=>vec(x,y,z)));
    const rails=[[],[],[]],u=path.length-1,steps=32;
    const section=[[-1,0],[-.92,.07],[-.52,.19],[0,.24],[.47,.18],[.93,.05],[1,0],[.66,-.11],[-.66,-.11]];
    const g=new T.BufferGeometry(),points=[],idx=[];
    for(let j=0;j<=steps;j++){
      const t=j/steps,p=curve.getPoint(t),q=curve.getTangent(t),a=vec(-q.y,q.x,0).normalize();
      const w=path[min(u-1,Math.floor(t*u))][3],f=t*u-min(u-1,Math.floor(t*u));
      const r=T.MathUtils.lerp(w,path[min(u,Math.floor(t*u)+1)][3],f);
      section.forEach(([h,v],k)=>{
        const b=p.clone().addScaledVector(a,h*r);b.z+=v*depth;
        if(k===0||k===3||k===6)rails[k/3].push(b.clone());
        points.push(b.x,b.y,b.z);
        const l=j*section.length+k,n=j*section.length+(k+1)%section.length;
        if(j)idx.push(l-section.length,l,n-section.length,n-section.length,l,n);
      });
    }
    g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.computeVertexNormals();
    finish.side=T.DoubleSide;piece(g,finish,0,0,0);
    rails.forEach((line,i)=>piece(new T.TubeGeometry(new T.CatmullRomCurve3(line),32,i===1?.018:.041,6,false),i===1?gold:edge,0,0,0));
  }
  for(const s of [-1,1]){
    const paths=[
      [[.24,8.92,1.07,.19],[1.6,9.1,1.1,.45],[3.6,9.34,.75,.34],[6.5,10.4,.3,.22],[9.8,12.8,-.61,.002]],
      [[.86,8.88,.46,.14],[2,8.35,1.01,.18],[4,8.25,1,.19],[7.6,9,.44,.16],[11.4,10.35,-.75,.004]],
      [[1.1,8.61,.73,.08],[2.9,7.87,.74,.14],[5,7.57,.7,.135],[7.9,8.35,.27,.008]],
      [[.48,9.28,.45,.13],[1.6,9.94,.94,.43],[2.5,11.06,.75,.45],[3.28,13.14,-.38,.01]]
    ];
    for(const path of paths)blade(path.map(([x,y,z,r])=>[x*s,y,Z+z,r]),1,ivory);
    for(const j of [-1,1]){
      const ribbon=[[3.95,.69,1.45,.59],[2.7,2.25,1.6,.86],[1.68,4.7,1.18,.68],[1.14,7.25,1,.43],[.98,8.85,1,.31]];
      blade(ribbon.map(([x,y,z,r])=>[s*x,y,Z+z*j,r]),2,j===1?ivory:teal);
      for(const m of [0,1]) {
        const pts=ribbon.map(([x,y,z])=>vec(s*(x-.9+.18*m),y,Z+j*z));
        piece(new T.TubeGeometry(new T.CatmullRomCurve3(pts),28,.05,8,false),m?gold:teal,0,0,0);
      }
    }
    for(const p of [4.65,5.65,6.65]){
      const x=p*s;
      piece(new T.BoxGeometry(.94,.72,.98),recess,x,.36,Z+.6);
      piece(new T.BoxGeometry(.88,.65,1),gold,x,.41,Z+.6);
      piece(new T.BoxGeometry(1,.095,1.14),ivory,x,.79,Z+.6);
    }
  }
  for(const [h,r,m] of [[8.21,1.43,gold],[8.31,1.51,teal],[8.5,1.7,edge],[8.6,1.88,ivory],[8.72,1.91,gold],[8.92,1.72,teal],[9.13,1.54,gold],[9.24,1.38,edge]])disc(0,h,Z,r,.205,m,r+.09);
  disc(0,9.42,Z,.29,2.1,gold,.112);
  for(const r of [.43,.56,1.03,1.43,1.69])ring(0,11.65,Z,r,r===1.03?.06:.024,r===.43?shine:edge,true);
  piece(new T.SphereGeometry(.35,24,16),shine,0,11.65,Z);
  for(let i=0;i<48;i++){
    const a=i*tau/48,l=i%6===0?1.55:i%2===0?.94:.54;
    piece(new T.ConeGeometry(i%2?.055:.106,l,5),i%2?edge:gold,cos(a)*(1+l*.5),11.65+sin(a)*(1+l*.5),Z,0,0,a-pi/2);
    if(i%3===0)piece(new T.OctahedronGeometry(.078),shine,cos(a)*1.68,11.65+sin(a)*1.68,Z+.043);
  }
  for(const [m,parts] of groups){
    const mesh=new T.Mesh(mergeGeometries(parts),m);
    mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);
    for(const g of parts)g.dispose();
  }
}
async function start(){
  const canvas=$('world'),renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(min(devicePixelRatio,1.65,Math.sqrt(2300000/(innerWidth*innerHeight))));
  window.THREE=T;
  const pipeline=PWRender(renderer);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.055,550);
  function resize(){
    renderer.setSize(innerWidth,innerHeight,false);
    camera.aspect=innerWidth/innerHeight;
    camera.fov=camera.aspect<1?70:50;
    camera.updateProjectionMatrix();pipeline.reset();
  }
  resize();window.addEventListener('resize',resize);
  const load=new T.TextureLoader();
  const [hdr,groundTex,groundNor]=await Promise.all([
    new HDRLoader().loadAsync('lib/daylight.hdr'),
    load.loadAsync('lib/grassland.jpg'),load.loadAsync('lib/grassland-normal.jpg')
  ]);
  hdr.mapping=T.EquirectangularReflectionMapping;
  scene.background=scene.environment=hdr;
  scene.backgroundIntensity=.81;
  scene.environmentIntensity=.43;
  renderer.toneMappingExposure=1.04;
  scene.fog=new T.FogExp2(0xcccacc,.0043);
  for(const tex of [groundTex,groundNor]){
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.anisotropy=min(6,renderer.capabilities.getMaxAnisotropy());
  }
  groundTex.colorSpace=T.SRGBColorSpace;
  const sunlight=new T.DirectionalLight(0xffe4bd,2.4);
  sunlight.position.set(-35,48,25);
  sunlight.target.position.set(0,0,-10);
  scene.add(new T.HemisphereLight(0xe0ebff,0xd7b179,1.55),sunlight,sunlight.target);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  sunlight.castShadow=true;
  Object.assign(sunlight.shadow.camera,{left:-21,right:21,top:22,bottom:-22,near:25,far:115});
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.mapSize.set(1536,1536);sunlight.shadow.normalBias=.024;sunlight.shadow.bias=-.00025;
  const land=new T.PlaneGeometry(124,124,168,168).rotateX(-pi/2);
  const {position,uv}=land.attributes;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i);
    position.setY(i,height(x,z));
    uv.setXY(i,x/6+sin(z*.34)*.042,z/6+cos(x*.44)*.034);
  }
  land.computeVertexNormals();
  const lawn=new T.Mesh(land,lit(0xe6f7c3,0,.95,{map:groundTex,normalMap:groundNor,normalScale:new T.Vector2(.53,.53)}));
  lawn.receiveShadow=true;scene.add(lawn);
  const ridge=window.PWRidge(T,scene);
  stones(scene);
  const hero=window.PWTraveller(T);scene.add(hero.root);
  const pawn=hero.root;
  let yaw=0,pitch=0,time=0,v=0,face=0;
  const keys=new Set(),stick=$('stick'),tip=$('tip'),enter=$('enter');
  let walk,look,mx=0,mz=0;
  function reset(){keys.clear();walk=look=null;mx=mz=0;stick.hidden=true}
  function hide(on){
    document.body.classList.toggle('quiet',on);
    if(!on)tip.hidden=enter.hidden===false;
  }
  $('photo').onclick=()=>hide(true);
  addEventListener('keydown',e=>{
    if(e.key==='Escape')hide(false);
    if(e.key==='h')hide(!document.body.classList.contains('quiet'));
    keys.add(e.code);
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  addEventListener('blur',reset);
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    const input={id:e.pointerId,x:e.clientX,y:e.clientY};
    if(input.x<innerWidth*.5&&!walk){
      walk=input;stick.hidden=false;
      stick.style.left=input.x-47+'px';stick.style.top=input.y-47+'px';
      stick.firstElementChild.style.transform='none';
    }else if(!look)look={...input,startX:input.x,startY:input.y};
  };
  canvas.onpointermove=e=>{
    if(e.pointerId===walk?.id){
      const x=e.clientX-walk.x,z=e.clientY-walk.y,d=max(35,hypot(x,z));
      mx=x/d;mz=z/d;
      stick.firstElementChild.style.transform='translate('+mx*35+'px,'+mz*35+'px)';
    }
    if(e.pointerId===look?.id){
      yaw-=(e.clientX-look.x)*.005;pitch=min(.33,max(-.42,pitch+(e.clientY-look.y)*.003));
      look.x=e.clientX;look.y=e.clientY;
    }
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(e.pointerId===walk?.id){
      if(hypot(mx,mz)<.05)hide(false);
      walk=null;mx=mz=0;stick.hidden=true;
    }
    if(e.pointerId===look?.id){
      if(hypot(look.x-look.startX,look.y-look.startY)<6)hide(false);
      look=null;
    }
  };
  const key=(a,b)=>Number(keys.has(a)||keys.has(b));
  function step(dt){
    time+=dt;
    const ox=mx+key('ArrowRight','KeyD')-key('ArrowLeft','KeyA');
    const oz=mz+key('ArrowDown','KeyS')-key('ArrowUp','KeyW');
    const amount=hypot(ox,oz);
    if(amount>.075){
      face=yaw+Math.atan2(-ox,-oz);tip.hidden=true;
    }
    const diff=face-pawn.rotation.y;
    pawn.rotation.y+=Math.atan2(sin(diff),cos(diff))*min(1,dt*14);
    v+=((amount>.075?min(1,amount)*2.7:0)-v)*(1-Math.exp(-dt*15));
    const p=pawn.position;
    let x=p.x-sin(face)*v*dt,z=p.z-cos(face)*v*dt;
    const range=max(1,hypot(x,z+6)/19);
    x/=range;z=(z+6)/range-6;
    // Keep a clear route to the threshold and prevent walking through a buttress.
    if(z<-18.6&&abs(x)<7.45)z=-18.6;
    const pad=1-smooth(hypot(x,z),1.05,1.42),steps=smooth(hypot(x,z+22),3.28,5.58);
    p.set(x,height(x,z)+.129*pad+.76*(1-steps),z);
    enter.hidden=hypot(x,z+22)>6.45;
    if(!enter.hidden)tip.hidden=true;
    hero.update(dt,v,time);ridge.update(time);
  }
  function place(){
    const portrait=camera.aspect<1,dist=portrait?3.86:3.47;
    const y=portrait?1.14:.91,dx=portrait?.34:.42;
    const focus=pawn.position;
    camera.position.set(focus.x+sin(yaw)*dist+cos(yaw)*dx,focus.y+y-sin(pitch)*dist,focus.z+cos(yaw)*dist-sin(yaw)*dx);
    camera.rotation.set((portrait?.105:.146)+pitch,yaw+.014,0,'YXZ');
  }
  let last=0,acc=0;
  document.addEventListener('visibilitychange',()=>{last=0;reset()});
  function frame(now){
    acc+=last?min(.15,(now-last)*.001):0;last=now;
    while(acc>=1/60){step(1/60);acc-=1/60}
    place();pipeline.render(scene,camera);requestAnimationFrame(frame);
  }
  step(0);place();pipeline.render(scene,camera);
  $('loading').hidden=true;tip.hidden=false;
  window.setTimeout(()=>tip.hidden=true,5200);
  window.PWPlaza={position:pawn.position,stats:pipeline.stats};
  pipeline.reset(); requestAnimationFrame(frame);
}
start().catch(err=>{
  console.error(err);
  $('loading').querySelector('small').textContent='広場を開けませんでした。左上からゲーセンに戻れます。';
});
