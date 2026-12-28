import { TWIN_DRIVE_LIMITS, TWIN_SOURCE_LABELS, twinSourcePathValid, type TwinApiConnection, type TwinApiSourceTest } from "../../../../shared/twin-drive";
import { UserFacingError } from "../errors";
import { startDataSourceProbe } from "../data-source-probe";

export function changeTwinProtocol(current: TwinApiConnection, protocol: TwinApiConnection["protocol"]): TwinApiConnection {
  if (current.protocol === protocol) return current;
  const { timestampPath, intervalMs, timeoutMs } = current;
  return { protocol, url: "", timestampPath, intervalMs, timeoutMs };
}

export function twinSourceLabel(connection?: TwinApiConnection): string {
  if (!connection) return "未配置接口";
  const sample = connection.url.startsWith("/api/v1/test-business/");
  return (sample ? "测试业务接口 · " : "") + TWIN_SOURCE_LABELS[connection.protocol];
}

// The probe also returns the acquisition timestamp and optional sequence number.
function checkedSourceTest(value: unknown): TwinApiSourceTest {
  if (!value || typeof value !== "object") throw new UserFacingError("接口检查返回异常，请联系管理员。");
  const result = value as TwinApiSourceTest;
  if (typeof result.timestamp !== "string" || !Number.isFinite(Date.parse(result.timestamp)) || !Array.isArray(result.fields)
    || !result.fields.length || result.fields.length > TWIN_DRIVE_LIMITS.points + 2) throw new UserFacingError("接口检查未返回有效时间与字段，请联系管理员。");
  if (result.fields.some(field => !field || !twinSourcePathValid(field.path) || !["number", "boolean", "string"].includes(field.type)
    || typeof field.value !== field.type || (field.type === "number" && !Number.isFinite(field.value)))
    || new Set(result.fields.map(field => field.path)).size !== result.fields.length) throw new UserFacingError("接口检查返回了无效字段，请联系管理员。");
  return result;
}

function unchangedSample(previous: TwinApiSourceTest | undefined, next: TwinApiSourceTest): boolean {
  if (!previous) return false;
  const delta = Date.parse(next.timestamp) - Date.parse(previous.timestamp);
  if (delta < 0) throw new UserFacingError("采样时间回退，已停止预览。请检查数据源时钟。");
  if (delta > 0) return false;
  const before = new Map(previous.fields.map(field => [field.path, field.value]));
  if (next.fields.length !== before.size || next.fields.some(field => before.get(field.path) !== field.value)) {
    throw new UserFacingError("采样时间未变，但字段发生变化。请检查数据源时间字段。");
  }
  return true;
}

export type TwinSourcePreviewSample = { result: TwinApiSourceTest; unchanged: boolean };

export function startTwinSourcePreview({ intervalMs, read, onSample, onError }: {
  intervalMs?: number;
  read: (signal: AbortSignal) => Promise<unknown>;
  onSample: (sample: TwinSourcePreviewSample) => void;
  onError: (reason: unknown) => void;
}): () => void {
  let previous: TwinApiSourceTest | undefined;
  return startDataSourceProbe({
    intervalSeconds: intervalMs === undefined ? undefined : intervalMs / 1000,
    load: async signal => {
      const result = checkedSourceTest(await read(signal));
      const unchanged = unchangedSample(previous, result);
      previous = result;
      return { result, unchanged };
    },
    onResult: onSample,
    onError,
  });
}
