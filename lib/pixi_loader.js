/* ============================================================
   PixiJS ローダー（自前ホスト・分割 base64 方式）
   ------------------------------------------------------------
   PixiJS v7.4.3 の単一ファイル（456,150 bytes）は GitHub push の
   1ファイル上限（404,048 bytes）を超えるため、base64 化して
   2ファイルに分割して同梱している（音源 parts 方式の前例に倣う）。
     lib/pixi.min.js.b64.1 / lib/pixi.min.js.b64.2
   本ローダーはパートを fetch → 結合 → 復号 → Blob URL 経由で
   <script> として実行し、window.PIXI を用意する。
   原本: pixi.js v7.4.3 (MIT License)
   sha256(原本): 712a3e1943b062a907d86c5bb56b67c7b32a3f03b3654768b00b7016d30a24c6
   使い方: PWLoadPixi().then(PIXI => {...}).catch(() => フォールバック)
   ============================================================ */
(function () {
  'use strict';
  var PARTS = ['lib/pixi.min.js.b64.1', 'lib/pixi.min.js.b64.2'];
  var promise = null;
  function PWLoadPixi() {
    if (window.PIXI) return Promise.resolve(window.PIXI);
    if (promise) return promise;
    promise = Promise.all(PARTS.map(function (u) {
      return fetch(u).then(function (r) {
        if (!r.ok) throw new Error('pixi part fetch failed: ' + r.status);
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
        s.onload = function () { URL.revokeObjectURL(url); window.PIXI ? resolve(window.PIXI) : reject(new Error('PIXI missing after load')); };
        s.onerror = function () { URL.revokeObjectURL(url); reject(new Error('pixi script error')); };
        document.head.appendChild(s);
      });
    });
    promise.catch(function () { promise = null; });
    return promise;
  }
  window.PWLoadPixi = PWLoadPixi;
})();
