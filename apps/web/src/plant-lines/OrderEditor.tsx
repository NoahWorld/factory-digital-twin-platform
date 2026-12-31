import { useState, type FormEvent } from "react";
import { Select } from "../components/Select";
import { Icon } from "../plant/LineIcon";
import { controllerFor, deviceTitle, durationClock, parameterLabel, scopeFrames, type Frame, type PlantProject, type Run } from "./model";
import { dateLabel } from "./Jobs";
import { isAllocation, findDevice, importedValues, sourceKinds, toDateInput, wholeNumber, type Plan, type Order, type OrderInput } from "./orders";

export const frameName = (frames: Frame[], id: string) =>
  id === "all" ? "全场景" : frames.find(f => f.id === id)?.path ?? id;
export const runName = (r: Run) =>
  (r.name || (r.changes.length ? "修改 " + r.changes.length + " 项" : "基线方案")) + " · " + dateLabel(r) + " · " + r.id.slice(-6);

export function PlanChanges({ plan, frames }: {plan: Plan; frames: Frame[]}) {
  const rows=plan.changes.filter(isAllocation);
  if (rows.length) return <>
    <div className="ord-matrix"><table><thead><tr><th>产品</th><th>line1</th><th>line2</th></tr></thead>
      <tbody>{[...new Set(rows.map(c=>c.key))].sort((a,b)=>Number(a.slice(4))-Number(b.slice(4))).map(key=>
        <tr key={key}><th>{key.slice(3)}</th>{["line1","line2"].map(name=><td key={name}>
          {rows.find(r=>r.key===key && frames.some(f=>f.id===r.frameId && f.name===name))?.value??0}</td>)}</tr>)}</tbody>
    </table></div>
    <PlanChanges frames={frames} plan={{...plan,changes:plan.changes.filter(c=>!isAllocation(c))}}/>
  </>;
  if (!plan.changes.length) return <p className="ord-hint">沿用 SPP 原始设备参数</p>;
  return <details className="ord-diff"><summary>查看 {plan.changes.length} 项设备参数修改</summary>
    {plan.changes.map(c => {
      const device = findDevice(frames,c);
      const before = device?.parameters.find(p => p.key === c.key);
      return <div key={[c.frameId,c.objectId,c.key].join("/")}>
        <span title={frameName(frames,c.frameId)}>{device ? deviceTitle(device) : c.objectId} · {parameterLabel(c.key)}</span>
        <b>{before?.value ?? "—"} → {c.value} {before?.unit}</b>
      </div>;
    })}
  </details>;
}

type Props = {
  project: PlantProject; order?: Order; useCurrent?: boolean; current?: Plan; runs: Run[];
  busy: boolean; cancel: () => void; save: (data: OrderInput) => void;
};

export function OrderEditor({ project, order, useCurrent, current, runs, busy, cancel, save }: Props) {
  const frames = project.frames ?? [];
  const sources = (project.orderSources ?? []).filter(s => s.rows.length);
  const [source, setSource] = useState("");
  const [row, setRow] = useState("");
  const [referenceFilter, setReferenceFilter] = useState("");
  const [outletFilter, setOutletFilter] = useState("");
  const table = source ? sources[Number(source)] : undefined;
  const records = table?.rows.map((r,i)=>({id:String(i), title:r.reference+(r.line ? " · "+r.line : "")+" · "+r.quantity+" 件"}))
    .filter(r=>r.title.toLowerCase().includes(referenceFilter.trim().toLowerCase())) ?? [];
  const [number, setNumber] = useState(order?.number ?? "");
  const [quantity, setQuantity] = useState(order ? String(order.quantity) : "");
  const [dueAt, setDueAt] = useState(toDateInput(order?.dueAt));
  const [note, setNote] = useState(order?.note ?? "");
  const options = [
    ...(order ? [{id: "saved", label: "订单已存方案", plan: order}] : []),
    ...(current ? [{id: "current", label: "当前编辑参数", plan: current}] : []),
    ...["all", ...frames.filter(f => controllerFor(frames, f.id)).map(f => f.id)].map(frameId => ({
      id: "base-" + frameId, label: "原始参数 · " + frameName(frames,frameId),
      plan: {version:project.version, frameId, seconds: current?.seconds ?? 3600, changes:[]},
    })),
    ...runs.map(plan => ({id: plan.id, label: runName(plan), plan})),
  ];
  // Retain a snapshot even when polling adds or reorders recent runs.
  const [choice, setChoice] = useState(() => (useCurrent && options.find(o=>o.id==="current")) || options[0]);
  const { version, frameId, changes } = choice.plan;
  const [customName, setName] = useState(order?.planName);
  const name = customName ?? (changes.length ? "调整方案" : "基线方案");
  const [time, setTime] = useState(String(choice.plan.seconds));
  const seconds = wholeNumber(time,86400);
  const amount = wholeNumber(quantity,1_000_000_000);
  const outlets = scopeFrames(frames,frameId).filter(f => controllerFor(frames,f.id)).flatMap(f =>
    f.objects.filter(d => d.type === "Drain").map(d => ({
      id:f.id+"/"+d.id, frameId:f.id, objectId:d.id, title:deviceTitle(d)+" · "+f.path,
    })));
  const [selection, select] = useState(order && order.frameId===frameId ? order.outlet.frameId+"/"+order.outlet.objectId : "");
  const outlet = outlets.length === 1 ? outlets[0] : outlets.find(o => o.id === selection);
  const visibleOutlets = outlets.filter(o=>o.title.toLowerCase().includes(outletFilter.trim().toLowerCase()));
  const canSave = !!(number.trim() && amount && seconds && name.trim() && outlet);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave || busy || !outlet || !amount || !seconds) return;
    save({ number:number.trim(), quantity:amount, planName:name.trim(), version, frameId, changes, seconds,
      outlet:{frameId:outlet.frameId,objectId:outlet.objectId},
      ...(dueAt ? {dueAt:new Date(dueAt).toISOString()} : {}), ...(note.trim() ? {note:note.trim()} : {}) });
  }
  return <form className="ord-editor" onSubmit={submit}>
    <div className="ord-title"><Icon name="orders" size={20}/><h2>{order ? "编辑订单" : "新建订单"}</h2>
      <span className="ord-muted">V{version} · {project.name}</span></div>
    {useCurrent && <p className="ord-hint">已带入编辑器中的配置，请核对成品出口和时长。保存后按新配置匹配仿真结果。</p>}
    <fieldset disabled={busy}>
      {!order && sources.length > 0 && <div className="ord-source">
        <div className="ord-grid">
          <label>订单来源<Select aria-label="订单来源" value={source} onValueChange={v=>{
            setSource(v); setRow(""); setReferenceFilter("");
            // Changing the search or table must not discard hand-edited order fields.
          }}>
            <option value="">手动填写</option>
            {sources.map((s,i)=><option key={i} value={String(i)}>{sourceKinds[s.kind]} · {s.path}</option>)}
          </Select></label>
          {table && table.rows.length>8 && <label>筛选记录<input type="search" placeholder="搜索编号、产线或数量"
            value={referenceFilter} onChange={e=>{setReferenceFilter(e.target.value);setRow("");}}/></label>}
          {table && <label>选择记录<Select aria-label="选择记录" value={row} disabled={!records.length} onValueChange={v=>{
            setRow(v);
            const data = importedValues(table, Number(v));
            setNumber(data.number); setQuantity(data.quantity); setNote(data.note);
          }}>
            <option value="" disabled>{records.length ? "选择记录预填编号和数量" : "未找到匹配记录"}</option>
            {records.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}
          </Select></label>}
        </div>
        {table && <p className="ord-hint">原表 {table.totalRows} 行，{table.truncated ? "仅展示部分数据，共" : "可选"} {table.rows.length} 条。
          {table.kind==="dispatch" ? "这是物流配货数据，请核对数量和单位后再评估。" : "计划数量可作为参考，请确认成品目标和产线。"}
        </p>}
      </div>}
      <div className="ord-grid">
        <label>订单编号<input required maxLength={64} placeholder="输入订单编号" value={number} onChange={e=>setNumber(e.target.value)}/></label>
        <label>目标数量（件）<input required inputMode="numeric" maxLength={10} placeholder="需要交付的成品数" value={quantity}
          onChange={e=>setQuantity(e.target.value)} aria-invalid={!!quantity && !amount}/></label>
        <label>计划交付时间（可选）<input type="datetime-local" value={dueAt} onChange={e=>setDueAt(e.target.value)}/></label>
        <label>备注（可选）<input maxLength={500} value={note} placeholder="例如班次、批次或客户要求" onChange={e=>setNote(e.target.value)}/></label>
      </div>
      {quantity && !amount && <p className="spp-invalid">目标数量应为 1 至 1,000,000,000 的整数。</p>}
      <div className="ord-title"><Icon name="sim"/><h3>仿真方案</h3></div>
      <div className="ord-grid">
        <label>参数来源<Select aria-label="参数来源" value={choice.id} onValueChange={id=>{
          const selected = options.find(o=>o.id===id);
          if (!selected) return;
          setChoice(selected); setTime(String(selected.plan.seconds));
          setOutletFilter("");
          if (selected.plan.frameId !== frameId) select("");
          if (id==="saved" && order) {setName(order.planName);select(order.outlet.frameId+"/"+order.outlet.objectId);}
        }}>
          {!options.some(o=>o.id===choice.id) && <option value={choice.id}>{choice.label}</option>}
          {options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}
        </Select></label>
        <label>方案名称<input required value={name} maxLength={64} onChange={e=>setName(e.target.value)}/></label>
        {outlets.length>8 && <label>筛选出口<input type="search" placeholder={"搜索 "+outlets.length+" 个出口的名称或框架路径"}
          value={outletFilter} onChange={e=>{setOutletFilter(e.target.value);select("");}}/></label>}
        <label>成品出口<Select aria-label="成品出口" value={outlet?.id ?? ""} disabled={outlets.length<=1 || !visibleOutlets.length} onValueChange={select}>
          <option disabled value="">{!outlets.length ? "当前范围没有可统计的出口" :
            visibleOutlets.length ? "请选择一个成品出口" : "未找到匹配出口"}</option>
          {visibleOutlets.map(o=><option key={o.id} value={o.id}>{o.title}</option>)}
        </Select></label>
        <label><span>仿真时长（秒） {seconds && <em>{durationClock(seconds)}</em>}</span>
          <input required aria-label="仿真时长（秒）" inputMode="numeric" maxLength={5} value={time} aria-invalid={!seconds} onChange={e=>setTime(e.target.value)}/></label>
      </div>
      {outlets.length>1 && <p className="ord-hint">{outlet ? "将只统计 "+outlet.title :
        "此范围有 "+outlets.length+" 个出口。请选择对应产线的成品出口，避免把废料或其他产线计入产出。"}</p>}
      {!seconds && <p className="spp-invalid">仿真时长应为 1 至 86400 秒的整数。</p>}
      <div className="ord-row ord-duration"><span>范围 · {frameName(frames,frameId)}</span>
        {[1,4,8,24].map(h=><button type="button" key={h} aria-pressed={seconds===h*3600} onClick={()=>setTime(String(h*3600))}>{h} 小时</button>)}</div>
      <PlanChanges frames={frames} plan={choice.plan}/>
      <p className="ord-hint">按选定时长内的成品出口计数评估产能。交付时间仅作记录，目标数量不会改写 Plant 的投料计划。</p>
    </fieldset>
    <div className="ord-row ord-actions">
      <button type="button" disabled={busy} onClick={cancel}>取消</button>
      <button className="ord-primary" disabled={!canSave || busy}>{busy ? "保存中…" : "保存订单"}</button>
    </div>
  </form>;
}
