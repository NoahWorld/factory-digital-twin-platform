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
      await navigation('方案对比').click();
      await page.getByText('478', { exact: false }).first().waitFor();
      await page.waitForTimeout(300);
      await page.locator('.spp-history').screenshot({ path: join(__dirname, '04-模拟跨期查询.png') });
      await page.getByRole('button', { name: /基线方案/ }).click();
      await page.locator('.pl-result').getByText(verified[0].id, { exact: false }).waitFor();
      await navigation('数字孪生').click();
      await page.getByLabel('仿真时长（秒）', { exact: true }).fill('28800');
      const slider = page.getByLabel('回放进度', { exact: true });
      await slider.waitFor();
      await page.getByRole('button', { name: '运行数据', exact: true }).click();
      await page.waitForTimeout(350);
      console.log((await page.locator('.spp-editor').innerText()).slice(0, 420));
      const originData = JSON.parse(fs.readFileSync(join(__dirname, 'simulation.json'))).rows[0];
      assert.equal(originData.id, verified[0].id);
      const chan = originData.result.scopes[0].dynamics.channels.filter((c) => c.kind === 'variable');
      assert.equal(chan.length, 3);
      const samples = [];
      for (const key of ['Home', ...Array(10).fill('PageUp'), 'End']) {
        await slider.focus();
        await slider.press(key);
        await page.waitForTimeout(150);
        const t = Number(await slider.inputValue()),
          values = (await page.locator('.spp-reading output').allInnerTexts()).map(Number);
        assert.deepEqual(
          values,
          chan.map((ch) => ch.points.find((p) => p[0] === t)[1]),
        );
        assert.equal(values[0], values[1] + values[2]);
        samples.push({ t, loaded: values[0], out: values[1], inLine: values[2] });
        if (t === 14400) {
          const box = await page.locator('.spp-editor').boundingBox(),
            last = await page.locator('.spp-reading').last().boundingBox();
          await page.screenshot({
            path: join(__dirname, '05-历史指标定位.png'),
            clip: { ...box, height: last.y + last.height - box.y + 12 },
          });
        }
      }
      assert.equal(samples.at(-1).out, verified[0].hourly[7]);
      fs.writeFileSync(
        join(__dirname, 'playback-check.json'),
        JSON.stringify({ project, route, matchedId: verified[0].id, units: '仿真秒、块', samples }, null, 2),
      );
      console.log(samples);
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
