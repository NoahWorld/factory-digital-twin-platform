import { useEffect, useMemo, useRef, useState } from "react";
import { request } from "../api";
import { Select } from "../components/Select";
import { projectPath, type PlantProject, type Run } from "../plant-lines/model";
import { useResource } from "../plant-lines/Jobs";
import type { CanvasNode } from "../canvas/types";
import { clock, endpoint, loadRecord, noPoll, type Library, type Panel, type RecordData } from "./runtime";
import { metricLabel, Part } from "./Playback";

export function PanelLibrary({onClose,onSaved}:{onClose:()=>void;onSaved?:(id:string)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const projects=useResource<{projects:PlantProject[]}>(projectPath(),noPoll);
  const library=useResource<Library>(endpoint,noPoll);
  const [project,setProject]=useState("");
  const runs=useResource<{runs:Run[]}>(project?projectPath(project)+"/runs":undefined,noPoll);
  const [runId,setRun]=useState("");
  const run=runs.data?.runs.find(r=>r.id===runId);
  const [data,setData]=useState<RecordData>();
  const [frameId,setFrame]=useState("");
  const [metric,setMetric]=useState("");
  const [animation,setAnimation]=useState(true);
  const [trend,setTrend]=useState(true);
  const [name,setName]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState("");
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  useEffect(()=>{
    setData(undefined);setError("");setFrame("");setMetric("");
    if(!run)return;
    const controller=new AbortController();
    void loadRecord(project,run.version,run.id,controller.signal).then(d=>{
      if(controller.signal.aborted)return;
      setData(d);
      const output=d.metrics.find(r=>r.device.type==="Drain" && r.channel.kind==="count");
      setFrame(output?.frame.id ?? d.run.result!.scopes[0].frameId);
      setMetric(output?.id ?? "");
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[run,project]);
  const timer=useMemo(()=>clock(data?.run.seconds??0),[data]);
  useEffect(()=>()=>timer.dispose(),[timer]);
  const metrics=data?.metrics.filter(r=>r.frame.id===frameId)??[];
  const selected=trend?metrics.find(r=>r.id===metric):undefined;
  const panel:Panel={id:"",name:name.trim()||"新建 SMT 面板",source: data?.project.name??"",projectId:project,
    version:run?.version??0,runId,frameId,animation,metricId:selected?.device.id??"",metricKind:selected?.channel.kind??""};
  const available=data?.frames.filter(f=>data.readings.some(r=>r.frame===f)||data.run.result?.scopes.some(s=>s.frameId===f.id));
  async function save(){
    setBusy(true);setError("");
    try {
      const {id}=await request<{id:string}>(endpoint,{method:"POST",body:JSON.stringify(panel)});
      if(onSaved)onSaved(id);
      else {library.reload();setSaved(name.trim());setName("");}
    } catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  const session=data?{data,timer,panel}:null;
  return <dialog ref={dialog} className="pp-dialog" aria-label="SMT 面板库" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
    <header><strong>SMT 面板库</strong><button className="secondary-button" disabled={busy} onClick={onClose}>关闭</button></header>
    <div className="pp-columns"><div className="pp-settings">
      <label>面板名称<input maxLength={80} placeholder="如 灌装线出库监控" value={name} onChange={e=>{setName(e.target.value);setSaved("");}}/></label>
      <label>SMT 产线<Select aria-label="SMT 产线" value={project} onValueChange={v=>{setProject(v);setRun("");}}>
        <option value="" disabled>选择可编辑的产线</option>
        {projects.data?.projects.filter(p=>p.projectRole!=="viewer").map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      </Select></label>
      <label>已保存的仿真记录<Select aria-label="仿真记录" value={runId} disabled={!project} onValueChange={setRun}>
        <option value="" disabled>选择已完成的记录</option>
        {runs.data?.runs.filter(r=>r.status==="ready" && r.saved).map(r=><option key={r.id} value={r.id}>{r.name||"仿真记录"} · V{r.version} · {r.seconds}s · {r.id.slice(-6)}</option>)}
      </Select></label>
      {runs.data && !runs.data.runs.some(r=>r.status==="ready" && r.saved) && <small>请先在 SMT 产线完成计算并保存结果。</small>}
      {!!available?.length && <label>产线框架<Select aria-label="产线框架" value={frameId} onValueChange={v=>{setFrame(v);setMetric("");}}>
        {available.map(f=><option key={f.id} value={f.id}>{f.path}</option>)}
      </Select></label>}
      <strong>面板子组件</strong>
      <label><input type="checkbox" checked={animation} onChange={e=>setAnimation(e.target.checked)}/> 实体播放 · 3D 动画</label>
      <label><input type="checkbox" checked={trend} onChange={e=>setTrend(e.target.checked)}/> 折线图</label>
      {trend && <label>设备与指标<Select aria-label="设备与指标" disabled={!data} value={metric} onValueChange={setMetric}>
        <option value="" disabled>选择数值测点</option>
        {metrics.map(r=><option key={r.id} value={r.id}>{metricLabel(r)}</option>)}
      </Select></label>}
      <button className="primary-button" disabled={!name.trim()||!data||!frameId||busy||(!animation&&!trend)||(trend&&!selected)}
        onClick={()=>void save()}>{busy?"保存中…":onSaved?"保存并使用":"保存面板"}</button>
      {saved && <span role="status">已保存「{saved}」</span>}
      {(error||projects.error||runs.error||library.error) && <span role="alert">{error||projects.error||runs.error||library.error}</span>}
      <strong>已有面板</strong>
      {library.data?.panels.map(p=><small key={p.id}>{p.name} · {p.source} · {p.runId.slice(-6)}</small>)}
    </div>
    <div className="pp-demo">
      {session?<>{animation&&<div className="pp-box"><Part session={session} part="animation"/></div>}
        {selected&&<div className="pp-box"><Part session={session} part="trend"/></div>}
        <div className="pp-box"><Part session={session} part="clock"/></div></>:
        <div className="pp-empty">{run&&!error?"读取仿真数据…":"选择产线和记录，预览同步播放效果"}</div>}
    </div></div>
  </dialog>;
}

export function PanelInspector({node,nodes,editable,change,add,focus}:{
  node:CanvasNode;nodes:CanvasNode[];editable:boolean;change:(node:CanvasNode)=>void;
  add:(part:string)=>void;focus:(id:string)=>void;
}) {
  const library=useResource<Library>(endpoint,noPoll);
  const [open,show]=useState(false);
  const parent=node.props.part==="clock";
  const owner=parent?node:nodes.find(n=>n.id===node.props.ownerId);
  const panel=library.data?.panels.find(p=>p.id===owner?.props.panelId);
  const children=nodes.filter(n=>n.type==="plant-panel" && n.props.ownerId===owner?.id);
  const bind=(panelId:string)=>change({...node,props:{...node.props,panelId}});
  return <aside className="component-inspector pp-settings">
    <header className="inspector-heading"><span className="eyebrow">SMT 仿真</span><h2>{parent?"面板":node.props.part==="animation"?"实体播放":"折线图"}</h2></header>
    {parent?<><label>面板库<Select aria-label="选择 SMT 面板" disabled={!editable||!!children.length} value={String(node.props.panelId)} onValueChange={bind}>
      <option disabled value="">选择已保存的面板</option>
      {library.data?.panels.map(p=><option key={p.id} value={p.id}>{p.name} · {p.source} · {p.runId.slice(-6)}</option>)}
    </Select></label>
    {!children.length && <button className="secondary-button" disabled={!editable} onClick={()=>show(true)}>＋ 新建 SMT 面板</button>}
    {open&&<PanelLibrary onClose={()=>show(false)} onSaved={id=>{bind(id);show(false);library.reload();}}/>}</>:
    owner&&<button className="secondary-button" onClick={()=>focus(owner.id)}>返回所属面板</button>}
    {library.error&&<span role="alert">{library.error}</span>}
    {library.data && !library.data.panels.length && <small>暂无可用面板，请选择已保存的仿真记录创建。</small>}
    {panel&&<><b>{panel.name}</b><small>{panel.source} · V{panel.version} · {panel.runId.slice(-6)}</small>
      {parent&&(["animation","trend"] as const).map(part=>{
        if(part==="animation"?!panel.animation:!panel.metricId)return null;
        const child=children.find(c=>c.props.part===part);
        return <button key={part} className="secondary-button" disabled={!editable} onClick={()=>child?focus(child.id):add(part)}>
          {child?"定位":"加入"}{part==="animation"?"实体播放":"折线图"}</button>;
      })}</>}
    <small>{parent?"面板控制共享时间轴。移除全部子组件后可换绑，删除面板会一起移除本画布中的子组件。":"可独立移动、缩放和删除。播放进度与所属面板同步。"}</small>
  </aside>;
}
