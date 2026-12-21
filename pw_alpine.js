/* Original procedural valley. All distance layers are lit geometry except the sky.
   The scrolling course reuses one periodic tile per layer, including tree placement. */
window.PWAlpine = function(T, scene, view) {
  const runner=view==='runner',orchard=view==='orchard';
  const tau = Math.PI * 2, span = 54;
  let seed = runner ? 87453 : 30675;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const smooth = x => (x = Math.min(1, Math.max(0,x)), x*x*(3-2*x));
  const {sin, cos, abs, PI} = Math;
  const geom = (p,col,indices) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(col,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  };
  const layer = () => {
    const root = new T.Group();
    root.userData.keepTree = true;
    scene.add(root);
    return root;
  };
  const rocky = layer(), valley = layer(), banks = layer();
  const lit = new T.MeshLambertMaterial({vertexColors:true});
  const leaf = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  // Two contiguous ridgelines with differently eroded gullies, a saddle and a snow line.
  function terrain(far) {
    const cols = 176, rows = far ? 13 : 10, p=[],color=[],index=[],trees=[];
    const foot = orchard ? -.58 : runner ? -.44 : -.07;
    const rise = far ? (runner?5.1:orchard?11.2:8.4) : (runner?2.35:3.35);
    const nearZ = runner ? (far?-12:-6) : (far?-14:-7.5);
    const depth = runner ? (far?12:7) : (far?15:8);
    for(let i=0;i<=cols;i++){
      const a=tau*i/cols,x=span*(i/cols-.5);
      const saddle = .5-.5*cos(a*2.0+(runner ? .86:0));
      const crest = .49+.34*saddle+.1*sin(a*7+1.63)+.08*sin(a*12)+.042*sin(a*22)+.025*cos(a*37);
      for(let j=0;j<=rows;j++){
        const f=j/rows,bend=sin(a*8+f*4)+.56*sin(a*19+f*5);
        const z=nearZ-depth*f, u=a+.035*sin(a*10+f*6);
        const gully=.093*abs(sin(u*13))+.057*sin(u*25)+.036*cos(a*51+f*8);
        const wedge=smooth(f*1.35)*(1-.33*smooth((f-.77)*4.4));
        const h=far?wedge*(crest+gully):smooth(f*1.65)*(.48+.25*saddle+.18*bend+.22*gully);
        // A lower saddle keeps falling fruit legible at the centre of the glass.
        const gap=orchard ? smooth((abs(x)-.7)/4.4) : 1;
        const y=foot+rise*h*(orchard ? .63+.29*gap : 1);
        p.push(x,y,z);
        const stone = new T.Color(0x4c5c74).lerp(new T.Color(0xb99678),.55+.28*bend);
        const snow = smooth((h-.65+.14*gully+.055*sin(a*32+f*9))/.19);
        if(far)stone.lerp(new T.Color(0xfff7e8),snow).lerp(new T.Color(0x6f89a6),.38*(1-f));
        else stone.set(0x36574e).lerp(new T.Color(0xb2a855),.36+.22*bend+.12*sin(u*39+f*9));
        stone.multiplyScalar(.78+.18*f+.16*cos(a*64+f*13));
        color.push(stone.r,stone.g,stone.b);
        if(i&&j){
          const d=i*(rows+1)+j,c=d-1,b=d-rows-1,prev=b-1;
          index.push(prev,c,b,c,d,b);
        }
        if(!far && (!orchard || abs(x)>1.4+f*1.35) && i>0 && i<cols && j>0 && j<rows && random()<.19+.07*bend) {
          trees.push([x,y-.1,z,.49+random()*.95+(runner?0:.38)]);
        }
      }
    }
    (far?rocky:valley).add(new T.Mesh(geom(p,color,index),lit));
    return trees;
  }
  terrain(true);
  const trees = terrain(false);
  // The irregular skirt of each branch tier is darker underneath.
  function spruce() {
    const p=[],color=[],index=[];
    for(let j=0;j<4;j++){
      const r=.225-j*.041, y=.07+j*.194;
      const k=p.length/3;p.push(0,Math.min(1,y+.41),0);
      color.push(1,1,.8);
      for(let i=0;i<9;i++){
        const a=tau*i/9+j*.92,rad=r*(i%2?.78:1.04);
        p.push(rad*sin(a),y+.12*random(),rad*cos(a));
        const v=.15+.26*random();color.push(v,v,v*1.2);
        index.push(k,k+1+i,k+1+(i+1)%9);
      }
    }
    return geom(p,color,index);
  }
  const firs=new T.InstancedMesh(spruce(),leaf,trees.length);
  const m=new T.Object3D();
  trees.forEach(([x,y,z,h],i)=>{
    m.position.set(x,y,z);m.scale.set(h,h*(orchard ? .97:1.25),h);m.rotation.y=tau*random();
    m.updateMatrix();firs.setMatrixAt(i,m.matrix);
    firs.setColorAt(i,new T.Color([0x254843,0x426f52,0x578548,0x9eae50,0x34655b,0x3b5749,0xc9943e][i%7]));
  });
  firs.computeBoundingSphere();
  valley.add(firs);
  // A meadow of bent blades, scattered poppies and star-shaped wild flowers.
  {
    const p=[],color=[],index=[];
    for(let i=0;i<(runner?950:orchard?630:1480);i++){
      const s=i%2?-1:1;
      let x,z;
      if(orchard){
        z=-1.75-random()*6.5;
        x=s*(.65+random()*4.7);
      }else if(runner){
        x=span*(random()-.5);z=-2.25-random()*1.66;
      }else{
        z=1.56+random()*11.9;
        x=s*(.61+6*Math.pow(random(),1.85)+.12*sin(z*4));
      }
      const y=orchard?-.52:runner?-.435:.021;
      const height=(.11+random()*.26)*(runner ? .92:1);
      const grass=new T.Color(i%3?0x76a63d:0xc9bf53);
      for(let j=0;j<3;j++){
        const k=p.length/3,a=j*2.091+i,t=.054*height/.26,dx=cos(a)*t,dz=sin(a)*t;
        p.push(x+dx,y,z+dz,x-dx,y,z-dz,x+dz*2.5,y+height*(.53+.44*random()),z-dx*2.5);
        color.push(.031,.066,.02,.06,.097,.025,grass.r,grass.g,grass.b);
        index.push(k,k+1,k+2);
      }
      if(i%3!==0)continue;
      const flower=new T.Color(sin(x*2.5+z*3)>0?0xf2363c:(i%2?0xfff6d8:0xffba38));
      const k=p.length/3,r=.038+random()*.045;
      p.push(x,y+height,z);color.push(.97,.57,.063);
      for(let j=0;j<10;j++){
        const a=tau*j/10,b=j%2?r:r*.48;
        p.push(x+b*cos(a),y+height+b*.54,z+b*sin(a));
        color.push(flower.r,flower.g,flower.b);index.push(k,k+1+(j+1)%10,k+1+j);
      }
    }
    banks.add(new T.Mesh(geom(p,color,index),leaf));
  }
  const wind = [];
  if(runner)for(const [root,rate] of [[rocky,.19],[valley,.39],[banks,.8]]){
    for(let i=-1;i<=1;i++){
      const tile=i===0?root:root.clone();
      if(i!==0)scene.add(tile);
      wind.push({tile,rate,offset:span*i});
    }
  }
  // Sky radiance in linear light. Filtered noise on a dome, no screen-space overlay.
  const noise=new Uint8Array(128*128);
  for(let i=0;i<noise.length;i++) noise[i]=random()*255;
  const cells=new T.DataTexture(noise,128,128,T.RedFormat);
  cells.wrapS=cells.wrapT=T.RepeatWrapping;
  cells.magFilter=cells.minFilter=T.LinearFilter;
  cells.needsUpdate=true;
  const weather={
    sun:{value:new T.Vector3(orchard ? .106:runner ? .26:-.22,orchard ? .112:runner ? .155:-.046,-1).normalize()},
    top:{value:new T.Color(0x3775be)}, light:{value:new T.Color(0xffe2a9)},
    horizon:{value:new T.Color(0xffe7c2)}, cells:{value:cells}
  };
  const dome = new T.Mesh(new T.SphereGeometry(46,20,12),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:weather,
    vertexShader:`
      varying vec3 dir;
      void main(){
        dir=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`
      varying vec3 dir;
      uniform sampler2D cells;
      uniform vec3 sun, top, light, horizon;
      void main(){
        vec3 d=normalize(dir);
        float dist=length(d-sun);
        float air=1.-exp(-3.5*max(0.,d.y-sun.y+.16));
        vec3 rgb=mix(horizon,top,air);
        vec2 uv=d.xy*vec2(.066,.135);
        float field=texture2D(cells,uv).r*.55+texture2D(cells,uv*2.44).r*.26+
                    texture2D(cells,uv*5.77).r*.13+texture2D(cells,uv*11.3).r*.06;
        float cloud=smoothstep(.44,.70,field);
        vec3 lining=mix(light*1.5,mix(top,horizon,.6)*.78,smoothstep(.49,.76,field));
        rgb=mix(rgb,lining,cloud*.85);
        rgb+=light*(.4*exp(-4.*dist)+.88*exp(-19.*dist)+3.*(1.-smoothstep(.022,.026,dist)));
        gl_FragColor=vec4(rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  dome.userData.keep=true;dome.frustumCulled=false;dome.renderOrder=990;scene.add(dome);
  return {
    move(scroll){
      const start=runner?2.15:0;
      for(const {tile,rate,offset} of wind){
        const dx=scroll*rate;
        tile.position.x=start+offset+span*Math.floor(dx/span+.5)-dx;
      }
    },
    colors(top,horizon,night,ground){
      weather.top.value.set(top).multiplyScalar(night ? .6:.58);
      weather.horizon.value.set(horizon);
      weather.light.value.set(night?0x7283ac:0xffdfa2);
      lit.color.set(0xffffff).lerp(new T.Color(ground),night ? .48:.16);
      leaf.color.copy(lit.color);
    }
  };
};
