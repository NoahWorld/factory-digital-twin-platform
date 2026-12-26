import type { MachineSpec } from "./spec";

const compact = (n: number) => String(Number(n.toFixed(2)));
const distance = (n: number) => Math.abs(n) > 0 && Math.abs(n) < 0.01 ? "<0.01" : compact(Math.abs(n));

export const solder = {
  "solder-printer": {
    label: "锡膏印刷机",
    category: "SMT",
    description: "刮刀位置、单程进度与超程预警",
    keywords: "钢网 丝印 行程 印刷机 刮刀 锡膏 stencil printer squeegee",
    fields: {
      value: { label: "已刮行程", unit: "mm", min: 0, max: 5000, initial: 180 },
      stroke: { label: "单程长度", unit: "mm", min: 1, max: 5000, initial: 300 },
      speed: { label: "刮刀速度", unit: "mm/s", min: 0, max: 2000, initial: 60 },
    },
    evaluate({ value, stroke, speed }) {
      const left = stroke - value;
      const stopped = speed === 0 || value === 0;
      const eta = speed > 0 ? left / speed : 0;
      const progress = 100 * value / stroke;
      return {
        status: left < 0 ? "超程" : !left ? "单程完成" : !value ? "起点" : !speed ? "暂停" : "刮印中",
        tone: left < 0 ? "danger" : left > 0 && stopped ? "idle" : "normal",
        metrics: [
          { label: "单程进度", value: (left > 0 && progress >= 99.995 ? ">99.99" : left < 0 && progress < 100.005 ? ">100" : distance(progress)) + "%" },
          left < 0 ? { label: "超出行程", value: distance(left) + " mm" }
            : { label: "预计剩余", value: !left ? "0 s" : !speed ? "—" : eta > 86400 ? ">24 h" : distance(eta) + " s" },
        ],
        note: left < 0 ? "检查行程设置" : !left ? "已到行程终点" : !speed ? "刀速为零，暂不估时" : "按当前刀速估算",
      };
    },
  },
  "solder-placer": {
    label: "高速贴片机",
    category: "SMT",
    description: "对比每板节拍并估算理论小时产量",
    keywords: "贴装 节拍 产能 每板 速度 偏差 pick place mounter takt UPH",
    fields: {
      value: { label: "实际节拍", unit: "s/板", min: 0, max: 86400, initial: 24 },
      target: { label: "目标节拍", unit: "s/板", min: 0.01, max: 86400, initial: 30 },
    },
    evaluate({ value, target }) {
      const delta = value - target;
      // Only complete cycles count. Correct one-ulp division drift at integral boundaries.
      const cycles = value ? 3600 / value : 0;
      const output = Math.floor(cycles + cycles * Number.EPSILON);
      const capacity = output > 9999999 ? ">9999999" : String(output);
      return {
        status: !value ? "待测" : delta > 0 ? "节拍偏慢" : delta < 0 ? "快于目标" : "符合目标",
        tone: !value ? "idle" : delta > 0 ? "warning" : "normal",
        metrics: [
          { label: "节拍偏差", value: !value ? "—" : (delta > 0 ? "+" : delta < 0 ? "−" : "") + distance(delta) + " s" },
          { label: "理论产能", value: value ? capacity + " 板/h" : "—" },
        ],
        note: !value ? "零节拍无法估产" : "连续运行一小时",
      };
    },
  },
  "solder-inserter": {
    label: "自动插件机",
    category: "THT",
    description: "按单板清单核对插件数量和缺口",
    keywords: "插件机 通孔 插件 防错 物料 齐套 缺插 多插 insertion through hole BOM",
    fields: {
      value: { label: "实插件数", unit: "件", min: 0, max: 100000, integer: true, initial: 18 },
      expected: { label: "单板应插", unit: "件", min: 1, max: 100000, integer: true, initial: 24 },
    },
    evaluate({ value, expected }) {
      const missing = expected - value;
      return {
        status: missing > 0 ? "未齐套" : missing < 0 ? "多插" : "数量齐套",
        tone: missing > 0 ? "warning" : missing < 0 ? "danger" : "normal",
        metrics: [
          { label: "单板应插", value: expected + " 件" },
          { label: missing < 0 ? "多插件数" : "缺插件数", value: Math.abs(missing) + " 件" },
        ],
        note: missing > 0 ? "尚未达到应插数" : missing < 0 ? "请复核实插数量" : "仅核对数量",
      };
    },
  },
  "solder-wave": {
    label: "波峰焊机",
    category: "THT",
    description: "监测锡槽温度和上下限余量",
    keywords: "锡炉 温度 波峰焊 焊接 锡槽 温区 工艺窗口 wave solder temperature",
    fields: {
      value: { label: "锡槽温度", unit: "°C", min: -100, max: 1000, initial: 258 },
      low: { label: "温度下限", unit: "°C", min: -100, max: 1000, initial: 245 },
      high: { label: "温度上限", unit: "°C", min: -100, max: 1000, initial: 265 },
    },
    rules: [{ left: "low", op: "<", right: "high", message: "锡槽温度下限须小于上限。" }],
    evaluate({ value, low, high }) {
      const aboveMin = value - low;
      const belowMax = high - value;
      const edge = Math.min(aboveMin, belowMax);
      return {
        status: aboveMin < 0 ? "温度过低" : belowMax < 0 ? "温度过高" : edge === 0 ? "临界" : "温度正常",
        tone: edge < 0 ? "danger" : edge === 0 ? "warning" : "normal",
        metrics: [
          { label: aboveMin < 0 ? "低于下限" : "距下限", value: distance(aboveMin) + " °C" },
          { label: belowMax < 0 ? "高于上限" : "距上限", value: distance(belowMax) + " °C" },
        ],
        note: "温区 " + compact(low) + "–" + compact(high) + "°C",
      };
    },
  },
} satisfies Record<string, MachineSpec>;
