export type Parameter = { key: string; value: string; unit?: string; editable?: boolean };
export type Device = {
  id: string;
  name: string;
  label?: string;
  type: string;
  position?: [number, number, number];
  parameters: Parameter[];
};
export type Topology = {
  nodes: { id: string; x: number; y: number }[];
  edges: { from: string; to: string }[];
};
export type Frame = {
  topology?: Topology;
  id: string;
  name: string;
  path: string;
  parentId?: string;
  controller?: boolean;
  hasModel: boolean;
  warning?: string;
  objects: Device[];
};
export type Job = {
  status: "queued" | "processing" | "ready" | "failed";
  stage: string;
  message: string;
  createdAt: string;
};
export type Version = Job & { version: number; fileName: string };
export type PlantProject = Version & { acceptsOrders?: boolean; orderSourcesScanned?: boolean; orderSources?: import("./orders").OrderSource[]; acceptsTopology?: boolean; id: string; name: string; projectRole: string | null; frames?: Frame[] };
export type ProjectDetail = { project: PlantProject; versions: Version[] };
export type PlantRoute = { demo?: "u2"; project?: string; version?: number; frame?: string; startTree?: string };
export type FlowStep = {index:number;kind:string;value?:number;parent?:number;slot?:number;op?:string;until?:boolean;frameId?:string;objectId?:string;message?:string};
export type PlantSlot = {index:number;kind:string;value:number;frameId?:string;objectId?:string};
export type Change = { frameId: string; objectId: string; key: string; value: number;
  treeId?:string; outletId?:string; steps?:FlowStep[]; slots?:PlantSlot[] };
export type Output = { frameId: string; objectId: string; count: number };
export type Mover = {
  kind: "worker" | "transporter";
  poses: [seconds: number, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number][];
};
export type Replay = {
  step: number;
  tracks: { id: number; points: [start: number, end: number, frameId: string, objectId: string][]; mover?: Mover }[];
};
export type DynamicKind = "display" | "variable" | "chart" | "state" | "count" | "position" | "rotation" | "visible";
export type DynamicValue = number | string | boolean | [number, number, number] | [number, number, number, number];
export type DynamicChannel = {
  relativeRotation?: boolean;
  binding?: import("./bindings").Binding;
  frameId: string;
  objectId: string;
  kind: DynamicKind;
  points: [seconds: number, value: DynamicValue][];
};
export type Dynamics = { step: number; channels: DynamicChannel[] };
export type SmtLineReport = {
  frameId: string;
  products: { product:number; planned:number; fed:number; good:number; rejected:number;
    printRejects:number; placementRejects:number }[];
  stations: { objectId:string; working:number; waiting:number; blocking:number;
    pausing:number; stopped:number; count:number }[];
};
export type Result = {
  scopes: { frameId: string; seconds: number; completedAt?: number; outputs: Output[]; smtLines?: SmtLineReport[]; replay?: Replay; dynamics?: Dynamics }[];
  warnings: string[];
};
export type Run = Job & {
  name?: string;
  revision?: number;
  saved?: boolean;
  draftUntil?: string;
  live?: boolean;
  speed?: number;
  paused?: boolean;
  clockRevision?: number;
  clockApplied?: number;
  id: string;
  projectId: string;
  version: number;
  frameId: string;
  seconds: number;
  changes: Change[];
  result?: Result;
};

export function lineHref(route: PlantRoute) {
  if (route.demo) return "#/plant-lines?demo=u2";
  const query = new URLSearchParams();
  if (route.project) query.set("project", route.project);
  if (route.version) query.set("version", String(route.version));
  if (route.frame && route.frame !== "all") query.set("frame", route.frame);
  if (route.project && route.startTree) query.set("startTree",route.startTree);
  return "#/plant-lines" + (query.size ? "?" + query : "");
}

export function readPlantRoute(hash: string): PlantRoute | null {
  const match = hash.match(/^#\/plant-lines(?:\?([^#]*))?$/);
  if (!match) return null;
  const q = new URLSearchParams(match[1]);
  if (q.has("demo")) return q.size === 1 && q.get("demo") === "u2" ? { demo: "u2" } : null;
  const project = q.get("project") || undefined;
  const frame = q.get("frame") || undefined;
  const version = q.has("version") ? Number(q.get("version")) : undefined;
  if ((version !== undefined && !(Number.isSafeInteger(version) && version > 0))
    || q.has("line") || (!project && (frame || version))
    || [project, frame].some(id => id && (id === "." || id === ".." || /[\\/\u0000-\u001f]/.test(id)))) return null;
  const startTree=q.get("startTree");
  if(q.has("startTree") && (!project || !startTree || !/^[a-zA-Z0-9_-]{1,80}$/.test(startTree)))return null;
  return { project, version, frame, ...(startTree?{startTree}:{}) };
}

export function projectPath(id?: string) {
  return "/api/v1/plant-projects" + (id ? "/" + encodeURIComponent(id) : "");
}

export function glbPath(project: PlantProject, frame: Frame) {
  return projectPath(project.id) + "/versions/" + project.version + "/frames/" + encodeURIComponent(frame.id) + "/model.glb";
}

export function sppName(fileName: string) {
  return fileName.slice(0, -4).trim().slice(0, 120);
}

export function validateSpp(file: Pick<File, "name" | "size">) {
  if (!/^.+\.spp$/i.test(file.name) || !file.name.slice(0, -4).trim() || file.name.length > 240
    || /[\\/:\u0000-\u001f]/.test(file.name)) return "请选择 Plant Simulation 的 .spp 工程文件。";
  if (!file.size) return "文件为空，请重新选择。";
  if (file.size > 100 * 1024 * 1024) return "单个 SPP 文件不能超过 100 MiB。";
  return null;
}

export const pending = (v: Job) => v.status === "queued" || v.status === "processing";
export const canWriteProject = (admin: boolean, role: string | null) => admin || role === "owner" || role === "editor";
export const toWorld = ([x, y, z]: [number, number, number]): [number, number, number] => [x, z, -y];

const parameterLabels = new Map([
  ["ProcTime", "加工时间"], ["SetupTime", "准备时间"], ["Number", "投料数量"],
  ["Interval", "投料间隔"], ["Capacity", "容量"], ["Length", "长度"], ["Speed", "速度"],
]);

export function parameterLabel(key: string) {
  if(key==="BehaviorProgram")return "Plant 行为树";
  if(key==="BehaviorFlow")return "行为树 · 供料控制";
  return parameterLabels.get(key) ?? key;
}

// The same timer must not be restarted by each polling response.
export function queueDelay(v: Pick<Version, "createdAt">, now: number) {
  const since = Date.parse(v.createdAt);
  const elapsed = Number.isFinite(since) ? Math.max(0, now - since) : 0;
  return Math.max(0, 30000 - elapsed);
}

export function needsLines(project: PlantProject) {
  return project.status === "ready" && !!project.frames?.length && project.frames.every(f => !f.topology);
}

export function needsRecognition(project: PlantProject) {
  return project.status === "ready" && !!project.frames &&
    project.frames.every(frame => !Object.hasOwn(frame, "controller"));
}

// Older manifests can mark a numeric value read-only merely because the
// station has a control script. The worker verifies each write on a copy.
export function canChange(device: Device, p: Parameter) {
  return parameterLabels.has(p.key) && (p.key !== "Number" || device.type === "Source")
    && typeof p.value === "string" && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(p.value.trim())
    && Number.isFinite(Number(p.value)) && device.parameters.filter(item => item.key === p.key).length === 1;
}

export function stripParameter(device: Device, preferred?: string) {
  const options = device.parameters.filter(p => canChange(device, p));
  return options.find(p => p.key === preferred) ?? options.find(p => p.key === "ProcTime") ?? options[0];
}

export function parameterError(key: string, value: string) {
  if (key === "Number" && value.trim() === "-1") return "";
  const n = Number(value);
  if (!/^\d+(?:\.\d+)?$/.test(value.trim()) || !Number.isFinite(n) || n > 1_000_000) return "请输入 0 至 1,000,000 的数值";
  if (key === "Number" && !Number.isInteger(n)) return "请输入非负整数，或用 -1 表示不限";
  if (key === "Capacity" && (n <= 0 || !Number.isInteger(n))) return "请输入正整数";
  if (["Length", "Speed"].includes(key) && n <= 0) return "必须大于 0";
  return "";
}

export function scopeFrames(frames: Frame[], id: string): Frame[] {
  if (id === "all") {
    const executable = frames.filter(f => controllerFor(frames, f.id));
    return executable.length ? executable : frames;
  }
  const selected = new Set([id]);
  // Source ordering is arbitrary. Walk parent links once per child and tolerate cycles.
  const children = new Map<string, string[]>();
  for (const frame of frames) {
    if (frame.parentId) {
      const siblings = children.get(frame.parentId) ?? [];
      siblings.push(frame.id);
      children.set(frame.parentId, siblings);
    }
  }
  for (const parent of selected) {
    for (const child of children.get(parent) ?? []) selected.add(child);
  }
  return frames.filter(f => selected.has(f.id));
}

export function controllerFor(frames: Frame[], id: string) {
  const visited = new Set<string>();
  let target = frames.find(f => f.id === id);
  while (target && !visited.has(target.id)) {
    if (target.controller) return target;
    visited.add(target.id);
    const parent = target.parentId;
    target = frames.find(f => f.id === parent);
  }
}

// Labels are optional and may be shared. Keep Plant names and IDs for identity.
export function deviceLabel(device: Device) {
  return device.label?.trim() || device.name;
}

export function deviceTitle(device: Device) {
  const label = deviceLabel(device);
  return label === device.name ? label : label + "（" + device.name + "）";
}

export function deviceKey(frame: Frame, device: Device) {
  return JSON.stringify([frame.id, device.id]);
}

export function parameterKey(frame: Frame, device: Device, parameter: Parameter) {
  return JSON.stringify([frame.id, device.id, parameter.key]);
}

export type Draft = { frame: Frame; device: Device; parameter: Parameter; text: string };
export function collectChanges(drafts: Draft[], frames: Frame[]) {
  const scope = new Set(frames.map(f => f.id));
  const items = drafts.filter(d => scope.has(d.frame.id) && canChange(d.device, d.parameter));
  const errors = items.map(d => parameterError(d.parameter.key, d.text));
  const changes = items.map(({ frame, device, parameter, text }) => ({
    frameId: frame.id, objectId: device.id, key: parameter.key, value: Number(text),
  }));
  return { changes, items, errors, valid: !errors.some(Boolean) && changes.length <= 500 };
}

// The order in which fields were edited does not change the simulation.
export function runBody({ version, frameId, seconds, changes }: Pick<Run, "version" | "frameId" | "seconds" | "changes">) {
  const ordered = changes.map(({ frameId, objectId, key, value,treeId,outletId,steps,slots }) => ({
    frameId, objectId, key, value, ...(key==="BehaviorProgram"?{
      treeId,slots:slots?.map(({index,kind,value,frameId,objectId})=>({index,kind,value,frameId,objectId})),
      steps:steps?.map(({index,parent,kind,slot,value,op,until,frameId,objectId,message})=>
        ({index,parent,kind,slot,value,op,until,frameId,objectId,message}))
    }:key==="BehaviorFlow"?{
      treeId,outletId,steps:steps?.map(({index,kind,value})=>({index,kind,value}))
    }:{})
  }));
  ordered.sort((a, b) => {
    const left = JSON.stringify([a.frameId, a.objectId, a.key]);
    const right = JSON.stringify([b.frameId, b.objectId, b.key]);
    return left < right ? -1 : left > right ? 1 : 0;
  });
  return JSON.stringify({ version, frameId, seconds, changes: ordered });
}

export function runSummary(run?: Run) {
  if (run?.status !== "ready" || !run.result) return;
  const { scopes } = run.result;
  // An unfinished run is not a forecast for the requested interval.
  const complete = scopes.length > 0 && scopes.every(scope => scope.seconds === run.seconds || scope.completedAt===scope.seconds);
  const replay = scopes.flatMap(s => s.replay?.tracks.some(t => t.points.length) ? [s.replay] : []);
  const dynamics = scopes.flatMap(s => s.dynamics?.channels.length ? [s.dynamics] : []);
  return {
    complete, outputs: complete ? scopes.flatMap(s => s.outputs) : [],
    replay: complete ? replay : [], dynamics: complete ? dynamics : [],
  };
}

// Keep actual counts from an intentional stop separate from a full forecast.
export function programEnd(run?:Run) {
  if (run?.status!=="ready" || !run.result || !run.changes.some(c=>c.key==="BehaviorProgram")) return;
  return run.result.scopes.find(scope=>scope.seconds<run.seconds);
}

export function comparable(a: Run, b: Run) {
  return a.id !== b.id && a.projectId === b.projectId && a.version === b.version
    && a.frameId === b.frameId && a.seconds === b.seconds && a.status === "ready" && b.status === "ready";
}

// Never turn a missing drain into zero, or combine counts from different controllers.
export function compareOutput(base: Result, scope: Result["scopes"][number], output: Output) {
  const original = base.scopes.find(s => s.frameId === scope.frameId && s.seconds === scope.seconds)
    ?.outputs.find(o => o.frameId === output.frameId && o.objectId === output.objectId);
  if (original) return { original: original.count, delta: output.count - original.count };
}

// The simulation scope may contain several independent coordinate systems.
// Show one real frame at a time and prefer the populated assembly over an empty shell.
export function displayFrame(frames: Frame[], preferred?: string) {
  const explicit = frames.find(f => f.id === preferred);
  if (explicit && (explicit.hasModel || explicit.topology?.nodes.length || explicit.objects.some(o => o.position))) return explicit;
  let best: Frame | undefined;
  let bestView = -1;
  let bestEditable = -1;
  let bestPlaced = -1;
  for (const frame of frames) {
    const placed = frame.topology?.nodes.length ?? frame.objects.filter(o => o.position).length;
    const editable = frame.objects.filter(o => stripParameter(o)).length;
    const view = frame.hasModel ? 3 : frame.topology?.nodes.length ? 2 : placed ? 1 : 0;
    if (view < bestView || (view === bestView && editable < bestEditable)) continue;
    if (view === bestView && editable === bestEditable && placed <= bestPlaced) continue;
    best = frame;
    bestView = view;
    bestEditable = editable;
    bestPlaced = placed;
  }
  return best;
}

export function completionClock(seconds:number) {
  const ms=Math.round(seconds*1000);
  return (ms<1000?"00:00:00":durationClock(Math.floor(ms/1000)))+"."+String(ms%1000).padStart(3,"0");
}

export function durationClock(value: number) {
  if (!Number.isInteger(value) || value < 1 || value > 86400) return "--:--:--";
  return [Math.floor(value / 3600), Math.floor(value / 60) % 60, value % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
}

export function restorePlan(frames: Frame[], plan: Pick<Run, "frameId" | "changes">) {
  const active = scopeFrames(frames, plan.frameId);
  const next: Record<string, Draft> = {};
  for (const item of plan.changes) {
    const frame = active.find(f => f.id === item.frameId);
    const device = frame?.objects.find(d => d.id === item.objectId);
    const parameter = device?.parameters.find(p => p.key === item.key);
    if (!frame || !device || !parameter || !canChange(device, parameter)) return;
    // Number.toString uses exponent notation below 1e-6, which the decimal form rejects.
    const text = String(item.value).replace(/^(\d)(?:\.(\d+))?e-(\d+)$/, (_, digit, tail, power) =>
      "0." + "0".repeat(Number(power)-1) + digit + (tail ?? ""));
    const key = parameterKey(frame, device, parameter);
    if (parameterError(item.key, text) || next[key]) return;
    next[key] = { frame, device, parameter, text };
  }
  return next;
}
