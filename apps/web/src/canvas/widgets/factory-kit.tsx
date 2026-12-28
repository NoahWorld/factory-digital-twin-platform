import {useState, type ReactNode} from "react";
import type {WidgetViewProps} from "./view-types";
import "./factory.css";

export type Props = WidgetViewProps;
export const tone = (i:number) => ["var(--w-accent)","#35c6a1","#ffc060","#a593ff","#ff8587","#64c7da"][i%6];
export const warn = "#ffab60";
export const ok = "#35c6a1";
const formatter = new Intl.NumberFormat("zh-CN",{maximumFractionDigits:2});
export function fmt(n:number|null) {
  if(n===null || !Number.isFinite(n)) return "—";
  if(n && (Math.abs(n)<0.005 || Math.abs(n)>=1e9)) return n.toExponential(2);
  return formatter.format(n);
}
export const sign = (n:number) => (n>0 ? "+":"")+fmt(n);
export const pct = (n:number) => fmt(100*n)+"%";
export const width = (value:number) => Math.min(100,Math.max(0,value*100))+"%";

export function Box({label,value,note,children,tools}:{
  label:string;value:ReactNode;note?:ReactNode;children:ReactNode;tools?:ReactNode
}) {
  return <div className="fw-box">
    <div className="fw-main"><div><small>{label}</small><strong>{value}</strong></div>{tools}</div>
    <div className="fw-body">{children}</div>
    {note!=null && <div className="fw-note">{note}</div>}
  </div>;
}
export function Mode({labels,active,change}:{labels:string[];active:number;change:(i:number)=>void}) {
  return <div className="fw-mode">{labels.map((s,i)=><button key={i} type="button" aria-pressed={i===active} onClick={()=>change(i)}>{s}</button>)}</div>;
}
export function useRow(rows:string[][]) {
  const [index,setIndex]=useState(0);
  return {row:rows[index]??rows[0],tabs:<Mode labels={rows.map(r=>r[0])} active={index} change={setIndex}/>};
}
export function Bar({value,color="var(--w-accent)"}:{value:number;color?:string}) {
  return <span className="fw-bar"><i style={{width:width(value),background:color}}/></span>;
}
export function Strip({items}:{items:{name:string;value:number;color:string}[]}) {
  const total=items.reduce((sum,item)=>sum+item.value,0);
  return <div className="fw-strip">{items.map(({name,value,color},i)=>
    <i key={i} style={{background:color,flexGrow:total ? value/total : 0}} title={name+" · "+fmt(value)} />)}</div>;
}
export function Grid({head,lines}:{head:string[];lines:ReactNode[][]}) {
  return <table className="fw-table"><thead><tr>{head.map(s=><th key={s}>{s}</th>)}</tr></thead>
    <tbody>{lines.map((line,i)=><tr key={i}>{line.map((s,j)=>
      <td key={j} title={typeof s==="string"?s:undefined}>{s}</td>)}</tr>)}</tbody></table>;
}
export function Tag({color,children}:{color:string;children:ReactNode}) {
  return <b className="fw-tag" style={{color}}>{children}</b>;
}
export function tiles(n:number,limit:number) {
  return Array.from({length:Math.min(n,limit)},(_,i)=>i);
}
