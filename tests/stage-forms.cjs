// Run with Node 22+ against the same engine as the browser.
const assert=require('node:assert/strict');
const T=require('../lib/three185/three.core.min.js');
global.window={};
global.document={addEventListener(){}};
global.location={pathname:"/reversi.html"};
require('../pw_stage.js');
const scene=new T.Scene(),m=new T.MeshStandardMaterial();
const report=window.PWStage.finishScene(T,scene,'reversi',false);
const place=(g,mat=m)=>{const obj=new T.Mesh(g,mat);scene.add(obj);return obj.geometry};
function test(g){
  const mesh=place(g);
  assert.notEqual(mesh,g);
  assert.equal(place(g),mesh);
  g.computeBoundingBox();mesh.computeBoundingBox();
  for(const side of ['min','max'])assert(mesh.boundingBox[side].distanceTo(g.boundingBox[side])<1e-5);
  const p=mesh.attributes.position,n=mesh.attributes.normal,index=mesh.index.array;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),v=new T.Vector3();
  for(let i=0;i<index.length;i+=3){
    a.fromBufferAttribute(p,index[i]);
    b.fromBufferAttribute(p,index[i+1]).sub(a);
    c.fromBufferAttribute(p,index[i+2]).sub(a);
    b.cross(c);
    assert(b.lengthSq()>1e-14);
    for(let j=0;j<3;j++){
      v.fromBufferAttribute(n,index[i+j]);
      assert(Math.abs(v.length()-1)<1e-5);
      assert(b.dot(v)>0);
    }
  }
}
test(new T.BoxGeometry(1,2,3));
test(new T.CylinderGeometry(2,2,.4,24));
const box=()=>new T.BoxGeometry(1,1,1);
const skip=(g,m)=>assert.equal(place(g,m),g);
skip(box().translate(.2,0,0));
skip(new T.CylinderGeometry(1,2,3,24));
skip(new T.CylinderGeometry(1,1,2,24,1,true));
skip(box(),new T.MeshStandardMaterial({map:new T.Texture()}));
skip(box(),new T.MeshStandardMaterial({transparent:true}));
skip(box(),[m,m,m,m,m,m]);
skip(box(),new T.MeshBasicMaterial());
assert.equal(report.forms,4);
console.log('pass: cached stock, winding, normals, size and exclusions');
const {tableRim,chipForm}=window.PWStage;
for(const [r,h,n] of [[.31,.085,40],[.25,.068,36]]){
  const g=chipForm(T,r,h,n);
  g.computeBoundingBox();
  assert(Math.abs(g.boundingBox.max.y-h/2)<1e-6);
  assert(Math.abs(g.boundingBox.max.x-r)<1e-6);
  assert.deepEqual(g.groups.map(g=>g.materialIndex),[0,1,2]);
  for(const uv of g.attributes.uv.array)assert(uv>=0&&uv<=1);
}
const frame=new T.Group();
tableRim(T,frame,m,5.32,.051,40);
assert.equal(frame.children.length,3);
assert.equal(frame.children[0].count,40);
console.log('pass: cap and side materials, chip UVs, instanced fittings');
