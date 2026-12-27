const { assert, call, save, own } = require('./common.cjs');
const palette = [
  '#3064aa',
  '#277db5',
  '#168ebd',
  '#0ab5cb',
  '#0ecdca',
  '#4edeae',
  '#95e894',
  '#d8df65',
  '#ffbd43',
  '#ff8652',
  '#f64a64',
];
const nodes = Array.from({ length: 10000 }, (_, idx) => {
  const c = idx % 125,
    r = Math.floor(idx / 125),
    x = 30 + c * 14 + Math.floor(c / 25) * 25,
    y = 32 + r * 12 + Math.floor(r / 20) * 24;
  const color = palette[Math.round(5 + 2.5 * Math.sin(c * 0.105 + r * 0.15) + 2.5 * Math.cos(r * 0.156 - c * 0.071))];
  const props = { icon: 'process-valve', iconSize: 12, iconColor: color, strokeWidth: 3.6, rotation: 0, opacity: 1 };
  return {
    id: 'valve-' + idx,
    type: 'vector-icon',
    x: x - 12,
    y: y - 12,
    width: 24,
    height: 24,
    zIndex: idx,
    props,
    resourceRefs: [],
    dataBindingRefs: [],
  };
});
(async () => {
  const path = '/projects/' + (await own('2d', '二维阀门矩阵 · 万级图元验证')) + '/canvas';
  const { canvas } = await call(path);
  console.log(path, canvas.revision, canvas.width, canvas.height);
  function check(data) {
    const map = new Map(data.nodes.map((n) => [n.id, n]));
    assert.equal(map.size, data.nodes.length);
    for (const n of nodes.slice(0, map.size)) {
      const actual = map.get(n.id);
      assert.equal(actual.type, n.type);
      assert.deepEqual(actual.props, n.props);
      assert.equal(actual.x, n.x);
      assert.equal(actual.y, n.y);
    }
  }
  check(canvas);
  let rev = canvas.revision;
  for (let i = canvas.nodes.length; i < 10000; i += 100) {
    await call(path, { expectedRevision: rev++, upsertNodes: nodes.slice(i, i + 100), deleteNodeIds: [] }, 'PATCH');
    if (rev % 10 === 0) console.log(new Date().toISOString(), rev);
  }
  const { canvas: final } = await call(path);
  check(final);
  assert.equal(final.nodes.length, 10000);
  save('2d-readback', {
    width: final.width,
    height: final.height,
    revision: final.revision,
    nodes: final.nodes.map((n) => [n.id, n.x + 12, n.y + 12, n.props.icon, n.props.iconColor]),
  });
})();
