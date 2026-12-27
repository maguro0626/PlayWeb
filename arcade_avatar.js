/* PlayWeb • Avatar workshop. Positions use the same joint and accessory
   anchors for all existing saved outfits. Each moving part is baked alone. */
(function(){
  'use strict';
  window.PWAvatarArt=function(T,opts,hall,compact=false){
    const {part,box,cyl}=hall;
    const batch=g=>hall.batch(g);
    const ink=0x201725,cream=0xfff4d9,midnight=0x18213e,sky=0x58deff,
      amber=0xffab2e,peach=0xffc293,skin=0xffcfaa;
    const mix=(a,b,k)=>new T.Color(a).lerp(new T.Color(b),k).getHex();
    const V=(x,y,z)=>new T.Vector3(x,y,z);
    function group(p,x=0,y=0,z=0){
      const g=new T.Group();g.position.set(x,y,z);p.add(g);return g;
    }
    function oval(p,x,y,z,w,h,d,c,kind='seat',tilt=0,n=12){
      if(compact)n=Math.max(7,Math.round(n*.63));
      const m=part(p,new T.SphereGeometry(1,n,Math.max(6,Math.round(n*.65))),x,y,z,c,kind,0,tilt);
      m.scale.set(w,h,d);return m;
    }
    function stroke(p,points,r,color,kind='seat',steps=8){
      const curve=new T.CatmullRomCurve3(points.map(a=>V(...a)));
      return part(p,new T.TubeGeometry(curve,compact?Math.max(3,Math.round(steps*.65)):steps,r,compact?4:5,false),0,0,0,color,kind);
    }
    // Cross-sections follow the curve. Taper towards a rounded point while
    // preserving the flatter cross-section of a combed lock of hair.
    function lock(p,points,w,d,color,side=0){
      const path=new T.CatmullRomCurve3(points.map(a=>V(...a)));
      const pos=[],comb=[],idx=[],guide=V(Math.cos(side),0,-Math.sin(side));
      const count=compact?6:11,around=compact?5:8,tints=[];
      const base=new T.Color(color),tint=new T.Color(),gloss=new T.Color(0xffdcc2);
      for(let i=0;i<=count;i++){
        const t=i/count,pt=path.getPointAt(t),dir=path.getTangentAt(t);
        const depth=dir.clone().cross(guide).normalize(),width=depth.clone().cross(dir).normalize();
        // Molded ridges and a narrow band of shine that follows the curve.
        const r=.018+Math.pow(Math.sin(Math.PI*Math.pow(t,.78)),.72);
        const sheen=Math.exp(-(((t-.45-.04*Math.sin(side*4))*15)**2));
        for(let j=0;j<around;j++){
          const a=2*Math.PI*j/around;
          const v=pt.clone().addScaledVector(width,w*r*Math.cos(a)).addScaledVector(depth,d*r*Math.sin(a)*(1+.09*Math.cos(a*4+t)));
          const value=(.57+.57*Math.sin(Math.PI*t))*(.89+.17*Math.sin(5*a+t));
          tint.copy(base).multiplyScalar(value).lerp(gloss,.045*sheen*(1+.68*Math.cos(a*4)));
          tints.push(tint.r,tint.g,tint.b);
          pos.push(v.x,v.y,v.z);comb.push(Math.cos(a),t);
          if(i<count){
            const m=i*around+j,b=i*around+(j+1)%around;
            idx.push(m,b,m+around,m+around,b,b+around);
          }
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      g.setAttribute('color',new T.Float32BufferAttribute(tints,3));
      g.setAttribute('comb',new T.Float32BufferAttribute(comb,2));g.setIndex(idx);g.computeVertexNormals();
      part(p,g,0,0,0,color,'hair');
    }
    // All decorations are baked on the appropriate joint, including the hat.
    const snow=0xfff5e7,red=0xc10c2e,leaf=0x00774f,gold=0xffbf32;
    function band(p,y,r,w,c,kind='seat',depth=.91){
      const m=part(p,new T.TorusGeometry(r,w,7,32),0,y,0,c,kind,Math.PI/2);
      m.scale.y=depth;
    }
    function bauble(p,x,y,z,r,c){
      oval(p,x,y,z,r,r,r,c,'iris');
      oval(p,x-r*.29,y+r*.38,z+r*.86,.22*r,.24*r,.16*r,snow,'neon',0,7);
    }
    function holly(p,x,y,z){
      for(let i of [-1,1]){
        oval(p,x+i*4,y+2,z,6,2.6,1.6,leaf,'seat',i*.64);
        bauble(p,x+i*2,y-1,z+2,2.6,0xdc1730);
      }
      bauble(p,x,y+2,z+2.8,2.4,red);
    }
    function winterHat(head,id){
      const h=group(head);
      if(id===18){
        oval(h,0,12,-6,34,26,31,0x95502a,'seat',0,24);
        band(h,17,31,4.2,0xb76934,'seat',.97);
        for(const s of [-1,1]){
          oval(h,s*33,20,0,14,7,6,0xa95d33,'seat',.42*s);
          oval(h,s*34,20,4,9.6,4.2,3,0xffbd99,'skin',.42*s);
          const branch=(pts,r)=>{
            const path=pts.map(([x,y,z])=>[x*s,y,z]);
            stroke(h,path,r,0x613424);
            oval(h,...path.at(-1),r,r,r,0x613424);
          };
          branch([[16,30,0],[21,39,0],[27,47,-1],[27,57,0]],3.4);
          branch([[23,43,0],[34,46,0],[38,52,1]],2.9);
          branch([[19,36,1],[15,42,2],[15,48,1]],2.6);
          for(let j=0;j<3;j++)oval(h,s*(12+j*4),24+j%2*3,27-j*2.8,1.5,1.8,1.3,cream);
        }
        holly(h,-23,25,23);
      }else if(id===17){
        // Velvet cap with an asymmetric folded crown and a rolled shearling brim.
        const cap=new T.LatheGeometry([[0,14],[32,14],[33,20],[30,30],[24,39],[16,45],[9,47],[0,47]].map(a=>new T.Vector2(...a)),32);
        const v=cap.attributes.position;
        for(let i=0;i<v.count;i++){
          const k=(v.getY(i)-14)/33;
          v.setXYZ(i,v.getX(i)+k*k*13,v.getY(i),v.getZ(i)*.98-2);
        }
        cap.computeVertexNormals();part(h,cap,0,0,0,red,'seat');
        oval(h,25,35,0,20,10.5,12,red,'seat',-.65,20);
        stroke(h,[[-19,19,24],[-14,30,25],[-6,40,17],[10,46,7]],.68,0xff5c60);
        band(h,17,31.3,5.9,snow,'seat',.99);
        for(let j=0;j<30;j++){
          let a=j*Math.PI/15;
          oval(h,32*Math.sin(a),17+Math.sin(a*4),32*Math.cos(a),5.9,6.2,5.6,snow,'seat',0,8);
        }
        oval(h,40,18,3,10,10.8,10,snow,'seat',0,16);
        holly(h,-19,18,31);
      }else{
        for(let i=0;i<3;i++){
          const r=37-i*9,y=15+10*i;
          cyl(h,0,y+8,-1,i===2?1:r-12,r,16,[0x005c48,leaf,0x10925a][i],'seat',0,24);
          band(h,y,r-1,1.15,gold,'metal',1);
          for(let j=0;j<12;j++){
            const a=(j+i*.5)*Math.PI/6;
            bauble(h,(r-1)*Math.sin(a),y+1,(r-1)*Math.cos(a)-1,3,[red,gold,0x2bc6ea,snow][(j+i)%4]);
          }
        }
        const star=new T.Shape();
        for(let i=0;i<10;i++){
          const r=i%2?5:11,a=i*Math.PI/5;
          star[i?'lineTo':'moveTo'](Math.sin(a)*r,Math.cos(a)*r);
        }
        star.closePath();
        part(h,new T.ExtrudeGeometry(star,{depth:3,bevelSegments:1,bevelSize:1,bevelThickness:1}),0,52,6,gold,'metal');
        bauble(h,0,52,10,3.7,0xffd940);
      }
      batch(h);
    }
    function winterCoat(layer,id,body){
      const tree=id===19,deer=id===18,r=tree?35:29;
      const geo=new T.LatheGeometry([[0,27],[r-3,27],[r,30],[26,50],[27,58],[26,65],[21,73],[0,77]].map(a=>new T.Vector2(...a)),26);
      const coat=part(layer,geo,0,0,0,body,'seat');coat.scale.z=.89;
      band(layer,31,r-1,3.6,tree?gold:snow);
      if(deer){
        oval(layer,0,48,17,16,18,9,0xffdfa9);
        oval(layer,0,39,-26,7,8,7,snow);
      }else if(tree){
        for(let i=-3;i<=3;i++){
          let a=i*.48;
          bauble(layer,31*Math.sin(a),37,28*Math.cos(a),3.2,i%2?red:gold);
        }
      }else{
        box(layer,0,51,22,7,32,6,snow,'seat',2);
        for(let i=0;i<2;i++)bauble(layer,0,53+8*i,26,2.5,gold);
        const belt=cyl(layer,0,43,0,28.3,29.4,8,ink,'seat',0,24);belt.scale.z=.94;
        box(layer,0,43,28,13,10,3,gold,'metal',1.4);
        box(layer,0,43,30,8,5,1.5,ink,'seat',.65);
        box(layer,3,43,31,5,1.5,1,gold,'metal');
      }
      band(layer,69,23,5.6,id===17?snow:red);
      if(id!==17){
        box(layer,-12,54,23,10,25,6,red,'seat',2,0,-.22);
        for(let j=0;j<2;j++)box(layer,-14,45+4*j,26,10,1.7,1.5,snow,'seat',0,0,-.22);
        bauble(layer,0,61,27,6.6,gold);
        stroke(layer,[[-4,60,32],[0,60,33],[4,60,32]],.74,ink);
        oval(layer,0,58,33,1,2,1,ink);
      }
    }
    function crown(head,hair,style,av){
      const layers=group(head),shade=mix(hair,0x25152d,.36);
      const light=mix(hair,0xffc488,.065);
      const winter=av.outfit>=17&&av.outfit<=19;
      if(winter){
        if(['cap','bun','spacebuns','mohawk','afro','regent'].includes(style))style='normal';
        winterHat(head,av.outfit);
      }
      const clipped=winter||av.acc===10||av.acc===7||av.acc===3||style==='cap';
      const cap=style==='cap', short=style==='short';
      const base=oval(layers,0,6,-6,29.5,short?24:26,25.4,shade,'hair',0,20);
      if(cap)base.scale.y=19;
      const locks=short?9:13;
      for(let j=0;j<locks;j++){
        const a=1.13+j*4/(locks-1),c=Math.cos(a),s=Math.sin(a);
        const len=({short:10,bob:29,long:66,hime:59,wolf:44}[style]||(c>0?10:18))+3*Math.sin(j*4.7);
        const long=len>24,f=long?1.24:1;
        lock(layers,[[s*9,cap?16:27,c*8-5],[s*23,cap?10:19,c*23-4],[s*27+2*c,2,c*26-3],
          [s*24+Math.cos(j)*2,-len*.68,c*25*f-6],[s*(style==='wolf'?34:24)+5*Math.sin(j*1.3),-len,c*23*f-5]],short?10:8.8,5.1,j%3?hair:shade,a);
      }
      if(!compact&&!cap&&!short&&style!=='afro'){
        for(let j=-4;j<=4;j++){
          const ang=.28*j, x=Math.sin(ang),z=-Math.cos(ang);
          lock(layers,[[0,30,-3],[x*21+4,21,z*23-6],[x*28+2,10,z*29-5],
            [x*29-1,0,z*29-4],[x*30+4,(style==='wolf'?-32:-18)+Math.sin(j*4)*4,z*29-2]],5.7,3.15,
            j%3?hair:light,Math.PI-ang);
        }
      }
      if(cap){
        const red=0xe6324b;
        const top=part(layers,new T.SphereGeometry(32.5,28,13,0,Math.PI*2,0,Math.PI/2),0,12,-1,red,'seat');
        top.scale.y=.72;
        oval(layers,0,12,21,29,2.1,21,red);
        cyl(layers,0,35,0,3.3,3.3,2.2,cream,'seat');
        for(let side of [-1,1]){
          stroke(layers,[[side*18,12,27],[side*16,24,23],[side*10,32,13],[0,35,0]],.55,0x8d1733);
        }
        cyl(layers,0,22.5,28.5,5.6,5.6,1.5,cream,'seat',Math.PI/2-.37);
        box(layers,0,22,30,4.8,4.8,1.3,red,'seat',0,-.37,.78);
      }
      if(style==='hime'||style==='bob'){
        for(let i=-5;i<=5;i++){
          const x=i*4.3;
          lock(layers,[[x*.55,30,5],[x*.8,23,19],[x,16,25-i*i*.23],[x,10+Math.abs(i)*.55,28-i*i*.31]],4.55,5.1,i%3?hair:light);
        }
        for(const s of [-1,1]){
          for(let i=0;i<3;i++){
            const x=s*(22+i*2.3),length=style==='hime'?48:24;
            lock(layers,[[x*.4,27,8],[x*.95,15,18-i*4],[x,0,17-i*5],[x,-length*.74,17-i*4],[x-s*2,-length,13-i*4]],5.2,5.3,i?hair:light);
          }
        }
      }
      if(style==='mohawk'){
        for(let i=-4;i<5;i++){
          const z=i*5;
          lock(layers,[[0,20,z],[0,30,z],[0,43-i*i*.64,z-1],[0,52-i*i*.67,z-7]],5.5,4.6,i%2?0xff3884:0xfe88bd);
        }
      }
      if(style==='afro'){
        oval(layers,0,24,-13,40,36,33,hair,'hair',0,20);
        for(let i=0;i<26;i++){
          const a=i*2.4,r=32*Math.sqrt(i/26);
          const y=26+Math.sin(a)*r;
          oval(layers,Math.cos(a)*r,y,15-r*.16-(y<13?13:0),10,10,10,i%3?hair:light,'hair',0,10);
        }
      }
      if(style==='regent'){
        for(let i=0;i<5;i++){
          oval(layers,0,25+i*1.9,26-i*7,20-i,13,11,i%2?light:hair,'hair',0,18);
        }
        stroke(layers,Array.from({length:25},(_,j)=>[Math.cos(j*.34)*(11-j*.4),25+Math.sin(j*.34)*(11-j*.4),36]),1.1,shade,'hair',26);
      }
      if(style==='bun'||style==='spacebuns'){
        for(const s of style==='bun'?[0]:[-1,1]){
          const x=s*24,y=s?31:36;
          oval(layers,x,y,-5,14,14,14,hair,'hair',0,18);
          for(let k=-1;k<=1;k++)part(layers,new T.TorusGeometry(13,2.1,6,20),x+k*2.8,y+k*3,-5,k?light:hair,'hair',.95,k*.2);
          oval(layers,x*.88,y-11,3,10,4,9,0xff6587,'seat',s*.4);
          oval(layers,x,y-10,11,3,3,3,amber,'metal');
        }
      }
      if(['braid','twinbraid','twin','twintail','sidepony','ponytail'].includes(style)){
        const braid=style.includes('braid');
        for(const s of style.startsWith('twin')?[-1,1]:style==='ponytail'?[0]:[1]){
          const tail=group(head,s*25,s?12:22,s?braid?11:-3:-22);
          tail.name='hairSwing';tail.userData.side=s;
          if(braid){
            for(let j=0;j<3;j++){
              const pts=Array.from({length:45},(_,i)=>{
                const angle=i*.52+j*Math.PI*2/3;
                return [s*Math.min(13,i*.92)+4.5*Math.cos(angle),-i*1.78,6+3*Math.sin(angle*2)];
              });
              stroke(tail,pts,3.65,[light,hair,shade][j],'hair',48);
            }
            cyl(tail,s*13,-78,6,6.2,6.2,5,0xff4271,'seat');
            lock(tail,[[s*13,-79,6],[s*14,-84,6],[s*12,-92,4]],5,5,hair);
          }else{
            const end=style==='twin'?49:86;
            for(let i=-1;i<=1;i++){
              lock(tail,[[0,0,0],[s*11+i*4,2,-9],[s*18+i*6,-18,-15],[s*12+i*5,-end*.68,-14+i*6],
                [s*20+i*4,-end+6*i,-14]],8.7,10,i?hair:light);
            }
          }
          oval(tail,0,1,0,9.5,6,9.5,0xf2437e);
          for(const k of [-1,1])oval(tail,k*6,3,7,7,4.8,3,0xff6482,'seat',k*.44);
          oval(tail,0,1,9,3.4,3.4,3.4,amber,'metal');
          batch(tail);
        }
      }
      if(style!=='hime' && style!=='bob' && style!=='afro' && style!=='regent'){
        const fringe=group(head);
        const swoop=(pts,w,d,c)=>lock(fringe,pts,w,d,c);
        swoop([[-9,23,8],[-16,21,14],[-22,11,18],[-23,-10,13]],7,5.9,hair);
        swoop([[5,23,12],[17,21,16],[23,6,17],[23,-9,13]],6.5,5.3,shade);
        swoop([[-3,27,8],[-8,24,18],[-14,16,22],[-20,5,20]],8,5.8,hair);
        swoop([[-3,29,5],[10,25,16],[17,17,21],[22,10,18]],8.2,5.2,light);
        swoop([[2,30,4],[9,24,20],[7,15,27],[-1,5.8,28]],9,5.2,hair);
        swoop([[1,30,5],[-1,23,20],[-5,17,26],[-13,10,25]],6,5.1,light);
        swoop([[10,25,17],[14,20,22],[14.5,15,24],[12,10,25]],4.7,4.4,hair);
        if(!clipped && !['bun','mohawk'].includes(style) && !(style==='normal'&&!av.acc&&!winter)){
          swoop([[0,31,4],[4,36,6],[11,37,8],[17,34,7]],3.6,2.1,hair);
          swoop([[3,31,6],[-3,36,7],[-7,35,9],[-12,32,9]],2.3,1.5,hair);
        }
        if(!clipped)swoop([[1,29,10],[7,22,24],[5,15,30],[-4,8,29]],2.45,1.3,light);
        if(clipped)fringe.scale.y=.86;
        if(cap){fringe.scale.y=.48;fringe.scale.z=.89;fringe.position.y=1}
        fringe.updateMatrix();
        for(const mesh of fringe.children.slice()){mesh.applyMatrix4(fringe.matrix);layers.add(mesh)}
        head.remove(fringe);
      }
      if(style==='normal'&&!av.acc&&!winter){
        // Stereo headset with padded cups, polished bezels and a lit star.
        for(const [r,sz,c,kind] of [[34,3.1,midnight,'seat'],[36.3,1.35,0xffda7d,'metal']]){
          part(layers,new T.TorusGeometry(r,sz,7,30,Math.PI),0,1,-3,c,kind,-.04);
        }
        for(const s of [-1,1]){
          // Articulated wing crest keyed into the outside of each earcup.
          // Its high point stays below the band and clear of the eyelashes.
          for(let j=0;j<3;j++){
            const vane=hall.plume(layers,35*s,3.5-j*2,9,s*(9+j*2),18-j*5,-2.4,2.12-j*.17,
              [0xffcc55,0xfce5bf,0x5ad9d4][j]);
            vane.rotation.y=s*.32;
          }
          oval(layers,s*36,2,10.8,2.3,3.18,1.28,gold,'metal',-.32*s,10);
          oval(layers,s*36,2,11.82,1.47,2.35,.76,0x3debc3,'neon',-.32*s,8);
          const cup=group(layers,31*s,-.5,-1);cup.rotation.z=-s*Math.PI/2;
          cyl(cup,0,0,0,12.7,12.7,7,midnight,'seat',0,22);
          cyl(cup,0,5,0,11,12,5,0xb6d4e8,'metal',0,22);
          if(!compact){
            for(const [y,r,c] of [[3.77,11.9,amber],[6,11.6,midnight],[7.2,11.15,cream]]){
              part(cup,new T.TorusGeometry(r,.42,5,24),0,y,0,c,'metal',Math.PI/2);
            }
          }
          cyl(cup,0,8,0,9.7,10.5,2,sky,'neon',0,22);
          cyl(cup,0,10,0,8.8,9.5,3,midnight,'shell',0,22);
          part(cup,new T.TorusGeometry(7.54,.38,5,22),0,11.63,0,amber,'metal',Math.PI/2);
          for(let j=0;j<4;j++)box(cup,(j-1.5)*2.7,12,0,1.6,1,[4,10,7,3][j],j===1?amber:sky,'neon');
          cup.updateMatrix();
          for(const piece of cup.children.slice()){piece.applyMatrix4(cup.matrix);layers.add(piece)}
          layers.remove(cup);
        }
      }
      batch(layers);
    }
    // One curved cornea per eye. Color rings share a contour so the
    // highlights, pupil, iris and sclera stay together in profile.
    function jewel(eye,side,palette){
      const [deep,mid,bright]=palette, rows=[
        [.02,.02,0,.38,ink,ink],[2.85,4.1,0,.55,0x110e22,0x2b1231],
        [3.08,4.25,0,.5,0x181429,mid],[4.2,5.34,0,.03,deep,bright],
        [4.47,5.61,0,.05,deep,mid],[4.77,5.95,0,.07,0x171229,0x2e1634],
        [4.91,6.05,0,.07,0x170f27,0x41213e],[5.05,6.18,.09,.05,0xf4ddcc,0xfffdf4],
        [6.12,6.51,.35,.1,0xedcfbb,0xfff9ed],[6.28,6.87,.35,.23,ink,0x723948],
        [6.46,7.15,.35,.49,ink,0x793e45]
      ];
      const pos=[],col=[],indices=[],N=compact?16:32;
      const front=(x,y)=>1.89-.033*x*x-.035*y*y;
      for(const [r,row] of rows.entries()){
        const [w,h,dx,dy,top,low]=row,base=new T.Color(top),lit=new T.Color(low);
        for(let j=0;j<N;j++){
          const a=j*Math.PI*2/N,b=Math.sin(a);
          const x=w*Math.cos(a)*(1-.07*b)+side*dx,y=h*b*(r>6?.83+.15*Math.abs(b):1)+dy+.088*side*x;
          pos.push(x,y,front(x,y));
          const c=base.clone().lerp(lit,Math.pow(.5-.5*b,1.75));
          if(r===3)c.multiplyScalar(1+.17*Math.cos(13*a));
          col.push(c.r,c.g,c.b);
          const k=r*N+j,q=r*N+(j+1)%N;
          if(r)indices.push(k-N,k,q,q,q-N,k-N);
          else if(j>0&&j<N-1)indices.push(0,j,j+1);
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      g.setAttribute('color',new T.Float32BufferAttribute(col,3));
      g.setIndex(indices);g.computeVertexNormals();
      part(eye,g,0,0,0,0xffffff,'iris');
      // Raised enamel lashes follow the lid to its outer corner.
      const lash=[[-5.1,3.4],[-3.2,5.85],[0,6.98],[3.6,6.39],[5.5,4.73],[6.6,2.4]];
      stroke(eye,lash.map(([x,y])=>[x*side,y,front(x,y)+.24]),.74,ink,'iris',12);
      stroke(eye,[[5*side,4.9,.48],[6.9*side,5.44,.14],[7.72*side,6.25,-.3]],.45,ink,'iris',5);
      const gloss=(x,y,w,h,c)=>oval(eye,x,y,front(x,y)+.13,w,h,.32,c,'neon',-.34,12);
      gloss(-1.8,2.93,.96,1.12,0xfff8de);
      gloss(.46,4.01,.55,.6,0xacffff);
      gloss(2.4,-1.72,.74,.74,0xfff4ff);
      gloss(-.98,-4.36,.78,.29,bright);
    }
    function expression(eye,open){
      const [lens,closed]=eye.children;
      closed.visible=open<.19;lens.visible=!closed.visible;
      lens.scale.y=.24+.76*open;
      lens.position.y=(open-1)*.75;
    }
    function face(head,av,hair,style){
      // Preserve the local coordinate system of hats, glasses and hair.
      head.position.y=108.8;
      head.scale.set(.46,.482,.484);
      const features=group(head);
      // Rounded cheeks, softened chin, flattened eye sockets. Blush is baked
      // into skin vertices so that it follows the silhouette in profile.
      const geo=new T.SphereGeometry(1,compact?24:60,compact?16:44),a=geo.attributes.position;
      const colors=[];
      for(let i=0;i<a.count;i++){
        const x=a.getX(i),y=a.getY(i),z=a.getZ(i);
        const wide=.91+.05*Math.exp(-((y+.27)**2)*12)-.245*Math.max(0,-y);
        const X=x*27.9*wide,Y=y*(y<0?29.4:27);
        const bell=x=>Math.exp(-x*x),hx=Math.abs(X);
        const orbit=bell((hx-9.8)/6.7),nose=bell(X/3.9)*bell((Y+2)/8.1);
        const structure=2.1*orbit*bell((Y-6)/3.25)-1.45*orbit*bell(Y/4)
          +2.35*nose+3.15*bell(X/3.6)*bell((Y+6.7)/3.1)+2.7*bell(X/8.4)*bell((Y+20)/5.7)
          +1.88*bell(X/8)*bell((Y+12)/4)+1.1*bell((hx-13)/6)*bell((Y+5)/4);
        const Z=z*(z>0?26.5:25.8)+Math.max(0,z)*(2*x*x+structure);
        a.setXYZ(i,X,Y,Z);
        const c=new T.Color(0xefbb99);
        const warmth=Math.exp(-(((Math.abs(X)-15)/6)**2+((Y+6.2)/3.9)**2));
        if(Z>0){
          c.lerp(new T.Color(0xe57c69),warmth*.49);
          c.multiplyScalar(1-.33*orbit*bell((Y-1)/4)-.18*bell((Y+8)/1.8)*bell(X/4));
          c.multiplyScalar(1-.21*Math.max(0,y+.05)-.12*Math.max(0,-y-.65));
        }
        colors.push(c.r,c.g,c.b);
      }
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
      part(features,geo,0,0,0,0xffffff,'skin');
      const eyes=[];
      for(const s of [-1,1]){
        const eye=group(head,s*9.49,.2,23.4);
        eye.scale.set(.84,.54,.92);
        eye.rotation.y=s*.34;eyes.push(eye);
        const lens=group(eye),lid=group(eye);
        lens.name='lens';lid.name='lid';lid.visible=false;
        const palette=[[0x0a213e,0x057f7c,0x6effda],[0x331335,0xb54713,0xffc147],
          [0x0c153e,0x1855be,0x69dfff],[0x151844,0x3051c4,0x60ecff],
          [0x311447,0x9e2381,0xff9ab5],[0x072548,0x147184,0x82f0ec]];
        jewel(lens,s,palette[av.hair]||palette[0]);
        stroke(lid,[[-5.45,-1,.4],[-3,.54,1.2],[0,1.14,1.45],[3,.6,1.2],[5.45,-1,.4]],.86,ink,'iris');
        stroke(lid,[[4*s,.1,1],[6*s,.25,.6],[7*s,1,.15]],.54,ink,'iris',4);
        batch(lens);batch(lid);
        const brow=mix(hair,ink,.78);
        stroke(features,[[4.15*s,5.37,27.36],[8.34*s,6.50,26.8],[12.83*s,6.99,24.6],[16.25*s,5.9,21]],.68,brow);
        oval(features,26.2*s,-3,.3,4.6,6.8,4.9,peach,'skin');
        oval(features,28*s,-3,3.7,2.3,3.8,1.7,0xe5866c,'skin');
        if(!av.acc && style!=='normal')oval(features,s*28.2,-9,3,1.8,1.8,1.8,amber,'metal');

      }
      if(compact)oval(features,0,-5.7,26.8,2.45,2.88,2.3,0xefbb99,'skin',0,10);
      for(const s of [-1,1]){
        oval(features,s*1.68,-8.24,28.32,.53,.29,.32,0xa86249,'skin',s*.22,7);
        stroke(features,[[0,-12.4,25.85],[s*1.7,-12.1,25.9],[s*3.39,-12.3,25.26],[s*5.48,-11.94,24.62]],.62,0xc76f5f,'skin',6);
      }
      oval(features,0,-13.37,25.13,4.02,1.05,1.24,0xd4846b,'skin');
      stroke(features,[[-5.62,-11.8,24.8],[-3.49,-12.87,25.57],[0,-12.94,26.56],[3.49,-12.87,25.57],[5.62,-11.8,24.8]],.34,0x824136,'skin',10);
      if(av.outfit===18)bauble(features,0,-4.5,27.8,4.5,0xe20c22);
      batch(features);
      crown(head,hair,style,av);
      return eyes;
    }
    function wardrobe(inner,limbs,av,body){
      const cloth=mix(body,midnight,.38),denim=mix(body,midnight,.89);
      // Refit existing pieces to longer limbs, leaving preview indices
      // and animated wing and tail pivot references intact.
      const fit=piece=>{
        piece.scale.multiply(V(.638,.932,.605));
        piece.position.multiply(V(.638,.932,.605));
        piece.position.y+=19.7;
      };
      // The remaining legacy clothes are meshes in the original local
      // bind pose. Keep their rotations by fitting their parent only.
      const pieces=inner.children.slice(),head=pieces[pieces.indexOf(limbs[3])+1];
      const extra=av.extra?pieces[pieces.indexOf(limbs[2])-1]:null;
      const fitted=group(inner);
      fit(fitted);
      for(const piece of pieces){
        if(piece===head||limbs.includes(piece))continue;
        if(piece===extra){
          if(av.extra===3){
            // Glasses follow the head during a turn or wink.
            piece.position.set(0,-96,1.7);
            head.add(piece);
          }else if([1,2,4,10].includes(av.extra))fit(piece);
          continue; // Pet companions are anchored to the floor.
        }
        if(piece.isGroup){
          if(piece.position.y>30)fit(piece); // Cape.
          else piece.scale.set(.91,1.18,.82); // Wing pivots.
          continue;
        }
        const y=piece.position.y;
        const cap=y>=87&&av.outfit!==15;
        if(cap){
          piece.position.y-=96;
          head.add(piece);
        }else fitted.add(piece);
      }
      const layer=group(inner);
      fit(layer);
      const neck=new T.CylinderGeometry(6.6,9.1,22,14,6);
      const skinTone=[],neckBase=new T.Color(0xd59b80);
      for(let i=0;i<neck.attributes.position.count;i++){
        const y=neck.attributes.position.getY(i);
        const shade=.55+.45*Math.exp(-(((y-.6)/6.6)**2));
        skinTone.push(neckBase.r*shade,neckBase.g*shade,neckBase.b*shade);
      }
      neck.setAttribute('color',new T.Float32BufferAttribute(skinTone,3));
      part(layer,neck,0,84,0,0xffffff,'skin').scale.z=1.1;
      const winter=av.outfit>=17&&av.outfit<=19;
      if(winter)winterCoat(layer,av.outfit,body);
      if(!av.outfit){
        // Two-tone flight jacket. The knit hem, pockets and badge follow
        // the coat's changing radius, including around the shoulder blades.
        const panel=mix(body,midnight,.75),trim=mix(body,cream,.23);
        const contour=[[0,31],[22,31],[25,34],[25,38],[27,40],[27.6,42],[28,45],[27.8,48],[27,51],[27,56],[26,61],[25,66],[22,71],[14,76],[0,77]];
        const shell=new T.LatheGeometry(contour.map(v=>new T.Vector2(...v)),32);
        const pos=shell.attributes.position,colors=[];
        for(let i=0;i<pos.count;i++){
          const y=pos.getY(i),side=Math.abs(pos.getX(i));
          const dye=new T.Color(body);
          dye.lerp(new T.Color(panel),Math.min(1,Math.max(0,(y-60+side*.27)/5)));
          dye.multiplyScalar((1-.29*Math.pow(side/28,3))*(1-.25*Math.exp(-(((y-39)*.51)**2))));
          // Gather the fabric above the knitted waistband, relaxing it at
          // the central zip. The deformed shell also shadows the side darts.
          const fold=Math.sin(y*.78+pos.getX(i)*.135)*Math.exp(-(((y-44)/5.2)**2))*Math.min(1,side/14);
          pos.setX(i,pos.getX(i)*(1+.035*fold));
          pos.setZ(i,pos.getZ(i)*(1+.03*fold));
          dye.multiplyScalar((.96+.2*fold)*(1-.29*T.MathUtils.smoothstep(y,58,70)));
          colors.push(dye.r,dye.g,dye.b);
        }
        shell.computeVertexNormals();
        shell.setAttribute('color',new T.Float32BufferAttribute(colors,3));
        part(layer,shell,0,0,0,0xffffff,'seat').scale.z=.865;
        const rib=(y,r,h,c)=>{cyl(layer,0,y,0,r,r-.14,h,c,'seat',0,32).scale.z=.88};
        rib(35,25.9,7.6,midnight);rib(35.46,26.12,1.35,trim);rib(33.2,26.1,.84,cream);
        // Hood with padded contrast piping, shadowed lining and side seams.
        oval(layer,0,68.4,-13,25.4,11.8,17.5,panel,'seat',0,24);
        oval(layer,0,72.3,-14,23.8,10.2,16,body,'seat',0,24);
        stroke(layer,[[-24,72,-17],[-19,66,-23],[0,60.6,-28],[19,66,-23],[24,72,-17]],1.22,trim,'seat',18);
        for(const [radius,tube,y,c] of [[20,5.8,72,midnight],[21,3.6,73,trim],[19.5,3.88,74.7,panel]]){
          const hood=part(layer,new T.TorusGeometry(radius,tube,7,32),0,y,0,c,'seat',Math.PI/2+.16);
          hood.scale.y=.92;
        }
        // Dark ribbed inside lining sits under the chin. Anchor the draw
        // cords with metal grommets instead of a bright ring under the face.
        if(!compact){
          for(let s of [-1,1]){
            part(layer,new T.TorusGeometry(1.48,.49,5,12),s*6.5,67.6,23.85,amber,'metal',-.14);
            for(let i=0;i<6;i++){
              const x=s*(9+i*1.9),z=Math.sqrt(23.4**2-x*x)*.92;
              stroke(layer,[[x,70,z-.4],[x,71.5,z+.28],[x,73,z-.4]],.29,trim,'seat',3);
            }
          }
        }
        stroke(layer,[[0,33,22.6],[0,45,24.3],[0,56,23.55],[0,69,20.4]],1.55,midnight);
        if(!compact)for(let j=0;j<13;j++){
          const y=35+j*1.72;
          box(layer,0,y,25.74-.012*(y-46)**2,1.52,.74,.62,trim,'seat');
        }
        for(const s of [-1,1]){
          stroke(layer,[[s*19,41,16.75],[s*16,46,20.05],[s*10,51,21.94]],2.18,panel);
          stroke(layer,[[s*19,41,18.12],[s*16,46,21.66],[s*10,51,23.56]],.71,cream);
          stroke(layer,[[s*22,57,14.1],[s*18,59,17.35],[s*11,61,20.5],[s*2,62,22.4]],.84,trim);
          stroke(layer,[[s*6,70,22],[s*7.1,63,23.4],[s*5,55,24.7]],.81,cream);
          cyl(layer,s*5,54,24.9,1.16,1.28,4,amber,'metal',0,8);
          cyl(layer,s*6.5,67.6,22.7,1.87,1.87,1.8,amber,'metal',Math.PI/2-.16,10);
        }
        // A shooting star insignia on the back, repeated on the chest and zip.
        function star(x,y,z,r,color,turn=0){
          const path=new T.Shape();
          for(let i=0;i<10;i++){
            const a=i*Math.PI/5+turn,rad=i%2?r*.51:r;
            const px=Math.sin(a)*rad,py=Math.cos(a)*rad;
            if(i)path.lineTo(px,py);else path.moveTo(px,py);
          }
          path.closePath();
          return part(layer,new T.ExtrudeGeometry(path,{depth:.7,bevelEnabled:false}),x,y,z,color,'seat');
        }
        for(const s of [-1,1]){
          for(let j=0;j<3;j++){
            const x=20-j*2;
            stroke(layer,[[s*5,51-j*2.35,-24.3],[s*12,52-j*2.65,-21.85],[s*x,55-j*3.2,-23.6+x*x*.018]],1.05,j===1?amber:cream);
          }
        }
        for(const [z,r,c] of [[-23.6,11.05,cream],[-24.45,9.9,midnight],[-25.17,8.42,panel]])
          cyl(layer,0,49,z,r,r,1.41,c,'seat',Math.PI/2,32);
        star(0,49,-26.9,8.25,amber,-.12);
        star(0,49,-27.7,4.3,cream,-.12);
        cyl(layer,-13,56,20.95,5.75,5.75,1.45,midnight,'seat',Math.PI/2,20).rotation.z=.45;
        star(-13,56,21.99,5.13,amber,.09).rotation.y=-.45;
        part(layer,new T.TorusGeometry(1.85,.64,6,12),0,59,25.1,amber,'metal');
        box(layer,0,62,24.4,3.4,4,2,0xffda72,'metal',.6);
        // Cream piping and gilt cap above the wing badge, with two
        // darted seams below. Each follows the taper of the jacket.
        for(const s of [-1,1]){
          stroke(layer,[[s*4,40,23.65],[s*10,43,22.8],[s*19,50,17.3],[s*24,56,11.4]],.72,amber,'metal');
          stroke(layer,[[s*4,40.9,23.84],[s*10,44.4,22.9],[s*19,51.4,17.56],[s*24,57.4,11.54]],.39,cream);
        }
        part(layer,new T.TorusGeometry(5.76,.54,5,18),-13,56,21.91,amber,'metal').rotation.y=-.45;
        for(let j=0;j<3;j++){
          const x=11+j*2.56;
          const tick=box(layer,x,55.9,24.32-x*x*.0175,1.77,5.3-j,1,cream,'seat',0,0,-.27);
          tick.rotation.y=.44;
        }
      }
      for(let i=0;i<2;i++){
        const side=i?1:-1,leg=limbs[i],arm=limbs[i+2];
        leg.position.set(side*7.05,50.31,0);
        leg.scale.set(.69,1.82,.71);
        arm.position.set(side*16.9,85,0);
        arm.scale.set(.583,1.17,.603);
        // Gathered knees with shaded cuffs. Keep allocation low on the crowd.
        if(compact)cyl(leg,0,-9,0,9.9,7.3,26,denim,'seat');
        else{
          const pleats=[[7,-22],[8,-19],[8.3,-17],[7.7,-16],[8.6,-14],[8.3,-13],
            [7.8,-12],[8.65,-11],[8,-10.5],[8.9,-10],[8.6,-9],[9.4,-7],[9.6,-5],[10.3,1],[10.2,3]];
          const pant=new T.LatheGeometry(pleats.map(v=>new T.Vector2(...v)),16);
          const pos=pant.attributes.position,tint=new T.Color(denim),shades=[];
          for(let k=0;k<pos.count;k++){
            const y=pos.getY(k),knee=Math.exp(-(((y+10)/5)**2));
            const x=pos.getX(k),z=pos.getZ(k),fold=Math.sin(x*.43+y*3.4+z*.33)*knee;
            pos.setY(k,y+.114*knee*side*x+.25*fold);
            pos.setX(k,x*(1+.047*fold));
            pos.setZ(k,z*(1+.055*fold)+knee*1.28);
            const shade=(.93+.21*fold)*(1-.36*Math.max(0,-side*x/10))*(1-.37*T.MathUtils.smoothstep(y,-5,1));
            shades.push(tint.r*shade,tint.g*shade,tint.b*shade);
          }
          pant.setAttribute('color',new T.Float32BufferAttribute(shades,3));pant.computeVertexNormals();
          part(leg,pant,0,0,0,denim,'seat');
          stroke(leg,[[side*9.4,-1,2],[side*9.76,-5,1.8],[side*9.7,-9,1.6],[side*9.3,-16,1.2]],.48,amber);
        }
        cyl(leg,0,-19,0,8.1,8.4,3,cloth,'seat');
        cyl(leg,0,-21,0,8,8,4,cream,'seat');
        // Feet have a separate ankle pivot, a flat sole and a rounded toe box.
        const foot=group(leg,0,-22,0);leg.footJoint=foot;
        foot.scale.set(.97,.47,1.07);
        // High tops with wraparound outsoles, heel pulls and raised laces.
        box(foot,0,-10.7,4.1,19.8,2.7,28.4,midnight,'seat',1.25);
        box(foot,0,-8.75,4,20.1,4.5,28.6,cream,'seat',2.08);
        box(foot,0,-5.45,2,18.85,8.2,22.8,denim,'seat',3.65);
        oval(foot,0,-5.77,12.1,9.36,4.22,6.39,body,'seat',0,16);
        cyl(foot,0,-3,0,9.45,9.65,8,cloth,'seat');
        box(foot,0,-1,-9.7,4.1,9,2.5,amber,'seat',.92,.07);
        box(foot,0,-1,8.4,9,5,5,body,'seat',1.4,-.36);
        for(let j=0;j<3;j++)box(foot,0,.98-j*1.3,8+j*2.1,10.4,1.27,1.46,cream,'seat',.5,.24,j%2?.13:-.13);
        box(foot,side*9.44,-4.54,2.63,1.11,2.13,12,amber,'seat',0,-.31);
        // Sleeve folds follow the inside of the elbow into a ribbed cuff.
        const seam=[[7.3,-26],[8.6,-24],[9,-21],[8.4,-20],[9.8,-19],[9,-18],[10.1,-16],[9.55,-14],[10.4,-11],[10.5,-5],[9,2],[6.5,5],[1,6.4]];
        const sleeve=new T.LatheGeometry(seam.map(v=>new T.Vector2(...v)),compact?9:16);
        const v=sleeve.attributes.position,shades=[],tone=new T.Color(body);
        for(let j=0;j<v.count;j++){
          const x=v.getX(j),z=v.getZ(j),y=v.getY(j),bend=T.MathUtils.smoothstep(-y,12,23);
          const fold=Math.sin(.55*x+1.33*y-.2*z)*Math.exp(-(((y+18)*.23)**2));
          v.setXYZ(j,x*(1+.043*fold),y+.7*fold,z*(.995+.044*fold)+1.6*bend);
          const f=(.92+.19*fold)*(1-.43*Math.max(0,-side*x*.1));
          shades.push(f*tone.r,f*tone.g,f*tone.b);
        }
        sleeve.setAttribute('color',new T.Float32BufferAttribute(shades,3));
        sleeve.computeVertexNormals();part(arm,sleeve,0,0,0,0xffffff,'seat');
        // Follow the bent sleeve centre. Otherwise the red folds poke
        // through the winter trim at the front of the wrist.
        if(winter){
          const trim=[[6,-27.85],[9.3,-27.85],[10.45,-27.12],[10.92,-25.8],
            [11.03,-22.1],[10.7,-20.43],[9.6,-19.98],[7,-20.24]];
          const roll=new T.LatheGeometry(trim.map(p=>new T.Vector2(...p)),compact?10:18);
          part(arm,roll,0,0,1.54,snow,'seat');
        }else{
          cyl(arm,0,-23,1.48,9.43,8.9,7,denim,'seat');
          cyl(arm,0,-20,1.26,9.94,9.7,1.38,cream,'seat');
          cyl(arm,0,-22.36,1.48,9.64,9.45,.9,amber,'seat');
        }
        if(!av.outfit){
          oval(arm,0,-3.7,0,10.35,10.68,10.69,denim,'seat',0,16);
          // Padded shoulders with inset rank stripes on both sleeves.
          for(let j=0;j<2;j++)stroke(arm,[[side*9,-2-j*2,4],[side*5,-4-j*2,9.4],[0,-5-j*2,10.72],
            [-side*5,-4-j*2,9.4],[-side*9,-2-j*2,4]],.72,j?cream:amber,'seat',7);
          cyl(arm,0,-8.6,0,10.77,10.67,2.21,cream,'seat');
          cyl(arm,0,-11.3,0,10.71,10.58,1.4,amber,'seat');
        }
        if(winter){
          cyl(leg,0,-14,.48,10.55,10.1,5,snow,'seat');
          oval(arm,0,-30.6,2,6.1,6.2,7.1,red,'skin');
          oval(arm,-side*3.7,-30,7,3.2,3.7,3,red,'skin',side*.35);
        }else{
          // Slightly pronated palm, staggered knuckles and curled digits.
          const palm=oval(arm,0,-28.4,2,4.4,4.3,6.7,0xf4b48e,'skin',-.11*side,10);
          palm.rotation.y=-.28*side;
          for(let k=0;k<4;k++){
            const z=5.56-2.58*k,len=[4.65,5.27,4.9,3.72][k],x=(.7+.64*(k-1.5))*side;
            const digit=oval(arm,x,-30.6-len*.39,z,1.51,len*.67,1.55,
              k===3?0xe8a485:0xf9bf98,'skin',-.18*side,7);
            digit.rotation.x=.08*k;
            oval(arm,x-side*1.37,-30.4-len,z-.18*k,1.72,1.17,1.32,0xe9a883,'skin',-.6*side,6);
          }
          oval(arm,-side*3.4,-28.9,7.4,2,2.94,2.35,peach,'skin',-.37*side,9);
        }
        batch(foot);batch(leg);batch(arm);
      }
      batch(layer);
    }
    function pose(o,phase,moving,sitting,dancing,t,dt){
      const ease=1-Math.exp(-14*dt);
      o.stride+=(Number(moving)-o.stride)*ease;
      const f=o.stride;
      const step=Math.cos(phase)*f;
      o.inner.position.x=1.5*Math.sin(phase)*f;
      o.inner.rotation.z=step*.018;
      if(!sitting&&!dancing){
        o.armL.rotation.z=-.102;o.armR.rotation.z=.102;
      }
      if(!sitting&&!dancing){
        o.inner.rotation.x=.048*f;
        o.inner.position.y=f*(1.07-3.83*Math.sin(phase)**2);
        o.inner.rotation.y+=.073*step;
      }
      for(const [i,leg] of [o.legL,o.legR].entries()){
        const foot=leg.footJoint;
        const swing=step*(i===0?1:-1),lift=Math.max(0,swing);
        foot.position.y=-22+3.6*lift;
        foot.rotation.x=sitting?0:-leg.rotation.x*.78+lift*.31;
      }
      o.headG.rotation.x=(sitting?.07:0)-.08*f+.022*Math.sin(t*2.7+.2);
      o.headG.rotation.y=-.105*step+.045*Math.sin(t*1.64)*(1-f);
      // Hair and cape trail acceleration, then settle. A fixed rest length
      // is provided by each pivot. Substeps keep the springs stable at low FPS.
      const turn=Math.sin(o.faceAngle-(o.lastYaw??o.faceAngle));
      o.lastYaw=o.faceAngle;
      const sway=o.sway||(o.sway={x:0,z:0,vx:0,vz:0});
      const targetX=.04+f*(.24+.081*Math.sin(phase*2))+(dancing?.24+.17*Math.cos(t*7):0);
      const targetZ=.052*step+.018*Math.sin(t*2.7)+(dancing?.22*Math.sin(t*7):0);
      sway.vz=Math.max(-6,Math.min(6,sway.vz-turn*4.3));
      for(let left=dt;left>0;left-=1/90){
        const h=Math.min(1/90,left);
        sway.vx+=((targetX-sway.x)*118-15*sway.vx)*h;
        sway.vz+=((targetZ-sway.z)*125-13*sway.vz)*h;
        sway.x+=sway.vx*h;sway.z+=sway.vz*h;
      }
      for(const tail of o.tails){
        tail.rotation.x=sway.x;
        tail.rotation.z=sway.z+tail.userData.side*(.041+.35*sway.x);
      }
      if(o.capeObj){
        o.capeObj.group.rotation.x=.045+1.18*sway.x;
        o.capeObj.group.rotation.z=.66*sway.z;
      }
      const lid=Math.min(1,Math.abs(o.blinkT-.087)/.086);
      const scale=.043+.957*lid*lid*(3-2*lid);
      for(const eye of [o.eyeL,o.eyeR]){
        expression(eye,dancing&&Math.sin(t*3)>.45?0:scale);
      }
    }
    return {face,wardrobe,pose,expression};
  };
})();
