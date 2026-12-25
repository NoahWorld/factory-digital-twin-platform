import { useEffect, useMemo, useRef, useState } from "react";
import { reportError } from "../api";
import { mountPreview, type PreviewControls, type PreviewProps } from "./preview-scene";
import { deviceLabel, type Dynamics, type Replay } from "./model";
import { dynamicText } from "./dynamics";
import { sceneReadings, stateLight } from "./dynamic-scene";
import { indexReplay } from "./replay-scene";
import { mountMap } from "./preview-map";
import "./preview.css";

type Status = "loading" | "ready" | "failed";
type Props = PreviewProps & {
  upgrade?: { available: boolean; busy: boolean; run?: () => void; hasDrafts: boolean };
  replay?: Replay[];
  dynamics?: Dynamics[];
  replayTime?: number;
  live?: boolean;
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
  const select = useRef(props.onSelect);
  select.current = props.onSelect;
  const [status, setStatus] = useState<Status>("loading");
  const [retry, setRetry] = useState(0);
  const [hint, note] = useState("");
  const [mapHint, mapNote] = useState("");
  const [lines, setLines] = useState(false);
  const [ground, setGround] = useState({ enabled: false, estimated: false });
  const { path, selected, frame, projectId, upgrade } = props;
  const hasModel = !!path && frame.hasModel;
  const failed = hasModel && status === "failed";
  const flat = lines || !hasModel || failed;
  const hasNodes = !!frame.topology?.nodes.length;
  const interactive = flat ? hasNodes : status === "ready";
  const view = flat ? map : scene;
  const { replay, replayTime, dynamics } = props;
  const sample = useMemo(() => dynamics?.length ? sceneReadings(frame, dynamics) : undefined, [frame, dynamics]);
  const readings = replayTime === undefined ? undefined : sample?.(replayTime);
  const current = selected && readings?.get(selected.id);
  const lookup = useMemo(() => replay?.length ? indexReplay(frame, replay) : undefined, [frame, replay]);
  // Active material stays end at the live snapshot's exclusive upper bound.
  // Instrument readings need the actual timestamp, including the new sample.
  const pose = replayTime === undefined ? undefined : lookup?.(props.live ? Math.max(0, replayTime - 1e-6) : replayTime);

  // Switching to 2D does not reload the GLB or reset the camera. Changing the
  // frame in 2D only opens the new GLB when the user returns to 3D.
  useEffect(() => {
    setStatus("loading");
    note("");
    pin.current!.hidden = true;
    return () => { scene.current?.dispose(); scene.current = null; };
  }, [path, frame.id, projectId, hasModel, retry]);

  useEffect(() => {
    if (flat || scene.current) return;
    function fail(reason: unknown) {
      reportError(reason, { operation: "plant-lines.preview", projectId, assetId: frame.id });
      scene.current?.dispose();
      scene.current = null;
      setStatus("failed");
    }
    try {
      const input: PreviewProps = { frame, path, projectId, onSelect: item => select.current(item) };
      scene.current = mountPreview(host.current!, pin.current!, input, ({ enabled, estimated }) => {
        setGround({ enabled, estimated });
        setStatus("ready");
      }, fail, note);
    } catch (reason) { fail(reason); }
  }, [flat, path, frame.id, projectId, hasModel, retry]);

  useEffect(() => {
    if (!flat || !hasNodes) return;
    mapNote("");
    map.current = mountMap(diagram.current!, { frame, path, projectId, onSelect: item => select.current(item) }, mapNote) ?? null;
    return () => { map.current?.dispose(); map.current = null; };
  }, [flat, hasNodes, frame, path, projectId]);

  useEffect(() => {
    if (interactive) view.current?.select(selected);
  }, [selected, interactive, view, frame, path]);

  useEffect(() => {
    if (interactive) view.current?.playback(pose, readings);
  }, [pose, readings, interactive, view, frame, path]);

  return <section className="spp-preview" aria-label="产线展示">
    <div hidden={flat}>
      <div ref={host} className="spp-preview-surface" />
      <div ref={pin} className="spp-preview-pin" aria-hidden="true"><span>{selected && deviceLabel(selected)}</span></div>
    </div>
    <div ref={diagram} hidden={!flat} className="spp-preview-surface spp-diagram" />
    <div className="spp-preview-tools">
      <div role="group" aria-label="展示方式">
        <button type="button" aria-pressed={!flat} disabled={!hasModel} onClick={() => {
          setLines(false);
          if (failed) setRetry(n => n + 1);
        }} title={hasModel ? "三维视图" : frame.warning || "当前版本未生成三维预览"}><Icon name="cube" />3D</button>
        <button type="button" aria-pressed={flat} onClick={() => setLines(true)}
          title="二维线路关系图"><Icon name="map" />2D</button>
      </div>
      {!flat && status === "ready" && <button type="button" aria-pressed={ground.enabled}
        title={ground.estimated ? "根据模型范围估算的参考地面，原模型保持不变" : "按 Plant 框架设置绘制的底板"}
        onClick={() => {
          scene.current?.ground?.(!ground.enabled);
          setGround({ ...ground, enabled: !ground.enabled });
        }}>
        {ground.estimated ? "参考地面" : "地板"}
      </button>}
      {selected && interactive && <button type="button" aria-label="定位所选设备" title="定位所选设备"
        onClick={() => view.current?.select(selected, true)}><Icon name="target" /></button>}
      <button type="button" aria-label="重置视角，显示全部" title="重置视角，显示全部" disabled={!interactive}
        onClick={() => view.current?.reset()}><Icon name="reset" /></button>
    </div>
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
    <div className="spp-preview-help" role="status">
      {interactive && current && (current.state || current.display !== undefined || current.count !== undefined ||
        current.visible === false) && <div className="spp-object-reading" aria-live="off">
        <span>{deviceLabel(selected!)}</span>
        {current.state && <b style={{ color: stateLight(current.state) }}>{dynamicText("state", current.state)}</b>}
        {current.count !== undefined && <span>累计进入 {current.count}</span>}
        {current.display !== undefined && <b>{current.display}</b>}
        {current.visible === false && <span>已隐藏</span>}
      </div>}
      {interactive && replayTime !== undefined && !!replay?.length && <div className="spp-replay-info" aria-live="off">
        {!pose ? "本框架无工件轨迹" : !pose.pieces.length ? "当前时刻未采样到工件" :
          <>工件示意 · 本框架 {pose.pieces.length} 件{selected && <> · 所选设备 {pose.counts.get(selected.id) ?? 0} 件</>}</>}
      </div>}
      {!failed && frame.warning && (!hasModel || !flat) &&
        <div className="spp-preview-origin" title={frame.warning}>{frame.warning}</div>}
      {failed && <div>三维加载失败，请检查网络或 WebGL
        <button type="button" onClick={() => { setLines(false); setRetry(n => n + 1); }}>重试</button></div>}
      {interactive && (flat ? mapHint || (frame.topology?.edges.length ?
        "拖动平移 · 滚轮缩放 · 点选设备" : "此框架未读取到连接关系，仅显示二维节点") :
        hint || "左键旋转 · 右键平移 · 滚轮缩放 · 点击设备查看参数")}
    </div>
  </section>;
}
