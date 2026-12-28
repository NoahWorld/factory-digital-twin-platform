// Independent CV-01 simulator. IPC supplies startup credentials only, never commands.
import { connect, feedback, maxAgeMs, tickMs } from './wire.mjs';

const state = { running: false, speed: 60, interlocked: false, position: 0 };
const travel = 3.36; // metres, with a nominal maximum speed of 1 m/s
let phase = 0;
let previous = performance.now();

function samplePosition() {
  const now = performance.now();
  if (state.running) {
    const metres = (now - previous) / 1000 * (state.speed / 100);
    phase = (phase + metres) % (2 * travel);
    state.position = Number((travel - Math.abs(travel - phase)).toFixed(4));
  }
  previous = now;
}
const queue = [];
const replies = new Map();

function execute(command) {
  const { action, id, sentAt, tick } = command;
  const age = tickMs() - tick;
  if (!Number.isSafeInteger(age) || age < 0 || age > maxAgeMs) return { id, reason: '指令过期', executedAt: null };
  if (state.interlocked && (action === 'start' || action === 'speed')) {
    return { id, reason: '防护门联锁，禁止启动和调速', executedAt: null };
  }
  switch (action) {
    case 'lock': state.interlocked = true; state.running = false; break;
    case 'unlock': state.interlocked = false; break;
    case 'speed': state.speed = command.speed; break;
    case 'start': state.running = true; break;
    case 'stop': state.running = false; break;
    default: throw new Error('未知模拟设备指令');
  }
  return { id, executedAt: sentAt + (tickMs() - tick) };
}

process.once('disconnect', () => process.exit(0));
process.once('message', async config => {
  const device = await connect(config, command => queue.push(command));
  device.once('close', () => process.exit(1));
  function send(reply) {
    device.publish(feedback, JSON.stringify({ state: { ...state, sampledAt: Date.now() }, ...reply }), { qos: reply ? 1 : 0 });
  }
  // Simulate a 20 ms PLC scan. Execution time is sampled after applying the operation.
  setInterval(() => {
    samplePosition();
    const command = queue.shift();
    if (!command) return;
    if (!replies.has(command.id)) replies.set(command.id, execute(command));
    send(replies.get(command.id));
  }, 20);
  setInterval(() => { samplePosition(); send(); }, 100);
  send();
});
