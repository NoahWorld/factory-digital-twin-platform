const { assert, call, save, own } = require('./common.cjs'),
  fs = require('fs');
const root = process.env.F,
  requireWeb = require('module').createRequire(root + '/apps/web/package.json'),
  T = requireWeb('three');
function model(file, label) {
  const bytes = fs.readFileSync(require('node:path').resolve(root, file));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const data = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const counts = data.meshes.map((m) =>
    m.primitives.reduce(
      (n, p) => n + ((p.mode ?? 4) == 4 ? data.accessors[p.indices ?? p.attributes.POSITION].count / 3 : 0),
      0,
    ),
  );
  const bounds = new T.Box3();
  let instantiated = 0;
  function visit(index, parent) {
    const n = data.nodes[index],
      m = new T.Matrix4();
    if (n.matrix) m.fromArray(n.matrix);
    else
      m.compose(
        new T.Vector3(...(n.translation ?? [0, 0, 0])),
        new T.Quaternion(...(n.rotation ?? [0, 0, 0, 1])),
        new T.Vector3(...(n.scale ?? [1, 1, 1])),
      );
    m.premultiply(parent);
    if (n.mesh !== undefined) {
      instantiated += counts[n.mesh];
      for (const p of data.meshes[n.mesh].primitives) {
        const { min, max } = data.accessors[p.attributes.POSITION];
        bounds.union(new T.Box3(new T.Vector3(...min), new T.Vector3(...max)).applyMatrix4(m));
      }
    }
    for (const child of n.children || []) visit(child, m);
  }
  for (const idx of data.scenes[data.scene ?? 0].nodes) visit(idx, new T.Matrix4());
  const center = bounds.getCenter(new T.Vector3()).toArray(),
    size = bounds.getSize(new T.Vector3()).toArray();
  const stats = {
    file,
    label,
    bytes: bytes.length,
    sha256: require('crypto').createHash('sha256').update(bytes).digest('hex'),
    meshDefinitions: counts.length,
    base: counts.reduce((a, b) => a + b),
    instantiated,
    center,
    size,
  };
  console.log(label, stats.base, instantiated, center, size);
  return { bytes, stats };
}
(async () => {
  const models = [
    model('apps/web/public/models/precision-pick-place.b8b3ed056c92.glb', '精密取放设备'),
    model(process.env.LINE_MODEL, 'SMT-U2 产线'),
    model('apps/web/public/models/aqua-helix-hd.c7f39acdb954.glb', '螺旋设备'),
  ];
  save(
    '3d-triangles',
    models.map((m) => m.stats),
  );
  const path = '/projects/' + (await own('3d', '三维设备组合 · 百万面片验证'));
  console.log(path);
  const { scene } = await call(path + '/scene');
  console.log(scene.settings.cameraView, scene.revision);
  const instances = [];
  for (const [k, m] of models.entries()) {
    const key = 'asset-' + k,
      filename = __dirname + '/' + key + '.json';
    if (!fs.existsSync(filename)) {
      const { modelAsset } = await call(path + '/model-assets?filename=scale-' + k + '.glb', m.bytes);
      assert.equal(modelAsset.state, 'ready');
      save(key, { id: modelAsset.id });
    }
    const { id } = JSON.parse(fs.readFileSync(filename));
    const { size, center, label } = m.stats;
    const s = 4 / Math.max(size[0], size[1], size[2]),
      position = [(k - 1) * 4.25 - center[0] * s, (size[1] / 2 - center[1]) * s, -center[2] * s];
    instances.push({
      id: 'line-' + k,
      assetId: null,
      label,
      modelAssetId: id,
      renderMode: 'interactive',
      sortOrder: k,
      visible: true,
      transform: { position, rotation: [0, 0, 0], scale: [s, s, s] },
    });
  }
  const settings = {
    ...scene.settings,
    cameraView: 'front',
    showGrid: true,
    autoRotate: false,
    playAnimations: false,
    backgroundColor: '#152334',
    modelScale: 1.78,
  };
  await call(
    path + '/scene',
    { expectedRevision: scene.revision, settings, upsertInstances: instances, deleteInstanceIds: [] },
    'PATCH',
  );
  const { scene: result } = await call(path + '/scene');
  assert.equal(result.instances.length, instances.length);
  save('3d-readback', { settings: result.settings, instances: result.instances, revision: result.revision });
})();
