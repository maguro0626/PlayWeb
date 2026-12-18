/* ============================================================
   PlayWeb 音ゲー共通アダプタ (pw_rhythm.js / v247 第4波)
   太鼓の超人・スターリズムを GameSessionDO へ移行する。
   両本体ともIIFE内のため、状態アクセスは attach の config
   アクセサ経由(本体側の attach 呼び出しがクロージャで渡す)。
   方式(調査文書§3 音ゲー): 判定は各自ローカル(譜面・UI配置・
   判定時計は本体のまま不変)。同期するのは
   - 開始バリア(PWSession) + ホスト選曲同期(sel snapshot)
   - サーバー時刻基準の開始予約(startAt)で同時開始
   - 判定バッチ2Hz(prog snapshot: スコア/コンボ/ゲージ/判定数/
     曲位置/判定列)。applyJudge毎の送信はここで500msへ束ねる
   - 終了(fin)両者そろって結果比較→再戦投票→次ラウンド選曲
   観戦: 譜面再現。観戦者は同じ曲・難易度を1.2秒遅れで演奏画面に
   入り、ホストの判定列を自分のチャートへ適用する(判定バッチが
   ノーツ到達前に届くための遅延)。両者のスコアはパネル表示。
   途中参加/再接続: snapshot(snapBySeat)の曲・開始時刻・判定
   バッチから曲途中へシーク復帰(スコア等も復元)。終了後は
   fin snapshot から結果画面を復元する。
   本体側配線:
     var rt = PWRhythm.attach({ game, machineId, getSel, applySel,
       isPlaying, getSongTime, getCounts, getMaxCombo, getMode,
       setHost, setConn, status, onNetData, resetVs, begin, stopSong,
       setSeek, restoreProg, applyRemoteJudge, chartIndex,
       getOppFin, setOppFin, getOppLeft, setOppLeft,
       getPendingVs, showVsResult, origLeave, origFinishOnline,
       getState, debugHit, debugFinish });
     if (rt) { sendNet = rt.sendNet; hostStartMatch = rt.hostStartMatch;
       requestRematch = rt.requestRematch; leaveOnline = rt.leaveOnline;
       finishOnline = rt.finishOnline; applyJudge = rt.wrapApplyJudge(applyJudge); }
   ============================================================ */
(function () {
  'use strict';
  var SPEC_DELAY_MS = 1200;   // 観戦譜面再現の遅延(判定バッチ先行用)
  var COUNTDOWN_SEC = 3.2;    // 本体startSong内のカウントダウン
  var PROG_MS = 500;          // 判定バッチ2Hz

  function attach(opts) {
    if (!window.PW_MATCH || window.PW_MATCH.npc || !window.PWSession) return null;
    var spectator = window.PW_MATCH.role === 'spectator';
    window.__pwSpectating = spectator;
    var isHost = window.PW_MATCH.role === 'host';
    var progBySeat = {}, finBySeat = {};
    var startInfo = null, hostSel = null, myFin = null, beginTimer = null;
    var finishedSent = false, leaving = false, begunRound = 0;
    var judgeQueue = [], pendingProg = null, progTimer = null, lastProgAt = 0;
    var selSentKey = '';
    var prepReady = {}, prepInFlight = false;
    var stats = { progSent: 0, progRecv: 0, judgeSent: 0, judgeApplied: 0,
                  localBeginAt: 0, startAtServer: 0, song: '', diff: '',
                  resumedAt: 0, selApplied: '', prepWaitMs: 0 };

    /* ---- 観戦パネル(両者の判定バッチを数値で見せる) ---- */
    var panel = null, panelBody = null;
    function makePanel() {
      if (!spectator) return;
      panel = document.createElement('div');
      panel.id = 'pwRhythmPanel';
      panel.setAttribute('data-testid', 'pw-rhythm-panel');
      panel.style.cssText = 'position:fixed;right:8px;top:calc(env(safe-area-inset-top,0px) + 104px);z-index:9997;width:196px;max-width:62vw;background:rgba(16,18,34,.92);color:#fff;border:1px solid rgba(255,211,77,.65);border-radius:14px;padding:8px 10px;font-size:12px;font-weight:700;line-height:1.55;box-shadow:0 8px 24px rgba(0,0,0,.4)';
      var title = document.createElement('div');
      title.style.cssText = 'display:flex;justify-content:space-between;align-items:center';
      var tg = document.createElement('button');
      tg.type = 'button'; tg.textContent = '観戦スコア ＋';
      tg.setAttribute('aria-expanded', 'false');
      tg.style.cssText = 'min-width:36px;min-height:36px;border-radius:999px;border:1px solid #888;background:transparent;color:#fff;font-weight:800;cursor:pointer';
      panelBody = document.createElement('div');
      panelBody.setAttribute('data-testid', 'pw-rhythm-body');
      panelBody.textContent = '開始を待っています…'; panelBody.style.display = 'none';
      tg.onclick = function () {
        var hidden = panelBody.style.display === 'none';
        panelBody.style.display = hidden ? '' : 'none';
        tg.textContent = hidden ? '観戦スコア −' : '観戦スコア ＋';
        tg.setAttribute('aria-expanded', String(hidden));
      };
      title.appendChild(tg);
      panel.appendChild(title); panel.appendChild(panelBody);
      (document.getElementById('ctrlRow') || document.body).prepend(panel);
    }
    function countsText(c) {
      if (!c) return '';
      return Object.keys(c).map(function (k) { return k + ' ' + c[k]; }).join(' / ');
    }
    function updatePanel() {
      if (!panelBody) return;
      var lines = [];
      [0, 1].forEach(function (seat) {
        var p = progBySeat[seat], f = finBySeat[seat];
        var label = seat === 0 ? 'ホスト' : 'ゲスト';
        if (f && f.fin) lines.push(label + ' 🏁 ' + Number(f.fin.score).toLocaleString() +
          '点 最大' + (f.fin.maxCombo || 0) + 'コンボ');
        else if (p) lines.push(label + ' ' + Number(p.score || 0).toLocaleString() + '点 ' +
          (p.combo || 0) + 'コンボ ゲージ' + Math.round(p.gauge || 0) + '%<br>' + countsText(p.counts));
        else lines.push(label + ' 待機中…');
      });
      if (finBySeat[0] && finBySeat[1]) {
        var a = finBySeat[0].fin.score, b = finBySeat[1].fin.score;
        lines.push(a === b ? '🤝 引き分け' : '🏆 ' + (a > b ? 'ホスト' : 'ゲスト') + 'の勝ち');
      }
      panelBody.innerHTML = lines.join('<br>');
    }

    function status(t) { opts.status(t); }
    function mySeat() { return sess ? sess.seat : -1; }
    function setHost(v) { isHost = !!v && !spectator; opts.setHost(isHost); }

    /* ---- 判定バッチ送信(2Hzへ束ねる) ---- */
    function sendProgNow() {
      if (!pendingProg || spectator) return;
      var o = pendingProg; pendingProg = null;
      lastProgAt = Date.now();
      var judges = judgeQueue; judgeQueue = [];
      var sel = opts.getSel();
      var p = { t: 'prog', score: o.score, combo: o.combo, gauge: o.gauge,
                done: o.done || 0, counts: Object.assign({}, opts.getCounts() || {}),
                maxCombo: opts.getMaxCombo() || 0, tpos: opts.getSongTime() || 0,
                song: sel.song, diff: sel.diff,
                startAt: startInfo ? startInfo.startAt : 0,
                round: sess ? sess.round : 1, judges: judges };
      stats.progSent++; stats.judgeSent += judges.length;
      progBySeat[mySeat()] = p;
      sess.snapshot({ p: p });
    }
    function queueProg(o) {
      pendingProg = o;
      var wait = PROG_MS - (Date.now() - lastProgAt);
      if (wait <= 0) { sendProgNow(); return; }
      if (!progTimer) progTimer = setTimeout(function () {
        progTimer = null; sendProgNow();
      }, wait);
    }

    function maybeFinish() {
      if (spectator) { updatePanel(); return; }
      if (finishedSent || !myFin) return;
      if (opts.getOppFin() || opts.getOppLeft()) {
        finishedSent = true;
        sess.finish({ score: myFin.score });
      }
    }

    /* ---- 同時開始(サーバー時刻予約) ---- */
    function scheduleBegin(o, seekPos) {
      // start はイベントと復旧用スナップショットの両方で届く。同じ演奏を二重に開始しない。
      if (o.round && o.round !== sess.round) return;
      if (beginTimer !== null || opts.isPlaying() || (spectator && !sess.specAllowed)) return;
      var round = sess.round;
      startInfo = o;
      stats.startAtServer = o.startAt || 0;
      stats.song = o.song; stats.diff = o.diff;
      finBySeat = {}; myFin = null; finishedSent = false; judgeQueue = [];
      opts.setOppFin(null);
      opts.setOppLeft(false);
      if (!isHost || spectator) opts.applySel(o.song, o.diff);
      var delay = (o.startAt || sess.serverNow()) - sess.serverNow();
      if (spectator) delay += SPEC_DELAY_MS;
      /* 音源読込等で開始予約を過ぎて受け取った場合は、頭から始めて
         ズレたままにせず曲位置へシークして追いつく */
      if (delay < -1000 && typeof seekPos !== 'number') {
        var elapsed = (sess.serverNow() - (o.startAt || sess.serverNow())) / 1000;
        seekPos = Math.max(0, elapsed - (spectator ? SPEC_DELAY_MS / 1000 : 0));
        delay = 0;
      }
      status(spectator ? '👀 観戦開始！譜面を再現します' : '対戦開始！まもなく始まります…');
      beginTimer = setTimeout(function () {
        beginTimer = null;
        if (leaving || round !== sess.round || sess.phase !== 'playing' ||
            opts.isPlaying() || (spectator && !sess.specAllowed)) return;
        stats.localBeginAt = Date.now();
        begunRound = sess.round;
        if (typeof seekPos === 'number' && seekPos > 0) {
          opts.setSeek(seekPos);
          stats.resumedAt = seekPos;
        }
        opts.begin();
        if (spectator) {
          var vs = document.getElementById('vsRow');
          if (vs) vs.classList.add('hidden');
          var qb = document.getElementById('quitBtn');
          if (qb) qb.classList.add('hidden');
        }
      }, Math.max(0, delay));
    }

    /* 途中参加/再接続: snapshotの開始時刻から曲位置を逆算してシーク復帰。
       本体カウントダウン3.2秒ぶん先へシークし、復帰時点の曲位置に合わせる。 */
    function maybeResume() {
      if (!startInfo || opts.isPlaying() || beginTimer !== null || (spectator && !sess.specAllowed)) return false;
      if (!spectator && finBySeat[mySeat()]) return false;
      var elapsedSec = (sess.serverNow() - (startInfo.startAt || 0)) / 1000;
      var songPos = elapsedSec - COUNTDOWN_SEC - (spectator ? SPEC_DELAY_MS / 1000 : 0);
      if (songPos < -0.5) { scheduleBegin(startInfo); return true; }
      var own = progBySeat[mySeat()];
      var dur = opts.getDuration ? opts.getDuration(startInfo.song) : 0;
      if (!spectator && dur && songPos > dur + 2) {
        /* 切断中に曲が終わっていた: 直近判定バッチを最終結果として復元 */
        var fin = { score: own ? own.score || 0 : 0,
                    good: own && own.counts ? own.counts.good || 0 : 0,
                    ok: own && own.counts ? own.counts.ok || 0 : 0,
                    bad: own && own.counts ? own.counts.bad || 0 : 0,
                    maxCombo: own ? own.maxCombo || 0 : 0,
                    gauge: own ? own.gauge || 0 : 0 };
        myFin = fin;
        finBySeat[mySeat()] = { t: 'fin', fin: fin };
        sess.event('fin', { p: { t: 'fin', fin: fin } });
        sess.snapshot({ p: { t: 'fin', fin: fin } });
        showRestoredResult();
        maybeFinish();
        return true;
      }
      var seek = Math.max(0, songPos + COUNTDOWN_SEC);
      if (spectator) {
        /* 観戦は壁時計でなくホストの実曲位置(tpos)基準で1.2秒遅れに合わせる。
           音源読込等でホスト曲位置が壁時計より遅れている場合に、
           観戦側が先行して判定列が適用できなくなるのを防ぐ */
        var hostProg = progBySeat[sess.hostSeat || 0];
        if (hostProg && hostProg.tpos > 0)
          seek = Math.max(0, hostProg.tpos - SPEC_DELAY_MS / 1000 + COUNTDOWN_SEC);
      }
      scheduleBegin(startInfo, seek);
      status(spectator ? '👀 曲の途中から観戦に追随しました'
                       : '曲の途中から復帰しました（スコアも復元）');
      if (!spectator && own && own.t === 'prog') {
        /* 音源読込待ち(pendingStart)で開始が遅れると復元後に
           startSongがスコアを初期化してしまうため、演奏開始後に復元する */
        var rt0 = Date.now();
        var riv = setInterval(function () {
          if (opts.isPlaying() || Date.now() - rt0 > 20000) {
            clearInterval(riv);
            opts.restoreProg(own);
          }
        }, 300);
      }
      return true;
    }

    function showRestoredResult() {
      var mine = finBySeat[mySeat()], other = finBySeat[mySeat() === 0 ? 1 : 0];
      if (spectator) { updatePanel(); status('👀 対戦終了（結果を表示中）'); return; }
      if (!mine) return;
      myFin = mine.fin;
      if (other) {
        opts.setOppFin(other.fin);
        var res = { clear: (mine.fin.gauge || 0) >= 60, rank: '-', acc: 0 };
        opts.showVsResult(res, mine.fin, false);
        finishedSent = true;
      } else {
        var p = document.getElementById('resultPanel');
        if (p) {
          p.innerHTML = '<div class="rdetail" style="font-size:16px">あなたのスコア <b>' +
            Number(mine.fin.score).toLocaleString() + '</b><br>相手の終了を待っています…</div>';
          p.classList.remove('hidden');
        }
        opts.setPendingVs({ res: { clear: false, rank: '-', acc: 0 }, myFin: mine.fin, isBest: false });
      }
      status('結果画面を復元しました');
    }

    /* ---- 受信 ---- */
    function applyIncoming(p, fromSeat, replay) {
      if (!p || typeof p !== 'object') return;
      stats.progRecv++;
      if (p.t === 'sel') {
        hostSel = { song: p.song, diff: p.diff };
        if (!isHost || spectator) {
          opts.applySel(p.song, p.diff);
          stats.selApplied = p.song + '/' + p.diff;
          if (!opts.isPlaying()) status('ホストが選曲中: ' + p.song + '（' + p.diff + '）');
        }
        return;
      }
      if (p.t === 'prep') {
        /* 音源readyバリア: 両者の音源読込完了を確認してから開始予約する。
           読込未完のまま始めると pendingStart で片側だけ遅れてズレるため */
        if (replay || fromSeat === mySeat()) return;
        if (spectator) {
          if (opts.preload) opts.preload(p.song);
          return;
        }
        opts.applySel(p.song, p.diff);
        if (opts.preload) opts.preload(p.song);
        status('音源を準備しています…');
        var prepT0 = Date.now();
        var prepIv = setInterval(function () {
          var ready = !opts.audioReady || opts.audioReady(p.song);
          if (ready || Date.now() - prepT0 > 25000) {
            clearInterval(prepIv);
            sess.event('prep_ready', { p: { t: 'prep_ready', round: p.round } });
            status('準備OK。開始を待っています…');
          }
        }, 250);
        return;
      }
      if (p.t === 'prep_ready') { prepReady[fromSeat] = p.round; return; }
      if (p.t === 'start') {
        if (fromSeat === mySeat() && !spectator) return;
        if (replay) { startInfo = p; return; }
        scheduleBegin(p);
        return;
      }
      if (p.t === 'prog') {
        progBySeat[fromSeat] = p;
        if (p.song && p.startAt && !startInfo)
          startInfo = { t: 'start', song: p.song, diff: p.diff, startAt: p.startAt };
        if (spectator) {
          if (fromSeat === (sess.hostSeat || 0)) {
            (p.judges || []).forEach(function (j) {
              if (opts.applyRemoteJudge(j[0], j[1])) stats.judgeApplied++;
            });
            if (opts.isPlaying()) opts.restoreProg(p);
          }
          updatePanel();
          if (!opts.isPlaying() && sess.phase === 'playing') maybeResume();
        } else if (fromSeat !== mySeat()) {
          opts.onNetData(p);
          if (!opts.isPlaying() && sess.phase === 'playing' && !myFin &&
              begunRound !== sess.round) maybeResume();
        }
        return;
      }
      if (p.t === 'fin') {
        finBySeat[fromSeat] = p;
        if (spectator) { updatePanel(); return; }
        if (fromSeat !== mySeat()) opts.onNetData(p);
        maybeFinish();
        return;
      }
      if (p.t === 'leave') {
        if (!spectator && fromSeat !== mySeat()) opts.onNetData(p);
        if (spectator) status('👀 プレイヤーが退出しました');
        maybeFinish();
      }
    }

    var sess = PWSession.join({
      game: opts.game, machineId: opts.machineId || opts.game,
      onWelcome: function (msg) {
        spectator = msg.spectator;
        setHost(msg.seat === (msg.hostSeat || 0));
        opts.setConn({ open: true });
        var bySeat = msg.snapBySeat || {};
        Object.keys(bySeat).forEach(function (k) {
          var d = bySeat[k];
          if (d && d.p) applyIncoming(d.p, Number(k), true);
        });
        if (msg.phase === 'finished' || finBySeat[mySeat()]) showRestoredResult();
        else if (msg.phase === 'playing' && startInfo) maybeResume();
        else if (spectator) status('👀 観戦中（開始を待っています）');
        else status(isHost ? '相手の参加を待っています…（曲を選んでおけます）'
                           : 'ホストの選曲・開始を待っています…');
        updatePanel();
      },
      onStart: function (msg) {
        setHost(sess.seat === (msg.hostSeat != null ? msg.hostSeat : sess.hostSeat));
        opts.setConn({ open: true });
        progBySeat = {}; finBySeat = {}; myFin = null; finishedSent = false;
        startInfo = null; selSentKey = ''; prepReady = {}; prepInFlight = false;
        var rp = document.getElementById('resultPanel');
        if (rp) rp.classList.add('hidden');
        // 結果画面は playing=false の後もステージ用のCSSを保持する。
        clearTimeout(beginTimer); beginTimer = null;
        clearTimeout(progTimer); progTimer = null; pendingProg = null; judgeQueue = [];
        if (opts.isPlaying() || document.querySelector('#wrapEl.playing,#wrapEl.ingame')) opts.stopSong();
        opts.resetVs(); opts.setPendingVs(null);
        hostSel = null; begunRound = 0;
        ensureOnlineMode();
        if (spectator) status('👀 観戦中（ホストの選曲を待っています）');
        else if (isHost) {
          var b = document.getElementById('vsStartBtn');
          if (b) b.classList.remove('hidden');
          status('対戦相手が参加しました。選曲できます。');
        } else status('接続しました。ホストの選曲・開始を待っています…');
        updatePanel();
      },
      onSpectateChange: function (on) {
        if (!spectator || on) return;
        clearTimeout(beginTimer); beginTimer = null;
        startInfo = null; progBySeat = {}; finBySeat = {};
        if (opts.isPlaying()) opts.stopSong();
        status('観戦OFF'); updatePanel();
      },
      onSnapshot: function (msg) {
        if (msg.data && msg.data.p) applyIncoming(msg.data.p, msg.from, false);
        else if (msg.snapBySeat) Object.keys(msg.snapBySeat).forEach(function (k) {
          var d = msg.snapBySeat[k];
          if (d && d.p) applyIncoming(d.p, Number(k), false);
        });
      },
      onEvent: function (msg) {
        if (msg.data && msg.data.p) applyIncoming(msg.data.p, msg.from, false);
      },
      onPresence: function (msg) {
        if (spectator || sess.phase !== 'playing') return;
        var seats = msg.seats || [];
        var other = seats[sess.seat === 0 ? 1 : 0];
        if (other && other.held) status('相手の再接続を待っています…（60秒席保持）');
        else if (!other && startInfo && !opts.getOppLeft()) {
          opts.setOppLeft(true);
          var pv = opts.getPendingVs();
          if (pv) opts.showVsResult(pv.res, pv.myFin, pv.isBest);
          maybeFinish();
        }
      },
      onFinished: function (msg) {
        if (msg.reason === 'disconnect' || msg.reason === 'leave') {
          if (!spectator && !opts.getOppLeft()) {
            opts.setOppLeft(true);
            var pv = opts.getPendingVs();
            if (pv) opts.showVsResult(pv.res, pv.myFin, pv.isBest);
          }
        }
        status(spectator ? '👀 対戦終了' : '対戦終了（再戦は上のボタン／もう一度から）');
        updatePanel();
      },
      onBarrierTimeout: function (msg) { status('⚠️ ' + (msg.reason || '相手が来ませんでした')); },
      onPromoted: function (msg) {
        var u = new URL(location.href);
        u.searchParams.set('pw_role', msg.seat === sess.hostSeat ? 'host' : 'guest');
        location.replace(u.toString());
      },
      onRotated: function () {
        var u = new URL(location.href);
        u.searchParams.set('pw_role', 'spectator');
        location.replace(u.toString());
      },
    });
    if (!sess) return null;
    window.__pwSession = sess;

    function ensureOnlineMode() {
      if (opts.getMode() !== 'online') {
        var b = document.querySelector('button[data-m="online"]');
        if (b) b.click();
      }
      var lb = document.getElementById('leaveBtn');
      if (lb && !spectator) lb.classList.remove('hidden');
    }
    ensureOnlineMode();
    opts.setConn({ open: true });
    setHost(isHost);
    makePanel();
    if (spectator) {
      status('👀 観戦で入りました（開始を待っています）');
      // 観戦者は演奏入力を封鎖(譜面再現はホスト判定で進む)
      document.addEventListener('pointerdown', function (e) {
        if (opts.isPlaying() && e.target && e.target.tagName === 'CANVAS')
          e.stopPropagation();
      }, true);
      document.addEventListener('keydown', function (e) {
        if (opts.isPlaying() && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || ''))
          e.stopPropagation();
      }, true);
    }

    /* ---- 本体protocolの差し替え(本体側でローカル関数へ代入) ---- */
    function sendNet(o) {
      if (!o || spectator || leaving) return;
      if (o.t === 'ping') return;
      if (o.t === 'prog') { queueProg(o); return; }
      if (o.t === 'fin') {
        myFin = o.fin; finBySeat[mySeat()] = o;
        sess.event('fin', { p: o });
        sess.snapshot({ p: o }); // 再接続時の結果復元用
        maybeFinish();
        return;
      }
      if (o.t === 'rematch') {
        sess.rematch();
        status('再戦を申し込みました。相手の同意を待っています…');
        return;
      }
      if (o.t === 'leave') { sess.event('leave', { p: o }); return; }
      if (o.t === 'start') return; // hostStartMatch差し替え側で処理
      sess.event(o.t || 'msg', { p: o });
    }
    function hostStartMatch() {
      if (spectator) return;
      if (!isHost) { status('開始できるのはホストだけです'); return; }
      if (sess.phase !== 'playing') {
        status('相手の参加を待っています…（そろったら開始できます）');
        return;
      }
      if (prepInFlight) return;
      prepInFlight = true;
      opts.resetVs();
      var sel = opts.getSel();
      var round = sess.round;
      if (opts.preload) opts.preload(sel.song);
      status('音源を準備しています…（相手の準備完了を待っています）');
      sess.event('prep', { p: { t: 'prep', song: sel.song, diff: sel.diff, round: round } });
      var guestSeat = sess.seat === 0 ? 1 : 0;
      var t0 = Date.now();
      var iv = setInterval(function () {
        if (leaving) { clearInterval(iv); prepInFlight = false; return; }
        var ownReady = !opts.audioReady || opts.audioReady(sel.song);
        var guestReady = prepReady[guestSeat] === round;
        if ((ownReady && guestReady) || Date.now() - t0 > 25000) {
          clearInterval(iv);
          prepInFlight = false;
          stats.prepWaitMs = Date.now() - t0;
          var o = { t: 'start', song: sel.song, diff: sel.diff,
                    startAt: sess.serverNow() + 2500, round: round };
          sess.event('start', { p: o });
          sess.snapshot({ p: o });
          scheduleBegin(o);
        }
      }, 200);
    }
    function requestRematch() {
      if (spectator) return;
      sess.rematch();
      status('再戦を申し込みました。相手の同意を待っています…');
    }
    function leaveOnline() {
      if (!leaving) {
        leaving = true;
        try { sess.event('leave', { p: { t: 'leave' } }); } catch (e) {}
        try { sess.leave(); } catch (e) {}
      }
      if (opts.origLeave) opts.origLeave();
    }
    function finishOnline(res, totalScore, isBest) {
      if (spectator) { updatePanel(); status('👀 対戦終了（結果はパネルに表示）'); return; }
      clearTimeout(progTimer); progTimer = null;
      if (pendingProg) sendProgNow(); // fin の後に古い演奏状態を上書きしない
      if (opts.origFinishOnline) opts.origFinishOnline(res, totalScore, isBest);
      maybeFinish();
    }
    function wrapApplyJudge(orig) {
      return function (nt, res) {
        if (!spectator && opts.isPlaying()) {
          var idx = opts.chartIndex(nt);
          if (idx >= 0 && judgeQueue.length < 300) judgeQueue.push([idx, res]);
        }
        return orig(nt, res);
      };
    }

    /* 選曲同期: ホストの選曲をsnapshotで流し、ゲスト/観戦は追随+先読み。
       ゲストが勝手に変えた選曲はホスト選曲へ戻す。 */
    setInterval(function () {
      if (leaving || sess.phase !== 'playing' || opts.isPlaying()) return;
      var sel = opts.getSel();
      if (!spectator && isHost) {
        var key = sel.song + '/' + sel.diff + '/' + sess.round;
        if (key !== selSentKey) {
          selSentKey = key;
          sess.snapshot({ p: { t: 'sel', song: sel.song, diff: sel.diff, round: sess.round } });
        }
      } else if (hostSel && (sel.song !== hostSel.song || sel.diff !== hostSel.diff)) {
        opts.applySel(hostSel.song, hostSel.diff);
      }
    }, 500);

    var api = { sess: sess, stats: stats, progBySeat: progBySeat,
                finBySeat: finBySeat, spectator: spectator,
                sendNet: sendNet, hostStartMatch: hostStartMatch,
                requestRematch: requestRematch, leaveOnline: leaveOnline,
                finishOnline: finishOnline, wrapApplyJudge: wrapApplyJudge,
                state: function () { return opts.getState ? opts.getState() : {}; },
                debugHit: opts.debugHit, debugFinish: opts.debugFinish,
                debugPickShortest: opts.debugPickShortest,
                get startInfo() { return startInfo; } };
    window.__pwRhythm = api;
    return api;
  }

  window.PWRhythm = { attach: attach };
})();
