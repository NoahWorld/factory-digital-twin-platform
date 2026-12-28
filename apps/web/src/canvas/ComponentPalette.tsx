import { Select } from "../components/Select";
import { factorySymbols } from "../../../../shared/widgets/factory";
import { reliabilitySymbols } from "../../../../shared/widgets/reliability";
import { controlSymbols } from "../../../../shared/widgets/controls";
import { visualSymbols } from "../../../../shared/widgets/visuals";
import { operationSymbols } from "../../../../shared/widgets/operations";
import { geometry, flowPaths, isOpenPath } from "../../../../shared/diagram-paths";
import { dashboardAccents, dashboardAccentTypes, isDashboardAccent } from "../../../../shared/dashboard-accents";
import { pathDefaults, type PathShape } from "../../../../shared/canvas-primitives";
import { shapePath } from "../../../../shared/shape-geometry";
import { defaultsToGraphic, machines, machineTypes } from "../../../../shared/industrial/registry";
import { widgets, widgetTypes, type WidgetType } from "../../../../shared/widgets/registry";
import { MachineThumbnail } from "./industrial/MachineNode";
import { iconCatalog, iconCategories } from "../../../../shared/icon-catalog";
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { componentLabels, type CanvasNodeType } from "./types";
import { LocalIcon } from "./LocalIcon";

type PaletteView = "grid" | "compact" | "list";
type PaletteGroup = {
  id: string;
  equipment?: "equipment" | "graphics";
  label: string;
  items: { type: CanvasNodeType; description: string; keywords?: string; icon: ReactNode }[];
};

function shapeItem(type: PathShape, description: string, keywords: string) {
  const { direction, ratio } = pathDefaults[type];
  return { type, description, keywords, icon: <svg width="24" height="20" viewBox="0 0 24 20">
    <path d={shapePath(type, 24, 20, 1.6, direction, ratio)} fill={isOpenPath(type) ? "none" : "currentColor"} fillRule="evenodd" fillOpacity=".18"
      stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
  </svg> };
}

function accentIcon(path: string) {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

const accentFamilies = ["标题与分区", "边框与标记", "氛围背景", "图标与动效"] as const;
function decorationFamily(type: CanvasNodeType) {
  if (isDashboardAccent(type)) return dashboardAccents[type].family;
  if (["screen-title", "section-title", "card-title", "datetime", "light-divider"].includes(type)) return "标题与分区";
  if (["panel-frame", "focus-corners", "pulse-marker", "icon-background"].includes(type)) return "边框与标记";
  if (["background-decoration", "card-background", "scan-grid"].includes(type)) return "氛围背景";
  return "图标与动效";
}

const industrialSections = [
  { id: "graphics", label: "工业图元" },
  { id: "equipment", label: "工业设备" },
] as const;
const equipment: PaletteGroup[] = industrialSections.flatMap(({ id }) => {
  const types = machineTypes.filter(type => defaultsToGraphic(type) === (id === "graphics"));
  return [...new Set(types.map(type => machines[type].category))].map((label, index) => ({
    id: id + "-" + index, label, equipment: id,
    items: types.filter(type => machines[type].category === label).map(type => ({
      type, description: machines[type].description, keywords: machines[type].keywords,
      icon: <MachineThumbnail type={type} />,
    })),
  }));
});

const widgetSymbols: Record<WidgetType, string> = {
  ...controlSymbols, ...visualSymbols, ...operationSymbols, ...factorySymbols, ...reliabilitySymbols,
  "scatter-plot": "M4 3v17h17M8 14h1m2-6h1m1 5h1m2-4h1m1-4h1",
  "matrix-heatmap": "M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18M6 5v2m6 4v2m6 4v2",
  "distribution-box": "M3 12h4m10 0h4M3 9v6m18-6v6M7 5h10v14H7zM11 5v14",
  histogram: "M3 20h18M4 20V13h4v7m0-7V5h4v15m0-11h4v11m0-6h4v6",
  waterfall: "M3 20V12h3v8zm4-8V6h3v6zm4-6h3v4h-3zm6 4h3v10h-3z",
  "conversion-funnel": "M2 4h20l-3 4H5zM7 12h10l-2 3H9zM11 19h2",
  "agenda-calendar": "M3 6h18v15H3zM7 3v5m10-5v5M3 11h18M8 15h2m4 2h2",
  "task-gantt": "M3 3v18M6 6h8M9 12h10M13 18h8",
  "task-board": "M3 4h18v16H3zM9 4v16m6-16v16M5 8h2m4 0h2m4 0h2M5 12h2m12 0h-2",
  "pivot-table": "M3 3h18v18H3zM3 9h18M9 3v18M12 15h6m-3-3v6",
  "tree-table": "M3 4h8v4H3zM7 8v10h5m-5-6h5m2-2h7v4h-7zm0 6h7v4h-7z",
  "fold-panels": "M3 4h18v16H3zM3 10h18M6 7h6m3 0 1 1 2-2M7 14h9m-9 3h5",
  "step-guide": "M2 12l3 3 5-6m0 3h3m1-2h4v4h-4zm5 2h3",
  "transfer-list": "M7 4H3v16h4M17 4h4v16h-4M7 9h10l-3-3m3 9H7l3 3",
  checklist: "M3 6l2 2 3-4M3 13l2 2 3-4M3 20h5m3-14h10m-10 7h10m-10 7h6",
  "seat-map": "M6 12V4h12v8M3 11h3v4h12v-4h3v7H3zM6 18v3m12-3v3",
  "keyword-filter": "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6",
  "category-tabs": "M2 20V4h8v6h12v10zM13 6h3m3 0h2",
  "date-filter": "M3 6h18v15H3zM7 3v5m10-5v5M7 15h10l-3-3m3 3-3 3",
  "number-filter": "M2 12h4m4 0h4m4 0h4M6 8h4v8H6zm8 0h4v8h-4z",
};
const widgetGroups: PaletteGroup[] = [...new Set(widgetTypes.map(type => widgets[type].category))].map(label => ({
  id: "widgets-" + widgetTypes.find(type => widgets[type].category === label), label,
  items: widgetTypes.filter(type => widgets[type].category === label).map(type => ({
    type, description: widgets[type].description, keywords: widgets[type].keywords,
    icon: <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round"><path d={widgetSymbols[type]} /></svg>,
  })),
}));

export const componentPaletteGroups: readonly PaletteGroup[] = [
  ...widgetGroups.map((group): PaletteGroup => group.label === "容器布局" ? {
    ...group,
    items: [{
      type: "plant-panel", description: "选择 SMT 面板，按需加入动画和折线图",
      keywords: "面板库 产线 回放 出库 SMT", icon: "▤",
    }, {
      type: "dashboard-embed", description: "在画布内展示其他项目、网页或设备面板",
      keywords: "网页 外部链接 看板 面板库 项目 嵌入 iframe dashboard URL",
      icon: <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
        <rect x="2.5" y="4" width="19" height="16" rx="2" /><path d="M3 8h18M6 6h.2m2.7 0h.2M9 11l-3 3 3 3m6-6 3 3-3 3m-2-6-2 6" />
      </svg>,
    }, ...group.items],
  } : group),
  ...equipment,
  { id: "model", label: "3D 场景", items: [
      { type: "scene-3d", description: "引用已搭建的独立场景", icon: "◫" },
      { type: "model-3d", description: "导入 GLB 或 GLTF", icon: "⬡" },
  ] },
  { id: "chart", label: "图表", items: [
      { type: "line-chart", description: "连续趋势数据", icon: "⌁" },
      { type: "bar-chart", description: "分类对比数据", icon: "▥" },
      { type: "area-chart", description: "趋势与累计变化", icon: "◒" },
      { type: "pie-chart", description: "分类占比构成", icon: "◔" },
      { type: "donut-chart", description: "占比与总量", icon: "◎" },
      { type: "radar-chart", description: "多维能力对比", icon: "◇" },
  ] },
  { id: "basic", label: "内容与交互", items: [
      { type: "plain-text", description: "静态与滚动文字", icon: "Aa" },
      { type: "text-link", description: "预览时打开网页", icon: "↗" },
      { type: "image", description: "绑定项目资源", icon: "▧" },
      { type: "carousel", description: "多图自动轮播", icon: "▤" },
      { type: "button", description: "预览时执行动作", icon: "▰" },
      { type: "fullscreen-toggle", description: "预览时进入或退出全屏", icon: "⛶" },
      { type: "switch", description: "开关状态切换", icon: "◉" },
      { type: "checkbox-group", description: "多项选择", icon: "☑" },
      { type: "radio-group", description: "单项选择", icon: "◉" },
      { type: "select", description: "选项选择", icon: "⌄" },
  ] },
  { id: "dashboard", label: "数据展示", items: [
      { type: "asset-detail", description: "展示当前选中设备的实时数据", icon: "⌖" },
      { type: "metric-card", description: "核心数字与摘要", icon: "#" },
      { type: "radial-gauge", description: "完成率与消耗率", icon: "◉" },
      { type: "progress-list", description: "多行进度与排行", icon: "≡" },
      { type: "status-grid", description: "设备、人员或告警", icon: "▦" },
  ] },
  { id: "business", label: "业务组件", items: [
      { type: "ranking-list", description: "业务排行与趋势", icon: "№" },
      { type: "alarm-list", description: "故障与失联事件", icon: "!" },
      { type: "data-table", description: "结构化业务明细", icon: "▦" },
      { type: "event-timeline", description: "流程与操作记录", icon: "◷" },
  ] },
  { id: "flow", label: "连线与流程", items: [
      { type: "process-pipe", description: "连接设备、编辑路径与流向", icon: "↳" },
      ...Object.entries(flowPaths).map(([key,spec]) => shapeItem(key as PathShape, spec.description,"连接 符号 流程")),
  ] },
  { id: "shape", label: "基础图形", items: [
      ...Object.entries(geometry).map(([key,spec]) => shapeItem(key as PathShape, spec.description,"几何 图形")),
      { type: "rectangle", description: "可配置填充和圆角", icon: (<i className="palette-shape-icon is-rectangle" />) },
      { type: "circle", description: "固定比例缩放", icon: (<i className="palette-shape-icon is-circle" />) },
      shapeItem("ellipse", "自由拉伸宽高和空心轮廓", "椭圆形 流程 起止 ellipse"),
      shapeItem("triangle", "四向指示和区域标注", "三角 标记 triangle"),
      shapeItem("diamond", "流程判断与条件分支", "菱形 决策 diamond"),
      shapeItem("hexagon", "可调削角和横纵方向", "蜂窝 六角形 hexagon"),
      shapeItem("trapezoid", "可调整顶边比例和朝向", "梯形 分层 漏斗 trapezoid"),
      shapeItem("block-arrow", "四向切换和箭杆粗细调节", "箭头 方向 指引 流程 arrow"),
  ] },
  { id: "decoration", label: "界面点缀", items: [
      { type: "card-title", description: "图标与可配置文字样式", icon: <LocalIcon name="wrench" /> },
      { type: "vector-icon", description: `${iconCategories.length} 个分类 · ${iconCatalog.length} 个图标`, icon: <LocalIcon name="factory" /> },
      { type: "screen-title", description: "主标题与英文副标题", icon: "T" },
      { type: "background-decoration", description: "网格与科技光环", icon: "◇" },
      ...dashboardAccentTypes.map(type => {
        const { family, description, glyph } = dashboardAccents[type];
        return { type, description, keywords: family, icon: accentIcon(glyph) };
      }),
      { type: "light-divider", description: "对称光轨划分上下区域", icon: accentIcon("M1 12h7m8 0h7m-11-3 3 3-3 3-3-3z") },
      { type: "focus-corners", description: "透明四角框标记重点区域", icon: accentIcon("M3 9V5l2-2h4m6 0h4l2 2v4m0 6v4l-2 2h-4m-6 0H5l-2-2v-4M9 12h6m-3-3v6") },
      { type: "pulse-marker", description: "扩散光圈定位关键位置", icon: accentIcon("M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 12v.1") },
      { type: "wave-bars", description: "装饰波形，无需音频输入", icon: accentIcon("M3 10v4m3-7v10m3-14v18m3-13v8m3-11v14m3-11v8m3-6v4") },
      { type: "radar-sweep", description: "旋转扫描与目标脉冲", icon: "◉" },
      { type: "data-stream", description: "多轨高速数据流光", icon: "≋" },
      { type: "circuit-pulse", description: "工业电路与节点传导", icon: "⌁" },
      { type: "energy-core", description: "旋转能量环与核心呼吸", icon: "◎" },
      { type: "industrial-flow", description: "机械导轨与推进箭头", icon: "»" },
      { type: "scan-grid", description: "透视网格与往复扫描", icon: "▦" },
      { type: "datetime", description: "实时日期与时钟", icon: "◷" },
      { type: "section-title", description: "看板区块标题", icon: "▰" },
      { type: "card-background", description: "轻量面板底框", icon: "▣" },
      { type: "panel-frame", description: "标题与科技边框", icon: "⌗" },
      { type: "icon-background", description: "固定比例图标底座", icon: "◆" },
  ] },
];

const views = [
  { id: "grid", label: "双列", title: "双列卡片" },
  { id: "compact", label: "紧凑", title: "三列紧凑" },
  { id: "list", label: "列表", title: "详细列表" },
] as const;

export function ComponentPalette({ editable, onDragStart }: {
  editable: boolean;
  onDragStart: (event: DragEvent<HTMLButtonElement>, type: CanvasNodeType) => void;
}) {
  const [view, setView] = useState<PaletteView>("grid");
  const [category, setCategory] = useState("all");
  const [subgroup, setSubgroup] = useState("");
  const [query, setQuery] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const search = query.trim().toLocaleLowerCase();
  const processes = equipment.filter(group => group.equipment === category);
  const filteredGroups = componentPaletteGroups
    .filter(group => category === "all" || group.id === category || (group.equipment === category && (!subgroup || group.id === subgroup)))
    .map((group) => ({ ...group, items: group.items.filter((item) =>
      (category !== "decoration" || !subgroup || decorationFamily(item.type) === subgroup) &&
      search.split(/\s+/).every(word =>
        `${group.label} ${componentLabels[item.type]} ${item.description} ${item.keywords ?? ""} ${item.type}`.toLocaleLowerCase().includes(word)),
    ) }))
    .filter((group) => group.items.length > 0);
  const count = filteredGroups.reduce((total, group) => total + group.items.length, 0);
  const resetScroll = () => { if (scrollRef.current) scrollRef.current.scrollTop = 0; };

  return (
    <aside className={`component-palette palette-view-${view}`} aria-label="组件库">
      <div className="palette-controls">
        <div className="component-palette-heading"><span className="eyebrow">Components</span><h2>组件库</h2><p>拖到画布中创建组件</p></div>
        <div className="palette-view-switch" role="group" aria-label="组件展示方式">
          {views.map((option) => <button key={option.id} type="button" title={option.title} aria-label={option.title} aria-pressed={view === option.id} onClick={() => { setView(option.id); resetScroll(); }}>{option.label}</button>)}
        </div>
        <input className="palette-search" type="search" aria-label="搜索组件" placeholder="搜索组件名称或用途" value={query} onChange={(event) => { setQuery(event.target.value); resetScroll(); }} />
        <div className="palette-categories" role="group" aria-label="组件分类">
          {[{ id: "all", label: "全部" }, ...industrialSections, ...componentPaletteGroups.filter(group => !group.equipment)].map((group) => <button key={group.id} type="button" aria-pressed={category === group.id} onClick={() => { setCategory(group.id); setSubgroup(""); resetScroll(); }}>{group.label}</button>)}
        </div>
        <div className="machine-filter">
          <p className="palette-result-count" role="status">{count} 个组件</p>
          {category === "decoration" && <Select aria-label="筛选点缀用途" value={subgroup}
            onValueChange={value => { setSubgroup(value); resetScroll(); }}>
            <option value="">全部点缀</option>
            {accentFamilies.map(label => <option key={label}>{label}</option>)}
          </Select>}
          {processes.length > 0 && <Select aria-label="筛选工序" value={subgroup}
            onValueChange={value => { setSubgroup(value); resetScroll(); }}>
            <option value="">全部工序</option>
            {processes.map(group => <option key={group.id} value={group.id}>{group.label}</option>)}
          </Select>}
        </div>
      </div>
      <div className="palette-scroll" ref={scrollRef}>
        {filteredGroups.map((group) => <section key={group.id} aria-labelledby={`palette-${group.id}-title`} className={`palette-group is-${group.id}${group.equipment ? " is-equipment" : ""}`}>
          <h3 className="palette-group-title" id={`palette-${group.id}-title`}><span>{group.label}</span><em>{group.items.length}</em></h3>
          <div className="palette-items">
            {group.items.map((item) => <button key={item.type} aria-label={`${componentLabels[item.type]}，${item.description}`} className={`palette-item palette-${item.type}`} disabled={!editable} draggable={editable} onDragStart={(event) => onDragStart(event, item.type)} title={`${componentLabels[item.type]} · ${item.description}`} type="button">
              <span className="palette-icon" aria-hidden="true">{item.icon}</span>
              <span><strong>{componentLabels[item.type]}</strong><small>{item.description}</small></span>
              <span className="palette-drag-mark" aria-hidden="true">⋮⋮</span>
            </button>)}
          </div>
        </section>)}
        {count === 0 ? <div className="palette-empty"><p>没有找到匹配的组件</p><button type="button" onClick={() => { setQuery(""); setCategory("all"); setSubgroup(""); resetScroll(); }}>清除筛选</button></div> : null}
      </div>
    </aside>
  );
}
