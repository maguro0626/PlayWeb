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
const gold=lit(0xe6b168,.87,.24),edge=lit(0xffdc89,.77,.18),teal=lit(0x173b3c,.61,.34),ivory=lit(0xe4cfa8,.29,.38),recess=lit(0x513429,.7,.38);
const shine=lit(0xffdb82,.25,.18,{emissive:0xffc35d,emissiveIntensity:1.6});
function stones(scene,light){
  // Pick tessellation once. No swaps to a different silhouette mid-walk.
  const radial=light?56:80,segments=light?22:32,round=light?5:7;
  // Bake the local transforms of the masonry and ornaments once. One mesh per finish.
  const groups=new Map();
  function piece(g,m,x,y,z,rx=0,ry=0,rz=0){
    if(!groups.has(m))groups.set(m,[]);
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')));
    g.translate(x,y,z);g.deleteAttribute('uv');
    groups.get(m).push(g.index?g.toNonIndexed():g);
  }
  function disc(x,y,z,r,h,m,rt=r){
    piece(new T.CylinderGeometry(rt,r,h,radial),m,x,y+h*.5,z);
  }
  function ring(x,y,z,r,d,m,vertical=false){
    piece(new T.TorusGeometry(r,d,round,light?64:96),m,x,y,z,vertical?0:pi*.5);
  }
  const Z=-22;
  // Footing, enamel, brass rim and 72 individually angled minute markings.
  disc(0,-.065,0,1.32,.141,recess,1.28);disc(0,.076,0,1.28,.034,gold,1.25);
  disc(0,.11,0,1.227,.012,teal);
  for(const [r,d,m] of [[1.19,.024,edge],[1.13,.009,ivory],[1.015,.024,gold],[.98,.011,edge],[.92,.007,ivory],[.39,.021,gold],[.35,.009,ivory]])ring(0,.124,0,r,d,m);
  for(let i=0;i<72;i++){
    const t=tau*i/72;
    piece(new T.BoxGeometry(i%3?.008:.022,.006,i%3?.04:.075),i%3?gold:edge,sin(t)*1.088,.126,cos(t)*1.088,0,t);
    if(i%9===0)piece(new T.ConeGeometry(.081,.52,4).scale(1,1,.12),gold,sin(t)*.64,.129,cos(t)*.64,pi*.5,t);
  }
  for(let i=0;i<7;i++) {
    disc(0,i*.115-.075,Z,5.45-i*.31,.117,ivory);
    ring(0,i*.115+.02,Z,5.42-i*.31,.032,gold);
  }
  disc(0,.724,Z,3.57,.036,teal);
  // Sweep a tapered, fluted, arched cross-section along a spline.
  function blade(path,depth,finish){
    const curve=new T.CatmullRomCurve3(path.map(([x,y,z])=>vec(x,y,z)));
    const rails=[[],[],[]],u=path.length-1,steps=segments;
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
    rails.forEach((line,i)=>piece(new T.TubeGeometry(new T.CatmullRomCurve3(line),segments,i===1?.018:.041,light?4:6,false),i===1?gold:edge,0,0,0));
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
        piece(new T.TubeGeometry(new T.CatmullRomCurve3(pts),light?20:28,.05,light?5:8,false),m?gold:teal,0,0,0);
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
  // The inner bronze ribs follow the slope of the arch, leaving a person-sized opening.
  const arc=(m,points,r)=>piece(new T.TubeGeometry(new T.CatmullRomCurve3(points),light?24:40,r,light?4:5,false),m,0,0,0);
  for(const side of [-1,1]){
    for(let j=0;j<3;j++){
      const a=Array.from({length:29},(_,i)=>{
        const t=i/28;
        return vec(side*(.13+t*(9.35+j*.74)),8.62+2.14*t+1.75*sin(t*tau*.88)-j*.22,Z+.4+.9*sin(t*pi));
      });
      arc(j?gold:edge,a,.026-j*.004);
      for(let i=16;i<=28;i+=3){
        const p=a[i];
        piece(new T.OctahedronGeometry(.071),shine,p.x,p.y,p.z);
      }
    }
    const buttress=[vec(.19*side,8.58,Z+.91),vec(.39*side,6.05,Z+.94),vec(1.03*side,3.16,Z+1.26),vec(2.64*side,.68,Z+1.45)];
    arc(teal,buttress,.14);
    arc(edge,buttress.map(p=>vec(p.x,p.y,p.z+.13)),.041);
    for(const r of [1.02,1.51,2.07]){
      const points=[];
      for(let i=0;i<31;i++){
        const a=i*pi/30;
        points.push(vec(r*cos(a),3.64+r*1.8*sin(a),Z+.38));
      }
      if(side===1)arc(gold,points,.039);
    }
    for(let j=0;j<13;j++){
      const t=j/12;
      const x=.98+.98*t,h=4.55-2.72*t;
      piece(new T.CylinderGeometry(.021,.038,h,6),j%2?edge:gold,x*side,h*.5+.74,Z+.56);
    }
  }
  // Recessed fluted bronze doors. Radial rods on the transom pick up skylight
  // from different angles even when the sun is behind the player.
  const midnight=lit(0x102229,.47,.37);
  piece(new T.BoxGeometry(3.94,3.02,.48),midnight,0,2.2,Z-.89);
  const tympanum=new T.CylinderGeometry(1.98,1.98,.48,48);
  piece(tympanum,midnight,0,3.66,Z-.89,pi*.5);
  for(let i=-11;i<=11;i++){
    const x=i*.169,h=2.91+Math.sqrt(4-x*x);
    piece(new T.CylinderGeometry(.046,.054,h,7),teal,x,.74+h/2,Z-.65);
    if(i%4===0)piece(new T.BoxGeometry(.018,h,.054),gold,x,.74+h/2,Z-.58);
  }
  for(const r of [1.2,1.38,1.43,1.9]){
    ring(0,3.45,Z-.55,r,.028,r>1.3?gold:edge,true);
  }
  for(let i=0;i<24;i++){
    const a=i*tau/24;
    piece(new T.ConeGeometry(.043,i%3?.46:.75,4),gold,.91*cos(a),3.45+.91*sin(a),Z-.48,0,0,a-pi/2);
  }
  ring(0,3.45,Z-.53,.51,.027,shine,true);
  piece(new T.OctahedronGeometry(.21),shine,0,3.45,Z-.48);
  // Metallic fascia protects the edges of the wooden plinths.
  for(const s of [-1,1])for(const p of [4.65,5.65,6.65]){
    for(const h of [.12,.71])piece(new T.BoxGeometry(.97,.058,1.08),edge,p*s,h,Z+.6);
    for(const dx of [-.36,.36])piece(new T.BoxGeometry(.033,.66,1.065),teal,p*s+dx,.41,Z+.6);
    piece(new T.OctahedronGeometry(.094),teal,p*s,.41,Z+1.11);
  }
  for(let i=0;i<8;i++){
    const a=i*pi*.25;
    piece(new T.BoxGeometry(.015,.008,.39),ivory,sin(a)*.635,.139,cos(a)*.635,0,a);
    piece(new T.OctahedronGeometry(.025),edge,sin(a)*.943,.132,cos(a)*.943);
  }
  for(const [m,parts] of groups){
    const mesh=new T.Mesh(mergeGeometries(parts),m);
    mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);
    for(const g of parts)g.dispose();
  }
}
// Groups of curved grass blades and cup-shaped wildflowers follow the same surface.
// Split the bed by region so looking away actually culls the back half of the field.
function meadow(scene){
  const leaf=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  leaf.onBeforeCompile=s=>{
    // Both sides of a thin blade transmit soft skylight.
    s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  const field=new Map(),c=new T.Color();
  function sector(x,z){
    const id=Math.floor((x+4)/10)+16*Math.floor((z+4)/10);
    if(!field.has(id))field.set(id,{p:[],n:[],ind:[],col:[]});
    return field.get(id);
  }
  function vertex(batch,x,y,z,tone,nx=0,ny=1,nz=0){
    batch.p.push(x,y,z);batch.n.push(nx,ny,nz);
    batch.col.push(c.r*tone,c.g*tone,c.b*tone);
  }
  function blade(b,x,y,z,h,w,t,lean){
    const k=b.p.length/3,dx=cos(t),dz=sin(t),v=lean*h;
    vertex(b,x-w*dx,y,z-w*dz,.32);
    vertex(b,x+w*dx,y,z+w*dz,.39);
    vertex(b,x-dz*v,y+h,z+dx*v,1.28,-dz*.58,.81,dx*.58);
    b.ind.push(k,k+1,k+2);
  }
  const petal=[0xf2dbb4,0xf06d7c,0xa42c21,0xf3c9da,0xf4af38,0xc69cd8];
  function sprig(x,z,h,col,full){
    const b=sector(x,z),y=height(x,z),a=rnd()*tau;
    c.set(0x61752b);
    blade(b,x,y-.03,z,h+.05,.006,a,0);
    blade(b,x,y+.025,z,h*.63,.022,a+.66,.64);
    blade(b,x,y+.06,z,h*.47,.017,a+pi,.81);
    c.set(col).multiplyScalar(.73+rnd()*.49);
    const count=full?10:6,k=b.p.length/3,sz=(.029+rnd()*.038)*(full?1:1.4);
    const lift=rnd()*.41,dx=cos(a)*lift,dz=sin(a)*lift;
    vertex(b,x,y+h,z,.72);
    for(let j=0;j<count;j++){
      const q=j*tau/count+a,hx=cos(q)*sz,hz=sin(q)*sz;
      const w=j%2?.76:1.07;
      vertex(b,x+hx*w,y+h+sz*(j%2?.29:.56)+dx*hx+dz*hz,z+hz*w,j%2?1.08:1.46,-dx,.88,-dz);
      b.ind.push(k,k+1+(j+1)%count,k+1+j);
    }
    if(full){
      c.set(0xf6ad30);
      const s=sz*.31,q=b.p.length/3;
      vertex(b,x-s,y+h+.018,z-s,1);vertex(b,x+s,y+h+.014,z-s,.8);
      vertex(b,x+s,y+h+.015,z+s,.79);vertex(b,x-s,y+h+.018,z+s,1.16);
      b.ind.push(q,q+2,q+1,q,q+3,q+2);
    }
  }
  for(let i=0;i<9400;i++){
    const angle=rnd()*tau,r=1.3+18*rnd()**1.53;
    const x=sin(angle)*r,z=cos(angle)*r;
    if(z<0&&abs(x)<.8&&rnd()<.78)continue;
    const y=height(x,z);
    const b=sector(x,z),m=.84+.18*sin(x+z*3)+.16*cos(x*3-z*.8)+.22*rnd();
    c.set(rnd()<.18?0x947837:0x555f20).multiplyScalar(m);
    for(let j=0;j<4;j++)blade(b,x+rnd()*.13,y-.021,z+rnd()*.14,(.052+rnd()*.098)*m,.005+rnd()*.008,rnd()*tau,rnd()*.78);
  }
  for(const s of [-1,1]){
    for(let i=0;i<1590;i++){
      const u=rnd(),a=rnd(),x=s*(1.56+u*14.4),z=-12.36+u*7.7+a*2.48+sin(u*12)*.38;
      const hue=a>.86?3:a>.45?0:2;
      sprig(x,z,.19+rnd()*.18,petal[rnd()>.93?4:hue],abs(x)<5);
    }
  }
  for(let j=0;j<125;j++){
    const az=rnd()*tau,rad=2.1+rnd()*11,x=sin(az)*rad,z=cos(az)*rad;
    if(abs(x)<1.31||hypot(x,z)<1.9)continue;
    const hue=petal[Math.floor(rnd()*petal.length)];
    for(let i=0;i<12;i++)sprig(x+(rnd()-.5)*.85,z+(rnd()-.5)*.8,.11+rnd()*.27,hue,true);
  }
  for(const [x,z,col] of [[1.31,-1.12,3],[-1.26,-1.63,0],[1.7,-2.4,5]]){
    for(let i=0;i<19;i++)sprig(x+(rnd()-.5)*.48,z+(rnd()-.5)*.49,.14+rnd()*.23,petal[col],true);
  }
  for(const b of field.values()){
    const g=new T.BufferGeometry();g.setIndex(b.ind);
    for(const [name,values] of [['position',b.p],['normal',b.n],['color',b.col]])g.setAttribute(name,new T.Float32BufferAttribute(values,3));
    const mesh=new T.Mesh(g,leaf);mesh.receiveShadow=true;mesh.name='Wildflowers';scene.add(mesh);
  }
}
// Radial vertex opacity keeps soft contact under shoes and the near edge of the plinth
// when the adaptive renderer disables shadow maps.
function shade(scene,w,d,opacity){
  const g=new T.RingGeometry(.001,1,32,6).rotateX(-pi/2);
  const p=g.attributes.position,c=[];
  for(let i=0;i<p.count;i++){
    const r=hypot(p.getX(i),p.getZ(i));c.push(.024,.017,.013,(1-smooth(r,.09,1))*opacity);
  }
  g.setAttribute('color',new T.Float32BufferAttribute(c,4));
  const m=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,transparent:true,depthWrite:false}));
  m.scale.set(w,1,d);scene.add(m);return m;
}
function halo(scene){
  const positions=[],values=[],tints=[];
  for(let j=0;j<540;j++){
    const t=rnd(),s=j%2?1:-1;
    let x=s*(1+9*t),y=10.1+sin(t*pi*.76)*2.44-t*1.33+(rnd()-.5)*.56,z=-21+rnd()*2;
    if(j<300){
      x=(rnd()-.5)*9;
      y=8.8+rnd()*6;
      z=-23+rnd()*5;
    }
    positions.push(x,y,z);values.push(.018+rnd()**3*.098);
    tints.push(1,.61+rnd()*.35,.24+rnd()*.41);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('tint',new T.Float32BufferAttribute(tints,3));
  g.setAttribute('radius',new T.Float32BufferAttribute(values,1));
  const clock={value:0},scale={value:1};
  const m=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{clock,scale},
    vertexShader:`attribute float radius;attribute vec3 tint;uniform float clock,scale;
      varying vec3 col;
      void main(){
        float phase=position.x*15.+position.y*2.+clock*1.68;
        vec4 eye=modelViewMatrix*vec4(position+vec3(.09*sin(phase*.33),.28*cos(phase*.6),0.),1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(radius*scale/max(.3,-eye.z),1.2,17.);
        col=tint*(.52+.47*sin(phase));
      }`,
    fragmentShader:`varying vec3 col;
      void main(){
        vec2 p=abs(gl_PointCoord-.5)*2.;
        float l=max(0.,1.-length(p));
        gl_FragColor=vec4(col, min(1.,l*l*1.5+l*exp(-min(p.x,p.y)*13.)));
      }`
  });
  scene.add(new T.Points(g,m));
  return t=>{clock.value=t;scale.value=innerHeight*2.7*min(1,window.PWRenderStats.dpr||1)};
}

// Keep the panorama in scene-linear space. The horizon tint follows elevation
// while the warm forward scatter follows the direction of the key light.
function daylight(scene,hdr){
  const sky=new T.Mesh(new T.SphereGeometry(470,48,24),new T.ShaderMaterial({
    uniforms:{sky:{value:hdr}},
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`uniform sampler2D sky;
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        vec2 uv=vec2(atan(d.z,d.x)*.159154943+.5,asin(clamp(d.y,-1.,1.))*.318309886+.5);
        vec3 l=texture2D(sky,uv).rgb;
        float clouds=smoothstep(.17,.79,l.r);
        vec3 tint=mix(vec3(1.12,1.,.99),vec3(1.83,1.26,.51),clouds);
        vec3 radiance=l*tint*.76;
        radiance+=vec3(.16,.11,.05)*pow(1.-max(0.,d.y),3.);
        float sun=max(0.,dot(d,normalize(vec3(-35.,48.,35.))));
        radiance+=vec3(1.,.75,.32)*pow(sun,28.)*1.4;
        gl_FragColor=vec4(radiance,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.frustumCulled=false;sky.renderOrder=10;scene.add(sky);
}

async function start(){
  const canvas=$('world'),renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(min(devicePixelRatio,1.65,Math.sqrt(2300000/(innerWidth*innerHeight))));
  window.THREE=T;
  const pipeline=PWRender(renderer),light=pipeline.stats.level>0;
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
  scene.environment=hdr;
  daylight(scene,hdr);
  scene.environmentIntensity=.43;
  renderer.toneMappingExposure=1.04;
  scene.fog=new T.FogExp2(0xb6afa9,.00365);
  for(const tex of [groundTex,groundNor]){
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.anisotropy=min(light?1:6,renderer.capabilities.getMaxAnisotropy());
  }
  groundTex.colorSpace=T.SRGBColorSpace;
  const sunlight=new T.DirectionalLight(0xffe4bd,2.4);
  sunlight.position.set(-35,48,25);
  sunlight.target.position.set(0,0,-10);
  scene.add(new T.HemisphereLight(0xe0ebff,0xd7b179,1.32),sunlight,sunlight.target);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  sunlight.castShadow=true;
  Object.assign(sunlight.shadow.camera,{left:-21,right:21,top:22,bottom:-22,near:25,far:115});
  sunlight.shadow.camera.updateProjectionMatrix();
  sunlight.shadow.mapSize.setScalar(light?768:1536);sunlight.shadow.normalBias=.024;sunlight.shadow.bias=-.00025;
  const land=new T.PlaneGeometry(110,110,108,108).rotateX(-pi/2);
  const {position,uv}=land.attributes;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i);
    position.setY(i,height(x,z));
    uv.setXY(i,x/6+sin(z*.34)*.042,z/6+cos(x*.44)*.034);
  }
  land.computeVertexNormals();
  // Low-frequency variation across the scanned turf. A worn path marks the approach.
  const colors=[];
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i);
    const path=(1-smooth(abs(x+sin(z)*.14),.1,1.54))*smooth(-z,1,3);
    const cloud=.8+.15*sin(.97*x+.75*sin(z*.44))+.16*sin(.34*z+.3*x);
    const shadow=1-.45*smooth(x,1.,5.)*(1-smooth(abs(z+.84*x),1,4))
      -.22*smooth(-x,.85,3.2)*(1-smooth(abs(z-.52*x+sin(.96*x)*.46),.1,1.2));
    const shade=cloud*shadow*(1-.35*(1-smooth(hypot(x,z+22),4.9,6.3)));
    colors.push((.93+path*.93)*shade,(1.18+path*.36)*shade,(.68+path*.43)*shade);
  }
  land.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const lawn=new T.Mesh(land,lit(0xffffff,0,.95,{vertexColors:true,map:groundTex,normalMap:groundNor,normalScale:new T.Vector2(.53,.53)}));
  lawn.receiveShadow=true;scene.add(lawn);
  const ridge=window.PWRidge(T,scene,{groundTex});
  stones(scene,light);
  meadow(scene);
  const contact=shade(scene,.36,.27,.86);
  const sunlightShade=shade(scene,.24,.89,.45);
  sunlightShade.rotation.y=-.81;
  const sparkle=halo(scene);
  const baseShade=shade(scene,1.66,1.55,.86);baseShade.position.set(.085,.011,-.06);
  const hero=window.PWTraveller(T);scene.add(hero.root);
  const pawn=hero.root;
  let yaw=0,pitch=0,time=0,v=0,face=0;
  $('enter').addEventListener('click',()=>{try{localStorage.setItem('pw_traveller','1')}catch{}});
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
      yaw-=(e.clientX-look.x)*.005;pitch=min(.174,max(-.42,pitch+(e.clientY-look.y)*.003));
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
    if(z<-18.6&&abs(x)<7.45){
      if(p.z>=-18.6)z=-18.6;
      else x=Math.sign(p.x)*7.45;
    }
    const pad=1-smooth(hypot(x,z),1.05,1.42),steps=smooth(hypot(x,z+22),3.28,5.58);
    p.set(x,height(x,z)+.129*pad+.76*(1-steps),z);
    enter.hidden=hypot(x,z+22)>6.45;
    if(!enter.hidden)tip.hidden=true;
    contact.position.set(x,p.y+.007,z);
    sunlightShade.position.set(x+.43,p.y+.006,z-.39);
    sunlightShade.visible=!renderer.shadowMap.enabled;
    // The brass platform is 13 cm above the lawn.
    if(hypot(x,z)<1) sunlightShade.position.y=.157;
    hero.update(dt,v,time);ridge.update(time);sparkle(time);
  }
  function place(){
    const portrait=camera.aspect<1,dist=portrait?4.06:3.42;
    const y=portrait?1.14:.86,dx=portrait?.34:.42;
    const focus=pawn.position;
    const x=focus.x+sin(yaw)*dist+cos(yaw)*dx,z=focus.z+cos(yaw)*dist-sin(yaw)*dx;
    camera.position.set(x,max(height(x,z)+.22,focus.y+y-sin(pitch)*dist),z);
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
