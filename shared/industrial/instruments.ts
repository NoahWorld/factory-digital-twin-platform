import type { MachineSpec } from "./spec";

const fmt = (n: number) => String(Number(n.toFixed(3)));
const positions = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
const storage = "仓储与计量";
const gauge = "仪表测量";

export const instruments = {
  "stock-rack": {
    label: "分格货架", category: storage, description: "独立显示 12 个货位，定位首个空位",
    keywords: "存储 库位 仓库 料架 位图 占位 rack",
    fields: {
      value: { label: "货位占用码", unit: "", initial: 0b001111010111, min: 0, max: 4095, integer: true, bits: positions },
      reserve: { label: "预留空位", unit: "格", initial: 2, min: 0, max: 12, integer: true },
    },
    evaluate({ value, reserve }) {
      const empty = positions.filter((_, i) => !(value & (1 << i)));
      const low = empty.length < reserve;
      return {
        status: !empty.length ? "满架" : low ? "空位不足" : !value ? "全空" : "可入库",
        tone: !empty.length ? "danger" : low ? "warning" : !value ? "idle" : "normal",
        metrics: [{ label: "空位", value: empty.length + " 格" }, { label: "首个空位", value: empty[0] ?? "—" }],
        note: "从左上逐行编号，最低位对应 01",
      };
    },
  },
  "stock-pallet": {
    label: "码垛托盘", category: storage, description: "按每层箱数计算堆高和超高箱数",
    keywords: "堆垛 物流 纸箱 托盘 入库 pallet",
    fields: {
      value: { label: "当前箱数", unit: "箱", initial: 13, min: 0, max: 200, integer: true },
      row: { label: "每层箱数", unit: "箱", initial: 4, min: 1, max: 6, integer: true },
      layers: { label: "允许层数", unit: "层", initial: 5, min: 1, max: 8, integer: true },
      height: { label: "单箱高度", unit: "mm", initial: 245, min: 1, max: 5000 },
    },
    evaluate({ value, row, layers, height }) {
      const used = Math.ceil(value / row);
      const free = row * layers - value;
      return {
        status: free < 0 ? "超高" : !free ? "满垛" : !value ? "空托盘" : value % row ? "未满层" : "整层",
        tone: free < 0 ? "danger" : !free ? "warning" : value ? "normal" : "idle",
        metrics: [{ label: "货物堆高", value: fmt(used * height) + " mm" },
          { label: free < 0 ? "超高部分" : "还可码放", value: Math.abs(free) + " 箱" }],
        note: "共 " + used + " 层，不含托盘高度",
      };
    },
  },
  "stock-hopper": {
    label: "锥形料斗", category: storage, description: "按锥体料高折算存量和可供批次",
    keywords: "加料 粉料 供料 高度 原料仓 hopper",
    fields: {
      value: { label: "料高占比", unit: "%", initial: 75, min: 0, max: 100 },
      volume: { label: "满仓容积", unit: "L", initial: 800, min: 1, max: 100000 },
      dose: { label: "每批用料", unit: "L", initial: 25, min: 0.1, max: 10000 },
    },
    evaluate({ value, volume, dose }) {
      const litres = volume * (value / 100) ** 3;
      const batches = Math.floor(litres / dose + 1e-9);
      return {
        status: !value ? "已空" : !batches ? "不足一批" : value === 100 ? "已满" : "可供料",
        tone: !value ? "danger" : !batches ? "warning" : "normal",
        metrics: [{ label: "估算体积", value: fmt(litres) + " L" }, { label: "可供批次", value: batches + " 批" }],
        note: "按尖端朝下的完整圆锥、水平料面估算",
      };
    },
  },
  "stock-scale": {
    label: "去皮检重秤", category: storage, description: "扣除包装重量并检查净重偏差",
    keywords: "地磅 称重 公差 包装 电子秤 scale",
    fields: {
      value: { label: "毛重", unit: "kg", initial: 12.65, min: 0, max: 9999 },
      tare: { label: "皮重", unit: "kg", initial: 0.65, min: 0, max: 9999 },
      target: { label: "目标净重", unit: "kg", initial: 12, min: 0.001, max: 9999 },
      tolerance: { label: "允许偏差", unit: "kg", initial: 0.1, min: 0, max: 9999 },
    },
    evaluate({ value, tare, target, tolerance }) {
      const net = value - tare;
      const diff = net - target;
      const outside = Math.abs(diff) > tolerance + 1e-10;
      return {
        status: net < 0 ? "检查皮重" : !outside ? "合格" : diff > 0 ? "超重" : "欠重",
        tone: net < 0 ? "danger" : outside ? "warning" : "normal",
        metrics: [{ label: "净重", value: fmt(net) + " kg" }, { label: "偏差", value: fmt(diff) + " kg" }],
        note: "允许净重 " + target + " ± " + tolerance + " kg",
      };
    },
  },
  "meter-pressure": {
    label: "U 形压差计", category: gauge, description: "显示双侧压差方向与超限幅度",
    keywords: "洁净室 正压 负压 风压 差压表 pressure",
    fields: {
      value: { label: "左端减右端压差", unit: "Pa", initial: 34, min: -10000, max: 10000 },
      span: { label: "单向满量程", unit: "Pa", initial: 100, min: 1, max: 10000 },
      limit: { label: "压差绝对值限值", unit: "Pa", initial: 60, min: 0, max: 10000 },
    },
    rules: [{ left: "limit", op: "<=", right: "span", message: "限值不能超过量程。" }],
    evaluate({ value, span, limit }) {
      const magnitude = Math.abs(value);
      const exceeded = magnitude - limit;
      return {
        status: magnitude > span ? "超量程" : exceeded > 0 ? "压差超限" : value > 0 ? "左高" : value < 0 ? "右高" : "平衡",
        tone: magnitude > span ? "danger" : exceeded > 0 ? "warning" : "normal",
        metrics: [{ label: "压差", value: fmt(value) + " Pa" },
          { label: exceeded > 0 ? "超出限值" : "剩余裕量", value: fmt(Math.abs(exceeded)) + " Pa" }],
        note: "高压侧液面下降，按量程比例示意",
      };
    },
  },
  "meter-phases": {
    label: "三相电流表", category: gauge, description: "比较三相电流和最大相对偏差",
    keywords: "电力 配电 负载 三相不平衡 L1 L2 L3 ammeter",
    fields: {
      value: { label: "L1 电流", unit: "A", initial: 29, min: 0, max: 10000 },
      b: { label: "L2 电流", unit: "A", initial: 38, min: 0, max: 10000 },
      c: { label: "L3 电流", unit: "A", initial: 27, min: 0, max: 10000 },
      rating: { label: "额定电流", unit: "A", initial: 45, min: 0.1, max: 10000 },
      deviation: { label: "相对偏差预警", unit: "%", initial: 15, min: 0, max: 200 },
    },
    evaluate({ value, b, c, rating, deviation }) {
      const mean = (value + b + c) / 3;
      const peak = Math.max(value, b, c);
      const relative = mean ? Math.max(peak - mean, mean - Math.min(value, b, c)) / mean * 100 : 0;
      const uneven = relative > deviation + 1e-9;
      return {
        status: !mean ? "无负载" : peak > rating ? "超过额定值" : uneven ? "偏差较大" : "负载均衡",
        tone: !mean ? "idle" : peak > rating ? "danger" : uneven ? "warning" : "normal",
        metrics: [{ label: "平均电流", value: fmt(mean) + " A" }, { label: "最大相对偏差", value: mean ? fmt(relative) + "%" : "—" }],
        note: "按各相与均值的最大绝对差除以均值计算",
      };
    },
  },
  "meter-loop": {
    label: "电流环变送器", category: gauge, description: "将 4–20 mA 线性换算到自定量程",
    keywords: "传感器 模拟量 校准 换算 4-20mA transmitter",
    fields: {
      value: { label: "输入电流", unit: "mA", initial: 13.6, min: 0, max: 30 },
      low: { label: "4 mA 对应值", unit: "", initial: -50, min: -100000, max: 100000 },
      high: { label: "20 mA 对应值", unit: "", initial: 150, min: -100000, max: 100000 },
    },
    rules: [{ left: "low", op: "<", right: "high", message: "上限必须高于下限。" }],
    evaluate({ value, low, high }) {
      const ratio = (value - 4) / 16;
      const outside = value < 4 || value > 20;
      return {
        status: value < 4 ? "欠量程" : value > 20 ? "过量程" : "量程内",
        tone: outside ? "danger" : "normal",
        metrics: [{ label: "换算值", value: outside ? "—" : fmt(low + (high - low) * ratio) },
          { label: "量程占比", value: outside ? "—" : fmt(ratio * 100) + "%" }],
        note: outside ? "超出标定区间，未作外推" : "线性标定区间 " + low + " 至 " + high,
      };
    },
  },
  "meter-encoder": {
    label: "增量编码器", category: gauge, description: "跟踪有符号脉冲、轴角度与累计位移",
    keywords: "转轴 脉冲 角度 丝杆 行程 encoder",
    fields: {
      value: { label: "相对原点脉冲数", unit: "脉冲", initial: 1290, min: -10000000, max: 10000000, integer: true },
      ppr: { label: "每圈有效计数", unit: "脉冲", initial: 1024, min: 1, max: 100000, integer: true },
      pitch: { label: "每转位移", unit: "mm", initial: 8, min: 0.001, max: 10000 },
    },
    evaluate({ value, ppr, pitch }) {
      return {
        status: value > 0 ? "原点正侧" : value < 0 ? "原点负侧" : "原点",
        tone: value ? "normal" : "idle",
        metrics: [{ label: "轴角度", value: fmt(((value % ppr + ppr) % ppr) / ppr * 360) + "°" },
          { label: "相对位移", value: fmt(value / ppr * pitch) + " mm" }],
        note: "以原点为零，负脉冲按反向位移计算",
      };
    },
  },
} satisfies Record<string, MachineSpec>;
