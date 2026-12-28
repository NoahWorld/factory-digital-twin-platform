import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("../src/project-transfer/archive.ts", import.meta.url))],
  bundle: true, write: false, platform: "browser", format: "esm",
});
const { readArchive, suggestName } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));

const sample = {
  id: "source", projectType: "2d", format: "dtwin-project-v1", name: "生产看板",
  document: { nodes: [{ id: "chart", dataBindingRefs: ["dataset:dataset1:x:y"] }] },
  files: [], assets: [], bindings: [], sources: [{ id: "rest" }], datasets: [{ id: "dataset1" }],
};
const file = data => new File([JSON.stringify(data)], "生产看板.dtproject");

test("editable 2D and 3D imports preserve fields including bindings and attached files for server validation", async () => {
  assert.deepEqual(await readArchive(file(sample), ["2d"]), sample);
  const scene = { ...sample, projectType: "3d", document: { instances: [] }, files: [{ id: "model1" }] };
  assert.deepEqual(await readArchive(file(scene), ["3d"]), scene);
  await assert.rejects(readArchive(file(scene), ["2d"]), /模块权限/);
});

test("runtime packages, missing files, broken JSON and wrong document kind are rejected before upload", async () => {
  await assert.rejects(readArchive(new File(["{}"], "离线.dtwin"), ["2d"]), /只用于播放/);
  await assert.rejects(readArchive(file({ ...sample, files: null }), ["2d"]), /资源清单/);
  await assert.rejects(readArchive(new File(["{"], "错误.dtproject"), ["2d"]), /不完整/);
  await assert.rejects(readArchive(file({ ...sample, projectType: "3d" }), ["3d"]), /项目内容/);
  await assert.rejects(readArchive(file({ ...sample, format: "dtwin-runtime" }), ["2d"]), /无法识别/);
});

test("an empty or oversized archive is rejected without reading it", async () => {
  for (const size of [0, 80 * 1024 * 1024 + 1]) {
    await assert.rejects(readArchive({ name: "模型.dtproject", size, text: () => assert.fail() }, ["3d"]), /80 MiB/);
  }
});

test("project and template name suggestions preserve suffix and never split a surrogate pair", () => {
  assert.equal(suggestName("生产看板", " 副本"), "生产看板 副本");
  assert.equal(suggestName("甲".repeat(96) + "📈图表", " 导入"), "甲".repeat(96) + " 导入");
  assert.equal(suggestName("甲".repeat(79) + "📈", "", 80), "甲".repeat(79));
});
