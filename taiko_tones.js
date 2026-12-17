/* Original percussion models for PlayWeb. Render the modal response once per kit.
   The input handler only chooses a sample, adjusts pitch and starts playback. */
(function(root){
  'use strict';
  const kits=[
    ['hide','和太鼓 ・ トン／カッ'],
    ['dry','小太鼓 ・ 低音控えめ'],
    ['jingle','タンバリン'],
    ['hall','大太鼓 ・ 重低音と残響'],
    ['temple','木魚と鈴 ・ ポク／チーン']
  ];
  const rate=44100,TAU=2*Math.PI;
  function render(id,rim){
    const deep=id==='hall',short=id==='dry',metal=id==='jingle',bell=id==='temple'&&rim;
    const duration=bell?2.35:deep?1.26:short?.24:metal?.42:.62;
    const n=Math.ceil(duration*rate),out=new Float32Array(n);
    let seed=rim?33241:9813;
    const rand=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/2147483648-1;
    // Individual modes lose energy at different rates. Membrane tension
    // briefly raises pitch after impact. Decay times below are in seconds.
    function mode(hz,gain,decay,drop=0,delay=0,attack=.0007){
      const start=Math.round(delay*rate),end=Math.min(n,start+Math.ceil(decay*7*rate));
      const fall=Math.exp(-1/(decay*rate)),rise=Math.exp(-1/(attack*rate)),settle=Math.exp(-1/(.013*rate));
      let phase=.09*rand(),a=gain,q=1,speed=TAU*hz/rate,extra=TAU*drop/rate;
      for(let i=start;i<end;i++){
        phase+=speed+extra;extra*=settle;
        out[i]+=a*(1-q)*Math.sin(phase);a*=fall;q*=rise;
      }
    }
    function grain(gain,decay,tint,delay=0){
      let start=Math.round(delay*rate),a=gain,last=0;
      const fall=Math.exp(-1/(decay*rate));
      for(let i=start;i<Math.min(n,start+Math.ceil(decay*7*rate));i++){
        const x=rand();last+=tint*(x-last);
        out[i]+=a*(x-last);a*=fall;
      }
    }
    if(bell){
      // Paired modes beat slowly. The short clapper stays at the centre.
      mode(965,.41,.43);mode(968,.25,.38);
      mode(1846,.14,.24);mode(2583,.078,.17);mode(3885,.056,.091);
      mode(5431,.038,.063);grain(.12,.003,.28);
    }else if(id==='temple'){
      mode(504,.9,.046,75);mode(777,.48,.031,85);
      mode(1152,.22,.023,16);mode(1820,.19,.012);mode(2370,.12,.006);
      mode(320,.15,.03);grain(.27,.004,.41);
    }else if(metal){
      if(!rim){mode(218,.65,.048,48);mode(373,.24,.029,51);mode(572,.15,.022)}
      else{mode(1030,.24,.019,76);mode(1350,.16,.013)}
      grain(.38,.009,.35);
      for(let i=0;i<9;i++){
        const hit=(i*.0026+.002*rand())+.002;
        const f=2360+1160*rand();
        mode(f,.065,.046+.015*rand(),0,hit);
        mode(f*1.68,.056,.035,0,hit+.001);
        mode(f*2.37,.03,.021,0,hit+.002);
        grain(rim?.108:.08,.011,.23,hit);
      }
    }else if(rim){
      const k=deep?.82:short?1.14:1;
      mode(485*k,.37,.027,132);mode(923*k,.72,.021,104);
      mode(1435*k,.51,.015,56);mode(2020*k,.34,.009);
      mode(3247,.19,.008);mode(3960,.11,.006,0,.002);
      mode(203*k,short?.049:.17,.046);grain(.51,.006,.14);
    }else{
      const f=deep?68:short?152:109,d=deep?.189:short?.037:.092;
      mode(f,short?.42:.96,d,f*.63);
      mode(f*1.594,.51,d*.62,46);mode(f*2.128,.29,d*.39,65);
      mode(f*2.295,.31,d*.46,38);mode(f*2.917,.19,d*.26,32);
      mode(f*3.6,.18,.017,93);mode(707,.24,.009,142);
      mode(1143,.15,.006,97);mode(1882,.13,.005);
      grain(.43,.0045,.3);grain(.13,.015,.58,.001);
    }
    // Short, asymmetric early reflections plus a diffuse late tail.
    const reflections=deep?[[.039,.22],[.087,.17],[.138,.13],[.23,.08],[.32,.062],[.42,.04]]:
      short?[[.009,.048]]:bell?[[.023,.064],[.049,.04]]:[[.012,.095],[.029,.071],[.054,.042]];
    const stereo=[];
    let peak=.001;
    for(let ch=0;ch<2;ch++){
      const data=out.slice();
      for(const [time,k] of reflections){
        const delay=Math.round(rate*(time+(ch?.0017:0)));
        let smooth=0;
        for(let i=delay;i<n;i++){
          smooth+=.41*(out[i-delay]-smooth);
          data[i]+=smooth*k;
        }
      }
      for(let i=0;i<n;i++){
        data[i]=Math.tanh(data[i]*1.26)*Math.min(1,(n-1-i)/400,i/9);
        peak=Math.max(peak,Math.abs(data[i]));
      }
      stereo.push(data);
    }
    const norm=(bell?.49:metal?.66:rim?.72:.84)/peak;
    for(const side of stereo)for(let i=0;i<n;i++)side[i]*=norm;
    return stereo;
  }
  const buffers=new WeakMap();
  function prepare(ac,id){
    if(!ac||!kits.some(k=>k[0]===id))return;
    let bank=buffers.get(ac);
    if(!bank){bank=new Map();buffers.set(ac,bank)}
    if(!bank.has(id)){
      bank.set(id,[false,true].map(rim=>{
        const pair=render(id,rim),sample=ac.createBuffer(2,pair[0].length,rate);
        pair.forEach((data,c)=>sample.copyToChannel(data,c));
        return sample;
      }));
    }
    return bank.get(id);
  }
  const pitches=[1,.994,1.009,.997,1.005];let stroke=0;
  function play(ac,dest,id,rim,t,volume){
    const samples=prepare(ac,id);
    const src=ac.createBufferSource(),g=ac.createGain();
    src.buffer=samples[+rim];src.playbackRate.value=pitches[stroke++%pitches.length];
    g.gain.value=volume;src.connect(g);g.connect(dest);src.start(t);
  }
  root.PWTaikoTones={kits,prepare,play,render,rate};
})(globalThis);
