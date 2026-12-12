/* ============================================================
   ゲーセン フロア 3D描画（Three.js r128）
   ・ワールド座標は2D版と共通（x: 0..2560, y: 0..1440 → 3Dの x,z）
   ・筐体・キャラ・装飾を立体化し、斜め上から追うパースカメラ
   ・読み込み失敗時は arcade.html 側が Pixi/Canvas2D にフォールバック
   API: PWArcade3D.init(opts) / .frame(state) / .resize() /
        .screenToWorld(sx,sy) / .fx / .active
   state: { me, others, seats, proxId, panelId, cat, stampFx,
            machines, corners, decor, avatarDef, newShelf, now }
   ============================================================ */
(function () {
  'use strict';
  var T = null; // THREE
  var renderer = null, scene = null, camera = null;
  var W = 2560, H = 1440;
  var cabMap = {};       // machineId -> {group, lamp, lampGlow, ring, screenMat, chair, bounce, baseY}
  var avatarMap = {};    // id -> avatar object
  var catObj = null;
  var particles = [], ripples = [];
  var glowTex = null, shadowTex = null;
  var camPos = null, camTarget = null;
  var opts = {};
  var clock = 0;

  function wx(x) { return x - W / 2; }
  function wz(y) { return y - H / 2; }
  function hexInt(hex) { return parseInt(String(hex).slice(1), 16); }
  function shade(hex, f) {
    var n = hexInt(hex);
    var r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    var g = Math.min(255, Math.round(((n >> 8) & 255) * f));
    var b = Math.min(255, Math.round((n & 255) * f));
    return (r << 16) | (g << 8) | b;
  }
  function gradColors(grad) {
    var m = String(grad).match(/#[0-9a-fA-F]{6}/g);
    return m && m.length >= 2 ? [m[0], m[m.length - 1]] : ['#334155', '#1e293b'];
  }
  function mat(color, o) {
    o = o || {};
    return new T.MeshLambertMaterial({
      color: color,
      emissive: o.emissive !== undefined ? o.emissive : 0x000000,
      transparent: !!o.transparent,
      opacity: o.opacity !== undefined ? o.opacity : 1,
      side: o.side || T.FrontSide,
      map: o.map || null,
      depthWrite: o.depthWrite !== undefined ? o.depthWrite : true,
    });
  }
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new T.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }
  function makeGlowTex() {
    return canvasTex(128, 128, function (g) {
      var gr = g.createRadialGradient(64, 64, 2, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,.95)');
      gr.addColorStop(0.35, 'rgba(255,255,255,.34)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    });
  }
  function glowSprite(color, scale, opacity) {
    var m = new T.SpriteMaterial({
      map: glowTex, color: color, transparent: true, opacity: opacity,
      blending: T.AdditiveBlending, depthWrite: false,
    });
    var s = new T.Sprite(m);
    s.scale.set(scale, scale, 1);
    return s;
  }
  function blobShadow(rx, rz, opacity) {
    var m = new T.Mesh(
      new T.PlaneGeometry(rx * 2, rz * 2),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: opacity, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 1.2;
    m.renderOrder = 1;
    return m;
  }

  /* ── 床テクスチャ（市松＋カーペット＋レーンを1枚に焼く） ── */
  function buildFloor(corners) {
    var tex = canvasTex(2048, 1152, function (g) {
      var sx = 2048 / W, sy = 1152 / H;
      g.fillStyle = '#141b42'; g.fillRect(0, 0, 1280, 720);
      g.fillStyle = 'rgba(255,255,255,.05)';
      for (var gx = 0; gx < W; gx += 128)
        for (var gy = ((gx / 128) % 2) * 128; gy < H; gy += 256)
          g.fillRect(gx * sx, gy * sy, 128 * sx, 128 * sy);
      corners.forEach(function (c) {
        g.fillStyle = c.color + '3d';
        g.strokeStyle = c.color;
        g.lineWidth = 3;
        g.beginPath();
        g.roundRect(c.x * sx, c.y * sy, c.w * sx, c.h * sy, 14);
        g.fill(); g.stroke();
        g.font = '90px sans-serif'; g.textAlign = 'center';
        g.globalAlpha = 0.1; g.fillStyle = '#fff';
        g.fillText(c.icon, (c.x + c.w / 2) * sx, (c.y + c.h / 2 + 40) * sy);
        g.globalAlpha = 1;
      });
      // カーペットの幾何学柄（80年代ゲーセン風の小模様）
      var patCols = ['rgba(34,211,238,.16)', 'rgba(244,114,182,.14)', 'rgba(251,191,36,.12)', 'rgba(167,139,250,.15)'];
      for (var px = 64; px < W; px += 128) for (var py = 64; py < H; py += 128) {
        g.strokeStyle = patCols[((px + py) / 128 | 0) % 4]; g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(px * sx, (py - 26) * sy); g.lineTo((px + 26) * sx, py * sy);
        g.lineTo(px * sx, (py + 26) * sy); g.lineTo((px - 26) * sx, py * sy);
        g.closePath(); g.stroke();
        g.fillStyle = patCols[((px / 128 | 0) + 1) % 4];
        g.beginPath(); g.arc(px * sx, py * sy, 4.5 * sx, 0, 7); g.fill();
      }
      g.fillStyle = 'rgba(56,189,248,.1)';
      g.fillRect(0, 630 * sy, 2048, 30 * sy);
      g.fillRect(840 * sx, 0, 32 * sx, 1152);
      g.fillRect(1648 * sx, 0, 32 * sx, 1152);
      g.fillStyle = 'rgba(185,28,28,.5)';
      g.fillRect(1150 * sx, 1180 * sy, 250 * sx, (H - 1180) * sy);
      g.strokeStyle = 'rgba(251,191,36,.6)'; g.lineWidth = 2;
      g.beginPath();
      g.moveTo(1150 * sx, 1180 * sy); g.lineTo(1150 * sx, 1152);
      g.moveTo(1400 * sx, 1180 * sy); g.lineTo(1400 * sx, 1152);
      g.stroke();
    });
    // 壁の外側もカーペット柄で埋める（画面下部が暗い空白にならないように、
    // フロア外周まで柄のある床を大きく広げる）
    var apronTex = canvasTex(256, 256, function (g) {
      g.fillStyle = '#161e47'; g.fillRect(0, 0, 256, 256);
      g.fillStyle = 'rgba(255,255,255,.045)';
      g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128);
      var cols = ['rgba(34,211,238,.20)', 'rgba(244,114,182,.17)', 'rgba(251,191,36,.15)', 'rgba(167,139,250,.18)'];
      for (var i = 0; i < 4; i++) {
        var cx = 64 + (i % 2) * 128, cy = 64 + ((i / 2) | 0) * 128;
        g.strokeStyle = cols[i]; g.lineWidth = 3;
        g.beginPath();
        g.moveTo(cx, cy - 30); g.lineTo(cx + 30, cy); g.lineTo(cx, cy + 30); g.lineTo(cx - 30, cy);
        g.closePath(); g.stroke();
        g.fillStyle = cols[(i + 1) % 4];
        g.beginPath(); g.arc(cx, cy, 5, 0, 7); g.fill();
      }
    });
    apronTex.wrapS = apronTex.wrapT = T.RepeatWrapping;
    apronTex.repeat.set(14, 10);
    var floor = new T.Mesh(
      new T.PlaneGeometry(W + 2200, H + 2200),
      new T.MeshLambertMaterial({ map: apronTex })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2;
    scene.add(floor);
    var top = new T.Mesh(
      new T.PlaneGeometry(W, H),
      new T.MeshLambertMaterial({ map: tex })
    );
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0;
    scene.add(top);
  }

  /* ── 壁（北壁＋東西壁＋南の低い壁）。コーナー看板は発光プレーン ── */
  function buildWalls(corners) {
    var wallTex = canvasTex(1024, 128, function (g) {
      var wg = g.createLinearGradient(0, 0, 0, 128);
      wg.addColorStop(0, '#2b3670'); wg.addColorStop(0.7, '#232c5e'); wg.addColorStop(1, '#161e47');
      g.fillStyle = wg; g.fillRect(0, 0, 1024, 128);
      for (var x = 0; x < 1024; x += 44) {
        g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x, 0, 16, 92);
        g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x + 40, 0, 3, 92);
        g.fillStyle = 'rgba(148,197,255,.16)'; g.fillRect(x + 2, 6, 12, 3);
      }
      g.fillStyle = '#10173c'; g.fillRect(0, 92, 1024, 36);
      g.fillStyle = 'rgba(34,211,238,.9)'; g.fillRect(0, 90, 1024, 3);
      g.fillStyle = 'rgba(244,114,182,.75)'; g.fillRect(0, 85, 1024, 2);
    });
    wallTex.wrapS = T.RepeatWrapping; wallTex.repeat.x = 4;
    var wallMat = new T.MeshLambertMaterial({ map: wallTex });
    var WH = 300;
    var north = new T.Mesh(new T.BoxGeometry(W + 240, WH, 40), wallMat);
    north.position.set(0, WH / 2, wz(0) - 24);
    scene.add(north);
    var west = new T.Mesh(new T.BoxGeometry(40, WH, H + 240), wallMat);
    west.position.set(wx(0) - 24, WH / 2, 0);
    scene.add(west);
    var east = west.clone(); east.position.x = wx(W) + 24;
    scene.add(east);
    var south = new T.Mesh(new T.BoxGeometry(W + 240, 42, 36),
      mat(0x1a2350, { emissive: 0x0a1030 }));
    south.position.set(0, 21, wz(H) + 22);
    scene.add(south);
    var trim = new T.Mesh(new T.BoxGeometry(W + 240, 5, 40),
      mat(0x22d3ee, { emissive: 0x1899b8 }));
    trim.position.set(0, 44, wz(H) + 22);
    scene.add(trim);
    // コーナー看板（北壁・東西壁に発光プレート）
    corners.forEach(function (c) {
      var label = c.icon + ' ' + c.name;
      var tex = canvasTex(512, 84, function (g) {
        g.fillStyle = '#060916'; g.beginPath(); g.roundRect(2, 2, 508, 80, 16); g.fill();
        g.strokeStyle = c.color; g.lineWidth = 5;
        g.beginPath(); g.roundRect(4, 4, 504, 76, 14); g.stroke();
        g.fillStyle = '#fde68a';
        for (var i = 0; i < 16; i++) { g.beginPath(); g.arc(26 + i * 30.6, 13, 4, 0, 7); g.fill(); }
        g.fillStyle = '#fff'; g.font = '800 40px sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(label, 256, 50);
      });
      if (c.key === 'entrance') return;
      var sign = new T.Mesh(
        new T.PlaneGeometry(380, 62),
        new T.MeshBasicMaterial({ map: tex, transparent: true, side: T.DoubleSide })
      );
      sign.position.set(wx(c.x + c.w / 2), 322, wz(c.y + 26));
      scene.add(sign);
      [-160, 160].forEach(function (dx) {
        var wire = new T.Mesh(new T.CylinderGeometry(1.8, 1.8, 130, 5), mat(0x0a0e22));
        wire.position.set(wx(c.x + c.w / 2) + dx, 388, wz(c.y + 26));
        scene.add(wire);
      });
      var gl = glowSprite(hexInt(c.color), 360, 0.15);
      gl.position.copy(sign.position); gl.position.y -= 6;
      scene.add(gl);
    });
    // 入口サイン
    var etex = canvasTex(640, 96, function (g) {
      g.fillStyle = '#05101e'; g.beginPath(); g.roundRect(2, 2, 636, 92, 18); g.fill();
      g.strokeStyle = '#22d3ee'; g.lineWidth = 4;
      g.beginPath(); g.roundRect(4, 4, 632, 88, 16); g.stroke();
      g.fillStyle = '#fde68a';
      for (var i = 0; i < 20; i++) {
        g.beginPath(); g.arc(24 + i * 31, 14, 4.4, 0, 7); g.fill();
        g.beginPath(); g.arc(24 + i * 31, 82, 4.4, 0, 7); g.fill();
      }
      g.fillStyle = '#a5f3fc'; g.font = '900 46px sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('✦ GAME CENTER ✦', 320, 50);
    });
    var esign = new T.Mesh(new T.PlaneGeometry(500, 75),
      new T.MeshBasicMaterial({ map: etex, transparent: true, side: T.DoubleSide }));
    esign.position.set(wx(1275), 258, wz(1346));
    scene.add(esign);
    [-250, 250].forEach(function (dx) {
      var pole = new T.Mesh(new T.CylinderGeometry(6, 6, 258, 8), mat(0x334155));
      pole.position.set(wx(1275) + dx, 129, wz(1346));
      scene.add(pole);
    });
    var eglow = glowSprite(0x22d3ee, 620, 0.2);
    eglow.position.set(wx(1275), 258, wz(1346));
    scene.add(eglow);
  }

  /* ── 筐体（立体） ── */
  function cabinetTexture(m) {
    var cols = gradColors(m.grad);
    return canvasTex(384, 495, function (g) { g.scale(1.5, 1.5);
      var gr = g.createLinearGradient(0, 0, 256, 330);
      gr.addColorStop(0, cols[0]); gr.addColorStop(1, cols[1]);
      g.fillStyle = gr; g.fillRect(0, 0, 256, 330);
      g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(0, 0, 256, 34);
      // マーキー
      g.fillStyle = 'rgba(6,9,22,.88)';
      g.beginPath(); g.roundRect(12, 12, 232, 52, 12); g.fill();
      g.fillStyle = '#fde68a';
      for (var i = 0; i < 8; i++) { g.beginPath(); g.arc(30 + i * 28, 20, 3.6, 0, 7); g.fill(); }
      g.fillStyle = '#fff';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      var title = m.title, tfs = 30;
      g.font = '800 ' + tfs + 'px sans-serif';
      while (g.measureText(title).width > 216 && tfs > 13) {
        tfs -= 2; g.font = '800 ' + tfs + 'px sans-serif';
      }
      g.fillText(title, 128, 44);
      if (m.isNew) {
        g.fillStyle = '#ef4444';
        g.beginPath(); g.roundRect(192, 70, 54, 26, 7); g.fill();
        g.fillStyle = '#fff'; g.font = '800 17px sans-serif';
        g.fillText('NEW', 219, 84);
      }
      // 画面
      g.fillStyle = '#0d1738';
      g.beginPath(); g.roundRect(24, 104, 208, 138, 14); g.fill();
      var sg = g.createLinearGradient(0, 104, 0, 242);
      sg.addColorStop(0, 'rgba(96,140,255,.5)'); sg.addColorStop(1, 'rgba(20,30,80,.1)');
      g.fillStyle = sg;
      g.beginPath(); g.roundRect(24, 104, 208, 138, 14); g.fill();
      g.font = '86px sans-serif';
      g.fillText(m.emoji, 128, 176);
      // CRT走査線＋ガラス反射
      g.fillStyle = 'rgba(0,0,0,.16)';
      for (var sy2 = 108; sy2 < 240; sy2 += 4) g.fillRect(26, sy2, 204, 1.6);
      var rg = g.createLinearGradient(24, 104, 232, 242);
      rg.addColorStop(0, 'rgba(255,255,255,.34)'); rg.addColorStop(0.35, 'rgba(255,255,255,.05)');
      rg.addColorStop(0.6, 'rgba(255,255,255,0)'); rg.addColorStop(1, 'rgba(255,255,255,.12)');
      g.fillStyle = rg;
      g.beginPath(); g.roundRect(24, 104, 208, 138, 14); g.fill();
      g.strokeStyle = cols[0]; g.lineWidth = 3;
      g.beginPath(); g.roundRect(24, 104, 208, 138, 14); g.stroke();
      // コントロールパネル
      g.fillStyle = 'rgba(0,0,0,.42)';
      g.beginPath(); g.roundRect(24, 262, 208, 46, 12); g.fill();
      g.strokeStyle = '#cbd5e1'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(58, 298); g.lineTo(66, 276); g.stroke();
      g.fillStyle = '#ef4444'; g.beginPath(); g.arc(68, 272, 9, 0, 7); g.fill();
      ['#f87171', '#facc15', '#4ade80'].forEach(function (bc, i) {
        g.fillStyle = bc; g.beginPath(); g.arc(118 + i * 34, 286, 10, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,.55)';
        g.beginPath(); g.arc(115 + i * 34, 282, 3.4, 0, 7); g.fill();
      });
    });
  }
  // マーキー看板テクスチャ: ゲーム名を大きく・高コントラストで（離れても読める）
  function marqueeTexture(m) {
    var cols = gradColors(m.grad);
    return canvasTex(512, 128, function (g) {
      var gr = g.createLinearGradient(0, 0, 0, 128);
      gr.addColorStop(0, '#0a0f26'); gr.addColorStop(0.5, '#141c44'); gr.addColorStop(1, '#0a0f26');
      g.fillStyle = gr; g.fillRect(0, 0, 512, 128);
      g.strokeStyle = cols[0]; g.lineWidth = 6;
      g.beginPath(); g.roundRect(5, 5, 502, 118, 16); g.stroke();
      g.fillStyle = '#fde68a';
      for (var i = 0; i < 12; i++) {
        g.beginPath(); g.arc(28 + i * 41.5, 16, 4.5, 0, 7); g.fill();
        g.beginPath(); g.arc(28 + i * 41.5, 112, 4.5, 0, 7); g.fill();
      }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      var title = m.title, fs = 62;
      g.font = '900 ' + fs + 'px sans-serif';
      while (g.measureText(title).width > 472 && fs > 24) {
        fs -= 4; g.font = '900 ' + fs + 'px sans-serif';
      }
      g.lineWidth = Math.max(4, fs / 9); g.strokeStyle = 'rgba(0,0,0,.85)';
      g.strokeText(title, 256, 66);
      g.fillStyle = '#ffffff';
      g.fillText(title, 256, 66);
    });
  }
  function buildCabinet(m, x, y, mini) {
    var cols = gradColors(m.grad);
    var s = mini ? 0.72 : 1;
    var g = new T.Group();
    g.position.set(wx(x), 0, wz(y));
    var bodyW = 152 * s, bodyH = 196 * s, bodyD = 92 * s;
    var front = new T.MeshLambertMaterial({ map: cabinetTexture(m), emissive: 0x222233 });
    var side = mat(shade(cols[1], 0.72));
    var top = mat(shade(cols[0], 1.15), { emissive: shade(cols[0], 0.25) });
    var back = mat(shade(cols[1], 0.5));
    var body = new T.Mesh(
      new T.BoxGeometry(bodyW, bodyH, bodyD),
      [side, side, top, back, front, back]
    );
    body.position.y = bodyH / 2;
    g.add(body);
    // マーキー（発光する立体看板）前面にゲーム名を表示
    var mqSide = mat(shade(cols[0], 1.25), { emissive: shade(cols[0], 0.55) });
    var mqFront = new T.MeshBasicMaterial({ map: marqueeTexture(m) });
    var marquee = new T.Mesh(new T.BoxGeometry(bodyW * 0.98, 42 * s, 12 * s),
      [mqSide, mqSide, mqSide, mqSide, mqFront, mqSide]);
    marquee.position.set(0, bodyH - 23 * s, bodyD / 2 + 3 * s);
    g.add(marquee);
    // 天板トリム＋蹴込み
    var trimTop = new T.Mesh(new T.BoxGeometry(bodyW + 6 * s, 7 * s, bodyD + 6 * s), mat(0x1e293b));
    trimTop.position.y = bodyH + 2 * s; g.add(trimTop);
    var kick = new T.Mesh(new T.BoxGeometry(bodyW * 0.96, 20 * s, 5 * s), mat(0x111827));
    kick.position.set(0, 10 * s, bodyD / 2 + 1 * s); g.add(kick);
    // 側面ストライプ
    [-1, 1].forEach(function (sd) {
      var stripe = new T.Mesh(new T.BoxGeometry(3 * s, bodyH * 0.72, 14 * s),
        mat(hexInt(cols[0]), { emissive: shade(cols[0], 0.4) }));
      stripe.position.set(sd * (bodyW / 2 + 1 * s), bodyH * 0.52, bodyD * 0.18);
      g.add(stripe);
    });
    // 傾斜コントロールデッキ＋スティック＋ボタン（立体）
    var deck = new T.Mesh(new T.BoxGeometry(bodyW * 0.92, 9 * s, 40 * s), mat(0x1f2937));
    deck.position.set(0, bodyH * 0.34, bodyD / 2 + 13 * s);
    deck.rotation.x = -0.32;
    g.add(deck);
    var stickBase = new T.Group();
    stickBase.position.set(-bodyW * 0.26, bodyH * 0.34 + 7 * s, bodyD / 2 + 16 * s);
    var shaft = new T.Mesh(new T.CylinderGeometry(2.6 * s, 2.6 * s, 26 * s, 8), mat(0xcbd5e1));
    shaft.position.y = 12 * s; shaft.rotation.x = -0.18;
    var ballTop = new T.Mesh(new T.SphereGeometry(9 * s, 14, 12),
      mat(0xef4444, { emissive: 0x450a0a }));
    ballTop.position.set(0, 26 * s, 4 * s);
    stickBase.add(shaft, ballTop);
    g.add(stickBase);
    [0xf87171, 0xfacc15, 0x4ade80].forEach(function (bc, bi) {
      var btn = new T.Mesh(new T.CylinderGeometry(9.5 * s, 10.5 * s, 6 * s, 16),
        mat(bc, { emissive: shade('#' + bc.toString(16).padStart(6, '0'), 0.35) }));
      btn.position.set(bodyW * (0.02 + bi * 0.17), bodyH * 0.34 + 8 * s, bodyD / 2 + 15 * s);
      btn.rotation.x = -0.32;
      g.add(btn);
    });
    // コイン扉
    var coinDoor = new T.Mesh(new T.BoxGeometry(44 * s, 52 * s, 4 * s), mat(0x374151));
    coinDoor.position.set(bodyW * 0.24, 44 * s, bodyD / 2 + 2 * s);
    g.add(coinDoor);
    [-10, 10].forEach(function (dx) {
      var slotM = new T.Mesh(new T.BoxGeometry(4 * s, 16 * s, 3 * s), mat(0xfbbf24, { emissive: 0x6b4a05 }));
      slotM.position.set(bodyW * 0.24 + dx * s, 54 * s, bodyD / 2 + 4.5 * s);
      g.add(slotM);
    });
    // 画面グロー
    var sglow = glowSprite(hexInt(cols[0]), 210 * s, 0.34);
    sglow.position.set(0, bodyH * 0.52, bodyD / 2 + 14);
    g.add(sglow);
    // 床の光だまり
    var pool = new T.Mesh(
      new T.PlaneGeometry(300 * s, 210 * s),
      new T.MeshBasicMaterial({ map: glowTex, color: hexInt(cols[0]), transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthWrite: false })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 1.6, 44 * s);
    pool.renderOrder = 2;
    g.add(pool);
    var sh = blobShadow(96 * s, 62 * s, 0.5);
    sh.position.z = 8;
    g.add(sh);
    // ランプ（状態色）
    var lamp = new T.Mesh(new T.SphereGeometry(9 * s, 12, 10),
      mat(0x4ade80, { emissive: 0x22c55e }));
    lamp.position.set(-bodyW / 2 + 16 * s, bodyH - 14 * s, bodyD / 2 + 4);
    g.add(lamp);
    var lampGlow = glowSprite(0x4ade80, 62 * s, 0.55);
    lampGlow.position.copy(lamp.position);
    g.add(lampGlow);
    // 椅子
    var chair = new T.Group();
    var seat = new T.Mesh(new T.CylinderGeometry(27 * s, 27 * s, 11 * s, 18), mat(0x475569));
    seat.position.y = 44 * s;
    var backr = new T.Mesh(new T.BoxGeometry(50 * s, 44 * s, 9 * s), mat(0x3b4a63));
    backr.position.set(0, 72 * s, 24 * s);
    var leg = new T.Mesh(new T.CylinderGeometry(5 * s, 16 * s, 40 * s, 10), mat(0x334155));
    leg.position.y = 20 * s;
    chair.add(seat, backr, leg);
    chair.position.set(0, 0, bodyD / 2 + 52 * s);
    g.add(chair);
    // 募集中リング
    var ring = new T.Mesh(
      new T.RingGeometry(58 * s, 68 * s, 40),
      new T.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 2.4, bodyD / 2 + 52 * s);
    ring.visible = false;
    ring.renderOrder = 3;
    g.add(ring);
    scene.add(g);
    cabMap[m.id] = {
      group: g, lamp: lamp, lampGlow: lampGlow, ring: ring, chair: chair,
      sglow: sglow, bounce: 0, mini: mini, m: m,
    };
  }

  /* ── 装飾（立体） ── */
  function labelSprite(text, size, color, bg) {
    var fs = 44;
    var c = document.createElement('canvas');
    var g0 = c.getContext('2d');
    g0.font = '800 ' + fs + 'px sans-serif';
    var tw = Math.ceil(g0.measureText(text).width);
    c.width = tw + 36; c.height = 66;
    var g = c.getContext('2d');
    if (bg) {
      g.fillStyle = bg;
      g.beginPath(); g.roundRect(2, 4, c.width - 4, 58, 29); g.fill();
    }
    g.font = '800 ' + fs + 'px sans-serif';
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, c.width / 2, 35);
    var tex = new T.CanvasTexture(c);
    var sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    var h = size;
    sp.scale.set(h * c.width / c.height, h, 1);
    return sp;
  }
  function buildDecor(d) {
    function grp(x, y) {
      var g = new T.Group();
      g.position.set(wx(x), 0, wz(y));
      scene.add(g);
      return g;
    }
    // 観葉植物
    d.plants.forEach(function (p) {
      var g = grp(p[0], p[1]);
      var pot = new T.Mesh(new T.CylinderGeometry(20, 15, 30, 12), mat(0x7c4a2d));
      pot.position.y = 15; g.add(pot);
      [[0, 62, 0, 30], [-20, 48, 6, 21], [20, 50, -4, 22], [2, 84, 0, 24]].forEach(function (b) {
        var leaf = new T.Mesh(new T.SphereGeometry(b[3], 10, 8), mat(0x1d7a3a, { emissive: 0x06350f }));
        leaf.position.set(b[0], b[1], b[2]);
        g.add(leaf);
      });
      g.add(blobShadow(34, 24, 0.45));
    });
    // ベンチ
    d.benches.forEach(function (b) {
      var g = grp(b[0], b[1]);
      var seat = new T.Mesh(new T.BoxGeometry(150, 13, 46), mat(0x7c4a2d));
      seat.position.y = 42; g.add(seat);
      var back = new T.Mesh(new T.BoxGeometry(150, 40, 10), mat(0x5b3a24));
      back.position.set(0, 72, -20); g.add(back);
      [-60, 60].forEach(function (dx) {
        var leg = new T.Mesh(new T.BoxGeometry(12, 42, 38), mat(0x33241a));
        leg.position.set(dx, 21, 0); g.add(leg);
      });
      g.add(blobShadow(88, 40, 0.45));
    });
    // ガチャ
    var gachaCols = [0xef4444, 0x3b82f6, 0xeab308];
    d.gacha.forEach(function (p, i) {
      var g = grp(p[0], p[1]);
      var base = new T.Mesh(new T.BoxGeometry(64, 78, 58), mat(gachaCols[i], { emissive: shade('#' + gachaCols[i].toString(16).padStart(6, '0'), 0.22) }));
      base.position.y = 39; g.add(base);
      var dome = new T.Mesh(new T.SphereGeometry(37, 18, 14),
        mat(0xbee6ff, { transparent: true, opacity: 0.32, depthWrite: false }));
      dome.position.y = 104; g.add(dome);
      var capCols = [0xf472b6, 0x4ade80, 0xfbbf24, 0x38bdf8, 0xa78bfa, 0xfb923c, 0xf87171, 0x34d399];
      for (var j = 0; j < 12; j++) {
        var cap = new T.Mesh(new T.SphereGeometry(10.5, 10, 8), mat(capCols[j % capCols.length]));
        var a = j * 2.4, r = 12 + (j % 3) * 8;
        cap.position.set(Math.cos(a) * r, 84 + (j % 4) * 11, Math.sin(a) * r);
        g.add(cap);
      }
      var slot = new T.Mesh(new T.BoxGeometry(30, 20, 4), mat(0x1f2937));
      slot.position.set(0, 26, 30); g.add(slot);
      var lb = labelSprite('ガチャ', 30, '#ffffff', 'rgba(10,14,34,.88)');
      lb.position.y = 162; g.add(lb);
      g.add(blobShadow(48, 36, 0.5));
    });
    // 景品交換所
    (function () {
      var g = grp(d.prize.x, d.prize.y);
      var counter = new T.Mesh(new T.BoxGeometry(200, 92, 76), mat(0x4c1d95, { emissive: 0x1e0845 }));
      counter.position.y = 46; g.add(counter);
      var glass = new T.Mesh(new T.BoxGeometry(186, 44, 62),
        mat(0xc4b5fd, { transparent: true, opacity: 0.3, depthWrite: false }));
      glass.position.y = 112; g.add(glass);
      ['🧸', '🎁', '🏆', '🎮'].forEach(function (em, i) {
        var sp = labelSprite(em, 44, '#fff', null);
        sp.position.set(-78 + i * 52, 112, 0);
        g.add(sp);
      });
      var lb = labelSprite('景品交換所', 32, '#fde68a', 'rgba(10,14,34,.88)');
      lb.position.y = 168; g.add(lb);
      g.add(blobShadow(130, 56, 0.5));
    })();
    // ランキングボード
    (function () {
      var g = grp(d.rankBoard.x, d.rankBoard.y);
      var board = new T.Mesh(new T.BoxGeometry(150, 168, 14), mat(0x78350f));
      board.position.y = 104; g.add(board);
      var paper = new T.Mesh(new T.PlaneGeometry(128, 146), mat(0xfef3c7));
      paper.position.set(0, 104, 8); g.add(paper);
      var t = labelSprite('🏆', 52, '#fff', null); t.position.set(0, 148, 14); g.add(t);
      var lb = labelSprite('ランキング', 34, '#92400e', null); lb.position.set(0, 100, 14); g.add(lb);
      [-58, 58].forEach(function (dx) {
        var leg = new T.Mesh(new T.BoxGeometry(11, 40, 11), mat(0x5b3410));
        leg.position.set(dx, 20, 0); g.add(leg);
      });
      g.add(blobShadow(88, 36, 0.45));
    })();
    // ジュークボックス
    (function () {
      var g = grp(d.jukebox.x, d.jukebox.y);
      var body = new T.Mesh(new T.BoxGeometry(92, 96, 56), mat(0xdb2777, { emissive: 0x4a0a2a }));
      body.position.y = 48; g.add(body);
      var arch = new T.Mesh(new T.CylinderGeometry(46, 46, 56, 20, 1, false, 0, Math.PI), mat(0xec4899, { emissive: 0x5b1030 }));
      arch.rotation.z = Math.PI / 2; arch.rotation.y = Math.PI / 2;
      arch.position.y = 96; g.add(arch);
      var disc = new T.Mesh(new T.CylinderGeometry(26, 26, 4, 24), mat(0x1f2937));
      disc.rotation.x = Math.PI / 2;
      disc.position.set(0, 104, 36); g.add(disc);
      var hub = new T.Mesh(new T.CylinderGeometry(7, 7, 6, 12), mat(0xfde68a, { emissive: 0x8a6a10 }));
      hub.rotation.x = Math.PI / 2;
      hub.position.set(0, 104, 39); g.add(hub);
      var lb = labelSprite('🎵 BGM', 30, '#ffffff', 'rgba(10,14,34,.88)');
      lb.position.y = 176; g.add(lb);
      var gl = glowSprite(0xf472b6, 260, 0.3); gl.position.y = 90; g.add(gl);
      g.add(blobShadow(66, 44, 0.5));
      g.userData.disc = disc;
      decorAnim.push(g);
    })();
    // おみくじ（鳥居）
    (function () {
      var g = grp(d.omikuji.x, d.omikuji.y);
      [-52, 52].forEach(function (dx) {
        var pole = new T.Mesh(new T.CylinderGeometry(9, 10, 176, 10), mat(0xb91c1c, { emissive: 0x3d0606 }));
        pole.position.set(dx, 88, 0); g.add(pole);
      });
      var top1 = new T.Mesh(new T.BoxGeometry(168, 15, 20), mat(0x991b1b));
      top1.position.y = 178; g.add(top1);
      var top2 = new T.Mesh(new T.BoxGeometry(140, 12, 16), mat(0xb91c1c));
      top2.position.y = 150; g.add(top2);
      var box = new T.Mesh(new T.BoxGeometry(74, 56, 50), mat(0xfef3c7));
      box.position.y = 42; g.add(box);
      var lb = labelSprite('おみくじ', 34, '#b91c1c', 'rgba(254,243,199,.95)');
      lb.position.set(0, 46, 30); g.add(lb);
      g.add(blobShadow(84, 40, 0.45));
    })();
    // 自販機
    (function () {
      var g = grp(d.vending.x, d.vending.y);
      var tex = canvasTex(160, 256, function (gg) {
        gg.fillStyle = '#0284c7'; gg.fillRect(0, 0, 160, 256);
        gg.fillStyle = '#e0f2fe'; gg.beginPath(); gg.roundRect(12, 14, 92, 150, 8); gg.fill();
        var cols = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#ec4899', '#a78bfa', '#facc15', '#34d399', '#fb923c'];
        cols.forEach(function (cc, j) {
          gg.fillStyle = cc;
          gg.beginPath(); gg.roundRect(20 + (j % 3) * 28, 24 + Math.floor(j / 3) * 46, 20, 36, 5); gg.fill();
        });
        gg.fillStyle = '#0c4a6e'; gg.beginPath(); gg.roundRect(12, 182, 92, 52, 8); gg.fill();
        gg.fillStyle = '#fde68a'; gg.beginPath(); gg.arc(130, 52, 13, 0, 7); gg.fill();
        gg.fillStyle = 'rgba(255,255,255,.9)'; gg.beginPath(); gg.roundRect(118, 84, 26, 64, 6); gg.fill();
        gg.font = '34px sans-serif'; gg.textAlign = 'center';
        gg.fillText('🥤', 58, 216);
      });
      var body = new T.Mesh(new T.BoxGeometry(86, 178, 62),
        [mat(0x0369a1), mat(0x0369a1), mat(0x38bdf8), mat(0x075985),
         new T.MeshLambertMaterial({ map: tex, emissive: 0x113355 }), mat(0x075985)]);
      body.position.y = 89; g.add(body);
      var gl = glowSprite(0x38bdf8, 220, 0.26); gl.position.y = 100; g.add(gl);
      g.add(blobShadow(60, 44, 0.5));
    })();
    // クレーン
    (function () {
      var g = grp(d.crane.x, d.crane.y);
      var base = new T.Mesh(new T.BoxGeometry(150, 62, 96), mat(0x7e22ce, { emissive: 0x2a0a45 }));
      base.position.y = 31; g.add(base);
      var glass = new T.Mesh(new T.BoxGeometry(142, 118, 88),
        mat(0xbae6fd, { transparent: true, opacity: 0.2, depthWrite: false }));
      glass.position.y = 121; g.add(glass);
      var roof = new T.Mesh(new T.BoxGeometry(156, 16, 100), mat(0x581c87, { emissive: 0x1e0635 }));
      roof.position.y = 188; g.add(roof);
      ['🧸', '🐱', '🐰', '🐼', '🦊', '🐸'].forEach(function (em, i) {
        var sp = labelSprite(em, 46, '#fff', null);
        sp.position.set(-48 + (i % 3) * 48, 84 + Math.floor(i / 3) * 34, (i % 2) * 22 - 11);
        g.add(sp);
      });
      var rail = new T.Mesh(new T.BoxGeometry(130, 6, 8), mat(0x475569));
      rail.position.y = 172; g.add(rail);
      var claw = new T.Group();
      var wire = new T.Mesh(new T.CylinderGeometry(1.8, 1.8, 52, 6), mat(0xcbd5e1));
      wire.position.y = -26; claw.add(wire);
      [-1, 1].forEach(function (s) {
        var arm = new T.Mesh(new T.CylinderGeometry(3, 2, 34, 6), mat(0x334155));
        arm.position.set(s * 11, -62, 0);
        arm.rotation.z = s * 0.5;
        claw.add(arm);
      });
      claw.position.set(18, 172, 0);
      g.add(claw);
      var lb = labelSprite('クレーン', 32, '#fde68a', 'rgba(10,14,34,.88)');
      lb.position.y = 224; g.add(lb);
      g.add(blobShadow(92, 60, 0.5));
      g.userData.claw = claw;
      decorAnim.push(g);
    })();
    // フォトスポット
    (function () {
      var g = grp(d.photo.x, d.photo.y);
      var ring = new T.Mesh(new T.RingGeometry(76, 86, 44),
        new T.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.85, side: T.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 2; ring.renderOrder = 2;
      g.add(ring);
      [-72, 72].forEach(function (dx) {
        var pole = new T.Mesh(new T.CylinderGeometry(6, 6, 168, 8), mat(0x831843));
        pole.position.set(dx, 84, -30); g.add(pole);
      });
      var bar = new T.Mesh(new T.BoxGeometry(168, 20, 14), mat(0xdb2777, { emissive: 0x4a0a2a }));
      bar.position.set(0, 172, -30); g.add(bar);
      var lb = labelSprite('📸 フォトスポット', 34, '#ffffff', null);
      lb.position.set(0, 174, -18); g.add(lb);
      ['⭐', '💖', '🎈'].forEach(function (em, i) {
        var sp = labelSprite(em, 40, '#fff', null);
        sp.position.set(-58 + i * 58, 128 - (i % 2) * 16, -24);
        g.add(sp);
      });
    })();
    // ダンスフロア（光るタイル＋ミラーボール）
    (function () {
      var g = grp(d.dance.x, d.dance.y);
      var tileCols = [0xec4899, 0x22d3ee, 0xfbbf24, 0xa78bfa, 0x4ade80, 0xf87171];
      var tiles = [];
      for (var i = 0; i < 5; i++) for (var j = 0; j < 4; j++) {
        var tile = new T.Mesh(new T.BoxGeometry(52, 5, 52),
          mat(tileCols[(i + j) % tileCols.length], { emissive: tileCols[(i + j) % tileCols.length], transparent: true, opacity: 0.82 }));
        tile.position.set(-112 + i * 56, 2.5, -84 + j * 56);
        g.add(tile);
        tiles.push(tile);
      }
      var ball = new T.Mesh(new T.SphereGeometry(30, 18, 14),
        mat(0xe2e8f0, { emissive: 0x64748b }));
      ball.position.y = 300;
      g.add(ball);
      var wire = new T.Mesh(new T.CylinderGeometry(1.8, 1.8, 150, 5), mat(0x0a0e22));
      wire.position.y = 400;
      g.add(wire);
      var gl = glowSprite(0xf472b6, 340, 0.3); gl.position.y = 290; g.add(gl);
      var lb = labelSprite('🪩 ダンスフロア', 32, '#ffffff', 'rgba(10,14,34,.88)');
      lb.position.y = 362; g.add(lb);
      g.userData.tiles = tiles;
      g.userData.ball = ball;
      decorAnim.push(g);
    })();
    // 掲示板
    (function () {
      var g = grp(d.bulletin.x, d.bulletin.y);
      var board = new T.Mesh(new T.BoxGeometry(170, 150, 14), mat(0x92400e));
      board.position.y = 118; g.add(board);
      var cork = new T.Mesh(new T.PlaneGeometry(150, 130), mat(0xd6a35c));
      cork.position.set(0, 118, 8); g.add(cork);
      var noteCols = [0xfef9c3, 0xfbcfe8, 0xbfdbfe, 0xbbf7d0, 0xfed7aa, 0xe9d5ff];
      noteCols.forEach(function (nc, i) {
        var note = new T.Mesh(new T.PlaneGeometry(36, 36), mat(nc));
        note.position.set(-48 + (i % 3) * 48, 150 - Math.floor(i / 3) * 52, 10);
        note.rotation.z = (i % 2 ? 1 : -1) * 0.07;
        g.add(note);
      });
      var lb = labelSprite('📌 掲示板', 34, '#ffffff', 'rgba(10,14,34,.88)');
      lb.position.y = 216; g.add(lb);
      [-66, 66].forEach(function (dx) {
        var leg = new T.Mesh(new T.BoxGeometry(12, 46, 12), mat(0x5b3410));
        leg.position.set(dx, 23, 0); g.add(leg);
      });
      g.add(blobShadow(100, 40, 0.45));
    })();
    // プリクラ筐体
    (function () {
      var g = grp(d.purikura.x, d.purikura.y);
      var body = new T.Mesh(new T.BoxGeometry(120, 200, 84), mat(0xec4899, { emissive: 0x4a0a2a }));
      body.position.y = 100; g.add(body);
      var curtain = new T.Mesh(new T.PlaneGeometry(96, 150),
        mat(0xf9a8d4, { transparent: true, opacity: 0.92, side: T.DoubleSide }));
      curtain.position.set(0, 108, 44); g.add(curtain);
      var heart = labelSprite('💖', 56, '#fff', null);
      heart.position.set(0, 150, 52); g.add(heart);
      var lb = labelSprite('プリクラ', 36, '#ffffff', 'rgba(131,24,67,.92)');
      lb.position.y = 232; g.add(lb);
      var gl = glowSprite(0xf472b6, 280, 0.3); gl.position.y = 130; g.add(gl);
      g.add(blobShadow(80, 56, 0.5));
    })();
    // 提灯
    var lanternCols = [0xf472b6, 0x22d3ee, 0xfbbf24, 0xa78bfa, 0x4ade80];
    for (var li = 0; li < 24; li++) {
      var lx = -1150 + (li % 8) * 330;
      var lz = -560 + Math.floor(li / 8) * 520;
      var col = lanternCols[li % lanternCols.length];
      var lg = new T.Group();
      lg.position.set(lx, 442 - (li % 3) * 18, lz);
      var wire = new T.Mesh(new T.CylinderGeometry(1.6, 1.6, 70, 5), mat(0x0a0e22));
      wire.position.y = 52; lg.add(wire);
      var lamp = new T.Mesh(new T.SphereGeometry(16, 14, 12),
        mat(col, { emissive: col, transparent: true, opacity: 0.94 }));
      lamp.scale.y = 1.18;
      lg.add(lamp);
      var gl2 = glowSprite(col, 104, 0.28);
      lg.add(gl2);
      lg.userData.sway = li * 1.37;
      scene.add(lg);
      lanterns.push(lg);
    }
  }
  var decorAnim = [], lanterns = [];

  /* ── キャラ（3Dちび） ── */
  var SKIN = 0xffd9b3;
  function accMesh(acc) {
    var g = new T.Group();
    var HY = 96; // 頭中心高さ
    if (acc === 1) { // 猫耳
      [-17, 17].forEach(function (dx) {
        var ear = new T.Mesh(new T.ConeGeometry(11, 22, 8), mat(0x334155));
        ear.position.set(dx, HY + 30, 0); ear.rotation.z = dx < 0 ? 0.28 : -0.28;
        var inner = new T.Mesh(new T.ConeGeometry(6, 13, 8), mat(0xf9a8d4));
        inner.position.set(dx, HY + 29, 6); inner.rotation.z = ear.rotation.z;
        g.add(ear, inner);
      });
    } else if (acc === 2) { // リボン
      [-13, 13].forEach(function (dx) {
        var w = new T.Mesh(new T.SphereGeometry(11, 10, 8), mat(0xef4444, { emissive: 0x450a0a }));
        w.scale.set(1.25, 0.8, 0.55);
        w.position.set(20 + dx, HY + 26, 10);
        g.add(w);
      });
      var knot = new T.Mesh(new T.SphereGeometry(6.5, 10, 8), mat(0xb91c1c));
      knot.position.set(20, HY + 26, 13); g.add(knot);
    } else if (acc === 3) { // 王冠
      var band = new T.Mesh(new T.CylinderGeometry(20, 21, 13, 14, 1, true),
        mat(0xfbbf24, { emissive: 0x7a5205, side: T.DoubleSide }));
      band.position.y = HY + 30; band.rotation.z = 0.1; g.add(band);
      for (var i = 0; i < 5; i++) {
        var a = i / 5 * Math.PI * 2;
        var spike = new T.Mesh(new T.ConeGeometry(5.5, 15, 6), mat(0xfcd34d, { emissive: 0x7a5205 }));
        spike.position.set(Math.cos(a) * 19, HY + 42, Math.sin(a) * 19);
        g.add(spike);
      }
    } else if (acc === 4) { // 天使の輪
      var halo = new T.Mesh(new T.TorusGeometry(19, 3.6, 10, 28),
        mat(0xfde68a, { emissive: 0xc9a227 }));
      halo.rotation.x = Math.PI / 2 - 0.22;
      halo.position.y = HY + 46; g.add(halo);
      var gl = glowSprite(0xfde68a, 96, 0.5); gl.position.y = HY + 46; g.add(gl);
    } else if (acc === 5) { // サングラス
      [-12, 12].forEach(function (dx) {
        var lens = new T.Mesh(new T.BoxGeometry(20, 13, 4), mat(0x111827));
        lens.position.set(dx, HY + 4, 25); g.add(lens);
      });
      var bridge = new T.Mesh(new T.BoxGeometry(10, 4, 4), mat(0x111827));
      bridge.position.set(0, HY + 7, 25); g.add(bridge);
    } else if (acc === 6) { // 星
      var sp = labelSprite('⭐', 34, '#fff', null);
      sp.position.set(22, HY + 24, 12); g.add(sp);
    } else if (acc === 7) { // ヘッドホン
      var band2 = new T.Mesh(new T.TorusGeometry(28, 4.5, 8, 24, Math.PI), mat(0x1f2937));
      band2.position.y = HY + 4; g.add(band2);
      [-28, 28].forEach(function (dx) {
        var cup = new T.Mesh(new T.CylinderGeometry(11, 11, 9, 14), mat(0x374151, { emissive: 0x0b1220 }));
        cup.rotation.z = Math.PI / 2;
        cup.position.set(dx, HY + 2, 0); g.add(cup);
      });
    } else if (acc === 8) { // 悪魔の角
      [-19, 19].forEach(function (dx) {
        var horn = new T.Mesh(new T.ConeGeometry(8, 26, 8), mat(0x7f1d1d, { emissive: 0x2a0505 }));
        horn.position.set(dx, HY + 32, 0);
        horn.rotation.z = dx < 0 ? 0.42 : -0.42;
        g.add(horn);
      });
    } else if (acc === 9) { // 花
      var fl = labelSprite('🌸', 34, '#fff', null);
      fl.position.set(-22, HY + 22, 12); g.add(fl);
    } else if (acc === 10) { // にゃん太帽子
      var cap = new T.Mesh(new T.SphereGeometry(28.5, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
        mat(0xf59e0b, { emissive: 0x4a2c04, side: T.DoubleSide }));
      cap.position.y = HY + 5; g.add(cap);
      [-19, 19].forEach(function (dx) {
        var ear2 = new T.Mesh(new T.ConeGeometry(10, 20, 8), mat(0xf59e0b));
        ear2.position.set(dx, HY + 32, 0); ear2.rotation.z = dx < 0 ? 0.3 : -0.3;
        g.add(ear2);
      });
    } else if (acc === 11) { // メイド
      var band3 = new T.Mesh(new T.TorusGeometry(27, 5, 8, 24, Math.PI), mat(0xffffff));
      band3.position.y = HY + 8; g.add(band3);
      for (var j = 0; j < 5; j++) {
        var frill = new T.Mesh(new T.SphereGeometry(7.5, 8, 6), mat(0xffffff));
        var aa = Math.PI * (0.18 + j * 0.16);
        frill.position.set(Math.cos(aa) * 27, HY + 8 + Math.sin(aa) * 27, 4);
        g.add(frill);
      }
    } else if (acc === 12) { // 魔法使い帽子
      var brim = new T.Mesh(new T.CylinderGeometry(36, 38, 5, 20), mat(0x4c1d95));
      brim.position.y = HY + 24; brim.rotation.z = 0.07; g.add(brim);
      var cone = new T.Mesh(new T.ConeGeometry(24, 58, 16), mat(0x5b21b6, { emissive: 0x1c0740 }));
      cone.position.set(3, HY + 52, 0); cone.rotation.z = 0.16; g.add(cone);
      var star = labelSprite('⭐', 26, '#fff', null);
      star.position.set(0, HY + 40, 22); g.add(star);
    }
    return g;
  }
  /* ── 着せ替えパーツ（羽・マント・服・装飾） ──
     スロット方式: カテゴリごとに1つ装備。羽は肩ピボット＋外側セグメントの
     位相遅れで羽ばたき、マントは肩留め＋減衰スウェイ（布シミュは重いので
     セグメント平面の曲げ＋回転で表現）。 */
  var OUTFITS = {
    1: { body: 0x1f2430, belly: 0xffffff, collar: 0xffffff, belt: 0xffffff, skirt: 0x1f2430, apron: true },
    2: { body: 0x232a3d, belly: 0xf8fafc, collar: 0xf8fafc, belt: 0x111827, tie: 0xb91c1c },
    3: { body: 0x2dd4bf, belly: 0x99f6e4, collar: 0x0f766e, belt: 0x0f766e, hood: 0x14b8a6, pocket: true },
    4: { body: 0x7c2d4e, belly: 0xf9a8d4, collar: 0xfdf2f8, belt: 0xfbbf24, skirt: 0x5b1f3a, obi: true },
    5: { body: 0xf9a8d4, belly: 0xfdf2f8, collar: 0xffffff, belt: 0xf472b6, skirt: 0xec4899, frill: true },
    6: { body: 0x2563eb, belly: 0xfacc15, collar: 0xfacc15, belt: 0x374151, vest: true },
    7: { body: 0xa855f7, belly: 0xf5d0fe, collar: 0xffffff, belt: 0xfbbf24, skirt: 0x7c3aed, frill: true, star: true },
    8: { body: 0x9ca3af, belly: 0xd1d5db, collar: 0x6b7280, belt: 0x78350f, armor: true },
  };
  function featherMesh(len, wid, color, emissive) {
    var f = new T.Mesh(new T.SphereGeometry(1, 10, 8), mat(color, { emissive: emissive || 0 }));
    f.scale.set(len, wid, 2.6);
    return f;
  }
  /* 羽: 左右ピボットを返す。outer は位相遅れで追従する外側セグメント */
  function wingMesh(wing) {
    var g = new T.Group();
    var pivots = [], outers = [];
    [-1, 1].forEach(function (side) {
      var pivot = new T.Group();
      pivot.position.set(side * 9, 74, -23);
      var outer = new T.Group();
      outer.position.set(side * 34, 6, 0);
      pivot.add(outer);
      if (wing === 1) { // 天使の羽: 羽根3段
        for (var r = 0; r < 3; r++) {
          for (var i = 0; i < 4 - (r === 2 ? 1 : 0); i++) {
            var f = featherMesh(24 - r * 4, 6.5 - r, r === 0 ? 0xf8fafc : 0xe8eefc, 0x2a2f45);
            f.position.set(side * (14 + i * 11), 12 - r * 11 - i * 3.2, -r * 2);
            f.rotation.z = side * (0.55 - i * 0.16 - r * 0.1);
            (i >= 2 ? outer : pivot).add(f);
            if (i >= 2) f.position.x -= side * 34, f.position.y -= 6;
          }
        }
        var gl = glowSprite(0xfde68a, 70, 0.35); gl.position.set(side * 26, 8, -4); pivot.add(gl);
      } else if (wing === 2 || wing === 5) { // 悪魔 / ドラゴン: 膜＋指骨
        var col = wing === 2 ? 0x3b1145 : 0x7f1d1d;
        var mem = wing === 2 ? 0x581c87 : 0xb91c1c;
        var shape = new T.Shape();
        shape.moveTo(0, 0);
        shape.quadraticCurveTo(side * 30, 34, side * 58, 30);
        shape.quadraticCurveTo(side * 46, 14, side * 52, 2);
        shape.quadraticCurveTo(side * 38, 6, side * 40, -12);
        shape.quadraticCurveTo(side * 24, -4, side * 18, -20);
        shape.quadraticCurveTo(side * 6, -10, 0, 0);
        var membrane = new T.Mesh(new T.ShapeGeometry(shape, 6),
          mat(mem, { emissive: wing === 2 ? 0x1c0530 : 0x2a0505, side: T.DoubleSide, transparent: true, opacity: 0.96 }));
        pivot.add(membrane);
        [[58, 30], [52, 2], [40, -12]].forEach(function (pt) {
          var len = Math.hypot(pt[0], pt[1]);
          var strut = new T.Mesh(new T.CylinderGeometry(2.2, 1.2, len, 6), mat(col));
          strut.position.set(side * pt[0] / 2, pt[1] / 2, 1.5);
          strut.rotation.z = side * (Math.PI / 2 - Math.atan2(pt[1], pt[0])) * (side > 0 ? 1 : -1) * -1;
          strut.rotation.z = Math.atan2(pt[1], side * pt[0]) - Math.PI / 2;
          pivot.add(strut);
        });
        var claw = new T.Mesh(new T.ConeGeometry(3.4, 12, 6), mat(0xf8fafc));
        claw.position.set(side * 56, 34, 0); claw.rotation.z = side * -0.7;
        pivot.add(claw);
        outer.position.set(side * 40, 10, 0);
      } else if (wing === 3) { // 蝶の羽: 半透明の楕円2枚＋斑点
        [[30, 16, 34, 20, 0.5], [26, -14, 28, 16, -0.45]].forEach(function (w, wi) {
          var disc = new T.Mesh(new T.CircleGeometry(1, 20),
            mat(wi ? 0xc084fc : 0xf472b6, { emissive: wi ? 0x2a0a45 : 0x450a2a, side: T.DoubleSide, transparent: true, opacity: 0.88 }));
          disc.scale.set(w[2], w[3], 1);
          disc.position.set(side * w[0], w[1], -wi * 2);
          disc.rotation.z = side * w[4];
          (wi ? pivot : outer).add(disc);
          if (!wi) disc.position.x -= side * 34, disc.position.y -= 6;
          var spot = new T.Mesh(new T.CircleGeometry(5, 12),
            mat(0xfdf2f8, { side: T.DoubleSide, transparent: true, opacity: 0.9 }));
          spot.position.set(side * (w[0] + 12) - (wi ? 0 : side * 34), w[1] + 4 - (wi ? 0 : 6), 1);
          (wi ? pivot : outer).add(spot);
        });
      } else if (wing === 4) { // 機械の羽: パネル＋発光ライン
        for (var k = 0; k < 3; k++) {
          var panel = new T.Mesh(new T.BoxGeometry(34 - k * 6, 9, 3.5), mat(0x475569, { emissive: 0x0b1220 }));
          panel.position.set(side * (20 + k * 4), 16 - k * 13, -k * 2);
          panel.rotation.z = side * (0.5 - k * 0.32);
          (k === 0 ? outer : pivot).add(panel);
          if (k === 0) panel.position.x -= side * 34, panel.position.y -= 6;
          var line = new T.Mesh(new T.BoxGeometry(30 - k * 6, 2.2, 4), mat(0x22d3ee, { emissive: 0x0e7490 }));
          line.position.copy(panel.position); line.position.z += 0.5; line.rotation.z = panel.rotation.z;
          (k === 0 ? outer : pivot).add(line);
        }
        var core = new T.Mesh(new T.SphereGeometry(6, 10, 8), mat(0x22d3ee, { emissive: 0x155e75 }));
        core.position.set(side * 4, 4, 2); pivot.add(core);
      }
      g.add(pivot);
      pivots.push(pivot); outers.push(outer);
    });
    g.scale.set(1.22, 1.22, 1.22);
    return { group: g, pivots: pivots, outers: outers };
  }
  /* マント: 肩留めの曲げ平面。pivot.rotation.x でなびく */
  function capeMesh(cape) {
    var defs = {
      1: { col: 0xb91c1c, trim: 0xfbbf24, len: 62 },
      2: { col: 0x4c1d95, trim: 0xc084fc, len: 68 },
      3: { col: 0x7f1d1d, trim: 0xfde68a, len: 74, fur: true },
      4: { col: 0x172554, trim: 0x93c5fd, len: 68, stars: true },
    };
    var d = defs[cape] || defs[1];
    var pivot = new T.Group();
    pivot.position.set(0, 80, -27);
    var geo = new T.PlaneGeometry(54, d.len, 6, 8);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var px = pos.getX(i), py = pos.getY(i);
      var t = (d.len / 2 - py) / d.len; // 0=肩 1=裾
      pos.setZ(i, -t * t * 18 - Math.pow(Math.abs(px) / 27, 2) * 6);
      pos.setX(i, px * (1 + t * 0.22));
    }
    geo.computeVertexNormals();
    var cloth = new T.Mesh(geo, mat(d.col, { emissive: 0x0a0512, side: T.DoubleSide }));
    cloth.position.y = -d.len / 2 + 4;
    pivot.add(cloth);
    var hem = new T.Mesh(new T.BoxGeometry(64, 4.5, 2), mat(d.trim, { emissive: 0x332200 }));
    hem.position.set(0, -d.len + 5, -19);
    pivot.add(hem);
    var collar = new T.Mesh(new T.TorusGeometry(16, d.fur ? 6.5 : 4, 8, 20, Math.PI),
      mat(d.fur ? 0xf8fafc : d.trim));
    collar.rotation.x = Math.PI / 2 - 0.3; collar.rotation.z = Math.PI;
    collar.position.set(0, 2, 9);
    pivot.add(collar);
    var clasp = new T.Mesh(new T.SphereGeometry(4.6, 10, 8), mat(0xfbbf24, { emissive: 0x6b4a05 }));
    clasp.position.set(0, -2, 47);
    pivot.add(clasp);
    if (d.stars) {
      for (var s = 0; s < 9; s++) {
        var st = labelSprite('⭐', 13, '#fff', null);
        st.position.set((s % 3 - 1) * 15, -14 - Math.floor(s / 3) * 18, -8 - Math.floor(s / 3) * 3);
        pivot.add(st);
      }
    }
    if (cape === 2) {
      var gem = new T.Mesh(new T.OctahedronGeometry(6), mat(0xc084fc, { emissive: 0x4c1d95 }));
      gem.position.set(0, -26, -12); pivot.add(gem);
    }
    return { group: pivot };
  }
  /* 装飾: しっぽ/メガネ/ギター/ペット/風船/傘 */
  function extraMesh(extra) {
    var g = new T.Group();
    var anim = {};
    if (extra === 1 || extra === 2) { // しっぽ（節チェーン）
      var segs = [];
      var col = extra === 1 ? 0x334155 : 0xea580c;
      var tipCol = extra === 1 ? 0xf8fafc : 0xfff7ed;
      var n = extra === 1 ? 5 : 6;
      for (var i = 0; i < n; i++) {
        var r = extra === 1 ? 5.5 : 6 + Math.sin(i / (n - 1) * Math.PI) * 5;
        var seg = new T.Mesh(new T.SphereGeometry(r, 10, 8), mat(i === n - 1 ? tipCol : col));
        seg.position.set(0, 40 + i * (extra === 1 ? 7 : 6), -20 - i * 5 + i * i * 0.9);
        g.add(seg); segs.push(seg);
      }
      anim.tailSegs = segs;
    } else if (extra === 3) { // 丸メガネ（頭座標系で使うため y は頭中心基準）
      [-11, 11].forEach(function (dx) {
        var ring = new T.Mesh(new T.TorusGeometry(9.5, 1.9, 8, 22), mat(0x78350f));
        ring.position.set(dx, 98, 25);
        var lens = new T.Mesh(new T.CircleGeometry(8.6, 20),
          mat(0xbfdbfe, { transparent: true, opacity: 0.28, side: T.DoubleSide, depthWrite: false }));
        lens.position.set(dx, 98, 24.6);
        g.add(ring, lens);
      });
      var bridge = new T.Mesh(new T.BoxGeometry(8, 2.4, 2.4), mat(0x78350f));
      bridge.position.set(0, 101, 25); g.add(bridge);
    } else if (extra === 4) { // ギター（背負い）
      var gt = new T.Group();
      var bodyG = new T.Mesh(new T.SphereGeometry(17, 14, 12), mat(0xb45309, { emissive: 0x2a1503 }));
      bodyG.scale.set(1, 1.15, 0.42);
      var waist = new T.Mesh(new T.SphereGeometry(12.5, 12, 10), mat(0xd97706));
      waist.scale.set(1, 1.1, 0.42); waist.position.y = 15;
      var hole = new T.Mesh(new T.CircleGeometry(6, 16), mat(0x1c0f04, { side: T.DoubleSide }));
      hole.position.set(0, 8, -7.4); hole.rotation.y = Math.PI;
      var neck = new T.Mesh(new T.BoxGeometry(6, 44, 4), mat(0x78350f));
      neck.position.y = 40;
      var head = new T.Mesh(new T.BoxGeometry(9, 13, 4.5), mat(0x451a03));
      head.position.y = 66;
      gt.add(bodyG, waist, hole, neck, head);
      gt.position.set(6, 46, -27);
      gt.rotation.z = -0.5; gt.rotation.x = 0.12;
      g.add(gt);
    } else if (extra === 5 || extra === 6) { // 同行ペット
      var pet = new T.Group();
      if (extra === 5) { // ひよこ
        var pb = new T.Mesh(new T.SphereGeometry(11, 12, 10), mat(0xfde047, { emissive: 0x3a2f04 }));
        pb.position.y = 11;
        var beak = new T.Mesh(new T.ConeGeometry(4, 8, 8), mat(0xf97316));
        beak.rotation.x = Math.PI / 2; beak.position.set(0, 13, 12);
        pet.add(pb, beak);
        [-4, 4].forEach(function (dx) {
          var eye = new T.Mesh(new T.SphereGeometry(1.9, 8, 6), mat(0x1f2937));
          eye.position.set(dx, 16, 9.5); pet.add(eye);
        });
        var tuft = new T.Mesh(new T.ConeGeometry(3, 8, 6), mat(0xfacc15));
        tuft.position.y = 24; tuft.rotation.z = 0.3; pet.add(tuft);
      } else { // スライム
        var sb = new T.Mesh(new T.SphereGeometry(13, 14, 12),
          mat(0x38bdf8, { emissive: 0x0c2a45, transparent: true, opacity: 0.82 }));
        sb.scale.y = 0.82; sb.position.y = 10;
        pet.add(sb);
        [-4.5, 4.5].forEach(function (dx) {
          var eye2 = new T.Mesh(new T.SphereGeometry(2.1, 8, 6), mat(0x0c2a45));
          eye2.position.set(dx, 13, 10.5); pet.add(eye2);
        });
        var shine = new T.Mesh(new T.SphereGeometry(3.4, 8, 6),
          mat(0xffffff, { transparent: true, opacity: 0.85 }));
        shine.position.set(-5, 17, 8); pet.add(shine);
      }
      pet.position.set(46, 0, 14);
      g.add(pet);
      anim.pet = pet;
    } else if (extra === 7) { // 風船
      var bal = new T.Group();
      var balloon = new T.Mesh(new T.SphereGeometry(15, 16, 14), mat(0xef4444, { emissive: 0x450a0a }));
      balloon.scale.y = 1.18;
      var knot = new T.Mesh(new T.ConeGeometry(3.4, 6, 8), mat(0xb91c1c));
      knot.position.y = -19; knot.rotation.x = Math.PI;
      var string = new T.Mesh(new T.CylinderGeometry(0.7, 0.7, 52, 5), mat(0xe5e7eb));
      string.position.y = -46;
      bal.add(balloon, knot, string);
      bal.position.set(50, 132, 6);
      g.add(bal);
      anim.balloon = bal;
    } else if (extra === 8) { // 傘
      var um = new T.Group();
      var canopy = new T.Mesh(new T.ConeGeometry(46, 20, 18, 1, true),
        mat(0x8b5cf6, { emissive: 0x1c0740, side: T.DoubleSide }));
      var tip = new T.Mesh(new T.CylinderGeometry(1.6, 1.6, 16, 6), mat(0xfbbf24));
      tip.position.y = 15;
      var pole = new T.Mesh(new T.CylinderGeometry(2, 2, 74, 6), mat(0x374151));
      pole.position.y = -42;
      var grip = new T.Mesh(new T.TorusGeometry(7, 2.2, 6, 14, Math.PI), mat(0xb45309));
      grip.position.y = -79; grip.rotation.z = Math.PI;
      um.add(canopy, tip, pole, grip);
      um.position.set(34, 138, 4);
      um.rotation.z = -0.14;
      g.add(um);
      anim.umbrella = um;
    }
    return { group: g, anim: anim };
  }
  function buildAvatar(p, def) {
    var av = p.avatar || {};
    var hairCol = hexInt(def.hairColors[(av.hair || 0) % def.hairColors.length] || '#4a2c1a');
    var bodyCol = hexInt((p.npc ? def.npcBodyColors[(av.body || 0) % def.npcBodyColors.length] : def.bodyColors[(av.body || 0) % def.bodyColors.length]) || '#3b82f6');
    var outfit = OUTFITS[av.outfit || 0] || null;
    if (outfit) bodyCol = outfit.body;
    var g = new T.Group();
    var inner = new T.Group();
    g.add(inner);
    // 脚（股関節ピボット）
    function leg(dx) {
      var pivot = new T.Group();
      pivot.position.set(dx, 34, 0);
      var l = new T.Mesh(new T.CylinderGeometry(8.5, 7.5, 30, 10), mat(shade('#' + bodyCol.toString(16).padStart(6, '0'), 0.55)));
      l.position.y = -14;
      var shoe = new T.Mesh(new T.SphereGeometry(9.5, 10, 8), mat(0xffffff));
      shoe.scale.set(1, 0.62, 1.35);
      shoe.position.set(0, -30, 4);
      pivot.add(l, shoe);
      inner.add(pivot);
      return pivot;
    }
    var legL = leg(-11), legR = leg(11);
    // 体
    var body = new T.Mesh(new T.SphereGeometry(27, 16, 14), mat(bodyCol));
    body.scale.set(1, 1.08, 0.88);
    body.position.y = 58;
    inner.add(body);
    var collar = new T.Mesh(new T.TorusGeometry(15, 4.6, 8, 20), mat(outfit ? outfit.collar : 0xffffff));
    collar.rotation.x = Math.PI / 2 - 0.24;
    collar.position.set(0, 80, 3);
    inner.add(collar);
    var belt = new T.Mesh(new T.CylinderGeometry(26.5, 27.5, outfit && outfit.obi ? 13 : 9, 18), mat(outfit ? outfit.belt : 0x1f2937));
    belt.scale.z = 0.88;
    belt.position.y = 42;
    inner.add(belt);
    var buckle = new T.Mesh(new T.BoxGeometry(11, 8, 4), mat(0xfbbf24, { emissive: 0x6b4a05 }));
    buckle.position.set(0, 42, 24);
    inner.add(buckle);
    var belly = new T.Mesh(new T.SphereGeometry(20, 14, 12), mat(outfit ? outfit.belly : 0xffffff, { transparent: true, opacity: outfit ? 0.96 : 0.85 }));
    belly.scale.set(0.92, 1, 0.6);
    belly.position.set(0, 54, 14);
    inner.add(belly);
    // 服の意匠（スカート・エプロン・ネクタイ等）
    if (outfit && outfit.skirt) {
      var skirt = new T.Mesh(new T.CylinderGeometry(25, 40, 30, 18, 1, true),
        mat(outfit.skirt, { side: T.DoubleSide }));
      skirt.scale.z = 0.88; skirt.position.y = 34;
      inner.add(skirt);
      if (outfit.frill) {
        var frill = new T.Mesh(new T.TorusGeometry(39, 4.2, 8, 24), mat(0xffffff));
        frill.rotation.x = Math.PI / 2; frill.scale.y = 0.88; frill.position.y = 20;
        inner.add(frill);
      }
    }
    if (outfit && outfit.apron) {
      var apron = new T.Mesh(new T.BoxGeometry(30, 34, 3), mat(0xffffff));
      apron.position.set(0, 44, 22); apron.rotation.x = 0.1;
      inner.add(apron);
    }
    if (outfit && outfit.tie) {
      var tie = new T.Mesh(new T.BoxGeometry(7, 26, 3), mat(outfit.tie));
      tie.position.set(0, 62, 24); tie.rotation.x = 0.08;
      inner.add(tie);
    }
    if (outfit && outfit.hood) {
      var hood = new T.Mesh(new T.TorusGeometry(19, 7, 8, 18, Math.PI), mat(outfit.hood));
      hood.position.set(0, 84, -8); hood.rotation.x = 0.5;
      inner.add(hood);
    }
    if (outfit && outfit.pocket) {
      var pocket = new T.Mesh(new T.BoxGeometry(24, 11, 3), mat(0x0f766e));
      pocket.position.set(0, 38, 23);
      inner.add(pocket);
    }
    if (outfit && outfit.vest) {
      [-13, 13].forEach(function (dx) {
        var stripe = new T.Mesh(new T.BoxGeometry(7, 34, 3),
          mat(0xfacc15, { emissive: 0x3a2f04 }));
        stripe.position.set(dx, 58, 21); stripe.rotation.x = 0.1;
        inner.add(stripe);
      });
    }
    if (outfit && outfit.armor) {
      var plate = new T.Mesh(new T.SphereGeometry(24, 14, 10), mat(0xd1d5db, { emissive: 0x1a1d24 }));
      plate.scale.set(1, 1.05, 0.55); plate.position.set(0, 60, 10);
      inner.add(plate);
      [-29, 29].forEach(function (dx) {
        var pauldron = new T.Mesh(new T.SphereGeometry(12, 12, 8), mat(0x9ca3af));
        pauldron.scale.y = 0.75; pauldron.position.set(dx, 78, 0);
        inner.add(pauldron);
      });
      var crest = labelSprite('🛡️', 22, '#fff', null);
      crest.position.set(0, 60, 26); inner.add(crest);
    }
    if (outfit && outfit.star) {
      var ostar = labelSprite('⭐', 24, '#fff', null);
      ostar.position.set(0, 66, 25); inner.add(ostar);
    }
    // 羽・マント・装飾（背中側。アニメ参照を保持）
    var wingObj = av.wing ? wingMesh(av.wing) : null;
    if (wingObj) inner.add(wingObj.group);
    var capeObj = av.cape ? capeMesh(av.cape) : null;
    if (capeObj) inner.add(capeObj.group);
    var extraObj = av.extra ? extraMesh(av.extra) : null;
    if (extraObj) inner.add(extraObj.group);
    // 腕（肩ピボット）
    function arm(dx) {
      var pivot = new T.Group();
      pivot.position.set(dx, 74, 0);
      var a = new T.Mesh(new T.CylinderGeometry(7.5, 6.5, 32, 10), mat(bodyCol));
      a.position.y = -14;
      var hand = new T.Mesh(new T.SphereGeometry(8, 10, 8), mat(SKIN));
      hand.position.y = -31;
      pivot.add(a, hand);
      pivot.rotation.z = dx < 0 ? 0.22 : -0.22;
      inner.add(pivot);
      return pivot;
    }
    var armL = arm(-27), armR = arm(27);
    // 頭
    var headG = new T.Group();
    headG.position.y = 96;
    inner.add(headG);
    var head = new T.Mesh(new T.SphereGeometry(27, 18, 16), mat(SKIN));
    headG.add(head);
    var hairStyle = def.hairStyles[av.style || 0] || 'normal';
    var hair = new T.Mesh(
      new T.SphereGeometry(28.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      mat(hairCol, { side: T.DoubleSide })
    );
    hair.position.set(0, 3, -2);
    hair.rotation.x = -0.32;
    headG.add(hair);
    if (hairStyle === 'cap') {
      var brim = new T.Mesh(new T.CylinderGeometry(27, 29, 4, 18, 1, false, -0.7, 1.4), mat(0xef4444));
      brim.position.set(0, 13, 6);
      headG.add(brim);
    } else if (hairStyle === 'twin') {
      [-30, 30].forEach(function (dx) {
        var tail = new T.Mesh(new T.SphereGeometry(13, 12, 10), mat(hairCol));
        tail.scale.set(0.8, 1.5, 0.8);
        tail.position.set(dx, -12, -4);
        headG.add(tail);
      });
    } else if (hairStyle === 'mohawk') {
      var mo = new T.Mesh(new T.BoxGeometry(9, 30, 44), mat(0xec4899, { emissive: 0x3d0a24 }));
      mo.position.set(0, 34, -2);
      headG.add(mo);
    } else if (hairStyle === 'long' || hairStyle === 'hime') {
      var back = new T.Mesh(new T.SphereGeometry(27, 16, 12), mat(hairCol));
      back.scale.set(1.02, hairStyle === 'hime' ? 1.9 : 2.3, 0.72);
      back.position.set(0, hairStyle === 'hime' ? -34 : -44, -13);
      headG.add(back);
      if (hairStyle === 'hime') [-24, 24].forEach(function (dx) {
        var lock = new T.Mesh(new T.BoxGeometry(11, 52, 10), mat(hairCol));
        lock.position.set(dx, -22, 12); headG.add(lock);
        var bang = new T.Mesh(new T.BoxGeometry(46, 13, 8), mat(hairCol));
        bang.position.set(0, 17, 22); headG.add(bang);
      });
    } else if (hairStyle === 'ponytail') {
      var tie = new T.Mesh(new T.SphereGeometry(9, 10, 8), mat(0xec4899));
      tie.position.set(0, 24, -22); headG.add(tie);
      var pony = new T.Mesh(new T.SphereGeometry(14, 12, 10), mat(hairCol));
      pony.scale.set(0.85, 2.5, 0.85); pony.position.set(0, -18, -30); pony.rotation.x = 0.22;
      headG.add(pony);
    } else if (hairStyle === 'bun') {
      var bun = new T.Mesh(new T.SphereGeometry(15, 14, 12), mat(hairCol));
      bun.position.set(0, 34, -6); headG.add(bun);
      var bunTie = new T.Mesh(new T.TorusGeometry(10, 3.2, 8, 18), mat(0xf472b6));
      bunTie.position.set(0, 25, -6); bunTie.rotation.x = Math.PI / 2.4; headG.add(bunTie);
    } else if (hairStyle === 'twintail') {
      [-31, 31].forEach(function (dx) {
        for (var k = 0; k < 4; k++) {
          var seg = new T.Mesh(new T.SphereGeometry(13 - k * 1.8, 12, 10), mat(hairCol));
          seg.scale.set(0.82, 1.25, 0.82);
          seg.position.set(dx + (dx < 0 ? -1 : 1) * Math.sin(k * 1.4) * 5, -2 - k * 22, -5);
          headG.add(seg);
        }
        var ribbon = new T.Mesh(new T.SphereGeometry(7, 10, 8), mat(0xec4899));
        ribbon.scale.set(1.5, 0.7, 0.7); ribbon.position.set(dx, 15, 2); headG.add(ribbon);
      });
    } else if (hairStyle === 'bob') {
      var bob = new T.Mesh(new T.SphereGeometry(30, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.78),
        mat(hairCol, { side: T.DoubleSide }));
      bob.scale.set(1, 1.12, 1); bob.position.set(0, 2, -3); bob.rotation.x = -0.18;
      headG.add(bob);
    } else if (hairStyle === 'afro') {
      var afro = new T.Mesh(new T.SphereGeometry(37, 18, 14), mat(hairCol));
      afro.position.set(0, 16, -4); headG.add(afro);
      for (var ai = 0; ai < 10; ai++) {
        var curl = new T.Mesh(new T.SphereGeometry(11, 10, 8), mat(hairCol));
        var ang = ai / 10 * Math.PI * 2;
        curl.position.set(Math.cos(ang) * 30, 20 + Math.sin(ang * 2) * 10, -4 + Math.sin(ang) * 26);
        headG.add(curl);
      }
    } else if (hairStyle === 'regent') {
      var reg = new T.Mesh(new T.SphereGeometry(24, 16, 12), mat(hairCol));
      reg.scale.set(0.95, 0.85, 1.55); reg.position.set(0, 24, 10); reg.rotation.x = -0.5;
      headG.add(reg);
    } else if (hairStyle === 'braid') {
      for (var bi = 0; bi < 6; bi++) {
        var bseg = new T.Mesh(new T.SphereGeometry(10.5 - bi * 0.7, 10, 8), mat(hairCol));
        bseg.scale.set(1, 0.82, 1);
        bseg.position.set(24 + (bi % 2 ? 5 : -3), -6 - bi * 13, 6);
        headG.add(bseg);
      }
      var btie = new T.Mesh(new T.SphereGeometry(5.5, 8, 8), mat(0x38bdf8));
      btie.position.set(24, -88, 6); headG.add(btie);
    } else if (hairStyle === 'short') {
      hair.scale.set(0.97, 0.72, 0.97);
      hair.position.y = 8;
    }
    // 顔
    var eyeGeo = new T.SphereGeometry(3.4, 8, 8);
    var eyeMat = mat(0x1f2937);
    var eyeL = new T.Mesh(eyeGeo, eyeMat); eyeL.position.set(-10, 1, 24.5);
    var eyeR = new T.Mesh(eyeGeo, eyeMat); eyeR.position.set(10, 1, 24.5);
    headG.add(eyeL, eyeR);
    [-17, 17].forEach(function (dx) {
      var cheek = new T.Mesh(new T.SphereGeometry(6, 8, 6),
        mat(0xf9a8d4, { transparent: true, opacity: 0.75 }));
      cheek.scale.set(1, 0.66, 0.4);
      cheek.position.set(dx, -7, 21);
      headG.add(cheek);
    });
    var mouth = new T.Mesh(new T.TorusGeometry(5, 1.7, 6, 12, Math.PI), mat(0x9a3412));
    mouth.position.set(0, -8, 25);
    mouth.rotation.z = Math.PI;
    headG.add(mouth);
    // アクセサリ
    var accG = accMesh(av.acc || 0);
    accG.position.y = -96;
    headG.add(accG);
    // 影・ラベル・吹き出し
    var sh = blobShadow(36, 26, 0.5);
    g.add(sh);
    var nameLb = null, titleLb = null, bubble = null;
    scene.add(g);
    return {
      group: g, inner: inner, headG: headG,
      legL: legL, legR: legR, armL: armL, armR: armR,
      eyeL: eyeL, eyeR: eyeR,
      key: '', nameLb: nameLb, titleLb: titleLb, bubble: bubble,
      bubbleText: '', faceAngle: 0, blinkT: Math.random() * 3,
      wingObj: wingObj, capeObj: capeObj,
      extraAnim: extraObj ? extraObj.anim : {},
    };
  }
  function setLabel(obj, slot, text, y, size, color, bg) {
    var cur = obj[slot];
    if (cur && cur.userData.text === text) { cur.position.y = y; return cur; }
    if (cur) { obj.group.remove(cur); }
    if (!text) { obj[slot] = null; return null; }
    var sp = labelSprite(text, size, color, bg);
    sp.userData.text = text;
    sp.position.y = y;
    obj.group.add(sp);
    obj[slot] = sp;
    return sp;
  }

  /* ── 店内猫・翠 ── */
  function buildCat() {
    var g = new T.Group();
    var inner = new T.Group();
    g.add(inner);
    var cream = mat(0xf3e5d8), brown = mat(0x6b4a2f);
    var body = new T.Mesh(new T.SphereGeometry(21, 14, 12), cream);
    body.scale.set(1, 0.82, 1.25);
    body.position.y = 22;
    inner.add(body);
    var head = new T.Mesh(new T.SphereGeometry(16.5, 14, 12), cream);
    head.position.set(0, 38, 20);
    inner.add(head);
    [-10, 10].forEach(function (dx) {
      var ear = new T.Mesh(new T.ConeGeometry(6.5, 13, 8), brown);
      ear.position.set(dx, 52, 18);
      ear.rotation.z = dx < 0 ? 0.24 : -0.24;
      inner.add(ear);
      var eye = new T.Mesh(new T.SphereGeometry(2.6, 8, 8), mat(0x2563eb, { emissive: 0x1e40af }));
      eye.position.set(dx * 0.62, 40, 34.5);
      inner.add(eye);
      [-1, 1].forEach(function (fz) {
        var leg = new T.Mesh(new T.CylinderGeometry(5, 4.4, 18, 8), cream);
        leg.position.set(dx, 9, fz * 13);
        inner.add(leg);
        var paw = new T.Mesh(new T.SphereGeometry(5.6, 8, 6), brown);
        paw.scale.y = 0.6;
        paw.position.set(dx, 2.6, fz * 13 + 2);
        inner.add(paw);
      });
    });
    var nose = new T.Mesh(new T.SphereGeometry(2.4, 8, 6), mat(0xf472b6));
    nose.position.set(0, 35.5, 36);
    inner.add(nose);
    var tailSegs = [];
    for (var i = 0; i < 4; i++) {
      var seg = new T.Mesh(new T.SphereGeometry(8.5 - i * 0.9, 10, 8), i >= 2 ? brown : cream);
      seg.position.set(0, 26 + i * 9, -24 - i * 3);
      inner.add(seg);
      tailSegs.push(seg);
    }
    var sh = blobShadow(30, 24, 0.45);
    g.add(sh);
    var lb = labelSprite('翠ちゃん 🐱', 26, '#ffffff', 'rgba(10,14,34,.82)');
    lb.position.y = 78;
    g.add(lb);
    scene.add(g);
    return { group: g, inner: inner, tailSegs: tailSegs, bubble: null, bubbleText: '' };
  }

  /* ── パーティクル ── */
  function spawnP(x, y, z, vx, vy, vz, life, size, color, grav) {
    if (particles.length > 320) return;
    var sp = glowSprite(color, size, 0.95);
    sp.position.set(wx(x), z, wz(y));
    scene.add(sp);
    particles.push({ sp: sp, vx: vx, vy: vy, vz: vz, life: life, maxLife: life, grav: grav || 0, size: size });
  }
  var fx = {
    seatBurst: function (x, y) {
      for (var i = 0; i < 22; i++) {
        var a = Math.random() * Math.PI * 2, v = 60 + Math.random() * 130;
        spawnP(x, y, 60, Math.cos(a) * v, Math.sin(a) * v, 120 + Math.random() * 160, 0.7, 26, [0xfbbf24, 0x22d3ee, 0xf472b6][i % 3], 340);
      }
    },
    stampBurst: function (x, y) {
      for (var i = 0; i < 12; i++) {
        var a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 80;
        spawnP(x, y, 130, Math.cos(a) * v, Math.sin(a) * v, 60 + Math.random() * 90, 0.55, 20, 0xfde68a, 200);
      }
    },
    ripple: function (x, y) {
      var ring = new T.Mesh(new T.RingGeometry(8, 12, 36),
        new T.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(wx(x), 2.6, wz(y));
      ring.renderOrder = 3;
      scene.add(ring);
      ripples.push({ ring: ring, t: 0 });
    },
    dust: function (x, y) {
      spawnP(x, y, 8, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, 26, 0.5, 22, 0x94a3b8, -30);
    },
    confetti: function () {
      var cx = opts.getMe ? opts.getMe() : { x: 1275, y: 1200 };
      for (var i = 0; i < 90; i++) {
        spawnP(cx.x + (Math.random() - 0.5) * 700, cx.y - 200 + Math.random() * 300,
          340 + Math.random() * 160, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60,
          -40 - Math.random() * 60, 1.9, 24,
          [0xf472b6, 0xfbbf24, 0x22d3ee, 0x4ade80, 0xa78bfa][i % 5], 90);
      }
    },
    joinBurst: function (x, y) {
      for (var i = 0; i < 16; i++) {
        var a = i / 16 * Math.PI * 2;
        spawnP(x, y, 26, Math.cos(a) * 110, Math.sin(a) * 110, 130, 0.65, 22, 0x67e8f9, 260);
      }
    },
    cabBounce: function (id) {
      var c = cabMap[id];
      if (c) c.bounce = 1;
    },
  };

  /* ── フレーム更新 ── */
  var LAMP_COL = { empty: [0x4ade80, 0x22c55e], playing: [0xf472b6, 0xec4899], recruiting: [0xfbbf24, 0xf59e0b] };
  function frame(st) {
    if (!renderer) return;
    var dt = Math.min(0.05, st.dt || 0.016);
    clock += dt;
    var now = performance.now();
    var me = null;
    st.folks.forEach(function (p) { if (p.id === 'me') me = p; });
    if (!me) me = st.folks[0] || { x: 1275, y: 1266 };

    // 筐体状態
    Object.keys(cabMap).forEach(function (id) {
      var cab = cabMap[id];
      var seat = st.seats[id] || { status: 'empty', occupants: [] };
      var occupied = seat.occupants.length > 0;
      cab.chair.visible = !occupied;
      var lc = LAMP_COL[seat.status] || LAMP_COL.empty;
      if (seat.status === 'recruiting' && Math.floor(now / 400) % 2) lc = [0x92600a, 0x92600a];
      cab.lamp.material.color.setHex(lc[0]);
      cab.lamp.material.emissive.setHex(lc[1]);
      cab.lampGlow.material.color.setHex(lc[0]);
      cab.sglow.material.opacity = 0.3 + 0.1 * Math.sin(now / 620 + cab.m.x * 0.7);
      if (seat.status === 'recruiting') {
        var t = (now % 1400) / 1400;
        cab.ring.visible = true;
        cab.ring.material.color.setHex(0xfbbf24);
        var rs = 0.75 + t * 0.85;
        cab.ring.scale.set(rs, rs, 1);
        cab.ring.material.opacity = 0.9 * (1 - t);
      } else if (st.proxId === id || st.panelId === id) {
        cab.ring.visible = true;
        cab.ring.material.color.setHex(0x22d3ee);
        var ps = 1 + Math.sin(now / 240) * 0.05;
        cab.ring.scale.set(ps, ps, 1);
        cab.ring.material.opacity = 0.85;
      } else cab.ring.visible = false;
      if (cab.bounce > 0) {
        cab.bounce = Math.max(0, cab.bounce - dt * 2.6);
        var b = Math.sin(cab.bounce * Math.PI);
        cab.group.scale.set(1 + b * 0.05, 1 - b * 0.055, 1 + b * 0.05);
      } else cab.group.scale.set(1, 1, 1);
    });

    // 装飾アニメ
    decorAnim.forEach(function (g) {
      if (g.userData.disc) g.userData.disc.rotation.z += dt * 2.4;
      if (g.userData.claw) g.userData.claw.position.x = 18 + Math.sin(clock * 0.7) * 34;
      if (g.userData.tiles) {
        var phase = Math.floor(clock * 2.2);
        g.userData.tiles.forEach(function (tile, i) {
          tile.material.opacity = ((i + phase) % 3 === 0) ? 0.98 : 0.55;
        });
        g.userData.ball.rotation.y += dt * 0.9;
      }
    });
    lanterns.forEach(function (lg) {
      lg.rotation.z = Math.sin(clock * 0.9 + lg.userData.sway) * 0.045;
      lg.rotation.x = Math.cos(clock * 0.7 + lg.userData.sway) * 0.035;
    });

    // キャラ同期
    var seen = {};
    st.folks.forEach(function (p) {
      seen[p.id] = true;
      var av = p.avatar || {};
      var key = [av.hair, av.body, av.style, av.acc, av.wing, av.cape, av.outfit, av.extra, p.npc ? 1 : 0].join(',');
      var obj = avatarMap[p.id];
      if (!obj || obj.key !== key) {
        if (obj) scene.remove(obj.group);
        obj = buildAvatar(p, opts.avatarDef);
        obj.key = key;
        avatarMap[p.id] = obj;
      }
      var sitting = p.state === 'sit' || (p.id === 'me' && st.benchSit);
      var dancing = p.id === 'me' && st.danceUntil && st.danceUntil > Date.now() && !sitting;
      var moving = !sitting && !dancing && (p.movingNow || p.state === 'walk');
      obj.group.position.set(wx(p.x), sitting ? 16 : 0, wz(p.y));
      // 向き
      var targetAngle = obj.faceAngle;
      if (moving && (Math.abs(p.vx || 0) > 12 || Math.abs(p.vy || 0) > 12)) {
        targetAngle = Math.atan2(p.vx || 0, p.vy || 0);
      } else if (sitting) {
        targetAngle = Math.PI; // 筐体（北）を向く
      } else if (p.dirY !== undefined && Math.abs(p.dirY) > 0.4) {
        targetAngle = p.dirY < 0 ? Math.PI : 0;
      } else if (p.face) {
        targetAngle = p.face < 0 ? -Math.PI / 2.6 : Math.PI / 2.6;
      }
      var da = targetAngle - obj.faceAngle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      obj.faceAngle += da * Math.min(1, dt * 10);
      obj.inner.rotation.y = obj.faceAngle;
      // 歩行アニメ
      var ph = p.walkPh || 0;
      if (dancing) {
        var beat = clock * 7;
        obj.inner.rotation.y += dt * 5.2;
        obj.inner.position.y = Math.abs(Math.sin(beat)) * 13;
        obj.armL.rotation.x = Math.sin(beat) * 2.4 - 1.4;
        obj.armR.rotation.x = Math.cos(beat) * 2.4 - 1.4;
        obj.armL.rotation.z = 0.9; obj.armR.rotation.z = -0.9;
        obj.legL.rotation.x = Math.sin(beat * 2) * 0.5;
        obj.legR.rotation.x = -Math.sin(beat * 2) * 0.5;
        obj.headG.rotation.z = Math.sin(beat) * 0.16;
      } else if (sitting) {
        obj.armL.rotation.z = 0.22; obj.armR.rotation.z = -0.22;
        obj.legL.rotation.x = obj.legR.rotation.x = -1.25;
        obj.armL.rotation.x = obj.armR.rotation.x = -0.85;
        obj.inner.position.y = Math.sin(clock * 2.2 + (p.x | 0)) * 1.6;
        obj.inner.rotation.x = 0.06;
      } else if (moving) {
        obj.armL.rotation.z = 0.22; obj.armR.rotation.z = -0.22;
        var sw = Math.sin(ph) * 0.72;
        obj.legL.rotation.x = sw;
        obj.legR.rotation.x = -sw;
        obj.armL.rotation.x = -sw * 0.85;
        obj.armR.rotation.x = sw * 0.85;
        obj.inner.position.y = Math.abs(Math.cos(ph)) * 5;
        obj.inner.rotation.x = 0.1;
        obj.headG.rotation.z = Math.sin(ph) * 0.05;
      } else {
        obj.armL.rotation.z = 0.22; obj.armR.rotation.z = -0.22;
        obj.legL.rotation.x *= 0.8; obj.legR.rotation.x *= 0.8;
        obj.armL.rotation.x = Math.sin(clock * 1.8 + (p.x | 0) * 0.1) * 0.07;
        obj.armR.rotation.x = -obj.armL.rotation.x;
        obj.inner.position.y = Math.sin(clock * 2 + (p.x | 0) * 0.1) * 1.8;
        obj.inner.rotation.x = 0;
        obj.headG.rotation.z = Math.sin(clock * 0.8 + (p.y | 0) * 0.1) * 0.04;
      }
      // 着せ替えアニメ: 羽ばたき（外側は位相遅れ）・マントなびき・しっぽ/ペット/風船
      var seed = (p.x | 0) * 0.13;
      if (obj.wingObj) {
        var flapSp = dancing ? 11 : moving ? 7.5 : 3.2;
        var flapAmp = dancing ? 0.55 : moving ? 0.42 : 0.2;
        var flap = Math.sin(clock * flapSp + seed) * flapAmp;
        var flapLag = Math.sin(clock * flapSp + seed - 0.85) * flapAmp * 0.8;
        obj.wingObj.pivots[0].rotation.z = 0.12 + flap;
        obj.wingObj.pivots[1].rotation.z = -0.12 - flap;
        obj.wingObj.outers[0].rotation.z = flapLag;
        obj.wingObj.outers[1].rotation.z = -flapLag;
      }
      if (obj.capeObj) {
        var lift = moving ? 0.34 : dancing ? 0.5 : 0.06;
        obj.capeObj.group.rotation.x =
          lift + Math.sin(clock * (moving ? 6.5 : 2.1) + seed) * (moving ? 0.09 : 0.045);
        obj.capeObj.group.rotation.z = Math.sin(clock * 1.7 + seed) * 0.04;
      }
      var ea = obj.extraAnim || {};
      if (ea.tailSegs) {
        ea.tailSegs.forEach(function (seg, i) {
          seg.position.x = Math.sin(clock * 3.4 + seed + i * 0.75) * (2 + i * 2.2);
        });
      }
      if (ea.pet) {
        ea.pet.position.y = Math.abs(Math.sin(clock * (moving ? 9 : 4.5) + seed)) * (moving ? 11 : 5);
        ea.pet.position.x = 46 + Math.sin(clock * 1.3 + seed) * 3;
      }
      if (ea.balloon) {
        ea.balloon.position.y = 132 + Math.sin(clock * 1.9 + seed) * 6;
        ea.balloon.rotation.z = Math.sin(clock * 1.4 + seed) * 0.09;
      }
      if (ea.umbrella) {
        ea.umbrella.rotation.z = -0.14 + Math.sin(clock * 1.6 + seed) * 0.05;
      }
      // まばたき
      obj.blinkT -= dt;
      var eyeS = obj.blinkT < 0.12 && obj.blinkT > 0 ? 0.12 : 1;
      if (obj.blinkT <= 0) obj.blinkT = 2.2 + Math.random() * 2.4;
      obj.eyeL.scale.y = obj.eyeR.scale.y = eyeS;
      // ラベル
      var icon = p.state === 'sit' ? ' 🎮' : p.state === 'afk' ? ' 💤' : '';
      var nameText = (p.npc ? '🤖 ' : '') + (p.name || '') + icon;
      setLabel(obj, 'nameLb', nameText, 152, 30, p.id === 'me' ? '#a5f3fc' : '#ffffff', 'rgba(10,14,34,.82)');
      var titleName = av.title && st.titleNames ? st.titleNames[av.title] : null;
      setLabel(obj, 'titleLb', titleName ? '🏅 ' + titleName : null, 186, 26, '#fde68a', 'rgba(40,26,4,.82)');
      // スタンプ吹き出し
      var sfx = st.stampFx && st.stampFx[p.id];
      if (sfx && sfx.until > Date.now()) {
        var bub = setLabel(obj, 'bubble', sfx.stamp, 196 + (titleName ? 34 : 0), 52, '#111827', 'rgba(255,255,255,.96)');
        if (bub) {
          var age = (Date.now() - sfx.born) / 1000;
          var pop = age < 0.22 ? 0.5 + (age / 0.22) * 0.62 : 1.12 - Math.min(0.12, (age - 0.22) * 0.3);
          bub.scale.x = bub.scale.x; // keep aspect from labelSprite
          bub.material.rotation = Math.sin(age * 9) * 0.06 * Math.max(0, 1 - age);
          bub.userData.pop = pop;
        }
      } else if (obj.bubble) {
        setLabel(obj, 'bubble', null, 0, 1, '#fff', null);
      }
    });
    Object.keys(avatarMap).forEach(function (id) {
      if (!seen[id]) { scene.remove(avatarMap[id].group); delete avatarMap[id]; }
    });

    // 猫
    if (catObj && st.cat) {
      var c = st.cat;
      catObj.group.position.set(wx(c.x), 0, wz(c.y));
      catObj.inner.rotation.y = Math.atan2(c.face || 1, 0.35);
      var walking = c.state === 'walk' || c.state === 'follow';
      catObj.inner.position.y = walking ? Math.abs(Math.sin(c.walkPh || 0)) * 4.5 : Math.sin(clock * 2.4) * 1.2;
      catObj.tailSegs.forEach(function (seg, i) {
        seg.position.x = Math.sin(clock * 2.6 + i * 0.7) * (3 + i * 2.4);
      });
      if (c.bubble && c.bubbleUntil > Date.now()) {
        setLabel(catObj, 'bubble', c.bubble, 112, 34, '#111827', 'rgba(255,255,255,.96)');
      } else if (catObj.bubble) {
        setLabel(catObj, 'bubble', null, 0, 1, '#fff', null);
      }
    }

    // パーティクル
    for (var i = particles.length - 1; i >= 0; i--) {
      var pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { scene.remove(pt.sp); particles.splice(i, 1); continue; }
      pt.vz -= pt.grav * dt;
      pt.sp.position.x += pt.vx * dt;
      pt.sp.position.z += pt.vy * dt;
      pt.sp.position.y += pt.vz * dt;
      if (pt.sp.position.y < 4) pt.sp.position.y = 4;
      pt.sp.material.opacity = 0.95 * Math.min(1, pt.life / (pt.maxLife * 0.5));
    }
    for (var j = ripples.length - 1; j >= 0; j--) {
      var rp = ripples[j];
      rp.t += dt;
      var rr2 = 1 + rp.t * 7;
      rp.ring.scale.set(rr2, rr2, 1);
      rp.ring.material.opacity = 0.9 * Math.max(0, 1 - rp.t / 0.55);
      if (rp.t > 0.55) { scene.remove(rp.ring); ripples.splice(j, 1); }
    }

    // カメラ（斜め上から追従）
    // 注視点はフロア内にクランプする。入口（南端）付近でも画面下部が
    // フロア外の暗い空白にならず、床と筐体で画面いっぱいになる。
    var portrait = window.innerHeight > window.innerWidth;
    var camH = portrait ? 640 : 560;
    var camD = portrait ? 540 : 620;
    // 横は端の台（x=160等）へワープしても自分が画面外に出ない範囲に留める
    var focusX = Math.max(210, Math.min(W - 210, me.x));
    var focusY = Math.max(240, Math.min(H - 330, me.y));
    var tx = wx(focusX), tz = wz(focusY);
    var targetOff = portrait ? -30 : -40;
    if (!camPos) {
      camPos = new T.Vector3(tx, camH, tz + camD);
      camTarget = new T.Vector3(tx, 40, tz + targetOff);
    }
    var k = Math.min(1, dt * 4.2);
    camPos.x += (tx - camPos.x) * k;
    camPos.y += (camH - camPos.y) * k;
    camPos.z += (tz + camD - camPos.z) * k;
    camTarget.x += (tx - camTarget.x) * k;
    camTarget.z += (tz + targetOff - camTarget.z) * k;
    camera.position.copy(camPos);
    if (st.shake) {
      camera.position.x += st.shake.x * 1.6;
      camera.position.y += st.shake.y * 1.6;
    }
    camera.lookAt(camTarget);
    renderer.render(scene, camera);
  }

  function screenToWorld(sx, sy) {
    if (!camera) return null;
    var v = new T.Vector3((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1, 0.5);
    v.unproject(camera);
    var dir = v.sub(camera.position).normalize();
    if (Math.abs(dir.y) < 1e-5) return null;
    var t = -camera.position.y / dir.y;
    if (t < 0) return null;
    var px = camera.position.x + dir.x * t;
    var pz = camera.position.z + dir.z * t;
    return { x: px + W / 2, y: pz + H / 2 };
  }
  function worldToScreen(x, y) {
    if (!camera) return { x: 0, y: 0 };
    var v = new T.Vector3(wx(x), 0, wz(y)).project(camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  function resize() {
    if (!renderer) return;
    var w = window.innerWidth, h = window.innerHeight;
    // 表示サイズはCSS（inset:0 / 100%）に任せ、描画バッファだけ合わせる。
    // 回転直後にresizeを取りこぼしてもキャンバスが画面いっぱいに広がる。
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = h > w ? 62 : 52;
    camera.updateProjectionMatrix();
  }

  function init(THREE, o) {
    T = THREE;
    opts = o || {};
    W = opts.world.w; H = opts.world.h;
    var canvas = document.createElement('canvas');
    canvas.id = 'cv3D';
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;';
    document.body.appendChild(canvas);
    renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setClearColor(0x070b1a);
    // sRGB出力はLambert色を白飛びさせるため使わず、ACESのみ弱めに
    if (T.ACESFilmicToneMapping !== undefined) {
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.92;
    }
    scene = new T.Scene();
    scene.fog = new T.FogExp2(0x0a0f28, 0.0003);
    camera = new T.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 10, 6000);
    glowTex = makeGlowTex();
    shadowTex = canvasTex(128, 128, function (g) {
      var gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
      gr.addColorStop(0, 'rgba(0,0,0,.85)');
      gr.addColorStop(0.7, 'rgba(0,0,0,.4)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    });
    // 照明
    scene.add(new T.HemisphereLight(0xa8bcff, 0x2a1a4a, 1.08));
    var dir = new T.DirectionalLight(0xfff2d9, 0.62);
    dir.position.set(500, 1100, 700);
    scene.add(dir);
    [
      [1275, 1250, 0x22d3ee, 0.85, 1050],
      [430, 1240, 0xf59e0b, 0.8, 950],
      [1275, 880, 0xa78bfa, 0.8, 1000],
      [2130, 980, 0xf87171, 0.7, 950],
      [430, 320, 0x2dd4bf, 0.65, 950],
      [2130, 320, 0xf472b6, 0.65, 950],
    ].forEach(function (L) {
      var pl = new T.PointLight(L[2], L[3], L[4], 1.6);
      pl.position.set(wx(L[0]), 330, wz(L[1]));
      scene.add(pl);
    });
    buildFloor(opts.corners);
    buildWalls(opts.corners);
    opts.machines.forEach(function (m) { buildCabinet(m, m.x, m.y, false); });
    if (opts.newShelf) {
      opts.machines.filter(function (m) { return m.isNew; }).slice(0, 3).forEach(function (m, i) {
        // 新台棚は本台と別IDで登録（状態表示は本台と共有しない簡易表示）
        var mm = Object.assign({}, m, { id: m.id + '__new' });
        buildCabinet(mm, opts.newShelf.x + i * opts.newShelf.gap, opts.newShelf.y, true);
      });
    }
    buildDecor(opts.decor);
    catObj = buildCat();
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 60); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
    return true;
  }

  window.PWArcade3D = {
    init: init,
    frame: frame,
    resize: resize,
    screenToWorld: screenToWorld,
    worldToScreen: worldToScreen,
    fx: fx,
    get active() { return !!renderer; },
  };
})();
