/* PlayWeb • 夜のアーケード
   Fixed geometry is batched per cabinet/bay. The reflection pass has its own
   low-poly light proxies, projected from the mirrored player camera. */
(function () {
  'use strict';
  window.ArcadeHall=function(T,opts,scene,renderer,util){
    const {wx,wz,canvasTex,glowSprite}=util;
    const {RoundedBoxGeometry,mergeGeometries,mergeVertices}=opts;
    const iron=0x19233d,black=0x070c19,gold=0xffba52,ice=0x24dfff,rose=0xff266c;
    const batches=new Map(), solids=new Map(), obstacles=[], mirrors=new T.Group();
    // Reuse the monitor atlas for reflections. Only one draw per sheet,
    // independent of the number of cabinets visible across a bay.
    const reflectedDisplays=new Map();
    const mirrorScene=new T.Scene(), mirrorCamera=new T.PerspectiveCamera();
    const mirrorMatrix=new T.Matrix4(), target=new T.Vector3();
    const reflection=new T.WebGLRenderTarget(opts.economy?320:512,opts.economy?192:320,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
    mirrorScene.add(mirrors);
    const rig=new T.Group(),ceiling=new T.Group();
    scene.add(rig,ceiling);
    function part(parent,geo,x,y,z,color,kind='shell',rx=0,rz=0){
      const id=kind+color;
      if(!solids.has(id)){
        const m=kind==='neon'?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color});
        m.userData.finish=kind;solids.set(id,m);
      }
      const mesh=new T.Mesh(geo,solids.get(id));
      mesh.position.set(x,y,z);mesh.rotation.set(rx,0,rz);
      parent.add(mesh);return mesh;
    }
    // RoundedBoxGeometry emits a separate vertex at every triangle
    // corner. Reuse one indexed form per mould while building the room.
    // Normals are retained, so sharp edges stay sharp. No UVs on housings.
    const moulds=new Map();
    function mould(w,h,d,r){
      const key=[w,h,d,r].join('/');
      if(moulds.has(key))return moulds.get(key);
      let g;
      if(r){
        g=new RoundedBoxGeometry(w,h,d,1,r);
        g.deleteAttribute('uv');
        g=mergeVertices(g);
      }else g=new T.BoxGeometry(w,h,d);
      moulds.set(key,g);
      return g;
    }
    function box(p,x,y,z,w,h,d,c,k,r=0,rx=0,rz=0){
      const shape=constructing?mould(w,h,d,r):r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d);
      return part(p,shape,x,y,z,c,k,rx,rz);
    }
    function cyl(p,x,y,z,a,b,h,c,k,rx=0,n=16){
      return part(p,new T.CylinderGeometry(a,b,h,n),x,y,z,c,k,rx);
    }
    // A scanned lacquered cherry veneer wraps the ribs, louvres and individual
    // speaker grilles. Wood keeps its grain when the camera moves or zooms.
    const veneer=new T.TextureLoader().load('lib/cherry.jpg');
    veneer.colorSpace=T.SRGBColorSpace;
    veneer.wrapS=veneer.wrapT=T.RepeatWrapping;
    veneer.anisotropy=opts.economy?1:4;
    function plank(g,x,y,z,w,h,d,rot=0,grain=false){
      const geo=new T.BoxGeometry(w,h,d),uv=geo.attributes.uv,pos=geo.attributes.position,n=geo.attributes.normal;
      for(let i=0;i<pos.count;i++){
        const u=Math.abs(n.getX(i))>.9?pos.getZ(i):pos.getX(i);
        const v=Math.abs(n.getY(i))>.9?pos.getZ(i):pos.getY(i);
        uv.setXY(i,(grain?u:v)/124+x*.14,(grain?v:u)/160+y*.064);
      }
      const m=part(g,geo,x,y,z,0xffe5cc,'cherry',0,rot);
      return m;
    }
    // Splayed mouldings straddle the row of cabinets. The doorways at each
    // side remain open. Everything belongs to the same occlusion group.
    function gallery(p,h){
      const walnut=0x352028,bronze=0xbe844e,brass=0xffd69a;
      for(const side of [-1,1]){
        const ox=side*314;
        plank(p,ox,148,-9,100,296,23);
        for(let i=-4;i<=4;i++){
          const x=ox+10*i;
          plank(p,x,151,8,6.4,284,18);
          box(p,x-3.6,150,17,.85,277,1,bronze,'metal');
        }
        for(const line of [-1,1]){
          const x=ox+line*45;
          box(p,x,147,15,8,294,9,bronze,'metal');
          box(p,x,148,21,1.8,250,3,brass,'neon');
        }
        for(const y of [21,63,244,292]){
          box(p,ox,y,16,106,5,11,bronze,'metal',1.3);
          box(p,ox,y+2,22,104,.9,1,brass,'metal');
        }
        // Opal wall lanterns with fluted glass, a bronze finial and two bands.
        const x=side*346;
        cyl(p,x,172,34,13,13,79,0xffbd61,'neon',0,16);
        for(let j=0;j<7;j++){
          const a=Math.PI*j/6;
          cyl(p,x+13.6*Math.cos(a),172,34+13.6*Math.sin(a),.87,.87,76,walnut,'metal',0,5);
        }
        for(const y of [130,213]){
          cyl(p,x,y,34,16,16,6,bronze,'metal',0,18);
          cyl(p,x,y-4,34,14,14,1.4,brass,'metal',0,18);
        }
        addGlow(p,x,170,52,0xffaa41,170,.31);
        for(let j=0;j<5;j++){
          const x=side*(258+j*25);
          plank(p,x,h-2,33,23,62,18);
          // Stepped brass end stops cap the exposed wood, including its
          // otherwise unlit lower edge when the camera is below the soffit.
          box(p,x,h-28,44,22.8,6,4,bronze,'metal');
          box(p,x,h-23,46,21,1.5,2,0xffb153,'neon');
          box(p,x,h-3,44,2.8,43,4,bronze,'metal');
          box(p,x,h-9,47,1.3,24,2,brass,'neon');
        }
      }
      // Compound arch with continuous polished brass highlights, not a painted trim.
      const arc=(r,offset,thick,c,k)=>{
        const pts=Array.from({length:33},(_,i)=>{
          const u=(i-16)/16;
          return new T.Vector3(389*u,h-7+r*Math.sqrt(1-u*u*.94),offset);
        });
        part(p,new T.TubeGeometry(new T.CatmullRomCurve3(pts),38,thick,6,false),0,0,0,c,k);
      };
      arc(78,-3,13,walnut,'shell');arc(80,8,6,bronze,'metal');
      arc(80,14,1.85,brass,'neon');arc(67,10,2.5,brass,'metal');
      for(let i=-14;i<=14;i++){
        const u=i/15,y=h+73*Math.sqrt(1-u*u*.94);
        box(p,389*u,(y+h+11)/2,-6,4,y-h-9,4,bronze,'metal');
      }
      for(const s of [-1,1]){
        box(p,0,h+s*48,13,416,6,24,bronze,'metal',2);
        box(p,0,h+s*47,27,410,1.5,3,brass,'neon');
      }
    }
    // World-space box projections of the luminous coves. All meshes share
    // one hall light field. No screen-locked glints on chrome or glass.
    const hallLight=`
      vec3 coves(vec3 p,vec3 r,float polish){
        float t=max(0.,(493.-p.y)/max(.07,r.y));
        vec2 q=(p.xz+t*r.xz+vec2(85.,190.))/vec2(382.,390.);
        vec2 uv=abs(fract(q+.5)-.5);
        float blur=mix(.20,.019,polish)+min(.26,fwidth(q.y)*.38);
        float bulb=(1.-smoothstep(.0,blur+.037,uv.y))*(1.-smoothstep(.32,.47,uv.x));
        float trim=(1.-smoothstep(.0,blur,abs(uv.x-.41)))*(1.-smoothstep(.19,.48,uv.y));
        float tube=smoothstep(.015,.28,r.y)*(bulb+trim*.39);
        return mix(vec3(.43,.70,.98),vec3(1.,.70,.40),smoothstep(-.72,.54,sin(q.x*1.29)))*tube;
      }
      float speckle(vec2 p){
        vec3 a=fract(vec3(p.xyx)*vec3(.123,.147,.091));
        a+=dot(a,a.yzx+27.21);
        return fract((a.x+a.z)*a.y)-.5;
      }
    `;
    function detailShader(s,metal){
      s.vertexShader='varying vec3 vRoom,vGrainNormal;\n'+
        s.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vRoom=(modelMatrix*vec4(position,1.)).xyz;
          vGrainNormal=normalize(mat3(modelMatrix)*normal);
        `);
      s.fragmentShader='varying vec3 vRoom,vGrainNormal;\n'+hallLight+
        s.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 N=normalize(vGrainNormal);
          vec3 V=normalize(cameraPosition-vRoom);
          vec3 R=reflect(-V,N);
          float F=1.-abs(dot(N,V));
          float G=${metal?'.66':'.10'};
          float finish=smoothstep(.035,.60,G);
          float coatHeight=smoothstep(0.,62.,vRoom.y);
          vec2 grain=vec2(vRoom.x+vRoom.z,vRoom.y+vRoom.z*.07);
          float brushed=speckle(floor(grain*vec2(.11,1.45)));
          vec3 light=coves(vRoom,R,.39+finish*.43);
          vec3 tint=mix(vec3(1.),normalize(max(diffuseColor.rgb,vec3(.012))),finish*.61);
          vec3 sheen=tint*(light*1.24+vec3(.38,.56,.78)*F*F*.39);
          // Black toe kicks, reflected skylight and the incandescent top rail.
          outgoingLight*=mix(vec3(.49,.52,.63),vec3(1.),coatHeight);
          outgoingLight*=1.+G*brushed*.21;
          outgoingLight+=smoothstep(.02,.08,G)*vec3(.053,.035,.022)*max(0.,N.y)*coatHeight;
          outgoingLight+=sheen*G*(.55+.45*coatHeight);
          #include <opaque_fragment>
        `);
    }
    function finish(kind){
      if(batches.has(kind))return batches.get(kind);
      const metal=kind==='metal',cloth=kind==='seat',iris=kind==='iris',hair=kind==='hair',skin=kind==='skin';
      const material=kind==='neon'?new T.MeshBasicMaterial({vertexColors:true}):
        new T.MeshStandardMaterial({vertexColors:true,
          metalness:metal?.82:iris||skin||hair||cloth?0:.28,
          roughness:metal?.23:iris?.29:hair?.42:skin?.68:cloth?.76:.31});
      if(kind==='cherry'&&opts.economy){
        // Wood has one narrow varnish highlight. A Phong lobe avoids a
        // second environment projection on each of the individual louvres.
        const wood=new T.MeshPhongMaterial({map:veneer,vertexColors:true,
          shininess:31,specular:0x332c23,emissive:0x160c08});
        batches.set(kind,wood);return wood;
      }
      if(kind==='cherry'){
        material.map=veneer;
        material.metalness=.06;
        material.roughness=.39;
        material.onBeforeCompile=shader=>{
          detailShader(shader,false);
          shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
            #include <roughnessmap_fragment>
            roughnessFactor=clamp(.47-.33*diffuseColor.r,.24,.47);`);
        };
        material.customProgramCacheKey=()=> 'woodgrain';
      }
      if(metal||kind==='shell'){
        material.onBeforeCompile=shader=>detailShader(shader,metal);
        material.customProgramCacheKey=()=>metal?'brushed':'lacquer';
      }
      if(hair||skin||cloth){
        // A grazing sheen follows the rounded surface as the figure turns.
        // No screen-space halo. The silhouette and the depth buffer agree.
        material.defines={PW_SHEEN:hair?'0.28':skin?'0.12':'0.16'};
        material.onBeforeCompile=shader=>{
          if(hair){
            // Hair coordinates travel with the lock as the head turns.
            // Suppress individual fibres below their Nyquist limit.
            shader.vertexShader='attribute vec2 comb; varying vec2 vComb;\n'+
              shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvComb = comb;');
            shader.fragmentShader='varying vec2 vComb;\n'+shader.fragmentShader.replace('#include <color_fragment>', `
              #include <color_fragment>
              float fibre = 21.0*vComb.x + 1.8*sin(vComb.y*4.0);
              float combStrength = smoothstep(.0,.24,vComb.y) * (1.-smoothstep(.74,2.95,fwidth(fibre)));
              float ripple = .17*sin(fibre) + .083*cos(fibre*1.32+vComb.y);
              diffuseColor.rgb *= 1.+combStrength*ripple;
            `);
          }
          shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
            float edgeLight = 1. - clamp(dot(normal,normalize(vViewPosition)),0.,1.);
            edgeLight *= edgeLight;
            vec3 bounce = mix(vec3(.23,.66,1.),vec3(1.,.31,.13),normal.x*.5+.5);
            outgoingLight += PW_SHEEN * edgeLight * bounce * (.72+.28*normal.y);
            #include <opaque_fragment>
          `);
        };
      }
      material.userData.shared=true;
      batches.set(kind,material);return material;
    }
    // Use the normals of fixed meshes to bake soft key, sky and reflected
    // neon into the vertices. Animated character joints retain their PBR rig.
    const fixed=new T.MeshBasicMaterial({vertexColors:true});
    // The mobile pass keeps one draw per object. Per-vertex reflectance
    // lets the metal, enamel and fabric in that draw respond differently.
    fixed.onBeforeCompile=shader=>{
      shader.vertexShader='attribute float gloss;\n'+shader.vertexShader.replace('#include <color_vertex>',`
        #include <color_vertex>
        vec3 n=normalize(mat3(modelMatrix)*normal);
        vec3 v=normalize(cameraPosition-(modelMatrix*vec4(position,1.)).xyz);
        vec3 r=reflect(-v,n);
        float edge=1.-abs(dot(n,v));
        vec3 strip=mix(vec3(.12,.58,1.),vec3(1.,.23,.09),.5+.5*r.x);
        float bar=1.-smoothstep(.0,.38,abs(r.y-.29));
        float roof=max(0.,1.-abs(r.y-.75)*4.);
        // The long, soft sidewall highlights run across a second
        // direction on chrome. Satin lacquer also picks up a faint return.
        float wall=max(0.,1.-abs(abs(r.x)-.75)*5.);
        float box=max(0.,1.-abs(r.y+.26)*8.);
        vec3 fascia=vec3(.42,.65,1.)*wall*wall*.46+vec3(1.,.75,.44)*box*box*.29;
        // Tinted metals reflect the warm gallery strips through their
        // conductor colour. White roof lights used to bleach gilt inlays.
        vec3 tint=mix(vec3(1.),normalize(max(vColor.rgb,vec3(.01))),smoothstep(.08,.54,gloss)*.74);
        vColor.rgb+=gloss*tint*(strip*(bar*bar+edge*edge*.56)+vec3(.93,.86,.74)*roof+fascia);
      `);
      // The fixed batch is exclusive to economy. Its view-dependent
      // reflections already follow the bevel normals in the vertex pass.
      // Do not evaluate an additional room projection for every pixel.
    };
    const normal=new T.Vector3(),sun=new T.Vector3(-.43,.74,.53).normalize();
    function illuminate(geo,kind,emission){
      const {normal:n,color:c,position:p}=geo.attributes;
      const glossy=new Float32Array(c.count);
      geo.setAttribute('gloss',new T.BufferAttribute(glossy,1));
      if(kind==='neon')return;
      const metal=kind==='metal',cloth=kind==='seat';
      glossy.fill(metal?.62:cloth?.016:.068);
      for(let i=0;i<c.count;i++){
        normal.fromBufferAttribute(n,i);
        const height=p.getY(i);
        const ao=.39+.61*T.MathUtils.smoothstep(height,0,53);
        const key=Math.max(0,normal.dot(sun));
        // Baffle shadows on uprights below the coin deck and marquee.
        const facade=Math.max(0,normal.z);
        const recess=1-facade*.39*(Math.max(0,1-Math.abs(height-66)/29)
          +Math.max(0,1-Math.abs(height-181)/25));
        const light=(.32+.25*normal.y+.87*key)*ao*recess;
        const blue=Math.max(0,-normal.x)*.038,red=Math.max(0,normal.x)*.033;
        c.setXYZ(i,c.getX(i)*light*1.08+red+(emission?.r||0),
          c.getY(i)*light+blue*.58+(emission?.g||0),
          c.getZ(i)*(light*.88+.19)+blue+(emission?.b||0));
      }
    }
    let constructing=true;
    // Cabinets are never rotated. Both playable views look down and
    // towards -Z. The mirrored floor has its own proxies, so the opaque
    // cabinet batch need not submit the hidden underside and rear bevel.
    function trimCabinet(g){
      const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
      const p=g.attributes.position,ix=g.index.array;
      let end=0;
      for(let i=0;i<ix.length;i+=3){
        a.fromBufferAttribute(p,ix[i]);
        b.fromBufferAttribute(p,ix[i+1]).sub(a);
        c.fromBufferAttribute(p,ix[i+2]).sub(a);
        b.cross(c);
        if(Math.abs(b.x)<1e-6 && b.y<=0 && b.z<=0)continue;
        ix[end++]=ix[i];ix[end++]=ix[i+1];ix[end++]=ix[i+2];
      }
      g.setDrawRange(0,end);
    }
    function batch(group,includeProps=false,exclude=[]){
      const groups=new Map();
      for(const mesh of group.children.slice()){
        const m=mesh.material;
        if(!mesh.isMesh||!m||Array.isArray(m)||m.transparent||m.map||exclude.includes(mesh))continue;
        const k=m.userData.finish||(includeProps&&m.isMeshStandardMaterial&&
          (opts.economy||m.emissive.getHex()===0)?'shell':null);
        if(!k)continue;
        mesh.updateMatrix();
        // All batches are untextured. Retain shared vertices on fixed
        // props as well as on moving avatar joints.
        const g=mesh.geometry.clone();
        if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
        if(k==='hair'&&!g.attributes.comb){
          g.setAttribute('comb',new T.BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
        }
        if(k!=='cherry')g.deleteAttribute('uv');
        g.applyMatrix4(mesh.matrix);
        const color=m.color.clone().multiplyScalar(k==='neon'?1.83:1);
        if(!g.attributes.color){
          const a=new Float32Array(g.attributes.position.count*3);
          for(let i=0;i<a.length;i+=3)color.toArray(a,i);
          g.setAttribute('color',new T.BufferAttribute(a,3));
        }
        const bake=constructing&&opts.economy&&group!==mirrors&&k!=='cherry';
        if(bake)illuminate(g,k,m.emissive);
        const key=bake?'baked':k;
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(g);
        group.remove(mesh);
      }
      for(const [k,geos] of groups){
        const out=new T.Mesh(mergeGeometries(geos),k==="baked"?fixed:finish(k));
        if(group.userData.housing&&opts.economy)trimCabinet(out.geometry);
        out.castShadow=k==='shell';out.receiveShadow=k!=='neon';
        group.add(out);
      }
    }
    function reflect(x,y,z,w,h,d,c){box(mirrors,x,y,z,w,h,d,c,'neon')}
    function addGlow(g,x,y,z,c,w,o){
      const sp=glowSprite(c,w,o);sp.position.set(x,y,z);g.add(sp);return sp;
    }
    function plate(g,map,x,y,z,w,h,rx=0){
      // Shallow convex diffuser in front of the metal housing. Emission
      // keeps type legible while the surface catches the hall lights.
      const glass=new T.PlaneGeometry(w,h,8,1),pos=glass.attributes.position;
      for(let i=0;i<pos.count;i++){
        const u=2*pos.getX(i)/w;
        pos.setZ(i,Math.min(1.65,w*.009)*(1-u*u));
      }
      glass.computeVertexNormals();
      const print={map,color:0x64657a,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.82,toneMapped:false};
      // A lit curved diffuser on mobile only needs the ink texture once.
      const glazing=opts.economy
        ?new T.MeshLambertMaterial({map,color:0xffffff,toneMapped:false})
        :new T.MeshStandardMaterial({...print,roughness:.34,metalness:.24,envMapIntensity:.45});
      if(opts.economy){
        // One sample drives both the printed face and its backlight. Keep
        // the white lettering readable even on a panel facing away from key.
        glazing.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
            outgoingLight=diffuseColor.rgb*.81+outgoingLight*.46;
            #include <opaque_fragment>`);
        };
        glazing.customProgramCacheKey=()=> 'backlit-diffuser';
      }
      // Mipmap bias compensates for oblique lettering on small marquees.
      const previous=glazing.onBeforeCompile;
      glazing.onBeforeCompile=shader=>{
        previous.call(glazing,shader);
        for(const kind of ['map','emissivemap']){
          const name=kind+'_fragment',chunk=T.ShaderChunk[name];
          shader.fragmentShader=shader.fragmentShader.replace('#include <'+name+'>',
            chunk.replace(/texture2D\( (map|emissiveMap), (vMapUv|vEmissiveMapUv) \)/g,'texture2D( $1, $2, -.73 )'));
        }
      };
      const face=new T.Mesh(glass,glazing);
      face.rotation.x=rx;face.position.set(x,y,z);g.add(face);
    }
    function displayGlass(screen,x,z){
      const sheet=screen.material;
      let pass=reflectedDisplays.get(sheet);
      if(!pass){
        // Retain the emissive LCD artwork under a shallow convex cover.
        // Sharp highlights move with the viewer, independently of the pixels.
        const material=new T.MeshPhongMaterial({
          color:0x222534,map:sheet.map,emissive:0xffffff,emissiveMap:sheet.map,
          emissiveIntensity:.94,specular:0x191f31,shininess:48,toneMapped:false
        });
        material.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
            vec3 eye = normalize(vViewPosition);
            vec3 ray = reflect(-eye, normal);
            float rim = 1. - abs(dot(eye,normal));
            float tube = abs(ray.y-.23+.12*ray.x);
            float panel = 1.-smoothstep(.0,.037+fwidth(tube),tube);
            float corner=pow(clamp(length(vMapUv-.5)*.7,0.,1.),2.);
            outgoingLight*=.93-corner*.3;
            outgoingLight += vec3(.44,.73,1.)*(panel*panel*.16+rim*rim*.52);
            float blind=1.-smoothstep(.03,.095,abs(ray.x-.48*ray.y+.33));
            outgoingLight+=vec3(.82,.75,.56)*blind*.087;
            #include <opaque_fragment>
          `);
        };
        pass={material,geometry:[]};
        reflectedDisplays.set(sheet,pass);
      }
      screen.material=pass.material;
      screen.updateMatrix();
      // The mirrored LCD is only a few pixels high. Keep samples at both
      // edges and at the crown of the curved cover, including the atlas UVs.
      const proxy=new T.PlaneGeometry(1,1,4,2);
      const src=screen.geometry.attributes,params=screen.geometry.parameters;
      for(let j=0;j<=2;j++)for(let i=0;i<=4;i++){
        const ix=Math.round(j*.5*params.heightSegments)*(params.widthSegments+1)
          +Math.round(i*.25*params.widthSegments);
        for(const a of ['position','uv'])proxy.attributes[a].copyAt(j*5+i,src[a],ix);
      }
      pass.geometry.push(proxy.applyMatrix4(screen.matrix).translate(x,0,z));
    }
    // Pressed, two-tone cabinet returns. The swept contour keeps both
    // speaker towers inside the existing footprint and above the controls.
    function returns(g,accent,beat){
      const row=[[78,80,46],[78,90,47],[76,100,46],[76,161,39],[78,175,39],[78,186,49]];
      for(const s of [-1,1]){
        const section=[[-6,1],[-5,4],[-3,5],[2,5],[5,3],[6,-5],[-6,-5]];
        const xyz=[],rgb=[],idx=[];
        const base=new T.Color(accent),step=section.length;
        for(let i=0;i<row.length;i++){
          const [x,y,z]=row[i];
          for(let j=0;j<step;j++){
            const [u,v]=section[j];xyz.push(s*(x+u),y,z+v);
            const light=[.14,.82,1.19,.77,.46,.09,.1][j];
            const k=i===0||i===row.length-1?.38:1;
            rgb.push(base.r*light*k+.04,base.g*light*k+.025,base.b*light*k+.013);
            if(i===row.length-1)continue;
            const a=i*step+j,b=i*step+(j+1)%step;
            if(s===1)idx.push(a,b,a+step,b,b+step,a+step);
            else idx.push(a,a+step,b,b,a+step,b+step);
          }
        }
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
        geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
        geo.setIndex(idx);geo.computeVertexNormals();
        part(g,geo,0,0,0,accent,'metal');
        // Recessed drivers and small concentric tweeters on the music row.
        if(beat){
          for(const [y,z,r] of [[171,44,8],[97,51,6]]){
            cyl(g,s*76,y,z,r,r,4,0xdeb16a,'metal',Math.PI/2,14);
            cyl(g,s*76,y,z+2,r*.84,r*.84,2,black,'shell',Math.PI/2,14);
            cyl(g,s*76,y,z+3,r*.30,r*.51,2,0x758999,'metal',Math.PI/2,12);
          }
        }
        box(g,s*76,134,47,2,48,2,0xffe2b2,'neon',0,-.115);
        box(g,s*77,188,52,10,4,15,0xe5ae5d,'metal');
      }
      box(g,0,229,49,151,3,15,0xd3a564,'metal');
      for(let j=-4;j<=4;j++)box(g,j*16.5,229,57,7,1.8,1.4,j%2?accent:0xffcd84,'neon');
    }
    // Convex enamel stars. The bevel and crown have separate normals and catch
    // the key light independently of the cabinet's paint. Batch with the case.
    function badge(p,x,y,z,r,tint,angle=0) {
      const xyz=[0,0,r*.4],idx=[];
      for(const [scale,d] of [[.85,.22],[1,0],[.96,-.16]]){
        for(let i=0;i<10;i++){
          const a=Math.PI*.5+i*Math.PI/5,rad=r*(i%2?.56:1)*scale;
          xyz.push(rad*Math.cos(a),rad*Math.sin(a),d*r);
        }
      }
      for(let i=1;i<=10;i++){
        const j=i%10+1;
        idx.push(0,i,j);
        for(const k of [0,10])idx.push(k+i,k+i+10,k+j,k+j,k+i+10,k+j+10);
      }
      const shape=new T.BufferGeometry();
      shape.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
      shape.setIndex(idx);shape.computeVertexNormals();
      part(p,shape,x,y,z,tint,'shell',0,angle);
    }
    // Strings sag under the pennants, with a small fold in each fabric face.
    function festoon(p,h,width,accent) {
      for(const side of [-1,1]){
        const point=t=>new T.Vector3(side*(165+(width*.5-184)*t),
          h-19-47*Math.sin(Math.PI*t)-16*t,44+18*Math.sin(t*Math.PI));
        const wire=new T.CatmullRomCurve3(Array.from({length:9},(_,i)=>point(i/8)));
        part(p,new T.TubeGeometry(wire,18,1.6,5,false),0,0,0,0xffdda5,'metal');
        for(let i=0;i<7;i++){
          const a=point((i+.09)/7),b=point((i+.91)/7),c=point((i+.5)/7);
          const tip=c.clone().add(new T.Vector3(-side*4,-28,3));
          c.y-=11;c.z+=5;
          const fold=new T.BufferGeometry().setFromPoints([a,b,c,tip]);
          fold.setIndex(side===1?[0,2,1,0,3,2,2,3,1]:[0,1,2,0,2,3,2,1,3]);
          fold.computeVertexNormals();
          part(p,fold,0,0,0,[gold,accent,0x40e2c2,0xff6262][i%4],'seat');
        }
      }
    }
    function cabinet(m,g,color,color2,marquee){
      g.userData.housing=true;
      const x=g.position.x,z=g.position.z;
      const beat=m.corner==='rhythm',accent=beat?({taiko:0xff452c,starrhythm:0xf73bcb,bandstudio:0x21b8ff}[m.id]||ice):color;
      returns(g,accent,beat);
      // Rounded cream shell, lacquer sides and recessed coin deck.
      const enamel=new T.Color(accent).lerp(new T.Color(0xffffff),.12).getHex();
      for(const side of [-1,1]){
        box(g,side*74,132,34,22,133,26,enamel,'shell',10,-.1);
        box(g,side*77,42,28,13,65,49,enamel,'shell',6);
        box(g,side*76,205,31,19,50,56,0xffe8b4,'shell',9);
        badge(g,side*74,207,62,9.8,0xffbe18,side*-.18);
      }
      box(g,0,72,64,169,18,42,0xffe8bc,'shell',8,.12);
      box(g,0,70,85,136,5,4,accent,'shell',2,.12);
      // Moulded side cheeks, inset monitor, brushed kick plate and top vents.
      box(g,0,10,4,150,18,100,black,'shell',5);
      box(g,0,42,0,142,70,86,iron,'shell',8);
      box(g,0,130,-8,153,138,76,black,'shell',11);
      box(g,0,131,31,146,111,13,0x454761,'metal',6,-.116);
      box(g,0,131,35,140,99,12,black,'shell',5,-.116);
      const screen=ArcadeArt.display(T,m);
      if(screen){
        screen.position.set(0,131,42);screen.rotation.x=-.116;g.add(screen);
        displayGlass(screen,x,z);
      }
      box(g,0,205,17,160,49,76,enamel,'shell',12);
      box(g,0,206,54,154,43,6,0x95a3be,'metal',3);
      plate(g,marquee,0,206,57.3,149,38);
      for(let j=-4;j<=4;j++)box(g,j*11,229.6,5,6,1,24,black);
      box(g,0,227,48,140,2,5,accent,'neon');
      for(const side of [-1,1]){
        const xx=side*75;
        box(g,xx,130,0,12,129,81,accent,'shell',5);
        box(g,xx,129,41,4,115,4,accent,'neon',0,-.116);
        box(g,xx,39,7,9,59,80,iron,'metal',4);
        box(g,xx,40,48,6,58,4,color2,'neon');
        for(let j=0;j<5;j++)box(g,side*84.4,107+j*10,-2,2,4,33,0x586780,'metal',0,-.38);
        reflect(x+xx,117,z+41,7,207,6,accent);
      }
      box(g,0,72,57,161,18,49,iron,'shell',7,.12);
      box(g,0,68,82,148,2.5,3,accent,'neon');
      // A fluted metal lip, the returns around the front panel and a
      // separate lens over each cabinet lamp. All share the existing batches.
      box(g,0,75,81,152,3,4,0xa7b3c4,'metal',0,.12);
      box(g,0,63,62,134,1.8,37,0x273148,'metal',0,.12);
      box(g,0,182,54,142,2.1,4,0x9ba4b7,'metal');
      box(g,0,180,49,119,1.1,4,accent,'neon');
      box(g,0,12,55,133,3,3,accent,'neon');
      for(const s of [-1,1]){
        box(g,s*70,131,43,2,100,4,0xa9cde6,'metal',0,-.116);
        box(g,s*53,42,44,24,33,4,black,'shell',2);
        for(let j=-2;j<=2;j++)box(g,s*53,42+j*5,47,19,1.8,3,0x6a789a,'metal',0,.36);
        box(g,s*78,205,56,6,40,7,accent,'shell',2);
        for(let j=-1;j<=1;j++)box(g,s*78,205+j*10,60,3,6,2,j?accent:gold,'neon');
        // Removable side cover and slotted brushed-metal kick guards.
        box(g,s*81.6,130,-2,2.2,108,62,iron,'metal');
        box(g,s*83,124,-3,2.1,88,54,black,'shell');
        box(g,s*84,133,18,1.6,75,3,accent,'neon');
        box(g,s*84,135,-19,1.8,84,2,0xad8e6d,'metal');
        box(g,s*71,44,50,4,39,4,0x9aa1c5,'metal');
        box(g,s*52,24,47,23,2.2,2,accent,'neon');
        if(beat){
          box(g,s*81,128,31,3,99,6,gold,'metal',1,-.116);
          box(g,s*78,129,43,3,115,4,accent,'neon',1,-.116);
        }
      }
      // A rolled return catches highlights around the recessed glass.
      for(const side of [-1,1]){
        box(g,side*67.7,132,42,3.4,94,5,0x11131a,'shell',1,-.116);
        box(g,side*68,132,45,1.1,96,3,0xb5946c,'metal',0,-.116);
        box(g,side*70,36,52,4.3,40,3.4,0x745540,'metal');
        box(g,side*70,32,54,1,21,1.7,0xffc281,'neon');
        for(const y of [63,77,184]){
          cyl(g,side*67,y,y===184?57:83,1.4,1.4,1.3,0x8d796b,'metal',Math.PI/2,6);
        }
      }
      box(g,0,34,43,48,50,6,black,'shell',3);
      for(let s of [-10,10]){
        box(g,s,41,47,12,17,4,0x808aa5,'metal');
        box(g,s,41,50,3,11,2,gold,'neon');
      }
      if(m.id==='taiko'){
        for(let i of [-34,34]){
          cyl(g,i,89,64,27,27,35,0xc23519,'shell',.54,24);
          // A shallow membrane, pinned around a charcoal hoop. Wear at
          // the strike zone and the shadow at the edge are baked per vertex.
          const drum=new T.CylinderGeometry(27,28,4,28,1,true);
          part(g,drum,i,105,74,0x927349,'seat',.54);
          const face=new T.CircleGeometry(27,28);
          const colors=[...new T.Color(0xe4b272).toArray()];
          for(let k=1;k<face.attributes.position.count;k++)
            new T.Color(0xbe8f57).multiplyScalar(.88+.1*Math.cos(k*.63)).toArray(colors,3*k);
          face.setAttribute('color',new T.Float32BufferAttribute(colors,3));
          part(g,face,i,106.7,75.05,0xffdeb2,'seat',.54-Math.PI/2);
          for(let j=0;j<18;j++){
            const a=j*Math.PI/9;
            const peg=part(g,new T.OctahedronGeometry(1.7),i+28*Math.cos(a),
              103-14.4*Math.sin(a),73+24*Math.sin(a),0xe6b266,'metal');
            peg.scale.y=1.3;
          }
          cyl(g,i,100,71,28,28,5,black,'shell',.54,24);
        }
      }else if(beat){
        for(let i=0;i<9;i++){
          const x=14*(i-4),tint=[0x69e1ff,0xffdaaa,0xff7396][i%3];
          box(g,x,82,60,12,4,28,tint,'shell',1,.12);
          box(g,x,82,74.2,10,1.8,2,tint,'neon');
          box(g,x,85,67,9,1.1,2,0x8095b2,'metal',0,.12);
          if(i%3)box(g,14*(i-4)-7,85,52,6,4,14,black,'shell',1,.12);
        }
      }else{
        cyl(g,-40,83,61,11,12,6,black);
        cyl(g,-40,93,61,2.6,3,18,0xeeeef5,'metal');
        part(g,new T.SphereGeometry(9,12,8),-40,104,61,0xef2031,'shell');
        [rose,gold,ice].forEach((c,i)=>{
          const xx=3+i*23;
          cyl(g,xx,82,61,10,11,4,black);
          cyl(g,xx,85,61,8,9,4,c,'neon');
        });
      }
      reflect(x,109,z,158,216,78,0x020314);
      if(!screen)reflect(x,130,z+46,125,88,2,color2);
      reflect(x,204,z+58,136,22,3,accent);
      reflect(x,68,z+84,148,5,5,accent);
      batch(g);
      obstacles.push(g);
    }
    function seat(g,accent){
      g.userData.housing=true;
      cyl(g,0,6,0,21,27,8,iron,'metal');
      cyl(g,0,24,0,6,8,32,0xc7d2e2,'metal');
      cyl(g,0,40,0,29,22,8,iron,'metal');
      cyl(g,0,46,0,28,29,7,accent,'shell');
      // Rounded upholstered cushion with exposed piping at the seam.
      const seat=new T.LatheGeometry([[28,47],[28.6,50],[27.3,52],[25.6,53.1],[22,53.6],[0,54]]
        .map(([r,y])=>new T.Vector2(r,y)),20);
      part(g,seat,0,0,0,accent,'seat');
      cyl(g,0,48,0,29,29.1,1.4,0xf4cb8a,'metal',0,20);
      cyl(g,0,8,0,25,25.4,1.4,0xbbb3ac,'metal',0,18);
      cyl(g,0,31,0,9,8.8,5,0x202534,'shell',0,12);
      const ring=part(g,new T.TorusGeometry(16,1.6,6,18),0,20,0,0xa9bcdb,'metal',Math.PI/2);
      ring.scale.setScalar(1.04);
      batch(g);
    }
    function stand(g,tint){
      g.userData.stand=true;
      // Span the existing beams with arched strips of fabric. The ridge
      // has a more pronounced curve than the two edges of each strip.
      for(let i=0;i<12;i++){
        const fold=new T.PlaneGeometry(14.3,109,2,5);
        const v=fold.attributes.position;
        for(let j=0;j<v.count;j++){
          const t=v.getY(j)/109+.5;
          const y=4+11*t+7*Math.sin(t*Math.PI)+2.2*(1-Math.abs(v.getX(j))/7.15);
          v.setXYZ(j,v.getX(j),y,-v.getY(j));
        }
        fold.computeVertexNormals();
        part(g,fold,(i-5.5)*14.3,201,6,i%2?tint:0xebd5ac,'seat');
      }
      // The side facing the aisle is visible at the edge of portrait
      // framing. Wrap it in the same slatted cherry as the front panel.
      for(const side of [-1,1]){
        for(let j=-4;j<=4;j++){
          const z=9.3*j;
          plank(g,side*75.6,42,z,3.8,78,8.7);
          if(!(j%2))box(g,side*77.9,42,z,1,68,1.4,0xcf8a48,'metal');
        }
        for(const y of [6,79,91]){
          box(g,side*(y===91?80:77),y,0,3.2,4,91,0xcf8941,'metal');
        }
        for(const z of [-40,40])box(g,side*77.8,42,z,2,78,4,0xf4cd8f,'metal');
      }
      // Scalloped canvas hems with stitched piping and tensioned cords.
      for(let j=0;j<10;j++){
        const x=(j-4.5)*15,b=new T.Shape();
        b.moveTo(-7.5,0);b.lineTo(-7.5,-8);b.quadraticCurveTo(0,-19,7.5,-8);
        b.lineTo(7.5,0);b.closePath();
        const hem=new T.ExtrudeGeometry(b,{depth:1.4,curveSegments:5,bevelEnabled:false});
        part(g,hem,x,172,62,j%2?tint:0xffe6b9,'seat');
        cyl(g,x,167,64,1.6,1.6,1.7,0xffd58a,'metal',Math.PI/2,8);
      }
      for(const side of [-1,1])pendant(g,side*62,167,58,20,.39);
      box(g,0,94,55,161,4,4,0xfbc366,'metal');
      box(g,0,89,55,156,1.6,4,0xffb255,'neon');
      plank(g,0,92,47,163,12,16,0,true);
      plank(g,0,172,54,159,18,9,0,true);
      for(let j=-7;j<=7;j++){
        const x=j*10;
        plank(g,x,43,44,9,77,5);
        box(g,x+4.3,42,47,.85,74,1,0xb17b35,'metal');
      }
      for(const s of [-1,1]){
        plank(g,s*69,133,40,10,85,12);
        box(g,s*69,134,47,2.1,65,3,0xfdd098,'neon');
      }
      box(g,0,191,61,175,3.5,5,0xb48547,'metal');
      box(g,0,92,49,161,3.5,3,0xe8b468,'metal');
      for(let s of [-1,1]){
        box(g,s*74,41,43,5,78,4,gold,'metal');
        box(g,s*77,92,48,3,10,3,gold,'neon');
      }
      for(let j=0;j<10;j++){
        box(g,(j-4.5)*15,194,8,15.1,18,108,j%2?tint:0xffe6b9,'seat',1,.11);
        box(g,(j-4.5)*15,174,60,14,19,3,j%2?tint:0xffe6b9,'seat',1);
        box(g,(j-4.5)*14,42,43,6,64,3,0x6e3627,'shell');
      }
      box(g,0,44,46,113,35,5,iron,'shell',2);
      box(g,0,41,49,116,2,2,tint,'neon');
      for(let j=0;j<7;j++)box(g,(j-3)*14,45,50,7,7,2,j%2?ice:gold,'neon',0,0,.785);
      reflect(g.position.x,167,g.position.z+56,130,14,12,tint);
    }
    function jukebox(g){
      // Rolled edging sweeps around the cabinet shoulder, with ribbed
      // perforated grilles between the two book-matched cherry cheeks.
      for(const side of [-1,1]){
        plank(g,side*43,53,27,7,87,7);
        for(const y of [24,68,95]){
          box(g,side*43,y,30,11,3,6,0xedbc75,'metal',1);
          cyl(g,side*43,y,33,1.2,1.2,1.6,iron,'metal',Math.PI/2,8);
        }
      }
      for(const z of [-28,-21,16,26,29]){
        part(g,new T.TorusGeometry(46,1.35,6,32,Math.PI),0,96,z,gold,'metal');
      }
      for(let j=-8;j<=8;j++){
        const a=j*.155;
        box(g,46*Math.sin(a),96+46*Math.cos(a),0,2,1.8,42,j%2?0x421528:0xb67445,'metal',0,0,-a);
      }
      for(let j=0;j<6;j++){
        part(g,new T.TorusGeometry(10+j*2.9,.52,4,40),0,104,38.2,j%3?0x7b7781:0xcb9257,'metal');
      }
      part(g,new T.TorusGeometry(28,2.3,8,40),0,104,35,0xdba453,'metal');
      part(g,new T.TorusGeometry(32,1.48,6,40),0,104,33,0xffba63,'neon');
      box(g,0,41,29,66,58,5,black,'shell',2);
      for(let j=0;j<7;j++)box(g,0,17+j*8,31.7,61,1.4,1.5,0xab7439,'metal');
      for(let j=0;j<11;j++)box(g,(j-5)*5.5,41,32,2,52,3,gold,'metal');
      // Radiused enamel sides, gold fenders and a fluted speaker cabinet.
      box(g,0,5,0,99,10,64,black,'shell',3);
      box(g,0,11,0,95,3,62,gold,'metal',1);
      for(let s of [-1,1]){
        box(g,s*46,54,0,3,82,44,0x720d37,'shell',1);
        box(g,s*48,54,0,2,78,37,iron,'metal');
        for(let j=-2;j<=2;j++){
          box(g,s*49,46,j*6,2,58-Math.abs(j)*6,2,j?gold:ice,j?'metal':'neon');
        }
        box(g,s*46,54,-26,5,86,4,gold,'metal',1);
        box(g,s*46,53,25,5,85,5,0xffb351,'metal',1);
        for(let j=0;j<3;j++)box(g,s*(37+j*4),53,30,3,95,3,[gold,ice,rose][j],'neon');
      }
      for(let j=0;j<3;j++)part(g,new T.TorusGeometry(37+j*4,1.75,6,22,Math.PI),0,100,30,[gold,ice,rose][j],'neon');
      for(let j=0;j<5;j++)box(g,(j-2)*11,72,36,8,5,2,j===1?rose:0xffd452,'neon');
      reflect(g.position.x,110,g.position.z+34,66,48,7,rose);
      batch(g);
    }
    function shrine(g){
      for(let s of [-1,1]){
        box(g,s*85,192,0,32,9,28,black,'shell',2,0,s*.16);
        box(g,s*85,186,0,32,2,28,gold,'metal',0,0,s*.16);
        cyl(g,s*52,5,0,16,18,9,iron,'metal');
        cyl(g,s*52,10,0,15,15,2,gold,'metal');
      }
      box(g,0,190,0,183,11,26,black,'shell',4);
      box(g,0,184,0,180,3,26,gold,'metal');
      box(g,0,156,11,29,42,6,0xfbb83d,'metal');
      box(g,0,156,14,24,36,3,iron);
      for(let j=0;j<6;j++){
        const a=j*Math.PI/3;
        const petal=part(g,new T.OctahedronGeometry(3.2),
          5*Math.sin(a),156+5*Math.cos(a),16,gold,'metal');
        petal.scale.y=1.55;petal.rotation.z=-a;
      }
      cyl(g,0,156,17,2.2,2.2,2,0xffdda1,'neon',Math.PI/2,8);
      for(let side of [-1,1]){
        for(let j of [67,145,172])cyl(g,side*52,j,0,10.3,10.6,3,gold,'metal',0,12);
        for(let j=0;j<2;j++)
          box(g,side*52,107,9.7,1.8,66,1,j?0xc75f32:0x650f15,'shell',0,0,(j?1:-1)*.066);
      }
      for(let s of [-1,1]){
        cyl(g,s*52,21,0,12,14,42,black);
        cyl(g,s*52,44,0,12,12,4,gold,'metal');
        cyl(g,s*70,139,0,1,1,74,0x47372a);
        const glow=part(g,new T.SphereGeometry(14,14,10),s*70,126,0,0xff7534,'neon');
        glow.scale.y=1.38;
        cyl(g,s*70,145,0,8,8,6,black);
        cyl(g,s*70,107,0,8,8,6,black);
        addGlow(g,s*70,125,0,0xff652a,83,.4);
        for(let j=0;j<5;j++)cyl(g,s*70,113+j*6.3,0,14.1,14.1,.8,0x8a2118);
        reflect(g.position.x+s*70,100,g.position.z,29,54,18,0xff6a26);
      }
      for(let j=0;j<7;j++)plank(g,(j-3)*10,70,0,5,4,52);
      for(let j=0;j<5;j++)plank(g,0,21+j*10,25,74,9.6,3,0,true);
      for(const x of [-35,35])box(g,x,42,26,4,57,4,gold,'metal',1);
      plank(g,0,70,25,84,6,5,0,true);
      for(const x of [-28,28])cyl(g,x,114,11,1.3,1.3,59,gold,'metal',0,8);
      plank(g,0,96,14,84,32,5,0,true);
      plaque(g,'おみくじ',0,96,17,78,26,'#ffedc8','#681327');
      for(let j=-3;j<=3;j++){
        const y=128+1.55*j*j;
        cyl(g,j*11,y,9,2.3,2.5,12,0xeec280,'seat',0,8).rotation.z=1.57+.26*j;
        if(j%2===0){
          for(let k=0;k<3;k++)box(g,j*11+2*(k%2),y-5-5*k,9,5,7,1,0xffedcc,'seat',0,0,k%2?-.41:.41);
        }
      }
    }
    // Signs are mounted to their fixtures, not free-floating billboards.
    function plaque(g,text,x,y,z,w,h,ink,background,tilt=0){
      const H=96,W=Math.round(H*w/h);
      const t=canvasTex(W,H,ctx=>{
        ctx.fillStyle=background;ctx.fillRect(0,0,W,H);
        ctx.strokeStyle=ink;ctx.lineWidth=3;ctx.strokeRect(4,4,W-8,H-8);
        ctx.fillStyle=ink;ctx.font='900 62px sans-serif';
        ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(text,W/2,H*.54,W-25);
      });
      plate(g,t,x,y,z,w,h,tilt);
    }
    function rowEnd(row,color,reserved){
      const g=new T.Group();
      g.position.set(wx(row.zoneX+900),0,wz(row.cy));
      scene.add(g);obstacles.push(g);
      box(g,0,97,0,36,194,100,iron,'shell',5);
      box(g,0,195,0,40,7,104,color,'neon');
      for(const side of [-1,1])box(g,side*15,88,50,2,136,2,color,'neon');
      box(g,0,166,52,58,47,8,black,'shell',3);
      plaque(g,String(row.row).padStart(2,'0'),0,166,56.5,54,43,'#fff7ef','#130f24');
      batch(g);
      if(!reserved)return;
      // Keep the five low plinths walkable. The marker sits on the apron.
      const f=new T.Group();f.position.set(wx(row.cx),0,wz(row.cy));scene.add(f);
      plaque(f,'空き列　近日導入',0,29,64,174,27,'#ffe7ac','#241126',-.68);
    }
    function vending(g){
      const blue=0x1251ba,white=0xe1edff;
      box(g,0,88,-5,86,174,52,blue,'shell',6);
      box(g,0,16,22,84,29,20,iron,'shell',4);
      box(g,0,45,23,84,36,19,blue,'shell',3);
      box(g,0,113,22,81,103,5,0x75b8cc,'neon');
      box(g,0,109,21,60,94,5,black);
      box(g,0,166,26,84,16,14,white,'shell',2);
      plaque(g,'S O D A   ★   2 4',0,166,33.5,75,13,'#fcfdff','#143590');
      for(const side of [-1,1]){
        box(g,side*40,106,28,5,107,12,blue,'metal');
        box(g,side*39,111,35,1.5,95,1,ice,'neon');
        box(g,side*43,99,-6,1,116,40,0x09285a,'shell');
        box(g,side*43.8,98,-6,.8,108,35,0x1267ae,'metal');
        for(let j=-1;j<=1;j++){
          box(g,side*45,98+j*15,-6,1.3,8,37,j?white:ice,j?'shell':'neon',0,.48);
        }
        box(g,side*43,94,19,2,142,3,iron,'metal');
        box(g,side*44,93,18,2,116,1.8,white,'neon');
        // Recessed louvers in both side panels.
        for(let j=0;j<5;j++)box(g,side*43,24+j*3,-2,1,1.5,26,iron);
      }
      const flavors=[0xff302b,0x1e79ee,0xffce39,0x37da8c,0xf059a4,0x6835cb];
      for(let r=0;r<3;r++){
        const y=70+r*30;
        box(g,0,y,30,76,6,13,white,'shell');
        box(g,0,y-3,36,72,1,1,ice,'neon');
        for(let i=0;i<6;i++){
          const x=(i-2.5)*12;
          cyl(g,x,y+12,29.5,4.6,4.6,17,flavors[(i+2*r)%6],'shell',0,8);
          cyl(g,x,y+21,29.5,3.8,4.6,2,white,'metal',0,8);
          box(g,x,y+13,34,4,4,1,white,'shell',0,0,.74);
          box(g,x,y,37,6,2.3,1,r===0?rose:ice,'neon');
        }
      }
      box(g,-11,39,33,48,19,5,black,'shell',2);
      box(g,-11,43,36,43,6,2,iron,'metal');
      box(g,25,43,34,19,29,4,iron,'metal');
      box(g,25,50,37,13,5,2,0x48ffc1,'neon');
      cyl(g,25,40,37,5,5,2,gold,'metal',Math.PI/2);
      box(g,25,40,39,1.5,7,1,black);
      // A single curved door picks up the gantry strips. All drinks,
      // buttons and seal bevels remain in the opaque cabinet batch.
      for(const y of [61,159])box(g,0,y,37,79,2.2,3,0x9ca8bc,'metal');
      const door=new T.Mesh(new T.PlaneGeometry(76,96,8,1),new T.MeshStandardMaterial({
        color:0x93cce7,metalness:.32,roughness:.1,transparent:true,depthWrite:false,opacity:.18,envMapIntensity:1.7
      }));
      const q=door.geometry.attributes.position;
      for(let i=0;i<q.count;i++)q.setZ(i,2.7*(1-(q.getX(i)/38)**2));
      door.geometry.computeVertexNormals();door.position.set(0,110,38);g.add(door);
      for(const x of [-40,40]){
        box(g,x,109,38,2,99,4,0x99afc3,'metal');
        for(const y of [77,143])box(g,x,y,39,4,8,3,iron,'metal');
      }
      addGlow(g,0,122,35,ice,128,.14);
      reflect(g.position.x,110,g.position.z+30,73,68,10,ice);
    }
    function prize(g){
      // Brass display case. Each object and the lid reflect the hall lights.
      box(g,0,44,0,200,86,76,0x83102c,'shell',6);
      box(g,0,85,0,206,10,79,gold,'metal',3);
      box(g,0,12,0,202,8,78,black);
      box(g,0,22,39,192,2,3,gold,'neon');
      for(let i=-6;i<=6;i++)box(g,i*14,52,38,3,52,3,0xac2041);
      box(g,0,51,40,148,38,5,gold,'metal',3);
      plaque(g,'景品交換所',0,51,43,143,33,'#ffe099','#361228');
      for(const s of [-1,1])for(const t of [-1,1])
        cyl(g,s*95,125,t*32,2,2,75,gold,'metal',0,8);
      box(g,0,161,0,203,6,73,gold,'metal',2);
      box(g,0,157,32,190,2,3,0xffdc93,'neon');
      const glass=new T.Mesh(new T.BoxGeometry(190,67,63),new T.MeshStandardMaterial({
        color:0xb7eaff,roughness:.12,transparent:true,opacity:.13,depthWrite:false
      }));
      glass.position.y=124;g.add(glass);
      const sphere=(x,y,z,r,c)=>part(g,new T.SphereGeometry(r,10,8),x,y,z,c,'seat');
      sphere(-62,105,1,16,0xd37036);
      sphere(-62,127,1,18,0xe9a261);
      sphere(-62,122,16,8,0xffdfae);
      sphere(-62,125,23,3,black);
      for(const s of [-1,1]){
        sphere(-62+s*14,140,0,7,0xd88342);
        sphere(-62+s*8,129,16,2.5,black);
        sphere(-62+s*11,96,11,7,0xf7bd74);
        box(g,s*3,110,2,5,38,40,gold,'metal');
        part(g,new T.TorusGeometry(8,2.4,6,12),s*9,136,2,rose,'seat');
      }
      box(g,0,108,2,39,34,36,0x107d9f,'shell',2);
      box(g,0,124,2,43,8,39,ice,'shell');
      box(g,0,110,2,7,39,41,gold,'metal');
      box(g,60,96,0,37,11,31,black);
      cyl(g,60,109,0,4,9,19,gold,'metal');
      cyl(g,60,129,0,20,7,27,gold,'metal');
      cyl(g,60,142,0,21,21,3,0xffc657,'metal');
      for(const s of [-1,1])part(g,new T.TorusGeometry(10,2.4,6,14),60+s*17,132,0,gold,'metal');
      addGlow(g,0,144,25,0xffc177,188,.17);
      reflect(g.position.x,114,g.position.z+38,180,38,4,gold);
    }
    function photoBooth(g){
      // A pleated textile enclosure with gaps between the two curtains.
      const cream=0xffeed3,berry=0xab125b;
      box(g,0,9,0,120,17,83,berry,'shell',5);
      box(g,0,98,-36,118,180,12,0x551947);
      for(const s of [-1,1]){
        box(g,s*53,104,0,13,174,83,0xff74a4,'shell',4);
        box(g,s*53,106,42,3,158,3,0xffd391,'neon');
        for(let i=0;i<6;i++){
          const f=cyl(g,s*(9+i*6.8),103,32+(i%2)*3,5.5,4.4,145-i%3*3,
            i%2?0xb52669:0xf75a8b,'seat',0,10);
          f.rotation.z=s*.038;
        }
      }
      box(g,0,193,0,125,37,88,cream,'shell',6);
      plaque(g,'プリクラ',0,193,45,106,29,'#fff1da','#912156');
      for(let i=-4;i<=4;i++)cyl(g,i*12,172,44,2.5,2.5,2,i%2?rose:gold,'neon',Math.PI/2,8);
      box(g,52,96,45,22,54,12,cream,'shell',4);
      box(g,52,103,52,17,24,3,black);
      cyl(g,52,105,55,6,6,4,ice,'metal',Math.PI/2);
      box(g,52,82,52,13,3,2,black);
      addGlow(g,0,175,45,rose,150,.24);
      reflect(g.position.x,136,g.position.z+32,107,56,8,rose);
    }
    // Flush, inlaid dance stage. A single instanced set of glass tiles
    // receives the moving lights. Its top stays below contact shadows (1.2).
    function dance(g){
      const deck=new T.Group();
      g.add(deck);
      box(deck,0,-1,0,294,2.5,236,black,'shell');
      for(const s of [-1,1]){
        box(deck,0,.33,s*116,292,.14,2,gold,'metal');
        box(deck,s*145,.33,0,2,.14,234,gold,'metal');
        box(deck,s*141,.34,0,1.3,.14,224,s<0?ice:rose,'neon');
        box(deck,0,.34,s*112,280,.14,1.3,s<0?ice:rose,'neon');
      }
      // The dance floor shares the projected light field with the stone.
      // One sample on the cover glass avoids a separate reflection pass.
      const lens=new T.MeshStandardMaterial({roughness:.24,metalness:.28});
      lens.onBeforeCompile=shader=>{
        shader.uniforms.hallMirror={value:reflection.texture};
        shader.uniforms.hallProjector={value:mirrorMatrix};
        shader.vertexShader='uniform mat4 hallProjector; varying vec4 hallUv; varying vec2 hallTile;\n'+
          shader.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            hallUv=hallProjector*modelMatrix*instanceMatrix*vec4(position,1.);
            hallTile=position.xz/26.5;`);
        shader.fragmentShader='uniform sampler2D hallMirror; varying vec4 hallUv; varying vec2 hallTile;\n'+
          shader.fragmentShader.replace('#include <opaque_fragment>',`
            float bevel=max(abs(hallTile.x),abs(hallTile.y));
            vec3 shine=textureLod(hallMirror,hallUv.xy/hallUv.w*.5+.5,1.6).rgb;
            outgoingLight+=shine*.136;
            outgoingLight*=1.-.45*smoothstep(.74,1.,bevel);
            outgoingLight+=.38*diffuseColor.rgb*(1.-smoothstep(.0,.105,abs(bevel-.82)));
            #include <opaque_fragment>`);
      };
      const tiles=new T.InstancedMesh(mould(53,1.4,53,.62),lens,20);
      const pose=new T.Matrix4(),inks=[],light=new T.Color();
      for(let i=0;i<20;i++){
        const x=i%5*56-112,z=Math.floor(i/5)*56-84;
        tiles.setMatrixAt(i,pose.makeTranslation(x,.05,z));
        inks.push(new T.Color([0x00bddd,0x366ce2,0xf6ae29,0xe2389e,0xff4169][i%5]));
        // Directional arrows cut from rim-lit inlay.
        const angle=i%5<2?-Math.PI/2:i%5>2?Math.PI/2:0;
        for(const side of [-1,1]){
          for(const j of [0,1]){
            const dx=side*7,dz=j*10-6;
            const line=box(deck,x+dx*Math.cos(angle)+dz*Math.sin(angle),.9,z+dz*Math.cos(angle)-dx*Math.sin(angle),
              21,.18,3,j?0x6f668f:0xccecff,j?'metal':'shell');
            line.rotation.y=angle-side*.68;
          }
        }
      }
      batch(deck);
      tiles.receiveShadow=true;g.add(tiles);
      g.userData.pulse=t=>{
        for(let i=0;i<20;i++){
          const wave=.5+.5*Math.cos(t*3.8+Math.floor(i/5)*1.55+Math.abs(i%5-2)*.58);
          tiles.setColorAt(i,light.copy(inks[i]).multiplyScalar(.22+.54*wave*wave));
        }
        tiles.instanceColor.needsUpdate=true;
      };
      g.userData.pulse(0);
    }
    // A pressed feather with a raised central rib. The profile is closed so
    // that its brass facets also catch light from behind the music gallery.
    function plume(g,x,y,z,dx,dy,bow,width,c,kind='metal'){
      const xyz=[],tints=[],index=[];
      const ink=new T.Color(c),detail=opts.economy?(width>5?6:4):(width>5?10:6);
      // A fine ridge and dark groove on either side. Keep these narrow so
      // both bevels remain distinct at the low mobile resolution.
      const profile=[[-1,0,.12],[-.87,.12,.43],[-.16,.48,.86],[0,.73,1.59],[.16,.43,.28],[.86,.11,.59],[1,0,.16],[0,-.31,.25]];
      if(opts.economy){profile.splice(1,1);profile.splice(4,1);}
      const stride=profile.length;
      for(let i=0;i<=detail;i++){
        const t=i/detail,swell=.002+Math.pow(Math.sin(Math.PI*t),.73);
        const slope=dy+bow*Math.PI*Math.cos(Math.PI*t),len=Math.hypot(dx,slope);
        const level=.68+.32*Math.sin(Math.PI*t)+.26*Math.cos(13*t);
        for(let k=0;k<profile.length;k++){
          const [u,v,shade]=profile[k],d=swell*width;
          xyz.push(t*dx-u*d*slope/len,dy*t+bow*Math.sin(Math.PI*t)+u*d*dx/len,d*v+4*swell*width/10);
          tints.push(ink.r*shade*level,ink.g*shade*level,ink.b*shade*level);
          const a=i*stride+k,b=i*stride+(k+1)%stride;
          if(i<detail)index.push(a,a+stride,b,b,a+stride,b+stride);
        }
      }
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(tints,3));
      geo.setIndex(index);geo.computeVertexNormals();
      return part(g,geo,x,y,z,c,kind);
    }
    // Curved folded leaves sharing a single geometry per planter. Two sides
    // are modelled separately since these vines overhang walkable aisles.
    function canopy(group,x,y,z,spread,fall,seed){
      const pos=[],colors=[],idx=[];
      const palette=[0x126d5a,0x287550,0x6ca739,0x329053,0x91c850].map(c=>new T.Color(c));
      const petal=new T.Color(0xff986c);
      function leaf(px,py,pz,angle,reach,rise,bend,w,c){
        const cs=Math.cos(angle),sn=Math.sin(angle);
        const slices=opts.economy ? (reach<15 ? 2 : 3) : 4;
        for(let i=0;i<=slices;i++){
          const t=i/slices,e=Math.sin(t*Math.PI);
          for(let j=0;j<4;j++){
            const side=[-1,0,1,0][j]*w*(.01+e),ridge=[0,.5,0,-.36][j]*w*e;
            pos.push(px+cs*reach*t+sn*side,py+rise*t+bend*e+ridge,pz+sn*reach*t-cs*side);
            const value=(.39+.97*t)*[.62,1.4,.81,.56][j];
            colors.push(c.r*value,c.g*value,c.b*value);
            if(i<slices){
              const a=pos.length/3-1,b=j===3?a-3:a+1;
              idx.push(a,a+4,b,b,a+4,b+4);
            }
          }
        }
      }
      if(fall){
        // Ferns spill over the *front* of each rim. Keep the foliage
        // clear of the cabinet next to it and root blossoms in the fan.
        for(let k=0;k<15;k++){
          const a=.28+2.58*k/14;
          leaf(0,0,0,a,spread*(.84+.14*Math.sin(k*3.3)),8+9*Math.cos(5*k+seed),12,8,palette[k%5]);
        }
        for(let k=-2;k<=2;k++){
          const t=k/2,px=21*t,pz=32-9*t*t,angle=Math.PI/2-.53*t;
          const drop=fall*(.72-.24*t*t+.1*Math.cos(seed+3*k));
          leaf(px,9,pz,angle,16,-drop,9,4.8,palette[(k+3)%5]);
          for(let j=0;j<4;j++){
            const q=(j+1)/5;
            leaf(px+Math.cos(angle)*16*q,9-drop*q+9*Math.sin(Math.PI*q),pz+Math.sin(angle)*16*q,
              angle+(j%2?1.03:-1.03),18-q*9,-13,4,5.7,palette[j+1]);
          }
        }
        for(let k=-1;k<=1;k++){
          const px=spread*k*.52,py=k===0?15:8,pz=spread*(k===0?.95:.78);
          for(let a=0;a<5;a++)leaf(px,py,pz,1.256*a,11,5,1.5,6,petal);
          part(group,new T.IcosahedronGeometry(4),x+px,y+py+5,z+pz,0xffdb81,'neon');
        }
      }else{
        for(let k=0;k<22;k++){
          const a=k*2.4+seed;
          leaf(0,0,0,a,spread*(.71+.27*Math.cos(a*5)),spread*(1.78-k*.051),spread*.41,spread*.23,palette[k%5]);
        }
      }
      const mesh=new T.BufferGeometry();
      mesh.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      mesh.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      mesh.setIndex(idx);mesh.computeVertexNormals();
      part(group,mesh,x,y,z,0xffffff,'seat');
    }
    function planter(g,i){
      cyl(g,0,17,0,21,15,32,0x17404e,'shell',0,12);
      cyl(g,0,3,0,17,17,5,gold,'metal',0,12);
      cyl(g,0,30,0,22,22,4,gold,'metal',0,12);
      canopy(g,0,32,0,42,0,i);
    }
    // Fluted glass, built from a turned section with opaque opal gradients.
    // The brass neck, diffuser and stepped finial share the wall batches.
    function pendant(p,x,y,z,drop,s){
      const brass=0xd8943b;
      cyl(p,x,y-drop/2,z,1.7,1.7,drop,brass,'metal',0,6);
      const at=y-drop;
      const profile=[[0,-35],[6,-32],[7,-28],[13,-24],[19,-12],[20,1],[16,16],[9,23],[0,24]];
      const glass=new T.LatheGeometry(profile.map(([u,v])=>new T.Vector2(s*u,s*v)),20);
      const pos=glass.attributes.position,rgb=[],c=new T.Color();
      for(let i=0;i<pos.count;i++){
        const a=Math.floor(i/profile.length),ridge=a%2;
        const y=pos.getY(i)/s;
        const shade=.36+.84*Math.exp(-((y/19)**2));
        pos.setX(i,pos.getX(i)*(1-.12*ridge));pos.setZ(i,pos.getZ(i)*(1-.12*ridge));
        c.setRGB(1,.28+.4*shade,.04+.3*shade*shade).multiplyScalar(shade*(1-.38*ridge));
        rgb.push(c.r,c.g,c.b);
      }
      glass.setAttribute('color',new T.Float32BufferAttribute(rgb,3));glass.computeVertexNormals();
      part(p,glass,x,at,z,0xffab54,'neon');
      for(const [dy,r,b,h] of [[26,6,14,9],[19,15,16,3],[-16,19,18,2],[-26,14,7,7],[-35,7,2,11]]){
        cyl(p,x,at+s*dy,z,r*s,b*s,h*s,brass,'metal',0,14);
      }
      for(let j=0;j<5;j++){
        const a=Math.PI*j/4;
        box(p,x+17.4*s*Math.cos(a),at+s,z+17.4*s*Math.sin(a),1.5*s,36*s,1.6*s,0x935827,'metal');
      }
    }
    // Backlit transom above the lettering. Fold each pane onto a curved
    // soffit so the brass dividers and the glass separate in a side view.
    function transom(p,h){
      const n=32,brass=0xe6ac58;
      function band(i,t){
        const u=i/n*2-1;
        return new T.Vector3((224+155*t)*u,h+31+78*t*(1-u*u*.99),15-23*t+8*t*t);
      }
      const xyz=[],rgb=[],idx=[];
      for(let j=0;j<n;j++){
        const base=xyz.length/3;
        const tint=new T.Color([0xd7892b,0x0b7c89,0x137381,0xffbd55][j%4]);
        for(let k=0;k<=4;k++){
          const t=k*.25;
          for(let i=0;i<2;i++){
            const pt=band(j+i,t);xyz.push(pt.x,pt.y,pt.z);
            const bright=(.13+.98*Math.sin(t*Math.PI))*(i?.84:1);
            rgb.push(tint.r*bright,tint.g*bright,tint.b*bright);
          }
          const a=base+k*2;
          if(k<4)idx.push(a,a+1,a+2,a+1,a+3,a+2);
        }
      }
      for(let j=0;j<=n;j++){
        const first=band(j,0),last=band(j,1);
        const v=last.clone().sub(first),o=first.lerp(last,.5);
        const rib=box(p,o.x,o.y,o.z+2,j%4?2.7:4.4,v.length(),6,brass,'metal');
        rib.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());
      }
      const wall=new T.BufferGeometry();
      wall.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
      wall.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
      wall.setIndex(idx);wall.computeVertexNormals();
      part(p,wall,0,0,0,0xffffff,'neon');
      const path=new T.CatmullRomCurve3(Array.from({length:n+1},(_,i)=>band(i,1)));
      for(const [dz,r,c,k] of [[0,10,0x462326,'shell'],[8,5,brass,'metal'],[12,2,0xffd178,'neon']]){
        part(p,new T.TubeGeometry(path,n,r,6,false),0,0,dz,c,k);
      }
      for(const side of [-1,1]){
        const x=side*232;
        // A folded brass sunburst, clear of the text and the glass pendants.
        const hub=side*313;
        for(let j=-4;j<=4;j++){
          const a=j*.34;
          plume(p,hub,h-20,49,Math.sin(a)*55,Math.cos(a)*45,0,j%2?3:5,j%2?0x0da59c:brass);
        }
        cyl(p,hub,h-20,54,13,15,6,brass,'metal',Math.PI/2,16);
        cyl(p,hub,h-20,58,9,10,4,0x154048,'shell',Math.PI/2,16);
        part(p,new T.OctahedronGeometry(7),hub,h-20,61,0xffca77,'neon');
        // Stepped brackets carry the light fittings out over the gap
        // between two machines. Keep the lettering and walkways clear.
        box(p,x,h+30,22,65,9,49,0x633627,'shell',2);
        box(p,x,h+25,23,60,2,46,brass,'metal');
        pendant(p,x,h+24,38,73,1.05);
        pendant(p,x+side*41,h+19,29,48,.58);
        addGlow(p,x,h-50,64,0xff9027,164,.42);
        for(let j=0;j<3;j++){
          const start=side*(268+j*14);
          plume(p,start,h+8,41,side*42,53-9*j,6,7,j===1?0x29d7c6:brass);
        }
      }
    }
    function musicSign(p,h){
      transom(p,h);
      // Dark baffle hides lettering in the row behind the music gallery.
      box(p,0,h-58,-10,397,46,16,0x0d2634,'shell',4);
      for(let j=-16;j<=16;j++)box(p,j*11,h-58,0,5,37,4,0x153945,'metal');
      box(p,0,h-77,3,396,3,6,0xc78243,'metal');
      for(const s of [-1,1]){
        // Raised fan of champagne gold, pale enamel and copper.
        for(let j=0;j<4;j++){
          const u=s*(110+j*4),v=h-11-j*5;
          plume(p,u,v,37+j*2,s*(78+8*j),58-j*19,-17+j*1.9,9.9-j*.84,[0xffc453,0xfff0bc,0x53d2be,0xf69b32][j]);
        }
        // The two suspension points support shallow cascading gardens.
        const ax=s*151;
        for(const e of [-1,1])cyl(p,ax+e*22,h-59,26,1.5,1.5,51,0xffb969,'metal',0,6);
        cyl(p,ax,h-88,26,32,21,20,0x0c4145,'shell',0,12);
        cyl(p,ax,h-79,26,33,33,5,0xffcb69,'metal',0,12);
        cyl(p,ax,h-98,26,23,23,4,gold,'metal',0,12);
        canopy(p,ax,h-79,26,40,88,1.2*s);
        box(p,0,h+s*43,22,386,5,9,gold,'metal',2);
        // Long trailing feathers frame the emblem below the lettering.
        for(let j=0;j<2;j++)plume(p,s*10,h-59-j*4,21,s*(98-15*j),9-6*j,-10,4.3-j*.3,j?0x47dcca:0xffc771);
        for(let j=0;j<3;j++)plume(p,s*(201+j*21),h-23,20,s*62,66-12*j,4,7-j,[0xffc778,0x50c8bb,0xffbd57][j]);
      }
      cyl(p,0,h-59,22,18,18,9,0x995726,'metal',Math.PI/2,24);
      cyl(p,0,h-59,28,15,15,5,0x14323c,'shell',Math.PI/2,24);
      for(let j=0;j<8;j++){
        const a=j*Math.PI/4;
        box(p,Math.sin(a)*10,h-59+Math.cos(a)*10,33,j%2?3:4,j%2?6:11,3,gold,'metal',0,0,-a);
      }
      part(p,new T.OctahedronGeometry(8),0,h-59,35,0x52ffff,'neon');
      addGlow(p,0,h-59,43,0xffcd7a,112,.45);
    }
    function architecture(){
      // Lit structural bays behind each row. Leave all navigable aisles clear.
      for(const c of opts.corners){
        if(['entrance','slot'].includes(c.key))continue;
        const p=new T.Group(),x=wx(c.x+c.w/2),z=wz(c.y+175);
        p.position.set(x,0,z);scene.add(p);
        const w=c.w-44, tint={board:gold,rhythm:rose,puzzle:ice,card:0xff3263,story:0x39e99a,action:0xff672d,praycraft:0xa7ee46}[c.key];
        const music=c.key==='rhythm';
        const h=music?308:282;
        for(let s of [-1,1]){
          const xx=s*(w/2-20);
          box(p,xx,h/2,0,31,h+30,32,iron,'metal');
          box(p,xx,h/2,17,8,h-5,3,tint,'neon');
          box(p,xx,36,1,42,72,40,black,'shell',4);
          for(let a=0;a<3;a++)box(p,xx,52-a*6,22,35,2,3,gold,'neon');
          reflect(x+xx,h/2,z,10,h,16,tint);
          if(!music)for(let j=0;j<3;j++){
            box(p,s*(w/2-95-j*30),h,16,14,32,6,tint,'neon',0,0,-s*.38);
          }
        }
        box(p,0,h,0,w,52,24,iron,'metal',6);
        box(p,0,h-27,13,w-24,4,4,tint,'neon');
        box(p,0,h+25,13,w-24,3,4,ice,'neon');
        reflect(x,h,z,w,10,10,tint);
        const label=canvasTex(1024,192,(ctx,W,H)=>{
          const enamel=ctx.createLinearGradient(0,0,0,H);
          enamel.addColorStop(0,music?'#103e4f':'#382145');
          enamel.addColorStop(.56,music?'#0e232d':'#16112d');enamel.addColorStop(1,'#080e26');
          ctx.fillStyle=enamel;ctx.fillRect(0,0,W,H);
          ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.shadowColor='#'+tint.toString(16).padStart(6,'0');ctx.shadowBlur=music?2:6;
          ctx.font=music?'italic 1000 128px sans-serif':'900 84px sans-serif';
          ctx.fillStyle=music?'#ffe5f0':'#fff6e5';
          if(music){
            const letters=ctx.createLinearGradient(0,0,W,0);
            letters.addColorStop(.508,'#fff6df');letters.addColorStop(.509,'#74feff');
            ctx.fillStyle='#a74724';ctx.fillText('PlayWeb',512,85,528);
            ctx.fillStyle=letters;ctx.fillText('PlayWeb',512,77,528);
          }else ctx.fillText(c.name,W/2,101,936);
          if(music){
            ctx.font='900 36px sans-serif';ctx.fillStyle='#8dffff';
            ctx.fillText('★    M U S I C    A R C A D E    ★',512,161);
          }
        });
        box(p,0,h,16,396,90,19,music?0x845326:0x626083,'metal',6);
        for(const side of [-1,1]){
          box(p,0,h+side*39,25,378,2,3,music?0xffcc75:side>0?tint:ice,'neon');
          if(!music)for(let n=0;n<4;n++){
            box(p,side*(208+n*20),h,22,9,45-n*8,7,n%2?tint:ice,'neon',1,0,side*.45);
          }
          addGlow(p,side*187,h,music?51:24,music?0xffbb4d:side>0?tint:ice,155,music?.26:.19);
        }
        festoon(p,h,w,tint);
        for(const side of [-1,1]){
          badge(p,side*(w/2-20),h+6,29,36,0xffbc25,side*.21);
          badge(p,side*164,h,55,music?22:17,0xffc52a,side*-.14);
        }
        if(music){
          gallery(p,h);musicSign(p,h);
          p.userData.hangingGarden=true;
        }
        plate(p,label,0,h,26,380,74);
        for(let j=0;j<18;j++){
          const xx=(j-8.5)*21;
          box(p,xx,h+41,24,7,4,5,j%2?tint:gold,'neon');
        }
        p.userData.trussWidth=w;batch(p);obstacles.push(p);
      }
      // Horizon seen over the north balustrade. Recessed windows, parapets,
      // sun blinds and separate rooflines give real parallax from the aisle.
      for(let i=-12;i<=12;i++){
        const x=i*285, h=350+165*Math.sin(7*i+5)+110*Math.cos(41*i);
        box(rig,x,h*.5,-1560,264,h,215,0x326388);
        box(rig,x,h-5,-1560,270,13,222,black);
        for(let j=0;j<8;j++)for(let k=0;k<5;k++){
          const y=h-32-j*36;
          if(y<190||Math.sin(i*234+j*21+k*402)<-.17)continue;
          box(rig,x+(k-2)*47,y,-1451,34,16,4,(i+j+k)%3?0x60372b:0x225888,'neon');
        }
      }
      // Ceiling ribs and light bars, alternating cool and warm strips.
      for(let z=-1360;z<=1440;z+=390){
        box(ceiling,0,504,z,5700,12,23,iron);
        for(let j=-7;j<=7;j++){
          box(ceiling,j*380,497,z,318,3,10,j%2?0x25778d:0x9d444e,'neon');
        }
      }
      batch(rig);batch(ceiling);
    }
    // Inlaid brass and cloisonné wind rose. The top stays below the
    // avatar's soft contact shade, even at the centre of the cabochon.
    function windRose(){
      const dais=new T.Group();
      scene.add(dais);dais.position.set(wx(opts.ox+1275),0,wz(1349));
      cyl(dais,0,.1,0,82,82,.1,0x082535,'shell',0,64);
      cyl(dais,0,.25,0,62,62,.1,0x013146,'shell',0,64);
      for(const [r,d,c] of [[80,2,gold],[76,.9,0xffda88],[65,1.4,gold],[62,1,0xffdc91],[35,.6,0xffbe58],[14,1.7,gold]]){
        // The lower half of each band is embedded in the floor. Bake its
        // exposed bevel directly on the economy mesh.
        let geo;
        if(opts.economy){
          const segments=r>40 ? 48 : 28;
          geo=new T.RingGeometry(r-d,r+d,segments,2);
          const pos=geo.attributes.position;
          for(let i=segments+1;i<2*(segments+1);i++)pos.setZ(i,d);
          geo.computeVertexNormals();
        }else geo=new T.TorusGeometry(r,d,4,56);
        const rim=part(dais,geo,0,.58,0,c,'metal',-Math.PI/2);
        rim.scale.z=.14;
      }
      for(let j=0;j<48;j++){
        const a=j*Math.PI/24;
        box(dais,Math.cos(a)*70,.58,Math.sin(a)*70,j%6?5:8,.45,j%6?1.8:4,j%6?0xc88b39:ice,j%6?'metal':'neon').rotation.y=-a;
      }
      for(let j=0;j<8;j++){
        const a=j*Math.PI/4;
        const b=plume(dais,0,.36,0,j%2?43:61,0,0,j%2?4.6:7.6,j%2?0xc27618:0xffbe4a);
        b.rotation.set(-Math.PI/2,0,a);
        b.scale.z=.049;
        const c=plume(dais,0,.35,0,54,0,2.8,3.6,0x078a96);
        c.rotation.set(-Math.PI/2,0,a+Math.PI/8);c.scale.z=.058;
      }
      // Champlevé sectors with a hand-cut bevel. Keep the brass hands on
      // top and avoid coplanar overlap with the enamel backing.
      const cells=[],facets=[],indices=[];
      for(let j=0;j<16;j++){
        const a=j*Math.PI/8;
        const seed=cells.length/3;
        for(const [r,theta,k] of [[18,0,.54],[45,-.11,.75],[60,0,.48],[45,.11,.31],[44,0,1]]){
          cells.push(r*Math.cos(a+theta),k*.07+.319,r*Math.sin(a+theta));
          const ink=new T.Color(j%2?0x1b707d:0x316180).multiplyScalar(k);
          facets.push(ink.r,ink.g,ink.b);
        }
        for(let i=0;i<4;i++)indices.push(seed+i,seed+4,seed+(i+1)%4);
      }
      const enamel=new T.BufferGeometry();
      enamel.setAttribute('position',new T.Float32BufferAttribute(cells,3));
      enamel.setAttribute('color',new T.Float32BufferAttribute(facets,3));
      enamel.setIndex(indices);enamel.computeVertexNormals();
      part(dais,enamel,0,0,0,0x114348,'metal');
      const jewel=part(dais,new T.IcosahedronGeometry(11,1),0,.56,0,0x06a4ab,'shell');
      jewel.scale.y=.05;
      batch(dais);
    }
    function floor(){
      // Diffuse light pools and ambient occlusion are static. Reflected LEDs
      // are reprojected as the camera moves, with roughness varying by tile.
      const atlas=canvasTex(3072,1440,(ctx,w,h)=>{
        ctx.scale(w/opts.world.w,h/opts.world.h);
        ctx.fillStyle='#257782';ctx.fillRect(0,0,opts.world.w,opts.world.h);
        ctx.fillStyle='#301528';ctx.fillRect(0,0,opts.ox,opts.world.h);
        function pool(x,y,w,h,color,alpha){
          ctx.save();ctx.translate(x,y);ctx.scale(w,h);
          const gr=ctx.createRadialGradient(0,0,.05,0,0,1);
          gr.addColorStop(0,color);gr.addColorStop(1,color+'00');
          ctx.globalAlpha=alpha;ctx.fillStyle=gr;ctx.fillRect(-1,-1,2,2);ctx.restore();
        }
        for(const c of opts.corners){
          if(c.key==='entrance')continue;
          ctx.fillStyle=c.color+'88';
          ctx.beginPath();ctx.roundRect(c.x,c.y,c.w,c.h,35);ctx.fill();
          ctx.lineWidth=4;ctx.strokeStyle='#ffe59c';
          ctx.beginPath();ctx.roundRect(c.x,c.y,c.w,c.h,35);ctx.stroke();
          ctx.strokeStyle=c.color+'77';ctx.lineWidth=1.5;
          ctx.beginPath();ctx.roundRect(c.x+9,c.y+9,c.w-18,c.h-18,30);ctx.stroke();
        }
        for(const m of opts.machines.concat(opts.slotUnits||[])){
          if(m.id==='slot')continue;
          const c=(m.grad||'').match(/#[a-f\d]{6}/i)?.[0]||'#ff6030';
          if(m.corner==='rhythm')pool(m.x,m.y-46,170,180,'#f69f47',.23);
          pool(m.x,m.y+82,187,278,c,.34);
          pool(m.x-15,m.y,148,86,'#000002',.97);
          // Counter spill and contact shade under the chair and kickplate.
          pool(m.x,m.y+58,112,35,c,.28);
          pool(m.x,m.y+45,99,24,'#03020a',.99);
          pool(m.x,m.y+99,47,34,'#020418',.91);
          pool(m.x,m.y+98,31,28,'#000002',.98);
        }
        // Low bounced light and static occlusion out to the edge of each
        // fixture. Shape the footprint in floor coordinates, independently
        // of the camera-projected mirror.
        const d=opts.decor;
        for(const [obj,tint,width] of [[d.jukebox,'#ff1e74',53],[d.vending,'#09dfff',47],[d.omikuji,'#ff6221',72]]){
          if(!obj)continue;
          const {x,y}=obj;
          pool(x,y+53,width*2.3,141,tint,.37);
          for(let s of [-1,1])pool(x+s*(width-7),y+45,14,110,tint,.51);
          pool(x,y+19,width*1.7,68,'#00000b',1);
          pool(x,y+27,width*1.32,31,'#000007',.96);
        }
        const middle=opts.ox+1275;
        pool(middle,1349,198,200,'#feb04e',.31);
        pool(middle,1349,116,116,'#000006',1);
        // Keep the wayfinding chevrons out of the central inlay.
        for(let side of [-1,1]){
          const x=middle+side*145;
          pool(x,1260,140,450,side>0?'#ff185f':'#088eff',.21);
          ctx.fillStyle=side>0?'#f46e9d':'#65ccef';
          ctx.fillRect(x,1150,3,1320);
          for(let j=0;j<80;j++)ctx.fillRect(x+side*10,1150+j*17,5,8);
        }
        for(let y=1200;y<2380;y+=300){
          ctx.strokeStyle='#adcee5a0';ctx.lineWidth=4;
          for(let k=0;k<3;k++){
            ctx.beginPath();ctx.moveTo(middle-26,y+k*14);ctx.lineTo(middle,y+k*14-10);
            ctx.lineTo(middle+26,y+k*14);ctx.stroke();
          }
        }
        ctx.font='bold 26px sans-serif';ctx.textAlign='center';ctx.fillStyle='#ffcc78';
        for(let x=1450;x<2250;x+=320)ctx.fillText('◀   SLOT',x,1244);
      });
      // Poly Haven Granite Tile, CC0. The scan uses five equal tiles per side.
      // Defer replacing the neutral sample until the local texture is ready.
      const surface={value:null},ready={value:0};
      new T.TextureLoader().load('lib/granite_tile_diff_1k.jpg',tex=>{
        tex.wrapS=tex.wrapT=T.RepeatWrapping;
        tex.colorSpace=T.SRGBColorSpace;
        tex.anisotropy=opts.economy?1:2;
        surface.value=tex;ready.value=1;
      });
      const ground=new T.ShaderMaterial({
        uniforms:{stone:surface,ready,alb:{value:atlas},mirror:{value:reflection.texture},projector:{value:mirrorMatrix}},
        vertexShader:`
          varying vec3 world;
          varying vec2 tex;
          varying vec4 mv;
          uniform mat4 projector;
          void main(){
            tex=uv;
            vec4 p=modelMatrix*vec4(position,1.);
            world=p.xyz; mv=projector*p;
            gl_Position=projectionMatrix*viewMatrix*p;
          }`,
        fragmentShader:`
          varying vec3 world;
          varying vec2 tex;
          varying vec4 mv;
          ${hallLight}
          uniform sampler2D alb,mirror,stone;
          uniform float ready;
          float hash(vec2 p){
            vec3 v=fract(p.xyx*.1031);
            v+=dot(v,v.yzx+33.33);
            return fract((v.x+v.y)*v.z);
          }
          void main(){
            vec2 coord=world.xz/86.;
            float tile=hash(floor(coord));
            vec2 dist=abs(fract(coord+.5)-.5);
            float edge=min(dist.x,dist.y);
            float d=max(fwidth(edge),.002);
            float seam=smoothstep(.004,.009+d,edge);
            vec2 v=mv.xy/mv.w*.5+.5;
            vec3 scan=texture2D(stone,coord*.2).rgb;
            float grain=mix(.72,clamp((scan.r+scan.g+scan.b)*4.7,.09,2.30),ready);
            float polish=clamp(.55+grain*.59-tile*.32,.34,1.);
            // Both reflections use the same microrelief. Filter out sparse
            // sparkles with derivatives before perturbing screen-space UVs.
            vec2 bump=clamp(vec2(dFdx(grain),dFdy(grain)),vec2(-.28),vec2(.28));
            v+=bump*.002;
            // A single filtered sample suffices for the smaller reflection target.
            ${opts.economy?'vec3 r=textureLod(mirror,v,2.48-polish*1.56).rgb;':`
            vec3 r=textureLod(mirror,v,2.05-polish*1.65).rgb;
            r=mix(r,textureLod(mirror,v,3.6).rgb,.31);`}
            float fres=1.-normalize(cameraPosition-world).y;
            vec3 albedo=texture2D(alb,tex).rgb;
            // Glazed checker tiles. Preserve painted guides and the baked contact
            // masks, including at cabinet feet. The slot wing keeps its burgundy.
            float checker=mod(dot(floor(coord),vec2(1.)),2.);
            float daylight=step(-1360.,world.x);
            float lightness=clamp(dot(albedo,vec3(.2,.65,.15))*6.,0.,1.);
            vec3 glaze=mix(albedo,vec3(.56,.80,.75)*lightness,.46*checker*daylight);
            vec3 c=glaze*(.68+tile*.065+.24*grain);
            vec3 view=normalize(cameraPosition-world);
            vec3 ray=reflect(-view,normalize(vec3(bump.x*.04,1.,bump.y*.04)));
            float granite=clamp(dot(albedo,vec3(.25,.6,.15))*104.,.1,1.);
            float contact=granite*smoothstep(.002,.03,edge);
            vec3 strips=coves(world,ray,.45);
            float fleck=speckle(floor(world.xz*1.8));
            vec3 mirrored=mix(vec3(dot(r,vec3(.22,.69,.09))),r,.8);
            c+=mirrored*(.084+.32*fres*fres)*polish*granite;
            c+=strips*(.108+.12*fres)*polish*contact;
            c*=1.+fleck*.095;
            c*=.6+.46*granite;
            c*=.72+.28*seam;
            c+=.011*(1.-smoothstep(.0,d,abs(edge-.014)));
            c+=vec3(.033,.029,.037)*(1.-smoothstep(.0,.009+d,abs(edge-.026)))
              *smoothstep(.72,1.,fract(coord.y));
            gl_FragColor=vec4(c,1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`
      });
      const plane=new T.Mesh(new T.PlaneGeometry(opts.world.w,opts.world.h),ground);
      // Submit the opaque floor after cabinets and actors. Early depth
      // rejection avoids sampling the stone and mirror below their pixels.
      plane.renderOrder=4;
      plane.rotation.x=-Math.PI/2;scene.add(plane);
    }
    function lighting(){
      scene.background=new T.Color(0x6dc6de);
      scene.environment=PWStage.environment(T,'arcade');
      scene.environmentIntensity=.88;
      scene.fog=new T.FogExp2(0x7fb3cd,.00043);
      scene.add(new T.HemisphereLight(0xfff6ec,0xcdb5a2,1.05));
      const key=new T.DirectionalLight(0xffebb9,2.97);
      key.position.set(-420,880,420);
      key.shadow.mapSize.set(1024,1024);
      Object.assign(key.shadow.camera,{left:-790,right:790,top:790,bottom:-790,near:12,far:2450});
      key.shadow.camera.updateProjectionMatrix();
      key.shadow.bias=-.0004;key.shadow.normalBias=1.7;
      key.castShadow=true;
      scene.add(key,key.target);
      const shade=new T.Mesh(new T.PlaneGeometry(1400,1400),
        new T.ShadowMaterial({opacity:.46,depthWrite:false}));
      shade.receiveShadow=true;shade.rotation.x=-Math.PI/2;scene.add(shade);
      const fill=new T.DirectionalLight(0x75ceff,1.67);
      fill.position.set(3,2,-3);scene.add(fill);
      const lamps=[ice,rose].map(c=>new T.PointLight(c,49000,564,2));
      scene.add(...lamps);
      renderer.shadowMap.enabled=!opts.economy;
      renderer.shadowMap.type=T.PCFShadowMap;
      renderer.shadowMap.autoUpdate=false;
      const pipeline=PWRender(renderer,opts.economy);
      let sx,sz,prev='',mirrorDraws=0,mirrorTime=-Infinity;
      const dressing=document.getElementById('dressPop');
      return function draw(camera,focus,me,dt){
        // The deliberate cap behind the fitting room is not a performance sample.
        if(dressing?.classList.contains('open'))pipeline.reset();
        const x=wx(me.x),z=wz(me.y);
        const nx=Math.round(x/450)*450,nz=Math.round(z/450)*450;
        if(sx!==nx||sz!==nz){
          sx=nx;sz=nz;
          shade.position.set(nx,.32,nz);
          key.target.position.set(nx,0,nz);key.position.set(nx-420,880,nz+420);
          renderer.shadowMap.needsUpdate=true;
        }
        shade.visible=renderer.shadowMap.enabled;
        lamps[0].position.set(x-152,138,z-78);
        lamps[1].position.set(x+170,164,z+46);
        const pos=camera.position;
        // During the view switch the camera looks below the ceiling before
        // it crosses it. Hide the beams then, while outside the frustum.
        ceiling.visible=pos.y<395;
        const signature=[pos.x,pos.y,pos.z,focus.z,camera.fov,camera.aspect*100].map(Math.round).join(',');
        mirrorDraws=0;
        if(prev!==signature&&performance.now()-mirrorTime>=(opts.economy?95:32)){
          mirrorTime=performance.now();
          prev=signature;
          mirrorCamera.copy(camera);
          mirrorCamera.position.y=-pos.y;
          mirrorCamera.up.set(0,-1,0);
          target.copy(focus);target.y*=-1;
          mirrorCamera.lookAt(target);mirrorCamera.updateMatrixWorld();
          mirrorMatrix.multiplyMatrices(mirrorCamera.projectionMatrix,mirrorCamera.matrixWorldInverse);
          renderer.info.reset();
          renderer.setRenderTarget(reflection);
          renderer.render(mirrorScene,mirrorCamera);
          renderer.setRenderTarget(null);
          mirrorDraws=renderer.info.render.calls;
        }
        // Only swap for this render. Animated lamps and hit testing always
        // see the real materials, even when a fade pauses at a partial value.
        try{
          fadeForeground(camera,me,dt);
          syncMarks();
          pipeline.render(scene,camera);
        }finally{
          for(const b of fading)for(const p of b.parts)p.o.material=p.base;
          fading.length=0;
        }
        pipeline.stats.calls+=mirrorDraws;
      };
    }
    // Two draws for the entire floor, independent of the cabinet count.
    // Alpha remains per cabinet, including during a partial fade.
    const marks=[], layers=[];
    function floorMarks(group,shadow,pool){marks.push({group,shadow,pool})}
    function joinMarks(key){
      if(!marks.length)return;
      const geos=[];
      for(const mark of marks){
        const plane=mark[key],material=plane.material;
        mark.group.updateMatrix();plane.updateMatrix();
        const geo=plane.geometry;
        geo.applyMatrix4(plane.matrix).applyMatrix4(mark.group.matrix);
        const rgba=new T.BufferAttribute(new Float32Array(4*4),4);
        const c=material.color;
        for(let i=0;i<4;i++)rgba.setXYZW(i,c.r,c.g,c.b,material.opacity);
        geo.setAttribute('color',rgba);
        geos.push(geo);
      }
      const material=marks[0][key].material.clone();
      material.vertexColors=true;material.color.set(0xffffff);material.opacity=1;
      const mesh=new T.Mesh(mergeGeometries(geos),material);
      mesh.renderOrder=marks[0][key].renderOrder;
      const colors=mesh.geometry.attributes.color;
      colors.setUsage(T.DynamicDrawUsage);
      layers.push({colors,key});
      scene.add(mesh);
    }
    function syncMarks(){
      let changed=false;
      for(let i=0;i<marks.length;i++){
        const mark=marks[i],a=mark.group.userData.fade??1;
        if(mark.alpha===a)continue;
        mark.alpha=a;changed=true;
        for(const {key,colors} of layers){
          const opacity=a*mark[key].material.opacity;
          for(let j=4*i;j<4*i+4;j++)colors.setW(j,opacity);
        }
      }
      if(changed)for(const {colors} of layers)colors.needsUpdate=true;
    }
    const blockers=[], fading=[];
    function smooth(t){
      t=Math.min(1,Math.max(0,t));
      return t*t*(3-2*t);
    }
    // Never change a shared cabinet finish or the shared monitor atlas.
    // Allocate one set of fading materials only when the object first overlaps.
    function fadeParts(group){
      const parts=[];
      group.traverse(o=>{
        if(!o.material)return;
        const base=o.material, src=[].concat(base);
        const faded=src.map(m=>{
          const f=m.clone();
          f.transparent=true;f.depthWrite=false;
          f.onBeforeCompile=m.onBeforeCompile;
          // Preserve animation of status lamps and marquee colours.
          if(m.color)f.color=m.color;
          if(m.emissive)f.emissive=m.emissive;
          return f;
        });
        parts.push({o,base,src,faded,material:Array.isArray(base)?faded:faded[0]});
      });
      return parts;
    }
    function applyFade(b,a){
      const g=b.group;
      g.userData.fade=a;
      g.visible=a>0;
      if(!a||a===1)return;
      if(!b.parts)b.parts=fadeParts(g);
      fading.push(b);
      for(const p of b.parts){
        p.o.material=p.material;
        // A translucent stand otherwise stacks its roof, bulbs and back
        // wall over the same pixel. Suppress those layers together.
        const fade=g.userData.stand?a*a:a;
        for(let i=0;i<p.faded.length;i++)p.faded[i].opacity=p.src[i].opacity*fade;
      }
    }
    function fadeForeground(camera,me,elapsed){
      const x=wx(me.x),z=wz(me.y),eye=camera.position;
      const span=Math.max(1,eye.z-z);
      const dt=Math.max(.001,Math.min(.065,elapsed||1/60));
      for(const b of blockers){
        const dz=b.z-z;
        // In overhead view the tips hang between the eye and the head
        // *before* the player's centre crosses the truss. Fade from the
        // actual outer edge. In walking view those same tips are above us.
        const overhang=b.group.userData.hangingGarden?b.front*smooth((eye.y-300)/150):0;
        let covered=0;
        if(dz+overhang>0 && dz<span+b.front+65){
          // Intersect the sight line to the player's body with the near face.
          const t=Math.max(0,Math.min(1,(dz-b.front)/span));
          const side=Math.abs(b.x-(x+(eye.x-x)*t))-b.w;
          const y=24+(eye.y-24)*t;
          const across=1-smooth((side-17)/76);
          const above=1-smooth((y-b.h+4)/68);
          const ahead=smooth((dz+overhang-2)/Math.max(44,Math.min(b.front+4,68)));
          const below=smooth((116+(eye.y-116)*t-b.bottom+32)/46);
          const inView=1-smooth((dz-span-b.front)/65);
          covered=ahead*across*above*below*inView;
        }
        // Spatial feathering plus a time-based easing prevents popping while
        // strafing and avoids a sudden return as the player turns around.
        const wanted=(1-covered)*(1-covered*.82);
        const k=1-Math.exp(-dt*(wanted<b.a?18:12));
        b.a+=(wanted-b.a)*k;
        if(b.a<.006)b.a=0;
        if(b.a>.994)b.a=1;
        applyFade(b,b.a);
      }
    }
    function setup(cabs){
      architecture();floor();windRose();
      for(const cab of Object.values(cabs)){
        if(!cab.slotUnit)continue;
        const g=cab.group;
        obstacles.push(g);
        reflect(g.position.x,105,g.position.z,86,36,80,gold);
        for(let i of [-1,1])box(g,48*i,90,40,3,178,5,gold,'neon');
        batch(g,true,[cab.lamp]);
      }
      joinMarks('shadow');joinMarks('pool');
      // A reflection of a distant monitor should not shine through a
      // nearer stand. Keep the blockers in the shared reflection mesh.
      for(const s of opts.decor.fun||[]){
        reflect(wx(s.x),44,wz(s.y),150,88,85,0x070517);
        reflect(wx(s.x),93,wz(s.y),160,4,96,0x533b27);
      }
      batch(mirrors);
      for(const [sheet,pass] of reflectedDisplays){
        const geometry=mergeGeometries(pass.geometry);
        mirrors.add(new T.Mesh(geometry,sheet));
      }
      reflectedDisplays.clear();
      constructing=false;
      moulds.clear();
      for(const g of obstacles){
        // Ignore flat glows, floor markers and name labels in the footprint.
        const bounds=new T.Box3();
        for(const o of g.children){
          if(!o.isMesh||o.material.transparent)continue;
          if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
          o.updateMatrix();
          bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrix));
        }
        if(bounds.isEmpty()||bounds.max.y<80)continue;
        blockers.push({group:g,a:1,x:g.position.x,z:g.position.z,h:bounds.max.y,bottom:bounds.min.y,
          w:Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x)),
          front:Math.max(Math.abs(bounds.min.z),Math.abs(bounds.max.z))});
      }
      return lighting();
    }
    return {cabinet,dance,planter,plume,seat,setup,batch,floorMarks,obstacles,part,box,cyl,stand,jukebox,shrine,vending,prize,rowEnd,photoBooth};
  };
})();
