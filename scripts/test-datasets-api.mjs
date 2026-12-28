// Use an isolated local Java API with BACKEND_URL in ALLOWED_ORIGINS.
// Set DATASETS_ADMIN to an external login JSON file. Allow the fixture origin
// http://127.0.0.1:18796 in RUNTIME_ALLOWED_ORIGINS (port via DATASETS_PORT).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const base = process.env.BACKEND_URL?.replace(/\/$/, "");
assert.match(base ?? "", /^http:\/\/127\.0\.0\.1:\d{1,5}$/, "Set BACKEND_URL to the local test API origin.");
assert.ok(process.env.DATASETS_ADMIN, "Set DATASETS_ADMIN to the local test login JSON path.");
const credentials = JSON.parse(readFileSync(process.env.DATASETS_ADMIN, "utf8").replace(/^\uFEFF/, ""));
assert.ok((credentials.identifier || credentials.email) && credentials.password, "Missing local test credentials.");
const port = Number(process.env.DATASETS_PORT ?? 18796);
assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535);
const sourceURL = `http://127.0.0.1:${port}/production`;
const projectName = `dataset-smoke-${randomUUID()}`;
const health = await fetch(`${base}/health`, { redirect: "error", signal: AbortSignal.timeout(10000) });
const { mode, checks } = await health.json();
assert.equal(mode, "api", "This smoke only supports a local Java API in api mode.");
assert.equal(checks.database, "up");

const items = [
  { line: "A 线", metrics: { count: 12 }, running: true },
  { line: "B 线", metrics: { count: 0 }, running: false },
];
const source = createServer((req, res) => {
  if (req.method !== "GET" || req.url !== "/production") return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ items, timestamp: new Date().toISOString(), unrelated: "never-publish" }));
});
let cookie;
let project;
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

async function verify() {
  const sourceInput = {
    name: "模拟产线接口", sourceType: "rest_polling",
    config: { url: sourceURL, intervalSeconds: 3, timeoutMs: 2000, credentialRef: null, timestampPath: "$.timestamp" },
  };
  const { dataSource } = await api(`${project}/data-sources`, "POST", sourceInput, 201);
  const datasets = `${project}/datasets`;
  const fields = [
    { key: "line", label: "产线", path: "$.line", type: "string" },
    { key: "count", label: "产量", path: "$.metrics.count", type: "number" },
    { key: "running", label: "运行中", path: "$.running", type: "boolean" },
  ];
  const input = { name: "班次产量", dataSourceId: dataSource.id, arrayPath: "$.items", fields };
  const expectedRows = [["A 线", 12, true], ["B 线", 0, false]];
  const preview = `${datasets}/preview`;
  const { sample } = await api(preview, "POST", input);
  assert.deepEqual(sample.rows, expectedRows);
  assert.equal(sample.totalRows, 2);
  assert.equal(sample.truncated, false);
  assert.ok(Number.isFinite(Date.parse(sample.sourceTimestamp)));
  const badType = { ...input, fields: [{ ...fields[0], type: "number" }] };
  assert.equal((await api(preview, "POST", badType, 422)).error, "dataset_type_mismatch");
  assert.equal((await api(preview, "POST", { ...input, arrayPath: "$.timestamp" }, 422)).error, "dataset_array_required");
  await api(datasets, "POST", { ...input, fields: [fields[0], { ...fields[1], key: "line" }] }, 400);
  assert.deepEqual((await api(datasets)).datasets, []);
  console.log("PASS typed preview, nested fields, invalid type and duplicate key rejection");

  const { dataset } = await api(datasets, "POST", input, 201);
  assert.equal((await api(datasets, "POST", input, 409)).error, "dataset_name_conflict");
  assert.ok(dataset.id && Number.isSafeInteger(dataset.revision));
  const path = `${datasets}/${encodeURIComponent(dataset.id)}`;
  const update = { ...input, name: "实时班次产量", revision: dataset.revision };
  const { dataset: saved } = await api(path, "PATCH", update);
  assert.ok(saved.revision > dataset.revision);
  assert.equal((await api(path, "PATCH", update, 409)).error, "revision_conflict");
  const list = async () => (await api(datasets)).datasets;
  const [reloaded] = await list();
  assert.equal(reloaded.id, dataset.id);
  assert.equal(reloaded.name, update.name);
  assert.deepEqual(reloaded.fields, fields);
  assert.equal(reloaded.usageCount, 0);
  assert.equal(reloaded.rows, undefined);
  const query = async () => (await api(`${path}/query`, "POST")).sample;
  const actual = await query();
  assert.deepEqual(actual.rows, expectedRows);
  assert.equal(actual.intervalSeconds, sourceInput.config.intervalSeconds);
  assert.deepEqual(actual.fields, fields.map(({ key, label, type }) => ({ key, label, type })));
  assert.ok(!JSON.stringify(actual).includes("never-publish"));
  items[0].metrics.count++;
  while (items.length < 33) items.push(items[1]);
  const refreshed = await query();
  assert.equal(refreshed.rows[0][1], 13);
  assert.equal(refreshed.rows.length, 32);
  assert.equal(refreshed.totalRows, 33);
  assert.equal(refreshed.truncated, true);
  console.log("PASS create, reload, revise, stale write rejection, live projection and row limit");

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
  const canvasPath = `${project}/canvas`;
  const patch = (expectedRevision, upsertNodes, status = 200) =>
    api(canvasPath, "PATCH", { expectedRevision, upsertNodes, deleteNodeIds: [] }, status);
  const { canvas } = await api(canvasPath);
  const wrongValue = { ...chart, dataBindingRefs: [`${ref}:line:running`] };
  assert.equal((await patch(canvas.revision, [wrongValue], 400)).error, "dataset_invalid_binding");
  await patch(canvas.revision, [table, chart]);
  const { canvas: reopened } = await api(canvasPath);
  for (const node of [table, chart]) {
    assert.deepEqual(reopened.nodes.find(n => n.id === node.id)?.dataBindingRefs, node.dataBindingRefs);
  }
  assert.ok(!JSON.stringify(reopened).includes("$.metrics.count"));
  assert.equal((await list())[0].usageCount, 2);
  const remove = (revision, status) => api(`${path}?revision=${revision}`, "DELETE", undefined, status);
  assert.equal((await remove(saved.revision, 409)).error, "dataset_in_use");
  const incompatible = { ...update, revision: saved.revision, fields: [fields[0], fields[2]] };
  assert.equal((await api(path, "PATCH", incompatible, 409)).error, "dataset_in_use");
  assert.equal((await list())[0].revision, saved.revision);
  await patch(reopened.revision, [table, chart].map(n => ({ ...n, dataBindingRefs: [] })));
  assert.equal((await list())[0].usageCount, 0);
  assert.equal((await remove(dataset.revision, 409)).error, "revision_conflict");
  assert.equal((await remove(saved.revision, 200)).deleted, true);
  assert.deepEqual(await list(), []);
  assert.equal((await api(`${path}/query`, "POST", undefined, 404)).error, "dataset_not_found");
  console.log("PASS shared table/chart binding, incompatible edits, reference protection, unbind and delete");
}

source.listen(port, "127.0.0.1");
await once(source, "listening");
try {
  await api("/auth/login", "POST", credentials);
  const { project: fixture } = await api("/projects", "POST", { name: projectName, projectType: "2d" }, 201);
  assert.match(fixture.id, /^[a-z0-9-]+$/i);
  project = `/projects/${fixture.id}`;
  await verify();
} finally {
  source.close();
  try {
    if (project) {
      const { project: fixture } = await api(project);
      assert.equal(fixture.name, projectName, "Refusing to delete renamed or unrelated project.");
      assert.equal((await api(project, "DELETE")).deletedProjectId, fixture.id);
      console.log("CLEANUP removed", project);
    }
  } finally {
    if (cookie) await api("/auth/logout", "POST", undefined, 204);
  }
}
