import type { ReactNode } from "react";
import { Svg, Txt, bg, empty, fmt, hue, ink, percent, polar, sector, sum, tau, track, type Rows, type Props } from "./visual-core";

type Branch = { label: string; name: string; total: number; children: Branch[]; index: number };
export function tree(rows: Rows) {
  const branch = (label: string, name: string, index: number): Branch => ({ label, name, total: 0, children: [], index });
  const root = branch("", "", 0);
  let depth = 0;
  for (const [path, weight] of rows) {
    if (!+weight) continue;
    const parts = path.split("/");
    depth = Math.max(depth, parts.length);
    let node = root;
    node.total += +weight;
    for (const [i, label] of parts.entries()) {
      let child: Branch | undefined = node.children.find(c => c.label === label);
      if (!child) {
        child = branch(label, parts.slice(0, i + 1).join("/"), node === root ? node.children.length : node.index);
        node.children.push(child);
      }
      child.total += +weight; node = child;
    }
  }
  return { root, depth };
}

function Sun(p: Props) {
  const { root, depth } = tree(p.rows);
  if (!root.total) return empty("没有正权重的层级");
  const r = Math.min(p.width, p.height - 29) / 2, step = r * .73 / depth, cx = p.width / 2, cy = r + 1;
  const draw = (parent: Branch, level: number, angle: number): ReactNode => {
    let start = angle;
    return parent.children.map(child => {
      const a = start, span = tau * child.total / root.total;
      start += span;
      const inner = r * .25 + step * level, outer = inner + step, mid = (inner + outer) / 2;
      const [x, y] = polar(cx, cy, mid, a + span / 2);
      return <g key={child.name}>
        <title>{child.name + " · " + fmt(child.total) + " · " + percent(child.total / root.total)}</title>
        <path d={sector(cx, cy, inner, outer, a, start)} fill={hue(child.index)} fillOpacity={.86 - .095 * level} stroke={bg} />
        {step > 19 && span * mid > 32 && <Txt x={x} y={y} color="#06172b" strong max={Math.min(step * 1.7, span * mid * .8)}>{child.label}</Txt>}
        {draw(child, level + 1, a)}
      </g>;
    });
  };
  return <Svg {...p} summary={root.children.map(c => c.label + " " + percent(c.total / root.total)).join("   ")}>
    {draw(root, 0, -tau / 4)}
    <Txt x={cx} y={cy} color={ink} strong max={r * .43}>{fmt(root.total)}</Txt>
  </Svg>;
}
type Rect = { x: number; y: number; w: number; h: number };
export function partition(children: Branch[], total: number, box: Rect): { node: Branch; box: Rect }[] {
  if (!children.length) return [];
  const { x, y, w, h } = box;
  const sorted = children.slice().sort((a, b) => b.total - a.total);
  // Unallocated area represents rows ending at the parent path itself.
  const used = sum(children.map(c => c.total)) / total;
  if (used < 1 - 1e-10) {
    return partition(children, sum(children.map(c => c.total)), w > h ? { x, y, w: w * used, h } : { x, y, w, h: h * used });
  }
  if (sorted.length === 1) return [{ node: sorted[0], box: w > h ? { x, y, w: w * used, h } : { x, y, w, h: h * used } }];
  let split = 1, amount = sorted[0].total;
  while (split < sorted.length - 1 && amount < total / 2) amount += sorted[split++].total;
  const a = amount / total;
  return [...partition(sorted.slice(0, split), amount, w > h ? { x, y, w: w * a, h } : { x, y, w, h: h * a }),
  ...partition(sorted.slice(split), sum(sorted.slice(split).map(d => d.total)), w > h ? { x: x + w * a, y, w: w * (1 - a), h } : { x, y: y + h * a, w, h: h * (1 - a) })];
}
function TreePlot(p: Props) {
  const { root } = tree(p.rows);
  if (!root.total) return empty("没有正权重的层级");
  const draw = (parent: Branch, box: Rect): ReactNode =>
    partition(parent.children, parent.total, box).map(({ node, box: { x, y, w, h } }, i) => {
      const sub = !!node.children.length, pad = Math.min(2, w / 3, h / 3), header = sub && h > 42 && w > 42 ? 19 : 0;
      return <g key={node.name}><title>{node.name + " · " + fmt(node.total) + " · " + percent(node.total / root.total)}</title>
        <rect x={x} y={y} width={w} height={h} fill={hue(node.index)} fillOpacity={sub ? .16 : .48 + i % 4 * .12} stroke={bg} />
        {w > 25 && h > 16 && (!sub || header > 0) &&
          <Txt x={sub ? x + 5 : x + w / 2} y={sub ? y + 9 : y + h / 2 - (h > 41 ? 8 : 0)} color={sub ? ink : "#06172b"} strong max={w - 8} align={sub ? "start" : "middle"}>{node.label}</Txt>}
        {!sub && w > 32 && h > 41 && <Txt x={x + w / 2} y={y + h / 2 + 9} color="#06172b" max={w - 6}>{fmt(node.total)}</Txt>}
        {sub && draw(node, { x: x + pad, y: y + pad + header, w: w - 2 * pad, h: h - 2 * pad - header })}
      </g>;
    });
  return <Svg {...p} summary={"合计 " + fmt(root.total) + "   ·   " + root.children.map(n => n.label + " " + fmt(n.total)).join("   ")}>
    {draw(root, { x: 1, y: 1, w: p.width - 2, h: p.height - 29 })}
  </Svg>;
}

type Link = { a: string; b: string; amount: number };
export function links(rows: Rows, directed: boolean) {
  const links = new Map<string, Link>();
  for (const [s, t, q] of rows) {
    const [a, b] = !directed && s > t ? [t, s] : [s, t], key = JSON.stringify([a, b]);
    const entry = links.get(key) ?? { a, b, amount: 0 };
    entry.amount += +q;
    links.set(key, entry);
  }
  return [...links.values()].filter(l => l.amount);
}

function Sankey(p: Props) {
  const edges = links(p.rows, true);
  if (!edges.length) return empty("暂无正流量");
  const total = sum(edges.map(e => e.amount)), h = p.height - 30;
  const side = (key: "a" | "b") => [...new Set(edges.map(e => e[key]))].map((label, i) => ({
    label, i, amount: sum(edges.filter(e => e[key] === label).map(e => e.amount)), next: 0, y: 0,
  }));
  const left = side("a"), right = side("b"), k = Math.max(left.length, right.length), gap = Math.min(h * .3 / k, 15);
  const unit = (h - (k - 1) * gap) / total;
  for (const nodes of [left, right]) {
    let y = 1 + (k - nodes.length) * gap / 2;
    for (const n of nodes) { n.next = n.y = y; y += n.amount * unit + gap; }
  }
  const x1 = Math.min(p.width * .23, 90), x2 = p.width - x1, mid = p.width / 2;
  return <Svg {...p} summary={"总流量 " + fmt(total) + "  ·  " + left.length + " 个来源，" + right.length + " 个去向"}>
    {edges.map(({ a, b, amount }, i) => {
      const source = left.find(n => n.label === a)!, target = right.find(n => n.label === b)!, d = amount * unit;
      const y = source.next, z = target.next;
      source.next += d; target.next += d;
      return <path key={i} d={"M" + [x1, y] + "C" + [mid, y, mid, z, x2, z] + "v" + d + "C" + [mid, z + d, mid, y + d, x1, y + d] + "Z"}
        fill={hue(source.i)} fillOpacity=".48"><title>{a + " → " + b + " · " + fmt(amount)}</title></path>;
    })}
    {[left, right].map((side, i) => side.map(n => <g key={i + "-" + n.i}>
      <title>{n.label + " · " + fmt(n.amount)}</title>
      <rect x={i ? x2 : x1 - 7} y={n.y} width="7" height={n.amount * unit} fill={hue(i ? n.i + left.length : n.i)} rx={2} />
      {n.amount * unit + gap > 13 && <Txt x={i ? x2 + 12 : x1 - 12} y={n.y + n.amount * unit / 2} align={i ? "start" : "end"} max={x1 - 12} color={ink}>{n.label}</Txt>}
    </g>))}
  </Svg>;
}

function ArcNet(p: Props) {
  const edges = links(p.rows, false);
  if (!edges.length) return empty("关系强度均为零");
  const ids = [...new Set(p.rows.flatMap(r => r.slice(0, 2)))], peak = Math.max(...edges.map(e => e.amount));
  const step = (p.width - 40) / Math.max(1, ids.length - 1), cx = (i: number) => ids.length === 1 ? p.width / 2 : 20 + i * step;
  const y = p.height - 50;
  return <Svg {...p} summary={ids.length + " 个节点 · " + edges.length + " 条关系 · 总强度 " + fmt(sum(edges.map(e => e.amount)))}>
    {edges.map(({ a, b, amount }, i) => {
      const l = cx(ids.indexOf(a)), r = cx(ids.indexOf(b)), v = a === b ? 14 : Math.abs(l - r) / (p.width - 40) * (y - 8);
      const d = "M" + [l, y] + (l === r ? "c-23 -44 23 -44 0 0" : "Q" + [(l + r) / 2, y - 2 * v, r, y]);
      return <path key={i} d={d} fill="none" stroke={hue(i)} strokeOpacity=".76" strokeWidth={1 + 5 * amount / peak}>
        <title>{a + " ↔ " + b + " · " + fmt(amount)}</title></path>;
    })}
    {ids.map((id, i) => <g key={id}>
      <circle cx={cx(i)} cy={y} r={Math.min(6, step * .36)} stroke={bg} fill={hue(i)}>
        <title>{id + " · " + fmt(sum(edges.filter(e => e.a === id || e.b === id).map(e => e.amount)))}</title>
      </circle>
      {i % Math.ceil(27 / step) === 0 && <Txt x={cx(i)} y={y + 15} max={Math.min(40, Math.max(22, step))}>{id}</Txt>}
    </g>)}
  </Svg>;
}
function Rose(p: Props) {
  const peak = Math.max(...p.rows.map(r => +r[1]));
  if (!peak) return empty("数值均为零");
  const n = p.rows.length, cx = p.width / 2, cy = (p.height - 27) / 2, r = Math.min(cx - 38, cy - 16);
  return <Svg {...p} summary={"最高值 " + p.rows.find(r => +r[1] === peak)![0] + " · " + fmt(peak)}>
    {[.33, .66, 1].map(k => <circle key={k} cx={cx} cy={cy} r={r * k} fill="none" stroke={track} strokeDasharray="3 3" />)}
    {p.rows.map(([s, v], i) => {
      const a = tau * (i / n - .25), [x, y] = polar(cx, cy, r + 10, a);
      return <g key={i}><title>{s + " · " + v}</title>
        <path d={sector(cx, cy, 0, r * Math.sqrt(+v / peak), a - tau / (2 * n), a + tau / (2 * n))} fill={hue(i)} stroke={bg} strokeWidth="1.5" />
        {i % Math.ceil(n / 12) === 0 && <Txt x={x} y={y} color={ink} max={32}>{s}</Txt>}
      </g>;
    })}
  </Svg>;
}
export const relationViews = {
  "hierarchy-sun": Sun, "area-tree": TreePlot, "flow-sankey": Sankey, "arc-network": ArcNet, "polar-rose": Rose,
};
