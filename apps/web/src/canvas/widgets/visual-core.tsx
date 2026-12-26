import type { ReactNode } from "react";
import type { WidgetViewProps } from "./view-types";

export type Props = WidgetViewProps;
export type Rows = string[][];
export const ink = "var(--w-text)", muted = "var(--w-muted)", track = "var(--w-line)", bg = "var(--w-bg)";
export const primary = "var(--w-accent)", mint = "#37ceb0", coral = "#fa8267", gold = "#f2b84e";
const hues = [primary, mint, "#a392ff", gold, coral, "#29b9c1", "#e477b7", "#86c652"];
export const hue = (i: number) => hues[i % hues.length];
export const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export const mean = (values: number[]) => sum(values) / values.length;
export const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));
export const list = (rows: Rows, k = 0) => [...new Set(rows.map(r => r[k]))];
export const nums = (rows: Rows, k = 1) => rows.map(r => +r[k]);
export const polar = (cx: number, cy: number, r: number, t: number) => [cx + r * Math.cos(t), cy + r * Math.sin(t)];
export const tau = 2 * Math.PI;
export function fmt(n: number) {
  const abs = Math.abs(n);
  return abs >= 1e6 || abs > 0 && abs < .001 ? n.toExponential(2) : String(+n.toFixed(3));
}
export const percent = (p: number) => +(p * 100).toFixed(1) + "%";
export function cut(s: string, w: number, size = 11) {
  let len = 0;
  for (const [i, c] of Array.from(s).entries()) {
    len += size * (c === " " ? .34 : /^[ -~]$/.test(c) ? .61 : 1);
    if (len > w) return Array.from(s).slice(0, Math.max(0, i - 1)).join("") + "…";
  }
  return s;
}
export function Txt({ x, y, children, align = "middle", color = muted, max = Infinity, size = 11, strong = false }: {
  x: number; y: number; children: number | string; align?: "middle" | "start" | "end"; color?: string; max?: number; size?: number; strong?: boolean;
}) {
  const value = String(children), str = cut(value, max, size);
  return <text x={x} y={y} textAnchor={align} dominantBaseline="central" fontSize={size} fontWeight={strong ? 650 : 450} fill={color}>
    {value !== str && <title>{value}</title>}{str}</text>;
}
export function Svg({ width, height, children, summary }: Pick<Props, "width" | "height"> & { children: ReactNode; summary: string }) {
  return <svg className="visual-plot" width={width} height={height} role="img" aria-label={summary}>
    {children}
    <Txt x={width / 2} y={height - 10} max={width - 6} color={ink} size={width < 350 ? 11 : 12}>{summary}</Txt>
  </svg>;
}
export const empty = (message: string) => <div className="w-empty">{message}</div>;
export function scale(values: number[], start: number, end: number) {
  let lo = Math.min(...values), hi = Math.max(...values);
  if (lo === hi) { const d = Math.abs(lo) * .1 || 1; lo -= d; hi += d; }
  return Object.assign((v: number) => start + (end - start) * ((v - lo) / (hi - lo)), { lo, hi, start, end });
}
export type Scale = ReturnType<typeof scale>;
export function Axes({ x, y, labels, rightLabel, padding = 0 }: { x: Scale; padding?: number; y: Scale; labels?: string[]; rightLabel?: (p: number) => string }) {
  const slots = Math.max(1, Math.floor((x.end - x.start) / 58)), ticks = clamp(Math.floor((y.start - y.end) / 35), 1, 4);
  return <g>
    {seq(ticks + 1).map(i => {
      const t = i / ticks, v = y.lo + t * (y.hi - y.lo);
      return <g key={i}>
        <line x1={x.start - 2} x2={x.end} y1={y(v)} y2={y(v)} stroke={track} strokeDasharray={i ? "3 4" : undefined} />
        <Txt x={x.start - 6 - padding} y={y(v)} align="end" max={x.start - 7 - padding}>{fmt(v)}</Txt>
        {rightLabel && <Txt x={x.end + 6} y={y(v)} align="start" color={gold}>{rightLabel(t)}</Txt>}
      </g>;
    })}
    {labels ? labels.map((s, i) => i % Math.ceil(labels.length / slots) === 0 &&
      <Txt key={i} x={x(i)} y={y.start + 15} max={50}>{s}</Txt>) :
      seq(slots + 1).map(i => {
        const v = x.lo + i * (x.hi - x.lo) / slots;
        return <Txt key={i} x={x(v)} y={y.start + 15 + padding} max={52}>{fmt(v)}</Txt>;
      })}
  </g>;
}
export function bars(p: Props, values: number[], end = 16) {
  const x = scale([-.5, p.rows.length - .5], 53, p.width - end), y = scale(values, p.height - 49, 13);
  return { x, y, labels: p.rows.map(r => r[0]), bw: (x.end - x.start) / p.rows.length };
}
export function plane(p: Props, xs: number[], ys: number[], padding = 8) {
  const padX = Math.max(8, padding);
  return { x: scale(xs, 53 + padX, p.width - 23 - padX), y: scale(ys, p.height - 47 - padding, 11 + padding) };
}
export function sector(cx: number, cy: number, inner: number, outer: number, a: number, b: number) {
  const end = Math.min(a + tau - 1e-6, b), big = end - a > Math.PI ? 1 : 0;
  return "M" + polar(cx, cy, outer, a) + "A" + [outer, outer, 0, big, 1, ...polar(cx, cy, outer, end)] +
    (inner === 0 ? "L" + [cx, cy] : "L" + polar(cx, cy, inner, end) + "A" + [inner, inner, 0, big, 0, ...polar(cx, cy, inner, a)]) + "Z";
}
export function horizontal(p: Props, count = p.rows.length) {
  const pitch = (p.height - 27) / count;
  return { L: Math.round(Math.min(90, p.width * .24)), R: p.width - 15, pitch, Y: (i: number) => pitch * (i + .5) };
}
export function grouped(rows: Rows, key = 0) {
  const out = new Map<string, Rows>();
  for (const row of rows) {
    if (!out.has(row[key])) out.set(row[key], []);
    out.get(row[key])!.push(row);
  }
  return [...out];
}
export function groupTotals(rows: Rows) {
  return grouped(rows).map(([label, items]) => ({ label, value: sum(nums(items)) }));
}
