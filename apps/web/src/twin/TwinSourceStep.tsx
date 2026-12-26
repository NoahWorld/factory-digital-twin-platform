import { useLayoutEffect, useRef, useState } from "react";
import { emptyTwinDriveConfig, TWIN_SOURCE_LABELS, twinApiConnectionErrors, twinDrivePath, type TwinApiConnection, type TwinApiSourceTest, type TwinDriveConfig } from "../../../../shared/twin-drive";
import { errorMessage, request, reportError } from "../api";
import { changeTwinProtocol, startTwinSourcePreview, twinSourceLabel, type TwinSourcePreviewSample } from "./twin-source-preview";
import { Select } from "../components/Select";

type TwinSourceStepProps = {
  projectId: string;
  config: TwinDriveConfig;
  onChange: (config: TwinDriveConfig) => void;
  onContinue: () => void;
  onInspect: (result: TwinApiSourceTest | null) => void;
};

const sourcePlaceholders = {
  rest: "https://业务服务地址/api/state", websocket: "wss://业务服务地址/live",
  mqtt: "mqtts://broker.example:8883", jdbc: "jdbc:postgresql://db.example:5432/factory",
};

function TwinSourceInspection({ projectId, connection, onInspect }: Pick<TwinSourceStepProps, "projectId" | "onInspect"> & { connection: TwinApiConnection }) {
  const [mode, setMode] = useState<"once" | "continuous" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sample, setSample] = useState<TwinSourcePreviewSample | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  const invalid = twinApiConnectionErrors(connection).length > 0;
  const interval = Math.max(1000, connection.intervalMs);
  // The parent keys this session by project and connection. Never reuse a request after either changes.
  useLayoutEffect(() => () => cancel.current?.(), []);
  const stop = () => {
    cancel.current?.();
    cancel.current = null;
    setMode(null);
  };
  const inspect = (next: "once" | "continuous") => {
    if (cancel.current || invalid) return;
    setMode(next); setError(null); setSample(null); onInspect(null);
    cancel.current = startTwinSourcePreview({
      intervalMs: next === "continuous" ? interval : undefined,
      read: signal => request<unknown>(`${twinDrivePath(projectId)}/test-source`, {
        method: "POST", body: JSON.stringify({ connection }), signal,
      }),
      onSample: sample => {
        setSample(sample); onInspect(sample.result);
        if (next === "once") stop();
      },
      onError: reason => {
        stop();
        reportError(reason, { operation: "inspect_twin_source", projectId });
        setError(errorMessage(reason)); setSample(null); onInspect(null);
      },
    });
  };
  return <div className="twin-source-result">
    <div className="twin-source-actions">
      <button type="button" className="secondary-button" disabled={mode !== null || invalid} onClick={() => inspect("once")}>{mode === "once" ? "正在读取接口…" : "检查接口并读取字段"}</button>
      {mode ? <button type="button" className="secondary-button" onClick={stop}>{mode === "once" ? "取消读取" : "停止预览"}</button>
        : <button type="button" className="secondary-button" disabled={invalid} onClick={() => inspect("continuous")}>连续预览</button>}
      {mode ? <span className="twin-help" role="status">{mode === "once" ? "正在等待接口响应。" : `每次读取后等待 ${interval / 1000} 秒，离开本步骤自动停止。`}</span> : null}
    </div>
    {error ? <p className="twin-error" role="alert">🔴 接口检查失败：{error}</p> : null}
    {sample ? <>
      <p className="twin-help">已读取接口 · {twinSourceLabel(connection)} · 采样时间 <time dateTime={sample.result.timestamp}>{new Date(sample.result.timestamp).toLocaleString()}</time>{sample.unchanged ? " · 采样时间未更新" : null}</p>
      <div className="twin-source-fields">{sample.result.fields.map(field => <span key={field.path}>
        <code>{field.path}</code><small>{field.type}</small><strong>{String(field.value)}</strong>
      </span>)}</div>
      <p className="twin-help">{sample.result.fields.some(field => field.type !== "string") ? "下一步可选择数值或布尔字段绑定模型动作。" : "本次只读到文本字段，绑定动作需要数值或布尔字段。"}</p>
    </> : null}
  </div>;
}

export function TwinSourceStep({ projectId, config, onChange, onContinue, onInspect }: TwinSourceStepProps) {
  if (config.source === "simulator") return <section className="twin-card" aria-label="旧版配置迁移">
    <h3>旧版平台模拟配置已停用</h3>
    <p className="twin-help">旧配置仍保留。重新接入会创建空的接口配置草稿，保存后替换原配置；场景模型不会被改动。</p>
    <button type="button" className="primary-button" onClick={() => onChange(emptyTwinDriveConfig())}>重新接入接口</button>
  </section>;
  const connection = config.connection;
  if (!connection) return <p role="alert" className="twin-error">接口配置缺失，请在高级配置中修正，或重新载入配置。</p>;
  if (connection.redacted) return <section className="twin-card"><h3>{twinSourceLabel(connection)}</h3><p className="twin-readonly">当前账号只能查看模型效果，接口地址与订阅信息由数据网关保护。</p></section>;
  const patch = (change: Partial<TwinApiConnection>) => onChange({ ...config, connection: { ...connection, ...change } });
  const sample = (protocol: "rest" | "websocket") => onChange({ ...config, connection: { protocol, url: `/api/v1/test-business/handling-cell/${protocol === "rest" ? "state" : "live"}`, timestampPath: "timestamp", intervalMs: 500, timeoutMs: 5000 } });
  const timestampField = <label><span>采样时间字段</span><input value={connection.timestampPath} maxLength={256} placeholder="timestamp" onChange={event => patch({ timestampPath: event.target.value })} /></label>;
  const requiresProfile = connection.protocol === "mqtt" || connection.protocol === "jdbc";
  return <>
    <section className="twin-card" aria-label="接口连接">
      <div className="twin-fields">
        <label><span>接入方式</span><Select value={connection.protocol} onValueChange={protocol => {
          onChange({ ...config, connection: changeTwinProtocol(connection, protocol as TwinApiConnection["protocol"]) });
        }}>{Object.entries(TWIN_SOURCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></label>
        {requiresProfile ? <label><span>连接授权名</span><input value={connection.credentialRef ?? ""} autoComplete="off" maxLength={64} placeholder="由项目管理员提供" onChange={event => patch({ credentialRef: event.target.value })} /></label> : null}
        <label className="twin-wide"><span>接口地址</span><input value={connection.url} maxLength={2048} autoComplete="off" placeholder={sourcePlaceholders[connection.protocol]} onChange={event => patch({ url: event.target.value })} /></label>
        {connection.protocol === "mqtt" ? <label><span>订阅主题</span><input value={connection.topic ?? ""} maxLength={200} placeholder="例如 factory/line1/status" onChange={event => patch({ topic: event.target.value })} /></label> : null}
        {connection.protocol === "jdbc" ? <label><span>PostgreSQL 视图</span><input value={connection.view ?? ""} maxLength={127} placeholder="例如 public.line_status" onChange={event => patch({ view: event.target.value })} /></label> : null}
        {requiresProfile ? timestampField : null}
      </div>
      {requiresProfile ? <p className="twin-help">{connection.protocol === "mqtt" ? "使用 mqtt:// 或 mqtts://，明确填写端口和单个主题。" : "仅查询项目已授权的 PostgreSQL 视图，地址须包含端口和数据库名。"}连接凭据由服务端管理，地址中请勿填写账号、密码或参数。</p> : <>
        <div className="twin-source-examples"><span>先试用后端测试接口：</span><button type="button" className="secondary-button compact-button" onClick={() => sample("rest")}>填写 REST 示例</button><button type="button" className="secondary-button compact-button" onClick={() => sample("websocket")}>填写 WebSocket 示例</button></div>
        <p className="twin-help">示例是后端实际生成的搬运工位数据，包含小车位置 agv.positionM 和机械臂转角 robot.angleDeg。真实业务接入时替换接口地址和字段即可。</p>
      </>}
      <details className="twin-advanced"><summary>连接高级设置</summary><div className="twin-fields">
        {!requiresProfile ? timestampField : null}
        {connection.protocol === "rest" || connection.protocol === "jdbc" ? <label><span>轮询间隔（毫秒）</span><input type="number" min={200} max={60000} value={Number.isFinite(connection.intervalMs) ? connection.intervalMs : ""} onChange={event => patch({ intervalMs: event.target.value.trim() === "" ? NaN : Number(event.target.value) })} /></label> : null}
        <label><span>请求超时（毫秒）</span><input type="number" min={500} max={30000} value={Number.isFinite(connection.timeoutMs) ? connection.timeoutMs : ""} onChange={event => patch({ timeoutMs: event.target.value.trim() === "" ? NaN : Number(event.target.value) })} /></label>
        {connection.protocol === "websocket" ? <label className="twin-wide"><span>订阅消息（可选 JSON）</span><textarea rows={3} maxLength={8192} value={connection.subscribeMessage ?? ""} onChange={event => {
          const { subscribeMessage: _removed, ...without } = connection;
          onChange({ ...config, connection: event.target.value === "" ? without : { ...connection, subscribeMessage: event.target.value } });
        }} /></label> : null}
      </div><p className="twin-help">由后端采集接口数据。外部业务地址需由管理员在服务端允许连接。</p></details>
      <TwinSourceInspection key={JSON.stringify([projectId, connection])} projectId={projectId} connection={connection} onInspect={onInspect} />
    </section>
    <section className="twin-card twin-source-settings" aria-label="数据驱动设置">
      <div className="twin-row"><label className="twin-check"><input type="checkbox" checked={config.enabled} onChange={event => onChange({ ...config, enabled: event.target.checked })} />启用数据驱动</label><button type="button" className="secondary-button" onClick={onContinue}>绑定动作 →</button></div>
      <p className="twin-help">完成动作绑定后启用并保存，模型会跟随接口返回的数据变化。</p>
    </section>
  </>;
}
