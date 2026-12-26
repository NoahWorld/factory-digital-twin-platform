import {
  Axes, Svg, Txt, bars, bg, coral, empty, fmt, gold, grouped, hue, ink, mean,
  mint, muted, nums, percent, plane, primary, seq, sum, type Props
} from "./visual-core";

export function paretoSeries(rows: string[][]) {
  const data = grouped(rows).map(([name, items]) => ({ name, value: sum(nums(items)) })).sort((a, b) => b.value - a.value);
  const total = sum(data.map(d => d.value));
  let running = 0;
  return data.map(d => ({ ...d, share: total ? (running += d.value) / total : 0 }));
}
function Pareto(p: Props) {
  const data = paretoSeries(p.rows), peak = data[0].value;
  if (!peak) return empty("贡献量合计为零");
  const { x, y, bw } = bars({ ...p, rows: data.map(d => [d.name]) }, [0, peak], 45);
  const pivot = data.findIndex(d => d.share >= .8);
  return <Svg {...p} summary={"贡献达到 80% 需前 " + (pivot + 1) + " 项 · 首项 " + percent(data[0].share)}>
    <Axes x={x} y={y} labels={data.map(d => d.name)} rightLabel={percent} />
    {data.map((d, i) => <rect key={i} x={x(i) - bw * .32} width={bw * .64} y={y(d.value)} height={y.start - y(d.value)}
      fill={primary} opacity={i <= pivot ? .84 : .36} rx={2}><title>{d.name + " · " + fmt(d.value) + " · 累计 " + percent(d.share)}</title></rect>)}
    <polyline points={data.map((d, i) => [x(i), y(peak * d.share)]).join(" ")} strokeWidth="2" stroke={gold} fill="none" />
    {data.map((d, i) => <circle key={i} cx={x(i)} cy={y(d.share * peak)} r={3} fill={gold} stroke={bg} />)}
  </Svg>;
}

export function limits(v: number[]) {
  const center = mean(v), sigma = mean(v.slice(1).map((val, i) => Math.abs(val - v[i]))) / 1.128;
  return { center, low: center - 3 * sigma, high: center + 3 * sigma };
}
function Control(p: Props) {
  if (p.rows.length < 2) return empty("至少需要两次连续观测");
  const v = nums(p.rows), { low, center, high } = limits(v);
  const { x, y, labels, bw } = bars(p, [...v, low, high]);
  const out = v.filter(n => n < low || n > high).length;
  return <Svg {...p} summary={"越界 " + out + " · 中心 " + fmt(center) + " · 界限 [" + fmt(low) + ", " + fmt(high) + "]"}>
    <Axes x={x} y={y} labels={labels} />
    {[low, high, center].map((n, i) => <line key={i} x1={x.start} x2={x.end} y1={y(n)} y2={y(n)}
      stroke={i === 2 ? mint : coral} strokeDasharray={i === 2 ? "" : "5 4"} />)}
    <polyline stroke={primary} strokeWidth="2" fill="none" points={v.map((n, i) => [x(i), y(n)]).join(" ")} />
    {v.map((n, i) => <circle key={i} cx={x(i)} cy={y(n)} r={Math.min(bw / 3, 3.6)} fill={n < low || n > high ? coral : primary} stroke={bg}>
      <title>{labels[i] + " · " + fmt(n)}</title></circle>)}
  </Svg>;
}

export function agreement(a: number[], b: number[]) {
  const diff = a.map((n, i) => n - b[i]), center = mean(diff);
  const sd = Math.sqrt(sum(diff.map(n => (n - center) ** 2)) / (diff.length - 1));
  return { diff, avg: a.map((n, i) => (n + b[i]) / 2), center, low: center - 1.96 * sd, high: center + 1.96 * sd };
}
function Agreement(p: Props) {
  if (p.rows.length < 2) return empty("至少需要两组配对测量");
  const { diff, avg, center, low, high } = agreement(nums(p.rows), nums(p.rows, 2));
  const { x, y } = plane(p, avg, [...diff, low, high]);
  return <Svg {...p} summary={"平均差 " + fmt(center) + " · 95% 界限 [" + fmt(low) + ", " + fmt(high) + "]"}>
    <Axes x={x} y={y} />
    <rect x={x.start} y={y(high)} width={x.end - x.start} height={y(low) - y(high)} fill={primary} opacity=".09" />
    {[low, high, center].map((v, i) => <line key={i} x1={x.start} x2={x.end} y1={y(v)} y2={y(v)}
      stroke={i === 2 ? gold : mint} strokeDasharray={i === 2 ? "" : "4 4"} />)}
    {diff.map((n, i) => <circle key={i} cx={x(avg[i])} cy={y(n)} r={4.5} stroke={bg} fill={n < low || n > high ? coral : primary}>
      <title>{p.rows[i][0] + " · 平均 " + fmt(avg[i]) + " · 差值 " + fmt(n)}</title></circle>)}
  </Svg>;
}

export function fit(xs: number[], ys: number[]) {
  const mx = mean(xs), my = mean(ys), xx = sum(xs.map(x => (x - mx) ** 2)), yy = sum(ys.map(y => (y - my) ** 2));
  if (!xx || Math.max(...xs) === Math.min(...xs)) return null;
  const xy = sum(xs.map((x, i) => (x - mx) * (ys[i] - my))), slope = xy / xx;
  return { slope, intercept: my - slope * mx, r2: yy ? Math.min(1, xy ** 2 / (xx * yy)) : null, evaluate: (v: number) => my + slope * (v - mx) };
}
function FitPlot(p: Props) {
  const a = nums(p.rows), b = nums(p.rows, 2), res = fit(a, b);
  if (!res) return empty("需要至少两个不同的 X 值");
  const ends = [Math.min(...a), Math.max(...a)], { x, y } = plane(p, a, [...b, ...ends.map(res.evaluate)]);
  return <Svg {...p} summary={"Y = " + fmt(res.slope) + "X " + (res.intercept >= 0 ? "+ " : "− ") + fmt(Math.abs(res.intercept)) + "  ·  R² " + (res.r2 === null ? "—" : fmt(res.r2))}>
    <Axes x={x} y={y} />
    <line x1={x.start} x2={x.end} y1={y(res.evaluate(x.lo))} y2={y(res.evaluate(x.hi))} stroke={gold} strokeWidth="2" />
    {a.map((v, i) => <g key={i}>
      <line x1={x(v)} x2={x(v)} y1={y(b[i])} y2={y(res.evaluate(v))} stroke={muted} strokeDasharray="2 3" />
      <circle cx={x(v)} cy={y(b[i])} r="4" fill={primary} stroke={bg}><title>{p.rows[i][0] + " · 残差 " + fmt(b[i] - res.evaluate(v))}</title></circle>
    </g>)}
  </Svg>;
}

export function cdf(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted.flatMap((v, i) => v === sorted[i + 1] ? [] : [{ v, p: (i + 1) / sorted.length }]);
}
function Cdf(p: Props) {
  const series = cdf(nums(p.rows, 0)), { x, y } = plane(p, series.map(d => d.v), [0, 1]);
  const path = "M" + [x.start, y(0)] + series.map(d => "H" + x(d.v) + "V" + y(d.p)).join("") + "H" + x.end;
  return <Svg {...p} summary={"累计占比  ·  P50 " + fmt(series.find(d => d.p >= .5)!.v) + "  ·  P90 " + fmt(series.find(d => d.p >= .9)!.v)}>
    <Axes x={x} y={y} />
    <path d={path + "V" + y.start + "Z"} fill={primary} opacity=".1" />
    <path d={path} fill="none" stroke={primary} strokeWidth={2} />
    {series.map(d => <circle key={d.v} cx={x(d.v)} cy={y(d.p)} r={3} fill={mint}><title>{fmt(d.v) + " · " + percent(d.p)}</title></circle>)}
  </Svg>;
}

function quantile(sorted: number[], t: number) {
  const k = (sorted.length - 1) * t, l = Math.floor(k);
  return sorted[l] + (sorted[Math.ceil(k)] - sorted[l]) * (k - l);
}
function Violin(p: Props) {
  const data = grouped(p.rows), { x, y, labels, bw } = bars({ ...p, rows: data.map(([s]) => [s]) }, nums(p.rows));
  return <Svg {...p} summary="中心点为中位数 · 轮廓为各组相对密度">
    <Axes x={x} y={y} labels={labels} />
    {data.map(([s, rows], i) => {
      const v = nums(rows).sort((a, b) => a - b), m = mean(v), mid = quantile(v, .5);
      const bandwidth = Math.max((y.hi - y.lo) / 60, 1.06 * Math.sqrt(mean(v.map(n => (n - m) ** 2))) * v.length ** -.2);
      const samples = seq(65).map(k => y.lo + (y.hi - y.lo) * k / 64);
      const density = samples.map(val => sum(v.map(n => Math.exp(-.5 * ((val - n) / bandwidth) ** 2))));
      const peak = Math.max(...density);
      const side = (dir: number) => samples.map((n, j) => [x(i) + dir * bw * .39 * density[j] / peak, y(n)]);
      return <g key={s}><title>{s + " · 中位数 " + fmt(mid)}</title>
        <polygon fill={hue(i)} fillOpacity=".42" stroke={hue(i)} points={[...side(1), ...side(-1).reverse()].join(" ")} />
        {v.map((n, k) => <circle key={k} cx={x(i)} cy={y(n)} r={1.6} fill={ink} />)}
        <circle cx={x(i)} cy={y(mid)} r={4} fill={ink} stroke={bg} />
      </g>;
    })}
  </Svg>;
}

export function lorenz(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b), total = sum(sorted);
  let last = 0, area = 0;
  const points = sorted.map((v, i) => {
    const share = last + v / total;
    area += (last + share) / (2 * sorted.length); last = share;
    return [(i + 1) / sorted.length, share];
  });
  return { points: [[0, 0], ...points], gini: Math.max(0, 1 - 2 * area) };
}
function Lorenz(p: Props) {
  const v = nums(p.rows);
  if (!sum(v)) return empty("总量为零，无法计算集中度");
  const { points, gini } = lorenz(v), { x, y } = plane(p, [0, 1], [0, 1]);
  const coords = points.map(([a, b]) => [x(a), y(b)]).join(" ");
  return <Svg {...p} summary={"基尼系数 " + fmt(gini) + " · 累计对象占比与持有量占比"}>
    <Axes x={x} y={y} />
    <line x1={x.start} x2={x.end} y1={y.start} y2={y.end} stroke={gold} strokeDasharray="5 4" />
    <polygon points={coords} fill={primary} fillOpacity=".21" />
    <polyline points={coords} fill="none" stroke={primary} strokeWidth={2} />
    {points.map(([a, b], i) => <circle key={i} cx={x(a)} cy={y(b)} r={2.4} fill={primary}><title>{percent(a) + " · " + percent(b)}</title></circle>)}
  </Svg>;
}

function QQ(p: Props) {
  const sample = (s: string) => nums(p.rows.filter(r => r[0] === s)).sort((a, b) => a - b);
  const a = sample("A"), b = sample("B");
  if (!a.length || !b.length) return empty("需要 A、B 两组观测");
  const v = [...a, ...b], { x, y } = plane(p, v, v), n = Math.max(a.length, b.length);
  return <Svg {...p} summary="横轴 A 分位数 · 纵轴 B 分位数 · 虚线为相等线">
    <Axes x={x} y={y} />
    <line x1={x.start} x2={x.end} y1={y.start} y2={y.end} stroke={gold} strokeDasharray="4 4" />
    {seq(n).map(i => {
      const t = (i + .5) / n, ax = quantile(a, t), by = quantile(b, t);
      return <circle key={i} cx={x(ax)} cy={y(by)} r={4} fill={primary} stroke={bg}>
        <title>{percent(t) + " · " + fmt(ax) + " / " + fmt(by)}</title></circle>;
    })}
  </Svg>;
}
function Bubble(p: Props) {
  const sizes = nums(p.rows, 3), a = nums(p.rows), b = nums(p.rows, 2), peak = Math.max(...sizes);
  const maxR = Math.min(p.width / 12, p.height / 7), { x, y } = plane(p, a, b, maxR);
  if (!peak) return empty("面积权重均为零");
  return <Svg {...p} summary={"最大气泡 " + p.rows[sizes.indexOf(peak)][0] + "  ·  规模 " + fmt(peak)}>
    <Axes x={x} y={y} padding={maxR} />
    {sizes.map((v, i) => ({ v, i })).sort((d, e) => e.v - d.v).map(({ v, i }) => {
      const r = maxR * Math.sqrt(v / peak);
      return <g key={i}><title>{p.rows[i].join(" · ")}</title>
        <circle cx={x(a[i])} cy={y(b[i])} r={r} fill={hue(i)} fillOpacity=".48" stroke={hue(i)} />
        {r > 10 && <Txt x={x(a[i])} y={y(b[i])} max={r * 1.8} color={ink}>{p.rows[i][0]}</Txt>}
      </g>;
    })}
  </Svg>;
}

export const statisticsViews = {
  "pareto-chart": Pareto, "individual-control": Control, "agreement-chart": Agreement, "linear-fit": FitPlot,
  "step-cdf": Cdf, "violin-plot": Violin, "lorenz-curve": Lorenz, "size-bubbles": Bubble, "paired-quantile": QQ,
};
