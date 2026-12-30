import { createUuid } from "../uuid.ts";
import { TreeRuntime, type TreeDoc } from "./runtime.ts";

export type BatchCounts = { 投入: number; 在制: number; 出货: number };
type BatchReview = { title: string; detail: string; tone: "success" | "warning" | "pending" };

export function bottlingTemplate(target = 60): TreeDoc {
  if (!Number.isSafeInteger(target) || target < 1) throw Error("批次目标必须为正整数");
  const wip = Math.min(target, 2);
  return {
    id: createUuid(),
    name: `水果灌装线 · ${target} 瓶批次复核`,
    variables: { 投入: target, 在制: wip, 出货: target - wip },
    nodes: [
      { id: "root", kind: "root", name: "读取批次计数", x: 0, y: 300, children: ["judge"] },
      { id: "judge", kind: "selector", name: "批次复核", x: 220, y: 300, children: ["progress", "complete", "review"] },

      // Overshoots and a full shipment with bottles still on the line must fall through to review.
      { id: "progress", kind: "sequence", name: "核对生产进度", x: 440, y: 132,
        children: ["inputLimit", "wipLimit", "remaining", "stage"] },
      { id: "inputLimit", kind: "condition", name: "投入未超量", x: 660, y: 0, children: [], key: "投入", op: "<=", value: target },
      { id: "wipLimit", kind: "condition", name: "在制未超量", x: 660, y: 88, children: [], key: "在制", op: "<=", value: target },
      { id: "remaining", kind: "condition", name: "出货尚未满批", x: 660, y: 176, children: [], key: "出货", op: "<", value: target },
      { id: "stage", kind: "selector", name: "查看生产阶段", x: 660, y: 264, children: ["pending", "shortfeed"] },
      { id: "pending", kind: "guard", name: "线上还有瓶子", x: 880, y: 220, children: ["hold"], key: "在制", op: ">", value: 0 },
      { id: "hold", kind: "log", name: "等余瓶出线", x: 1100, y: 220, children: [], message: "仍有在制，出线后再复核" },
      { id: "shortfeed", kind: "guard", name: "投料未满", x: 880, y: 308, children: ["feed"], key: "投入", op: "<", value: target },
      { id: "feed", kind: "log", name: "核查投料", x: 1100, y: 308, children: [], message: "尚未投满，请确认投料进度" },

      { id: "complete", kind: "sequence", name: "核对完工条件", x: 440, y: 484,
        children: ["input", "empty", "output", "done"] },
      { id: "input", kind: "condition", name: "本批投入量", x: 660, y: 352, children: [], key: "投入", op: "==", value: target },
      { id: "empty", kind: "condition", name: "在制已清零", x: 660, y: 440, children: [], key: "在制", op: "==", value: 0 },
      { id: "output", kind: "condition", name: "出货达到目标", x: 660, y: 528, children: [], key: "出货", op: "==", value: target },
      { id: "done", kind: "log", name: "本批数量达标", x: 660, y: 616, children: [], message: `已出货 ${target} 瓶，无在制` },
      { id: "review", kind: "log", name: "核查数量差异", x: 440, y: 616, children: [], message: "请核对投料、出货和剔除记录" },
    ],
  };
}

// The selector completes successfully even when it recommends investigating a discrepancy.
export function batchVerdict(tree: TreeDoc, run: TreeRuntime): BatchReview | undefined {
  if (run.status !== "success") return;
  const logs = new Set(tree.nodes.filter(n => n.kind === "log").map(n => n.id));
  for (let i = run.logs.length - 1; i >= 0; i--) {
    const entry = run.logs[i];
    if (entry.treeId !== tree.id || !logs.has(entry.nodeId)) continue;
    const tone = entry.nodeId === "done" ? "success" : entry.nodeId === "review" ? "warning" : "pending";
    return { title: entry.name, detail: entry.message, tone };
  }
}

export function reviewBatch(tree: TreeDoc, counts: BatchCounts): BatchReview {
  for (const value of [counts.投入, counts.在制, counts.出货]) {
    if (!Number.isSafeInteger(value) || value < 0) throw Error("批次计数必须为非负整数");
  }
  const run = new TreeRuntime(tree, [], counts);
  while (run.status === "running") run.step();
  const result = batchVerdict(tree, run);
  if (!result) throw Error("行为树未输出批次复核结果");
  return result;
}
