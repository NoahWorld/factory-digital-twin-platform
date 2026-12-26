module.exports = (assert, registry) => {
  const run = (type, value, overrides = {}) => {
    const spec = registry["act-" + type];
    const defaults = Object.fromEntries(Object.entries(spec.fields).map(([key, field]) => [key, field.initial]));
    return spec.evaluate(Object.freeze({ ...defaults, value, ...overrides }));
  };

  const lights = ["无", "绿", "黄", "绿黄", "红", "绿红", "黄红", "绿黄红"];
  for (let value = 0; value <= 7; value++) {
    for (let flashing = 0; flashing <= 7; flashing++) {
      const lamp = run("stack-light", value, { flashing });
      assert.equal(lamp.metrics[0].value, lights[value]);
      assert.equal(lamp.metrics[1].value, lights[value & flashing]);
      assert.equal(lamp.tone, ["idle", "normal", "warning", "warning", "danger", "danger", "danger", "danger"][value]);
    }
  }
  assert.equal(run("cylinder", 0).status, "缩回到位");
  assert.equal(run("cylinder", 2, { stroke: 100 }).status, "缩回到位");
  assert.equal(run("cylinder", 5).status, "中间位");
  assert.equal(run("cylinder", 98, { stroke: 100 }).status, "伸出到位");
  assert.equal(run("cylinder", 121).tone, "danger");
  assert.equal(run("gripper", 0).tone, "warning");
  assert.equal(run("gripper", 31.5).status, "开距匹配");
  assert.equal(run("gripper", 32.5).tone, "normal");
  assert.equal(run("gripper", 33).tone, "idle");
  assert.equal(run("servo-joint", 179, { target: -179 }).metrics[1].value, "2°");
  assert.equal(run("servo-joint", -179, { target: 179 }).metrics[1].value, "-2°");
  assert.equal(run("servo-joint", -180, { target: 180, tolerance: 0 }).status, "已定位");
  assert.equal(run("servo-joint", 89).tone, "normal");
  assert.equal(run("vacuum-cup", 0).tone, "idle");
  assert.equal(run("vacuum-cup", 44).tone, "warning");
  assert.equal(run("vacuum-cup", 45).tone, "normal");
  assert.equal(run("vacuum-cup", 50, { diameter: 20 }).metrics[1].value, "15.71 N");
  assert.equal(run("tape-reel", 0, { rate: 0 }).tone, "danger");
  assert.equal(run("tape-reel", 5, { rate: 0 }).metrics[1].value, "—");
  assert.equal(run("tape-reel", 2400).tone, "warning");
  assert.equal(run("tape-reel", 2401).tone, "normal");
  assert.equal(run("photoeye", 60).metrics[1].value, "ON");
  assert.equal(run("photoeye", 60, { darkOn: 1 }).metrics[1].value, "OFF");
  assert.equal(run("photoeye", 59, { darkOn: 1 }).metrics[1].value, "ON");
  assert.equal(run("photoeye", 59).status, "光束受阻");
  assert.equal(run("vision-camera", 15).status, "通过");
  assert.equal(run("vision-camera", 16).status, "待复判");
  assert.equal(run("vision-camera", 36).status, "判退");
};
