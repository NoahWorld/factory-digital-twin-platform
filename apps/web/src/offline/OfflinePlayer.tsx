import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { Select } from "../components/Select";
import { openOfflinePackage } from "./package";
import { installOfflineResources } from "./resources";
import { PackageError, type OfflineVersion } from "./snapshot";
import { prepareOfflinePlayer } from "./prepare";
import "./offline.css";

class PlayerBoundary extends Component<{ children: ReactNode; close: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="offline-start">
      <section className="offline-card">
        <h1>场景无法显示</h1>
        <p role="alert">请确认工程包来自兼容版本，且浏览器已启用 WebGL。</p>
        <button className="primary-button" type="button" onClick={this.props.close}>重新选择工程包</button>
      </section>
    </main>;
  }
}

type Render = (version: OfflineVersion, projectId: string, toolbar: ReactNode) => ReactNode;

export function OfflinePlayer({ render }: { render: Render }) {
  const picker = useRef<HTMLInputElement>(null);
  const dispose = useRef<(() => void) | null>(null);
  const attempt = useRef(0);
  const [version, setVersion] = useState<OfflineVersion | null>(null);
  const [projectId, setProjectId] = useState("");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [engine, setEngine] = useState<"loading" | "ready" | "error">("loading");
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let release: (() => void) | undefined;
    void prepareOfflinePlayer(controller.signal).then(disposeDecoders => {
      if (controller.signal.aborted) return disposeDecoders();
      release = disposeDecoders;
      setEngine("ready");
    }).catch(() => {
      if (!controller.signal.aborted) setEngine("error");
    });
    return () => { controller.abort(); release?.(); };
  }, []);

  const disabled = engine !== "ready" || !!progress;
  useEffect(() => () => {
    attempt.current++;
    dispose.current?.();
  }, []);

  async function open(file?: File) {
    if (!file || disabled) return;
    const token = ++attempt.current;
    setProgress("正在读取工程包…");
    setError("");
    try {
      const result = await openOfflinePackage(file, message => {
        if (token === attempt.current) setProgress(message);
      });
      if (token !== attempt.current) return;
      dispose.current = installOfflineResources(result.resources);
      setProjectId(result.version.snapshot.rootProjectId);
      setVersion(result.version);
    } catch (reason) {
      if (token === attempt.current) setError(reason instanceof PackageError
        ? reason.message : "无法读取工程包，请确认文件完整且由当前版本导出。");
    } finally {
      if (token === attempt.current) setProgress("");
    }
  }

  function close() {
    dispose.current?.();
    dispose.current = null;
    setVersion(null);
  }

  if (!version) return <main className="offline-start">
    <section className="offline-card" aria-labelledby="offline-title">
      <div className="offline-kicker">
        <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
          <path d="M12 2 2 7l10 5 10-5ZM2 12l10 5 10-5M2 17l10 5 10-5" />
        </svg>
        数字孪生 · 本机运行
      </div>
      <h1 id="offline-title">打开离线工程包</h1>
      <p>在开发端的「发布版本」中下载工程包，即可在这里查看看板、三维场景和关联页面。</p>
      <div className={"offline-drop" + (dragging ? " is-dragging" : "")}
        onDragOver={e => { e.preventDefault(); setDragging(!disabled); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); void open(e.dataTransfer.files[0]); }}>
        <input hidden ref={picker} type="file" accept=".dtwin" aria-label="本机工程包" disabled={disabled}
          onChange={e => { void open(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
        <button className="primary-button" type="button" onClick={() => picker.current?.click()} disabled={disabled}>
          选择工程包
        </button>
        {engine === "error" ? <>
          <p role="alert">{crypto.subtle ? "加载离线引擎失败，请检查站点连接和本地模型解码文件。" : "请通过 HTTPS 或本机 localhost 打开运行端。"}</p>
          <button className="secondary-button" onClick={() => window.location.reload()}>重新加载</button>
        </> : <span role="status">{engine === "loading" ? "正在加载离线引擎，请保持连接…" :
          progress || "引擎已就绪，可断网使用。支持拖放 .dtwin 文件，最大 512 MB"}</span>}
      </div>
      {error && <p role="alert">{error}</p>}
      <small>仅在本机读取，请使用可信来源的工程包。离线运行不连接数据源，也不会上传文件。</small>
      <a href="#/projects">返回项目列表</a>
    </section>
  </main>;

  const { projects, rootProjectId } = version.snapshot;
  const pages = Object.values(projects);
  const toolbar = <header className="offline-toolbar">
    <div className="offline-info">
      <strong>{projects[rootProjectId].project.name} · {version.title}</strong>
      <span>离线运行 · 未连接实时数据</span>
    </div>
    {pages.length > 1 && <div className="offline-switch">
      <Select aria-label="切换页面" value={projectId} onValueChange={setProjectId}>
        {pages.map(({ project }) => <option value={project.id} key={project.id}>
          {project.projectType.toUpperCase()} · {project.name}{project.id === rootProjectId ? "（首页）" : ""}
        </option>)}
      </Select>
    </div>}
    <button type="button" className="secondary-button compact-button" onClick={close}>关闭工程包</button>
  </header>;

  return <PlayerBoundary close={close}>{render(version, projectId, toolbar)}</PlayerBoundary>;
}
