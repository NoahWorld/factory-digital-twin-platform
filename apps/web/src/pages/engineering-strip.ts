import { reportError, UserFacingError } from "../errors";
import { maxBytes } from "./engineering-glb";
import type { GeometryRequest, GeometryResponse } from "./engineering-geometry.worker";

async function runWorker(request: GeometryRequest, signal: AbortSignal) {
  signal.throwIfAborted();
  if (request.blob.size > maxBytes) throw new UserFacingError("模型大于 25 MiB，请拆分后再查看联动示意图。");
  if (typeof Worker === "undefined") throw new UserFacingError("浏览器不支持后台计算，请更换浏览器。");
  const worker = new Worker(new URL("./engineering-geometry.worker.ts", import.meta.url), { type: "module" });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  try {
    return await new Promise<Exclude<GeometryResponse, { error: string }>["result"]>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel, { once: true });
      timer = setTimeout(() => reject(new UserFacingError("本机处理模型超时，请拆分模型后重试。")), 20_000);
      worker.onmessage = ({ data }: MessageEvent<GeometryResponse>) => {
        if ("error" in data) reject(new UserFacingError(data.error));
        else resolve(data.result);
      };
      function failed(event: ErrorEvent | MessageEvent) {
        reportError("error" in event ? event.error : event, { operation: "engineering-geometry-worker" });
        reject(new UserFacingError("本机处理模型失败，请刷新页面后重试。"));
      }
      worker.onerror = failed;
      worker.onmessageerror = failed;
      // Send an immutable blob handle. The worker owns the large working buffer.
      worker.postMessage(request);
    });
  } finally {
    if (cancel) signal.removeEventListener("abort", cancel);
    clearTimeout(timer);
    worker.terminate();
  }
}

export async function analyzeGeometryInWorker(blob: Blob, signal: AbortSignal) {
  const result = await runWorker({ blob }, signal);
  if (!result || !("parts" in result)) throw new UserFacingError("未能生成联动示意图，请重试。");
  return result;
}

export async function stripEquipmentMeshes(blob: Blob, indices: number[], signal: AbortSignal) {
  const result = await runWorker({ blob, indices }, signal);
  if (result === null || "glb" in result) return result;
  throw new UserFacingError("未能重组工程模型，请重试。");
}
