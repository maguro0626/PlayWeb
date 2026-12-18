// Held controls belong to the focused game. Never synthesize keyup or a tap.
(function () {
  'use strict';
  const releases = new Set();
  const editor = el => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  function reset() {
    for (const release of releases) {
      try { release(); } catch (error) { console.error('PWInput', error); }
    }
  }
  window.PWInput = {
    onReset(fn) { releases.add(fn); return () => releases.delete(fn); },
    blocked(e) {
      return e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey ||
        editor(e.target) || editor(document.activeElement) || window.PWAccount?.overlayOpen?.();
    }
  };
  window.addEventListener('blur', reset);
  window.addEventListener('pagehide', reset);
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
  document.addEventListener('focusin', e => { if (editor(e.target)) reset(); });
  document.addEventListener('pw:overlay', e => { if (e.detail?.open) reset(); });
})();
