import assert from "node:assert/strict";
import { test } from "node:test";
import { lineGraph } from "../src/plant-lines/line-graph.ts";
import { groundLayout } from "../src/plant-lines/ground.ts";
import { canChange, canWriteProject, collectChanges, comparable, compareOutput, controllerFor, deviceKey, deviceLabel, deviceTitle, displayFrame, durationClock, glbPath, lineHref,
  needsLines, needsRecognition, parameterError, parameterKey, parameterLabel, pending, projectPath, queueDelay, readPlantRoute, scopeFrames,
  runBody, runSummary, sppName, stripParameter, toWorld, validateSpp } from "../src/plant-lines/model.ts";

test("a forecast is keyed by version, scope, seconds and unordered numeric overrides", () => {
  const first = { frameId: "f", objectId: "a", key: "ProcTime", value: 1 };
  const second = { ...first, objectId: "b" };
  const draft = { version: 3, frameId: "all", seconds: 3600, changes: [second, first] };
  const key = runBody(draft);
  assert.equal(runBody({ ...draft, changes: [first, second], id: "stored" }), key);
  assert.deepEqual(draft.changes, [second, first]);
  for (const diff of [{ version: 2 }, { frameId: "f" }, { seconds: 600 }, { changes: [] },
    { changes: [second, { ...first, value: 2 }] }]) {
    assert.notEqual(runBody({ ...draft, ...diff }), key);
  }
});

test("only a complete successful run supplies the selected outlet and its own replay", () => {
  const replay = { step: 1, tracks: [{ id: 1, points: [[0, 10, "f", "a"]] }] };
  const zero = { frameId: "f", objectId: "out", count: 0 };
  const scope = { frameId: "f", seconds: 10, outputs: [zero] };
  const run = { seconds: 10, status: "ready", result: { scopes: [scope] } };
  assert.deepEqual(runSummary(run), { complete: true, outputs: [zero], replay: [], dynamics: [] });
  assert.equal(runSummary({ ...run, status: "processing" }), undefined);
  assert.equal(runSummary({ ...run, status: "failed" }), undefined);
  const other = { frameId: "f2", objectId: "out", count: 8 };
  run.result.scopes.push({ frameId: "f2", seconds: 10, outputs: [other], replay });
  assert.deepEqual(runSummary(run), { complete: true, outputs: [zero, other], replay: [replay], dynamics: [] });
  assert.deepEqual(runSummary({ ...run, seconds: 11 }), { complete: false, outputs: [], replay: [], dynamics: [] });
  assert.deepEqual(runSummary({ ...run, result: { scopes: [{ ...scope, outputs: [] }] } }).outputs, []);
});

test("Plant labels take precedence while missing, blank and redundant labels keep the original name", () => {
  const device = { name: "Feeder", id: "n2", type: "Source", parameters: [] };
  for (const label of [undefined, "", "  ", "Feeder"]) {
    assert.equal(deviceLabel({ ...device, label }), "Feeder");
    assert.equal(deviceTitle({ ...device, label }), "Feeder");
  }
  const labeled = { ...device, label: "  03 来料供给  " };
  assert.equal(deviceLabel(labeled), "03 来料供给");
  assert.equal(deviceTitle(labeled), "03 来料供给（Feeder）");
});

test("repeated Plant labels leave selection, drafts and simulation targets distinct", () => {
  const frame = { id: "line" };
  const a = { id: "n5", name: "A", label: "检测" };
  const b = { id: "n6", name: "B", label: "检测" };
  const parameter = { key: "ProcTime", editable: true, unit: "s", value: "10" };
  b.parameters = [parameter];
  assert.equal(deviceLabel(a), deviceLabel(b));
  assert.notEqual(deviceTitle(a), deviceTitle(b));
  assert.notEqual(deviceKey(frame, a), deviceKey(frame, b));
  assert.notEqual(parameterKey(frame, a, parameter), parameterKey(frame, b, parameter));
  const { changes } = collectChanges([{ frame, device: b, parameter, text: "2" }], [frame]);
  assert.deepEqual(changes, [{ frameId: frame.id, objectId: b.id, key: "ProcTime", value: 2 }]);
});

test("authenticated workspace routes round trip independent project, frame and exact version", () => {
  const route = { project: "厂区 甲", version: 2, frame: "f12" };
  assert.deepEqual(readPlantRoute(lineHref(route)), route);
  assert.deepEqual(readPlantRoute(lineHref({...route,startTree:"rule-id"})),{...route,startTree:"rule-id"});
  assert.equal(readPlantRoute("#/plant-lines?startTree=rule-id"),null);
  assert.equal(readPlantRoute("#/plant-demo"), null);
  assert.equal(readPlantRoute("#/plant-lines?line=missing_project"), null);
  assert.equal(readPlantRoute("#/plant-lines?project=bad%2Fid"), null);
  assert.equal(readPlantRoute("#/plant-lines?project=a&frame=.."), null);
  for (const version of ["-1", "0.5", "", "None", "9007199254740994"]) {
    assert.equal(readPlantRoute("#/plant-lines?project=a&version=" + version), null);
  }
});

test("URLs use the selected project and version; a frame name cannot override its id", () => {
  assert.equal(projectPath(), "/api/v1/plant-projects");
  assert.equal(projectPath("a b"), "/api/v1/plant-projects/a%20b");
  const sample = { id: "line2", version: 3 };
  const frame = { id: "f42", name: "unused" };
  assert.equal(glbPath(sample, frame), "/api/v1/plant-projects/line2/versions/3/frames/f42/model.glb");
});

test("SPP import ignores filename case, rejects empty files and enforces 100 MiB", () => {
  const max = 100 * 1024 * 1024;
  for (const name of ["未命名 001.SPP", "Alpha.X-y_.spp"]) assert.equal(validateSpp({ name, size: max }), null);
  for (const name of ["file.spp.exe", "dir/old.spp", ".spp", " .spp", "a".repeat(237) + ".spp", "bad:name.spp"]) {
    assert.ok(validateSpp({ name, size: 50 }));
  }
  assert.match(validateSpp({ name: "x.spp", size: 0 }), /为空/);
  assert.match(validateSpp({ name: "x.spp", size: max + 1 }), /超过/);
});

test("file stem supplies the editable project name independently of templates", () => {
  assert.equal(sppName(" 新场景.版本5.SPP"), "新场景.版本5");
  assert.equal(sppName("长".repeat(160) + ".spp"), "长".repeat(120));
  assert.deepEqual(toWorld([3, -4, .9]), [3, .9, 4]);
});

test("only processing tasks poll, and viewer rights never enable mutation", () => {
  for (const status of ["queued", "processing"]) assert.equal(pending({ status }), true);
  for (const status of ["ready", "failed"]) assert.equal(pending({ status }), false);
  assert.equal(canWriteProject(false, "viewer"), false);
  assert.equal(canWriteProject(false, null), false);
  assert.equal(canWriteProject(false, "editor"), true);
  assert.equal(canWriteProject(false, "owner"), true);
  assert.equal(canWriteProject(true, null), true);
});

test("read-only parameters show their localized label and preserve unknown keys", () => {
  assert.deepEqual(["ProcTime", "SetupTime", "Number", "Interval", "Capacity", "Length", "Speed", "CustomValue"].map(parameterLabel),
    ["加工时间", "准备时间", "投料数量", "投料间隔", "容量", "长度", "速度", "CustomValue"]);
});

test("queue hint appears after 30 seconds without resetting at each poll", () => {
  const item = { createdAt: "2020-01-01T00:00:00Z" };
  const start = Date.parse(item.createdAt);
  assert.equal(queueDelay(item, start - 1000), 30000);
  assert.equal(queueDelay(item, start + 17000), 13000);
  assert.equal(queueDelay(item, start + 31000), 0);
});
test("old manifest recognition distinguishes absent controller flags from explicit false", () => {
  assert.equal(needsRecognition({ status: "ready", frames: [{}] }), true);
  assert.equal(needsRecognition({ status: "ready", frames: [{ controller: false }] }), false);
  assert.equal(needsRecognition({ status: "ready", frames: [{}, { controller: true }] }), false);
  assert.equal(needsRecognition({ status: "failed", frames: [{}] }), false);
});

test("scope selects descendants regardless of load order and resolves the nearest controller", () => {
  const frames = [
    { id: "child", parentId: "nested" }, { id: "nested", parentId: "main", controller: true },
    { id: "root", controller: true }, { id: "main", parentId: "root" }, { id: "template", controller: false },
  ];
  assert.deepEqual(scopeFrames(frames, "all").map(f => f.id), ["child", "nested", "root", "main"]);
  assert.deepEqual(scopeFrames(frames, "main").map(f => f.id), ["child", "nested", "main"]);
  assert.equal(controllerFor(frames, "child"), frames[1]);
  assert.equal(controllerFor(frames, "main"), frames[2]);
  assert.equal(controllerFor(frames, "template"), undefined);
  assert.equal(controllerFor([{ id: "cycle", parentId: "cycle" }], "cycle"), undefined);
  assert.deepEqual(scopeFrames(frames, "unknown"), []);
});

test("numeric parameters on old imports are configurable, including controlled stations", () => {
  const adjustable = (key, value, type = "Station", editable = false) => {
    const p = { key, value, editable };
    return canChange({ type, parameters: [p] }, p);
  };
  for (const value of ["8", "0", "1.5", "1e-3", "+.25", " 1 "]) assert.ok(adjustable("ProcTime", value));
  for (const value of [undefined, null, 8, "", " ", "uniform(1, 2)", "NaN", "Infinity", "1e400", "0x80"]) {
    assert.equal(adjustable("ProcTime", value, "Station", true), false);
  }
  assert.equal(adjustable("Unsupported", "1"), false);
  assert.equal(adjustable("Number", "1"), false);
  assert.ok(adjustable("Number", "-1", "Source"));
  assert.ok(adjustable("Interval", "0", "Source"));
});

test("bottom strip defaults to processing time, then follows a valid choice on that device", () => {
  const setup = { key: "SetupTime", value: "0", editable: true };
  const proc = { key: "ProcTime", value: "8", editable: false };
  const station = { type: "Station", parameters: [setup, proc] };
  assert.equal(stripParameter(station), proc);
  assert.equal(stripParameter(station, "SetupTime"), setup);
  assert.equal(stripParameter(station, "Capacity"), proc);
  assert.equal(stripParameter({ parameters: [setup] }, "ProcTime"), setup);
  assert.equal(stripParameter({ parameters: [setup, setup] }), undefined);
  assert.equal(stripParameter({ parameters: [] }), undefined);
});

test("parameter values obey the backend ranges", () => {
  assert.equal(parameterError("Number", "-1"), "");
  assert.ok(parameterError("Number", "-2"));
  assert.ok(parameterError("Capacity", "-1"));
  for (const name of ["ProcTime", "SetupTime", "Interval"]) {
    for (const value of ["0", "1.25", "1000000"]) assert.equal(parameterError(name, value), "");
    for (const value of ["", " ", "-1", "NaN", "1e3", "1000001", "0x80"]) assert.ok(parameterError(name, value));
  }
  assert.equal(parameterError("Number", "0"), "");
  assert.ok(parameterError("Capacity", "0"));
  for (const name of ["Capacity", "Number"]) {
    assert.ok(parameterError(name, "0.5"));
    assert.equal(parameterError(name, "1"), "");
  }
  for (const name of ["Length", "Speed"]) {
    assert.ok(parameterError(name, "0"));
    assert.equal(parameterError(name, "0.25"), "");
  }
});

test("trial payload uses frame plus device identity and excludes hidden or readonly changes", () => {
  const frame = { id: "one" }, other = { id: "two" };
  const parameter = { key: "ProcTime", value: "8", editable: false };
  const device = { id: "n1", type: "Station", parameters: [parameter] };
  const draft = { frame, device, parameter, text: "1" };
  assert.notEqual(deviceKey(frame, device), deviceKey(other, device));
  assert.notEqual(parameterKey(frame, device, parameter), parameterKey(other, device, parameter));
  const { valid, changes } = collectChanges([draft, { ...draft, frame: other },
    { ...draft, parameter: { key: "SetupTime" } }], [frame]);
  assert.equal(valid, true);
  assert.deepEqual(changes, [{ frameId: "one", objectId: "n1", key: "ProcTime", value: 1 }]);
  assert.equal(collectChanges([], [frame]).valid, true);
  assert.equal(collectChanges([{ ...draft, text: "-1" }], [frame]).valid, false);
  assert.equal(collectChanges(Array(501).fill(draft), [frame]).valid, false);
});

test("run records must match project, version, target and duration before comparison", () => {
  const run = { id: "trial", projectId: "p", version: 3, frameId: "all", seconds: 3600, status: "ready" };
  const base = { ...run, id: "base" };
  assert.equal(comparable(run, base), true);
  for (const mismatch of [run, { projectId: "p2" }, { version: 2 }, { frameId: "single" }, { seconds: 1 }, { status: "queued" }]) {
    assert.equal(comparable(run, { ...base, ...mismatch }), false);
  }
});

test("drain comparison preserves zero counts and ignores missing or unequal execution scopes", () => {
  const output = { frameId: "f", objectId: "a", count: 0 };
  const scope = { frameId: "parent", seconds: 50, outputs: [output] };
  const base = { scopes: [scope] };
  assert.deepEqual(compareOutput(base, scope, { ...output, count: 3 }), { original: 0, delta: 3 });
  assert.equal(compareOutput(base, scope, { ...output, objectId: "b" }), undefined);
  assert.equal(compareOutput(base, { ...scope, seconds: 51 }, output), undefined);
  assert.equal(compareOutput(base, { ...scope, frameId: "other" }, output), undefined);
  assert.equal(compareOutput({ scopes: [] }, scope, output), undefined);
});

test("initial view uses available geometry and nodes regardless of names, without changing the scope", () => {
  const node = { position: [1, 0, -5], parameters: [{ key: "ProcTime", value: "10", editable: true }] };
  const blank = { id: "a", name: "Production", hasModel: false, objects: [] };
  const assembly = { id: "b", name: "Untitled", hasModel: true, objects: [node] };
  const unbound = { id: "c", name: "Floor", hasModel: true, objects: [] };
  const map = { id: "d", name: "Main", hasModel: false, objects: [node, node] };
  const scope = [blank, map, unbound, assembly];
  assert.equal(displayFrame(scope), assembly);
  assert.equal(displayFrame(scope, blank.id), assembly);
  assert.equal(displayFrame(scope, unbound.id), unbound);
  assert.equal(displayFrame(scope, map.id), map);
  assert.equal(displayFrame([map, unbound]), unbound);
  assert.equal(displayFrame([blank, map]), map);
  assert.equal(displayFrame([]), undefined);
  assert.deepEqual(scope, [blank, map, unbound, assembly]);
});

test("simulation duration displays seconds, including a full day, without wrapping", () => {
  assert.equal(durationClock(1), "00:00:01");
  assert.equal(durationClock(3661), "01:01:01");
  assert.equal(durationClock(86400), "24:00:00");
  for (const invalid of [NaN, 0, 1.5, 86401]) assert.equal(durationClock(invalid), "--:--:--");
});

test("a Plant base plate uses the frame's XY bounds, local origin, grid step and independent visibility", () => {
  const modelMin = { x: -150, z: -250 }, modelMax = { x: 100, z: 60 };
  const settings = { min: [5, -8.2, -2], max: [10.5, -2, 9], spacing: .5,
    ShowBasePlate: true, ShowGrid: false, color: "#936f5a" };
  assert.deepEqual(groundLayout(settings, modelMin, modelMax), {
    x: 5.25, z: 4.25, width: 11.5, depth: 9.5, enabled: true, estimated: false, lines: false,
    color: "#936f5a", spacing: .5,
  });
  const hidden = groundLayout({ ...settings, ShowBasePlate: false, ShowGrid: true }, modelMin, modelMax);
  assert.equal(hidden.enabled, false);
  assert.equal(hidden.lines, true);
});

test("pre-existing GLBs get a removable reference plate even if the model is offset from its origin", () => {
  const min = { x: -32, z: -11 }, max = { x: -4, z: 5 };
  for (const settings of [undefined, {}, { spacing: NaN, color: "invalid", min: [1], max: [0, 0, 0] }]) {
    const plate = groundLayout(settings, min, max);
    assert.ok(plate.enabled && plate.estimated);
    assert.ok(plate.x - plate.width / 2 < min.x && plate.x + plate.width / 2 > 0);
    assert.ok(plate.z - plate.depth / 2 < min.z && plate.z + plate.depth / 2 > max.z);
    assert.match(plate.color, /^#[0-9a-f]{6}$/);
  }
});

test("2D uses only Plant XY and directed successor IDs, even for collocated or equally named devices", () => {
  const objects = [
    { id: "a", name: "Station", position: [44, -55, 4], type: "Station" },
    { id: "b", name: "Station", type: "Source" },
    { id: "c", name: "Output", type: "Drain" },
    { id: "d", name: "Controller", type: "EventController" },
  ];
  const topology = {
    nodes: [{ id: "a", x: 2, y: -90 }, { id: "b", x: 2, y: -90 }, { id: "c", x: 30, y: 20 }],
    edges: [{ from: "b", to: "a" }, { from: "b", to: "a" }, { from: "a", to: "other" }],
  };
  const graph = lineGraph({ objects, topology });
  assert.equal(graph.nodes.length, 3);
  assert.equal(graph.nodes[0].y, -90);
  assert.equal(graph.nodes[0].x, 2);
  assert.notEqual(graph.nodes[0].slot, graph.nodes[1].slot);
  assert.equal(graph.edges.length, 1);
  assert.equal(graph.edges[0].from.item, objects[1]);
  assert.equal(graph.edges[0].to.item, objects[0]);
  assert.equal(graph.edges[0].paired, false);
  topology.edges.push({ from: "a", to: "b" });
  assert.ok(lineGraph({ objects, topology }).edges.every(edge => edge.paired));
  assert.equal(lineGraph({ objects }).nodes.length, 0);
});

test("a successfully inspected frame can legitimately contain no material-flow edges", () => {
  const empty = { objects: [], topology: { nodes: [], edges: [] } };
  assert.equal(needsLines({ status: "ready", frames: [{}] }), true);
  assert.equal(needsLines({ status: "queued", frames: [{}] }), false);
  assert.equal(needsLines({ status: "ready", frames: [empty] }), false);
  assert.equal(needsLines({ status: "ready", frames: [] }), false);
  assert.equal(lineGraph(empty).edges.length, 0);
  const only2d = { ...empty, id: "xy", topology: { nodes: [{ id: "n1", x: 1, y: 3 }], edges: [] } };
  assert.equal(displayFrame([{ ...empty, id: "blank" }, only2d]), only2d);
});

test("the U2 runtime link stays separate from Plant Simulation project versions", () => {
  assert.deepEqual(readPlantRoute(lineHref({ demo: "u2" })), { demo: "u2" });
  for (const q of ["demo=other", "demo=u2&project=one", "version=1&demo=u2", "demo=u2&demo=u2"]) {
    assert.equal(readPlantRoute("#/plant-lines?" + q), null);
  }
});
