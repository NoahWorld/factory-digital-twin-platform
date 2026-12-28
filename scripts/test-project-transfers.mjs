// Run only against an isolated local API. DATASETS_ADMIN points to the test login JSON.
// Allow http://127.0.0.1:18797 in RUNTIME_ALLOWED_ORIGINS. No live connection is necessary.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
const base = process.env.BACKEND_URL?.replace(/\/$/, "");
assert.match(base ?? "", /^http:\/\/127\.0\.0\.1:\d{1,5}$/, "Set BACKEND_URL to the local test API origin.");
assert.ok(process.env.DATASETS_ADMIN, "Set DATASETS_ADMIN to the local test login JSON path.");
const credentials = JSON.parse(readFileSync(process.env.DATASETS_ADMIN, "utf8").replace(/^\uFEFF/, ""));
assert.ok((credentials.identifier || credentials.email) && credentials.password, "Missing local test credentials.");

const slug = "archive-" + randomUUID();
const created = new Set();
// Publication snapshots and test logins cannot be deleted by the API.
const disposable = process.env.TRANSFER_DISPOSABLE_DB === "1";
let cookie, template, product, published;
async function api(path, method = "GET", body, expected = 200) {
  const response = await fetch(`${base}/api/v1${path}`, {
    method, redirect: "error", signal: AbortSignal.timeout(15000),
    headers: {
      Origin: base,
      ...(cookie && { Cookie: cookie }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = response.status === 204 ? null : await response.json();
  const requestId = response.headers.get("x-request-id");
  assert.ok(requestId, `Missing request ID on ${method} ${path}`);
  assert.equal(response.status, expected, [
    method, path, response.status, value?.error, value?.message, `request=${requestId}`,
  ].join(" "));
  if (expected >= 400) assert.ok(value.error, "Expected a structured error");
  if (path === "/auth/login") {
    cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie, "No login cookie");
  }
  return value;
}


async function make(path, extra) {
  const { project } = await api(path, "POST", { name: slug, ...extra }, 201);
  assert.equal(project.name, slug);
  created.add(project.id);
  return "/projects/" + project.id;
}

try {
  await api("/auth/login", "POST", credentials);
  const project = await make("/projects", { projectType: "2d" });
  const sourceInput = {
    name: "工位接口", sourceType: "rest_polling",
    config: { url: "http://127.0.0.1:18797/stations?session=discard-me", intervalSeconds: 5,
      timeoutMs: 2000, credentialRef: null, timestampPath: null },
  };
  const { dataSource } = await api(project + "/data-sources", "POST", sourceInput, 201);
  product = await api("/equipment/products", "POST", { name: slug, revision: 0, modelId: "",
    attributes: [{ key: "qty", label: "产量", type: "number", unit: "件" }] });
  const asset = await api("/equipment" + project + "/instances", "POST",
    { productId: product.id, name: "贴片", assetId: "SMT-01" });
  const { dataBinding } = await api(project + "/assets/" + asset.id + "/data-bindings", "POST", {
    dataSourceId: dataSource.id, metricKey: "qty", sourcePath: "$.items[0].qty",
    valueType: "number", unit: "件", staleAfterSeconds: 10,
  }, 201);
  const { dataset } = await api(project + "/datasets", "POST", {
    dataSourceId: dataSource.id, name: "产量", arrayPath: "$.items",
    fields: [{ key: "line", label: "工位", path: "$.station", type: "string" },
      { key: "count", label: "数量", path: "$.qty", type: "number" }],
  }, 201);
  const ref = `dataset:${dataset.id}`;
  const table = {
    id: randomUUID(), type: "data-table", x: 20, y: 20, width: 500, height: 350, zIndex: 1,
    resourceRefs: [], dataBindingRefs: [ref],
    props: {
      title: "工位监控", columns: ["工位", "数量"], rows: [["示例", "1"]], highlightColumn: 1,
      textColor: "#eafaff", accentColor: "#46e3b7", fillColor: "#0b2638", borderColor: "#286783", sample: true,
    },
  };
  const chart = {
    id: randomUUID(), type: "bar-chart", x: 560, y: 20, width: 500, height: 350, zIndex: 2,
    resourceRefs: [], dataBindingRefs: [`${ref}:line:count`],
    props: { title: "产量", unit: "件", color: "#46e3b7", categories: ["一", "二"], values: [1, 2] },
  };

  const save = (path, expectedRevision, upsertNodes) => api(path + "/canvas", "PATCH",
    { expectedRevision, upsertNodes, deleteNodeIds: [] });
  await save(project, 0, [table, chart]);
  const archive = await api(project + "/export");
  assert.equal(archive.format, "dtwin-project-v1");
  assert.ok(!JSON.stringify(archive).includes("discard-me"));
  const { template: saved } = await api("/project-templates", "POST",
    { name: slug, projectId: archive.id }, 201);
  template = saved;
  const tpl = "/project-templates/" + saved.id;
  const clone = await make(project + "/copy", {});
  const imported = await make("/projects/import", { archive });
  const instantiate = await make(tpl + "/create", { revision: 1 });
  for (const path of [clone, imported, instantiate]) {
    const { dataSources: [source] } = await api(path + "/data-sources");
    const { datasets: [mapped] } = await api(path + "/datasets");
    const { assets: [machine] } = await api(path + "/assets");
    assert.notEqual(machine.id, asset.id);
    assert.equal(machine.productId, product.id);
    const { dataBindings: [metric] } = await api(path + "/assets/" + machine.id + "/data-bindings");
    assert.notEqual(metric.id, dataBinding.id);
    assert.equal(metric.dataSourceId, source.id);
    assert.equal(mapped.dataSourceId, source.id);
    assert.notEqual(source.id, dataSource.id);
    assert.notEqual(mapped.id, dataset.id);
    assert.equal(mapped.usageCount, 2);
    assert.equal(source.needsReview, true);
    assert.equal((await api(path + "/datasets/" + mapped.id + "/query", "POST", undefined, 409)).error, "source_review_required");
    const { canvas } = await api(path + "/canvas");
    assert.deepEqual(canvas.nodes.map(n => n.dataBindingRefs[0]),
      ["dataset:" + mapped.id, "dataset:" + mapped.id + ":line:count"]);
    const node = canvas.nodes[0];
    await save(path, canvas.revision, [{ ...node, x: 100 }]);
    assert.equal((await api(path + "/canvas")).canvas.nodes[0].x, 100);
    if (disposable && path === imported) {
      const versions = path + "/publications";
      const { draftHash } = await api(versions + "/draft");
      const { versionId } = await api(versions, "POST", { title: slug, expectedDraftHash: draftHash }, 201);
      published = path;
      const state = versions + "/" + versionId + path + "/assets/" + machine.id + "/runtime-state";
      assert.equal((await api(state, "GET", undefined, 409)).error, "source_review_required");
    }
    const confirmed = await api(path + "/data-sources/" + source.id, "PATCH", sourceInput);
    assert.ok(!confirmed.dataSource.needsReview);
  }
  assert.equal((await api(project + "/canvas")).canvas.nodes[0].x, 20);
  console.log("PASS copy/import/template, sources held for review, asset/product, binding, dataset, edit isolation");
  template = (await api(tpl, "PATCH", { revision: 1, name: slug + "-2", projectId: imported.split("/").pop() })).template;
  await api(tpl, "PATCH", { revision: 1, name: "stale" }, 409);
  await api(tpl + "/create", "POST", { revision: 1, name: slug }, 409);
  await api(tpl + "?revision=1", "DELETE", undefined, 409);
  const newer = await make(tpl + "/create", { revision: 2 });
  assert.equal((await api(newer + "/canvas")).canvas.nodes[0].x, 100);
  assert.ok((await api("/project-templates")).items.some(x => x.id === saved.id && x.revision === 2));
  const size = (await api("/projects")).projects.length;
  const bad = structuredClone(archive);
  bad.document.nodes[0].dataBindingRefs = ["dataset:missing"];
  await api("/projects/import", "POST", { name: slug, archive: bad }, 400);
  await api("/projects/import", "POST", { name: slug, archive: { ...archive, format: "dtwin" } }, 400);
  assert.equal((await api("/projects")).projects.length, size);
  console.log("PASS stale edits, stale deletion, snapshot replacement and rollback on broken references");
  const large = structuredClone(archive);
  large.document.nodes = Array.from({ length: 101 }, (_, i) => ({ ...table, id: randomUUID(), zIndex: i + 1 }));
  const many = await make("/projects/import", { archive: large });
  assert.equal((await api(many + "/canvas")).canvas.nodes.length, 101);
  const scene = await make("/projects", { projectType: "3d" });
  await api(scene + "/scene", "PATCH", { expectedRevision: 0, linked2dProjectId: archive.id,
    upsertInstances: [], deleteInstanceIds: [] });
  const sceneCopy = await make(scene + "/copy", {});
  assert.equal((await api(sceneCopy + "/scene")).scene.linked2dProjectId, archive.id);
  await api(tpl, "PATCH", { name: slug, revision: 2, projectId: scene.split("/").pop() }, 400);
  const inactive = structuredClone(archive);
  inactive.sources[0].body.config.url = "https://example.invalid/stations";
  const dormant = await make("/projects/import", { archive: inactive });
  const { dataSources: [review] } = await api(dormant + "/data-sources");
  const sourcePath = dormant + "/data-sources/" + review.id;
  assert.equal((await api(sourcePath + "/probe", "POST", undefined, 409)).error, "source_review_required");
  assert.equal((await api(sourcePath, "PATCH", inactive.sources[0].body, 403)).error, "source_origin_denied");
  assert.equal((await api(dormant + "/data-sources")).dataSources[0].needsReview, true);
  await api(tpl + "?revision=abc", "DELETE", undefined, 400);
  console.log("PASS blocked sampling and unauthorized source cannot activate");
  if (disposable) {
    const adminCookie = cookie;
    try {
      const loginName = "user" + randomUUID().slice(0, 8);
      const password = randomUUID() + "M#7";
      const { user } = await api("/users", "POST", { loginName, email: loginName + "@example.test",
        displayName: "工程测试用户", password, role: "delivery_manager", modules: ["2d"] }, 201);
      await api(project + "/members/" + user.id, "PUT", { role: "viewer" });
      cookie = undefined;
      await api("/auth/login", "POST", { identifier: loginName, password });
      assert.deepEqual((await api("/project-templates")).items, []);
      await api(tpl + "/create", "POST", { revision: 2, name: slug }, 409);
      await api(tpl + "?revision=2", "DELETE", undefined, 409);
      await api(project + "/export", "GET", undefined, 403);
      await api(project + "/copy", "POST", { name: slug }, 403);
      await api("/projects/import", "POST", { name: slug,
        archive: { ...archive, projectType: "3d", document: { instances: [], settings: {} } } }, 403);
      await api("/auth/logout", "POST", undefined, 204);
      console.log("PASS second account cannot read, instantiate or delete personal template; source edit and module checks");
    } finally {
      cookie = adminCookie;
    }
  }
  console.log("PASS >100 nodes in one revision, linked 3D scene, incompatible template type rejected");
} finally {
  if (template) await api("/project-templates/" + template.id + "?revision=" + template.revision, "DELETE", undefined, 204);
  for (const id of Array.from(created).reverse()) {
    const path = "/projects/" + id;
    assert.equal((await api(path)).project.name, slug);
    if (path === published) {
      assert.equal((await api(path, "DELETE", undefined, 409)).error, "project_has_publications");
      console.log("PASS paused publication retains its disabled source, deletion protection enforced");
    } else await api(path, "DELETE");
  }
  if (product && !published) await api("/equipment/products/" + product.id + "?revision=1", "DELETE");
  if (cookie) await api("/auth/logout", "POST", undefined, 204);
}
