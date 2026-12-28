import {useState} from "react";
import {type Props, Box, Mode, Grid, Tag, useRow, fmt, width, pct, tone, tiles, ok, warn} from "./factory-kit";
import {factoryMath as calc, total, ratio} from "./factory-math";

function Workload({rows}:Props) {
  const stations=[...new Set(rows.map(r=>r[0]))].map(name=>{
    const steps=rows.filter(r=>r[0]===name);
    return {name,steps,seconds:total(steps.map(r=>+r[2]))};
  });
  const peak=Math.max(...stations.map(s=>s.seconds));
  const balance=ratio(total(stations.map(s=>s.seconds)),peak*stations.length);
  return <Box label="整线平衡率" value={peak ? pct(balance):"无工时"}
    note={"最长工时 "+fmt(peak)+" 秒 · "+stations.filter(s=>s.seconds===peak).map(s=>s.name).join("、")}>
    <div className="fw-columns">{stations.map(s=><div key={s.name}>
      <b>{fmt(s.seconds)} s</b>
      <div className="fw-stack">{s.steps.map(([,step,duration],i)=>
        <i key={i} title={step+" · "+duration+" 秒"} style={{height:width(ratio(+duration,peak)),background:tone(i)}}/>)}</div>
      <span className="fw-label">{s.name}</span>
    </div>)}</div>
  </Box>;
}

function Dispatch({rows}:Props) {
  const [policy,set]=useState(0);
  const queue=calc.dispatch(rows,policy);
  const horizon=Math.max(...queue.map(r=>Math.max(r.end,r.due)),1);
  return <Box label="累计延误" value={fmt(total(queue.map(r=>r.late)))+" 分"}
    tools={<Mode labels={["原序","短工时","早交期"]} active={policy} change={set}/>}
    note={"白线为交期 · 共 "+queue.filter(r=>r.late>0).length+" 单延期"}>
    {queue.map(r=><div key={r.job} className="fw-line"><span>{r.job}</span>
      <div className="fw-track"><i style={{left:width(r.start/horizon),width:width((r.end-r.start)/horizon),background:r.late ? warn:ok}}/>
        <b style={{left:"min(calc(100% - 2px), "+width(r.due/horizon)+")"}}/></div>
      <strong>{fmt(r.end)} 分</strong></div>)}
  </Box>;
}

function Campaign({rows}:Props) {
  const before=calc.campaign(rows,false),after=calc.campaign(rows,true);
  const minutes=(list:typeof before)=>total(list.map(r=>r.minutes));
  return <Box label="可减少换型时间" value={fmt(minutes(before)-minutes(after))+" 分"} note="同色为相同配方 · 仅对比换型耗时，未考虑交付优先级">
    {[before,after].map((list,i)=><div key={i}>
      <div className="fw-pair"><b>{i?"同配方合批":"当前顺序"}</b><span>{list.filter(r=>r.change).length} 次 · {fmt(minutes(list))} 分</span></div>
      <div className="fw-mosaic">{list.map(r=><div key={r.job} style={{background:"color-mix(in srgb, "+tone(r.index)+" 15%, transparent)",borderTop:"3px solid "+tone(r.index)}} title={r.key+" · "+r.minutes+" 分"}>{r.job}</div>)}</div>
    </div>)}
  </Box>;
}

function Staffing({rows}:Props) {
  const items=rows.map(([name,n,time,minutes,staff])=>({name,staff:+staff,
    need:+minutes ? Math.ceil(+n * +time / +minutes) : null}));
  const gap=total(items.map(r=>Math.max((r.need??0)-r.staff,0)));
  return <Box label="各组缺员合计" value={items.some(r=>r.need===null)?"有效工时缺失":fmt(gap)+" 人"}>
    <Grid head={["班组","在岗","定员","需补充"]} lines={items.map(({name,staff,need})=>
      [name,fmt(staff),fmt(need),need===null?"工时为零":<Tag color={need>staff?warn:ok}>{fmt(Math.max(0,need-staff))}</Tag>])}/>
  </Box>;
}

function YieldPlan({rows}:Props) {
  const steps=calc.backplan(rows);
  return <Box label="首站至少投料" value={steps[0].input===null?"无法满足目标":fmt(steps[0].input)+" 件"}
    note="按工序顺序倒推 · 逐站向上取整">
    {steps.map(({name,input,need},i)=><div key={i} className="fw-line">
      <span>{name}</span><strong>{fmt(input)}</strong>
      <div className="fw-track"><i style={{background:tone(i),width:width(+rows[i][1]/100)}}/></div>
      <span>{rows[i][1]}%</span><strong>→ {fmt(need)}</strong>
    </div>)}
  </Box>;
}

function Kanban({rows}:Props) {
  const bins=rows.map(([part,rate,min,buffer,qty,have])=>({part,have:+have,
    need:+qty ? Math.ceil(+rate * +min * (100 + +buffer)/(6000 * +qty)):null}));
  return <Box label="需新增看板" value={bins.some(b=>b.need===null)?"核对箱容量":fmt(total(bins.map(b=>Math.max(0,b.need!-b.have))))+" 张"}
    note="现有箱数 / 需求箱数 · 每箱一张，最多图示 24 箱">
    {bins.map(({part,have,need},i)=><div key={i} className="fw-line"><span>{part}</span>
      <div className="fw-ticks">{tiles(Math.max(have,need??0),24).map(j=><i key={j} style={{background:j>=have?warn:j>=(need??0)?"var(--w-line)":ok}}/>)}</div>
      <strong>{fmt(have)} / {fmt(need)}</strong></div>)}
  </Box>;
}

function Handoff({rows}:Props) {
  const {row,tabs}=useRow(rows);
  const [,n,size,a,b]=row;
  const data=calc.handoff(+n,+size,+a,+b);
  if(!data) return <Box label="转运批量" value="请设置正整数" tools={tabs}><span>批量为零，无法移交。</span></Box>;
  const {first,count,tail,end,serial}=data;
  const range=serial||1;
  return <Box label="工期缩短" value={fmt(serial-end)+" 秒"} tools={tabs}
    note={"共 "+count+" 批，尾批 "+tail+" 件 · 忽略搬运耗时"}>
    <div className="fw-pair"><b>整批移交</b><span>{fmt(serial)} 秒</span></div>
    <div className="fw-strip"><i style={{width:width(+n * +a/range),background:tone(0)}}/><i style={{flex:1,background:tone(1)}}/></div>
    <div className="fw-pair"><b>分批移交</b><span>{fmt(end)} 秒</span></div>
    <div className="fw-strip"><i style={{width:width(+n * +a/range),background:tone(0)}}/></div>
    <div className="fw-strip"><i style={{marginLeft:width(first/range),width:width((end-first)/range),background:tone(1)}}/></div>
    <span className="fw-label">蓝色为前序，绿色为后序时间窗（含等待）</span>
  </Box>;
}

function Release({rows}:Props) {
  const dates=rows.map(([name,day,n,rate,shipping])=>{
    const days=+rate ? Math.ceil(+n/+rate) : null;
    const stamp=new Date(day).getTime()-((days??0)+ +shipping)*86400000;
    const start=days===null ? "无产能" : stamp < Date.parse("1000-01-01") ? "日期越界" : new Date(stamp).toISOString().slice(0,10);
    return {name,day,start,days};
  }).sort((a,b)=>a.start.localeCompare(b.start));
  return <Box label="最早需开工" value={dates[0].start} note="按到货日零点倒排完整自然日，未扣除休息日">
    <Grid head={["订单","开工日","加工天数","到货日"]} lines={dates.map(r=>[r.name,r.start,fmt(r.days),r.day])}/>
  </Box>;
}

function Mix({rows}:Props) {
  const {order,n}=calc.mix(rows);
  return <Box label="计划投放" value={fmt(n)+" 件"} note={n>60?"按比例预览前 60 件":"按累计欠产量分配，同值按原顺序"}>
    {n>0 ? <div className="fw-tilegrid" style={{gridTemplateColumns:"repeat(auto-fit,minmax(48px,1fr))"}}>
      {order.map((r,i)=><div className="fw-cell" key={i} title={(i+1)+" · "+rows[r][0]} style={{borderLeft:"3px solid "+tone(r)}}>{rows[r][0]}</div>)}
    </div>:<span>本批暂无计划</span>}
  </Box>;
}

export const planningViews={
  "workload-stack":Workload,"job-dispatch":Dispatch,"setup-campaign":Campaign,
  "staffing-gap":Staffing,"yield-backplan":YieldPlan,"kanban-sizing":Kanban,
  "serial-handoff":Handoff,"release-window":Release,"mix-pitch":Mix,
};
