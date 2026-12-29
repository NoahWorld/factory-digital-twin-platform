import { useState } from "react";
import { ApiRequestError, errorMessage, request } from "../api";
import { useResource } from "../plant-lines/Jobs";
import { PanelConfirmDialog } from "./PanelConfirmDialog";
import { NewPanelDialog } from "./NewPanelDialog";
import { LinePanelDialog } from "./Editor";
import { useNotifications } from "../components/NotificationProvider";
import { chartTypes, endpoint, noPoll, panelsByLine, type Library, type Panel, type RecordData } from "./runtime";
import "../plant-lines/plant-lines.css";
import "./library.css";

function DeletePanelDialog({panel,hasEarlier,onClose,onRemoved}:{
  panel:Panel; hasEarlier:boolean; onClose:()=>void; onRemoved:(deleted:boolean)=>void;
}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function remove(){
    if(busy)return;
    setBusy(true);
    setError("");
    try {
      await request(endpoint+"/"+encodeURIComponent(panel.id),{method:"DELETE"});
      onRemoved(true);
    } catch(reason) {
      if(reason instanceof ApiRequestError && reason.code==="plant_panel_missing") {
        onRemoved(false);
        return;
      }
      setError(errorMessage(reason));
      setBusy(false);
    }
  }
  return <PanelConfirmDialog title="删除 SMT 面板？" action="删除" busy={busy} error={error}
    onClose={onClose} onConfirm={()=>void remove()}>
    <strong>{panel.name}</strong>
    <p>{panel.source} · {panel.runName||"仿真记录"} · V{panel.version} · {panel.runId.slice(-6)}</p>
    <p>删除面板及其组件，保留产线和仿真记录。此操作无法撤销。</p>
    {hasEarlier&&<p>这条产线还有旧面板，删除后将显示最近创建的旧面板。</p>}
  </PanelConfirmDialog>;
}

function PanelCard({panel,onEdit,onRemove}:{
  panel:Panel;onEdit:()=>void;onRemove:()=>void;
}){
  const counts=new Map<string,number>();
  if(panel.animation)counts.set("实体播放",1);
  for(const chart of panel.charts){
    const label=chartTypes[chart.type];
    counts.set(label,(counts.get(label)??0)+1);
  }
  const record=[panel.runName||"仿真记录","V"+panel.version,panel.seconds&&panel.seconds+" 秒",panel.runId.slice(-6)].filter(Boolean).join(" · ");
  const count=panel.charts.length+Number(panel.animation);
  return <article className="pp-line-card" data-panel-id={panel.id}>
    <button className="pp-open-line" disabled={!panel.canEdit} aria-label={"编辑 SMT 面板 "+panel.name} onClick={onEdit}>
      <span className="pp-card-top">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
          <path d="M3 3h18v18H3zM3 10h18M11 10v11"/>
        </svg>
        <b title={panel.name}>{panel.name}</b>
        <span>{count} 个组件</span>
      </span>
      <span className="pp-source" title={panel.source}>{panel.source}</span>
      <span className="pp-record" title={record}>{record}</span>
      <span className="pp-tags">
        {count?Array.from(counts,([label,n])=><span key={label}>{label}{n>1?" × "+n:""}</span>):"暂无组件"}
      </span>
      <span className="pp-enter">{panel.canEdit?"编辑组件 →":"只读"}</span>
    </button>
    {panel.canDelete&&<button className="pp-delete" aria-label={"删除面板 "+panel.name} onClick={onRemove}>删除面板</button>}
  </article>;
}

export default function PlantPanelPage() {
  const {data,error,reload}=useResource<Library>(endpoint,noPoll);
  const notify=useNotifications();
  const [editor,openEditor]=useState<"new"|{initial:Panel;record?:RecordData}>();
  const [removing,setRemoving]=useState<Panel>();
  const [query,setQuery]=useState("");
  const byLine=panelsByLine(data?.panels??[]);
  const keyword=query.trim().toLowerCase();
  const visible=Array.from(byLine.values()).filter(p=>[p.name,p.source,p.runName].some(s=>s?.toLowerCase().includes(keyword)));
  function close(){
    openEditor(undefined);
    reload();
  }
  return <main className="workspace-content pp-library">
    <header>
      <div><h1>SMT 面板管理{data&&<small>{byLine.size} 个面板</small>}</h1>
        <p>面板内的组件共用一条仿真记录，在 2D 看板中可独立摆放。</p>
      </div>
      <div className="pp-actions">
        <input type="search" aria-label="搜索面板或产线" placeholder="搜索面板、产线或记录" value={query} onChange={e=>setQuery(e.target.value)}/>
        <a className="secondary-button" href="#/plant-lines">管理产线</a>
      </div>
    </header>
    {removing&&<DeletePanelDialog panel={removing}
      hasEarlier={!!data?.panels.some(p=>p.projectId===removing.projectId&&p.id!==removing.id)}
      onClose={()=>setRemoving(undefined)} onRemoved={deleted=>{
        setRemoving(undefined);
        reload();
        if(deleted)notify.success("已删除面板，产线和仿真记录已保留。");
        else notify.info("该面板已被删除，列表已刷新。");
      }}/>}
    {editor==="new"?<NewPanelDialog configured={byLine} onClose={close} onCreated={(initial,record)=>{
      setQuery("");
      openEditor({initial,record});
      reload();
    }}/>:editor&&<LinePanelDialog {...editor} onClose={close}/>}
    {error&&<p role="alert">{error} <button className="secondary-button" onClick={reload}>重试</button></p>}
    <div className="pl-cards pp-line-grid" aria-label="SMT 面板列表">
      <button className="pl-card pl-new" aria-label="新增 SMT 面板" disabled={!data||!!error} onClick={()=>openEditor("new")}>
        <svg viewBox="0 0 24 24" width="48" height="48" aria-hidden="true"><path d="M5 12h14M12 5v14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        <strong>新增 SMT 面板</strong><small>选择产线和仿真记录</small>
      </button>
      {visible.map(panel=><PanelCard key={panel.id} panel={panel}
        onEdit={()=>openEditor({initial:panel})} onRemove={()=>setRemoving(panel)}/>)}
      {!data&&!error&&<p role="status">正在读取面板…</p>}
      {data&&keyword&&!visible.length&&<p role="status">没有匹配的面板。</p>}
    </div>
  </main>;
}
