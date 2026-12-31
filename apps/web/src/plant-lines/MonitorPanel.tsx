import { auditDownload } from "../auditDownload.ts";
import { Icon } from "../plant/LineIcon";
import { Select } from "../components/Select";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { errorMessage, request } from "../api";
import { dynamicLabels, valueAt, type Reading } from "./dynamics";
import { useResource } from "./Jobs";
import { deviceLabel, projectPath, type PlantProject } from "./model";
import { csv, demoData, frameAt, makeTimeline, snapshotData, type Sample, type Samples, type Segment, type Source } from "./monitor";
import { ReplayTrack, type Player } from "./Trial";
import { monitorStats, runStats, statsCsv } from "./monitor-stats";
import "./monitor.css";

type Mode = Source | "history";
const names = {monitor:"现场",demo:"演示"};
const once = () => false;
const localDay = new Intl.DateTimeFormat("zh-CN",{year:"numeric",month:"2-digit",day:"2-digit"});
const localClock = new Intl.DateTimeFormat("zh-CN",{hour12:false,hour:"2-digit",minute:"2-digit",second:"2-digit"});
function recordLabel(record: Segment) {
  const start = new Date(record.from), end = new Date(record.to);
  const day = localDay.format(start), other = localDay.format(end);
  const until = day === other ? "" : other + " ";
  return `${names[record.source]} · ${day} ${localClock.format(start)}–${until}${localClock.format(end)} · ${record.count} 帧`;
}
function inputTime(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString().slice(0,-1);
}
function download(object: string, name: string, body: string, type: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([body],{type:type+";charset=utf-8"}));
  link.download=name;
  link.href=url;
  auditDownload(link,"监控记录",object);
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function useMonitor(project: PlantProject, enabled: boolean, editable: boolean) {
  const [mode, setMode] = useState<Mode>("monitor");
  const [recording, setRecording] = useState(false);
  const [fault, setFault] = useState("");
  const [frozen,freeze] = useState<Sample>();
  const [latest, setLatest] = useState<Sample>();
  const [stale, setStale] = useState(false);
  const [range, setRange] = useState<Segment>();
  const base = projectPath(project.id) + "/monitor";
  const version = project.version;
  const endpoint = base + "/samples?version=" + version;
  const history = enabled && mode === "history";
  const records = useResource<{records:Segment[]}>(history ? base+"/records?version="+version : undefined,once);
  const from = Date.parse(range?.from ?? ""), to = Date.parse(range?.to ?? "");
  const path = history && range && from<=to ? endpoint + "&" + new URLSearchParams({
    from: new Date(from).toISOString(), to: new Date(to).toISOString(), source:range.source,
  }) : undefined;
  const detail = useResource<Samples>(path,once);
  const timeline = useMemo(()=>makeTimeline(detail.data?.samples ?? [],range?.source ?? "monitor",from,to),
    [detail.data,range,from,to]);
  const frames = project.frames;
  const write = enabled && editable && mode === "demo" && recording;
  const holdDemo = mode === "demo" && !!frozen && !write;
  useEffect(()=>{
    if (!enabled || !editable || mode !== "demo") setRecording(false);
    if (!enabled) { freeze(undefined); setLatest(undefined); setRange(undefined); setFault(""); }
  },[enabled,editable,mode]);

  useEffect(()=>{
    if (!enabled || mode==="history" || holdDemo) return;
    // Leave time for transport and rendering. The local preview can update
    // between recorded samples without increasing storage or network writes.
    const interval = mode === "monitor" ? 800 : 500;
    let nextRecording = 0;
    const controller = new AbortController();
    const signal = controller.signal;
    let timer: number;
    async function read() {
      const started=Date.now();
      try {
        if (mode==="demo") {
          const sample=demoData(frames ?? [],started);
          if (!signal.aborted) setLatest(sample);
          if (write && sample.points.length && started >= nextRecording) {
            nextRecording = started + 1000;
            await request(base+"/samples",{method:"POST",body:JSON.stringify({...sample,version}),signal});
          }
        } else {
          const response = await request<Samples>(endpoint+"&source=monitor",{signal,cache:"no-store"});
          if (signal.aborted) return;
          const next = response.samples.find(s=>s.source==="monitor");
          // Snapshots are immutable by version, source and timestamp. Reuse a
          // repeat response so 3D and telemetry needn't rebuild all channels.
          setLatest(previous => previous?.at === next?.at && previous?.restricted===next?.restricted && previous?.encrypted===next?.encrypted ? previous : next);
          if(next?.restricted)freeze(old=>old?.restricted?old:undefined);
          setStale(!!next && Date.now()-Date.parse(next.at)>10000);
          setFault("");
        }
      } catch (reason) {
        if (signal.aborted) return;
        if (mode==="monitor") { setLatest(undefined); freeze(undefined); }
        if (write) setRecording(false);
        setFault((write?"录制已停止 · ":"读取监控失败 · ")+errorMessage(reason));
      }
      if (!signal.aborted) timer = window.setTimeout(read,Math.max(200,interval-(Date.now()-started)));
    }
    void read();
    return ()=>{controller.abort();window.clearTimeout(timer);};
  },[enabled,mode,frames,endpoint,write,base,version,holdDemo]);
  const current = enabled && latest?.source===mode ? frozen ?? latest : undefined;
  const info = fault || (history ? records.error || detail.error ||
    (!records.data ? "正在读取监控记录…" : !records.data.records.length ? "当前版本暂无记录" :
      !range ? "选择一条记录开始回放" : !path ? "时间范围无效" : !detail.data ? "正在载入历史快照…" :
      !timeline.frames.length ? "所选范围没有快照" : "") :
    !current ? mode==="demo" ? "正在生成本地演示…" : "暂无现场快照，等待接入" :
      frozen ? write ? "画面已暂停，录制继续" : "画面已暂停" :
      mode === "monitor" && stale ? "已超过 10 秒未更新，显示最后一次采样" : "");
  return {
    projectId:project.id, projectName:project.name, mode, history, records, range, setRange, timeline, current, info, write, truncated:detail.data?.truncated,
    paused:!!frozen, togglePause() {freeze(frozen ? undefined : current);},
    setMode(next:Mode) { freeze(undefined);setMode(next);setFault("");setLatest(undefined);setRange(undefined);setRecording(false); },
    toggleRecording() { setFault("");setRecording(!write); },
    refresh() {records.reload();detail.reload();},
    segment: enabled ? {key:path ?? "source-"+mode,start:0,end:timeline.duration} : undefined,
  };
}
type Monitor = ReturnType<typeof useMonitor>;

export function useSnapshot(monitor:Monitor,player:Player) {
  const {history,timeline,current} = monitor;
  const index = useSyncExternalStore(player.cursor.subscribe,()=>history ? frameAt(timeline.ticks,player.cursor.read()) : -1);
  const sample = history ? timeline.frames[index]?.sample : current;
  const dynamics = useMemo(()=>snapshotData(sample),[sample]);
  const ignored = (sample?.points.length ?? 0) - (dynamics[0]?.channels.length ?? 0);
  return {sample,dynamics,ignored,index};
}

export function MonitorBar({monitor,editable,version}:{monitor:Monitor;editable:boolean;version:number}) {
  const {mode,setMode,records,range,setRange,write,timeline,truncated} = monitor;
  const [editing, edit] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const original = records.data?.records.find(r=>r.id===range?.id);
  const valid = original && Date.parse(start)>=Date.parse(original.from) && Date.parse(end)<=Date.parse(original.to)
    && Date.parse(start)<=Date.parse(end);
  const filtered = range && original && (Date.parse(range.from)!==Date.parse(original.from) || Date.parse(range.to)!==Date.parse(original.to));
  function pick(id:string) {
    setRange(records.data?.records.find(r=>r.id===id));
    edit(false);
  }
  function toggleRange(record: Segment) {
    setStart(inputTime(record.from));
    setEnd(inputTime(record.to));
    edit(!editing);
  }
  return <div className="pm-line pm-toolbar">
    <b className="pm-project" title={monitor.projectName+" · V"+version}>{monitor.projectName}</b>
    <Select aria-label="监控数据源" className="pm-source" value={mode} onValueChange={value=>{edit(false);setMode(value as Mode);}}>
      <option value="monitor">现场监控</option><option value="demo">本地演示</option><option value="history">历史回放</option>
    </Select>
    {(mode==="history"?timeline.frames[0]?.sample:monitor.current)?.restricted&&
      <span className="pm-amber" title="敏感测点不参与动画或数值计算，监控导出也已脱敏">测点已脱敏</span>}
    {mode==="demo" && <>
      <span className="pm-amber pm-demo">模拟数据 · 非现场</span>
      {editable && <button className={write?"pm-record active":"pm-record"} disabled={!monitor.current?.points.length && !write}
        aria-label={write?"停止录制":"录制演示到当前版本"} title={write?"停止录制":"录制演示到 V"+version} onClick={monitor.toggleRecording}>
        <i aria-hidden="true"/>{write?"停止录制":"录制演示"}</button>}
    </>}
    {mode==="history" && <>
      <Select className="pm-record-select" aria-label="历史监控记录" value={range?.id ?? ""} onValueChange={pick}>
        <option value="">选择监控记录</option>
        {records.data?.records.map(r=><option key={r.id} value={r.id}>{recordLabel(r)}</option>)}
      </Select>
      <button title="刷新记录" aria-label="刷新记录" onClick={()=>{pick("");monitor.refresh();}}><Icon name="reset" size={16}/></button>
      {range && original && <>
        <button aria-expanded={editing} className={filtered || editing ? "pm-active" : ""} onClick={()=>toggleRange(range)}>
          <Icon name="clock" size={16}/>{filtered?"已选区间":"时间区间"}</button>
        {!!timeline.frames.length && <button title="导出已载入 JSON" aria-label="导出已载入 JSON"
          onClick={()=>download(monitor.projectId,"monitor-v"+version+"-"+range.source+".json",
            JSON.stringify({projectId:monitor.projectId,version,source:range.source,from:range.from,to:range.to,truncated:!!truncated,
              samples:timeline.frames.map(f=>f.sample)}),"application/json")}><Icon name="export" size={15}/>JSON</button>}
        {editing && <div className="pm-range" role="group" aria-label="回放时间区间">
          <label>开始<input aria-label="监控开始时间" type="datetime-local" step=".001" min={inputTime(original.from)} max={inputTime(original.to)}
            value={start} onChange={e=>setStart(e.target.value)}/></label>
          <label>结束<input aria-label="监控结束时间" type="datetime-local" step=".001" min={inputTime(original.from)} max={inputTime(original.to)}
            value={end} onChange={e=>setEnd(e.target.value)}/></label>
          <button disabled={!valid} className="pm-main" onClick={()=>{
            setRange({...range,from:new Date(start).toISOString(),to:new Date(end).toISOString()});
            edit(false);
          }}>应用区间</button>
          <button onClick={()=>pick(original.id)}>完整时段</button>
          {!valid && <small className="pm-amber">超出记录时段或起止顺序有误</small>}
        </div>}
      </>}
    </>}
  </div>;
}

export function PlaybackDock({player,monitor,snapshot,readings,clipEnd,runId,version}:{
  player:Player;monitor:Monitor;snapshot:ReturnType<typeof useSnapshot>;readings:Reading[];clipEnd?:number;runId?:string;version:number;
}) {
  const {sample,index} = snapshot;
  const {timeline,history} = monitor;
  const duration = clipEnd ?? timeline.duration;
  const canPlay = duration>player.start;
  const source = sample ? names[sample.source] : "仿真";
  function step(direction:number) {
    const time = player.cursor.read();
    if (!history) player.seek(time+direction);
    else {
      const frame = frameAt(timeline.ticks,time);
      const offset = direction===-1 && time>timeline.ticks[frame] ? 0 : direction;
      player.seek(timeline.ticks[frame+offset] ?? (direction===1?duration:0));
    }
  }
  function exportStats() {
    const {frames} = timeline;
    const rows = history ? monitorStats(frames.map(f=>f.sample)) : runStats(readings,player.start,duration);
    const data = statsCsv(rows,monitor.projectId,version,runId ?? monitor.range?.id ?? "",source,
      frames[0]?.sample.at ?? player.start,frames.at(-1)?.sample.at ?? duration,!!monitor.truncated);
    download(runId ?? monitor.projectId,"statistics-v"+version+".csv",data,"text/csv");
  }
  function exportData() {
    const time = player.cursor.read();
    download(runId ?? monitor.projectId,"readings-v"+version+".csv",csv([
      ["版本","来源","记录","时刻","框架","对象ID","设备","指标","读数"],
      ...readings.map(({frame,device,channel,step})=>{
        const value = valueAt(channel,time,step);
        return [version,source,runId ?? monitor.range?.id ?? "",sample?.at ?? time,frame.path,device.id,deviceLabel(device),
          dynamicLabels[channel.kind],typeof value==="number" ? value : String(value ?? "")];
      }),
    ]),"text/csv");
  }
  if (!sample && !canPlay && !readings.length) return null;
  const previous = history ? "上一帧" : "退 1 秒";
  const next = history ? "下一帧" : "进 1 秒";
  const readingTime = sample && new Date(sample.at);
  return <div className="pm-line pm-dock">
    {sample && !history && <button className="pm-main" onClick={monitor.togglePause}>
      <Icon name={monitor.paused?"play":"pause"} size={15}/>{monitor.paused?"恢复监控":"暂停画面"}</button>}
    {canPlay && <>
      <div className="pm-transport">
        <button title={previous} aria-label={previous} onClick={()=>step(-1)}><Icon name="finish" size={17}/></button>
        <button className="pm-main" title={player.playing?"暂停":"播放"} aria-label={player.playing?"暂停":"播放"} onClick={player.toggle}>
          <Icon name={player.playing?"pause":"play"} size={18}/></button>
        <button title={next} aria-label={next} onClick={()=>step(1)}><Icon name="finish" size={17}/></button>
      </div>
      <Select compactOptions aria-label="回放倍速" value={player.speed} onValueChange={speed=>player.setSpeed(Number(speed))}>
        {[.5,1,2,4,8,16,60,240].map(n=><option key={n} value={n}>{n}×</option>)}
      </Select>
      <ReplayTrack player={player} duration={duration} />
    </>}
    {sample && readingTime && <span title={sample.at} className={"pm-sample "+(sample.source==="demo"?"pm-amber":"")}>
      <span>{source}{history?"回放":""}</span>
      <time dateTime={sample.at}>{localClock.format(readingTime)}</time>
      {history && <span>{index+1}/{timeline.frames.length} 帧</span>}
    </span>}
    <span className="pm-total" title="全部框架的有效点位"><b>{readings.length.toLocaleString("zh-CN")}</b> 有效点位</span>
    <div className="pm-downloads">
      <button disabled={!readings.length} aria-label="当前读数 CSV" title="导出当前读数 CSV" onClick={exportData}>
        <Icon name="export" size={15}/>读数</button>
      {(runId && readings.length>0 || history && !!sample) && <button aria-label="区间统计 CSV" title="导出区间统计 CSV" onClick={exportStats}>
        <Icon name="export" size={15}/>统计</button>}
    </div>
  </div>;
}
