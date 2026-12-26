import type { MachineSpec } from "./spec";

const fmt = (n: number) => String(Number(n.toFixed(2)));
const category = "执行与检测";
const lampNames = (mask: number) =>
  ["绿", "黄", "红"].filter((_, i) => (mask & (1 << i)) !== 0).join("") || "无";

export const actuation = {
  "act-stack-light": {
    label: "三色灯", category,
    description: "按灯位组合独立点亮或闪烁",
    keywords: "三色信号灯 塔灯 红黄绿 指示灯 警示灯 stack tower light",
    fields: {
      value: { label: "亮灯码", unit: "", min: 0, max: 7, integer: true, bits: ["绿", "黄", "红"], initial: 2 },
      flashing: { label: "闪烁码（0 常亮）", unit: "", min: 0, max: 7, integer: true, bits: ["绿", "黄", "红"], initial: 2 },
      period: { label: "闪烁周期", unit: "s", min: 1, max: 60, initial: 1.6 },
    },
    evaluate({ value, flashing }) {
      const lit = lampNames(value);
      return {
        status: value ? lit + "亮" : "全灭",
        tone: value & 4 ? "danger" : value & 2 ? "warning" : value ? "normal" : "idle",
        metrics: [{ label: "已点亮", value: lit }, { label: "闪烁设置", value: lampNames(value & flashing) }],
        note: "绿 1 · 黄 2 · 红 4，可相加",
      };
    },
  },
  "act-cylinder": {
    label: "直线气缸", category,
    description: "显示伸出量和两端到位区",
    keywords: "行程 活塞 原点 限位 气动 推杆 pneumatic cylinder",
    fields: {
      value: { label: "伸出量", unit: "mm", min: 0, max: 5000, initial: 72 },
      stroke: { label: "额定行程", unit: "mm", min: 0.01, max: 5000, initial: 120 },
      zone: { label: "两端到位区占比", unit: "%", min: 0, max: 20, initial: 2 },
    },
    evaluate({ value, stroke, zone }) {
      const position = value / stroke * 100;
      return {
        status: value > stroke ? "超行程" : position <= zone ? "缩回到位" : position >= 100 - zone ? "伸出到位" : "中间位",
        tone: value > stroke ? "danger" : "normal",
        metrics: [
          { label: "伸出量", value: fmt(value) + " mm" },
          { label: value > stroke ? "超出量" : "剩余行程", value: fmt(Math.abs(stroke - value)) + " mm" },
        ],
        note: "单端到位区 " + fmt(stroke * zone / 100) + " mm",
      };
    },
  },
  "act-gripper": {
    label: "平行夹爪", category,
    description: "比对夹爪开距与工件标称宽度",
    keywords: "机械手 机器人 手指 夹具 空夹 抓取 robot gripper",
    fields: {
      value: { label: "夹爪开距", unit: "mm", min: 0, max: 500, initial: 32 },
      width: { label: "工件宽度", unit: "mm", min: 0.01, max: 500, initial: 32 },
      tolerance: { label: "允许偏差", unit: "mm", min: 0, max: 100, initial: 0.5 },
    },
    rules: [{ left: "tolerance", op: "<", right: "width", message: "允许偏差必须小于工件宽度。" }],
    evaluate({ value, width, tolerance }) {
      const over = value > width + tolerance;
      const under = value < width - tolerance;
      return {
        status: over ? "张开" : under ? "疑似空夹" : "开距匹配",
        tone: over ? "idle" : under ? "warning" : "normal",
        metrics: [
          { label: "开距", value: fmt(value) + " mm" },
          { label: "宽度偏差", value: fmt(value - width) + " mm" },
        ],
        note: "标称宽度 " + fmt(width) + " ± " + fmt(tolerance) + " mm",
      };
    },
  },
  "act-servo-joint": {
    label: "旋转伺服关节", category,
    description: "环形坐标下比较实际角与目标角",
    keywords: "角度 关节 机械臂 旋转轴 分度 定位误差 servo rotary",
    fields: {
      value: { label: "实际角度", unit: "°", min: -180, max: 180, initial: 48 },
      target: { label: "目标角度", unit: "°", min: -180, max: 180, initial: 90 },
      tolerance: { label: "允许角差", unit: "°", min: 0, max: 180, initial: 1 },
    },
    evaluate({ value, target, tolerance }) {
      // Wrapping once preserves small differences near zero and avoids a full turn at ±180°.
      const raw = target - value;
      const delta = raw > 180 ? raw - 360 : raw < -180 ? raw + 360 : raw;
      const ok = Math.abs(delta) <= tolerance + 1e-12;
      return {
        status: ok ? "已定位" : "未到位",
        tone: ok ? "normal" : "warning",
        metrics: [
          { label: "实际角", value: fmt(value) + "°" },
          { label: "最短转角", value: fmt(delta) + "°" },
        ],
        note: "顺时针为正 · 目标 " + fmt(target) + "°",
      };
    },
  },
  "act-vacuum-cup": {
    label: "真空吸盘", category,
    description: "按压差和有效直径估算理想吸力",
    keywords: "真空度 负压 拾取 吸附 机械手 vacuum suction cup",
    fields: {
      value: { label: "真空压差（正值）", unit: "kPa", min: 0, max: 110, initial: 64 },
      minimum: { label: "压差下限", unit: "kPa", min: 0.01, max: 110, initial: 45 },
      diameter: { label: "有效吸附直径", unit: "mm", min: 0.1, max: 500, initial: 30 },
    },
    evaluate({ value, minimum, diameter }) {
      const force = value * Math.PI * diameter ** 2 / 4000;
      return {
        status: !value ? "无压差" : value < minimum ? "压差不足" : "压差达标",
        tone: !value ? "idle" : value < minimum ? "warning" : "normal",
        metrics: [
          { label: "压差", value: fmt(value) + " kPa" },
          { label: "理想吸力", value: force > 0 && force < .01 ? "<0.01 N" : fmt(force) + " N" },
        ],
        note: "理想吸力未计泄漏损失",
      };
    },
  },
  "act-tape-reel": {
    label: "料卷余量", category,
    description: "按耗用速度预估可供时间",
    keywords: "料带 卷料 飞达 缺料 补料 放卷 余料 feeder tape reel",
    fields: {
      value: { label: "剩余物料", unit: "件", min: 0, max: 999999, integer: true, initial: 1600 },
      capacity: { label: "满卷数量", unit: "件", min: 1, max: 999999, integer: true, initial: 5000 },
      rate: { label: "耗用速度", unit: "件/min", min: 0, max: 100000, initial: 80 },
      warning: { label: "备料提前量", unit: "min", min: 0, max: 1440, initial: 30 },
    },
    rules: [{ left: "value", op: "<=", right: "capacity", message: "余料不能超过满卷数量。" }],
    evaluate({ value, capacity, rate, warning }) {
      const minutes = rate ? value / rate : 0;
      const low = minutes <= warning;
      return {
        status: !value ? "料卷已空" : !rate ? "暂停耗用" : low ? "请备料" : "余料充足",
        tone: !value ? "danger" : !rate ? "idle" : low ? "warning" : "normal",
        metrics: [
          { label: "剩余物料", value: value + " 件" },
          { label: "预计可供", value: !rate && value ? "—" : minutes > 999999 ? ">999999 min" : fmt(minutes) + " min" },
        ],
        note: "满卷 " + capacity + " 件",
      };
    },
  },
  "act-photoeye": {
    label: "对射光电开关", category,
    description: "按接收光强和亮暗通模式显示输出",
    keywords: "光电传感器 对射 物料到位 遮挡 photoelectric beam",
    fields: {
      value: { label: "接收光强", unit: "%", min: 0, max: 100, initial: 86 },
      threshold: { label: "通光阈值", unit: "%", min: 0.01, max: 100, initial: 60 },
      darkOn: { label: "输出模式（0 亮通 / 1 暗通）", unit: "", min: 0, max: 1, integer: true, initial: 0 },
    },
    evaluate({ value, threshold, darkOn }) {
      const clear = value >= threshold;
      const on = darkOn ? !clear : clear;
      return {
        status: clear ? "通光" : "光束受阻",
        tone: on ? "normal" : "idle",
        metrics: [
          { label: "接收光强", value: fmt(value) + "%" },
          { label: "开关输出", value: on ? "ON" : "OFF" },
        ],
        note: (darkOn ? "暗通" : "亮通") + " · 阈值 " + fmt(threshold) + "%",
      };
    },
  },
  "act-vision-camera": {
    label: "视觉检测相机", category,
    description: "按缺陷像素面积分档判定",
    keywords: "视觉 CCD AOI 面积 检测 NG OK 复判 vision camera",
    fields: {
      value: { label: "缺陷面积", unit: "px²", min: 0, max: 9999999, integer: true, initial: 22 },
      review: { label: "复判起点", unit: "px²", min: 1, max: 9999999, integer: true, initial: 16 },
      reject: { label: "判退起点", unit: "px²", min: 2, max: 9999999, integer: true, initial: 36 },
    },
    rules: [{ left: "review", op: "<", right: "reject", message: "复判起点必须小于判退起点。" }],
    evaluate({ value, review, reject }) {
      return {
        status: value >= reject ? "判退" : value >= review ? "待复判" : "通过",
        tone: value >= reject ? "danger" : value >= review ? "warning" : "normal",
        metrics: [
          { label: "缺陷面积", value: value + " px²" },
          { label: "判退起点", value: reject + " px²" },
        ],
        note: "复判区间 [" + review + ", " + reject + ")",
      };
    },
  },
} satisfies Record<string, MachineSpec>;
