import { once } from 'node:events';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { serve } from './service.mjs';

async function fixture(t, deviceModule) {
  const token = randomUUID();
  const service = await serve(token, 0, deviceModule);
  t.after(() => service.close());
  async function call(payload, expected = 200, bearer = token) {
    const url = 'http://127.0.0.1:' + service.port + (payload ? '/commands' : '/state');
    const response = await fetch(url, {
      method: payload ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const body = await response.json();
    assert.equal(response.status, expected, JSON.stringify(body));
    return body;
  }
  return { call, device: service.device };
}

test('CV-01 reports actual execution, interlock, speed and newest-first command history over MQTT', async t => {
  const { call } = await fixture(t);
  const { sampledAt, ...initial } = await call();
  assert.ok(Math.abs(Date.now() - sampledAt) < 1000);
  assert.deepEqual(initial, { online: true, speed: 60, running: false, interlocked: false, position: 0, history: [] });
  const start = { id: randomUUID(), action: 'start' };
  const [one, duplicate] = await Promise.all([call(start), call(start)]);
  assert.deepEqual(one, duplicate);
  assert.equal(one.running, true);
  assert.equal(one.status, 'executed');
  assert.ok(one.sentAt <= one.executedAt && one.executedAt <= one.receivedAt);
  assert.equal((await call({ id: 'b', action: 'speed', speed: 82 })).speed, 82);
  const lock = await call({ id: 'c', action: 'lock' });
  assert.equal(lock.running, false);
  assert.equal(lock.interlocked, true);
  const rejected = await call({ id: 'd', action: 'start' });
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.executedAt, null);
  assert.match(rejected.reason, /联锁/);
  assert.equal((await call({ id: 'e', action: 'unlock' })).running, false);
  assert.deepEqual(await call(start), one);
  assert.equal((await call()).running, false);
  await call({ id: start.id, action: 'stop' }, 409);
  await call({ id: 'f', action: 'start' });
  const stop = await call({ id: 'g', action: 'stop' });
  assert.equal(stop.running, false);
  const state = await call();
  for (const receipt of state.history.filter(row => row.status === 'executed')) {
    assert.ok(receipt.sentAt <= receipt.executedAt && receipt.executedAt <= receipt.receivedAt);
  }
  assert.deepEqual(state.history.map(x => x.id), ['g', 'f', 'e', 'd', 'c', 'b', start.id]);
  assert.deepEqual(state.history[0], stop);
});

test('bearer and bounded CV-01 contract apply before publishing', async t => {
  const { call } = await fixture(t);
  await call(undefined, 401, 'not-valid');
  await call({ id: 'x', action: 'start' }, 401, 'not-valid');
  for (const req of [
    { action: 'start' }, { id: 'x', action: 'start', topic: 'external' },
    { id: 'x', action: 'speed', speed: 101 }, { id: 'x', action: 'speed', speed: 9 },
    { id: 'x', action: 'speed', speed: '60' }, { id: 'x', action: 'start', speed: 30 },
    { id: 'x', action: 'spin' }, { id: 'x', action: 'speed', speed: 30.5 }
  ]) await call(req, 400);
  assert.deepEqual((await call()).history, []);
});

test('a broker acknowledgement alone cannot prove execution and stale starts expire', async t => {
  const { call, device } = await fixture(t, new URL('./fixtures/stalled-device.mjs', import.meta.url));
  const paused = once(device, 'message', {signal: AbortSignal.timeout(3000)});
  device.send('stall');
  assert.equal((await paused)[0], 'paused');
  const timed = await call({ id: 'late', action: 'start' });
  assert.equal(timed.status, 'timeout');
  assert.equal(timed.executedAt, null);
  assert.equal(timed.receivedAt, null);
  assert.equal((await call()).online, false);
  await call({ id: 'missed', action: 'start' }, 503);
  for (let i = 0; i < 30 && !(await call()).online; ++i) await wait(100);
  assert.equal((await call()).online, true);
  assert.equal((await call()).running, false);
  assert.deepEqual(await call({ id: 'late', action: 'start' }), timed);
  assert.equal((await call({ id: 'new', action: 'start' })).running, true);
});

test('MQTT position updates while moving, reverses at the end of travel and holds on stop', async t => {
  const { call } = await fixture(t);
  await call({ id: 's', action: 'speed', speed: 100 });
  await call({ id: 'a', action: 'start' });
  let previous = await call();
  let updates = 0;
  const deadline = Date.now() + 6500;
  while (Date.now() < deadline) {
    await wait(100);
    const current = await call();
    assert.ok(current.position >= 0 && current.position <= 3.36);
    if (current.sampledAt > previous.sampledAt) updates++;
    if (current.position < previous.position) break;
    previous = current;
  }
  assert.ok(updates >= 15);
  assert.ok(previous.position > 3.1);
  await call({ id: 'b', action: 'stop' });
  const stopped = await call();
  await wait(300);
  const resting = await call();
  assert.equal(resting.position, stopped.position);
  assert.ok(resting.sampledAt > stopped.sampledAt);
});

test('startup requires a token and a second launch cannot disturb the active instance', async t => {
  await assert.rejects(serve('', 0), /LINE_TOKEN/);
  const active = await serve(randomUUID(), 0);
  t.after(() => active.close());
  await assert.rejects(serve(randomUUID(), active.port), { code: 'EADDRINUSE' });
  assert.equal((await fetch('http://127.0.0.1:' + active.port + '/state')).status, 401);
});
