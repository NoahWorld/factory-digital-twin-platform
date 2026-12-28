import type { DynamicChannel, DynamicKind, DynamicValue, Frame, Dynamics } from "./model";

export const dynamicLabels: Record<DynamicKind, string> = {
  display: "显示值", variable: "变量", chart: "图表", state: "设备状态", count: "累计进入",
  position: "位置", rotation: "旋转", visible: "可见性",
};

const states = new Map([
  ["working", "作业中"], ["blocked", "阻塞"], ["setup", "准备中"], ["failed", "故障"],
  ["paused", "暂停"], ["idle", "空闲"], ["occupied", "占用"],
]);

export function dynamicText(kind: DynamicKind, value?: DynamicValue) {
  if (value === undefined) return "—";
  if (Array.isArray(value)) return value.map(v => +v.toFixed(4)).join(", ");
  if (kind === "state") return states.get(String(value)) ?? String(value);
  if (typeof value === "boolean") return kind === "visible" ? (value ? "显示" : "隐藏") : (value ? "是" : "否");
  return String(value);
}

export const channelId = (channel: Pick<DynamicChannel, "frameId" | "objectId" | "kind">) =>
  JSON.stringify([channel.frameId, channel.objectId, channel.kind]);

// Join samples only against the current version's frame-local object IDs.
// An old version can legitimately have only the material replay.
export function indexChannels(frames: Frame[], data: Dynamics[]) {
  const owners = new Map(frames.map(frame => [frame.id, {
    frame, nodes: new Map(frame.objects.map(device => [device.id, device])),
  }]));
  return data.flatMap(({ channels, step }) => channels.flatMap(channel => {
    const owner = owners.get(channel.frameId);
    const device = owner?.nodes.get(channel.objectId);
    if (!owner || !device || !channel.points.length) return [];
    return [{ id: channelId(channel), channel, step, device, frame: owner.frame }];
  }));
}
export type Reading = ReturnType<typeof indexChannels>[number];

// Optional time offset for delta-encoded streams: a long silent interval
// means unchanged samples. Blend only during the final sampling period.
export function valueAt(channel: DynamicChannel, time: number, step = 1): DynamicValue | undefined {
  const { kind, points } = channel;
  let lo = 0, hi = points.length;
  while (lo < hi) {
    const i = (lo + hi) >>> 1;
    if (points[i][0] <= time) lo = i + 1; else hi = i;
  }
  if (!lo) return;
  const [start, a] = points[lo - 1];
  if (lo === points.length || (kind !== "position" && kind !== "rotation")) return a;
  const [end, b] = points[lo];
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return a;
  const span = Math.min(end - start, step);
  if (span <= 0 || time <= end - span) return a;
  const f = 1 - (end - time) / span;
  if (a.length === 3 && b.length === 3) {
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])];
  }
  if (a.length !== 4 || b.length !== 4) return a;
  // Interpolate the shortest arc, including antipodal quaternion samples.
  const dot = a.reduce((sum, v, i) => sum + v * b[i], 0);
  const angle = Math.acos(Math.min(1, Math.abs(dot)));
  const blend = (weight: number) => angle < 1e-5 ? weight : Math.sin(weight * angle) / Math.sin(angle);
  const k = blend(1 - f), l = (dot < 0 ? -1 : 1) * blend(f);
  return [k * a[0] + l * b[0], k * a[1] + l * b[1], k * a[2] + l * b[2], k * a[3] + l * b[3]];
}


// Counts are based on the source channels, before a binding fans out to
// multiple target meshes. IDs in different frames remain distinct.
export function uniqueStates(readings: Reading[]) {
  const states = new Map<string, Reading>();
  for (const item of readings) if (item.channel.kind === "state") states.set(item.id, item);
  return Array.from(states.values());
}

export function equipmentAt(states: Reading[], seconds: number) {
  let total=0, working=0, blocked=0, failed=0;
  for (const {channel,step} of states) {
    const value=valueAt(channel,seconds,step);
    if (value===undefined) continue;
    total++;
    if (value==="working") working++;
    if (value==="blocked") blocked++;
    if (value==="failed") failed++;
  }
  return {total,working,blocked,failed};
}

// Each count is a safe integer, but their sum need not be one.
export function outletTotal(outputs: {count:number}[]) {
  return outputs.reduce((n,output)=>n+BigInt(output.count),BigInt(0));
}

// Follow confirmed outgoing edges only. Stop at a branch or the first
// non-blocked object. Connectivity alone cannot establish a root cause.
export function downstreamStates(source: Reading, readings: Reading[], time: number) {
  const { frame, device } = source;
  const devices = new Map(frame.objects.map(d => [d.id, d]));
  const states = new Map(uniqueStates(readings).filter(r => r.frame === frame)
    .map(r => [r.device.id, valueAt(r.channel, time, r.step)]));
  const edges = new Map<string, Set<string>>();
  for (const {from, to} of frame.topology?.edges ?? []) {
    if (!edges.has(from)) edges.set(from, new Set());
    edges.get(from)!.add(to);
  }
  const seen = new Set([device.id]);
  const rows = [];
  let from = device.id;
  while (edges.has(from)) {
    const next = edges.get(from)!;
    const previousLength = rows.length;
    for (const id of next) {
      const target = devices.get(id);
      if (!target || seen.has(id)) continue;
      rows.push({ device: target, state: states.get(id), branch: next.size > 1 });
      seen.add(id);
    }
    const last = rows[previousLength];
    if (!last || last.branch || last.state !== "blocked") break;
    from = last.device.id;
  }
  return rows;
}

export const durationStates = ["working", "blocked", "idle", "occupied", "setup", "paused", "failed"] as const;
export type StateSeconds = Record<typeof durationStates[number], number>;

// State channels are change points. The final value holds until the controller stops.
// Without the initial sample there is no complete time budget for this device.
export function stateSeconds(channel: DynamicChannel | undefined, end: number): StateSeconds | undefined {
  if (!channel || channel.kind !== "state" || channel.points[0]?.[0] !== 0 || !Number.isFinite(end) || end <= 0) return;
  const totals: StateSeconds = { working:0, blocked:0, idle:0, occupied:0, setup:0, paused:0, failed:0 };
  for (const [i, [start, value]] of channel.points.entries()) {
    const stop = channel.points[i+1]?.[0] ?? end;
    if (typeof value !== "string" || !Object.hasOwn(totals, value) ||
        !Number.isFinite(stop) || stop < start || stop > end) return;
    totals[value as keyof StateSeconds] += stop - start;
  }
  return totals;
}
