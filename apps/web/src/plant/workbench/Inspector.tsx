import { Select } from "../../components/Select";
import { useState } from "react";
import { Icon, label } from "../controls";
import { STOP_TIME, limits, stations, type Id, type Settings } from "../line";
import type { Live, Sample } from "../live";
import { isStation, isMetric, metrics, phaseNames, value, type Binding } from "./binding";
import { parameters } from "../study";

type ViewProps={sample:Sample|null;disabled:boolean};

export function Inspect({sample:s,disabled,send,select,id}:ViewProps & {
  send:()=>void; select:()=>void; id:Id;
}) {
  const fields = [
    ["仿真时间","simTime",s && s.simTime+" s"],
    ["累计下板","out",s?.out],
    ["整线在制","inLine",s?.inLine],
    ["贴片节拍","settings.placer",s && s.settings.placer+" s"],
    ["AOI 停检","settings.stop",s && s.settings.stop+" min"],
    [label(id),"states."+id,s && s.states[id]],
    ["工位在制","nativeWip."+id,s?.nativeWip[id]],
  ];
  return <>
    <div className="fh-method"><b>POST</b> /v1/snapshot
      <button className="primary" disabled={disabled} onClick={send}>发送请求</button>
    </div>
    <div className="fh-fields">
      {fields.map(([name,key,v])=><div key={key}><span>{name}</span><code>{key}</code><strong>{v??"—"}</strong></div>)}
    </div>
    <button className="wide" onClick={select} disabled={disabled}><Icon name="link" size={15}/>绑定模型部件<Icon name="right" size={15}/></button>
  </>;
}

export function Bind({sample,disabled,id,current,save}:ViewProps & {id:Id;current?:Binding;save:(next?:Binding)=>void}) {
  const [status,setStatus]=useState<Binding["status"]>(current?.status??id);
  const [metric,setMetric]=useState<Binding["metric"]>(current?.metric??"");
  const next={status,metric};
  const changed=!current || current.status!==status || current.metric!==metric;
  return <>
    <div className="fh-destination"><Icon name="twin"/><strong>{label(id)}</strong><span>{current?"已绑定":"未绑定"}</span></div>
    <label>状态字段<Select aria-label="状态字段" value={status} onValueChange={v=>{
      if (v==="" || isStation(v)) setStatus(v);
    }}><option value="">不绑定指示灯</option>
      {stations.map(s=><option value={s.id} key={s.id}>states.{s.id} · {s.label}</option>)}
    </Select></label>
    {status && <div className="fh-phases">
      {Object.entries(phaseNames).map(([key,text])=><span key={key} data-phase={key}
        data-current={sample?.states[status]===key}><i/>{text}</span>)}
    </div>}
    <label>数字标签<Select aria-label="数字标签" value={metric} onValueChange={v=>{
      if (v==="" || isMetric(v)) setMetric(v);
    }}><option value="">不显示数字</option>
      {Object.entries(metrics).map(([key,text])=><option value={key} key={key}>{key==="wip"?"nativeWip."+id:key} · {text}</option>)}
    </Select></label>
    <div className="fh-preview"><span>当前值</span>
      <b>{status && sample?phaseNames[sample.states[status]]:""} {metric && sample?metrics[metric]+" "+value(sample,id,metric):""}{!sample?"—":""}</b>
    </div>
    <div className="fh-line">
      {current && <button disabled={disabled} onClick={()=>save()}>解除绑定</button>}
      <button className="primary grow" disabled={disabled || !changed || (!status && !metric)} onClick={()=>save(next)}>保存绑定</button>
    </div>
  </>;
}

export function Write({live}:{live:Live}) {
  const s=live.sample;
  const [values,setValues]=useState<Partial<Record<keyof Settings,string>>>({});
  if (!s) return <p>连接后可读取当前参数并下发新批次。</p>;
  const draft={...s.settings};
  const valid=parameters.every(([key])=>{
    const text=values[key]??String(s.settings[key]);
    const [min,max]=limits[key];
    const n=Number(text);
    if (!text.trim() || !Number.isInteger(n) || n<min || n>max) return false;
    draft[key]=n;
    return true;
  });
  return <>
    <div className="fh-method"><b>POST</b> /v1/command <small>apply</small></div>
    <div className="fh-recipe">{parameters.map(([key,text,unit])=>
      <label key={key}>{key==="stop"?"AOI 停检":text}<span>{unit}</span>
        <input aria-label={key==="stop"?"AOI 停检":text} type="number" step="1" min={limits[key][0]} max={limits[key][1]}
          value={values[key]??s.settings[key]} onChange={e=>setValues({...values,[key]:e.target.value})}/>
      </label>)}</div>
    {valid?<pre>{JSON.stringify({action:"apply",settings:draft},null,2)}</pre>:
      <p role="alert">请输入范围内的整数。{parameters.map(([key,text])=>text+" "+limits[key].join("–")).join("，")}。</p>}
    <p>{valid && draft.stop>0
      ? <>新批次第 {STOP_TIME/60} 分钟停检，<code>StopSeconds = {draft.stop*60}</code></>
      : "应用参数后将从空线启动一个新批次。"}</p>
    <button className="wide primary" disabled={!valid || live.disabled} onClick={()=>void live.send("apply",{settings:draft})}>
      应用并重跑<Icon name="right" size={15}/></button>
  </>;
}
