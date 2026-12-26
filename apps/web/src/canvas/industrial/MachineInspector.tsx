import { useEffect, useState } from "react";
import type { CanvasNode } from "../types";
import type { MachineProps } from "../../../../../shared/industrial/spec";
import { createMachineProps, isMachineType, machines, parseMachineProps } from "../../../../../shared/industrial/registry";

type Props = {
  editable: boolean;
  node: CanvasNode;
  onNodeChange: (node: CanvasNode) => void;
  onValidationChange: (message: string | null) => void;
};

export function MachineInspector({ editable, node, onNodeChange, onValidationChange }: Props) {
  if (!isMachineType(node.type)) throw new Error("Unexpected machine inspector type");
  const type = node.type;
  const spec = machines[type];
  const [draft, setDraft] = useState(node.props as MachineProps);
  const signature = JSON.stringify(node.props);
  useEffect(() => { setDraft(node.props as MachineProps); }, [node.id, signature]);
  const parsed = parseMachineProps(type, draft);
  const error = parsed.ok ? null : parsed.message;
  const result = parsed.ok ? spec.evaluate(parsed.value.values) : null;
  useEffect(() => {
    onValidationChange(error);
    return () => onValidationChange(null);
  }, [error, onValidationChange]);

  function change(next: MachineProps) {
    setDraft(next);
    const validated = parseMachineProps(type, next);
    if (validated.ok && editable) onNodeChange({ ...node, props: validated.value });
  }

  return <aside className="component-inspector">
    <header className="inspector-heading"><span className="eyebrow">工业设备 · {spec.category}</span>
      <h2>{spec.label}</h2><p>{spec.description}</p></header>
    <section className="inspector-section">
      <label><span>设备名称</span><input disabled={!editable} value={draft.title} maxLength={40}
        onChange={e => change({ ...draft, title: e.target.value })} /></label>
      <div className="machine-choices" role="group" aria-label="显示方式">
        {(["graphic", "symbol", "panel"] as const).map(display => <button key={display} type="button"
          disabled={!editable} aria-pressed={draft.display === display} onClick={() => change({ ...draft, display })}>
          {display === "graphic" ? "纯图形" : display === "panel" ? "设备与指标" : "仅设备与状态"}
        </button>)}
      </div>
      {draft.display === "graphic" && <>
        <div className="machine-choices" role="group" aria-label="图形方向">
          {([0, 90, 180, 270] as const).map(rotation => <button key={rotation} type="button"
            disabled={!editable} aria-pressed={(draft.rotation ?? 0) === rotation}
            onClick={() => change({ ...draft, rotation })}>{rotation}°</button>)}
        </div>
        <label className="inspector-check-row"><input type="checkbox" disabled={!editable} checked={draft.stretch ?? false}
          onChange={e => change({ ...draft, stretch: e.target.checked })} /><span>拉伸填满组件</span></label>
      </>}
      <label><span>设备颜色</span><input className="inspector-color-input" type="color" disabled={!editable}
        value={draft.accentColor} onChange={e => change({ ...draft, accentColor: e.target.value })} /></label>
      <label className="inspector-check-row"><input type="checkbox" disabled={!editable} checked={draft.motion}
        onChange={e => change({ ...draft, motion: e.target.checked })} /><span>启用设备动效</span></label>
    </section>
    <section className="inspector-section">
      <div className="inspector-section-title"><strong>工艺参数</strong>
        <button type="button" className="machine-reset" disabled={!editable}
          onClick={() => change({ ...draft, values: createMachineProps(type).values })}>恢复参数</button>
      </div>
      {Object.entries(spec.fields).map(([key, field]) =>
        <div key={key} className="machine-input"><label>
          <span>{field.label}{field.unit && "（" + field.unit + "）"}{key === "value" && <small>{node.iotBinding ? "排版值" : "可绑定"}</small>}</span>
          <input type="number" disabled={!editable} min={field.min} max={field.max}
            step={field.integer ? 1 : "any"} aria-label={field.label}
            value={Number.isFinite(draft.values[key]) ? draft.values[key] : ""}
            onChange={e => change({ ...draft, values: { ...draft.values, [key]: e.currentTarget.valueAsNumber } })} />
        </label>
        {field.bits && <div className="machine-bits" role="group" aria-label={field.label + "组合"}
          style={{ gridTemplateColumns: "repeat(" + Math.min(4, field.bits.length) + ", 1fr)" }}>
          {field.bits.map((name, index) => <button type="button" key={index}
            aria-pressed={!!(draft.values[key] & (1 << index))}
            disabled={!editable} onClick={() => change({
              ...draft, values: { ...draft.values, [key]: draft.values[key] ^ (1 << index) },
            })}>{name}</button>)}
        </div>}
        </div>)}
      {error && <p role="alert" className="inspector-validation-error">{error}</p>}
      {result && <output className="machine-inspection">
        <strong>{result.status}</strong>
        {result.metrics.map(metric => <span key={metric.label}>{metric.label}　{metric.value}</span>)}
        <small>{result.note}</small>
      </output>}
    </section>
  </aside>;
}
