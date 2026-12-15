/* ============================================================
   PlayWeb ターン制・カード系 対戦画面 (pw_turn.js / v245 第2波)
   将棋・麻雀・UNO・大富豪・花札のゲーセン対戦は GameSessionDO の
   DO権威エンジンが正。ここは投影状態を描いて入力を送るだけ。
   手札は自分の分だけ届く（他家・観戦者は枚数のみ）ので、
   隠し情報は画面にも原理的に出ない。ソロ/CPU対戦は従来画面のまま。
   ============================================================ */
(function () {
  'use strict';
  var script = document.currentScript;
  var GAME = (script && script.dataset && script.dataset.game) || window.PW_GAME;
  if (!window.PW_MATCH || window.PW_MATCH.npc || !window.PWSession) return;
  if (['shogi', 'majan', 'uno', 'daihugou', 'hanahuda'].indexOf(GAME) < 0) return;

  var TITLES = { shogi: '将棋', majan: '麻雀', uno: 'UNO', daihugou: '大富豪', hanahuda: '花札こいこい' };
  var THEMES = {
    shogi: 'radial-gradient(120% 90% at 50% 0%,#3a2a18 0%,#1d1409 55%,#120c05 100%)',
    majan: 'radial-gradient(120% 90% at 50% 0%,#14532d 0%,#0b3d20 55%,#062915 100%)',
    uno: 'radial-gradient(120% 90% at 50% 0%,#3b1530 0%,#1e0f24 55%,#12081a 100%)',
    daihugou: 'radial-gradient(120% 90% at 50% 0%,#123a5c 0%,#0a2742 55%,#061a2e 100%)',
    hanahuda: 'radial-gradient(120% 90% at 50% 0%,#4a1220 0%,#2b0a14 55%,#1a060d 100%)',
  };
  var spectator = window.PW_MATCH.role === 'spectator';
  var state = null, presence = null, phase = 'connecting';
  var sel = {}; // ローカル選択状態
  var renderTimer = null, pendingRender = false, lastRenderAt = 0;

  var style = document.createElement('style');
  style.textContent = [
    '#pwTurn{position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;color:#fff;',
    'font-family:system-ui,-apple-system,"Hiragino Kaku Gothic ProN",sans-serif;overflow:hidden;',
    '-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}',
    '#pwTurn *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}',
    '.pwt-head{padding:calc(env(safe-area-inset-top,0px) + 100px) 12px 4px;text-align:center}',
    '.pwt-title{font-size:20px;font-weight:900;letter-spacing:.08em;text-shadow:0 2px 8px rgba(0,0,0,.6)}',
    '.pwt-banner{min-height:26px;font-size:15px;font-weight:800;color:#ffd34d;margin-top:2px}',
    '.pwt-players{display:flex;gap:6px;justify-content:center;flex-wrap:wrap;padding:4px 8px}',
    '.pwt-player{background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.25);border-radius:12px;',
    'padding:5px 10px;font-size:13px;font-weight:700;text-align:center;min-width:76px}',
    '.pwt-player.turn{border-color:#ffd34d;box-shadow:0 0 0 2px rgba(255,211,77,.55),0 4px 14px rgba(0,0,0,.4)}',
    '.pwt-player .sub{display:block;font-size:11px;opacity:.85;font-weight:600}',
    '.pwt-main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:4px 8px;min-height:0;overflow:auto}',
    '.pwt-hand{display:flex;flex-wrap:wrap;gap:5px;justify-content:center;padding:6px 8px calc(env(safe-area-inset-bottom,0px) + 8px);max-width:100%}',
    '.pwt-actions{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;padding:2px 8px}',
    '.pwt-btn{min-height:48px;border-radius:14px;border:0;padding:0 20px;font-size:16px;font-weight:900;cursor:pointer;',
    'background:linear-gradient(180deg,#ffe082,#ffb300);color:#3a2400;box-shadow:0 4px 0 #9a6a00,0 8px 18px rgba(0,0,0,.45)}',
    '.pwt-btn:active{transform:translateY(3px);box-shadow:0 1px 0 #9a6a00}',
    '.pwt-btn.sub{background:rgba(255,255,255,.14);color:#fff;box-shadow:none;border:1px solid rgba(255,255,255,.4)}',
    '.pwt-btn.danger{background:linear-gradient(180deg,#ff8a80,#e53935);color:#fff;box-shadow:0 4px 0 #7f1010}',
    '.pwt-btn.on{outline:3px solid #fff}',
    '.pwt-btn:disabled{opacity:.45}',
    '.pwt-log{font-size:12px;opacity:.85;text-align:center;padding:0 12px;min-height:16px}',
    '.pwt-card{width:52px;height:74px;border-radius:9px;border:2px solid rgba(0,0,0,.25);cursor:pointer;',
    'display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:900;',
    'box-shadow:0 3px 8px rgba(0,0,0,.45);transition:transform .12s;position:relative;background:#fff;color:#222}',
    '.pwt-card.sel{transform:translateY(-12px);outline:3px solid #ffd34d}',
    '.pwt-card.dim{opacity:.45}',
    '.pwt-lobby{background:rgba(0,0,0,.5);border:1px solid rgba(255,211,77,.6);border-radius:18px;padding:22px;text-align:center;max-width:92vw}',
    '.pwt-result{background:rgba(0,0,0,.72);border:2px solid #ffd34d;border-radius:18px;padding:20px 26px;text-align:center;max-width:94vw;box-shadow:0 18px 50px rgba(0,0,0,.6)}',
    '.pwt-result .big{font-size:24px;font-weight:900;color:#ffd34d;margin-bottom:8px}',
    /* 将棋 */
    '.pwt-shogi{display:grid;grid-template-columns:repeat(9,1fr);background:linear-gradient(160deg,#e8c07a,#c99a4b);',
    'border:3px solid #6d4c1e;border-radius:6px;box-shadow:0 14px 36px rgba(0,0,0,.55);width:min(94vw,52dvh,520px);aspect-ratio:1}',
    '.pwt-sq{border:.5px solid rgba(80,52,16,.65);display:flex;align-items:center;justify-content:center;cursor:pointer;position:relative;min-height:0}',
    '.pwt-sq.hint::after{content:"";width:34%;height:34%;border-radius:50%;background:rgba(30,110,40,.55)}',
    '.pwt-sq.sel{background:rgba(255,211,77,.65)}',
    '.pwt-sq.last{background:rgba(255,120,60,.45)}',
    '.pwt-piece{width:86%;height:92%;background:linear-gradient(165deg,#fff3cf,#e9c46a);color:#241505;',
    'clip-path:polygon(50% 0,94% 16%,100% 100%,0 100%,6% 16%);display:flex;align-items:center;justify-content:center;',
    'font-weight:900;font-size:clamp(13px,4.4vw,24px);font-family:"Hiragino Mincho ProN",serif}',
    '.pwt-piece.gote{transform:rotate(180deg)}',
    '.pwt-piece.promo{color:#b71c1c}',
    '.pwt-komadai{display:flex;gap:4px;align-items:center;min-height:44px;flex-wrap:wrap;justify-content:center}',
    '.pwt-koma{min-width:44px;height:44px;padding:0 6px;border-radius:8px;border:1px solid #6d4c1e;cursor:pointer;',
    'background:linear-gradient(165deg,#fff3cf,#e9c46a);color:#241505;font-weight:900;font-size:17px}',
    '.pwt-koma.sel{outline:3px solid #ffd34d;transform:translateY(-4px)}',
    /* 麻雀 */
    '.pwt-mj-ponds{display:grid;grid-template-columns:1fr 1fr;gap:6px;width:min(96vw,720px)}',
    '.pwt-pond{background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.18);border-radius:12px;padding:6px;min-height:74px}',
    '.pwt-pond .who{font-size:12px;font-weight:800;opacity:.9;margin-bottom:3px}',
    '.pwt-tiles{display:flex;flex-wrap:wrap;gap:2px}',
    '.pwt-tile{width:30px;height:42px;border-radius:5px;background:linear-gradient(180deg,#fffdf4,#e8e2cc);color:#1a1a2e;',
    'border:1px solid #b8b090;border-bottom:3px solid #9a946e;display:flex;flex-direction:column;align-items:center;justify-content:center;',
    'font-weight:900;font-size:15px;line-height:1.05;box-shadow:0 2px 5px rgba(0,0,0,.4)}',
    '.pwt-tile small{font-size:10px}',
    '.pwt-tile.big{width:44px;height:62px;font-size:21px;cursor:pointer}',
    '.pwt-tile.big small{font-size:13px}',
    '.pwt-tile.sel{transform:translateY(-10px);outline:3px solid #ffd34d}',
    '.pwt-tile.drawn{margin-left:10px}',
    '.pwt-tile.back{background:linear-gradient(180deg,#2e7d32,#1b5e20);border-color:#0d3311}',
    /* UNO/大富豪/花札 */
    '.pwt-uno{color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.5)}',
    '.pwt-uno .v{font-size:24px}',
    '.pwt-uno .c{font-size:11px}',
    '.pwt-field{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap}',
    '.pwt-pile{width:64px;height:92px;border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;',
    'font-weight:900;box-shadow:0 6px 16px rgba(0,0,0,.5);border:2px solid rgba(255,255,255,.7)}',
    '.pwt-hana{width:50px;height:76px;padding:0;overflow:hidden;justify-content:flex-start}',
    '.pwt-hana .band{width:100%;padding:3px 0;font-size:12px;color:#fff;text-align:center}',
    '.pwt-hana .nm{writing-mode:vertical-rl;font-size:14px;margin-top:5px;letter-spacing:.1em}',
    '.pwt-head{padding-top:calc(env(safe-area-inset-top,0px) + 54px)}',
    '.pwt-main{justify-content:safe center;overscroll-behavior:contain}.pwt-main>*{flex-shrink:0;max-width:100%;overflow-wrap:anywhere}',
    '.pwt-shogi{grid-template-rows:repeat(9,minmax(0,1fr))}.pwt-mj-ponds{max-width:100%}',
    '.pwt-players{flex-wrap:nowrap}.pwt-player{min-width:0;max-width:47%;padding:5px 6px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
    '.pwt-hand{max-height:33dvh;overflow-y:auto;overscroll-behavior:contain;padding-top:13px;min-height:0}.pwt-hand:empty{padding:0}',
    '.pwt-actions{padding-bottom:calc(env(safe-area-inset-bottom,0px) + 8px)}.pwt-actions:empty{padding:0}',
    '.pwt-btn{padding:0 12px;font-size:14px;min-height:42px}',
    '@media (max-width:430px){.pwt-card{width:clamp(36px,11.55vw,46px);height:clamp(54px,16.7vw,68px)}',
    '.pwt-tile.big{width:clamp(31px,10.1vw,42px);height:50px}.pwt-player{font-size:12px}.pwt-result{padding:10px}.pwt-result .big{font-size:18px}}',
    '@media (orientation:portrait) and (max-height:680px){.pwt-head{display:flex;align-items:center;justify-content:space-evenly;padding-top:calc(env(safe-area-inset-top,0px) + 49px)}',
    '.pwt-title{font-size:15px}.pwt-banner{font-size:12px;min-height:0}.pwt-main{gap:5px}.pwt-komadai{min-height:27px}.pwt-shogi{width:clamp(225px,49dvh,92vw)}',
    '.pwt-player{padding:2px 4px}.pwt-log{font-size:11px;max-height:30px;overflow:auto}.pwt-pond{min-height:53px;padding:3px}.pwt-tile:not(.big){height:31px;width:23px;font-size:12px}.pwt-pond .who{font-size:11px}',
    '.pwt-field{gap:5px}.pwt-hana .nm{font-size:12px}.pwt-hana .band{font-size:11px;padding:0}.pwt-btn{padding:0 8px;font-size:13px;min-height:37px}}',
    '@media (orientation:landscape) and (max-height:540px){',
    '#pwTurn{display:grid;padding:calc(env(safe-area-inset-top,0px) + 50px) 8px 6px;grid-template-columns:minmax(0,1fr) minmax(0,1.12fr);grid-template-rows:auto auto minmax(0,1fr) auto auto;grid-template-areas:"board title" "board seats" "board hand" "board log" "board actions"}',
    '.pwt-head{grid-area:title;padding:0 4px;display:flex;align-items:center;justify-content:space-evenly;gap:4px}.pwt-title{font-size:15px}.pwt-banner{font-size:12px;min-height:0}',
    '.pwt-players{grid-area:seats;gap:3px;padding:4px}.pwt-player{padding:3px;font-size:12px}',
    '.pwt-main{grid-area:board;gap:4px;padding:2px}.pwt-actions{grid-area:actions;gap:5px;padding:2px 3px 6px;max-height:32dvh;overflow:auto}',
    '.pwt-log{grid-area:log;font-size:11px;line-height:15px;max-height:30px;overflow:auto}.pwt-btn{font-size:13px;min-height:36px;padding:0 9px}',
    '.pwt-hand{grid-area:hand;align-content:safe center;max-height:none;gap:4px;padding:12px 4px 3px}',
    '.pwt-card{width:39px;height:56px}.pwt-tile.big{width:33px;height:46px}.pwt-shogi{width:clamp(225px,min(43vw,100dvh - 117px),520px)}',
    '.pwt-piece{font-size:clamp(14px,4dvh,21px)}.pwt-komadai{font-size:12px;min-height:24px}.pwt-koma{height:26px;min-width:28px;font-size:14px}',
    '.pwt-lobby,.pwt-result{padding:9px;max-width:100%}.pwt-result .big{font-size:16px}.pwt-hana .nm{font-size:12px}.pwt-hana .band{font-size:11px;padding:0}}',
  ].join('');
  document.head.appendChild(style);

  var root = document.createElement('div');
  root.id = 'pwTurn';
  root.dataset.testid = 'pw-turn-root';
  root.style.background = THEMES[GAME];
  root.innerHTML = '<div class="pwt-head"><div class="pwt-title"></div><div class="pwt-banner"></div></div>' +
    '<div class="pwt-players"></div><div class="pwt-main"></div>' +
    '<div class="pwt-log"></div><div class="pwt-actions"></div><div class="pwt-hand"></div>';
  function mount() { document.body.appendChild(root); render(); }

  var sess = PWSession.join({
    game: GAME, machineId: GAME,
    onWelcome: function (msg) {
      spectator = msg.spectator;
      phase = msg.phase;
      if (msg.snapshot) state = msg.snapshot;
      scheduleRender();
    },
    onPresence: function (msg) { presence = msg; phase = msg.phase; scheduleRender(); },
    onStart: function (msg) {
      phase = 'playing'; sel = {};
      // フロアの台状態を募集→対戦中へ（4人台ロビーの締切）
      if (window.PWLive && PWLive.state) try { PWLive.state({ kind: 'turn', started: true }); } catch (e) {}
      if (msg.snapshot) state = msg.snapshot;
      scheduleRender();
    },
    onState: function (msg) { if (msg.snapshot) state = msg.snapshot; scheduleRender(); },
    onRejected: function (msg) {
      if (msg.snapshot) state = msg.snapshot;
      toast(msg.reason || 'その操作はできません');
      scheduleRender();
    },
    onFinished: function (msg) {
      phase = 'finished';
      if (msg.resultText && state) state.resultText = msg.resultText;
      scheduleRender();
      if (window.PWLive) PWLive.finish();
    },
    onPromoted: function () { spectator = false; toast('乱入成立！次のゲームから参加します'); },
    onRotated: function () { spectator = true; state = null; sel = {}; scheduleRender(); },
    onQueued: function (msg) { toast(msg.reason); },
  });
  window.__pwSession = sess;
  window.__pwTurn = { get state() { return state; }, get seat() { return sess.seat; }, sess: sess, game: GAME };
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  function act(data) { sess.action(data); }
  function toast(text) {
    var old = document.getElementById('pwTurnToast');
    if (old) old.remove();
    var el = document.createElement('div');
    el.id = 'pwTurnToast';
    el.style.cssText = 'position:fixed;left:50%;bottom:110px;transform:translateX(-50%);z-index:9999;' +
      'background:rgba(20,22,38,.97);color:#fff;border:1px solid #ffd34d;border-radius:14px;padding:12px 16px;' +
      'font-size:15px;font-weight:700;max-width:92vw;text-align:center;box-shadow:0 10px 30px rgba(0,0,0,.5)';
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.remove(); }, 3200);
  }
  function scheduleRender() {
    var now = Date.now();
    var wait = Math.max(0, 50 - (now - lastRenderAt));
    if (renderTimer) { pendingRender = true; return; }
    renderTimer = setTimeout(function () {
      renderTimer = null; lastRenderAt = Date.now(); render();
      if (pendingRender) { pendingRender = false; scheduleRender(); }
    }, wait);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }
  function btn(label, cls, fn, testid) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'pwt-btn ' + (cls || ''); b.textContent = label;
    if (testid) b.dataset.testid = testid;
    b.onclick = fn;
    return b;
  }

  function render() {
    if (!root.parentNode) return;
    root.querySelector('.pwt-title').textContent =
      TITLES[GAME] + (spectator ? '（観戦中）' : '') + (state && state.round > 1 ? ' 第' + state.round + '戦' : '');
    var banner = root.querySelector('.pwt-banner');
    var main = root.querySelector('.pwt-main');
    var hand = root.querySelector('.pwt-hand');
    var actions = root.querySelector('.pwt-actions');
    var playersEl = root.querySelector('.pwt-players');
    var logEl = root.querySelector('.pwt-log');
    main.innerHTML = ''; hand.innerHTML = ''; actions.innerHTML = ''; playersEl.innerHTML = '';

    if (phase === 'waiting' || !state) { renderLobby(main, banner); logEl.textContent = ''; return; }

    // プレイヤー帯
    state.players.forEach(function (p, i) {
      var sub = '';
      if (GAME === 'majan') sub = p.score + '点' + (state.riichi[i] ? ' リーチ' : '') + (i === state.dealer ? ' 親' : '');
      else if (GAME === 'hanahuda') sub = p.score + '文';
      else if (state.handCounts) sub = '手札' + state.handCounts[i] + '枚';
      if (GAME === 'daihugou' && state.finishedOrder) {
        var pos = state.finishedOrder.indexOf(i);
        if (pos >= 0) sub = (pos + 1) + '位で上がり';
      }
      var d = el('<div class="pwt-player' + (state.turn === i && state.phase === 'play' ? ' turn' : '') + '">' +
        esc(p.name) + (p.cpu ? ' 🤖' : '') + (i === sess.seat && !spectator ? '（あなた）' : '') +
        '<span class="sub">' + esc(sub) + '</span></div>');
      playersEl.appendChild(d);
    });
    logEl.textContent = (state.log || []).slice(-2).join('　');

    if (state.phase === 'finished' || phase === 'finished') {
      banner.textContent = '対戦終了';
      var box = el('<div class="pwt-result"><div class="big">' + esc(state.resultText || '対戦終了') + '</div></div>');
      main.appendChild(box);
      if (!spectator) {
        actions.appendChild(btn('↻ 再戦する', '', function () { sess.rematch(); toast('再戦を申し込みました'); }, 'pw-rematch'));
      }
      renderBoard(main, hand, actions, true);
      return;
    }

    var myTurn = !spectator && state.turn === sess.seat;
    banner.textContent = spectator ? '観戦中：' + state.players[state.turn].name + ' の番'
      : myTurn ? 'あなたの番です' : state.players[state.turn].name + ' の番です…';
    var delegated = !spectator && state.players[sess.seat] && state.players[sess.seat].cpu;
    if (delegated) banner.textContent = 'CPU代打中 ・ ' + state.players[state.turn].name + ' の番';
    renderBoard(main, hand, actions, false);
    if (delegated) {
      hand.replaceChildren();
      Array.from(actions.children).forEach(function (b) {
        if (b.dataset.testid !== 'pw-next-hand') b.remove();
      });
    } else if (!spectator) {
      var canDelegate = state.players.length > 2;
      actions.appendChild(btn(canDelegate ? 'CPUに交代' : '投了', 'sub danger', function () {
        if (confirm(canDelegate ? '今回の対戦をCPUに任せますか？ 次の対戦から操作できます。' : '投了しますか？')) act({ kind: 'resign' });
      }, 'pw-resign'));
    }
  }

  function renderLobby(main, banner) {
    banner.textContent = 'ロビー';
    var seats = presence ? (presence.seats || []) : [];
    var capacity = presence ? (presence.capacity || 2) : 2;
    var filled = seats.filter(Boolean).length;
    var rows = '';
    for (var i = 0; i < capacity; i++) {
      var s = seats[i];
      rows += '<div style="font-size:16px;font-weight:800;margin:6px 0">' +
        (s ? '🪑 ' + esc(s.name) + (i === sess.seat ? '（あなた）' : '')
           : '・ 空席' + (capacity > 2 ? '（CPU補充）' : '')) + '</div>';
    }
    var box = el('<div class="pwt-lobby"><div style="font-size:20px;font-weight:900;margin-bottom:8px">' +
      TITLES[GAME] + ' ロビー ' + filled + '/' + capacity + '人</div>' + rows +
      '<div style="opacity:.85;font-size:13px;margin-top:8px">' +
      (capacity > 2 ? '全員そろうと自動開始。ホストは空席をCPUで補充して今すぐ開始もできます。'
                    : '相手の参加を待っています…') + '</div></div>');
    main.appendChild(box);
    if (!spectator && sess.seat === 0 && capacity > 2) {
      var b = btn('▶ CPU補充で開始する', '', function () { act({ kind: 'start' }); }, 'pw-start');
      b.style.marginTop = '14px';
      box.appendChild(b);
    }
  }

  function renderBoard(main, hand, actions, finished) {
    if (GAME === 'shogi') renderShogi(main, hand, actions, finished);
    else if (GAME === 'uno') renderUno(main, hand, actions, finished);
    else if (GAME === 'daihugou') renderDaihugou(main, hand, actions, finished);
    else if (GAME === 'hanahuda') renderHanahuda(main, hand, actions, finished);
    else if (GAME === 'majan') renderMajan(main, hand, actions, finished);
  }

  /* ---------- 将棋 ---------- */
  var SG_NAME = { FU: '歩', KY: '香', KE: '桂', GI: '銀', KI: '金', KA: '角', HI: '飛', OU: '玉' };
  var SG_PROMO = { FU: 'と', KY: '成香', KE: '成桂', GI: '成銀', KA: '馬', HI: '龍' };
  function sgHints(r, c) {
    // 合法手の目安表示（最終判定はDO）。自玉の王手放置はDOが弾く。
    var p = state.board[r][c]; if (!p) return [];
    var f = p.o === 0 ? -1 : 1;
    var gold = [[f,-1],[f,0],[f,1],[0,-1],[0,1],[-f,0]];
    var steps = [], slides = [];
    if (p.p && ['FU','KY','KE','GI'].indexOf(p.t) >= 0) steps = gold;
    else if (p.t === 'FU') steps = [[f,0]];
    else if (p.t === 'KY') slides = [[f,0]];
    else if (p.t === 'KE') steps = [[2*f,-1],[2*f,1]];
    else if (p.t === 'GI') steps = [[f,-1],[f,0],[f,1],[-f,-1],[-f,1]];
    else if (p.t === 'KI') steps = gold;
    else if (p.t === 'OU') steps = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
    else if (p.t === 'KA') { slides = [[-1,-1],[-1,1],[1,-1],[1,1]]; if (p.p) steps = [[-1,0],[1,0],[0,-1],[0,1]]; }
    else if (p.t === 'HI') { slides = [[-1,0],[1,0],[0,-1],[0,1]]; if (p.p) steps = [[-1,-1],[-1,1],[1,-1],[1,1]]; }
    var out = [];
    steps.forEach(function (d) {
      var rr = r + d[0], cc = c + d[1];
      if (rr < 0 || rr > 8 || cc < 0 || cc > 8) return;
      var q = state.board[rr][cc];
      if (!q || q.o !== p.o) out.push(rr + ',' + cc);
    });
    slides.forEach(function (d) {
      var rr = r + d[0], cc = c + d[1];
      while (rr >= 0 && rr <= 8 && cc >= 0 && cc <= 8) {
        var q = state.board[rr][cc];
        if (!q) out.push(rr + ',' + cc);
        else { if (q.o !== p.o) out.push(rr + ',' + cc); break; }
        rr += d[0]; cc += d[1];
      }
    });
    return out;
  }
  function renderShogi(main, hand, actions, finished) {
    var me = spectator ? 0 : sess.seat;
    var flip = me === 1;
    var myTurn = !spectator && !finished && state.turn === sess.seat;
    function komadai(owner) {
      var wrap = el('<div class="pwt-komadai"></div>');
      var label = el('<span style="font-weight:800;font-size:13px">' + esc(state.players[owner].name) + ' 持ち駒:</span>');
      wrap.appendChild(label);
      var counts = {};
      (state.hands[owner] || []).forEach(function (t) { counts[t] = (counts[t] || 0) + 1; });
      Object.keys(counts).forEach(function (t) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'pwt-koma' + (sel.drop === t && owner === me ? ' sel' : '');
        b.textContent = SG_NAME[t] + (counts[t] > 1 ? '×' + counts[t] : '');
        b.dataset.testid = 'pw-koma';
        b.disabled = !(myTurn && owner === me);
        b.onclick = function () { sel = { drop: sel.drop === t ? null : t }; scheduleRender(); };
        wrap.appendChild(b);
      });
      if (!Object.keys(counts).length) wrap.appendChild(el('<span style="opacity:.7">なし</span>'));
      return wrap;
    }
    main.appendChild(komadai(1 - me));
    var board = el('<div class="pwt-shogi" data-testid="pw-shogi-board"></div>');
    var hints = sel.from ? sgHints(sel.from[0], sel.from[1]) : [];
    for (var vi = 0; vi < 81; vi++) {
      var r = flip ? 8 - ((vi / 9) | 0) : (vi / 9) | 0;
      var c = flip ? 8 - (vi % 9) : vi % 9;
      (function (r, c) {
        var p = state.board[r][c];
        var sq = el('<div class="pwt-sq' +
          (sel.from && sel.from[0] === r && sel.from[1] === c ? ' sel' : '') +
          (hints.indexOf(r + ',' + c) >= 0 ? ' hint' : '') +
          (state.lastMove && state.lastMove.to[0] === r && state.lastMove.to[1] === c ? ' last' : '') + '"></div>');
        sq.dataset.r = r; sq.dataset.c = c; sq.dataset.testid = 'pw-sq';
        if (p) {
          var piece = el('<div class="pwt-piece' + (p.o !== me ? ' gote' : '') + (p.p ? ' promo' : '') + '">' +
            (p.p && SG_PROMO[p.t] ? SG_PROMO[p.t] : SG_NAME[p.t]) + '</div>');
          sq.appendChild(piece);
        }
        sq.onclick = function () {
          if (!myTurn) return;
          if (sel.drop) {
            if (!p) { act({ kind: 'drop', piece: sel.drop, to: [r, c] }); sel = {}; }
            return;
          }
          if (sel.from) {
            if (sel.from[0] === r && sel.from[1] === c) { sel = {}; scheduleRender(); return; }
            if (hints.indexOf(r + ',' + c) >= 0) {
              var piece2 = state.board[sel.from[0]][sel.from[1]];
              var zone = piece2.o === 0 ? function (x) { return x <= 2; } : function (x) { return x >= 6; };
              var canPromo = !piece2.p && ['FU','KY','KE','GI','KA','HI'].indexOf(piece2.t) >= 0 &&
                (zone(sel.from[0]) || zone(r));
              var mustPromo = canPromo && ((piece2.t === 'FU' || piece2.t === 'KY') &&
                (piece2.o === 0 ? r === 0 : r === 8) || piece2.t === 'KE' && (piece2.o === 0 ? r <= 1 : r >= 7));
              var from = sel.from; sel = {};
              if (mustPromo) act({ kind: 'move', from: from, to: [r, c], promote: true });
              else if (canPromo) {
                sel = { promoAsk: { from: from, to: [r, c] } };
                scheduleRender();
              } else act({ kind: 'move', from: from, to: [r, c], promote: false });
              return;
            }
          }
          if (p && p.o === me) { sel = { from: [r, c] }; scheduleRender(); }
        };
        board.appendChild(sq);
      })(r, c);
    }
    main.appendChild(board);
    main.appendChild(komadai(me));
    if (sel.promoAsk) {
      var ask = sel.promoAsk;
      actions.appendChild(btn('成る', '', function () {
        sel = {}; act({ kind: 'move', from: ask.from, to: ask.to, promote: true });
      }, 'pw-promo'));
      actions.appendChild(btn('成らない', 'sub', function () {
        sel = {}; act({ kind: 'move', from: ask.from, to: ask.to, promote: false });
      }, 'pw-nopromo'));
    }
  }

  /* ---------- UNO ---------- */
  var UNO_COLORS = { r: '#e53935', y: '#f9a825', g: '#43a047', b: '#1e88e5', w: '#263238' };
  var UNO_CNAME = { r: '赤', y: '黄', g: '緑', b: '青', w: 'ワイルド' };
  function unoLabel(card) {
    return { skip: '⊘', rev: '⇄', wild: 'WILD', '+2': '+2', '+4': '+4' }[card.v] || card.v;
  }
  function unoCardEl(card, big) {
    var d = el('<div class="pwt-card pwt-uno" style="background:' + UNO_COLORS[card.c] + ';' +
      (big ? 'width:64px;height:92px;' : '') + '"><span class="v">' + unoLabel(card) + '</span>' +
      '<span class="c">' + UNO_CNAME[card.c] + '</span></div>');
    return d;
  }
  function renderUno(main, hand, actions, finished) {
    var top = state.discard[state.discard.length - 1];
    var field = el('<div class="pwt-field"></div>');
    var pile = el('<div class="pwt-pile" style="background:linear-gradient(160deg,#37474f,#102027)">山札<br>UNO</div>');
    pile.dataset.testid = 'pw-uno-deck';
    field.appendChild(pile);
    var topEl = unoCardEl(top, true);
    topEl.dataset.testid = 'pw-uno-top';
    field.appendChild(topEl);
    field.appendChild(el('<div style="font-weight:900;font-size:16px">現在の色: <span style="color:' +
      UNO_COLORS[state.color] + ';background:#fff;border-radius:6px;padding:2px 8px">' + UNO_CNAME[state.color] +
      '</span><br>進行: ' + (state.dir === 1 ? '時計回り →' : '反時計回り ←') + '</div>'));
    main.appendChild(field);

    var myTurn = !spectator && !finished && state.turn === sess.seat && !state.pendingChallenge;
    if (state.pendingChallenge && !spectator && state.pendingChallenge.target === sess.seat && !finished) {
      actions.appendChild(btn('チャレンジする', 'danger', function () { act({ kind: 'challenge' }); }, 'pw-challenge'));
      actions.appendChild(btn('4枚引く', 'sub', function () { act({ kind: 'accept4' }); }, 'pw-accept4'));
    }
    if (sel.colorFor != null) {
      ['r', 'y', 'g', 'b'].forEach(function (c) {
        var b = btn(UNO_CNAME[c], '', function () {
          var id = sel.colorFor; var uno = !!sel.uno; sel = {};
          act({ kind: 'play', id: id, color: c, uno: uno });
        }, 'pw-color-' + c);
        b.style.background = UNO_COLORS[c]; b.style.color = '#fff';
        actions.appendChild(b);
      });
    }
    if (myTurn) {
      if (!state.drewThisTurn)
        actions.appendChild(btn('山札から引く', 'sub', function () { act({ kind: 'draw' }); }, 'pw-draw'));
      else
        actions.appendChild(btn('パス', 'sub', function () { act({ kind: 'pass' }); }, 'pw-pass'));
      var unoBtn = btn('UNO!宣言', sel.uno ? 'on' : 'sub', function () {
        sel.uno = !sel.uno; scheduleRender();
      }, 'pw-uno-declare');
      actions.appendChild(unoBtn);
    }
    // UNO宣言忘れ指摘
    if (!spectator && !finished) {
      state.players.forEach(function (p, i) {
        if (i !== sess.seat && state.handCounts[i] === 1 && !state.unoDeclared[i]) {
          actions.appendChild(btn(p.name + ' の宣言忘れ指摘', 'sub', function () {
            act({ kind: 'callout', target: i });
          }, 'pw-callout'));
        }
      });
    }
    var myHand = (!spectator && state.hands[sess.seat]) || [];
    myHand.forEach(function (card) {
      var d = unoCardEl(card, false);
      d.dataset.testid = 'pw-hand-card'; d.dataset.id = card.id;
      var playable = card.c === 'w' || card.c === state.color || card.v === top.v;
      if (myTurn && !playable) d.classList.add('dim');
      d.onclick = function () {
        if (!myTurn) return;
        if (card.c === 'w') { sel.colorFor = card.id; scheduleRender(); return; }
        var uno = !!sel.uno; sel = {};
        act({ kind: 'play', id: card.id, uno: uno });
      };
      hand.appendChild(d);
    });
    if (spectator) hand.appendChild(el('<div style="opacity:.85">手札は観戦画面には表示されません（枚数のみ）</div>'));
  }

  /* ---------- 大富豪 ---------- */
  var DF_SUIT = { S: '♠', H: '♥', D: '♦', C: '♣', J: '★' };
  function dfRank(r) { return { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: 'JOKER' }[r] || String(r); }
  function dfCardEl(card) {
    var red = card.s === 'H' || card.s === 'D';
    return el('<div class="pwt-card" style="color:' + (red ? '#c62828' : '#1a237e') + '">' +
      '<span style="font-size:22px">' + DF_SUIT[card.s] + '</span>' +
      '<span style="font-size:19px">' + dfRank(card.r) + '</span></div>');
  }
  function renderDaihugou(main, hand, actions, finished) {
    var info = [];
    if (state.revolution !== state.elevenBack) info.push('革命中（強さ逆転）');
    if (state.suitLock) info.push('スート縛り: ' + state.suitLock.map(function (s) { return DF_SUIT[s]; }).join(''));
    var field = el('<div class="pwt-field"></div>');
    if (state.field) {
      state.field.cards.forEach(function (card) {
        var d = dfCardEl(card); d.dataset.testid = 'pw-field-card'; field.appendChild(d);
      });
      field.appendChild(el('<div style="font-weight:800">' + esc(state.players[state.field.by].name) + ' の場札</div>'));
    } else {
      field.appendChild(el('<div style="font-size:18px;font-weight:800;opacity:.9">場は空です。好きな組み合わせを出せます</div>'));
    }
    main.appendChild(field);
    if (info.length) main.appendChild(el('<div style="font-weight:900;color:#ffd34d">' + esc(info.join(' ／ ')) + '</div>'));

    var myTurn = !spectator && !finished && state.turn === sess.seat;
    sel.ids = sel.ids || [];
    if (myTurn) {
      actions.appendChild(btn('出す（' + sel.ids.length + '枚）', '', function () {
        var ids = sel.ids.slice(); sel.ids = [];
        act({ kind: 'play', ids: ids });
      }, 'pw-play'));
      if (state.field)
        actions.appendChild(btn('パス', 'sub', function () { sel.ids = []; act({ kind: 'pass' }); }, 'pw-pass'));
    }
    var myHand = (!spectator && state.hands[sess.seat]) || [];
    myHand.forEach(function (card) {
      var d = dfCardEl(card);
      d.dataset.testid = 'pw-hand-card'; d.dataset.id = card.id;
      if (sel.ids.indexOf(card.id) >= 0) d.classList.add('sel');
      d.onclick = function () {
        if (!myTurn) return;
        var i = sel.ids.indexOf(card.id);
        if (i >= 0) sel.ids.splice(i, 1); else sel.ids.push(card.id);
        scheduleRender();
      };
      hand.appendChild(d);
    });
    if (spectator) hand.appendChild(el('<div style="opacity:.85">手札は観戦画面には表示されません（枚数のみ）</div>'));
  }

  /* ---------- 花札 ---------- */
  var HN_BAND = ['#2e7d32', '#ad1457', '#ec407a', '#6a1b9a', '#00838f', '#c62828',
                 '#ef6c00', '#455a64', '#f9a825', '#d84315', '#283593', '#4e342e'];
  function hnCardEl(card) {
    var kind = { bright: '光', animal: 'タネ', ribbonR: '短冊', ribbonB: '青短', plain: 'カス' }[card.k];
    return el('<div class="pwt-card pwt-hana"><div class="band" style="background:' + HN_BAND[card.m - 1] + '">' +
      card.name.split('・')[0] + '月</div><div class="nm">' + esc(card.name.split('・')[1] || '') +
      '</div><div style="font-size:10px;opacity:.75">' + kind + '</div></div>');
  }
  function renderHanahuda(main, hand, actions, finished) {
    main.appendChild(el('<div style="font-weight:900">第' + state.roundNo + '局／全' + state.totalRounds +
      '局　親: ' + esc(state.players[state.dealer].name) + '　山札' + state.deckCount + '枚</div>'));
    // 取り札（公開情報）
    [1, 0].forEach(function (owner) {
      var wrap = el('<div style="width:min(100%,760px)"><div style="font-size:12px;font-weight:800">' +
        esc(state.players[owner].name) + ' の取り札（' + state.captured[owner].length + '枚）</div></div>');
      var row = el('<div class="pwt-tiles"></div>');
      state.captured[owner].forEach(function (card) {
        var d = hnCardEl(card);
        d.style.width = '34px'; d.style.height = '52px'; d.style.cursor = 'default';
        row.appendChild(d);
      });
      wrap.appendChild(row);
      main.appendChild(wrap);
    });
    var myTurn = !spectator && !finished && state.turn === sess.seat && state.koiDecision == null;
    if (state.pendingDraw) {
      var pd = el('<div class="pwt-field"><span style="font-weight:900">山札:</span></div>');
      var pdc = hnCardEl(state.pendingDraw); pdc.dataset.testid = 'pw-drawn-card';
      pd.appendChild(pdc);
      main.appendChild(pd);
    }
    var field = el('<div class="pwt-field" data-testid="pw-hana-field"></div>');
    state.field.forEach(function (card) {
      var d = hnCardEl(card);
      d.dataset.testid = 'pw-field-card'; d.dataset.id = card.id;
      var selectable = myTurn && ((sel.card && card.m === sel.card.m) ||
        (state.pendingDraw && sess.seat === state.turn && card.m === state.pendingDraw.m));
      if (selectable) d.style.outline = '3px solid #ffd34d';
      d.onclick = function () {
        if (!myTurn || spectator) return;
        if (state.pendingDraw && state.turn === sess.seat) {
          act({ kind: 'drawPlay', fieldId: card.id }); sel = {}; return;
        }
        if (sel.card && card.m === sel.card.m) {
          act({ kind: 'play', id: sel.card.id, fieldId: card.id }); sel = {};
        }
      };
      field.appendChild(d);
    });
    main.appendChild(field);
    if (state.koiDecision != null && !finished) {
      if (!spectator && state.koiDecision === sess.seat) {
        actions.appendChild(btn('こいこい！', 'danger', function () { act({ kind: 'koi' }); }, 'pw-koi'));
        actions.appendChild(btn('勝負（上がる）', '', function () { act({ kind: 'shobu' }); }, 'pw-shobu'));
      } else {
        main.appendChild(el('<div style="font-weight:900;color:#ffd34d">' +
          esc(state.players[state.koiDecision].name) + ' がこいこい判断中…</div>'));
      }
    }
    if (myTurn && state.pendingDraw && state.turn === sess.seat) {
      var matches = state.field.filter(function (c) { return c.m === state.pendingDraw.m; });
      if (matches.length !== 2)
        actions.appendChild(btn('山札を場へ出す', '', function () { act({ kind: 'drawPlay' }); }, 'pw-draw-play'));
      else
        actions.appendChild(el('<span style="font-weight:800">取る札を場から選んでください</span>'));
    }
    var myHand = (!spectator && state.hands[sess.seat]) || [];
    myHand.forEach(function (card) {
      var d = hnCardEl(card);
      d.dataset.testid = 'pw-hand-card'; d.dataset.id = card.id;
      if (sel.card && sel.card.id === card.id) d.classList.add('sel');
      d.onclick = function () {
        if (!myTurn || state.pendingDraw) return;
        var matches = state.field.filter(function (c) { return c.m === card.m; });
        if (matches.length === 2) { sel = { card: card }; toast('取る札を場から選んでください'); scheduleRender(); return; }
        sel = {};
        act({ kind: 'play', id: card.id });
      };
      hand.appendChild(d);
    });
    if (spectator) hand.appendChild(el('<div style="opacity:.85">手札は観戦画面には表示されません（枚数のみ）</div>'));
  }

  /* ---------- 麻雀 ---------- */
  var MJ_SUIT = ['萬', '筒', '索'];
  var MJ_HONOR = ['東', '南', '西', '北', '白', '發', '中'];
  var MJ_NUM = '一二三四五六七八九';
  function mjTileEl(id, big) {
    var t = id >> 2;
    var main, sub, color = '#1a1a2e';
    if (t >= 27) { main = MJ_HONOR[t - 27]; sub = ''; color = t >= 31 ? '#b71c1c' : '#1a1a2e'; }
    else {
      main = MJ_NUM[t % 9]; sub = MJ_SUIT[(t / 9) | 0];
      color = ['#b71c1c', '#1565c0', '#2e7d32'][(t / 9) | 0];
    }
    return el('<div class="pwt-tile' + (big ? ' big' : '') + '" style="color:' + color + '">' +
      '<span>' + main + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>');
  }
  function renderMajan(main, hand, actions, finished) {
    var winds = ['東', '南', '西', '北'];
    main.appendChild(el('<div style="font-weight:900">東' + state.handNo + '局' +
      (state.honba ? ' ' + state.honba + '本場' : '') + '　山' + state.wallCount + '枚　供託' + state.sticks + '本</div>'));
    var doraRow = el('<div class="pwt-field"><span style="font-weight:800">ドラ表示:</span></div>');
    (state.doraInd || []).forEach(function (id) { doraRow.appendChild(mjTileEl(id, false)); });
    main.appendChild(doraRow);

    var ponds = el('<div class="pwt-mj-ponds"></div>');
    for (var p = 0; p < 4; p++) {
      var pond = el('<div class="pwt-pond"><div class="who">' + winds[(p - state.dealer + 4) % 4] + ' ' +
        esc(state.players[p].name) + (state.riichi[p] ? ' リーチ' : '') +
        '　手牌' + state.handCounts[p] + '枚</div></div>');
      var meldRow = el('<div class="pwt-tiles"></div>');
      (state.melds[p] || []).forEach(function (m) {
        m.tiles.forEach(function (id) {
          var t = mjTileEl(id, false);
          t.style.background = 'linear-gradient(180deg,#fff3e0,#ffe0b2)';
          meldRow.appendChild(t);
        });
        meldRow.appendChild(el('<span style="width:6px"></span>'));
      });
      pond.appendChild(meldRow);
      var discRow = el('<div class="pwt-tiles" data-testid="pw-pond-' + p + '"></div>');
      (state.discards[p] || []).forEach(function (id) { discRow.appendChild(mjTileEl(id, false)); });
      pond.appendChild(discRow);
      ponds.appendChild(pond);
    }
    main.appendChild(ponds);

    if (state.sub === 'handEnd' && state.result && !finished) {
      var r = state.result;
      var text = r.kind === 'win'
        ? esc(state.players[r.winner].name) + (r.tsumo ? ' ツモ' : ' ロン') + ' ' + r.han + '翻' + r.fu + '符 ' +
          r.points + '点<br>' + r.yaku.map(function (y) { return esc(y[0]); }).join('・')
        : '流局（テンパイ: ' + r.tenpai.map(function (t, i) { return t ? esc(state.players[i].name) : null; })
            .filter(Boolean).join('・') + '）';
      main.appendChild(el('<div class="pwt-result"><div class="big">' + text + '</div></div>'));
      if (!spectator)
        actions.appendChild(btn('次の局へ', '', function () { act({ kind: 'next' }); }, 'pw-next-hand'));
      return;
    }

    var myTurn = !spectator && !finished && state.turn === sess.seat && state.sub === 'discard' && !state.pending;
    // 鳴き判断
    if (state.pending && !finished) {
      var opts = state.pending.myOptions || [];
      if (!spectator && opts.length) {
        opts.forEach(function (o) {
          var label = { ron: 'ロン！', pon: 'ポン', chi: 'チー', kan: 'カン' }[o.type];
          actions.appendChild(btn(label, o.type === 'ron' ? 'danger' : '', function () {
            act({ kind: 'claim', claim: o.type, tiles: o.tiles });
          }, 'pw-claim-' + o.type));
        });
        actions.appendChild(btn('見送る', 'sub', function () { act({ kind: 'claim', claim: 'pass' }); }, 'pw-claim-pass'));
      } else if (!spectator) {
        main.appendChild(el('<div style="font-weight:800">鳴き判断待ち…</div>'));
      }
    }
    if (myTurn) {
      if (state.drawn != null)
        actions.appendChild(btn('ツモ', 'danger', function () { act({ kind: 'tsumo' }); }, 'pw-tsumo'));
      if (!state.riichi[sess.seat]) {
        var riichiBtn = btn('リーチ宣言', sel.riichi ? 'on danger' : 'sub', function () {
          sel.riichi = !sel.riichi; toast(sel.riichi ? '捨てる牌を選んでください' : 'リーチ宣言をやめました');
          scheduleRender();
        }, 'pw-riichi');
        actions.appendChild(riichiBtn);
        // 暗槓・加槓候補
        var counts = {};
        (state.hands[sess.seat] || []).forEach(function (id) { counts[id >> 2] = (counts[id >> 2] || 0) + 1; });
        Object.keys(counts).forEach(function (t) {
          var ponMeld = (state.melds[sess.seat] || []).some(function (m) {
            return m.type === 'pon' && (m.tiles[0] >> 2) === Number(t);
          });
          if (counts[t] === 4 || (ponMeld && counts[t] === 1)) {
            actions.appendChild(btn('カン ' + (Number(t) >= 27 ? MJ_HONOR[t - 27] : MJ_NUM[t % 9] + MJ_SUIT[(t / 9) | 0]),
              'sub', function () { act({ kind: 'kan', tileType: Number(t) }); }, 'pw-kan'));
          }
        });
      }
      if (state.myFuriten) main.appendChild(el('<div style="color:#ff8a80;font-weight:800">フリテン（ロンできません）</div>'));
    }
    var myHand = (!spectator && state.hands[sess.seat]) || [];
    var sorted = myHand.slice().sort(function (a, b) { return a - b; });
    // ツモ牌は右端に分けて表示
    if (state.drawn != null && myTurn) {
      sorted = sorted.filter(function (id) { return id !== state.drawn; });
      sorted.push(state.drawn);
    }
    sorted.forEach(function (id) {
      var d = mjTileEl(id, true);
      d.dataset.testid = 'pw-hand-tile'; d.dataset.id = id;
      if (id === state.drawn && myTurn) d.classList.add('drawn');
      if (sel.tile === id) d.classList.add('sel');
      d.onclick = function () {
        if (!myTurn) return;
        if (sel.tile === id) {
          var riichi = !!sel.riichi; sel = {};
          act({ kind: 'discard', id: id, riichi: riichi });
        } else { sel.tile = id; scheduleRender(); }
      };
      hand.appendChild(d);
    });
    if (myTurn) hand.appendChild(el('<div style="width:100%;text-align:center;font-size:12px;opacity:.85">牌をタップで選択、もう一度タップで打牌</div>'));
    if (spectator) hand.appendChild(el('<div style="opacity:.85">手牌は観戦画面には表示されません（枚数・捨て牌・副露のみ）</div>'));
  }
})();
