import { lazy, useEffect, useRef, useState, type FormEvent } from "react";
import { useCanDelete } from "../auth/DeletionPermission";
import { request } from "../api";
import { useNotifications } from "../components/NotificationProvider";
import { canWriteProject, lineHref, needsLines, needsRecognition, pending, projectPath, sppName, validateSpp,
  type PlantProject, type ProjectDetail, type PlantRoute } from "./model";
import { dateLabel, problem, QueueHint, Status, useResource } from "./Jobs";
import { Icon } from "../plant/LineIcon";
import { workshop } from "./orders";
import { Simulation, type Screen } from "./Simulation";
import { TwinProtectionDialog } from "./TwinProtectionDialog";
import "./plant-lines.css";
import "./screen.css";

type Props = { treeUser?: {id:string; allowLocal:boolean}; route: PlantRoute; isAdmin: boolean; canCreate: boolean };
const examples = [
  {name:"SMT 双线订单工厂",file:"SMT-Orders.spp",integrity:"sha256-uN8IwudXHy4DM/dGr7LNshelMO3dFoFoRFiSRS1AUIM=",
    route:"激光 → 印刷 → SPI → 贴片 → 人工检 → 十段回流焊 → AOI",
    note:"SMT-001 共 36 件，含 A1、A2、A3。执行订单时可选固定投料或按良品目标自动补料，支持产能瓶颈分析与 CSV 导出。"},
  {name:"水果灌装线",file:"Bottling-V2.spp",integrity:"sha256-giC9xGxk3wcUmWniUGTKP22ZmwiqHe2Iu5+pCojFWtU=",
    route:"空瓶供料 → 冲洗 → 缓冲 → 灌装 → 旋盖 → 贴标 → 喷码 → 出货",
    note:"默认投料 60 瓶，仿真 1 小时。项目使用独立副本，修改参数不会影响示例。"},
  {name:"SMT Flex 返修复检线",file:"SMT-Flex.spp",integrity:"sha256-zqqUI4MAyUrOiXJo8avM1/6H9Rr7WZwt22dPuKNIFdA=",
    route:"印刷 → SPI → 贴片 → 回流焊 → AOI ⇄ 返修 · 良品 / 待人工 / 报废",
    note:"含 12 段原生传送带，默认投板 60 块，仿真 1 小时。可直接运行，也可用行为树调整返修缓存与节拍。"},
];
type Action = { type: "create"; example?: typeof examples[number] } | { type: "delete"; project: PlantProject };
type Listing = { projects: PlantProject[] };

// Published builds expose the simulator only at the explicitly configured origin.
const u2Origin = import.meta.env.DEV ? "http://127.0.0.1:5173" : import.meta.env.VITE_U2_ORIGIN;
const RunStation = window.isSecureContext && window.location.origin === u2Origin
  ? lazy(() => import("./RunStation")) : null;
const pollList = ({ projects }: Listing) => projects.some(pending);
const pollProject = ({ project }: ProjectDetail) => pending(project);
const open = (project: PlantProject, version?: number) => lineHref({ project: project.id, version });

export default function PlantLinesPage(props: Props) {
  const { project, version } = props.route;
  if (props.route.demo && RunStation) return <RunStation isAdmin={props.isAdmin} />;
  if (project) return <Details key={JSON.stringify([project, version])} {...props} id={project} />;
  return <section className="workspace-content pl-shell" aria-label="SMT 产线">
    <Projects {...props} />
  </section>;
}

function Projects({ isAdmin, canCreate }: Props) {
  const { data, error, reload } = useResource(projectPath(), pollList);
  const [action, setAction] = useState<Action>();
  const [protection, inspect] = useState<PlantProject>();
  const [query, setQuery] = useState("");
  const canDelete = useCanDelete();
  const samples = examples.filter(e => (e.name + " " + e.file).toLowerCase().includes(query.trim().toLowerCase()));
  const visible = data?.projects.filter(p => (p.name + " " + p.fileName).toLowerCase().includes(query.trim().toLowerCase()));
  const queued = data?.projects.filter(item => item.status === "queued").at(-1);
  return <>
    <div className="pl-bar">
      <div className="pl-heading"><h2>仿真项目 {data && <small>{data.projects.length}</small>}</h2></div>
      <div className="pl-spacer" />
      {RunStation && <>
        <a className="secondary-button" href="#/plant-demo">SMT-01 推演</a>
        <a className="primary-button" href={lineHref({ demo: "u2" })}>SMT-U2 运行台</a>
      </>}
      <input type="search" value={query} placeholder="搜索项目或文件名" aria-label="搜索项目或文件名" onChange={e => setQuery(e.target.value)} />
      <button className="secondary-button" onClick={reload}>刷新</button>
    </div>
    {error && <p className="pl-error" role="alert">{error} {data && "下方为上次读取的数据。"} 请点击刷新。</p>}
    {!error && queued && <QueueHint job={queued} />}
    <div className="pl-cards" aria-label="仿真项目列表">
      <button className="pl-card pl-new" disabled={!canCreate || !!error || !data} onClick={() => setAction({ type: "create" })}>
        <svg viewBox="0 0 24 24" width="48" height="48" aria-hidden="true"><path d="M5 12h14M12 5v14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        <strong>新增仿真项目</strong><small>{canCreate ? "上传 .spp 文件" : "请联系管理员开通创建权限"}</small>
      </button>
      {samples.map(example => <article key={example.file} className="pl-card">
        <div className="pl-entry">
          <div className="pl-actions"><span className="pl-file-icon">SPP</span><small>内置示例 · Plant 2606</small></div>
          <h3>{example.name}</h3>
          <small>{example.route}</small>
        </div>
        <footer>
          <a href={"/samples/" + example.file} download={example.file}>下载 SPP</a>
          <div className="pl-spacer" />
          {canCreate && <button className="pl-link" disabled={!!error || !data}
            onClick={() => setAction({ type: "create", example })}>使用示例 →</button>}
        </footer>
      </article>)}
      {visible?.map(project => <article className="pl-card" key={project.id}>
        <a href={open(project)} className="pl-entry">
          <div className="pl-actions"><span className="pl-file-icon">SPP</span><small>V{project.version}</small>
            <div className="pl-spacer" /><Status job={project} /></div>
          <h3 title={project.fileName}>{project.name}</h3>
          {project.fileName !== project.name + ".spp" && <small>{project.fileName}</small>}
        </a>
        <footer>
          <time dateTime={project.createdAt} title={dateLabel(project)}>{dateLabel(project).split(" ")[0]}</time>
          <div className="pl-spacer" />
          {project.status==="ready"&&<button className="pl-link" aria-haspopup="dialog"
            onClick={()=>inspect(project)}>数据保护</button>}
          {canDelete && (isAdmin || project.projectRole === "owner") &&
            <button className="pl-remove" disabled={!!error} aria-label={"删除 " + project.name}
              title="删除项目" onClick={() => setAction({ type: "delete", project })}>
              <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M3 5h14M8 5V2.5h4V5M5 5l.8 12h8.4L15 5M8.5 8v6m3-6v6"/></svg>
            </button>}
          <a href={open(project)}>{project.status === "ready" ? "进入仿真" : "查看详情"} →</a>
        </footer>
      </article>)}
      {!error && !data && <p role="status">正在读取仿真项目…</p>}
      {visible?.length === 0 && !samples.length && query && <p>未找到匹配的项目。</p>}
    </div>
    {protection&&<TwinProtectionDialog project={protection} close={()=>inspect(undefined)}/>}
    {action && <ProjectDialog action={action} close={() => setAction(undefined)} done={saved => {
      setAction(undefined);
      if (saved) window.location.hash = open(saved);
      else reload();
    }} />}
  </>;
}

function Details({ id, isAdmin, route, treeUser }: Props & { id: string }) {
  const [screen, setScreen] = useState<Screen>("twin");
  const [full, setFull] = useState(false);
  const path = projectPath(id);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const { data, error, reload } = useResource(path + (route.version ? "?version=" + route.version : ""), pollProject);
  const [retrying, setRetrying] = useState(false);
  const notify = useNotifications();
  const project = data?.project;
  const latest = data?.versions[0] ?? project;
  const editable = project && canWriteProject(isAdmin, project.projectRole);
  async function retry() {
    setRetrying(true);
    try {
      const { project: updated } = await request<{ project: PlantProject }>(path + "/retry", { method: "POST" });
      if (project?.version === updated.version) reload();
      else window.location.hash = open(updated, updated.version);
      notify.success("解析任务已重新排队。");
    } catch (reason) { notify.error(reason); }
    finally { setRetrying(false); }
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { notify.error("浏览器未允许全屏显示。"); }
  }
  const tabs = { twin: "数字孪生", monitor: "运行监控", compare: "方案对比", orders: "订单管理", logistics:"物流管理" };
  return <main className="pl-shell spp-screen" aria-label="SMT 产线">
    <header className="spp-header">
      <a className="spp-brand" href="#/plant-lines" aria-label="返回仿真项目列表">
        <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
          <path fill="#5cddff" d="M20 1 38 11 20 21 2 11Z"/><path fill="#247cf4" d="M2 15 18 24v15L2 30Z"/>
          <path fill="#3baeff" d="M22 24 38 15v15L22 39Z"/><path fill="#12305a" d="m20 7 7 4-7 4-7-4Z"/>
        </svg>
        <span>SMT 智能产线<small>KINGDOM &nbsp; 3D VISION</small></span>
      </a>
      <nav aria-label="仿真项目导航">
        {(Object.keys(tabs) as Screen[]).filter(tab=>tab!=="logistics" || workshop(project?.frames??[]) || project?.orderSources?.some(s=>s.kind==="dispatch")).map(tab => <button key={tab} aria-pressed={screen === tab}
          disabled={project?.status !== "ready"} onClick={() => setScreen(tab)}>
          <Icon name={tab === "monitor" ? "trend" : tab} size={19} />{tabs[tab]}
        </button>)}
      </nav>
      <div className="spp-actions">
        {screen==="logistics" ? <span className="spp-source">只读预览</span> : <span className="spp-source" title={screen === "monitor" ? "数据源见监控栏" : "参数和仿真结果来自 Plant Simulation"}><i />{screen === "monitor" ? "运行监控" : "Plant 仿真"}</span>}
        <button onClick={reload} title="刷新项目" aria-label="刷新项目"><Icon name="reset" /></button>
        <a href="#/plant-lines" title="返回项目列表" aria-label="返回项目列表"><Icon name="home" /></a>
        <button onClick={() => void fullscreen()} title={full ? "退出全屏" : "全屏"} aria-label={full ? "退出全屏" : "全屏"}>
          <Icon name={full ? "restore" : "full"} />
        </button>
      </div>
    </header>
    {error && <p className="pl-error" role="alert">{error} {data && "下方为上次读取的数据。"} 请点击刷新。</p>}
    {!error && !data && <p role="status">正在读取仿真项目…</p>}
    {project && latest && project.version !== latest.version && <div className="pl-context">
      <a href={open(project)}>当前查看历史版本 · 返回 V{latest.version}</a>
    </div>}
    {project?.status === "queued" && <QueueHint job={project} />}
    {project && project.status !== "ready" && <div className="pl-empty" role="status">
      {pending(project) && <div className="pl-track" aria-hidden="true"><span /></div>}
      <h2>{project.fileName}</h2>
      <p>{project.message || (project.status === "queued" ? "等待 Windows 解析服务领取任务。" : "请查看任务状态。")}</p>
      {pending(project) && <p>页面会自动更新。离开后可在项目列表查看进度。</p>}
      {project.status === "failed" && editable && project.version === latest?.version &&
        <button className="primary-button" disabled={!!error || retrying} onClick={() => void retry()}>{retrying ? "正在提交…" : "重新解析"}</button>}
      <details><summary>任务信息</summary><small>{project.id} / V{project.version}</small></details>
    </div>}
    {project && latest && project.version === latest.version && needsRecognition(project) &&
      <div className="pl-warning pl-actions pl-upgrade">
        <span>旧版解析结果缺少事件控制器和可调参数信息。重新识别会使用现有 SPP 创建新版本，原版本保留。</span>
        <div className="pl-spacer" />
        {editable ? <button className="primary-button" disabled={!!error || retrying} onClick={() => void retry()}>
          {retrying ? "正在提交…" : "重新识别设备"}</button> : <span>请联系项目负责人处理。</span>}
      </div>}
    {project?.status === "ready" && <Simulation treeUser={treeUser} key={project.id + "-" + project.version} project={project} route={route} editable={!!editable && !error}
      screen={screen} setScreen={setScreen} retrying={retrying}
      scanOrders={project.acceptsOrders && project.orderSourcesScanned===false && project.version===latest?.version &&
        editable && !error ? () => void retry() : undefined}
      reparse={project.acceptsTopology && needsLines(project) && project.version === latest?.version &&
        editable && !error ? () => void retry() : undefined} />}
  </main>;
}

function ProjectDialog({ action, close, done }: {
  action: Action; close: () => void; done: (saved?: PlantProject) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const notify = useNotifications();
  const example = action.type === "create" && action.example;
  const [file, setFile] = useState<File>();
  const [name, setName] = useState(action.type === "delete" ? action.project.name : example ? example.name : "");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const removing = action.type === "delete";
  const title = removing ? "删除仿真项目" : example ? "从示例创建项目" : "新增仿真项目";
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sending) return;
    setError("");
    const fileProblem = file ? validateSpp(file) : "请选择 SPP 文件。";
    if (!removing && !example && fileProblem) { setError(fileProblem); return; }
    if (!removing && !name.trim()) { setError("请填写项目名称。"); return; }
    setSending(true);
    const path = projectPath(action.type === "create" ? undefined : action.project.id);
    try {
      if (removing) {
        await request(path, { method: "DELETE" });
        notify.success("仿真项目已删除。");
        if (dialog.current) done();
      } else {
        let source = file;
        if (example) {
          const response = await fetch("/samples/" + example.file, {
            integrity: example.integrity,
          }).catch(() => null);
          if (!response?.ok) throw new Error("示例文件读取或校验失败，请刷新后重试。");
          source = new File([await response.blob()], example.file);
        }
        if (!source) throw new Error("请选择 SPP 文件。");
        const body = new FormData();
        body.append("file", source);
        body.append("name", name.trim());
        const { project } = await request<{ project: PlantProject }>(path, { method: "POST", body });
        notify.success("已上传，正在等待解析。");
        if (dialog.current) done(project);
      }
    } catch (reason) { setError(problem(reason)); }
    finally { setSending(false); }
  }
  return <dialog ref={dialog} className="pl-dialog" aria-labelledby="pl-dialog-title" onCancel={e => { e.preventDefault(); if (!sending) close(); }}>
    <form onSubmit={submit}>
      <h2 id="pl-dialog-title">{title}</h2>
      {removing && <p>{name}</p>}
      {removing ? <p className="pl-error">删除后将无法再查看项目的所有版本、源文件、三维模型和计算记录。确定继续吗？</p> :
        <>
          {example ? <p>{example.note}</p> : <label>Plant Simulation 工程
            <input type="file" accept=".spp" required disabled={sending} onChange={e => {
              const value = e.target.files?.[0];
              setFile(value);
              setError(value ? validateSpp(value) ?? "" : "");
              if (value && (!name.trim() || (file && name === sppName(file.name)))) {
                setName(sppName(value.name));
              }
            }} />
          </label>}
          <label>项目名称
            <input placeholder="默认使用文件名" value={name} maxLength={120} required disabled={sending} onChange={e => setName(e.target.value)} />
          </label>
          {example ? <p>解析和计算需要已连接的 Plant 计算节点。</p> : <p>仅上传可信来源的 .spp 文件，大小不超过 100 MiB。</p>}
        </>}
      {error && <p className="pl-error" role="alert">{error}</p>}
      <div className="pl-actions">
        <button className="secondary-button" type="button" disabled={sending} onClick={close}>取消</button>
        <button className={removing ? "danger-button" : "primary-button"} disabled={sending || (!removing && !!file && !!validateSpp(file))} type="submit">
          {removing ? sending ? "删除中…" : "确认删除" : sending ? "上传中…" : example ? "创建并解析" : "上传并解析"}
        </button>
      </div>
    </form>
  </dialog>;
}
