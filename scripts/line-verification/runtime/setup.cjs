const { open, origin, call, save, load, sceneReady } = require('./common.cjs'),
  fs = require('fs'),
  { pathToFileURL } = require('url'),
  assert = require('node:assert/strict');
(async () => {
  const { publishU2, verifyU2 } = await import(pathToFileURL(process.env.F + '/scripts/line-sources/u2.mjs'));
  const file = process.env.LINE_MODEL;
  const id = fs.existsSync('3d.json') ? load('3d').id : await publishU2(call, file);
  save('3d', { id });
  await verifyU2(call, id, file);
  const { browser, page } = await open();
  try {
    const c = await sceneReady(page, id);
    console.log(await c.boundingBox(), (await page.locator('body').innerText()).slice(-360));
    await page.screenshot({ path: 'source.png' });
    if (!fs.existsSync('2d.json')) {
      await page.goto(origin + '/#/templates');
      await page.getByRole('tab', { name: /2D 看板模板/ }).click();
      const t = page
        .locator('.template-card')
        .filter({ has: page.getByRole('heading', { name: '智能制造数字化管控平台', exact: true }) });
      await t.getByRole('button', { name: '用模板创建项目' }).click();
      await page.getByRole('dialog').getByRole('textbox').fill('SMT 生产看板 · 本地验证');
      const r = page.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/v1/projects' && r.request().method() === 'POST',
      );
      await page.getByRole('button', { name: '创建并进入编辑器', exact: true }).click();
      const { project } = await (await r).json();
      await page.locator('.canvas-document-meta .is-dirty').waitFor();
      const q = page.waitForResponse(
        (r) => new URL(r.url()).pathname.endsWith('/canvas') && r.request().method() === 'PATCH',
      );
      await page.getByRole('button', { name: '保存画布', exact: true }).click();
      const { canvas } = await (await q).json();
      assert.ok(canvas.nodes.length > 20);
      save('2d', { id: project.id });
      console.log('2D', canvas.nodes.length);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
