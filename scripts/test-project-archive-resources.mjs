// Run only against a disposable loopback Java API and its loopback S3 fixture.
// BACKEND_URL must be an allowed origin. DATASETS_ADMIN is an external login JSON path.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const base = process.env.BACKEND_URL?.replace(/\/$/, "");
const loopback = /^http:\/\/127\.0\.0\.1:\d{1,5}$/;
assert.match(base ?? "", loopback);
assert.ok(process.env.DATASETS_ADMIN);
const credentials = JSON.parse(readFileSync(process.env.DATASETS_ADMIN, "utf8").replace(/^\uFEFF/, ""));
const health = await fetch(base + "/health", { redirect: "error", signal: AbortSignal.timeout(10000) });
const { mode, checks } = await health.json();
assert.equal(mode, "api");
assert.equal(checks.database, "up");

const created = new Map();
const prefix = "archive-test-" + randomUUID();
let cookie;
async function api(path, method = "GET", body, expected = 200) {
  const raw = Buffer.isBuffer(body);
  const response = await fetch(base + "/api/v1" + path, {
    method, redirect: "manual", signal: AbortSignal.timeout(15000),
    headers: {
      Origin: base,
      ...(cookie && { Cookie: cookie }),
      ...(body !== undefined && { "Content-Type": raw ? "application/octet-stream" : "application/json" }),
    },
    body: raw ? body : JSON.stringify(body),
  });
  const request = response.headers.get("x-request-id");
  assert.ok(request);
  if (expected === 302 && response.status === 302) {
    const url = new URL(response.headers.get("location"));
    assert.match(url.origin, loopback, "Object store must be local.");
    const content = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
    assert.equal(content.status, 200);
    return Buffer.from(await content.arrayBuffer());
  }
  const result = response.status === 204 ? null : await response.json();
  assert.equal(response.status, expected, [
    method, path, response.status, result?.error, result?.message, "request=" + request,
  ].join(" "));
  if (path === "/auth/login") {
    cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
  }
  return result;
}

async function create(path, suffix, extra) {
  const name = prefix + "-" + suffix;
  const { project } = await api(path, "POST", { name, ...extra }, 201);
  assert.match(project.id, /^[a-z0-9-]+$/i);
  assert.equal(project.name, name);
  assert.ok(!created.has(project.id));
  created.set(project.id, name);
  return "/projects/" + project.id;
}

async function verify(projectType, bytes) {
  const canvas = projectType === "2d";
  const kind = canvas ? "image" : "model";
  const file = canvas ? "test.png" : "wall.glb";
  const document = canvas ? "canvas" : "scene";
  const source = await create("/projects", projectType, { projectType });
  const endpoint = "/" + kind + "-assets";
  const uploaded = await api(source + endpoint + "?filename=" + file, "POST", bytes, 201);
  const original = uploaded[kind + "Asset"];
  const checksum = createHash("sha256").update(bytes).digest("hex");
  assert.equal(original.sha256, checksum);
  const id = randomUUID();
  const patch = canvas ? {
    upsertNodes: [{
      id, type: "image", x: 24, y: 24, width: 300, height: 200, zIndex: 1,
      props: { alt: "测试图", fit: "cover", backgroundColor: "#071525", borderColor: "#286783", borderRadius: 10 },
      resourceRefs: [original.id], dataBindingRefs: [],
    }],
    deleteNodeIds: [],
  } : {
    upsertInstances: [{
      id, assetId: null, label: "测试墙体", modelAssetId: original.id, renderMode: "interactive",
      sortOrder: 0, visible: true, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    }],
    deleteInstanceIds: [],
  };
  await api(source + "/" + document, "PATCH", { expectedRevision: 0, ...patch });
  const archive = await api(source + "/export");
  assert.equal(archive.format, "dtwin-project-v1");
  assert.equal(archive.files.length, 1);
  const [payload] = archive.files;
  assert.equal(payload.id, original.id);
  assert.equal(payload.kind, kind);
  assert.equal(payload.filename, file);
  assert.equal(payload.sha256, checksum);
  assert.equal(payload.byteSize, bytes.length);
  assert.deepEqual(Buffer.concat(payload.chunks.map(part => Buffer.from(part, "base64"))), bytes);
  assert.deepEqual(Object.keys(payload).sort(), ["byteSize", "chunks", "filename", "id", "kind", "sha256"]);
  const refs = doc => canvas ? doc.nodes[0].resourceRefs[0] : doc.instances[0].modelAssetId;
  assert.equal(refs(archive.document), original.id);

  const copy = await create(source + "/copy", kind + "-copy");
  const restored = await create("/projects/import", kind + "-import", { archive });
  const ids = new Set();
  for (const target of [source, copy, restored]) {
    const doc = (await api(target + "/" + document))[document];
    const ref = refs(doc);
    assert.ok(ref);
    assert.equal((canvas ? doc.nodes : doc.instances)[0].id, id);
    if (target === source) assert.equal(ref, original.id);
    assert.ok(!ids.has(ref), "Each project must own its uploaded resource.");
    ids.add(ref);
    const data = await api(target + endpoint + "/" + ref + "/content", "GET", undefined, 302);
    assert.deepEqual(data, bytes);
  }
  console.log("PASS", projectType, kind, "export, copy, import, independent IDs, references and downloaded bytes");

  for (const fault of ["checksum", "reference"]) {
    const bad = structuredClone(archive);
    const name = prefix + "-" + kind + "-" + fault;
    if (fault === "checksum") bad.files[0].sha256 = "0".repeat(64);
    else if (canvas) bad.document.nodes[0].resourceRefs[0] = randomUUID();
    else bad.document.instances[0].modelAssetId = randomUUID();
    const failure = await api("/projects/import", "POST", { name, archive: bad }, 400);
    assert.equal(failure.error, fault === "checksum" ? "invalid_input" : "invalid_resource_reference");
    const { projects } = await api("/projects");
    assert.ok(!projects.some(p => p.name === name), "A failed import left a project behind.");
  }
  assert.equal(refs((await api(source + "/" + document))[document]), original.id);
  console.log("PASS", projectType, "invalid checksum and unresolved reference roll back without changing source");
}

try {
  await api("/auth/login", "POST", credentials);
  await verify("2d", readFileSync(new URL("../apps/web/public/og-factory-twin.png", import.meta.url)));
  await verify("3d", readFileSync(new URL("../apps/web/public/models/workshop/wall.f6ed521987a6.glb", import.meta.url)));
} finally {
  try {
    for (const [id, name] of [...created].reverse()) {
      const path = "/projects/" + id;
      assert.equal((await api(path)).project.name, name, "Refusing to remove an unrelated or renamed project.");
      assert.equal((await api(path, "DELETE")).deletedProjectId, id);
    }
    console.log("CLEANUP removed", created.size, "temporary projects");
  } finally {
    if (cookie) await api("/auth/logout", "POST", undefined, 204);
  }
}
