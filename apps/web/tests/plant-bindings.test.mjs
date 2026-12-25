import assert from "node:assert/strict";
import { test } from "node:test";
import { bindScene, formatBinding, targetKinds } from "../src/plant-lines/bindings.ts";
import { sceneReadings } from "../src/plant-lines/dynamic-scene.ts";

const a = { frameId: "A", objectId: "foo", kind: "display", points: [[0, 0], [20, 15]] };
const b = { ...a, objectId: "bar", points: [[0, 7]] };
const data = [{ step: 2, channels: [a,b,{...a, frameId: "B"}] }];
const link = { frameId: "A", sourceId: "foo", targetId: "bar", sourceKind: "display", targetKind: "display", label: "读数", unit: "件" };

test("bindings read the original stream, not the output of another binding", () => {
  const saved = structuredClone(data);
  const [scope] = bindScene(data, [link, { ...link, sourceId: "bar", targetId: "foo" }]);
  assert.equal(scope.channels.length, 3);
  assert.equal(scope.channels.find(c => c.objectId === "bar").points, a.points);
  assert.equal(scope.channels.find(c => c.frameId === "A" && c.objectId === "foo").points, b.points);
  assert.equal(scope.channels.find(c => c.frameId === "B"), data[0].channels[2]);
  assert.deepEqual(data, saved);
  assert.equal(bindScene(data, []), data);
});

test("binding a missing source cannot substitute another object's value", () => {
  const [scope] = bindScene(data, [{ ...link, sourceId: "other" }]);
  assert.ok(!scope.channels.some(c => c.objectId === "bar"));
  assert.equal(formatBinding(link, undefined), "—");
  assert.equal(formatBinding(link, 0), "读数 0 件");
  assert.deepEqual(targetKinds("variable"), ["display"]);
  assert.deepEqual(targetKinds("position"), ["position"]);
  assert.deepEqual(targetKinds("visible"), ["visible", "display"]);
});

test("a bound 3D display follows the source across backward and forward seeks", () => {
  const sample = sceneReadings({id:"A", objects:[{id:"foo"},{id:"bar"}]}, bindScene(data,[link]));
  assert.equal(sample(21).get("bar").display,"读数 15 件");
  assert.equal(sample(1).get("bar").display,"读数 0 件");
  assert.equal(sample(21).get("foo").display,"15");
});
