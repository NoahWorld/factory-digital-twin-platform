import {useState} from "react";
import {type Props, Box, Mode, Bar, Grid, Tag, useRow, fmt, pct, sign, tone, tiles, ok, warn} from "./factory-kit";
import {factoryMath as calc, total, ratio} from "./factory-math";

function StockABC({rows}:Props) {
  const items=calc.abc(rows);
  const [filter,set]=useState(0);
  const groups=["全部","A","B","C"];
  const shown=items.filter(r=>!filter||r.group===groups[filter]);
  return <Box label="年耗用金额" value={"¥ "+fmt(total(shown.map(r=>r.value)))}
    tools={<Mode labels={groups} active={filter} change={set}/>} note="累计分界 80% / 95% · 跨界物料归前一类">
    {shown.length ? shown.map(r=><div className="fw-line" key={r.name}><span>{r.name}</span>
      <Tag color={tone(groups.indexOf(r.group)-1)}>{r.group}</Tag>
      <Bar value={ratio(r.value,items[0].value)} color={tone(groups.indexOf(r.group)-1)}/>
      <strong>{fmt(r.value)} 元</strong><span>{pct(r.share)}</span></div>):"该类暂无物料"}
  </Box>;
}

function ProjectedStock({rows}:Props) {
  const days=calc.projection(rows);
  const first=days.find(d=>d.balance<0);
  const max=Math.max(1,...days.map(r=>r.balance)), min=Math.min(0,...days.map(r=>r.balance));
  const x=(i:number)=>18+(days.length===1 ? 182 : 364*i/(days.length-1));
  const y=(v:number)=>19+83*(max-v)/(max-min);
  return <Box label="期末可用量" value={fmt(days.at(-1)!.balance)+" 件"}
    note={days[0].day+" 至 "+days.at(-1)!.day+(first?" · 首次缺料 "+first.day:" · 未出现缺料")}>
    <svg className="fw-plot" viewBox="0 0 400 123" aria-label="每日库存结余">
      <line x1="4" y1={y(0)} x2="396" y2={y(0)} stroke="var(--w-muted)" strokeDasharray="4 4"/>
      <polyline stroke={tone(0)} strokeWidth="2" fill="none" points={days.map((d,i)=>x(i)+","+y(d.balance)).join(" ")}/>
      {days.map(({day,balance},i)=><g key={day} transform={"translate("+x(i)+" "+y(balance)+")"}>
        <title>{day+" · "+balance}</title><circle r={days.length>32?2:4} fill={balance<0?warn:tone(0)}/>
        {days.length<=8 && <text textAnchor="middle" y={balance<0?16:-9} fill="currentColor">{fmt(balance)}</text>}
      </g>)}
    </svg>
  </Box>;
}

function Expiry({rows}:Props) {
  const {picks,date,remaining}=calc.expiry(rows);
  return <Box label={"统一拣货日 "+date} value={remaining?"缺 "+fmt(remaining)+" 件":"可足额出库"}
    note="按最晚可拣时点汇总全部需求，到期日当天仍可用">
    <Grid head={["批号","到期日","状态","拣出量"]} lines={picks.map(r=>[r.lot,r.until,
      <Tag color={r.expired?warn:r.pick?ok:"var(--w-muted)"}>{r.expired?"已过期":r.pick?"拣货":"留存"}</Tag>,fmt(r.pick)])}/>
  </Box>;
}

function Kits({rows}:Props) {
  const n=calc.capacity(rows);
  const [target,set]=useState(String(n??0));
  const valid=/^\d{1,8}$/.test(target);
  const tools=<label className="fw-adjust">目标套数<input type="number" min="0" max="99999999" value={target}
    aria-invalid={!valid} onChange={e=>set(e.target.value)}/></label>;
  return <Box label="现有物料可齐套" value={n===null?"用量需大于零":fmt(n)+" 套"} tools={tools}>
    {valid ? <Grid head={["物料","需要","可用","待补"]} lines={rows.map(([part,q,available])=>{
      const demand=+q * +target, missing=Math.max(0,demand-Number(available));
      return [part,fmt(demand),available,<Tag color={missing?warn:ok}>{fmt(missing)}</Tag>];
    })}/> : "请输入 0 至 99999999 的整数"}
  </Box>;
}

function Bins({rows}:Props) {
  const aisles=[...new Set(rows.map(r=>r[0]))], cols=[...new Set(rows.map(r=>r[1]))];
  const map=new Map(rows.map(r=>[JSON.stringify(r.slice(0,2)),r]));
  const over=rows.filter(r=>+r[2]>+r[3]).length;
  return <Box label="空货位" value={rows.filter(r=>+r[2]===0&&+r[3]>0).length+" 个"}
    note={"橙色为超容 · "+over+" 个超容货位 · 数值为实存 / 上限"}>
    <div className="fw-tilegrid" style={{gridTemplateColumns:"minmax(30px,auto) repeat("+cols.length+",minmax(58px,1fr))"}}>
      <span/>{cols.map(col=><span className="fw-cell" key={col}>{col}</span>)}
      {aisles.map(a=>[<b key={a} className="fw-cell">{a}</b>,...cols.map(c=>{
        const cell=map.get(JSON.stringify([a,c]));
        if(!cell) return <span key={c}/>;
        const qty=+cell[2], max=+cell[3], color=qty>max?warn:qty?tone(0):ok;
        return <span key={c} className="fw-cell" title={a+" · "+c+" · "+qty+"/"+max}
          style={{background:"color-mix(in srgb, "+color+" "+(12+Math.min(1,ratio(qty,max))*30)+"%, transparent)",borderBottom:"2px solid "+color}}>
          {max||qty ? qty+"/"+max:"停用"}</span>;
      })])}
    </div>
  </Box>;
}

function Pallet({rows}:Props) {
  const {row,tabs}=useRow(rows);
  const [,l,w,x,y,z]=row;
  const fit=calc.layer(+l,+w,+x,+y,+z);
  if(!fit || !fit.boxes) return <Box label="单托装箱量" value={fit?"无法放入":"请核对尺寸与层数"} tools={tabs}><span>检查箱规与托盘尺寸。</span></Box>;
  const k=Math.min(310/+l,120/+w);
  const {nx,ny,a,b}=fit;
  const dense=nx*ny>144;
  return <Box label="单托装箱量" value={fmt(fit.boxes)+" 箱"} tools={tabs}
    note={(fit.rotated?"旋转 90°":"原朝向")+" · "+nx+" × "+ny+" × "+z+" 层 · 利用率 "+pct(nx*ny*a*b/(+l * +w))+(dense?" · 合并显示":"")}>
    <svg className="fw-plot" viewBox="0 0 320 128" aria-label="单层摆放">
      <g transform={"translate("+(320-k * +l)/2+" "+(128-k * +w)/2+")"}>
        <rect width={k * +l} height={k * +w} fill="var(--w-soft)" stroke="var(--w-muted)" strokeDasharray="3"/>
        {dense ? <rect width={nx*a*k} height={ny*b*k} fill={tone(0)} opacity=".65"/> :
          tiles(nx*ny,144).map(i=><rect key={i} x={i%nx*a*k} y={Math.floor(i/nx)*b*k} width={a*k} height={b*k}
            fill={tone(i%2)} fillOpacity=".72" stroke="var(--w-bg)" strokeWidth="2" rx="3"/>)}
      </g>
    </svg>
  </Box>;
}

function Count({rows}:Props) {
  const items=rows.map(([part,book,actual,cost])=>({part,n:+actual-Number(book),value:(+actual-Number(book))*+cost}));
  const max=Math.max(...items.map(r=>Math.abs(r.value)),1);
  return <Box label="盘点净差（元）" value={sign(total(items.map(r=>r.value)))}
    note={"绝对差异 "+fmt(total(items.map(r=>Math.abs(r.value))))+" 元 · 左亏右盈"}>
    {items.map(({part,n,value},i)=><div className="fw-line" key={i}><span>{part}</span>
      <div className="fw-track"><i style={{left:50+Math.min(0,value/max*50)+"%",width:Math.abs(value)/max*50+"%",background:value<0?warn:ok}}/><b style={{left:"50%"}}/></div>
      <strong>{sign(n)} 件 · {sign(value)} 元</strong></div>)}
  </Box>;
}

function PickRoute({rows}:Props) {
  const [mode,set]=useState(1);
  const {route,distance}=calc.walk(rows,!!mode);
  const x=320/Math.max(1,...route.map(p=>p.x)),y=96/Math.max(1,...route.map(p=>p.y));
  return <Box label="往返行走距离" value={fmt(distance)+" m"}
    tools={<Mode labels={["原顺序","就近拣货"]} active={mode} change={set}/>}
    note={route.slice(0,-1).map(r=>r.name).join(" → ")+" → 返回"}>
    <svg className="fw-plot" viewBox="-25 -20 370 136" aria-label="先横向后纵向行走">
      {route.slice(1).map((p,i)=><path fill="none" stroke={tone(i)} strokeWidth="2" strokeDasharray={i===rows.length?"4":undefined} key={i}
        d={"M"+route[i].x*x+" "+(100-route[i].y*y)+" H"+p.x*x+" V"+(100-p.y*y)}/>)}
      {route.slice(0,-1).map((p,i)=><g key={i} transform={"translate("+p.x*x+" "+(100-p.y*y)+")"}>
        <title>{p.name}</title><circle r="4" fill={tone(i)}/>
        {rows.length<=15&&<text textAnchor="middle" fill="currentColor" y="-9">{p.name.slice(0,5)}</text>}
      </g>)}
    </svg>
  </Box>;
}

export const stockViews={
  "stock-abc":StockABC,"projected-stock":ProjectedStock,"expiry-pick":Expiry,"kit-coverage":Kits,
  "bin-occupancy":Bins,"pallet-layer":Pallet,"count-variance":Count,"pick-route":PickRoute,
};
