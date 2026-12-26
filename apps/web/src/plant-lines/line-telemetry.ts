import { useEffect, useState } from "react";

export const commands = { start: "启动", stop: "停止", speed: "调速", lock: "开门联锁", unlock: "解除联锁" };
export type Action = keyof typeof commands;
type Feedback = { running: boolean; speed: number; interlocked: boolean };
export type Receipt = Feedback & {
  id: string; action: Action; sentAt: number; executedAt: number | null; receivedAt: number | null;
  status: "executed" | "rejected" | "timeout"; reason?: string;
};
export type State = Feedback & { online: boolean; position: number; sampledAt: number; history: Receipt[] };
export type Video = { online: boolean; frames: number; width: number; height: number; source: string; sdk: string };

async function request(path: string, signal: AbortSignal, body?: string) {
  const response = await fetch("/__line/" + path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body }),
  });
  if (!response.ok) {
    const failure = response.headers.get("content-type")?.includes("application/json") && await response.json();
    throw Error(failure?.error || path + " HTTP " + response.status);
  }
  return response;
}

export async function send(action: Action, speed: number) {
  const id = crypto.randomUUID();
  const body = JSON.stringify({ id, action, ...(action === "speed" && { speed }) });
  const response = await request("commands", AbortSignal.timeout(5000), body);
  const receipt: Receipt = await response.json();
  if (receipt.id !== id || receipt.action !== action) throw Error("设备回执与指令不匹配");
  return receipt;
}

export function useFeed<T>(path: "state" | "status" | "frame.jpg", enabled: boolean) {
  const [sample, setSample] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    if (!enabled) { setSample({}); return; }
    const abort = new AbortController();
    let timer = 0;
    let image: string | undefined;
    let retries = 0;
    async function read() {
      try {
        const response = await request(path, abort.signal);
        const value = path === "frame.jpg" ? await response.blob() : await response.json();
        if (abort.signal.aborted) return;
        if (image) URL.revokeObjectURL(image);
        if (path === "frame.jpg") image = URL.createObjectURL(value);
        setSample({ data: image ?? value });
        retries = 0;
      } catch (e) {
        if (abort.signal.aborted) return;
        retries++;
        setSample({ error: String(e) + "，正在重连（" + retries + "）" });
      }
      timer = window.setTimeout(read, retries || path === "status" ? 1000 : 125);
    }
    void read();
    return () => {
      abort.abort();
      clearTimeout(timer);
      if (image) URL.revokeObjectURL(image);
    };
  }, [path, enabled]);
  return sample;
}
