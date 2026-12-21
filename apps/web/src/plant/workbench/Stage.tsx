import { Select } from "../../components/Select";
import { useEffect, useRef, useState } from "react";
import { clock, Icon, label, pad } from "../controls";
import { stations, STOP_TIME, type Id } from "../line";
import { mountLine, type Playback } from "../viewport";
import type { Live, Sample } from "../live";
import { useWindowVideo, type CameraView } from "../video";
import { WindowVideo, VideoViews } from "../WindowVideo";
import { metrics, phaseNames, value, type Bindings } from "./binding";

type Props={player:Playback;current:Sample|null;live:Live;selected:Id;pick:(id:Id)=>void;
  bindings:Bindings;real:boolean;connected:boolean;frozen:boolean;reduced:boolean};

function Transport({live}:{live:Live}) {
  const {sample:s,send,disabled}=live;
  const active=s?.state==="running", paused=s?.state==="paused";
  const ended=s?.state==="completed" || s?.state==="stopped";
  const stop=s?.settings.stop??0;
  return <div className="fh-controls">
    <button className="primary" disabled={disabled || ended} onClick={()=>void send(active?"pause":paused?"resume":"start")}>
      <Icon name={active?"pause":"play"} size={14}/>{active?"暂停":paused?"继续":"启动"}
    </button>
    <button disabled={disabled || !(active || paused)} onClick={()=>void send("stop")}>停止</button>
    <button disabled={disabled} onClick={()=>void send("reset")}>复位</button>
    <Select aria-label="仿真倍速" disabled={disabled || ended} value={s?.speed??1}
      onValueChange={v=>void send("speed",{speed:Number(v)})}>
      {[1,3,10,30,120,600].map(v=><option key={v} value={v}>{v}×</option>)}
    </Select>
    <span className="grow"/>
    {([["停检前",STOP_TIME-10],["查看积压",STOP_TIME+Math.min(120,stop*30)],["恢复后",STOP_TIME+stop*60+30]] as const)
      .map(([name,target])=><button key={name} disabled={disabled || !s?.canSeek || !stop}
        title={!stop?"请先下发 AOI 停检时长":"定位到 "+clock(target)}
        onClick={()=>void send("seek",{target})}>{name}</button>)}
    <button disabled={disabled || ended} onClick={()=>void send("finish")}>跑完本班</button>
  </div>;
}

export function Stage({player,current:s,selected,pick,live,bindings,real,connected,frozen,reduced}:Props) {
  const host=useRef<HTMLDivElement>(null), pin=useRef<HTMLDivElement>(null);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState("");
  const [inside,setInside]=useState(false);
  const [closeUp,setCloseUp]=useState(false);
  const [camera,changeCamera]=useState<CameraView>("model");
  const show=real && connected && !live.error;
  const mode=show?camera:"model";
  const stream=useWindowVideo(show && mode!=="model" && ready,show,s?.session,s?.pid);
  useEffect(()=>{
    player.videoOnly=mode==="window";
    player.focus=closeUp?selected:null;
    player.open=inside;
  },[mode,closeUp,inside,selected,player]);
  useEffect(()=>{
    try {
      return mountLine(host.current!,pin.current!,player,reduced,{
        ready:()=>setReady(true),fail:setError,pick,manual:()=>{},progress:()=>{},
      });
    } catch(e) {
      console.error("workbench.scene",e);
      setError("三维视图无法启动，请确认已启用 WebGL 2。");
    }
  },[pick,player,reduced]);
  const mapping=bindings[selected];
  const state=s && mapping?.status?s.states[mapping.status]:undefined;
  const metric=mapping?.metric;
  return <section className="fh-stage">
    <div className="fh-scene-bar">
      <strong>SMT 智能产线</strong>
      <small>SMT-01</small>
      {show && <VideoViews mode={mode} choose={changeCamera}/>}
      {mode!=="window" && <div className="fh-tools">
        <button onClick={()=>setInside(!inside)} aria-pressed={inside} title="内部结构"><Icon name="layers" size={16}/></button>
        <button onClick={()=>setCloseUp(!closeUp)} aria-pressed={closeUp} title="设备特写"><Icon name="zoom" size={16}/></button>
        <button onClick={()=>{setCloseUp(false);player.reset++;}} title="全线视角"><Icon name="reset" size={16}/></button>
      </div>}
    </div>
    <div className="fh-displays" data-mode={mode}>
      <div className="fh-scene" hidden={mode==="window"}>
        <div ref={host} className="fh-host"/>
        <div className="fh-anchor" ref={pin} hidden={!ready}>
          <div className="fh-tag" data-phase={state}>
            <strong>{label(selected)}</strong>
            {state && <span><i/>{phaseNames[state]}</span>}
            {s && metric && <span>{metrics[metric]} <b>{value(s,selected,metric)}</b></span>}
          </div>
        </div>
        {(!ready || error) && <div className="fh-loading" role="status">{error||"正在载入 SMT 产线…"}</div>}
        {frozen && <div className="fh-frozen">已冻结 · 最后确认于 {s && clock(s.simTime)}</div>}
      </div>
      {mode!=="model" && <WindowVideo stream={stream} pid={s?.pid} split={mode==="split"}
        expand={()=>changeCamera(mode==="split"?"window":"split")}/>}
    </div>
    <div className="fh-stations" role="group" aria-label="选择三维工位">
      {stations.map(({id,label},i)=><button key={id} data-station={id} aria-pressed={id===selected}
        onClick={()=>{if (mode==="window") changeCamera("split");pick(id);}}>
        <span><small>{pad(i+1)}</small>{label}</span>
        <span data-phase={s?.states[id]}><i/>{s?phaseNames[s.states[id]]:"待连接"}
          {id==="buffer" && s && " "+s.nativeWip.buffer+"/"+s.settings.capacity}</span>
        {bindings[id] && <Icon name="link" size={12}/>}
      </button>)}
    </div>
    <Transport live={live}/>
  </section>;
}
