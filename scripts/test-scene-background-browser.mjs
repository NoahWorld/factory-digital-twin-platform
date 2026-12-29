import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// UI/transport regression only: the real ResourcesPage runs against an isolated,
// in-memory API. This does not validate storage, reconstruction, or a GPU service.
const web = createRequire(new URL('../apps/web/package.json', import.meta.url));
const { createServer } = await import(web.resolve('vite'));
const modulePath = process.env.PLAYWRIGHT_MODULE_PATH || 'playwright';
const { chromium } = await import(isAbsolute(modulePath) ? pathToFileURL(modulePath).href : modulePath);
const parent = process.env.SCENE_BACKGROUND_TEST_OUTPUT_DIR ? resolve(process.env.SCENE_BACKGROUND_TEST_OUTPUT_DIR) : tmpdir();
await mkdir(parent, { recursive: true });
const output = await mkdtemp(join(parent, 'scene-background-browser-'));
await chmod(output, 0o700);
const cacheDir = await mkdtemp(join(tmpdir(), 'scene-background-vite-cache-'));
const audit = {
  status: 'running',
  scope: 'Actual ResourcesPage and wizard with isolated in-memory API fixtures; local Worker generation, model upload, reuse, and permission errors. Capture tasks have a separate regression.',
  checks: [], pageErrors: [], reactErrors: [], fixtureErrors: [], unexpectedRequests: [], requests: [], layouts: [],
};
const persist = () => writeFile(join(output, 'results.json'), JSON.stringify(audit, null, 2) + '\n', { mode: 0o600 });
const mark = async name => { audit.checks.push(name); console.log('PASS ' + name); await persist(); };
const id = 'scene-background-browser-fixture';
const project = { id, name: '场景底座浏览器验收', projectRole: 'owner' };
const second = { ...project, id: 'background-second', name: '隔离项目二' };
const root = `/api/v1/projects/${id}`;
const modelAssets = [], uploads = [], contents = new Map(), gates = new Map();
let listReads = 0, failUploadNumber = null;
const privateMessage = 'PRIVATE_UPLOAD_ERROR_MUST_NOT_RENDER';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
const photo = (name, buffer = png) => ({ name, mimeType: 'image/png', buffer });
const imageAssets = [
  { id: 'uploaded-png', source: 'upload', originalFilename: '产线.png', format: 'png' },
  { id: 'builtin:industry-production-v1', source: 'system', originalFilename: '智能制造产线.png', format: 'png' },
  { id: 'builtin:industry-energy-flow-v1', source: 'system', originalFilename: '能源流向连线.svg', format: 'svg' },
].map(asset => ({ ...asset, projectId: id, byteSize: png.length, usage: { count: 0 }, createdAt: new Date().toISOString() }));
contents.set(root + '/image-assets/uploaded-png/content', { bytes: png, type: 'image/png' });
function holdUpload(number) {
  let received, release;
  const arrived = new Promise(resolve => { received = resolve; });
  const unlocked = new Promise(resolve => { release = resolve; });
  gates.set(number, { received, unlocked, release });
  return { arrived, release };
}
async function waitForUpload(gate) {
  let timeout;
  try {
    await Promise.race([gate.arrived, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('Expected model upload was not received within 15 seconds')), 15000);
    })]);
  } finally { clearTimeout(timeout); }
}
const respond = (res, body, status = 200) => {
  res.statusCode = status; res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
};
const fixture = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {ResourcesPage} from '/src/pages/ResourcesPage.tsx';
import {ModelAssetCoverSession} from '/src/canvas/model-asset-covers.tsx';
import {NotificationProvider} from '/src/components/NotificationProvider.tsx';
import {ThemeProvider} from '/src/theme/ThemeProvider.tsx';
import {initializeUiTheme} from '/src/theme/ui-theme.ts';
import '/src/styles.css';
import '/src/theme/theme-palette.css';
createRoot(document.getElementById('root')).render(React.createElement(ThemeProvider, {initialState: initializeUiTheme()}, React.createElement(NotificationProvider, null, React.createElement(ModelAssetCoverSession, { userId: "fixture" }, React.createElement(ResourcesPage, {isPlatformAdmin: true, loadingProjects: false, projectError: null, projects: ${JSON.stringify([project, second])}})))));
`;
const handle = async (req, res, next) => {
  const url = new URL(req.url, 'http://fixture.invalid');
  const path = url.pathname;
  if (path === '/__scene-background') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/__scene-background-entry.js"></script></html>');
    return;
  }
  if (!path.startsWith('/api/')) return next();
  audit.requests.push({ method: req.method, path });
  if (req.method === 'GET' && path.startsWith('/api/v1/projects/' + second.id + '/')) {
    if (path.endsWith('/image-assets')) return respond(res, { imageAssets: [] });
    if (path.endsWith('/model-assets')) return respond(res, { modelAssets: [] });
    if (path.endsWith('/media-assets')) return respond(res, { mediaAssets: [] });
  }
  if (req.method === 'GET' && path === root + '/model-assets') { listReads++; return respond(res, { modelAssets }); }
  if (req.method === 'GET' && path === root + '/image-assets') { listReads++; return respond(res, { imageAssets }); }
  if (req.method === 'GET' && path === root + '/media-assets') { listReads++; return respond(res, { mediaAssets: [] }); }
  if (req.method === 'GET' && contents.has(path)) {
    const content = contents.get(path); res.setHeader('Content-Type', content.type); res.end(content.bytes); return;
  }
  if (path === '/api/v1/engineering-imports/capabilities') {
    return respond(res, { available: true, reason: null, formats: ['ifc', 'dxf'], maxSourceBytes: 104857600, maxOutputBytes: 26214400 });
  }
  if (req.method === 'GET' && path === root + '/engineering-imports') return respond(res, { imports: [] });
  if (path === '/api/v1/site-captures/capabilities') return respond(res, { available: false, reason: 'worker_unavailable', minImages: 8, maxImages: 120, maxImageBytes: 8388608, maxVideoBytes: 104857600, maxTotalBytes: 524288000, maxOutputBytes: 209715200 });
  if (req.method === 'GET' && path === root + '/site-captures') return respond(res, { captures: [] });
  if (req.method === 'POST' && path === root + '/model-assets') {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const bytes = Buffer.concat(chunks), name = url.searchParams.get('filename'), type = req.headers['content-type'];
    const number = uploads.length + 1;
    const upload = { number, name, path, contentType: type, byteSize: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), status: 'received' };
    uploads.push(upload);
    const gate = gates.get(number);
    if (gate) { gate.received(); await gate.unlocked; }
    if (number === failUploadNumber) {
      upload.status = 'failed';
      return respond(res, { error: 'forbidden', message: privateMessage, requestId: 'fixture-upload-failure' }, 403);
    }
    const asset = {
      id: `fixture-${number}`, projectId: id, originalFilename: name, format: 'glb',
      contentType: type, byteSize: bytes.length, sha256: upload.sha256, source: 'upload',
      usage: { references: [], count: 0 }, createdAt: new Date().toISOString(),
      inspection: { meshCount: 1 },
    };
    modelAssets.push(asset);
    contents.set(`${path}/${asset.id}/content`, { type, bytes }); upload.status = 'stored';
    return respond(res, { modelAsset: asset }, 201);
  }
  audit.unexpectedRequests.push(req.method + ' ' + path);
  return respond(res, { error: 'unexpected_fixture_request' }, 404);
};
const server = await createServer({
  configFile: false, cacheDir, root: fileURLToPath(new URL('../apps/web', import.meta.url)),
  server: { hmr: false, host: '127.0.0.1', port: Number(process.env.SCENE_BACKGROUND_TEST_PORT || 5312), strictPort: true },
  plugins: [{ name: 'scene-background-browser-fixture',
    resolveId(value) { if (value === '/__scene-background-entry.js') return '\0scene-background-entry'; },
    load(value) { if (value === '\0scene-background-entry') return fixture; },
    configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        void handle(req, res, next).catch(error => {
          audit.fixtureErrors.push(error.stack);
          if (!res.headersSent) return respond(res, { error: 'fixture_error' }, 500);
          res.destroy(error);
        });
      });
    },
  }],
});
let browser, page;
console.log('OUTPUT ' + output);
try {
  await server.listen();
  const base = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: process.env.DTWIN_BROWSER_CHANNEL || 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(base).origin) {
      audit.unexpectedRequests.push(route.request().url()); await route.abort('blockedbyclient');
    } else await route.continue();
  });
  page = await context.newPage(); page.setDefaultTimeout(15000);
  page.on('pageerror', error => audit.pageErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /Each child|same key|Encountered two children|React has detected/i.test(message.text())) audit.reactErrors.push(message.text());
  });
  const wizard = () => page.locator('.scene-background-wizard');
  const open = async () => { await page.getByRole('button', { name: /^AI 场景底座/ }).click(); await wizard().waitFor(); };
  const input = () => wizard().locator('input[type="file"]');
  const close = () => page.getByRole('button', { name: '关闭场景底座向导', exact: true }).click();
  const assertFits = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Document must not overflow horizontally');
    assert.ok(await wizard().evaluate(element => element.getBoundingClientRect().width <= innerWidth), 'Wizard must fit viewport width');
    assert.ok(await wizard().evaluate(element => element.scrollWidth <= element.clientWidth + 1), 'Wizard must not contain horizontal overflow');
    assert.ok(await page.locator('.scene-background-footer').evaluate(element => element.getBoundingClientRect().bottom <= innerHeight + 1), 'Footer stays within viewport');
  };
  await page.goto(base + '__scene-background'); await open();
  const entryNames = [/极速背景/, /工程底座.*IFC/s];
  for (const name of entryNames) assert.equal(await wizard().getByRole('button', { name }).count(), 1);
  assert.equal(await wizard().locator('.foundation-module').count(), 2);
  assert.doesNotMatch(await wizard().innerText(), /写实漫游|GPU|三种能力/);
  assert.equal(await wizard().getByRole('button', { name: '添加素材', exact: true }).count(), 0);
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 1366, height: 768 }, { width: 360, height: 780 }]) {
    await page.setViewportSize(viewport);
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => { document.documentElement.dataset.uiTheme = theme; }, theme);
      await assertFits();
      audit.layouts.push(await wizard().evaluate((element, theme) => {
        const body = element.querySelector('.scene-background-body').getBoundingClientRect();
        return { width: innerWidth, height: innerHeight, theme, entryActions: Array.from(element.querySelectorAll('.foundation-module button')).map(button => {
          const bounds = button.getBoundingClientRect();
          return { name: button.getAttribute('aria-label'), top: bounds.top, bottom: bounds.bottom, inInitialView: bounds.top >= body.top && bounds.bottom <= body.bottom };
        }) };
      }, theme));
      await page.screenshot({ path: join(output, `foundation-${viewport.width}-${theme}.png`) });
      assert.ok(audit.layouts.at(-1).entryActions.every(action => action.inInitialView), 'Module actions must appear without scrolling');
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => { document.documentElement.dataset.uiTheme = 'dark'; });
  await wizard().getByRole('button', { name: /极速背景/ }).click();
  assert.equal(await input().isEnabled(), true);
  assert.equal(await wizard().getByRole('button', { name: '生成背景模型', exact: true }).isEnabled(), false);
  assert.doesNotMatch(await wizard().innerText(), /相邻画面|自由漫游|优化偏好/);
  await page.setViewportSize({ width: 360, height: 780 });
  await assertFits();
  await page.screenshot({ path: join(output, 'local-mobile.png') });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await wizard().getByRole('button', { name: '返回功能中心', exact: true }).click();
  await wizard().getByRole('button', { name: /工程底座.*IFC/s }).click();
  await page.locator('.engineering-import-wizard').waitFor();
  await page.getByRole('region', { name: '创建前文件要求' }).waitFor();
  await page.getByRole('button', { name: '关闭工程底座', exact: true }).click();
  await page.locator('.engineering-import-wizard').waitFor({ state: 'hidden' });
  await open();
  await wizard().getByRole('button', { name: /工程底座.*IFC/s }).click();
  await page.getByRole('region', { name: '创建前文件要求' }).waitFor();
  await page.getByRole('button', { name: '返回功能中心', exact: true }).click();
  assert.equal(await page.locator('.capture-workspace').count(), 0);
  assert.equal(audit.requests.filter(request => request.path.includes('/site-captures')).length, 0);
  await close();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await mark('only image and engineering entries are visible; capture workspace is not mounted or requested; dark/light 1440px, 1366px and 360px layouts fit; both actions appear without scrolling');

  const start = async () => {
    await open();
    await wizard().getByRole('button', { name: /极速背景/ }).click();
  };
  const generate = () => wizard().getByRole('button', { name: '生成背景模型', exact: true });
  const workers = [];
  page.on('worker', worker => workers.push(worker.url()));
  await start();
  await input().setInputFiles(photo('fake.png', Buffer.from('bad')));
  await generate().click();
  await page.getByText(/图片格式与文件内容不符/).waitFor();
  await page.getByRole('button', { name: '关闭通知', exact: true }).click();
  assert.equal(uploads.length, 0);
  const production = await readFile(new URL('../apps/web/public/images/industry/production-v1.png', import.meta.url));
  await input().setInputFiles(photo('智能制造产线.png', production));
  await wizard().getByRole('spinbutton').fill('12');
  await wizard().getByRole('textbox').fill('一号车间');
  await wizard().getByText(/1536 × 1024 px · 高度 8.00 米/).waitFor();
  assert.equal(uploads.length, 0, 'Choosing a local image must not upload its contents');
  await page.screenshot({ path: join(output, 'production-image.png') });
  await input().setInputFiles(photo('front.png'));
  await wizard().getByRole('spinbutton').fill('0');
  assert.equal(await generate().isEnabled(), false);
  await wizard().getByRole('spinbutton').fill('12');
  await wizard().getByRole('textbox').fill('一号车间');
  await page.screenshot({ path: join(output, 'local-image.png') });
  const gate = holdUpload(1);
  await generate().click();
  await waitForUpload(gate);
  assert.equal(uploads[0].name, '一号车间.glb');
  assert.equal(uploads[0].contentType, 'model/gltf-binary');
  await wizard().getByRole('button', { name: '后台继续' }).click();
  await wizard().waitFor({ state: 'hidden' });
  await page.getByText(/正在保存到 3D 模型库/).waitFor();
  const resourceFilter = name => page.locator('.resource-filters button').filter({ hasText: name });
  await resourceFilter('图片').click();
  const card = await page.getByRole('heading', { name: '产线.png', exact: true }).elementHandle();
  await open();
  gate.release();
  await page.getByText(/一号车间.glb.*已保存到/).waitFor();
  assert.equal(await wizard().isVisible(), true, 'completion must not close a newer wizard');
  await close();
  const retainedFilter = await resourceFilter('图片').getAttribute('aria-pressed');
  const retainedCard = await card.evaluate(element => element.isConnected);
  await resourceFilter('3D 模型').click();
  await page.getByRole('heading', { name: '一号车间.glb' }).waitFor();
  const preview = page.getByRole('button', { name: '预览 一号车间.glb', exact: true });
  const cover = await preview.locator('img').evaluate(async image => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const rows = [];
    for (let y = 0; y < canvas.height; y++) {
      let n = 0;
      for (let x = 0; x < canvas.width; x++) if (data[(y * canvas.width + x) * 4 + 3] >= 128) n++;
      if (n) rows.push(n);
    }
    return { height: rows.length, max: Math.max(...rows), min: Math.min(...rows), canvasHeight: canvas.height };
  });
  audit.cover = cover;
  await preview.click();
  const surface = page.locator('.resource-preview-stage [data-cover-state=ready] canvas').first();
  await surface.waitFor();
  const initial = await surface.screenshot({ path: join(output, 'local-preview.png') });
  await page.waitForTimeout(400);
  const settled = await surface.screenshot();
  await page.getByRole('button', { name: '关闭资源预览', exact: true }).click();
  assert.equal(retainedFilter, 'true', 'completion must retain the chosen resource filter');
  assert.equal(retainedCard, true, 'background refresh must not unmount the active list');
  assert.ok(cover.min >= cover.max - 2 && Math.abs(cover.height - cover.max) < 3 && cover.height > cover.canvasHeight * .8,
    'square image cover must be front-facing and fully visible: ' + JSON.stringify(cover));
  assert.ok(initial.equals(settled), 'background preview must remain stationary');
  await mark('completion respects current panel and category; uploaded background has a frontal cover and static preview');
  assert.ok(workers.some(url => url.includes('scene-background.worker')));
  const glb = contents.get(root + '/model-assets/fixture-1/content').bytes;
  assert.equal(glb.readUInt32LE(0), 0x46546c67);
  const jsonLength = glb.readUInt32LE(12);
  const doc = JSON.parse(glb.subarray(20, 20 + jsonLength));
  assert.deepEqual(doc.accessors[0].max, [6, 6, 0]);
  const image = doc.bufferViews[doc.images[0].bufferView];
  const offset = 28 + jsonLength + image.byteOffset;
  assert.deepEqual(glb.subarray(offset, offset + image.byteLength), png);
  await mark('local worker validates files, preserves original texture and dimensions, uploads only GLB and finishes after closing');
  await start();
  await input().setInputFiles(photo('renamed.png'));
  await wizard().getByRole('spinbutton').fill('12');
  await generate().click();
  await wizard().waitFor({ state: 'hidden' });
  await page.getByText(/已复用/).waitFor();
  assert.equal(uploads.length, 1);
  await mark('repeating an identical conversion reuses the project model');
  const fromCard = async filename => {
    await page.locator('.resource-filters button').filter({ hasText: '图片' }).click();
    await page.locator('.resource-card').filter({ has: page.getByRole('heading', { name: filename, exact: true }) }).getByRole('button', { name: '生成背景' }).click();
  };
  failUploadNumber = 2;
  await fromCard('产线.png');
  await page.getByText(/你没有操作权限/).waitFor();
  assert.ok(!(await page.locator('body').innerText()).includes(privateMessage));
  for (const filename of ['产线.png', '智能制造产线.png', '能源流向连线.svg']) {
    await fromCard(filename);
    const expected = filename.split('.')[0] + '背景模型.glb';
    await page.getByRole('heading', { name: expected, exact: true }).waitFor();
    assert.equal(uploads.at(-1).status, 'stored');
    assert.equal(uploads.at(-1).name, expected);
  }
  assert.equal(uploads.length, 5);
  assert.ok(audit.requests.every(({ method, path }) => method !== 'POST' || path === root + '/model-assets'));
  await mark('existing project images, built-in raster and trusted SVG assets work; permission errors surface and allow explicit retry');

  // Exercise the same transport when an intranet browser lacks SubtleCrypto.
  const sampleSize = 2 * 512 * 1024 + 1;
  modelAssets.push({ ...modelAssets[0], id: 'fallback', byteSize: sampleSize, sha256: 'unused' });
  contents.set(root + '/model-assets/fallback/content', { type: 'model/gltf-binary', bytes: Buffer.alloc(sampleSize) });
  const fallback = await page.evaluate(async ({ id, sampleSize }) => {
    const { saveLocalModel } = await import('/src/pages/local-model.ts');
    const bytes = new Uint8Array(sampleSize);
    const create = (stage, signal) => saveLocalModel(id, '内网测试', {
      glb: new Blob([bytes], { type: 'model/gltf-binary' }), sha256: null,
    }, stage, signal);
    const { model, reused } = await create(() => {});
    bytes[bytes.length - 1] = 1;
    const controller = new AbortController();
    let cancelled = false;
    try {
      await create(label => { if (label.includes('正在保存')) controller.abort(); }, controller.signal);
    } catch (error) {
      if (error.name !== 'AbortError') throw error;
      cancelled = true;
    }
    return { id: model.id, reused, cancelled };
  }, { id, sampleSize });
  assert.deepEqual(fallback, { id: 'fallback', reused: true, cancelled: true });
  assert.equal(uploads.length, 5);
  await mark('HTTP fallback compares multiple blocks, notices a changed last byte and cancels before upload');

  const projectGate = holdUpload(6);
  await start();
  await input().setInputFiles(photo('project-one.png'));
  await wizard().getByRole('spinbutton').fill('16');
  await wizard().getByRole('textbox').fill('原项目背景');
  await generate().click();
  await waitForUpload(projectGate);
  await wizard().getByRole('button', { name: '后台继续' }).click();
  await page.locator('.resource-project-select [role=combobox]').click();
  await page.getByRole('option', { name: second.name, exact: true }).click();
  await resourceFilter('音频').click();
  await start();
  assert.equal(await input().isEnabled(), true, 'first project job must not block a second project');
  await input().setInputFiles(photo('project-two.png'));
  await wizard().getByRole('textbox').fill('未提交的新项目草稿');
  projectGate.release();
  await page.getByText(/原项目背景.glb.*已保存到/).waitFor();
  assert.equal(await wizard().getByRole('textbox').inputValue(), '未提交的新项目草稿');
  await close();
  assert.equal(await resourceFilter('音频').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('heading', { name: '原项目背景.glb' }).count(), 0);
  assert.equal(uploads.length, 6);
  assert.equal(uploads.at(-1).path, root + '/model-assets');
  await mark('switching projects during upload preserves the new project’s filter, inputs and active panel');

  assert.deepEqual(audit.pageErrors, []); assert.deepEqual(audit.reactErrors, []); assert.deepEqual(audit.fixtureErrors, []); assert.deepEqual(audit.unexpectedRequests, []);
  audit.status = 'passed'; audit.uploads = uploads; audit.resourceListReads = listReads; await persist();
  console.log('PASS scene background browser workflow (isolated API fixtures; no reconstruction service)');
} catch (error) {
  audit.status = 'failed'; audit.error = error.stack; audit.uploads = uploads; await persist();
  await page?.screenshot({ path: join(output, 'failure.png') }); throw error;
} finally {
  for (const gate of gates.values()) gate.release();
  await browser?.close(); await server.close(); await rm(cacheDir, { recursive: true, force: true });
}
