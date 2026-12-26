import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { writeFile, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const resolveDir = fileURLToPath(new URL("../apps/web/src/canvas/widgets", import.meta.url));
const entry = `
  import { visualViews } from "./Visuals";
  import { visuals, visualSymbols } from "../../../../../shared/widgets/visuals";
  import { renderToStaticMarkup } from "react-dom/server";
  export { visualViews, visuals, visualSymbols };
  export * from "./VisualGauges";
  export * from "./VisualStatistics";
  export * from "./VisualRelations";
  export * from "./VisualReadouts";
  export * from "./VisualComparisons";
  export function render(type, rows, width, height, interactive) {
    const View = visualViews[type];
    return renderToStaticMarkup(<View {...{ rows, interactive, width, height, accent:"#48bffc" }} />);
  }
`;
const { outputFiles } = await build({
  stdin: { resolveDir, contents: entry, loader: "tsx" },
  bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", loader: { ".css": "empty" },
});
const file = join(tmpdir(), "visual-test-" + randomUUID() + ".cjs");
await writeFile(file, outputFiles[0].contents, { flag: "wx" });
let api;
try { api = web(file); } finally { await unlink(file); }

const types = Object.keys(api.visuals).sort();
assert.equal(types.length, 39);
assert.equal(types.filter(t => api.visuals[t].category === "专业图表").length, 24);
assert.deepEqual(types, Object.keys(api.visualViews).sort());
assert.deepEqual(types, Object.keys(api.visualSymbols).sort());
assert.equal(new Set(Object.values(api.visualSymbols)).size, 39);
const images = new Set();
let renders = 0;
for (const type of types) {
  const { sample, columns, maxRows, width, height } = api.visuals[type];
  assert.ok(maxRows <= 32 && sample.length <= maxRows);
  assert.ok(sample.every(r => r.length === columns.length));
  const zero = sample.map(r => r.map((v, i) => columns[i].options || ["text", "date", "path"].includes(columns[i].kind) ? v : "0"));
  const stress = Array.from({ length: maxRows }, (_, i) => columns.map(c => c.options?.[i % c.options.length] ??
    (c.kind === "date" ? (i % 2 ? "1000-01-01" : "9999-12-31") : c.kind === "text" ? "<sample>" + i :
      c.kind === "path" ? "A/B/C/D/E/" + i : c.kind === "percent" ? String(i) :
        c.kind === "number" ? i % 2 ? "-100000000" : "100000000" : i % 2 ? "1" : "100000000")));
  const html = api.render(type, sample, width - 30, height - 60, true);
  assert.ok(!html.includes("w-empty"), type);
  images.add(html);
  for (const rows of [sample, [sample[0]], zero, stress]) {
    const previous = structuredClone(rows);
    for (const [w, h] of [[306, 166], [width - 30, height - 60], [1520, 195], [322, 800]]) {
      const output = api.render(type, rows, w, h, false);
      assert.doesNotMatch(output, /NaN|Infinity|undefined|<sample>|<script|<foreignObject|\b(?:width|height|r)="-[0-9]/, type);
      assert.deepEqual(rows, previous);
      renders++;
    }
  }
}
assert.equal(images.size, 39);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + " vs " + b);
assert.deepEqual(api.paretoSeries([["x", "2"], ["y", "6"], ["x", "2"]]), [
  { name: "y", value: 6, share: .6 }, { name: "x", value: 4, share: 1 },
]);
near(api.limits([2, 2, 2]).high, 2);
near(api.limits([1, 3, 5]).low, 3 - 6 / 1.128);
near(api.agreement([3, 4, 5], [2, 3, 4]).high, 1);
const fit = api.fit([1, 2, 3], [5, 7, 9]);
near(fit.slope, 2); near(fit.intercept, 3); near(fit.r2, 1);
assert.equal(api.fit([1, 1], [3, 4]), null);
near(api.lorenz([0, 0, 0, 1]).gini, .75);
near(api.lorenz([2, 2, 2, 2]).gini, 0);
assert.deepEqual(api.cdf([3, 1, 1, 2]), [{ v: 1, p: .5 }, { v: 2, p: .75 }, { v: 3, p: 1 }]);
assert.deepEqual(api.allocate([1, 1, 1]), [34, 33, 33]);
assert.deepEqual(api.allocate([0, 0, 0]), [0, 0, 0]);
assert.equal(api.duration(360061), "100:01:01");
const ean = api.ean12("400638133393");
assert.equal(ean.code, "4006381333931");
assert.equal(ean.bits.length, 95);
assert.equal(ean.bits.slice(3, 17), "00011010100111");
assert.equal(api.ean12("A40063813339"), null);
const tree = api.tree([["A/B", "10"], ["A/B", "3"], ["A", "2"], ["A/C", "5"], ["D", "60"]]);
assert.equal(tree.depth, 2); assert.equal(tree.root.total, 80);
assert.equal(tree.root.children[0].total, 20);
const boxes = api.partition(tree.root.children, 80, { x: 0, y: 0, w: 80, h: 100 });
for (const { node, box } of boxes) near(box.w * box.h, node.total * 100);
assert.deepEqual(api.links([["a", "b", "4"], ["b", "a", "2"]], false), [{ a: "a", b: "b", amount: 6 }]);
assert.equal(api.links([["a", "b", "4"], ["b", "a", "2"]], true).length, 2);
assert.deepEqual(api.byPeriod([["1", "A", "6"], ["2", "B", "7"]]).values, [[6, null], [null, 7]]);
console.log("PASS 39 visual widgets, " + renders + " renders, SVG bounds and statistics, allocation, EAN, tree, and graph checks.");
