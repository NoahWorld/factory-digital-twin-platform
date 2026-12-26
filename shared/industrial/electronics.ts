import type { MachineSpec } from "./spec";
import { count, field, fmt, report } from "./readings";

export const electronics = {
  "smt-loader": {
    label: "上板机", category: "SMT", description: "料框余板可供时长与补料提醒",
    keywords: "供料 PCB 上料 magazine loader",
    fields: { value: count("剩余板数", "板", 26, 999), takt: field("供板间隔", "s", 15, 3600, .01),
      lead: field("补料提前量", "min", 3, 600) },
    evaluate({ value, takt, lead }) {
      const minutes = value * takt / 60;
      return report(!value ? "空框" : minutes <= lead ? "待补料" : "供料充足", !value ? "danger" : minutes <= lead ? "warning" : "normal",
        ["余板可供", minutes, "min"], ["补料倒计时", Math.max(0, minutes - lead), "min"], "按固定供板间隔估算");
    },
  },
  "smt-spi": {
    label: "SPI 锡膏检测机", category: "SMT", description: "焊盘锡膏体积比与过印、少印判定",
    keywords: "锡膏厚度 3D SPI 焊盘 印刷 volume",
    fields: { value: field("实测体积", "nL", 11.4, 100000), nominal: field("参考体积", "nL", 12, 100000, .01),
      tolerance: field("允许偏差", "%", 15, 100) },
    evaluate({ value, nominal, tolerance }) {
      const delta = value - nominal;
      const outside = Math.abs(delta) * 100 > nominal * tolerance + Number.EPSILON * nominal * 100;
      return report(outside ? delta > 0 ? "过印" : "少印" : "体积合格", outside ? "danger" : "normal",
        ["参考体积比", value * 100 / nominal, "%"], ["体积偏差", delta, "nL"], "允许偏差 ±" + fmt(tolerance) + "%");
    },
  },
  "smt-reflow": {
    label: "回流焊炉", category: "SMT", description: "由链速和区段长度换算高温停留时长",
    keywords: "回焊 热区 过炉 炉温 配方 reflow",
    fields: { value: field("输送链速", "mm/min", 780, 20000), zone: field("高温段长度", "mm", 650, 20000, 1),
      minTime: field("停留下限", "s", 40, 3600), maxTime: field("停留上限", "s", 70, 3600, .1) },
    rules: [{ left: "minTime", op: "<", right: "maxTime", message: "停留下限须小于上限。" }],
    evaluate({ value, zone, minTime, maxTime }) {
      const sec = value ? zone * 60 / value : 0;
      const delta = sec < minTime ? sec - minTime : sec > maxTime ? sec - maxTime : 0;
      return report(!value ? "输送停止" : delta < 0 ? "过炉过快" : delta > 0 ? "过炉过慢" : "时长正常", !value ? "idle" : delta ? "warning" : "normal",
        ["高温段停留", value ? sec : "—", "s"], ["偏离时间窗", value ? delta : "—", "s"], "按区段长度估算，未测温度");
    },
  },
  "smt-aoi": {
    label: "AOI 光学检测机", category: "SMT", description: "复判误报扣除与不良板占比",
    keywords: "自动光检 AOI 漏件 错件 复检 缺陷",
    fields: { value: count("疑似不良板", "板", 8, 1000000), total: count("已检板数", "板", 400, 1000000, 1),
      falseCalls: count("复判误报板", "板", 5, 1000000), limit: field("预警比例", "%", 1, 100) },
    rules: [{ left: "falseCalls", op: "<=", right: "value", message: "误报不能超过疑似不良板数。" },
      { left: "value", op: "<=", right: "total", message: "疑似不良板数超过已检板数。" }],
    evaluate({ value, total, falseCalls, limit }) {
      const defects = value - falseCalls;
      const percent = 100 * defects / total;
      return report(percent > limit ? "不良偏高" : defects ? "存在不良" : "无不良", percent > limit ? "danger" : defects ? "warning" : "normal",
        ["扣除误报后", defects, "板"], ["不良占比", percent, "%"], "按已检板数计算");
    },
  },
  "smt-laser": {
    label: "激光打标机", category: "SMT", description: "跟踪序列号消耗及末号越界",
    keywords: "序号 标刻 二维码 laser serial",
    fields: { value: count("已打标", "件", 265, 999999), first: count("起始号", "", 1001, 999999), last: count("截止号", "", 1500, 999999) },
    rules: [{ left: "first", op: "<=", right: "last", message: "起始号不能大于截止号。" }],
    evaluate({ value, first, last }) {
      const next = first + value, rest = last + 1 - next;
      return report(rest < 0 ? "序号越界" : !rest ? "号段用完" : "号段可用", rest < 0 ? "danger" : !rest ? "warning" : "normal",
        ["下一个序号", rest > 0 ? String(next).padStart(6, "0") : "—"], [rest < 0 ? "超出号段" : "剩余号码", Math.abs(rest)], "连续编号，含截止号");
    },
  },
  "smt-unloader": {
    label: "下板机", category: "SMT", description: "累计收板换算满框数及下一插槽",
    keywords: "下料 收板 槽位 unloader",
    fields: { value: count("累计收板", "板", 137, 1000000), slots: count("每框槽位", "格", 50, 999, 1) },
    evaluate({ value, slots }) {
      const slot = value % slots;
      return report(!value ? "待收板" : slot ? "装框中" : "整框完成", !value ? "idle" : slot ? "normal" : "warning",
        ["满框数", Math.floor(value / slots), "框"], ["下个槽号", slot + 1], "槽位由下到上循环编号");
    },
  },
  "tht-selective": {
    label: "选择焊机", category: "THT", description: "焊点驻留与移动时间分段估时",
    keywords: "通孔 选择性波峰焊 selective solder",
    fields: { value: count("待焊点数", "点", 16, 10000), dwell: field("单点停留", "s", 2, 3600),
      travel: field("余下路径", "mm", 180, 100000), speed: field("移动速度", "mm/s", 60, 5000, .1) },
    evaluate({ value, dwell, travel, speed }) {
      const moving = travel / speed;
      return report(value ? "尚需焊接" : travel ? "仅余移动" : "本板结束", value || travel ? "normal" : "idle",
        ["焊点停留", value * dwell, "s"], ["预计还需", value * dwell + moving, "s"], "匀速移动与驻留分开计时");
    },
  },
  "tht-cutter": {
    label: "引脚剪切机", category: "THT", description: "按板耗刀次数折算刀具可加工板数",
    keywords: "剪脚 刀具 寿命 剪切 lead trim",
    fields: { value: count("已剪次数", "次", 7600, 9999999), life: count("刀具定额", "次", 10000, 9999999, 1),
      perBoard: count("单板剪次", "次", 12, 2000, 1) },
    evaluate({ value, life, perBoard }) {
      const rest = life - value;
      return report(rest <= 0 ? "达到定额" : rest < perBoard ? "不足一板" : "可剪切", rest <= 0 ? "danger" : rest < perBoard ? "warning" : "normal",
        ["剩余整板", Math.max(0, Math.floor(rest / perBoard)), "板"], [rest < 0 ? "超额剪次" : "可用剪次", Math.abs(rest), "次"], "按刀具定额估算");
    },
  },
  "tht-flux": {
    label: "助焊剂喷涂机", category: "THT", description: "按流量、板宽和线速计算单位面积用量",
    keywords: "助焊剂 覆盖 喷涂 flux",
    fields: { value: field("供液量", "mL/min", 12, 5000), width: field("喷幅", "mm", 200, 3000, 1),
      speed: field("过板速度", "m/min", 2, 200), target: field("目标用量", "mL/m²", 30, 5000) },
    evaluate({ value, width, speed, target }) {
      const dose = speed ? value / speed * 1000 / width : 0;
      return report(!speed ? value ? "停线供液" : "停线" : !value ? "断液" : "喷涂中", !speed && !value ? "idle" : !speed || !value ? "danger" : "normal",
        ["单位用量", speed ? dose : "—", "mL/m²"], ["用量偏差", speed ? dose - target : "—", "mL/m²"], "均匀喷涂，未计飞溅损耗");
    },
  },
  "tht-preheater": {
    label: "预热炉", category: "THT", description: "比较入板与出板温度，监测平均升温率",
    keywords: "温升 热风 斜率 preheat",
    fields: { value: field("出板温度", "°C", 105, 1000, -100), entry: field("入板温度", "°C", 25, 1000, -100),
      seconds: field("预热时长", "s", 60, 3600, .1), limit: field("升温率上限", "°C/s", 2, 100) },
    evaluate({ value, entry, seconds, limit }) {
      const rate = (value - entry) / seconds;
      return report(rate <= 0 ? "未升温" : rate > limit ? "升温过快" : "升温正常", rate <= 0 || rate > limit ? "warning" : "normal",
        ["平均升温率", rate, "°C/s"], ["进出温差", value - entry, "°C"], "按同一块板的进出温度计算");
    },
  },
} satisfies Record<string, MachineSpec>;
