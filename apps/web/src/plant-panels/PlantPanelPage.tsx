import { useEffect, useMemo, useState } from "react";
import { useResource } from "../plant-lines/Jobs";

import { PanelPreview } from "./Playback";
import { chartTypes, clock, endpoint, loadRecord, noPoll, type Library, type Panel, type RecordData } from "./runtime";
import "./library.css";

function Preview({panel}:{panel:Panel}) {
  const [data,setData]=useState<RecordData>();
  const [error,setError]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    void loadRecord(panel.projectId,panel.version,panel.runId,controller.signal).then(result=>{
      if (!controller.signal.aborted) setData(result);
    }).catch(()=>{if(!controller.signal.aborted)setError("无法读取仿真记录，请检查项目权限和记录状态。");});
    return ()=>controller.abort();
  },[panel.projectId,panel.version,panel.runId]);
  const timer=useMemo(()=>clock(data?.run.seconds??0),[data]);
  useEffect(()=>()=>timer.dispose(),[timer]);
  if (!data) return <p role="status">{error||"正在读取仿真记录…"}</p>;
  const session={panel,timer,data};
  return <PanelPreview session={session}/>;
}

export default function PlantPanelPage() {
  const {data,error,reload}=useResource<Library>(endpoint,noPoll);

  const [selected,select]=useState("");
  const active=data?.panels.find(p=>p.id===selected)??data?.panels[0];
  return <main className="workspace-content pp-library">
    <header>
      <div><h1>SMT 面板库</h1>
        <p>在 2D 编辑器拖入「面板」，选择这里保存的面板，即可分别加入实体播放和数据图表。</p>
      </div>
      <a className="secondary-button" href="#/products">前往产品管理 →</a>
    </header>
    {error ? <p role="alert">{error} <button className="secondary-button" onClick={reload}>重试</button></p>
      : !data ? <p role="status">正在读取面板…</p>
      : !active ? <section className="pp-first"><h2>还没有 SMT 面板</h2><p>在产品管理点击「新增 SMT 面板」，选择已保存的产线仿真记录。</p>
        <a href="#/plant-lines">前往 SMT 产线保存记录 →</a></section>
      : <div className="pp-browse">
        <nav aria-label="已保存的 SMT 面板">
          {data.panels.map(panel=><button key={panel.id} aria-pressed={active.id===panel.id} onClick={()=>select(panel.id)}>
            <b>{panel.name}</b>
            <small>{panel.source} · V{panel.version} · {panel.runId.slice(-6)}</small>
            <span>{[panel.animation&&"实体播放",...new Set(panel.charts.map(c=>chartTypes[c.type]))].filter(Boolean).join("  /  ")}</span>
          </button>)}
        </nav>
        <Preview key={active.id} panel={active}/>
      </div>}
  </main>;
}
