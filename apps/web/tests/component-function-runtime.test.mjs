import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { outputFiles } = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL("../src", import.meta.url)),
    contents: `export * from "./canvas/useComponentFunctions";
      export * from "./canvas/component-function-runtime";
      export { createCanvasNode, componentLabels } from "./canvas/types";
      export { projectDataset } from "./datasets/projection";`,
  },
  platform: "browser", bundle: true, format: "esm", write: false,
  define: { "import.meta.env": "{}", "process.env.NODE_ENV": '"production"' },
});
const { createCanvasNode, componentLabels, compileNodeFunction, functionComponent, functionPropPaths, projectDataset, pollFunctionSources, createFunctionSession } =
  await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

function node(type, code, sourceId) {
  return { ...createCanvasNode(type, 40, 50, 1), componentFunction: sourceId ? { code, sourceId } : { code } };
}
const sample = (data, sourceType = "rest_polling") => ({
  sample: { data, sourceType, collectedAt: new Date().toISOString(), intervalSeconds: 2, sourceTimestamp: null },
});

test("each registered canvas component accepts the same init contract without mutating its document", () => {
  for (const type of Object.keys(componentLabels)) {
    const n = node(type, "if (event.type === 'init' && data === null) { component.x += 80; component.visible = false; }");
    const copy = structuredClone(n);
    const view = createFunctionSession(n)();
    assert.equal(view.error, undefined, type);
    assert.equal(view.visible, false, type);
    assert.equal(view.node.x, 120, type);
    assert.deepEqual(n, copy, type);
  }
});

test("the inspector exposes actual writable paths without script or connection settings", () => {
  const loader = node("smt-loader", "if (data) component.props.values.value = data.remaining;", "project-source");
  const props = functionPropPaths(loader);
  assert.ok(props.includes("props.values.value"));
  assert.ok(props.includes("props.values.takt"));
  assert.ok(!props.includes("props.values"));
  assert.equal(functionComponent(loader).props.values.value, 26);
  assert.equal(createFunctionSession(loader)(sample({remaining:0})).node.props.values.value, 0);
  assert.equal(loader.props.values.value, 26);
  const chart = node("bar-chart", "component.visible = true;");
  assert.ok(functionPropPaths(chart).includes("props.values[0]"));
  const board = node("dashboard-embed", "component.visible = true;", "project-source");
  board.props.target = "https://example.test/private";
  assert.doesNotMatch(JSON.stringify(functionComponent(board)), /project-source|componentFunction|example\.test/);
  assert.ok(!functionPropPaths(board).includes("props.target"));
});

test("calls are scoped to one component, reset to init on each frame, and recover from errors", () => {
  const n = node("plain-text", `
    if (event.type === "init") { component.props.text = "等待"; component.props.textColor = "#008800"; return; }
    component.props.text = event.source + " " + data.t;
    if (data.t > 80) { component.props.textColor = "#ff0000"; component.x += 20; }
    component.visible = data.t > 0;
  `, "demo");
  const before = structuredClone(n);
  const run = createFunctionSession(n);
  assert.equal(run().node.props.text, "等待");
  const a = sample({ t: 85 });
  assert.equal(run(a).node.props.text, "rest_polling 85");
  assert.equal(run(a).node.props.textColor, "#ff0000");
  assert.equal(run(sample({ t: 81 })).node.x, 60);
  assert.equal(run(sample({ t: 0 })).visible, false);
  assert.match(run(sample({})).error, /组件函数/);
  assert.match(run({error:"失联"}).error, /失联/);
  const normal = run(sample({ t: 65 }, "websocket"));
  assert.equal(normal.node.props.text, "websocket 65");
  assert.equal(normal.node.props.textColor, "#008800");
  assert.equal(normal.node.x, 40);
  assert.equal(normal.visible, true);
  assert.deepEqual(n, before);
});

test("incoming table fields and IoT values reach the function after normal binding projection", () => {
  const chart = node("bar-chart", `
    if (event.type === "data") {
      component.props.title = event.source + " " + data.rows[0].line;
      component.props.values[1] = data.rows[1].count * 2;
    }`);
  const table = { fields: [{key:"line",type:"string"},{key:"count",type:"number"}], rows:[["A",2],["B",3]], totalRows:2 };
  const projected = projectDataset(chart, {category:"line",value:"count"}, table);
  const output = createFunctionSession(chart)(undefined, { ...projected, sample:table });
  assert.equal(output.node.props.title, "dataset A");
  assert.deepEqual(output.node.props.categories, ["A","B"]);
  assert.deepEqual(output.node.props.values, [2,6]);
  assert.deepEqual(projected.node.props.values, [2,3]);
  const text = node("plain-text", "if(data) component.props.text = event.source + ' ' + data.value;");
  const point = { value:0, timestamp:1, quality:"good" };
  const session = createFunctionSession(text);
  assert.equal(session(undefined, undefined, {node:text,sample:point}).node.props.text, "iot 0");
  assert.notEqual(session(undefined, undefined, {node:text,unavailable:"过期",sample:point}).node.props.text, "iot 0");
});

test("functions never write links, unsupported fields, malformed chart arrays or invalid geometry", () => {
  for (const [type, code] of [
    ["text-link", "component.props.href = 'https://example.invalid';"],
    ["dashboard-embed", "component.props.target = 'https://example.invalid';"],
    ["plain-text", "component.props.textColor = 'not a color';"],
    ["plain-text", "component.x = 99999;"],
    ["bar-chart", "component.props.values = [1];"],
    ["circle", "component.width += 1;"],
    ["plain-text", "component.visible = 4;"],
    ["solder-printer", "component.props.values.speed = -99999;"],
  ]) {
    const n = node(type, code);
    assert.throws(() => compileNodeFunction(n, code)(null, {type:"init"}), undefined, code);
    assert.match(createFunctionSession(n)().error, /组件函数/);
  }
});

test("duplicate subscriptions share a poll; late results are dropped after unmount", async () => {
  const original = globalThis.window;
  const queue = new Map();
  let token = 0;
  globalThis.window = { setTimeout(fn) { queue.set(++token, fn); return token; }, clearTimeout(id) { queue.delete(id); } };
  try {
    const pending = Promise.withResolvers();
    const seen = [], delivered = [];
    const cancel = pollFunctionSources(["a", "a", "b"], (id, signal) => {
      seen.push({ id, signal });
      return id === "a" ? Promise.resolve(sample({a:1}).sample) : pending.promise;
    }, id => delivered.push(id));
    assert.equal(queue.size, 2);
    for (const [id, fn] of [...queue]) { queue.delete(id); fn(); }
    await Promise.resolve();
    assert.deepEqual(seen.map(s => s.id), ["a","b"]);
    assert.equal(queue.size, 1);
    cancel();
    assert.ok(seen.every(s => s.signal.aborted));
    pending.resolve(sample({b:1}).sample);
    await Promise.resolve();
    assert.deepEqual(delivered, ["a"]);
    assert.equal(queue.size, 0);
  } finally {
    if (original === undefined) delete globalThis.window;
    else globalThis.window = original;
  }
});
