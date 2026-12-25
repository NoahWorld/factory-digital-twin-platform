import { lazy, useEffect, useMemo, useState, useSyncExternalStore, type ComponentProps, type CSSProperties } from "react";
import { request } from "../api";
import { problem, useResource } from "./Jobs";
import { deviceLabel, durationClock, pending, projectPath, runBody, runSummary, type Frame, type Run } from "./model";

const ModelPreview = lazy(() => import("./ModelPreview").then(m => ({ default: m.ModelPreview })));

type Match = { body: string; run?: Run | null; error?: string; submitted?: boolean };
const pollRun = ({ run }: { run: Run }) => pending(run);
const mismatch = "仿真记录与当前配置不一致，请重新查询。";

function checked(projectId: string, body: string, run: Run | null): Match {
  if (run && (run.projectId !== projectId || runBody(run) !== body)) return { body, error: mismatch };
  return { body, run };
}

// Each response belongs to one exact configuration. Edits invalidate the
// visible result immediately, even before the debounced lookup runs.
export function useTrial(projectId: string, body: string | undefined) {
  const path = projectPath(projectId) + "/runs";
  const [match, setMatch] = useState<Match>();
  const [revision, refresh] = useState(0);
  const [sending, setSending] = useState(false);
  const current = match?.body === body ? match : undefined;
  const observed = current?.run && pending(current.run) ? current.run.id : undefined;
  const detail = useResource(observed ? path + "/" + encodeURIComponent(observed) : undefined, pollRun);
  const latest = detail.data?.run;
  const response = latest && body ? checked(projectId, body, latest) : current;
  const wrongId = latest && latest.id !== observed;
  const run = wrongId ? undefined : response?.run ?? undefined;
  const summary = useMemo(() => runSummary(run), [run]);
  const error = wrongId ? mismatch : response?.error || detail.error;

  useEffect(() => {
    setMatch(undefined);
    if (!body) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const { run } = await request<{ run: Run | null }>(path + "/match", {
          method: "POST", body, signal: controller.signal, cache: "no-store",
        });
        if (!controller.signal.aborted) setMatch(checked(projectId, body, run));
      } catch (reason) {
        if (!controller.signal.aborted) setMatch({ body, error: problem(reason) });
      }
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [body, path, projectId, revision]);

  async function submit(live = false) {
    if (!body || !current || sending || error || (run && pending(run))) return;
    setSending(true);
    try {
      const { run } = await request<{ run: Run }>(path, {
        method: "POST", body: live ? JSON.stringify({ ...JSON.parse(body), live }) : body,
      });
      const created = checked(projectId, body, run);
      setMatch(previous => previous?.body === body ? { ...created, submitted: true } : previous);
      return created.run;
    } catch (reason) {
      // A failed request might have reached the server. Check before retrying.
      setMatch(previous => previous?.body === body ? { body, error: problem(reason) } : previous);
    } finally {
      setSending(false);
    }
  }

  return {
    run, summary, sending, error, submit, checking: !!body && !current, busy: !!run && pending(run),
    retry: () => observed ? detail.reload() : refresh(n => n + 1),
    autoPlay: !!observed || !!current?.submitted,
  };
}

type Trial = ReturnType<typeof useTrial>;

export function Forecast({ trial, frames, modified, valid, runnable }: {
  trial: Trial; frames: Frame[]; modified: boolean; valid: boolean; runnable: boolean;
}) {
  const { run, summary, sending, checking, busy, error } = trial;
  const [choice, setChoice] = useState("");
  const outputs = summary?.outputs ?? [];
  const outletId = (o: typeof outputs[number]) => JSON.stringify([o.frameId, o.objectId]);
  const outletName = (o: typeof outputs[number]) => {
    const frame = frames.find(f => f.id === o.frameId);
    const device = frame?.objects.find(n => n.id === o.objectId);
    return (frame?.path ?? o.frameId) + " / " + (device ? deviceLabel(device) : o.objectId);
  };
  const outlet = outputs.find(o => outletId(o) === choice) ?? outputs[0];
  const state = !runnable ? "无法计算" : !valid ? "请检查配置" : error ? "查询失败" :
    sending ? "提交中…" : checking ? "查询中…" : busy ? (run?.status === "queued" ? "等待计算" : "计算中…") :
    run?.status === "failed" ? "计算失败" : summary ? (!summary.complete ? "未完整运行" : "无出口计数") :
    modified ? "配置已修改，待计算" : "暂无产出";
  return <div className="spp-forecast" aria-live="polite">
    <small>预计产出</small>
    {outlet ? <div className="spp-output">
      <strong title={outletName(outlet) + " · " + outlet.count.toLocaleString("zh-CN")}>{outlet.count.toLocaleString("zh-CN")}</strong>
      {outputs.length > 1 && <select aria-label="产出统计出口" title={outletName(outlet)}
        value={outletId(outlet)} onChange={e => setChoice(e.target.value)}>
        {outputs.map(o => <option key={outletId(o)} value={outletId(o)}>{outletName(o)}</option>)}
      </select>}
    </div> : <span data-busy={checking || busy || sending}>{state}</span>}
  </div>;
}

// Subscribe only the viewport and timeline to the playback clock. A frame
// should not re-render the node list or recompute the draft configuration.
function createCursor() {
  let seconds = 0;
  const listeners = new Set<() => void>();
  return {
    read: () => seconds,
    subscribe(callback: () => void) {
      listeners.add(callback);
      return () => { listeners.delete(callback); };
    },
    seek(value: number) {
      seconds = value;
      listeners.forEach(listener => listener());
    },
  };
}

export function usePlayer(trial: Trial, hidden: boolean, liveTime?: number) {
  const id = trial.summary?.replay.length || trial.summary?.dynamics.length ? trial.run?.id : undefined;
  const duration = trial.run?.seconds ?? 0;
  const cursor = useMemo(createCursor, [id]);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  useEffect(() => {
    setPlaying(!!id && trial.autoPlay);
  }, [id, trial.autoPlay]);

  useEffect(() => {
    if (!id || !playing || hidden) return;
    let last = performance.now();
    let raf: number;
    function tick(now: number) {
      const delta = Math.max(0, Math.min(250, now - last));
      if (delta >= 1000 / 30) {
        last = now;
        cursor.seek(Math.min(duration, cursor.read() + delta * speed / 1000));
      }
      if (cursor.read() >= duration) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [id, cursor, duration, playing, speed, hidden]);

  return {
    enabled: !!id || liveTime !== undefined, liveTime, cursor, playing, speed, setSpeed,
    toggle() {
      if (cursor.read() >= duration) cursor.seek(0);
      setPlaying(v => !v);
    },
  };
}

export type Player = ReturnType<typeof usePlayer>;

export function PlaybackPreview({ player, ...props }: ComponentProps<typeof ModelPreview> & { player: Player }) {
  const t = useSyncExternalStore(player.cursor.subscribe, player.cursor.read);
  return <ModelPreview {...props} replayTime={player.liveTime ?? (player.enabled ? t : undefined)} />;
}

export function ReplayTrack({ player, duration }: { player: Player; duration: number }) {
  const position = useSyncExternalStore(player.cursor.subscribe, player.cursor.read);
  const t = player.liveTime ?? position;
  const clock = t < 1 ? "00:00:00" : durationClock(Math.floor(t));
  return <div className="spp-duration-track spp-replay-track" role="group" aria-label="仿真回放">
    <span>{clock}</span>
    <input aria-label={player.liveTime === undefined ? "回放进度" : "实时进度"} disabled={player.liveTime !== undefined} type="range" min={0} max={duration} step="any" value={t}
      aria-valuetext={clock} title={player.liveTime === undefined ? "拖动查看该时刻的场景" : "计算完成后可拖动回放"}
      onChange={e => player.cursor.seek(Number(e.target.value))}
      style={{ "--spp-duration-progress": t / duration } as CSSProperties} />
    <span className="spp-duration-end">结束 <strong>{durationClock(duration)}</strong></span>
  </div>;
}
