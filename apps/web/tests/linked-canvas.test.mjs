import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CanvasSurface } from "../src/canvas/CanvasSurface";
import { NotificationProvider } from "../src/components/NotificationProvider";
import { ComponentInspector } from "../src/canvas/ComponentInspector";
import { TwinActionEditor } from "../src/twin/TwinActionEditor";
import { TwinDriveConsole } from "../src/twin/TwinDriveConsole";
import { TwinDriveStatus } from "../src/twin/TwinDriveStatus";
import { emptyTwinDriveConfig } from "../../../shared/twin-drive";
import { createCanvasNode, parseBasicProps } from "../src/canvas/types";
import { canvasViewportScale, isOverlayNode, isRuntimeNodeVisible, projectRuntimeNode, runtimeNodeCapturesPointer } from "../src/canvas/runtime-projection";

const node = (type, id = type) => ({ ...createCanvasNode(type, 0, 0, 1), id });
const doc = (nodes) => ({ projectId: "test-2d", nodes, width: 1920, height: 1080, revision: 0, updatedAt: null, theme: { accentColor: "#00ffff", backgroundColor: "#071525", borderColor: "#115577", glowIntensity: 0, panelRadius: 0, surfaceColor: "#102030", textColor: "#ffffff", backgroundPattern: "grid", fontFamily: "system", mode: "dark", presetId: "deep-blue" } });
const ignore = () => undefined;
const render = (document, props = {}) => renderToStaticMarkup(createElement(NotificationProvider, null, createElement(CanvasSurface, { document, editable: false, selectedNodeId: null, selectedModelSceneNodePath: null, onCreateNode: ignore, onModelSceneNodeSelect: ignore, onNodeChange: ignore, onSelectNode: ignore, ...props })));

test("embedded point streams mount only for real preview, never editing or cover rendering", () => {
  const surface = readFileSync("apps/web/src/canvas/CanvasSurface.tsx", "utf8");
  const embedded = readFileSync("apps/web/src/canvas/EmbeddedSceneNode.tsx", "utf8");
  assert.match(surface, /interactive=\{previewMode && runtimeControlsEnabled && modelInteractionEnabled\}/);
  assert.match(embedded, /!editable && interactive \? <EmbeddedLiveScene/);
  assert.match(embedded, /function EmbeddedLiveScene[\s\S]*useTwinDrive\(projectId\)/);
  assert.match(embedded, /<RoomAlarmSceneNode scene=\{scene\} rendererProps=\{\{ \.\.\.rendererProps, twinDrive: attachment \}\}/);
  assert.match(embedded, /: <Model3DNode \{\.\.\.rendererProps\} \/>/);
  const styles = readFileSync("apps/web/src/twin/twin-drive.css", "utf8");
  assert.match(styles, /\.embedded-twin-status \{[^}]*pointer-events: none/);
});

test("delivery preview has provenance and real errors but no point configuration or manual motion controls", () => {
  const source = readFileSync("apps/web/src/pages/Standalone3DProjectPage.tsx", "utf8");
  const previewStart = source.search(/^  if \(mode === "preview"\) \{\s*\n    return \(/m);
  assert.notEqual(previewStart, -1, "standalone page must have an explicit preview return branch");
  const editReturnOffset = source.slice(previewStart).search(/\n  \}\s*\n  return \(/);
  assert.ok(editReturnOffset > 0, "preview branch must end before the separate edit return block");
  const editStart = previewStart + editReturnOffset;
  const preview = source.slice(previewStart, editStart);
  assert.match(preview, /<TwinDriveStatus/);
  assert.doesNotMatch(preview, /TwinDriveConsole|TwinDriveEditor|twinEditor|点位配置|数据与模型/);
  assert.match(source.slice(editStart), /"加载数据配置…" : twin\.error \? "重试数据配置" : "数据与模型"/);
  assert.match(source, /mode === "edit" && showTwinEditor/);
  assert.match(source, /useTwinDrive\(projectId, \{ live: mode === "preview" \|\| testingTwin \}\)/);
  const document = { revision: 5, projectId: 'scene', editable: true, config: { ...emptyTwinDriveConfig(), enabled: true, connection: { protocol: 'websocket', url: '/api/v1/test-business/handling-cell/live', timestampPath: 'timestamp', intervalMs: 500, timeoutMs: 5000 } } };
  const stream = { connected: true, snapshot: null, phase: 'live', retryCount: 0, error: null };
  const status = renderToStaticMarkup(createElement(TwinDriveStatus, { document, error: null, stream, diagnostics: null, onReload: ignore, onReconnect: ignore }));
  assert.match(status, /测试业务接口 · WebSocket 订阅/); assert.doesNotMatch(status, /<button|<input|<table/);
  const broken = renderToStaticMarkup(createElement(TwinDriveStatus, { document, error: null, stream: { ...stream, connected: false, phase: 'reconnecting', error: '🔴 网络异常／正在重连', retryCount: 3 }, diagnostics: null, onReload: ignore, onReconnect: ignore }));
  assert.match(broken, /网络异常／正在重连/); assert.match(broken, /第 3 次/);
  const diagnostics = renderToStaticMarkup(createElement(TwinDriveConsole, { document, loading: false, error: null, source: {}, stream, diagnostics: null, onReload: ignore, onReconnect: ignore }));
  assert.match(diagnostics, /测试业务接口 · WebSocket 订阅/); assert.doesNotMatch(diagnostics, /运动到目标|直接设置反馈值|暂停模拟|重置点位|运行一次/);
});

test("upstream retry and browser gateway disconnect have distinct status and recovery controls", () => {
  const document = { revision: 5, projectId: 'scene', editable: true, config: { ...emptyTwinDriveConfig(), enabled: true } };
  const upstream = { connected: true, snapshot: null, phase: 'error', retryCount: 4, error: '业务接口响应超时，请检查服务和超时设置。' };
  const props = { document, loading: false, error: null, source: {}, stream: upstream, diagnostics: null, onReload: ignore, onReconnect: ignore };
  for (const Component of [TwinDriveStatus, TwinDriveConsole]) {
    const retrying = renderToStaticMarkup(createElement(Component, props));
    assert.match(retrying, /接口异常／正在重试 · 第 4 次/);
    assert.doesNotMatch(retrying, /重新连接|网关连接异常/);
    const gateway = renderToStaticMarkup(createElement(Component, { ...props, stream: { ...upstream, connected: false, retryCount: 6, error: '网关连接失败，请重新连接。' } }));
    assert.match(gateway, /<button[^>]*>重新连接<\/button>/);
    assert.doesNotMatch(gateway, /接口异常／正在重试/);
    const reconnecting = renderToStaticMarkup(createElement(Component, { ...props, stream: { ...upstream, connected: false, phase: 'reconnecting', retryCount: 2 } }));
    assert.match(reconnecting, /网络异常／正在重连/);
    assert.match(reconnecting, /第 2 次/);
    assert.doesNotMatch(reconnecting, /<button[^>]*>重新连接<\/button>/);
  }
});

test("overlay includes the real fullscreen button but excludes recursive 3D nodes and background texture", () => {
  const markup = render(doc([node("fullscreen-toggle"), node("scene-3d"), node("model-3d")]), { presentation: "overlay" });
  assert.match(markup, /data-node-id="fullscreen-toggle"/);
  assert.doesNotMatch(markup, /data-node-id="(?:scene-3d|model-3d)"/);
  assert.doesNotMatch(markup, /data-canvas-fullscreen-root|canvas-theme-pattern/);
  assert.match(markup, /background-color:transparent/);
  assert.match(markup, /pointer-events:none/);
  assert.match(markup, /pointer-events:auto/);
});

test("project preview links stay on the current deployment and open safely in a new tab", () => {
  for (const [type, route] of [["text-link", "preview"], ["button", "scene-preview"]]) {
    const link = node(type);
    const href = `#/projects/test-line/${route}`;
    link.props = { ...link.props, href, openInNewTab: true };
    const markup = render(doc([link]));
    assert.ok(markup.includes(`href="${href}"`));
    assert.match(markup, /target="_blank"/);
    assert.match(markup, /rel="noopener noreferrer"/);
    for (const value of ["http://example.com", "https://example.com"]) {
      assert.equal(parseBasicProps(type, { ...link.props, href: value }).ok, true);
    }
    for (const value of ["//example.com", "javascript:alert(1)", "#/projects/../preview", "#/projects/a/canvas", "#other"]) {
      assert.equal(parseBasicProps(type, { ...link.props, href: value }).ok, false);
    }
    assert.equal(parseBasicProps(type, { ...link.props, href: "" }).ok, type === "button");
  }
});

test("normal canvas keeps its fullscreen target and authored background", () => {
  const markup = render(doc([node("plain-text")]));
  assert.match(markup, /data-canvas-fullscreen-root="true"/);
  assert.match(markup, /canvas-theme-pattern/);
  assert.match(markup, /background-color:#071525/);
});

test("decorative overlay regions pass through, only controls and configured action nodes intercept", () => {
  assert.equal(runtimeNodeCapturesPointer(node("rectangle")), false);
  assert.equal(runtimeNodeCapturesPointer(node("plain-text")), false);
  assert.equal(runtimeNodeCapturesPointer(node("fullscreen-toggle")), true);
  assert.equal(runtimeNodeCapturesPointer({ ...node("plain-text"), interaction: { clickActions: [{ type: "message", title: "消息", text: "文本" }], hiddenInPreview: false } }), true);
  assert.equal(isOverlayNode(node("scene-3d")), false);
  assert.equal(isOverlayNode(node("image")), true);
});

test("runtime visibility and text changes never mutate the saved node", () => {
  const original = { ...node("plain-text", "details"), interaction: { clickActions: [], hiddenInPreview: true } };
  const before = JSON.stringify(original);
  assert.equal(isRuntimeNodeVisible(original, {}), false);
  assert.equal(isRuntimeNodeVisible(original, { details: true }), true);
  const projected = projectRuntimeNode(original, { details: "设备运行中" });
  assert.equal(projected.props.text, "设备运行中");
  assert.equal(JSON.stringify(original), before);
  assert.equal(projectRuntimeNode(original, {}), original);
  assert.doesNotMatch(render(doc([original])), /data-node-id="details"/);
  assert.match(render(doc([original]), { editable: true }), /data-node-id="details"/);
  assert.match(render(doc([original]), { runtimeNodeVisibility: { details: true }, runtimeTextOverrides: { details: "设备运行中" } }), /设备运行中/);
});

test("dashboard and overlay contain the whole canvas; editor and 3D fullscreen retain their scaling", () => {
  for (const [width, height] of [[3840, 2160], [1920, 1080], [2560, 1323], [1512, 982], [800, 1200]]) {
    const scale = canvasViewportScale(width, height, 1920, 1080, "contain");
    assert.ok(1920 * scale <= width + 1e-6, "both horizontal canvas edges must remain visible");
    assert.ok(1080 * scale <= height + 1e-6, "both vertical canvas edges must remain visible");
    assert.ok(Math.abs(1920 * scale - width) < 1e-6 || Math.abs(1080 * scale - height) < 1e-6, "canvas uses the largest scale that fits");
  }
  assert.equal(canvasViewportScale(3840, 2160, 1920, 1080, "contain"), 2);
  assert.equal(canvasViewportScale(1920, 1200, 1920, 1080, "cover"), 1200 / 1080);
  assert.equal(canvasViewportScale(3840, 2160, 1920, 1080, "editor"), 1);
  assert.equal(canvasViewportScale(1920, 1080, 1920, 1080, "editor"), 1032 / 1080);
});

test("click actions get keyboard access and href-free buttons retain native button semantics", () => {
  const text = { ...node("plain-text"), interaction: { clickActions: [{ type: "message", title: "消息", text: "详情" }], hiddenInPreview: false } };
  assert.match(render(doc([text])), /role="button"[^>]*tabindex="0"/);
  const button = node("button");
  button.props.href = "";
  assert.match(render(doc([button])), /<button class="basic-button-link basic-action-button"/);
});

test("node click capture ignores events bubbled through React from portal dropdowns", () => {
  const surface = readFileSync("apps/web/src/canvas/CanvasSurface.tsx", "utf8");
  const captureHandler = surface.slice(surface.indexOf("onClickCapture={"), surface.indexOf("onKeyDown={"));
  assert.match(captureHandler, /if \(event\.currentTarget\.contains\(event\.target as Node\)\) onNodeActions\?\.\(node\)/);
});

test("read-only editing still exposes hidden nodes without enabling runtime interactions", () => {
  const text = { ...node("plain-text", "hidden-details"), interaction: { clickActions: [{ type: "message", title: "消息", text: "详情" }], hiddenInPreview: true } };
  const markup = render(doc([text]), { previewMode: false });
  assert.match(markup, /data-node-id="hidden-details"/);
  assert.doesNotMatch(markup, /role="button"|tabindex="0"/);
  assert.doesNotMatch(render(doc([{ ...text, interaction: { ...text.interaction, hiddenInPreview: false } }]), { runtimeControlsEnabled: false }), /role="button"|tabindex="0"/);
});

test("3D references direct event editing to the source scene instead of exposing unsupported 2D actions", () => {
  for (const type of ["scene-3d", "model-3d"]) {
    const markup = renderToStaticMarkup(createElement(ComponentInspector, { editable: true, node: node(type), onNodeChange: ignore, onModelEditorOpen: ignore, onValidationChange: ignore, projectId: "test-2d" }));
    assert.match(markup, /模型点击事件请在源 3D 项目中配置/);
    assert.doesNotMatch(markup, /预览时默认隐藏（由联动事件显示）/);
  }
});

test("authored dropdowns use the shared combobox and preserve selected text and editor locking", () => {
  const dropdown = node("select", "authored-dropdown");
  dropdown.props.label = "设备选择";
  dropdown.props.options = [{ value: "pump", label: "循环水泵" }, { value: "tower", label: "冷却塔" }];
  dropdown.props.selectedValue = "tower";
  const preview = render(doc([dropdown]));
  assert.match(preview, /role="combobox"/);
  assert.match(preview, /aria-label="设备选择"/);
  assert.match(preview, /冷却塔/);
  assert.doesNotMatch(preview, /<select\b|<option\b/);
  const editing = render(doc([dropdown]), { editable: true });
  assert.match(editing, /<button[^>]*disabled=""[^>]*role="combobox"|<button[^>]*role="combobox"[^>]*disabled=""/);
});

test("action target comboboxes keep unavailable references visible and inherit read-only fieldsets", () => {
  const actions = [
    { type: "select-asset", assetId: "missing-pump" },
    { type: "panel", nodeId: "missing-panel", operation: "show" },
    { type: "focus-model", projectId: "missing-scene", instanceId: "missing-model" },
  ];
  const markup = renderToStaticMarkup(createElement(TwinActionEditor, { actions, onChange: ignore, disabled: true }));
  assert.doesNotMatch(markup, /<select\b|<option\b/);
  assert.match(markup, /不可用的设备（missing-pump）/);
  assert.match(markup, /不可用的组件（missing-panel）/);
  assert.match(markup, /不可用的场景（missing-scene）/);
  assert.match(markup, /不可用的模型（missing-model）/);
  assert.equal((markup.match(/<fieldset[^>]*disabled=""/g) ?? []).length, actions.length);
});
