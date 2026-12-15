import { useState } from "react";
import type { CameraView, useWindowVideo } from "./video";
import "./video.css";

type Stream = ReturnType<typeof useWindowVideo>;
const names={model:"3D",window:"Plant 画面",split:"同屏"} as const;
const prompts={
  idle:"视频未打开",waiting:"等待 Plant 实时数据",starting:"正在启动本机推流",connecting:"正在连接 Plant 画面",
  live:"视频已连接",offline:"视频未连接",failed:"本机推流启动失败",
  mismatch:"视频与当前 Plant 实例不匹配",unsupported:"请从本机实时入口打开",minimized:"Plant 窗口已最小化",
};
export function VideoViews({mode,choose}:{mode:CameraView;choose:(next:CameraView)=>void}) {
  return <div className="smt-views" role="group" aria-label="展示方式">
    {(Object.keys(names) as CameraView[]).map(id=>
      <button key={id} type="button" aria-pressed={mode===id} onClick={()=>choose(id)}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round">
          {id==="model"?<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm0 10L3 7m9 5 9-5M12 12v10"/>:
            id==="window"?<><rect x="2" y="5" width="20" height="14" rx="2"/><path d="m10 9 5 3-5 3Z" fill="currentColor"/></>:
            <><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M12 4v16"/></>}
        </svg>{names[id]}
      </button>)}
  </div>;
}
export function WindowVideo({stream,pid,split,expand}:{stream:Stream;pid?:number;split:boolean;expand:()=>void}) {
  const {feed,ref}=stream;
  const live=feed.phase==="live";
  const [workshop,setWorkshop]=useState(false);
  const [x,y,w,h]=feed.viewport ?? [0,0,1600,900];
  const canCrop=!!feed.viewport && w>0 && h>0 && x>=0 && y>=0 && x+w<=1600 && y+h<=900;
  const crop=(split || workshop) && canCrop;
  return <section className="smt-feed" data-video={feed.phase} aria-label="Plant Simulation 窗口">
    <div className="smt-video-inner">
      <div className="smt-feed-fit" style={crop?{aspectRatio:w+"/"+h,width:"min(100%, "+(100*w/h)+"cqh)"}:undefined}>
        <video ref={ref} autoPlay playsInline muted disablePictureInPicture onDoubleClick={expand}
          style={crop ? {width:160000/w+"%",height:90000/h+"%",left:-100*x/w+"%",top:-100*y/h+"%"}:undefined}
          title="双击切换 Plant 画面和同屏" aria-label="Plant 仿真画面"/>
      </div>
      {!live && <div className="smt-video-help" role="status">
        <strong>{prompts[feed.phase]}</strong>
          {feed.phase==="minimized" ? <span>请恢复 Plant 窗口</span> :
          feed.phase==="unsupported" ? <a href="http://127.0.0.1:5173/?plant=live&view=split#/plant-demo">打开本机同屏页</a> :
          feed.phase==="waiting" ? <span>连接到演示实例后会自动显示画面</span> :
          feed.phase==="starting" ? <span>正在连接当前演示窗口，仅传输无声视频</span> :
          feed.phase==="connecting" ? <span>正在核对窗口和视频帧</span> :
          feed.phase==="failed" ? <span>请检查 Plant 演示窗口和本机视频服务</span> :
          feed.phase==="mismatch" ? <span>已阻止显示其他实例的画面</span> :
          <span>本机视频恢复后会自动重连</span>}
          {stream.automatic && ["failed","offline","minimized","mismatch"].includes(feed.phase) &&
            <button type="button" onClick={stream.retry}>重新连接</button>}
      </div>}
    </div>
    <div className="smt-feed-note">
      <span><i/>{live?"Plant Simulation":prompts[feed.phase]}{pid && live?" · PID "+pid:""}</span>
      {!split && canCrop && live &&
        <button type="button" onClick={()=>setWorkshop(v=>!v)}>{workshop?"显示完整窗口":"仅看车间"}</button>}
      {live && <span title="浏览器接收视频的平均抖动缓冲时间，不含采集、编码和其他传输耗时">
        {feed.fps!==undefined ? feed.fps+" fps" : "WebRTC"}
        {feed.buffer!==undefined?" · 缓冲 "+feed.buffer+" ms":""}
      </span>}
    </div>
  </section>;
}
