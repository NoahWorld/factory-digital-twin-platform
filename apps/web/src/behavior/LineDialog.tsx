import {useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {errorPresentation,request} from "../api";
import {Select} from "../components/Select";
import {projectPath,type PlantProject} from "../plant-lines/model";
import {BindingVersion,useProjectVersion} from "./binding-version";
import {framesForLine,lineTarget,type Line,type Target} from "./equipment";
import "./line-dialog.css";

export function BindingDialog({title,close,children,wide=false}:{title:string;close:()=>void;children:ReactNode;wide?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog className={"bt-bind"+(wide?" bt-wide":"")} ref={ref} aria-label={title}
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();close();}}>
    <div className="bt-bind-head"><strong>{title}</strong><button aria-label="关闭窗口" onClick={close}>×</button></div>
    {children}
  </dialog>;
}

// Resolve the exact version named by the tree. Never silently use a newer
// upload if an existing binding loses access to its original version.
export function useProjectChoice(line?:Line) {
  const [items,setItems]=useState<PlantProject[]>([]);
  const [selected,choose]=useState("");
  const [listError,report]=useState("");
  const [revision,reload]=useState(0);
  const current=items.find(p=>p.id===selected);
  const id=line?.projectId??current?.id,version=line?.version??current?.version;
  const fixed=!!line;
  const editor=useContext(BindingVersion);
  const shared=fixed&&editor?.id===id&&editor?.version===version?editor:undefined;
  const local=useProjectVersion(shared?undefined:id,version);
  const detail=shared??local;
  const error=listError||detail.error;
  useEffect(()=>{
    if(fixed)return;
    const ac=new AbortController();
    request<{projects:PlantProject[]}>(projectPath(),{signal:ac.signal,cache:"no-store"}).then(data=>{
      if(ac.signal.aborted)return;
      const ready=data.projects.filter(p=>p.status==="ready");
      setItems(ready);
      if(!ready.length)report("暂无已解析的产线，请先在「SMT 产线」创建并解析项目。");
    }).catch(reason=>{if(!ac.signal.aborted)report("无法读取产线列表。"+errorPresentation(reason).message);});
    return ()=>ac.abort();
  },[fixed,revision]);
  function retry(){
    if(listError){report("");reload(n=>n+1);}
    else detail.retry();
  }
  const field=<>
    {!fixed&&<div className="bt-line-field">产线项目
      <Select aria-label="产线项目" value={selected} disabled={!items.length} onValueChange={v=>{
        if(v===selected)return;
        report("");choose(v);local.remember(undefined);
      }}>
        <option value="" disabled>{items.length||error?"选择产线项目":"正在读取产线…"}</option>
        {items.map(p=><option key={p.id} value={p.id}>{p.name} · V{p.version}</option>)}
      </Select>
    </div>}
    {error?<div className="bt-bind-error" role="alert">{error}<button onClick={retry}>重试</button></div>:
      id&&!detail.project&&<small role="status">正在读取设备…</small>}
  </>;
  return {project:detail.project,field,remember:editor?.remember};
}

export function LineDialog({close,accept,editing=false}:{close:()=>void;accept:(t:Target,project:PlantProject)=>void;editing?:boolean}){
  const {project,field,remember}=useProjectChoice();
  const [choice,select]=useState<Target>();
  const controllers=project?.frames?.filter(f=>f.controller)??[];
  const selected=controllers.length===1?controllers[0]:controllers.find(f=>f.id===choice?.frameId&&
    project?.id===choice?.projectId&&project?.version===choice?.version);
  const target=project&&selected?lineTarget(project,selected.id):undefined;
  const devices=project&&target?framesForLine(project,target).flatMap(f=>f.objects):[];
  return <BindingDialog title={editing?"选择产线":"新建行为树"} close={close}>
    <div className="bt-line-body">
      <p>选择产线后，可直接绑定设备、参数和出货口。</p>
      {field}
      {project&&(!controllers.length?<small role="alert">该产线没有可执行的事件控制器，请选择其他产线。</small>:
        controllers.length>1&&<div className="bt-line-field">执行框架
          <Select aria-label="执行框架" value={selected?.id??""} onValueChange={id=>select(lineTarget(project,id))}>
            <option value="" disabled>选择执行框架</option>
            {controllers.map(f=><option key={f.id} value={f.id}>{f.name} · {f.path}</option>)}
          </Select>
        </div>)}
      {selected&&<div className="bt-line-info">
        <strong>执行框架 · {selected.name}</strong>
        <span>供料源 {devices.filter(d=>d.type==="Source").length}　出货口 {devices.filter(d=>d.type==="Drain").length}　含参数设备 {devices.filter(d=>d.parameters.length).length}</span>
      </div>}
    </div>
    <div className="bt-bind-actions"><button onClick={close}>取消</button>
      <button className="bt-confirm" disabled={!target} onClick={()=>{
        if(target&&project){remember?.(project);accept(target,project);}
      }}>{editing?"确认选择":"进入编辑器"}</button></div>
  </BindingDialog>;
}
