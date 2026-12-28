import { useEffect, useState } from "react";
import { ApiRequestError, errorMessage, request } from "../api";
import { queueDelay, type Job } from "./model";

const phase = { queued: "等待解析", processing: "解析中", ready: "已就绪", failed: "解析失败" };
const calculation = { queued: "等待计算", processing: "计算中", ready: "已完成", failed: "计算失败" };
const stages: Record<string, string> = { reading: "读取工程", converting: "生成三维模型", uploading: "保存结果" };
const date = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", hour12: false });

export const dateLabel = (job: Job) => date.format(new Date(job.createdAt));

export function problem(reason: unknown) {
  if (!(reason instanceof ApiRequestError)) return errorMessage(reason);
  const hint = reason.context.status === 413 ? "文件过大，请检查上传限制。" :
    reason.context.status === 404 && reason.context.path?.endsWith("/plant-projects")
      ? "未找到仿真项目接口，请检查后端版本。" :
    reason.context.status === 400 && /\/runs(?:\/match)?$/.test(reason.context.path ?? "") ? "提交参数无效，请核对所选产线、仿真时长和修改项。" :
    reason.context.status === 400 ? "请检查项目名称和 SPP 文件，确认它能在 Plant Simulation 中打开。" : errorMessage(reason);
  return hint + (reason.requestId ? "  请求编号 " + reason.requestId : "");
}

// Keep the last response through transient errors, never across a path or permission change.
export function useResource<T>(path: string | undefined, shouldPoll: (data: T) => boolean) {
  const [snapshot, setSnapshot] = useState<{ path: string; data?: T; error?: string }>();
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!path) return;
    const key = path;
    const controller = new AbortController();
    let timer: number | undefined;
    async function update() {
      try {
        const data = await request<T>(key, { signal: controller.signal, cache: "no-store" });
        if (controller.signal.aborted) return;
        setSnapshot({ path: key, data });
        if (shouldPoll(data)) timer = window.setTimeout(update, 2200);
      } catch (reason) {
        if (controller.signal.aborted) return;
        const invalid = reason instanceof ApiRequestError && [401, 403, 404].includes(reason.context.status ?? 0);
        setSnapshot(last => ({ path: key, error: problem(reason), data: invalid || last?.path !== key ? undefined : last?.data }));
      }
    }
    void update();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [path, shouldPoll, revision]);
  const current = snapshot?.path === path ? snapshot : undefined;
  return { data: current?.data, error: current?.error, reload: () => refresh(n => n + 1) };
}

export function QueueHint({ job }: { job: Job }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const delay = queueDelay(job, Date.now());
    setShow(delay === 0);
    if (!delay) return;
    const timer = window.setTimeout(() => setShow(true), delay);
    return () => window.clearTimeout(timer);
  }, [job.createdAt]);
  return show ? <p role="status" className="pl-warning">任务仍在排队。请确认 Windows 上的 SPP 解析服务已启动并连接到当前后端。若正在处理其他任务，请等待前序任务完成。</p> : null;
}

export function Status({ job, run = false }: { job: Job; run?: boolean }) {
  if (run && job.stage === "cancelled") return <span className="pl-status">已停止</span>;
  return <span className={"pl-status pl-" + job.status}>
    {run ? calculation[job.status] : job.status === "processing" ? stages[job.stage] ?? phase.processing : phase[job.status]}
  </span>;
}
