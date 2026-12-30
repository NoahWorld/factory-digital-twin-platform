import { useEffect, useMemo, useState } from "react";
import { Select } from "../components/Select";
import { request } from "../api";
import { deviceLabel, projectPath, type PlantProject, type Run } from "../plant-lines/model";
import { dynamicLabels } from "../plant-lines/dynamics";
import { decodeRunPoint, encodeRunPoint, fetchRun, isRunPoint, numericSample, runChannels, runLabel, runSample, type RunPoint } from "./run-inputs";
import { compares, fetchParameters, fetchPoints, isParameter, numberLabels, pointLabel, usesVariable, variableLabel } from "./editor";
import { Icon, tone } from "./Graph";
import { usesPlantRuntime } from "./live-start";
import { isOutputPoint, outputBinding, pauseKey } from "./output-count";
import { childLimit, nodeLabels, operators, type Operator, type TreeDoc, type TreeNode, type TreeRuntime } from "./runtime";

type InputBinding=NonNullable<TreeDoc["bindings"]>[string];
type Source = "equipment"|"monitor"|"run";

function RunPicker({project,bind}:{project:PlantProject;bind:(b:InputBinding)=>void}) {
  const [runs,setRuns]=useState<Run[]>([]);
  const [selected,select]=useState("");
  const [data,setData]=useState<ReturnType<typeof runChannels>>();
  const [devices,setDevices]=useState(new Map<string,string>());
  const [status,setStatus]=useState("读取仿真记录…");
  const [text,setText]=useState("");
  const [query,search]=useState("");
  const versionId=String(project.version);
  useEffect(()=>{
    const ctrl=new AbortController();
    const options={signal:ctrl.signal,cache:"no-store" as const};
    request<{runs:Run[]}>(projectPath(project.id)+"/runs?version="+versionId,options).then(result=>{
      if(ctrl.signal.aborted)return;
      const ready=result.runs.filter(r=>r.projectId===project.id&&r.version===project.version&&r.status==="ready");
      setRuns(ready);
      setStatus(ready.length?"":"该版本暂无已完成的仿真记录");
    }).catch(()=>{if(!ctrl.signal.aborted)setStatus("无法读取仿真记录");});
    fetchParameters(project.id,versionId,ctrl.signal).then(result=>{
      if(!ctrl.signal.aborted)setDevices(result.devices);
    }).catch(()=>{ /* Fall back to frame and device identifiers. */ });
    return ()=>ctrl.abort();
  },[project,versionId]);
  useEffect(()=>{
    if(!selected)return;
    const ctrl=new AbortController();
    setStatus("读取仿真数据…");
    fetchRun(project.id,versionId,selected,ctrl.signal).then(run=>{
      if(ctrl.signal.aborted)return;
      setData(runChannels(run));
      setStatus("");
    }).catch(error=>{if(!ctrl.signal.aborted)setStatus(error.message);});
    return ()=>ctrl.abort();
  },[project,versionId,selected]);
  const at=text.trim() ? numericSample(text) : null;
  const invalid=at===undefined || (at!==null&&(at<0||at>(data?.run.seconds??0)));
  const items=useMemo(()=>{
    if(!data||invalid)return [];
    const result:[string,string][]=[];
    for(const c of data.channels.values()){
      const p:RunPoint={runId:data.run.id,frameId:c.frameId,objectId:c.objectId,kind:c.kind as RunPoint["kind"],at};
      const value=runSample(data,p);
      if(value===undefined)continue;
      const label=devices.get(JSON.stringify([c.frameId,c.objectId]))??(c.frameId+" / "+c.objectId);
      try { result.push([encodeRunPoint(p),label+" · "+dynamicLabels[c.kind]+" "+value]); }
      catch { /* Skip identities too long for the binding field. */ }
    }
    return result;
  },[data,devices,invalid,at]);
  const matches=items.filter(([,label])=>label.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    {!!runs.length&&<Select aria-label="仿真记录" value={selected} onValueChange={id=>{
      setData(undefined);select(id);setText("");search("");
    }}>
      <option value="" disabled>选择已完成的仿真记录</option>
      {runs.map(r=><option key={r.id} value={r.id}>{r.name||new Date(r.createdAt).toLocaleString()} · {r.id.slice(-6)}{r.saved===false?"（临时）":""}</option>)}
    </Select>}
    {data&&<>
      {data.run.saved===false&&<small>临时记录过期后无法取值，请先在产线中保存结果。</small>}
      <label>取值时刻（秒）<input aria-label="取值时刻（秒）" inputMode="decimal" placeholder={"留空取终点 · "+data.run.seconds+" 秒"}
        value={text} aria-invalid={invalid} onChange={e=>{setText(e.target.value);search("");}}/></label>
      {items.length>12&&<input placeholder="搜索设备或指标" value={query} onChange={e=>search(e.target.value)}/>}
      {!!matches.length&&<Select aria-label="仿真数值" value="" onValueChange={point=>bind({projectId:project.id,versionId,point})}>
        <option value="" disabled>选择仿真数值</option>
        {matches.slice(0,100).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </Select>}
      {invalid?<small role="alert">请输入 0 至 {data.run.seconds} 秒之间的数值。</small>:
        !items.length?<small>该时刻没有唯一有效的数值。</small>:
        !matches.length?<small>没有匹配项</small>:matches.length>100&&<small>仅显示前 100 项，请搜索缩小范围。</small>}
    </>}
    {status&&<small>{status}</small>}
  </>;
}

function BindingPicker({bind,source,writable}:{bind:(binding:InputBinding)=>void;source:Source;writable:boolean}) {
  const equipment=source==="equipment";
  const [projects,setProjects]=useState<PlantProject[]>([]);
  const [project,setProject]=useState<PlantProject>();
  const [readings,setReadings]=useState<[string,string][]>([]);
  const [status,setStatus]=useState("读取项目…");
  const [q,search]=useState("");
  const matches=readings.filter(([,label])=>label.toLowerCase().includes(q.trim().toLowerCase()));
  useEffect(()=>{
    const ctrl=new AbortController();
    request<{projects:PlantProject[]}>(projectPath(),{signal:ctrl.signal}).then(r=>{
      const ready=r.projects.filter(p=>p.status==="ready");
      setProjects(ready);
      setStatus(ready.length?"":"暂无已解析的产线");
    }).catch(()=>{if(!ctrl.signal.aborted)setStatus("无法读取产线项目");});
    return ()=>ctrl.abort();
  },[]);
  useEffect(()=>{
    if(!project||source==="run")return;
    const ctrl=new AbortController();
    if(equipment){
      setStatus("读取设备参数…");
      fetchParameters(project.id,String(project.version),ctrl.signal).then(({labels})=>{
        if(ctrl.signal.aborted)return;
        setReadings([...labels]);
        setStatus(!labels.size?"没有数值参数或出货口":[...labels.keys()].some(isOutputPoint)?
          writable?"当前变量用于写入，不能绑定只读计数。":"出口计数随实时计算更新，只能读取。其余参数取该版本的原值。":"采用该版本的原始参数");
      }).catch(()=>{if(!ctrl.signal.aborted)setStatus("设备参数读取失败");});
      return ()=>ctrl.abort();
    }
    setStatus("读取监控测点…");
    fetchPoints(project.id,String(project.version),ctrl.signal).then(({points,at})=>{
      if(ctrl.signal.aborted)return;
      setReadings([...points].map(([k,v])=>[k,pointLabel(k)+" · "+v]));
      setStatus(points.size?"采样于 "+new Date(at).toLocaleTimeString():"没有质量正常的数值测点");
    }).catch(()=>{if(!ctrl.signal.aborted)setStatus("暂时无法获取现场数值，请检查该项目的监控采集");});
    return ()=>ctrl.abort();
  },[project,equipment,source,writable]);
  return <div className="bt-stack">
    <Select value={project?.id??""} onValueChange={v=>{setReadings([]);search("");setProject(projects.find(p=>p.id===v));}} aria-label="产线项目">
      <option value="" disabled>选择产线项目</option>
      {projects.map(p=><option key={p.id} value={p.id}>{p.name} · V{p.version}</option>)}
    </Select>
    {project&&source==="run"&&<RunPicker key={project.id} project={project} bind={bind}/>}
    {project&&readings.length>12&&<input placeholder="搜索设备或参数" value={q} onChange={e=>search(e.target.value)}/>}
    {project&&!!readings.length&&<Select value="" aria-label={equipment?"设备参数":"监控测点"} onValueChange={point=>bind({projectId:project.id,versionId:String(project.version),point})}>
      <option value="" disabled>{equipment?"选择设备参数":"选择数值测点"}</option>
      {matches.slice(0,100).map(([k,value])=><option key={k} value={k} disabled={writable&&isOutputPoint(k)}>{value}</option>)}
    </Select>}
    {matches.length>100&&<small>显示前 100 项，共 {matches.length} 项，请用搜索缩小范围。</small>}
    {readings.length>0&&!matches.length&&<small>没有匹配项</small>}
    {status&&<small>{status}</small>}
  </div>;
}

function FlowTarget({node,change}:{node:TreeNode;change:(n:Partial<TreeNode>)=>void}){
  const target=node.target;
  const [projects,setProjects]=useState<PlantProject[]>([]);
  const [id,setId]=useState(target?.projectId??"");
  const [project,setProject]=useState<PlantProject>();
  const [error,setError]=useState("");
  const root=node.kind==="root",feed=node.kind==="feedOne",label=root?"执行框架":feed?"供料源":"出货口";
  useEffect(()=>{
    const ac=new AbortController();
    request<{projects:PlantProject[]}>(projectPath(),{signal:ac.signal}).then(data=>{
      if(!ac.signal.aborted)setProjects(data.projects.filter(p=>p.status==="ready"));
    }).catch(()=>{if(!ac.signal.aborted)setError("无法读取产线列表");});
    return ()=>ac.abort();
  },[]);
  useEffect(()=>{
    if(!id)return;
    const ac=new AbortController();
    setError("");setProject(undefined);
    request<{project:PlantProject}>(projectPath(id),{signal:ac.signal}).then(data=>{
      if(!ac.signal.aborted && data.project.id===id)setProject(data.project);
    }).catch(()=>{if(!ac.signal.aborted)setError("无法读取设备列表");});
    return ()=>ac.abort();
  },[id]);
  const options=root?project?.frames?.filter(f=>f.controller).map(f=>({projectId:project.id,version:project.version,frameId:f.id,objectId:'controller',frameName:f.name,label:f.name}))??[]:project?.frames?.flatMap(f=>f.objects.filter(o=>o.type===(feed?"Source":"Drain")).map(o=>({
    projectId:project.id,version:project.version,frameId:f.id,objectId:o.id,label:deviceLabel(o),frameName:f.name
  })))??[];
  const selected=target && options.findIndex(o=>o.frameId===target.frameId && o.objectId===target.objectId &&
    o.version===target.version && o.projectId===target.projectId);
  return <>
    <div>产线项目<Select aria-label="产线项目" value={id} onValueChange={v=>{setId(v);change({target:undefined});}}>
      <option value="" disabled>选择项目</option>
      {projects.map(p=><option key={p.id} value={p.id}>{p.name} · V{p.version}</option>)}
    </Select></div>
    {project&&<div>{label}<Select aria-label={label} value={selected==null||selected<0?"":String(selected)} onValueChange={v=>{
      const {projectId,version,frameId,objectId,label}=options[Number(v)];
      change({target:{projectId,version,frameId,objectId,label}});
    }}>
      <option value="" disabled>选择{label}</option>
      {options.map((o,i)=><option key={i} value={String(i)}>{root?o.label:o.frameName+" / "+o.label}</option>)}
    </Select></div>}
    {error&&<small role="alert">{error}</small>}
    {project && !options.length&&<small>此模型没有可用的{label}</small>}
    {target&&<button className="bt-link" onClick={()=>{setId("");change({target:undefined});}}>解除节点绑定</button>}
    <small>{root?"可直接选择产线和事件控制器所在框架。未选时从设备和子树绑定推断。":feed?"该供料源由行为树接管。每次执行放行一件，随后停止供料。":"有已跟踪物料时等待该件出货，否则等待出口的下一件物料。"}</small>
  </>;
}

type Props={
  doc:TreeDoc; node?:TreeNode; library:TreeDoc[]; runtime?:TreeRuntime;
  edit:(doc:TreeDoc)=>void; update:(node:TreeNode)=>void; select:(id:string)=>void;
  remove:()=>void; notify:(message:string)=>void;
};
function Numeric({value,change,min,label}:{value?:number;change:(v:number)=>void;min?:number;label:string}) {
  const [text,setText]=useState(String(value??""));
  useEffect(()=>{setText(String(value??""));},[value]);
  return <input type="number" aria-label={label} step="any" min={min} value={text}
    onChange={e=>{setText(e.target.value);if(Number.isFinite(e.target.valueAsNumber))change(e.target.valueAsNumber);}}
    onBlur={()=>setText(String(value??""))}/>;
}
// Resolve labels on the authorized project version. Only identifiers are persisted.
function useSourceLabels(doc:TreeDoc) {
  const [labels,setLabels]=useState(new Map<string,string>());
  useEffect(()=>{
    const controller=new AbortController();
    const versions=new Map<string,Promise<Awaited<ReturnType<typeof fetchParameters>>>>();
    setLabels(new Map());
    for(const b of Object.values(doc.bindings??{})){
      const p=decodeRunPoint(b.point);
      if(!p&&!isParameter(b.point)&&!isOutputPoint(b.point))continue;
      const ref=JSON.stringify([b.projectId,b.versionId]);
      if(!versions.has(ref))versions.set(ref,fetchParameters(b.projectId,b.versionId,controller.signal));
      versions.get(ref)!.then(data=>{
        const name=p?"仿真 · "+runLabel(p,data.devices.get(JSON.stringify([p.frameId,p.objectId]))):data.labels.get(b.point);
        if(!controller.signal.aborted&&name)setLabels(previous=>new Map(previous).set(JSON.stringify(b),data.projectName+" · V"+b.versionId+" / "+name));
      }).catch(()=>{ /* Preserve the identifiers if the source is no longer available. */ });
    }
    return ()=>controller.abort();
  },[doc.bindings]);
  return (b:InputBinding)=>labels.get(JSON.stringify(b))??((isRunPoint(b.point)?"仿真":isOutputPoint(b.point)?"实时仿真":isParameter(b.point)?"设备参数":"现场")+" · V"+b.versionId+" / "+pointLabel(b.point));
}
function Variables({doc,edit,notify,runtime,source}:Props & {source:(b:InputBinding)=>string}) {
  const [name,setName]=useState("");
  const [picking,setPicking]=useState("");
  const [mode,setMode]=useState<Source>("equipment");
  function setBinding(key:string,source?:InputBinding) {
    const bindings={...doc.bindings};
    if(source)bindings[key]=source;else delete bindings[key];
    setPicking("");edit({...doc,bindings});
  }
  return <div className="bt-stack">
    <div className="bt-row"><b>变量初值</b><small>运行值</small></div>
    {Object.entries(doc.variables).map(([key,value])=>{
      const binding=doc.bindings?.[key];
      const control=key.startsWith("暂停实时计算@");
      const writable=doc.nodes.some(n=>n.key===key && (n.kind==="set"||n.kind==="add"));
      return <section className="bt-var" key={key}>
        <div className="bt-row"><strong title={key}>{variableLabel(key)}</strong><output>{runtime?.variables[key]??"—"}</output></div>
        {binding?<small title={binding.projectId}>{source(binding)}</small>:control?<small>控制指令 · 赋值为 1 时请求暂停</small>:<Numeric label={key} value={value} change={v=>edit({...doc,variables:{...doc.variables,[key]:v}})}/>}
        <div className="bt-row">{control&&!binding?<small>初值 {value}</small>:<button onClick={()=>binding?setBinding(key):setPicking(picking===key?"":key)}>{binding?"解除绑定":picking===key?"取消":"绑定数据"}</button>}
          <button title={"删除变量 "+key} onClick={()=>{
            if(doc.nodes.some(n=>n.key===key))return notify("该变量正被节点引用");
            const variables={...doc.variables},bindings={...doc.bindings};
            delete variables[key];delete bindings[key];edit({...doc,variables,bindings});
          }}><Icon name="remove"/></button>
        </div>
        {picking===key&&<>
          <div className="bt-row bt-source">
            <button aria-pressed={mode==="equipment"} onClick={()=>setMode("equipment")}>设备参数</button>
            <button aria-pressed={mode==="monitor"} onClick={()=>setMode("monitor")}>监控测点</button>
            <button aria-pressed={mode==="run"} onClick={()=>setMode("run")}>仿真结果</button>
          </div>
          <BindingPicker key={mode} source={mode} writable={writable} bind={b=>setBinding(key,b)}/>
        </>}
      </section>;
    })}
    <form className="bt-row" onSubmit={e=>{
      e.preventDefault();const k=name.trim();
      if(!k || Object.hasOwn(doc.variables,k) || ["__proto__","prototype","constructor"].includes(k))return notify("请填写有效且唯一的变量名");
      if(Object.keys(doc.variables).length>=256)return notify("变量数已达 256 个");
      edit({...doc,variables:{...doc.variables,[k]:0}});setName("");
    }}><input placeholder="变量名称" value={name} onChange={e=>setName(e.target.value)} maxLength={64}/>
      <button className="bt-soft" title="新增变量"><Icon name="add"/></button>
    </form>
    <small>同名变量由主树与子树共享。出口计数只读，设备参数在执行到赋值或累加节点时修改本次仿真副本。</small>
  </div>;
}
export function Inspector(p:Props) {
  const {node:n,doc,update}=p;
  const source=useSourceLabels(doc);
  const binding=n?.key?doc.bindings?.[n.key]:undefined;
  const outlet=outputBinding(doc);
  const pause=outlet&&n?.kind==="set"?pauseKey(outlet.projectId,outlet.versionId):undefined;
  const [variables,setVariables]=useState(false);
  useEffect(()=>{setVariables(false);},[n?.id,doc.id]);
  function change(props:Partial<TreeNode>) {if(n)update({...n,...props});}
  const label=n&&numberLabels[n.kind];
  return <aside className="bt-inspector">
    <div className="bt-tabs">
      <button aria-pressed={!variables} onClick={()=>setVariables(false)}>节点参数</button>
      <button aria-pressed={variables} onClick={()=>setVariables(true)}>变量 <em>{Object.keys(doc.variables).length}</em></button>
    </div>
    <div className="bt-scroll">
    {variables?<Variables {...p} source={source}/>:n?<div className="bt-stack" key={n.id}>
      <div className={"bt-type "+tone(n.kind)}><i><Icon name={n.kind}/></i><b>{nodeLabels[n.kind]}</b>
        {n.kind!=="root"&&<button title="删除节点" onClick={p.remove}><Icon name="remove"/></button>}
      </div>
      <label>节点名称<input value={n.name} onChange={e=>change({name:e.target.value})} maxLength={80}/></label>
      {(n.kind==="root"||n.kind==="feedOne"||n.kind==="waitExit")&&<FlowTarget node={n} change={change}/>}
      {usesVariable(n.kind)&&<div><div className="bt-row">{n.kind==="device"?"作业时长（秒）":"变量"}<button className="bt-link" onClick={()=>setVariables(true)}>管理变量</button></div>
        <Select value={n.key??""} aria-label="节点变量" onValueChange={key=>{
          if(key!==pause)return change({key});
          p.edit({...doc,variables:{...doc.variables,[key]:0},nodes:doc.nodes.map(item=>item===n?{...item,key,value:1}:item)});
        }}>
          <option value="" disabled>请选择变量</option>
          {Object.keys(doc.variables).map(k=><option key={k} value={k} disabled={(n.kind==="set"||n.kind==="add")&&isOutputPoint(doc.bindings?.[k]?.point??"")}>{variableLabel(k)}</option>)}
          {pause&&!Object.hasOwn(doc.variables,pause)&&<option value={pause}>暂停实时计算</option>}
        </Select>
      </div>}
      {binding&&<small className="bt-origin" title={pointLabel(binding.point)}>{source(binding)}</small>}
      {(n.kind==="set"||n.kind==="add")&&<small>{binding && isParameter(binding.point)
        ? binding.point.includes('"Number"')?"投料数量设为 0 会停止新投料，已在制的工件继续加工。":"由 Plant 在执行本节点时写入设备参数。"
        : n.key?.startsWith("暂停实时计算@") ? "赋值为 1 时，本次实时计算暂停一次。"
        : n.key?.startsWith("停止实时计算@") ? "赋值为 1 时触发停止。"
        : "当前只修改树内变量。要调整设备，请在「变量」中给同一变量绑定设备参数。"}</small>}
      {compares(n.kind)&&binding&&isOutputPoint(binding.point)&&<div>判断时机
        <Select aria-label="判断时机" value={(n.until??(n.kind==="condition"))?"wait":"now"} onValueChange={v=>change({until:v==="wait"})}>
          <option value="now">立即判断</option><option value="wait">等待条件满足</option>
        </Select>
        <small>立即判断可用于选择分支。等待模式由出口事件唤醒，可用超时节点限制等待时间。</small>
      </div>}
      {n.kind==="pause"&&<small>实时计算暂停后可继续。快速计算在此返回当前结果。</small>}
      {n.kind==="stop"&&<small>结束当前仿真，保留已完成的产出。</small>}
      {n.kind==="device"&&<small>按进入节点时读取的时长模拟作业。不会启动实际设备。</small>}
      {compares(n.kind)&&<div>比较方式<Select value={n.op??""} aria-label="比较方式" onValueChange={op=>change({op:op as Operator})}>{operators.map(op=><option key={op} value={op}>{op}</option>)}</Select></div>}
      {label&&<label>{label}<Numeric label={label} value={n.value} change={value=>change({value})}/></label>}
      {n.kind==="log"&&<label>日志内容<input maxLength={1024} value={n.message??""} onChange={e=>change({message:e.target.value})}/></label>}
      {n.kind==="subtree"&&<div>引用行为树<Select value={n.treeId??""} aria-label="引用行为树" onValueChange={treeId=>change({treeId})}>
        <option value="" disabled>请选择已保存的行为树</option>
        {p.library.filter(d=>d.id!==doc.id).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
      </Select></div>}
      {!!childLimit(n.kind)&&<div className="bt-children"><b>下级节点</b>
        {!n.children.length&&<p>从右侧出口连至下级节点的左端。</p>}
        {n.children.map((id,i)=><div className="bt-row" key={id}>
          <small>{i+1}</small><button onClick={()=>p.select(id)}>{doc.nodes.find(c=>c.id===id)?.name}</button>
          {n.children.length>1&&[-1,1].map(d=><button key={d} title={d<0?"上移":"下移"} disabled={!n.children[i+d]} onClick={()=>{
            const children=[...n.children];[children[i],children[i+d]]=[children[i+d],children[i]];change({children});
          }}>{d<0?"↑":"↓"}</button>)}
          <button title="断开连接" onClick={()=>change({children:n.children.filter(c=>c!==id)})}>×</button>
        </div>)}
      </div>}
      {!usesPlantRuntime(doc,p.library)&&<div className="bt-row bt-debug">执行前断点<button role="switch" aria-label="执行前断点" aria-checked={!!n.breakpoint} onClick={()=>change({breakpoint:!n.breakpoint})}><span/></button></div>}
      {n.key&&<div className="bt-row"><small>{variableLabel(n.key)} · {p.runtime?"运行值":doc.bindings?.[n.key]?"数据绑定":"初值"}</small><output>{p.runtime?.variables[n.key]??(doc.bindings?.[n.key]?"运行时读取":doc.variables[n.key])}</output></div>}
    </div>:<small>选择节点查看参数</small>}
    </div>
  </aside>;
}
