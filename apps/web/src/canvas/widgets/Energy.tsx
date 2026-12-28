import {useState} from "react";
import {type Props, Box, Mode, Grid, Tag, Bar, Strip, useRow, fmt, pct, sign, tone, width, ok, warn} from "./factory-kit";
import {factoryMath as calc, total, ratio} from "./factory-math";

function Tariff({rows}:Props) {
  const items=rows.map(([name,kwh,price],i)=>({name,value:+kwh,cost:+kwh * +price,color:tone(i)}));
  const power=total(items.map(t=>t.value)), cost=total(items.map(t=>t.cost));
  return <Box label="分时电费" value={"¥ "+fmt(cost)}
    note={"综合单价 "+fmt(power?cost/power:null)+" 元/kWh"}>
    <div className="fw-pair"><b>用电 {fmt(power)} kWh</b><span className="fw-label">按用电量</span></div><Strip items={items}/>
    <div className="fw-pair"><b>应付 {fmt(cost)} 元</b><span className="fw-label">按电费</span></div>
    <Strip items={items.map(t=>({...t,value:t.cost}))}/>
    <div className="fw-mosaic">{items.map((t,i)=><div key={i}>
      <Tag color={t.color}>● {t.name}</Tag><br/>{pct(ratio(t.cost,cost))}</div>)}</div>
  </Box>;
}

function Demand({rows}:Props) {
  const intervals=rows.map(([time,power,cap,minutes])=>({time,power:+power,cap:+cap,excess:Math.max(+power-Number(cap),0),minutes:+minutes}));
  const limit=Math.max(1,...intervals.flatMap(r=>[r.power,r.cap]));
  return <Box label="累计超限电量" value={fmt(total(intervals.map(r=>r.excess*r.minutes/60)))+" kWh"}
    note={"白线为约定上限 · 最大超限 "+fmt(Math.max(...intervals.map(r=>r.excess)))+" kW"}>
    <div className="fw-columns">{intervals.map(({time,power,cap,excess},i)=><div key={i}>
      <b>{fmt(power)}</b>
      <div className="fw-stack" style={{position:"relative"}} title={"上限 "+cap+" kW"}>
        <i style={{height:width(Math.min(power,cap)/limit),background:tone(0)}}/>
        <i style={{height:width(excess/limit),background:warn}}/>
        <i style={{position:"absolute",width:"100%",bottom:"min(calc(100% - 2px), "+width(cap/limit)+")",borderTop:"2px dashed var(--w-text)"}}/>
      </div><span className="fw-label">{time}</span>
    </div>)}</div>
  </Box>;
}

function Savings({rows}:Props) {
  const [reach,set]=useState(2);
  const rate=[.5,.8,1][reach];
  const saved=rows.map(([name,count,watts,hours,days,price])=>{
    const kwh=+count * +watts * +hours * +days /1000 * rate;
    return {name,kwh,cost:kwh * +price};
  }).sort((a,b)=>b.cost-a.cost);
  const valid=rows.every(r=>+r[3]<=24);
  return <Box label="预计节省电费" value={valid?"¥ "+fmt(total(saved.map(r=>r.cost))):"日时长超限"}
    tools={<Mode labels={["50%","80%","100%"]} active={reach} change={set}/>} note="按可关闭时长的所选比例估算">
    {valid ? saved.map((r,i)=><div key={i} className="fw-line"><span>{r.name}</span><Bar value={ratio(r.cost,saved[0].cost)} color={ok}/>
      <span>{fmt(r.kwh)} kWh</span><strong>{fmt(r.cost)} 元</strong></div>):"每天可关闭时间不能超过 24 小时"}
  </Box>;
}

function Meter({rows}:Props) {
  const readings=rows.map(([id,prev,now,factor,mod])=>({id,prev,now,factor,delta:calc.meter(+prev,+now,+factor,+mod)}));
  const bad=readings.filter(r=>r.delta===null).length;
  return <Box label="同单位合计用量" value={bad ? bad+" 个表待读数核对" : fmt(total(readings.map(r=>r.delta!)))}
    note="翻表仅计一次回零，倍率必须大于 0">
    <Grid head={["表号","起始","结束","倍率","用量"]} lines={readings.map(r=>[r.id,r.prev,r.now,r.factor,
      <Tag color={r.delta===null?warn:+r.now<+r.prev?tone(0):ok}>{r.delta===null?"异常":fmt(r.delta)}</Tag>])}/>
  </Box>;
}

function Balance({rows}:Props) {
  const sum=(type:string)=>total(rows.filter(r=>r[1]===type).map(r=>+r[2]));
  const input=sum("输入"), output=sum("消耗")+sum("外送"), gap=input-output;
  const max=Math.max(1,input,output);
  return <Box label={gap<0?"计量倒挂":"待分摊余量"} value={fmt(Math.abs(gap))+" kWh"} note="仅核对同一计量周期 · 余量含未分表计量及损耗">
    {["输入","消耗","外送"].map((label,i)=><div key={label} className="fw-line">
      <span>{label}</span><Bar value={sum(label)/max} color={tone(i)}/><strong>{fmt(sum(label))} kWh</strong>
    </div>)}
    <div className="fw-pair"><span>总输出 {fmt(output)}</span><Tag color={gap<0?warn:ok}>收支差 {sign(gap)}</Tag></div>
  </Box>;
}

function Emissions({rows}:Props) {
  const [unit,set]=useState(0);
  const amounts=rows.map(([name,u,volume,factor])=>({name,measure:volume+" "+u,value:+volume * +factor/(unit?1000:1)}));
  const sum=total(amounts.map(r=>r.value));
  return <Box label="因子法排放估算" value={fmt(sum)+(unit?" t":" kg")+" CO₂e"}
    tools={<Mode labels={["千克","吨"]} active={unit} change={set}/>} note="因子按活动单位自填，样例仅供试算">
    <div className="fw-mosaic">{amounts.map((a,i)=><div key={i} style={{flexGrow:ratio(a.value,sum)*10,minWidth:84,
      background:"color-mix(in srgb, "+tone(i)+" 14%, transparent)",borderBottom:"3px solid "+tone(i)}}>
      {a.name}<br/><span className="fw-label">{a.measure}</span>
      <h3>{fmt(a.value)}</h3><Tag color={tone(i)}>{pct(ratio(a.value,sum))}</Tag>
    </div>)}</div>
  </Box>;
}

function Cost({rows}:Props) {
  const items=rows.map(([name,q,p,a,b])=>({name,...calc.variance(+q,+p,+a,+b)}));
  const impact=(n:number)=><Tag color={n>0?warn:ok}>{sign(n)}</Tag>;
  return <Box label="总成本偏差（元）" value={impact(total(items.map(r=>r.net)))}
    note="用量差按标准价，价格差按实际用量 · 正值为超支">
    <Grid head={["物料","量差","价差","合计"]} lines={items.map(r=>[r.name,impact(r.volume),impact(r.price),sign(r.net)])}/>
    <div className="fw-pair"><span>用量影响 {impact(total(items.map(r=>r.volume)))}</span>
      <span>价格影响 {impact(total(items.map(r=>r.price)))}</span></div>
  </Box>;
}

function BreakEven({rows}:Props) {
  const {row,tabs}=useRow(rows);
  const [,fixed,price,cost,n]=row;
  const target=calc.threshold(+fixed,+price,+cost);
  const max=Math.max(target??0,+n,1)*1.15;
  const cap=Math.max(1,max * +price,+fixed+max * +cost);
  const y=(v:number)=>106-99*v/cap;
  const profit=(+price-Number(cost))*+n-Number(fixed);
  return <Box label="保本销量" value={target===null?"无法保本":fmt(target)+" 件"} tools={tabs}
    note={"预计销量 "+n+" 件 · 预计利润 "+sign(profit)+" 元"}>
    <svg className="fw-plot" viewBox="0 0 380 120" aria-label="收入与成本交点">
      <path d="M12 4V106H338" stroke="var(--w-line)" fill="none"/>
      {[{name:"收入",v:0,slope:+price,color:ok},{name:"成本",v:+fixed,slope:+cost,color:warn}].map(r=>
        <g key={r.name} fill={r.color}><line x1="12" y1={y(r.v)} x2="338" y2={y(r.v+max*r.slope)} stroke={r.color} strokeWidth="2"/>
          <text x={r.v===0&&r.name==="收入"?18:74} y="14">{r.name}</text></g>)}
      <line x1={12+326 * +n/max} x2={12+326 * +n/max} y1="6" y2="106" stroke="currentColor" strokeDasharray="4 4"/>
      {target!==null&&<circle cx={12+326*target/max} cy={y(target * +price)} r="5" fill={tone(0)} stroke="var(--w-bg)"/>}
    </svg>
  </Box>;
}
export const energyViews={
  "time-tariff":Tariff,"peak-demand":Demand,"idle-savings":Savings,"meter-delta":Meter,
  "energy-balance":Balance,"emission-inventory":Emissions,"cost-variance":Cost,"break-even":BreakEven,
};
