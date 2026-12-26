import type { MachineSpec } from "./spec";
import { count, field, fmt, report, switches } from "./readings";

export const operations = {
  "assembly-dispenser": {
    category: "装配线", label: "自动点胶机", description: "扣除胶筒死量并换算可点胶次数", keywords: "胶量 针筒 滴胶 dispensing",
    fields: { value: field("胶筒余量", "mL", 8, 5000), dead: field("不可用量", "mL", .5, 500), shot: field("单点胶量", "μL", 30, 10000, .01) },
    evaluate({ value, dead, shot }) {
      const volume = Math.max(0, value - dead);
      const shots = volume * 1000 / shot;
      const available = Math.floor(shots + shots * Number.EPSILON);
      return report(!volume ? "胶筒见底" : !available ? "不足一点" : "可供胶", !volume ? "danger" : !available ? "warning" : "normal",
        ["可点次数", available, "次"], ["可用体积", volume, "mL"], "扣除胶筒尾部残留");
    },
  },
  "assembly-welder": {
    category: "装配线", label: "焊接机器人", description: "估算每毫米焊缝的电弧输入能量", keywords: "弧焊 焊枪 电流 arc welding",
    fields: { value: field("焊接电流", "A", 100, 2000), voltage: field("弧压", "V", 22, 400), speed: field("焊接速度", "mm/s", 5, 500) },
    evaluate({ value, voltage, speed }) {
      const watts = value * voltage;
      return report(!watts ? "未起弧" : !speed ? "原位起弧" : "焊接中", !watts ? "idle" : !speed ? "danger" : "normal",
        ["电弧线能量", speed ? watts / speed : "—", "J/mm"], ["电弧功率", watts / 1000, "kW"], "未计热效率及脉冲变化");
    },
  },
  "assembly-labeler": {
    category: "装配线", label: "贴标机", description: "核对送标步距并累积估算位置漂移", keywords: "标签 对位 走带 label pitch",
    fields: { value: field("实测步距", "mm", 40.05, 1000), pitch: field("标签间距", "mm", 40, 1000, .01),
      batch: count("连续送标", "次", 10, 10000, 1), limit: field("累计容差", "mm", 1, 100) },
    evaluate({ value, pitch, batch, limit }) {
      const diff = value - pitch, drift = batch * diff;
      const outside = Math.abs(drift) > limit + Number.EPSILON * batch * Math.max(pitch, value);
      return report(!value ? "未送标" : outside ? drift > 0 ? "送标超前" : "送标滞后" : "偏差可控",
        !value ? "idle" : outside ? "warning" : "normal",
        ["单步偏差", diff, "mm"], ["累计漂移", value ? drift : "—", "mm"], "假设未重新对位");
    },
  },
  "assembly-packer": {
    category: "装配线", label: "自动装箱机", description: "按排布规格计算本箱层次和待装件数", keywords: "包装 箱规 装箱 carton",
    fields: { value: count("箱内件数", "件", 17, 100000), perLayer: count("每层件数", "件", 6, 1000, 1), layers: count("箱内层数", "层", 4, 100, 1) },
    evaluate({ value, perLayer, layers }) {
      const rest = perLayer * layers - value;
      return report(rest < 0 ? "超出箱规" : !rest ? "待封箱" : !value ? "空箱" : "装箱中", rest < 0 ? "danger" : !value ? "idle" : "normal",
        ["已占层数", Math.ceil(value / perLayer), "层"], [rest < 0 ? "超出" : "还可装", Math.abs(rest), "件"], "每箱 " + layers + " 层，每层 " + perLayer + " 件");
    },
  },
  "server-flasher": {
    category: "服务器产线", label: "固件烧录机", description: "跟踪固件写入字节与回读校验阶段", keywords: "BIOS BMC 固件 烧写 flash",
    fields: { value: count("已写入", "KiB", 6144, 9999999), image: count("镜像大小", "KiB", 8192, 9999999, 1),
      verified: count("已校验", "KiB", 0, 9999999) },
    rules: [{ left: "verified", op: "<=", right: "value", message: "校验量超过已写入量。" },
      { left: "value", op: "<=", right: "image", message: "写入量超过镜像大小。" }],
    evaluate({ value, image, verified }) {
      return report(!value ? "待烧录" : value < image ? "写入中" : verified < image ? "待校验" : "校验完成",
        !value ? "idle" : value === image && verified < image ? "warning" : "normal",
        ["写入进度", 100 * value / image, "%"], ["待校验", image - verified, "KiB"], "已校验指回读一致的字节");
    },
  },
  "server-power": {
    category: "服务器产线", label: "整机功耗测试台", description: "检查负载功率预算与基线增量", keywords: "供电 电源 PSU 瓦数 功率 power load",
    fields: { value: field("当前功耗", "W", 390, 100000), baseline: field("空闲基线", "W", 140, 100000), budget: field("功率预算", "W", 650, 100000, 1) },
    rules: [{ left: "baseline", op: "<=", right: "budget", message: "空闲基线不能高于预算。" }],
    evaluate({ value, baseline, budget }) {
      return report(!value ? "无功耗" : value > budget ? "超预算" : value < baseline ? "低于基线" : "预算内",
        !value ? "idle" : value > budget ? "danger" : value < baseline ? "warning" : "normal",
        ["预算占比", 100 * value / budget, "%"], ["较空闲增加", value - baseline, "W"], "功率预算 " + fmt(budget) + " W");
    },
  },
  "server-airflow": {
    category: "服务器产线", label: "散热风量测试台", description: "入口平均风速换算风量与风量缺口", keywords: "机箱 风道 通风 风量 airflow",
    fields: { value: field("平均风速", "m/s", 3.2, 200), area: field("有效截面", "cm²", 180, 10000, 1), required: field("目标风量", "m³/h", 175, 100000, .1) },
    evaluate({ value, area, required }) {
      const flow = value * area * .36;
      return report(!value ? "无来风" : flow < required ? "风量偏低" : "达到目标", !value ? "danger" : flow < required ? "warning" : "normal",
        ["折算风量", flow, "m³/h"], ["距目标还差", Math.max(0, required - flow), "m³/h"], "按有效通风截面估算");
    },
  },
  "agv-lifter": {
    category: "AGV", label: "顶升式搬运车", description: "检测托架离座间隙和顶升行程",
    keywords: "潜伏 顶升 脱离 AGV lift",
    fields: { value: field("抬升高度", "mm", 72, 1000), seat: field("接触高度", "mm", 30, 1000), stroke: field("行程上限", "mm", 90, 1000, 1) },
    rules: [{ left: "seat", op: "<", right: "stroke", message: "接触高度须低于行程上限。" }],
    evaluate({ value, seat, stroke }) {
      return report(value > stroke ? "顶升越程" : value > seat ? "已离座" : value === seat ? "已接触" : "未接触",
        value > stroke ? "danger" : value > seat ? "normal" : "idle",
        ["离座间隙", Math.max(0, value - seat), "mm"], ["余下行程", stroke - value, "mm"], "以托架支座为参考");
    },
  },
  "agv-forklift": {
    category: "AGV", label: "无人叉车", description: "追踪载荷中心距变化下的负载力矩", keywords: "叉取 货叉 配重 AGV forklift",
    fields: { value: field("载荷质量", "kg", 580, 50000), reach: field("载荷中心距", "mm", 420, 5000, 1), reference: field("参考力矩", "kN·m", 3, 5000, .01) },
    evaluate({ value, reach, reference }) {
      const moment = value * reach * 9.81 / 1000000;
      return report(!value ? "空载" : moment > reference ? "超过参考" : "带载", !value ? "idle" : moment > reference ? "danger" : "normal",
        ["静态力矩", moment, "kN·m"], ["参考占比", moment * 100 / reference, "%"], "静态估算，不能判定行驶安全");
    },
  },
  "agv-dock": {
    category: "AGV", label: "接驳站", description: "跟踪到站、对位和移交握手顺序", keywords: "交接 物流 互锁 AGV dock",
    fields: { value: switches("交接信号", ["到站", "对位", "接收", "完成"], 3), elapsed: field("本步用时", "s", 6, 36000), timeout: field("单步时限", "s", 15, 36000, .1) },
    evaluate({ value, elapsed, timeout }) {
      const step = [0, 1, 3, 7, 15].indexOf(value);
      const late = step > 0 && step < 4 && elapsed > timeout;
      return report(step < 0 ? "信号乱序" : late ? "握手超时" : ["等车", "待对位", "待接收", "移交中", "已完成"][step],
        step < 0 ? "danger" : late ? "warning" : !step ? "idle" : "normal",
        ["已完成步骤", step < 0 ? "—" : step + " / 4"], ["余下时限", step > 0 && step < 4 ? timeout - elapsed : "—", "s"], "同一周期内保留前置信号");
    },
  },
  "agv-swap": {
    category: "AGV", label: "自动换电站", description: "按电池仓就绪信号和排队量核对供给", keywords: "电池包 补能 AGV battery swap",
    fields: { value: switches("满电仓码", ["A","B","C","D","E","F"], 27), queue: count("排队车数", "辆", 3, 999) },
    evaluate({ value, queue }) {
      const ready = value.toString(2).split("1").length - 1;
      return report(!queue ? "无排队" : ready < queue ? "备电不足" : "备电充足", !queue ? "idle" : !ready ? "danger" : ready < queue ? "warning" : "normal",
        ["就绪电池", ready, "组"], ["尚需补电", Math.max(0, queue - ready), "组"], "每辆车换一组电池");
    },
  },
  "transfer-cache": {
    category: "缓存转运", label: "多层缓存架", description: "查找连续空层，安排整批入架", keywords: "空档 连续货位 跨层 批次 buffer",
    fields: { value: switches("层占用码", ["1","2","3","4","5","6","7","8"], 99), batch: count("整批层数", "层", 2, 8, 1) },
    evaluate({ value, batch }) {
      const slots = value.toString(2).padStart(8, "0").split("").reverse().join("");
      const longest = Math.max(...slots.split("1").map(s => s.length));
      const start = slots.indexOf("0".repeat(batch)) + 1;
      return report(start ? "可整批入架" : longest ? "空层不足" : "无空层", start ? "normal" : "warning",
        ["最大连续空层", longest, "层"], ["首选起始层", start || "—"], "从下往上寻找连续空层");
    },
  },
  "transfer-shuttle": {
    category: "缓存转运", label: "往复式提升机", description: "按往返周期检查单班移载能力", keywords: "垂直 循环 趟数 节拍 reciprocating elevator",
    fields: { value: field("往返周期", "s", 50, 3600), perTrip: count("每趟件数", "件", 2, 1000, 1),
      minutes: count("可用时长", "min", 450, 1440, 1), demand: count("计划数量", "件", 1000, 999999) },
    evaluate({ value, perTrip, minutes, demand }) {
      const trips = value ? Math.floor(minutes * 60 / value) : 0;
      const balance = trips * perTrip - demand;
      return report(!value ? "周期待测" : balance < 0 ? "能力不足" : "覆盖计划", !value ? "idle" : balance < 0 ? "warning" : "normal",
        ["完整往返", value ? trips : "—", "趟"], ["计划余量", value ? balance : "—", "件"], "仅计完整往返周期");
    },
  },
  "transfer-turner": {
    category: "缓存转运", label: "转向输送机", description: "检测接驳方向和最短转角", keywords: "换向 角度 转接 turn conveyor",
    fields: { value: field("台面朝向", "°", 65, 360), target: field("出口方位", "°", 90, 360), tolerance: field("允许角差", "°", 1, 45) },
    evaluate({ value, target, tolerance }) {
      const delta = (target - value + 540) % 360 - 180;
      const aligned = Math.abs(delta) <= tolerance;
      return report(aligned ? "已对齐" : delta > 0 ? "需顺转" : "需逆转", aligned ? "normal" : "warning",
        ["最短转角", Math.abs(delta), "°"], ["目标朝向", target, "°"], "以顺时针为正，等距时选逆转");
    },
  },
} satisfies Record<string, MachineSpec>;
