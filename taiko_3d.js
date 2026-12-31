/* 太鼓の超人 3D表示 — taiko.html 本体IIFEから切り出し(push上限対策)。
   taiko_main.js が従来の実行位置で factory を1回だけ呼ぶ。
   状態値(CW/CH/chart等)は deps の getter 経由で常時最新の値を読む。 */
window.__PW_TAIKO_3D__ = function (deps) {
'use strict';
var clamp = deps.clamp, $ = deps.$, toast = deps.toast, laneGeom = deps.laneGeom,
    gridStepAt = deps.gridStepAt, bigDrumGeom = deps.bigDrumGeom;
/* ================================================================
   3D表示（Three.js r185・lib/three_loader.js の PWLoadThree 経由）
   ----------------------------------------------------------------
   設計（譜面の読みやすさ絶対優先・判定/時計/入力は不変）:
   - 配置は2Dと完全同一（2026-12-12 本人指摘「変に奥行き要らない」）:
     レーン帯・判定枠・ノーツは全て z=0 平面（帯だけ背面 z=-8 で
     画面矩形は逆算補正）上に置き、ノーツは出現から判定到達まで
     2Dと同じ x（線形速度）・同じ y（laneY）・同じ実寸（直径31px）・
     無回転で流れる。奥行きによる縮小・上昇・歪みは一切なし。
     カメラは正面固定（揺れ・呼吸・lookAt の傾きなし）、フォグなし。
   - 3Dはアセットと演出だけをリッチにする：櫓＋提灯の列＋鳥居門＋
     板張り床＋踊り子＋長胴太鼓（胴・革面・鋲・台座・撥）は立体物の
     まま背景・舞台側に置く。ノーツはマット質感の重ね円盤
     （黒輪郭→白縁→色面の比率は2D paintNote と同一、顔つき、文字なし）。
   - ヒット演出は固定プール方式（git事例の技法のみ参照、コード流用なし）:
     判定枠の衝撃波リング2重＋InstancedMesh の火花バースト
     （1ドローコール）＋受付枠の発光＋大太鼓の波紋。拍同期のパルスは
     提灯・レール・床だけに掛け、譜面側は一切動かさない。
   - 判定文字・コンボ・飛翔ノーツ（魂円へ）・ヒット演出は2D
     オーバーレイのまま（魂ゲージはDOMのため終着点を一致させる）。
   - 切替は描画経路だけを替える。状態・曲・判定は失われない。
     pixelRatio上限1.75、シャドウマップ不使用（接地影は楕円で代用）。
   - モデル品質（2026-12-12）: 木部は Poly Haven の CC0 1.0 実写
     木目（lib/tex_rosewood/darkwood/plywood.jpg、将棋・オセロと
     共有の既存素材、出典 lib/tex_LICENSE.txt）を胴・門・台座・櫓・
     撥へ差し替え（読込失敗時は手続き木目のまま）。革/青海波の布/
     提灯紙/瓦/縄/幕/夜祭りの遠景/レーン漆板は canvas 手続き
     テクスチャ（map＋bump）で、Phongの艶＋sRGB/ACESで質感を出す。
     ノーツ・判定・レーン帯は toneMapped:false で色厳守。
     造形は樽型胴（Lathe）・面取り箱（Extrudeベベル）・鋲2列・金具・
     櫓の筋交い/欄干/のれん/小太鼓・門の反り梁/注連縄・踊り子の
     法被/鉢巻/鳴子まで作り込む。CC0太鼓GLBは約1.9MB級で単一HTML
     肥大化＋撥/革面アニメ分離不可のため不採用（ライセンス問題なし）。
   ================================================================ */
// 新規プレイヤーには祭りの絵巻を表示。保存済みの表示選択は優先する。
var pwView = '2d';
try { var pwViewSaved = localStorage.getItem('pw_view_taiko'); if (pwViewSaved === '2d' || pwViewSaved === '3d') pwView = pwViewSaved; } catch (e) {}
var pw3d = { ready: false, loading: false, failed: false, THREE: null, renderer: null, scene: null, camera: null,
  layout: null, builtKey: '', notes: [], lanterns: [], dancers: [], waves: [], petals: null, petalVel: null,
  drum: null, judge: null, mats: {}, lights: {}, themeKey: '',
  sparks: null, sparkState: [], sparkCursor: 0, rings: [], ringCursor: 0, lastHitT0: 0 };
var PW3D_D = 950; /* カメラ距離（ワールド単位＝px） */
function pwView3D() { return pwView === '3d' && pw3d.ready; }
function pw3dSyncBtn() {
  document.querySelectorAll('.viewToggleBtn').forEach(function (b) {
    b.textContent = pwView === '3d' ? '3D' : '2D';
    b.classList.toggle('on', pwView === '3d');
    b.setAttribute('aria-label', '表示切替（現在' + (pwView === '3d' ? '3D' : '2D') + '）');
  });
  var c = $('cv3d'); if (c) c.style.display = pwView === '3d' ? 'block' : 'none';
}
function setPwView(v, manual) {
  pwView = (v === '2d') ? '2d' : '3d';
  try { localStorage.setItem('pw_view_taiko', pwView); } catch (e) {}
  if (pwView === '3d') { if (manual) pw3d.failed = false; pw3dEnsure(); }
  pw3dSyncBtn();
}
function pw3dFail(err) {
  var was = pwView;
  pw3d.ready = false; pw3d.loading = false; pw3d.failed = true;
  if (was === '3d') {
    pwView = '2d';
    try { localStorage.setItem('pw_view_taiko', '2d'); } catch (e) {}
    pw3dSyncBtn();
    try { toast('3D表示を読み込めなかったため2D表示にしました'); } catch (e) {}
  }
}
function pw3dEnsure() {
  if (pw3d.ready || pw3d.loading || pw3d.failed) return;
  if (typeof PWLoadThree !== 'function') { pw3dFail(new Error('loader missing')); return; }
  pw3d.loading = true;
  PWLoadThree().then(function (THREE) {
    pw3d.loading = false;
    try { pw3dInit(THREE); pw3d.ready = true; }
    catch (e) { pw3dFail(e); }
  }, function (e) { pw3d.loading = false; pw3dFail(e); });
}
/* 画面座標(sx,sy)を深さzのワールド座標へ（z=0で画面pxと一致） */
function pw3dX(sx, z) { return (sx - deps.CW / 2) * (PW3D_D - z) / PW3D_D; }
function pw3dY(sy, z) { return (deps.CH / 2 - sy) * (PW3D_D - z) / PW3D_D; }
/* ノーツ経路: u=remain/deps.curApproach（1=出現、0=判定到達）。
   2D描画（drawScene）と完全同一の平面配置: x は同じ線形速度、
   y は laneY 固定、z は定数（既定0）。奥行き・上昇・縮小なし。
   zOff はレーン帯など背面レイヤー用で、x/y を最終zで逆算するため
   画面上の位置・実寸は zOff によらず2Dと一致する */
function pw3dPath(u, lg, out, zOff) {
  var sx = lg.judgeX + u * (deps.CW - lg.judgeX + 40);
  var z = zOff || 0;
  out.set(pw3dX(sx, z), pw3dY(lg.y, z), z);
  return out;
}
/* ---- 3Dモデル品質: 手続きテクスチャ生成（木部のみCC0実写木目へ差替） ----
   CC0の太鼓GLB（約1.9MB級）も検討したが、単一HTML肥大化と撥/革面の
   アニメ分離不可のため不採用。木目・革・布・紙・瓦・縄は canvas で
   決定的シード生成し、map＋bumpMap で質感を出す（追加容量ほぼゼロ）。 */
function pw3dRng(seed) { var s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function pw3dTex(w, h, fn, rx, ry) {
  var c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d'), w, h);
  var t = new pw3d.THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = pw3d.THREE.RepeatWrapping;
  t.repeat.set(rx || 1, ry || 1);
  t.anisotropy = 4;
  t.colorSpace = pw3d.THREE.SRGBColorSpace;
  return t;
}
function pw3dBump(tex, scale) { var b = tex.clone(); b.colorSpace = pw3d.THREE.NoColorSpace; b.needsUpdate = true; return b; }
/* 木目: 横方向の波打つ繊維＋節。planks>0 で板の継ぎ目と釘も描く */
function pw3dWoodPainter(base, dark, light, seed, planks) {
  return function (x, w, h) {
    var rnd = pw3dRng(seed);
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    var rows = planks || 1, rh = h / rows;
    for (var p = 0; p < rows; p++) {
      x.fillStyle = 'rgba(' + (rnd() > 0.5 ? '255,220,170' : '20,8,2') + ',' + (0.03 + rnd() * 0.07) + ')';
      x.fillRect(0, p * rh, w, rh);
      for (var i = 0; i < 46; i++) {
        var y0 = p * rh + rnd() * rh, amp = 1 + rnd() * 3, ph = rnd() * 6.28;
        x.strokeStyle = rnd() > 0.42 ? dark : light;
        x.globalAlpha = 0.05 + rnd() * 0.16;
        x.lineWidth = 0.6 + rnd() * 1.8;
        x.beginPath();
        for (var px = 0; px <= w; px += 16) {
          var yy = y0 + Math.sin(px / w * 6.28 * (1 + rnd() * 0.02) + ph) * amp;
          if (px === 0) x.moveTo(px, yy); else x.lineTo(px, yy);
        }
        x.stroke();
      }
      x.globalAlpha = 1;
      for (var k = 0; k < 2; k++) { /* 節 */
        var kx = rnd() * w, ky = p * rh + rh * (0.25 + rnd() * 0.5);
        for (var r = 7; r > 1; r -= 2) {
          x.strokeStyle = dark; x.globalAlpha = 0.16;
          x.beginPath(); x.ellipse(kx, ky, r * 1.7, r, 0.2, 0, 6.29); x.stroke();
        }
        x.globalAlpha = 1;
      }
      if (planks) {
        x.fillStyle = 'rgba(12,5,2,.9)'; x.fillRect(0, p * rh, w, 3);
        x.fillStyle = 'rgba(255,225,180,.13)'; x.fillRect(0, p * rh + 3, w, 1.5);
        var joint = ((p * 0.37 + 0.18) % 1) * w;
        x.fillStyle = 'rgba(12,5,2,.75)'; x.fillRect(joint, p * rh, 2.5, rh);
        x.fillStyle = 'rgba(30,22,18,.9)';
        [14, w - 14].forEach(function (nx) { x.beginPath(); x.arc(nx, p * rh + rh / 2, 2.6, 0, 6.29); x.fill(); });
      }
    }
  };
}
/* 革: 毛穴・斑・擦れ。革面メッシュは球の極を正面へ向けるため、
   テクスチャ上端＝面の中心、中央＝縁（赤道）、下端＝裏中心になる。
   よって同心円の陰影は横帯グラデーションで描く（文字・絵柄なし） */
function pw3dLeatherPainter(x, w, h) {
  var rnd = pw3dRng(7101);
  var g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#f4e3ba'); g.addColorStop(0.16, '#eed9ac');
  g.addColorStop(0.34, '#e2c48e'); g.addColorStop(0.46, '#c8a068');
  g.addColorStop(0.50, '#a87e4c'); g.addColorStop(0.56, '#c8a068');
  g.addColorStop(1, '#e8d2a4');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (var i = 0; i < 40; i++) { /* 斑（天然革の色ムラ。極付近は引き伸ばされるので避ける） */
    var bx = rnd() * w, by = h * (0.14 + rnd() * 0.72), br = 14 + rnd() * 64;
    var bg = x.createRadialGradient(bx, by, 0, bx, by, br);
    bg.addColorStop(0, 'rgba(150,104,52,' + (0.05 + rnd() * 0.10) + ')');
    bg.addColorStop(1, 'rgba(150,104,52,0)');
    x.fillStyle = bg; x.fillRect(bx - br, by - br, br * 2, br * 2);
  }
  /* 中心の叩き擦れ（上端＝中心。撥が当たる範囲だけ僅かに濃く） */
  var wear = x.createLinearGradient(0, 0, 0, h * 0.30);
  wear.addColorStop(0, 'rgba(146,104,54,.13)'); wear.addColorStop(1, 'rgba(146,104,54,0)');
  x.fillStyle = wear; x.fillRect(0, 0, w, h * 0.30);
  for (var j = 0; j < 9000; j++) { /* 毛穴 */
    x.fillStyle = rnd() > 0.5 ? 'rgba(110,76,38,.24)' : 'rgba(255,250,232,.24)';
    x.fillRect(rnd() * w, rnd() * h, 1.4, 1.4);
  }
  for (var a = 0; a < 46; a++) { /* 張りの放射皺（球UVでは縦筋になる。縁寄りだけ） */
    var wx = rnd() * w, wy0 = h * (0.30 + rnd() * 0.10), wy1 = h * (0.47 + rnd() * 0.03);
    x.strokeStyle = 'rgba(122,86,42,.20)';
    x.lineWidth = 1 + rnd() * 2.2;
    x.beginPath(); x.moveTo(wx, wy0);
    x.quadraticCurveTo(wx + (rnd() - 0.5) * 10, (wy0 + wy1) / 2, wx + (rnd() - 0.5) * 6, wy1);
    x.stroke();
  }
  /* 縁の締まり（中央帯＝赤道が同心円の最外周になる） */
  x.fillStyle = 'rgba(96,64,30,.38)'; x.fillRect(0, h * 0.488, w, h * 0.024);
  x.fillStyle = 'rgba(96,64,30,.22)'; x.fillRect(0, h * 0.462, w, h * 0.012);
}
/* 布: 織り目＋青海波 */
function pw3dClothPainter(base, wave, seed) {
  return function (x, w, h) {
    var rnd = pw3dRng(seed);
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    x.strokeStyle = wave; x.lineWidth = 2.2;
    var R = 26;
    for (var row = 0; row < h / (R * 0.55) + 2; row++) {
      for (var col = -1; col < w / R + 1; col++) {
        var cx = col * R + (row % 2 ? R / 2 : 0), cy = row * R * 0.55;
        for (var rr = R; rr > 5; rr -= 7) {
          x.globalAlpha = 0.20;
          x.beginPath(); x.arc(cx, cy, rr, Math.PI, 0); x.stroke();
        }
      }
    }
    x.globalAlpha = 1;
    for (var i = 0; i < w; i += 3) { x.fillStyle = 'rgba(0,0,0,.06)'; x.fillRect(i, 0, 1, h); }
    for (var j = 0; j < h; j += 3) { x.fillStyle = 'rgba(255,255,255,.045)'; x.fillRect(0, j, w, 1); }
    for (var n = 0; n < 700; n++) { x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(rnd() * w, rnd() * h, 1.4, 1); }
  };
}
/* 提灯紙: 縦骨・上下の帯・中央の紋（文字なし） */
function pw3dLanternPainter(top, mid, bot, rib) {
  return function (x, w, h) {
    var g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, top); g.addColorStop(0.5, mid); g.addColorStop(1, bot);
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (var i = 0; i < w; i += 16) {
      x.fillStyle = rib; x.globalAlpha = 0.46; x.fillRect(i, 0, 3, h);
      x.fillStyle = '#ffffff'; x.globalAlpha = 0.20; x.fillRect(i + 3.5, 0, 2.4, h);
      x.fillStyle = rib; x.globalAlpha = 0.14; x.fillRect(i + 8, 0, 5, h);
    }
    x.globalAlpha = 1;
    /* 紙の繊維と火の中心の明るみ（中央帯だけ明るい） */
    var core = x.createLinearGradient(0, 0, 0, h);
    core.addColorStop(0, 'rgba(120,40,8,.28)'); core.addColorStop(0.5, 'rgba(255,246,214,.30)');
    core.addColorStop(1, 'rgba(120,40,8,.32)');
    x.fillStyle = core; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(80,24,8,.72)'; x.fillRect(0, 0, w, 15); x.fillRect(0, h - 15, w, 15);
    x.fillStyle = 'rgba(255,240,210,.65)'; x.fillRect(0, 15, w, 3); x.fillRect(0, h - 18, w, 3);
    /* 紋: 二重円＋三つ巴風の点（正面に1つ、背面にも1つ。文字なし） */
    [w * 0.25, w * 0.75].forEach(function (cx) {
      x.strokeStyle = 'rgba(104,18,8,.82)'; x.lineWidth = 6;
      x.beginPath(); x.arc(cx, h / 2, 38, 0, 6.29); x.stroke();
      x.lineWidth = 3; x.beginPath(); x.arc(cx, h / 2, 27, 0, 6.29); x.stroke();
      x.fillStyle = 'rgba(104,18,8,.82)';
      for (var d = 0; d < 3; d++) {
        var aa = d / 3 * 6.283 - 1.57;
        x.beginPath(); x.arc(cx + Math.cos(aa) * 15, h / 2 + Math.sin(aa) * 15, 7, 0, 6.29); x.fill();
      }
    });
  };
}
/* 瓦屋根 */
function pw3dRoofPainter(x, w, h) {
  var rnd = pw3dRng(3307);
  x.fillStyle = '#2b3348'; x.fillRect(0, 0, w, h);
  var rh = 34;
  for (var row = 0; row < h / rh + 1; row++) {
    for (var col = -1; col < w / 30 + 1; col++) {
      var cx = col * 30 + (row % 2 ? 15 : 0), cy = row * rh;
      var g = x.createLinearGradient(cx - 15, cy, cx + 15, cy);
      g.addColorStop(0, '#1d2436'); g.addColorStop(0.5, '#46536e'); g.addColorStop(1, '#1a2132');
      x.fillStyle = g;
      x.beginPath(); x.arc(cx, cy + rh, 16, Math.PI, 0); x.fill();
      x.strokeStyle = 'rgba(8,10,18,.8)'; x.lineWidth = 2;
      x.beginPath(); x.arc(cx, cy + rh, 16, Math.PI, 0); x.stroke();
    }
    x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, row * rh + rh - 3, w, 3);
  }
  for (var i = 0; i < 900; i++) { x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(rnd() * w, rnd() * h, 1.4, 1.4); }
}
/* 夜祭りの遠景: 空・山並み・屋根の影・遠い灯り（譜面より十分暗い）。
   壁は画面より遥かに大きいため、実際に見えるのはテクスチャの
   上から約2〜5割の帯だけ。星・雲・稜線・屋台の灯りはその帯へ
   構図し直す（下半分は床と太鼓の裏に隠れるので暗く落とす） */
function pw3dNightPainter(x, w, h) {
  var rnd = pw3dRng(991);
  var g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#160c22'); g.addColorStop(0.22, '#241232');
  g.addColorStop(0.34, '#381a34'); g.addColorStop(0.44, '#2c1426'); g.addColorStop(1, '#1c0d18');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  /* 祭りの明かりが空を染める下部の暖色グロー */
  var glow = x.createLinearGradient(0, h * 0.26, 0, h * 0.46);
  glow.addColorStop(0, 'rgba(255,140,70,0)'); glow.addColorStop(0.75, 'rgba(255,130,64,.13)');
  glow.addColorStop(1, 'rgba(255,120,60,0)');
  x.fillStyle = glow; x.fillRect(0, h * 0.26, w, h * 0.20);
  for (var i = 0; i < 420; i++) { /* 星は見える帯に集中 */
    var sy2 = h * (0.14 + Math.pow(rnd(), 1.5) * 0.24);
    x.fillStyle = 'rgba(255,238,205,' + (0.15 + rnd() * 0.6) + ')';
    var sr = rnd() > 0.90 ? 2.2 : 1.2;
    x.fillRect(rnd() * w, sy2, sr, sr);
  }
  for (var c = 0; c < 14; c++) { /* 薄雲の帯 */
    var cx2 = rnd() * w, cy2 = h * (0.18 + rnd() * 0.16), cw2 = 90 + rnd() * 220;
    var cg = x.createRadialGradient(cx2, cy2, 0, cx2, cy2, cw2);
    cg.addColorStop(0, 'rgba(190,150,190,.10)'); cg.addColorStop(1, 'rgba(190,150,190,0)');
    x.fillStyle = cg;
    x.save(); x.translate(cx2, cy2); x.scale(1, 0.16); x.translate(-cx2, -cy2);
    x.fillRect(cx2 - cw2, cy2 - cw2, cw2 * 2, cw2 * 2); x.restore();
  }
  function ridge(baseY, amp, col, seed) {
    var r2 = pw3dRng(seed);
    x.fillStyle = col; x.beginPath(); x.moveTo(0, h);
    for (var px = 0; px <= w; px += 24) x.lineTo(px, baseY - Math.abs(Math.sin(px * 0.0035 + seed)) * amp - r2() * amp * 0.4);
    x.lineTo(w, h); x.closePath(); x.fill();
  }
  ridge(h * 0.375, 44, 'rgba(46,28,62,.80)', 41);
  ridge(h * 0.425, 36, 'rgba(34,19,44,.95)', 97);
  /* 遠い屋台の屋根と灯りの列（レーン下の隙間からも覗く高さ） */
  for (var s = 0; s < 34; s++) {
    var sx = (s + rnd() * 0.7) / 34 * w, sy = h * (0.435 + rnd() * 0.035), sw = 22 + rnd() * 40;
    x.fillStyle = 'rgba(16,8,18,.96)';
    x.beginPath(); x.moveTo(sx - sw / 2, sy); x.lineTo(sx, sy - 9 - rnd() * 8); x.lineTo(sx + sw / 2, sy); x.closePath(); x.fill();
    x.fillRect(sx - sw * 0.38, sy, sw * 0.76, h * 0.06);
    for (var l = 0; l < 5; l++) {
      x.fillStyle = 'rgba(255,' + (150 + rnd() * 60 | 0) + ',70,' + (0.4 + rnd() * 0.45) + ')';
      x.beginPath(); x.arc(sx - sw * 0.3 + rnd() * sw * 0.6, sy + 5 + rnd() * 12, 1.6 + rnd() * 1.8, 0, 6.29); x.fill();
    }
  }
  /* 遠くの提灯の弧（点の列で奥の祭り道を示す） */
  for (var arc = 0; arc < 3; arc++) {
    var ay = h * (0.395 + arc * 0.018);
    for (var d = 0; d < 46; d++) {
      var dx = d / 45 * w, dy = ay + Math.sin(d / 45 * Math.PI * (2 + arc)) * 7 + arc * 3;
      x.fillStyle = 'rgba(255,' + (140 + (d % 3) * 30) + ',64,' + (0.28 + (d % 4) * 0.1) + ')';
      x.beginPath(); x.arc(dx, dy, 2.1, 0, 6.29); x.fill();
    }
  }
}
function pw3dMoonPainter(x, w, h) {
  var rnd = pw3dRng(555);
  var g = x.createRadialGradient(w * 0.42, h * 0.4, 8, w / 2, h / 2, w * 0.55);
  g.addColorStop(0, '#fff3d4'); g.addColorStop(0.7, '#ecd9ab'); g.addColorStop(1, '#c8ab76');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (var i = 0; i < 34; i++) {
    var cx = rnd() * w, cy = rnd() * h, cr = 4 + rnd() * 20;
    x.fillStyle = 'rgba(168,138,88,.20)';
    x.beginPath(); x.arc(cx, cy, cr, 0, 6.29); x.fill();
    x.strokeStyle = 'rgba(255,250,230,.28)'; x.lineWidth = 2;
    x.beginPath(); x.arc(cx, cy, cr, 2.6, 5.2); x.stroke();
  }
}
/* 縄: 斜めの撚り */
function pw3dRopePainter(x, w, h) {
  x.fillStyle = '#8a6b42'; x.fillRect(0, 0, w, h);
  for (var i = -h; i < w + h; i += 14) {
    x.strokeStyle = 'rgba(52,34,14,.65)'; x.lineWidth = 5;
    x.beginPath(); x.moveTo(i, h); x.lineTo(i + h, 0); x.stroke();
    x.strokeStyle = 'rgba(255,228,180,.35)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(i + 5, h); x.lineTo(i + h + 5, 0); x.stroke();
  }
}
/* 幕（のれん/舞台スカート）: 縦縞＋紋 */
function pw3dBannerPainter(base, stripe) {
  return function (x, w, h) {
    x.fillStyle = base; x.fillRect(0, 0, w, h);
    for (var i = 0; i < w; i += 64) { x.fillStyle = stripe; x.fillRect(i, 0, 30, h); }
    for (var j = 0; j < w; j += 3) { x.fillStyle = 'rgba(0,0,0,.07)'; x.fillRect(j, 0, 1, h); }
    x.strokeStyle = 'rgba(255,243,221,.85)'; x.lineWidth = 4;
    x.beginPath(); x.arc(w / 2, h * 0.42, 34, 0, 6.29); x.stroke();
    x.fillStyle = 'rgba(255,243,221,.85)';
    for (var d = 0; d < 3; d++) {
      var aa = d / 3 * 6.283 - 1.57;
      x.beginPath(); x.arc(w / 2 + Math.cos(aa) * 15, h * 0.42 + Math.sin(aa) * 15, 7, 0, 6.29); x.fill();
    }
    x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(0, h - 10, w, 10);
  };
}
/* レーン帯: 暗い漆板。上下端の陰と中央の僅かな艶で板の厚みを出し、
   木目は流れ方向（横）に細く。明度は従来帯色域のまま＝ノーツの
   コントラストは不変 */
function pw3dTrackPainter(x, w, h) {
  var rnd = pw3dRng(707);
  var g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#241016'); g.addColorStop(0.14, '#3a1a20');
  g.addColorStop(0.5, '#46222a'); g.addColorStop(0.86, '#34161c'); g.addColorStop(1, '#1e0c10');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (var i = 0; i < 130; i++) { /* 流れ方向の木目 */
    var y0 = rnd() * h;
    x.strokeStyle = rnd() > 0.45 ? 'rgba(16,6,8,.5)' : 'rgba(150,92,84,.28)';
    x.lineWidth = 0.6 + rnd() * 1.6;
    x.globalAlpha = 0.25 + rnd() * 0.5;
    x.beginPath();
    for (var px = 0; px <= w; px += 32) {
      var yy = y0 + Math.sin(px / w * 6.28 + i) * 1.6;
      if (px === 0) x.moveTo(px, yy); else x.lineTo(px, yy);
    }
    x.stroke();
  }
  x.globalAlpha = 1;
  /* 板の継ぎ目（縦線は控えめに。ノーツの流れを邪魔しない） */
  [0.02, 0.52].forEach(function (fx) {
    x.fillStyle = 'rgba(10,4,6,.55)'; x.fillRect(w * fx, 0, 2.5, h);
    x.fillStyle = 'rgba(255,205,170,.10)'; x.fillRect(w * fx + 2.5, 0, 1.5, h);
  });
  /* 上下の内側シャドウと金筋（レールとの境を締める） */
  x.fillStyle = 'rgba(0,0,0,.42)'; x.fillRect(0, 0, w, 7); x.fillRect(0, h - 7, w, 7);
  x.fillStyle = 'rgba(216,168,84,.34)'; x.fillRect(0, 7, w, 1.6); x.fillRect(0, h - 8.6, w, 1.6);
}
/* 面取りボックス（ベベル付き。鋭い箱の安っぽさを消す） */
function pw3dBevBox(w, h, d, r, mat) {
  var THREE = pw3d.THREE;
  r = Math.min(r, w / 2 - 0.1, h / 2 - 0.1, d / 2 - 0.1);
  var s = new THREE.Shape(), hw = w / 2 - r, hh = h / 2 - r;
  s.moveTo(-hw, -h / 2); s.lineTo(hw, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -hh);
  s.lineTo(w / 2, hh); s.quadraticCurveTo(w / 2, h / 2, hw, h / 2);
  s.lineTo(-hw, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, hh);
  s.lineTo(-w / 2, -hh); s.quadraticCurveTo(-w / 2, -h / 2, -hw, -h / 2);
  var geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.1, d - r * 2), bevelEnabled: true,
    bevelThickness: r, bevelSize: r * 0.92, bevelSegments: 2, steps: 1 });
  geo.translate(0, 0, -d / 2 + r);
  /* ExtrudeのUVは形状座標そのままなので、木目が密にならないよう縮尺を揃える */
  var uv = geo.attributes.uv;
  if (uv) for (var i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 72, uv.getY(i) / 72);
  return new THREE.Mesh(geo, mat);
}
/* 接地影（シャドウマップ不使用のまま浮きを消す楕円） */
function pw3dBlob(parent, x, y, z, rx, rz, op) {
  var m = new pw3d.THREE.Mesh(pw3d.blobGeo, pw3d.mats.blob);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.scale.set(rx, rz, 1);
  if (op) { m.material = pw3d.mats.blobSoft; }
  parent.add(m);
  return m;
}
/* 提灯1個: 紙（骨入りテクスチャ）＋上下の木口＋金輪＋房＋淡いハロー */
function pw3dMakeLantern(r, mat) {
  var THREE = pw3d.THREE, M = pw3d.mats;
  var g = new THREE.Group();
  var body = new THREE.Mesh(new THREE.SphereGeometry(r, 26, 19), mat);
  body.scale.y = 1.24;
  g.add(body);
  [1, -1].forEach(function (s) {
    var cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.38, r * 0.50, r * 0.34, 16),
      s > 0 ? M.woodDark : M.gold);
    cap.position.y = s * r * 1.26;
    g.add(cap);
  });
  var tasselHead = new THREE.Mesh(new THREE.SphereGeometry(r * 0.20, 12, 9), M.gold);
  tasselHead.position.y = -r * 1.58;
  g.add(tasselHead);
  var tassel = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.12, r * 0.34, r * 0.95, 12), M.tassel);
  tassel.position.y = -r * 2.12;
  g.add(tassel);
  if (M.glow) {
    var halo = new THREE.Sprite(M.glow);
    halo.scale.set(r * 3.7, r * 3.7, 1);
    halo.position.z = -r * 0.6;
    g.add(halo);
  }
  return g;
}
function pw3dInit(THREE) {
  pw3d.THREE = THREE;
  var canvas = $('cv3d');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !PWStage.lowGPU(), alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = false;
  /* 質感の底上げ: sRGB出力＋ACESトーンマップ。ただしノーツ・判定・レーン帯は
     toneMapped:false で2Dと同一色を厳守する（読みやすさ不変） */
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  pw3d.renderer = renderer;
  pw3d.scene = new THREE.Scene();
  pw3d.scene.background = new THREE.Color(0x20101c);
  /* フォグは譜面・ノーツの色を濁らせるため使わない（見やすさ優先） */
  pw3d.camera = new THREE.PerspectiveCamera(40, 1, 10, 4000);
  pw3d.camera.position.set(0, 0, PW3D_D);
  canvas.addEventListener('webglcontextlost', function (ev) { ev.preventDefault(); pw3dFail(new Error('context lost')); });
  var M = pw3d.mats;
  function std(col, rough, extra) {
    // 照明の帯を漆・鋲・木部の粗さで描き分ける。判定用の素材は対象外。
    var m = new THREE.MeshStandardMaterial({color:col, roughness:rough ?? .85});
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  function rotTex(tex, rx, ry) { /* 木目を縦方向へ（柱・脚・胴の柾目） */
    var t = tex.clone(); t.center.set(0.5, 0.5); t.rotation = Math.PI / 2;
    t.repeat.set(rx, ry); t.needsUpdate = true; return t;
  }
  function texMat(tex, rough, extra, bumpScale) {
    var e = { map: tex };
    if (bumpScale) { e.bumpMap = pw3dBump(tex); e.bumpScale = bumpScale; }
    if (extra) for (var k in extra) e[k] = extra[k];
    return std(0xffffff, rough, e);
  }
  /* ---- 手続きテクスチャ一式（木部は後段でCC0実写木目へ差し替え） ---- */
  var woodTex = pw3dTex(512, 256, pw3dWoodPainter('#6b4426', '#3d2412', '#a87c4c', 101, 0), 1, 1);
  var woodDarkTex = pw3dTex(512, 256, pw3dWoodPainter('#452a18', '#241207', '#7d5836', 202, 0), 1, 1);
  var lacquerTex = pw3dTex(512, 256, pw3dWoodPainter('#a83218', '#5f1508', '#e0683c', 303, 0), 2, 1);
  var lacquerDarkTex = pw3dTex(512, 256, pw3dWoodPainter('#7c2210', '#420d04', '#b04a28', 404, 0), 2, 1);
  var leatherTex = pw3dTex(512, 512, pw3dLeatherPainter, 1, 1);
  var clothATex = pw3dTex(256, 256, pw3dClothPainter('#2e4a7e', '#bcd2f2', 505), 2, 1);
  var clothBTex = pw3dTex(256, 256, pw3dClothPainter('#a8342a', '#ffd9c4', 606), 2, 1);
  var lanternATex = pw3dTex(512, 256, pw3dLanternPainter('#f07c28', '#ffb85e', '#e86a20', '#8c3c0c'), 1, 1);
  var lanternBTex = pw3dTex(512, 256, pw3dLanternPainter('#d84828', '#f07c4c', '#bc3418', '#641c0a'), 1, 1);
  var roofTex = pw3dTex(512, 256, pw3dRoofPainter, 3, 2);
  var ropeTex = pw3dTex(128, 128, pw3dRopePainter, 6, 1);
  var bannerTex = pw3dTex(256, 256, pw3dBannerPainter('#8c2a20', '#5f1a12'), 1, 1);
  var bannerTexB = pw3dTex(256, 256, pw3dBannerPainter('#2e4a7e', '#1c3054'), 1, 1);
  /* レーン帯: 暗い漆板（明度は2Dと同じ帯色域。上下の陰＋金筋＋横木目） */
  var trackTex = pw3dTex(512, 256, pw3dTrackPainter, 1, 1);
  M.track = new THREE.MeshBasicMaterial({ map: trackTex, toneMapped: false });
  M.trackSide = texMat(woodDarkTex, 0.92, null, 0.5);
  M.rail = texMat(woodTex, 0.45, { emissive: new THREE.Color(0xff8a3c), emissiveIntensity: 0.25 });
  M.bar = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, toneMapped: false });
  M.wood = texMat(woodTex, 0.78, null, 0.7);
  M.woodDark = texMat(woodDarkTex, 0.85, null, 0.7);
  M.bachi = texMat(pw3dTex(256, 128, pw3dWoodPainter('#c8a068', '#8a6438', '#ecd2a4', 808, 0), 1, 2), 0.55, null, 0.3);
  M.vermillion = texMat(lacquerTex, 0.30, null, 0.35);      /* 朱漆: 艶あり */
  M.vermillionV = texMat(rotTex(lacquerTex, 1, 2), 0.30, null, 0.35);
  M.drumBody = texMat(rotTex(lacquerTex, 3, 1), 0.28, null, 0.35);
  M.woodDarkV = texMat(rotTex(woodDarkTex, 1, 1), 0.85, null, 0.7);
  M.bachiV = texMat(rotTex(pw3dTex(256, 128, pw3dWoodPainter('#c8a068', '#8a6438', '#ecd2a4', 808, 0), 1, 1), 1, 2), 0.55, null, 0.3);
  M.vermillionDark = texMat(lacquerDarkTex, 0.42, null, 0.35);
  M.skin = texMat(leatherTex, 0.56, { emissive: new THREE.Color(0xffd9a0), emissiveIntensity: 0 }, 0.7);
  M.rim = texMat(leatherTex, 0.52, { color: new THREE.Color(0xad7753),
    emissive: new THREE.Color(0x4bccbe), emissiveIntensity: 0 }, 0.5);
  M.stud = std(0x6c6b78, 0.25, { metalness:.78 }); /* 鉄鋲 */
  M.gold = std(0xc89838, 0.25, { metalness:.83, emissive: new THREE.Color(0x5a3c08), emissiveIntensity: 0.35 });
  M.rope = texMat(ropeTex, 0.8, {color:new THREE.Color(0x93442f)}, 0.8);
  M.tassel = std(0xb03024, 0.85);
  M.lanternA = texMat(lanternATex, 0.85, { emissive: new THREE.Color(0xff9a44),
    emissiveMap: lanternATex, emissiveIntensity: 0.52 }, 0.6);
  M.lanternB = texMat(lanternBTex, 0.85, { emissive: new THREE.Color(0xf0643c),
    emissiveMap: lanternBTex, emissiveIntensity: 0.44 }, 0.6);
  M.roof = texMat(roofTex, 0.55, null, 1.1);
  M.wall = new THREE.MeshBasicMaterial({ map: pw3dTex(1024, 512, pw3dNightPainter, 1, 1), toneMapped: false });
  M.moon = new THREE.MeshBasicMaterial({ map: pw3dTex(256, 256, pw3dMoonPainter, 1, 1), toneMapped: false });
  M.banner = texMat(bannerTex, 0.9, { side: THREE.DoubleSide });
  var skirtTex = bannerTex.clone(); skirtTex.repeat.set(7, 1); skirtTex.needsUpdate = true;
  M.skirt = texMat(skirtTex, 0.9, { side: THREE.DoubleSide });
  M.bannerB = texMat(bannerTexB, 0.9, { side: THREE.DoubleSide });
  M.pine = std(0x1e3a2c, 0.95);
  M.stone = std(0x5a5a62, 0.9);
  M.fur = std(0xffefc8, .78);
  M.catCoat = std(0x335dcd, .84);
  M.catRed = std(0xd83134, .8);
  M.catEyes = new THREE.MeshBasicMaterial({color:0x291914,toneMapped:false});
  M.ear = std(0xff9888, .82);
  M.whiteCloth = std(0xf2ead8, 0.9);
  M.cheek = new THREE.MeshBasicMaterial({ color: 0xe88a7a, toneMapped: false });
  M.blob = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false });
  M.blobSoft = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.26, depthWrite: false });
  pw3d.blobGeo = new THREE.CircleGeometry(1, 28);
  /* 提灯ハロー用の放射グラデーション */
  var glowTex = pw3dTex(128, 128, function (x, w, h) {
    var g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,190,110,.85)'); g.addColorStop(0.35, 'rgba(255,150,70,.32)');
    g.addColorStop(1, 'rgba(255,130,50,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  }, 1, 1);
  M.glow = new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0.30,
    depthWrite: false, blending: THREE.AdditiveBlending });
  /* ノーツは2Dと同じ完全マット（照明で色が変わらない Basic）。
     色・比率は paintNote と同一にして読み取りを2Dと揃える */
  M.noteDon = new THREE.MeshBasicMaterial({ color: 0xe5381a, toneMapped: false });
  M.noteKatsu = new THREE.MeshBasicMaterial({ color: 0x4bccbe, toneMapped: false });
  M.noteSide = new THREE.MeshBasicMaterial({ color: 0x1a0d08, toneMapped: false });
  M.noteRim = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  M.face = new THREE.MeshBasicMaterial({ color: 0x1a0d08, toneMapped: false });
  M.judge = std(0xffffff, 0.7, { emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.18, toneMapped: false });
  M.judgeInner = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, toneMapped: false });
  M.flashDon = new THREE.MeshBasicMaterial({ color: 0xe5381a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  M.flashKatsu = new THREE.MeshBasicMaterial({ color: 0x4bccbe, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  M.happiA = texMat(clothATex, 0.9, null, 0.35); M.happiB = texMat(clothBTex, 0.9, null, 0.35);
  M.sash = texMat(pw3dTex(128, 128, pw3dClothPainter('#e3d3ae', '#b09a6a', 909), 2, 1), 0.9);
  /* 板張り床: 板ごとの色差・木目・継ぎ目・釘まで描いた手続きテクスチャ */
  var floorTex = pw3dTex(512, 512, pw3dWoodPainter('#54341e', '#2e1a0c', '#8a6238', 1111, 5), 6, 6);
  M.floor = texMat(floorTex, 0.62, { emissive: new THREE.Color(0xff7a3c), emissiveIntensity: 0.04 }, 0.9);
  /* ---- CC0実写木目への差し替え（Poly Haven・CC0 1.0） ----
     lib/tex_*.jpg は将棋・オセロと共有の既存素材（出典は
     lib/tex_LICENSE.txt）。手続きテクスチャで即描画し、読み込めた
     ものだけ実写木目へ替える（失敗時は手続きのまま＝劣化なし）。
     太鼓胴=ローズウッド（朱漆に寄せて色被せ）／台座・櫓・門の
     濃色木=ダークウッド／明色木・撥=合板。CC0のため帰属不要だが
     出典はここに記録する */
  (function pw3dLoadCC0Wood() {
    if (!THREE.TextureLoader) return;
    var loader = new THREE.TextureLoader();
    function swap(url, targets) {
      loader.load(url, function (tx) {
        targets.forEach(function (tg) {
          var t = tx.clone();
          t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(tg[1], tg[2]);
          if (tg[4]) { t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; }
          t.anisotropy = 4;
          t.colorSpace = THREE.SRGBColorSpace;
          t.needsUpdate = true;
          tg[0].map = t;
          var b = t.clone(); b.colorSpace = THREE.NoColorSpace; b.needsUpdate = true;
          tg[0].bumpMap = b;
          if (tg[3]) tg[0].color.setHex(tg[3]);
          tg[0].needsUpdate = true;
        });
      }, undefined, function () { /* 読めなければ手続きテクスチャのまま */ });
    }
    swap((window.PW_TEX&&window.PW_TEX['lib/tex_rosewood.jpg'])||'lib/tex_rosewood.jpg', [
      [M.drumBody, 3, 1, 0xe07856, 0],       /* 胴: 朱漆寄りのローズウッド */
      [M.vermillion, 1.4, 1, 0xd85438, 0],   /* 門・欄干の朱 */
      [M.vermillionV, 1, 1.6, 0xd85438, 1],
      [M.vermillionDark, 1.4, 1, 0xa83c26, 0]
    ]);
    swap((window.PW_TEX&&window.PW_TEX['lib/tex_darkwood.jpg'])||'lib/tex_darkwood.jpg', [
      [M.woodDark, 1.6, 1.6, 0xb08a70, 0],   /* 台座・櫓の骨組み */
      [M.woodDarkV, 1, 1.6, 0xb08a70, 1],
      [M.trackSide, 3, 0.6, 0x8a6a58, 0]
    ]);
    swap((window.PW_TEX&&window.PW_TEX['lib/tex_plywood.jpg'])||'lib/tex_plywood.jpg', [
      [M.wood, 1.6, 1.6, 0xc49a6e, 0],       /* 明色の木部 */
      [M.bachi, 1, 2, 0xe8d0a8, 0],          /* 撥 */
      [M.bachiV, 1, 2, 0xe8d0a8, 1]
    ]);
  })();
  var L = pw3d.lights;
  L.hemi = new THREE.HemisphereLight(0xffe6c4, 0x2a1220, 0.52);
  L.dir = new THREE.DirectionalLight(0xfff1d6, 0.82);
  L.dir.position.set(260, 460, 640);
  L.warm = new THREE.PointLight(0xff9a4d, 0.85, 1700);
  L.warm.position.set(0, 170, 260);
  /* 奥の赤みで立体の輪郭を立てる（光源は4つまで。断片コストとfps優先） */
  L.back = new THREE.DirectionalLight(0xe5381a, 0.42);
  L.back.position.set(-320, 160, -520);
  pw3d.scene.add(L.hemi); pw3d.scene.add(L.dir); pw3d.scene.add(L.warm); pw3d.scene.add(L.back);
  /* 判定枠（毎フレーム位置更新）。外径37px・線幅は2D frameSprite と同一:
     外円 R18.5/lw2.4、内円 R13.3/lw1.3、中心点 r2 */
  var judge = new THREE.Group();
  var ring = new THREE.Mesh(new THREE.TorusGeometry(18.5 - 1.2, 1.2, 10, 48), M.judge);
  var inner = new THREE.Mesh(new THREE.TorusGeometry(18.5 * 0.72, 0.65, 8, 40), M.judgeInner);
  var dot = new THREE.Mesh(new THREE.CircleGeometry(2, 16), M.judgeInner);
  var flash = new THREE.Mesh(new THREE.CircleGeometry(17, 36), M.flashDon);
  flash.position.z = -2;
  var kRing = new THREE.Mesh(new THREE.TorusGeometry(16.5, 2.3, 10, 44), M.flashKatsu);
  kRing.position.z = 1;
  judge.add(ring); judge.add(inner); judge.add(dot); judge.add(flash); judge.add(kRing);
  pw3d.judge = { g: judge, ring: ring };
  pw3d.scene.add(judge);
  /* ノーツプール（マットな重ね円盤。黒輪郭 r15.5→白縁 r14.4→色面 r11.9 は
     2D paintNote の三重円と同寸。段差だけが立体感で、正面の絵は2Dと同一。
     顔つき、文字なし） */
  var outerGeo = new THREE.CylinderGeometry(15.5, 15.5, 4.6, 40);
  var rimGeo = new THREE.CylinderGeometry(14.42, 14.42, 5.4, 40);
  var faceGeo = new THREE.CylinderGeometry(11.94, 11.94, 6.2, 40);
  var eyeGeo = new THREE.SphereGeometry(1.09, 10, 8);
  var mouthGeo = new THREE.TorusGeometry(2.79, 0.7, 8, 20, Math.PI);
  for (var ni = 0; ni < 36; ni++) {
    var g = new THREE.Group();
    var outer = new THREE.Mesh(outerGeo, M.noteSide);
    outer.rotation.x = Math.PI / 2;
    var rim = new THREE.Mesh(rimGeo, M.noteRim);
    rim.rotation.x = Math.PI / 2;
    var disc = new THREE.Mesh(faceGeo, M.noteDon);
    disc.rotation.x = Math.PI / 2;
    var e1 = new THREE.Mesh(eyeGeo, M.face); e1.position.set(-3.41, 1.55, 3.2); e1.scale.z = 0.4;
    var e2 = new THREE.Mesh(eyeGeo, M.face); e2.position.set(3.41, 1.55, 3.2); e2.scale.z = 0.4;
    var mo = new THREE.Mesh(mouthGeo, M.face);
    mo.position.set(0, -0.62, 3.2); mo.rotation.z = Math.PI;
    g.add(outer); g.add(rim); g.add(disc); g.add(e1); g.add(e2); g.add(mo);
    g.visible = false;
    pw3d.scene.add(g);
    pw3d.notes.push({ g: g, disc: disc });
  }
  /* ヒット演出プール（固定数・再利用のみ。毎ヒットの生成/破棄なし）:
     - 衝撃波リング6枚（判定枠から広がって消える）
     - 火花120個を InstancedMesh 1つで描く（加算合成・色は個体別） */
  for (var rgi = 0; rgi < 6; rgi++) {
    var rgMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    var rg = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48), rgMat);
    rg.visible = false;
    pw3d.scene.add(rg);
    pw3d.rings.push({ m: rg, mat: rgMat, t0: -1e9, delay: 0, maxR: 56 });
  }
  var sparkGeo = new THREE.PlaneGeometry(7, 2.2);
  var sparkMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95,
    depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  pw3d.sparks = new THREE.InstancedMesh(sparkGeo, sparkMat, 120);
  pw3d.sparks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pw3d.sparks.frustumCulled = false;
  var zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  for (var spi = 0; spi < 120; spi++) {
    pw3d.sparks.setMatrixAt(spi, zeroM);
    pw3d.sparks.setColorAt(spi, new THREE.Color(0xffffff));
    pw3d.sparkState.push({ t0: -1e9, life: 340, x: 0, y: 0, vx: 0, vy: 0, ang: 0 });
  }
  if (pw3d.sparks.instanceColor) pw3d.sparks.instanceColor.setUsage(THREE.DynamicDrawUsage);
  pw3d.scene.add(pw3d.sparks);
  pw3d.lastHitT0 = performance.now();
  /* 桜の花びら（奥行きのある粒子） */
  var pn = 90, ppos = new Float32Array(pn * 3);
  pw3d.petalVel = new Float32Array(pn);
  for (var qi = 0; qi < pn; qi++) {
    ppos[qi * 3] = (Math.random() - 0.5) * 1400;
    ppos[qi * 3 + 1] = (Math.random() - 0.5) * 900;
    ppos[qi * 3 + 2] = -40 - Math.random() * 560;
    pw3d.petalVel[qi] = 14 + Math.random() * 26;
  }
  var pgeo = new THREE.BufferGeometry();
  pgeo.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
  pw3d.petals = new THREE.Points(pgeo, new THREE.PointsMaterial({ color: 0xe8a8bc, size: 4.5,
    transparent: true, opacity: 0.32, depthWrite: false }));
  pw3d.scene.add(pw3d.petals);
  pw3d.builtKey = '';
}
function pw3dDisposeGroup(g) {
  if (!g) return;
  g.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
  if (g.parent) g.parent.remove(g);
}
/* 寸法依存の舞台一式（リサイズ／回転時のみ作り直す） */
function pw3dBuildLayout() {
  var THREE = pw3d.THREE, M = pw3d.mats;
  pw3dDisposeGroup(pw3d.layout);
  pw3d.lanterns = []; pw3d.dancers = []; pw3d.waves = [];
  var root = new THREE.Group();
  pw3d.layout = root;
  var lg = laneGeom();
  var wide = deps.CW > 1.5 * deps.CH;
  var floorY = pw3dY(deps.CH * (wide ? .982 : .92), 0);
  function box(w, h, d, mat, x, y, z, rz, ry) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rz) m.rotation.z = rz;
    if (ry) m.rotation.y = ry;
    root.add(m);
    return m;
  }
  /* 背景: 夜祭りの遠景テクスチャ（山並み・屋台の影・遠い灯り）＋月＋星 */
  var wall = new THREE.Mesh(new THREE.PlaneGeometry(deps.CW * 3.6, deps.CH * 2.8), M.wall);
  wall.position.set(0, deps.CH * 0.12, -900);
  root.add(wall);
  var moon = new THREE.Mesh(new THREE.SphereGeometry(38, 28, 20), M.moon);
  moon.position.set(pw3dX(deps.CW * .5, -720), pw3dY(33, -720), -720);
  root.add(moon);
  var moonHalo = new THREE.Sprite(M.glow);
  moonHalo.scale.set(230, 230, 1);
  moonHalo.position.copy(moon.position); moonHalo.position.z -= 12;
  root.add(moonHalo);
  /* 遠景の松（左右のシルエットで奥行きを作る。譜面には掛からない位置） */
  [[0.015, -560, 1.15], [0.995, -610, 0.95]].forEach(function (cfg) {
    var pine = new THREE.Group();
    var trunk = new THREE.Mesh(new THREE.CylinderGeometry(5, 9, 150, 8), M.woodDark);
    trunk.position.y = 75; trunk.rotation.z = cfg[0] < 0.5 ? 0.10 : -0.10;
    pine.add(trunk);
    for (var tier = 0; tier < 4; tier++) {
      var crown = new THREE.Mesh(new THREE.ConeGeometry(62 - tier * 11, 44, 10), M.pine);
      crown.position.set((tier % 2 ? 13 : -13), 138 + tier * 34, 0);
      crown.scale.z = 0.55;
      pine.add(crown);
    }
    pine.scale.setScalar(cfg[2] * clamp(deps.CH / 640, 0.65, 1.15));
    pine.position.set(pw3dX(deps.CW * cfg[0], cfg[1]), floorY, cfg[1]);
    root.add(pine);
  });
  var sn = 170, spos = new Float32Array(sn * 3);
  for (var si = 0; si < sn; si++) {
    spos[si * 3] = (Math.random() - 0.5) * deps.CW * 3.2;
    spos[si * 3 + 1] = Math.random() * deps.CH * 1.5 - deps.CH * 0.2;
    spos[si * 3 + 2] = -860;
  }
  var sgeo = new THREE.BufferGeometry();
  sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
  root.add(new THREE.Points(sgeo, new THREE.PointsMaterial({ color: 0xffe9c9, size: 3.2, transparent: true, opacity: 0.7 })));
  /* 板張り床（手前から奥へ）＋舞台前面の幕スカートと縁木 */
  var floor = new THREE.Mesh(new THREE.PlaneGeometry(deps.CW * 3.4, 1250), M.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, floorY, -430);
  root.add(floor);
  var skirt = new THREE.Mesh(new THREE.PlaneGeometry(deps.CW * 2.6, 54), M.skirt);
  skirt.position.set(0, floorY - 27, 96);
  root.add(skirt);
  var skirtEdge = pw3dBevBox(deps.CW * 2.6, 9, 14, 3, M.woodDark);
  skirtEdge.position.set(0, floorY - 2, 96);
  root.add(skirtEdge);
  /* 提灯の明かりが床に落ちる暖色の光だまり（加算・接地感） */
  [[0.10, -160, 300], [0.50, -60, 420], [0.90, -180, 300], [0.30, -330, 260], [0.72, -340, 260]]
    .forEach(function (cfg) {
      var pool = new THREE.Mesh(new THREE.PlaneGeometry(cfg[2], cfg[2] * 0.42),
        new THREE.MeshBasicMaterial({ map: M.glow.map, transparent: true, opacity: 0.20,
          depthWrite: false, blending: THREE.AdditiveBlending }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(pw3dX(deps.CW * cfg[0], cfg[1]), floorY + 1.6, cfg[1]);
      root.add(pool);
    });
  /* レーン帯：2Dと同一の平面矩形（高さ lg.h・全幅・小節線72px間隔）。
     背面 z=-8 に置き画面矩形は逆算補正済み。下辺の木の棚板と上下の
     細レールだけが立体の味付けで、帯の読み取り面は平坦に保つ */
  var tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  var samples = [];
  for (var u = -0.32; u <= 1.081; u += 0.04) samples.push(pw3dPath(u, lg, new THREE.Vector3(), -8));
  function ribbon(dy0, dy1, mat) {
    var pos = [], idx = [], uv = [];
    samples.forEach(function (p, i) {
      pos.push(p.x, p.y + dy0, p.z, p.x, p.y + dy1, p.z);
      uv.push(i * 0.055, 1, i * 0.055, 0); /* 帯全長で約2回繰り返し（木目を圧縮しない） */
      if (i > 0) { var a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    var mesh = new THREE.Mesh(geo, mat);
    mesh.material.side = THREE.DoubleSide;
    root.add(mesh);
    return mesh;
  }
  var halfH = lg.h / 2 * (PW3D_D + 8) / PW3D_D; /* z=-8 での画面高 lg.h 相当 */
  ribbon(halfH, -halfH, M.track);
  ribbon(-halfH, -halfH - 9, M.trackSide); /* 下辺の棚板（帯の下だけ） */
  [halfH, -halfH].forEach(function (dy) {
    var pts = samples.map(function (p) { return new THREE.Vector3(p.x, p.y + dy, p.z + 2); });
    var tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 2.1, 8), M.rail);
    root.add(tube);
  });
  /* 小節線と判定縦線は2D drawLaneBandStatic と同位置・同寸 */
  var barK = (PW3D_D + 6) / PW3D_D;
  for (var bx = lg.judgeX + 72; bx < deps.CW - 6; bx += 72) {
    var bar = new THREE.Mesh(new THREE.BoxGeometry(1.4 * barK, (lg.h - 8) * barK, 1), M.bar);
    bar.position.set(pw3dX(bx, -6), pw3dY(lg.y, -6), -6);
    root.add(bar);
  }
  var judgeLine = new THREE.Mesh(new THREE.BoxGeometry(2 * barK, (lg.h - 4) * barK, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22 }));
  judgeLine.position.set(pw3dX(lg.judgeX, -6), pw3dY(lg.y, -6), -6);
  root.add(judgeLine);
  [.055, .945].forEach(function (pu) {
    tmp.set(pw3dX(deps.CW * pu,-208), pw3dY(lg.y,-208), -208);
    var topY = tmp.y - halfH - 8;
    var postH = Math.max(30, topY - floorY);
    var post = new THREE.Mesh(new THREE.CylinderGeometry(5, 6.5, postH, 12), M.woodDarkV);
    post.position.set(tmp.x, (topY + floorY) / 2, tmp.z);
    root.add(post);
    var collar = new THREE.Mesh(new THREE.TorusGeometry(6.2, 1.7, 8, 18), M.gold);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(tmp.x, topY - 7, tmp.z);
    root.add(collar);
    var brace = pw3dBevBox(5, postH * 0.52, 5, 1.6, M.wood);
    brace.position.set(tmp.x + (pu<.5?-1:1) * postH * .13, floorY + postH * 0.26, tmp.z);
    brace.rotation.z = pu < .5 ? .52 : -.52;
    root.add(brace);
    var base = pw3dBevBox(30, 9, 26, 3, M.stone);
    base.position.set(tmp.x, floorY + 4, tmp.z);
    root.add(base);
    pw3dBlob(root, tmp.x, floorY + 1.2, tmp.z, 34, 15, true);
  });
  /* 祭り門は背景アセット（帯の背面 z=-170）。ノーツは門の前を
     平面のまま通過するので、出現位置・大きさには影響しない */
  pw3dPath(0.97, lg, tmp, -170);
  var gate = new THREE.Group();
  gate.position.copy(tmp);
  gate.position.x = 0;
  gate.position.y += lg.h * 0.42; /* 柱の下端を帯の下辺付近で止める */
  gate.rotation.y = 0;
  var gw = Math.min(lg.h * 1.64, deps.CW*.47), gh = lg.h * 1.34;
  [-1, 1].forEach(function (s) {
    var pil = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 8.6, gh, 18), M.vermillionV);
    pil.position.set(s * gw / 2, 0, 0);
    pil.rotation.z = s * 0.022; /* 内転び */
    gate.add(pil);
    var daiishi = new THREE.Mesh(new THREE.CylinderGeometry(13, 16, 12, 14), M.stone);
    daiishi.position.set(s * gw / 2, -gh / 2 + 4, 0);
    gate.add(daiishi);
    var nemaki = new THREE.Mesh(new THREE.CylinderGeometry(9.4, 9.4, 10, 18), M.woodDark);
    nemaki.position.set(s * gw / 2, -gh / 2 + 15, 0);
    gate.add(nemaki);
  });
  /* 笠木: 中央が僅かに反り上がる3分割の梁＋島木＋金具 */
  [-1, 0, 1].forEach(function (seg) {
    var kasagi = pw3dBevBox(gw * 0.46, 13, 14, 3, M.vermillionDark);
    kasagi.position.set(seg * gw * 0.43, gh / 2 + (seg === 0 ? 4.5 : 0), 0);
    kasagi.rotation.z = -seg * 0.055;
    gate.add(kasagi);
  });
  var shimaki = pw3dBevBox(gw * 1.14, 10, 12, 3, M.vermillion);
  shimaki.position.y = gh / 2 - 12;
  gate.add(shimaki);
  var nuki = pw3dBevBox(gw * 1.10, 8.5, 9, 2.5, M.vermillion);
  nuki.position.y = gh / 2 - 34;
  gate.add(nuki);
  [-1, 1].forEach(function (s) { /* 貫の楔と柱頭の金具 */
    var kusabi = pw3dBevBox(6, 13, 11, 1.8, M.woodDark);
    kusabi.position.set(s * gw / 2, gh / 2 - 34, 0);
    gate.add(kusabi);
    var capBand = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, 6, 18), M.gold);
    capBand.position.set(s * gw / 2, gh / 2 - 20, 0);
    gate.add(capBand);
  });
  var gakuzuka = pw3dBevBox(11, 22, 8, 2.5, M.vermillionDark);
  gakuzuka.position.y = gh / 2 - 23;
  gate.add(gakuzuka);
  var plaque = pw3dBevBox(15, 19, 3, 2, M.gold);
  plaque.position.set(0, gh / 2 - 23, 6);
  gate.add(plaque);
  var plaqueIn = pw3dBevBox(10, 14, 1.6, 1.2, M.vermillionDark);
  plaqueIn.position.set(0, gh / 2 - 23, 8);
  gate.add(plaqueIn);
  var plaqueDot = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 1.6, 16), M.gold);
  plaqueDot.rotation.x = Math.PI / 2;
  plaqueDot.position.set(0, gh / 2 - 23, 9);
  gate.add(plaqueDot);
  /* 注連縄と紙垂・房（貫の下） */
  var shime = new THREE.Mesh(new THREE.TorusGeometry(gw * 0.34, 3.4, 9, 40, Math.PI), M.rope);
  shime.position.y = gh / 2 - 40;
  shime.rotation.z = Math.PI;
  shime.scale.y = 0.42;
  gate.add(shime);
  [-0.22, 0, 0.22].forEach(function (fx) {
    var shide = pw3dBevBox(7, 15, 1.6, 1, M.whiteCloth);
    shide.position.set(fx * gw, gh / 2 - 56 - (fx === 0 ? 5 : 0), 3);
    shide.rotation.z = fx * 1.4;
    gate.add(shide);
    var fusa = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 4.2, 15, 8), M.rope);
    fusa.position.set(fx * gw * 1.55, gh / 2 - 54, 3);
    gate.add(fusa);
  });
  root.add(gate);
  /* 櫓（左右） */
  function tower(sx, z, s) {
    var g = new THREE.Group();
    var cx = pw3dX(sx, z);
    g.position.set(cx, floorY, z);
    g.scale.setScalar(s);
    [-1, 1].forEach(function (a) {
      [-1, 1].forEach(function (b) {
        var leg = pw3dBevBox(10, 192, 10, 2.4, M.woodDarkV);
        leg.position.set(a * 34, 96, b * 26);
        leg.rotation.z = -a * 0.10;
        g.add(leg);
        var foot = pw3dBevBox(22, 9, 22, 3, M.stone);
        foot.position.set(a * 43, 4, b * 26);
        g.add(foot);
      });
    });
    /* 筋交い（前面X）＋水平梁で櫓らしい骨組みに */
    [-1, 1].forEach(function (a) {
      var brace = pw3dBevBox(6, 168, 6, 1.8, M.wood);
      brace.position.set(0, 96, 27);
      brace.rotation.z = a * 0.44;
      g.add(brace);
    });
    [42, 104, 164].forEach(function (by) {
      var beam = pw3dBevBox(88, 8, 7, 2, M.wood);
      beam.position.set(0, by, 27); g.add(beam);
    });
    /* 梯子（前面右寄り。段はInstancedMeshで1ドロー） */
    [-1, 1].forEach(function (a) {
      var railL = pw3dBevBox(4.5, 186, 4.5, 1.4, M.wood);
      railL.position.set(24 + a * 10, 96, 35);
      g.add(railL);
    });
    var rungs = new THREE.InstancedMesh(new THREE.BoxGeometry(24, 3.6, 5), M.wood, 9);
    var rm = new THREE.Matrix4();
    for (var rung = 0; rung < 9; rung++) {
      rm.makeTranslation(24, 18 + rung * 20, 35);
      rungs.setMatrixAt(rung, rm);
    }
    g.add(rungs);
    var deck = pw3dBevBox(108, 13, 82, 3, M.wood);
    deck.position.y = 193; g.add(deck);
    var deckTrim = pw3dBevBox(112, 6, 86, 2, M.vermillionDark);
    deckTrim.position.y = 186; g.add(deckTrim);
    /* 欄干: 上桟＋子柱（InstancedMeshで1ドロー）＋下の幕 */
    var topRail = pw3dBevBox(104, 6, 6, 2, M.vermillion);
    topRail.position.set(0, 228, 37); g.add(topRail);
    [-1, 1].forEach(function (a) {
      var sideRail = pw3dBevBox(6, 6, 76, 2, M.vermillion);
      sideRail.position.set(a * 50, 228, 0); g.add(sideRail);
    });
    var balGeo = new THREE.CylinderGeometry(2.1, 2.5, 28, 8);
    var bals = new THREE.InstancedMesh(balGeo, M.vermillionDark, 26);
    var bm = new THREE.Matrix4(), bi = 0;
    for (var bx2 = -48; bx2 <= 48 && bi < 14; bx2 += 8) { bm.makeTranslation(bx2, 213, 37); bals.setMatrixAt(bi++, bm); }
    [-50, 50].forEach(function (sx2) {
      for (var bz = -30; bz <= 30 && bi < 26; bz += 12) { bm.makeTranslation(sx2, 213, bz); bals.setMatrixAt(bi++, bm); }
    });
    bals.count = bi;
    g.add(bals);
    [-32, 0, 32].forEach(function (nx, ni2) {
      var noren = new THREE.Mesh(new THREE.PlaneGeometry(31, 40), ni2 === 1 ? M.bannerB : M.banner);
      noren.position.set(nx, 164, 40);
      noren.rotation.x = 0.05;
      g.add(noren);
    });
    /* 櫓の上の小太鼓（革面・鋲輪・台） */
    var mini = new THREE.Group();
    var miniBody = new THREE.Mesh(new THREE.CylinderGeometry(25, 25, 17, 28), M.drumBody);
    miniBody.rotation.x = Math.PI / 2;
    mini.add(miniBody);
    var miniSkinGeo = new THREE.SphereGeometry(21.5, 24, 16);
    miniSkinGeo.rotateX(Math.PI / 2); /* 球の極を正面へ＝革の放射陰影が中心に来る */
    var miniSkin = new THREE.Mesh(miniSkinGeo, M.skin);
    miniSkin.scale.z = 0.22; miniSkin.position.z = 8;
    mini.add(miniSkin);
    var miniRim = new THREE.Mesh(new THREE.TorusGeometry(22.6, 2.6, 9, 32), M.rim);
    miniRim.position.z = 9;
    mini.add(miniRim);
    [-1, 1].forEach(function (a) {
      var mleg = pw3dBevBox(5, 26, 5, 1.4, M.woodDark);
      mleg.position.set(a * 14, -30, 0);
      mleg.rotation.z = a * 0.4;
      mini.add(mleg);
    });
    mini.position.set(0, 232, 2);
    g.add(mini);
    [-1, 1].forEach(function (a) {
      [-1, 1].forEach(function (b) {
        var post2 = pw3dBevBox(8, 74, 8, 2, M.woodDark);
        post2.position.set(a * 46, 234, b * 32); g.add(post2);
      });
    });
    /* 屋根: 軒板＋瓦の四角錐＋棟飾り */
    var eave = pw3dBevBox(126, 8, 100, 3, M.woodDark);
    eave.position.y = 270; g.add(eave);
    var roof = new THREE.Mesh(new THREE.ConeGeometry(92, 50, 4), M.roof);
    roof.position.y = 298; roof.rotation.y = Math.PI / 4; roof.scale.z = 0.74;
    g.add(roof);
    var ridge = pw3dBevBox(30, 7, 10, 2.5, M.roof);
    ridge.position.y = 324; g.add(ridge);
    var finial = new THREE.Mesh(new THREE.SphereGeometry(6.5, 14, 10), M.gold);
    finial.position.y = 333; g.add(finial);
    [-1, 1].forEach(function (a) { /* 軒先の反りと金具（屋根の四隅） */
      [-1, 1].forEach(function (b) {
        var corner = new THREE.Mesh(new THREE.ConeGeometry(5.5, 16, 8), M.roof);
        corner.position.set(a * 58, 278, b * 44);
        corner.rotation.z = -a * 0.5; corner.rotation.x = b * 0.5;
        g.add(corner);
        var cornerCap = new THREE.Mesh(new THREE.SphereGeometry(3.2, 10, 8), M.gold);
        cornerCap.position.set(a * 62, 284, b * 47);
        g.add(cornerCap);
      });
    });
    [-1, 1].forEach(function (a) {
      var lan = pw3dMakeLantern(12.5, a < 0 ? M.lanternA : M.lanternB);
      lan.position.set(a * 50, 158, 34);
      g.add(lan);
      pw3d.lanterns.push({ m: lan, x: lan.position.x, y: lan.position.y, ph: Math.random() * 6.28, local: true });
    });
    var centerLan = pw3dMakeLantern(10.5, M.lanternA);
    centerLan.position.set(0, 250, 34);
    g.add(centerLan);
    pw3d.lanterns.push({ m: centerLan, x: 0, y: 250, ph: 2.1, local: true });
    pw3dBlob(g, 0, 1.4, 0, 78, 46, true);
    root.add(g);
    return g;
  }
  var towerS = clamp(deps.CH / 560, 0.7, 1.25);
  tower(deps.CW * 0.045, -250, towerS);
  tower(deps.CW * 0.985, -290, towerS * 0.92);
  /* 提灯の列（手前上部から奥の門へ、たわんだ紐） */
  function lanternString(sx0, sy0, z0, sx1, sy1, z1, n) {
    var a = new THREE.Vector3(pw3dX(sx0, z0), pw3dY(sy0, z0), z0);
    var b = new THREE.Vector3(pw3dX(sx1, z1), pw3dY(sy1, z1), z1);
    var mid = a.clone().add(b).multiplyScalar(0.5); mid.y -= 46;
    var curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    var rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 1.35, 6), M.rope);
    root.add(rope);
    for (var i = 1; i < n; i++) {
      var p = curve.getPoint(i / n);
      var r = 12.5;
      var lan = pw3dMakeLantern(r, i % 2 ? M.lanternA : M.lanternB);
      lan.position.set(p.x, p.y - r * 1.62 - 3, p.z);
      root.add(lan);
      var cord = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 9, 6), M.rope);
      cord.position.set(p.x, p.y - 3.5, p.z);
      root.add(cord);
      pw3d.lanterns.push({ m: lan, x: lan.position.x, y: lan.position.y, ph: i * 1.37, local: false });
    }
  }
  if (lg.y-lg.h/2>64) {
    lanternString(-10, 0, -50, deps.CW * .39, 9, -600, 7);
    lanternString(deps.CW+10, 0, -50, deps.CW * .61, 9, -600, 7);
  }
  /* 踊り子（立体のちび人形。拍で跳ねる） */
  // 衣装の読み出しと立体の組み立てはステージ再構築時だけ行う。
  var suit = deps.loadMascot().wear || {}, skin = deps.mascotSkin();
  M.fur.color.set(skin.fur);
  M.ear.color.set(skin.ear);
  M.catEyes.color.set(skin.eye);
  M.catCoat.color.set(suit.body === 'tux' ? 0x21202e : suit.body === 'sailor' ? 0x243585 : 0x255cdb);
  var dancerFrac = wide ? [.26,.74,.15,.85,.36,.64] : [.095,.905,.15,.85,.215,.785];
  dancerFrac.forEach(function (fr, i) {
    var z = (wide ? -86 : -60) - Math.floor(i/2)*70;
    var g = new THREE.Group();
    var happi = suit.body ? M.catCoat : M.fur;
    function accessory(geometry,material,x,y,z) {
      var part = new THREE.Mesh(geometry,material);
      part.position.set(x,y,z); g.add(part); return part;
    }
    /* 法被: 青海波の布＋裾の広がり＋白襟＋帯と結び目 */
    var body = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 16.5, 36, 18), happi);
    body.position.y = 35; g.add(body);
    var skirt2 = new THREE.Mesh(new THREE.CylinderGeometry(16.5, 20, 13, 18, 1, true), happi);
    skirt2.position.y = 15; g.add(skirt2);
    [-1, 1].forEach(function (s) {
      var collar = pw3dBevBox(4.6, 21, 2, 1, M.whiteCloth);
      collar.position.set(s * 4.6, 46, 12.2);
      collar.rotation.z = -s * 0.42;
      g.add(collar);
    });
    var sash = new THREE.Mesh(new THREE.CylinderGeometry(15.2, 16.2, 7.5, 18), M.sash);
    sash.position.y = 30; g.add(sash);
    var knot2 = pw3dBevBox(10, 7, 5, 2, M.sash);
    knot2.position.set(13, 31, -6); knot2.rotation.y = 0.5;
    g.add(knot2);
    /* 招き猫の踊り子。耳と内耳、頬、口元は独立した曲面。 */
    var head=new THREE.Mesh(new THREE.SphereGeometry(18.6,22,16), M.fur);
    head.scale.y=.88; head.position.y=67; g.add(head);
    [-1,1].forEach(function(side){
      var ear=new THREE.Mesh(new THREE.ConeGeometry(8.6,18,14), M.fur);
      ear.position.set(side*12,80,0); ear.rotation.z=-side*.28;
      g.add(ear);
      var inner=new THREE.Mesh(new THREE.ConeGeometry(5.1,11,10), M.ear);
      inner.position.set(side*12.7,81,4.5); inner.scale.z=.5;
      inner.rotation.z=ear.rotation.z; g.add(inner);
    });
    if (suit.hat === 'cap') {
      accessory(new THREE.SphereGeometry(17.8,20,10,0,Math.PI*2,0,Math.PI/2),M.catRed,0,74,0);
      accessory(new THREE.SphereGeometry(14,16,8),M.catRed,0,74,12).scale.set(1,.12,.8);
    } else if (suit.hat === 'hachimaki') {
      accessory(new THREE.TorusGeometry(15.3,2.6,8,24),M.whiteCloth,0,75,0).rotation.x=Math.PI/2-.07;
      accessory(new THREE.SphereGeometry(2.6,8,6),M.catRed,0,74,17.8);
    } else if (suit.hat === 'crown') {
      accessory(new THREE.CylinderGeometry(10,9,6,14),M.gold,0,83,4);
      for (var ci=-1;ci<=1;ci++) {
        accessory(new THREE.ConeGeometry(4,9,8),M.gold,ci*7,89,6);
        accessory(new THREE.SphereGeometry(1.5,8,5),M.catRed,ci*7,85,12);
      }
    }
    if (suit.acc === 'scarf' || suit.acc === 'bell') {
      accessory(new THREE.TorusGeometry(13,suit.acc==='scarf'?3.8:1.8,8,20),M.catRed,0,52,0).rotation.x=Math.PI/2;
      if (suit.acc==='bell') accessory(new THREE.SphereGeometry(4,12,8),M.gold,0,48,15);
      else accessory(new THREE.BoxGeometry(6,13,3),M.catRed,8,46,13).rotation.z=.33;
    } else if (suit.acc === 'glasses') {
      accessory(new THREE.BoxGeometry(12,2,2),M.face,0,67,18.5);
    }
    if (suit.body === 'tux' || suit.body === 'sailor') {
      for (var side of [-1,1])
        accessory(new THREE.ConeGeometry(3.7,6,8),M.catRed,side*3,45,14).rotation.z=side*Math.PI*.5;
    }
    /* 法被の胸紋（白丸＋点。文字なし） */
    var crest = new THREE.Mesh(new THREE.CircleGeometry(4.6, 20), M.whiteCloth);
    crest.position.set(0, 44, 13.4);
    g.add(crest);
    var crestDot = new THREE.Mesh(new THREE.CircleGeometry(1.9, 14), happi);
    crestDot.position.set(0, 44, 13.6);
    g.add(crestDot);
    crest.visible = crestDot.visible = suit.body === 'happi';
    [-1, 1].forEach(function (s) {
      if (suit.acc==='glasses') accessory(new THREE.BoxGeometry(12,8,2),M.face,s*7.5,67,18.6).rotation.y=s*.24;
      var eye=new THREE.Mesh(new THREE.SphereGeometry(2.35,10,8),M.catEyes);
      eye.position.set(s*7,67,17.3); eye.scale.set(.9,1.27,.6); g.add(eye);
      var glint=new THREE.Mesh(new THREE.SphereGeometry(.88,7,5),M.whiteCloth);
      glint.position.set(s*7-.6,68,18.6); g.add(glint);
      var cheek=new THREE.Mesh(new THREE.SphereGeometry(3.3,10,8),M.cheek);
      cheek.position.set(s*10.8,62.7,14.6);
      cheek.rotation.y=s*.6; cheek.scale.set(1,.55,.36); g.add(cheek);
      var mouth=new THREE.Mesh(new THREE.TorusGeometry(2, .7, 6, 10,Math.PI),M.catEyes);
      mouth.position.set(s*2,63.4,18.5); mouth.rotation.z=Math.PI; g.add(mouth);
    });
    var nose=new THREE.Mesh(new THREE.SphereGeometry(1.65,8,6),M.ear);
    nose.position.set(0,64.3,18.6); g.add(nose);
    var arms=[];
    [-1, 1].forEach(function (s) {
      /* 肩を軸に、鳴子ごと腕を左右交互に振る */
      var shoulder=new THREE.Group();
      shoulder.position.set(s*12,46,0); g.add(shoulder); arms.push(shoulder);
      function raise(part){part.position.sub(shoulder.position); shoulder.add(part);}
      var sleeve = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 8.6, 24, 12, 1, true), happi);
      sleeve.position.set(s * 17.5, 54, 0);
      sleeve.rotation.z = s * 2.42;
      raise(sleeve);
      var arm = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 17, 10), M.fur);
      arm.position.set(s * 26.5, 66, 0);
      arm.rotation.z = s * 2.55;
      raise(arm);
      var hand = new THREE.Mesh(new THREE.SphereGeometry(4.1, 12, 9), M.fur);
      hand.position.set(s * 31, 73.5, 0);
      raise(hand);
      var naruko = pw3dBevBox(11, 4.2, 7.5, 1.6, M.wood);
      naruko.position.set(s * 33.5, 77, 1);
      naruko.rotation.z = s * 0.7;
      raise(naruko);
      /* 脚: 股引＋足袋 */
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 4.2, 19, 10), i % 2 ? M.happiA : M.woodDark);
      leg.position.set(s * 7, 9, 0);
      leg.rotation.z = s * 0.20;
      g.add(leg);
      var tabi = pw3dBevBox(7.5, 4.4, 13, 1.8, M.whiteCloth);
      tabi.position.set(s * 9.2, 2.2, 3.4);
      g.add(tabi);
    });
    var ds = wide ? Math.min(deps.CH*.0037,deps.CW*.00135) : Math.min(deps.CH*.00154,deps.CW*.0025);
    g.scale.setScalar(ds);
    g.position.set(pw3dX(deps.CW * fr, z), floorY, z);
    root.add(g);
    var dBlob = pw3dBlob(root, g.position.x, floorY + 1.1, z, 30 * ds, 13 * ds, true);
    pw3d.dancers.push({ g: g, y: floorY, ph: i * 0.9, arms: arms, ds: ds, blob: dBlob });
  });
  /* 大太鼓（長胴太鼓：胴・革面・鋲・台座・撥。面に文字なし） */
  var bd = bigDrumGeom();
  var dz = -46, dk = (PW3D_D - dz) / PW3D_D, R = bd.R * dk;
  var drum = new THREE.Group();
  drum.position.set(pw3dX(bd.x, dz), pw3dY(bd.y, dz), dz);
  var depth = R * 0.62;
  /* 胴: 中央が膨らむ樽型プロファイル（Lathe）＋朱漆の木目 */
  var profile = [];
  [[0.90, -0.50], [0.955, -0.44], [0.99, -0.26], [1.0, 0], [0.99, 0.26], [0.965, 0.42], [0.945, 0.50]]
    .forEach(function (pt) { profile.push(new THREE.Vector2(R * pt[0], depth * pt[1])); });
  var body2 = new THREE.Mesh(new THREE.LatheGeometry(profile, 56), M.drumBody);
  body2.rotation.x = Math.PI / 2;
  drum.add(body2);
  /* 前面の革の巻き込み環（胴と革面の境を締める） */
  var wrap = new THREE.Mesh(new THREE.RingGeometry(R * 0.855, R * 0.955, 56), M.rim);
  wrap.position.z = depth / 2 + 0.6;
  drum.add(wrap);
  [-0.34, 0.02, 0.36].forEach(function (fz, hi2) {
    var hoop = new THREE.Mesh(new THREE.TorusGeometry(R * (hi2 === 1 ? 1.002 : 0.982), R * 0.020, 9, 64),
      hi2 === 1 ? M.rope : M.woodDark);
    hoop.position.z = depth * fz;
    drum.add(hoop);
  });
  /* 側面の金具（環付き座金。左右のシルエットで効く） */
  [-1, 1].forEach(function (s) {
    var plate = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.085, R * 0.085, R * 0.022, 20), M.gold);
    plate.rotation.z = Math.PI / 2;
    plate.position.set(s * R * 0.995, R * 0.10, 0);
    drum.add(plate);
    var handle = new THREE.Mesh(new THREE.TorusGeometry(R * 0.075, R * 0.016, 8, 22), M.stud);
    handle.rotation.y = Math.PI / 2;
    handle.position.set(s * R * 1.03, R * 0.02, 0);
    drum.add(handle);
  });
  // A single tensioned surface. The membrane stays pinned at its outer
  // radius as the centre deflects. The leather map runs from pole to edge.
  const n=128,steps=16,xyz=[0,0,1],uv=[.5,1],ix=[];
  for(let j=1;j<=steps;j++){
    const r=1-(1-j/steps)**1.52;
    const base=xyz.length/3;
    for(let i=0;i<=n;i++){
      const a=2*Math.PI*i/n;
      const pin=Math.cos(32*(a-.098));
      const tension=1-r*r;
      const tuck=Math.pow(r,8)*(.025*pin-.014*Math.sin(11*a+.25));
      const rise=.83*tension+.17*Math.sqrt(tension)+tuck*(1-Math.pow(r,32));
      xyz.push(.885*R*r*Math.cos(a),.885*R*r*Math.sin(a),rise);
      uv.push(i/n,1-.5*r);
      if(i<n){
        const b=base+i,c=b-n-1;
        if(j===1)ix.push(0,b,b+1);
        else ix.push(c,b,b+1,c,b+1,c+1);
      }
    }
  }
  const skinGeo=new THREE.BufferGeometry();
  skinGeo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  skinGeo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  skinGeo.setIndex(ix);skinGeo.computeVertexNormals();
  const normals=skinGeo.attributes.normal;
  for(let i=1;i<normals.count;i+=n+1){
    const v=new THREE.Vector3().fromBufferAttribute(normals,i)
      .add(new THREE.Vector3().fromBufferAttribute(normals,i+n)).normalize();
    for(const k of [i,i+n])normals.setXYZ(k,v.x,v.y,v.z);
  }
  var skin = new THREE.Mesh(skinGeo, M.skin);
  skin.scale.z=R*.111;
  skin.position.z=depth/2+R*.011;
  drum.add(skin);
  /* 革の巻き込みの溝（縁の二重リングで面と胴の境を締める） */
  [0.898, 0.862].forEach(function (fr) {
    var groove = new THREE.Mesh(new THREE.TorusGeometry(R * fr, R * 0.011, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0x5e3c1c, transparent: true, opacity: 0.38, depthWrite: false }));
    groove.position.z = depth / 2 + R * 0.052;
    drum.add(groove);
  });
  var skinShade = new THREE.Mesh(new THREE.TorusGeometry(R * 0.862, R * 0.020, 9, 64),
    new THREE.MeshBasicMaterial({ color: 0x6e4c26, transparent: true, opacity: 0.35, depthWrite: false }));
  skinShade.position.z = depth / 2 + R * 0.045;
  drum.add(skinShade);
  var rim2 = new THREE.Mesh(new THREE.TorusGeometry(R * 0.93, R * 0.045, 14, 64), M.rim);
  rim2.position.z = depth / 2;
  drum.add(rim2);
  var ropeRing = new THREE.Mesh(new THREE.TorusGeometry(R * 0.968, R * 0.021, 9, 64), M.rope);
  ropeRing.position.z = depth / 2 - R * 0.015;
  drum.add(ropeRing);
  /* 鋲: 正面の列＋胴側面の列（InstancedMesh 1つ、扁平な鉄鋲） */
  var studGeo = new THREE.SphereGeometry(Math.max(2.6, R * 0.038), 12, 9);
  var studs = new THREE.InstancedMesh(studGeo, M.stud, 60);
  var mtx = new THREE.Matrix4(), sq = new THREE.Quaternion(), sv = new THREE.Vector3(), ss = new THREE.Vector3(1, 1, 0.55);
  for (var sti = 0; sti < 32; sti++) {
    var sa = sti / 32 * Math.PI * 2 + 0.098;
    sv.set(Math.cos(sa) * R * 0.905, Math.sin(sa) * R * 0.905, depth / 2 + R * 0.032);
    mtx.compose(sv, sq, ss);
    studs.setMatrixAt(sti, mtx);
  }
  for (var sti2 = 0; sti2 < 28; sti2++) {
    var sa2 = sti2 / 28 * Math.PI * 2 + 0.21;
    sv.set(Math.cos(sa2) * R * 0.972, Math.sin(sa2) * R * 0.972, depth / 2 - R * 0.075);
    mtx.compose(sv, sq, ss);
    studs.setMatrixAt(32 + sti2, mtx);
  }
  drum.add(studs);
  /* 台座: 前後2組のX脚＋貫＋奥行きのある足＋胴受けの楔（面取り付き） */
  var standK = (deps.CH >= deps.CW) ? 1 : 0.45;
  var standBottom = -R * (1 + 0.40 * standK);
  [-depth * 0.30, depth * 0.16].forEach(function (lz, li2) {
    [-1, 1].forEach(function (s) {
      var leg = pw3dBevBox(R * 0.125, R * 1.05 * standK + R * 0.34, R * 0.125, R * 0.028, li2 ? M.woodDark : M.wood);
      leg.position.set(s * R * 0.60, -R * (0.78 + 0.18 * standK), lz);
      leg.rotation.z = s * 0.42;
      drum.add(leg);
    });
    var cross2 = pw3dBevBox(R * 1.52, R * 0.085, R * 0.10, R * 0.024, M.wood);
    cross2.position.set(0, -R * (1 + 0.13 * standK), lz);
    drum.add(cross2);
    [-1, 1].forEach(function (s) { /* 貫の楔 */
      var wedge = pw3dBevBox(R * 0.07, R * 0.14, R * 0.13, R * 0.02, M.vermillionDark);
      wedge.position.set(s * R * 0.72, -R * (1 + 0.13 * standK), lz);
      drum.add(wedge);
    });
  });
  [-1, 1].forEach(function (s) {
    var foot = pw3dBevBox(R * 0.20, R * 0.10, depth * 1.05, R * 0.03, M.woodDark);
    foot.position.set(s * R * 0.86, standBottom, -depth * 0.07);
    drum.add(foot);
    var cradle = pw3dBevBox(R * 0.30, R * 0.11, R * 0.16, R * 0.03, M.wood);
    cradle.position.set(s * R * 0.52, -R * 0.86, depth * 0.16);
    cradle.rotation.z = -s * 0.62;
    drum.add(cradle);
    var sideBar = pw3dBevBox(R * 0.08, R * 0.08, depth * 0.72, R * 0.02, M.wood);
    sideBar.position.set(s * R * 0.78, -R * (0.94 + 0.22 * standK), -depth * 0.07);
    drum.add(sideBar);
  });
  pw3dBlob(root, drum.position.x, floorY + 1.3, dz + 6, R * 1.28, R * 0.42, false);
  /* 撥（左右。木目＋握りの巻き＋丸い先端。叩くと振り下ろす） */
  var bachi = [];
  [-1, 1].forEach(function (s) {
    var pivot = new THREE.Group();
    pivot.position.set(s * R * 1.10, -R * 0.42, depth * 0.55);
    var stick = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.021, R * 0.029, R * 0.88, 14), M.bachiV);
    stick.position.y = R * 0.44;
    pivot.add(stick);
    for (var gi2 = 0; gi2 < 4; gi2++) {
      var grip = new THREE.Mesh(new THREE.TorusGeometry(R * 0.030, R * 0.0075, 7, 16), M.rope);
      grip.rotation.x = Math.PI / 2;
      grip.position.y = R * (0.06 + gi2 * 0.045);
      pivot.add(grip);
    }
    var tip = new THREE.Mesh(new THREE.SphereGeometry(R * 0.042, 16, 12), M.bachi);
    tip.scale.y = 1.25;
    tip.position.y = R * 0.89;
    pivot.add(tip);
    pivot.rotation.z = -s * 0.38;
    drum.add(pivot);
    bachi.push({ pivot: pivot, s: s, base: -s * 0.38 });
  });
  /* 叩き波紋（面から広がる輪） */
  for (var wi = 0; wi < 4; wi++) {
    var wmat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    var wave = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 8, 48), wmat);
    wave.position.z = depth / 2 + R * 0.10;
    wave.visible = false;
    drum.add(wave);
    pw3d.waves.push({ m: wave, mat: wmat, R: R });
  }
  root.add(drum);
  pw3d.drum = { g: drum, skin: skin, skinRise: skin.scale.z, bachi: bachi, R: R };
  pw3d.scene.add(root);
  pw3d.builtKey = Math.round(deps.CW) + 'x' + Math.round(deps.CH);
}
var pw3dTmpV = null;
var pw3dPr = 1.75, pw3dFrameEma = 16, pw3dSlowFrames = 0;
function pw3dRender(t, dt, lg, playState, theme, warm) {
  var THREE = pw3d.THREE;
  if (!pw3dTmpV) pw3dTmpV = new THREE.Vector3();
  /* 選曲画面ではステージ自体が隠れているので描かない（負荷ゼロ） */
  if (!deps.wrapEl.classList.contains('ingame')) return;
  var renderT0 = performance.now();
  var key = Math.round(deps.CW) + 'x' + Math.round(deps.CH);
  if (pw3d.holdStage && key === pw3d.builtKey && !warm) return;
  if (key !== pw3d.builtKey) {
    pw3d.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pw3dPr));
    pw3d.renderer.setSize(deps.CW, deps.CH, false);
    pw3d.camera.aspect = deps.CW / deps.CH;
    pw3d.camera.fov = 2 * Math.atan((deps.CH / 2) / PW3D_D) * 180 / Math.PI;
    pw3d.camera.updateProjectionMatrix();
    pw3dBuildLayout();
  }
  var fever = playState === 'fever';
  var themeKey = theme + ':' + playState;
  if (themeKey !== pw3d.themeKey) {
    pw3d.themeKey = themeKey;
    var bg = fever ? 0x2e0f14 : (theme === 'chip' ? 0x11163a : (theme === 'rock' ? 0x1d1016 :
      (theme === 'idol' ? 0x2a1028 : (theme === 'jazz' ? 0x0d1526 : 0x20101c))));
    pw3d.scene.background.setHex(bg);
    pw3d.mats.wall.color.setHex(fever ? 0xffb49a : 0xffffff); /* 遠景テクスチャへの色被せ */
    pw3d.mats.track.color.setHex(fever ? 0xff8a66 : 0xffffff);
    pw3d.mats.judge.color.setHex(fever ? 0xffc93c : 0xffffff);
    pw3d.mats.judge.emissive.setHex(fever ? 0xffc93c : 0xffffff);
    pw3d.lights.back.color.setHex(fever ? 0xff5a2e : 0xe5381a);
    pw3d.lights.back.intensity = fever ? 0.8 : 0.35;
  }
  /* 拍パルス（フロア・レール・提灯が拍で呼吸する） */
  var beatPh = 0;
  if (deps.playing && deps.curData) {
    var stepF = (deps.curSong && deps.curSong.real) ? gridStepAt(deps.curSong, deps.songTime) : (deps.songTime / deps.curData.stepDur);
    beatPh = stepF / 4 - Math.floor(stepF / 4);
  } else beatPh = (t * 1.6) % 1;
  var pulse = Math.pow(1 - beatPh, 2.2);
  /* コンボ段階で舞台の熱量だけ上げる（譜面側の明度・位置は不変）。
     魂ゲージ満タン側＝フィーバーは既存の色替え＋この増幅で示す */
  var heat = fever ? 1 : (deps.combo >= 100 ? 0.75 : (deps.combo >= 50 ? 0.5 : (deps.combo >= 30 ? 0.3 : 0)));
  pw3d.mats.rail.emissiveIntensity = 0.22 + pulse * (0.5 + heat * 0.8);
  pw3d.mats.floor.emissiveIntensity = 0.03 + pulse * (0.08 + heat * 0.14);
  pw3d.mats.lanternA.emissiveIntensity = 0.50 + pulse * (0.34 + heat * 0.42);
  pw3d.mats.lanternB.emissiveIntensity = 0.42 + pulse * (0.30 + heat * 0.38);
  pw3d.lights.warm.intensity = 0.8 + pulse * 0.35 + heat * 0.25;
  /* 提灯の揺れ・踊り子の跳ね（状態で人数が変わる） */
  for (var li = 0; li < pw3d.lanterns.length; li++) {
    var lan = pw3d.lanterns[li];
    lan.m.position.x = lan.x + Math.sin(t * 0.9 + lan.ph) * 2.2;
    lan.m.position.y = lan.y + Math.sin(t * 1.3 + lan.ph * 1.7) * 1.6;
  }
  var dancerN = fever ? 6 : (playState === 'good' ? 4 : 2);
  for (var di = 0; di < pw3d.dancers.length; di++) {
    var dn = pw3d.dancers[di];
    dn.g.visible = di < dancerN;
    if (dn.blob) dn.blob.visible = dn.g.visible;
    if (!dn.g.visible) continue;
    var bob = Math.abs(Math.sin((beatPh + dn.ph * 0.13) * Math.PI));
    dn.g.position.y = dn.y + bob * 8 * dn.ds;
    var swing=Math.sin(beatPh*Math.PI*2+dn.ph);
    dn.arms[0].rotation.z=-.38+.36*swing;
    dn.arms[1].rotation.z=.38+.36*swing;
    dn.g.rotation.z=.065*swing;
    dn.g.rotation.y = Math.sin(t * 1.4 + dn.ph) * 0.28;
  }
  /* 花びら落下 */
  if (pw3d.petals) {
    var pp = pw3d.petals.geometry.attributes.position;
    for (var qi = 0; qi < pp.count; qi++) {
      var py = pp.getY(qi) - pw3d.petalVel[qi] * dt;
      if (py < -deps.CH * 0.62) py = deps.CH * 0.62;
      pp.setY(qi, py);
      pp.setX(qi, pp.getX(qi) + Math.sin(t * 1.2 + qi) * dt * 9);
    }
    pp.needsUpdate = true;
  }
  /* 大太鼓の反応（2Dと同じパルス量。沈み・色替え・撥の振り下ろし・波紋） */
  var pd = pw3d.holdStage ? 0 : deps.drumPulse.don, pk = pw3d.holdStage ? 0 : deps.drumPulse.katsu;
  if (pw3d.drum) {
    var dr = pw3d.drum;
    dr.g.scale.set(1 + pd * 0.028 - pk * 0.008, 1 - pd * 0.034, 1);
    dr.skin.scale.z = dr.skinRise - Math.min(dr.skinRise*.64,pd*3.2);
    pw3d.mats.skin.emissiveIntensity = pd * 0.38;
    pw3d.mats.rim.emissiveIntensity = pk * 0.85;
    dr.bachi.forEach(function (b) {
      b.pivot.rotation.z = b.base + b.s * (pd * 0.55 + pk * 0.34);
    });
    var wNow = performance.now();
    for (var wi = 0; wi < pw3d.waves.length; wi++) {
      var wv = pw3d.waves[wi];
      var src = deps.drumWaves[deps.drumWaves.length - 1 - wi];
      if (pw3d.holdStage || !src || wNow - src.t0 >= 520) { wv.m.visible = false; continue; }
      var wk = (wNow - src.t0) / 520;
      wv.m.visible = true;
      var wr = wv.R * (0.30 + 0.72 * wk);
      wv.m.scale.set(wr, wr, 1);
      wv.mat.color.set(src.don ? 0xe5381a : 0x4bccbe);
      wv.mat.opacity = (1 - wk) * 0.55;
    }
  }
  /* 判定枠（z=0 平面。位置・実寸・入力反応の量は2Dと一致） */
  var jg = pw3d.judge.g;
  jg.visible = !deps.festivalLane;
  jg.position.set(pw3dX(lg.judgeX, 0), pw3dY(lg.y, 0), 0);
  var js = 1 + pd * 0.04 + pk * 0.03;
  jg.scale.set(js, js, 1);
  pw3d.mats.flashDon.opacity = pd * 0.5;
  pw3d.mats.flashKatsu.opacity = pk * 0.9;
  /* ノーツ：毎フレーム曲時刻から位置を再計算（ドリフト防止）。
     出現から判定到達まで2Dと同一の平面配置・実寸31px・無回転。
     判定を過ぎたノーツも2D同様に同じ大きさで左へ抜ける */
  var used = 0;
  if (!deps.festivalLane && !warm && !pw3d.holdStage && (deps.playing || deps.chart.length)) {
    for (var i = 0; i < deps.chart.length && used < pw3d.notes.length; i++) {
      var nt = deps.chart[i];
      if (nt.judged) continue;
      var remain = nt.t - deps.laneTime;
      if (remain < -0.25) continue;
      if (remain > deps.curApproach) break;
      var u = remain / deps.curApproach;
      var slot = pw3d.notes[used++];
      pw3dPath(u, lg, pw3dTmpV, 0);
      slot.g.position.copy(pw3dTmpV);
      slot.g.scale.set(1, 1, 1);
      slot.g.rotation.set(0, 0, 0);
      if (slot.type !== nt.type) {
        slot.type = nt.type;
        slot.disc.material = nt.type === 'don' ? pw3d.mats.noteDon : pw3d.mats.noteKatsu;
      }
      slot.g.visible = true;
    }
  }
  for (var vi = used; vi < pw3d.notes.length; vi++) pw3d.notes[vi].g.visible = false;
  /* ヒット演出：2Dオーバーレイと同じ deps.hitFx を発生源に、衝撃波リングと
     火花を固定プールから出す（判定・時刻には触れない表示専用）。
     リングは最大半径56px・約360msで、後続ノーツを隠さない範囲に抑える */
  // 祭りレーンはCanvasが判定を描く。背面のリングと120個の火花を二重に更新しない。
  var laneEffects = deps.playing && !deps.festivalLane && !pw3d.holdStage;
  var fxNow = performance.now();
  for (var hi = 0; laneEffects && hi < deps.hitFx.length; hi++) {
    var hf = deps.hitFx[hi];
    if (hf.t0 <= pw3d.lastHitT0) continue;
    pw3d.lastHitT0 = hf.t0;
    var donHit = hf.don;
    var hx = pw3dX(hf.x, 0), hy = pw3dY(hf.y, 0);
    for (var rd = 0; rd < 2; rd++) {
      var rg2 = pw3d.rings[pw3d.ringCursor++ % pw3d.rings.length];
      rg2.t0 = hf.t0; rg2.delay = rd * 75; rg2.maxR = rd ? 42 : 56;
      rg2.m.position.set(hx, hy, 5);
      rg2.mat.color.setHex(donHit ? 0xff6a3c : 0x5fe8d8);
      rg2.m.visible = true;
    }
    var sparkN = deps.combo >= 50 ? 20 : 14;
    for (var sn2 = 0; sn2 < sparkN; sn2++) {
      var sIdx = pw3d.sparkCursor++ % pw3d.sparkState.length;
      var st2 = pw3d.sparkState[sIdx];
      var ang = Math.random() * Math.PI * 2;
      var spd = 90 + Math.random() * 190;
      st2.t0 = hf.t0; st2.life = 300 + Math.random() * 140;
      st2.x = hx; st2.y = hy;
      st2.vx = Math.cos(ang) * spd; st2.vy = Math.sin(ang) * spd + 40;
      st2.ang = ang;
      pw3d.sparks.setColorAt(sIdx, new THREE.Color(
        (deps.combo >= 50 && sn2 % 4 === 0) ? 0xffc93c : (donHit ? 0xff7a4d : 0x6ff2e2)));
    }
    if (pw3d.sparks.instanceColor) pw3d.sparks.instanceColor.needsUpdate = true;
  }
  for (var ri2 = 0; ri2 < pw3d.rings.length; ri2++) {
    var rg3 = pw3d.rings[ri2];
    var rk = (fxNow - rg3.t0 - rg3.delay) / 360;
    if (!laneEffects || rk < 0 || rk >= 1) { rg3.m.visible = false; continue; }
    var re = 1 - Math.pow(1 - rk, 2.4);
    var rr = 19 + (rg3.maxR - 19) * re;
    rg3.m.visible = true;
    rg3.m.scale.set(rr, rr, 1);
    rg3.mat.opacity = (1 - rk) * 0.8;
  }
  if (pw3d.sparks) pw3d.sparks.visible = laneEffects;
  if (laneEffects && pw3d.sparks) {
    if (!pw3d._sparkM) { pw3d._sparkM = new THREE.Matrix4(); pw3d._sparkQ = new THREE.Quaternion();
      pw3d._sparkE = new THREE.Euler(); pw3d._sparkV = new THREE.Vector3(); pw3d._sparkS = new THREE.Vector3(); }
    for (var si2 = 0; si2 < pw3d.sparkState.length; si2++) {
      var sp2 = pw3d.sparkState[si2];
      var sk = (fxNow - sp2.t0) / sp2.life;
      if (sk < 0 || sk >= 1) {
        pw3d._sparkM.makeScale(0, 0, 0);
      } else {
        var age = (fxNow - sp2.t0) / 1000;
        var px3 = sp2.x + sp2.vx * age;
        var py3 = sp2.y + sp2.vy * age - 260 * age * age;
        var sc3 = 1 - sk * 0.65;
        pw3d._sparkE.set(0, 0, Math.atan2(sp2.vy - 520 * age, sp2.vx));
        pw3d._sparkQ.setFromEuler(pw3d._sparkE);
        pw3d._sparkV.set(px3, py3, 6);
        pw3d._sparkS.set(sc3, sc3, 1);
        pw3d._sparkM.compose(pw3d._sparkV, pw3d._sparkQ, pw3d._sparkS);
      }
      pw3d.sparks.setMatrixAt(si2, pw3d._sparkM);
    }
    pw3d.sparks.instanceMatrix.needsUpdate = true;
  }
  /* カメラは正面固定（揺れ・傾きなし。z=0 平面が画面pxと一致する） */
  pw3d.camera.position.set(0, 0, PW3D_D);
  pw3d.camera.lookAt(0, 0, 0);
  PWStage.draw(window.THREE, pw3d.renderer, pw3d.scene, pw3d.camera, 'taiko');
  // 解像度変更時の舞台再構築（全ジオメトリ破棄）を廃止。
  // 初回以外はGPU待ちも含むフレーム間隔を使用。音源開始時には負荷を足さない。
  var cost = performance.now() - renderT0;
  if (!warm && pw3d.holdStage) {
    window.PWLive?.keepLayer?.(pw3d.renderer.domElement,true);
    return;
  }
  if (warm) {
    pw3dFrameEma = 16; pw3dSlowFrames = 0;
    if (cost > 480 || PWStage.lowGPU()) pw3d.holdStage = true;
    if (pw3d.holdStage) window.PWLive?.keepLayer?.(pw3d.renderer.domElement,true);
    return;
  }
  var frameMs = Math.max(cost, Math.min(120, (t - (pw3d.lastT || t)) * 1000));
  pw3d.lastT = t;
  pw3dFrameEma += (frameMs - pw3dFrameEma) * .18;
  if (pw3dFrameEma > 31 && ++pw3dSlowFrames >= 6) {
    pw3dSlowFrames = 0;
    if (pw3d.renderer.getPixelRatio() > 1.01) {
      pw3dPr = Math.max(1, pw3d.renderer.getPixelRatio() * .72);
      pw3d.renderer.setPixelRatio(pw3dPr);
    } else if (pw3dFrameEma > 46) {
      // ノーツが残像にならないよう、次の一枚を舞台だけで描く。
      pw3d.holdStage = true;
      pw3dRender(t,0,lg,playState,theme,true);
    }
  } else if (pw3dFrameEma <= 31) pw3dSlowFrames = 0;
}
(function pw3dSetupToggle() {
  document.querySelectorAll('.viewToggleBtn').forEach(function (b) {
    b.addEventListener('click', function () { setPwView(pwView === '3d' ? '2d' : '3d', true); });
  });
  pw3dSyncBtn();
  if (pwView === '3d') pw3dEnsure();
  window.__pwTaiko3d = pw3d;
})();
return { pw3d: pw3d, pwView3D: pwView3D, pw3dRender: pw3dRender, pw3dFail: pw3dFail,
         pw3dEnsure: pw3dEnsure, setPwView: setPwView };
};
