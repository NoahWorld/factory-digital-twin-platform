import type { MachineSpec } from "./spec";

const display = (n: number) => n > 0 && n < 0.001 ? "<0.001" : String(Number(n.toFixed(3)));

export const assembly = {
  "assembly-screwdriver": {
    label: "自动锁螺丝机",
    category: "装配线",
    description: "判断锁付扭矩并显示距限值的余量",
    keywords: "螺钉 锁紧 电批 拧紧 力矩 torque screwdriver",
    fields: {
      value: { label: "锁付扭矩", unit: "N·m", min: 0, max: 1000, initial: 0.82 },
      low: { label: "扭矩下限", unit: "N·m", min: 0, max: 1000, initial: 0.7 },
      high: { label: "扭矩上限", unit: "N·m", min: 0, max: 1000, initial: 0.9 },
    },
    rules: [{ left: "low", op: "<", right: "high", message: "扭矩下限必须小于上限。" }],
    evaluate({ value, low, high }) {
      const slack = Math.min(value - low, high - value);
      return {
        status: value < low ? "欠扭" : value > high ? "过扭" : "扭矩合格",
        tone: slack < 0 ? "danger" : "normal",
        metrics: [
          { label: "锁付扭矩", value: display(value) + " N·m" },
          { label: slack < 0 ? "超出范围" : "限值余量", value: display(Math.abs(slack)) + " N·m" },
        ],
        note: "范围 " + display(low) + "–" + display(high) + " N·m",
      };
    },
  },
  "assembly-servo-press": {
    label: "伺服压装机",
    category: "装配线",
    description: "按位移和参考刚度校核压装力",
    keywords: "过盈 压入 伺服 压力 曲线 力位移 包络 servo press",
    fields: {
      value: { label: "压装力", unit: "kN", min: 0, max: 1000, initial: 5.2 },
      depth: { label: "压入位移", unit: "mm", min: 0, max: 500, initial: 10 },
      stiffness: { label: "参考刚度", unit: "kN/mm", min: 0.001, max: 100, initial: 0.5 },
      tolerance: { label: "允许力偏差", unit: "kN", min: 0, max: 1000, initial: 0.4 },
    },
    evaluate({ value, depth, stiffness, tolerance }) {
      // Configurable linear envelope at the current stroke, not a historical force trace.
      const reference = depth * stiffness;
      const error = value - reference;
      const idle = depth === 0 && value === 0;
      const outside = Math.abs(error) > tolerance + Number.EPSILON * Math.max(1, value, reference) * 4;
      return {
        status: idle ? "待压装" : !outside ? "包络内" : error > 0 ? "压装力过高" : "压装力不足",
        tone: idle ? "idle" : outside ? "danger" : "normal",
        metrics: [
          { label: "压装力", value: display(value) + " kN" },
          { label: "压入位移", value: display(depth) + " mm" },
        ],
        note: "参考" + display(reference) + "±" + display(tolerance) + " kN",
      };
    },
  },
  "assembly-burn-in": {
    label: "烧机老化架",
    category: "服务器产线",
    description: "按上架数量和累计时长显示老化进度",
    keywords: "机架 老化箱 服务器 槽位 烧机 倒计时 burn-in rack aging",
    fields: {
      value: { label: "已老化时长", unit: "min", min: 0, max: 100000, initial: 320 },
      planned: { label: "目标时长", unit: "min", min: 1, max: 100000, initial: 480 },
      loaded: { label: "上架数量", unit: "台", min: 0, max: 16, initial: 9, integer: true },
      slots: { label: "可用槽位", unit: "个", min: 1, max: 16, initial: 12, integer: true },
    },
    rules: [{ left: "loaded", op: "<=", right: "slots", message: "上架数量不能超过可用槽位。" }],
    evaluate({ value, planned, loaded, slots }) {
      const done = value >= planned;
      const remaining = display(Math.max(0, planned - value));
      return {
        status: !loaded ? "空架" : done ? "已到时" : value === 0 ? "待老化" : "老化中",
        tone: !loaded || !value ? "idle" : "normal",
        metrics: [
          { label: "剩余时长", value: loaded ? remaining + (remaining.length > 8 ? "min" : " min") : "—" },
          { label: "占用槽位", value: loaded + " / " + slots },
        ],
        note: loaded ? "目标时长 " + display(planned) + " min" : "无在架设备",
      };
    },
  },
  "assembly-test-cabinet": {
    label: "整机功能测试柜",
    category: "服务器产线",
    description: "统计测试通过率和未测项目数",
    keywords: "整机 服务器 功能 测试项 失败 FCT test cabinet",
    fields: {
      value: { label: "已测项目数", unit: "项", min: 0, max: 9999, integer: true, initial: 36 },
      failed: { label: "未通过数", unit: "项", min: 0, max: 9999, integer: true, initial: 2 },
      total: { label: "计划项目数", unit: "项", min: 1, max: 9999, integer: true, initial: 48 },
    },
    rules: [
      { left: "failed", op: "<=", right: "value", message: "未通过数不能超过已测项目数。" },
      { left: "value", op: "<=", right: "total", message: "已测项目数不能超过计划项目数。" },
    ],
    evaluate({ value, failed, total }) {
      const passed = value - failed;
      return {
        status: !value ? "待测试" : failed ? "有失败项" : value < total ? "测试中" : "全部通过",
        tone: !value ? "idle" : failed ? "danger" : "normal",
        metrics: [
          { label: "已测通过率", value: value ? Number((100 * passed / value).toFixed(2)) + "%" : "—" },
          { label: "未测项目", value: (total - value) + " 项" },
        ],
        note: "通过 " + passed + " 项 · 失败 " + failed + " 项",
      };
    },
  },
} satisfies Record<string, MachineSpec>;
