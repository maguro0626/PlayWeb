// Deform the same sheet through pouring, cooking, checking the underside,
// turning and folding. The two sets of heat values travel with the sheet.
window.CrepePan=(()=>{
 const {N,K,X,Y,noise,dist,sites,wet,position,bubble,ml}=CrepeIron;
 const {sin,cos,min,max,abs,hypot,PI,atan2}=Math,{clamp,tau,canvas,disk}=CrepeArt;
 const mix=(a,b,f)=>a+(b-a)*f;
 const shades=[0xffda87,0x9b5535,0xb2ce58];
 const color=/* glsl */`
   varying vec4 state;
   varying vec2 coord;
   varying vec2 detail;
   uniform sampler2D pattern;
   uniform vec3 dough;
   uniform float flavour;
   uniform bool invert;
   uniform float raw;
   vec3 tint(){
     float h=state.x;
     vec2 q=coord;
     bool faceA=gl_FrontFacing==invert;
     if(!faceA)q=vec2(1.-q.x,1.-q.y);
     vec3 pores=texture2D(pattern,q).rgb;
     float fine=texture2D(pattern,q*.5+.18).g;
     float r=length(coord*2.-1.);
     float paperEdge=.957+.005*sin(67.*q.x+9.*q.y)+.004*sin(103.*q.y+14.*q.x)-r;
     float boundary=min((detail.x-.43)*.056,paperEdge)+(.43-fine)*.005;
     if(boundary<0.)discard;
     float toast=faceA?state.y:state.z;
     float through=faceA?state.z:state.y;
     float heat=toast+through*(toast<.03?.42:.093)*(1.1-.16*smoothstep(.4,2.5,h));
     float crust=(1.-smoothstep(.125,.65,h))*.36+smoothstep(.82,.975,r)*.23+
       .42*(1.-smoothstep(0.,.02,boundary));
     float poresDark=1.-pores.g;
     float dry=smoothstep(.02,.42,heat+through*.4+crust*.2);
     float amber=smoothstep(.025,.74,heat+.105*poresDark+crust*.23);
     float highlights=state.w*.19;
     float comb=detail.y;
     vec3 base=dough*(.69+min(h,3.)*.088);
     base*=1.+.19*(comb-.38)+.08*(pores.g-.5);
     base+=.46*pow(max(comb,0.),5.)*(1.-dry);
     base+=.27*exp(-abs(boundary-.008)*297.);
     base*=1.-.38*exp(-boundary*512.);
     vec3 crumb=mix(dough,pores*vec3(1.,.91,.83),flavour);
     vec3 food=mix(base,crumb,amber);
     food*=1.-crust*dry*.72;
     food*=1.+(.35+highlights)*(fine-.46)*dry;
     float burn=smoothstep(.68,1.23,heat+crust*.24+(.44-pores.g)*.19);
     food=mix(food,vec3(.093,.023,.005)*(.27+fine),burn);
     // Slightly translucent, glossy wet edge. It dries from outside in.
     float lace=1.-smoothstep(.147,.49,h);
     return mix(food,vec3(.49,.215,.064),lace*.36*dry)+
       (1.-dry)*vec3(.05,.055,.07)*(fine-.43)+raw*highlights*.19;
   }
 `;
 const varying='attribute vec4 film; attribute vec2 flow; varying vec4 state; varying vec2 coord; varying vec2 detail;\n';
 function three({T,moving,breadTex,mesh,group,mat,glossy,ball,ring,cylinder,metal,brass,shadow,spatula}){
   const geo=new T.PlaneGeometry(2,2,N-1,N-1),v=geo.attributes.position;
   const data=new T.BufferAttribute(new Float32Array(K*4),4);
   geo.setAttribute('film',data);
   const flow=new T.BufferAttribute(new Float32Array(K*2),2),mask=new Float32Array(K);
   geo.setAttribute('flow',flow);
   const uniforms={dough:{value:new T.Color()},pattern:{value:breadTex},flavour:{value:1},invert:{value:false},raw:{value:0}};
   const hot=new T.ShaderMaterial({
     side:T.DoubleSide,uniforms,
     vertexShader:varying+`
       varying vec3 norm;
       void main(){
         state=film;coord=uv;detail=flow;norm=normalMatrix*normal;
         gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
       }`,
     fragmentShader:color+`
       varying vec3 norm;
       void main(){
         vec3 n=normalize(norm)*(gl_FrontFacing?1.:-1.);
         vec3 food=tint();
         float cooked=smoothstep(.03,.58,state.y+state.z);
         float grain=texture2D(pattern,coord).g;
         vec3 key=normalize(vec3(-.4,.55,.74));
         vec3 halfSun=normalize(key+vec3(0.,0.,1.));
         float diffuse=max(0.,dot(key,n));
         vec3 light=vec3(.44,.40,.37)+vec3(.92,.88,.79)*diffuse;
         vec3 reflection=vec3(.8,.85,1.)*pow(max(dot(n,halfSun),0.),34.);
         float gloss=(1.-cooked)*.33+cooked*.036;
         vec3 result=food*light+reflection*gloss*(.84+.32*grain);
         gl_FragColor=vec4(result,1.);
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
       }`
   });
   // On constrained GPUs calculate the two sets of local cooking weights
   // per vertex. Only a single sample of the crumb texture is needed per pixel.
   const light=new T.ShaderMaterial({
     side:T.DoubleSide,uniforms,
     vertexShader:`
       attribute vec4 film;
       attribute vec2 flow;
       varying vec2 coord;
       varying vec4 surface;
       varying vec2 browning;
       varying vec2 toast;
       vec2 cook(float own,float other,float crust){
         float heat=own+other*(own<.03?.42:.093)*(1.1-.16*smoothstep(.4,2.5,film.x));
         return vec2(smoothstep(.025,.74,heat+.065+crust*.23),smoothstep(.68,1.23,heat+crust*.24));
       }
       void main(){
         float r=length(position.xy);
         float crust=(1.-smoothstep(.125,.65,film.x))*.36+smoothstep(.82,.975,r)*.23;
         float edge=.958-r+.005*sin(67.*uv.x+9.*uv.y)+.004*sin(103.*uv.y+14.*uv.x);
         surface.x=min((flow.x-.43)*.056,edge);
         float dry=smoothstep(.02,.58,film.y+film.z);
         surface.y=(.69+min(film.x,3.)*.088)*(.93+.19*flow.y);
         surface.z=(1.-dry)*(.27*pow(flow.y,5.)+film.w*.032);
         vec3 n=normalize(normalMatrix*normal);
         float diffuse=abs(dot(n,normalize(vec3(-.4,.55,.74))));
         surface.w=(.45+.88*diffuse)*(1.-crust*dry*.72);
         browning=cook(film.y,film.z,crust);
         toast=cook(film.z,film.y,crust);
         coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
       }`,
     fragmentShader:`
       varying vec2 coord;
       varying vec4 surface;
       varying vec2 browning;
       varying vec2 toast;
       uniform vec3 dough;
       uniform sampler2D pattern;
       uniform float flavour;
       uniform bool invert;
       void main(){
         if(surface.x<0.)discard;
         bool a=gl_FrontFacing==invert;
         vec3 pores=texture2D(pattern,a?coord:1.-coord).rgb;
         vec2 weights=a?browning:toast;
         vec3 food=mix(dough*surface.y+surface.z,pores*vec3(1.,.91,.83),flavour*weights.x);
         food=mix(food,vec3(.07,.019,.003),weights.y)*surface.w;
         food+=.19*max(0.,1.-abs(surface.x-.008)*140.);
         gl_FragColor=vec4(food,1.);
         #include <tonemapping_fragment>
         #include <colorspace_fragment>
       }`
   });
   const cooked=mat('white',{map:breadTex,bumpMap:breadTex,bumpScale:.0045,side:T.DoubleSide,roughness:.68});
   cooked.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,uniforms);
     shader.vertexShader=varying+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstate=film;coord=uv;detail=flow;');
     shader.fragmentShader=color+shader.fragmentShader.replace('#include <map_fragment>','diffuseColor.rgb *= tint();')
   };
   const sheet=mesh(moving,geo,hot,0,0,0,false);
   sheet.frustumCulled=false;
   const foam=group(moving),dotGeo=new T.SphereGeometry(1,8,5);
   const domes=new T.InstancedMesh(dotGeo,new T.MeshPhongMaterial({color:'#ffeab9',specular:'#feefbd',shininess:48}),160);
   const specular=domes.material;
   const pearl=new T.MeshBasicMaterial({vertexColors:true});
   const bright=[],n=dotGeo.attributes.normal;
   for(let j=0;j<n.count;j++){
     const x=n.getX(j),y=n.getY(j),z=n.getZ(j);
     const l=.55+.55*max(0,-.55*x+.55*y+.69*z)+.7*max(0,-.28*x+.23*y+.93*z)**18;
     bright.push(l,l,l)
   }
   dotGeo.setAttribute('color',new T.Float32BufferAttribute(bright,3));
   domes.setColorAt(0,new T.Color(0xffffff));
   const pores=new T.InstancedMesh(new T.TorusGeometry(.86,.14,3,8),new T.MeshBasicMaterial({color:'#bb752e'}),160);
   foam.add(domes,pores);domes.frustumCulled=pores.frustumCulled=false;
   const d=new T.Object3D(),shade=new T.Color(),amber=new T.Color(0xbc6113);
   const block=group(moving),butter=glossy('#ffe384',{roughness:.32});
   const cube=mesh(block,new T.BoxGeometry(.19,.16,.094),butter,0,0,.058);
   cube.rotation.z=.18;
   const knob=ball(block,.125,butter,0,0,.017,.88,.11);
   const oilMap=canvas(512),oilTex=new T.CanvasTexture(oilMap.canvas),smear=canvas(N),fat=smear.createImageData(N,N);
   oilTex.colorSpace=T.SRGBColorSpace;
   const oil=mesh(moving,new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:oilTex}),0,0,.0006,false);
   let lastOil=-1,lastPan=null;
   function butterLayer(s){
     const p=s.pan;
     block.visible=!!p&&p.butter&&s.phase==='pour';
     oil.visible=!!p&&p.oilRev>0&&s.serve===0;
     if(!oil.visible)return;
     block.position.set(p.bx,p.by,.009);
     knob.scale.set(.122+.012*sin(s.t*8),.109,.012);
     if(lastOil===p.oilRev&&lastPan===p)return;
     lastOil=p.oilRev;lastPan=p;
     oilMap.clearRect(0,0,512,512);
     for(const i of sites){
       const j=i*4;
       fat.data[j]=255;fat.data[j+1]=181;fat.data[j+2]=69;
       fat.data[j+3]=p.fat[i]*(71+noise[i]*30)
     }
     smear.putImageData(fat,0,0);oilMap.drawImage(smear.canvas,0,0,512,512);
     const random=CrepeArt.rng(237);
     for(let k=0;k<2450;k++){
       const x=random()*512,y=random()*512,r=.45+random()**5*4;
       const coat=p.fat[CrepeIron.index(x/256-1,1-y/256)];
       if(coat<.08)continue;
       oilMap.globalAlpha=coat*.76;
       disk(oilMap,x,y,r,'#ffdfa1');
       if(r>1){
         disk(oilMap,x,y+.35,r*.76,'#865527');disk(oilMap,x-r*.36,y-r*.49,r*.28,'#fffddf')
       }
     }
     oilMap.globalAlpha=1;oilTex.needsUpdate=true
   }
   function surfaceBubbles(s,a,b,sign){
     const p=s.pan;
     let fills=0,rings=0;
     for(const m of p.marks){
       const i=m.i,t=bubble(p,s.chef,m),u=a*m.x-b*m.y*sign,w=b*m.x+a*m.y*sign;
       if(w<-.89+p.peel*.43||p.face[s.chef.side][i]<m.at)continue;
       d.position.set(u,w,.009+.005*min(5,p.h[i]));
       if(t>0){
         const r=m.r*t**.53;
         d.scale.set(r,r,r*.72*t);d.updateMatrix();domes.setMatrixAt(fills,d.matrix);
         shade.setHex(shades[s.base]).lerp(amber,clamp(p.face[0][i]*.72));
         domes.setColorAt(fills++,shade)
       }else{
         const r=m.r*(m.popped?.73:.41);
         d.scale.set(r,r,.004);d.updateMatrix();pores.setMatrixAt(rings++,d.matrix)
       }
     }
     domes.count=fills;pores.count=rings;
     if(domes.instanceColor)domes.instanceColor.needsUpdate=true;
     domes.instanceMatrix.needsUpdate=pores.instanceMatrix.needsUpdate=true
   }
   let cache='',previous,geometryKey='';
   function update(s,quality){
     butterLayer(s);const p=s.pan,c=s.chef;
     sheet.visible=!!p&&s.pour>0&&s.phase!=='slice';
     foam.visible=sheet.visible&&s.phase==='bake';
     if(!sheet.visible)return;
     const f=s.fold,t=s.turning||0,lift=sin(s.serve*PI),a=cos(p.theta),b=sin(p.theta);
     const sign=c.side?-1:1,peel=p.peel*(1-t),stove=s.serve===0;
     const key=[p.rev,f,t,s.serve,c.reverse,c.side].join('/');
     sheet.material=stove?(quality>=2?light:hot):cooked;
     uniforms.dough.value.setHex(shades[s.base]);uniforms.flavour.value=s.base?.56:1;
     uniforms.invert.value=!!c.reverse;uniforms.raw.value=stove?1:0;
     domes.material=quality>=2?pearl:specular;
     if(foam.visible)surfaceBubbles(s,a,b,sign);
     if(s.phase==='bake'){
       spatula.visible=!!p.press||peel>0;
       if(spatula.visible){
         const press=p.press;
         spatula.position.set(press?press.x:0,press?press.y-.42:-1.22+.275*peel,press?.057:.009);
         spatula.rotation.set(-.09,.03,press?.17:0)
       }
     }
     if(previous===p&&cache===key)return;previous=p;cache=key;
     const angle=PI*t,ct=cos(angle),st=sin(angle);
     // Geometry dries more slowly than the local colour changes.
     const shape=[p.theta,peel,p.press?.x,p.press?.y,t,s.serve,f,c.side,~~(s.heat*9)].join('/');
     if(s.phase==='bake'&&geometryKey===shape&&mask.owner===p){
       for(const i of sites)data.setXYZW(i,p.h[i],p.face[0][i],p.face[1][i],p.fat[i]);
       data.needsUpdate=true;return
     }
     geometryKey=s.phase==='bake'?shape:'';
     if(p!==mask.owner||s.phase==='pour'||s.phase==='spread'||!p.contour){
       for(let i=0;i<K;i++)mask[i]=dist[i]>.93&&p.h[i]>=wet?.99:clamp((p.h[i]-.047)*3.53);
       for(let i=N+1;i<K-N-1;i++){
         let edge=(4*mask[i]+2*(mask[i-1]+mask[i+1]+mask[i+N]+mask[i-N])+
           mask[i-N-1]+mask[i-N+1]+mask[i+N-1]+mask[i+N+1])/16;
         // Continue the batter field to the uninterrupted circular lip.
         if(dist[i]>.911&&edge>.085){
           const inner=CrepeIron.index(.91*X[i]/dist[i],.91*Y[i]/dist[i]);
           edge=max(edge,min(1,edge*4)*mask[inner])
         }
         flow.setXY(i,edge,p.trail[i])
       }
       mask.owner=p;p.contour=!['pour','spread'].includes(s.phase);flow.needsUpdate=true
     }
     for(let i=0;i<K;i++){
       const h=p.h[i],x=a*X[i]-b*Y[i]*sign,y=b*X[i]+a*Y[i]*sign;
       let px=x,py=y;
       const dry=clamp((p.face[0][i]+p.face[1][i])*1.93);
       const ripple=.0035*sin(x*14+y*18)*sin(y*26)+.003*noise[i];
       let z=.007+.006*min(h,7)+.003*(1-c.blend)*noise[i]+dry*ripple+(1-dry)*.004*p.trail[i];
       z-=.004*p.dent[i];z+=.018*dry*(1-clamp(h/.75))+.018*dry*(dist[i]**10)*(.6+.4*sin(x*21+y*32));
       if(p.press)z-=.004*clamp(1-((x-p.press.x)**2+(y-p.press.y)**2)/.024);
       if(peel>0){
         const edge=-.995+.48*peel-.17*x*x;
         if(y<edge){
           const r=.12,u=(edge-y)/r,arc=min(PI*.88,u),tail=(u-arc)*r;
           py=edge-r*sin(arc)-tail*cos(arc);
           z+=r*(1-cos(arc))+tail*sin(arc)
         }
       }
       if(t>0){
         const height=z+.109*st*(x*x+sin(PI*y));
         const w=py*ct-height*st;
         z=py*st+height*ct+st*1.066+.02*t;py=w-.214*st
       }
       if(f>0){
         const ang=atan2(x,1+y),arc=ang*2.94,r=hypot(x,1+y)*.5;
         const span=.71*r*(1+.041*cos(arc*13)+.028*sin(21*arc)*dist[i]**3);
         px=mix(x,span*sin(arc),f);
         py=mix(y,-.995+1.816*r-.092*(1-cos(arc))*r+.045*sin(14*arc)*r*dist[i]**4,f);
         z+=f*(.08+r*.42*(1-cos(arc))+.04*r*cos(12*arc)+.02*arc)
       }
       v.setXYZ(i,px,py,z+lift*(.41-.19*x));
       data.setXYZW(i,h,p.face[0][i],p.face[1][i],p.fat[i])
     }
     v.needsUpdate=data.needsUpdate=true;geo.computeVertexNormals()
   }
   return update
 }
 function flat(maps){
   const pixels=canvas(N),im=pixels.createImageData(N,N),buf=im.data;
   const print=canvas(512),oil=canvas(N),grease=oil.createImageData(N,N);
   let prev,k;
   const dyes=[[255,232,178],[153,83,50],[177,206,89]];
   return function(c,s){
     const p=s.pan,side=s.chef.side,reverse=!!s.chef.reverse,t=s.turning||0;
     if(p.oilRev&&s.serve===0){
       for(const i of sites){
         const j=4*i;grease.data[j]=255;grease.data[j+1]=190;grease.data[j+2]=90;grease.data[j+3]=p.fat[i]*(166+155*noise[i])
       }
       oil.putImageData(grease,0,0);c.drawImage(oil.canvas,-1,-1,2,2)
     }
     if(p.butter){
       c.fillStyle='#ffdc66';c.fillRect(p.bx-.105,-p.by-.08,.21,.18);
       c.fillStyle='#ffefab';c.fillRect(p.bx-.105,-p.by-.11,.21,.16)
     }
     if(!s.pour)return;
     const key=[p.rev,side,reverse,t>.5].join('/');
     if(prev!==p||k!==key){
       k=key;prev=p;
       const face=Number(!!side!==reverse||t>.5)?0:1;
       const base=dyes[s.base];let mean=0,num=0;
       for(const i of sites){
         const j=i*4,h=p.h[i],v=p.face[face][i]+.21*p.face[1-face][i],dry=clamp(v*1.67);
         const char=clamp((v-.65)*1.7),light=1+noise[i]*(.046+.12*dry)-.18*(1-clamp(h*2))+.125*(p.trail[i]-.5)*(1-dry);
         if(h>wet){mean+=dry;num++}
         for(let n=0;n<3;n++)buf[j+n]=mix(base[n],mix([248,165,66][n],[68,26,10][n],char),dry*(s.base?.6:1))*light;
         buf[j+3]=clamp((h-.08)*5)*255
       }
       pixels.putImageData(im,0,0);print.clearRect(0,0,512,512);
       print.drawImage(pixels.canvas,0,0,512,512);
       print.save();print.globalCompositeOperation='source-atop';
       print.globalAlpha=mean/max(1,num)*(s.base?.26:.52);print.drawImage(maps.brown,0,0,512,512);print.restore()
     }
     c.save();c.translate(0,-.2*sin(PI*t));c.scale(1,cos(t*PI));
     c.rotate(-p.theta);c.scale(1,side?-1:1);
     c.drawImage(print.canvas,-1,-1,2,2);
     if(s.phase==='bake')for(const b of p.marks){
       const r=bubble(p,s.chef,b)*b.r;
       if(r>0){disk(c,b.x,-b.y,r,'#b07232');disk(c,b.x,-b.y-r*.2,r*.92,'#ffdb8e');disk(c,b.x-r*.3,-b.y-r*.52,r*.32,'#fff8d8')}
     }
     c.restore();
     if(s.phase==='bake'&&(p.press||p.peel>0)){
       const m=p.press,x=m?m.x:0,y=m?-m.y:.76;
       c.save();c.translate(x,y);c.fillStyle='#b9bcc2';c.fillRect(-.115,-.14,.23,.48);c.fillStyle='#165847';c.fillRect(-.045,.32,.09,.62);
       if(p.peel>0){
         c.beginPath();c.moveTo(-.59,0);c.quadraticCurveTo(0,-.55*p.peel,.59,0);
         c.quadraticCurveTo(0,.22,-.59,0);c.clip();
         c.drawImage(maps.brown,-1,-1,2,2);
         c.fillStyle=s.heat>.75?'#571e00':'#ffeebf';c.globalAlpha=clamp(abs(s.heat-.64)*1.8);c.fillRect(-1,-1,2,2)
       }
       c.restore()
     }
   }
 }
 return {three,flat}
})();
