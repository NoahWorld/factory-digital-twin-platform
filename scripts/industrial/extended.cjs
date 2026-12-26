module.exports = (assert, machines) => {
  function read(type, value, updates = {}) {
    const { fields, evaluate } = machines[type];
    const defaults = Object.fromEntries(Object.entries(fields).map(([name, spec]) => [name, spec.initial]));
    return evaluate(Object.freeze({ ...defaults, value, ...updates }));
  }
  const status = (type, value, expected, updates) => assert.equal(read(type, value, updates).status, expected, type);
  const metrics = (type, value, expected, updates) =>
    assert.deepEqual(read(type, value, updates).metrics.map(m => m.value), expected, type);

  // PCB processing. Boundary readings exactly on the configured thresholds must be stable.
  metrics("smt-loader", 26, ["6.5 min", "3.5 min"]);
  status("smt-loader", 12, "待补料");
  status("smt-spi", 10.2, "体积合格");
  status("smt-spi", 9.99, "少印");
  status("smt-spi", 13.81, "过印");
  metrics("smt-reflow", 780, ["50 s", "0 s"]);
  metrics("smt-reflow", 0, ["—", "—"]);
  status("smt-reflow", 975, "时长正常");
  status("smt-reflow", 480, "过炉过慢");
  metrics("smt-aoi", 8, ["3 板", "0.75 %"]);
  status("smt-aoi", 5, "无不良");
  status("smt-aoi", 10, "不良偏高");
  metrics("smt-laser", 499, ["001500", "1"]);
  metrics("smt-laser", 501, ["—", "1"]);
  status("smt-laser", 500, "号段用完");
  metrics("smt-unloader", 137, ["2 框", "38"]);
  status("smt-unloader", 100, "整框完成");
  metrics("tht-selective", 16, ["32 s", "35 s"]);
  status("tht-selective", 0, "仅余移动");
  metrics("tht-cutter", 10003, ["0 板", "3 次"]);
  status("tht-cutter", 9989, "不足一板");
  status("tht-cutter", 9988, "可剪切");
  metrics("tht-flux", 12, ["30 mL/m²", "0 mL/m²"]);
  status("tht-flux", 12, "停线供液", { speed: 0 });
  metrics("tht-preheater", 85, ["1 °C/s", "60 °C"]);
  status("tht-preheater", 146, "升温过快");

  metrics("assembly-dispenser", 8, ["250 次", "7.5 mL"]);
  status("assembly-dispenser", .525, "不足一点");
  metrics("assembly-welder", 100, ["440 J/mm", "2.2 kW"]);
  status("assembly-welder", 100, "原位起弧", { speed: 0 });
  metrics("assembly-labeler", 40.05, ["0.05 mm", "0.5 mm"]);
  status("assembly-labeler", 40.1, "偏差可控");
  status("assembly-labeler", 39.8, "送标滞后");
  metrics("assembly-packer", 17, ["3 层", "7 件"]);
  status("assembly-packer", 25, "超出箱规");
  metrics("server-flasher", 6144, ["75 %", "8192 KiB"]);
  status("server-flasher", 8192, "待校验");
  status("server-flasher", 8192, "校验完成", {verified: 8192});
  metrics("server-power", 390, ["60 %", "250 W"]);
  status("server-power", 655, "超预算");
  metrics("server-airflow", 3.2, ["207.36 m³/h", "0 m³/h"]);
  status("server-airflow", 2, "风量偏低");

  metrics("agv-lifter", 72, ["42 mm", "18 mm"]);
  status("agv-lifter", 92, "顶升越程");
  metrics("agv-forklift", 580, ["2.39 kN·m", "79.66 %"]);
  status("agv-forklift", 1000, "超过参考");
  for (let n = 0; n < 16; n++) {
    assert.equal(read("agv-dock", n).status === "信号乱序", ![0,1,3,7,15].includes(n));
  }
  status("agv-dock", 3, "握手超时", {elapsed: 16});
  metrics("agv-swap", 27, ["4 组", "0 组"]);
  status("agv-swap", 1, "备电不足");
  metrics("transfer-cache", 99, ["3 层", "3"]);
  status("transfer-cache", 85, "空层不足");
  metrics("transfer-shuttle", 50, ["540 趟", "80 件"]);
  status("transfer-shuttle", 0, "周期待测");
  metrics("transfer-turner", 355, ["10 °", "5 °"], {target: 5});
  status("transfer-turner", 355, "需顺转", {target: 5});
  status("transfer-turner", 270, "需逆转");

  metrics("convey-weigher", 16, ["43.2 t/h", "10.8 t"]);
  status("convey-weigher", 1, "皮带停止", {speed: 0});
  metrics("convey-merger", 3, ["B", "1 路"], {priority: 2});
  metrics("convey-merger", 7, ["—", "2 路"]);
  metrics("fluid-boiler", 4.2, ["70 %", "0.4 t/h"]);
  status("fluid-boiler", 2, "供汽不足");
  metrics("fluid-blower", 600, ["900 m³/h", "0.63 kW"]);
  status("fluid-blower", 0, "停转");
  metrics("act-motor", 1440, ["1500 rpm", "4 %"]);
  status("act-motor", 1510, "超同步");
  metrics("act-inverter", 38, ["12 Hz", "3 s"]);
  metrics("act-inverter", 62, ["-12 Hz", "6 s"]);
  status("act-gate", 7, "限位冲突");
  status("act-gate", 4, "运行超时", { elapsed: 13 });
  metrics("stock-silo", 2, ["42.41 m³", "25.45 t"]);
  metrics("stock-silo", 9, ["—", "—"]);
  metrics("stock-crane", 18, ["7.5 s", "6 s"]);
  status("stock-crane", 0, "已到位", {rise:0});
  metrics("meter-watt", 1155, ["100 kWh", "80 元"]);
  metrics("meter-watt", 1, ["—", "—"]);
  metrics("meter-thermocouple", 320, ["318 °C", "53 %"]);
  status("meter-thermocouple", 620, "高于量程");
  metrics("meter-flow", 600, ["5 L", "30 L/min"]);
  status("meter-flow", 0, "无脉冲");
};
