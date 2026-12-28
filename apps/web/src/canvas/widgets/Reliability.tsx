import { useState, type ComponentType } from "react";
import { reliabilityMath as math, type reliability } from "../../../../../shared/widgets/reliability";
import { Bar, Box, Grid, Mode, Strip, Tag, fmt, ok, pct, sign, tone, useRow, warn, width, type Props } from "./factory-kit";
import "./reliability.css";

const rate = (n:number|null) => n===null ? "—" : pct(n);
const precise = (n:number) => String(+n.toPrecision(7));
const error = (message:string) => <div className="w-empty">{message}</div>;

function Performance({rows}:Props) {
  const {row,tabs}=useRow(rows);
  const data=math.performance(row);
  if (!data) return <Box label="Ppk" value="—" tools={tabs}>{error("下限须小于上限，标准差须大于零")}</Box>;
  const {lo,hi,mean,sd,pp,ppk,offset}=data;
  const left=Math.min(lo,mean-3*sd),right=Math.max(hi,mean+3*sd);
  const x=(n:number)=>8+384*(n-left)/(right-left);
  const line=Array.from({length:61},(_,i)=>{
    const z=i/10-3;
    return x(mean+z*sd)+","+(94-85*Math.exp(-z*z/2));
  }).join(" ");
  return <Box label="过程性能 Ppk" value={fmt(ppk)} tools={tabs}
      note={"规格 "+precise(lo)+" ～ "+precise(hi)+"　均值 "+precise(mean)+"　中心偏移 "+sign(offset)+"　Pp "+fmt(pp)}>
    <svg className="fw-plot rq-plot" viewBox="0 0 400 110" role="img" aria-label="按均值与标准差绘制的正态参考曲线，背景色带为规格区间">
      <rect x={x(lo)} width={x(hi)-x(lo)} y="4" height="90" fill={tone(0)} opacity=".11"/>
      {[lo,hi].map(v=><path key={v} d={"M"+x(v)+" 4v90"} stroke={tone(0)} strokeDasharray="5 4"/>)}
      <path d="M8 94H392" stroke="var(--w-line)"/>
      <polyline points={line} fill="none" stroke={tone(0)} strokeWidth="2.5"/>
      <path d={"M"+x(mean)+" 9V99"} stroke={warn} strokeWidth="2"/>
    </svg>
  </Box>;
}

function Repeatability({rows}:Props) {
  const [mode,setMode]=useState(0);
  const items=rows.map(math.repeatability);
  const data=items.filter(r=>!mode || r.out);
  const scale=Math.max(...items.map(r=>Math.max(r.range,r.limit)))||1;
  return <Box label="复测超差" value={items.filter(r=>r.out).length+" / "+rows.length}
      tools={<Mode labels={["全部","仅超差"]} active={mode} change={setMode}/>} note="三次读数的最大值减最小值，竖线为各试样的允许极差">
    {!data.length && error("全部在允许范围内")}
    {data.map(r=><div className="fw-line" key={r.name} title={r.readings.join(" / ")}>
      <span>{r.name}</span><div className="fw-track"><i style={{width:width(r.range/scale),background:r.out?warn:tone(0)}}/>
      <b style={{left:"min("+width(r.limit/scale)+", 100% - 2px)"}}/></div>
      <strong>{precise(r.range)} / {precise(r.limit)}</strong>
    </div>)}
  </Box>;
}

function Defects({rows}:Props) {
  const [mode,setMode]=useState(0);
  const all=math.opportunities(rows);
  const metric=mode ? "dpu" : "dpmo";
  const format=(n:number|null)=>mode && n!==null ? precise(n) : fmt(n);
  return <Box label={mode ? "每件缺陷数" : "百万机会缺陷数"} value={all ? format(all[metric]) : "—"}
      tools={<Mode labels={["DPMO","DPU"]} active={mode} change={setMode}/>}
      note={all ? fmt(all.defects)+" 个缺陷 / "+fmt(all.count)+" 次机会" : "检查件数、机会数和缺陷数，总机会数须在安全整数范围内"}>
    <Grid head={["检验批","机会数","缺陷数",metric.toUpperCase()]} lines={rows.map(r=>{
      const data=math.opportunities([r]);
      return [r[0],data?fmt(data.count):"—",r[3],data?format(data[metric]):"检查数据"];
    })}/>
  </Box>;
}

function Stack({rows}:Props) {
  const [mode,setMode]=useState(0);
  const d=math.stack(rows);
  const rings=mode ? [...d.rings].sort((a,b)=>b.spread-a.spread) : d.rings;
  return <Box label="闭环最小值 ～ 最大值" value={precise(d.low)+" ～ "+precise(d.high)}
      tools={<Mode labels={["组成环","按贡献"]} active={mode} change={setMode}/>}
      note={"名义尺寸 "+precise(d.nominal)+"　总公差 "+precise(d.spread)}>
    <Strip items={rings.filter(r=>r.spread>0).map(r=>({name:r.name+" · 贡献 %",value:100*r.spread/d.spread,color:tone(d.rings.indexOf(r))}))}/>
    <Grid head={["组成环","尺寸","公差","贡献"]} lines={rings.map(r=>[
      <Tag color={tone(d.rings.indexOf(r))}>{r.name}</Tag>,(r.kind==="增环"?"+":"−")+precise(r.length),
      precise(r.spread),d.spread?pct(r.spread/d.spread):"—"
    ])}/>
  </Box>;
}

function Sampling({rows}:Props) {
  const [mode,setMode]=useState(0);
  const lots=rows.map(row=>({row,decision:math.acceptance(row)}));
  const show=lots.filter(r=>!mode || r.decision!=="接收");
  return <Box label="接收批次" value={lots.filter(r=>r.decision==="接收").length+" / "+lots.length}
      tools={<Mode labels={["全部","未接收"]} active={mode} change={setMode}/>} note="不合格件数超过 Ac 即拒收，接收须完成计划抽检">
    {show.length ? <Grid head={["来料批","已抽/计划","不良/Ac","判定"]} lines={show.map(({row:r,decision})=>
      [r[0],r[2]+" / "+r[1],r[3]+" / "+r[4],<Tag color={decision==="接收"?ok:decision==="待补检"?tone(0):warn}>{decision}</Tag>]
    )}/> : error("全部接收")}
  </Box>;
}

function Confusion({rows}:Props) {
  const [mode,setMode]=useState(0);
  const d=math.confusion(rows);
  const cell=(name:string,n:number,base:number,danger:boolean)=>
    <div className="fw-cell"><strong style={{color:danger?warn:ok}}>{mode ? base?pct(n/base):"—" : fmt(n)}</strong>{name}</div>;
  return <Box label="总体判对率" value={rate(d.accuracy)} tools={<Mode labels={["件数","同类占比"]} active={mode} change={setMode}/>}
      note={"不良检出率 "+rate(d.recall)+"　良品误报率 "+rate(d.falseAlarm)}>
    <div className="rq-matrix">
      {cell("不良 · 检出",d.tp,d.tp+d.fn,false)}{cell("不良 · 漏检",d.fn,d.tp+d.fn,true)}
      {cell("良品 · 误报",d.fp,d.tn+d.fp,true)}{cell("良品 · 放行",d.tn,d.tn+d.fp,false)}
    </div>
  </Box>;
}

function Rolled({rows}:Props) {
  const [mode,setMode]=useState(0);
  const d=math.rolled(rows);
  if (!d) return error("首检数须大于零，一次通过数不能大于首检数");
  const scale=mode ? Math.max(...d.stages.map(s=>s.loss))||1 : 1;
  return <Box label="累计直通率 RTY" value={pct(d.yieldRate)}
      tools={<Mode labels={["累计","分步损失"]} active={mode} change={setMode}/>}
      note={mode?"按初始投入的占比计算每步损失，条长按最大损失缩放":"各工序首检通过率按行顺序连乘"}>
    {d.stages.map(s=><div className="fw-line" key={s.name} title={"首检通过率 "+pct(s.rate)}>
      <span>{s.name}</span><Bar value={(mode?s.loss:s.yieldRate)/scale} color={mode?warn:tone(0)}/>
      <strong>{pct(mode?s.loss:s.yieldRate)}</strong>
    </div>)}
  </Box>;
}

function Board({rows}:Props) {
  const [mode,setMode]=useState(0);
  const groups=[...new Set(rows.map(r=>r[1]))];
  const {matched,count}=math.locations(rows,groups[mode-1]);
  const max=Math.max(1,...rows.map(r=>+r[4]));
  return <Box label="缺陷次数" value={fmt(count)} tools={<Mode labels={["全部",...groups]} active={mode} change={setMode}/>}>
    <div className="rq-board">
      <div className="rq-pcb">
        {matched.map(([name,type,x,y,n],i)=><i key={i} title={name+" · "+type+" × "+n}
          style={{left:width(+x/100),top:width(+y/100),background:tone(groups.indexOf(type)),width:5+12*Math.sqrt(+n/max)}}/>)}
      </div>
      <div className="rq-legend">{matched.map(([name,type,,,n],i)=>
        <div className="fw-pair" key={i} title={name+" · "+type+" × "+n}><Tag color={tone(groups.indexOf(type))}>{name} · {type}</Tag><span>×{n}</span></div>
      )}</div>
    </div>
  </Box>;
}

function Average({rows}:Props) {
  const [mode,setMode]=useState(0);
  const d=math.averages(rows,!!mode);
  return <Box label={mode?"平均修复时间":"平均故障间隔"} value={d?.average!=null?fmt(d.average)+" h":"—"}
      tools={<Mode labels={["MTBF","MTTR"]} active={mode} change={setMode}/>}
      note={d ? "合计 "+fmt(d.hours)+" h / "+fmt(d.events)+" 次，次数为零时不估算均值":"请检查已修工时与已修次数"}>
    <Grid head={["设备",mode?"已修工时":"运行时长",mode?"修复次数":"故障次数","均时 h"]} lines={rows.map(r=>{
      const result=math.averages([r],!!mode);
      return [r[0],r[mode?3:1],r[mode?4:2],result?fmt(result.average):"检查数据"];
    })}/>
  </Box>;
}

function Meter({rows}:Props) {
  const [mode,setMode]=useState(0);
  const data=rows.map(r=>({name:r[0],result:math.meter(r)}));
  if (mode) data.sort((a,b)=>(a.result?.remaining??Number.MAX_VALUE)-(b.result?.remaining??Number.MAX_VALUE));
  return <Box label="到期保养" value={data.filter(d=>d.result && d.result.remaining<=0).length+" 项"}
      tools={<Mode labels={["原序","按余量"]} active={mode} change={setMode}/>} note="进度按计时器增量占保养间隔的比例计算">
    {data.map(({name,result:d})=><div key={name} className="fw-line"><span title={name}>{name}</span>
      {d ? <><Bar value={d.ratio} color={d.remaining<=0?warn:tone(0)}/>
        <strong>{d.remaining===0?"到期":(d.remaining<0?"超出 ":"剩余 ")+fmt(Math.abs(d.remaining))+" h"}</strong></>
        : <Tag color={warn}>检查计时读数或间隔</Tag>}
    </div>)}
  </Box>;
}

function Aging({rows}:Props) {
  const [mode,setMode]=useState(0);
  const data=rows.map(r=>({name:r[0],result:math.aging(r)}));
  const late=data.filter(d=>d.result?.late);
  const scale=Math.max(...data.map(d=>d.result ? Math.max(d.result.net,d.result.sla) : 0))||1;
  return <Box label="超时工单" value={late.length+" 单"}
      tools={<Mode labels={["全部","仅超时"]} active={mode} change={setMode}/>}
      note="竖线为约定时限，橙色为超出时长，均按分钟计算">
    {mode>0 && !late.length && error("无超时工单")}
    {(mode ? late:data).map(({name,result:d})=><div className="fw-line" key={name}><span title={name}>{name}</span>
      {d ? <><div className="fw-track"><i style={{width:width(d.net/scale),background:warn}}/>
        <i style={{width:width(Math.min(d.sla,d.net)/scale),background:tone(0)}}/>
        <b style={{left:"min("+width(d.sla/scale)+", 100% - 2px)"}}/></div>
        <strong>{fmt(d.net)+" 分"+(d.late?" (+"+fmt(d.late)+")":"")}</strong></> : <Tag color={warn}>检查暂停时间或时限</Tag>}
    </div>)}
  </Box>;
}

function Spectrum({rows}:Props) {
  const [mode,setMode]=useState(0);
  const {points,peak,over}=math.spectrum(rows,!!mode);
  const max=points[points.length-1].frequency||1;
  const top=Math.max(...points.map(p=>Math.max(p.amplitude,p.limit)))||1;
  return <Box label={mode?"超限最大频点":"主峰频率"} value={peak?fmt(peak.frequency)+" Hz":"无超限"}
      tools={<Mode labels={["主峰","超限"]} active={mode} change={setMode}/>}
      note={(peak?"幅值 "+fmt(peak.amplitude)+" / 上限 "+fmt(peak.limit)+" mm/s　":"")+over+" 个超限频点"}>
    <svg className="fw-plot rq-plot" viewBox="0 0 400 126" role="img" aria-label="横轴为频率，竖线为幅值，横向短线为各自的上限">
      <path d="M9 5V103H391" fill="none" stroke="var(--w-line)"/>
      {points.map(p=>{
        const x=10+380*p.frequency/max, y=102-93*p.amplitude/top, limit=102-93*p.limit/top;
        const color=p.amplitude>p.limit ? warn:tone(0);
        return <g key={p.frequency}><title>{fmt(p.frequency)+" Hz · "+fmt(p.amplitude)+" mm/s"}</title>
          <line x1={x} x2={x} y1="102" y2={y} stroke={color} strokeWidth={peak===p?5:2}/>
          <circle cx={x} cy={y} r={peak===p?5:3} fill={color}/>
          <line x1={x-6} x2={x+6} y1={limit} y2={limit} stroke="var(--w-text)" strokeWidth="1.5"/>
        </g>;
      })}
      <text x="8" y="121" fill="var(--w-muted)">0 Hz</text><text x="390" y="121" textAnchor="end" fill="var(--w-muted)">{fmt(max)} Hz</text>
    </svg>
  </Box>;
}

function Calibration({rows}:Props) {
  const [mode,setMode]=useState(0);
  const data=rows.map(math.calibration);
  const show=data.filter(d=>!mode || d.status!=="有效");
  return <Box label="核查日有效" value={data.filter(d=>d.status==="有效").length+" / "+rows.length}
      tools={<Mode labels={["全部","无效"]} active={mode} change={setMode}/>} note="每件按各自核查日计算，生效日和截止日均计入有效期">
    {show.length ? <Grid head={["量具","状态","相距天数"]} lines={show.map(d=>[d.name,
      <Tag color={d.status==="有效"?ok:warn}>{d.status}</Tag>,d.wait>0?"距生效 "+fmt(d.wait):d.left<0?"已过期 "+fmt(-d.left):d.left?"距到期 "+fmt(d.left):"当日到期"
    ])}/> : error("全部有效")}
  </Box>;
}

function Wear({rows}:Props) {
  const {row,tabs}=useRow(rows);
  const d=math.wear(row), values=row.slice(1,4).map(Number), max=Math.max(...values)||1;
  return <Box label="线性推算剩余机时" value={d.hours===0?"已达下限":d.hours===null?"无法估算":fmt(d.hours)+" h"}
      tools={tabs} note={d.rate!==null && d.rate>0?"实测磨损率 "+precise(d.rate)+" mm/h　假设磨损速率恒定":"需有正向磨损量和有效机时间隔"}>
    {values.map((v,i)=><div className="fw-line" key={i}><span>{["初测","复测","下限"][i]}</span>
      <Bar value={v/max} color={i===2?warn:tone(i)}/><strong>{precise(v)} mm</strong>
    </div>)}
  </Box>;
}

function Recurrence({rows}:Props) {
  const [mode,setMode]=useState(0);
  const data=math.recurrence(rows);
  const show=data.filter(d=>!mode || d.repeats).sort((a,b)=>b.repeats-a.repeats);
  return <Box label="复发次数" value={rows.length-data.length+" 次"}
      tools={<Mode labels={["全部","仅复发"]} active={mode} change={setMode}/>} note="同一设备与代码的首次故障不计复发，末次间隔按自然日计算">
    {show.length ? <Grid head={["设备","故障码","复发","末次间隔"]} lines={show.map(d=>[
        d.machine,d.code,<Tag color={d.repeats?warn:tone(0)}>{d.repeats}</Tag>,
        <span title={"末次 "+d.last}>{d.interval===null?"—":d.interval+" 天"}</span>
    ])}/> : error("没有复发记录")}
  </Box>;
}

export const reliabilityViews = {
  "process-performance":Performance, "gauge-repeatability":Repeatability, "defect-opportunities":Defects,
  "tolerance-stack":Stack, "sampling-acceptance":Sampling, "inspection-confusion":Confusion,
  "rolled-yield":Rolled, "defect-map":Board, "failure-interval":Average, "maintenance-meter":Meter,
  "repair-aging":Aging, "vibration-spectrum":Spectrum, "calibration-window":Calibration,
  "wear-forecast":Wear, "fault-recurrence":Recurrence,
} satisfies Record<keyof typeof reliability, ComponentType<Props>>;
