/* ============================================================
   pw_pixi.js — PlayWeb 共通 PixiJS ヘルパー（薄い基盤）
   ------------------------------------------------------------
   前提: lib/pixi_loader.js の PWLoadPixi() で window.PIXI が
   用意された後に使うこと。本ファイル自体は PIXI 未読込でも
   ロードでき（参照は呼び出し時に解決）、各ゲームは
   PWPixi.createStage() の成否で Pixi / Canvas2D を切り替える。

   提供するもの（ゲーム固有ロジックは入れない）:
   - createStage(canvas, opts): DPR対応・手動render型ステージ
   - text(str, opts): 日本語フォント既定の PIXI.Text 生成
   - vGradTexture / radialTexture / discTexture: canvas焼きテクスチャ（キャッシュ付き）
   - Fx: juice16 用の演出部品（パーティクル/リング/フローター）のプール
   - color / lighten: 色ユーティリティ（既存ゲームの2D実装と同式）
   ============================================================ */
(function () {
  'use strict';

  var FONT = '"Hiragino Maru Gothic ProN","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif';

  function PIXI() { return window.PIXI || null; }
  function available() { return !!window.PIXI; }

  /* '#rrggbb' | 'rgb(r,g,b)' | 'rgba(r,g,b,a)' | int → { c:int, a:0..1 } */
  function color(col, defAlpha) {
    if (typeof col === 'number') return { c: col, a: defAlpha == null ? 1 : defAlpha };
    if (typeof col === 'string') {
      if (col.charAt(0) === '#') {
        return { c: parseInt(col.slice(1), 16), a: defAlpha == null ? 1 : defAlpha };
      }
      var m = col.match(/rgba?\(([^)]+)\)/);
      if (m) {
        var p = m[1].split(',').map(function (s) { return parseFloat(s); });
        return { c: (p[0] << 16) | (p[1] << 8) | p[2], a: p.length > 3 ? p[3] : (defAlpha == null ? 1 : defAlpha) };
      }
    }
    return { c: 0xffffff, a: defAlpha == null ? 1 : defAlpha };
  }
  function int(col) { return color(col).c; }

  /* 既存ゲームの lighten(hex, a) と同式: 各成分に a を加算 */
  function lighten(hex, a) {
    var r = Math.min(255, parseInt(hex.slice(1, 3), 16) + a);
    var g = Math.min(255, parseInt(hex.slice(3, 5), 16) + a);
    var b = Math.min(255, parseInt(hex.slice(5, 7), 16) + a);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  /* ── テクスチャ（canvas 焼き・キーでキャッシュ） ── */
  var texCache = {};
  function canvasTex(key, w, h, painter) {
    if (texCache[key]) return texCache[key];
    var P = PIXI(); if (!P) return null;
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    painter(cv.getContext('2d'), w, h);
    var t = P.Texture.from(cv);
    texCache[key] = t;
    return t;
  }
  /* 縦グラデーション。stops: [[pos, cssColor], ...] */
  function vGradTexture(w, h, stops) {
    var key = 'vg' + w + 'x' + h + '|' + stops.map(function (s) { return s[0] + s[1]; }).join(',');
    return canvasTex(key, w, h, function (g) {
      var gr = g.createLinearGradient(0, 0, 0, h);
      stops.forEach(function (s) { gr.addColorStop(s[0], s[1]); });
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
  }
  /* 放射グラデーション（中心→外周）。stops 同上 */
  function radialTexture(size, stops) {
    var key = 'rd' + size + '|' + stops.map(function (s) { return s[0] + s[1]; }).join(',');
    return canvasTex(key, size, size, function (g) {
      var gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      stops.forEach(function (s) { gr.addColorStop(s[0], s[1]); });
      g.fillStyle = gr; g.fillRect(0, 0, size, size);
    });
  }
  /* ソフトな円（パーティクル用・白） */
  function discTexture() {
    return radialTexture(64, [[0, 'rgba(255,255,255,1)'], [0.55, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]);
  }
  /* ベタの四角（かけら用・白） */
  function rectTexture() {
    return canvasTex('rect', 32, 32, function (g) { g.fillStyle = '#fff'; g.fillRect(0, 0, 32, 32); });
  }

  /* ── テキスト ── */
  function text(str, opts) {
    var P = PIXI(); if (!P) return null;
    opts = opts || {};
    var st = new P.TextStyle({
      fontFamily: opts.fontFamily || FONT,
      fontSize: opts.size || 16,
      fontWeight: opts.weight || '900',
      fill: opts.fill != null ? opts.fill : 0xffffff,
      stroke: opts.stroke != null ? opts.stroke : 'rgba(0,0,0,0.5)',
      strokeThickness: opts.strokeThickness != null ? opts.strokeThickness : 4,
      align: 'center'
    });
    var t = new P.Text(str, st);
    t.anchor.set(0.5, 0.5);
    return t;
  }

  /* ── GL 環境の判定 ──
     ソフトウェア GL（SwiftShader / llvmpipe 等）は WebGL が極端に遅く、
     Canvas2D の方が速い環境（QA 用ヘッドレス等）。そこでは Pixi を
     有効化せず 2D にフォールバックするのが標準方針（計画書参照）。
     実機（Apple GPU 等のハードウェア GL）では通常どおり有効化する。 */
  var _glSoftware = null;
  function glRenderer() {
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return null;
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      return String(r || '');
    } catch (e) { return null; }
  }
  function isSoftwareGL() {
    if (_glSoftware === null) {
      var r = glRenderer();
      _glSoftware = (r === null) || /swiftshader|llvmpipe|softpipe|software/i.test(r);
    }
    return _glSoftware;
  }

  /* ── ステージ ──
     既存ゲームの「自前 rAF ループ＋仮想座標」モデルに合わせ、
     Ticker は使わず render() をゲーム側ループから呼ぶ。
     root はシェイク等の画面全体オフセットを載せるコンテナ。
     ソフトウェア GL では opts.force が無い限り null を返す（=2Dへ）。
     force 時も AA オフ＋解像度1に落として最低限動く形にする。 */
  function createStage(canvas, opts) {
    var P = PIXI(); if (!P) return null;
    opts = opts || {};
    var software = isSoftwareGL();
    if (software && !opts.force) return null;
    var maxDpr = software ? 1 : (opts.maxDpr || 2);
    var app;
    try {
      app = new P.Application({
        view: canvas,
        antialias: !software,
        autoStart: false,
        autoDensity: false,
        backgroundColor: opts.background != null ? opts.background : 0x000000,
        resolution: Math.min(window.devicePixelRatio || 1, maxDpr),
        powerPreference: 'high-performance'
      });
    } catch (e) { return null; }
    var root = new P.Container();
    app.stage.addChild(root);
    var stage = {
      app: app,
      root: root,
      w: 0, h: 0,
      layer: function () { var c = new P.Container(); root.addChild(c); return c; },
      graphics: function (parent) { var g = new P.Graphics(); (parent || root).addChild(g); return g; },
      resize: function (w, h) {
        stage.w = w; stage.h = h;
        var dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
        if (app.renderer.resolution !== dpr) app.renderer.resolution = dpr;
        app.renderer.resize(w, h);
      },
      render: function () { app.renderer.render(app.stage); },
      destroy: function () { try { app.destroy(false, { children: true, texture: false }); } catch (e) {} }
    };
    return stage;
  }

  /* ── Fx: juice16 演出部品のプール ──
     04 パーティクル / 05 ダメージ表示（フローター）/ 09 吸い込み（home）/
     15 リング 等、複数ゲームで使い回す定番だけを薄く用意する。
     座標・時間は呼び出し側の仮想座標系（秒単位 dt）。 */
  function Fx(parent) {
    var P = PIXI(); if (!P) return null;
    this.parent = parent;
    this.parts = [];      // {sp, vx, vy, life, maxLife, size, grav, drag, home, spin, shrink}
    this.rings = [];      // {g(Graphics使い捨てでなく1枚を使い回す), ...} 実装は graphics 1枚に全リング描画
    this.ringList = [];   // {x, y, col, maxR, t, dur}
    this.floats = [];     // {tx(Text), t, dur, vy}
    this.partLayer = new P.Container(); parent.addChild(this.partLayer);
    this.ringG = new P.Graphics(); parent.addChild(this.ringG);
    this.floatLayer = new P.Container(); parent.addChild(this.floatLayer);
    this._pool = [];
    this._textPool = [];
  }
  Fx.prototype._getSprite = function () {
    var P = PIXI();
    var sp = this._pool.pop();
    if (!sp) { sp = new P.Sprite(discTexture()); sp.anchor.set(0.5, 0.5); }
    this.partLayer.addChild(sp);
    return sp;
  };
  Fx.prototype.burst = function (o) {
    var n = o.count || 10;
    for (var i = 0; i < n; i++) {
      var sp = this._getSprite();
      var tex = o.shape === 'shard' ? rectTexture() : discTexture();
      if (sp.texture !== tex) sp.texture = tex;
      var a = o.angle != null ? o.angle + (Math.random() - 0.5) * (o.spread != null ? o.spread : 0.9)
                               : Math.random() * Math.PI * 2;
      var spd = (o.speed || 160) * (0.35 + Math.random() * 0.85);
      var cols = o.colors || [0xffffff];
      sp.tint = cols[(Math.random() * cols.length) | 0];
      sp.position.set(o.x, o.y);
      sp.rotation = Math.random() * 6.28;
      sp.visible = true;
      var size = (o.size || 5) * (0.6 + Math.random() * 0.8);
      sp.width = sp.height = size * 2;
      this.parts.push({
        sp: sp, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
        life: 0, maxLife: (o.life || 0.6) * (0.7 + Math.random() * 0.6),
        size: size, grav: o.gravity || 0, drag: o.drag || 0,
        home: o.home || null, spin: (Math.random() - 0.5) * 12,
        shape: o.shape || 'disc'
      });
    }
  };
  Fx.prototype.ring = function (o) {
    this.ringList.push({ x: o.x, y: o.y, col: int(o.color != null ? o.color : 0xffffff), maxR: o.maxR || 120, t: 0, dur: o.dur || 0.48 });
  };
  Fx.prototype.floater = function (o) {
    var tx = this._textPool.pop() || text('', {});
    tx.style.fontSize = o.size || 16;
    tx.style.fill = o.fill != null ? o.fill : 0xffffff;
    tx.text = o.text;
    tx.position.set(o.x, o.y);
    tx.alpha = 1; tx.visible = true; tx.scale.set(1, 1);
    this.floatLayer.addChild(tx);
    this.floats.push({ tx: tx, t: 0, dur: o.dur || 0.8, vy: o.vy != null ? o.vy : -50, pop: o.pop !== false });
  };
  Fx.prototype.update = function (dt) {
    var i, p;
    for (i = this.parts.length - 1; i >= 0; i--) {
      p = this.parts[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.sp.visible = false;
        this.partLayer.removeChild(p.sp);
        this._pool.push(p.sp);
        this.parts.splice(i, 1);
        continue;
      }
      var k = 1 - p.life / p.maxLife;
      if (p.home) {
        var dx = p.home.x - p.sp.x, dy = p.home.y - p.sp.y;
        var d = Math.hypot(dx, dy) || 1;
        var pull = 1400 * dt;
        p.vx += (dx / d) * pull; p.vy += (dy / d) * pull;
        p.vx *= Math.pow(0.02, dt); p.vy *= Math.pow(0.02, dt);
        if (d < 12) p.life = p.maxLife; // 到達で消滅
      } else {
        p.vy += p.grav * dt;
        if (p.drag) { var dr = Math.max(0, 1 - p.drag * dt); p.vx *= dr; p.vy *= dr; }
      }
      p.sp.x += p.vx * dt; p.sp.y += p.vy * dt;
      p.sp.rotation += p.spin * dt;
      var s = p.size * 2 * (p.shape === 'shard' ? Math.max(0.15, k) : (0.4 + 0.6 * k));
      p.sp.width = s; p.sp.height = p.shape === 'shard' ? s * 0.62 : s;
      p.sp.alpha = Math.min(1, k * 1.6) * 0.92;
    }
    var g = this.ringG; g.clear();
    for (i = this.ringList.length - 1; i >= 0; i--) {
      var r = this.ringList[i];
      r.t += dt;
      var rt = r.t / r.dur;
      if (rt >= 1) { this.ringList.splice(i, 1); continue; }
      var rad = 6 + r.maxR * (1 - Math.pow(1 - rt, 2.2));
      g.lineStyle(3 * (1 - rt) + 0.6, r.col, (1 - rt) * 0.75);
      g.drawCircle(r.x, r.y, Math.max(0.1, rad));
    }
    for (i = this.floats.length - 1; i >= 0; i--) {
      var f = this.floats[i];
      f.t += dt;
      var ft = f.t / f.dur;
      if (ft >= 1) {
        f.tx.visible = false;
        this.floatLayer.removeChild(f.tx);
        this._textPool.push(f.tx);
        this.floats.splice(i, 1);
        continue;
      }
      f.tx.y += f.vy * dt;
      f.tx.alpha = ft < 0.65 ? 1 : 1 - (ft - 0.65) / 0.35;
      if (f.pop) { var s = 1 + 0.5 * Math.exp(-ft * 7) * Math.sin(Math.min(1, ft * 3.2) * Math.PI * 0.5 + 0.4); f.tx.scale.set(s, s); }
    }
  };
  Fx.prototype.counts = function () {
    return { parts: this.parts.length, rings: this.ringList.length, floats: this.floats.length };
  };

  window.PWPixi = {
    FONT: FONT,
    available: available,
    isSoftwareGL: isSoftwareGL,
    glRenderer: glRenderer,
    color: color,
    int: int,
    lighten: lighten,
    vGradTexture: vGradTexture,
    radialTexture: radialTexture,
    discTexture: discTexture,
    rectTexture: rectTexture,
    text: text,
    createStage: createStage,
    canvasTex: canvasTex,
    Fx: Fx
  };
})();
