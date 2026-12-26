// Process examples plus boundary behaviour, independent of editor defaults or a particular project.
module.exports = (assert, registry) => {
  const read = (name, fields) => registry["transport-" + name].evaluate(Object.freeze(fields));
  const numbers = result => result.metrics.map(item => item.value);

  const ride = { value: 18, distance: 150, speed: 2 };
  assert.deepEqual(numbers(read("agv", ride)), ["132 m", "1分6秒"]);
  assert.deepEqual(numbers(read("agv", { ...ride, speed: 0 })), ["132 m", "—"]);
  assert.equal(read("agv", { ...ride, speed: 0 }).tone, "idle");
  assert.equal(read("agv", { ...ride, value: 150, speed: 0 }).status, "已到达");
  assert.equal(read("agv", { ...ride, value: 151 }).tone, "danger");
  assert.deepEqual(numbers(read("agv", { ...ride, value: 151 })), ["1 m", "—"]);
  assert.equal(numbers(read("agv", { ...ride, speed: Number.MIN_VALUE }))[1], ">10000 h");
  assert.equal(numbers(read("agv", { distance: 0.4, value: 0.1, speed: 0.1 }))[1], "3 s");

  const charge = { value: 40, target: 80, capacity: 30, power: 8 };
  assert.deepEqual(numbers(read("charger", charge)), ["12 kWh", "1.5 h"]);
  assert.deepEqual(numbers(read("charger", { ...charge, power: 0 })), ["12 kWh", "—"]);
  assert.equal(read("charger", { ...charge, power: 0 }).status, "等待充电");
  assert.equal(read("charger", { ...charge, value: 80 }).status, "已达目标");
  assert.deepEqual(numbers(read("charger", { ...charge, value: 90, power: 0 })), ["0 kWh", "0 s"]);
  assert.equal(numbers(read("charger", { ...charge, power: 16 }))[1], "45分0秒");
  assert.equal(numbers(read("charger", { ...charge, power: Number.MIN_VALUE }))[1], ">10000 h");

  const rack = { capacity: 25, value: 20, warning: 80 };
  assert.equal(read("buffer", { ...rack, value: 0 }).tone, "idle");
  assert.equal(read("buffer", { ...rack, value: 19 }).tone, "normal");
  assert.equal(read("buffer", rack).tone, "warning");
  assert.deepEqual(numbers(read("buffer", rack)), ["80%", "5 层"]);
  assert.equal(read("buffer", { ...rack, value: 25, warning: 100 }).status, "已满载");
  const overflow = read("buffer", { ...rack, value: 26 });
  assert.equal(overflow.tone, "danger");
  assert.equal(overflow.metrics[1].label, "超出容量");
  assert.deepEqual(numbers(overflow), ["104%", "1 层"]);

  const hoist = { levels: 6, value: 2.5, target: 3, pitch: 1000, tolerance: 1 };
  assert.deepEqual(numbers(read("lift", hoist)), ["3 层", "500 mm"]);
  assert.equal(read("lift", hoist).status, "需上升");
  assert.equal(read("lift", { ...hoist, value: 3.002 }).status, "需下降");
  for (const value of [2.999, 3, 3.001]) {
    assert.equal(read("lift", { ...hoist, value }).status, "已到站");
  }
  assert.equal(read("lift", { ...hoist, value: 6.1 }).tone, "danger");
  assert.equal(read("lift", { ...hoist, value: 2.999, tolerance: 0 }).status, "需上升");
};
