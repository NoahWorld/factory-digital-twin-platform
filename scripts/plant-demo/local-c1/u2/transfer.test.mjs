import test from 'node:test';
import assert from 'node:assert/strict';
import {T,scene,tracks} from '../../geometry.mjs';
import {addTransfer} from './transfer.mjs';

addTransfer();
const cell=scene.getObjectByName('transfer');
const sled=scene.getObjectByName('transfer_shuttle');

test('U-turn module fits the station pitch and leaves the shuttle to the line controller',()=>{
  assert.deepEqual(cell.userData,{station:'transfer',deviceId:'SMT-U2-05',label:'横移接驳'});
  assert.deepEqual(cell.position.toArray(),[3.75,0,0]);
  assert.deepEqual(sled.position.toArray(),[0,0,1.68]);
  assert.equal(sled.parent,cell);
  assert.equal(tracks.length,0);
  const {min,max}=new T.Box3().setFromObject(cell,true);
  assert.ok(min.x>=3.19999 && max.x<=4.30001 && min.y>=-1e-6 && min.z>=-2.65001 && max.z<=2.65001);
  assert.ok(min.x<3.21 && max.x>4.27 && min.z< -2.62 && max.z>2.62);
  let meshes=0, faces=0;
  cell.traverse(m=>{
    if(!m.isMesh)return;
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
    assert.notEqual(m.material.name,'blue');
    assert.equal(m.geometry.attributes.uv?.count,m.geometry.attributes.position.count,'export UV '+m.name);
    meshes++;
    faces+=m.geometry.index.count/3;
  });
  assert.ok(meshes<=32 && faces<=45000,JSON.stringify({meshes,faces}));
});

function checkClear(box,root) {
  const tri=new T.Triangle();
  root.traverse(m=>{
    if(!m.isMesh)return;
    const {index,attributes}=m.geometry;
    for(let i=0;i<index.count;i+=3){
      tri.setFromAttributeAndIndices(attributes.position,index.getX(i),index.getX(i+1),index.getX(i+2));
      if(box.intersectsTriangle(tri)) assert.fail('PCB blocked by '+m.name);
    }
  });
}

test('PCB and its entry/exit route clear all fixed guards through the complete 3.36 m stroke',()=>{
  // Box tests are in the frame of the corresponding rigid assembly.
  const path=(x,z)=>new T.Box3(new T.Vector3(x,.991,-z),new T.Vector3(.227,1.007,z));
  checkClear(path(-.55,.18),sled);
  for(const child of cell.children) if(child!==sled) checkClear(path(-.55,1.86),child);
});

test('both active belts carry the board at 990 mm and move with the shuttle',()=>{
  for(const z of [-1.68,0,1.68]) {
    sled.position.z=z;
    scene.updateMatrixWorld();
    for(const side of [-1,1]) for(const x of [3.21,3.52,3.75,3.96]) {
      const ray=new T.Raycaster(new T.Vector3(x,1.1,z+side*.185),new T.Vector3(0,-1,0));
      const [hit]=ray.intersectObject(sled);
      assert.ok(hit && Math.abs(hit.point.y-.99)<1e-6, 'missing belt at '+x);
    }
  }
});

test('the status controller can select all three lamp lenses and the machine carries station label 05',()=>{
  const lights=cell.getObjectByName('transfer_lights');
  assert.equal(lights.parent,cell);
  assert.deepEqual(lights.children.map(m=>m.material.name).sort(),['mint','red','yellow']);
  const uv=cell.getObjectByName('transfer-atlas').geometry.attributes.uv;
  assert.ok(Array.from({length:uv.count},(_,i)=>uv.getX(i)<.25&&uv.getY(i)>.25&&uv.getY(i)<.5).some(Boolean));
});
