import { memo, type ReactNode } from "react";
import { functionFieldSuffix, functionComponent } from "./component-function-runtime";

type Props = {
  value: ReturnType<typeof functionComponent>;
  onInsert: (path: string) => void;
};

// Keep the JSON readable and copyable. Paths follow the data, not the displayed text
// (two rows with the same value can refer to different array elements).
export const ComponentObjectFields = memo(function ComponentObjectFields({ value, onInsert }: Props) {
  const rows: ReactNode[] = [];
  function visit(item: unknown, path: string, depth: number, comma = "", field?: string, index?: number) {
    const indent = "  ".repeat(depth);
    const array = Array.isArray(item);
    const container = item != null && typeof item === "object";
    const entries = container ? Object.entries(item).filter(([, child]) => child !== undefined) : [];
    const open = array ? "[" : "{";
    const close = array ? "]" : "}";
    const readOnly = path === "component.id" || path === "component.type";
    const line = <>
      {indent}{field !== undefined && <><span className="fn-property">{JSON.stringify(field)}</span>{": "}</>}
      {container ? open + (entries.length ? "" : close) :
        <span className={typeof item === "string" ? "fn-string" : "fn-literal"}>{JSON.stringify(item)}</span>}
      {!entries.length && comma}
    </>;
    rows.push(depth === 0 ? <span key={path}>{line}</span> :
      <button key={path} type="button" className="function-object-field" data-path={path}
        data-note={readOnly ? "只读" : index !== undefined ? "[" + index + "]" : undefined}
        title={"插入 " + path + (readOnly ? "（只读）" : "")} aria-label={"插入 " + path}
        onClick={() => onInsert(path)}>{line}</button>);
    if (!entries.length) return;
    entries.forEach(([key, child], i) => {
      const suffix = array ? "[" + key + "]" : functionFieldSuffix(key);
      visit(child, path + suffix, depth + 1, i < entries.length - 1 ? "," : "",
        array ? undefined : key, array ? i : undefined);
    });
    rows.push(<span key={path + ":close"}>{indent}{close}{comma}</span>);
  }
  visit(value, "component", 0);
  return <>{rows}</>;
});
