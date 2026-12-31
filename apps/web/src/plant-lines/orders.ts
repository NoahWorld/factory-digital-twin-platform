import type { Frame, Run } from "./model";

export const isAllocation = (c: Plan["changes"][number]) => /^SmtA([1-9]|1[0-9]|20)$/.test(c.key);

export function workshop(frames: Frame[]) {
  const root = frames.find(f=>f.path===".模型.SMT_Orders" && f.controller);
  if (!root) return;
  const lines = ["line1","line2"].flatMap(name=>{
    const frame = frames.find(f=>f.parentId===root.id && f.name===name);
    const drain = frame?.objects.find(o=>o.type==="Drain" && o.name==="下板机");
    return frame && drain ? [{name,frameId:frame.id,objectId:drain.id}] : [];
  });
  const mode=root.objects.find(o=>o.name==="执行模式" && o.type==="DataTable");
  if (lines.length===2) return {root,lines,mode:mode && {frameId:root.id,objectId:mode.id,key:"SmtTarget",value:1}};
}

export type ProductionChoice = false | true | "until";
export function executionPlan(plan:Plan, target:ProductionChoice, factory:ReturnType<typeof workshop>): Plan {
  return target && factory?.mode && plan.changes.some(isAllocation)
    ? {...plan,changes:[...plan.changes,{...factory.mode,value:target==="until"?2:1}]} : plan;
}

export function orderOutlets(order:Order) {
  const lines = new Map((order.changes??[]).filter(isAllocation).map(c=>[c.frameId,c]));
  return lines.size ? [...lines.values()] : [order.outlet];
}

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
type Latest = Pick<Run, "id" | "status" | "createdAt"> & { targetMode?: boolean; untilComplete?: boolean; completedAt?:number; stage?: string; message?: string; count?: number | null };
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
      !run.result.scopes.every(s => s.seconds === order.seconds || s.completedAt===s.seconds)) return;
  let total=0;
  for (const outlet of orderOutlets(order)) {
    const matches = run.result.scopes.flatMap(s => s.outputs.filter(o =>
      o.frameId === outlet.frameId && o.objectId === outlet.objectId));
    if (matches.length !== 1 || !Number.isSafeInteger(matches[0].count) || matches[0].count < 0) return;
    total+=matches[0].count;
  }
  if (Number.isSafeInteger(total)) return total;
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
