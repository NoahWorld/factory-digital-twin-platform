import { request } from "../api";
import { valueAt } from "../plant-lines/dynamics";
import { projectPath, type Frame, type PlantProject, type ProjectDetail, type Result, type Run } from "../plant-lines/model";
import { bottlingTemplate, type BatchCounts } from "./bottling";
import { encodeRunPoint, fetchRun, numericSample, validTimeline } from "./run-inputs";
import type { TreeDoc } from "./runtime";

export const counters = ["投入", "在制", "出货"] as const;
type Scope = Result["scopes"][number];
export type BatchLink = { project: string; version: number; run: string; at: number | null };

// Only the bundled line has these meter semantics. Other SPP files use explicit bindings.
export function bottlingFrame(project: PlantProject) {
  const candidates = project.frames?.filter(frame => frame.name === "Bottling" &&
    frame.objects.some(o => o.name === "EmptyBottles" && o.type === "Source") &&
    frame.objects.some(o => o.name === "Filler") &&
    frame.objects.some(o => o.name === "Dispatch" && o.type === "Drain"));
  return candidates?.length === 1 ? candidates[0] : undefined;
}

// A program can change its mind after starting. Do not infer a fixed batch
// target from the input setting or the first loop in its instruction stream.
export function hasDynamicFeed(frame: Frame,run: Run) {
  const source=frame.objects.find(o=>o.name==="EmptyBottles" && o.type==="Source");
  return !!source && run.changes.some(c=>c.key==="BehaviorProgram" && c.steps?.some(step=>{
    if(step.kind==="feedOne")return step.frameId===frame.id && step.objectId===source.id;
    if((step.kind!=="set" && step.kind!=="add") || step.slot===undefined)return false;
    const slot=c.slots?.[step.slot];
    return slot?.frameId===frame.id && slot.objectId===source.id && slot.kind==="Number";
  }));
}

export function batchTarget(frame: Frame, run: Run) {
  if(hasDynamicFeed(frame,run))return;
  const sources = frame.objects.filter(o => o.name === "EmptyBottles" && o.type === "Source");
  if (sources.length !== 1) return;
  const changes = run.changes.filter(c => c.frameId === frame.id && c.objectId === sources[0].id && c.key === "Number");
  const base = sources[0].parameters.filter(p => p.key === "Number");
  if (changes.length > 1 || (!changes.length && base.length !== 1)) return;
  const quantity = changes.length ? changes[0].value : numericSample(base[0]?.value);
  if(typeof quantity!=="number" || !Number.isSafeInteger(quantity) || quantity< -1)return;
  const flow=run.changes.find(c=>c.frameId===frame.id && c.objectId===sources[0].id && c.key==="BehaviorFlow" && c.steps?.[0]?.kind!=="waitCount");
  return flow?(quantity===-1?flow.value:Math.min(quantity,flow.value)):quantity;
}

export function batchScope(frame: Frame, run: Run) {
  if (run.status !== "ready" || !Number.isFinite(run.seconds) || run.seconds <= 0 ||
      (run.frameId !== "all" && run.frameId !== frame.id) || !run.result?.scopes.length ||
      !run.result.scopes.every(s => s.seconds === run.seconds)) return;
  const scopes = run.result.scopes.filter(s => s.frameId === frame.id);
  return scopes.length === 1 ? scopes[0] : undefined;
}

export function metersFor(frame: Frame, scope: Scope) {
  if (scope.frameId !== frame.id) return;
  const meters = counters.map((_, i) => {
    const objects = frame.objects.filter(o => o.type === "Display" && o.name === "Meter" + i);
    if (objects.length !== 1) return;
    const matches = scope.dynamics?.channels.filter(c => c.frameId === frame.id &&
      c.objectId === objects[0].id && c.kind === "display");
    return matches?.length === 1 && validTimeline(matches[0],scope.seconds) ? matches[0] : undefined;
  });
  const [input, wip, output] = meters;
  if (input && wip && output && new Set(meters.map(m => m?.objectId)).size === 3) {
    return {投入: input, 在制: wip, 出货: output};
  }
}

export function batchValues(meters: ReturnType<typeof metersFor>, at: number): BatchCounts | undefined {
  if (!meters || !Number.isFinite(at) || at < 0) return;
  const values = {} as BatchCounts;
  for (const key of counters) {
    const n = numericSample(valueAt(meters[key], at));
    if (n === undefined || !Number.isSafeInteger(n) || n < 0) return;
    values[key] = n;
  }
  return values;
}

export const continuous = "连续投料，没有固定批次数量";
export const missing = "此记录缺少完整的投入、在制或出货读数";

export function batchHref(run: Run, at: number | null) {
  const q = new URLSearchParams({template:"bottling", project:run.projectId, version:String(run.version), run:run.id});
  if (at !== null) q.set("at",String(at));
  return "#/behavior?" + q;
}

export function parseBatchLink(query: string): BatchLink | undefined {
  const q = new URLSearchParams(query);
  const project = q.get("project"), version = Number(q.get("version")), run = q.get("run");
  const at = q.has("at") ? Number(q.get("at")) : null;
  const valid = (value: string | null): value is string =>
    !!value?.trim() && value.length <= 100 && value !== "." && value !== ".." && !/[\\/\u0000-\u001f]/.test(value);
  if (["template","project","version","run","at"].some(key=>q.getAll(key).length>1)) return;
  if (q.get("template") !== "bottling" || !valid(project) || !valid(run) ||
      !Number.isSafeInteger(version) || version < 1 ||
      (at !== null && (!q.get("at")?.trim() || !Number.isFinite(at) || at < 0))) return;
  return {project,version,run,at};
}

export function linkedBatch(project: PlantProject, run: Run, at: number | null): TreeDoc {
  if (project.id !== run.projectId || project.version !== run.version || project.status !== "ready")
    throw Error("记录与产线版本不匹配");
  const frame = bottlingFrame(project);
  if (!frame) throw Error("该版本未识别到水果灌装线");
  const scope = batchScope(frame,run);
  if (!scope) throw Error("该记录未完整运行，无法复核");
  const target = batchTarget(frame,run);
  if (target === -1) throw Error(continuous);
  if (target === 0) throw Error("本次未安排投料，无需批次复核");
  if (target === undefined) throw Error("无法确认本次投料数量");
  const meters = metersFor(frame,scope);
  if (!meters || (at !== null && at > scope.seconds) || !batchValues(meters,at ?? scope.seconds)) throw Error(missing);
  const doc = bottlingTemplate(target);
  doc.bindings = {};
  for (const key of counters) {
    // Store identifiers only. A deleted record must never become a successful demo run.
    doc.variables[key] = 0;
    doc.bindings[key] = { projectId:project.id, versionId:String(project.version),
      point:encodeRunPoint({runId:run.id,frameId:frame.id,objectId:meters[key].objectId,kind:"display",at}) };
  }
  return doc;
}

export async function loadBatch(link: BatchLink, signal: AbortSignal) {
  const [{project},run] = await Promise.all([
    request<ProjectDetail>(projectPath(link.project)+"?version="+link.version,{signal,cache:"no-store"}),
    fetchRun(link.project,String(link.version),link.run,signal),
  ]);
  if(project.id!==link.project || project.version!==link.version || run.id!==link.run) throw Error("仿真记录已变更");
  return linkedBatch(project,run,link.at);
}
