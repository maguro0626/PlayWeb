// Original surface maps for the griddle, batter, fruit cross-sections and paper.
window.CrepeArt=(()=>{
 const pi=Math.PI,tau=pi*2,clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
 function canvas(n=256,h=n){const c=document.createElement('canvas');c.width=n;c.height=h;return c.getContext('2d')}
 function rng(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
 function disk(c,x,y,r,color,b=r,angle=0){c.fillStyle=color;c.beginPath();c.ellipse(x,y,r,b,angle,0,tau);c.fill()}
 function gradient(g,...colors){colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g}
 function ball(c,x,y,r,...colors){disk(c,x,y,r,gradient(c.createRadialGradient(x-r*.32,y-r*.4,r*.02,x,y,r),...colors))}
 function grain(c,amount){
   const rnd=rng(6432),im=c.getImageData(0,0,c.canvas.width,c.canvas.height),p=im.data;
   for(let i=0;i<p.length;i+=4){const d=(rnd()+rnd()-1)*amount;p[i]+=d;p[i+1]+=d;p[i+2]+=d}
   c.putImageData(im,0,0);
 }
 function counter(){
   const c=canvas(1280),rnd=rng(377);
   for(let j=0;j<8;j++){
     const y=j*160;
     c.fillStyle=gradient(c.createLinearGradient(0,y,0,y+160),'#ffe0a3','#f2b974','#edaa63');c.fillRect(0,y,1280,160);
     for(let i=0;i<280;i++){
       let start=rnd()*1400-200,h=y+rnd()*160;
       c.beginPath();c.moveTo(start,h);c.bezierCurveTo(start+130,h+rnd()*10-6,start+270,h-rnd()*10,start+440,h-2);
       c.lineWidth=rnd()*2;c.strokeStyle=rnd()>.5?'#ffe6ab42':'#b8642024';c.stroke();
     }
     c.fillStyle='#9c531e77';c.fillRect(0,y,1280,2);
   }
   c.save();c.translate(865,0);c.rotate(-.34);
   c.shadowColor='#64260e70';c.shadowBlur=16;c.fillStyle='#fff7de';c.fillRect(0,-50,500,1630);c.shadowBlur=0;
   c.fillStyle='#e84a3f57';for(let i=0;i<40;i++){
     if(i<12)c.fillRect(i*44,-50,22,1630);
     c.fillRect(0,i*44,500,22);
   }
   c.strokeStyle='#fff8df';c.setLineDash([9,7]);c.lineWidth=3;c.beginPath();c.moveTo(9,0);c.lineTo(9,1600);c.stroke();c.restore();
   c.save();c.rotate(.55);c.fillStyle='#84451b22';c.filter='blur(18px)';
   for(let i=0;i<4;i++)c.fillRect(-500,i*452-460,2500,65);
   c.restore();grain(c,20);return c.canvas
 }
 function iron(){
   const c=canvas(640),rnd=rng(255);
   c.fillStyle=gradient(c.createLinearGradient(0,0,600,580),'#66616a','#413d45','#272634');c.fillRect(0,0,640,640);
   for(let j=0;j<380;j++){c.beginPath();c.arc(320,320,j*.85,0,tau);c.strokeStyle='rgba(230,190,130,'+rnd()*.07+')';c.stroke()}
   grain(c,20);return c.canvas
 }
 function browning(){
   const c=canvas(704),rnd=rng(884);
   c.fillStyle=gradient(c.createRadialGradient(352,352,0,352,352,360),'#ffcd65','#de7b24','#f39c30','#d96b16');c.fillRect(0,0,704,704);
   for(let k=0;k<6600;k++){
     const x=rnd()*704,y=rnd()*704,r=.4+Math.pow(rnd(),5)*21;
     c.fillStyle=gradient(c.createRadialGradient(x,y,0,x,y,r),...(rnd()>.16?['#fff4aaea','#ffe685bb','#ffdb8266','#fcba5c00']:['#a948109c','#b75c3133','#ac491100']));
     c.fillRect(x-r,y-r,r*2,r*2)
   }
   for(let j=0;j<910;j++){
     const x=rnd()*704,y=rnd()*704,r=.5+rnd()**4*5;
     disk(c,x,y+r*.45,r*1.28,'#fff8bf73');disk(c,x,y,r,'#a4511388',r*.85);
   }
   grain(c,25);return c.canvas
 }
 function paper(stripe='#e94037'){
   const c=canvas(512);c.fillStyle='#fff3d5';c.fillRect(0,0,512,512);
   for(let i=-1;i<15;i++){c.fillStyle=stripe;c.beginPath();c.moveTo(i*48,0);c.lineTo(i*48+24,0);c.lineTo(i*48-76,512);c.lineTo(i*48-100,512);c.fill()}
   c.fillStyle='#ffe5a0';c.fillRect(0,0,512,12);c.fillStyle='#a05014';c.fillRect(0,12,512,4);
   return c.canvas
 }
 function seal(){
   const c=canvas();disk(c,128,128,127,'#d09a44');disk(c,128,128,122,'#fff8de');
   c.strokeStyle='#cf3b33';c.lineWidth=3;c.setLineDash([5,6]);c.beginPath();c.arc(128,128,110,0,tau);c.stroke();
   for(const sign of [-1,1]){disk(c,128+sign*23,83,16,'#742d1e',37,sign*.21);disk(c,128+sign*23,83,11,'#fffbef',32,sign*.21)}
   disk(c,128,135,61,'#742d1e',47);disk(c,128,135,56,'#fffbef',42);
   for(const sign of [-1,1]){disk(c,128+sign*24,135,6,'#642d1d',9);disk(c,128+sign*38,149,9,'#ff9a80',5)}
   disk(c,128,149,7,'#ac4437',5);disk(c,109,99,46,'#df2829',17,-.37);
   c.font='bold 23px Georgia';c.fillStyle='#af282a';c.textAlign='center';c.fillText('BIYORI',128,207);return c.canvas
 }
 const foods=[
   ['ホイップ','#fffae7',.146],['いちご','#d00821',.128],['バナナ','#fbb738',.123],['キウイ','#86b514',.135],['ベリー','#363064',.075],['アイス','#ff9da4',.174],
   ['チョコ','#562318',.022],['いちご蜜','#d8143c',.022],['はちみつ','#f58d0d',.022],['ミント','#459a35',.102],['チップ','#6b351e',.10],['スプレー','#ec7040',.12]
 ];
 function fruit(id){
   const c=canvas(),rnd=rng(984);
   const berry=id===1,kiwi=id===3;
   const colors=berry?['#fff8d8','#ffb194','#ff542e','#f30020','#b6001d']:kiwi?['#fff8c8','#d2ed72','#abda21','#78a422']:['#d68932','#ffd774','#ffedab','#ffdd73'];
   c.fillStyle=gradient(c.createRadialGradient(128,123,0,128,128,125),...colors);c.fillRect(0,0,256,256);
   for(let i=0;i<140;i++){
     const a=i*2.4,s=Math.sin(a),h=Math.cos(a),r=82+rnd()*30,l=rnd()*31;
     disk(c,128+s*r,128+h*r,.6+rnd()*1.6,'#ffffe373',3+l,-a);
     if(kiwi&&i%3===0){const q=51+rnd()*20;disk(c,128+s*q,128+h*q,2.6,'#473d14',5,-a)}
     if(berry&&i%3===0)disk(c,128+s*117,128+h*117,1.6,'#ffdb75',3.8,-a);
   }
   if(!kiwi&&!berry)for(let i=0;i<3;i++){
     const a=tau*i/3;
     disk(c,128+Math.sin(a)*31,128+Math.cos(a)*31,9,'#ca862e4f',36,-a);
     for(let j=0;j<4;j++)disk(c,124+rnd()*8+Math.sin(a)*19,126+rnd()*9+Math.cos(a)*19,2,'#af722f',3);
   }
   if(berry)disk(c,128,114,14,'#ffede080',54);
   grain(c,16);return c.canvas
 }
 const cuts=[null,fruit(1),fruit(2),fruit(3)];
 const sprinkles=['#f34261','#fbe827','#36bfbc','#ea72b7','#fffbef','#8f5fdf'];
 function shape(c){
   c.beginPath();c.moveTo(0,.97);c.bezierCurveTo(-.36,.97,-1.35,-.84,-.29,-.93);c.lineTo(.29,-.93);c.bezierCurveTo(1.35,-.84,.36,.97,0,.97);c.closePath()
 }
 function stamp(c,id,x,y,r,ang=0){
   c.save();c.translate(x,y);c.scale(r,r);c.rotate(ang);
   if(cuts[id]){
     if(id===1)shape(c);else {c.beginPath();c.arc(0,0,.97,0,tau)}
     c.lineWidth=.09;c.strokeStyle=foods[id][1];c.stroke();c.clip();c.drawImage(cuts[id],-1,-1,2,2)
   }else if(id===0){
     for(let j=0;j<14;j++){const a=j*.72,r=.52-j*.037;ball(c,r*Math.sin(a),r*Math.cos(a),.48-j*.016,'#fff','#fffcea','#e2b785')}
   }else if(id===4){
     ball(c,0,0,.98,'#acbde9','#5b69a3','#222046');disk(c,.3,-.1,.29,'#272248');
     for(let j=0;j<5;j++)disk(c,.3+.25*Math.sin(j*tau/5),-.1+.25*Math.cos(j*tau/5),.08,'#56517e')
   }else if(id===5){
     for(let j=0;j<18;j++)disk(c,Math.sin(j*2.4)*.77,Math.cos(j*2.4)*.77,.22,'#e57e86');
     ball(c,0,0,.92,'#ffece0','#ffa4a9','#e27d87');
     for(let j=0;j<20;j++)disk(c,Math.sin(j*2.4)*j/23,Math.cos(j*2.4)*j/23,.07,'#cd375951')
   }else if(id<9){
     c.lineCap='round';c.lineWidth=.25;c.strokeStyle=foods[id][1];c.beginPath();c.moveTo(-.67,-.41);c.bezierCurveTo(2.11,-1.78,-2.27,1.3,.03,.11);c.bezierCurveTo(1.88,-.89,-.5,1.4,.78,.48);c.stroke();c.lineWidth=.055;c.translate(0,-.04);c.strokeStyle='#fff9dd85';c.stroke();
   }else if(id===9){
     for(let k=-1;k<=1;k+=2){c.save();c.rotate(.8*k);disk(c,0,-.38,.425,'#36852c',.76);disk(c,-.07,-.42,.33,'#6cb637',.68);disk(c,0,-.3,.03,'#d7ed83',.79);c.restore()}
   }else{
     for(let j=0;j<(id===10?5:19);j++){
       const a=j*2.4,r=.77*Math.sqrt(j/(id===10?5:19));
       if(id===10)ball(c,r*Math.sin(a),r*Math.cos(a),.31,'#9b573c','#5c2616','#361514');
       else disk(c,r*Math.sin(a),r*Math.cos(a),.085,sprinkles[j%6],.2,a*2.32)
     }
   }
   c.restore()
 }
 function icon(i){
   const c=canvas(96);c.shadowColor='#a0542044';c.shadowBlur=3;c.shadowOffsetY=3;
   stamp(c,i,48,48,i===9?33:42,i===1?-.34:.15);return c.canvas.toDataURL()
 }
 const icons=foods.map((_,i)=>icon(i));
 let table,raw,brown,wrapper,sticker,papers,skin;
 // Keep the procedural maps as a fallback for interrupted / partial downloads.
 async function loadMap(name,apply){
   try{
     const img=new Image();img.src='lib/crepe-'+name+'.webp';
     await img.decode();apply(img)
   }catch{}
 }
 const ready=Promise.all([loadMap('bake',img=>brown=img),loadMap('fruit',img=>{
   for(let i=0;i<4;i++){
     const c=canvas(512),w=img.width/2,h=img.height/2;
     c.drawImage(img,(i%2)*w+3,(i>>1)*h+3,w-6,h-6,0,0,512,512);
     if(i===3)skin=c.canvas;else {cuts[i+1]=c.canvas;icons[i+1]=icon(i+1)}
   }
 })]);
 function surfaces(){
   return {skin,papers:papers??=[wrapper??=paper(),paper('#188776'),paper('#78442d')],table:table??=counter(),iron:raw??=iron(),brown:brown??=browning(),paper:wrapper??=paper(),seal:sticker??=seal()}
 }
 function face(s){return (s.chef?.reverse?s.chef.back:s.chef?.front)??s.heat}
 function bake(c,s){
   const {width:w}=c.canvas;
   c.fillStyle=['#ffebae','#9f573a','#bad564'][s.base];c.fillRect(0,0,w,w);
   c.globalAlpha=clamp(face(s)*1.5,.36*s.serve,1)*(s.base?.56:1);c.drawImage(brown,0,0,w,w);
   c.globalAlpha=clamp((face(s)-.76)*2.1,0,.65);c.fillStyle='#632908';c.fillRect(0,0,w,w);c.globalAlpha=1
 }
 return {ready,face,canvas,rng,disk,clamp,foods,cuts,sprinkles,icons,surfaces,bake,stamp,tau}
})();
