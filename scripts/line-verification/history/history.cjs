const fs = require('node:fs'),
  { join } = require('node:path'),
  { pathToFileURL } = require('node:url'),
  { execFileSync } = require('node:child_process'),
  { randomUUID, createHash } = require('node:crypto'),
  assert = require('node:assert/strict');
const session = JSON.parse(fs.readFileSync(process.argv[2] || join(__dirname, '../session.json')));
const { pg, api, origin, cookie } = session;
for (const url of [api, origin]) assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(url));
const file = (name) => join(__dirname, name),
  write = (p, o) => fs.writeFileSync(file(p), JSON.stringify(o, null, 2));
const digest = (a) => createHash('sha256').update(a).digest('hex');
const docker = (args, input) => execFileSync('docker', args, { encoding: 'utf8', input, maxBuffer: 16 * 1024 * 1024 });
assert.match(
  process.env.DOCKER_HOST || docker(['context', 'inspect', '--format', '{{(index .Endpoints "docker").Host}}']),
  /^unix:\/\/\//,
);
assert.match(pg, /^[a-f0-9]{64}$/);
assert.equal(
  docker([
    'inspect',
    '--format',
    '{{index .Config.Labels "factory-twin.line-sources"}}|{{.Config.Image}}|{{index .HostConfig.Tmpfs "/var/lib/postgresql/data"}}',
    pg,
  ]).trim(),
  'local|postgres:17-alpine|rw,size=256m',
);
assert.match(docker(['port', pg, '5432']), /^127\.0\.0\.1:\d+\s*$/);
const sql = (q) =>
  docker(['exec', '-i', pg, 'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-U', 'twin', '-d', 'factory_twin'], q);
const project = randomUUID(),
  version = randomUUID(),
  frameId = 'SMT01',
  route = '/plant-projects/' + project + '/runs';
const log = [];
const request = async (path, body) => {
  const res = await fetch(api + '/api/v1' + path, {
    headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' },
    redirect: 'error',
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(res.status, 200, path);
  if (path != '/auth/me') log.push({ method: body ? 'POST' : 'GET', path, status: res.status });
  return res.json();
};
const lit = (s) => "'" + String(s).replaceAll("'", "''") + "'",
  j = (x) => lit(JSON.stringify(x)) + '::jsonb';
async function main() {
  const lib = await import(pathToFileURL(join(process.env.F, 'apps/web/src/plant/line.ts')));
  const report = JSON.parse(fs.readFileSync(file('statistics.json')));
  assert.equal(report.engine, digest(fs.readFileSync(join(process.env.F, 'apps/web/src/plant/line.ts'))));
  const id = (await request('/auth/me')).user.id;
  assert.match(id, /^[\w-]+$/);
  const frames = [
    {
      id: frameId,
      controller: true,
      name: 'SMT-01',
      path: 'SMT-01 / 本地仿真取样',
      hasModel: false,
      objects: lib.stations.map((s) => ({
        id: s.id,
        name: s.label,
        type: s.id === 'unloader' ? 'Drain' : s.id === 'loader' ? 'Source' : 'Station',
        parameters: [{ key: 'ProcTime', value: String(s.cycle), unit: 's' }],
      })),
    },
  ];
  const labels = { loaded: '累计上板（块）', out: '累计下板（块）', inLine: '在制（块）' };
  for (const [id, name] of Object.entries(labels))
    frames[0].objects.push({ id, name, type: 'Variable', parameters: [] });
  const rows = report.records.slice(0, 3).map((r, i) => {
    assert.equal(digest(fs.readFileSync(file(r.relpath))), r.sha256);
    const run = lib.simulate(r.settings),
      checks = Array.from({ length: 481 }, (_, i) => lib.atTime(run, 60 * i));
    assert.equal(checks.at(-1).out, r.count);
    const channels = lib.stations.flatMap((s) =>
      ['state', 'count'].map((kind) => ({
        frameId,
        objectId: s.id,
        kind,
        points: checks.map((c) => [c.t, kind === 'count' ? c.first[s.id] + c.count[s.id] : lib.phases[c.state[s.id]]]),
      })),
    );
    for (const objectId of Object.keys(labels))
      channels.push({ frameId, objectId, kind: 'variable', points: checks.map((c) => [c.t, c[objectId]]) });
    const changes = ['placer', 'aoi']
      .filter((k) => r.settings[k] !== report.records[0].settings[k])
      .map((k) => ({ frameId, objectId: k, key: 'ProcTime', value: r.settings[k] }));
    const time = new Date(Date.parse(report.date) - [100, 50, 0][i] * 86400000);
    return {
      id: randomUUID(),
      name: r.name,
      createdAt: time.toISOString(),
      changes,
      result: {
        warnings: ['本地模拟样本 · 记录日期为测试设定，非现场数据'],
        scopes: [
          {
            frameId,
            seconds: 28800,
            outputs: [{ frameId, objectId: 'unloader', count: r.count }],
            dynamics: { step: 60, channels },
          },
        ],
      },
    };
  });
  const input = JSON.stringify({ frames, rows });
  fs.writeFileSync(file('simulation.json'), input);
  sql(`BEGIN;
 INSERT INTO plant_projects(id,tenant_id,name) SELECT '${project}',tenant_id,'SMT-01 · 本地跨期模拟' FROM users WHERE id=${lit(id)};
 INSERT INTO plant_project_members(tenant_id,project_id,user_id,role) SELECT tenant_id,'${project}',id,'owner' FROM users WHERE id=${lit(id)};
 INSERT INTO plant_versions(id,project_id,version,filename,object_key,source_bytes,status,stage,message,frames,created_at)
 VALUES ('${version}','${project}',1,'本地仿真取样.json','isolated-json/${version}',${Buffer.byteLength(input)},'ready','ready','本地模拟样本',${j(frames)},${lit(rows[0].createdAt)});
 ${rows
   .map(
     (r) => `INSERT INTO plant_runs(id,version_id,frame_id,seconds,changes,status,stage,message,result,created_at)
 VALUES ('${r.id}','${version}','all',28800,${j(r.changes)},'ready','ready','本地仿真 · ${r.name} · 模拟日期',${j(r.result)},${lit(r.createdAt)});`,
   )
   .join('\n')}
 COMMIT;\n`);
  const list = (await request(route + '?version=1')).runs;
  assert.deepEqual(
    list.map((r) => r.id),
    rows.map((r) => r.id).reverse(),
  );
  const verified = [];
  for (const r of rows) {
    const item = (await request(route + '/' + r.id)).run;
    assert.deepEqual(item.result, r.result);
    assert(Math.abs(Date.parse(item.createdAt) - Date.parse(r.createdAt)) < 1000);
    const match = (await request(route + '/match', { version: 1, frameId: 'all', seconds: 28800, changes: r.changes }))
      .run;
    assert.equal(match.id, r.id);
    assert.deepEqual(match.result, item.result);
    const c = item.result.scopes[0].dynamics.channels;
    const hourly = c
      .find((x) => x.objectId === 'out' && x.kind === 'variable')
      .points.filter(([t]) => t > 0 && t % 3600 === 0)
      .map((p) => p[1]);
    assert.deepEqual(hourly, report.records.find((x) => x.name === r.name).hourly);
    verified.push({
      id: item.id,
      name: r.name,
      simulatedCreatedAt: item.createdAt,
      channels: c.length,
      points: c.reduce((n, x) => n + x.points.length, 0),
      hourly,
    });
  }
  assert.equal(
    (await request(route + '/match', { version: 1, frameId: 'all', seconds: 28799, changes: [] })).run,
    null,
  );
  const select = `SELECT * FROM plant_runs WHERE version_id='${version}'`;
  const archive = sql(`COPY (${select} ORDER BY id) TO STDOUT WITH (FORMAT csv, HEADER true);\n`);
  const path = file('plant-runs.csv');
  fs.writeFileSync(path, archive);
  const restored = sql(
    `BEGIN;
 CREATE TEMP TABLE restored_runs (LIKE plant_runs) ON COMMIT DROP;
 COPY restored_runs FROM STDIN WITH (FORMAT csv, HEADER true);
`.trimEnd() +
      '\n' +
      fs.readFileSync(path, 'utf8') +
      '\\.\n' +
      `
 SELECT count(*) FROM restored_runs;
 SELECT count(*) FROM ((${select} EXCEPT ALL SELECT * FROM restored_runs) UNION ALL (SELECT * FROM restored_runs EXCEPT ALL ${select})) d;
 COMMIT;\n`,
  ).trim();
  assert.equal(restored, '3\n0');
  write('history-check.json', {
    checkedAt: new Date(),
    scope: '仅仿真历史数据。标记时间均为模拟日期，不能证明已留存三个月。',
    project,
    version,
    log,
    verified,
    archive: { filename: 'plant-runs.csv', sha256: digest(archive), recordsRestored: 3, different: 0 },
  });
  console.log(
    '核验通过',
    verified.map((x) => [x.name, x.points]),
    '恢复 3 行，差异 0',
  );
}
main().catch((e) => {
  console.error(e.message.slice(0, 420));
  process.exitCode = 1;
});
