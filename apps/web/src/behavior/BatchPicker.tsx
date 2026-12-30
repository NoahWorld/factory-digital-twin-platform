import { useState } from "react";
import { Select } from "../components/Select";
import { dateLabel, useResource } from "../plant-lines/Jobs";
import { projectPath, type PlantProject, type ProjectDetail, type Run } from "../plant-lines/model";
import { batchVerdict } from "./bottling";
import { batchTarget, bottlingFrame, counters, linkedBatch } from "./batch-source";
import { decodeRunPoint, numericSample } from "./run-inputs";
import type { TreeDoc, TreeRuntime } from "./runtime";

const once = () => false;

export function BatchPicker({load}:{load:(doc:TreeDoc)=>void}) {
  const [id,choose] = useState("");
  const [runId,chooseRun] = useState("");
  const [seconds,seek] = useState("");
  const projects = useResource<{projects: PlantProject[]}>(projectPath(),once);
  const options = projects.data?.projects.filter(p=>p.status==="ready") ?? [];
  const selected = options.find(p=>p.id===id);
  const path = selected && projectPath(selected.id);
  const detail = useResource<ProjectDetail>(selected && path+"?version="+selected.version,once);
  const project = detail.data?.project;
  const frame = project && bottlingFrame(project);
  const records = useResource<{runs:Run[]}>(project && frame && path && path+"/runs?version="+project.version,once);
  const runs = records.data?.runs.filter(r=>r.status==="ready" && r.projectId===id && r.version===selected?.version) ?? [];
  const row = runs.find(r=>r.id===runId);
  const result = useResource<{run:Run}>(row && path && path+"/runs/"+encodeURIComponent(row.id),once);
  const run = result.data?.run;
  const [error,setError] = useState("");
  const issue = projects.error || detail.error || records.error || result.error || error;
  const at = seconds.trim() ? numericSample(seconds) : null;
  const invalid = at===undefined || (at!==null && (at<0 || at>(run?.seconds??0)));
  const valid = !!run && run.id===row?.id && !!project && project.id===id && project.version===selected?.version;
  return <section className="bt-batch-picker">
    <Select aria-label="水果灌装线项目" value={id} onValueChange={v=>{
      choose(v);chooseRun("");seek("");setError("");
    }}>
      <option disabled value="">选择已解析的灌装线项目</option>
      {options.map(p=><option key={p.id} value={p.id}>{p.name} · V{p.version}</option>)}
    </Select>
    {projects.data && !options.length && <small>请先在 SMT 产线创建水果灌装线。</small>}
    {project && !frame && <small>未识别到水果灌装线，请选择 Bottling-V2 工程。</small>}
    {frame && records.data && (!runs.length ? <small>暂无已完成的仿真记录。</small> :
      <Select aria-label="灌装线仿真记录" value={runId} onValueChange={v=>{chooseRun(v);seek("");setError("");}}>
        <option value="" disabled>选择已完成的仿真记录</option>
        {runs.map(r=><option key={r.id} value={r.id}>{r.name||dateLabel(r)} · {r.seconds} s · {r.id.slice(-6)}</option>)}
      </Select>)}
    {valid && frame && <>
      <div className="bt-row">
        <label htmlFor="bt-batch-time">取值时刻（秒）</label>
        <input id="bt-batch-time" inputMode="decimal" aria-invalid={invalid} placeholder={"终点 "+run.seconds}
          value={seconds} onChange={e=>{seek(e.target.value);setError("");}}/>
        <button className="bt-soft" disabled={invalid || batchTarget(frame,run)===-1} onClick={()=>{
          if(invalid)return;
          try{load(linkedBatch(project,run,at));}
          catch(e){setError(e instanceof Error?e.message:"无法绑定记录");}
        }}>载入规则</button>
      </div>
      {invalid && <small role="alert">请输入 0 至 {run.seconds} 秒之间的数值。</small>}
      {batchTarget(frame,run)===-1 && <small>连续投料没有固定批次，请选择定量记录。</small>}
      {run.saved===false && <small>临时记录可能失效，长期引用前请在产线中保存结果。</small>}
    </>}
    {issue && <small role="alert">{issue}</small>}
  </section>;
}

// Keep the execution state ("成功") separate from the business decision ("核查数量差异").
export function BatchStatus({doc,runtime}:{doc:TreeDoc;runtime?:TreeRuntime}) {
  if (!counters.every(k=>Object.hasOwn(doc.variables,k))) return null;
  if (!doc.nodes.some(n=>n.id==="judge" && n.kind==="selector")) return null;
  const refs = counters.map(k=>doc.bindings?.[k]);
  const points = refs.map(ref=>ref && decodeRunPoint(ref.point));
  const first = points[0];
  const sameRun = first && points.every((p,i)=>p?.runId===first.runId && p.at===first.at &&
    refs[i]?.projectId===refs[0]?.projectId && refs[i]?.versionId===refs[0]?.versionId);
  const decision = runtime && batchVerdict(doc,runtime);
  const values = runtime?.variables ?? doc.variables;
  return <div className="bt-batch-status">
    <span>{sameRun ? "仿真记录 "+first.runId.slice(-6)+" · "+(first.at===null?"终点":first.at+" s") :
      refs.some(Boolean) ? "变量绑定" : "手动试算"}</span>
    {counters.map(k=><span key={k}>{k} <b>{!runtime && doc.bindings?.[k] ? "—" : values[k]}</b></span>)}
    {decision && <strong data-tone={decision.tone} title={decision.detail}>{decision.title}</strong>}
  </div>;
}
