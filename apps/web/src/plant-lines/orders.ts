import type { Frame, Run } from "./model";

export type OrderSource = {
  kind: "schedule" | "dispatch" | "feed";
  path: string;
  frameId?: string;
  totalRows: number;
  truncated: boolean;
  rows: { reference: string; quantity: number; line?: string }[];
};

export type Plan = Pick<Run, "frameId" | "seconds" | "changes" | "version">;
export type Outlet = { frameId: string; objectId: string };
export type OrderInput = Plan & {
  number: string;
  quantity: number;
  planName: string;
  outlet: Outlet;
  dueAt?: string | null;
  note?: string | null;
};
type Latest = Pick<Run, "id" | "status" | "createdAt"> & { stage?: string; message?: string; count?: number | null };
export type Order = OrderInput & {
  id: string; projectId: string; revision: number; createdAt: string; updatedAt: string; latest?: Latest | null;
};

export const sourceKinds = { schedule: "排产计划", dispatch: "物流配货", feed: "上料计划" };
export function orderStatus(latest?: Latest | null, quantity = 1) {
  if (!latest) return { label: "待计算", tone: "neutral" };
  if (latest.status === "queued") return { label: "排队中", tone: "active" };
  if (latest.status === "processing") return { label: "计算中", tone: "active" };
  if (latest.stage === "cancelled") return { label: "已停止", tone: "neutral" };
  if (latest.status === "failed") return { label: "计算失败", tone: "danger" };
  const count = latest.count;
  if (count == null || !Number.isSafeInteger(count) || count < 0)
    return { label: "缺少出口数据", tone: "neutral" };
  const delta = count - quantity;
  return {
    count, delta, percent: Math.min(100, 100 * count / quantity),
    label: delta >= 0 ? "产能达标" : "产能不足", tone: delta >= 0 ? "success" : "warning",
  };
}

// Completion is assessed only at one explicitly selected drain over a full run.
// A controller may contain other drains for scrap, carriers or another line.
export function outputFor(order: Order, run?: Run) {
  if (!run || run.status !== "ready" || run.projectId !== order.projectId || run.version !== order.version ||
      run.frameId !== order.frameId || run.seconds !== order.seconds || !run.result?.scopes.length ||
      !run.result.scopes.every(s => s.seconds === order.seconds)) return;
  const matches = run.result.scopes.flatMap(s => s.outputs.filter(o =>
    o.frameId === order.outlet.frameId && o.objectId === order.outlet.objectId));
  if (matches.length === 1 && Number.isSafeInteger(matches[0].count) && matches[0].count >= 0)
    return matches[0].count;
}

export function findDevice(frames: Frame[], key: Outlet) {
  return frames.find(f => f.id === key.frameId)?.objects.find(o => o.id === key.objectId);
}

export function toDateInput(iso?: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16);
}

export function wholeNumber(input: string, max: number) {
  const number = Number(input);
  return /^\d+$/.test(input.trim()) && number >= 1 && number <= max ? number : undefined;
}

export function importedValues(source: OrderSource, index: number) {
  const row = source.rows[index];
  const name = row.reference + (row.line ? " · " + row.line : "");
  return {
    number: name.slice(0,64), quantity: String(row.quantity),
    note: [sourceKinds[source.kind], source.path, name].join(" / ").slice(0,500),
  };
}
