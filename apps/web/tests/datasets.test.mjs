import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { outputFiles } = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL("../src", import.meta.url)),
    contents: `export * from "./datasets/discovery";
      export * from "./datasets/projection";
      export {createCanvasNode} from "./canvas/types";`,
  },
  platform: "browser", bundle: true, format: "esm", write: false,
});
const { discoverArrays, inferFields, validPath, usageByDataset, datasetBinding, projectDataset, createCanvasNode } =
  await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

const fields = [
  { key: "station", label: "工位", type: "string" },
  { key: "count", label: "产量", type: "number" },
  { key: "active", label: "运行", type: "boolean" },
];
const rows = [["印刷", 0, true], ["贴片", 31, false], ["检测", 25, null]];
const result = { fields, rows, totalRows: 3 };
function bound(type) {
  const node = createCanvasNode(type, 0, 0, 1);
  node.dataBindingRefs = [type === "data-table" ? "dataset:jobs" : "dataset:jobs:station:count"];
  return node;
}
const render = (node, data = result) => projectDataset(node, datasetBinding(node), data);

test("discover nested arrays and quoted properties, prefer a non-null type, never retain probe samples", () => {
  const arrays = discoverArrays([
    { path: '$["产线"][0].stats.count', valueType: "null" },
    { path: '$["产线"][1].stats.count', valueType: "number", sample: 123456 },
    { path: '$["产线"][0].meta.count', valueType: "number" },
    { path: '$["产线"][0]["设备[1]"]', valueType: "string" },
    { path: "$.items[0].values[0].flag", valueType: "boolean" },
  ]);
  assert.deepEqual(arrays.map(a => a.path), ['$["产线"]', "$.items", "$.items[0].values"]);
  const columns = inferFields(arrays[0], [{ key: "stable", path: "$.stats.count" }]);
  assert.deepEqual(columns.map(c => c.label), ["count", "count_2", "设备[1]"]);
  assert.equal(columns[0].key, "stable");
  assert.equal(columns[0].type, "number");
  assert(!JSON.stringify(columns).includes("123456"));
});

test("WebSocket example arrays can drive a chart from successive joint samples", () => {
  const [array] = discoverArrays([
    {path: '$["timestamp"]', valueType: "string"},
    {path: '$["items"][0]["joint"]', valueType: "string", sample: "底座"},
    {path: '$["items"][0]["angleDeg"]', valueType: "number", sample: 12},
  ]);
  assert.equal(array.path, "$.items");
  const columns = inferFields(array);
  assert.deepEqual(columns.map(c => c.path), ["$.joint", "$.angleDeg"]);
  const node = createCanvasNode("bar-chart", 0, 0, 1);
  node.dataBindingRefs = ["dataset:socket:" + columns[0].key + ":" + columns[1].key];
  for (const angle of [12, -15]) {
    const props = render(node, { fields: columns, rows: [["底座", angle], ["肩部", 45]], totalRows: 2 }).node.props;
    assert.deepEqual(props.categories, ["底座", "肩部"]);
    assert.deepEqual(props.values, [angle, 45]);
  }
});

test("root scalar arrays, field budget and unsupported path syntax", () => {
  assert.deepEqual(discoverArrays([{ path: "$[0]", valueType: "boolean" }])[0].columns[0],
    { path: "$", type: "boolean", label: "值" });
  assert.equal(inferFields(discoverArrays(Array.from({ length: 10 }, (_, i) => ({
    path: "$[0].value" + i, valueType: "number",
  })))[0]).length, 8);
  for (const value of ["", "items", "$.items[*]", "$..field", "$.[]", "$." + "x".repeat(239)]) assert(!validPath(value));
});

test("one dataset drives the table and all six chart types without modifying canvas nodes", () => {
  const nodes = ["line-chart", "bar-chart", "area-chart", "pie-chart", "donut-chart", "radar-chart", "data-table"].map(bound);
  const saved = JSON.stringify(nodes);
  assert.deepEqual([...usageByDataset(nodes)], [["jobs", 7]]);
  for (const node of nodes.slice(0, 6)) {
    const props = render(node).node.props;
    assert.deepEqual(props.values, [0, 31, 25]);
    assert.deepEqual(props.categories, ["印刷", "贴片", "检测"]);
  }
  const table = render(nodes.at(-1)).node.props;
  assert.deepEqual(table.rows, [["印刷", "0", "是"], ["贴片", "31", "否"], ["检测", "25", "—"]]);
  assert.equal(table.sample, false);
  assert.deepEqual(table.columns, ["工位", "产量", "运行"]);
  assert.equal(JSON.stringify(nodes), saved);
});

test("reordered, renamed columns use stable keys; missing, invalid and empty data show no fake chart", () => {
  const node = bound("bar-chart");
  const reordered = { ...result, fields: [fields[1], { ...fields[0], label: "设备" }], rows: rows.map(([x,y])=>[y,x]) };
  assert.deepEqual(render(node, reordered).node.props.values, [0,31,25]);
  for (const incoming of [
    { ...result, rows: [] },
    { ...result, fields: fields.slice(1) },
    { ...result, rows: [["印刷", null], ["贴片", 7]] },
    { ...result, rows: [["", 42], ["贴片", 7]] },
  ]) {
    assert(render(node, incoming).message);
    assert.equal(render(node, incoming).node, undefined);
  }
  assert(render(bound("pie-chart"), { ...result, rows: [["A",0],["B",0]] }).message);
  assert(render(bound("radar-chart"), { ...result, rows: rows.slice(0,2) }).message);
});

test("large tables report that only the first twenty rows are displayed", () => {
  const sample = { ...result, totalRows: 85, rows: Array(32).fill(rows[0]) };
  const output = render(bound("data-table"), sample);
  assert.equal(output.node.props.rows.length, 20);
  assert.match(output.note, /85.*20/);
  assert.match(render(bound("bar-chart"),sample).note, /85.*32/);
});
