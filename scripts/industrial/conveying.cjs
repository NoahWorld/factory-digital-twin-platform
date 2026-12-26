// Use process data independent of the editor's initial samples.
module.exports = (assert, registry) => {
  const read = (type, values) => registry["convey-" + type].evaluate(Object.freeze(values));
  const metrics = result => result.metrics.map(item => item.value);

  const run = { value: 2, length: 18, pitch: 500 };
  assert.deepEqual(metrics(read("belt", run)), ["9 s", "240 件/分"]);
  const reverse = read("belt", { ...run, value: -2 });
  assert.equal(reverse.status, "反向输送");
  assert.deepEqual(metrics(reverse), metrics(read("belt", run)));
  assert.deepEqual(metrics(read("belt", { ...run, value: 0 })), ["—", "0 件/分"]);
  assert.equal(metrics(read("belt", { ...run, length: 36 }))[0], "18 s");
  assert.equal(metrics(read("belt", { ...run, value: Number.MIN_VALUE }))[0], ">99999 s");

  // Three 200 mm trays with two 50 mm gaps fit exactly.
  const pile = { value: 3, length: 700, size: 200, gap: 50 };
  assert.deepEqual(metrics(read("rollers", pile)), ["3 件", "0 mm"]);
  assert.equal(read("rollers", pile).status, "停止进料");
  assert.equal(read("rollers", { ...pile, length: 699 }).tone, "danger");
  assert.equal(read("rollers", { ...pile, value: 0 }).status, "空线");
  assert.equal(read("rollers", { ...pile, length: 100, value: 0 }).status, "空间不足");

  const fork = { value: 0, branch: 27, tolerance: 1.5 };
  assert.equal(read("diverter", fork).status, "直行对中");
  assert.equal(read("diverter", { ...fork, value: -28.5 }).status, "右路对中");
  assert.equal(read("diverter", { ...fork, value: 25.5 }).status, "左路对中");
  assert.equal(read("diverter", { ...fork, value: 25.49 }).tone, "warning");
  assert.equal(read("diverter", { ...fork, value: 13.5 }).status, "等待对中");

  const piston = { value: 4, clear: 4, block: 32, travel: 50 };
  assert.equal(read("stop", piston).status, "可放行");
  assert.equal(read("stop", { ...piston, value: 5 }).status, "过渡位置");
  assert.equal(read("stop", { ...piston, value: 32 }).status, "已挡停");
  assert.equal(read("stop", { ...piston, value: 50 }).tone, "normal");
  assert.equal(read("stop", { ...piston, value: 51 }).tone, "danger");
  assert.deepEqual(metrics(read("stop", { ...piston, value: 51 })), ["102%", "1 mm"]);

  const ring = { value: 360, stations: 10, tolerance: 2 };
  assert.deepEqual(metrics(read("index", ring)), ["1 号", "0°"]);
  assert.equal(read("index", { ...ring, value: 358 }).status, "定位完成");
  assert.equal(read("index", { ...ring, value: 357.9 }).tone, "warning");
  assert.deepEqual(metrics(read("index", { ...ring, value: 72 })), ["3 号", "0°"]);
  assert.equal(read("index", { stations: 7, value: 360 / 7, tolerance: 0 }).tone, "normal");

  const slope = { value: 30, length: 9.81, friction: 0 };
  assert.deepEqual(metrics(read("chute", slope)), ["0°", "2 s"]);
  assert.equal(read("chute", { ...slope, value: 0 }).status, "滞留风险");
  assert.deepEqual(metrics(read("chute", { ...slope, value: 45, friction: 1 })), ["45°", "—"]);
  assert.equal(read("chute", { ...slope, value: 46, friction: 1 }).status, "可自滑");

  const skew = { value: 300, right: 200, span: 100, tolerance: 5 };
  assert.deepEqual(metrics(read("chain", skew)), ["100 mm", "45°"]);
  assert.equal(read("chain", skew).status, "左侧超前");
  assert.equal(read("chain", { ...skew, value: 195 }).status, "双链同步");
  assert.equal(read("chain", { ...skew, value: 194 }).status, "右侧超前");
  assert.equal(read("chain", { ...skew, value: 205 }).tone, "normal");

  const batch = { value: 19, total: 20, minimum: 95 };
  assert.deepEqual(metrics(read("scan", batch)), ["95%", "1 件"]);
  assert.equal(read("scan", batch).tone, "normal");
  assert.equal(read("scan", { ...batch, value: 18 }).tone, "warning");
  assert.equal(read("scan", { ...batch, value: 21 }).tone, "danger");
  assert.equal(read("scan", { ...batch, total: 0, value: 0 }).tone, "idle");
  assert.equal(metrics(read("scan", { total: 100000, value: 99999, minimum: 100 }))[0], "<100%");
};
