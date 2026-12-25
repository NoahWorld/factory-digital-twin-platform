import { electronicsIcons } from "./smt-icons/electronics";
import { logisticsIcons } from "./smt-icons/logistics";
import { placementIcons } from "./smt-icons/placement";
import { qualityIcons } from "./smt-icons/quality";

// Curated from Lucide 0.468.0. See licenses/lucide.txt (ISC/MIT).
// Only this local allowlist is rendered; no external SVG, font, CDN, or script is loaded.
// Process symbols below are original platform geometry, distinct from the Lucide entries.
const legacyIcons = [
  {"id": "process-reactor", "label": "搅拌反应罐", "category": "工艺", "body": "<rect x=\"4\" y=\"6\" width=\"16\" height=\"14\" rx=\"4\"/><path d=\"M0 12h4m16 0h4M12 20v4M9 2h6v4H9zM12 6v11m-4-2 8 2m-8 0 8-2M7 20v3m10-3v3\"/>"},
  {"id": "process-tank", "label": "收集罐", "category": "工艺", "body": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"4\"/><path d=\"M12 0v4m-12 8h4m16 0h4M12 20v4M4 8h16M7 20v3m10-3v3\"/>"},
  {"id": "process-condenser", "label": "冷凝换热器", "category": "工艺", "body": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"3\"/><path d=\"M12 0v4m0 16v4M0 12h4m16 0h4M7 7l10 3-10 4 10 3\"/>"},
  {"id": "process-separator", "label": "固液分离器", "category": "工艺", "body": "<path d=\"M4 6h16v10l-6 4v4h-4v-4l-6-4ZM4 10h16M0 12h4m16 0h4M12 0v6M6 17v6m12-6v6\"/>"},
  {"id": "process-pump", "label": "离心泵", "category": "工艺", "body": "<circle cx=\"11\" cy=\"12\" r=\"7\"/><path d=\"m8 8 7 4-7 4ZM0 12h4m14 0h6M8 19l-2 4h12l-2-4M11 0v5\"/>"},
  {"id": "process-valve", "label": "工艺阀门", "category": "工艺", "body": "<path d=\"M0 12h4m16 0h4M4 6l16 12V6L4 18ZM12 12V3m-4 0h8\"/>"},

  {
    "id": "wrench",
    "label": "设备检修",
    "category": "设备",
    "body": "<path d=\"M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z\" />"
  },
  {
    "id": "settings",
    "label": "系统设置",
    "category": "设备",
    "body": "<path d=\"M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z\" /> <circle cx=\"12\" cy=\"12\" r=\"3\" />"
  },
  {
    "id": "factory",
    "label": "工厂",
    "category": "设备",
    "body": "<path d=\"M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z\" /> <path d=\"M17 18h1\" /> <path d=\"M12 18h1\" /> <path d=\"M7 18h1\" />"
  },
  {
    "id": "cpu",
    "label": "芯片",
    "category": "设备",
    "body": "<rect width=\"16\" height=\"16\" x=\"4\" y=\"4\" rx=\"2\" /> <rect width=\"6\" height=\"6\" x=\"9\" y=\"9\" rx=\"1\" /> <path d=\"M15 2v2\" /> <path d=\"M15 20v2\" /> <path d=\"M2 15h2\" /> <path d=\"M2 9h2\" /> <path d=\"M20 15h2\" /> <path d=\"M20 9h2\" /> <path d=\"M9 2v2\" /> <path d=\"M9 20v2\" />"
  },
  {
    "id": "cog",
    "label": "齿轮",
    "category": "设备",
    "body": "<path d=\"M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z\" /> <path d=\"M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z\" /> <path d=\"M12 2v2\" /> <path d=\"M12 22v-2\" /> <path d=\"m17 20.66-1-1.73\" /> <path d=\"M11 10.27 7 3.34\" /> <path d=\"m20.66 17-1.73-1\" /> <path d=\"m3.34 7 1.73 1\" /> <path d=\"M14 12h8\" /> <path d=\"M2 12h2\" /> <path d=\"m20.66 7-1.73 1\" /> <path d=\"m3.34 17 1.73-1\" /> <path d=\"m17 3.34-1 1.73\" /> <path d=\"m11 13.73-4 6.93\" />"
  },
  {
    "id": "monitor",
    "label": "显示终端",
    "category": "设备",
    "body": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\" /> <line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\" /> <line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\" />"
  },
  {
    "id": "radio-tower",
    "label": "信号塔",
    "category": "设备",
    "body": "<path d=\"M4.9 16.1C1 12.2 1 5.8 4.9 1.9\" /> <path d=\"M7.8 4.7a6.14 6.14 0 0 0-.8 7.5\" /> <circle cx=\"12\" cy=\"9\" r=\"2\" /> <path d=\"M16.2 4.8c2 2 2.26 5.11.8 7.47\" /> <path d=\"M19.1 1.9a9.96 9.96 0 0 1 0 14.1\" /> <path d=\"M9.5 18h5\" /> <path d=\"m8 22 4-11 4 11\" />"
  },
  {
    "id": "hard-drive",
    "label": "存储设备",
    "category": "设备",
    "body": "<line x1=\"22\" x2=\"2\" y1=\"12\" y2=\"12\" /> <path d=\"M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\" /> <line x1=\"6\" x2=\"6.01\" y1=\"16\" y2=\"16\" /> <line x1=\"10\" x2=\"10.01\" y1=\"16\" y2=\"16\" />"
  },
  {
    "id": "chart-no-axes-combined",
    "label": "数据趋势",
    "category": "数据",
    "body": "<path d=\"M12 16v5\" /> <path d=\"M16 14v7\" /> <path d=\"M20 10v11\" /> <path d=\"m22 3-8.646 8.646a.5.5 0 0 1-.708 0L9.354 8.354a.5.5 0 0 0-.707 0L2 15\" /> <path d=\"M4 18v3\" /> <path d=\"M8 14v7\" />"
  },
  {
    "id": "chart-column",
    "label": "柱状分析",
    "category": "数据",
    "body": "<path d=\"M3 3v16a2 2 0 0 0 2 2h16\" /> <path d=\"M18 17V9\" /> <path d=\"M13 17V5\" /> <path d=\"M8 17v-3\" />"
  },
  {
    "id": "chart-pie",
    "label": "占比分析",
    "category": "数据",
    "body": "<path d=\"M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z\" /> <path d=\"M21.21 15.89A10 10 0 1 1 8 2.83\" />"
  },
  {
    "id": "gauge",
    "label": "仪表",
    "category": "数据",
    "body": "<path d=\"m12 14 4-4\" /> <path d=\"M3.34 19a10 10 0 1 1 17.32 0\" />"
  },
  {
    "id": "activity",
    "label": "实时监测",
    "category": "数据",
    "body": "<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\" />"
  },
  {
    "id": "database",
    "label": "数据库",
    "category": "数据",
    "body": "<ellipse cx=\"12\" cy=\"5\" rx=\"9\" ry=\"3\" /> <path d=\"M3 5V19A9 3 0 0 0 21 19V5\" /> <path d=\"M3 12A9 3 0 0 0 21 12\" />"
  },
  {
    "id": "server",
    "label": "服务器",
    "category": "数据",
    "body": "<rect width=\"20\" height=\"8\" x=\"2\" y=\"2\" rx=\"2\" ry=\"2\" /> <rect width=\"20\" height=\"8\" x=\"2\" y=\"14\" rx=\"2\" ry=\"2\" /> <line x1=\"6\" x2=\"6.01\" y1=\"6\" y2=\"6\" /> <line x1=\"6\" x2=\"6.01\" y1=\"18\" y2=\"18\" />"
  },
  {
    "id": "network",
    "label": "网络拓扑",
    "category": "数据",
    "body": "<rect x=\"16\" y=\"16\" width=\"6\" height=\"6\" rx=\"1\" /> <rect x=\"2\" y=\"16\" width=\"6\" height=\"6\" rx=\"1\" /> <rect x=\"9\" y=\"2\" width=\"6\" height=\"6\" rx=\"1\" /> <path d=\"M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3\" /> <path d=\"M12 12V8\" />"
  },
  {
    "id": "zap",
    "label": "电力",
    "category": "能源",
    "body": "<path d=\"M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z\" />"
  },
  {
    "id": "battery-charging",
    "label": "电池充电",
    "category": "能源",
    "body": "<path d=\"M15 7h1a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-2\" /> <path d=\"M6 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h1\" /> <path d=\"m11 7-3 5h4l-3 5\" /> <line x1=\"22\" x2=\"22\" y1=\"11\" y2=\"13\" />"
  },
  {
    "id": "plug",
    "label": "电源",
    "category": "能源",
    "body": "<path d=\"M12 22v-5\" /> <path d=\"M9 8V2\" /> <path d=\"M15 8V2\" /> <path d=\"M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z\" />"
  },
  {
    "id": "flame",
    "label": "燃气热力",
    "category": "能源",
    "body": "<path d=\"M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z\" />"
  },
  {
    "id": "droplets",
    "label": "水务",
    "category": "能源",
    "body": "<path d=\"M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z\" /> <path d=\"M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97\" />"
  },
  {
    "id": "leaf",
    "label": "绿色能源",
    "category": "能源",
    "body": "<path d=\"M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z\" /> <path d=\"M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12\" />"
  },
  {
    "id": "warehouse",
    "label": "仓库",
    "category": "物流",
    "body": "<path d=\"M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z\" /> <path d=\"M6 18h12\" /> <path d=\"M6 14h12\" /> <rect width=\"12\" height=\"12\" x=\"6\" y=\"10\" />"
  },
  {
    "id": "truck",
    "label": "运输",
    "category": "物流",
    "body": "<path d=\"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2\" /> <path d=\"M15 18H9\" /> <path d=\"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14\" /> <circle cx=\"17\" cy=\"18\" r=\"2\" /> <circle cx=\"7\" cy=\"18\" r=\"2\" />"
  },
  {
    "id": "package",
    "label": "包裹",
    "category": "物流",
    "body": "<path d=\"M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z\" /> <path d=\"M12 22V12\" /> <path d=\"m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7\" /> <path d=\"m7.5 4.27 9 5.15\" />"
  },
  {
    "id": "boxes",
    "label": "货物",
    "category": "物流",
    "body": "<path d=\"M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z\" /> <path d=\"m7 16.5-4.74-2.85\" /> <path d=\"m7 16.5 5-3\" /> <path d=\"M7 16.5v5.17\" /> <path d=\"M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z\" /> <path d=\"m17 16.5-5-3\" /> <path d=\"m17 16.5 4.74-2.85\" /> <path d=\"M17 16.5v5.17\" /> <path d=\"M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z\" /> <path d=\"M12 8 7.26 5.15\" /> <path d=\"m12 8 4.74-2.85\" /> <path d=\"M12 13.5V8\" />"
  },
  {
    "id": "forklift",
    "label": "叉车",
    "category": "物流",
    "body": "<path d=\"M12 12H5a2 2 0 0 0-2 2v5\" /> <circle cx=\"13\" cy=\"19\" r=\"2\" /> <circle cx=\"5\" cy=\"19\" r=\"2\" /> <path d=\"M8 19h3m5-17v17h6M6 12V7c0-1.1.9-2 2-2h3l5 5\" />"
  },
  {
    "id": "container",
    "label": "集装箱",
    "category": "物流",
    "body": "<path d=\"M22 7.7c0-.6-.4-1.2-.8-1.5l-6.3-3.9a1.72 1.72 0 0 0-1.7 0l-10.3 6c-.5.2-.9.8-.9 1.4v6.6c0 .5.4 1.2.8 1.5l6.3 3.9a1.72 1.72 0 0 0 1.7 0l10.3-6c.5-.3.9-1 .9-1.5Z\" /> <path d=\"M10 21.9V14L2.1 9.1\" /> <path d=\"m10 14 11.9-6.9\" /> <path d=\"M14 19.8v-8.1\" /> <path d=\"M18 17.5V9.4\" />"
  },
  {
    "id": "shield-check",
    "label": "安全防护",
    "category": "通用",
    "body": "<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\" /> <path d=\"m9 12 2 2 4-4\" />"
  },
  {
    "id": "bell",
    "label": "通知",
    "category": "通用",
    "body": "<path d=\"M10.268 21a2 2 0 0 0 3.464 0\" /> <path d=\"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326\" />"
  },
  {
    "id": "triangle-alert",
    "label": "告警",
    "category": "通用",
    "body": "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\" /> <path d=\"M12 9v4\" /> <path d=\"M12 17h.01\" />"
  },
  {
    "id": "circle-check",
    "label": "完成",
    "category": "通用",
    "body": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"m9 12 2 2 4-4\" />"
  },
  {
    "id": "clock",
    "label": "时间",
    "category": "通用",
    "body": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <polyline points=\"12 6 12 12 16 14\" />"
  },
  {
    "id": "users",
    "label": "人员",
    "category": "通用",
    "body": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\" /> <circle cx=\"9\" cy=\"7\" r=\"4\" /> <path d=\"M22 21v-2a4 4 0 0 0-3-3.87\" /> <path d=\"M16 3.13a4 4 0 0 1 0 7.75\" />"
  },
  {
    "id": "map-pin",
    "label": "位置",
    "category": "通用",
    "body": "<path d=\"M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0\" /> <circle cx=\"12\" cy=\"10\" r=\"3\" />"
  },
  {
    "id": "search",
    "label": "搜索",
    "category": "通用",
    "body": "<circle cx=\"11\" cy=\"11\" r=\"8\" /> <path d=\"m21 21-4.3-4.3\" />"
  }
] as const;

export const industryIcons = [
  ...placementIcons,
  ...qualityIcons,
  ...logisticsIcons,
  ...electronicsIcons,
] as const;

// Group by use, independently of the artwork's source file and saved ID.
export const iconSections: Readonly<Record<string, readonly string[]>> = {
  "印刷贴装": ["锡膏管理", "钢网印刷", "贴装设备", "飞达供料", "吸嘴校准"],
  "焊接返修": ["回流焊接", "波峰焊接", "焊接缺陷", "返修维护"],
  "检测测试": ["光学检测", "测试工装"],
  "仓储物流": ["板件输送", "智能仓储", "移动物流", "包装追溯", "物流"],
  "装配防护": ["电子装配", "静电防护"],
  "电子元件": ["无源与时钟", "半导体与光电", "芯片封装", "连接与开关", "PCB 工艺"],
  "工业通用": ["工艺", "设备", "能源", "数据", "通用"],
};
export const iconCategories = Object.values(iconSections).flat();

// Preserve the original order and every ID stored by earlier canvas documents.
export type IconId = (typeof legacyIcons)[number]["id"] | (typeof industryIcons)[number]["id"];
type CatalogIcon = Readonly<{
  id: IconId;
  label: string;
  category: string;
  keywords?: string;
  body: string;
}>;
export const iconCatalog: readonly CatalogIcon[] = [...legacyIcons, ...industryIcons];
const iconsById = new Map<string, CatalogIcon>(iconCatalog.map((icon) => [icon.id, icon]));

export const isIconId = (value: unknown): value is IconId =>
  typeof value === "string" && iconsById.has(value);
export const getIcon = (id: IconId) => {
  const icon = iconsById.get(id);
  if (!icon) throw new Error("Unknown local icon: " + id);
  return icon;
};
