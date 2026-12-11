/* ============================================================
   PlayWeb フレンド機能 ― 廃止済みスタブ
   ------------------------------------------------------------
   仮想ゲームセンター化に伴い、フレンド機能は全廃された
   （本人の決定 2026-12-09: フレンド一覧・対戦記録は消してよい。
   代替はフロアのリアルタイムプレゼンス＋台ごとの戦績）。
   このファイルは、各ゲームが呼ぶ window.PWFriends の API 表面を
   無力化した形で残すためだけに存在する。全メソッドは無動作で、
   UI は一切描画せず、通信も行わない。
   対戦・協力の入口はゲーセンのフロア（arcade.html）に移行した。
   ============================================================ */
(function () {
  'use strict';
  var gate = 'pending';
  var PEERJS_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
  var peerPromise = null;
  /* ゲーム本体が自身の P2P 接続で使う場合に備え、ライブラリ読込だけは残す */
  function loadPeerLib() {
    if (window.Peer) return Promise.resolve();
    if (peerPromise) return peerPromise;
    peerPromise = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = PEERJS_URL;
      s.onload = function () { resolve(); };
      s.onerror = function () { resolve(); };
      document.head.appendChild(s);
    });
    return peerPromise;
  }
  /* PeerJS は全ゲームのオンライン対戦が使うため、ページ読込時に先読みする
     （手動の部屋作成/参加で「読み込めませんでした」になるのを防ぐ） */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loadPeerLib);
  else loadPeerLib();
  function noop() {}
  window.PWFriends = {
    version: 3,
    game: null,
    _applyGate: function (state) { gate = state || gate; },
    gateState: function () { return gate; },
    loginNotice: noop,
    ensurePeerLib: loadPeerLib,
    profile: function () { return { name: 'ゲスト', uid: null }; },
    isOnline: function () { return false; },
    sendInvite: noop,
    detectRoomCode: function () { return null; },
    openPanel: noop,
    closePanel: noop,
    openInvitePicker: noop,
    closeInvitePicker: noop,
    openRecords: noop,
    recordResult: noop,
    recordMatch: noop,
    recordSoloMatch: noop,
    seedSoloRecord: noop,
    invitedActive: function () { return false; },
    clearInvited: noop,
    matchPeers: function () { return []; },
    matchInfo: function () { return null; },
    getRecords: function () { return {}; },
    autoHost: noop,
    _cloud: {
      setPresence: noop,
      clearPresence: noop,
      receiveInvite: function () { return false; },
      setFriends: noop,
      addFriend: function () { return false; },
      getFriends: function () { return []; },
      toast: noop,
      setFriendRequests: noop,
    },
    _viewState: noop,
  };
})();
