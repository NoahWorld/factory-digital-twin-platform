import { useState } from "react";
import type { WidgetViewProps as Props } from "./view-types";
import { Line, Meter, Summary, Switcher, distinct, flip, fmt, indices, pad, total } from "./control-kit";

type Branch = { leaves: string[]; children: Map<string,Branch> };
function newBranch(): Branch { return {leaves:[],children:new Map()}; }
function BranchPicker({rows}: Props) {
  const [selected,set]=useState<string[]>([]);
  const root=newBranch();
  for(const [path] of rows) {
    let parent=root;
    for(const part of path.split("/")) {
      const child:Branch=parent.children.get(part)??newBranch();
      child.leaves.push(path);
      parent.children.set(part,child);
      parent=child;
    }
  }
  function list(parent:Branch, ancestors:string[]) {
    return [...parent.children.entries()].map(([name,{leaves,children}]): React.ReactNode=>{
      const path=ancestors.concat(name);
      const here=path.join("/");
      const current=leaves.filter(v=>selected.includes(v));
      const full=current.length===leaves.length;
      const label=<label className="wc-line">
        <input type="checkbox" checked={full} ref={el=>{if(el) el.indeterminate=!full&&!!current.length;}}
          aria-label={here} onChange={()=>set(full?selected.filter(v=>!leaves.includes(v)):[...new Set(selected.concat(leaves))])} />
        {name} {!!children.size&&<small>{current.length} / {leaves.length}</small>}
      </label>;
      if(!children.size) return <div key={name}>{label}</div>;
      return <details key={name} open><summary>{label}</summary>
        {leaves.includes(here)&&<label className="wc-line">
          <input type="checkbox" checked={selected.includes(here)} onChange={()=>set(flip(selected,here))}/>{name}本级
        </label>}
        {list({leaves,children},path)}
      </details>;
    });
  }
  return <>
    <Summary name="已选路径">{selected.length} / {rows.length}</Summary>
    <div className="wc-tree">{list(root,[])}</div>
    <Line><button type="button" disabled={!selected.length} onClick={()=>set([])}>清空选择</button>{selected.map(p=><small key={p}>{p}</small>)}</Line>
  </>;
}
const validTime=(s:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
function ShiftClock({rows}:Props) {
  const [at,set]=useState("12:00");
  const valid=rows.filter(([,a,b])=>validTime(a)&&validTime(b)&&a!==b);
  const active=valid.filter(([,a,b])=>at && (a<b?at>=a&&at<b:at>=a||at<b));
  return <>
    <label className="wc-line">查询时刻<input aria-label="查询时刻" type="time" value={at} onChange={e=>set(e.target.value)}/></label>
    <Summary name="当班">{active.map(r=>r[0]).join("、")||"—"}</Summary>
    {rows.map(r=><div key={r[0]} className={"wc-card"+(active.includes(r)?" wc-pick":"")}>
      <div className="wc-between"><strong>{r[0]}</strong>{valid.includes(r)?<span>{r[1]} — {r[1]>r[2]?"次日 ":""}{r[2]}</span>:
        <span className="wc-warn">须填写不同的 HH:mm 时刻</span>}</div>
    </div>)}
  </>;
}
function Cascade({rows}:Props) {
  const [selection,set]=useState<string[]>([]);
  const path:string[]=[];
  return <>
    {["区域","楼栋","位置"].map((title,i)=>{
      const matches=rows.filter(r=>path.every((v,j)=>r[j]===v));
      const labels=distinct(matches,i);
      const selected=selection[i]??labels[0];
      const prefix=path.slice();
      path.push(selected);
      return <div key={title} className="wc-stack"><small>{title}</small>
        <Switcher name={title} labels={labels} selected={labels.indexOf(selected)} choose={j=>set(prefix.concat(labels[j]))}/></div>;
    })}
    <Summary name="位置">{path.join(" / ")}</Summary>
  </>;
}
function Facets({rows}:Props) {
  const [a,setA]=useState<string[]>([]);
  const [b,setB]=useState<string[]>([]);
  const allows=(chips:string[],value:string)=>!chips.length||chips.includes(value);
  const result=rows.filter(r=>allows(a,r[1])&&allows(b,r[2]));
  return <>
    {[a,b].map((chips,i)=><Line key={i}><small>{i?"属性":"分类"}</small>
      {distinct(rows,i+1).map(v=><button type="button" key={v} aria-pressed={chips.includes(v)}
        onClick={()=>(i?setB:setA)(flip(chips,v))}>{v}</button>)}
    </Line>)}
    <Summary name="符合条件">{result.length} / {rows.length}</Summary>
    {result.map(([name,group,flag])=><div key={name} className="wc-between"><b>{name}</b><small>{group} · {flag}</small></div>)}
  </>;
}
function Duplicates({rows}:Props) {
  const [field,set]=useState(0);
  const [spaces,toggleSpace]=useState(true);
  const [ignoreCase,toggleCase]=useState(true);
  const groups=new Map<string,number[]>();
  rows.forEach((r,i)=>{
    let key=r[field];
    if(spaces) key=key.replace(/\s/g,"");
    if(ignoreCase) key=key.toLowerCase();
    groups.set(key,(groups.get(key)??[]).concat(i));
  });
  const repeated=[...groups.values()].filter(list=>list.length>1);
  return <>
    <Switcher name="查重字段" labels={["编号","名称"]} selected={field} choose={set}/>
    <Line><label className="wc-line"><input type="checkbox" checked={ignoreCase} onChange={()=>toggleCase(!ignoreCase)}/>忽略大小写</label>
      <label className="wc-line"><input type="checkbox" checked={spaces} onChange={()=>toggleSpace(!spaces)}/>忽略空格</label></Line>
    <Summary name="重复组数">{repeated.length}</Summary>
    {repeated.map(list=><div key={list[0]} className="wc-card">
      {list.map(i=><Line key={i}><small>第 {i+1} 行</small><b>{rows[i][0]}</b>{rows[i][1]}</Line>)}
    </div>)}
  </>;
}
function Period({rows}:Props) {
  const years=[...new Set(rows.map(r=>r[0].slice(0,4)))].sort();
  const [year,setYear]=useState(rows[0][0].slice(0,4));
  const [month,setMonth]=useState(+rows[0][0].slice(5,7)-1);
  const [scale,setScale]=useState(0);
  const block=(v:number)=>scale?Math.floor(v/3):v;
  const current=rows.filter(r=>r[0].startsWith(year)&&block(Number(r[0].slice(5,7))-1)===block(month));
  return <>
    <div className="wc-between"><Switcher name="年份" labels={years} selected={years.indexOf(year)} choose={i=>setYear(years[i])}/>
      <Switcher name="粒度" labels={["月","季"]} selected={scale} choose={setScale}/></div>
    <div className="wc-months">
      {indices(scale?4:12).map(i=><button type="button" key={i} aria-pressed={i===block(month)}
        onClick={()=>setMonth(scale?i*3:i)}>{scale?"Q"+(i+1):pad(i+1)+"月"}</button>)}
    </div>
    <Summary name={current.length+" 条合计"}>{fmt(total(current.map(r=>+r[2])))}</Summary>
    {current.map(([date,project,value],i)=><div className="wc-between" key={i}><time>{date}</time>{project}<b>{value}</b></div>)}
  </>;
}
function Rank({rows}:Props) {
  const [limit,set]=useState(Math.min(rows.length,3));
  const [edge,choose]=useState(0);
  const [ties,include]=useState(true);
  const sorted=[...rows].sort((a,b)=>(Number(b[1])-Number(a[1]))*(edge?-1:1));
  const visible=sorted.filter((r,i)=>i<limit||ties&&+r[1]===+sorted[limit-1][1]);
  return <>
    <div className="wc-between"><Switcher name="截取方向" labels={["最高","最低"]} selected={edge} choose={choose}/>
      <label className="wc-line"><input type="checkbox" checked={ties} onChange={()=>include(!ties)}/>保留并列</label></div>
    <label className="wc-line">前 {limit} 名<input type="range" aria-label="截取名次" min={1} max={rows.length} value={limit} onChange={e=>set(+e.target.value)}/></label>
    {visible.map(([name,score],i)=><div key={name} className="wc-between wc-card">
      <Line><small>#{sorted.findIndex(r=>+r[1]===+score)+1}</small>{name}</Line><b className={i>=limit?"wc-warn":""}>{score}</b>
    </div>)}
  </>;
}
function Nearest({rows}:Props) {
  const [target,set]=useState(String((+rows[0][1]+Number(rows.at(-1)![1]))/2));
  const [mode,choose]=useState(0);
  const options=target!==""?rows.map(([name,value])=>({name,value,diff:Number(value)-Number(target)}))
    .filter(r=>mode===0 || (mode===1?r.diff>=0:r.diff<=0)).sort((a,b)=>Math.abs(a.diff)-Math.abs(b.diff)):[];
  return <>
    <label className="wc-line">目标值<input type="number" step="any" aria-label="目标值" value={target} onChange={e=>set(e.target.value)}/></label>
    <Switcher name="匹配方向" labels={["不限","不小于","不大于"]} selected={mode} choose={choose}/>
    {!options.length&&<small>没有可匹配的规格</small>}
    {options.map(({name,value,diff})=><div className={"wc-between wc-card"+(Math.abs(diff)===Math.abs(options[0].diff)?" wc-pick":"")} key={name}>
      <b>{name}</b><span>{value}</span><small>偏差 {diff>0?"+":""}{fmt(diff)}</small>
    </div>)}
  </>;
}
function Limit({rows}:Props) {
  const [cap,setCap]=useState("100");
  const [chosen,set]=useState<number[]>([]);
  const used=total(chosen.map(i=>+rows[i][1]));
  const available=Number(cap)-used;
  const tolerance=1e-10;
  return <>
    <label className="wc-line">额度上限<input type="number" min={0} step="any" value={cap} onChange={e=>setCap(Number(e.target.value)<0?"0":e.target.value)}/></label>
    <Meter label="额度使用率" ratio={Number(cap)?used/Number(cap):used?1:0}/>
    <div className="wc-between"><b>已用 {fmt(used)}</b><strong className={available< -tolerance?"wc-warn":""}>
      {available< -tolerance?"超额 ":"可用 "}{fmt(Math.abs(available)<tolerance?0:Math.abs(available))}</strong></div>
    {rows.map(([name,cost],i)=><label key={name} className="wc-between wc-card">
      <span className="wc-line"><input type="checkbox" checked={chosen.includes(i)} disabled={!chosen.includes(i)&&Number(cost)-available>tolerance}
        onChange={()=>set(flip(chosen,i))}/>{name}</span>{cost}
    </label>)}
  </>;
}
function Matrix({rows}:Props) {
  const [r,chooseR]=useState(0);
  const [c,chooseC]=useState(0);
  const a=distinct(rows,0), b=distinct(rows,1);
  const matches=rows.find(([x,y])=>x===a[r]&&y===b[c]);
  return <>
    <small>行</small><Switcher name="行" labels={a} selected={r} choose={chooseR}/>
    <small>列</small><Switcher name="列" labels={b} selected={c} choose={chooseC}/>
    <div className="wc-center wc-card wc-pick"><small>{a[r]} × {b[c]}</small><strong className="wc-kpi">{matches?.[2]??"无匹配项"}</strong></div>
  </>;
}
function Priority({rows}:Props) {
  const [order,set]=useState(()=>indices(rows.length));
  const move=(i:number,by:number)=>{
    const next=order.slice();
    [next[i],next[i+by]]=[next[i+by],next[i]];
    set(next);
  };
  let elapsed=0;
  return <>
    {order.map((id,i)=>{
      const [name,minutes]=rows[id];
      elapsed+=Number(minutes);
      return <div key={id} className="wc-card wc-between">
        <span><b>{i+1} · {name}</b> <small>{fmt(elapsed)} 分后完成</small></span>
        <Line>{[-1,1].map(by=><button type="button" key={by} disabled={i+by<0||i+by>=order.length}
          aria-label={name+(by<0?"上移":"下移")} onClick={()=>move(i,by)}>{by<0?"↑":"↓"}</button>)}</Line>
      </div>;
    })}
    <button type="button" onClick={()=>set(indices(rows.length))}>还原顺序</button>
  </>;
}

export const pickerViews = {
  "branch-picker": BranchPicker, "shift-clock": ShiftClock, "cascade-picker": Cascade,
  "facet-picker": Facets, "duplicate-check": Duplicates, "period-picker": Period, "rank-picker": Rank,
  "nearest-match": Nearest, "limit-picker": Limit, "matrix-lookup": Matrix, "priority-order": Priority,
};
