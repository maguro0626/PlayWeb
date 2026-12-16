// Only static, versioned PlayWeb assets are eligible. The worker owns the download.
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const version=$('gateVersion').textContent;
  const quality=$('hallQuality');
  try {quality.value=localStorage.pw_hall_quality||'auto'} catch {}
  quality.onchange=()=>{try{localStorage.pw_hall_quality=quality.value}catch{}};
  const dialog=$('packDialog'), action=$('packAction'), strip=$('loadStrip');
  const choices=[...document.querySelectorAll('#packChoice button')];
  const sw=navigator.serviceWorker;
  const size=n=>(n/1e6).toFixed(1)+' MB';
  const speed=n=>n>=1e6?(n/1e6).toFixed(1)+' MB/s':Math.round(n/1000)+' KB/s';
  const time=s=>s>=60?Math.ceil(s/60)+'分':Math.max(1,Math.ceil(s))+'秒';
  let pick=1, totals, saved, run, outcome, problem='', timer, pending=false;
  function show(){
    if(!dialog.open)dialog.showModal();
    refresh();
    paint();
  }
  function paint(){
    const id=run?run.pack:pick;
    const total=totals?.[id]||0;
    const loaded=run?.loaded??saved?.[id]??0;
    const done=!!total&&loaded>=total&&!run;
    const ratio=total?Math.min(1,loaded/total):0;
    const pct=(done?100:Math.min(99,Math.floor(100*ratio)))+'%';
    const rate=run?.speed||0;
    const amount=size(loaded)+' / '+size(total);
    const pause=!!run&&id!==0;
    const complete=done&&!pending;
    for(const el of choices){
      const n=+el.dataset.pack;
      el.disabled=!!run||pending;
      el.setAttribute('aria-pressed',String((id||pick)===n));
      el.querySelector('strong').textContent=totals?size(totals[n]):'—';
    }
    strip.hidden=!run;
    if(run){
      strip.firstElementChild.textContent=amount+'　'+speed(rate);
      strip.lastElementChild.value=ratio;
    }
    $('gateDownloadText').textContent=run?'保存中 '+pct:saved&&saved[2]===totals[2]?'全て保存済み':'ダウンロード';
    $('packBar').value=ratio;
    $('packPct').textContent=total?pct:'';
    $('packBytes').textContent=total?amount:'—';
    $('packRate').textContent=run?speed(rate):'—';
    let status='保存状況を確認中…',label='確認中…',detail='';
    if(problem){
      status=problem;label=sw?'再確認':'閉じる';
    }else if(run){
      status=id===0?'基本データを保存中':id===1?'ゲーセンを保存中':'全ゲームを保存中';
      label=pause?'一時停止':'基本データを準備中…';
      detail=rate>0?'残り '+size(total-loaded)+'　約'+time((total-loaded)/rate):'保存済みのデータを確認しています';
    }else if(complete){
      status='保存完了';label='閉じる';detail='この端末に保存されています';
    }else if(total&&saved){
      status=({paused:'一時停止中',quota:'端末の空き容量が不足しています',failed:'通信や空き容量を確認してください'})[outcome]||'ダウンロードの準備完了';
      detail='追加で保存する容量　'+size(total-loaded);
      label=outcome?'続きからダウンロード':'ダウンロード開始';
    }
    if(!navigator.onLine&&!run&&!complete&&sw){status='通信できません';detail='オンラインで再開できます'}
    $('packStatus').textContent=status;
    $('packRemaining').textContent=detail;
    action.classList.toggle('stop',pause);
    action.disabled=pending||(!problem&&(!total||(!run&&!saved)||id===0||(!navigator.onLine&&!complete)));
    action.textContent=pending?'確認中…':label;
  }
  function refresh(){
    if(!sw){problem='このブラウザでは保存できません';paint();return}
    if(sw.controller){
      sw.controller.postMessage({type:'PACK_STATUS'});
    }
    clearTimeout(timer);
    timer=setTimeout(()=>{
      if(!run&&(!saved||pending)){
        pending=false;problem='保存状況を確認できませんでした';paint();
      }
    },12000);
  }
  function receive({data}){
    if(data?.version!==version||!['PACK_RUN','PACK_STATUS'].includes(data.type))return;
    clearTimeout(timer);pending=false;problem='';totals=data.totals;
    run=data.type==='PACK_RUN'?data:data.running;
    if(run?.pack)pick=run.pack;
    if(data.saved)saved=data.saved;
    if(data.pack===0&&data.outcome==='failed')problem='基本データの取得に失敗しました';
    if(data.outcome)outcome=data.outcome==='done'?'':data.outcome;
    paint();
  }
  $('gateDownload').onclick=$('settingsDownload').onclick=strip.onclick=show;
  $('packClose').onclick=()=>dialog.close();
  for(const el of choices)el.onclick=()=>{pick=+el.dataset.pack;outcome='';paint()};
  action.onclick=async()=>{
    if(pending)return;
    if(problem){
      if(!sw){dialog.close();return}
      problem='';refresh();paint();
      try{const reg=await sw.register('./sw.js',{updateViaCache:'none'});await reg.update()}catch{problem='通信状態を確認してください';paint()}
      return;
    }
    if(!run&&saved?.[pick]===totals?.[pick]){dialog.close();return}
    if(!sw?.controller){refresh();return}
    pending=true;paint();
    const type=run?'PACK_STOP':'PACK_START';
    if(!run)navigator.storage?.persist?.().catch(()=>{});
    sw.controller.postMessage({type,pack:pick,version});
    timer=setTimeout(()=>{pending=false;refresh();paint()},8000);
  };
  sw?.addEventListener('message',receive);
  sw?.addEventListener('controllerchange',refresh);
  window.addEventListener('online',refresh);
  window.addEventListener('offline',paint);
  window.addEventListener('pageshow',refresh);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
  refresh();
})();
