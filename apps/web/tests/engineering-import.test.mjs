import "./engineering-geometry.test.mjs";
import "./engineering-fit.test.mjs";
import "./engineering-layers.test.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { engineeringConfigurationError, engineeringFileError, engineeringIssues } from "../src/pages/engineering-import";

const layer = (patch = {}) => ({ name: "WALL", role: "wall", height: "3", base: "0", ...patch });

test("engineering file validation accepts only nonempty IFC/DXF within capability size", () => {
  const max = 100 * 1024 * 1024;
  assert.equal(engineeringFileError({ name: "Building.IFC", size: max }, max), null);
  assert.equal(engineeringFileError({ name: "Layout.dxf", size: 1 }, max), null);
  assert.match(engineeringFileError({ name: "Layout.dwg", size: 1 }, max), /DWG.*DXF/);
  assert.match(engineeringFileError({ name: "Building.rvt", size: 1 }, max), /RVT.*IFC/);
  assert.match(engineeringFileError({ name: "empty.dxf", size: 0 }, max), /为空/);
  assert.match(engineeringFileError({ name: "large.ifc", size: max + 1 }, max), /超过/);
});

test("CAD requires an explicit unit and every layer mapped, including annotations", () => {
  assert.match(engineeringConfigurationError("dxf", "", [layer()]), /选择图纸单位/);
  assert.match(engineeringConfigurationError("dxf", "mm", [layer(), layer({ name: "DIM", role: "" })]), /DIM/);
  assert.equal(engineeringConfigurationError("dxf", "mm", [layer(), layer({ name: "DIM", role: "ignore", height: "", base: "" })]), null);
  assert.match(engineeringConfigurationError("dxf", "mm", [layer({ role: "ignore" })]), /至少保留/);
  assert.match(engineeringConfigurationError("dxf", "mm", [layer({ role: "unknown" })]), /选择用途/);
  assert.match(engineeringConfigurationError("dxf", "mm", []), /没有可配置/);
});

test("height and base are finite explicit meter values and retain tiny valid geometry", () => {
  for (const height of ["", "0", "-1", "Infinity", "NaN", "1000.01"]) {
    assert.match(engineeringConfigurationError("dxf", "m", [layer({ height })]), /高度或厚度|高度|厚度/);
  }
  for (const base of ["", "Infinity", "-10000.01", "10000.01"]) {
    assert.match(engineeringConfigurationError("dxf", "m", [layer({ base })]), /基准标高/);
  }
  assert.equal(engineeringConfigurationError("dxf", "m", [layer({ height: "0.0001", base: "-1.2" })]), null);
  assert.equal(engineeringConfigurationError("dxf", "ft", [layer({ height: "1000", base: "10000" })]), null);
  assert.equal(engineeringConfigurationError("ifc", "", []), null);
});

test("structured diagnostics retain source identifiers and discard arbitrary server messages", () => {
  const issues = engineeringIssues({ issues: [{ code: "engineering_invalid_geometry", layer: "WALL\u0000", handle: "AB1", entityType: "LWPOLYLINE", message: "secret path /srv/token" }] });
  assert.deepEqual(issues, [{ code: "engineering_invalid_geometry", layer: "WALL", handle: "AB1", entityType: "LWPOLYLINE" }]);
  assert.equal(JSON.stringify(issues).includes("secret"), false);
  assert.deepEqual(engineeringIssues({ issues: [null, "raw error", { message: "raw error" }] }), []);
  assert.equal(engineeringIssues({ issues: Array(150).fill({ code: "unsupported", layer: "x".repeat(500) }) }).length, 100);
  assert.equal(engineeringIssues({ issues: [{ code: "unsupported", layer: "x".repeat(500) }] })[0].layer.length, 160);
});

import { engineeringDraft, engineeringSize } from "../src/pages/engineering-import";

test("declared units prefill only valid options and prevent mismatches", () => {
  const inspection = { units: "mm", layers: [{name:"WALL"}, {name:"NEW"}] };
  assert.deepEqual(engineeringDraft(inspection, { layers:[layer({height: 2.4, base: -1})] }), {
    units: "mm", layers: [layer({height:"2.4", base:"-1"}), layer({name:"NEW", role:"", height:""})]
  });
  assert.equal(engineeringDraft({ ...inspection, units: "unsupported" }).units, "");
  assert.match(engineeringConfigurationError("dxf", "m", [layer()], "mm"), /单位.*不一致/);
  assert.equal(engineeringConfigurationError("dxf", "m", [layer()], null), null);
  assert.equal(engineeringConfigurationError("dxf", "m", [layer()], "unsupported"), null);
});

test("size presents X/Z/Y spans in metres only for valid GLB bounds", () => {
  assert.equal(engineeringSize({min:[-10,-0.2,-6],max:[10,4,6]}), "20 × 12 × 4.2 米");
  for(const invalid of [undefined, {}, {min:[],max:[]},{min:[0,0,0],max:[1,NaN,1]},{min:[0,0,0],max:[-1,2,3]}]){
    assert.equal(engineeringSize(invalid), null);
  }
});

import { equipmentMatch, equipmentTransform, openEngineeringDraft, takeEngineeringDraft, withEngineeringPlacement } from "../src/pages/engineering-placement";

test("suggest only unique, specific local model names", () => {
  const pump = {id:"a", name:"Pump-01.glb"};
  assert.equal(equipmentMatch("DT_EQUIPMENT_PUMP_01", [pump]), "a");
  assert.equal(equipmentMatch("DT_EQUIPMENT", [{id:"x", name:"equipment.glb"}]), "");
  assert.equal(equipmentMatch("泵", [{id:"x", name:"离心泵"}]), "");
  assert.equal(equipmentMatch("设备_泵站A", [{id:"x", name:"泵站A.glb"}]), "x");
  assert.equal(equipmentMatch("PUMP_01", [pump,{id:"b",name:"pump_01"}]), "");
});

test("static equipment aligns bottom and off-centre pivot in GLB metres and scene degrees", () => {
  const footprint = {center:[4,2,5], baseY:1, length:4, width:2, height:2, yaw:Math.PI / 2};
  const bounds = {min:[2,-1,1], max:[4,0,2]};
  const fit = equipmentTransform(footprint,bounds);
  assert.deepEqual(fit.scale,[2,2,2]);
  assert.ok(fit.position.every((n,i)=>Math.abs(n-[1,3,11][i])<1e-8));
  assert.equal(fit.rotation[1],90);
  assert.equal(equipmentTransform({...footprint,yaw:0},{min:[-1,0,-2],max:[1,2,2]}).rotation[1],90);
  assert.throws(()=>equipmentTransform(footprint,{min:[0,0,0],max:[0,1,1]}));
});

test("placements are atomic, project scoped, preserve existing instances and reject duplicate imports", () => {
  const scene = {instances:[{id:"a",modelAssetId:"other"}]};
  const plan = {jobId:"job-1", sourceId:"source", models:[{id:"base",label:"底座"},{id:"device",label:"设备", transform:{position:[2,0,3], rotation:[0,0,0], scale:[1,1,1]}}]};
  const available = [{id:"base"},{id:"device"},{id:"source"}];
  assert.throws(()=>withEngineeringPlacement(scene, plan, available.slice(0,1)));
  assert.equal(scene.instances.length,1);
  const next = withEngineeringPlacement(scene, plan, available);
  assert.equal(next.instances.length,3);
  assert.equal(next.instances[0],scene.instances[0]);
  assert.equal(next.instances[2].sortOrder,2);
  assert.deepEqual(next.instances.slice(1).map(item => item.renderMode), ["background","interactive"]);
  assert.throws(()=>withEngineeringPlacement(next, plan, available),/已/);
  assert.throws(()=>withEngineeringPlacement({instances:[{id:"old",modelAssetId:"source"}]},plan,available),/已/);
});

test("a draft opens once on the intended project route without including model data in the URL", t => {
  const previous = globalThis.window;
  t.after(() => { if (previous) globalThis.window = previous; else delete globalThis.window; });
  const location = { hash: "" };
  globalThis.window = { location, history: { replaceState: (_, __, hash) => { location.hash = hash; } } };
  const plan = { jobId: "secret-job", sourceId: "secret-source", models: [{id: "device", label: "model"}] };
  openEngineeringDraft("project-A", plan);
  const route = location.hash;
  assert.match(route, /engineering=/);
  assert.doesNotMatch(route, /secret|device/);
  assert.equal(takeEngineeringDraft("project-B"), undefined);
  location.hash += "-changed";
  assert.equal(takeEngineeringDraft("project-A"), undefined);
  location.hash = route;
  assert.deepEqual(takeEngineeringDraft("project-A"), plan);
  assert.doesNotMatch(location.hash, /engineering=/);
  location.hash = route;
  assert.equal(takeEngineeringDraft("project-A"), undefined);
});
