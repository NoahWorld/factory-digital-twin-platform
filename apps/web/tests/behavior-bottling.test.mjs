import assert from "node:assert/strict";
import { test } from "node:test";
import { batchVerdict, bottlingTemplate, reviewBatch } from "../src/behavior/bottling.ts";
import { TreeRuntime, validateTree } from "../src/behavior/runtime.ts";

const counts = (投入, 在制, 出货) => ({ 投入, 在制, 出货 });

test("bottling templates are independent editable trees with separated nodes", () => {
  const tree = bottlingTemplate();
  assert.match(tree.name, /水果灌装线.*60/);
  assert.notEqual(tree.id, bottlingTemplate().id);
  assert.deepEqual(validateTree(tree, []), []);
  assert.deepEqual(tree.variables, counts(60, 2, 58));
  for (const [i, node] of tree.nodes.entries()) {
    for (const other of tree.nodes.slice(i + 1)) {
      assert.ok(Math.abs(node.x - other.x) >= 176 || Math.abs(node.y - other.y) >= 70,
        `overlap: ${node.id} and ${other.id}`);
    }
  }
});

test("opening, in-progress and completed snapshots select different log nodes", () => {
  const tree = bottlingTemplate();
  for (const [input, title, tone] of [
    [counts(0, 0, 0), "核查投料", "pending"],
    [counts(30, 0, 30), "核查投料", "pending"],
    [counts(1, 1, 0), "等余瓶出线", "pending"],
    [counts(60, 2, 58), "等余瓶出线", "pending"],
    [counts(60, 0, 60), "本批数量达标", "success"],
  ]) {
    const result = reviewBatch(tree, input);
    assert.equal(result.title, title);
    assert.equal(result.tone, tone);
  }
  assert.deepEqual(tree.variables, counts(60, 2, 58));
});

test("full shipment with WIP, short shipment after draining, and overshoots all require review", () => {
  const tree = bottlingTemplate();
  for (const input of [counts(60, 1, 60), counts(60, 0, 59), counts(59, 0, 60),
    counts(61, 0, 60), counts(61, 2, 59), counts(60, 61, 0), counts(60, 0, 61)]) {
    const result = reviewBatch(tree, input);
    assert.equal(result.title, "核查数量差异");
    assert.equal(result.tone, "warning");
  }
});

test("custom targets control both conditions and the log, continuous production has no batch", () => {
  for (const target of [1, 24, 128]) {
    const tree = bottlingTemplate(target);
    assert.ok(tree.variables.出货 >= 0);
    const result = reviewBatch(tree, counts(target, 0, target));
    assert.equal(result.tone, "success");
    assert.equal(result.detail, `已出货 ${target} 瓶，无在制`);
    assert.notEqual(reviewBatch(tree, counts(60, 0, 60)).tone, "success");
  }
  for (const target of [-1, 0, 1.5, NaN, Infinity, 2 ** 53]) {
    assert.throws(() => bottlingTemplate(target), /正整数/);
  }
});

test("an invalid or missing count cannot silently use the manual sample", () => {
  const tree = bottlingTemplate();
  for (const bad of [-1, 0.5, NaN, undefined, "60", 2 ** 53]) {
    assert.throws(() => reviewBatch(tree, counts(60, bad, 60)), /非负整数/);
  }
});

test("edited conditions and the final executed log drive both the editor and the batch result", () => {
  const tree = bottlingTemplate();
  tree.nodes.find(node => node.id === "output").value = 59;
  const done = tree.nodes.find(node => node.id === "done");
  done.name = "自定义结论";
  done.message = "按更新后的条件通过";
  const input = counts(60, 0, 59);
  const run = new TreeRuntime(tree, [], input);
  assert.equal(batchVerdict(tree, run), undefined);
  while (run.status === "running") run.step();
  const expected = { title: done.name, detail: done.message, tone: "success" };
  assert.deepEqual(batchVerdict(tree, run), expected);
  assert.deepEqual(reviewBatch(tree, input), expected);
});
