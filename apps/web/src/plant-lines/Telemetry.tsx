import { memo, useMemo, useState, useSyncExternalStore } from "react";
import { deviceLabel, durationClock } from "./model";
import { dynamicLabels, dynamicText, valueAt, uniqueStates, equipmentAt, type Reading } from "./dynamics";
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
  return player.liveTime ?? current;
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

function ReadingRow({ item, time, seconds }: { item: Reading; time: number; seconds: number }) {
  const { device, channel, step } = item;
  const value = valueAt(channel, time, step);
  const text = dynamicText(channel.kind, value);
  return <div className="spp-reading">
    <div><b title={device.name}>{deviceLabel(device)}</b><small>{dynamicLabels[channel.kind]}</small></div>
    <output title={text}>{text}</output>
    {seconds > 0 && typeof value === "number" && channel.points.length > 1 &&
      <div className="spp-trend-wrap">
        <Trend reading={item} seconds={seconds} />
        <i style={{ left: Math.min(time / seconds, 1) * 100 + "%" }} />
      </div>}
  </div>;
}

type DataProps = { player: Player; readings: Reading[] };
// Use distinct source objects, even when the same reading drives several meshes.
export function Workload({player, readings, adjustable}: DataProps & {adjustable: number}) {
  const time = useSeconds(player);
  const states = useMemo(() => uniqueStates(readings), [readings]);
  const { total, working, blocked, failed } = equipmentAt(states, time);
  if (!total) return <div className="spp-available"><small>可调设备</small><strong>{adjustable}<em>台</em></strong></div>;
  return <div className="spp-load" title={"当前仿真时刻，共 " + total + " 个对象有状态读数"}>
    <div className="spp-working-count"><small>作业中</small><strong>{working}<em>台</em></strong></div>
    <div className="spp-alert-counts">
      <span data-active={blocked > 0}>阻塞 <b>{blocked}</b></span>
      <span data-active={failed > 0}>故障 <b>{failed}</b></span>
    </div>
  </div>;
}

export function DeviceReadings({ player, readings }: DataProps) {
  const time = useSeconds(player);
  if (!readings.length) return null;
  return <div className="spp-instant">
    {readings.map(({channel, step, id}) => <div key={id}><span>{dynamicLabels[channel.kind]}</span>
      <output data-state={channel.kind === "state" ? String(valueAt(channel, time, step)) : undefined}>{dynamicText(channel.kind, valueAt(channel, time, step))}</output></div>)}
  </div>;
}

export function Telemetry({ player, readings, seconds, snapshot }: DataProps & { seconds: number; snapshot?: string }) {
  const time = useSeconds(player);
  const [group, setGroup] = useState(0);
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(32);
  const lists = useMemo(() => groups.map(({kinds}) => readings.filter(r =>
    kinds.includes(r.channel.kind) && (snapshot || r.channel.kind !== "position" && r.channel.kind !== "rotation"
      ? true : r.channel.points.length > 1))), [readings, snapshot]);
  const current = lists[group].length ? group : lists.findIndex(list => list.length);
  const matches = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return (lists[current] ?? []).filter(({ device, channel }) => !keyword ||
      [device.name, device.label, device.type, dynamicLabels[channel.kind]].some(field => field?.toLowerCase().includes(keyword)));
  }, [lists, current, search]);
  const states = useMemo(()=>uniqueStates(readings),[readings]);
  const status = equipmentAt(states,time);
  return <div className="spp-observations">
    {!!status.total && <div className="pm-metrics" title="当前画面内有状态读数的设备">
      <span>作业中<b>{status.working}</b></span>
      <span>阻塞<b>{status.blocked}</b></span>
      <span>故障<b>{status.failed}</b></span>
    </div>}
    <div className="spp-observation-head">
      {!snapshot && <div><small>{player.liveTime !== undefined ? "实时快照" : readings.length ?
        "采样间隔 " + [...new Set(readings.map(r => r.step))].join(" / ") + " 秒" : "当前框架"}</small><time>{clock(time)}</time></div>}
      <div className="spp-observation-tabs">
        {groups.map(({title}, i) => <button key={title} disabled={!lists[i].length} aria-pressed={i === current}
          onClick={() => { setGroup(i); setSearch(""); setLimit(32); }}>{title} {lists[i].length}</button>)}
      </div>
      <input type="search" aria-label="筛选运行数据" placeholder="搜索对象或指标" value={search}
        onChange={e => { setSearch(e.target.value); setLimit(32); }} />
    </div>
    {matches.slice(0, limit).map(r => <ReadingRow item={r} key={r.id} time={time} seconds={player.liveTime === undefined ? seconds : 0} />)}
    {!matches.length && <p>{search ? "没有匹配的读数。" : snapshot ? "当前框架暂无点位数据。" : "当前框架暂无运行数据。请切换框架，或提交仿真采集数据。"}</p>}
    {matches.length > limit && <button className="spp-text" onClick={() => setLimit(limit + 32)}>加载更多读数</button>}
  </div>;
}
