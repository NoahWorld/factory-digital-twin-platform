import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { CanvasNode } from "../canvas/types";
import { Select } from "../components/Select";
import { deviceLabel, glbPath } from "../plant-lines/model";
import { dynamicLabels, valueAt, type Reading } from "../plant-lines/dynamics";
import { useResource } from "../plant-lines/Jobs";
import { clock, endpoint, loadRecord, noPoll, type RecordData, type Panel, type Library } from "./runtime";
import "./panels.css";

const Preview=lazy(()=>import("../plant-lines/ModelPreview").then(m=>({default:m.ModelPreview})));
type Session={panel:Panel; data:RecordData; timer:ReturnType<typeof clock>};
const Context=createContext<Record<string,Session|string>>({});
const fmt=(s:number)=>[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60].map(v=>String(v).padStart(2,"0")).join(":");
export function metricLabel(r:Reading) {
  return deviceLabel(r.device)+" · "+(r.device.type==="Drain" && r.channel.kind==="count"?"累计出库":dynamicLabels[r.channel.kind]);
}

function Trend({reading,time,duration}:{reading:Reading;time:number;duration:number}) {
  const {channel,step}=reading;
  const chart=useMemo(()=>{
    const points=channel.points;
    let min=0,max=1;
    for(const [,v] of points) {min=Math.min(min,Number(v));max=Math.max(max,Number(v));}
    const y=(v:unknown)=>140-136*(Number(v)-min)/(max-min);
    let path="";
    for(const [at,v] of points) path+=(path?"H":"M")+(at/duration*500)+(path?"V":" ")+y(v);
    return {max,min,path:path+"H500"};
  },[channel,duration]);
  const value=valueAt(channel,time,step);
  const x=Math.max(0,Math.min(500,time/duration*500));
  return <section className="pp-trend">
    <div><b>{metricLabel(reading)}</b><output>{value==null?"—":String(value)}</output></div>
    <div className="pp-plot">
      <small>{chart.max}</small><small>{chart.min}</small>
      <svg viewBox="0 0 500 140" preserveAspectRatio="none" style={{clipPath:"inset(0 "+(100-x/5)+"% 0 0)"}}>
        <path d={chart.path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      </svg>
      <i style={{left:x/5+"%"}}/>
    </div>
    <div><small>00:00:00</small><time>{fmt(time)}</time><small>{fmt(duration)}</small></div>
  </section>;
}

export function Part({session,part}:{session:Session;part:string}) {
  const {timer,data,panel}=session;
  const {time,speed,playing}=useSyncExternalStore(timer.subscribe,timer.read);
  const duration=data.run.seconds;
  const frame=data.frames.find(f=>f.id===panel.frameId);
  const readings=useMemo(()=>data.readings.filter(r=>r.frame===frame),[data,frame]);
  if(part==="clock")return <section className="pp-clock">
    <div><b>{panel.name}</b><span>{panel.source} · {data.run.name||data.run.id.slice(-6)}</span></div>
    <div>
      <button onClick={timer.toggle}>{playing?"暂停":time>=duration?"重播":"播放"}</button>
      <Select aria-label="面板倍速" compactOptions value={speed} onValueChange={v=>timer.rate(Number(v))}>
        {[.5,1,2,4,8,16,60,240].map(v=><option key={v} value={v}>{v}×</option>)}
      </Select>
      <time>{fmt(time)}</time>
      <input aria-label="面板进度" type="range" min={0} max={duration} step={0.1} value={time} onChange={e=>timer.seek(+e.target.value)}/>
      <time>{fmt(duration)}</time>
    </div>
  </section>;
  if(part==="animation" && panel.animation && frame) return <Suspense fallback="加载模型…">
    <Preview frame={frame} projectId={panel.projectId} path={frame.hasModel?glbPath(data.project,frame):""}
      onSelect={()=>{}} equipment={readings} replay={data.replay} dynamics={data.dynamics} replayTime={time}/>
  </Suspense>;
  const metric=data.metrics.find(r=>r.frame===frame && r.device.id===panel.metricId && r.channel.kind===panel.metricKind);
  return metric && part==="trend"?<Trend reading={metric} time={time} duration={duration}/>:<span>当前记录缺少绑定的组件数据</span>;
}

export function PanelSessions({nodes,active,children}:{nodes:CanvasNode[];active:boolean;children:ReactNode}) {
  const owners=active?nodes.filter(n=>n.type==="plant-panel" && n.props.part==="clock" && n.props.panelId):[];
  const [sessions,set]=useState<Record<string,Session|string>>({});
  return <Context.Provider value={active?sessions:{}}>
    {owners.map(n=><Load key={n.id+":"+n.props.panelId} id={n.id} set={set}
      panelId={String(n.props.panelId)}/>)}
    {children}
  </Context.Provider>;
}

function Load({id,panelId,set}:{id:string;panelId:string;set:React.Dispatch<React.SetStateAction<Record<string,Session|string>>>}) {
  const {data:library,error}=useResource<Library>(endpoint,noPoll);
  const panel=library?.panels.find(p=>p.id===panelId);
  const missing=!!library||!!error;
  useEffect(()=>{
    const abort=new AbortController();
    let timer:Session["timer"]|undefined;
    const publish=(s:Session|string)=>set(old=>({...old,[id]:s}));
    if(panel) void loadRecord(panel.projectId,panel.version,panel.runId,abort.signal).then(data=>{
      if(abort.signal.aborted)return;
      timer=clock(data.run.seconds);
      publish({data,panel,timer});
    }).catch(()=>{if(!abort.signal.aborted)publish("仿真记录不可用，请检查记录和权限");});
    else if(missing) publish("面板不可用，请检查项目权限或重新选择");
    return ()=>{abort.abort();timer?.dispose();set(old=>{const next={...old};delete next[id];return next;});};
  },[id,panel,missing,set]);
  return null;
}

export function PanelNode({node,interactive,workspace}:{node:CanvasNode;interactive:boolean;workspace:boolean}) {
  const part=String(node.props.part);
  const session=useContext(Context)[part==="clock"?node.id:String(node.props.ownerId)];
  return <div className="pp-box" style={{pointerEvents:interactive?"auto":"none"}}>
    {!workspace?"仅工作区可查看仿真面板":part==="clock"&&!node.props.panelId?"面板 · 请在右侧选择 SMT 面板":
      !session?"正在读取面板…":typeof session==="string"?session:<Part session={session} part={part}/>}
  </div>;
}
