import { useMemo, useRef, useState } from "react";
import { Select } from "../components/Select";
import {
  engineeringConfigurationError, engineeringIssues, engineeringUnitLabels,
  type EngineeringJob, type EngineeringLayerDraft, type EngineeringRole, type EngineeringUnits,
} from "./engineering-import";
import { applyLayerChanges, availableTemplates, planDimensions, planLayerChanges, recommendLayers, templateLayers } from "./engineering-layers";
import "./engineering-layers.css";

type Props = {
  job: EngineeringJob;
  jobs: EngineeringJob[];
  layers: EngineeringLayerDraft[];
  units: string;
  disabled: boolean;
  onChange: (layers: EngineeringLayerDraft[], units: string) => void;
};

const roles = { floor: "地坪", wall: "墙体", column: "柱子", equipment: "设备简化体", ignore: "忽略此层" };
const roleOptions = Object.entries(roles).map(([key, label]) => <option key={key} value={key}>{label}</option>);
const pageSize = 20;

function LayerBatch({ layers, disabled, edited, onApply }: {
  layers: EngineeringLayerDraft[];
  disabled: boolean;
  edited: Set<string>;
  onApply: (layers: EngineeringLayerDraft[]) => void;
}) {
  const [role, setRole] = useState<EngineeringRole>("wall");
  const [height, setHeight] = useState("");
  const [base, setBase] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const error = engineeringConfigurationError("dxf", "m", [{ name: roles[role], role, height: height || "1", base: base || "0" }]);
  const changes = planDimensions(layers, role, height, base, overwrite ? new Set() : edited);
  return <details className="layer-batch">
    <summary>批量设置</summary>
    <div className="layer-batch-fields">
      <label>用途<Select aria-label="批量设置用途" value={role} onValueChange={value => setRole(value as EngineeringRole)} disabled={disabled}>
        {roleOptions.filter(option => option.key !== "ignore")}
      </Select></label>
      <label>高度 / 厚度（米）<input type="number" min="0" max="1000" step="any" value={height} disabled={disabled} placeholder="不变" onChange={event => setHeight(event.target.value)} /></label>
      <label>基准标高（米）<input type="number" min="-10000" max="10000" step="any" value={base} disabled={disabled} placeholder="不变" onChange={event => setBase(event.target.value)} /></label>
      <button type="button" className="secondary-button" disabled={disabled || !!error || !changes.size} onClick={() => {
        onApply(applyLayerChanges(layers, changes));
        setOverwrite(false);
        setHeight("");
        setBase("");
      }}>应用到 {changes.size} 层</button>
    </div>
    <label className="engineering-import-check"><input type="checkbox" checked={overwrite} disabled={disabled} onChange={event => setOverwrite(event.target.checked)} />覆盖已编辑数值（作用于所有页的同用途图层）</label>
    {error ? <p className="engineering-import-hint">{error}</p> : null}
  </details>;
}

export function EngineeringLayerEditor({ job, jobs, layers, units, disabled, onChange }: Props) {
  const [templateId, setTemplateId] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "missing" | "issues">("all");
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState("");
  const [edited, setEdited] = useState(() => new Set<string>());
  const [editedValues, setEditedValues] = useState(() => new Set(job.options?.layers.map(layer => layer.name)));
  const table = useRef<HTMLDivElement>(null);
  const declared = job.inspection?.units;
  const conflict = !!(declared && Object.hasOwn(engineeringUnitLabels, declared) && units && units !== declared);
  const templates = useMemo(() => availableTemplates(jobs, job), [jobs, job]);
  const template = templates.find(item => item.id === templateId);
  const candidates = useMemo(() => template ? templateLayers(template) : recommendLayers(job.inspection?.layers ?? []), [template, job.inspection]);
  const changes = useMemo(() => planLayerChanges(layers, candidates, edited), [layers, candidates, edited]);
  const issues = useMemo(() => new Set(engineeringIssues(job.error?.details).flatMap(issue => issue.layer ? [issue.layer] : [])), [job.error]);
  const rows = useMemo(() => layers.map((layer, index) => ({
    layer, index, issue: issues.has(layer.name),
    missing: layer.role !== "ignore" && (!layer.role || !!engineeringConfigurationError("dxf", "m", [layer])),
  })), [layers, issues]);
  const missingCount = rows.filter(row => row.missing).length;
  const issueCount = rows.filter(row => row.issue).length;
  const search = query.trim().toLowerCase();
  const visible = rows.filter(({ layer, missing, issue }) =>
    (filter === "all" || (filter === "issues" ? issue : missing || editing === layer.name))
    && (!search || layer.name.toLowerCase().includes(search)));
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const current = Math.min(pages - 1, page);

  function edit(index: number, patch: Partial<EngineeringLayerDraft>) {
    const next = layers.slice();
    const { name } = next[index];
    next[index] = { ...next[index], ...patch };
    if (!edited.has(name)) setEdited(new Set(edited).add(name));
    if (!("role" in patch) && !editedValues.has(name)) setEditedValues(new Set(editedValues).add(name));
    onChange(next, units);
  }
  function goTo(index: number) {
    setPage(index);
    setEditing("");
    table.current?.scrollTo(0, 0);
  }
  function toggle(next: "missing" | "issues") {
    setFilter(filter === next ? "all" : next);
    setQuery("");
    goTo(0);
  }
  return <section aria-label="DXF 图层配置" className="engineering-layers">
    <div className="layer-controls">
      <label>图纸坐标单位
        <Select aria-label="图纸坐标单位" value={units} disabled={disabled} aria-invalid={conflict} onValueChange={value => onChange(layers, value)}>
          <option value="">请选择单位</option>
          {Object.entries(engineeringUnitLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
      </label>
      <label>图层用途
        <Select aria-label="图层配置来源" value={templateId} disabled={disabled || !templates.length} onValueChange={setTemplateId}>
          <option value="">按名称和图元推荐</option>
          {templates.map(item => <option key={item.id} value={item.id}>{item.name} · {item.fileName}</option>)}
        </Select>
      </label>
      <button className="secondary-button" type="button" disabled={disabled || !changes.size || (!!templateId && !template)}
        onClick={() => onChange(applyLayerChanges(layers, changes), units)}>{template ? "套用同名层" : "应用建议"}（{changes.size}）</button>
    </div>
    {conflict ? <p role="alert" className="engineering-import-hint">文件声明的坐标单位为{engineeringUnitLabels[declared as EngineeringUnits]}，请改为一致的单位。</p> : null}
    <p>{template ? "仅套用同名且未编辑图层的用途和尺寸。" : "建议只填未编辑图层的用途，请核对后再生成。"}设备按轮廓简化，已有三维网格保持原形。</p>
    <LayerBatch layers={layers} disabled={disabled} edited={editedValues} onApply={next => onChange(next, units)} />
    <div className="layer-filters">
      <input type="search" aria-label="搜索图层" placeholder="搜索图层" maxLength={255} value={query} onChange={event => { setQuery(event.target.value); goTo(0); }} />
      <button type="button" className="secondary-button" aria-pressed={filter === "missing"} onClick={() => toggle("missing")}>仅看未配置（{missingCount}）</button>
      {issueCount > 0 ? <button type="button" className="secondary-button" aria-pressed={filter === "issues"} onClick={() => toggle("issues")}>定位报错层（{issueCount}）</button> : null}
    </div>
    <div className="engineering-import-table-scroll" ref={table}>
      <table className="engineering-import-layer-table"><thead><tr><th>图层 / 图元</th><th>用途</th><th>高度 / 厚度（米）</th><th>基准标高（米）</th></tr></thead>
        <tbody>{visible.slice(current * pageSize, (current + 1) * pageSize).map(({ layer, index, issue }) => {
          const info = job.inspection?.layers[index];
          const suggestion = changes.get(layer.name);
          const locked = disabled || layer.role === "ignore";
          return <tr key={layer.name} className={issue ? "has-issue" : undefined}>
            <td><strong>{layer.name}</strong>{issue && <span>上次报错</span>}<small>{info?.entityCount} 个 · {info?.types.join(", ")}</small>
              {suggestion?.role && <small className="layer-suggestion">建议 · {roles[suggestion.role]}{suggestion.height ? ` · ${suggestion.height} m / ${suggestion.base} m` : ""}</small>}
            </td>
            <td><Select aria-label={`${layer.name} 用途`} value={layer.role} disabled={disabled} onValueChange={role => edit(index, { role: role as EngineeringRole })}>
              <option value="">请选择</option>{roleOptions}
            </Select></td>
            <td data-field="高度 / 厚度（米）"><input aria-label={`${layer.name} 高度或厚度（米）`} type="number" min="0" max="1000" step="any" value={layer.height} disabled={locked} placeholder="请填写"
              onFocus={() => setEditing(layer.name)} onBlur={() => setEditing("")} onChange={event => edit(index, { height: event.target.value })} /></td>
            <td data-field="基准标高（米）"><input aria-label={`${layer.name} 基准标高（米）`} type="number" min="-10000" max="10000" step="any" value={layer.base} disabled={locked}
              onFocus={() => setEditing(layer.name)} onBlur={() => setEditing("")} onChange={event => edit(index, { base: event.target.value })} /></td>
          </tr>;
        })}</tbody>
      </table>
      {!visible.length && <p role="status">{filter === "missing" && !missingCount ? "图层已全部配置。" : "没有匹配的图层。"}</p>}
    </div>
    {pages > 1 && <div className="layer-pagination">
      <button className="secondary-button" type="button" disabled={current === 0} onClick={() => goTo(current - 1)}>上一页</button>
      <span aria-live="polite">{current + 1} / {pages} · {visible.length} 层</span>
      <button className="secondary-button" type="button" disabled={current + 1 === pages} onClick={() => goTo(current + 1)}>下一页</button>
    </div>}
  </section>;
}
