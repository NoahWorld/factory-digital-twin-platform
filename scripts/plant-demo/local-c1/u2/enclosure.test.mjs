import test from 'node:test';
import assert from 'node:assert/strict';
import { group, scene, tracks, T } from '../../geometry.mjs';
import { addMachine } from './enclosure.mjs';

const units=[['loader',1.42,0],['printer',1.72,1],['spi',1.38,2],['reflow',4.45,5],['aoi',1.46,6],['unloader',1.42,7]];
for(const [id,w,i] of units) {
  const root=group(scene,id);
  addMachine(root,id,w,i);
  test(id+' has a serviceable shell, correct track level, signed moving groups and a unique nameplate',()=>{
    const cover=root.getObjectByName(id+'_cover');
    assert.ok(cover?.userData.cover,id);
    const bounds=new T.Box3().setFromObject(cover,true);
    assert.ok(Math.abs(bounds.max.x-bounds.min.x-(w-.09))<1e-5,id+' case width');
    const lights=root.getObjectByName(id+'_lights');
    assert.deepEqual(lights.children.map(n=>n.material.name).sort(),['mint','red','yellow']);
    const rail=root.getObjectByName(id+'_rails');
    const railBox=new T.Box3().setFromObject(rail,true);
    assert.ok(Math.abs(railBox.max.y-.99)<1e-6);
    assert.ok(Math.abs(railBox.max.x-w/2)<1e-6);
    const names=new Set();
    let labels=0;
    root.traverse(n=>{
      if(n===root) return;
      assert.ok(n.name.startsWith(id+'_')&&!names.has(n.name),n.name);
      names.add(n.name);
      if(!n.isMesh)return;
      assert.ok(n.material.name!=='blue'&&n.geometry.attributes.position.array.every(Number.isFinite),n.name);
      if(n.material.name==='atlas') {
        const uv=n.geometry.attributes.uv;
        for(let k=0;k<uv.count;k++) if(Math.floor(uv.getX(k)*4)+Math.floor(uv.getY(k)*4)*4===i)labels++;
      }
    });
    assert.equal(labels,4,id+' one plate');
    const motion=tracks.filter(t=>t.name.startsWith(id+'_'));
    assert.ok(motion.length>=2,id);
    for(const t of motion) {
      const target=root.getObjectByName(t.name.split('.')[0]);
      assert.match(target.userData.label,/[一-龥]/);
      assert.ok(t.times[0]===0&&t.times.at(-1)===30);
    }
    cover.visible=false;
    let exposed=false;
    root.traverseVisible(n=>{if(motion.some(t=>t.name.split('.')[0]===n.name)) exposed=true;});
    assert.ok(exposed,id+' mechanism visible under hood');
    cover.visible=true;
  });
}

test('GLB export preserves all six cover switches, tower channels and named mechanical tracks',async()=>{
  const { GLTFExporter }=await import('../../geometry.mjs');
  const prev=globalThis.FileReader;
  try {
    globalThis.FileReader=class {
      readAsArrayBuffer(blob) {
        blob.arrayBuffer().then(data=>{this.result=data;this.onloadend();},error=>this.onerror(error));
      }
    };
    const clip=new T.AnimationClip('U2',30,tracks);
    const glb=Buffer.from(await new GLTFExporter().parseAsync(scene,{binary:true,animations:[clip],trs:true}));
    const doc=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
    assert.equal(doc.nodes.filter(n=>n.extras?.cover).length,6);
    assert.equal(doc.nodes.filter(n=>n.extras?.tower).length,6);
    const targets=doc.animations[0].channels.map(c=>doc.nodes[c.target.node]);
    assert.equal(targets.length,tracks.length);
    assert.ok(targets.every(n=>n.extras?.label));
    assert.ok(!doc.materials.some(m=>m.name==='blue'));
    console.log({bytes:glb.length,nodes:doc.nodes.length,animations:targets.length});
  } finally {
    if(prev===undefined) delete globalThis.FileReader;
    else globalThis.FileReader=prev;
  }
});
