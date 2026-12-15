// Units: metres, seconds, one PCB per workpiece. Shared by GLB generation and the web player.
export const stations = [
  { id: "loader", label: "上板机", name: "LOADER", width: 1.42, cycle: 8, detail: "料框升降，推杆将裸板送入输送轨道。" },
  { id: "printer", label: "锡膏印刷", name: "PRINTER", width: 1.72, cycle: 15, detail: "钢网对位后，刮刀往复运动，将锡膏印到焊盘。" },
  { id: "spi", label: "SPI 检测", name: "SPI", width: 1.38, cycle: 12, detail: "扫描印刷后的焊盘，检查锡膏覆盖情况。" },
  { id: "placer", label: "高速贴片", name: "MOUNTER", width: 2.65, cycle: 30, detail: "贴装头往返于供料器与电路板，逐组拾取、贴装元件。" },
  { id: "buffer", label: "缓存机", name: "BUFFER", width: 1.14, cycle: 4, detail: "先进先出。下游未放行时暂存板件，满载后阻塞贴片机。" },
  { id: "reflow", label: "回流焊", name: "REFLOW", width: 4.45, cycle: 18, detail: "多板连续过炉。单板在炉内停留 90 秒，最短进板间隔 18 秒。" },
  { id: "aoi", label: "AOI 检测", name: "AOI", width: 1.46, cycle: 24, detail: "相机逐区扫描焊点。停检期间暂停作业，恢复后继续处理。" },
  { id: "unloader", label: "下板机", name: "UNLOADER", width: 1.42, cycle: 8, detail: "推杆将完成检测的板件送入料框，入框完成后计入产出。" },
] as const;
export type Station = typeof stations[number];
export type Id = Station["id"];
type Row<T> = Record<Id, T>;
function byStation<T>(make: (station: Station) => T): Row<T> {
  return Object.fromEntries(stations.map(s => [s.id, make(s)])) as Row<T>;
}
export const length = stations.reduce((sum, s) => sum + s.width, 0);
export const centers = byStation(s => stations.slice(0, stations.indexOf(s)).reduce((x, p) => x + p.width, -length / 2) + s.width / 2);
export const SHIFT = 8 * 3600;
export const STOP_TIME = 30 * 60;
export const DWELL = 90;
export const phases = { active: "作业中", idle: "待板", blocked: "阻塞", stopped: "停检" };
export const limits = { placer: [12, 45], aoi: [14, 40], capacity: [1, 8], stop: [0, 30] } as const;
export type Settings = Record<keyof typeof limits, number>;
export function sameSettings(a: Settings, b: Settings) {
  return (Object.keys(limits) as (keyof Settings)[]).every(k => a[k] === b[k]);
}
export const baseline: Settings = { placer: 30, aoi: 24, capacity: 5, stop: 0 };
export const presets = [
  { name: "基准产线", settings: baseline },
  { name: "贴片提速", settings: { ...baseline, placer: 15 } },
  { name: "协同提速", settings: { ...baseline, placer: 15, aoi: 20 } },
  { name: "检测停机", settings: { ...baseline, stop: 10 } },
];

export function describeLine(input: Settings) {
  for (const key of Object.keys(limits) as (keyof Settings)[]) {
    const [min, max] = limits[key];
    if (!Number.isInteger(input[key]) || input[key] < min || input[key] > max) throw new RangeError("无效仿真参数 " + key);
  }
  const settings = { ...input };
  const cycles = byStation(s => s.id === "placer" || s.id === "aoi" ? settings[s.id] : s.cycle);
  const bottleneck = stations.reduce((a, b) => cycles[a.id] > cycles[b.id] ? a : b).id;
  const limiting = stations.filter(s => cycles[s.id] === cycles[bottleneck]).map(s => s.id);
  const stopEnd = STOP_TIME + settings.stop * 60;
  return { settings, cycles, bottleneck, limiting, stopEnd };
}

export function simulate(input: Settings) {
  const { settings, cycles, bottleneck, limiting, stopEnd } = describeLine(input);
  const start = byStation(() => [] as number[]);
  const finish = byStation(() => [] as number[]);
  const out = finish.unloader;
  // A downstream admission releases the upstream resource. Reserve the outlet before
  // entering the oven so no board can wait inside a hot zone during a planned stop.
  for (let i = 0; (start.loader[i - 1] ?? 0) < SHIFT; i++) {
    const available = (id: Id) => start[id][i - 1] ?? 0;
    start.loader.push(available("printer"));
    const process = (id: Id) => finish[id].push(start[id][i] + cycles[id]);
    process("loader");
    start.printer.push(Math.max(finish.loader[i], available("spi")));
    process("printer");
    start.spi.push(Math.max(finish.printer[i], available("placer")));
    process("spi");
    start.placer.push(Math.max(finish.spi[i], available("buffer")));
    process("placer");
    start.buffer.push(Math.max(finish.placer[i], start.reflow[i - settings.capacity] ?? 0));
    process("buffer");
    const earliest = Math.max(finish.buffer[i], i ? available("reflow") + cycles.reflow : 0);
    let inspection = Math.max(earliest + DWELL, finish.aoi[i - 1] ?? 0);
    if (inspection >= STOP_TIME && inspection < stopEnd) inspection = stopEnd;
    start.reflow.push(inspection - DWELL);
    finish.reflow.push(inspection);
    start.aoi.push(inspection);
    const interrupted = inspection < STOP_TIME && inspection + cycles.aoi > STOP_TIME;
    finish.aoi.push(inspection + cycles.aoi + (interrupted ? settings.stop * 60 : 0));
    start.unloader.push(finish.aoi[i]); // unloading always faster than AOI
    process("unloader");
  }
  return { settings, cycles, bottleneck, limiting, start, finish, stopEnd, total: passed(out, SHIFT) };
}
export type Run = ReturnType<typeof simulate> & {
  recording?: {runId:string; version:string; exportedAt:string; modelSha256:string; csvSha256:string};
};

function passed(events: number[], t: number) {
  let lo = 0, hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (events[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function atTime(run: Run, t: number) {
  const entered = byStation(s => passed(run.start[s.id], t));
  const out = passed(run.finish.unloader, t);
  const first = byStation(s => {
    const next = stations[stations.indexOf(s) + 1];
    return next ? entered[next.id] : out;
  });
  const count = byStation(s => entered[s.id] - first[s.id]);
  const state = byStation<keyof typeof phases>(({ id }) => {
    if (id === "aoi" && t >= STOP_TIME && t < run.stopEnd) return "stopped";
    if (count[id] === 0) return "idle";
    if (run.finish[id][first[id]] <= t && (id !== "buffer" || count[id] === run.settings.capacity)) return "blocked";
    return "active";
  });
  return { t, first, count, state, out, loaded: entered.loader, inLine: entered.loader - out };
}
export type Snapshot = ReturnType<typeof atTime>;

// A loading request reserves one return trip. Requests before its departure
// share the trip. Use confirmed entries so idle time and rewinds are repeatable.
export function agvTime(entries: readonly number[], frame: Pick<Snapshot,"loaded"|"t">) {
  if (!frame.loaded) return 0;
  const trip=30;
  let departure=entries[0];
  for (let i=1; i<frame.loaded; i++) {
    if (entries[i]>departure) departure=Math.max(entries[i],departure+trip);
  }
  const age=frame.t-departure;
  return age<0 ? age+trip : age>=trip ? 0 : age;
}

const oven = stations.find(s=>s.id==="reflow")!;
export const slots = stations.length - 2 + limits.capacity[1] + Math.ceil(DWELL / oven.cycle);
export const TRANSFER = 2;
export function boards(run: Run, frame: Snapshot) {
  const poses = [];
  const ovenStart = centers.reflow - oven.width / 2 + .25;
  const ovenEnd = centers.reflow + oven.width / 2 - .25;
  // Immediately after a board is released, the stack descends one slot over
  // 0.8 seconds. Indices change at the event, physical positions remain continuous.
  const release = run.start.reflow[frame.first.buffer-1];
  const lift = release===undefined ? 0 : Math.max(0, 1 - (frame.t-release)/.8);
  for (const [i, {id}] of stations.entries()) {
    for (let k = 0; k < frame.count[id]; k++) {
      const serial = frame.first[id] + k;
      const age = frame.t - run.start[id][serial];
      const source = i === 0 ? centers.loader - .32 : id === "aoi" ? ovenEnd : centers[stations[i-1].id];
      const progress = Math.min(1, age / TRANSFER);
      let x = source + (centers[id] - source) * progress;
      if (id === "reflow") {
        x = age < TRANSFER ? source + (ovenStart - source) * progress : ovenStart + (ovenEnd - ovenStart) * (age - TRANSFER) / (DWELL - TRANSFER);
      }
      const y = .999 + (id === "buffer" ? (k+lift) * .066 * progress : 0);
      poses.push({ serial, x, y, mounted: i > 3 || (id === "placer" && age >= run.cycles.placer * .75) });
    }
  }
  return poses;
}

export function traceBoard(run: Run, t: number) {
  // Near shift end select the last board that actually finishes this shift.
  const serial = Math.min(run.total - 1, Math.max(0, passed(run.start.loader, t) - 1));
  return { serial, start: run.start.loader[serial], end: run.finish.unloader[serial] };
}
export type Trace = ReturnType<typeof traceBoard>;
export function traceStation(run: Run, trace: Trace, t: number): Id {
  let id: Id = "loader";
  for (const s of stations) {
    if ((run.start[s.id][trace.serial] ?? Infinity) > t) break;
    id = s.id;
  }
  return id;
}
