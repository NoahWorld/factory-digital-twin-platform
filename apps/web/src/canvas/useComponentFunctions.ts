import { useEffect, useMemo, useState } from "react";
import { errorMessage, request } from "../api";
import { dataSourcePath } from "../data-sources";
import type { DatasetResult } from "../datasets/client";
import type { DatasetDisplay } from "../datasets/projection";
import type { CanvasNode } from "./types";
import type { IotRuntimeNode } from "./iot-runtime";
import { compileNodeFunction, type FunctionView } from "./component-function-runtime";

export type SourceSample = {
  data: unknown;
  sourceType: "rest_polling" | "websocket";
  intervalSeconds: number;
  collectedAt: string;
  sourceTimestamp: string | null;
};
export async function readFunctionSource(projectId: string, id: string, signal: AbortSignal): Promise<SourceSample> {
  const { sample } = await request<{sample: SourceSample}>(dataSourcePath(projectId, id) + "/component-sample", {
    method: "POST", signal,
  });
  return sample;
}

type Reading = { sample: SourceSample } | { error: string };
type Output = FunctionView & { error?: string };

export function pollFunctionSources(
  ids: string[], read: (id: string, signal: AbortSignal) => Promise<SourceSample>,
  publish: (id: string, reading: Reading) => void,
) {
  const controller = new AbortController();
  const timers = new Map<string, number>();
  const { signal } = controller;
  const poll = async (id: string, retry = 5) => {
    let delay = retry;
    let nextRetry = Math.min(60, retry * 2);
    try {
      const sample = await read(id, signal);
      if (signal.aborted) return;
      if (!sample || !Number.isFinite(Date.parse(sample.collectedAt)) ||
          !["websocket", "rest_polling"].includes(sample.sourceType) ||
          !Number.isFinite(sample.intervalSeconds) || sample.intervalSeconds <= 0 ||
          sample.data == null || typeof sample.data !== "object") throw new Error("数据源样本格式错误");
      publish(id, { sample });
      delay = Math.max(1, sample.intervalSeconds);
      nextRetry = 5;
    } catch (error) {
      if (signal.aborted) return;
      publish(id, { error: errorMessage(error) });
    }
    if (!signal.aborted) timers.set(id, window.setTimeout(() => void poll(id, nextRetry), delay * 1000));
  };
  // Discard a Strict Mode probe mount before any network request is made.
  for (const id of new Set(ids)) timers.set(id, window.setTimeout(() => void poll(id), 0));
  return () => {
    controller.abort();
    timers.forEach(handle => window.clearTimeout(handle));
  };
}

function datasetData(sample: DatasetResult) {
  const { rows, fields, totalRows, truncated } = sample;
  return {
    fields, totalRows, truncated,
    rows: rows.map(row => Object.fromEntries(fields.map((field, index) => [field.key, row[index]]))),
  };
}

function failure(node: CanvasNode, error: unknown): Output {
  const reason = error instanceof Error ? error.message : String(error);
  return { node, visible: true, error: "组件函数 · " + reason };
}

/** The init result is the baseline. A new sample never inherits a previous frame's alarm or visibility. */
export function createFunctionSession(node: CanvasNode) {
  const fn = node.componentFunction!;
  try {
    const run = compileNodeFunction(node, fn.code);
    const initial = run(null, { type: "init", source: null });
    let previous: unknown;
    let output: Output = initial;
    return (reading?: Reading, dataset?: DatasetDisplay, iot?: IotRuntimeNode): Output => {
      if (iot?.unavailable || dataset?.message) return { node, visible: true };
      if (reading && "error" in reading) return failure(node, reading.error);
      const direct = reading?.sample;
      const table = dataset?.sample;
      const point = iot?.sample;
      const sample = fn.sourceId ? direct : table ?? point;
      if (!sample) return initial;
      if (previous === sample) return output;
      previous = sample;
      try {
        // Keep authored initial styles while passing live bound fields through to the function.
        const live = dataset?.node ?? iot?.node;
        const props = { ...initial.node.props };
        if (live) {
          for (const [key, value] of Object.entries(live.props)) {
            if (value !== node.props[key] || (table && ["categories", "values", "columns", "rows"].includes(key))
                || (point && ["text", "value", "values"].includes(key))) props[key] = value;
          }
        }
        const base = { node: { ...initial.node, props }, visible: initial.visible };
        if (direct) {
          output = run(direct.data, { type: "data", source: direct.sourceType, sourceId: fn.sourceId,
            collectedAt: direct.collectedAt, sourceTimestamp: direct.sourceTimestamp }, base);
        } else if (table) {
          output = run(datasetData(table), { type: "data", source: "dataset",
            collectedAt: table.collectedAt, sourceTimestamp: table.sourceTimestamp }, base);
        } else if (point) {
          output = run(point, { type: "data", source: "iot", timestamp: point.timestamp }, base);
        }
      } catch (err) {
        output = failure(node, err);
      }
      return output;
    };
  } catch (err) {
    const problem = failure(node, err);
    return () => problem;
  }
}

export function useComponentFunctions(
  nodes: CanvasNode[], projectId: string, running: boolean, allowSources: boolean,
  datasets: Map<string, DatasetDisplay>, iot: Record<string, IotRuntimeNode>,
) {
  const sessions = useMemo(() => {
    const bound = running ? nodes.filter(node => node.componentFunction) : [];
    return bound.map(node => ({ node, run: createFunctionSession(node) }));
  }, [nodes, projectId, running]);
  const ids = [...new Set(sessions.flatMap(({ node }) => node.componentFunction?.sourceId ?? []))].sort();
  const scope = JSON.stringify([projectId, allowSources, ids]);
  const [state, setState] = useState<{ scope: string; byId: Map<string, Reading> }>();
  useEffect(() => {
    setState(undefined);
    if (!allowSources || !ids.length) return;
    return pollFunctionSources(ids, (id, signal) => readFunctionSource(projectId, id, signal), (id, reading) => setState(last => {
      if (last?.scope === scope && "sample" in reading && reading.sample.sourceType === "websocket") {
        const before = last.byId.get(id);
        // Java owns the upstream connection. Re-reading the last WS frame is not a new message.
        if (before && "sample" in before && before.sample.collectedAt === reading.sample.collectedAt) return last;
      }
      return { scope, byId: new Map(last?.scope === scope ? last.byId : undefined).set(id, reading) };
    }));
    // A new view, project or set of source IDs owns a separate sampling session.
  }, [scope]);
  const results = new Map<string, Output>();
  for (const { node, run } of sessions) {
    const id = node.componentFunction?.sourceId;
    const reading = id && !allowSources ? { error: "当前视图未连接项目数据源" }
      : id && state?.scope === scope ? state.byId.get(id) : undefined;
    results.set(node.id, run(reading, datasets.get(node.id), iot[node.id]));
  }
  return results;
}
