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
  // The same weathering channel follows the folded cliff surface around
  // the repeating course. Fractures and slope streaks soften exposed rock.
  const mineral=new Uint8Array(128*128);
  let state=734247;
  for(let j=0;j<128;j++)for(let i=0;i<128;i++){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const cut=sin(.049087*i*13+3*sin(.049087*j*3)+.93*cos(.049087*i*7+j*.098175));
    mineral[j*128+i]=72+(state>>>25)+cut*43;
  }
  const relief=new T.DataTexture(mineral,128,128,T.RedFormat);
  relief.magFilter=T.LinearFilter;relief.minFilter=T.LinearMipmapLinearFilter;
  relief.wrapS=relief.wrapT=T.RepeatWrapping;relief.generateMipmaps=true;relief.needsUpdate=true;
  lit.onBeforeCompile=shader=>{
    shader.uniforms.relief={value:relief};
    shader.vertexShader='varying vec2 cliff;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n cliff=vec2(position.x/9.+position.y*.078,position.z*.12+position.y*.16);');
    shader.fragmentShader='varying vec2 cliff; uniform sampler2D relief;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
       #include <color_fragment>
       float stone=texture2D(relief,cliff).r*.63+texture2D(relief,cliff.yx*2.5).r*.37;
       diffuseColor.rgb*=.24+1.28*stone;
    `).replace('#include <fog_fragment>',`
       #ifdef USE_FOG
         float haze=.64*smoothstep(fogNear*.64,fogFar*1.08,vFogDepth);
         gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,haze);
       #endif
    `);
  };
  const leaf = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  // Two contiguous ridgelines with differently eroded gullies, a saddle and a snow line.
  function terrain(far) {
    const cols = 208, rows = far ? 16 : 12, p=[],color=[],index=[],trees=[];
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
        const burin=(.026*sin(a*81+f*8)+.021*sin(a*49-f*11)+.027*cos(a*26+f*15))*wedge;
        const y=foot+rise*(h+(far?burin:.67*burin))*(orchard ? .58+.28*gap : 1);
        p.push(x,y,z);
        const stone = new T.Color(0x545866).lerp(new T.Color(0xa58c74),.55+.28*bend);
        const snow = smooth((h-.83+.14*gully+.055*sin(a*32+f*9))/.19);
        if(far)stone.lerp(new T.Color(0xffeed5),snow).lerp(new T.Color(0x6f89a6),.38*(1-f));
        else stone.set(0x36574e).lerp(new T.Color(0xb2a855),.36+.22*bend+.12*sin(u*39+f*9));
        const erosion=.85+.29*cos(a*61+f*13)+.16*sin(a*89+f*32);
        stone.multiplyScalar((.64+.28*f)*erosion);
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
  // Build a single RGBA atlas of twig masks. Two lobes carry distinct needle
  // and broadleaf silhouettes. Each branch is pitched around the trunk in 3D.
  function branchMap(){
    const c=document.createElement('canvas');
    c.width=512;c.height=256;
    const ctx=c.getContext('2d');
    ctx.lineCap='round';
    function line(x,y,u,v,d,k){
      ctx.strokeStyle='rgb('+k+','+k+','+k+')';ctx.lineWidth=d;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
    }
    for(let j=0;j<25;j++){
      const s=j%2?1:-1,t=j/25,m=98*(1-t*.73),y=212-t*174;
      line(128,y,128+s*m,y-28,4,143);
      for(let i=0;i<12;i++){
        const w=i/12,x=128+w*m*s,v=y-28*w;
        const rise=18+random()*13;
        line(x,v,x+18*s,v-rise,3,175);
        for(let k=0;k<8;k++){
          const u=x+18*s*k/8,p=v-rise*k/8;
          line(u,p,u+9*s*random(),p-7*random(),1+2*random(),138+115*random());
        }
      }
    }
    line(128,242,128,23,6,155);
    for(let i=0;i<56;i++){
      const t=2.4*i,l=90*Math.sqrt(random()),x=384+l*sin(t),y=129+l*cos(t);
      line(384,238,x,y,2.4,140);
      for(let j=0;j<43;j++){
        const w=26*Math.sqrt(random()),a=t+j*2.4;
        const k=Math.round(132+random()*75-y*.31+.4*w);
        ctx.fillStyle='rgb('+k+','+k+','+k+')';
        ctx.beginPath();ctx.ellipse(x+w*sin(a),y+w*cos(a),2.4+random()*3,4+random()*3,a,0,tau);ctx.fill();
      }
    }
    ctx.fillStyle='white';ctx.fillRect(0,0,15,15);
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;
  }
  const twigs=new T.MeshLambertMaterial({map:branchMap(),alphaTest:.40,vertexColors:true,side:T.DoubleSide});
  twigs.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n normal*=faceDirection;');
  };
  function crown(broad,near){
    const p=[],color=[],idx=[],uv=[],norm=[];
    const v=(x,y,z,u,w,q,dx,dy,dz)=>{
      p.push(x,y,z);color.push(q,q,q);uv.push(u,w);norm.push(dx,dy,dz);
    };
    for(let j=0;j<4;j++){
      const a=j*PI/2,x=sin(a),z=cos(a),i=j*2,r=(i+2)%8;
      v(.018*x,0,.018*z,.012,.982,.63,x,0,z);
      v(.008*x,.93,.008*z,.012,.982,.44,x,0,z);
      idx.push(i,i+1,r,r,i+1,r+1);
    }
    const count=near?24:12;
    for(let j=0;j<count;j++){
      const a=j*2.4+random()*.38,dx=sin(a),dz=cos(a);
      const i=p.length/3,t=j/(count-1),k=.72+t*.89+random()*.14;
      const h=broad?.45+t*.39:.25+t*.70;
      const width=(broad?.167+.063*sin(PI*t):.03+.145*(1-t))*(.9+.25*random());
      const depth=broad?.15*sin(PI*t):.006;
      for(const s of [-1,1]){
        const r=s*width,angle=s*(.02+.04*random()),u=(broad?.5:0)+(s+1)*.25;
        v(dx*depth+r*dz,h+(broad?width:.089)+angle,dz*depth-r*dx,u,.986,k*1.51,dx*.57,.85,dz*.57);
        const d=broad?depth+width*.72:width*1.36;
        v(dx*d+r*dz,h-(broad?width*.62:.12*(1-t))+angle,dz*d-r*dx,u,.019,k*.72,dx*.86,.53,dz*.86);
      }
      idx.push(i,i+1,i+2,i+1,i+3,i+2);
    }
    const g=geom(p,color,idx);
    g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    if(near)g.scale(broad?1.57:1.72,broad?1.54:1.88,broad?1.57:1.72);
    return g;
  }
  const m=new T.Object3D();
  const firs=new T.InstancedMesh(crown(false,false),twigs,trees.length);
  trees.forEach(([x,y,z,h],i)=>{
    m.position.set(x,y,z);m.scale.set(h,h*(orchard?1:1.25),h);m.rotation.y=tau*random();
    m.updateMatrix();firs.setMatrixAt(i,m.matrix);
    firs.setColorAt(i,new T.Color([0x345448,0x4c8056,0x648f54,0x9ba846,0x3f6953,0x48604b,0xb88537][i%7]));
  });
  firs.computeBoundingSphere();valley.add(firs);
  const branches=[];
  function treeTemplate(name){
    const broad=!/pine|cone/.test(name),n=Number(broad);
    const geo=branches[n]||(branches[n]=crown(broad,true));
    return {geo,mat:twigs,kind:'crown'};
  }
  function grove(parent,spots){
    for(const broad of [false,true]){
      const subset=spots.filter(s=>broad===!/pine|cone/.test(s.name));
      if(!subset.length)continue;
      const inst=new T.InstancedMesh(treeTemplate(subset[0].name).geo,twigs,subset.length);
      subset.forEach(({x,z,rot,s,name},i)=>{
        m.position.set(x,0,z);m.scale.setScalar(s);m.rotation.set(0,rot,0);
        m.updateMatrix();inst.setMatrixAt(i,m.matrix);
        inst.setColorAt(i,new T.Color(/fall/.test(name)?0xda702f:[0x467534,0x72a444,0x4e8754,0x749449][i%4]));
      });
      inst.computeBoundingSphere();parent.add(inst);
    }
  }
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
  // The vertical view includes the underside of the bridge. Submerge the
  // pier footings and seat foreground fences on a raised riverbank.
  const flow={value:0};
  if(runner){
    const channel=new T.PlaneGeometry(80,14,120,26);
    channel.rotateX(-PI/2);
    const water=new T.Mesh(channel,new T.ShaderMaterial({
      uniforms:{...weather,flow},
      vertexShader:`
        uniform float flow;
        varying vec3 q;
        void main(){
          vec3 p=position;
          q=p+vec3(flow,0.,0.);
          p.y+=.021*sin(4.3*q.x+1.9*p.z)+.026*cos(2.1*q.x-3.7*p.z);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        uniform sampler2D cells;
        uniform vec3 light,horizon;
        varying vec3 q;
        void main(){
          float n=texture2D(cells,q.xz*vec2(.016,.075)).r;
          float wave=sin(16.*q.z+2.*q.x+n*4.)*.26+.62*n;
          float edge=smoothstep(.2,2.8,q.z);
          vec3 c=mix(vec3(.007,.044,.058),vec3(.038,.26,.25),wave+.23*edge);
          c+=horizon*(.055+.2*edge)*smoothstep(.41,.81,wave);
          c+=light*.7*smoothstep(.8,.92,wave);
          c*=.53+.57*smoothstep(-1.4,1.5,q.z);
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }));
    water.position.y=-2.36;scene.add(water);
    const p=[],colors=[],indices=[];
    for(let i=0;i<=172;i++){
      const k=p.length/3,x=i*span/172-span*.5;
      const bank=.14*sin(2.5*x)+.08*cos(5.2*x);
      for(const [z,y,c] of [[1.56+bank,-2.56,0x353a2b],[2.11+bank,-1.69,0x75543b],[2.44+bank,-1.22,0x879235],[3.46,-1.2,0x55732b],[4.8,-2.42,0x40312b]]){
        p.push(x,y,z);
        const col=new T.Color(c).multiplyScalar(.92+.32*bank+.09*sin(i*77));
        colors.push(col.r,col.g,col.b);
      }
      if(i)for(let j=0;j<4;j++){
        const h=k+j;
        indices.push(h-5,h-4,h,h,h-4,h+1);
      }
    }
    const bank=new T.Mesh(geom(p,colors,indices),lit);
    bank.receiveShadow=true;banks.add(bank);
  }
  if(runner)for(const [root,rate] of [[rocky,.19],[valley,.39],[banks,.8]]){
    for(let i=-1;i<=1;i++){
      const tile=i===0?root:root.clone();
      if(i!==0)scene.add(tile);
      wind.push({tile,rate,offset:span*i});
    }
  }
  // Sky radiance in linear light. Filtered noise on a dome, no screen-space overlay.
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
        float air=1.-exp(-5.4*max(0.,d.y-sun.y+.24));
        vec3 rgb=mix(horizon,top,air);
        vec2 uv=d.xy*vec2(.047,.113);
        float field=texture2D(cells,uv).r*.55+texture2D(cells,uv*2.44).r*.26+
                    texture2D(cells,uv*5.77).r*.13+texture2D(cells,uv*11.3).r*.06;
        float cloud=smoothstep(.44,.70,field);
        vec3 lining=mix(light*1.5,mix(top,horizon,.6)*.78,smoothstep(.49,.76,field));
        rgb=mix(rgb,lining,cloud*.77);
        rgb+=light*(.4*exp(-4.*dist)+.88*exp(-19.*dist)+3.*(1.-smoothstep(.022,.026,dist)));
        gl_FragColor=vec4(rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  dome.userData.keep=true;dome.frustumCulled=false;dome.renderOrder=990;scene.add(dome);
  return {
    treeTemplate,grove,
    move(scroll){
      flow.value=scroll;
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
      leaf.color.copy(lit.color);twigs.color.copy(lit.color);
    }
  };
};
