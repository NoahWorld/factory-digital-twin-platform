import { useMemo, useState, useSyncExternalStore } from "react";
import { bottlingTemplate, reviewBatch } from "../behavior/bottling";
import { batchHref, batchScope, batchTarget, batchValues, bottlingFrame, continuous, counters, hasDynamicFeed, metersFor, missing } from "../behavior/batch-source";
import type { Frame, PlantProject, Run } from "./model";
import type { Player } from "./Trial";
import "./batch-review.css";

type Props = { project: PlantProject; run?: Run; player?: Player };

export function BatchReview({project,run,player}:Props) {
  const frame = useMemo(()=>bottlingFrame(project),[project]);
  if (!frame || (run && (run.projectId !== project.id || run.version !== project.version ||
      (run.frameId !== "all" && run.frameId !== frame.id)))) return null;
  if (!run || run.status === "failed") return <div className="br-card br-empty">
    <strong>行为树 · 批次复核</strong><small>完成仿真后自动复核投入、在制与出货。</small>
  </div>;
  return <Review key={run.id} frame={frame} run={run} player={player}/>;
}

const idle = () => () => {};
function Review({frame,run,player}:{frame:Frame;run:Run;player?:Player}) {
  const [final,setFinal] = useState(false);
  const live = !!player?.live;
  const scope = live ? player.scope : batchScope(frame,run);
  const canFollow = !!player?.enabled && !!scope;
  const following = canFollow && (!final || live);
  const cursor = following && !live ? player?.cursor : undefined;
  // Only this small card subscribes. Never read a future sample during playback.
  const time = useSyncExternalStore(cursor?.subscribe ?? idle,()=>cursor ? Math.floor(cursor.read()) : null);
  const at = live ? scope?.seconds : time ?? scope?.seconds;
  const target = useMemo(()=>batchTarget(frame,run),[frame,run]);
  const tree = useMemo(()=>target && target > 0 ? bottlingTemplate(target) : null,[target]);
  const meters = useMemo(()=>scope && metersFor(frame,scope),[frame,scope]);
  const counts = at !== undefined ? batchValues(meters,at) : undefined;
  const waiting = counts?.在制===1 && counts.投入===counts.出货+1 && run.changes.some(change=>
    change.frameId===frame.id && change.key==="BehaviorFlow" && change.steps?.[0]?.kind!=="waitCount" &&
    frame.objects.some(o=>o.id===change.objectId && o.name==="EmptyBottles") &&
    frame.objects.some(o=>o.id===change.outletId && o.name==="Dispatch"));
  const verdict = useMemo(()=>tree && counts ? reviewBatch(tree,counts) : undefined,
    [tree,counts?.投入,counts?.在制,counts?.出货]);
  const note = !scope ? (run.status === "ready" ? "本次仿真未完整运行" : "等待 Plant 返回仿真采样") :
    hasDynamicFeed(frame,run) ? "本次由行为树控制投料，按实际采样统计。" :
    target === -1 ? continuous : target === 0 ? "投料数量为 0，本次不安排投料。" : !target ? "未找到本次投料数量" : !counts ? missing : undefined;
  const link = !live && run.status === "ready" && verdict && scope &&
    batchHref(run,time === scope.seconds ? null : time);
  return <section className="br-card" aria-label="行为树批次复核">
    <div className="br-head">
      <strong>行为树 · 批次复核</strong>
      {link && <a href={link} target="_blank" rel="noopener" title={run.saved === false ?
        "本次结果尚未保存，建议保存结果后再长期引用" : "在新窗口打开当前时刻的行为树"}>调试规则 ↗</a>}
    </div>
    <div className="br-meta">
      <span>{live ? "实时采样" : following ? "回放" : "记录终点"}{at !== undefined && " "+Number(at.toFixed(2))+" s"}
        {tree && " · 目标 "+target+" 瓶"}</span>
      {canFollow && !live && <button type="button" onClick={()=>setFinal(!final)}>{final ? "跟随回放" : "看终点"}</button>}
    </div>
    {counts && <dl>{counters.map(key=><div key={key}><dt>{key}</dt><dd>{counts[key]}</dd></div>)}</dl>}
    {verdict ? <div className="br-result" data-tone={verdict.tone}>
      {waiting && verdict.tone==="pending" ? <><b>等待第 {counts.投入} 瓶出货</b><small>已暂停上料</small></> :
        <><b>{verdict.title}</b><small>{verdict.detail}</small></>}
    </div> : <small>{note}</small>}
  </section>;
}
