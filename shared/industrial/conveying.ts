import type { MachineSpec } from "./spec";

const n = (x: number) => Number(x.toFixed(2));
const duration = (seconds: number) => seconds > 99999 ? ">99999 s" : seconds < .01 ? "<0.01 s" : n(seconds) + " s";

export const conveying = {
  "convey-belt": {
    label: "直线皮带",
    category: "输送分拣",
    description: "双向带速、通过时间与理论输送率",
    keywords: "传送带 输送带 流水线 正反转 皮带机 conveyor belt",
    fields: {
      value: { label: "带速（负数反向）", unit: "m/s", min: -20, max: 20, initial: 0.8 },
      length: { label: "输送长度", unit: "m", min: 0.1, max: 1000, initial: 4 },
      pitch: { label: "货物中心距", unit: "mm", min: 10, max: 20000, initial: 800 },
    },
    evaluate({ value, length, pitch }) {
      const speed = Math.abs(value);
      return {
        status: value > 0 ? "正向输送" : value < 0 ? "反向输送" : "已停机",
        tone: value ? "normal" : "idle",
        metrics: [
          { label: "通过时间", value: speed ? duration(length / speed) : "—" },
          { label: "理论输送率", value: n(speed * 60000 / pitch) + " 件/分" },
        ],
        note: "按匀速与固定中心距估算",
      };
    },
  },
  "convey-rollers": {
    label: "积放滚筒线",
    category: "输送分拣",
    description: "按货长与间距判断积放余量",
    keywords: "辊道 堆积 排队 分区 止挡 roller accumulation",
    fields: {
      value: { label: "在途件数", unit: "件", min: 0, max: 5000, initial: 3, integer: true },
      length: { label: "可用辊道长度", unit: "mm", min: 100, max: 100000, initial: 2400, integer: true },
      size: { label: "单件长度", unit: "mm", min: 20, max: 10000, initial: 450, integer: true },
      gap: { label: "最小间隔", unit: "mm", min: 0, max: 1000, initial: 50, integer: true },
    },
    evaluate({ value, length, size, gap }) {
      const limit = Math.floor((length + gap) / (size + gap));
      const free = length - size * value - Math.max(0, value - 1) * gap;
      const blocked = limit === 0 || value > limit;
      return {
        status: blocked ? "空间不足" : limit === value ? "停止进料" : value ? "积放中" : "空线",
        tone: blocked ? "danger" : limit === value ? "warning" : value ? "normal" : "idle",
        metrics: [
          { label: "容纳上限", value: limit + " 件" },
          { label: free < 0 ? "长度缺口" : "剩余长度", value: Math.abs(free) + " mm" },
        ],
        note: limit === 0 ? "单件长度超过辊道" : "最小间隔 " + gap + " mm · 含件间隙",
      };
    },
  },
  "convey-diverter": {
    label: "分拣摆臂",
    category: "输送分拣",
    description: "检测分拣路向与摆臂对中偏差",
    keywords: "分流 道岔 方向 分拣器 sort diverter",
    fields: {
      value: { label: "臂角（正数向左）", unit: "°", min: -60, max: 60, initial: 30 },
      branch: { label: "侧向分流角", unit: "°", min: 15, max: 50, initial: 30 },
      tolerance: { label: "对中容差", unit: "°", min: 0, max: 6, initial: 2 },
    },
    evaluate({ value, branch, tolerance }) {
      const side = Math.abs(value) > branch / 2;
      const offset = nAngle(Math.abs(value) - (side ? branch : 0));
      const aligned = offset <= tolerance;
      const lane = side ? value > 0 ? "左路" : "右路" : "直行";
      return {
        status: aligned ? lane + "对中" : "等待对中",
        tone: aligned ? "normal" : "warning",
        metrics: [{ label: "最近出口", value: lane }, { label: "对中偏差", value: n(offset) + "°" }],
        note: aligned ? "摆臂在出口容差内" : "角度位于出口之间",
      };
    },
  },
  "convey-stop": {
    label: "气动挡停器",
    category: "输送分拣",
    description: "按顶杆高度判断放行、过渡及挡停",
    keywords: "止挡 限位气缸 阻挡器 阻车器 stop gate cylinder",
    fields: {
      value: { label: "顶杆伸出量", unit: "mm", min: 0, max: 500, initial: 45 },
      travel: { label: "额定行程", unit: "mm", min: 1, max: 500, initial: 50 },
      clear: { label: "放行上限", unit: "mm", min: 0, max: 499, initial: 5 },
      block: { label: "挡停下限", unit: "mm", min: 1, max: 500, initial: 40 },
    },
    rules: [
      { left: "clear", op: "<", right: "block", message: "放行上限要小于挡停下限。" },
      { left: "block", op: "<=", right: "travel", message: "挡停下限不能超过额定行程。" },
    ],
    evaluate({ value, travel, clear, block }) {
      const excess = value > travel;
      return {
        status: excess ? "行程超限" : value >= block ? "已挡停" : value <= clear ? "可放行" : "过渡位置",
        tone: excess ? "danger" : value > clear && value < block ? "warning" : "normal",
        metrics: [
          { label: "伸出比例", value: n(value * 100 / travel) + "%" },
          { label: excess ? "越程量" : "剩余行程", value: n(Math.abs(travel - value)) + " mm" },
        ],
        note: "放行 ≤ " + n(clear) + " · 挡停 ≥ " + n(block) + " mm",
      };
    },
  },
  "convey-index": {
    label: "分度转盘",
    category: "输送分拣",
    description: "按转角判断最近工位与分度定位",
    keywords: "回转台 旋转台 圆盘 输送 工位 indexing turntable rotary",
    fields: {
      value: { label: "顺时针转角", unit: "°", min: 0, max: 360, initial: 42 },
      stations: { label: "等分工位数", unit: "个", min: 2, max: 16, integer: true, initial: 8 },
      tolerance: { label: "定位容差", unit: "°", min: 0, max: 10, initial: 1 },
    },
    evaluate({ value, stations, tolerance }) {
      const step = 360 / stations;
      const tick = Math.round(value / step);
      const error = nAngle(tick * step - value);
      const located = error <= tolerance;
      return {
        status: located ? "定位完成" : "分度中",
        tone: located ? "normal" : "warning",
        metrics: [
          { label: "最近工位", value: (tick % stations + 1) + " 号" },
          { label: "定位偏差", value: n(error) + "°" },
        ],
        note: "单步 " + n(step) + "° · 以首站为零点",
      };
    },
  },
  "convey-chute": {
    label: "重力滑槽",
    category: "输送分拣",
    description: "按坡度与摩擦系数估算滑行时间",
    keywords: "滑道 倾斜 下滑 斜槽 出料 gravity chute friction",
    fields: {
      value: { label: "槽体倾角", unit: "°", min: 0, max: 60, initial: 24 },
      length: { label: "槽长", unit: "m", min: 0.1, max: 100, initial: 3 },
      friction: { label: "等效摩擦系数", unit: "", min: 0, max: 2, initial: 0.25 },
    },
    evaluate({ value, length, friction }) {
      const radians = value * Math.PI / 180;
      const acceleration = 9.81 * (Math.sin(radians) - friction * Math.cos(radians));
      const slides = acceleration > 1e-9;
      return {
        status: slides ? "可自滑" : "滞留风险",
        tone: slides ? "normal" : "warning",
        metrics: [
          { label: "临界倾角", value: n(Math.atan(friction) * 180 / Math.PI) + "°" },
          { label: "滑行时间", value: slides ? duration(Math.sqrt(2 * length / acceleration)) : "—" },
        ],
        note: "静止起滑 · 假设摩擦系数恒定",
      };
    },
  },
  "convey-chain": {
    label: "双链移载机",
    category: "输送分拣",
    description: "双侧链条位置不同步与偏斜检测",
    keywords: "链式移栽 移载机 同步差 托盘 偏斜 链条 chain transfer skew",
    fields: {
      value: { label: "左侧推进量", unit: "mm", min: 0, max: 10000, initial: 615 },
      right: { label: "右侧推进量", unit: "mm", min: 0, max: 10000, initial: 610 },
      span: { label: "链间距", unit: "mm", min: 50, max: 3000, initial: 620 },
      tolerance: { label: "同步容差", unit: "mm", min: 0, max: 200, initial: 10 },
    },
    evaluate({ value, right, span, tolerance }) {
      const gap = Number(Math.abs(value - right).toFixed(8));
      const aligned = gap <= tolerance;
      return {
        status: aligned ? "双链同步" : value > right ? "左侧超前" : "右侧超前",
        tone: aligned ? "normal" : "danger",
        metrics: [
          { label: "同步差", value: n(gap) + " mm" },
          { label: "偏斜角", value: n(Math.atan(gap / span) * 180 / Math.PI) + "°" },
        ],
        note: "允许两侧位置差 ≤ " + n(tolerance) + " mm",
      };
    },
  },
  "convey-scan": {
    label: "扫码门",
    category: "输送分拣",
    description: "过件识别率与漏读告警",
    keywords: "读码 扫描 条码 二维码 追溯 portal barcode scanner RFID",
    fields: {
      value: { label: "成功读码数", unit: "件", min: 0, max: 10000000, initial: 998, integer: true },
      total: { label: "过门件数", unit: "件", min: 0, max: 10000000, initial: 1000, integer: true },
      minimum: { label: "最低识别率", unit: "%", min: 0, max: 100, initial: 99 },
    },
    evaluate({ value, total, minimum }) {
      const invalid = value > total;
      const percent = total ? value * 100 / total : 0;
      const low = percent < minimum;
      return {
        status: invalid ? "计数异常" : !total ? "等待过件" : low ? "漏读告警" : "识别达标",
        tone: invalid ? "danger" : !total ? "idle" : low ? "warning" : "normal",
        metrics: [
          { label: "识别率", value: total && !invalid ? (n(percent) === 100 && value < total ? "<100%" : n(percent) + "%") : "—" },
          { label: "漏读数", value: invalid ? "—" : total - value + " 件" },
        ],
        note: invalid ? "成功数超过过门总数" : "识别率下限 " + n(minimum) + "%",
      };
    },
  },
} satisfies Record<string, MachineSpec>;

// Rounding the angle error avoids a boundary flip at fractional station angles.
function nAngle(degrees: number) {
  return Number(Math.abs(degrees).toFixed(8));
}
