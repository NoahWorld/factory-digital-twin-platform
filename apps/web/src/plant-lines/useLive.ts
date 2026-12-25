import { useEffect, useState } from "react";
import { apiUrl } from "../api";
import { pending, type Run, type Result } from "./model";

type Snapshot = { type: "snapshot"; runId: string; attempt: number; sequence: number; scope: Result["scopes"][number] };
type Feed = { id: string; status: "connecting" | "waiting" | "receiving" | "retry" | "finishing" | "closed"; latest?: Snapshot };

const statusMessages = {
  connecting: "正在连接 Plant 实时画面…",
  waiting: "已连接，等待 Plant 采样…",
  receiving: "实时仿真中",
  retry: "画面连接中断，正在重连。后台计算仍会继续。",
  finishing: "仿真任务已结束，正在读取结果…",
  closed: "实时画面不可用，仍可等待后台计算结果。",
};

// Only complete, authenticated snapshots enter the viewer. Received values
// are transient and must never become a cached forecast or an archived run.
export function useLive(run?: Run) {
  const id = run?.live && pending(run) ? run.id : undefined;
  const projectId = run?.projectId;
  const end = run?.seconds;
  const [feed, setFeed] = useState<Feed>();
  const [frozen, freeze] = useState<Snapshot>();

  useEffect(() => {
    freeze(undefined);
    setFeed(undefined);
    if (!id || !projectId || !end) return;
    const url = new URL(apiUrl("/api/v1/plant-live"), location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.search = new URLSearchParams({ projectId, runId: id }).toString();
    let socket: WebSocket | undefined;
    let timer: number | undefined;
    let stopped = false, retries = 0;
    let latest: Snapshot | undefined;
    const update = (status: Feed["status"]) => {
      if (!stopped) setFeed({ id, latest, status });
    };

    const connect = () => {
      if (stopped) return;
      let conn: WebSocket;
      try { conn = new WebSocket(url); }
      catch { update("closed"); return; }
      socket = conn;
      conn.onopen = () => update("waiting");
      conn.onmessage = event => {
        if (stopped || conn !== socket || typeof event.data !== "string") return;
        let data: Snapshot;
        try { data = JSON.parse(event.data); } catch { return; }
        if (data?.type !== "snapshot" || data.runId !== id || !Number.isSafeInteger(data.sequence) ||
          data.sequence < 1 || !Number.isSafeInteger(data.attempt) || data.attempt < 1 || !data.scope ||
          !Number.isFinite(data.scope.seconds) || data.scope.seconds < 0 || data.scope.seconds > end) return;
        if (latest && (latest.attempt > data.attempt ||
          (latest.attempt === data.attempt && latest.sequence >= data.sequence))) return;
        if (latest && latest.attempt !== data.attempt) freeze(undefined);
        retries = 0;
        latest = data;
        update("receiving");
      };
      conn.onclose = event => {
        if (stopped) return;
        if (event.code === 1008 || event.code === 1000) {
          if (event.code === 1008) { latest = undefined; freeze(undefined); }
          update(event.code === 1000 ? "finishing" : "closed");
          return;
        }
        update("retry");
        timer = window.setTimeout(connect, Math.min(8000, 500 * 2 ** retries++));
      };
    };
    connect();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      socket?.close();
    };
  }, [id, projectId, end]);

  const current = feed?.id === id ? feed : undefined;
  const paused = !!id && frozen?.runId === id;
  return {
    enabled: !!id, paused,
    scope: (paused ? frozen : current?.latest)?.scope,
    message: statusMessages[current?.status ?? "connecting"],
    toggle: () => freeze(paused ? undefined : current?.latest),
  };
}
