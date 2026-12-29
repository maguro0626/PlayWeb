/* モンスターライズ rpg_3d.js — rpg.html から切り出し(push上限対策)。 */
/* ============================================================
   モンスターライズ フル3D化フェーズ1
   - Three.js r185（three@0.185.1）ESM + importmap 自己ホスト
     lib/three185/（MIT、LICENSE.txt同梱）／simplex-noise 4.0.3（MIT）
   - MeshToonMaterial＋3段gradientMap＋リムライト、反転ハル墨線（主役限定）
   - 自前グラデーション空ドーム＋InstancedMesh雲、自前GPUパーティクル（プール）
   - バトル世界・モンスター・技・捕獲・進化入口を3D化
   - ルール／判定／セーブ／通信／進行タイミングには触れない
   - WebGL2・importmap不可（iOS 16.3以下等）は2Dへ落とさず「3D非対応」を明示
   ============================================================ */
(function(){
'use strict';
const SPECIES=['egg','A','AA','AAA','B','BB','BBB','C','CC','CCA','GR1','GR2','WA1','WA2','EL1','EL2'];
const MELEE_MOVES=new Set(['tackle','scratch','dragonClaw','ghostStrike','vineWhip','leafBlade','aquaJet','voltTackle','poisonJab']);
const SELF_MOVES=new Set(['growl','cuteWink','rollUp','fairyDance','dragonDance','hypnosis','spore','confuseRay','poisonGas']);
const S={
  ready:false,loading:false,failed:false,error:'',THREE:null,noise2D:null,renderer:null,scene:null,camera:null,
  actors:{e:null,p:null},envGroup:null,envKey:'',sky:null,clouds:null,gpuParticles:null,outlineMats:new Set(),
  projectiles:[],rings:[],
  raf:0,last:0,elapsed:0,freezeUntil:0,slowUntil:0,shake:0,camFocus:null,camPos:null,camLook:null,
  capture:{active:false,phase:'',started:0,orb:null,shakes:0},evo:null,
  stats:{modelsBuilt:0,frames:0,envBuilds:0,attacks:0,captures:0,drawCalls:0,triangles:0}
};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const easeOut=t=>1-Math.pow(1-clamp(t,0,1),3);
const easeInOut=t=>{t=clamp(t,0,1);return t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2};
const easeBack=t=>{t=clamp(t,0,1);const c=1.70158;return 1+(c+1)*Math.pow(t-1,3)+c*Math.pow(t-1,2)};
function el(id){return document.getElementById(id)}
function now(){return performance.now()}
function setStatus(html,show=true){
  const n=el('mr3d-status');if(!n)return;
  if(html)n.innerHTML=html;
  n.hidden=!show;
}
function fail(err){
  S.failed=true;S.loading=false;S.error=err&&err.message?err.message:String(err||'WebGL unavailable');
  setStatus('3D非対応<span class="mr3d-status-sub">この端末・ブラウザでは3Dバトルを表示できません（WebGL2とimportmap対応ブラウザ、iPhoneはiOS 16.4以上が必要です）。</span>',true);
  const evo=el('mr3d-evo-wrap');
  if(evo&&!evo.querySelector('#mr3d-evo-status')){
    const d=document.createElement('div');d.id='mr3d-evo-status';d.textContent='3D非対応：WebGL2／importmap対応ブラウザ（iOS 16.4以上）が必要です。';evo.appendChild(d);
  }
  return null;
}
function ensureReady(){
  if(S.ready)return Promise.resolve(S.THREE);
  if(S.failed)return Promise.resolve(null);
  if(S.loading)return S.loading;
  S.loading=Promise.all([import('three'),import('simplex-noise')]).then(([THREE,noise])=>{
    // 場所生成が毎回同じになるよう固定シードのPRNGでノイズを作る
    let seed=20261210;const prng=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
    S.noise2D=noise.createNoise2D(prng);
    init(THREE);S.loading=false;return THREE;
  }).catch(err=>{S.loading=false;return fail(err)});
  return S.loading;
}
function init(THREE){
  const wrap=el('mr3d-wrap');if(!wrap)throw new Error('battle stage missing');
  let renderer;
  try{
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  }catch(e){throw new Error('WebGL context creation failed')}
  if(!renderer.getContext())throw new Error('WebGL context unavailable');
  S.THREE=THREE;S.renderer=renderer;
  // ソフトウェアGL（QA環境等）では解像度を落として描画を維持する
  let softwareGL=false;
  try{
    const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    const name=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):'';
    softwareGL=/swiftshader|software|llvmpipe/i.test(name);
  }catch(e){}
  S.softwareGL=softwareGL;
  // モバイル予算固定：pixelRatio上限1.75、影は1灯1024、バトルdraw call 50以下目安
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,softwareGL?1:1.75));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.12;
  renderer.domElement.setAttribute('aria-hidden','true');
  wrap.appendChild(renderer.domElement);
  S.scene=new THREE.Scene();
  S.camera=new THREE.PerspectiveCamera(46,1,.1,80);
  S.camPos=new THREE.Vector3(0,4.4,13);
  S.camLook=new THREE.Vector3(0,1.15,-.2);
  S.camera.position.copy(S.camPos);S.camera.lookAt(S.camLook);
  // r185は物理ライト既定：方向光・半球光は旧来の約π倍、点光源は二乗減衰ぶん大きく
  const hemi=new THREE.HemisphereLight(0xd9ecff,0x24351f,1.55);hemi.name='mr-hemi';S.scene.add(hemi);
  const sun=new THREE.DirectionalLight(0xfff0c8,2.6);sun.name='mr-sun';
  sun.position.set(-4,8,5);sun.castShadow=true;
  sun.shadow.mapSize.set(softwareGL?512:1024,softwareGL?512:1024);
  sun.shadow.camera.left=-7;sun.shadow.camera.right=7;sun.shadow.camera.top=7;sun.shadow.camera.bottom=-7;
  sun.shadow.camera.near=1;sun.shadow.camera.far=20;sun.shadow.bias=-0.0008;
  S.scene.add(sun);
  const rim=new THREE.PointLight(0x7cc7ff,26,20,2);rim.name='mr-rim';rim.position.set(4,3.4,-4);S.scene.add(rim);
  buildSkyAndClouds();
  S.gpuParticles=createGpuParticles(900);S.scene.add(S.gpuParticles.points);
  buildEnvironment(envKeyForBattle(),true);
  resize();
  window.addEventListener('resize',resize,{passive:true});
  if(window.ResizeObserver)new ResizeObserver(()=>resize()).observe(el('btl-stage'));
  S.ready=true;setStatus('',false);
  syncFromBattle(true);
  if(typeof curScreen!=='undefined'&&curScreen==='sc-battle')startLoop();
}
function stageAspect(){
  const st=el('btl-stage');if(!st)return 1;
  const r=st.getBoundingClientRect();return r.height>0?r.width/r.height:1;
}
function layoutTargets(){
  const a=stageAspect(),V=S.THREE.Vector3;
  if(a<.72)return{cam:new V(0,3.75,11.4),look:new V(0,1.18,-.15),fov:49,e:new V(-1.62,0,-1.18),p:new V(1.58,0,1.08)};
  if(a>1.45)return{cam:new V(0,2.85,8.7),look:new V(0,1.05,-.2),fov:42,e:new V(-1.55,0,-1.45),p:new V(1.8,0,1.0)};
  return{cam:new V(0,3.35,9.8),look:new V(0,1.12,-.2),fov:45,e:new V(-2.05,0,-1.2),p:new V(1.95,0,1.05)};
}
function resize(){
  if(!S.ready||!S.renderer)return;
  const st=el('btl-stage');if(!st)return;
  const r=st.getBoundingClientRect();if(r.width<10||r.height<10)return;
  S.renderer.setSize(Math.round(r.width),Math.round(r.height),false);
  const pr=S.renderer.getPixelRatio();
  S.outlineMats.forEach(m=>{m.uniforms.uViewport.value.set(r.width*pr,r.height*pr)});
  if(S.gpuParticles)S.gpuParticles.material.uniforms.uScale.value=r.height*pr*.9;
  const lay=layoutTargets();
  S.camera.aspect=r.width/r.height;S.camera.fov=lay.fov;S.camera.updateProjectionMatrix();
  ['e','p'].forEach(side=>{
    const a=S.actors[side];if(!a)return;
    a.base.copy(lay[side]);
    if(!a.action)a.root.position.copy(a.base);
  });
  if(S.evo&&S.evo.renderer){
    const w=el('mr3d-evo-wrap');if(w){const q=w.getBoundingClientRect();S.evo.renderer.setSize(Math.max(160,Math.round(q.width)),Math.max(160,Math.round(q.height)),false);S.evo.camera.aspect=q.width/Math.max(1,q.height);S.evo.camera.updateProjectionMatrix()}
  }
}
/* ---------- 造形ヘルパー（プリミティブのみ） ---------- */
/* MeshToonMaterial＋3段gradientMap＋リムライト（onBeforeCompile）。
   暗部を黒にせず約42%に残す可愛い寄りの段差。リムは環境色を薄く回す。 */
let gradientMap=null;
function getGradientMap(){
  if(gradientMap)return gradientMap;
  const data=new Uint8Array([92,148,205,255]);
  gradientMap=new S.THREE.DataTexture(data,4,1,S.THREE.RedFormat);
  gradientMap.minFilter=S.THREE.NearestFilter;gradientMap.magFilter=S.THREE.NearestFilter;
  gradientMap.generateMipmaps=false;gradientMap.needsUpdate=true;
  return gradientMap;
}
function addRimLight(material,rimColor,rimStrength){
  material.userData.rimColor=rimColor;material.userData.rimStrength=rimStrength;
  material.onBeforeCompile=shader=>{
    shader.uniforms.uRimColor={value:new S.THREE.Color(rimColor)};
    shader.uniforms.uRimStrength={value:rimStrength};
    shader.fragmentShader=('uniform vec3 uRimColor;\nuniform float uRimStrength;\n'+shader.fragmentShader)
      .replace('#include <opaque_fragment>',
        'float mrRim=pow(1.0-saturate(dot(normalize(normal),normalize(vViewPosition))),3.0);\n'+
        'outgoingLight+=uRimColor*mrRim*uRimStrength;\n#include <opaque_fragment>');
    material.userData.shader=shader;
  };
  material.customProgramCacheKey=()=>'mr-toon-rim';
  return material;
}
/* 実行時生成プロシージャルテクスチャ（自前生成・外部アセット不要で容量ゼロ）。
   白〜灰の明暗パターンとして描き、マテリアル色で染める（乗算）。 */
const procTexCache=new Map();
function procTex(name){
  if(procTexCache.has(name))return procTexCache.get(name);
  const S2=256,cv=document.createElement('canvas');cv.width=cv.height=S2;
  const c=cv.getContext('2d');let seed=987654321;
  const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
  c.fillStyle='#ffffff';c.fillRect(0,0,S2,S2);
  if(name==='speckle'||name==='fur'||name==='spots'){
    for(let i=0;i<(name==='spots'?90:900);i++){
      const x=rnd()*S2,y=rnd()*S2;
      if(name==='spots'){c.fillStyle=`rgba(70,60,80,${.10+rnd()*.16})`;
        c.beginPath();c.ellipse(x,y,7+rnd()*17,5+rnd()*12,rnd()*3,0,7);c.fill()}
      else if(name==='fur'){c.strokeStyle=`rgba(60,50,60,${.05+rnd()*.10})`;c.lineWidth=1.6;
        c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+3,y+9,x+(rnd()-.5)*7,y+17+rnd()*10);c.stroke()}
      else{c.fillStyle=rnd()<.5?`rgba(40,60,40,${.06+rnd()*.12})`:`rgba(255,255,240,${.10+rnd()*.16})`;
        c.fillRect(x,y,2+rnd()*3,4+rnd()*7)}
    }
  }else if(name==='scales'){
    c.lineWidth=3;
    for(let row=0;row<9;row++)for(let col=-1;col<9;col++){
      const x=col*32+(row%2)*16,y=row*29;
      c.fillStyle=`rgba(30,50,60,${.05+((row+col)&1)*.05})`;
      c.beginPath();c.arc(x+16,y,17,0,Math.PI);c.fill();
      c.strokeStyle='rgba(25,40,50,.20)';c.beginPath();c.arc(x+16,y,17,.15,Math.PI-.15);c.stroke();
    }
  }else if(name==='stripes'||name==='awning'){
    for(let i=-4;i<12;i++){c.fillStyle=i%2?'rgba(50,45,60,.22)':'rgba(255,255,255,.06)';
      c.save();c.translate(i*36,0);c.rotate(name==='awning'?0:.5);c.fillRect(0,-80,18,420);c.restore()}
  }else if(name==='wood'){
    for(let p=0;p<4;p++){const y=p*64;
      c.fillStyle=`rgba(90,55,25,${.10+(p%2)*.07})`;c.fillRect(0,y,S2,64);
      c.fillStyle='rgba(60,35,15,.55)';c.fillRect(0,y,S2,3);
      for(let i=0;i<26;i++){c.strokeStyle=`rgba(80,48,20,${.08+rnd()*.14})`;c.lineWidth=1.4;
        const gy=y+6+rnd()*52;c.beginPath();c.moveTo(0,gy);
        c.bezierCurveTo(70,gy+(rnd()-.5)*7,180,gy+(rnd()-.5)*7,S2,gy);c.stroke()}
      c.fillStyle='rgba(70,42,18,.5)';c.beginPath();
      c.ellipse(30+rnd()*196,y+16+rnd()*32,5,3.4,0,0,7);c.fill();
    }
  }else if(name==='stone'){
    for(let row=0;row<5;row++){const y=row*52,off=(row%2)*42;
      for(let col=-1;col<4;col++){const x=col*86+off;
        c.fillStyle=`rgba(70,78,95,${.10+rnd()*.14})`;
        c.beginPath();c.roundRect(x+3,y+3,80,46,9);c.fill();
        c.strokeStyle='rgba(45,50,65,.5)';c.lineWidth=3;c.stroke();
        for(let i=0;i<14;i++){c.fillStyle=`rgba(50,55,70,${.08+rnd()*.12})`;
          c.fillRect(x+8+rnd()*68,y+7+rnd()*36,2.5,2.5)}
      }}
  }else if(name==='roof'){
    for(let row=0;row<7;row++){const y=row*38;
      c.fillStyle=`rgba(60,30,35,${.10+(row%2)*.06})`;c.fillRect(0,y,S2,38);
      for(let col=0;col<8;col++){const x=col*32+(row%2)*16;
        c.strokeStyle='rgba(55,28,32,.45)';c.lineWidth=3;
        c.beginPath();c.arc(x+16,y+36,16,Math.PI,0);c.stroke();
        c.fillStyle='rgba(255,255,255,.10)';
        c.beginPath();c.arc(x+11,y+30,6,Math.PI,0);c.fill();
      }}
  }else if(name==='plaster'){
    for(let i=0;i<1400;i++){c.fillStyle=rnd()<.5?`rgba(120,95,60,${.04+rnd()*.07})`:`rgba(255,252,240,${.08+rnd()*.1})`;
      c.fillRect(rnd()*S2,rnd()*S2,2.4,2.4)}
    c.fillStyle='rgba(110,85,55,.16)';c.fillRect(0,S2-26,S2,26);
  }else if(name==='arena'){
    const cx=S2/2;c.fillStyle='#f4f6f2';c.fillRect(0,0,S2,S2);
    for(let i=0;i<1600;i++){c.fillStyle=rnd()<.5?`rgba(50,70,55,${.05+rnd()*.1})`:`rgba(255,255,245,${.08+rnd()*.12})`;
      c.fillRect(rnd()*S2,rnd()*S2,2.6,4.5)}
    const ring=(r,w,col)=>{c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.arc(cx,cx,r,0,7);c.stroke()};
    ring(122,7,'rgba(120,90,30,.75)');ring(110,3,'rgba(255,255,255,.8)');
    ring(88,4,'rgba(90,80,60,.45)');ring(46,3,'rgba(90,80,60,.4)');
    for(let i=0;i<36;i++){const a=i/36*Math.PI*2;
      c.save();c.translate(cx+Math.cos(a)*99,cx+Math.sin(a)*99);c.rotate(a+Math.PI/2);
      c.fillStyle=i%3?'rgba(110,85,35,.55)':'rgba(255,250,230,.85)';
      c.fillRect(-2.4,-6,4.8,12);c.restore()}
    c.save();c.translate(cx,cx);c.fillStyle='rgba(120,90,30,.5)';
    c.beginPath();for(let i=0;i<10;i++){const a=i/10*Math.PI*2-Math.PI/2,r=i%2?15:36;
      c[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r)}c.closePath();c.fill();c.restore();
  }
  const tex=new S.THREE.CanvasTexture(cv);
  tex.colorSpace=S.THREE.SRGBColorSpace;
  tex.wrapS=tex.wrapT=S.THREE.RepeatWrapping;tex.anisotropy=4;
  procTexCache.set(name,tex);return tex;
}
const matCache=new Map();
function mat(color,opts={}){
  const key=[color,opts.emissive||0,opts.ei ?? 0,opts.opacity??1,opts.flat?1:0,opts.rim??0,opts.tex||'',opts.double?1:0].join('|');
  if(matCache.has(key))return matCache.get(key);
  const m=new S.THREE.MeshToonMaterial({
    color,gradientMap:getGradientMap(),
    map:opts.tex?procTex(opts.tex):null,
    emissive:opts.emissive||0x000000,emissiveIntensity:opts.ei||0,
    transparent:(opts.opacity??1)<1,opacity:opts.opacity??1,
    side:opts.double?S.THREE.DoubleSide:S.THREE.FrontSide
  });
  addRimLight(m,opts.rimColor||0xbfe3ff,opts.rim ?? .16);
  matCache.set(key,m);return m;
}
function add(parent,geo,material,x=0,y=0,z=0){
  const m=new S.THREE.Mesh(geo,material);m.position.set(x,y,z);
  m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
}
function sph(parent,color,r,x,y,z,sx=1,sy=1,sz=1,opts={}){
  const m=add(parent,new S.THREE.SphereGeometry(r,opts.seg||14,opts.seg2||10),mat(color,opts),x,y,z);
  m.scale.set(sx,sy,sz);if(opts.rx)m.rotation.x=opts.rx;if(opts.ry)m.rotation.y=opts.ry;if(opts.rz)m.rotation.z=opts.rz;return m;
}
function cone(parent,color,r,h,x,y,z,opts={}){
  const m=add(parent,new S.THREE.ConeGeometry(r,h,opts.seg||10),mat(color,opts),x,y,z);
  m.scale.set(opts.sx||1,opts.sy||1,opts.sz||1);
  if(opts.rx)m.rotation.x=opts.rx;if(opts.ry)m.rotation.y=opts.ry;if(opts.rz)m.rotation.z=opts.rz;return m;
}
function cyl(parent,color,r1,r2,h,x,y,z,opts={}){
  const m=add(parent,new S.THREE.CylinderGeometry(r1,r2,h,opts.seg||12),mat(color,opts),x,y,z);
  m.scale.set(opts.sx||1,opts.sy||1,opts.sz||1);
  if(opts.rx)m.rotation.x=opts.rx;if(opts.ry)m.rotation.y=opts.ry;if(opts.rz)m.rotation.z=opts.rz;return m;
}
function box(parent,color,w,h,d,x,y,z,opts={}){
  const m=add(parent,new S.THREE.BoxGeometry(w,h,d),mat(color,opts),x,y,z);
  if(opts.rx)m.rotation.x=opts.rx;if(opts.ry)m.rotation.y=opts.ry;if(opts.rz)m.rotation.z=opts.rz;return m;
}
function torus(parent,color,r,tube,x,y,z,opts={}){
  const m=add(parent,new S.THREE.TorusGeometry(r,tube,7,opts.seg||22,opts.arc||Math.PI*2),mat(color,opts),x,y,z);
  m.scale.set(opts.sx||1,opts.sy||1,opts.sz||1);
  if(opts.rx)m.rotation.x=opts.rx;if(opts.ry)m.rotation.y=opts.ry;if(opts.rz)m.rotation.z=opts.rz;return m;
}
function octa(parent,color,r,x,y,z,opts={}){
  const m=add(parent,new S.THREE.OctahedronGeometry(r,0),mat(color,{flat:true,...opts}),x,y,z);
  m.scale.set(opts.sx||1,opts.sy||1,opts.sz||1);
  if(opts.rx)m.rotation.x=opts.rx;if(opts.ry)m.rotation.y=opts.ry;if(opts.rz)m.rotation.z=opts.rz;return m;
}
/* ノイズ変位させた岩（正多面体の頂点をずらして自然な稜線にする） */
function rockMesh(parent,color,r,x,y,z,opts={}){
  const geo=new S.THREE.DodecahedronGeometry(r,1);
  const pos=geo.attributes.position,v=new S.THREE.Vector3();
  let seed=(opts.seed||7)*2654435761>>>0;
  const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
  const seen=new Map();
  for(let i=0;i<pos.count;i++){
    v.fromBufferAttribute(pos,i);
    const key=[v.x,v.y,v.z].map(n=>n.toFixed(3)).join(',');
    if(!seen.has(key))seen.set(key,.78+rnd()*.45);
    v.multiplyScalar(seen.get(key));pos.setXYZ(i,v.x,v.y,v.z);
  }
  geo.computeVertexNormals();
  const m=add(parent,geo,mat(color,{flat:true,tex:'stone',...opts}));
  m.position.set(x,y,z);m.scale.set(opts.sx||1,opts.sy||1,opts.sz||1);
  m.rotation.set(opts.rx||0,opts.ry||rnd()*3,opts.rz||0);
  return m;
}
function limb(parent,color,x1,y1,z1,x2,y2,z2,r,opts={}){
  const a=new S.THREE.Vector3(x1,y1,z1),b=new S.THREE.Vector3(x2,y2,z2);
  const d=b.clone().sub(a),len=d.length();
  const m=cyl(parent,color,r*.78,r,len,(x1+x2)/2,(y1+y2)/2,(z1+z2)/2,opts);
  m.quaternion.setFromUnitVectors(new S.THREE.Vector3(0,1,0),d.normalize());return m;
}
/* 先細りの曲線チューブ（尻尾・角・蔓・触手）。TubeGeometryのUV.xで半径を絞る */
function tube(parent,color,pts,r0,r1,opts={}){
  const curve=new S.THREE.CatmullRomCurve3(pts.map(p=>new S.THREE.Vector3(...p)));
  const geo=new S.THREE.TubeGeometry(curve,opts.seg||14,r0,opts.radial||8,false);
  const uv=geo.attributes.uv,pos=geo.attributes.position,v=new S.THREE.Vector3();
  for(let i=0;i<pos.count;i++){
    const t=uv.getX(i),k=1-(1-r1/r0)*t,cp=curve.getPoint(t);
    v.fromBufferAttribute(pos,i).sub(cp).multiplyScalar(k).add(cp);
    pos.setXYZ(i,v.x,v.y,v.z);
  }
  geo.computeVertexNormals();
  return add(parent,geo,mat(color,opts));
}
/* ベベル付き押し出し造形（翼・葉・星・鰭）。pointsは[x,y]列、曲線はquad指定可 */
function extrude(parent,color,shape,depth,opts={}){
  const geo=new S.THREE.ExtrudeGeometry(shape,{
    depth,bevelEnabled:true,bevelThickness:opts.bevel??.022,bevelSize:opts.bevel??.022,
    bevelSegments:1,curveSegments:6});
  geo.translate(0,0,-depth/2);
  const m=add(parent,geo,mat(color,{double:true,...opts}));
  if(opts.x||opts.y||opts.z)m.position.set(opts.x||0,opts.y||0,opts.z||0);
  if(opts.rx)m.rotation.x=opts.rx;if(opts.ry)m.rotation.y=opts.ry;if(opts.rz)m.rotation.z=opts.rz;
  if(opts.sx||opts.sy||opts.sz)m.scale.set(opts.sx||1,opts.sy||1,opts.sz||1);
  return m;
}
function clawSet(g,color,x,y,z,s=1,dir=1){
  [-1,0,1].forEach(i=>cone(g,color,.045*s,.17*s,x+i*.085*s,y,z+.05*s,
    {rx:1.35,rz:i*.3,flat:true}));
}
function gem(g,color,x,y,z,s=1){
  const m=octa(g,color,.13*s,x,y,z,{sy:1.5,emissive:color,ei:.55});
  torus(g,0xffd94a,.13*s,.022*s,x,y,z,{emissive:0xb8860b,ei:.4});
  return m;
}
function face(g,o={}){
  const y=o.y??1.02,z=o.z ?? .58,x=o.x ?? .24,r=o.r ?? .105,eye=o.eye||0x1a1018;
  [-1,1].forEach(s=>{
    const er=(o.asym&&s>0)?r*.72:r,ey=y+(o.asym&&s>0?-.05:0);
    /* 虹彩→瞳孔→二重ハイライト→まつげの順に重ねて「目」を作る */
    sph(g,o.iris||0x4a2c1a,er,s*x,ey,z,1,1.22,.42,{seg:18,seg2:14});
    sph(g,eye,er*.62,s*x,ey-er*.05,z+er*.30,1,1.25,.4,{seg:14,seg2:10});
    sph(g,o.spark||0xffffff,er*.36,s*x+er*.34,ey+er*.42,z+er*.40,1,1,.35,{emissive:0xffffff,ei:.5,seg:10,seg2:8});
    sph(g,0xffffff,er*.17,s*x-er*.30,ey-er*.38,z+er*.42,1,1,.35,{emissive:0xffffff,ei:.4,seg:8,seg2:6});
    if(o.lash!==false)cone(g,0x2a1a22,er*.30,er*1.05,s*(x+er*.92),ey+er*.72,z+er*.18,
      {rz:s*2.25,sz:.45,flat:true});
    if(o.brow)box(g,o.brow,er*2.1,er*.34,er*.3,s*x,ey+er*1.5,z+er*.28,{rz:s*(o.browTilt??.42)});
    if(o.cheek!==false){
      sph(g,o.cheek||0xffa8c8,.11,s*(x+.17),y-.15,z-.035,1,.62,.25,{opacity:.72,seg:14,seg2:10});
      sph(g,0xffffff,.032,s*(x+.13),y-.13,z+.005,1,.6,.3,{opacity:.55,seg:8,seg2:6});
    }
  });
  if(o.nose!==false)sph(g,o.noseColor||0xd88a9a,.032,0,y-.115,z+.045,1.25,.75,.6,{seg:10,seg2:8});
  if(o.mouth!==false){
    const m=torus(g,o.mouthColor||0x8a4a5a,.105,.02,0,y-.19,z+.015,{arc:Math.PI,rz:Math.PI});
    m.scale.set(1,.72,.45);
    sph(g,0xff9ab8,.05,0,y-.245,z+.03,1.15,.5,.4,{opacity:.85,seg:10,seg2:8});
  }
  if(o.fang)[-1,1].forEach(s=>cone(g,0xffffff,.035,.13,s*.085,y-.225,z+.045,{rx:Math.PI,flat:true}));
}
function registerPart(g,key,val){
  let n=g;
  while(n&&!(n.userData&&Array.isArray(n.userData[key])))n=n.parent;
  if(n)n.userData[key].push(val);
  else{if(!g.userData)g.userData={};if(!Array.isArray(g.userData[key]))g.userData[key]=[];g.userData[key].push(val)}
}
function wing(g,side,color,scale=1,opts={}){
  const w=new S.THREE.Group();w.position.set(side*.46,1.14,-.20);g.add(w);
  const inner=opts.inner||color,bat=opts.style==='bat';
  const sh=new S.THREE.Shape();
  if(bat){
    /* コウモリ膜：指骨の先が尖り、膜の縁が大きく波打つ */
    sh.moveTo(0,.02);
    sh.bezierCurveTo(.28,.52,.72,.78,1.18,.66);
    sh.quadraticCurveTo(.94,.34,.84,.16);
    sh.quadraticCurveTo(.96,-.10,.66,-.10);
    sh.quadraticCurveTo(.70,-.36,.40,-.28);
    sh.quadraticCurveTo(.34,-.50,.10,-.34);
    sh.quadraticCurveTo(-.02,-.16,0,.02);
  }else{
    /* 羽根翼：風切羽の段差が下縁に並ぶ */
    sh.moveTo(0,.04);
    sh.bezierCurveTo(.30,.58,.74,.76,1.16,.60);
    sh.quadraticCurveTo(.94,.36,.80,.30);
    sh.quadraticCurveTo(.94,.12,.72,.04);
    sh.quadraticCurveTo(.84,-.14,.54,-.14);
    sh.quadraticCurveTo(.62,-.34,.32,-.26);
    sh.quadraticCurveTo(.30,-.44,.06,-.28);
    sh.quadraticCurveTo(-.03,-.10,0,.04);
  }
  const m=extrude(w,color,sh,.055,{opacity:opts.opacity ?? .98,emissive:opts.emissive||0,ei:opts.ei||0,tex:bat?'speckle':'fur'});
  m.scale.x=side;
  /* 羽軸／指骨の筋を前面に浮かせる */
  const ribs=bat?[[1.12,.62],[.82,.14],[.64,-.10],[.38,-.28]]
                :[[1.08,.56],[.76,.28],[.68,.02],[.50,-.14],[.28,-.26]];
  ribs.forEach((p,i)=>{
    tube(w,i%2?inner:color,[[side*.04,.06,.045],[side*p[0]*.55,(p[1]+.06)/2+.05,.055],[side*p[0],p[1],.045]],
      .030-i*.003,.012,{opacity:.95});
  });
  sph(w,inner,.17,side*.05,.08,.02,1.15,.9,.75);
  cone(w,inner,.06,.24,side*.16,.34,.03,{rz:-side*.5,flat:true});
  mergeVertexColored(w,null);
  w.scale.setScalar(scale);w.userData.side=side;registerPart(g,'wings',w);return w;
}
function hornPair(g,color,y=1.58,x=.28,h=.42,r=.11,tilt=.32,opts={}){
  [-1,1].forEach(s=>cone(g,color,r,h,s*x,y,0,{rz:-s*tilt,flat:true,...opts}));
}
function earPair(g,color,y=1.48,x=.42,r=.2,opts={}){
  [-1,1].forEach(s=>{
    sph(g,color,r,s*x,y,0,1,1.15,.62,opts);
    sph(g,opts.inner||0xffc8de,r*.52,s*x,y-.015,.105,1,1.05,.3,{rough:.8});
  });
}
function feet(g,color,x=.3,y=.12,z=.28,r=.17,opts={}){
  [-1,1].forEach(s=>{
    sph(g,color,r,s*x,y,z,1.15,.58,1.35,opts);
    [-1,0,1].forEach(i=>sph(g,color,r*.42,s*x+i*r*.62,y-r*.18,z+r*1.18,1,.72,1.15,opts));
    if(opts.claws)clawSet(g,opts.claws,s*x,y-r*.1,z+r*1.3,r*4.6);
  });
}
function tail(g,color,opts={}){
  const pts=opts.points||[[0,.55,-.48],[.34,.48,-.72],[.62,.62,-.72],[.72,.9,-.52]];
  tube(g,color,pts,opts.r||.13,(opts.r||.13)*.38,{tex:opts.tex});
  if(opts.rings)for(let i=1;i<pts.length;i++)
    sph(g,opts.rings,(opts.r||.13)*(1.04-i*.14),pts[i][0],pts[i][1],pts[i][2],1,.82,1);
  if(opts.tip)cone(g,opts.tip,.17,.42,pts[pts.length-1][0],pts[pts.length-1][1]+.16,pts[pts.length-1][2],{flat:true,emissive:opts.tipEmissive||0,ei:opts.tipEi||0});
}
function leaf(g,color,x,y,z,rz=0,scale=1,opts={}){
  const sh=new S.THREE.Shape();
  sh.moveTo(0,-.34);
  sh.bezierCurveTo(.24,-.16,.26,.14,0,.38);
  sh.bezierCurveTo(-.26,.14,-.24,-.16,0,-.34);
  const m=extrude(g,color,sh,.035,{x,y,z,rz,sx:scale,sy:scale,opacity:opts.opacity??1,tex:'speckle'});
  tube(g,opts.vein||0x1d6b24,[[x,y-.3*scale,z+.035],[x-Math.sin(rz)*.02,y,z+.045],[x-Math.sin(rz)*.34*scale,y+.34*scale*Math.cos(rz),z+.035]],.016*scale,.006);
  return m;
}
function bolt(g,color,x,y,z,scale=1,opts={}){
  const b=new S.THREE.Group();b.position.set(x,y,z);b.scale.setScalar(scale);g.add(b);
  box(b,color,.16,.48,.08,0,.18,0,{rz:-.28,flat:true,emissive:opts.emissive||color,ei:opts.ei ?? .35});
  box(b,color,.16,.48,.08,-.1,-.2,0,{rz:-.28,flat:true,emissive:opts.emissive||color,ei:opts.ei ?? .35});
  box(b,color,.3,.13,.08,-.02,0,0,{rz:-.12,flat:true,emissive:opts.emissive||color,ei:opts.ei ?? .35});
  return b;
}
let flameMat=null;
function flame(g,x,y,z,scale=1,color=0xff6a00){
  const f=new S.THREE.Group();f.position.set(x,y,z);f.scale.setScalar(scale);g.add(f);
  /* 涙型ラテ（回転体）3層＋横に流れる小炎で「燃えている」形にする */
  const tear=(col,r,h,zz,ei,op)=>{
    const pts=[];for(let i=0;i<=10;i++){const t=i/10;
      pts.push(new S.THREE.Vector2(Math.max(.001,r*Math.sin(Math.PI*Math.pow(t,.72))*(1-t*.35)),t*h))}
    const m=add(f,new S.THREE.LatheGeometry(pts,10),
      mat(col,{emissive:col,ei,opacity:op}));
    m.position.z=zz;m.rotation.z=.14;return m;
  };
  tear(color,.24,.78,0,.8,.92);
  tear(0xffc93d,.145,.56,.035,.95,.96);
  tear(0xfff3b0,.07,.36,.06,1.05,1);
  const side=tear(color,.09,.4,-.02,.8,.9);side.position.x=.15;side.rotation.z=-.55;
  const mergedFlame=mergeVertexColored(f,null);
  if(mergedFlame){
    if(!flameMat)flameMat=new S.THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.96});
    mergedFlame.material=flameMat.clone();
  }
  f.traverse(o=>{if(o.isMesh)o.castShadow=false});
  registerPart(g,'flames',f);return f;
}
function halo(g,y=1.82,r=.38,color=0xffdd66){
  const h=torus(g,color,r,.035,0,y,0,{rx:Math.PI/2.25,emissive:color,ei:.75});
  h.userData.baseY=y;
  for(let i=0;i<4;i++){const a=i/4*Math.PI*2+.4;
    sph(g,0xffffff,.035,Math.cos(a)*r,y+Math.sin(a)*r*.32,Math.sin(a)*r*.72,1,1,1,
      {emissive:0xfff2b8,ei:.9,seg:8,seg2:6})}
  let n=g;while(n&&!(n.userData&&n.userData.sp))n=n.parent;
  (n||g).userData.halo=h;return h;
}
function starMesh(g,color,x,y,z,scale=1,opts={}){
  const st=new S.THREE.Group();st.position.set(x,y,z);st.scale.setScalar(scale);g.add(st);
  const sh=new S.THREE.Shape();
  for(let i=0;i<10;i++){const a=i/10*Math.PI*2-Math.PI/2,r=i%2?.17:.40;
    const px=Math.cos(a)*r,py=Math.sin(a)*r;
    if(i===0)sh.moveTo(px,py);else sh.lineTo(px,py)}
  sh.closePath();
  extrude(st,color,sh,.10,{bevel:.03,emissive:opts.emissive||color,ei:opts.ei ?? .25});
  sph(st,0xffffff,.075,0,.02,.085,1,1,.5,{emissive:0xffffff,ei:.45,seg:10,seg2:8});
  return st;
}
/* ---------- 種族別ディテール層（造形の密度を上げる装飾・体表パターン） ---------- */
function detailMonster(sp,body){
  const bow=(x,y,z,color,s=1)=>{
    [-1,1].forEach(sd=>cone(body,color,.13*s,.30*s,x+sd*.14*s,y,z,{rz:sd*1.35,sz:.5,flat:true}));
    sph(body,0xffffff,.07*s,x,y,z+.03*s,1,1,.7);
  };
  const flower=(x,y,z,petal,core,s=1)=>{
    for(let i=0;i<6;i++){const a=i/6*Math.PI*2;
      sph(body,petal,.085*s,x+Math.cos(a)*.13*s,y+Math.sin(a)*.13*s,z,1,1,.45)}
    sph(body,core,.075*s,x,y,z+.035*s,1,1,.6,{emissive:core,ei:.25});
  };
  const bellyPlates=(color,y0=.52,n=3,w=.34)=>{
    for(let i=0;i<n;i++){
      const m=torus(body,color,w-i*.035,.045,0,y0+i*.21,.40-i*.035,{arc:Math.PI*.92,rz:Math.PI*1.04});
      m.scale.set(1,.62,.5);
    }
  };
  const backSpikes=(color,n=4,s=1)=>{
    for(let i=0;i<n;i++){const t=i/(n-1);
      cone(body,color,.10*s*(1-t*.3),.34*s*(1-t*.25),0,1.52-t*.85,-.34-t*.22,{rx:-.5-t*.5,flat:true})}
  };
  const crown=(color,gemColor,y=1.78,r=.30)=>{
    cyl(body,color,r,r*1.06,.17,0,y,0,{seg:18,emissive:0x8a6408,ei:.25});
    for(let i=0;i<6;i++){const a=i/6*Math.PI*2;
      cone(body,color,.075,.24,Math.cos(a)*r,y+.18,Math.sin(a)*r,{flat:true,emissive:0x8a6408,ei:.25});
      sph(body,gemColor,.04,Math.cos(a)*(r+.01),y,Math.sin(a)*(r+.01),1,1,1,{emissive:gemColor,ei:.7,seg:8,seg2:6});
    }
  };
  const skirt=(color,y=.42,n=9,r=.52,s=1)=>{
    for(let i=0;i<n;i++){const a=i/n*Math.PI*2;
      cone(body,color,.13*s,.4*s,Math.cos(a)*r,y,Math.sin(a)*r,{rx:Math.PI+Math.sin(a)*.5,rz:-Math.cos(a)*.5,flat:true})}
  };
  const orbs=(color,n=3,r=.78,y=1.25,s=1)=>{
    for(let i=0;i<n;i++){const a=i/n*Math.PI*2+.6;
      sph(body,color,.075*s,Math.cos(a)*r,y+Math.sin(a*2)*.14,Math.sin(a)*r*.55,1,1,1,
        {emissive:color,ei:.75,opacity:.92,seg:12,seg2:10})}
  };
  const stripes=(color,n=3,y0=.72)=>{
    for(let i=0;i<n;i++){
      const m=torus(body,color,.60-i*.045,.05,0,y0+i*.3,-.06,{rx:Math.PI/2.15});
      m.scale.set(1,1,.9);
    }
  };
  const tuft=(color,x=0,y=1.56,z=.18,s=1)=>{
    [-1,0,1].forEach(i=>cone(body,color,.07*s,.3*s,x+i*.11*s,y,z,{rz:i*.45,rx:-.25,flat:true}));
  };
  switch(sp){
    case 'egg':
      tube(body,0xc8a878,[[-.3,1.18,.47],[-.12,1.04,.55],[.05,1.16,.53],[.24,1.02,.48]],.018,.014);
      leaf(body,0x55cc66,0,1.52,0,.35,.8);bow(.34,1.34,.34,0xff8ab8,.9);break;
    case 'A':
      bow(.42,1.62,.28,0xff6a9e,1.05);tuft(0xffc8de,0,1.52,.3,.9);
      gem(body,0xff6a9e,0,.78,.60,.85);
      sph(body,0xffffff,.24,0,.62,-.58,1,1,1);skirt(0xffc8de,.34,8,.5,.8);break;
    case 'AA':
      tuft(0xffffff,0,1.6,.26,1);gem(body,0xff8ab8,0,.86,.62,1);
      skirt(0xffd5eb,.36,10,.54,1);flower(-.5,1.52,.34,0xffc8de,0xffd94a,.9);
      [-1,1].forEach(s=>torus(body,0xff8ab8,.15,.035,s*.31,.22,.31,{rx:Math.PI/2.3}));break;
    case 'AAA':
      crown(0xffd94a,0xff6a9e,1.72,.30);gem(body,0xffd94a,0,1.06,.60,1.15);
      torus(body,0xffcc44,.58,.045,0,.30,0,{rx:Math.PI/2,emissive:0xb8860b,ei:.4});
      skirt(0xfff3cf,.34,10,.56,1.05);orbs(0xffd94a,4,.88,1.35,.9);break;
    case 'B':
      bellyPlates(0xbdf3ea,.5,3,.33);backSpikes(0x00aacc,4,.9);
      [-1,1].forEach(s=>cone(body,0xffffff,.04,.15,s*.13,.82,.72,{rx:Math.PI,flat:true}));
      gem(body,0x38e0d8,0,1.28,.60,.8);break;
    case 'BB':
      bellyPlates(0xffd9a0,.52,3,.35);backSpikes(0xcc4400,4,1.05);
      [-1,1].forEach(s=>tube(body,0xffe0b0,[[s*.3,1.6,-.05],[s*.52,1.82,-.12],[s*.46,2.02,-.2]],.075,.02));
      box(body,0xffcc33,.05,.34,.03,.14,.95,.62,{rz:.4,emissive:0xff8800,ei:.9});
      box(body,0xffcc33,.05,.26,.03,-.16,.8,.63,{rz:-.5,emissive:0xff8800,ei:.9});break;
    case 'BBB':
      bellyPlates(0x7a1408,.54,3,.38);backSpikes(0x2a0500,5,1.25);
      gem(body,0xff3300,0,1.02,.68,1.25);
      [-1,1].forEach(s=>{
        sph(body,0x550000,.30,s*.62,1.28,.05,1,.78,1);
        cone(body,0x2a0500,.09,.4,s*.66,1.58,.02,{rz:-s*.35,flat:true});
        cone(body,0xffe0b0,.05,.2,s*.16,.9,.82,{rx:Math.PI,flat:true});
      });
      box(body,0xffaa22,.06,.4,.03,.2,1.2,.66,{rz:.45,emissive:0xff5500,ei:1});
      box(body,0xffaa22,.06,.3,.03,-.22,.72,.68,{rz:-.55,emissive:0xff5500,ei:1});break;
    case 'C':
      [-1,1].forEach(s=>tube(body,0x9977cc,[[s*.5,.95,.1],[s*.78,.7,.22],[s*.7,.42,.3]],.09,.03,{opacity:.8}));
      bow(.36,1.66,.3,0x5a3a8a,.95);orbs(0xbb99ff,3,.8,1.3,.85);
      [-1,0,1].forEach(i=>cone(body,0xffffff,.032,.11,i*.09,.8,.6,{rx:Math.PI,flat:true}));break;
    case 'CC':
      crown(0x3a1870,0xbb66ff,1.86,.32);orbs(0xaa44ee,4,.9,1.35,1);
      [-1,1].forEach(s=>tube(body,0x4a2280,[[s*.56,1.0,.08],[s*.9,.72,.2],[s*.82,.4,.28]],.1,.03,{opacity:.9}));
      gem(body,0xbb66ff,0,.92,.66,1.05);break;
    case 'CCA':
      crown(0xffe27a,0xffffff,1.78,.3);gem(body,0xffe27a,0,1.1,.62,1.2);
      skirt(0xfff3b0,.5,10,.54,1.1);orbs(0xffe27a,5,.95,1.45,.95);break;
    case 'GR1':
      flower(.34,1.6,.36,0xffa8c8,0xffd94a,1.05);
      tube(body,0x227722,[[-.5,.8,.3],[-.78,.62,.42],[-.72,.36,.5],[-.5,.3,.52]],.035,.015);
      skirt(0x33aa22,.34,9,.52,.95);break;
    case 'GR2':
      flower(-.36,1.78,.3,0xff8ab8,0xffd94a,1.1);flower(.38,1.72,.32,0xffd94a,0xff8a3d,.9);
      skirt(0x228822,.36,11,.58,1.1);
      [-1,1].forEach(s=>{torus(body,0x1d6b24,.14,.04,s*.72,.74,.3,{rx:1.1,rz:s*.5});
        sph(body,0xe84a5a,.09,s*.52,1.3,-.42,1,1,1,{emissive:0xaa2233,ei:.3})});break;
    case 'WA1':{
      [-1,1].forEach(s=>{
        const sh=new S.THREE.Shape();
        sh.moveTo(0,0);sh.quadraticCurveTo(.3,.22,.42,.5);sh.quadraticCurveTo(.16,.3,0,.34);sh.closePath();
        extrude(body,0x88ccff,sh,.04,{x:s*.5,y:1.28,z:-.02,sx:s,opacity:.92});
      });
      gem(body,0x38b6ff,0,1.34,.56,.8);orbs(0x9fdcff,3,.82,1.2,.8);
      bellyPlates(0xd8f4ff,.52,2,.32);break;
    }
    case 'WA2':
      tuft(0x9fdcff,0,1.72,.1,1.15);gem(body,0x38b6ff,0,1.02,.66,1.1);
      [-1,1].forEach(s=>cone(body,0xd8f4ff,.08,.36,s*.62,1.52,.05,{rz:-s*.4,flat:true,emissive:0x3388cc,ei:.3}));
      torus(body,0xffd94a,.58,.05,0,.5,0,{rx:Math.PI/2.1,emissive:0xb8860b,ei:.35});break;
    case 'EL1':
      stripes(0x8a5a00,2,.66);tuft(0xffcc00,0,1.58,.24,.95);
      [-1,1].forEach(s=>{sph(body,0xff5544,.13,s*.46,.9,.44,1,.85,.55,{emissive:0xcc2211,ei:.35});
        cone(body,0x3a2c08,.1,.3,s*.42,1.78,0,{rz:-s*.3,flat:true})});break;
    case 'EL2':
      stripes(0xffaa00,3,.64);gem(body,0xffee44,0,1.0,.68,1.2);
      [-1,1].forEach(s=>sph(body,0xff8800,.14,s*.5,.98,.46,1,.85,.55,{emissive:0xcc5500,ei:.5}));
      crown(0x554400,0xffee44,1.8,.3);break;
  }
  /* 体表パターン：最大級の球（胴体）に種族別の質感テクスチャを乗せる */
  const texMap={egg:'spots',A:'fur',AA:'fur',AAA:'speckle',B:'scales',BB:'scales',BBB:'scales',
    C:'speckle',CC:'speckle',CCA:'speckle',GR1:'speckle',GR2:'speckle',WA1:'scales',WA2:'scales',
    EL1:'fur',EL2:'stripes'};
  const tex=texMap[sp];
  if(tex)body.traverse(o=>{
    if(!o.isMesh||o.geometry.type!=='SphereGeometry')return;
    o.geometry.computeBoundingSphere();
    if(o.geometry.boundingSphere.radius<.55)return;
    const src=o.material;
    o.material=mat(src.color.getHex(),{tex,emissive:src.emissive?src.emissive.getHex():0,
      ei:src.emissiveIntensity||0,opacity:src.opacity});
  });
}
/* ---------- 全16種モデルビルダー ---------- */
function buildMonster(sp){
  if(!S.THREE)throw new Error('Three.js not loaded');
  const g=new S.THREE.Group();g.name='monster-'+sp;
  g.userData={sp,wings:[],flames:[],halo:null,baseY:0,height:1.7,anim:(typeof M!=='undefined'&&M[sp])?M[sp].anim:'anim-bounce'};
  const body=new S.THREE.Group();body.name='body';g.add(body);g.userData.body=body;
  switch(sp){
    case 'egg':{
      sph(body,0xfff5e8,.58,0,.78,0,.86,1.12,.86,{rough:.48});
      [[-.25,1.02,.43,.11],[.27,.82,.45,.085],[-.08,.52,.5,.07],[.18,1.2,.38,.06]].forEach(p=>sph(body,0xccaae0,p[3],p[0],p[1],p[2],1,.82,.28,{opacity:.72,rough:.7}));
      sph(body,0xffffff,.2,-.18,1.08,.47,1,.55,.22,{opacity:.65,rough:.35});
      feet(body,0xe8d8b8,.25,.08,.25,.13);g.userData.height=1.45;break;
    }
    case 'A':{
      sph(body,0xffe0ec,.62,0,.88,0,1,1.02,.94,{rough:.78});
      sph(body,0xffffff,.4,0,.72,.43,.82,.78,.42,{opacity:.88,rough:.85});
      earPair(body,0xffd0e8,1.48,.4,.21);
      [-1,1].forEach(s=>sph(body,0xffd5eb,.24,s*.62,.82,.02,.72,1.05,.72,{rz:s*.5,rough:.85}));
      face(body,{y:1.0,z:.56,x:.23,r:.105});feet(body,0xffc8de,.3,.1,.3,.16);
      g.userData.height=1.72;break;
    }
    case 'AA':{
      wing(body,-1,0xffe8f4,1.05,{inner:0xffc8de});wing(body,1,0xffe8f4,1.05,{inner:0xffc8de});
      sph(body,0xffe5ee,.64,0,.92,0,1,1.04,.94,{rough:.72});
      sph(body,0xffffff,.42,0,.76,.44,.84,.8,.42,{opacity:.92,rough:.82});
      [-1,1].forEach(s=>cone(body,0xffd0e8,.16,.46,s*.34,1.62,0,{rz:-s*.28,flat:true}));
      halo(body,1.9,.4);face(body,{y:1.04,z:.58,x:.24,r:.11});
      starMesh(body,0xffdd66,-.52,1.36,.34,.55);starMesh(body,0xffdd66,.52,1.36,.34,.55);
      feet(body,0xffc0d8,.31,.1,.31,.16);g.userData.height=2.02;break;
    }
    case 'AAA':{
      wing(body,-1,0xfff3cf,1.42,{inner:0xffd98a,emissive:0xffc93d,ei:.18});
      wing(body,1,0xfff3cf,1.42,{inner:0xffd98a,emissive:0xffc93d,ei:.18});
      cone(body,0xfff0b0,.62,1.05,0,.58,0,{sz:.82,flat:true,emissive:0xffcc44,ei:.12});
      sph(body,0xfff8e6,.58,0,1.12,0,1,1.02,.92,{rough:.58});
      sph(body,0xffffff,.38,0,.96,.43,.82,.76,.4,{opacity:.94});
      halo(body,2.02,.48,0xffd94a);
      torus(body,0xffcc44,.72,.035,0,1.08,-.34,{emissive:0xffb300,ei:.55,metal:.3,rough:.3});
      [-1,1].forEach(s=>{
        limb(body,0xffe8b8,s*.48,1.08,.18,s*.78,.72,.34,.11);
        sph(body,0xffdd44,.13,s*.82,.68,.38,1,1,1,{emissive:0xffc400,ei:.65});
        cone(body,0xffdd88,.12,.42,s*.3,1.76,0,{rz:-s*.22,flat:true,emissive:0xffc400,ei:.3});
      });
      face(body,{y:1.2,z:.54,x:.23,r:.1,mouthColor:0xcc5533});
      starMesh(body,0xffe27a,0,1.58,.48,.62);
      g.userData.baseY=.18;g.userData.height=2.25;break;
    }
    case 'B':{
      tail(body,0x00aacc,{r:.14});
      sph(body,0x35c8dc,.62,0,.9,0,.98,1.08,.94,{rough:.55});
      sph(body,0xd8fff5,.4,0,.72,.43,.8,.86,.4,{opacity:.9,rough:.7});
      wing(body,-1,0x88eedd,.78,{inner:0x00ccdd,style:'bat'});wing(body,1,0x88eedd,.78,{inner:0x00ccdd,style:'bat'});
      [-.28,0,.28].forEach((x,i)=>cone(body,i===1?0x00ddff:0x00ccee,.13,i===1?.48:.38,x,1.62-Math.abs(x)*.18,-.03,{flat:true,emissive:0x00aacc,ei:.18}));
      sph(body,0x9ff3e8,.34,0,.98,.5,.92,.62,.48,{rough:.6});
      [-1,1].forEach(s=>{sph(body,0x007a99,.035,s*.11,.98,.78,1,1,.5);limb(body,0x009ab8,s*.5,.72,.25,s*.72,.42,.38,.11);cone(body,0xe8ffff,.07,.2,s*.76,.36,.44,{rx:1.25,flat:true})});
      face(body,{y:1.18,z:.55,x:.24,r:.1,cheek:false,iris:0x0a7a8a,mouthColor:0x006b80});
      feet(body,0x009ab8,.32,.1,.3,.17);g.userData.height=1.9;break;
    }
    case 'BB':{
      tail(body,0xff6600,{r:.16,tip:0xff4400,tipEmissive:0xff3300,tipEi:.7});
      wing(body,-1,0xff9922,1.22,{inner:0xffcc66,emissive:0xff6600,ei:.22,style:'bat'});
      wing(body,1,0xff9922,1.22,{inner:0xffcc66,emissive:0xff6600,ei:.22,style:'bat'});
      sph(body,0xff8a1e,.66,0,.94,0,1,1.1,.96,{rough:.58});
      sph(body,0xffe6a8,.43,0,.76,.45,.82,.88,.42,{opacity:.92,rough:.68});
      [-.3,0,.3].forEach((x,i)=>flame(body,x,1.58-Math.abs(x)*.2,-.02,i===1?1.05:.82,i===1?0xff6600:0xff4400));
      sph(body,0xffb347,.36,0,1.02,.52,.94,.62,.48);
      [-1,1].forEach(s=>{limb(body,0xee5500,s*.54,.76,.24,s*.8,.44,.4,.12);cone(body,0xfff2cc,.075,.22,s*.85,.38,.46,{rx:1.25,flat:true})});
      face(body,{y:1.22,z:.58,x:.25,r:.105,cheek:false,iris:0xb83a00,brow:0x7a2400,browTilt:.3,fang:true,spark:0xff8844,mouthColor:0x7a2400});
      feet(body,0xdd4400,.34,.1,.31,.18);g.userData.height=2.12;break;
    }
    case 'BBB':{
      tail(body,0x880000,{r:.2,points:[[0,.58,-.5],[.48,.45,-.82],[.88,.68,-.78],[.96,1.12,-.48]],tip:0xff2200,tipEmissive:0xff1100,tipEi:.9});
      wing(body,-1,0x660000,1.58,{inner:0xcc2200,emissive:0x880000,ei:.28,style:'bat'});
      wing(body,1,0x660000,1.58,{inner:0xcc2200,emissive:0x880000,ei:.28,style:'bat'});
      sph(body,0x9e1608,.72,0,1.0,0,1.02,1.14,.98,{rough:.62});
      sph(body,0xff8844,.46,0,.8,.48,.82,.9,.42,{emissive:0xcc3300,ei:.38,rough:.62});
      hornPair(body,0x2a0500,1.78,.38,.62,.15,.48,{flat:true});
      [-.32,0,.32].forEach((x,i)=>flame(body,x,1.68-Math.abs(x)*.18,-.05,i===1?1.28:.95,0xff2200));
      sph(body,0xcc3300,.39,0,1.08,.55,.96,.64,.5);
      [-1,1].forEach(s=>{
        limb(body,0x770000,s*.6,.82,.24,s*.92,.46,.42,.14);
        cone(body,0xffe0b0,.09,.28,s*.98,.38,.5,{rx:1.25,flat:true});
        sph(body,0xff2200,.055,s*.12,1.08,.86,1,1,.5,{emissive:0xff1100,ei:.8});
      });
      face(body,{y:1.3,z:.62,x:.27,r:.11,cheek:false,eye:0x100000,iris:0xd81e00,brow:0x1a0500,browTilt:.55,fang:true,lash:false,spark:0xff6622,mouthColor:0x300000});
      feet(body,0x550000,.37,.11,.33,.2);g.userData.height=2.38;break;
    }
    case 'C':{
      sph(body,0xa888ee,.62,0,1.02,0,1,1.12,.92,{opacity:.94,rough:.5,emissive:0x6644aa,ei:.12});
      [-.34,0,.34].forEach((x,i)=>cone(body,0x9977cc,.2,.62,x,.34,-.02,{rx:Math.PI,rz:(i-1)*.22,opacity:.62,flat:true,emissive:0x7755cc,ei:.16}));
      [-1,1].forEach(s=>limb(body,0x8866bb,s*.52,1.02,.12,s*.82,.82,.28,.11,{opacity:.78}));
      face(body,{y:1.12,z:.54,x:.23,r:.14,asym:true,cheek:false,spark:0xe8ccff,mouth:false});
      sph(body,0x2a1055,.075,0,.86,.58,.72,1.15,.35,{opacity:.82});
      g.userData.baseY=.28;g.userData.height=1.9;break;
    }
    case 'CC':{
      sph(body,0x2a1055,.68,0,1.06,0,1.02,1.16,.94,{rough:.5,emissive:0x331066,ei:.22});
      torus(body,0x6622aa,.78,.035,0,1.06,-.36,{emissive:0x7722cc,ei:.55,opacity:.72});
      [-.34,0,.34].forEach((x,i)=>{
        cone(body,0x4a2280,.22,.72,x,.34,-.02,{rx:Math.PI,rz:(i-1)*.24,opacity:.68,flat:true,emissive:0x441188,ei:.2});
        cone(body,0x7a3cc0,.13,i===1?.52:.42,x,1.82-Math.abs(x)*.2,-.02,{flat:true,emissive:0x6622aa,ei:.35,opacity:.9});
      });
      [-1,1].forEach(s=>limb(body,0x3a1870,s*.58,1.04,.12,s*.9,.78,.3,.12,{opacity:.86}));
      face(body,{y:1.16,z:.58,x:.24,r:.145,asym:true,cheek:false,eye:0x04000e,spark:0xbb66ff,mouth:false});
      sph(body,0xaa44ee,.07,-.24,1.16,.68,1,1,.35,{emissive:0x9922ff,ei:.9});
      sph(body,0xaa44ee,.05,.24,1.1,.68,1,1,.35,{emissive:0x9922ff,ei:.9});
      g.userData.baseY=.3;g.userData.height=2.14;break;
    }
    case 'CCA':{
      torus(body,0xffee88,.86,.04,0,1.14,-.38,{emissive:0xffcc00,ei:.65,metal:.25,rough:.3});
      starMesh(body,0xfff6b8,0,1.14,-.08,2.55,{emissive:0xffdd44,ei:.28});
      sph(body,0xfffef0,.58,0,1.14,.08,1,1.04,.9,{rough:.42,emissive:0xeee880,ei:.16});
      [-1,1].forEach(s=>{
        limb(body,0xeee880,s*.5,1.02,.18,s*.86,.68,.34,.1,{emissive:0xcccc00,ei:.22});
        starMesh(body,0xffee44,s*.72,1.62,.22,.62,{emissive:0xffcc00,ei:.5});
        cone(body,0xcccc00,.13,.58,s*.3,.42,-.08,{rx:Math.PI,rz:s*.2,flat:true,opacity:.82,emissive:0xaaaa00,ei:.2});
      });
      halo(body,2.02,.44,0xffee88);
      face(body,{y:1.22,z:.56,x:.23,r:.105,cheek:0xffe28a,mouthColor:0x8a6a00});
      g.userData.baseY=.34;g.userData.height=2.3;break;
    }
    case 'GR1':{
      [-1,1].forEach(s=>{
        sph(body,0x55bb33,.34,s*.58,.72,0,1,.82,.82,{rough:.72});
        sph(body,0xffcc00,.09,s*.68,.48,.34,1,1,.55,{emissive:0xcc9900,ei:.22});
        leaf(body,s<0?0x22aa11:0x33bb22,s*.2,1.58,-.02,-s*.38,1);
      });
      sph(body,0x65c94f,.62,0,.92,0,1,1.04,.94,{rough:.7});
      sph(body,0xd8ffd0,.4,0,.76,.44,.82,.78,.42,{opacity:.88});
      face(body,{y:1.04,z:.57,x:.24,r:.11,cheek:0xa8e88a,mouthColor:0x115511});
      feet(body,0x338822,.31,.1,.3,.16);g.userData.height=1.92;break;
    }
    case 'GR2':{
      for(let i=-2;i<=2;i++)leaf(body,i%2?0x228822:0x33aa22,i*.3,.82,-.42-Math.abs(i)*.04,i*.28,1.55,{opacity:.96});
      sph(body,0x4fbd43,.66,0,.98,0,1,1.08,.95,{rough:.68});
      sph(body,0xe2ffd8,.43,0,.8,.46,.84,.82,.42,{opacity:.9});
      [-.38,-.14,.14,.38].forEach((x,i)=>leaf(body,i%2?0x33aa22:0x55cc44,x,1.72-Math.abs(x)*.22,0,-x*1.4,1.05));
      [-1,1].forEach(s=>{
        limb(body,0x227722,s*.56,.9,.18,s*.88,.58,.36,.11);
        sph(body,0xffd94a,.1,s*.9,.54,.4,1,1,.55,{emissive:0xcc9900,ei:.25});
        sph(body,0xffffff,.045,s*.9,.54,.49,1,1,.35);
      });
      face(body,{y:1.1,z:.6,x:.25,r:.11,cheek:0xa8e88a,mouthColor:0x0d4d16});
      feet(body,0x227722,.33,.1,.31,.17);g.userData.height=2.08;break;
    }
    case 'WA1':{
      tail(body,0x55aaee,{r:.17,points:[[0,.55,-.45],[.42,.42,-.68],[.72,.58,-.58],[.72,.92,-.34]]});
      [.52,.66].forEach((x,i)=>torus(body,0xd8f4ff,.15-i*.02,.035,x,.5+i*.24,-.58+i*.12,{rx:.5,ry:.7,opacity:.85}));
      earPair(body,0x55aaee,1.5,.42,.22,{inner:0xd8f4ff});
      sph(body,0x4da3e8,.63,0,.92,0,1,1.04,.95,{rough:.52});
      sph(body,0xffffff,.42,0,.76,.45,.84,.8,.42,{opacity:.92,rough:.65});
      sph(body,0x88ccff,.18,0,1.58,.08,.72,1.15,.72,{emissive:0x3388cc,ei:.18,rough:.35});
      face(body,{y:1.04,z:.58,x:.24,r:.11,cheek:0x9fd8ff,mouthColor:0x115588});
      feet(body,0x2266aa,.32,.1,.31,.17);g.userData.height=1.86;break;
    }
    case 'WA2':{
      tail(body,0x1155aa,{r:.16,points:[[0,.58,-.48],[.45,.45,-.72],[.78,.66,-.62],[.78,1.02,-.36]]});
      sph(body,0x2f83d8,.66,0,.98,0,1,1.1,.96,{rough:.46,metal:.08});
      sph(body,0xd8f4ff,.43,0,.8,.47,.82,.86,.42,{opacity:.94,rough:.55});
      cyl(body,0x88ccff,.48,.58,.34,0,1.48,-.02,{sz:.9,metal:.22,rough:.34,emissive:0x1155aa,ei:.14});
      cone(body,0x0055bb,.16,.62,0,1.88,-.04,{sz:.34,flat:true,emissive:0x3388cc,ei:.25});
      [-1,1].forEach(s=>{
        sph(body,0x88ccff,.27,s*.62,1.22,.08,1,.72,.92,{metal:.28,rough:.32});
        limb(body,0x1155aa,s*.56,.94,.22,s*.86,.6,.4,.12);
      });
      cyl(body,0x003388,.42,.42,.09,-.82,.82,.42,{rx:Math.PI/2,metal:.3,rough:.3,emissive:0x0055bb,ei:.18});
      torus(body,0x9fdcff,.42,.035,-.82,.82,.48,{emissive:0x38b6ff,ei:.45,metal:.3,rough:.3});
      limb(body,0xd8f4ff,.86,.42,.42,.98,1.52,.28,.035,{metal:.45,rough:.25});
      cone(body,0x9fdcff,.11,.34,.99,1.68,.27,{flat:true,emissive:0x38b6ff,ei:.45});
      face(body,{y:1.12,z:.6,x:.24,r:.105,cheek:false,mouthColor:0x003366});
      feet(body,0x003388,.34,.1,.32,.18);g.userData.height=2.16;break;
    }
    case 'EL1':{
      tail(body,0xffcc00,{r:.15,points:[[0,.58,-.45],[.45,.5,-.7],[.72,.82,-.62],[.62,1.18,-.38]]});
      bolt(body,0xffdd00,.62,1.34,-.34,.82,{ei:.55});
      earPair(body,0xffcc00,1.5,.42,.23,{inner:0xfff3a8});
      sph(body,0xffd83d,.62,0,.92,0,1,1.04,.95,{rough:.58,emissive:0xcc9900,ei:.1});
      sph(body,0xfff8cc,.41,0,.76,.45,.83,.8,.42,{opacity:.94});
      bolt(body,0xffaa00,0,1.48,.48,.58,{ei:.45});
      face(body,{y:1.04,z:.58,x:.24,r:.115,cheek:0xff4400,mouthColor:0x8a4a00});
      feet(body,0xcc9900,.32,.1,.31,.17);g.userData.height=1.92;break;
    }
    case 'EL2':{
      tail(body,0x884400,{r:.17,points:[[0,.58,-.48],[.5,.46,-.76],[.86,.76,-.66],[.78,1.22,-.38]]});
      bolt(body,0xffee00,.8,1.48,-.34,1.05,{ei:.8});
      torus(body,0xffee44,.82,.035,0,1.08,-.36,{emissive:0xffaa00,ei:.7,opacity:.78});
      sph(body,0x3a2c08,.68,0,1.02,0,1,1.12,.96,{rough:.5,emissive:0x664400,ei:.2});
      sph(body,0xffee88,.45,0,.84,.48,.84,.88,.42,{emissive:0xffaa00,ei:.28,rough:.55});
      [-.38,-.13,.13,.38].forEach((x,i)=>bolt(body,i%2?0xffaa00:0xffee44,x,1.78-Math.abs(x)*.2,0,.72,{ei:.75}));
      [-1,1].forEach(s=>{
        limb(body,0x664400,s*.58,.96,.2,s*.9,.62,.4,.12);
        bolt(body,0xffee00,s*.94,.72,.42,.55,{ei:.7});
      });
      face(body,{y:1.16,z:.61,x:.25,r:.11,cheek:0xff8800,eye:0x100800,iris:0xcc8800,brow:0x3a2c08,browTilt:.4,spark:0xffffff,mouthColor:0x5a3000});
      feet(body,0x553300,.35,.1,.32,.18);g.userData.height=2.24;break;
    }
    default:
      sph(body,0xffffff,.6,0,.9,0);face(body,{y:1,z:.55});break;
  }
  detailMonster(sp,body);
  body.position.y=g.userData.baseY||0;
  S.stats.modelsBuilt++;
  return g;
}
/* 鏡像スケールを焼き込むと面の巻き方向が反転して陰影が黒くなるため補正する */
function flipWindingIfMirrored(geo,matrix){
  if(matrix.determinant()>=0)return;
  for(const name of['position','normal','uv','color']){
    const attr=geo.attributes[name];if(!attr)continue;
    const a=attr.array,size=attr.itemSize;
    for(let i=0;i<attr.count;i+=3){
      for(let k=0;k<size;k++){
        const i1=(i+1)*size+k,i2=(i+2)*size+k,tmp=a[i1];a[i1]=a[i2];a[i2]=tmp;
      }
    }
    attr.needsUpdate=true;
  }
}
/* 静的パーツをマテリアル単位でマージしdraw callを抑える（バトル50以下目安）。
   翼・炎・輪などアニメするパーツは除外して残す。 */
function mergeStaticMeshes(root,exclude,castShadow=true){
  const THREE=S.THREE;
  root.updateMatrixWorld(true);
  const inv=new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups=new Map();const originals=[];
  root.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh||o.userData.isOutline)return;
    if(exclude&&exclude.has(o))return;
    originals.push(o);
    const key=o.material.uuid;
    if(!groups.has(key))groups.set(key,{material:o.material,items:[]});
    groups.get(key).items.push(o);
  });
  const merged=[];
  groups.forEach(({material,items})=>{
    if(items.length===1)return;
    let total=0;const parts=items.map(o=>{
      let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
      const m=new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld);
      g.applyMatrix4(m);flipWindingIfMirrored(g,m);
      total+=g.attributes.position.count;return g;
    });
    const pos=new Float32Array(total*3),nor=new Float32Array(total*3),uv=new Float32Array(total*2);
    let off=0;
    parts.forEach(g=>{
      pos.set(g.attributes.position.array,off*3);
      if(g.attributes.normal)nor.set(g.attributes.normal.array,off*3);
      if(g.attributes.uv)uv.set(g.attributes.uv.array,off*2);
      off+=g.attributes.position.count;g.dispose();
    });
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
    geo.setAttribute('normal',new THREE.BufferAttribute(nor,3));
    geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    geo.computeBoundingSphere();
    const mesh=new THREE.Mesh(geo,material);
    mesh.castShadow=castShadow;mesh.receiveShadow=true;mesh.userData.merged=true;
    merged.push(mesh);
  });
  const removed=new Set();
  groups.forEach(({items})=>{if(items.length>1)items.forEach(o=>removed.add(o))});
  removed.forEach(o=>{if(o.parent)o.parent.remove(o);o.geometry.dispose()});
  merged.forEach(m=>root.add(m));
  return merged.length;
}
/* 静的パーツ最適化：同素材マージ→残りの不透明・無発光・無テクスチャを
   頂点カラー1メッシュへ。テクスチャ胴体と発光部品だけ独立に残す */
function optimizeMonster(model){
  mergeStaticMeshes(model,animatedPartsSet(model),true);
  const exclude=animatedPartsSet(model);
  model.traverse(o=>{
    if(!o.isMesh)return;
    const m=o.material;
    if(m.transparent||m.map||(m.emissiveIntensity||0)>.04)exclude.add(o);
  });
  const vcMerged=mergeVertexColored(model,exclude);
  if(vcMerged)vcMerged.userData.noOutline=true;
  model.traverse(o=>{
    if(!o.isMesh)return;
    o.geometry.computeBoundingSphere();
    const r=o.geometry.boundingSphere?o.geometry.boundingSphere.radius:0;
    o.castShadow=r>=.4;
  });
}
function animatedPartsSet(model){
  const set=new Set();
  (model.userData.wings||[]).forEach(w=>w.traverse(o=>set.add(o)));
  (model.userData.flames||[]).forEach(f=>f.traverse(o=>set.add(o)));
  if(model.userData.halo)set.add(model.userData.halo);
  return set;
}
function cloneActorMaterials(root){
  root.traverse(o=>{
    if(o.isMesh&&!o.userData.isOutline){
      o.material=o.material.clone();
      if(o.material.isMeshToonMaterial)addRimLight(o.material,o.material.userData.rimColor||0xbfe3ff,o.material.userData.rimStrength ?? .16);
      o.userData.baseEmissive=o.material.emissive?o.material.emissive.getHex():0;
      o.userData.baseEmissiveIntensity=o.material.emissiveIntensity||0;
      o.userData.baseOpacity=o.material.opacity;
    }
  });
}
/* 反転ハル墨線（主役モンスター限定）。クリップ空間でピクセル単位に押し出し、
   距離によらず太さを保つ。墨色は真っ黒でなく茶寄りの暗色。
   draw call予算のため、大きなパーツだけに付ける。 */
function makeOutlineMaterial(){
  const m=new S.THREE.ShaderMaterial({
    uniforms:{uColor:{value:new S.THREE.Color(0x2a1a22)},uPx:{value:2.15},uViewport:{value:new S.THREE.Vector2(800,800)},uOpacity:{value:1}},
    vertexShader:[
      'uniform float uPx;uniform vec2 uViewport;',
      'void main(){',
      '  vec4 mv=modelViewMatrix*vec4(position,1.0);',
      '  vec4 clip=projectionMatrix*mv;',
      '  vec3 vn=normalMatrix*normal;',
      '  vec2 dir=vn.xy;float len=length(dir);',
      '  dir=len>0.001?dir/len:vec2(0.0);',
      '  clip.xy+=dir*(uPx*2.0/uViewport.y)*clip.w;',
      '  gl_Position=clip;',
      '}'
    ].join('\n'),
    fragmentShader:'uniform vec3 uColor;uniform float uOpacity;void main(){gl_FragColor=vec4(uColor,uOpacity);}',
    side:S.THREE.BackSide,transparent:true,depthWrite:true
  });
  S.outlineMats.add(m);
  return m;
}
function addOutlines(model){
  const targets=[];
  model.traverse(o=>{
    if(!o.isMesh||o.userData.isOutline||o.userData.noOutline)return;
    if(o.material.transparent&&o.material.opacity<.85)return;
    o.geometry.computeBoundingSphere();
    const r=o.geometry.boundingSphere?o.geometry.boundingSphere.radius:0;
    const s=Math.max(Math.abs(o.scale.x),Math.abs(o.scale.y),Math.abs(o.scale.z));
    if(r*s>=.40)targets.push(o);
  });
  targets.forEach(o=>{
    const outline=new S.THREE.Mesh(o.geometry,makeOutlineMaterial());
    outline.userData.isOutline=true;outline.castShadow=false;outline.receiveShadow=false;
    outline.renderOrder=-1;
    o.add(outline);
  });
  return targets.length;
}
function disposeObject(root){
  if(!root)return;
  root.traverse(o=>{
    if(o.geometry)o.geometry.dispose();
    if(o.userData.isOutline&&o.material)S.outlineMats.delete(o.material);
    if(o.material&&o.userData.ownedMaterial!==false&&root.userData.disposeMaterials)o.material.dispose();
  });
  if(root.parent)root.parent.remove(root);
}
/* ---------- バトルアリーナ環境 ---------- */
function envKeyForBattle(){
  try{
    if(typeof BT!=='undefined'&&BT&&BT.type==='online')return 'league';
    const loc=(typeof BT!=='undefined'&&BT&&BT.loc)||(typeof FLD!=='undefined'&&FLD&&FLD.loc)||
      ((typeof LOCS!=='undefined'&&typeof G!=='undefined')?LOCS.find(l=>l.id===G.currentLoc):null);
    if(!loc)return 'meadow';
    if(loc.id==='hanada'||loc.id.startsWith('gym1'))return 'water';
    if(loc.id==='kuchiba'||loc.id.startsWith('gym2'))return 'electric';
    if(loc.id==='tamamushi'||loc.id.startsWith('gym3'))return 'grassgym';
    if(loc.id==='yamabuki'||loc.id.startsWith('gym4')||loc.id==='haunted'||loc.type==='dungeon')return 'ghost';
    if(loc.id==='glen'||loc.id.startsWith('gym5'))return 'fire';
    if(loc.type==='cave')return 'cave';
    if(loc.type==='league')return 'league';
    if(loc.id==='lastroad')return 'celestial';
    if(loc.id==='route4')return 'mountain';
    return 'meadow';
  }catch(e){return 'meadow'}
}
const ENV_DEF={
  meadow:{skyTop:0x071a38,skyMid:0x14406e,skyBot:0x7fb2d9,fog:0x2a4a6e,cloud:0xdceeff,cloudO:.92,ground:0x1d4d2c,disc:0x2c6e3e,trim:0xe8b93c,accent:0x7ee2a0,hemi:0xd9ecff,sun:0xfff0c8},
  cave:{skyTop:0x05060f,skyMid:0x10142a,skyBot:0x2a3352,fog:0x141830,cloud:0x8fa3c8,cloudO:.28,ground:0x252331,disc:0x3a3548,trim:0x9db4cc,accent:0x8fd8ff,hemi:0x9db4e8,sun:0xcfe4ff},
  water:{skyTop:0x062038,skyMid:0x0e4a72,skyBot:0x8fd4f2,fog:0x2a5a7e,cloud:0xe4f6ff,cloudO:.95,ground:0x0d3d5c,disc:0x176b8f,trim:0x9fdcff,accent:0x38b6ff,hemi:0xcfeaff,sun:0xe8fbff},
  electric:{skyTop:0x0d0a26,skyMid:0x2a2060,skyBot:0x8a7ad9,fog:0x332a5e,cloud:0xd8d2ff,cloudO:.8,ground:0x2a2438,disc:0x40364f,trim:0xffd83d,accent:0xffee44,hemi:0xfff2b8,sun:0xfff0a8},
  grassgym:{skyTop:0x07241c,skyMid:0x14503c,skyBot:0x9ad9b2,fog:0x2a5e46,cloud:0xeafff0,cloudO:.9,ground:0x174d2a,disc:0x2c7a3e,trim:0xffd94a,accent:0x8aff9a,hemi:0xe4ffd8,sun:0xfff6c8},
  ghost:{skyTop:0x0a0520,skyMid:0x24104e,skyBot:0x6e4ab0,fog:0x2c1c52,cloud:0xcdb8ff,cloudO:.55,ground:0x21153d,disc:0x33205c,trim:0xb78cff,accent:0xa78bfa,hemi:0xcdb8ff,sun:0xd8c8ff},
  fire:{skyTop:0x1c0605,skyMid:0x4e1408,skyBot:0xd96a2e,fog:0x4e2414,cloud:0xffc9a3,cloudO:.5,ground:0x3a1710,disc:0x5c2418,trim:0xffb347,accent:0xff6a00,hemi:0xffd8b8,sun:0xffd0a8},
  mountain:{skyTop:0x0a1e38,skyMid:0x1e4468,skyBot:0xa8c8e2,fog:0x3a5878,cloud:0xe8f2fc,cloudO:.95,ground:0x33404a,disc:0x4a5a52,trim:0xe8b93c,accent:0xffb347,hemi:0xd9ecff,sun:0xffe8c8},
  celestial:{skyTop:0x04062a,skyMid:0x141c5e,skyBot:0x7a8ae0,fog:0x232c66,cloud:0xe2e6ff,cloudO:.85,ground:0x17204d,disc:0x27356e,trim:0xffd94a,accent:0xffe27a,hemi:0xe8ecff,sun:0xfff6d8},
  league:{skyTop:0x06142e,skyMid:0x16305e,skyBot:0x8ab0dc,fog:0x2a4470,cloud:0xdceeff,cloudO:.9,ground:0x1a2c4d,disc:0x2a4470,trim:0xe8b93c,accent:0xffd94a,hemi:0xe8f2ff,sun:0xfff0c8}
};
/* 自前グラデーション空ドーム＋InstancedMesh雲（各1ドローコール） */
function buildSkyAndClouds(){
  const THREE=S.THREE;
  const skyMat=new THREE.ShaderMaterial({
    uniforms:{uTop:{value:new THREE.Color(0x071a38)},uMid:{value:new THREE.Color(0x14406e)},uBot:{value:new THREE.Color(0x7fb2d9)}},
    vertexShader:'varying vec3 vDir;void main(){vDir=normalize(position);vec4 mv=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mv;}',
    fragmentShader:[
      'uniform vec3 uTop;uniform vec3 uMid;uniform vec3 uBot;varying vec3 vDir;',
      'void main(){',
      '  float h=clamp(vDir.y,-1.0,1.0);',
      '  vec3 col=h>0.12?mix(uMid,uTop,smoothstep(0.12,0.75,h)):mix(uBot,uMid,smoothstep(-0.25,0.12,h));',
      '  float dither=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-0.5)/255.0;',
      '  gl_FragColor=vec4(col+dither,1.0);',
      '}'
    ].join('\n'),
    side:THREE.BackSide,depthWrite:false,fog:false
  });
  S.sky=new THREE.Mesh(new THREE.SphereGeometry(38,20,12),skyMat);
  S.sky.renderOrder=-10;S.sky.frustumCulled=false;S.scene.add(S.sky);
  // 雲：潰れた球の集合を1つのInstancedMeshに。配置はsimplex-noiseでムラ付け
  const cloudGeo=new THREE.SphereGeometry(1,10,7);
  const cloudMat=new THREE.MeshToonMaterial({color:0xdceeff,gradientMap:getGradientMap(),transparent:true,opacity:.92});
  addRimLight(cloudMat,0xffffff,.1);
  const COUNT=S.softwareGL?30:54;
  S.clouds=new THREE.InstancedMesh(cloudGeo,cloudMat,COUNT);
  S.clouds.castShadow=false;S.clouds.receiveShadow=false;S.clouds.frustumCulled=false;
  const dummy=new THREE.Object3D();const rnd=seeded(777);
  for(let i=0;i<COUNT;i++){
    const cloudIdx=Math.floor(i/6),j=i%6;
    const cx=-16+cloudIdx*4.1+(S.noise2D?S.noise2D(cloudIdx*1.7,3.3)*2.2:0);
    const cy=6.4+(cloudIdx%3)*1.5+(S.noise2D?S.noise2D(cloudIdx*.9,8.1)*.9:0);
    dummy.position.set(cx+(j-2.5)*.85+(rnd()-.5)*.4,cy+Math.sin(j*1.3)*.22,-15-(cloudIdx%4)*2.4);
    dummy.scale.set(1.5-j*.13,.62,.9);
    dummy.rotation.set(0,rnd()*.6,0);
    dummy.updateMatrix();S.clouds.setMatrixAt(i,dummy.matrix);
  }
  S.clouds.instanceMatrix.needsUpdate=true;
  S.scene.add(S.clouds);
}
function applySkyPalette(def){
  if(S.sky){
    S.sky.material.uniforms.uTop.value.setHex(def.skyTop);
    S.sky.material.uniforms.uMid.value.setHex(def.skyMid);
    S.sky.material.uniforms.uBot.value.setHex(def.skyBot);
  }
  if(S.clouds){S.clouds.material.color.setHex(def.cloud);S.clouds.material.opacity=def.cloudO}
}
function seeded(seed){let s=seed;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}}
/* 草の葉ブレード：先細り＋前方へ曲がり、根元が暗く先が明るい頂点カラー */
function bladeGeo(w=.085,h=.38){
  const geo=new S.THREE.PlaneGeometry(w,h,1,3);
  geo.translate(0,h/2,0);
  const pos=geo.attributes.position,colors=new Float32Array(pos.count*3);
  for(let i=0;i<pos.count;i++){
    const t=pos.getY(i)/h;
    pos.setX(i,pos.getX(i)*(1-t*.88));
    pos.setZ(i,t*t*h*.42);
    const c=.52+t*.62;
    colors[i*3]=c*.82;colors[i*3+1]=c;colors[i*3+2]=c*.78;
  }
  geo.setAttribute('color',new S.THREE.BufferAttribute(colors,3));
  geo.computeVertexNormals();
  return geo;
}
function buildEnvironment(key,force=false){
  if(!S.ready&&!S.scene)return;
  if(!force&&S.envKey===key&&S.envGroup)return;
  const def=ENV_DEF[key]||ENV_DEF.meadow;
  if(S.envGroup){S.envGroup.userData.disposeMaterials=false;disposeObject(S.envGroup)}
  S.envKey=key;S.stats.envBuilds++;
  S.scene.background=null;
  S.scene.fog=new S.THREE.Fog(def.fog,14,34);
  applySkyPalette(def);
  const hemi=S.scene.getObjectByName('mr-hemi');if(hemi)hemi.color.setHex(def.hemi);
  const sun=S.scene.getObjectByName('mr-sun');if(sun)sun.color.setHex(def.sun);
  const rim=S.scene.getObjectByName('mr-rim');if(rim)rim.color.setHex(def.accent);
  const env=new S.THREE.Group();env.name='mr-env-'+key;env.userData={wings:[],flames:[]};S.envGroup=env;S.scene.add(env);
  const ground=cyl(env,def.ground,9,9,.18,0,-.12,-1,{seg:40,tex:'speckle'});ground.castShadow=false;
  const disc=cyl(env,def.disc,4.65,4.85,.24,0,-.02,-.1,{seg:48,tex:'arena'});disc.castShadow=false;
  torus(env,def.trim,4.68,.055,0,.11,-.1,{rx:Math.PI/2,emissive:def.trim,ei:.18}).castShadow=false;
  torus(env,def.accent,3.55,.025,0,.115,-.1,{rx:Math.PI/2,emissive:def.accent,ei:.32,opacity:.82}).castShadow=false;
  /* 中央エンブレム＋四方の松明台（炎はenv.flamesでアニメ） */
  const emblem=starMesh(env,def.trim,0,.16,-.1,1.15,{emissive:def.trim,ei:.3});
  emblem.rotation.x=-Math.PI/2;emblem.scale.set(1.15,1.15,.35);
  [[-4.15,-2.6],[4.15,-2.6],[-4.35,1.9],[4.35,1.9]].forEach(p=>{
    cyl(env,0x4a3a28,.09,.13,.95,p[0],.48,p[1],{seg:10,tex:'wood'});
    cyl(env,def.trim,.17,.11,.18,p[0],1.02,p[1],{seg:12,emissive:def.trim,ei:.2});
    flame(env,p[0],1.08,p[1],.62,def.accent===0x7ee2a0?0xffa63d:def.accent);
  });
  // 対峙位置の小さな台座リング（判定物として読みやすくする）
  [[-2.05,-1.2],[1.95,1.05]].forEach(p=>{
    cyl(env,def.ground,1.02,1.12,.1,p[0],.05,p[1],{seg:32,rough:.9}).castShadow=false;
    torus(env,def.trim,1.02,.028,p[0],.105,p[1],{rx:Math.PI/2,emissive:def.trim,ei:.22,metal:.3,rough:.35}).castShadow=false;
  });
  const rnd=seeded(key.split('').reduce((a,c)=>a+c.charCodeAt(0)*97,12345));
  // 星／塵の点群
  const starGeo=new S.THREE.BufferGeometry();const pos=[];
  for(let i=0;i<150;i++){const a=rnd()*Math.PI*2,r=8+rnd()*10;pos.push(Math.cos(a)*r,2.2+rnd()*7,-5-Math.abs(Math.sin(a))*8)}
  starGeo.setAttribute('position',new S.THREE.Float32BufferAttribute(pos,3));
  const stars=new S.THREE.Points(starGeo,new S.THREE.PointsMaterial({color:0xffffff,size:.055,transparent:true,opacity:.82}));
  env.add(stars);
  const backZ=-5.2;
  if(key==='cave'||key==='mountain'){
    for(let i=0;i<11;i++){
      const x=-7+i*1.4+(rnd()-.5)*.5,h=2.2+rnd()*2.8;
      rockMesh(env,i%2?0x3a3548:0x4a4258,.95+rnd()*.45,x,h/2-.25,backZ-rnd()*1.4,
        {seed:i+3,sy:h/1.7,sx:.95,sz:.8});
      if(key==='mountain')cone(env,0xe8f2fc,.34,.6,x,h+.12,backZ-.6,{flat:true,opacity:.95});
      if(key==='cave'&&i%3===0){
        octa(env,0x8fd8ff,.18,x+.35,.55,backZ+1.1,{sy:1.8,emissive:0x38b6ff,ei:.55});
        octa(env,0x5ab8e8,.12,x+.58,.38,backZ+1.2,{sy:1.6,rz:.4,emissive:0x38b6ff,ei:.45});
      }
    }
    for(let i=0;i<8;i++)cone(env,0x2c2838,.28,1.1,-6+i*1.7,4.7,backZ+.4,{rx:Math.PI,flat:true,rough:.95});
  }else if(key==='water'){
    for(let i=0;i<9;i++){
      const x=-6.4+i*1.6;
      cyl(env,0x9fdcff,.09,.13,2.5+((i%3)*.35),x,1.25,backZ,{metal:.15,rough:.3,emissive:0x176b8f,ei:.18});
      sph(env,0x38b6ff,.17,x,2.65+((i%3)*.35),backZ,1,1,1,{emissive:0x38b6ff,ei:.55,rough:.25});
    }
    torus(env,0x38b6ff,3.1,.045,0,.16,-.1,{rx:Math.PI/2,emissive:0x38b6ff,ei:.4,opacity:.75});
  }else if(key==='electric'){
    for(let i=0;i<7;i++){
      const x=-6+i*2;
      box(env,0x241e33,.32,3.1,.32,x,1.55,backZ,{metal:.35,rough:.42});
      bolt(env,0xffee44,x,3.45,backZ+.22,.78,{ei:.75});
    }
  }else if(key==='ghost'){
    for(let i=0;i<8;i++){
      const x=-6.3+i*1.8;
      box(env,0x2c1c4d,.55,2.5+(i%3)*.55,.55,x,1.25,backZ,{flat:true,rough:.9});
      cone(env,0x4a2c7a,.48,.85,x,2.85+(i%3)*.55,backZ,{flat:true,emissive:0x6622aa,ei:.18});
      sph(env,0xa78bfa,.11,x,1.65,backZ+.34,1,1,1,{emissive:0x8b5cf6,ei:.8});
    }
  }else if(key==='fire'){
    for(let i=0;i<10;i++){
      const x=-6.5+i*1.45,h=1.8+rnd()*2.4;
      rockMesh(env,i%2?0x4a1c10:0x66220f,.85,x,h/2-.2,backZ-rnd(),{seed:i+11,sy:h/1.55,sx:.95,sz:.8});
      box(env,0xff6a00,.07,h*.55,.05,x+.3,h*.45,backZ+.55,{rz:.3,emissive:0xff4400,ei:.9});
      if(i%2===0)flame(env,x,h+.25,backZ+.25,.72,0xff6a00);
    }
    torus(env,0xff6a00,3.15,.04,0,.16,-.1,{rx:Math.PI/2,emissive:0xff4400,ei:.55,opacity:.8});
  }else if(key==='league'||key==='celestial'){
    for(let i=0;i<9;i++){
      const x=-6.4+i*1.6;
      box(env,0xb8a678,.56,.24,.56,x,.12,backZ,{tex:'stone'});
      cyl(env,0xd8c898,.17,.22,3.2,x,1.72,backZ,{seg:14,tex:'plaster'});
      torus(env,0xe8b93c,.21,.04,x,3.18,backZ,{rx:Math.PI/2,emissive:0xb8860b,ei:.3});
      box(env,0xe8b93c,.52,.22,.52,x,3.42,backZ,{emissive:0xb8860b,ei:.16});
      sph(env,0xffd94a,.13,x,3.7,backZ,1,1,1,{emissive:0xffc400,ei:.65});
      if(i<8)box(env,0xc8b088,1.6,.18,.4,x+.8,3.58,backZ,{tex:'stone'});
    }
    torus(env,0xffd94a,2.5,.045,0,3.25,backZ-.4,{emissive:0xffc400,ei:.45,opacity:.85});
    starMesh(env,0xffe27a,0,3.25,backZ-.25,.9,{emissive:0xffcc00,ei:.55});
  }else{
    // 草原／草ジム：丘と木、花
    for(let i=0;i<7;i++){
      const x=-6.6+i*2.2,leafC=i%2?0x2c7a3e:0x357a45,leafD=i%2?0x226633:0x2a6b3a;
      sph(env,key==='grassgym'?0x1d5c32:0x245c33,1.25,x,.25,backZ-.7,1.25,.62,.8,{tex:'speckle'});
      /* 幹は先細りチューブ＋枝、樹冠は大小3クラスター＋実 */
      tube(env,0x5a3a22,[[x,0,backZ+.25],[x+.08,.75,backZ+.22],[x-.05,1.35,backZ+.25]],.17,.09,{tex:'wood'});
      tube(env,0x5a3a22,[[x,1.05,backZ+.24],[x-.42,1.5,backZ+.3]],.07,.03);
      tube(env,0x5a3a22,[[x,1.15,backZ+.24],[x+.45,1.58,backZ+.3]],.07,.03);
      sph(env,leafC,.80,x,1.95,backZ+.25,1,1.05,.9,{tex:'speckle'});
      sph(env,leafD,.56,x-.55,1.62,backZ+.38,1,.95,.9,{tex:'speckle'});
      sph(env,leafC,.52,x+.56,1.70,backZ+.34,1,.95,.9,{tex:'speckle'});
      sph(env,leafD,.44,x+.08,2.48,backZ+.2,1,.9,.85,{tex:'speckle'});
      for(let j=0;j<4;j++)sph(env,j%2?0xffd94a:0xff8a6a,.075,
        x-.5+j*.33,1.72+((j*37)%3)*.3,backZ+.88,1,1,.7,{emissive:0xcc6600,ei:.25,seg:8,seg2:6});
    }
    // 草はInstancedMeshで1ドローコール。密度のムラはsimplex-noise
    const grassCount=420;
    const grassMat=new S.THREE.MeshToonMaterial({
      color:key==='grassgym'?0x3fae57:0x3f9e4d,gradientMap:getGradientMap(),
      vertexColors:true,side:S.THREE.DoubleSide});
    addRimLight(grassMat,0xbfe3ff,.1);
    const grass=new S.THREE.InstancedMesh(bladeGeo(.09,.4),grassMat,grassCount);
    grass.castShadow=false;grass.receiveShadow=false;
    const dummy=new S.THREE.Object3D();let placed=0,guard=0;
    while(placed<grassCount&&guard++<4000){
      const a=rnd()*Math.PI*2,r=3.55+rnd()*3.4;
      const x=Math.cos(a)*r,z=-.1+Math.sin(a)*r*.72;
      const density=S.noise2D?S.noise2D(x*.45+key.length,z*.45):0;
      if(density<-0.25&&rnd()<.75)continue;
      dummy.position.set(x,.08,z);
      dummy.rotation.set((rnd()-.5)*.35,rnd()*Math.PI,(rnd()-.5)*.35);
      const sc=.75+rnd()*.9;dummy.scale.set(sc,sc*(0.8+rnd()*.7),sc);
      dummy.updateMatrix();grass.setMatrixAt(placed++,dummy.matrix);
    }
    grass.count=placed;grass.instanceMatrix.needsUpdate=true;env.add(grass);
    for(let i=0;i<14;i++){
      const a=rnd()*Math.PI*2,r=3.8+rnd()*2.4,x=Math.cos(a)*r,z=-.1+Math.sin(a)*r*.72;
      sph(env,i%2?0xffd94a:0xffa8c8,.07,x,.3,z,1,.8,.7,{emissive:i%2?0xcc9900:0xcc6699,ei:.3});
    }
  }
  env.traverse(o=>{if(o.isMesh&&o.position.z<-3.5)o.castShadow=false});
  const envExclude=new Set();
  (env.userData.flames||[]).forEach(f=>f.traverse(o=>envExclude.add(o)));
  mergeStaticMeshes(env,envExclude,false);
  env.traverse(o=>{if(o.isMesh)o.castShadow=false});
}
/* ---------- アクター／パーティクル／カメラ ---------- */
function actorYaw(side){return side==='e'?.38:-.58}
function makeActor(side,sp){
  const lay=layoutTargets();
  const root=new S.THREE.Group();root.name='actor-'+side;root.position.copy(lay[side]);S.scene.add(root);
  const shadow=new S.THREE.Mesh(new S.THREE.CircleGeometry(.78,28),
    new S.THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.34,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.125;root.add(shadow);
  const model=buildMonster(sp);model.rotation.y=actorYaw(side);root.add(model);
  optimizeMonster(model);
  cloneActorMaterials(model);addOutlines(model);resize();
  const a={side,sp,root,model,shadow,base:lay[side].clone(),yaw:actorYaw(side),action:null,fainted:false,hidden:false,status:null,flashUntil:0,phase:Math.random()*Math.PI*2};
  S.actors[side]=a;return a;
}
function setActor(side,sp,opts={}){
  if(!S.ready||!sp)return null;
  let a=S.actors[side];
  if(a&&a.sp===sp&&!opts.force){
    if(opts.enter)startAction(a,'enter',620);
    return a;
  }
  if(a){a.root.userData.disposeMaterials=true;disposeObject(a.root);S.actors[side]=null}
  a=makeActor(side,sp);
  if(opts.enter!==false)startAction(a,'enter',620);
  return a;
}
function syncMon(m,side){
  if(!S.ready||!m)return;
  buildEnvironment(envKeyForBattle());
  const a=setActor(side,m.sp,{enter:false});
  if(!a)return;
  a.status=m.status||null;
  if(m.hp<=0&&!S.capture.active){a.fainted=true;if(!a.action||a.action.type!=='faint')applyFaintPose(a,1)}
  else if(m.hp>0&&a.fainted&&(!a.action||a.action.type==='faint')){a.fainted=false;a.action=null;resetActorPose(a)}
  resize();
}
function syncFromBattle(force=false){
  if(!S.ready)return;
  buildEnvironment(envKeyForBattle(),force);
  try{
    if(typeof BT!=='undefined'&&BT){
      if(BT.enemy)syncMon(BT.enemy,'e');
      if(BT.player)syncMon(BT.player,'p');
    }
  }catch(e){}
  resize();
}
function resetActorPose(a){
  a.root.position.copy(a.base);a.root.rotation.set(0,0,0);a.root.scale.setScalar(1);
  a.model.rotation.set(0,a.yaw,0);a.model.scale.setScalar(1);a.model.visible=!a.hidden;
  setActorOpacity(a,1);
}
function setActorOpacity(a,v){
  a.model.traverse(o=>{
    if(o.userData.isOutline){o.material.uniforms.uOpacity.value=v;return}
    if(o.isMesh&&o.material){o.material.transparent=v<1||o.userData.baseOpacity<1;o.material.opacity=(o.userData.baseOpacity??1)*v}
  });
  a.shadow.material.opacity=.34*v;
}
function applyFaintPose(a,t){
  const e=easeOut(t);
  a.root.position.copy(a.base);a.root.position.y=-.12*e;
  a.model.rotation.x=-1.18*e;a.model.rotation.y=a.yaw+.25*e;
  a.model.scale.setScalar(1-.14*e);setActorOpacity(a,1-.28*e);
}
function startAction(a,type,dur=550,data={}){
  if(!a)return;
  a.action={type,start:now(),dur,data,spawned:false,impacted:false};
  if(type==='enter'){a.fainted=false;a.hidden=false;a.model.visible=true;setActorOpacity(a,1)}
}
function actorCenter(a){
  const p=a.root.position.clone();p.y+=1.05+(a.model.userData.baseY||0);return p;
}
/* 自前GPUパーティクル：プール方式Points。発生時にattributeを書き換えるだけで、
   位置・重力・フェードは頂点シェーダが解析計算する（CPU毎フレーム更新なし）。 */
function createGpuParticles(capacity){
  const THREE=S.THREE;
  const geo=new THREE.BufferGeometry();
  const pos=new Float32Array(capacity*3),vel=new Float32Array(capacity*3),col=new Float32Array(capacity*3);
  const birth=new Float32Array(capacity).fill(-1e9),life=new Float32Array(capacity).fill(1);
  const size=new Float32Array(capacity),grav=new Float32Array(capacity);
  geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  geo.setAttribute('aVel',new THREE.BufferAttribute(vel,3));
  geo.setAttribute('aColor',new THREE.BufferAttribute(col,3));
  geo.setAttribute('aBirth',new THREE.BufferAttribute(birth,1));
  geo.setAttribute('aLife',new THREE.BufferAttribute(life,1));
  geo.setAttribute('aSize',new THREE.BufferAttribute(size,1));
  geo.setAttribute('aGravity',new THREE.BufferAttribute(grav,1));
  geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(),60);
  const material=new THREE.ShaderMaterial({
    uniforms:{uTime:{value:0},uScale:{value:700}},
    vertexShader:[
      'attribute vec3 aVel;attribute vec3 aColor;attribute float aBirth;attribute float aLife;attribute float aSize;attribute float aGravity;',
      'uniform float uTime;uniform float uScale;',
      'varying vec3 vColor;varying float vAlpha;',
      'void main(){',
      '  float age=uTime-aBirth;',
      '  float k=clamp(age/aLife,0.0,1.0);',
      '  vec3 p=position+aVel*age+vec3(0.0,0.5*aGravity*age*age,0.0);',
      '  vec4 mv=modelViewMatrix*vec4(p,1.0);',
      '  gl_Position=projectionMatrix*mv;',
      '  float alive=step(0.0,age)*step(age,aLife);',
      '  gl_PointSize=alive*aSize*uScale/max(1.0,-mv.z);',
      '  vColor=aColor;vAlpha=alive*(1.0-k)*(0.55+0.45*(1.0-k));',
      '}'
    ].join('\n'),
    fragmentShader:[
      'varying vec3 vColor;varying float vAlpha;',
      'void main(){',
      '  vec2 uv=gl_PointCoord-0.5;',
      '  float d=length(uv)*2.0;',
      '  float a=smoothstep(1.0,0.15,d)*vAlpha;',
      '  if(a<0.01)discard;',
      '  gl_FragColor=vec4(vColor,a);',
      '}'
    ].join('\n'),
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending
  });
  const points=new THREE.Points(geo,material);
  points.frustumCulled=false;points.renderOrder=5;
  return {points,material,geo,capacity,cursor:0,attrs:{pos,vel,col,birth,life,size,grav}};
}
function spawnBurst(pos,colors,n=18,speed=2.4,life=620,size=.075,gravity=-2.2){
  if(!S.ready||!S.gpuParticles)return;
  n=Math.round(n*1.9);size*=1.22; /* FX再構築: 3D属性バースト増量（900プール内） */
  const gp=S.gpuParticles,a=gp.attrs,t=now()/1000;
  const c=new S.THREE.Color();
  for(let i=0;i<n;i++){
    const idx=gp.cursor;gp.cursor=(gp.cursor+1)%gp.capacity;
    const th=Math.random()*Math.PI*2,ph=Math.acos(2*Math.random()-1),sp=speed*(.35+Math.random()*.85);
    a.pos[idx*3]=pos.x;a.pos[idx*3+1]=pos.y;a.pos[idx*3+2]=pos.z;
    a.vel[idx*3]=Math.sin(ph)*Math.cos(th)*sp;
    a.vel[idx*3+1]=Math.abs(Math.cos(ph))*sp*.9+.7;
    a.vel[idx*3+2]=Math.sin(ph)*Math.sin(th)*sp;
    c.setHex(colors[i%colors.length]);
    a.col[idx*3]=c.r;a.col[idx*3+1]=c.g;a.col[idx*3+2]=c.b;
    a.birth[idx]=t;a.life[idx]=(life*(.7+Math.random()*.6))/1000;
    a.size[idx]=size*(0.65+Math.random()*.8)*2.4;
    a.grav[idx]=gravity;
  }
  for(const name of['position','aVel','aColor','aBirth','aLife','aSize','aGravity']){
    gp.geo.attributes[name].needsUpdate=true;
  }
}
function spawnRing(pos,color,radius=1.05,life=520){
  if(!S.ready)return;
  const mesh=new S.THREE.Mesh(new S.THREE.TorusGeometry(radius,.035,8,44),
    new S.THREE.MeshBasicMaterial({color,transparent:true,opacity:.9}));
  mesh.position.copy(pos);mesh.rotation.x=Math.PI/2;S.scene.add(mesh);
  S.rings.push({mesh,start:now(),life});
}
function typeColors(type){
  const raw=(typeof TYPE_FX_COLORS!=='undefined'&&TYPE_FX_COLORS[type])||['#ffffff','#ffd94a'];
  return raw.map(c=>parseInt(c.slice(1),16));
}
function focusCamera(look,dolly=1.15,dur=760){
  S.camFocus={look:look.clone(),dolly,until:now()+dur};
}
function attack(fromSide,moveType,moveId){
  if(!S.ready){ensureReady();return}
  const a=S.actors[fromSide],t=S.actors[fromSide==='p'?'e':'p'];
  if(!a||!t)return;
  S.stats.attacks++;
  const self=SELF_MOVES.has(moveId);
  const melee=MELEE_MOVES.has(moveId)||(!moveId&&['normal','dragon','ghost'].includes(moveType));
  const kind=self?'status':melee?'melee':'ranged';
  startAction(a,kind,kind==='ranged'?680:580,{targetSide:t.side,moveType,moveId});
  const mid=actorCenter(a).lerp(actorCenter(t),kind==='status'?.15:.45);
  focusCamera(mid,kind==='status'?.75:1.25,780);
  if(kind==='status'){
    spawnRing(a.root.position.clone().setY(.18),typeColors(moveType)[0],1.0,620);
    spawnBurst(actorCenter(a),typeColors(moveType),16,1.5,700,.065,1.2);
  }
}
function launchProjectile(a,t,moveType){
  const from=actorCenter(a);from.y+=.18;
  const to=actorCenter(t);
  const cols=typeColors(moveType);
  const group=new S.THREE.Group();group.position.copy(from);S.scene.add(group);
  const core=new S.THREE.Mesh(new S.THREE.SphereGeometry(.17,18,14),
    new S.THREE.MeshBasicMaterial({color:cols[1]||0xffffff}));
  group.add(core);
  const shell=new S.THREE.Mesh(new S.THREE.SphereGeometry(.27,18,14),
    new S.THREE.MeshBasicMaterial({color:cols[0],transparent:true,opacity:.42}));
  group.add(shell);
  for(let i=0;i<5;i++){
    const s=new S.THREE.Mesh(new S.THREE.OctahedronGeometry(.075,0),new S.THREE.MeshBasicMaterial({color:cols[i%cols.length]}));
    const ang=i/5*Math.PI*2;s.position.set(Math.cos(ang)*.3,Math.sin(ang)*.3,0);group.add(s);
  }
  S.projectiles.push({group,from,to,start:now(),dur:330,moveType,hit:false,missed:false});
}
function hit(side){
  if(!S.ready)return;
  const a=S.actors[side];if(!a)return;
  a.flashUntil=now()+260;
  a.model.traverse(o=>{
    if(o.isMesh&&o.material&&o.material.emissive){o.material.emissive.setHex(0xffffff);o.material.emissiveIntensity=.85}
  });
  S.projectiles.forEach(p=>{if(p.to.distanceTo(actorCenter(a))<1.2)p.hit=true});
  if(!a.fainted)startAction(a,'hit',460,{fromSide:side==='p'?'e':'p'});
  spawnBurst(actorCenter(a),[0xffffff,0xffd94a,0xff6a5e],14,2.0,480,.065,-1.6);
  S.shake=Math.max(S.shake,.055);
}
function faint(side){
  if(!S.ready)return;
  const a=S.actors[side];if(!a)return;
  a.fainted=true;startAction(a,'faint',720);
  spawnBurst(actorCenter(a),[0xffffff,0x9db4cc,0xffd94a],18,1.6,760,.06,1.0);
  focusCamera(actorCenter(a),.9,900);
}
function enter(side){
  if(!S.ready){ensureReady().then(()=>enter(side));return}
  syncFromBattle();
  const a=S.actors[side];if(a)startAction(a,'enter',640);
}
function enterBoth(){
  if(!S.ready){ensureReady().then(()=>enterBoth());return}
  syncFromBattle();
  ['e','p'].forEach(side=>{const a=S.actors[side];if(a)startAction(a,'enter',680)});
  const lay=layoutTargets();S.camPos.copy(lay.cam).add(new S.THREE.Vector3(0,1.5,3.4));
  focusCamera(lay.look,.25,900);
}
function recall(side){
  const a=S.actors[side];if(!a||a.fainted)return;
  startAction(a,'recall',680);
  spawnRing(a.root.position.clone().setY(.18),0xffd94a,.95,620);
  spawnBurst(actorCenter(a),[0xffffff,0xffd94a,0x7cc7ff],18,1.5,620,.06,1.4);
}
function flee(){
  const a=S.actors.p;if(!a)return;
  startAction(a,'flee',620);
  spawnBurst(actorCenter(a),[0xffffff,0x9db4cc],12,1.2,520,.055,.4);
}
/* ---------- 捕獲オーブ ---------- */
function makeOrb(){
  const g=new S.THREE.Group();
  const top=new S.THREE.Mesh(new S.THREE.SphereGeometry(.34,24,16,0,Math.PI*2,0,Math.PI/2),
    mat(0x7c3aed,{emissive:0x4c1d95,ei:.35,rim:.3}).clone());
  top.castShadow=true;g.add(top);
  const bottom=new S.THREE.Mesh(new S.THREE.SphereGeometry(.34,24,16,0,Math.PI*2,Math.PI/2,Math.PI/2),
    mat(0xf8fafc,{rim:.22}).clone());
  bottom.castShadow=true;g.add(bottom);
  const band=new S.THREE.Mesh(new S.THREE.TorusGeometry(.34,.045,10,36),
    mat(0xe8b93c,{emissive:0xb8860b,ei:.25,rim:.3}).clone());
  band.rotation.x=Math.PI/2;g.add(band);
  const button=new S.THREE.Mesh(new S.THREE.CylinderGeometry(.11,.11,.07,20),
    mat(0xffffff,{emissive:0xffd94a,ei:.35,rim:.3}).clone());
  button.rotation.x=Math.PI/2;button.position.z=.34;g.add(button);
  g.traverse(o=>{if(o.isMesh&&o.material.isMeshToonMaterial)addRimLight(o.material,o.material.userData.rimColor||0xbfe3ff,o.material.userData.rimStrength ?? .16)});
  g.userData.button=button;
  return g;
}
function startCapture(){
  if(!S.ready){ensureReady();return}
  const e=S.actors.e,p=S.actors.p;if(!e||!p||S.capture.active)return;
  S.stats.captures++;
  if(S.capture.orb)disposeObject(S.capture.orb);
  const orb=makeOrb();S.scene.add(orb);
  const from=actorCenter(p).add(new S.THREE.Vector3(-.4,.45,.7));
  const to=actorCenter(e).add(new S.THREE.Vector3(0,.28,0));
  orb.position.copy(from);
  S.capture={active:true,phase:'throw',started:now(),orb,from,to,shakes:0,shakeAt:0,result:''};
  startAction(e,'capture',560);
  focusCamera(to,.55,2400);
  spawnBurst(from,[0xffffff,0xb78cff,0xffd94a],10,1.1,460,.05,.6);
}
function captureMessage(msg){
  if(!S.capture.active)return;
  const m=String(msg||'');
  if(/\.\.\.[123]\.\.\./.test(m)){
    S.capture.phase='shake';S.capture.shakes++;S.capture.shakeAt=now();
    if(S.capture.orb)S.capture.orb.userData.button.material.emissiveIntensity=1.4;
  }else if(m.includes('つかまえた')){
    S.capture.phase='caught';S.capture.result='caught';S.capture.resultAt=now();
    const pos=S.capture.orb?S.capture.orb.position.clone():actorCenter(S.actors.e);
    spawnBurst(pos,[0xffd94a,0xffffff,0xb78cff,0x7ee2a0],34,2.7,900,.075,-.8);
    spawnRing(pos.clone().setY(.18),0xffd94a,1.25,760);
  }else if(m.includes('ボールから出てしまった')){
    S.capture.phase='escaped';S.capture.result='escaped';S.capture.resultAt=now();
    const e=S.actors.e;
    if(e){e.hidden=false;e.model.visible=true;startAction(e,'enter',520);setActorOpacity(e,1)}
    const pos=S.capture.orb?S.capture.orb.position.clone():actorCenter(e);
    spawnBurst(pos,[0xffffff,0xb78cff,0x9db4cc],24,2.4,680,.07,-1.4);
  }
}
function updateCapture(t){
  const c=S.capture;if(!c.active||!c.orb)return;
  const e=S.actors.e;
  if(c.phase==='throw'){
    const k=clamp((t-c.started)/520,0,1),eased=easeInOut(k);
    c.orb.position.lerpVectors(c.from,c.to,eased);
    c.orb.position.y+=Math.sin(k*Math.PI)*1.05;
    c.orb.rotation.x+=.22;c.orb.rotation.z+=.12;
    if(k>=1){c.phase='absorb';c.absorbAt=t;spawnBurst(c.to,[0xffffff,0xb78cff,0xffd94a],24,2.2,620,.065,.4)}
  }else if(c.phase==='absorb'){
    const k=clamp((t-c.absorbAt)/360,0,1);
    c.orb.position.lerpVectors(c.to,new S.THREE.Vector3(c.to.x,.42,c.to.z),easeOut(k));
    c.orb.rotation.z=Math.sin(k*Math.PI*4)*.18*(1-k);
    if(k>=1&&e){e.hidden=true;e.model.visible=false}
  }else if(c.phase==='shake'){
    const k=clamp((t-c.shakeAt)/560,0,1);
    c.orb.position.y=.42+Math.sin(k*Math.PI)*.08;
    c.orb.rotation.z=Math.sin(k*Math.PI*4)*.42*(1-k*.45);
    c.orb.userData.button.material.emissiveIntensity=1.4-k;
  }else if(c.phase==='caught'){
    const k=clamp((t-c.resultAt)/700,0,1);
    c.orb.position.y=.42+Math.sin(k*Math.PI)*.22;
    c.orb.rotation.y+=.08;
    c.orb.userData.button.material.emissiveIntensity=.5+Math.sin(t*.012)*.45;
    if(k>=1){c.active=false;setTimeout(()=>{if(c.orb){disposeObject(c.orb);c.orb=null}},450)}
  }else if(c.phase==='escaped'){
    const k=clamp((t-c.resultAt)/520,0,1);
    c.orb.position.y=.42+k*.7;c.orb.position.x+=.035;c.orb.rotation.z+=.18;
    setActorOpacity(c.orbGroup||{model:c.orb,shadow:{material:{opacity:0}}},1-k);
    if(k>=1){c.active=false;disposeObject(c.orb);c.orb=null}
  }
}
/* ---------- 進化3D入口 ---------- */
function startEvolution(sp){
  const wrap=el('mr3d-evo-wrap');if(!wrap)return;
  const ov=el('ov-evo');if(ov)ov.classList.add('mr3d-evo-on');
  ensureReady().then(()=>{
    if(!S.ready)return;
    stopEvolution();
    const renderer=new S.THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,S.softwareGL?1:1.75));
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=S.THREE.PCFShadowMap;
    renderer.outputColorSpace=S.THREE.SRGBColorSpace;renderer.toneMapping=S.THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
    wrap.appendChild(renderer.domElement);
    const scene=new S.THREE.Scene();
    const camera=new S.THREE.PerspectiveCamera(42,1,.1,40);camera.position.set(0,2.2,6.4);camera.lookAt(0,1.05,0);
    scene.add(new S.THREE.HemisphereLight(0xfff6d8,0x2a1c4d,1.7));
    const key=new S.THREE.DirectionalLight(0xfff0c8,2.7);key.position.set(-3,6,5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);scene.add(key);
    const rim=new S.THREE.PointLight(0xb78cff,30,16,2);rim.position.set(3,2.5,-3);scene.add(rim);
    const disc=cyl(scene,0x2a2050,1.75,1.9,.18,0,-.05,0,{seg:40,rough:.75});disc.castShadow=false;
    torus(scene,0xffd94a,1.76,.04,0,.05,0,{rx:Math.PI/2,emissive:0xffc400,ei:.55,metal:.35,rough:.3});
    const model=buildMonster(sp);scene.add(model);
    optimizeMonster(model);
    cloneActorMaterials(model);addOutlines(model);
    const particles=[];
    for(let i=0;i<46;i++){
      const p=new S.THREE.Mesh(new S.THREE.OctahedronGeometry(.035+Math.random()*.045,0),
        new S.THREE.MeshBasicMaterial({color:[0xffd94a,0xffffff,0xb78cff][i%3],transparent:true,opacity:.9}));
      const a=Math.random()*Math.PI*2,r=.7+Math.random()*1.5;
      p.position.set(Math.cos(a)*r,Math.random()*2.6,Math.sin(a)*r);scene.add(p);
      particles.push({p,a,r,y:p.position.y,speed:.35+Math.random()*.8});
    }
    S.evo={renderer,scene,camera,model,particles,started:now(),raf:0,last:now()};
    resize();
    const tick=()=>{
      if(!S.evo||S.evo.renderer!==renderer)return;
      const t=now(),dt=Math.min(.05,(t-S.evo.last)/1000);S.evo.last=t;
      const age=(t-S.evo.started)/1000;
      model.rotation.y=Math.sin(age*.75)*.42;
      model.position.y=(model.userData.baseY||0)+Math.sin(age*2.2)*.09;
      const sc=.72+.28*easeBack(clamp(age/1.15,0,1));model.scale.setScalar(sc);
      animateModelParts(model,age,1);
      particles.forEach(o=>{
        o.a+=dt*o.speed;o.y+=dt*.32;if(o.y>3)o.y=0;
        o.p.position.set(Math.cos(o.a)*o.r,o.y,Math.sin(o.a)*o.r);o.p.rotation.y+=dt*3;
      });
      PWStage.draw(S.THREE, renderer, scene, camera, 'rpg');
      S.evo.raf=requestAnimationFrame(tick);
    };
    tick();
  });
}
function stopEvolution(){
  if(!S.evo)return;
  cancelAnimationFrame(S.evo.raf);
  S.evo.scene.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()});
  S.evo.renderer.dispose();
  if(S.evo.renderer.domElement.parentNode)S.evo.renderer.domElement.remove();
  S.evo=null;
  const ov=el('ov-evo');if(ov)ov.classList.remove('mr3d-evo-on');
}
/* ---------- アニメーション更新 ---------- */
function animateModelParts(model,time,energy=1){
  if(!model)return;
  const u=model.userData;
  (u.wings||[]).forEach((w,i)=>{
    const side=w.userData.side||(i===0?-1:1);
    w.rotation.z=side*Math.sin(time*5.2+i)*.13*energy;
    w.rotation.y=-side*.08+Math.sin(time*3.1+i)*.04;
  });
  (u.flames||[]).forEach((f,i)=>{
    const s=1+Math.sin(time*11+i*1.7)*.14;
    f.scale.set(s,1+Math.sin(time*13+i)*.2,s);
    f.rotation.z=Math.sin(time*7+i)*.08;
  });
  if(u.halo){u.halo.rotation.z=Math.sin(time*1.8)*.08;u.halo.position.y=(u.halo.userData.baseY||1.9)+Math.sin(time*2.2)*.035}
}
function idlePose(a,time){
  const m=a.model,u=m.userData,anim=u.anim;
  let y=u.baseY||0,rz=0,ry=a.yaw,sx=1,sy=1;
  if(anim==='anim-bounce'){const k=Math.abs(Math.sin(time*4.4+a.phase));y+=k*.16;sy=1+(k-.5)*.07;sx=1-(k-.5)*.045}
  else if(anim==='anim-float'){y+=.12+Math.sin(time*2.1+a.phase)*.11;rz=Math.sin(time*1.7+a.phase)*.045;ry+=Math.sin(time*1.3+a.phase)*.08}
  else if(anim==='anim-wobble'){rz=Math.sin(time*5+a.phase)*.09;y+=Math.abs(Math.sin(time*5+a.phase))*.035}
  else if(anim==='anim-dance'){y+=Math.abs(Math.sin(time*6.2+a.phase))*.13;rz=Math.sin(time*6.2+a.phase)*.13;ry+=Math.sin(time*3.1+a.phase)*.16}
  else if(anim==='anim-pulse'){const k=1+Math.sin(time*3.4+a.phase)*.045;sx=k;sy=2-k}
  m.position.y=y;m.rotation.set(0,ry,rz);m.scale.set(sx,sy,1);
  animateModelParts(m,time,1);
}
function updateActor(a,t,dt,time){
  if(!a)return;
  if(a.flashUntil&&t>a.flashUntil){
    a.flashUntil=0;
    a.model.traverse(o=>{if(o.isMesh&&o.material&&o.material.emissive){o.material.emissive.setHex(o.userData.baseEmissive||0);o.material.emissiveIntensity=o.userData.baseEmissiveIntensity||0}});
  }
  if(a.hidden){a.model.visible=false;return}
  a.model.visible=true;
  if(a.status&&Math.random()<dt*5){
    const cols=a.status==='burn'?[0xff6a00,0xffb347]:a.status==='poison'?[0xd946ef,0x7c3aed]:a.status==='paralysis'?[0xffee44,0xffffff]:[0x9fd8ff,0xffffff];
    spawnBurst(actorCenter(a),cols,2,.7,560,.045,.9);
  }
  const act=a.action;
  if(!act){
    a.root.position.copy(a.base);a.root.rotation.set(0,0,0);a.root.scale.setScalar(1);
    if(a.fainted)applyFaintPose(a,1);else idlePose(a,time);
    return;
  }
  const k=clamp((t-act.start)/act.dur,0,1);
  a.root.position.copy(a.base);a.root.rotation.set(0,0,0);a.root.scale.setScalar(1);
  idlePose(a,time);
  const target=S.actors[act.data.targetSide];
  if(act.type==='enter'){
    const e=easeBack(k),dir=a.side==='e'?-1:1;
    a.root.position.x+=dir*(1-e)*2.4;a.root.position.z+=(1-e)*(a.side==='e'?-1:1)*.7;
    a.root.position.y+=Math.sin(k*Math.PI)*.42;
    a.model.scale.multiplyScalar(.55+.45*e);setActorOpacity(a,clamp(k*1.6,0,1));
    if(k>.72&&!act.spawned){act.spawned=true;spawnRing(a.root.position.clone().setY(.18),0xffd94a,.95,480);spawnBurst(actorCenter(a),[0xffffff,0xffd94a],12,1.3,500,.055,.8)}
  }else if(act.type==='recall'){
    const e=easeInOut(k);
    a.root.position.y+=e*.75;a.model.scale.multiplyScalar(1-e*.92);a.model.rotation.y+=e*5.2;
    setActorOpacity(a,1-e*.85);
  }else if(act.type==='flee'){
    const e=easeInOut(k);
    a.root.position.x-=e*4.6;a.root.position.z+=e*1.5;a.root.position.y+=Math.sin(k*Math.PI)*.35;
    a.model.rotation.y=a.yaw-e*1.2;setActorOpacity(a,1-e);
  }else if(act.type==='melee'&&target){
    const to=target.base.clone().sub(a.base);to.y=0;
    const dist=to.length();to.normalize();
    let travel=0;
    if(k<.24)travel=-.28*easeOut(k/.24);
    else if(k<.52)travel=lerp(-.28,dist-1.18,easeInOut((k-.24)/.28));
    else if(k<.68)travel=dist-1.18+Math.sin((k-.52)/.16*Math.PI)*.12;
    else travel=lerp(dist-1.18,0,easeInOut((k-.68)/.32));
    a.root.position.add(to.multiplyScalar(travel));
    a.root.position.y+=Math.sin(clamp((k-.2)/.45,0,1)*Math.PI)*.34;
    a.model.rotation.y=Math.atan2(target.base.x-a.base.x,target.base.z-a.base.z);
    a.model.rotation.z+=Math.sin(k*Math.PI)*-.12;
    if(k>.48&&!act.spawned){act.spawned=true;spawnBurst(actorCenter(target),typeColors(act.data.moveType),16,2.2,520,.065,-1.2)}
  }else if(act.type==='ranged'&&target){
    if(k<.26){const e=easeOut(k/.26);a.root.position.y-=e*.1;a.model.scale.y*=1-e*.12;a.model.scale.x*=1+e*.08}
    else{
      if(!act.spawned){act.spawned=true;launchProjectile(a,target,act.data.moveType)}
      const e=easeOut(clamp((k-.26)/.22,0,1));
      a.root.position.y+=Math.sin(clamp((k-.26)/.5,0,1)*Math.PI)*.22;
      a.model.rotation.x=-.18*e*(1-k);
    }
    a.model.rotation.y=Math.atan2(target.base.x-a.base.x,target.base.z-a.base.z);
  }else if(act.type==='status'){
    const e=Math.sin(k*Math.PI);
    a.root.position.y+=e*.38;a.model.rotation.y+=easeInOut(k)*Math.PI*2;
    a.model.scale.multiplyScalar(1+e*.08);
  }else if(act.type==='hit'){
    const from=S.actors[act.data.fromSide];
    const dir=from?a.base.clone().sub(from.base).setY(0).normalize():new S.THREE.Vector3(a.side==='e'?-1:1,0,0);
    const e=Math.sin(k*Math.PI);
    a.root.position.add(dir.multiplyScalar(e*.42));
    a.root.position.y+=e*.12;
    a.model.scale.x*=1+e*.16;a.model.scale.y*=1-e*.2;
    a.model.rotation.z+=e*(a.side==='e'?.16:-.16);
  }else if(act.type==='capture'){
    const e=easeInOut(clamp((k-.18)/.82,0,1));
    a.root.position.y+=e*.55;a.model.rotation.y+=e*7.5;
    a.model.scale.multiplyScalar(1-e*.94);setActorOpacity(a,1-e*.92);
  }else if(act.type==='faint'){
    applyFaintPose(a,k);
  }
  if(k>=1){
    const done=act.type;a.action=null;
    if(done==='recall'||done==='flee'){a.hidden=true;a.model.visible=false}
    else if(done==='capture'){a.hidden=true;a.model.visible=false}
    else if(done==='faint'){a.fainted=true;applyFaintPose(a,1)}
    else{resetActorPose(a);if(a.fainted)applyFaintPose(a,1)}
  }
}
function updateParticles(t,dt){
  if(S.gpuParticles)S.gpuParticles.material.uniforms.uTime.value=t/1000;
  if(S.clouds)S.clouds.position.x=Math.sin(S.elapsed*.03)*.8;
  if(S.envGroup&&(S.envGroup.userData.flames||[]).length)animateModelParts(S.envGroup,S.elapsed,1);
  for(let i=S.rings.length-1;i>=0;i--){
    const r=S.rings[i],k=(t-r.start)/r.life;
    if(k>=1){disposeObject(r.mesh);S.rings.splice(i,1);continue}
    const s=.45+easeOut(k)*1.25;r.mesh.scale.set(s,s,s);r.mesh.material.opacity=.9*(1-k);
  }
  for(let i=S.projectiles.length-1;i>=0;i--){
    const p=S.projectiles[i],k=clamp((t-p.start)/p.dur,0,1);
    const pos=p.from.clone().lerp(p.to,easeInOut(k));
    pos.y+=Math.sin(k*Math.PI)*.55;
    if(k>=1&&!p.hit){
      const extra=clamp((t-p.start-p.dur)/260,0,1);
      const dir=p.to.clone().sub(p.from).setY(0).normalize();
      pos.add(dir.multiplyScalar(extra*1.5));pos.y+=extra*.45;
      p.group.traverse(o=>{if(o.material){o.material.transparent=true;o.material.opacity=1-extra}});
      if(extra>=1){disposeObject(p.group);S.projectiles.splice(i,1);continue}
    }
    p.group.position.copy(pos);p.group.rotation.y+=dt*9;p.group.rotation.z+=dt*6;
    if(Math.random()<.85)spawnBurst(pos,typeColors(p.moveType),1,.25,360,.045,.2);
    if(k>=1&&p.hit){
      spawnBurst(p.to,typeColors(p.moveType),22,2.6,620,.07,-1.2);
      spawnRing(p.to.clone().setY(.18),typeColors(p.moveType)[0],1.05,520);
      disposeObject(p.group);S.projectiles.splice(i,1);
    }
  }
}
function updateCamera(t,dt){
  const lay=layoutTargets();
  let desiredPos=lay.cam.clone(),desiredLook=lay.look.clone();
  if(S.camFocus&&t<S.camFocus.until){
    desiredLook=S.camFocus.look.clone();
    desiredPos=lay.cam.clone();
    desiredPos.x+=desiredLook.x*.1;
    desiredPos.y+=.18;
    desiredPos.z-=S.camFocus.dolly;
  }else S.camFocus=null;
  const posK=1-Math.pow(.0015,dt),lookK=1-Math.pow(.0008,dt);
  S.camPos.lerp(desiredPos,posK);S.camLook.lerp(desiredLook,lookK);
  S.camera.position.copy(S.camPos);
  if(S.shake>.001){
    S.camera.position.x+=(Math.random()-.5)*S.shake;
    S.camera.position.y+=(Math.random()-.5)*S.shake;
    S.shake*=Math.pow(.001,dt);
  }
  S.camera.lookAt(S.camLook);
}
function startLoop(){
  if(!S.ready||S.raf)return;
  S.last=now();
  const tick=()=>{
    S.raf=requestAnimationFrame(tick);
    const t=now();let dt=Math.min(.05,(t-S.last)/1000);S.last=t;
    if(typeof curScreen!=='undefined'&&curScreen!=='sc-battle'){stopLoop();return}
    const frozen=t<S.freezeUntil;
    const scale=frozen?0:(t<S.slowUntil?.38:1);
    const adt=dt*scale;
    S.elapsed+=adt;
    updateActor(S.actors.e,t,adt,S.elapsed);
    updateActor(S.actors.p,t,adt,S.elapsed+.7);
    updateCapture(t);
    updateParticles(t,dt);
    updateCamera(t,dt);
    PWStage.draw(S.THREE, S.renderer, S.scene, S.camera, 'rpg');
    S.stats.frames++;
    S.stats.drawCalls=S.renderer.info.render.calls;
    S.stats.triangles=S.renderer.info.render.triangles;
  };
  S.raf=requestAnimationFrame(tick);
}
function stopLoop(){
  if(S.raf)cancelAnimationFrame(S.raf);
  S.raf=0;
}
/* ============================================================
   フル3D化フェーズ2：フィールド3D
   - Heightfield地形＋頂点カラー＋simplex-noise、InstancedMesh草（風揺れ）
   - 環境プロップは Kenney Nature Kit（CC0）のGLB 34点を
     GLTFLoader（r185 examples/jsm、自己ホスト）で読み込む。
     実測: GLB合計220,332B（base64パック296,714B、1ファイル上限内）、
     ローダー一式164,115B。テクスチャ無し（フラットカラー）のため
     Safari createImageBitmap 黒テクスチャ問題は発生しない
     （r185ローダー自体もSafari<17で回避経路を持つ）。
     meshopt圧縮は不要（無圧縮でも予算内）と判断。
   - 論理グリッド（FLD.tiles/px/py）とエンカウント/トリガーは従来通り。
     連続移動でタイルを跨いだ瞬間に既存 fieldMove() を呼ぶことで
     エンカウント率・出口遷移・ストーリーを一切変えずに3D化する。
   - 衝突は円コライダ＋高さ関数（物理エンジン不採用、調査C方針）
   ============================================================ */
const F={
  renderer:null,scene:null,camera:null,group:null,ready:false,building:false,
  locId:'',fldRef:null,templates:null,templatesLoading:null,propsSource:'',
  fx:5,fy:7,yaw:0,speed:0,walkPhase:0,lastTile:[5,7],graceUntil:0,freeze:false,
  avatar:null,npcs:[],wilds:[],labels:[],grassMat:null,waterMat:null,clouds:null,sky:null,
  camPos:null,camLook:null,raf:0,last:0,elapsed:0,stick:{id:null,ox:0,oy:0,dx:0,dy:0},
  stats:{drawCalls:0,triangles:0,frames:0,builds:0,wildEncounters:0},
  sun:null,hemi:null,exitGlows:[],ripples:[]
};
const TILE=2; // 1タイル=2ワールド単位
function tileToWorld(fx,fy){return{x:(fx-(FIELD_W-1)/2)*TILE,z:(fy-(FIELD_H-1)/2)*TILE}}
function fieldEnvKey(loc){
  if(!loc)return 'meadow';
  if(loc.id==='hanada')return 'water';
  if(loc.id==='kuchiba')return 'electric';
  if(loc.id==='tamamushi'||loc.id==='route3')return 'grassgym';
  if(loc.id==='yamabuki'||loc.id==='haunted')return 'ghost';
  if(loc.id==='glen')return 'fire';
  if(loc.id==='iwayard')return 'cave';
  if(loc.id==='sekiei')return 'league';
  if(loc.id==='lastroad')return 'celestial';
  if(loc.id==='route4')return 'mountain';
  return 'meadow';
}
/* 場所ごとの地形パレット（ENV_DEFの空/霧に合わせる） */
const FIELD_PAL={
  meadow:{grass:[0x618642,0x99a54b,0x375848],path:0xccaa75,flower:0x76954c,floor:0x8a7a5c,rock:0x7a7f8a,water:0x2a9fd8,sand:0xe8d8a8,tree:['tree_default','tree_oak','tree_fat','tree_small'],amp:.16,grassCol:0xbac665},
  grassgym:{grass:[0x2f9e57,0x46c46a,0x257a45],path:0xd8c090,flower:0x3fae62,floor:0x8a7a5c,rock:0x7a8a7a,water:0x2a9fd8,sand:0xe8d8a8,tree:['tree_oak','tree_default','tree_pineRoundA','tree_fat'],amp:.18,grassCol:0x3fbe62},
  water:{grass:[0x3f9e6d,0x57b87a,0x2f7f55],path:0xe0d0a0,flower:0x4cab7a,floor:0x9a8a6c,rock:0x7a8a92,water:0x1a8fd0,sand:0xf0e0b0,tree:['tree_palm','tree_default','tree_small'],amp:.12,grassCol:0x46b37a},
  cave:{grass:[0x4a4460,0x554e72,0x3d3850],path:0x5c5478,flower:0x4a4460,floor:0x4e4868,rock:0x655e82,water:0x1a4a72,sand:0x5c5478,tree:[],amp:.3,grassCol:0x5c5478},
  electric:{grass:[0x4a7a52,0x5a8a5e,0x3d6645],path:0x9aa0b0,flower:0x557f5c,floor:0x6a7080,rock:0x6a7085,water:0x2a7fc8,sand:0xc8c0a8,tree:['tree_cone','tree_small','tree_default_dark'],amp:.1,grassCol:0x5a9e62},
  ghost:{grass:[0x3a5a4a,0x46685a,0x2e4a3d],path:0x6e6690,flower:0x40685a,floor:0x554e78,rock:0x655e8a,water:0x2a3a72,sand:0x7a7298,tree:['tree_default_dark','tree_cone','tree_small'],amp:.2,grassCol:0x4a7a63},
  fire:{grass:[0x7a5638,0x8a6540,0x66452e],path:0xc89868,flower:0x85603e,floor:0x6e4a34,rock:0x8a5a42,water:0xff6a00,sand:0xd8aa78,tree:['tree_default_fall','cactus_tall','tree_small'],amp:.26,grassCol:0xb08a52},
  mountain:{grass:[0x4a7a4d,0x5a8a58,0x3d6642],path:0xb09878,flower:0x527f52,floor:0x7a7264,rock:0x7d828c,water:0x2a9fd8,sand:0xd8c8a0,tree:['tree_pineDefaultA','tree_pineTallA','tree_cone','tree_default_fall'],amp:.34,grassCol:0x528f52},
  celestial:{grass:[0x2e4a6e,0x3a5a82,0x243d5c],path:0x8a90b8,flower:0x35557f,floor:0x4a5278,rock:0x5a648c,water:0x2a6fd0,sand:0xaab2d0,tree:['tree_cone','tree_default_dark','tree_pineTallA'],amp:.2,grassCol:0x3d6e9e},
  league:{grass:[0x3d7a4d,0x4c8a58,0x326642],path:0xd8c898,flower:0x458252,floor:0xb8a888,rock:0x8a8a92,water:0x2a9fd8,sand:0xe8d8a8,tree:['tree_cone','tree_oak','tree_small'],amp:.08,grassCol:0x46a356}
};
/* Kenney Nature Kit（CC0）GLBパックの目録 [名前, オフセット, 長さ] */
const KENNEY_PACK=[
["tree_default",0,6960],["tree_oak",6960,10640],["tree_pineDefaultA",17600,10932],["tree_pineRoundA",28532,10504],["tree_cone",39036,8024],["tree_fat",47060,4264],["tree_small",51324,4916],["tree_palm",56240,9884],["tree_default_fall",66124,12252],["tree_default_dark",78376,6968],["tree_pineTallA",85344,5400],["rock_largeA",90744,5572],["rock_largeC",96316,5280],["rock_smallA",101596,2496],["rock_tallA",104092,8492],["stone_largeA",112584,4944],["plant_bush",117528,3144],["plant_bushSmall",120672,2288],["plant_bushLarge",122960,4596],["flower_redA",127556,5340],["flower_yellowA",132896,5352],["flower_purpleA",138248,5344],["mushroom_red",143592,3920],["mushroom_tanGroup",147512,8536],["sign",156048,4180],["fence_simple",160228,4300],["log",164528,10372],["stump_round",174900,4308],["campfire_stones",179208,12156],["tent_smallOpen",191364,10092],["lily_large",201456,6324],["cactus_tall",207780,6800],["cliff_block_rock",214580,2128],["statue_obelisk",216708,3624]
];
function setFieldStatus(html,show=true){
  const n=el('mr3d-field-status');if(!n)return;
  if(html)n.innerHTML=html;
  n.hidden=!show;
}
/* GLBテンプレート読み込み。失敗時はプロシージャル生成に落とすが、
   無言にはせず console と F.propsSource に残す */
function loadPropTemplates(){
  if(F.templates)return Promise.resolve(F.templates);
  if(F.templatesLoading)return F.templatesLoading;
  F.templatesLoading=(async()=>{
    try{
      const [{GLTFLoader},b64]=await Promise.all([
        import('./lib/three185/examples/jsm/loaders/GLTFLoader.js'),
        fetch('lib/kenney_nature.b64').then(r=>{if(!r.ok)throw new Error('kenney pack fetch '+r.status);return r.text()})
      ]);
      const bin=atob(b64.replace(/\s+/g,''));
      const bytes=new Uint8Array(bin.length);
      for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
      const loader=new GLTFLoader();
      const templates={};
      for(const [name,off,len] of KENNEY_PACK){
        const buf=bytes.buffer.slice(off,off+len);
        const gltf=await loader.parseAsync(buf,'');
        templates[name]=extractTemplate(gltf.scene,name);
      }
      F.templates=templates;F.propsSource='kenney-nature-kit-cc0';
      return templates;
    }catch(err){
      console.warn('[MR3D field] Kenney GLB読み込み失敗、プロシージャル生成で代替:',err);
      F.templates=proceduralTemplates();F.propsSource='procedural-fallback';
      return F.templates;
    }
  })();
  return F.templatesLoading;
}
/* GLBシーン → InstancedMesh用パーツ列（ジオメトリ＋トゥーンマテリアル） */
function extractTemplate(root,name=''){
  const THREE=S.THREE,parts=[];
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    if(!o.isMesh)return;
    const geo=o.geometry.clone();geo.applyMatrix4(o.matrixWorld);
    const src=Array.isArray(o.material)?o.material[0]:o.material;
    let color=src&&src.color?src.color.getHex():0xffffff;
    /* Kenneyの葉色（ミント系パステル）を本作の草地パレットへ寄せる（CC0・改変可）。
       色空間は作業空間（リニア）のまま混ぜる */
    if(src&&src.color){
      const c=src.color.clone();
      if(c.g>c.r*1.25&&c.g>c.b*.95){
        c.lerp(new S.THREE.Color(0x2e8a3d),.72);
        color=c.getHex();
      }
      /* 岩系のパステル色は灰色へ寄せて地形に馴染ませる */
      if(/^(rock|stone|cliff)/.test(name)){
        c.lerp(new S.THREE.Color(0x8a8f9a),.68);
        color=c.getHex();
      }
    }
    parts.push({geo,material:mat(color,{flat:true,rim:.08})});
  });
  return parts;
}
/* GLBが読めない環境向けの代替造形（同じパーツ形式） */
function proceduralTemplates(){
  const THREE=S.THREE,T={};
  const part=(geo,color)=>({geo,material:mat(color,{flat:true,rim:.08})});
  const tree=(leaf,trunk=0x7a4a2a,h=1.1,r=.42)=>{
    const g1=new THREE.CylinderGeometry(.07,.1,.6,7);g1.translate(0,.3,0);
    const g2=new THREE.SphereGeometry(r,10,8);g2.translate(0,h,0);
    return [part(g1,trunk),part(g2,leaf)];
  };
  const pine=(leaf)=>{const g1=new THREE.CylinderGeometry(.06,.09,.5,7);g1.translate(0,.25,0);
    const g2=new THREE.ConeGeometry(.42,1.15,9);g2.translate(0,1.05,0);
    return [part(g1,0x6a4028),part(g2,leaf)]};
  const rock=(color,s=1)=>{const g=new THREE.DodecahedronGeometry(.34*s,0);g.scale(1,.62,.85);g.translate(0,.16*s,0);return [part(g,color)]};
  const bush=(color)=>{const g=new THREE.SphereGeometry(.24,9,7);g.scale(1,.72,1);g.translate(0,.15,0);return [part(g,color)]};
  const flower=(color)=>{const g1=new THREE.CylinderGeometry(.02,.02,.24,5);g1.translate(0,.12,0);
    const g2=new THREE.SphereGeometry(.09,8,6);g2.translate(0,.28,0);
    return [part(g1,0x2f7f42),part(g2,color)]};
  T.tree_default=tree(0x2fae6e);T.tree_oak=tree(0x35a05a,0x6a4028,1.0,.5);
  T.tree_pineDefaultA=pine(0x1f7a4d);T.tree_pineRoundA=pine(0x2a8a57);
  T.tree_cone=pine(0x257a52);T.tree_fat=tree(0x3fbe62,0x7a4a2a,.85,.5);
  T.tree_small=tree(0x46c46a,0x7a4a2a,.8,.3);T.tree_palm=tree(0x2fbe7a,0x9a7a4a,1.25,.45);
  T.tree_default_fall=tree(0xe07a2a);T.tree_default_dark=tree(0x1d5c42);
  T.tree_pineTallA=pine(0x1a6e45);
  T.rock_largeA=rock(0x8a8f9a,1.5);T.rock_largeC=rock(0x7d828c,1.6);
  T.rock_smallA=rock(0x959aa5,.8);T.rock_tallA=rock(0x7d828c,1.9);
  T.stone_largeA=rock(0xa8adb8,1.5);
  T.plant_bush=bush(0x2f9e57);T.plant_bushSmall=bush(0x35a86a);T.plant_bushLarge=bush(0x27854d);
  T.flower_redA=flower(0xe84a5a);T.flower_yellowA=flower(0xffd94a);T.flower_purpleA=flower(0xa86ae0);
  const mush=(c)=>{const g1=new THREE.CylinderGeometry(.05,.07,.14,7);g1.translate(0,.07,0);
    const g2=new THREE.SphereGeometry(.13,9,6,0,Math.PI*2,0,Math.PI/2);g2.translate(0,.13,0);
    return [part(g1,0xf2e8d8),part(g2,c)]};
  T.mushroom_red=mush(0xd83a3a);T.mushroom_tanGroup=mush(0xc8a878);
  {const g1=new THREE.BoxGeometry(.07,.42,.07);g1.translate(0,.21,0);
   const g2=new THREE.BoxGeometry(.34,.2,.05);g2.translate(0,.38,0);
   T.sign=[part(g1,0x7a4a2a),part(g2,0xa87850)];}
  {const g=new THREE.BoxGeometry(1,.3,.06);g.translate(0,.18,0);T.fence_simple=[part(g,0xa87850)];}
  {const g=new THREE.CylinderGeometry(.11,.11,.7,8);g.rotateZ(Math.PI/2);g.translate(0,.11,0);T.log=[part(g,0x8a5a38)];}
  {const g=new THREE.CylinderGeometry(.17,.19,.22,9);g.translate(0,.11,0);T.stump_round=[part(g,0xa87850)];}
  {const g=new THREE.TorusGeometry(.24,.07,7,12);g.rotateX(Math.PI/2);g.translate(0,.05,0);T.campfire_stones=[part(g,0x8a8f9a)];}
  {const g=new THREE.ConeGeometry(.42,.56,4);g.rotateY(Math.PI/4);g.translate(0,.28,0);T.tent_smallOpen=[part(g,0xe08a4a)];}
  {const g=new THREE.CircleGeometry(.16,10);g.rotateX(-Math.PI/2);g.translate(0,.02,0);T.lily_large=[part(g,0x2f9e57)];}
  {const g=new THREE.CapsuleGeometry(.11,.5,4,8);g.translate(0,.38,0);T.cactus_tall=[part(g,0x2f9e6e)];}
  {const g=new THREE.BoxGeometry(1,1,1);g.translate(0,.5,0);T.cliff_block_rock=[part(g,0x6e6878)];}
  {const g=new THREE.CylinderGeometry(.06,.16,.88,4);g.rotateY(Math.PI/4);g.translate(0,.44,0);T.statue_obelisk=[part(g,0x9aa0b0)];}
  return T;
}
/* パーツ列をInstancedMesh群として配置する。transforms: {x,y,z,ry,s,sy} */
function placeInstances(parent,templates,name,transforms,opts={}){
  const parts=templates[name];if(!parts||!transforms.length)return 0;
  const THREE=S.THREE,dummy=new THREE.Object3D();let calls=0;
  parts.forEach(p=>{
    const im=new THREE.InstancedMesh(p.geo,p.material,transforms.length);
    im.castShadow=opts.cast!==false;im.receiveShadow=true;
    im.userData.keepGeo=true;
    const tint=new THREE.Color();
    transforms.forEach((t,i)=>{
      dummy.position.set(t.x,t.y,t.z);
      dummy.rotation.set(t.rx||0,t.ry||0,t.rz||0);
      dummy.scale.set(t.s||1,t.sy||t.s||1,t.s||1);
      dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix);
      /* 個体ごとの色ムラ（決定的ハッシュ）で同じモデルの繰り返し感を消す */
      const h=Math.sin(i*127.1+name.length*311.7)*43758.5453,fr=h-Math.floor(h);
      const v=.86+fr*.26;
      tint.setRGB(v*(0.96+fr*.07),v,v*(1.03-fr*.08));
      im.setColorAt(i,tint);
    });
    im.instanceMatrix.needsUpdate=true;
    if(im.instanceColor)im.instanceColor.needsUpdate=true;
    parent.add(im);calls++;
  });
  return calls;
}
/* ---------- 地形（Heightfield＋頂点カラー＋simplex-noise） ---------- */
function tileTypeAt(x,y){
  if(!FLD||x<0||y<0||x>=FIELD_W||y>=FIELD_H)return null;
  return FLD.tiles[y*FIELD_W+x];
}
function isSolidTile(x,y){
  const t=tileTypeAt(x,y);
  if(t===null)return true;
  return t==='tree'||t==='rock'||t==='npc'||t==='sign'||t==='bldg';
}
/* タイル中心の高さ目標。道・建物・出口は平らに、草地はなだらかに、水は沈める */
function tileHeightBase(x,y,pal){
  const t=tileTypeAt(x,y);
  if(t==='water')return -.42;
  if(t==='path'||t==='bldg'||t==='exitN'||t==='exitS'||t==='sign')return 0;
  if(t==='floor')return .02;
  if(t==='tree'||t==='rock')return .1;
  return .05;
}
function bilinearGrid(fn,fx,fy){
  const x0=Math.floor(fx),y0=Math.floor(fy),tx=fx-x0,ty=fy-y0;
  const a=fn(x0,y0),b=fn(x0+1,y0),c=fn(x0,y0+1),d=fn(x0+1,y0+1);
  return a*(1-tx)*(1-ty)+b*tx*(1-ty)+c*(1-tx)*ty+d*tx*ty;
}
/* 共有高さ関数（地形メッシュ・アバター・NPC・モンスター・プロップ全て同じ面に乗る） */
function fieldHeight(fx,fy,pal){
  const base=bilinearGrid((x,y)=>tileHeightBase(clamp(x,0,FIELD_W-1),clamp(y,0,FIELD_H-1),pal),fx,fy);
  const t=tileTypeAt(Math.round(fx),Math.round(fy));
  const flat=(t==='path'||t==='bldg'||t==='exitN'||t==='exitS'||t==='water'||t==='floor')?.12:1;
  let h=base+S.noise2D(fx*.55+7.3,fy*.55+2.9)*pal.amp*flat
        +S.noise2D(fx*1.7+1.1,fy*1.7+8.4)*pal.amp*.32*flat;
  /* フィールド外周は丘として持ち上げ、出口回廊だけ開ける */
  const outX=Math.max(0,-fx,fx-(FIELD_W-1)),outY=Math.max(0,-fy,fy-(FIELD_H-1));
  const out=Math.max(outX,outY);
  if(out>0){
    const corridor=(fx>3.6&&fx<7.4)?0:1; /* 北/南出口の列 */
    const edge=(outY>=outX)?corridor:1;
    h+=Math.min(out,3.2)*Math.min(out,3.2)*.34*edge
      +S.noise2D(fx*.4+13.7,fy*.4+5.1)*.5*Math.min(out,2);
  }
  return h;
}
function buildTerrain(pal,env){
  const THREE=S.THREE;
  const x0=-3.6,x1=FIELD_W-1+3.6,y0=-3.2,y1=FIELD_H-1+3.2;
  const segX=118,segY=92;
  const geo=new THREE.PlaneGeometry((x1-x0)*TILE,(y1-y0)*TILE,segX,segY);
  geo.rotateX(-Math.PI/2);
  const pos=geo.attributes.position,colors=new Float32Array(pos.count*3);
  const cTmp=new THREE.Color(),cA=new THREE.Color(),cB=new THREE.Color();
  const cx=(FIELD_W-1)/2,cy=(FIELD_H-1)/2;
  /* タイル中心色を先に作り、頂点では双線形補間して市松の硬さを和らげる */
  const tileCol=[];
  for(let ty=0;ty<FIELD_H;ty++)for(let tx=0;tx<FIELD_W;tx++){
    const t=tileTypeAt(tx,ty),c=new THREE.Color();
    const n2=S.noise2D(tx*.32+11.1,ty*.32+4.4)*.5+.5;
    if(t==='path'||t==='exitN'||t==='exitS')c.setHex(pal.path);
    else if(t==='flower')c.setHex(pal.flower);
    else if(t==='floor')c.setHex(pal.floor);
    else if(t==='rock')c.setHex(pal.rock);
    else if(t==='water')c.setHex(pal.sand);
    else{cA.setHex(pal.grass[0]);cB.setHex(pal.grass[1]);c.copy(cA).lerp(cB,n2)}
    const nearWater=t!=='water'&&[[1,0],[-1,0],[0,1],[0,-1]].some(d=>tileTypeAt(tx+d[0],ty+d[1])==='water');
    if(nearWater)c.lerp(cB.setHex(pal.sand),.55);
    tileCol.push(c);
  }
  const colAt=(tx,ty)=>tileCol[clamp(ty,0,FIELD_H-1)*FIELD_W+clamp(tx,0,FIELD_W-1)];
  for(let i=0;i<pos.count;i++){
    const fx=pos.getX(i)/TILE+cx,fy=pos.getZ(i)/TILE+cy;
    const h=fieldHeight(fx,fy,pal);
    pos.setY(i,h);
    const n=S.noise2D(fx*1.15+3.3,fy*1.15+9.2)*.5+.5;
    const x0=Math.floor(fx),y0=Math.floor(fy);
    let tx=fx-x0,ty=fy-y0;
    tx=tx*tx*(3-2*tx);ty=ty*ty*(3-2*ty);
    cTmp.copy(colAt(x0,y0)).lerp(colAt(x0+1,y0),tx)
      .lerp(cA.copy(colAt(x0,y0+1)).lerp(colAt(x0+1,y0+1),tx),ty);
    /* フィールド外の丘は草色へ寄せる */
    const out=Math.max(0,-fx,fx-(FIELD_W-1),-fy,fy-(FIELD_H-1));
    if(out>0)cTmp.lerp(cB.setHex(pal.grass[0]),Math.min(.75,out*.45));
    // Patches of moss and leaf litter are baked into the mesh. The soft
    // contact at tree roots survives the dynamic-shadow fallback.
    let shade=.9+n*.18+clamp(h,-.4,1.2)*.05;
    if(['meadow','grassgym','league','mountain'].includes(env)){
      const sx=Math.round(fx),sy=Math.round(fy);
      const underTree=tileTypeAt(sx,sy)==='tree';
      const cover=underTree?Math.max(0,1-((fx-sx+.1)**2+(fy-sy+.08)**2)*3.2):0;
      shade*=(1+.16*S.noise2D(fx*3,fy*3)+.10*S.noise2D(fx*8,fy*8))*(1-.63*cover);
    }
    colors[i*3]=cTmp.r*shade;colors[i*3+1]=cTmp.g*shade;colors[i*3+2]=cTmp.b*shade;
  }
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
  geo.computeVertexNormals();
  const detail=procTex('speckle').clone();
  detail.repeat.set(34,26);detail.needsUpdate=true;
  const material=new THREE.MeshToonMaterial({vertexColors:true,map:detail,gradientMap:getGradientMap()});
  material.userData.fieldOwn=true;
  const mesh=new THREE.Mesh(geo,material);
  mesh.receiveShadow=true;
  const c=tileToWorld(cx,cy);
  mesh.position.set(c.x,0,c.z);
  /* PlaneGeometryの中心ずれを補正（タイル座標系の中心に合わせる） */
  mesh.position.x+=((x0+x1)/2-cx)*TILE;
  mesh.position.z+=((y0+y1)/2-cy)*TILE;
  return mesh;
}
function buildWater(pal,env){
  const THREE=S.THREE;
  const tiles=[];
  for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++)
    if(tileTypeAt(x,y)==='water')tiles.push([x,y]);
  if(!tiles.length)return null;
  const xs=tiles.map(t=>t[0]),ys=tiles.map(t=>t[1]);
  const minX=Math.min(...xs)-.55,maxX=Math.max(...xs)+.55;
  const minY=Math.min(...ys)-.55,maxY=Math.max(...ys)+.55;
  const w=(maxX-minX)*TILE,d=(maxY-minY)*TILE;
  const geo=new THREE.PlaneGeometry(w,d,Math.max(8,w*2|0),Math.max(8,d*2|0));
  geo.rotateX(-Math.PI/2);
  const isLava=env==='fire';
  const wtex=procTex('scales').clone();wtex.repeat.set(6,6);wtex.needsUpdate=true;
  const material=new THREE.MeshToonMaterial({
    color:isLava?0xff5a00:pal.water,transparent:true,opacity:isLava?.92:.78,map:wtex,
    gradientMap:getGradientMap(),emissive:isLava?0xcc3300:0x0a3a5c,emissiveIntensity:isLava?.9:.35});
  material.userData.fieldOwn=true;
  material.onBeforeCompile=sh=>{
    sh.uniforms.uTime={value:0};F.waterMat=sh;
    sh.vertexShader='uniform float uTime;\n'+sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed.y+=sin(position.x*1.6+uTime*2.2)*.028+cos(position.z*2.1+uTime*1.7)*.024;');
  };
  const mesh=new THREE.Mesh(geo,material);
  const c=tileToWorld((minX+maxX)/2,(minY+maxY)/2);
  mesh.position.set(c.x,-.16,c.z);
  mesh.receiveShadow=true;
  return mesh;
}
/* 空ドーム＋雲（バトルと同方式、フィールド用に複製） */
function buildFieldSky(env){
  const THREE=S.THREE,def=ENV_DEF[env]||ENV_DEF.meadow;
  /* バトルの夜空パレットをフィールド用に昼へ寄せる（洞窟・夜系はそのまま） */
  const dark=['cave','ghost','celestial'].includes(env);
  const top=new THREE.Color(def.skyTop),mid=new THREE.Color(def.skyMid),bot=new THREE.Color(def.skyBot);
  if(!dark){
    top.lerp(new THREE.Color(0x7ec8f2),.72);
    mid.lerp(new THREE.Color(0xbfe6fa),.62);
    bot.lerp(new THREE.Color(0xffffff),.45);
  }
  F.skyColors={top,mid,bot};
  const skyMat=new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,fog:false,
    uniforms:{top:{value:top},mid:{value:mid},bot:{value:bot}},
    vertexShader:'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying vec3 vP;uniform vec3 top;uniform vec3 mid;uniform vec3 bot;'+
      'void main(){float h=normalize(vP).y;vec3 c=h>0.12?mix(mid,top,smoothstep(0.12,0.75,h)):mix(bot,mid,smoothstep(-0.25,0.12,h));'+
      'gl_FragColor=vec4(c,1.0);}'
  });
  const sky=new THREE.Mesh(new THREE.SphereGeometry(70,24,16),skyMat);
  F.scene.add(sky);F.sky=sky;
  const cloudGeo=new THREE.SphereGeometry(1,10,8);
  const cloudMat=new THREE.MeshToonMaterial({color:def.cloud,gradientMap:getGradientMap(),transparent:true,opacity:.92});
  const count=S.softwareGL?26:44;
  const clouds=new THREE.InstancedMesh(cloudGeo,cloudMat,count);
  const dummy=new THREE.Object3D(),rng=seeded(4242);
  for(let i=0;i<count;i++){
    const a=rng()*Math.PI*2,r=26+rng()*30;
    dummy.position.set(Math.cos(a)*r,13+rng()*9,Math.sin(a)*r);
    dummy.scale.set(2.6+rng()*3.4,.75+rng()*.6,1.5+rng()*1.4);
    dummy.rotation.y=rng()*Math.PI;
    dummy.updateMatrix();clouds.setMatrixAt(i,dummy.matrix);
  }
  clouds.instanceMatrix.needsUpdate=true;
  F.scene.add(clouds);F.clouds=clouds;
  /* 星（夜系の場所だけ） */
  if(['ghost','celestial','cave'].includes(env)){
    const starGeo=new THREE.BufferGeometry(),sp=[];
    const srng=seeded(777);
    for(let i=0;i<260;i++){
      const a=srng()*Math.PI*2,e=.18+srng()*1.25,r=64;
      sp.push(Math.cos(a)*Math.cos(e)*r,Math.sin(e)*r,Math.sin(a)*Math.cos(e)*r);
    }
    starGeo.setAttribute('position',new THREE.Float32BufferAttribute(sp,3));
    const stars=new THREE.Points(starGeo,new THREE.PointsMaterial({color:0xfff2c8,size:.32,fog:false,transparent:true,opacity:.9}));
    F.scene.add(stars);
  }
}
/* InstancedMesh草（風揺れシェーダー注入） */
function buildGrass(pal,env,rng){
  const THREE=S.THREE;
  if(env==='cave')return null;
  const blade=bladeGeo(.085,.4);
  const material=new THREE.MeshToonMaterial({color:0xffffff,gradientMap:getGradientMap(),
    vertexColors:true,side:THREE.DoubleSide});
  material.userData.fieldOwn=true;
  material.onBeforeCompile=sh=>{
    sh.uniforms.uTime={value:0};F.grassMat=sh;
    sh.vertexShader='uniform float uTime;\n'+sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
         vec4 ipos=instanceMatrix*vec4(0.0,0.0,0.0,1.0);
         float sway=sin(uTime*2.4+ipos.x*.85+ipos.z*1.15)*.09+sin(uTime*3.7+ipos.x*1.9)*.035;
         transformed.x+=sway*position.y*1.9;
         transformed.z+=sway*.55*position.y*1.9;
       #endif`);
  };
  const perTile=S.softwareGL?42:88;
  const spots=[];
  for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++){
    const t=tileTypeAt(x,y);
    if(t!=='grass'&&t!=='flower'&&t!=='tree')continue;
    const n=t==='flower'?perTile*.55:perTile;
    for(let i=0;i<n;i++){
      const fx=x+(rng()-.5)*.94,fy=y+(rng()-.5)*.94;
      spots.push([fx,fy]);
    }
  }
  if(!spots.length)return null;
  const im=new THREE.InstancedMesh(blade,material,spots.length);
  const dummy=new THREE.Object3D(),col=new THREE.Color();
  spots.forEach(([fx,fy],i)=>{
    const w=tileToWorld(fx,fy);
    dummy.position.set(w.x,fieldHeight(fx,fy,pal)-.02,w.z);
    dummy.rotation.set((rng()-.5)*.24,rng()*Math.PI*2,(rng()-.5)*.24);
    const s=.75+rng()*.85;
    dummy.scale.set(s,s*(.85+rng()*.6),s);
    dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix);
    col.setHex(pal.grassCol).offsetHSL((rng()-.5)*.03,0,(rng()-.5)*.09);
    im.setColorAt(i,col);
  });
  im.instanceMatrix.needsUpdate=true;
  if(im.instanceColor)im.instanceColor.needsUpdate=true;
  im.receiveShadow=true;
  return im;
}
/* ラベルスプライト（NPC名・建物名・出口先） */
function makeLabel(text,opts={}){
  const THREE=S.THREE;
  const fs=44,pad=18;
  const cv=document.createElement('canvas');const ctx=cv.getContext('2d');
  ctx.font=`900 ${fs}px "Hiragino Maru Gothic ProN","Yu Gothic",sans-serif`;
  const tw=Math.ceil(ctx.measureText(text).width);
  cv.width=tw+pad*2;cv.height=fs+pad*1.5;
  const c2=cv.getContext('2d');
  c2.fillStyle=opts.bg||'rgba(251,243,221,.94)';
  c2.strokeStyle=opts.border||'#c8960c';c2.lineWidth=5;
  const r=22;
  c2.beginPath();c2.roundRect(3,3,cv.width-6,cv.height-6,r);c2.fill();c2.stroke();
  c2.font=`900 ${fs}px "Hiragino Maru Gothic ProN","Yu Gothic",sans-serif`;
  c2.fillStyle=opts.fg||'#4a2f14';c2.textAlign='center';c2.textBaseline='middle';
  c2.fillText(text,cv.width/2,cv.height/2+2);
  const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
  const h=opts.h||.42;
  sp.scale.set(h*cv.width/cv.height,h,1);
  sp.renderOrder=20;
  return sp;
}
/* 頂点カラー統合: 色違いパーツ群を1メッシュに焼き込んでdraw callを削る */
let vcMat=null;
function vertexColorMaterial(){
  if(vcMat)return vcMat;
  /* DoubleSide: 鏡像スケール（左翼等）を焼き込んだジオメトリの面落ち防止 */
  vcMat=new S.THREE.MeshToonMaterial({vertexColors:true,gradientMap:getGradientMap(),side:S.THREE.DoubleSide});
  addRimLight(vcMat,0xbfe3ff,.14);
  return vcMat;
}
function mergeVertexColored(root,exclude){
  const THREE=S.THREE;
  root.updateMatrixWorld(true);
  const inv=new THREE.Matrix4().copy(root.matrixWorld).invert();
  const items=[];
  root.traverse(o=>{
    if(!o.isMesh||o.isInstancedMesh||o.userData.isOutline||o.userData.keepSep)return;
    if(exclude&&exclude.has(o))return;
    items.push(o);
  });
  if(items.length<2)return null;
  let total=0;
  const parts=items.map(o=>{
    const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
    const mm=new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld);
    g.applyMatrix4(mm);flipWindingIfMirrored(g,mm);
    const n=g.attributes.position.count;total+=n;
    const col=o.material&&o.material.color?o.material.color:new THREE.Color(0xffffff);
    const colors=new Float32Array(n*3);
    for(let i=0;i<n;i++){colors[i*3]=col.r;colors[i*3+1]=col.g;colors[i*3+2]=col.b}
    return{g,colors,n};
  });
  const pos=new Float32Array(total*3),nor=new Float32Array(total*3),colA=new Float32Array(total*3);
  let off=0;
  parts.forEach(({g,colors,n})=>{
    pos.set(g.attributes.position.array,off*3);
    if(g.attributes.normal)nor.set(g.attributes.normal.array,off*3);
    colA.set(colors,off*3);off+=n;g.dispose();
  });
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  geo.setAttribute('normal',new THREE.BufferAttribute(nor,3));
  geo.setAttribute('color',new THREE.BufferAttribute(colA,3));
  const mesh=new THREE.Mesh(geo,vertexColorMaterial());
  mesh.castShadow=true;mesh.receiveShadow=true;
  items.forEach(o=>{if(o.parent)o.parent.remove(o)});
  root.add(mesh);
  return mesh;
}
/* ---------- ちびキャラ造形（アバター/NPC共通） ---------- */
function buildChibi(opts={}){
  const THREE=S.THREE;
  const skin=opts.skin??0xffd9b0,hair=opts.hair??0x4a2f1d,top=opts.top??0x2a9db8,
        bottom=opts.bottom??0x3a4a72,cap=opts.cap,cloak=opts.cloak;
  const g=new THREE.Group();
  const body=new THREE.Group();g.add(body);
  const style=opts.hairStyle??0;
  /* 胴：ラテで丸みのあるジャケット＋襟＋前立て＋ポケット */
  const torsoPts=[[.02,.36],[.24,.38],[.305,.52],[.31,.68],[.26,.84],[.15,.93],[.02,.95]]
    .map(p=>new THREE.Vector2(p[0],p[1]));
  const torso=add(body,new THREE.LatheGeometry(torsoPts,18),mat(top,{tex:'speckle'}));
  torso.scale.z=.84;
  if(cloak!==undefined){
    cone(body,cloak,.42,.98,0,.52,-.04,{seg:16,tex:'speckle'});
    torus(body,0xffd94a,.16,.035,0,.9,.1,{rx:1.15,emissive:0xb8860b,ei:.35});
    gem(body,0xb78cff,0,.84,.27,.75);
  }
  cyl(body,0xffffff,.17,.21,.13,0,.9,0,{seg:14});           /* 襟 */
  box(body,0xffffff,.07,.42,.035,0,.64,.255);                 /* 前立て */
  [-1,1].forEach(s=>box(body,top,.13,.11,.04,s*.17,.52,.235,{rz:s*.06})); /* ポケット */
  cyl(body,0x6a4028,.275,.29,.11,0,.44,0,{seg:16,tex:'wood'}); /* ベルト */
  box(body,0xffd94a,.11,.085,.04,0,.44,.275,{emissive:0xb8860b,ei:.3}); /* バックル */
  if(opts.scarf!==undefined){
    torus(body,opts.scarf,.2,.075,0,.94,0,{rx:Math.PI/2.15});
    box(body,opts.scarf,.15,.34,.05,.16,.72,-.24,{rz:.14});
    box(body,0xffffff,.15,.06,.055,.185,.58,-.24,{rz:.14});
  }
  cyl(body,skin,.09,.1,.14,0,.98,0,{seg:10});                 /* 首 */
  const head=sph(body,skin,.34,0,1.2,0,1,.97,.95,{seg:22,seg2:16});
  [-1,1].forEach(s=>sph(body,skin,.075,s*.335,1.18,0,.55,1,.8)); /* 耳 */
  /* 髪：後頭部＋前髪の房＋サイドロック。styleでNPCの個体差 */
  sph(body,hair,.36,0,1.3,-.055,1,.84,.97,{tex:'fur',seg:20,seg2:14});
  for(let i=-2;i<=2;i++)
    cone(body,hair,.105,.3,i*.125,1.42-Math.abs(i)*.028,.24,{rx:.55,rz:i*.22,flat:true});
  [-1,1].forEach(s=>{
    tube(body,hair,[[s*.31,1.38,.05],[s*.37,1.12,.08],[s*.34,.92,.05]],.085,.045,{tex:'fur'});
    if(style===1)sph(body,hair,.14,s*.38,1.52,-.02,1,1,1);            /* お団子 */
    if(style===2)tube(body,hair,[[s*.2,1.5,-.22],[s*.3,1.14,-.34],[s*.26,.8,-.3]],.09,.05); /* ロング */
  });
  if(style===3)tuftHair(body,hair);
  function tuftHair(b,color){[-1,0,1].forEach(i=>
    cone(b,color,.08,.34,i*.12,1.62,-.02,{rz:i*.5,rx:-.3,flat:true}))}
  if(cap!==undefined){
    sph(body,cap,.365,0,1.4,-.01,1,.6,1,{seg:20,seg2:12});
    cyl(body,cap,.31,.34,.045,0,1.36,.36,{seg:18,sz:.78});   /* つば */
    sph(body,0xffffff,.05,0,1.6,0,1,.7,1);                    /* 天ボタン */
    cyl(body,0xffffff,.085,.085,.03,0,1.44,.345,{rx:1.25,seg:14}); /* ロゴ円盤 */
    sph(body,cap,.045,0,1.44,.365,1,1,.5);
  }
  /* 顔（+Z向き）：虹彩・瞳孔・ハイライト・眉・鼻・頬 */
  [-1,1].forEach(s=>{
    sph(body,0x5a3a22,.052,s*.125,1.2,.305,.85,1.3,.5,{seg:14,seg2:10});
    sph(body,0x1a1018,.032,s*.125,1.19,.335,.85,1.3,.45,{seg:10,seg2:8});
    sph(body,0xffffff,.017,s*.125+.018,1.245,.35,1,1,.5,{emissive:0xffffff,ei:.5,seg:8,seg2:6});
    box(body,hair,.1,.022,.03,s*.125,1.315,.31,{rz:s*.12});
    sph(body,0xffb0a0,.062,s*.205,1.09,.265,1,.6,.4,{opacity:.8});
  });
  sph(body,0xe8a888,.028,0,1.13,.33,1.2,.8,.7);
  torus(body,0xb85a4a,.055,.017,0,1.07,.318,{arc:Math.PI,rz:Math.PI});
  const mkLimb=(x,y,len,r,color,sleeve)=>{
    const pivot=new THREE.Group();pivot.position.set(x,y,0);body.add(pivot);
    cyl(pivot,color,r*.8,r,len,0,-len/2,0,{seg:12});
    if(sleeve)cyl(pivot,0xffffff,r*1.06,r*1.1,.09,0,-len+.1,0,{seg:12});
    if(color!==skin)sph(pivot,skin,r*1.02,0,-len,0,1,1.1,1);
    return pivot;
  };
  const armL=mkLimb(-.34,.82,.42,.088,top,true),armR=mkLimb(.34,.82,.42,.088,top,true);
  armL.rotation.z=.16;armR.rotation.z=-.16;
  sph(body,top,.13,-.33,.84,0,1,1,1);sph(body,top,.13,.33,.84,0,1,1,1); /* 肩 */
  const legL=mkLimb(-.15,.42,.4,.108,bottom,false),legR=mkLimb(.15,.42,.4,.108,bottom,false);
  [legL,legR].forEach(leg=>{
    cyl(leg,0xffffff,.1,.105,.1,0,-.36,0,{seg:12});          /* 靴下 */
    sph(leg,0xb44139,.137,0,-.444,.06,.79,.64,1.13,{seg:12,seg2:8});               /* 靴 */
    box(leg,0xffffff,.185,.045,.29,0,-.5,.055);              /* 靴底 */
    sph(leg,0xffffff,.075,0,-.44,.185,1.1,.7,.8);            /* つま先 */
  });
  if(opts.backpack!==undefined){
    const bp=opts.backpack;
    // Curved canvas body, contrasting leather gussets and bedroll.
    sph(body,bp,.31,0,.66,-.34,.90,.98,.64,{seg:14,seg2:10});
    cyl(body,0x6b402b,.094,.094,.62,0,1.02,-.39,{rz:Math.PI/2,seg:12});
    for(const side of [-1,1]){
      tube(body,0x61392a,[[side*.22,.45,.17],[side*.22,.93,.14],[side*.2,.93,-.2],[side*.14,.74,-.53]],.036,.03,{seg:10,radial:5});
      cyl(body,0xe3c683,.10,.10,.044,side*.215,1.02,-.39,{rz:Math.PI/2,seg:12});
      box(body,0x94501f,.05,.31,.024,side*.14,.65,-.54);
      box(body,0xffca60,.067,.044,.032,side*.14,.65,-.555);
    }
    box(body,bp,.46,.17,.26,0,.93,-.36);                     /* フラップ */
    box(body,0xf0c376,.34,.19,.046,0,.60,-.50);                  /* 前ポケット */
    box(body,0x6a4028,.09,.3,.03,0,.82,-.54);                 /* 留め具 */
    sph(body,0xffd94a,.04,0,.72,-.57,1,1,.6,{emissive:0xb8860b,ei:.4});
    tube(body,bp,[[-.14,1.0,-.34],[0,1.12,-.4],[.14,1.0,-.34]],.035,.035); /* 取っ手 */
    cyl(body,0x9fdcff,.055,.055,.2,.27,.62,-.36,{seg:10,opacity:.9}); /* 水筒 */
  }
  g.userData={body,armL,armR,legL,legR,head};
  /* 静的パーツと各手足を頂点カラー統合（17メッシュ→5メッシュ） */
  const limbMeshes=new Set();
  [armL,armR,legL,legR].forEach(p=>p.traverse(o=>limbMeshes.add(o)));
  mergeVertexColored(body,limbMeshes);
  [armL,armR,legL,legR].forEach(p=>mergeVertexColored(p,null));
  g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=false}});
  return g;
}
function poseChibi(chibi,phase,amount){
  const u=chibi.userData;if(!u||!u.armL)return;
  const s=Math.sin(phase)*amount;
  u.armL.rotation.x=s*.85;u.armR.rotation.x=-s*.85;
  u.legL.rotation.x=-s*.95;u.legR.rotation.x=s*.95;
  u.body.position.y=Math.abs(Math.cos(phase))*.07*amount;
  u.body.rotation.z=Math.sin(phase)*.045*amount;
}
/* ---------- 建物（種類で色と看板が変わる） ---------- */
const BLDG_STYLE={
  lab:{wall:0xf2ead8,roof:0x3a6fd8,label:'研究所',icon:'🔬'},
  center:{wall:0xfff2f2,roof:0xe84a6e,label:'回復センター',icon:'✚'},
  mart:{wall:0xfff6e0,roof:0xe88a2a,label:'ショップ',icon:'🛒'},
  gym:{wall:0xe8e2f2,roof:0x7a4fd8,label:'ジム',icon:'🏆'},
  league:{wall:0xf2e8d0,roof:0xc8960c,label:'リーグ',icon:'👑'}
};
function buildBuilding(kind,loc){
  const THREE=S.THREE,st=BLDG_STYLE[kind]||BLDG_STYLE.lab;
  const g=new THREE.Group();
  const keep=m=>{m.userData.keepSep=true;return m};
  /* 石基礎＋漆喰壁＋木組み柱＋軒 */
  keep(box(g,0x9aa0aa,1.86,.3,1.64,0,.15,0,{tex:'stone'}));
  keep(box(g,st.wall,1.72,1.18,1.5,0,.89,0,{tex:'plaster'}));
  [[-.84,.73],[.84,.73],[-.84,-.73],[.84,-.73]].forEach(p=>
    box(g,0x6a4028,.13,1.24,.13,p[0],.9,p[1],{tex:'wood'}));
  box(g,0x6a4028,1.8,.11,.1,0,1.44,.74,{tex:'wood'});
  box(g,0x6a4028,1.8,.11,.1,0,.36,.74,{tex:'wood'});
  keep(box(g,0x8a5a38,2.02,.12,1.82,0,1.52,0,{tex:'wood'}));       /* 軒天 */
  const roof=keep(cone(g,st.roof,1.5,.92,0,2.02,0,{seg:4,ry:Math.PI/4,sz:.9,tex:'roof'}));
  box(g,0x5a3a22,.16,.13,1.15,0,2.47,0,{tex:'wood'});              /* 棟木 */
  sph(g,st.roof,.11,0,2.56,.58,1,1,1);sph(g,st.roof,.11,0,2.56,-.58,1,1,1);
  /* 煙突＋煙 */
  keep(box(g,0xa8685a,.3,.62,.3,.58,2.18,-.34,{tex:'stone'}));
  box(g,0x8a8f9a,.38,.09,.38,.58,2.52,-.34);
  sph(g,0xffffff,.13,.6,2.72,-.34,1,.8,1,{opacity:.55});
  sph(g,0xffffff,.17,.72,2.92,-.38,1,.75,1,{opacity:.4});
  /* ドア：アーチ＋板戸＋取っ手＋踏み石＋ランタン */
  cyl(g,0x6a4028,.27,.27,.1,0,1.08,.76,{rx:Math.PI/2,seg:16});
  keep(box(g,0x7a4a2a,.5,.82,.09,0,.7,.76,{tex:'wood'}));
  box(g,0x5a3a22,.5,.07,.11,0,.95,.77);box(g,0x5a3a22,.5,.07,.11,0,.48,.77);
  sph(g,0xffd94a,.05,.16,.7,.83,1,1,1,{emissive:0xb8860b,ei:.4});
  keep(box(g,0x9aa0aa,.78,.12,.42,0,.06,.95,{tex:'stone'}));
  [-1,1].forEach(s=>{
    box(g,0x3a2c1c,.05,.2,.05,s*.42,1.24,.8);
    keep(sph(g,0xffd98a,.075,s*.42,1.1,.82,1,1.2,1,{emissive:0xffaa33,ei:.95}));
  });
  /* 窓：枠＋桟＋暖色ガラス＋花箱 */
  const winOpts={emissive:0xffc85a,ei:.8};
  [-1,1].forEach(s=>{
    box(g,0xffffff,.44,.54,.07,s*.56,.94,.755);
    keep(box(g,0xffe9a8,.34,.44,.08,s*.56,.94,.76,winOpts));
    box(g,0x6a4028,.045,.44,.09,s*.56,.94,.765);
    box(g,0x6a4028,.34,.045,.09,s*.56,.94,.765);
    box(g,0x7a4a2a,.48,.13,.18,s*.56,.62,.82,{tex:'wood'});
    for(let i=0;i<4;i++)sph(g,i%2?0xff8ab8:0xffd94a,.055,s*.56-.16+i*.11,.72,.86,1,.85,.8,
      {emissive:0xcc6699,ei:.25,seg:8,seg2:6});
    sph(g,0x3f9e4d,.09,s*.56,.7,.8,1.6,.6,.8);
  });
  /* 種類別の顔つき */
  if(kind==='center'){
    cyl(g,0xffffff,.3,.3,.08,0,1.78,.72,{rx:Math.PI/2,seg:20});
    box(g,0xe84a6e,.15,.46,.09,0,1.78,.75);
    box(g,0xe84a6e,.46,.15,.09,0,1.78,.75);
  }
  if(kind==='mart'){
    keep(box(g,st.roof,1.7,.06,.62,0,1.34,1.02,{rx:.42,tex:'awning'}));
    [-1,1].forEach(s=>tube(g,0x6a4028,[[s*.78,1.06,.76],[s*.78,1.2,1.28]],.028,.028));
    box(g,0xa87850,.52,.4,.52,-1.05,.2,.72,{tex:'wood'});       /* 荷箱 */
    cyl(g,0x8a5a38,.2,.23,.48,1.08,.24,.7,{seg:12,tex:'wood'}); /* 樽 */
    torus(g,0x5a3a22,.215,.025,1.08,.4,.7,{rx:Math.PI/2});
  }
  if(kind==='lab'){
    tube(g,0x8a8f9a,[[.62,2.3,-.3],[.62,3.0,-.3]],.03,.02);     /* アンテナ */
    sph(g,0xe84a5a,.06,.62,3.04,-.3,1,1,1,{emissive:0xcc2233,ei:.8});
    const dish=sph(g,0xd8e2ea,.34,-.62,2.34,-.3,1,1,.32,{rx:-.7,ry:.5});
    dish.material=mat(0xd8e2ea,{double:true});
    tube(g,0x8a8f9a,[[-.62,2.05,-.3],[-.62,2.3,-.3]],.04,.04);
  }
  if(kind==='gym'){
    [-1,1].forEach(s=>{
      cyl(g,0xfbf3dd,.12,.14,1.5,s*1.02,.75,.72,{seg:12,tex:'plaster'});
      box(g,0xc8960c,.34,.13,.34,s*1.02,1.56,.72);
      keep(sph(g,0xffa63d,.11,s*1.02,1.78,.72,1,1.35,1,{emissive:0xff7700,ei:.95}));
    });
    if(loc&&loc.gymBadge){
      const badgeCol={water_badge:0x3870d8,thunder_badge:0xffd94a,leaf_badge:0x48a030,shadow_badge:0x7a4fd8,flame_badge:0xe84a2a}[loc.gymBadge.id]||0xffd94a;
      keep(gem(g,badgeCol,0,2.86,0,1.35));
    }
  }
  if(kind==='league'){
    [-1.05,-.38,.38,1.05].forEach(x=>{
      cyl(g,0xfbf3dd,.13,.15,1.78,x,.89,.92,{seg:12,tex:'plaster'});
      box(g,0xc8960c,.36,.14,.36,x,1.84,.92);
      box(g,0xb8a678,.34,.16,.34,x,.08,.92,{tex:'stone'});
    });
    box(g,0xc8960c,2.5,.16,.5,0,1.98,.92);
    starMesh(g,0xffd94a,0,2.42,.92,.85,{emissive:0xffc400,ei:.6})
      .traverse(o=>{o.userData.keepSep=true});
    box(g,0xb8a678,1.5,.14,.7,0,.07,1.15,{tex:'stone'});
  }
  const label=makeLabel(`${st.icon} ${st.label}`,{h:.4});
  label.position.set(0,3.05,0);g.add(label);
  mergeVertexColored(g,null);
  g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});
  return g;
}
/* ---------- フィールドシーン構築 ---------- */
function disposeFieldGroup(){
  if(!F.group)return;
  F.group.traverse(o=>{
    if(o.isMesh||o.isPoints||o.isSprite){
      if(o.geometry&&!o.userData.keepGeo)o.geometry.dispose();
      const mats=Array.isArray(o.material)?o.material:[o.material];
      mats.forEach(m=>{
        if(!m)return;
        if(m.map&&o.isSprite){m.map.dispose();m.dispose()}
        else if(m.userData&&m.userData.fieldOwn)m.dispose();
      });
    }
  });
  F.scene.remove(F.group);F.group=null;
  if(F.sky){F.scene.remove(F.sky);F.sky.geometry.dispose();F.sky.material.dispose();F.sky=null}
  if(F.clouds){F.scene.remove(F.clouds);F.clouds.geometry.dispose();F.clouds=null}
  F.npcs=[];F.wilds=[];F.labels=[];F.exitGlows=[];F.ripples=[];F.avatar=null;
}
function initFieldRenderer(){
  const THREE=S.THREE,wrap=el('mr3d-field-wrap');
  if(!wrap)return false;
  if(F.renderer)return true;
  try{
    F.renderer=new THREE.WebGLRenderer({antialias:!S.softwareGL,powerPreference:'high-performance'});
  }catch(e){
    setFieldStatus('この端末では3Dフィールドを表示できません。<span class="mr3d-status-sub">WebGL2対応ブラウザ（iOS 16.4以降）で開いてください</span>');
    return false;
  }
  F.renderer.shadowMap.enabled=true;
  F.renderer.shadowMap.type=THREE.PCFShadowMap;
  F.renderer.outputColorSpace=THREE.SRGBColorSpace;
  F.renderer.toneMapping=THREE.ACESFilmicToneMapping;
  F.renderer.toneMappingExposure=1.12;
  F.renderer.domElement.style.touchAction='none';
  F.renderer.domElement.addEventListener('webglcontextlost',e=>{
    e.preventDefault();stopFieldLoop();F.ready=false;
    setFieldStatus('3D表示が中断されました。<span class="mr3d-status-sub">ページを再読み込みしてください</span>');
  });
  wrap.insertBefore(F.renderer.domElement,wrap.firstChild);
  F.scene=new THREE.Scene();
  F.camera=new THREE.PerspectiveCamera(46,1,.1,180);
  F.hemi=new THREE.HemisphereLight(0xcfe8ff,0x3d6e4a,.95);
  F.scene.add(F.hemi);
  F.sun=new THREE.DirectionalLight(0xfff2d8,2.0);
  F.sun.castShadow=true;
  F.sun.shadow.mapSize.set(1024,1024);
  Object.assign(F.sun.shadow.camera,{left:-15,right:15,top:15,bottom:-15,near:1,far:60});
  F.sun.shadow.bias=-.0008;F.sun.shadow.normalBias=.03;
  F.scene.add(F.sun);F.scene.add(F.sun.target);
  const rim=new THREE.PointLight(0x9fd8ff,12,40,1.6);
  rim.position.set(-9,7,-7);F.scene.add(rim);F.rim=rim;
  resizeField();
  if(window.ResizeObserver)new ResizeObserver(()=>resizeField()).observe(wrap);
  bindStick(wrap);
  return true;
}
function resizeField(){
  const wrap=el('mr3d-field-wrap');
  if(!wrap||!F.renderer)return;
  const w=Math.max(1,wrap.clientWidth),h=Math.max(1,wrap.clientHeight);
  const pr=S.softwareGL?1:Math.min(window.devicePixelRatio||1,1.75);
  F.renderer.setPixelRatio(pr);
  F.renderer.setSize(w,h,false);
  F.camera.aspect=w/h;F.camera.updateProjectionMatrix();
}
const NPC_PALETTES=[
  {top:0xe86a8a,bottom:0x7a4a72,hair:0x6a3a2a},{top:0x4a9e6e,bottom:0x4a5a3a,hair:0x2a2a3a},
  {top:0xe8a83a,bottom:0x6a4a2a,hair:0x8a5a2a},{top:0x7a6ae0,bottom:0x3a3a6e,hair:0xd8d8e8},
  {top:0x4ab8c8,bottom:0x2a5a6e,hair:0x3a2a4a},{top:0xd84a4a,bottom:0x4a2a3a,hair:0x1a1a22}
];
function npcPalette(npc){
  if(npc.story==='legend')return{top:0xf2e8ff,bottom:0x8a7ad8,hair:0xffe9a8,cloak:0xd8c8ff};
  if(npc.story)return{top:0x2a2a38,bottom:0x1a1a24,hair:0x111118,cloak:0x23232f};
  let h=0;for(const c of (npc.name||''))h=(h*31+c.codePointAt(0))>>>0;
  const p={...NPC_PALETTES[h%NPC_PALETTES.length],hairStyle:h%4};
  if(npc.trainer)p.cap=0xe84a5a;
  return p;
}
async function buildFieldScene(){
  if(F.building)return;
  F.building=true;
  try{
    const ok=await ensureReady();
    if(!ok||!initFieldRenderer())return;
    const templates=await loadPropTemplates();
    if(!FLD)return;
    const THREE=S.THREE,loc=FLD.loc,env=fieldEnvKey(loc),pal=FIELD_PAL[env];
    const def=ENV_DEF[env]||ENV_DEF.meadow;
    disposeFieldGroup();
    F.scene.fog=new THREE.Fog(def.fog,env==='cave'?16:34,env==='cave'?44:84);
    F.hemi.color.setHex(def.hemi);F.hemi.groundColor.setHex(pal.grass[2]);F.hemi.intensity=.72;
    F.sun.color.setHex(def.sun);F.sun.intensity=env==='cave'?1.05:1.65;
    F.rim.color.setHex(def.accent);
    const highlands=['meadow','grassgym','league','mountain'].includes(env);
    if(highlands){
      F.sun.color.setHex(0xffdb9b);F.sun.intensity=2.05;
      F.hemi.color.setHex(0xc3e2ff);F.hemi.groundColor.setHex(0x5f5544);
      F.hemi.intensity=.94;
    }
    buildFieldSky(env);
    if(F.skyColors)F.scene.fog.color.copy(F.skyColors.bot).lerp(new THREE.Color(def.fog),.35);
    const g=new THREE.Group();F.scene.add(g);F.group=g;
    const rng=seeded(fldSeed(loc.id)^0x9e3779b9);
    g.add(buildTerrain(pal,env));
    const water=buildWater(pal,env);if(water)g.add(water);
    const grass=buildGrass(pal,env,rng);if(grass)g.add(grass);
    /* プロップ配置（タイル種別＋場所の表情） */
    const put={};const add=(name,t)=>{(put[name]=put[name]||[]).push(t)};
    const at=(fx,fy,s,ry)=>{const w=tileToWorld(fx,fy);
      return{x:w.x,y:fieldHeight(fx,fy,pal)-.04,z:w.z,ry:ry??rng()*Math.PI*2,s}};
    const treeName=()=>pal.tree.length?pal.tree[(rng()*pal.tree.length)|0]:'tree_default';
    for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++){
      const t=tileTypeAt(x,y),r=rng();
      if(t==='tree'&&pal.tree.length)add(treeName(),at(x+(rng()-.5)*.3,y+(rng()-.5)*.3,1.4+rng()*.55));
      else if(t==='rock'){
        if(env==='cave'){add('cliff_block_rock',at(x,y,1.35+rng()*.4,rng()*.6));add('rock_tallA',at(x+(rng()-.5)*.5,y+(rng()-.5)*.5,1.5+rng()*.7))}
        else add(['rock_largeA','rock_largeC','stone_largeA'][(rng()*3)|0],at(x+(rng()-.5)*.3,y+(rng()-.5)*.3,2.1+rng()*.9));
      }
      else if(t==='flower'){
        const fn=['flower_redA','flower_yellowA','flower_purpleA'][(rng()*3)|0];
        for(let i=0;i<6;i++)add(fn,at(x+(rng()-.5)*.85,y+(rng()-.5)*.85,1.5+rng()*.8));
        if(r<.4)add('plant_bushSmall',at(x+(rng()-.5)*.6,y+(rng()-.5)*.6,1.7+rng()*.6));
      }
      else if(t==='grass'){
        if(r<.13)add(['plant_bush','plant_bushLarge','plant_bushSmall'][(rng()*3)|0],at(x+(rng()-.5)*.7,y+(rng()-.5)*.7,1.8+rng()*.8));
        else if(r<.19&&(env==='ghost'||env==='grassgym'||env==='meadow'))add(rng()<.5?'mushroom_red':'mushroom_tanGroup',at(x+(rng()-.5)*.7,y+(rng()-.5)*.7,1.9+rng()*.7));
        else if(r<.23)add(rng()<.5?'stump_round':'log',at(x+(rng()-.5)*.6,y+(rng()-.5)*.6,1.9+rng()*.6));
        else if(r<.29)add('rock_smallA',at(x+(rng()-.5)*.75,y+(rng()-.5)*.75,1.8+rng()*.9));
      }
      else if(t==='floor'&&env==='cave'){
        if(r<.1)add('mushroom_tanGroup',at(x+(rng()-.5)*.7,y+(rng()-.5)*.7,2+rng()*.8));
        else if(r<.16)add('rock_smallA',at(x+(rng()-.5)*.7,y+(rng()-.5)*.7,1.8+rng()));
      }
      else if(t==='water'&&r<.4){
        const w=tileToWorld(x+(rng()-.5)*.6,y+(rng()-.5)*.6);
        add('lily_large',{x:w.x,y:-.13,z:w.z,ry:rng()*Math.PI*2,s:1.9+rng()*.9});
      }
      else if(t==='sign')add('sign',at(x,y,2.7,0));
    }
    /* 町の柵・キャンプ・オベリスク等の場所の表情 */
    if(loc.type==='town'||env==='league'){
      for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++){
        if(tileTypeAt(x,y)!=='grass')continue;
        const nearPath=[[1,0],[-1,0],[0,1],[0,-1]].some(d=>tileTypeAt(x+d[0],y+d[1])==='path');
        if(nearPath&&rng()<.42)add('fence_simple',at(x,y,1.85,(rng()<.5?0:Math.PI/2)));
      }
    }
    if(['route','mountain'].includes(loc.type)||env==='fire'){
      const spots=[];for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++)if(tileTypeAt(x,y)==='grass')spots.push([x,y]);
      if(spots.length){const [cx,cy]=spots[(rng()*spots.length)|0];
        add('campfire_stones',at(cx,cy,2.1));add('log',at(cx+.55,cy+.3,1.9,rng()*3));
        if(loc.type==='route')add('tent_smallOpen',at(cx-.7,cy-.4,2.3,rng()*3));}
    }
    if(['electric','ghost','celestial','league'].includes(env)){
      [[.4,.4],[FIELD_W-1.4,.4],[.4,FIELD_H-1.4],[FIELD_W-1.4,FIELD_H-1.4]].forEach(([x,y])=>{
        if(!isSolidTile(Math.round(x),Math.round(y)))add('statue_obelisk',at(x,y,2.6,rng()*.8));
      });
    }
    /* 外周の森/岩壁（出口回廊だけ開ける） */
    const ring=(dist,step,sMin,sMax)=>{
      for(let fx=-dist;fx<=FIELD_W-1+dist;fx+=step){
        [[fx,-dist],[fx,FIELD_H-1+dist]].forEach(([x,y])=>{
          if(x>3.9&&x<7.1)return;
          const jx=x+(rng()-.5)*.5,jy=y+(rng()-.5)*.5;
          if(env==='cave')add('cliff_block_rock',at(jx,jy,sMin+rng()*(sMax-sMin),rng()*.7));
          else if(pal.tree.length)add(treeName(),at(jx,jy,sMin+rng()*(sMax-sMin)));
        });
      }
      for(let fy=-dist+step;fy<=FIELD_H-1+dist-step;fy+=step){
        [[-dist,fy],[FIELD_W-1+dist,fy]].forEach(([x,y])=>{
          const jx=x+(rng()-.5)*.5,jy=y+(rng()-.5)*.5;
          if(env==='cave')add('cliff_block_rock',at(jx,jy,sMin+rng()*(sMax-sMin),rng()*.7));
          else if(pal.tree.length)add(treeName(),at(jx,jy,sMin+rng()*(sMax-sMin)));
        });
      }
    };
    ring(1.25,.95,1.65,2.25);
    ring(2.5,1.35,2.1,2.9);
    if(highlands){
      const firs=[],beds=[],scatter=seeded(fldSeed(loc.id)^0x75af);
      for(const name of Object.keys(put)){
        if(!name.startsWith('tree_')||name.endsWith('_fall'))continue;
        for(const p of put[name]){
          const autumn=scatter()<.16;
          const tint=new THREE.Color(autumn?0xffaf52:0xf8ffdb).multiplyScalar(.78+scatter()*.43);
          firs.push({...p,s:p.s*1.22,sy:p.s*(1.38+.45*scatter()),tint});
        }
        delete put[name];
      }
      for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++){
        const t=tileTypeAt(x,y);
        if(t!=='flower'&&t!=='grass'&&t!=='tree')continue;
        const count=t==='flower'?6:(scatter()<.49?2:0);
        for(let i=0;i<count;i++){
          const fx=x+(scatter()-.5)*.7,fy=y+(scatter()-.5)*.7;
          const w=tileToWorld(fx,fy);
          beds.push({x:w.x,z:w.z,y:fieldHeight(fx,fy,pal),s:.8+scatter()*.54,ry:scatter()*6.28,
            tint:new THREE.Color(t==='flower'?0xff96aa:0xffefb3)});
        }
      }
      firGrove(g,firs);wildflowers(g,beds);
    }
    Object.entries(put).forEach(([name,list])=>{
      /* 小物は影を落とさない（影パス含めdraw call予算を守る） */
      const small=/flower|mushroom|plant_bush|lily|fence|sign|log|stump|campfire/.test(name);
      placeInstances(g,templates,name,list,{cast:!small});
    });
    /* 洞窟・夜系の結晶 */
    if(['cave','ghost','celestial','electric'].includes(env)){
      const cGeo=new THREE.OctahedronGeometry(.17,0);cGeo.scale(1,2.1,1);cGeo.translate(0,.3,0);
      const cCol={cave:0x7ae0ff,ghost:0xb89aff,celestial:0xffe9a8,electric:0xffe93d}[env];
      const cMat=new THREE.MeshToonMaterial({color:cCol,gradientMap:getGradientMap(),emissive:cCol,emissiveIntensity:.55});
      cMat.userData.fieldOwn=true;
      const spots=[];
      for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++){
        const t=tileTypeAt(x,y);
        if((t==='rock'||t==='floor'||t==='grass')&&rng()<.22)spots.push([x+(rng()-.5)*.8,y+(rng()-.5)*.8]);
      }
      if(spots.length){
        const im=new THREE.InstancedMesh(cGeo,cMat,spots.length);
        const dummy=new THREE.Object3D();
        spots.forEach(([fx,fy],i)=>{const w=tileToWorld(fx,fy);
          dummy.position.set(w.x,fieldHeight(fx,fy,pal)-.03,w.z);
          dummy.rotation.set((rng()-.5)*.5,rng()*3,(rng()-.5)*.5);
          const s=.8+rng()*1.3;dummy.scale.set(s,s,s);dummy.updateMatrix();
          im.setMatrixAt(i,dummy.matrix)});
        im.instanceMatrix.needsUpdate=true;g.add(im);
      }
    }
    /* 建物 */
    (FLD.bldgs||[]).forEach(b=>{
      const mesh=buildBuilding(b.kind,loc);
      const w=tileToWorld(b.x,b.y);
      mesh.position.set(w.x,fieldHeight(b.x,b.y,pal)-.03,w.z);
      g.add(mesh);
    });
    /* 出口アーチ＋行き先ラベル */
    (FLD.exits||[]).forEach(ex=>{
      const dest=LOCS.find(l=>l.id===ex.to);
      const midX=5.5,midY=ex.dir==='north'?-.35:FIELD_H-1+.75;
      const w=tileToWorld(midX,midY),baseY=fieldHeight(midX,clamp(midY,0,FIELD_H-1),pal);
      const arch=new THREE.Group();
      [-1.6,1.6].forEach(dx=>cyl(arch,0x8a5a38,.13,.16,2.9,dx,1.45,0,{seg:10}));
      box(arch,0xa87850,3.8,.3,.34,0,3.02,0);
      const glowMat=new THREE.MeshBasicMaterial({color:0xffe9a8,transparent:true,opacity:.32,side:THREE.DoubleSide,depthWrite:false});
      glowMat.userData.fieldOwn=true;
      const glow=new THREE.Mesh(new THREE.PlaneGeometry(2.9,2.85),glowMat);
      glow.position.y=1.42;glow.userData.keepSep=true;arch.add(glow);F.exitGlows.push(glowMat);
      const label=makeLabel(`${ex.dir==='north'?'⬆':'⬇'} ${dest?dest.name:''}`,{h:.44});
      label.position.y=3.62;arch.add(label);
      mergeVertexColored(arch,null);
      arch.position.set(w.x,baseY,w.z);
      arch.traverse(o=>{if(o.isMesh)o.castShadow=true});
      g.add(arch);
    });
    /* NPC/トレーナー */
    F.npcs=(FLD.npcs||[]).map(npc=>{
      const chibi=buildChibi(npcPalette(npc));
      const w=tileToWorld(npc.x,npc.y);
      chibi.position.set(w.x,fieldHeight(npc.x,npc.y,pal),w.z);
      chibi.rotation.y=(rng()-.5)*1.2;
      const label=makeLabel(npc.name||'',{h:.36});
      label.position.y=1.95;chibi.add(label);
      let bang=null;
      if(npc.trainer&&!G.defeatedTrainers.includes(npc.trainer.id)){
        bang=makeLabel('！',{h:.5,bg:'rgba(232,74,90,.95)',border:'#fff',fg:'#fff'});
        bang.position.y=2.5;chibi.add(bang);
      }
      g.add(chibi);
      return{npc,chibi,bang,baseYaw:chibi.rotation.y,phase:rng()*6.28};
    });
    /* プレイヤーアバター */
    F.avatar=buildChibi({cap:0xe84a5a,top:0x2a9db8,bottom:0x3a4a72,hair:0x4a2f1d,backpack:0xe8a83a,scarf:0xe84a5a,hairStyle:3});
    g.add(F.avatar);
    F.fx=FLD.px;F.fy=FLD.py;F.lastTile=[FLD.px,FLD.py];
    F.yaw=Math.atan2(FLD.dir?FLD.dir[0]:0,FLD.dir?FLD.dir[1]:1);
    F.camPos=null;F.camLook=null;
    spawnWildRoamers(pal,env);
    F.locId=loc.id;F.fldRef=FLD;F.ready=true;F.stats.builds++;
    setFieldStatus(null,false);
    resizeField();
  }catch(err){
    console.error('[MR3D field] 構築失敗',err);
    setFieldStatus('3Dフィールドの表示に失敗しました。<span class="mr3d-status-sub">ページを再読み込みしてください</span>');
  }finally{F.building=false}
}
/* ---------- 野生モンスター徘徊（簡易ステアリング） ---------- */
function pickWeighted(table,rng){
  const total=table.reduce((a,e)=>a+(e.r||0),0)||1;
  let r=rng()*total;
  for(const e of table){r-=e.r||0;if(r<=0)return e}
  return table[table.length-1];
}
function spawnWildRoamers(pal,env){
  /* 既存の出現テーブル・スポット概念（草むら/水面/洞窟床）に従って配置する。
     接触エンカウントは既存 spawnWild へ、見えている種のテーブルで接続する */
  F.wilds.forEach(w=>{
    if(w.model.parent)w.model.parent.remove(w.model);
    w.model.traverse(o=>{if(o.isMesh&&o.geometry)o.geometry.dispose()});
  });
  F.wilds=[];
  if(!FLD||!F.group)return;
  const loc=FLD.loc,rng=seeded(fldSeed(loc.id)^0x51ab);
  const zones=[];
  if(loc.wild&&loc.wild.length)zones.push({table:loc.wild,tiles:['grass','flower','floor'],count:4});
  if(loc.wildWater&&loc.wildWater.length)zones.push({table:loc.wildWater,tiles:['water'],count:2});
  zones.forEach(zone=>{
    const spots=[];
    for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++)
      if(zone.tiles.includes(tileTypeAt(x,y)))spots.push([x,y]);
    if(!spots.length)return;
    for(let i=0;i<zone.count;i++){
      const entry=pickWeighted(zone.table,rng);
      let spot=spots[(rng()*spots.length)|0];
      for(let k=0;k<12;k++){
        const c=spots[(rng()*spots.length)|0];
        if(Math.hypot(c[0]-F.fx,c[1]-F.fy)>3.2){spot=c;break}
      }
      const model=buildMonster(entry.sp);
      mergeVertexColored(model,animatedPartsSet(model));
      /* 炎・翼はグループ単位で統合（ヒバナシティ等のdraw call削減。
         炎は無光源の頂点カラーで発光感を維持する） */
      (model.userData.flames||[]).forEach(f=>{
        const merged=mergeVertexColored(f,null);
        if(merged){
          if(!basicVcMat)basicVcMat=new S.THREE.MeshBasicMaterial({vertexColors:true});
          merged.material=basicVcMat;
        }
      });
      (model.userData.wings||[]).forEach(w=>mergeVertexColored(w,null));
      model.scale.setScalar(.52);
      model.traverse(o=>{if(o.isMesh)o.castShadow=true});
      /* 炎・翼・光輪は影を落とさない（影パスのdraw call削減） */
      animatedPartsSet(model).forEach(o=>{if(o.isMesh)o.castShadow=false});
      F.group.add(model);
      F.wilds.push({
        sp:entry.sp,entry,table:zone.table,zoneTiles:zone.tiles,model,
        fx:spot[0]+(rng()-.5)*.4,fy:spot[1]+(rng()-.5)*.4,
        vx:0,vy:0,yaw:rng()*Math.PI*2,phase:rng()*6.28,
        tx:spot[0],ty:spot[1],wait:rng()*2,speed:.75+rng()*.5
      });
    }
  });
}
function updateWildRoamers(dt,pal){
  const now=performance.now();
  for(const w of F.wilds){
    const dxP=F.fx-w.fx,dyP=F.fy-w.fy,distP=Math.hypot(dxP,dyP);
    let ax=0,ay=0;
    if(distP<2.3&&distP>.01){ /* プレイヤーから逃げる */
      ax+=-dxP/distP*2.6;ay+=-dyP/distP*2.6;
    }
    const dxT=w.tx-w.fx,dyT=w.ty-w.fy,distT=Math.hypot(dxT,dyT);
    if(distT<.35){
      w.wait-=dt;
      if(w.wait<=0){
        const spots=[];
        for(let y=0;y<FIELD_H;y++)for(let x=0;x<FIELD_W;x++)
          if(w.zoneTiles.includes(tileTypeAt(x,y)))spots.push([x,y]);
        if(spots.length){const s=spots[(Math.random()*spots.length)|0];
          w.tx=s[0]+(Math.random()-.5)*.5;w.ty=s[1]+(Math.random()-.5)*.5}
        w.wait=1+Math.random()*2.4;
      }
    }else{ax+=dxT/distT*.9;ay+=dyT/distT*.9}
    /* 固体タイルとフィールド端からの押し出し */
    const aheadX=Math.round(w.fx+w.vx*.45),aheadY=Math.round(w.fy+w.vy*.45);
    if(isSolidTile(aheadX,aheadY)&&tileTypeAt(aheadX,aheadY)!==null){
      ax+=-w.vx*2.2;ay+=-w.vy*2.2;
    }
    w.vx+=ax*dt*2.2;w.vy+=ay*dt*2.2;
    const sp=Math.hypot(w.vx,w.vy),maxSp=distP<2.3?1.85:w.speed;
    if(sp>maxSp){w.vx*=maxSp/sp;w.vy*=maxSp/sp}
    if(distT<.35&&distP>=2.3){w.vx*=.86;w.vy*=.86}
    let nx=clamp(w.fx+w.vx*dt,.15,FIELD_W-1.15),ny=clamp(w.fy+w.vy*dt,.15,FIELD_H-1.15);
    if(isSolidTile(Math.round(nx),Math.round(w.fy)))nx=w.fx;
    if(isSolidTile(Math.round(nx),Math.round(ny)))ny=w.fy;
    w.fx=nx;w.fy=ny;
    if(sp>.12){
      const targetYaw=Math.atan2(w.vx,w.vy);
      let d=targetYaw-w.yaw;
      while(d>Math.PI)d-=Math.PI*2;while(d<-Math.PI)d+=Math.PI*2;
      w.yaw+=d*Math.min(1,dt*7);
    }
    const wp=tileToWorld(w.fx,w.fy);
    const anim=M[w.sp]?M[w.sp].anim:'bounce';
    const floatY=anim==='float'?.34+Math.sin(F.elapsed*2.4+w.phase)*.09
      :anim==='bounce'?Math.abs(Math.sin(F.elapsed*5+w.phase))*.13*(sp>.15?1:.45)
      :Math.sin(F.elapsed*3+w.phase)*.04;
    const onWater=tileTypeAt(Math.round(w.fx),Math.round(w.fy))==='water';
    w.model.position.set(wp.x,(onWater?-.12:fieldHeight(w.fx,w.fy,pal))+floatY,wp.z);
    w.model.rotation.y=w.yaw;
    animateModelParts(w.model,F.elapsed+w.phase,1);
    /* 接触エンカウント（既存処理へ接続） */
    if(distP<.58&&now>F.graceUntil&&!F.freeze&&curScreen==='sc-field'&&!dlgOpen()){
      F.freeze=true;F.stats.wildEncounters++;
      encounterFlash();
      const entry=w.entry,loc=FLD.loc;
      setTimeout(()=>{
        if(curScreen==='sc-field')spawnWild(loc,[{sp:entry.sp,mn:entry.mn,mx:entry.mx,r:1}]);
        F.freeze=false;
      },380);
    }
  }
}
/* ---------- 移動・衝突・タイル跨ぎ ---------- */
function circleHitsSolid(fx,fy){
  const r=.30;
  const minX=Math.floor(fx-r),maxX=Math.ceil(fx+r),minY=Math.floor(fy-r),maxY=Math.ceil(fy+r);
  for(let ty=minY;ty<=maxY;ty++)for(let tx=minX;tx<=maxX;tx++){
    if(!isSolidTile(tx,ty))continue;
    const cx=clamp(fx,tx-.5,tx+.5),cy=clamp(fy,ty-.5,ty+.5);
    const dx=fx-cx,dy=fy-cy;
    if(dx*dx+dy*dy<r*r)return true;
  }
  return false;
}
function updateMovement(dt){
  if(!FLD)return;
  /* 外部（テスト・復帰処理）がFLD.px/pyを動かしたらアバターを追従させる */
  if(FLD.px!==F.lastTile[0]||FLD.py!==F.lastTile[1]){
    F.fx=FLD.px;F.fy=FLD.py;F.lastTile=[FLD.px,FLD.py];F.speed=0;
  }
  let ix=0,iy=0;
  if(F.stick.id!==null){ix=F.stick.dx;iy=F.stick.dy}
  const K=window.__MR_KEYS||{};
  if(K.ArrowLeft||K.a)ix-=1;if(K.ArrowRight||K.d)ix+=1;
  if(K.ArrowUp||K.w)iy-=1;if(K.ArrowDown||K.s)iy+=1;
  const mag=Math.hypot(ix,iy);
  if(mag>1){ix/=mag;iy/=mag}
  const moving=mag>.16&&!F.freeze&&!dlgOpen()&&curScreen==='sc-field';
  const targetSpeed=moving?3.4*Math.min(1,mag):0;
  F.speed+=(targetSpeed-F.speed)*Math.min(1,dt*(moving?10:12));
  if(F.speed>.02&&mag>.16){
    const vx=ix/Math.max(mag,.001)*F.speed,vy=iy/Math.max(mag,.001)*F.speed;
    /* 軸分離衝突: 当たった軸だけ戻すことで壁沿いスライドを保つ */
    let nx=clamp(F.fx+vx*dt,0,FIELD_W-1);
    if(!circleHitsSolid(nx,F.fy))F.fx=nx;
    let ny=clamp(F.fy+vy*dt,0,FIELD_H-1);
    if(!circleHitsSolid(F.fx,ny))F.fy=ny;
    const targetYaw=Math.atan2(ix,iy);
    let d=targetYaw-F.yaw;
    while(d>Math.PI)d-=Math.PI*2;while(d<-Math.PI)d+=Math.PI*2;
    F.yaw+=d*Math.min(1,dt*11);
    /* 向き（調べる判定用）を4方向に量子化 */
    if(Math.abs(ix)>Math.abs(iy))FLD.dir=[Math.sign(ix),0];
    else if(iy!==0)FLD.dir=[0,Math.sign(iy)];
    F.walkPhase+=dt*F.speed*3.1;
    /* タイルを跨いだら既存の1マス移動ロジックをそのまま実行する
       （エンカウント13%・出口遷移・歩数・SEは従来通り） */
    const tx=Math.round(F.fx),ty=Math.round(F.fy);
    if(tx!==FLD.px||ty!==FLD.py){
      const steps=[];
      if(tx!==FLD.px)steps.push([Math.sign(tx-FLD.px),0]);
      if(ty!==FLD.py)steps.push([0,Math.sign(ty-FLD.py)]);
      for(const [dx,dy] of steps){
        const before=FLD;
        fieldMove(dx,dy);
        if(FLD!==before){ /* 出口で場所が変わった（再構築はfieldEnter側） */
          F.lastTile=[FLD.px,FLD.py];
          fieldFadeIn();
          return;
        }
        F.lastTile=[FLD.px,FLD.py];
        if(curScreen!=='sc-field')return;
      }
    }
  }
  poseChibi(F.avatar,F.walkPhase,clamp(F.speed/3.4,0,1));
}
function updateActionPrompt(pal){
  const btn=el('mr3d-action');if(!btn||!FLD)return;
  const target=fieldTarget();
  const label=target?{npc:'はなす',bldg:'はいる',sign:'よむ'}[target.type]:'調べる';
  if(btn.textContent!==label)btn.textContent=label;
  btn.classList.toggle('near',!!target);
  if(!F.targetRing&&target){
    const T=S.THREE;
    F.targetRing=new T.Mesh(new T.TorusGeometry(.56,.045,6,36),
      new T.MeshStandardMaterial({color:0xffdf63,emissive:0xd77e16,roughness:.35}));
    F.targetRing.rotation.x=-Math.PI/2;
    F.scene.add(F.targetRing);
  }
  if(!F.targetRing)return;
  F.targetRing.visible=!!target;
  if(target){
    const {x,y}=target,w=tileToWorld(x,y);
    F.targetRing.position.set(w.x,fieldHeight(x,y,pal)+.09,w.z);
  }
}
/* ---------- 仮想スティック（まじょさば方式の浮遊スティック） ---------- */
function bindStick(wrap){
  const stick=el('mr3d-stick'),knob=el('mr3d-stick-knob');
  const setKnob=(dx,dy)=>{knob.style.transform=`translate(${dx*42}px,${dy*42}px)`};
  wrap.addEventListener('pointerdown',e=>{
    if(e.target.closest('#mr3d-action'))return;
    if(F.stick.id!==null)return;
    const rect=wrap.getBoundingClientRect();
    F.stick.id=e.pointerId;F.stick.ox=e.clientX-rect.left;F.stick.oy=e.clientY-rect.top;
    F.stick.dx=0;F.stick.dy=0;
    stick.style.left=F.stick.ox+'px';stick.style.top=F.stick.oy+'px';
    stick.classList.add('on');setKnob(0,0);
    try{wrap.setPointerCapture(e.pointerId)}catch(_){/* noop */}
    e.preventDefault();
  });
  wrap.addEventListener('pointermove',e=>{
    if(F.stick.id!==e.pointerId)return;
    const rect=wrap.getBoundingClientRect();
    let dx=(e.clientX-rect.left-F.stick.ox)/52,dy=(e.clientY-rect.top-F.stick.oy)/52;
    const m=Math.hypot(dx,dy);
    if(m>1){dx/=m;dy/=m}
    if(m<.16){F.stick.dx=0;F.stick.dy=0;setKnob(0,0);return}
    F.stick.dx=dx;F.stick.dy=dy;setKnob(dx,dy);
    e.preventDefault();
  });
  const end=e=>{
    if(F.stick.id!==e.pointerId)return;
    F.stick.id=null;F.stick.dx=0;F.stick.dy=0;
    stick.classList.remove('on');setKnob(0,0);
  };
  wrap.addEventListener('pointerup',end);
  wrap.addEventListener('pointercancel',end);
  wrap.addEventListener('contextmenu',e=>e.preventDefault());
}
/* ---------- 遷移演出 ---------- */
function encounterFlash(){
  let f=el('mr3d-enc-flash');
  if(!f){f=document.createElement('div');f.id='mr3d-enc-flash';document.body.appendChild(f)}
  f.style.transition='none';f.style.opacity='0';
  requestAnimationFrame(()=>{
    f.style.transition='opacity .16s ease-out';f.style.opacity='.95';
    setTimeout(()=>{f.style.transition='opacity .42s ease-in';f.style.opacity='0'},170);
  });
  if(navigator.vibrate)navigator.vibrate(35);
}
function fieldFadeIn(){
  const f=el('mr3d-field-fade');if(!f)return;
  f.style.transition='none';f.style.opacity='.92';
  requestAnimationFrame(()=>{
    f.style.transition='opacity .55s ease-out';f.style.opacity='0';
  });
}
/* ---------- ループ・カメラ ---------- */
function fieldLoop(now){
  F.raf=requestAnimationFrame(fieldLoop);
  if(curScreen!=='sc-field'){stopFieldLoop();return}
  /* ソフトウェアGL（QA/低性能端末）では描画を間引いてメインスレッドを塞がない */
  if(S.softwareGL&&now-(F.lastRender||0)<50)return;
  F.lastRender=now;
  const dt=Math.min(.05,(now-F.last)/1000||.016);F.last=now;F.elapsed+=dt;
  if(!F.ready||!FLD)return;
  const env=fieldEnvKey(FLD.loc),pal=FIELD_PAL[env];
  updateMovement(dt);
  if(!F.ready||curScreen!=='sc-field')return;
  updateWildRoamers(dt,pal);
  /* アバター配置（水タイルでは腰まで浸かる） */
  const wp=tileToWorld(F.fx,F.fy);
  const onWater=tileTypeAt(Math.round(F.fx),Math.round(F.fy))==='water';
  const groundY=onWater?-.30:fieldHeight(F.fx,F.fy,pal);
  F.avatar.position.set(wp.x,groundY,wp.z);
  F.avatar.rotation.y=F.yaw;
  if(onWater&&F.speed>.6&&Math.random()<dt*3)spawnRipple(wp.x,wp.z);
  updateRipples(dt);
  /* NPC: 近づくとこちらを向く＋待機モーション */
  F.npcs.forEach(n=>{
    const d=Math.hypot(n.npc.x-F.fx,n.npc.y-F.fy);
    const target=d<2.2?Math.atan2(F.fx-n.npc.x,F.fy-n.npc.y):n.baseYaw;
    let dd=target-n.chibi.rotation.y;
    while(dd>Math.PI)dd-=Math.PI*2;while(dd<-Math.PI)dd+=Math.PI*2;
    n.chibi.rotation.y+=dd*Math.min(1,dt*5);
    poseChibi(n.chibi,F.elapsed*2.2+n.phase,.14);
    if(n.bang)n.bang.position.y=2.5+Math.sin(F.elapsed*4+n.phase)*.07;
  });
  if(F.grassMat)F.grassMat.uniforms.uTime.value=F.elapsed;
  if(F.waterMat)F.waterMat.uniforms.uTime.value=F.elapsed;
  if(F.clouds)F.clouds.rotation.y=F.elapsed*.004;
  F.exitGlows.forEach((m,i)=>{m.opacity=.26+Math.sin(F.elapsed*2.6+i*2)*.11});
  updateActionPrompt(pal);
  /* カメラ追従（見下ろし斜め、端では注視点をクランプして破綻を防ぐ） */
  const aspect=F.camera.aspect;
  const dist=aspect<.8?11.7:aspect<1.3?10.9:9.2;
  const height=aspect<.8?10.3:aspect<1.3?9.35:8.3;
  const lookTx=clamp(F.fx,1.2,FIELD_W-2.2),lookTy=clamp(F.fy-.7,.4,FIELD_H-1.6);
  const lookW=tileToWorld(lookTx,lookTy);
  const THREE=S.THREE;
  if(!F.camPos){F.camPos=new THREE.Vector3(lookW.x,height,lookW.z+dist);
    F.camLook=new THREE.Vector3(lookW.x,.6,lookW.z)}
  const k=1-Math.pow(.0018,dt);
  F.camPos.x+=(lookW.x-F.camPos.x)*k;
  F.camPos.y+=(height-F.camPos.y)*k;
  F.camPos.z+=(lookW.z+dist-F.camPos.z)*k;
  F.camLook.x+=(lookW.x-F.camLook.x)*k;
  F.camLook.z+=(lookW.z-F.camLook.z)*k;
  F.camera.position.copy(F.camPos);
  F.camera.lookAt(F.camLook);
  /* 影カメラはアバター追従（量子化してちらつき抑制） */
  const sx=Math.round(wp.x*2)/2,sz=Math.round(wp.z*2)/2;
  F.sun.position.set(sx+11,17,sz+7);
  F.sun.target.position.set(sx,0,sz);
  PWStage.draw(S.THREE, F.renderer, F.scene, F.camera, 'rpg');
  F.stats.drawCalls=F.renderer.info.render.calls;
  F.stats.triangles=F.renderer.info.render.triangles;
  F.stats.frames++;
}
function spawnRipple(x,z){
  const THREE=S.THREE;
  const mat=new THREE.MeshBasicMaterial({color:0xcfeeff,transparent:true,opacity:.65,side:THREE.DoubleSide,depthWrite:false});
  mat.userData.fieldOwn=true;
  const m=new THREE.Mesh(new THREE.RingGeometry(.22,.3,24),mat);
  m.rotation.x=-Math.PI/2;m.position.set(x,-.13,z);
  F.group.add(m);F.ripples.push({m,t:0});
}
function updateRipples(dt){
  for(let i=F.ripples.length-1;i>=0;i--){
    const r=F.ripples[i];r.t+=dt;
    const s=1+r.t*2.6;r.m.scale.set(s,s,1);
    r.m.material.opacity=.65*(1-r.t/.8);
    if(r.t>.8){F.group.remove(r.m);r.m.geometry.dispose();r.m.material.dispose();F.ripples.splice(i,1)}
  }
}
function startFieldLoop(){
  if(F.raf)return;
  F.last=performance.now();
  F.raf=requestAnimationFrame(fieldLoop);
}
function stopFieldLoop(){
  if(F.raf)cancelAnimationFrame(F.raf);
  F.raf=0;F.stick.id=null;F.stick.dx=0;F.stick.dy=0;
  const stick=el('mr3d-stick');if(stick)stick.classList.remove('on');
}
/* フィールド表示時の入口。同じFLDへの復帰（バトル/メニュー明け）は
   シーンを保持し、野生を再配置＋接触猶予を置く */
function fieldEnter(){
  if(!FLD)return;
  if(F.ready&&F.fldRef===FLD){
    F.graceUntil=performance.now()+2200;
    F.fx=FLD.px;F.fy=FLD.py;F.lastTile=[FLD.px,FLD.py];
    F.npcs.forEach(n=>{
      if(n.bang&&G.defeatedTrainers.includes(n.npc.trainer.id)){n.chibi.remove(n.bang);n.bang=null}
    });
    spawnWildRoamers(FIELD_PAL[fieldEnvKey(FLD.loc)],fieldEnvKey(FLD.loc));
    setFieldStatus(null,false);
    resizeField();startFieldLoop();
    return;
  }
  setFieldStatus('3Dフィールドを準備中…<span class="mr3d-status-sub">丘とモンスターたちを用意しています</span>');
  buildFieldScene().then(()=>{if(curScreen==='sc-field')startFieldLoop()});
  startFieldLoop();
}
/* ============================================================
   フル3D化フェーズ3：タイトル／ワールドマップ／モデルビューア
   - 追加のWebGLコンテキストは1つだけ（タイトル・マップ・ビューアで共用し、
     canvasを表示中画面の器へ移す）。バトル/フィールド/進化の挙動には触れない。
   - タイトルUIはDOMが先に出て、3D背景は読み込み後にフェードインする。
   - 3D非対応時は各画面に明示メッセージを出し、メニュー/マップ操作は壊さない
     （マップは従来の2Dノード表示のまま使える）。
   ============================================================ */
const V={
  renderer:null,mode:'',raf:0,last:0,elapsed:0,lastRender:0,
  title:null,map:null,view:null,
  stats:{title:{drawCalls:0,triangles:0},map:{drawCalls:0,triangles:0},view:{drawCalls:0,triangles:0}}
};
function showcaseFail(){
  ['mr3d-title-note','mr3d-map-note'].forEach(id=>{const n=el(id);if(n)n.hidden=false});
  const w=el('mr3d-view-wrap');
  if(w&&!w.querySelector('#mr3d-view-note')){
    const d=document.createElement('div');d.id='mr3d-view-note';
    d.textContent='3D非対応：WebGL2／importmap対応ブラウザ（iOS 16.4以上）が必要です。';
    w.appendChild(d);
  }
}
function initShowcaseRenderer(){
  if(V.renderer)return true;
  const THREE=S.THREE;if(!THREE)return false;
  try{
    V.renderer=new THREE.WebGLRenderer({antialias:!S.softwareGL,alpha:false,powerPreference:'high-performance'});
  }catch(e){showcaseFail();return false}
  V.renderer.shadowMap.enabled=!S.softwareGL;
  V.renderer.shadowMap.type=THREE.PCFShadowMap;
  V.renderer.outputColorSpace=THREE.SRGBColorSpace;
  V.renderer.toneMapping=THREE.ACESFilmicToneMapping;
  V.renderer.toneMappingExposure=1.12;
  V.renderer.domElement.style.touchAction='none';
  V.renderer.domElement.addEventListener('webglcontextlost',e=>{
    e.preventDefault();stopShowcase();showcaseFail();
  });
  return true;
}
function makeShowcaseScene(envKey,opts={}){
  const THREE=S.THREE,def=ENV_DEF[envKey]||ENV_DEF.meadow;
  const scene=new THREE.Scene();
  scene.fog=new THREE.Fog(def.fog,opts.fogNear??26,opts.fogFar??78);
  const hemi=new THREE.HemisphereLight(def.hemi,0x2c4a34,.95);scene.add(hemi);
  const sun=new THREE.DirectionalLight(def.sun,2.1);
  sun.position.set(-7,13,7);sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  const sc=opts.shadowHalf??11;
  Object.assign(sun.shadow.camera,{left:-sc,right:sc,top:sc,bottom:-sc,near:1,far:42});
  sun.shadow.bias=-.0008;sun.shadow.normalBias=.03;
  scene.add(sun);scene.add(sun.target);
  const rim=new THREE.PointLight(def.accent,14,42,1.7);rim.position.set(7,5,-7);scene.add(rim);
  /* 空ドーム（バトル/フィールドと同方式） */
  const dark=['cave','ghost','celestial'].includes(envKey);
  const top=new THREE.Color(def.skyTop),mid=new THREE.Color(def.skyMid),bot=new THREE.Color(def.skyBot);
  if(!dark&&opts.day!==false){
    top.lerp(new THREE.Color(0x7ec8f2),.68);
    mid.lerp(new THREE.Color(0xbfe6fa),.58);
    bot.lerp(new THREE.Color(0xffffff),.42);
  }
  const sky=new THREE.Mesh(new THREE.SphereGeometry(72,24,16),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,fog:false,
    uniforms:{top:{value:top},mid:{value:mid},bot:{value:bot}},
    vertexShader:'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying vec3 vP;uniform vec3 top;uniform vec3 mid;uniform vec3 bot;'+
      'void main(){float h=normalize(vP).y;vec3 c=h>0.12?mix(mid,top,smoothstep(0.12,0.75,h)):mix(bot,mid,smoothstep(-0.25,0.12,h));'+
      'float d=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-0.5)/255.0;gl_FragColor=vec4(c+d,1.0);}'
  }));
  sky.renderOrder=-10;sky.frustumCulled=false;scene.add(sky);
  /* 雲（InstancedMesh 1ドローコール） */
  const cloudMat=new THREE.MeshToonMaterial({color:def.cloud,gradientMap:getGradientMap(),transparent:true,opacity:.92});
  const count=S.softwareGL?22:40;
  const clouds=new THREE.InstancedMesh(new THREE.SphereGeometry(1,10,8),cloudMat,count);
  clouds.castShadow=false;clouds.receiveShadow=false;clouds.frustumCulled=false;
  const dummy=new THREE.Object3D(),rng=seeded(9917);
  for(let i=0;i<count;i++){
    const a=rng()*Math.PI*2,r=30+rng()*28;
    dummy.position.set(Math.cos(a)*r,13+rng()*10,Math.sin(a)*r);
    dummy.scale.set(2.8+rng()*3.6,.8+rng()*.6,1.6+rng()*1.5);
    dummy.rotation.set(0,rng()*Math.PI,0);dummy.updateMatrix();
    clouds.setMatrixAt(i,dummy.matrix);
  }
  clouds.instanceMatrix.needsUpdate=true;scene.add(clouds);
  const camera=new THREE.PerspectiveCamera(opts.fov??46,1,.1,190);
  return{scene,camera,clouds,sun,hemi};
}
function attachShowcase(mode,wrapId){
  const wrap=el(wrapId);if(!wrap||!V.renderer)return false;
  if(V.renderer.domElement.parentElement!==wrap)wrap.insertBefore(V.renderer.domElement,wrap.firstChild);
  V.mode=mode;resizeShowcase();startShowcaseLoop();
  return true;
}
function resizeShowcase(){
  if(!V.renderer||!V.mode)return;
  const wrapId={title:'mr3d-title-wrap',map:'mr3d-map-wrap',view:'mr3d-view-wrap'}[V.mode];
  const wrap=el(wrapId);if(!wrap)return;
  const w=Math.max(1,wrap.clientWidth),h=Math.max(1,wrap.clientHeight);
  if(w<10||h<10)return;
  const pr=S.softwareGL?1:Math.min(window.devicePixelRatio||1,1.75);
  const key=V.mode+'|'+w+'x'+h+'|'+pr;
  if(V._sizeKey===key)return;
  V._sizeKey=key;
  V.renderer.setPixelRatio(pr);
  V.renderer.setSize(w,h,false);
  const st=V[V.mode];if(st&&st.camera){st.camera.aspect=w/h;st.camera.updateProjectionMatrix()}
}
function startShowcaseLoop(){
  if(V.raf)return;
  V.last=performance.now();
  V.raf=requestAnimationFrame(showcaseLoop);
}
function stopShowcase(){
  if(V.raf)cancelAnimationFrame(V.raf);
  V.raf=0;V.mode='';
}
function showcaseLoop(now){
  V.raf=requestAnimationFrame(showcaseLoop);
  const st=V.mode?V[V.mode]:null;
  if(!st||!st.ready){stopShowcase();return}
  /* ソフトウェアGLでは描画を強く間引く（メインスレッドを塞がない） */
  if(S.softwareGL&&now-V.lastRender<200)return;
  V.lastRender=now;
  const dt=Math.min(.05,(now-V.last)/1000||.016);V.last=now;V.elapsed+=dt;
  if(V.mode==='title')updateTitleScene(dt);
  else if(V.mode==='map')updateMapScene(dt);
  else if(V.mode==='view')updateViewScene(dt);
  resizeShowcase();
  PWStage.draw(S.THREE, V.renderer, st.scene, st.camera, 'rpg');
  V.stats[V.mode].drawCalls=V.renderer.info.render.calls;
  V.stats[V.mode].triangles=V.renderer.info.render.triangles;
}
/* ---------- タイトル3D：草原ジオラマ＋御三家 ---------- */
async function titleEnter(){
  const wrap=el('mr3d-title-wrap');if(!wrap)return;
  const ok=await ensureReady();
  if(!ok||S.failed){showcaseFail();return}
  if(!initShowcaseRenderer())return;
  if(!V.title){
    if(curScreen!=='sc-title')return;
    V.title=buildTitleScene();
  }
  const note=el('mr3d-title-note');if(note)note.hidden=true;
  if(curScreen!=='sc-title')return;
  wrap.classList.add('on');
  const sc=el('sc-title');if(sc)sc.classList.add('mr3d-on');
  attachShowcase('title','mr3d-title-wrap');
  if(!V.title.observer){
    V.title.observer=new ResizeObserver(frameTitle);
    V.title.observer.observe(el('mr3d-title-space'));
  }
  frameTitle();
}
function frameTitle(){
  if(V.mode!=='title'||!V.title)return;
  const area=el('mr3d-title-space').getBoundingClientRect();
  const full=el('mr3d-title-wrap').getBoundingClientRect();
  if(area.width<1||area.height<1||!full.width)return;
  // Use an off-axis projection. Characters stay upright and never orbit under a button.
  const camera=V.title.camera;
  const px=Math.min(area.width/7.95,area.height/5.6,98);
  camera.fov=2*Math.atan(full.height/(2*px*14.6))*180/Math.PI;
  camera.setViewOffset(full.width,full.height,full.left+full.width/2-area.left-area.width/2,
    full.top+full.height/2-area.top-area.height*(full.width>full.height?.555:.5),full.width,full.height);
  camera.updateProjectionMatrix();
}
/* A single indexed canopy per species. Branches split into trailing sprays;
   root and branch-tip values are distinct even on the low shadow setting. */
function groveGeometry(){
  const T=S.THREE,p=[],c=[],indices=[];
  function vertex(x,y,z,color){
    p.push(x,y,z);c.push(color.r,color.g,color.b);return p.length/3-1;
  }
  function face(a,b,d){indices.push(a,b,d)}
  function mesh(parent,transforms,metal=false){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(c,3));
    geo.setIndex(indices);geo.computeVertexNormals();
    const opts={vertexColors:true,side:T.DoubleSide};
    const mat=metal?new T.MeshStandardMaterial({...opts,metalness:.68,roughness:.28}):new T.MeshLambertMaterial(opts);
    mat.userData.fieldOwn=true;
    const m=transforms?new T.InstancedMesh(geo,mat,transforms.length):new T.Mesh(geo,mat);
    if(transforms){
      const o=new T.Object3D();
      transforms.forEach(({x,y,z,s,ry,tint,sy},i)=>{
        o.position.set(x,y,z);o.scale.set(s,sy??s,s);o.rotation.y=ry;
        o.updateMatrix();m.setMatrixAt(i,o.matrix);
        if(tint)m.setColorAt(i,tint);
      });
    }
    if(transforms)m.computeBoundingSphere();
    m.receiveShadow=true;parent.add(m);
    return m;
  }
  return {vertex,face,mesh};
}
function firGrove(parent,places){
  if(!places.length)return;
  const T=S.THREE,rnd=seeded(6681),{vertex,face,mesh}=groveGeometry();
  const bark=new T.Color(0x673d2b),wood=new T.Color(0xc2814b);
  for(let i=0;i<=7;i++){
    const a=i*2*Math.PI/7,x=Math.cos(a),z=Math.sin(a);
    const j=vertex(x*.058,-.04,z*.058,bark);
    vertex(x*.021,.84,z*.021,wood);
    if(i){face(j-2,j-1,j);face(j,j-1,j+1)}
  }
  for(let layer=0;layer<7;layer++){
    const t=layer/7,n=9-Math.floor(layer/2),r=.33*(1-.79*t),h=.18+.80*t;
    const dark=new T.Color(0x143c39).lerp(new T.Color(0x45704c),t);
    const tip=new T.Color(0x568449).lerp(new T.Color(0xb3c760),t);
    const center=vertex(0,h+.25-t*.10,0,dark);
    for(let j=0;j<n;j++){
      const a=Math.PI*2*j/n+layer*2.4,w=3.6/n,d=r*(.85+rnd()*.23);
      const point=(a,f,y,col)=>vertex(Math.cos(a)*d*f,h+y,Math.sin(a)*d*f,col);
      const l=point(a-w,.72,0,dark),rgt=point(a+w,.72,0,dark),
            mid=point(a,.57,.056,tip.clone().multiplyScalar(.72)),
            end=point(a,1.08,-.04+rnd()*.1,tip.clone().multiplyScalar(.62+rnd()*.48));
      face(center,mid,l);face(center,rgt,mid);face(l,mid,end);face(mid,rgt,end);
      if(layer<4)face(l,end,point(a-w*.7,.92,-.03,tip));
    }
  }
  const m=mesh(parent,places);m.castShadow=places.length<60;
}
/* Sculpted perennial patches. The petals and the pointed, bent leaves use
   separate normals. A cluster has one local origin for contact with terrain. */
function wildflowers(parent,places){
  if(!places.length)return;
  const T=S.THREE,rnd=seeded(1802),{vertex,face,mesh}=groveGeometry();
  const stem=new T.Color(0x457131),leaf=new T.Color(0xa2bf58),gold=new T.Color(0xffbe39);
  for(let i=0;i<19;i++){
    const a=i*2.4,r=.39*Math.sqrt(rnd()),x=r*Math.cos(a),z=r*Math.sin(a);
    const h=.12+rnd()*.23;
    const p=vertex(x-.02,0,z,stem);
    vertex(x+.02,0,z,stem);vertex(x+.11*Math.cos(a),h,z+.15*Math.sin(a),leaf);
    face(p,p+2,p+1);
    if(i>=6)continue;
    const pink=i%3?0xfff3db:0xff5250;
    const m=vertex(x,h,z,gold);
    face(p,p+1,m);
    for(let j=0;j<5;j++){
      const angle=j*Math.PI*.4;
      const v=(t,r,y)=>vertex(x+Math.cos(t)*r,h+y,z+Math.sin(t)*r,new T.Color(pink));
      const left=v(angle-.51,.074,.026),right=v(angle+.51,.074,.026),tip=v(angle,.106,.039);
      face(m,right,left);face(left,right,tip);
    }
  }
  const flowers=mesh(parent,places);
  // Warm bounce light inside the leaf whorls keeps the stems out of black.
  flowers.material.emissive.setHex(0x4a4c24);
}
/* Layered, ridged mountain walls with a valley through the middle.
   The high slopes are painted in cooler rock and snow tones. */
function alpinePass(parent,scale=1){
  const T=S.THREE,rnd=seeded(1107),{vertex,face,mesh}=groveGeometry();
  const treeLine=[];
  for(let row=0;row<3;row++){
    const base=[0x344e71,0x335568,0x1d4546][row];
    for(let j=0;j<=9;j++)for(let i=0;i<=120;i++){
      const t=j/9,x=(i-60)*.5,edge=Math.min(1,Math.abs(x)/11);
      const f=x*.35+row*7.13;
      const peak=6.8+edge*4.2+Math.sin(f)*1.85+Math.sin(f*2.25)*.67+Math.sin(f*5.4)*.41+rnd()*.84-row*3;
      const y=j===0?-28:-3.8+(peak+3.8)*t;
      const z=-24+row*8-9*t+(Math.sin(f*3.15)*.69+Math.sin(f*1.94)*.38+rnd()*.32);
      const color=new T.Color(base).multiplyScalar(.75+.36*rnd()).lerp(new T.Color(0xf6c894),Math.max(0,(y-9.3)*.055));
      const k=vertex(x*scale,y*scale,z*scale,color);
      if(i&&j){face(k-122,k-121,k);face(k-122,k,k-1)}
      if(row===2&&j===5&&i%2===0){
        treeLine.push({x:x*scale,y:(y-.45)*scale,z:z*scale,s:(1.5+rnd()*2.7)*scale,ry:f,
          tint:new T.Color(0x7cabc8)});
      }
    }
  }
  mesh(parent);firGrove(parent,treeLine);
}
/* Brass astrolabe above the central pass. Joined curved strips give the ribs
   a different reflected colour on either side of each crest. */
function astrolabe(parent){
  const T=S.THREE,{vertex,face,mesh}=groveGeometry();
  const brass=new T.Color(0xb35e1f),lit=new T.Color(0xffdc75),gold=new T.Color(0xed9a37);
  function sweep(n,curve){
    for(let i=0;i<=n;i++){
      const [x,y,z,w,a]=curve(i/n);
      const j=vertex(x-w*Math.cos(a),y-w*Math.sin(a),z,brass);
      vertex(x,y,z+w*.74,lit);vertex(x+w*Math.cos(a),y+w*Math.sin(a),z,gold);
      if(i){face(j-3,j-2,j);face(j,j-2,j+1);face(j-2,j-1,j+1);face(j+1,j-1,j+2)}
    }
  }
  for(let s of [-1,1]){
    for(let j=0;j<3;j++){
      sweep(18,t=>[s*(.14+t*(2.18+j*.55)),2.65-j*.3+t*t*(.88-j*.19)-.65*t*(1-t),-4.45,
        .014+Math.sin(Math.PI*t)*.101,Math.PI/2+s*t*.35]);
    }
    sweep(22,t=>[s*(.24+1.25*t*t),2.65-2.52*t,-4.5+.29*t,.12+.1*t,0]);
  }
  for(let [r,w] of [[.49,.06],[.73,.023],[.88,.034]])sweep(48,t=>{
    const a=t*Math.PI*2;return [r*Math.cos(a),3.55+r*Math.sin(a),-4.6,w,a];
  });
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12;
    sweep(4,t=>[Math.cos(a)*(.55+t*(i%3?.21:.67)),3.55+Math.sin(a)*(.55+t*(i%3?.21:.67)),-4.55,.057*Math.sin(t*Math.PI),a+Math.PI/2]);
  }
  mesh(parent,null,true);
  const jewel=new T.Mesh(new T.OctahedronGeometry(.39),new T.MeshStandardMaterial({color:0xffedbc,emissive:0xffb941,emissiveIntensity:.7,metalness:.28,roughness:.24}));
  jewel.position.set(0,3.55,-4.45);parent.add(jewel);
}
function buildTitleScene(){
  const THREE=S.THREE;
  const base=makeShowcaseScene('meadow',{shadowHalf:10,fogNear:22,fogFar:55});
  base.scene.fog.color.setHex(0x385b7b);
  base.hemi.color.setHex(0xc9daff);
  base.hemi.groundColor.setHex(0x675847);
  base.sun.color.setHex(0xffdea0);base.sun.intensity=2.55;
  base.sun.position.set(-8,8,4);
  // Keep the highest contrast in the center of the landscape.
  const palette=base.scene.children.find(o=>o.material?.uniforms?.top)?.material.uniforms;
  if(palette){
    palette.top.value.setHex(0x172949);palette.mid.value.setHex(0x5a87ad);palette.bot.value.setHex(0x1c3d49);
  }
  const g=new THREE.Group();g.position.y=1.55;base.scene.add(g);
  alpinePass(g);astrolabe(g);
  const rng=seeded(20261211),island=new THREE.Group();g.add(island);
  cyl(island,0x423427,6.4,4.6,1.5,0,-.78,0,{seg:48});
  cyl(island,0x344c2c,6.35,6.31,.34,0,-.05,0,{seg:48});
  cyl(island,0x133344,6.40,6.15,.44,0,-.39,0,{seg:48});
  torus(island,0xe6a343,6.42,.082,0,.078,0,{rx:Math.PI/2,seg:96});
  torus(island,0xe8c66e,6.42,.036,0,-.23,0,{rx:Math.PI/2,seg:96});
  mergeVertexColored(island,null);
  island.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=true}});
  // A continuous meadow. UVs are not needed: spatial albedo variation
  // and occlusion under the conifers are baked on the actual landform.
  const conifers=[],flowers=[];
  for(let i=0;i<28;i++){
    const a=i/27*4.18-.53,r=5.1+rng()*.88,x=Math.cos(a)*r,z=-Math.sin(a)*r;
    if(Math.abs(x)<1.63||z>1.3)continue;
    conifers.push({x,y:.08,z,s:1.5+rng()*2.05,ry:a*3,tint:new THREE.Color(i%6===0?0xffba61:0xdde6cf)});
  }
  const lawn=new THREE.RingGeometry(0,6.39,91,35);
  lawn.rotateX(-Math.PI*.5);
  const lp=lawn.attributes.position,lc=[];
  for(let i=0;i<lp.count;i++){
    const x=lp.getX(i),z=lp.getZ(i);
    const m=Math.sin(x*1.9+z*2.5)+Math.cos(z*2-x);
    const h=.13+Math.max(0,-z)*.039*(1+m*.23);
    lp.setY(i,h);
    const cover=conifers.reduce((a,p)=>Math.max(a,1-((x-p.x-.38)**2+(z-p.z+.26)**2)*.54),0);
    const tint=new THREE.Color(0x456527).lerp(new THREE.Color(0xb3b561),.32+m*.14).multiplyScalar((.8+rng()*.34)*(1-.65*cover));
    lc.push(tint.r,tint.g,tint.b);
  }
  lawn.computeVertexNormals();lawn.setAttribute('color',new THREE.Float32BufferAttribute(lc,3));
  const sod=new THREE.Mesh(lawn,new THREE.MeshLambertMaterial({vertexColors:true}));sod.receiveShadow=true;g.add(sod);
  firGrove(g,conifers);
  for(let i=0;i<181;i++){
    const a=rng()*Math.PI*2,r=2.1+rng()*3.82,x=Math.cos(a)*r,z=Math.sin(a)*r;
    if(z>0&&z<3.2&&Math.abs(x)<3.02)continue;
    flowers.push({x,z,y:.13+Math.max(0,-z)*.039,s:.46+rng()*.7,ry:i*2.4,tint:new THREE.Color(i%3?0xffaaa0:0xffefd0)});
  }
  wildflowers(g,flowers);
  // The title trio needs a contact shadow even with shadow maps disabled.
  const contact=new THREE.PlaneGeometry(2.35,1.65,12,12);
  const coords=contact.attributes.uv,alpha=[];
  for(let i=0;i<coords.count;i++){
    const a=Math.max(0,1-4*((coords.getX(i)-.5)**2+(coords.getY(i)-.5)**2));
    alpha.push(.017,.044,.062,a*a*.68);
  }
  contact.setAttribute('color',new THREE.Float32BufferAttribute(alpha,4));
  const pads=new THREE.InstancedMesh(contact,new THREE.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false}),3);
  pads.receiveShadow=false;g.add(pads);
  /* 御三家（パフモ／ドラコ／ルメッシュ）が佇む */
  const mons=[];
  [['A',-2.15,1.55,.92],['B',0,2.15,1.05],['C',2.15,1.55,.92]].forEach(([sp,x,z,s],i)=>{
    const anchor=new THREE.Matrix4().makeRotationX(-Math.PI/2);
    pads.setMatrixAt(i,anchor.setPosition(x,.143,z));
    const model=buildMonster(sp);
    mergeVertexColored(model,animatedPartsSet(model));
    model.scale.setScalar(s);
    model.position.set(x,.12,z);
    model.rotation.y=(i-1)*-.22;
    model.traverse(o=>{if(o.isMesh)o.castShadow=true});
    animatedPartsSet(model).forEach(o=>{if(o.isMesh)o.castShadow=false});
    g.add(model);
    mons.push({model,sp,phase:i*1.7,baseY:.12,baseYaw:model.rotation.y});
  });
  /* アストロラーベの金粉を1ドローコールにまとめる */
  const starGeo=new THREE.BufferGeometry(),sp=[];
  const srng=seeded(31337);
  for(let i=0;i<140;i++){
    const a=srng()*Math.PI*2,r=.55+srng()*3.42;
    sp.push(Math.cos(a)*r,5+Math.sin(a)*r*.59,srng()*3-5);
  }
  starGeo.setAttribute('position',new THREE.Float32BufferAttribute(sp,3));
  const stars=new THREE.Points(starGeo,new THREE.PointsMaterial({color:0xfff2c8,size:.094,fog:false,transparent:true,opacity:.72,depthWrite:false}));
  base.scene.add(stars);
  return{...base,group:g,mons,ready:true};
}
function updateTitleScene(dt){
  const t=V.title;if(!t)return;
  const time=V.elapsed;
  if(t.clouds)t.clouds.rotation.y=time*.005;
  t.mons.forEach(m=>{
    const anim=M[m.sp]?M[m.sp].anim:'anim-bounce';
    let y=m.baseY,rz=0;
    if(anim==='anim-float'){y+=.3+Math.sin(time*2.1+m.phase)*.11;rz=Math.sin(time*1.7+m.phase)*.05}
    else if(anim==='anim-dance'){y+=Math.abs(Math.sin(time*5.4+m.phase))*.14;rz=Math.sin(time*5.4+m.phase)*.1}
    else{y+=Math.abs(Math.sin(time*4.2+m.phase))*.15;rz=Math.sin(time*4.2+m.phase)*.04}
    m.model.position.y=y;m.model.rotation.z=rz;
    m.model.rotation.y=m.baseYaw+Math.sin(time*.7+m.phase)*.16;
    animateModelParts(m.model,time+m.phase,1);
  });
  t.camera.position.set(0,6.65,15.9);
  t.camera.lookAt(0,2.94,1.8);
}
/* ---------- ワールドマップ3Dジオラマ ---------- */
function mapWorldPos(loc){
  return{x:(loc.mapPos.x-178)/27,z:(loc.mapPos.y-248)/27};
}
function mapHeightAt(x,z){
  let h=S.noise2D(x*.32+4.7,z*.32+9.1)*.34+S.noise2D(x*.9+1.3,z*.9+6.2)*.12;
  /* 火山（ヒバナ）と高原（オウカン）、幽霊タワー周辺を持ち上げる */
  const bumps=[['glen',2.5,2.6],['sekiei',1.7,2.4],['haunted',.9,1.9],['iwayard',1.0,2.0],['route4',1.2,2.2]];
  bumps.forEach(([id,amp,r])=>{
    const loc=LOCS.find(l=>l.id===id);if(!loc)return;
    const p=mapWorldPos(loc),d=Math.hypot(x-p.x,z-p.z);
    h+=amp*Math.exp(-(d*d)/(r*r));
  });
  /* 島の縁は海へ落とす */
  const edge=Math.max(Math.abs(x)/6.6,Math.abs(z)/9.6);
  if(edge>.78)h-=(edge-.78)*7.5;
  return h;
}
async function mapEnter(){
  const wrap=el('mr3d-map-wrap');if(!wrap)return;
  const ok=await ensureReady();
  if(!ok||S.failed){showcaseFail();return}
  if(!initShowcaseRenderer())return;
  if(!V.map){
    const templates=await loadPropTemplates();
    V.map=buildMapScene(templates);
  }
  if(curScreen!=='sc-map')return;
  const note=el('mr3d-map-note');if(note)note.hidden=true;
  wrap.classList.add('on');
  const sc=el('sc-map');if(sc)sc.classList.add('mr3d-on');
  refreshMapPins();
  selectMapLoc(V.map.selectedId||G.currentLoc,false);
  attachShowcase('map','mr3d-map-wrap');
}
function buildMapScene(templates){
  const THREE=S.THREE;
  const base=makeShowcaseScene('meadow',{shadowHalf:12,fov:44,fogNear:34,fogFar:95});
  const g=new THREE.Group();base.scene.add(g);
  /* 地形（頂点カラー: 最寄り場所のパレットで色分け） */
  const W=15.5,D=22,segX=62,segZ=88;
  const geo=new THREE.PlaneGeometry(W,D,segX,segZ);geo.rotateX(-Math.PI/2);
  const pos=geo.attributes.position,colors=new Float32Array(pos.count*3);
  const cTmp=new THREE.Color(),cA=new THREE.Color();
  const locPts=LOCS.map(loc=>({loc,p:mapWorldPos(loc),pal:FIELD_PAL[fieldEnvKey(loc)]}));
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),h=mapHeightAt(x,z);
    pos.setY(i,h);
    let best=null,bd=1e9;
    locPts.forEach(o=>{const d=(x-o.p.x)**2+(z-o.p.z)**2;if(d<bd){bd=d;best=o}});
    const n=S.noise2D(x*1.15+3.3,z*1.15+9.2)*.5+.5;
    cTmp.setHex(best.pal.grass[0]).lerp(cA.setHex(best.pal.grass[1]),n);
    if(h<.12)cTmp.lerp(cA.setHex(0xe8d8a8),clamp((.12-h)*2.4,0,.85)); /* 砂浜 */
    if(h>1.55)cTmp.lerp(cA.setHex(0x8a8f9a),clamp((h-1.55)*.55,0,.8)); /* 岩肌 */
    if(h>2.6)cTmp.lerp(cA.setHex(0xffffff),clamp((h-2.6)*.8,0,.75)); /* 雪 */
    colors[i*3]=cTmp.r;colors[i*3+1]=cTmp.g;colors[i*3+2]=cTmp.b;
  }
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
  geo.computeVertexNormals();
  const terrain=new THREE.Mesh(geo,vertexColorMaterial());
  terrain.receiveShadow=true;g.add(terrain);
  /* 海 */
  const sea=new THREE.Mesh(new THREE.CircleGeometry(46,40),
    new THREE.MeshToonMaterial({color:0x1a7fc8,gradientMap:getGradientMap(),transparent:true,opacity:.88,emissive:0x0a3a5c,emissiveIntensity:.3}));
  sea.rotation.x=-Math.PI/2;sea.position.y=-.55;sea.receiveShadow=true;g.add(sea);
  /* 島の土台（金縁） */
  const baseDisc=cyl(g,0x6e4a2e,8.6,6.4,1.6,0,-1.55,0,{seg:40});
  baseDisc.scale.z=1.42;baseDisc.castShadow=false;
  const trim=torus(g,0xe8b93c,8.55,.1,0,-.78,0,{rx:Math.PI/2,emissive:0x8a6408,ei:.35});
  trim.scale.set(1,1.42,1);trim.castShadow=false;
  /* 道（進行順の場所を結ぶリボン） */
  const pathGroup=new THREE.Group();g.add(pathGroup);
  for(let i=0;i<LOCS.length-1;i++){
    const a=mapWorldPos(LOCS[i]),b=mapWorldPos(LOCS[i+1]);
    const steps=14;
    for(let s=0;s<steps;s++){
      const t0=s/steps,t1=(s+1)/steps;
      const x0=lerp(a.x,b.x,t0),z0=lerp(a.z,b.z,t0),x1=lerp(a.x,b.x,t1),z1=lerp(a.z,b.z,t1);
      limb(pathGroup,0xd8c090,x0,mapHeightAt(x0,z0)+.07,z0,x1,mapHeightAt(x1,z1)+.07,z1,.13);
    }
  }
  mergeVertexColored(pathGroup,null);
  pathGroup.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=true}});
  /* 樹木・岩などの散布（ピンと道を避ける） */
  const rng=seeded(555001);
  const put={};const add=(name,x,z,s)=>{(put[name]=put[name]||[]).push({x,y:mapHeightAt(x,z)-.03,z,ry:rng()*Math.PI*2,s})};
  const nearPin=(x,z,r)=>locPts.some(o=>Math.hypot(x-o.p.x,z-o.p.z)<r);
  for(let i=0;i<150;i++){
    const x=(rng()-.5)*13.4,z=(rng()-.5)*19.6,h=mapHeightAt(x,z);
    if(h<.05||nearPin(x,z,1.05))continue;
    const r=rng();
    if(h>1.7){if(r<.6)add(rng()<.5?'rock_largeA':'rock_tallA',x,z,1.3+rng())}
    else if(r<.52)add(['tree_oak','tree_default','tree_fat','tree_pineRoundA','tree_small'][(rng()*5)|0],x,z,1.05+rng()*.65);
    else if(r<.68)add(['plant_bush','plant_bushSmall'][(rng()*2)|0],x,z,1.2+rng()*.6);
    else if(r<.8)add(['flower_redA','flower_yellowA','flower_purpleA'][(rng()*3)|0],x,z,1.1+rng()*.5);
    else if(r<.88)add('rock_smallA',x,z,1.1+rng()*.7);
  }
  /* 火山の噴煙口まわりの岩と、リーグのオベリスク */
  const glen=mapWorldPos(LOCS.find(l=>l.id==='glen'));
  for(let i=0;i<7;i++){const a=rng()*Math.PI*2;add('rock_largeC',glen.x+Math.cos(a)*1.5,glen.z+Math.sin(a)*1.5,1.2+rng()*.8)}
  const sek=mapWorldPos(LOCS.find(l=>l.id==='sekiei'));
  add('statue_obelisk',sek.x-1.1,sek.z+.7,2.2);add('statue_obelisk',sek.x+1.1,sek.z+.7,2.2);
  Object.entries(put).forEach(([name,list])=>{
    const small=/flower|plant_bush/.test(name);
    placeInstances(g,templates,name,list,{cast:!small});
  });
  /* 場所ピン＋ラベル */
  const pins={},hitMeshes=[];
  const typeCol={town:0xe8a83a,route:0x57b85e,gym:0xe84a5a,cave:0x8a7ad8,dungeon:0x7a4fd8,league:0xffd94a};
  LOCS.forEach(loc=>{
    const p=mapWorldPos(loc),h=mapHeightAt(p.x,p.z);
    const pin=new THREE.Group();pin.position.set(p.x,h,p.z);
    const col=typeCol[loc.type]||0x57b85e;
    const head=sph(pin,col,.34,0,1.02,0,1,1,1,{emissive:col,ei:.28});
    cone(pin,col,.3,.78,0,.52,0,{rx:Math.PI,emissive:col,ei:.18});
    sph(pin,0xffffff,.15,0,1.02,.24,1,1,.55,{emissive:0xffffff,ei:.25});
    /* ピン本体は1メッシュに統合（状態はマテリアルの色味で表す） */
    const pinMesh=mergeVertexColored(pin,null);
    if(pinMesh){pinMesh.castShadow=false;pinMesh.receiveShadow=false}
    const ring=torus(pin,0xffd94a,.52,.055,0,.1,0,{rx:Math.PI/2,emissive:0x8a6408,ei:.5});
    ring.visible=false;ring.castShadow=false;
    const label=makeLabel(loc.name,{h:.5});
    label.position.y=1.78;pin.add(label);
    const hit=new THREE.Mesh(new THREE.SphereGeometry(.78,10,8),
      new THREE.MeshBasicMaterial({visible:false}));
    hit.position.y=.95;hit.userData.locId=loc.id;pin.add(hit);hitMeshes.push(hit);
    g.add(pin);
    pins[loc.id]={pin,pinMesh,ring,label,loc,baseY:h};
  });
  /* 現在地アバター */
  const avatar=buildChibi({cap:0xe84a5a,top:0x2a9db8,bottom:0x3a4a72,hair:0x4a2f1d,backpack:0xe8a83a});
  avatar.scale.setScalar(.72);
  avatar.traverse(o=>{if(o.isMesh)o.castShadow=false});
  g.add(avatar);
  const st={...base,group:g,pins,hitMeshes,avatar,ready:true,
    yaw:0,pitch:.8,dist:19,selectedId:null,travel:null,
    drag:{id:null,x:0,y:0,moved:0},pinch:0};
  bindMapPointer(st);
  return st;
}
function refreshMapPins(){
  const st=V.map;if(!st)return;
  if(!V.pinMats){
    const mk=tint=>{const m=vertexColorMaterial().clone();m.color.setHex(tint);return m};
    V.pinMats={normal:mk(0xffffff),locked:mk(0x59636f),current:mk(0xffe9a8)};
  }
  LOCS.forEach(loc=>{
    const o=st.pins[loc.id];if(!o)return;
    const unlocked=isLocUnlocked(loc),current=G.currentLoc===loc.id;
    if(o.pinMesh)o.pinMesh.material=current?V.pinMats.current:unlocked?V.pinMats.normal:V.pinMats.locked;
    o.ring.visible=current;
    o.label.material.opacity=unlocked?1:.55;
    o.pin.scale.setScalar(current?1.18:1);
  });
  const cur=LOCS.find(l=>l.id===G.currentLoc);
  if(cur&&st.avatar&&!st.travel){
    const p=mapWorldPos(cur);
    st.avatar.position.set(p.x+.62,mapHeightAt(p.x+.62,p.z+.3),p.z+.3);
    st.avatar.rotation.y=-.5;
  }
}
function selectMapLoc(locId,announce=true){
  const st=V.map,loc=LOCS.find(l=>l.id===locId);
  if(!loc)return;
  if(st)st.selectedId=locId;
  const unlocked=isLocUnlocked(loc),current=G.currentLoc===locId;
  const gymDone=loc.trainers&&loc.trainers.filter(t=>t.badge).every(t=>G.defeatedTrainers.includes(t.id));
  el('map-info-emoji').textContent=loc.emoji;
  el('map-info-name').textContent=loc.name;
  const badge=el('map-info-badge');
  badge.textContent=current?'現在地':!unlocked?'🔒 まだ行けない':gymDone&&loc.gymBadge?'✅ バッジ獲得':loc.gymBadge?loc.gymBadge.emoji+' '+loc.gymBadge.name:'';
  badge.style.display=badge.textContent?'':'none';
  el('map-info-desc').textContent=loc.desc+(loc.wild&&loc.wild.length?'　出るモンスター：'+loc.wild.map(w=>M[w.sp]?.name||'?').join('・'):'');
  const go=el('map-info-go');
  go.textContent=current?'ここを開く':'ここへ行く';
  go.disabled=!unlocked;
  go.onclick=()=>{
    if(!unlocked)return;
    if(!current&&st){
      const from=LOCS.find(l=>l.id===G.currentLoc);
      if(from)st.travel={from:mapWorldPos(from),to:mapWorldPos(loc),t0:performance.now(),dur:560};
    }
    el('map-info').classList.remove('on');
    clickMapNode(locId); /* 移動・到着・画面遷移は既存ロジック */
    setTimeout(()=>{if(V.map){V.map.travel=null;refreshMapPins()}},700);
  };
  el('map-info-close').onclick=()=>el('map-info').classList.remove('on');
  el('map-info').classList.add('on');
  if(announce&&typeof sfx==='function')sfx('select');
}
function bindMapPointer(st){
  const wrap=el('mr3d-map-wrap');if(!wrap||wrap.dataset.mrBound)return;
  wrap.dataset.mrBound='1';
  const pointers=new Map();
  wrap.addEventListener('pointerdown',e=>{
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    st.drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0};
    try{wrap.setPointerCapture(e.pointerId)}catch(_){/* noop */}
  });
  wrap.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    const prev=pointers.get(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){
      const pts=[...pointers.values()];
      const d=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
      if(st.pinch>0)st.dist=clamp(st.dist*st.pinch/Math.max(1,d),12.5,25);
      st.pinch=d;st.drag.moved=99;
      return;
    }
    if(st.drag.id!==e.pointerId)return;
    const dx=e.clientX-prev.x,dy=e.clientY-prev.y;
    st.drag.moved+=Math.abs(dx)+Math.abs(dy);
    if(st.drag.moved>7){
      st.yaw=clamp(st.yaw-dx*.005,-.85,.85);
      st.pitch=clamp(st.pitch-dy*.004,.62,1.22);
    }
  });
  const end=e=>{
    const wasTap=pointers.size===1&&st.drag.id===e.pointerId&&st.drag.moved<=7;
    pointers.delete(e.pointerId);
    if(pointers.size<2)st.pinch=0;
    if(wasTap)pickMapPin(st,e);
    st.drag.id=null;
  };
  wrap.addEventListener('pointerup',end);
  wrap.addEventListener('pointercancel',end);
  wrap.addEventListener('wheel',e=>{
    e.preventDefault();
    st.dist=clamp(st.dist*(e.deltaY>0?1.09:.92),12.5,25);
  },{passive:false});
  wrap.addEventListener('contextmenu',e=>e.preventDefault());
}
function pickMapPin(st,e){
  const wrap=el('mr3d-map-wrap'),rect=wrap.getBoundingClientRect();
  const THREE=S.THREE;
  const ndc=new THREE.Vector2(((e.clientX-rect.left)/rect.width)*2-1,-((e.clientY-rect.top)/rect.height)*2+1);
  const ray=new THREE.Raycaster();
  ray.setFromCamera(ndc,st.camera);
  const hits=ray.intersectObjects(st.hitMeshes,false);
  if(hits.length)selectMapLoc(hits[0].object.userData.locId);
  else el('map-info').classList.remove('on');
}
function updateMapScene(dt){
  const st=V.map;if(!st)return;
  const time=V.elapsed;
  if(st.clouds)st.clouds.rotation.y=time*.004;
  /* ピンの浮遊＋選択ピンの強調 */
  Object.values(st.pins).forEach((o,i)=>{
    const sel=st.selectedId===o.loc.id;
    o.pin.position.y=o.baseY+Math.sin(time*2.2+i*1.3)*.07+(sel?.22:0);
    const s=(G.currentLoc===o.loc.id?1.18:1)*(sel?1.14:1);
    o.pin.scale.setScalar(s);
  });
  /* 移動アニメーション（既存の560ms移動に同期） */
  if(st.travel&&st.avatar){
    const t=clamp((performance.now()-st.travel.t0)/st.travel.dur,0,1);
    const e=1-Math.pow(1-t,3);
    const x=lerp(st.travel.from.x,st.travel.to.x,e)+.62;
    const z=lerp(st.travel.from.z,st.travel.to.z,e)+.3;
    st.avatar.position.set(x,mapHeightAt(x,z)+Math.sin(t*Math.PI)*.8,z);
    st.avatar.rotation.y=Math.atan2(st.travel.to.x-st.travel.from.x,st.travel.to.z-st.travel.from.z);
    poseChibi(st.avatar,time*11,.9);
  }else if(st.avatar){
    poseChibi(st.avatar,time*2.2,.13);
  }
  const aspect=st.camera.aspect||1;
  const dist=st.dist*(aspect<.75?1.42:aspect<1.1?1.12:1);
  st.camera.position.set(
    Math.sin(st.yaw)*Math.cos(st.pitch)*dist,
    Math.sin(st.pitch)*dist,
    Math.cos(st.yaw)*Math.cos(st.pitch)*dist);
  st.camera.lookAt(0,.4,0);
}
/* ---------- パーティ/図鑑 3Dモデルビューア（ターンテーブル） ---------- */
let silhouetteMat=null,basicVcMat=null;
function buildViewScene(){
  const THREE=S.THREE;
  const base=makeShowcaseScene('celestial',{shadowHalf:6,fov:42,day:false,fogNear:20,fogFar:70});
  const g=new THREE.Group();base.scene.add(g);
  /* 金縁の台座 */
  const ped=new THREE.Group();g.add(ped);
  cyl(ped,0x2a4470,2.65,3.05,.5,0,-.28,0,{seg:40});
  cyl(ped,0x3d7a4d,2.7,2.65,.18,0,.02,0,{seg:40});
  torus(ped,0xe8b93c,2.68,.07,0,.12,0,{rx:Math.PI/2,emissive:0x8a6408,ei:.4});
  mergeVertexColored(ped,null);
  ped.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=true}});
  const turntable=new THREE.Group();g.add(turntable);
  const st={...base,group:g,turntable,models:[],ready:true,
    yaw:.5,pitch:.27,dist:6.9,focusSp:null,drag:{id:null,x:0,y:0},lastDrag:0};
  bindViewPointer(st);
  return st;
}
function bindViewPointer(st){
  document.addEventListener('pointerdown',e=>{
    const wrap=el('mr3d-view-wrap');
    if(!wrap||V.mode!=='view'||!wrap.contains(e.target))return;
    st.drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    st.lastDrag=performance.now();
  });
  document.addEventListener('pointermove',e=>{
    if(st.drag.id!==e.pointerId||V.mode!=='view')return;
    st.yaw+=(e.clientX-st.drag.x)*.011;
    st.pitch=clamp(st.pitch+(e.clientY-st.drag.y)*.006,.08,.85);
    st.drag.x=e.clientX;st.drag.y=e.clientY;
    st.lastDrag=performance.now();
  });
  const end=e=>{if(st.drag.id===e.pointerId)st.drag.id=null};
  document.addEventListener('pointerup',end);
  document.addEventListener('pointercancel',end);
}
async function viewEnter(sp){
  const wrap=el('mr3d-view-wrap');if(!wrap)return;
  const ok=await ensureReady();
  if(!ok||S.failed){showcaseFail();return}
  if(!initShowcaseRenderer())return;
  if(!V.view)V.view=buildViewScene();
  setViewSpecies(sp);
  attachShowcase('view','mr3d-view-wrap');
}
function setViewSpecies(sp){
  const st=V.view;if(!st||!M[sp])return;
  const THREE=S.THREE;
  st.focusSp=sp;st.yaw=.5;
  /* 既存モデルを破棄 */
  st.models.forEach(m=>{
    st.turntable.remove(m.model);
    m.model.traverse(o=>{if(o.isMesh&&o.geometry)o.geometry.dispose()});
  });
  st.models=[];
  const chain=(typeof evoChain==='function')?evoChain(sp):[sp];
  const focusIdx=Math.max(0,chain.indexOf(sp));
  chain.forEach((csp,i)=>{
    const seen=typeof G!=='undefined'&&G.seen&&G.seen.includes(csp);
    const model=buildMonster(csp);
    mergeVertexColored(model,animatedPartsSet(model));
    if(!seen){
      /* 未発見はシルエット（形だけ見せる） */
      if(!silhouetteMat)silhouetteMat=new THREE.MeshBasicMaterial({color:0x141c2e});
      model.traverse(o=>{if(o.isMesh)o.material=silhouetteMat});
    }
    const off=i-focusIdx;
    const s=off===0?1.02:.6;
    model.scale.setScalar(s);
    model.position.set(off*2.05,.12,off===0?.25:-.75);
    model.rotation.y=off*-.28;
    model.traverse(o=>{if(o.isMesh)o.castShadow=true});
    animatedPartsSet(model).forEach(o=>{if(o.isMesh)o.castShadow=false});
    st.turntable.add(model);
    st.models.push({model,sp:csp,phase:i*1.4,baseY:.12,baseYaw:model.rotation.y,focus:off===0});
  });
  /* 進化チェーンのチップ（タップで主役を切り替え） */
  const chips=el('evo-chips');
  if(chips){
    chips.innerHTML='';
    chain.forEach(csp=>{
      const seen=typeof G!=='undefined'&&G.seen&&G.seen.includes(csp);
      const b=document.createElement('button');
      b.type='button';
      b.className='evo-chip'+(csp===sp?' on':'')+(seen?'':' locked');
      b.textContent=seen?M[csp].name:'？？？';
      b.onclick=()=>{setViewSpecies(csp);if(typeof sfx==='function')sfx('select')};
      chips.appendChild(b);
    });
  }
}
function updateViewScene(dt){
  const st=V.view;if(!st)return;
  const time=V.elapsed;
  if(st.clouds)st.clouds.rotation.y=time*.006;
  /* 触っていない間はゆっくり自動回転 */
  if(st.drag.id===null&&performance.now()-st.lastDrag>2400)st.yaw+=dt*.32;
  st.turntable.rotation.y=st.yaw;
  st.models.forEach(m=>{
    const anim=M[m.sp]?M[m.sp].anim:'anim-bounce';
    let y=m.baseY;
    if(anim==='anim-float')y+=.3+Math.sin(time*2.1+m.phase)*.1;
    else if(anim==='anim-dance')y+=Math.abs(Math.sin(time*5.4+m.phase))*.13;
    else y+=Math.abs(Math.sin(time*4.2+m.phase))*.13;
    m.model.position.y=y;
    animateModelParts(m.model,time+m.phase,1);
  });
  const aspect=st.camera.aspect||1;
  const dist=st.dist*(aspect<.9?1.22:1);
  st.camera.position.set(0,Math.sin(st.pitch)*dist+.7,Math.cos(st.pitch)*dist);
  st.camera.lookAt(0,1.05,0);
}
/* 図鑑詳細（未発見はシルエット＋？？？） */
window.showDexDetail=function(sp){
  const d=M[sp];if(!d)return;
  const seen=G.seen.includes(sp),caught=G.caught.includes(sp);
  const tc=tcol(d.type);
  const body=el('detail-body');if(!body)return;
  body.innerHTML=`<div style="background:${seen?d.bg:'linear-gradient(135deg,#1a2535,#0d1626)'};padding:0 0 14px;text-align:center">
    <div id="mr3d-view-wrap" aria-label="3Dモデルビューア"><div id="mr3d-view-hint">ドラッグで回転</div></div>
    <div class="evo-chips" id="evo-chips"></div>
    <div class="font-black text-lg mt-2 ${seen?'text-gray-900':'text-gray-400'}">${seen?d.name:'？？？'}</div>
    <div style="font-size:8px;font-weight:900;letter-spacing:.15em;color:#888;margin-top:2px">${seen?d.desc:'まだ みつけていない'}</div>
  </div>
  <div class="p-4 space-y-3">
    <div class="flex items-center gap-2 flex-wrap">
      ${seen?`<span class="tbadge" style="background:${tc.bg};color:${tc.t}">${d.type.toUpperCase()}</span>`:''}
      <span class="tbadge" style="background:${caught?'#22c55e':seen?'#3b82f6':'#64748b'};color:#fff">${caught?'✓ つかまえた':seen?'みつけた':'未発見'}</span>
    </div>
    ${seen?`<div class="bg-gray-50 rounded-2xl p-3 space-y-1.5 text-sm text-gray-800">
      <div class="flex justify-between"><span class="text-gray-500">HP</span><span class="font-bold">${d.base.hp}</span></div>
      <div class="flex justify-between"><span class="text-gray-500">こうげき</span><span class="font-bold">${d.base.atk}</span></div>
      <div class="flex justify-between"><span class="text-gray-500">ぼうぎょ</span><span class="font-bold">${d.base.def}</span></div>
      <div class="flex justify-between"><span class="text-gray-500">すばやさ</span><span class="font-bold">${d.base.spd}</span></div>
      <div class="flex justify-between"><span class="text-gray-500">進化チェーン</span><span class="font-bold">${evoChain(sp).map(k=>G.seen.includes(k)?M[k].name:'？？？').join(' → ')}</span></div>
    </div>`:'<div class="text-xs text-gray-400">シルエットだけが図鑑に残っている。フィールドで出会えば姿が分かるはず。</div>'}
  </div>`;
  const ov=el('ov-detail');
  ov.classList.remove('hidden');ov.classList.add('flex');
  if(typeof sfx==='function')sfx('select');
  viewEnter(sp);
};
/* ---------- 既存進行への接続（表示層のみ） ---------- */
window.__MR3D={
  state:S,species:SPECIES.slice(),ensureReady,buildMonster,syncFromBattle,
  attack,hit,faint,enter,enterBoth,recall,flee,startCapture,startEvolution,stopEvolution,
  envKeyForBattle,buildEnvironment,
  /* フェーズ2: フィールド3D */
  field:F,fieldEnter,fieldActive:()=>!!(F.ready&&curScreen==='sc-field'),
  fieldStats:()=>({...F.stats,propsSource:F.propsSource,wilds:F.wilds.length,
    fx:F.fx,fy:F.fy,locId:F.locId,ready:F.ready}),
  /* フェーズ3: タイトル/マップ/ビューア */
  showcase:V,titleEnter,mapEnter,viewEnter,selectMapLoc,
  showcaseStats:()=>({mode:V.mode,...JSON.parse(JSON.stringify(V.stats)),
    mapSelected:V.map?V.map.selectedId:null,viewFocus:V.view?V.view.focusSp:null})
};
if(typeof showScreen==='function'){
  const origShowScreen=showScreen;
  showScreen=function(id){
    const r=origShowScreen.apply(this,arguments);
    if(id==='sc-battle'){
      stopFieldLoop();stopShowcase();
      setStatus(S.failed?'3D非対応<span class="mr3d-status-sub">この端末・ブラウザでは3Dバトルを表示できません（WebGL2とimportmap対応、iPhoneはiOS 16.4以上が必要です）。</span>':'3Dバトルを準備中…<span class="mr3d-status-sub">モンスターたちを呼び出しています</span>',!S.ready);
      ensureReady().then(()=>{if(curScreen==='sc-battle'){syncFromBattle();resize();startLoop()}});
    }else{
      stopLoop();
      if(id==='sc-field'){stopShowcase();fieldEnter()}
      else{
        stopFieldLoop();
        if(id==='sc-title')titleEnter();
        else if(id==='sc-map')mapEnter();
        else if(V.mode!=='view')stopShowcase();
      }
    }
    return r;
  };
}
/* フェーズ3フック: マップ再描画でピン状態を同期、詳細表示でビューア起動 */
if(typeof renderWorldMap==='function'){
  const origRenderWorldMap=renderWorldMap;
  renderWorldMap=function(){
    const r=origRenderWorldMap.apply(this,arguments);
    if(V.map)refreshMapPins();
    return r;
  };
}
if(typeof showDetailFull==='function'){
  const origShowDetailFull=showDetailFull;
  showDetailFull=function(m,idx,src){
    const r=origShowDetailFull.apply(this,arguments);
    if(m&&m.sp)viewEnter(m.sp);
    return r;
  };
}
if(typeof closeDetail==='function'){
  const origCloseDetail=closeDetail;
  closeDetail=function(){
    const r=origCloseDetail.apply(this,arguments);
    if(V.mode==='view'){
      stopShowcase();
      if(curScreen==='sc-title')titleEnter();
      else if(curScreen==='sc-map')mapEnter();
    }
    return r;
  };
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)stopShowcase();
  else if(curScreen==='sc-title')titleEnter();
  else if(curScreen==='sc-map')mapEnter();
});
/* 初回タイトル: DOMメニューは先に表示済み。3D背景は非同期でフェードイン */
setTimeout(()=>{if(curScreen==='sc-title')titleEnter()},60);
/* エンカウント遷移: 草むら抽選（既存13%）でもフラッシュを挟む。
   接触エンカウント側は updateWildRoamers が先に演出済み */
if(typeof spawnWild==='function'){
  const origSpawnWild=spawnWild;
  spawnWild=function(loc,table){
    if(curScreen==='sc-field'&&!F.freeze)encounterFlash();
    return origSpawnWild.apply(this,arguments);
  };
}
if(typeof renderMon==='function'){
  const origRenderMon=renderMon;
  renderMon=function(m,side){
    const r=origRenderMon.apply(this,arguments);
    if(S.ready)syncMon(m,side);else ensureReady();
    return r;
  };
}
if(typeof battleEnter==='function'){
  const origBattleEnter=battleEnter;
  battleEnter=function(){const r=origBattleEnter.apply(this,arguments);enterBoth();return r};
}
if(typeof enemyEnter==='function'){
  const origEnemyEnter=enemyEnter;
  enemyEnter=function(){const r=origEnemyEnter.apply(this,arguments);enter('e');return r};
}
if(typeof attackFx==='function'){
  const origAttackFx=attackFx;
  attackFx=function(fromSide,moveType,moveId){
    const r=origAttackFx.apply(this,arguments);
    attack(fromSide,moveType,moveId);
    return r;
  };
}
if(typeof hitAnim==='function'){
  const origHitAnim=hitAnim;
  hitAnim=function(side){const r=origHitAnim.apply(this,arguments);hit(side);return r};
}
if(typeof faintFx==='function'){
  const origFaintFx=faintFx;
  faintFx=function(side){const r=origFaintFx.apply(this,arguments);faint(side);return r};
}
if(typeof doSwitch==='function'){
  const origDoSwitch=doSwitch;
  doSwitch=function(idx){
    if(!busy)recall('p');
    return origDoSwitch.apply(this,arguments);
  };
}
if(typeof onCatch==='function'){
  const origOnCatch=onCatch;
  onCatch=function(){
    let valid=false;
    try{valid=!!(BT&&BT.isWild&&getTotalBalls()>0)}catch(e){}
    const r=origOnCatch.apply(this,arguments);
    if(valid)startCapture();
    return r;
  };
}
if(typeof setMsg==='function'){
  const origSetMsg=setMsg;
  setMsg=function(msg){const r=origSetMsg.apply(this,arguments);captureMessage(msg);return r};
}
if(typeof showEvo==='function'){
  const origShowEvo=showEvo;
  showEvo=function(m,from,to){
    const r=origShowEvo.apply(this,arguments);
    stopLoop();startEvolution(to);
    return r;
  };
}
if(typeof closeEvo==='function'){
  const origCloseEvo=closeEvo;
  closeEvo=function(){
    const r=origCloseEvo.apply(this,arguments);
    stopEvolution();
    if(typeof curScreen!=='undefined'&&curScreen==='sc-battle')startLoop();
    return r;
  };
}
if(typeof juiceHitstop==='function'){
  const origJuiceHitstop=juiceHitstop;
  juiceHitstop=function(ms){
    const r=origJuiceHitstop.apply(this,arguments);
    S.freezeUntil=Math.max(S.freezeUntil,now()+ms);
    return r;
  };
}
if(typeof juiceSlowmo==='function'){
  const origJuiceSlowmo=juiceSlowmo;
  juiceSlowmo=function(){
    const r=origJuiceSlowmo.apply(this,arguments);
    S.slowUntil=now()+1050;
    return r;
  };
}
if(typeof juiceFleeGhost==='function'){
  juiceFleeGhost=function(){flee()};
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)stopLoop();
  else if(S.ready&&typeof curScreen!=='undefined'&&curScreen==='sc-battle')startLoop();
});
window.addEventListener('load',()=>{
  setTimeout(()=>{
    ensureReady().then(()=>{
      if(S.renderer&&S.renderer.domElement&&!S.renderer.domElement.dataset.mrContextHook){
        S.renderer.domElement.dataset.mrContextHook='1';
        S.renderer.domElement.addEventListener('webglcontextlost',e=>{
          e.preventDefault();stopLoop();S.ready=false;
          fail(new Error('WebGL context lost'));
        });
      }
    });
  },650);
});
})();
