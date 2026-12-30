import { Select } from "../components/Select";
import { useMemo, useState } from "react";
import { flexTemplate, isFlexTree, planFlex } from "../behavior/flex";
import type { TreeDoc } from "../behavior/runtime";
import { listTrees } from "../behavior/storage";
import { canChange, parameterKey, type Draft, type Frame } from "./model";
import "./batch-review.css";

type Props = {
  frames: Frame[]; drafts: Record<string,Draft>; ready: boolean;
  treeUser?: {id:string; allowLocal:boolean};
  apply: (changes:Draft[])=>void;
};

function field(frame: Frame,name:string,type:string,key:string) {
  const matches=frame.objects.filter(o=>o.name===name && o.type===type);
  const device=matches[0], parameter=device?.parameters.find(p=>p.key===key);
  if (matches.length!==1 || !parameter || !canChange(device,parameter)) return;
  return {frame,device,parameter,id:parameterKey(frame,device,parameter)};
}

export function FlexPlan({frames,drafts,ready,treeUser,apply}:Props) {
  const [builtin]=useState(flexTemplate);
  const [trees,setTrees]=useState<TreeDoc[]>([]);
  const [choice,choose]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const tree=choice==="builtin"?builtin:trees.find(t=>t.id===choice);
  const matches=frames.filter(f=>f.controller && f.name==="SMTFlex");
  const frame=matches[0];
  const source=frame && field(frame,"Boards","Source","Number");
  const boardCount=source?Number(drafts[source.id]?.text ?? source.parameter.value):0;
  const {plan,error}=useMemo(()=>{
    if (!tree) return {};
    try { return {plan:planFlex(tree,boardCount)}; }
    catch(e){return {error:e instanceof Error?e.message:"无法生成方案"};}
  },[tree,boardCount]);
  if(matches.length!==1 || !["Shipping","Reject","HoldPCB"].every(name=>frame.objects.some(o=>o.name===name && o.type==="Drain")))return null;
  const queue=field(frame,"RepairQueue","Buffer","Capacity"), repair=field(frame,"Repair","Station","ProcTime");
  if(!source || !queue || !repair)return null;

  async function refresh(){
    if(!treeUser)return;
    setBusy(true);
    try {
      const library=await listTrees("factory-twin:behavior-v1:"+treeUser.id,new AbortController().signal,treeUser.allowLocal);
      const saved=library.items.map(row=>row.document).filter(isFlexTree);
      setTrees(saved);
      if (choice!=="builtin" && !saved.some(t=>t.id===choice)) choose("");
      setMessage(saved.length?"已读取个人方案，请选择":"可在行为树的树库中另存 SMT Flex 模板");
    }catch{setMessage("树库读取失败，仍可直接运行产线");}
    finally{setBusy(false);}
  }
  const current=(f:typeof queue)=>Number(drafts[f.id]?.text ?? f.parameter.value);
  const same=plan && current(queue)===plan.capacity && current(repair)===plan.seconds;
  return <section className="br-card" aria-label="SMT 返修调度">
    <div className="br-head"><strong>SMT Flex · 返修复检</strong><a href="#/behavior?preset=flex" target="_blank" rel="noreferrer">编辑规则 ↗</a></div>
    <small>可直接计算。每块板最多返修两次，缓存满转人工。统计良品时请选择「良品」出口。</small>
    <div className="br-meta">
      <Select aria-label="返修调度方案" style={{maxWidth:"100%"}} value={choice}
        onValueChange={value=>{choose(value);setMessage("");}}>
        <option value="">使用当前参数</option>
        <option value="builtin">行为树 · 按投板数调度</option>
        {trees.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </Select>
      {treeUser && <button disabled={busy} onClick={refresh}>读取树库</button>}
    </div>
    {message && <small role="status">{message}</small>}
    {error && <small role="alert">{error}</small>}
    {plan && <><small>投板 {boardCount} 块 · 建议缓存 {plan.capacity} 位，返修 {plan.seconds} 秒</small>
      <div className="br-meta"><span>仅更新本次参数，投板数变更后需重新应用</span>
        <button disabled={!ready || same} onClick={()=>apply([{...queue,text:String(plan.capacity)},{...repair,text:String(plan.seconds)}])}>
          {same?"参数一致":"应用建议"}</button></div></>}
  </section>;
}
