/* ============================================================
   Three.js ローダー（自前ホスト・分割 base64 方式）
   ------------------------------------------------------------
   Three.js r128 の単一ファイル（603,445 bytes）は GitHub push の
   1ファイル上限（404,048 bytes）を超えるため、base64 化して
   3ファイルに分割して同梱している（PixiJS の前例に倣う）。
     lib/three.min.js.b64.1 / .b64.2 / .b64.3
   本ローダーはパートを fetch → 結合 → 復号 → Blob URL 経由で
   <script> として実行し、window.THREE を用意する。
   原本: three.js r128 (MIT License) — UMD 単体ビルドが安定して
   動作する最終世代のため r128 を選定（r150 以降はモジュール前提で
   単体 <script> 読み込みの公式ビルドが無い）。
   sha256(原本): 9274bbcec8d96168626c732b5d31c775aa8cfb7eaa0599bec0c175908a2c1ce2
   使い方: PWLoadThree().then(THREE => {...}).catch(() => フォールバック)
   ============================================================ */
(function () {
  'use strict';
  var PARTS = ['lib/three.min.js.b64.1', 'lib/three.min.js.b64.2', 'lib/three.min.js.b64.3'];
  var promise = null;
  function PWLoadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (promise) return promise;
    promise = Promise.all(PARTS.map(function (u) {
      return fetch(u).then(function (r) {
        if (!r.ok) throw new Error('three part fetch failed: ' + r.status);
        return r.text();
      });
    })).then(function (chunks) {
      var b64 = chunks.join('').replace(/\s+/g, '');
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
      return new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = url;
        s.onload = function () { URL.revokeObjectURL(url); window.THREE ? resolve(window.THREE) : reject(new Error('THREE missing after load')); };
        s.onerror = function () { URL.revokeObjectURL(url); reject(new Error('three script error')); };
        document.head.appendChild(s);
      });
    });
    promise.catch(function () { promise = null; });
    return promise;
  }
  window.PWLoadThree = PWLoadThree;
})();
