import { useEffect, useState, type ReactNode } from "react";

const decimal = new Intl.NumberFormat("zh-CN",{maximumFractionDigits: 4});
export const fmt = (n: number) => {
  if (!Number.isFinite(n)) return "超出范围";
  return n !== 0 && Math.abs(n) < .0001 ? n.toExponential(3) : decimal.format(n);
};
export const total = (numbers: number[]) => numbers.reduce((sum,n)=>sum+n,0);
export const distinct = (rows: string[][], col: number) => [...new Set(rows.map(r=>r[col]))];
export const flip = <T,>(a: T[], x: T) => a.includes(x) ? a.filter(y=>y!==x) : [...a,x];
export const replaceAt = <T,>(a: T[], i: number, x: T) => a.map((v,j)=>i===j ? x : v);
export const indices = (size: number) => Array.from({length: size}, (_,i)=>i);
export const pad = (x: number) => String(x).padStart(2,"0");

export function Line({children, name}: {children: ReactNode; name?: string}) {
  return <div className="wc-line" role={name?"group":undefined} aria-label={name}>{children}</div>;
}
export function Summary({name,children}: {name: string; children: ReactNode}) {
  return <div className="wc-summary"><span>{name}</span><strong>{children}</strong></div>;
}
export function Switcher({name, labels, selected, choose}: {
  name: string; labels: string[]; selected: number; choose: (n: number)=>void;
}) {
  return <Line name={name}>{labels.map((label,i)=>
    <button key={i} type="button" aria-pressed={i===selected} onClick={()=>choose(i)}>{label}</button>)}</Line>;
}
export function Pager({page, count, change}: {page:number; count:number; change:(n:number)=>void}) {
  return <Line name="翻页">
    <button type="button" aria-label="上一页" disabled={!page} onClick={()=>change(page-1)}>‹</button>
    <span>{page+1} / {count}</span>
    <button type="button" aria-label="下一页" disabled={page+1>=count} onClick={()=>change(page+1)}>›</button>
  </Line>;
}
export function Meter({ratio, label}: {ratio: number; label: string}) {
  const value = Math.min(100,Math.max(0,Math.round(100*ratio)));
  return <div className="wc-meter" aria-label={label} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
    <span style={{width:value+"%"}}/>
  </div>;
}
export function useSlides(count: number, interactive: boolean, seconds: (page:number)=>number) {
  const [page,select] = useState(0);
  const [pause,setPause] = useState<boolean | null>(null);
  const [reduced,setReduced] = useState(false);
  useEffect(()=>{
    if (!interactive || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = ()=>setReduced(media.matches);
    update();
    media.addEventListener("change",update);
    return ()=>media.removeEventListener("change",update);
  },[interactive]);
  const paused = !interactive || (pause ?? reduced);
  const ms = Math.min(2_000_000_000, Math.max(1000, seconds(page) * 1000));
  useEffect(()=>{
    if (paused || count<2) return;
    const id = window.setTimeout(()=>select(prev=>(prev+1)%count),ms);
    return ()=>window.clearTimeout(id);
  },[count,page,paused,ms]);
  const controls = <Line>
    <button type="button" onClick={()=>setPause(!paused)}>{paused?"播放":"暂停"}</button>
    <Pager page={page} count={count} change={n=>{select(n); setPause(true);}} />
  </Line>;
  return {page, paused, controls};
}
