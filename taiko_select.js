/* 曲札の移動・タップを既存の選曲ボタンに集約する。決定した曲だけ試聴。 */
document.addEventListener('DOMContentLoaded', () => {
  const el = id => document.getElementById(id);
  const wrap = el('wrapEl'), list = el('songList'), area = el('musicLibrary');
  const dialog = el('pickFilters'), filter = el('pickFilter');
  const songs = new Map(window.__PW_TAIKO_SONGS__.map(song => [song.id, song]));
  const tiles = () => [...list.querySelectorAll('.songTile')];
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  list.setAttribute('aria-label', '選曲');
  list.setAttribute('role', 'group');
  el('songDetail').setAttribute('aria-live', 'polite');
  el('pickCat').onclick = () => el('sdMascotBtn')?.click();
  filter.onclick = () => dialog.showModal();
  dialog.addEventListener('click', e => {
    if (e.target === dialog || e.target.closest('[data-f]')) dialog.close();
  });
  const arrows = [-1,1].map(direction => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pickArrow';
    b.id = direction > 0 ? 'pickNext' : 'pickPrev';
    b.setAttribute('aria-label',direction > 0 ? '次の曲' : '前の曲');
    b.onclick = () => move(direction);
    return b;
  });
  const pager = document.createElement('div');
  pager.id = 'pickPager';
  pager.append(arrows[0],el('pickCount'),arrows[1]);
  const wide = matchMedia('(orientation:landscape) and (min-width:540px)');
  function positionPager() {
    (wide.matches && !wrap.classList.contains('matchShelf') ? el('pickHead') : area).append(pager);
  }
  positionPager();
  wide.addEventListener('change',positionPager);
  let last, shift = 0, drag = null;
  function move(n, focus = false) {
    const a = tiles();
    if (a.length < 2) return;
    shift = n;
    const i = a.findIndex(b => b.classList.contains('on'));
    a[((i+n)%a.length+a.length)%a.length].click();
    if (focus) list.querySelector('.on')?.focus({preventScroll:true});
  }
  function layout() {
    const a = tiles(), index = a.findIndex(b => b.classList.contains('on'));
    const active = a[index];
    const isEmpty = !a.length;
    el('startBtn').disabled = isEmpty;
    pager.hidden = a.length<2;
    wrap.classList.toggle('noTracks', isEmpty);
    arrows.forEach(b => b.hidden = a.length < 2);
    el('pickCount').textContent = (index + 1) + ' / ' + a.length;
    const f = el('filterChips').querySelector('.on');
    filter.classList.toggle('active', !!f && f.dataset.f !== 'all');
    filter.title = '絞り込み　' + (f?.textContent || 'すべて');
    filter.setAttribute('aria-label', filter.title);
    for (const b of document.querySelectorAll('#genreTabs button,#filterChips button'))
      b.setAttribute('aria-pressed', String(b.classList.contains('on')));
    a.forEach((b,i) => {
      const song = songs.get(b.dataset.song);
      let p = i-index;
      if (p > a.length/2) p -= a.length;
      if (p < -a.length/2) p += a.length;
      b.dataset.genre = song.cat;
      b.dataset.step = p;
      b.style.setProperty('--step',p);
      b.style.setProperty('--side',Math.sign(p));
      b.tabIndex = p ? -1 : 0;
      b.hidden = Math.abs(p) > 10;
      const title = b.querySelector('.tNm');
      b.setAttribute('aria-label', song.title + '　' + song.cat + '　' + Math.round(song.bpm) + ' BPM');
      title.classList.toggle('latin',/^[\x20-\x7e]+$/.test(song.title));
      b.style.setProperty('--chars', Array.from(song.title).length);
    });
    const id = active?.dataset.song;
    if (last && id && last !== id && !reduced.matches) {
      const direction = shift || -Number(a.find(b=>b.dataset.song===last)?.dataset.step) || 1;
      list.animate([{transform:'translateX('+Math.sign(direction)*40+'px)'},{transform:'none'}],
        {duration:200, easing:'cubic-bezier(.18,.75,.28,1)'});
      active.animate([{scale:'.92'}, {scale:'1'}], {duration:210,easing:'cubic-bezier(.16,.83,.32,1.24)'});
    }
    last = id; shift = 0;
  }
  new MutationObserver(layout).observe(list,{childList:true});
  layout();
  document.addEventListener('keydown', e => {
    if (!wrap.classList.contains('shelf') || e.altKey || e.metaKey || e.ctrlKey || window.PWInput?.blocked(e)) return;
    if (document.querySelector('dialog[open],.modal:not(.hidden),#optSheet.open,#editorPanel:not(.hidden)') ||
        e.target.closest('input,select,textarea,[contenteditable=true]')) return;
    const n = {ArrowLeft:-1, ArrowRight:1}[e.key];
    if (n) { e.preventDefault(); move(n,true); }
    if (e.key === 'Enter' && !e.repeat && (e.target===document.body || e.target.closest('#songList'))) {
      e.preventDefault(); el('startBtn').click();
    }
  });
  let wheelTime = 0;
  list.addEventListener('wheel', e=>{
    if (e.ctrlKey) return;
    e.preventDefault();
    const n = Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
    if (performance.now()-wheelTime>155 && Math.abs(n)>1) {move(Math.sign(n));wheelTime=performance.now();}
  },{passive:false});
  list.addEventListener('pointerdown',e=>{
    if (!e.isPrimary || e.button || tiles().length<2) return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0};
  });
  list.addEventListener('pointermove',e=>{
    if (drag?.id!==e.pointerId) return;
    const dx=e.clientX-drag.x;
    if (!drag.dx && Math.abs(dx)<Math.max(8,Math.abs(e.clientY-drag.y))) return;
    if (!drag.dx) list.setPointerCapture(e.pointerId);
    drag.dx=dx;
    list.style.transform='translateX('+Math.max(-110,Math.min(110,dx*.52))+'px)';
  });
  function release(e) {
    if (e.type==='lostpointercapture' && e.target!==list) return;
    if (drag?.id!==e.pointerId) return;
    const dx=drag.dx;
    drag=null;
    list.style.transform='';
    if (e.type==='pointerup' && Math.abs(dx)>=24) move(-Math.sign(dx)*Math.min(4,Math.ceil(Math.abs(dx)/135)));
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) list.addEventListener(type,release);
});
