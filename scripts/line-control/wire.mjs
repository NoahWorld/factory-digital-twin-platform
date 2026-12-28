import { connectAsync } from 'mqtt';

export const commands = 'sim/CV-01/commands';
export const feedback = 'sim/CV-01/feedback';
export const maxAgeMs = 1200;

// Both processes run on one host. Date.now() can round differently in each
// Windows process. Measure a command's three timestamps from the same origin.
export const tickMs = () => Number(process.hrtime.bigint() / 1_000_000n);

export async function connect({ port, role, password }, onMessage) {
  const client = await connectAsync('mqtt://127.0.0.1:' + port, {
    clientId: role, username: role, password,
    connectTimeout: 2500, reconnectPeriod: 0, queueQoSZero: false
  });
  client.on('error', error => console.error('CV-01 MQTT', role, error.message));
  client.on('message', (_, bytes) => onMessage(JSON.parse(bytes.toString('utf8'))));
  const topic = role === 'gateway' ? feedback : commands;
  const [sub] = await client.subscribeAsync(topic, { qos: 1 });
  if (sub?.qos !== 1) throw new Error('MQTT 订阅失败 ' + topic);
  return client;
}
