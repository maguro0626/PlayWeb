/* Each monitor samples an inset rectangle to avoid neighbouring mip texels. */
(function () {
  'use strict';
  const ids = [
    'tetris','suica','blockblast','minesweeper','reversi','shogi','majan','daihugou',
    'hanahuda','uno','rpg','caring','asmr','taiko','starrhythm','bandstudio',
    'survivors','breakout','jump','snake','mofusen','knockback','praycraft-survival','praycraft-creative','crepe_biyori','rakko'
  ];
  const urls = ['lib/arcade-a.webp','lib/arcade-b.webp','lib/crepe.webp','lib/dive.png'];
  const sheets = [];
  function tile(el, m) {
    const n = ids.indexOf(m.id);
    el.textContent = n<0 ? m.emoji : '';
    el.style.background = n<0 ? m.grad : n>=24 ? 'url('+urls[n-22]+') center / cover no-repeat' : 'url('+urls[Math.floor(n/12)]+') '+
      (1+(n%4)*98/3)+'% '+(1+Math.floor(n%12/4)*49)+'% / 409% 310% no-repeat';
    el.classList.toggle('illustration',n>=0);
  }
  function display(T,m) {
    const n=ids.indexOf(m.id);
    if(n<0)return null;
    const sheet=n>=24?n-22:Math.floor(n/12);
    if(!sheets[sheet]){
      const map=new T.TextureLoader().load(urls[sheet]);
      map.colorSpace=T.SRGBColorSpace;
      map.anisotropy=4;
      sheets[sheet]=new T.MeshBasicMaterial({map,toneMapped:false});
    }
    // The display has a shallow, curved glass face recessed in the bezel.
    const face=new T.PlaneGeometry(132,91,12,8),uv=face.attributes.uv,pos=face.attributes.position;
    for(let i=0;i<pos.count;i++){
      const u=uv.getX(i),v=uv.getY(i);
      pos.setZ(i,3.2*(1-4*(u-.5)**2)*(1-4*(v-.5)**2));
      if(n<24)uv.setXY(i,(n%4+.03+u*.94)/4,(2-Math.floor(n%12/4)+.048+v*.91)/3);
    }
    face.computeVertexNormals();
    return new T.Mesh(face,sheets[sheet]);
  }
  window.ArcadeArt={tile,display};
})();
