/* Both games retain their own filters, chart source and scoring. Solo and online
   selection use the same shelf and keep the existing control handlers. */
document.addEventListener('DOMContentLoaded', () => {
  const el = id => document.getElementById(id);
  const wrap = el('wrapEl');
  const taiko = !!el('diffSegWrap');
  const tracks = taiko ? window.__PW_TAIKO_SONGS__ : window.__PW_SR_SONGS__;
  const leads = ['amenoshita','cipher','volatile'];
  const covers = ('industrial rapid3 funshine torikago sora trick kenka suiuta nyaan shiningstar ' +
    'tsukitookami halzion burningheart maou12345 utakata still lovezaru obari yamanobori yumenohanashi oppaiko shinryaku itokimitoboku').split(' ');
  function art(node, id) {
    if (!node) return;
    const lead = leads.indexOf(id);
    const n = lead >= 0 ? lead : covers.indexOf(id);
    if (n < 0) return;
    const cols = lead >= 0 ? 2 : 5;
    const step = 100 / (cols - 1);
    node.classList.add('albumArt');
    node.style.setProperty('--atlas', 'url(lib/cover-' + (lead >= 0 ? 'leads' : 'songs') + '.webp)');
    node.style.setProperty('--grid', (cols * 100) + '%');
    node.style.setProperty('--pos', (n % cols) * step + '% ' + Math.floor(n / cols) * step + '%');
    node.setAttribute('aria-hidden','true');
  }
  wrap.classList.add(taiko ? 'matsuri' : 'orbit');
  // A message shares the library column with the scrolling tiles. The
  // bottom row is reserved for difficulty, start and options at all times.
  if(taiko && el('toast')){
    const area=document.createElement('div');
    area.id='musicLibrary';
    const list=el('songList'),notice=el('toast');
    notice.setAttribute('role','status');
    list.before(area);
    area.append(list,notice);
  }
  const session = !!(window.PW_MATCH && !window.PW_MATCH.npc);
  if (session) {
    const actions = document.createElement('div');
    actions.id = 'matchActions';
    const card = el('onlinePane').querySelector('.card');
    const back = card.querySelector('button:not([id])');
    actions.append(el('vsStartBtn'), el('leaveBtn'), back);
    card.append(actions);
    el('onlineStatus').setAttribute('role', 'status');
    el('vsStartBtn').textContent = '対戦スタート';
  }
  const sync = () => {
    const online = !el('onlinePane').classList.contains('hidden');
    const active = !wrap.matches('.playing,.ingame') && (!online || session);
    if (wrap.classList.contains('matchShelf') !== (online && session && active))
      wrap.classList.toggle('matchShelf', online && session && active);
    if (active !== wrap.classList.contains('shelf')) wrap.classList.toggle('shelf',active);
  };
  const modeWatch = new MutationObserver(sync);
  for (const node of [wrap, el('onlinePane')]) modeWatch.observe(node,{attributeFilter:['class']});
  sync();
  const tools = document.createElement('button');
  tools.id = 'musicTools'; tools.type = 'button';
  tools.textContent = 'メニュー'; tools.setAttribute('aria-haspopup','dialog');
  wrap.append(tools);
  const panel = document.createElement('dialog');
  panel.id = 'musicMenu';
  panel.innerHTML = '<form method="dialog"><strong>プレイメニュー</strong><button aria-label="閉じる">閉じる</button></form>';
  document.body.append(panel);
  const info = document.createElement('section');
  info.className = 'trackNotes';
  panel.append(info);
  const extras = [el('infoRow'),wrap.querySelector('.subBtnRow'),el('dlNotice'),wrap.querySelector('.ttlRow')].filter(Boolean);
  tools.onclick = () => {
    const selected = el('songDetail');
    const nodes = selected.querySelectorAll('.sdTtl,.dTitle,.bst,.dDesc,.sdCredit,.dCredit');
    info.replaceChildren(...Array.from(nodes, node => node.cloneNode(true)));
    const costume = el('sdMascotBtn');
    if (costume) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'にゃん太の着せ替え';
      button.onclick = () => { panel.close(); costume.click(); };
      info.append(button);
    }
    extras.forEach(item => {
      item._anchor = document.createComment(item.id || 'menu');
      item.before(item._anchor);
      panel.append(item);
    });
    panel.showModal();
    panel.scrollTop = 0;
  };
  panel.addEventListener('close', () => {
    extras.forEach(item => { item._anchor.replaceWith(item); });
  });
  panel.addEventListener('click', e => {
    if (e.target === panel || e.target.closest('.subBtnRow button,#dailyBanner,#pwSkinBtn,#danBtn,#dlNoticeBtn')) panel.close();
  });
  function update() {
    const tiles = el('songList').querySelectorAll('[data-song]');
    tiles.forEach(button => {
      const id = button.dataset.song;
      const song = tracks.find(s => s.id === id);
      art(button.querySelector('.jacket'), id);
      button.setAttribute('aria-pressed', button.classList.contains('on'));
      const title = button.querySelector('.tNm');
      if (song && title) title.textContent = song.title;
      if (song && !button.querySelector('.bpm')) {
        const tag = document.createElement('span');
        tag.className = 'bpm'; tag.textContent = Math.round(song.bpm) + ' BPM';
        button.append(tag);
      }
    });
    const selected = el('songDetail');
    const id = selected.dataset.track;
    art(selected.querySelector('.sdJk,.jacketBig'), id);
  }
  const observer = new MutationObserver(update);
  for (const id of ['songList','songDetail']) observer.observe(el(id),{childList:true});
  update();
});
