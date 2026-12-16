/* Three.js r185 (MIT) — bundled local ESM shared by the game renderers.
   Keep PWLoadThree for games that initialise WebGL on demand. */
(function () {
  'use strict';
  let ready;
  window.PWLoadThree = function () {
    if (!ready) ready=import('./three185/three.module.min.js')
      .then(T=>window.THREE=T)
      .catch(error=>{ready=null;throw error});
    return ready;
  };
})();
