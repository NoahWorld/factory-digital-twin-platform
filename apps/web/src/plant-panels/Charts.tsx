import { memo, useMemo } from "react";
import { durationStates, dynamicText, valueAt, type Reading } from "../plant-lines/dynamics";
import { chartTypes, needsState, type Chart } from "./runtime";

const fmt=(s:number)=>[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60].map(v=>String(v).padStart(2,"0")).join(":");
const colors=["#40e3b1","#ffbb55","#68b6ff","#b69eff","#78dbea","#c3ccd9","#ff776b"];
const format=new Intl.NumberFormat("zh-CN",{maximumFractionDigits:2});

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

function StateChart({reading,time,gauge}:{reading:Reading;time:number;gauge:boolean}){
  const history=useMemo(()=>buildHistory(reading),[reading]);
  if(!history)return <span>缺少完整的设备状态采样</span>;
  const seconds=history(time);
  const percent=time?seconds[0]*100/time:0;
  let angle=0;
  const segments=seconds.map((s,i)=>{
    const start=angle;angle+=time?s/time*360:0;
    return colors[i]+" "+start+"deg "+angle+"deg";
  });
  return <div className="pp-state">
    <div className="pp-ring" style={{background:time?"conic-gradient("+(gauge?colors[0]+" "+percent+"%,#294560 0":segments.join(","))+")":"#294560"}}>
      <b>{!time?"—":gauge?percent.toFixed(1)+"%":"状态"}</b>
    </div>
    <div>{gauge?<><div>作业 {format.format(seconds[0])} 秒</div><div>已运行 {format.format(time)} 秒</div></>:
      durationStates.map((state,i)=>seconds[i]>0&&<div key={state}>
        <i style={{background:colors[i]}}/>{dynamicText("state",state)} {format.format(seconds[i])} 秒 · {(seconds[i]*100/time).toFixed(1)}%
      </div>)}</div>
  </div>;
}

function Plot({reading,time,duration,bar}:{reading:Reading;time:number;duration:number;bar:boolean}) {
  const {channel,step}=reading;
  const chart=useMemo(()=>{
    const points=channel.points;
    let min=0,max=1;
    for(const [,v] of points){min=Math.min(min,Number(v));max=Math.max(max,Number(v));}
    const y=(v:unknown)=>138-136*(Number(v)-min)/(max-min);
    let path="";
    if(!bar)for(const [at,v] of points)path+=(path?"H":"M")+at/duration*500+(path?"V":" ")+y(v);
    return {min,max,path:path+"H500",y};
  },[channel,duration,bar]);
  const x=time/duration*500;
  return <div className="pp-plot">
    <small>{format.format(chart.max)}</small><small>{format.format(chart.min)}</small>
    <svg viewBox="0 0 500 140" preserveAspectRatio="none" style={{clipPath:bar?undefined:"inset(0 "+(100-x/5)+"% 0 0)"}}>
      {bar?Array.from({length:12},(_,i)=>{
        if(i*duration/12>time)return null;
        const at=Math.min(time,(i+1)*duration/12);
        const value=valueAt(channel,at,step);
        if(typeof value!=="number")return null;
        const top=chart.y(value),zero=chart.y(0);
        return <rect key={i} x={i*500/12+5} width="31" rx="2" y={Math.min(top,zero)} height={Math.abs(top-zero)} fill="currentColor">
          <title>{fmt(at)} · {format.format(value)}</title>
        </rect>;
      }):<path d={chart.path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/>}
    </svg>
    {!bar&&<i style={{left:x/5+"%"}}/>}
  </div>;
}

export const ChartView=memo(function ChartView({reading,chart,label,time,duration}:{
  reading:Reading;chart:Chart;label:string;time:number;duration:number;
}){
  const value=valueAt(reading.channel,time,reading.step);
  const text=typeof value==="number"?format.format(value):"—";
  const state=needsState(chart.type);
  return <section className="pp-trend" data-chart={chart.type}>
    <div><b title={label}>{chart.title||label}</b>
      {state||chart.type==="number"?<small>{chartTypes[chart.type]}</small>:<output>{text}</output>}</div>
    {state?<StateChart reading={reading} time={time} gauge={chart.type==="utilization"}/>:
      chart.type==="number"?<output className="pp-number">{text}</output>:
      <Plot reading={reading} time={time} duration={duration} bar={chart.type==="bar"}/>}
    <div><small>{chart.type==="bar"?"12 段末值":state||chart.type==="number"?label:"00:00:00"}</small>
      <time>{fmt(time)}</time><small>{fmt(duration)}</small></div>
  </section>;
});
