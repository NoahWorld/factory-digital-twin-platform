import { useEffect, useMemo, useRef, useState } from "react";
import { belongsToLine, planStart } from "../behavior/live-start";
import { listTrees, type StoredTree } from "../behavior/storage";
import { Select } from "../components/Select";
import { lineHref, programEnd, type Draft, type Output, type Frame, type PlantRoute, type Run } from "./model";

type User={id:string;allowLocal:boolean};
async function read(user:User,signal:AbortSignal){
  const lib=await listTrees("factory-twin:behavior-v1:"+user.id,signal,user.allowLocal);
  return lib.items;
}

export function useLiveStart(user:User|undefined,project:string,version:number,frames:Frame[],manual:Record<string,Draft>,route:PlantRoute){
  const [trees,setTrees]=useState<StoredTree[]>([]);
  const [choice,choose]=useState("");
  const [loading,setLoading]=useState(!!user);
  const [message,report]=useState("");
  const [revision,reload]=useState(0);
  const library=useMemo(()=>trees.map(t=>t.document),[trees]);
  const choices=useMemo(()=>trees.filter(t=>belongsToLine(t.document,project,version,library)),[trees,project,version,library]);
  const [preparing,setPreparing]=useState(false);
  const request=useRef<AbortController|undefined>(undefined);
  const preference="live-start:"+user?.id+":"+project;
  useEffect(()=>()=>request.current?.abort(),[user?.id,project,version]);
  useEffect(()=>{
    if(!user){setLoading(false);return;}
    const ac=new AbortController();
    setLoading(true);
    read(user,ac.signal).then(items=>{
      if(ac.signal.aborted)return;
      setTrees(items);
      const saved=route.startTree??localStorage.getItem(preference);
      const docs=items.map(t=>t.document);
      choose(items.find(row=>row.document.id===saved&&belongsToLine(row.document,project,version,docs))?.document.id??"");
      report("");
    }).catch(()=>{if(!ac.signal.aborted)report("启动树读取失败，请刷新树库。");})
      .finally(()=>{if(!ac.signal.aborted)setLoading(false);});
    return ()=>ac.abort();
  },[user?.id,user?.allowLocal,project,version,revision,preference,route.startTree]);
  const selected=user ? choices.find(row=>row.document.id===choice) : undefined;
  const {plan,error:planError}=useMemo(()=>{
    if(!selected)return {};
    try{return {plan:planStart(selected.document,project,version,frames,manual,library)};}
    catch(e){return {error:e instanceof Error?e.message:"启动树配置无效"};}
  },[selected,project,version,frames,manual,library]);
  const missing=user && !loading && route.startTree && selected?.document.id!==route.startTree;
  const error=missing?"此启动树不可用，请选择其他树或取消关联。":planError;
  function selectTree(id:string){
    choose(id);report("");localStorage.setItem(preference,id);
    if(route.startTree)window.location.hash=lineHref({...route,startTree:id||undefined});
  }

  async function submit(create:()=>Promise<Run|null|undefined>){
    if(!selected || !user)return create();
    if(!plan || loading || preparing)return;
    const ac=new AbortController();
    request.current=ac;
    setPreparing(true);
    report("");
    try{
      const items=await read(user,ac.signal);
      if(ac.signal.aborted)return;
      const item=items.find(t=>t.document.id===choice);
      if(!item || plan.dependencies.some(id=>{
        const before=trees.find(t=>t.document.id===id),after=items.find(t=>t.document.id===id);
        return !before||!after||before.revision!==after.revision||before.updatedAt!==after.updatedAt;
      })){
        setTrees(items);
        if(!item)choose("");
        report(item?"规则已更新，请核对新参数后重新计算。":"该树已删除或解绑，本次未提交。");
        return;
      }
      return await create();
    }catch(e){if(!ac.signal.aborted)report(e instanceof Error?e.message:"读取启动树失败。");}
    finally{setPreparing(false);}
  }

  function panel(disabled:boolean,prepare:(source:Draft)=>void,outputs?:Output[],run?:Run){
    if(!user || (!choices.length && !message && !missing))return null;
    const end=programEnd(run);
    const readings=plan?.outputs.flatMap(o=>{
      const value=outputs?.find(v=>v.frameId===o.frameId&&v.objectId===o.objectId);
      return value?[o.name+" "+value.count]:[];
    });
    return <section className="br-card" aria-label="产线启动行为树">
      <div className="br-head"><strong>行为树 · {plan?.flow?"运行控制":"启动控制"}</strong>
        {selected&&<a href={"#/behavior?tree="+encodeURIComponent(selected.document.id)} target="_blank" rel="noreferrer">编辑规则 ↗</a>}</div>
      <div className="br-meta">
        <Select aria-label="启动行为树" style={{maxWidth:"100%"}} disabled={disabled||loading} value={choice} onValueChange={selectTree}>
          <option value="">不使用行为树</option>
          {choices.map(({document:t})=><option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <button disabled={disabled||loading} onClick={()=>reload(n=>n+1)}>刷新树库</button>
        {missing&&<button disabled={disabled} onClick={()=>selectTree("")}>取消关联</button>}
      </div>
      {plan?.notes.map(note=><small key={note}>{note}</small>)}
      {error?<small role="alert" className="spp-invalid">{error}</small>:plan?<>

        <small>Plant 执行 · {plan.flow.steps?.length} 个节点 · 快速 / 实时</small>
        {plan.sources.length===1&&plan.outputs.length>0&&<button disabled={disabled} onClick={()=>prepare(plan.sources[0])}>试跑参数 · 不限投料 / 8 小时</button>}
        {(end||!!readings?.length)&&<div className="br-result"><b>{end?Number(end.seconds.toFixed(6))+" 秒":run?.status==="ready"?"终点":"当前"}{readings?.length?" · "+readings.join(" · "):""}</b></div>}
        {run?.result?.warnings.filter(w=>w.startsWith("行为树 ")).map(w=><small key={w}>{w}</small>)}
        {run?.result?.warnings.some(w=>w.startsWith("行为树日志"))&&<details>
          <summary>Plant 执行日志</summary>
          {run.result.warnings.filter(w=>w.startsWith("行为树日志")).map((w,i)=><small key={i}>{w.slice(8)}</small>)}
        </details>}
      </>:<small>选择行为树后再计算，当前使用设备参数。</small>}
      {message&&<small role="status">{message}</small>}
    </section>;
  }
  return {loading,preparing,submit,panel,plan,error,message};
}
