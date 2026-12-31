import { useEffect, useState } from "react";
import { request } from "../api";
import { ApiRequestError, UserFacingError, reportError } from "../errors";
import { useCanDelete } from "../auth/DeletionPermission";
import { useNotifications } from "../components/NotificationProvider";
import { Select } from "../components/Select";
import { Icon } from "../plant/LineIcon";
import { useResource } from "./Jobs";
import { completionClock, deviceTitle, durationClock, projectPath, runBody, type PlantProject, type Run } from "./model";
import { ScheduleEditor } from "./ScheduleEditor";
import { type ProductionChoice, executionPlan, isAllocation, orderOutlets, workshop, findDevice, orderStatus, outputFor, type Order, type OrderInput, type Plan } from "./orders";
import { OrderEditor, frameName, PlanChanges, runName } from "./OrderEditor";
import "./orders.css";

type ModeProps = { targetMode:ProductionChoice; setTargetMode:(value:ProductionChoice)=>void };
export function ProductionMode({targetMode,setTargetMode,disabled}:ModeProps & {disabled:boolean}) {
  return <Select aria-label="执行模式" disabled={disabled} value={targetMode==="until"?"until":targetMode?"target":"fixed"}
    onValueChange={v=>setTargetMode(v==="until"?"until":v==="target")}>
    <option value="fixed">按投料数量生产</option>
    <option value="target">按订单目标生产</option>
    <option value="until">按订单目标生产 · 完工即停</option>
  </Select>;
}
type Props = ModeProps & {
  project: PlantProject; current?: Plan; editable: boolean; runs: Run[]; selectedId?: string;
  choose: (id?:string) => void; results: (id:string) => void; configure: (order:Order) => void;
  loadedOrder?: Order; onOrderChange: (id: string, order?: Order) => void;
  refreshRuns: () => void; replaceDraft: boolean; scanOrders?: () => void; retrying: boolean;
};
const date = new Intl.DateTimeFormat("zh-CN", {dateStyle:"medium", timeStyle:"short", hour12:false});
const qty = (n:number) => n.toLocaleString("zh-CN");
const running = (order:Order) => ["processing","queued"].includes(order.latest?.status ?? "");
const poll = ({orders}:{orders:Order[]}) => orders.some(running);
const noPoll = () => false;

function Performance({order, alternate}:{order:Order;alternate?:Run}) {
  const count = alternate ? outputFor(order,alternate) : order.latest?.count;
  const status = orderStatus(alternate ? {...alternate, count} : order.latest,order.quantity);
  const {delta,percent} = status;
  return <div className={"ord-meter ord-"+status.tone}>
    <div className="ord-row">
      <div><small>{alternate ? "对照方案" : "预计产出"}</small>
        <strong>{status.count == null ? "—" : qty(status.count)} <em>/ {qty(order.quantity)} 件</em></strong></div>
      <div><small>目标达成率</small><strong>{percent == null ? "—" : (Math.floor(percent*10)/10).toLocaleString("zh-CN")+"%"}</strong></div>
      <div><small>{delta == null ? "评估状态" : delta < 0 ? "还差" : "产能余量"}</small>
        <strong>{delta == null ? status.label : qty(Math.abs(delta))+" 件"}</strong></div>
    </div>
    <div className="ord-track" aria-hidden="true"><span style={{width:(percent ?? 0)+"%"}}/></div>
    {alternate && count == null && <p>此记录没有完整的指定出口计数，无法对比。</p>}
  </div>;
}

function Assessment({order, runs, project}:Pick<Props,"runs"|"project"> & {order:Order}) {
  const [ref, setRef] = useState("");
  const options = runs.filter(r => r.projectId===project.id && r.version===order.version && r.frameId===order.frameId &&
    r.seconds===order.seconds && r.status==="ready" && r.id!==order.latest?.id);
  const selected = options.find(o=>o.id===ref);
  const detail = useResource<{run:Run}>(selected ? projectPath(project.id)+"/runs/"+encodeURIComponent(selected.id) : undefined,noPoll);
  const other = detail.data?.run;
  return <>
    <Performance order={order}/>
    {order.latest?.status==="failed" && <p role="alert" className="spp-invalid">{order.latest.message || "计算失败，请检查仿真结果。"}</p>}
    {running(order) && <p className="ord-hint" role="status">Plant 正在后台处理，计算完成后会自动更新。</p>}
    {!order.latest && <p className="ord-hint">该方案还没有匹配的结果。提交仿真后可查看产能和缺口。</p>}
    {order.latest?.status==="ready" && order.latest.count==null && <p className="ord-hint">仿真时长不足或缺少所选出口计数，无法判断达标情况。</p>}
    {order.latest?.status==="ready" && options.length>0 && <div className="ord-compare">
      <label>同范围、同时长的方案<Select value={selected?.id ?? ""} aria-label="对照方案" onValueChange={setRef}>
        <option value="">选择计算记录进行对比</option>
        {options.map(o=><option key={o.id} value={o.id}>{runName(o)}</option>)}
      </Select></label>
      {selected && (detail.error ? <p className="spp-invalid">{detail.error}</p> :
        !other ? <p>正在读取对照方案…</p> : other.id!==selected.id ? <p className="spp-invalid">记录不匹配</p> :
          <><Performance order={order} alternate={other}/><PlanChanges frames={project.frames ?? []} plan={other}/></>)}
    </div>}
  </>;
}

export function OrderBoard(props:Props) {
  const {project, current, selectedId, editable, choose, results, configure, runs, refreshRuns} = props;
  const notify = useNotifications();
  const canDelete = useCanDelete();
  const [action, setAction] = useState<"new" | { kind: "delete" | "replace" | "edit" | "update"; order: Order }>();
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const path = projectPath(project.id)+"/orders";
  const data = useResource(project.acceptsOrders ? path+"?version="+project.version : undefined,poll);
  const list = data.data?.orders ?? [];
  const matches = list.filter(o=>(o.number+" "+o.planName).toLowerCase().includes(search.trim().toLowerCase()));
  const selected = matches.find(o=>o.id===selectedId) ?? matches[0];
  const status = selected && orderStatus(selected.latest, selected.quantity);
  const factory=workshop(project.frames??[]);
  const scheduled=selected?.changes.some(isAllocation);
  const outlet = selected && findDevice(project.frames ?? [],selected.outlet);
  const target = action && action!=="new" ? action : undefined;
  const editing = action==="new" || target?.kind==="edit" || target?.kind==="update";
  const confirmed = target && selected?.id===target.order.id && selected.revision===target.order.revision ? target : undefined;
  const adjusted = current && selected && props.loadedOrder?.id===selected.id &&
    props.loadedOrder.revision===selected.revision && runBody(current)!==runBody(selected);
  const writable = editable && !data.error && !busy;
  const pending = list.filter(running).length;
  useEffect(() => { if (data.data && !pending) refreshRuns(); }, [data.data, pending]); // Refresh history after the last queued run.
  if (!project.acceptsOrders) return <section className="ord-page"><p role="status">当前后端暂不支持订单。请更新后端后刷新项目。</p></section>;

  async function perform(operation:()=>Promise<void>, savingSchedule=false) {
    if (!writable) return;
    setBusy(true);
    try { await operation(); setAction(undefined); }
    catch (error) {
      if (savingSchedule && error instanceof ApiRequestError && error.code==="invalid_input") {
        reportError(error);
        notify.error(new UserFacingError("排产订单未保存。请确认 Java 后端已更新并重启，且当前版本包含两条产线的下板机。"));
      } else notify.error(error);
    }
    finally { setBusy(false); data.reload(); }
  }
  function save(input: OrderInput) {
    const prior = target?.order;
    void perform(async()=>{
      const {order} = await request<{order:Order}>(prior ? path+"/"+encodeURIComponent(prior.id) : path,{
        method:prior?"PUT":"POST",body:JSON.stringify(prior ? {...input, revision:prior.revision}:input),
      });
      choose(order.id); setSearch("");
      if (prior) props.onOrderChange(prior.id,order);
      notify.success(prior ? "订单方案已更新。" : "订单已保存。");
    },input.changes.some(isAllocation));
  }
  function remove(order:Order) {
    void perform(async()=>{
      await request(path+"/"+encodeURIComponent(order.id)+"?revision="+order.revision,{method:"DELETE"});
      props.onOrderChange(order.id);
      choose(undefined); setSearch(""); notify.success("订单已删除，仿真记录仍保留。");
    });
  }
  function simulate(order:Order) {
    void perform(async()=>{
      const {run} = await request<{run:Run}>(projectPath(project.id)+"/runs",{method:"POST",body:runBody(executionPlan(order,props.targetMode,factory))});
      refreshRuns();
      results(run.id);
      notify.success("已提交计算，完成后请保存结果以更新订单评估。");
    });
  }
  return <section className="ord-page" aria-label="订单管理">
    <div className="ord-row ord-heading">
      <div><div className="ord-title"><h2>订单管理</h2><span>{project.name} · V{project.version}</span></div>
        <p className="ord-hint">共 {list.length} 条订单　·　{pending} 条计算中　·　{list.filter(o=>orderStatus(o.latest,o.quantity).tone==="success").length} 条产能达标</p>
      </div>
      <button disabled={busy} onClick={data.reload} aria-label="刷新订单" title="刷新订单"><Icon name="reset"/></button>
      {editable && <button className="ord-primary" disabled={!writable || editing || !data.data} onClick={()=>setAction("new")}><span aria-hidden="true">＋</span>新建订单</button>}
    </div>
    {props.scanOrders && <div className="ord-row ord-scan">
      <span>此版本尚未提取表内计划。重新识别会创建新版本，原订单和计算记录留在当前版本，未保存的编辑不会带入。</span>
      <button disabled={busy || editing || props.retrying} onClick={props.scanOrders}>{props.retrying ? "正在提交…" : "重新识别计划"}</button>
    </div>}
    {data.error && <p role="alert" className="spp-invalid">{data.error} 请刷新订单后再试。</p>}
    {!data.data && !data.error && <p role="status">正在读取订单…</p>}
    {data.data && <div className="ord-workspace">
      <aside className="ord-list" aria-label="订单列表">
        <label className="ord-search"><Icon name="search" size={16}/><input type="search" aria-label="搜索订单" placeholder="搜索订单编号、方案" value={search}
          disabled={busy || editing} onChange={e=>{setSearch(e.target.value);setAction(undefined);}}/></label>
        <div>
          {matches.map(o=>{
            const state=orderStatus(o.latest,o.quantity);
            return <button key={o.id} aria-pressed={!editing && o.id===selected?.id} disabled={busy || editing}
              onClick={()=>{choose(o.id);setAction(undefined);}}>
              <div><strong>{o.number}</strong><span className={"ord-badge ord-"+state.tone}>{state.label}</span></div>
              <div><span>{o.planName}</span><span>{qty(o.quantity)} 件</span></div>
              <small>{o.dueAt ? "交期 "+date.format(new Date(o.dueAt)) : "未设交期"} · {durationClock(o.seconds)}</small>
            </button>;
          })}
          {!matches.length && <p className="ord-hint">{search ? "未找到匹配的订单" : "当前版本暂无订单"}</p>}
        </div>
      </aside>
      <section className="ord-panel" key={editing ? "editor" : selected?.id ?? "empty"}>
        {editing && editable && factory && (!target || target.order.changes.some(isAllocation)) ?
          <ScheduleEditor key={target?.order.id??"new"} project={project} factory={factory} current={current} busy={busy || !!data.error}
            order={target?.order} useCurrent={target?.kind==="update"} cancel={()=>setAction(undefined)} save={save}/> :
          editing && editable ? <OrderEditor project={project} current={current} runs={runs} busy={busy || !!data.error}
          order={target?.order} useCurrent={target?.kind==="update"} cancel={()=>setAction(undefined)} save={save}/> :
          !selected ? <div className="ord-empty">
            <Icon name="orders" size={44}/><h3>{search ? "没有匹配的订单" : "评估订单产能"}</h3>
            <p>{search ? "试试其他编号或方案名称。" : factory?"按产品分配 line1 和 line2 的生产数量，保存后选择订单执行。":"设定目标数量，选择设备方案和成品出口，查看 Plant 预计产出和缺口。"}</p>
            {!search && project.orderSources?.some(s=>s.rows.length) && <p>已识别 SPP 计划数据，可在新建订单时选用。</p>}
            {editable && !search && <button className="ord-primary" disabled={!writable} onClick={()=>setAction("new")}>创建首个订单</button>}
          </div> :
          <div className="ord-detail" key={selected.id}>
            <div className="ord-row">
              <div className="ord-title"><h2>{selected.number}</h2><span className={"ord-badge ord-"+status.tone}>{status.label}</span></div>
              {editable && <button disabled={!writable} onClick={()=>setAction({kind:"edit", order:selected})}>编辑订单</button>}
              {editable && canDelete && <button className="ord-delete" disabled={!writable} onClick={()=>setAction({kind:"delete", order:selected})}>删除</button>}
            </div>
            {confirmed?.kind==="delete" && editable && canDelete && <div className="ord-row ord-confirm" role="alert">
              <span>删除订单「{selected.number}」？已有仿真记录将保留。</span>
              <button disabled={busy} onClick={()=>setAction(undefined)}>取消</button>
              <button disabled={!writable} className="ord-delete" onClick={()=>remove(confirmed.order)}>确认删除</button>
            </div>}
            {adjusted && editable && <div className="ord-row ord-confirm">
              <span>编辑器里的参数或时长已调整。下方结果仍对应订单已存方案。</span>
              <button disabled={!writable} onClick={()=>setAction({kind:"update",order:selected})}>用当前参数更新订单</button>
            </div>}
            <dl>
              <div><dt>方案</dt><dd>{selected.planName}</dd></div>
              <div><dt>仿真时长</dt><dd>{durationClock(selected.seconds)}</dd></div>
              <div><dt>计划交付</dt><dd>{selected.dueAt ? date.format(new Date(selected.dueAt)) : "未设置"}</dd></div>
              <div><dt>仿真范围</dt><dd>{frameName(project.frames ?? [],selected.frameId)}</dd></div>
              <div><dt>成品出口</dt><dd>{scheduled ? orderOutlets(selected).map(o=>project.frames?.find(f=>f.id===o.frameId)?.name).join(" + ")+" 下板机" :
                (outlet ? deviceTitle(outlet) : selected.outlet.objectId)+" · "+frameName(project.frames ?? [],selected.outlet.frameId)}</dd></div>
              <div><dt>最新计算</dt><dd>{selected.latest ? date.format(new Date(selected.latest.createdAt)) : "暂无记录"}
                {scheduled && selected.latest && (selected.latest.untilComplete?" · 完工即停":selected.latest.targetMode?" · 按订单目标生产":" · 按投料数量生产")}</dd></div>
            </dl>
            {selected.latest?.completedAt!=null && <p className="ord-hint">
              订单完工用时 {completionClock(selected.latest.completedAt)}　·　比设定时长提前 {completionClock(selected.seconds-selected.latest.completedAt)}
            </p>}
            {selected.note && <p className="ord-hint">备注　{selected.note}</p>}
            <PlanChanges plan={selected} frames={project.frames ?? []}/>
            <Assessment key={selected.id+"-"+selected.revision} order={selected} project={project} runs={runs}/>
            <p className="ord-hint">{scheduled?"合计已排产线的下板机产量，每条线只计一次。":"仅统计所选出口在仿真时长内的产出。"}目标达成率上限为 100%，实际交付还取决于开工时间和排班。</p>
            {scheduled && editable && factory?.mode && <div className="ord-row">
              <span>执行模式</span>
              <ProductionMode targetMode={props.targetMode} setTargetMode={props.setTargetMode} disabled={!writable||running(selected)}/>
              <span className="ord-hint">{props.targetMode==="until"?`自动补料，全部产品的良品达标即结束，最长运行 ${durationClock(selected.seconds)}。`:props.targetMode?"不良品按原线、原产品补料，达标后记录完工时间，仿真运行至设定时长。":"只投计划数量，不良品不补料。"}</span>
            </div>}
            <div className="ord-row ord-actions">
              {editable && <button disabled={!writable} onClick={()=>props.replaceDraft ? setAction({kind:"replace", order:selected}) : configure(selected)}>载入方案调参</button>}
              {selected.latest && <button disabled={busy} onClick={()=>results(selected.latest!.id)}>仿真结果<Icon name="right" size={15}/></button>}
              {editable && <button className="ord-primary" disabled={!writable || running(selected)} onClick={()=>simulate(selected)}>
                <Icon name="play" size={14}/>{running(selected) ? "计算中…" : scheduled ? "执行订单" : selected.latest ? "重新计算" : "提交仿真计算"}</button>}
            </div>
            {confirmed?.kind==="replace" && <div className="ord-row ord-confirm" role="alert"><span>载入后会替换编辑器中未保存的参数及仿真时长。</span>
              <button onClick={()=>setAction(undefined)}>取消</button><button className="ord-primary" onClick={()=>configure(selected)}>确认载入</button></div>}
          </div>}
      </section>
    </div>}
  </section>;
}
