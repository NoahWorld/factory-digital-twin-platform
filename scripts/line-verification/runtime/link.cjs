const { open, origin, call, save, load, sceneReady } = require('./common.cjs'),
  assert = require('node:assert/strict');
(async () => {
  const d = load('restored'),
    c = d['2d'].id,
    s = d['3d'].id,
    cp = '/projects/' + c + '/canvas',
    sp = '/projects/' + s + '/scene';
  const { browser, page } = await open('chrome', { width: 1600, height: 900 });
  try {
    if ((await call(cp)).canvas.revision === 1) {
      await page.goto(origin + '/#/projects/' + c + '/preview');
      await page.locator('.canvas-node').nth(30).waitFor();
      await page.waitForTimeout(1800);
      await page.screenshot({ path: 'restored2d.png' });
      const [model, label] = await page.evaluate(async () => {
        const { createCanvasNode } = await import('/src/canvas/types.ts');
        return [createCanvasNode('scene-3d', 458, 301, 7), createCanvasNode('plain-text', 624, 315, 35)];
      });
      await sceneReady(page, s);
      await page.screenshot({ path: 'restored3d.png' });
      const a = load('canvas-restored').nodes,
        byText = (t) => a.find((i) => i.props.text === t);
      const title = byText('智能制造数字化管控平台'),
        button = byText('运营总览  /  数据分析  /  设备状态'),
        panel = a.find((i) => i.type === 'panel-frame');
      title.props.text = 'SMT-U2  产线运行总览  ·  模拟数据';
      Object.assign(panel.props, { title: 'U2 折返线', subtitle: '8 个工位  /  模拟工况' });
      Object.assign(model, { width: 1004, height: 519 });
      Object.assign(model.props, { sceneProjectId: s, interactionEnabled: true });
      Object.assign(label, { width: 672, height: 48 });
      Object.assign(label.props, {
        text: '轻触上方定位按钮，查看整线',
        fontSize: 23,
        fontWeight: 700,
        align: 'center',
        textColor: '#35edbf',
        scrollMode: 'none',
      });
      Object.assign(button.props, {
        text: '◎   定位 SMT-U2 产线',
        fontSize: 22,
        align: 'center',
        backgroundOpacity: 1,
      });
      button.interaction = {
        hiddenInPreview: false,
        clickActions: [
          { type: 'focus-model', projectId: s, instanceId: 'smt-u2' },
          { type: 'set-text', nodeId: label.id, text: '已发出定位指令   /   轻触三维模型查看工位信息' },
        ],
      };
      const remove = a.filter((i) => i.type === 'image' || (i.type === 'card-title' && i.y > 290)).map((i) => i.id);
      const { canvas } = await call(
        cp,
        { expectedRevision: 1, upsertNodes: [model, label, button, title, panel], deleteNodeIds: remove },
        'PATCH',
      );
      save('linked', {
        c,
        s,
        label: label.id,
        button: button.id,
        model: model.id,
        count: canvas.nodes.length,
        trigger: button.interaction,
      });
    }
    const { scene } = await call(sp);
    const { label } = load('linked');
    if (scene.revision === 1) {
      const instance = scene.instances[0];
      instance.clickActions = [
        { type: 'set-text', nodeId: label, text: 'SMT-U2   /   8 个工位   ·   横移行程 3,360 mm' },
      ];
      await call(
        sp,
        {
          expectedRevision: 1,
          settings: { ...scene.settings, playAnimations: false },
          upsertInstances: [instance],
          deleteInstanceIds: [],
          linked2dProjectId: c,
        },
        'PATCH',
      );
    }
    console.log('2D/3D linked');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
