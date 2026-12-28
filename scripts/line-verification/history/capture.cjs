const { chromium } = require('playwright'),
  fs = require('node:fs'),
  assert = require('node:assert/strict'),
  { pathToFileURL } = require('node:url'),
  { join } = require('node:path'),
  { createHash } = require('node:crypto');
const { origin } = JSON.parse(fs.readFileSync(process.argv[2] || join(__dirname, '../session.json')));
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
const out = __dirname,
  dir = join(out, 'reports');
fs.mkdirSync(dir, { recursive: true });
const filename = (path) => join(out, path),
  digest = (path) => createHash('sha256').update(fs.readFileSync(path)).digest('hex');
async function main() {
  const engine = await import(pathToFileURL(join(process.env.F, 'apps/web/src/plant/line.ts')));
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
      viewport: { width: 1480, height: 966 },
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      deviceScaleFactor: 1.5,
      acceptDownloads: true,
    });
    await ctx.route('**/*', (r) => {
      const u = new URL(r.request().url());
      if (u.origin === origin || (u.protocol === 'file:' && u.href.startsWith(pathToFileURL(dir + '/').href)))
        return r.continue();
      return r.abort();
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12500);
    page.on('pageerror', (e) => console.error('error', e.message));
    const btn = (name) => page.getByRole('navigation', { name: '演示菜单' }).getByRole('button', { name, exact: true });
    const save = (locator, name) => locator.screenshot({ path: filename(name + '.png'), timeout: 8000 });
    await page.goto(origin + '/#/plant-demo', { waitUntil: 'domcontentloaded' });
    await btn('仿真推演').waitFor();
    await page.waitForTimeout(2300);
    console.log('页面', (await page.locator('body').innerText()).slice(0, 180));
    const slider = page.getByLabel('仿真时间', { exact: true });
    await page.locator('button[title="暂停"]').click();
    const at = async () => Number(await slider.inputValue());
    const start = await at();
    await page.waitForTimeout(380);
    assert.equal(start, await at());
    await slider.focus();
    await slider.press('ArrowRight');
    const next = await at();
    assert.equal(next, start + 1);
    await page.getByLabel('回放速度').selectOption('30');
    await page.locator('button[title="播放"]').click();
    await page.waitForTimeout(800);
    await page.locator('button[title="暂停"]').click();
    const end = await at();
    assert(end > next);
    await btn('仿真推演').click();
    await page.locator('.smt-presets button').nth(2).click();
    await page.waitForTimeout(950);
    await save(page, '01-推演');
    const records = [];
    for (const [i, scenario] of engine.presets.entries()) {
      const { name, settings } = scenario;
      if (i) await btn('仿真推演').click();
      await page.locator('.smt-presets button').nth(i).click();
      await btn('方案对比').click();
      await page.locator('.smt-insight h3').filter({ hasText: name }).waitFor();
      if (i === 2) {
        await page.getByLabel('班次产量目标').fill('1400');
        await page.waitForTimeout(300);
        await save(page.locator('.smt-compare'), '02-对比与导出');
      }
      const [dl] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: '导出报告', exact: true }).click(),
      ]);
      const relpath = 'reports/' + (i + 1) + '-' + name + '.html',
        path = filename(relpath);
      await dl.saveAs(path);
      const web = await ctx.newPage();
      await web.setViewportSize({ width: 1100, height: 1430 });
      await web.goto(pathToFileURL(path).href);
      const tables = await web
        .locator('table')
        .evaluateAll((tables) =>
          tables.map((t) => Array.from(t.rows, (r) => Array.from(r.cells, (c) => c.textContent))),
        );
      const vals = tables[2]
        .find((r) => r[0] === '本案累计')
        .slice(1)
        .map((n) => Number(n.replaceAll(',', '')));
      const [loaded, first, count, inLine] = tables[1].slice(1).map((r) => Number(r.at(-1).replaceAll(',', '')));
      const result = engine.simulate(settings);
      assert.deepEqual(
        vals,
        Array.from({ length: 8 }, (_, h) => engine.atTime(result, (h + 1) * 3600).out),
      );
      assert.equal(loaded, count + inLine);
      assert.equal(count, vals[7]);
      assert.equal(result.finish.unloader[0], first);
      assert.deepEqual(
        tables[0].slice(1).map((r) => Number(r.at(-1))),
        [settings.placer, settings.aoi, settings.capacity, settings.stop],
      );
      const entry = {
        name,
        settings,
        loaded,
        first,
        count,
        inLine,
        hourly: vals,
        nativeDownload: dl.suggestedFilename(),
        relpath,
        sha256: digest(path),
      };
      records.push(entry);
      console.log(name, count, vals);
      if (i === 2) await save(web.locator('main'), '03-下载报告');
      await web.close();
      await page.getByRole('button', { name: '回到数字孪生' }).click();
    }
    fs.writeFileSync(
      filename('statistics.json'),
      JSON.stringify(
        {
          date: new Date(),
          origin,
          route: '#/plant-demo',
          engine: digest(join(process.env.F, 'apps/web/src/plant/line.ts')),
          playback: { paused: start, arrowRight: next, speed: 30, pausedAgain: end },
          records,
        },
        null,
        2,
      ),
    );
    fs.writeFileSync(
      filename('班次统计-外部转存.csv'),
      '\uFEFF' +
        [
          [
            '方案',
            '贴片节拍(秒)',
            'AOI节拍(秒)',
            '缓存容量(块)',
            '停检(分钟)',
            '上板数',
            '下板数',
            '在制',
            '首板(秒)',
            ...Array.from({ length: 8 }, (_, i) => i + 1 + 'h累计'),
          ],
          ...records.map((r) => [
            r.name,
            r.settings.placer,
            r.settings.aoi,
            r.settings.capacity,
            r.settings.stop,
            r.loaded,
            r.count,
            r.inLine,
            r.first,
            ...r.hourly,
          ]),
        ]
          .map((r) => r.join(','))
          .join('\r\n') +
        '\r\n',
    );
  } finally {
    await chrome.close();
  }
}
main().catch((e) => {
  console.error(e.message, e.stack);
  process.exitCode = 1;
});
