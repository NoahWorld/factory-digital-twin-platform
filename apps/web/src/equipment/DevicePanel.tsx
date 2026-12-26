import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { RuntimeAssetConnection, RuntimeMetricValue } from "../runtime-state";
import type { Panel, Tile } from "./schema";
import "./device-panel.css";

type Values = Record<string, RuntimeMetricValue | undefined>;
type Layout = { index: number; update: (index: number, delta: Partial<Tile>) => void };
type Props = {
  panel: Panel;
  connection?: RuntimeAssetConnection;
  preview?: boolean;
  edit?: Layout;
};

const inactive = /^(0|off|false|stopped|idle|offline|停机|停止|待机|离线)$/i;
const fault = /^(alarm|fault|error|critical|警报|故障|报警)$/i;

function Readout({ item, value, history }: { item: Tile; value: RuntimeMetricValue | undefined; history: number[] }) {
  const number = typeof value === "number" ? value : Number.NaN;
  const isNumber = Number.isFinite(number);
  const ratio = isNumber ? Math.min(1,Math.max(0,number/item.max)) : 0;
  const show = value == null ? "—" : typeof value === "boolean" ? (value ? "开启" : "关闭") : String(value);
  const status = value == null || inactive.test(String(value)) ? "idle" : fault.test(show) ? "alarm" : "on";
  const min = Math.min(...history);
  const range = Math.max(1,Math.max(...history)-min);
  return <>
    <span className="ep-label">{item.label}</span>
    <div className="ep-output" title={show}>
      {item.kind === "lamp" && <i className={"ep-light " + status} />}
      {item.kind === "gauge" && <svg viewBox="0 0 48 30" aria-hidden="true">
        <path d="M4 26 A20 20 0 0 1 44 26" stroke="#304565" fill="none" strokeWidth="6" />
        <path d="M4 26 A20 20 0 0 1 44 26" pathLength="100" stroke="currentColor" fill="none"
          strokeWidth="6" strokeDasharray={ratio*100+" 100"} />
      </svg>}
      <b key={item.animated ? show : undefined}>{show}</b>
      {value != null && item.unit && <small>{item.unit}</small>}
    </div>
    {item.kind === "bar" && <div className="ep-bar"><i style={{width: ratio*100+"%"}} /></div>}
    {item.kind === "trend" && (history.length > 1 ?
      <svg className="ep-trend" aria-label="最近 40 次读数" viewBox="0 0 240 40" preserveAspectRatio="none">
        <polyline fill="none" strokeWidth="2" stroke="currentColor" vectorEffect="non-scaling-stroke"
          points={history.map((n,i) => (i*240/(history.length-1))+","+(37-34*(n-min)/range)).join(" ")} />
      </svg> : <small className="ep-muted">等待连续读数</small>)}
  </>;
}

function sampleValues(items: Tile[], tick: number) {
  const values: Values = Object.create(null);
  for (const t of items) {
    if (values[t.key] != null) continue;
    values[t.key] = t.kind === "lamp" || t.kind === "text" ? (tick % 12 === 11 ? "待机" : "运行")
      : t.key === "output" ? 120+tick : Math.round(30 + 4*Math.sin(tick*0.8) + 2*Math.cos(tick*2));
  }
  return values;
}

/** Trend buffers belong to one asset instance and accumulate only incoming observations. */
export function DevicePanel({panel,connection,preview,edit}: Props) {
  const [tick,setTick] = useState(0);
  const [series,setSeries] = useState<Map<string,number[]>>(new Map());
  const drag = useRef<{index:number; item:Tile; x:number; y:number; resize:boolean} | null>(null);
  const snapshot = connection?.snapshot;
  const live = connection?.status === "live";
  useEffect(() => {
    if (!preview) return;
    const timer = window.setInterval(() => setTick(t => t+1),1200);
    return () => window.clearInterval(timer);
  },[preview]);
  useEffect(() => {
    if (!live || !snapshot) { setSeries(new Map()); return; }
    setSeries(prev => {
      const next = new Map<string,number[]>();
      for (const m of snapshot.metrics) {
        if (typeof m.value === "number") next.set(m.metricKey,[...(prev.get(m.metricKey) ?? []).slice(-39),m.value]);
      }
      return next;
    });
  },[snapshot,live]);
  const values = preview ? sampleValues(panel.items,tick) : live ? snapshot?.values : undefined;
  function start(event: PointerEvent<HTMLDivElement>,index: number,item: Tile) {
    if (!edit || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { index, item, x:event.clientX,y:event.clientY,resize:(event.target as Element).hasAttribute("data-resize") };
    edit.update(index,{});
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    const bounds = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!edit || !d || !bounds || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const dx = Math.round(12*(event.clientX-d.x)/bounds.width);
    const dy = Math.round(8*(event.clientY-d.y)/bounds.height);
    const {x,y,w,h} = d.item;
    edit.update(d.index,d.resize ? {
      w:Math.max(2,Math.min(12-x,w+dx)), h:Math.max(2,Math.min(8-y,h+dy)),
    } : { x:Math.max(0,Math.min(12-w,x+dx)),y:Math.max(0,Math.min(8-h,y+dy)) });
  }
  return <div className={"ep-canvas"+(edit ? " editing" : "")} aria-label={panel.name}>
    {panel.items.map((item,i) => {
      const value = values && Object.prototype.hasOwnProperty.call(values,item.key) ? values[item.key] : undefined;
      const history = preview && item.kind === "trend" ? Array.from({length:24},(_,n) =>
        Number(sampleValues([item],n+tick)[item.key])) : series.get(item.key) ?? [];
      return <div className={"ep-tile ep-"+item.kind+(item.animated ? " motion" : "")+(edit?.index === i ? " picked" : "")}
        style={{gridColumn:(item.x+1)+" / span "+item.w,gridRow:(item.y+1)+" / span "+item.h,color:item.color}}
        key={i} tabIndex={edit ? 0 : undefined} role={edit ? "button" : undefined} aria-label={item.label}
        onPointerDown={e=>start(e,i,item)} onPointerMove={move}
        onLostPointerCapture={()=>{drag.current=null;}}
        onKeyDown={e=>{ if (edit && (e.key==="Enter" || e.key===" ")) {e.preventDefault();edit.update(i,{});} }}>
        <Readout item={item} value={value} history={history} />
        {edit && <i data-resize="" className="ep-resize" />}
      </div>;
    })}
  </div>;
}
