// Run after editing distributed files, e.g. node tools/pack-assets.cjs --check
const fs=require('node:fs'),crypto=require('node:crypto');
process.chdir(require('node:path').resolve(__dirname,'..'));
const sw=fs.readFileSync('sw.js','utf8');
const core=new Set(sw.match(/const CORE = \x60([^\x60]+)\x60/)[1].trim().split(/\s+/));
const paths=fs.readdirSync('.',{recursive:true,withFileTypes:true})
  .filter(f=>f.isFile()).map(f=>require('node:path').relative('.',require('node:path').join(f.parentPath,f.name)))
  .filter(f=>/^(?:[\w-]+\.(?:js|html|css|png|svg|json)|(?:audio|lib|otome_images|otome_sounds)\/[\w.\/-]+)$/.test(f))
  // Keep the legacy r128 chunks on the server for older open tabs only.
  .filter(f=>!/^lib\/three\.min\.js\.b64\.\d+$/.test(f))
  .filter(f=>!['sw.js','pwdiag.html'].includes(f)&&!f.endsWith('.txt')&&!f.includes('/oppaiko.')).sort();
for(const f of core)if(!paths.includes(f))throw Error('Missing '+f);
const files=paths.map(f=>{
  const b=fs.readFileSync(f);
  return [f,b.length,crypto.createHash('sha256').update(b).digest('hex')];
});
const lines=files.map(x=>'  '+JSON.stringify(x)).join(',\n');
const result=sw.replace(/const ASSETS = \[[\s\S]*?\n\];/,'const ASSETS = [\n'+lines+'\n];');
if(process.argv.includes('--check')){
  if(result!==sw)throw Error('Stale download list. Run node tools/pack-assets.cjs');
}else fs.writeFileSync('sw.js',result);
for (const pack of ['core','arcade','all']){
  const a=files.filter(([f])=>pack==='all'||core.has(f)||pack==='arcade'&&f.startsWith('audio/bgm/'));
  console.log(pack,a.length,a.reduce((n,f)=>n+f[1],0));
}
