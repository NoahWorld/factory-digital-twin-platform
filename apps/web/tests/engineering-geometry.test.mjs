import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeEngineeringGeometry, stripEngineeringEquipment } from "../src/pages/engineering-geometry";
import { readGlbChunks } from "../src/pages/engineering-glb";
import { analyzeGeometryInWorker, stripEquipmentMeshes } from "../src/pages/engineering-strip";

import { fixture } from "./engineering-geometry-fixture.mjs";

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-5, `${actual} != ${expected}`);

test("both views reference one original node and remove internal face diagonals", () => {
  const result = analyzeEngineeringGeometry(fixture());
  assert.equal(result.format, "dxf");
  assert.equal(result.parts.length, 1);
  const [part] = result.parts;
  assert.deepEqual(part.bounds, result.bounds);
  assert.equal(part.nodeName, "DXF_8[0]/2_0");
  assert.equal(part.group, "PUMP");
  assert.equal(part.plan.match(/M/g).length, 4);
  assert.equal(part.iso.match(/M/g).length, 12);
  assert.deepEqual(result.bounds.min.map(Math.round), [8, -0, -5]);
  assert.deepEqual(result.bounds.max.map(Math.round), [12, 2, -3]);
  close(result.bounds.min[1], -0.3);
});

test("equipment dimensions and yaw are measured in GLB space, including rotations and negative elevations", () => {
  for (const angle of [0, Math.PI/6, -Math.PI/3, Math.PI/2, 2.8]) {
    const result = analyzeEngineeringGeometry(fixture({angle}));
    assert.equal(result.equipment.length, 1);
    const [item] = result.equipment;
    assert.equal(item.nodeIndex, 1);
    assert.equal(item.nodeName, result.parts[0].nodeName);
    assert.equal(item.sourceLayer, "PUMP");
    item.center.forEach((v,i) => close(v, [10,0.7,-4][i]));
    close(item.baseY, -0.3);
    close(item.length, 4);
    close(item.width, 2);
    close(item.height, 2);
    close(Math.sin(item.yaw - angle), 0);
  }
});

test("IFC and non-prismatic or non-equipment nodes stay visible without replacement candidates", () => {
  const ifc = analyzeEngineeringGeometry(fixture({format:"ifc"}));
  assert.equal(ifc.parts[0].group, "IfcWall");
  assert.equal(ifc.parts[0].label, "East wall");
  assert.deepEqual(ifc.equipment, []);
  for (const options of [{ role:"wall" }, { edit: (_,p) => { p[0] += 0.5; p[12] += 0.5; } }, { edit: (_,p) => { p[12] += 0.5; } }]) {
    const result = analyzeEngineeringGeometry(fixture(options));
    assert.ok(result.parts[0].plan);
    assert.deepEqual(result.equipment, []);
  }
});

test("reject corrupt buffers, non-engineering files, unexpected transforms and unsafe indexing", () => {
  assert.throws(() => analyzeEngineeringGeometry(fixture().slice(0, -1)));
  for (const edit of [
    model => { model.scenes[0].extras = {}; },
    model => { model.nodes[0].translation = [100,0,0]; },
    model => { model.nodes[0].children = [1,1]; },
    model => { model.buffers[0].uri = "external.bin"; },
    model => { model.bufferViews[0].byteLength -= 4; },
    model => { model.accessors[1].count = 0x7fffffff; },
    (_,p) => { p[3] = NaN; },
    (_,p,i) => { i[0] = 10; },
  ]) assert.throws(() => analyzeEngineeringGeometry(fixture({edit})));
});

test("large input is rejected before parsing", () => {
  assert.throws(() => analyzeEngineeringGeometry(new ArrayBuffer(25 * 1024 * 1024 + 1)), /超出/);
});

test("stripping selected equipment preserves the other GLB nodes and original binary, without mutating input", () => {
  const base = fixture({edit: model => {
    model.nodes[0].children.push(2);
    model.nodes.push({ name:"wall", mesh:0, extras:{ sourceFormat:"dxf", role:"wall", sourceLayer:"WALL" } });
  }});
  const copy = base.slice(0);
  const output = stripEngineeringEquipment(base, [1]);
  const jsonSize = new DataView(output).getUint32(12, true);
  assert.equal(new DataView(output).getUint32(8, true), output.byteLength);
  assert.equal(jsonSize % 4, 0);
  const model = JSON.parse(new TextDecoder().decode(new Uint8Array(output, 20, jsonSize)));
  assert.equal(model.nodes[1].mesh, undefined);
  assert.equal(model.nodes[2].mesh, 0);
  assert.deepEqual(output.slice(20 + jsonSize), base.slice(20 + new DataView(base).getUint32(12, true)));
  assert.deepEqual(base, copy);
  for (const invalid of [[2], [0], [1,1], [3]]) assert.throws(() => stripEngineeringEquipment(base, invalid));
  assert.equal(stripEngineeringEquipment(fixture(), [1]), null);
});

test("shared GLB reader verifies declared lengths and returns the first byte of the embedded buffer", () => {
  const source = fixture();
  const { json, bin } = readGlbChunks(source);
  assert.equal(json.asset.version, "2.0");
  assert.equal(new DataView(source).getFloat32(bin, true), 8);
  for (const offset of [0, 4, 8, 12, 16, bin - 8, bin - 4]) {
    const corrupt = source.slice(0);
    new DataView(corrupt).setUint32(offset, 42, true);
    assert.throws(() => readGlbChunks(corrupt));
  }
});

test("aborting a preview terminates the worker and never detaches the source needed for replacement", async (t) => {
  const workers = [];
  const previous = globalThis.Worker;
  t.after(() => {
    if (previous) globalThis.Worker = previous;
    else delete globalThis.Worker;
  });
  globalThis.Worker = class {
    constructor() { workers.push(this); }
    postMessage(data, transfer) { this.data = structuredClone(data, {transfer}); }
    terminate() { this.stopped = true; }
  };
  const source = new Blob([fixture()]);
  const size = source.size;
  const controller = new AbortController();
  const preview = analyzeGeometryInWorker(source, controller.signal);
  controller.abort();
  await assert.rejects(preview, { name:"AbortError" });
  assert.equal(workers[0].stopped, true);
  await assert.rejects(stripEquipmentMeshes(source, [1], controller.signal), { name:"AbortError" });
  assert.equal(workers.length, 1);
  const stripping = stripEquipmentMeshes(source, [1], new AbortController().signal);
  const worker = workers[1];
  assert.deepEqual(worker.data.indices, [1]);
  worker.onmessage({ data: { result: null } });
  assert.equal(await stripping, null);
  assert.equal(worker.stopped, true);
  assert.equal(source.size, size);
  assert.equal(worker.data.blob.size, size);
});

test("an eight-corner mesh with a missing triangle and duplicate face is not a removable box", () => {
  const invalid = fixture({ edit: (_, __, indices) => { indices[1] = 3; } });
  const preview = analyzeEngineeringGeometry(invalid);
  assert.equal(preview.parts.length, 1);
  assert.deepEqual(preview.equipment, []);
  assert.throws(() => stripEngineeringEquipment(invalid, [1]));
});

test("replacement rejects alternate scenes, animated geometry and sparse indices", () => {
  for (const edit of [
    model => { model.scenes.push(model.scenes[0]); },
    model => { model.animations = [{}]; },
    model => { model.nodes[1].skin = 0; },
    model => { model.meshes[0].primitives[0].targets = [{}]; },
  ]) assert.throws(() => stripEngineeringEquipment(fixture({ edit }), [1]));
  assert.throws(() => stripEngineeringEquipment(fixture(), Array(1)));
});
