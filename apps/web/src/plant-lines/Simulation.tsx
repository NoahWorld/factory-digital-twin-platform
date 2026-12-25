import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNotifications } from "../components/NotificationProvider";
import { OrderBoard } from "./OrderBoard";
import type { Order } from "./orders";
import { Icon } from "../plant/LineIcon";
import { Select } from "../components/Select";
import { Forecast, PlaybackPreview, ReplayTrack, usePlayer, useTrial } from "./Trial";
import { canChange, collectChanges, controllerFor, deviceKey, deviceLabel, deviceTitle, displayFrame, durationClock, glbPath, lineHref, parameterError, parameterKey,
  parameterLabel, pending, projectPath, restorePlan, runBody, scopeFrames, stripParameter,
  type Device, type Draft, type Frame, type Parameter, type PlantProject, type PlantRoute, type Run } from "./model";
import { useResource } from "./Jobs";
import { RunHistory } from "./RunHistory";
import { indexChannels } from "./dynamics";
import { BindingPanel, useBindings } from "./BindingPanel";
import { bindScene } from "./bindings";
import { useLive } from "./useLive";
import { DeviceReadings, Telemetry } from "./Telemetry";

const durationPresets = [
  { seconds: 600, label: "10 分" }, { seconds: 3600, label: "1 小时" },
  { seconds: 14400, label: "4 小时" }, { seconds: 28800, label: "8 小时" },
];
const maxDuration = 86_400;
const pollRuns = (data: { runs: Run[] }) => data.runs.some(pending);
export type Screen = "twin" | "sim" | "compare" | "orders";
type Props = {
  project: PlantProject; route: PlantRoute; editable: boolean; screen: Screen;
  setScreen: (screen: Screen) => void; retrying: boolean; scanOrders?: () => void; reparse?: () => void;
};
type Node = { frame: Frame; device: Device };

export function Simulation({ project, route, editable, screen, setScreen, retrying, reparse, scanOrders }: Props) {
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  const [telemetry, showTelemetry] = useState<false | "data" | "bindings">(false);
  const bindings = useBindings(project.id, project.version);
  const [chosen, choose] = useState<{ scope: string; key: string }>();
  const [search, setSearch] = useState("");
  const [showAll, setAll] = useState(false);
  const [limit, setLimit] = useState(100);
  const [viewId, setView] = useState<string>();
  const [runId, selectRun] = useState<string>();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [stripKeys, setStripKeys] = useState<Record<string, string>>({});
  const [seconds, setSeconds] = useState("3600");
  const orders = screen === "orders";
  const history = screen === "compare" || orders;
  const notify = useNotifications();
  const [orderId, chooseOrder] = useState<string>();
  const [loadedOrder, setLoadedOrder] = useState<Order>();
  const runsPath = projectPath(project.id) + "/runs";
  const runs = useResource(runsPath + "?version=" + project.version, pollRuns);
  const frames = project.frames ?? [];
  const frameId = route.frame ?? "all";
  const target = frames.find(f => f.id === frameId);
  const controller = controllerFor(frames, frameId);
  const linked = useMemo(() => frames.some(f => f.controller) ? scopeFrames(frames, "all") : [], [frames]);
  const templates = frames.filter(f => !linked.includes(f));
  const active = useMemo(() => frameId === "all" && linked.length ? linked : scopeFrames(frames, frameId), [frames, frameId, linked]);
  const runnable = frameId === "all" ? !!linked.length : !!controller;
  const { changes, items, errors, valid } = collectChanges(Object.values(drafts), active);
  const hidden = Object.keys(drafts).length - changes.length;
  const duration = /^\d+$/.test(seconds) ? Number(seconds) : 0;
  const validDuration = duration >= 1 && duration <= maxDuration;
  const clock = durationClock(duration);
  const progress = validDuration ? (duration - 1) / (maxDuration - 1) : 0;
  const body = valid && validDuration && runnable
    ? runBody({ version: project.version, frameId, seconds: duration, changes }) : undefined;
  const initialBody = useRef(body);
  const trial = useTrial(project.id, body);
  const { sending, summary, run } = trial;
  const ready = editable && runnable && !sending && !retrying;
  const live = useLive(run);
  const player = usePlayer(trial, history, live.scope?.seconds);
  const replay = useMemo(() => live.scope?.replay ? [live.scope.replay] : summary?.replay, [live.scope, summary]);
  const dynamics = useMemo(() => live.scope?.dynamics ? [live.scope.dynamics] : summary?.dynamics, [live.scope, summary]);
  const sceneData = useMemo(() => bindScene(dynamics, bindings.links), [dynamics, bindings.links]);
  const readings = useMemo(() => indexChannels(frames, dynamics ?? []), [frames, dynamics]);
  const results = () => {
    if (run) selectRun(run.id);
    runs.reload();
    setScreen("compare");
  };
  function configureOrder(order: Order) {
    const next = restorePlan(frames, order);
    if (!next || order.version !== project.version || order.projectId !== project.id) {
      notify.error("无法还原此方案，请核对订单和模型版本。");
      return;
    }
    setDrafts(next); setSeconds(String(order.seconds));
    chooseOrder(order.id); setLoadedOrder(order); setSearch(""); choose(undefined); setView(undefined);
    if (frameId !== order.frameId) window.location.hash = lineHref({...route,frame:order.frameId});
    setScreen("sim");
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
    const next = { ...drafts };
    for (const d of items) delete next[parameterKey(d.frame,d.device,d.parameter)];
    setDrafts(next);
  }
  async function submit(realtime = false) {
    if (!ready) return;
    const created = await trial.submit(realtime);
    if (created) selectRun(created.id);
    runs.reload();
  }

  const nodes = useMemo(() => active.flatMap(frame => frame.objects.map(device => ({ frame, device }))), [active]);
  const editableNodes = useMemo(() => runnable ? nodes.filter(n => stripParameter(n.device)) : [], [nodes, runnable]);
  const all = showAll || !editableNodes.length;
  const matches = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = all ? nodes : editableNodes;
    return !query ? list : list.filter(({ frame, device }) =>
      [frame.path, device.name, device.label ?? "", device.type, ...device.parameters.flatMap(p => [p.key, parameterLabel(p.key)])]
        .some(t => t.toLowerCase().includes(query)));
  }, [nodes, editableNodes, all, search]);

  const initial = useMemo(() => displayFrame(active, target?.id), [active, target]);
  const frame = active.find(f => f.id === viewId) ?? initial;
  const selectedKey = chosen?.scope === frameId ? chosen.key : undefined;
  const selected = selectedKey ? nodes.find(n => deviceKey(n.frame, n.device) === selectedKey) : undefined;
  const current = selected ?? matches.find(n => n.frame === frame) ?? (search.trim() ? matches[0] : undefined);
  const displayed = current?.frame ?? frame;
  const frameReadings = useMemo(() => readings.filter(r => r.frame === displayed), [readings, displayed]);
  const selectedReadings = frameReadings.filter(r => r.device === current?.device &&
    (r.channel.points.length > 1 || !["position","rotation","visible"].includes(r.channel.kind)));
  const modified = new Set(items.map(d => deviceKey(d.frame, d.device)));
  // The detail poll can finish before the next history-list refresh.
  const busy = runs.data?.runs.filter(item => pending(item.id === run?.id ? run : item)) ?? [];
  const [previousScreen, setPrevious] = useState(screen);
  // A direct link or the browser's back button can change the scope without remounting.
  useEffect(() => {
    choose(undefined); setView(undefined); setSearch(""); setAll(false); setLimit(100);
  }, [frameId]);
  useEffect(() => {
    if (screen === "sim") { setRight(true); showTelemetry(false); }
    if (screen !== "compare") setPrevious(screen);
  }, [screen]);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const item = listRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    item?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [chosen, left, frameId, viewId]);
  function pick(node: Node) {
    const key = deviceKey(node.frame, node.device);
    const index = matches.indexOf(node);
    if (index < 0) { setAll(true); setSearch(""); }
    setLimit(Math.max(100, (index < 0 ? nodes.indexOf(node) : index) + 1));
    choose({ scope: frameId, key });
    setView(node.frame.id);
    showTelemetry(false);
    setRight(true);
  }
  const selection = current && deviceKey(current.frame, current.device);
  const scopes = <Select aria-label="仿真范围" value={frameId} disabled={sending}
    onValueChange={id => { window.location.hash = lineHref({ ...route, frame: id }); }}>
    <option value="all">全场景</option>
    {linked.length > 0 && <option disabled value="section-linked">产线 / 框架</option>}
    {linked.map(f => <option key={f.id} value={f.id}>{f.path}</option>)}
    {templates.length > 0 && <option disabled value="section-readonly">无控制器的框架</option>}
    {templates.map(f => <option key={f.id} value={f.id}>只读 · {f.path}</option>)}
  </Select>;

  return <>
    {orders && <OrderBoard project={project} current={body ? {version:project.version,frameId,seconds:duration,changes} : undefined}
      editable={editable && !retrying && !sending} runs={runs.data?.runs ?? []} selectedId={orderId} choose={chooseOrder}
      refreshRuns={()=>{runs.reload();trial.retry();}} results={id=>{selectRun(id); runs.reload(); setScreen("compare");}}
      loadedOrder={loadedOrder} onOrderChange={(id,updated)=>setLoadedOrder(o=>o?.id===id ? updated : o)}
      configure={configureOrder} replaceDraft={!!Object.keys(drafts).length || seconds!=="3600"}
      scanOrders={scanOrders} retrying={retrying} />}
    <div className="spp-summary" hidden={orders}>
      <div className="spp-kpis">
        <div className="spp-project"><small title={project.name}>{project.name}{!editable ? " · 只读" : ""}</small>
          {scopes}</div>
        <div><small>场景框架</small><strong>{active.length}<em>个</em></strong></div>
        <div><small>可调设备</small><strong>{editableNodes.length}<em>台</em></strong></div>
        <div><small>已改参数</small><strong>{items.length}<em>项</em></strong></div>
        <div className="spp-planned"><small>仿真时长</small><strong>{clock}</strong></div>
        <Forecast trial={trial} frames={frames} modified={body !== initialBody.current}
          valid={valid && validDuration} runnable={runnable} />
      </div>
      {!history && <div className="spp-tools">
        {editable && <button className="spp-live" aria-label="实时仿真"
          title="重新提交当前配置，跟随 Plant 加速仿真。完成后可拖动回放。"
          disabled={!ready || !body || trial.checking || trial.busy || !!trial.error}
          onClick={() => void submit(true)}>
          <Icon name="trend" /><span>实时仿真</span>
        </button>}
        <button onClick={() => setLeft(!left)} aria-pressed={left} aria-label="设备节点" title="显示或收起设备节点">
          <Icon name="panelLeft" /><span>设备节点</span>
        </button>
        <button onClick={() => setRight(!right)} aria-pressed={right} aria-label="参数配置" title="显示或收起参数配置">
          <Icon name="panelRight" /><span>参数配置</span>
        </button>
        <button aria-label="专注视图" aria-pressed={!left && !right} title={left || right ? "只看模型" : "展开两侧配置"}
          onClick={() => { const expand = !left && !right; setLeft(expand); setRight(expand); }}>
          <Icon name={left || right ? "zoom" : "restore"} />
        </button>
      </div>}
    </div>
    {screen === "compare" ? <section className="spp-history" aria-label="方案对比">
      <RunHistory frames={frames} runs={runs.data?.runs} error={runs.error} reload={runs.reload}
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
              <input aria-label="搜索设备、参数或框架" type="search" placeholder="搜索设备、参数或框架"
                value={search} onChange={e => { setSearch(e.target.value); setLimit(100); choose(undefined);
                  if (listRef.current) listRef.current.scrollTop = 0; }} />
            </label>
            <div>{["可调节点", "全部对象"].map((label, i) => <button key={label} aria-pressed={all === Boolean(i)}
              disabled={!i && !editableNodes.length} onClick={() => {
                setAll(Boolean(i)); setLimit(100); choose(undefined);
                if (listRef.current) listRef.current.scrollTop = 0;
              }}>{label}</button>)}</div>
          </div>
          <div className="spp-nodes" ref={listRef}>
            {matches.slice(0,limit).map(n => {
              const key = deviceKey(n.frame,n.device);
              return <button key={key} aria-pressed={key === selection} title={n.frame.path + " / " + deviceTitle(n.device)}
                onClick={() => pick(n)}>
                <Icon name={n.device.type === "Frame" ? "layers" : "chip"} size={17} />
                <span><b>{deviceLabel(n.device)}</b>
                  <small>{deviceLabel(n.device) !== n.device.name && n.device.name + " · "}{n.device.type} · {n.frame.name}</small></span>
                {modified.has(key) ? <em>已改</em> : <Icon name="next" size={13} />}
              </button>;
            })}
            {!matches.length && <p>没有匹配的对象。</p>}
            {matches.length > limit && <button className="spp-more" onClick={() => setLimit(limit+100)}>加载更多</button>}
          </div>
        </aside>}

        <div className="spp-viewport">
          {displayed && <Suspense fallback={<span className="spp-prepare">正在准备模型…</span>}>
            <PlaybackPreview player={player} live={!!live.scope} replay={replay} dynamics={sceneData} frame={displayed} projectId={project.id} path={displayed.hasModel ? glbPath(project,displayed) : ""}
              upgrade={{ available: !!project.acceptsTopology, busy: retrying || sending,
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

        {right && <aside className="spp-panel spp-editor">
          <div className="spp-caption spp-editor-head"><Icon name="sim" /><h2>{telemetry === "bindings" ? "数据绑定" : telemetry ? "运行数据" : screen === "sim" ? "仿真方案" : "设备参数"}</h2>
            {telemetry && <button className="spp-text" onClick={() => showTelemetry(telemetry === "data" ? "bindings" : "data")}>
              {telemetry === "data" ? "数据绑定" : "运行数据"}</button>}
            <button className="spp-text" onClick={() => showTelemetry(telemetry ? false : "data")}>
              {telemetry ? "返回配置" : "运行数据"}</button>
            {!telemetry && items.length > 0 && <button className="spp-text" onClick={() => setScreen(screen==="sim"?"twin":"sim")}>
              {screen==="sim"?"设备参数":"查看修改"}</button>}</div>
          <div className="spp-fields" key={telemetry || "parameters"}>
            {telemetry === "bindings" && displayed ? <BindingPanel key={displayed.id} frame={displayed}
              readings={frameReadings} player={player} store={bindings} editable={editable} selected={current?.device} />
            : telemetry ? <Telemetry player={player} readings={frameReadings} seconds={duration} /> : <>
            <DeviceReadings player={player} readings={selectedReadings} />
            {screen === "sim" && loadedOrder && <div className="spp-changes">
              <button className="spp-text" onClick={()=>{ chooseOrder(loadedOrder.id); setScreen("orders"); }}>
                {loadedOrder.number} · {body===runBody(loadedOrder) ? "查看订单" : "参数已调整，返回订单"}
              </button>
            </div>}
            {screen === "sim" && <div className="spp-changes">
              <div><b>本次修改 · {items.length}</b>{!!items.length &&
                <button className="spp-text" disabled={sending} onClick={clearScope}>清空本次</button>}</div>
              {!items.length && <p>未修改参数，将使用源文件运行基线。</p>}
              {items.map((d,i) => <div key={parameterKey(d.frame,d.device,d.parameter)}>
                <button title={d.frame.path} className="spp-change" onClick={() => {
                  const n = nodes.find(n => n.frame.id===d.frame.id && n.device.id===d.device.id);
                  if (n) {pick(n);setScreen("twin");}
                }}>
                  <small>{d.frame.name} / {deviceTitle(d.device)}</small>
                  {parameterLabel(d.parameter.key)}　{d.parameter.value} → <b>{d.text}</b> {d.parameter.unit}
                  {errors[i] && <small className="spp-invalid">{errors[i]}</small>}
                </button>
                <button aria-label={"撤销 "+deviceTitle(d.device)+" "+parameterLabel(d.parameter.key)}
                  className="spp-text" disabled={sending} onClick={() => change(d,d.parameter,"")}>撤销</button>
              </div>)}
              <p>每次试算使用独立副本，原工程保持不变。</p>
            </div>}
            {current && selection ? <Inspector key={selection} node={current} drafts={drafts} ready={ready} change={change}
              preferred={stripKeys[selection]} showOnStrip={runnable ? key => setStripKeys(prev => ({ ...prev, [selection]: key })) : undefined} />
              : <p>选择设备查看参数。</p>}
            </>}
          </div>
        </aside>}
      </section>
      {!history && (!runnable || (target && target.id !== controller?.id) || hidden > 0 || !valid || runs.error) &&
        <div className="spp-notice" role="status">
          {!runnable ? "当前框架没有可用事件控制器，仅供查看。" :
            target && target.id !== controller?.id ? "该子线联动上级场景 " + controller?.name + "，仅统计所选范围内的出口。" : ""}
          {hidden > 0 && " 范围外的 "+hidden+" 项修改已保留，本次不提交。"}
          {!valid && <button onClick={() => {setRight(true);setScreen("sim");}}>{items.length>500?"单次最多修改 500 项":"部分修改无效，查看修改"}</button>}
          {runs.error}
        </div>}
      {!history && <div className="spp-trial-note" role="status">
        {bindings.error && <><button onClick={() => { setRight(true); showTelemetry("bindings"); }}>检查数据绑定</button> · </>}
        {trial.error ? <>{trial.error} <button onClick={trial.retry}>重新查询</button></> :
          live.enabled ? <>{live.message} {live.scope && <>
            {frames.find(f => f.id === live.scope?.frameId)?.name} · {live.paused ? "画面已暂停，计算继续" : "跟随 Plant 加速采样"} · 完成后可拖动回放
          </>} <button onClick={results}>仿真结果</button></> :
          trial.busy ? <>后台正在计算，请稍候。可在<button onClick={results}>仿真结果</button>中查看进度和结果。</> :
          run?.status === "failed" ? <>{run.message || "本次计算失败。"} <button onClick={results}>查看仿真结果</button></> :
          summary && !summary.complete ? "仿真提前结束，未生成完整时长的预计产出。" :
          summary && !player.enabled ? <>该记录没有回放轨迹。{editable && "可重新计算以采集轨迹。"} <button onClick={results}>查看仿真结果</button></> :
          summary && !dynamics?.length ? <>该记录只有工件轨迹。{editable && <button disabled={!ready} onClick={() => void submit()}>重新计算并采集运行数据</button>}</> :
          summary && run?.result?.scopes.some(scope => !scope.replay && !scope.dynamics) ? <>部分范围没有轨迹，仅播放已采集的数据。<button onClick={results}>查看仿真结果</button></> :
          null}
      </div>}
      <footer className="spp-bottom" hidden={history}>
        <StationStrip items={matches} selected={selection} pick={pick} runnable={runnable} stripKeys={stripKeys} drafts={drafts} />
        <div className="spp-controls">
          <div className="spp-run-actions">
            {live.scope ? <button className="spp-play" onClick={live.toggle} title="仅控制画面，Plant 继续计算">
              <Icon name={live.paused ? "play" : "pause"} size={16} />
              {live.paused ? "恢复跟随" : "暂停画面"}
            </button> : player.enabled ? <>
              <button className="spp-play" onClick={player.toggle}>
                <Icon name={player.playing ? "pause" : "play"} size={16} />
                {player.playing ? "暂停动画" : "播放动画"}
              </button>
              <select className="spp-speed" aria-label="回放倍速" value={player.speed}
                onChange={e => player.setSpeed(Number(e.target.value))}>
                {[1, 4, 16, 60, 240].map(speed => <option key={speed} value={speed}>{speed}×</option>)}
              </select>
            </> : <button className="spp-play" disabled={!ready || !body || trial.checking || trial.busy || !!trial.error}
              onClick={() => void submit()}><Icon name="play" size={16} />
              {sending ? "正在提交…" : trial.busy ? "后台计算中" : trial.checking ? "查询结果…" :
                run ? "重新计算" : "提交仿真计算"}</button>}
            <button className="spp-undo" disabled={!items.length || sending} onClick={clearScope} title="清空本次修改" aria-label="清空本次修改"><Icon name="reset" /></button>
          </div>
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
          <label className="spp-duration-field">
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
          <button className="spp-history-button" onClick={results}>
            <Icon name="compare" size={17}/>仿真结果 · {busy.length ? busy.length+" 项进行中" : runs.data?.runs.length ?? 0}
          </button>
        </div>
        {!validDuration && <p id="spp-duration-error" className="spp-invalid" role="alert">
          请输入 1 至 86,400 之间的整数（秒）。
        </p>}
      </footer>
    </>}
  </>;
}

function Inspector({ node, drafts, ready, change, preferred, showOnStrip }: {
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
    <small className="spp-location">{frame.path}</small>
    {device.parameters.map(p => {
      const draft = drafts[parameterKey(frame,device,p)];
      const invalid = draft && parameterError(p.key,draft.text);
      const adjustable = canChange(device, p);
      return <div className="spp-field" key={p.key}>
        <div><b title={p.key}>{parameterLabel(p.key)}</b>
          {multiple && adjustable && showOnStrip && <button type="button" className="spp-strip-choice"
            aria-label={"底部显示" + parameterLabel(p.key)} aria-pressed={active === p}
            onClick={() => showOnStrip(p.key)}>底部显示</button>}
        </div>
        {ready && adjustable ? <>
          <label><input type="text" inputMode={p.key === "Number" ? "text" : "decimal"} maxLength={32}
            aria-label={parameterLabel(p.key)} value={draft?.text ?? ""} placeholder={p.value}
            aria-invalid={!!invalid} onChange={e => change(node,p,e.target.value)} />
            <span>{p.unit}</span>
          </label>
          <div>
            <small className={invalid?"spp-invalid":""}>{invalid || ("原始值　"+p.value+" "+(p.unit??""))}
              {p.key === "Number" && "（-1 表示不限）"}</small>
            {draft && <button className="spp-text" onClick={() => change(node,p,"")} disabled={!ready}>还原</button>}
          </div>
        </> : <p>{p.value} {p.unit} <small>只读</small></p>}
      </div>;
    })}
    {!device.parameters.length && <p>此对象没有可配置参数。</p>}
    {device.position && <div className="spp-coords">
      <small>设备坐标（米）</small>
      <div>{device.position.map((v,i)=><span key={i}><b>{"XYZ"[i]}</b> {+v.toFixed(3)}</span>)}</div>
    </div>}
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
