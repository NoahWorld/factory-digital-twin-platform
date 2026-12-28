import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");

// Exercise the same TS registry, React components and API validator that ship in the app.
async function loadWidgets() {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: fileURLToPath(new URL("../apps/web/src/canvas", import.meta.url)),
      loader: "tsx",
      contents: `
        import { renderToStaticMarkup } from "react-dom/server";
        import { WidgetSession, WidgetNode } from "./widgets/WidgetNode";
        export const render = (node, interactive = true, nodes = [node]) =>
          renderToStaticMarkup(<WidgetSession nodes={nodes}><WidgetNode node={node} interactive={interactive} /></WidgetSession>);
        export { componentLabels, createCanvasNode, isCanvasNodeType } from "./types";
        export { resizeCanvasNode } from "./geometry";
        export { runtimeNodeCapturesPointer } from "./runtime-projection";
        export { canvasThemePresets, applyCanvasThemeToNode } from "./themes";
        export { editableTable, importRows } from "./widgets/import-rows";
        export * from "../../../../shared/widgets/registry";
        export * from "../../../../shared/widgets/filters";
        export { factoryMath } from "./widgets/factory-math";
        export { reliabilityMath } from "../../../../shared/widgets/reliability";
        export { analysisMath } from "../../../../shared/widgets/analysis";
        export { workspaceMath } from "../../../../shared/widgets/workspace";
        export { interactionMath } from "../../../../shared/widgets/interaction";
        export { validateCanvasPatch } from "../../../api/src/canvas";
        export { renderProjectCoverSvg } from "../../../api/src/project-covers";
      `,
    },
    write: false, loader: { ".css": "empty" }, bundle: true, platform: "node", format: "cjs",
    jsx: "automatic", define: { "import.meta.env": "{}" }, logLevel: "warning",
  });
  const file = join(tmpdir(), "test-widgets-" + randomUUID() + ".cjs");
  await writeFile(file, outputFiles[0].contents, { flag: "wx" });
  try {
    return require(file);
  } finally {
    await unlink(file);
  }
}

const app = await loadWidgets();
const {
  widgetTypes, widgets, isWidgetType, isFilterType, parseWidgetProps, widgetMinimumSizes,
  componentLabels, createCanvasNode, isCanvasNodeType, resizeCanvasNode, runtimeNodeCapturesPointer,
  applyCanvasThemeToNode, canvasThemePresets, validateCanvasPatch, renderProjectCoverSvg,
  render, editableTable, importRows, matchingColumns, invalidRange, filterRows,
} = app;

function patch(node) {
  const serialized = JSON.stringify({ expectedRevision: 0, upsertNodes: [node], deleteNodeIds: [] });
  return validateCanvasPatch(JSON.parse(serialized)).upsertNodes[0];
}

const create = type => createCanvasNode(type, 12, 25, 1);
const withProps = (node, changes) => ({ ...node, props: { ...node.props, ...changes } });
const theme = canvasThemePresets["steel-orange"];
let accepted = 0;
let rejected = 0;
function accept(node, changes = {}) {
  const candidate = withProps(node, changes);
  const parsed = parseWidgetProps(candidate.type, candidate.props);
  assert.equal(parsed.ok, true, node.type + " " + parsed.message);
  assert.deepEqual(parsed.value, candidate.props);
  const stored = patch(candidate);
  assert.deepEqual(stored.props, candidate.props);
  accepted++;
  return stored;
}
function reject(node, changes) {
  const candidate = withProps(node, changes);
  const parsed = parseWidgetProps(candidate.type, candidate.props);
  assert.ok(!parsed.ok && parsed.message, node.type + " accepted invalid " + Object.keys(changes));
  assert.throws(() => patch(candidate), error => error.status === 400);
  rejected++;
}
function checkMarkup(html, label) {
  assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /NaN|Infinity|undefined|<script|<foreignObject|role="alert"/);
}

assert.ok(widgetTypes.length >= 20);
assert.equal(new Set(widgetTypes).size, widgetTypes.length);
assert.deepEqual(widgetTypes.filter(isFilterType).sort(), ["category-tabs", "date-filter", "keyword-filter", "number-filter"]);
for (const key of ["label", "description"]) {
  assert.equal(new Set(widgetTypes.map(type => widgets[type][key])).size, widgetTypes.length, key);
}
for (const bad of ["constructor", "__proto__", "unknown", 1, null]) {
  assert.equal(isWidgetType(bad), false);
  assert.equal(isFilterType(bad), false);
}

const invalid = {
  text: ["文".repeat(61)], long: ["文".repeat(401)], number: ["1e5", "NaN", "-100000001"],
  natural: ["-1", ".5"], positive: ["-0.01", "100000001"], percent: ["-1", "100.01"],
  date: ["2026-02-29", "2024-02-30", "2024-2-1"], path: ["a//b", "/a", "a/ b", "1/2/3/4/5/6/7"],
};
const nodes = widgetTypes.map(create);
for (const node of nodes) {
  const { type, props } = node;
  const { columns, sample, label, width, height, uniqueBy, maxRows = 100 } = widgets[type];
  assert.ok(isWidgetType(type) && isCanvasNodeType(type) && runtimeNodeCapturesPointer(node), type);
  assert.equal(componentLabels[type], label);
  assert.equal(node.width, width);
  assert.equal(node.height, height);
  const original = structuredClone(node);
  const twin = create(type);
  assert.notEqual(node.id, twin.id);
  assert.notEqual(props.rows, twin.props.rows);
  assert.deepEqual(props.rows, sample);
  for (const [index, row] of props.rows.entries()) {
    assert.notEqual(row, twin.props.rows[index]);
    assert.notEqual(row, sample[index]);
  }

  const stored = accept(node);
  checkMarkup(render(stored, true, nodes), label);
  const edit = render(stored, false, nodes);
  checkMarkup(edit, label);
  assert.match(edit, /\binert\b/);
  const minimum = widgetMinimumSizes[type];
  const small = resizeCanvasNode(node, "south-east", -5000, -5000, 1920, 1080);
  assert.deepEqual({ width: small.width, height: small.height }, minimum, type);
  checkMarkup(render(accept(small)), label);
  assert.throws(() => patch({ ...small, width: minimum.width - 1 }));
  assert.throws(() => patch({ ...small, height: minimum.height - 1 }));
  const themed = applyCanvasThemeToNode(node, theme);
  assert.equal(themed.props.accentColor, theme.accentColor);
  assert.deepEqual(themed.props.rows, sample);

  const escaped = accept(themed, { title: "<W&>", group: "" });
  checkMarkup(render(escaped), "&lt;W&amp;&gt;");
  const cover = renderProjectCoverSvg({ projectId: "sample", width: 1920, height: 1080, theme,
    revision: 1, updatedAt: null, nodes: [escaped] });
  assert.ok(cover.includes("&lt;W&amp;&gt;"), type);
  for (const changes of [
    { extra: true }, { title: " " }, { title: "a".repeat(49) }, { title: "Title\n" }, { group: " 分组" },
    { group: "组".repeat(33) }, { group: null }, { column: -1 }, { column: 0.5 }, { column: "1" },
    { column: isFilterType(type) ? 9 : 1 }, { accentColor: "url(test)" }, { rows: null }, { rows: [[]] },
  ]) reject(node, changes);
  for (const key of ["dataBindingRefs", "resourceRefs"]) assert.throws(() => patch({ ...node, [key]: ["external"] }));

  if (isFilterType(type)) {
    accept(node, { column: 8 });
    assert.match(render(stored), /w-empty/);
    assert.doesNotMatch(render(stored, true, nodes), /w-empty/);
  } else {
    assert.ok(sample.length && columns.length, type);
    const header = columns.map(c => c.label);
    const pasted = [header, ...sample].map(row => row.join("\t")).join("\r\n");
    assert.deepEqual(importRows(pasted, header), sample);
    assert.deepEqual(importRows(editableTable(header,sample), header), sample);
    const one = accept(small, { rows: [sample[0]] });
    checkMarkup(render(one), label);
    reject(node, { rows: [] });
    reject(node, { rows: [null] });
    reject(node, { rows: [[...sample[0], "extra"]] });
    reject(node, { rows: Array(maxRows + 1).fill(sample[0]) });
    if (uniqueBy) reject(node, { rows: [sample[0], sample[0]] });
    for (const [i, column] of columns.entries()) {
      const values = ["", null, 1, " x", "x\nx", ...invalid[column.kind]];
      if (column.options) values.push("其他值");
      for (const value of values) {
        const row = sample[0].slice();
        row[i] = value;
        reject(node, { rows: [row] });
      }
    }
  }
  assert.deepEqual(node, original, type + " mutated persisted data");
  assert.deepEqual(twin.props, props);
  console.log("PASS", type, label);
}

// Clipboard input must remain data, including delimiter escapes, quotes and formula-like cells.
const header = ["小标题", "正文"];
const csv = '\uFEFF小标题,正文\r\n"展区,一","可用""预约""入场"\r\n介绍, =A1 \n';
const parsedCsv = importRows(csv, header);
assert.deepEqual(importRows(editableTable(header,parsedCsv), header), parsedCsv);
assert.deepEqual(parsedCsv, [["展区,一", '可用"预约"入场'], ["介绍", "=A1"]]);
accept(create("fold-panels"), { rows: parsedCsv });
assert.deepEqual(importRows(" 甲 \tA,B\r乙\t第二列\r\n", header), [["甲", "A,B"], ["乙", "第二列"]]);
assert.deepEqual(importRows("标题,", header), [["标题", ""]]);
for (const text of ["", " \t ", "a,b,c", "x,y\nz", '"a,b', '"a"x,b', "z".repeat(65537)]) {
  assert.throws(() => importRows(text, header), text.slice(0, 8));
}
const escapedRows = [["<script>", "正文 <b>&"]];
checkMarkup(render(accept(create("fold-panels"), { rows: escapedRows })), "&lt;script&gt;");
const maximal = "📖".repeat(400);
const largeRows = Array.from({ length: 12 }, (_, i) => [String(i), maximal]);
accept(create("fold-panels"), { rows: largeRows.slice(0, 10) });
reject(create("fold-panels"), { rows: largeRows });
accept(create("histogram"), { rows: Array(100).fill(["-100000000"]) });
accept(create("tree-table"), { rows: [["一/二/三/四/五/六", "+.125"]] });
accept(create("task-gantt"), { rows: [["跨月", "2024-02-29", "2024-03-01", "100"]] });
reject(create("task-gantt"), { rows: [["倒序", "2024-03-01", "2024-02-29", "99"]] });

// Field selection is one-based. Zero means automatic matching, including an overlapping date span.
const filter = (type, first, last = "", column = 0) => ({ type, first, last, column });
const tasks = [
  ["Stage A", "2024-02-28", "2024-03-02", "50"], ["Stage B", "2024-02-29", "2024-02-29", "0"],
  ["Other", "2024-03-02", "2024-03-03", "80"], ["Stage C", "2024-03-04", "2024-03-06", "100"],
];
const initial = structuredClone(tasks);
const range = filter("date-filter", "2024-02-29", "2024-02-29");
const keyword = filter("keyword-filter", "  StAgE ");
const category = filter("category-tabs", "Stage A");
const number = filter("number-filter", "50", "80");
const run = (...active) => filterRows("task-gantt", tasks, active);
assert.deepEqual(matchingColumns("date-filter", 0, "task-gantt"), [1, 2]);
assert.deepEqual(matchingColumns("number-filter", 0, "task-gantt"), [3]);
assert.deepEqual(matchingColumns("category-tabs", 0, "scatter-plot"), [3]);
assert.deepEqual(matchingColumns("keyword-filter", 0, "scatter-plot"), [0, 1, 2, 3]);
assert.deepEqual(run(range), tasks.slice(0, 2));
assert.deepEqual(run({ ...range, column: 2 }), [tasks[1]]);
assert.deepEqual(run({ ...range, column: 4 }), tasks);
assert.deepEqual(run(keyword), [tasks[0], tasks[1], tasks[3]]);
assert.deepEqual(run({ ...keyword, column: 2 }), []);
assert.deepEqual(run(number), [tasks[0], tasks[2]]);
assert.deepEqual(run(filter("number-filter", "", "0")), [tasks[1]]);
assert.deepEqual(run(filter("number-filter", "100")), [tasks[3]]);
assert.deepEqual(run(category, keyword, range, number), [tasks[0]]);
assert.deepEqual(run(number, range, keyword, category), [tasks[0]]);
assert.deepEqual(run(filter("category-tabs", "Stage")), []);
for (const f of [filter("date-filter", "2024-03-01", "2024-02-28"), filter("number-filter", "10", "2")]) {
  assert.equal(invalidRange(f.type, f), true);
  assert.deepEqual(run(f), tasks);
}
assert.deepEqual(tasks, initial);

const tabs = create("category-tabs");
const scatter = create("scatter-plot");
const isolated = withProps(scatter, { group: "单独分组" });
assert.match(render(tabs, true, [tabs, isolated]), /w-empty/);
const linked = render(tabs, true, [tabs, scatter, create("date-filter")]);
assert.match(linked, /户外/);
assert.match(linked, /室内/);
const many = withProps(scatter, { rows: Array.from({ length: 31 }, (_, i) => ["A", "1", "0", "组" + i]) });
assert.match(render(tabs, true, [tabs, many]), /role="combobox"/);

for (const family of ["analysis", "workspace", "interaction", "factory", "reliability"]) {
  require("./widgets/" + family + ".cjs")(assert, widgets, app[family + "Math"]);
}
console.log("PASS", widgetTypes.length, "widgets,", accepted, "valid and", rejected,
  "invalid payloads, clipboard input, linked filters, SSR, themes and session isolation.");
