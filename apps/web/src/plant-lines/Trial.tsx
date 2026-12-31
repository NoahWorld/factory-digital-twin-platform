import { useNotifications } from "../components/NotificationProvider";
import type { useLive } from "./useLive";
import { Select } from "../components/Select";
import { lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties } from "react";
import { outletTotal, valueAt } from "./dynamics";
import { request } from "../api";
import { problem, useResource } from "./Jobs";
import { deviceLabel, durationClock, pending, programEnd, projectPath, runBody, runSummary, type Frame, type Output, type Run } from "./model";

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
export function useTrial(projectId: string, body: string | undefined, skipHistory = false) {
  const path = projectPath(projectId) + "/runs";
  // Keep only temporary references in this mounted project, never in browser storage.
  const drafts = useRef(new Map<string, string>());
  const [match, setMatch] = useState<Match>();
  const [revision, refresh] = useState(0);
  const [sending, setSending] = useState(false);
  const current = match?.body === body ? match : undefined;
  const observed = current?.run && pending(current.run) ? current.run.id : undefined;
  const detail = useResource(observed ? path + "/" + encodeURIComponent(observed) : undefined, pollRun);
  const latest = detail.data?.run;
  const response = latest && body ? checked(projectId, body, latest) : current;
  const wrongId = latest && latest.id !== observed;
  const currentRun = wrongId ? undefined : response?.run ?? undefined;
  const [command, setCommand] = useState<Run>();
  const [controlling, setControlling] = useState(false);
  const notify = useNotifications();
  const run = currentRun && pending(currentRun) && command?.id === currentRun.id &&
    (command.clockRevision ?? 0) > (currentRun.clockRevision ?? 0) ? command : currentRun;

  async function control(speed: number, paused: boolean) {
    if (!run?.live || !pending(run) || controlling) return;
    const revision = run.clockRevision ?? 0;
    setControlling(true);
    setCommand({ ...run, speed, paused, clockRevision: revision + 1 });
    try {
      const { run: updated } = await request<{run:Run}>(path + "/" + encodeURIComponent(run.id) + "/clock", {
        method: "POST", body: JSON.stringify({ speed, paused, revision }),
      });
      if (updated.id !== run.id || updated.clockRevision !== revision + 1) throw new Error(mismatch);
      setCommand(updated);
      return updated;
    } catch {
      setCommand(undefined);
      notify.error("实时控制未确认，正在重新查询 Plant 状态。");
    } finally {
      setControlling(false);
      detail.reload();
    }
  }
  useEffect(() => {
    if (!body || !run) return;
    if (pending(run) || run.saved === false) drafts.current.set(body, run.id);
    else drafts.current.delete(body);
  }, [run, body]);
  const summary = useMemo(() => runSummary(run), [run]);
  const error = wrongId ? mismatch : response?.error || detail.error;

  useEffect(() => {
    setMatch(undefined);
    if (!body) return;
    if (skipHistory) { setMatch({body}); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const draftId = drafts.current.get(body);
        if (draftId) {
          const { run } = await request<{ run: Run }>(path + "/" + encodeURIComponent(draftId), {
            signal: controller.signal, cache: "no-store",
          });
          if (run.id !== draftId) throw new Error(mismatch);
          if (!controller.signal.aborted) setMatch(checked(projectId, body, run));
          return;
        }
        const { run } = await request<{ run: Run | null }>(path + "/match", {
          method: "POST", body, signal: controller.signal, cache: "no-store",
        });
        if (!controller.signal.aborted) setMatch(checked(projectId, body, run));
      } catch (reason) {
        if (!controller.signal.aborted) { drafts.current.delete(body); setMatch({ body, error: problem(reason) }); }
      }
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [body, path, projectId, revision, skipHistory]);

  async function submit(live = false, speed = 1) {
    if (!body || !current || sending || error || (run && pending(run))) return;
    setSending(true);
    try {
      const { run } = await request<{ run: Run }>(path, {
        method: "POST", body: live ? JSON.stringify({ ...JSON.parse(body), live, speed }) : body,
      });
      const created = checked(projectId, body, run);
      if (created.run) drafts.current.set(body, created.run.id);
      setMatch(previous => previous?.body === body ? { ...created, submitted: true } : previous);
      return created.run;
    } catch (reason) {
      // A failed request might have reached the server. Check before retrying.
      setMatch(previous => previous?.body === body ? { body, error: problem(reason) } : previous);
    } finally {
      setSending(false);
    }
  }

  async function cancel(target: Run) {
    if (!target.live || !pending(target) || target.projectId !== projectId) throw new Error(mismatch);
    const { run: final } = await request<{run:Run}>(path + "/" + encodeURIComponent(target.id) + "/cancel", {
      method: "POST", body: "{}",
    });
    if (final.id !== target.id || final.projectId !== projectId || final.version !== target.version ||
      pending(final) || runBody(final) !== runBody(target)) throw new Error(mismatch);
    setMatch(previous => previous?.run?.id === target.id ? { ...previous, run: final } : previous);
    return final;
  }

  return {
    run, summary, sending, error, submit, cancel, control, controlling, checking: !!body && !current, busy: !!run && pending(run),
    removed(id: string) {
      for (const [key, draft] of drafts.current) if (draft === id) drafts.current.delete(key);
      if (run?.id === id) {
        setMatch(undefined);
        refresh(n => n + 1);
      }
    },
    saved(target: Run) {
      const key = runBody(target);
      if (drafts.current.get(key) === target.id) drafts.current.delete(key);
    },
    retry: () => observed ? detail.reload() : refresh(n => n + 1),
    autoPlay: !!observed || !!current?.submitted,
  };
}

type Trial = ReturnType<typeof useTrial>;

export function Forecast({ trial, frames, modified, valid, runnable, player }: {
  player: Player;
  trial: Trial; frames: Frame[]; modified: boolean; valid: boolean; runnable: boolean;
}) {
  const { run, summary, sending, checking, busy, error } = trial;
  const { scope, cursor } = player;
  // The outlet totals in a packet describe its end, not the frame being shown.
  const second = useSyncExternalStore(cursor.subscribe, () => scope ? Math.floor(cursor.read()) : 0);
  const liveOutputs = useMemo(() => {
    if (!scope) return;
    const series = new Map(scope.dynamics?.channels.filter(c => c.kind === "count")
      .map(c => [JSON.stringify([c.frameId, c.objectId]), c]));
    return scope.outputs.flatMap(output => {
      const channel = series.get(JSON.stringify([output.frameId, output.objectId]));
      const count = channel && valueAt(channel, second);
      return typeof count === "number" ? [{ ...output, count }] : second >= scope.seconds ? [output] : [];
    });
  }, [scope, second]);
  const end = programEnd(run);
  const outputs = liveOutputs ?? end?.outputs ?? summary?.outputs ?? [];
  const state = !runnable ? "无法计算" : !valid ? "请检查配置" : error ? "查询失败" :
    sending ? "提交中…" : checking ? "查询中…" : busy ? (run?.status === "queued" ? "等待计算" : "计算中…") :
    run?.stage === "cancelled" ? "已停止" : run?.status === "failed" ? "计算失败" : summary ? (!summary.complete ? "未完整运行" : "无出口计数") :
    modified ? "已修改，待计算" : "待计算";
  return <div className="spp-forecast" aria-live="polite">
    <small>{liveOutputs ? "实时出口计数" : end ? "停止时出口计数" : outputs.length > 1 ? "全程出口计数" : "预计产出"}</small>
    {outputs.length ? <OutletReading frames={frames} outputs={outputs} />
      : <span data-busy={checking || busy || sending}>{state}</span>}
  </div>;
}

export function OutletReading({frames,outputs}:{frames:Frame[];outputs:Output[]}) {
  const [choice, setChoice] = useState("");
  const outletId = (o: typeof outputs[number]) => JSON.stringify([o.frameId, o.objectId]);
  const outletName = (o: typeof outputs[number]) => {
    const frame = frames.find(f => f.id === o.frameId);
    const device = frame?.objects.find(n => n.id === o.objectId);
    const name = device ? deviceLabel(device) : o.objectId;
    return frames.length === 1 ? name : (frame?.name ?? o.frameId) + " / " + name;
  };
  const outlet = outputs.length === 1 ? outputs[0] : outputs.find(o => outletId(o) === choice);
  if (!outputs.length) return null;
  const good=outputs.filter(o=>frames.some(f=>f.id===o.frameId && /^\.模型\.SMT_Orders\.line[12]$/.test(f.path)
    && f.objects.some(n=>n.id===o.objectId && n.name==="下板机")));
  const separate=good.length>0 && good.length<outputs.length;
  const label = outlet ? outletName(outlet) : separate ? "良品合计" : "出口合计";
  const value = (outlet?.count ?? outletTotal(separate?good:outputs)).toLocaleString("zh-CN");
  const note = separate ? "仅统计下板机，不含不良品出口" : outputs.length + " 个出口的计数之和，未按工件去重";
  return <div className="spp-output">
    <strong title={label + " · " + value + (!outlet ? " · " + note : "")}>{value}</strong>
    {outputs.length > 1 && <Select aria-label="产出统计出口" title={outlet ? label : note}
      value={outlet ? outletId(outlet) : ""} onValueChange={setChoice}>
      <option value="">{separate?"良品合计":"出口合计 ("+outputs.length+")"}</option>
      {outputs.map(o => <option key={outletId(o)} value={outletId(o)}>{outletName(o)}</option>)}
    </Select>}
  </div>;
}

// Subscribe only the viewport and timeline to the playback clock. A frame
// should not re-render the node list or recompute the draft configuration.
function createCursor(start = 0) {
  let seconds = start;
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

export function usePlayer(trial: Trial, hidden: boolean, editable: boolean, latest?: ReturnType<typeof useLive>["latest"],
  segment?: { key: string; start: number; end: number; autoPlay?: boolean }) {
  const available = trial.summary?.replay.length || trial.summary?.dynamics.length ? trial.run?.id : undefined;
  const active = !segment && trial.run?.live && pending(trial.run) ? trial.run : undefined;
  const live = !!active;
  const id = segment?.key ?? active?.id ?? available;
  const start = segment?.start ?? 0;
  const duration = segment?.end ?? (trial.run?.result?.scopes[0]?.completedAt ? trial.run.result.scopes[0].seconds : trial.run?.seconds) ?? 0;
  const autoPlay = segment ? !!segment.autoPlay : trial.autoPlay && !trial.run?.live;
  const cursor = useMemo(() => createCursor(start), [id, start, duration]);
  const stream = latest && JSON.stringify([latest.attempt, latest.scope.frameId]);
  const scope = latest?.scope;
  const [replaying, setPlaying] = useState(false);
  const [localSpeed, rememberSpeed] = useState(4);
  const speed = active?.speed ?? localSpeed;
  const playing = active ? !active.paused : replaying;
  useEffect(() => { if (active?.speed) rememberSpeed(active.speed); }, [active?.speed]);
  useLayoutEffect(() => {
    if (stream) cursor.seek(0);
  }, [stream, cursor]);
  useLayoutEffect(() => {
    setPlaying(!!id && duration > start && autoPlay);
    if (!segment && trial.run?.live && trial.run.status === "ready") cursor.seek(duration);
  }, [id, start, duration, autoPlay, cursor, trial.run?.status, trial.run?.live, !!segment]);

  // Incoming samples can arrive faster than a tick. Never restart the clock per message.
  const limit = useRef(duration);
  useLayoutEffect(() => {
    limit.current = live ? scope?.seconds ?? 0 : duration;
    // Interpolate only confirmed time. Catch up after lost packets or a background tab.
    if (live && scope) {
      const floor = scope.seconds - (playing ? speed * 0.45 : 0);
      if (cursor.read() < floor) cursor.seek(floor);
    }
  }, [scope, live, duration, cursor, playing, speed, hidden]);
  useEffect(() => {
    if (!id || !playing || hidden) return;
    let last = performance.now();
    // At low speeds each display frame can show a distinct transfer pose.
    // Keep the 30 Hz budget for accelerated scans of long runs.
    const interval = speed <= 2 ? 0 : 1000 / 30;
    let next = last + interval;
    let raf: number;
    function tick(now: number) {
      if (now > last && (!interval || now + 0.5 >= next)) {
        const elapsed = Math.min(250, now - last);
        last = now;
        if (interval) next += interval * Math.max(1, Math.floor((now + 0.5 - next) / interval) + 1);
        if (cursor.read() < limit.current) cursor.seek(Math.min(limit.current, cursor.read() + elapsed * speed / 1000));
      }
      if (!live && cursor.read() >= duration) setPlaying(false);
      else raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [id, cursor, duration, live, playing, speed, hidden]);

  return {
    enabled: !!id, live, scope, cursor, playing, speed, start,
    setSpeed(value: number) {
      if (!active) rememberSpeed(value);
      else if (editable) void trial.control(value, !!active.paused);
    },
    seek(value: number) {
      setPlaying(false);
      cursor.seek(Math.max(start, Math.min(duration, value)));
    },
    toggle() {
      if (active) {
        if (editable) void trial.control(speed, playing);
        return;
      }
      if (cursor.read() >= duration) cursor.seek(start);
      setPlaying(v => !v);
    },
  };
}

export type Player = ReturnType<typeof usePlayer>;

export function PlaybackPreview({ player, ...props }: ComponentProps<typeof ModelPreview> & { player: Player }) {
  const t = useSyncExternalStore(player.cursor.subscribe, player.cursor.read);
  return <ModelPreview {...props} replayTime={player.enabled ? t : undefined} liveEnd={player.scope?.seconds} />;
}

export function ReplayTrack({ player, duration }: { player: Player; duration: number }) {
  const position = useSyncExternalStore(player.cursor.subscribe, player.cursor.read);
  const t = position;
  const label = (seconds: number) => (seconds < 1 ? "00:00:00" : durationClock(Math.floor(seconds))) +
    (duration % 1 || player.start % 1 ? "." + String(Math.floor(seconds * 1000) % 1000).padStart(3,"0") : "");
  const clock = label(t);
  return <div className="spp-duration-track spp-replay-track" role="group" aria-label="仿真回放">
    <span>{clock}</span>
    <input aria-label={!player.live ? "回放进度" : "实时进度"} disabled={player.live} type="range" min={player.start} max={duration} step="any" value={t}
      aria-valuetext={clock} title={!player.live ? "拖动查看该时刻的场景" : "计算完成后可拖动回放"}
      onChange={e => player.seek(Number(e.target.value))}
      style={{ "--spp-duration-progress": (t - player.start) / (duration - player.start || 1) } as CSSProperties} />
    <span className="spp-duration-end">结束 <strong>{label(duration)}</strong></span>
  </div>;
}
