import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { nodeKinds, TreeRuntime, validateTree } from "../src/behavior/runtime.ts";

// Resolve Vite's extensionless imports and import.meta.env entirely in memory.
const web = createRequire(new URL("../package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../src/behavior/editor.ts", import.meta.url))],
  bundle: true, write: false, format: "esm", define: { "import.meta.env.VITE_API_BASE_URL": '""' },
});
const { groups, template, newNode, connect, describe, pointKey, pointLabel, inputsFor } =
  await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

function simulate(doc, inputs, library = []) {
  assert.deepEqual(validateTree(doc, library), []);
  const run = new TreeRuntime(doc, library, inputs);
  while (run.status === "running") run.step();
  return run;
}

test("feed template waits for both tasks, skips production with no stock and creates independent drafts", () => {
  const feed = template();
  const second = template("feed");
  assert.notEqual(feed.id, second.id);
  assert.ok(feed.nodes.every(n => !second.nodes.some(other => other.id === n.id)));
  const completed = simulate(feed);
  assert.equal(completed.status, "success");
  assert.equal(completed.time, 12);
  assert.equal(completed.variables.完成数, 1);
  const failed = simulate(feed, { 库存: 0 });
  assert.equal(failed.status, "failure");
  assert.equal(failed.time, 0);
  assert.equal(failed.variables.完成数, 0);
  assert.deepEqual(feed.variables, second.variables);
});

test("quality template routes the threshold to acceptance and lower values to manual review", () => {
  const quality = template("quality");
  const accepted = simulate(quality, { 合格率: 95 });
  const review = simulate(quality, { 合格率: 94.9 });
  for (const run of [accepted, review]) assert.equal(run.status, "success");
  assert.equal(accepted.variables.通过批次, 1);
  assert.equal(review.variables.通过批次, 0);
  const log = quality.nodes.find(n => n.kind === "log");
  assert.equal(accepted.states[log.id], undefined);
  assert.ok(review.logs.some(line => line.message === log.message && line.nodeId === log.id));
});

test("palette covers all non-root nodes once and wires a partial draft without mutating previous revisions", () => {
  const kinds = groups.flatMap(group => group.kinds);
  assert.deepEqual(kinds.sort(), nodeKinds.filter(k => k !== "root").sort());
  const draft = template("empty");
  assert.equal(draft.nodes.length, 1);
  assert.ok(validateTree(draft).length);
  draft.variables = { 计数: 0 };
  const root = draft.nodes[0];
  const [seq, guard, add, wait] = ["sequence", "guard", "add", "wait"].map((k, i) => newNode(k, i * 80, 5, draft));
  draft.nodes.push(seq, guard, add, wait);
  let doc = connect(draft, seq.id, add.id);
  assert.deepEqual(seq.children, []);
  doc = connect(doc, seq.id, guard.id);
  doc = connect(doc, guard.id, wait.id);
  doc = connect(doc, root.id, seq.id);
  assert.equal(describe(guard, []), "计数 >= 1");
  assert.deepEqual(doc.nodes.find(n => n.id === seq.id).children, [add.id, guard.id]);
  const run = simulate(doc);
  assert.equal(run.status, "success");
  assert.equal(run.variables.计数, 1);
  assert.equal(run.time, 1);
});

test("wiring rejects cycles, a second parent, duplicates, terminal outputs, full ports and invalid endpoints", () => {
  const doc = template("empty");
  const [a, b, c, leaf] = ["sequence", "parallel", "invert", "success"].map(k => newNode(k, 0, 0, doc));
  const root = doc.nodes[0];
  doc.nodes.push(a, b, c, leaf);
  const partial = connect(connect(doc, a.id, b.id), b.id, c.id);
  const before = structuredClone(partial);
  for (const [from, to] of [[b,a],[a,a],[root,b],[a,b],[a,root],[leaf,a],[a,{id:"missing"}]]) {
    assert.throws(() => connect(partial, from.id, to.id));
  }
  assert.deepEqual(partial, before);
  const complete = connect(connect(partial, c.id, leaf.id), root.id, a.id);
  const extra = newNode("wait", 0, 0, complete);
  complete.nodes.push(extra);
  for (const node of [root, c]) assert.throws(() => connect(complete, node.id, extra.id));
});

const now = Date.parse("2026-12-25T10:11:12.000Z");
const timestamp = (offset = 0) => new Date(now + offset).toISOString();
const point = { frameId: "车间A", objectId: "设备01", kind: "count" };
const binding = { projectId: "产线 A", versionId: "2", point: pointKey(point) };
const snapshot = (value, quality = "good", at = timestamp()) =>
  ({ source: "monitor", at, points: [{ ...point, value, quality }] });
const bound = () => ({ ...template("feed"), bindings: { 库存: binding } });

// Never access the network. Use a fresh clock and request log per test.
function monitor(t, reply, clock = () => now) {
  const calls = [];
  const { signal } = new AbortController();
  t.mock.method(Date, "now", clock);
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input, "http://local.invalid");
    assert.equal(init.method ?? "GET", "GET");
    assert.equal(init.body, undefined);
    assert.equal(init.cache, "no-store");
    assert.equal(init.signal, signal);
    assert.equal(url.searchParams.get("source"), "monitor");
    const project = decodeURIComponent(url.pathname.split("/")[4]);
    const version = url.searchParams.get("version");
    assert.equal(url.pathname, "/api/v1/plant-projects/" + encodeURIComponent(project) + "/monitor/samples");
    calls.push([project, version]);
    return Response.json({ samples: reply(project, version) });
  });
  return { calls, signal };
}

test("no bindings use only local defaults, demo values cannot fill live inputs, and zero is a valid reading", async t => {
  const demo = { ...snapshot(99), source: "demo" };
  let samples = [demo];
  const { calls, signal } = monitor(t, () => samples);
  const doc = bound();
  const local = template("feed");
  assert.deepEqual(Object.keys(await inputsFor(local, [doc], signal)), []);
  assert.equal(calls.length, 0);
  await assert.rejects(inputsFor(doc, [], signal), /现场快照/);
  samples = [demo, snapshot(0)];
  const values = await inputsFor(doc, [], signal);
  assert.equal(values.库存, 0);
  assert.equal(simulate(doc, values).status, "failure");
  assert.equal(doc.variables.库存, 16);
  samples = [snapshot(2)];
  assert.equal(simulate(doc, await inputsFor(doc, [], signal)).status, "success");
  assert.deepEqual(calls, Array(3).fill([binding.projectId, binding.versionId]));
});

test("a snapshot must be recent at startup, with a ten-second inclusive tolerance", async t => {
  let at;
  const { signal } = monitor(t, () => [snapshot(9, "good", at)]);
  const doc = bound();
  at = timestamp(-10000);
  assert.equal((await inputsFor(doc, [], signal)).库存, 9);
  for (at of [timestamp(-10001), timestamp(10001), "invalid"]) {
    await assert.rejects(inputsFor(doc, [], signal), /时间异常|未更新/);
  }
});

test("only numeric, good readings for the selected frame, object and channel can override defaults", async t => {
  let sample;
  const { signal } = monitor(t, () => [sample]);
  const doc = bound();
  assert.equal(pointLabel(binding.point), "车间A / 设备01 / count");
  for (sample of [snapshot(1, "bad"), snapshot(1, "uncertain"), snapshot("1"), snapshot(false), snapshot(null),
    { ...snapshot(1), points: ["frameId", "objectId", "kind"].map(key => ({ ...point, [key]: "other", value: 10 })) }]) {
    await assert.rejects(inputsFor(doc, [], signal), /缺失|质量异常/);
  }
  sample = { ...snapshot(1), points: [{ ...point, value: 7 }] };
  assert.equal((await inputsFor(doc, [], signal)).库存, 7);
});

function parentOf(child) {
  const doc = template("empty");
  const subtree = { ...newNode("subtree", 100, 0, doc), treeId: child.id };
  doc.nodes.push(subtree);
  return connect(doc, doc.nodes[0].id, subtree.id);
}

test("nested subtrees share a single snapshot per project/version and write only to this run's blackboard", async t => {
  const { calls, signal } = monitor(t, (_, version) => [snapshot(Number(version))]);
  const child = bound();
  child.bindings.完成数 = { ...binding, versionId: "1" };
  const middle = parentOf(child);
  const doc = parentOf(middle);
  doc.variables = { 库存: 3, 备用: 0 };
  doc.bindings = { 库存: { ...binding }, 备用: binding };
  const library = [middle, child];
  const inputs = await inputsFor(doc, library, signal);
  assert.deepEqual({ ...inputs }, { 库存: 2, 备用: 2, 完成数: 1 });
  const run = simulate(doc, inputs, library);
  assert.equal(run.variables.完成数, 2);
  assert.equal(inputs.完成数, 1);
  assert.equal(child.variables.完成数, 0);
  assert.deepEqual(calls.sort(), [[binding.projectId, "1"], [binding.projectId, "2"]]);
});

test("conflicting bindings for the same shared variable cannot silently override one another", async t => {
  const { signal } = monitor(t, () => [snapshot(1)]);
  const child = bound();
  const doc = parentOf(child);
  doc.variables = { 库存: 3 };
  doc.bindings = { 库存: { ...binding, projectId: "其他项目" } };
  await assert.rejects(inputsFor(doc, [child], signal), /绑定冲突/);
});

test("a slow second project cannot cause startup with an expired first reading", async t => {
  const doc = bound();
  doc.bindings.完成数 = { ...binding, projectId: "产线 B" };
  let elapsed = 0;
  const { calls, signal } = monitor(t, project => {
    if (project === "产线 B") elapsed = 10001;
    return [snapshot(8, "good", timestamp(elapsed))];
  }, () => now + elapsed);
  await assert.rejects(inputsFor(doc, [], signal), /时间异常|未更新/);
  assert.equal(calls.length, 2);
});

test("device job duration comes from the bound SPP version, never from numeric coercion of a distribution",async t=>{
  const project={id:"sample",name:"车间",version:3,status:"ready",frames:[
    {id:"F",name:"装配",objects:[{id:"S",name:"Station",label:"加工机",parameters:[
      {key:"ProcTime",unit:"s",value:"30"}, {key:"SetupTime",unit:"s",value:"分布 Lognorm"}
    ]}]}
  ]};
  const ctrl=new AbortController();
  t.mock.method(globalThis,"fetch",async (url,init)=>{
    assert.equal(init.method??"GET","GET");
    assert.equal(url,"/api/v1/plant-projects/sample?version=3");
    return Response.json({project});
  });
  const doc=template();
  doc.bindings={加工时长:{projectId:"sample",versionId:"3",point:'parameter:["F","S","ProcTime"]'}};
  assert.equal(simulate(doc,await inputsFor(doc,[],ctrl.signal)).time,30);
  doc.bindings.加工时长.point='parameter:["F","S","SetupTime"]';
  await assert.rejects(inputsFor(doc,[],ctrl.signal),/缺失/);
  project.version=4;
  await assert.rejects(inputsFor(doc,[],ctrl.signal),/版本不可用/);
});
