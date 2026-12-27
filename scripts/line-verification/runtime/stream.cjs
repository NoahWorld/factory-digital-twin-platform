const { open, origin, call, save, load, sceneReady } = require('./common.cjs'),
  assert = require('node:assert/strict');
const http = require('node:http'),
  fs = require('node:fs'),
  { once } = require('node:events'),
  { chromium } = require('playwright');
(async () => {
  const { browser, page } = await open();
  let client, server;
  const streams = new Set();
  try {
    const id = load('3d').id;
    const requests = [];
    page.on('response', (r) => {
      if (r.status() === 200 && /model\/gltf|octet-stream/.test(r.headers()['content-type']))
        requests.push(r.headers()['content-length']);
    });
    await sceneReady(page, id);
    await page.mouse.move(640, 360);
    await page.mouse.wheel(0, -245);
    await page.waitForTimeout(500);
    const dc = await page.context().newCDPSession(page);
    let sent = 0,
      turns = 0,
      base;
    dc.on('Page.screencastFrame', async ({ data, sessionId }) => {
      const b = Buffer.from(data, 'base64'),
        h = Buffer.alloc(4);
      h.writeUInt32BE(b.length);
      for (const out of streams)
        if (!out.writableNeedDrain) {
          out.write(Buffer.concat([h, b]));
          sent++;
        }
      await dc.send('Page.screencastFrameAck', { sessionId }).catch((e) => {
        if (!page.isClosed()) console.error(e.message);
      });
    });
    server = http.createServer(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      if ('http://' + req.headers.host !== base || (req.headers.origin && req.headers.origin !== base)) {
        res.writeHead(403);
        res.end();
        return;
      }
      if (req.url === '/' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' });
        res.end(fs.readFileSync('receiver.html'));
      } else if (req.method === 'GET' && req.url === '/stream') {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.flushHeaders();
        streams.add(res);
        res.on('close', () => streams.delete(res));
      } else if (req.method === 'POST' && req.url === '/turn' && req.headers.origin === base) {
        await page.mouse.move(620, 355);
        await page.mouse.down();
        await page.mouse.move(791, 310, { steps: 14 });
        await page.mouse.up();
        turns++;
        res.end('ok');
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = 'http://127.0.0.1:' + server.address().port;
    client = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--disable-webgl', '--disable-gpu', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    });
    const p = await client.newPage({
      viewport: { width: 1130, height: 835 },
      locale: 'zh-CN',
      serviceWorkers: 'block',
    });
    const paths = [];
    p.on('pageerror', (e) => console.error(e.message));
    await p.route('**/*', (r) => {
      const u = new URL(r.request().url());
      paths.push(u.pathname);
      return u.origin === base ? r.continue() : r.abort();
    });
    await p.goto(base, { waitUntil: 'domcontentloaded' });
    await dc.send('Page.startScreencast', { format: 'jpeg', quality: 86, everyNthFrame: 1 });
    const start = Date.now();
    await p.waitForFunction(() => tally.frames >= 4, null, { timeout: 12000 });
    await p.screenshot({ path: 'stream-start.png' });
    const a = await p.evaluate(() => ({ ...tally }));
    await p.getByRole('button', { name: '旋转视角' }).click();
    await p.waitForFunction((n) => tally.rotations === 1 && tally.frames > n + 14, a.frames, { timeout: 15000 });
    await p.waitForTimeout(1200);
    await p.screenshot({ path: 'stream-end.png' });
    const b = await p.evaluate(() => ({
      ...tally,
      webgl: document.getElementById('gpu').textContent,
      dimensions: document.getElementById('size').textContent,
    }));
    const stats = {
      origin: '127.0.0.1',
      serverBrowser: browser.version(),
      serverModelBytes: requests,
      receiverBrowser: client.version(),
      clientRequests: paths,
      turns,
      sent,
      elapsedMs: Date.now() - start,
      ...b,
    };
    console.log(stats);
    assert.equal(b.webgl, '不可用');
    assert.equal(b.dimensions, '1280 × 720');
    assert.equal(turns, 1);
    assert.deepEqual(paths, ['/', '/stream', '/turn']);
    assert.ok(requests.some((n) => n === String(fs.statSync(process.env.LINE_MODEL).size)));
    save('stream', stats);
    if (process.env.DEMO === '1') {
      console.log('本机观察入口 ' + base + '，按 Ctrl+C 结束');
      await once(process, 'SIGINT');
    }
    await dc.send('Page.stopScreencast');
  } finally {
    for (const out of streams) out.end();
    server?.close();
    await client?.close();
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
