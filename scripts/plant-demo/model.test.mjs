import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { stations } from '../../apps/web/src/plant/line.ts';
import { asset } from '../../apps/web/src/plant/asset.ts';

test('the shipped model is self-contained, has one motion rig per station, and fits the preview budget', () => {
  const bytes = readFileSync(new URL('../../apps/web/public/' + asset, import.meta.url));
  assert.ok(asset.includes(createHash('sha256').update(bytes).digest('hex').slice(0, 12)));
  assert.ok(bytes.length < 25 * 1024 ** 2);
  const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  assert.ok(doc.images.every(image => image.bufferView != null && !image.uri));
  assert.ok(doc.buffers.every(buffer => !buffer.uri));
  assert.ok(doc.materials.filter(m => m.normalTexture && m.pbrMetallicRoughness.metallicRoughnessTexture).length >= 4);
  assert.ok(doc.images.some(image => image.name.includes('atlas')));
  assert.ok(doc.nodes.length < 6000);
  const anim = doc.animations[0];
  const moving = anim.channels.map(c => doc.nodes[c.target.node].name);
  for (const { id } of stations) {
    assert.ok(doc.nodes.some(n => n.extras?.station === id));
    assert.ok(moving.some(n => n.startsWith(id + '_')), id);
  }
  assert.ok(moving.includes('AGV'));
  assert.ok(moving.includes('PCB_0'));
  assert.ok(doc.nodes.filter(n => n.name?.startsWith('PCB_') && n.extras?.board != null).length >= 19);
  for (const { input, output } of anim.samplers) {
    const keys = doc.accessors[input];
    assert.ok(keys.min[0] >= 0 && keys.max[0] <= 30);
    assert.equal(keys.count, doc.accessors[output].count);
  }
});
