import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadFixture, model, prepareModel } from './fixture.mjs';

test('本机生成的 U2 复用实测版全部绑定和模拟曲线，未知版本仍被拒绝', t => {
  const dir = mkdtempSync(join(tmpdir(), 'line-subscription-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const path = prepareModel(dir, {generate:true});

  // Pin the original mapping even on machines that only have the generated GLB.
  const generated = loadFixture(path);
  const digest = createHash('sha256').update(JSON.stringify(generated)).digest('hex');
  assert.equal(digest, '3ccf929e4652a36041b8ad30e5143b9f0c1a918cd68114f872dd21065d41682c');
  if (existsSync(model)) assert.deepEqual(generated, loadFixture(model));

  const changed = readFileSync(path);
  const gltf = JSON.parse(changed.subarray(20, 20 + changed.readUInt32LE(12)));
  const tracks = gltf.animations[0].channels;
  for (const {id, kind, axis} of generated.config.bindings) {
    const track = tracks.find(c => gltf.nodes[c.target.node].name === id && c.target.path === kind);
    assert.ok(track, id);
    const output = gltf.accessors[gltf.animations[0].samplers[track.sampler].output];
    const moving = axis.findIndex(component => component !== 0);
    assert.ok(output.max[moving] > output.min[moving], id);
  }
  changed[changed.length-1] ^= 1;
  const unknown = join(dir, 'unknown.glb');
  writeFileSync(unknown, changed);
  assert.throws(() => loadFixture(unknown), /SHA-256/);
});
