import { request } from "../api";
import { projectPath, runSummary, type PlantProject, type Run } from "../plant-lines/model";
import { indexChannels } from "../plant-lines/dynamics";

export const endpoint = "/api/v1/plant-panels";
export const chartTypes={line:"折线图",bar:"柱状图",number:"数字指标",states:"状态占比",utilization:"利用率"} as const;
export type ChartType=keyof typeof chartTypes;
export type Chart={type:ChartType;title:string;metricId:string;metricKind:string};
export function needsState(type:ChartType){return type==="states"||type==="utilization";}
export type Panel = {
  id:string; name:string; source:string; projectId:string; version:number; runId:string;
  frameId:string; animation:boolean; charts:Chart[];
};
export type Library = { panels:Panel[] };
export const noPoll = () => false;
export async function loadRecord(projectId:string, version:number, runId:string, signal:AbortSignal) {
  const path=projectPath(projectId);
  const [{project},{run}]=await Promise.all([
    request<{project:PlantProject}>(path+"?version="+version,{signal}),
    request<{run:Run}>(path+"/runs/"+encodeURIComponent(runId),{signal})
  ]);
  const summary=runSummary(run);
  if (project.id!==projectId || project.version!==version || run.id!==runId || run.version!==version ||
      run.projectId!==projectId || !run.saved || !summary?.complete) throw Error("请选择已保存且计算完整的记录");
  const frames=project.frames ?? [];
  const readings=indexChannels(frames,summary.dynamics);
  const metrics=readings.filter(r=>["display","variable","count"].includes(r.channel.kind) &&
    typeof r.channel.points[0]?.[1]==="number");
  return {project,run,frames,readings,metrics,...summary};
}
export type RecordData=Awaited<ReturnType<typeof loadRecord>>;

export function clock(duration:number) {
  let state={time:0,speed:1,playing:false};
  const listeners=new Set<()=>void>();
  let frame=0, last=0;
  function update(patch:Partial<typeof state>) {
    state={...state,...patch};
    listeners.forEach(f=>f());
  }
  function advance(now:number) {
    const time=Math.min(duration,state.time+Math.max(0,now-last)*state.speed/1000);
    last=now;
    update({time,playing:time<duration});
    if(state.playing) frame=requestAnimationFrame(advance);
  }
  function pause() {
    cancelAnimationFrame(frame);
    update({playing:false});
  }
  return {
    read:()=>state,
    subscribe:(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);};},
    seek:(time:number)=>{pause();update({time:Math.max(0,Math.min(duration,time))});},
    toggle:()=>{
      if(state.playing) return pause();
      last=performance.now();
      update({playing:true,time:state.time>=duration?0:state.time});
      frame=requestAnimationFrame(advance);
    },
    rate:(speed:number)=>update({speed}),
    dispose:()=>cancelAnimationFrame(frame)
  };
}
