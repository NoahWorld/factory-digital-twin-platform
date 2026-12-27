const fs = require('node:fs'),
  assert = require('node:assert/strict');
const { origin, api, cookie } = JSON.parse(fs.readFileSync(__dirname + '/../session.json'));
assert.equal(origin, 'http://127.0.0.1:18970');
assert.equal(new URL(api).hostname, '127.0.0.1');
async function call(path, body, method = body ? 'POST' : 'GET') {
  const binary = Buffer.isBuffer(body);
  const r = await fetch(api.replace(/\/$/, '') + '/api/v1' + path, {
    headers: { Origin: origin, Cookie: cookie, 'Content-Type': binary ? 'model/gltf-binary' : 'application/json' },
    method,
    body: binary ? body : JSON.stringify(body),
    redirect: 'error',
  });
  if (!r.ok) throw Error(r.status + ' ' + path + ' ' + (await r.text()).slice(0, 340));
  if (r.status !== 204) return r.json();
}
const save = (file, data) => fs.writeFileSync(__dirname + '/' + file + '.json', JSON.stringify(data, null, 2));
async function own(projectType, name) {
  const file = __dirname + '/' + projectType + '.json';
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file)).id;
  const { project } = await call('/projects', { name, projectType });
  save(projectType, { id: project.id, name });
  return project.id;
}
module.exports = { assert, origin, api, cookie, call, save, own };
