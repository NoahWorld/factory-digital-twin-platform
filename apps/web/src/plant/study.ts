import { baseline, describeLine, presets, sameSettings, stations, type Settings } from "./line.ts";

export type ShiftResult = {
  runId:string; settings:Settings; loaded:number; inLine:number; out:number; hourly:number[];
  first?:number; exportedAt?:string; csvSha256?:string; reportSaved?:boolean;
};
export type Trial = ShiftResult & {name:string; constraint:string; cycle:number};
export type Origin = {source:"本地推演"|"Plant 实时"|"Plant 回放"|"Plant 离线"; version?:string; modelSha256?:string; session?:string};
export const parameters = [
  ["placer","贴片节拍","秒/板"],["aoi","AOI 节拍","秒/板"],
  ["capacity","缓存容量","位"],["stop","计划停检","分钟"],
] as const;
export const count=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2});
export const signed=(n:number)=>(n>0?"+":"")+count(n);
export const increments=(row:ShiftResult)=>row.hourly.map((n,i)=>n-(row.hourly[i-1]??0));

export function nameOf(row:ShiftResult) {
  return presets.find(p=>sameSettings(p.settings,row.settings))?.name ?? "自定义方案";
}
export function trial(row:ShiftResult):Trial {
  const line=describeLine(row.settings);
  return {...row,name:nameOf(row),cycle:line.cycles[line.bottleneck],
    constraint:stations.filter(s=>line.limiting.includes(s.id)).map(s=>s.label).join("、")};
}

// Prefer an independent, completed baseline in this session over the bundled reference.
export function standardFor(current:ShiftResult,options:ShiftResult[]) {
  return options.find(r=>r.runId!==current.runId && sameSettings(r.settings,baseline) && consistent(r));
}

export function consistent(row:ShiftResult) {
  const valid=(value:number)=>Number.isSafeInteger(value) && value>=0;
  return [row.loaded,row.inLine,row.out].every(valid) && row.loaded===row.out+row.inLine &&
    row.hourly.length===8 && row.hourly[7]===row.out && increments(row).every(valid);
}

export function evaluateTrial(run:Trial,base?:Trial,target?:number) {
  if (!consistent(run) || (base && (!consistent(base) || base.runId===run.runId))) throw Error("Invalid comparison");
  if (target!==undefined && (!Number.isSafeInteger(target) || target<=0)) throw Error("Invalid output goal");
  const diff=base ? run.out-base.out : undefined;
  const percent=base?.out ? ((run.out-base.out)/base.out*100) : undefined;
  const change=diff===undefined ? "未设对照" : diff===0 ? "产出持平" :
    (diff>0?"增产 ":"减产 ")+count(Math.abs(diff))+" 块"+(percent===undefined?"":"（"+Math.abs(percent).toFixed(1)+"%）");
  const goal=target===undefined ? undefined : run.out===target ? "刚好达标" :
    run.out>target ? "达标，超出 "+count(run.out-target)+" 块" : "未达标，还差 "+count(target-run.out)+" 块";
  const changed=base ? parameters.filter(([k])=>run.settings[k]!==base.settings[k]) : [];
  const changes=changed.map(([k,label,unit])=>label+"从 "+base!.settings[k]+" 调至 "+run.settings[k]+" "+unit);
  const setup=base ? changes.length ? changes.join("，")+"。" : "两批工艺参数相同。" :
    "未选择独立对照班次，仅评价本班结果。";
  const constraint=base && base.constraint!==run.constraint ?
    "按节拍推算，稳态瓶颈从「"+base.constraint+"」转到「"+run.constraint+"」（"+run.cycle+" 秒/板）。" :
    "按节拍推算，稳态瓶颈为「"+run.constraint+"」（"+run.cycle+" 秒/板）。";
  const wip=base ? run.inLine===base.inLine ? "班末在制不变。" :
    "班末在制"+(run.inLine>base.inLine?"增加 ":"减少 ")+count(Math.abs(run.inLine-base.inLine))+" 块。" : "";
  const caution=changed.length>1 ? "多项参数同时变化，单项贡献需分别复跑。" :
    base && !changes.length && diff!==0 ? "同参结果不一致，请检查模型版本和事件记录。" :
    changed.length===1 && diff===0 ? "本班未观察到这项调整带来的增产。" : "";
  return {diff,percent,change,goal,setup,constraint,wip,caution,changes};
}
