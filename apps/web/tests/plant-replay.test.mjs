import assert from "node:assert/strict";
import { test } from "node:test";
import * as T from "three";
import { indexReplay } from "../src/plant-lines/replay-scene.ts";
import { captureAssembly, addDynamicGraphics } from "../src/plant-lines/dynamic-mesh.ts";
import { sceneReadings } from "../src/plant-lines/dynamic-scene.ts";
import { bindScene } from "../src/plant-lines/bindings.ts";
import { addWorkpieces } from "../src/plant-lines/replay-mesh.ts";

const frame = {
  id: "f",
  objects: [{ id: "a", position: [1, 5, 3] }, { id: "b" }, { id: "c" }],
  topology: { edges: [{ from: "a", to: "b" }] },
};
const replay = (...points) => ({ step: 1, tracks: [{ id: 1, points }] });

test("seeking uses half-open Plant stays and only interpolates during the final sampling interval", () => {
  const at = indexReplay(frame, [replay([1, 8, "f", "a"], [8, 12, "f", "b"])]);
  assert.equal(at(0).pieces.length, 0);
  assert.equal(at(1), at(6.9));
  assert.deepEqual(at(7.5).pieces, [{ at: "a", to: "b", fraction: 0.5, slot: 0 }]);
  assert.deepEqual([...at(8).counts], [["b", 1]]);
  assert.equal(at(12).pieces.length, 0);
  assert.deepEqual([...at(2).counts], [["a", 1]]);
});

test("no route is synthesized for jumps, reverse links, gaps, missing edges or different frames", () => {
  for (const next of [[8, 10, "f", "c"], [9, 10, "f", "b"], [8, 10, "other", "b"]]) {
    const at = indexReplay(frame, [replay([0, 8, "f", "a"], next)]);
    assert.equal(at(7.5).pieces[0].to, undefined);
  }
  const reverse = replay([0, 8, "f", "b"], [8, 9, "f", "a"]);
  assert.equal(indexReplay(frame, [reverse])(7.5).pieces[0].to, undefined);
  const forward = replay([0, 8, "f", "a"], [8, 9, "f", "b"]);
  assert.equal(indexReplay({ ...frame, topology: undefined }, [forward])(7.5).pieces[0].to, undefined);
  assert.equal(indexReplay(frame, [replay([0, 4, "other", "a"], [1, 4, "f", "unknown"])]), undefined);
});

test("a long stay survives shorter stays and repeated local MU IDs across scopes", () => {
  const stays = [replay([0, 100, "f", "a"]), replay([1, 2, "f", "a"]), replay([1, 3, "f", "b"])];
  const at = indexReplay(frame, stays);
  assert.deepEqual([...at(1).counts].sort(), [["a", 2], ["b", 1]]);
  assert.equal(at(1).pieces.filter(p => p.at === "a").length, 2);
  assert.deepEqual([...at(99).counts], [["a", 1]]);
  assert.deepEqual(at(3).pieces, at(0).pieces);
});

test("3D carriers follow mesh centers or Plant coordinates and release all instance resources", () => {
  const scene = new T.Scene();
  const box = new T.Box3(new T.Vector3(2, 2, -6), new T.Vector3(4, 4, -4));
  const renderer = addWorkpieces(scene, frame, new Map([["b", box]]), 20);
  const at = indexReplay(frame, [replay([0, 8, "f", "a"], [8, 10, "f", "b"], [10, 11, "f", "c"])]);
  renderer.update(at(0));
  const base = scene.children[0];
  assert.equal(base.count, 1);
  const matrix = new T.Matrix4();
  function location(time) {
    renderer.update(at(time));
    base.getMatrixAt(0, matrix);
    return new T.Vector3().setFromMatrixPosition(matrix).toArray();
  }
  assert.deepEqual(location(0), [1, 3, -5]);
  assert.deepEqual(location(7.5), [2, 3, -5]);
  assert.deepEqual(location(8), [3, 3, -5]);
  renderer.update(at(10));
  assert.equal(base.count, 0);
  const stack = indexReplay(frame, Array.from({ length: 8 }, () => replay([0, 10, "f", "a"])))(1);
  renderer.update(stack);
  assert.equal(base.count, 5);
  assert.equal(stack.counts.get("a"), 8);
  renderer.update(undefined);
  assert.equal(base.count, 0);
  let disposed = 0;
  const layers = scene.children.length;
  for (const layer of scene.children) layer.addEventListener("dispose", () => disposed++);
  renderer.dispose();
  assert.equal(disposed, layers);
  assert.equal(scene.children.length, 0);
});

const channel = (kind, ...points) => ({ kind, points, objectId: "a", frameId: "f" });

test("a large workshop cannot enlarge a small workpiece through the roof", () => {
  const scene = new T.Scene();
  const box = new T.Box3(new T.Vector3(0, 0, 0), new T.Vector3(.5, .8, .6));
  const symbols = addWorkpieces(scene, frame, new Map([["a", box]]), 260);
  symbols.update(indexReplay(frame, [replay([0, 8, "f", "a"])])(1));
  const matrix = new T.Matrix4();
  scene.children[0].getMatrixAt(0, matrix);
  assert.ok(Math.abs(matrix.elements[0] - .2) < 1e-6);
  assert.equal(scene.children[0].material.depthTest, true);
  symbols.dispose();
});

test("native variable panels use the current frame's samples and preserve zero", () => {
  const scope = {id:"f", objects:[{id:"a", type:"Variable"}]};
  const values = sceneReadings(scope, [{step:1, channels:[channel("variable",[0,0],[3,12])]}]);
  assert.equal(values(4).get("a").display, "12");
  assert.equal(values(0).get("a").display, "0");
});

test("visible zero, changing displays and device states stay bound to a single frame on backwards seeks", () => {
  const at = sceneReadings(frame, [{ step: 1, channels: [
    channel("display", [0, 0], [10, 2]),
    channel("visible", [1, false], [3, true]),
    channel("count", [0, 14]),
    channel("state", [0, "idle"], [3, "working"], [15, "blocked"]),
    { ...channel("display", [0, 99]), frameId: "foreign" },
    { ...channel("display", [0, 12]), objectId: "absent" },
  ] }]);
  assert.equal(at(15).get("a").state, "blocked");
  assert.equal(at(15).get("a").display, "2");
  assert.equal(at(3).get("a").visible, true);
  assert.equal(at(2).get("a").visible, false);
  assert.equal(at(0).size, 1);
  assert.deepEqual(at(0).get("a"), { display: "0", state: "idle", count: 14 });
  assert.equal(at(3), at(9));
  assert.equal(sceneReadings(frame, []), undefined);
});

test("a manually bound display shows the requested label, units and value at the current live sample", () => {
  const scopes = [{ step: 1, channels: [
    { frameId: "f", objectId: "a", kind: "count", points: [[1, 1], [5, 3]] },
    { frameId: "f", objectId: "b", kind: "display", points: [[1, 99]] },
  ] }];
  const at = sceneReadings(frame, bindScene(scopes, [{
    frameId: "f", sourceId: "a", sourceKind: "count", targetId: "b",
    targetKind: "display", label: "产出", unit: "件",
  }]));
  assert.equal(at(5).get("b").display, "产出 3 件");
  assert.equal(at(5).get("a").count, 3);
  assert.equal(at(4).get("b").display, "产出 1 件");
  assert.equal(at(0).has("b"), false);
});

test("Plant transforms preserve every mesh offset under a transformed parent and restore on reset", () => {
  const root = new T.Group();
  root.position.set(2, 1, 3);
  root.rotation.y = Math.PI / 2;
  const a = new T.Object3D(), b = new T.Object3D();
  a.position.set(0, 0, 1);
  b.position.set(0, 0, 2);
  a.scale.set(1, 2, 3);
  a.castShadow = true;
  root.add(a, b);
  root.updateMatrixWorld();
  const bounds = new T.Box3(new T.Vector3(3, 1, 3), new T.Vector3(4, 1, 3));
  const initial = bounds.clone();
  const apply = captureAssembly([a, b], new T.Vector3(2, 1, 3), bounds);
  const half = Math.SQRT1_2;
  const sample = { position: [4, -5, 2], initialRotation: [0, 0, half, half], rotation: [0, 0, 1, 0] };
  assert.equal(apply(sample), true);
  assert.equal(a.castShadow, false);
  const position = node => node.getWorldPosition(new T.Vector3());
  assert.ok(position(a).distanceTo(new T.Vector3(4, 2, 4)) < 1e-9);
  assert.ok(position(b).distanceTo(new T.Vector3(4, 2, 3)) < 1e-9);
  assert.ok(a.getWorldScale(new T.Vector3()).distanceTo(new T.Vector3(1, 2, 3)) < 1e-9);
  assert.ok(bounds.getCenter(new T.Vector3()).distanceTo(new T.Vector3(4, 2, 3.5)) < 1e-9);
  apply({ ...sample, visible: false });
  assert.equal(a.visible, false);
  apply(sample);
  assert.ok(position(b).distanceTo(new T.Vector3(4, 2, 3)) < 1e-9);
  assert.equal(apply(), true);
  assert.equal(a.visible && b.visible && a.castShadow && a.matrixAutoUpdate, true);
  assert.ok(position(a).distanceTo(new T.Vector3(3, 1, 3)) < 1e-9);
  assert.ok(bounds.equals(initial));
});

test("assembly and bounded state-light layer reset when a channel disappears", () => {
  const scene = new T.Scene();
  const node = new T.Object3D();
  node.position.set(1, 3, -5);
  scene.add(node);
  const graphics = addDynamicGraphics(scene, new T.Camera(), frame, new Map([["a", [node]]]),
    new Map([["a", new T.Box3(node.position.clone(), node.position.clone())]]), 20);
  const light = scene.children.find(o => o.isInstancedMesh);
  graphics.update(new Map([["a", { state: "working", position: [2, 6, 5] }]]));
  assert.equal(light.count, 1);
  assert.deepEqual(node.getWorldPosition(new T.Vector3()).toArray(), [2, 5, -6]);
  graphics.update(new Map([["a", { visible: false }]]));
  assert.equal(light.count, 0);
  assert.equal(node.visible, false);
  graphics.update();
  assert.equal(node.visible, true);
  assert.deepEqual(node.getWorldPosition(new T.Vector3()).toArray(), [1, 3, -5]);
  graphics.dispose();
  assert.deepEqual(scene.children, [node]);
});

test("mover samples take precedence over workpiece symbols and cannot leak into later stays", () => {
  for (const kind of ["worker", "transporter"]) {
    const scene = new T.Scene();
    const carrier = addWorkpieces(scene, frame, new Map(), 20);
    const mover = { kind, poses: [[0, 1, 3, 2, 0, 0, 0, 1], [1, 3, 3, 2, 0, 0, 1, 0],
      [3, 22, 29, 2, 0, 0, 0, 1]] };
    const read = indexReplay(frame, [{ step: 1, tracks: [{ id: 8, mover, points: [
      [0, 2, "f", "a"], [3, 6, "foreign", "a"], [6, 9, "f", "a"],
    ] }] }]);
    assert.equal(read(.5).pieces[0].mover.kind, kind);
    carrier.update(read(.5));
    const base = scene.children[0], mobile = scene.children.at(-1);
    assert.equal(base.count, 0);
    assert.equal(mobile.count, 1);
    const matrix = new T.Matrix4();
    mobile.getMatrixAt(0, matrix);
    assert.deepEqual(new T.Vector3().setFromMatrixPosition(matrix).toArray(), [2, 2, -3]);
    assert.ok(new T.Vector3(1, 0, 0).transformDirection(matrix).distanceTo(new T.Vector3(0, 0, -1)) < 1e-7);
    assert.equal(read(3).pieces.length, 0);
    carrier.update(read(7));
    assert.equal(base.count, 1);
    assert.equal(mobile.count, 0);
    carrier.dispose();
    assert.equal(scene.children.length, 0);
  }
});

test("SMT Flex PCB follows its conveyor, supports seek and does not change older layouts",()=>{
  const flex={id:"f",name:"SMTFlex",hasModel:true,objects:[
    {id:"a",name:"Boards",position:[1.25,-5,0]},
    {id:"b",name:"FeedBelt",type:"Conveyor",position:[1.96,-5,0]},
    {id:"c",name:"PrintPCB",position:[4,-5,0]},
  ],topology:{edges:[{from:"a",to:"b"},{from:"b",to:"c"}]}};
  const path=replay([0,5,"f","b"],[5,15,"f","c"]);
  const at=indexReplay(flex,[path]), scene=new T.Scene();
  const boards=addWorkpieces(scene,flex,new Map(),29);
  const m=new T.Matrix4();
  for(const [time,x] of [[0,1.96],[2,2.55],[4,3.14],[5,4],[2,2.55]]){
    boards.update(at(time));
    scene.children[0].getMatrixAt(0,m);
    assert.ok(Math.abs(m.elements[12]-x)<.001);
    assert.ok(Math.abs(m.elements[13]-1.01)<.001);
  }
  boards.dispose();
  assert.equal(indexReplay({...flex,name:"Other"},[path])(2).pieces[0].beltFraction,undefined);
});
