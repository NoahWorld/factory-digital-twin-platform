import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { loadFixture } from './fixture.mjs';

test('本机生成的 U2 复用实测版全部绑定和模拟曲线，未知版本仍被拒绝', t => {
  const dir = mkdtempSync(join(tmpdir(), 'line-subscription-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const path = join(dir, 'SMT-U2.glb');
  const generator = resolve(import.meta.dirname, '../plant-demo/local-c1/u2/generate.mjs');
  execFileSync(process.execPath, [generator,path], {stdio:'pipe'});

  // Pin the original mapping even on machines that only have the generated GLB.
  const generated = loadFixture(path);
  const digest = createHash('sha256').update(JSON.stringify(generated)).digest('hex');
  assert.equal(digest, '3ccf929e4652a36041b8ad30e5143b9f0c1a918cd68114f872dd21065d41682c');
  assert.deepEqual(generated, loadFixture());

  const changed = readFileSync(path);
  changed[changed.length-1] ^= 1;
  const unknown = join(dir, 'unknown.glb');
  writeFileSync(unknown, changed);
  assert.throws(() => loadFixture(unknown), /SHA-256/);
});
