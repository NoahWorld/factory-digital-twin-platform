import { useState } from "react";
import { chartRanges, type PlantChartStyle } from "../../../../shared/plant-chart";
import { Select } from "../components/Select";
import type { Reading } from "../plant-lines/dynamics";
import { chartStyle, needsState, numericStats, stateStats, type Chart, type Stat } from "./runtime";
import { metricLabel } from "./Playback";

export function ChartBinding({chart,choices,change}:{
  chart:Chart; choices:Reading[]; change:(chart:Chart)=>void;
}){
  const [query,setQuery]=useState("");
  const [page,setPage]=useState(0);
  const selected=choices.find(r=>r.device.id===chart.metricId&&r.channel.kind===chart.metricKind);
  const term=query.toLowerCase().trim();
  const filtered=term?choices.filter(r=>(metricLabel(r)+" "+r.device.id).toLowerCase().includes(term)):choices;
  const pages=Math.ceil(filtered.length/100);
  const current=Math.max(0,Math.min(page,pages-1));
  const options=filtered.slice(current*100,(current+1)*100);
  if(selected&&!options.includes(selected))options.unshift(selected);
  const ring=needsState(chart.type);
  const stats=chart.metricKind==="state"?stateStats:numericStats;
  function bind(next:Chart) {
    const automatic=selected&&chart.title===metricLabel(selected,chart.stat).slice(0,64);
    change(automatic?{...next,title:""}:next);
  }
  function choose(id:string) {
    const r=choices.find(item=>item.id===id);
    if(!r)return;
    const stat=r.channel.kind==="state"&&!ring
      ? chart.metricKind==="state"?chart.stat:"working"
      : chart.metricKind==="state"?undefined:chart.stat;
    bind({...chart,metricId:r.device.id,metricKind:r.channel.kind,stat});
    setQuery("");
    setPage(0);
  }
  return <>
    <label>图表标题<input value={chart.title} maxLength={64} placeholder="默认使用设备与指标名称"
      onChange={e=>change({...chart,title:e.target.value})}/></label>
    <label>设备与指标
      <input type="search" aria-label="搜索设备与指标" placeholder="搜索设备名称、ID 或指标" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
      <Select aria-label="设备与指标" value={selected?.id??""} onValueChange={choose}>
        {options.map(r=><option key={r.id} value={r.id}>{metricLabel(r)}</option>)}
      </Select>
    </label>
    {!filtered.length?<small>未找到匹配项，当前绑定保持不变。</small>:
      pages>1?<div className="pp-style-head">
        <button type="button" disabled={!current} onClick={()=>setPage(current-1)}>上一页</button>
        <small>共 {filtered.length} 项 · {current+1} / {pages}</small>
        <button type="button" disabled={current+1===pages} onClick={()=>setPage(current+1)}>下一页</button>
      </div>:null}
    {!ring&&chart.metricKind!=="state"&&choices.some(r=>r.channel.kind==="state")&&
      <small>选择「设备状态」可统计作业、阻塞、空闲等时长。</small>}
    {ring?<small>按播放进度累计各状态时长。利用率为作业时间占已播放时间的比例。</small>:
      <label>统计方式<Select aria-label="统计方式" value={chart.stat??"raw"}
        onValueChange={v=>bind({...chart,stat:v as Stat})}>
        {Object.entries(stats).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </Select></label>}
  </>;
}

export function ChartSettings({chart,change,reset,local=false,disabled=false}:{
  chart:Chart; change:(style:PlantChartStyle)=>void;reset:()=>void;local?:boolean;disabled?:boolean;
}){
  const style=chartStyle(chart);
  const ring=needsState(chart.type);
  const plot=chart.type==="bar"||chart.type==="line";
  const update=(partial:Partial<PlantChartStyle>)=>change({...style,...partial});
  function range(key:keyof typeof chartRanges,label:string){
    const [min,max]=chartRanges[key];
    return <label className="pp-slider"><span>{label}</span>
      <input type="range" min={min} max={max} aria-label={label} value={style[key]} onChange={e=>update({[key]:+e.target.value})}/>
      <output>{style[key]}</output></label>;
  }
  function color(key:"accent"|"text"|"background",label:string) {
    return <label>{label}<input type="color" aria-label={label} value={style[key]} onChange={e=>update({[key]:e.target.value})}/></label>;
  }
  function toggle(key:"showTitle"|"showTime"|"showGrid",label:string) {
    return <label><input type="checkbox" checked={style[key]} onChange={e=>update({[key]:e.target.checked})}/>{label}</label>;
  }
  return <fieldset className="pp-style" disabled={disabled}>
    <div className="pp-style-head"><strong>图表样式</strong>
      <button type="button" onClick={reset}>{local?"恢复面板样式":"恢复默认"}</button>
    </div>
    <div className="pp-colors">{color("accent",ring?"作业色":"主题色")}{color("text","文字色")}{color("background","背景色")}</div>
    {style.showTitle&&range("titleSize","标题字号")}
    {range("valueSize","数值字号")}
    {chart.type==="line"&&range("lineWidth","线条粗细")}
    {chart.type==="bar"&&range("bars","分段数量")}
    {range("decimals","最多小数位")}
    {!ring&&<label>显示单位<input type="text" maxLength={12} value={style.unit}
      placeholder={chart.metricKind==="state"?"秒":"如 件、瓶、台"} onChange={e=>update({unit:e.target.value})}/></label>}
    <div className="pp-toggles">{toggle("showTitle","标题")}{toggle("showTime","时间")}{plot&&toggle("showGrid","网格")}</div>
    <small>{local?"仅影响当前画布中的这张图表。":"加入 2D 看板后，可单独调整每张图表的样式。"}</small>
  </fieldset>;
}
