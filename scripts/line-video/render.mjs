// Bundle only the approved local model and Three.js. No external resource requests.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const webRequire = createRequire(web + 'package.json');
const { build } = createRequire(webRequire.resolve('vite/package.json'))('esbuild');
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('camera.mjs', import.meta.url))],
  nodePaths: [web + 'node_modules'], bundle: true, write: false, minify: true,
});
const data = readFileSync(process.argv[2]).toString('base64');
writeFileSync(process.argv[3],
  `<meta charset="utf-8"><script>window.model="${data}"</script><script>${outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`);
