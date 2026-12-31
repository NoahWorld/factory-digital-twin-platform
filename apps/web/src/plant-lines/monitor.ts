import type { DynamicChannel, DynamicValue, Dynamics, Frame, Run } from "./model";

export type Source = "monitor" | "demo";
export type Point = Pick<DynamicChannel,"frameId"|"objectId"|"kind"> & { value: DynamicValue; masked?:boolean; quality?: "good" | "bad" | "uncertain" };
export type Sample = { at: string; source: Source; encrypted?:boolean; restricted?:boolean; points: Point[] };
export type Segment = { id: string; from: string; to: string; count: number; source: Source };
export type Samples = { samples: Sample[]; truncated?: boolean };
export type Clip = { run: Run; start: number; end: number };

export function isClipValid(run: Run, start: number, end: number) {
  return Number.isFinite(start) && start >= 0 && start < end && end <= (run.result?.scopes[0]?.completedAt ? run.result.scopes[0].seconds : run.seconds);
}

export function filterRuns(runs: Run[], text: string, status: string, frame: string, from: string, to: string) {
  const key = text.trim().toLowerCase();
  // Build local calendar boundaries independently so DST days can be 23 or 25 hours.
  const start = from ? Date.parse(from + "T00:00:00") : -Infinity;
  const end = to ? Date.parse(to + "T23:59:59.999") : Infinity;
  return runs.filter(r => (!status || (r.stage === "cancelled" ? r.stage : r.status) === status) && (!frame || r.frameId === frame) &&
    Date.parse(r.createdAt) >= start && Date.parse(r.createdAt) <= end &&
    (!key || r.name?.toLowerCase().includes(key) || r.id.toLowerCase().includes(key) || (!r.changes.length && "基线方案".includes(key)) ||
      r.changes.some(c => c.objectId.toLowerCase().includes(key) || c.key.toLowerCase().includes(key))));
}

export function makeTimeline(data: Sample[], source: Source, from = -Infinity, to = Infinity) {
  const frames = data.flatMap(sample => {
    const at = Date.parse(sample.at);
    return sample.source === source && at >= from && at <= to ? [{ sample, at }] : [];
  }).sort((a,b) => a.at - b.at);
  const ticks = frames.map(({at}) => (at - frames[0].at) / 1000);
  return { frames, ticks, duration: ticks[ticks.length - 1] ?? 0 };
}

export function frameAt(ticks: number[], seconds: number) {
  let lo = 0, hi = ticks.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ticks[mid] <= seconds) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

// A missing point in a full snapshot must not inherit an older value.
export function snapshotData(sample?: Sample): Dynamics[] {
  return sample ? [{ step: 1, channels: sample.points.filter(p=>!p.masked && (p.quality === undefined || p.quality === "good")).map(({value,...point}) => ({
    ...point, points: [[0, value]],
    ...(point.kind === "rotation" ? { relativeRotation:true } : {}),
  })) }] : [];
}

// Only the local generator omits non-equipment objects. Actual PLC values
// and archived samples always retain their original bindings.
const nonEquipment = new Set(["EventController","Comment","DataTable","Display","Method","Frame",
  "Button","Dialog","Chart","Variable","Connector","TextBox","CheckBox","DropDownList"]);

export function demoData(frames: Frame[], now: number): Sample {
  const points: Point[] = [];
  const states = ["working","working","idle","working","blocked","setup"];
  for (const frame of frames) {
    for (const obj of frame.objects) {
      if (points.length >= 3000) break;
      if (nonEquipment.has(obj.type)) continue;
      const index = points.length / 2;
      const phase = Math.floor((now + index % 5 * 400) / 2000) + index;
      const owner = { frameId: frame.id, objectId: obj.id };
      points.push({ ...owner, kind:"state", value:states[phase % states.length] },
        { ...owner, kind:"count", value:Math.floor(phase / 3) % 10000 });
    }
  }
  return { source:"demo", at:new Date(now).toISOString(), points };
}

export function csv(rows: (string | number)[][]) {
  return "\ufeff" + rows.map(row => row.map(cell => {
    const safe = typeof cell === "string" && /^\s*[=+@-]/.test(cell) ? "'" + cell : String(cell);
    return '"' + safe.replaceAll('"','""') + '"';
  }).join(",")).join("\r\n");
}
