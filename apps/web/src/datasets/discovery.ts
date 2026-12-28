import type { DataSourceProbe } from "../data-sources";
import type { DatasetField } from "./client";

// Keep quoted properties such as ["unit[0]"] intact. Match the same path grammar as SourceClient.
const segment = /\.([A-Za-z_][A-Za-z0-9_-]*)|\[(\d+)\]|\["([^"\\]+)"\]|\['([^'\\]+)'\]/g;
export function validPath(path: string) {
  return path.startsWith("$") && path.length <= 240 && path.slice(1).replace(segment, "") === "";
}

type Candidate = { path: string; label: string; type: DataSourceProbe["fields"][number]["valueType"] };
export type DetectedArray = { path: string; columns: Candidate[] };

/** Derive suggestions from scalar probe paths. Never copy upstream samples into a dataset definition. */
export function discoverArrays(fields: DataSourceProbe["fields"]): DetectedArray[] {
  const arrays = new Map<string, Map<string, Candidate>>();
  for (const { path, valueType } of fields) {
    if (!validPath(path)) continue;
    const parts = Array.from(path.matchAll(segment), ([token, name, index, double, single]) => {
      const key = name ?? double ?? single;
      return { key, index, token: key && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(key) ? "." + key : token };
    });
    const join = (start: number, end?: number) => "$" + parts.slice(start, end).map(p => p.token).join("");
    // For nested arrays suggest one concrete child path, not a path per sampled row.
    for (let i = 0; i < parts.length; i++) {
      const { index } = parts[i];
      if (index == null) continue;
      const root = join(0, i);
      const relative = join(i + 1);
      const columns = arrays.get(root) ?? new Map<string, Candidate>();
      const prior = columns.get(relative);
      if (!prior || prior.type === "null") {
        columns.set(relative, { path: relative, type: valueType, label: parts.at(-1)?.key ?? (relative === "$" ? "值" : relative.slice(1)) });
      }
      arrays.set(root, columns);
      if (index !== "0") break;
    }
  }
  return Array.from(arrays, ([path, columns]) => ({ path, columns: [...columns.values()] }));
}

export function nextFieldKey(used: DatasetField[]) {
  let n = 1;
  while (used.some(field => field.key === "f" + n)) n++;
  return "f" + n;
}

export function inferFields(array: DetectedArray, existing: DatasetField[] = []): DatasetField[] {
  const fields: DatasetField[] = [];
  for (const column of array.columns.slice(0, 8)) {
    const match = existing.find(field => field.path === column.path);
    const base = column.label.trim().slice(0, 32) || "字段";
    let label = base;
    let serial = 1;
    while (fields.some(field => field.label === label)) label = base.slice(0, 30) + "_" + (++serial);
    fields.push({
      key: match?.key ?? nextFieldKey([...existing, ...fields]),
      label,
      path: column.path,
      type: column.type === "null" ? "string" : column.type,
    });
  }
  return fields;
}
