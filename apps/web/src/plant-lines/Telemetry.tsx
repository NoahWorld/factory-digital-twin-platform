import { memo, useMemo, useState, useSyncExternalStore } from "react";
import { Select } from "../components/Select";
import { deviceKey, deviceLabel, deviceTitle, durationClock, type Device } from "./model";
import { downstreamStates, dynamicLabels, dynamicText, valueAt, uniqueStates, equipmentAt, type Reading } from "./dynamics";
import type { Player } from "./Trial";
import "./telemetry.css";

const groups = [
  { title: "仪表", kinds: ["display", "variable", "chart"] },
  { title: "设备", kinds: ["state", "count"] },
  { title: "位姿", kinds: ["position", "rotation", "visible"] },
];
const clock = (time: number) => time < 1 ? "00:00:00" : durationClock(Math.floor(time));

function useSeconds(player: Player) {
  const current = useSyncExternalStore(player.cursor.subscribe, () => Math.floor(player.cursor.read() * 10) / 10);
  return current;
}

// Retain a low and a high point in each bucket. Showing an abbreviated time
// series must not silently hide a short peak between two flat periods.
const Trend = memo(function Trend({ reading, seconds }: { reading: Reading; seconds: number }) {
  const samples = reading.channel.points;
  if (samples.length < 2 || !samples.every(p => typeof p[1] === "number")) return null;
  const points = samples as [number, number][];
  let min = Infinity, max = -Infinity;
  const buckets = new Map<number, { low: typeof points[number]; high: typeof points[number] }>();
  for (const point of points) {
    const [t, value] = point;
    min = Math.min(min, value);
    max = Math.max(max, value);
    const key = Math.floor(t / seconds * 100);
    const range = buckets.get(key) ?? { low: point, high: point };
    if (value < range.low[1]) range.low = point;
    if (value >= range.high[1]) range.high = point;
    buckets.set(key, range);
  }
  const selected = [points[0], ...Array.from(buckets.values()).flatMap(({low, high}) =>
    low[0] < high[0] ? [low, high] : [high, low]), points[points.length - 1]];
  const path = selected.map(([t, v], i) => (i ? "H" + (t / seconds * 200) + "V" : "M0 ") +
    (max === min ? 18 : 34 - (v - min) / (max - min) * 32)).join("") + "H200";
  return <svg className="spp-trend" role="img" aria-label={"趋势，最小 " + min + "，最大 " + max}
    viewBox="0 0 200 36" preserveAspectRatio="none">
    <path d={path + "V36H0Z"} fill="currentColor" opacity=".09" />
    <path d={path} fill="none" stroke="currentColor" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
  </svg>;
});

function groupReadings(items: Reading[]) {
  const rows = new Map<string, Reading[]>();
  for (const item of items) {
    const kind = item.channel.kind;
    const id = kind === "state" || kind === "count" ? deviceKey(item.frame, item.device) : item.id;
    const row = rows.get(id);
    if (!row) rows.set(id, [item]);
    else if (kind === "state") row.unshift(item);
    else row.push(item);
  }
  return Array.from(rows, ([id, items]) => ({ id, items }));
}

function ReadingRow({ row, time, seconds }: { row: Reading[]; time: number; seconds: number }) {
  const { device } = row[0];
  const equipment = row[0].channel.kind === "state" || row[0].channel.kind === "count";
  return <div className={equipment ? "spp-reading spp-device-reading" : "spp-reading"}>
    {equipment && <b title={deviceTitle(device)}>{deviceLabel(device)}</b>}
    {row.map(item => <Metric key={item.id} item={item} time={time} seconds={seconds} equipment={equipment} />)}
  </div>;
}

function Metric({ item, time, seconds, equipment }: { item: Reading; time: number; seconds: number; equipment: boolean }) {
  const { device, channel, step } = item;
  const value = valueAt(channel, time, step);
  const text = dynamicText(channel.kind, value);
  return <>
    {equipment ? <div className="spp-device-metric">
      <small>{dynamicLabels[channel.kind]}</small>
      <output data-state={channel.kind === "state" ? String(value) : undefined}>{text}</output>
    </div> : <>
      <div><b title={device.name}>{deviceLabel(device)}</b><small>{dynamicLabels[channel.kind]}</small></div>
      <output title={text}>{text}</output>
    </>}
    {seconds > 0 && typeof value === "number" && channel.points.length > 1 &&
      <div className="spp-trend-wrap">
        <Trend reading={item} seconds={seconds} />
        <i style={{ left: Math.min(time / seconds, 1) * 100 + "%" }} />
      </div>}
  </>;
}

type DataProps = { player: Player; readings: Reading[] };
// Use distinct source objects, even when the same reading drives several meshes.
export type AlertSelection = {
  kind: "blocked" | "failed"; items: Reading[]; root: Reading; time: number;
  cursor: Player["cursor"]; target: Device;
};

export function Workload({player, readings, adjustable, locate}: DataProps & {
  adjustable: number; locate: (selection: AlertSelection) => void;
}) {
  const time = useSeconds(player);
  const states = useMemo(() => uniqueStates(readings), [readings]);
  const { total, working, blocked, failed } = equipmentAt(states, time);
  if (!total) return <div className="spp-available"><small>可调设备</small><strong>{adjustable}<em>台</em></strong></div>;
  function counter(kind: AlertSelection["kind"], count: number) {
    const label = dynamicText("state", kind);
    const hint = kind === "blocked" ? "设备或供料源正在等待放行，可能是下游暂时无法接收。" : "Plant 报告设备故障。";
    return <button type="button" disabled={!count} title={hint + (count ? "点击暂停画面并定位" : "")}
      aria-label={"定位" + label + "设备 " + count} onClick={() => {
        const items = states.filter(r => valueAt(r.channel, time, r.step) === kind);
        if (!items.length) return;
        if (player.playing) player.toggle();
        locate({ kind, items, root: items[0], target: items[0].device, time, cursor: player.cursor });
      }}>{label} <b>{count}</b></button>;
  }
  return <div className="spp-load" title={"当前仿真时刻，共 " + total + " 个对象有状态读数"}>
    <div className="spp-working-count"><small>作业中</small><strong>{working}<em>台</em></strong></div>
    <div className="spp-alert-counts">
      {counter("blocked", blocked)}
      {counter("failed", failed)}
    </div>
  </div>;
}

export function AlertDetail({ alert, readings, locate, close }: {
  alert: AlertSelection; readings: Reading[]; locate: (selection: AlertSelection) => void; close: () => void;
}) {
  const { root, target, kind, items, time } = alert;
  const downstream = kind === "blocked" ? downstreamStates(root, readings, time) : [];
  const title = dynamicText("state", kind) + "设备";
  return <section className="spp-alert-detail" aria-label={title + "定位"}>
    <header><b>{title} · {items.length}</b><time>{clock(time)}</time>
      <button className="spp-text" onClick={close}>收起</button></header>
    {items.length > 1 && <Select aria-label={"选择" + title} value={root.id} onValueChange={id => {
      const item = items.find(r => r.id === id);
      if (item) locate({ ...alert, root: item, target: item.device });
    }}>{items.map(item => <option key={item.id} value={item.id}>{item.frame.path} / {deviceTitle(item.device)}</option>)}</Select>}
    <p>{kind === "blocked" ? "当前对象正在等待放行。请检查下游能否接收物料。" : "Plant 报告该设备发生故障。"}</p>
    <button className="spp-trace-row" aria-pressed={target === root.device}
      onClick={() => locate({...alert, target: root.device})}><span>{deviceTitle(root.device)}</span><b>{dynamicText("state", kind)}</b></button>
    {kind === "blocked" && (downstream.length ? <>
      <p>下游设备 · 点击定位</p>
      {downstream.map(row => <button key={row.device.id} className="spp-trace-row" aria-pressed={target === row.device}
        onClick={() => locate({...alert, target: row.device})}>
        <span>{row.branch ? "分支 · " : ""}{deviceTitle(row.device)}</span>
        <b>{row.state === undefined ? "无读数" : dynamicText("state", row.state)}</b>
      </button>)}
    </> : <p>没有可用的下游连线，无法判断原因。</p>)}
  </section>;
}

export function DeviceReadings({ player, readings }: DataProps) {
  const time = useSeconds(player);
  if (!readings.length) return null;
  return <div className="spp-instant">
    {readings.map(({channel, step, id}) => <div key={id}><span>{dynamicLabels[channel.kind]}</span>
      <output data-state={channel.kind === "state" ? String(valueAt(channel, time, step)) : undefined}>{dynamicText(channel.kind, valueAt(channel, time, step))}</output></div>)}
  </div>;
}

export function LineMeters({ player, readings }: DataProps) {
  const time = useSeconds(player);
  const meters = useMemo(() => readings.filter(r => r.channel.kind === "display"), [readings]);
  if (!meters.length) return null;
  return <section className="spp-line-meters" aria-label="整线仪表">
    <b>整线仪表</b>
    <div>{meters.map(({ id, device, frame, channel, step }) =>
      <div key={id} title={frame.path + " · " + deviceTitle(device)}>
        <small>{deviceLabel(device)}</small>
        <output>{dynamicText(channel.kind, valueAt(channel, time, step))}</output>
      </div>)}</div>
  </section>;
}

export function Telemetry({ player, readings, seconds, snapshot, preferDevices }: DataProps & {
  seconds: number; snapshot?: string; preferDevices?: boolean;
}) {
  const time = useSeconds(player);
  const [group, setGroup] = useState(preferDevices ? 1 : 0);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(32);
  const lists = useMemo(() => groups.map(({kinds}) => groupReadings(readings.filter(r =>
    kinds.includes(r.channel.kind) && (snapshot || r.channel.kind !== "position" && r.channel.kind !== "rotation"
      ? true : r.channel.points.length > 1)))), [readings, snapshot]);
  const current = lists[group].length ? group : lists.findIndex(list => list.length);
  const matches = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return (lists[current] ?? []).filter(({items}) => !keyword || items.some(({device,channel}) =>
      [device.name, device.label, device.type, dynamicLabels[channel.kind]].some(field => field?.toLowerCase().includes(keyword))));
  }, [lists, current, search]);
  const states = useMemo(()=>uniqueStates(readings),[readings]);
  const status = equipmentAt(states,time);
  return <div className="spp-observations">
    {!preferDevices && !!status.total && <div className="pm-metrics" title="当前画面内有状态读数的设备">
      <span>作业中<b>{status.working}</b></span>
      <span>阻塞<b>{status.blocked}</b></span>
      <span>故障<b>{status.failed}</b></span>
    </div>}
    <div className="spp-observation-head">
      {!snapshot && <div><small>{player.live ? "实时快照" : readings.length ?
        "采样间隔 " + [...new Set(readings.map(r => r.step))].join(" / ") + " 秒" : "当前框架"}</small><time>{clock(time)}</time></div>}
      <div className="spp-observation-tabs">
        {groups.map(({title}, i) => <button key={title} disabled={!lists[i].length} aria-pressed={i === current}
          onClick={() => { setGroup(i); setSearch(""); setLimit(32); }}>{title} {lists[i].length}</button>)}
      </div>
      <input type="search" aria-label="筛选运行数据" placeholder="搜索对象或指标" value={search}
        onChange={e => { setSearch(e.target.value); setLimit(32); }} />
    </div>
    {matches.slice(0, limit).map(r => <ReadingRow row={r.items} key={r.id} time={time} seconds={!player.live ? seconds : 0} />)}
    {!matches.length && <p>{search ? "没有匹配的读数。" : snapshot ? "当前框架暂无点位数据。" : "当前框架暂无运行数据。请切换框架，或提交仿真采集数据。"}</p>}
    {matches.length > limit && <button className="spp-text" onClick={() => setLimit(limit + 32)}>加载更多读数</button>}
  </div>;
}
