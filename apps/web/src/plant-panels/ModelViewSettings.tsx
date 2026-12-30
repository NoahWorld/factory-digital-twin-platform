import { useEffect, useRef, useState } from "react";
import { viewLimits, type PlantModelView } from "../../../../shared/plant-playback";
import type { CanvasNode } from "../canvas/types";
import { InspectorGroup } from "../components/InspectorGroup";
import { Select } from "../components/Select";

type EditProps = { node: CanvasNode; change: (next: CanvasNode) => void };
type Field = keyof PlantModelView;
const defaults = { offsetX: 0, offsetY: 0, zoom: 100 };
const labels = { offsetX: "水平偏移", offsetY: "垂直偏移", zoom: "模型缩放", azimuth: "方位角", elevation: "俯视角" };

function bounded(key: Field, value: number) {
  const [min, max] = viewLimits[key];
  return Math.max(min, Math.min(max, Math.round(value)));
}

function editView({ node, change }: EditProps) {
  const view = (node.props.modelView as PlantModelView | undefined) ?? {};
  function update(patch: PlantModelView) {
    const next = { ...view, ...patch };
    const props = { ...node.props };
    for (const key of Object.keys(next) as Field[]) {
      if (next[key] === undefined || next[key] === (defaults as PlantModelView)[key]) delete next[key];
    }
    if (Object.keys(next).length) props.modelView = next;
    else delete props.modelView;
    change({ ...node, props });
  }
  return { view: { ...defaults, ...view }, update };
}

function ViewNumber({ field, value, commit }: {
  field: Field; value?: number; commit: (n?: number) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const [min, max] = viewLimits[field];
  return <input type="number" aria-label={labels[field]} min={min} max={max} step={1}
    placeholder="自动" value={draft ?? value ?? ""} title={min + " 至 " + max}
    onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
    onChange={e => {
      const input = e.currentTarget;
      if (input.value && input.validity.valid) {
        setDraft(undefined);
        commit(input.valueAsNumber);
      } else setDraft(input.value);
    }}
    onBlur={e => {
      const input = e.currentTarget;
      if (input.value && !input.validity.valid) commit(bounded(field, input.valueAsNumber));
      else if (!input.value && !input.validity.badInput && value !== undefined) commit(undefined);
      setDraft(undefined);
    }}/>;
}

export function ModelViewSettings(props: EditProps & { editable: boolean; selected: boolean }) {
  const { view, update } = editView(props);
  function number(field: Field) {
    return <ViewNumber field={field} value={view[field]} commit={n => update({ [field]: n })}/>;
  }
  const preset = presets.find(([, azimuth, elevation]) => view.azimuth === azimuth && view.elevation === elevation);
  return <InspectorGroup title="模型视角" summary={view.zoom + "%"} defaultOpen={props.selected}>
    <fieldset className="pp-view-fields" disabled={!props.editable}>
      <label className="pp-speed"><span>预设视角</span>
        <Select aria-label="预设视角" disabled={!props.editable} value={preset?.[0] ?? "自定义"}
          onValueChange={name => {
            const selected = presets.find(([label]) => label === name);
            if (selected) update({ azimuth: selected[1], elevation: selected[2] });
          }}>
          {!preset && <option disabled value="自定义">自定义</option>}
          {presets.map(([label]) => <option key={label} value={label}>{label}</option>)}
        </Select>
      </label>
      {(["zoom", "offsetX", "offsetY"] as const).map(key =>
        <div key={key} className="pp-view-row">
          <span>{labels[key]}</span>
          <input type="range" aria-label={labels[key] + "滑杆"} min={viewLimits[key][0]} max={viewLimits[key][1]}
            value={view[key]} onChange={e => update({ [key]: e.target.valueAsNumber })}/>
          {number(key)}<span>%</span>
        </div>)}
      <div className="inspector-number-grid">
        <label><span>方位角（°）</span>{number("azimuth")}</label>
        <label><span>俯视角（°）</span>{number("elevation")}</label>
      </div>
      <div className="inspector-number-grid">
        <button className="secondary-button compact-button" type="button"
          onClick={() => update({ offsetX: 0, offsetY: 0 })}>模型居中</button>
        <button className="secondary-button compact-button" type="button"
          onClick={() => update({ ...defaults, azimuth: undefined, elevation: undefined })}>恢复默认视角</button>
      </div>
    </fieldset>
    <p className="inspector-help">左键拖动整个组件。右键平移模型，滚轮缩放，Alt + 左键拖动旋转模型。</p>
  </InspectorGroup>;
}

// A save temporarily disables input without switching the scene to preview mode.
export type ModelEditor = EditProps & { enabled: boolean; select: () => void };
const presets = [
  ["自动视角", undefined, undefined], ["正视", 0, 1], ["侧视", 90, 1],
  ["俯视", 0, 90], ["左前等轴", -45, 35], ["右前等轴", 45, 35],
] as const;

// The fallback 2D diagram has no orbit camera.
export function DiagramGestures(props: ModelEditor) {
  const { view, update } = editView(props);
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  useEffect(() => {
    const element = surface.current!;
    function wheel(e: WheelEvent) {
      if (!e.deltaY) return;
      e.preventDefault();
      props.select();
      const { left, top, width, height } = element.getBoundingClientRect();
      const zoom = bounded("zoom", view.zoom * (e.deltaY > 0 ? 1 / 1.1 : 1.1));
      if (zoom === view.zoom) return;
      // Keep the point under the cursor fixed while changing magnification.
      const x = (e.clientX - left) * 100 / width - 50;
      const y = (e.clientY - top) * 100 / height - 50;
      update({ zoom, offsetX: bounded("offsetX", x + (view.offsetX - x) * zoom / view.zoom),
        offsetY: bounded("offsetY", y + (view.offsetY - y) * zoom / view.zoom) });
    }
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [view, update]);
  return <div ref={surface} className="pp-view-gestures" aria-hidden="true"
    onContextMenu={e => e.preventDefault()}
    onPointerDown={e => {
      if (!e.isPrimary || e.button !== 2) return;
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, offsetX: view.offsetX, offsetY: view.offsetY };
      e.stopPropagation();
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      props.select();
    }}
    onPointerMove={e => {
      const start = drag.current;
      if (!start || start.id !== e.pointerId) return;
      const { width, height } = e.currentTarget.getBoundingClientRect();
      const offsetX = bounded("offsetX", start.offsetX + (e.clientX - start.x) * 100 / width);
      const offsetY = bounded("offsetY", start.offsetY + (e.clientY - start.y) * 100 / height);
      if (offsetX !== view.offsetX || offsetY !== view.offsetY) update({ offsetX, offsetY });
    }}
    onLostPointerCapture={() => { drag.current = null; }}/>;
}
