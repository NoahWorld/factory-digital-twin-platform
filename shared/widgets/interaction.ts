import type { WidgetSpec } from "./spec";

const category = "交互工具";
const seats = ["A", "B", "C", "D"].flatMap((row, i) =>
  Array.from({ length: 6 }, (_, seat) => [row, String(seat + 1), [2, 7, 9, 14, 15, 22].includes(6 * i + seat) ? "占用" : "空闲"]));

export const interaction = {
  "fold-panels": {
    label: "折叠面板", category, width: 448, height: 334,
    description: "搜索段落、展开答案和定位关键词", keywords: "FAQ 常见问题 手册 说明 文档 accordion",
    columns: [{ label: "小标题", kind: "text" }, { label: "正文", kind: "long" }],
    uniqueBy: [0],
    sample: [
      ["如何办理读者证？", "首次到馆可在一楼服务台办理读者证。请携带有效身份证件，填写姓名及联系方式后即可开通借阅服务。"],
      ["每次可以借阅几本书？", "每张读者证可同时借阅 8 本普通图书，绘本和期刊各限 2 本。阅览室工具书仅供馆内查阅。"],
      ["续借需要到馆吗？", "在借阅期限内打开个人书架，选择需要续借的图书即可办理。如图书已被其他读者预约，请按原定时间归还。"],
      ["自习室开放到几点？", "周二至周日开放，时间为 9:00 至 21:00。每周一闭馆整理，节假日请留意馆内公告。"],
      ["在哪里归还图书？", "服务台和东门自助还书机均可归还。归还后请核对账户中的借阅记录。"],
    ],
  },
  "step-guide": {
    label: "步骤向导", category, width: 440, height: 316,
    description: "分步阅读、回看和重置流程", keywords: "引导 教程 流程 进度 steps wizard",
    columns: [{ label: "步骤", kind: "text" }, { label: "指引", kind: "long" }, { label: "提示", kind: "text" }],
    uniqueBy: [0],
    sample: [
      ["确定路线", "选择本次城市漫步的起点和终点，在地图上标出想参观的建筑、街巷和公园。", "建议安排 3 至 5 个停靠点"],
      ["安排时间", "确认沿途展馆的开放时间，按步行距离分配参观和休息时间。", "午间留出用餐时间"],
      ["准备物品", "把路线保存到手机，按天气情况准备雨具、饮水和轻便的背包。", "提前下载离线地图"],
      ["集合出发", "在约定地点与同伴会合，确认返程方式后开始漫步。", "沿途可记录每个地点的印象"],
    ],
  },
  "transfer-list": {
    label: "穿梭框", category, width: 504, height: 356,
    description: "双向筛选、多选移入移出和还原", keywords: "候选 已选 分配 多选 transfer list",
    columns: [{ label: "名称", kind: "text" }, { label: "类别", kind: "text" },
      { label: "初始位置", kind: "text", options: ["可选", "已选"] }],
    uniqueBy: [0],
    sample: [
      ["水彩入门", "绘画", "可选"], ["陶艺体验", "手作", "已选"], ["植物拓印", "手作", "可选"],
      ["风景速写", "绘画", "已选"], ["人像摄影", "摄影", "可选"], ["纸艺创作", "手作", "已选"],
      ["夜景摄影", "摄影", "可选"], ["油画写生", "绘画", "可选"], ["蓝晒工坊", "摄影", "可选"],
    ],
  },
  checklist: {
    label: "核对清单", category, width: 420, height: 358,
    description: "按组核对任务、批量完成和筛查待办", keywords: "检查 清单 待完成 todo checklist",
    columns: [{ label: "分组", kind: "text" }, { label: "事项", kind: "text" },
      { label: "初始状态", kind: "text", options: ["待完成", "已完成"] }],
    uniqueBy: [0, 1],
    sample: [
      ["策划", "确认主题与活动时间", "已完成"], ["策划", "邀请分享嘉宾", "已完成"],
      ["策划", "发布报名通知", "待完成"], ["会场", "布置签到台和座位", "待完成"],
      ["会场", "调试投影和音响", "已完成"], ["会场", "摆放导览牌", "待完成"],
      ["资料", "打印读书会手册", "待完成"], ["资料", "准备反馈问卷", "待完成"],
    ],
  },
  "seat-map": {
    label: "座位图", category, width: 440, height: 380,
    description: "按排号和座号选座，区分占用并汇总", keywords: "座席 影院 选座 排列 座位 seat map",
    columns: [{ label: "排号", kind: "text" }, { label: "座号", kind: "text" },
      { label: "状态", kind: "text", options: ["空闲", "占用"] }],
    uniqueBy: [0, 1], sample: seats,
  },
} satisfies Record<string, WidgetSpec>;

// Use data keys rather than filtered indices, so hiding a row never transfers its state to a neighbour.
function rowKey(row: string[]) {
  return JSON.stringify([row[0], row[1]]);
}

function toggleMany(previous: ReadonlySet<string>, ids: string[], checked: boolean) {
  const next = new Set(previous);
  for (const id of ids) {
    if (checked) next.add(id);
    else next.delete(id);
  }
  return next;
}

function matches(fields: string[], search: string) {
  const query = search.trim().toLowerCase();
  return !query || fields.some(field => field.toLowerCase().includes(query));
}

function checklistState(rows: string[][], changed: ReadonlyMap<string, boolean>) {
  const groups = new Map<string, string[][]>();
  const done = new Set<string>();
  for (const row of rows) {
    if (!groups.has(row[0])) groups.set(row[0], []);
    groups.get(row[0])!.push(row);
    const id = rowKey(row);
    if (changed.get(id) ?? row[2] === "已完成") done.add(id);
  }
  return { groups, done };
}

function seatState(rows: string[][], chosen: ReadonlySet<string>) {
  const places = new Map(rows.map(row => [rowKey(row), row]));
  const selected = rows.filter(row => row[2] === "空闲" && chosen.has(rowKey(row)));
  return {
    places, selected,
    aisles: Array.from(new Set(rows.map(row => row[0]))),
    columns: Array.from(new Set(rows.map(row => row[1]))),
  };
}

function transferSide(rows: string[][], moved: ReadonlyMap<string, boolean>, right: boolean, query: string) {
  return rows.filter(([name, group, initial]) =>
    (moved.get(name) ?? initial === "已选") === right && matches([name, group], query));
}

export const interactionMath = { rowKey, matches, toggleMany, checklistState, seatState, transferSide };
