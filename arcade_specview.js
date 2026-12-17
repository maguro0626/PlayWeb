/* ============================================================
   PlayWeb 仮想ゲームセンター ― 観戦ビューア
   ------------------------------------------------------------
   フロア（arcade.html）の観戦シートにマウントして使う表示専用部品。
   データの取得・中継は arcade_net.js / arcade_live.js / FloorDO が担当し、
   ここは受け取ったものを描くだけ。

   API:
     PWSpecView.mount(el)          … el の中にビューアを構築する
     PWSpecView.showFrame(img)     … canvas系ゲームの JPEG フレーム
                                     （data URL）を表示。2枚の img を
                                     交互に差し替えてちらつきを防ぐ
     PWSpecView.showBoard(state)   … DOM系ゲームの公開状態を盤面描画。
                                     state は {kind:'board', game, ...}
                                     （スキーマは arcade_live.js 参照）
     PWSpecView.showFeed(lines)    … テキストフィード（文字列配列、
                                     または {text} の配列）を表示
     PWSpecView.clear()            … プレースホルダに戻す

   CSS は自前で <style> を注入する（ダークテーマ、クラス接頭辞 pwsv-）。
   ============================================================ */
(function () {
  'use strict';

  var CSS = [
    '.pwsv{position:relative;width:100%;min-width:0;box-sizing:border-box;background:#10101c;border:1px solid rgba(255,255,255,.12);border-radius:14px;overflow:hidden;color:#e8eaf6;font-family:inherit;min-height:180px}',
    '.pwsv-frame{position:relative;width:100%;aspect-ratio:4/3;background:#0a0a14;display:none}',
    '.pwsv-frame img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transition:opacity .12s linear}',
    '.pwsv-frame img.on{opacity:1}',
    '.pwsv-live{position:absolute;top:8px;left:8px;z-index:2;background:rgba(220,38,38,.92);color:#fff;font-size:11px;font-weight:800;letter-spacing:.08em;padding:2px 8px;border-radius:99px;display:none}',
    '.pwsv-board{padding:12px;display:none}',
    '.pwsv-feed{padding:10px 12px;display:none;max-height:220px;overflow-y:auto}',
    '.pwsv-feed div{font-size:13px;line-height:1.7;border-bottom:1px dashed rgba(255,255,255,.08);padding:2px 0}',
    '.pwsv-feed div:last-child{border-bottom:0}',
    '.pwsv-empty{padding:34px 16px;text-align:center;color:#8b90b8;font-size:13px;display:none}',
    '.pwsv-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;font-size:13px;font-weight:700}',
    '.pwsv-head .sub{color:#9aa0c7;font-weight:500;font-size:12px}',
    /* オセロ */
    '.pwsv-reversi{display:grid;grid-template-columns:repeat(8,1fr);gap:2px;background:#14532d;padding:6px;border-radius:10px;max-width:340px;margin:0 auto}',
    '.pwsv-reversi i{aspect-ratio:1;background:#1d7a43;border-radius:3px;display:flex;align-items:center;justify-content:center}',
    '.pwsv-reversi i b{width:82%;height:82%;border-radius:50%;display:block}',
    '.pwsv-reversi i b.B{background:radial-gradient(circle at 35% 30%,#555,#111)}',
    '.pwsv-reversi i b.W{background:radial-gradient(circle at 35% 30%,#fff,#c9cede)}',
    '.pwsv-reversi i b.last{box-shadow:0 0 0 2px #ffd34d}',
    /* マインスイーパ */
    '.pwsv-ms{display:grid;gap:1px;justify-content:center}',
    '.pwsv-ms i{width:18px;height:18px;font-size:12px;font-style:normal;font-weight:800;display:flex;align-items:center;justify-content:center;border-radius:3px;background:#2b3050;color:#cfd4ff}',
    '.pwsv-ms i.open{background:#171a2e}',
    '.pwsv-ms i.boom{background:#7f1d1d}',
    '.pwsv-ms .n1{color:#60a5fa}.pwsv-ms .n2{color:#4ade80}.pwsv-ms .n3{color:#f87171}.pwsv-ms .n4{color:#a78bfa}',
    '.pwsv-ms .n5{color:#fbbf24}.pwsv-ms .n6{color:#2dd4bf}.pwsv-ms .n7{color:#f472b6}.pwsv-ms .n8{color:#e5e7eb}',
    /* 将棋 */
    '.pwsv-shogi{display:grid;grid-template-columns:repeat(9,1fr);gap:1px;background:#8a5a2b;padding:5px;border-radius:8px;max-width:360px;margin:0 auto}',
    '.pwsv-shogi i{aspect-ratio:.92;background:#e8c07a;font-style:normal;display:flex;align-items:center;justify-content:center}',
    '.pwsv-shogi i.last{background:#f5d78e;box-shadow:inset 0 0 0 2px #d97706}',
    '.pwsv-shogi i b{font-size:clamp(11px,3.4vw,17px);color:#2a1a08;font-weight:800;line-height:1}',
    '.pwsv-shogi i b.npc{transform:rotate(180deg)}',
    '.pwsv-shogi i b.prom{color:#b91c1c}',
    '.pwsv-caps{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin:6px auto;max-width:360px;font-size:12px;color:#c8cdea}',
    '.pwsv-caps .cap{background:#e8c07a;color:#2a1a08;border-radius:4px;padding:1px 5px;font-weight:800}',
    /* 麻雀 */
    '.pwsv-majan{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    '.pwsv-pool{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:7px 8px}',
    '.pwsv-pool.turn{border-color:#ffd34d}',
    '.pwsv-pool .who{font-size:12px;font-weight:700;margin-bottom:5px;display:flex;justify-content:space-between}',
    '.pwsv-pool .who .sc{color:#ffd34d}',
    '.pwsv-tiles{display:flex;flex-wrap:wrap;gap:2px;min-height:24px}',
    '.pwsv-tile{background:#f7f3e8;color:#22354f;border-radius:3px;font-size:11px;font-weight:800;padding:2px 3px;min-width:20px;text-align:center;box-shadow:0 1px 0 #b9b2a0}',
    '.pwsv-tile.red{color:#d92b2b}',
    '.pwsv-tile.back{background:#1d7a43;color:transparent}',
    '.pwsv-melds{margin-top:4px;opacity:.92}',
    /* カード系共通 */
    '.pwsv-cards{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;padding:8px 0}',
    '.pwsv-card{background:#fff;color:#1c1c28;border-radius:8px;min-width:44px;height:62px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;padding:2px;box-shadow:0 3px 8px rgba(0,0,0,.4);text-align:center}',
    '.pwsv-card.red{color:#d92b2b}.pwsv-card.joker{background:linear-gradient(135deg,#312e81,#7c3aed);color:#ffd34d;font-size:12px}',
    '.pwsv-card.hana{background:linear-gradient(160deg,#fdf6e3,#f3e2b3);color:#5b3a12;font-size:11px;line-height:1.35;padding:4px}',
    '.pwsv-card.uno-red{background:#e0233f;color:#fff}.pwsv-card.uno-blue{background:#2456c8;color:#fff}',
    '.pwsv-card.uno-green{background:#1d9e4b;color:#fff}.pwsv-card.uno-yellow{background:#f5b301;color:#fff}',
    '.pwsv-card.uno-wild{background:linear-gradient(135deg,#e0233f,#f5b301 35%,#1d9e4b 65%,#2456c8);color:#fff;font-size:12px}',
    '.pwsv-players{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:6px}',
    '.pwsv-player{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);border-radius:99px;padding:3px 11px;font-size:12px}',
    '.pwsv-player.turn{border-color:#ffd34d;color:#ffd34d;font-weight:800}',
    '.pwsv-player.fin{opacity:.55}',
    /* 育成 */
    '.pwsv-care{text-align:center}',
    '.pwsv-care .nm{font-size:20px;font-weight:800}',
    '.pwsv-care .meta{color:#9aa0c7;font-size:12px;margin:3px 0 12px}',
    '.pwsv-gauge{max-width:320px;margin:8px auto;text-align:left;font-size:12px}',
    '.pwsv-gauge .bar{height:12px;background:rgba(255,255,255,.1);border-radius:99px;overflow:hidden;margin-top:3px}',
    '.pwsv-gauge .bar i{display:block;height:100%;border-radius:99px;transition:width .4s}',
  ].join('\n');

  var root = null, frameBox = null, boardBox = null, feedBox = null, emptyBox = null, liveBadge = null;
  var imgs = [], imgFlip = 0, styleInjected = false;

  function injectStyle() {
    if (styleInjected) return;
    styleInjected = true;
    var st = document.createElement('style');
    st.id = 'pwsv-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function show(which) {
    if (!root) return;
    frameBox.style.display = which === 'frame' ? 'block' : 'none';
    boardBox.style.display = which === 'board' ? 'block' : 'none';
    feedBox.style.display = which === 'feed' ? 'block' : 'none';
    emptyBox.style.display = which === 'empty' ? 'block' : 'none';
    liveBadge.style.display = which === 'frame' ? 'block' : 'none';
  }

  function mount(target) {
    injectStyle();
    root = el('div', 'pwsv');
    liveBadge = el('div', 'pwsv-live', '● LIVE');
    frameBox = el('div', 'pwsv-frame');
    imgs = [document.createElement('img'), document.createElement('img')];
    imgs.forEach(function (im) { im.alt = '観戦画面'; frameBox.appendChild(im); });
    boardBox = el('div', 'pwsv-board');
    feedBox = el('div', 'pwsv-feed');
    emptyBox = el('div', 'pwsv-empty', '👀 観戦画面を待っています…');
    root.appendChild(liveBadge);
    root.appendChild(frameBox);
    root.appendChild(boardBox);
    root.appendChild(feedBox);
    root.appendChild(emptyBox);
    target.innerHTML = '';
    target.appendChild(root);
    show('empty');
    return root;
  }

  function showFrame(imgDataUrl) {
    if (!root || !imgDataUrl) return;
    var next = imgs[1 - imgFlip], cur = imgs[imgFlip];
    next.onload = function () {
      frameBox.style.aspectRatio=next.naturalWidth+'/'+next.naturalHeight;
      frameBox.style.maxHeight='56dvh';
      next.classList.add('on');
      cur.classList.remove('on');
      imgFlip = 1 - imgFlip;
    };
    next.src = imgDataUrl;
    show('frame');
  }

  function showFeed(lines) {
    if (!root) return;
    feedBox.innerHTML = '';
    (lines || []).forEach(function (line) {
      feedBox.appendChild(el('div', null, typeof line === 'string' ? line : (line && line.text) || ''));
    });
    if (!feedBox.children.length) feedBox.appendChild(el('div', null, '（まだ動きがありません）'));
    show('feed');
    feedBox.scrollTop = feedBox.scrollHeight;
  }

  function clear(reason) {
    if(emptyBox)emptyBox.textContent=reason||"👀 観戦画面を待っています…";
    if (!root) return;
    boardBox.innerHTML = '';
    feedBox.innerHTML = '';
    imgs.forEach(function (im) { im.onload=null;im.removeAttribute('src'); im.classList.remove('on'); });
    show('empty');
  }

  /* ---------- 盤面レンダラ ---------- */
  function head(title, sub) {
    var h = el('div', 'pwsv-head');
    h.appendChild(el('span', null, title));
    if (sub) h.appendChild(el('span', 'sub', sub));
    return h;
  }
  function playersRow(players) {
    var row = el('div', 'pwsv-players');
    (players || []).forEach(function (p) {
      var chip = el('span', 'pwsv-player' + (p.turn ? ' turn' : '') + (p.finished ? ' fin' : ''),
        (p.name || '') + (p.count != null ? ' ' + p.count + '枚' : ''));
      row.appendChild(chip);
    });
    return row;
  }

  var RENDERERS = {
    reversi: function (s) {
      var frag = document.createDocumentFragment();
      frag.appendChild(head('⚫ オセロ', '黒 ' + s.black + ' - 白 ' + s.white + (s.status ? '　' + s.status : '')));
      var grid = el('div', 'pwsv-reversi');
      String(s.cells || '').split('').forEach(function (ch) {
        var cell = el('i');
        if (ch !== '.') {
          var disc = el('b', (ch.toUpperCase() === 'W' ? 'W' : 'B') + (ch === ch.toLowerCase() ? ' last' : ''));
          cell.appendChild(disc);
        }
        grid.appendChild(cell);
      });
      frag.appendChild(grid);
      return frag;
    },

    minesweeper: function (s) {
      var frag = document.createDocumentFragment();
      frag.appendChild(head('💣 マインスイーパ', '残り地雷 ' + s.mines + '　⏱ ' + s.time + (s.msg ? '　' + s.msg : '')));
      var grid = el('div', 'pwsv-ms');
      grid.style.gridTemplateColumns = 'repeat(' + (s.w || 9) + ', 18px)';
      String(s.cells || '').split('').forEach(function (ch) {
        var cell;
        if (ch === '#') cell = el('i', null, '');
        else if (ch === 'F') cell = el('i', null, '🚩');
        else if (ch === 'X') cell = el('i', 'open boom', '💣');
        else if (ch === '0') cell = el('i', 'open', '');
        else cell = el('i', 'open n' + ch, ch);
        grid.appendChild(cell);
      });
      frag.appendChild(grid);
      return frag;
    },

    shogi: function (s) {
      var frag = document.createDocumentFragment();
      var labels = s.labels || {};
      frag.appendChild(head('☗ 将棋', (labels.npc || '後手') + ' vs ' + (labels.player || '先手')));
      function capsRow(owner, label) {
        var row = el('div', 'pwsv-caps');
        row.appendChild(el('span', null, label + ' 持駒:'));
        var list = (s.captured && s.captured[owner]) || [];
        if (!list.length) row.appendChild(el('span', null, 'なし'));
        list.forEach(function (c) {
          row.appendChild(el('span', 'cap', c.k + (c.n > 1 ? '×' + c.n : '')));
        });
        return row;
      }
      frag.appendChild(capsRow('npc', labels.npc || '後手'));
      var grid = el('div', 'pwsv-shogi');
      (s.cells || []).forEach(function (cell, i) {
        var r = Math.floor(i / 9), c = i % 9;
        var isLast = s.last && s.last[0] === r && s.last[1] === c;
        var sq = el('i', isLast ? 'last' : null);
        if (cell) sq.appendChild(el('b', (cell.o === 'npc' ? 'npc' : '') + (cell.p ? ' prom' : ''), cell.k));
        grid.appendChild(sq);
      });
      frag.appendChild(grid);
      frag.appendChild(capsRow('player', labels.player || '先手'));
      return frag;
    },

    majan: function (s) {
      var frag = document.createDocumentFragment();
      var doraTxt = (s.dora || []).map(tileLabel).join(' ');
      frag.appendChild(head('🀄 麻雀', (s.round || '') + (s.wall ? '　' + s.wall : '') + (doraTxt ? '　ドラ表示 ' + doraTxt : '')));
      var grid = el('div', 'pwsv-majan');
      ['s', 'e', 'n', 'w'].forEach(function (pos) {
        var p = (s.players && s.players[pos]) || {};
        var pool = el('div', 'pwsv-pool' + (p.turn ? ' turn' : ''));
        var who = el('div', 'who');
        who.appendChild(el('span', null,
          (p.wind || '') + ' ' + (p.name || pos) + (p.riichi ? ' 🔴リーチ' : '') +
          '（手牌' + ((s.handCounts && s.handCounts[pos]) || 0) + '枚）'));
        who.appendChild(el('span', 'sc', p.score || ''));
        pool.appendChild(who);
        var tiles = el('div', 'pwsv-tiles');
        ((s.discards && s.discards[pos]) || []).forEach(function (code) {
          tiles.appendChild(tileEl(code));
        });
        pool.appendChild(tiles);
        var melds = (s.melds && s.melds[pos]) || [];
        if (melds.length) {
          var mrow = el('div', 'pwsv-tiles pwsv-melds');
          melds.forEach(function (code) { mrow.appendChild(tileEl(code)); });
          pool.appendChild(mrow);
        }
        grid.appendChild(pool);
      });
      frag.appendChild(grid);
      return frag;
    },

    daihugou: function (s) {
      var frag = document.createDocumentFragment();
      frag.appendChild(head('🃏 大富豪', [s.round, s.status, s.last].filter(Boolean).join('　')));
      var cards = el('div', 'pwsv-cards');
      if (!(s.field || []).length) cards.appendChild(el('span', 'sub', '場は空です'));
      (s.field || []).forEach(function (label) {
        var red = label.indexOf('♥') === 0 || label.indexOf('♦') === 0;
        cards.appendChild(el('div', 'pwsv-card' + (label === 'JOKER' ? ' joker' : red ? ' red' : ''), label));
      });
      frag.appendChild(cards);
      frag.appendChild(playersRow(s.players));
      return frag;
    },

    hanahuda: function (s) {
      var frag = document.createDocumentFragment();
      var capTxt = function (a) { return '光' + (a[0] || 0) + ' 種' + (a[1] || 0) + ' 短' + (a[2] || 0) + ' カス' + (a[3] || 0); };
      frag.appendChild(head('🎴 花札',
        'あなた ' + ((s.scores || {}).player || 0) + '点 / CPU ' + ((s.scores || {}).cpu || 0) + '点' +
        (s.deck ? '　' + s.deck : '')));
      var cards = el('div', 'pwsv-cards');
      if (!(s.fieldNames || []).length) cards.appendChild(el('span', 'sub', '場は空です'));
      (s.fieldNames || []).forEach(function (name) {
        cards.appendChild(el('div', 'pwsv-card hana', name));
      });
      frag.appendChild(cards);
      var info = el('div', 'pwsv-players');
      info.appendChild(el('span', 'pwsv-player', 'あなた取札 ' + capTxt((s.caps || {}).player || [])));
      info.appendChild(el('span', 'pwsv-player', 'CPU取札 ' + capTxt((s.caps || {}).cpu || []) +
        (s.cpuHand ? '　手札' + s.cpuHand : '')));
      frag.appendChild(info);
      return frag;
    },

    uno: function (s) {
      var frag = document.createDocumentFragment();
      var colorName = { red: '赤', blue: '青', green: '緑', yellow: '黄' };
      frag.appendChild(head('🌈 UNO',
        (s.activeColor ? '有効色: ' + (colorName[s.activeColor] || s.activeColor) + '　' : '') +
        (s.draw || '') + (s.dir ? '　' + s.dir : '')));
      var cards = el('div', 'pwsv-cards');
      if (s.top) cards.appendChild(el('div', 'pwsv-card uno-' + s.top.color, s.top.value));
      else cards.appendChild(el('span', 'sub', 'まだ場札がありません'));
      frag.appendChild(cards);
      frag.appendChild(playersRow(s.players));
      return frag;
    },

    caring: function (s) {
      var frag = document.createDocumentFragment();
      var box = el('div', 'pwsv-care');
      box.appendChild(el('div', 'nm', '🥚 ' + (s.name || '???')));
      box.appendChild(el('div', 'meta',
        [s.stage, s.age, s.weight, s.status].filter(Boolean).join('　')));
      function gauge(label, value, color) {
        var g = el('div', 'pwsv-gauge');
        g.appendChild(el('span', null, label + (value != null ? ' ' + value + '%' : '')));
        var bar = el('div', 'bar');
        var fill = el('i');
        fill.style.width = (value != null ? Math.max(0, Math.min(100, value)) : 0) + '%';
        fill.style.background = color;
        bar.appendChild(fill);
        g.appendChild(bar);
        return g;
      }
      box.appendChild(gauge('🍖 まんぷく', s.hunger, '#ff7a45'));
      box.appendChild(gauge('😊 ごきげん', s.happy, '#f472b6'));
      frag.appendChild(box);
      return frag;
    },
  };

  /* 牌コード -> 表示ラベル（'3m'->'三萬' '5pr'->'赤五筒' '7z'->'中'） */
  var NUM_KANJI = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  var HONOR_KANJI = ['', '東', '南', '西', '北', '白', '發', '中'];
  function tileLabel(code) {
    if (code === 'back') return '🀫';
    var m = /^(\d)([mpsz])(r)?$/.exec(String(code || ''));
    if (!m) return String(code || '?');
    var n = +m[1], suit = m[2];
    var base = suit === 'z' ? (HONOR_KANJI[n] || '?')
      : NUM_KANJI[n] + (suit === 'm' ? '萬' : suit === 'p' ? '筒' : '索');
    return (m[3] ? '赤' : '') + base;
  }
  function tileEl(code) {
    var t = el('span', 'pwsv-tile' + (code === 'back' ? ' back' : /r$/.test(code) ? ' red' : ''), tileLabel(code));
    return t;
  }

  function showBoard(state) {
    if (!root || !state) return;
    boardBox.innerHTML = '';
    var render = RENDERERS[state.game];
    if (render) {
      try { boardBox.appendChild(render(state)); }
      catch (e) { boardBox.appendChild(el('div', 'pwsv-empty', '盤面を表示できませんでした')); }
    } else {
      /* 未知のゲームは note / score のテキストで表示する */
      var lines = [];
      if (state.note) lines.push(state.note);
      if (state.score != null) lines.push('スコア ' + state.score);
      if (!lines.length) lines.push('プレイ中…');
      lines.forEach(function (line) { boardBox.appendChild(el('div', null, line)); });
    }
    show('board');
  }

  window.PWSpecView = {
    mount: mount,
    showFrame: showFrame,
    showBoard: showBoard,
    showFeed: showFeed,
    clear: clear,
  };
})();
