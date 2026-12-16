/* PlayWeb light rigs. Radiance stays in linear space until the r185 renderer
   applies exposure. The environment is prefiltered by Three on first use. */
(function () {
  'use strict';
  const palettes = {
    arcade:[0x18beff,0xff3978,0xffc07b], taiko:[0xff5633,0xffbd53,0xfff1bd],
    starrhythm:[0x7f79ff,0xff3099,0x64fcff], bandstudio:[0xffb35e,0xaa59ff,0xffedd8],
    majan:[0x41ba8f,0xffb440,0xffdfab], reversi:[0x64c0dd,0x75ca96,0xffe8b4],
    shogi:[0xffc462,0xec7238,0xffebce], hanahuda:[0xea3554,0xfcaf31,0xffd7a2],
    uno:[0x44e7cf,0xff4268,0xffc155], daihugou:[0x68abff,0xffb928,0xffe2ad],
    blockblast:[0xf2953c,0xffc782,0xffe5b2], minesweeper:[0x58b8ff,0xf65720,0xe5f5ff],
    suica:[0xffb881,0xff667a,0xfefff4], tetris:[0x00cdff,0xb446fb,0xaaddff],
    blockzushi:[0xff6123,0xffbd44,0xeceeff], survivors:[0x9464ff,0xff4284,0x96edff],
    rpg:[0xff9137,0x60caff,0xffe3ae], caring:[0xffb9d4,0xfb8754,0xfff1d1],
    asmr:[0xffb184,0xc388fc,0xfff5e7], mofusen:[0x7fb4f8,0x92c571,0xffea93],
    knockback:[0xff3954,0x7c58fc,0xffbb7e], jump:[0x64b8ff,0xff873e,0xffecb2],
    snake:[0x0cd6ad,0x39aaf2,0xfbff8a], slot:[0xff8a10,0xff1054,0xfff2cd],
    majosaba_slot:[0xae34ff,0xff5199,0xfdbe62]
  };
  function environment(T,id){
    const [left,right,top]=(palettes[id]||palettes.arcade).map(c=>new T.Color(c));
    const width=256,height=128, data=new Uint16Array(width*height*4);
    const c=new T.Color();
    const add=(light,k)=>{c.r+=light.r*k;c.g+=light.g*k;c.b+=light.b*k};
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const v=y/height,i=4*(y*width+x);
      const level=.02+.11*Math.max(0,v-.31);
      c.setRGB(level,level,level*1.25);
      // Long softboxes, pairs of strip lights and broken reflections from the sill.
      if(v>.68 && v<.79 && x%64<38)add(top,1.6);
      if(v>.46 && v<.67 && x%64<7)add(x<128?left:right,3.2);
      if(v>.53 && v<.56 && x%64>18)add(x<128?right:left,2.2);
      if(v>.32 && v<.39 && x%32<3)add(top,.9);
      if(v>.81 && v<.88)c.addScalar(.45);
      data[i]=T.DataUtils.toHalfFloat(c.r);data[i+1]=T.DataUtils.toHalfFloat(c.g);
      data[i+2]=T.DataUtils.toHalfFloat(c.b);data[i+3]=T.DataUtils.toHalfFloat(1);
    }
    const tex=new T.DataTexture(data,width,height,T.RGBAFormat,T.HalfFloatType);
    tex.mapping=T.EquirectangularReflectionMapping;tex.needsUpdate=true;
    return tex;
  }
  // Preserve the local renderer and the coordinate system of each game.
  // Authored intensities are temporarily expressed in candela during the
  // draw. Animations can still write their original values on the next tick.
  const stages=new WeakMap();
  let visibilityEpoch=0;
  document.addEventListener('visibilitychange',()=>{visibilityEpoch++});
  const native=new Set(['slot','majosaba_slot','snake','shogi','caring','asmr','rpg','knockback']);
  function setup(T,renderer,scene,id){
    const palette=palettes[id];
    const lights=[];
    let specular=false;
    scene.traverse(o=>{
      if(!native.has(id)&&o.isLight){
        let scale=1;
        if(o.isDirectionalLight)scale=2.35;
        if(o.isAmbientLight||o.isHemisphereLight)scale=2.15;
        if(o.isPointLight)scale=Math.max(1,Math.pow((o.distance||16)*.245,o.decay));
        lights.push({light:o,scale});
      }
      if(o.isMesh&&!specular){
        const list=Array.isArray(o.material)?o.material:[o.material];
        specular=list.some(m=>m?.isMeshStandardMaterial&&!m.envMap);
      }
    });
    const rim=new T.DirectionalLight(palette[0],native.has(id) ? .42 : .73);
    rim.position.set(-4,2,-4);scene.add(rim);
    const bounce=new T.DirectionalLight(palette[1],native.has(id) ? .18 : .4);
    bounce.position.set(4,1,1);scene.add(bounce);
    if(!scene.environment&&(specular||!native.has(id))){
      const env=environment(T,id);
      scene.environment=env;
      scene.environmentIntensity=['jump','mofusen','survivors'].includes(id) ? .43 : .66;
    }
    if(!native.has(id)){
      renderer.toneMapping=T.ACESFilmicToneMapping;
      renderer.outputColorSpace=T.SRGBColorSpace;
      if(renderer.shadowMap.enabled)renderer.shadowMap.type=T.PCFShadowMap;
    }
    const stats={profile:id,revision:T.REVISION,calls:0,fps:0,level:0,history:[]};
    const stage={lights,rim,bounce,stats,start:0,epoch:visibilityEpoch,count:0,limit:Infinity};
    stages.set(scene,stage);return stage;
  }
  function draw(T,renderer,scene,camera,id){
    const s=stages.get(scene)||setup(T,renderer,scene,id);
    const {stats,lights}=s;
    window.PWStageStats=stats;
    const t=performance.now();
    // Even a single visible frame taking over 3 s must count as slow.
    if(document.hidden||!s.start||s.epoch!==visibilityEpoch){
      s.start=t;s.count=0;s.epoch=visibilityEpoch;
    }
    else s.count++;
    if(t-s.start>=2500){
      stats.fps=1000*s.count/(t-s.start);
      stats.history.push({fps:stats.fps,calls:stats.calls,level:stats.level});
      if(stats.history.length>8)stats.history.shift();
      if(stats.fps<24&&stats.level<3){
        // This path has no full-screen bloom pass. Disable the fill light
        // first, then reduce density, then disable the shadow pass.
        stats.level++;
        if(stats.level===1)s.bounce.visible=false;
        if(stats.level===2)s.limit=Math.max(.8,renderer.getPixelRatio()*.71);
        if(stats.level===3)renderer.shadowMap.enabled=false;
      }
      s.start=t;s.count=0;
    }
    if(renderer.getPixelRatio()>s.limit)renderer.setPixelRatio(s.limit);
    for(const o of lights){o.before=o.light.intensity;o.light.intensity*=o.scale;}
    try {renderer.render(scene,camera);}
    finally {for(const o of lights)o.light.intensity=o.before;}
    stats.calls=renderer.info.render.calls;stats.dpr=renderer.getPixelRatio();
  }
  window.PWStage={environment,draw,setup,stages};
})();
