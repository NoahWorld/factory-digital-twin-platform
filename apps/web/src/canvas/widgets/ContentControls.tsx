import { useEffect, useState } from "react";
import type { WidgetViewProps as Props } from "./view-types";
import { Line, Meter, Pager, Summary, Switcher, distinct, fmt, indices, pad, replaceAt, total, useSlides } from "./control-kit";

function Entry({rows}: Props) {
  const [values,set] = useState(()=>rows.map(()=>""));
  return <>
    {rows.map(([name,hint,max],i)=><label key={i} className="wc-stack">
      <span className="wc-between">{name}<small>{[...values[i]].length} / {max}</small></span>
      <input value={values[i]} placeholder={hint} aria-label={name} onChange={e=>set(replaceAt(values,i,[...e.target.value].slice(0,+max).join("")))} />
    </label>)}
    <div className="wc-between"><small>已填 {values.filter(v=>v.trim()).length} / {rows.length}</small>
      <button type="button" disabled={!values.some(Boolean)} onClick={()=>set(rows.map(()=>""))}>清空</button></div>
  </>;
}
function Quantity({rows}: Props) {
  const initial = rows.map(r=>+r[2]);
  const [packs,set] = useState(initial);
  return <>
    <Summary name="合计件数">{fmt(total(packs.map((n,i)=>n*Number(rows[i][1]))))}</Summary>
    {rows.map(([name,units],i)=><div key={i} className="wc-between">
      <div><b>{name}</b> <small>{units} 件/包</small></div>
      <Line>
        {[-1,1].map(step=><button key={step} type="button" aria-label={name+(step>0?"增加一包":"减少一包")}
          disabled={step<0 && !packs[i]} onClick={()=>set(replaceAt(packs,i,packs[i]+step))}>{step>0?"+":"−"}</button>)}
        <span>{packs[i]} 包</span>
      </Line>
    </div>)}
    <button type="button" onClick={()=>set(initial)}>恢复包数</button>
  </>;
}
function Tuning({rows}: Props) {
  const initial = rows.map(r=>+r[1]);
  const [levels,set] = useState(initial);
  return <>
    {rows.map(([name,base],i)=><label className="wc-stack" key={i}>
      <span className="wc-between">{name}<small>基准 {base}%</small><b>{fmt(levels[i])}% · {levels[i]>+base?"+":""}{fmt(levels[i]-Number(base))} 个百分点</b></span>
      <input type="range" aria-label={name} min={0} max={100} step="any" value={levels[i]} onChange={e=>set(replaceAt(levels,i,+e.target.value))}/>
    </label>)}
    <button type="button" onClick={()=>set(initial)}>恢复基准</button>
  </>;
}
function Review({rows}: Props) {
  const [scores,set] = useState(()=>rows.map(()=>0));
  const weight = total(scores.map((s,i)=>s?+rows[i][1]:0));
  const score = total(scores.map((s,i)=>s*Number(rows[i][1])));
  return <>
    <Summary name={"已评 "+scores.filter(Boolean).length+" / "+rows.length}>{weight ? fmt(score/weight)+" / 5" : "暂无有效评分"}</Summary>
    {rows.map(([name,w],i)=><div className="wc-between" key={i}>
      <span>{name} <small>权重 {w}</small></span>
      <div className="wc-stars" role="group" aria-label={name}>{indices(5).map(j=>
        <button key={j} type="button" aria-label={name+(j+1)+"星"} aria-pressed={j+1===scores[i]} data-lit={scores[i]>j}
          onClick={()=>set(replaceAt(scores,i,scores[i]===j+1?0:j+1))}>★</button>)}</div>
    </div>)}
  </>;
}
function Bulletin({rows,interactive}: Props) {
  const speed = (n:number)=>Math.max(10,[...rows[n][1]].length*.35);
  const {page,controls,paused} = useSlides(rows.length,interactive,speed);
  return <>
    <div className="wc-between"><span className="wc-number">{rows[page][0]}</span>{controls}</div>
    <div className="wc-news" key={page} data-static={paused}>
      <span style={{animationDuration:speed(page)+"s"}}>{rows[page][1]}</span>
    </div>
  </>;
}

// Longest common subsequence, bounded by the registry's 400-codepoint cell limit.
function edits(before:string, after:string) {
  const a=[...before], b=[...after], m=a.length, n=b.length;
  const table=Array.from({length:m+1},()=>new Uint16Array(n+1));
  for(let i=m-1;i>=0;i--) for(let j=n-1;j>=0;j--)
    table[i][j]=a[i]===b[j] ? 1+table[i+1][j+1] : Math.max(table[i+1][j],table[i][j+1]);
  const spans:{kind:"keep"|"delete"|"insert"; text:string}[]=[];
  const push=(kind:typeof spans[number]["kind"],text:string)=>{
    const last=spans.at(-1);
    if(last?.kind===kind) last.text+=text;
    else spans.push({kind,text});
  };
  let i=0,j=0;
  while(i<m||j<n) {
    if(i<m && j<n && a[i]===b[j]) {push("keep",a[i++]);j++;}
    else if(i<m && (j===n || table[i+1][j]>=table[i][j+1])) push("delete",a[i++]);
    else push("insert",b[j++]);
  }
  return {spans,added:n-table[0][0],removed:m-table[0][0]};
}
function Diff({rows}: Props) {
  const [page,set] = useState(0);
  const {spans,added,removed}=edits(rows[page][1],rows[page][2]);
  return <>
    <Switcher name="条目" labels={rows.map(r=>r[0])} selected={page} choose={set}/>
    <p className="wc-card wc-diff"><small>原文 · 删除 {removed} 字</small>
      <span>{spans.map((s,i)=>s.kind==="keep"?s.text:s.kind==="delete"?<del key={i}>{s.text}</del>:null)}</span></p>
    <p className="wc-card wc-diff"><small>修订 · 新增 {added} 字</small>
      <span>{spans.map((s,i)=>s.kind==="keep"?s.text:s.kind==="insert"?<ins key={i}>{s.text}</ins>:null)}</span></p>
  </>;
}
function clock(seconds:number) {
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(pad).join(":");
}
// Compute against a monotonic clock, so tab suspension never loses elapsed time.
function useWatch(interactive:boolean, maxMs=Infinity) {
  const [elapsed,display]=useState(0);
  const [start,setStart]=useState<number|null>(null);
  const running=start!==null && interactive;
  const read=()=>start===null ? elapsed : Math.min(maxMs,performance.now()-start);
  const reset=()=>{setStart(null);display(0);};
  const toggle=()=>{
    if(running){display(read());setStart(null);}
    else setStart(performance.now()-elapsed);
  };
  useEffect(()=>{
    if(start===null||!interactive) return;
    const id=window.setInterval(()=>{
      const next=Math.min(maxMs,performance.now()-start);
      display(next);
      if(next>=maxMs) setStart(null);
    },100);
    return ()=>window.clearInterval(id);
  },[interactive,maxMs,start]);
  return {elapsed,read,running,reset,toggle};
}
function Countdown({rows,interactive}: Props) {
  const [page,set]=useState(0);
  const ms=Number(rows[page][1])*1000;
  const {elapsed,running,reset,toggle}=useWatch(interactive,ms);
  return <>
    <Switcher name="环节" labels={rows.map(r=>r[0])} selected={page} choose={i=>{reset();set(i);}}/>
    <div className="wc-center"><strong className="wc-kpi">{clock(Math.ceil((ms-elapsed)/1000))}</strong>
      <small>{elapsed>=ms?"时间到":running?"计时中":"时限 "+clock(ms/1000)}</small></div>
    <Meter label="剩余时间" ratio={ms?(ms-elapsed)/ms:0}/>
    <Line><button className="wc-primary" type="button" disabled={elapsed>=ms} onClick={toggle}>{running?"暂停":elapsed?"继续":"开始"}</button>
      <button type="button" onClick={reset}>复位</button></Line>
  </>;
}
function Converter({rows}: Props) {
  const [i,setIndex]=useState(()=>Math.max(0,rows.findIndex(r=>Number(r[1])>0)));
  const [n,set]=useState("100");
  const base=n===""?null:Number(n)*Number(rows[i][1]);
  return <>
    <Summary name="基准量">{base===null || !+rows[i][1]?"—":fmt(base)}</Summary>
    {rows.map(([unit,k],j)=><label key={j} className="wc-line">
      <span className="wc-unit">{unit}</span>
      {Number(k)>0 ? <input type="number" step="any" aria-label={unit}
        value={j===i ? n : base===null||!Number.isFinite(base/Number(k)) ? "" : Number((base/Number(k)).toPrecision(11))}
        onChange={e=>{setIndex(j);set(e.target.value);}}/>:<span className="wc-warn">倍率须大于 0</span>}
    </label>)}
  </>;
}
function Lookup({rows}:Props) {
  const [code,set]=useState("");
  const [seen,record]=useState<string[]>([]);
  const result=rows.find(r=>r[0]===seen[0]);
  return <>
    <form className="wc-line" onSubmit={e=>{e.preventDefault();if(code.trim()){record([code.trim(),...seen]);set("");}}}>
      <input aria-label="编码" placeholder="输入编号" maxLength={60} value={code} onChange={e=>set(e.target.value)}/>
      <button type="submit" disabled={!code.trim()}>查验</button>
    </form>
    <div className="wc-card" role="status">
      {seen.length?<><small>{seen[0]}</small><strong className="wc-number">{result?.[1]??"未找到编号"}</strong>{result?.[2]}</>:<small>待查验</small>}
    </div>
    <Line><b>本次 {seen.length} 条</b>{seen.slice(0,6).map((v,i)=><small key={i}>{v}</small>)}</Line>
    <Line>{rows.slice(0,6).map(([id])=><button key={id} type="button" onClick={()=>set(id)}>{id}</button>)}</Line>
  </>;
}
function Phrases({rows}:Props) {
  const [parts,set]=useState<string[]>([]);
  return <>
    <p className="wc-card">{parts.join("，") || "—"}</p>
    <Line><button type="button" disabled={!parts.length} onClick={()=>set(parts.slice(0,-1))}>撤回</button>
      <button type="button" disabled={!parts.length} onClick={()=>set([])}>清空</button></Line>
    {distinct(rows,0).map(group=><Line key={group}><small>{group}</small>
      {rows.filter(r=>r[0]===group).map(([,part])=><button type="button" key={part} disabled={parts.length>=100} onClick={()=>set([...parts,part])}>{part}</button>)}
    </Line>)}
  </>;
}
function Quiz({rows}:Props) {
  const [page,set]=useState(0);
  const [answer,flip]=useState(false);
  const [known,mark]=useState<number[]>([]);
  const next=known.filter(i=>i!==page);
  const review=indices(rows.length).filter(i=>!known.includes(i));
  const go=(i:number)=>{flip(false);set(i);};
  return <>
    <div className="wc-between"><b>待复习 {review.length} 题</b><Pager page={page} count={rows.length} change={go}/></div>
    <button type="button" className="wc-center" aria-pressed={answer} onClick={()=>flip(!answer)}>
      <small>{answer?"答案":"问题"} · 翻面</small><b>{rows[page][Number(answer)]}</b>
    </button>
    <Line>
      <button type="button" aria-pressed={known.includes(page)} onClick={()=>mark(known.includes(page)?next:next.concat(page))}>已掌握</button>
      <button type="button" disabled={!review.length} onClick={()=>go(review.find(i=>i>page)??review[0])}>复习下一题</button>
    </Line>
  </>;
}
function Stopwatch({rows,interactive}:Props) {
  const watch=useWatch(interactive);
  const [laps,set]=useState<number[]>([]);
  const done=laps.length===rows.length;
  const value=done?laps[laps.length-1]:watch.elapsed;
  return <>
    <div className="wc-between">
      <strong className="wc-kpi">{(value/1000).toFixed(1)} s</strong>
      <Line>
        <button type="button" disabled={done} onClick={watch.toggle}>{watch.running?"暂停":"开始"}</button>
        <button type="button" disabled={!watch.running || done} onClick={()=>{
          set(laps.concat(watch.read()));
          if(laps.length+1===rows.length) watch.toggle();
        }}>分段</button>
        <button type="button" onClick={()=>{watch.reset();set([]);}}>重置</button>
      </Line>
    </div>
    {rows.map(([stage,target],i)=><div key={i} className={"wc-card"+(i===laps.length?" wc-pick":"")}>
      <div className="wc-between"><b>{stage}</b><small>标准 {target}s</small>
        {i<laps.length && <strong className={laps[i]-(laps[i-1]??0)>+target*1000?"wc-warn":""}>{((laps[i]-(laps[i-1]??0))/1000).toFixed(2)}s</strong>}
      </div>
    </div>)}
  </>;
}

export const inputViews = {
  "text-entry": Entry, "quantity-stepper": Quantity, "tuning-slider": Tuning, "star-review": Review,
  "bulletin-roll": Bulletin, "text-diff": Diff, "task-countdown": Countdown, "unit-converter": Converter,
  "code-lookup": Lookup, "phrase-builder": Phrases, "quiz-card": Quiz, "lap-watch": Stopwatch,
};
