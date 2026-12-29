import { ChartContent } from "../canvas/ChartNode";
import { memo, useMemo } from "react";
import { durationStates, dynamicText, type Reading } from "../plant-lines/dynamics";
import { chartStyle, chartTypes, needsState, type Chart, type Stat } from "./runtime";

const fmt=(s:number)=>[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60].map(v=>String(v).padStart(2,"0")).join(":");
const colors=["#40e3b1","#ffbb55","#68b6ff","#b69eff","#78dbea","#c3ccd9","#ff776b"];
type Style=ReturnType<typeof chartStyle>;
const formats=Array.from({length:5},(_,n)=>new Intl.NumberFormat("zh-CN",{maximumFractionDigits:n}));

// Integrate the recorded step function once. A seek needs only a binary search.
function buildHistory({channel}:Reading) {
  const totals=durationStates.map(()=>0);
  const points=channel.points;
  if(points[0]?.[0]!==0)return;
  const history:{at:number;index:number;totals:number[]}[]=[];
  for(let i=0;i<points.length;i++){
    const [at,value]=points[i];
    const index=durationStates.findIndex(state=>state===value);
    if(index<0)return;
    history.push({at,index,totals:totals.slice()});
    if(i+1<points.length)totals[index]+=points[i+1][0]-at;
  }
  return (time:number)=>{
    let a=0,b=history.length;
    while(a+1<b){
      const m=(a+b)>>1;
      if(history[m].at<=time)a=m;else b=m;
    }
    const entry=history[a], result=entry.totals.slice();
    result[entry.index]+=time-entry.at;
    return result;
  };
}

function StateChart({reading,time,gauge,style}:{reading:Reading;time:number;gauge:boolean;style:Style}){
  const format=formats[style.decimals];
  const palette=[style.accent,...colors.slice(1)];
  const track="color-mix(in srgb, var(--pp-fg) 16%, var(--pp-bg))";
  const history=useMemo(()=>buildHistory(reading),[reading]);
  if(!history)return <span>缺少完整的设备状态采样</span>;
  const seconds=history(time);
  const percent=time?seconds[0]*100/time:0;
  let angle=0;
  const segments=seconds.map((s,i)=>{
    const start=angle;angle+=time?s/time*360:0;
    return palette[i]+" "+start+"deg "+angle+"deg";
  });
  return <div className="pp-state">
    <div className="pp-ring" style={{background:time?"conic-gradient("+(gauge?style.accent+" "+percent+"%,"+track+" 0":segments.join(","))+")":track}}>
      <b>{!time?"—":gauge?percent.toFixed(style.decimals)+"%":"状态"}</b>
    </div>
    <div>{gauge?<><div>作业 {format.format(seconds[0])} 秒</div><div>已运行 {format.format(time)} 秒</div></>:
      durationStates.map((state,i)=>seconds[i]>0&&<div key={state}>
        <i style={{background:palette[i]}}/>{dynamicText("state",state)} {format.format(seconds[i])} 秒 · {(seconds[i]*100/time).toFixed(style.decimals)}%
      </div>)}</div>
  </div>;
}

// Numeric readings are steps. State durations increase linearly only while
// the recorded device is in the selected state, including the last interval.
function seriesFor(reading:Reading,stat:Stat,duration:number) {
  const points=reading.channel.points;
  const continuous=reading.channel.kind==="state";
  const values:[number,number][]=[];
  if(continuous) {
    if(points[0]?.[0]!==0)return;
    let total=0;
    for(const [i,[at,state]] of points.entries()){
      if(!durationStates.some(key=>key===state))return;
      values.push([at,total]);
      if(stat===state)total+=(points[i+1]?.[0]??duration)-at;
    }
    values.push([duration,total]);
  } else {
    const start=points[0]?.[1];
    if(typeof start!=="number")return;
    let current=start;
    for(const [at,v] of points){
      if(typeof v!=="number")return;
      current=stat==="peak"?Math.max(current,v):stat==="low"?Math.min(current,v):stat==="change"?v-start:v;
      values.push([at,current]);
    }
  }
  function at(time:number) {
    if(time<values[0][0])return;
    let a=0,b=values.length;
    while(a+1<b){
      const m=(a+b)>>1;
      if(values[m][0]<=time)a=m;else b=m;
    }
    const [start,v]=values[a],next=values[a+1];
    return continuous&&next?v+(next[1]-v)*(time-start)/(next[0]-start):v;
  }
  return {values,continuous,at};
}
type Series=NonNullable<ReturnType<typeof seriesFor>>;

function Plot({series,time,duration,bar,style,title,unit,text}:{
  series:Series; time:number; duration:number; bar:boolean; style:Style; title:string; unit:string; text:string;
}) {
  const format=formats[style.decimals].format;
  const categories=useMemo(()=>Array.from({length:bar?style.bars:7},(_,i)=>
    fmt(bar?(i+1)*duration/style.bars:i*duration/6)),[bar,style.bars,duration]);
  const values:number[]=[],positions:number[]=[];
  if(bar){
    for(let i=0;i<style.bars&&i*duration/style.bars<=time;i++){
      const value=series.at(Math.min(time,(i+1)*duration/style.bars));
      if(value!==undefined)values.push(value);
    }
  } else {
    // Bound SVG size on long runs. The last point always uses the exact cursor value.
    const stride=Math.max(1,Math.ceil(series.values.length/800));
    for(let i=0;i<series.values.length;i+=stride){
      const [at,value]=series.values[i];
      if(at>=time)break;
      positions.push(at/duration);
      values.push(value);
    }
    const now=series.at(time);
    if(now!==undefined){positions.push(time/duration);values.push(now);}
  }
  return <ChartContent nodeId="record" chartType={bar?"bar-chart":"line-chart"}
    props={{categories,values,color:style.accent,title,unit}}
    playback={{positions:bar?undefined:positions,summary:text,lineWidth:style.lineWidth,progress:time/duration,format}}/>;
}

export const ChartView=memo(function ChartView({reading,chart,label,time,duration}:{
  reading:Reading;chart:Chart;label:string;time:number;duration:number;
}){
  const style=chartStyle(chart);
  const ring=needsState(chart.type);
  const series=useMemo(()=>ring?undefined:seriesFor(reading,chart.stat??"raw",duration),[reading,chart.stat,duration,ring]);
  const value=series?.at(time);
  const unit=style.unit||(reading.channel.kind==="state"?"秒":"");
  const text=value===undefined?"—":formats[style.decimals].format(value)+unit;
  const plot=chart.type==="line"||chart.type==="bar";
  const css={"--pp-bg":style.background,"--pp-fg":style.text,"--pp-color":style.accent,
    "--pp-title":style.titleSize+"px","--pp-value":style.valueSize+"px"} as React.CSSProperties;
  if(plot&&series)return <section className="pp-native" data-chart={chart.type} style={css}
    data-title={style.showTitle} data-grid={style.showGrid} data-time={style.showTime}>
    <Plot series={series} time={time} duration={duration} bar={chart.type==="bar"} style={style}
      title={chart.title||label} unit={unit} text={value===undefined?"—":formats[style.decimals].format(value)}/>
  </section>;
  return <section className="pp-trend" data-chart={chart.type} style={css}>
    {style.showTitle&&<div className="pp-chart-heading">
      <b title={label}>{chart.title||label}</b>
      <small>{chartTypes[chart.type]}</small></div>}
    {ring?<StateChart reading={reading} time={time} gauge={chart.type==="utilization"} style={style}/>:
      chart.type==="number"?<output className="pp-number">{text}</output>:
      <span>缺少完整采样</span>}
    {style.showTime&&<div><small>{label}</small>
      <time>{fmt(time)}</time><small>{fmt(duration)}</small></div>}
  </section>;
});
