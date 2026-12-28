import { useNotifications } from "./components/NotificationProvider";
import { Select } from "./components/Select";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { errorMessage, request } from "./api";
import { draftFromSource, draftPayload, emptyDraft, webSocketExampleDraft, type DataSourceDraft } from "./data-source-draft";
import { checkedProbe, previewIntervalSeconds, startDataSourceProbe } from "./data-source-probe";
import {
  dataSourceProbePath,
  dataSourcePath,
  dataSourcesPath,
  sourceTypeLabel,
  type DataSourceListResponse,
  type DataSourceResponse,
  type DataSourceType,
  type ProjectDataSource,
  type DataSourceProbe,
} from "./data-sources";

type DataSourcePanelProps = {
  editable: boolean;
  onClose: () => void;
  onSaved?: () => void;
  projectId: string;
};

const sourceAddresses: Record<DataSourceType, { label: string; example: string }> = {
  rest_polling: { label: "HTTP(S) 地址", example: "https://gateway.local/api/equipment/state" },
  websocket: { label: "WS(S) 地址", example: "ws://gateway.local/realtime" },
  mqtt: { label: "MQTT 地址", example: "mqtts://gateway.example:8883" },
  jdbc: { label: "JDBC 地址", example: "jdbc:postgresql://db.example:5432/factory" },
};

const draftsMatch = (left: DataSourceDraft, right: DataSourceDraft): boolean =>
  (Object.keys(left) as Array<keyof DataSourceDraft>).every((key) => left[key] === right[key]);

const formatBytes = (value: number): string => value < 1024
  ? `${value} B`
  : `${(value / 1024).toFixed(1)} KiB`;

const formatSample = (value: number | string | boolean | null): string => {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  return String(value);
};

export function DataSourcePanel({
  editable,
  onClose,
  onSaved,
  projectId,
}: DataSourcePanelProps) {
  const [dataSources, setDataSources] = useState<ProjectDataSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const notify = useNotifications();
  const [saving, setSaving] = useState(false);
  const [probeMode, setProbeMode] = useState<"test" | "preview" | null>(null);
  const [probeResult, setProbeResult] = useState<DataSourceProbe | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [draft, updateDraft] = useState<DataSourceDraft>(emptyDraft);
  const formHeading = useRef<HTMLDivElement>(null);

  const setDraft: typeof updateDraft = (next) => {
    setProbeMode(null);
    setProbeResult(null);
    setProbeError(null);
    updateDraft(next);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    void request<DataSourceListResponse>(dataSourcesPath(projectId))
      .then((result) => {
        if (active) setDataSources(result.dataSources);
      })
      .catch((reason) => {
        if (active) setLoadError(errorMessage(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const selectSource = (source: ProjectDataSource) => {
    setDraft(draftFromSource(source));
  };

  const startNewSource = () => {
    setDraft(emptyDraft());
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editable || saving || loading || loadError || probeMode) return;

    if (draft.sourceType === "websocket" && draft.credentialRef) {
      notify.warning("此 WebSocket 接口暂不支持凭据引用，请清空后重试。");
      return;
    }
    setSaving(true);
    try {
      const result = await request<DataSourceResponse>(
        draft.id
          ? dataSourcePath(projectId, draft.id)
          : dataSourcesPath(projectId),
        {
          method: draft.id ? "PATCH" : "POST",
          body: JSON.stringify(draftPayload(draft)),
        },
      );
      setDataSources((current) => [
        result.dataSource,
        ...current.filter((source) => source.id !== result.dataSource.id),
      ]);
      setDraft(draftFromSource(result.dataSource));
      onSaved?.();
      notify.success(draft.id ? "数据源配置已更新。" : "数据源已创建。");
    } catch (reason) {
      notify.error(reason);
    } finally {
      setSaving(false);
    }
  };

  const formDisabled = !editable || saving || loading || Boolean(loadError);
  const selectedSource = draft.id
    ? dataSources.find((source) => source.id === draft.id) ?? null
    : null;
  const hasUnsavedChanges = selectedSource
    ? !draftsMatch(draft, draftFromSource(selectedSource))
    : false;
  const authorizedSource = draft.sourceType === "mqtt" || draft.sourceType === "jdbc";
  const websocket = draft.sourceType === "websocket";
  const previewing = probeMode === "preview";
  const probeDisabled = formDisabled || probeMode !== null || !selectedSource
    || selectedSource.needsReview === true || hasUnsavedChanges;

  useEffect(() => {
    if (selectedSource) formHeading.current?.scrollIntoView({ block: "nearest" });
  }, [selectedSource]);

  const probeSource = (mode: "test" | "preview") => {
    setProbeResult(null);
    setProbeError(null);
    setProbeMode(mode);
  };

  useEffect(() => {
    if (!probeMode || !selectedSource) return;
    if (!editable) {
      setProbeMode(null);
      setProbeResult(null);
      return;
    }
    const path = dataSourceProbePath(projectId, selectedSource.id);
    return startDataSourceProbe({
      intervalSeconds: probeMode === "preview" ? previewIntervalSeconds(selectedSource) : undefined,
      reconnectMaxSeconds: selectedSource.sourceType === "websocket" ? selectedSource.config.reconnectMaxSeconds : undefined,
      load: async (signal) => checkedProbe(await request<unknown>(path, { method: "POST", signal }), selectedSource),
      onReconnect: selectedSource.sourceType === "websocket" ? (reason, attempt, delay) => {
        setProbeResult(null);
        setProbeError(errorMessage(reason) + " " + delay + " 秒后进行第 " + attempt + " 次重试。");
      } : undefined,
      onResult: (probe) => {
        setProbeError(null);
        setProbeResult(probe);
        if (probeMode === "test") setProbeMode(null);
      },
      onError: (reason) => {
        setProbeMode(null);
        setProbeResult(null);
        setProbeError(errorMessage(reason));
      },
    });
  }, [editable, probeMode, projectId, selectedSource]);

  return (
    <div aria-label="项目数据源" aria-modal="true" className="data-source-panel-backdrop" role="dialog">
      <section className="data-source-panel">
        <header className="data-source-panel-header">
          <div>
            <span>Data sources</span>
            <h2>项目数据源</h2>
          </div>
          <button
            aria-label="关闭数据源配置"
            className="data-source-panel-close"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </header>

        {loadError ? (
          <div className="data-source-panel-error" role="alert">
            <strong>数据源列表加载失败</strong>
            <p>{loadError}</p>
          </div>
        ) : null}

        <div className="data-source-panel-body">
          <aside className="data-source-list" aria-label="项目数据源列表">
            <div className="data-source-list-heading">
              <strong>连接配置</strong>
              <button
                disabled={formDisabled}
                onClick={startNewSource}
                type="button"
              >
                ＋ 新建
              </button>
            </div>
            {loading ? <p className="data-source-list-state">正在读取数据源…</p> : null}
            {!loading && !loadError && dataSources.length === 0 ? (
              <p className="data-source-list-state">还没有数据源。</p>
            ) : null}
            {!loading && !loadError ? dataSources.map((source) => (
              <button
                className={`data-source-list-item${draft.id === source.id ? " is-active" : ""}`}
                disabled={saving}
                key={source.id}
                onClick={() => selectSource(source)}
                type="button"
              >
                <span>
                  <strong>{source.name}</strong>
                  <small>{sourceTypeLabel[source.sourceType]}</small>
                </span>
                <em>{source.needsReview ? "待确认" : "已配置"}</em>
              </button>
            )) : null}
          </aside>

          <form className="data-source-form" onSubmit={(event) => void save(event)}>
            <div className="data-source-form-heading" ref={formHeading}>
              <div>
                <span>{draft.id ? "Edit connection" : "New connection"}</span>
                <h3>{draft.id ? "编辑数据源" : "新建数据源"}</h3>
              </div>
              <div className="data-source-test-actions">
                <div className="data-source-probe-buttons">
                  {editable && !draft.id && !draft.url && !authorizedSource && (
                    <button
                      className="secondary-button"
                      disabled={formDisabled}
                      onClick={() => {
                        const example = webSocketExampleDraft();
                        setDraft({ ...example, name: draft.name || example.name });
                      }}
                      type="button"
                    >填写 WebSocket 示例</button>
                  )}
                  <button
                    className="secondary-button"
                    disabled={probeDisabled}
                    onClick={() => probeSource("test")}
                    type="button"
                  >
                    {probeMode === "test" ? "测试中…" : "测试连接并发现字段"}
                  </button>
                  <button
                    className="secondary-button"
                    disabled={!previewing && probeDisabled}
                    onClick={() => {
                      if (previewing) {
                        setProbeMode(null);
                        setProbeError(null);
                      } else probeSource("preview");
                    }}
                    type="button"
                  >
                    {previewing ? "停止预览" : "持续预览"}
                  </button>
                </div>
                {editable && (!draft.id || hasUnsavedChanges) ? <small>保存后可测试连接和预览</small> : null}
                {previewing && !probeResult && !probeError ? <small role="status">正在采集数据…</small> : null}
              </div>
            </div>

            {selectedSource?.needsReview && <p role="status">采集已暂停。请核对地址、查询参数和授权配置，保存后启用。</p>}
            {probeError ? (
              <div className="data-source-probe-error" role="alert">
                <strong>{previewing ? "预览连接中断" : "数据采集失败"}</strong>
                <p>{probeError}</p>
              </div>
            ) : null}
            {probeResult ? (
              <section className="data-source-probe-result" aria-label="数据源测试结果">
                <header>
                  <div>
                    <span>{previewing ? "Live preview" : "Connection verified"}</span>
                    <strong>采集成功，已发现 {probeResult.fields.length} 个标量字段</strong>
                  </div>
                  <em>{previewing && selectedSource ? `采样间隔 ${previewIntervalSeconds(selectedSource)} 秒` : "最近一次采样"}</em>
                </header>
                <dl>
                  <div><dt>请求耗时</dt><dd>{probeResult.durationMs} ms</dd></div>
                  <div><dt>响应大小</dt><dd>{formatBytes(probeResult.responseBytes)}</dd></div>
                  <div><dt>采集时间</dt><dd>{new Date(probeResult.collectedAt).toLocaleTimeString("zh-CN", { hour12: false })}</dd></div>
                  <div>
                    <dt>源数据时间</dt>
                    <dd>
                      {probeResult.sourceTimestamp
                        ? new Date(probeResult.sourceTimestamp).toLocaleString("zh-CN", { hour12: false })
                          + (probeResult.sourceAgeSeconds === null ? "" : probeResult.sourceAgeSeconds < 0
                            ? `（超前 ${-probeResult.sourceAgeSeconds} 秒）` : `（采集时已过 ${probeResult.sourceAgeSeconds} 秒）`)
                        : "未配置时间戳路径"}
                    </dd>
                  </div>
                </dl>
                <div className="data-source-discovered-heading">
                  <strong>可映射字段</strong>
                  <span>复制下列 JSON 路径到资产指标映射</span>
                </div>
                {probeResult.fields.length > 0 ? (
                  <div className="data-source-discovered-fields">
                    {probeResult.fields.map((field) => (
                      <div key={field.path}>
                        <code title={field.path}>{field.path}</code>
                        <span>{field.valueType}</span>
                        <strong title={formatSample(field.sample)}>{formatSample(field.sample)}</strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="data-source-discovered-empty">响应中没有可映射的标量字段。</p>
                )}
                {probeResult.fieldsTruncated ? (
                  <p className="data-source-discovered-warning">
                    响应字段过多或嵌套过深，仅展示前 {probeResult.fields.length} 个可安全映射的字段。
                  </p>
                ) : null}
              </section>
            ) : null}
            <div className="data-source-form-grid">
              <label>
                <span>数据源名称</span>
                <input
                  disabled={formDisabled}
                  maxLength={100}
                  onChange={(event) => setDraft((current) => ({
                    ...current,
                    name: event.target.value,
                  }))}
                  placeholder="例如：设备状态接口"
                  required
                  value={draft.name}
                />
              </label>
              <label>
                <span>连接类型</span>
                <Select
                  disabled={formDisabled}
                  onValueChange={(value) => setDraft((current) => ({
                    ...emptyDraft(),
                    id: current.id,
                    name: current.name,
                    sourceType: value as DataSourceType,
                  }))}
                  value={draft.sourceType}
                >
                  {Object.entries(sourceTypeLabel).map(([type, label]) => (
                    <option key={type} value={type}>{label}</option>
                  ))}
                </Select>
              </label>
              <label className="is-wide">
                <span>{sourceAddresses[draft.sourceType].label}</span>
                <input
                  disabled={formDisabled}
                  autoComplete="off"
                  maxLength={2048}
                  onChange={(event) => setDraft((current) => ({
                    ...current,
                    url: event.target.value,
                  }))}
                  placeholder={sourceAddresses[draft.sourceType].example}
                  required
                  type={websocket ? "text" : "url"}
                  value={draft.url}
                />
              </label>
              {draft.sourceType === "mqtt" ? (
                <label className="is-wide">
                  <span>MQTT 主题</span>
                  <input
                    disabled={formDisabled}
                    maxLength={200}
                    onChange={(event) => setDraft((current) => ({ ...current, topic: event.target.value }))}
                    placeholder="factory/line01/status"
                    required
                    value={draft.topic}
                  />
                  <small>仅支持单个精确主题，不支持共享订阅及 +、# 通配符。</small>
                </label>
              ) : null}
              {draft.sourceType === "jdbc" ? (
                <label className="is-wide">
                  <span>只读视图（模式名.视图名）</span>
                  <input
                    disabled={formDisabled}
                    maxLength={127}
                    onChange={(event) => setDraft((current) => ({ ...current, view: event.target.value }))}
                    placeholder="public.station_state"
                    required
                    value={draft.view}
                  />
                </label>
              ) : null}
              {!websocket ? (
                <>
                  <label>
                    <span>采集周期（秒）</span>
                    <input
                      disabled={formDisabled}
                      max={3600}
                      min={1}
                      onChange={(event) => setDraft((current) => ({
                        ...current,
                        intervalSeconds: event.target.value,
                      }))}
                      required
                      type="number"
                      value={draft.intervalSeconds}
                    />
                  </label>
                  <label>
                    <span>请求超时（毫秒）</span>
                    <input
                      disabled={formDisabled}
                      max={authorizedSource ? 15000 : 30000}
                      min={500}
                      onChange={(event) => setDraft((current) => ({
                        ...current,
                        timeoutMs: event.target.value,
                      }))}
                      required
                      step={authorizedSource ? 1 : 100}
                      type="number"
                      value={draft.timeoutMs}
                    />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    <span>心跳周期（秒）</span>
                    <input
                      disabled={formDisabled}
                      max={3600}
                      min={1}
                      onChange={(event) => setDraft((current) => ({
                        ...current,
                        heartbeatSeconds: event.target.value,
                      }))}
                      required
                      type="number"
                      value={draft.heartbeatSeconds}
                    />
                  </label>
                  <label>
                    <span>最大重连间隔（秒）</span>
                    <input
                      disabled={formDisabled}
                      max={3600}
                      min={1}
                      onChange={(event) => setDraft((current) => ({
                        ...current,
                        reconnectMaxSeconds: event.target.value,
                      }))}
                      required
                      type="number"
                      value={draft.reconnectMaxSeconds}
                    />
                  </label>
                </>
              )}
              <label className="is-wide">
                <span>数据时间戳路径（建议配置）</span>
                <input
                  disabled={formDisabled}
                  maxLength={240}
                  onChange={(event) => setDraft((current) => ({
                    ...current,
                    timestampPath: event.target.value,
                  }))}
                  placeholder="例如：$.timestamp"
                  value={draft.timestampPath}
                />
                <small>填写源数据的时间戳路径，可识别采集成功但数据已停止更新的情况。</small>
              </label>
              {(!websocket || draft.credentialRef) && (
                <label className="is-wide">
                  <span>{authorizedSource ? "服务端连接授权名" : "服务端凭据引用（可选）"}</span>
                  <input
                    autoComplete="off"
                    disabled={formDisabled}
                    maxLength={authorizedSource ? 64 : 120}
                    onChange={(event) => setDraft((current) => ({
                      ...current,
                      credentialRef: event.target.value,
                    }))}
                    pattern={authorizedSource ? undefined : "[A-Za-z0-9][A-Za-z0-9._:\\-]*"}
                    required={authorizedSource}
                    placeholder={authorizedSource ? "例如：factory-line01" : "例如：factory-a-api"}
                    value={draft.credentialRef}
                  />
                </label>
              )}
            </div>

            <div className="data-source-security-note">
              {websocket ? (
                <>
                  <strong>WebSocket 推送</strong>
                  <p>{draft.url === webSocketExampleDraft().url
                    ? "内置模拟数据。可在数据集中识别 $.items，将关节名与角度绑定到柱状图。"
                    : "请使用已授权且连接后直接推送 JSON 对象的 WS(S) 地址，地址中不能包含凭据。"}</p>
                </>
              ) : (
                <>
                  <strong>{authorizedSource ? "使用服务端已授权的连接" : "凭据由服务端管理"}</strong>
                  <p>{authorizedSource
                    ? "请向管理员获取与该地址匹配的连接授权名。地址中不能包含账号、密码或查询参数。"
                    : "请使用服务端凭据引用，不要在地址中填写账号、密码、Token 或 API Key。"}</p>
                </>
              )}
            </div>

            {!editable ? <p className="data-source-readonly">当前项目只有查看权限。</p> : null}
            <footer>
              <button
                className="primary-button"
                disabled={formDisabled || probeMode !== null}
                type="submit"
              >
                {saving ? "保存中…" : selectedSource?.needsReview ? "确认并启用" : draft.id ? "保存修改" : "创建数据源"}
              </button>
            </footer>
          </form>
        </div>
      </section>
    </div>
  );
}
