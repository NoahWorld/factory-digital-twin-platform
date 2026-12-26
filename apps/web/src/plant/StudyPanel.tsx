import { Select } from "../components/Select";
import { useState } from "react";
import { atTime, SHIFT, type Run } from "./line";
import { consistent, count, evaluateTrial, nameOf, standardFor, trial, type Origin, type ShiftResult } from "./study";
import { downloadReport } from "./studyReport";
import "./study.css";

export function summarizeRun(run:Run):ShiftResult {
  const {out,loaded,inLine}=atTime(run,SHIFT);
  const {placer,aoi,capacity,stop}=run.settings;
  return {runId:"LOCAL-"+[placer,aoi,capacity,stop].join("-"), ...run.recording,
    settings:run.settings,out,loaded,inLine,first:run.finish.unloader[0],
    hourly:Array.from({length:SHIFT/3600},(_,i)=>atTime(run,(i+1)*3600).out)};
}

type Props={current:ShiftResult;choices:ShiftResult[];reference?:ShiftResult;origin:Origin};
export function StudyPanel({current,choices,reference,origin}:Props) {
  const [selected,select]=useState<string>();
  const [value,setValue]=useState("");
  if (!consistent(current)) return <p role="alert">班次数量或整点记录不一致，请检查逐板数据后再导出。</p>;
  const run=trial(current);
  const options=choices.filter(r=>r.runId!==run.runId && consistent(r));
  if (reference && reference.runId!==run.runId && consistent(reference)) options.push(reference);
  const standard=standardFor(current,options);
  const baseId=selected ?? standard?.runId ?? "";
  const row=options.find(r=>r.runId===baseId);
  const base=row && trial(row);
  const target=value===""?undefined:Number(value);
  const valid=target===undefined || (Number.isSafeInteger(target) && target>0 && /^\d+$/.test(value));
  const result=evaluateTrial(run,base,valid?target:undefined);
  const live=origin.source==="Plant 实时";
  return <section className="smt-study" aria-label="班次验证">
    <div className="smt-study-tools">
      <div><small>验证对象　·　{origin.source}</small>
        <strong>{run.name}　{count(run.out)} 块</strong>
        {live && <small>{run.runId}{run.reportSaved && " · 已留档"}</small>}</div>
      <label>对照班次
        <Select aria-label="对照班次" value={base?.runId ?? ""} onValueChange={select}>
          <option value="">仅验证本班</option>
          {options.map(r=><option key={r.runId} value={r.runId}>
            {nameOf(r)} · {count(r.out)} 块{live?" · "+(r===reference?"模型基准":r.runId):""}
          </option>)}
        </Select>
      </label>
      <label>班次产量目标（块）
        <input aria-label="班次产量目标" inputMode="numeric" maxLength={9} value={value}
          onChange={e=>setValue(e.target.value.trim())} aria-invalid={!valid} placeholder="选填"/>
      </label>
      <div className="smt-study-save">
        <button className="smt-cta" disabled={!valid} onClick={()=>downloadReport(run,base,target,origin)}>
          <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M10 2v11m-5-5 5 5 5-5M3 13v4h14v-4"/></svg>导出报告
        </button>
        <small>HTML · 可打印为 PDF</small>
      </div>
    </div>
    <div className="smt-verdict" aria-live="polite">
      <b>验证结论</b>
      <strong data-loss={(result.diff??0)<0}>{base?"相对对照"+result.change:"本班下板 "+count(run.out)+" 块"}</strong>
      {!valid ? <strong role="alert" data-loss>目标请填正整数</strong> :
        result.goal && <strong data-loss={run.out<target!}>{result.goal}</strong>}
      <p>{result.setup}{result.constraint}{result.wip}{result.caution}</p>
      {live && run.reportSaved===false && <small role="alert">自动保存报告失败，可使用「导出报告」下载。</small>}
      {live && run.reportSaved && (target!==undefined || selected!==undefined) &&
        <small>已留档的是原始班次报告。点击「导出报告」可保存当前对照和目标。</small>}
    </div>
  </section>;
}
