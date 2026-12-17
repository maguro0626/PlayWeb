// Rebuild PlayWeb's shared linear light basis with the bundled r185 PMREM.
// Serve the root locally, then run node tools/bake-light.cjs [local URL].
const {chromium}=require('playwright'), fs=require('node:fs');
(async()=>{
 const base=process.argv[2]||'http://127.0.0.1:3034/';
 if(!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/$/.test(base))throw Error('local server required');
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--enable-unsafe-swiftshader']});
 try{
  const p=await browser.newPage({serviceWorkers:'block'});
  await p.goto(base+'pw_stage.js');
  const data=await p.evaluate(async()=>{
    const T=await import('./lib/three185/three.module.min.js');
    const renderer=new T.WebGLRenderer();
    const pm=new T.PMREMGenerator(renderer);
    const layers=[];
    for(const strips of [true,false]){
      const raw=new Uint16Array(256*128*4);
      for(let y=0;y<128;y++)for(let x=0;x<256;x++){
        const i=(x+y*256)*4,v=y/128,L=.02+.11*Math.max(0,v-.31);
        const a=strips?[0,0,0,1]:[L,L*1.25,0,1];
        if(strips){
          if(v>.68&&v<.79&&x%64<38)a[2]+=1.6;
          if(v>.46&&v<.67&&x%64<7)a[x<128?0:1]+=3.2;
          if(v>.53&&v<.56&&x%64>18)a[x<128?1:0]+=2.2;
          if(v>.32&&v<.39&&x%32<3)a[2]+=.9;
        }else if(v>.81&&v<.88){a[0]+=.45;a[1]+=.45}
        for(let c=0;c<4;c++)raw[i+c]=T.DataUtils.toHalfFloat(a[c]);
      }
      const env=new T.DataTexture(raw,256,128,T.RGBAFormat,T.HalfFloatType);
      env.mapping=T.EquirectangularReflectionMapping;env.needsUpdate=true;
      const rt=pm.fromEquirectangular(env),w=rt.width,h=rt.height;
      if(w!==336||h!==256)throw Error('CubeUV size changed');
      const buf=new Uint16Array(w*h*4);
      renderer.readRenderTargetPixels(rt,0,0,w,h,buf);
      for(let c=0;c<(strips?3:2);c++){
        const arr=new Uint8Array(w*h);
        for(let j=0;j<arr.length;j++)arr[j]=Math.min(255,Math.round(Math.sqrt(Math.max(0,T.DataUtils.fromHalfFloat(buf[4*j+c])))*(strips?139:255)));
        if(!arr.some(v=>v>100))throw Error('Bad environment capture');
        layers.push(arr);
      }
      rt.dispose();env.dispose();
    }
    pm.dispose();renderer.dispose();
    // Store per-plane differences. Zero followed by a length copies a flat run.
    const out=[];
    for(const layer of layers)for(let i=0,n=0;i<layer.length;){
      const v=layer[i++];
      if(v!==n){out.push((v-n+256)&255);n=v;continue}
      let count=1;
      while(count<255&&layer[i]===n){i++;count++}
      out.push(0,count);
    }
    return out;
  });
  const encoded=Buffer.from(data).toString('base64');
  const path='pw_stage.js',old=fs.readFileSync(path,'utf8');
  const result=old.replace(/const cubeData='[^']*';/,"const cubeData='"+encoded+"';");
  if(!result.includes(encoded)||result.length>400000)throw Error('Check bake placeholder/size');
  fs.writeFileSync(path,result);
  console.log('r185 PMREM basis, packed bytes',encoded.length);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
