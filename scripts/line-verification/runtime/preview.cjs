const { open, origin, load } = require('./common.cjs');
const { c, model } = load('linked');
(async () => {
  const { page, browser } = await open('chrome', { width: 1440, height: 810 });
  try {
    await page.goto(origin + '/#/projects/' + c + '/preview');
    await page
      .locator('[data-node-id="' + model + '"] .model-3d-node[data-cover-state=ready] canvas')
      .first()
      .waitFor({ timeout: 45000 });
    console.log(
      '看板就绪。先点击“定位 SMT-U2 产线”，再点选模型，查看工位信息。点击底部告警卡片，再展开对应工单查看处理说明。关闭演示页后自动回收临时服务。',
    );
    if (process.env.SHOW_PREVIEW === '1' && !page.isClosed()) await new Promise((done) => page.once('close', done));
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
