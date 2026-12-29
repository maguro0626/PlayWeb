window.CrepeScene=(()=>{
 const {canvas,rng,clamp,foods,cuts,sprinkles,disk,stamp,tau}=CrepeArt;
 const {sin,cos,PI,hypot,atan2}=Math,slope=.31,tilt=Math.sqrt(1-slope*slope);
 const mix=(a,b,t)=>a+(b-a)*t;
 function rim(s,a){
   const p=((a/tau+1)%1)*s.edge.length,n=Math.floor(p);
   return (.31+.655*mix(s.edge[n],s.edge[(n+1)%s.edge.length],p-n))*
     Math.sqrt(s.pour)*(s.chef?clamp((s.chef.portion/70)**.19,.83,1.02):1)*(1+.008*sin(17*a)+.006*sin(27*a)+.005*cos(11*a))
 }
 // The cone progressively compresses the arranged pieces into its opening.
 // Cache solid positions in order, so drizzles can trace the actual relief.
 function layout(s){
   const f=s.fold,stack=[];
   const radius=d=>foods[d.i][2]*(d.size||1)*(1+f*.16);
   const height=d=>radius(d)*([1.42,.405,.405,.405,1.54,1.33,0,0,0,.46,.46,.25][d.i]||.2)*slice(d);
   function locate(d,j,x=d.x,y=d.y){
     const u=mix(x,x*.765,f),v=mix(y,.47+.437*y,f);
     let z=mix(.024,.466-.21*y-.18*x*x,f);
     for(let k=0;k<j;k++){
       const a=s.drops[k];
       if(a.pts){
         if(a.i===0&&!d.pts){
           const r=.057*(a.size||1)+radius(d)*.7;
           for(let n=1;n<a.pts.length;n++){
             const [ax,ay]=a.pts[n-1],[bx,by]=a.pts[n];
             const dx=bx-ax,dy=by-ay,t=clamp(((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1));
             if(hypot(x-ax-t*dx,y-ay-t*dy)<r){
               z=Math.max(z,stack[k][2]+.092*(a.size||1));break
             }
           }
         }
         continue
       }
       const prior=stack[k],q=hypot(prior[0]-u,prior[1]-v)/radius(a);
       if(q>1.17)continue;
       const cap=a.i>=1&&a.i<=3?clamp((1.14-q)*5.8):Math.sqrt(clamp(1-(q/1.09)**2));
       const top=prior[2]+height(a)*cap;
       if(d.pts&&cap>0)z=Math.max(z,top+.004);
       else if(!d.pts&&q<.91)z=Math.max(z,Math.min(top-.007,.48+.48*f))
     }
     return [u,v,z+j*.0002]
   }
   s.drops.forEach((d,j)=>stack.push(locate(d,j)));
   return {stack,locate,radius}
 }
 function slice(d){return (d.mm||6)/6}
 function size(w,h){return Math.min(w/2.34,h/2.23)}
 function surface(c,s,maps){const k=s.base+':'+Math.round((CrepeArt.face(s))*34)+':'+(s.serve===1);if(k===c.last)return false;c.last=k;CrepeArt.bake(c,s);return true}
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
   scene.environment=PWStage.environment(T,'asmr');scene.environmentIntensity=.64;
   renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.025;
   renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
   cam.position.set(0,-slope*8,tilt*8);cam.lookAt(0,0,0);
   scene.add(new T.HemisphereLight(0xfff7ef,0xba8c7a,.86));
   const key=new T.DirectionalLight(0xfff0d3,2.78);
   key.position.set(-4.25,4.35,6.6);scene.add(key);key.castShadow=true;
   Object.assign(key.shadow.camera,{top:1.68,bottom:-1.68,left:-1.68,right:1.68,near:4,far:14});
   key.shadow.mapSize.set(512,512);key.shadow.bias=-.00036;key.shadow.normalBias=.004;key.shadow.radius=3.5;
   const fill=new T.DirectionalLight(0xc3e5ff,.76);fill.position.set(2,-3,1);scene.add(fill);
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
   // Long fibres run along the wooden handle, across its end cap.
   const maple=canvas(128,256),burl=rng(473);
   maple.fillStyle='#b26932';maple.fillRect(0,0,128,256);
   for(let i=0;i<290;i++){
     const x=128*burl(),y=burl()*348-110,d=119*burl()+35;
     maple.strokeStyle=i%3?'#6930034d':'#fcdc837a';maple.lineWidth=.3+burl()*2.2;
     maple.beginPath();maple.moveTo(x,y);
     maple.bezierCurveTo(x+3,y+d*.24,x+1,y+d*.84,x-.45,y+d);maple.stroke()
   }
   const timber=tex(maple.canvas);
   const handles=mat('white',{map:timber,bumpMap:timber,bumpScale:.002,roughness:.44});
   const jam=glossy('#d81e2e'),aqua=glossy('#087c76');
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
   // Machine marks and oil patina follow the brushed iron surface.
   const machine=canvas(768),patina=rng(554);
   machine.drawImage(maps.iron,0,0,768,768);
   for(let j=0;j<490;j++){
     const a=patina()*tau;
     machine.beginPath();machine.arc(384,384,patina()*384,a,a+.19+patina()*1.85);
     machine.strokeStyle=j%2?'#fff3c61e':'#24131f35';machine.lineWidth=.36+patina();machine.stroke()
   }
   const sheen=machine.createLinearGradient(0,0,512,768);
   sheen.addColorStop(0,'#f1c98812');sheen.addColorStop(.18,'#fff1c32e');
   sheen.addColorStop(.4,'#1a102333');sheen.addColorStop(1,'#1407196a');
   machine.fillStyle=sheen;machine.fillRect(0,0,768,768);
   const iron=tex(machine.canvas);
   cylinder(stove,1.035,1.035,.03,mat('white',{map:iron,bumpMap:iron,bumpScale:.02,roughness:.59,metalness:.34}),0,0,-.018,112);
   ring(stove,1.021,.004,brass,0,0,-.003);
   const plate=group(fixed);
   // A thrown porcelain lip, enamel inlay and a gilded laurel frieze.
   // Leave the centre flat for contact with the pastry as it folds.
   const silhouette=[[0,-.11],[.77,-.11],[.843,-.096],[.959,-.058],[1.092,0],[1.115,.024],
     [1.12,.044],[1.111,.055],[1.098,.06],[1.076,.056],[1.012,.018],[.987,.002],[.946,-.006],[0,-.006]];
   const dish=axis(new T.LatheGeometry(silhouette.map(q=>new T.Vector2(...q)),136));
   mesh(plate,dish,porcelain);
   ring(plate,1.1,.01,brass,0,0,.056);
   ring(plate,1.022,.009,brass,0,0,.023);
   const glaze=axis(new T.LatheGeometry([[1.086,.057],[1.069,.054],[1.018,.021]].map(q=>new T.Vector2(...q)),128));
   mesh(plate,glaze,aqua,0,0,0,false);
   const laurel=new T.InstancedMesh(new T.SphereGeometry(1,10,6),brass,160),leafPose=new T.Object3D();
   for(let i=0;i<160;i++){
     const a=Math.floor(i/2)*tau/80,side=i%2?1:-1,r=1.053+side*.015;
     leafPose.position.set(cos(a)*r,sin(a)*r,.046+side*.01);
     leafPose.scale.set(.032,.009,.006);
     leafPose.rotation.set(.08,side*.18,a+1.57-side*.39,'ZYX');
     leafPose.updateMatrix();laurel.setMatrixAt(i,leafPose.matrix)
   }
   laurel.computeBoundingSphere();plate.add(laurel);
   // Upload a single baked pattern. Browning only updates the recipe uniforms,
   // without copying the canvas and regenerating its mipmaps during every bake.
   const breadTex=tex(maps.brown);
   const batter={value:new T.Color()},toast={value:0},char={value:0};
   const crustGLSL=`
     uniform vec3 batter;
     uniform float toast, darken;
     varying float spreadRadius;
     vec3 bakeColor(vec3 pattern,vec2 coord){
       // Steam pockets take colour at their edges before the centre sets.
       // Use the same stable UV field on the griddle and on the folded mesh.
       float radial=length(coord-.5);
       float rim = smoothstep(.397, .484, radial+.023*(.5-pattern.g));
       float cell = smoothstep(.09,.78,pattern.g);
       float lace = smoothstep(.07,.36,pattern.g)*(1.-smoothstep(.36,.69,pattern.g));
       float edge = clamp(fwidth(pattern.g)*3.,0.,1.);
       float setHeat=clamp(toast+toast*(1.-toast)*(.86*rim+.72*lace-.21*cell),0.,1.);
       float toastSpot=1.-smoothstep(.12,.45,pattern.g);
       pattern *= mix(vec3(.69,.44,.25),vec3(1.06,1.,.94),cell);
       pattern *= 1.-toastSpot*vec3(.19,.29,.35);
       pattern *= mix(vec3(1.),vec3(.49,.26,.13),rim*.85);
       pattern *= 1.-vec3(.3,.41,.49)*lace*edge;
       // The liquid meniscus follows the actual edge of the pour. A
       // bright reflection thins out as this portion of batter sets.
       float liquid=1.-smoothstep(.02,.42,toast);
       float lip=smoothstep(.82,.99,spreadRadius);
       float glint=max(0.,1.-abs(spreadRadius-.942)*32.);
       vec3 wet=batter*(1.-liquid*(.24*lip+.08*lace));
       wet+=liquid*(.39+.46*cell)*glint*vec3(.8,.91,1.);
       // Preserve matcha and cocoa in the centre. Only the dry edge and
       // raised bubbles should fully take on the caramel colour.
       float flavour = 1.-smoothstep(.38,.82,batter.r);
       vec3 infused = batter * (.55 + .65 * cell);
       vec3 base = mix(pattern,infused,flavour*.84*(1.-.67*rim-.23*lace));
       vec3 cooked = mix(sqrt(wet), sqrt(base), setHeat);
       cooked = mix(cooked, vec3(.353,.132,.047), darken*(.86+.32*rim+.17*lace));
       return cooked*cooked;
     }
   `;
   const breadMat=mat('white',{map:breadTex,bumpMap:breadTex,bumpScale:.007,side:T.DoubleSide,roughness:.68});
   breadMat.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,{batter,toast,darken:char});
     shader.vertexShader='attribute float radius;varying float spreadRadius;\n'+
       shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nspreadRadius=radius;');
     shader.fragmentShader=crustGLSL+shader.fragmentShader.replace('#include <map_fragment>',
       'diffuseColor.rgb *= bakeColor(texture2D(map, vMapUv).rgb,vMapUv);')
   };
   // Use the same lit, deformable geometry on slow devices. Compute diffuse
   // light once per vertex on the hotplate. The finished dish always uses PBR.
   const panMat=new T.ShaderMaterial({
     uniforms:{pattern:{value:breadTex},batter,toast,darken:char},
     vertexShader:`
       varying vec2 sampleUV;
       varying vec3 irradiance;
       attribute float radius;
       varying float spreadRadius;
       void main(){
         spreadRadius=radius;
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
         gl_FragColor=vec4(bakeColor(texture2D(pattern,sampleUV).rgb,sampleUV)*irradiance,1.);
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
       }`
   });
   const columns=160,rows=36,grid=new T.PlaneGeometry(1,1,columns,rows);
   const pos=grid.attributes.position,uv=grid.attributes.uv;
   grid.setAttribute('radius',new T.BufferAttribute(Float32Array.from(
     {length:pos.count},(_,i)=>1-Math.floor(i/(columns+1))/rows),1));
   const crust=mesh(moving,grid,breadMat);crust.frustumCulled=false;
   // Parametric fan, from the centre of the circular griddle to a folded cornet.
   function spread(s){
     const f=s.fold;
     for(let j=0,k=0;j<=rows;j++)for(let i=0;i<=columns;i++,k++){
       const u=i/columns,a=(u-.5)*tau,l=1-j/rows,r=rim(s,PI/2-a)*l;
       const x=sin(a)*r,y=cos(a)*r;
       let px=x,py=y,pz=.009+.004*sin(x*14+y*18)*sin(y*26)+(.001+.007*s.cover)*(l**6)*cos(a*27);
       if(s.chef){
         const c=s.chef;
         pz+=.004*(c.portion-40)/70+.021*(1-c.blend)*sin(x*66)*cos(y*86);
         if(s.turning)pz+=.14*sin(PI*s.turning)*(x*x+sin(PI*y))
       }
       // Thin, crimped edge around the folded lip. Perturb the high
       // frequencies only near the rim, keeping the centre in contact.
       pz+=f*(.032*sin(35*a+10*l)+.015*cos(59*a-13*l))*l**8;
       if(f>0){
         const ang=atan2(x,1+y),b=ang*2.94,v=hypot(x,1+y)/2;
         const w=.71*v*(1+.041*cos(b*13)+.028*sin(21*b)*l**3);
         px=mix(x,w*sin(b),f);
         py=mix(y,-.995+1.816*v-.092*(1-cos(b))*v+.045*sin(14*b)*v*l**4,f);
         pz+=f*(.08+v*.42*(1-cos(b))+.04*v*cos(12*b)+.02*b)
       }
       pos.setXYZ(k,px,py,pz);uv.setXY(k,.5+(s.chef?.reverse?-x:x)*.5,.5+y*.5)
     }
     pos.needsUpdate=uv.needsUpdate=true;grid.computeVertexNormals();
   }
   const paper=group(moving);
   // Develop a gently fluted cone. Use the same profile for the seal
   // so the adhesive follows the paper, including when viewed edge-on.
   function wrapPoint(points,j,a,y,lift=0){
     const fold=.002*cos(a*18+y)+.0016*sin(a*11-2*y);
     const r=.217+y*.378/1.04+fold*(.56+y)+lift;
     points.setXYZ(j,r*sin(a),y,r*cos(a))
   }
   const sleeve=new T.CylinderGeometry(.406,.028,1.04,96,12,true,PI);
   const wrapperPos=sleeve.attributes.position;
   for(let j=0;j<wrapperPos.count;j++)
     wrapPoint(wrapperPos,j,PI+tau*sleeve.attributes.uv.getX(j),wrapperPos.getY(j));
   sleeve.computeVertexNormals();
   const wrappers=maps.papers.map(tex);
   const fibers=canvas(256),fiber=rng(4182);
   fibers.fillStyle='#bdbdbd';fibers.fillRect(0,0,256,256);
   for(let i=0;i<3300;i++){
     const x=fiber()*256,y=fiber()*256;
     fibers.strokeStyle=i%3?'#ffffff45':'#43312544';
     fibers.beginPath();fibers.moveTo(x,y);fibers.lineTo(x+fiber()*9,y+fiber()*4);fibers.stroke()
   }
   const linen=tex(fibers.canvas);linen.wrapS=linen.wrapT=T.RepeatWrapping;linen.repeat.set(6,2);
   const jacket=mesh(paper,sleeve,mat('white',{map:wrappers[0],bumpMap:linen,bumpScale:.003,roughness:.78,side:T.DoubleSide}));
   jacket.rotation.x=.28;jacket.position.set(0,-.536,.275);
   ring(jacket,.406,.007,brass,0,.518,0).rotation.x=PI/2;
   const sticker=new T.PlaneGeometry(.335,.335,28,20),sealPos=sticker.attributes.position;
   for(let j=0;j<sealPos.count;j++){
     const y=.19+.94*sealPos.getY(j);
     wrapPoint(sealPos,j,sealPos.getX(j)/(.217+y*.378/1.04),y,.004);
   }
   sticker.computeVertexNormals();
   mesh(jacket,sticker,glossy('white',{map:tex(maps.seal),transparent:true,alphaTest:.25,roughness:.41}));
   // Contact shadows under the folded pastry and paper.
   const foot=shadow(paper,.052,.285,.002,.756);foot.scale.y=.572;foot.material=ao.clone();foot.material.opacity=.66;
   const sleeveShadow=shadow(paper,.045,-.32,.002,.43);sleeveShadow.scale.y=.77;sleeveShadow.material=foot.material;
   const whip=mat('#fff9e9',{roughness:.54}),sample=[];
   const whipped=whip.clone();whipped.vertexColors=true;whipped.side=T.DoubleSide;
   // Star nozzle: spiral centreline, fluted cross-section, tapered tip.
   function swirl(){
     const n=104,m=24,g=new T.PlaneGeometry(1,1,m,n),p=g.attributes.position,colors=[];
     // Soft occlusion inside each of the six ridges of the rosette.
     for(let j=0,k=0;j<=n;j++)for(let i=0;i<=m;i++,k++){
       const t=j/n,a=t*15.3,b=i/m*tau,r=.57*(1-t)**.8,thick=.47*(1-.28*t)*(1-t**8)*(1+.24*cos(6*b+1.5*a));
       const ridge=.5+.5*cos(6*b+1.5*a),warm=(1-ridge)*(.29-.12*t)+.19*clamp(-sin(b));
       colors.push(1-.58*warm,1-warm,1-1.43*warm);
       p.setXYZ(k,(r+thick*cos(b))*cos(a)+.13*t**10,(r+thick*cos(b))*sin(a),.24+1.13*t+thick*sin(b)+t**12*.28)
     }
     g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
     g.computeVertexNormals();return g
   }
   const cream=swirl();whip.side=T.DoubleSide;
   const frost=canvas(512),flakes=rng(837);
   frost.fillStyle='#ffdad9';frost.fillRect(0,0,512,512);
   for(let j=0;j<16800;j++){
     const r=flakes(),u=flakes()*512,v=flakes()*512;
     disk(frost,u,v,r**4*4+.25,j%37===0?'#a12446a8':j%2?'#fff7ec55':'#b335461f',r*1.5+.5,sin(u*.02)+.3)
   }
   const crystals=tex(frost.canvas);
   const ice=mat('#ffadb4',{map:crystals,bumpMap:crystals,bumpScale:.045,roughness:.88,vertexColors:true});
   const leafMap=canvas(128,256),veins=rng(338);
   leafMap.fillStyle='#479431';leafMap.fillRect(0,0,128,256);
   for(let i=0;i<1400;i++)disk(leafMap,veins()*128,veins()*256,veins()*6,i%2?'#0a562a34':'#c6f34038');
   leafMap.strokeStyle='#bacc68';
   for(let i=1;i<=9;i++)for(const dir of [-1,1]){
     const y=i*27;leafMap.lineWidth=1.9;leafMap.beginPath();
     leafMap.moveTo(64,y);leafMap.quadraticCurveTo(64+dir*30,y-9,64+dir*67,y-58);leafMap.stroke()
   }
   leafMap.fillStyle='#cbdf7b';leafMap.fillRect(62,0,4,256);
   const mintTex=tex(leafMap.canvas),mint=mat('white',{map:mintTex,bumpMap:mintTex,bumpScale:.032,side:T.DoubleSide});
   const bladeGeo=new T.PlaneGeometry(1,1,10,38),leafPos=bladeGeo.attributes.position;
   for(let j=0;j<leafPos.count;j++){
     const t=leafPos.getY(j)+.5,u=leafPos.getX(j)*2;
     const w=sin(PI*t)**.68*(.46+.03*sin(PI*.5*38*t));
     leafPos.setXYZ(j,u*w,1.35*t-.14,.19+.21*t+.14*u*u+.095*sin(t*6))
   }
   bladeGeo.computeVertexNormals();
   const fruitMats=foods.map((v,i)=>glossy(v[1],i>=6&&i<=8?{clearcoat:.68,roughness:.22}:{}));
   if(maps.skin){
     const skin=tex(maps.skin);
     fruitMats[1]=glossy('#fff0eb',{map:skin,bumpMap:skin,bumpScale:.016,roughness:.38})
   }
   function makeFood(id){
     const p=new T.Group(),rnd=rng(92+id),m=fruitMats[id];
     if(id===0)mesh(p,cream,whipped);
     else if(cuts[id]){
       const path=new T.Shape();
       if(id===1){path.moveTo(0,-1);path.bezierCurveTo(-.44,-.96,-1.4,.88,-.42,.96);path.quadraticCurveTo(0,.86,.42,.96);path.bezierCurveTo(1.4,.88,.44,-.96,0,-1)}
       else path.absarc(0,0,.96,0,tau,false);
       const g=new T.ExtrudeGeometry(path,{depth:.24,bevelSize:.05,bevelThickness:.07,bevelSegments:3,curveSegments:20});
       const uv=g.attributes.uv,xyz=g.attributes.position;
       // Fan the UVs around the sides of each slice. Preserve the full
       // cross-section on both cuts. Edge colour darkens near the board.
       const tones=[],firstSide=g.groups[1].start;
       for(let j=0;j<uv.count;j++){
         const x=xyz.getX(j),y=xyz.getY(j),z=xyz.getZ(j);
         const r=1+.009*sin(13*x+6*y)+.006*cos(18*y-4*x);
         xyz.setXYZ(j,x*r,y*r,z+.009*sin(x*11+y*5)*cos(y*8));
         const q=clamp((z+.07)/.38);
         const shade=j<firstSide?.995:.52+.48*q;
         tones.push(shade,shade,shade);
         if(j<firstSide)uv.setXY(j,.5+x*.5,.5+y*.5);
         else uv.setXY(j,.5+.45*sin(3*atan2(y,x)),.09+q*.21);
       }
       g.setAttribute('color',new T.Float32BufferAttribute(tones,3));g.computeVertexNormals();
       const pulp=tex(cuts[id]);
       const skinMat=m.clone();skinMat.vertexColors=true;
       mesh(p,g,[glossy('#fff2e8',{map:pulp,bumpMap:pulp,bumpScale:.028,roughness:.33,clearcoat:.46}),skinMat],0,0,.094);
     }else if(id===4){
       // Powdery indigo bloom, indented calyx and its five sepals. Both
       // the variation in pigment and the stem belong to the fruit mesh.
       const g=axis(new T.SphereGeometry(1,32,22)),xyz=g.attributes.position,colors=[];
       const tone=new T.Color();
       for(let i=0;i<xyz.count;i++){
         const x=xyz.getX(i),y=xyz.getY(i),z=xyz.getZ(i),r=hypot(x,y);
         const star=cos(5*atan2(y,x)+.51),seed=z>0?clamp(1-r/.39):0;
         const bloom=.48+.12*sin(x*21+z*15)*cos(27*y)+.22*sin(y*7-x*6)+.13*z;
         tone.setRGB(.028+.11*bloom,.015+.139*bloom,.084+.29*bloom);
         if(seed>.18-.09*star)tone.multiplyScalar(.26+.21*(1+star));
         colors.push(tone.r,tone.g,tone.b);
         xyz.setZ(i,.88*z-.28*seed**2+.062*star*seed*(1-seed)*4)
       }
       g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();
       mesh(p,g,glossy('white',{vertexColors:true,roughness:.49,clearcoat:.14}),0,0,.67)
     }else if(id===5){
       const g=new T.SphereGeometry(1,52,40),attr=g.attributes.position,colors=[];
       for(let j=0;j<attr.count;j++){
         const x=attr.getX(j),y=attr.getY(j),z=attr.getZ(j),v=1+.038*sin(18*x+23*y)*cos(z*27)+.025*sin(y*36)*cos(x*23)+.024*rnd();
         attr.setXYZ(j,x*v,y*v,z*v);const k=rnd()>.93?.44:1;colors.push(1,k,k)
       }
       g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();mesh(p,g,ice,0,0,.37);
     }else if(id===9){
       for(const side of [-1,1]){
         const leaf=mesh(p,bladeGeo,mint);leaf.rotation.z=side*.73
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
   const cupProfile=[[0,-.175],[.187,-.175],[.25,-.13],[.298,-.076],[.315,-.01],[.312,.017],[.284,.017],[.269,-.054],[.223,-.102],[0,-.126]];
   const cup=axis(new T.LatheGeometry(cupProfile.map(q=>new T.Vector2(...q)),56));
   for(let j=0;j<4;j++){
     const p=group(fixed),rnd=rng(j*56),id=[1,4,3,2][j];
     mesh(p,cup,porcelain);
     ring(p,.286,.007,brass,0,0,.023);
     ring(p,.304,.024,j%2?jam:aqua,0,0,.01);shadow(p,.03,-.02,-.201,.41);
     // Identical slices in each crock share a single set of draw calls.
     const source=food(id).children[0],pose=new T.Object3D();
     source.updateMatrix();
     const slices=new T.InstancedMesh(source.geometry,source.material,7);
     slices.castShadow=slices.receiveShadow=true;
     for(let k=0;k<7;k++){
       const a=k*tau/6+sin(k*3.7)*.092,r=k===6?0:.174;
       pose.position.set(r*sin(a),r*cos(a),k*.012-.021);
       pose.scale.setScalar(.123);pose.rotation.set(rnd()*.57-.285,.18,a+.24*sin(7*k));
       pose.updateMatrix();slices.setMatrixAt(k,pose.matrix.multiply(source.matrix))
     }
     slices.computeBoundingSphere();p.add(slices);
     bowls.push(p)
   }
   const bubbles=new T.InstancedMesh(new T.SphereGeometry(1,9,6),mat('#ffdb85'),68);
   moving.add(bubbles);bubbles.frustumCulled=false;
   const dummy=new T.Object3D(),rd=rng(57),spots=Array.from({length:68},()=>[rd()*tau,.9*Math.sqrt(rd()),rd(),.012+rd()*.033]);
   const tool=group(moving),stick=cylinder(tool,.032,.033,.94,handles,0,0,0);stick.rotation.y=PI/2;
   const grip=cylinder(tool,.033,.043,.98,handles,0,-.43,.22);grip.rotation.x=1.18;
   cylinder(tool,.046,.046,.1,brass,0,0,.04);
   cylinder(grip,.044,.043,.086,brass,0,0,-.455,20);
   cylinder(grip,.035,.036,.028,brass,0,0,.452,20);
   ball(grip,.036,handles,0,0,.49,1,.77);
   const ladle=group(moving);
   ball(ladle,.198,metal,0,0,.04,1,.7);
   ball(ladle,.179,mat('#ffe7ae'),0,0,.103,1,.47);
   ring(ladle,.183,.013,metal,0,0,.098);
   const shaft=cylinder(ladle,.026,.026,.91,metal,.42,.19,.092);shaft.rotation.set(-1.5,1.17,0);
   const handle=cylinder(ladle,.045,.038,.58,jam,.81,.36,.126);handle.rotation.copy(shaft.rotation);
   const stream=cylinder(moving,.044,.063,.34,mat('#ffe7ae'),0,0,.17);
   // Double-walled bowl. Heights are measured from the surface of the milk.
   const bowl=group(fixed),ingredients=group(moving),whisk=group(ingredients);
   const steel=mat('#d6dbe1',{metalness:.86,roughness:.21,side:T.DoubleSide});
   const profile=[[.01,-.195],[.62,-.195],[.73,-.17],[.83,-.13],[.92,-.06],[.99,.058],[1.046,.21],[1.058,.248],[1.047,.264],[1.014,.255],[.98,.14],[.935,.04],[.86,-.05],[.76,-.116],[.5,-.16],[.01,-.16]];
   mesh(bowl,axis(new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),112)),steel);
   ring(bowl,1.047,.022,steel,0,0,.245);
   ring(bowl,.981,.005,steel,0,0,.142);
   const custard=glossy('#fff5de',{roughness:.26,side:T.DoubleSide});
   const fluid=mesh(ingredients,new T.RingGeometry(.0001,1,80,22),custard);
   const surfacePos=fluid.geometry.attributes.position,initial=surfacePos.array.slice();
   const powder=mat('#fff5e2',{roughness:.99,vertexColors:true});
   const moundGeo=new T.SphereGeometry(1,72,42),mp=moundGeo.attributes.position,tones=[],seed=rng(52);
   for(let j=0;j<mp.count;j++){
     const x=mp.getX(j),y=mp.getY(j),z=mp.getZ(j),h=.94+.04*cos(29*x+5*y)*sin(21*y)+seed()*.07;
     mp.setXYZ(j,x*h,y*h,z*h*(1-.24*sin(6*x)*cos(7*y))+.08*seed());
     const value=seed()*.18+.82;tones.push(value,value,value)
   }
   moundGeo.setAttribute('color',new T.Float32BufferAttribute(tones,3));moundGeo.computeVertexNormals();
   const flour=mesh(ingredients,moundGeo,powder);
   const grains=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),mat('#fff7e0'),110);ingredients.add(grains);grains.frustumCulled=false;
   const dry=Array.from({length:110},(_,i)=>[i*2.4,Math.sqrt(seed())*.82,seed()*.028+.008]);
   const sugar=mesh(ingredients,moundGeo,mat('#fffdf4',{vertexColors:true}),-.16,-.47,.01);
   const yolks=[],yolk=glossy('#ff960d',{roughness:.16,clearcoat:.66}),white=glossy('#fff3bd');
   for(let j=0;j<3;j++){
     const q=group(ingredients);
     ball(q,.299,white,0,0,0,1.14,.13);ball(q,.179,yolk,0,0,.03,.98,.84);
     yolks.push(q)
   }
   const handleMat=glossy('#186966');
   for(let i=0;i<7;i++){
     const a=i*PI/7,points=[];
     for(let k=0;k<=28;k++){
       const v=k/28,b=tau*v,r=.167*sin(b)*(1-.42*cos(b));
       points.push(new T.Vector3(r*cos(a),r*sin(a),.285+.278*cos(b)+.019*i))
     }
     mesh(whisk,new T.TubeGeometry(new T.CatmullRomCurve3(points),44,.009,6),steel)
   }
   cylinder(whisk,.049,.059,.19,steel,0,0,.653);
   cylinder(whisk,.063,.068,.67,handleMat,0,0,1.06);
   cylinder(whisk,.071,.071,.056,brass,0,0,.738);
   ball(whisk,.064,handleMat,0,0,1.392);
   const batterColors=[0xffe39d,0x884124,0x9bb955].map(n=>new T.Color(n));
   function mixing(s){
     const c=s.chef,b=c.blend,q=1-b,height=(c.milk-200)*.00046;
     ingredients.position.z=height;
     custard.color.setHex(0xfff8eb).lerp(batterColors[s.base],b**.68);
     powder.color.setHex([0xfff6e7,0x9f5738,0xb2c866][s.base]);
     const spin=atan2(c.wy,c.wx);
     for(let i=0;i<surfacePos.count;i++){
       const x=initial[i*3],y=initial[i*3+1],r=hypot(x,y);
       const wave=(.018*sin(19*r+spin*2-2*atan2(y,x))-.071*(1-r*r))*(1-r**6);
       const z=.018*r**17+(s.phase==='mix'?wave*(.45+.55*q):0);
       surfacePos.setXYZ(i,x*(.914+height*.61),y*(.914+height*.61),z)
     }
     surfacePos.needsUpdate=true;fluid.geometry.computeVertexNormals();
     flour.visible=sugar.visible=q>.02;
     flour.position.set(-.302*q,.186*q,-.012);flour.rotation.z=b*4;
     flour.scale.set(.44*q**.62,.47*q**.62,.24*c.flour*.01*q);
     sugar.scale.set(.27*q,.25*q,.17*q*c.sugar/30);sugar.visible=q>.05&&c.sugar>0;
     yolks.forEach((o,j)=>{
       const a=.49-j*.77+3*b;
       o.position.set(.54*cos(a),.54*sin(a),-.004);
       o.visible=j<c.egg&&b<.43;
       const amount=clamp(1-b/.43);o.scale.set(amount**.5,amount**.19,amount)
     });
     dry.forEach(([a,r,v],i)=>{
       const t=a+b*(11-5*r),k=i<60?q*(.4+b):.27;
       dummy.position.set(cos(t)*r,sin(t)*r,.006-.016*b);
       dummy.scale.setScalar(v*k);dummy.updateMatrix();grains.setMatrixAt(i,dummy.matrix)
     });
     grains.instanceMatrix.needsUpdate=true;whisk.visible=s.phase==='mix';
     whisk.position.set(c.wx,c.wy,.008);whisk.rotation.set(.79,.72,b*6)
   }
   const spatula=group(moving);
   const paddle=mesh(spatula,new T.BoxGeometry(.28,1.1,.019),steel,0,0,.02);
   ball(spatula,.14,steel,0,.55,.02,1,.07);
   cylinder(spatula,.049,.066,.86,handleMat,0,-.86,.08).rotation.x=1.36;
   function toss(s){
     const t=s.turning||0,k=sin(PI*t);
     spatula.visible=t>0;
     if(t){
       spatula.position.set(.17,-.71+.53*k,.21*k);spatula.rotation.set(-.35*k,.12,.46);
       crust.position.z+=1.03*k;crust.position.y=-.19*k;crust.rotation.x=t*PI
     }else{crust.position.y=0;crust.rotation.x=0}
   }
   // Hardwood prep board and knife. The cut edge follows the remaining fruit.
   const board=group(fixed),chopping=group(moving),knife=group(chopping);
   const top=canvas(768),wood=rng(1234);
   for(let row=0;row<12;row++){
     const y=row*64;
     top.fillStyle=['#d39b64','#e0aa73','#dca571','#ebb581'][row%4];top.fillRect(0,y,768,64);
     for(let k=0;k<160;k++){
       const x=wood()*1000-270,v=y+wood()*64;
       top.beginPath();top.moveTo(x,v);top.quadraticCurveTo(x+wood()*200,v+wood()*6-3,x+wood()*460,v-.7);
       top.strokeStyle=wood()<.5?'#75411525':'#ffe9b340';top.lineWidth=wood()*2;top.stroke()
     }
   }
   for(let i=0;i<280;i++){
     top.strokeStyle=i%2?'#76300820':'#ffead53c';
     const x=wood()*550+110,y=wood()*530+80;top.beginPath();top.moveTo(x,y);top.lineTo(x+wood()*75-37,y+wood()*165);top.stroke()
   }
   const oak=tex(top.canvas);
   cylinder(board,1.086,1.069,.16,mat('white',{map:oak,bumpMap:oak,bumpScale:.006}),0,0,-.081,128);
   ring(board,1.069,.016,handles,0,0,-.012);
   ring(board,.976,.009,mat('#9f5529'),0,0,0);
   const blade=new T.Shape();
   blade.moveTo(-.04,-.31);blade.lineTo(.12,-.31);blade.lineTo(.105,.58);
   blade.quadraticCurveTo(-.09,.49,-.04,-.31);
   mesh(knife,new T.ExtrudeGeometry(blade,{depth:.008,bevelSize:.006,bevelThickness:.003,bevelSegments:2}),steel).rotation.y=-.95;
   cylinder(knife,.054,.064,.5,mat('#512615'),.064,-.595,.121).rotation.x=1.55;
   cylinder(knife,.058,.058,.08,brass,.064,-.342,.114).rotation.x=1.55;
   for(let j=0;j<2;j++)ball(knife,.016,brass,.064,-.45-j*.274,.18);
   const produce=[],portions=[];
   for(let id=1;id<=3;id++){
     const fruit=group(chopping);produce.push(fruit);
     const g=axis(new T.SphereGeometry(.33,52,34)),p=g.attributes.position;
     for(let j=0;j<p.count;j++){
       const x=p.getX(j)/.33,y=p.getY(j)/.33,z=p.getZ(j)/.33;
       const r=id===1?(.87-.26*x):id===2?.68:.95;
       p.setXYZ(j,x*(id===2?.56:.356),y*.33*r+(id===2?.16*x*x:0),z*.33*r)
     }
     g.computeVertexNormals();mesh(fruit,g,id===1?fruitMats[1]:mat(id===2?'#ffeb99':'#966127',{roughness:.92}));
     if(id===1)for(let j=0;j<5;j++){
       const a=j*tau/5,o=ball(fruit,.06,fruitMats[9],-.335,.11*sin(a),.11*cos(a),2.65,.57);
       o.rotation.x=PI/2-a
     }
     const pieces=group(chopping);portions.push(pieces);
     for(let j=0;j<5;j++)pieces.add(food(id))
   }
   function cutBoard(s){
     const n=s.slices.length,t=s.chop||0,k=sin(PI*t),x=-.13-(n-(t?1-t:0))*.079;
     knife.position.set(x,.19-.36*k,.56-.49*k);
     knife.rotation.set(.015,-.025,.082);
     produce.forEach((fruit,i)=>{
       const tray=portions[i];fruit.visible=tray.visible=s.active===i+1;if(!fruit.visible)return;
       fruit.position.set(-.402-.03*n,.07,i===1?.172:.242);
       fruit.scale.x=1-.12*n;
       tray.children.forEach((piece,j)=>{
         piece.visible=j<n;if(!piece.visible)return;
         const v=j===n-1&&t?clamp(t*2-.45):1,a=j*.77-1.54;
         piece.position.set(mix(x,.6-.16*a*a,v),mix(0,a*.384,v),.015+.17*(1-v));
         piece.scale.set(.206,.206,.206*s.slices[j]/6);
         piece.rotation.set(.1,1.22*(1-v),a*.35-.41)
       })
     })
   }
   const drawPan=CrepePan.three({T,moving,breadTex,mesh,group,mat,glossy,ball,ring,cylinder,metal,brass,shadow,spatula});
   const placed=new Map(),pool=group(moving);
   // Interpolate in the pastry plane first, then sample the height of the food
   // at each point. Overshooting a ridge would leave chocolate in mid-air.
   function pipe(d,j,locate){
     const nodes=d.pts.map(([x,y])=>new T.Vector3(x,y,0));
     const path=new T.CatmullRomCurve3(nodes),count=Math.min(240,Math.max(4,Math.ceil(path.getLength()*35)));
     const thick=(d.i===0?.057:.016)*(d.size||1),points=[];
     for(let k=0;k<=count;k++){
       const a=path.getPoint(k/count),v=locate(d,j,a.x,a.y);
       points.push(new T.Vector3(v[0],v[1],v[2]+thick*.68))
     }
     const width=d.i===0?18:8;
     const g=new T.TubeGeometry(new T.CatmullRomCurve3(points),count,thick,width);
     const p=g.attributes.position;
     for(let k=0;k<=count;k++){
       const center=points[k],amount=Math.min(1,(k+.14)/2,(count-k+.14)/2);
       for(let i=0;i<=width;i++){
         const n=k*(width+1)+i,scale=amount*(d.i===0?1+.2*cos(i/width*6*tau+k*.32):1);
         p.setXYZ(n,mix(center.x,p.getX(n),scale),mix(center.y,p.getY(n),scale),mix(center.z,p.getZ(n),scale))
       }
     }
     g.computeVertexNormals();return g
   }
   let lastLayout='';
   function decorate(s){
     const signature=s.fold+'|'+JSON.stringify(s.drops);
     if(lastLayout===signature)return;
     lastLayout=signature;
     for(const [d,obj] of placed)if(!s.drops.includes(d)){
       pool.remove(obj);if(d.pts)obj.geometry.dispose();placed.delete(d)
     }
     const {stack,locate,radius}=layout(s);
     s.drops.forEach((d,j)=>{
       let obj=placed.get(d);
       if(d.pts){
         const g=pipe(d,j,locate);
         if(!obj)obj=mesh(pool,g,d.i===0?whip:fruitMats[d.i]);
         else {obj.geometry.dispose();obj.geometry=g}
       }else{
         if(!obj){obj=group(pool);obj.add(food(d.i));shadow(obj,.06,-.06,.004,1.37)}
         const r=radius(d);obj.position.set(...stack[j]);obj.scale.set(r,r,r*slice(d));obj.rotation.z=d.a;
         obj.children[0].rotation.x=(d.i===1?-.42:d.i===2||d.i===3?-.22:0)*s.fold;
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
       renderer.shadowMap.enabled=key.castShadow=photo||quality<3
     }
     const prep=s.phase==='weigh'||s.phase==='mix',cut=s.phase==='slice';
     const zoom=s.zoom||1;
     moving.rotation.z=-.135*s.fold+(s.spin||0);
     moving.scale.setScalar(zoom);moving.rotation.x=s.tilt||0;
     if(photo&&plate.parent!==moving)moving.add(plate);
     if(!photo&&plate.parent!==fixed)fixed.add(plate);
     const keyFrame=w+'x'+h+'-'+(s.serve<.5)+'-'+prep+'-'+cut+'-'+photo;
     stove.visible=!prep&&!cut&&s.serve<.5;plate.visible=!prep&&!cut&&!stove.visible;
     bowl.visible=prep;board.visible=cut;
     if(keyFrame!==cached){
       fixed.visible=true;moving.visible=false;
       renderer.render(scene,cam);batch=renderer.info.render.calls;
       backdrop.width=screen.width;backdrop.height=screen.height;
       still.drawImage(screen,0,0);cached=keyFrame;
       fixed.visible=false;moving.visible=true;
     }
     pool.visible=!cut;chopping.visible=cut;if(cut)cutBoard(s);
     ingredients.visible=prep;if(prep)mixing(s);
     const lift=sin(s.serve*PI);
     crust.visible=!cut&&!s.pan&&s.pour>0;crust.position.z=lift*.43;crust.rotation.y=lift*.32;
     toss(s);drawPan(s,quality);
     jacket.material.map=wrappers[s.paper||0];
     paper.visible=s.fold>.58;
     if(paper.visible){const t=clamp((s.fold-.58)/.42);paper.position.y=t-1;paper.scale.setScalar(t)}
     if(crust.visible){
       crust.material=quality>=2&&s.serve===0?panMat:breadMat;
       batter.value.setHex([0xffebae,0x743326,0x90b945][s.base]);
       const heat=CrepeArt.face(s);
       breadMat.bumpScale=.023*Math.max(heat,s.serve*.34);
       breadMat.roughness=.33+.45*clamp(heat*1.7);
       toast.value=clamp(heat*1.5,.45*s.serve,1)*(s.base?.56:1);
       char.value=clamp((heat-.76)*2.1,0,.65);
       const k=s.born+':'+s.pour+':'+s.cover+':'+s.fold+':'+(s.turning||0)+':'+!!s.chef?.reverse;
       if(prev!==k){spread(s);prev=k}
     }
     ladle.visible=s.phase==='pour'&&!s.pan?.butter;stream.visible=ladle.visible&&s.pour>.001;
     const a=s.angle;
     if(ladle.visible){const x=s.pan?.cx||0,y=s.pan?.cy||0;stream.position.set(x,y,.17);ladle.position.set(.15+x,.07+y,.33+.016*sin(s.t*4));ladle.rotation.y=-.25-s.pour*.85}
     tool.visible=s.phase==='spread';
     if(tool.visible){const pt=s.pan?.tool;tool.position.set(pt?pt.x:.49*cos(a),pt?pt.y:.49*sin(a),.061);tool.rotation.z=pt?pt.a:a}
     bubbles.visible=!s.pan&&s.phase==='bake'&&s.heat<.94&&!s.chef?.side;
     if(bubbles.visible){
       spots.forEach(([a,r,t,v],j)=>{
         const b=clamp(sin(PI*clamp((s.heat-.52*t)*2.6)));
         const l=r*rim(s,a);dummy.position.set(cos(a)*l,sin(a)*l,.009);dummy.scale.set(v*b,v*b,v*b*.48);dummy.updateMatrix();bubbles.setMatrixAt(j,dummy.matrix)
       });bubbles.instanceMatrix.needsUpdate=true
     }
     decorate(s);renderer.render(scene,cam);return batch+renderer.info.render.calls
   }
   PWStage.finishScene(T,scene,'crepe_biyori');
   return {screen,backdrop,resize,draw,quality(q){
     quality=q;if(q===2)resize(w,h);
     // Retire the directional shadow as well as its update pass. A cached
     // depth map otherwise leaves a tool silhouette on the next dish.
     if(q===3&&!photo)renderer.shadowMap.enabled=key.castShadow=false
   }}
 }
 // The light renderer uses the same pan coordinates, gestures and saved recipes.
 function create2D(el){
   const c=canvas(),screen=c.canvas,maps=CrepeArt.surfaces(),pie=canvas(512);el.replaceChildren(screen);
   const drawPan=CrepePan.flat(maps);
   let w,h,r,dpr;
   function resize(W,H){w=W;h=H;r=size(w,h);dpr=Math.min(devicePixelRatio,2);screen.width=w*dpr;screen.height=h*dpr}
   function cutBoard(s){
     const k=sin(PI*(s.chop||0));
     disk(c,0,0,1.08,'#a66932');disk(c,0,0,1.04,'#edbd88');
     for(let j=-4;j<=4;j++){
       const y=j*.2,x=Math.sqrt(1-y*y);c.fillStyle='#9a451521';c.fillRect(-x,y,2*x,.012)
     }
     stamp(c,s.active,-.46,0,.39-.035*s.slices.length,-PI/2);
     s.slices.forEach((v,j)=>{const a=j*.77-1.54;stamp(c,s.active,.6-.16*a*a,-a*.384,.16+v*.007,-a*.35)});
     c.save();c.translate(-.13-s.slices.length*.079,.36*k);c.rotate(-.08);
     c.fillStyle='#bfc4c6';c.fillRect(0,-.72,.114,.88);
     c.fillStyle='#643716';c.fillRect(.04,.16,.103,.53);c.restore()
   }
   function mixture(s){
     const p=s.chef,b=p.blend,q=1-b;
     for(const [rad,color] of [[1.075,'#9ea4af'],[1.05,'white'],[1.025,'#7b8089'],[.98,'#dce1eb'],[.92,'#fff5de']])disk(c,0,0,rad,color);
     c.globalAlpha=b;disk(c,0,0,.92,['#ffe299','#915032','#b2c866'][s.base]);c.globalAlpha=1;
     disk(c,-.31,.01,q*.45,['#fffcf5','#b77754','#c3de83'][s.base],q*.4*p.flour/100);
     disk(c,-.18,.56,.25*q*p.sugar/40,'white');
     for(let i=0;i<p.egg;i++){
       const a=i*.81-.62+b*3,x=.52*cos(a),y=.52*sin(a);
       disk(c,x,y,.184*q,'#ff9b09');disk(c,x-.065*q,y-.07*q,.044*q,'#fff5d1')
     }
     if(s.phase==='mix'){
       c.save();c.translate(p.wx,-p.wy);c.rotate(.9);
       c.lineWidth=.016;c.strokeStyle='#757780';
       for(let j=1;j<5;j++){c.beginPath();c.ellipse(0,-.16,.047*j,.284,0,0,tau);c.stroke()}
       c.fillStyle='#186966';c.fillRect(-.052,-1.2,.104,.81);c.restore()
     }
   }
   function draw(s){
     c.setTransform(dpr,0,0,dpr,0,0);c.translate(w/2,h/2);c.scale(r*(s.zoom||1),r*tilt*(s.zoom||1));c.fillStyle='#e9b679';c.fillRect(-5,-6,10,12);c.drawImage(maps.table,-2,-2,4,4);
     for(let j=0;j<4;j++){
       const x=(j%2?-1:1)*clamp(w/(2*r)-.135,.99,1.35),y=(j<2?-1:1)*clamp(h/(2*r)-.12,1,1.33);
       disk(c,x,y,.31,'#fff8ec');disk(c,x,y,.29,j%2?'#de3430':'#249b93');disk(c,x,y,.27,'#fff4de');
       for(let i=0;i<7;i++){const a=tau*i/6,rad=i===6?0:.17;stamp(c,[1,4,3,2][j],x+sin(a)*rad,y+cos(a)*rad,.114,a)}
     }
     if(s.phase==='weigh'||s.phase==='mix'){mixture(s);return 0}
     if(s.phase==='slice'){cutBoard(s);return 0}
     c.shadowColor='#65250899';c.shadowBlur=r*.08;c.shadowOffsetY=.07*r;disk(c,0,.025,1.11,'#1d948c');c.shadowColor='transparent';
     disk(c,0,0,1.092,'#fff2d8');disk(c,0,0,1.065,s.serve<.5?'#737178':'#259e8e');disk(c,0,0,1.05,'#fff4de');
     if(s.serve<.5){c.save();c.beginPath();c.arc(0,0,1.038,0,tau);c.clip();c.drawImage(maps.iron,-1.04,-1.04,2.08,2.08);c.restore()}
     c.rotate(-(s.spin||0));
     if(s.pan&&s.fold===0)drawPan(c,s);
     else if(s.pour){
       surface(pie,s,maps);c.save();if(s.turning)c.scale(1,cos(s.turning*PI));c.beginPath();
       for(let i=0;i<=120;i++){
         const a=i*tau/120,r=rim(s,a),x=r*cos(a),y=r*sin(a);
         const taper=clamp((y+1)*.535,.012,1),wx=clamp(x*1.05,-taper,taper);
         c.lineTo(mix(x,wx*.89,s.fold),-mix(y,.9*y+.036*sin(a*23)*clamp(y+.23),s.fold))
       }
       c.clip();c.drawImage(pie.canvas,-1,-1,2,2);c.restore()
     }
     if(!s.pan&&s.phase==='bake'&&!s.chef?.side)for(let i=1;i<46;i++){
       const v=Math.sqrt(i/54),u=Math.sin(Math.PI*clamp(2.5*(s.heat-(i*73%59)/115)));
       disk(c,cos(i*2.4)*v,sin(i*2.4)*v,.03*u,'#fff7b8aa')
     }
     if(s.phase==='pour'&&!s.pan?.butter){
       c.save();c.translate(s.pan?.cx||0,-(s.pan?.cy||0));c.lineWidth=.081;c.strokeStyle='#ab5533';c.beginPath();c.moveTo(.19,-.17);c.lineTo(1,-.54);c.stroke();
       disk(c,.18,-.18,.21,'#d9d6df');disk(c,.18,-.18,.172,'#ffecaf');c.restore()
     }else if(s.phase==='spread'){
       c.save();if(s.pan){const p=s.pan.tool;c.translate(p.x,-p.y);c.rotate(-p.a);c.translate(-.5,0)}else c.rotate(-s.angle);c.fillStyle='#c07439';c.fillRect(.03,-.032,.9,.064);c.fillRect(.47,0,.062,.72);c.restore()
     }
     if(s.fold>.42){
       c.save();c.globalAlpha=(s.fold-.42)/.58;
       c.beginPath();c.moveTo(-.66,-.54);c.quadraticCurveTo(.12,-.14,.66,-.54);c.lineTo(0,.89);c.clip();
       c.drawImage(pie.canvas,-.77,-.6,1.54,1.5);c.restore()
     }
     c.shadowColor='#51231569';c.shadowBlur=r*.028;c.shadowOffsetY=r*.022;
     const {locate,stack,radius}=layout(s);
     s.drops.forEach((d,j)=>{
       if(d.pts){
         c.beginPath();for(const [x,y] of d.pts){const v=locate(d,j,x,y);c.lineTo(v[0],-v[1]-s.fold*v[2]*slope)}
         c.lineWidth=(d.i===0?.115:.036)*(d.size||1);c.lineJoin=c.lineCap='round';c.strokeStyle=foods[d.i][1];c.stroke()
       }else{
         const v=stack[j];stamp(c,d.i,v[0],-v[1]-s.fold*v[2]*slope,radius(d)*(.87+.13*slice(d)),-d.a)
       }
     });
     c.shadowColor='transparent';
     if(s.fold>.3){
       c.save();c.translate(0,1-s.fold);c.beginPath();c.moveTo(-.51,-.24);c.quadraticCurveTo(0,.05,.51,-.24);c.lineTo(0,1);c.clip();
       c.drawImage(maps.papers[s.paper||0],-.51,-.24,1.02,1.24);c.drawImage(maps.seal,-.16,.1,.32,.32);c.restore()
     }
     return 0
   }
   return {screen,resize,draw,quality(){}}
 }
 return {create3D,create2D,size,tilt}
})();
