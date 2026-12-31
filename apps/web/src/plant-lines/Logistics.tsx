import { useState } from "react";
import { Select } from "../components/Select";
import { Icon } from "../plant/LineIcon";
import { useResource } from "./Jobs";
import { projectPath, type PlantProject } from "./model";
import { isAllocation, workshop, type Order } from "./orders";
import { pickingList, type Allocation } from "./material-plan";
import "./logistics.css";

const once=()=>false;
const fmt=(value:number)=>value.toLocaleString("zh-CN");
const sum=(rows:Allocation[])=>rows.reduce((s,r)=>s+r.quantity,0);
const views=["订单备料","物料库存","产品 BOM","配送清单"] as const;
type Props={project:PlantProject;orderId?:string;choose:(id?:string)=>void;openOrders:()=>void};

export function Logistics({project,orderId,choose,openOrders}:Props) {
  const factory=workshop(project.frames??[]);
  const data=useResource<{orders:Order[]}>(factory && project.acceptsOrders?
    projectPath(project.id)+"/orders?version="+project.version:undefined,once);
  const orders=data.data?.orders.filter(o=>o.changes.some(isAllocation))??[];
  const [builtin,setBuiltin]=useState(false);
  const [view,setView]=useState<typeof views[number]>("订单备料");
  const [query,search]=useState("");
  const [shortOnly,restrict]=useState(false);
  const order=builtin || data.error?undefined:orders.find(o=>o.id===orderId)??orders[0];
  const sources=project.orderSources??[];
  const dispatch=sources.filter(s=>s.kind==="dispatch");
  const schedule=sources.find(s=>s.kind==="schedule" && s.frameId===factory?.root.id);
  const plan=order ? order.changes.filter(isAllocation).map(c=>({
    reference:c.key.slice(3),quantity:c.value,line:factory?.lines.find(l=>l.frameId===c.frameId)?.name
  })) : schedule?.rows??[];
  const {rows,missing}=pickingList(plan);
  const shortage=rows.filter(r=>r.short>0);
  const ready=rows.length-shortage.length;
  const visible=rows.filter(r=>(!shortOnly || r.short>0) &&
    (r.code+r.name+r.bin).toLowerCase().includes(query.trim().toLowerCase()));
  const lines=["line1","line2"];
  const incomplete=!!missing.length || (!order&&schedule?.truncated) || plan.some(p=>!lines.includes(p.line??""));
  const loaded=!project.acceptsOrders || data.data || data.error;
  const columns={
    订单备料:["line1 需求","line2 需求","总需求","可用库存","缺口","备料状态"],
    物料库存:["库位","可用库存","安全库存","计划领用","预计结余","库存状态"],
    "产品 BOM":["A1","A2","A3","单位 / 件"],
    配送清单:["出库库位","line1 待配","line2 待配","合计待配","备料状态"]
  };
  function switchView(v:typeof view){setView(v);restrict(false);search("")}
  return <section className="ord-page lg-page" aria-label="物流管理">
    <div className="ord-row lg-head">
      <div className="ord-title"><h2>物流管理</h2><span>{project.name} · V{project.version}</span></div>
      {factory && <>
        <span>排产订单</span>
        <Select aria-label="排产订单" value={order?.id??""} disabled={!loaded} onValueChange={id=>{
          setBuiltin(!id);choose(id||undefined);restrict(false);
        }}>
          {(!orders.length||schedule) && <option value="">{schedule?"SPP 内置排产表":"暂无排产"}</option>}
          {orders.map(o=><option key={o.id} value={o.id}>{o.number} · {fmt(o.quantity)} 件</option>)}
        </Select>
        <button onClick={openOrders}>订单管理 <Icon name="right" size={15}/></button>
      </>}
    </div>
    {factory && <>
      <div className="ord-row lg-source"><strong>演示数据</strong>物料清单、库位和库存为示例。按排产数量估算，未计不良补料，不扣库存、不下发配送。 </div>
      {data.error && <div role="alert" className="ord-row">订单读取失败，未使用已保存订单计算。<button onClick={data.reload}>重试</button></div>}
      {!loaded ? <p role="status">正在读取订单…</p> : !sum(plan) || incomplete ?
        <p className="ord-panel lg-notice">{!sum(plan)?"暂无排产数量，请先在订单管理中保存排产。":missing.length?
          missing.join("、")+" 缺少物料清单，无法计算整单需求。":"排产信息不完整，无法计算整单需求。"}</p> :
        <>
          <div className="lg-summary">
            <div><span>计划生产</span><b>{fmt(sum(plan))} <small>件</small></b>
              <small>{order?"订单 "+order.number:"SPP 内置排产表"}</small></div>
            <div><span>备料齐套率</span><b>{(ready/rows.length*100).toFixed(1)}%</b>
              <small>库存满足 {ready} / {rows.length} 种物料</small></div>
            <div><span>缺料预警</span><b className={shortage.length?"lg-red":"lg-green"}>{shortage.length} <small>种</small></b>
              <small>{shortage.map(r=>r.name).join("、")||"全部齐套"}</small></div>
            <div><span>领用后低于安全库存</span><b className="lg-amber">{rows.filter(r=>r.status==="低于安全库存").length} <small>种</small></b>
              <small>仅统计可足量领用的物料</small></div>
          </div>
          <div className="lg-main">
            <section className="ord-panel lg-table">
              <div className="ord-row lg-tabs">{views.map(v=><button key={v} aria-pressed={view===v}
                onClick={()=>switchView(v)}>{v}</button>)}</div>
              <div className="ord-row lg-search">
                <input type="search" placeholder="搜索物料编码、名称或库位" aria-label="搜索物料" value={query} onChange={e=>search(e.target.value)}/>
                {view!=="产品 BOM" && <button aria-pressed={shortOnly} onClick={()=>restrict(!shortOnly)}>仅看缺料 · {shortage.length}</button>}
                <small>{view==="产品 BOM"?"每生产 1 件的用量":view==="配送清单"?"计划需求，尚未分配库存":"共 "+visible.length+" 种物料"}</small>
              </div>
              <div className="lg-scroll"><table>
                <thead><tr>{["物料名称 / 编码",...columns[view]].map(c=><th key={c}>{c}</th>)}</tr></thead>
                <tbody>{visible.map(r=>{
                  const values=view==="产品 BOM"?r.usage:view==="物料库存"?[r.stock,r.safety,r.need,Math.max(0,r.balance)]:
                    view==="配送清单"?[...r.demand,r.need]:[...r.demand,r.need,r.stock,r.short];
                  return <tr key={r.code}><th>{r.name}<small>{r.code}</small></th>
                    {["物料库存","配送清单"].includes(view)&&<td>{r.bin}</td>}
                    {values.map((v,i)=><td key={i} className={view==="订单备料"&&i===4&&v?"lg-red":""}>
                      {fmt(v)}{view!=="产品 BOM"&&<small> {r.unit}</small>}</td>)}
                    <td>{view==="产品 BOM"?r.unit:<span className={"lg-tag "+(r.short?"lg-red":r.balance<r.safety?"lg-amber":"lg-green")}>
                      {r.short?"缺料":view==="物料库存"?r.status:"已齐套"}</span>}</td></tr>;
                })}</tbody>
              </table>{!visible.length&&<p className="lg-notice">没有符合条件的物料</p>}</div>
            </section>
            <aside className="ord-panel lg-flow">
              <h3>产线配送计划</h3>
              <div className="lg-warehouse"><Icon name="logistics" size={28}/><div>SMT 物料仓<small>共用库存 · {shortage.length?"等待补齐":"可备料"}</small></div></div>
              {lines.map((line,i)=>{
                const list=plan.filter(p=>p.line===line&&p.quantity);
                return <div className="lg-lane" key={line}><strong>{line}</strong><b>{fmt(sum(list))} 件</b>
                  <small>{list.map(p=>p.reference+" × "+fmt(p.quantity)).join("　")||"本次未排产"}</small>
                  {!!list.length && <div className="lg-bar">{list.map(p=><i key={p.reference} data-product={p.reference} style={{flex:p.quantity}}/>)}</div>}
                  <small>{rows.filter(r=>r.demand[i]).length} 种物料</small></div>
              })}
              {!!shortage.length && <div className="lg-alert"><strong><Icon name="marker" size={16}/>整单待补齐</strong>
                {shortage.map(r=><div key={r.code}>{r.name}<b>{fmt(r.short)} {r.unit}</b></div>)}</div>}
            </aside>
          </div>
        </>}
    </>}
    {dispatch.map((d,i)=><section className="ord-panel lg-table" key={i}>
      <h3>SPP 配货记录 · {d.path}</h3><p className="ord-hint">共 {fmt(d.totalRows)} 行，显示已导入的 {d.rows.length} 条样本。配货记录不参与生产备料计算。</p>
      <div className="lg-scroll"><table><thead><tr><th>配货参考号</th><th>订单数量</th></tr></thead>
        <tbody>{d.rows.map((r,j)=><tr key={j}><th>{r.reference}</th><td>{fmt(r.quantity)}</td></tr>)}</tbody></table></div>
    </section>)}
  </section>;
}
