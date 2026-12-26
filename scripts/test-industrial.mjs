import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const temporary = await mkdtemp(join(tmpdir(), "industrial-devices-"));
const require = createRequire(import.meta.url);
try {
  const outfile = join(temporary, "machines.cjs");
  await build({
    stdin: {
      contents: `
        import { createElement } from 'react';
        import { renderToStaticMarkup } from 'react-dom/server';
        import { MachineNode } from './industrial/MachineNode';
        export const render = node => renderToStaticMarkup(createElement(MachineNode,{node}));
        export { componentPaletteGroups } from './ComponentPalette';
        export * from './types';
        export * from './themes';
        export * from './geometry';
        export * from './iot-runtime';
        export * from '../../../../shared/industrial/registry';
        export * from '../../../../shared/iot-embed';
        export { validateCanvasPatch } from '../../../api/src/canvas';
        export { renderProjectCoverSvg } from '../../../api/src/project-covers';
      `,
      resolveDir: fileURLToPath(new URL("../apps/web/src/canvas", import.meta.url)),
    },
    outfile, bundle: true, platform: "node", format: "cjs", jsx: "automatic",
    define: { "import.meta.env": "{}" }, logLevel: "warning",
  });
  const { render, machineTypes, machines, createCanvasNode, parseMachineProps, isCanvasNodeType, validateCanvasPatch,
    buildIotPointManifest, projectIotRuntimeNode, receiveIotMessage, initialIotRuntimeState, applyCanvasThemeToNode, canvasThemePresets,
    resizeCanvasNode, renderProjectCoverSvg, machineMinimumSizes } = require(outfile);
  const patch = node => validateCanvasPatch(JSON.parse(JSON.stringify({
    expectedRevision: 0, upsertNodes: [node], deleteNodeIds: [],
  }))).upsertNodes[0];
  const { componentPaletteGroups, componentLabels, defaultsToGraphic } = require(outfile);
  const catalog = componentPaletteGroups.flatMap(group => group.items.map(item => ({
    id: item.type, name: componentLabels[item.type], group: group.label,
    kind: group.id === "model" ? "3D 入口" : group.id === "decoration" ? "界面点缀" : "功能组件",
    description: item.description,
  })));
  assert.deepEqual(catalog.map(row => row.id).sort(), Object.keys(componentLabels).sort(),
    "Palette entries must have unique IDs and cover the component registry");
  for (const row of catalog) {
    assert.ok(row.name && row.description && isCanvasNodeType(row.id), row.id);
    assert.equal(createCanvasNode(row.id, 0, 0, 1).type, row.id);
  }
  const twoD = catalog.filter(row => row.kind !== "3D 入口");
  const functional = twoD.filter(row => row.kind === "功能组件");
  const graphics = machineTypes.filter(defaultsToGraphic);
  console.log("Palette totals:", catalog.length, "entries,", twoD.length, "2D incl. decorations,", functional.length,
    "functional candidates,", graphics.length, "industrial graphics.");
  if (process.argv.includes("--catalog")) {
    const rows = [
      "# 2D 组件库盘点",
      "",
      "运行 `pnpm test:industrial --catalog` 可按当前组件库重建清单。每个类型 ID 只计一次。图标、显示模式、参数、配色和重复实例不单独计数。",
      "",
      "组件库共 " + catalog.length + " 个入口。去掉 3D 入口后为 " + twoD.length + " 种，其中界面点缀 " +
        (twoD.length - functional.length) + " 种。按全部 2D 类型计算，距 300 种还差 " + Math.max(0, 300 - twoD.length) +
        " 种。按不含点缀的口径，功能候选 " + functional.length + " 种，还差 " + Math.max(0, 300 - functional.length) + " 种。",
      "",
      "以上为研发盘点，是否符合采购文件中的图元组态组件要求仍须逐项验收。数据源接入与行业图标库另行验证。",
      "",
      "| 序号 | 组别 | 名称 | 用途 | 类型 ID | 盘点分类 |",
      "| ---: | --- | --- | --- | --- | --- |",
      ...twoD.map((row, i) => "| " + [i + 1, row.group, row.name, row.description, "`" + row.id + "`", row.kind].join(" | ") + " |"),
    ];
    await writeFile(new URL("../docs/canvas-components.md", import.meta.url), rows.join("\n") + "\n");
  }
  assert.ok(machineTypes.length >= 80 && graphics.length >= 44 && machineTypes.length - graphics.length >= 36);
  assert.ok(new Set(machineTypes.map(type => machines[type].category)).size >= 11);
  for (const key of ["label", "description", "evaluate"]) {
    assert.equal(new Set(machineTypes.map(type => machines[type][key])).size, machineTypes.length, key);
  }
  const artwork = new Set();
  let checks = 0;
  const now = 100000;
  const theme = canvasThemePresets["steel-orange"];
  for (const type of machineTypes) {
    const spec = machines[type];
    assert.equal(isCanvasNodeType(type), true);
    const node = createCanvasNode(type, 30, 45, 2);
    const other = createCanvasNode(type, 15, 30, 3);
    const original = structuredClone(node);
    assert.notEqual(other.props.values, node.props.values);
    assert.notEqual(other.id, node.id);
    const { values } = node.props;
    assert.deepEqual(patch(node).props, node.props);
    const small = resizeCanvasNode(node, "south-east", -1000, -1000, 1920, 1080);
    assert.equal(small.width, machineMinimumSizes[type].width);
    assert.equal(small.height, machineMinimumSizes[type].height);
    assert.equal(patch(small).type, type);
    const themed = applyCanvasThemeToNode(node, theme);
    assert.equal(themed.props.accentColor, theme.accentColor);
    assert.deepEqual(themed.props.values, values);
    const drawing = render(node).match(/<svg[\s\S]*?<\/svg>/)?.[0];
    assert.ok(drawing, type);
    artwork.add(drawing);
    const manual = { ...node, props: { ...node.props, motion: false, display: "symbol", title: "<line&2>" } };
    const markup = render(patch(manual));
    assert.doesNotMatch(markup, /<animate|<line&2>|<dl>/);
    assert.match(markup, /&lt;line&amp;2&gt;/);
    const cover = renderProjectCoverSvg({ projectId: "test", width: 1920, height: 1080, revision: 1, updatedAt: null, theme, nodes: [manual] });
    assert.ok(cover.includes("&lt;line&amp;2&gt;"));
    const reject = props => {
      assert.equal(parseMachineProps(type, props).ok, false, type);
      assert.throws(() => patch({ ...node, props }));
    };
    for (const rotation of [0, 90, 180, 270]) {
      const graphical = patch({ ...node, props: { ...node.props, display: "graphic", rotation, stretch: true } });
      const clean = render(graphical);
      assert.doesNotMatch(clean, /machine-heading|machine-footer|<dl>/);
      assert.match(clean, /preserveAspectRatio="none"/);
      assert.ok(clean.includes(rotation % 180 ? "0 0 112 160" : "0 0 160 112"));
    }
    for (const bad of [{ rotation: -90 }, { rotation: 42 }, { stretch: "false" }, { title: " " }, { title: "X".repeat(41) }, { display: "x" }, { motion: 1 },
      { accentColor: "url(x)" }, { other: 1 }, { values: null }, { values: { ...values, unknown: 2 } }])
      reject({ ...node.props, ...bad });
    assert.throws(() => patch({ ...node, resourceRefs: ["unrelated"] }));
    for (const [key, field] of Object.entries(spec.fields)) {
      if (field.bits) {
        assert.ok(field.integer && field.min === 0 && field.bits.length <= 24);
        assert.equal(field.max, 2 ** field.bits.length - 1);
      }
      const missing = { ...values };
      delete missing[key];
      reject({ ...node.props, values: missing });
      for (const invalid of [NaN, Infinity, field.min - 1, field.max + 1, "1", null, ...(field.integer ? [field.min + .5] : [])])
        reject({ ...node.props, values: { ...values, [key]: invalid } });
      for (const n of [field.min, field.max, field.initial, Math.round((field.min + field.max) / 2)]) {
        const props = { ...node.props, values: { ...values, [key]: n } };
        if (!parseMachineProps(type, props).ok) {
          assert.ok(spec.rules?.some(r => r.left === key || r.right === key), type + " unexpectedly rejected " + key);
          continue;
        }
        const computed = spec.evaluate(Object.freeze(props.values));
        assert.equal(computed.metrics.length, 2);
        assert.doesNotMatch(render(patch({ ...node, props })), /NaN|Infinity|undefined|<script|<foreignObject/);
        checks++;
      }
    }
    for (const {left, right, op} of spec.rules ?? []) {
      reject({ ...node.props, values: { ...values, [left]: values[right] + (op === "<" ? 0 : 1) } });
    }
    const iotBinding = { pointKey: "line.reading", staleAfterSeconds: 30, valueType: "number" };
    const bound = patch({ ...node, iotBinding });
    assert.throws(() => patch({ ...node, iotBinding: { ...iotBinding, valueType: "string" } }));
    const project = (change, status = "connected") => projectIotRuntimeNode(bound, {
      sessionId: "one", status, retryCount: 0, error: null,
      values: { [iotBinding.pointKey]: { value: values.value, timestamp: now, quality: "good", ...change } },
    }, now);
    const field = spec.fields.value;
    const changed = [field.min, field.max, values.value + 1, values.value - 1].find(value =>
      value !== values.value && parseMachineProps(type, { ...node.props, values: { ...values, value } }).ok);
    assert.notEqual(changed, undefined, type);
    const live = project({ value: changed });
    assert.equal(live.unavailable, null);
    assert.equal(live.node.props.values.value, changed);
    assert.notDeepEqual(spec.evaluate(values), spec.evaluate(live.node.props.values), type);
    assert.equal(bound.props.values.value, values.value);
    assert.deepEqual(buildIotPointManifest([bound, { ...other, iotBinding }]).value.length, 1);
    for (const bad of [{ quality: "bad" }, { timestamp: now - 30001 }, { value: NaN }, { value: field.max + 1 }, { value: "abc" }])
      assert.ok(project(bad).unavailable, type);
    assert.ok(project({}, "disconnected").unavailable);
    const points = buildIotPointManifest([bound]).value;
    const event = (state, eventType, quality, timestamp) => receiveIotMessage(state, {
      type: eventType, sessionId: "test",
      values: [{ key: iotBinding.pointKey, value: quality === "good" ? changed : null, quality, timestamp }],
    }, points, now);
    const fault = event({ ...initialIotRuntimeState(), sessionId: "test", status:"connected" }, "updates", "bad", now - 1000);
    const late = event(fault, "snapshot", "good", now - 2000);
    assert.ok(projectIotRuntimeNode(bound, late, now).unavailable);
    assert.equal(projectIotRuntimeNode(bound, event(late, "updates", "good", now), now).unavailable, null);
    assert.deepEqual(node, original);
    assert.deepEqual(node.props, other.props);
    console.log("PASS", type, spec.label);
  }
  assert.equal(artwork.size, machineTypes.length, "each machine needs a distinct drawing");
  for (const family of ["solder", "assembly", "transport", "conveying", "fluid", "actuation", "instruments", "extended"]) require("./industrial/" + family + ".cjs")(assert, machines);
  console.log("PASS", machineTypes.length, "machines,", checks, "valid field samples plus invalid inputs, distinct behavior, SVG, serialization, themes and IoT isolation.");
} finally {
  await rm(temporary, { recursive: true, force: true });
}
