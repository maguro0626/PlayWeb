/* ================================================================
   P 星屑ラグーン 3D筐体（pachinko3d.js）v238
   Three.js 185 (MIT) + examples RoomEnvironment / RoundedBoxGeometry (MIT)
   技法参照: mrdoob/three.js examples（PMREM環境マップ・ACES・PCFSoft影・
   MeshPhysicalMaterial clearcoat/iridescence・InstancedMesh・Lathe/Extrude/
   Tube成形・閾値Bloom方式・Pointsシェーダー）。pmndrs/postprocessing
   (Zlib) は閾値+半解像度ぼかしの考え方のみ参照。ライセンス不明/AGPL
   事例は流用なし。盤面物理・抽選・セーブ・観戦は pachinko.html 側で不変、
   ここは描画層のみ（物理座標を実3D部品へ写像する）。
   ================================================================ */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function buildPachinko3D(B){
  const { G, SPEC, CAB, NAILS, WINDMILLS, clamp } = B;
  const canvas = document.getElementById('glCanvas');
  const W2X = x => (x-320)/200, W2Y = y => (500-y)/200;
  /* 盤面論理座標(100x105) -> 筐体ワールド座標 */
  const BW2X = px => W2X(CAB.boardX + px/100*CAB.boardW);
  const BW2Y = py => W2Y(CAB.boardY + py/105*CAB.boardH);
  const BOARD_O = [0, W2Y(394)];        /* 盤面グループ原点 */
  const TOP_O   = [0, W2Y(70)];         /* 上部帯グループ原点 */
  const TRAY_O  = [0, W2Y(846)];        /* 操作帯グループ原点 */

  const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, powerPreference:'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04121f);
  scene.fog = new THREE.Fog(0x04121f, 14, 30);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);

  /* 環境マップ（RoomEnvironment + PMREM）: メッキ/クリア/真珠の反射源 */
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;

  /* 3点照明: キー(影) + フィル + モード色リム。Ambientは環境マップが代替 */
  const key = new THREE.DirectionalLight(0xffffff, 1.55);
  key.position.set(3.5, 5.5, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(1024,1024);
  key.shadow.camera.left=-3.4; key.shadow.camera.right=3.4;
  key.shadow.camera.top=3.6; key.shadow.camera.bottom=-3.6;
  key.shadow.camera.near=2; key.shadow.camera.far=20;
  key.shadow.bias=-0.0004; key.shadow.normalBias=0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbfe4ff, 0.32);
  fill.position.set(-5, 1.5, 6); scene.add(fill);
  const rim = new THREE.PointLight(0x35c8e8, 6, 18, 1.8);
  rim.position.set(-3.6, 2.2, 3.6); scene.add(rim);
  const rim2 = new THREE.PointLight(0xff7ab8, 3, 16, 1.8);
  rim2.position.set(3.8, -1.2, 3.4); scene.add(rim2);

  /* ---- 質感表（部品ごとに描き分け。一律帯をやめる） ---- */
  const phys = o => new THREE.MeshPhysicalMaterial(o);
  const MAT = {
    whiteResin: phys({ color:0xdcecf6, roughness:0.38, metalness:0.0, clearcoat:0.55, clearcoatRoughness:0.25, envMapIntensity:0.45 }),
    blueResin:  phys({ color:0x9fd4f2, roughness:0.36, metalness:0.0, clearcoat:0.5, clearcoatRoughness:0.3, envMapIntensity:0.5 }),
    deepBlue:   phys({ color:0x0a4f86, roughness:0.42, metalness:0.05, clearcoat:0.4, envMapIntensity:0.45 }),
    chrome:     phys({ color:0xffffff, roughness:0.14, metalness:1.0, envMapIntensity:1.25 }),
    chromeSoft: phys({ color:0xdcecf6, roughness:0.28, metalness:0.9, envMapIntensity:1.0 }),
    gold:       phys({ color:0xffc94d, roughness:0.24, metalness:1.0, envMapIntensity:1.2 }),
    ball:       phys({ color:0xffffff, roughness:0.06, metalness:1.0, envMapIntensity:1.45 }),
    rubber:     phys({ color:0x1d5a8a, roughness:0.82, metalness:0.0, envMapIntensity:0.35 }),
    darkBox:    phys({ color:0x141c26, roughness:0.45, metalness:0.35, clearcoat:0.3, envMapIntensity:0.6 }),
    clearResin: phys({ color:0xcfefff, roughness:0.12, metalness:0.0, clearcoat:1.0, transparent:true, opacity:0.32, envMapIntensity:1.1, depthWrite:false }),
    shellPink:  phys({ color:0xff8fb8, roughness:0.34, metalness:0.05, clearcoat:0.8, clearcoatRoughness:0.2, iridescence:0.55, iridescenceIOR:1.3, envMapIntensity:0.7 }),
  };
  function shadowed(mesh, cast=true, receive=true){
    mesh.castShadow=cast; mesh.receiveShadow=receive; return mesh;
  }
  function put(group, origin, mesh, wx, wy, wz){
    mesh.position.set(wx-origin[0], wy-origin[1], wz||0);
    group.add(mesh); return mesh;
  }
  function canvasTex(w,h){
    const cv=document.createElement('canvas'); cv.width=w; cv.height=h;
    const tex=new THREE.CanvasTexture(cv);
    tex.colorSpace=THREE.SRGBColorSpace; tex.anisotropy=maxAniso;
    tex.minFilter=THREE.LinearFilter; tex.generateMipmaps=false;
    return { cv, ctx:cv.getContext('2d'), tex };
  }
  function labelPlane(text, sub, fg, bg, size){
    const { cv, ctx, tex } = canvasTex(256,256);
    const draw=(t,s)=>{
      ctx.clearRect(0,0,256,256);
      if(bg){ ctx.fillStyle=bg; ctx.beginPath(); ctx.arc(128,128,124,0,Math.PI*2); ctx.fill(); }
      ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillStyle=fg; ctx.strokeStyle='rgba(3,32,56,.8)'; ctx.lineWidth=7;
      ctx.font='900 '+(s?92:118)+'px sans-serif';
      ctx.strokeText(t,128,s?104:130); ctx.fillText(t,128,s?104:130);
      if(s){ ctx.font='800 62px sans-serif'; ctx.strokeText(s,128,188); ctx.fillText(s,128,188); }
      tex.needsUpdate=true;
    };
    draw(text,sub);
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(size,size),
      new THREE.MeshBasicMaterial({ map:tex, transparent:true, depthWrite:false }));
    mesh.userData.redraw=draw;
    return mesh;
  }
  function prizeSprite(text, fg){
    const { ctx, tex } = canvasTex(192,128);
    ctx.fillStyle='rgba(3,30,54,.88)';
    const r=44; ctx.beginPath(); ctx.roundRect(14,18,164,92,r); ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,.85)'; ctx.lineWidth=6;
    ctx.beginPath(); ctx.roundRect(14,18,164,92,r); ctx.stroke();
    ctx.fillStyle=fg; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.font='900 72px sans-serif'; ctx.fillText(text,96,68);
    tex.needsUpdate=true;
    return new THREE.Mesh(new THREE.PlaneGeometry(0.20,0.133),
      new THREE.MeshBasicMaterial({ map:tex, transparent:true, depthWrite:false }));
  }

  /* ---- ホール背景（暗く・彩度低く。筐体より必ず沈める） ---- */
  const hallGroup=new THREE.Group(); scene.add(hallGroup);
  const hallT=canvasTex(1024,576);
  B.drawHall(hallT.ctx,1024,576,0); hallT.tex.needsUpdate=true;
  const hall=new THREE.Mesh(new THREE.PlaneGeometry(30,16.9),
    new THREE.MeshBasicMaterial({ map:hallT.tex, color:0x5f7488 }));
  hall.position.z=-3.4; hallGroup.add(hall);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(30,9),
    phys({ color:0x0a2c48, roughness:0.24, metalness:0.15, clearcoat:0.6, envMapIntensity:0.7 }));
  floor.rotation.x=-Math.PI/2.25; floor.position.set(0,-3.25,1.2);
  floor.receiveShadow=true; hallGroup.add(floor);
  /* 隣台シルエット（視差で奥行きを出す） */
  [-1,1].forEach(side=>{
    const g=new THREE.Group();
    const body=shadowed(new THREE.Mesh(new RoundedBoxGeometry(3.0,4.7,0.5,3,0.16),
      phys({ color:0x123a5c, roughness:0.5, metalness:0.1, clearcoat:0.4, envMapIntensity:0.4 })),false,true);
    g.add(body);
    const lcd=new THREE.Mesh(new THREE.PlaneGeometry(2.2,1.5),
      new THREE.MeshBasicMaterial({ color:0x1a5a86 }));
    lcd.position.set(0,0.75,0.27); g.add(lcd);
    const lensMat=new THREE.MeshStandardMaterial({ color:0x0a2c48,
      emissive:0x1a7ab8, emissiveIntensity:0.55, roughness:0.4 });
    [-1.42,1.42].forEach(x=>{
      const strip=new THREE.Mesh(new RoundedBoxGeometry(0.13,3.6,0.14,2,0.06),lensMat);
      strip.position.set(x,0,0.28); g.add(strip);
    });
    const pearl=new THREE.Mesh(new THREE.SphereGeometry(0.24,18,14),
      phys({ color:0xd8a8c4, roughness:0.35, clearcoat:0.7, envMapIntensity:0.6 }));
    pearl.position.set(0,1.95,0.32); g.add(pearl);
    g.position.set(side*4.9,-0.15,-1.15);
    g.rotation.y=-side*0.16;
    hallGroup.add(g);
  });

  /* ---- 筐体フレーム（縦:波形Extrude / 横:ワイドRoundedBox） ---- */
  const frameGroup=new THREE.Group(); scene.add(frameGroup);
  const shape=new THREE.Shape();
  const P=(x,y)=>[W2X(x),W2Y(y)];
  let p0=P(38,1000); shape.moveTo(p0[0],p0[1]);
  const bez=(a,b,c,d,e,f)=>{ const p1=P(a,b),p2=P(c,d),p3=P(e,f);
    shape.bezierCurveTo(p1[0],p1[1],p2[0],p2[1],p3[0],p3[1]); };
  bez(6,820,2,640,10,470); bez(16,320,4,180,44,64);
  bez(90,6,220,-8,320,-4); bez(420,-8,550,6,596,64);
  bez(636,180,624,320,630,470); bez(638,640,634,820,602,1000);
  shape.closePath();
  const frame=shadowed(new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape,{ depth:0.34, bevelEnabled:true,
      bevelThickness:0.06, bevelSize:0.05, bevelSegments:3, curveSegments:28 }),
    MAT.whiteResin));
  frame.position.z=-0.40; frameGroup.add(frame);
  /* メッキ縁取り（波形アウトラインのチューブ） */
  const outlinePts=shape.getPoints(90).map(pt=>new THREE.Vector3(pt.x,pt.y,0.02));
  const trim=new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outlinePts,true),180,0.024,8,true),
    MAT.chrome);
  frameGroup.add(trim);
  const wideFrame=shadowed(new THREE.Mesh(new RoundedBoxGeometry(1,1,0.34,3,0.06),MAT.whiteResin));
  wideFrame.visible=false; scene.add(wideFrame);

  /* 左右縦発光レンズ（丸み断面＋emissiveフロー。閾値Bloom対象） */
  const lensT=canvasTex(32,256);
  lensT.tex.wrapT=THREE.RepeatWrapping;
  const lensMat=new THREE.MeshStandardMaterial({ color:0x10222e, roughness:0.22, metalness:0.05,
    emissive:0xffffff, emissiveMap:lensT.tex, emissiveIntensity:1.25, envMapIntensity:0.6 });
  const lenses=[-1,1].map(side=>{
    const m=new THREE.Mesh(new RoundedBoxGeometry(0.15,3.9,0.18,3,0.07),lensMat);
    m.position.set(side*1.50,0,0.10); scene.add(m); return m;
  });
  let lastMode='';
  function drawLensTex(){
    const cols=B.MODE_COLS[B.modeKey()], c=lensT.ctx;
    for(let i=0;i<16;i++){
      const g=c.createLinearGradient(0,0,32,0);
      g.addColorStop(0,cols[1]); g.addColorStop(0.5,cols[0]); g.addColorStop(1,'#ffffff');
      c.fillStyle=g; c.fillRect(0,i*16+1,32,14);
    }
    lensT.tex.needsUpdate=true;
  }
  drawLensTex();

  /* ================================================================
     盤面実3D（物理座標は不変。釘・玉はInstancedMesh）
     ================================================================ */
  const boardGroup=new THREE.Group();
  boardGroup.position.set(BOARD_O[0],BOARD_O[1],0); scene.add(boardGroup);
  const bp=(mesh,px,py,z)=>put(boardGroup,BOARD_O,mesh,BW2X(px),BW2Y(py),z);
  const boardBase=shadowed(new THREE.Mesh(new RoundedBoxGeometry(2.94,3.08,0.16,3,0.07),MAT.deepBlue));
  put(boardGroup,BOARD_O,boardBase,0,BOARD_O[1],-0.02);
  const boardT=canvasTex(960,1008);
  B.drawBoard(boardT.ctx,0,0,960,1008,0,{baseOnly:true});
  boardT.tex.needsUpdate=true;
  const boardFace=new THREE.Mesh(new THREE.PlaneGeometry(2.84,2.98),
    phys({ map:boardT.tex, roughness:0.55, metalness:0.0, clearcoat:0.25, clearcoatRoughness:0.4, envMapIntensity:0.18 }));
  boardFace.receiveShadow=true;
  put(boardGroup,BOARD_O,boardFace,0,BOARD_O[1],0.065);
  /* 円形遊技領域レール（メッキの楕円チューブ） */
  const rail=new THREE.Mesh(new THREE.TorusGeometry(1,0.023,10,96),MAT.chrome);
  rail.scale.set(1.38,1.436,1);
  bp(rail,50,52,0.15);
  const rail2=new THREE.Mesh(new THREE.TorusGeometry(1,0.011,8,96),MAT.gold);
  rail2.scale.set(1.335,1.39,1);
  bp(rail2,50,52,0.14);
  /* 液晶左右の透明壁・ステージ棚・クリアガイド */
  [6,94].forEach(px=>{
    const wall=new THREE.Mesh(new RoundedBoxGeometry(0.27,1.31,0.10,2,0.04),MAT.clearResin);
    bp(wall,px,40,0.15);
  });
  B.SEGMENTS.forEach((r,i)=>{
    const x1=BW2X(r.x1),y1=BW2Y(r.y1),x2=BW2X(r.x2),y2=BW2Y(r.y2);
    const len=Math.hypot(x2-x1,y2-y1);
    const shelf=shadowed(new THREE.Mesh(
      new RoundedBoxGeometry(len,0.045,0.10,2,0.02),
      i<2?phys({ color:0xd8f4ff, roughness:0.18, clearcoat:0.9, transparent:true, opacity:0.85, envMapIntensity:0.9 })
         :MAT.clearResin));
    shelf.rotation.z=Math.atan2(y2-y1,x2-x1);
    put(boardGroup,BOARD_O,shelf,(x1+x2)/2,(y1+y2)/2,0.15);
  });
  /* 液晶（ベゼル立体＋高解像度テクスチャ＋クリアコート面） */
  const lcdBezel=shadowed(new THREE.Mesh(new RoundedBoxGeometry(2.36,1.39,0.13,3,0.05),
    phys({ color:0x10283e, roughness:0.28, metalness:0.55, clearcoat:0.7, envMapIntensity:0.9 })));
  bp(lcdBezel,50,40,0.10);
  /* 液晶ベゼルのメッキ縁（4辺の細いバー） */
  [[0,0.665,2.32,0.035],[0,-0.665,2.32,0.035],[-1.16,0,0.035,1.36],[1.16,0,0.035,1.36]]
  .forEach(bar=>{
    const m=new THREE.Mesh(new RoundedBoxGeometry(bar[2],bar[3],0.04,1,0.015),MAT.chrome);
    put(boardGroup,BOARD_O,m,BW2X(50)+bar[0],BW2Y(40)+bar[1],0.165);
  });
  const lcdT=canvasTex(1024,576);
  const lcdScreen=new THREE.Mesh(new THREE.PlaneGeometry(2.215,1.249),
    new THREE.MeshBasicMaterial({ map:lcdT.tex }));
  bp(lcdScreen,50,40,0.168);
  function drawLCDTex(now){
    const c=lcdT.ctx;
    c.save(); c.scale(1024/78,576/44);
    B.drawLCD(c,0,0,78,44,now);
    c.restore();
    lcdT.tex.needsUpdate=true;
  }
  drawLCDTex(0);
  /* 釘（InstancedMesh: 軸＋頭） */
  const nailDummy=new THREE.Object3D();
  const nailShaft=new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.0105,0.0105,0.085,8).rotateX(Math.PI/2),MAT.chrome,NAILS.length);
  const nailHead=new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.017,10,8),MAT.chrome,NAILS.length);
  NAILS.forEach((n,i)=>{
    const x=BW2X(n.x)-BOARD_O[0], y=BW2Y(n.y)-BOARD_O[1];
    nailDummy.position.set(x,y,0.115); nailDummy.scale.set(1,1,1);
    nailDummy.rotation.set(0,0,0); nailDummy.updateMatrix();
    nailShaft.setMatrixAt(i,nailDummy.matrix);
    nailDummy.position.z=0.16; nailDummy.scale.set(1,1,0.62); nailDummy.updateMatrix();
    nailHead.setMatrixAt(i,nailDummy.matrix);
  });
  boardGroup.add(nailShaft,nailHead);
  /* 玉（InstancedMesh＋暗い縁取りで盤面から分離） */
  const BALL_MAX=72;
  const ballMesh=new THREE.InstancedMesh(new THREE.SphereGeometry(0.031,18,14),MAT.ball,BALL_MAX);
  ballMesh.castShadow=true; ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const ballOutline=new THREE.InstancedMesh(new THREE.SphereGeometry(0.0355,14,10),
    new THREE.MeshBasicMaterial({ color:0x06263f, side:THREE.BackSide }),BALL_MAX);
  ballOutline.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  boardGroup.add(ballOutline,ballMesh);
  /* 風車（羽根4枚・玉接触で回転） */
  function petalGeo(len,wid,depth){
    const s=new THREE.Shape();
    s.moveTo(0,0);
    s.quadraticCurveTo(len*0.55,-wid,len,0);
    s.quadraticCurveTo(len*0.55,wid*0.75,0,wid*0.35);
    s.closePath();
    return new THREE.ExtrudeGeometry(s,{ depth, bevelEnabled:true,
      bevelThickness:0.008, bevelSize:0.008, bevelSegments:1, curveSegments:10 });
  }
  const windmillMeshes=WINDMILLS.map(wm=>{
    const g=new THREE.Group();
    const bladeMat=phys({ color:0xffa63d, roughness:0.3, metalness:0.25, clearcoat:0.7, envMapIntensity:0.8 });
    for(let i=0;i<4;i++){
      const blade=shadowed(new THREE.Mesh(petalGeo(0.075,0.038,0.025),bladeMat));
      const holder=new THREE.Group();
      blade.position.z=-0.012;
      holder.add(blade); holder.rotation.z=i*Math.PI/2;
      g.add(holder);
    }
    const hub=new THREE.Mesh(new THREE.SphereGeometry(0.026,14,10),MAT.chrome);
    hub.position.z=0.03; g.add(hub);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(0.088,0.009,8,32),MAT.chromeSoft);
    g.add(ring);
    bp(g,wm.x,wm.y,0.16);
    return g;
  });
  /* ワープ入口・スルー（円環ゲート） */
  const warpRing=new THREE.Mesh(new THREE.TorusGeometry(0.072,0.017,10,36),
    phys({ color:0xffd34d, roughness:0.25, metalness:0.7, emissive:0x8a5f00, emissiveIntensity:0.7, envMapIntensity:1.0 }));
  bp(warpRing,B.WARP_L.x,B.WARP_L.y,0.17);
  const warpHole=new THREE.Mesh(new THREE.CircleGeometry(0.058,24),
    new THREE.MeshBasicMaterial({ color:0x06263f }));
  bp(warpHole,B.WARP_L.x,B.WARP_L.y,0.155);
  const throughRing=new THREE.Mesh(new THREE.TorusGeometry(0.074,0.017,10,36),
    phys({ color:0x0e9a8a, roughness:0.28, metalness:0.5, emissive:0x064a42, emissiveIntensity:0.6, envMapIntensity:0.9 }));
  bp(throughRing,B.THROUGH.x,B.THROUGH.y,0.17);
  const throughLampMat=new THREE.MeshStandardMaterial({ color:0x223344,
    emissive:0x2fd4c4, emissiveIntensity:0.25, roughness:0.3 });
  const throughLamp=new THREE.Mesh(new THREE.SphereGeometry(0.022,12,10),throughLampMat);
  bp(throughLamp,B.THROUGH.x,B.THROUGH.y-2.6,0.19);
  /* 保留ランプ（大型・暗い台座＋発光球） */
  const holdBase=shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.38,0.21,0.07,2,0.09),
    phys({ color:0x08263f, roughness:0.35, clearcoat:0.6, envMapIntensity:0.6 })));
  bp(holdBase,50,67.6,0.14);
  const holdMeshes=[];
  for(let i=0;i<8;i++){
    const m=new THREE.MeshStandardMaterial({ color:0x16324a, roughness:0.35,
      emissive:0x000000, emissiveIntensity:1.6, envMapIntensity:0.3 });
    const s=new THREE.Mesh(new THREE.SphereGeometry(0.056,18,14),m);
    const lx=50+(i-3.5)*5.1+(i>=4?1.6:-1.6);
    bp(s,lx,67.6,0.20);
    const rimRing=new THREE.Mesh(new THREE.TorusGeometry(0.058,0.008,8,24),MAT.chromeSoft);
    bp(rimRing,lx,67.6,0.20);
    holdMeshes.push({ mesh:s, mat:m });
  }
  /* チューリップ（羽根開閉＋Latheの受け皿） */
  function makeTulip(px,py,wingColor,innerColor){
    const g=new THREE.Group();
    const cupPts=[];
    [[0.001,-0.055],[0.075,-0.05],[0.125,-0.015],[0.145,0.03],[0.13,0.055]]
      .forEach(pt=>cupPts.push(new THREE.Vector2(pt[0],pt[1])));
    const cup=shadowed(new THREE.Mesh(new THREE.LatheGeometry(cupPts,26),
      phys({ color:innerColor, roughness:0.36, metalness:0.35, clearcoat:0.6, envMapIntensity:0.55 })));
    cup.rotation.x=Math.PI/2.25; cup.position.z=0.01;
    g.add(cup);
    const hole=new THREE.Mesh(new THREE.CircleGeometry(0.082,24),
      new THREE.MeshBasicMaterial({ color:0x04121f }));
    hole.scale.y=0.62; hole.position.set(0,0.012,0.075);
    g.add(hole);
    const wingMat=phys({ color:wingColor, roughness:0.4, metalness:0.15, clearcoat:0.55, envMapIntensity:0.45, side:THREE.DoubleSide });
    const wings=[-1,1].map(side=>{
      const pivot=new THREE.Group();
      const wing=shadowed(new THREE.Mesh(petalGeo(0.19,0.085,0.028),wingMat));
      wing.scale.x=side; wing.position.z=-0.014;
      pivot.add(wing); pivot.position.set(side*0.02,-0.03,0.045);
      g.add(pivot); return { pivot, side };
    });
    bp(g,px,py,0.16);
    return { group:g,
      setOpen(a){ wings.forEach(w=>{ w.pivot.rotation.z=w.side*(0.18+a*0.72); }); } };
  }
  const hesoTulip=makeTulip(B.HESO.x,B.HESO.y,0xe88a2e,0xd8a812);
  bp(prizeSprite('3','#ffe9a8'),B.HESO.x+9.2,B.HESO.y+3.4,0.24);
  const denchuTulip=makeTulip(B.DENCHU.x,B.DENCHU.y,0x5a8aa8,0x3a647e);
  bp(prizeSprite('2','#b8fff2'),B.DENCHU.x+8.6,B.DENCHU.y+3.6,0.24);
  const denchuGlowMat=new THREE.MeshStandardMaterial({ color:0x0a2c2c,
    emissive:0x2fd4c4, emissiveIntensity:0.0, roughness:0.3, transparent:true, opacity:0.9 });
  const denchuGlow=new THREE.Mesh(new THREE.TorusGeometry(0.21,0.014,8,40),denchuGlowMat);
  bp(denchuGlow,B.DENCHU.x,B.DENCHU.y,0.20);
  /* アタッカー（大型扉・開閉アニメ＋ランプ列） */
  const atkCx=B.ATTACKER.x+B.ATTACKER.w/2, atkCy=B.ATTACKER.y+2.6;
  const atkFrame=shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.90,0.27,0.13,3,0.05),
    phys({ color:0x8a1228, roughness:0.34, metalness:0.2, clearcoat:0.8, envMapIntensity:0.7 })));
  bp(atkFrame,atkCx,atkCy,0.13);
  const atkMouth=new THREE.Mesh(new RoundedBoxGeometry(0.78,0.17,0.05,2,0.03),
    new THREE.MeshBasicMaterial({ color:0x180408 }));
  bp(atkMouth,atkCx,atkCy,0.185);
  const atkDoorPivot=new THREE.Group();
  const atkDoor=shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.80,0.19,0.045,2,0.02),
    phys({ color:0x8a1228, roughness:0.4, metalness:0.3, clearcoat:0.6, envMapIntensity:0.5 })));
  atkDoor.position.y=-0.095;
  atkDoorPivot.add(atkDoor);
  bp(atkDoorPivot,atkCx,atkCy-3.4,0.22);
  const atkLampMat=new THREE.MeshStandardMaterial({ color:0x3a2c08,
    emissive:0xffd34d, emissiveIntensity:0.15, roughness:0.3 });
  for(let i=0;i<7;i++){
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(0.025,12,10),atkLampMat);
    bp(lamp,B.ATTACKER.x+3+i*(B.ATTACKER.w-6)/6,B.ATTACKER.y-1.6,0.22);
  }
  bp(prizeSprite('15','#ffd9d9'),atkCx,B.ATTACKER.y-4.6,0.26);
  /* 袖入賞口 */
  B.SLEEVES.forEach(s=>{
    const rimM=new THREE.Mesh(new THREE.TorusGeometry(0.115,0.028,10,32),
      phys({ color:0x35b6ff, roughness:0.28, metalness:0.3, clearcoat:0.8, envMapIntensity:0.9 }));
    rimM.scale.y=0.58;
    bp(rimM,s.x,s.y,0.16);
    const hole=new THREE.Mesh(new THREE.CircleGeometry(0.10,24),
      new THREE.MeshBasicMaterial({ color:0x06263f }));
    hole.scale.y=0.55;
    bp(hole,s.x,s.y-0.2,0.155);
    bp(prizeSprite('5','#d8f2ff'),s.x+7.8,s.y+0.2,0.24);
  });
  /* ガラス面（フレネル反射＋斜め反射帯。視認を殺さない弱さ） */
  const glass=new THREE.Mesh(new THREE.PlaneGeometry(2.88,3.02),
    phys({ color:0xd8f4ff, roughness:0.05, metalness:0.0, clearcoat:1.0,
      transparent:true, opacity:0.045, envMapIntensity:1.1, depthWrite:false }));
  put(boardGroup,BOARD_O,glass,0,BOARD_O[1],0.34);
  const streakT=canvasTex(256,64);
  {
    const g=streakT.ctx.createLinearGradient(0,0,256,0);
    g.addColorStop(0,'rgba(255,255,255,0)'); g.addColorStop(0.5,'rgba(255,255,255,.55)');
    g.addColorStop(1,'rgba(255,255,255,0)');
    streakT.ctx.fillStyle=g; streakT.ctx.fillRect(0,0,256,64);
    streakT.tex.needsUpdate=true;
  }
  const streak=new THREE.Mesh(new THREE.PlaneGeometry(0.72,3.4),
    new THREE.MeshBasicMaterial({ map:streakT.tex, transparent:true, opacity:0.07,
      blending:THREE.AdditiveBlending, depthWrite:false }));
  streak.rotation.z=0.42;
  put(boardGroup,BOARD_O,streak,-0.55,BOARD_O[1],0.355);

  /* ================================================================
     上部帯実3D（星屑パール役物・スピーカー・波形装飾）
     ================================================================ */
  const topGroup=new THREE.Group();
  topGroup.position.set(TOP_O[0],TOP_O[1],0); scene.add(topGroup);
  const tp=(mesh,wx,wy,z)=>put(topGroup,TOP_O,mesh,wx,wy,z);
  const topPanel=shadowed(new THREE.Mesh(new RoundedBoxGeometry(3.2,0.78,0.18,3,0.08),MAT.whiteResin));
  tp(topPanel,0,TOP_O[1],0.02);
  const topT=canvasTex(1024,224);
  const topFace=new THREE.Mesh(new THREE.PlaneGeometry(3.2,0.70),
    new THREE.MeshBasicMaterial({ map:topT.tex, transparent:true }));
  tp(topFace,0,TOP_O[1],0.115);
  function drawTopTex(now){
    const c=topT.ctx;
    c.clearRect(0,0,1024,224);
    c.save(); c.scale(1024/640,224/140);
    B.drawTopBand(c,640,140,now,{noDevices:true});
    c.restore();
    topT.tex.needsUpdate=true;
  }
  drawTopTex(0);
  /* 波形チューブ装飾 */
  [[-1,0x1899d6],[1,0xff7a9a]].forEach(cfg=>{
    const side=cfg[0], pts=[];
    for(let i=0;i<=5;i++){
      const t=i/5;
      pts.push(new THREE.Vector3(side*(0.36+t*0.60)-TOP_O[0],
        W2Y(76)+Math.sin(t*Math.PI*1.6)*0.11-TOP_O[1],0.20));
    }
    const tube=shadowed(new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),28,0.038,10),
      phys({ color:cfg[1], roughness:0.28, metalness:0.1, clearcoat:0.9, envMapIntensity:0.85 })));
    topGroup.add(tube);
  });
  /* スピーカー（Latheグリル＋発光リング＋ドーム） */
  const spkRingMat=new THREE.MeshStandardMaterial({ color:0x35c8e8,
    emissive:0x0e7ab8, emissiveIntensity:0.55, roughness:0.3, metalness:0.4 });
  const grillT=canvasTex(256,256);
  {
    const c=grillT.ctx;
    const g=c.createRadialGradient(108,108,10,128,128,128);
    g.addColorStop(0,'#eaf6ff'); g.addColorStop(0.6,'#a8c8de'); g.addColorStop(1,'#5a8098');
    c.fillStyle=g; c.beginPath(); c.arc(128,128,126,0,Math.PI*2); c.fill();
    c.fillStyle='rgba(8,44,72,.85)';
    for(let ring=1;ring<=4;ring++){
      const n=10+ring*8, rr2=ring*26;
      for(let i=0;i<n;i++){
        const a=i/n*Math.PI*2+ring*0.4;
        c.beginPath(); c.arc(128+Math.cos(a)*rr2,128+Math.sin(a)*rr2,5.5,0,Math.PI*2); c.fill();
      }
    }
    grillT.tex.needsUpdate=true;
  }
  [-1,1].forEach(side=>{
    const g=new THREE.Group();
    const profile=[[0.001,0],[0.10,0.012],[0.16,0.03],[0.20,0.055],[0.215,0.085]]
      .map(pt=>new THREE.Vector2(pt[0],pt[1]));
    const grill=shadowed(new THREE.Mesh(new THREE.LatheGeometry(profile,36),
      phys({ color:0x8ab4cc, roughness:0.42, metalness:0.4, clearcoat:0.5, envMapIntensity:0.75 })));
    grill.rotation.x=Math.PI/2;
    g.add(grill);
    const grillFace=new THREE.Mesh(new THREE.CircleGeometry(0.205,40),
      phys({ map:grillT.tex, roughness:0.45, metalness:0.3, clearcoat:0.4, envMapIntensity:0.7 }));
    grillFace.position.z=0.062; g.add(grillFace);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(0.222,0.018,10,44),spkRingMat);
    ring.position.z=0.075; g.add(ring);
    const dome=new THREE.Mesh(new THREE.SphereGeometry(0.062,18,14),MAT.chromeSoft);
    dome.scale.z=0.6; dome.position.z=0.085; g.add(dome);
    tp(g,side*1.18,W2Y(80),0.14);
  });
  /* 星屑パール役物（貝殻花弁Extrude＋真珠iridescence＋発光リング） */
  const pearlGroup=new THREE.Group();
  tp(pearlGroup,0,W2Y(96),0.30);
  for(let i=-3;i<=3;i++){
    const petal=shadowed(new THREE.Mesh(petalGeo(0.34,0.12,0.05),MAT.shellPink));
    const holder=new THREE.Group();
    petal.rotation.z=Math.PI/2;
    petal.position.set(0,0.02,-0.09);
    holder.add(petal);
    holder.rotation.z=i*0.30;
    pearlGroup.add(holder);
  }
  const pearlMat=phys({ color:0xffd9ec, roughness:0.14, metalness:0.05,
    clearcoat:1.0, clearcoatRoughness:0.08, iridescence:1.0, iridescenceIOR:1.32,
    emissive:0xff8fb8, emissiveIntensity:0.06, envMapIntensity:1.15 });
  const pearl=shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.22,36,28),pearlMat));
  pearlGroup.add(pearl);
  const pearlRingMat=new THREE.MeshStandardMaterial({ color:0x35c8e8,
    emissive:0x0e7ab8, emissiveIntensity:0.7, roughness:0.3, metalness:0.4 });
  const pearlRing=new THREE.Mesh(new THREE.TorusGeometry(0.25,0.024,12,48),pearlRingMat);
  pearlGroup.add(pearlRing);
  const starSprites=[];
  [[-0.16,0.14],[0.18,0.05],[0.02,-0.19]].forEach((pt,i)=>{
    const s=labelPlane('✦','','#ffffff',null,0.11);
    s.position.set(pt[0],pt[1],0.24);
    pearlGroup.add(s); starSprites.push(s);
  });

  /* ================================================================
     操作帯実3D（上皿・下皿・立体ボタン・ハンドル）
     ================================================================ */
  const trayGroup=new THREE.Group();
  trayGroup.position.set(TRAY_O[0],TRAY_O[1],0); scene.add(trayGroup);
  const rp=(mesh,wx,wy,z)=>put(trayGroup,TRAY_O,mesh,wx,wy,z);
  function traySolid(width,height,depth,color){
    const s=new THREE.Shape();
    const hw=width/2, hh=height/2;
    s.moveTo(-hw,-hh);
    s.bezierCurveTo(-hw,hh*0.55,-hw*0.55,hh,0,hh);
    s.bezierCurveTo(hw*0.55,hh,hw,hh*0.55,hw,-hh);
    s.closePath();
    const geo=new THREE.ExtrudeGeometry(s,{ depth, bevelEnabled:true,
      bevelThickness:0.07, bevelSize:0.06, bevelSegments:3, curveSegments:24 });
    return shadowed(new THREE.Mesh(geo,
      phys({ color, roughness:0.42, metalness:0.02, clearcoat:0.45, clearcoatRoughness:0.3, envMapIntensity:0.38 })));
  }
  const upperTray=traySolid(3.04,0.62,0.40,0xcfe4f2);
  rp(upperTray,0,W2Y(756),0.02);
  const lowerTray=traySolid(1.92,0.78,0.36,0x9fc8e4);
  rp(lowerTray,W2X(212),W2Y(918),-0.02);
  /* 皿の玉プール（窪み） */
  function pool(wx,wy,w2,d2,z){
    const m=new THREE.Mesh(new THREE.CircleGeometry(1,36),
      phys({ color:0x7ab8de, roughness:0.22, clearcoat:0.8, envMapIntensity:0.7 }));
    m.scale.set(w2,d2,1); m.rotation.x=-0.62;
    rp(m,wx,wy,z); return m;
  }
  pool(W2X(150),W2Y(748),0.62,0.20,0.50);
  pool(W2X(492),W2Y(748),0.54,0.18,0.50);
  pool(W2X(212),W2Y(906),0.82,0.26,0.42);
  /* 前面表示（持玉・コイン・強さ%。1か所） */
  const dispT=canvasTex(1164,76);
  const dispMesh=new THREE.Mesh(new THREE.PlaneGeometry(2.91,0.19),
    new THREE.MeshBasicMaterial({ map:dispT.tex }));
  rp(dispMesh,W2X(325),W2Y(807),0.565);
  const dispBack=shadowed(new THREE.Mesh(new RoundedBoxGeometry(3.0,0.27,0.08,2,0.04),MAT.whiteResin));
  rp(dispBack,W2X(320),W2Y(807),0.50);
  function drawDispTex(now){
    const c=dispT.ctx;
    c.clearRect(0,0,1164,76);
    c.save(); c.scale(2,2);
    B.drawFrontDisplay(c,0,0,582,38,now);
    c.restore();
    dispT.tex.needsUpdate=true;
  }
  drawDispTex(0);
  /* 玉の山（InstancedMesh・クローム） */
  const PILE_MAX=96;
  const pile=new THREE.InstancedMesh(new THREE.SphereGeometry(0.047,14,10),MAT.ball,PILE_MAX);
  pile.castShadow=true;
  trayGroup.add(pile);
  const pilePos=[];
  for(let i=0;i<30;i++) pilePos.push([W2X(150)-0.52+(i%10)*0.115+Math.sin(i*12.9)*0.02,
    W2Y(752)+((i/10)|0)*0.055,0.54+((i/10)|0)*0.02]);
  for(let i=0;i<24;i++) pilePos.push([W2X(492)-0.42+(i%8)*0.115+Math.cos(i*9.7)*0.02,
    W2Y(752)+((i/8)|0)*0.055,0.54+((i/8)|0)*0.02]);
  for(let i=0;i<42;i++) pilePos.push([W2X(212)-0.68+(i%12)*0.12+Math.sin(i*7.3)*0.02,
    W2Y(914)+((i/12)|0)*0.06,0.46+((i/12)|0)*0.02]);
  function updatePile(){
    const n=clamp(Math.round(G.balls/16),0,PILE_MAX);
    for(let i=0;i<PILE_MAX;i++){
      const p=pilePos[i];
      nailDummy.position.set(p[0]-TRAY_O[0],p[1]-TRAY_O[1],p[2]);
      const sc=i<n?1:0.0001;
      nailDummy.scale.set(sc,sc,sc); nailDummy.rotation.set(0,0,0);
      nailDummy.updateMatrix(); pile.setMatrixAt(i,nailDummy.matrix);
    }
    pile.instanceMatrix.needsUpdate=true;
  }
  updatePile();
  /* 立体ボタン（沈み込み・発光・ラベル） */
  const buttons={};
  function makeButton(id,b,color,label,sub){
    const g=new THREE.Group();
    const r=b.r/200;
    const base=shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r*1.10,r*1.14,0.07,36).rotateX(Math.PI/2),MAT.chromeSoft));
    g.add(base);
    const capMat=phys({ color, roughness:0.55, metalness:0.05, clearcoat:0.25,
      clearcoatRoughness:0.3, emissive:color, emissiveIntensity:0.38, envMapIntensity:0.15 });
    const cap=shadowed(new THREE.Mesh(new THREE.CylinderGeometry(r,r*1.04,0.10,36).rotateX(Math.PI/2),capMat));
    cap.position.z=0.055; g.add(cap);
    const ringMat=new THREE.MeshStandardMaterial({ color, emissive:color,
      emissiveIntensity:0.5, roughness:0.3, metalness:0.3 });
    const ring=new THREE.Mesh(new THREE.TorusGeometry(r*1.03,0.016,10,44),ringMat);
    ring.position.z=0.10; g.add(ring);
    const lab=labelPlane(label,sub,'#ffffff',null,r*1.72);
    lab.position.z=0.112; g.add(lab);
    g.rotation.x=-0.24;
    rp(g,W2X(b.x),W2Y(b.y),0.56);
    buttons[id]={ group:g, cap, lab, capMat, ringMat, baseZ:0.055, labZ:0.112 };
    return buttons[id];
  }
  makeButton('lend',CAB.lend,0x078a72,'補充','125玉');
  makeButton('push',CAB.push,0xd81b6e,'PUSH','演出');
  makeButton('cash',CAB.cash,0x0d6ab8,'換金','1玉4');
  makeButton('stop',CAB.stop,0xc81e1e,'止','');
  /* 換金アーム残り時間の弧 */
  let cashArc=null, cashArcAt=0;
  /* 左下の実務ランプ列 */
  const lampMats=[];
  for(let i=0;i<4;i++){
    const m=new THREE.MeshStandardMaterial({ color:0x3a1414, emissive:0xff3b30,
      emissiveIntensity:0.12, roughness:0.3 });
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(0.034,14,10),m);
    rp(lamp,W2X(46),W2Y(850+i*26),0.46);
    lampMats.push(m);
  }
  /* ハンドル（全体が軸回転するグリップ＋ゲージセグメント） */
  const handlePos=[W2X(CAB.handle.x),W2Y(CAB.handle.y)];
  const plate=shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.47,0.50,0.11,44).rotateX(Math.PI/2),MAT.whiteResin));
  rp(plate,handlePos[0],handlePos[1],0.34);
  const plateRing=new THREE.Mesh(new THREE.TorusGeometry(0.47,0.02,10,52),MAT.chrome);
  rp(plateRing,handlePos[0],handlePos[1],0.40);
  const GAUGE_N=44;
  const gauge=new THREE.InstancedMesh(new RoundedBoxGeometry(0.055,0.11,0.045,1,0.018),
    new THREE.MeshBasicMaterial({ color:0xffffff }),GAUGE_N);
  trayGroup.add(gauge);
  {
    const col=new THREE.Color();
    for(let i=0;i<GAUGE_N;i++){
      const s=i/(GAUGE_N-1);
      const ang=Math.PI*(0.75+1.5*s);
      const x=handlePos[0]+Math.cos(ang)*0.545-TRAY_O[0];
      const y=handlePos[1]-Math.sin(ang)*0.545-TRAY_O[1];
      nailDummy.position.set(x,y,0.40);
      nailDummy.rotation.set(0,0,-ang+Math.PI/2);
      nailDummy.scale.set(1,1,1); nailDummy.updateMatrix();
      gauge.setMatrixAt(i,nailDummy.matrix);
      col.set(s>=0.30&&s<=0.42?0x0e9a8a:s>=0.74&&s<=0.90?0xe83e8c:0x39586e);
      gauge.setColorAt(i,col);
    }
    gauge.instanceMatrix.needsUpdate=true;
    if(gauge.instanceColor) gauge.instanceColor.needsUpdate=true;
  }
  const zoneRingMat=new THREE.MeshStandardMaterial({ color:0x223344,
    emissive:0xffffff, emissiveIntensity:0.0, roughness:0.3, transparent:true, opacity:0.95 });
  const zoneRing=new THREE.Mesh(new THREE.TorusGeometry(0.60,0.018,10,56),zoneRingMat);
  rp(zoneRing,handlePos[0],handlePos[1],0.40);
  const gripGroup=new THREE.Group();
  rp(gripGroup,handlePos[0],handlePos[1],0.44);
  const gripDisc=shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.335,0.355,0.10,40).rotateX(Math.PI/2),
    phys({ color:0x2a7ab8, roughness:0.3, metalness:0.15, clearcoat:0.85, envMapIntensity:0.85 })));
  gripGroup.add(gripDisc);
  const arm=shadowed(new THREE.Mesh(new RoundedBoxGeometry(0.34,0.10,0.08,2,0.035),MAT.chromeSoft));
  arm.position.set(0.16,0,0.08); gripGroup.add(arm);
  const grip=shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.088,0.098,0.36,22).rotateX(Math.PI/2),MAT.rubber));
  grip.position.set(0.315,0,0.24); gripGroup.add(grip);
  for(let i=0;i<3;i++){
    const groove=new THREE.Mesh(new THREE.TorusGeometry(0.094,0.010,8,24),MAT.deepBlue);
    groove.position.set(0.315,0,0.13+i*0.11); gripGroup.add(groove);
  }
  const knob=shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.108,24,18),MAT.gold));
  knob.position.set(0.315,0,0.45); gripGroup.add(knob);
  const hub=new THREE.Mesh(new THREE.SphereGeometry(0.085,20,16),MAT.chrome);
  hub.position.z=0.10; gripGroup.add(hub);
  const leftLab=labelPlane('左','','#046e5e',null,0.15);
  rp(leftLab,handlePos[0]-0.52,handlePos[1]-0.52,0.46);
  const rightLab=labelPlane('右','','#c8145c',null,0.15);
  rp(rightLab,handlePos[0]+0.52,handlePos[1]-0.52,0.46);

  /* 別体データカウンター */
  const counterGroup=new THREE.Group(); scene.add(counterGroup);
  const counterBox=shadowed(new THREE.Mesh(new RoundedBoxGeometry(1,0.25,0.17,3,0.035),MAT.darkBox));
  counterGroup.add(counterBox);
  const counterT=canvasTex(1024,256);
  const counterFace=new THREE.Mesh(new THREE.PlaneGeometry(0.985,0.238),
    new THREE.MeshBasicMaterial({ map:counterT.tex, transparent:true }));
  counterFace.position.z=0.09; counterGroup.add(counterFace);
  function drawCounterTex(now){
    const c=counterT.ctx;
    c.clearRect(0,0,1024,256);
    c.save(); c.scale(2,2);
    B.drawCounter(c,512,128,now);
    c.restore();
    counterT.tex.needsUpdate=true;
  }
  drawCounterTex(0);

  /* ================================================================
     Pointsパーティクル（泡・星屑・賞球飛沫。ソフト円形シェーダー）
     ================================================================ */
  const P_MAX=520, P_AMBIENT=90;
  const pPos=new Float32Array(P_MAX*3), pCol=new Float32Array(P_MAX*3);
  const pSize=new Float32Array(P_MAX), pAlpha=new Float32Array(P_MAX);
  const pVel=new Float32Array(P_MAX*3), pLife=new Float32Array(P_MAX), pAge=new Float32Array(P_MAX);
  const pGeo=new THREE.BufferGeometry();
  pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('aColor',new THREE.BufferAttribute(pCol,3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('aSize',new THREE.BufferAttribute(pSize,1).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('aAlpha',new THREE.BufferAttribute(pAlpha,1).setUsage(THREE.DynamicDrawUsage));
  const pMat=new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader:`
      attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
      varying vec3 vC; varying float vA;
      void main(){ vC=aColor; vA=aAlpha;
        vec4 mv=modelViewMatrix*vec4(position,1.0);
        gl_PointSize=aSize*(20.0/max(1.0,-mv.z));
        gl_Position=projectionMatrix*mv; }`,
    fragmentShader:`
      varying vec3 vC; varying float vA;
      void main(){ vec2 d=gl_PointCoord-vec2(0.5);
        float a=smoothstep(0.5,0.05,length(d))*vA;
        if(a<0.003) discard;
        gl_FragColor=vec4(vC,a); }`,
  });
  const points=new THREE.Points(pGeo,pMat);
  points.frustumCulled=false;
  boardGroup.add(points);
  let pCursor=P_AMBIENT;
  const tmpColor=new THREE.Color();
  function spawnParticle(x,y,z,vx,vy,vz,life,hex,size,alpha){
    const i=pCursor; pCursor=P_AMBIENT+(pCursor-P_AMBIENT+1)%(P_MAX-P_AMBIENT);
    pPos.set([x,y,z],i*3); pVel.set([vx,vy,vz],i*3);
    tmpColor.set(hex); pCol.set([tmpColor.r,tmpColor.g,tmpColor.b],i*3);
    pLife[i]=life; pAge[i]=0; pSize[i]=size; pAlpha[i]=alpha;
  }
  function burst(px,py,n,hex){
    const x=BW2X(px)-BOARD_O[0], y=BW2Y(py)-BOARD_O[1];
    for(let i=0;i<n;i++){
      const a=Math.random()*Math.PI*2, sp=0.25+Math.random()*0.85;
      spawnParticle(x,y,0.30,Math.cos(a)*sp,Math.sin(a)*sp+0.35,(Math.random()-0.5)*0.3,
        0.55+Math.random()*0.65,hex,5+Math.random()*6,0.95);
    }
  }
  function burstTray(cabX,cabY,hex){
    /* 操作帯座標を盤面グループ粒子系へ近似変換（見た目用） */
    const x=W2X(cabX)-BOARD_O[0], y=W2Y(cabY)-BOARD_O[1]+0.55;
    for(let i=0;i<18;i++){
      const a=Math.random()*Math.PI*2, sp=0.2+Math.random()*0.6;
      spawnParticle(x,y,0.55,Math.cos(a)*sp,Math.sin(a)*sp+0.3,0,
        0.5+Math.random()*0.5,hex,4.5+Math.random()*5,0.9);
    }
  }
  for(let i=0;i<P_AMBIENT;i++){
    pPos.set([(Math.random()-0.5)*2.7,(Math.random()-0.5)*2.9,0.26+Math.random()*0.08],i*3);
    pVel.set([(Math.random()-0.5)*0.03,0.05+Math.random()*0.09,0],i*3);
    tmpColor.set(0x9fe4ff); pCol.set([tmpColor.r,tmpColor.g,tmpColor.b],i*3);
    pLife[i]=1e9; pAge[i]=0; pSize[i]=2+Math.random()*2.5; pAlpha[i]=0.22;
  }
  function updateParticles(dt,now){
    for(let i=0;i<P_MAX;i++){
      if(pLife[i]<=0) continue;
      pAge[i]+=dt;
      if(i<P_AMBIENT){
        pPos[i*3]+=pVel[i*3]*dt+Math.sin(now/700+i)*0.0006;
        pPos[i*3+1]+=pVel[i*3+1]*dt;
        if(pPos[i*3+1]>1.5){ pPos[i*3+1]=-1.5; pPos[i*3]=(Math.random()-0.5)*2.7; }
        continue;
      }
      if(pAge[i]>=pLife[i]){ pLife[i]=0; pAlpha[i]=0; pPos[i*3+1]=-99; continue; }
      pVel[i*3+1]-=0.55*dt;
      pPos[i*3]+=pVel[i*3]*dt; pPos[i*3+1]+=pVel[i*3+1]*dt; pPos[i*3+2]+=pVel[i*3+2]*dt;
      pAlpha[i]=0.95*(1-pAge[i]/pLife[i]);
    }
    pGeo.attributes.position.needsUpdate=true;
    pGeo.attributes.aAlpha.needsUpdate=true;
    pGeo.attributes.aColor.needsUpdate=true;
    pGeo.attributes.aSize.needsUpdate=true;
  }
  /* Bloom無効時の加算ハロー（段階フォールバック） */
  const haloT=canvasTex(128,128);
  {
    const g=haloT.ctx.createRadialGradient(64,64,2,64,64,64);
    g.addColorStop(0,'rgba(255,255,255,.9)'); g.addColorStop(0.35,'rgba(255,255,255,.35)');
    g.addColorStop(1,'rgba(255,255,255,0)');
    haloT.ctx.fillStyle=g; haloT.ctx.fillRect(0,0,128,128);
    haloT.tex.needsUpdate=true;
  }
  function makeHalo(parent,x,y,z,scale,color){
    const s=new THREE.Sprite(new THREE.SpriteMaterial({ map:haloT.tex, color,
      transparent:true, opacity:0.0, blending:THREE.AdditiveBlending, depthWrite:false }));
    s.position.set(x,y,z); s.scale.set(scale,scale,1); s.visible=false;
    parent.add(s); return s;
  }
  const haloPearl=makeHalo(pearlGroup,0,0,0.1,1.25,0xffd34d);
  const haloPush=makeHalo(buttons.push.group,0,0,0.16,0.85,0xff7ab8);
  const haloL=makeHalo(scene,-1.5,0,0.25,1.6,0x35c8e8);
  const haloR=makeHalo(scene,1.5,0,0.25,1.6,0x35c8e8);

  /* ================================================================
     閾値Bloom（UnrealBloomPass方式: HDRで発光部だけ輝度>1、閾値で抽出、
     半解像度・分離ガウスぼかし、最後にACES+sRGBを1回だけ）
     ================================================================ */
  const quadScene=new THREE.Scene();
  const quadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const quadMesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),null);
  quadScene.add(quadMesh);
  const blurMat=new THREE.ShaderMaterial({
    uniforms:{ tDiffuse:{value:null}, uDir:{value:new THREE.Vector2(1,0)},
      uTexel:{value:new THREE.Vector2(1/512,1/512)}, uThreshold:{value:-1} },
    vertexShader:`varying vec2 vUv; void main(){ vUv=uv;
      gl_Position=vec4(position.xy,0.0,1.0); }`,
    fragmentShader:`
      uniform sampler2D tDiffuse; uniform vec2 uDir; uniform vec2 uTexel;
      uniform float uThreshold; varying vec2 vUv;
      vec3 tap(vec2 uv){ vec3 c=texture2D(tDiffuse,uv).rgb;
        if(uThreshold>=0.0){ float lum=dot(c,vec3(0.2126,0.7152,0.0722));
          float w=max(0.0,lum-uThreshold)/max(lum,0.0001); c*=w; }
        return c; }
      void main(){
        vec2 o=uDir*uTexel;
        vec3 c=tap(vUv)*0.227;
        c+=(tap(vUv+o*1.38)+tap(vUv-o*1.38))*0.316;
        c+=(tap(vUv+o*3.23)+tap(vUv-o*3.23))*0.070;
        gl_FragColor=vec4(c,1.0); }`,
    depthTest:false, depthWrite:false,
  });
  const compMat=new THREE.ShaderMaterial({
    uniforms:{ tScene:{value:null}, tBloom:{value:null},
      uStrength:{value:0.42}, uExposure:{value:1.0} },
    vertexShader:`varying vec2 vUv; void main(){ vUv=uv;
      gl_Position=vec4(position.xy,0.0,1.0); }`,
    fragmentShader:`
      uniform sampler2D tScene; uniform sampler2D tBloom;
      uniform float uStrength; uniform float uExposure; varying vec2 vUv;
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
      void main(){
        vec3 c=texture2D(tScene,vUv).rgb+texture2D(tBloom,vUv).rgb*uStrength;
        c=aces(c*uExposure);
        c=pow(c,vec3(1.0/2.2));
        gl_FragColor=vec4(c,1.0); }`,
    depthTest:false, depthWrite:false,
  });
  let rtScene=null, rtA=null, rtB=null, bloomOn=true, bloomFailed=false;
  function makeRT(w,h,samples){
    return new THREE.WebGLRenderTarget(w,h,{
      type:THREE.HalfFloatType, samples:samples||0,
      minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter,
      depthBuffer:true });
  }
  function sizeBloom(w,h,pr){
    const pw=Math.max(2,Math.round(w*pr)), ph=Math.max(2,Math.round(h*pr));
    if(rtScene) rtScene.dispose(); if(rtA) rtA.dispose(); if(rtB) rtB.dispose();
    rtScene=makeRT(pw,ph,0); /* MSAA付きRTは重く発射が止まるため使わない */
    rtA=makeRT(Math.max(2,pw>>1),Math.max(2,ph>>1),0);
    rtB=makeRT(Math.max(2,pw>>1),Math.max(2,ph>>1),0);
  }
  function renderBloom(){
    renderer.toneMapping=THREE.NoToneMapping;
    renderer.setRenderTarget(rtScene);
    renderer.render(scene,camera);
    const drawCalls=renderer.info.render.calls;
    /* 閾値抽出＋水平ぼかし */
    quadMesh.material=blurMat;
    blurMat.uniforms.tDiffuse.value=rtScene.texture;
    blurMat.uniforms.uThreshold.value=1.05;
    blurMat.uniforms.uDir.value.set(1.6,0);
    blurMat.uniforms.uTexel.value.set(1/rtA.width,1/rtA.height);
    renderer.setRenderTarget(rtA); renderer.render(quadScene,quadCam);
    /* 垂直→水平→垂直（半径を広げる） */
    const passes=[[0,1.6,rtA,rtB],[2.6,0,rtB,rtA],[0,2.6,rtA,rtB]];
    blurMat.uniforms.uThreshold.value=-1;
    for(const ps of passes){
      blurMat.uniforms.tDiffuse.value=ps[2].texture;
      blurMat.uniforms.uDir.value.set(ps[0],ps[1]);
      renderer.setRenderTarget(ps[3]); renderer.render(quadScene,quadCam);
    }
    quadMesh.material=compMat;
    compMat.uniforms.tScene.value=rtScene.texture;
    compMat.uniforms.tBloom.value=rtB.texture;
    renderer.setRenderTarget(null);
    renderer.render(quadScene,quadCam);
    return drawCalls+5;
  }

  /* ================================================================
     レイアウト写像（2Dと同一矩形。切替で跳ばない）
     縦: 筐体矩形に一致。横: 左盤面/右操作帯へグループを組み替え。
     ================================================================ */
  let stageW=390, stageH=844, pixelRatio=1;
  let camTarget=new THREE.Vector2(0,0), camDist=9, pxPerWorld=120;
  let camGoal={ tx:0, ty:0, dist:9 };
  let parallax={x:0,y:0}, parallaxGoal={x:0,y:0};
  let lastHits=[];
  const groupGoals=new Map();
  function setGoal(group,x,y,scale){
    groupGoals.set(group,{x,y,scale});
  }
  function layout3D(){
    const L=B.layout();
    const hits=B.cabinetHits(L);
    lastHits=hits; B.setLastHits(hits);
    if(!L.landscape){
      pxPerWorld=L.cabW/3.2;
      const cabCx=L.cabX+L.cabW/2, cabCy=L.cabY+L.cabH/2;
      camGoal.tx=(stageW/2-cabCx)/pxPerWorld;
      camGoal.ty=(cabCy-stageH/2)/pxPerWorld;
      frameGroup.visible=true; wideFrame.visible=false;
      setGoal(boardGroup,BOARD_O[0],BOARD_O[1],1);
      setGoal(topGroup,TOP_O[0],TOP_O[1],1);
      setGoal(trayGroup,TRAY_O[0],TRAY_O[1],1);
      lenses[0].position.set(-1.50,0,0.10); lenses[0].scale.set(1,1,1);
      lenses[1].position.set(1.50,0,0.10); lenses[1].scale.set(1,1,1);
      hallGroup.position.set(0,0,0);
    } else {
      pxPerWorld=stageH/4.15;
      camGoal.tx=0.10; camGoal.ty=0;
      frameGroup.visible=false; wideFrame.visible=true;
      const mapX=sx=>(sx-stageW/2)/pxPerWorld;
      const mapY=sy=>-(sy-stageH/2)/pxPerWorld;
      const F=L.frame;
      wideFrame.position.set(mapX(F.x+F.w/2),mapY(F.y+F.h/2),-0.42);
      wideFrame.scale.set(F.w/pxPerWorld,F.h/pxPerWorld,1);
      setGoal(boardGroup,mapX(L.board.x+L.board.w/2),mapY(L.board.y+L.board.h/2),
        (L.board.w/pxPerWorld)/2.84);
      setGoal(topGroup,mapX(L.top.x+L.top.w/2),mapY(L.top.y+L.top.h/2),
        (L.top.w/pxPerWorld)/3.2);
      setGoal(trayGroup,mapX(L.tray.x+L.tray.w/2),mapY(L.tray.y+L.tray.h/2),
        (L.tray.w/pxPerWorld)/3.2);
      const lensY=mapY(F.y+F.h/2), lensScaleY=(F.h/pxPerWorld)/3.9;
      lenses[0].position.set(mapX(F.x+9),lensY,0.10); lenses[0].scale.set(0.8,lensScaleY,1);
      lenses[1].position.set(mapX(F.x+F.w-9),lensY,0.10); lenses[1].scale.set(0.8,lensScaleY,1);
      hallGroup.position.set(0,0,-0.6);
    }
    camGoal.dist=stageH/(2*pxPerWorld*Math.tan(camera.fov*Math.PI/360));
    camera.aspect=stageW/Math.max(1,stageH);
    camera.updateProjectionMatrix();
    /* カウンター（2D矩形に一致） */
    const cwW=L.counter.w/pxPerWorld;
    counterGroup.scale.set(cwW,(L.counter.h/pxPerWorld)/0.25,cwW);
    counterGroup.position.set(
      camGoal.tx+(L.counter.x+L.counter.w/2-stageW/2)/pxPerWorld,
      camGoal.ty-(L.counter.y+L.counter.h/2-stageH/2)/pxPerWorld,0.15);
    return L;
  }
  function snapGroups(){
    groupGoals.forEach((g,group)=>{
      group.position.x=g.x; group.position.y=g.y;
      group.scale.set(g.scale,g.scale,g.scale);
    });
    camTarget.set(camGoal.tx,camGoal.ty); camDist=camGoal.dist;
  }

  /* ---- 品質の段階フォールバック（fps実測で自動） ---- */
  let qualityLevel=0; /* 0=bloom+高解像度 1=bloom切(ハロー) 2=解像度低下 */
  let frameEma=16, frameCount=0, lastDrawCalls=0, fpsShown=60;
  function applyQuality(){
    bloomOn=qualityLevel===0&&!bloomFailed;
    const halos=!bloomOn;
    [haloPearl,haloPush,haloL,haloR].forEach(h=>{ h.visible=halos; });
    if(!bloomOn) renderer.toneMapping=THREE.ACESFilmicToneMapping;
    /* 最低品質では影を切って描画負荷を落とす（玉の発射を止めない） */
    const shadows=qualityLevel<2;
    if(renderer.shadowMap.enabled!==shadows){
      renderer.shadowMap.enabled=shadows;
      scene.traverse(o=>{ if(o.material) o.material.needsUpdate=true; });
    }
  }

  let lastRender=0, lastTex=0, lastLcd=0, lastGaugeS=-1, lastStopLabel='', jackpotBurstAt=0;
  let qualityWindowStart=0, qualityWindowFrames=0;
  function render(now){
    const rawMs=lastRender?Math.max(1,now-lastRender):16;
    const dt=clamp(rawMs/1000,0.001,0.05);
    lastRender=now;
    frameEma=frameEma*0.8+rawMs*0.2;
    fpsShown=Math.round(1000/Math.max(1,frameEma));
    frameCount++;
    /* 品質フォールバックは実時間で判定する。重い端末では
       90フレーム待たず、1.2秒窓の平均fpsで即座に落とす。 */
    if(!qualityWindowStart) qualityWindowStart=now;
    qualityWindowFrames++;
    if(now-qualityWindowStart>=1200){
      const avgFps=qualityWindowFrames*1000/(now-qualityWindowStart);
      if(avgFps<28&&qualityLevel<2){
        qualityLevel=avgFps<14?2:qualityLevel+1;
        applyQuality(); resize(stageW,stageH,pixelRatio);
      }
      qualityWindowStart=now; qualityWindowFrames=0;
    }
    const L=B.layout();
    /* グループ/カメラの補間（向き変更で滑らかに組み替わる） */
    const k=1-Math.exp(-dt*7);
    groupGoals.forEach((g,group)=>{
      group.position.x+=(g.x-group.position.x)*k;
      group.position.y+=(g.y-group.position.y)*k;
      const s=group.scale.x+(g.scale-group.scale.x)*k;
      group.scale.set(s,s,s);
    });
    camTarget.x+=(camGoal.tx-camTarget.x)*k;
    camTarget.y+=(camGoal.ty-camTarget.y)*k;
    camDist+=(camGoal.dist-camDist)*k;
    parallax.x+=(parallaxGoal.x-parallax.x)*(1-Math.exp(-dt*4));
    parallax.y+=(parallaxGoal.y-parallax.y)*(1-Math.exp(-dt*4));
    /* 演出連動カメラ: リーチで液晶へ寄る、大当たりで引いて全点灯 */
    const reachOn=!!(G.spin&&G.spin.reachShown);
    const zoom=G.jackpot?1.07:reachOn?0.93:1.0;
    const lookDy=G.jackpot?0.05:reachOn?0.30:0.0;
    const shakeX=G.shake>0?(Math.random()-0.5)*0.045*G.shake:0;
    const shakeY=G.shake>0?(Math.random()-0.5)*0.03*G.shake:0;
    camera.position.set(
      camTarget.x+0.30+parallax.x*0.16+shakeX,
      camTarget.y+0.30-parallax.y*0.10+shakeY,
      camDist*zoom);
    camera.lookAt(camTarget.x,camTarget.y+lookDy*(L.landscape?0.4:1),0);
    streak.position.x=-0.55+parallax.x*0.35;
    streak.material.opacity=0.05+Math.abs(parallax.x)*0.06;

    /* テクスチャ更新（液晶30fps、その他約8fps） */
    if(now-lastLcd>33){ lastLcd=now; drawLCDTex(now); }
    if(now-lastTex>120){
      lastTex=now;
      drawTopTex(now); drawDispTex(now); drawCounterTex(now); updatePile();
      if(B.modeKey()!==lastMode){ lastMode=B.modeKey(); drawLensTex(); }
    }
    /* 発光階層: 通常=弱 / リーチ=役物+PUSH / 大当たり=全点灯 */
    const cols=B.MODE_COLS[B.modeKey()];
    const glow=clamp(G.pearlFx+(G.jackpot?0.75:0)+(reachOn?0.45:0)+(now-G.pushFx<700?0.7:0),0,1.4);
    lensMat.emissiveIntensity=G.jackpot?2.7:reachOn?1.9:1.22;
    lensT.tex.offset.y=-(now/(G.jackpot?380:reachOn?800:1900))%1;
    pearlMat.emissiveIntensity=0.06+glow*0.85;
    pearlRingMat.emissive.set(glow>0.4?'#d8940a':cols[1]);
    pearlRingMat.emissiveIntensity=0.65+glow*2.0;
    pearlGroup.rotation.z=Math.sin(now/900)*0.03*(1+glow);
    const pearlScale=1+glow*0.06+Math.sin(now/240)*0.008*glow;
    pearl.scale.set(pearlScale,pearlScale,pearlScale);
    starSprites.forEach((s,i)=>{
      s.material.opacity=0.35+0.65*Math.abs(Math.sin(now/300+i*2.1))*(0.4+glow*0.6);
      s.material.transparent=true;
    });
    spkRingMat.emissive.set(cols[1]);
    spkRingMat.emissiveIntensity=G.jackpot?1.9:reachOn?1.15:0.55+0.18*Math.sin(now/620);
    rim.color.set(cols[0]); rim.intensity=5+glow*9;
    rim2.intensity=G.jackpot?9:3.5;
    haloPearl.material.opacity=glow*0.55;
    haloL.material.opacity=haloR.material.opacity=G.jackpot?0.5:reachOn?0.32:0.14;
    haloL.position.copy(lenses[0].position); haloL.position.z=0.3;
    haloR.position.copy(lenses[1].position); haloR.position.z=0.3;
    /* ボタン押下・発光 */
    const pushGlow=reachOn||G.jackpot||now-G.pushFx<700;
    for(const id in buttons){
      const btn=buttons[id];
      const pressT=clamp(1-(now-(G.pressFx[id]||0))/220,0,1);
      btn.cap.position.z=btn.baseZ-pressT*0.035;
      btn.lab.position.z=btn.labZ-pressT*0.035;
      let inten=0.45+pressT*1.6;
      if(id==='push'&&pushGlow) inten=2.3+Math.sin(now/110)*0.7;
      if(id==='cash'&&now<G.cashArmUntil) inten=1.6+Math.sin(now/130)*0.9;
      if(id==='lend'&&now-G.denyFx<650) inten=2.0;
      if(id==='stop'&&G.strength<=0.03) inten=1.5;
      btn.ringMat.emissiveIntensity=inten;
      btn.capMat.emissiveIntensity=0.14+pressT*0.5+(id==='push'&&pushGlow?0.55:0);
    }
    haloPush.material.opacity=pushGlow?0.5:0.08;
    /* 止ボタン状態ラベル */
    const stopLabel=G.strength<=0.03?'止中':'止';
    if(stopLabel!==lastStopLabel){
      lastStopLabel=stopLabel;
      buttons.stop.lab.userData.redraw(stopLabel,'');
    }
    /* 換金アーム残り時間の弧（3D） */
    if(now<G.cashArmUntil){
      if(now-cashArcAt>180){
        cashArcAt=now;
        const remain=clamp((G.cashArmUntil-now)/3000,0,1);
        if(cashArc){ buttons.cash.group.remove(cashArc); cashArc.geometry.dispose(); }
        cashArc=new THREE.Mesh(
          new THREE.TorusGeometry(CAB.cash.r/200*1.22,0.018,8,44,Math.PI*2*remain),
          new THREE.MeshStandardMaterial({ color:0xffd34d, emissive:0xffd34d,
            emissiveIntensity:1.8, roughness:0.3 }));
        cashArc.rotation.z=Math.PI/2;
        cashArc.position.z=0.13;
        buttons.cash.group.add(cashArc);
      }
    } else if(cashArc){
      buttons.cash.group.remove(cashArc); cashArc.geometry.dispose(); cashArc=null;
    }
    /* ハンドル回転＋ゲージ＋ゾーン発光 */
    gripGroup.rotation.z=-(Math.PI*0.75+1.5*Math.PI*G.strength);
    if(Math.abs(G.strength-lastGaugeS)>0.004){
      lastGaugeS=G.strength;
      const col=new THREE.Color();
      for(let i=0;i<GAUGE_N;i++){
        const s=i/(GAUGE_N-1);
        const active=s<=G.strength;
        col.set(s>=0.30&&s<=0.42?(active?0x2ee6c8:0x0a7a6e)
          :s>=0.74&&s<=0.90?(active?0xff6bb0:0xc42a74)
          :(active?0xb8d4e6:0x2c465c));
        if(active&&(s>=0.30&&s<=0.42||s>=0.74&&s<=0.90)) col.multiplyScalar(1.7);
        gauge.setColorAt(i,col);
      }
      if(gauge.instanceColor) gauge.instanceColor.needsUpdate=true;
    }
    zoneRingMat.emissive.set(G.zoneKey==='left'?0x2ee6c8:G.zoneKey==='right'?0xff4fa0:0xffffff);
    /* 持玉があるのに打ち出していない時はハンドルを脈動させて操作を促す */
    const needLaunch=G.balls>0&&G.strength<=0.03;
    if(needLaunch) zoneRingMat.emissive.set(0xffc400);
    zoneRingMat.emissiveIntensity=G.zoneKey?1.9+Math.sin(now/160)*0.5
      :needLaunch?1.4+Math.sin(now/180)*0.9:0.0;
    /* 盤面部品アニメ */
    WINDMILLS.forEach((wm,i)=>{ windmillMeshes[i].rotation.z=-wm.ang; });
    warpRing.scale.setScalar(1+Math.sin(now/300)*0.06);
    const denchuOpen=now<G.denchuOpenUntil;
    hesoTulip.setOpen(0.35+Math.sin(now/260)*0.18);
    denchuTulip.setOpen(denchuOpen?1:0.08);
    denchuGlowMat.emissiveIntensity=denchuOpen?1.7+Math.sin(now/140)*0.5:0.0;
    throughLampMat.emissiveIntensity=denchuOpen?2.2:0.25;
    const atkOpen=!!(G.jackpot&&G.jackpot.phase==='round');
    const doorTarget=atkOpen?-1.85:0;
    atkDoorPivot.rotation.x+=(doorTarget-atkDoorPivot.rotation.x)*(1-Math.exp(-dt*9));
    atkLampMat.emissiveIntensity=atkOpen?2.4+Math.sin(now/120)*0.7:0.15;
    G.holds.forEach((h,i)=>{
      const hm=holdMeshes[i]; if(!hm) return;
      hm.mat.color.set(B.HOLD_COLORS[h.color]);
      hm.mat.emissive.set(B.HOLD_COLORS[h.color]);
      hm.mat.emissiveIntensity=h.color>=3?2.2:h.color>=2?1.6:h.color>=1?1.1:0.55;
      const sc=h.color>=2?1+Math.sin(now/180+i)*0.10:1;
      hm.mesh.scale.set(sc,sc,sc);
    });
    for(let i=G.holds.length;i<8;i++){
      holdMeshes[i].mat.color.set(0x16324a);
      holdMeshes[i].mat.emissiveIntensity=0.0;
      holdMeshes[i].mesh.scale.set(1,1,1);
    }
    lampMats.forEach((m,i)=>{
      const on=B.modeKey()==='jackpot'||(i===0&&G.mode==='kakuhen')||
        (i===1&&G.mode==='jitan')||(i===2&&G.holds.length>=4);
      m.emissiveIntensity=on?2.0:0.12;
    });
    /* 玉の行列更新 */
    const balls=G.ballsInFlight;
    for(let i=0;i<BALL_MAX;i++){
      const b=balls[i];
      if(b){
        nailDummy.position.set(BW2X(b.x)-BOARD_O[0],BW2Y(b.y)-BOARD_O[1],0.20);
        nailDummy.scale.set(1,1,1);
      } else {
        nailDummy.position.set(0,-99,0); nailDummy.scale.set(0.0001,0.0001,0.0001);
      }
      nailDummy.rotation.set(0,0,0); nailDummy.updateMatrix();
      ballMesh.setMatrixAt(i,nailDummy.matrix);
      ballOutline.setMatrixAt(i,nailDummy.matrix);
    }
    ballMesh.instanceMatrix.needsUpdate=true;
    ballOutline.instanceMatrix.needsUpdate=true;
    if(G.jackpot&&now-jackpotBurstAt>420){
      jackpotBurstAt=now;
      burst(20+Math.random()*60,24+Math.random()*40,16,
        [0xffd34d,0xff7ab8,0x2fd4c4,0x7ad0ff][(Math.random()*4)|0]);
    }
    updateParticles(dt,now);
    if(bloomOn&&!bloomFailed){
      try{ lastDrawCalls=renderBloom(); }
      catch(e){ bloomFailed=true; applyQuality(); }
    }
    if(!bloomOn||bloomFailed){
      renderer.toneMapping=THREE.ACESFilmicToneMapping;
      renderer.setRenderTarget(null);
      renderer.render(scene,camera);
      lastDrawCalls=renderer.info.render.calls;
    }
  }
  function resize(w,h,dpr){
    stageW=w; stageH=h;
    pixelRatio=Math.min(2.5,dpr||1);
    const pr=qualityLevel>=2?Math.min(pixelRatio,1)
      :qualityLevel===1?Math.min(pixelRatio,1.25):Math.min(pixelRatio,1.5);
    renderer.setPixelRatio(pr);
    renderer.setSize(w,h,false);
    try{ sizeBloom(w,h,pr); }catch(e){ bloomFailed=true; }
    layout3D();
    if(frameCount===0) snapGroups();
  }
  layout3D(); snapGroups(); applyQuality();

  return {
    resize, render, burst, burstTray,
    setParallax(x,y){ parallaxGoal.x=clamp(x,-1,1); parallaxGoal.y=clamp(y,-1,1); },
    pick(clientX,clientY){
      const r=canvas.getBoundingClientRect();
      const px=clientX-r.left, py=clientY-r.top;
      let best=null,bestD=1e9;
      for(const h of lastHits){
        if(px>=h.x&&px<=h.x+h.w&&py>=h.y&&py<=h.y+h.h){
          const d=((px-h.cx)/(h.w/2))**2+((py-h.cy)/(h.h/2))**2;
          if(d<bestD){ bestD=d; best=h.id; }
        }
      }
      return best;
    },
    hitScreenRects(){ return lastHits.map(h=>({id:h.id,w:Math.round(h.w),h:Math.round(h.h),
      visual:h.visual,cx:Math.round(h.cx),cy:Math.round(h.cy)})); },
    drawCalls(){ return lastDrawCalls; },
    quality(){ return { level:qualityLevel, bloom:bloomOn&&!bloomFailed,
      fps:fpsShown, frameMs:Math.round(frameEma*10)/10,
      pixelRatio:renderer.getPixelRatio() }; },
  };
}
