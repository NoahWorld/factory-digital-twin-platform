import type { MachineField, MachineResult } from "./spec";

export const field = (label: string, unit: string, initial: number, max: number, min = 0): MachineField =>
  ({ label, unit, min, max, initial });
export const count = (label: string, unit: string, initial: number, max: number, min = 0): MachineField =>
  ({ ...field(label, unit, initial, max, min), integer: true });
export const switches = (label: string, bits: readonly string[], initial: number): MachineField =>
  ({ ...count(label, "", initial, 2 ** bits.length - 1), bits });
export function fmt(n: number) {
  if (Math.abs(n) > 9999999) return n < 0 ? "<−9999999" : ">9999999";
  if (n !== 0 && Math.abs(n) < 0.005) return n < 0 ? ">−0.01" : "<0.01";
  return String(+n.toFixed(2));
}

type Metric = [string, number | string, string?];
function reading([label, n, unit]: Metric) {
  return { label, value: (typeof n === "number" ? fmt(n) : n) + (unit && n !== "—" ? " " + unit : "") };
}

export function report(status: string, tone: MachineResult["tone"], first: Metric, second: Metric, note: string): MachineResult {
  return { status, tone, metrics: [reading(first), reading(second)], note };
}
