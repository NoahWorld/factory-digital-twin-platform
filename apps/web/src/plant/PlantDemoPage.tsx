import { Select } from "../components/Select";
import { useCallback, useEffect, useRef, useState } from "react";
import { mountLine, type Playback } from "./viewport";
import { importRecording } from "./recording";
import { emptyLine, usePlantLive, type Sample } from "./live";
import { LiveBar, LiveCompare, LiveRecipe, LiveStatus, LiveTrace } from "./LiveControls";
import { nextMotion } from "./motion";
import { useWindowVideo, type CameraView } from "./video";
import { VideoViews, WindowVideo } from "./WindowVideo";
import { atTime, phases, sameSettings, SHIFT, simulate, stations, STOP_TIME, TRANSFER, traceBoard, traceStation, type Id, type Settings } from "./line";
import { BoardTrace, clock, Compare, Detail, fmt, Icon, identify, initialRun, label, pad, Parameters } from "./controls";
import "./demo.css";

const menus = {twin:"数字孪生", sim:"仿真推演", compare:"方案对比"} as const;
type Menu = keyof typeof menus;
const opening = 1208;

export default function PlantDemoPage() {
  const host=useRef<HTMLDivElement>(null);
  const pin=useRef<HTMLDivElement>(null);
  const [reduced] = useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [online,setOnline]=useState(()=>new URLSearchParams(location.search).get("plant")==="live");
  const [camera,setCamera]=useState<CameraView>(()=>online && new URLSearchParams(location.search).get("view")==="split"?"split":"model");
  const [draft,setDraft]=useState(initialRun.settings);
  const liveId=useRef("");
  const [player]=useState<Playback>(()=>({
    live:online, run:online?emptyLine:initialRun, t:online?0:opening, playing:!online && !reduced, rate:1, focus:null, open:false, reset:0, spin:false, hidden:false, trace:null,
  }));
  const [view,setView]=useState({...player});
  const [menu,setMenu]=useState<Menu>("twin");
  const [error,setError]=useState("");
  const [ready,setReady]=useState(false);
  const [full,setFull]=useState(false);
  const [notice,setNotice]=useState("");
  const [recordings,setRecordings]=useState<Playback["run"][] | null>(null);
  const [reading,setReading]=useState(false);
  const source=useRef<HTMLDetailsElement>(null);
  const picker=useRef<HTMLInputElement>(null);
  const previousLocal=useRef(initialRun);
  const update=useCallback((change: Partial<Playback>)=>{
    Object.assign(player,change);
    setView({...player});
  },[player]);
  const display=useCallback((sample:Sample,run:Playback["run"],continuous:boolean,seeking:boolean)=>{
    if (!player.live) return;
    const changed=sample.runId!==liveId.current;
    if (changed) {
      liveId.current=sample.runId;
      if (!seeking) setDraft(sample.settings);
    }
    const cancel=changed && player.trace ? {trace:null,open:player.trace.priorOpen,rate:player.trace.priorRate} : {};
    const motion=continuous && !changed && !reduced ? nextMotion(player.motion,player.t,
      sample.simTime,sample.speed,sample.capturedAt,performance.now()+performance.timeOrigin,sample.motionBufferMs) : undefined;
    update({...cancel,run,t:sample.simTime,playing:false,motion});
  },[player,reduced,update]);
  const live=usePlantLive(online,display);
  const showVideo=online && menu!=="compare" && (camera==="window" || camera==="split" && (ready || !!error));
  const stream=useWindowVideo(showVideo,!live.error,live.sample?.session,live.sample?.pid);
  const chooseCamera=(next:CameraView)=>{
    if (next!=="model" && ["failed","offline","mismatch","minimized"].includes(stream.feed.phase)) stream.retry();
    setCamera(next);
    player.videoOnly=next==="window";
  };
  useEffect(()=>{ if (live.error) player.motion=undefined; },[live.error,player]);
  const navigate=useCallback((next: Menu)=>{
    setMenu(next);
    const resetTrace=player.trace?{rate:player.trace.priorRate, open:player.trace.priorOpen, trace:null}:{};
    update({...resetTrace,hidden: next==="compare",focus:null,spin:false,reset:player.reset+1});
  },[player,update]);
  const inspect=useCallback((id: Id)=>{
    if (player.live && player.run===emptyLine) return;
    if (player.trace) {
      if (player.live) return;
      update({t:player.run.start[id][player.trace.serial]+TRANSFER,playing:false});
      return;
    }
    setMenu("twin");
    update({focus:player.focus===id?null:id,spin:false,hidden:false});
  },[player,update]);
  const toggle=useCallback(()=>update({playing:!player.playing, t:player.t>=(player.trace?.end??SHIFT)?(player.trace?.start??0):player.t}),[player,update]);
  useEffect(()=>{
    let dispose: (()=>void)|undefined;
    try {
      dispose=mountLine(host.current!,pin.current!,player,reduced,{
        ready:()=>setReady(true), fail:setError, pick:inspect,
        progress:()=>setView({...player}), manual:()=>{ if (player.spin) update({spin:false}); },
      });
    } catch(reason) {
      console.error("plant.demo.viewport", reason);
      setError("无法启动三维视图，请确认浏览器已启用 WebGL 2。");
    }
    const onFull=()=>setFull(Boolean(document.fullscreenElement));
    const keyboard=(e: KeyboardEvent)=>{
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key==="Escape" && source.current?.open) {source.current.open=false;return;}
      if (e.key==="Escape" && !document.fullscreenElement) navigate("twin");
      if (e.code==="Space" && e.target===document.body && !player.hidden && !player.live) {
        e.preventDefault();
        toggle();
      }
    };
    const previous=document.title;
    document.title="SMT 智能产线 · 数字孪生与仿真推演";
    document.addEventListener("fullscreenchange",onFull);
    window.addEventListener("keydown",keyboard);
    return ()=>{
      document.title=previous;
      document.removeEventListener("fullscreenchange",onFull);
      window.removeEventListener("keydown",keyboard);
      dispose?.();
    };
  },[inspect,navigate,player,reduced,toggle,update]);
  const choose=(settings: Settings)=>{
    const run=recordings ? recordings.find(r=>sameSettings(r.settings,settings)) : simulate(settings);
    if (!run) return;
    const jump=settings.stop>0 && (settings.stop!==player.run.settings.stop || player.t<STOP_TIME || player.t>=run.stopEnd);
    update({run,t:jump?STOP_TIME+Math.min(120,settings.stop*30):player.t,spin:false});
  };
  const replay=(settings: Settings)=>{
    choose(settings);
    update({playing:true,t:player.t>=SHIFT?opening:player.t});
  };
  const {t,run,open,playing,rate,trace}=view;
  const changeSource=(next: Playback["run"][] | null, connect=false)=>{
    if (!player.run.recording && !player.live) previousLocal.current=player.run;
    if (source.current) source.current.open=false;
    liveId.current="";
    chooseCamera("model");
    setOnline(connect);
    setRecordings(next);
    setNotice("");
    navigate("twin");
    update({live:connect,motion:undefined,run:connect?emptyLine:next?.[0] ?? previousLocal.current,t:connect?0:opening,playing:false});
  };
  const readFile=async (file: File)=>{
    if (source.current) source.current.open=false;
    setReading(true);
    try { changeSource(await importRecording(file)); }
    catch { setNotice("回放文件校验失败。请选用同一次导出的 Plant-Replay.json。"); }
    finally { setReading(false); }
  };
  const focus=trace?traceStation(run,trace,t):view.focus;
  const minTime=trace?.start??0, maxTime=trace?.end??SHIFT;
  const follow=()=>{
    if (player.trace) { navigate("twin"); return; }
    setMenu("twin");
    if (player.live) {
      if (!live.sample?.loaded) return;
      const serial=live.sample.state==="completed" ? live.sample.out-1 : live.sample.loaded-1;
      if (serial<0) return;
      update({focus:null,hidden:false,spin:false,open:true,playing:false,reset:player.reset+1,
        trace:{serial,start:player.run.start.loader[serial],end:Infinity,priorRate:player.rate,priorOpen:player.open}});
      return;
    }
    const board=traceBoard(player.run,player.t);
    update({t:board.start,focus:null,hidden:false,spin:false,open:true,rate:4,playing:true,reset:player.reset+1,
      trace:{...board,priorRate:player.rate,priorOpen:player.open}});
  };
  const frame=atTime(run,t);
  const stopped=frame.state.aoi==="stopped";
  const marker=stopped?"aoi":run.bottleneck;
  const sidebar=menu==="sim" || !!focus;
  const twin=()=>navigate("twin");
  const edit=()=>navigate("sim");
  const fullscreen=async()=>{
    setNotice("");
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (reason) {
      console.error("plant.demo.fullscreen", reason);
      setNotice("浏览器未允许全屏，可改用窗口最大化。");
    }
  };
  const waiting=online && !live.sample;
  return <main className="smt-demo" data-live={online}>
    <header className="smt-header">
      <a href="#/" title="返回平台首页" className="smt-brand">
        <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
          <path fill="#5cddff" d="M20 1 38 11 20 21 2 11Z"/><path fill="#247cf4" d="M2 15 18 24v15L2 30Z"/>
          <path fill="#3baeff" d="M22 24 38 15v15L22 39Z"/><path fill="#12305a" d="m20 7 7 4-7 4-7-4Z"/>
        </svg>
        <span>SMT 智能产线<small>KINGDOM &nbsp; 3D VISION</small></span>
      </a>
      <nav aria-label="演示菜单">{(Object.keys(menus) as Menu[]).map(key=>
        <button key={key} aria-pressed={key===menu} onClick={()=>navigate(key)}><Icon name={key} size={19}/>{menus[key]}</button>)}</nav>
      <div className="smt-actions">
        <details ref={source} className="smt-source" onBlur={e=>{
          if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open=false;
        }}>
          <summary aria-label="仿真数据来源" title="选择仿真数据来源" className={online && (live.error || waiting)?"smt-offline":""}><i/>{reading?"读取中…":online?"Plant 实时":run.recording?"Plant 回放":"本地仿真"}<Icon name="next" size={13}/></summary>
          <div>
            <b>{online?"Plant 实时控制":run.recording?"Plant 离线回放":"本地仿真"}</b>
            {online ? <>
              {live.sample && <small>Plant {live.sample.version} · PID {live.sample.pid}<br/>批次 {live.sample.runId} · 序号 {live.sample.seq}</small>}
              <p>{live.error || "切换画面不会改变仿真进度。"}<br/>
                {stream.feed.phase==="live"?"已连接本机视频":stream.feed.phase==="starting"?"正在启动本机推流":
                  stream.automatic?"选择「Plant 画面」或「同屏」会自动启动无声推流。":"等待本机视频连接。"}</p>
              <button disabled={!!live.busy || reading} onClick={()=>changeSource(null)}>切回本地仿真</button>
            </> : run.recording ? <>
              <small>{run.recording.runId}</small>
              <p>Plant Simulation {run.recording.version}<br/>{new Date(run.recording.exportedAt).toLocaleString("zh-CN")} 导出</p>
              <button disabled={reading} onClick={()=>changeSource(null)}>切回本地仿真</button>
            </> : <p>当前由浏览器计算。选择 Plant-Replay.json 可回放四个班次的逐板事件。</p>}
            {!online && <button className="smt-connect" disabled={reading} onClick={()=>changeSource(null,true)}><Icon name="link" size={16}/>连接 Plant 实时</button>}
            <button className="smt-cta" disabled={reading || !!live.busy} onClick={()=>picker.current?.click()}>{run.recording?"更换回放文件":"导入 Plant 回放"}</button>
            <p>{online?"离线回放只读取所选文件。":"实时控制需先运行 Start-Plant.cmd，回放文件仅在本机读取。"}</p>
          </div>
        </details>
        <input hidden type="file" aria-label="导入 Plant 回放文件" ref={picker} accept=".json,application/json" onChange={e=>{
          const file=e.target.files?.[0];
          e.target.value="";
          if (file) void readFile(file);
        }}/>
        <a href="#/" aria-label="平台首页" title="平台首页"><Icon name="home"/></a>
        {document.fullscreenEnabled && <button onClick={fullscreen} title={full?"退出全屏":"全屏演示"}><Icon name={full?"restore":"full"}/></button>}
      </div>
    </header>
    {notice && <button className="smt-notice" onClick={()=>setNotice("")}>{notice}<Icon name="close"/></button>}
    <div className="smt-body" hidden={menu==="compare"}>
      <div className="smt-top">
        <section className="smt-metrics" aria-label="产线概览">
          <div className="smt-scenario"><small>SMT-01</small><button onClick={edit}>{waiting?"等待连接":identify(run)}<Icon name="next" size={14}/></button></div>
          <div><small>累计产出</small><strong>{waiting?"—":fmt(frame.out)} <em>块</em></strong></div>
          <div><small>在制品</small><strong>{waiting?"—":frame.inLine} <em>块</em></strong></div>
          <div><small>瓶颈节拍</small><strong>{waiting?"—":run.cycles[run.bottleneck]} <em>秒 / 板</em></strong></div>
          <div><small>{online?"累计上板":run.recording?"8 小时下板数":"8 小时预计产出"}</small><strong>{waiting?"—":fmt(online?frame.loaded:run.total)} <em>块</em></strong></div>
        </section>
        <div className="smt-tools" hidden={camera==="window"}>
          <button disabled={online && !trace && (!live.sample?.loaded || !!live.error)} onClick={follow} aria-pressed={!!trace} title="跟随一块 PCB 通过八个工位"><Icon name="chip"/>{trace?"退出跟踪":"单板跟踪"}</button>
          <button onClick={()=>update({open:!open})} title="切换内部结构" aria-pressed={open}><Icon name="layers"/>{open?"恢复外壳":"内部结构"}</button>
          <button onClick={()=>update({spin:!view.spin})} title="环绕视角" aria-pressed={view.spin}><Icon name="orbit"/></button>
          <button onClick={twin} title="全线视角"><Icon name="zoom"/></button>
        </div>
      </div>
      <div className="smt-middle" data-panel={sidebar}>
        <div className="smt-stage" data-camera={camera}>
          {online && <div className="smt-live-head">
            <LiveStatus live={live}/>
            <VideoViews mode={camera} choose={chooseCamera}/>
          </div>}
          <div className="smt-displays">
          <div className="smt-spatial" hidden={camera==="window"}>
          <div className="smt-host" ref={host}/>
          <div ref={pin} hidden={waiting || !ready || !!focus} className="smt-pin" data-stop={stopped}>
            <button onClick={()=>inspect(marker)}><b/>{stopped?"AOI 停检":label(marker)+(run.limiting.length>1?" · 并列瓶颈":" · 瓶颈")}</button><i/>
          </div>
          {(!ready || error) && <div className="smt-status" role="status">{error || "正在加载 SMT 产线…"}
            {error && <button className="smt-ghost" onClick={()=>window.location.reload()}>重新加载</button>}
          </div>}
          <div className="smt-hint">{trace?online?"按 Plant 进站事件跟踪当前板件":"选择工位查看进板后的特写":focus?"右键平移 · 选择工位切换特写 · Esc 返回全线":"左键旋转 · 右键平移 · 滚轮缩放 · 点击设备查看详情"}</div>
          </div>
          {online && camera!=="model" && <WindowVideo stream={stream} pid={live.sample?.pid} split={camera==="split"}
            expand={()=>chooseCamera(camera==="window"?"split":"window")}/>}
          </div>
        </div>
        {menu==="sim" && (online ? <LiveRecipe live={live} close={twin} draft={draft} choose={setDraft}/> :
          <Parameters run={run} recordings={recordings} choose={choose} compare={()=>navigate("compare")} close={twin}/>)}
        {trace && focus && (online ? <LiveTrace run={run} trace={trace} close={twin}/> :
          <BoardTrace run={run} trace={trace} t={t} id={focus} seek={n=>update({t:n+TRANSFER,playing:false})} close={twin}/>)}
        {!trace && focus && <Detail run={run} id={focus} frame={frame} close={twin} edit={edit}/>}
      </div>
      <footer className="smt-bottom">
        <div className="smt-process" aria-label="工位列表">
          {stations.map((s,i)=>{
            const state=frame.state[s.id];
            return <button key={s.id} disabled={waiting || (online && !!trace)} aria-pressed={focus===s.id} onClick={()=>{
              if (camera==="window") chooseCamera("split");
              inspect(s.id);
            }}>
              <span className="smt-no">{pad(i+1)}</span>
              <span>{s.label}<span className="smt-state" data-phase={state}><i/>{waiting?"—":phases[state]}{!waiting && s.id==="buffer"?" "+frame.count.buffer+"/"+run.settings.capacity:""}</span></span>
              {i<7 && <Icon name="next" size={14}/>}
            </button>;
          })}
        </div>
        {online ? <LiveBar live={live} compare={()=>navigate("compare")}/> : <div className="smt-play">
          <button className="smt-toggle" onClick={toggle} title={playing?"暂停":"播放"}><Icon name={playing?"pause":"play"} size={20}/></button>
          <button title={trace?"从上板开始":"从零开始"} onClick={()=>update({t:minTime})}><Icon name="reset" size={17}/></button>
          <Select aria-label="回放速度" value={rate} onValueChange={value=>update({rate:Number(value)})}>
            {[.5,1,2,4,8,30,120,600].map(n=><option value={n} key={n}>{n}×</option>)}
          </Select>
          <time>{clock(t)}</time>
          <div className="smt-track">
            <input type="range" aria-label="仿真时间" aria-valuetext={clock(t)} min={minTime} max={maxTime} value={Math.floor(t)}
              onChange={e=>update({t:e.target.valueAsNumber,playing:false})} style={{backgroundSize:(t-minTime)/(maxTime-minTime)*100+"% 100%"}}/>
            {!trace && run.settings.stop>0 && <button title="跳至 AOI 停检" style={{left:(STOP_TIME/SHIFT*100)+"%"}} onClick={()=>update({t:STOP_TIME,playing:false})}/>}
          </div>
          <time>{clock(maxTime)}</time>
        </div>}
      </footer>
    </div>
    {menu==="compare" && (online ? <LiveCompare live={live} close={twin} edit={edit}/> :
      <Compare run={run} recordings={recordings} choose={replay} close={twin} edit={edit}/> )}
  </main>;
}
