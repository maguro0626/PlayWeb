// 3手ずつ解ける詰めパズル。文字はピース、点は最初から置かれたブロック。
// 完成形から3個ずつ抜き、埋め終わった区画を次の区画が横切らないようにする。
// これにより盤面の途中消去を含めて必ず少なくとも1通りの正解がある。
const BlockJourney = (() => {
  const boxes = [
    ['AA.','BBC','..C'], ['AA.','A.B','CCB'], ['A.B','ABB','CCC'],
    ['AAB','CAB','C..'], ['.BB','A.B','ACC'], ['A.C','ABC','.BB'],
    ['AAA','B..','BCC'], ['AAB','.BB','CC.']
  ];
  const bands = [
    ['.AAA.B.CC','..A.BB.C.'], ['AA..BB.C.','.A..BB.CC'], ['.AA..BCCC','.AA.BB..C'],
    ['AA.BBB.CC','A...B..C.'], ['.A..BB.C.','.AA..BCCC'], ['AAA.B..CC','...BBB..C'],
    ['..A.BB.CC','.AA.B..CC'], ['AA.BB.CCC','..BB...C.']
  ];
  const levels = 36;
  function puzzle(number, daily = false) {
    let seed = Math.imul(number,0x9e3779b9)>>>0;
    const rand = n => {
      seed = (Math.imul(1664525,seed)+1013904223)>>>0;
      return Math.floor(n * seed / 4294967296);
    };
    const shuffle = a => {
      for (let i=a.length-1;i>0;i--) {
        const j=rand(i+1);
        [a[i],a[j]]=[a[j],a[i]];
      }
      return a;
    };
    const grid = Array.from({length:9},()=>Array(9).fill(0)), deck = [];
    const groups = daily ? 3 : Math.floor((number-1)/12)+1;
    const kind = daily ? rand(3) : (number-1)%3;
    const source = kind ? bands : boxes;
    const transpose=kind===2 || (!kind && rand(2));
    const locations = shuffle([0,1,2]);
    const cols = shuffle([0,1,2]);
    for(let i=0;i<groups;i++){
      const rows = source[daily ? rand(source.length) : (Math.floor((number-1)/3)+3*i)%source.length];
      const x0 = kind ? 0 : cols[i]*3, y0=locations[i]*3+(kind ? rand(2) : 0);
      const flipX=rand(2), flipY=rand(2);
      const cells = {A:[],B:[],C:[]};
      rows.forEach((row,j)=>[...row].forEach((mark,k)=>{
        let x=x0+(flipX ? row.length-1-k : k),y=y0+(flipY ? rows.length-1-j : j);
        if(transpose)[x,y]=[y,x];
        if(mark==='.')grid[y][x]=1+(i*3+j)%8;
        else cells[mark].push([x,y]);
      }));
      Object.values(cells).forEach((list,j)=>{
        const x = Math.min(...list.map(p=>p[0])),y=Math.min(...list.map(p=>p[1]));
        deck.push({x,y,color:[7,6,8,3,1,5,2,4,7][i*3+j],cells:list.map(([u,v])=>[u-x,v-y])});
      });
    }
    return {grid,deck:shuffle(deck)};
  }
  function today(){
    const d = new Date();
    return d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();
  }
  let active=null, catalogPage=0, finishTimer=0;
  const bookKey='blocksudoku_journey_v1';
  function records(){
    try { return JSON.parse(localStorage.getItem(bookKey)) || {}; }catch(_){return {}}
  }
  function record(stars){
    const saved = records(), key=active.key;
    saved[key]=Math.max(stars,saved[key]||0);
    try {localStorage.setItem(bookKey,JSON.stringify(saved))} catch(_){}
  }
  const starLine = n => '★'.repeat(n)+'☆'.repeat(3-n);
  function menu(){
    const r=records();
    $('journeySub').textContent = Object.keys(r).filter(k=>k.startsWith('s')).length+' / '+levels+' 面クリア';
    $('dailySub').textContent = r['d'+today()] ? '本日クリア '+starLine(r['d'+today()]) : '毎日変わる9手';
    $('endlessSub').textContent = mode==='endless' && piecesPlaced>0 && !gameOver ? score.toLocaleString()+'点から続ける' : '自由にスコアを伸ばす';
  }
  function catalog(page){
    catalogPage=page;
    const levelsEl=$('journeyList'), r=records();
    $('journeyHeading').textContent=['初級','中級','上級'][page]+' ・ '+(page+1)*3+'手';
    $('chapterPrev').disabled=!page;
    $('chapterNext').disabled=page===2;
    levelsEl.replaceChildren();
    for(let i=1;i<=12;i++){
      const n = page*12+i, b=document.createElement('button');
      b.type='button'; b.dataset.stage=n;
      b.innerHTML=String(n).padStart(2,'0')+'<small>'+starLine(r['s'+n]||0)+'</small>';
      if(r['s'+n])b.className='won';
      b.onclick=()=>start(n,false);
      levelsEl.appendChild(b);
    }
    $('modeOv').classList.add('hidden');
    $('journeyOv').classList.remove('hidden');
  }
  function hideResult(){
    clearTimeout(finishTimer);
    $('journeyResult').classList.add('hidden');
  }
  function close(){
    clearTimeout(finishTimer);
    active=null;
    $('journeyOv').classList.add('hidden');
    $('journeyResult').classList.add('hidden');
    $('journeyStatus').hidden=true;
    document.body.removeAttribute('data-journey');
    $('bestLabel').textContent='ベスト';
  }
  function start(n,daily){
    if(mode==='online'||drag||performance.now()<inputLockUntil)return;
    if(mode==='endless'&&piecesPlaced>0)saveState();
    close();
    lateRestoreArmed=false;
    modeReturnOv=null;
    $('modeOv').classList.add('hidden');
    mode='journey';
    const {grid,deck} = puzzle(n,daily);
    active={key:(daily?'d':'s')+n,n,daily,deck,moves:[],hints:0,undos:0,counted:false};
    newGame(true);
    board=grid;
    tray=deal();
    $('journeyStatus').hidden=false;
    document.body.dataset.journey='on';
    $('bestLabel').textContent='残り';
    $('journeyTitle').textContent=daily?'今日の一問':'第'+n+'面';
    updateHUD();
    sfx.click();
  }
  function deal(){
    return active.deck.slice(piecesPlaced,piecesPlaced+3).map(p=>({
      shape:shape(p.cells),color:p.color,used:false,bornAt:fxNow,id:++pieceSeq,answer:[p.x,p.y]
    }));
  }
  function remember(){
    active.moves.push({
      grid:board.map(r=>r.slice()),pieces:tray.map(p=>({...p})),score,streak,maxStreak,linesTotal,piecesPlaced
    });
  }
  function undo(){
    if(!active || !active.moves.length || drag || performance.now()<inputLockUntil)return;
    clearTimeout(finishTimer);
    const s=active.moves.pop();
    active.undos++;
    board=s.grid;tray=s.pieces;score=dispScore=s.score;streak=s.streak;maxStreak=s.maxStreak;
    linesTotal=s.linesTotal;piecesPlaced=s.piecesPlaced;
    gameOver=false;returning=null;flashFx=shakeFx=bannerFx=null;
    burst=null;fxCtx.clearRect(0,0,VW,VH);
    $('cashout').getAnimations().forEach(a=>a.cancel());
    chips=[];floats=[];orbs=[];waves=[];rings=[];cellFx={};glows={};
    $('journeyResult').classList.add('hidden');
    $('scoreVal').textContent=score.toLocaleString();
    updateHUD();sfx.click();
  }
  function hud(){
    $('undoBtn').disabled=!active.moves.length;
    $('journeyFill').style.width=(100*piecesPlaced/active.deck.length)+'%';
    $('bestVal').textContent=(active.deck.length-piecesPlaced)+'手';
    $('journeyGoal').textContent='すべてのブロックを消そう';
  }
  function hint(){
    for(const [slot,piece] of tray.entries()){
      if(piece.used)continue;
      const [gx,gy]=piece.answer;
      if(!canPlaceAt(board,piece.shape,gx,gy))continue;
      placementTip={piece,slot,gx,gy,clears:0};
      active.hints++;
      $('tipBtn').textContent=['左','中央','右'][slot]+'を置く';
      $('tipBtn').setAttribute('aria-pressed','true');
      return;
    }
    $('journeyGoal').textContent='一手戻ってみよう';
  }
  function after(){
    if(tray.every(p=>p.used) && piecesPlaced<active.deck.length)tray=deal();
    updateHUD();
    if(tray.some(p=>!p.used && anyPlacement(board,p.shape)))return;
    gameOver=true;
    const won=board.every(r=>r.every(v=>v===0));
    const stars=active.hints?1:active.undos?2:3;
    if(won)record(stars);
    $('journeyWon').textContent = won?'全消し！':'あと少し';
    $('journeyStars').textContent = won?starLine(stars):'残り '+board.flat().filter(Boolean).length+' マス';
    $('journeySummary').textContent = score.toLocaleString()+' 点　'+linesTotal+' か所消去　'+piecesPlaced+' 手';
    $('nextJourney').textContent = !won?'一手戻す':active.daily||active.n===levels?'ステージ一覧':'次のステージ';
    $('nextJourney').onclick=()=>!won ? undo() : active.daily||active.n===levels ? catalog(active.daily?0:2) : start(active.n+1,false);
    $('resultModes').onclick=()=>{openModeSelect()};
    finishTimer=setTimeout(()=>{
      dispScore=score;$('scoreVal').textContent=score.toLocaleString();
      if(won)sfx.best();
      $('journeyResult').classList.remove('hidden');
    },won?820:360);
  }
  function setup(){
    $('journeyBtn').onclick=()=>catalog(catalogPage);
    $('dailyBtn').onclick=()=>start(today(),true);
    $('chapterPrev').onclick=()=>catalog(catalogPage-1);
    $('chapterNext').onclick=()=>catalog(catalogPage+1);
    $('chapterClose').onclick=()=>{ $('journeyOv').classList.add('hidden');openModeSelect() };
    $('undoBtn').onclick=undo;
    $('retryJourney').onclick=retry;
  }
  function retry(){if(active)start(active.n,active.daily)}
  function count(){
    if(active.counted)return;
    active.counted=true;
    window.PWPlays?.start('blockblast');
  }
  return {setup,hideResult,after,hint,remember,count,menu,retry,close,hud,puzzle};
})();
