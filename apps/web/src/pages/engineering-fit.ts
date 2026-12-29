import { UserFacingError } from "../errors";
import type { LocalBounds } from "./engineering-fit-bounds";
import type { FitReply } from "./engineering-fit.worker";

// Transfer ownership of this single-use download to keep large GLBs off the UI thread.
export async function getLocalModelBounds(buffer: ArrayBuffer, signal: AbortSignal): Promise<LocalBounds> {
  signal.throwIfAborted();
  if (!globalThis.Worker) throw new UserFacingError("当前浏览器不支持本机测量设备模型，请更新浏览器。");
  const worker = new Worker(new URL("./engineering-fit.worker.ts", import.meta.url), { type: "module" });
  let abort: () => void;
  try {
    return await new Promise<LocalBounds>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      worker.onmessage = ({ data }: MessageEvent<FitReply>) => {
        if ("error" in data) reject(new UserFacingError(data.error));
        else resolve(data.bounds);
      };
      worker.onerror = worker.onmessageerror = () => reject(new UserFacingError("设备模型测量程序运行失败，请刷新页面后重试。"));
      worker.postMessage(buffer, [buffer]);
    });
  } finally {
    signal.removeEventListener("abort", abort!);
    worker.terminate();
  }
}
