import { factory } from "./factory";
import { reliability } from "./reliability";
import { controls } from "./controls";
import { visuals } from "./visuals";
import { operations } from "./operations";
import { analysis } from "./analysis";
import { interaction } from "./interaction";
import { workspace } from "./workspace";
import type { WidgetColumn, WidgetProps, WidgetSpec } from "./spec";

const filter = (label: string, description: string, keywords: string, width: number): WidgetSpec => ({
  label, description, keywords, category: "联动筛选", width, height: 112, sample: [], columns: [], maxRows: 0,
});
const filters = {
  "keyword-filter": filter("关键词筛选", "输入文字搜索同组组件的数据行", "搜索 输入框 search", 340),
  "category-tabs": filter("分类标签页", "从同组数据提取分类，点击联动筛选", "标签切换 tab 分段选择", 480),
  "date-filter": filter("日期范围", "筛选日期，排期与所选区间相交即可", "时间段 日历 日程 date", 430),
  "number-filter": filter("数值区间", "按数值上下界筛选同组数据", "范围 最小值 最大值 range", 360),
};
const definitions = { ...analysis, ...workspace, ...interaction, ...filters, ...visuals, ...controls, ...operations, ...factory, ...reliability };
export type WidgetType = keyof typeof definitions;
export type FilterType = keyof typeof filters;
export const widgets: Readonly<Record<WidgetType, WidgetSpec>> = definitions;
export const widgetTypes = Object.keys(widgets) as WidgetType[];
export const isWidgetType = (v: unknown): v is WidgetType => typeof v === "string" && Object.hasOwn(widgets, v);
export const isFilterType = (v: unknown): v is FilterType => typeof v === "string" && Object.hasOwn(filters, v);
export function mapWidgets<T>(fn: (spec: WidgetSpec, type: WidgetType) => T) {
  return Object.fromEntries(widgetTypes.map(type => [type, fn(widgets[type], type)])) as Record<WidgetType, T>;
}

export const widgetLabels = mapWidgets(s => s.label);
export const widgetSizes = mapWidgets(({width, height}) => ({ width, height }));
export const widgetMinimumSizes = mapWidgets((_, type) => isFilterType(type)
  ? { width: type === "date-filter" ? 358 : 264, height: 100 }
  : { width: 336, height: 226 });

export function createWidgetProps(type: WidgetType): WidgetProps {
  const spec = widgets[type];
  return { title: spec.label, accentColor: "#48bffc", rows: spec.sample.map(r => [...r]), group: "默认分组", column: 0 };
}

export const numericColumn = (c: WidgetColumn) => ["positive", "number", "natural", "percent"].includes(c.kind);
const clean = (s: unknown, max: number): s is string => typeof s === "string" &&
  s === s.trim() && !!s && !/[\u0000-\u001f\u007f-\u009f]/.test(s) && Array.from(s).length <= max;
function cellError(s: unknown, c: WidgetColumn): string | undefined {
  const max = c.kind === "long" ? 400 : 60;
  if (!clean(s,max)) return "须为 1–" + max + " 个字符，不能有首尾空格或换行";
  if (c.options && !c.options.includes(s)) return "请选择可用选项";
  if (c.kind === "date") {
    if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)) ||
      new Date(s).toISOString().slice(0,10) !== s) return "请使用正确日期 YYYY-MM-DD";
  } else if (c.kind === "path") {
    const parts = s.split("/");
    if (parts.length > 6 || parts.some(p => p.trim() !== p || !p)) return "请用 / 分隔 1–6 级名称";
  } else if (numericColumn(c)) {
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s) || Math.abs(Number(s)) > 1e8) return "须为绝对值不超过一亿的十进制数";
    if (c.kind === "percent" && (Number(s)<0 || Number(s)>100)) return "须在 0–100 之间";
    if (c.kind !== "number" && Number(s)<0) return "不能为负数";
    if (c.kind === "natural" && !Number.isInteger(Number(s))) return "须为非负整数";
  }
}
type Validation = {ok: true; value: WidgetProps} | {ok: false; message: string};
const fail = (message: string): Validation => ({ok:false,message});
export function parseWidgetProps(type: WidgetType, props: Record<string, unknown>): Validation {
  const { title, rows, column, group, accentColor } = props;
  if (Object.keys(props).some(k => !["title","accentColor","rows","group","column"].includes(k))) return fail("含有未知属性");
  if (!clean(title, 48)) return fail("标题须为 1–48 个字符且无首尾空格");
  if (group !== "" && !clean(group, 32)) return fail("分组名最多 32 个字符且无首尾空格");
  if (typeof accentColor !== "string" || !/^#[\da-f]{6}$/i.test(accentColor)) return fail("请选择有效的主题色");
  if (typeof column !== "number" || !Number.isInteger(column) || column<0 || column>(isFilterType(type) ? 8 : 0))
    return fail("筛选列无效");
  const { columns, orderedDates, uniqueBy, maxRows = 100 } = widgets[type];
  if (!Array.isArray(rows) || rows.length > maxRows || (columns.length && !rows.length))
    return fail(maxRows ? "数据须为 1–" + maxRows + " 行" : "筛选器不能存储数据行");
  const seen = new Set<string>();
  for (const [i,row] of rows.entries()) {
    const at = "第 " + (i+1) + " 行";
    if (!Array.isArray(row) || row.length !== columns.length) return fail(at + "需要 " + columns.length + " 列");
    for (const [j,c] of columns.entries()) {
      const error = cellError(row[j], c);
      if (error) return fail(at + "的「" + c.label + "」" + error);
    }
    if (orderedDates && row[orderedDates[0]] > row[orderedDates[1]]) return fail(at + "的结束日期不能早于开始日期");
    if (uniqueBy) {
      const id = JSON.stringify(uniqueBy.map(j=>numericColumn(columns[j]) ? Number(row[j]) : row[j]));
      if (seen.has(id)) return fail(at + "的" + uniqueBy.map(j=>columns[j].label).join("、") + "重复");
      seen.add(id);
    }
  }
  if (new TextEncoder().encode(JSON.stringify(props)).length>16384) return fail("组件数据超过 16 KiB，请减少行数或缩短文本");
  return {ok:true,value:{title,accentColor,rows,group,column}};
}
