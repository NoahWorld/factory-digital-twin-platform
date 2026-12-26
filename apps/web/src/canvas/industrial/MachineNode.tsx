import { memo, useSyncExternalStore, type CSSProperties, type ComponentType } from "react";
import type { CanvasNode } from "../types";
import { createMachineProps, isMachineType, machines, parseMachineProps, type MachineType } from "../../../../../shared/industrial/registry";
import type { MachineProps, MachineResult } from "../../../../../shared/industrial/spec";
import type { MachineArtProps } from "./art-types";
import { solderArt } from "./SolderArt";
import { assemblyArt } from "./AssemblyArt";
import { transportArt } from "./TransportArt";
import { conveyingArt } from "./ConveyingArt";
import { fluidArt } from "./FluidArt";
import { actuationArt } from "./ActuationArt";
import { instrumentsArt } from "./InstrumentsArt";
import { electronicsArt } from "./ElectronicsArt";
import { operationsArt } from "./OperationsArt";
import { utilitiesArt } from "./UtilitiesArt";
import "./machine.css";

const drawings: Record<MachineType, ComponentType<MachineArtProps>> = {
  ...solderArt, ...assemblyArt, ...transportArt,
  ...conveyingArt, ...fluidArt, ...actuationArt, ...instrumentsArt,
  ...electronicsArt, ...operationsArt, ...utilitiesArt,
};

const reduced = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
function subscribe(callback: () => void) {
  reduced?.addEventListener("change", callback);
  return () => reduced?.removeEventListener("change", callback);
}
const prefersReduced = () => reduced?.matches ?? false;

function MachineDrawing({ type, values, result, motion, rotation = 0, stretch = false }: {
  type: MachineType; values: MachineProps["values"]; result: MachineResult; motion: boolean;
} & Pick<MachineProps, "rotation" | "stretch">) {
  const Art = drawings[type];
  const vertical = rotation === 90 || rotation === 270;
  return <svg className="machine-drawing" aria-hidden="true" fill="none"
    viewBox={vertical ? "0 0 112 160" : "0 0 160 112"} preserveAspectRatio={stretch ? "none" : "xMidYMid meet"}
    stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <g transform={vertical ? `translate(56 80) rotate(${rotation}) translate(-80 -56)` : `rotate(${rotation} 80 56)`}>
      <Art v={values} result={result} motion={motion} />
    </g>
  </svg>;
}

export const MachineThumbnail = memo(function MachineThumbnail({ type }: { type: MachineType }) {
  const { values } = createMachineProps(type);
  return <MachineDrawing type={type} values={values} result={machines[type].evaluate(values)} motion={false} />;
});

export function MachineNode({ node, live = false, still = false }: { node: CanvasNode; live?: boolean; still?: boolean }) {
  const reducedMotion = useSyncExternalStore(subscribe, prefersReduced, () => true);
  if (!isMachineType(node.type)) throw new Error("Unexpected machine type");
  const parsed = parseMachineProps(node.type, node.props);
  if (!parsed.ok) return <span role="alert">{parsed.message}</span>;
  const { title, accentColor, motion, values, display } = parsed.value;
  const spec = machines[node.type];
  const result = spec.evaluate(values);
  const field = spec.fields.value;
  const source = live ? "实时" : node.iotBinding ? "排版值" : "设定值";
  const reading = field.label + " " + values.value + " " + field.unit;
  const summary = [title, result.status, source, reading,
    ...result.metrics.map(m => m.label + " " + m.value), result.note].join(" · ");
  return <div className="machine-node" role="img" aria-label={summary} title={summary}
    data-display={display} data-tone={result.tone} style={{ "--machine-accent": accentColor } as CSSProperties}>
    {display !== "graphic" && <div className="machine-heading">
      <strong>{title}</strong><span>{result.status}</span>
    </div>}
    <div className="machine-main">
      <MachineDrawing type={node.type} values={values} result={result} motion={motion && !reducedMotion && !still}
        rotation={display === "graphic" ? parsed.value.rotation : 0}
        stretch={display === "graphic" && parsed.value.stretch} />
      {display === "panel" && <dl>{result.metrics.map(m => <div key={m.label}>
        <dt>{m.label}</dt><dd>{m.value}</dd>
      </div>)}</dl>}
    </div>
    {display === "panel" && <div className="machine-footer">
      <span>{result.note}</span>
      <small>{source} · {reading}</small>
    </div>}
  </div>;
}
