import { Select } from "../../components/Select";
import { useEffect, useId, useState } from "react";
import type { CanvasDocument, CanvasNode } from "../types";
import { createWidgetProps, isFilterType, isWidgetType, numericColumn, parseWidgetProps, widgets } from "../../../../../shared/widgets/registry";
import { matchingColumns } from "../../../../../shared/widgets/filters";
import type { WidgetProps } from "../../../../../shared/widgets/spec";
import { editableTable, importRows } from "./import-rows";
import "./widget-inspector.css";

type Props = {
  node: CanvasNode;
  canvasDocument?: CanvasDocument | null;
  editable: boolean;
  onNodeChange: (node: CanvasNode) => void;
  onValidationChange: (message: string | null) => void;
};

export function WidgetInspector({ node, canvasDocument, editable, onNodeChange, onValidationChange }: Props) {
  if (!isWidgetType(node.type)) throw new Error("Unexpected widget type");
  const type = node.type;
  const spec = widgets[type];
  const filter = isFilterType(type);
  const headers = spec.columns.map(c => c.label);
  const groupList = useId();
  const [draft, setDraft] = useState(node.props as WidgetProps);
  const [position, select] = useState(0);
  const [paste, setPaste] = useState("");
  const [pasteError, report] = useState("");
  const signature = JSON.stringify(node.props);
  useEffect(() => { setDraft(node.props as WidgetProps); }, [node.id, signature]);
  const parsed = parseWidgetProps(type, draft);
  const error = parsed.ok ? null : parsed.message;
  useEffect(() => {
    onValidationChange(error);
    return () => onValidationChange(null);
  }, [error, onValidationChange]);

  const neighbors = (canvasDocument?.nodes ?? []).filter(n => n.id !== node.id && isWidgetType(n.type) && n.props.group);
  const groupNames = new Set(["默认分组", ...neighbors.map(n => String(n.props.group))]);
  const targets = neighbors.flatMap(n => {
    if (draft.group !== n.props.group || !isWidgetType(n.type)) return [];
    const control = filter ? type : n.type;
    const target = filter ? n.type : type;
    if (!isFilterType(control) || isFilterType(target)) return [];
    const cols = matchingColumns(control, filter ? draft.column : Number(n.props.column), target);
    return cols.length ? [String(n.props.title) + " · " + cols.map(j => widgets[target].columns[j].label).join("、")] : [];
  });
  const { rows } = draft;
  const index = Math.max(0, Math.min(position, rows.length - 1));
  function change(patch: Partial<WidgetProps>) {
    if (!editable) return;
    const next = { ...draft, ...patch };
    setDraft(next);
    const check = parseWidgetProps(type, next);
    if (check.ok) onNodeChange({ ...node, props: check.value });
  }
  function updateCell(j: number, value: string) {
    change({ rows: rows.map((row, i) => i === index ? row.map((s,k) => k===j ? value : s) : row) });
  }
  function move(offset: number) {
    const next = [...rows];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    change({ rows: next });
    select(index + offset);
  }
  function replaceTable() {
    try {
      const incoming = importRows(paste, headers);
      const check = parseWidgetProps(type, { ...draft, rows: incoming });
      if (!check.ok) return report(check.message);
      change({ rows: incoming });
      select(0);
      report("");
      setPaste("");
    } catch (e) { report(e instanceof Error ? e.message : "表格格式错误"); }
  }
  return <aside className="component-inspector wg-editor">
    <header className="inspector-heading"><span className="eyebrow">{spec.category}</span>
      <h2>{spec.label}</h2><p>{spec.description}</p></header>
    <section className="inspector-section">
      <div className="inspector-inline-fields">
        <label><span>组件标题</span><input disabled={!editable} value={draft.title} maxLength={48}
          onChange={e => change({ title:e.target.value })} /></label>
        <label><span>主题色</span><input className="inspector-color-input" type="color" disabled={!editable}
          value={draft.accentColor} onChange={e => change({ accentColor:e.target.value })} /></label>
      </div>
      <label><span>联动分组</span><input list={groupList} disabled={!editable} maxLength={32} value={draft.group}
        placeholder="留空关闭联动" onChange={e => change({ group:e.target.value })} /></label>
      <datalist id={groupList}>{[...groupNames].map(g => <option key={g} value={g} />)}</datalist>
      {filter && <label><span>筛选列</span><Select disabled={!editable} value={draft.column}
        onValueChange={value => change({ column:Number(value) })}>
        <option value={0}>自动识别</option>
        {Array.from({length:8}, (_,i) => <option key={i} value={i+1}>第 {i+1} 列</option>)}
      </Select></label>}
      <div className="wg-help">{!draft.group ? "未开启联动" : targets.length
        ? <>{filter ? "筛选对象" : "关联筛选器"}{targets.map((s,i) => <div key={i}>{s}</div>)}</>
        : filter ? "把有对应列的数据组件设为同一组。" : "和筛选器填写相同分组名，即可在预览中联动。"}</div>
      {(filter || spec.category === "交互工具") && <small>预览中的选择只在当前会话生效，原始数据保持不变。</small>}
    </section>
    {error && <div role="alert" className="inspector-inline-error">{error}
      <button type="button" disabled={!editable} onClick={() => { setDraft(node.props as WidgetProps); select(0); }}>撤销无效输入</button>
    </div>}
    {!filter && <section className="inspector-section">
      <div className="inspector-section-title"><strong>数据行</strong><span>{rows.length} / {spec.maxRows ?? 100}</span></div>
      <div className="wg-nav">
        <button type="button" aria-label="上一行" disabled={!index} onClick={()=>select(index-1)}>‹</button>
        <Select aria-label="选择数据行" value={index} onValueChange={value=>select(Number(value))}>
          {rows.map((row,i) => <option key={i} value={i}>{i+1} · {row.slice(0,2).join(" / ")}</option>)}
        </Select>
        <button type="button" aria-label="下一行" disabled={index===rows.length-1} onClick={()=>select(index+1)}>›</button>
      </div>
      {spec.columns.map((col,j) => {
        const props = { value:rows[index][j], disabled:!editable, "aria-label":col.label,
          onChange:(e: {target:{value:string}})=>updateCell(j,e.target.value) };
        return <label key={j}><span>{col.label}</span>{col.options ?
          <Select aria-label={col.label} disabled={!editable} value={props.value} onValueChange={value=>updateCell(j,value)}>{col.options.map(v => <option key={v}>{v}</option>)}</Select>
          : col.kind==="long" ? <textarea rows={4} {...props} /> :
          <input type={col.kind==="date" ? "date" : "text"} inputMode={numericColumn(col) ? "decimal" : undefined} {...props} />}</label>;
      })}
      <div className="wg-actions">
        <button type="button" disabled={!editable || rows.length >= (spec.maxRows ?? 100)} onClick={() => {
          change({rows:[...rows, spec.columns.map(c => c.options?.[0] ?? (numericColumn(c) ? "0" : ""))]});
          select(rows.length);
        }}>新增行</button>
        <button type="button" disabled={!editable || !index} onClick={()=>move(-1)}>上移</button>
        <button type="button" disabled={!editable || index===rows.length-1} onClick={()=>move(1)}>下移</button>
        <button type="button" disabled={!editable || rows.length===1} onClick={()=>{
          change({rows:rows.filter((_,i)=>i!==index)}); select(Math.min(index,rows.length-2));
        }}>删除行</button>
      </div>
      <details className="wg-batch">
        <summary>批量粘贴数据</summary>
        <p>从 Excel 复制或粘贴 CSV，也可以载入现有数据直接编辑。表头可选。应用后替换全部行。</p>
        <strong>{headers.join(" · ")}</strong>
        <div className="wg-actions">
          <button type="button" disabled={!editable || !!paste || !!error} onClick={()=>{
            setPaste(editableTable(headers, rows)); report("");
          }}>载入现有数据</button>
          <button type="button" disabled={!editable || !paste} onClick={()=>{setPaste(""); report("");}}>清空输入</button>
        </div>
        <textarea aria-label="粘贴数据" rows={6} disabled={!editable} value={paste} maxLength={65537}
          placeholder={spec.sample.slice(0,2).map(r=>r.join("\t")).join("\n")}
          onChange={e=>{setPaste(e.target.value); report("");}}/>
        {pasteError && <div role="alert" className="inspector-inline-error">{pasteError}</div>}
        <div className="wg-actions">
          <button type="button" disabled={!editable || !paste} onClick={replaceTable}>应用数据</button>
          <button type="button" disabled={!editable} onClick={()=>{
            change({rows:createWidgetProps(type).rows}); select(0); report(""); setPaste("");
          }}>恢复样例</button>
        </div>
      </details>
    </section>}
  </aside>;
}
