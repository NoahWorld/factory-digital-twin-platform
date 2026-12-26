import type { MachineSpec } from "./spec";

const category = "流体工艺";
const fmt = (n: number) => Math.abs(n) < 0.01 && n !== 0 ? (n < 0 ? ">−0.01" : "<0.01") : String(Number(n.toFixed(2)));
const percent = (label: string, initial: number) => ({ label, unit: "%", min: 0, max: 100, initial });

export const fluid = {
  "fluid-tank": {
    label: "储液罐", category,
    description: "液位联动、存量和剩余容量",
    keywords: "液位 水箱 储罐 水位 tank level volume",
    fields: {
      value: percent("容积液位", 62), capacity: { label: "有效容积", unit: "L", min: 1, max: 99999, initial: 3000 },
      low: percent("低位线", 15), high: percent("高位线", 90),
    },
    rules: [{ left: "low", op: "<", right: "high", message: "低位线须小于高位线。" }],
    evaluate({ value, capacity, low, high }) {
      return {
        status: !value ? "空罐" : value === 100 ? "满罐" : value <= low ? "低液位" : value >= high ? "高液位" : "液位正常",
        tone: !value || value === 100 ? "danger" : value <= low || value >= high ? "warning" : "normal",
        metrics: [
          { label: "存量", value: fmt(capacity * value / 100) + " L" },
          { label: "可用余量", value: fmt(capacity * (100 - value) / 100) + " L" },
        ],
        note: "按容积百分比换算",
      };
    },
  },
  "fluid-pump": {
    label: "离心泵", category,
    description: "水流量监测与水力功率估算",
    keywords: "泵站 水泵 离心泵 扬程 centrifugal pump flow",
    fields: {
      value: { label: "水流量", unit: "m³/h", min: 0, max: 5000, initial: 48 },
      limit: { label: "流量上限", unit: "m³/h", min: 1, max: 5000, initial: 75 },
      head: { label: "扬程", unit: "m", min: 0, max: 500, initial: 35 },
    },
    evaluate({ value, limit, head }) {
      return {
        status: !value ? "无流量" : value > limit ? "流量过高" : "输送中",
        tone: !value ? "idle" : value > limit ? "warning" : "normal",
        metrics: [
          { label: "瞬时流量", value: fmt(value / 3.6) + " L/s" },
          { label: "水力功率", value: fmt(9.81 * head * value / 3600) + " kW" },
        ],
        note: "按水密度估算输出",
      };
    },
  },
  "fluid-valve": {
    label: "开度调节阀", category,
    description: "开度反馈与设定偏差校核",
    keywords: "阀门 调节阀 位置反馈 valve control position",
    fields: { value: percent("反馈开度", 65), target: percent("目标开度", 65), tolerance: percent("允许偏差", 3) },
    evaluate({ value, target, tolerance }) {
      const delta = value - target;
      const off = Math.abs(delta) > tolerance + 1e-12;
      return {
        status: off ? (delta > 0 ? "开度偏大" : "开度偏小") : !value ? "全关" : value === 100 ? "全开" : "已到位",
        tone: off ? "warning" : !value ? "idle" : "normal",
        metrics: [
          { label: "目标开度", value: fmt(target) + "%" },
          { label: "绝对偏差", value: fmt(Math.abs(delta)) + "%" },
        ],
        note: "偏差按百分点比较",
      };
    },
  },
  "fluid-filter": {
    label: "压差过滤器", category,
    description: "差压反向、预警和报警分级",
    keywords: "滤芯 过滤 压差 堵塞 filter differential pressure",
    fields: {
      value: { label: "入口减出口", unit: "kPa", min: -1000, max: 1000, initial: 32 },
      warn: { label: "预警差压", unit: "kPa", min: 0.1, max: 1000, initial: 30 },
      alarm: { label: "报警差压", unit: "kPa", min: 0.1, max: 1000, initial: 60 },
    },
    rules: [{ left: "warn", op: "<", right: "alarm", message: "预警差压须小于报警差压。" }],
    evaluate({ value, warn, alarm }) {
      return {
        status: value < 0 ? "反向差压" : value >= alarm ? "压差报警" : value >= warn ? "压差预警" : "压差正常",
        tone: value < 0 || value >= alarm ? "danger" : value >= warn ? "warning" : "normal",
        metrics: [
          { label: "报警线", value: fmt(alarm) + " kPa" },
          { label: value > alarm ? "超过报警" : "距报警", value: value < 0 ? "—" : fmt(Math.abs(alarm - value)) + " kPa" },
        ],
        note: value < 0 ? "核对取压方向" : "按进出口差压分级",
      };
    },
  },
  "fluid-mixer": {
    label: "搅拌槽", category,
    description: "按叶轮尺寸核算桨尖线速度",
    keywords: "混料 反应釜 转速 搅拌器 agitator mixer rpm",
    fields: {
      value: { label: "搅拌转速", unit: "rpm", min: 0, max: 10000, initial: 360 },
      diameter: { label: "桨叶直径", unit: "mm", min: 1, max: 5000, initial: 400 },
      limit: { label: "线速上限", unit: "m/s", min: 0.01, max: 300, initial: 12 },
    },
    evaluate({ value, diameter, limit }) {
      const tip = Math.PI * diameter * value / 60000;
      return {
        status: !value ? "静止" : tip > limit ? "线速超限" : "搅拌中",
        tone: !value ? "idle" : tip > limit ? "danger" : "normal",
        metrics: [
          { label: "桨尖线速", value: fmt(tip) + " m/s" },
          { label: "旋转频率", value: fmt(value / 60) + " Hz" },
        ],
        note: "按桨叶外径计算",
      };
    },
  },
  "fluid-exchanger": {
    label: "换热器", category,
    description: "按水侧温差和流量估算放热量",
    keywords: "换热 冷却器 热负荷 水侧 exchanger heat",
    fields: {
      value: { label: "水侧出口", unit: "°C", min: 0, max: 100, initial: 46 },
      inlet: { label: "水侧入口", unit: "°C", min: 0, max: 100, initial: 65 },
      flow: { label: "水流量", unit: "m³/h", min: 0, max: 1000, initial: 8 },
    },
    evaluate({ value, inlet, flow }) {
      const drop = inlet - value;
      return {
        status: !flow ? "无水流" : drop > 0 ? "水侧放热" : drop < 0 ? "水侧吸热" : "无温差",
        tone: !flow || !drop ? "idle" : drop > 0 ? "normal" : "warning",
        metrics: [
          { label: "进出温差", value: fmt(drop) + " °C" },
          { label: drop < 0 ? "吸热功率" : "放热功率", value: fmt(Math.abs(drop) * flow * 4186 / 3600) + " kW" },
        ],
        note: "按常温水物性估算",
      };
    },
  },
  "fluid-tower": {
    label: "冷却塔", category,
    description: "随风机转速估算风量及轴功率",
    keywords: "冷却塔 风机 风量 通风 转速 cooling tower fan",
    fields: {
      value: { label: "风机转速", unit: "rpm", min: 0, max: 6000, initial: 600 },
      rated: { label: "额定转速", unit: "rpm", min: 1, max: 6000, initial: 750 },
      power: { label: "额定轴功率", unit: "kW", min: 0.01, max: 1000, initial: 15 },
    },
    evaluate({ value, rated, power }) {
      const ratio = value / rated;
      return {
        status: !value ? "风机停转" : ratio > 1 ? "超额定" : "通风中",
        tone: !value ? "idle" : ratio > 1 ? "danger" : "normal",
        metrics: [
          { label: "相对风量", value: ratio > 1 ? "—" : fmt(100 * ratio) + "%" },
          { label: "估算轴功率", value: ratio > 1 ? "—" : fmt(power * ratio ** 3) + " kW" },
        ],
        note: ratio > 1 ? "超额定不外推" : "按风机相似律估算",
      };
    },
  },
  "fluid-compressor": {
    label: "空压机", category,
    description: "储气压力与加卸载阈值监测",
    keywords: "压缩空气 气压 储气罐 加载 卸载 compressor air",
    fields: {
      value: { label: "储气表压", unit: "MPa", min: 0, max: 10, initial: 0.7 },
      load: { label: "加载阈值", unit: "MPa", min: 0, max: 10, initial: 0.58 },
      unload: { label: "卸载阈值", unit: "MPa", min: 0.01, max: 10, initial: 0.8 },
    },
    rules: [{ left: "load", op: "<", right: "unload", message: "加载压力须小于卸载压力。" }],
    evaluate({ value, load, unload }) {
      const gap = Math.min(value - load, unload - value);
      return {
        status: value <= load ? "达加载线" : value >= unload ? "达卸载线" : "回差区间",
        tone: gap <= 0 ? "warning" : "normal",
        metrics: [
          { label: "回差带宽", value: fmt(1000 * (unload - load)) + " kPa" },
          { label: gap < 0 ? "越线压差" : "距最近线", value: fmt(Math.abs(gap) * 1000) + " kPa" },
        ],
        note: "仅监测压力区间",
      };
    },
  },
} satisfies Record<string, MachineSpec>;
