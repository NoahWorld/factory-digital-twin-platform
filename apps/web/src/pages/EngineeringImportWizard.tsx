import { publicAssetUrl } from "../public-asset-url";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiRequestError, UserFacingError, errorPresentation, reportError, request } from "../api";
import { formatFileSize, modelAssetsPath, type ModelAsset, type ModelAssetListResponse } from "../canvas/model-assets";
import { EngineeringLayerEditor } from "./EngineeringLayerEditor";
import { EngineeringPlacement } from "./EngineeringPlacement";
import {
  engineeringConfigurationError, engineeringDraft, engineeringSize, workshopSampleOptions, engineeringErrorLabels, engineeringFileError, engineeringImportsPath,
  engineeringIssues, engineeringStageLabels, engineeringStatusLabels, engineeringUnitLabels, engineeringWarningLabels,
  type EngineeringCapabilities, type EngineeringJob, type EngineeringLayerDraft,
} from "./engineering-import";
import "./engineering-import.css";

type Props = {
  open: boolean;
  projectId: string;
  projectName: string;
  projectType?: "2d" | "3d";
  onClose: () => void;
  onBack: () => void;
  onCompleted: () => void;
  onPreview: (asset: ModelAsset) => void;
};
const activeStatuses = new Set<EngineeringJob["status"]>(["queued", "inspecting", "converting"]);
const elapsed = (start: number, now: number): string => {
  const seconds = Math.max(0, Math.floor((now - start) / 1000));
  return seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
};
async function timedRequest<T>(path: string, init: RequestInit = {}, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  if (init.signal?.aborted) controller.abort();
  init.signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try { return await request<T>(path, { ...init, signal: controller.signal }); }
  catch (reason) {
    if (timedOut) throw new ApiRequestError("network_error", undefined, "Engineering request timed out.", { method: init.method ?? "GET", path });
    throw reason;
  } finally { clearTimeout(timer); init.signal?.removeEventListener("abort", abort); }
}
const nameError = (name: string): string | null => name.trim().length === 0 || name.trim().length > 100 ? "名称须为 1–100 个字符。" : null;
const unavailableReasons: Record<string, string> = {
  engineering_not_configured: "当前后端已支持工程转换，但尚未配置转换组件。请联系管理员启用；已有任务记录仍可查看。",
  engineering_dependencies_missing: "工程转换组件不完整，请联系管理员检查离线安装包；已有任务记录仍可查看。",
  engineering_probe_failed: "工程转换组件检查失败，请联系管理员检查服务；已有任务记录仍可查看。",
};
function EngineeringNotice({ title, description, retryLabel, onRetry, warning = false }: { title: string; description: string; retryLabel?: string; onRetry?: () => void; warning?: boolean }) {
  return <div className={`engineering-import-notice${warning ? " is-warning" : ""}`} role="alert"><div><strong>{title}</strong><p>{description}</p></div>{onRetry ? <button type="button" className="secondary-button" onClick={onRetry}>{retryLabel}</button> : null}</div>;
}

export function EngineeringImportWizard({ open, projectId, projectType, projectName, onClose, onBack, onCompleted, onPreview }: Props) {
  const [capabilities, setCapabilities] = useState<EngineeringCapabilities | null>(null);
  const [capabilityError, setCapabilityError] = useState<unknown>(null);
  const [jobs, setJobs] = useState<EngineeringJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState(`${projectName}工程模型`);
  const [requirementsAccepted, setRequirementsAccepted] = useState(false);
  const [uploadStarted, setUploadStarted] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [units, setUnits] = useState("");
  const [layers, setLayers] = useState<EngineeringLayerDraft[]>([]);
  const [center, setCenter] = useState(true);
  const [configurationAccepted, setConfigurationAccepted] = useState(false);
  const configuredJob = useRef<string | null>(null);
  const knownCompletions = useRef<Set<string> | null>(null);
  const [sample, setSample] = useState<"dxf" | "ifc" | null>(null);
  const [readingSample, setReadingSample] = useState(false);
  const sampleJobs = useRef(new Set<string>());
  const sampleRequest = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const previewSession = useRef<object | null>(null);
  const onCompletedRef = useRef(onCompleted);
  onCompletedRef.current = onCompleted;
  const job = jobs.find((item) => item.id === selectedId) ?? null;

  const timing = uploadStarted !== null || !!job && activeStatuses.has(job.status);
  const size = engineeringSize(job?.result?.bounds);

  useLayoutEffect(() => {
    // A delayed preview belongs only to this opening of this project's panel.
    previewSession.current = open ? {} : null;
    setPreviewing(false);
    setReadingSample(false);
    return () => {
      previewSession.current = null;
      sampleRequest.current?.abort();
    };
  }, [open, projectId, selectedId]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const poll = async () => {
      try {
        const response = await timedRequest<{ imports: EngineeringJob[] }>(engineeringImportsPath(projectId), { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!Array.isArray(response.imports)) throw new ApiRequestError("invalid_response", undefined, "Engineering import list is invalid.");
        setJobs(response.imports);
        const completed = response.imports.filter(item => item.status === "completed");
        const previous = knownCompletions.current;
        knownCompletions.current = new Set(completed.map(item => item.id));
        if (previous && completed.some(item => !previous.has(item.id))) onCompletedRef.current();
        failures = 0;
        setRetryCount(0);
        setLoadError(null);
        if (response.imports.some(item => activeStatuses.has(item.status))) timer = setTimeout(() => void poll(), 3000);
      } catch (reason) {
        if (controller.signal.aborted) return;
        failures += 1;
        setRetryCount(failures - 1);
        setLoadError(reason);
        reportError(reason, { operation: "engineering-import-poll", projectId, failureCount: failures });
        const retryable = reason instanceof ApiRequestError && (reason.code === "network_error" || (reason.context.status ?? 0) >= 500);
        if (retryable && failures <= 5) timer = setTimeout(() => void poll(), Math.min(30000, 2000 * 2 ** (failures - 1)));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    // Capability success confirms that this backend implements the task API.
    // available=false only disables conversion; existing task records remain readable.
    setCapabilities(null);
    setCapabilityError(null);
    setLoadError(null);
    setRetryCount(0);
    setLoading(false);
    void (async () => {
      try {
        const response = await timedRequest<EngineeringCapabilities>("/api/v1/engineering-imports/capabilities", { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (typeof response?.available !== "boolean") throw new ApiRequestError("invalid_response", undefined, "Engineering capabilities are invalid.");
        setCapabilities(response);
        setLoading(true);
        void poll();
      } catch (reason) {
        if (controller.signal.aborted) return;
        setCapabilityError(reason);
        reportError(reason, { operation: "engineering-import-capabilities", projectId });
      }
    })();
    return () => { controller.abort(); if (timer) clearTimeout(timer); };
  }, [open, projectId, refresh]);

  useEffect(() => {
    if (!open) return;
    if (!timing) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open, timing]);

  useEffect(() => {
    if (!open) return;
    const handleEscape = (event: KeyboardEvent) => { if (!event.defaultPrevented && event.key === "Escape") onClose(); };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [open, onClose]);

  useEffect(() => {
    if (!job?.inspection || configuredJob.current === job.id) return;
    configuredJob.current = job.id;
    setName(job.name);
    const options = job.options ?? (sampleJobs.current.has(job.id) ? workshopSampleOptions : undefined);
    const draft = engineeringDraft(job.inspection, options);
    setUnits(draft.units);
    setCenter(options?.center ?? true);
    setLayers(draft.layers);
    setConfigurationAccepted(false);
  }, [job]);

  const selectJob = (id: string | null) => {
    setSelectedId(id);
    setActionError(null);
    if (selectedId === id && id !== null) return;
    setConfigurationAccepted(false);
    configuredJob.current = null;
    if (id === null) {
      setName(`${projectName}工程模型`);
      setRequirementsAccepted(false);
      setFile(null);
      setSample(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  };
  const loadSample = async (format: "dxf" | "ifc") => {
    const controller = new AbortController();
    sampleRequest.current = controller;
    setActionError(null);
    setReadingSample(true);
    const filename = format === "dxf" ? "engineering-layout.dxf" : "engineering-building.ifc";
    try {
      const response = await fetch(publicAssetUrl(`/samples/${filename}`), { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) });
      if (!response.ok || response.headers.get("content-type")?.includes("text/html")) throw new UserFacingError("本地示例文件缺失，请检查安装包。");
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const example = new File([blob], filename);
      if (fileInput.current) {
        const data = new DataTransfer();
        data.items.add(example);
        fileInput.current.files = data.files;
      }
      setFile(example);
      setSample(format);
      setName(format === "dxf" ? workshopSampleOptions.name : "示例建筑");
      setRequirementsAccepted(false);
    } catch (reason) {
      if (controller.signal.aborted) return;
      reportError(reason, { operation: "engineering-import-sample", projectId });
      setActionError(reason);
    } finally {
      if (!controller.signal.aborted) setReadingSample(false);
    }
  };
  const upload = async () => {
    if (!file || !capabilities?.available || !requirementsAccepted || uploadStarted !== null) return;
    const error = engineeringFileError(file, capabilities.maxSourceBytes) ?? nameError(name);
    if (error) { setActionError(new UserFacingError(error)); return; }
    const form = new FormData();
    form.append("file", file);
    form.append("name", name.trim());
    setActionError(null);
    setUploadStarted(Date.now());
    try {
      const response = await timedRequest<{ import: EngineeringJob }>(engineeringImportsPath(projectId), { method: "POST", body: form }, 10 * 60 * 1000);
      if (sample === "dxf") sampleJobs.current.add(response.import.id);
      setSample(null);
      setJobs((previous) => [response.import, ...previous.filter((item) => item.id !== response.import.id)]);
      // A slow upload must not take the user away from a different task they opened meanwhile.
      setSelectedId(current => current ?? response.import.id);
      setFile(null);
      setRefresh((value) => value + 1);
    } catch (reason) {
      reportError(reason, { operation: "engineering-import-upload", projectId });
      setActionError(reason);
      // A lost response may still have created the durable task. Refresh, never auto-repeat the POST.
      setRefresh((value) => value + 1);
    } finally {
      setUploadStarted(null);
    }
  };
  const convert = async () => {
    if (!job?.inspection || submitting || !configurationAccepted || !capabilities?.available) return;
    const error = nameError(name) ?? engineeringConfigurationError(job.format, units, layers, job.inspection?.units);
    if (error) { setActionError(new UserFacingError(error)); return; }
    setSubmitting(true);
    setActionError(null);
    try {
      const response = await timedRequest<{ import: EngineeringJob }>(`${engineeringImportsPath(projectId)}/${encodeURIComponent(job.id)}/convert`, {
        method: "POST",
        body: JSON.stringify({
          schemaVersion: 1, name: name.trim(), center,
          ...(job.format === "dxf" ? { units, layers: layers.map((layer) => ({ name: layer.name, role: layer.role, height: layer.role === "ignore" ? 0 : Number(layer.height), base: layer.role === "ignore" ? 0 : Number(layer.base) })) } : { layers: [] }),
        }),
      });
      setJobs((previous) => previous.map((item) => item.id === response.import.id ? response.import : item));
      setRefresh((value) => value + 1);
    } catch (reason) {
      reportError(reason, { operation: "engineering-import-convert", projectId, correlationId: job.id });
      setActionError(reason);
      setRefresh((value) => value + 1);
    } finally { setSubmitting(false); }
  };
  const preview = async () => {
    const session = previewSession.current;
    if (!session || !job?.resourceId || previewing) return;
    setPreviewing(true);
    setActionError(null);
    try {
      const response = await timedRequest<ModelAssetListResponse>(modelAssetsPath(projectId));
      const asset = response.modelAssets.find((item) => item.id === job.resourceId);
      if (!asset) throw new UserFacingError("生成模型已不存在，请刷新资源列表并检查是否被删除。");
      if (previewSession.current === session) onPreview(asset);
    } catch (reason) {
      reportError(reason, { operation: "engineering-import-preview", projectId });
      if (previewSession.current === session) setActionError(reason);
    } finally {
      if (previewSession.current === session) setPreviewing(false);
    }
  };
  if (!open) return null;
  const configurationError = job ? nameError(name) ?? engineeringConfigurationError(job.format, units, layers, job.inspection?.units) : null;
  const fileError = file && capabilities ? engineeringFileError(file, capabilities.maxSourceBytes) : null;
  const configuring = job?.inspection && (job.status === "needs_configuration" || job.status === "failed");
  const issues = engineeringIssues(job?.error?.details);
  const networkError = loadError instanceof ApiRequestError && loadError.code === "network_error";
  const actionNetworkError = actionError instanceof ApiRequestError && actionError.code === "network_error";
  const capabilityNetworkError = capabilityError instanceof ApiRequestError && capabilityError.code === "network_error";
  const capabilityMissing = capabilityError instanceof ApiRequestError && capabilityError.context.status === 404;

  return <div className="dialog-backdrop scene-background-backdrop" role="dialog" aria-modal="true" aria-labelledby="engineering-import-title">
    <section className="scene-background-wizard engineering-import-wizard">
      <header className="scene-background-header">
        <div><h2 id="engineering-import-title">工程底座 · BIM / CAD 转 GLB</h2><p>{projectName} · 上传后可关闭面板，后台会继续检查和转换。</p></div>
        <button className="dialog-close" aria-label="关闭工程底座" onClick={onClose} type="button">×</button>
      </header>
      <div className="engineering-import-layout">
        <aside className="engineering-import-tasks" aria-label="工程导入任务">
          <button className="primary-button" onClick={() => selectJob(null)} disabled={uploadStarted !== null} type="button">＋ 导入 BIM / CAD</button>
          <h3>本项目的转换任务</h3>
          {loading ? <p role="status">正在读取任务…</p> : null}
          {!capabilities && jobs.length === 0 ? <p>服务检查通过后显示任务。</p> : null}
          {capabilities && !loading && !loadError && jobs.length === 0 ? <p>暂无任务。先阅读文件要求，再上传源文件。</p> : null}
          {jobs.map((item) => <button key={item.id} className={`engineering-import-task${selectedId === item.id ? " is-active" : ""}`} onClick={() => selectJob(item.id)} type="button">
            <strong>{item.name}</strong><span>{item.format.toUpperCase()} · {engineeringStatusLabels[item.status]}</span>
          </button>)}
          {loadError ? <div className="engineering-import-task-error"><EngineeringNotice title={networkError ? retryCount >= 5 ? "🔴 网络异常 · 自动重试已暂停" : "🔴 网络异常／正在重连" : "任务状态读取失败"} description={errorPresentation(loadError).message} retryLabel="重新读取任务" onRetry={() => setRefresh((value) => value + 1)} /><p>重试次数：{retryCount}{retryCount >= 5 ? " · 自动重试已暂停" : ""}</p></div> : null}
        </aside>
        <main className="engineering-import-main">
          {capabilityError ? <EngineeringNotice title={capabilityMissing ? "工程转换接口尚未启用" : capabilityNetworkError ? "🔴 网络异常 · 重试次数：0（服务检查需手动重试）" : "转换服务检查失败"} description={capabilityMissing ? "当前后端未提供工程转换接口，请更新后端服务后重新检查。" : errorPresentation(capabilityError).message} warning={capabilityMissing} retryLabel="重新检查转换服务" onRetry={() => setRefresh((value) => value + 1)} /> : null}
          {capabilities && !capabilities.available ? <EngineeringNotice title="工程转换暂不可用" description={unavailableReasons[capabilities.reason ?? ""] ?? "工程转换服务尚未就绪，请联系管理员检查转换组件；已有任务记录仍可查看。"} warning retryLabel="重新检查转换服务" onRetry={() => setRefresh((value) => value + 1)} /> : null}
          {!capabilities && !capabilityError ? <p role="status">正在检查转换服务…</p> : null}
          {actionError ? <EngineeringNotice title={actionNetworkError ? "🔴 网络异常 · 重试次数：0" : "操作未完成"} description={actionNetworkError ? "请先核对任务状态，再手动重试，避免重复提交。" : errorPresentation(actionError).message} /> : null}
          {!job ? <>
            <section className="engineering-import-requirements" aria-label="创建前文件要求">
              <h3>选择工程文件</h3>
              <div className="engineering-import-format-grid">
                <article><h4>CAD · DXF</h4><p>DWG 请先<strong className="engineering-import-key">导出 DXF</strong>。按实际尺寸 1:1 分层绘制闭合轮廓。</p>
                  <button type="button" className="secondary-button" disabled={readingSample || uploadStarted !== null} onClick={() => void loadSample("dxf")}>试用车间示例</button>
                </article>
                <article><h4>BIM · IFC</h4><p>RVT、NWD 请先<strong className="engineering-import-key">导出 IFC</strong>，保留楼层、构件几何及开洞。</p>
                  <button type="button" className="secondary-button" disabled={readingSample || uploadStarted !== null} onClick={() => void loadSample("ifc")}>试用建筑示例</button>
                </article>
              </div>
              <p>源文件上限 <strong className="engineering-import-limit">{formatFileSize(capabilities?.maxSourceBytes ?? 104857600)}</strong> · 生成 GLB 上限 <strong className="engineering-import-limit">{formatFileSize(capabilities?.maxOutputBytes ?? 26214400)}</strong></p>
              <details><summary>查看制图和转换要求</summary>
                <ul>
                  <li>CAD 只读取模型空间。二维轮廓须位于 XY 平面、闭合且不自交。墙体轮廓应包含墙厚，单线请先加宽。不同用途和高度需分层，文字、标注层需明确忽略。</li>
                  <li>高度和基准标高按米填写。设备轮廓生成简化体，三维面和网格保留原几何。请先绑定外部参照，将代理图元转为普通图元。</li>
                  <li>IFC 使用原始单位、位置和材质颜色。生成结果用于可视化，不包含参数化编辑、施工图和完整业务属性。</li>
                </ul>
              </details>
              <div className="engineering-sample-links">
                <a href={publicAssetUrl("/samples/engineering-layout.dxf")} download>下载 CAD 规范示例</a>
                <a href={publicAssetUrl("/samples/engineering-building.ifc")} download>下载 BIM 示例</a>
              </div>
            </section>
            <div className="engineering-import-form">
              <label>模型名称<input value={name} maxLength={100} disabled={uploadStarted !== null} onChange={(event) => setName(event.target.value)} /></label>
              <label>选择 IFC 或 DXF<input ref={fileInput} type="file" accept=".ifc,.dxf" disabled={readingSample || uploadStarted !== null} onChange={(event) => {
                const next = event.target.files?.[0] ?? null;
                if (sample) setName(next?.name.replace(/\.[^.]+$/, "") || `${projectName}工程模型`);
                setSample(null);
                setFile(next);
                setActionError(null);
              }} /></label>
              {readingSample ? <p role="status">正在读取本地示例…</p> : file ? <p role="status">{sample ? "已选本地示例 · " : ""}{file.name} · {formatFileSize(file.size)}</p> : null}
              {fileError ? <p className="form-error">{fileError}</p> : null}
              <label className="engineering-import-check"><input type="checkbox" checked={requirementsAccepted} disabled={uploadStarted !== null} onChange={(event) => setRequirementsAccepted(event.target.checked)} /><span>我已了解上述要求。上传后先检查文件，确认参数后再生成模型。</span></label>
              {uploadStarted !== null ? <div className="engineering-import-progress" role="status"><strong>正在上传源文件 · 已用时 {elapsed(uploadStarted, now)}</strong><progress aria-label="源文件上传中" /><p>请保留当前页面；关闭此面板不会中断上传。最长等待 10 分钟，上传完成后任务保存在服务器。</p></div> : null}
              <button className="primary-button" type="button" disabled={!capabilities?.available || readingSample || !file || !!fileError || !!nameError(name) || !requirementsAccepted || uploadStarted !== null} onClick={() => void upload()}>{uploadStarted !== null ? "正在上传…" : "上传并检查文件"}</button>
              {actionError ? <p>若上传时连接中断，请先检查左侧任务列表，避免重复上传。</p> : null}
            </div>
          </> : <>
            <div className="engineering-import-job-heading"><div><h3>{job.name}</h3><p>{job.fileName} · {job.format.toUpperCase()}</p></div><span className={`engineering-import-status is-${job.status}`}>{engineeringStatusLabels[job.status]}</span></div>
            <p className="engineering-import-job-id">任务编号：{job.id}</p>
            {activeStatuses.has(job.status) ? <div className="engineering-import-progress" role="status"><strong>{engineeringStageLabels[job.stage] ?? engineeringStatusLabels[job.status]}</strong><progress aria-label={engineeringStatusLabels[job.status]} /><p>任务已创建 {elapsed(Date.parse(job.createdAt), now)} · 状态最后更新 {new Date(job.updatedAt).toLocaleTimeString("zh-CN")}</p><p>复杂模型可能需要数分钟。稍后从工程底座查看进度。</p></div> : null}
            {job.error ? <div className="engineering-import-error" role="alert"><strong>{engineeringErrorLabels[job.error.code] ?? "任务处理失败，请保留任务编号并联系管理员检查日志。"}</strong>{issues.length > 0 ? <ul>{issues.map((issue, index) => <li key={index}>{issue.layer ? `图层：${issue.layer}；` : ""}{issue.handle ? `图元：${issue.handle}；` : ""}{issue.entityType ? `类型：${issue.entityType}；` : ""}{engineeringErrorLabels[issue.code] ?? "此图元不符合转换要求，请检查源文件。"}</li>)}</ul> : null}{configuring ? <p>可以调整下面的图层与参数后重新生成；几何错误需要修改源文件并重新导入。</p> : <p>请修正源文件后重新导入。任务记录保留用于定位问题。</p>}</div> : null}
            {job.inspection ? <section className="engineering-import-inspection"><h4>文件检查结果</h4><p>识别 {job.inspection.objectCount} 个对象 · {job.inspection.layers.length} 个图层{job.inspection.units ? ` · 文件单位：${engineeringUnitLabels[job.inspection.units as keyof typeof engineeringUnitLabels] ?? "不在可选范围内，请核对源文件"}` : " · 文件未声明可识别的单位"}</p>{job.inspection.warnings.length > 0 ? <ul>{job.inspection.warnings.map((warning, index) => <li key={index}>{engineeringWarningLabels[warning] ?? "文件包含需要复核的内容，请结合源文件检查生成结果。"}</li>)}</ul> : null}</section> : null}
            {configuring ? <section className="engineering-import-form">
              <h3>确认生成配置</h3>
              <label>模型名称<input value={name} maxLength={100} disabled={submitting} onChange={(event) => { setName(event.target.value); setConfigurationAccepted(false); }} /></label>
              {job.format === "dxf" ? <EngineeringLayerEditor key={job.id} job={job} jobs={jobs} layers={layers} units={units} disabled={submitting}
                onChange={(nextLayers, nextUnits) => {
                  setLayers(nextLayers);
                  setUnits(nextUnits);
                  setConfigurationAccepted(false);
                }} /> : <p>使用 IFC 的原始单位和构件几何生成模型。请确认源文件包含所需构件；转换保留构件节点与材质颜色，开洞按源文件处理。</p>}
              <label className="engineering-import-check"><input type="checkbox" checked={center} disabled={submitting} onChange={(event) => { setCenter(event.target.checked); setConfigurationAccepted(false); }} /><span>将模型整体移到原点附近，保留构件相对位置（建议开启，适合场景放置）</span></label>
              {configurationError ? <p className="engineering-import-hint">{configurationError}</p> : null}
              <label className="engineering-import-check"><input type="checkbox" checked={configurationAccepted} disabled={submitting || !!configurationError} onChange={(event) => setConfigurationAccepted(event.target.checked)} /><span>已确认单位、图层和生成参数，并了解上述转换范围。</span></label>
              <button className="primary-button" disabled={submitting || !!configurationError || !configurationAccepted || !capabilities?.available} onClick={() => void convert()} type="button">{submitting ? "正在提交…" : "开始生成 GLB"}</button>
            </section> : null}
            {job.status === "completed" ? <div className="engineering-import-success">
              <strong>GLB 已加入本项目资源库</strong>
              {job.result ? <>
                <p>实际生成 {job.result.objectCount.toLocaleString("zh-CN")} 个对象 · {job.result.triangleCount.toLocaleString("zh-CN")} 个三角面</p>
                {size && <p>长 × 宽 × 高（X/Z/Y） · {size}</p>}
                {job.result.warnings.length > 0 && <>
                  <h4>生成范围说明</h4>
                  <ul>{job.result.warnings.map((warning, index) =>
                    <li key={index}>{engineeringWarningLabels[warning] ?? "转换结果包含需要复核的内容，请结合源文件检查生成范围。"}</li>
                  )}</ul>
                </>}
              </> : <p>生成统计暂不可用，请保留任务编号并联系管理员检查记录。</p>}
              <button className="primary-button" type="button" disabled={!job.resourceId || previewing} onClick={() => void preview()}>
                {previewing ? "正在读取模型…" : "预览生成的模型"}
              </button>
              {job.resourceId && <EngineeringPlacement key={job.id} job={job} projectId={projectId} is3D={projectType === "3d"} onCreated={onCompleted} />}
            </div> : null}
          </>}
        </main>
      </div>
      <footer className="scene-background-footer"><div><span>工程文件转换</span><strong>后台任务 · 可返回查看</strong></div><div><button className="secondary-button" type="button" disabled={previewing} onClick={onBack}>返回功能中心</button><button className="secondary-button" type="button" onClick={onClose}>{timing && uploadStarted === null ? "转到后台" : "关闭面板"}</button></div></footer>
    </section>
  </div>;
}
