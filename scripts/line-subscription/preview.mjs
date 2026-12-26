import { workerData, parentPort } from 'node:worker_threads';

const { vite, options, preview } = workerData;
const server = await (await import(vite)).preview({...options,preview});
parentPort.postMessage(server.resolvedUrls.local);
