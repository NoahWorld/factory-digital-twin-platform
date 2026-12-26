import { Select } from "../components/Select";
import { useEffect, useRef, useState } from "react";
import { clock, fmt, Icon, identify, pad, RecipeFields } from "./controls";
import { sameSettings, SHIFT, stations, type Run, type Settings, type Trace } from "./line";
import type { Live, Phase } from "./live";
import { StudyPanel } from "./StudyPanel";
import "./live.css";

const phase: Record<Phase,string> = {ready:"待启动", running:"运行中", paused:"已暂停", stopped:"已停止", completed:"已完成"};
const speeds=[1,3,10,30,120,600];
type Props = {live:Live; close:()=>void};

export function LiveStatus({live}:{live:Live}) {
  const {sample:s,error,note,busy}=live;
  const text = error ? s ? "数据已过期" : "未连接" : s ? phase[s.state] : "连接中";
  return <div className="smt-signal" data-fault={!!error}>
    <strong><i/>{text}</strong>
    {s && <><span>批次 <b>{s.runId}</b></span>
      <span title={"Plant PID "+s.pid}>更新 {new Date(s.capturedAt).toLocaleTimeString("zh-CN",{hour12:false})}</span></>}
    <span role="status">{error || (busy==="seek" ? "Plant 正在定位…" : busy ? "等待 Plant 回执…" : note)}</span>
  </div>;
}

function LiveTimeline({live}:{live:Live}) {
  const {sample:s,busy,error,send}=live;
  const revision=s?.revision;
  const blocked=!s?.canSeek || !!error || (!!busy && busy!=="seek");
  const [draft,setDraft]=useState<{target:number;revision:number}|null>(null);
  const [held,setHeld]=useState(false);
  const lastDispatch=useRef(0);
  // Only the thumb previews the requested position. Both scenes, the clock and
  // all metrics continue to show the last snapshot confirmed by Plant.
  useEffect(()=>{
    if (!draft) return;
    if (blocked) { setDraft(null); return; }
    if (busy) return;
    if (draft.revision!==revision) { setDraft(null); return; }
    const {target}=draft;
    // Dragging past an endpoint must not reset or finish a shift accidentally.
    if (held && (target===0 || target===SHIFT)) return;
    const delay=held ? Math.max(0, Math.min(160, lastDispatch.current+350-performance.now())) : 0;
    const timer=window.setTimeout(async()=>{
      lastDispatch.current=performance.now();
      const ack=await send("seek",{target});
      // While the native worker was busy, the user may have moved farther.
      // Keep only that last target, tied to this receipt's new revision.
      setDraft(next=>ack && next && next.target!==target ? {...next,revision:ack.revision} : null);
    },delay);
    return ()=>window.clearTimeout(timer);
  },[blocked,busy,draft,held,revision,send]);
  const position=draft?.target ?? Math.floor(s?.simTime ?? 0);
  const percent=position/SHIFT*100+"%";
  const hint=s && !s.canSeek ? "重启 Plant 演示桥接后可拖动时间轴" : "拖动定位 Plant，回拖按原参数重算。方向键微调 1 秒";
  return <div className="smt-live-time">
    <time>{s?clock(s.simTime):"--:--:--"}</time>
    <div className="smt-live-progress" title={hint}>
      <input type="range" aria-label="Plant 班次进度" aria-description={hint} min={0} max={SHIFT} step={1} disabled={blocked}
        value={position} aria-valuetext={clock(position)} style={{backgroundSize:percent+" 100%"}}
        onPointerDown={e=>{
          if (e.button!==0 || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          lastDispatch.current=performance.now();
          setHeld(true);
        }}
        onLostPointerCapture={()=>setHeld(false)}
        onPointerUp={()=>setHeld(false)}
        onPointerCancel={()=>{setHeld(false);setDraft(null);}}
        onChange={e=>{if (s) setDraft({target:e.currentTarget.valueAsNumber,revision:s.revision});}}/>
      {(held || draft) && <output style={{left:percent}}>{clock(position)}</output>}
    </div>
    <time>08:00:00</time>
  </div>;
}

export function LiveBar({live,compare}:{live:Live;compare:()=>void}) {
  const {sample:s,disabled,send}=live;
  const state=s?.state;
  const active=state==="running", paused=state==="paused";
  const terminal=state==="stopped" || state==="completed";
  const action=active ? "pause" : paused ? "resume" : "start";
  return <div className="smt-play smt-live-bar">
    <button className="smt-primary" disabled={disabled || terminal} onClick={()=>void send(action)}>
      <Icon name={active?"pause":"play"} size={16}/>{active?"暂停":paused?"继续":"启动"}
    </button>
    <button disabled={disabled || (!active && !paused)} title="结束本批次并保留数据" onClick={()=>void send("stop")}><Icon name="stop" size={15}/>停止</button>
    <button disabled={disabled} title="从空线创建新批次" onClick={()=>void send("reset")}><Icon name="reset" size={16}/>复位</button>
    <Select aria-label="Plant 仿真倍速" disabled={disabled || terminal} value={s?.speed ?? 3}
      onValueChange={value=>void send("speed",{speed:Number(value)})}>
      {speeds.map(n=><option key={n} value={n}>{n}×</option>)}
    </Select>
    <LiveTimeline key={s?.session} live={live}/>
    {state==="completed"
      ? <button onClick={compare}><Icon name="finish"/>查看报告</button>
      : <button disabled={disabled || terminal} title="按当前已生效参数快速完成本批次" onClick={()=>void send("finish")}><Icon name="finish"/>跑完本班</button>}
    <button disabled={disabled || state==="ready"} onClick={()=>void send("export")}><Icon name="export" size={16}/>导出 CSV</button>
  </div>;
}

export function LiveRecipe({live,close,draft,choose}:{draft:Settings;choose:(settings:Settings)=>void}&Props) {
  const {sample:s}=live;
  const dirty=s && !sameSettings(s.settings,draft);
  return <aside className="smt-panel smt-params smt-live-params">
    <div className="smt-heading"><h2>Plant 工艺参数</h2><button title="返回数字孪生" onClick={close}><Icon name="close"/></button></div>
    <fieldset disabled={live.disabled}>
      <RecipeFields settings={draft} choose={choose}/>
    </fieldset>
    <div className="smt-apply-note">
      <b>{dirty?"待应用 · "+identify({settings:draft}):"当前参数"}</b>
      {dirty && <button onClick={()=>choose(s.settings)}>撤销修改</button>}
      <p>新批次从空线启动。当前数据可先导出。</p>
    </div>
    <button className="smt-cta" disabled={live.disabled} onClick={()=>void live.send("apply",{settings:draft})}>应用并重跑 <Icon name="right" size={16}/></button>
  </aside>;
}

export function LiveCompare({live,close,edit}:Props & {edit:()=>void}) {
  const [selected,setSelected]=useState("");
  const s=live.sample;
  const items=s?.results ?? [];
  const shown=items.find(row=>row.runId===selected) ?? items[0];
  const peak=Math.max(1,...items.map(item=>item.out));
  return <section className="smt-compare smt-live-compare">
    <div className="smt-heading"><div><small>PLANT SIMULATION &nbsp; / &nbsp; 8 小时班次</small><h2>已完成批次</h2></div>
      <button className="smt-cta" onClick={close}>回到数字孪生 <Icon name="right"/></button></div>
    <LiveStatus live={live}/>
    <p>保留本次服务启动后最近完成的 20 个班次。点击表格里的批次号切换验证对象，当前模型将继续运行。</p>
    {shown && s ? <>
      <StudyPanel key={shown.runId} current={shown} choices={items} reference={s.reference}
        origin={{source:"Plant 实时",session:s.session,version:s.version,modelSha256:s.modelSha256}}/>
      <div className="smt-table-wrap"><table><thead><tr>
        <th>批次</th><th>方案</th><th>贴片 / AOI</th><th>缓存</th><th>停检</th><th>班末在制</th><th>下板总数</th>
      </tr></thead><tbody>{items.map(row=><tr key={row.runId} data-chosen={row.runId===shown.runId}>
        <td><button onClick={()=>setSelected(row.runId)}>{row.runId}</button></td><td>{identify(row)}</td>
        <td>{row.settings.placer} / {row.settings.aoi} 秒</td><td>{row.settings.capacity} 块</td>
        <td>{row.settings.stop} 分钟</td><td>{row.inLine} 块</td>
        <td><div className="smt-bar"><div><i style={{width:row.out/peak*100+"%"}}/></div>{fmt(row.out)}</div></td>
      </tr>)}</tbody></table></div>
      <h3>整点累计产出 <small>块 · {shown.runId}</small></h3>
      <div className="smt-hours">{shown.hourly.map((out,i)=><div key={i}>
        <small>{pad(i+1)} h</small><strong>{fmt(out)}</strong>
      </div>)}</div>
    </> : <div className="smt-no-shift">尚无完整班次。可在数字孪生页选择「跑完本班」。</div>}
    <button className="smt-ghost" onClick={edit}><Icon name="sim"/>调整工艺参数</button>
  </section>;
}

export function LiveTrace({run,trace,close}:{run:Run;trace:Trace;close:()=>void}) {
  const serial=trace.serial;
  const done=serial<run.total;
  const position=stations.filter(st=>run.start[st.id][serial]!==undefined).length-1;
  return <aside className="smt-panel smt-follow">
    <div className="smt-heading"><small>PCB-{String(serial+1).padStart(4,"0")}</small>
      <button title="退出单板跟踪" onClick={close}><Icon name="close"/></button></div>
    <h2>{done?"已完成下板":stations[position]?.label}</h2>
    <p>{done?"下板时刻 "+clock(run.finish.unloader[serial]):"Plant 实际进站时刻"}</p>
    <div className="smt-itinerary">{stations.map((station,i)=>{
      const at=run.start[station.id][serial];
      return <div key={station.id} data-active={!done && i===position}>
        <small>{pad(i+1)}</small>{station.label}<time>{at===undefined?"—":clock(at)}</time>
      </div>;
    })}</div>
  </aside>;
}
