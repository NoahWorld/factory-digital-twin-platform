import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { parseDashboardEmbedProps, type DashboardEmbedProps } from "../../../../shared/dashboard-embed";
import { request } from "../api";
import { DevicePanel } from "../equipment/DevicePanel";
import type { Library } from "../equipment/schema";
import type { RuntimeAssetConnection } from "../runtime-state";
import { canvasRoutePath } from "./routes";
import type { CanvasNode } from "./types";
import "./dashboard-embed.css";

// No ambient project access for covers, public links, frozen versions or offline archives.
export type DashboardScope = "workspace" | "public" | "published" | "offline" | "static";
type Context = {
  scope: DashboardScope;
  running: boolean;
  projectId: string;
  connection?: RuntimeAssetConnection;
};
type Config = DashboardEmbedProps;
const sourceNames = { project: "2D 项目", panel: "面板库", external: "外部链接" };

function Notice({children}: {children: ReactNode}) {
  return <div className="board-embed-notice">
    <svg viewBox="0 0 36 30" width="36" height="30" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="1" y="1" width="34" height="28" rx="3" /><path d="M1 8h34M6 5h2m2 0h2M7 13h8v11H7zM19 14h10m-10 5h10m-10 5h6"/>
    </svg>
    <span>{children}</span>
  </div>;
}

function Viewport({config,children}: {config: Config; children: ReactNode}) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({width: 0, height: 0});
  useLayoutEffect(() => {
    const el = frame.current!;
    const observer = new ResizeObserver(([{contentRect: {width,height}}]) => setSize({width,height}));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const {viewportWidth: width, viewportHeight: height, fit} = config;
  const sx = size.width / width, sy = size.height / height;
  const scale = fit === "stretch" ? [sx, sy] : [fit === "cover" ? Math.max(sx,sy) : Math.min(sx,sy)];
  return <div className="board-embed-viewport" ref={frame}>
    <div className="board-embed-content" style={{width, height, transform:"translate(-50%, -50%) scale(" + scale.join(",") + ")"}}>
      {children}
    </div>
  </div>;
}

function LinkedPanel({config,connection}: {config:Config; connection?: RuntimeAssetConnection}) {
  const [panel, setPanel] = useState<Library["panels"][number] | null>();
  useEffect(() => {
    const controller = new AbortController();
    request<Library>("/api/v1/equipment", {signal:controller.signal})
      .then(library => setPanel(library.panels.find(p => p.id === config.target) ?? null))
      .catch(() => { if (!controller.signal.aborted) setPanel(null); });
    return () => controller.abort();
  }, [config.target]);
  if (!panel) return <Notice>{panel === null ? "面板不可用，请检查面板库与访问权限" : "正在读取面板…"}</Notice>;
  return <Viewport config={config}><DevicePanel panel={panel} connection={connection} /></Viewport>;
}

function DashboardFrame({url, trusted, config}: {url:string; trusted:boolean; config:Config}) {
  const [pending, setPending] = useState(true);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setSlow(true), 12000);
    return () => window.clearTimeout(timer);
  }, [pending]);
  // Only an internally constructed app route can share our origin. Third-party frames
  // get scripts but no same-origin, top navigation, popups, forms or device permissions.
  return <>
    <Viewport config={config}>
      <iframe data-embedded-board="" title={config.title} src={url}
        sandbox={trusted ? undefined : "allow-scripts"}
        referrerPolicy="no-referrer" tabIndex={config.interactive ? 0 : -1}
        onLoad={() => setPending(false)}
        onError={() => setSlow(true)}
        style={{pointerEvents:config.interactive ? "auto" : "none"}} />
    </Viewport>
    {pending && <Notice>{slow ? "加载较慢，请检查地址或目标网站的嵌入权限" : "正在加载看板…"}</Notice>}
  </>;
}

function resolveSource({source,target}: Config, {scope,running,projectId}:Context) {
  if (scope === "offline") return {message:"离线包不加载关联看板"};
  if (!target) return {message: source === "external" ? "请在右侧填写看板网址" : source === "panel" ? "请在右侧选择设备面板" : "请在右侧选择 2D 项目"};
  if (scope === "static") return {message:sourceNames[source]};
  if (source !== "external" && scope !== "workspace") return {message:"此视图不读取工作区的项目或面板"};
  if (source === "panel") return {panel:true};
  if (source === "project" && projectId === target) return {message:"不能嵌入当前项目"};
  if (!running) return {message: source === "project" ? "预览时显示已保存的 2D 画布" : new URL(target).host + " · 预览时加载"};
  // Limit nested frames to one level, including A → B → A and shared links.
  if (window.frameElement?.hasAttribute("data-embedded-board") ||
      new URLSearchParams(window.location.hash.split("?")[1]).get("dashboardEmbed") === "1")
    return {message:"已停止多层看板嵌套"};
  const app = window.location.origin + window.location.pathname;
  if (source === "project") return {url:app + canvasRoutePath(target, "preview") + "?dashboardEmbed=1", trusted:true};
  const url = new URL(target);
  if (window.location.protocol === "https:" && url.protocol === "http:") return {message:"HTTPS 页面需要使用 HTTPS 看板地址"};
  if (url.origin === window.location.origin && url.pathname === window.location.pathname) {
    // A public link to this installation resolves via the normal read-only share API.
    if (/^#\/share\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)?$/.test(url.hash) && url.hash !== window.location.hash && !url.search)
      return {url:app + url.hash, trusted:true};
    return {message:"本站看板请选择「内部项目」或使用其他看板的公开链接"};
  }
  return {url:url.href, trusted:false};
}

function Board({config,context}: {config: Config; context:Context}) {
  const root = useRef<HTMLDivElement>(null);
  const [generation,setGeneration] = useState(0);
  const [fullscreen,setFullscreen] = useState(false);
  const [error,setError] = useState("");
  const result = resolveSource(config,context);
  const live = context.running && !result.message;
  const refresh = () => setGeneration(v=>v+1);
  useEffect(() => {
    if (!live || !config.refreshSeconds) return;
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); },config.refreshSeconds*1000);
    return () => window.clearInterval(timer);
  }, [live,config.refreshSeconds]);
  useEffect(() => {
    if (!live || !config.allowFullscreen) return;
    const changed = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange",changed);
    return () => document.removeEventListener("fullscreenchange",changed);
  },[live,config.allowFullscreen]);
  async function toggleFullscreen() {
    setError("");
    try {
      if (fullscreen) await document.exitFullscreen();
      else await root.current?.requestFullscreen();
    } catch { setError("当前浏览器或宿主页未允许全屏"); }
  }
  const locked = !live || !config.interactive;
  return <div className="board-embed" ref={root}>
    <div className="board-embed-heading">
      <strong title={config.title}>{config.title}</strong>
      <small>{result.panel && context.connection?.status !== "live" ? "等待设备数据" : sourceNames[config.source]}</small>
      {live && <div className="board-embed-actions" data-embed-actions="">
        <button type="button" title="刷新看板" aria-label="刷新看板" onClick={refresh}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/></svg>
        </button>
        {result.url && config.interactive && <a href={result.url} target="_blank" rel="noopener noreferrer" aria-label="在新页打开看板" title="在新页打开看板，外站禁止嵌入时可单独查看">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 4h7v7m0-7L9 15M8 5H4v15h15v-5"/></svg>
        </a>}
        {config.allowFullscreen && <button type="button" aria-label={fullscreen ? "退出看板全屏" : "看板全屏"} title={fullscreen ? "退出看板全屏" : "看板全屏"} onClick={toggleFullscreen}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={fullscreen ? "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5" : "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"}/></svg>
        </button>}
      </div>}
    </div>
    <div className="board-embed-body" inert={locked || undefined}>
      {result.message ? <Notice>{result.message}</Notice> : result.panel
        ? <LinkedPanel key={generation} config={config} connection={context.connection} />
        : result.url && <DashboardFrame key={generation} config={config} url={result.url} trusted={!!result.trusted} />}
      {error && <div className="board-embed-error" role="alert">{error}</div>}
    </div>
  </div>;
}

export function DashboardEmbedNode({node, ...context}: Context & {node:CanvasNode}) {
  const parsed = parseDashboardEmbedProps(node.props);
  if (!parsed.ok) return <Notice>{parsed.message}</Notice>;
  const config = parsed.value;
  return <Board key={JSON.stringify([context.scope, config.source, config.target])} config={config} context={context} />;
}
