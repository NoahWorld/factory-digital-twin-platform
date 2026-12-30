import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PlantModelView } from "../../../../shared/plant-playback";
import { reportError } from "../api";
import { mountPreview, type PreviewControls, type PreviewProps, type PreviewTheme } from "./preview-scene";
import { deviceLabel, type Dynamics, type Replay } from "./model";
import { dynamicText, equipmentAt, uniqueStates, type Reading } from "./dynamics";
import { sceneReadings, stateLight } from "./dynamic-scene";
import { indexReplay } from "./replay-scene";
import { mountMap } from "./preview-map";
import { Coverage, type PlantCoverage } from "./coverage";
import "./preview.css";

type Status = "loading" | "ready" | "failed";
type Props = PreviewProps & {
  theme?: PreviewTheme;
  modelView?: PlantModelView;
  diagramOverlay?: ReactNode;
  hideTools?: boolean;
  hideStatus?: boolean;
  transparent?: boolean;
  upgrade?: { available: boolean; busy: boolean; run?: () => void; hasDrafts: boolean };
  equipment?: Reading[];
  showSelection?: boolean;
  focusRequest?: object;
  replay?: Replay[];
  dynamics?: Dynamics[];
  replayTime?: number;
  liveEnd?: number;
};

function Icon({ name }: { name: "cube" | "map" | "target" | "reset" }) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    {name === "cube" ? <path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10" /> :
      name === "map" ? <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" /> :
      name === "target" ? <><circle cx="12" cy="12" r="7" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /><circle cx="12" cy="12" r="1" /></> :
      <path d="M4 10a8 8 0 1 1 2 8M4 4v6h6" />}
  </svg>;
}

export function ModelPreview(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const diagram = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const scene = useRef<PreviewControls | null>(null);
  const map = useRef<PreviewControls | null>(null);
  const changeView = useRef(props.onViewChange);
  changeView.current = props.onViewChange;
  const editing = !!props.onViewChange;
  const select = useRef(props.onSelect);
  select.current = props.onSelect;
  const [status, setStatus] = useState<Status>("loading");
  const [retry, setRetry] = useState(0);
  const [hint, note] = useState("");
  const [mapHint, mapNote] = useState("");
  const [enhanced,setEnhanced] = useState(false);
  const [lines, setLines] = useState(false);
  const [help, toggleHelp] = useState(false);
  const [coverage, setCoverage] = useState<PlantCoverage>();
  const [ground, setGround] = useState({ enabled: false, estimated: false });
  const { path, selected, frame, projectId, upgrade, panelCamera } = props;
  const hasModel = !!path && frame.hasModel;
  const failed = hasModel && status === "failed";
  const flat = lines || !hasModel || failed;
  const hasNodes = !!frame.topology?.nodes.length;
  const interactive = flat ? hasNodes : status === "ready";
  const view = flat ? map : scene;
  const { replay, replayTime, dynamics, equipment } = props;
  const states = useMemo(()=>uniqueStates(equipment ?? []),[equipment]);
  const counts = replayTime === undefined || !states.length ? undefined : equipmentAt(states,replayTime);
  const sample = useMemo(() => dynamics?.length ? sceneReadings(frame, dynamics) : undefined, [frame, dynamics]);
  const readings = replayTime === undefined ? undefined : sample?.(replayTime);
  const current = selected && readings?.get(selected.id);
  const lookup = useMemo(() => replay?.length ? indexReplay(frame, replay) : undefined, [frame, replay]);
  // Active material stays end at the live snapshot's exclusive upper bound.
  // Instrument readings need the actual timestamp, including the new sample.
  const pose = replayTime === undefined ? undefined : lookup?.(props.liveEnd === replayTime ? Math.max(0, replayTime - 1e-6) : replayTime);

  // Switching to 2D does not reload the GLB or reset the camera. Changing the
  // frame in 2D only opens the new GLB when the user returns to 3D.
  useEffect(() => {
    setStatus("loading");
    setCoverage(undefined);
    note("");
    pin.current!.hidden = true;
    return () => { scene.current?.dispose(); scene.current = null; };
  }, [path, frame.id, projectId, hasModel, retry, panelCamera, editing]);

  useEffect(() => {
    if (flat || scene.current) return;
    function fail(reason: unknown) {
      reportError(reason, { operation: "plant-lines.preview", projectId, assetId: frame.id });
      scene.current?.dispose();
      scene.current = null;
      setStatus("failed");
    }
    try {
      const input: PreviewProps = { frame, path, projectId, panelCamera, onSelect: item => select.current(item),
        onViewChange: editing ? view => changeView.current?.(view) : undefined };
      scene.current = mountPreview(host.current!, pin.current!, input, ({ enabled, estimated }, report) => {
        setCoverage(report);
        setGround({ enabled, estimated });
        setStatus("ready");
      }, fail, note);
    } catch (reason) { fail(reason); }
  }, [flat, path, frame.id, projectId, hasModel, retry, panelCamera, editing]);

  useEffect(() => {
    if (!flat || !hasNodes) return;
    mapNote("");
    map.current = mountMap(diagram.current!, { frame, path, projectId, onSelect: item => select.current(item) }, mapNote) ?? null;
    return () => { map.current?.dispose(); map.current = null; };
  }, [flat, hasNodes, frame, path, projectId]);

  useEffect(() => {
    if (!flat && status==="ready") scene.current?.enhance?.(enhanced);
  }, [flat,status,enhanced,path,frame.id,projectId]);

  useEffect(() => {
    if (status==="ready") scene.current?.transparent?.(!!props.transparent);
  }, [status,props.transparent,path,frame.id,projectId]);

  // Seed the camera while the GLB loads so its first frame uses the saved view.
  useEffect(() => {
    view.current?.setModelView(props.modelView);
  }, [view, props.modelView, frame, path, projectId, hasModel, retry, panelCamera, editing]);

  useEffect(() => {
    if (interactive && props.theme) view.current?.setTheme?.(props.theme);
  }, [interactive, view, props.theme, frame, path, projectId]);

  const lastFocus = useRef<object | undefined>(undefined);
  useEffect(() => {
    if (!interactive || !view.current) return;
    const focus = !!props.focusRequest && props.focusRequest !== lastFocus.current;
    view.current.select(selected, focus);
    lastFocus.current = props.focusRequest;
  }, [selected, interactive, view, frame, path, props.focusRequest]);

  useEffect(() => {
    if (interactive) view.current?.playback(pose, readings);
  }, [pose, readings, interactive, view, frame, path]);

  const tips = editing ? (flat ? "左键移动组件，右键平移，滚轮缩放" : "左键移动组件，Alt + 左键旋转，右键平移，滚轮缩放")
    : flat ? "拖动平移，滚轮缩放，点击选择设备" : panelCamera
    ? "左键旋转，右键平移，滚轮缩放"
    : "左键旋转，右键平移，滚轮缩放，点击选择设备";
  const locateHint = flat ? mapHint : hint;
  const positionOnly = locateHint === "按 Plant 坐标定位 · 无独立网格";
  const missingLines = flat && hasNodes && !frame.topology?.edges.length;
  return <section className="spp-preview" aria-label="产线展示" data-mode={flat ? "2d" : "3d"}
    data-ready={interactive} onKeyDown={e=>{ if (e.key === "Escape") toggleHelp(false); }}>
    <div hidden={flat}>
      <div ref={host} className="spp-preview-surface" />
      <div ref={pin} className="spp-preview-pin" aria-hidden="true"><span>{selected && deviceLabel(selected)}</span></div>
    </div>
    <div ref={diagram} hidden={!flat} className="spp-preview-surface spp-diagram" />
    {!props.hideTools && <div className="spp-preview-tools">
      <div role="group" aria-label="展示方式">
        <button type="button" aria-pressed={!flat} disabled={!hasModel} onClick={() => {
          setLines(false);
          if (failed) setRetry(n => n + 1);
        }} title={hasModel ? "三维视图" : frame.warning || "当前版本未生成三维预览"}><Icon name="cube" />3D</button>
        <button type="button" aria-pressed={flat} onClick={() => setLines(true)}
          title="二维线路关系图"><Icon name="map" />2D</button>
      </div>
      {!flat && status === "ready" && <div role="group" aria-label="三维外观">
        <button type="button" aria-pressed={!enhanced} onClick={()=>setEnhanced(false)}
          title="按导入模型显示">原始</button>
        <button type="button" aria-pressed={enhanced} onClick={()=>setEnhanced(true)}
          title="根据几何特征优化圆角、材质、光照与接触阴影">增强</button>
      </div>}
      {!props.transparent && !flat && status === "ready" && <button type="button" aria-pressed={ground.enabled}
        title={ground.estimated ? "根据模型范围估算的参考地面，原模型保持不变" : "按 Plant 框架设置绘制的底板"}
        onClick={() => {
          scene.current?.ground?.(!ground.enabled);
          setGround({ ...ground, enabled: !ground.enabled });
        }}>
        {ground.estimated ? "参考地面" : "地板"}
      </button>}
      {selected && interactive && <button type="button" aria-label="定位所选设备" title="定位所选设备"
        onClick={() => view.current?.select(selected, true)}><Icon name="target" /></button>}
      <button type="button" aria-label={props.modelView ? "恢复看板视角" : "重置视角，显示全部"}
        title={props.modelView ? "恢复看板视角" : "重置视角，显示全部"} disabled={!interactive}
        onClick={() => view.current?.reset()}><Icon name="reset" /></button>
      <button className="spp-help-toggle" type="button" aria-label="操作说明" title={tips}
        aria-expanded={help} onClick={()=>toggleHelp(!help)}>
        <svg width="17" height="17" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="8"/><path d="M7.7 7.6a2.35 2.35 0 1 1 3.65 1.9C10 10.3 10 10.55 10 11.4M10 14h.01" strokeLinecap="round"/>
        </svg>
      </button>
    </div>}
    {!props.hideTools && help && <div className="spp-tips" role="note">{tips}
      {positionOnly && <div>{locateHint}</div>}
      {!!replay?.length && <div>绿色标记表示工件采样，数量仅包含当前框架。</div>}
    </div>}
    {!flat && status === "loading" && <div className="spp-preview-message" role="status">正在加载模型…</div>}
    {flat && !hasNodes && <div className="spp-preview-message spp-no-lines" role="status">
      {frame.topology ? <strong>当前框架没有可显示的物料流节点</strong> : <>
        <strong>此版本还没有二维线路数据</strong>
        {!upgrade?.available ? <span>请更新并重启 Java 后端与 SPP 解析服务，再刷新页面。</span> :
          upgrade.run ? <>
            <span>将使用已上传的 SPP 创建新版本，原版本和计算记录保留。</span>
            {upgrade.hasDrafts && <span>切换版本前请先处理未提交的参数修改。</span>}
            <button type="button" disabled={upgrade.busy || upgrade.hasDrafts} onClick={upgrade.run}>
              {upgrade.busy ? "正在提交…" : "重新解析线路"}
            </button>
          </> : <span>请由项目编辑者在最新版本重新解析线路。</span>}
      </>}
    </div>}
    <div className="spp-preview-help">
      {!props.hideStatus && counts && counts.total > 0 && <div className="spp-working-count" title={counts.total + " 个对象有状态读数"}>
        作业中 <strong>{counts.working}</strong> 台
      </div>}
      {props.showSelection && interactive && current && (current.state || current.display !== undefined || current.count !== undefined ||
        current.visible === false) && <div className="spp-object-reading" aria-live="off">
        <span>{deviceLabel(selected!)}</span>
        {current.state && <b style={{ color: stateLight(current.state) }}>{dynamicText("state", current.state)}</b>}
        {current.count !== undefined && <span>累计进入 <b>{current.count}</b></span>}
        {current.display !== undefined && <b>{current.display}</b>}
        {current.visible === false && <span>已隐藏</span>}
      </div>}
      {!props.hideStatus && interactive && replayTime !== undefined && !!replay?.length && <div className="spp-replay-info" title={pose && selected ? "所选设备上采样到 " + (pose.counts.get(selected.id) ?? 0) + " 件" : undefined}>
        {!pose ? "暂无工件轨迹" : <>工件采样 <b>{pose.pieces.length}</b> 件</>}
      </div>}
      {!props.hideStatus && !flat && coverage && <Coverage report={coverage} frame={frame} />}
      {!failed && frame.warning && (!hasModel || !flat) && !(coverage && frame.warning.includes("组件报告")) &&
        <div className="spp-preview-origin" title={frame.warning}>{frame.warning}</div>}
      {failed && <div>三维加载失败，请检查网络或 WebGL
        <button type="button" onClick={() => { setLines(false); setRetry(n => n + 1); }}>重试</button></div>}
      {interactive && (missingLines || (locateHint && !positionOnly)) && <span className="spp-preview-origin" role="status">
        {missingLines ? "未读取到连线，仅显示节点" : locateHint}
      </span>}
    </div>
    {flat && props.diagramOverlay}
  </section>;
}
