module.exports = (assert, registry) => {
  const read = (type, inputs) => registry["solder-" + type].evaluate(Object.freeze(inputs));
  const metrics = result => result.metrics.map(m => m.value);

  const pass = { value: 75, stroke: 300, speed: 50 };
  assert.deepEqual(metrics(read("printer", pass)), ["25%", "4.5 s"]);
  assert.deepEqual(metrics(read("printer", { ...pass, value: 0 })), ["0%", "6 s"]);
  assert.equal(read("printer", { ...pass, speed: 0 }).tone, "idle");
  assert.deepEqual(metrics(read("printer", { ...pass, speed: 0 })), ["25%", "—"]);
  assert.deepEqual(metrics(read("printer", { ...pass, value: 300, speed: 0 })), ["100%", "0 s"]);
  assert.deepEqual(metrics(read("printer", { ...pass, value: 330 })), ["110%", "30 mm"]);
  assert.equal(read("printer", { ...pass, value: 330 }).tone, "danger");
  assert.equal(metrics(read("printer", { ...pass, value: 299.999 }))[0], ">99.99%");
  assert.equal(metrics(read("printer", { ...pass, speed: Number.MIN_VALUE }))[1], ">24 h");

  const takt = { value: 24, target: 30 };
  assert.deepEqual(metrics(read("placer", takt)), ["−6 s", "150 板/h"]);
  assert.equal(read("placer", { ...takt, value: 30 }).status, "符合目标");
  assert.deepEqual(metrics(read("placer", { ...takt, value: 31 })), ["+1 s", "116 板/h"]);
  assert.equal(read("placer", { ...takt, value: 31 }).tone, "warning");
  assert.deepEqual(metrics(read("placer", { ...takt, value: 0 })), ["—", "—"]);
  assert.equal(metrics(read("placer", { ...takt, value: 0.8 }))[1], "4500 板/h");
  assert.equal(metrics(read("placer", { ...takt, value: Number.MIN_VALUE }))[1], ">9999999 板/h");

  const pieces = { value: 19, expected: 24 };
  assert.deepEqual(metrics(read("inserter", pieces)), ["24 件", "5 件"]);
  assert.equal(read("inserter", pieces).tone, "warning");
  assert.equal(read("inserter", { ...pieces, expected: 19 }).tone, "normal");
  assert.equal(read("inserter", { ...pieces, expected: 17 }).tone, "danger");
  assert.deepEqual(read("inserter", { ...pieces, expected: 17 }).metrics[1], { label: "多插件数", value: "2 件" });

  const bath = { low: 246, high: 270 };
  const at = value => read("wave", { ...bath, value });
  assert.equal(at(246).tone, "warning");
  assert.equal(at(270).tone, "warning");
  assert.equal(at(259).tone, "normal");
  assert.deepEqual(metrics(at(259)), ["13 °C", "11 °C"]);
  assert.equal(at(245.9).status, "温度过低");
  assert.equal(at(271).status, "温度过高");
  assert.deepEqual(at(245.9).metrics[0], { label: "低于下限", value: "0.1 °C" });
  assert.deepEqual(at(271).metrics[1], { label: "高于上限", value: "1 °C" });
  assert.deepEqual(metrics(read("wave", { value: 42, low: 40, high: 51 })), ["2 °C", "9 °C"]);
};
