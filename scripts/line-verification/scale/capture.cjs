const { assert, origin, save, cookie } = require('./common.cjs'),
  { chromium } = require('playwright');
const dim = process.argv[2],
  is2 = dim === '2d',
  editor = process.argv[3] === 'editor',
  key = dim + (editor ? '-editor' : '-preview');
assert.ok(is2 || dim === '3d');
const { id } = require('./' + dim + '.json');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: editor && !is2 ? 890 : 1080 },
    serviceWorkers: 'block',
  });
  const blocked = [],
    errors = [];
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1') return route.continue();
    blocked.push(u.hostname);
    return route.abort();
  });
  const i = cookie.indexOf('=');
  await context.addCookies([
    { name: cookie.slice(0, i), value: cookie.slice(i + 1), domain: '127.0.0.1', path: '/api/v1' },
  ]);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 240)));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + new URL(r.url()).pathname);
  });
  const url =
    origin + '/#/projects/' + id + '/' + (is2 ? (editor ? 'canvas' : 'preview') : editor ? 'scene' : 'scene-preview');
  try {
    console.log('open', url);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const log = { url, mode: key, chrome: browser.version(), viewport: page.viewportSize(), blocked, errors };
    if (is2) {
      await page.waitForFunction(
        () => document.querySelectorAll('[data-node-id] .vector-icon-node > svg').length === 10000,
        null,
        { timeout: 35000 },
      );
      await page.waitForTimeout(1200);
      const data = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-node-id] .vector-icon-node > svg'), (el) => {
          const p = el,
            b = p.getBoundingClientRect();
          return [
            el.closest('[data-node-id]').dataset.nodeId,
            [b.x + b.width / 2, b.y + b.height / 2].join(','),
            p.getAttribute('stroke'),
            b.x,
            b.y,
            b.width,
          ];
        }),
      );
      log.uniqueIds = new Set(data.map((n) => n[0])).size;
      log.uniqueCenters = new Set(data.map((n) => n[1])).size;
      log.displayedIcons = data.filter((n) => n[5] > 0).length;
      console.log(data[0], data.at(-1), log);
      save(key + '-icons', data);
      assert.equal(log.uniqueIds, 10000);
      assert.equal(log.uniqueCenters, 10000);
      assert.equal(log.displayedIcons, 10000);
    } else {
      await page.waitForFunction(
        () =>
          JSON.parse(document.querySelector('[data-scene-diagnostics]')?.dataset.sceneDiagnostics || 'null')
            ?.instanceCount === 3,
        null,
        { timeout: 30000 },
      );
      if (editor) await page.locator('.standalone-scene-usage summary').click();
      log.samples = [];
      for (let i = 0; i < 3; i++) {
        if (i) await page.waitForTimeout(2160);
        const d = await page.evaluate(() =>
          JSON.parse(document.querySelector('[data-scene-diagnostics]').dataset.sceneDiagnostics),
        );
        log.samples.push({ at: new Date().toISOString(), ...d });
        console.log(i, d.triangles, d.instanceCount, d.drawCalls, d.frameMs);
      }
    }
    await page.screenshot({ path: key + '.png', timeout: 25000 });
    save(key, log);
    console.log('done', key, blocked, errors);
    assert.equal(blocked.length + errors.length, 0);
    if (!is2) assert.ok(log.samples.every((d) => d.triangles >= 1e6));
  } catch (e) {
    console.log('details', blocked, errors);
    throw e;
  } finally {
    await browser.close();
  }
})();
