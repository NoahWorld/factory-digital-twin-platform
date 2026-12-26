import { numericColumn, type FilterType, type WidgetType, widgets } from "./registry";
import type { WidgetProps } from "./spec";

export type FilterValue = { first: string; last: string };
export type ActiveFilter = FilterValue & { type: FilterType; column: number };
export const blankFilter: FilterValue = {first: "", last: ""};

export function matchingColumns(type: FilterType, column: number, target: WidgetType): number[] {
  const { columns, orderedDates } = widgets[target];
  if (!column && type === "date-filter" && orderedDates) return orderedDates;
  const matches = columns.flatMap((c,i) => {
    if (column && column !== i+1) return [];
    if (type === "date-filter") return c.kind === "date" ? [i] : [];
    if (type === "number-filter") return numericColumn(c) ? [i] : [];
    if (type === "category-tabs" && !column && c.kind !== "text" && c.kind !== "path") return [];
    return [i];
  });
  if (type === "keyword-filter") return matches;
  if (type === "category-tabs" && !column) {
    const preferred = matches.find(i=>["分组","阶段","分类","状态"].includes(columns[i].label));
    if (preferred !== undefined) return [preferred];
  }
  return matches.slice(0,1);
}

export function invalidRange(type: FilterType, {first,last}: FilterValue) {
  if (type === "number-filter") return !!(first && last && Number(first) > Number(last));
  return type === "date-filter" && !!first && !!last && first > last;
}

export function filterRows(target: WidgetType, rows: WidgetProps["rows"], active: ActiveFilter[]) {
  return active.reduce((result,f) => {
    const [a,b] = matchingColumns(f.type, f.column, target);
    if (a === undefined || (!f.first && !f.last) || invalidRange(f.type, f)) return result;
    if (f.type === "keyword-filter") {
      const word = f.first.trim().toLowerCase();
      return result.filter(row => (f.column ? [row[a]] : row).some(cell => cell.toLowerCase().includes(word)));
    }
    if (f.type === "category-tabs") return result.filter(row => row[a] === f.first);
    if (f.type === "date-filter") return result.filter(row =>
      (!f.first || row[b ?? a] >= f.first) && (!f.last || row[a] <= f.last));
    return result.filter(row => (!f.first || Number(row[a]) >= Number(f.first)) && (!f.last || Number(row[a]) <= Number(f.last)));
  }, rows);
}
