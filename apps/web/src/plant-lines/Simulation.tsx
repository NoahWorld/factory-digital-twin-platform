import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { request } from "../api";
import { useNotifications } from "../components/NotificationProvider";
import { MonitorBar, PlaybackDock, useMonitor, useSnapshot } from "./MonitorPanel";
import type { Clip } from "./monitor";
import { Logistics } from "./Logistics";
import { OrderBoard, ProductionMode } from "./OrderBoard";
import { type ProductionChoice, executionPlan, isAllocation, workshop, type Order } from "./orders";
import { Icon } from "../plant/LineIcon";
import { Select } from "../components/Select";
import { Forecast, OutletReading, PlaybackPreview, ReplayTrack, usePlayer, useTrial } from "./Trial";
import { canChange, collectChanges, controllerFor, deviceKey, deviceLabel, deviceTitle, displayFrame, durationClock, glbPath, lineHref, parameterError, parameterKey,
  parameterLabel, pending, programEnd, projectPath, restorePlan, runSummary, runBody, scopeFrames, stripParameter,
  type Device, type Draft, type Frame, type Parameter, type PlantProject, type PlantRoute, type Run } from "./model";
import { useResource } from "./Jobs";
import { RunHistory } from "./RunHistory";
import { BatchReview } from "./BatchReview";
import { indexChannels } from "./dynamics";
import { BindingPanel, useBindings } from "./BindingPanel";
import { bindScene } from "./bindings";
import { useLive } from "./useLive";
import { useLiveStart } from "./LiveStart";
import { AlertDetail, DeviceReadings, LineMeters, Telemetry, Workload, type AlertSelection } from "./Telemetry";

const durationPresets = [
  { seconds: 600, label: "10 分" }, { seconds: 3600, label: "1 小时" },
  { seconds: 14400, label: "4 小时" }, { seconds: 28800, label: "8 小时" },
];
const maxDuration = 86_400;
const noOrderPolling=()=>false;
const pollRuns = (data: { runs: Run[] }) => data.runs.some(pending);
export type Screen = "twin" | "compare" | "orders" | "monitor" | "logistics";
type Props = {
  treeUser?: {id:string; allowLocal:boolean};
  project: PlantProject; route: PlantRoute; editable: boolean; screen: Screen;
  setScreen: (screen: Screen) => void; retrying: boolean; scanOrders?: () => void; reparse?: () => void;
};
type Node = { frame: Frame; device: Device };

export function Simulation({ treeUser, project, route, editable, screen, setScreen, retrying, reparse, scanOrders }: Props) {
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  const [telemetry, showTelemetry] = useState<false | "data" | "bindings">(false);
  const bindings = useBindings(project.id, project.version);
  const [chosen, choose] = useState<{ scope: string; key: string }>();
  const [search, setSearch] = useState("");
  const [showAll, setAll] = useState(false);
  const [limit, setLimit] = useState(100);
  const [viewId, setView] = useState<string>();
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [runId, selectRun] = useState<string>();
  const [manual, setDrafts] = useState<Record<string, Draft>>({});
  const [stripKeys, setStripKeys] = useState<Record<string, string>>({});
  const [seconds, setSeconds] = useState("3600");
  const [selectedClip, pin] = useState<Clip>();
  const [showChanges, setShowChanges] = useState(false);
  const [points, setPoints] = useState(false);
  const monitoring = screen === "monitor";
  const external = monitoring && points;
  const clip = screen === "twin" || monitoring ? selectedClip : undefined;
  const reviewing = monitoring || !!clip;
  const monitor = useMonitor(project, external, editable);
  useEffect(() => {
    if (!monitoring) setPoints(false);
    if (!monitoring && screen !== "twin") pin(undefined);
    if (reviewing) { setRight(true); showTelemetry(false); }
  }, [screen, reviewing, monitoring, external]);
  const orders = screen === "orders";
  const history = screen === "compare" || orders || screen==="logistics";
  const notify = useNotifications();
  const [orderId, chooseOrder] = useState<string>();
  const [targetMode,setTargetMode]=useState<ProductionChoice>(false);
  const [loadedOrder, setLoadedOrder] = useState<Order>();
  const runsPath = projectPath(project.id) + "/runs";
  const runs = useResource(runsPath + "?version=" + project.version + (orders ? "" : "&includeDrafts=true"), pollRuns);
  const frames = project.frames ?? [];
  const frameId = clip?.run.frameId ?? route.frame ?? "all";
  const target = frames.find(f => f.id === frameId);
  const controller = controllerFor(frames, frameId);
  const linked = useMemo(() => frames.some(f => f.controller) ? scopeFrames(frames, "all") : [], [frames]);
  const templates = frames.filter(f => !linked.includes(f));
  const active = useMemo(() => external ? frames : frameId === "all" && linked.length ? linked : scopeFrames(frames, frameId), [frames, frameId, linked, external]);
  const runnable = frameId === "all" ? !!linked.length : !!controller;
  const startup = useLiveStart(editable ? treeUser : undefined,project.id,project.version,active,manual,route);
  const drafts = manual;
  const { changes, items, errors, valid:validInputs } = collectChanges(Object.values(drafts), active);
  const canClear = items.some(d=>manual[parameterKey(d.frame,d.device,d.parameter)]);
  const hidden = Object.keys(drafts).length - changes.length;
  const factory=workshop(frames);
  const available=useResource<{orders:Order[]}>(factory && project.acceptsOrders && editable && !history ?
    projectPath(project.id)+"/orders?version="+project.version : undefined,noOrderPolling);
  const choices=available.data?.orders.filter(o=>o.changes.some(isAllocation))??[];
  const scheduled=loadedOrder?.changes.some(isAllocation) ? loadedOrder : undefined;
  const incompatible=scheduled && (frameId!==scheduled.frameId || startup.plan?.flow || changes.some(c=>c.key==="Number"));
  if (scheduled && !incompatible) changes.push(...scheduled.changes.filter(isAllocation));
  if(startup.plan?.flow)changes.push(startup.plan.flow);
  const duration = /^\d+$/.test(seconds) ? Number(seconds) : 0;
  const execution=executionPlan({version:project.version,frameId,seconds:duration,changes},targetMode,factory);
  const valid=!incompatible && validInputs && execution.changes.length<=500;
  const validDuration = duration >= 1 && duration <= maxDuration;
  const clock = durationClock(duration);
  const progress = validDuration ? (duration - 1) / (maxDuration - 1) : 0;
  const body = valid && validDuration && runnable && !startup.error
    ? runBody(execution) : undefined;
  const initialBody = useRef(body);
  const trial = useTrial(project.id, external || clip ? undefined : body);
  const { sending, run } = trial;
  const summary = useMemo(() => clip ? runSummary(clip.run) : trial.summary, [clip,trial.summary]);
  const ready = !reviewing && editable && runnable && !sending && !retrying && !startup.preparing && !(startup.plan && trial.busy);
  const canSubmit = ready && !!body && !trial.checking && !trial.busy && !trial.error && !startup.loading;
  const live = useLive(run);
  const player = usePlayer(trial, history, editable, live.latest, clip ?
    { key: "run-" + clip.run.id, start: clip.start, end: clip.end, autoPlay: true } : monitor.segment);
  const { playing, scope } = player;
  const programOutputs=run?.status==="ready"?run.result?.scopes.flatMap(s=>s.outputs):live.latest?.runId===run?.id?live.latest?.scope.outputs:undefined;
  const [saving, setSaving] = useState<string>();
  const [saved, setSaved] = useState<Set<string>>(() => new Set());
  const records = useMemo(() => {
    const items = runs.data?.runs.filter(item => !removed.has(item.id));
    if (!items || orders) return items;
    // The detail poll can finish before the list. Keep the current preview
    // selectable until the server returns its summary, without duplicating it.
    if (run?.status === "ready" && run.saved === false && !removed.has(run.id) &&
        run.projectId === project.id && run.version === project.version &&
        (!run.draftUntil || Date.parse(run.draftUntil) > Date.now())) {
      const index = items.findIndex(item => item.id === run.id);
      if (index < 0) items.unshift(run);
      else if (pending(items[index])) items[index] = run;
    }
    return items.map(item => item.saved === false && saved.has(item.id)
      ? { ...item, saved: true, draftUntil: undefined } : item);
  }, [runs.data, removed, orders, run, project.id, project.version, saved]);
  async function saveResult(target: Run) {
    if (!editable || saving || target.projectId !== project.id || target.version !== project.version ||
        target.status !== "ready" || target.saved !== false || saved.has(target.id)) return;
    setSaving(target.id);
    try {
      const receipt = await request<{id:string; saved:boolean}>(runsPath + "/" + encodeURIComponent(target.id) + "/save", {
        method: "POST", body: "{}",
      });
      if (receipt.id !== target.id || receipt.saved !== true) throw new Error("未收到结果保存确认，请重试。");
      trial.saved(target);
      setSaved(previous => new Set(previous).add(target.id));
      runs.reload();
      notify.success("仿真结果已保存。");
    } catch (reason) { notify.error(reason); }
    finally { setSaving(undefined); }
  }
  function resultActions(target: Run) {
    if (target.status !== "ready" || target.saved === undefined) return null;
    if (target.saved || saved.has(target.id) || records?.some(r=>r.id===target.id && r.saved))
      return <span className="spp-kept">已保存</span>;
    return <span className="spp-draft-result">
      <span className="spp-draft-info">
        <strong>未保存</strong>
        {target.draftUntil && <time dateTime={target.draftUntil} title={"临时结果有效至 " + new Date(target.draftUntil).toLocaleString()}>
          {new Date(target.draftUntil).toLocaleString("zh-CN",{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false})} 到期
        </time>}
      </span>
      {editable && <button type="button" disabled={!!saving} onClick={() => void saveResult(target)}>
        <Icon name="save" size={18}/>
        {saving === target.id ? "保存中…" : "保存结果"}
      </button>}
    </span>;
  }
  const [alert, setAlert] = useState<AlertSelection>();
  useEffect(() => {
    if (!alert) return;
    if (playing || alert.cursor !== player.cursor || external || clip) { setAlert(undefined); return; }
    if (!player.live) return player.cursor.subscribe(() => setAlert(undefined));
  }, [alert, player.cursor, player.live, playing, external, clip]);
  const playbackLabel = player.live ? (playing ? "暂停计算" : "继续计算") : (playing ? "暂停动画" : "播放动画");
  const snapshot = useSnapshot(monitor,player);
  const replay = useMemo(() => scope?.replay ? [scope.replay] : summary?.replay, [scope, summary]);
  const dynamics = useMemo(() => external ? snapshot.dynamics : scope?.dynamics ? [scope.dynamics] : summary?.dynamics, [external, snapshot.dynamics, scope, summary]);
  const sceneData = useMemo(() => bindScene(dynamics, bindings.links), [dynamics, bindings.links]);
  const readings = useMemo(() => indexChannels(frames, dynamics ?? []), [frames, dynamics]);
  const results = () => {
    if (run) selectRun(run.id);
    runs.reload();
    setScreen("compare");
  };
  function configureOrder(order: Order) {
    const next = restorePlan(frames, {...order,changes:order.changes.filter(c=>!isAllocation(c))});
    if (!next || order.version !== project.version || order.projectId !== project.id) {
      notify.error("无法还原此方案，请核对订单和模型版本。");
      return;
    }
    setDrafts(next); setSeconds(String(order.seconds));
    chooseOrder(order.id); setLoadedOrder(order); setSearch(""); choose(undefined); setView(undefined);
    if (frameId !== order.frameId) window.location.hash = lineHref({...route,frame:order.frameId});
    setRight(true); showTelemetry(false); setShowChanges(true); setScreen("twin");
    notify.success("已载入订单方案。调整后可在订单管理中选择当前编辑参数并保存。");
  }
  function change({ frame, device }: Node, parameter: Parameter, text: string) {
    const key = parameterKey(frame, device, parameter);
    setDrafts(current => {
      const next = { ...current };
      if (!text) delete next[key];
      else next[key] = { frame, device, parameter, text };
      return next;
    });
  }
  function clearScope() {
    const next = { ...manual };
    for (const d of items) delete next[parameterKey(d.frame,d.device,d.parameter)];
    setDrafts(next);
  }
  const [stopping, setStopping] = useState<string>();
  async function stopRun(target: Run) {
    if (!editable || stopping) return;
    setStopping(target.id);
    try {
      const final = await trial.cancel(target);
      if (final.status === "ready") notify.success("计算已完成，可手动保存结果。");
      return final;
    } catch {
      notify.error("未能确认停止，请在仿真结果中核对任务状态并重试。");
      if (target.id === run?.id) trial.retry();
    } finally {
      runs.reload();
      setStopping(undefined);
    }
  }
  async function submit(realtime = false) {
    if (!canSubmit) return;
    const created = await startup.submit(()=>trial.submit(realtime,player.speed));
    if (created) selectRun(created.id);
    runs.reload();
  }

  const nodes = useMemo(() => active.flatMap(frame => frame.objects.map(device => ({ frame, device }))), [active]);
  const editableNodes = useMemo(() => runnable ? nodes.filter(n => stripParameter(n.device)) : [], [nodes, runnable]);
  const all = showAll || !editableNodes.length || reviewing;
  const matches = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = all ? nodes : editableNodes;
    return !query ? list : list.filter(({ frame, device }) =>
      [frame.path, device.name, device.label ?? "", device.type, ...device.parameters.flatMap(p => [p.key, parameterLabel(p.key)])]
        .some(t => t.toLowerCase().includes(query)));
  }, [nodes, editableNodes, all, search]);

  const preferredFrame = target?.id ?? (frameId==="all" && factory?.root.hasModel ? factory.root.id : undefined);
  const initial = useMemo(() => displayFrame(active, preferredFrame), [active, preferredFrame]);
  const frame = active.find(f => f.id === viewId) ?? initial;
  const selectedKey = chosen?.scope === frameId ? chosen.key : undefined;
  const selected = selectedKey ? nodes.find(n => deviceKey(n.frame, n.device) === selectedKey) : undefined;
  const current = selected ?? (reviewing ? matches.find(n => n.frame === frame && n.device.parameters.length > 0) : undefined)
    ?? matches.find(n => n.frame === frame) ?? (search.trim() ? matches[0] : undefined);
  const displayed = current?.frame ?? frame;
  const frameReadings = useMemo(() => readings.filter(r => r.frame === displayed), [readings, displayed]);
  const selectedReadings = frameReadings.filter(r => r.device === current?.device &&
    (external || r.channel.points.length > 1 || !["position","rotation","visible"].includes(r.channel.kind)));
  const modified = new Set(items.map(d => deviceKey(d.frame, d.device)));
  // The detail poll can finish before the next history-list refresh.
  const busy = records?.filter(item => pending(item.id === run?.id ? run : item)) ?? [];
  const [previousScreen, setPrevious] = useState(screen);
  // A direct link or the browser's back button can change the scope without remounting.
  useEffect(() => {
    choose(undefined); setView(undefined); setSearch(""); setAll(false); setLimit(100);
  }, [frameId]);
  useEffect(() => {
    if (screen !== "compare") setPrevious(screen);
  }, [screen]);
  // Selecting a different device in review must not change the editor's focus or filter.
  const editorFocus = useRef<{
    scope?: string; key?: typeof chosen; view?: string; query: string; all: boolean; limit: number;
  } | undefined>(undefined);
  useLayoutEffect(() => {
    if (reviewing) {
      editorFocus.current ??= { scope: route.frame, key: chosen, view: viewId, query: search, all: showAll, limit };
    } else if (editorFocus.current) {
      const previous = editorFocus.current;
      editorFocus.current = undefined;
      if (previous.scope === route.frame) {
        choose(previous.key); setView(previous.view); setSearch(previous.query); setAll(previous.all); setLimit(previous.limit);
      }
    }
  }, [reviewing, route.frame, chosen, viewId, search, showAll, limit]);
  const listRef = useRef<HTMLDivElement>(null);
  // Review includes non-editable objects, so the same selection may have
  // moved past the current page even if its ID did not change.
  const visibleLimit = Math.max(limit, selected ? matches.indexOf(selected) + 6 : 0);
  useLayoutEffect(() => {
    if (!left || history || !selected) return;
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!list || !item) return;
    const row = item.getBoundingClientRect(), box = list.getBoundingClientRect();
    if (row.top < box.top || row.bottom > box.bottom) {
      // Scroll only this panel, keeping room for the adjacent stations.
      list.scrollTop += row.top - box.top - (box.height - row.height) / 2;
    }
  }, [selected, matches, left, history]);
  function pick(node: Node) {
    setAlert(undefined);
    const key = deviceKey(node.frame, node.device);
    const index = matches.indexOf(node);
    if (index < 0) { setAll(true); setSearch(""); }
    setLimit(Math.max(100, (index < 0 ? nodes.indexOf(node) : index) + 1));
    choose({ scope: frameId, key });
    setView(node.frame.id);
    showTelemetry(false);
    setRight(true);
  }
  function locateAlert(request: AlertSelection) {
    const node = nodes.find(n => n.frame === request.root.frame && n.device === request.target);
    if (!node) return;
    pick(node);
    setLeft(true);
    setAlert(request);
  }
  const focused = alert && !playing && alert.cursor === player.cursor && alert.target === current?.device &&
    alert.root.frame === displayed ? alert : undefined;
  const selection = current && deviceKey(current.frame, current.device);
  const scopes = <Select aria-label="仿真范围" value={frameId} disabled={sending || monitoring || startup.preparing || (!!startup.plan && trial.busy)}
    onValueChange={id => { window.location.hash = lineHref({ ...route, frame: id }); }}>
    <option value="all">全场景</option>
    {linked.length > 0 && <option disabled value="section-linked">产线 / 框架</option>}
    {linked.map(f => <option key={f.id} value={f.id}>{f.path}</option>)}
    {templates.length > 0 && <option disabled value="section-readonly">无控制器的框架</option>}
    {templates.map(f => <option key={f.id} value={f.id}>只读 · {f.path}</option>)}
  </Select>;

  return <>
    {screen==="logistics" && <Logistics project={project} orderId={orderId??loadedOrder?.id} choose={chooseOrder}
      openOrders={()=>setScreen("orders")} />}
    {orders && <OrderBoard targetMode={targetMode} setTargetMode={setTargetMode} project={project} current={body && !startup.plan?.flow ? {version:project.version,frameId,seconds:duration,changes} : undefined}
      editable={editable && !retrying && !sending} runs={records ?? []} selectedId={orderId} choose={chooseOrder}
      refreshRuns={()=>{runs.reload();trial.retry();}} results={id=>{selectRun(id); runs.reload(); setScreen("compare");}}
      loadedOrder={loadedOrder} onOrderChange={(id,updated)=>setLoadedOrder(o=>o?.id===id ? updated : o)}
      configure={configureOrder} replaceDraft={!!Object.keys(drafts).length || seconds!=="3600"}
      scanOrders={scanOrders} retrying={retrying} />}
    <div className="spp-summary" hidden={history}>
      {external ? <MonitorBar monitor={monitor} editable={editable} version={project.version} /> : clip ? <div className="pm-line">
        <b title={clip.run.id}>仿真回放 · {clip.run.name || clip.run.id.slice(-6)}</b>
        <span>{frameId === "all" ? "全场景" : target?.path ?? frameId}</span>
        <span>{clip.start} – {clip.end} 秒</span>
        {!!summary?.outputs.length && <div className="spp-clip-output">
          <span>全程出口计数</span><OutletReading frames={frames} outputs={summary.outputs}/>
        </div>}
        <button onClick={()=>setScreen("compare")}>返回记录</button>
        <button onClick={()=>{pin(undefined);setScreen("twin");}}>返回配置草稿</button>
      </div> : <div className="spp-kpis">
        <div className="spp-project" title={project.name + " · " + active.length + " 个框架"}>
          <strong>{project.name}{!editable && <em>只读</em>}</strong>
          {scopes}
        </div>
        <Forecast trial={trial} player={player} frames={frames} modified={body !== initialBody.current}
          valid={valid && validDuration && !startup.error} runnable={runnable} />
        <Workload player={player} readings={readings} adjustable={editableNodes.length} locate={locateAlert} />
        <div className="spp-planned"><small>仿真时长</small><strong>{clock}</strong></div>
      </div>}
      {!history && <div className="spp-tools">
        {monitoring && !clip && (external || (!playing && !trial.busy && !sending && !trial.checking)) &&
          <button onClick={()=>setPoints(!external)}>{external ? "返回仿真" : "现场点位"}</button>}
        <button onClick={() => setLeft(!left)} aria-pressed={left} aria-label="设备节点" title="显示或收起设备节点">
          <Icon name="panelLeft" /><span>设备节点</span>
        </button>
        <button onClick={() => setRight(!right)} aria-pressed={right} aria-label={reviewing?"运行数据":"参数配置"} title="显示或收起右侧面板">
          <Icon name="panelRight" /><span>{reviewing?"运行数据":"参数配置"}</span>
        </button>
        <button aria-label="专注视图" aria-pressed={!left && !right} title={left || right ? "只看模型" : "展开两侧配置"}
          onClick={() => { const expand = !left && !right; setLeft(expand); setRight(expand); }}>
          <Icon name={left || right ? "zoom" : "restore"} />
        </button>
      </div>}
    </div>
    {screen === "compare" ? <section className="spp-history" aria-label="方案对比">
      <RunHistory project={project} editable={editable && !saving} onRemoved={(id,next) => {
        setRemoved(previous => new Set(previous).add(id));
        selectRun(next);
        trial.removed(id);
        runs.reload();
      }} resultActions={resultActions} stopRun={editable ? async target=>{await stopRun(target);} : undefined} stopping={stopping} projectId={project.id} version={project.version}
        play={next=>{ selectRun(next.run.id);pin(next);setScreen("twin"); }} frames={frames} runs={records} error={runs.error} reload={runs.reload}
        path={runsPath} selectedId={runId} selectRun={selectRun} configure={() => setScreen(previousScreen)} />
    </section> : null}
    {/* Retain the loaded model and camera when switching to comparison. */}
    {!active.length ? <div className="pl-empty" hidden={history}>
      <p>当前范围没有可展示的框架。</p><a href={lineHref({ ...route, frame:undefined })}>返回全场景</a>
    </div> : <>
      <section className="spp-stage" hidden={history} aria-label="场景和设备配置">
        {left && <aside className="spp-panel spp-navigator">
          <div className="spp-caption"><Icon name="layers" /><h2>设备节点</h2><span>{matches.length}</span></div>
          <div className="spp-filter">
            <label><Icon name="search" size={16} />
              <input aria-label="搜索设备、参数或框架" type="search" placeholder="搜索设备或参数"
                value={search} onChange={e => { setSearch(e.target.value); setLimit(100); choose(undefined);
                  if (listRef.current) listRef.current.scrollTop = 0; }} />
            </label>
            <div hidden={reviewing}>{["可调节点", "全部对象"].map((label, i) => <button key={label} aria-pressed={all === Boolean(i)}
              disabled={!i && !editableNodes.length} onClick={() => {
                setAll(Boolean(i)); setLimit(100); choose(undefined);
                if (listRef.current) listRef.current.scrollTop = 0;
              }}>{label}</button>)}</div>
          </div>
          <div className="spp-nodes" ref={listRef}>
            {matches.slice(0,visibleLimit).map(n => {
              const key = deviceKey(n.frame,n.device);
              return <button key={key} aria-pressed={key === selection} title={deviceTitle(n.device) + " · " + n.device.type + " · " + n.frame.path}
                onClick={() => pick(n)}>
                <Icon name={n.device.type === "Frame" ? "layers" : "chip"} size={17} />
                <span><b>{deviceLabel(n.device)}</b>
                  {active.length > 1 && <small>{n.frame.name}</small>}</span>
                {!reviewing && modified.has(key) ? <em>已改</em> : <Icon name="next" size={13} />}
              </button>;
            })}
            {!matches.length && <p>没有匹配的对象。</p>}
            {matches.length > visibleLimit && <button className="spp-more" onClick={() => setLimit(visibleLimit+100)}>加载更多</button>}
          </div>
        </aside>}

        <div className="spp-viewport">
          {displayed && <Suspense fallback={<span className="spp-prepare">正在准备模型…</span>}>
            <PlaybackPreview focusRequest={focused} player={player} equipment={reviewing ? frameReadings : undefined} showSelection={reviewing || !right || !!telemetry} replay={replay} dynamics={sceneData} frame={displayed} projectId={project.id} path={displayed.hasModel ? glbPath(project,displayed) : ""}
              upgrade={{ available: !reviewing && !!project.acceptsTopology, busy: retrying || sending,
                run: reparse, hasDrafts: Object.keys(drafts).length > 0 }}
              selected={current?.device} onSelect={item => {
                const node = nodes.find(n => n.frame === displayed && n.device.id === item.id);
                if (node) pick(node);
              }} />
          </Suspense>}
          {displayed && active.length > 1 && <div className="spp-frame">
            <Icon name="twin" size={16} />
            <Select value={displayed.id} title="切换当前画面，不改变仿真范围" aria-label="查看框架"
              onValueChange={id => { choose(undefined); setView(id); setSearch(""); setLimit(100);
                const next = active.find(f => f.id === id);
                setAll(!next?.objects.some(n => stripParameter(n))); }}>
              {active.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
          </div>}
        </div>

        {right && reviewing && <aside className="spp-panel spp-editor">
          <div className="spp-caption spp-editor-head"><Icon name="trend"/><h2>运行数据</h2>
            <button className="spp-text" onClick={()=>showTelemetry(telemetry==="bindings"?false:"bindings")}>
              {telemetry==="bindings"?"查看读数":"数据绑定"}</button>
          </div>
          <div className="spp-fields">
            {telemetry==="bindings" && displayed ? <BindingPanel key={displayed.id} frame={displayed}
              readings={frameReadings} player={player} store={bindings} editable={editable} selected={current?.device} /> : <>
              {!external && !history && <BatchReview project={project} run={clip?.run ?? run} player={player} />}
              {monitoring && !external && <LineMeters player={player} readings={readings} />}
              {focused && <AlertDetail alert={focused} readings={readings} locate={locateAlert} close={() => setAlert(undefined)} />}
              {current && <div className="pm-owner">
                <b>{deviceLabel(current.device)}</b>
                <ObjectInfo node={current} />
                <DeviceReadings player={player} readings={selectedReadings}/>
              </div>}
              <Telemetry key={external ? "points" : monitoring ? "monitor" : "clip"} player={player} readings={frameReadings} seconds={external ? 0 : clip?.run.seconds ?? duration} preferDevices={monitoring && !external}
                snapshot={external ? snapshot.sample?.at ?? "等待数据" : undefined}/>
            </>}
          </div>
        </aside>}
        {right && !reviewing && <aside className="spp-panel spp-editor">
          <div className="spp-caption spp-editor-head"><Icon name="sim" /><h2>{telemetry === "bindings" ? "数据绑定" : telemetry ? "运行数据" : showChanges ? "参数修改" : "设备参数"}</h2>
            {telemetry && <button className="spp-text" onClick={() => showTelemetry(telemetry === "data" ? "bindings" : "data")}>
              {telemetry === "data" ? "数据绑定" : "运行数据"}</button>}
            <button className="spp-text" onClick={() => showTelemetry(telemetry ? false : "data")}>
              {telemetry ? "返回配置" : "运行数据"}</button>
            {!telemetry && (items.length > 0 || showChanges) && <button className="spp-text" onClick={() => setShowChanges(!showChanges)}>
              {showChanges?"设备参数":"修改 " + items.length + " 项"}</button>}</div>
          <div className="spp-fields" key={telemetry || (focused ? "alert" : "parameters")}>
            {!history && !telemetry && !showChanges && editable && startup.panel(!ready || trial.busy,source=>{
              change(source,source.parameter,"-1");
              setSeconds("28800");
            },programOutputs,run)}
            {!history && telemetry !== "bindings" && !showChanges && <BatchReview project={project} run={run} player={player} />}
            {telemetry === "bindings" && displayed ? <BindingPanel key={displayed.id} frame={displayed}
              readings={frameReadings} player={player} store={bindings} editable={editable} selected={current?.device} />
            : telemetry ? <Telemetry player={player} readings={frameReadings} seconds={duration} /> : <>
            {focused && <AlertDetail alert={focused} readings={readings} locate={locateAlert} close={() => setAlert(undefined)} />}
            {showChanges && loadedOrder && <div className="spp-changes">
              <button className="spp-text" onClick={()=>{ chooseOrder(loadedOrder.id); setScreen("orders"); }}>
                {loadedOrder.number} · {body===runBody(executionPlan(loadedOrder,targetMode,factory)) ? "查看订单" : "参数已调整，返回订单"}
              </button>
            </div>}
            {showChanges && <div className="spp-changes">
              <div><b>本次修改 · {items.length}</b>{canClear &&
                <button className="spp-text" disabled={!ready} onClick={clearScope}>清空手动修改</button>}</div>
              {!items.length && <p>使用原始参数</p>}
              {items.map((d,i) => <div key={parameterKey(d.frame,d.device,d.parameter)}>
                <button title={d.frame.path} className="spp-change" onClick={() => {
                  const n = nodes.find(n => n.frame.id===d.frame.id && n.device.id===d.device.id);
                  if (n) {pick(n);setShowChanges(false);}
                }}>
                  <small>{d.frame.name} / {deviceTitle(d.device)}</small>
                  {parameterLabel(d.parameter.key)}　{d.parameter.value} → <b>{d.text}</b> {d.parameter.unit}
                  {errors[i] && <small className="spp-invalid">{errors[i]}</small>}
                </button>
                <button aria-label={"撤销 "+deviceTitle(d.device)+" "+parameterLabel(d.parameter.key)}
                  className="spp-text" disabled={!ready} onClick={() => change(d,d.parameter,"")}>撤销</button>
              </div>)}
            </div>}
            {current && selection ? <Inspector key={selection} node={current} drafts={drafts} ready={ready} change={change}
              readings={<DeviceReadings player={player} readings={selectedReadings} />}
              preferred={stripKeys[selection]} showOnStrip={runnable ? key => setStripKeys(prev => ({ ...prev, [selection]: key })) : undefined} />
              : <p>选择设备查看参数。</p>}
            </>}
          </div>
        </aside>}
      </section>
      {!history && !reviewing && (!runnable || (target && target.id !== controller?.id) || hidden > 0 || !valid || runs.error) &&
        <div className="spp-notice" role="status">
          {!runnable ? "当前框架没有可用事件控制器，仅供查看。" :
            target && target.id !== controller?.id ? "该子线联动上级场景 " + controller?.name + "，仅统计所选范围内的出口。" : ""}
          {hidden > 0 && " 范围外的 "+hidden+" 项修改已保留，本次不提交。"}
          {!valid && <button onClick={() => {setRight(true);showTelemetry(false);setShowChanges(true);}}>{items.length>500?"单次最多修改 500 项":"部分修改无效，查看修改"}</button>}
          {runs.error}
        </div>}
      {external && <div className="spp-trial-note" role="status">
        {monitor.info}
        {snapshot.ignored>0 && " · 已排除 "+snapshot.ignored+" 个质量异常点位"}
        {monitor.truncated && <strong className="pm-amber"> 记录已截断，请缩小时间区间。当前仅展示已载入的快照。</strong>}
      </div>}
      {clip && !frameReadings.length && !replay?.length && <div className="spp-trial-note" role="status">当前框架没有可用读数，请切换画面。</div>}
      {!history && !clip && !external && <div className="spp-trial-note" role="status">
        {run && resultActions(run)}
        {bindings.error && <><button onClick={() => { setRight(true); showTelemetry("bindings"); }}>检查数据绑定</button> · </>}
        {startup.error ? startup.error : !trial.busy && startup.message && !run ? startup.message :
          trial.error ? <>{trial.error} <button onClick={trial.retry}>重新查询</button></> :
          live.enabled ? <>{trial.controlling || (run?.clockApplied ?? -1) < (run?.clockRevision ?? 0)
            ? (run?.status === "queued" ? "等待节点启动" : "等待 Plant 确认控制指令…")
            : !playing ? "Plant 已暂停" : live.message} {scope && <>
            {frames.find(f => f.id === scope.frameId)?.name} · Plant 已算至 {scope.seconds < 1 ? "00:00:00" : durationClock(Math.floor(scope.seconds))} · {player.speed}× · 完成后可拖动回放
          </>} <button onClick={results}>仿真结果</button></> :
          trial.busy ? <>后台正在计算，请稍候。可在<button onClick={results}>仿真结果</button>中查看进度和结果。</> :
          run?.status === "failed" ? <>{run.message || "本次计算失败。"} <button onClick={results}>查看仿真结果</button></> :
          programEnd(run) ? <>行为树已让 Plant 提前停止，显示停止时的出口计数。<button onClick={results}>查看仿真结果</button></> :
          summary && !summary.complete ? "仿真提前结束，未生成完整时长的预计产出。" :
          summary && !player.enabled ? <>该记录没有回放轨迹。{editable && "可重新计算以采集轨迹。"} <button onClick={results}>查看仿真结果</button></> :
          summary && !dynamics?.length ? <>该记录只有工件轨迹。{editable && <button disabled={!canSubmit} onClick={() => void submit()}>重新计算并采集运行数据</button>}</> :
          summary && run?.result?.scopes.some(scope => !scope.replay && !scope.dynamics) ? <>部分范围没有轨迹，仅播放已采集的数据。<button onClick={results}>查看仿真结果</button></> :
          null}
      </div>}
      <footer className="spp-bottom" hidden={history}>
        {monitoring && !external && !clip && !player.enabled ? <div className="pm-line pm-dock">
          <span>{trial.busy || trial.checking ? "等待仿真数据…" : "暂无动画，请在数字孪生中开始计算，或在方案对比中回放记录。"}</span>
          <button onClick={()=>setScreen("twin")}>返回数字孪生</button>
        </div> : reviewing && !player.live ? <PlaybackDock monitor={monitor} player={player} readings={readings} snapshot={snapshot}
          clipEnd={external ? undefined : clip?.end ?? duration} runId={external ? undefined : clip?.run.id ?? run?.id} version={project.version}/> : <>
        {!monitoring && factory && editable && <div className="smt-execution">
          <span>执行订单</span>
          <Select aria-label="执行订单" value={scheduled?.id??""} disabled={sending||trial.busy||startup.preparing}
            onValueChange={id=>{
              if(!id){setLoadedOrder(undefined);return;}
              const order=choices.find(o=>o.id===id);
              if(order)configureOrder(order);
            }}>
            <option value="">SPP 内置排产表</option>
            {scheduled && !choices.some(o=>o.id===scheduled.id) && <option value={scheduled.id}>{scheduled.number} · 已载入</option>}
            {choices.map(o=><option key={o.id} value={o.id}>{o.number} · {o.quantity} 件</option>)}
          </Select>
          {scheduled && factory.mode && <ProductionMode targetMode={targetMode} setTargetMode={setTargetMode}
            disabled={sending||trial.busy||startup.preparing}/>}
          <button disabled={sending||trial.busy} onClick={()=>setScreen("orders")}>管理排产</button>
          {incompatible ? <span role="alert">请切回 SMT_Orders 主场景，关闭行为树并还原投料数量。</span> :
            <span>{available.error?"订单列表加载失败，请进入订单管理重试。":scheduled && targetMode==="until"?"全部良品达标即停，仿真时长为上限。":scheduled && targetMode?"不良品按原线、原产品补料，至良品达标或时间结束。":"选单时一并载入保存的设备参数和时长。"}</span>}
        </div>}
        {!monitoring && <StationStrip items={matches} selected={selection} pick={pick} runnable={runnable} stripKeys={stripKeys} drafts={drafts} />}
        <div className="spp-controls">
          {editable && <div className="spp-run-actions" role="group" aria-label="仿真计算">
            {!monitoring && <button className="spp-quick" disabled={!canSubmit} onClick={() => void submit()}
              title="按当前配置在后台计算，完成后自动回放已采集的动画">
              <Icon name="bolt" size={16} />快速计算
            </button>}
            {run?.live && pending(run) ? <button className="spp-stop" disabled={!!stopping}
              title="终止本次实时计算，保留参数和计算记录" onClick={() => void stopRun(run)}>
              <Icon name="stop" size={16} />{stopping === run.id ? "停止中…" : "停止计算"}
            </button> : <button className="spp-live" disabled={!canSubmit} onClick={() => void submit(true)}
              title="按所选倍速运行 Plant，暂停和继续同时控制计算与动画">
              <Icon name="trend" size={16} />实时计算
            </button>}
            {!monitoring && canClear && <button className="spp-undo" disabled={!ready} onClick={clearScope} title="清空手动修改" aria-label="清空本次修改"><Icon name="reset" /></button>}
          </div>}
          <div className="spp-playback">
            <Select disabled={sending || (player.live && (!editable || trial.controlling))} title="实时计算时同步调节 Plant 和动画倍速，回放时调节动画倍速" className="spp-speed" compactOptions aria-label="回放倍速" value={player.speed}
              onValueChange={speed => player.setSpeed(Number(speed))}>
              {[0.5, 1, 2, 4, 8, 16, 60, 240].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
            </Select>
            {player.enabled && <button className="spp-play" onClick={player.toggle} aria-label={playbackLabel}
              disabled={player.live && (!editable || trial.controlling)} title={player.live ? playbackLabel + "与动画" : playbackLabel}>
              <Icon name={playing ? "pause" : "play"} size={16} /><span>{playbackLabel}</span>
            </button>}
            {player.enabled ? <ReplayTrack player={player} duration={duration} /> :
            <div className="spp-duration-track" role="group" aria-label="计划仿真区间">
              <span>00:00:00</span>
              <input id="spp-duration-slider" aria-label="设置仿真时长" type="range" min={1} max={maxDuration}
                title="拖动调整仿真结束时间" disabled={!ready} value={validDuration ? duration : 1}
                aria-valuetext={validDuration ? "结束 " + clock : "时长无效"}
                onChange={e => setSeconds(e.target.value)}
                style={{ "--spp-duration-progress": progress } as CSSProperties} />
              <span className="spp-duration-end">结束 <strong>{clock}</strong></span>
            </div>}
          </div>
          {!monitoring && <><label className="spp-duration-field">
            <Icon name="clock" size={16} /><span className="spp-duration-label">仿真时长</span>
            <span className="spp-duration-input">
              <input type="text" inputMode="numeric" aria-label="仿真时长（秒）" maxLength={6}
                value={seconds} disabled={!ready} onChange={e => setSeconds(e.target.value)}
                aria-invalid={!validDuration} aria-describedby={validDuration ? undefined : "spp-duration-error"} />
              <span>秒</span>
            </span>
          </label>
          <div className="spp-duration-presets" role="group" aria-label="快捷时长">
            {durationPresets.map(preset => <button key={preset.seconds} type="button" disabled={!ready}
              aria-pressed={duration === preset.seconds} onClick={() => setSeconds(String(preset.seconds))}>
              {preset.label}
            </button>)}
          </div>
          </>}
          <button className="spp-history-button" onClick={results}>
            <Icon name="compare" size={17}/>仿真结果<span> · {busy.length ? busy.length+" 项进行中" : records?.filter(r => r.status === "ready").length ?? 0}</span>
          </button>
        </div>
        {!validDuration && <p id="spp-duration-error" className="spp-invalid" role="alert">
          请输入 1 至 86,400 之间的整数（秒）。
        </p>}
        </>}
      </footer>
    </>}
  </>;
}

function ObjectInfo({node:{frame,device}}: { node: Node }) {
  return <details className="spp-object-info">
    <summary>对象信息</summary>
    <dl>
      <dt>对象名</dt><dd>{device.name}</dd>
      <dt>类型</dt><dd>{device.type}</dd>
      <dt>框架</dt><dd>{frame.path}</dd>
      <dt>框架 ID</dt><dd>{frame.id}</dd>
      <dt>对象 ID</dt><dd>{device.id}</dd>
      {device.position && <><dt>坐标 (m)</dt><dd>{device.position.map((v,i)=>
        <span key={i}>{"XYZ"[i]} {+v.toFixed(3)} </span>)}</dd></>}
    </dl>
  </details>;
}

function Inspector({ node, drafts, controlled, ready, change, preferred, showOnStrip, readings }: {
  controlled?: Record<string,Draft>;
  readings: React.ReactNode;
  preferred?: string; showOnStrip?: (key: string) => void;
  node: Node; drafts: Record<string, Draft>; ready: boolean;
  change: (node: Node, parameter: Parameter, text: string) => void;
}) {
  const { device, frame } = node;
  const active = stripParameter(device, preferred);
  const multiple = device.parameters.some(p => p !== active && canChange(device, p));
  return <>
    <div className="spp-machine">
      <span><Icon name="chip" size={22} /></span>
      <div><h3>{deviceLabel(device)}</h3>
        <small>{deviceLabel(device) !== device.name && device.name + " · "}{device.type}</small></div>
    </div>
    {readings}
    {device.parameters.map(p => {
      const draft = drafts[parameterKey(frame,device,p)];
      const invalid = draft && parameterError(p.key,draft.text);
      const adjustable = canChange(device, p);
      return <div className="spp-field" key={p.key}>
        <div><b title={p.key}>{parameterLabel(p.key)}</b>
          {multiple && adjustable && showOnStrip && <button type="button" className="spp-strip-choice"
            aria-label={"底部显示" + parameterLabel(p.key)} aria-pressed={active === p}
            title={active === p ? "已在底部显示" : "在底部显示此参数"}
            onClick={() => showOnStrip(p.key)}><svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M6 3h8l-1 6 3 3H4l3-3zM10 12v5" strokeLinejoin="round" strokeLinecap="round" fill={active === p ? "currentColor" : "none"} />
            </svg></button>}
        </div>
        {controlled?.[parameterKey(frame,device,p)] ? <p>{draft.text} {p.unit} <small>启动树控制 · 原值 {p.value}</small></p> :
        ready && adjustable ? <>
          <label><input type="text" inputMode={p.key === "Number" ? "text" : "decimal"} maxLength={32}
            aria-label={parameterLabel(p.key)} value={draft?.text ?? ""} placeholder={p.value}
            aria-invalid={!!invalid} onChange={e => change(node,p,e.target.value)} />
            <span>{p.unit}</span>
          </label>
          {(draft || p.key === "Number") && <div>
            <small className={invalid ? "spp-invalid" : ""}>{invalid ||
              (draft ? "原值 " + p.value + (p.unit ?? "") : "")}
              {!invalid && p.key === "Number" && "  0 不投料，−1 不限"}</small>
            {draft && <button className="spp-text" onClick={() => change(node,p,"")} disabled={!ready}>还原</button>}
          </div>}
        </> : <p>{draft?.text ?? p.value} {p.unit} <small>只读</small></p>}
      </div>;
    })}
    {!device.parameters.length && <p>此对象没有可配置参数。</p>}
    <ObjectInfo node={node} />
  </>;
}

// Navigate the actual device list in the current scope. Its order does not imply a material flow path.
function StationStrip({ items, selected, pick, runnable, stripKeys, drafts }: {
  items: Node[]; selected?: string; pick: (n: Node) => void; runnable: boolean;
  stripKeys: Record<string, string>; drafts: Record<string, Draft>;
}) {
  const [size, setSize] = useState(8);
  const [page, setPage] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const index = items.findIndex(n => deviceKey(n.frame, n.device) === selected);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width) setSize(Math.max(1, Math.min(8, Math.floor((width - 60) / 140))));
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  },[]);
  useEffect(() => setPage(Math.max(0, Math.floor(index / size))), [index, size, selected]);
  // A model may already number its stations, with extra sources and drains in the list.
  const numbered = useMemo(() => items.some(({ device }) => /^\d+\s/u.test(device.label?.trim() ?? "")), [items]);
  const pages = Math.ceil(items.length / size);
  const start = Math.max(0, Math.min(pages - 1, page)) * size;
  return <div className="spp-stations" hidden={!items.length} aria-label="设备快捷选择" ref={ref}>
    {pages>1 && <button aria-label="上一组设备" className="spp-back" disabled={!start} onClick={() => setPage(start/size-1)}><Icon name="next" size={16}/></button>}
    {items.slice(start,start+size).map(({frame,device},i)=>{
      const key = deviceKey(frame, device);
      const p = runnable ? stripParameter(device, stripKeys[key]) : undefined;
      const draft = p && drafts[parameterKey(frame, device, p)];
      const invalid = draft && parameterError(draft.parameter.key, draft.text);
      const value = draft?.text.trim() ?? p?.value;
      const caption = !p ? "只读" : parameterLabel(p.key) + " " +
        (invalid ? "待修正" : p.key === "Number" && Number(value) === -1 ? "不限" : value + (p.unit || ""));
      return <button key={key} className="spp-station" aria-pressed={selected===key} onClick={() => pick(items[start+i])}
          title={frame.path+" / "+deviceTitle(device)}>
        {!numbered && <span>{String(start+i+1).padStart(2,"0")}</span>}
        <div><b>{deviceLabel(device)}</b>
          <small className={invalid ? "spp-invalid" : ""} data-readonly={!p} title={invalid || caption}><i/>{caption}</small>
        </div>
      </button>;
    })}
    {pages>1 && <button aria-label="下一组设备" disabled={start+size>=items.length} onClick={() => setPage(start/size+1)}><Icon name="next" size={16}/></button>}
  </div>;
}
