module.exports = (assert, registry) => {
  const read = (name, params) => registry["fluid-" + name].evaluate(Object.freeze(params));
  const metrics = row => row.metrics.map(item => item.value);
  const tank = value => read("tank", { value, capacity: 1500, low: 10, high: 88 });
  assert.deepEqual(metrics(tank(0)), ["0 L", "1500 L"]);
  assert.equal(tank(10).status, "低液位");
  assert.equal(tank(10.01).tone, "normal");
  assert.deepEqual(metrics(tank(52.5)), ["787.5 L", "712.5 L"]);
  assert.equal(tank(88).status, "高液位");
  assert.equal(tank(100).status, "满罐");
  assert.deepEqual(metrics(tank(100)), ["1500 L", "0 L"]);

  const pump = value => read("pump", { value, limit: 36, head: 100 });
  assert.equal(pump(0).tone, "idle");
  assert.equal(pump(36).tone, "normal");
  assert.deepEqual(metrics(pump(36)), ["10 L/s", "9.81 kW"]);
  assert.equal(pump(36.001).tone, "warning");
  assert.equal(metrics(read("pump", { value: 36, limit: 60, head: 0 }))[1], "0 kW");

  const valve = value => read("valve", { value, target: 40, tolerance: 0.1 });
  assert.equal(valve(40.1).status, "已到位");
  assert.equal(valve(39.9).status, "已到位");
  assert.equal(valve(39.89).status, "开度偏小");
  assert.equal(valve(100).status, "开度偏大");
  assert.deepEqual(metrics(valve(42.5)), ["40%", "2.5%"]);
  assert.equal(read("valve", { value: 0, target: 0, tolerance: 0 }).tone, "idle");
  assert.equal(read("valve", { value: 100, target: 100, tolerance: 0 }).status, "全开");

  const filter = value => read("filter", { value, warn: 25, alarm: 50 });
  assert.equal(filter(-1).status, "反向差压");
  assert.equal(metrics(filter(-1))[1], "—");
  assert.equal(filter(0).tone, "normal");
  assert.equal(filter(25).tone, "warning");
  assert.equal(filter(50).tone, "danger");
  assert.deepEqual(filter(51).metrics[1], { label: "超过报警", value: "1 kPa" });

  const mixer = value => read("mixer", { value, diameter: 1000, limit: Math.PI });
  assert.equal(mixer(0).tone, "idle");
  assert.deepEqual(metrics(mixer(60)), ["3.14 m/s", "1 Hz"]);
  assert.equal(mixer(60).tone, "normal");
  assert.equal(mixer(61).tone, "danger");
  assert.equal(read("mixer", { value: 61, diameter: 500, limit: Math.PI }).tone, "normal");

  const heat = (value, flow = 3.6) => read("exchanger", { value, inlet: 60, flow });
  assert.deepEqual(metrics(heat(50)), ["10 °C", "41.86 kW"]);
  assert.equal(heat(60).status, "无温差");
  assert.equal(heat(70).status, "水侧吸热");
  assert.equal(heat(70).metrics[1].label, "吸热功率");
  assert.equal(heat(50, 0).status, "无水流");
  assert.equal(metrics(heat(50, 0))[1], "0 kW");

  const fan = value => read("tower", { value, rated: 800, power: 24 });
  assert.equal(fan(0).status, "风机停转");
  assert.deepEqual(metrics(fan(400)), ["50%", "3 kW"]);
  assert.deepEqual(metrics(fan(800)), ["100%", "24 kW"]);
  assert.deepEqual(metrics(fan(801)), ["—", "—"]);
  assert.equal(fan(801).tone, "danger");

  const pressure = value => read("compressor", { value, load: 0.6, unload: 0.8 });
  assert.equal(pressure(0.6).status, "达加载线");
  assert.equal(pressure(0.7).status, "回差区间");
  assert.deepEqual(metrics(pressure(0.7)), ["200 kPa", "100 kPa"]);
  assert.equal(pressure(0.8).status, "达卸载线");
  assert.deepEqual(pressure(0.845).metrics[1], { label: "越线压差", value: "45 kPa" });
};
