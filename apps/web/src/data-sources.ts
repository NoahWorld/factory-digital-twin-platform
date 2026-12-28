export type RestPollingConfig = {
  url: string;
  intervalSeconds: number;
  timeoutMs: number;
  timestampPath: string | null;
  credentialRef: string | null;
};

export type WebSocketConfig = {
  url: string;
  heartbeatSeconds: number;
  reconnectMaxSeconds: number;
  timestampPath?: string | null;
  credentialRef: string | null;
};

type AuthorizedPollingConfig = Omit<RestPollingConfig, "credentialRef"> & { credentialRef: string };
export type MqttConfig = AuthorizedPollingConfig & { topic: string };
export type JdbcConfig = AuthorizedPollingConfig & { view: string };

export type MqttDataSourceInput = { name: string; sourceType: "mqtt"; config: MqttConfig };
export type JdbcDataSourceInput = { name: string; sourceType: "jdbc"; config: JdbcConfig };
export type DataSourceInput =
  | { name: string; sourceType: "rest_polling"; config: RestPollingConfig }
  | { name: string; sourceType: "websocket"; config: WebSocketConfig }
  | MqttDataSourceInput
  | JdbcDataSourceInput;

export type DataSourceType = DataSourceInput["sourceType"];
export const sourceTypeLabel: Record<DataSourceType, string> = {
  rest_polling: "REST 轮询",
  websocket: "WebSocket",
  mqtt: "MQTT",
  jdbc: "JDBC（PostgreSQL）",
};

export type ProjectDataSource = DataSourceInput & {
  needsReview?: boolean;
  id: string;
  projectId: string;
  createdAt: string;
  updatedAt: string;
};

export type DataSourceListResponse = {
  dataSources: ProjectDataSource[];
  requestId: string;
};

export type DataSourceResponse = {
  dataSource: ProjectDataSource;
  requestId: string;
};

export type DataSourceProbe = {
  dataSource: Pick<ProjectDataSource, "id" | "name" | "sourceType">;
  collectedAt: string;
  sourceTimestamp: string | null;
  sourceAgeSeconds: number | null;
  durationMs: number;
  responseBytes: number;
  fields: Array<{
    path: string;
    valueType: "number" | "string" | "boolean" | "null";
    sample: number | string | boolean | null;
  }>;
  fieldsTruncated: boolean;
};

export type DataSourceProbeResponse = {
  probe: DataSourceProbe;
  requestId: string;
};

export const dataSourcesPath = (projectId: string): string =>
  `/api/v1/projects/${encodeURIComponent(projectId)}/data-sources`;

export const dataSourcePath = (projectId: string, dataSourceId: string): string =>
  `${dataSourcesPath(projectId)}/${encodeURIComponent(dataSourceId)}`;

export const dataSourceProbePath = (projectId: string, dataSourceId: string): string =>
  `${dataSourcePath(projectId, dataSourceId)}/test`;
