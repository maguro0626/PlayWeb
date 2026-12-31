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
  // 着せ替えと同じSVGを、装備が変わった時だけデコード。スコアや判定から独立。
  let cat = null;
  function dress(svg) {
    cat = new Image();
    cat.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function dancer(c, kind, up) {
    for (const side of [-1, 1]) {
      c.save(); c.scale(side, 1);
      if (kind === 0) blossom(c, 51, up ? -14 : 4, 17, true);
      if (kind === 1 && side < 0) group(c, 52, up ? -4 : 10, .65, .52, fan);
      if (kind === 2) sparkle(c, 59, up ? -16 : 3, 13, '#fff6d2');
      c.restore();
    }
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
    face(c, '#fff040', '#c75004', true);
  }
  // 放射状の光の筋と先端の火の粉を別々に焼き込み、打撃ごとに速さと角度を変える。
  function embers(good, tips) {
    return sprite(220, 220, 1.5, c => {
      c.translate(110, 110);
      const core = good ? '#ffaf1d' : '#ffdfa4';
      const dash = grad(c, -93, -55, '#fffefa', core, core + '00');
      for (let i = 0; i < (tips ? 14 : 28); i++) {
        c.rotate(tau / (tips ? 14 : 28));
        const r = 96 - (i * 17 % 15);
        if (tips) {
          oval(c, 0, -r, 5, 5, good ? '#ff8c1e8a' : '#fff7cf75');
          oval(c, 0, -r, 2.7, 2.7, '#fffef2');
          if (i % 2) sparkle(c, 0, -r, i % 3 ? 8 : 12, '#fffef2');
          oval(c, 5, -r + 10, 1.8, 1.8, core);
        } else {
          c.beginPath(); c.moveTo(-2.4, -r); c.lineTo(0, -55); c.lineTo(2.4, -r);
          c.fillStyle=dash; c.fill();
          oval(c, 0, -r, 2.8, 2.8, i % 2 ? '#fffce7' : core);
        }
      }
    });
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
    const silver = sprite(200, 200, 1.8, c => {
      c.translate(100, 100);
      const glow = c.createRadialGradient(0, 0, 24, 0, 0, 96);
      glow.addColorStop(0, '#fffad9'); glow.addColorStop(.54, '#ffb944d9'); glow.addColorStop(1, '#ff752400');
      oval(c, 0, 0, 96, 96, glow);
      oval(c, 0, 0, 69, 69, null, '#fff7d6', 1.7);
      for (let i = 0; i < 16; i++) {
        c.rotate(tau / 16);
        path(c, 'M-1 -37L-4 -75Q0 -83 4 -75L1 -37Z', '#fff');
        oval(c, 0, -85, 5.2, 5.2, '#fff');
        if (i % 3 === 0) sparkle(c, 12, -80, 7, '#fff');
      }
      oval(c, 0, 0, 40, 40, '#fff', '#fff', 5);
      oval(c, 0, 0, 37, 37, '#fff', '#8c8892', 4.8);
      for (const side of [-1, 1]) oval(c, 16 * side, -4, 6, 7, '#87848a');
      path(c, 'M-13 5Q-9 15 0 6 Q8 15 13 5M-10 9Q0 34 10 9', null, '#8c8892', 2.5);
    });
    const fireworks = [crown('#00faff', '#1250d6'), crown('#ffea52', '#f31a52')];
    const shells = [false,true].map(good => ({
      rays:embers(good,false), tips:embers(good,true), flower:good ? flower : silver
    }));
    cache = { w, h, scale, shells, fireworks, panel, bandH: band.h, bg:null, plate, dancers, notes };
    return cache;
  }
  function stage(c, state) {
    const {w, h, lg, dpr, drum, beat, combo, now, use3d} = state;
    const a = assets(w, h, dpr, lg);
    const floor = lg.top + lg.h, ground = h - floor;
    const jump = reduced.matches ? 0 : Math.abs(Math.sin(beat * Math.PI));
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
      if (cat && cat.naturalWidth) c.drawImage(cat, -size * .51, -size * .59, size * 1.02, size * 1.1);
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
  function smooth(p) {
    p = Math.max(0, Math.min(1, p));
    return p * p * (3 - 2 * p);
  }
  // 花の芯、開く光の筋、遅れてこぼれる火の粉はそれぞれ別の寿命を持つ。
  // 新しい打撃では前の芯だけをクロスフェードし、外側の光は最後まで進める。
  function bursts(c, state, speed) {
    const {hits, popups, lg, now, effects, radius} = state;
    if (!hits.length) return;
    const x = lg.judgeX, y = lg.y, rich = effects === 'festive';
    const quiet = reduced.matches || effects === 'quiet';
    const miss = popups[popups.length - 1];
    c.save(); c.beginPath();
    c.rect(lg.panel, lg.top, state.w - lg.panel, lg.h); c.clip();
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i], good = hit.res === 'good';
      const age = now - hit.t0;
      const life = quiet ? 180 : (good ? 540 : 480) + (rich ? 130 : 0);
      if (age < 0 || age >= life) continue;
      const next = hits[i + 1] || (miss?.res === 'bad' ? miss : null);
      const sinceNext = next ? now - next.t0 : -1;
      const cross = smooth(sinceNext / 135);
      if (quiet) {
        c.globalAlpha = (1 - smooth(age / life)) * (1 - cross);
        oval(c, x, y, 19, 19, good ? '#ffcf4544' : '#ffffff25', good ? '#ffe58c' : ivory, 3);
        continue;
      }
      const shell = cache.shells[+good];
      const roomy = smooth((hit.interval * speed - radius * 1.5) / 57);
      const r = Math.min(lg.h * .448, good ? 52 : 47) * (.84 + .16 * roomy) * (rich ? 1.06 : 1);
      const span = Math.min(lg.h * .515, x - lg.panel, r * 1.56);
      const p = age / life, turn = hit.phase;
      const opening = 1 - (1 - Math.min(age / 115, 1)) ** 3;
      const travel = 1 - (1 - p) ** 3;
      const fade = (1 - smooth((p - .27) / .73)) * (1 - .43 * cross);
      // 先に外周を重ねる。中心の顔は二重に残さない。
      const rays = r * .52 + (span - r * .52) * travel;
      flare(c, shell.rays, x, y, rays, turn + p * .11, fade * .94);
      const core = (1 - smooth((p - .23) / .45)) * (1 - cross);
      if (core > 0) {
        const size = r * (.68 + .38 * opening + .035 * Math.sin(Math.PI * p));
        flare(c, shell.flower, x, y, size, 0, core);
      }
      const glints = smooth(age / 72) * fade;
      const ring = span * (.56 + .54 * Math.sqrt(p));
      flare(c, shell.tips, x, y + p * p * 6, ring, turn - p * .24, glints);
      if (state.fxScale === 1 && (good || rich)) {
        const late = smooth((p - .12) / .32) * fade;
        flare(c, shell.tips, x, y + p * p * 10, ring * .91, turn + .45 + p * .19, late * .8);
      }
    }
    c.restore();
  }
  // 判定位置から上帯へ連続した軌道で運ぶ。初速は上向きにして譜面を早く離れる。
  const flightMs = 450;
  function flight(c, upper, f, state) {
    const crowded = f.crowded;
    const age = state.now - f.t0;
    const rich = state.effects === 'festive';
    const red = f.don, color = red ? '#ff5429' : '#15d5ef';
    if (age < 0 || age >= flightMs + 210) return;
    if (age < flightMs) {
      const dx = f.x1 - f.x0, dy = f.y0 - f.y1;
      const lift = Math.min(25, Math.max(10, -f.y1 * (state.lg.panel ? 1.65 : .92)));
      const lead = Math.min(dx * 1.7, dy * 1.6 + 208);
      const count = Math.ceil((crowded ? 3 : rich ? 10 : f.good ? 7 : 5) * state.fxScale);
      const alpha = Math.min(1, (flightMs - age) / 45);
      c.save(); upper.save();
      for (let i = count; i >= 0; --i) {
        const t = (age - 52 * i / count) / flightMs;
        if (t < 0) continue;
        const u = 1 - t;
        const x = f.x0 + dx * t * t * (3 - 2 * t) + lead * t * u * u;
        const y = f.y1 + dy * u ** 5 - lift * Math.sin(t * Math.PI);
        const k = 1 - i / (count + 1);
        const r = state.radius * (1 - .32 * t - .26 * t ** 8) * (i ? k * .8 : 1);
        // 境界をまたぐ瞬間だけ両方のCanvasに描く。
        for (let layer = 0; layer < 2; layer++) {
          if (layer ? y > r + 6 : y < -r - 6) continue;
          const surface = layer ? upper : c;
          if (i) {
            surface.globalAlpha = alpha * k * .92 * smooth(t / .058);
            oval(surface, x, y, r, r, i % 3 ? (f.good ? '#ffde46' : ivory) : color);
            if (!crowded && i % 2) sparkle(surface, x, y + (i % 4 === 1 ? 1 : -1) * (r + 3), 7 * k, '#fff');
          } else {
            surface.globalAlpha = alpha;
            surface.drawImage(cache.notes[+red], x - r, y - r, 2 * r, 2 * r);
          }
        }
      }
      c.restore(); upper.restore();
    }
    // 到着の瞬間に魂の周りだけ光らせる。重なった着弾でもゲージの文字を残す。
    if (age >= flightMs - 42) {
      const p = (age - flightMs + 42) / 252;
      const size = f.targetR * (1.12 + (rich ? 1 : .66) * Math.sqrt(p));
      for (const surface of [c, upper]) {
        surface.save(); surface.globalAlpha = (1 - p) * (crowded ? .58 : 1);
        oval(surface, f.x1, f.y1, size, size, null, color, 4 * (1 - p));
        oval(surface, f.x1, f.y1, size + 1, size + 1, null, '#fff9c7', 2 * (1 - p));
        for (let i = 0; i < 10; i++) {
          const a = tau * (i / 10 + p * .055), r = size + (i % 2 ? 3 : 7);
          sparkle(surface, f.x1 + Math.sin(a) * r, f.y1 + Math.cos(a) * r,
            (rich ? 14 : 10) * (1 - p), f.good && i % 2 ? '#ffb800' : ivory);
        }
        surface.restore();
      }
    }
  }

  // 金色の打面の波と、10コンボごとの左右の打ち上げ。舞台の中だけで描く。
  function stageFx(c, state) {
    if (reduced.matches || state.effects === 'quiet') return;
    const rich = state.effects === 'festive';
    const {lg, w, h, drum, hits, now, celebrations, fxScale} = state;
    const floor = lg.top + lg.h + 4, height = h - floor;
    c.save(); c.beginPath(); c.rect(0, floor, w, height); c.clip();
    const waves = state.parade && !state.use3d ? 0 : hits.length;
    for (let i = 0; i < waves; i++) {
      const hit = hits[i], good = hit.res === 'good';
      const p = (now - hit.t0) / (rich ? 420 : good ? 340 : 245);
      if (p < 0 || p >= 1) continue;
      const r = drum.R * (1 + (rich ? .24 : good ? .18 : .12) * Math.sqrt(p));
      const follow = hits[i + 1];
      const fade = follow ? 1 - .6 * smooth((now - follow.t0) / 160) : 1;
      c.globalAlpha = fade * (1 - p) * (good ? .94 : .76);
      oval(c, drum.x, drum.y, r, r, null, hit.don ? '#ff5715' : '#00cddd', (rich ? 8 : good ? 6 : 5) * (1 - p));
      oval(c, drum.x, drum.y, r, r, null, '#fffde1', 2.5 * (1 - p));
      const sparks = good ? (rich ? 16 : 8) * fxScale : 0;
      for (let j = 0; j < sparks; j++) {
        const a = tau * j / sparks + p * .36;
        const reach = r + j % 3 * 7;
        sparkle(c, drum.x + reach * Math.sin(a), drum.y + reach * Math.cos(a), 11 - p * 7, '#fff');
      }
    }
    c.globalAlpha = 1;
    for (const show of celebrations) {
      const p = (now - show.t0) / 1080;
      const big = show.combo % 50 === 0;
      const max = Math.min(w * .18, height * .44) * (rich ? 1 : big ? .70 : .46);
      for (let i = 0; i < (big ? 4 : 2); i++) {
        const k = Math.max(0, (p - .09 * i) * 1.45);
        if (k <= 0 || k >= 1) continue;
        const x = w * (i < 2 ? .11 : .21), y = floor + height * (i < 2 ? .25 : .52);
        const r = max * Math.sqrt(k);
        flare(c, cache.fireworks[i % 2], i % 2 ? w - x : x, y, r, k * .27, (1 - k) * (rich ? 1.75 : 1.15));
      }
      const colors = ['#ff4664','#07bfd5','#ff9133','#fff','#ee52b5'];
      for (let i = 0; i < (rich ? (big ? 48 : 20) : (big ? 16 : 0)) * fxScale; i++) {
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
    const hit = hits[hits.length - 1];
    const gain = hit && now - hit.t0 < 405 && popups[popups.length - 1]?.res !== 'bad' ? '+' + hit.gain : '';
    if (panel) {
      c.drawImage(cache.plate, 0, top, panel, h);
      if (gain) {
        const k = (now - hit.t0) / 405;
        c.save(); c.globalAlpha = Math.min(1, 4 * (1 - k));
        label(c, gain, panel * .275, top + h * (reduced.matches ? .2 : .30 - .14 * k), h * .205, hit.res === 'good' ? '#ffed63' : ivory, panel * .48);
        c.restore();
      }
      label(c, difficulty, panel * .275, top + h * .567, h * .125, ivory, panel * .47);
      label(c, String(score), panel * .285, top + h * .84, h * .212, '#fff', panel * .51);
      const gold = grad(c, top + h * .16, top + h * .49, '#ffffcd', '#ffac37', '#fff9c6');
      label(c, String(combo), panel * .767, top + h * .323, h * .356, gold, panel * .327);
      label(c, 'コンボ', panel * .767, top + h * .595, h * .134, '#fff', panel * .267);
    }
    if (!panel) {
      const el = document.getElementById('festivalCombo');
      if (el.dataset.gain !== gain) el.dataset.gain = gain;
    }
    const jr = state.targetRadius;
    oval(c, x, y, jr, jr, '#fffaee14', '#fff9ee', 2.7);
    oval(c, x, y, jr * .81, jr * .81, '#00000027', '#fffcf19c', 1.5);
    bursts(c, state, speed);
    const upper = document.getElementById('festivalFlight').getContext('2d');
    upper.clearRect(0, -101, w, 102);
    let pulse = 0;
    if (!reduced.matches && state.effects !== 'quiet') {
      // 連打でも飛行中の顔を途中で消さず、混雑時は尾と火花だけ減らす。
      for (const f of flying) {
        flight(c, upper, f, state);
        const t = (now - f.t0 - flightMs + 42) / 225;
        if (t > 0 && t < 1) pulse = Math.max(pulse, Math.sin(Math.PI * Math.sqrt(t)) * (f.good ? .17 : .11));
      }
    }
    const soul = document.getElementById('soulCircle');
    const scale = pulse ? (1 + pulse).toFixed(3) : '';
    if (soul.style.scale !== scale) soul.style.scale = scale;
    // 手前の音を最後に重ねる。密集時も次に叩く色と中心を隠さない。
    let last = state.first;
    while (last < chart.length && chart[last].t <= time + approach) last++;
    c.save(); c.beginPath(); c.rect(panel, top, w - panel, h); c.clip();
    let next = Infinity;
    for (let i = last - 1; i >= state.first; --i) {
      const note = chart[i], dx = note.t - time;
      if (note.judged) continue;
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
      // 同じ判定が続いても前の文字の弾みを急にリセットしない。
      let lift = 0;
      if (!reduced.matches) for (let i = popups.length - 1; i >= 0; i--) {
        const age = now - popups[i].t0;
        if (age >= 175 || popups[i].res !== p.res) break;
        lift = Math.max(lift, Math.sin(age / 175 * Math.PI));
      }
      const scale = 1 + .21 * lift;
      const size = Math.max(17, h * .224) * scale;
      c.save(); c.globalAlpha = Math.min(1, (1 - t) * 2.2);
      const gold = grad(c, top - size / 2, top + size / 2, '#fffcb0', '#ffd208', '#ff7a19');
      label(c, p.txt, x, top + 1, size, p.res === 'good' ? gold : p.col, h * .64);
      c.restore();
    }
  }
  return { stage, stageFx, lane, dress };
})();
