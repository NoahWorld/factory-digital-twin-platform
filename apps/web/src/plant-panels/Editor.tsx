import { useEffect, useMemo, useRef, useState } from "react";
import { request } from "../api";
import { Select } from "../components/Select";
import { projectPath, type PlantProject, type Run } from "../plant-lines/model";
import { useResource } from "../plant-lines/Jobs";
import type { CanvasNode } from "../canvas/types";
import { chartTypes, needsState, type Chart, type ChartType, clock, endpoint, loadRecord, noPoll, type Library, type Panel, type RecordData } from "./runtime";
import { metricLabel, PanelPreview } from "./Playback";

function binding(type:ChartType,reading?:RecordData["readings"][number]):Chart{
  return {type,title:"",metricId:reading?.device.id??"",metricKind:reading?.channel.kind??""};
}

export function PanelLibrary({onClose,onSaved}:{onClose:()=>void;onSaved:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const projects=useResource<{projects:PlantProject[]}>(projectPath(),noPoll);

  const [project,setProject]=useState("");
  const runs=useResource<{runs:Run[]}>(project?projectPath(project)+"/runs":undefined,noPoll);
  const [runId,setRun]=useState("");
  const run=runs.data?.runs.find(r=>r.id===runId);
  const [data,setData]=useState<RecordData>();
  const [frameId,setFrame]=useState("");
  const [charts,setCharts]=useState<Chart[]>([]);
  const [index,select]=useState(0);
  const [animation,setAnimation]=useState(true);

  const [name,setName]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);

  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  useEffect(()=>{
    setData(undefined);setError("");setFrame("");setCharts([]);select(0);
    if(!run)return;
    const controller=new AbortController();
    void loadRecord(project,run.version,run.id,controller.signal).then(d=>{
      if(controller.signal.aborted)return;
      setData(d);
      const output=d.metrics.find(r=>r.device.type==="Drain" && r.channel.kind==="count");
      setFrame(output?.frame.id ?? d.run.result!.scopes[0].frameId);
      if(output)setCharts([binding("line",output)]);
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[run,project]);
  const timer=useMemo(()=>clock(data?.run.seconds??0),[data]);
  useEffect(()=>()=>timer.dispose(),[timer]);
  const metrics=data?.metrics.filter(r=>r.frame.id===frameId)??[];
  const states=data?.readings.filter(r=>r.frame.id===frameId&&r.channel.kind==="state"&&r.channel.points[0]?.[0]===0)??[];
  const selected=charts[index];
  const chartSettings=useRef<HTMLLabelElement>(null);
  const editing=useRef(false);
  useEffect(()=>{
    if(!charts.length||!editing.current)return;
    editing.current=false;
    dialog.current?.querySelector(".pp-chart-list [aria-pressed=true]")?.scrollIntoView({block:"nearest"});
    chartSettings.current?.scrollIntoView({block:"nearest"});
    dialog.current?.querySelectorAll(".pp-displays [data-chart]")[index]?.scrollIntoView({block:"nearest"});
  },[charts.length,index]);
  const choices=selected&&needsState(selected.type)?states:metrics;
  function add(type:ChartType){
    const list=needsState(type)?states:metrics;
    const source=list.find(r=>!charts.some(c=>c.metricId===r.device.id&&c.metricKind===r.channel.kind))??list[0];
    editing.current=true;
    select(charts.length);
    setCharts([...charts,binding(type,source)]);
  }
  function update(next:Chart){setCharts(charts.map((c,i)=>index===i?next:c));}
  const panel:Panel={id:"",name:name.trim()||"新建 SMT 面板",source: data?.project.name??"",projectId:project,
    version:run?.version??0,runId,frameId,animation,charts};
  const available=data?.frames.filter(f=>data.readings.some(r=>r.frame===f)||data.run.result?.scopes.some(s=>s.frameId===f.id));
  async function save(){
    setBusy(true);setError("");
    try {
      await request(endpoint,{method:"POST",body:JSON.stringify({...panel,charts:charts.map(c=>{
        const source=data?.readings.find(r=>r.frame.id===frameId&&r.device.id===c.metricId&&r.channel.kind===c.metricKind);
        return {...c,title:c.title.trim()||(source?metricLabel(source).slice(0,64):"")};
      })})});
      onSaved();
    } catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  const session=data?{data,timer,panel}:null;
  return <dialog ref={dialog} className="pp-dialog" aria-label="新增 SMT 面板" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
    <header><strong>新增 SMT 面板</strong><button className="secondary-button" disabled={busy} onClick={onClose}>关闭</button></header>
    <div className="pp-columns"><div className="pp-settings">
      <label>面板名称<input maxLength={80} placeholder="如 灌装线出库监控" value={name} onChange={e=>{setName(e.target.value);}}/></label>
      <label>SMT 产线<Select aria-label="SMT 产线" value={project} onValueChange={v=>{setProject(v);setRun("");}}>
        <option value="" disabled>选择可编辑的产线</option>
        {projects.data?.projects.filter(p=>p.projectRole!=="viewer").map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </Select></label>
      <label>已保存的仿真记录<Select aria-label="仿真记录" value={runId} disabled={!project} onValueChange={setRun}>
        <option value="" disabled>选择已完成的记录</option>
        {runs.data?.runs.filter(r=>r.status==="ready" && r.saved).map(r=><option key={r.id} value={r.id}>{r.name||"仿真记录"} · V{r.version} · {r.seconds}s · {r.id.slice(-6)}</option>)}
      </Select></label>
      {runs.data && !runs.data.runs.some(r=>r.status==="ready" && r.saved) && <small>请先在 SMT 产线完成计算并保存结果。</small>}
      {!!available?.length && <label>产线框架<Select aria-label="产线框架" value={frameId} onValueChange={v=>{setFrame(v);setCharts([]);select(0);}}>
        {available.map(f=><option key={f.id} value={f.id}>{f.path}</option>)}
      </Select></label>}
      <strong>面板子组件</strong>
      <label><input type="checkbox" checked={animation} onChange={e=>setAnimation(e.target.checked)}/> 实体播放 · 3D 动画</label>
      <div className="pp-types">{(Object.keys(chartTypes) as ChartType[]).map(type=>
        <button type="button" key={type} disabled={charts.length>=24||!(needsState(type)?states:metrics).length}
          onClick={()=>add(type)}>＋ {chartTypes[type]}</button>)}</div>
      {charts.length>0&&<div className="pp-chart-list">{charts.map((c,i)=>
        <div key={i}><button aria-pressed={index===i} onClick={()=>{editing.current=i!==index;select(i);}}>{i+1}. {chartTypes[c.type]} · {c.title||[...states,...metrics].filter(r=>r.device.id===c.metricId&&r.channel.kind===c.metricKind).map(metricLabel)[0]}</button>
          <button aria-label={"移除图表 "+(i+1)} onClick={()=>{setCharts(charts.filter((_,j)=>j!==i));select(0);}}>×</button>
        </div>)}</div>}
      {selected&&<>
        <label>图表标题<input value={selected.title} maxLength={64} placeholder="默认使用设备与指标名称"
          onChange={e=>update({...selected,title:e.target.value})}/></label>
        <label ref={chartSettings} className="pp-binding">设备与指标<Select aria-label="设备与指标" value={choices.find(r=>r.device.id===selected.metricId&&r.channel.kind===selected.metricKind)?.id??""}
          onValueChange={id=>update({...binding(selected.type,choices.find(r=>r.id===id)),title:selected.title})}>
          {choices.map(r=><option key={r.id} value={r.id}>{metricLabel(r)}</option>)}
        </Select></label>
        {needsState(selected.type)&&<small>按播放进度累计状态时长。利用率为作业时间占已播放时间的比例。</small>}
      </>}
      {(error||projects.error||runs.error)&&<span role="alert">{error||projects.error||runs.error}</span>}
      <button className="primary-button pp-save" disabled={!name.trim()||!data||!frameId||busy||(!animation&&!charts.length)}
        onClick={()=>void save()}>{busy?"保存中…":"保存面板"}</button>
    </div>
    {session?<PanelPreview session={session}/>:<div className="pp-demo">
      <div className="pp-empty">{run&&!error?"读取仿真数据…":"选择产线和记录，预览同步播放效果"}</div>
    </div>}</div>
  </dialog>;
}

export function PanelInspector({node,nodes,editable,change,add,focus}:{
  node:CanvasNode;nodes:CanvasNode[];editable:boolean;change:(node:CanvasNode)=>void;
  add:(part:string,chartIndex?:number)=>void;focus:(id:string)=>void;
}) {
  const library=useResource<Library>(endpoint,noPoll);

  const parent=node.props.part==="clock";
  const owner=parent?node:nodes.find(n=>n.id===node.props.ownerId);
  const panel=library.data?.panels.find(p=>p.id===owner?.props.panelId);
  const children=nodes.filter(n=>n.type==="plant-panel" && n.props.ownerId===owner?.id);
  const parts=panel?[
    ...(panel.animation?[{part:"animation",index:0,label:"实体播放"}]:[]),
    ...panel.charts.map((c,index)=>({part:"trend",index,label:chartTypes[c.type]+(c.title?" · "+c.title:" · "+(index+1))}))
  ]:[];
  const bind=(panelId:string)=>change({...node,props:{...node.props,panelId}});
  return <aside className="component-inspector pp-settings">
    <header className="inspector-heading"><span className="eyebrow">SMT 仿真</span><h2>{parent?"面板":parts.find(p=>p.part===node.props.part&&p.index===(node.props.chartIndex??0))?.label??"图表"}</h2></header>
    {parent?<><label>面板库<Select aria-label="选择 SMT 面板" disabled={!editable||!!children.length} value={String(node.props.panelId)} onValueChange={bind}>
      <option disabled value="">选择已保存的面板</option>
      {library.data?.panels.map(p=><option key={p.id} value={p.id}>{p.name} · {p.source} · {p.runId.slice(-6)}</option>)}
    </Select></label>
    {!children.length&&<><a href="#/products" target="_blank" rel="noreferrer">前往产品管理新增面板 ↗</a>
      <button className="secondary-button" onClick={library.reload}>刷新列表</button></>}</>:
    owner&&<button className="secondary-button" onClick={()=>focus(owner.id)}>返回所属面板</button>}
    {library.error&&<span role="alert">{library.error}</span>}
    {library.data && !library.data.panels.length && <small>暂无可用面板，请选择已保存的仿真记录创建。</small>}
    {panel&&<><b>{panel.name}</b><small>{panel.source} · V{panel.version} · {panel.runId.slice(-6)}</small>
      {parent&&parts.map(({part,index,label})=>{
        const child=children.find(c=>c.props.part===part&&(c.props.chartIndex??0)===index);
        return <button key={part+index} className="secondary-button" disabled={!editable}
          onClick={()=>child?focus(child.id):add(part,index)}>{child?"定位":"加入"}{label}</button>;
      })}</>}
    <small>{parent?"面板控制共享时间轴。移除全部子组件后可换绑，删除面板会一起移除本画布中的子组件。":"可独立移动、缩放和删除。播放进度与所属面板同步。"}</small>
  </aside>;
}
