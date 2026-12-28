import { isChartNodeType, parseChartProps, parseDashboardProps, type CanvasNode } from "../canvas/types";
import type { DatasetResult } from "./client";

export type DatasetBinding = { id: string; category?: string; value?: string };
export type DatasetDisplay = { sample?: DatasetResult; node?: CanvasNode; message?: string; note?: string };

export function datasetBinding(node: CanvasNode): DatasetBinding | undefined {
  const ref = node.dataBindingRefs?.find(item => item.startsWith("dataset:"));
  if (!ref) return;
  const [, id, category, value] = ref.split(":");
  return { id, category, value };
}

export function usageByDataset(nodes: CanvasNode[]) {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    const binding = datasetBinding(node);
    if (binding) counts.set(binding.id, (counts.get(binding.id) ?? 0) + 1);
  }
  return counts;
}

const cellText = (value: DatasetResult["rows"][number][number]) =>
  value === null ? "—" : typeof value === "boolean" ? value ? "是" : "否" : String(value);

// Always project onto a separate object. Drag/resize, undo and PATCH must see only the original node.
export function projectDataset(node: CanvasNode, binding: DatasetBinding, result: DatasetResult): DatasetDisplay {
  const { fields, rows, totalRows } = result;
  if (!rows.length) return { message: "数据集暂无记录" };
  const limit = node.type === "data-table" ? 20 : 32;
  const note = totalRows > limit ? `共 ${totalRows} 行 · 显示前 ${limit} 行` : undefined;
  if (node.type === "data-table") {
    if (fields.length < 2) return { message: "业务表格至少需要两列" };
    const props = {
      ...node.props,
      columns: fields.map(field => field.label),
      rows: rows.slice(0, limit).map(row => row.map(cellText)),
      highlightColumn: -1,
      sample: false,
    };
    if (!parseDashboardProps(node.type, props).ok) return { message: "表格数据超出显示范围，请检查列名及单元格长度" };
    return { node: { ...node, props }, note };
  }
  if (!isChartNodeType(node.type)) return { message: "该组件不支持数据集" };
  const x = fields.findIndex(field => field.key === binding.category);
  const y = fields.findIndex(field => field.key === binding.value && field.type === "number");
  if (x < 0 || y < 0) return { message: "数据集字段已变更，请重新绑定" };
  const size = node.type === "radar-chart" ? 3 : 2;
  if (rows.length < size) return { message: `绘图至少需要 ${size} 条记录` };
  if (rows.some(row => row[x] === null || row[y] === null)) return { message: "分类或数值列存在空值，请检查数据源" };
  const categories = rows.map(row => cellText(row[x]));
  if (categories.some(name => !name.trim() || name.length > 80)) return { message: "分类名称应为 1 至 80 个字符" };
  const props = { ...node.props, categories, values: rows.map(row => row[y]) };
  const parsed = parseChartProps(node.type, props);
  if (!parsed.ok) return { message: parsed.message };
  return { node: { ...node, props }, note };
}
