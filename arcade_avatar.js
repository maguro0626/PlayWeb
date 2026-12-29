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
    // Oval cross sections ordered from sole to top. Sharing vertices at the
    // back seam keeps the reflected room continuous around the silhouette.
    // Rows: height, half width, half depth, fore/aft, shade, lateral shift.
    function loft(p,rows,color,kind='seat',n=14,exponent=1){
      if(compact)n=Math.max(6,Math.floor(n*.62));
      const pos=[],col=[],ix=[],tone=new T.Color(color);
      const rounded=v=>Math.sign(v)*Math.pow(Math.abs(v),exponent);
      for(const [i,[y,w,d,z,ao=1,x=0]] of rows.entries()){
        for(let j=0;j<n;j++){
          const a=2*Math.PI*j/n,c=rounded(Math.cos(a));
          pos.push(x+w*rounded(Math.sin(a)),y,z+d*c);
          const light=ao*(.93+.07*c);
          col.push(tone.r*light,tone.g*light,tone.b*light);
          if(i){
            const k=i*n+j,b=i*n+(j+1)%n;
            ix.push(k-n,b-n,k,k,b-n,b);
          }
        }
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      g.setAttribute('color',new T.Float32BufferAttribute(col,3));
      g.setIndex(ix);g.computeVertexNormals();
      return part(p,g,0,0,0,0xffffff,kind);
    }
    // Cross-sections follow the curve. Taper towards a rounded point while
    // preserving the flatter cross-section of a combed lock of hair.
    function lock(p,points,w,d,color,side=0){
      const path=new T.CatmullRomCurve3(points.map(a=>V(...a)));
      const pos=[],comb=[],idx=[],guide=V(Math.cos(side),0,-Math.sin(side));
      const count=compact?6:12,around=compact?5:9,tints=[];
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
          const value=(.48+.7*Math.sin(Math.PI*t))*(.87+.19*Math.sin(5*a+t)+.09*Math.cos(3*a-t));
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
        if(!compact&&!clipped){
          // Narrow off-axis pieces break the repeated comb pattern at
          // the temples and along the part, clear of the headset band.
          swoop([[2,29,9],[6,22,25],[4.7,16,30.6],[-2.7,5.53,28.26]],1.07,1.06,light);
          swoop([[3,28,9],[10.8,21,24.6],[11.6,15,27.76],[5.78,8.75,26.82]],1.57,1.07,hair);
          swoop([[-3,28,10],[-6.9,22,23.1],[-10.4,15.58,28],[-18.9,6.91,21]],1.26,.72,light);
          for(const s of [-1,1])
            swoop([[s*12,21,17],[s*22,11,21],[s*22.78,1.21,20],[s*19.93,-8.1,17.34]],1.36,.82,hair);
        }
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
        [.02,.02,0,.38,ink,ink],[2.59,3.9,0,.55,0x110e22,0x2b1231],
        [2.74,4.11,0,.5,0x181429,mid],[3.64,5.34,0,.03,deep,bright],
        [3.84,5.61,0,.05,deep,mid],[4.01,5.95,0,.07,0x171229,0x2e1634],
        [4.12,6.05,0,.07,0x170f27,0x41213e],[4.21,6.18,.09,.05,0xf4ddcc,0xfffdf4],
        [6.51,6.51,.35,.1,0xedcfbb,0xfff9ed],[6.68,6.87,.35,.23,ink,0x723948],
        [6.84,7.15,.35,.49,ink,0x793e45]
      ];
      const pos=[],col=[],indices=[],N=compact?16:32;
      const front=(x,y)=>1.89-.033*x*x-.035*y*y;
      for(const [r,row] of rows.entries()){
        const [w,h,dx,dy,top,low]=row,base=new T.Color(top),lit=new T.Color(low);
        for(let j=0;j<N;j++){
          const a=j*Math.PI*2/N,b=Math.sin(a);
          const x=w*Math.cos(a)*(1-.07*b)+side*dx,y=h*b*(r>6?.59+.39*Math.abs(b):1)+dy+.088*side*x;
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
      gloss(-1.8,2.93,.91,1.28,0xfff8de);
      gloss(.46,4.01,.55,.6,0xacffff);
      gloss(2.4,-1.72,.46,.67,0xfff4ff);
      gloss(-.98,-4.36,.91,.37,bright);
    }
    // Fine features are swept across a curved guide. Tapering both ends
    // avoids round stroke caps on the brow, eyelids and mouth corners.
    function sweep(parent,points,r,color,kind='skin'){
      const path=new T.CatmullRomCurve3(points.map(a=>V(...a)));
      const steps=compact?7:15,n=compact?4:6;
      const g=new T.TubeGeometry(path,steps,r,n,false),v=g.attributes.position;
      for(let i=0;i<=steps;i++){
        const t=i/steps,c=path.getPointAt(t),w=.03+.97*Math.pow(Math.sin(t*Math.PI),.54);
        for(let j=i*(n+1);j<(i+1)*(n+1);j++)
          v.setXYZ(j,c.x+(v.getX(j)-c.x)*w,c.y+(v.getY(j)-c.y)*w,c.z+(v.getZ(j)-c.z)*w);
      }
      g.computeVertexNormals();
      part(parent,g,0,0,0,color,kind);
    }
    function expression(eye,open){
      const [lens,closed]=eye.children;
      closed.visible=open<.19;lens.visible=!closed.visible;
      lens.scale.y=.24+.76*open;
      lens.position.y=(open-1)*.75;
      // The studio clone shares vertex buffers with the live rig. Animate
      // its local transform only. An ordinary blink keeps the smile at rest.
      if(eye.userData.lips!=null){
        const lips=eye.parent.children[eye.userData.lips];
        const smile=open===0;
        lips.scale.set(smile?1.13:1,smile?1.35:1,1);
        lips.position.y=smile?-12.78:-13.31;
      }
    }
    function face(head,av,hair,style){
      // Preserve the local coordinate system of hats, glasses and hair.
      head.position.y=110.85;
      head.scale.set(.563,.554,.552);
      const features=group(head);
      // Rounded cheeks, softened chin, flattened eye sockets. Blush is baked
      // into skin vertices so that it follows the silhouette in profile.
      const geo=new T.SphereGeometry(1,compact?24:60,compact?16:44),a=geo.attributes.position;
      const colors=[];
      for(let i=0;i<a.count;i++){
        const x=a.getX(i),y=a.getY(i),z=a.getZ(i);
        const wide=.866+.071*Math.exp(-((y+.24)**2)*9)-.196*Math.max(0,-y);
        const X=x*27.9*wide,Y=y*(y<0?29.2:27);
        const bell=x=>Math.exp(-x*x),hx=Math.abs(X);
        const orbit=bell((hx-9.55)/6.8),ridge=bell(X/3.22)*bell((Y+1.6)/8.8);
        const bridge=3.23*ridge+4.19*bell(X/3.17)*bell((Y+6.8)/2.75)
          +1.68*bell((hx-2.63)/1.82)*bell((Y+7.53)/1.81);
        // Separate the malar plane, philtrum, chin pad and recessed orbit.
        // Project the jaw forward at the poles, not just at the equator.
        const jaw=9.8*bell((Y+29.8)/9.3);
        const structure=2*orbit*bell((Y-6)/3.25)-1.8*orbit*bell(Y/4)
          +bridge+2.14*bell(X/8.4)*bell((Y+21.8)/4.6)
          +2.46*bell(X/7.7)*bell((Y+13.2)/3.9)-.37*bell(X/1.08)*bell((Y+10.7)/2.1)
          +1.59*bell((hx-13)/6.9)*bell((Y+5)/4.9);
        const Z=z*(z>0?26.5:25.8)+Math.max(0,z)*(2.58*x*x+structure)+jaw;
        a.setXYZ(i,X,Y,Z);
        const c=new T.Color(0xffcaa6);
        const warmth=Math.exp(-(((Math.abs(X)-15)/6)**2+((Y+6.2)/3.9)**2));
        if(Z>0){
          c.lerp(new T.Color(0xe57c69),warmth*.59);
          const fringe=9+.2*X+3*Math.sin(.24*X);
          c.multiplyScalar(1-.22*orbit*bell((Y-1.6)/5)-.24*bell((Y+8.76)/1.42)*bell(X/4));
          c.multiplyScalar(1-.19*bell((Y+16.25)/1.62)*bell(X/4.79)-.22*bell((Y-fringe)/3.76));
          c.lerp(new T.Color(0xe3745a),.18*bell((Y+6.3)/3.16)*bell(X/3.8));
          c.multiplyScalar(1-.21*Math.max(0,y+.05)-.12*Math.max(0,-y-.65));
        }
        colors.push(c.r,c.g,c.b);
      }
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
      part(features,geo,0,0,0,0xffffff,'skin');
      const eyes=[];
      for(const s of [-1,1]){
        const eye=group(head,s*9.3,.31,23.44);
        eye.scale.set(.93,.734,1.03);
        eye.rotation.y=s*.37;eyes.push(eye);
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
        sweep(features,[[3.63*s,5.94,27.49],[6.27*s,6.62,26.98],[10.04*s,7.43,25.93],
          [13.85*s,7.55,23.27],[17.04*s,5.68,19.54]],.87,brow,'seat');
        if(!compact){
          sweep(features,[[4.18*s,2.4,26.16],[7.56*s,4.4,25.99],[11.08*s,4.59,24.64],
            [14.25*s,3.31,21.54],[15.76*s,1.55,20.38]],.27,0xa56652);
          sweep(features,[[5.37*s,-1.68,25.74],[8.57*s,-3.1,24.7],[12.1*s,-3.02,23.45],
            [15.17*s,-1.14,21.46]],.37,0xffd0a7);
        }
        oval(features,26.2*s,-3,.3,4.6,6.8,4.9,peach,'skin');
        oval(features,28*s,-3,3.7,2.3,3.8,1.7,0xe5866c,'skin');
        if(!av.acc && style!=='normal')oval(features,s*28.2,-9,3,1.8,1.8,1.8,amber,'metal');

      }
      if(compact)oval(features,0,-5.7,27.3,2.45,2.88,2.71,0xefbb99,'skin',0,10);
      for(const s of [-1,1]){
        oval(features,s*1.94,-8.24,29.4,.72,.34,.36,0xa65b46,'skin',s*.22,8);
      }
      const lips=group(head,0,-13.31,0);
      eyes[1].userData.lips=head.children.indexOf(lips);
      for(const s of [-1,1]){
        sweep(lips,[[0,.28,26.86],[s*1.83,.64,26.69],[s*3.81,.46,26.05],
          [s*5.96,1.06,24.94]],.64,0xb95e52);
      }
      sweep(lips,[[-5.84,.9,24.92],[-3.51,-.78,25.72],[0,-1.07,26.34],
        [3.51,-.78,25.72],[5.84,.9,24.92]],.92,0xe78e75);
      sweep(lips,[[-6.19,1.25,24.87],[-3.42,-.02,26.41],[0,-.18,27.13],
        [3.42,-.02,26.41],[6.19,1.25,24.87]],.37,0x5f2826);
      batch(lips);
      if(av.outfit===18)bauble(features,0,-4.5,27.8,4.5,0xe20c22);
      batch(features);
      crown(head,hair,style,av);
      return eyes;
    }
    // Keep the saved colours and every outfit-specific prop. Re-cut the
    // shared bodice, bib, belt and flared skirt to the taller bind pose.
    function tailor(layer,piece,body){
      const {geometry:g,material,position}=piece;
      if(!g||!material?.color)return false;
      const tone=material.color.getHex(),y=position.y;
      if(g.type==='SphereGeometry'&&g.parameters.radius===27&&y===58){
        loft(layer,[[29,0,0,0,.46],[29,22.1,19.6,0,.61],[31,24.9,21.5,0,.89],
          [35,25.4,21.9,0],[38,25.25,21.76,0,.76],[44,24.96,21.8,0,.68],
          [47,25.9,22.26,0,.78],[48.6,26.13,22.45,0,1.03],[50.4,25.69,22.18,.14],
          [57,26,22.6,.15],[64,26.58,22.11,.54],[69,25.88,21.5,.22,.89],
          [73,23.1,19.8,0,.77],[76,19.86,17.2,0,.65],[79,9.46,9,0,.51],[80,0,0,0,.41]],body,'seat',26);
        band(layer,32.2,24.9,.62,mix(body,cream,.18),'seat',.864);
      }else if(g.type==='SphereGeometry'&&g.parameters.radius===20&&y===54){
        // A sewn contrast panel conforms to the coat at every row.
        const bib=new T.PlaneGeometry(1,1,compact?8:16,compact?5:11);
        const a=bib.attributes.position,colors=[],c=new T.Color(tone);
        for(let i=0;i<a.count;i++){
          const u=2*a.getX(i),v=.5+a.getY(i);
          const phi=u*(.39+.18*Math.sin(Math.PI*v));
          const y=45+v*30-3.7*u*u*v;
          const z=(23.09-.021*Math.max(0,y-62)**2)*Math.cos(phi);
          a.setXYZ(i,26.53*Math.sin(phi),y,z);
          const f=(1-.16*Math.abs(u)**4)*(.64+.36*Math.sin(Math.PI*v));
          colors.push(f*c.r,f*c.g,f*c.b);
        }
        bib.setAttribute('color',new T.Float32BufferAttribute(colors,3));bib.computeVertexNormals();
        part(layer,bib,0,0,.32,tone,'seat');
      }else if(g.type==='CylinderGeometry'&&g.parameters.radiusTop===26.5&&y===42){
        const h=g.parameters.height/2;
        loft(layer,[[42-h-.5,25.3,22,0,.53],[42-h,27.16,24.13,0,.85],
          [43-h,27.4,24.2,0,1],[41+h,27.12,24,0,1],[42+h,26.67,23.83,0,.92],
          [42.32+h,24.8,21,0,.66]],tone,'seat',28);
        band(layer,43.28-h,27.34,.36,mix(tone,cream,.22),'seat',.889);
      }else if(g.type==='BoxGeometry'&&y===42&&g.parameters.width===11){
        box(layer,0,42,24.55,11,7.88,3.27,tone,'metal',1.21);
        box(layer,0,42,26.12,7,4,.86,midnight,'seat',.39);
        box(layer,2.53,42,26.76,4.84,1,.89,tone,'metal',.33);
      }else if(g.type==='CylinderGeometry'&&g.parameters.radiusBottom===40&&y===34){
        const skirt=new T.CylinderGeometry(25,40,30,compact?30:60,5,true);
        const v=skirt.attributes.position,tint=new T.Color(tone),colors=[];
        for(let i=0;i<v.count;i++){
          const x=v.getX(i),y=v.getY(i),z=v.getZ(i),t=.5-y/30;
          const pleat=Math.cos(10*Math.atan2(x,z)+t*.4);
          const r=1+t*(.052*pleat-.062);
          v.setXYZ(i,x*r,y+.61*t*pleat,z*r*.88);
          const light=(.85+.19*t*pleat)*(1-.4*(1-t)**4);
          colors.push(light*tint.r,light*tint.g,light*tint.b);
        }
        skirt.setAttribute('color',new T.Float32BufferAttribute(colors,3));skirt.computeVertexNormals();
        part(layer,skirt,0,34,0,tone,'seat');
      }else return false;
      return true;
    }
    function wardrobe(inner,limbs,av,body){
      // Lean along the direction of travel so the sole contact calculation
      // remains valid while turning, including a full turn on the spot.
      inner.rotation.order='YXZ';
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
      const fitted=group(inner),layer=group(inner);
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
        }else if(!tailor(layer,piece,body))fitted.add(piece);
      }
      fit(layer);
      // The jaw casts a warm shadow on the throat. Flare the base into the
      // clavicles so a turned head doesn't reveal the inside of the collar.
      loft(layer,[[72,18,14,0,.36],[75,13.3,10.9,-1,.44],[78,9.1,8.1,-1,.65],
        [80.7,7.4,7.2,-1.4,.79],[84.4,6.46,7,-1.5,.64],[87,6.52,7.5,-1.65,.45],
        [90,7.7,8,-1.9,.35],[94,8.65,8.45,-1.7,.42]],0xe3a783,'skin',20);
      const winter=av.outfit>=17&&av.outfit<=19;
      if(winter){
        winterCoat(layer,av.outfit,body);
        loft(layer,[[73,18.8,16,0,.68],[75,16.87,15.4,0,.83],
          [77.3,12.98,11.64,0,.97],[78.76,10.52,9.58,0,.83],[79,7.7,7.5,0,.62]],av.outfit===17?snow:red);
      }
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
        const hoodBack=oval(layer,0,71.7,-14,23.8,10.2,16,body,'seat',0,24);
        const hoodPos=hoodBack.geometry.attributes.position,lining=[],tint=new T.Color(body);
        for(let j=0;j<hoodPos.count;j++){
          const c=tint.clone().lerp(new T.Color(midnight),T.MathUtils.smoothstep(hoodPos.getZ(j),-.12,.45));
          lining.push(c.r,c.g,c.b);
        }
        hoodBack.geometry.setAttribute('color',new T.Float32BufferAttribute(lining,3));
        stroke(layer,[[-24,72,-17],[-19,66,-23],[0,60.6,-28],[19,66,-23],[24,72,-17]],1.22,trim,'seat',18);
        for(const [radius,tube,y,c] of [[20,5.8,72,midnight],[21,3.6,73,trim],[19.5,3.88,74.7,panel]]){
          const hood=part(layer,new T.TorusGeometry(radius,tube,7,32),0,y,0,c,'seat',Math.PI/2+.16);
          hood.scale.y=.92;
        }
        // Recessed, rolled turtleneck. The inner knit bridges the padded
        // hood and the smaller neckline even at the steep camera angle.
        loft(layer,[[70,21,19,0,.45],[75,19.5,18,-.3,.6],[76.2,17,15,0,.68],
          [76.7,12,10.8,-.2,.82],[77.8,10.3,9.9,-.8,.95],[78.27,9.7,9.3,-.9,.86],
          [78.69,8.9,8.5,-1,.77],[78.4,7.3,7.2,-1,.43],[76,6.66,6.67,-1,.32]],midnight,'seat',28);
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
        leg.position.set(side*7.46,50.31,0);
        // Place the pivot in world proportions, outside the nonuniform
        // trouser scale. The studio resets this same joint to (0,-22,0).
        const thigh=group(leg),knee=group(leg,0,-22,0),calf=group(knee,0,22,0);
        leg.footJoint=knee;
        thigh.scale.set(.69,1.82,.71);calf.scale.copy(thigh.scale);
        arm.position.set(side*16.9,85,0);
        arm.scale.set(.583,1.17,.603);
        // Two overlapping cuts of denim keep the kneecap covered through
        // a sitting bend. Darts taper to the ankle instead of floating off it.
        const trouser=(parent,rows)=>{
          const pant=new T.LatheGeometry(rows.map(v=>new T.Vector2(...v)),compact?9:18);
          const pos=pant.attributes.position,tint=new T.Color(denim),shades=[];
          for(let k=0;k<pos.count;k++){
            const y=pos.getY(k),gather=Math.exp(-(((y+12)/4)**2));
            const x=pos.getX(k),z=pos.getZ(k),fold=Math.sin(x*.43+y*3.4+z*.33)*gather;
            pos.setY(k,y+.075*gather*side*x+.15*fold);
            pos.setX(k,x*(1+.043*fold));
            pos.setZ(k,z*(1.09+.053*fold)+gather*.36);
            const shade=(.92+.22*fold)*(1-.43*Math.max(0,-side*x/10))*(1-.48*T.MathUtils.smoothstep(y,-5,1));
            shades.push(tint.r*shade,tint.g*shade,tint.b*shade);
          }
          pant.setAttribute('color',new T.Float32BufferAttribute(shades,3));pant.computeVertexNormals();
          part(parent,pant,0,0,0,denim,'seat');
        };
        trouser(thigh,compact?[[0,-14],[8,-12],[10.6,3]]:
          [[0,-15.25],[5,-14.47],[7.7,-13.5],[8.33,-12],[8.5,-11],[8,-10.5],
            [8.9,-10],[8.6,-9],[9.4,-7],[9.6,-5],[10.6,1],[10.4,3]]);
        trouser(calf,compact?[[7,-22],[8.1,-12],[0,-10]]:
          [[6.9,-22],[7.2,-19],[7.55,-17],[7.28,-16],[8.3,-14.4],[7.8,-13.7],
            [8.14,-12.5],[7.9,-11.5],[6,-10.4],[0,-9.22]]);
        if(!compact){
          stroke(thigh,[[side*10.23,0,2],[side*9.36,-5,1.8],[side*9.21,-7,1.4],[side*8.52,-9.4,1.5]],.42,amber);
          stroke(calf,[[side*7.72,-13,1.7],[side*8.1,-14.43,1.64],[side*7.37,-17,1.5],[side*7.15,-19,1.6]],.4,cloth);
        }
        loft(calf,[[-20.46,7.93,8.38,0,.88],[-20.21,8.21,8.7,0,1],[-17.92,8.46,9.22,0,1],
          [-17.43,8.4,9.07,0,.96],[-17.23,7.7,8.29,0,.78],[-17.16,6.69,7.53,0,.57]],cloth);
        cyl(calf,0,-21,0,7.69,7.8,4,cream,'seat');
        // A last with a raised toe, padded tongue and double welt. The
        // rear loop, laces and side flash follow the curved upper.
        const foot=group(calf,0,-22,0);
        foot.scale.set(.97,.47,1.07);foot.rotation.y=side*.095;
        loft(foot,[[-12,.03,.03,3],[-12,8.76,13.7,3.8,.57],[-11.6,9.54,14.3,3.9],
          [-10.36,9.83,14.87,4],[-9.85,9.5,14.5,4]],midnight,'seat',24,.73);
        loft(foot,[[-10.46,9.74,14.7,4,.64],[-9.94,9.95,15,4],[-7.88,9.91,15,4],
          [-7.13,9.49,14.93,4,.9],[-7,9,14.5,4,.75]],cream,'seat',24,.73);
        loft(foot,[[-8,9.32,14.55,4,.65],[-6.7,9.55,13.84,3.58],[-4.66,9.34,12.46,2.69],
          [-3.31,8.86,11.72,2],[-1.66,8.65,10.95,1.36],[.78,8.67,9.6,.1],
          [1.64,8.14,8.86,0],[1.72,7.3,7.8,0,.62]],cloth,'seat',24,.78);
        oval(foot,0,-5.88,11.73,9.13,3.55,7.43,body,'seat',0,18);
        box(foot,0,-1,-9.97,4.1,9,2.5,amber,'seat',.92,.07);
        oval(foot,0,-1.02,8.9,5.69,3.57,4.15,body,'seat',0,12);
        for(let j=0;j<3;j++){
          const y=.77-j*1.33,z=9.68+j*2.55;
          stroke(foot,[[-5.35,y-.87,z-.7],[0,y+.54,z+.55],[5.35,y-.87,z-.7]],.67,cream,'seat',6);
        }
        if(!compact)for(let k=0;k<3;k++){
          const y=.4-k*1.31,z=9.33+k*2.53;
          for(const s of [-1,1])oval(foot,s*5.03,y-.1,z,.94,.7,.97,amber,'seat',0,7);
        }
        stroke(foot,[[side*8.2,-4.5,-6.31],[side*9.4,-5.34,-.4],[side*9.3,-3.67,5.7],[side*8.7,-2.74,8.5]],.92,amber);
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
          cyl(calf,0,-14,.48,10.55,10.1,5,snow,'seat');
          oval(arm,0,-30.6,2,6.1,6.2,7.1,red,'skin');
          oval(arm,-side*3.7,-30,7,3.2,3.7,3,red,'skin',side*.35);
        }else{
          // Build up a flattened hand from the wrist, with uneven knuckles
          // and a progressive curl towards the palm on each fingertip.
          const hand=group(arm,0,-27,1.84);
          hand.rotation.y=-side*.24;
          loft(hand,[[-4.33,1.3,3.7,.15,.71],[-3.72,2.64,5.18,.25,.82],
            [-2.15,3.4,5.83,.2,1],[.1,3.56,5.35,.5,.94],[1.6,3.49,4.53,.29,.59],
            [2.7,3.28,4.25,0,.48]],0xf3b18b,'skin',12);
          for(let k=0;k<4;k++){
            const z=3.99-2.57*k,len=[5.27,5.8,5.22,4.18][k],bend=side*(1.7+.38*k);
            const digit=loft(hand,[[-len,.03,.03,0,.64,-bend],[-len+.42,.87,.94,.02,.83,-bend],
              [-len+1.06,1.16,1.2,.15,.92,-bend*.73],[-.49*len,1.37,1.23,.21,1,.02],
              [-.32*len,1.3,1.23,.24,.9,.38*side],[0,1.52,1.37,.18,1,.23*side],
              [1.8,1.22,1.31,.11,.84]],0xf6b68f,'skin',8);
            digit.position.set(side*.9,-2.91,z);
          }
          loft(hand,[[-5.89,.07,.07,5.04,.68,-side*4.9],[-5.53,1.04,1.06,5.26,.96,-side*4.7],
            [-4.45,1.57,1.69,5.73,1,-side*4.03],[-2.09,1.9,1.96,5.37,1,-side*3.11],
            [.29,2.09,2.09,3.98,.86,-side*1.79],[1.6,1.4,1.67,2.5,.6,-side]],0xf6b58b,'skin',10);
          batch(hand);
        }
        batch(foot);batch(thigh);batch(calf);batch(arm);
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
        o.inner.rotation.y+=.073*step;
      }
      let contact=Infinity;
      for(const [i,leg] of [o.legL,o.legR].entries()){
        const knee=leg.footJoint;
        // The returning shin folds during swing. Straighten on the planted
        // half of the cycle, and tuck the lower legs under a seated player.
        const lift=Math.max(0,step*(i===0?-1:1));
        const bend=sitting?1.27:dancing?.34*(1+Math.sin(t*7)):.84*lift*lift;
        knee.rotation.x=bend;
        if(moving&&!sitting&&!dancing)leg.rotation.x-=.54*bend;
        if(!sitting&&!dancing){
          // Project the front and rear contact points of the outsole onto
          // the floor. Lift the whole rig, keeping both legs at full length.
          const thigh=leg.rotation.x+o.inner.rotation.x,shin=thigh+bend;
          const tilt=Math.sin(shin);
          const bottom=leg.position.y*Math.cos(o.inner.rotation.x)+leg.position.x*Math.sin(o.inner.rotation.z)
            -22*Math.cos(thigh)-28.305*Math.cos(shin)-Math.max(13.31*tilt,-7.53*tilt);
          contact=Math.min(contact,bottom);
        }
      }
      if(!sitting&&!dancing)o.inner.position.y=-f*contact;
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
