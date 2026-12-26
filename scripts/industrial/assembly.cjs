module.exports = (assert, registry) => {
  const run = (id, overrides) => {
    const spec = registry["assembly-" + id];
    const defaults = Object.fromEntries(Object.entries(spec.fields).map(([key, field]) => [key, field.initial]));
    const input = Object.freeze({ ...defaults, ...overrides });
    const result = spec.evaluate(input);
    assert.deepEqual(result, spec.evaluate(input), id + " evaluation must be deterministic");
    return result;
  };

  const torque = (value, limits = {}) => run("screwdriver", { value, ...limits });
  assert.equal(torque(0.699).status, "欠扭");
  assert.equal(torque(0.7).tone, "normal");
  assert.equal(torque(0.9).tone, "normal");
  assert.equal(torque(0.901).status, "过扭");
  assert.equal(torque(0.82).metrics[1].value, "0.08 N·m");
  assert.equal(torque(0.82, { low: 1, high: 2 }).metrics[1].value, "0.18 N·m");
  assert.equal(torque(0.82).status, "扭矩合格");

  const press = (value, settings = {}) => run("servo-press", { value, ...settings });
  assert.equal(press(0, { depth: 0 }).tone, "idle");
  assert.equal(press(4.6).tone, "normal");
  assert.equal(press(5.4).tone, "normal"); // Avoid false alarms on a floating point boundary.
  assert.equal(press(5.401).status, "压装力过高");
  assert.equal(press(5.2, { depth: 12 }).status, "压装力不足");
  assert.equal(press(5.2, { stiffness: 0.52, tolerance: 0 }).status, "包络内");
  assert.equal(press(0.3, { stiffness: 0.1, depth: 3, tolerance: 0 }).tone, "normal");

  const rack = (value, settings = {}) => run("burn-in", { value, ...settings });
  assert.equal(rack(0).status, "待老化");
  assert.equal(rack(0, { loaded: 0 }).metrics[0].value, "—");
  assert.equal(rack(80.5, { planned: 120 }).metrics[0].value, "39.5 min");
  assert.equal(rack(480).status, "已到时");
  assert.equal(rack(481).metrics[0].value, "0 min");
  assert.equal(rack(1, { loaded: 16, slots: 16 }).metrics[1].value, "16 / 16");

  const testCabinet = (value, failed, total = 48) => run("test-cabinet", { value, failed, total });
  assert.equal(testCabinet(0, 0).metrics[0].value, "—");
  assert.equal(testCabinet(0, 0).tone, "idle");
  assert.equal(testCabinet(20, 0).status, "测试中");
  assert.equal(testCabinet(20, 4).metrics[0].value, "80%");
  assert.equal(testCabinet(20, 4).metrics[1].value, "28 项");
  assert.equal(testCabinet(20, 4).note, "通过 16 项 · 失败 4 项");
  assert.equal(testCabinet(48, 48).metrics[0].value, "0%");
  assert.equal(testCabinet(9999, 1, 9999).metrics[0].value, "99.99%");
  assert.equal(testCabinet(48, 0).status, "全部通过");
};
