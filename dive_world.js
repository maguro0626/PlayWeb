// PlayWeb • Pearl Dive. Hand-built rigs, reef meshes and water shaders.
window.DiveWorld=async function(host){
 const T=await PWLoadThree(),D=window.DiveCore,pi=Math.PI,tau=pi*2,rand=D.random(7181);
 const renderer=new T.WebGLRenderer({alpha:false,antialias:devicePixelRatio<1.3,powerPreference:'high-performance'});
 const canvas=renderer.domElement,gl=renderer.getContext();
 const debug=gl.getExtension('WEBGL_debug_renderer_info');
 const software=debug&&/SwiftShader|llvmpipe|software/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
 let fence=null,lastDraw=0;
 canvas.addEventListener('webglcontextlost',()=>{fence=null});
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
 host.prepend(canvas);
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(55,1,.18,93);
 scene.environment=PWStage.environment(T,'starrhythm');scene.environmentIntensity=.44;
 scene.fog=new T.FogExp2(0x108aac,.046);
 const V=(...a)=>new T.Vector3(...a), C=c=>new T.Color(c);
 const group=(par,x=0,y=0,z=0)=>{const g=new T.Group();g.position.set(x,y,z);par.add(g);return g};
 const hemi=new T.HemisphereLight(0xfff1da,0x74abcb,1.63);scene.add(hemi);
 for(const [color,power,x,y,z] of [[0xffe7b5,3.13,-4,6,3],[0xafffff,4.4,2,4,-4],[0x53cfff,1.1,-4,0,-5]]){
  const l=new T.DirectionalLight(color,power);l.position.set(x,y,z);scene.add(l)
 }
 const mats={
  fur:new T.MeshStandardMaterial({vertexColors:true,roughness:.72}),
  stone:new T.MeshLambertMaterial({vertexColors:true}),
  candy:new T.MeshStandardMaterial({vertexColors:true,metalness:.14,roughness:.3}),
  brass:new T.MeshStandardMaterial({vertexColors:true,metalness:.65,roughness:.22}),
  gilt:new T.MeshLambertMaterial({vertexColors:true,emissive:0xe9bc3c,emissiveIntensity:.58,fog:false}),
  light:new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
 };
 // One repeating, mipmapped field for the whole reef. Red stores light
 // filaments, green mineral mottling and blue the grain of the otter's coat.
 const seaTime={value:0},waterNoise=D.random(28),data=new Uint8Array(128*128*4);
 for(let j=0;j<128;j++)for(let i=0;i<128;i++){
  const x=i*tau/128,y=j*tau/128,u=x+.59*Math.sin(2*y)+.21*Math.cos(x+y*3);
  const v=y+.51*Math.cos(2*x)+.18*Math.sin(4*y-x);
  const light=Math.sin(2*u-v)+Math.cos(3*v+u)*.63+Math.sin(u+v*2)*.5;
  const lichen=.48+.15*Math.sin(u*3+v)+.13*Math.cos(u+v*5)+.09*Math.sin(v*15-3*u)+.29*(waterNoise()-.5);
  data.set([245/(1+light*light*84),Math.min(255,Math.max(0,lichen*255)),255*waterNoise(),255],4*(i+j*128))
 }
 const surface=new T.DataTexture(data,128,128);
 surface.generateMipmaps=true;surface.magFilter=T.LinearFilter;surface.minFilter=T.LinearMipmapLinearFilter;
 surface.wrapS=surface.wrapT=T.RepeatWrapping;surface.needsUpdate=true;
 for(const m of [mats.fur,mats.stone]){
  const coat=m===mats.fur;
  m.onBeforeCompile=prog=>{
   prog.uniforms.oceanDetail={value:surface};prog.uniforms.oceanT=seaTime;
   prog.vertexShader='varying vec3 samplePoint;\n'+prog.vertexShader.replace('#include <begin_vertex>',`
     #include <begin_vertex>
     samplePoint=position;
   `);
   prog.fragmentShader='uniform sampler2D oceanDetail;uniform float oceanT;varying vec3 samplePoint;\n'+prog.fragmentShader
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 detailUV=samplePoint.xy+vec2(.48,.73)*samplePoint.z;
      ${coat?`
        // Comb the coat around the muzzle. Strand direction follows
        // the head, including during the roll, instead of the camera.
        detailUV.x-=.28*samplePoint.y*samplePoint.x;
        detailUV.y+=.27*samplePoint.x*samplePoint.x;
        vec3 fibre=texture2D(oceanDetail,detailUV*vec2(1.31,.26)).rgb;
        float locks=texture2D(oceanDetail,detailUV*vec2(.32,.082)+fibre.g*.022).b;
        diffuseColor.rgb*=.51+.48*fibre.b+.26*fibre.g+.26*locks;
        diffuseColor.rgb+=vec3(.092,.047,.023)*smoothstep(.67,.96,fibre.b)*locks;
      `:`
        vec3 mineral=texture2D(oceanDetail,detailUV*.219).rgb;
        float caustic=texture2D(oceanDetail,detailUV*.194+vec2(oceanT*.024,0.)).r;
        vec3 strata=texture2D(oceanDetail,detailUV*vec2(.47,1.29)+mineral.g*.067).rgb;
        float bed=smoothstep(-.21,1.6,samplePoint.y);
        float fleck=smoothstep(.37,.93,strata.g+.28*mineral.g);
        diffuseColor.rgb*=vec3(.23,.31,.39)+mineral.g*vec3(.78,.63,.58)+vec3(.52,.49,.41)*fleck;
        diffuseColor.rgb*=.57+.52*bed;
        diffuseColor.rgb+=caustic*vec3(.043,.156,.14);
      `}
    `);
   if(!coat)prog.fragmentShader=prog.fragmentShader.replace('#include <fog_fragment>',`
      #include <fog_fragment>
      // The water column veils the distant cliffs first. Store the
      // incident light in display space, matching the background pass.
      float haze=smoothstep(5.,32.,vFogDepth);
      float sunward=smoothstep(-.25,.54,-vViewPosition.y/vFogDepth);
      gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.38,.9,.97),(.018+.244*haze)*sunward);
   `);
   if(coat)prog.fragmentShader=prog.fragmentShader.replace('#include <opaque_fragment>',`
      float silver=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      float fringe=silver*silver*smoothstep(-.48,.8,normal.y);
      outgoingLight+=vec3(.22,.35,.38)*fringe*(.56+.45*locks+.46*fibre.b);
      outgoingLight*=.89+.11*smoothstep(-.59,.16,normal.y);
      #include <opaque_fragment>
   `);
  }
 }
 const prim=new Map();
 function geo(key,build){if(!prim.has(key))prim.set(key,build());return prim.get(key)}
 const tr=new T.Object3D(),v=V(),n=V(),nm=new T.Matrix3();
 // Bake each rigid body by material, preserving indices and smooth normals.
 function kit(){
  const buckets={};
  function add(g,c,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0,m='fur'){
   const b=buckets[m]||(buckets[m]={pos:[],normal:[],color:[],idx:[]}),base=b.pos.length/3;
   const tone=C(c);
   tr.position.set(x,y,z);tr.rotation.set(rx,ry,rz);tr.scale.set(sx,sy,sz);tr.updateMatrix();
   nm.getNormalMatrix(tr.matrix);
   for(let i=0;i<g.attributes.position.count;i++){
    v.fromBufferAttribute(g.attributes.position,i).applyMatrix4(tr.matrix);
    n.fromBufferAttribute(g.attributes.normal,i).applyNormalMatrix(nm);
    const k=m==='light'?1:.83+.17*n.y;
    b.pos.push(v.x,v.y,v.z);b.normal.push(n.x,n.y,n.z);b.color.push(tone.r*k,tone.g*k,tone.b*k);
   }
   const count=g.index?.count||g.attributes.position.count;
   for(let i=0;i<count;i++)b.idx.push(base+(g.index?g.index.getX(i):i));
  }
  const oval=(c,x,y,z,w,h,d,m,rz=0,rx=0,ry=0,l=16)=>add(geo('s'+l,()=>new T.SphereGeometry(1,software?Math.max(6,Math.round(l*.78)):l,Math.max(software?4:6,Math.floor(l*(software?.53:.7))))),c,x,y,z,w,h,d,rx,ry,rz,m);
  // Eroded shelf cross sections share indexed rings. Keep the top
  // irregular and the rim rolled over so grazing light catches its lip.
  const rock=(c,x,y,z,w,h,d,ry=0,rz=0)=>{
   const id=Math.floor(37*Math.abs(z+ry))%7,small=d<.5;
   const shell=geo('shelf'+id+'/'+small,()=>{
    const pts=[0,-1,0],idx=[],sides=small?6:8;
    const rings=small?[[.96,-.34],[.76,.59]]:[[.6,-.88],[1,-.27],[.95,.49],[.71,.81]];
    for(const [r,u] of rings){
     const start=pts.length/3;
     for(let j=0;j<sides;j++){
      const a=tau*j/sides,b=a+id;
      const radius=r*(1+.123*Math.sin(3*b+u)+.075*Math.cos(7*b-u));
      pts.push(radius*Math.sin(a),u+r*(.19*Math.cos(3*b)+.12*Math.sin(5*b+u)),radius*Math.cos(a));
      const l=start+j,m=start+(j+1)%sides;
      if(start===1)idx.push(0,m,l);
      else idx.push(l-sides,m-sides,l,m-sides,m,l)
     }
    }
    const cap=pts.length/3;pts.push(0,1,0);
    for(let j=0;j<sides;j++)idx.push(cap-sides+j,cap-sides+(j+1)%sides,cap);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setIndex(idx);g.computeVertexNormals();return g
   });
   add(shell,c,x,y,z,w,h,d,.1,ry,rz,'stone');
  };
  const rod=(c,x,y,z,r,h,m='brass',rz=0,rx=0,top=1,l=14)=>add(geo('c'+l+'/'+top,()=>new T.CylinderGeometry(top,1,1,l)),c,x,y,z,r,h,r,rx,0,rz,m);
  const hoop=(c,x,y,z,r,d,m='brass',rx=0,ry=0,rz=0,sy=1)=>add(geo('h'+d/r,()=>new T.TorusGeometry(1,d/r,d/r<.11?4:8,software?22:32)),c,x,y,z,r,r*sy,r,rx,ry,rz,m);
  function path(c,pts,r,m='fur',steps=12){
   const line=new T.CatmullRomCurve3(pts.map(q=>V(...q)));
   const g=new T.TubeGeometry(line,steps,r,software?4:6,false);
   add(g,c,0,0,0,1,1,1,0,0,0,m);g.dispose();
  }
  function gem(c,x,y,z,w,h,d,m='candy',rz=0){
   add(geo('gem',()=>new T.OctahedronGeometry()),c,x,y,z,w,h,d,0,0,rz,m)
  }
  function star(c,x,y,z,r,m='brass'){
   add(geo('star',()=>{
    const s=new T.Shape();
    for(let i=0;i<10;i++){const a=i*pi/5,d=i%2?.48:1;s[i?'lineTo':'moveTo'](Math.sin(a)*d,Math.cos(a)*d)}
    s.closePath();return new T.ExtrudeGeometry(s,{depth:.14,bevelThickness:.085,bevelSize:.05,bevelSegments:1});
   }),c,x,y,z,r,r,r,0,0,0,m)
  }
  function bake(parent,multiplicity=0){
   const out=[];
   for(const [type,b] of Object.entries(buckets)){
    const g=new T.BufferGeometry();
    for(const [key,a] of [['position',b.pos],['normal',b.normal],['color',b.color]])g.setAttribute(key,new T.Float32BufferAttribute(a,3));
    g.setIndex(b.idx);g.computeBoundingSphere();
    const o=multiplicity?new T.InstancedMesh(g,mats[type],multiplicity):new T.Mesh(g,mats[type]);
    if(multiplicity){o.frustumCulled=false;o.instanceMatrix.setUsage(T.DynamicDrawUsage);o.count=0}
    parent.add(o);out.push(o);
   }
   return out;
  }
  return {oval,hoop,rod,path,gem,rock,star,add,bake}
 }
 const gold=0xffac23,lemon=0xffdd59,ivory=0xffefd1,fur=0x9f4a29,lightFur=0xd98547,
  ink=0x211626,teal=0x067481,aqua=0x00ddd1,coral=0xff4736,black=0x162c4b;
 const hero=group(scene),head=group(hero,0,.48,0),torso=group(hero),eyes=group(head,0,.045,0);
 const scarf=group(hero,0,-.12,0),flippers=[],arms=[],tail=group(hero,0,-.76,-.24);
 const face=kit(),eye=kit(),suit=kit(),sock=kit(),collar=kit();
 face.oval(fur,0,0,0,.884,.784,.76,'fur',0,0,0,36);
 face.oval(lightFur,0,.035,.108,.857,.708,.72,'fur',0,0,0,32);
 face.oval(0xffce8c,0,-.205,.34,.79,.495,.548,'fur',0,0,0,32);
 face.path(0x103955,[[.82,.14,.27],[.87,.14,-.08],[.61,.14,-.57],[0,.14,-.756],[-.61,.14,-.57],[-.87,.14,-.08],[-.82,.14,.27]],.071,'candy',32);
 face.path(gold,[[.82,.155,.279],[.93,.155,-.08],[.63,.155,-.62],[0,.155,-.817],[-.63,.155,-.62],[-.93,.155,-.08],[-.82,.155,.279]],.016,'brass',32);
 for(let s of [-1,1]){
  face.oval(fur,s*.671,.49,-.075,.254,.26,.186,'fur',-s*.35);
  face.oval(0xf6a679,s*.689,.516,.027,.163,.166,.102,'fur');
  face.oval(ivory,s*.206,-.194,.793,.304,.209,.156,'fur',s*.1,0,0,26);
  face.oval(0xf98076,s*.568,-.197,.697,.121,.07,.044,'fur',-s*.15,0,s*.59);
  for(let j=0;j<3;j++)face.oval(0x9f6040,s*(.291+.065*(j%2)),-.15-j*.05,.94-j*.012,.017,.014,.014);
  for(let j=0;j<2;j++)face.path(ivory,[[s*.405,-.205-j*.066,.88],[s*.643,-.197-j*.105,.85],[s*(.928-.08*j),-.16-j*.18,.699]],.012);
  // Enamel rims frame real irises, pupils and two pin-point highlights.
  const x=.348*s;
  face.hoop(0x06354c,x,.103,.721,.311,.068,'candy',-.07,s*.33,0,1.02);
  face.hoop(aqua,x,.102,.744,.312,.047,'candy',-.07,s*.33);
  face.hoop(lemon,x,.096,.778,.286,.023,'brass',-.07,s*.33);
  eye.oval(0x331828,x,.021,.774,.151,.198,.096,'candy',0,0,s*.21,26);
  eye.oval(0xae5830,x,-.025,.809,.134,.149,.078,'candy');
  eye.oval(ink,x,.042,.838,.125,.157,.064,'candy');
  eye.oval(0xfffffc,x-.046,.118,.899,.055,.055,.024,'light');
  eye.oval(0xffefc8,x+.055,.006,.9,.025,.025,.018,'light');
  face.path(0xfffafe,[[x-.215,.225,.8+s*.06],[x-.145,.293,.82+s*.046],[x-.051,.33,.81]],.016,'light');
  for(let j=0;j<5;j++){
   const a=pi*(j*.19-.32),dx=s*.321*Math.cos(a);
   face.oval(j===1?0xffeda6:0xc88625,x+dx,.103+.321*Math.sin(a),.792-dx*s*.36,.024,.024,.028,'brass',0,0,0,7);
  }
  // Flexible goggle gasket and the second reflection at the waterline.
  face.path(0x96ebee,[[x+s*.19,.247,.756],[x+s*.22,.184,.746],[x+s*.227,.15,.743]],.009,'light',5);
  eye.path(0xda8638,[[x-.048,-.084,.882],[x,-.1,.887],[x+.061,-.077,.88]],.012,'candy',6);
  face.oval(teal,s*.83,.117,.3,.102,.174,.123,'candy');
  face.oval(gold,s*.85,.117,.374,.067,.087,.083,'brass');
  face.path(0x4b2020,[[0,-.237,.966],[s*.075,-.303,.942],[s*.171,-.27,.941]],.019);
 }
 face.oval(0x321524,0,-.114,.957,.139,.092,.078,'candy',0,0,0,22);
 face.oval(0xffe5cb,-.05,-.085,1.025,.041,.014,.01,'light');
 face.oval(0x672839,0,-.316,.894,.137,.115,.034);
 face.oval(0xff8a90,0,-.369,.915,.092,.043,.024);
 for(let j=-1;j<2;j++)face.oval(j?0xb66032:0xd97a35,j*.112,.736,.046,.11,.176-Math.abs(j)*.05,.112,'fur',-.56-j*.37);
 face.path(black,[[.71,-.28,.25],[.986,-.2,.17],[.999,.534,.062],[.937,.879,.078]],.066,'candy');
 face.rod(gold,.945,.895,.078,.104,.262,'brass',.124);
 for(let j=0;j<3;j++)face.rod(j===1?teal:lemon,.951-.006*j,.809+.046*j,.078,.108,.025,'candy',.124);
 face.rod(coral,.93,1.012,.077,.111,.1,'candy',.124);
 face.rod(black,.921,1.069,.078,.081,.02,'candy',.124);
 face.bake(head);eye.bake(eyes);
 suit.oval(fur,0,-.476,0,.594,.714,.503,'fur',0,0,0,28);
 suit.oval(ivory,0,-.428,.207,.525,.615,.37,'fur',0,0,0,24);
 suit.hoop(black,0,-.723,0,.53,.062,'candy',pi/2,0,0,.95);
 suit.oval(0xe89941,0,-.701,.516,.162,.116,.051,'brass');
 suit.star(0xfff295,0,-.689,.583,.091,'light');
 for(const s of [-1,1]){
  suit.path(teal,[[s*.38,-.754,.39],[s*.42,-.451,.407],[s*.31,-.13,.34],[s*.33,-.134,-.267],[s*.36,-.69,-.418]],.07,'candy');
  suit.path(lemon,[[s*.379,-.721,.455],[s*.403,-.44,.479],[s*.319,-.165,.409]],.012,'brass',7);
  suit.oval(lemon,s*.365,-.583,.475,.07,.051,.023,'brass');
  // Twin bottles and valves on the back.
  suit.rod(gold,s*.174,-.454,-.514,.171,.66);
  for(let t of [-1,1]){
   suit.oval(lemon,s*.174,-.454+t*.33,-.514,.169,.13,.17,'brass');
   suit.rod(black,s*.174,-.454+t*.244,-.514,.185,.083,'candy');
  }
  suit.rod(teal,s*.174,-.049,-.514,.076,.112);
  // Pressure-bottle regulators and the flexible feed lines, visible from behind.
  suit.hoop(lemon,s*.174,-.161,-.514,.169,.016,'brass',pi/2);
  suit.hoop(lemon,s*.174,-.747,-.514,.169,.016,'brass',pi/2);
  suit.path(black,[[s*.174,-.013,-.514],[s*.3,-.041,-.61],[s*.389,-.29,-.556],[s*.449,-.53,-.396],[s*.424,-.609,-.281]],.038,'candy',12);
  suit.rod(0x204059,s*.174,-.454,-.684,.096,.054,'candy',0,pi/2);
  suit.hoop(0xffd764,s*.174,-.454,-.721,.089,.013);
  suit.oval(0xa6ffff,s*.174,-.454,-.722,.065,.065,.016,'candy');
  suit.oval(0xffffce,s*.157,-.428,-.743,.019,.019,.009,'candy');
  const arm=group(hero,s*.48,-.28,0),paw=kit();
  paw.oval(fur,s*.262,0,0,.355,.173,.19,'fur');
  paw.oval(lightFur,s*.511,.028,.017,.215,.181,.156,'fur');
  for(let i=-1;i<=1;i++)paw.oval(0xf0b775,s*(.675-.04*i*i),i*.108+.046,.048,.08,.059,.085,'fur');
  paw.oval(0x96422b,s*.536,.02,.162,.103,.086,.021,'fur');
  paw.bake(arm);arms.push(arm);
  const leg=group(hero,s*.231,-.945,.042),fin=kit();
  fin.oval(fur,0,-.182,0,.172,.317,.171);
  fin.oval(teal,0,-.34,.035,.204,.145,.198,'candy');
  fin.oval(aqua,0,-.512,.169,.229,.31,.091,'candy',0,-.36);
  for(let i=-1;i<=1;i++)fin.oval(0x076077,i*.096,-.54,.26,.017,.205,.019,'candy',i*.086,-.36);
  fin.path(0x8effef,[[-.157,-.581,.221],[-.125,-.702,.235],[0,-.782,.245],[.125,-.702,.235],[.157,-.581,.221]],.018,'candy',8);
  fin.bake(leg);flippers.push(leg);
 }
 suit.bake(torso);
 sock.oval(fur,0,-.47,-.173,.168,.69,.154,'fur',0,.34);sock.bake(tail);
 collar.hoop(0xffffff,0,0,0,.558,.118,'candy',pi/2,0,0,.91);
 collar.oval(0xffffff,-.41,-.054,.456,.177,.167,.099,'candy');
 collar.oval(0xffffff,-.516,-.235,.503,.123,.254,.043,'candy',-.38);
 const wrap=collar.bake(scarf)[0];wrap.material=wrap.material.clone();
 const dyes=[coral,0x8844ff,0xf86bb4,0xffc115,0x22ce64];
 // Ocean backdrop. Rays and surface ripples are evaluated in the shader.
 const blue=[0x056689,0x214892,0x42257f],sky=[0x70f2da,0x86ddff,0xf38bcc];
 const uniforms={clock:{value:0},high:{value:C(sky[0])},low:{value:C(blue[0])},beam:{value:1}};
 uniforms.detail={value:surface};
 const backdrop=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms,depthWrite:false,depthTest:false,
 vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
 fragmentShader:`varying vec2 v;uniform float clock,beam;uniform vec3 high,low;uniform sampler2D detail;
 void main(){
   float t=clock*.52;
   float w=v.x+.275*(1.-v.y),x=12.*w;
   float bands=.4*sin(1.7*x+t)+.28*sin(x*4.-t*.81)+.12*sin(x*8.+t);
   float sun=smoothstep(.14,1.03,v.y);
   float foam=sin(35.*w+sin(v.y*105.+t)*2.)*cos(v.y*187.+t*1.5+cos(v.x*27.+t));
   vec3 c=mix(low*.1,low,clamp(v.y*1.14,0.,1.));
   c=mix(c,high,sun*sun*.89);
   c+=beam*(vec3(.69,1.,.94)*pow(max(0.,bands+.35),3.)*.39*sun+max(0.,foam)*.42*smoothstep(.8,1.,v.y));
   c+=vec3(.55,.91,1.)*.78*exp(-length((v-vec2(.62,1.04))*vec2(5.,7.)));
   vec2 uv=vec2(v.x*1.38+t*.014,(1.-v.y)*3.1+t*.016);
   vec3 water=texture2D(detail,uv).rgb;
   float halo=exp(-length((v-vec2(.38,1.02))*vec2(7.,9.)));
   c+=vec3(.74,.62,.37)*halo+.105*high*(water.g-.42);
   // Refract narrow shafts from the surface and fade out with depth.
   vec2 refractUV=vec2(w*2.9+.045*water.g, .18*v.y+t*.031);
   vec3 shaft=texture2D(detail,refractUV).rgb;
   c+=beam*vec3(.45,.87,.81)*(.29*shaft.r+.14*shaft.g)*sun;
   c+=smoothstep(.68,1.,v.y)*water.r*vec3(.34,.61,.74);
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
 }`}));
 backdrop.frustumCulled=false;backdrop.renderOrder=-10;scene.add(backdrop);
 // Concentrate vertices inside the visible wedge, where the ripples
 // pass close to the swimmer. The fade is complete at 48 world units.
 uniforms.lane={value:0};
 const ground=new T.Mesh(new T.PlaneGeometry(2,2,46,35),new T.ShaderMaterial({uniforms,vertexShader:`
 varying vec3 p;uniform float clock;
 void main(){
  float t=.5*(position.y+1.);
  float distanceToEye=1.+50.*t*t;
  vec3 v=vec3(position.x*(2.+distanceToEye*1.62),distanceToEye-40.,0.);
  p=vec3(v.x,v.y-clock*2.5,0.);
  v.z=.18*sin(p.x+sin(p.y*.65))+.09*cos(p.y+p.x*.47);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
 }`,fragmentShader:`varying vec3 p;uniform float clock,lane;uniform vec3 high,low;uniform sampler2D detail;
 void main(){
  float t=clock*.47;vec2 v=p.xy*.86;
  float a=sin(v.x*1.3+t+sin(v.y*1.6))+cos(v.y*1.5-t+sin(v.x*1.31));
  float b=sin(v.x*1.93-t+cos(v.y*.83))+cos(v.y*2.9+t+sin(v.x*1.69));
  vec3 stone=texture2D(detail,p.xy*.45).rgb;
  // Asymmetric sand ripples, coarse grains and lit drifts. Varying
  // the crest spacing avoids the appearance of a tiled floor.
  vec3 grit=texture2D(detail,p.xy*1.27).rgb;
  float slope=sin(p.y*16.+1.8*a+.4*b+sin(p.x*4.)+stone.g*.97);
  float ripples=.099*slope+.051*slope*slope+.21*(grit.g-.45);
  vec3 sand=mix(low,vec3(.81,.74,.427),.55)*(.56+.33*stone.g+.16*stone.b+ripples);
  vec3 c=mix(sand,low,.27+.22*smoothstep(1.5,5.,abs(v.x))+.105*a)+.038*b;
  c+=texture2D(detail,p.xy*.16+vec2(.03*t,.016*t)).r*vec3(.11,.21,.24);
  c+=vec3(.48,.97,1.)*(.31/(1.+36.*a*a)+.13/(1.+30.*b*b));
  float bank=smoothstep(lane-.9,lane+.65,abs(p.x)+.43*stone.g+.11*b);
  c*=1.-.39*bank;
  c=mix(c,low,.84*smoothstep(.973,.998,gl_FragCoord.z));
  // Blend the far plane into the actual refracted sky, including the
  // bright shafts on wide screens.
  float visibility=1.-smoothstep(19.,48.,1./gl_FragCoord.w);
  gl_FragColor=vec4(c,visibility);
  #include <colorspace_fragment>
 }`}));
 ground.material.transparent=true;ground.frustumCulled=false;ground.renderOrder=-2;
 ground.rotation.x=-pi/2;ground.position.z=-32;scene.add(ground);
 // A sunken sanctuary far beyond the collectible lane. Profiles of the
 // cliffs, suspended arch and flanking towers all share one stone batch.
 const horizon=group(scene),temple=kit(),ruinRand=D.random(674);
 for(const side of [-1,1]){
  for(let j=0;j<14;j++){
   const x=.56+j*.296,z=.42*ruinRand()-.64,h=(.7+ruinRand()*.64+Math.sin(x*2.29)*.31)*(j?.91:.39);
   temple.rock(j%2?0x173661:0x11425d,x*side,h*.31,z,.33,h*.7,.35,ruinRand(),.11*ruinRand());
   temple.rock(0x25797c,x*side,h*.9,z,.31,.14,.36,ruinRand());
   if(!(j%2))temple.rock(0x133354,x*side,h*.46,-.55,.39,h*.83,.29,ruinRand());
  }
  for(let j=0;j<3;j++){
   const x=side*(.58+.164*j),h=1.99-.158*j,z=j*.034+.37;
   temple.rod(0x1a5960,x,h*.5,z,.066,h,'stone',0,0,.78,8);
   for(let u=0;u<3;u++)temple.rod(u===1?0xf2b965:0x265364,x,h-u*.081,z,.08,.034,u===1?'gilt':'stone',0,0,1,8);
   temple.gem(0x6dc2bd,x,h+.125,z,.066,.146,.078,'stone')
  }
  for(let j=0;j<4;j++){
   const h=2.12-j*.096,x=.73+j*.023;
   temple.path(j%2?0x58a9a1:0xcb9964,[[.27*side,1.77,.36],[.56*side,h-.113,.48],[x*side,h,.37],[side*(x+.207),h+.232,.32]],.021,j%2?'stone':'gilt',9)
  }
 }
 for(let j=-4;j<=4;j++){
  const a=j*pi/10,x=.742*Math.sin(a),y=1.062+.99*Math.cos(a);
  temple.gem(j%2?0x61cfc9:0xe7c277,x,y,.456,.043,.069,.033,'gilt',-a);
 }
 // A stepped foundation ties the half-buried arc into the reef.
 for(let j=0;j<4;j++)temple.rod(j%2?0x2f879a:0x1c5c79,0,.024+.06*j,.52,.842-.048*j,.071,'stone');
 temple.hoop(0x205469,0,1.073,.29,.71,.088,'stone',0,0,0,1.34);
 temple.hoop(0xcc9564,0,1.05,.446,.718,.019,'gilt',0,0,0,1.34);
 temple.hoop(0xf6ca83,0,1.05,.448,.642,.009,'gilt',0,0,0,1.34);
 temple.hoop(0x72d1c0,0,2.14,.36,.139,.022,'gilt');
 temple.gem(0xecba66,0,2.14,.35,.049,.211,.052,'gilt');
 temple.bake(horizon);
 const reefDetail=D.random(313);
 const reef=[],fronds=[0xfc5e5b,0xfda33c,0xf5518b,0xf2b935,0xc16bff];
 for(let i=0;i<8;i++){
  const g=group(scene),k=kit();
  for(let j=0;j<10;j++){
   const x=rand()*3,y=.27+rand()*.71,z=rand()*6-3;
   k.rock([0x185378,0x216891,0x266592,0x175074][j%4],x,y-.68,z,1.19,y+.25,1.36,rand()*3,rand()-.5);
   k.rock([0x138b9e,0x1b978f,0x449f8f,0x1d7da4][j%4],x,y*2-.67,z,.97,.36,1.13,rand()*3);
   if(j<5){
    const dx=reefDetail()*.65-.76,dz=z+reefDetail()*2-1;
    k.rock(j%2?0x6bbb9a:0x2a877e,dx,.06,dz,.29,.19,.43,reefDetail()*3);
    k.rock(0x357183,dx+.31,.043,dz+.3,.21,.14,.22);
   }
  }
  for(let j=0;j<5;j++){
   const x=-.08+rand()*1.79,z=rand()*5-2.5;
   const c=fronds[(i+j)%5],h=.6+rand()*1.35;
   k.path(c,[[x,.44,z],[x-.25,1+h*.25,z],[x+.025,1+h*.71,z],[x-.08,1+h,z]],.086,'stone',7);
   for(let t=0;t<5;t++){
    const y=1+h*(t*.107+.12),dx=(t%2===0?.46:-.63)*(.72+.75*reefDetail()),dz=z+reefDetail()*.56-.28;
    k.path(c,[[x-.14,y,z],[x+dx*.8,y+.08,z],[x+dx,y+.39,dz],[x+dx-.031,y+.62,dz]],.064,'stone',6);
    const tip=t%2?0xffd19a:0xffebba;
    k.add(geo('polyp',()=>new T.IcosahedronGeometry(1)),tip,x+dx-.031,y+.62,dz,.083,.108,.083,0,0,0,'stone');
    k.path(c,[[x+dx*.93,y+.255,dz],[x+dx*1.27,y+.314,dz+.081],[x+dx*1.4,y+.491,dz+.14]],.043,'stone',2);
    k.gem(tip,x+dx*1.4,y+.496,dz+.14,.056,.09,.056,'stone');
   }
   // Keep the legacy stream stable for rock, school and bubble positions.
   for(let t=0;t<5;t++)rand();
  }
  for(let j=0;j<2;j++){
   const x=2.05+rand()*1.74,z=rand()*4-2,h=2+rand()*4;
   k.rock(0x155273,x,h*.4,z,1.46,h*.58,1.36,rand());
   k.rock(0x129495,x,h*.92,z,1.2,.48,1.25);
  }
  if(i%3===0){
   for(let j=0;j<2;j++){
    const h=3+j*1.93;
    // Align the bands, grooves and abacus with the column axis.
    const z=-1+j*1.62;
    k.rod(0x6399a6,.78,h/2,z,.419,h,'stone');
    for(let n=0;n<9;n++){
     const a=tau*n/9;
     k.rod(0x367787,.78+.416*Math.cos(a),h/2,z+.416*Math.sin(a),.046,h-.18,'stone',0,0,1,5);
    }
    k.rod(0x6bbab2,.78,h-.142,z,.464,.334,'stone',0,0,1.36);
    k.rod(0x468695,.78,.66,z,.681,.61,'stone',0,0,.71);
    for(let n=0;n<3;n++)k.rod(0xffba48,.78,h-.15-n*.54,-1+j*1.62,.476,.127,'stone');
    k.rod(0x7acbbf,.75,h+.07,-1+j*1.62,.687,.253,'stone');
   }
  }
  // Curved blades replace the former smooth spears. A dozen reusable
  // templates keep the reef light enough for a fresh start on mobile.
  for(let j=0;j<8;j++){
   const x=ruinRand()*2.4-.25,z=ruinRand()*5.9-2.95,H=.8+ruinRand()*1.74;
   for(let leaf=-2;leaf<=2;leaf++){
    const variant=Math.floor(ruinRand()*12);
    const blade=geo('kelp'+variant,()=>{
     const pos=[],idx=[],phase=tau*variant/12;
     for(let l=0;l<=5;l++){
      const t=l/5,w=.101*Math.pow(Math.sin(t*pi),.61)+.002;
      for(const s of [-1,0,1])pos.push(.115*Math.sin(t*7+phase)*t+w*s,t,
       .154*Math.sin(t*7.7+phase)+.051*(1-Math.abs(s)));
      if(l>0)for(let r=0;r<2;r++){
       const a=l*3+r;idx.push(a-3,a-2,a,a,a-2,a+1)
      }
     }
     const g=new T.BufferGeometry();
     g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
     return g
    });
    k.add(blade,[0x138a68,0x49b578,0x06a090,0x74bb66,0x10a3a9][leaf+2],x,.41,z+leaf*.047,
      1,H*(1-.19*Math.abs(leaf)),1,.14,leaf*.45,-leaf*.207,'stone');
   }
   if(j%3===0)for(let n=0;n<3;n++){
    const y=.56+.19*n+ruinRand()*.27;
    k.rod(0xc45a35,x+n*.16,y-.252,z+.22,.084,.48,'stone',0,0,1.21,7);
    k.rod(0xffba5f,x+n*.16,y,z+.22,.114,.058,'stone',0,0,1,7);
    k.rod(0x753141,x+n*.16,y+.032,z+.22,.082,.012,'stone',0,0,1,7);
   }
  }
  k.bake(g);reef.push(g);
 }
 // Stone moon gates and tall luminous crystals are landmarks in the two deeper seas.
 const ruins=kit(),spires=kit();
 for(let i=0;i<2;i++){
   const x=i*1.48+.44,top=6.8-i*.86;
   ruins.rod(0x50869e,x,top/2,0,.48,top,'stone');
   for(let j=0;j<4;j++){
     const y=j===0?.4:top-j*.29;
     ruins.rod(j===2?0xffcb62:0x367589,x,y,0,.596,.18,j===2?'light':'stone');
   }
   ruins.gem(0x9af9ff,x,top+.15,0,.348,.691,.357,'light')
 }
 ruins.hoop(0x599cb4,1.09,4.65,0,1.81,.33,'stone');
 ruins.hoop(0x98eefd,1.09,4.65,.26,1.81,.068,'light');
 for(let i=0;i<7;i++){
   const x=.3+(i%3)*.75,y=2.6+1.33*Math.sin(i*8),z=1.4*Math.cos(i*22);
   spires.gem(i%2?0x7c5fd7:0x4782ef,x,y-.19,z,.49,y,.55,'stone',-.17);
   spires.gem(i%2?0xffc0ee:0x80fcfd,x+.38,y*1.75,z,.276,.89,.25,'light',-.17)
 }
 const columns=group(scene),crystals=group(scene);
 const columnsM=ruins.bake(columns,8),crystalsM=spires.bake(crystals,8);
 const schools=[];
 for(let i=0;i<5;i++){
  const f=kit(),g=group(scene);
  for(let j=0;j<14;j++){
   const x=rand()*5-2.5,y=rand()*2,z=rand()*3,side=i%2?1:-1;
   f.oval(i%2?0x45e0f7:0xffb838,x,y,z,.26,.109,.08,'stone',0,0,0,8);
   f.gem(0xffbc56,x-.235*side,y,z,.105,.109,.022,'stone');
   f.gem(0xffe19b,x-.049*side,y+.092,z,.08,.072,.023,'stone');
   f.gem(0xfff3d4,x-.056*side,y-.021,z+.071,.093,.046,.021,'stone');
   f.gem(ink,x+.15*side,y+.031,z+.062,.031,.031,.02,'stone')
  }
  f.bake(g);schools.push(g)
 }
 // Procedural glow sprite. One texture for the sparkle and caustic layers.
 const pixels=new Uint8Array(64*64*4);
 for(let i=0;i<4096;i++){
  const r=Math.hypot(i%64-31.5,Math.floor(i/64)-31.5)/32;
  pixels.set([255,255,255,255*Math.exp(-5.6*r*r)*Math.max(0,Math.min(1,6*(1-r)))],i*4);
 }
 const soft=new T.DataTexture(pixels,64,64);soft.needsUpdate=true;
 const cloud=new T.BufferGeometry(),dots=[];
 for(let n=0;n<520;n++)dots.push(rand()*34-17,rand()*24-10,rand()*36-30);
 cloud.setAttribute('position',new T.Float32BufferAttribute(dots,3));
 const dust=new T.Points(cloud,new T.PointsMaterial({size:.143,color:0xccffff,opacity:.77,transparent:true,map:soft,blending:T.AdditiveBlending,depthWrite:false}));
 scene.add(dust);
 const assets={};
 function batch(key,k,count=22){
  const meshes=k.bake(scene,count);
  assets[key]={count:0,draw(x,y,z,r,rx=0,ry=0,rz=0,sy=1){
   if(this.count>=count)return;
   tr.position.set(x,y,z);tr.rotation.set(rx,ry,rz);tr.scale.set(r,sy*r,r);tr.updateMatrix();
   for(const m of meshes)m.setMatrixAt(this.count,tr.matrix);
   this.count++;
  },flush(){for(const m of meshes){m.count=this.count;if(this.count)m.instanceMatrix.needsUpdate=true}this.count=0}};
 }
 for(const [name,c] of [['pearl',0xfffbeb],['gold',0xffca22],['ruby',0xff1658]]){
  const k=kit();
  if(name==='ruby'){k.gem(c,0,0,0,.314,.5,.314,'light');k.hoop(lemon,0,0,0,.52,.045,'brass',0,.19)}
  else{
   k.oval(c,0,0,0,.222,.222,.222,'candy',0,0,0,10);
   k.oval(name==='pearl'?0x93fff5:0xffeb63,-.016,.025,.055,.196,.183,.172,'light',0,0,0,10);
   k.oval(0xffffff,-.072,.102,.179,.061,.061,.025,'light',0,0,0,8);
   k.hoop(name==='pearl'?0xfff697:lemon,0,0,0,.274,.033,'light',-.51,.21,0);
  }
  batch(name,k)
 }
 const ring=kit();
 ring.hoop(gold,0,0,0,.94,.094);ring.hoop(0xfffa83,0,0,.081,.925,.035,'light');
 for(let j=0;j<8;j++){const a=tau*j/8;ring.gem(ivory,.94*Math.cos(a),.94*Math.sin(a),.096,.071,.121,.077,'light',a-pi/2)}
 batch('ring',ring,6);
 const shell=kit();
 for(let i=-3;i<=3;i++){
  shell.oval(i%2?0xff6c86:0xff9863,i*.105,.105,0,.14,.476,.128,'candy',-.24*i);
  shell.oval(ivory,i*.105,-.18,.17,.12,.32,.129,'candy',-.24*i,1.14)
 }
 shell.oval(lemon,0,.064,.266,.253,.246,.256,'brass');
 shell.star(0xfffc9d,0,.071,.526,.158,'light');batch('chest',shell);
 for(const type of ['puff','jelly']){
  const k=kit(),puff=type==='puff';
  k.oval(puff?0xf43827:0xc84afe,0,0,0,.527,.464,.485,'candy');
  if(puff){
   k.oval(0xffb643,0,-.206,.022,.48,.31,.433);
   for(let i=0;i<12;i++){
    const a=tau*i/12;
    k.rod(ivory,-Math.sin(a)*.524,Math.cos(a)*.51,0,.099,.317,'fur',a,0,.001,7)
   }
  }else{
   k.hoop(0xff72e3,0,-.148,0,.478,.084,'light',pi/2);
   for(let i=-2;i<=2;i++)k.path(i%2?0xc626ef:0xff82e4,[[i*.19,-.21,0],[i*.211+.081,-.635,0],[i*.227,-.87,0],[i*.191-.11,-1.03+.075*Math.abs(i),0]],.059,'candy',8);
  }
  for(const s of [-1,1]){
   k.oval(ivory,s*.192,.05,.418,.144,.138,.071);
   k.oval(ink,s*.15,.049,.49,.067,.094,.026);
   k.oval(0x311433,s*.193,.146,.509,.19,.044,.037,'fur',s*.42);
  }
  k.hoop(puff?0xff673b:0x9a114b,0,-.139,.483,.074,.037,'fur');
  batch(type,k,12);
 }
 const warning=kit();
 warning.hoop(0xff5528,0,0,0,.72,.037,'light');
 warning.rod(0xffeb9a,0,.94,0,.065,.24,'light');
 warning.oval(0xffeb9a,0,.75,0,.059,.059,.059,'light');
 batch('warning',warning,3);
 const sparks=kit();sparks.star(0xfff594,0,0,0,.103,'light');batch('spark',sparks,96);
 const balls=kit();balls.hoop(0x83ebff,0,0,0,.117,.009,'light');balls.oval(0xddffff,-.055,.068,0,.031,.023,.014,'light');
 batch('air',balls,64);
 const halo=kit();halo.hoop(0x95fffe,0,0,0,1.24,.034,'light');halo.hoop(0xfffa93,0,0,0,1.4,.016,'light',-.21);
 batch('guard',halo,2);
 const shade=new T.Mesh(new T.PlaneGeometry(3.5,2.42),new T.MeshBasicMaterial({color:0x002044,map:soft,transparent:true,opacity:.43,depthWrite:false}));
 shade.rotation.x=-pi/2;scene.add(shade);
 const lights=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:soft,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}),36);
 lights.frustumCulled=false;scene.add(lights);
 const pops=[];
 function burst(type,x,y){
  for(let i=0;i<11;i++){
   const a=rand()*tau,r=.12+.19*rand();
   pops.push({type,x,y,vx:r*Math.cos(a),vy:r*Math.sin(a),t:0});
  }
  if(pops.length>84)pops.splice(0,pops.length-84)
 }
 let W,H,w,h,k,wide,size=0,quality=0,sample=0,elapsed=0,zone=-1,inTitle=false;
 const stats={calls:0,tris:0,quality:0,frames:0,fps:0};
 function resize(){
  W=host.clientWidth||1;H=host.clientHeight||1;
  const aspect=W/H;wide=aspect>1.21;
  w=Math.max(4.25,3.58*aspect);h=w/aspect;k=Math.min(w/4.25,h/3.58);
  const ratio=Math.min(window.devicePixelRatio||1,(software?[1.04,.95,.78,.66]:[1.75,1.48,1.08,.83])[quality],Math.sqrt(1450000/W/H));
  size=inTitle?Math.max(ratio,Math.min(1.14,devicePixelRatio,Math.sqrt(920000/W/H))):ratio;renderer.setPixelRatio(size);renderer.setSize(W,H,false);
  cam.fov=Math.atan(h/8)*360/pi;cam.aspect=aspect;cam.position.set(0,h*.48,8);
  cam.updateProjectionMatrix();cam.projectionMatrix.elements[9]=-.28;cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  ground.position.y=-.54*h-.45*k;uniforms.lane.value=w*.745;
 }
 resize();
 PWStage.finishScene(T,scene,'rakko');
 const a=new T.Vector3();
 const track=new T.Object3D();
 function render(s,map,time,dt,menu){
  // Keep at most one outstanding frame on a slow GPU. Never block input on a readback.
  if(fence){
   const ready=gl.clientWaitSync(fence,0,0);
   if(ready===gl.TIMEOUT_EXPIRED)return;
   gl.deleteSync(fence);fence=null
  }
  const now=performance.now(),span=lastDraw?(now-lastDraw)*.001:0;
  lastDraw=now;
  if(dt>0)dt=Math.min(.25,span);
  if(!W||W!==host.clientWidth||H!==host.clientHeight||inTitle!==menu){
   inTitle=menu;resize();sample=0;elapsed=0
  }
  if(zone!==s.zone){
   zone=s.zone;uniforms.high.value.set(sky[zone]);uniforms.low.value.set(blue[zone]);scene.fog.color.set(blue[zone]);
  }
  const moving=s.phase==='swim',trip=menu?time*.46:s.phase==='ready'?0:s.time*5.76;
  uniforms.clock.value=trip*.4+time*.14;
  seaTime.value=time;
  const U=w*.745,Y=h*.483;
  horizon.position.set(.25*Math.sin(.13*time),ground.position.y,-19.4);
  horizon.scale.set(Math.min(w*1.35,h*1.38),h*(menu&&!wide?.87:1),1);
  const sway=Math.sin(time*1.82),vx=D.clamp((s.tx-s.x)*2.4,-1,1);
  const scale=menu?Math.min(w*.507,h*.431):k*(wide?.53:.606);
  hero.position.set(menu?(wide?-.415*w:0):s.x*U,menu?(wide?.19:.218)*h+sway*.078:s.y*Y+.024*sway,0);
  hero.scale.setScalar(scale);
  hero.rotation.order='YXZ';
  if(menu)hero.rotation.set(.024+.049*sway,-.236+.115*Math.sin(time*.86),.097*Math.sin(time*1.24),'YXZ');
  else hero.rotation.set(1.071+Math.sin(time*9)*.053+(s.ty-s.y)*.18,pi-vx*.48+(s.dash?tau*Math.min(1,s.dash*1.6):0),.43*vx,'YXZ');
  hero.visible=!s.safe||Math.sin(time*41)>-.36||menu;
  wrap.material.color.set(dyes[s.hue]||coral);
  head.rotation.x=menu?.047*sway:-.27;head.rotation.z=menu?.095*sway:-.13*vx;
  eyes.scale.y=.068+.932*Math.min(1,Math.abs(time%3.45-3.285)/.109);
  tail.rotation.x=.29*Math.sin(time*6);
  for(let i=0;i<2;i++){
   const sign=i?1:-1,beat=Math.sin(time*(menu?3.2:11)+i*pi);
   arms[i].rotation.z=sign*(menu?(i?.74+.36*beat:-.4+.12*beat):-.44+.28*beat);
   arms[i].rotation.y=-sign*(menu?.36:.17);
   flippers[i].rotation.x=-.32+beat*(menu?.24:.58);
   flippers[i].rotation.z=sign*(menu?.31:.17);
  }
  shade.visible=quality<3;shade.position.set(hero.position.x,ground.position.y+.26,0);shade.scale.setScalar(scale*1.31);
  let i=0;
  for(const g of reef){
   const side=i%2?1:-1;
   const d=((Math.floor(i/2)*7.4+2.1-trip+2960)%29.6)-4.8;
   g.position.set(side*(U+1.08+.29*Math.sin(i*3.9)),ground.position.y-.05,-d);
   g.scale.set(side,Math.max(1,h/5.1),1.16);
   if(s.zone){
    tr.position.set(side*(U+1.53),ground.position.y,-d);
    tr.rotation.set(0,-side*.23,.08*Math.cos(i));tr.scale.set(side,Math.max(1,h/5.7),1);
    tr.updateMatrix();
    for(const mesh of s.zone===1?columnsM:crystalsM)mesh.setMatrixAt(i,tr.matrix)
   }
   i++
  }
  columns.visible=s.zone===1;crystals.visible=s.zone===2;
  if(s.zone)for(const mesh of s.zone===1?columnsM:crystalsM){mesh.count=8;mesh.instanceMatrix.needsUpdate=true}
  i=0;for(const g of schools){
   const sign=i%2?1:-1;
   g.position.set(sign*((time*(1.05+.23*i)+i*13)%28-14),h*(.384+.211*i)+.39*Math.sin(time+i*.5),-5-i*3);
   g.rotation.z=.118*Math.cos(time*.82+i);g.visible=i<(quality>=2?3:5);i++
  }
  dust.rotation.y=.031*Math.sin(time*.51);dust.position.set(.5*sway,.46*Math.sin(time),Math.sin(time*.81)*1.8);
  let ng=0;
  function glow(x,y,z,r,col){
   if(quality>0&&!menu||ng>=36)return;
   track.position.set(x,y,z);track.scale.setScalar(r);track.updateMatrix();
   lights.setMatrixAt(ng,track.matrix);lights.setColorAt(ng++,C(col));
  }
  if(!menu&&map)for(const o of map.items){
   const ahead=o.t-(s.phase==='ready'?0:s.time);
   if(s.taken[o.id]||ahead<-.39||ahead>(quality===3?5.15:6.8))continue;
   const [x,y]=D.position(o,s.time),z=-ahead*5.76;
   const r=k*D.clamp((ahead+.39)/.22,0,1)*(1+.25*Math.max(0,ahead)),enemy=o.kind==='puff'||o.kind==='jelly';
   const dx=x*U,dy=y*Y;
   const pulse=o.kind==='puff'?1+.098*Math.cos(time*5+o.phase):1;
   const stretch=o.kind==='jelly'?1+.105*Math.sin(time*6+o.phase):1;
   assets[o.kind].draw(dx,dy,z,r*pulse,0,o.kind==='ruby'?time*2:Math.sin(time*2+o.phase)*.16,o.kind==='ring'?time*.7:Math.sin(time*2.7+o.phase)*.1,stretch);
   if(enemy&&D.threat(s,o))assets.warning.draw(dx,dy,z,r*(1+.035*Math.sin(time*14)));
   if(!enemy)glow(dx,dy,z+.05,r*(o.kind==='ring'?2.8:1.41),o.kind==='pearl'?0x76faff:0xffae3e)
  }
  if(menu){
   for(let i=0;i<11;i++){
    const angle=time*.33+i*.55,dx=(wide?-.38*w:0)+Math.cos(angle)*scale*1.56,dy=h*.226+Math.sin(angle)*scale*1.06;
    assets[i%4?'pearl':'gold'].draw(dx,dy,-.94+Math.cos(angle*2)*.42,.67+.22*Math.sin(angle*3));
    glow(dx,dy,-1,1.47,0xccffff)
   }
  }
  if(!menu&&(s.shield||s.dash)){
   assets.guard.draw(hero.position.x,hero.position.y,0,.86*k,0,0,time*2);
   glow(hero.position.x,hero.position.y,-.62,3.65,0x49fff4)
  }
  if(!menu&&s.dash){
   for(let j=0;j<21;j++){
    const t=(time*2.45+j/21)%1,a=j*2.399;
    assets.air.draw(hero.position.x+Math.cos(a)*(.66+t)*k,hero.position.y+Math.sin(a)*(.65+t)*k,t*2.5,.57*(1-t),0,0,a)
   }
  }
  for(let j=0;j<(quality>=2?14:24);j++){
   const t=(time*.215+j*.618)%1;
   assets.air.draw(Math.cos(j*38.62)*w*.96+Math.sin(t*5)*.16,(t*2-1)*h,-(j%5)*1.84,.19+(.74+.7*Math.cos(j*1.39))*Math.sin(t*pi));
  }
  for(let j=pops.length-1;j>=0;j--){
   const b=pops[j];b.t+=dt*1.76;
   if(b.t>1){pops.splice(j,1);continue}
   assets[b.type==='hit'?'air':'spark'].draw((b.x+b.vx*b.t)*U,(b.y+b.vy*b.t+.04*b.t)*Y,b.t,1.1*(1-b.t),0,0,b.t*5);
  }
  lights.visible=ng>0;lights.count=ng;
  if(ng){lights.instanceMatrix.needsUpdate=true;lights.instanceColor.needsUpdate=true}
  for(const inst of Object.values(assets))inst.flush();
  renderer.render(scene,cam);
  fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
  if(window.PWLive?.specCount)PWLive.keepLayer?.(canvas,false);
  stats.calls=renderer.info.render.calls;stats.tris=renderer.info.render.triangles;
  stats.frames++;stats.quality=quality;stats.ratio=size;
  if((moving||menu)&&span>0&&dt>0){
   elapsed+=span;sample++;
   if(elapsed>1.12&&sample>=3){
    stats.fps=sample/elapsed;
    if(stats.fps<(menu?14:29)&&quality<3){quality++;uniforms.beam.value=quality<3?1:.63;resize()}
    elapsed=0;sample=0
   }
  }
 }
 return {canvas,render,stats,burst};
};
