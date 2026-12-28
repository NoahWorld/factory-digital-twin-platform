const { chromium } = require('playwright'),
  fs = require('node:fs'),
  assert = require('node:assert/strict'),
  { join } = require('node:path');
const { cookie, origin } = JSON.parse(fs.readFileSync(process.argv[2] || join(__dirname, '../session.json')));
const { project, verified } = JSON.parse(fs.readFileSync(join(__dirname, 'history-check.json')));
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
async function main() {
  const chrome = await chromium.launch({
    channel: 'chrome',
    args: [
      '--disable-background-networking',
      '--disable-sync',
      '--disable-component-update',
      '--no-first-run',
      '--enable-unsafe-swiftshader',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
  });
  try {
    const ctx = await chrome.newContext({
      serviceWorkers: 'block',
      viewport: { width: 1400, height: 1140 },
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      deviceScaleFactor: 1.5,
    });
    await ctx.route('**/*', (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()));
    const [name, ...vals] = cookie.split('=');
    await ctx.addCookies([
      { name, value: vals.join('='), domain: '127.0.0.1', path: '/api/v1', httpOnly: true, sameSite: 'Lax' },
    ]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', (e) => console.error('error', e.message));
    const navigation = (n) => page.getByRole('navigation', { name: '仿真项目导航' }).getByRole('button', { name: n });
    const route = '#/plant-lines?project=' + project + '&version=1';
    await page.goto(origin + '/' + route, { waitUntil: 'domcontentloaded' });
    try {
      const suffix = Date.now().toString().slice(-6);
      const orders = ['A', 'B'].map((letter) => 'SMT-' + letter + '-' + suffix);
      const btn = (n) => page.getByRole('button', { name: n, exact: true });
      const mk = async (i) => {
        await navigation('订单管理').click();
        await btn('新建订单').click();
        await page.getByPlaceholder('输入订单编号').fill(orders[i]);
        await page.getByPlaceholder('需要交付的成品数').fill(i ? '1450' : '1400');
        await page.getByLabel('方案名称', { exact: true }).fill(i ? '协同提速复用' : '协同提速');
        await page.getByPlaceholder('例如班次、批次或客户要求').fill('本地模拟样本，日期为测试设定');
        await btn('保存订单').click();
        await page.locator('.ord-detail h2').filter({ hasText: orders[i] }).waitFor();
      };
      await page.getByLabel('仿真时长（秒）', { exact: true }).fill('28800');
      for (const [label, n] of [
        ['高速贴片', '15'],
        ['AOI 检测', '20'],
      ]) {
        await page.locator('.spp-nodes button').filter({ hasText: label }).click();
        await page.getByRole('textbox', { name: '加工时间', exact: true }).fill(n);
      }
      await mk(0);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await navigation('订单管理').click();
      await page.locator('.ord-list button').filter({ hasText: orders[0] }).click();
      await btn('载入方案调参').click();
      if (await btn('确认载入').isVisible()) await btn('确认载入').click();
      await page.locator('.spp-change').nth(1).waitFor();
      assert.equal(await page.getByLabel('仿真时长（秒）', { exact: true }).inputValue(), '28800');
      const changes = await page.locator('.spp-change').allInnerTexts();
      assert(changes.some((x) => x.includes('30 → 15')) && changes.some((x) => x.includes('24 → 20')));
      await mk(1);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await navigation('订单管理').click();
      await page.locator('.ord-list button').filter({ hasText: orders[1] }).click();
      await page.waitForTimeout(380);
      const raw = await page.evaluate(
        async (url) => {
          const r = await fetch(url);
          if (!r.ok) throw Error(String(r.status));
          return (await r.json()).orders;
        },
        '/api/v1/plant-projects/' + project + '/orders?version=1',
      );
      const saved = raw.filter((x) => orders.includes(x.number));
      assert.equal(saved.length, 2);
      assert.deepEqual(saved[0].changes, saved[1].changes);
      for (const s of saved) {
        assert.equal(s.changes.length, 2);
        assert.equal(s.seconds, 28800);
        assert.equal(s.latest.id, verified[2].id);
      }
      await page.locator('.ord-page').screenshot({ path: join(__dirname, '06-订单方案复用.png') });
      fs.writeFileSync(join(__dirname, 'orders.json'), JSON.stringify({ project, orders, changes, saved }, null, 2));
      console.log(orders, changes);
    } catch (e) {
      console.log((await page.locator('body').innerText()).slice(0, 670));
      throw e;
    }
  } finally {
    await chrome.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
