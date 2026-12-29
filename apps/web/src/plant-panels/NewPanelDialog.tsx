import { useEffect, useMemo, useRef, useState } from "react";
import { errorMessage, request } from "../api";
import { Select } from "../components/Select";
import { useResource } from "../plant-lines/Jobs";
import { lineHref, projectPath, type PlantProject, type Run } from "../plant-lines/model";
import { endpoint, loadRecord, noPoll, type Panel, type RecordData } from "./runtime";

export function NewPanelDialog({configured,onClose,onCreated}:{
  configured:Map<string,Panel>;onClose:()=>void;onCreated:(panel:Panel,data:RecordData)=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const lines=useResource<{projects:PlantProject[]}>(projectPath(),noPoll);
  const [projectId,setProject]=useState("");
  const line=lines.data?.projects.find(p=>p.id===projectId);
  const runs=useResource<{runs:Run[]}>(projectId?projectPath(projectId)+"/runs":undefined,noPoll);
  const records=runs.data?.runs.filter(r=>r.status==="ready"&&r.saved);
  const [runId,setRun]=useState("");
  const run=records?.find(r=>r.id===runId);
  const version=run?.version;
  const [name,setName]=useState("");
  const [selectedFrame,setFrame]=useState("");
  const [data,setData]=useState<RecordData>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const frames=useMemo(()=>{
    if(!data)return [];
    const ids=new Set(data.readings.map(r=>r.frame.id));
    data.run.result?.scopes.forEach(scope=>ids.add(scope.frameId));
    return data.frames.filter(f=>ids.has(f.id));
  },[data]);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  useEffect(()=>{
    if(!version||!runId)return;
    const controller=new AbortController();
    void loadRecord(projectId,version,runId,controller.signal).then(record=>{
      if(controller.signal.aborted)return;
      const drain=record.metrics.find(r=>r.device.type==="Drain"&&r.channel.kind==="count");
      setFrame(drain?.frame.id??record.run.result?.scopes[0]?.frameId??"");
      setData(record);
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[projectId,version,runId]);
  function chooseRecord(id:string){
    setRun(id);setFrame("");setData(undefined);setError("");
  }
  const problem=error||lines.error||runs.error;
  const frameId=frames.find(f=>f.id===selectedFrame)?.id??frames[0]?.id;
  const ready=!!(name.trim()&&data&&run&&line&&frameId&&!configured.has(projectId));
  async function create(){
    if(!ready||busy||!run||!line||!data||!frameId)return;
    setBusy(true);setError("");
    try{
      const panel={projectId,runId,frameId,name:name.trim(),animation:false,charts:[]};
      const result=await request<{id:string;canDelete:boolean}>(endpoint,{method:"POST",body:JSON.stringify(panel)});
      onCreated({...panel,...result,source:line.name,version:run.version,canEdit:true},data);
    }catch(e){setBusy(false);setError(errorMessage(e));}
  }
  return <dialog ref={dialog} className="pp-dialog pp-setup" aria-label="新增 SMT 面板"
    onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
    <header><strong>新增 SMT 面板</strong>
      <button className="pp-dismiss" disabled={busy} onClick={onClose} aria-label="关闭">×</button>
    </header>
    <div className="pp-settings" inert={busy}>
      <label>SMT 产线<Select aria-label="SMT 产线" value={projectId} disabled={!lines.data?.projects.length}
        onValueChange={id=>{if(id!==projectId){setProject(id);chooseRecord("");}}}>
        <option value="" disabled>请选择 SMT 产线</option>
        {lines.data?.projects.map(p=>{
          const reason=configured.has(p.id)?"已创建":p.projectRole!=="owner"&&p.projectRole!=="editor"?"只读":"";
          return <option key={p.id} value={p.id} disabled={!!reason}>{p.name}{reason?"（"+reason+"）":""}</option>;
        })}
      </Select></label>
      {lines.data?.projects.length===0&&<small>还没有产线，<a href="#/plant-lines">前往 SMT 产线导入模型</a></small>}
      {lines.data?.projects.length&&lines.data.projects.every(p=>configured.has(p.id))?
        <small>现有产线均已创建面板，可直接点击已有卡片编辑。</small>:null}
      <label>仿真记录<Select aria-label="仿真记录" value={runId} disabled={!records?.length}
        onValueChange={id=>{if(id!==runId)chooseRecord(id);}}>
        <option value="" disabled>{projectId?"选择已保存的仿真记录":"请先选择产线"}</option>
        {records?.map(r=><option key={r.id} value={r.id}>{r.name||"仿真记录"} · V{r.version} · {r.seconds} 秒 · {r.id.slice(-6)}</option>)}
      </Select></label>
      {records?.length===0&&<small>暂无可用记录，请先<a href={lineHref({project:projectId})}>完成计算并保存结果</a>。</small>}
      {frames.length>1&&<label>产线框架<Select aria-label="产线框架" value={frameId??""} onValueChange={setFrame}>
        {frames.map(f=><option key={f.id} value={f.id}>{f.path}</option>)}
      </Select></label>}
      <label>面板名称<input type="text" maxLength={120} required value={name} placeholder="如 灌装线出库监控"
        onChange={e=>setName(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing)void create();}}/></label>
      {problem?<span role="alert">{problem}</span>:data&&!frames.length?<span role="alert">此记录没有可用的产线框架。</span>:
        <small>{runId&&!data?"正在读取回放数据…":"面板内的组件共用所选记录和播放进度。"}</small>}
    </div>
    <footer className="pp-actions">
      <button className="secondary-button" disabled={busy} onClick={onClose}>取消</button>
      <button className="primary-button" disabled={busy||!ready} onClick={()=>void create()}>{busy?"创建中…":"创建并编辑"}</button>
    </footer>
  </dialog>;
}
