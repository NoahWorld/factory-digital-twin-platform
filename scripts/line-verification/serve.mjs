import { writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const root = process.env.F + '/apps/web',
  host = '127.0.0.1',
  port = 18970,
  origin = 'http://' + host + ':' + port;
const { createServer } = await import(pathToFileURL(createRequire(root + '/package.json').resolve('vite')));
const { stores, launchJava, checkTools, secret } = await import(
  pathToFileURL(process.env.F + '/scripts/line-sources/stores.mjs')
);
const remove = [];
let done = false;
async function close(code) {
  if (done) return;
  done = true;
  rmSync('session.json', { force: true });
  for (const f of remove.reverse())
    try {
      await f();
    } catch (e) {
      console.error(e);
      code = 1;
    }
  process.exit(code);
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => close(0));
try {
  const local = await stores(remove);
  local.env.ALLOWED_ORIGINS = origin;
  const { exit } = await launchJava(checkTools(), local, [], remove);
  const res = await fetch(local.api + '/api/v1/auth/bootstrap', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Bootstrap-Token': local.env.BOOTSTRAP_TOKEN },
    body: JSON.stringify({ displayName: '产线验证', email: 'demo@local.test', password: secret() }),
  });
  if (!res.ok) throw Error('bootstrap ' + res.status + ' ' + (await res.text()));
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const vite = await createServer({
    root,
    configFile: false,
    envFile: false,
    cacheDir: process.cwd() + '/cache',
    logLevel: 'error',
    esbuild: { jsx: 'automatic' },
    define: { 'import.meta.env.VITE_API_BASE_URL': '""' },
    server: {
      host,
      port,
      strictPort: true,
      hmr: false,
      cors: false,
      proxy: { '/api': { target: local.api, changeOrigin: true, ws: true } },
    },
  });
  remove.push(() => vite.close());
  await vite.listen();
  writeFileSync(
    'session.json',
    JSON.stringify({ origin, api: local.api, cookie, pg: local.pg.id, store: local.env.S3_ENDPOINT }),
    { mode: 0o600 },
  );
  console.log('隔离服务就绪', origin, local.api);
  await exit;
  if (!done) await close(1);
} catch (e) {
  console.error(e);
  await close(1);
}
