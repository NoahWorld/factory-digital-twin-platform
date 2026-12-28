const fs = require('fs'),
  assert = require('assert/strict'),
  { chromium } = require('playwright'),
  { createHash } = require('crypto');
process.chdir(__dirname);
process.umask(0o077);
const { origin, api, cookie, pg, store } = JSON.parse(fs.readFileSync('../session.json'));
assert.equal(origin, 'http://127.0.0.1:18970');
for (const u of [api, store]) assert.equal(new URL(u).hostname, '127.0.0.1');
assert(pg && cookie);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const file = 'result.json',
  save = () => fs.writeFileSync(file, JSON.stringify(state, null, 2));
const state = process.argv.includes('--resume')
  ? JSON.parse(fs.readFileSync(file))
  : {
      started: new Date().toISOString(),
      source: JSON.parse(fs.readFileSync('conversion.json')),
      assets: {},
      rejected: {},
      deleted: [],
      logs: [],
    };
const log = (m) => {
  console.log(m);
  state.logs.push([new Date().toISOString(), m]);
  save();
};
const asJson = async (r) => {
  if (!r.ok()) throw Error(r.status() + ' ' + (await r.text()).slice(0, 250));
  return r.json();
};
async function run() {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--disable-background-networking',
      '--disable-sync',
      '--no-first-run',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  });
  const page = await browser.newPage({
    viewport: { width: 1540, height: 1120 },
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    serviceWorkers: 'block',
  });
  try {
    page.setDefaultTimeout(9000);
    const jar = cookie.indexOf('=');
    await page.context().addCookies([
      {
        name: cookie.slice(0, jar),
        value: cookie.slice(jar + 1),
        domain: '127.0.0.1',
        path: '/api/v1',
        httpOnly: true,
      },
    ]);
    const headers = { Origin: origin },
      root = '/api/v1/projects';
    const get = async (path) => asJson(await page.request.get(origin + path, { headers, maxRedirects: 0 }));
    if (!state.id) {
      const name = 'SMT 设备资源验证 · ' + new Date().toISOString().slice(11, 19).replaceAll(':', '');
      const { project } = await asJson(
        await page.request.post(origin + root, { headers, data: { name, projectType: '2d' }, maxRedirects: 0 }),
      );
      assert.equal(project.name, name);
      state.name = name;
      state.id = project.id;
    }
    const path = root + '/' + state.id;
    const project = (await get(root)).projects.find((v) => v.id === state.id);
    assert(project && project.name === state.name && project.name.startsWith('SMT 设备资源验证 ·'));
    log('独立工程 ' + state.name);
    await page.route('**/*', (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin === new URL(store).origin && req.method() === 'GET') return route.continue();
      if (url.origin !== origin || (req.method() !== 'GET' && !url.pathname.startsWith(path + '/')))
        return route.abort();
      return route.continue();
    });
    const button = (name, where = page) => where.getByRole('button', { name, exact: true });
    const room = page.locator('.resource-project-select button');
    const card = (name) =>
      page.locator('article.resource-card').filter({ has: page.getByRole('heading', { name, exact: true }) });
    const wait = (method, endpoint) =>
      page.waitForResponse((r) => r.request().method() === method && new URL(r.url()).pathname === path + endpoint);
    const snap = async (name, target) => {
      await page.mouse.move(1, 1);
      await page.waitForTimeout(230);
      await target.screenshot({ path: name + '.png', animations: 'disabled' });
      log(name);
    };
    const choose = async (el, name) => {
      await el.click();
      await page.getByRole('option', { name }).click();
    };
    const open = async () => {
      await page.goto(origin + '/#/resources');
      await room.waitFor();
      if (!(await room.innerText()).includes(state.name)) await choose(room, state.name);
      assert((await room.innerText()).includes(state.name));
      await page.locator('.resource-card').first().waitFor();
    };
    const list = async (type) => (await get(path + '/' + type + '-assets'))[type + 'Assets'];
    if (!process.argv.includes('--editor') && !process.argv.includes('--delete')) {
      await open();
      const inputs = page.locator('.resource-upload-actions input[type=file]');
      state.accept = await inputs.evaluateAll((elements) => elements.map((e) => e.accept));
      log('上传框格式 ' + state.accept.slice(0, 2).join(' / '));
      const png = 'AOI-复检.png';
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" rx="48" fill="#0b3151"/><g fill="none" stroke="#84dcff" stroke-linejoin="round" stroke-linecap="round" stroke-width="10"><path d="M42 80V43H79 M177 43H214V80 M42 176V213H77 M182 213H214V176"/><path d="M47 128 Q128 30 209 128 Q128 226 47 128Z" fill="#103e61"/><circle cx="128" cy="128" r="27" fill="#37d7ba" stroke="#d7fff4"/><path d="M149 185l15 14 32-38" stroke="#37d7ba" stroke-width="13"/></g></svg>';
      fs.writeFileSync('AOI-复检.svg', svg);
      const raster = await page.evaluate(async (s) => {
        const img = new Image();
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
        await img.decode();
        const cv = document.createElement('canvas');
        cv.width = cv.height = 256;
        cv.getContext('2d').drawImage(img, 0, 0);
        return cv.toDataURL().split(',')[1];
      }, svg);
      fs.writeFileSync(png, Buffer.from(raster, 'base64'));
      for (const [name, type] of [
        ['AOI.fbx', 'model'],
        ['CV.obj', 'model'],
        ['AOI-复检.svg', 'image'],
      ]) {
        const data = fs.readFileSync(name);
        const r = await page.request.post(origin + path + '/' + type + '-assets?filename=' + encodeURIComponent(name), {
          headers: { ...headers, 'Content-Type': 'application/octet-stream' },
          data,
          maxRedirects: 0,
        });
        const j = await r.json();
        state.rejected[name] = { status: r.status(), error: j.error, sha256: sha(data) };
        log(name + ' ' + r.status() + ' ' + j.error);
        assert.equal(r.status(), 415);
        assert.equal(j.error, 'unsupported_file_format');
        assert(!(await list(type)).some((a) => a.originalFilename === name));
      }
      const upload = async (name, type) => {
        const original = fs.readFileSync(name);
        let item = (await list(type)).find((a) => a.originalFilename === name);
        if (!item) {
          const [r] = await Promise.all([
            wait('POST', '/' + type + '-assets'),
            inputs.nth(type === 'model' ? 0 : 1).setInputFiles(name),
          ]);
          assert(r.ok(), String(r.status()));
          item = (await list(type)).find((a) => a.originalFilename === name);
          assert(item);
          assert.equal(item.projectId, state.id);
          assert.equal(item.originalFilename, name);
        } else
          await page
            .locator('.resource-filters button')
            .filter({ hasText: type === 'model' ? '3D 模型' : '图片' })
            .click();
        assert.equal(item.sha256, sha(original));
        assert.equal(item.source, 'upload');
        let returned = await page.request.get(origin + path + '/' + type + '-assets/' + item.id + '/content', {
          headers,
          maxRedirects: 0,
        });
        if (returned.status() === 302) {
          const u = new URL(returned.headers().location);
          assert.equal(u.origin, new URL(store).origin);
          returned = await page.request.get(u.href, { maxRedirects: 0 });
        }
        assert.equal(returned.status(), 200);
        assert.equal(sha(await returned.body()), item.sha256);
        state.assets[name] = item;
        log('上传并回读核对 ' + name);
        const el = card(name);
        await el.scrollIntoViewIfNeeded();
        if (type === 'model') await el.locator('[data-model-cover-state=ready]').waitFor();
        else await el.locator('img').evaluate((i) => i.decode());
        await snap('card-' + name, el);
        await button('预览', el).click();
        const diag = page.locator('.resource-preview-dialog');
        if (type === 'model') {
          await diag.locator('canvas').first().waitFor();
          await page.waitForTimeout(800);
        } else await diag.locator('img').evaluate((i) => i.decode());
        await snap('preview-' + name, diag);
        await button('关闭资源预览').click();
      };
      await upload('AOI-FBX.glb', 'model');
      await upload('CV-OBJ.gltf', 'model');
      await upload(png, 'image');
    }
    if (!process.argv.includes('--delete'))
      await require('./editor.cjs')({
        state,
        origin,
        assert,
        png: 'AOI-复检.png',
        page,
        log,
        save,
        choose,
        button,
        snap,
        path,
        get,
        wait,
        open,
        card,
        list,
      });
    await require('./deletion.cjs')({
      page,
      log,
      state,
      save,
      assert,
      path,
      button,
      open,
      snap,
      list,
      card,
      wait,
      get,
    });
  } catch (e) {
    console.error(e.message);
    await page.screenshot({ path: 'debug.png', scale: 'css' });
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
