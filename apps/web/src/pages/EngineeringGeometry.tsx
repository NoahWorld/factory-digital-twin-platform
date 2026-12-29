import { memo, useEffect, useRef, useState } from "react";
import { Select } from "../components/Select";
import { errorMessage, reportError } from "../errors";
import { engineeringBounds, type EngineeringGeometryResult, type EngineeringPart } from "./engineering-geometry";
import { engineeringSize } from "./engineering-import";
import { analyzeGeometryInWorker } from "./engineering-strip";
import "./engineering-geometry.css";

type Props = { blob: Blob; onAnalyzed?: (result: EngineeringGeometryResult) => void };
type Analysis = { blob: Blob } & ({ result: EngineeringGeometryResult } | { error: string });

export function EngineeringGeometry({ blob, onAnalyzed }: Props) {
  const [analysis, setAnalysis] = useState<Analysis>();
  const notify = useRef(onAnalyzed);
  useEffect(() => { notify.current = onAnalyzed; }, [onAnalyzed]);
  useEffect(() => {
    const controller = new AbortController();
    analyzeGeometryInWorker(blob, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setAnalysis({ blob, result });
      notify.current?.(result);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      reportError(reason, { operation: "preview-engineering-geometry" });
      setAnalysis({ blob, error: errorMessage(reason) });
    });
    return () => controller.abort();
  }, [blob]);
  if (analysis?.blob !== blob) return <p role="status">正在本机计算模型轮廓…</p>;
  if ("error" in analysis) return <div className="engineering-import-error" role="alert">{analysis.error}</div>;
  return <GeometryViews result={analysis.result} />;
}

const views = { plan: "平面示意", iso: "等轴测示意" } as const;

const GeometryViews = memo(function GeometryViews({ result }: { result: EngineeringGeometryResult }) {
  const { parts, bounds, format } = result;
  const [group, setGroup] = useState("");
  const [node, setNode] = useState("");
  const groups = [...new Set(parts.map(part => part.group))];
  const groupLabel = format === "dxf" ? "图层" : "构件类型";
  const filtered = group ? parts.filter(part => part.group === group) : parts;
  const focused = (part: EngineeringPart) => node ? String(part.nodeIndex) === node : part.group === group;
  const active = group || node ? parts.filter(focused) : [];
  const ordered = active.length ? [...parts.filter(part => !focused(part)), ...active] : parts;
  const size = engineeringSize(active.length ? engineeringBounds(active) : bounds);
  function pick(part: EngineeringPart) {
    setGroup(part.group);
    setNode(String(part.nodeIndex));
  }

  return <section className="engineering-geometry" aria-label="工程轮廓联动预览">
    <div className="engineering-geometry-tools">
      <Select aria-label={`高亮${groupLabel}`} value={group} onValueChange={value => { setGroup(value); setNode(""); }}>
        <option value="">全部{groupLabel}</option>
        {groups.map(name => <option key={name} value={name}>{name}</option>)}
      </Select>
      <Select aria-label="高亮构件" value={node} onValueChange={setNode}>
        <option value="">全部构件（{filtered.length}）</option>
        {filtered.map(part => <option key={part.nodeIndex} value={part.nodeIndex}>#{part.nodeIndex} · {part.label}</option>)}
      </Select>
    </div>
    <div className="engineering-geometry-views">
      {(["plan", "iso"] as const).map(view => <figure key={view}>
        <figcaption>{views[view]}</figcaption>
        <svg role="img" aria-label={views[view]} viewBox="0 0 520 300" fill="none">
          {ordered.map(part => <path key={part.nodeIndex}
            className={focused(part) ? "is-active" : group || node ? "is-muted" : undefined}
            d={part[view]} vectorEffect="non-scaling-stroke" onClick={() => pick(part)}>
            <title>{part.group} · #{part.nodeIndex} · {part.label}</title>
          </path>)}
        </svg>
      </figure>)}
    </div>
    <div className="engineering-geometry-size" aria-live="polite">
      {active.length ? `选中 ${active.length} 个构件` : "整体"}包围盒（X × Z × 高） {size}
    </div>
  </section>;
});
