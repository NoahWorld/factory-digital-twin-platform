import type { CanvasTheme } from "../canvas/types";
import { plantChartColors } from "../canvas/themes";
import type { PlantChartStyle } from "../../../../shared/plant-chart";
import { request } from "../api";
import { projectPath, runSummary, type PlantProject, type Run } from "../plant-lines/model";
import { indexChannels } from "../plant-lines/dynamics";

export const endpoint = "/api/v1/plant-panels";
export const chartTypes={line:"折线图",bar:"柱状图",number:"数字指标",states:"状态占比",utilization:"利用率"} as const;
export type ChartType=keyof typeof chartTypes;
export const numericStats={raw:"当前值",peak:"历史最高值",low:"历史最低值",change:"相对初始值变化"};
export const stateStats={working:"累计作业",blocked:"累计阻塞",idle:"累计空闲",failed:"累计故障",occupied:"累计占用",setup:"累计准备",paused:"累计暂停"};
export type Stat=keyof typeof numericStats | keyof typeof stateStats;
export type Chart={slot?:number;type:ChartType;title:string;metricId:string;metricKind:string;stat?:Stat;style?:PlantChartStyle};
export function statName(stat?:Stat) {
  return stat && stat!=="raw" ? {...numericStats,...stateStats}[stat] : "";
}
export function chartStyle(chart:Chart):PlantChartStyle {
  const ring=needsState(chart.type);
  return chart.style??{
    accent:ring?"#40e3b1":chart.type==="number"?"#60ebc2":"#56d7ff",
    text:"#d8ecff",background:"#102339",titleSize:14,valueSize:ring?18:chart.type==="number"?44:21,
    bars:12,lineWidth:2,decimals:ring?1:2,unit:"",showGrid:true,showTime:true,showTitle:true,
  };
}
export function panelChartStyle(chart:Chart,theme?:CanvasTheme,override?:PlantChartStyle){
  if(override)return override;
  const style=chartStyle(chart);
  return theme?{...style,...plantChartColors(theme)}:style;
}
export function needsState(type:ChartType){return type==="states"||type==="utilization";}
export type Panel = {
  id:string; name:string; legacy?:boolean; runName?:string; seconds?:number; canEdit?:boolean; canDelete?:boolean; source:string; projectId:string; version:number; runId:string;
  frameId:string; animation:boolean; charts:Chart[];
};
// Existing canvases use the original chart position. Keep that key across removals.
export function chartAt(panel:Panel,index:number){
  return panel.charts.find((chart,i)=>(chart.slot??i)===index);
}
// The API lists newest first. Older IDs stay resolvable for pre-existing canvas nodes.
export function panelsByLine(panels:Panel[]){
  const byLine=new Map<string,Panel>();
  for(const panel of panels)if(!panel.legacy&&!byLine.has(panel.projectId))byLine.set(panel.projectId,panel);
  return byLine;
}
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
  let frame=0, last=0, loop=false;
  function update(patch:Partial<typeof state>) {
    state={...state,...patch};
    listeners.forEach(f=>f());
  }
  function advance(now:number) {
    const elapsed=state.time+Math.max(0,now-last)*state.speed/1000;
    const time=loop && duration>0 ? elapsed%duration : Math.min(duration,elapsed);
    last=now;
    update({time,playing:time<duration});
    if(state.playing) frame=requestAnimationFrame(advance);
  }
  function pause() {
    cancelAnimationFrame(frame);
    update({playing:false});
  }
  function play() {
    if(state.playing || duration<=0)return;
    last=performance.now();
    update({playing:true,time:state.time>=duration?0:state.time});
    frame=requestAnimationFrame(advance);
  }
  return {
    read:()=>state,
    subscribe:(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);};},
    seek:(time:number)=>{pause();update({time:Math.max(0,Math.min(duration,time))});},
    toggle:()=>state.playing?pause():play(),
    autoLoop:(enabled:boolean)=>{
      loop=enabled;
      if(enabled)play();
      else pause();
    },
    rate:(speed:number)=>update({speed}),
    dispose:()=>cancelAnimationFrame(frame)
  };
}
