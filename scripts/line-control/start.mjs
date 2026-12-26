import { serve } from './service.mjs';

const service = await serve(process.env.LINE_TOKEN);
console.log('CV-01 模拟设备 MQTT 已就绪，HTTP http://127.0.0.1:' + service.port);
let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  await service.close();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
