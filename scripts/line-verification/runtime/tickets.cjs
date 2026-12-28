const { open, origin, call, save, load } = require('./common.cjs'),
  assert = require('node:assert/strict');
(async () => {
  const { c, model } = load('linked'),
    path = '/projects/' + c + '/canvas';
  const { browser, page } = await open('chrome', { width: 1920, height: 1080 });
  try {
    const url = origin + '/#/projects/' + c + '/preview';
    await page.goto(url);
    const get = (id) => page.locator('[data-node-id="' + id + '"]');
    const ready = () =>
      get(model).locator('.model-3d-node[data-cover-state=ready] canvas').first().waitFor({ timeout: 40000 });
    await ready();
    const { canvas } = await call(path);
    const issues = [
      ['AOI 检测机', '复检积压 12 块', 'WO-071', '紧急', '待接单', '核对 AOI 的复检队列。'],
      ['接驳台', '板件等待 45 秒', 'WO-082', '普通', '处理中', '检查接驳台下游放行信号。'],
    ];
    if (canvas.revision === 2) {
      const alarms = await page.evaluate(async () => {
        const { createCanvasNode } = await import('/src/canvas/types.ts');
        return [0, 1].map((i) => [
          createCanvasNode('alarm-list', 452 + i * 432, 834, 10),
          createCanvasNode('service-desk', 1316, 834, 11),
        ]);
      });
      alarms.forEach(([a, t], i) => {
        const [device, text, no, priority, state, detail] = issues[i];
        Object.assign(a, { width: 419, height: 236 });
        Object.assign(a.props, canvas.nodes.find((x) => x.type === 'alarm-list').props, {
          title: '模拟告警  ·  点击查看工单',
          items: [{ time: i ? '09:18' : '09:12', source: device, message: text, tone: i ? 'warning' : 'danger' }],
        });
        a.interaction = {
          hiddenInPreview: false,
          clickActions: alarms.map(([, ticket], j) => ({
            type: 'panel',
            nodeId: ticket.id,
            operation: i === j ? 'show' : 'hide',
          })),
        };
        Object.assign(t, { width: 586, height: 236, interaction: { hiddenInPreview: i === 1, clickActions: [] } });
        Object.assign(t.props, {
          title: '关联工单  ·  ' + device,
          rows: [[no, text, priority, state, detail]],
          accentColor: '#25c59f',
        });
      });
      const ids = canvas.nodes.filter((x) => ['alarm-list', 'data-table'].includes(x.type)).map((x) => x.id);
      assert.equal(ids.length, 2);
      await call(path, { expectedRevision: 2, upsertNodes: alarms.flat(), deleteNodeIds: ids }, 'PATCH');
    }
    const { canvas: saved } = await call(path);
    const entry = (type) => saved.nodes.filter((x) => x.type === type);
    const alarms = entry('alarm-list').sort((a, b) => a.x - b.x),
      tickets = entry('service-desk');
    assert.equal(alarms.length, 2);
    assert.equal(tickets.length, 2);
    const snapshots = [];
    for (let k = 0; k < 2; k++) {
      await page.reload();
      await ready();
      await page.evaluate(() => document.fonts.ready);
      const ticket = page.locator('[data-node-id] .general-widget');
      assert.equal(await ticket.count(), 1);
      assert.match(await ticket.innerText(), /WO-071/);
      for (const i of [1, 0]) {
        await get(alarms[i].id).click();
        await ticket.getByText(issues[i][2], { exact: true }).waitFor({ timeout: 3800 });
        assert.equal(await ticket.count(), 1);
        await ticket.locator('summary').click();
        const text = await ticket.innerText();
        for (const v of issues[i]) assert.ok(text.includes(v), v + ' missing ' + text);
        assert.ok(!text.includes(issues[1 - i][2]));
        snapshots.push({ reload: k + 1, alarm: issues[i][0], ticket: text });
        const a = await get(alarms[0].id).boundingBox(),
          b = await ticket.boundingBox();
        if (!k)
          await page.screenshot({
            path: 'work-' + issues[i][2] + '.png',
            clip: { x: a.x, y: a.y, width: b.x + b.width - a.x, height: a.height },
          });
      }
    }
    save('alarm-check', {
      actions: alarms.map((x) => x.interaction),
      tickets: tickets.map((x) => x.props),
      snapshots,
      revision: saved.revision,
    });
    console.log('模拟告警切换工单，两次加载共四次核对通过');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
