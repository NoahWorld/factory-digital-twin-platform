const { open, origin, call, save, load } = require('./common.cjs'),
  assert = require('node:assert/strict');
const { c, s, label, button, model, count } = load('linked');
async function run(channel, hasTouch) {
  const { browser, page } = await open(channel, { width: 1536, height: 864 }, hasTouch);
  const data = {
    channel,
    version: browser.version(),
    hasTouch,
    viewport: page.viewportSize(),
    time: new Date().toISOString(),
  };
  try {
    const id = (i) => page.locator('[data-node-id="' + i + '"]');
    await page.goto(origin + '/#/projects/' + c + '/preview');
    await id(model).locator('.model-3d-node[data-cover-state=ready] canvas').first().waitFor({ timeout: 14000 });
    await page.waitForTimeout(1150);
    const applied = await page.evaluate(() => {
      window.list = Array.from(document.querySelectorAll('[data-node-id]'));
      window.viewport3d = document.querySelector('.model-3d-node canvas');
      window.events = [];
      for (const type of ['pointerdown', 'pointerup', 'touchstart', 'click'])
        document.addEventListener(
          type,
          (e) =>
            window.events.push({
              type: e.type,
              source: e.pointerType,
              trusted: e.isTrusted,
              target: e.target.closest('[data-node-id]')?.getAttribute('aria-label'),
            }),
          true,
        );
      return { n: window.list.length, points: navigator.maxTouchPoints };
    });
    assert.equal(applied.n, count);
    Object.assign(data, applied);
    data.start = await id(label).innerText();
    await page.screenshot({ path: channel + '-start.png' });
    const act = async (el) => (hasTouch ? el.tap({ timeout: 4800 }) : el.click({ timeout: 4800 }));
    await act(id(button));
    await page.waitForTimeout(1200);
    data.after2d = await id(label).innerText();
    await page.screenshot({ path: channel + '-focus.png' });
    console.log(channel, data);
    assert.match(data.after2d, /已发出定位/);
    await act(id(model).locator('canvas').first());
    await page.waitForTimeout(550);
    data.after3d = await id(label).innerText();
    Object.assign(
      data,
      await page.evaluate(() => ({
        events: window.events,
        sameDOM: window.list.filter((n) => n === document.querySelector('[data-node-id="' + n.dataset.nodeId + '"]'))
          .length,
        sameCanvas: window.viewport3d === document.querySelector('.model-3d-node canvas'),
        modelFetches: performance.getEntriesByType('resource').filter((r) => r.name.includes('/content')).length,
      })),
    );
    await page.screenshot({ path: channel + '-touch.png' });
    console.log(data.after3d, data.sameDOM, data.sameCanvas, data.events);
    assert.match(data.after3d, /3,360/);
    assert.equal(data.sameDOM, count);
    assert.ok(data.sameCanvas);
    assert.equal(
      data.events.filter((e) => e.trusted && e.type === 'pointerdown' && e.source === (hasTouch ? 'touch' : 'mouse'))
        .length,
      2,
    );
    save(channel + '-interaction', data);
  } catch (e) {
    await page.screenshot({ path: channel + '-debug.png' });
    console.log((await page.locator('body').innerText()).slice(0, 320));
    throw e;
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const [name, t] of [
    ['chrome', true],
    ['msedge', false],
  ])
    await run(name, t);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
