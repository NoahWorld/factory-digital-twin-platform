import type { MachineSpec } from "./spec";

const round = (value: number) => String(Number(value.toFixed(2)));
const secondsToText = (seconds: number) => {
  if (seconds > 36_000_000) return ">10000 h";
  const n = Math.ceil(Number(seconds.toPrecision(12)));
  if (n < 60) return n + " s";
  if (n < 3600) return Math.floor(n / 60) + "分" + (n % 60) + "秒";
  return round(n / 3600) + " h";
};

export const transport = {
  "transport-agv": {
    label: "AGV 搬运车",
    category: "AGV",
    description: "任务位置、剩余路程与预计到达时间",
    keywords: "小车 物流 转运 运输 里程 路线 导引 AMR vehicle route ETA",
    fields: {
      value: { label: "本程已行", unit: "m", min: 0, max: 100000, initial: 75 },
      distance: { label: "路线全长", unit: "m", min: 0.1, max: 100000, initial: 120 },
      speed: { label: "当前速度", unit: "m/s", min: 0, max: 20, initial: 1.5 },
    },
    evaluate({ value, distance, speed }) {
      const remaining = distance - value;
      const beyond = remaining < 0;
      const stopped = remaining > 0 && speed === 0;
      return {
        status: beyond ? "超出路线" : remaining === 0 ? "已到达" : stopped ? "已停车" : "搬运中",
        tone: beyond ? "danger" : stopped ? "idle" : "normal",
        metrics: [
          { label: beyond ? "超出里程" : "剩余里程", value: round(Math.abs(remaining)) + " m" },
          { label: "预计还需", value: beyond || stopped ? "—" : remaining === 0 ? "0 s" : secondsToText(remaining / speed) },
        ],
        note: beyond ? "检查里程与目标路线" : stopped ? "车辆静止，暂不估时" : remaining === 0 ? "已到任务终点" : "按当前速度匀速估算",
      };
    },
  },
  "transport-charger": {
    label: "AGV 充电桩",
    category: "AGV",
    description: "按目标电量估算补能与充电时长",
    keywords: "电池 停靠 能源 补能 充电站 续航 SOC battery charge dock",
    fields: {
      value: { label: "当前电量", unit: "%", min: 0, max: 100, initial: 42 },
      target: { label: "目标电量", unit: "%", min: 1, max: 100, initial: 90 },
      capacity: { label: "可用电池容量", unit: "kWh", min: 0.01, max: 1000, initial: 10 },
      power: { label: "净充电功率", unit: "kW", min: 0, max: 1000, initial: 4 },
    },
    evaluate({ value, target, capacity, power }) {
      const needed = Math.max(0, target - value) * capacity / 100;
      const done = needed === 0;
      return {
        status: done ? "已达目标" : power > 0 ? "充电中" : "等待充电",
        tone: done || power > 0 ? "normal" : "idle",
        metrics: [
          { label: "仍需补能", value: round(needed) + " kWh" },
          { label: "预计还需", value: done ? "0 s" : power > 0 ? secondsToText(needed * 3600 / power) : "—" },
        ],
        note: "目标 " + round(target) + "% · " + (done ? "无需补能" : power > 0 ? "按恒功率估算" : "无净输入功率"),
      };
    },
  },
  "transport-buffer": {
    label: "立式缓存机",
    category: "缓存转运",
    description: "缓存层占用率、空位与满载告警",
    keywords: "料架 缓存塔 暂存 FIFO 堆垛 垂直 缓冲区 缓冲机 容量 buffer rack magazine",
    fields: {
      value: { label: "已占层数", unit: "层", min: 0, max: 1000, initial: 7, integer: true },
      capacity: { label: "总层数", unit: "层", min: 1, max: 1000, initial: 10, integer: true },
      warning: { label: "占用预警线", unit: "%", min: 1, max: 100, initial: 80 },
    },
    evaluate({ value, capacity, warning }) {
      const percent = value * 100 / capacity;
      const excess = value > capacity;
      return {
        status: excess ? "超出容量" : value === capacity ? "已满载" : percent >= warning ? "接近满载" : value ? "缓存中" : "空载",
        tone: value >= capacity ? "danger" : percent >= warning ? "warning" : value ? "normal" : "idle",
        metrics: [
          { label: "占用率", value: round(percent) + "%" },
          { label: excess ? "超出容量" : "可用空位", value: Math.abs(capacity - value) + " 层" },
        ],
        note: excess ? "占用超过总层数，请核对点位" : "共 " + capacity + " 层 · 预警 " + round(warning) + "%",
      };
    },
  },
  "transport-lift": {
    label: "升降移载机",
    category: "缓存转运",
    description: "按层距计算移载方向与到站偏差",
    keywords: "提升机 楼层 升降机 料梯 输送线 对接 位置 小数层 高度 elevator lift transfer",
    fields: {
      value: { label: "当前位置", unit: "层", min: 1, max: 100, initial: 2.5 },
      target: { label: "目标层", unit: "层", min: 1, max: 100, initial: 4, integer: true },
      levels: { label: "总层数", unit: "层", min: 2, max: 100, initial: 5, integer: true },
      pitch: { label: "相邻层距", unit: "mm", min: 100, max: 10000, initial: 800 },
      tolerance: { label: "到站容差", unit: "mm", min: 0, max: 40, initial: 5 },
    },
    rules: [
      { left: "target", op: "<=", right: "levels", message: "目标层不能高于总层数。" },
    ],
    evaluate({ value, target, levels, pitch, tolerance }) {
      // Stabilize inclusive tolerance checks for fractional floor positions.
      const delta = Number(((target - value) * pitch).toFixed(8));
      const arrived = Math.abs(delta) <= tolerance;
      const beyond = value > levels;
      return {
        status: beyond ? "位置越界" : arrived ? "已到站" : delta > 0 ? "需上升" : "需下降",
        tone: beyond ? "danger" : arrived ? "normal" : "warning",
        metrics: [
          { label: "目标层", value: target + " 层" },
          { label: "位置偏差", value: round(Math.abs(delta)) + " mm" },
        ],
        note: beyond ? "当前位置已超出顶层" : "到站容差 ±" + round(tolerance) + " mm",
      };
    },
  },
} satisfies Record<string, MachineSpec>;
