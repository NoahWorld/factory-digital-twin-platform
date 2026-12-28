const { chromium } = require('playwright'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
const { origin, api, cookie, store } = JSON.parse(fs.readFileSync('../session.json'));
for (const url of [origin, api, store]) assert.equal(new URL(url).hostname, '127.0.0.1');
async function call(path, data, method = data ? 'POST' : 'GET', extra = {}, redirect = false) {
  const res = await fetch(api + '/api/v1' + path, {
    method,
    body: Buffer.isBuffer(data) ? data : JSON.stringify(data),
    redirect: 'manual',
    headers: {
      Origin: origin,
      'Content-Type': Buffer.isBuffer(data) ? 'model/gltf-binary' : 'application/json',
      cookie,
      ...extra,
    },
  });
  if (redirect && res.status === 302) {
    const url = new URL(res.headers.get('location'));
    assert.equal(url.origin, store);
    return url;
  }
  if (!res.ok) throw Error(method + ' ' + path + ' ' + res.status + ' ' + (await res.text()).slice(0, 400));
  return res.status === 204 ? null : res.json();
}
const save = (f, data) => fs.writeFileSync(f + '.json', JSON.stringify(data, null, 2) + '\n');
const load = (f) => JSON.parse(fs.readFileSync(f + '.json'));
async function open(channel = 'chrome', viewport = { width: 1280, height: 720 }, hasTouch = false, auth = true) {
  const browser = await chromium.launch({
    channel,
    headless: process.env.SHOW_PREVIEW !== '1',
    args: ['--enable-unsafe-swiftshader', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  try {
    const ctx = await browser.newContext({
      viewport: process.env.SHOW_PREVIEW === '1' ? null : viewport,
      locale: 'zh-CN',
      serviceWorkers: 'block',
      hasTouch,
      isMobile: hasTouch,
    });
    if (auth) {
      const [name, value] = cookie.split('=');
      await ctx.addCookies([{ name, value, domain: '127.0.0.1', path: '/api/v1', httpOnly: true, sameSite: 'Lax' }]);
    }
    await ctx.route('**/*', (r) => {
      const url = new URL(r.request().url());
      return url.hostname === '127.0.0.1' && url.protocol === 'http:' ? r.continue() : r.abort();
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log(e.message.slice(0, 180)));
    return { browser, page };
  } catch (e) {
    await browser.close();
    throw e;
  }
}
const sceneReady = async (page, id) => {
  await page.goto(origin + '/#/projects/' + id + '/scene-preview', { waitUntil: 'domcontentloaded' });
  const c = page.locator('.model-3d-node[data-cover-state="ready"] canvas').first();
  await c.waitFor({ state: 'visible', timeout: 45000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1100);
  return c;
};
module.exports = { open, origin, call, save, load, sceneReady };
