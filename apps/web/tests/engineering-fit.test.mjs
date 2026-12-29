import assert from "node:assert/strict";
import { test } from "node:test";
import { readModelBounds } from "../src/pages/engineering-fit-bounds";
import { getLocalModelBounds } from "../src/pages/engineering-fit";

function fixture(edit = () => {}) {
  const position = new Float32Array([-1, 0, 0, 1, 0, 0, -1, 3, 2, 1, 3, 2, -1, 3, 2, 1, 0, 0]);
  const model = {
    asset: { version: "2.0" }, scene: 1, scenes: [{ nodes: [2] }, { nodes: [0] }],
    nodes: [{ translation: [4, 2, 0], children: [1] },
      { mesh: 0, rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], scale: [-2, 2, 3] },
      { mesh: 0, translation: [100, 100, 100] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, type: "VEC3", count: position.length / 3, min: [-1, 0, 0], max: [1, 3, 2] }],
    bufferViews: [{ buffer: 0, byteLength: position.byteLength }], buffers: [{ byteLength: position.byteLength }],
  };
  edit(model);
  const bytes = JSON.stringify(model);
  const json = Buffer.from(bytes.padEnd((bytes.length + 3) & ~3));
  const buffer = new ArrayBuffer(28 + json.length + position.byteLength);
  new Uint32Array(buffer, 0, 5).set([0x46546c67, 2, buffer.byteLength, json.length, 0x4e4f534a]);
  new Uint8Array(buffer, 20).set(json);
  new Uint32Array(buffer, 20 + json.length, 2).set([position.byteLength, 0x004e4942]);
  new Uint8Array(buffer, 28 + json.length).set(new Uint8Array(position.buffer));
  return buffer;
}

test("equipment bounds use only the active scene and compose nested rotations and negative scales", () => {
  const { min, max } = readModelBounds(fixture());
  const clean = (n) => Number(n.toFixed(6));
  assert.deepEqual(min.map(clean), [4, 2, -2]);
  assert.deepEqual(max.map(clean), [10, 8, 2]);
});

test("equipment bounds support column-major matrices and multiple instances of one mesh", () => {
  const result = readModelBounds(fixture(m => {
    m.nodes[1] = { mesh: 0, matrix: [0,0,-1,0, 0,1,0,0, 1,0,0,0, -5,1,5,1] };
    m.scenes[1].nodes.push(2);
  }));
  assert.deepEqual(result, { min: [-1, 3, 4], max: [101, 103, 102] });
});

test("malformed, unsupported or degenerate equipment never gets a guessed size", () => {
  assert.throws(() => readModelBounds(new ArrayBuffer(8)), /GLB/);
  for (const [change, reason] of [
    [m => { m.animations = [{}]; }, /静态|动画/],
    [m => { m.nodes[1].skin = 0; }, /蒙皮|静态/],
    [m => { m.meshes[0].primitives[0].targets = [{}]; }, /变形|静态/],
    [m => { m.nodes[1].extensions = { EXT_mesh_gpu_instancing: {} }; }, /实例化/],
    [m => { m.nodes[1].children = [0]; }, /循环|重复/],
    [m => { m.nodes[1].rotation = [0,0,0,0]; }, /旋转/],
    [m => { m.nodes[1].scale = [0,0,0]; }, /缩放|尺寸/],
    [m => { m.nodes[1].matrix = [0]; }, /变换|矩阵/],
    [m => { m.accessors[0].min = [200, 3, 1]; }, /边界|范围/],
    [m => { m.accessors[0].count = 300; }, /顶点|范围/],
    [m => { m.meshes[0].primitives[0].attributes = {}; }, /POSITION|顶点/],
    [m => { m.buffers[0].uri = "external.bin"; }, /GLB|外部/],
    [m => { m.nodes = Array.from({ length: 130 }, (_, i) => i === 129 ? { mesh: 0 } : { children: [i+1] }); }, /层级|复杂/],
  ]) assert.throws(() => readModelBounds(fixture(change)), reason);
});

test("cancelling before or during an equipment measurement does not leave a worker", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(getLocalModelBounds(fixture(), controller.signal), { name: "AbortError" });
  const saved = globalThis.Worker;
  let terminated = false;
  globalThis.Worker = class { postMessage() {} terminate() { terminated = true; } };
  try {
    const active = new AbortController();
    const pending = getLocalModelBounds(fixture(), active.signal);
    active.abort();
    await assert.rejects(pending, { name: "AbortError" });
    assert.ok(terminated);
  } finally { globalThis.Worker = saved; }
});
