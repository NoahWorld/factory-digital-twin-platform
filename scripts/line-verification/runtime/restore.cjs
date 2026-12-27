const { call, save, load } = require('./common.cjs'),
  fs = require('fs'),
  assert = require('node:assert/strict'),
  { createHash } = require('node:crypto');
(async () => {
  const output = {};
  for (const [k, n] of [
    ['2d', 'canvas'],
    ['3d', 'scene'],
  ]) {
    const src = '/projects/' + load(k).id + '/' + n;
    const data = (await call(src))[n];
    save(n, data);
    const copy = load(n);
    assert.deepEqual(copy, data);
    const { project } = await call('/projects', {
      name: k === '2d' ? '生产总览 · 从文本恢复' : 'SMT-U2 · 从文本恢复',
      projectType: k,
    });
    const path = '/projects/' + project.id;
    let config;
    if (k === '3d') {
      const bytes = fs.readFileSync(process.env.LINE_MODEL);
      const { modelAsset } = await call(path + '/model-assets?filename=SMT-U2.glb', bytes);
      assert.equal(modelAsset.state, 'ready');
      assert.notEqual(copy.instances[0].modelAssetId, modelAsset.id);
      copy.instances[0].modelAssetId = modelAsset.id;
      config = { settings: copy.settings, upsertInstances: copy.instances, deleteInstanceIds: [] };
    } else config = { theme: copy.theme, upsertNodes: copy.nodes, deleteNodeIds: [] };
    await call(path + '/' + n, { expectedRevision: 0, ...config }, 'PATCH');
    const d = (await call(path + '/' + n))[n];
    assert.equal(d.revision, 1);
    assert.notEqual(d.projectId, copy.projectId);
    const keys =
      k === '3d'
        ? ['settings', 'instances', 'decorations', 'fluids', 'roomAlarms', 'staticMap']
        : ['width', 'height', 'theme', 'nodes'];
    for (const key of keys) assert.deepEqual(d[key], copy[key]);
    save(n + '-restored', d);
    output[k] = {
      id: project.id,
      configurationSHA256: createHash('sha256')
        .update(fs.readFileSync(n + '.json'))
        .digest('hex'),
      fields: keys,
      count: (d.nodes || d.instances).length,
    };
    console.log(k, '通过', output[k].count);
  }
  save('restored', output);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
