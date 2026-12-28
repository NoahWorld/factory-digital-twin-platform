import {
  twinCredentialRefValid,
  twinJdbcViewValid,
  twinMqttTopicValid,
  twinSourceEndpointValid,
  webSourceErrors,
} from "../../../shared/twin-drive";
import type { DataSourceInput, DataSourceType, ProjectDataSource } from "./data-sources";
import { UserFacingError } from "./errors";
import { validPath } from "./datasets/discovery";

export type DataSourceDraft = {
  id: string | null;
  sourceType: DataSourceType;
  name: string;
  url: string;
  intervalSeconds: string;
  timeoutMs: string;
  timestampPath: string;
  heartbeatSeconds: string;
  reconnectMaxSeconds: string;
  credentialRef: string;
  topic: string;
  view: string;
};

export const emptyDraft = (): DataSourceDraft => ({
  id: null,
  sourceType: "rest_polling",
  name: "",
  url: "",
  intervalSeconds: "10",
  timeoutMs: "5000",
  timestampPath: "",
  heartbeatSeconds: "30",
  reconnectMaxSeconds: "60",
  credentialRef: "",
  topic: "",
  view: "",
});

export const webSocketExampleDraft = (): DataSourceDraft => ({
  ...emptyDraft(),
  name: "机械臂推送示例",
  sourceType: "websocket",
  url: "/api/v1/test-business/handling-cell/live",
  timestampPath: "$.timestamp",
});

export const draftFromSource = (source: ProjectDataSource): DataSourceDraft => ({
  ...emptyDraft(),
  id: source.id,
  sourceType: source.sourceType,
  name: source.name,
  url: source.config.url,
  credentialRef: source.config.credentialRef ?? "",
  timestampPath: source.config.timestampPath ?? "",
  ...(source.sourceType === "websocket" ? {
    heartbeatSeconds: String(source.config.heartbeatSeconds),
    reconnectMaxSeconds: String(source.config.reconnectMaxSeconds),
  } : {
    intervalSeconds: String(source.config.intervalSeconds),
    timeoutMs: String(source.config.timeoutMs),
  }),
  topic: source.sourceType === "mqtt" ? source.config.topic : "",
  view: source.sourceType === "jdbc" ? source.config.view : "",
});

const requiredInteger = (value: string, label: string): number => {
  const parsed = Number(value);
  if (!value.trim() || !Number.isInteger(parsed)) {
    throw new UserFacingError(`${label}必须是整数。`);
  }
  return parsed;
};

export function draftPayload(draft: DataSourceDraft): DataSourceInput {
  const { name, sourceType, url, credentialRef, topic, view } = draft;
  if (sourceType === "websocket") {
    const [issue] = webSourceErrors({ protocol: "websocket", url });
    if (issue) throw new UserFacingError(issue + "。");
    if (draft.timestampPath && !validPath(draft.timestampPath)) {
      throw new UserFacingError("请填写有效的时间戳路径，例如 $.timestamp。");
    }
    const heartbeatSeconds = requiredInteger(draft.heartbeatSeconds, "心跳周期");
    const reconnectMaxSeconds = requiredInteger(draft.reconnectMaxSeconds, "最大重连间隔");
    if (heartbeatSeconds < 1 || heartbeatSeconds > 3600 || reconnectMaxSeconds < 1 || reconnectMaxSeconds > 3600) {
      throw new UserFacingError("心跳周期和最大重连间隔应为 1 至 3600 秒。");
    }
    return {
      name, sourceType,
      config: {
        url, heartbeatSeconds, reconnectMaxSeconds, credentialRef: credentialRef || null,
        ...(draft.timestampPath ? { timestampPath: draft.timestampPath } : {}),
      },
    };
  }
  const config = {
    url,
    intervalSeconds: requiredInteger(draft.intervalSeconds, "采集周期"),
    timeoutMs: requiredInteger(draft.timeoutMs, "请求超时"),
    timestampPath: draft.timestampPath || null,
  };
  if (sourceType === "rest_polling") {
    return { name, sourceType, config: { ...config, credentialRef: credentialRef || null } };
  }
  if (!twinSourceEndpointValid(sourceType, url)) {
    throw new UserFacingError(sourceType === "mqtt"
      ? "MQTT 地址须包含主机和端口，例如 mqtts://gateway.example:8883。"
      : "JDBC 地址须包含 PostgreSQL 主机、端口和数据库，例如 jdbc:postgresql://db.example:5432/factory。");
  }
  if (!twinCredentialRefValid(credentialRef)) {
    throw new UserFacingError("服务端连接授权名须以字母或数字开头，仅含英文字母、数字、下划线和连字符，最长 64 个字符。");
  }
  if (config.intervalSeconds < 1 || config.intervalSeconds > 3600) {
    throw new UserFacingError("采集周期应为 1 至 3600 秒。");
  }
  if (config.timeoutMs < 500 || config.timeoutMs > 15000) {
    throw new UserFacingError("请求超时应为 500 至 15000 毫秒。");
  }
  if (sourceType === "mqtt") {
    if (!twinMqttTopicValid(topic)) {
      throw new UserFacingError("请输入不超过 200 个字符的精确主题，不支持共享订阅、+、# 或控制字符。");
    }
    return { name, sourceType, config: { ...config, credentialRef, topic } };
  }
  if (!twinJdbcViewValid(view)) {
    throw new UserFacingError("请输入“模式名.视图名”，每段限 63 个字符，仅含英文字母、数字或下划线，不能以数字开头。");
  }
  return { name, sourceType, config: { ...config, credentialRef, view } };
}
