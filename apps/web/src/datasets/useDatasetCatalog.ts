import { useCallback, useEffect, useMemo, useState } from "react";
import { errorMessage } from "../api";
import type { CanvasDocument } from "../canvas/types";
import { listDatasets, type Dataset } from "./client";
import { usageByDataset } from "./projection";

export function useDatasetCatalog(projectId: string, canvas: CanvasDocument | null, needed: boolean) {
  const [items, setItems] = useState<Dataset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [generation, setGeneration] = useState(0);
  const draftUsage = useMemo(() => usageByDataset(canvas?.nodes ?? []), [canvas?.nodes]);
  const reload = useCallback(() => setRefresh(n => n + 1), []);
  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    listDatasets(projectId, controller.signal)
      .then(data => { if (!controller.signal.aborted) setItems(data); })
      .catch(reason => { if (!controller.signal.aborted) setError(errorMessage(reason)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [projectId, needed, refresh, canvas?.revision]);

  const invalidateSamples = () => setGeneration(n => n + 1);
  const change = (next: Dataset[]) => {
    setItems(next);
    invalidateSamples();
  };
  return { invalidateSamples, items, error, loading, reload, change, draftUsage, generation };
}
