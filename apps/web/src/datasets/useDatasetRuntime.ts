import { useEffect, useMemo, useState } from "react";
import { errorMessage } from "../api";
import type { CanvasNode } from "../canvas/types";
import { queryDataset, type DatasetResult } from "./client";
import { datasetBinding, projectDataset, usageByDataset, type DatasetDisplay } from "./projection";

type SampleState = { sample: DatasetResult } | { error: string };
type Samples = { scope: string; byId: Map<string, SampleState> };

// A dataset has one polling loop regardless of the number of visible consumers.
// An editing session reads on bind/definition change; continuous refresh is preview-only.
export function useDatasetRuntime(nodes: CanvasNode[], projectId: string, mode: "preview" | "edit" | "disabled", generation = 0) {
  const ids = useMemo(() => [...usageByDataset(nodes).keys()].sort(), [nodes]);
  const scope = JSON.stringify([projectId, mode, generation, ids]);
  const [samples, setSamples] = useState<Samples>();
  useEffect(() => {
    setSamples(undefined);
    if (mode === "disabled" || ids.length === 0) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timers = new Map<string, number>();
    const update = (id: string, state: SampleState) => {
      if (signal.aborted) return;
      setSamples(previous => ({
        scope,
        byId: new Map(previous?.scope === scope ? previous.byId : undefined).set(id, state),
      }));
    };
    const poll = async (id: string, retry = 5) => {
      let delay = retry;
      let nextRetry = Math.min(60, retry * 2);
      try {
        const sample = await queryDataset(projectId, id, signal);
        delay = Math.max(1, sample.intervalSeconds);
        nextRetry = 5;
        update(id, { sample });
      } catch (error) {
        update(id, { error: errorMessage(error) });
      }
      if (!signal.aborted && mode === "preview") {
        timers.set(id, window.setTimeout(() => void poll(id, nextRetry), delay * 1000));
      }
    };
    // Defer the first read so a discarded mount (including Strict Mode) never polls.
    for (const id of ids) timers.set(id, window.setTimeout(() => void poll(id), 0));
    return () => {
      controller.abort();
      timers.forEach(handle => window.clearTimeout(handle));
    };
    // scope contains the sorted IDs. Moving or styling a node must not restart collection.
  }, [scope]);
  return useMemo(() => {
    const display = new Map<string, DatasetDisplay>();
    for (const node of nodes) {
      const binding = datasetBinding(node);
      if (!binding) continue;
      const state = samples?.scope === scope ? samples.byId.get(binding.id) : undefined;
      if (mode === "disabled") display.set(node.id, { message: "当前视图未连接项目数据集" });
      else if (!state) display.set(node.id, { message: "正在读取数据集…" });
      else if ("error" in state) display.set(node.id, { message: state.error });
      else {
        const projected = projectDataset(node, binding, state.sample);
        if (node.componentFunction) projected.sample = state.sample;
        display.set(node.id, projected);
      }
    }
    return display;
  }, [nodes, samples, scope, mode]);
}
