/* PlayWeb · Daybreak expedition. Original, metre-scale skinned character.
 * Local -Z faces forward. Each article is lofted in the same bind pose,
 * so adjoining cloth panels share the same joint interpolation. */
(function () {
  'use strict';
  window.PWTraveller = function PWTraveller(T) {
    const pi=Math.PI, tau=pi*2, {sin,cos,abs,sqrt,max,min,pow}=Math;
    const sat=x=>max(0,min(1,x)), smooth=x=>sat(x)**2*(3-2*sat(x));
    const shape=(v,e)=>Math.sign(v)*pow(abs(v),e);
    let seed=18506;
    const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
    const root=new T.Group(), bones=[];
    root.name='Expedition traveller';
    function joint(name,parent,x,y,z) {
      const j=new T.Bone();
      j.name=name;
      j.rest=new T.Vector3(x,y,z);
      j.position.copy(j.rest);
      if(parent)j.position.sub(parent.rest);
      (parent||root).add(j);
      j.number=bones.length;
      bones.push(j);
      return j;
    }
    const hip=joint('Pelvis',null,0,.938,0);
    const chest=joint('Spine',hip,0,1.04,0);
    const head=joint('Neck',chest,0,1.523,-.023);
    const pack=joint('Rucksack',chest,0,1.38,.09);
    const limbs=[-1,1].map(s=>{
      const side=s===1?'L':'R';
      const thigh=joint('UpperLeg.'+side,hip,s*.094,.938,0);
      const shin=joint('LowerLeg.'+side,thigh,s*.094,.516,0);
      const foot=joint('Boot.'+side,shin,s*.094,.092,0);
      const upper=joint('Arm.'+side,chest,s*.207,1.438,-.01);
      const fore=joint('Forearm.'+side,upper,s*.259,1.123,.013);
      return {s,thigh,shin,foot,upper,fore};
    });
    const pos=[],colors=[],indices=[[],[],[],[]],joints=[],weights=[],uv=[];
    const palette=new Map();
    let skin=chest,mat=0;
    const blend=(a,b,y0,y1)=>({a,b,y0,y1});
    function vertex(x,y,z,col,value,u,v) {
      pos.push(x,y,z);
      let c=palette.get(col);
      if(!c){c=new T.Color(col);palette.set(col,c)}
      colors.push(c.r*value,c.g*value,c.b*value);
      if(skin.a){
        const w=smooth((y-skin.y0)/(skin.y1-skin.y0));
        joints.push(skin.a.number,skin.b.number,0,0);
        weights.push(1-w,w,0,0);
      } else {
        joints.push(skin.number,0,0,0);
        weights.push(1,0,0,0);
      }
      uv.push(u,v);
    }
    function grid(rows,cols,sample,closed=true) {
      const idx=indices[mat],start=pos.length/3;
      for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
        const k=start+i*cols+j,l=k+(j===cols-1?1-cols:1);
        sample(i,j,j/(closed?cols:cols-1));
        if(i>0&&(closed||j!==cols-1))idx.push(k-cols,l-cols,k,l-cols,l,k);
      }
    }
    // Rows: height, half-width, depth radius, rear offset, lateral offset,
    // baked occlusion and the exponent of the rounded cross section.
    function loft(col,rows,n=16,warp) {
      grid(rows.length,n,(i,j,t)=>{
        const [y,w,d,z=0,x=0,shade=1,e=1]=rows[i],a=t*tau;
        const h=shape(sin(a),e),f=shape(cos(a),e);
        const q=[x+w*h,y,z+d*f,shade,col];
        if(warp)warp(q,h,f,a,i);
        vertex(q[0],q[1],q[2],q[4],q[3],(q[0]+q[2]*.57)*7.4,(q[1]-q[2]*.07)*7.4);
      });
    }
    function oval(col,x,y,z,w,h,d,n=10,r=6,shade=1){
      const rows=[];
      for(let i=0;i<=r;i++){
        const a=(i/r-.5)*pi;
        rows.push([y+h*sin(a),w*cos(a),d*cos(a),z,x,shade*(.88+.12*sin(a))]);
      }
      loft(col,rows,n);
    }
    function slab(col,x,y,z,w,h,d,b=.18,shade=1){
      const body=h*(.5-b);
      const rows=[[0,.5,.4],[.04,.74,.63],[.24,.92,.87],[.5,1,1]];
      loft(col,[
        ...rows.map(([l,f,v])=>[y-h*.5+2*l*h*b,f*w*.5,f*d*.5,z,x,v*shade,.34]),
        ...rows.slice().reverse().map(([l,f,v])=>[y+h*.5-2*l*h*b,f*w*.5,f*d*.5,z,x,shade*(.8+.2*v),.34])
      ],12);
    }
    // Parallel transport keeps straps and hair locks from twisting on turns.
    function cord(col,pts,r,n=6,ratio=1,shade=1) {
      const axis=new T.Vector3(),lateral=new T.Vector3(),normal=new T.Vector3();
      grid(pts.length,n,(i,j,t)=>{
        const p=pts[i];
        if(!j) {
          const a=pts[max(0,i-1)],b=pts[min(pts.length-1,i+1)];
          axis.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
          if(i===0){if(abs(axis.x)<.94)lateral.set(1,0,0);else lateral.set(0,1,0)}
          normal.crossVectors(lateral,axis).normalize();
          lateral.crossVectors(axis,normal);
        }
        const size=p[3]??r,x=sin(t*tau)*size,z=cos(t*tau)*size*ratio;
        vertex(p[0]+x*lateral.x+z*normal.x,p[1]+x*lateral.y+z*normal.y,p[2]+x*lateral.z+z*normal.z,col,shade*(p[4]??1),t,.17*i);
      });
    }
    const cloth=0xd1bda0,shadeCloth=0xa79277,light=0xe3d1b3,canvas=0xb19b78,web=0x78664b;
    const jacket=0x252327,cuff=0x383333,hide=0x4e392c,leather=0x614631,boot=0x2e2724;
    const flesh=0xc88760,lip=0x994e3d,bronze=0xb29462,lining=0x685849;
    // High waisted trousers, offset pleats and the folds above the heel.
    skin=hip;
    loft(cloth,[[.829,.105,.045,0,0,.58],[.867,.153,.092,.006,0,.78],[.91,.168,.117,.013],[.945,.168,.128,.012],[.983,.16,.114,.005,0,.93],[1.027,.153,.101,.005,0,.56]],24);
    loft(hide,[[.984,.166,.117,.007],[.989,.17,.12,.007],[1.016,.167,.114,.005],[1.02,.161,.109,.005]],24);
    mat=3;slab(bronze,0,1.001,-.116,.053,.033,.009);mat=0;
    for(const {s,thigh,shin,foot} of limbs) {
      const x=s*.094;
      skin=blend(shin,thigh,.434,.601);
      const creases=(q,h,f,a)=>{
        const y=q[1],m=sin(y*55+s*2),g=.5+.5*sin(y*92+s*h*2.9+f*s*1.9);
        const w=.6+1.6*max(0,1-abs(y-.51)*10)+1.6*max(0,1-abs(y-.18)*11);
        const v=(.0032*sin(a*5+m*.6+y*5)+.0018*cos(a*9+y*2+s)+.003*(g-.5)*w);
        q[0]+=v*h;
        q[2]+=v*f;
        q[1]+=.005*cos(a*2.8+y*22)*w;
        q[3]*=(.88+v*15+.09*g)*(1-.4*sat((y-.55)*3)*sat(-h*s*2-1));
      };
      const legRows=[
        [.115,.055,.058,.014,.63],[.124,.067,.073,.009,.85],[.144,.065,.069,.008,1],[.151,.061,.062,.006,.76],
        [.166,.074,.072,.007,1.04],[.18,.067,.067,.009,.94],[.19,.068,.061,.005,.85],[.211,.07,.068,.006,1.03],
        [.259,.065,.067,.009,1],[.318,.069,.077,.012,1],[.372,.073,.08,.01,1],[.414,.07,.072,.003,.98],
        [.441,.069,.069,-.003,.91],[.459,.072,.07,-.008,.99],[.481,.07,.068,-.01,.82],
        [.502,.077,.077,-.01,1.06],[.525,.072,.071,-.008,.95],[.545,.075,.076,-.007,1.02],[.562,.076,.074,-.005,.88],
        [.581,.077,.079,-.003,.99],[.612,.079,.08,-.005,1],[.667,.082,.087,-.005,1],[.728,.085,.095,-.006,1],
        [.778,.087,.102,-.005,.99],[.811,.088,.103,-.001,.88],[.833,.09,.109,.002,.97],[.863,.091,.112,.006,.92],
        [.89,.09,.112,.006,.9],[.925,.081,.099,.006,.94],[.952,.069,.093,.003,.86]
      ].map(([y,w,d,z,a])=>[y,w,d,z,x-s*max(0,y-.58)*.057,a,.91]);
      loft(cloth,legRows,20,creases);
      cord(shadeCloth,legRows.map(([y,w,d,z,c])=>[c+w*s,y,z]),.0015,4);
      // Bellows pocket, flap and side button.
      skin=thigh;
      slab(shadeCloth,s*.163,.708,-.003,.038,.153,.134,.1);
      slab(cloth,s*.174,.71,-.007,.032,.146,.128,.12);
      slab(shadeCloth,s*.183,.75,-.006,.027,.04,.136,.15);
      slab(cloth,s*.186,.756,-.006,.026,.036,.135,.14);
      mat=3;oval(bronze,s*.199,.754,-.007,.002,.005,.005,6,4);mat=0;
      skin=foot;mat=1;
      // Boots. The toe box is broader than the heel, with a raised sole tip.
      const tread=(q,h,f)=>{q[0]+=h*(-f*.009+.005);q[1]+=.017*pow(max(0,-f),6)};
      loft(boot,[[.002,.048,.137,-.059,x,.42,.53],[.006,.052,.14,-.059,x,.72,.53],[.027,.052,.14,-.059,x,.84,.54],[.031,.05,.138,-.059,x,1,.55]],20,tread);
      loft(leather,[[.028,.05,.138,-.059,x,.89,.53],[.038,.051,.138,-.059,x,1,.56],[.063,.05,.134,-.058,x,.92,.67],[.068,.049,.122,-.049,x,1,.66],[.078,.05,.095,-.024,x,.8,.79],[.104,.05,.07,-.002,x,.89],[.132,.051,.061,.005,x,.83],[.162,.054,.062,.008,x,.5]],18,tread);
      loft(boot,[[.109,.052,.067,.006,x,.7],[.116,.056,.069,.006,x],[.133,.056,.068,.006,x],[.144,.05,.064,.006,x]],14);
      for(let i=0;i<4;i++){
        const y=.08+i*.009,z=-.117+i*.011;
        cord(0x927b5f,[[x-.036,y,z+.014],[x,y+.006,z],[x+.036,y,z+.012]],.0028,5);
      }
      mat=0;
    }
    // Undershirt, ribbed hem, soft vest, padded stand collar.
    skin=blend(hip,chest,.965,1.23);
    const torso=[
      [1.002,.171,.122,.004,0,.42],[1.023,.18,.132,.003,0,.83],[1.045,.178,.129,.002,0,.92],
      [1.067,.17,.122,.003,0,.87],[1.081,.174,.13,.004,0,1.05],[1.11,.162,.119,.002],
      [1.14,.164,.116,.002],[1.19,.17,.118,.001],[1.26,.182,.123,-.003],
      [1.341,.199,.14,-.01],[1.385,.207,.14,-.008],[1.426,.217,.125,-.007],[1.453,.211,.109,-.004],
      [1.484,.181,.091,-.01],[1.505,.112,.089,-.012],[1.515,.078,.075,-.016]];
    loft(jacket,torso,24,(q,h,f,a)=>{
      const v=.004*sin(a*8+q[1]*13)+.003*cos(a*5-q[1]*18);
      q[0]+=h*v;q[2]+=f*v;q[3]*=.93+v*15;
    });
    for(const {s,upper,fore} of limbs){
      skin=blend(fore,upper,1.061,1.185);
      const sleeve=[
        [.856,.039,.043,-.069,.267,.77],[.862,.046,.046,-.068,.267,1],[.892,.045,.048,-.063,.268,.87],
        [.904,.054,.054,-.061,.266,1.08],[.919,.052,.052,-.053,.266,.76],[.945,.057,.056,-.049,.269,.99],
        [.99,.058,.057,-.032,.271,.96],[1.035,.062,.064,-.016,.268,.99],[1.07,.06,.063,-.004,.265,.9],
        [1.087,.059,.06,-.001,.264,.82],[1.113,.063,.065,.008,.261,1],[1.133,.063,.064,.01,.259,.87],
        [1.151,.06,.062,.004,.258,.79],[1.173,.066,.066,.006,.257,1.04],[1.213,.064,.068,.004,.25,.89],
        [1.31,.068,.077,-.008,.237,1],[1.37,.071,.078,-.01,.222,.93],[1.428,.073,.081,-.008,.21,.97],
        [1.463,.062,.064,-.008,.207,1],[1.483,.046,.05,-.009,.202,1],[1.497,.006,.015,-.011,.193,1]
      ].map(([y,w,d,z,c,a])=>[y,w,d,z,s*c,a]);
      loft(jacket,sleeve,16,(q,h,f,a)=>{
        const v=.0038*sin(a*6+q[1]*22)+.002*cos(a*4+q[1]*39);
        q[0]+=v*h;q[2]+=v*f;q[1]+=.006*sin(a*2+q[1]*19);q[3]*=.9+v*30;
      });
      skin=fore;
      loft(cuff,[[.833,.038,.04,-.075,s*.266,.83],[.839,.041,.043,-.075,s*.266],[.858,.044,.044,-.071,s*.266],[.869,.041,.043,-.07,s*.266,.8]],16);
      mat=2;
      loft(flesh,[[.746,.021,.033,-.092,s*.259,.78],[.779,.028,.047,-.089,s*.262,1],[.815,.025,.038,-.084,s*.264],[.833,.024,.032,-.079,s*.266,.66],[.852,.026,.032,-.075,s*.266,.4]],12);
      for(let k=0;k<4;k++){
        const z=-.123+k*.021,l=[.066,.073,.067,.054][k];
        cord(flesh,[[s*.261,.782,z,.011],[s*.26,.751,z,.0115],[s*.257,.74-l*.25,z-.003,.0103],[s*.244,.753-l*.72,z,.009],[s*.231,.758-l*.79,z+.001,.007],[s*.228,.76-l*.8,z,0]],.01,7,1,.95-.05*k);
      }
      cord(flesh,[[s*.25,.812,-.099,.015],[s*.241,.785,-.123,.016],[s*.232,.755,-.135,.012],[s*.224,.748,-.13,.009],[s*.22,.745,-.125,0]],.01,8);
      mat=0;
    }
    skin=chest;
    loft(cuff,[[1.43,.127,.091,-.018,0,.5],[1.478,.146,.112,-.018],[1.51,.129,.108,-.018],[1.56,.117,.104,-.012],[1.575,.105,.093,-.012],[1.563,.08,.082,-.02,0,.63]],24,(q,h,f)=>{q[1]+=.044*f-.024*abs(h)});
    cord(0x978775,torso.slice(1,-2).map(([y,w,d,z])=>[0,y,z-d-.002]),.005);
    skin=blend(chest,head,1.48,1.564);
    mat=2;
    loft(flesh,[[1.455,.083,.071,-.017,0,.49],[1.509,.06,.067,-.021,0,.7],[1.555,.054,.062,-.023,0,.85],[1.618,.056,.063,-.022,0,.66]],18);
    // The temple and cheek rows are narrower than the crown. The front of
    // the face is -Z, with a slight depression around each orbit.
    skin=head;
    loft(0xd39572,[
      [1.546,.004,.008,-.084,0,.42],[1.552,.025,.036,-.076,0,.73],
      [1.562,.044,.056,-.061,0,.92],[1.578,.056,.071,-.048,0,.96],
      [1.592,.064,.085,-.037],[1.611,.067,.094,-.029],
      [1.634,.073,.098,-.024],[1.647,.074,.098,-.022],
      [1.66,.073,.097,-.023],[1.674,.074,.102,-.024],
      [1.697,.078,.103,-.022],[1.73,.074,.098,-.019],
      [1.755,.055,.074,-.015],[1.769,.034,.043,-.013],[1.774,0,0,-.013]
    ],32,(q,h,f,a,i)=>{
      if(f>-.3)return;
      const socket=Math.exp(-((abs(h)-.42)**2)*24);
      if(i===7||i===8){
        q[2]+=.004*socket;
        q[3]*=1-.26*socket;
      }
      if(i===6){q[2]-=.005*socket;q[3]*=.97}
      if(i===9)q[2]-=.003*socket;
      if(i<6)q[3]*=.9;
    });
    for(const {s} of limbs){
      oval(0xc37d5e,.074*s,1.631,-.01,.014,.034,.018);
      oval(0x9b543c,.084*s,1.633,-.011,.006,.023,.011);
      const eye=(x,y,z,r)=>[s*x,y,z,r];
      oval(0xdfc4ae,.031*s,1.652,-.104,.017,.005,.0068,12);
      oval(0x503326,.031*s,1.652,-.1105,.0056,.0056,.0016);
      oval(0x151313,.031*s,1.652,-.1116,.0034,.0036,.001);
      oval(0xffedc7,.033*s,1.654,-.1124,.0013,.0013,.0006,6,4);
      cord(0x593528,[eye(.013,1.649,-.117,.0005),eye(.026,1.657,-.112,.002),eye(.036,1.657,-.108,.0017),eye(.05,1.651,-.095,.0006)],.001,5);
      cord(0x57321c,[eye(.01,1.668,-.126,.0015),eye(.024,1.671,-.124,.0034),eye(.037,1.673,-.116,.003),eye(.054,1.666,-.1,0)],.003,7);
    }
    loft(flesh,[[1.607,.004,.004,-.124,0,.56],[1.61,.014,.008,-.126,0,.8],[1.616,.013,.014,-.13],[1.622,.009,.013,-.129],[1.641,.007,.009,-.12],[1.66,.006,.006,-.119],[1.675,.008,.004,-.119]],14);
    for(const {s} of limbs){
      oval(0x7a422e,s*.009,1.611,-.133,.0037,.002,.002);
      cord(lip,[[0,1.588,-.124,.0024],[s*.007,1.59,-.123,.0031],[s*.014,1.588,-.121,.002],[s*.023,1.588,-.117,.0003]],.002,6);
    }
    oval(0xbb7059,0,1.584,-.122,.018,.004,.003);
    cord(0x6e3e30,[[-.021,1.588,-.118,.0002],[0,1.587,-.126,.001],[.021,1.588,-.118,.0002]],.001);
    // Chestnut crown, locks growing from an offset part and a small loose knot.
    mat=1;
    loft(0x542f1b,[[1.544,.056,.034,.042,0,.47],[1.593,.081,.06,.031],[1.644,.087,.088,.008],[1.704,.09,.118,-.017],[1.748,.077,.104,-.018],[1.782,.054,.066,-.014],[1.797,.007,.02,-.015]],24);
    const hair=[0x693619,0x7f4520,0x592b17,0x7f4c24,0x8c522a,0x452418,0x61341c];
    for(let i=0;i<104;i++){
      const a=tau*(i+rnd()*.36)/104,side=sin(a)>0?1:-1;
      const l=1.9+.69*cos(a)+rnd()*.32,wide=.009+rnd()*.01;
      const col=hair[floorIdx(rnd()*hair.length)],pts=[];
      const lift=rnd()*.01;
      for(let j=0;j<=8;j++){
        const u=j/8,b=a+side*(.26*sin(pi*u)-.24*u)+.07*sin(9*u+i),
          v=l*u,ring=sin(min(1.62,v))*(1-.13*max(0,v-1.8))*(1+lift*5);
        pts.push([.091*ring*sin(b)-.019*(1-u),1.66+(.126+lift)*cos(v)+.006*sin(9*u+i),-.017+.118*ring*cos(b)+.025*max(0,v-1.5),wide*(.13+sin(pi*u)**.45),.79+u*.24]);
      }
      cord(col,pts,.008,5,.59);
    }
    function floorIdx(v){return Math.floor(v)}
    oval(0x512716,-.01,1.689,.096,.063,.055,.064,18,10);
    for(let j=0;j<35;j++){
      const pts=[],a=rnd()*tau,w=.033+.021*rnd();
      for(let k=0;k<10;k++){
        const u=k/9,v=a+.96*pi*u;
        pts.push([-.01+w*cos(v),1.689+w*sin(v),.068+.094*sin(pi*u),.002+.011*sin(pi*u)]);
      }
      cord(hair[j%hair.length],pts,.008,5,.86);
    }
    // Quilted vest. Leave the sleeve seam visible below each shoulder.
    mat=0;skin=blend(hip,chest,.965,1.23);
    loft(cloth,torso.map(([y,w,d,z])=>[y,w+.009,d+.012,z]),28,(q,h,f,a,i)=>{
      const pad=.004*sin(a*7+q[1]*17)+.002*cos(a*3+q[1]*51);
      q[0]+=h*pad;q[2]+=f*pad;q[3]*=.9+pad*16;
      if(i<2||i>13)q[3]*=.73;
    });
    cord(web,torso.map(([y,w,d,z])=>[0,y,z-d-.015]),.0055);
    for(const {s} of limbs){
      skin=chest;
      const strap=[[s*.123,1.424,.166],[s*.125,1.491,.096],[s*.132,1.508,.032],[s*.138,1.51,-.054],[s*.137,1.48,-.103],[s*.144,1.39,-.135],[s*.147,1.302,-.122],[s*.164,1.21,-.085],[s*.179,1.15,-.016],[s*.177,1.107,.096],[s*.155,1.084,.167]];
      cord(0x6a5237,strap,.029,10,.51);
      cord(canvas,strap.map(([x,y,z])=>[x*1.025,y+.009,z*1.045]),.023,10,.46);
      slab(bronze,s*.146,1.314,-.139,.051,.026,.018);
    }
    skin=pack;mat=0;
    // Rucksack shell formed around a padded frame, with the lower corners
    // drawn inward by the load and ripples next to the compression straps.
    const bagRows=[
      [1.005,.122,.057,.215,0,.45,.41],[1.012,.154,.078,.215,0,.62,.43],
      [1.032,.173,.083,.214,0,.89,.42],[1.069,.18,.087,.213,0,1,.37],
      [1.108,.176,.089,.211,0,.9,.3],[1.13,.176,.088,.21,0,.79,.33],
      [1.15,.181,.092,.211,0,.99,.36],[1.208,.175,.095,.21,0,1,.31],
      [1.269,.176,.091,.212,0,1,.34],[1.36,.172,.094,.208,0,.98,.32],
      [1.395,.168,.087,.206,0,.89,.32],[1.425,.163,.089,.206,0,1,.37],
      [1.467,.158,.087,.203,0,1,.33],[1.496,.149,.075,.2,0,1,.45],
      [1.515,.128,.068,.2,0,.99,.62],[1.529,.092,.048,.2,0,.85,.66],
      [1.53,0,0,.2]
    ];
    loft(0xc2aa86,bagRows,28,(q,h,f,a,i)=>{
      const wave=.003*sin(a*7+q[1]*15)+.002*sin(a*4-q[1]*42);
      q[0]+=h*wave;q[2]+=f*wave;q[3]*=.965+wave*18;
    });
    cord(hide,[[-.056,1.501,.178],[-.047,1.557,.181],[-.032,1.566,.185],[.032,1.566,.185],[.047,1.557,.181],[.056,1.501,.178]],.013,6,.6);
    slab(shadeCloth,0,1.263,.302,.306,.291,.056,.113,.75);
    slab(cloth,0,1.265,.314,.296,.283,.065,.127);
    slab(canvas,0,1.378,.326,.302,.058,.056,.18);
    slab(light,0,1.398,.324,.298,.066,.052,.17);
    slab(0xbda47e,0,1.069,.292,.3,.081,.036,.16);
    for(const {s} of limbs) {
      mat=0;
      slab(canvas,.173*s,1.203,.205,.057,.152,.129,.15);
      slab(cloth,.181*s,1.256,.203,.059,.046,.14,.2);
      slab(web,.155*s,1.414,.255,.024,.165,.042,.16);
      for(const y of [1.105,1.316,1.402]){
        cord(web,[[s*.148,y,.148],[s*.182,y,.169],[s*.186,y,.257],[s*.159,y,.297],[s*.137,y,.316]],.011,6,.56);
        mat=3;slab(bronze,.173*s,y,.293,.03,.029,.017);mat=0;
      }
      cord(0x9b835f,[[s*.084,1.507,.263],[s*.09,1.461,.292],[s*.093,1.409,.353],[s*.093,1.358,.358],[s*.093,1.339,.356]],.013,8,.29);
      mat=3;slab(0x504230,.093*s,1.355,.357,.032,.027,.011);
      slab(bronze,.093*s,1.36,.365,.034,.009,.006);
      mat=0;
      cord(light,[[s*.134,1.177,.334],[s*.139,1.224,.336],[s*.139,1.326,.336],[s*.132,1.36,.339]],.0026);
    }
    slab(0x856e51,0,1.412,.355,.074,.028,.005);
    slab(0xdbc9ab,0,1.413,.359,.062,.018,.003);
    for(const y of [1.189,1.322,1.397]){
      cord(0xa99372,[[-.132,y,.338],[-.087,y,.348],[0,y,.351],[.087,y,.348],[.132,y,.338]],.002,5);
    }

    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));
    g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    let offset=0;
    indices.forEach((a,i)=>{g.addGroup(offset,a.length,i);offset+=a.length});
    g.setIndex(indices.flat());g.computeVertexNormals();
    const mats=[.79,.47,.68,.31].map((roughness,i)=>new T.MeshStandardMaterial({
      vertexColors:true,roughness,metalness:i===3?.69:0
    }));
    const body=new T.SkinnedMesh(g,mats);
    body.name='Hiker';
    body.castShadow=body.receiveShadow=true;root.add(body);
    root.updateMatrixWorld(true);
    body.bind(new T.Skeleton(bones));
    // All animations stay within the same conservative local bound.
    body.boundingSphere=new T.Sphere(new T.Vector3(0,.91,0),1.16);
    let phase=0,motion=0;
    function update(dt,speed,t){
      motion+=(sat(speed/1.24)-motion)*(1-Math.exp(-dt*12));
      phase+=dt*min(10,speed*4.32);
      const swing=sin(phase)*motion,bob=sin(phase*2)*motion;
      hip.position.y=.938-.02*motion-.014*cos(phase*2)*motion;
      hip.position.x=.022*motion*cos(phase);
      hip.rotation.y=.105*swing;
      chest.rotation.set(-.019-.076*motion-.007*sin(t*2.5),-.195*swing,-.032*motion*cos(phase));
      head.rotation.set(.032+.021*motion+.008*bob,.062*swing+.028*sin(t*.74),.014*cos(t*1.13));
      pack.rotation.set(.022*bob,0,.019*swing);
      for(const {s,thigh,shin,foot,upper,fore} of limbs){
        const forward=-s*swing,knee=sat(-s*cos(phase))*motion;
        thigh.rotation.set(.41*forward+.23*knee+.025*motion,0,s*.045);
        shin.rotation.x=-.67*knee-.08*motion;
        foot.rotation.x=-.27*forward+.31*knee;
        upper.rotation.set(-.33*forward-.016,0,s*.022);
        fore.rotation.x=.053+.114*motion+.084*forward;
      }
    }
    update(0,0,0);
    return {root,update};
  };
})();
