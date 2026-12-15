import { atTime, describeLine, DWELL, presets, SHIFT, stations, type Id, type Run, type Settings } from "./line";

const keys = ["baseline", "placer-fast", "joint-fast", "aoi-stop"];
const fields = ["placer", "aoi", "capacity", "stop"] as const;
function check(condition: unknown): asserts condition {
  if (!condition) throw new Error("Invalid Plant recording");
}
function seconds(field: string) {
  if (field === "") return Infinity;
  check(/^\d{1,5}$/.test(field) && Number(field) <= SHIFT);
  return Number(field);
}
function columns() {
  return Object.fromEntries(stations.map(({ id }) => [id, [] as number[]])) as Record<Id, number[]>;
}
function readEvents(csv: string, settings: Settings): Run {
  const desc = describeLine(settings);
  const start = columns(), finish = columns(), release = columns();
  const lines = csv.trimEnd().split(/\r?\n/);
  check(lines.shift() === "board_id,station,entered_s,finished_s,released_s" && lines.length <= 16000);
  for (const line of lines) {
    const row = line.split(",");
    const [serial, name, entry, done, freed] = row;
    const id = stations.find(s => s.id === name)?.id;
    check(id && row.length === 5 && serial === String(start[id].length + 1));
    const a = seconds(entry), b = seconds(done), c = seconds(freed);
    check(Number.isFinite(a) && a < b && b <= c);
    const capacity = id === "buffer" ? settings.capacity : id === "reflow" ? 5 : 1;
    const previous = start[id].length - 1;
    if (previous >= 0) {
      check(a > start[id][previous] && b >= finish[id][previous] && c >= release[id][previous]);
      if (id === "reflow") check(a - start[id][previous] >= 18);
    }
    if (previous + 1 >= capacity) check(a >= release[id][previous + 1 - capacity]);
    if (id === "reflow") check(b === c && b === (a + DWELL <= SHIFT ? a + DWELL : Infinity));
    if (id === "unloader") check(b === c);
    start[id].push(a);
    finish[id].push(b);
    release[id].push(c);
  }
  check(start.loader[0] === 0);
  for (let i = 1; i < stations.length; i++) {
    const before = release[stations[i-1].id], arrivals = start[stations[i].id];
    check(before.filter(Number.isFinite).length === arrivals.length && arrivals.every((t, j) => t === before[j]));
  }
  const total = finish.unloader.filter(Number.isFinite).length;
  check(total > 0);
  return { ...desc, start, finish, total };
}

// Files stay in browser memory. The digest checks integrity, not the identity of a sender.
export async function importRecording(file: File): Promise<Run[]> {
  check(file.size <= 4 * 1024 * 1024);
  const data = JSON.parse(await file.text());
  check(data?.format === "smt-plant-v1" && Array.isArray(data.runs) && data.runs.length === keys.length);
  let batch: string | undefined;
  return Promise.all(keys.map(async (key, index) => {
    const item = data.runs[index];
    check(item?.source === "Plant Simulation" && item.scenario === key && item.simTime === SHIFT);
    check(typeof item.runId === "string" && /^\d{8}-\d{6}-[0-9a-f]{6}-/.test(item.runId));
    batch ??= item.runId.slice(0, 22);
    check(item.runId === batch + "-" + key && /^[0-9a-f]{64}$/i.test(item.modelSha256));
    check(item.modelSha256 === data.runs[0].modelSha256 && item.version === data.runs[0].version && typeof item.csv === "string");
    check(typeof item.version === "string" && /^\d+(\.\d+){1,4}$/.test(item.version));
    check(typeof item.exportedAt === "string" && Number.isFinite(Date.parse(item.exportedAt)));
    const settings = presets[index].settings;
    check(fields.every(k => item.settings?.[k] === settings[k]));
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(item.csv));
    const digest = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,"0")).join("");
    check(digest === item.csvSha256.toLowerCase());
    const run = readEvents(item.csv, settings);
    const end = atTime(run, SHIFT);
    check(item.out === run.total && item.drainCount === run.total && item.loaded === end.loaded && item.inLine === end.inLine);
    check(stations.every(({id}) => item.nativeWip[id] === end.count[id]));
    return {...run, recording:{runId:item.runId, version:item.version, exportedAt:item.exportedAt,
      modelSha256:item.modelSha256, csvSha256:digest}};
  }));
}
