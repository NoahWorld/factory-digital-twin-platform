import assert from "node:assert/strict";
import test from "node:test";
import { modelCatalog } from "../src/canvas/model-catalog.ts";

const local = [{ id: "builtin:arm", source: "system" }, { id: "old", source: "upload" }, { id: "bg", source: "scene-background" }];
const smt = { id: "online:smt", originalFilename: "SMT-U2.glb", source: "online", onlineFolder: "SMT" };
const agv = { id: "online:agv", source: "online", onlineFolder: "AGV" };
const all = [...local, smt, agv, { ...smt, id: "online:second" }];
const result = { modelAssets: all, onlineCatalog: true };

test("online selection excludes old references without discarding their metadata", () => {
  const catalog = modelCatalog(result);
  assert.deepEqual(catalog.choices, [smt, agv, all[5]]);
  assert.deepEqual(catalog.folders, ["AGV", "SMT"]);
  assert.deepEqual(modelCatalog(result, "SMT").choices, [smt, all[5]]);
  assert.deepEqual(result.modelAssets.slice(0, 3), local);
});

test("empty and unavailable online catalogs never fall back to local models", () => {
  const empty = modelCatalog({ ...result, modelAssets: local });
  assert.equal(empty.online, true);
  assert.equal(empty.error, null);
  assert.deepEqual(empty.choices, []);
  const failed = modelCatalog({ ...result, onlineError: true });
  assert.match(failed.error, /线上模型目录加载失败/);
  assert.deepEqual(failed.choices, []);
});

test("legacy deployments and missing folders reset filtering", () => {
  const legacy = modelCatalog({ modelAssets: local }, "SMT");
  assert.equal(legacy.online, false);
  assert.deepEqual(legacy.choices, local);
  assert.equal(modelCatalog(result, "removed").folder, "");
  assert.deepEqual(modelCatalog(result, "removed").choices, [smt, agv, all[5]]);
});
