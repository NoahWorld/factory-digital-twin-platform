import { Select } from "../../components/Select";
import { useState, type ReactNode } from "react";
import type { WidgetViewProps } from "./view-types";
import "./operations.css";

type Rows = string[][];
const n = (v:number) => v.toLocaleString("zh-CN",{maximumFractionDigits:2});
const pct = (a:number,b:number) => b>0 ? n(100*a/b)+"%" : "—";
const sum = (rows:Rows,i:number) => rows.reduce((s,r)=>s+Number(r[i]),0);
const limit = (value:number) => Math.max(0, Math.min(100,value));
const groupTotals = (rows:Rows,key:number,...cols:number[]) => {
  const totals = new Map<string,number[]>();
  for(const row of rows){
    const total = totals.get(row[key]) ?? cols.map(()=>0);
    totals.set(row[key],cols.map((c,i)=>total[i]+Number(row[c])));
  }
  return [...totals].map(([label,values])=>({label,values}));
};

function Panel({value,note,children,tools}:{value:string;note:string;children:ReactNode;tools?:ReactNode}){
  return <div className="prod-widget">
    <div className="prod-head"><b title={value}>{value}</b><small title={note}>{note}</small>{tools}</div>
    <div className="prod-body">{children}</div>
  </div>;
}
function Row({label,value,detail,danger,children}:{label:string;value:string;detail?:string;danger?:boolean;children?:ReactNode}){
  return <div className="prod-row" data-danger={danger}>
    <span title={label}>{label}</span><strong>{value}</strong>
    {children}{detail && <small>{detail}</small>}
  </div>;
}
function Track({parts,target}:{parts:number[];target?:number}){
  return <div className="prod-track">
    {parts.map((v,i)=><i key={i} style={{width:limit(v)+"%"}}/>)}
    {target!==undefined && <em style={{left:limit(target)+"%"}}/>}
  </div>;
}
function Oee({rows}:WidgetViewProps){
  return <Panel value="OEE" note="时间开动率 × 性能开动率 × 合格率">
    {rows.map(([label,...data],i)=>{
      const [plan,run,ideal,total,good]=data.map(Number);
      const invalid=run>plan || good>total || !ideal;
      const defined=plan>0 && run>0 && total>0;
      return <Row key={i} label={label} danger={invalid || ideal*total>60*run}
        value={invalid ? "检查工时、节拍与数量" : defined ? pct(ideal*good,60*plan) : "—"}
        detail={invalid ? undefined : [pct(run,plan),pct(ideal*total,run*60),pct(good,total)].join(" × ")}>
        {!invalid && <div className="prod-factors">{[run/(plan||1),total*ideal/(60*run||1),good/(total||1)].map((v,j)=><Track key={j} parts={[100*v]}/>)}</div>}
      </Row>;
    })}
  </Panel>;
}
function Progress({rows}:WidgetViewProps) {
  const planned=sum(rows,1),done=sum(rows,2);
  return <Panel value={pct(done,planned)} note={"完成 "+n(done)+" / 计划 "+n(planned)}>
    {rows.map(([label,p,d],i)=>{
      const gap=+d-+p;
      return <Row key={i} label={label} value={pct(+d,+p)} detail={"完成 "+n(+d)+" / "+n(+p)+" · "+(gap<0?"欠交 ":"超额 ")+n(Math.abs(gap))} danger={gap<0}>
        <Track parts={[+p?100*(+d/+p):0]}/>
      </Row>;
    })}
  </Panel>;
}
function Takt({rows}:WidgetViewProps) {
  const goals=rows.map(([,m,q])=>+q ? 60*+m/+q : 0);
  const max=Math.max(...goals,...rows.map(r=>+r[3]),1);
  return <Panel value={rows.filter((r,i)=>goals[i]>0 && +r[3]<=goals[i]).length+" / "+rows.length+" 达标"} note="竖线为目标节拍，越短越快">
    {rows.map(([label,,,v],i)=><Row key={i} label={label} value={n(+v)+" 秒"} danger={goals[i]>0 && +v>goals[i]}
        detail={goals[i]?"目标 "+n(goals[i])+" 秒 · "+(+v>goals[i]?"超出 ":"余量 ")+n(Math.abs(goals[i]-+v))+" 秒":"缺少有效需求或工时"}>
      <Track parts={[100*+v/max]} target={100*goals[i]/max}/></Row>)}
  </Panel>;
}
function Split({rows,quality}:{rows:Rows;quality:boolean}){
  const a=sum(rows,1),b=sum(rows,2),total=a+b+sum(rows,3);
  return <Panel value={pct(a,total)} note={quality?"最终良率 "+pct(a+b,total)+" · 首检 / 返修 / 报废":"运转 / 待料 / 停机（分）"}>
    {rows.map(([label,...r],i)=>{
      const [x,y,z]=r.map(Number),all=x+y+z;
      return <Row key={i} label={label} value={pct(x,all)} detail={r.map(v=>n(+v)).join(" / ")+(quality?" · 最终 "+pct(x+y,all):"")}>
        <Track parts={[x,y,z].map(v=>100*v/(all||1))}/></Row>;
    })}
  </Panel>;
}
function Causes({rows,interactive}:WidgetViewProps){
  const [stage,select]=useState("");
  const source=stage ? rows.filter(r=>r[0]===stage) : rows;
  const values=groupTotals(source,1,2).sort((a,b)=>b.values[0]-a.values[0]);
  const total=sum(source,2);
  let acc=0;
  return <Panel value={n(total)+" 次"} note="标记累计占比前 80% 的主因"
      tools={<Select aria-label="缺陷工序" value={stage} disabled={!interactive} onValueChange={select}>
        <option value="">全部工序</option>{[...new Set(rows.map(r=>r[0]))].map(s=><option key={s}>{s}</option>)}
      </Select>}>
    {values.map(({label,values:[v]})=>{
      const lead=acc<.8*total; acc+=v;
      return <Row key={label} label={(lead?"◆ ":"")+label} value={n(v)+" · "+pct(v,total)} detail={"累计 "+pct(acc,total)}>
        <Track parts={[100*v/(total||1)]}/></Row>;
    })}
  </Panel>;
}
function Stoppage({rows}:WidgetViewProps){
  const costs=rows.map(([label,c,t,m])=>({label,c:+c,t:+t,cost:+t*+m})).sort((a,b)=>b.cost-a.cost);
  return <Panel value={"¥ "+n(costs.reduce((s,r)=>s+r.cost,0))} note={n(sum(rows,1))+" 次停机 · "+n(sum(rows,2))+" 分"}>
    {costs.map(({label,c,t,cost},i)=><Row key={i} label={label} value={"¥ "+n(cost)} detail={n(c)+" 次 · 共 "+n(t)+" 分 · 平均 "+(c?n(t/c):"—")+" 分"}>
      <Track parts={[100*cost/(costs[0].cost||1)]}/></Row>)}
  </Panel>;
}
function Queue({rows}:WidgetViewProps){
  return <Panel value={n(sum(rows,1)+sum(rows,2))+" 件"} note="排队 / 加工中 / 剩余容量">
    {rows.map(([label,q,p,c],i)=>{
      const v=+q+ +p, free=+c-v;
      return <Row key={i} label={label} value={n(v)+" / "+n(+c)} danger={free<0}
        detail={q+" 排队 · "+p+" 加工 · "+(free<0?"超出 ":"可用 ")+n(Math.abs(free))}>
        <Track parts={[100*+q/Math.max(1,+c,v),100*+p/Math.max(1,+c,v)]}/></Row>;
    })}
  </Panel>;
}
function Bottleneck({rows}:WidgetViewProps){
  const rates=rows.map(([,seconds,count])=>+seconds>0 ? 3600*+count/+seconds : null);
  const valid=rates.filter((v):v is number=>v!==null);
  const min=valid.length===rates.length?Math.min(...valid):null, max=Math.max(1,...valid);
  return <Panel value={min===null?"检查节拍":n(min)+" 件/时"} note="串联理论产能，未计停机与缓冲">
    {rates.map((rate,i)=><Row key={i} label={rows[i][0]} danger={rate!==null && rate===min}
      value={rate===null?"周期须大于零":(rate===min?"瓶颈 · ":"")+n(rate)} detail={rows[i][1]+" 秒 × "+rows[i][2]+" 台并行"}>
      <Track parts={[100*(rate??0)/max]}/></Row>)}
  </Panel>;
}
function Energy({rows}:WidgetViewProps){
  const readings=rows.map(([,s,e])=>+e-+s), invalid=readings.some(v=>v<0);
  const total=readings.reduce((a,b)=>a+b,0), units=sum(rows,3);
  return <Panel value={invalid?"检查电表读数":n(total)+" kWh"} note={units&&!invalid?"综合单耗 "+n(total/units)+" kWh/件":"暂无综合单耗"}>
    {rows.map(([label,,,q],i)=><Row key={i} label={label} danger={readings[i]<0}
      value={readings[i]<0?"读数倒退":n(readings[i])+" kWh"} detail={"产量 "+n(+q)+" · 单耗 "+(+q&&readings[i]>=0?n(readings[i]/+q):"—")+" kWh/件"}/>)}
  </Panel>;
}
function History({rows,interactive}:WidgetViewProps){
  const options=[...new Set(rows.map(r=>r[0]))];
  const [lot,select]=useState(options[0]);
  const trail=rows.filter(r=>r[0]===lot).sort((a,b)=>+a[1]-+b[1]);
  return <Panel value={trail.length+" 道工序"} note="过站记录" tools={<Select aria-label="选择批次" value={lot} onValueChange={select} disabled={!interactive}>
    {options.map(t=><option key={t}>{t}</option>)}
  </Select>}>
    <ol className="prod-history">{trail.map(([,step,stage,device,result])=><li key={step}><b>{step} · {stage}</b> {device}<strong>{result}</strong></li>)}</ol>
  </Panel>;
}
function Shifts({rows}:WidgetViewProps){
  const shifts=groupTotals(rows,0,2,3), max=Math.max(1,...shifts.map(({values:[n,h]})=>h?n/h:0));
  return <Panel value={n(sum(rows,2))+" 件"} note={new Set(rows.map(r=>r[1])).size+" 天 · 按实际工时比较"}>
    {shifts.map(({label,values:[q,h]})=><Row key={label} label={label} value={h?n(q/h)+" 件/时":"—"} detail={n(q)+" 件 · "+n(h)+" 小时"}>
      <Track parts={[h?100*q/h/max:0]}/></Row>)}
  </Panel>;
}
export const productionViews = {
  "oee-breakdown":Oee, "plan-progress":Progress, "takt-check":Takt, "uptime-split":({rows}:WidgetViewProps)=><Split rows={rows} quality={false}/>,
  "first-pass":({rows}:WidgetViewProps)=><Split rows={rows} quality/>, "defect-causes":Causes, "stop-loss":Stoppage, "station-wip":Queue,
  "line-constraint":Bottleneck, "unit-energy":Energy, "lot-history":History, "shift-compare":Shifts,
};
