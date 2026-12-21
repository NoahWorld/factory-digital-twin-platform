import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ThemeToggle } from "../../theme/ThemeToggle";
import { emptyLine, reason, usePlantLive, type Sample } from "../live";
import { clock, Icon } from "../controls";
import { nextMotion } from "../motion";
import type { Playback } from "../viewport";
import type { Id, Run } from "../line";
import { endpoints, makeBridge, type Entry, type Source } from "./bridge";
import { bindingKey, indicators, loadBindings, type Binding, type Bindings } from "./binding";
import { Stage } from "./Stage";
import { Bind, Inspect, Write } from "./Inspector";
import { Calls } from "./Calls";
import "./workbench.css";

const steps={inspect:"接口调试",bind:"模型绑定",write:"参数下发"} as const;
type Step=keyof typeof steps;
const states={ready:"待启动",running:"运行中",paused:"已暂停",stopped:"已停止",completed:"已完成"};
function message(source:Source,text:string) {
  return source==="local" && text===reason(Error("OFFLINE"))?"本地服务不可用，请在平台目录运行 pnpm dev:fenghuo":text;
}

export default function Workbench() {
  const [source,change]=useState<Source>(()=>new URLSearchParams(location.search).get("plant")==="live"?"plant":"local");
  useEffect(()=>{
    const previous=document.title;
    document.title="Plant 集成工作台 · SMT";
    return ()=>{document.title=previous;};
  },[]);
  return <Session key={source} source={source} choose={change}/>;
}

function Session({source,choose}:{source:Source;choose:(mode:Source)=>void}) {
  const real=source==="plant";
  const [reduced]=useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [player]=useState<Playback>(()=>({
    run:emptyLine,t:0,rate:1,playing:false,live:true,focus:null,hidden:false,trace:null,
    open:false,reset:0,spin:false,indicators:{selected:"aoi",lamps:{}},
  }));
  const [enabled,enable]=useState(false);
  const [controlSession,arm]=useState("");
  const [attempts,retry]=useState(0);
  const [loading,read]=useState(false);
  const [fault,fail]=useState("");
  const [notice,notify]=useState("");
  const [address,setAddress]=useState(endpoints[source]);
  const [step,setStep]=useState<Step>("inspect");
  const [selected,select]=useState<Id>("aoi");
  const [entries,setEntries]=useState<Entry[]>([]);
  const [detail,open]=useState<Entry|null>(null);
  const [bindings,setBindings]=useState<Bindings>({});
  const latest=useRef<Sample|null>(null);
  const bridge=useMemo(()=>makeBridge(source,entry=>{
    setEntries(prev=>[entry,...prev].slice(0,24));
    if (entry.title==="同步快照" && entry.error==="OFFLINE") retry(n=>n+1);
  }),[source]);
  const pick=useCallback((id:Id)=>{select(id);setStep("bind");notify("");},[]);
  const display=useCallback((s:Sample,run:Run,continuous:boolean)=>{
    player.motion=continuous && !reduced?
      nextMotion(player.motion,player.t,s.simTime,s.speed,s.capturedAt,performance.timeOrigin+performance.now(),s.motionBufferMs):undefined;
    player.run=run;
    player.t=s.simTime;
    latest.current=s;
  },[player,reduced]);
  const live=usePlantLive(enabled,display,bridge.post);
  const s=enabled && live.sample?live.sample:latest.current;
  const connected=enabled && !!live.sample && !live.error;
  const frozen=!!s && !connected;
  const busy=loading || !!live.busy;
  const locked=!connected || busy || live.disabled;
  // A live workbench and the original demo can observe the same Windows session.
  const readOnly=real && (!s || controlSession!==s.session);
  const controls={...live,disabled:locked || readOnly};
  useEffect(()=>{
    if (!connected || readOnly) arm("");
    if (!enabled || connected) retry(0);
  },[enabled,connected,readOnly]);
  useEffect(()=>{
    if (live.busy) { notify("");fail(""); }
  },[live.busy]);
  useEffect(()=>{
    if (!connected) player.motion=undefined;
    player.indicators=indicators(s,selected,bindings);
  },[s,connected,player,selected,bindings]);
  useEffect(()=>{
    try {setBindings(loadBindings(source));}
    catch(e) {
      console.error("workbench.bindings.load",source,e);
      fail("无法读取本地绑定，请检查浏览器存储。");
    }
  },[source]);

  function save(next?:Binding) {
    const updated={...bindings};
    if (next) updated[selected]=next;
    else delete updated[selected];
    try {
      localStorage.setItem(bindingKey(source),JSON.stringify(updated));
      setBindings(updated);
      fail("");
      notify(next?"绑定已保存至本机":"已解除该工位绑定");
    } catch(e) {
      console.error("workbench.bindings.save",source,selected,e);
      fail("保存绑定失败，请检查浏览器存储。");
    }
  }
  const validAddress=address.trim().replace(/\/$/,"")===endpoints[source];
  async function check(action:"test"|"read"|"connect") {
    fail("");notify("");
    if (!validAddress) {fail("仅允许本机地址 "+endpoints[source]);return;}
    read(true);
    try {
      const {entry,result}=await bridge.read({test:"测试连接",connect:"连接服务",read:"读取快照"}[action]);
      if (action==="connect") enable(true);
      if (action==="read") open(entry);
      if (action==="test") notify("测试通过 · "+result.version+" · "+entry.elapsed+" ms");
    } catch(e) {
      console.error("workbench."+action,source,e);
      fail(message(source,reason(e)));
    } finally { read(false); }
  }
  function disconnect() {
    enable(false);
    fail("");notify("");
    setStep("inspect");
  }
  const warning=enabled && live.error
    ? (attempts && live.error===reason(Error("OFFLINE")) ? "🔴 网络异常／正在重连 · 第 "+attempts+" 次" : message(source,live.error))
    : fault;
  const info=live.busy?"等待指令回执…":loading?"正在读取快照…":notice || (enabled?message(source,live.note):"");
  const status=connected?"已连接":enabled?live.error?"正在重连":"连接中":s?"已断开":"未连接";
  return <main className="fh-work">
    <header className="fh-top">
      <a href="#/" aria-label="平台首页" title="平台首页"><Icon name="twin" size={26}/></a>
      <h1>Plant 集成工作台</h1>
      <div className="fh-source" role="group" aria-label="选择数据源">
        <button aria-pressed={!real} disabled={busy || enabled} onClick={()=>choose("local")}>本地演练</button>
        <button aria-pressed={real} disabled={busy || enabled} onClick={()=>choose("plant")}>Plant 实时</button>
      </div>
      <div className="grow"/>
      <div className="fh-connection" data-active={connected}><i/>{status}</div>
      {real && connected && s && <button disabled={busy} aria-pressed={!readOnly}
        onClick={()=>arm(readOnly?s.session:"")}>{readOnly?"启用控制":"切回只读"}</button>}
      {enabled && <button disabled={busy} onClick={disconnect}>断开连接</button>}
      <ThemeToggle/>
    </header>
    <div className="fh-grid">
      <div className="fh-left">
        <div className="fh-metrics">
          <div><small>仿真时间</small><strong className="fh-clock">{s?clock(s.simTime):"--:--:--"}</strong></div>
          <div><small>仿真状态</small><strong>{frozen?"已冻结":s?states[s.state]:"待连接"}</strong></div>
          <div><small>累计下板</small><strong>{s?.out??"—"} <small>块</small></strong></div>
          <div><small>整线在制</small><strong>{s?.inLine??"—"} <small>块</small></strong></div>
          <div><small>贴片节拍</small><strong>{s?.settings.placer??"—"} <small>秒 / 板</small></strong></div>
        </div>
        <Stage {...{player,selected,pick,live:controls,bindings,real,connected,frozen,reduced}} current={s}/>
        <Calls entries={entries} detail={detail} open={open} clear={()=>setEntries([])}/>
      </div>
      <aside className="fh-side">
        <section className="fh-service">
          <h2><Icon name="link" size={18}/>{real?"Siemens Plant Simulation":"SMT 本地演练服务"}</h2>
          <input aria-label="服务地址" value={address} spellCheck={false} readOnly={enabled || busy}
            onChange={e=>{setAddress(e.target.value);fail("");notify("");}}/>
          {enabled && s?<div className="fh-batch"><span title={s.runId}>批次 {s.runId}</span><span>PID {s.pid}</span></div>:
            <div className="fh-line"><button disabled={busy || enabled} onClick={()=>void check("test")}>测试连接</button>
              <button className="primary grow" disabled={busy || enabled} onClick={()=>void check("connect")}>{s?"重新连接":"连接"}</button></div>}
          {warning?<p role="alert">{warning}</p>:
            <p role="status">{info || (frozen?"保留最后快照，仿真服务独立运行。":connected?
              real?(readOnly?"只读 · 启用控制后可操作同一 Plant 演示班次":"控制已启用 · 操作将影响当前 Plant 演示班次"):
              s?.version+" · 已同步，断开后可切换来源":real?"请先在 Windows 运行 Start-Plant.cmd":"使用本地推演数据，未连接 Plant。")}</p>}
        </section>
        <nav aria-label="集成步骤">{(Object.keys(steps) as Step[]).map((key,i)=>
          <button key={key} aria-pressed={key===step} onClick={()=>{setStep(key);notify("");}}>
            <span aria-hidden="true">{i+1}</span>{steps[key]}</button>)}</nav>
        <div className="fh-pane">
          {step==="inspect" && <Inspect sample={s} disabled={locked} id={selected} select={()=>setStep("bind")} send={()=>void check("read")}/>}
          {step==="bind" && <Bind key={selected+JSON.stringify(bindings[selected])} id={selected} sample={s} disabled={locked}
            current={bindings[selected]} save={save}/>}
          {step==="write" && <Write key={live.sample?.runId} live={controls}/>}
        </div>
      </aside>
    </div>
  </main>;
}
