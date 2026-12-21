import { stations, type Id, type Snapshot } from "../line";
import type { Sample } from "../live";
import type { Source } from "./bridge";

export type Metric = "out" | "loaded" | "inLine" | "simTime" | "wip";
export type Binding = { status:Id | ""; metric:Metric | "" };
export type Bindings = Partial<Record<Id,Binding>>;
export const metrics:Record<Metric,string>={out:"累计下板",loaded:"累计上板",inLine:"整线在制",simTime:"仿真秒数",wip:"工位在制"};
export { phases as phaseNames } from "../line";
export const isStation=(key:string):key is Id=>stations.some(s=>s.id===key);
export const isMetric=(key:string):key is Metric=>Object.hasOwn(metrics,key);
export function value(sample:Sample,id:Id,metric:Metric) {
  return metric==="wip"?sample.nativeWip[id]:sample[metric];
}
export function indicators(sample:Sample|null,selected:Id,bindings:Bindings) {
  const lamps:Partial<Snapshot["state"]>={};
  for (const {id} of stations) {
    const source=bindings[id]?.status;
    if (sample && source) lamps[id]=sample.states[source];
  }
  return {selected,lamps};
}

export function bindingKey(source:Source) {return "smt-workbench.bindings.v1."+source;}
export function loadBindings(source:Source):Bindings {
  const saved=localStorage.getItem(bindingKey(source));
  if (saved===null) return {};
  const entries:unknown=JSON.parse(saved);
  if (!entries || typeof entries!=="object" || Array.isArray(entries)) throw Error("无效的工位配置");
  const parsed:Bindings={};
  for(const [id,entry] of Object.entries(entries)) {
    if (!isStation(id) || !entry || typeof entry.status!=="string" || typeof entry.metric!=="string"
      || (entry.status!=="" && !isStation(entry.status)) || (entry.metric!=="" && !isMetric(entry.metric))) {
      throw Error("无效的绑定字段 "+id);
    }
    parsed[id]={status:entry.status,metric:entry.metric};
  }
  return parsed;
}
