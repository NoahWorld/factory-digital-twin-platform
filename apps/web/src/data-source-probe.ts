import type { DataSourceProbe, DataSourceProbeResponse, ProjectDataSource } from "./data-sources";
import { ApiRequestError, UserFacingError } from "./errors";

// The Java service owns the upstream socket. The panel only samples its latest frame.
export function previewIntervalSeconds(source: ProjectDataSource): number {
  return source.sourceType === "websocket" ? 1 : source.config.intervalSeconds;
}

const validTime = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));

export function checkedProbe(response: unknown, source: Pick<DataSourceProbe["dataSource"], "id" | "sourceType">): DataSourceProbe {
  const probe = (response as DataSourceProbeResponse | null)?.probe;
  if (!probe || probe.dataSource?.id !== source.id || probe.dataSource.sourceType !== source.sourceType
    || !validTime(probe.collectedAt) || !Number.isFinite(probe.durationMs) || probe.durationMs < 0
    || !Number.isSafeInteger(probe.responseBytes) || probe.responseBytes < 0
    || (probe.sourceTimestamp === null ? probe.sourceAgeSeconds !== null
      : !validTime(probe.sourceTimestamp) || !Number.isFinite(probe.sourceAgeSeconds))
    || typeof probe.fieldsTruncated !== "boolean" || !Array.isArray(probe.fields) || probe.fields.length > 200
    || probe.fields.some(field => !field || typeof field.path !== "string" || !field.path.startsWith("$")
      || !["number", "string", "boolean", "null"].includes(field.valueType)
      || field.valueType !== (field.sample === null ? "null" : typeof field.sample)
      || (field.valueType === "number" && !Number.isFinite(field.sample)))) {
    throw new UserFacingError("采集结果与当前数据源不符或格式异常，请重新测试。");
  }
  return probe;
}

const recoverable = new Set([
  "network_error", "source_connection_failed", "source_socket_closed", "source_timeout", "source_busy",
]);

type ProbeOptions<T> = {
  intervalSeconds?: number;
  reconnectMaxSeconds?: number;
  load: (signal: AbortSignal) => Promise<T>;
  onResult: (probe: T) => void;
  onError: (reason: unknown) => void;
  onReconnect?: (reason: ApiRequestError, attempt: number, delaySeconds: number) => void;
};

/** Schedule only after completion. A cancelled request may still have a queued response. */
export function startDataSourceProbe<T>({
  intervalSeconds, reconnectMaxSeconds = 30, load, onResult, onError, onReconnect,
}: ProbeOptions<T>) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempts = 0;
  const poll = async () => {
    let result: T;
    try {
      result = await load(signal);
    } catch (reason) {
      if (signal.aborted) return;
      // Only retry temporary errors during a live preview. Configuration or permission errors require intervention.
      if (intervalSeconds !== undefined && onReconnect && reason instanceof ApiRequestError && recoverable.has(reason.code)) {
        const delay = Math.min(reconnectMaxSeconds, 30, 2 ** Math.min(attempts, 5));
        onReconnect(reason, ++attempts, delay);
        if (!signal.aborted) timer = setTimeout(poll, delay * 1000);
      } else {
        onError(reason);
      }
      return;
    }
    if (signal.aborted) return;
    attempts = 0;
    onResult(result);
    if (intervalSeconds !== undefined && !signal.aborted) {
      timer = setTimeout(poll, intervalSeconds * 1000);
    }
  };
  void poll();
  return () => {
    clearTimeout(timer);
    controller.abort();
  };
}
