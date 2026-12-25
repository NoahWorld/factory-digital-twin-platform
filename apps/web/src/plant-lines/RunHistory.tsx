import { useState } from "react";
import { Select } from "../components/Select";
import { comparable, compareOutput, deviceTitle, durationClock, parameterLabel, pending, type Frame, type Run } from "./model";
import { dateLabel, QueueHint, Status, useResource } from "./Jobs";

type Props = {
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
const label = (run: Run) => (run.changes.length ? "修改 " + run.changes.length + " 项" : "基线") +
  " · " + dateLabel(run) + " · " + run.id.slice(-6);
const frameLabel = (frames: Frame[], id: string) => id === "all" ? "全场景" : frames.find(f => f.id === id)?.path ?? id;
function runDuration(seconds: number) {
  // A controller may report zero or a partial second on an early stop.
  if (!Number.isInteger(seconds) || seconds <= 0) return seconds + " 秒";
  return durationClock(seconds) + "（" + seconds + " 秒）";
}
function objectLabel(frames: Frame[], frameId: string, id: string) {
  const device = frames.find(f => f.id === frameId)?.objects.find(o => o.id === id);
  return device ? deviceTitle(device) : id;
}

export function RunHistory({ runs, path, error, reload, selectedId, selectRun, frames, configure }: Props) {
  const id = selectedId ?? runs?.[0]?.id;
  const current = useResource(id ? path + "/" + encodeURIComponent(id) : undefined, pollRun);
  const run = current.data?.run;
  return <>
    <div className="pl-bar">
      <span className="pl-note">当前版本最近 100 条计算记录 · 可对比相同范围和时长的记录。</span>
      <div className="pl-spacer" />
      <button className="secondary-button" onClick={() => { reload(); current.reload(); }}>刷新记录</button>
    </div>
    {(error || current.error) && <p className="pl-error" role="alert">{error || current.error} 请刷新记录。</p>}
    {runs && !runs.length && !selectedId ? <div className="pl-empty">
      <h3>当前版本还没有计算记录</h3>
      <p>先按源文件运行一次基线方案，再调整参数对比结果。</p>
      <button className="secondary-button" onClick={configure}>返回参数配置</button>
    </div> : <div className="pl-history">
      <aside className="pl-panel pl-list" aria-label="计算记录列表">
        {runs?.map(r => <button key={r.id} aria-pressed={id === r.id} onClick={() => selectRun(r.id)}>
          <div className="pl-actions"><strong>{r.changes.length ? "修改 " + r.changes.length + " 项" : "基线方案"}</strong>
            <div className="pl-spacer" /><Status job={r} run /></div>
          <span>{frameLabel(frames, r.frameId)} · {durationClock(r.seconds)}</span>
          <small>{dateLabel(r)} · {r.id.slice(-6)}</small>
        </button>)}
      </aside>
      <section className="pl-panel pl-result">
        {!current.error && !run && <p role="status">正在读取计算记录…</p>}
        {run && <>
          <div className="pl-actions">
            <h3>{frameLabel(frames, run.frameId)}</h3><Status job={run} run />
            <div className="pl-spacer" /><small>计划时长 {runDuration(run.seconds)} · {dateLabel(run)}</small>
          </div>
          <small>任务编号 {run.id}</small>
          {run.status === "queued" && <QueueHint job={run} />}
          {pending(run) && <div className="pl-track" aria-hidden="true"><span /></div>}
          {run.message && <p className={run.status === "failed" ? "pl-error" : "pl-note"} role="status">{run.message}</p>}
          {run.status === "ready" && (run.result ?
            <Comparison key={run.id} path={path} frames={frames} run={run} candidates={(runs ?? []).filter(r => comparable(run, r))} />
            : <p className="pl-warning">服务端未返回计算结果，请刷新记录。</p>)}
          <Changes run={run} frames={frames} />
        </>}
      </section>
    </div>}
  </>;
}

function Comparison({ run, candidates, path, frames }: { run: Run; candidates: Run[]; path: string; frames: Frame[] }) {
  const [baseId, setBase] = useState(candidates.find(r => !r.changes.length)?.id ?? "");
  const record = useResource(baseId ? path + "/" + encodeURIComponent(baseId) : undefined, pollRun);
  const baseRun = record.data?.run;
  const base = baseRun && comparable(run, baseRun) ? baseRun.result : undefined;
  if (!run.result) return null;
  return <>
    <div className="pl-compare"><strong>结果对比</strong>
      {candidates.length ? <Select value={baseId} aria-label="对照记录" onValueChange={setBase}>
        <option value="">仅查看本次</option>
        {candidates.map(r => <option key={r.id} value={r.id}>{label(r)}</option>)}
      </Select> : <small>暂无可对照的记录。</small>}
    </div>
    {record.error && <p className="pl-error">{record.error} <button className="pl-link" onClick={record.reload}>重试</button></p>}
    {baseId && !record.error && !base && <p className="pl-note">{baseRun ? "对照记录缺少可比结果。" : "正在读取对照记录…"}</p>}
    {run.result.warnings.map((w, i) => <p className="pl-warning" key={i}>{w}</p>)}
    {base?.warnings.map((w, i) => <p className="pl-warning" key={i}>对照记录 · {w}</p>)}
    {!run.result.scopes.length && <p className="pl-note">没有返回可展示的计算范围。</p>}
    {run.result.scopes.map(scope => <section key={scope.frameId}>
      <div className="pl-actions"><strong>{frameLabel(frames, scope.frameId)}</strong><small>实际运行 {runDuration(scope.seconds)}</small></div>
      {scope.outputs.length ? <div className="pl-table-wrap">
        <table><thead><tr><th>出口计数点</th><th>本次计数</th>{base && <><th>对照计数</th><th>变化</th></>}</tr></thead>
          <tbody>{scope.outputs.map(o => {
            const diff = base && compareOutput(base, scope, o);
            return <tr key={JSON.stringify([o.frameId, o.objectId])}>
              <th>{objectLabel(frames, o.frameId, o.objectId)}<small>{frameLabel(frames, o.frameId)}</small></th>
              <td><b>{o.count}</b></td>
              {base && <><td>{diff?.original ?? "—"}</td><td>{diff ? (diff.delta > 0 ? "+" : "") + diff.delta : "—"}</td></>}
            </tr>;
          })}</tbody>
        </table>
      </div> : <p className="pl-note">该范围未返回出口计数点，无法确定产出数量。</p>}
    </section>)}
    {base && <small>仅对比实际运行时长、控制器和出口均相同的计数。缺少可比数据时显示「—」。</small>}
    {base && baseRun && <details><summary>对照记录的参数</summary><Changes run={baseRun} frames={frames} /></details>}
  </>;
}

function Changes({ run, frames }: { run: Run; frames: Frame[] }) {
  return <section>
    <strong>参数修改 · {run.changes.length}</strong>
    {run.changes.length ? <div className="pl-table-wrap">
      <table>
        <thead><tr><th>设备</th><th>参数</th><th>原始值</th><th>仿真值</th></tr></thead>
        <tbody>{run.changes.map((item, i) => {
          const frame = frames.find(f => f.id === item.frameId);
          const device = frame?.objects.find(o => o.id === item.objectId);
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
