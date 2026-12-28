module.exports = async ({ page, log, state, save, assert, path, button, open, snap, list, card, wait, get }) => {
  const model = 'AOI-FBX.glb',
    image = 'AOI-复检.png',
    cv = 'CV-OBJ.gltf';
  const select = (type) =>
    page
      .locator('.resource-filters button')
      .filter({ hasText: type === 'model' ? '3D 模型' : '图片' })
      .click();
  const items = [
    [model, 'model'],
    [cv, 'model'],
    [image, 'image'],
  ];
  const content = (await get(path + '/canvas')).canvas;
  if (content.nodes.length === 3) {
    await open();
    for (const [name, type] of [items[0], items[2]]) {
      await select(type);
      const item = card(name);
      assert.equal((await list(type)).find((a) => a.id === state.assets[name].id).usage.count, 1);
      await item.scrollIntoViewIfNeeded();
      if (type === 'model') await item.locator('[data-model-cover-state=ready]').waitFor();
      await snap('bound-' + type, item);
      await button('删除', item).click();
      await page.locator('.resource-delete-warning').waitFor();
      await snap('warning-' + type, page.locator('.resource-delete-dialog'));
      await button('取消').click();
    }
    await page.goto('http://127.0.0.1:18970/#/projects/' + state.id + '/canvas');
    for (const n of content.nodes) {
      const item = page.locator('.canvas-node[data-node-id="' + n.id + '"]');
      await item.click();
      await button('删除组件').click();
      await item.waitFor({ state: 'detached' });
    }
    const [r] = await Promise.all([wait('PATCH', '/canvas'), button('保存画布').click()]);
    assert(r.ok());
    state.after = (await get(path + '/canvas')).canvas;
    assert.equal(state.after.nodes.length, 0);
    log('已解除全部引用并逐一移除 3 个组件');
  }
  await open();
  for (const [name, type] of items) {
    const row = state.assets[name];
    assert.equal(row.projectId, state.id);
    const before = (await list(type)).find((a) => a.id === row.id);
    if (!before) {
      assert(state.deleted.some((d) => d.id === row.id));
      continue;
    }
    assert.equal(before.usage.count, 0);
    assert.equal(before.originalFilename, name);
    await select(type);
    await button('删除', card(name)).click();
    await button('永久删除').waitFor();
    await snap('delete-' + name, page.locator('.resource-delete-dialog'));
    const [r] = await Promise.all([wait('DELETE', '/' + type + '-assets/' + row.id), button('永久删除').click()]);
    assert(r.ok());
    const message = page.getByText('资源“' + name + '”已永久删除。', { exact: true });
    await message.waitFor();
    await snap('deleted-' + name, message.locator('..'));
    assert(!(await list(type)).some((a) => a.id === row.id));
    state.deleted.push({ name, id: row.id, status: r.status(), removedFromList: true });
    log('删除并确认不再列出 ' + name);
  }
  state.complete = new Date().toISOString();
  save();
};
