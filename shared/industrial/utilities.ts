import type { MachineSpec } from "./spec";
import { count, field, fmt, report, switches } from "./readings";

export const utilities = {
  "convey-weigher": {
    label: "皮带秤", category: "输送分拣", description: "累计吨数与瞬时输送质量流量", keywords: "称量 堆料 belt scale",
    fields: { value: field("带上载荷", "kg/m", 16, 5000), speed: field("输送速度", "m/s", .75, 20), elapsed: field("持续时长", "min", 15, 1440) },
    evaluate({ value, speed, elapsed }) {
      const rate = value * speed * 3.6;
      return report(!speed ? "皮带停止" : !value ? "空载运行" : "载料中", rate ? "normal" : "idle",
        ["瞬时流量", rate, "t/h"], ["估算累计", rate * elapsed / 60, "t"], "按当前恒定载荷与速度");
    },
  },
  "convey-merger": {
    label: "双路合流台", category: "输送分拣", description: "按照入口请求及仲裁优先级分配出线", keywords: "并线 汇流 排队 merge",
    fields: { value: switches("合流信号", ["A 请求","B 请求","出口占用"], 3), priority: count("双请求优先路", "1=A 2=B", 1, 2, 1) },
    evaluate({ value, priority }) {
      const a = value & 1, b = (value >> 1) & 1, busy = value & 4;
      const route = busy || !a && !b ? "—" : a && b ? priority === 1 ? "A" : "B" : a ? "A" : "B";
      return report(busy ? "出口忙" : !a && !b ? "待料" : "可合流", busy ? "warning" : a || b ? "normal" : "idle",
        ["建议通行", route], ["待放入口", a + b - (route === "—" ? 0 : 1), "路"], priority === 1 ? "同到优先 A" : "同到优先 B");
    },
  },
  "fluid-boiler": {
    label: "蒸汽锅炉", category: "流体工艺", description: "对比蒸汽产量和用户侧耗汽需求", keywords: "锅炉房 热力 蒸发量 steam",
    fields: { value: field("蒸发量", "t/h", 4.2, 10000), rated: field("额定蒸发量", "t/h", 6, 10000, .01), demand: field("用汽量", "t/h", 3.8, 10000) },
    evaluate({ value, rated, demand }) {
      return report(value > rated ? "超过额定" : value < demand ? "供汽不足" : value ? "供汽中" : "无产汽",
        value > rated ? "danger" : value < demand ? "warning" : value ? "normal" : "idle",
        ["额定负荷比", value / rated * 100, "%"], ["供需余量", value - demand, "t/h"], "按质量流量核对供需");
    },
  },
  "fluid-blower": {
    label: "离心风机", category: "流体工艺", description: "用转速比估算同工况风量与轴功率", keywords: "送风 通风 风机相似定律 fan blower",
    fields: { value: field("当前转速", "rpm", 960, 30000), reference: field("基准转速", "rpm", 1200, 30000, 1),
      volume: field("基准风量", "m³/h", 1800, 1000000), power: field("基准轴功率", "kW", 5, 10000) },
    evaluate({ value, reference, volume, power }) {
      const ratio = value / reference;
      return report(!value ? "停转" : ratio > 1 ? "高于基准" : "送风中", !value ? "idle" : ratio > 1 ? "warning" : "normal",
        ["估算风量", volume * ratio, "m³/h"], ["估算轴功率", power * ratio ** 3, "kW"], "同风机、介质和相似工况");
    },
  },
  "act-motor": {
    label: "异步电机", category: "执行与检测", description: "按电源频率和极对数求同步转速及转差", keywords: "交流电动机 滑差 induction motor",
    fields: { value: field("转子转速", "rpm", 1440, 60000), frequency: field("供电频率", "Hz", 50, 1000, .1), pairs: count("磁极对数", "对", 2, 64, 1) },
    evaluate({ value, frequency, pairs }) {
      const sync = 60 * frequency / pairs;
      return report(!value ? "静止" : value > sync ? "超同步" : value === sync ? "同步" : "亚同步", !value ? "idle" : value > sync ? "warning" : "normal",
        ["同步转速", sync, "rpm"], ["转差率", (sync - value) * 100 / sync, "%"], "按同向转动计算");
    },
  },
  "act-inverter": {
    label: "变频器", category: "执行与检测", description: "按升降频斜率估算到达设定频率的时间", keywords: "调速 驱动 变频 VFD ramp",
    fields: { value: field("输出频率", "Hz", 38, 1000), setpoint: field("给定频率", "Hz", 50, 1000),
      up: field("升频斜率", "Hz/s", 4, 1000, .01), down: field("降频斜率", "Hz/s", 2, 1000, .01) },
    evaluate({ value, setpoint, up, down }) {
      const delta = setpoint - value;
      return report(!delta ? "频率一致" : delta > 0 ? "待升频" : "待降频", !delta && !value ? "idle" : "normal",
        ["待调频差", delta, "Hz"], ["达到给定", Math.abs(delta) / (delta >= 0 ? up : down), "s"], "按恒定斜率估算");
    },
  },
  "act-gate": {
    label: "双限位卷帘门", category: "执行与检测", description: "比对开关限位和运行时限，识别信号冲突", keywords: "门禁 开关门 行程开关 gate",
    fields: { value: switches("门限位码", ["关到位","开到位","运行"], 4), elapsed: field("已运行", "s", 5, 3600), timeout: field("全程时限", "s", 12, 3600, .1) },
    evaluate({ value, elapsed, timeout }) {
      const limits = value & 3, running = value & 4, late = running && elapsed > timeout;
      const status = limits === 3 ? "限位冲突" : late ? "运行超时" : running ? "运行中" : ["中途停止","关闭","开启"][limits];
      return report(status, limits === 3 || late ? "danger" : !value ? "idle" : "normal",
        ["触发限位", ["无","关闭","开启","开和关"][limits]], ["剩余时限", running ? timeout - elapsed : "—", "s"], "仅监测限位与时间");
    },
  },
  "stock-silo": {
    label: "圆筒料仓", category: "仓储与计量", description: "由顶部空距、仓径和堆积密度估算料重", keywords: "料位 物料 silo",
    fields: { value: field("顶部空距", "m", 2, 500), height: field("仓内高度", "m", 8, 500, .01), diameter: field("内径", "m", 3, 100, .01),
      density: field("堆积密度", "kg/m³", 600, 30000, .1) },
    evaluate({ value, height, diameter, density }) {
      const volume = Math.PI * (diameter / 2) ** 2 * (height - value);
      return report(value > height ? "空距异常" : !value ? "满仓" : value === height ? "空仓" : "存料中",
        value > height ? "danger" : !value ? "warning" : value === height ? "idle" : "normal",
        ["物料体积", value > height ? "—" : volume, "m³"], ["估算料重", value > height ? "—" : volume * density / 1000, "t"], "平料面，仅计圆柱段");
    },
  },
  "stock-crane": {
    label: "巷道堆垛机", category: "仓储与计量", description: "估算水平与升降两轴同时运动所需时长", keywords: "立库 自动仓储 ASRS stacker crane",
    fields: { value: field("水平余距", "m", 18, 1000), rise: field("升降余距", "m", 6, 300),
      traverseSpeed: field("行走速度", "m/s", 3, 100, .01), liftSpeed: field("升降速度", "m/s", .8, 100, .01) },
    evaluate({ value, rise, traverseSpeed, liftSpeed }) {
      const x = value / traverseSpeed, y = rise / liftSpeed;
      return report(!x && !y ? "已到位" : x > y ? "行走较慢" : x < y ? "升降较慢" : "同步到位", x || y ? "normal" : "idle",
        ["预计到位", Math.max(x, y), "s"], ["较串行节省", Math.min(x, y), "s"], "匀速双轴并行，未计取放");
    },
  },
  "meter-watt": {
    label: "电能表", category: "仪表测量", description: "核算带倍率的区间电量与单价费用", keywords: "用电 读表 电费 kWh",
    fields: { value: field("当前读数", "kWh", 1155, 9999999), previous: field("上次读数", "kWh", 1105, 9999999),
      ratio: field("综合倍率", "倍", 2, 10000, .01), price: field("单价", "元/kWh", .8, 1000) },
    evaluate({ value, previous, ratio, price }) {
      const energy = (value - previous) * ratio;
      return report(energy < 0 ? "读数回退" : !energy ? "读数不变" : "用电中", energy < 0 ? "warning" : energy ? "normal" : "idle",
        ["区间电量", energy < 0 ? "—" : energy, "kWh"], ["单价费用", energy < 0 ? "—" : energy * price, "元"], "读数回退需确认换表或翻转");
    },
  },
  "meter-thermocouple": {
    label: "热电偶温度计", category: "仪表测量", description: "应用校准偏移并检查显示量程", keywords: "温度 校正 传感器 thermocouple",
    fields: { value: field("原始温度", "°C", 320, 2500, -273), offset: field("校准偏移", "°C", -2, 100, -100),
      low: field("量程起点", "°C", 0, 2500, -273), high: field("量程终点", "°C", 600, 2500, -273) },
    rules: [{ left: "low", op: "<", right: "high", message: "量程起点必须低于终点。" }],
    evaluate({ value, offset, low, high }) {
      const result = value + offset;
      return report(result < low ? "低于量程" : result > high ? "高于量程" : "量程内", result < low || result > high ? "warning" : "normal",
        ["校准温度", result, "°C"], ["满量程比", (result - low) * 100 / (high - low), "%"], "输入为仪表已换算的温度");
    },
  },
  "meter-flow": {
    label: "脉冲流量计", category: "仪表测量", description: "换算采样窗口内的体积与平均流量", keywords: "涡轮 流量表 积算器 flow meter",
    fields: { value: count("脉冲计数", "次", 600, 9999999), coefficient: field("仪表系数", "次/L", 120, 1000000, .01),
      seconds: field("采样时长", "s", 10, 86400, .01) },
    evaluate({ value, coefficient, seconds }) {
      const litres = value / coefficient;
      return report(value ? "有脉冲" : "无脉冲", value ? "normal" : "idle",
        ["采样体积", litres, "L"], ["平均流量", litres * 60 / seconds, "L/min"], "每 " + fmt(coefficient) + " 个脉冲计 1 L");
    },
  },
} satisfies Record<string, MachineSpec>;
