/* ============================================================
   PlayWeb 共通UI v271アイコン層
   機能層（ヘッダー/メニュー/ドロワー/シートの操作ボタン）の絵文字を、
   線の太さ・角の丸みをそろえた自前SVGアイコンに置き換える。
   neaticons 無料SVGの取得経路が確認できなかったため同等の線画で統一
   （ライセンス不明素材は使わない）。ゲーム固有の絵柄・筐体・キャラ、
   スタンプ、台タイルの絵文字は対象外。
   ロジック・セーブ・マルチ導線には触れない。テキストが動的に
   書き換わるボタンは MutationObserver で付け直す。
   ============================================================ */
(function () {
  'use strict';
  if (window.__pwMarqueeUiLoaded) return;
  window.__pwMarqueeUiLoaded = true;

  var P = {
    gamepad: '<path d="M6.2 5.3C3.5 5.5 2.5 8.1 2 11l-.9 5.1c-.6 3.3 2.2 4.7 4.3 2.7l2.7-2.6h7.8l2.7 2.6c2.1 2 4.9.6 4.3-2.7L22 11c-.5-2.9-1.5-5.5-4.2-5.7-2.4-.2-3.4.7-5.8.7s-3.4-.9-5.8-.7Z" fill="#126af0" stroke="none"/><path d="M5.2 11h4.4M7.4 8.8v4.4" stroke-width="1.6"/><g fill="currentColor" stroke="none"><circle cx="15.5" cy="12" r="1.15"/><circle cx="18" cy="9.5" r="1.15"/></g>',
    globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3.2 9h17.6M3.2 15h17.6"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 3.8V8h-4.2"/>',
    home: '<path d="m4 11 8-7 8 7M6.5 9.5V20h11V9.5M10 20v-5h4v5"/>',
    users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M3 20c.8-3.4 3.1-5 6-5s5.2 1.6 6 5"/><circle cx="17" cy="9.5" r="2.8"/><path d="M16.5 15.2c2.4.3 4 1.8 4.6 4.3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1-3.8 4-5.7 7.5-5.7s6.5 1.9 7.5 5.7"/>',
    list: '<path d="M8.5 6h12M8.5 12h12M8.5 18h12"/><circle cx="4.2" cy="6" r="1.15" fill="currentColor" stroke="none"/><circle cx="4.2" cy="12" r="1.15" fill="currentColor" stroke="none"/><circle cx="4.2" cy="18" r="1.15" fill="currentColor" stroke="none"/>',
    shirt: '<path d="M8.5 4 3.5 7.5 5.8 11l2-1v10h8.4V10l2 1 2.3-3.5L15.5 4a3.6 3.6 0 0 1-7 0Z"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.2 14.2c1 1.5 2.3 2.3 3.8 2.3s2.8-.8 3.8-2.3"/><circle cx="8.8" cy="9.6" r=".5" fill="currentColor"/><circle cx="15.2" cy="9.6" r=".5" fill="currentColor"/>',
    volume: '<path d="M4 9.5v5h3.5L13 19V5L7.5 9.5Z"/><path d="M16.2 9.2a4 4 0 0 1 0 5.6M18.6 6.8a7.4 7.4 0 0 1 0 10.4"/>',
    mute: '<path d="M4 9.5v5h3.5L13 19V5L7.5 9.5Z"/><path d="m16.5 9.5 5 5m0-5-5 5"/>',
    gear: '<path d="M4 7h9M17.5 7H20M4 12h3M11.5 12H20M4 17h11M19.5 17H20"/><circle cx="15.2" cy="7" r="2.3"/><circle cx="9.2" cy="12" r="2.3"/><circle cx="17.2" cy="17" r="2.3"/>',
    coin: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="4.6"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3.2"/>',
    seat: '<path d="M7 3.5V13M7 13h10.5v7.5M7 13v7.5M7 17h10.5"/>',
    mega: '<path d="m3.5 11 14-5.5v13L3.5 13Z"/><path d="M7 13.2V19a1.8 1.8 0 0 0 3.6 0v-4.6"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m4 7.5 8 6 8-6"/>',
    pencil: '<path d="M16.8 4.2a2.3 2.3 0 0 1 3.2 3.2L8.5 19 4 20.2 5.2 15.7Z"/>',
    download: '<path d="M12 3.5v11m0 0-4.5-4.5M12 14.5l4.5-4.5M4 17.5V20h16v-2.5"/>',
    upload: '<path d="M12 14.5v-11m0 0L7.5 8M12 3.5 16.5 8M4 17.5V20h16v-2.5"/>',
    trash: '<path d="M4 6.5h16M9.5 6V4h5v2M6 6.5l1 13.5h10L18 6.5M10 10.5v6M14 10.5v6"/>',
    logout: '<path d="M14.5 4H6.5v16h8M10.5 12h10m0 0-3.8-3.8M20.5 12l-3.8 3.8"/>',
    play: '<path d="M7 4.8v14.4L19 12Z"/>',
    swords: '<path d="m4.5 4.5 11 11M19.5 4.5l-11 11M14 18.5l1.8 1.8M8.2 20.3 10 18.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    grid: '<rect x="3.5" y="3.5" width="7.4" height="7.4" rx="2"/><rect x="13.1" y="3.5" width="7.4" height="7.4" rx="2"/><rect x="3.5" y="13.1" width="7.4" height="7.4" rx="2"/><rect x="13.1" y="13.1" width="7.4" height="7.4" rx="2"/>'
  };
  function svg(name) {
    return '<svg class="pw-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + P[name] + '</svg>';
  }
  var EMOJI_HEAD = /^[\s\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]+\s*/u;

  /* アイコンだけのボタン（バッジ等の子要素は残す） */
  function iconOnly(el, name) {
    if (!el || (el.dataset.pwIc === name && el.querySelector('.pw-ic'))) return;
    el.dataset.pwIc = name;
    var keep = [];
    Array.prototype.forEach.call(el.childNodes, function (n) {
      if (n.nodeType === 1 && !n.classList.contains('pw-ic')) keep.push(n);
    });
    el.innerHTML = svg(name);
    keep.forEach(function (n) { el.appendChild(n); });
  }
  /* 先頭絵文字をアイコンに替えてテキストは残す */
  function iconText(el, name) {
    if (!el || el.querySelector('.pw-label')) return;
    var text = '';
    Array.prototype.forEach.call(el.childNodes, function (n) {
      if (n.nodeType === 3) text += n.textContent;
    });
    var label = text.replace(EMOJI_HEAD, '').trim();
    var key = name + '|' + label;
    el.dataset.pwIc = key;
    var keep = [];
    Array.prototype.forEach.call(el.childNodes, function (n) {
      if (n.nodeType === 1 && !n.classList.contains('pw-ic')) keep.push(n);
    });
    el.innerHTML = svg(name) + '<span class="pw-label">' + label.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</span>';
    keep.forEach(function (n) { el.appendChild(n); });
  }

  var ONLY = {
    memberBtn: 'users', logBtn: 'list', dressBtn: 'shirt',
    stampBtn: 'smile', settingsBtn: 'gear'
  };
  var TEXT = {
    sitBtn: 'play', specBtn: 'eye', recruitBtn: 'mega',
    proxSit: 'play', proxSpec: 'eye', mapToggle: 'grid',
    pwaFeedbackBtn: 'mail', pwaProfEditBtn: 'pencil',
    pwaExportBtn: 'download', pwaRestoreBtn: 'upload',
    pwaResetData: 'trash', pwaLogout: 'logout', pwfReqSend: 'users',
    specIntrudeBtn: 'swords', ppIntrudeBtn: 'swords', ppMatchBtn: 'swords',
    logRefresh: 'list', bulletinPost: 'pencil'
  };
  var page = location.pathname.split('/').pop().replace(/\.html$/i, '');
  var game = page && !/^(arcade|index|plaza|pwdiag|taiko)$/.test(page);
  /* 音量アイコンの状態は各ゲームが更新したラベルから読み取る。
     一部のゲームは off クラスを使わず、絵文字だけが消音の手がかり。 */
  function soundIcon(btn) {
    if (btn.querySelector('.pw-ic')) return;
    var text = btn.textContent.trim();
    var muted = /🔇|✕|×|OFF|ミュート/i.test(text);
    var name = muted ? 'mute' : 'volume';
    btn.setAttribute('aria-label', 'サウンド');
    btn.setAttribute('aria-pressed', String(!muted));
    if (btn.matches('.subBtn, #btn-sound-setup, #set-sound') ||
        (page === 'reversi' || page === 'suica' || page === 'jump' || page === 'daihugou')) {
      iconText(btn, name);
    } else {
      iconOnly(btn, name);
    }
  }
  function apply() {
    try {
      var home = document.querySelector('.pw-home');
      if (home) iconOnly(home, 'gamepad');
      var tab = document.getElementById('pwTabAccount');
      if (tab && !tab.querySelector('.pw-ic')) tab.insertAdjacentHTML('afterbegin', svg('user'));
      var head = document.querySelector('.pw-drawer-head > span');
      if (head && !head.querySelector('.pw-ic')) iconText(head, 'user');
      iconOnly(document.getElementById('pwDrawerClose'), 'close');
      Object.keys(TEXT).forEach(function (id) {
        if (page !== 'arcade' && !/^pw[af]/.test(id)) return;
        var el = document.getElementById(id);
        if (!el || !el.textContent.trim()) return;
        var name = TEXT[id];
        if (id === 'recruitBtn') name = /^sit/.test(el.dataset.act) ? 'user' : 'swords';
        if (id === 'mapToggle' && el.getAttribute('aria-expanded') === 'true') name = 'close';
        iconText(el, name);
      });
      if (page !== 'arcade') return;
      Object.keys(ONLY).forEach(function (id) { iconOnly(document.getElementById(id), ONLY[id]); });
      var coin = document.getElementById('coinPill');
      if (coin && !coin.querySelector('.pw-ic')) {
        var num = coin.querySelector('#coinNum');
        coin.innerHTML = svg('coin') + ' ';
        if (num) coin.appendChild(num);
      }
      var mode = document.getElementById('modePill');
      if (mode && mode.textContent.trim()) {
        var mt = mode.textContent;
        iconText(mode, mt.indexOf('オンライン') >= 0 ? 'globe' : mt.indexOf('再接続') >= 0 ? 'refresh' : 'home');
      }
    } catch (e) { /* アイコン置換の失敗でゲームを止めない */ }
  }
  function start() {
    document.body.dataset.pwPage = page;
    if (game) document.body.classList.add('pw-game');
    if (game || page === 'arcade' || page === 'taiko') {
      var soundObserver = new MutationObserver(function (records) {
        records.forEach(function (record) { soundIcon(record.target); });
      });
      document.querySelectorAll('#soundBtn, #muteBtn, #sound-btn, #btn-sound-game, #btn-sound-setup, #titleMuteBtn, #pauseMuteBtn, #set-sound').forEach(function (btn) {
        if (btn.querySelector('#sound-icon')) return;
        soundIcon(btn);
        soundObserver.observe(btn, { childList:true });
      });
    }
    apply();
    var queued = false;
    var mo = new MutationObserver(function () {
      if (queued) return;
      queued = true;
      /* HUDの毎フレーム更新で走り続けないよう間引く（アイコンは120ms遅れで十分） */
      setTimeout(function () { queued = false; apply(); }, 120);
    });
    /* ゲームのフレームごとのスコア・タイマー更新は監視しない。 */
    if (page === 'arcade') {
      mo.observe(document.body, { childList:true, subtree:true, characterData:true });
    } else {
      mo.observe(document.body, { childList:true });
      document.querySelectorAll('#pwHeader, #pwDrawerWrap, #pwProfileWrap').forEach(function (el) {
        mo.observe(el, { childList:true, subtree:true });
      });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
