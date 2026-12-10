/* ============================================================
   NPC観戦・実プレイシミュレーション
   NPCが台で実際にプレイしている様子を、実ロジックで描画する。
   API: PWNPcPlay.start(container, machine, npcName, onEvent) -> stop()
   ============================================================ */
(function () {
  'use strict';
  var W = 480, H = 360, TOP = 40;
  var current = null;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function irand(a, b) { return Math.floor(rand(a, b + 1)); }
  function choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function gradColors(grad) {
    var m = String(grad || '').match(/#[0-9a-fA-F]{6}/g);
    return m && m.length >= 2 ? [m[0], m[m.length - 1]] : ['#334155', '#1e293b'];
  }
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, r);
    else g.rect(x, y, w, h);
  }
  function txt(g, s, x, y, size, color, align, weight) {
    g.fillStyle = color || '#fff';
    g.font = (weight || 700) + ' ' + size + 'px sans-serif';
    g.textAlign = align || 'center';
    g.textBaseline = 'middle';
    g.fillText(s, x, y);
  }
  function bar(g, x, y, w, h, ratio, color, bg) {
    g.fillStyle = bg || 'rgba(255,255,255,.16)';
    rr(g, x, y, w, h, h / 2); g.fill();
    g.fillStyle = color;
    var fw = Math.max(0, Math.min(1, ratio)) * w;
    if (fw > 2) { rr(g, x, y, fw, h, h / 2); g.fill(); }
  }

  function start(container, machine, npcName, onEvent) {
    if (current) current.stop();
    container.innerHTML = '';
    var canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    canvas.style.cssText = 'width:100%;aspect-ratio:4/3;display:block;border-radius:12px;background:#0b1029;';
    container.appendChild(canvas);
    var g = canvas.getContext('2d');
    var cols = gradColors(machine && machine.grad);
    var lastEventAt = 0;
    function emit(text) {
      var now = Date.now();
      if (now - lastEventAt < 4000) return;
      lastEventAt = now;
      if (onEvent) { try { onEvent(text); } catch (e) { /* noop */ } }
    }
    var sim = createSim(machine && machine.id, emit);
    var raf = 0, last = performance.now(), stopped = false;
    function frame(now) {
      if (stopped) return;
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      sim.update(dt);
      // 背景
      var bg = g.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, cols[0]); bg.addColorStop(1, cols[1]);
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(5,8,24,.72)'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(255,255,255,.05)';
      for (var i = 0; i < 7; i++) {
        g.beginPath();
        g.arc(40 + i * 68, 330 - (i % 3) * 90, 26 + (i % 2) * 14, 0, 7);
        g.fill();
      }
      sim.draw(g);
      // HUD
      g.fillStyle = 'rgba(4,6,18,.86)'; g.fillRect(0, 0, W, TOP);
      var blink = Math.floor(now / 600) % 2 === 0;
      g.fillStyle = blink ? '#ef4444' : '#991b1b';
      rr(g, 10, 9, 52, 22, 11); g.fill();
      txt(g, '● LIVE', 36, 21, 12, '#fff');
      txt(g, '🤖 ' + (npcName || 'NPC') + ' プレイ中', 72, 21, 15, '#fff', 'left', 800);
      if (sim.hud) txt(g, sim.hud, W - 12, 21, 14, '#fde68a', 'right', 800);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    var handle = {
      stop: function () {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(raf);
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        if (current === handle) current = null;
      },
    };
    current = handle;
    return handle.stop;
  }

  /* ── テトリス ── */
  function simTetris(emit) {
    var COLS = 10, ROWS = 20, CELL = 14, BX = 150, BY = 46;
    var SHAPES = [
      { c: '#22d3ee', cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
      { c: '#facc15', cells: [[1, 0], [2, 0], [1, 1], [2, 1]] },
      { c: '#a78bfa', cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
      { c: '#4ade80', cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
      { c: '#f87171', cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
      { c: '#60a5fa', cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
      { c: '#fb923c', cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
    ];
    var board, piece, next, score, lines, fallT, moveT, flash, flashT, overT;
    function empty() { return Array.from({ length: ROWS }, function () { return Array(COLS).fill(null); }); }
    function rotate(cells) { return cells.map(function (c) { return [3 - c[1], c[0]]; }); }
    function fits(cells, px, py, bd) {
      for (var i = 0; i < cells.length; i++) {
        var x = px + cells[i][0], y = py + cells[i][1];
        if (x < 0 || x >= COLS || y >= ROWS) return false;
        if (y >= 0 && bd[y][x]) return false;
      }
      return true;
    }
    function evaluate(bd) {
      var holes = 0, aggH = 0, bump = 0, heights = [];
      for (var x = 0; x < COLS; x++) {
        var h = 0, seen = false;
        for (var y = 0; y < ROWS; y++) {
          if (bd[y][x]) { if (!seen) { h = ROWS - y; seen = true; } }
          else if (seen) holes++;
        }
        heights.push(h); aggH += h;
        if (x > 0) bump += Math.abs(h - heights[x - 1]);
      }
      var cleared = bd.filter(function (r) { return r.every(Boolean); }).length;
      return cleared * 60 - holes * 14 - aggH * 1.1 - bump * 1.6;
    }
    function plan(p) {
      var best = null;
      var cells = p.cells;
      for (var r = 0; r < 4; r++) {
        for (var px = -2; px < COLS; px++) {
          if (!fits(cells, px, -2, board)) continue;
          var py = -2;
          while (fits(cells, px, py + 1, board)) py++;
          var bd = board.map(function (row) { return row.slice(); });
          var ok = true;
          cells.forEach(function (c) {
            var y = py + c[1];
            if (y < 0) ok = false; else bd[y][px + c[0]] = p.c;
          });
          if (!ok) continue;
          var s = evaluate(bd) + rand(0, 2);
          if (!best || s > best.s) best = { s: s, rot: r, x: px };
        }
        cells = rotate(cells);
      }
      return best || { rot: 0, x: 3 };
    }
    function spawn() {
      var s = next || choice(SHAPES);
      next = choice(SHAPES);
      piece = { cells: s.cells.map(function (c) { return c.slice(); }), c: s.c, x: 3, y: -1, rot: 0 };
      var p = plan(piece);
      piece.targetRot = p.rot; piece.targetX = p.x;
      if (!fits(piece.cells, piece.x, piece.y, board)) { overT = 2.2; piece = null; }
    }
    function reset() {
      board = empty(); score = 0; lines = 0; fallT = 0; moveT = 0;
      flash = []; flashT = 0; overT = 0; next = null; spawn();
    }
    reset();
    function lock() {
      piece.cells.forEach(function (c) {
        var y = piece.y + c[1];
        if (y >= 0) board[y][piece.x + c[0]] = piece.c;
      });
      var full = [];
      board.forEach(function (row, y) { if (row.every(Boolean)) full.push(y); });
      if (full.length) {
        flash = full; flashT = 0.32;
        lines += full.length;
        score += [0, 100, 300, 500, 800][full.length];
        if (full.length === 4) emit('テトリス！4ライン同時消し！');
        else if (full.length >= 2) emit(full.length + 'ライン消去！');
      }
      piece = null;
    }
    return {
      hud: '',
      update: function (dt) {
        this.hud = 'SCORE ' + score + ' / ' + lines + 'ライン';
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        if (flashT > 0) {
          flashT -= dt;
          if (flashT <= 0) {
            flash.sort(function (a, b) { return b - a; }).forEach(function (y) {
              board.splice(y, 1); board.unshift(Array(COLS).fill(null));
            });
            flash = []; spawn();
          }
          return;
        }
        if (!piece) { spawn(); return; }
        moveT -= dt;
        if (moveT <= 0) {
          moveT = 0.16;
          if (piece.rot !== piece.targetRot) {
            var rc = rotate(piece.cells);
            if (fits(rc, piece.x, piece.y, board)) { piece.cells = rc; piece.rot = (piece.rot + 1) % 4; }
            else piece.targetRot = piece.rot;
          } else if (piece.x !== piece.targetX) {
            var dir = piece.targetX > piece.x ? 1 : -1;
            if (fits(piece.cells, piece.x + dir, piece.y, board)) piece.x += dir;
            else piece.targetX = piece.x;
          }
        }
        var aligned = piece.rot === piece.targetRot && piece.x === piece.targetX;
        fallT -= dt;
        if (fallT <= 0) {
          fallT = aligned ? 0.125 : 0.27;
          if (fits(piece.cells, piece.x, piece.y + 1, board)) piece.y++;
          else lock();
        }
      },
      draw: function (g) {
        g.fillStyle = 'rgba(2,6,20,.88)';
        rr(g, BX - 6, BY - 6, COLS * CELL + 12, ROWS * CELL + 12, 10); g.fill();
        g.strokeStyle = 'rgba(148,197,255,.5)'; g.lineWidth = 2;
        rr(g, BX - 6, BY - 6, COLS * CELL + 12, ROWS * CELL + 12, 10); g.stroke();
        function cell(x, y, c, alpha) {
          g.globalAlpha = alpha === undefined ? 1 : alpha;
          g.fillStyle = c;
          rr(g, BX + x * CELL + 1, BY + y * CELL + 1, CELL - 2, CELL - 2, 3); g.fill();
          g.fillStyle = 'rgba(255,255,255,.35)';
          g.fillRect(BX + x * CELL + 2, BY + y * CELL + 2, CELL - 4, 3);
          g.globalAlpha = 1;
        }
        board.forEach(function (row, y) {
          row.forEach(function (c, x) {
            if (c) cell(x, y, flash.indexOf(y) >= 0 ? '#ffffff' : c);
          });
        });
        if (piece) {
          var gy = piece.y;
          while (fits(piece.cells, piece.x, gy + 1, board)) gy++;
          piece.cells.forEach(function (c) { if (gy + c[1] >= 0) cell(piece.x + c[0], gy + c[1], piece.c, 0.22); });
          piece.cells.forEach(function (c) { if (piece.y + c[1] >= 0) cell(piece.x + c[0], piece.y + c[1], piece.c); });
        }
        txt(g, 'NEXT', BX + COLS * CELL + 52, BY + 14, 13, '#cbd5e1');
        if (next) next.cells.forEach(function (c) {
          g.fillStyle = next.c;
          rr(g, BX + COLS * CELL + 24 + c[0] * 14, BY + 30 + c[1] * 14, 12, 12, 3); g.fill();
        });
        txt(g, '🧱', 84, 120, 54, '#fff');
        txt(g, 'テトリス', 84, 168, 17, '#fff', 'center', 800);
        if (overT > 0) txt(g, 'GAME OVER', W / 2, H / 2, 34, '#f87171', 'center', 900);
      },
    };
  }

  /* ── スイカゲーム ── */
  function simSuica(emit) {
    var SIZES = [11, 15, 19, 24, 30, 37, 45];
    var COLS = ['#f87171', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#a78bfa', '#22c55e'];
    var FACES = ['🍒', '🍓', '🍊', '🍎', '🍐', '🍑', '🍉'];
    var BX = 140, BW = 200, BY = 56, BH = 288;
    var balls, score, dropT, dropX, overT, merges;
    function reset() { balls = []; score = 0; dropT = 0.6; dropX = BX + BW / 2; overT = 0; merges = 0; }
    reset();
    return {
      hud: '',
      update: function (dt) {
        this.hud = 'SCORE ' + score;
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        dropT -= dt;
        if (dropT <= 0) {
          dropT = rand(1.9, 2.6);
          var size = irand(0, 2);
          var target = null;
          balls.forEach(function (b) { if (b.size === size && (!target || b.y < target.y)) target = b; });
          dropX = target ? clamp(target.x + rand(-8, 8), BX + 16, BX + BW - 16)
                         : rand(BX + 30, BX + BW - 30);
          balls.push({ x: dropX, y: BY + 6, vx: 0, vy: 30, size: size, r: SIZES[size], born: 0 });
        }
        balls.forEach(function (b) {
          b.born += dt;
          b.vy += 900 * dt;
          b.x += b.vx * dt; b.y += b.vy * dt;
          b.vx *= 0.995;
          if (b.x < BX + b.r) { b.x = BX + b.r; b.vx = Math.abs(b.vx) * 0.4; }
          if (b.x > BX + BW - b.r) { b.x = BX + BW - b.r; b.vx = -Math.abs(b.vx) * 0.4; }
          if (b.y > BY + BH - b.r) { b.y = BY + BH - b.r; b.vy = 0; b.vx *= 0.9; }
        });
        for (var iter = 0; iter < 3; iter++) {
          for (var i = 0; i < balls.length; i++) {
            for (var j = i + 1; j < balls.length; j++) {
              var a = balls[i], b = balls[j];
              var dx = b.x - a.x, dy = b.y - a.y;
              var d = Math.hypot(dx, dy), min = a.r + b.r;
              if (d > 0 && d < min) {
                var push = (min - d) / 2, nx = dx / d, ny = dy / d;
                a.x -= nx * push; a.y -= ny * push;
                b.x += nx * push; b.y += ny * push;
                var rvx = b.vx - a.vx, rvy = b.vy - a.vy;
                var vn = rvx * nx + rvy * ny;
                if (vn < 0) {
                  a.vx += vn * nx * 0.6; a.vy += vn * ny * 0.6;
                  b.vx -= vn * nx * 0.6; b.vy -= vn * ny * 0.6;
                }
              }
            }
          }
        }
        // 合体
        for (var m = 0; m < balls.length; m++) {
          for (var n = m + 1; n < balls.length; n++) {
            var p = balls[m], q = balls[n];
            if (p.size === q.size && p.size < SIZES.length - 1 &&
                Math.hypot(p.x - q.x, p.y - q.y) < p.r + q.r + 2) {
              var ns = p.size + 1;
              balls.splice(n, 1); balls.splice(m, 1);
              balls.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, vx: 0, vy: -40, size: ns, r: SIZES[ns], born: 0 });
              score += (ns + 1) * 10;
              merges++;
              if (ns >= 5) emit(FACES[ns] + ' ができた！');
              m = balls.length; break;
            }
          }
        }
        if (balls.some(function (b) { return b.born > 2.5 && b.y - b.r < BY + 26 && Math.abs(b.vy) < 30; })) {
          overT = 2.4;
          emit('あふれちゃった！スコア ' + score);
        }
      },
      draw: function (g) {
        g.fillStyle = 'rgba(2,6,20,.85)';
        rr(g, BX - 8, BY - 8, BW + 16, BH + 16, 14); g.fill();
        g.strokeStyle = 'rgba(148,197,255,.55)'; g.lineWidth = 3;
        g.beginPath();
        g.moveTo(BX - 8, BY - 8); g.lineTo(BX - 8, BY + BH + 8);
        g.lineTo(BX + BW + 8, BY + BH + 8); g.lineTo(BX + BW + 8, BY - 8);
        g.stroke();
        g.strokeStyle = 'rgba(248,113,113,.7)'; g.lineWidth = 2;
        g.setLineDash([6, 6]);
        g.beginPath(); g.moveTo(BX, BY + 34); g.lineTo(BX + BW, BY + 34); g.stroke();
        g.setLineDash([]);
        balls.forEach(function (b) {
          g.fillStyle = COLS[b.size];
          g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.fill();
          g.fillStyle = 'rgba(255,255,255,.35)';
          g.beginPath(); g.arc(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.28, 0, 7); g.fill();
          txt(g, FACES[b.size], b.x, b.y + 1, Math.max(13, b.r * 1.05), '#fff');
        });
        txt(g, '🍉', 76, 120, 54, '#fff');
        txt(g, 'スイカゲーム', 76, 168, 16, '#fff', 'center', 800);
        txt(g, '合体 ' + merges + '回', 76, 196, 14, '#cbd5e1');
        if (overT > 0) txt(g, 'GAME OVER', W / 2, H / 2, 32, '#f87171', 'center', 900);
      },
    };
  }

  /* ── ブロック数独（ブロックブラスト） ── */
  function simBlockblast(emit) {
    var N = 8, CELL = 34, BX = 104, BY = 50;
    var SHAPES = [
      [[0, 0]], [[0, 0], [1, 0]], [[0, 0], [0, 1]],
      [[0, 0], [1, 0], [2, 0]], [[0, 0], [0, 1], [0, 2]],
      [[0, 0], [1, 0], [0, 1], [1, 1]],
      [[0, 0], [1, 0], [2, 0], [1, 1]],
      [[0, 0], [0, 1], [1, 1], [2, 1]],
      [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
      [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]],
      [[0, 0], [1, 1], [2, 2]], [[2, 0], [1, 1], [0, 2]],
      [[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [0, 1], [0, 2], [0, 3]],
    ];
    var COLS = ['#f59e0b', '#ec4899', '#38bdf8', '#4ade80', '#a78bfa', '#f87171'];
    var board, score, placeT, tray, popCells, popT, failCount;
    function reset() {
      board = Array.from({ length: N }, function () { return Array(N).fill(null); });
      score = 0; placeT = 0.8; popCells = []; popT = 0; failCount = 0;
      tray = [0, 1, 2].map(function () { return { s: choice(SHAPES), c: choice(COLS) }; });
    }
    reset();
    function canPlace(shape, px, py) {
      return shape.every(function (c) {
        var x = px + c[0], y = py + c[1];
        return x >= 0 && x < N && y >= 0 && y < N && !board[y][x];
      });
    }
    return {
      hud: '',
      update: function (dt) {
        this.hud = 'SCORE ' + score;
        popT = Math.max(0, popT - dt);
        placeT -= dt;
        if (placeT > 0) return;
        placeT = rand(1.3, 1.9);
        var placed = false;
        for (var t = 0; t < tray.length && !placed; t++) {
          var item = tray[t];
          var spots = [];
          for (var y = 0; y < N; y++) for (var x = 0; x < N; x++)
            if (canPlace(item.s, x, y)) spots.push([x, y]);
          if (!spots.length) continue;
          // ラインが揃う置き方を優先
          var best = null, bestScore = -1;
          spots.forEach(function (sp) {
            var bd = board.map(function (r) { return r.slice(); });
            item.s.forEach(function (c) { bd[sp[1] + c[1]][sp[0] + c[0]] = 1; });
            var full = 0;
            for (var i = 0; i < N; i++) {
              if (bd[i].every(Boolean)) full++;
              if (bd.every(function (r) { return r[i]; })) full++;
            }
            var s = full * 100 + rand(0, 10);
            if (s > bestScore) { bestScore = s; best = sp; }
          });
          popCells = [];
          item.s.forEach(function (c) {
            board[best[1] + c[1]][best[0] + c[0]] = item.c;
            popCells.push([best[0] + c[0], best[1] + c[1]]);
          });
          popT = 0.3;
          score += item.s.length * 10;
          tray[t] = { s: choice(SHAPES), c: choice(COLS) };
          placed = true;
          var rows = [], cols = [];
          for (var i2 = 0; i2 < N; i2++) {
            if (board[i2].every(Boolean)) rows.push(i2);
            if (board.every(function (r) { return r[i2]; })) cols.push(i2);
          }
          if (rows.length || cols.length) {
            var cleared = rows.length + cols.length;
            rows.forEach(function (ry) { board[ry] = Array(N).fill(null); });
            cols.forEach(function (cx) { board.forEach(function (r) { r[cx] = null; }); });
            score += cleared * 100;
            if (cleared >= 2) emit(cleared + 'ライン同時消し！');
          }
        }
        if (!placed) {
          failCount++;
          if (failCount >= 2) { emit('置けなくなった…スコア ' + score); reset(); }
        } else failCount = 0;
      },
      draw: function (g) {
        g.fillStyle = 'rgba(2,6,20,.85)';
        rr(g, BX - 8, BY - 8, N * CELL + 16, N * CELL + 16, 14); g.fill();
        for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
          var c = board[y][x];
          var isPop = popT > 0 && popCells.some(function (p) { return p[0] === x && p[1] === y; });
          var inset = isPop ? 0 : 2;
          g.fillStyle = c || 'rgba(255,255,255,.08)';
          rr(g, BX + x * CELL + inset, BY + y * CELL + inset, CELL - inset * 2, CELL - inset * 2, 7); g.fill();
          if (c) {
            g.fillStyle = 'rgba(255,255,255,.32)';
            g.fillRect(BX + x * CELL + 4, BY + y * CELL + 4, CELL - 8, 5);
          }
        }
        txt(g, 'つぎのブロック', W / 2, BY + N * CELL + 24, 12, '#cbd5e1');
        tray.forEach(function (item, i) {
          var ox = 150 + i * 90, oy = BY + N * CELL + 34;
          item.s.forEach(function (c) {
            g.fillStyle = item.c;
            rr(g, ox + c[0] * 13, oy + c[1] * 13, 11, 11, 3); g.fill();
          });
        });
      },
    };
  }

  /* ── マインスイーパ ── */
  function simMinesweeper(emit) {
    var COLS = 12, ROWS = 10, CELL = 27, BX = 78, BY = 52, MINES = 18;
    var NUMCOL = ['', '#38bdf8', '#4ade80', '#f87171', '#a78bfa', '#fb923c', '#2dd4bf', '#f472b6', '#e2e8f0'];
    var mine, open, flag, stepT, time, overT, started;
    function neighbors(x, y, fn) {
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        var nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < COLS && ny >= 0 && ny < ROWS) fn(nx, ny);
      }
    }
    function count(x, y) {
      var n = 0;
      neighbors(x, y, function (nx, ny) { if (mine[ny][nx]) n++; });
      return n;
    }
    function reveal(x, y) {
      if (open[y][x] || flag[y][x]) return;
      open[y][x] = true;
      if (count(x, y) === 0) neighbors(x, y, reveal);
    }
    function reset() {
      mine = Array.from({ length: ROWS }, function () { return Array(COLS).fill(false); });
      open = Array.from({ length: ROWS }, function () { return Array(COLS).fill(false); });
      flag = Array.from({ length: ROWS }, function () { return Array(COLS).fill(false); });
      var placed = 0;
      while (placed < MINES) {
        var x = irand(0, COLS - 1), y = irand(0, ROWS - 1);
        if (!mine[y][x] && !(x >= 5 && x <= 6 && y >= 4 && y <= 5)) { mine[y][x] = true; placed++; }
      }
      stepT = 0.5; time = 0; overT = 0; started = false;
      reveal(5, 4);
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        var flags = 0;
        flag.forEach(function (r) { r.forEach(function (f) { if (f) flags++; }); });
        this.hud = '💣 ' + (MINES - flags) + ' / ⏱ ' + Math.floor(time) + '秒';
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        time += dt;
        stepT -= dt;
        if (stepT > 0) return;
        stepT = rand(0.8, 1.3);
        // 論理手: 数字=旗数なら周囲安全 / 数字=未開数なら全部地雷
        var safe = [], minesFound = [];
        for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) {
          if (!open[y][x] || mine[y][x]) continue;
          var n = count(x, y);
          if (!n) continue;
          var hidden = [], fl = 0;
          neighbors(x, y, function (nx, ny) {
            if (flag[ny][nx]) fl++;
            else if (!open[ny][nx]) hidden.push([nx, ny]);
          });
          if (hidden.length && n === fl) safe = safe.concat(hidden);
          if (hidden.length && n - fl === hidden.length) minesFound = minesFound.concat(hidden);
        }
        if (minesFound.length && Math.random() < 0.55) {
          var mf = choice(minesFound);
          flag[mf[1]][mf[0]] = true;
          return;
        }
        if (safe.length) {
          var sf = choice(safe);
          reveal(sf[0], sf[1]);
        } else {
          // 推測: 地雷でない未開マスを優先的に開く（NPCは少し賢い）
          var cand = [];
          for (var y2 = 0; y2 < ROWS; y2++) for (var x2 = 0; x2 < COLS; x2++)
            if (!open[y2][x2] && !flag[y2][x2] && !mine[y2][x2]) cand.push([x2, y2]);
          if (cand.length) { var cc = choice(cand); reveal(cc[0], cc[1]); }
        }
        var openedSafe = 0;
        for (var y3 = 0; y3 < ROWS; y3++) for (var x3 = 0; x3 < COLS; x3++)
          if (open[y3][x3] && !mine[y3][x3]) openedSafe++;
        if (openedSafe >= COLS * ROWS - MINES) {
          emit('クリア！' + Math.floor(time) + '秒');
          overT = 3;
        }
      },
      draw: function (g) {
        for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) {
          var px = BX + x * CELL, py = BY + y * CELL;
          if (open[y][x]) {
            g.fillStyle = 'rgba(15,23,48,.95)';
            rr(g, px + 1, py + 1, CELL - 2, CELL - 2, 5); g.fill();
            var n = count(x, y);
            if (n) txt(g, String(n), px + CELL / 2, py + CELL / 2 + 1, 16, NUMCOL[n], 'center', 900);
          } else {
            var gr = g.createLinearGradient(px, py, px, py + CELL);
            gr.addColorStop(0, '#64748b'); gr.addColorStop(1, '#334155');
            g.fillStyle = gr;
            rr(g, px + 1, py + 1, CELL - 2, CELL - 2, 5); g.fill();
            if (flag[y][x]) txt(g, '🚩', px + CELL / 2, py + CELL / 2 + 1, 15, '#fff');
          }
        }
        if (overT > 0) txt(g, 'CLEAR!', W / 2, H / 2, 36, '#4ade80', 'center', 900);
      },
    };
  }

  /* ── オセロ ── */
  function simReversi(emit) {
    var N = 8, CELL = 38, BX = 88, BY = 50;
    var board, turn, moveT, overT, lastMove, flipT;
    var DIRS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
    function flips(bd, x, y, col) {
      if (bd[y][x]) return [];
      var out = [];
      DIRS.forEach(function (d) {
        var line = [], nx = x + d[0], ny = y + d[1];
        while (nx >= 0 && nx < N && ny >= 0 && ny < N && bd[ny][nx] === -col) {
          line.push([nx, ny]); nx += d[0]; ny += d[1];
        }
        if (line.length && nx >= 0 && nx < N && ny >= 0 && ny < N && bd[ny][nx] === col)
          out = out.concat(line);
      });
      return out;
    }
    function moves(bd, col) {
      var ms = [];
      for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
        var f = flips(bd, x, y, col);
        if (f.length) ms.push({ x: x, y: y, f: f });
      }
      return ms;
    }
    var WEIGHT = [
      [120, -20, 20, 5, 5, 20, -20, 120],
      [-20, -40, -5, -5, -5, -5, -40, -20],
      [20, -5, 15, 3, 3, 15, -5, 20],
      [5, -5, 3, 3, 3, 3, -5, 5],
      [5, -5, 3, 3, 3, 3, -5, 5],
      [20, -5, 15, 3, 3, 15, -5, 20],
      [-20, -40, -5, -5, -5, -5, -40, -20],
      [120, -20, 20, 5, 5, 20, -20, 120],
    ];
    function reset() {
      board = Array.from({ length: N }, function () { return Array(N).fill(0); });
      board[3][3] = 1; board[4][4] = 1; board[3][4] = -1; board[4][3] = -1;
      turn = -1; moveT = 1.2; overT = 0; lastMove = null; flipT = 0;
    }
    reset();
    function counts() {
      var b = 0, w = 0;
      board.forEach(function (r) { r.forEach(function (c) { if (c === -1) b++; else if (c === 1) w++; }); });
      return [b, w];
    }
    return {
      hud: '',
      update: function (dt) {
        var c = counts();
        this.hud = '⚫' + c[0] + ' - ' + c[1] + '⚪';
        flipT = Math.max(0, flipT - dt);
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        moveT -= dt;
        if (moveT > 0) return;
        moveT = rand(1.9, 2.7);
        var ms = moves(board, turn);
        if (!ms.length) {
          if (!moves(board, -turn).length) {
            overT = 3.6;
            emit(c[0] > c[1] ? 'NPCの勝ち！' + c[0] + '対' + c[1] : c[0] < c[1] ? 'NPC負け… ' + c[0] + '対' + c[1] : '引き分け！');
            return;
          }
          emit((turn === -1 ? 'NPC' : '相手') + 'はパス');
          turn = -turn;
          return;
        }
        ms.sort(function (a, b) {
          return (WEIGHT[b.y][b.x] + b.f.length * 2 + rand(0, 8)) -
                 (WEIGHT[a.y][a.x] + a.f.length * 2 + rand(0, 8));
        });
        var mv = ms[0];
        board[mv.y][mv.x] = turn;
        mv.f.forEach(function (f) { board[f[1]][f[0]] = turn; });
        lastMove = mv; flipT = 0.45;
        if ((mv.x === 0 || mv.x === 7) && (mv.y === 0 || mv.y === 7))
          emit((turn === -1 ? 'NPC' : '相手') + 'が角を取った！');
        else if (mv.f.length >= 6) emit(mv.f.length + '枚返し！');
        turn = -turn;
      },
      draw: function (g) {
        g.fillStyle = '#166534';
        rr(g, BX - 10, BY - 10, N * CELL + 20, N * CELL + 20, 14); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.5;
        for (var i = 0; i <= N; i++) {
          g.beginPath(); g.moveTo(BX + i * CELL, BY); g.lineTo(BX + i * CELL, BY + N * CELL); g.stroke();
          g.beginPath(); g.moveTo(BX, BY + i * CELL); g.lineTo(BX + N * CELL, BY + i * CELL); g.stroke();
        }
        var hint = overT > 0 ? [] : moves(board, turn);
        hint.forEach(function (m) {
          g.fillStyle = 'rgba(255,255,255,.28)';
          g.beginPath(); g.arc(BX + m.x * CELL + CELL / 2, BY + m.y * CELL + CELL / 2, 5, 0, 7); g.fill();
        });
        for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
          var v = board[y][x];
          if (!v) continue;
          var isFlip = flipT > 0 && lastMove && lastMove.f.some(function (f) { return f[0] === x && f[1] === y; });
          var sq = isFlip ? Math.abs(Math.cos(flipT / 0.45 * Math.PI)) : 1;
          var cx = BX + x * CELL + CELL / 2, cy = BY + y * CELL + CELL / 2;
          g.fillStyle = 'rgba(0,0,0,.35)';
          g.beginPath(); g.ellipse(cx, cy + 3, 15, 13, 0, 0, 7); g.fill();
          g.fillStyle = v === -1 ? '#1f2937' : '#f8fafc';
          g.beginPath(); g.ellipse(cx, cy, 15 * Math.max(0.15, sq), 15, 0, 0, 7); g.fill();
          g.fillStyle = v === -1 ? 'rgba(255,255,255,.28)' : 'rgba(0,0,0,.12)';
          g.beginPath(); g.ellipse(cx - 5, cy - 6, 6 * Math.max(0.15, sq), 4.5, -0.5, 0, 7); g.fill();
          if (lastMove && lastMove.x === x && lastMove.y === y) {
            g.strokeStyle = '#fbbf24'; g.lineWidth = 3;
            g.beginPath(); g.arc(cx, cy, 17, 0, 7); g.stroke();
          }
        }
        txt(g, turn === -1 ? '⚫ NPCの番' : '⚪ 相手の番', W / 2, BY + N * CELL + 24, 15, '#fff', 'center', 800);
        if (overT > 0) {
          var c = counts();
          txt(g, c[0] > c[1] ? 'NPC WIN!' : c[0] < c[1] ? 'NPC LOSE' : 'DRAW',
              W / 2, H / 2, 36, '#fde68a', 'center', 900);
        }
      },
    };
  }

  /* ── 将棋 ── */
  function simShogi(emit) {
    var N = 9, CELL = 33, BX = 92, BY = 46;
    var pieces, turn, moveT, captured, moveCount, overT, lastTo;
    function reset() {
      pieces = [];
      var back = ['香', '桂', '銀', '金', '玉', '金', '銀', '桂', '香'];
      back.forEach(function (k, x) {
        pieces.push({ x: x, y: 0, k: k, o: 1, p: false });
        pieces.push({ x: x, y: 8, k: k === '玉' ? '王' : k, o: -1, p: false });
      });
      pieces.push({ x: 1, y: 1, k: '飛', o: 1, p: false });
      pieces.push({ x: 7, y: 1, k: '角', o: 1, p: false });
      pieces.push({ x: 7, y: 7, k: '飛', o: -1, p: false });
      pieces.push({ x: 1, y: 7, k: '角', o: -1, p: false });
      for (var x = 0; x < 9; x++) {
        pieces.push({ x: x, y: 2, k: '歩', o: 1, p: false });
        pieces.push({ x: x, y: 6, k: '歩', o: -1, p: false });
      }
      turn = -1; moveT = 1.4; captured = { '-1': [], '1': [] };
      moveCount = 0; overT = 0; lastTo = null;
    }
    reset();
    function at(x, y) {
      return pieces.find(function (p) { return p.x === x && p.y === y; });
    }
    function pseudoMoves(p) {
      var fwd = p.o === -1 ? -1 : 1;
      var dirs = [];
      var k = p.p && (p.k === '歩' || p.k === '香' || p.k === '桂' || p.k === '銀') ? '金' : p.k;
      if (k === '歩') dirs = [[0, fwd]];
      else if (k === '金') dirs = [[0, fwd], [-1, fwd], [1, fwd], [-1, 0], [1, 0], [0, -fwd]];
      else if (k === '銀') dirs = [[0, fwd], [-1, fwd], [1, fwd], [-1, -fwd], [1, -fwd]];
      else if (k === '玉' || k === '王') dirs = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      else if (k === '桂') dirs = [[-1, fwd * 2], [1, fwd * 2]];
      var out = [];
      dirs.forEach(function (d) {
        var nx = p.x + d[0], ny = p.y + d[1];
        if (nx < 0 || nx > 8 || ny < 0 || ny > 8) return;
        var t = at(nx, ny);
        if (!t || t.o !== p.o) out.push([nx, ny]);
      });
      var slides = [];
      if (k === '香') slides = [[0, fwd]];
      else if (k === '角') slides = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
      else if (k === '飛') slides = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      if (p.p && k === '角') dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      if (p.p && k === '飛') dirs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
      dirs.forEach(function (d) {
        if (k !== '角' && k !== '飛') return;
        var nx = p.x + d[0], ny = p.y + d[1];
        if (nx < 0 || nx > 8 || ny < 0 || ny > 8) return;
        var t = at(nx, ny);
        if (!t || t.o !== p.o) out.push([nx, ny]);
      });
      slides.forEach(function (d) {
        var nx = p.x, ny = p.y;
        for (var s = 0; s < 8; s++) {
          nx += d[0]; ny += d[1];
          if (nx < 0 || nx > 8 || ny < 0 || ny > 8) break;
          var t = at(nx, ny);
          if (t && t.o === p.o) break;
          out.push([nx, ny]);
          if (t) break;
        }
      });
      return out;
    }
    return {
      hud: '',
      update: function (dt) {
        this.hud = moveCount + '手目';
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        moveT -= dt;
        if (moveT > 0) return;
        moveT = rand(2.0, 2.8);
        var mine = pieces.filter(function (p) { return p.o === turn; });
        var options = [];
        mine.forEach(function (p) {
          pseudoMoves(p).forEach(function (m) {
            var t = at(m[0], m[1]);
            var val = { '歩': 1, '香': 3, '桂': 3, '銀': 5, '金': 6, '角': 8, '飛': 10, '玉': 99, '王': 99 }[t ? t.k : ''] || 0;
            var advance = turn === -1 ? (p.y - m[1]) : (m[1] - p.y);
            options.push({ p: p, x: m[0], y: m[1], score: val * 10 + advance * 0.7 + rand(0, 4) });
          });
        });
        if (!options.length || moveCount > 160) { overT = 3; return; }
        options.sort(function (a, b) { return b.score - a.score; });
        var mv = options[0];
        var target = at(mv.x, mv.y);
        if (target) {
          pieces.splice(pieces.indexOf(target), 1);
          if (target.k !== '玉' && target.k !== '王') captured[String(turn)].push(target.k);
          if (target.k === '玉' || target.k === '王') {
            emit(turn === -1 ? 'NPCが玉を取った！勝ち！' : 'NPCの玉が取られた…');
            overT = 3.6;
          } else if (['飛', '角', '金'].indexOf(target.k) >= 0) {
            emit((turn === -1 ? 'NPC' : '相手') + 'が' + target.k + 'を取った');
          }
        }
        mv.p.x = mv.x; mv.p.y = mv.y;
        lastTo = [mv.x, mv.y];
        var inZone = turn === -1 ? mv.y <= 2 : mv.y >= 6;
        if (inZone && !mv.p.p && ['歩', '香', '桂', '銀', '角', '飛'].indexOf(mv.p.k) >= 0 && Math.random() < 0.75) {
          mv.p.p = true;
          if (mv.p.k === '飛' || mv.p.k === '角') emit((turn === -1 ? 'NPC' : '相手') + 'の' + mv.p.k + 'が成った！');
        }
        moveCount++;
        turn = -turn;
      },
      draw: function (g) {
        g.fillStyle = '#d9a45b';
        rr(g, BX - 10, BY - 10, N * CELL + 20, N * CELL + 20, 10); g.fill();
        g.strokeStyle = 'rgba(90,55,10,.7)'; g.lineWidth = 1.4;
        for (var i = 0; i <= N; i++) {
          g.beginPath(); g.moveTo(BX + i * CELL, BY); g.lineTo(BX + i * CELL, BY + N * CELL); g.stroke();
          g.beginPath(); g.moveTo(BX, BY + i * CELL); g.lineTo(BX + N * CELL, BY + i * CELL); g.stroke();
        }
        if (lastTo) {
          g.fillStyle = 'rgba(239,68,68,.35)';
          g.fillRect(BX + lastTo[0] * CELL, BY + lastTo[1] * CELL, CELL, CELL);
        }
        pieces.forEach(function (p) {
          var cx = BX + p.x * CELL + CELL / 2, cy = BY + p.y * CELL + CELL / 2;
          g.save();
          g.translate(cx, cy);
          if (p.o === 1) g.rotate(Math.PI);
          g.fillStyle = '#f5d9a8';
          g.beginPath();
          g.moveTo(0, -14); g.lineTo(11, -7); g.lineTo(13, 13); g.lineTo(-13, 13); g.lineTo(-11, -7);
          g.closePath(); g.fill();
          g.strokeStyle = 'rgba(90,55,10,.8)'; g.lineWidth = 1.2; g.stroke();
          var label = p.p ? ({ '歩': 'と', '香': '成香', '桂': '成桂', '銀': '成銀', '角': '馬', '飛': '龍' }[p.k] || p.k) : p.k;
          txt(g, label, 0, 2, label.length > 1 ? 12 : 17, p.p ? '#b91c1c' : '#292524', 'center', 900);
          g.restore();
        });
        txt(g, '相手の持ち駒', 46, BY + 8, 12, '#cbd5e1');
        txt(g, captured['1'].slice(-6).join(' ') || 'なし', 46, BY + 30, 14, '#fff');
        txt(g, 'NPCの持ち駒', W - 46, BY + N * CELL - 30, 12, '#cbd5e1');
        txt(g, captured['-1'].slice(-6).join(' ') || 'なし', W - 46, BY + N * CELL - 8, 14, '#fde68a');
        txt(g, turn === -1 ? '☗ NPCの番' : '☖ 相手の番', W / 2, BY + N * CELL + 26, 15, '#fff', 'center', 800);
      },
    };
  }

  /* ── 麻雀 ── */
  function simMajan(emit) {
    var SUITS = ['萬', '筒', '索'];
    var WINDS = ['東', '南', '西', '北'];
    var rivers, turn, discardT, dora, round, count, banner, bannerT, scores, overT;
    function tile() {
      if (Math.random() < 0.16) return { t: choice(WINDS.concat(['白', '發', '中'])), honor: true };
      return { t: irand(1, 9) + choice(SUITS), honor: false };
    }
    function reset() {
      rivers = [[], [], [], []]; turn = 0; discardT = 1.0;
      dora = tile(); round = choice(['東1局', '東2局', '東3局', '東4局', '南1局']);
      count = 0; banner = ''; bannerT = 0; overT = 0;
      scores = [25000, 25000, 25000, 25000];
    }
    reset();
    function drawTile(g, t, x, y, w, h, rot) {
      g.save();
      g.translate(x, y);
      if (rot) g.rotate(rot);
      g.fillStyle = '#f8fafc';
      rr(g, -w / 2, -h / 2, w, h, 3); g.fill();
      g.strokeStyle = 'rgba(15,23,42,.35)'; g.lineWidth = 1;
      rr(g, -w / 2, -h / 2, w, h, 3); g.stroke();
      var col = t.t.indexOf('中') >= 0 ? '#dc2626' : t.t.indexOf('發') >= 0 ? '#16a34a' : '#1e3a8a';
      if (t.honor) txt(g, t.t, 0, 1, h * 0.52, col, 'center', 900);
      else {
        txt(g, t.t[0], 0, -h * 0.2, h * 0.42, '#1e3a8a', 'center', 900);
        txt(g, t.t[1], 0, h * 0.24, h * 0.4, t.t[1] === '索' ? '#16a34a' : '#b91c1c', 'center', 900);
      }
      g.restore();
    }
    return {
      hud: '',
      update: function (dt) {
        this.hud = round + ' / 残り' + Math.max(0, 70 - count) + '枚';
        bannerT = Math.max(0, bannerT - dt);
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        discardT -= dt;
        if (discardT > 0) return;
        discardT = rand(1.7, 2.3);
        var t = tile();
        rivers[turn].push(t);
        count++;
        var who = ['NPC', '下家', '対面', '上家'][turn];
        var r = Math.random();
        if (r < 0.05) { banner = who + ' リーチ！'; bannerT = 2.2; emit(who + 'がリーチ！'); }
        else if (r < 0.1) { banner = who + ' ポン！'; bannerT = 1.8; }
        else if (r < 0.13) { banner = who + ' チー！'; bannerT = 1.8; }
        if (count >= 52) {
          var win = irand(0, 3);
          var pts = choice([2000, 3900, 5200, 8000, 12000]);
          banner = ['NPC', '下家', '対面', '上家'][win] + ' ツモ！' + pts + '点';
          bannerT = 3.4;
          emit(banner);
          overT = 3.6;
        }
        turn = (turn + 1) % 4;
      },
      draw: function (g) {
        g.fillStyle = '#14532d';
        rr(g, 56, 48, 368, 300, 18); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 2;
        rr(g, 56, 48, 368, 300, 18); g.stroke();
        // 中央
        g.fillStyle = 'rgba(2,6,20,.8)';
        rr(g, 196, 150, 88, 88, 12); g.fill();
        txt(g, round, 240, 172, 17, '#fff', 'center', 900);
        txt(g, 'ドラ', 218, 200, 12, '#cbd5e1');
        drawTile(g, dora, 258, 202, 26, 36, 0);
        txt(g, 'NPC ' + scores[0], 240, 226, 12, '#fde68a');
        // 河: 下(NPC) 上(対面) 左(上家) 右(下家)
        rivers[0].forEach(function (t, i) {
          drawTile(g, t, 158 + (i % 6) * 33, 262 + Math.floor(i / 6) * 40, 29, 38, 0);
        });
        rivers[2].forEach(function (t, i) {
          drawTile(g, t, 322 - (i % 6) * 33, 138 - Math.floor(i / 6) * 40, 29, 38, Math.PI);
        });
        rivers[3].forEach(function (t, i) {
          drawTile(g, t, 112 + Math.floor(i / 6) * 40, 268 - (i % 6) * 33, 29, 38, Math.PI / 2);
        });
        rivers[1].forEach(function (t, i) {
          drawTile(g, t, 368 - Math.floor(i / 6) * 40, 132 + (i % 6) * 33, 29, 38, -Math.PI / 2);
        });
        txt(g, 'NPC', 240, 340, 14, turn === 0 ? '#fde68a' : '#cbd5e1', 'center', 900);
        txt(g, '対面', 240, 60, 14, turn === 2 ? '#fde68a' : '#cbd5e1', 'center', 900);
        txt(g, '上家', 72, 200, 14, turn === 3 ? '#fde68a' : '#cbd5e1', 'center', 900);
        txt(g, '下家', 408, 200, 14, turn === 1 ? '#fde68a' : '#cbd5e1', 'center', 900);
        if (bannerT > 0) {
          g.fillStyle = 'rgba(185,28,28,.92)';
          rr(g, 130, 108, 220, 44, 12); g.fill();
          txt(g, banner, 240, 131, 21, '#fff', 'center', 900);
        }
      },
    };
  }

  /* ── カード系共通 ── */
  function drawCard(g, x, y, w, h, face, color, rot) {
    g.save();
    g.translate(x, y);
    if (rot) g.rotate(rot);
    g.fillStyle = 'rgba(0,0,0,.35)';
    rr(g, -w / 2 + 3, -h / 2 + 4, w, h, 8); g.fill();
    g.fillStyle = color || '#f8fafc';
    rr(g, -w / 2, -h / 2, w, h, 8); g.fill();
    g.strokeStyle = 'rgba(15,23,42,.3)'; g.lineWidth = 1.5;
    rr(g, -w / 2, -h / 2, w, h, 8); g.stroke();
    face(g, w, h);
    g.restore();
  }
  function playerTag(g, x, y, name, count, active) {
    g.fillStyle = active ? 'rgba(251,191,36,.92)' : 'rgba(4,6,18,.8)';
    rr(g, x - 52, y - 16, 104, 32, 16); g.fill();
    txt(g, name + ' 🂠' + count, x, y + 1, 14, active ? '#292524' : '#fff', 'center', 800);
  }

  function simDaihugou(emit) {
    var SUITS = ['♠', '♥', '♦', '♣'];
    var RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
    var hands, field, turn, playT, banner, bannerT, finished;
    function reset() {
      hands = [13, 13, 13, 13]; field = []; turn = 0;
      playT = 1.2; banner = ''; bannerT = 0; finished = [];
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        this.hud = '大富豪';
        bannerT = Math.max(0, bannerT - dt);
        playT -= dt;
        if (playT > 0) return;
        playT = rand(2.0, 2.8);
        if (hands[turn] <= 0) { turn = (turn + 1) % 4; return; }
        var who = ['NPC', 'プレイヤー2', 'プレイヤー3', 'プレイヤー4'][turn];
        if (Math.random() < 0.18 && field.length) {
          banner = who + ' パス'; bannerT = 1.6;
        } else {
          var n = Math.random() < 0.3 ? 2 : 1;
          n = Math.min(n, hands[turn]);
          var rank = choice(RANKS);
          field = [];
          for (var i = 0; i < n; i++) field.push({ s: choice(SUITS), r: rank });
          hands[turn] -= n;
          if (rank === '8') { banner = '8切り！'; bannerT = 2; emit(who + 'の8切り！'); field = []; }
          else if (rank === '2') { banner = who + ' 2出し！'; bannerT = 1.8; }
          if (hands[turn] === 1) { banner = who + ' あと1枚！'; bannerT = 2; emit(who + 'があと1枚！'); }
          if (hands[turn] <= 0) {
            finished.push(turn);
            banner = who + ' 上がり！' + finished.length + '位';
            bannerT = 2.6;
            emit(banner);
            if (finished.length >= 3) { reset(); return; }
          }
        }
        turn = (turn + 1) % 4;
        if (hands.every(function (h) { return h <= 3; }) && Math.random() < 0.2) reset();
      },
      draw: function (g) {
        playerTag(g, 240, 66, 'P3', hands[2], turn === 2);
        playerTag(g, 76, 200, 'P4', hands[3], turn === 3);
        playerTag(g, 404, 200, 'P2', hands[1], turn === 1);
        playerTag(g, 240, 334, 'NPC', hands[0], turn === 0);
        if (!field.length) txt(g, '場は空', 240, 200, 17, 'rgba(255,255,255,.6)');
        field.forEach(function (c, i) {
          var x = 240 + (i - (field.length - 1) / 2) * 58;
          drawCard(g, x, 198, 54, 78, function (gg) {
            var col = (c.s === '♥' || c.s === '♦') ? '#dc2626' : '#1f2937';
            txt(gg, c.r, -14, -26, 19, col, 'center', 900);
            txt(gg, c.s, 0, 8, 34, col);
          }, '#f8fafc', (i - 0.5) * 0.06);
        });
        // NPCの手札（裏向き扇）
        for (var i = 0; i < Math.min(hands[0], 10); i++) {
          drawCard(g, 168 + i * 16, 306, 34, 48, function (gg) {
            gg.fillStyle = '#1d4ed8';
            rr(gg, -13, -20, 26, 40, 5); gg.fill();
          }, '#f8fafc', (i - 4.5) * 0.05);
        }
        if (bannerT > 0) {
          g.fillStyle = 'rgba(185,28,28,.92)';
          rr(g, 140, 96, 200, 40, 12); g.fill();
          txt(g, banner, 240, 117, 18, '#fff', 'center', 900);
        }
      },
    };
  }

  function simUno(emit) {
    var COLS = ['#ef4444', '#22c55e', '#3b82f6', '#eab308'];
    var NAMES = ['赤', '緑', '青', '黄'];
    var hands, top, turn, playT, banner, bannerT, dir;
    function newCard() {
      var r = Math.random();
      if (r < 0.08) return { c: -1, v: '+4' };
      if (r < 0.14) return { c: irand(0, 3), v: '⊘' };
      if (r < 0.2) return { c: irand(0, 3), v: '+2' };
      if (r < 0.25) return { c: irand(0, 3), v: '⇄' };
      return { c: irand(0, 3), v: String(irand(0, 9)) };
    }
    function reset() {
      hands = [7, 7, 7, 7]; top = newCard(); if (top.c < 0) top.c = 0;
      turn = 0; playT = 1.2; banner = ''; bannerT = 0; dir = 1;
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        this.hud = '現在の色: ' + NAMES[top.c];
        bannerT = Math.max(0, bannerT - dt);
        playT -= dt;
        if (playT > 0) return;
        playT = rand(1.9, 2.7);
        var who = ['NPC', 'P2', 'P3', 'P4'][turn];
        if (Math.random() < 0.16) {
          hands[turn]++;
          banner = who + ' ドロー'; bannerT = 1.5;
        } else {
          top = newCard();
          hands[turn] = Math.max(0, hands[turn] - 1);
          if (top.v === '+4') {
            top.c = irand(0, 3);
            banner = 'ドロー4！色は' + NAMES[top.c]; bannerT = 2.4;
            emit(who + 'のドロー4！');
            hands[(turn + dir + 4) % 4] += 4;
          } else if (top.v === '+2') {
            banner = who + ' ドロー2！'; bannerT = 1.8;
            hands[(turn + dir + 4) % 4] += 2;
          } else if (top.v === '⊘') { banner = who + ' スキップ！'; bannerT = 1.8; }
          else if (top.v === '⇄') { dir = -dir; banner = 'リバース！'; bannerT = 1.8; }
          if (hands[turn] === 1) { banner = who + ' UNO!'; bannerT = 2.2; emit(who + 'がUNO宣言！'); }
          if (hands[turn] <= 0) {
            emit(who + 'の上がり！');
            reset(); return;
          }
        }
        turn = (turn + dir + 4) % 4;
      },
      draw: function (g) {
        playerTag(g, 240, 66, 'P3', hands[2], turn === 2);
        playerTag(g, 76, 200, 'P4', hands[3], turn === 3);
        playerTag(g, 404, 200, 'P2', hands[1], turn === 1);
        playerTag(g, 240, 334, 'NPC', hands[0], turn === 0);
        drawCard(g, 176, 198, 56, 82, function (gg) {
          gg.fillStyle = '#1f2937';
          rr(gg, -22, -35, 44, 70, 7); gg.fill();
          txt(gg, 'UNO', 0, 0, 17, '#f87171', 'center', 900);
        }, '#f8fafc', -0.08);
        drawCard(g, 268, 198, 62, 90, function (gg) {
          gg.fillStyle = 'rgba(255,255,255,.92)';
          gg.beginPath(); gg.ellipse(0, 0, 24, 34, 0.5, 0, 7); gg.fill();
          txt(gg, top.v, 0, 1, top.v.length > 1 ? 30 : 40, COLS[top.c], 'center', 900);
        }, COLS[top.c], 0.05);
        txt(g, dir === 1 ? '↻' : '↺', 356, 198, 40, 'rgba(255,255,255,.75)');
        if (bannerT > 0) {
          g.fillStyle = 'rgba(185,28,28,.92)';
          rr(g, 130, 96, 220, 40, 12); g.fill();
          txt(g, banner, 240, 117, 18, '#fff', 'center', 900);
        }
      },
    };
  }

  function simHanahuda(emit) {
    var FLOWERS = [
      ['松', '🎍', '#166534'], ['梅', '🌸', '#db2777'], ['桜', '🌸', '#f472b6'],
      ['藤', '💜', '#7c3aed'], ['菖蒲', '🪻', '#2563eb'], ['牡丹', '🌺', '#dc2626'],
      ['萩', '🍂', '#b45309'], ['芒', '🌾', '#a16207'], ['菊', '🌼', '#eab308'],
      ['紅葉', '🍁', '#ea580c'], ['柳', '🌿', '#15803d'], ['桐', '🪷', '#9333ea'],
    ];
    var field, scores, turn, playT, banner, bannerT, caps;
    function reset() {
      field = [];
      var used = {};
      while (field.length < 8) {
        var m = irand(0, 11);
        if (used[m]) continue;
        used[m] = true; field.push(m);
      }
      scores = [0, 0]; caps = [[], []]; turn = 0;
      playT = 1.4; banner = ''; bannerT = 0;
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        this.hud = 'NPC ' + scores[0] + '点 - ' + scores[1] + '点 相手';
        bannerT = Math.max(0, bannerT - dt);
        playT -= dt;
        if (playT > 0) return;
        playT = rand(2.2, 3.0);
        var who = turn === 0 ? 'NPC' : '相手';
        if (field.length && Math.random() < 0.72) {
          var idx = irand(0, field.length - 1);
          var m = field.splice(idx, 1)[0];
          caps[turn].push(m);
          var pts = irand(1, 5);
          scores[turn] += pts;
          banner = who + ' ' + FLOWERS[m][0] + 'を取った！';
          bannerT = 1.9;
          if (caps[turn].length === 5) emit(who + 'が役に近づいてる');
        } else {
          field.push(irand(0, 11));
          banner = who + ' 場に流した'; bannerT = 1.5;
        }
        if (caps[0].length + caps[1].length >= 10) {
          emit(scores[0] >= scores[1] ? 'NPCの勝ち！' + scores[0] + '点' : '相手の勝ち ' + scores[1] + '点');
          reset(); return;
        }
        turn = 1 - turn;
      },
      draw: function (g) {
        playerTag(g, 240, 66, '相手', caps[1].length, turn === 1);
        playerTag(g, 240, 334, 'NPC', caps[0].length, turn === 0);
        txt(g, '場札', 240, 96, 13, '#cbd5e1');
        field.forEach(function (m, i) {
          var x = 128 + (i % 4) * 76, y = 142 + Math.floor(i / 4) * 96;
          drawCard(g, x, y, 52, 80, function (gg) {
            txt(gg, FLOWERS[m][1], 0, -12, 30, '#fff');
            txt(gg, FLOWERS[m][0], 0, 24, 17, '#fff', 'center', 900);
            txt(gg, (m + 1) + '月', 0, -32, 12, 'rgba(255,255,255,.85)');
          }, FLOWERS[m][2], 0);
        });
        if (bannerT > 0) {
          g.fillStyle = 'rgba(185,28,28,.92)';
          rr(g, 130, 282, 220, 38, 12); g.fill();
          txt(g, banner, 240, 302, 17, '#fff', 'center', 900);
        }
      },
    };
  }

  /* ── RPGバトル ── */
  function simRpg(emit) {
    var ENEMIES = [
      ['👾', 'スライム'], ['🦇', 'コウモリ'], ['🐺', 'オオカミ'], ['🧌', 'トロル'],
      ['🐉', 'ドラゴン'], ['👹', 'オニ'], ['🦂', 'サソリ'], ['👻', 'ゴースト'],
    ];
    var level, enemy, enemyHp, enemyMax, partyHp, turnT, anim, dmgTexts, wins;
    function newEnemy() {
      var e = choice(ENEMIES);
      enemyMax = 60 + level * 22 + irand(0, 30);
      enemyHp = enemyMax;
      enemy = { emoji: e[0], name: e[1] + ' Lv' + (level + irand(0, 2)) };
    }
    function reset() {
      level = 1; partyHp = [120, 90]; turnT = 1.0;
      anim = null; dmgTexts = []; wins = 0;
      newEnemy();
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        this.hud = 'Lv' + level + ' / ' + wins + '勝';
        dmgTexts.forEach(function (d) { d.y -= 42 * dt; d.t -= dt; });
        dmgTexts = dmgTexts.filter(function (d) { return d.t > 0; });
        if (anim) { anim.t -= dt; if (anim.t <= 0) anim = null; }
        turnT -= dt;
        if (turnT > 0) return;
        turnT = rand(1.4, 1.9);
        if (Math.random() < 0.62) {
          var who = irand(0, 1);
          var crit = Math.random() < 0.15;
          var dmg = irand(14, 30) + level * 3;
          if (crit) dmg *= 2;
          enemyHp -= dmg;
          anim = { who: who, t: 0.45 };
          dmgTexts.push({ x: 340 + rand(-24, 24), y: 128, t: 1.0, s: String(dmg), c: crit ? '#fbbf24' : '#fff' });
          if (crit) emit('会心の一撃！' + dmg + 'ダメージ');
          if (enemyHp <= 0) {
            wins++;
            emit(enemy.name + 'を倒した！');
            if (wins % 3 === 0) { level++; partyHp = [120 + level * 12, 90 + level * 10]; emit('レベルアップ！Lv' + level); }
            newEnemy();
            turnT = 1.6;
          }
        } else {
          var target = irand(0, 1);
          var edmg = irand(6, 16) + level;
          partyHp[target] -= edmg;
          anim = { who: 2, t: 0.45 };
          dmgTexts.push({ x: 108 + target * 8, y: 150 + target * 74, t: 1.0, s: String(edmg), c: '#f87171' });
          if (partyHp[target] <= 30 && partyHp[target] > 0) {
            partyHp[target] += 46;
            dmgTexts.push({ x: 108, y: 130 + target * 74, t: 1.0, s: '回復+46', c: '#4ade80' });
          }
          if (partyHp[0] <= 0 && partyHp[1] <= 0) { emit('全滅…でも再挑戦！'); reset(); }
        }
      },
      draw: function (g) {
        // 地面
        g.fillStyle = 'rgba(20,40,24,.85)';
        g.beginPath(); g.ellipse(240, 322, 260, 44, 0, 0, 7); g.fill();
        // 敵
        var ex = 348 + (anim && anim.who === 2 ? -34 * Math.sin(anim.t / 0.45 * Math.PI) : 0);
        var bob = Math.sin(performance.now() / 380) * 5;
        txt(g, enemy.emoji, ex, 168 + bob, 96, '#fff');
        txt(g, enemy.name, 348, 84, 16, '#fff', 'center', 800);
        bar(g, 278, 96, 140, 12, enemyHp / enemyMax, '#ef4444');
        txt(g, Math.max(0, enemyHp) + ' / ' + enemyMax, 348, 102, 11, '#fff');
        // 味方
        var party = [['🧙', 'NPC'], ['⚔️', '仲間']];
        party.forEach(function (p, i) {
          var px = 104 + (anim && anim.who === i ? 40 * Math.sin(anim.t / 0.45 * Math.PI) : 0);
          var py = 158 + i * 84;
          txt(g, p[0], px, py, 56, '#fff');
          txt(g, p[1], 104, py - 44, 14, '#cbd5e1', 'center', 800);
          bar(g, 54, py + 32, 100, 10, partyHp[i] / (120 + level * 12), '#4ade80');
        });
        dmgTexts.forEach(function (d) {
          txt(g, d.s, d.x, d.y, 24, d.c, 'center', 900);
        });
      },
    };
  }

  /* ── 育成 ── */
  function simCaring(emit) {
    var PETS = ['🐱', '🐶', '🐰', '🐹', '🦊'];
    var pet, x, y, tx, ty, action, actionT, params, hearts, age;
    function reset() {
      pet = choice(PETS);
      x = 240; y = 230; tx = 240; ty = 230;
      action = 'walk'; actionT = 2;
      params = { food: 62, mood: 58, love: 44 };
      hearts = []; age = irand(3, 30);
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        this.hud = pet + ' ' + age + '日目';
        actionT -= dt;
        hearts.forEach(function (h) { h.y -= 30 * dt; h.t -= dt; });
        hearts = hearts.filter(function (h) { return h.t > 0; });
        params.food = clamp(params.food - dt * 0.55, 8, 100);
        params.mood = clamp(params.mood - dt * 0.4, 8, 100);
        if (actionT <= 0) {
          var acts = ['walk', 'walk', 'eat', 'pet', 'play', 'sleep'];
          action = choice(acts);
          actionT = rand(2.6, 4.2);
          if (action === 'walk' || action === 'play') { tx = rand(110, 370); ty = rand(190, 300); }
          if (action === 'eat') { params.food = clamp(params.food + 34, 0, 100); emit('ごはんをあげてる'); }
          if (action === 'pet') {
            params.love = clamp(params.love + 9, 0, 100);
            params.mood = clamp(params.mood + 16, 0, 100);
            for (var i = 0; i < 5; i++)
              hearts.push({ x: x + rand(-30, 30), y: y - 44, t: rand(0.9, 1.5) });
            emit('なでなで中…ごきげん♪');
          }
          if (action === 'sleep') emit('すやすや寝てる');
        }
        if (action === 'walk' || action === 'play') {
          var dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy);
          var sp = action === 'play' ? 96 : 52;
          if (d > 6) { x += dx / d * sp * dt; y += dy / d * sp * dt; }
          else actionT = Math.min(actionT, 0.4);
        }
        if (params.love >= 99) { age++; params.love = 55; emit(age + '日目に成長！'); }
      },
      draw: function (g) {
        // 部屋
        g.fillStyle = 'rgba(88,52,32,.9)';
        g.fillRect(40, 262, 400, 86);
        g.fillStyle = 'rgba(255,220,180,.14)';
        g.fillRect(40, 52, 400, 210);
        g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 2;
        rr(g, 40, 52, 400, 296, 14); g.stroke();
        // 窓・家具
        g.fillStyle = '#7dd3fc'; rr(g, 66, 76, 92, 84, 8); g.fill();
        txt(g, '☀️', 112, 104, 34, '#fff');
        txt(g, '🛋️', 392, 244, 52, '#fff');
        txt(g, '🪴', 72, 250, 40, '#fff');
        txt(g, '🧶', 150, 312, 30, '#fff');
        if (action === 'eat') txt(g, '🍚', x + 52, y + 26, 36, '#fff');
        var bounce = (action === 'play') ? Math.abs(Math.sin(performance.now() / 140)) * 16
                   : (action === 'walk') ? Math.abs(Math.sin(performance.now() / 200)) * 6
                   : Math.sin(performance.now() / 600) * 3;
        g.fillStyle = 'rgba(0,0,0,.3)';
        g.beginPath(); g.ellipse(x, y + 40, 34, 9, 0, 0, 7); g.fill();
        txt(g, pet, x, y - bounce, 72, '#fff');
        if (action === 'sleep') txt(g, '💤', x + 42, y - 52, 28, '#fff');
        if (action === 'pet') txt(g, '🖐️', x + 30, y - 48, 32, '#fff');
        hearts.forEach(function (h) { txt(g, '💖', h.x, h.y, 20, '#fff'); });
        // パラメータ
        var rows = [['🍚 おなか', params.food, '#fb923c'], ['😊 ごきげん', params.mood, '#f472b6'], ['💖 なつき', params.love, '#ef4444']];
        rows.forEach(function (r, i) {
          txt(g, r[0], 452, 84 + i * 34, 13, '#fff', 'right', 800);
          bar(g, 330, 96 + i * 34, 122, 10, r[1] / 100, r[2]);
        });
      },
    };
  }

  /* ── ASMR工房 ── */
  function simAsmr(emit) {
    var MATS = [['🟢', 'スライム', '#4ade80'], ['🏖️', '砂', '#facc15'], ['🧽', 'スポンジ', '#f9a8d4'], ['🫧', '泡', '#7dd3fc']];
    var idx, matT, phase;
    function reset() { idx = 0; matT = 7; phase = 0; }
    reset();
    return {
      hud: '',
      update: function (dt) {
        phase += dt;
        matT -= dt;
        if (matT <= 0) {
          matT = 7;
          idx = (idx + 1) % MATS.length;
          emit(MATS[idx][1] + 'を触ってる');
        }
        this.hud = MATS[idx][1];
      },
      draw: function (g) {
        var m = MATS[idx];
        txt(g, m[0] + ' ' + m[1], 240, 78, 24, '#fff', 'center', 900);
        var squish = 1 + Math.sin(phase * 2.4) * 0.16;
        g.fillStyle = m[2];
        g.globalAlpha = 0.9;
        g.beginPath();
        g.ellipse(240, 208, 104 * squish, 72 / squish, 0, 0, 7);
        g.fill();
        g.globalAlpha = 1;
        g.fillStyle = 'rgba(255,255,255,.45)';
        g.beginPath();
        g.ellipse(204, 172, 34 * squish, 18, -0.5, 0, 7);
        g.fill();
        var handY = 128 + Math.abs(Math.sin(phase * 2.4)) * 26;
        txt(g, '🖐️', 268, handY, 46, '#fff');
        // 波形
        g.strokeStyle = '#67e8f9'; g.lineWidth = 3;
        g.beginPath();
        for (var x = 60; x <= 420; x += 4) {
          var amp = 16 * Math.abs(Math.sin(phase * 2.4)) + 3;
          var y = 316 + Math.sin(x * 0.09 + phase * 9) * amp * Math.sin(x * 0.013);
          if (x === 60) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
        txt(g, '🎧 ASMR', 240, 342, 14, '#cbd5e1');
      },
    };
  }

  /* ── 太鼓 ── */
  function simTaiko(emit) {
    var notes, spawnT, combo, soul, judge, judgeT, score, beat;
    function reset() {
      notes = []; spawnT = 0.4; combo = 0; soul = 0.25;
      judge = ''; judgeT = 0; score = 0; beat = 0;
    }
    reset();
    var JUDGE_X = 118, LANE_Y = 196, SPEED = 252;
    return {
      hud: '',
      update: function (dt) {
        this.hud = 'SCORE ' + score + ' / ' + combo + 'コンボ';
        judgeT = Math.max(0, judgeT - dt);
        spawnT -= dt;
        if (spawnT <= 0) {
          beat++;
          // 拍に乗せたパターン（休符あり）
          var pat = choice([[0], [0, 0.5], [0, 0.25, 0.5], [], [0, 0.75], [0, 0.5, 0.75]]);
          pat.forEach(function (off) {
            notes.push({ x: 520 + off * SPEED * 0.5, don: Math.random() < 0.62, hit: false, fly: 0 });
          });
          spawnT = 0.5;
        }
        notes.forEach(function (n) {
          if (n.fly > 0) { n.fly += dt; n.x += 130 * dt; }
          else {
            n.x -= SPEED * dt;
            if (!n.hit && n.x <= JUDGE_X) {
              n.hit = true;
              if (Math.random() < 0.94) {
                n.fly = 0.001;
                combo++;
                score += n.don ? 300 : 300;
                soul = clamp(soul + 0.012, 0, 1);
                judge = Math.random() < 0.78 ? '良' : '可';
                judgeT = 0.4;
                if (combo > 0 && combo % 50 === 0) emit(combo + 'コンボ！');
                if (soul >= 1) { emit('魂ゲージMAX！ノルマクリア'); soul = 0.55; }
              } else {
                combo = 0;
                judge = '不可'; judgeT = 0.4;
                soul = clamp(soul - 0.03, 0, 1);
              }
            }
          }
        });
        notes = notes.filter(function (n) { return n.x > 30 && n.fly < 0.8; });
      },
      draw: function (g) {
        // レーン
        g.fillStyle = 'rgba(30,20,14,.92)';
        g.fillRect(0, LANE_Y - 46, W, 92);
        g.fillStyle = 'rgba(255,255,255,.1)';
        g.fillRect(0, LANE_Y - 46, W, 3);
        g.fillRect(0, LANE_Y + 43, W, 3);
        // 判定円
        g.strokeStyle = '#f8fafc'; g.lineWidth = 4;
        g.beginPath(); g.arc(JUDGE_X, LANE_Y, 34, 0, 7); g.stroke();
        g.strokeStyle = 'rgba(248,250,252,.4)'; g.lineWidth = 2;
        g.beginPath(); g.arc(JUDGE_X, LANE_Y, 25, 0, 7); g.stroke();
        notes.forEach(function (n) {
          var y = LANE_Y - (n.fly > 0 ? n.fly * 240 : 0);
          g.fillStyle = n.don ? '#ef4444' : '#38bdf8';
          g.beginPath(); g.arc(n.x, y, 27, 0, 7); g.fill();
          g.fillStyle = '#fff8e7';
          g.beginPath(); g.arc(n.x, y, 17, 0, 7); g.fill();
          txt(g, n.don ? 'ドン' : 'カツ', n.x, y + 1, 13, '#292524', 'center', 900);
        });
        if (judgeT > 0) {
          txt(g, judge, JUDGE_X, LANE_Y - 66, 30,
              judge === '良' ? '#fbbf24' : judge === '可' ? '#e2e8f0' : '#64748b', 'center', 900);
        }
        txt(g, '🐱', 52, 108, 48, '#fff');
        txt(g, 'にゃん太', 52, 142, 13, '#cbd5e1');
        // 魂ゲージ
        txt(g, '魂', 92, 108, 16, '#fde68a', 'center', 900);
        bar(g, 112, 100, 300, 16, soul, soul > 0.72 ? '#f59e0b' : '#38bdf8');
        txt(g, combo + ' コンボ', 240, 292, 26, '#fff', 'center', 900);
        txt(g, '🥁 太鼓の超人', 240, 330, 15, '#cbd5e1');
      },
    };
  }

  /* ── レーン音ゲー共通（スターリズム/バンドスタジオ） ── */
  function simLanes(emit, laneCount, label, wave) {
    var notes, spawnT, combo, score, flashes, judge, judgeT;
    var LANE_W = laneCount === 4 ? 62 : 52;
    var BX = (W - LANE_W * laneCount) / 2;
    var HIT_Y = wave ? 282 : 306;
    var COLORS = ['#f472b6', '#38bdf8', '#4ade80', '#fbbf24', '#a78bfa'];
    function reset() {
      notes = []; spawnT = 0.3; combo = 0; score = 0;
      flashes = Array(laneCount).fill(0); judge = ''; judgeT = 0;
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        this.hud = 'SCORE ' + score + ' / ' + combo + 'コンボ';
        judgeT = Math.max(0, judgeT - dt);
        flashes = flashes.map(function (f) { return Math.max(0, f - dt * 3); });
        spawnT -= dt;
        if (spawnT <= 0) {
          spawnT = choice([0.42, 0.42, 0.84, 0.21]);
          var lane = irand(0, laneCount - 1);
          notes.push({ lane: lane, y: 30, hit: false });
          if (Math.random() < 0.16) {
            var lane2 = (lane + irand(1, laneCount - 1)) % laneCount;
            notes.push({ lane: lane2, y: 30, hit: false });
          }
        }
        var SPEED = 300;
        notes.forEach(function (n) {
          n.y += SPEED * dt;
          if (!n.hit && n.y >= HIT_Y) {
            n.hit = true;
            if (Math.random() < 0.95) {
              combo++; score += 300;
              flashes[n.lane] = 1;
              judge = Math.random() < 0.8 ? 'PERFECT' : 'GREAT';
              judgeT = 0.35;
              if (combo > 0 && combo % 50 === 0) emit(combo + 'コンボ！');
            } else {
              combo = 0; judge = 'MISS'; judgeT = 0.35;
            }
          }
        });
        notes = notes.filter(function (n) { return n.y < HIT_Y + 26; });
      },
      draw: function (g) {
        for (var i = 0; i < laneCount; i++) {
          var x = BX + i * LANE_W;
          g.fillStyle = i % 2 ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.11)';
          g.fillRect(x, TOP, LANE_W, HIT_Y - TOP + 30);
          if (flashes[i] > 0) {
            g.fillStyle = COLORS[i];
            g.globalAlpha = flashes[i] * 0.4;
            g.fillRect(x, TOP, LANE_W, HIT_Y - TOP + 30);
            g.globalAlpha = 1;
          }
          g.strokeStyle = COLORS[i]; g.lineWidth = 3;
          g.beginPath();
          g.ellipse(x + LANE_W / 2, HIT_Y, LANE_W / 2 - 7, 11, 0, 0, 7);
          g.stroke();
        }
        notes.forEach(function (n) {
          if (n.hit) return;
          var x = BX + n.lane * LANE_W + LANE_W / 2;
          g.fillStyle = COLORS[n.lane];
          g.beginPath(); g.ellipse(x, n.y, LANE_W / 2 - 8, 11, 0, 0, 7); g.fill();
          g.fillStyle = 'rgba(255,255,255,.75)';
          g.beginPath(); g.ellipse(x, n.y - 2, LANE_W / 2 - 15, 5, 0, 0, 7); g.fill();
        });
        if (judgeT > 0) {
          txt(g, judge, W / 2, 150, 26,
              judge === 'PERFECT' ? '#fbbf24' : judge === 'MISS' ? '#64748b' : '#e2e8f0', 'center', 900);
        }
        txt(g, combo + ' コンボ', W / 2, wave ? 322 : 342, 20, '#fff', 'center', 900);
        if (wave) {
          g.strokeStyle = '#f472b6'; g.lineWidth = 2.5;
          g.beginPath();
          var t = performance.now() / 1000;
          for (var x2 = 40; x2 <= 440; x2 += 4) {
            var y2 = 342 + Math.sin(x2 * 0.07 + t * 8) * 9 * Math.abs(Math.sin(t * 2.2));
            if (x2 === 40) g.moveTo(x2, y2); else g.lineTo(x2, y2);
          }
          g.stroke();
        }
        txt(g, label, 66, 92, 15, '#cbd5e1', 'center', 800);
      },
    };
  }

  /* ── まじょねこサバイバーズ ── */
  function simSurvivors(emit) {
    var px, py, pvx, pvy, enemies, shots, gems, spawnT, shotT, level, exp, kills, time, hp;
    function reset() {
      px = 240; py = 200; pvx = 0; pvy = 0;
      enemies = []; shots = []; gems = [];
      spawnT = 0.4; shotT = 0.3; level = 1; exp = 0; kills = 0; time = 0; hp = 100;
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        time += dt;
        var mm = Math.floor(time / 60), ss = Math.floor(time % 60);
        this.hud = 'Lv' + level + ' / ' + mm + ':' + (ss < 10 ? '0' : '') + ss + ' / ' + kills + '体';
        // プレイヤー移動（敵から逃げつつ徘徊）
        var ax = Math.sin(time * 0.7) * 60, ay = Math.cos(time * 0.53) * 60;
        enemies.forEach(function (e) {
          var dx = px - e.x, dy = py - e.y, d = Math.hypot(dx, dy);
          if (d < 110 && d > 0) { ax += dx / d * 190; ay += dy / d * 190; }
        });
        pvx += ax * dt * 3; pvy += ay * dt * 3;
        pvx *= 0.92; pvy *= 0.92;
        px = clamp(px + pvx * dt, 36, W - 36);
        py = clamp(py + pvy * dt, 76, H - 30);
        spawnT -= dt;
        if (spawnT <= 0 && enemies.length < 26) {
          spawnT = Math.max(0.35, 1.1 - time * 0.006);
          var a = rand(0, Math.PI * 2);
          enemies.push({
            x: clamp(px + Math.cos(a) * 248, 16, W - 16),
            y: clamp(py + Math.sin(a) * 196, 56, H - 16),
            hp: 4 + Math.floor(level / 2), emoji: choice(['👾', '🦇', '👻', '🕷️', '🧟']),
            sp: rand(58, 88),
          });
        }
        enemies.forEach(function (e) {
          var dx = px - e.x, dy = py - e.y, d = Math.hypot(dx, dy) || 1;
          e.x += dx / d * e.sp * dt;
          e.y += dy / d * e.sp * dt;
          if (d < 26) hp -= 7 * dt;
        });
        shotT -= dt;
        if (shotT <= 0 && enemies.length) {
          shotT = 0.42;
          var sorted = enemies.slice().sort(function (a, b) {
            return Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py);
          });
          for (var i = 0; i < Math.min(1 + Math.floor(level / 3), sorted.length); i++) {
            var t = sorted[i];
            var dx = t.x - px, dy = t.y - py, d = Math.hypot(dx, dy) || 1;
            shots.push({ x: px, y: py - 8, vx: dx / d * 380, vy: dy / d * 380, life: 0.55 });
          }
        }
        shots.forEach(function (s) { s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; });
        shots = shots.filter(function (s) {
          if (s.life <= 0 || s.x < 0 || s.x > W || s.y < TOP || s.y > H) return false;
          for (var i = 0; i < enemies.length; i++) {
            var e = enemies[i];
            if (Math.hypot(e.x - s.x, e.y - s.y) < 20) {
              e.hp -= 2;
              if (e.hp <= 0) {
                gems.push({ x: e.x, y: e.y });
                enemies.splice(i, 1);
                kills++;
              }
              return false;
            }
          }
          return true;
        });
        gems.forEach(function (gm) {
          var dx = px - gm.x, dy = py - gm.y, d = Math.hypot(dx, dy);
          if (d < 150) { gm.x += dx / (d || 1) * 330 * dt; gm.y += dy / (d || 1) * 330 * dt; }
        });
        gems = gems.filter(function (gm) {
          if (Math.hypot(px - gm.x, py - gm.y) < 22) {
            exp++;
            if (exp >= 8 + level * 4) {
              exp = 0; level++;
              hp = Math.min(100, hp + 24);
              emit('レベルアップ！Lv' + level);
            }
            return false;
          }
          return true;
        });
        if (hp <= 0) { emit(time > 60 ? Math.floor(time) + '秒生存！' : 'やられちゃった…'); reset(); }
      },
      draw: function (g) {
        // 地面グリッド（スクロール風）
        g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1;
        var ox = (-px * 0.4) % 44, oy = (-py * 0.4) % 44;
        for (var x = ox; x < W; x += 44) { g.beginPath(); g.moveTo(x, TOP); g.lineTo(x, H); g.stroke(); }
        for (var y = TOP + oy; y < H; y += 44) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
        gems.forEach(function (gm) { txt(g, '💎', gm.x, gm.y, 15, '#fff'); });
        enemies.forEach(function (e) { txt(g, e.emoji, e.x, e.y, 30, '#fff'); });
        shots.forEach(function (s) {
          g.fillStyle = '#fde68a';
          g.beginPath(); g.arc(s.x, s.y, 5, 0, 7); g.fill();
          g.fillStyle = 'rgba(253,230,138,.4)';
          g.beginPath(); g.arc(s.x, s.y, 10, 0, 7); g.fill();
        });
        txt(g, '🧙‍♀️', px, py, 42, '#fff');
        bar(g, px - 28, py + 28, 56, 7, hp / 100, '#4ade80', 'rgba(0,0,0,.5)');
        bar(g, 12, H - 14, W - 24, 7, exp / (8 + level * 4), '#38bdf8', 'rgba(0,0,0,.5)');
      },
    };
  }

  /* ── ブロック崩し ── */
  function simBreakout(emit) {
    var bricks, ball, paddleX, score, lives, overT;
    var BCOLS = ['#ef4444', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#a78bfa'];
    function reset() {
      bricks = [];
      for (var r = 0; r < 6; r++) for (var c = 0; c < 10; c++)
        bricks.push({ x: 40 + c * 41, y: 66 + r * 22, w: 37, h: 17, c: BCOLS[r], alive: true });
      ball = { x: 240, y: 260, vx: 150, vy: -230 };
      paddleX = 240; score = 0; lives = 3; overT = 0;
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        this.hud = 'SCORE ' + score + ' / ❤️' + lives;
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        // パドルAI（落下地点を予測）
        var targetX = ball.x;
        if (ball.vy > 0) {
          var t = (322 - ball.y) / ball.vy;
          targetX = ball.x + ball.vx * t;
          targetX = clamp(targetX, 30, W - 30);
        }
        paddleX += clamp(targetX - paddleX, -430 * dt, 430 * dt);
        paddleX = clamp(paddleX, 44, W - 44);
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        if (ball.x < 12) { ball.x = 12; ball.vx = Math.abs(ball.vx); }
        if (ball.x > W - 12) { ball.x = W - 12; ball.vx = -Math.abs(ball.vx); }
        if (ball.y < TOP + 10) { ball.y = TOP + 10; ball.vy = Math.abs(ball.vy); }
        if (ball.vy > 0 && ball.y > 314 && ball.y < 334 && Math.abs(ball.x - paddleX) < 52) {
          var off = (ball.x - paddleX) / 52;
          var sp = Math.min(420, Math.hypot(ball.vx, ball.vy) * 1.02);
          ball.vx = off * sp * 0.85;
          ball.vy = -Math.sqrt(Math.max(120 * 120, sp * sp - ball.vx * ball.vx));
          ball.y = 314;
        }
        bricks.forEach(function (b) {
          if (!b.alive) return;
          if (ball.x > b.x - 7 && ball.x < b.x + b.w + 7 && ball.y > b.y - 7 && ball.y < b.y + b.h + 7) {
            b.alive = false;
            score += 50;
            var fromSide = ball.x < b.x || ball.x > b.x + b.w;
            if (fromSide) ball.vx = -ball.vx; else ball.vy = -ball.vy;
          }
        });
        if (bricks.every(function (b) { return !b.alive; })) {
          emit('全ブロック破壊！クリア！');
          overT = 2.6;
        }
        if (ball.y > H + 16) {
          lives--;
          if (lives <= 0) { emit('ゲームオーバー スコア' + score); overT = 2.6; }
          else { ball = { x: paddleX, y: 290, vx: rand(-140, 140), vy: -240 }; }
        }
      },
      draw: function (g) {
        bricks.forEach(function (b) {
          if (!b.alive) return;
          g.fillStyle = b.c;
          rr(g, b.x, b.y, b.w, b.h, 4); g.fill();
          g.fillStyle = 'rgba(255,255,255,.35)';
          g.fillRect(b.x + 3, b.y + 3, b.w - 6, 4);
        });
        g.fillStyle = '#e2e8f0';
        rr(g, paddleX - 48, 324, 96, 13, 7); g.fill();
        g.fillStyle = '#38bdf8';
        rr(g, paddleX - 48, 324, 96, 5, 3); g.fill();
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(ball.x, ball.y, 8, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,255,255,.3)';
        g.beginPath(); g.arc(ball.x - ball.vx * 0.03, ball.y - ball.vy * 0.03, 6, 0, 7); g.fill();
        if (overT > 0) txt(g, 'CLEAR!', W / 2, H / 2, 34, '#4ade80', 'center', 900);
      },
    };
  }

  /* ── ジャンプラン ── */
  function simJump(emit) {
    var dist, y, vy, obstacles, spawnT, coins, coinCount, speed, overT, groundOff;
    var GROUND = 306;
    function reset() {
      dist = 0; y = GROUND; vy = 0; obstacles = []; coins = [];
      spawnT = 1.2; coinCount = 0; speed = 215; overT = 0; groundOff = 0;
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        this.hud = Math.floor(dist) + 'm / 🪙' + coinCount;
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        dist += speed * dt / 24;
        speed = Math.min(330, speed + dt * 3.2);
        groundOff = (groundOff + speed * dt) % 48;
        vy += 1500 * dt;
        y += vy * dt;
        if (y >= GROUND) { y = GROUND; vy = 0; }
        spawnT -= dt;
        if (spawnT <= 0) {
          spawnT = rand(1.15, 1.9);
          if (Math.random() < 0.72) obstacles.push({ x: W + 40, emoji: choice(['🌵', '🪨', '📦']), h: 40 });
          else for (var i = 0; i < 4; i++) coins.push({ x: W + 40 + i * 38, y: GROUND - rand(56, 104), got: false });
        }
        obstacles.forEach(function (o) { o.x -= speed * dt; });
        coins.forEach(function (c) { c.x -= speed * dt; });
        // ジャンプ判断
        var near = obstacles.find(function (o) { return o.x > 118 && o.x < 118 + speed * 0.34; });
        if (near && y >= GROUND) vy = -640;
        obstacles.forEach(function (o) {
          if (Math.abs(o.x - 118) < 24 && y > GROUND - 34) {
            emit(Math.floor(dist) + 'mでぶつかった！');
            overT = 2.2;
          }
        });
        coins.forEach(function (c) {
          if (!c.got && Math.abs(c.x - 118) < 28 && Math.abs(c.y - (y - 26)) < 42) {
            c.got = true; coinCount++;
            if (coinCount % 20 === 0) emit('コイン' + coinCount + '枚！');
          }
        });
        obstacles = obstacles.filter(function (o) { return o.x > -50; });
        coins = coins.filter(function (c) { return c.x > -50 && !c.got; });
        if (dist > 0 && Math.floor(dist) % 500 === 0 && Math.random() < dt * 2)
          emit(Math.floor(dist) + 'm突破！');
      },
      draw: function (g) {
        // 空・山・雲
        txt(g, '☀️', 424, 84, 40, '#fff');
        g.fillStyle = 'rgba(56,90,60,.75)';
        [60, 210, 370].forEach(function (hx, i) {
          var off = (groundOff * (i + 1) * 0.24) % 520;
          g.beginPath();
          g.moveTo(hx - off - 90, GROUND + 26);
          g.lineTo(hx - off, GROUND - 92 - i * 16);
          g.lineTo(hx - off + 90, GROUND + 26);
          g.closePath(); g.fill();
        });
        txt(g, '☁️', 120 - groundOff * 0.4, 84, 36, '#fff');
        txt(g, '☁️', 330 - groundOff * 0.3, 108, 28, '#fff');
        // 地面
        g.fillStyle = '#3f6212';
        g.fillRect(0, GROUND + 24, W, H - GROUND - 24);
        g.fillStyle = '#65a30d';
        g.fillRect(0, GROUND + 24, W, 7);
        g.fillStyle = 'rgba(255,255,255,.25)';
        for (var x = -groundOff; x < W; x += 48) g.fillRect(x, GROUND + 40, 24, 5);
        coins.forEach(function (c) { txt(g, '🪙', c.x, c.y, 24, '#fff'); });
        obstacles.forEach(function (o) { txt(g, o.emoji, o.x, GROUND + 6, 42, '#fff'); });
        var runBob = y >= GROUND ? Math.abs(Math.sin(performance.now() / 90)) * 5 : 0;
        txt(g, '🐰', 118, y - runBob, 46, '#fff');
        if (overT > 0) txt(g, '💥', 118, y - 40, 40, '#fff');
      },
    };
  }

  /* ── スネーク ── */
  function simSnake(emit) {
    var COLS = 24, ROWS = 15, CELL = 19, BX = 12, BY = 56;
    var snake, dir, food, stepT, score, overT;
    function placeFood() {
      while (true) {
        var f = { x: irand(0, COLS - 1), y: irand(0, ROWS - 1) };
        if (!snake.some(function (s) { return s.x === f.x && s.y === f.y; })) return f;
      }
    }
    function reset() {
      snake = [{ x: 8, y: 7 }, { x: 7, y: 7 }, { x: 6, y: 7 }];
      dir = { x: 1, y: 0 };
      food = placeFood();
      stepT = 0; score = 0; overT = 0;
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        this.hud = 'SCORE ' + score + ' / 長さ ' + snake.length;
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        stepT -= dt;
        if (stepT > 0) return;
        stepT = 0.15;
        var head = snake[0];
        var dirs = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]
          .filter(function (d) { return !(d.x === -dir.x && d.y === -dir.y); });
        var best = null, bestScore = -1e9;
        dirs.forEach(function (d) {
          var nx = head.x + d.x, ny = head.y + d.y;
          if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) return;
          var body = snake.slice(0, -1);
          if (body.some(function (s) { return s.x === nx && s.y === ny; })) return;
          // 逃げ場の広さ（簡易 flood fill 上限40）
          var seen = {}, stack = [[nx, ny]], space = 0;
          var bodySet = {};
          body.forEach(function (s) { bodySet[s.x + ',' + s.y] = true; });
          while (stack.length && space < 40) {
            var cur = stack.pop();
            var key = cur[0] + ',' + cur[1];
            if (seen[key] || bodySet[key]) continue;
            if (cur[0] < 0 || cur[0] >= COLS || cur[1] < 0 || cur[1] >= ROWS) continue;
            seen[key] = true; space++;
            stack.push([cur[0] + 1, cur[1]], [cur[0] - 1, cur[1]], [cur[0], cur[1] + 1], [cur[0], cur[1] - 1]);
          }
          var distFood = Math.abs(food.x - nx) + Math.abs(food.y - ny);
          var s = space * 3 - distFood * 2 + rand(0, 1.5);
          if (space < snake.length) s -= 500;
          if (s > bestScore) { bestScore = s; best = d; }
        });
        if (!best) {
          emit('詰んだ…スコア ' + score);
          overT = 2.4;
          return;
        }
        dir = best;
        var nh = { x: head.x + dir.x, y: head.y + dir.y };
        snake.unshift(nh);
        if (nh.x === food.x && nh.y === food.y) {
          score += 10;
          food = placeFood();
          if (snake.length % 10 === 0) emit('長さ' + snake.length + '！');
        } else snake.pop();
      },
      draw: function (g) {
        g.fillStyle = 'rgba(2,20,10,.88)';
        rr(g, BX - 6, BY - 6, COLS * CELL + 12, ROWS * CELL + 12, 12); g.fill();
        g.fillStyle = 'rgba(255,255,255,.05)';
        for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++)
          if ((x + y) % 2 === 0) g.fillRect(BX + x * CELL, BY + y * CELL, CELL, CELL);
        txt(g, '🍎', BX + food.x * CELL + CELL / 2, BY + food.y * CELL + CELL / 2 + 1, 17, '#fff');
        snake.forEach(function (s, i) {
          var ratio = 1 - i / Math.max(1, snake.length);
          g.fillStyle = i === 0 ? '#4ade80' : 'rgba(34,197,94,' + (0.45 + ratio * 0.55) + ')';
          rr(g, BX + s.x * CELL + 1.5, BY + s.y * CELL + 1.5, CELL - 3, CELL - 3, 6); g.fill();
          if (i === 0) {
            g.fillStyle = '#052e16';
            g.beginPath(); g.arc(BX + s.x * CELL + 6, BY + s.y * CELL + 7, 2.2, 0, 7); g.fill();
            g.beginPath(); g.arc(BX + s.x * CELL + 13, BY + s.y * CELL + 7, 2.2, 0, 7); g.fill();
          }
        });
        if (overT > 0) txt(g, 'GAME OVER', W / 2, H / 2, 32, '#f87171', 'center', 900);
      },
    };
  }

  /* ── にゃんこ小戦争 ── */
  function simMofusen(emit) {
    var units, money, spawnT, baseHp, overT, time;
    var KINDS = [
      { emoji: '🐱', hp: 30, atk: 7, cost: 50, sp: 34 },
      { emoji: '🐶', hp: 55, atk: 10, cost: 90, sp: 28 },
      { emoji: '🦁', hp: 120, atk: 20, cost: 180, sp: 22 },
      { emoji: '🐰', hp: 22, atk: 12, cost: 70, sp: 46 },
    ];
    function reset() {
      units = []; money = [120, 120]; spawnT = [0.6, 1.1];
      baseHp = [600, 600]; overT = 0; time = 0;
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        time += dt;
        this.hud = '💰 ' + Math.floor(money[0]);
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        money[0] = Math.min(600, money[0] + 26 * dt);
        money[1] = Math.min(600, money[1] + 26 * dt);
        [0, 1].forEach(function (side) {
          spawnT[side] -= dt;
          if (spawnT[side] <= 0) {
            spawnT[side] = rand(1.4, 2.4);
            var affordable = KINDS.filter(function (k) { return k.cost <= money[side]; });
            if (affordable.length) {
              var kind = choice(affordable);
              money[side] -= kind.cost;
              units.push({
                side: side, kind: kind, hp: kind.hp, maxHp: kind.hp,
                x: side === 0 ? 66 : W - 66,
                y: rand(238, 302), atkT: 0, hop: rand(0, 6),
              });
              if (kind.emoji === '🦁' && side === 0) emit('ライオン出撃！');
            }
          }
        });
        units.forEach(function (u) {
          u.hop += dt * 7;
          var dir = u.side === 0 ? 1 : -1;
          var foe = units
            .filter(function (v) { return v.side !== u.side && Math.abs(v.y - u.y) < 34; })
            .sort(function (a, b) { return Math.abs(a.x - u.x) - Math.abs(b.x - u.x); })[0];
          var baseX = u.side === 0 ? W - 58 : 58;
          var target = null, targetDist = 1e9;
          if (foe) { target = foe; targetDist = Math.abs(foe.x - u.x); }
          var baseDist = Math.abs(baseX - u.x);
          u.atkT -= dt;
          if (target && targetDist < 40) {
            if (u.atkT <= 0) { u.atkT = 0.85; target.hp -= u.kind.atk; }
          } else if (baseDist < 44) {
            if (u.atkT <= 0) {
              u.atkT = 0.85;
              baseHp[1 - u.side] -= u.kind.atk;
              if (baseHp[1 - u.side] <= 0) {
                emit(u.side === 0 ? 'NPCの勝ち！城を落とした！' : 'NPCの城が落ちた…');
                overT = 3.4;
              }
            }
          } else {
            u.x += dir * u.kind.sp * dt;
          }
        });
        units = units.filter(function (u) { return u.hp > 0; });
      },
      draw: function (g) {
        g.fillStyle = 'rgba(66,42,20,.9)';
        g.fillRect(0, 318, W, 42);
        g.fillStyle = '#84cc16';
        g.fillRect(0, 312, W, 8);
        txt(g, '🏰', 40, 258, 64, '#fff');
        txt(g, '🏯', W - 40, 258, 64, '#fff');
        bar(g, 8, 196, 68, 10, baseHp[0] / 600, '#38bdf8', 'rgba(0,0,0,.5)');
        bar(g, W - 76, 196, 68, 10, baseHp[1] / 600, '#f87171', 'rgba(0,0,0,.5)');
        txt(g, 'NPC軍', 42, 184, 14, '#7dd3fc', 'center', 900);
        txt(g, '敵軍', W - 42, 184, 14, '#fca5a5', 'center', 900);
        units.slice().sort(function (a, b) { return a.y - b.y; }).forEach(function (u) {
          var hopY = Math.abs(Math.sin(u.hop)) * 6;
          txt(g, u.kind.emoji, u.x, u.y - hopY, 34, '#fff');
          bar(g, u.x - 15, u.y + 20, 30, 5, u.hp / u.maxHp,
              u.side === 0 ? '#38bdf8' : '#f87171', 'rgba(0,0,0,.5)');
        });
        txt(g, '💰 お金', 52, 76, 14, '#fde68a', 'center', 800);
        bar(g, 16, 88, 150, 12, money[0] / 600, '#fbbf24', 'rgba(0,0,0,.5)');
        KINDS.forEach(function (k, i) {
          var x = 196 + i * 66;
          g.fillStyle = money[0] >= k.cost ? 'rgba(251,191,36,.9)' : 'rgba(71,85,105,.85)';
          rr(g, x, 58, 58, 46, 10); g.fill();
          txt(g, k.emoji, x + 29, 76, 24, '#fff');
          txt(g, '💰' + k.cost, x + 29, 96, 12, '#292524', 'center', 900);
        });
        if (overT > 0) txt(g, baseHp[1] <= 0 ? 'WIN!' : 'LOSE…', W / 2, 160, 38, '#fde68a', 'center', 900);
      },
    };
  }

  /* ── ふっとばしアリーナ ── */
  function simKnockback(emit) {
    var fighters, time, overT;
    var PLAT_Y = 272;
    function makeFighter(x, emoji, name) {
      return { x: x, y: PLAT_Y - 30, vx: 0, vy: 0, pct: 0, stock: 3, emoji: emoji, name: name, atkT: rand(0.5, 1.2), face: x < 240 ? 1 : -1, flash: 0 };
    }
    function reset() {
      fighters = [makeFighter(170, '🐱', 'NPC'), makeFighter(310, '🐶', '相手')];
      time = 99; overT = 0;
    }
    reset();
    return {
      hud: '',
      update: function (dt) {
        time = Math.max(0, time - dt);
        this.hud = '⏱ ' + Math.ceil(time);
        if (overT > 0) { overT -= dt; if (overT <= 0) reset(); return; }
        fighters.forEach(function (f, i) {
          var foe = fighters[1 - i];
          f.flash = Math.max(0, f.flash - dt * 4);
          var onPlat = f.x > 92 && f.x < 388;
          var grounded = onPlat && f.y >= PLAT_Y - 30 && f.vy >= 0;
          if (grounded) {
            f.y = PLAT_Y - 30; f.vy = 0;
            f.vx *= 0.82;
            // 相手に近づく / 復帰
            var want = foe.x + (f.x < foe.x ? -38 : 38);
            if (Math.abs(want - f.x) > 8) f.vx += clamp(want - f.x, -1, 1) * 620 * dt;
            if (Math.random() < dt * 0.5) f.vy = -430;
            f.face = foe.x >= f.x ? 1 : -1;
          } else {
            f.vy += 1250 * dt;
            // 復帰移動
            if (f.x < 120) f.vx += 520 * dt;
            if (f.x > 360) f.vx -= 520 * dt;
            if (f.y > PLAT_Y + 26 && f.vy > 0 && Math.random() < dt * 2.4) f.vy = -560;
          }
          f.x += f.vx * dt;
          f.y += f.vy * dt;
          f.atkT -= dt;
          if (f.atkT <= 0) {
            f.atkT = rand(0.8, 1.5);
            if (Math.abs(foe.x - f.x) < 58 && Math.abs(foe.y - f.y) < 52) {
              var dmg = irand(5, 12);
              foe.pct += dmg;
              foe.flash = 1;
              var power = 130 + foe.pct * 4.6;
              foe.vx = f.face * power * rand(0.85, 1.2);
              foe.vy = -power * rand(0.42, 0.66);
              if (foe.pct >= 100 && Math.random() < 0.5)
                emit(foe.name + ' ' + foe.pct + '%！吹っ飛ぶか！？');
            }
          }
          if (f.x < -46 || f.x > W + 46 || f.y > H + 60 || f.y < -120) {
            f.stock--;
            emit(f.name + 'が吹っ飛んだ！残りストック' + Math.max(0, f.stock));
            if (f.stock <= 0) {
              emit(i === 0 ? 'NPCの負け…' : 'NPCの勝ち！');
              overT = 3.4;
            } else {
              f.x = 240; f.y = 92; f.vx = 0; f.vy = 0; f.pct = 0;
            }
          }
        });
        if (time <= 0) {
          emit(fighters[0].stock >= fighters[1].stock ? 'タイムアップ！NPCの勝ち！' : 'タイムアップ…NPC負け');
          overT = 3.4;
        }
      },
      draw: function (g) {
        txt(g, '☁️', 90, 96, 40, '#fff');
        txt(g, '☁️', 392, 76, 32, '#fff');
        // 足場
        g.fillStyle = '#475569';
        rr(g, 92, PLAT_Y, 296, 18, 8); g.fill();
        g.fillStyle = '#94a3b8';
        rr(g, 92, PLAT_Y, 296, 7, 4); g.fill();
        g.fillStyle = '#334155';
        g.beginPath();
        g.moveTo(150, PLAT_Y + 18); g.lineTo(330, PLAT_Y + 18); g.lineTo(240, PLAT_Y + 66);
        g.closePath(); g.fill();
        fighters.forEach(function (f) {
          if (f.flash > 0) {
            g.fillStyle = 'rgba(248,113,113,' + f.flash * 0.55 + ')';
            g.beginPath(); g.arc(f.x, f.y, 34, 0, 7); g.fill();
          }
          txt(g, f.emoji, f.x, f.y, 46, '#fff');
          txt(g, f.name, f.x, f.y - 42, 13, '#cbd5e1', 'center', 800);
        });
        // %表示
        fighters.forEach(function (f, i) {
          var x = i === 0 ? 92 : 388;
          txt(g, f.emoji + ' ' + f.pct + '%', x, 322, 26,
              f.pct >= 100 ? '#ef4444' : f.pct >= 60 ? '#fb923c' : '#fff', 'center', 900);
          txt(g, '●'.repeat(Math.max(0, f.stock)), x, 346, 13, '#fde68a');
        });
        if (overT > 0) txt(g, 'GAME SET!', W / 2, 150, 36, '#fde68a', 'center', 900);
      },
    };
  }

  /* ── スロット ── */
  function simSlot(emit) {
    var SYMS = ['7', 'BAR', '🍒', '🔔', '🍇', '💎', '🍋'];
    var SYM_COL = { '7': '#ef4444', 'BAR': '#1f2937', '🍒': '#fff', '🔔': '#fff', '🍇': '#fff', '💎': '#fff', '🍋': '#fff' };
    var reels, phase, phaseT, credit, games, message, reach;
    function reset() {
      reels = [0, 1, 2].map(function () { return { pos: rand(0, SYMS.length), speed: 0, stopped: true, result: irand(0, SYMS.length - 1) }; });
      phase = 'wait'; phaseT = 1.0; credit = 100; games = 0;
      message = ''; reach = false;
    }
    reset();
    function startSpin() {
      games++;
      credit -= 3;
      message = '';
      reach = false;
      // 結果を先に決める（7揃いは稀、リーチはそこそこ）
      var r = Math.random();
      var results;
      if (r < 0.035) results = [0, 0, 0];
      else if (r < 0.09) { var s = irand(1, 6); results = [s, s, s]; }
      else if (r < 0.3) { var s2 = irand(0, 6); var other = irand(0, 6); if (other === s2) other = (other + 1) % 7; results = [s2, s2, other]; }
      else results = [irand(0, 6), irand(0, 6), irand(0, 6)];
      reels.forEach(function (reel, i) {
        reel.result = results[i];
        reel.stopped = false;
        reel.speed = 16 + i * 2;
      });
      phase = 'spin';
      phaseT = 1.15;
    }
    function stopReel(i) {
      var reel = reels[i];
      reel.stopped = true;
      reel.pos = reel.result;
      if (i === 1 && reels[0].result === reels[1].result) {
        reach = true;
        reels[2].speed = 5.5;
        message = 'リーチ！';
        emit('リーチ！');
      }
      if (i === 2) {
        phase = 'wait';
        phaseT = rand(1.5, 2.1);
        var res = reels.map(function (r) { return r.result; });
        if (res[0] === res[1] && res[1] === res[2]) {
          var pay = res[0] === 0 ? 777 : 200;
          credit += pay;
          message = (res[0] === 0 ? '🎰 777 大当たり！' : '🎰 揃った！') + ' +' + pay;
          emit(message);
        } else if (res.filter(function (v) { return v === 2; }).length >= 1 && Math.random() < 0.6) {
          credit += 4;
          message = '🍒 +' + 4;
        } else if (res[0] === res[1]) {
          message = '惜しい…';
        }
        if (credit < 3) { credit = 100; message = 'クレジット補充'; }
      }
    }
    return {
      hud: '',
      update: function (dt) {
        this.hud = 'CREDIT ' + credit + ' / ' + games + 'G';
        reels.forEach(function (reel) {
          if (!reel.stopped) reel.pos = (reel.pos + reel.speed * dt) % SYMS.length;
        });
        phaseT -= dt;
        if (phase === 'wait' && phaseT <= 0) startSpin();
        else if (phase === 'spin' && phaseT <= 0) { stopReel(0); phase = 'stop1'; phaseT = 0.75; }
        else if (phase === 'stop1' && phaseT <= 0) { stopReel(1); phase = 'stop2'; phaseT = reach ? 1.9 : 0.75; }
        else if (phase === 'stop2' && phaseT <= 0) stopReel(2);
      },
      draw: function (g) {
        // 筐体
        g.fillStyle = '#7f1d1d';
        rr(g, 86, 52, 308, 272, 20); g.fill();
        g.fillStyle = '#991b1b';
        rr(g, 98, 64, 284, 248, 16); g.fill();
        var lampOn = Math.floor(performance.now() / 320) % 2 === 0;
        for (var i = 0; i < 10; i++) {
          g.fillStyle = (i % 2 === 0) === lampOn ? '#fde68a' : '#92400e';
          g.beginPath(); g.arc(116 + i * 27.5, 82, 6, 0, 7); g.fill();
        }
        txt(g, '🎰 スロットホール', 240, 108, 20, '#fde68a', 'center', 900);
        // リール窓
        reels.forEach(function (reel, i) {
          var x = 122 + i * 92, y = 132, w = 80, h = 118;
          g.fillStyle = '#f8fafc';
          rr(g, x, y, w, h, 10); g.fill();
          g.save();
          rr(g, x, y, w, h, 10); g.clip();
          for (var k = -1; k <= 1; k++) {
            var idx = ((Math.floor(reel.pos) + k) % SYMS.length + SYMS.length) % SYMS.length;
            var frac = reel.pos - Math.floor(reel.pos);
            var cy = y + h / 2 + (k - frac) * 62;
            var sym = SYMS[idx];
            if (reel.stopped && k === 0) sym = SYMS[reel.result];
            txt(g, sym, x + w / 2, cy, sym === 'BAR' ? 26 : 40, SYM_COL[sym], 'center', 900);
          }
          var shade = g.createLinearGradient(0, y, 0, y + h);
          shade.addColorStop(0, 'rgba(0,0,0,.42)');
          shade.addColorStop(0.3, 'rgba(0,0,0,0)');
          shade.addColorStop(0.7, 'rgba(0,0,0,0)');
          shade.addColorStop(1, 'rgba(0,0,0,.42)');
          g.fillStyle = shade;
          g.fillRect(x, y, w, h);
          g.restore();
          g.strokeStyle = reach && i === 2 && !reel.stopped ? '#fbbf24' : 'rgba(0,0,0,.4)';
          g.lineWidth = reach && i === 2 && !reel.stopped ? 4 : 2;
          rr(g, x, y, w, h, 10); g.stroke();
        });
        // ペイライン
        g.strokeStyle = 'rgba(239,68,68,.75)'; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(108, 191); g.lineTo(372, 191); g.stroke();
        txt(g, message || (phase === 'wait' ? 'BET 3' : '回転中…'), 240, 282, 21,
            message.indexOf('大当たり') >= 0 ? '#fde68a' : '#fff', 'center', 900);
        txt(g, 'CREDIT ' + credit, 240, 308, 16, '#fca5a5', 'center', 800);
      },
    };
  }

  /* ── レジストリ ── */
  function createSim(id, emit) {
    switch (id) {
      case 'tetris': return simTetris(emit);
      case 'suica': return simSuica(emit);
      case 'blockblast': return simBlockblast(emit);
      case 'minesweeper': return simMinesweeper(emit);
      case 'reversi': return simReversi(emit);
      case 'shogi': return simShogi(emit);
      case 'majan': return simMajan(emit);
      case 'daihugou': return simDaihugou(emit);
      case 'hanahuda': return simHanahuda(emit);
      case 'uno': return simUno(emit);
      case 'rpg': return simRpg(emit);
      case 'caring': return simCaring(emit);
      case 'asmr': return simAsmr(emit);
      case 'taiko': return simTaiko(emit);
      case 'starrhythm': return simLanes(emit, 4, '⭐ スターリズム', false);
      case 'bandstudio': return simLanes(emit, 5, '🎸 バンドスタジオ', true);
      case 'survivors': return simSurvivors(emit);
      case 'breakout': return simBreakout(emit);
      case 'jump': return simJump(emit);
      case 'snake': return simSnake(emit);
      case 'mofusen': return simMofusen(emit);
      case 'knockback': return simKnockback(emit);
      case 'slot': return simSlot(emit);
      default: return simTetris(emit);
    }
  }

  window.PWNPcPlay = { start: start };
})();
