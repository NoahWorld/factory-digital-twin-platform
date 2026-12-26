import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { asset } from '../../../apps/web/src/plant/asset.ts';
import { readback, startState } from './simulation.mjs';
import { stations, centers, length, baseline, atTime, SHIFT, DWELL, simulate } from '../../../apps/web/src/plant/line.ts';

const cli = fileURLToPath(new URL('dossier.mjs', import.meta.url));
const sample = readFileSync(new URL('../../../apps/web/public/' + asset, import.meta.url));
const binaryStart = 20 + sample.readUInt32LE(12);
const source = JSON.parse(sample.subarray(20, binaryStart));
const sha256 = data => createHash('sha256').update(data).digest('hex');

// Exercise the CLI from outside the repo, including renamed assets and extended scene graphs.
function build(t, edit, expectedError) {
  const dir = mkdtempSync(join(tmpdir(), 'plant-dossier-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, '演示 线.glb'), output = join(dir, '资料');
  const gltf = structuredClone(source);
  edit?.(gltf);
  const json = Buffer.from(JSON.stringify(gltf));
  const data = Buffer.concat([sample.subarray(0, 20), json, Buffer.alloc((4 - json.length % 4) % 4, 32), sample.subarray(binaryStart)]);
  data.writeUInt32LE(data.length, 8);
  data.writeUInt32LE((json.length + 3) & ~3, 12);
  writeFileSync(input, data);
  const result = spawnSync(process.execPath, [cli, input, output], { cwd: dir, encoding: 'utf8' });
  if (expectedError) {
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, expectedError);
    assert.equal(existsSync(output), false);
    return;
  }
  assert.equal(result.status, 0, result.stderr);
  assert.equal(sha256(readFileSync(input)), sha256(data));
  const read = name => readFileSync(join(output, name));
  const model = JSON.parse(read('model.json'));
  assert.equal(model.sha256, sha256(data));
  assert.equal(model.bytes, data.length);
  assert.equal(model.file, '演示 线.glb');
  return { model, gltf, read };
}

// CSV records are quoted, including values with commas and escaped double quotes.
function csv(bytes) {
  const text = bytes.toString();
  assert.ok(text.startsWith('\uFEFF') && text.endsWith('\r\n'));
  const [header, ...rows] = text.slice(1, -2).split('\r\n').map(line =>
    Array.from(line.matchAll(/"((?:[^"]|"")*)"(?=,|$)/g), match => match[1].replaceAll('""', '"')));
  assert.ok(header.length);
  return rows.map(row => {
    assert.equal(row.length, header.length);
    return Object.fromEntries(header.map((key, index) => [key, row[index]]));
  });
}

test('GLB hierarchy, device assignment, transformed origins and animation targets survive CSV export', t => {
  const { model, gltf, read } = build(t, g => {
    const push = g.nodes.find(n => n.name === 'loader_pusher');
    push.name = '  =SUM(1,2)"';
    push.extras = { label: '推板试验件' };
    const leaf = g.nodes[push.children[0]];
    leaf.matrix = [1,0,0,0, 0,1,0,0, 0,0,1,0, 1,2,3,1];
    leaf.name = '@危险字段';
  });
  const nodes = csv(read('模型节点清单.csv'));
  assert.equal(nodes.length, gltf.nodes.length);
  assert.equal(model.nodeCount, nodes.length);
  assert.equal(model.meshCount, gltf.meshes.length);
  assert.equal(model.animationCount, gltf.animations.length);
  assert.equal(model.channelCount, gltf.animations.flatMap(a => a.channels).length);
  assert.equal(new Set(nodes.map(n => n.节点路径)).size, nodes.length);
  const push = nodes.find(n => n.中文标签 === '推板试验件');
  assert.equal(push.节点名, "'  =SUM(1,2)\"");
  assert.equal(push.父节点路径, model.stations[0].nodePath);
  assert.match(push.动画通道, /translation/);
  assert.equal(push.设备编号, 'SMT-01-01');
  const leaf = nodes.find(n => n.节点名 === "'@危险字段");
  assert.equal(leaf.父节点路径, push.节点路径);
  assert.equal(leaf.设备编号, push.设备编号);
  assert.equal(+leaf['初始世界原点X(m)'], +push['初始世界原点X(m)'] + 1);
  assert.equal(+leaf['初始世界原点Y(m)'], +push['初始世界原点Y(m)'] + 2);
  assert.equal(+leaf['初始世界原点Z(m)'], +push['初始世界原点Z(m)'] + 3);
  assert.equal(nodes.find(n => n.节点名 === 'AGV').设备编号, '');
  for (const { nodeName, nodeCount, deviceId, channelCount } of model.stations) {
    const subtree = nodes.filter(n => n.设备编号 === deviceId);
    assert.ok(subtree.some(n => n.节点名 === nodeName));
    assert.equal(nodeCount, subtree.length);
    assert.equal(channelCount, subtree.reduce((sum, n) => sum + Number(n.通道数), 0));
  }
});

test('station dimensions, readbacks and every history interval agree with the shared line model', t => {
  const { model, read } = build(t);
  assert.equal(model.lineId, 'SMT-01');
  assert.equal(model.version, '1.0');
  assert.equal(model.lengthM, +length.toFixed(6));
  const run = simulate(baseline), frame = atTime(run, SHIFT);
  const params = csv(read('工位参数表.csv'));
  assert.equal(params.length, stations.length);
  stations.forEach(({ id, width, label }, index) => {
    const station = model.stations[index];
    assert.equal(station.label, label);
    assert.equal(station.deviceId, 'SMT-01-' + String(index + 1).padStart(2, '0'));
    assert.equal(station.width, width);
    assert.equal(station.centerX, +centers[id].toFixed(6));
    assert.equal(station.cycle, run.cycles[id]);
    assert.equal(+params[index]['工位长度(m)'], width);
    assert.equal(+params[index]['基准节拍(s)'], run.cycles[id]);
  });
  assert.equal(model.stations.find(s => s.id === 'reflow').dwellSeconds, DWELL);
  assert.equal(model.stations.find(s => s.id === 'buffer').capacity, baseline.capacity);
  const points = csv(read('模拟测点表.csv'));
  assert.deepEqual(points.map(p => p.测点编号), model.points.map(p => p.id));
  assert.equal(new Set(model.points.map(p => p.id)).size, 2 * stations.length + 6);
  const snapshot = readback(startState());
  assert.deepEqual(model.points.filter(p => !p.stationId).map(p => p.id),
    ['loaded','out','inLine','mode','doorOpen','speed'].map(key => 'SMT-01.' + key));
  for (const p of model.points) {
    const value = p.path.split('.').reduce((obj, key) => obj[key], snapshot);
    assert.equal(typeof value, p.type, p.path);
  }
  const events = read('基准班次逐板历史事件.csv');
  assert.equal(model.baseline.csvSha256, sha256(events));
  assert.deepEqual(model.baseline.settings, baseline);
  for (const key of ['out','loaded','inLine']) assert.equal(model.baseline[key], frame[key]);
  const rows = csv(events);
  assert.equal(rows.length, model.baseline.eventCount);
  let index = 0;
  for (let board = 0; board < frame.loaded; board++) {
    stations.forEach(({ id }, i) => {
      const start = run.start[id][board];
      if (start > SHIFT) return;
      const finish = run.finish[id][board];
      const release = stations[i+1] ? run.start[stations[i+1].id][board] : finish;
      const row = rows[index++];
      assert.equal(row.板件编号, 'PCB-' + String(board + 1).padStart(4, '0'));
      assert.equal(row.设备编号, model.stations[i].deviceId);
      assert.equal(row['进站(s)'], String(start));
      assert.equal(row['完工(s)'], finish <= SHIFT ? String(finish) : '');
      assert.equal(row['出站(s)'], release <= SHIFT ? String(release) : '');
    });
  }
  assert.equal(index, rows.length);
});

test('reject missing stations, bad references and external dependencies before publishing files', t => {
  build(t, g => { delete g.nodes.find(n => n.extras?.station === 'printer').extras; }, /printer/);
  build(t, g => { g.animations[0].channels[0].target.node = g.nodes.length; }, /动画通道/);
  build(t, g => { g.images[0].uri = 'outside.png'; }, /外部/);
  build(t, g => { g.nodes.find(n => n.mesh != null).mesh = g.meshes.length; }, /网格/);
  build(t, g => { g.nodes.find(n => n.extras?.station === 'printer').extras.pitchM = 99; }, /printer/);
});
