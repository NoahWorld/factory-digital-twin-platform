// Only the isolated test process stalls. The normal simulator still accepts startup credentials only.
import '../device.mjs';

process.on('message', message => {
  if (message !== 'stall') return;
  process.send('paused');
  // Block this device's own scan loop beyond both its expiry limit and the gateway timeout.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2500);
});
