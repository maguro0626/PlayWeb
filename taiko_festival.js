/* 祭り舞台。譜面・得点・入力の状態は持たない。背景と踊り子はサイズ変更時にだけ描き直す。 */
window.TaikoFestival = (function () {
  'use strict';
  const tau = Math.PI * 2, ink = '#1b1015', ivory = '#fff8e5';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const font = "'TaikoDisplay','Hiragino Maru Gothic ProN','Noto Sans JP',sans-serif";
  function finish(c, color, edge, width) {
    if (color) { c.fillStyle = color; c.fill(); }
    if (edge) { c.lineWidth = width; c.strokeStyle = edge; c.stroke(); }
  }
  function oval(c, x, y, r, h, fill, line, width, tilt = 0) {
    c.beginPath(); c.ellipse(x, y, r, h, tilt, 0, tau); finish(c, fill, line, width);
  }
  function path(c, d, fill, line, width) {
    const p = new Path2D(d);
    if (fill) { c.fillStyle = fill; c.fill(p); }
    if (line) { c.lineWidth = width; c.strokeStyle = line; c.stroke(p); }
  }
  function grad(c, y1, y2, ...colors) {
    const g = c.createLinearGradient(0, y1, 0, y2);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function group(c, x, y, s, a, draw) {
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s); draw(c); c.restore();
  }
  function sprite(w, h, scale, paint) {
    const el = document.createElement('canvas');
    el.width = Math.ceil(w * scale); el.height = Math.ceil(h * scale);
    const c = el.getContext('2d');
    c.scale(el.width / w, el.height / h); c.lineJoin = c.lineCap = 'round';
    paint(c);
    return el;
  }
  function label(c, text, x, y, size, color, maxWidth, edge = '#120b11') {
    c.font = '900 ' + size + 'px ' + font;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.strokeStyle = edge; c.lineWidth = Math.max(2.7, size * .21);
    c.strokeText(text, x, y, maxWidth);
    c.fillStyle = color; c.fillText(text, x, y, maxWidth);
  }

  // 和紙の花、松、霞、独楽。輪郭は前景より細く、暖色で統一する。
  function blossom(c, x, y, r, pink) {
    group(c, x, y, r / 20, x * .13, c => {
      const petals = 'M0 -16 C8 -27 20 -17 16 -7 C30 -2 21 13 13 12 C11 24 -4 26 -7 16 C-19 23 -26 7 -16 1 C-26 -9 -13 -22 0 -16Z';
      path(c, petals, pink ? grad(c, -16, 18, '#ff7d94', '#ffc8ad', '#f87a86') : '#fffefa', '#873a36', 1.9);
      for (let i = 0; i < 5; i++) {
        c.rotate(tau / 5);
        path(c, 'M0 0 L7 0', null, '#f4a125', 1);
        oval(c, 7, 0, 2, 2, pink ? '#fff7ba' : '#ffa32a');
      }
    });
  }
  function pine(c, x, y, s) {
    group(c, x, y, s, 0, c => {
      path(c, 'M-38 2 Q-31 15 -20 7 Q-12 17 -6 8 Q10 18 16 8 Q32 16 41 2Z', '#bc7d33', '#682b20', 4);
      const crown = 'M-42 3 C-64 1 -47 -27 -32 -21 Q-24 -39 -15 -29 C-6 -48 16 -38 18 -28 Q33 -32 34 -19 C53 -28 63 4 40 4Z';
      path(c, crown, grad(c, -32, 4, '#00692c', '#008f31', '#165b23'), '#55421c', 2);
      for (let i = -3; i <= 3; i++) {
        const h = 14 - Math.abs(i) * 2;
        oval(c, i * 11, -h, 6, h - 1, i % 2 ? '#62bf18' : '#299c16', null, 0, i * .28);
      }
    });
  }
  function clouds(c, x, y, s, light) {
    group(c, x, y, s, -.17, c => {
      const d = 'M-92 22 C-135 19 -126 -12 -103 -14 Q-102 -38 -68 -36 C-52 -64 -22 -54 -9 -40 C14 -57 38 -52 45 -34 C68 -56 100 -31 91 -16 C134 -23 130 17 105 20 Q105 40 74 36 Q55 54 32 41 C7 62 -4 57 -30 39 Q-61 53 -66 35 Q-89 41 -92 22Z';
      path(c, d, '#bd731a', '#cc992a', 3); c.translate(0, -3);
      path(c, d, light ? grad(c, -56, 54, '#fff7ae', '#fff490', '#fffcca', '#f9e06b') :
        grad(c, -56, 54, '#ee9410', '#ffcf19', '#f6aa09'), '#fffce2', 1.7);
      c.clip(new Path2D(d));
      for (let i = -135; i < 126; i += 14) {
        for (let j = -45; j < 52; j += 16) {
          group(c, i + (j % 32 ? 7 : 0), j, 1, 0, c => {
            path(c, 'M-7 0L0 -4L7 0L0 4Z', null, '#ffffdb61', .9);
          });
        }
      }
    });
  }
  function top(c, x, y, s, angle, red) {
    group(c, x, y, s, angle, c => {
      const string = 'M-41 5 C-135 34 -122 112 7 85 S90 -78 -9 -53 C-107 -30 -99 105 24 66 Q111 35 125 80';
      path(c, string, null, '#763925', 13);
      path(c, string, null, red ? '#cf3f2c' : '#cfad7d', 8);
      path(c, 'M124 75 Q134 70 137 83 Q141 100 129 115 Q111 97 117 82Z', '#a87e54', '#733d2a', 2);
      path(c, 'M-10 29L0 55L10 29Z', red ? '#3c9998' : '#c74935', '#5e3020', 2);
      path(c, 'M-60 -6L-53 17 Q-20 42 0 45 Q20 42 53 17 L60 -6Z', '#216789', '#522b21', 2);
      path(c, 'M-60 -6L-55 14 Q-2 38 55 14 L60 -6Z', red ? '#f24125' : '#58c6c5', '#74281a', 2);
      oval(c, 0, -6, 60, 13, '#fff6d7', '#69442a', 2);
      path(c, 'M-7 -9V-29 Q0 -34 7 -29V-9 Q0 -5 -7 -9Z', red ? '#41889b' : '#c14c34', '#5c3226', 1.8);
    });
  }
  function sparkle(c, x, y, r, color) {
    c.beginPath(); c.moveTo(x, y - r);
    c.quadraticCurveTo(x, y, x + r * .7, y); c.quadraticCurveTo(x, y, x, y + r);
    c.quadraticCurveTo(x, y, x - r * .7, y); c.quadraticCurveTo(x, y, x, y - r);
    finish(c, color);
  }
  function scenery(c, w, h, wide) {
    c.fillStyle = grad(c, 0, h, '#ffcb09', '#fff76a', '#ffe034', '#ffed50', '#ffc414');
    c.fillRect(0, 0, w, h);
    const unit = Math.min(w / 14, h / 11), s = unit / 31;
    c.fillStyle = '#fffbd57a';
    for (let j = 0; j < h / unit; j++)
      for (let i = j % 2; i < w / unit; i += 2) c.fillRect(unit * i, unit * j, unit, unit);
    for (let i = 0; i < w / unit + 5; i += 6) {
      clouds(c, i * unit, 0, s * 1.22, i % 12 === 0);
      clouds(c, i * unit - unit, h, s * 1.12, i % 12 !== 0);
    }
    for (let side = 0; side < 2; side++) {
      c.save();
      if (side) { c.translate(w, 0); c.scale(-1, 1); }
      clouds(c, w * .06, h * .32, s * .78, true);
      pine(c, w * .13, h * .2, s * .9);
      pine(c, w * .32, h * .55, s * 1.12);
      if (wide) top(c, w * .23, h * .24, s * 1.12, -.41, !!side);
      else top(c, w * .16, h * .39, s * .77, -.41, !!side);
      group(c, w * .1, h, s, 0, c => {
        for (let i = -1; i <= 1; i++) {
          const ht = 88 - Math.abs(i) * 21;
          c.fillStyle = i ? '#66b62e' : '#318c2b'; c.fillRect(i * 22, -ht, 17, ht);
          oval(c, i * 22 + 8.5, -ht, 10, 5, '#bbdd57', '#ffe892', 2, -.6);
          c.fillStyle = '#e5ec67'; c.fillRect(i * 22, -ht * .6, 17, 3);
        }
        path(c, 'M8 -54Q-18 -87 -48 -66 Q-34 -45 8 -54 M8 -52 Q33 -99 70 -77 Q67 -60 8 -52', '#298e34', ivory, 1.1);
      });
      for (let k = 0; k < 12; k++) {
        const x = (k * .177 + .03) % .49, y = (k * .273 + .42) % 1;
        blossom(c, w * x, h * y, (12 + k % 4 * 3) * s, (k + side) % 3);
      }
      c.restore();
    }
    for (let i = 1; i <= 124; i++) sparkle(c, (i * 137.3) % w, (i * 91.3) % h, s * (1.5 + i % 6), '#fffdd8');
  }

  // 丸い祭囃子の音符。顔と白縁を別レイヤーで描き、金色の判定にも使う。
  function face(c, color, line = '#170e14', wink = false) {
    oval(c, 0, 0, 33, 33, color);
    for (const sign of [-1, 1]) {
      if (wink) {
        c.beginPath(); c.arc(16 * sign, -2, 6, Math.PI * 1.1, Math.PI * 1.9);
        finish(c, null, line, 4);
      } else oval(c, 16 * sign, -3, 6.3, 7.2, line);
    }
    path(c, 'M-10 9 Q-7 30 3 24 Q9 21 10 9 Q3 11 0 6 Q-4 11 -10 9Z', '#bf2314', line, 2);
    path(c, 'M-6 19Q0 13 6 19Q1 28 -6 19Z', '#ff7250');
    path(c, 'M-14 5Q-9 15 0 6 Q7 15 14 5', null, line, 2.3);
  }
  function head(c, red, wink) {
    oval(c, 0, 1.7, 40, 40, '#16081066');
    oval(c, 0, 0, 39, 39, ivory, ink, 4);
    face(c, red ? '#ff4228' : '#55cbcc', '#110c15', wink);
  }
  function fan(c) {
    path(c, 'M0 1L-42 -14 A44 44 0 0 1 42 -14Z', '#ffca25', ink, 3.5);
    path(c, 'M0 1L-21 -7 A22 22 0 0 1 21 -7Z', ivory, ink, 2);
    for (let i = -3; i <= 3; i++) {
      group(c, 0, 0, 1, i * .37, c => {
        path(c, 'M0 3V-21', null, ink, 1.6);
        if (i % 2) blossom(c, 0, -33, 5.8, true);
      });
    }
    path(c, 'M-41 -14C-65 8 -23 31 -46 47', null, ink, 9);
    path(c, 'M-41 -14C-65 8 -23 31 -46 47', null, '#26b699', 5);
  }
  function dancer(c, kind, up) {
    for (const side of [-1, 1]) {
      const dy = up === (side < 0) ? -6 : 0;
      oval(c, side * 16, 49 + dy, 11, 8, ivory, ink, 3.5, -.23 * side);
      c.save(); c.scale(side, 1);
      const lift = up ? -21 : 6;
      path(c, 'M30 7Q45 27 50 ' + (lift + 5), null, ink, 14);
      path(c, 'M30 7Q45 27 50 ' + (lift + 5), null, ivory, 8);
      if (kind === 0) {
        oval(c, 53, lift, 16, 16, '#fa5289', ink, 3.5);
        for (let i = 0; i < 5; i++) blossom(c, 53 + 10 * Math.sin(i * 1.26), lift + 10 * Math.cos(i * 1.26), 8, true);
        blossom(c, 53, lift, 9, true);
      } else if (kind === 1 && side < 0) group(c, 49, lift + 5, .85, .72, fan);
      else oval(c, 46, lift + 3, 9, 11, ivory, ink, 3);
      c.restore();
    }
    if (kind === 2) path(c, 'M-48 7L-71 44 Q0 56 71 44 L47 7Z', '#ff9fbb', ink, 4);
    head(c, true, up);
    if (kind === 2) {
      path(c, 'M-37 13Q-55 19 -59 4L-36 -30 Q0 -61 36 -30 L59 4 Q55 19 37 13 L28 -16 Q0 -41 -28 -16Z', '#ff9dbb', ink, 3.5);
      blossom(c, 40, -18, 11, false);
    }
  }
  function leader(c) {
    c.translate(90, 57); c.rotate(-.18);
    for (const sign of [-1, 1]) {
      oval(c, sign * 36 - 4, 45, 14, 10, ivory, ink, 3);
    }
    path(c, 'M-48 -35L24 -45L33 37L-29 50 C-94 60 -96 -25 -48 -35Z', '#61c7c6', ink, 3.6);
    path(c, 'M-64 -22 Q-83 34 -30 48', null, ivory, 4);
    path(c, 'M-28 -7 Q-34 -22 -39 -32 M50 9 L63 21', null, ink, 19);
    path(c, 'M-28 -7 Q-34 -22 -39 -32 M50 9 L63 21', null, ivory, 12);
    oval(c, -40, -35, 14, 13, ivory, ink, 3); oval(c, 63, 21, 12, 12, ivory, ink, 3);
    group(c, 22, -3, 1.1, .22, c => head(c, true));
    path(c, 'M-12 -37 L24 -52 L51 -39 Q23 -45 -12 -29Z', '#264671', ink, 2);
    oval(c, 22, -45, 6, 6, ivory);
  }
  // 32本の光条と二重の星。中心と外輪は別の速度で散る。
  function chrysanthemum(c) {
    const glow = c.createRadialGradient(0, 0, 16, 0, 0, 98);
    glow.addColorStop(0, '#fff021'); glow.addColorStop(.52, '#ffaf00ba'); glow.addColorStop(1, '#ff480000');
    oval(c, 0, 0, 98, 98, glow);
    oval(c, 0, 0, 80, 80, null, '#ff843b', 1.6);
    const ray = grad(c, -79, -27, '#ff8120', '#fffe62', '#fff9bf', '#ffe72c');
    for (let i = 0; i < 32; i++) {
      c.rotate(tau / 32);
      path(c, 'M-1 -30L-4 -70Q0 -84 4 -70L1 -30Z', ray, '#ffb110', 1.4);
      oval(c, 0, -81, 5, 5, i % 2 ? '#ff6432' : '#ff9b23');
      oval(c, -1, -82, 2.5, 2.5, '#fffbb0');
    }
    oval(c, 0, 0, 36, 36, '#ffc200', '#ffff8b', 3);
    face(c, '#ffea1e', '#ed8006', true);
  }
  function scorePlate(c, w, h) {
    c.fillStyle = grad(c, 0, h, '#cd2011', '#ff5437', '#ffb284');
    c.fillRect(0, 0, w, h);
    const u = h / 4.5;
    for (let j = 0; j < 6; j++) {
      for (let i = 0; i <= w / u; i++) {
        const x = i * u + (j % 2 ? 0 : u * .5), y = j * u;
        for (let k = 1; k <= 3; k++) oval(c, x, y, u * .15 * k, u * .15 * k, null, '#901b2038', u * .05);
      }
    }
    pine(c, w * .27, h * .41, Math.min(w * .0031, h * .006));
    blossom(c, w * .1, h * .37, h * .091, true);
    c.fillStyle = '#521722a8'; c.fillRect(0, h * .71, w, h * .29);
    const r = Math.min(w * .18, h * .365);
    oval(c, w * .77, h * .51, r, r, '#933620', ink, 3);
    oval(c, w * .77, h * .45, r, r * .91, grad(c, 0, h, '#bffff7', '#25babc', '#952f1d'), ink, 2);
    c.fillStyle = ink; c.fillRect(w - 4, 0, 4, h);
  }
  let cache;
  function assets(w, h, scale, band) {
    if (cache && w === cache.w && h === cache.h && scale === cache.scale && band.h === cache.bandH && band.panel === cache.panel) return cache;
    const panel = band.panel;
    const plate = panel && sprite(panel, band.h, scale, c => scorePlate(c, panel, band.h));
    const dancers = Array.from({length: 6}, (_, i) => sprite(166, 130, 1.8, c => {
      c.translate(83, 65); dancer(c, i >> 1, i % 2 === 0);
    }));
    // 顔の外周は半径39＋線幅4の半分。余白を含めず描画直径に合わせる。
    const notes = [false, true].map(red => sprite(82, 82, 2, c => {
      c.translate(41, 41); head(c, red, false);
    }));
    const flower = sprite(200, 200, 1.8, c => { c.translate(100, 100); chrysanthemum(c); });
    const crowns = [crown('#52f7ff'), crown('#ff7d29')];
    const fireworks = [crown('#00faff', '#1250d6'), crown('#ffea52', '#f31a52')];
    cache = { w, h, scale, crowns, fireworks, panel, bandH: band.h, bg:null, plate, dancers, notes, flower };
    return cache;
  }
  function stage(c, state) {
    const {w, h, lg, dpr, drum, beat, combo, now, use3d} = state;
    const a = assets(w, h, dpr, lg);
    const floor = lg.top + lg.h, ground = h - floor;
    const jump = reduced.matches ? 0 : Math.abs(Math.sin(beat * Math.PI));
    const flag = document.getElementById('festivalDrummer');
    if (!flag.width || !flag.dataset.ready) {
      flag.width = 360; flag.height = 230;
      const fc = flag.getContext('2d'); fc.scale(2, 2); fc.lineJoin = 'round'; leader(fc);
      flag.dataset.ready = 'true';
    }
    flag.style.transform = 'translateY(' + (-jump * 4).toFixed(1) + '%) rotate(' + (jump * 3).toFixed(1) + 'deg)';
    if (!lg.panel) {
      const count = document.getElementById('festivalCombo');
      if (count.textContent !== String(combo)) count.textContent = combo;
    }
    if (use3d) return;
    if (!a.bg) a.bg = sprite(w, ground, dpr, layer => scenery(layer, w, ground, !!lg.panel));
    c.drawImage(a.bg, 0, floor, w, ground);
    if (!reduced.matches) for (let i = 0; i < 18; i++) {
      const size = Math.max(0, Math.sin(i * 6.1 + now * .003)) * 6;
      sparkle(c, w * (i * .19 % 1), floor + ground * (i * .61 % 1), size, '#fff');
    }
    if (state.parade) {
      const n = lg.panel ? 5 : 3;
      const size = Math.min(ground * .42, w * .65 / n);
      const rows = lg.panel ? 1 : Math.max(1, Math.min(3, Math.floor(ground / (size * 1.7))));
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < n; i++) {
          const x = w * (i + .5) / n, y = floor + ground * (j + .70) / rows;
          const kind = i === (n - 1) / 2 ? 2 : (i + j) % 2;
          dance(c, a, x, y, size, kind, beat, i, jump);
        }
      }
      return;
    }
    const gap = drum.y - drum.R - floor, tall = !lg.panel && gap > 54;
    const available = (w / 2 - drum.R) * .5;
    const size = tall ? Math.min(gap * .69, w * .2) : Math.min(ground * .39, available * .65);
    for (let i = 0; i < (tall ? 3 : 4); i++) {
      const x = tall ? w * (i + .5) / 3 : (i < 2 ? available * (i + .5) : w - available * (i - 1.5));
      const y = tall ? floor + gap * .54 : floor + ground * .708;
      const kind = tall ? (i === 1 ? 2 : 0) : i % 2;
      dance(c, a, x, y, size, kind, beat, i, jump);
    }
  }
  function dance(c, a, x, y, size, kind, beat, i, jump) {
      const frame = !reduced.matches && (Math.floor(beat * 2) + i) % 2 ? 1 : 0;
      oval(c, x, y + size * .505, size * .48, size * .083, '#56251466');
      c.save();
      c.translate(x, y - jump * size * .115);
      if (i >= 2) c.scale(-1, 1);
      c.rotate((jump - .5) * .19 * (i % 2 ? 1 : -1));
      c.drawImage(a.dancers[kind * 2 + frame], -size * .83, -size * .65, size * 1.66, size * 1.30);
      c.restore();
  }
  // 外輪の火の粉。光跡と先端の星をあらかじめ焼き、広がりと回転だけを毎フレーム変える。
  function crown(color, contrast) {
    return sprite(224, 224, 1.6, c => {
      c.translate(112, 112);
      // 市松の明るい背景には朱・藍の縁と光の芯を加える。
      if (contrast) {
        const glow = c.createRadialGradient(0, 0, 0, 0, 0, 108);
        glow.addColorStop(0, '#fffce4');
        glow.addColorStop(.22, color + 'cc');
        glow.addColorStop(.61, contrast + '6e');
        glow.addColorStop(1, contrast + '00');
        oval(c, 0, 0, 108, 108, glow);
        sparkle(c, 0, 0, 42, '#fffce8');
      }
      const tail = grad(c, -102, -54, '#ffffd9', color, '#ff982100');
      for (let j = 0; j < 36; ++j) {
        c.rotate(tau / 36);
        const d = 101 - j % 3 * 9;
        if (contrast) {
          path(c, 'M0 -26L-3 -' + d + 'L3 -' + d + 'Z', contrast);
          oval(c, 0, -d, 5, 5, contrast);
        }
        path(c, 'M0 -54L-1.8 -' + d + 'L1.8 -' + d + 'Z', tail);
        oval(c, 0, -d, 3.2, 3.2, color);
        oval(c, 0, -d, 1.55, 1.55, '#fffef1');
        if (j % 3 === 0) sparkle(c, 0, -d, 9, '#fffde1');
      }
    });
  }
  function flare(c, img, x, y, size, turn, alpha) {
    if (alpha <= 0) return;
    c.save(); c.translate(x, y); c.rotate(turn);
    c.globalAlpha = Math.min(1, alpha);
    c.drawImage(img, -size, -size, size * 2, size * 2);
    c.restore();
  }
  function burst(c, age, state, good) {
    const {lg, radius, fxScale} = state;
    const x = lg.judgeX, y = lg.y;
    if (reduced.matches || !good) {
      const p = Math.min(1, age / 370), ring = radius * (reduced.matches ? 1.15 : 1 + p);
      c.save(); c.globalAlpha = 1 - p;
      oval(c, x, y, ring, ring, good ? '#ffcf45bb' : '#ffffff36', good ? '#fff776' : '#f8ffff', 3);
      c.restore();
      return;
    }
    // 芯は判定枠に残し、外輪だけを遅れて大きく散らす。ノーツはこの後に描画。
    const p = Math.min(1, age / 560), r = lg.h * .495;
    const bloom = 1 - (1 - Math.min(1, age / 130)) ** 3;
    const outer = Math.max(0, (age - 48) / 512);
    const alpha = Math.min(1, (1 - p) * 2.1);
    const don = state.hits[state.hits.length - 1].don;
    c.save();
    // 左のスコアとコンボに光がかからないようにする。
    c.beginPath(); c.rect(lg.panel, 0, state.w - lg.panel, lg.top + lg.h + 3); c.clip();
    flare(c, cache.crowns[+don], x, y, r * (.81 + 1.22 * Math.sqrt(outer)), .08 + outer * .31, alpha);
    flare(c, cache.flower, x, y, r * (.52 + bloom * .63 + p * .12), 0, alpha);
    c.globalAlpha = alpha;
    const n = 28 * fxScale;
    for (let i = 0; i < n; i++) {
      const a = tau * i / n + .14, reach = r * (.79 + Math.sqrt(p) * (.8 + .23 * (i % 5)));
      const sx = x + Math.cos(a) * reach, sy = y + Math.sin(a) * reach + p * p * r * .48;
      const size = r * (.06 + (i % 3) * .045) * (.8 + .2 * Math.sin(i + p * 17));
      sparkle(c, sx, sy, size * 1.6, i % 2 ? '#ff9a23' : don ? '#ff6555' : '#38eaff');
      sparkle(c, sx, sy, size, '#fffbd0');
    }
    c.restore();
  }

  function flight(c, upper, f, state) {
    const age = (state.now - f.t0) / 500;
    const {judgeX:x, y, top} = state.lg;
    const color = f.don ? '#ff6b34' : '#1be0ff';
    if (age < 1) {
      // 光の尾は譜面より後ろ。打った瞬間の中心から魂の位置へ向かう。
      const count = f.good ? 10 * state.fxScale : 0;
      for (let i = count; i >= 0; i--) {
        const t0 = age - i * .012;
        if (t0 < 0) continue;
        const t = 1 - (1 - t0) ** 2;
        const xx = x + 2 * (f.cx - x) * t * (1 - t) + (f.x1 - x) * t * t;
        const yy = y * (1 - t) ** 2 + 2 * (1 - t) * t * (top - state.radius) + t * t * f.y1;
        const r = state.radius * (1 - age * .56);
        const opacity = Math.min(1, (1 - age) * 5);
        for (const surface of [c, upper]) {
          if (i) {
            const k = 1 - i / (count + 1);
            surface.globalAlpha = opacity * k * .82;
            oval(surface, xx, yy, r * k, r * k, i % 3 ? '#ffe241' : color);
            sparkle(surface, xx, yy + (i % 2 ? 1 : -1) * r * 1.15, 6 * k, '#fff');
          } else {
            surface.globalAlpha = opacity;
            surface.drawImage(cache.notes[+f.don], xx - r, yy - r, 2 * r, 2 * r);
          }
          surface.globalAlpha = 1;
        }
      }
    }
    if (f.good && age > .76) {
      const p = (age - .76) / .60;
      const r = f.targetR * (1.1 + .97 * Math.sqrt(p));
      for (const surface of [c, upper]) {
        flare(surface, cache.crowns[+f.don], f.x1, f.y1, r, p * .27, 1 - p);
      }
    }
  }

  // 金色の打面の波と、10コンボごとの左右の打ち上げ。舞台の中だけで描く。
  function stageFx(c, state) {
    if (reduced.matches) return;
    const {lg, w, h, drum, hits, now, celebration, fxScale} = state;
    const floor = lg.top + lg.h + 4, height = h - floor;
    const hit = hits[hits.length - 1];
    c.save(); c.beginPath(); c.rect(0, floor, w, height); c.clip();
    if (hit && hit.res === 'good' && (!state.parade || state.use3d)) {
      const p = Math.min(1, (now - hit.t0) / 420);
      const r = drum.R * (1 + .26 * Math.sqrt(p));
      c.globalAlpha = (1 - p) * .85;
      oval(c, drum.x, drum.y, r, r, null, hit.don ? '#ff8c19' : '#00cddd', 7 * (1 - p));
      oval(c, drum.x, drum.y, r, r, null, '#fffde1', 2.5 * (1 - p));
      for (let i = 0; i < 16 * fxScale; i++) {
        const a = tau * i / (16 * fxScale) + p * .36;
        const reach = r + i % 3 * 7;
        sparkle(c, drum.x + reach * Math.sin(a), drum.y + reach * Math.cos(a), 11 - p * 7, '#fff');
      }
    }
    if (celebration >= 0 && celebration < 1080) {
      const p = celebration / 1080;
      const big = Math.floor(state.combo / 10) % 5 === 0;
      const max = Math.min(w * .21, height * .46);
      for (let i = 0; i < (big ? 4 : 2); i++) {
        const k = Math.max(0, (p - .09 * i) * 1.45);
        if (k <= 0 || k >= 1) continue;
        const x = w * (i < 2 ? .16 : .29), y = floor + height * (i < 2 ? .32 : .65);
        const r = max * Math.sqrt(k);
        flare(c, cache.fireworks[i % 2], i % 2 ? w - x : x, y, r, k * .27, (1 - k) * 1.75);
      }
      const colors = ['#ff4664','#07bfd5','#ff9133','#fff','#ee52b5'];
      for (let i = 0; i < (big ? 66 : 28) * fxScale; i++) {
        const x = w * (.02 + p * (.07 + (i * .137) % .40));
        const y = h - height * (3.55 * p * (1 - p) * (.55 + (i * .39) % .56));
        c.save(); c.translate(i % 2 ? w - x : x, y); c.rotate(i + p * 9);
        c.globalAlpha = Math.min(1, (1 - p) * 4); c.fillStyle = colors[i % colors.length];
        c.fillRect(-3, -5, 6 * Math.cos(p * 17 + i), 10); c.restore();
      }
    }
    c.restore();
  }
  function lane(c, state) {
    const {lg, radius, w, chart, time, approach, now, hits, popups, flying, score, combo, fever, difficulty} = state;
    const {judgeX: x, y, h, top, panel} = lg, bottom = top + h;
    const speed = (w - x + 40) / approach, rim = Math.max(3, h * .039);
    c.lineJoin = c.lineCap = 'round';
    c.fillStyle = '#170c12'; c.fillRect(0, top - rim, w, h + rim * 2);
    const lane = c.createLinearGradient(panel, 0, w, 0);
    lane.addColorStop(0, fever ? '#49211c' : '#3c4840');
    lane.addColorStop(.51, fever ? '#782c30' : '#2b292b');
    lane.addColorStop(1, fever ? '#562539' : '#252428');
    c.fillStyle = lane; c.fillRect(panel, top, w - panel, h);
    c.fillStyle = '#fffeec6b';
    for (let bar = state.firstBar; bar <= state.lastBar; bar++) {
      const bx = x + (state.barTime(bar) - time) * speed;
      if (bx >= panel) c.fillRect(bx - 1, top, 2, h);
    }
    if (panel) {
      c.drawImage(cache.plate, 0, top, panel, h);
      label(c, difficulty, panel * .275, top + h * .567, h * .125, ivory, panel * .47);
      label(c, String(score), panel * .285, top + h * .84, h * .212, '#fff', panel * .51);
      const gold = grad(c, top + h * .16, top + h * .49, '#ffffcd', '#ffac37', '#fff9c6');
      label(c, String(combo), panel * .767, top + h * .323, h * .356, gold, panel * .327);
      label(c, 'コンボ', panel * .767, top + h * .595, h * .134, '#fff', panel * .267);
    }
    const jr = state.targetRadius;
    oval(c, x, y, jr, jr, '#fffaee14', '#fff9ee', 2.7);
    oval(c, x, y, jr * .81, jr * .81, '#00000027', '#fffcf19c', 1.5);
    const hit = hits[hits.length - 1];
    if (hit) burst(c, now - hit.t0, state, hit.res === 'good');
    const upper = document.getElementById('festivalFlight').getContext('2d');
    upper.clearRect(0, -101, w, 102);
    if (!reduced.matches) {
      // 高密度の連打でも描画量を制限。判定・得点は全音符に対して処理済み。
      for (let i = Math.max(0, flying.length - 6 * state.fxScale); i < flying.length; i++)
        flight(c, upper, flying[i], state);
    }
    // 手前の音を最後に重ねる。密集時も次に叩く色と中心を隠さない。
    let last = state.first;
    while (last < chart.length && chart[last].t <= time + approach) last++;
    c.save(); c.beginPath(); c.rect(panel, top, w - panel, h); c.clip();
    let next = Infinity;
    for (let i = last - 1; i >= state.first; --i) {
      const note = chart[i], dx = note.t - time;
      if (note.judged || dx < -.25) continue;
      const xx = x + dx * speed, red = note.type === 'don';
      c.drawImage(cache.notes[+red], xx - radius, y - radius, radius * 2, radius * 2);
      const textH = Math.max(11, Math.min(16, h * .128));
      if (next - xx > textH * 1.06) {
        const word = red ? (next - xx > radius * 2.65 ? 'ドン' : 'ド') : 'カ';
        label(c, word, xx, Math.min(top + h * .86, y + radius + 22), textH, '#fff', radius * 2);
        next = xx;
      }
    }
    c.restore();
    const p = popups[popups.length - 1];
    if (p) {
      const t = (now - p.t0) / 500;
      const scale = reduced.matches ? 1 : 1 + .21 * Math.sin(Math.min(1, t * 3) * Math.PI);
      const size = Math.max(17, h * .224) * scale;
      c.save(); c.globalAlpha = Math.min(1, (1 - t) * 2.2);
      const gold = grad(c, top - size / 2, top + size / 2, '#fffcb0', '#ffd208', '#ff7a19');
      label(c, p.txt, x, top + 1, size, p.res === 'good' ? gold : p.col, h * .64);
      c.restore();
    }
  }
  return { stage, stageFx, lane };
})();
