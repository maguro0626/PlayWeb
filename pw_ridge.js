/* Alpine basin. Geometry, branch sprays, limestone and water textures are generated locally.
 * Each tree has a tapered trunk and individually oriented, sloping whorls of foliage.
 * Distances below are metres. View from the meadow is towards -Z. */
window.PWRidge = function PWRidge(T,scene,{seed=555,groundTex}={}) {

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
  // Keep the horizon round while allowing the frustum to reject whole groves.
  function grove(g,mat,instances,name){
    const sectors=Array.from({length:8},()=>[]);
    for(const p of instances){
      const a=Math.atan2(p.x,-p.z);
      sectors[(floor(8*a/TAU)+8)%8].push(p);
    }
    for(const sector of sectors)batch(g,mat,sector,name);
  }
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
    m.computeBoundingBox();
    m.boundingSphere=m.boundingBox.getBoundingSphere(new T.Sphere());
    m.name=name;group.add(m);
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
    const ridge=(.108+gap*.062)*r*(.84+spur*.49+.32*fold+.22*n(x*.13,z*.13));
    const cirque=rise(30,46,r)*(.9+2.2*fold+1.2*spur)+foothill*ridge;
    const top=(.103+gap*.099+rock*.146+.036*spur+.071*n(.009*x,.009*z))*r-31*rise(227,282,r);
    const channel=z<0?rise(12,3,abs(u)):0;
    return -.48 + lerp(lerp(cirque,top,high),rise(49.5,53.8,r)*7.15+rise(56,76,r)*cirque,channel*rise(84,64,r));
  }
  const N=512,R=65,ring=(j)=>28+j*1.08+.00075*j*j*j;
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
        uv[k*2]=x/6+sin(z*.34)*.042;uv[k*2+1]=z/6+cos(x*.44)*.034;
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
  const types=[[],[]],rocks=[];
  for(let i=0;i<4250;i++){
    const a=rand()*TAU,r=34+92*Math.pow(rand(),.9),x=r*sin(a),z=-r*cos(a);
    const chute=abs(x*tx+z*tz);
    if(z<0&&chute<2.9&&r<57)continue;
    const grove=n(.087*x,.087*z)+.63*n(x*.036,z*.036);
    if(grove<-.48||r<40&&rand()>.09||z<0&&r<59&&abs(x)<8)continue;
    const y=elevation(x,z,r);
    if(y<-.25||y>r*.267||abs(elevation(x+1,z,r)-y)>1.86)continue;
    const broad=rand()<.59-.0037*r,type=broad?1:0;
    const age=rise(36,65,r),isYoung=rand()<.22;
    const h=(3.53+rand()*6.5)*(broad?.75:1)*(.63+.44*age)*(isYoung?.6:1)*(1-.46*rise(93,155,r));
    const tone=rand(),c=new T.Color(broad?
      (tone<.17?0x885c2c:tone<.4?0x8a813c:tone<.8?0x657047:0x536342):
      (tone<.2?0x626f53:tone<.84?0x3a4c3a:0x374937));
    c.multiplyScalar(.74+rand()*.49+grove*.15);
    types[type].push({x,y:y-.51,z,h,w:h*(.67+rand()*.44),spin:rand()*TAU,c,tilt:(rand()-.5)*.086});
    if(r<72&&rand()<.26&&chute>9){
      // Shrub growth around the edge of denser groves.
      for(let k=0;k<3;k++){
        const u=x+(rand()-.5)*4,v=z+(rand()-.5)*4,r2=hypot(u,v);
        const y2=elevation(u,v,r2),h=.88+rand()*1.76;
        if(y2>.05)types[1].push({x:u,y:y2-.45,z:v,h,w:h*1.54,spin:rand()*TAU,c:new T.Color(rand()>.32?0x747a43:0x525f38)});
      }
    }
    const q=Math.round(a*N/TAU)%N;
    let j=0;while(ring(j)<r)j++;
    for(let t=j-1;t<=j+1;t++)for(let s=q-2;s<=q+2;s++){
      const k=t*N+(s+N)%N, u=terrain.positions[k*3]-x,v=terrain.positions[k*3+2]-z;
      const ao=clamp(1-(u*u+v*v)/12);
      const sh=clamp(1-((u-h*.46)**2+(v+h*.34)**2)/10);
      terrain.shade[k]=min(terrain.shade[k],1-max(.59*ao,.47*sh));
    }
  }
  function buildRockMap(){
    // A seamless periodic fault texture. Thin, dark horizontal seams alternate
    // with raised lighter edges, mixed with coarser blocks of metamorphic rock.
    const l=384,p=new Uint8Array(l*l*4);
    function fault(x,z,k){
      const xx=floor(x),zz=floor(z),dx=ease(x-xx),dz=ease(z-zz);
      const i=(xx%k+k)%k,j=(zz%k+k)%k,I=(i+1)%k,J=(j+1)%k;
      return lerp(lerp(hash(i,j),hash(I,j),dx),lerp(hash(i,J),hash(I,J),dx),dz);
    }
    for(let j=0;j<l;j++)for(let i=0;i<l;i++){
      const k=(j*l+i)*4,x=i/l,z=j/l;
      const fold=fault(x*5,z*5,5),sand=fault(52*x,52*z,52),grain=fault(147*x,147*z,147);
      const a=abs(fault(x*12+.41*fold,z*12+fold,12)),b=abs(fault(x*24+.3*sand,z*24+.22*fold,24));
      const slab=sin(25.13*(z+x)+.61*fold+.54*b+.271*grain);
      const light=.68+.1*fold+.21*sand+.19*grain+.22*rand()-.08*slab;
      const gravel=clamp(light-.29*rise(.13,0,a)-.3*rise(.11,0,b)+.17*rise(.14,0,abs(a-.2)));
      p[k]=p[k+1]=p[k+2]=gravel*255;p[k+3]=255;
    }
    const t=new T.DataTexture(p,l,l);
    t.generateMipmaps=true;t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.needsUpdate=true;
    return t;
  }
  const rockMap=buildRockMap();
  function finishLand(){
    const {positions:p,index,uv,col,shade}=terrain;
    const g=buffer(p,index,uv,col),norm=g.attributes.normal.array,color=g.attributes.color.array;
    const c=new T.Color(),stone=new T.Color(0x6e6253),schist=new T.Color(0x4e4543),moss=new T.Color(0xe6f7c3),soil=new T.Color(0xb5936a);
    const geology=new Float32Array(shade.length*3);
    for(let k=0;k<p.length/3;k++){
      const x=p[k*3],z=p[k*3+2],y=p[k*3+1],slope=norm[k*3+1],f=n(.067*x,.067*z);
      const outcrop=clamp(rise(.927,.545,slope)+rise(18,32,y)+.45*f)*rise(.25,3,y);
      const wet=z<0?1-rise(3,7,abs(x*tx+z*tz)):0;
      const strata=n(.16*x,.14*z+.48*y+f*.76),bank=rise(0,3,y);
      const mottling=bank*(.2+.32*f+.26*strata+.38*rand());
      c.copy(moss).lerp(soil,mottling);
      c.lerp(stone,outcrop).lerp(schist,outcrop*clamp(.45+.69*strata));
      c.multiplyScalar(1-.48*wet*rise(.4,3,y)*(1-rise(6.4,8,y)));
      c.multiplyScalar(shade[k]*(1+bank*(.12+.12*f+.21*strata+.24*(rand()-.5))));
      c.toArray(color,k*3);
      geology[3*k]=(x+.14*y)/23;geology[3*k+1]=(z+.81*y)/24;geology[3*k+2]=outcrop;
    }
    g.setAttribute('strata',new T.BufferAttribute(geology,3));
    const mat=new T.MeshStandardMaterial({map:groundTex||rockMap,vertexColors:true,roughness:.95});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.stone={value:rockMap};
      shader.vertexShader='attribute vec3 strata;varying vec3 vStrata;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvStrata=strata;');
      shader.fragmentShader='uniform sampler2D stone;varying vec3 vStrata;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',`
          vec3 chip=texture2D(stone,vStrata.xy).rgb;
          vec3 slice=texture2D(stone,vStrata.yx*2.83).rgb;
          vec3 base=texture2D(map,vMapUv).rgb;
          vec3 cliff=chip*slice*1.68;
          float m=clamp(vStrata.z,0.,1.);
          // Mix complete surface colours, rather than multiplying a blended
          // dark photograph with a separate blend of high albedo colours.
          vec3 albedo=mix(base*vec3(.792,.92,.542),cliff*vec3(.105,.085,.064),m);
          vec3 average=mix(vec3(.792,.92,.542),vec3(.105,.085,.064),m);
          diffuseColor.rgb*=albedo/average;
        `);
    };
    // Split the circular mesh only after shading calculation, preserving the
    // original shared normals at the boundary between consecutive sectors.
    const sectors=8,span=N/sectors;
    for(let i=0;i<sectors;i++){
      const tile=new T.BufferGeometry(),cx=i*span,ix=[];
      for(const [key,attr] of Object.entries(g.attributes)){
        const data=new Float32Array((R+1)*(span+1)*attr.itemSize);
        for(let j=0;j<=R;j++)for(let a=0;a<=span;a++){
          const b=(j*N+(cx+a)%N)*attr.itemSize;
          data.set(attr.array.subarray(b,b+attr.itemSize),(j*(span+1)+a)*attr.itemSize);
        }
        tile.setAttribute(key,new T.BufferAttribute(data,attr.itemSize));
      }
      for(let j=0;j<R;j++)for(let a=0;a<span;a++){
        const k=j*(span+1)+a;
        ix.push(k,k+1,k+span+1,k+1,k+span+2,k+span+1);
      }
      tile.setIndex(ix);const m=new T.Mesh(tile,mat);m.name='Cirque';group.add(m);
    }
    g.dispose();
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
    // Needle sprays and deciduous leaf clusters. The open spaces between
    // individual leaflet groups survive mipmapping at gameplay distances.
    for(let j=0;j<23;j++){
      const t=j/23,side=j%2?-1:1;
      const y=217-t*167;
      const length=(.82+rand()*.2)*106*sqrt(1-t);
      const x=128+side*length,top=y+15+rand()*16;
      line(128,y,x,top,3,158);
      for(let h=0;h<10;h++){
        const wx=h/10,u=lerp(128,x,wx),v=lerp(y,top,wx);
        const vx=u+side*15,vy=v+(h%2?1:-1)*(.6+rand()*.38)*19;
        line(u,v,vx,vy,3,166);
        for(let i=0;i<13;i++){
          const f=i/13,ax=lerp(u,vx,f),ay=lerp(v,vy,f);
          line(ax,ay,ax+side*(2+rand()*8),ay+(i%2?1:-1)*(5+rand()*6),1.25+rand()*1.55,101+floor(rand()*154));
        }
      }
    }
    line(128,236,128,28,7,174);
    for(let j=0;j<48;j++){
      const r=sqrt(rand()),t=j*2.4,x=384+92*r*cos(t),y=128+97*r*sin(t);
      const light=111+63*rand()+.18*(245-y);
      line(384,218,x,y,1.4,140);
      for(let i=0;i<61;i++){
        const a=rand()*TAU,d=sqrt(rand())*27;
        const xx=x+d*cos(a),yy=y+d*sin(a)*.88;
        const b=floor(min(255,light+rand()*57-.74*d));
        ctx.fillStyle='rgb('+b+','+b+','+b+')';
        ctx.beginPath();ctx.ellipse(xx,yy,1.2+rand()*2.4,2+rand()*4.2,a,0,TAU);ctx.fill();
      }
    }
    ctx.fillStyle='white';ctx.fillRect(0,0,18,18);
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;return tex;
  }
  const twigs=new T.MeshLambertMaterial({map:leafMap(),vertexColors:true,alphaTest:.465,side:T.DoubleSide});
  function crown(type,distant=false){
    const p=[],idx=[],uv=[],c=[],normals=[];
    const broad=type===1;
    // Counter the darkening at back-facing leaves by wrapping the normal upwards.
    const v=(x,y,z,u,v,l,nx,ny,nz)=>{
      p.push(x,y,z);uv.push(u,v);c.push(l,l,l);normals.push(nx,ny,nz);
    };
    for(let i=0;i<4;i++){
      const x=cos(i*TAU/4),z=sin(i*TAU/4);
      v(x*.013,0,z*.013,.02,.98,.78,x,0,z);
      v(x*.004,.83,z*.004,.02,.98,.73,x,0,z);
      const k=i*2,h=(k+2)%8;idx.push(k,k+1,h,h,k+1,h+1);
    }
    const sprays=distant?(broad?8:10):(broad?16:23);
    for(let j=0;j<sprays;j++){
      const a=j*2.4+rand()*.49,dx=sin(a),dz=cos(a);
      const f=j/(sprays-1),y=(broad?.46:.22)+f*(broad?.39:.66);
      const w=(broad?(.14+.076*sin(f*PI)):.042+.111*(1-f))*(.84+.46*rand());
      const tip=y+(broad?.14*f-.033:-.1+.124*f)+rand()*.063;
      const l=(.64+.84*f)*(.84+.32*rand()),u=broad?.5:0;
      const k=p.length/3;
      for(const s of [-1,1]){
        const h=broad?.16*sin(f*PI):.023,high=broad?w*.89:.088,low=broad?y-w*.56:tip;
        const flare=broad?h+.09:w*.93,torsion=s*(.066*rand()+.016);
        v(s*dz*w*.92+dx*h,y+high+torsion,-s*dx*w*.92+dz*h,u+(s+1)*.25,.975,l*1.66,dx*.65,.86,dz*.65);
        v(dx*flare+s*dz*w*.99,low+torsion,dz*flare-s*dx*w*.99,u+(s+1)*.25,.025,l*.72,dx*.88,.49,dz*.88);
      }
      idx.push(k,k+1,k+2,k+1,k+3,k+2);
    }
    return buffer(p,idx,uv,c,normals);
  }
  // Leaves receive transmitted light on both sides, with the same sky hemisphere.
  twigs.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal*=faceDirection;');
  };
  // Keep the silhouette of each far tree while reducing its internal branches.
  // The split is fixed in world space, so walking cannot cause a detail pop.
  types.forEach((list,k)=>{
    const far=[],near=[];
    for(const p of list)(hypot(p.x,p.z)>74?far:near).push(p);
    grove(crown(k),twigs,near,k===0?'Fir':'Birch');
    grove(crown(k,true),twigs,far,k===0?'Far fir':'Far birch');
  });
  for(let i=0;i<510;i++){
    const a=rand()*TAU,r=32+rand()*44,x=r*sin(a),z=-r*cos(a);
    const y=elevation(x,z,r),w=.12+rand()**4*1.5;
    rocks.push({x,y:y-.09,z,w,h:w*(.38+rand()*.49),spin:rand()*TAU,tilt:rand()*.23,c:new T.Color(0x756d61).multiplyScalar(.66+rand()*.7)});
  }
  // Relatively few ribbons follow the main fall. Each has a different
  // angle and thickness. The fine foam travels down them in local UVs.
  function falls(){
    const p=[],idx=[],uv=[],c=[];
    const texels=new Uint8Array(64*128*4);
    for(let i=0;i<64;i++)for(let j=0;j<128;j++){
      const k=(j*64+i)*4;
      const r=.46+.31*n(i*.21,j*.032)+.22*n(i*.53,j*.14)+.26*rand(),f=clamp(r);
      texels[k]=texels[k+1]=texels[k+2]=255*(.41+.59*f);
      texels[k+3]=255*clamp(.06+.9*f);
    }
    const spray=new T.DataTexture(texels,64,128);
    spray.generateMipmaps=true;spray.wrapS=spray.wrapT=T.RepeatWrapping;
    spray.magFilter=T.LinearFilter;spray.minFilter=T.LinearMipmapLinearFilter;spray.needsUpdate=true;
    for(let i=0;i<25;i++){
      const x=(rand()-.5)*1.47,w=.033+rand()*.082,d=rand()*.28,base=p.length/3;
      const dx=(rand()-.3)*.69;
      for(let j=0;j<=15;j++){
        const t=j/15,h=6.76-7.04*t*t,z=54.14-d-6.18*(1-Math.exp(-2.42*t))-(i%4)*t*.1;
        const shade=.24+.24*rand()+.17*sin(PI*t);
        for(const s of [-1,1]){
          const side=x+s*w*(1+t*t*1.2)+dx*t+rand()*.036;
          p.push(tx*side+tz*z,h,tz*side-tx*z);uv.push(i/10+s*.064,i*.41+t*t);c.push(shade*.84,shade*.93,shade);
        }
        const k=base+2*j;
        if(j<15)idx.push(k,k+1,k+2,k+1,k+3,k+2);
      }
    }
    const water=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true,map:spray,transparent:true,opacity:.58,depthWrite:false,emissive:0x373f43});
    water.forceSinglePass=true;
    const m=new T.Mesh(buffer(p,idx,uv,c),water);m.name='Falls';group.add(m);
    for(let i=0;i<94;i++){
      const off=(i%2?-1:1)*(1.78+rand()*7.4),z=46.8+rand()*6.8,w=min(abs(off)-1.14,.46+rand()*1.53);
      rocks.push({x:tx*off+tz*z,y:1.48,z:tz*off-tx*z,w,h:(1.68+rand()*3.85)*(1-rise(3.,9.,abs(off))*.57),spin:rand()*TAU,tilt:rand()*.23,c:new T.Color(0x594f46).multiplyScalar(.53+rand()*.71)});
    }
    return spray;
  }
  const spray=falls();
  // Weathered vertical ledges, with a lighter horizontal cap and a dark seam
  // between larger blocks. Share one shape and let scale/tilt do the rest.
  function ledge(){
    const p=[],uv=[],idx=[],col=[];
    const rings=[[-1.0,.92,.52],[.12,1,.8],[.19,.91,.66],[.24,.96,.9],[.8,.89,.88],[.94,.68,1.14],[1,.01,1.32]];
    for(let i=0;i<rings.length;i++){
      const [h,w,l]=rings[i];
      for(let j=0;j<6;j++){
        const x=cos(j*TAU/6),z=sin(j*TAU/6),r=w*(.83+.23*rand());
        p.push(x*r+h*.07,h+.087*rand(),z*r);
        uv.push((x*.34+z*.29+.5)*.56,(h*.42+.51)*.77);
        col.push(l,l,l);
        const k=i*6+j,b=i*6+(j+1)%6;
        if(i)idx.push(k-6,k,b-6,b-6,k,b);
      }
    }
    return buffer(p,idx,uv,col);
  }
  grove(ledge(),new T.MeshLambertMaterial({map:rockMap,vertexColors:true}),rocks,'Ledges');
  return {update(t){spray.offset.y=-t*.43}};
};
