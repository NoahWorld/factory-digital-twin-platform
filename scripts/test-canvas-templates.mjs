import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const temporary = await mkdtemp(join(tmpdir(), "kingdom-canvas-templates-"));
try {
  const outfile = join(temporary, "templates.mjs");
  await build({
    stdin: {
      contents: `
        export * from "./apps/web/src/canvas/templates.ts";
        export { validateCanvasPatch } from "./apps/api/src/canvas.ts";
        export * from "./shared/builtin-images.ts";
        export { validatePipeReferences, pipeRoute } from "./shared/process-control.ts";
        export { isWidgetType } from "./shared/widgets/registry.ts";
        export { isMachineType } from "./shared/industrial/registry.ts";
      `,
      resolveDir: root,
    },
    outfile, bundle: true, platform: "node", format: "esm", logLevel: "warning",
  });
  const {
    canvasTemplates, instantiateCanvasTemplate, validateCanvasPatch, builtinImages, findBuiltinImage,
    isWidgetType, isMachineType, validatePipeReferences, pipeRoute,
  } = await import(pathToFileURL(outfile).href);
  for (const asset of builtinImages) {
    const bytes = await readFile(join(root, "apps/web/public", asset.contentPath));
    assert.equal(bytes.length, asset.byteSize);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.sha256, `${asset.id}: versioned bytes must match the registry`);
  }
  assert.equal(findBuiltinImage("builtin:unlisted-image"), undefined);
  const ids = new Set(canvasTemplates.map(template => template.id));
  assert.equal(ids.size, canvasTemplates.length, "Template IDs must be unique");
  assert.equal(new Set(canvasTemplates.map(template => template.code)).size, canvasTemplates.length, "Template codes must be unique");
  const workshopTypes = new Map([
    ["smt-shift", ["smt-loader", "solder-printer", "smt-spi", "solder-placer", "transport-buffer",
      "smt-reflow", "smt-aoi", "smt-unloader", "line-constraint", "station-wip", "plan-progress"]],
    ["quality-control", ["defect-map", "pareto-chart", "individual-control", "process-performance", "rolled-yield"]],
    ["production-schedule", ["task-gantt", "task-board", "workload-stack", "kit-coverage", "staffing-gap"]],
    ["warehouse-picking", ["bin-occupancy", "pick-route", "pallet-layer", "count-variance", "projected-stock"]],
    ["energy-cost", ["time-tariff", "peak-demand", "energy-balance", "emission-inventory", "idle-savings"]],
    ["compressed-air", ["fluid-compressor", "fluid-filter", "fluid-valve", "process-pipe", "maintenance-meter"]],
    ["incoming-inspection", ["receipt-check", "sampling-acceptance", "gauge-repeatability"]],
    ["equipment-reliability", ["fluid-pump", "vibration-spectrum", "maintenance-meter", "repair-aging", "failure-interval"]],
  ]);
  for (const id of [
    "equipment-maintenance", "equipment-support", "production-operations", "energy-safety",
    "industrial-park-operations", "warehouse-logistics", "water-treatment-operations", "data-center-infrastructure",
    ...workshopTypes.keys(),
  ]) assert.ok(ids.has(id), "Missing template: " + id);
  const allowedPreviewTypes = new Set([
    "process-pipe", "rectangle", "block-arrow", "screen-title", "datetime", "panel-frame", "card-background", "card-title", "vector-icon", "image",
    "metric-card", "radial-gauge", "progress-list", "status-grid", "ranking-list", "alarm-list", "data-table", "event-timeline",
    "line-chart", "bar-chart", "area-chart", "pie-chart", "donut-chart", "radar-chart",
  ]);
  // Compare the main panels without titles, theme, sample data or the artwork inside a frame.
  // Minor adjustments to spacing should not turn a copy into a new template.
  const layouts = new Map();
  const componentSets = new Map();
  const decoration = new Set(["rectangle", "block-arrow", "screen-title", "datetime", "card-background",
    "card-title", "vector-icon", "image"]);
  const samePanel = (a, b) => Math.abs(a.x - b.x) <= 32 && Math.abs(a.y - b.y) <= 32
    && Math.abs(a.width - b.width) <= 48 && Math.abs(a.height - b.height) <= 48;
  for (const template of canvasTemplates) {
    const nodes = instantiateCanvasTemplate(template.id, []);
    const content = nodes.filter(node => !decoration.has(node.type));
    const types = [...new Set(content.map(node => node.type))].sort().join(",");
    assert.ok(!componentSets.has(types), `${template.id} repeats the component set of ${componentSets.get(types)}`);
    componentSets.set(types, template.id);
    const panels = content.filter(node => node.width >= 200 && node.height >= 160 && node.type !== "metric-card");
    assert.ok(panels.length, `${template.id}: no main panel to compare`);
    for (const [id, other] of layouts) {
      const shared = panels.filter(panel => other.some(candidate => samePanel(panel, candidate))).length;
      assert.ok(shared / Math.max(panels.length, other.length) < 0.85,
        `${template.id} repeats the main layout of ${id} (${shared} matching panels)`);
    }
    layouts.set(template.id, panels);
    if (workshopTypes.has(template.id)) {
      for (const type of workshopTypes.get(template.id)) {
        assert.ok(nodes.some(node => node.type === type), template.id + ": missing editable " + type);
      }
      assert.ok(nodes.some(node => node.type === "card-title" && node.props.text.includes("示例数据")),
        template.id + ": sample notice must be visible on the canvas");
    }
    const patch = { expectedRevision: 0, theme: template.canvasTheme, deleteNodeIds: [], upsertNodes: nodes };
    let validated;
    try {
      validated = validateCanvasPatch(JSON.parse(JSON.stringify(patch)));
    } catch (error) {
      throw new Error(`${template.id} fails the canvas save contract: ${error.message}`, { cause: error });
    }
    assert.equal(new Set(nodes.map(node => node.id)).size, nodes.length, `${template.id}: IDs must be unique`);
    for (const node of nodes) {
      assert.ok(allowedPreviewTypes.has(node.type) || isWidgetType(node.type) || isMachineType(node.type), `${template.id}: ${node.type} requires an explicit public preview renderer`);
      assert.equal(node.dataBindingRefs.length, 0, `${template.id}: public previews cannot request business data`);
      assert.ok(node.resourceRefs.every(id => node.type === "image" && findBuiltinImage(id)), `${template.id}: only allowlisted public images are allowed`);
      assert.ok(node.x >= 0 && node.y >= 0 && node.x + node.width <= 1920 && node.y + node.height <= 1080, `${template.id}: ${node.type} exceeds the canvas`);
      if ("sample" in node.props) assert.equal(node.props.sample, true, `${template.id}: demo data must be labelled`);
    }
    assert.deepEqual(validateCanvasPatch(JSON.parse(JSON.stringify(validated))), validated, `${template.id}: save/read normalization must be stable`);
    const second = instantiateCanvasTemplate(template.id, []);
    const secondIds = new Set(second.map(node => node.id));
    if (template.id === "compressed-air") {
      for (const instance of [nodes, second]) {
        assert.ok(validatePipeReferences(instance).ok, "Each draft must reference its own equipment");
        const pipes = instance.filter(node => node.type === "process-pipe");
        assert.equal(pipes.length, 6);
        for (const { props } of pipes) {
          assert.ok(props.source.nodeId && props.target.nodeId, "Both ends must follow their nodes");
          const route = pipeRoute(props, instance);
          const moved = instance.map(node => node.id === props.source.nodeId ? { ...node, y: node.y + 12 } : node);
          assert.equal(pipeRoute(props, moved)[0].y, route[0].y + 12, "Moving equipment moves the pipe");
          assert.ok(route.every(({ x, y }) => x >= 0 && x <= 1920 && y >= 0 && y <= 1080));
        }
      }
    }
    assert.ok(nodes.every(node => !secondIds.has(node.id)), `${template.id}: creating another project must issue new node IDs`);
    console.log(`✓ ${template.code}: ${nodes.length} editable nodes pass save/read validation, public-resource isolation and canvas bounds`);
  }

  console.log(`✓ ${layouts.size} templates have distinct panel layouts and component sets.`);
  const originalModel = {
    id: "preserved-model", type: "model-3d", x: 0, y: 0, width: 600, height: 400, zIndex: 4,
    props: { backgroundColor: "#102030", animationEnabled: false, nodeTransforms: { spindle: { position: [1, 2, 3] } } },
    resourceRefs: ["existing-project-model"], dataBindingRefs: ["existing-binding"],
  };
  for (const templateId of ["equipment-support", "industrial-park-operations"]) {
    const model = instantiateCanvasTemplate(templateId, [originalModel]).find(node => node.type === "model-3d");
    assert.ok(model, `${templateId}: keep an explicitly configured model`);
    assert.deepEqual(model.props, originalModel.props);
    assert.deepEqual(model.resourceRefs, originalModel.resourceRefs);
    assert.deepEqual(model.dataBindingRefs, originalModel.dataBindingRefs);
  }
  console.log("✓ Applying a layout preserves existing model configuration and resource bindings.");
} finally {
  await rm(temporary, { recursive: true, force: true });
}
