import { test } from "node:test";
import assert from "node:assert/strict";
import { dynamicText, indexChannels, valueAt } from "../src/plant-lines/dynamics.ts";
import { runSummary } from "../src/plant-lines/model.ts";

test("dynamic results also work without any material stays", () => {
  const channel = { frameId: "a", objectId: "1", kind: "display", points: [[2, 0], [4, 15]] };
  const dynamics = { step: 1, channels: [channel, { ...channel, frameId: "b" }] };
  const run = { status: "ready", seconds: 5, result: { scopes: [{ seconds: 5, outputs: [], dynamics }] } };
  const frames = ["a", "b"].map(id => ({ id, objects: [{ id: "1", name: "duplicate" }] }));
  const data = runSummary(run).dynamics;
  assert.equal(indexChannels(frames, data).length, 2);
  assert.equal(indexChannels(frames.slice(0, 1), data).length, 1);
  assert.equal(valueAt(channel, 3.999), 0);
  assert.equal(valueAt(channel, 4), 15);
  assert.equal(valueAt(channel, 1), undefined);
  assert.equal(dynamicText("display", 0), "0");
  assert.equal(dynamicText("visible", false), "隐藏");
  assert.deepEqual(runSummary({ ...run, seconds: 6 }).dynamics, []);
});

test("delta positions hold at rest and quaternion interpolation takes the short arc", () => {
  const channel = { kind: "position", points: [[0, [3, 1, 0]], [10, [7, 1, 2]]] };
  assert.deepEqual(valueAt(channel, 9), [3, 1, 0]);
  assert.deepEqual(valueAt(channel, 9.5), [5, 1, 1]);
  assert.deepEqual(valueAt(channel, 9, 2), [5, 1, 1]);
  const q = { kind: "rotation", points: [[0, [0, 0, 0, 1]], [1, [0, 0, 0, -1]]] };
  assert.deepEqual(valueAt(q, .5), [0, 0, 0, 1]);
  q.points[1][1] = [0, 0, 1, 0];
  assert.ok(Math.abs(valueAt(q, .5)[2] - Math.SQRT1_2) < 1e-8);
  assert.equal(valueAt({ kind: "state", points: [[0, "idle"], [2, "working"]] }, 1.999), "idle");
});
