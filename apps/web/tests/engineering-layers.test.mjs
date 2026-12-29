import assert from "node:assert/strict";
import { test } from "node:test";
import { recommendLayers, availableTemplates, templateLayers, planLayerChanges, planDimensions, applyLayerChanges } from "../src/pages/engineering-layers.ts";

const layer = (name, types = ["LWPOLYLINE"]) => ({ name, types, entityCount: 1 });
const draft = (name, role = "", height = "", base = "0") => ({ name, role, height, base });

test("reviewable DXF suggestions use both layer names and entity types, never assume heights", () => {
  const drawing = [layer("DT_FLOOR"), layer("A-WALL-01"), layer("结构柱", ["CIRCLE"]),
    layer("设备", ["MESH"]), layer("DT_IGNORE", ["TEXT"]), layer("标注", ["DIMENSION", "TEXT"])];
  assert.deepEqual([...recommendLayers(drawing)], [
    ["DT_FLOOR", { role: "floor" }], ["A-WALL-01", { role: "wall" }], ["结构柱", { role: "column" }],
    ["设备", { role: "equipment" }], ["DT_IGNORE", { role: "ignore" }], ["标注", { role: "ignore" }],
  ]);
});

test("unrecognized, ambiguous, conflicting, mixed and oversized layers await manual review", () => {
  const drawing = [layer("0"), layer("unknown"), layer("WALL_COLUMN"), layer("墙体_设备"),
    layer("WALL", ["TEXT"]), layer("FLOOR", ["LINE"]), layer("DIM", ["TEXT", "CIRCLE"]),
    layer("DT_IGNORE"), layer("FIREWALL"), layer("WALL_" + "A".repeat(256)), layer("COLUMN", [])];
  assert.equal(recommendLayers(drawing).size, 0);
});

test("apply only to unassigned layers, preserving manual edits and original source", () => {
  const layers = [draft("WALL"), draft("COLUMN", "equipment", "3"), draft("FLOOR")];
  const suggestions = recommendLayers(layers.map(({ name }) => layer(name)));
  const edits = planLayerChanges(layers, suggestions, new Set(["FLOOR"]));
  assert.equal(edits.size, 1);
  const next = applyLayerChanges(layers, edits);
  assert.deepEqual(next, [draft("WALL", "wall"), layers[1], layers[2]]);
  assert.equal(layers[0].role, "");
  assert.equal(next[1], layers[1]);
});

test("templates require completed DXF imports in this project, use exact layer names and preserve manual values", () => {
  const source = { id: "old", projectId: "p", format: "dxf", status: "completed", options: { units: "mm", layers: [
    { name: "墙", role: "wall", height: 4, base: -1 }, { name: "柱", role: "column", height: 3, base: 0 },
    { name: "标注", role: "ignore", height: 0, base: 0 },
  ] } };
  const job = { ...source, id: "new" };
  const jobs = [job, source, { ...source, projectId: "other" }, { ...source, status: "failed" },
    { ...source, format: "ifc" }, { ...source, options: undefined }];
  assert.deepEqual(availableTemplates(jobs, job), [source]);
  const drafts = [draft("墙"), draft("柱", "", "5"), draft("标注"), draft("墙_1")];
  const changes = planLayerChanges(drafts, templateLayers(source), new Set());
  assert.deepEqual(applyLayerChanges(drafts, changes), [draft("墙", "wall", "4", "-1"), drafts[1], draft("标注", "ignore"), drafts[3]]);
});

test("batch dimensions match the selected role, protecting edited numbers unless explicitly overwritten", () => {
  const layers = [draft("A", "wall", "3", "0"), draft("B", "wall"), draft("C", "column"), draft("D", "ignore")];
  const changes = planDimensions(layers, "wall", "4.5", "-2", new Set(["A"]));
  assert.deepEqual(applyLayerChanges(layers, changes), [layers[0], draft("B", "wall", "4.5", "-2"), layers[2], layers[3]]);
  const heightOnly = planDimensions(layers, "wall", "3.5", "", new Set());
  assert.deepEqual(applyLayerChanges(layers, heightOnly)[0], draft("A", "wall", "3.5", "0"));
  assert.equal(planDimensions(layers, "ignore", "1", "2", new Set()).size, 0);
});

test("2000-layer updates keep the source order and reach offscreen rows", () => {
  const layers = Array.from({ length: 2000 }, (_, index) => draft("WALL_" + index));
  const suggestions = recommendLayers(layers.map(({ name }) => layer(name)));
  const changed = applyLayerChanges(layers, planLayerChanges(layers, suggestions, new Set()));
  assert.equal(changed.length, 2000);
  assert.equal(changed[1999].role, "wall");
  assert.deepEqual(changed.map(({ name }) => name), layers.map(({ name }) => name));
});
