import type { WidgetSpec } from "./spec";

const category = "分析图表";
const size = { category, width: 460, height: 300 };
export const analysis = {
  "scatter-plot": {
    ...size, label: "散点图", description: "分组观察两个变量的关联和重叠点",
    keywords: "scatter 相关性 关系图 离群点 重复 观测",
    columns: [{ label: "观测名称", kind: "text" }, { label: "横轴 X", kind: "number" },
      { label: "纵轴 Y", kind: "number" }, { label: "分组", kind: "text" }],
    sample: [
      ["晨跑", "6", "143", "户外"], ["骑行", "9", "185", "户外"], ["徒步", "5", "129", "户外"],
      ["球赛", "15", "310", "户外"], ["攀岩", "11", "236", "户外"], ["露营", "13", "256", "户外"],
      ["瑜伽", "3", "89", "室内"], ["舞蹈", "7", "110", "室内"], ["读书", "8", "105", "室内"],
      ["手工", "10", "156", "室内"], ["插花", "12", "138", "室内"], ["桌游", "14", "175", "室内"],
    ],
  },
  "matrix-heatmap": {
    ...size, label: "矩阵热力图", description: "按行列交叉对比，重复坐标取均值",
    keywords: "heatmap 密度 色阶 热度 分布 矩阵 时段",
    columns: [{ label: "行名称", kind: "text" }, { label: "列名称", kind: "text" }, { label: "观测值", kind: "number" }],
    sample: [
      ["早间", "周一", "46"], ["早间", "周二", "74"], ["早间", "周三", "65"], ["早间", "周四", "30"], ["早间", "周五", "48"],
      ["午间", "周一", "80"], ["午间", "周二", "40"], ["午间", "周三", "46"], ["午间", "周四", "64"], ["午间", "周五", "76"],
      ["下午", "周一", "33"], ["下午", "周二", "18"], ["下午", "周三", "28"], ["下午", "周四", "43"], ["下午", "周五", "55"],
      ["晚间", "周一", "12"], ["晚间", "周二", "26"], ["晚间", "周三", "89"], ["晚间", "周四", "76"], ["晚间", "周五", "94"],
    ],
  },
  "distribution-box": {
    ...size, label: "箱线图", description: "按组计算中位数、四分位和离群点",
    keywords: "boxplot 分布 箱须图 五数 四分位距 异常值 统计",
    columns: [{ label: "分组", kind: "text" }, { label: "观测值", kind: "number" }],
    sample: [
      ["一季度", "9"], ["一季度", "12"], ["一季度", "22"], ["一季度", "31"], ["一季度", "39"], ["一季度", "42"],
      ["二季度", "27"], ["二季度", "32"], ["二季度", "40"], ["二季度", "46"], ["二季度", "47"], ["二季度", "84"],
      ["三季度", "48"], ["三季度", "51"], ["三季度", "64"], ["三季度", "65"], ["三季度", "74"], ["三季度", "80"],
      ["四季度", "25"], ["四季度", "44"], ["四季度", "46"], ["四季度", "52"], ["四季度", "62"], ["四季度", "63"],
    ],
  },
  histogram: {
    ...size, label: "直方图", description: "按样本量自动分箱，查看各区间频数",
    keywords: "histogram 概率 频次 直方 统计分布 组距 Sturges",
    columns: [{ label: "观测值", kind: "number" }],
    sample: [30, 44, 41, 56, 47, 46, 42, 51, 52, 49, 50, 52, 43, 52, 54, 51, 55, 59, 58, 61, 63, 64, 69, 75].map(n => [String(n)]),
  },
  waterfall: {
    ...size, label: "瀑布图", description: "逐项累加正负变动，自动计算合计",
    keywords: "waterfall 桥形图 盈亏 增减 贡献 分解",
    columns: [{ label: "项目", kind: "text" }, { label: "增减值", kind: "number" }],
    sample: [["期初", "120"], ["收入", "90"], ["采购", "-55"], ["订阅", "25"], ["费用", "-40"], ["退款", "-15"]],
  },
  "conversion-funnel": {
    ...size, label: "转化漏斗", description: "按输入顺序计算阶段和累计转化率",
    keywords: "funnel 漏斗 流失率 阶段 转化 路径 营销",
    columns: [{ label: "阶段", kind: "text" }, { label: "规模", kind: "positive" }],
    sample: [["访问", "4800"], ["注册", "3300"], ["试用", "2100"], ["付费", "1140"], ["续订", "840"]],
  },
} satisfies Record<string, WidgetSpec>;

type Rows = readonly (readonly string[])[];

// Numeric keys avoid string delimiters and merge equivalent spellings, e.g. 1.0 and 1.
function scatter(rows: Rows) {
  const xs = new Map<number, Map<number, { label: string; group: string }[]>>();
  for (const [label, x, y, group] of rows) {
    const ys = xs.get(+x) ?? new Map<number, { label: string; group: string }[]>();
    const entries = ys.get(+y) ?? [];
    entries.push({ label, group });
    ys.set(+y, entries);
    xs.set(+x, ys);
  }
  return [...xs].flatMap(([x, ys]) => [...ys].map(([y, entries]) => ({ x, y, entries })));
}

function heatmap(rows: Rows) {
  const grid = new Map<string, Map<string, number[]>>();
  for (const [name, column, raw] of rows) {
    const row = grid.get(name) ?? new Map<string, number[]>();
    const list = row.get(column) ?? [];
    list.push(+raw);
    row.set(column, list);
    grid.set(name, row);
  }
  const cells = [...grid].flatMap(([name, row]) => [...row].map(([column, values]) => ({
    name, column, count: values.length, mean: values.reduce((sum, n) => sum + n, 0) / values.length,
  })));
  return { names: [...grid.keys()], columns: [...new Set(rows.map(row => row[1]))], cells };
}

function boxes(rows: Rows) {
  const groups = new Map<string, number[]>();
  for (const [name, raw] of rows) {
    const list = groups.get(name) ?? [];
    list.push(+raw);
    groups.set(name, list);
  }
  return [...groups].map(([name, list]) => {
    list.sort((a, b) => a - b);
    // Linear sample quantiles (type 7), with Tukey whiskers ending at observations.
    const quantile = (p: number) => {
      const index = (list.length - 1) * p;
      const lo = Math.floor(index);
      return list[lo] + (list[Math.ceil(index)] - list[lo]) * (index - lo);
    };
    const q1 = quantile(.25), median = quantile(.5), q3 = quantile(.75);
    const fence = 1.5 * (q3 - q1);
    const inRange = (n: number) => n >= q1 - fence && n <= q3 + fence;
    const inside = list.filter(inRange);
    return { name, count: list.length, q1, median, q3, low: inside[0], high: inside[inside.length - 1],
      outliers: list.filter(n => !inRange(n)) };
  });
}

function histogram(rows: Rows) {
  if (!rows.length) return [];
  const values = rows.map(row => +row[0]);
  const min = Math.min(...values), max = Math.max(...values);
  if (min === max) return [{ low: min, high: max, count: values.length }];
  const size = Math.ceil(1 + Math.log2(values.length));
  // Sturges bins are left-closed, right-open except the last bin which includes the maximum.
  const edges = Array.from({ length: size + 1 }, (_, i) => i === size ? max : min + (max - min) * i / size);
  const bins = edges.slice(1).map((high, i) => ({ low: edges[i], high, count: 0 }));
  for (const n of values) {
    // A sample written as 0.3 must not fall left of a calculated edge of 0.30000000000000004.
    const index = bins.findIndex(bin => n < bin.high &&
      bin.high - n > Number.EPSILON * Math.max(Math.abs(bin.high), Math.abs(n)));
    bins[index < 0 ? size - 1 : index].count++;
  }
  return bins;
}

function waterfall(rows: Rows) {
  if (!rows.length) return [];
  // Add decimal units before the display conversion (0.10 + 0.20 − 0.30 is exactly zero).
  const digits = Math.max(...rows.map(([,raw]) => raw.split(".")[1]?.length ?? 0));
  const scale = 10 ** digits;
  let units = 0n;
  const steps = rows.map(([label, raw]) => {
    const start = Number(units) / scale;
    const [whole, fraction = ""] = raw.split(".");
    units += BigInt(whole + fraction.padEnd(digits, "0"));
    return { label, start, end: Number(units) / scale, value: +raw, total: false };
  });
  const sum = Number(units) / scale;
  return [...steps, { label: "合计", start: 0, end: sum, value: sum, total: true }];
}

function funnel(rows: Rows) {
  const percent = (n: number, base: number) => base > 0 ? n / base * 100 : null;
  return rows.map(([label, raw], index) => ({
    label, value: +raw,
    previous: index === 0 ? null : percent(+raw, +rows[index - 1][1]),
    total: percent(+raw, +rows[0][1]),
  }));
}

export const analysisMath = { scatter, heatmap, boxes, histogram, waterfall, funnel };
