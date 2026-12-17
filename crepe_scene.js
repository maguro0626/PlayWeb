window.CrepeScene=(()=>{
 const {canvas,rng,clamp,foods,cuts,sprinkles,disk,stamp,tau}=CrepeArt;
 const {sin,cos,PI,hypot,atan2}=Math,slope=.31,tilt=Math.sqrt(1-slope*slope);
 const mix=(a,b,t)=>a+(b-a)*t;
 function rim(s,a){
   const p=((a/tau+1)%1)*s.edge.length,n=Math.floor(p);
   return (.31+.655*mix(s.edge[n],s.edge[(n+1)%s.edge.length],p-n))*
     Math.sqrt(s.pour)*(1+.008*sin(17*a)+.006*sin(27*a)+.005*cos(11*a))
 }
 // Preserve relative positions when the filling bunches up at the cone opening.
 function filling(s,d,index,x=d.x,y=d.y){
   const f=s.fold;
   let lift=0;
   for(let j=0;j<index;j++){
     const o=s.drops[j],r=foods[o.i][2];
     if(hypot(o.x-x,o.y-y)<r+foods[d.i][2]*.68)lift+=r*(o.i===0||o.i===5?1.18:.48)
   }
   const h=d.pts?.952+.04*Math.sin(x*17+y*7):d.i===0?.486:d.i===5?.52:d.i===9?.88:.798;
   const z=h-.22*y;
   return [mix(x,x*.766,f),mix(y,(.59+.358*y-slope*z)/tilt,f),
     mix(.022+Math.min(lift,.28),z,f)+index*.0005]
 }
 function size(w,h){return Math.min(w/2.34,h/2.23)}
 function surface(c,s,maps){const k=s.base+':'+Math.round(s.heat*34)+':'+(s.serve===1);if(k===c.last)return false;c.last=k;CrepeArt.bake(c,s);return true}
 function create3D(T,el){
   const maps=CrepeArt.surfaces();
   const renderer=new T.WebGLRenderer({alpha:true,antialias:false,powerPreference:'high-performance',preserveDrawingBuffer:!!window.PWLive?.active&&!window.PW_MATCH});
   const screen=renderer.domElement;
   // Capture the lit station on changes to layout or cookware only. A second
   // transparent pass keeps all live ingredients, tools and their contact shadows.
   const still=canvas(),backdrop=still.canvas;
   const fixed=new T.Group(),moving=new T.Group();let cached='';
   el.replaceChildren(backdrop,screen);
   const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.1,22);
   scene.add(fixed,moving);
   scene.environment=PWStage.environment(T,'asmr');scene.environmentIntensity=.85;
   renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;
   renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
   cam.position.set(0,-slope*8,tilt*8);cam.lookAt(0,0,0);
   scene.add(new T.HemisphereLight(0xfff7f2,0xe4abba,1.44));
   const key=new T.DirectionalLight(0xfff4dd,2.05);
   key.position.set(-3,4,7);scene.add(key);key.castShadow=true;
   Object.assign(key.shadow.camera,{top:1.68,bottom:-1.68,left:-1.68,right:1.68,near:4,far:14});
   key.shadow.mapSize.set(512,512);key.shadow.bias=-.00036;key.shadow.normalBias=.004;key.shadow.radius=3.5;
   const fill=new T.DirectionalLight(0xffeded,.66);fill.position.set(2,-3,1);scene.add(fill);
   function tex(image){const t=new T.CanvasTexture(image);t.colorSpace=T.SRGBColorSpace;return t}
   function mat(color,more={}){return new T.MeshStandardMaterial({color,roughness:.55,...more})}
   function glossy(color,more={}){return new T.MeshPhysicalMaterial({color,roughness:.29,clearcoat:.32,clearcoatRoughness:.21,...more})}
   function add(p,o,x=0,y=0,z=0){o.position.set(x,y,z);p.add(o);return o}
   function group(p,...args){return add(p,new T.Group(),...args)}
   function mesh(p,g,m,x=0,y=0,z=0,casts=true){
     const obj=add(p,new T.Mesh(g,m),x,y,z);obj.castShadow=casts;obj.receiveShadow=true;return obj
   }
   function axis(g){return g.rotateX(PI/2)}
   function cylinder(p,r1,r2,h,m,x,y,z,n=48){return mesh(p,axis(new T.CylinderGeometry(r1,r2,h,n)),m,x,y,z)}
   const unitBall=new T.SphereGeometry(1,22,16);
   function ball(p,r,m,x,y,z,sy=1,sz=1){const o=mesh(p,unitBall,m,x,y,z);o.scale.set(r,r*sy,r*sz);return o}
   function ring(p,r,thick,m,x,y,z){return mesh(p,new T.TorusGeometry(r,thick,10,96),m,x,y,z)}
   const porcelain=glossy('#fff5da'),metal=mat('#f3e8cc',{metalness:.86,roughness:.24}),brass=mat('#e79a32',{metalness:.59,roughness:.3});
   const handles=mat('#b35c21'),jam=glossy('#d81e2e'),aqua=glossy('#0d9d9d');
   const shade=canvas(128);
   const grad=shade.createRadialGradient(64,64,8,64,64,64);grad.addColorStop(0,'#531801b5');grad.addColorStop(.6,'#57190066');grad.addColorStop(1,'#42140300');shade.fillStyle=grad;shade.fillRect(0,0,128,128);
   const ao=new T.MeshBasicMaterial({map:tex(shade.canvas),transparent:true,depthWrite:false});
   const shadowPlane=new T.PlaneGeometry(2,2);
   function shadow(p,x,y,z,r){const o=mesh(p,shadowPlane,ao,x,y,z,false);o.scale.set(r,r,1);return o}
   // Station, enamelware and inset cast iron. The camera never follows the tool.
   const table=mesh(fixed,new T.PlaneGeometry(8,8),mat('white',{map:tex(maps.table)}),0,0,-.205,false);
   table.material.map.wrapS=table.material.map.wrapT=T.RepeatWrapping;table.material.map.repeat.set(2,2);table.material.map.offset.set(.5,.5);
   shadow(fixed,.03,-.05,-.2,1.58);
   const stove=group(fixed);
   cylinder(stove,1.12,1.09,.13,aqua,0,0,-.125,112);
   ring(stove,1.095,.027,brass,0,0,-.077);
   cylinder(stove,1.07,1.09,.062,metal,0,0,-.049,112);
   ring(stove,1.052,.021,metal,0,0,-.013);
   cylinder(stove,1.035,1.035,.03,mat('white',{map:tex(maps.iron),roughness:.75,metalness:.24}),0,0,-.018,112);
   const plate=group(fixed);
   cylinder(plate,1.116,1,.103,porcelain,0,0,-.058,112);
   ring(plate,1.07,.014,aqua,0,0,-.002);ring(plate,1.104,.01,brass,0,0,.002);
   // Upload a single baked pattern. Browning only updates the recipe uniforms,
   // without copying the canvas and regenerating its mipmaps during every bake.
   const breadTex=tex(maps.brown);
   const batter={value:new T.Color()},toast={value:0},char={value:0};
   const crustGLSL=`
     uniform vec3 batter;
     uniform float toast, darken;
     vec3 bakeColor(vec3 pattern){
       vec3 cooked = mix(sqrt(batter), sqrt(pattern), toast);
       cooked = mix(cooked, vec3(.353,.132,.047), darken);
       return cooked*cooked;
     }
   `;
   const breadMat=mat('white',{map:breadTex,side:T.DoubleSide,roughness:.82});
   breadMat.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,{batter,toast,darken:char});
     shader.fragmentShader=crustGLSL+shader.fragmentShader.replace('#include <map_fragment>',
       'diffuseColor.rgb *= bakeColor(texture2D(map, vMapUv).rgb);')
   };
   // Use the same lit, deformable geometry on slow devices. Compute diffuse
   // light once per vertex on the hotplate. The finished dish always uses PBR.
   const panMat=new T.ShaderMaterial({
     uniforms:{pattern:{value:breadTex},batter,toast,darken:char},
     vertexShader:`
       varying vec2 sampleUV;
       varying vec3 irradiance;
       void main(){
         vec3 n = normalize(normalMatrix * normal);
         float key = max(dot(n, normalize(vec3(-3.,6.,5.4))),0.);
         float fill = max(dot(n, normalize(vec3(2.,-2.54,1.88))),0.);
         irradiance = vec3(.54,.51,.51) + vec3(.65,.59,.48)*key + vec3(.21,.18,.18)*fill;
         sampleUV = uv;
         gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
       }`,
     fragmentShader:crustGLSL+`
       varying vec2 sampleUV;
       varying vec3 irradiance;
       uniform sampler2D pattern;
       void main(){
         gl_FragColor=vec4(bakeColor(texture2D(pattern,sampleUV).rgb)*irradiance,1.);
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
       }`
   });
   const columns=112,rows=27,grid=new T.PlaneGeometry(1,1,columns,rows);
   const pos=grid.attributes.position,uv=grid.attributes.uv;
   const crust=mesh(moving,grid,breadMat);crust.frustumCulled=false;
   // Parametric fan, from the centre of the circular griddle to a folded cornet.
   function spread(s){
     const f=s.fold;
     for(let j=0,k=0;j<=rows;j++)for(let i=0;i<=columns;i++,k++){
       const u=i/columns,a=(u-.5)*tau,l=1-j/rows,r=rim(s,a)*l;
       const x=sin(a)*r,y=cos(a)*r;
       let px=x,py=y,pz=.009+.004*sin(x*14+y*18)*sin(y*26)+.008*(l**6)*cos(a*27);
       if(f>0){
         const ang=atan2(x,1+y),b=ang*2.94,v=hypot(x,1+y)/2;
         const w=.71*v*(1+.041*cos(b*13)+.028*sin(21*b)*l**3);
         px=mix(x,w*sin(b),f);
         py=mix(y,-.995+1.816*v-.092*(1-cos(b))*v+.045*sin(14*b)*v*l**4,f);
         pz+=f*(.08+v*.42*(1-cos(b))+.04*v*cos(12*b)+.02*b)
       }
       pos.setXYZ(k,px,py,pz);uv.setXY(k,.5+x*.5,.5+y*.5)
     }
     pos.needsUpdate=uv.needsUpdate=true;grid.computeVertexNormals();
   }
   const paper=group(moving);
   const sleeve=axis(new T.CylinderGeometry(.406,.028,1.04,72,1,true,PI));
   const jacket=mesh(paper,sleeve,mat('white',{map:tex(maps.paper),side:T.DoubleSide}));
   jacket.rotation.x=-PI/2+.28;jacket.position.set(0,-.536,.275);
   const label=mesh(paper,new T.CircleGeometry(.167,48),mat('white',{map:tex(maps.seal),transparent:true,alphaTest:.25}),0,-.436,.636);
   label.rotation.x=.642;
   // Contact shadows under the folded pastry and paper.
   const foot=shadow(paper,.052,.285,.002,.756);foot.scale.y=.572;foot.material=ao.clone();foot.material.opacity=.66;
   const sleeveShadow=shadow(paper,.045,-.32,.002,.43);sleeveShadow.scale.y=.77;sleeveShadow.material=foot.material;
   const whip=mat('#fffbea',{roughness:.47}),sample=[];
   // Star nozzle: spiral centreline, fluted cross-section, tapered tip.
   function swirl(){
     const n=92,m=18,g=new T.PlaneGeometry(1,1,m,n),p=g.attributes.position;
     for(let j=0,k=0;j<=n;j++)for(let i=0;i<=m;i++,k++){
       const t=j/n,a=t*15.3,b=i/m*tau,r=.57*(1-t)**.8,thick=.47*(1-.28*t)*(1-t**8)*(1+.16*cos(6*b+2*a));
       p.setXYZ(k,(r+thick*cos(b))*cos(a),(r+thick*cos(b))*sin(a),.24+1.13*t+thick*sin(b)+t**12*.28)
     }
     g.computeVertexNormals();return g
   }
   const cream=swirl();whip.side=T.DoubleSide;
   const ice=mat('#ff949b',{roughness:.88,vertexColors:true});
   const fruitMats=foods.map(v=>glossy(v[1]));
   function makeFood(id){
     const p=new T.Group(),rnd=rng(92+id),m=fruitMats[id];
     if(id===0)mesh(p,cream,whip);
     else if(cuts[id]){
       const path=new T.Shape();
       if(id===1){path.moveTo(0,-1);path.bezierCurveTo(-.4,-1,-1.35,.85,-.29,.94);path.lineTo(.29,.94);path.bezierCurveTo(1.35,.85,.4,-1,0,-1)}
       else path.absarc(0,0,.96,0,tau,false);
       const g=new T.ExtrudeGeometry(path,{depth:.24,bevelSize:.05,bevelThickness:.07,bevelSegments:3,curveSegments:20});
       const uv=g.attributes.uv;
       for(let j=0;j<uv.count;j++)uv.setXY(j,.5+uv.getX(j)*.5,.5+uv.getY(j)*.5);
       mesh(p,g,[glossy('white',{map:tex(cuts[id])}),m],0,0,.11);
     }else if(id===4){
       ball(p,1,m,0,0,.66,1,.89);ring(p,.23,.08,mat('#52508c'),.04,0,1.53)
     }else if(id===5){
       const g=new T.SphereGeometry(1,42,30),attr=g.attributes.position,colors=[];
       for(let j=0;j<attr.count;j++){
         const x=attr.getX(j),y=attr.getY(j),z=attr.getZ(j),v=1+.038*sin(18*x+23*y)*cos(z*27)+.035*sin(y*36)*cos(x*23);
         attr.setXYZ(j,x*v,y*v,z*v);const k=rnd()>.92?.54:1;colors.push(1,k,k)
       }
       g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();mesh(p,g,ice,0,0,.37);
     }else if(id===9){
       for(const side of [-1,1]){
         const leaf=ball(p,.4,m,side*.53,.49,.23,2.1,.32);leaf.rotation.z=-side*.8;
         const vein=ball(p,.037,mat('#bae655'),side*.51,.49,.357,18,.95);vein.rotation.z=-side*.8
       }
     }else if(id>=10){
       const n=id===10?5:18,chip=id===10;
       const bits=new T.InstancedMesh(chip?axis(new T.CylinderGeometry(.09,.31,.42,8)):new T.CapsuleGeometry(.075,.21,3,6),chip?m:mat('white'),n),o=new T.Object3D();
       for(let j=0;j<n;j++){
         const a=j*2.4,r=.87*Math.sqrt(j/n);o.position.set(r*sin(a),r*cos(a),chip?.23:.1);o.rotation.set(.12,.21,rnd()*tau);o.updateMatrix();
         bits.setMatrixAt(j,o.matrix);if(!chip)bits.setColorAt(j,new T.Color(sprinkles[j%6]))
       }
       p.add(bits)
     }else ball(p,1,m,0,0,.35,1,.64);
     return p
   }
   function food(id){return (sample[id]??=makeFood(id)).clone()}
   // Bowls at the edge of the worktop.
   const bowls=[];
   for(let j=0;j<4;j++){
     const p=group(fixed),rnd=rng(j*56),id=[1,4,3,2][j];
     cylinder(p,.318,.225,.18,porcelain,0,0,-.084);
     ring(p,.304,.024,j%2?jam:aqua,0,0,.01);shadow(p,.03,-.02,-.201,.41);
     for(let k=0;k<7;k++){
       const a=k*tau/6,r=k===6?0:.18,o=add(p,food(id),r*sin(a),r*cos(a),k*.011);
       o.scale.setScalar(.123);o.rotation.set(rnd()*.38-.18,.12,a)
     }
     bowls.push(p)
   }
   const bubbles=new T.InstancedMesh(new T.SphereGeometry(1,9,6),mat('#ffdb85'),68);
   moving.add(bubbles);bubbles.frustumCulled=false;
   const dummy=new T.Object3D(),rd=rng(57),spots=Array.from({length:68},()=>[rd()*tau,.9*Math.sqrt(rd()),rd(),.012+rd()*.033]);
   const tool=group(moving),stick=cylinder(tool,.032,.033,.94,handles,0,0,0);stick.rotation.y=PI/2;
   const grip=cylinder(tool,.033,.043,.98,handles,0,-.43,.22);grip.rotation.x=1.18;
   cylinder(tool,.046,.046,.1,brass,0,0,.04);
   const ladle=group(moving);
   ball(ladle,.198,metal,0,0,.04,1,.7);
   ball(ladle,.179,mat('#ffe7ae'),0,0,.103,1,.47);
   ring(ladle,.183,.013,metal,0,0,.098);
   const shaft=cylinder(ladle,.026,.026,.91,metal,.42,.19,.092);shaft.rotation.set(-1.5,1.17,0);
   const handle=cylinder(ladle,.045,.038,.58,jam,.81,.36,.126);handle.rotation.copy(shaft.rotation);
   const stream=cylinder(moving,.044,.063,.34,mat('#ffe7ae'),0,0,.17);
   const placed=new Map(),pool=group(moving);
   function decorate(s){
     for(const [d,obj] of placed)if(!s.drops.includes(d)){pool.remove(obj);if(d.pts)obj.geometry.dispose();placed.delete(d)}
     s.drops.forEach((d,j)=>{
       let obj=placed.get(d);
       if(d.pts){
         if(obj&&obj.userData.len===d.pts.length&&obj.userData.fold===s.fold)return;
         const vertices=d.pts.map(([x,y])=>{
           const v=filling(s,d,j,x,y);return new T.Vector3(v[0],v[1],v[2]+.015)});
         if(vertices.length===1)vertices.push(vertices[0].clone().addScalar(.004));
         const g=new T.TubeGeometry(new T.CatmullRomCurve3(vertices),Math.min(170,vertices.length*4),.013,8,false);
         if(!obj)obj=mesh(pool,g,fruitMats[d.i]);else {obj.geometry.dispose();obj.geometry=g}
         obj.userData.len=d.pts.length;obj.userData.fold=s.fold
       }else{
         if(!obj){obj=group(pool);obj.add(food(d.i));shadow(obj,.08,-.06,.004,1.22)}
         const v=filling(s,d,j),r=foods[d.i][2];obj.position.set(...v);
         obj.scale.setScalar(r*(1+s.fold*.13));obj.rotation.z=d.a;
         obj.children[0].rotation.x=(d.i===1?-.22:0)*s.fold;
         obj.children[1].visible=s.fold<.45;
       }
       placed.set(d,obj)
     })
   }
   let w=0,h=0,quality=0,prev='',radius=0,photo=false;
   function resize(W,H){
     w=W;h=H;radius=size(w,h);
     const x=w/(2*radius),y=h/(2*radius);
     Object.assign(cam,{left:-x,right:x,top:y,bottom:-y});cam.updateProjectionMatrix();
     renderer.setPixelRatio(Math.min(photo?2:quality>=2?1:1.65,devicePixelRatio,1480/Math.max(w,h)));renderer.setSize(w,h,false);
     bowls.forEach((p,i)=>p.position.set((i%2?-1:1)*Math.min(1.35,Math.max(.99,x-.135)),(i<2?1:-1)*Math.min(1.33,Math.max(1,y-.12)),0));
   }
   function draw(s){
     let batch=0;
     const serving=s.phase==='album'||s.phase==='result';
     if(serving!==photo){
       photo=serving;resize(w,h);cached='';
       renderer.shadowMap.enabled=photo||quality<3
     }
     moving.rotation.z=-.135*s.fold;
     const keyFrame=w+'x'+h+'-'+(s.serve<.5);
     if(keyFrame!==cached){
       fixed.visible=true;moving.visible=false;
       stove.visible=s.serve<.5;plate.visible=!stove.visible;
       renderer.render(scene,cam);batch=renderer.info.render.calls;
       backdrop.width=screen.width;backdrop.height=screen.height;
       still.drawImage(screen,0,0);cached=keyFrame;
       fixed.visible=false;moving.visible=true;
     }
     stove.visible=s.serve<.5;plate.visible=!stove.visible;
     const lift=sin(s.serve*PI);
     crust.visible=s.pour>0;crust.position.z=lift*.43;crust.rotation.y=lift*.32;
     paper.visible=s.fold>.58;
     if(paper.visible){const t=clamp((s.fold-.58)/.42);paper.position.y=t-1;paper.scale.setScalar(t)}
     if(crust.visible){
       crust.material=quality>=2&&s.serve===0?panMat:breadMat;
       batter.value.setHex([0xffebae,0x9f573a,0xbad564][s.base]);
       toast.value=clamp(s.heat*1.5,.36*s.serve,1)*(s.base?.56:1);
       char.value=clamp((s.heat-.76)*2.1,0,.65);
       const k=s.born+':'+s.pour+':'+s.cover+':'+s.fold;
       if(prev!==k){spread(s);prev=k}
     }
     ladle.visible=s.phase==='pour';stream.visible=ladle.visible&&s.pour>.001;
     const a=s.angle;
     if(ladle.visible){ladle.position.set(.15,.07,.33+.016*sin(s.t*4));ladle.rotation.y=-.25-s.pour*.85}
     tool.visible=s.phase==='spread';
     if(tool.visible){tool.position.set(.49*cos(a),.49*sin(a),.054);tool.rotation.z=a}
     bubbles.visible=s.phase==='bake'&&s.heat<.94;
     if(bubbles.visible){
       spots.forEach(([a,r,t,v],j)=>{
         const b=clamp(sin(PI*clamp((s.heat-.52*t)*2.6)));
         dummy.position.set(cos(a)*r,sin(a)*r,.009);dummy.scale.set(v*b,v*b,v*b*.48);dummy.updateMatrix();bubbles.setMatrixAt(j,dummy.matrix)
       });bubbles.instanceMatrix.needsUpdate=true
     }
     decorate(s);renderer.render(scene,cam);return batch+renderer.info.render.calls
   }
   return {screen,backdrop,resize,draw,quality(q){
     quality=q;if(q===2)resize(w,h);
     if(q===3&&!photo)renderer.shadowMap.enabled=false
   }}
 }
 // The light renderer uses the same pan coordinates, gestures and saved recipes.
 function create2D(el){
   const c=canvas(),screen=c.canvas,maps=CrepeArt.surfaces(),pie=canvas(512);el.replaceChildren(screen);
   let w,h,r,dpr;
   function resize(W,H){w=W;h=H;r=size(w,h);dpr=Math.min(devicePixelRatio,2);screen.width=w*dpr;screen.height=h*dpr}
   function draw(s){
     c.setTransform(dpr,0,0,dpr,0,0);c.translate(w/2,h/2);c.scale(r,r*tilt);c.fillStyle='#e9b679';c.fillRect(-5,-6,10,12);c.drawImage(maps.table,-2,-2,4,4);
     for(let j=0;j<4;j++){
       const x=(j%2?-1:1)*clamp(w/(2*r)-.135,.99,1.35),y=(j<2?-1:1)*clamp(h/(2*r)-.12,1,1.33);
       disk(c,x,y,.31,'#fff8ec');disk(c,x,y,.29,j%2?'#de3430':'#249b93');disk(c,x,y,.27,'#fff4de');
       for(let i=0;i<7;i++){const a=tau*i/6,rad=i===6?0:.17;stamp(c,[1,4,3,2][j],x+sin(a)*rad,y+cos(a)*rad,.114,a)}
     }
     c.shadowColor='#65250899';c.shadowBlur=r*.08;c.shadowOffsetY=.07*r;disk(c,0,.025,1.11,'#1d948c');c.shadowColor='transparent';
     disk(c,0,0,1.092,'#fff2d8');disk(c,0,0,1.065,s.serve<.5?'#737178':'#259e8e');disk(c,0,0,1.05,'#fff4de');
     if(s.serve<.5){c.save();c.beginPath();c.arc(0,0,1.038,0,tau);c.clip();c.drawImage(maps.iron,-1.04,-1.04,2.08,2.08);c.restore()}
     if(s.pour){
       surface(pie,s,maps);c.save();c.beginPath();
       for(let i=0;i<=120;i++){
         const a=i*tau/120,r=rim(s,a),x=r*cos(a),y=r*sin(a);
         const taper=clamp((y+1)*.535,.012,1),wx=clamp(x*1.05,-taper,taper);
         c.lineTo(mix(x,wx*.89,s.fold),-mix(y,.9*y+.036*sin(a*23)*clamp(y+.23),s.fold))
       }
       c.clip();c.drawImage(pie.canvas,-1,-1,2,2);c.restore()
     }
     if(s.phase==='bake')for(let i=1;i<46;i++){
       const v=Math.sqrt(i/54),u=Math.sin(Math.PI*clamp(2.5*(s.heat-(i*73%59)/115)));
       disk(c,cos(i*2.4)*v,sin(i*2.4)*v,.03*u,'#fff7b8aa')
     }
     if(s.phase==='pour'){
       c.lineWidth=.081;c.strokeStyle='#ab5533';c.beginPath();c.moveTo(.19,-.17);c.lineTo(1,-.54);c.stroke();
       disk(c,.18,-.18,.21,'#d9d6df');disk(c,.18,-.18,.172,'#ffecaf')
     }else if(s.phase==='spread'){
       c.save();c.rotate(-s.angle);c.fillStyle='#c07439';c.fillRect(.03,-.032,.9,.064);c.fillRect(.47,0,.062,.72);c.restore()
     }
     if(s.fold>.42){
       c.save();c.globalAlpha=(s.fold-.42)/.58;
       c.beginPath();c.moveTo(-.66,-.54);c.quadraticCurveTo(.12,-.14,.66,-.54);c.lineTo(0,.89);c.clip();
       c.drawImage(pie.canvas,-.77,-.6,1.54,1.5);c.restore()
     }
     c.shadowColor='#51231569';c.shadowBlur=r*.028;c.shadowOffsetY=r*.022;
     s.drops.forEach((d,j)=>{
       if(d.pts){
         c.beginPath();for(const [x,y] of d.pts){const v=filling(s,d,j,x,y);c.lineTo(v[0],-v[1]-s.fold*v[2]*slope)}
         c.lineWidth=.036;c.lineJoin=c.lineCap='round';c.strokeStyle=foods[d.i][1];c.stroke()
       }else{
         const v=filling(s,d,j);stamp(c,d.i,v[0],-v[1]-s.fold*v[2]*slope,foods[d.i][2]*1.1,-d.a)
       }
     });
     c.shadowColor='transparent';
     if(s.fold>.3){
       c.save();c.translate(0,1-s.fold);c.beginPath();c.moveTo(-.51,-.24);c.quadraticCurveTo(0,.05,.51,-.24);c.lineTo(0,1);c.clip();
       c.drawImage(maps.paper,-.51,-.24,1.02,1.24);c.drawImage(maps.seal,-.16,.1,.32,.32);c.restore()
     }
     return 0
   }
   return {screen,resize,draw,quality(){}}
 }
 return {create3D,create2D,size,tilt}
})();
