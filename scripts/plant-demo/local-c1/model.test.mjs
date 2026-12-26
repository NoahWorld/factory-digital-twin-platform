import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {stations} from '../../../apps/web/src/plant/line.ts';
const file=join(process.env.DEST,'SMT-01.glb');
test('self-contained line with named mechanisms synchronized to the station hierarchy',()=>{
  const buf=readFileSync(file);
  assert.ok(buf.length<25*1024**2);
  assert.equal(buf.readUInt32LE(8),buf.length);
  const doc=JSON.parse(buf.subarray(20,20+buf.readUInt32LE(12)));
  assert.ok(doc.images.every(im=>im.bufferView!=null&&!im.uri));
  assert.ok(doc.buffers.every(b=>!b.uri));
  assert.ok(doc.nodes.some(n=>n.name==='Workshop'));
  for (const s of stations) assert.ok(doc.nodes.find(n=>n.name===s.id)?.extras.deviceId);
  const clip=doc.animations[0];
  for (const id of ['placer_head0','placer_bridge1','placer_nozzles1','AGV','PCB_0','aoi_camera']) {
    assert.ok(clip.channels.some(c=>doc.nodes[c.target.node].name===id),id);
  }
  for (const sample of clip.samplers) {
    const a=doc.accessors[sample.input];
    assert.ok(a.max[0]<=30 && a.min[0]>=0);
    assert.equal(a.count,doc.accessors[sample.output].count);
  }
  assert.ok(doc.nodes.some(n=>n.name==='placer_vision0'));
  assert.ok(doc.nodes.some(n=>n.extras?.label==='贴片阻容阵列'));
});
