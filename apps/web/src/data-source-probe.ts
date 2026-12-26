import type { DataSourceProbe, DataSourceProbeResponse } from "./data-sources";
import { UserFacingError } from "./errors";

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

type ProbeOptions<T> = {
  intervalSeconds?: number;
  load: (signal: AbortSignal) => Promise<T>;
  onResult: (probe: T) => void;
  onError: (reason: unknown) => void;
};

/** Schedule only after completion. A cancelled request may still have a queued response. */
export function startDataSourceProbe<T>({ intervalSeconds, load, onResult, onError }: ProbeOptions<T>) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const poll = async () => {
    let result: T;
    try {
      result = await load(signal);
    } catch (reason) {
      if (!signal.aborted) onError(reason);
      return;
    }
    if (signal.aborted) return;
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
