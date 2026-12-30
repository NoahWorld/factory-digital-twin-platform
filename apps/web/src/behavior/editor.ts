import { createUuid } from "../uuid";
import { decodeRunPoint, fetchRun, isRunPoint, runChannels, runLabel, runSample } from "./run-inputs";
import { request, UserFacingError } from "../api";
import { deviceKey, deviceLabel, deviceTitle, parameterLabel, projectPath, type PlantProject, type ProjectDetail } from "../plant-lines/model";
import type { Point, Samples } from "../plant-lines/monitor";
import { childLimit, nodeLabels, type NodeKind, type TreeDoc, type TreeNode } from "./runtime";
import { isOutputPoint, outletCounters } from "./output-count";

export const groups: { name: string; kinds: NodeKind[] }[] = [
  {name:"流程控制", kinds:["sequence","selector","parallel","race"]},
  {name:"判断与约束", kinds:["condition","guard","repeat","retry","invert","alwaysSuccess","timeout"]},
  {name:"产线控制", kinds:["feedOne","waitExit","pause","stop"]},
  {name:"执行动作", kinds:["device","wait","set","add","log","subtree","success","failure"]},
];

export const usesVariable = (k:NodeKind) => ["condition","guard","set","add","device"].includes(k);
export const compares = (k:NodeKind) => k === "condition" || k === "guard";
export const numberLabels: Partial<Record<NodeKind,string>> = {
  wait:"等待时长（秒）", timeout:"超时限制（秒）", repeat:"循环次数", retry:"最多尝试次数",
  condition:"比较值", guard:"比较值", set:"目标值", add:"增量",
};

export function variableLabel(key:string) {
  if(/^暂停实时计算@[\w-]+@[1-9]\d*$/.test(key))return "暂停实时计算 · V"+key.split("@")[2];
  return /^停止实时计算@[0-9a-f-]{36}$/i.test(key) ? "停止实时计算 · "+key.split("@")[1].slice(0,6) : key;
}

export function describe(n:TreeNode, docs:TreeDoc[]) {
  if(n.kind==="feedOne"||n.kind==="waitExit")return n.target?.label??"请选择产线设备";
  if(n.kind==="set" && n.key && variableLabel(n.key)!==n.key)return variableLabel(n.key).split(" · ")[0]+" = "+n.value;
  if (n.kind==="device") return n.key ? n.key+" · 秒" : "未选用时变量";
  if (compares(n.kind)) return (n.key || "未选变量")+" "+n.op+" "+n.value;
  if (usesVariable(n.kind)) return (n.key || "未选变量")+(n.kind==="set"?" = ":" += ")+n.value;
  if (n.kind==="subtree") return docs.find(d=>d.id===n.treeId)?.name ?? "未选子树";
  if (n.kind==="log") return n.message || "输出日志";
  if (numberLabels[n.kind]) return nodeLabels[n.kind]+" "+n.value+(["wait","timeout"].includes(n.kind)?" 秒":" 次");
  return nodeLabels[n.kind]+(childLimit(n.kind)===Infinity?" · "+n.children.length+" 项":"");
}

export function newNode(kind:NodeKind,x:number,y:number,doc:TreeDoc): TreeNode {
  return {id:createUuid(),kind,name:nodeLabels[kind],x,y,children:[],
    ...(usesVariable(kind)?{key:Object.keys(doc.variables).find(key=>
      (kind!=="set"&&kind!=="add")||!isOutputPoint(doc.bindings?.[key]?.point??""))}:{}),
    ...(compares(kind)?{op:">=" as const}:{}),
    ...(numberLabels[kind]?{value:1}:{})};
}

export function template(which:"feed"|"quality"|"empty"="feed"):TreeDoc {
  const doc:TreeDoc={id:createUuid(),name:"自动上料与加工",nodes:[],variables:{"库存":16,"完成数":0,"加工时长":12}};
  function add(kind:NodeKind,name:string,x:number,y:number,props:Partial<TreeNode>={}) {
    const node = {...newNode(kind,x,y,doc),name,...props};
    doc.nodes.push(node);
    return node;
  }
  const root = add("root","启动",0,140);
  if (which==="empty") {doc.name="未命名行为树";doc.variables={};return doc;}
  if (which==="quality") {
    doc.name="质检分流";doc.variables={"合格率":98,"通过批次":0};
    const route=add("selector","质检分流",230,140);
    const pass=add("guard","批次合格",470,70,{key:"合格率",op:">=",value:95});
    root.children=[route.id];
    route.children=[pass.id,add("log","转人工复检",470,210,{message:"质检未达标，需人工复检"}).id];
    pass.children=[add("add","通过计数",710,70,{key:"通过批次"}).id];
    return doc;
  }
  const seq=add("sequence","生产流程",230,140);
  const check=add("condition","库存充足",470,0,{key:"库存",op:">=",value:1});
  const work=add("parallel","并行作业",470,140);
  const finish=add("add","成品入库",470,280,{key:"完成数"});
  root.children=[seq.id];
  seq.children=[check.id,work.id,finish.id];
  work.children=[add("device","工件加工",710,72,{key:"加工时长"}).id,add("wait","备料上板",710,208,{value:8}).id];
  return doc;
}

/** Accept partially wired drafts but never introduce cycles or duplicate parents. */
export function connect(doc:TreeDoc,parent:string,child:string):TreeDoc {
  const from=doc.nodes.find(n=>n.id===parent), to=doc.nodes.find(n=>n.id===child);
  if (!from || !to || to.kind==="root") throw Error("请选择一个下级节点");
  if (from.children.length>=childLimit(from.kind)) throw Error("这个节点已没有可用出口");
  if (doc.nodes.some(n=>n.children.includes(child))) throw Error("目标已有上级，请先断开原连线");
  const pending=[child],seen=new Set<string>();
  while (pending.length) {
    const id=pending.pop()!;
    if (id===parent) throw Error("连线会形成循环，请使用循环节点");
    if (!seen.has(id)) {seen.add(id);pending.push(...(doc.nodes.find(n=>n.id===id)?.children ?? []));}
  }
  return {...doc,nodes:doc.nodes.map(n=>n===from?{...n,children:[...n.children,child]}:n)};
}

export function pointKey(p:Point) {return JSON.stringify([p.frameId,p.objectId,p.kind]);}
const prefix="parameter:";
export function isParameter(key:string) {return key.startsWith(prefix);}
export async function fetchPlantVersion(projectId:string,versionId:string,signal:AbortSignal) {
  if(!projectId||projectId==="."||projectId===".."||!/^\d+$/.test(versionId))throw new UserFacingError("产线项目或版本无效，请重新选择产线。");
  const {project}=await request<ProjectDetail>(projectPath(projectId)+"?"+new URLSearchParams({version:versionId}),{signal,cache:"no-store"});
  if(project?.id!==projectId||String(project.version)!==versionId)throw new UserFacingError("所选版本不可用，返回的产线或版本号不匹配，请重试。");
  if(project.status!=="ready")throw new UserFacingError("所选产线版本尚未解析成功，请在「SMT 产线」检查解析状态。");
  return project;
}
export async function fetchParameters(projectId:string,versionId:string,signal:AbortSignal) {
  return projectParameters(await fetchPlantVersion(projectId,versionId,signal));
}
export function projectParameters(project:PlantProject) {
  const points=new Map<string,number>(),labels=new Map<string,string>();
  for(const [key,counter] of outletCounters(project.frames??[]))labels.set(key,counter.label);
  for(const frame of project.frames??[])for(const device of frame.objects)for(const p of device.parameters){
    if(typeof p.value!=="string"||!p.value.trim()||!Number.isFinite(Number(p.value))||device.parameters.filter(other=>other.key===p.key).length!==1)continue;
    const key=prefix+JSON.stringify([frame.id,device.id,p.key]);
    if(key.length>512)continue;
    points.set(key,Number(p.value));
    labels.set(key,frame.name+" / "+deviceLabel(device)+" / "+parameterLabel(p.key)+" · "+p.value+" "+(p.unit??""));
  }
  const devices=new Map<string,string>();
  for(const frame of project.frames??[])for(const device of frame.objects)
    devices.set(deviceKey(frame,device),frame.name+" / "+deviceTitle(device));
  return {points,labels,devices,projectName:project.name};
}
export function pointLabel(key:string) {
  if(isOutputPoint(key))return "累计出货 · 实时只读";
  if(isRunPoint(key)){
    const p=decodeRunPoint(key);
    return p?runLabel(p):"仿真测点绑定无效";
  }
  if(isParameter(key)) key=key.slice(prefix.length);
  try { return (JSON.parse(key) as string[]).join(" / "); } catch { return key; }
}
export async function fetchPoints(projectId:string,versionId:string,signal:AbortSignal) {
  const query = new URLSearchParams({version:versionId,source:"monitor"});
  const response = await request<Samples>(projectPath(projectId)+"/monitor/samples?"+query, {signal,cache:"no-store"});
  const sample = response.samples.find(s=>s.source==="monitor");
  if (!sample) throw Error("该项目暂无现场快照");
  const points=new Map<string,number>();
  for(const p of sample.points) {
    if ((p.quality===undefined || p.quality==="good") && typeof p.value==="number" && Number.isFinite(p.value)) {
      points.set(pointKey(p),p.value);
    }
  }
  return {at:sample.at,points};
}

/** Snapshot each authorized project/version once per run, including referenced subtrees. */
export async function inputsFor(doc:TreeDoc,library:TreeDoc[],signal:AbortSignal) {
  const pending=[doc],seen=new Set<string>(),sources=new Map<string,string>();
  const snapshots=new Map<string,Awaited<ReturnType<typeof fetchPoints>>>();
  const results=new Map<string,ReturnType<typeof runChannels>>();
  const parameters=new Map<string,Awaited<ReturnType<typeof fetchParameters>>>();
  const inputs:Record<string,number>=Object.create(null);
  while(pending.length) {
    const current=pending.pop()!;
    if(seen.has(current.id)) continue;
    seen.add(current.id);
    for(const n of current.nodes) {
      const ref=n.kind==="subtree" && library.find(d=>d.id===n.treeId);
      if(ref) pending.push(ref);
    }
    for(const [name,b] of Object.entries(current.bindings ?? {})) {
      if(!Object.hasOwn(current.variables,name) || !b.projectId || !/^\d+$/.test(b.versionId) || !b.point) throw Error("变量「"+name+"」的数据绑定无效");
      const key=JSON.stringify([b.projectId,b.versionId]);
      if(sources.has(name) && sources.get(name)!==key+b.point) throw Error("子树变量「"+name+"」绑定冲突");
      sources.set(name,key+b.point);
      let value:number|undefined;
      if(isOutputPoint(b.point))throw Error("「"+name+"」需要当前仿真的出口计数，请在产线使用实时计算。");
      if(isRunPoint(b.point)){
        const p=decodeRunPoint(b.point);
        if(!p)throw Error("变量「"+name+"」的仿真测点绑定无效");
        const ref=JSON.stringify([b.projectId,b.versionId,p.runId]);
        let indexed=results.get(ref);
        if(!indexed){
          indexed=runChannels(await fetchRun(b.projectId,b.versionId,p.runId,signal));
          results.set(ref,indexed);
        }
        value=runSample(indexed,p);
        if(value===undefined)throw Error("变量「"+name+"」在指定仿真时刻缺少唯一有效的数值");
      } else if(isParameter(b.point)) {
        if(!parameters.has(key))parameters.set(key,await fetchParameters(b.projectId,b.versionId,signal));
        value=parameters.get(key)!.points.get(b.point);
      } else {
        if(!snapshots.has(key)) snapshots.set(key,await fetchPoints(b.projectId,b.versionId,signal));
        value=snapshots.get(key)!.points.get(b.point);
      }
      if (value===undefined) throw Error("测点「"+name+"」缺失或质量异常");
      inputs[name]=value;
    }
  }
  const now=Date.now();
  for(const frame of snapshots.values()) {
    const age=now-Date.parse(frame.at);
    if(!Number.isFinite(age) || Math.abs(age)>10000) throw Error("监控测点时间异常或超过 10 秒未更新");
  }
  return inputs;
}
