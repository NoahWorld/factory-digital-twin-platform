import { atTime, limits, phases, presets, sameSettings, SHIFT, simulate, stations, type Id, type Run, type Settings, type Snapshot, type Trace } from "./line";
import { StudyPanel, summarizeRun } from "./StudyPanel";

const shapes = {
  twin: "M12 2 2.8 7.2v9.6L12 22l9.2-5.2V7.2L12 2Zm0 10L3 7.3M12 12l9-4.7M12 12v10M7.6 4.6l9.2 5.1",
  sim: "M4 6h8m4 0h4M4 12h2m4 0h10M4 18h10m4 0h2M14 4v4M8 10v4M16 16v4",
  compare: "M3 3v17h18M8 15V9m5 6V4m5 11V7",
  full: "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6",
  restore: "M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6",
  home: "M2.5 11 12 3l9.5 8M5 9v12h5v-7h4v7h5V9",
  reset: "M3 9a9 9 0 1 1 .6 7M3 3v6h6",
  orbit: "M14 5C8 5 2 8 2 12s4 6 10 6 10-3 10-6c0-2-2-4-4-5M10 2l4 3-4 3M9 12h6",
  layers: "M2 7l10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5",
  zoom: "M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M9 12h6m-3-3v6",
  play: "M6 4v16l13-8Z", pause: "M7 5h3v14H7zm7 0h3v14h-3z",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2",
  next: "m9 5 7 7-7 7", close: "M6 6l12 12M6 18 18 6",
  trend: "M3 18l6-6 4 3 8-9m-6 0h6v6",
  stop: "M5 5h14v14H5z", finish: "M4 5l9 7-9 7V5Zm14 0v14",
  export: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  link:"M9 15l6-6M7.5 10.5l-2 2a4.25 4.25 0 0 0 6 6l2-2m-3-9 2-2a4.25 4.25 0 0 1 6 6l-2 2",
  marker: "M12 3 2 21h20L12 3Zm0 6v5m0 3v.3",
  right: "M3 12h18m-7-7 7 7-7 7",
  chip: "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
};
export function Icon({name,size=18}: {name: keyof typeof shapes; size?: number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={name==="play" || name==="pause"?"currentColor":"none"}
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={shapes[name]}/></svg>;
}

export const fmt = (n: number) => n.toLocaleString("en-US");
export const pad = (n: number) => String(n).padStart(2,"0");
export const clock = (t: number) => [Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(pad).join(":");
export const label = (id: Id) => stations.find(s=>s.id===id)!.label;
const constraints = (run: Run) => run.limiting.map(label).join("、");
const saved = presets.map(p=>({...p,run:simulate(p.settings)}));
export const initialRun = saved[0].run;
export const identify = (run: Pick<Run,"settings">) => saved.find(p=>sameSettings(p.settings, run.settings))?.name ?? "自定义方案";

function Delta({ run, base }: {run: Run; base: Run}) {
  const delta=run.total-base.total;
  return <span className={delta<0?"smt-loss":"smt-gain"}>{identify(run)===presets[0].name?"基准":(delta>0?"+":"")+(delta/base.total*100).toFixed(1)+"%"}</span>;
}

type ScenarioProps = {run: Run; recordings: Run[] | null; choose: (settings: Settings) => void; compare: () => void; close: () => void };
export function RecipeFields({settings, choose, readOnly=false}: {settings:Settings;choose:ScenarioProps["choose"];readOnly?:boolean}) {
  const fields = [
    ["placer","贴片节拍","秒 / 板"],["aoi","AOI 节拍","秒 / 板"],["capacity","缓存容量","块"],["stop","AOI 停检","分钟"],
  ] as const;
  return <>
    <div className="smt-presets">{presets.map(p=><button key={p.name} aria-pressed={identify({settings})===p.name}
      onClick={()=>choose(p.settings)}>{p.name}</button>)}</div>
    <div className="smt-fields">{fields.map(([key,name,unit])=>{
      const [min,max]=limits[key];
      return <label key={key}><span>{name}<b>{settings[key]} <small>{unit}</small></b></span>
        {!readOnly && <input type="range" aria-label={name} style={{backgroundSize:((settings[key]-min)/(max-min)*100)+"% 100%"}}
          value={settings[key]} min={min} max={max} onChange={event=>choose({...settings,[key]:event.target.valueAsNumber})}/>}</label>;
    })}</div>
  </>;
}

export function Parameters({run, recordings, choose, compare, close}: ScenarioProps) {
  const {settings}=run;
  return <aside className="smt-panel smt-params">
    <div className="smt-heading"><h2>仿真推演</h2><button title="返回数字孪生" onClick={close}><Icon name="close"/></button></div>
    <RecipeFields settings={settings} choose={choose} readOnly={!!run.recording}/>
    {run.recording && <div className="smt-record-info"><b>Plant 离线回放 · 参数只读</b>
      <small>{run.recording.runId}</small>
      <p>切换到「本地仿真」可调整参数。</p></div>}
    <div className="smt-forecast"><div>{run.recording?"8 小时下板数":"8 小时预计产出"} <Delta run={run} base={recordings?.[0] ?? initialRun}/></div>
      <strong>{fmt(run.total)} <small>块</small></strong>
      <p>{settings.stop ? "第 30 分钟起停检 " + settings.stop + " 分钟。" : "连续供板，空线启动。"}稳态瓶颈为{constraints(run)}。</p>
    </div>
    <button className="smt-cta" onClick={compare}>方案对比 <Icon name="right" size={16}/></button>
  </aside>;
}

export function Detail({run,id,frame,close,edit}: {run: Run; id: Id; frame: Snapshot; close: ()=>void; edit: ()=>void}) {
  const index = stations.findIndex(s=>s.id===id), station = stations[index];
  const state=frame.state[id];
  return <aside className="smt-panel smt-detail">
    <div className="smt-heading"><small>{pad(index+1)} &nbsp;/&nbsp; {station.name}</small><button onClick={close} title="返回全线"><Icon name="close"/></button></div>
    <h2>{station.label}</h2>
    <div className="smt-state" data-phase={state}><i/>{phases[state]}</div>
    <p>{station.detail}</p>
    <dl>
      <div><dt>{id==="reflow"?"进板间隔":id==="buffer"?"转运时间":"工位节拍"}</dt><dd>{run.cycles[id]} 秒</dd></div>
      <div><dt>当前在站</dt><dd>{frame.count[id]}{id==="buffer"?" / "+run.settings.capacity:""} 块</dd></div>
      <div><dt>累计流出</dt><dd>{fmt(frame.first[id])} 块</dd></div>
      <div><dt>当前板号</dt><dd>{frame.count[id]?"PCB-"+String(frame.first[id]+1).padStart(4,"0"):"—"}</dd></div>
    </dl>
    <button className="smt-cta" onClick={edit}>{run.recording?"查看回放方案":"调整仿真参数"} <Icon name="sim" size={16}/></button>
  </aside>;
}

export function Compare({run,recordings,choose,close,edit}: Omit<ScenarioProps,"compare"> & {edit: ()=>void}) {
  const name=identify(run);
  const all=recordings ? presets.map((p,i)=>({...p,run:recordings[i]}))
    : name==="自定义方案"?[...saved,{name,settings:run.settings,run}]:saved;
  const max=Math.max(...all.map(p=>p.run.total));
  const current=summarizeRun(run);
  return <section className="smt-compare">
    <div className="smt-heading"><div><small>SMT-01 &nbsp; / &nbsp; 8 小时班次</small><h2>方案对比</h2></div>
      <button className="smt-cta" onClick={close}>回到数字孪生 <Icon name="right"/></button></div>
    <StudyPanel key={current.runId} current={current} choices={all.map(p=>summarizeRun(p.run))}
      origin={{source:run.recording?"Plant 回放":"本地推演",version:run.recording?.version,modelSha256:run.recording?.modelSha256}}/>
    <div className="smt-table-wrap"><table><thead><tr>
      <th>回放方案</th><th>贴片 / AOI</th><th>缓存</th><th>停检</th><th>稳态瓶颈</th><th>班次产出（块）</th><th>相对基准</th>
    </tr></thead><tbody>{all.map(p=><tr key={p.name} data-chosen={p.name===name}>
      <td><button onClick={()=>{choose(p.settings);close();}}><Icon name="play" size={14}/>{p.name}</button></td>
      <td>{p.settings.placer} / {p.settings.aoi} 秒</td><td>{p.settings.capacity} 块</td><td>{p.settings.stop} 分钟</td>
      <td>{constraints(p.run)}</td><td><div className="smt-bar"><div><i style={{width:p.run.total/max*100+"%"}}/></div>{fmt(p.run.total)}</div></td>
      <td><Delta run={p.run} base={all[0].run}/></td>
    </tr>)}</tbody></table></div>
    <div className="smt-insight"><h3>{name} · 各整点累计产出 <small>块</small></h3>
      <button className="smt-ghost" onClick={edit}><Icon name="sim"/> {run.recording?"查看参数":"调整参数"}</button></div>
    <div className="smt-hours">{Array.from({length:SHIFT/3600},(_,i)=><div key={i}>
      <small>{pad(i+1)} h</small><strong>{fmt(atTime(run,(i+1)*3600).out)}</strong>
    </div>)}</div>
    {run.recording ? <p>Plant 离线回放 · {run.recording.runId} · 班产按导出事件中的下板完成数统计，未做现场校准。</p>
      : <p>本地离散事件仿真 · 空线启动，连续供板，按下板完成计数。固定节拍，未计入换线、返修和随机故障。</p>}
  </section>;
}

export function BoardTrace({run, trace, t, id, seek, close}: {
  run: Run; trace: Trace; t: number; id: Id; seek: (n: number)=>void; close: ()=>void;
}) {
  const done = t >= trace.end;
  return <aside className="smt-panel smt-follow">
    <div className="smt-heading"><small>PCB-{String(trace.serial+1).padStart(4,"0")}</small>
      <button onClick={close} title="退出单板跟踪"><Icon name="close"/></button></div>
    <h2>{done?"已完成下板":label(id)}</h2>
    <p>流转用时 {Math.floor(t-trace.start)} / {trace.end-trace.start} 秒</p>
    <div className="smt-itinerary">{stations.map((station,index)=>{
      const arrival = run.start[station.id][trace.serial];
      return <button key={station.id} aria-pressed={id===station.id && !done} data-past={t>=arrival} onClick={()=>seek(arrival)}>
        <small>{pad(index+1)}</small>{station.label}<time>{clock(arrival)}</time>
      </button>;
    })}</div>
    <button className="smt-cta" onClick={close}>返回全线 <Icon name="zoom" size={16}/></button>
  </aside>;
}
