import { useState } from "react";
import type { WidgetViewProps as Props } from "./view-types";
import { Line, Meter, Summary, Switcher, distinct, fmt, total } from "./control-kit";

function Tickets({rows}:Props) {
  const [tier,select]=useState(0), [status,setStatus]=useState(0);
  const tiers=["全部等级","紧急","普通","低"], states=["全部状态","待接单","处理中","已关闭"];
  const filtered=rows.filter(r=>(!tier || r[2]===tiers[tier])&&(!status || r[3]===states[status]))
    .sort((a,b)=>tiers.indexOf(a[2])-tiers.indexOf(b[2]));
  return <>
    <Switcher name="等级" labels={tiers} selected={tier} choose={select}/>
    <Switcher name="状态" labels={states} selected={status} choose={setStatus}/>
    {filtered.map(([id,name,severity,state,note])=><details className="wc-card" key={id}>
      <summary><b>{id}</b>　{name}　<small className={severity==="紧急"?"wc-warn":""}>{severity} · {state}</small></summary>
      <p>{note}</p>
    </details>)}
    {!filtered.length&&<small>没有符合条件的工单</small>}
  </>;
}
function Approval({rows}:Props) {
  const [current,set]=useState(0);
  const [returned,back]=useState(false);
  const complete=current===rows.length;
  return <>
    <Summary name="本次流程演练">{complete?"流程结束":returned?"已退回":rows[current][0]}</Summary>
    <Line>
      <button type="button" className="wc-primary" disabled={complete} onClick={()=>{set(current+1);back(false);}}>通过</button>
      <button type="button" disabled={!current||complete} onClick={()=>{set(current-1);back(true);}}>退回上一步</button>
      <button type="button" onClick={()=>{set(0);back(false);}}>重置</button>
    </Line>
    {rows.map(([step,owner,detail],i)=><div key={step} className={"wc-card wc-between"+(i===current?" wc-pick":"")}>
      <span><b>{step}</b>　{owner} <small>{detail}</small></span><small>{i<current?"已通过":i===current?"待处理":"等待"}</small>
    </div>)}
  </>;
}
function Replenish({rows}:Props) {
  const [transit,consider]=useState(true);
  const planned=rows.map(([name,onHand,moving,goal,pack])=>{
    const shortage=Math.max(0,+goal-Number(onHand)-(transit?+moving:0));
    return {name,shortage,pack,quantity:+pack?Math.ceil(shortage/+pack):null};
  });
  return <>
    <div className="wc-between">
      <b>需补货 {planned.filter(p=>p.shortage).length} 项</b>
      <label className="wc-line"><input type="checkbox" checked={transit} onChange={()=>consider(!transit)}/>计入在途</label>
    </div>
    {planned.map(({name,shortage,pack,quantity})=><div key={name} className="wc-card wc-between">
      <b>{name}</b><small>缺 {shortage} 件 · {pack} 件/包</small>
      {quantity===null?<strong className="wc-warn">包装数须为正</strong>:<strong className="wc-number">{quantity} 包</strong>}
    </div>)}
  </>;
}
function Roster({rows}:Props) {
  const [person,set]=useState(0);
  const [conflictOnly,toggle]=useState(false);
  const people=distinct(rows,2);
  const shifts=new Map<string,string[]>();
  const key=(r:string[])=>JSON.stringify(r.slice(0,3));
  for(const row of rows) shifts.set(key(row),[...(shifts.get(key(row))??[]),row[3]]);
  const visible=rows.filter(r=>!person || r[2]===people[person-1]).sort((a,b)=>a[0].localeCompare(b[0]));
  const first=visible.filter((r,i)=>visible.findIndex(t=>key(r)===key(t))===i);
  const filtered=first.filter(r=>!conflictOnly || shifts.get(key(r))!.length>1);
  return <>
    <Switcher name="值班人员" selected={person} labels={["全员",...people]} choose={set}/>
    <label className="wc-line"><input type="checkbox" checked={conflictOnly} onChange={()=>toggle(!conflictOnly)}/>仅查看同班冲突</label>
    {filtered.map(row=>{
      const [date,shift,staff]=row;
      const posts=shifts.get(key(row))!;
      return <div key={key(row)} className="wc-card">
        <div className="wc-between"><b>{staff}</b><time>{date} · {shift}</time></div>
        <span className={posts.length>1?"wc-warn":""}>{posts.length>1&&"冲突 · "}{posts.join("、")}</span>
      </div>;
    })}
    {!filtered.length&&<small>当前人员无冲突</small>}
  </>;
}
function Vote({rows}:Props) {
  const [choice,vote]=useState(-1);
  const sum=total(rows.map(r=>Number(r[1])))+Number(choice>=0);
  return <>
    <div className="wc-between"><strong>试投 · 合计 {fmt(sum)} 票</strong>
      <button type="button" disabled={choice<0} onClick={()=>vote(-1)}>撤回试投</button></div>
    {rows.map(([name,count],i)=>{
      const value=+count+Number(choice===i), ratio=sum?value/sum:0;
      return <button type="button" key={name} className="wc-stack" aria-pressed={choice===i} onClick={()=>vote(i)}>
        <span className="wc-between"><b>{name}</b><span>{value} 票 · {(ratio*100).toFixed(1)}%</span></span>
        <span className="wc-meter"><span style={{width:ratio*100+"%"}}/></span>
      </button>;
    })}
  </>;
}
function Budget({rows}:Props) {
  const [sort,choose]=useState(0);
  const entries=rows.map(([name,budget,used])=>({name,budget,used,difference:+used-Number(budget)}));
  const balance=-total(entries.map(r=>r.difference));
  const sum=total(entries.map(r=>Number(r.budget)));
  const ratio=sum?total(entries.map(r=>Number(r.used)))/sum:0;
  return <>
    <Summary name={balance>=0?"预算结余":"预算超支"}>{fmt(Math.abs(balance))}</Summary>
    {sum>0&&<Meter label="已用预算" ratio={ratio}/>}
    <Switcher name="费用排序" labels={["超支优先","结余优先"]} selected={sort} choose={choose}/>
    {entries.sort((a,b)=>(b.difference-a.difference)*(sort?-1:1)).map(({name,budget,used,difference})=>
      <div className="wc-between" key={name}>
        <b>{name}</b><small>{used} / {budget}</small>
        <strong className={difference>0?"wc-warn":""}>{difference>0?"超支 ":"结余 "}{fmt(Math.abs(difference))}</strong>
      </div>)}
  </>;
}
function Staff({rows}:Props) {
  const [keyword,set]=useState(""), [dept,choose]=useState(0);
  const depts=distinct(rows,1);
  const filtered=rows.filter(r=>(!dept||r[1]===depts[dept-1])&&r.some(v=>v.toLowerCase().includes(keyword.trim().toLowerCase())));
  return <>
    <input type="search" aria-label="团队检索" maxLength={80} placeholder="姓名、岗位或分机" value={keyword} onChange={e=>set(e.target.value)}/>
    <Switcher name="部门" labels={["全部",...depts]} selected={dept} choose={choose}/>
    {filtered.map(([name,department,job,phone])=><div className="wc-between" key={phone}>
      <Line><b className="wc-avatar">{[...name][0]}</b><span>{name}</span><small>{department} · {job}</small></Line>
      <strong className="wc-number">{phone}</strong>
    </div>)}
    {!filtered.length&&<small>没有匹配的联系人</small>}
  </>;
}
function Receipts({rows}:Props) {
  const [filter,set]=useState(0);
  const options=["全部","短收","溢收","相符"];
  const entries=rows.map(([batch,item,expected,actual])=>{
    const diff=Number(actual)-Number(expected);
    return {batch,item,expected,actual,diff,category:diff<0?1:diff>0?2:3};
  });
  const filtered=entries.filter(r=>!filter || filter===r.category);
  return <>
    <Switcher name="差异类型" labels={options} selected={filter} choose={set}/>
    <Summary name="本次实收 / 应收">{fmt(total(filtered.map(r=>+r.actual)))} / {fmt(total(filtered.map(r=>+r.expected)))}</Summary>
    {filtered.map(({batch,item,expected,actual,diff,category})=><div key={batch} className="wc-card wc-between">
      <span>{batch}　{item}</span><small>{actual} / {expected}</small>
      <b className={diff?"wc-warn":""}>{options[category]} {diff?fmt(Math.abs(diff)):""}</b>
    </div>)}
  </>;
}
function Risk({rows}:Props) {
  const [metric,set]=useState(0);
  const ranked=rows.map(([name,probability,loss,plan])=>({name,probability,loss,plan,expected:Number(probability)*Number(loss)/100}));
  const amount=total(ranked.map(r=>r.expected));
  return <>
    <Summary name="预期损失合计">{fmt(amount)}</Summary>
    <Switcher name="排序方式" labels={["预期损失","发生概率","单次损失"]} selected={metric} choose={set}/>
    {ranked.sort((a,b)=>metric===0?b.expected-a.expected:metric===1?+b.probability-Number(a.probability):+b.loss-Number(a.loss))
      .map(({name,probability,loss,plan,expected})=><div className="wc-card" key={name}>
        <div className="wc-between"><b>{name}</b><small>{probability}% × {loss}</small><strong>{fmt(expected)}</strong></div>
        <Meter label={name+"占预计损失比例"} ratio={amount?expected/amount:0}/>
        <small>应对 · {plan}</small>
      </div>)}
  </>;
}
function Decision({rows}: Props) {
  const [weight,set]=useState(50);
  const scores=rows.map(([name,a,b])=>({name,a,b,value:(Number(a)*weight+Number(b)*(100-weight))/100})).sort((a,b)=>b.value-a.value);
  return <>
    <label className="wc-stack">
      <span className="wc-between"><b>效率 {weight}%</b><b>经济性 {100-weight}%</b></span>
      <input type="range" min={0} max={100} aria-label="效率权重" value={weight} onChange={e=>set(+e.target.value)}/>
    </label>
    {scores.map(({name,a,b,value})=><div className={"wc-card"+(value===scores[0].value?" wc-pick":"")} key={name}>
      <div className="wc-between"><span>{name}</span><small>{a} · {b}</small><b>{fmt(value)} 分</b></div>
      <Meter label={name+"综合得分"} ratio={value/100}/>
    </div>)}
  </>;
}
function Expiry({rows}:Props) {
  const [asOf,set]=useState(rows[0][1]);
  const [horizon,setDays]=useState(30);
  const [near,restrict]=useState(false);
  const dates=rows.map(([name,date,owner])=>({name,date,owner,days:(Date.parse(date)-Date.parse(asOf))/86400000}))
    .filter(r=>!near||r.days<=horizon).sort((a,b)=>a.days-b.days);
  return <>
    <label className="wc-line">核查日期<input type="date" aria-label="核查日期" value={asOf} onChange={e=>set(e.target.value)}/></label>
    <label className="wc-line">提前 {horizon} 天<input type="range" min={0} max={365} value={horizon}
      aria-label="提前天数" onChange={e=>setDays(+e.target.value)}/></label>
    <label className="wc-line"><input type="checkbox" checked={near} onChange={()=>restrict(!near)}/>仅临期和逾期</label>
    {!asOf?<small>核查日期为空</small>:dates.map(({name,date,owner,days})=><div key={name} className="wc-between">
      <b>{name}</b><small>{date} · {owner}</small><span className={days<=horizon?"wc-warn":""}>{days<0?"逾期 "+(-days)+" 天":days===0?"今日到期":"剩 "+days+" 天"}</span>
    </div>)}
    {asOf&&!dates.length&&<small>暂无临期记录</small>}
  </>;
}

export const teamViews = {
  "service-desk": Tickets, "approval-chain": Approval, "stock-replenish": Replenish, "duty-roster": Roster,
  "option-vote": Vote, "budget-ledger": Budget, "staff-index": Staff, "receipt-check": Receipts,
  "risk-log": Risk, "decision-grid": Decision, "expiry-list": Expiry,
};
