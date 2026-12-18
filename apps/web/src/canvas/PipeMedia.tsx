import { particleIcon, shapes } from "../components/ParticleIcon";
import { InspectorGroup } from "../components/InspectorGroup";
import { type ReactNode, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { mediaColor, particleNames, type PipeProps, type PipeMedia } from "../../../../shared/process-control";
import { Select } from "../components/Select";

const templates = {
  electric: { name: "电力", particle: "bolt", color: "#ffe088" },
  liquid: { name: "流体", particle: "drop", color: "#64e3ff" },
  gas: { name: "气体", particle: "breeze", color: "#c2b4ff" },
} as const;

export function createMedia(kind: PipeMedia["kind"]): PipeMedia {
  return {
    kind, name: templates[kind].name, defaultColor: templates[kind].color, position: 50,
    showTemperature: false, source: "manual", temperature: 25, pointKey: "", staleAfterSeconds: 60,
    normal: 10, warm: 40, hot: 80, lowColor: "#55c6ff", normalColor: "#42dfbd",
    warmColor: "#ffb452", hotColor: "#ff7078", missingColor: "#92a8ba",
  };
}

type FieldProps = {
  props: PipeProps; editable: boolean; update: (patch: Partial<PipeProps>) => void;
};

function numericField(editable: boolean) {
  const numeric = (label: string, value: number, set: (v: number) => void, min = -273.15, max = 100000) =>
    <label className="iot-binding-field"><span>{label}</span>
      <input type="number" disabled={!editable} step="any" min={min} max={max} value={Number.isFinite(value) ? value : ""}
        onChange={e => set(e.target.valueAsNumber)} />
    </label>;
  return numeric;
}

export function ParticleFields({ props, editable, update }: FieldProps) {
  const numeric = numericField(editable);
  return <>
    <label className="iot-binding-field"><span>颗粒样式</span>
      <Select renderOptionIcon={particleIcon} disabled={!editable} value={props.particle ?? "dash"} onValueChange={v => update({ particle: v as PipeProps["particle"] })}>
        {Object.entries(particleNames).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </Select>
    </label>
    <div className="process-field-pair">
      {numeric("颗粒间距（px）", props.particleGap ?? 22, particleGap => update({ particleGap }), 1, 512)}
      {numeric("颗粒大小（%）", props.particleSize ?? 100, particleSize => update({ particleSize }), 20, 200)}
    </div>
    <p className="inspector-help">开启播放流动后可见。间距越小，颗粒越密。</p>
  </>;
}

export function PipeMediaFields({ props, editable, update }: FieldProps) {
  const numeric = numericField(editable);
  const m = props.media;
  const change = (patch: Partial<PipeMedia>) => { if (m) update({ media: { ...m, ...patch } }); };
  const swatch = (key: keyof Pick<PipeMedia, "defaultColor" | "lowColor" | "normalColor" | "warmColor" | "hotColor" | "missingColor">, title: string) =>
    m && <label className="iot-binding-field"><span>{title}</span><input disabled={!editable} type="color" value={m[key]} onChange={e => change({ [key]: e.target.value })} /></label>;
  return <>
    <InspectorGroup title="介质胶囊" summary={m ? m.name + " · " + (m.rotation ?? 0) + "°" : "无"}>
    <label className="iot-binding-field"><span>介质类型</span>
      <Select disabled={!editable} value={m?.kind ?? "none"} onValueChange={value => {
        if (value === "none") return update({ media: undefined });
        const kind = value as PipeMedia["kind"];
        if (m?.kind !== kind) update({ media: createMedia(kind), particle: templates[kind].particle });
      }}>
        <option value="none">无（默认）</option>
        {Object.entries(templates).map(([key, t]) => <option key={key} value={key}>{t.name}</option>)}
      </Select>
    </label>
    {m && <>
      <label className="iot-binding-field"><span>介质名称</span><input disabled={!editable} maxLength={80} value={m.name} onChange={e => change({ name: e.target.value })} /></label>
      <div className="process-field-pair">
        {numeric("胶囊位置（%）", m.position, position => change({ position }), 0, 100)}
        {numeric("旋转角度（°）", m.rotation ?? 0, rotation => change({ rotation }), -360, 360)}
      </div>
      <div className="pipe-angle-presets" role="group" aria-label="常用角度">
        {[-90, 0, 90, 180].map(angle => <button key={angle} type="button" disabled={!editable}
          className="secondary-button compact-button" aria-pressed={(m.rotation ?? 0) === angle}
          onClick={() => change({ rotation: angle })}>{angle}°</button>)}
      </div>
      {swatch("defaultColor", "默认颜色")}
    </>}
    </InspectorGroup>
    {m && <InspectorGroup title="温度与颜色" summary={m.showTemperature ? m.temperature + " °C" : "未显示"}>
      <label className="inspector-check-row"><input disabled={!editable} type="checkbox" checked={m.showTemperature} onChange={e => change({ showTemperature: e.target.checked })} />显示温度</label>
      {m.showTemperature && <>
        {numeric("默认温度（°C）", m.temperature, temperature => change({ temperature }))}
        <p className="inspector-help">可在“状态联动”的每条 IoT 规则中覆盖默认温度。</p>
        {m.source === "online" && <div className="inspector-help">
          已绑定旧温度点位 {m.pointKey}，在线读数优先于默认温度。
          <button type="button" disabled={!editable} className="secondary-button compact-button"
            onClick={() => change({ source: "manual", pointKey: "" })}>解除旧绑定</button>
        </div>}
        <div className="process-field-pair">{swatch("lowColor", "低温（低于常温）")}{swatch("missingColor", "无数据")}</div>
        {(["normal","warm","hot"] as const).map((key, i) => <div key={key} className="process-field-pair">
          {numeric(["常温 ≥ °C","偏热 ≥ °C","高温 ≥ °C"][i], m[key], v => change({ [key]: v }))}
          {swatch(`${key}Color`, "颜色")}
        </div>)}
      </>}
    </InspectorGroup>}
  </>;
}

// Cross-pipe extent in SVG units, including strokes and a small clearance.
const symbolHeights = { bolt: 15, pulse: 16, arrows: 11, drop: 13, wave: 12, beads: 11, wind: 21, breeze: 12, bubbles: 14 };

function MovingSymbols({ d, props, kind }: { d: string; props: PipeProps; kind: keyof typeof shapes }) {
  const path = useRef<SVGPathElement>(null);
  const id = useId();
  const [length, setLength] = useState(0);
  useLayoutEffect(() => { setLength(path.current?.getTotalLength() ?? 0); }, [d]);
  const scale = props.width / 24 * (props.particleSize ?? 100) / 100;
  const crossScale = Math.min(scale, props.width / symbolHeights[kind]);
  const pitch = 22 * scale + (props.particleGap ?? 22);
  // Bound work even for long, tightly folded pipes. Distribute the leftover gap around the loop.
  const count = Math.min(400, Math.max(1, Math.round(length / pitch)));
  const seconds = length / (32 * props.speed);
  return <g fill="currentColor" color={props.flowColor ?? "#ffffff"} strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <path ref={path} id={id} d={d}/>
      <g id={id + "-shape"} transform={`scale(${scale} ${crossScale})`}>{shapes[kind]}</g>
    </defs>
    {/* Recreate the whole SMIL timeline together. Editing begin/dur on running
        animations can leave individual particles on their previous intervals. */}
    {length > 0 && <g key={`${count}:${seconds}`}>
      {Array.from({ length: count }, (_, i) =>
        <use key={i} href={"#" + id + "-shape"}>
          <animateMotion dur={seconds + "s"} begin={-seconds * i / count + "s"} repeatCount="indefinite" rotate="auto">
            <mpath href={"#" + id}/>
          </animateMotion>
        </use>)}
    </g>}
  </g>;
}

export function PipeFlow({ d, props }: { d: string; props: PipeProps }) {
  if (props.particle && props.particle !== "dash") return <MovingSymbols d={d} props={props} kind={props.particle}/>;
  const size = (props.particleSize ?? 100) / 100;
  const gap = props.particleGap ?? 22;
  const pitch = 10 * size + gap;
  return <path d={d} fill="none" stroke={props.flowColor ?? "#ffffff"} strokeOpacity={props.flowColor ? 1 : 0.8}
    strokeWidth={Math.max(1, props.width * 0.28 * size)} strokeDasharray={`${10 * size} ${gap}`} className="process-pipe-flow"
    style={{ animationDuration: `${pitch / (32 * props.speed)}s`, "--pipe-offset": -pitch } as CSSProperties} />;
}

// Clamp the rotated bounding box, keeping the anchor at the capsule centre.
export function badgeBounds(point: { x: number; y: number }, angle: number, w: number, width: number, height: number) {
  const radians = angle * Math.PI / 180;
  const c = Math.abs(Math.cos(radians)), s = Math.abs(Math.sin(radians));
  const insetX = Math.min(width / 2, w * c / 2 + 17 * s);
  const insetY = Math.min(height / 2, w * s / 2 + 17 * c);
  const x = Math.max(insetX, Math.min(width - insetX, point.x));
  const y = Math.max(insetY, Math.min(height - insetY, point.y));
  return { x, y, insetX, insetY };
}

export function MediaBadge({ media, d, reverse, temperature, width, height, renderLabel }: {
  renderLabel: (bounds?: ReturnType<typeof badgeBounds>) => ReactNode;
  media: PipeMedia; d: string; reverse: boolean; temperature?: number | null; width: number; height: number;
}) {
  const path = useRef<SVGPathElement>(null);
  const [point, setPoint] = useState<{ x: number; y: number }>();
  useLayoutEffect(() => {
    const el = path.current;
    if (el) setPoint(el.getPointAtLength(el.getTotalLength() * (reverse ? 100 - media.position : media.position) / 100));
  }, [d, media.position, reverse]);
  const value = temperature === undefined ? media.temperature : temperature;
  const color = mediaColor(media, value);
  const reading = value === null ? "— °C" : value + " °C";
  const w = Math.min(width, 50 + Math.min(144, media.name.length * 15) + (media.showTemperature ? reading.length * 9 + 12 : 0));
  const angle = media.rotation ?? 0;
  const bounds = point && badgeBounds(point, angle, w, width, height);
  return <g>
    {renderLabel(bounds)}
    <path d={d} ref={path} fill="none" stroke="none"/>
    {bounds && <g transform={`translate(${bounds.x} ${bounds.y}) rotate(${angle})`}>
      <foreignObject width={w} height={34} x={-w / 2} y={-17}>
      <div className="pipe-media-badge" style={{ color }} title={media.name + (media.showTemperature ? " " + reading : "")}>
        <svg width="20" height="20" viewBox="-12 -12 24 24" fill="currentColor" strokeLinecap="round">
          <g transform={media.kind === "liquid" ? "rotate(90)" : media.kind === "electric" ? "rotate(-35)" : undefined}>
            {shapes[media.kind === "gas" ? "wind" : templates[media.kind].particle]}
          </g>
        </svg>
        <span>{media.name}</span>
        {media.showTemperature && <b>{reading}</b>}
      </div>
      </foreignObject>
    </g>}
  </g>;
}
