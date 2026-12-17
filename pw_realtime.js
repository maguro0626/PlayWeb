/* ============================================================
   PlayWeb リアルタイム系 共通アダプタ (pw_realtime.js / v246 第3波)
   既存ゲームの PeerJS protocol (sendOnline/sendNet + handleOnlineData/
   handleNetData) を GameSessionDO 中継へ差し替える。ゲーム本体の
   ルール・描画・ホスト権威シミュレーションはそのまま使う。

   PWRealtime.attach({
     game:'suica', machineId:'suica',
     setSend:function(f){ sendOnline = f; },       // 送信経路の差し替え
     handle:function(msg, fromSeat){ handleOnlineData(msg); },
     hello:function(){ return {t:'hello'}; },      // ゲスト→ホスト開始合図
     snapshotTypes:['board'],                      // snapshot中継するt
     proj:function(){ return {score:score}; },     // 相手/観戦投影(200ms)
     projDraw:function(g,w,h,d){},                 // 投影パネル描画
     projText:function(d){ return ''+d.score; },
     finishedCheck:function(){ return racePhase==='finished'; },
     onStart:function(sess,msg){}, onWelcome:function(sess,msg){},
     onFinished:function(sess,msg){}, onHostMigrated:function(sess,msg){},
     onPresence:function(sess,msg){}, onSpectator:function(sess){}
   });
   観戦: ホスト権威系はゲスト描画へスナップショットを流して再現、
   レース系は両者の投影パネルで再現する。入力送信は観戦時遮断。
   ============================================================ */
(function () {
  'use strict';

  function attach(opts) {
    if (!window.PW_MATCH || window.PW_MATCH.npc || !window.PWSession) return null;
    var spectator = window.PW_MATCH.role === 'spectator';
    var snapTypes = opts.snapshotTypes || ['state', 'snap', 'board'];
    var specTypes = opts.specHandleTypes || snapTypes.concat(['start', 'end', 'final', 'over', 'result', 'sync']);
    var projBySeat = {};
    var stats = { recv: 0, sent: 0, lastT: '', lastFrom: -1, projAt: 0 };
    var panel = null, panelCv = null, panelText = null, panelTitle = null;

    function makePanel() {
      if (opts.panel === false || !opts.proj) return;
      panel = document.createElement('div');
      panel.id = 'pwOppPanel';
      panel.setAttribute('data-testid', 'pw-opp-panel');
      panel.style.cssText = 'position:fixed;right:8px;top:calc(env(safe-area-inset-top,0px) + 104px);z-index:9997;width:148px;background:rgba(16,18,34,.92);color:#fff;border:1px solid rgba(125,211,252,.65);border-radius:14px;padding:7px 8px;font-size:12px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.4)';
      panelTitle = document.createElement('div');
      panelTitle.textContent = spectator ? '👀 観戦（両者の盤面）' : '⚔️ あいての盤面';
      panelTitle.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:4px';
      var tg = document.createElement('button');
      tg.type = 'button'; tg.textContent = '−';
      tg.setAttribute('aria-label', '相手盤面パネルを折りたたむ');
      tg.style.cssText = 'min-width:36px;min-height:36px;border-radius:999px;border:1px solid #888;background:transparent;color:#fff;font-weight:800;cursor:pointer';
      panelCv = document.createElement('canvas');
      panelCv.width = 264; panelCv.height = spectator ? 264 : 150;
      panelCv.setAttribute('data-testid', 'pw-opp-canvas');
      panelCv.style.cssText = 'width:132px;height:' + (spectator ? 132 : 75) + 'px;display:block;background:rgba(255,255,255,.06);border-radius:8px';
      panelText = document.createElement('div');
      panelText.setAttribute('data-testid', 'pw-opp-text');
      panelText.style.cssText = 'margin-top:4px;line-height:1.5;word-break:break-all';
      panelText.textContent = '相手の参加を待っています…';
      var body = document.createElement('div');
      body.appendChild(panelCv); body.appendChild(panelText);
      tg.onclick = function () {
        var hidden = body.style.display === 'none';
        body.style.display = hidden ? '' : 'none';
        tg.textContent = hidden ? '−' : '＋';
      };
      if(spectator){
        panel.style.cssText='position:fixed;inset:0;top:calc(48px + env(safe-area-inset-top,0px));z-index:9997;background:radial-gradient(ellipse at top,#192940,#090e20 75%);color:white;text-align:center;display:flex;align-items:center;justify-content:center;flex-direction:column;padding:46px 8px 8px;font:700 14px system-ui;box-sizing:border-box;overflow:auto';
        panelTitle.textContent='観戦中';
        panelTitle.style.cssText='color:#78f5d6;letter-spacing:.12em;margin:0 0 6px';
        body.style.cssText='display:flex;flex-direction:column;align-items:center;min-height:0;max-width:100%;gap:6px';
        panelCv.style.cssText='display:block;max-width:100%;border-radius:10px';
        tg.textContent='ゲーセンへ';tg.setAttribute('aria-label','観戦を終えてゲーセンへ');
        tg.style.cssText='position:absolute;right:10px;top:5px;min-height:36px;border:1px solid #7794ad;background:#182e49;border-radius:12px;color:white;padding:0 9px;font-size:12px';
        tg.onclick=()=>{sess.leave();location.href='arcade.html'};
        panelText.style.cssText='color:#f7f2dd;line-height:1.55;font-size:clamp(11px,3.5vw,14px)';
        const fit=()=>{
          const wide=innerWidth>innerHeight;
          panelCv.width=wide?1000:500;panelCv.height=wide?462:924;
          panelCv.style.width='min(96vw,'+(wide?'calc((100dvh - 176px)*2.16)':'calc((100dvh - 212px)*.54)')+',900px)';
          drawPanel();
        };
        addEventListener('resize',fit);fit();
      }
      panelTitle.appendChild(tg);
      panel.appendChild(panelTitle); panel.appendChild(body);
      document.body.appendChild(panel);
    }

    function drawPanel() {
      if (!panelCv) return;
      var g = panelCv.getContext('2d');
      var W = panelCv.width, H = panelCv.height;
      g.clearRect(0, 0, W, H);
      var seats = spectator ? [0, 1] : [sess && sess.seat === 0 ? 1 : 0];
      var texts = [];
      seats.forEach(function (seat, i) {
        var d = projBySeat[seat];
        var wide=spectator&&W>H;
        var hh=spectator&&!wide?H/2:H,ww=wide?W/2:W;
        g.save(); g.translate(wide?i*ww:0,wide?0:i*hh);
        g.beginPath();g.rect(0,0,ww,hh);g.clip();
        if(spectator){g.fillStyle=i?'#191d38':'#0c2534';g.fillRect(3,3,ww-6,hh-6);g.translate(10,12);hh-=22;ww-=20}
        g.fillStyle = 'rgba(255,255,255,.85)';
        g.font = spectator?'bold 24px sans-serif':'bold 20px sans-serif';
        g.fillText(spectator ? (seat === 0 ? 'ホスト' : 'ゲスト') : 'あいて', 6, 22);
        if (d && opts.projDraw) {
          try {
            if(spectator){
              const ratio={suica:2/3,blockblast:1,minesweeper:(d.w||9)/(d.h||9)}[opts.game];
              g.translate(0,12);hh-=12;
              if(ratio){const w=Math.min(ww,(hh-26)*ratio);g.translate((ww-w)/2,0);ww=w;hh=w/ratio+26}
            }
            opts.projDraw(g,ww,hh,d);
          } catch (e) {g.fillText('次の更新を待っています',6,54)}
        } else if (!d) {
          g.fillStyle = 'rgba(255,255,255,.5)';
          g.font = '18px sans-serif';
          g.fillText('待機中…', 6, 52);
        }
        g.restore();
        if (d) texts.push((spectator ? (seat === 0 ? 'ホスト ' : 'ゲスト ') : '') +
          (opts.projText ? opts.projText(d) : JSON.stringify(d).slice(0, 60)));
      });
      if (panelText && texts.length) panelText.textContent = texts.join(' ／ ');
    }

    function applyMsg(p, fromSeat) {
      if (!p || typeof p !== 'object') return;
      stats.recv++; stats.lastT = p.t || ''; stats.lastFrom = fromSeat;
      if (p.t === '__proj') {
        projBySeat[fromSeat] = p;
        stats.projAt = Date.now();
        drawPanel();
        return;
      }
      if (spectator && specTypes.indexOf(p.t) < 0) return;
      if (opts.handle) {
        try { opts.handle(p, fromSeat); } catch (e) {
          if (window.console) console.error('[pw-rt] handle', p.t, e);
        }
      }
    }

    var sess = PWSession.join({
      game: opts.game, machineId: opts.machineId || opts.game,
      onWelcome: function (msg) {
        var bySeat = msg.snapBySeat || {};
        Object.keys(bySeat).forEach(function (k) {
          var d = bySeat[k];
          if (d && d.p) applyMsg(d.p, Number(k));
        });
        if (msg.snapshot && msg.snapshot.p && !Object.keys(bySeat).length)
          applyMsg(msg.snapshot.p, msg.hostSeat || 0);
        drawPanel();
        if (opts.onWelcome) opts.onWelcome(sess, msg);
        // 途中参加(協力)/再接続: ゲストはhelloでホストから現在状態をもらう
        if (!spectator && msg.phase === 'playing' && sess.seat !== (msg.hostSeat || 0))
          sendHello();
        if (!spectator && msg.phase === 'playing' && sess.seat === (msg.hostSeat || 0) &&
            opts.onHostResume) opts.onHostResume(sess, msg);
      },
      onStart: function (msg) {
        if(panelText)panelText.textContent='盤面を受信中…';
        Object.keys(projBySeat).forEach(function (k) { delete projBySeat[k]; });
        if (opts.onStart) opts.onStart(sess, msg);
        drawPanel();
        // 開始バリア成立後、ゲストのhelloがホストの開始合図になる
        if (!spectator && sess.seat !== sess.hostSeat) sendHello();
        if (spectator && opts.onSpectatorStart) opts.onSpectatorStart(sess, msg);
      },
      onSnapshot: function (msg) {
        if (msg.snapBySeat) {
          Object.keys(msg.snapBySeat).forEach(function (k) {
            var d = msg.snapBySeat[k];
            if (d && d.p) applyMsg(d.p, Number(k));
          });
        } else if (msg.data && msg.data.p) applyMsg(msg.data.p, msg.from);
      },
      onEvent: function (msg) {
        if (msg.data && msg.data.p) applyMsg(msg.data.p, msg.from);
      },
      onPresence: function (msg) { if (opts.onPresence) opts.onPresence(sess, msg); },
      onHostMigrated: function (msg) {
        if (opts.onHostMigrated) opts.onHostMigrated(sess, msg);
        if (msg.snapshot && msg.snapshot.p) applyMsg(msg.snapshot.p, msg.hostSeat);
      },
      onFinished: function (msg) {
        if (window.PWLive && PWLive.finish) try { PWLive.finish(); } catch (e) {}
        if (panelText) panelText.textContent = spectator?'対戦終了 ・ 再戦を待っています':'対戦終了（再戦は上のボタンから）';
        if (opts.onFinished) opts.onFinished(sess, msg);
      },
      onPromoted: function (msg) {
        var wasSpectator = spectator;
        spectator = false;
        if (opts.onPromoted) opts.onPromoted(sess, msg);
        // 観戦画面のままではアダプタ側の役割が切り替わらないため、
        // プレイヤーとして入り直す(席はDO側で保持されている)。
        if (wasSpectator) {
          var u = new URL(location.href);
          u.searchParams.set('pw_role', msg.seat === sess.hostSeat ? 'host' : 'guest');
          location.replace(u.toString());
        }
      },
      onRotated: function (msg) {
        spectator = true;
        if (opts.onRotated) opts.onRotated(sess, msg);
        var u = new URL(location.href);
        u.searchParams.set('pw_role', 'spectator');
        location.replace(u.toString());
      },
    });
    if (!sess) return null;
    window.__pwSession = sess;

    function sendHello() {
      if (!opts.hello) return;
      var h;
      try { h = opts.hello(sess); } catch (e) { h = null; }
      if (h) sendObj(h);
    }

    function sendObj(obj) {
      if (!obj || spectator) return;
      if (obj.t === 'ping') return;
      stats.sent++;
      if (obj.t === 'rematch' || obj.t === 'rematchReq') { sess.rematch(); return; }
      if (obj.t === 'bye' || obj.t === 'leave') { sess.event(obj.t, { p: obj }); return; }
      if (snapTypes.indexOf(obj.t) >= 0) sess.snapshot({ p: obj });
      else sess.event(obj.t || 'msg', { p: obj });
    }
    if (opts.setSend) opts.setSend(sendObj);

    makePanel();
    if (spectator && opts.onSpectator) opts.onSpectator(sess);

    // 相手盤面/観戦投影: 変化の有無によらず5Hz(途中参加でも即出る)。
    // ホスト権威系の本体スナップショットはゲーム側タイマーが送る。
    if (opts.proj && !spectator) {
      setInterval(function () {
        if (sess.phase !== 'playing') return;
        var d;
        try { d = opts.proj(sess); } catch (e) { return; }
        if (!d) return;
        d.t = '__proj';
        sess.snapshot({ p: d });
        projBySeat[sess.seat] = d;
      }, opts.projMs || 200);
    }
    // 終了検知: ゲーム側の終了状態をDOへ確定させる(乱入発火・再戦表示)
    if (opts.finishedCheck && !spectator) {
      setInterval(function () {
        if (sess.phase !== 'playing') return;
        var fin = false;
        try { fin = !!opts.finishedCheck(sess); } catch (e) {}
        if (fin) {
          var sc = 0;
          try { sc = opts.score ? opts.score() | 0 : 0; } catch (e) {}
          sess.finish({ score: sc });
        }
      }, 700);
    }

    var api = {
      sess: sess, stats: stats, projBySeat: projBySeat,
      send: sendObj, hello: sendHello,
      get spectator() { return spectator; },
    };
    window.__pwRt = api;
    return api;
  }

  window.PWRealtime = { attach: attach };
})();
