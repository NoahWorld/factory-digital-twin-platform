import { useState } from "react";
import { isAllocation, toDateInput, wholeNumber, workshop, type Order, type OrderInput, type Plan } from "./orders";
import type { PlantProject } from "./model";

const standardProducts=["A1","A2","A3"];
type Props = {
  project:PlantProject; factory:NonNullable<ReturnType<typeof workshop>>;
  order?:Order; current?:Plan; useCurrent?:boolean; busy:boolean;
  cancel:()=>void; save:(input:OrderInput)=>void;
};

export function ScheduleEditor({project,factory,order,current,useCurrent,busy,cancel,save}:Props) {
  const {root,lines}=factory;
  const plan=useCurrent ? current : order ?? current;
  const settings=(plan?.changes ?? []).filter(c=>!isAllocation(c));
  const defaults=project.orderSources?.find(s=>s.kind==="schedule" && s.frameId===root.id)?.rows ?? [];
  // Keep legacy allocations visible when editing an existing order.
  const products=[...new Set([...standardProducts,...(order?.changes.filter(isAllocation).map(c=>c.key.slice(3))??[])])];
  const template=()=>Object.fromEntries(defaults.map(r=>[r.line+r.reference,String(r.quantity)]));
  const [cells,setCells]=useState<Record<string,string>>(()=>order ?
    Object.fromEntries(order.changes.filter(isAllocation).map(c=>[
      lines.find(l=>l.frameId===c.frameId)?.name+c.key.slice(3),String(c.value)])) : template());
  const [seconds,setSeconds]=useState(String(plan?.seconds ?? 3600));
  const duration=wholeNumber(seconds,86400);
  const totals=[0,0];
  const changes:Plan["changes"]=[];
  let invalid=false;
  for(const product of products) lines.forEach(({name,frameId,objectId},i)=>{
    const value=cells[name+product];
    if(!value || /^0+$/.test(value))return;
    const qty=wholeNumber(value,1000000);
    if(!qty){invalid=true;return;}
    totals[i]+=qty;
    changes.push({frameId,objectId,key:"Smt"+product,value:qty});
  });
  const quantity=totals[0]+totals[1];
  const conflict=settings.some(c=>c.key==="Number" || c.key.startsWith("Behavior"));
  const valid=quantity>0 && !invalid && !conflict && duration && changes.length+settings.length<=500;
  return <form className="ord-editor" onSubmit={event=>{
    event.preventDefault();
    if(!valid || !duration || busy)return;
    const data=new FormData(event.currentTarget);
    const field=(key:string)=>String(data.get(key)??"").trim();
    const {frameId,objectId}=changes[0];
    save({version:project.version,number:field("number"),planName:field("planName"),quantity,seconds:duration,
      changes:[...changes,...settings],frameId:root.id,outlet:{frameId,objectId},note:field("note")||null,
      dueAt:field("due") ? new Date(field("due")).toISOString() : null});
  }}>
    <div className="ord-title"><h2>{order?"编辑订单":"新建订单"}</h2><span>SMT 双线工厂 · V{project.version}</span></div>
    <fieldset disabled={busy}>
      <div className="ord-grid">
        <label>订单编号<input required pattern=".*\S.*" maxLength={64} name="number" defaultValue={order?.number} placeholder="例如 SMT-001"/></label>
        <label>方案名称<input required pattern=".*\S.*" maxLength={64} name="planName" defaultValue={order?.planName ?? "SMT 排产"}/></label>
        <label>仿真时长（秒）<input required inputMode="numeric" value={seconds} onChange={e=>setSeconds(e.target.value)} aria-invalid={!duration}/></label>
        <label>计划交付时间<input name="due" type="datetime-local" defaultValue={toDateInput(order?.dueAt)}/></label>
      </div>
      <div className="ord-row"><span>仿真时长</span>
        {[1,4,8,24].map(h=><button key={h} type="button" aria-pressed={duration===h*3600}
          onClick={()=>setSeconds(String(h*3600))}>{h} 小时</button>)}
        {factory.mode && <span className="ord-hint">执行时选择「完工即停」可提前结束，此处时长为上限。</span>}
      </div>
      <div className="ord-row"><strong>产品排产 · 共 {quantity.toLocaleString()} 件</strong>
        {!!defaults.length && <button type="button" onClick={()=>setCells(template())}>载入 SPP 排产表</button>}
        <button type="button" onClick={()=>setCells({})}>清空数量</button>
      </div>
      <p className="ord-hint">{factory.mode?"执行时可选固定投料或按良品目标自动补料。":"数量为投料计划。"}达成率只统计下板良品。按产品编号顺序上料。留空或填 0 表示不生产，整列为 0 时该线停料。沿用 {settings.length} 项设备调整。</p>
      <div className="ord-matrix"><table><thead><tr><th>产品</th>{lines.map((l,i)=><th key={l.name}>{l.name} · {totals[i]} 件</th>)}<th>合计</th></tr></thead>
        <tbody>{products.map(product=><tr key={product}><th>{product}</th>{lines.map(l=>{
          const id=l.name+product;
          return <td key={id}><input aria-label={product+" "+l.name} inputMode="numeric" maxLength={7} placeholder="0"
            value={cells[id]??""} onChange={e=>setCells({...cells,[id]:e.target.value})}
            aria-invalid={!!cells[id] && !/^0+$/.test(cells[id]) && !wholeNumber(cells[id],1000000)}/></td>;
        })}<td>{lines.reduce((s,l)=>s+(wholeNumber(cells[l.name+product]??"",1000000)??0),0)}</td></tr>)}</tbody>
      </table></div>
      <label>备注<input name="note" maxLength={500} defaultValue={order?.note??""}/></label>
      {!valid && <p className="spp-invalid">{conflict?"请先还原手动投料数量并关闭行为树。":!duration?"仿真时长须为 1 至 86400 秒。":invalid || !quantity?"请至少安排一件产品，每格填写 0 至 1000000 的整数。":"调整项总数不能超过 500。"}</p>}
    </fieldset>
    <div className="ord-row ord-actions smt-save"><button type="button" disabled={busy} onClick={cancel}>取消</button>
      <button className="ord-primary" disabled={busy||!valid}>保存订单</button></div>
  </form>;
}
