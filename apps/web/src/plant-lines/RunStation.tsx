import { auditDownload } from "../auditDownload.ts";
import { useEffect, useRef, useState } from "react";
import { Select } from "../components/Select";
import { mountStation, type SwitchRecord } from "./line-stage";
import { commands, send, useFeed, type Action, type Receipt, type State, type Video } from "./line-telemetry";
import "./run-station.css";

type Stage = Awaited<ReturnType<typeof mountStation>>;
const clock = (n: number) => new Date(n).toTimeString().slice(0, 8) + "." + String(n % 1000).padStart(3, "0");
const time = (n?: number | null) => n == null ? "—" : n + " ms";

function ScenePaths({ stage }: { stage: Stage }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [paths, setPaths] = useState(stage.paths);
  const [error, setError] = useState("");
  const stations = stage.manifest.stations;
  function open() {
    setPaths({ ...stage.paths });
    setError("");
    dialog.current!.showModal();
  }
  return <>
    <button className="secondary-button" onClick={open}>跳转路径</button>
    <dialog className="u2-paths" aria-label="跳转路径" ref={dialog}>
      <form onSubmit={event => {
        event.preventDefault();
        try {
          stage.savePaths(paths);
          dialog.current!.close();
        } catch (e) { setError("保存路径失败，" + String(e)); }
      }}>
        <h3>整线总览 · 跳转路径</h3>
        <div><span>点选模型</span><span>目标场景</span></div>
        {stations.map(s => <label key={s.nodeName}>
          {s.label}
          <select aria-label={s.label + "目标场景"} value={paths[s.nodeName]}
            onChange={e => setPaths({ ...paths, [s.nodeName]: e.target.value })}>
            {stations.map(t => <option key={t.nodeName} value={t.nodeName}>{t.label}</option>)}
          </select>
        </label>)}
        <small>各设备场景通过“返回全线”回到总览。设置保存在本机浏览器。</small>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button className="secondary-button" type="button" onClick={() =>
            setPaths(Object.fromEntries(stations.map(s => [s.nodeName, s.nodeName])))}>恢复默认</button>
          <div className="pl-spacer" />
          <button type="button" className="secondary-button" onClick={() => dialog.current!.close()}>取消</button>
          <button type="submit" className="primary-button">保存路径</button>
        </footer>
      </form>
    </dialog>
  </>;
}

function Camera() {
  const { data, error } = useFeed<Video>("status", true);
  const image = useFeed<string>("frame.jpg", !!data?.online);
  return <section className="pl-panel u2-camera">
    <header><h3>接驳台监控</h3><b>RTSP · CAM 01</b></header>
    {data?.online && image.data ? <img alt="接驳台模拟摄像机实时画面" src={image.data} /> :
      <p role="status">{error || image.error || (data?.online ? "解码中…" : "等待 RTSP 视频流…")}</p>}
    {data && <footer><span>{data.sdk}</span><span>{data.online ? data.width + " × " + data.height + " · " + data.frames + " 帧" : "离线"}</span></footer>}
  </section>;
}

function History({ rows, elapsed }: { rows: Receipt[]; elapsed: Map<string, number> }) {
  return <div className="u2-history">
    <table aria-label="最近五条控制记录">
      <thead><tr>{["下发时间", "指令编号", "操作", "设备反馈", "执行时间", "下发至执行", "点击至回执"].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.slice(0, 5).map(r => <tr key={r.id}>
        <td>{clock(r.sentAt)}</td><td title={r.id}>{r.id.slice(0, 8)}</td><td>{commands[r.action]}</td>
        <td className={r.status === "executed" ? "" : "u2-alarm"}>
          {r.reason || (r.interlocked ? "联锁停机" : r.running ? "运行" : "停止") + " · " + r.speed + "%"}
        </td>
        <td>{r.executedAt == null ? "—" : clock(r.executedAt)}</td>
        <td>{time(r.executedAt == null ? null : r.executedAt - r.sentAt)}</td>
        <td>{time(elapsed.get(r.id))}</td>
      </tr>)}</tbody>
    </table>
    {!rows.length && <p>暂无控制记录</p>}
  </div>;
}

export default function RunStation({ isAdmin }: { isAdmin: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>();
  const [failure, setFailure] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [hasSources, setHasSources] = useState(false);
  const [locked, setLocked] = useState(false);
  const [grid, setGrid] = useState(true);
  const [switches, setSwitches] = useState<SwitchRecord[]>([]);
  const [speed, setSpeed] = useState(60);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const elapsed = useRef(new Map<string, number>());
  const { data, error } = useFeed<State>("state", !!stage);
  const meta = stage?.manifest;
  const last = switches[0];
  const station = meta?.stations.find(s => s.nodeName === last?.station);
  const stationLabel = station && station.nodeName !== "transfer" ? station.label : "接驳台";
  const online = data?.online;
  const [latest, setLatest] = useState<Receipt>();
  const history = data?.history ?? [];
  // The command reply can arrive before the next telemetry snapshot.
  const rows = latest && latest.sentAt >= (history[0]?.sentAt ?? 0) && !history.some(r => r.id === latest.id)
    ? [latest, ...history].slice(0, 100) : history;

  useEffect(() => {
    const abort = new AbortController();
    if (import.meta.env.DEV) {
      void fetch("/__line/sources", { signal: abort.signal })
        .then(response => response.ok ? response.json() : null)
        .then(result => { if (!abort.signal.aborted) setHasSources(result?.available === true); })
        .catch(() => { /* The isolated engineering sandbox is optional. */ });
    }
    mountStation(host.current!, abort.signal, r => setSwitches(s => [r, ...s.slice(0, 99)]))
      .then(view => { if (!abort.signal.aborted) setStage(view); })
      .catch(e => {
        if (!abort.signal.aborted) {
          console.error("U2 初始化失败", e);
          setFailure(/HTTP 40[13]/.test(String(e)) ? "请重新登录并确认 3D 访问权限。" :
            import.meta.env.DEV ? "运行台未就绪，请启动 U2 模拟服务后重试。" : "请检查模拟服务与模型版本后重试。");
        }
      });
    return () => abort.abort();
  }, [attempt]);
  useEffect(() => {
    if (data?.online) stage?.move(data.position);
  }, [stage, data?.position, online]);

  async function issue(action: Action) {
    const start = performance.now();
    setPending(true);
    setNotice("");
    try {
      const reply = await send(action, speed);
      if (reply.receivedAt !== null) elapsed.current.set(reply.id, Math.ceil(performance.now() - start));
      setLatest(reply);
      setNotice(reply.reason || "");
    } catch (e) {
      setNotice("未能确认执行结果，请先核对设备状态。" + String(e));
    } finally { setPending(false); }
  }

  function download() {
    const records = rows.map(r => ({ ...r, clickToReplyMs: elapsed.current.get(r.id) ?? null }));
    const blob = new Blob([JSON.stringify({ simulation: true, meta, switches, records }, null, 2)], { type: "application/json" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = "SMT-U2-" + Date.now() + ".json";
    auditDownload(anchor,"运行台","");
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
  }

  return <section className="workspace-content pl-shell u2-run" aria-label="SMT-U2 运行台">
    <div className="pl-bar">
      <a href="#/plant-lines">← 仿真项目</a><h2>SMT-U2 折返贴装线</h2><span className="u2-tag">模拟产线</span>
      <div className="pl-spacer" />
      {stage && <a href="/__line/viewer" target="_blank" rel="noreferrer">拆解与追板 ↗</a>}
      {hasSources && <a href="http://127.0.0.1:18874/sources" target="_blank" rel="noreferrer">MQTT / JDBC 联调 ↗</a>}
      {isAdmin && stage && <ScenePaths stage={stage} />}
      <button className="secondary-button" disabled={!stage || pending} onClick={download}>导出记录</button>
    </div>
    {failure && <div className="pl-error" role="alert">{failure}
      <button className="secondary-button" onClick={() => { setFailure(""); setAttempt(n => n + 1); }}>重新连接</button>
    </div>}
    <div className="u2-layout">
      <section className="pl-panel u2-scene">
        <header><h3>{!last?.detail ? "整线总览" : last.station === "transfer" ? "CV-01 横移接驳台" : station?.deviceId + " " + stationLabel}</h3>
          <div className="pl-spacer" />
          {stage && !last?.detail && <Select aria-label="工位导航" value="" onValueChange={name => stage.openStation(name)}>
            <option value="" disabled>工位导航</option>
            {stage.manifest.stations.map(item => <option key={item.nodeName} value={item.nodeName}>{item.label}</option>)}
          </Select>}
          <button disabled={!stage} aria-pressed={grid} onClick={() => { stage?.grid(!grid); setGrid(!grid); }}>网格图层</button>
          <button disabled={!stage} aria-pressed={locked} onClick={() => { stage?.lock(!locked); setLocked(!locked); }}>{locked ? "解锁视角" : "锁定视角"}</button>
          <button disabled={!stage} onClick={() => stage?.reset()}>复位</button>
          <button className="u2-enter" disabled={!stage} onClick={() => stage?.switchView()}>{last?.detail ? "返回全线" : "进入接驳台"}</button>
        </header>
        <div className="u2-stage" ref={host} />
        <footer>
          {meta ? <><span><b>工程已加载</b>　V{meta.version} · {meta.stations.length} 工位 · {meta.nodeCount} 节点 · {meta.points.length} 测点</span>
          {last ? <strong role="status">{last.trigger}跳转 · {last.detail ? "全线 → " + stationLabel : stationLabel + " → 全线"}　{time(last.ms)}</strong> :
            <span title={meta.sha256}>SHA-256　{meta.sha256.slice(0, 12)}…</span>}</> : <span>{failure ? "加载失败" : "正在校验工程资源…"}</span>}
        </footer>
      </section>
      <aside>
        {stage && <Camera />}
        <section className="pl-panel u2-controls">
          <header><h3>CV-01 设备控制</h3><b className={online && !data.interlocked ? "" : "u2-alarm"}>
            {online ? data.interlocked ? "联锁停机" : data.running ? "运行中" : "已停止" : "未连接"}</b></header>
          <div className="u2-values">
            <span>反馈速度<strong>{online ? data.speed + "%" : "—"}</strong></span>
            <span>托架位置<strong>{online ? data.position.toFixed(3) + " m" : "—"}</strong></span>
            <span>防护门<strong>{online ? data.interlocked ? "开启" : "关闭" : "—"}</strong></span>
          </div>
          <fieldset disabled={!online || pending || !isAdmin}>
            <label>设定 {speed}%<input type="range" min="10" max="100" aria-label="设定速度" value={speed} onChange={e => setSpeed(+e.target.value)} /></label>
            <button onClick={() => issue("speed")}>调速</button>
            <button className="u2-enter" onClick={() => issue("start")}>启动</button>
            <button onClick={() => issue("stop")}>停止</button>
            <button onClick={() => issue(data?.interlocked ? "unlock" : "lock")}>{data?.interlocked ? "解除联锁" : "开门联锁"}</button>
          </fieldset>
          {!isAdmin && <small>只读模式，控制需要平台管理员权限。</small>}
          {(notice || error) && <p role="alert" className="u2-alarm">{error || notice}</p>}
        </section>
      </aside>
    </div>
    <section className="pl-panel u2-log">
      <header><h3>MQTT 指令回执</h3><small>模拟设备 · 最近 5 条</small><div className="pl-spacer" />
        <span>{switches.length ? "场景切换 " + switches.length + " 次 · 最长 " + time(Math.max(...switches.map(s => s.ms))) : "点选工位模型可进入设备场景"}</span>
      </header>
      <History rows={rows} elapsed={elapsed.current} />
    </section>
  </section>;
}
