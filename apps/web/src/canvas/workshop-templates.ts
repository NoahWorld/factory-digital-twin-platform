import { createPipeProps, type PipeProps } from "../../../../shared/process-control";
import { pathDefaults } from "../../../../shared/canvas-primitives";
import type { IconId } from "../../../../shared/icon-catalog";
import { createMachineProps, type MachineType } from "../../../../shared/industrial/registry";
import { createWidgetProps, type WidgetType } from "../../../../shared/widgets/registry";
import { composer, type Box } from "./industry-templates";
import type { CanvasTemplate } from "./templates";
import type { CanvasNode } from "./types";

type Rows = (string | number)[][];

function board({ canvasTheme, showcase, code }: CanvasTemplate, icon: IconId, context: string) {
  const { accentColor: accent, backgroundColor: background, surfaceColor: fill, textColor: text, borderColor: border } = canvasTheme;
  const c = composer({ background, fill, text, border, accent });
  c.label([22, 17, 890, 66], showcase.title, 34, { icon, iconSize: 42, gap: 18, fontWeight: 700 });
  c.label([932, 30, 730, 40], context, 19, { align: "right", fontWeight: 400 });
  c.label([1690, 28, 212, 44], code + "  /  示例数据", 17, {
    align: "center", textColor: accent, backgroundOpacity: 1, variant: "corner",
  });

  const widget = (type: WidgetType, box: Box, title: string, rows: Rows, accentColor = accent) =>
    c.add(type, box, { ...createWidgetProps(type), title, rows: rows.map(row => row.map(String)), group: "", accentColor });
  const machine = (type: MachineType, box: Box, title: string, values: Record<string, number> = {}) => {
    const defaults = createMachineProps(type);
    return c.add(type, box, { ...defaults, title, display: "graphic", accentColor: accent, values: { ...defaults.values, ...values } });
  };
  return { ...c, widget, machine, accent };
}

function smtShift(template: CanvasTemplate) {
  const c = board(template, "cpu", "电子装联一车间   /   SMT-01   /   白班 08:00 – 16:00");
  const output = [94, 108, 115, 112, 99, 118, 116, 114];
  const total = output.reduce((sum, qty) => sum + qty, 0);
  const plan = 960;
  c.metrics([
    ["班次产出", String(total), "板", "目标 " + plan + " 板", "产"],
    ["计划达成率", (total / plan * 100).toFixed(2), "%", "还差 " + (plan - total) + " 板", "单"],
    ["一次通过率", (868 / total * 100).toFixed(2), "%", "首检通过 868 板", "质"],
    ["瓶颈节拍", "30", "秒/板", "高速贴片 · 单机", "速"],
    ["缓存占用", "7", "板", "剩余 3 个板位", "库"],
  ]);

  c.frame([18, 248, 1884, 272], "工艺路线", "SMT-01   /   物料流向  →");
  const stations: [MachineType, string, Record<string, number>?][] = [
    ["smt-loader", "上板", { takt: 8 }], ["solder-printer", "锡膏印刷"],
    ["smt-spi", "SPI 检测"], ["solder-placer", "高速贴片", { value: 30 }],
    ["transport-buffer", "FIFO 缓存", { value: 7, capacity: 10 }], ["smt-reflow", "回流焊"],
    ["smt-aoi", "AOI 检测", { value: 13, total, falseCalls: 5 }], ["smt-unloader", "下板", { value: total }],
  ];
  stations.forEach(([type, title, values], i) => {
    const x = 47 + i * 232;
    const caption = "0" + (i + 1) + "   " + title;
    c.machine(type, [x + 7, 307, 188, 144], caption, values);
    c.label([x, 461, 202, 36], caption, 18, {
      align: "center", textColor: type === "solder-placer" ? "#ffbf63" : c.accent, backgroundOpacity: 1,
    });
    if (i < stations.length - 1) c.add("block-arrow", [x + 201, 363, 32, 32], {
      ...pathDefaults["block-arrow"], borderWidth: 0, fillColor: c.accent, opacity: 0.65,
    });
  });
  c.chart("area-chart", [18, 536, 700, 526], "分时产出  /  板", output.map((_, i) => (i + 8) + "时"), output, "板");
  c.widget("line-constraint", [734, 536, 572, 526], "关键工序产能与瓶颈", [
    ["印刷", 15, 1], ["SPI", 12, 1], ["贴片", 30, 1],
    ["回流焊", 90, 4], ["AOI", 24, 1],
  ], "#6aa6ff");
  c.widget("station-wip", [1322, 536, 580, 255], "工位在制与可用板位", [
    ["贴片", 2, 1, 4], ["缓存", 7, 0, 10],
  ]);
  c.widget("plan-progress", [1322, 807, 580, 255], "工单完成进度", [
    ["控制板 A", 480, 480], ["驱动板 B", 480, 396],
  ], "#5bdbab");
  return c.nodes;
}

function qualityControl(template: CanvasTemplate) {
  const c = board(template, "shield-check", "工单 QC-0628   /   控制板 A3   /   焊接工段");
  const defects: [string, string, number, number, number][] = [
    ["U12", "偏移", 28, 36, 12], ["R08", "少锡", 71, 68, 9], ["C17", "连锡", 50, 43, 6],
    ["R22", "偏移", 82, 21, 5], ["C09", "少锡", 42, 78, 4], ["J02", "虚焊", 16, 65, 3],
  ];
  const counts = new Map<string, number>();
  for (const [, type, , , count] of defects) counts.set(type, (counts.get(type) ?? 0) + count);
  c.metrics([
    ["本批投入", "2,000", "板", "产品型号 A3", "产"],
    ["一次通过", "1,966", "板", "34 板转入复检", "质"],
    ["累计直通率", "98.30", "%", "目标 98.00%", "效"],
    ["缺陷总数", String(defects.reduce((sum, row) => sum + row[4], 0)), "次", "涉及 6 个位号", "!"],
    ["高频位号", "U12", "", "偏移 12 次", "位"],
  ]);
  c.widget("defect-map", [18, 248, 870, 418], "PCB 缺陷分布  /  A3 主板", defects);
  c.widget("pareto-chart", [904, 248, 510, 418], "缺陷原因排列图", [...counts], "#61bdfc");
  c.widget("rolled-yield", [1430, 248, 472, 418], "首检通过率", [
    ["锡膏印刷", 2000, 1994], ["贴片", 1994, 1982], ["回流焊", 1982, 1974], ["光学检测", 1974, 1966],
  ]);
  c.widget("individual-control", [18, 682, 1114, 380], "锡膏高度单值控制图  /  μm",
    [119, 123, 118, 121, 124, 120, 122, 117, 119, 120, 124, 123, 121, 126, 120, 118, 121, 122, 118, 120]
      .map((value, i) => [String(i + 1).padStart(2, "0"), value]));
  c.widget("process-performance", [1148, 682, 754, 380], "月度过程性能  /  μm", [
    ["锡膏高度", 95, 145, 121, 5.8], ["焊点宽度", 270, 330, 302, 7.2],
  ], "#67bfff");
  return c.nodes;
}

function productionSchedule(template: CanvasTemplate) {
  const c = board(template, "container", "驱动总成装配车间   /   06.15 – 06.21   /   第 25 周");
  const orders: [string, number, number, string, string][] = [
    ["A01  伺服驱动", 600, 600, "06-15", "06-16"],
    ["A02  主控单元", 500, 500, "06-15", "06-17"],
    ["B01  减速总成", 400, 320, "06-16", "06-18"],
    ["B02  传动模组", 600, 360, "06-17", "06-19"],
    ["C01  变频单元", 500, 100, "06-18", "06-20"],
    ["C02  编码器", 400, 0, "06-19", "06-21"],
  ];
  const planned = orders.reduce((sum, [, qty]) => sum + qty, 0);
  const finished = orders.reduce((sum, [, , qty]) => sum + qty, 0);
  c.metrics([
    ["周计划", planned.toLocaleString("zh-CN"), "件", orders.length + " 张工单", "单"],
    ["累计完工", finished.toLocaleString("zh-CN"), "件", "待完成 " + (planned - finished).toLocaleString("zh-CN") + " 件", "产"],
    ["工单结清", "2 / 6", "单", "在制 3 单 · 待开工 1 单", "效"],
    ["传动模组齐套", "540", "套", "距计划缺 60 套", "库"],
    ["班组缺员", "2", "人", "装配与测试各缺 1 人", "人"],
  ]);
  c.widget("task-gantt", [18, 248, 1208, 396], "周工单排期  /  2026 年 6 月",
    orders.map(([name, qty, done, start, end]) => [name, "2026-" + start, "2026-" + end, 100 * done / qty]));
  c.widget("task-board", [1242, 248, 660, 396], "交接任务  /  班组责任人", [
    ["待处理", "补齐轴承", "何清", "B02 还需 120 只轴承，跟进到货检验。"],
    ["待处理", "测试岗支援", "陈斌", "协调一名测试员支援晚班。"],
    ["进行中", "模组首件确认", "叶宁", "确认新批次首件扭矩记录。"],
    ["进行中", "装配补岗", "彭越", "安排一名熟练工支援二组。"],
    ["已完成", "伺服装箱", "苏琴", "A01 装箱单已复核。"],
    ["已完成", "主控终检", "姜森", "A02 已交接至成品库。"],
  ]);
  c.widget("workload-stack", [18, 660, 584, 402], "B02 工位负荷  /  标准工时", [
    ["上料", "取件", 9], ["上料", "定位", 6], ["压装", "压入", 16], ["压装", "复位", 7],
    ["装配", "装轴", 13], ["装配", "锁紧", 12], ["装配", "复核", 5],
    ["测试", "接线", 6], ["测试", "检测", 18], ["包装", "封装", 13], ["包装", "贴标", 4],
  ]);
  c.widget("kit-coverage", [618, 660, 642, 402], "B02 物料齐套  /  计划 600 套", [
    ["轴承", 2, 1080], ["驱动轴", 1, 680], ["齿轮", 2, 1280], ["固定螺栓", 8, 5200], ["密封圈", 2, 1240],
    ["底座", 1, 625], ["止退环", 2, 1250],
  ], "#087c79");
  c.widget("staffing-gap", [1276, 660, 626, 402], "当班人力  /  需求与在岗", [
    ["备料", 600, 1, 420, 2], ["装配", 600, 3, 420, 4], ["测试", 600, 2.5, 420, 3],
    ["复检", 600, 0.7, 420, 1], ["包装", 600, 1.4, 420, 2], ["入库", 600, 0.6, 420, 1],
  ]);
  return c.nodes;
}

function equipmentReliability(template: CanvasTemplate) {
  const c = board(template, "activity", "公用工程   /   循环水泵组   /   月度点检");
  c.frame([18, 108, 498, 546], "重点设备", "循环水泵 P-02");
  c.machine("fluid-pump", [86, 174, 362, 254], "循环水泵 P-02", { value: 68, head: 38, limit: 85 });
  c.label([43, 444, 448, 44], "P-02    /    轴承振动偏高", 22, { icon: "triangle-alert", textColor: c.accent, align: "center" });
  c.dashboard("metric-card", [40, 507, 454, 124], "循环水流量", {
    value: "68", unit: "m³/h", subtitle: "扬程 38 m  ·  流量上限 85 m³/h", icon: "水",
  });
  c.widget("vibration-spectrum", [532, 108, 838, 369], "P-02 轴承振动频谱", [
    0.4, 0.6, 0.7, 1.1, 2.5, 1.2, 0.8, 0.9, 1.3, 4.6, 1.6, 0.7, 0.4, 0.6, 2.3, 1.4, 0.6, 0.2, 0.3, 1.1,
  ].map((v, i) => [(i + 1) * 5, v, 3]), "#59c4fa");
  c.chart("line-chart", [532, 493, 838, 270], "P-02 轴承温度  /  °C", ["08时", "09时", "10时", "11时", "12时", "13时", "14时", "15时"],
    [52, 54, 55, 57, 58, 62, 66, 64], "°C");
  c.widget("maintenance-meter", [1386, 108, 516, 322], "预防性保养  /  计时器", [
    ["P-02 轴承润滑", 4200, 4712, 500], ["P-01 机封更换", 3800, 4780, 1000],
    ["P-03 对中检查", 3600, 3860, 500], ["P-04 清理滤网", 3200, 3280, 250],
  ]);
  c.widget("repair-aging", [1386, 446, 516, 317], "维修响应时限  /  分钟", [
    ["WX-042", 37, 2, 30], ["WX-043", 18, 0, 30], ["WX-044", 13, 0, 20], ["WX-045", 26, 4, 30],
  ], "#5ad6b7");
  c.widget("failure-interval", [18, 670, 498, 392], "泵组故障与修复统计", [
    ["P-01", 690, 1, 1.5, 1], ["P-02", 652, 3, 7, 3], ["P-03", 676, 1, 2, 1], ["P-04", 510, 0, 0, 0],
  ]);
  c.table([532, 779, 1370, 283], "维修工单跟踪", ["工单", "设备", "故障描述", "处理措施", "责任班组", "进度"], [
    ["WX-042", "P-02", "振动超限", "复核轴承间隙", "机修一组", "复检中"],
    ["WX-043", "P-01", "机封渗漏", "更换密封圈", "机修二组", "已关闭"],
    ["WX-044", "P-03", "压力异常", "疏通引压管", "仪表班", "已关闭"],
    ["WX-045", "P-02", "温升偏高", "检查冷却回路", "机修一组", "处理中"],
  ], 5);
  return c.nodes;
}

function warehousePicking(template: CanvasTemplate) {
  const c = board(template, "forklift", "成品仓   /   A – F 巷道   /   波次 PK-0618");
  const bins = [
    [38, 29, 18, 0, 11, 32, 24, 40], [21, 4, 32, 26, 0, 40, 17, 35],
    [7, 16, 36, 19, 25, 12, 38, 0], [0, 23, 16, 37, 38, 6, 30, 15],
    [35, 12, 24, 40, 20, 37, 11, 16], [18, 29, 0, 10, 27, 19, 40, 31],
  ];
  const goods = bins.flat();
  const picks: Rows = [
    ["A02", 8, 4], ["B06", 24, 8], ["B04", 16, 8], ["D07", 28, 16],
    ["E04", 16, 20], ["E06", 24, 20], ["F02", 8, 24],
  ];
  c.dashboard("metric-card", [18, 108, 340, 124], "库存数量", {
    value: goods.reduce((sum, value) => sum + value, 0).toLocaleString("zh-CN"), unit: "箱", icon: "库",
    subtitle: goods.length + " 个货位 · 每位上限 40 箱",
  });
  c.dashboard("metric-card", [374, 108, 340, 124], "本波次拣选", {
    value: String(picks.length), unit: "站", icon: "出", subtitle: "从出库口出发并返回",
  });
  c.widget("bin-occupancy", [18, 248, 696, 412], "成品货位分布  /  箱",
    bins.flatMap((row, i) => row.map((qty, j) => ["ABCDEF"[i], "0" + (j + 1), qty, 40])));
  c.widget("pick-route", [730, 108, 1172, 552], "拣选路线对比  /  PK-0618", picks, "#67d6ff");
  c.widget("pallet-layer", [1246, 676, 656, 386], "装箱方案  /  标准托盘", [
    ["周转箱", 1200, 1000, 400, 250, 3], ["加固箱", 1200, 1000, 500, 400, 2],
  ]);
  c.widget("count-variance", [18, 676, 696, 386], "抽盘差异  /  物料明细", [
    ["控制板", 250, 248, 65], ["电源模块", 120, 121, 48], ["通信板", 310, 307, 32],
    ["接线端子", 960, 968, 3], ["驱动器", 85, 84, 120], ["信号线", 480, 486, 6],
  ]);
  c.widget("projected-stock", [730, 676, 500, 386], "驱动器库存预测  /  件", [
    ["2026-06-18", 84, 0, 12], ["2026-06-19", 0, 0, 24], ["2026-06-20", 0, 40, 21],
    ["2026-06-21", 0, 0, 38], ["2026-06-22", 0, 0, 36], ["2026-06-23", 0, 96, 26], ["2026-06-24", 0, 0, 31],
  ], "#5ae1c6");
  return c.nodes;
}

function energyCost(template: CanvasTemplate) {
  const c = board(template, "zap", "综合配电房   /   计量日 06.18   /   购电与厂内分摊");
  const tariff: [string, number, number][] = [
    ["尖峰", 420, 1.48], ["高峰", 1640, 1.16], ["平段", 2280, 0.72], ["低谷", 1860, 0.32],
  ];
  const kwh = tariff.reduce((sum, [, qty]) => sum + qty, 0);
  const cost = tariff.reduce((sum, [, qty, price]) => sum + qty * price, 0);
  const load = [292, 314, 325, 368, 396, 438, 403, 387, 360, 322, 339, 318];
  const cap = 400;
  c.widget("time-tariff", [18, 108, 510, 398], "分时用电量与电费占比", tariff);
  c.widget("peak-demand", [544, 108, 908, 398], "午间负荷  /  每 15 分钟平均功率（kW）",
    load.map((power, i) => [10 + Math.floor(i / 4) + ":" + ["00", "15", "30", "45"][i % 4], power, cap, 15]),
    "#5abfff");
  c.dashboard("metric-card", [1468, 108, 434, 122], "当日购电", {
    value: kwh.toLocaleString("zh-CN"), unit: "kWh", subtitle: "厂区总进线表", icon: "电",
  });
  c.dashboard("metric-card", [1468, 246, 434, 122], "当日电费", {
    value: cost.toFixed(2), unit: "元", subtitle: "综合单价 " + (cost / kwh).toFixed(2) + " 元/kWh", icon: "单",
  });
  c.dashboard("metric-card", [1468, 384, 434, 122], "午间最大需量", {
    value: String(Math.max(...load)), unit: "kW", subtitle: "超过约定上限 " + (Math.max(...load) - cap) + " kW",
    icon: "!", accentColor: "#ffb15a",
  });
  c.widget("energy-balance", [18, 522, 510, 268], "厂内电量平衡", [
    ["总进线", "输入", kwh], ["生产车间", "消耗", 4080], ["动力站", "消耗", 1280], ["办公区", "消耗", 720],
  ]);
  c.widget("emission-inventory", [18, 806, 510, 256], "当日碳排放估算", [
    ["外购电力", "kWh", kwh, 0.5], ["天然气", "m³", 260, 2.1],
  ]);
  c.chart("area-chart", [544, 522, 680, 540], "近 7 日购电量  /  kWh",
    ["06.12", "06.13", "06.14", "06.15", "06.16", "06.17", "06.18"], [5830, 5350, 4380, 6120, 6480, 5720, kwh], "kWh");
  c.widget("idle-savings", [1240, 522, 662, 540], "月度待机节电试算  /  26 个工作日", [
    ["产线终端", 48, 56, 10, 26, 0.78], ["检测仪", 16, 135, 6, 26, 0.78],
    ["空载输送机", 12, 280, 4, 26, 0.78], ["包装设备", 8, 310, 5, 26, 0.78],
    ["测试柜", 9, 220, 6, 26, 0.78], ["显示屏", 20, 65, 8, 26, 0.78],
    ["标签机", 18, 45, 12, 26, 0.78], ["工位照明", 80, 18, 6, 26, 0.78],
  ]);
  return c.nodes;
}

function compressedAir(template: CanvasTemplate) {
  const c = board(template, "gauge", "动力中心   /   一号空压站   /   双机并联供气");
  c.frame([18, 108, 1370, 512], "压缩空气管网", "供气方向  →");
  const connect = (label: string, from: CanvasNode, to: CanvasNode) => {
    const x = from.x + from.width, y = from.y + from.height / 2;
    const end = to.y + to.height / 2;
    const props: PipeProps = {
      ...createPipeProps(x, y), label, showLabel: false,
      source: { nodeId: from.id, port: "right", x, y },
      target: { nodeId: to.id, port: "left", x: to.x, y: end },
      routing: "rounded", cornerRadius: 18, width: 8, color: "#2288bc",
      flowing: true, flowColor: "#b1faff", particle: "breeze", particleGap: 52,
    };
    if (end !== y) props.waypoints = [{ x: (x + to.x) / 2, y: end }];
    c.add("process-pipe", [x, Math.min(y, end), to.x - x, Math.max(Math.abs(end - y), 1)], props, 7);
  };
  const valve = c.machine("fluid-valve", [800, 289, 196, 140], "总管调节阀", { value: 82, target: 82 });
  c.label([764, 434, 268, 38], "总管调节阀   82%", 19, { align: "center", textColor: c.accent });
  for (const [i, branch] of ([
    { pressure: 0.72, drop: 14, workshop: "贴片车间", outlet: 0.68, icon: "cpu" },
    { pressure: 0.73, drop: 36, workshop: "装配车间", outlet: 0.66, icon: "cog" },
  ] as const).entries()) {
    const y = 182 + i * 214;
    const name = "0" + (i + 1);
    const compressor = c.machine("fluid-compressor", [68, y, 204, 140], "空压机 " + name, { value: branch.pressure });
    const filter = c.machine("fluid-filter", [428, y, 204, 140], "过滤器 " + name, { value: branch.drop });
    c.label([39, y + 144, 262, 40], "空压机 " + name + "   " + branch.pressure + " MPa", 18, { align: "center" });
    c.label([398, y + 144, 264, 40], "过滤器 " + name + "   ΔP " + branch.drop + " kPa", 18, {
      align: "center", textColor: branch.drop >= 30 ? "#ffbf63" : c.accent,
    });
    const consumer = c.label([1128, y + 42, 224, 56], branch.workshop, 21, {
      variant: "corner", align: "center", icon: branch.icon, iconSize: 28, backgroundOpacity: 1,
    });
    c.label([1128, y + 103, 224, 36], branch.outlet + " MPa", 19, { align: "center", textColor: c.accent });
    connect("机组 " + name + " 出气", compressor, filter);
    connect("过滤支路 " + name, filter, valve);
    connect(branch.workshop + " 供气", valve, consumer);
  }
  c.gauge([1404, 108, 498, 276], "总管调节阀开度", 82, "给定 82%  ·  反馈 82%");
  c.dashboard("status-grid", [1404, 400, 498, 220], "站房巡检", { columns: 2, items: [
    { label: "机房温度", value: "28 °C", tone: "normal" }, { label: "通风机", value: "运行", tone: "normal" },
    { label: "冷却回路", value: "正常", tone: "normal" }, { label: "过滤器 02", value: "压差预警", tone: "warning" },
  ] });
  c.widget("individual-control", [18, 636, 782, 426], "贴片车间末端压力控制图  /  kPa",
    [676, 692, 658, 635, 689, 677, 662, 680].map((value, i) => [(i + 8) + "时", value]));
  c.widget("maintenance-meter", [816, 636, 572, 426], "保养计划  /  累计运行小时", [
    ["过滤器 02 换芯", 5000, 6008, 1000], ["空压机 01 油检", 4200, 5160, 1000],
    ["空压机 02 油检", 5400, 6008, 1000], ["过滤器 01 换芯", 4400, 5160, 1000],
    ["总管阀门校验", 3000, 4510, 2000], ["通风机巡检", 1360, 1460, 500],
  ]);
  c.dashboard("event-timeline", [1404, 636, 498, 426], "运行记录", { items: [
    { time: "15:00", title: "末端巡检", detail: "贴片车间压力 0.68 MPa", tone: "normal" },
    { time: "14:35", title: "滤芯更换工单已派发", detail: "机修班接单，等待检修窗口", tone: "warning" },
    { time: "14:28", title: "过滤器 02 压差预警", detail: "压差 36 kPa，预警值 30 kPa", tone: "warning" },
    { time: "08:00", title: "双机供气", detail: "接班确认，两条支路投入运行", tone: "normal" },
  ] });
  return c.nodes;
}

function incomingInspection(template: CanvasTemplate) {
  const c = board(template, "smt-log-goods-receipt", "进料检验区   /   收货单 GR-0628   /   早班");
  const receipts: [string, string, number, number][] = [
    ["L01", "驱动轴", 400, 400], ["L02", "轴承", 800, 780], ["L03", "联轴器", 320, 320],
    ["L04", "密封环", 600, 610], ["L05", "定位销", 500, 500], ["L06", "齿轮", 360, 360],
  ];
  const expected = receipts.reduce((total, row) => total + row[2], 0);
  const received = receipts.reduce((total, row) => total + row[3], 0);
  c.dashboard("metric-card", [18, 108, 378, 124], "到货批次", {
    value: String(receipts.length), unit: "批", icon: "入", subtitle: "收货单 GR-0628 · 3 家供应商",
  });
  c.dashboard("metric-card", [18, 248, 378, 124], "实收数量", {
    value: received.toLocaleString("zh-CN"), unit: "件", icon: "库", subtitle: "应收 " + expected.toLocaleString("zh-CN") + " 件",
  });
  c.dashboard("status-grid", [18, 388, 378, 260], "本单放行核对", { columns: 2, items: [
    { label: "数量差异", value: "2 批", tone: "warning" },
    { label: "抽检拒收", value: "1 批", tone: "danger" },
    { label: "待补检", value: "1 批", tone: "warning" },
    { label: "复测超差", value: "1 件", tone: "warning" },
  ] });
  const stages = ["01    收货核对", "02    抽样判定", "03    尺寸复测"];
  stages.forEach((name, index) => {
    const x = 412 + index * 502;
    c.label([x, 108, 486, 60], name, 23, {
      variant: "corner", textColor: c.accent, backgroundOpacity: 1, align: "center", fontWeight: 700,
    });
    if (index < stages.length - 1) c.add("block-arrow", [x + 420, 122, 44, 32], {
      ...pathDefaults["block-arrow"], fillColor: c.accent, borderWidth: 0, opacity: 0.7,
    }, 25);
  });
  c.widget("receipt-check", [412, 184, 486, 464], "收货数量核对  /  件", receipts);
  c.widget("sampling-acceptance", [914, 184, 486, 464], "批次抽检  /  接收上限 Ac", [
    ["L01", 50, 50, 0, 1], ["L02", 80, 80, 1, 2], ["L03", 50, 50, 3, 1],
    ["L04", 80, 80, 2, 2], ["L05", 50, 50, 0, 1], ["L06", 50, 30, 0, 1],
  ]);
  c.widget("gauge-repeatability", [1416, 184, 486, 464], "L03 联轴器内径复测  /  mm", [
    ["样件 01", 20.01, 20.02, 20.01, 0.04], ["样件 02", 19.99, 20.02, 20, 0.04],
    ["样件 03", 20.06, 20, 20.02, 0.04], ["样件 04", 20, 20.01, 20.02, 0.04],
    ["样件 05", 20.02, 20.03, 20, 0.04], ["样件 06", 20.01, 20.02, 19.99, 0.04],
  ], "#087c79");
  c.chart("bar-chart", [18, 664, 378, 398], "近七日到货批次",
    ["06.22", "06.23", "06.24", "06.25", "06.26", "06.27", "06.28"], [8, 11, 7, 13, 9, 5, receipts.length], "批");
  c.table([412, 664, 1490, 398], "异常批次处置", ["批次", "物料", "问题", "处置方式", "责任组", "状态"], [
    ["L02", "轴承", "短收 20 件", "核对送货单", "仓储", "待补货"],
    ["L03", "联轴器", "抽检不合格", "隔离并发起退货", "质量", "已隔离"],
    ["L04", "密封环", "溢收 10 件", "确认余料归属", "采购", "待确认"],
    ["L06", "齿轮", "少检 20 件", "补足抽样数量", "检验", "补检中"],
  ], 5);
  return c.nodes;
}

export const workshopLayouts = {
  "warehouse-picking": warehousePicking,
  "energy-cost": energyCost,
  "compressed-air": compressedAir,
  "incoming-inspection": incomingInspection,
  "smt-shift": smtShift,
  "quality-control": qualityControl,
  "production-schedule": productionSchedule,
  "equipment-reliability": equipmentReliability,
};
