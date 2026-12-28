import { Select } from "../components/Select";
import type { CanvasNode } from "../canvas/types";
import type { Dataset } from "./client";
import { datasetBinding } from "./projection";

export type DatasetCatalog = {
  items: Dataset[];
  loading: boolean;
  error: string | null;
  open: () => void;
  reload: () => void;
};

function incompatible(item: Dataset, table: boolean) {
  if (item.fields.length < 2) return "至少两列";
  if (!table && !item.fields.some(field => field.type === "number")) return "缺少数值列";
  return "";
}

export function DatasetInspector({ catalog, node, editable, onChange }: {
  catalog: DatasetCatalog;
  node: CanvasNode;
  editable: boolean;
  onChange: (node: CanvasNode) => void;
}) {
  const binding = datasetBinding(node);
  const item = catalog.items.find(d => d.id === binding?.id);
  const table = node.type === "data-table";
  const other = node.iotBinding || node.stateBinding || node.dataBindingRefs.some(ref => !ref.startsWith("dataset:"));
  const assign = (ref?: string) => onChange({ ...node, dataBindingRefs: ref ? [ref] : [] });
  const choose = (id: string) => {
    if (!id) return assign();
    const next = catalog.items.find(d => d.id === id);
    if (!next || incompatible(next, table)) return;
    const ref = "dataset:" + next.id;
    if (table) return assign(ref);
    const value = next.fields.find(f => f.type === "number")!;
    const category = next.fields.find(f => f.type === "string") ?? next.fields.find(f => f.key !== value.key)!;
    assign([ref, category.key, value.key].join(":"));
  };
  return (
    <section className="inspector-section dataset-binding">
      <div className="inspector-section-title"><strong>数据配置</strong>
        <button type="button" className="secondary-button compact-button" disabled={!editable} onClick={catalog.open}>管理数据集</button>
      </div>
      {catalog.error ? <div role="alert" className="inspector-validation-error">{catalog.error}
        <button type="button" className="secondary-button compact-button" onClick={catalog.reload}>重新加载</button>
      </div> : other ? <p className="inspector-help">请先解除现有的数据绑定。</p> :
        <label><span>数据来源</span>
          <Select aria-label="组件数据来源" value={binding?.id ?? ""} disabled={!editable || catalog.loading} onValueChange={choose}>
            <option value="">{catalog.loading ? "正在读取…" : "静态数据"}</option>
            {binding && !item && <option value={binding.id} disabled>{catalog.loading ? "正在读取…" : "数据集不可用"}</option>}
            {catalog.items.map(d => {
              const reason = incompatible(d, table);
              return <option key={d.id} disabled={!!reason} value={d.id}>{d.name}{reason && " · " + reason}</option>;
            })}
          </Select>
        </label>}
      {binding && item && !table && <>
        <label><span>分类字段</span>
          <Select aria-label="分类字段" value={binding.category ?? ""} disabled={!editable} onValueChange={key => {
            const value = key === binding.value ? item.fields.find(f => f.type === "number" && f.key !== key)?.key : binding.value;
            if (value) assign(["dataset", item.id, key, value].join(":"));
          }}>
            {item.fields.map(f => <option value={f.key} key={f.key}
              disabled={f.key === binding.value && !item.fields.some(v => v.type === "number" && v.key !== f.key)}>{f.label}</option>)}
          </Select>
        </label>
        <label><span>数值字段</span>
          <Select aria-label="数值字段" value={binding.value ?? ""} disabled={!editable}
            onValueChange={key => assign(["dataset", item.id, key === binding.category ? binding.value : binding.category, key].join(":"))}>
            {item.fields.filter(f => f.type === "number").map(f => <option value={f.key} key={f.key}>{f.label}</option>)}
          </Select>
        </label>
      </>}
      {binding && <p className="inspector-help">预览按数据源周期刷新，{table ? "表格显示前 20 行。" : "图表显示前 32 行。"}</p>}
    </section>
  );
}
