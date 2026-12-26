import { Axes, Svg, Txt, bars, bg, coral, empty, fmt, gold, grouped, horizontal, hue, ink, list, mint, muted, nums, percent, primary, scale, seq, sum, track, type Props, type Rows } from "./visual-core";

function Forest(p: Props) {
  const { L, R, pitch, Y } = horizontal(p), x = scale([0, ...p.rows.flatMap(([, v, minus, plus]) => [+v - +minus, +v + +plus])], L, R);
  return <Svg {...p} summary={"误差区间与零线 · 范围 " + fmt(x.lo) + " 至 " + fmt(x.hi)}>
    <line x1={x(0)} x2={x(0)} y1={0} y2={p.height - 29} stroke={muted} strokeDasharray="3 4" />
    {p.rows.map(([s, v, m, a], i) => {
      const lo = +v - +m, hi = +v + +a, l = x(lo), r = x(hi), y = Y(i), d = Math.min(5, pitch * .34);
      const color = lo > 0 ? mint : hi < 0 ? coral : primary;
      return <g key={i}><title>{s + " · " + v + " [" + fmt(lo) + ", " + fmt(hi) + "]"}</title>
        {i % Math.ceil(15 / pitch) === 0 && <Txt x={0} y={y} align="start" max={L - 9}>{s}</Txt>}
        <path d={"M" + [l, y] + "H" + r + "M" + [l, y - d] + "v" + 2 * d + "M" + [r, y - d] + "v" + 2 * d} stroke={color} strokeWidth={1.5} />
        <rect x={x(+v) - d} y={y - d} width={2 * d} height={2 * d} rx={1} fill={color} />
      </g>;
    })}
  </Svg>;
}

function Dumbbell(p: Props) {
  const { L, R, pitch, Y } = horizontal(p), v = nums(p.rows), u = nums(p.rows, 2), x = scale([...v, ...u], L, R - 33);
  return <Svg {...p} summary={"空心为原值，实心为现值 · " + fmt(x.lo) + " 至 " + fmt(x.hi)}>
    {p.rows.map(([s], i) => {
      const l = x(v[i]), r = x(u[i]), y = Y(i), diff = u[i] - v[i], color = diff >= 0 ? primary : coral, show = i % Math.ceil(15 / pitch) === 0;
      return <g key={i}><title>{s + " · " + fmt(v[i]) + " → " + fmt(u[i])}</title>
        {show && <Txt x={0} y={y} align="start" max={L - 8}>{s}</Txt>}
        <line x1={L} x2={R - 33} y1={y} y2={y} stroke={track} />
        <line x1={l} x2={r} y1={y} y2={y} stroke={color} strokeWidth={2} />
        <circle cx={l} cy={y} r={Math.min(pitch * .35, 4.5)} fill={bg} stroke={color} strokeWidth={1.5} />
        <circle cx={r} cy={y} r={Math.min(pitch * .28, 4)} fill={color} />
        {show && <Txt x={p.width - 1} y={y} color={color} align="end" max={39}>{(diff > 0 ? "+" : "") + fmt(diff)}</Txt>}
      </g>;
    })}
  </Svg>;
}

function Pyramid(p: Props) {
  const v = nums(p.rows), u = nums(p.rows, 2), peak = Math.max(1, ...v, ...u), mid = p.width / 2, { pitch, Y } = horizontal(p);
  const w = (mid - 38) / peak;
  return <Svg {...p} summary={"甲组 " + fmt(sum(v)) + "   ·   乙组 " + fmt(sum(u))}>
    {p.rows.map(([s], i) => <g key={i}><title>{s + " · 甲组 " + v[i] + " · 乙组 " + u[i]}</title>
      <rect x={mid - 34 - v[i] * w} y={Y(i) - pitch * .38} width={v[i] * w} height={pitch * .76} fill={primary} rx={2} />
      <rect x={mid + 34} y={Y(i) - pitch * .38} width={u[i] * w} height={pitch * .76} fill={mint} rx={2} />
      {i % Math.ceil(14 / pitch) === 0 && <Txt x={mid} y={Y(i)} max={60} color={ink}>{s}</Txt>}
    </g>)}
  </Svg>;
}

function Likert(p: Props) {
  const { L, R, pitch, Y } = horizontal(p), cx = (L + R) / 2;
  const values = p.rows.map(r => r.slice(1).map(Number));
  const left = values.map(([a, b, c]) => a + b + c / 2);
  const max = Math.max(.5, ...values.map((row, i) => sum(row) ? Math.max(left[i] / sum(row), 1 - left[i] / sum(row)) : 0));
  const colors = [coral, "#e9af98", muted, primary, mint];
  return <Svg {...p} summary="反对 ← 中立 → 赞成 · 两端为强烈倾向">
    {values.map((row, i) => {
      const total = sum(row), unit = (cx - L) / max / (total || 1);
      let next = cx - left[i] * unit;
      return <g key={i}>
        {i % Math.ceil(15 / pitch) === 0 && <Txt x={0} y={Y(i)} max={L - 6} align="start">{p.rows[i][0]}</Txt>}
        {row.map((v, k) => {
          const x = next; next += v * unit;
          return <rect key={k} x={x} y={Y(i) - pitch * .32} width={v * unit} height={pitch * .64} fill={colors[k]}>
            <title>{p.rows[i][0] + " · " + ["强烈反对", "反对", "中立", "赞成", "强烈赞成"][k] + " " + v + " 票 " + (total ? percent(v / total) : "")}</title>
          </rect>;
        })}
      </g>;
    })}
    <line x1={cx} x2={cx} y1={1} y2={p.height - 27} stroke={ink} strokeDasharray="2 4" />
  </Svg>;
}

function Candle(p: Props) {
  const candles = p.rows.map(([s, o, c, up, down]) => ({ s, o: +o, c: +c, hi: Math.max(+o, +c) + +up, lo: Math.min(+o, +c) - +down }));
  const { x, y, bw, labels } = bars(p, candles.flatMap(r => [r.lo, r.hi]));
  return <Svg {...p} summary={"收值 " + fmt(candles[candles.length - 1].c) + " · 区间 " + fmt(y.lo) + " 至 " + fmt(y.hi)}>
    <Axes x={x} y={y} labels={labels} />
    {candles.map(({ s, o, c, hi, lo }, i) => {
      const color = c > o ? coral : c < o ? mint : gold;
      return <g key={i}><title>{s + " · 开 " + fmt(o) + " 高 " + fmt(hi) + " 低 " + fmt(lo) + " 收 " + fmt(c)}</title>
        <line x1={x(i)} x2={x(i)} y1={y(lo)} y2={y(hi)} stroke={color} strokeWidth="1.4" />
        <rect x={x(i) - bw * .29} width={bw * .58} y={y(Math.max(c, o))} height={Math.max(1, Math.abs(y(c) - y(o)))} fill={color} />
      </g>;
    })}
  </Svg>;
}

function StateRibbon(p: Props) {
  const machines = grouped(p.rows), states = list(p.rows, 1), { L, R, pitch, Y } = horizontal(p, machines.length);
  const duration = Math.max(...machines.map(([, data]) => sum(nums(data, 2))));
  if (!duration) return empty("累计时长为零");
  return <Svg {...p} summary={"时间范围 0 至 " + fmt(duration) + " 分钟 · " + states.join(" / ")}>
    {machines.map(([name, rows], i) => {
      let t = 0;
      return <g key={name}>
        {i % Math.ceil(14 / pitch) === 0 && <Txt x={0} y={Y(i)} align="start" max={L - 7}>{name}</Txt>}
        <rect x={L} y={Y(i) - pitch * .32} width={R - L} height={pitch * .64} rx={3} fill={track} />
        {rows.map(([, state, q], k) => {
          const x = L + t / duration * (R - L), w = +q / duration * (R - L), start = t; t += +q;
          return <g key={k}><title>{name + " · " + state + " · " + fmt(start) + " – " + fmt(t) + " 分钟"}</title>
            <rect x={x} y={Y(i) - pitch * .32} width={w} height={pitch * .64} fill={hue(states.indexOf(state))} stroke={bg} rx={3} />
            {w > 25 && pitch >= 24 && <Txt x={x + w / 2} y={Y(i)} max={w - 4} strong color="#09223a">{state}</Txt>}
          </g>;
        })}
      </g>;
    })}
  </Svg>;
}

export function byPeriod(rows: Rows) {
  const periods = list(rows), labels = list(rows, 1);
  const values = periods.map(period => labels.map(name => {
    const matching = rows.filter(r => r[0] === period && r[1] === name);
    return matching.length ? sum(nums(matching, 2)) : null;
  }));
  return { periods, labels, values };
}

function Bump(p: Props) {
  const { periods, labels, values } = byPeriod(p.rows);
  const x = scale([0, periods.length - 1], 50, p.width - 50);
  const y = scale([1, labels.length], 13, p.height - 54);
  const numbers = labels.length <= 1 + (p.height - 67) / 20 && periods.length <= 1 + (p.width - 100) / 20;
  const ranks = values.map(row => row.map(v => v === null ? null : row.filter(u => u !== null && u > v).length + 1));
  const leaders = labels.filter((_, i) => ranks[ranks.length - 1][i] === 1);
  return <Svg {...p} summary={periods[periods.length - 1] + " 领先 · " + leaders.join("、")}>
    {periods.map((name, i) => i % Math.ceil(periods.length * 46 / (p.width - 100)) === 0 &&
      <Txt key={i} x={x(i)} y={p.height - 33} max={42}>{name}</Txt>)}
    {/* Paint connectors first so adjacent lines never cover rank labels. */}
    {labels.map((s, i) => <g key={s}>
      {ranks.map((row, j) => {
        const prev = ranks[j - 1]?.[i], current = row[i];
        return prev != null && current !== null && <line key={j} x1={x(j - 1)} x2={x(j)} y1={y(prev)} y2={y(current)} stroke={hue(i)} strokeWidth={2.5} />;
      })}
    </g>)}
    {labels.map((s, i) => <g key={s}>
      {ranks.map((row, j) => {
        const n = row[i];
        if (n === null) return null;
        const l = x(j), r = y(n);
        return <g key={j}><title>{s + " · " + periods[j] + " · 第 " + n + " 名 · " + values[j][i]}</title>
          <circle cx={l} cy={r} r={numbers ? 9 : Math.min(3.5, (p.height - 67) / labels.length * .43)} fill={hue(i)} stroke={bg} />
          {numbers && <Txt x={l} y={r} color="#051b30" strong>{n}</Txt>}
          {(!j || j === periods.length - 1) && numbers && row.indexOf(n) === i &&
            <Txt x={j ? l + 13 : l - 13} y={r} align={j ? "start" : "end"} max={36} color={hue(i)}>{s}</Txt>}
        </g>;
      })}
    </g>)}
  </Svg>;
}
function Parallel(p: Props) {
  const { periods: names, labels: dims, values } = byPeriod(p.rows);
  const x = scale([0, dims.length - 1], 34, p.width - 34), scales = dims.map((_, i) => scale(values.flatMap(row => row[i] === null ? [] : [row[i]]), p.height - 64, 20));
  return <Svg {...p} summary={names.map((s, i) => (i + 1) + " · " + s).join("    ")}>
    {scales.map((y, i) => <g key={i}>
      <line x1={x(i)} x2={x(i)} y1={y.start} y2={y.end} stroke={track} strokeWidth={2} />
      {i % Math.ceil(dims.length * 50 / (p.width - 65)) === 0 && <>
        <Txt x={x(i)} y={8} max={48}>{fmt(y.hi)}</Txt>
        <Txt x={x(i)} y={p.height - 51} max={48}>{fmt(y.lo)}</Txt>
        <Txt x={x(i)} y={p.height - 36} max={56} color={ink}>{dims[i]}</Txt>
      </>}
    </g>)}
    {values.map((row, i) => <g key={i}>
      {row.map((n, j) => {
        if (n === null) return null;
        const prev = row[j - 1], cy = scales[j](n);
        return <g key={j}><title>{names[i] + " · " + dims[j] + " " + fmt(n)}</title>
          {prev != null && <line x1={x(j - 1)} y1={scales[j - 1](prev)} x2={x(j)} y2={cy} stroke={hue(i)} strokeWidth={2} />}
          <circle cx={x(j)} cy={cy} r={4} fill={hue(i)} stroke={bg} />
          {!j && names.length <= 8 && <Txt x={x(j) - 10} y={cy} color={hue(i)}>{i + 1}</Txt>}
        </g>;
      })}
    </g>)}
  </Svg>;
}

function Stream(p: Props) {
  const { periods, labels, values } = byPeriod(p.rows);
  const totals = values.map(row => sum(row.map(n => n ?? 0))), peak = Math.max(...totals);
  if (!peak) return empty("各期总量均为零");
  const x = scale([0, periods.length - 1], 22, p.width - 22), y = scale([-peak / 2, peak / 2], p.height - 48, 8);
  const current = totals.map(n => -n / 2);
  const longest = totals.indexOf(peak);
  return <Svg {...p} summary={"峰值 " + fmt(peak) + " · " + periods[totals.indexOf(peak)] + "   " + labels.join(" / ")}>
    {labels.map((s, i) => {
      const lower = current.map((v, j) => [x(j), y(v)]);
      const upper = current.map((v, j) => [x(j), y(current[j] = v + (values[j][i] ?? 0))]);
      return <g key={i}><title>{s + " · " + fmt(sum(values.map(r => r[i] ?? 0)))}</title>
        <polygon points={[...lower, ...upper.slice().reverse()].join(" ")} fill={hue(i)} opacity=".8" stroke={bg} />
        {periods.map((period, k) => <line key={k} x1={x(k)} x2={x(k)} y1={lower[k][1]} y2={upper[k][1]}
          stroke={hue(i)} strokeOpacity={periods.length === 1 ? 1 : 0} strokeWidth={periods.length === 1 ? 40 : 5}><title>{period + " · " + s + " · " + (values[k][i] ?? 0)}</title></line>)}
        {lower[longest][1] - upper[longest][1] > 18 &&
          <Txt x={x(longest)} y={(lower[longest][1] + upper[longest][1]) / 2} color="#071e35" max={40} strong>{s}</Txt>}
      </g>;
    })}
    {periods.map((name, i) => i % Math.ceil(periods.length * 40 / (p.width - 42)) === 0 && <Txt key={i} x={x(i)} y={p.height - 33} max={38}>{name}</Txt>)}
  </Svg>;
}

function Daily(p: Props) {
  const days = grouped(p.rows).map(([s, r]) => ({ date: Date.parse(s), v: sum(nums(r)) })).sort((a, b) => a.date - b.date);
  const day = 86400000, start = days[0].date - day * ((new Date(days[0].date).getUTCDay() + 6) % 7);
  const weeks = Math.floor((days[days.length - 1].date - start) / (day * 7)) + 1;
  // Do not allocate one element per absent day on sparse multi-year inputs.
  const times = weeks <= Math.floor((p.width - 32) / 9) ? seq(weeks) : [...new Set(days.map(d => Math.floor((d.date - start) / (day * 7))))];
  const dx = Math.min((p.width - 35) / times.length, (p.height - 49) / 5), dy = (p.height - 49) / 7;
  const L = (p.width - times.length * dx + 24) / 2, z = scale(days.map(d => d.v), .18, 1);
  const date = (ms: number) => new Date(ms).toISOString().slice(5, 10);
  return <Svg {...p} summary={days.length + " 天 · 范围 " + fmt(Math.min(...days.map(d => d.v))) + " 至 " + fmt(Math.max(...days.map(d => d.v))) + (times.length < weeks ? " · 省略空周" : "")}>
    {seq(7).map(j => <Txt key={j} x={L - 13} y={dy * (j + .5) + 1}>{"一二三四五六日"[j]}</Txt>)}
    {times.map((t, i) => <g key={t}>
      {seq(7).map(j => {
        const ms = start + day * (t * 7 + j), d = days.find(d => d.date === ms);
        return <rect key={j} x={L + dx * i + 1} y={dy * j + 2} width={dx - 2} height={dy - 2} rx={Math.min(3, dx / 5)}
          fill={d ? primary : track} opacity={d ? z(d.v) : .4}><title>{new Date(ms).toISOString().slice(0, 10) + (d ? " · " + fmt(d.v) : " · 无数据")}</title></rect>;
      })}
      {i % Math.ceil(44 / dx) === 0 && <Txt x={L + (i + .5) * dx} y={p.height - 36}>{date(start + day * 7 * t)}</Txt>}
    </g>)}
  </Svg>;
}

export const comparisonViews = {
  "forest-plot": Forest, "change-dumbbell": Dumbbell, "population-pyramid": Pyramid, "likert-balance": Likert,
  "ohlc-candle": Candle, "state-ribbon": StateRibbon, "rank-bump": Bump, "parallel-axes": Parallel,
  "stream-bands": Stream, "day-intensity": Daily,
};
