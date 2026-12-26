import { useId } from "react";
import { Svg, Txt, bg, clamp, coral, empty, fmt, gold, grouped, horizontal, hue, ink, mint, muted, nums, percent, polar, primary, scale, sector, seq, sum, tau, track, type Props } from "./visual-core";

function Counter(p: Props) {
  const digits = String(sum(nums(p.rows))).padStart(6, "0");
  const w = Math.min(p.width / (digits.length + .3), (p.height - 40) * .61), h = w * 1.45, y = (p.height - 28 - h) / 2;
  return <Svg {...p} summary={p.rows.map(r => r.join(" ")).join("   ·   ")}>
    {Array.from(digits).map((v, i) => {
      const x = (p.width - w * digits.length) / 2 + w * i;
      return <g key={i} className="visual-digit">
        <rect x={x + 1} y={y} width={w - 2} height={h} rx={5} fill={primary} opacity=".19" />
        <rect x={x + 1} y={y} width={w - 2} height={h / 2} rx={5} fill={primary} opacity=".12" />
        <text x={x + w / 2} y={y + h * .51} fontSize={w * 1.14} fill={ink} textAnchor="middle" dominantBaseline="central"
          fontWeight="650" fontFamily="monospace">{v}</text>
        <line x1={x} x2={x + w} y1={y + h / 2} y2={y + h / 2} stroke={bg} strokeWidth={1.5} />
      </g>;
    })}
  </Svg>;
}

function Liquid(p: Props) {
  const id = useId(), used = sum(nums(p.rows)), total = sum(nums(p.rows, 2));
  const r = Math.min(p.width / 2, (p.height - 33) / 2) - 2, x = p.width / 2, y = (p.height - 27) / 2;
  if (!total) return empty("容量合计为零");
  const level = clamp(used / total), color = used > total ? coral : primary;
  return <Svg {...p} summary={fmt(used) + " / " + fmt(total) + (used > total ? " · 超出容量" : "")}>
    <defs><clipPath id={id}><circle cx={x} cy={y} r={r - 4} /></clipPath></defs>
    <circle cx={x} cy={y} r={r} fill={track} fillOpacity=".42" stroke={color} strokeWidth={2} />
    <g clipPath={"url(#" + id + ")"}>
      {[-1, 1].map(dir => {
        const amp = Math.min(.08, level, 1 - level) * r * dir;
        const d = "M" + [x - r, y + r - 2 * r * level] + "q" + [r * .5, amp * 2, r, 0] + "t" + [r, 0, r, 0, r, 0] + "v" + 2 * r + "h" + -4 * r + "Z";
        return <path key={dir} className="visual-wave" d={d} fill={color} opacity={dir === 1 ? .65 : .35} />;
      })}
    </g>
    <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={r * (used / total >= 10 ? .21 : .34)} fontWeight="700" fill={ink}
      stroke={bg} strokeWidth={2} paintOrder="stroke" >{used / total >= 10 ? fmt(used / total) + "×" : percent(used / total)}</text>
  </Svg>;
}

function Gauge(p: Props) {
  const [label, v, start, span, alarm] = p.rows[0], cx = p.width / 2, cy = (p.height - 28) * .7;
  if (!+span) return empty("量程跨度应大于零");
  const r = Math.min(cx - 13, cy - 5), startAngle = -.565 * tau, endAngle = .065 * tau;
  const angle = (t: number) => startAngle + t * (endAngle - startAngle), warn = clamp((+alarm - +start) / +span), reading = (+v - +start) / +span;
  const [x, y] = polar(cx, cy, r * .63, angle(clamp(reading)));
  return <Svg {...p} summary={v + " " + label + "   ·   警戒 " + alarm + (reading < 0 || reading > 1 ? "   ·   量程外" : "")}>
    <path d={sector(cx, cy, r * .88, r, startAngle, angle(warn))} fill={primary} />
    <path d={sector(cx, cy, r * .88, r, angle(warn), endAngle)} fill={coral} />
    {seq(21).map(i => {
      const a = angle(i / 20), [tx, ty] = polar(cx, cy, r * .61, a);
      return <g key={i}>
        <path d={"M" + polar(cx, cy, r * .84, a) + "L" + polar(cx, cy, r * (i % 5 ? .8 : .73), a)} stroke={muted} />
        {i % 5 === 0 && <Txt x={tx} y={ty} max={r * .4}>{fmt(+start + +span * i / 20)}</Txt>}
      </g>;
    })}
    <line x1={cx} x2={x} y1={cy} y2={y} stroke={+v >= +alarm ? coral : ink} strokeWidth="3.5" strokeLinecap="round" />
    <circle cx={cx} cy={cy} r={6} fill={ink} stroke={primary} strokeWidth={3} />
  </Svg>;
}

function Battery(p: Props) {
  const { L, R, pitch, Y } = horizontal(p), w = R - L - 84, h = Math.min(29, pitch * .59);
  return <Svg {...p} summary={"低于 20% 的电池 " + nums(p.rows).filter(n => n < 20).length + " 块"}>
    {p.rows.map(([s, v, state], i) => {
      const color = +v < 20 ? coral : state === "充电" ? mint : primary, y = Y(i);
      return <g key={i}><title>{s + " · " + v + "% · " + state}</title>
        {i % Math.ceil(14 / pitch) === 0 && <Txt x={0} y={y} align="start" max={L - 9}>{s}</Txt>}
        <rect x={L - 3} y={y - h / 2} width={w + 6} height={h} fill="none" stroke={color} rx={3} />
        <rect x={L + w + 4} y={y - h / 4} width={4} height={h / 2} rx={1} fill={color} />
        {seq(10).map(j => <rect key={j} x={L + j * w / 10} y={y - h * .37} width={(w / 10 - 1) * clamp(+v / 10 - j)} height={h * .74} fill={color} rx={1} />)}
        {pitch >= 13 && <Txt x={p.width - 2} y={y} align="end" color={color} max={87}>{fmt(+v) + "%   " + state}</Txt>}
      </g>;
    })}
  </Svg>;
}

function Bullet(p: Props) {
  const { L, R, pitch, Y } = horizontal(p), peak = Math.max(1, ...p.rows.flatMap(r => r.slice(1).map(Number))), k = (R - L - 32) / peak;
  return <Svg {...p} summary="色条为实际 · 底条为标准 · 竖线为目标">
    {p.rows.map(([s, v, base, goal], i) => {
      const h = Math.min(29, pitch * .67), y = Y(i);
      return <g key={i}><title>{s + " · 实际 " + v + " · 标准 " + base + " · 目标 " + goal}</title>
        {i % Math.ceil(14 / pitch) === 0 && <Txt x={0} y={y} max={L - 8} align="start">{s}</Txt>}
        <rect x={L} y={y - h / 2} width={+base * k} height={h} fill={track} />
        <rect x={L} y={y - h / 4} width={+v * k} height={h * .5} fill={+v >= +goal ? mint : primary} />
        <line x1={L + +goal * k} x2={L + +goal * k} y1={y - h / 2} y2={y + h / 2} stroke={gold} strokeWidth={2} />
        {pitch >= 13 && <Txt x={p.width} y={y} align="end" max={39} color={ink}>{fmt(+v)}</Txt>}
      </g>;
    })}
  </Svg>;
}

function Temperature(p: Props) {
  const dx = p.width / p.rows.length, y = scale([...nums(p.rows), ...nums(p.rows, 2), 0], p.height - 58, 27);
  return <Svg {...p} summary={"温度范围 " + fmt(y.lo) + " 至 " + fmt(y.hi) + " °C · 橙线为上限"}>
    {p.rows.map(([s, v, limit], i) => {
      const x = dx * (i + .5), color = +v >= +limit ? coral : primary;
      return <g key={i}>
        <title>{s + " · " + v + " °C · 上限 " + limit + " °C"}</title>
        <Txt x={x} y={10} max={dx - 2} color={color}>{fmt(+v) + "°"}</Txt>
        <rect x={x - 7} width={14} y={y.end - 6} height={y.start - y.end + 6} fill={track} rx={7} />
        <rect x={x - 4} y={y(+v) - 3} width={8} height={y.start - y(+v) + 5} rx={4} fill={color} />
        <line x1={x - 12} x2={x + 12} y1={y(+limit)} y2={y(+limit)} stroke={gold} strokeWidth={2} />
        <circle cx={x} cy={y.start} r={9} fill={color} />
        <Txt x={x} y={y.start + 21} max={dx - 2}>{s}</Txt>
      </g>;
    })}
  </Svg>;
}

export function allocate(weights: number[]) {
  const total = sum(weights);
  if (!total) return weights.map(() => 0);
  const ideal = weights.map(w => 100 * w / total), parts = ideal.map(Math.floor);
  const order = ideal.map((v, i) => ({ i, rest: v - parts[i] })).sort((a, b) => b.rest - a.rest);
  for (const { i } of order.slice(0, 100 - sum(parts))) parts[i]++;
  return parts;
}
function Waffle(p: Props) {
  const values = nums(p.rows), total = sum(values), counts = allocate(values), tiles = counts.flatMap((count, i) => Array<number>(count).fill(i));
  const side = Math.min(p.width * .54, p.height - 28), cell = side / 10, pitch = (p.height - 28) / values.length;
  if (!total) return empty("数量合计为零");
  return <Svg {...p} summary={"合计 " + fmt(total) + " · 每格约 1%"}>
    {tiles.map((i, k) => <rect key={k} x={(k % 10) * cell + 1} y={Math.floor(k / 10) * cell + 1} width={cell - 2} height={cell - 2} fill={hue(i)} rx={2}>
      <title>{p.rows[i][0] + " · " + fmt(values[i])}</title></rect>)}
    {values.map((v, i) => <g key={i}>
      <circle cx={side + 17} cy={pitch * (i + .5)} r={4} fill={hue(i)} />
      <Txt x={side + 28} y={pitch * (i + .5)} color={ink} max={p.width - side - 80} align="start">{p.rows[i][0]}</Txt>
      <Txt x={p.width - 2} y={pitch * (i + .5)} align="end" color={hue(i)}>{percent(v / total)}</Txt>
    </g>)}
  </Svg>;
}

function Tiny(p: Props) {
  const series = grouped(p.rows), { L, R, pitch, Y } = horizontal(p, series.length);
  return <Svg {...p} summary="末值与上一次观测的差值 · 各行独立刻度">
    {series.map(([name, rows], i) => {
      const v = nums(rows), end = v.length - 1, diff = end ? v[end] - v[end - 1] : 0;
      const x = scale([0, end], L, R - 103), y = scale(v, Y(i) + pitch * .31, Y(i) - pitch * .31), color = diff < 0 ? coral : diff > 0 ? mint : primary;
      return <g key={i}><title>{name + " · " + v.join(" → ")}</title>
        {i % Math.ceil(15 / pitch) === 0 && <>
          <Txt x={1} y={Y(i)} align="start" max={L - 8}>{name}</Txt>
          <Txt x={p.width - 3} y={Y(i)} align="end" max={100} color={color}>
            {fmt(v[end]) + "   " + (end ? (diff > 0 ? "+" : "") + fmt(diff) : "—")}</Txt>
        </>}
        <polyline points={v.map((n, k) => [x(k), y(n)]).join(" ")} fill="none" stroke={color} strokeWidth="1.8" />
        <circle cx={x(end)} cy={y(v[end])} r={Math.min(3, pitch * .25)} fill={color} />
      </g>;
    })}
  </Svg>;
}
export const gaugeViews = {
  "digit-counter": Counter, "liquid-level": Liquid, "needle-gauge": Gauge, "battery-grid": Battery, "target-bullet": Bullet,
  "temperature-column": Temperature, "waffle-share": Waffle, "tiny-trends": Tiny,
};
