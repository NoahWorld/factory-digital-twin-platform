import { playbackSpeeds, type PlantModelView, type PlantPlayback } from "../../../../shared/plant-playback";
import { createContext, lazy, Suspense, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { CanvasNode, CanvasTheme } from "../canvas/types";
import { Select } from "../components/Select";
import { deviceLabel, glbPath } from "../plant-lines/model";
import { dynamicLabels, type Reading } from "../plant-lines/dynamics";
import { useResource } from "../plant-lines/Jobs";
import { panelChartStyle, chartAt, statName, type Stat, clock, endpoint, loadRecord, noPoll, type RecordData, type Panel, type Library } from "./runtime";
import type { PlantChartStyle } from "../../../../shared/plant-chart";
import { ChartView } from "./Charts";
import { DiagramGestures, type ModelEditor } from "./ModelViewSettings";
import "./panels.css";

const Preview=lazy(()=>import("../plant-lines/ModelPreview").then(m=>({default:m.ModelPreview})));
type Session={panel:Panel; data:RecordData; timer:ReturnType<typeof clock>};
const PlaybackContext=createContext<Record<string,PlantPlayback|undefined>>({});
const ThemeContext=createContext<CanvasTheme|undefined>(undefined);
const Context=createContext<Record<string,Session|string>>({});
const fmt=(s:number)=>[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60].map(v=>String(v).padStart(2,"0")).join(":");
export function metricLabel(r:Reading,stat?:Stat) {
  const name=statName(stat);
  if(name&&r.channel.kind==="state")return deviceLabel(r.device)+" · "+name;
  return deviceLabel(r.device)+" · "+(r.device.type==="Drain" && r.channel.kind==="count"?"累计出库":dynamicLabels[r.channel.kind])+(name?" · "+name:"");
}

function TimeControls({session,toolbar=false}:{session:Session;toolbar?:boolean}){
  const {timer,data}=session;
  const {time,speed,playing}=useSyncExternalStore(timer.subscribe,timer.read);
  // The option list is portaled outside the canvas and cannot inherit its CSS variables.
  const theme=useContext(ThemeContext);
  const menuStyle=useMemo(()=>theme?{
    "--ui-surface":theme.surfaceColor,"--ui-text-strong":theme.textColor,
    "--ui-border-strong":theme.borderColor,"--ui-accent":theme.accentColor,
    "--ui-accent-soft":"color-mix(in srgb,var(--ui-accent) 16%,var(--ui-surface))",
  } as React.CSSProperties:undefined,[theme]);
  const duration=data.run.seconds;
  return (
    <div className="pp-time-controls">
      <button onClick={timer.toggle}>{playing?"暂停":time>=duration?"重播":"播放"}</button>
      {toolbar&&<button className="pp-rewind" onClick={()=>timer.seek(0)} title="回到起点" aria-label="回到起点">↺</button>}
      <Select aria-label="面板倍速" popoverStyle={menuStyle} compactOptions value={speed} onValueChange={v=>timer.rate(Number(v))}>
        {playbackSpeeds.map(v=><option key={v} value={v}>{v}×</option>)}
      </Select>
      <time>{fmt(time)}</time>
      <input aria-label="面板进度" type="range" min={0} max={duration} step={0.1} value={time} onChange={e=>timer.seek(+e.target.value)}/>
      <time>{fmt(duration)}</time>
    </div>

  );
}

export function DataTransport({session}:{session:Session}){
  const {panel,data}=session;
  const source=panel.source+" · "+(data.run.name||"仿真记录")+" · "+panel.runId.slice(-6);
  return <footer className="pp-transport" aria-label="产线数据回放">
    <div className="pp-signal" title={source}>
      <b><i/>数据回放</b><span>{source}</span>
    </div>
    <TimeControls session={session} toolbar/>
  </footer>;
}

export function Part({session,part,chartIndex=0,playback,modelView,editor,localStyle,localTitle}:{
  session:Session;part:string;chartIndex?:number;playback?:PlantPlayback;modelView?:PlantModelView;
  editor?:ModelEditor;
  localStyle?:PlantChartStyle;localTitle?:string;
}) {
  const {timer,data,panel}=session;
  const {time}=useSyncExternalStore(timer.subscribe,timer.read);
  const duration=data.run.seconds;
  const frame=data.frames.find(f=>f.id===panel.frameId);
  const readings=useMemo(()=>data.readings.filter(r=>r.frame===frame),[data,frame]);
  const theme=useContext(ThemeContext);
  const source=part==="trend"?chartAt(panel,chartIndex):undefined;
  const chart=useMemo(()=>source&&{
    ...source,title:localTitle||source.title,style:panelChartStyle(source,theme,localStyle)
  },[source,theme,localTitle,localStyle]);
  const metric=useMemo(()=>part==="trend"?readings.find(r=>r.device.id===chart?.metricId&&r.channel.kind===chart.metricKind):undefined,[readings,part,chart]);
  if(part==="clock")return <section className="pp-clock">
    <div><b title={panel.name}>{panel.name}</b><span>{panel.source} · {data.run.name||data.run.id.slice(-6)}</span></div>
    <TimeControls session={session}/>
  </section>;
  if(part==="animation" && panel.animation && frame) return <Suspense fallback="加载模型…">
    <Preview panelCamera modelView={modelView} hideTools={playback?.hideTools} hideStatus={playback?.hideStatus}
      onViewChange={editor ? view => {
        if (editor.enabled) editor.change({ ...editor.node, props: { ...editor.node.props, modelView: view } });
      } : undefined}
      diagramOverlay={editor?.enabled && <DiagramGestures {...editor}/>}
      transparent={playback?.transparent} theme={theme} frame={frame} projectId={panel.projectId} path={frame.hasModel?glbPath(data.project,frame):""}
      onSelect={()=>{}} equipment={readings} replay={data.replay} dynamics={data.dynamics} replayTime={time}/>
  </Suspense>;
  return chart && metric && part==="trend"?<ChartView reading={metric} chart={chart} label={metricLabel(metric,chart.stat)} time={Math.floor(time*10)/10} duration={duration}/>:<span>当前记录缺少绑定的组件数据</span>;
}

export function PanelSessions({nodes,active,theme,children}:{nodes:CanvasNode[];theme:CanvasTheme;active:boolean;children:ReactNode}) {
  const owners=active?nodes.filter(n=>n.type==="plant-panel" && n.props.part==="clock" && n.props.panelId):[];
  const [sessions,set]=useState<Record<string,Session|string>>({});
  const settings=Object.fromEntries(owners.map(n=>[n.id,n.props.playback as PlantPlayback|undefined]));
  return <Context.Provider value={active?sessions:{}}>
    {owners.map(n=><Load key={n.id+":"+n.props.panelId} id={n.id} set={set}
      panelId={String(n.props.panelId)}/>)}
    {owners.map(n=><Configure key={n.id} session={sessions[n.id]} playback={settings[n.id]}/>)}
    <PlaybackContext.Provider value={settings}>
      <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
    </PlaybackContext.Provider>
  </Context.Provider>;
}

function Configure({session,playback}:{session?:Session|string;playback?:PlantPlayback}) {
  const timer=typeof session==="string"?undefined:session?.timer;
  const {speed=1,autoLoop=false}=playback??{};
  useEffect(()=>timer?.rate(speed),[timer,speed]);
  useEffect(()=>timer?.autoLoop(autoLoop),[timer,autoLoop]);
  return null;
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

export function PanelNode({node,interactive,workspace,editor}:{node:CanvasNode;interactive:boolean;workspace:boolean;editor?:ModelEditor}) {
  const part=String(node.props.part);
  const ownerId=part==="clock"?node.id:String(node.props.ownerId);
  const session=useContext(Context)[ownerId];
  const playback=useContext(PlaybackContext)[ownerId];
  if(part==="clock" && playback?.hideControls)
    return <div className="pp-box pp-hidden-clock">SMT 播放控件已隐藏</div>;
  return <div className="pp-box" data-view-editor={editor?.enabled || undefined} onWheel={editor?.enabled ? editor.select : undefined}
    onPointerDown={editor?.enabled ? e => {
      if (e.target instanceof HTMLCanvasElement) {
        e.stopPropagation();
        editor.select();
      }
    } : undefined}
    data-transparent={part==="animation" && playback?.transparent || undefined} style={{pointerEvents:interactive?"auto":"none"}}>
    {!workspace?"仅工作区可查看仿真面板":part==="clock"&&!node.props.panelId?"面板 · 请在右侧选择 SMT 面板":
      !session?"正在读取面板…":typeof session==="string"?session:<Part session={session} playback={playback} part={part} chartIndex={Number(node.props.chartIndex??0)}
        modelView={node.props.modelView as PlantModelView|undefined} editor={editor}
        localStyle={node.props.chartStyle as PlantChartStyle|undefined} localTitle={node.props.chartTitle as string|undefined}/>}
  </div>;
}
