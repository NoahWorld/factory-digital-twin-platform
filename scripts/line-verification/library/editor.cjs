module.exports = async function editor({
  page,
  log,
  save,
  choose,
  button,
  snap,
  png,
  path,
  get,
  wait,
  open,
  card,
  list,
  state,
  origin,
  assert,
}) {
  const work = origin + '/#/projects/' + state.id + '/canvas';
  const canvas = page.locator('.canvas-surface').first();
  const drag = async (type, term, x, y) => {
    await page.getByLabel('搜索组件').fill(term);
    const item = page.locator('.palette-' + type).first();
    await item.scrollIntoViewIfNeeded();
    await item.hover();
    await page.mouse.down();
    const box = await canvas.boundingBox();
    const left = box.x + box.width * x,
      top = box.y + box.height * y;
    await page.mouse.move(left - 8, top, { steps: 6 });
    await page.mouse.move(left, top);
    await page.mouse.up();
    await page.waitForTimeout(150);
  };
  const fill = async (name, value) => {
    const i = page.getByLabel(name, { exact: true });
    await i.fill(value);
    await i.blur();
  };
  const canvasRead = async () => (await get(path + '/canvas')).canvas;
  const patch = async (text) => {
    const [r] = await Promise.all([wait('PATCH', '/canvas'), button(text).click()]);
    assert(r.ok(), '保存未成功 ' + r.status());
    const c = await canvasRead();
    log('回读第 ' + c.revision + ' 版 ' + c.nodes.length + ' 个组件');
    return c;
  };
  await page.goto(work);
  await canvas.waitFor();
  let content = await canvasRead();
  if (!content.nodes.length) {
    await drag('vector-icon', '矢量图标', 0.73, 0.23);
    await page.getByLabel('搜索图标').fill('AOI');
    const grid = page.getByRole('group', { name: '本地图标库' });
    assert.equal(await grid.getByRole('button').count(), 3);
    await button('自动光学检测机', grid).click();
    await fill('图标大小 (px)', '86');
    await fill('线条粗细', '1.8');
    await fill('图标颜色', '#18b8a1');
    const picker = page.locator('section.inspector-section').filter({ has: page.locator('.icon-picker') });
    await snap('icon-edit', picker);
    await drag('image', '图片', 0.73, 0.58);
    await choose(page.getByLabel('图片资源', { exact: true }), /AOI-复检/);
    const fit = page.getByLabel('图片填充', { exact: true });
    if (!(await fit.innerText()).includes('完整显示')) await choose(fit, '完整显示');
    await fill('圆角', '16');
    await snap('image-edit', page.locator('.component-inspector').first());
    await drag('model-3d', '3D 模型', 0.31, 0.48);
    await button('进入 3D 编辑器').click();
    await page.locator('.model-editor-page').waitFor();
    content = await canvasRead();
  }
  const image = content.nodes.find((n) => n.type === 'image'),
    icon = content.nodes.find((n) => n.type === 'vector-icon');
  assert.equal(icon.props.iconSize, 86);
  assert.equal(icon.props.strokeWidth, 1.8);
  assert.equal(icon.props.iconColor, '#18b8a1');
  assert.equal(image.props.fit, 'contain');
  assert.equal(image.props.borderRadius, 16);
  assert.equal(image.resourceRefs[0], state.assets[png].id);
  state.before = content;
  let model = content.nodes.find((n) => n.type === 'model-3d');
  if (!model.resourceRefs.includes(state.assets['AOI-FBX.glb'].id)) {
    if (!(await page.locator('.model-editor-page').count()))
      await page.goto(origin + '/#/projects/' + state.id + '/3d-editor/' + model.id);
    await choose(page.locator('button[id^=model-asset-]'), /AOI-FBX/);
    await page.locator('.model-scene-tree').waitFor();
    await page.getByLabel('自动旋转', { exact: true }).uncheck();
    await fill('搜索模型节点', 'aoi_cover_access-alloy');
    await page.locator('.model-scene-tree-select').filter({ hasText: 'aoi_cover_access-alloy' }).click();
    await snap('model-query', page.locator('.model-scene-tree-section'));
    await fill('位置 Y', '0.02');
    await fill('材质颜色', '#267bc2');
    await snap('model-transform', page.locator('.model-transform-section'));
    await snap('model-material', page.locator('.model-appearance-section'));
    await page.locator('.model-transform-section').evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await snap('model-edit', page.locator('.model-editor-page'));
    content = await patch('保存并返回');
    await canvas.waitFor();
  }
  state.config = content;
  model = content.nodes.find((n) => n.type === 'model-3d');
  assert.equal(model.props.transformOverrides['aoi_cover_access-alloy'].position[1], 0.02);
  assert.equal(model.props.appearanceOverrides['aoi_cover_access-alloy'].color, '#267bc2');
  await page.reload();
  await canvas.waitFor();
  await canvas.locator('canvas').first().waitFor();
  await page.waitForTimeout(1100);
  await snap('canvas-reload', canvas);
  log('画布重载核实模型、矢量图标和图片');
};
