import { useEffect, useRef, useState } from "react";
import { createUuid } from "../uuid";
import { ApiRequestError } from "../api";
import { Icon } from "./Graph";
import { LineDialog } from "./LineDialog";
import { listTrees, removeTree, storeTree, type Library, type StoredTree } from "./storage";
import "./library.css";

type Props={userId:string; canSave:boolean; canDelete:boolean; allowLocal:boolean};
type Action={kind:"重命名"|"复制"|"删除"; item:StoredTree};
const presets=[
  ["feed","sequence","自动上料与加工","库存检查、并行备料与加工"],
  ["quality","selector","质检分流","根据合格率选择处理分支"],
  ["bottling","condition","水果灌装线 · 批次复核","核对投入、在制与出货数量"],
] as const;
const href=(id:string)=>"#/behavior?tree="+encodeURIComponent(id);
function explain(e:unknown){
  if(e instanceof ApiRequestError){
    if(e.context.status===409)return "行为树已变更，请刷新列表后重试。";
    if(e.context.status===403)return "当前账号没有操作权限。";
  }
  return e instanceof Error?e.message:"操作失败，请重试。";
}

export default function BehaviorLibrary({userId,canSave,canDelete,allowLocal}:Props){
  const key="factory-twin:behavior-v1:"+userId;
  const [lib,setLib]=useState<Library>();
  const [query,search]=useState("");
  const [revision,reload]=useState(0);
  const [error,report]=useState("");
  const [action,setAction]=useState<Action>();
  const [creating,setCreating]=useState(false);
  const [name,setName]=useState("");
  const [busy,setBusy]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const cancel=new AbortController();
    report("");setLib(undefined);
    listTrees(key,cancel.signal,allowLocal).then(data=>{
      if(!cancel.signal.aborted)setLib(data);
    }).catch(e=>{if(!cancel.signal.aborted)report(explain(e));});
    return ()=>cancel.abort();
  },[key,allowLocal,revision]);
  useEffect(()=>{if(action)dialog.current?.showModal();else dialog.current?.close();},[action]);
  const writable=canSave && (lib?.online||allowLocal);
  const rows=lib?.items.filter(({document})=>document.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
  function start(kind:Action["kind"],item:StoredTree){
    setName(kind==="复制"?item.document.name.slice(0,76)+" 副本":item.document.name);
    report("");setAction({kind,item});
  }
  async function submit(){
    if(!action||!lib||busy)return;
    const {kind,item}=action;
    const doc=item.document;
    setBusy(true);report("");
    try{
      if(kind==="删除"){
        const parent=lib.items.find(row=>row.document.nodes.some(n=>n.treeId===doc.id));
        if(parent)throw Error("「"+parent.document.name+"」仍在引用这棵树，请先解除引用。");
        await removeTree(key,item);
        setLib({...lib,items:lib.items.filter(row=>row!==item)});
      }else{
        const next={...doc,id:kind==="复制"?createUuid():doc.id,name:name.trim()};
        const saved=await storeTree(key,lib,next);
        setLib({...lib,items:[saved,...lib.items.filter(row=>row.document.id!==next.id)]});
        search("");
      }
      setAction(undefined);
    }catch(e){report(explain(e));}finally{setBusy(false);}
  }
  return <section className="workspace-content tree-library" aria-label="行为树管理">
    <div className="tl-bar">
      <h2>我的行为树 {lib&&<small>{lib.items.length}</small>}</h2>
      <input type="search" aria-label="搜索行为树" placeholder="搜索行为树名称" value={query} onChange={e=>search(e.target.value)}/>
      <button className="secondary-button" onClick={()=>reload(v=>v+1)}>刷新</button>
      {writable&&<button className="primary-button" onClick={()=>setCreating(true)}><Icon name="add"/>新建行为树</button>}
    </div>
    {creating&&<LineDialog close={()=>setCreating(false)} accept={target=>{
      window.location.hash="#/behavior?"+new URLSearchParams({preset:"empty",project:target.projectId,
        version:String(target.version),frame:target.frameId});
    }}/>}
    {error&&!action&&<p role="alert">{error}</p>}
    {!lib&&!error&&<p role="status">正在读取行为树…</p>}
    {lib&&<>
      {!lib.online&&<p>{allowLocal?"当前使用本机树库，仅在此浏览器可用。":"行为树服务尚未启用，当前仅可查看模板。"}</p>}
      <div className="tl-list">
        {rows?.length?<table>
          <thead><tr><th>行为树名称</th><th>节点</th><th>变量</th><th>保存位置</th><th>最近修改</th><th>操作</th></tr></thead>
          <tbody>{rows.map(item=>{
            const doc=item.document;
            return <tr key={doc.id}>
              <td><a href={href(doc.id)}><Icon name="subtree"/>{doc.name}</a>
                <small className="tl-line">{doc.nodes.find(n=>n.kind==="root")?.target?.label}</small></td>
              <td>{doc.nodes.length}</td><td>{Object.keys(doc.variables).length}</td><td>{item.local?"本机":"账号"}</td>
              <td>{new Date(item.updatedAt).toLocaleString("zh-CN",{hour12:false})}</td>
              <td><div className="tl-actions">
                <a href={href(doc.id)}>{writable?"编辑":"查看"}</a>
                {writable&&<><button onClick={()=>start("重命名",item)}>重命名</button><button onClick={()=>start("复制",item)}>复制</button></>}
                {canDelete&&<button className="tl-delete" onClick={()=>start("删除",item)}>删除</button>}
              </div></td>
            </tr>;
          })}</tbody>
        </table>:<div className="tl-empty"><Icon name="subtree"/><b>{query.trim()?"没有匹配的行为树":"还没有保存的行为树"}</b>
          {query.trim()?<button onClick={()=>search("")}>清空搜索</button>:<span>从下方模板开始，或{writable?"新建一棵空白行为树。":"在编辑器中试运行规则。"}</span>}
        </div>}
      </div>
    </>}
    <h3>内置模板</h3>
    <div className="tl-templates">{presets.map(([id,icon,title,description])=>
      <a key={id} href={"#/behavior?preset="+id}><Icon name={icon}/><strong>{title}</strong><span>{description}</span></a>
    )}</div>
    <dialog ref={dialog} onCancel={e=>{if(busy)e.preventDefault();else{setAction(undefined);report("");}}}>
      {action&&<form onSubmit={e=>{e.preventDefault();void submit();}}>
        <h2>{action.kind}行为树</h2>
        {action.kind==="删除"?<p>确定删除「{action.item.document.name}」？删除后无法恢复。</p>:
          <label>行为树名称<input autoFocus maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>}
        {error&&<p role="alert">{error}</p>}
        <footer><button type="button" className="secondary-button" disabled={busy} onClick={()=>{setAction(undefined);report("");}}>取消</button>
          <button className={action.kind==="删除"?"danger-button":"primary-button"} disabled={busy||(action.kind!=="删除"&&!name.trim())}>确认{action.kind}</button></footer>
      </form>}
    </dialog>
  </section>;
}
