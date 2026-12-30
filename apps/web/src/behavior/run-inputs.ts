import { request } from "../api";
import { channelId, dynamicLabels, valueAt } from "../plant-lines/dynamics";
import { projectPath, type DynamicChannel, type Run } from "../plant-lines/model";

const prefix = "run:";
const kinds = ["display","variable","count","chart"] as const;
export type RunPoint = {
  runId:string; frameId:string; objectId:string; kind:typeof kinds[number]; at:number|null;
};

function id(value:unknown):value is string {
  return typeof value==="string" && !!value.trim() && !/[\u0000-\u001f]/.test(value);
}
function pathId(value:unknown) {
  return id(value) && value.length<=100 && value!=="." && value!==".." && !/[\\/]/.test(value);
}
export function isRunPoint(point:string) {return point.startsWith(prefix);}

export function decodeRunPoint(point:string):RunPoint|undefined {
  if(!isRunPoint(point)||point.length>512)return;
  try {
    const tuple=JSON.parse(point.slice(prefix.length));
    if(!Array.isArray(tuple)||tuple.length!==5)return;
    const [runId,frameId,objectId,kind,at]=tuple;
    if(pathId(runId)&&id(frameId)&&id(objectId)&&kinds.includes(kind)&&
      (at===null||(Number.isFinite(at)&&at>=0)))return {runId,frameId,objectId,kind,at};
  } catch { /* Invalid imported references may be displayed but must never run. */ }
}

export function encodeRunPoint(p:RunPoint):string {
  if(p.at!==null && !Number.isFinite(p.at))throw Error("仿真取值时刻无效");
  const point=prefix+JSON.stringify([p.runId,p.frameId,p.objectId,p.kind,p.at]);
  if(!decodeRunPoint(point))throw Error("仿真测点绑定无效或超过 512 个字符");
  return point;
}

export function numericSample(value:unknown):number|undefined {
  if(typeof value==="number")return Number.isFinite(value)?value:undefined;
  if(typeof value!=="string" || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()))return;
  const n=Number(value);
  return Number.isFinite(n)?n:undefined;
}

export async function fetchRun(projectId:string,versionId:string,runId:string,signal:AbortSignal):Promise<Run> {
  if(!pathId(projectId)||!pathId(runId)||!/^[1-9]\d*$/.test(versionId)||!Number.isSafeInteger(Number(versionId)))
    throw Error("仿真记录地址无效");
  const {run}=await request<{run:Run}>(projectPath(projectId)+"/runs/"+encodeURIComponent(runId),{signal,cache:"no-store"})
    .catch(()=>{throw Error("无法读取仿真记录，请核对访问权限及记录是否已过期");});
  if(!run || run.projectId!==projectId || run.version!==Number(versionId) || run.id!==runId)
    throw Error("仿真记录与绑定的项目或版本不匹配");
  if(run.status!=="ready" || !Number.isFinite(run.seconds) || run.seconds<=0 ||
    !run.result?.scopes?.length || !run.result.scopes.every(s=>s.seconds===run.seconds))
    throw Error("仿真记录未完整运行");
  return run;
}

export function validTimeline(c:DynamicChannel,end:number) {
  return !!c.points?.length && c.points.every(([t],i)=>Number.isFinite(t)&&t>=0&&t<=end&&(!i||t>c.points[i-1][0]));
}

// A channel must have exactly one owner across the entire record. Ignore ambiguous
// IDs and damaged timelines instead of falling back to a neighbouring channel.
export function runChannels(run:Run) {
  const channels=new Map<string,DynamicChannel>(),seen=new Set<string>();
  for(const scope of run.result?.scopes??[])for(const c of scope.dynamics?.channels??[]) {
    if(!kinds.some(k=>k===c.kind))continue;
    const key=channelId(c);
    if(seen.has(key)){channels.delete(key);continue;}
    seen.add(key);
    if(!id(c.frameId)||!id(c.objectId)||!validTimeline(c,scope.seconds))continue;
    channels.set(key,c);
  }
  return {run,channels};
}

export function runSample({run,channels}:ReturnType<typeof runChannels>,p:RunPoint) {
  const at=p.at??run.seconds;
  if(p.runId!==run.id || at<0 || at>run.seconds || !Number.isFinite(at))return;
  const c=channels.get(channelId(p));
  return c ? numericSample(valueAt(c,at)) : undefined;
}

export function runLabel(p:RunPoint,device=p.frameId+" / "+p.objectId) {
  return p.runId.slice(-6)+" · "+(p.at===null?"终点":p.at+" 秒")+" / "+device+" · "+dynamicLabels[p.kind];
}
