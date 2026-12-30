import { playbackSpeeds, type PlantPlayback } from "../../../../shared/plant-playback";
import { useEffect, useMemo, useRef, useState } from "react";
import { PanelConfirmDialog } from "./PanelConfirmDialog";
import { ChartBinding, ChartSettings } from "./ChartSettings";
import type { PlantChartStyle } from "../../../../shared/plant-chart";
import { errorMessage, request } from "../api";
import { Select } from "../components/Select";
import { useResource } from "../plant-lines/Jobs";
import type { CanvasNode, CanvasTheme } from "../canvas/types";
import { panelChartStyle, panelsByLine, chartAt, chartTypes, needsState, type Chart, type ChartType, clock, endpoint, loadRecord, noPoll, type Library, type Panel, type RecordData } from "./runtime";
import { metricLabel, DataTransport, Part } from "./Playback";
import { InspectorGroup } from "../components/InspectorGroup";
import { ModelViewSettings } from "./ModelViewSettings";
import { ComponentStage, GroupPalette, type Tool } from "./GroupPalette";

function binding(type:ChartType,reading?:RecordData["readings"][number]):Chart{
  return {type,title:"",stat:reading?.channel.kind==="state"&&!needsState(type)?"working":undefined,metricId:reading?.device.id??"",metricKind:reading?.channel.kind??""};
}

export function LinePanelDialog({initial,record,onClose}:{
  initial:Panel;record?:RecordData;onClose:()=>void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [saved,setSaved]=useState(initial);
  const {projectId,version,runId,frameId,name,charts}=saved;
  const [data,setData]=useState(record);
  const [index,select]=useState(initial.animation&&!initial.charts.length?-1:0);
  const [draft,setDraft]=useState<Chart>();
  const selected=draft??charts[index];
  const viewingAnimation=index===-1;
  const animation=!!saved.animation||viewingAnimation;
  const pending=!!draft||(viewingAnimation&&!saved.animation);
  const count=charts.length+Number(!!saved.animation);
  const [notice,setNotice]=useState("");
  useEffect(()=>{
    if(!pending)dialog.current?.querySelector(".pp-chart-list [aria-pressed=true]")?.scrollIntoView({block:"nearest"});
  },[pending,index,charts.length]);

  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [confirmRemoval,setConfirmRemoval]=useState(false);

  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  useEffect(()=>{
    if(record)return;
    const controller=new AbortController();
    void loadRecord(projectId,version,runId,controller.signal).then(d=>{
      if(!controller.signal.aborted)setData(d);
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[projectId,version,runId,record]);
  const timer=useMemo(()=>clock(data?.run.seconds??0),[data]);
  useEffect(()=>()=>timer.dispose(),[timer]);
  const {numeric,states}=useMemo(()=>{
    const metrics=data?.metrics.filter(r=>r.frame.id===frameId)??[];
    const states=data?.readings.filter(r=>r.frame.id===frameId&&r.channel.kind==="state"&&r.channel.points[0]?.[0]===0)??[];
    return {numeric:[...metrics,...states],states};
  },[data,frameId]);
  const choices=selected&&needsState(selected.type)?states:numeric;
  const dirty=pending;
  const discard=()=>!pending||window.confirm("放弃当前组件未保存的修改？");
  function close(){
    if(!busy&&(!dirty||window.confirm("关闭后会放弃未保存的修改，已保存的组件会保留。")))onClose();
  }
  function selectChart(i:number){
    if(i===index){setNotice("");return;}
    if(busy||!discard())return;
    setDraft(undefined);select(i);setError("");setNotice("");
    dialog.current?.querySelector(".pp-properties")?.scrollTo(0,0);
  }
  function availableTool(type:Tool){
    if(!data||busy)return false;
    if(type==="animation")return !animation;
    return charts.length<24&&(needsState(type)?states:numeric).length>0;
  }
  function add(type:Tool){
    if(!availableTool(type)||!discard())return;
    if(type==="animation"){
      setDraft(undefined);select(-1);setNotice("");setError("");
      return;
    }
    const list=needsState(type)?states:numeric;
    const source=type==="line"&&!charts.some(c=>c.type==="line")?list.find(r=>r.device.type==="Drain"&&r.channel.kind==="count"):undefined;
    const unused=list.find(r=>!charts.some(c=>c.metricId===r.device.id&&c.metricKind===r.channel.kind));
    const slot=Array.from({length:24},(_,i)=>i).find(i=>!charts.some((c,j)=>(c.slot??j)===i));
    select(charts.length);
    setDraft({...binding(type,source??unused??list[0]),slot});
    setError("");setNotice("");
    dialog.current?.querySelector(".pp-properties")?.scrollTo(0,0);
  }
  function update(chart:Chart){setDraft(chart);setError("");setNotice("");}
  function label(c:Chart){
    const source=numeric.find(r=>r.device.id===c.metricId&&r.channel.kind===c.metricKind);
    return c.title.trim()||(source?metricLabel(source,c.stat).slice(0,64):"");
  }
  function chartTitle(c:Chart,i:number){
    return (i+1)+". "+chartTypes[c.type]+" · "+label(c);
  }
  const panel={...saved,animation};
  async function save(removing=false){
    if(busy||!data)return;
    setBusy(true);setError("");setNotice("");
    try {
      const next=charts.map((c,i)=>({...c,slot:c.slot??i}));
      if(removing&&!viewingAnimation)next.splice(index,1);
      else if(draft)next[index]={...draft,slot:draft.slot??index,title:label(draft)};
      const payload={...panel,animation:animation&&!(removing&&viewingAnimation),charts:next};
      await request(endpoint+"/"+encodeURIComponent(saved.id),{
        method:"PATCH",body:JSON.stringify({...payload,
          previous:{name:saved.name,charts:saved.charts,animation:saved.animation}})});
      setSaved(payload);
      setDraft(undefined);
      if(removing){
        setConfirmRemoval(false);
        select(next.length?Math.max(0,index-1):payload.animation?-1:0);
      }
      setNotice(removing?"已移除组件":"组件已保存到面板");
    } catch(e){setError(errorMessage(e));}
    finally{setBusy(false);}
  }
  const session=data?{data,timer,panel:{...panel,charts:selected?[selected]:[]}}:null;
  const ready=!!(data&&frameId&&!busy&&(animation||selected));
  return <dialog ref={dialog} className="pp-dialog pp-editor"
    aria-label={"编辑 SMT 面板 "+name} onCancel={e=>{e.preventDefault();close();}}>
    <header>
      <div className="pp-group-title"><strong>SMT 面板</strong>
        <span title={name}>{name}</span>
      </div>
      <div className="pp-actions">
        {error&&!confirmRemoval?<span role="alert">{error}</span>:<small role="status">{pending?"未保存":notice}</small>}
        <button className="secondary-button" disabled={busy} onClick={close}>完成</button>
        <button className="primary-button" disabled={!ready||!dirty}
          onClick={()=>void save()}>{busy?"保存中…":"保存组件"}</button>
      </div>
    </header>
    <div className="pp-columns" inert={busy}>
      <GroupPalette available={availableTool} add={add}>
        <strong>已保存组件 · {count}</strong>
        <div className="pp-chart-list">
          {saved.animation&&<div><button aria-pressed={viewingAnimation} onClick={()=>selectChart(-1)}>实体播放</button></div>}
          {charts.map((c,i)=><div key={c.slot??i}><button title={label(c)} aria-pressed={index===i}
            onClick={()=>selectChart(i)}>{chartTitle(c,i)}</button></div>)}
          {!count&&<small>保存后在这里切换组件</small>}
        </div>
      </GroupPalette>
      <ComponentStage add={add}>
        {!session?<span className="pp-empty">{error||"正在读取回放数据…"}</span>:
          selected||viewingAnimation?<div className="pp-box">
            <Part session={session} part={viewingAnimation?"animation":"trend"} chartIndex={selected?.slot??0}/>
          </div>:null}
      </ComponentStage>
      <aside className="pp-settings pp-properties">
        <strong>{selected?chartTypes[selected.type]+" · 数据绑定":viewingAnimation?"实体播放":"组件配置"}</strong>
        {(selected||viewingAnimation)&&<div className="pp-style-head">
          <small>{pending?draft&&charts[index]?"修改中":"新组件":"已保存"}</small>
          {pending?<button onClick={()=>{
            setDraft(undefined);
            if(viewingAnimation||index>=charts.length)select(charts.length?charts.length-1:saved.animation?-1:0);
            setError("");setNotice("");
          }}>取消修改</button>:
            saved.canDelete&&<button disabled={!data||dirty}
              onClick={()=>{setError("");setConfirmRemoval(true);}}>移除组件</button>}
        </div>}
        {selected&&data?<><ChartBinding key={index+selected.type} chart={selected} choices={choices} change={update}/>
          <ChartSettings chart={selected} change={style=>update({...selected,style})}
            reset={()=>update({...selected,style:undefined})}/></>:viewingAnimation&&data?
          <><label>SMT 产线<b>{panel.source} · V{panel.version}</b></label>
            <label>产线框架<b>{data.frames.find(f=>f.id===frameId)?.path}</b></label>
            <small>使用所选回放记录驱动产线动画。视角和显示模式可在预览区调整。</small></>:
          <small>选中组件后，在这里配置数据与样式。</small>}
      </aside>
    </div>
    {session&&<DataTransport session={session}/>}
    {confirmRemoval&&<PanelConfirmDialog title="移除组件？" action="移除" busy={busy} error={error}
      onClose={()=>{setConfirmRemoval(false);setError("");}} onConfirm={()=>void save(true)}>
      <strong>{viewingAnimation?"实体播放":selected&&chartTitle(selected,index)}</strong>
      <p>将从「{name}」面板中移除此组件，保留原始仿真记录。</p>
    </PanelConfirmDialog>}
  </dialog>;
}

export function PanelInspector({node,nodes,theme,editable,change,add,focus}:{
  theme:CanvasTheme;
  node:CanvasNode;nodes:CanvasNode[];editable:boolean;change:(node:CanvasNode)=>void;
  add:(part:string,chartIndex?:number)=>void;focus:(id:string)=>void;
}) {
  const library=useResource<Library>(endpoint,noPoll);

  const parent=node.props.part==="clock";
  const owner=parent?node:nodes.find(n=>n.type==="plant-panel" && n.props.part==="clock" && n.id===node.props.ownerId);
  const panel=library.data?.panels.find(p=>p.id===owner?.props.panelId);
  const choices=Array.from(panelsByLine(library.data?.panels??[]).values());
  if(panel&&!choices.includes(panel))choices.push(panel);
  const children=nodes.filter(n=>n.type==="plant-panel" && n.props.ownerId===owner?.id);
  const parts=panel?[
    ...(panel.animation?[{part:"animation",index:0,label:"实体播放"}]:[]),
    ...panel.charts.map((c,index)=>({part:"trend",index:c.slot??index,label:chartTypes[c.type]+(c.title?" · "+c.title:" · "+(index+1))}))
  ]:[];
  const chart=node.props.part==="trend"&&panel?chartAt(panel,Number(node.props.chartIndex??0)):undefined;
  const override=(patch:Record<string,unknown>)=>{
    const props={...node.props,...patch};
    for(const key of ["chartTitle","chartStyle"])if(!props[key])delete props[key];
    change({...node,props});
  };
  const bind=(panelId:string)=>change({...node,props:{...node.props,panelId}});
  const animation = node.props.part === "animation" ? node : children.find(child => child.props.part === "animation");
  const title = parent ? "SMT 看板" : node.props.part === "animation" ? "实体播放"
    : chart ? [chartTypes[chart.type], node.props.chartTitle || chart.title].filter(Boolean).join(" · ") : "图表";
  return <aside className="component-inspector pp-inspector">
    <header className="inspector-heading">
      <div className="pp-heading-line">
        <span className="eyebrow">SMT 仿真</span>
        {!parent && owner && <button type="button" onClick={() => focus(owner.id)}>返回所属面板</button>}
      </div>
      <h2>{title}</h2>
      {panel && <p title={panel.name}>{panel.source} · V{panel.version} · {panel.runId.slice(-6)}</p>}
    </header>
    {library.error && <p className="inspector-inline-error" role="alert">{library.error}</p>}
    {library.data && !library.data.panels.length && <p className="inspector-help">请先在 SMT 面板管理中为产线配置组件。</p>}
    {parent && <InspectorGroup title="面板绑定" summary={children.length + " 个子组件"} defaultOpen>
      <label><span>SMT 面板</span>
        <Select aria-label="选择 SMT 面板" disabled={!editable || !!children.length} value={String(node.props.panelId)} onValueChange={bind}>
          <option disabled value="">选择已创建的面板</option>
          {choices.map(p => <option key={p.id} value={p.id}>{p.name} · {p.source} · {p.runName || p.runId.slice(-6)}{p.legacy ? "（旧版）" : ""}</option>)}
        </Select>
      </label>
      {!children.length && <div className="pp-heading-line">
        <a href="#/plant-panels" target="_blank" rel="noreferrer">前往 SMT 面板管理 ↗</a>
        <button type="button" onClick={library.reload}>刷新列表</button>
      </div>}
      {!!parts.length && <div className="pp-part-list">{parts.map(({ part, index, label }) => {
        const child = children.find(c => c.props.part === part && (c.props.chartIndex ?? 0) === index);
        const action = child ? "定位" : "加入";
        return <button type="button" key={part + index} className="secondary-button compact-button"
          aria-label={action + label} title={label} disabled={!editable}
          onClick={() => child ? focus(child.id) : add(part, index)}>
          <span>{label}</span><b>{action}</b>
        </button>;
      })}</div>}
      {!!children.length && <p className="inspector-help">移除全部子组件后可换绑。删除面板会同时移除本画布中的子组件。</p>}
    </InspectorGroup>}
    {chart && <InspectorGroup title="图表配置" summary="仅当前图表" defaultOpen>
      <label><span>图表标题</span><input type="text" disabled={!editable} maxLength={64} placeholder={chart.title || "使用面板标题"}
        value={String(node.props.chartTitle ?? "")} onChange={e => override({ chartTitle: e.target.value })}/></label>
      <ChartSettings chart={{ ...chart, style: panelChartStyle(chart, theme, node.props.chartStyle as PlantChartStyle | undefined) }}
        disabled={!editable} local change={style => override({ chartStyle: style })}
        reset={() => override({ chartStyle: undefined, chartTitle: undefined })}/>
    </InspectorGroup>}
    {animation && <ModelViewSettings node={animation} change={change} editable={editable} selected={node.id === animation.id}/>}
    {owner && <PlaybackSettings owner={owner} editable={editable} change={change}/>}
  </aside>;
}

function PlaybackSettings({ owner, editable, change }: {
  owner: CanvasNode; editable: boolean; change: (node: CanvasNode) => void;
}) {
  const options = (owner.props.playback as PlantPlayback | undefined) ?? {};
  const update = (patch: PlantPlayback) => change({ ...owner, props: { ...owner.props, playback: { ...options, ...patch } } });
  const toggle = (key: Exclude<keyof PlantPlayback, "speed">, label: string) =>
    <label className="inspector-check-row">
      <input type="checkbox" disabled={!editable} checked={options[key] ?? false}
        onChange={e => update({ [key]: e.target.checked })}/>
      <span>{label}</span>
    </label>;
  return <section aria-label="父组件控制" className="pp-parent-controls">
    <InspectorGroup title="父组件控制" summary="SMT 看板" defaultOpen>
      <label className="pp-speed"><span>播放速度</span>
        <Select aria-label="播放速度" disabled={!editable} value={options.speed ?? 1}
          onValueChange={v => update({ speed: playbackSpeeds.find(speed => speed === Number(v)) })}>
          {playbackSpeeds.map(speed => <option key={speed} value={speed}>{speed}×</option>)}
        </Select>
      </label>
      <div className="inspector-checkbox-grid">
        {toggle("autoLoop", "自动循环播放")}
        {toggle("hideControls", "隐藏播放控件")}
      </div>
      {options.hideControls && !options.autoLoop && <p className="inspector-help">未开启自动循环播放，预览时将停在起点。</p>}
    </InspectorGroup>
    <InspectorGroup title="实体播放" summary={options.transparent ? "透明背景" : "显示设置"} defaultOpen>
      {toggle("hideTools", "隐藏右上角控件")}
      {toggle("hideStatus", "隐藏左下角工作状态")}
      {toggle("transparent", "隐藏背景")}
    </InspectorGroup>
  </section>;
}
