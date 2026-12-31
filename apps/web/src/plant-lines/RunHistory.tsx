import { request } from "../api";
import { useCanDelete } from "../auth/DeletionPermission";
import { useNotifications } from "../components/NotificationProvider";
import { filterRuns, isClipValid, type Clip } from "./monitor";
import { useMemo, useState, type ReactNode } from "react";
import { Icon } from "../plant/LineIcon";
import { channelId, durationStates, dynamicText, outletTotal, stateSeconds, type StateSeconds } from "./dynamics";
import { BatchReview } from "./BatchReview";
import "./history.css";
import { Select } from "../components/Select";
import { goodCount, SmtReport } from "./SmtReport";
import { isAllocation } from "./orders";
import { scopeFrames, stripParameter, comparable, compareOutput, deviceLabel, deviceTitle, durationClock, parameterLabel, pending, runSummary, type Frame, type PlantProject, type Result, type Run } from "./model";
import { dateLabel, QueueHint, Status, useResource } from "./Jobs";

type Props = {
  project: PlantProject;
  editable: boolean;
  onRemoved: (id:string, next?:string) => void;
  resultActions: (run: Run) => ReactNode;
  stopRun?: (target: Run) => Promise<void>;
  stopping?: string;
  version: number;
  projectId: string;
  play: (clip: Clip) => void;
  frames: Frame[];
  runs?: Run[];
  error?: string;
  reload: () => void;
  path: string;
  selectedId?: string;
  selectRun: (id: string) => void;
  configure: () => void;
};
const pollRun = ({ run }: { run: Run }) => pending(run);
function scheduleName(run:Run) {
  const cells=run.changes.filter(isAllocation);
  if (cells.length) return (run.changes.some(c=>c.key==="SmtTarget"&&c.value===2)?"完工即停":run.changes.some(c=>c.key==="SmtTarget")?"按订单目标生产":"按投料数量生产")+" · "+cells.reduce((sum,c)=>sum+c.value,0)+" 件";
}
const label = (run: Run) => (run.name || scheduleName(run) || (run.changes.length ? "修改 " + run.changes.length + " 项" : "基线")) +
  " · " + dateLabel(run) + " · " + run.id.slice(-6);
const frameLabel = (frames: Frame[], id: string) => id === "all" ? "全场景" : frames.find(f => f.id === id)?.path ?? id;
function runDuration(seconds: number) {
  // A controller may report zero or a partial second on an early stop.
  if (!Number.isInteger(seconds) || seconds <= 0) return seconds + " 秒";
  return durationClock(seconds) + "（" + seconds + " 秒）";
}
function planName(run: Run, frames: Frame[]) {
  if (run.name) return run.name;
  const schedule=scheduleName(run);
  if(schedule) return schedule;
  if (!run.changes.length) return "基线方案";
  if (run.changes.length > 1) return "修改 " + run.changes.length + " 项参数";
  const change = run.changes[0];
  const device = frames.find(f => f.id === change.frameId)?.objects.find(o => o.id === change.objectId);
  const unit = device?.parameters.find(p => p.key === change.key)?.unit;
  return (device ? deviceLabel(device) : change.objectId) + " · " + parameterLabel(change.key) + " " +
    (change.key === "Number" && change.value === -1 ? "不限" : change.value + (unit ?? ""));
}
function objectLabel(frames: Frame[], frameId: string, id: string) {
  const device = frames.find(f => f.id === frameId)?.objects.find(o => o.id === id);
  return device ? deviceTitle(device) : id;
}

export function RunHistory({ project, editable, onRemoved, resultActions, stopRun, stopping, runs, path, error, reload, selectedId, selectRun, frames, configure, projectId, version, play }: Props) {
  const [filters, showFilters] = useState(false);
  const [query, search] = useState("");
  const [status, setStatus] = useState("");
  const [scope, setScope] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const list = useMemo(() => filterRuns(runs ?? [], query, status, scope, from, to),
    [runs, query, status, scope, from, to]);
  const filtered = !!(query || status || scope || from || to);
  const id = filtered && !list.some(r=>r.id===selectedId) ? list[0]?.id : selectedId ?? list[0]?.id;
  const current = useResource(id ? path + "/" + encodeURIComponent(id) : undefined, pollRun);
  const candidate = current.data?.run;
  const run = candidate && candidate.id === id && candidate.projectId === projectId && candidate.version === version
    ? candidate : undefined;
  return <div className="ph-view">
    {(error || current.error) && <p className="pl-error" role="alert">{error || current.error} 请刷新记录。</p>}
    {runs && !runs.length && !selectedId ? <div className="pl-empty">
      <h3>暂无计算记录</h3>
      <button className="secondary-button" onClick={configure}>返回参数配置</button>
      <button className="pl-link" onClick={reload}>刷新记录</button>
    </div> : <div className="pl-history">
      <aside className="pl-panel ph-records" aria-label="计算记录列表">
        <div className="ph-bar">
          <h3>计算记录</h3>
          <small title="仅显示当前版本最近 100 条记录">V{version} · {runs ? list.length + " 条" : "加载中"}</small>
          <button className="pl-link" aria-expanded={filters} onClick={()=>showFilters(!filters)}>{filtered ? "筛选中" : "筛选"}</button>
          <button className="pl-link" title="刷新记录" aria-label="刷新记录" onClick={() => { reload(); current.reload(); }}>
            <Icon name="reset" size={16} />
          </button>
        </div>
        {filters && <div className="pm-filters">
          <input type="search" aria-label="搜索计算记录" placeholder="搜索名称、编号、对象 ID 或参数" value={query} onChange={e=>search(e.target.value)} />
          <Select aria-label="计算状态" value={status} onValueChange={setStatus}>
            <option value="">全部状态</option><option value="ready">已完成</option><option value="processing">计算中</option>
            <option value="queued">排队中</option><option value="failed">计算失败</option><option value="cancelled">已停止</option>
          </Select>
          <Select aria-label="计算范围" value={scope} onValueChange={setScope}>
            <option value="">全部范围</option>{[...new Set(runs?.map(r=>r.frameId))].map(key=>
              <option key={key} value={key}>{frameLabel(frames,key)}</option>)}
          </Select>
          <details className="ph-dates">
            <summary>{from || to ? (from || "不限") + " 至 " + (to || "不限") : "提交日期"}</summary>
            <div>
              <label>提交起日<input aria-label="提交起日" type="date" max={to} value={from} onChange={e=>setFrom(e.target.value)} /></label>
              <label>提交止日<input aria-label="提交止日" type="date" min={from} value={to} onChange={e=>setTo(e.target.value)} /></label>
            </div>
          </details>
          {filtered && <button className="pl-link" type="button" onClick={()=>{search("");setStatus("");setScope("");setFrom("");setTo("");}}>清除筛选</button>}
        </div>}
        <div className="pl-list">
          {list.map(r => {
            const name = planName(r, frames);
            const location = frameLabel(frames, r.frameId);
            return <button key={r.id} aria-pressed={id === r.id} onClick={() => selectRun(r.id)}>
              <span className="ph-line"><strong title={name}>{name}</strong>
                {r.status!=="ready" ? <Status job={r} run /> : r.saved===false && <span className="ph-draft"
                  title={r.draftUntil ? "临时结果有效至 " + new Date(r.draftUntil).toLocaleString() : undefined}>未保存</span>}
              </span>
              <small className="ph-line" title={location+" · "+r.id}><time>{dateLabel(r)}</time><span>{durationClock(r.seconds)}</span></small>
            </button>;
          })}
        </div>
      </aside>
      <section key={id} className="pl-panel pl-result" aria-label="计算结果">
        {!current.error && !run && <p role="status">{candidate ? "记录与当前项目或版本不符，已停止加载。" : filtered && !id ? "没有符合条件的记录。" : "正在读取计算记录…"}</p>}
        {run && <>
          <div className="ph-header">
            <RecordTitle run={run} title={planName(run,frames)} path={path} editable={editable && !error && !current.error}
              renamed={() => { search(""); selectRun(run.id); current.reload(); reload(); }}
              removed={() => onRemoved(run.id, list.find(item=>item.id!==run.id)?.id)}>
              {run.status !== "ready" && <Status job={run} run />}
            </RecordTitle>
            <div className="ph-meta">
              <span>{frameLabel(frames, run.frameId)}</span>
              <span title={runDuration(run.seconds)}>计划时长 {durationClock(run.seconds)}</span>
              <time>{dateLabel(run)}</time>
              <details><summary>编号 {run.id.slice(-6)}</summary><span>任务编号 {run.id}</span></details>
            </div>
            {resultActions(run)}
          </div>
          {run.live && pending(run) && stopRun && <button className="secondary-button" disabled={!!stopping}
            onClick={async () => { await stopRun(run); current.reload(); }}>
            {stopping === run.id ? "停止中…" : "停止计算"}
          </button>}
          {run.status === "queued" && <QueueHint job={run} />}
          {pending(run) && <div className="pl-track" aria-hidden="true"><span /></div>}
          {run.message && run.status !== "ready" && <p className={run.status === "failed" && run.stage !== "cancelled" ? "pl-error" : "pl-note"} role="status">{run.message}</p>}
          {run.status === "ready" && run.result && <BatchReview project={project} run={run} />}
          {run.status === "ready" && (run.result ?
            <Comparison path={path} frames={frames} run={run} candidates={(runs ?? []).filter(r => comparable(run, r))} play={play} />
            : <p className="pl-warning">服务端未返回计算结果，请刷新记录。</p>)}
          {run.status !== "ready" && !!run.changes.length && <Changes run={run} frames={frames} />}
        </>}
      </section>
    </div>}
  </div>;
}

function RecordTitle({run,title,path,editable,renamed,removed,children}: {
  run: Run; title: string; path: string; editable: boolean; renamed: () => void; removed: () => void; children: ReactNode;
}) {
  const canDelete = useCanDelete() && run.changes.length > 0;
  const notify = useNotifications();
  const [mode, setMode] = useState<"rename"|"delete">();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const writable = editable && !pending(run) && run.revision !== undefined;
  const removing = mode === "delete";
  async function submit() {
    if (!writable || busy || !mode || (removing ? !canDelete : !name.trim())) return;
    const url = path + "/" + encodeURIComponent(run.id);
    setBusy(true);
    try {
      if (removing) {
        const response = await request<{id:string;deleted:boolean}>(url+"?revision="+run.revision,{method:"DELETE"});
        if (response.id !== run.id || !response.deleted) throw new Error("删除未确认，请刷新记录。");
        removed();
        notify.success("计算记录已删除。");
      } else {
        const response = await request<{id:string;name:string}>(url+"/name",{
          method:"PUT", body:JSON.stringify({name:name.trim(),revision:run.revision}),
        });
        if (response.id !== run.id || !response.name) throw new Error("改名未确认，请刷新记录。");
        renamed();
        notify.success("记录名称已更新。");
      }
      setMode(undefined);
    } catch (reason) { notify.error(reason); }
    finally { setBusy(false); }
  }
  if (writable && mode && (!removing || canDelete)) return <form className="pl-actions ph-edit"
    onSubmit={e=>{e.preventDefault();void submit();}} onKeyDown={e=>{if(e.key==="Escape" && !busy)setMode(undefined);}}>
    {removing ? <span role="alert">删除「{title}」（{run.id.slice(-6)}）及其回放数据？删除后无法恢复。</span> :
      <input aria-label="记录名称" autoFocus onFocus={e=>e.target.select()} disabled={busy} required maxLength={64}
        placeholder="输入记录名称" value={name} onChange={e=>setName(e.target.value)}/>}
    <button type="button" disabled={busy} onClick={()=>setMode(undefined)}>取消</button>
    <button type="submit" className={removing?"ph-remove":""} disabled={busy || (!removing && !name.trim())}>
      {busy?"处理中…":removing?"确认删除":"确认改名"}
    </button>
  </form>;
  return <div className="pl-actions ph-title"><h3>{title}</h3>
    {writable && <>
      <button title="重命名记录" aria-label="重命名记录" onClick={()=>{setName(title.slice(0,64));setMode("rename");}}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
          <path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4M13 21h8"/>
        </svg>
      </button>
      {canDelete && <button className="ph-remove" title="删除记录" aria-label="删除记录" onClick={()=>setMode("delete")}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
          <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>
        </svg>
      </button>}
    </>}
    {children}
  </div>;
}

function ClipPicker({run,play}: { run: Run; play: Props["play"] }) {
  const [range, setRange] = useState(false);
  const [start,setStart] = useState("0");
  const limit=run.result?.scopes[0]?.completedAt ? run.result.scopes[0].seconds : run.seconds;
  const [end,setEnd] = useState(String(limit));
  const summary = runSummary(run);
  if (!summary?.complete) return <p className="pl-warning">本次仿真提前结束，无法回放完整记录。</p>;
  if (!summary.replay.length && !summary.dynamics.length) return <p className="pl-note">该记录未采集轨迹或运行数据，仅可查阅结果。</p>;
  const valid = !!start && !!end && isClipValid(run,+start,+end);
  return <div className="pm-line pm-picker">
    <button type="button" className="ph-range" aria-expanded={range} onClick={()=>setRange(!range)}>
      <Icon name="clock" size={14}/> {range || (+start===0 && +end===limit) ? "回放区间" : start+"–"+end+" 秒"}
    </button>
    {range && <>
    <label>起始秒<input type="number" value={start} step="any" min="0" max={limit} onChange={e=>setStart(e.target.value)} /></label>
    <label>结束秒<input type="number" value={end} step="any" min="0" max={limit} onChange={e=>setEnd(e.target.value)} /></label></>}
    <button type="button" className="pm-main" title="回放时保留当前配置草稿" disabled={!valid} onClick={()=>play({run,start:+start,end:+end})}><Icon name="play" size={15}/>回放此记录</button>
    {!valid && <small role="alert">请在仿真时长内选择有效起止时间</small>}
  </div>;
}

type Scope = Result["scopes"][number];

// Aggregate only within one controller. Comparing totals also requires identical outlet sets.
function Score({ scope, base }: { scope: Scope; base?: Result }) {
  const other = base?.scopes.find(s => s.frameId === scope.frameId && s.seconds === scope.seconds);
  const match = base && other && other.outputs.length === scope.outputs.length &&
    scope.outputs.every(o => compareOutput(base, scope, o));
  const current = scope.smtLines ? BigInt(goodCount(scope.smtLines)) : outletTotal(scope.outputs);
  const reference = match && other && !!scope.smtLines===!!other.smtLines ?
    (other.smtLines ? BigInt(goodCount(other.smtLines)) : outletTotal(other.outputs)) : undefined;
  const diff = reference === undefined ? undefined : current - reference;
  const percent = diff !== undefined && reference ? Number(diff) / Number(reference) : undefined;
  return <div className="ph-score">
    <div>
      <small>{scope.smtLines ? "良品合计" : scope.outputs.length > 1 ? "出口合计" : "本次产出"}</small>
      <b>{current.toLocaleString("zh-CN")}</b>
      {!scope.smtLines && scope.outputs.length > 1 && <small>{scope.outputs.length} 处 · 未去重</small>}
    </div>
    {base && <>
      <div><small>{scope.smtLines ? "对照良品" : scope.outputs.length > 1 ? "对照合计" : "对照产出"}</small><b>{reference?.toLocaleString("zh-CN") ?? "—"}</b></div>
      <div>
        <small>{scope.outputs.length > 1 ? "合计变化" : "产出变化"}</small>
        <b className={diff && diff > 0 ? "ph-up" : diff && diff < 0 ? "ph-down" : undefined}>
          {diff === undefined ? "—" : (diff > 0 ? "+" : "") + diff.toLocaleString("zh-CN")}
        </b>
        {percent !== undefined && <span>{percent.toLocaleString("zh-CN", { style:"percent", maximumFractionDigits:1,signDisplay:"exceptZero" })}</span>}
        {diff === undefined && <small>出口或时长不匹配</small>}
      </div>
    </>}
  </div>;
}

function Comparison({ run, candidates, path, frames, play }: {
  run: Run; candidates: Run[]; path: string; frames: Frame[]; play: Props["play"];
}) {
  const report=run.result?.scopes.find(s=>s.smtLines?.length);
  const [tab, setTab] = useState(report?"产能瓶颈分析":"设备时长");
  const [baseId, setBase] = useState(candidates.find(r => !r.changes.length)?.id ?? "");
  const record = useResource(baseId ? path + "/" + encodeURIComponent(baseId) : undefined, pollRun);
  const baseRun = record.data?.run;
  const base = baseRun && baseRun.id === baseId && comparable(run, baseRun) ? baseRun.result : undefined;
  if (!run.result) return null;
  const { scopes, warnings } = run.result;
  const single = scopes.length === 1 && (scopes[0].seconds === run.seconds || scopes[0].completedAt!=null) && scopes[0].outputs.length > 0;
  const notes = [...new Set([...warnings, ...(base?.warnings ?? [])])];
  return <>
    <div className="pl-compare">
      <strong>对照方案</strong>
      {candidates.length ? <Select value={baseId} aria-label="对照记录" onValueChange={setBase}>
        <option value="">仅查看本次</option>
        {candidates.map(r => <option key={r.id} value={r.id}>{label(r)}</option>)}
      </Select> : <small>暂无相同范围和时长的记录</small>}
      <ClipPicker run={run} play={play} />
    </div>
    {record.error && <p className="pl-error">{record.error} <button className="pl-link" onClick={record.reload}>重试</button></p>}
    {baseId && !record.error && !base && <p className="pl-note">{baseRun ? "对照记录缺少可比结果。" : "正在读取对照记录…"}</p>}
    {single && <Score scope={scopes[0]} base={base} />}
    <div className="ph-tabs" role="group" aria-label="结果视图">
      {[...(report?["产能瓶颈分析"]:[]),"设备时长","出口明细","参数变化","运行信息"].map(name=>
        <button type="button" key={name} aria-pressed={tab===name} onClick={()=>setTab(name)}>{name}</button>)}
    </div>
    {tab==="产能瓶颈分析" && report?.smtLines && <SmtReport runId={run.id} completedAt={report.completedAt} limit={run.seconds} until={run.changes.some(c=>c.key==="SmtTarget"&&c.value===2)} target={run.changes.some(c=>c.key==="SmtTarget")} lines={report.smtLines} frames={frames} seconds={report.seconds}/>}
    {tab==="设备时长" && scopes.map(scope=><DeviceTimes key={scope.frameId} scope={scope}
      selected={run.frameId} frames={frames} multiple={scopes.length>1} base={base}
      reduced={notes.some(n=>n.includes("精简采样"))}/>)}
    {tab==="运行信息" && <>
    <p className="pl-note">{frameLabel(frames,run.frameId)} · 任务编号 {run.id}</p>
    {(!!notes.length || (run.message && run.message !== "仿真完成")) && <details open className="ph-notices">
      <summary>{notes.length ? "运行提示 · " + notes.length : "运行信息"}</summary>
      {run.message && <p>{run.message}</p>}
      {notes.map(note => <p key={note}>{base && (warnings.includes(note) ?
        (base.warnings.includes(note) ? "两次运行" : "本次") : "对照记录") + " · "}{note}</p>)}
    </details>}
    {scopes.map(s=><p key={s.frameId}>{frameLabel(frames,s.frameId)} · 实际运行 {runDuration(s.seconds)}</p>)}
    </>}
    {!scopes.length && <p className="pl-note">没有返回可展示的计算范围。</p>}
    {tab==="出口明细" && scopes.map(scope => <section key={scope.frameId}>
      <div className="pl-actions"><strong>{frameLabel(frames, scope.frameId)}</strong>
        <small title={runDuration(scope.seconds)}>实际运行 {Number.isInteger(scope.seconds) ? durationClock(scope.seconds) : runDuration(scope.seconds)}</small>
      </div>
      {!single && scope.outputs.length > 1 && scope.seconds === run.seconds && <Score scope={scope} base={base} />}
      {scope.outputs.length ? <div className="pl-table-wrap">
        <table><thead><tr><th>出口计数点</th><th>本次计数</th>{base && <><th>对照计数</th><th>变化</th></>}</tr></thead>
          <tbody>{scope.outputs.map(o => {
            const diff = base && compareOutput(base, scope, o);
            return <tr key={JSON.stringify([o.frameId, o.objectId])}>
              <th>{objectLabel(frames, o.frameId, o.objectId)}{scope.frameId !== o.frameId && <small>{frameLabel(frames, o.frameId)}</small>}</th>
              <td><b>{o.count}</b></td>
              {base && <><td>{diff?.original ?? "—"}</td><td className={diff && diff.delta > 0 ? "ph-up" : diff && diff.delta < 0 ? "ph-down" : undefined}>
                {diff ? (diff.delta > 0 ? "+" : "") + diff.delta : "—"}</td></>}
            </tr>;
          })}</tbody>
        </table>
      </div> : <p className="pl-note">该范围未返回出口计数点，无法确定产出数量。</p>}
    </section>)}
    {tab==="参数变化" && <>
      <Changes run={run} frames={frames} />
      {base && baseRun && <><strong>对照方案</strong><Changes run={baseRun} frames={frames} /></>}
    </>}
  </>;
}

function Changes({ run, frames }: { run: Run; frames: Frame[] }) {
  return <section>
    <strong>{run.changes.some(isAllocation)?'排产与参数':'参数修改'} · {run.changes.length}</strong>
    {run.changes.length ? <div className="pl-table-wrap">
      <table>
        <thead><tr><th>设备</th><th>参数</th><th>原始值</th><th>仿真值</th></tr></thead>
        <tbody>{run.changes.map((item, i) => {
          const frame = frames.find(f => f.id === item.frameId);
          const device = frame?.objects.find(o => o.id === item.objectId);
          if(item.key==="SmtTarget")return <tr key={i}><th>{frame?.name}</th><td>执行模式</td>
            <td>按投料数量生产</td><td>{item.value===2?"按订单目标生产 · 完工即停":"按订单目标生产"}</td></tr>;
          if(isAllocation(item))return <tr key={i}><th>{frame?.name}</th><td>{item.key.slice(3)} 排产</td>
            <td>—</td><td>{item.value} 件</td></tr>;
          if(item.key==="BehaviorProgram")return <tr key={i}><th>Plant 行为树</th><td>{frame?.name}</td>
            <td>{item.slots?.length} 个变量</td><td>{item.steps?.length} 个节点</td></tr>;
          if(item.key==="BehaviorFlow"&&item.steps?.[0]?.kind==="waitCount")return <tr key={i}><th>{device?deviceTitle(device):item.objectId}</th>
            <td>累计出货达标后停止投料</td><td>—</td>
            <td>{objectLabel(frames,item.frameId,item.outletId!)} ≥ {item.value} 件</td></tr>;
          if(item.key==="BehaviorFlow")return <tr key={i}><th>{device?deviceTitle(device):item.objectId}</th>
            <td>单件上料 → 等待出货</td><td>—</td>
            <td>{objectLabel(frames,item.frameId,item.outletId!)} · 最多 {item.value} 件</td></tr>;
          const parameter = device?.parameters.find(p => p.key === item.key);
          return <tr key={i}>
            <th>{device ? deviceTitle(device) : item.objectId}<small>{frame?.path ?? item.frameId}</small></th>
            <td>{parameterLabel(item.key)}</td><td>{parameter?.value ?? "—"} {parameter?.unit}</td><td>{item.value} {parameter?.unit}</td>
          </tr>;
        })}</tbody>
      </table>
    </div> : <p className="pl-note">按源文件运行的基线方案。</p>}
  </section>;
}

const secondsText = (n: number) => n.toLocaleString("zh-CN", {maximumFractionDigits: 3}) + " s";
const changeText = (n: number) => (n > 0 ? "+" : "") + secondsText(n);

function stateIndex(scope?: Scope) {
  return new Map(scope?.dynamics?.channels.filter(c => c.kind === "state")
    .map(c => [channelId(c), stateSeconds(c, scope.seconds)]));
}

function DurationBar({ times, end, name }: { times: StateSeconds; end: number; name: string }) {
  const label = name + " · 作业 " + secondsText(times.working) + " · 阻塞 " + secondsText(times.blocked)
    + " · 其他 " + secondsText(Math.max(0,end - times.working - times.blocked));
  return <span className="ph-duration" role="img" aria-label={label} title={label}>
    <i className="ph-work" style={{width: 100 * times.working / end + "%"}}/>
    <i className="ph-block" style={{width: 100 * times.blocked / end + "%"}}/>
  </span>;
}

function DeviceTimes({ frames, selected, scope, base, multiple, reduced }: {
  frames: Frame[]; selected: string; scope: Scope; base?: Result; multiple: boolean; reduced: boolean;
}) {
  const [expanded, expand] = useState("");
  const [sort, order] = useState<"working" | "blocked">();
  const other = base?.scopes.find(s => s.frameId === scope.frameId && s.seconds === scope.seconds);
  const rows = useMemo(() => {
    const current = stateIndex(scope), reference = stateIndex(other);
    const allowed = new Set(scopeFrames(frames, selected));
    const items = scopeFrames(frames, scope.frameId).filter(f => allowed.has(f)).flatMap(frame =>
      frame.objects.filter(d => stripParameter(d)).map(device => {
        const id = channelId({frameId:frame.id, objectId:device.id, kind:"state"});
        return { id, device, frame, times:current.get(id), original:reference.get(id) };
      }));
    if (sort) items.sort((a,b) => (b.times?.[sort] ?? -1) - (a.times?.[sort] ?? -1));
    return items;
  }, [frames, selected, scope, other, sort]);
  const step = scope.dynamics?.step, prior = other?.dynamics?.step;
  const measured = rows.some(r=>r.times);
  return <section className="ph-times" aria-label="可调设备时长">
    {multiple && <strong>{frameLabel(frames,scope.frameId)}</strong>}
    {!rows.length ? <p className="pl-note">该范围没有可调设备。</p> : !measured ?
      <p className="pl-note">本次缺少完整设备状态采样，无法统计时长。可重新计算后查看。</p> : <>
      <div className="ph-legend">
        <span><i className="ph-work"/>作业</span><span><i className="ph-block"/>阻塞</span><span><i/>其他状态</span>
        <small>按 {step} 秒采样估算{prior && prior!==step ? " · 对照采样 "+prior+" 秒" : ""}
          {other && prior ? " · 第二行为较对照的变化" : ""}</small>
      </div>
      {reduced && <p className="pl-warning">采样已精简，短时状态可能遗漏。</p>}
      {base && (!other || !prior) && <p className="pl-note">{!other ? "对照范围或实际时长不同" : "对照记录缺少状态采样"}，仅展示本次时长。</p>}
      <div className="ph-equipment">
        <div className="ph-time-row ph-time-head">
          <span>可调设备 · {rows.length}</span><span>时间分布</span>
          {(["working","blocked"] as const).map(k=><button key={k} aria-pressed={sort===k}
            title={sort===k?"恢复设备顺序":"按时长从高到低排序"} onClick={()=>order(sort===k ? undefined : k)}>
            {k==="working"?"作业时长":"阻塞时长"} {sort===k?"↓":"↕"}
          </button>)}<span>作业率</span>
        </div>
        {rows.map(({id,device,frame,times,original})=>{
          const name = deviceLabel(device);
          const open = expanded===id;
          return <div key={id} className="ph-device">
            <button className="ph-time-row" aria-expanded={open} disabled={!times}
              title={frame.path+" · "+deviceTitle(device)} onClick={()=>expand(open?"":id)}>
              <span className="ph-equipment-name"><span aria-hidden="true">{open?"▾":"▸"}</span>{name}</span>
              {times ? <>
                <DurationBar times={times} name={name} end={scope.seconds}/>
                {(["working","blocked"] as const).map(k=><span key={k}>{secondsText(times[k])}
                  {prior && <small>{original ? changeText(times[k]-original[k]) : "—"}</small>}</span>)}
                <span>{(100*times.working/scope.seconds).toFixed(1)}%</span>
              </> : <span className="ph-no-times">未采集</span>}
            </button>
            {open && times && <div className="ph-breakdown">
              <small>{frame.path} · {deviceTitle(device)} · 实际运行 {secondsText(scope.seconds)}</small>
              <div className="pl-table-wrap"><table>
                <thead><tr><th>状态</th>{durationStates.map(k=><th key={k}>{dynamicText("state",k)}</th>)}</tr></thead>
                <tbody>
                  <tr><th>本次</th>{durationStates.map(k=><td key={k}>{secondsText(times[k])}</td>)}</tr>
                  {other && <><tr><th>对照</th>{durationStates.map(k=><td key={k}>{original ? secondsText(original[k]) : "—"}</td>)}</tr>
                    <tr><th>变化</th>{durationStates.map(k=><td key={k}>{original ? changeText(times[k]-original[k]) : "—"}</td>)}</tr></>}
                </tbody>
              </table></div>
            </div>}
          </div>;
        })}
      </div>
    </>}
  </section>;
}
