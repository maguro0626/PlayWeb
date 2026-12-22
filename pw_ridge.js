/* Alpine basin. Geometry, branch sprays, limestone and water textures are generated locally.
 * Each tree has a tapered trunk and individually oriented, sloping whorls of foliage.
 * Distances below are metres. View from the meadow is towards -Z. */
window.PWRidge = function PWRidge(T,scene,{seed=555}={}) {

  const {sin,cos,abs,min,max,floor,sqrt,hypot,PI,imul}=Math, TAU=2*PI;
  let state=seed|0;
  function rand(){state=(imul(state,1664525)+1013904223)|0;return (state>>>0)/4294967296}
  function hash(x,z){
    let h=imul(x,0x1f1f1f1f)^imul(z,0x6341c43f)^seed;
    h=imul(h^(h>>>16),0x7feb352d);
    h=imul(h^(h>>>15),0x846ca68b);
    return ((h^(h>>>16))>>>0)/2147483648-1;
  }
  const lerp=(a,b,t)=>a+(b-a)*t;
  const clamp=a=>min(1,max(0,a));
  const ease=a=>a*a*(3-2*a);
  const rise=(a,b,t)=>ease(clamp((t-a)/(b-a)));
  function n(x,z){
    const i=floor(x),j=floor(z),u=ease(x-i),v=ease(z-j);
    return lerp(lerp(hash(i,j),hash(i+1,j),u),lerp(hash(i,j+1),hash(i+1,j+1),u),v);
  }
  const group=new T.Group();
  group.name='High basin';
  scene.add(group);
  function batch(g,mat,instances,name){
    if(!instances.length)return;
    const m=new T.InstancedMesh(g,mat,instances.length),d=new T.Object3D();
    for(let i=0;i<instances.length;i++){
      const p=instances[i];
      d.position.set(p.x,p.y,p.z);
      d.rotation.set(p.tilt||0,p.spin,0);
      d.scale.set(p.w,p.h,p.d||p.w);
      d.updateMatrix();
      m.setMatrixAt(i,d.matrix);
      m.setColorAt(i,p.c);
    }
    m.computeBoundingSphere();m.name=name;group.add(m);
  }
  function buffer(p,idx,uv,colors,normals){
    const g=new T.BufferGeometry(),attr=(a,b,size=3)=>g.setAttribute(a,new T.Float32BufferAttribute(b,size));
    attr('position',p);attr('uv',uv,2);attr('color',colors);
    g.setIndex(ArrayBuffer.isView(idx)?new T.BufferAttribute(idx,1):idx);
    if(normals)attr('normal',normals);else g.computeVertexNormals();
    return g;
  }
  const fallAngle=.47, tx=cos(fallAngle),tz=sin(fallAngle);
  // Two levels of warped crags rise behind the treeline. Erosion increases above the basin.
  function elevation(x,z,r){
    const gap=rise(.05,.58,abs(x/r)), u=x*tx+z*tz;
    const foothill=rise(30,80,r), high=rise(96,202,r);
    const fold=n(.052*x,.052*z);
    const spur=n(x*.024+fold*.21,z*.024+fold*.18);
    const flank=rise(0,1,1-abs(n(x*.016+fold*.06,z*.016+spur*.1)));
    const rock=.6*flank+.36*(1-abs(n(.042*x+fold*.18,.042*z+spur*.14)))+.18*n(.102*x,.102*z)+.08*n(.235*x,.235*z);
    const ridge=(.114+gap*.089)*r*(.88+spur*.43+.21*fold+.12*n(x*.13,z*.13));
    const cirque=rise(30,46,r)*(.9+2.2*fold+1.2*spur)+foothill*ridge;
    const top=(.1+gap*.115+rock*.167+.029*spur+.064*n(.009*x,.009*z))*r-31*rise(227,282,r);
    const channel=z<0?rise(12,3,abs(u)):0;
    return -.48 + lerp(lerp(cirque,top,high),rise(49,53,r)*7.12+rise(57,76,r)*cirque,channel*rise(84,64,r));
  }
  const N=640,R=65,ring=(j)=>28+j*1.08+.00075*j*j*j;
  const terrain={
    positions:new Float32Array((R+1)*N*3),uv:new Float32Array((R+1)*N*2),
    col:new Float32Array((R+1)*N*3),index:new Uint16Array(R*N*6),shade:new Float32Array((R+1)*N)
  };
  function buildLand(){
    const {positions:p,uv,index,shade}=terrain;
    for(let j=0;j<=R;j++){
      for(let i=0;i<N;i++){
        const k=j*N+i,a=(i+(rand()-.5)*.45)*TAU/N,r=ring(j+(rand()-.5)*.52),x=r*sin(a),z=-r*cos(a);
        const y=elevation(x,z,r);
        p[3*k]=x;p[3*k+1]=y;p[3*k+2]=z;
        uv[k*2]=(x+y*.37)/16;uv[k*2+1]=(z+.8*y)/16;
        if(j<R){
          const g=i===N-1?k+1-N:k+1;
          index.set([k,g,k+N,g,g+N,k+N],k*6);
        }
        shade[k]=1;
      }
    }
  }
  buildLand();
  // Project trunk positions onto the same non-uniform radial grid as the terrain.
  // This also bakes canopy contact and westward sunlight into the coarse mesh.
  const types=[[],[],[],[]],rocks=[];
  for(let i=0;i<3500;i++){
    const a=rand()*TAU,r=34+114*Math.pow(rand(),1.17),x=r*sin(a),z=-r*cos(a);
    if(z<0 && abs(x*tx+z*tz)<4.5 && r<70)continue;
    const grove=n(.087*x,.087*z)+.63*n(x*.036,z*.036);
    if(grove<-.48||r<42&&rand()>.18||z<0&&r<59&&abs(x)<8)continue;
    const y=elevation(x,z,r);
    if(y<-.25||y>r*.267||abs(elevation(x+1,z,r)-y)>1.86)continue;
    const broad=rand()<.44-.0021*r,type=broad?2+(rand()>.5?1:0):rand()>.49?1:0;
    const h=(5.8+rand()*8.4)*(broad?.78:1)*(1-.32*rise(100,165,r));
    const c=new T.Color(broad?rand()>.82?0xb28b3f:rand()>.43?0x8b9b46:0x627f40:rand()>.5?0x405837:0x415448)
      .multiplyScalar(.72+rand()*.47);
    types[type].push({x,y:y-.85,z,h,w:h*(.7+rand()*.55),spin:rand()*TAU,c});
    const q=Math.round(a*N/TAU)%N;
    let j=0;while(ring(j)<r)j++;
    for(let t=j-1;t<=j+1;t++)for(let s=q-2;s<=q+2;s++){
      const k=t*N+(s+N)%N, u=terrain.positions[k*3]-x,v=terrain.positions[k*3+2]-z;
      const ao=clamp(1-(u*u+v*v)/7);
      const sh=clamp(1-((u-h*.46)**2+(v+h*.34)**2)/9);
      terrain.shade[k]=min(terrain.shade[k],1-max(.59*ao,.47*sh));
    }
  }
  function buildRockMap(){
    const l=256,p=new Uint8Array(l*l*4);
    for(let j=0;j<l;j++)for(let i=0;i<l;i++){
      const k=(j*l+i)*4;
      const x=i*.08,z=j*.08,f=n(x,z),v=n(x*3.7,z*3.7);
      const gravel=clamp(.74+.12*f+.13*v+.26*(rand()-.5)-.27*rise(.18,0,abs(n(.7*x,.65*z+f*.26))));
      p[k]=p[k+1]=p[k+2]=gravel*255;p[k+3]=255;
    }
    const t=new T.DataTexture(p,l,l);
    t.generateMipmaps=true;t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipMapLinearFilter;t.needsUpdate=true;
    return t;
  }
  const rockMap=buildRockMap();
  function finishLand(){
    const {positions:p,index,uv,col,shade}=terrain;
    const g=buffer(p,index,uv,col),norm=g.attributes.normal.array,color=g.attributes.color.array;
    const c=new T.Color(),stone=new T.Color(0x887364),schist=new T.Color(0x645c5c),moss=new T.Color(0x8b9347),soil=new T.Color(0x9f803d);
    for(let k=0;k<p.length/3;k++){
      const x=p[k*3],z=p[k*3+2],y=p[k*3+1],slope=norm[k*3+1],f=n(.067*x,.067*z);
      const outcrop=clamp(rise(.92,.57,slope)+rise(21,48,y)+.41*f);
      const strata=n(.16*x,.14*z+.48*y+f*.76);
      c.copy(moss).lerp(soil,.38+.45*f).lerp(stone,outcrop).lerp(schist,outcrop*clamp(.5+.58*strata));
      c.multiplyScalar(shade[k]*(1.12+.18*f+.18*strata+.16*rand()));
      c.toArray(color,k*3);
    }
    const m=new T.Mesh(g,new T.MeshLambertMaterial({map:rockMap,vertexColors:true}));
    m.name='Cirque';group.add(m);
  }
  finishLand();
  // Foliage atlas: each tile represents one sprig or leaf cluster, never a whole tree.
  function leafMap(){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
    const ctx=canvas.getContext('2d');
    function line(x,y,X,Y,w,c){
      ctx.strokeStyle='rgb('+c+','+c+','+c+')';ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke();
    }
    ctx.lineCap='round';
    for(let b=0;b<2;b++){
      const mid=b?384:128;
      line(mid,244,mid,34,5,176);
      for(let i=0;i<34;i++){
        const u=i/34,side=i%2?-1:1;
        const x=mid+side*(25+87*sqrt(1-u))*(.54+rand()*.46);
        const y=222-u*190,top=y-8-38*rand();
        line(mid,y,x,top,3,163);
        for(let j=0;j<42;j++){
          const t=rand(),cx=lerp(mid,x,t),cy=lerp(y,top,t),d=j%2?-1:1;
          const l=rand()*13+5;
          line(cx,cy,cx+side*(4+rand()*9),cy+l*d,b?5+rand()*11:1.5+rand()*4,floor(148+104*rand()));
        }
      }
    }
    ctx.fillStyle='white';ctx.fillRect(0,0,18,18);
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;return tex;
  }
  const twigs=new T.MeshLambertMaterial({map:leafMap(),vertexColors:true,alphaTest:.39,side:T.DoubleSide});
  function crown(type){
    const p=[],idx=[],uv=[],c=[],normals=[];
    const broad=type>=2;
    // Counter the darkening at back-facing leaves by wrapping the normal upwards.
    const v=(x,y,z,u,v,l,nx,ny,nz)=>{
      p.push(x,y,z);uv.push(u,v);c.push(l,l,l);normals.push(nx,ny,nz);
    };
    for(let i=0;i<4;i++){
      const x=cos(i*TAU/4),z=sin(i*TAU/4);
      v(x*.021,0,z*.021,.02,.98,.38,x,0,z);
      v(x*.005,.91,z*.005,.02,.98,.53,x,0,z);
      const k=i*2,h=(k+2)%8;idx.push(k,k+1,h,h,k+1,h+1);
    }
    const sprays=broad?27:36;
    for(let j=0;j<sprays;j++){
      const a=j*2.4+rand()*.49,dx=sin(a),dz=cos(a);
      const f=j/(sprays-1),y=(broad?.38:.23)+f*(broad?.53:.78);
      const w=(broad?(.16+.16*sin(f*PI)):.048+.128*(1-f))*(.73+.42*rand());
      const tip=y+(broad?.122:-.093+.132*f)+rand()*.046;
      const l=(.53+.52*f)*(.78+.25*rand()),u=broad?.5:0;
      const k=p.length/3;
      for(const s of [-1,1]){
        v(s*dz*w*.35,y+.058,-s*dx*w*.35,u+(s+1)*.25,0,l*.65,dx*.7,.72,dz*.7);
        v(dx*w+s*dz*w*.74,tip,dz*w-s*dx*w*.74,u+(s+1)*.25,1,l*1.47,dx*.7,.72,dz*.7);
      }
      idx.push(k,k+1,k+2,k+1,k+3,k+2);
    }
    return buffer(p,idx,uv,c,normals);
  }
  types.forEach((list,k)=>batch(crown(k),twigs,list,k<2?'Fir':'Birch'));
  for(let i=0;i<470;i++){
    const a=rand()*TAU,r=32+rand()*44,x=r*sin(a),z=-r*cos(a);
    const y=elevation(x,z,r),w=.22+rand()**3*2.1;
    rocks.push({x,y:y-.2,z,w,h:w*(.38+rand()*.57),spin:rand()*TAU,tilt:rand()*.23,c:new T.Color(0x756d61).multiplyScalar(.66+rand()*.7)});
  }
  function falls(){
    const p=[],idx=[],uv=[],c=[];
    for(let i=0;i<40;i++){
      const x=(rand()-.5)*2.38,w=.05+rand()*.29,d=rand()*.48,base=p.length/3;
      for(let j=0;j<=9;j++){
        const t=j/9,h=6.7-7*t*t,z=53-d-t*4.65;
        for(const s of [-1,1]){
          const side=x+s*w*(1+t*.46)+rand()*.05;
          p.push(tx*side+tz*z,h,tz*side-tx*z);uv.push(i/41,t);c.push(.85,.9,.92);
        }
        const k=base+2*j;
        if(j<9)idx.push(k,k+1,k+2,k+1,k+2,k+3);
      }
    }
    const m=new T.Mesh(buffer(p,idx,uv,c),new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true,emissive:0x747b86}));m.name='Falls';group.add(m);
    for(let i=0;i<63;i++){
      const off=(i%2?-1:1)*(2.41+rand()*5.6),z=49+rand()*3.1,w=.52+rand()*.95;
      rocks.push({x:tx*off+tz*z,y:1.65,z:tz*off-tx*z,w,h:1.91+rand()*3.7,spin:rand()*TAU,tilt:rand()*.22,c:new T.Color(0x71645c).multiplyScalar(.54+rand()*.58)});
    }
  }
  falls();
  batch(new T.DodecahedronGeometry(1,0),new T.MeshLambertMaterial({map:rockMap}),rocks,'Ledges');
  return {update(){}};
};
