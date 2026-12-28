import assert from 'node:assert/strict';
import { changeTwinProtocol, startTwinSourcePreview, twinSourceLabel } from '../src/twin/twin-source-preview';
import { emptyTwinDriveConfig, twinApiConnectionErrors } from '../../../shared/twin-drive';
import { parseTwinDriveConfig } from '../src/twin/twin-config-json';

const base = emptyTwinDriveConfig().connection;
const mqtt = { ...base, protocol: 'mqtt', url: 'mqtt://factory.local:1883', credentialRef: 'line_1-A', topic: '现场/line1/speed' };
const jdbc = { ...base, protocol: 'jdbc', url: 'jdbc:postgresql://localhost:5432/factory', credentialRef: 'reader', view: 'factory.latest_reading' };
const parse = connection => parseTwinDriveConfig({ ...emptyTwinDriveConfig(), connection });
const invalid = (connection, changes) => {
  const modified = { ...connection, ...changes };
  assert.ok(twinApiConnectionErrors(modified).length, JSON.stringify(changes));
  assert.throws(() => parse(modified));
};

for (const connection of [mqtt, { ...mqtt, url: 'mqtts://127.0.0.1:8883' }, jdbc]) {
  assert.deepEqual(twinApiConnectionErrors(connection), []);
  assert.deepEqual(parse(connection).connection, connection);
  assert.throws(() => parse({ ...connection, password: 'forbidden' }));
  for (const credentialRef of [undefined, null, '', '-reader', 'bad.name', 'x'.repeat(65)]) invalid(connection, { credentialRef });
  for (const url of ['', '/api/v1/test-business/handling-cell/live', connection.url + '?x=1', connection.url + '#', connection.url.replace('//', '//a:b@'), connection.url.replace(/:\d+/, ''), connection.url.replace(/:\d+/, ':0'), connection.url.replace(/:\d+/, ':65536')]) invalid(connection, { url });
  for (const change of [{ subscribeMessage: '{}' }, { timestampPath: '' }, { intervalMs: 199 }, { timeoutMs: 30001 }]) invalid(connection, change);
  const projection = { ...base, protocol: connection.protocol, redacted: true, url: '' };
  assert.deepEqual(twinApiConnectionErrors(projection), []);
  for (const leak of [{ url: connection.url }, { credentialRef: 'reader' }, { topic: 'line' }, { view: 'factory.line' }, { subscribeMessage: '{}' }]) invalid(projection, leak);
}
for (const topic of [undefined, '', '  ', 'x'.repeat(201), '$share/group/line', 'device/#', 'device/+/temp', 'sensor\u0000', 'line\n2', 'device\u007f']) invalid(mqtt, { topic });
for (const view of [undefined, '', 'public', 'a.b.c', 'x.01', 'public.s;delete', 'public.' + 'x'.repeat(64)]) invalid(jdbc, { view });
invalid(mqtt, { url: mqtt.url + '/path' });
invalid(mqtt, { url: 'ws://factory.local:1883' });
invalid(jdbc, { url: 'jdbc:postgresql://localhost:5432/' });
invalid(jdbc, { url: 'jdbc:postgresql://localhost:5432/db/other' });
invalid(jdbc, { url: 'jdbc:mysql://localhost:3306/db' });
invalid(mqtt, { view: jdbc.view });
invalid(jdbc, { topic: mqtt.topic });
for (const change of [{ topic: 'dev' }, { view: jdbc.view }, { credentialRef: 'reader' }]) invalid({ ...base, url: 'https://example.test/read' }, change);
for (const host of ['a..b', '-bad', 'bröker', '[::1]', 'bad host', '.device', '127.0.0.256']) invalid(mqtt, { url: 'mqtt://' + host + ':1883' });
for (const name of ['db%', '-db', 'db.test', '数据库', 'd'.repeat(64)]) invalid(jdbc, { url: 'jdbc:postgresql://db:5432/' + name });
assert.throws(() => parse({ ...base, redacted: true }), 'Editor must reject a viewer projection as a writable draft.');

console.log('Twin source contract: MQTT, PostgreSQL JDBC, protocol boundaries and viewer redaction passed.');

const websocket = { ...base, protocol: 'websocket', url: 'wss://example.test', subscribeMessage: '{}' };
for (const previous of [mqtt, jdbc, websocket]) {
  for (const protocol of ['rest', 'websocket', 'mqtt', 'jdbc'].filter(name => name !== previous.protocol)) {
    assert.deepEqual(changeTwinProtocol(previous, protocol), { ...base, protocol });
  }
}
assert.equal(twinSourceLabel({ ...base, protocol: 'mqtt', redacted: true }), 'MQTT 订阅');
assert.equal(twinSourceLabel(jdbc), 'JDBC 轮询');
assert.equal(twinSourceLabel({ ...base, url: '/api/v1/test-business/handling-cell/state' }), '测试业务接口 · REST 轮询');

const sample = (second, value) => ({ timestamp: new Date(second * 1000).toISOString(), fields: [{ path: 'line.speed', type: 'number', value }] });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
{
  let calls = 0;
  const samples = [];
  const first = Promise.withResolvers(), done = Promise.withResolvers();
  const stop = startTwinSourcePreview({
    intervalMs: 1,
    read: async () => ++calls === 1 ? first.promise : calls === 2 ? sample(1, 23) : sample(2, 42),
    onSample: ({ result, unchanged }) => {
      samples.push([result.fields[0].value, unchanged]);
      if (samples.length === 3) { stop(); done.resolve(); }
    },
    onError: done.reject,
  });
  await wait(5);
  assert.equal(calls, 1, 'A pending request must prevent further reads.');
  first.resolve(sample(1, 23));
  await done.promise;
  assert.deepEqual(samples, [[23, false], [23, true], [42, false]]);
  assert.equal(calls, 3);
}
{
  let requestSignal;
  const pending = Promise.withResolvers();
  const stop = startTwinSourcePreview({
    read: signal => { requestSignal = signal; return pending.promise; },
    onSample: () => assert.fail('Cancelled source must not populate fields'),
    onError: () => assert.fail('Cancellation must not be reported as a source error'),
  });
  stop();
  assert.equal(requestSignal.aborted, true);
  pending.resolve(sample(1, 23));
  await wait(0);
}
for (const [bad, expected] of [[sample(0, 1), /回退/], [sample(1, 24), /时间未变/], [sample(2, 'not-a-number'), /无效字段/], [{ ...sample(2, 24), fields: [] }, /字段/]]) {
  const input = [sample(1, 23), bad], samples = [];
  const done = Promise.withResolvers();
  startTwinSourcePreview({
    intervalMs: 1, read: async () => input.shift(), onSample: ({ result }) => samples.push(result), onError: done.reject,
  });
  await assert.rejects(done.promise, expected);
  assert.deepEqual(samples, [sample(1, 23)]);
}
{
  const samples = [];
  const done = Promise.withResolvers();
  startTwinSourcePreview({
    read: async () => sample(1, 23), onSample: ({ result }) => { samples.push(result); done.resolve(); }, onError: done.reject,
  });
  await done.promise;
  await wait(5);
  assert.deepEqual(samples, [sample(1, 23)], 'A single check must not schedule another request.');
}
for (const size of [1002, 1003]) {
  const fields = Array.from({ length: size }, (_, i) => ({ path: 'line.speed' + i, type: 'number', value: i }));
  const done = Promise.withResolvers();
  startTwinSourcePreview({ read: async () => ({ ...sample(1, 23), fields }), onSample: done.resolve, onError: done.reject });
  if (size === 1002) assert.equal((await done.promise).result.fields.length, size);
  else await assert.rejects(done.promise, /字段/);
}
console.log('Twin source preview: fresh samples, cancellation, serialization, failures and protocol switch passed.');
