import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import net from 'node:net';
import { Aedes } from 'aedes';
import { commands, feedback, connect, maxAgeMs, tickMs } from './wire.mjs';

const host = '127.0.0.1';
const actions = new Set(['start', 'stop', 'speed', 'lock', 'unlock']);
const fail = (status, message) => Object.assign(new Error(message), { status });

async function parseCommand(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw fail(415, '需使用 JSON');
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2048) throw fail(413, '指令过长');
  }
  let input;
  try { input = JSON.parse(body); } catch { throw fail(400, 'JSON 无效'); }
  const { id, action, speed } = input ?? {};
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id) || !actions.has(action)) {
    throw fail(400, '指令编号或动作无效');
  }
  if (action === 'speed' && (!Number.isInteger(speed) || speed < 10 || speed > 100)) {
    throw fail(400, '速度应为 10 至 100 的整数');
  }
  if (Object.keys(input).length !== (action === 'speed' ? 3 : 2)) throw fail(400, '指令字段无效');
  return { id, action, ...(action === 'speed' && { speed }) };
}

function controller() {
  const journal = new Map();
  const history = [];
  const ready = Promise.withResolvers();
  let lastState, lastSeen, pending;
  function online() { return performance.now() - lastSeen <= maxAgeMs; }

  function finish(reply) {
    const { id, action, sentAt, tick, resolve, timer } = pending;
    clearTimeout(timer);
    pending = undefined;
    const status = !reply ? 'timeout' : reply.reason ? 'rejected' : 'executed';
    const { running, speed, interlocked } = lastState;
    const record = {
      id, action, status, sentAt, executedAt: reply?.executedAt ?? null,
      receivedAt: reply ? sentAt + (tickMs() - tick) : null, running, speed, interlocked
    };
    if (!reply) record.reason = '模拟设备执行反馈超时，结果未确认';
    else if (reply.reason) record.reason = reply.reason;
    history.unshift(record);
    if (history.length > 100) history.pop();
    resolve(record);
  }

  function receive(reply) {
    lastSeen = performance.now();
    lastState = reply.state;
    ready.resolve();
    if (pending && reply.id === pending.id) finish(reply);
  }

  function send(client, command) {
    const { id, action } = command;
    const previous = journal.get(id);
    if (previous) {
      if (previous.action !== action || previous.speed !== command.speed) throw fail(409, '指令编号冲突');
      return previous.promise;
    }
    if (!online() || !client.connected) throw fail(503, '模拟设备离线');
    if (pending) throw fail(409, '上一条指令仍在执行');
    if (journal.size >= 10000) throw fail(409, '演示会话已满，请重启');
    const { promise, resolve } = Promise.withResolvers();
    const sentAt = Date.now(), tick = tickMs();
    journal.set(id, { ...command, promise });
    pending = { id, action, sentAt, tick, resolve, timer: setTimeout(finish, 1600) };
    client.publish(commands, JSON.stringify({ ...command, sentAt, tick }), { qos: 1 }, error => {
      if (error) console.error('CV-01 MQTT 下发失败', id, error.message);
    });
    return promise;
  }
  return { receive, send, ready: ready.promise, state: () => ({ online: online(), ...lastState, history }) };
}

function api(token, control, gateway) {
  return http.createServer({ requestTimeout: 5000 }, async (req, res) => {
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    try {
      if (req.headers.authorization !== 'Bearer ' + token) throw fail(401, '需要本机授权');
      if (req.method === 'GET' && req.url === '/state') return res.end(JSON.stringify(control.state()));
      if (req.method !== 'POST' || req.url !== '/commands') throw fail(404, '接口不存在');
      const record = await control.send(gateway, await parseCommand(req));
      res.end(JSON.stringify(record));
    } catch (error) {
      if (!error.status) console.error('CV-01 HTTP', error);
      res.statusCode = error.status ?? 500;
      res.end(JSON.stringify({ error: error.status ? error.message : '控制服务异常' }));
    }
  });
}

export async function serve(token, port = 18867, deviceModule = new URL('./device.mjs', import.meta.url)) {
  if (!token?.trim()) throw new Error('必须配置 LINE_TOKEN');
  const keys = new Map([['gateway', randomUUID()], ['device', randomUUID()]]);
  const broker = await Aedes.createBroker({
    authenticate(client, username, password, done) {
      done(null, keys.has(client.id) && username === client.id && password?.toString() === keys.get(client.id));
    },
    authorizePublish(client, packet, done) {
      const topic = client.id === 'gateway' ? commands : feedback;
      done(packet.topic === topic && !packet.retain ? null : new Error('未授权 MQTT 发布'));
    },
    authorizeSubscribe(client, sub, done) {
      const topic = client.id === 'gateway' ? feedback : commands;
      done(null, sub.topic === topic ? sub : null);
    }
  });
  const mqtt = net.createServer(broker.handle);
  let gateway, device, server;
  async function close() {
    server?.close();
    server?.closeAllConnections();
    device?.kill();
    await gateway?.endAsync(true);
    mqtt.close();
    await new Promise(resolve => broker.close(resolve));
  }
  try {
    await once(mqtt.listen(0, host), 'listening');
    const config = role => ({ role, password: keys.get(role), port: mqtt.address().port });
    const control = controller();
    gateway = await connect(config('gateway'), control.receive);
    device = fork(deviceModule, { env: {}, execArgv: [], windowsHide: true });
    device.send(config('device'));
    const timeout = AbortSignal.timeout(5000);
    await Promise.race([control.ready, once(timeout, 'abort').then(() => { throw new Error('模拟设备启动超时'); })]);
    server = api(token, control, gateway);
    await once(server.listen(port, host), 'listening');
    return { close, port: server.address().port, device };
  } catch (error) {
    await close();
    throw error;
  }
}
