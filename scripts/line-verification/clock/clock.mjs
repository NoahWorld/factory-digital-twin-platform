import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const F = process.env.F;
const { stores, launchJava, checkTools, secret } = await import(pathToFileURL(F + '/scripts/line-sources/stores.mjs'));
const output = resolve(process.argv[2] || 'run-' + Date.now());
mkdirSync(output);
const save = (file, data) =>
  writeFileSync(output + '/' + file, typeof data === 'string' ? data : JSON.stringify(data, null, 2));
const log = (file, data) => appendFileSync(output + '/' + file, JSON.stringify(data) + '\n');
const tools = checkTools(),
  remove = [],
  host = '127.0.0.1',
  origin = 'http://' + host + ':18979',
  upstream = 'http://' + host + ':18980';
let end = false;
async function finish() {
  if (end) return;
  end = true;
  for (const clean of remove.reverse()) {
    try {
      await clean();
    } catch (e) {
      console.error('清理失败', e);
      process.exitCode = 1;
    }
  }
}
process.once('SIGINT', async () => {
  await finish();
  process.exit(130);
});
process.once('SIGTERM', async () => {
  await finish();
  process.exit(143);
});
async function http(port, fn) {
  const s = createServer(fn).listen(port, host);
  await once(s, 'listening');
  remove.push(() => {
    s.closeAllConnections();
    s.close();
  });
}
async function configure({ api, env }) {
  let cookie = '';
  async function call(path, data, method = data ? 'POST' : 'GET', extra = {}) {
    const binary = Buffer.isBuffer(data);
    const res = await fetch(api + '/api/v1' + path, {
      method,
      body: binary ? data : JSON.stringify(data),
      redirect: 'error',
      headers: { Origin: origin, 'Content-Type': binary ? 'model/gltf-binary' : 'application/json', cookie, ...extra },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw Error(method + ' ' + path + ' ' + res.status + ' ' + (await res.text()).slice(0, 400));
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    return res.json();
  }
  await call('/auth/bootstrap', { displayName: '模拟数采', email: 'measure@local.test', password: secret() }, 'POST', {
    'X-Bootstrap-Token': env.BOOTSTRAP_TOKEN,
  });
  const { project } = await call('/projects', { name: 'SMT-U2 多源运行状态验证', projectType: '3d' });
  const base = '/projects/' + project.id;
  const { asset } = await call(base + '/assets', {
    assetId: 'smt-07',
    assetType: 'equipment',
    name: 'SMT-U2 AOI',
    modelNode: null,
    metadata: { simulated: true },
  });
  const sources = {};
  for (const [key, name] of [
    ['passed', 'AOI 合格数'],
    ['total', 'AOI 检测数'],
  ]) {
    const { dataSource } = await call(base + '/data-sources', {
      name,
      sourceType: 'rest_polling',
      config: {
        url: upstream + '/' + key,
        timestampPath: '$.timestamp',
        credentialRef: null,
        intervalSeconds: 1,
        timeoutMs: 5000,
      },
    });
    await call(base + '/assets/' + asset.id + '/data-bindings', {
      dataSourceId: dataSource.id,
      metricKey: key,
      sourcePath: '$.value',
      valueType: 'number',
      unit: null,
      staleAfterSeconds: 5,
    });
    sources[key] = dataSource.id;
  }
  return { cookie, url: api + '/api/v1' + base + '/assets/' + asset.id + '/runtime-state', sources };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let upstreamData = {};
async function test() {
  const local = await stores(remove);
  Object.assign(local.env, { ALLOWED_ORIGINS: origin, RUNTIME_ALLOWED_ORIGINS: upstream });
  await http(18980, (req, res) => {
    const m = upstreamData[req.url.slice(1)];
    if (!m) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(m));
  });
  await launchJava(tools, local, [], remove);
  const { cookie, url, sources } = await configure(local);
  const proc = spawn(tools.java, ['-Xmx384m', '-jar', tools.jar], {
    cwd: import.meta.dirname,
    env: {
      HOME: process.env.HOME,
      PATH: process.env.PATH,
      LANG: 'en_US.UTF-8',
      ...local.env,
      PORT: '0',
      TWIN_MODE: 'collector',
      TWIN_SOURCE_PROFILES: '[]',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const ended = once(proc, 'exit');
  remove.push(async () => {
    if (proc.exitCode == null && !proc.signalCode) proc.kill();
    await ended;
  });
  let tail = '';
  for (const stream of [proc.stdout, proc.stderr]) stream.on('data', (d) => (tail = (tail + d).slice(-650)));
  const result = [];
  for (const [k, delay] of [0, 900, 12000, 0].entries()) {
    const t = Date.now();
    upstreamData = {
      total: { timestamp: new Date(t).toISOString(), value: 400 + k * 10 },
      passed: { timestamp: new Date(t - delay).toISOString(), value: 396 + k * 10 },
    };
    let ok = false,
      last;
    for (let i = 0; i < 70; i++) {
      if (proc.exitCode !== null) throw Error('collector failed ' + tail);
      const r = await fetch(url, { headers: { Origin: origin, cookie }, redirect: 'error' });
      const data = await r.json();
      last = [r.status, data.error, data.message];
      if (r.ok) {
        const rt = data.runtimeState;
        if (rt.values.total === upstreamData.total.value && rt.values.passed === upstreamData.passed.value) {
          assert.notEqual(delay, 12000);
          assert.equal(rt.metrics.length, 2);
          for (const m of rt.metrics) {
            assert.equal(m.sourceId, sources[m.metricKey]);
            assert.equal(Date.parse(m.timestamp), Date.parse(upstreamData[m.metricKey].timestamp));
            assert.equal(m.quality, 'good');
          }
          ok = true;
        }
      } else if (delay === 12000 && r.status === 503 && data.error === 'runtime_stale' && i >= 5) ok = true;
      else if (!['runtime_pending', 'runtime_stale'].includes(data.error)) throw Error(JSON.stringify(last));
      if (ok) {
        result.push({ k, delay, submitted: upstreamData, status: r.status, response: data });
        console.log(k, delay, r.status, data.error || 'good');
        break;
      }
      await sleep(200);
    }
    if (!ok) throw Error('验证失败 ' + k + JSON.stringify(last));
  }
  save('clock.json', result);
}
try {
  await test();
} finally {
  await finish();
}
