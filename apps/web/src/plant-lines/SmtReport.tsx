import { auditDownload } from "../auditDownload.ts";
import { useState } from "react";
import { completionClock, type Frame, type SmtLineReport } from "./model";

type Product = SmtLineReport["products"][number];
const timing=["working","waiting","blocking","pausing","stopped"] as const;
const titles=["工作","等待","阻塞","暂停","停止"];
const ratio=(n:number,d:number)=>d ? (100*n/d).toFixed(1)+"%" : "—";
const sum=(rows:Product[],key:keyof Product)=>rows.reduce((n,p)=>n+p[key],0);
const totals=(products:Product[])=>{
  const planned=sum(products,"planned"), fed=sum(products,"fed"), good=sum(products,"good"), rejected=sum(products,"rejected");
  return {planned,fed,good,rejected,wip:fed-good-rejected};
};
export function goodCount(lines:SmtLineReport[]){
  return lines.reduce((n,l)=>n+sum(l.products,"good"),0);
}

export function SmtReport({runId,lines,frames,seconds,target,completedAt,until,limit}:{runId?:string;limit:number;until:boolean;completedAt?:number;target:boolean;lines:SmtLineReport[];frames:Frame[];seconds:number}) {
  const mode=until?"按订单目标生产 · 完工即停":target?"按订单目标生产":"按投料数量生产";
  const total=totals(lines.flatMap(l=>l.products));
  // The worker verifies one replacement per confirmed reject, including replacements still in process.
  const extra=(bad:number)=>target?bad:0;
  const [id,select]=useState(lines.find(l=>l.products.length)?.frameId);
  const frame=(l:SmtLineReport)=>frames.find(f=>f.id===l.frameId);
  const current=lines.find(l=>l.frameId===id)??lines[0];
  const name=(l:SmtLineReport,key:string)=>frame(l)?.objects.find(o=>o.id===key)?.name??key;
  const peaks=(l:SmtLineReport)=>timing.map(k=>Math.max(0,...l.stations.map(s=>s[k])));
  const max=peaks(current);
  function download(){
    const rows:(string|number)[][]=[["执行模式",mode],["设定上限（秒）",limit],["仿真秒数",seconds],["订单完工用时（秒）",completedAt??"—"],["提前（秒）",completedAt!=null?limit-completedAt:"—"],["产线","计划","总投料","补料","良品","良品缺口","不良","在制","良率","良品每小时","工作最长工位"]];
    for(const l of lines){
      const t=totals(l.products), peak=peaks(l)[0];
      rows.push([frame(l)!.name,t.planned,t.fed,extra(t.rejected),t.good,t.planned-t.good,t.rejected,t.wip,ratio(t.good,t.good+t.rejected),
        seconds?(t.good*3600/seconds).toFixed(2):"—",peak?l.stations.filter(s=>s.working===peak).map(s=>name(l,s.objectId)).join("、"):"—"]);
    }
    rows.push([],["产线","产品","计划","总投料","补料","实际下线","良品","良品缺口","不良","在制","印刷不良","贴片不良","达成率"]);
    for(const l of lines) for(const p of l.products)
      rows.push([frame(l)!.name,"A"+p.product,p.planned,p.fed,extra(p.rejected),p.good+p.rejected,p.good,p.planned-p.good,p.rejected,
        p.fed-p.good-p.rejected,p.printRejects,p.placementRejects,ratio(p.good,p.planned)]);
    rows.push([],["产线","工位","通过数","工作占比",...titles.map(t=>t+"秒")]);
    for(const l of lines) for(const s of l.stations)
      rows.push([frame(l)!.name,name(l,s.objectId),s.count,ratio(s.working,seconds),...timing.map(k=>s[k])]);
    const csv=rows.map(row=>row.map(value=>{
      const text=String(value).replace(/^\s*[=+@-]/,"'$&");
      return '"'+text.replaceAll('"','""')+'"';
    }).join(",")).join("\r\n");
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
    link.download="SMT-产能瓶颈分析.csv";
    auditDownload(link,"产能瓶颈分析",runId);
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }
  return <section className="smt-report">
    <div className="pl-actions"><strong>{mode} · 实际运行 {completionClock(seconds)}</strong>
      <button className="pl-link" type="button" onClick={download}>导出分析 CSV</button></div>
    {completedAt!=null && <p className="pl-note"><strong>订单完工用时 {completionClock(completedAt)}</strong>　·　比设定时长提前 {completionClock(limit-completedAt)}</p>}
    <p className="pl-note">良品 {total.good} / {total.planned} 件　·　补料 {extra(total.rejected)} 件　·　{!total.planned?"未排产":total.good===total.planned?"全部达标":"仿真结束时缺 "+(total.planned-total.good)+" 件"}</p>
    <div className="pl-table-wrap"><table>
      <thead><tr>{["产线","计划","总投料","补料","良品","良品缺口","不良","在制","良率","良品/小时","工作最长工位"].map(x=><th key={x}>{x}</th>)}</tr></thead>
      <tbody>{lines.map(l=>{
        const {planned,fed,good,rejected,wip}=totals(l.products);
        const peak=peaks(l)[0];
        return <tr key={l.frameId}><th>{frame(l)?.name}</th><td>{planned}</td><td>{fed}</td><td>{extra(rejected)}</td><td><b>{good}</b></td><td>{planned-good}</td>
          <td>{rejected}</td><td>{wip}</td><td>{ratio(good,good+rejected)}</td><td>{seconds?(good*3600/seconds).toFixed(1):"—"}</td>
          <td>{peak?l.stations.filter(s=>s.working===peak).map(s=>name(l,s.objectId)).join("、")+" · "+ratio(peak,seconds):"—"}</td></tr>;
      })}</tbody>
    </table></div>
    <p className="pl-note">工作占比最高的工位为瓶颈候选。结合上游阻塞、下游等待和投料量判断，短单跑完后的空闲也计入等待。</p>
    <div className="ph-tabs">{lines.map(l=><button type="button" key={l.frameId} aria-pressed={l===current}
      onClick={()=>select(l.frameId)}>{frame(l)?.name} 明细</button>)}</div>
    {current.products.length ? <div className="pl-table-wrap"><table>
      <thead><tr>{["产品","计划","总投料","补料","实际下线","良品","良品缺口","不良","在制","印刷不良","贴片不良","达成率"].map(x=><th key={x}>{x}</th>)}</tr></thead>
      <tbody>{current.products.map(p=><tr key={p.product}><th>A{p.product}</th><td>{p.planned}</td><td>{p.fed}</td><td>{extra(p.rejected)}</td>
        <td>{p.good+p.rejected}</td><td>{p.good}</td><td>{p.planned-p.good}</td><td>{p.rejected}</td><td>{p.fed-p.good-p.rejected}</td>
        <td>{p.printRejects}</td><td>{p.placementRejects}</td><td>{ratio(p.good,p.planned)}</td></tr>)}</tbody>
    </table></div> : <p className="pl-note">该线本次未排产。</p>}
    <p className="pl-note">总投料含补料，良品缺口包含尚未下线的在制品。达成率按良品除以计划量计算。印刷和贴片不良按分流时刻统计，不良总数按不良品出口统计。</p>
    <strong>工位时间（秒） · 各列最大值高亮</strong>
    <div className="pl-table-wrap"><table>
      <thead><tr><th>工位</th><th>通过数</th><th>工作占比</th>{titles.map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{current.stations.map(s=><tr key={s.objectId}><th>{name(current,s.objectId)}</th><td>{s.count}</td>
        <td><meter min={0} max={seconds||1} value={s.working}/> {ratio(s.working,seconds)}</td>
        {timing.map((k,i)=><td key={k} className={s[k]>0 && s[k]===max[i]?"smt-peak":""}>{s[k].toFixed(2)}</td>)}</tr>)}</tbody>
    </table></div>
  </section>;
}
