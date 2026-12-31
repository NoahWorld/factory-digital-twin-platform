import { auditDownload } from "../auditDownload.ts";
import { useEffect, useRef, useState } from "react";
import { createUuid } from "../uuid";
import { ApiRequestError } from "../api";
import { Select } from "../components/Select";
import { childLimit, nodeLabels, validateTree, type NodeKind, type TreeDoc, type TreeNode } from "./runtime";
import { connect, fetchPlantVersion, groups, newNode, template } from "./editor";
import { LineDialog } from "./LineDialog";
import { boundLine, lineTarget, type Target } from "./equipment";
import { BindingVersion, projectError, useProjectVersion } from "./binding-version";
import type { PlantProject } from "../plant-lines/model";
import { Graph, Icon, tone } from "./Graph";
import { Inspector } from "./Inspector";
import { statuses, useDebug } from "./useDebug";
import { listTrees, removeTree, storeTree, type Library, type StoredTree } from "./storage";
import { BatchPicker, BatchStatus } from "./BatchPicker";
import { loadBatch, parseBatchLink } from "./batch-source";
import { bottlingTemplate } from "./bottling";
import { compileProgram, usesPlantRuntime, startHref } from "./live-start";
import "./behavior.css";

function Toolbox({insert}:{insert:(kind:NodeKind)=>void}) {
  const [q,search]=useState("");
  return <aside className="bt-palette">
    <div className="bt-row bt-heading"><b>节点库</b><small>拖入画布</small></div>
    <label className="bt-search"><Icon name="search"/><input placeholder="搜索节点" value={q} onChange={e=>search(e.target.value)}/></label>
    <div className="bt-scroll">
      {groups.map(group=>{
        const items=group.kinds.filter(k=>(nodeLabels[k]+k).toLowerCase().includes(q.trim().toLowerCase()));
        return items.length?<section key={group.name}>
          <h3>{group.name}<em>{items.length}</em></h3>
          <div>{items.map(kind=><button draggable key={kind} className={tone(kind)} data-kind={kind}
            onDragStart={e=>{e.dataTransfer.setData("application/x-bt-node",kind);e.dataTransfer.effectAllowed="copy";}}
            onClick={()=>insert(kind)}><Icon name={kind}/>{nodeLabels[kind]}</button>)}</div>
        </section>:null;
      })}
    </div>
  </aside>;
}

function message(e:unknown) {
  if(e instanceof ApiRequestError) return e.context.status===409?"文档已变更，请另存副本后刷新":
    e.context.status===403?"当前账号没有操作权限":"行为树服务暂不可用，请重试";
  return e instanceof Error?e.message:"操作失败，请重试";
}

type Props={batchQuery?:string;userId:string;back:string;canSave:boolean;canDelete:boolean;allowLocal:boolean};
export default function BehaviorPage({userId,back,canSave,canDelete,allowLocal,batchQuery}:Props) {
  const key="factory-twin:behavior-v1:"+userId;
  const [lib,setLib]=useState<Library>();
  const [loadError,setLoadError]=useState("");
  const [reload,setReload]=useState(0);
  const [doc,setDoc]=useState<TreeDoc>(()=>template());
  const binding=boundLine(doc);
  const version=useProjectVersion(binding?.projectId,binding?.version);
  const [initial,setInitial]=useState(doc);
  const [past,setPast]=useState<TreeDoc[]>([]),[future,setFuture]=useState<TreeDoc[]>([]);
  const [selected,select]=useState(doc.nodes[2]?.id);
  const [open,setOpen]=useState(false);
  const [creating,setCreating]=useState(false);
  const [pickingBatch,setPickingBatch]=useState(false);
  const [saving,setSaving]=useState(false);
  const [toast,notify]=useState("");
  const [collapsed,collapse]=useState(false);
  const [filter,setFilter]=useState(false);
  const drawer=useRef<HTMLDialogElement>(null);
  const node=doc.nodes.find(n=>n.id===selected);
  const library=lib?.items.map(s=>s.document)??[];
  const stored=lib?.items.find(s=>s.document.id===doc.id);
  const debug=useDebug(doc,library,select,notify);
  const r=debug.runtime;
  const dirty=doc!==initial;
  const issues=validateTree(doc,library);
  const flow=usesPlantRuntime(doc,library);
  let nodeCount=0;
  if(flow&&!issues.length){
    try{nodeCount=compileProgram(doc,library).steps.length;}
    catch(e){issues.push(e instanceof Error?e.message:"产线配置不完整");}
  }

  useEffect(()=>{
    const controller=new AbortController();
    setLoadError("");
    const query=new URLSearchParams(batchQuery);
    const treeId=query.get("tree"), preset=query.get("preset");
    const link=batchQuery && parseBatchLink(batchQuery);
    const line=preset==="empty"&&query.size===4&&query.get("project")&&query.get("version")&&query.get("frame");
    if(batchQuery && !link && !line && !(query.size===1 && (treeId || preset))) {
      setLoadError("无效的行为树地址"); return;
    }
    Promise.all([listTrees(key,controller.signal,allowLocal),link ? loadBatch(link,controller.signal) : undefined,
      line?fetchPlantVersion(query.get("project")!,query.get("version")!,controller.signal)
        .catch(reason=>{throw Error(projectError(reason));}):undefined])
      .then(([result,batch,project])=>{
        if(controller.signal.aborted)return;
        if(batch)load(batch);
        else if(treeId){
          const saved=result.items.find(item=>item.document.id===treeId);
          if(!saved)throw Error("行为树不存在或无权访问");
          load(saved.document);
        }else if(project&&line)startTree(lineTarget(project,line),project);
        else if(preset==="bottling")load(bottlingTemplate());
        else if(preset==="empty"){load(template("empty"));setCreating(true);}
        else if(preset==="quality"||preset==="feed")load(template(preset));
        else if(preset)throw Error("行为树模板不存在");
        else if(result.items[0])load(result.items[0].document);
        setLib(result);
      }).catch(e=>{
        if(!controller.signal.aborted)setLoadError(link && e instanceof ApiRequestError ?
          "无法读取批次，请检查访问权限或仿真记录是否已过期。" : message(e));
      });
    return ()=>controller.abort();
  },[key,reload,allowLocal,batchQuery]);
  useEffect(()=>{
    if(!toast)return;
    const id=window.setTimeout(()=>notify(""),4200);
    return ()=>window.clearTimeout(id);
  },[toast]);
  useEffect(()=>{
    if(open)drawer.current?.showModal();else drawer.current?.close();
  },[open]);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);

  function load(d:TreeDoc,project?:PlantProject) {
    version.remember(project);
    debug.reset();setDoc(d);setInitial(d);setPast([]);setFuture([]);select(d.nodes.find(n=>n.kind==="condition")?.id??d.nodes[0]?.id);
    setOpen(false);setFilter(false);
  }
  function startTree(target:Target,project:PlantProject){
    const next=template("empty");
    next.nodes[0].target=target;
    load(next,project);
    setCreating(false);
  }
  useEffect(()=>{
    if(stored && window.location.hash.startsWith("#/behavior?")){
      window.history.replaceState(window.history.state,"","#/behavior?tree="+encodeURIComponent(stored.document.id));
    }
  },[stored]);
  function proceed() {return !dirty||window.confirm("尚有未保存的修改，确定离开当前行为树？");}
  function edit(d:TreeDoc) {
    if(saving)return;
    debug.reset();setPast([...past.slice(-39),doc]);setFuture([]);setDoc(d);
  }
  function undo() {
    if(!past.length||saving)return;
    debug.reset();setFuture([doc,...future]);setDoc(past[past.length-1]);setPast(past.slice(0,-1));
  }
  function redo() {
    if(!future.length||saving)return;
    debug.reset();setPast([...past,doc]);setDoc(future[0]);setFuture(future.slice(1));
  }
  function update(next:TreeNode) {
    edit({...doc,nodes:doc.nodes.map(n=>n.id===next.id?next:n)});
  }
  function disconnect(parent:string,child:string) {
    const n=doc.nodes.find(c=>c.id===parent);
    if(n)update({...n,children:n.children.filter(id=>id!==child)});
  }
  function remove() {
    if(!node||node.kind==="root")return;
    edit({...doc,nodes:doc.nodes.filter(n=>n!==node).map(n=>({...n,children:n.children.filter(id=>id!==node.id)}))});
    select(doc.nodes.find(n=>n.children.includes(node.id))?.id??doc.nodes[0].id);
  }
  function add(kind:NodeKind,x?:number,y?:number) {
    if(doc.nodes.length>=500)return notify("节点数已达 500，请拆分为子树");
    const parent=node&&node.children.length<childLimit(node.kind)?node:undefined;
    const anchor=parent??node??doc.nodes[0];
    const px=x??(anchor?.x??0)+(parent?230:0);
    let py=y??(anchor?.y??0)+(parent?0:96);
    if(y===undefined)while(doc.nodes.some(n=>Math.abs(n.x-px)<182&&Math.abs(n.y-py)<78))py+=96;
    const next=newNode(kind,px,py,doc);
    const draft={...doc,nodes:[...doc.nodes,next]};
    edit(parent&&x===undefined?connect(draft,parent.id,next.id):draft);
    select(next.id);
    if(!parent||x!==undefined)notify("从上级节点右侧圆点连至新节点左端");
  }

  async function save(copy=false) {
    if(saving||!lib||!canSave||(!lib.online&&!allowLocal))return;
    if(!doc.name.trim()||doc.nodes.some(n=>!n.name.trim()))return notify("请先填写行为树和节点名称");
    const draft=copy?{...doc,id:createUuid(),name:doc.name.slice(0,74)+" 副本"}:doc;
    setSaving(true);
    try {
      const row=await storeTree(key,lib,draft);
      setLib({...lib,items:[row,...lib.items.filter(s=>s.document.id!==draft.id)]});
      if(copy)load(row.document);else {setInitial(doc);setOpen(false);}
      notify(row.local?"已保存到本机":"已保存到我的行为树");
    } catch(e){notify(message(e));}finally{setSaving(false);}
  }
  async function discard(row:StoredTree) {
    if(!lib||saving)return;
    if(library.some(d=>d.nodes.some(n=>n.treeId===row.document.id)))return notify("仍有行为树引用它，请先解除引用");
    if(!window.confirm("确认删除「"+row.document.name+"」"+(row.document.id===doc.id&&dirty?"及未保存的修改":"")+"？"))return;
    setSaving(true);
    try {
      await removeTree(key,row);
      const items=lib.items.filter(s=>s!==row);
      setLib({...lib,items});
      if(row.document.id===doc.id)load(items[0]?.document??template());
      notify("已删除行为树");
    } catch(e){notify(message(e));}finally{setSaving(false);}
  }
  function exportJSON() {
    const url=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download=doc.name+".json";auditDownload(a,"行为树",doc.id);
    window.setTimeout(()=>URL.revokeObjectURL(url),5000);
  }
  async function importJSON(file:File) {
    try {
      if(file.size>262144)throw Error("文件超过 256 KiB");
      const input:TreeDoc=JSON.parse(await file.text());
      const [error]=validateTree(input,library);
      if(error)throw Error(error);
      if(input.nodes.length>500||Object.keys(input.variables).length>256||input.name.length>80)throw Error("文件超出编辑器限制");
      if(input.bindings && Object.entries(input.bindings).some(([k,b])=>!Object.hasOwn(input.variables,k)||
        !b||![b.projectId,b.versionId,b.point].every(s=>typeof s==="string"&&s.trim())))throw Error("监控绑定格式无效");
      if(proceed())load({...input,id:createUuid()});
    } catch(e){notify(e instanceof SyntaxError?"请选择有效的 JSON 文件":message(e));}
  }
  useEffect(()=>{
    function handle(e:KeyboardEvent) {
      if(open||creating||document.querySelector(".bt-bind[open]"))return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();void save();return;}
      if((e.target as Element)?.closest("input,textarea,button,[contenteditable]"))return;
      if(e.key==="Delete")remove();
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();if(e.shiftKey)redo();else undo();}
    }
    window.addEventListener("keydown",handle);
    return ()=>window.removeEventListener("keydown",handle);
  });
  if(!lib)return <main className="bt-loading">{loadError||"正在打开行为树…"} {loadError&&<><button onClick={()=>setReload(reload+1)}>重试</button><a href={batchQuery?"#/behavior":back}>{batchQuery?"返回行为树":"返回项目"}</a></>}</main>;
  const writable=canSave&&(lib.online||allowLocal);
  const line=stored && !dirty && (!flow||!issues.length) ? startHref(doc,library) : undefined;
  const logs=(r?.logs??[]).filter(l=>!filter||l.status==="failure"||l.status==="error").slice(-100).reverse();
  const alert=toast&&<div className="bt-toast" role="status">{toast}</div>;
  return <main className="bt-app">
    <header>
      <a href={back} title="返回行为树管理" aria-label="返回行为树管理" onClick={e=>{if(!proceed())e.preventDefault();}}><Icon name="back"/></a>
      <h1><Icon name="subtree"/>行为树</h1>
      <button className="bt-soft" onClick={()=>setOpen(true)}><Icon name="folder"/>树库</button>
      <input aria-label="行为树名称" value={doc.name} onChange={e=>edit({...doc,name:e.target.value})} maxLength={80}/>
      <small title={stored?.updatedAt}>{dirty?"未保存":stored?.local?"本机草稿":stored?"已保存":"新建草稿"}</small>
      <div className="bt-actions">
        {line&&<a className={flow?"bt-run":"bt-soft"} href={line} target="_blank" rel="noreferrer" title="打开产线并选中当前行为树">去产线试算 ↗</a>}
        {flow?<small>{issues.length?"请检查产线配置":dirty||!stored?"保存后可在产线运行":"Plant 执行"}</small>:<>
        <button className="bt-run" title="仅在编辑器内推演，不提交 Plant 仿真" disabled={debug.starting} onClick={()=>debug.running?debug.pause():void debug.start(true)}>
          <Icon name={debug.running?"pause":"root"}/>{debug.running?"暂停":debug.paused?"继续":"运行"}</button>
        <button disabled={debug.starting||debug.running} onClick={()=>void debug.start(false)}><Icon name="step"/>单步</button>
        <button disabled={!r&&!debug.starting} onClick={debug.reset}><Icon name="retry"/>复位</button>
        <Select value={debug.speed} aria-label="调试速度" onValueChange={v=>debug.setSpeed(Number(v))}>
          {[.5,1,2,4,10].map(n=><option key={n} value={n}>{n}×</option>)}
        </Select>
        </>}
      </div>
      <button className="bt-save" disabled={saving||!writable} onClick={()=>void save()}><Icon name="save"/>{!writable?"只读":saving?"保存中":lib.online?"保存":"本机保存"}</button>
    </header>
    <Toolbox insert={add}/>
    <div className="bt-main">
      <div className="bt-summary">
        <span className={"bt-signal "+(debug.paused?"paused":r?.status??"")}>{debug.status}</span>
        <small>{doc.nodes.length} 个节点</small>
        <button title={issues[0]} className={issues.length?"bt-warn":""} onClick={()=>notify(issues[0]??"结构检查通过")}>{issues.length?"检查连线与配置":"结构正常"}</button>
        {flow?<small className="bt-current-line">{doc.nodes.find(n=>n.kind==="root")?.target?.label??"产线仿真"}</small>:<><small>本地推演</small><output>{(r?.time??0).toFixed(2)} s</output></>}
      </div>
      <BatchStatus doc={doc} runtime={r}/>
      <Graph key={doc.id} doc={doc} library={library} selected={selected} select={select} update={update}
        runtime={r} paused={debug.paused} add={add} removeWire={disconnect}
        wire={(from,to)=>{try{edit(connect(doc,from,to));select(to);notify("");}catch(e){notify(message(e));}}}
        undo={undo} redo={redo} canUndo={!!past.length} canRedo={!!future.length} onCancel={()=>notify("")}/>
      {flow?<section className="bt-logs hidden-logs">
        <div className="bt-row"><Icon name="log"/><small>{issues[0]||("展开后 "+nodeCount+" 个节点 · "+(line?"点击「去产线试算」，快速计算和实时计算均由 Plant 执行。":"保存后可去产线试算。"))}</small></div>
      </section>:<section className={"bt-logs"+(collapsed?" hidden-logs":"")}>
        <div className="bt-row"><button onClick={()=>collapse(!collapsed)}><Icon name="log"/>执行日志 <em>{r?.logs.length??0}</em>{collapsed?"⌃":"⌄"}</button>
          <small>{r?.steps??0} 步</small>
          <button aria-pressed={filter} onClick={()=>setFilter(!filter)}>仅看异常</button>
        </div>
        {!collapsed&&<div className="bt-log-list">
          {!logs.length&&<p>{filter?"暂无异常":issues[0]||"运行或单步调试后，这里会显示每一步的执行结果。"}</p>}
          {logs.map((l,i)=><button key={i} onClick={()=>select(l.treeId===doc.id?l.nodeId:doc.nodes.find(n=>n.treeId===l.treeId)?.id??selected)}>
            <time>{l.time.toFixed(2)} s</time><span className={l.status}>{statuses[l.status]}</span>
            <b>{l.name}</b><span>{l.message}</span>
          </button>)}
        </div>}
      </section>}
    </div>
    <BindingVersion.Provider value={version}>
      <Inspector {...{doc,node,library,select,update,edit,remove,notify}} runtime={r}/>
    </BindingVersion.Provider>
    {creating&&<LineDialog close={()=>{
      setCreating(false);
      if(!open)window.location.hash=back;
    }} accept={(target,project)=>{if(proceed())startTree(target,project);}}/>}
    {!open&&alert}
    <dialog className="bt-dialog" ref={drawer} onClose={()=>{setOpen(false);setPickingBatch(false);}}>
      <div className="bt-row"><b>行为树库</b><button title="关闭" onClick={()=>setOpen(false)}>×</button></div>
      <div className="bt-row">
        <button className="bt-soft" disabled={!writable||saving} onClick={()=>setCreating(true)}><Icon name="add"/>新建</button>
        <button disabled={!writable||saving} onClick={()=>void save(true)}>另存副本</button>
        <button onClick={exportJSON}>导出 JSON</button>
        <label>导入 JSON<input hidden type="file" accept=".json" onChange={e=>{const f=e.target.files?.[0];if(f)void importJSON(f);e.target.value="";}}/></label>
      </div>
      <h3>示例模板</h3>
      <div className="bt-row">
        <button className="bt-soft" onClick={()=>{if(proceed())load(template());}}>自动上料与加工</button>
        <button className="bt-soft" onClick={()=>{if(proceed())load(template("quality"));}}>质检分流</button>
      </div>
      <div className="bt-batch-option">
        <div className="bt-row"><h3>水果灌装线 · 批次复核</h3>
          <button className="bt-soft" onClick={()=>{if(proceed())load(bottlingTemplate());}}>手动试算</button>
          <button aria-expanded={pickingBatch} onClick={()=>setPickingBatch(!pickingBatch)}>绑定仿真记录</button>
        </div>
        {pickingBatch && <BatchPicker load={batch=>{if(proceed())load(batch);}}/>}
      </div>
      <h3>我的行为树</h3>
      {!lib.items.length&&<small>保存后可在这里打开，或作为子树复用。</small>}
      {lib.items.map(item=><div className="bt-row bt-entry" key={item.document.id}>
        <button onClick={()=>{if(!saving&&proceed())load(item.document);}}>{item.document.name}</button>
        <small>{item.local?"本机":"账号"} · {item.document.nodes.length} 节点</small>
        {canDelete&&<button title="删除行为树" onClick={()=>void discard(item)}><Icon name="remove"/></button>}
      </div>)}
      {open&&alert}
    </dialog>
  </main>;
}
