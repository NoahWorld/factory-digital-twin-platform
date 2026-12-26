import { Svg, Txt, bg, clamp, coral, empty, fmt, gold, groupTotals, hue, ink, muted, nums, percent, polar, primary, seq, sum, tau, track, type Props } from "./visual-core";

function Attendance(p: Props) {
  const expected = sum(nums(p.rows)), actual = sum(nums(p.rows, 2)), unit = Math.max(1, Math.ceil(expected / 40));
  const n = Math.ceil(expected / unit), cols = Math.min(n, 10), lines = Math.ceil(n / cols), dx = p.width / cols, dy = (p.height - 31) / lines;
  if (!expected) return empty("应到人数为零");
  const size = Math.min(dx / 22, dy / 30, 4);
  return <Svg {...p} summary={"实到 " + fmt(actual) + " / " + fmt(expected) + " · " + percent(actual / expected) + " · 每格至多 " + unit + " 人"}>
    {seq(n).map(i => {
      const cap = Math.min(unit, expected - i * unit), count = clamp(actual - unit * i, 0, cap);
      return <g key={i} transform={"translate(" + [dx * (i % cols + .5), dy * (Math.floor(i / cols) + .5)] + ") scale(" + size + ")"}
        fill={count === cap ? primary : count ? gold : track}>
        <title>{count + " / " + cap}</title>
        <circle cy={-8} r={4} />
        <path d="M-3 -3 H3 Q7 -3 7 1 V6 H4 V13 H1 V6 H-1 V13 H-4 V6 H-7 V1 Q-7 -3 -3 -3Z" />
      </g>;
    })}
  </Svg>;
}

function Rating(p: Props) {
  const total = sum(nums(p.rows)), avg = sum(p.rows.map(([s, v]) => +s * +v)) / total;
  if (!total) return empty("暂无投票");
  const x = p.width * .24, size = p.width * .035, pitch = (p.height - 28) / 5;
  return <Svg {...p} summary={"共 " + fmt(total) + " 票 · 满分 5 星"}>
    <Txt x={x} y={pitch * 2.18} color={ink} strong size={Math.min(pitch * 1.4, 44)}>{avg.toFixed(2)}</Txt>
    {seq(5).map(i => <polygon key={i} points={seq(10).map(k => polar(x + (i - 2) * size * 2.3, pitch * 3.48, size * (k % 2 ? .49 : 1), tau * (k / 10 - .25))).join(" ")}
      fill={i < Math.round(avg) ? gold : track} />)}
    {seq(5).map(i => {
      const value = +(p.rows.find(r => +r[0] === 5 - i)?.[1] ?? 0), L = p.width * .55, w = p.width - L - 44, y = pitch * (i + .5);
      return <g key={i}>
        <Txt x={L - 6} y={y} align="end">{(5 - i) + "星"}</Txt>
        <rect x={L} y={y - 4} width={w} height={8} fill={track} rx={4} />
        <rect x={L} y={y - 4} width={w * value / total} height={8} fill={primary} rx={4} />
        <Txt x={p.width} y={y} align="end" max={42}>{value}</Txt>
      </g>;
    })}
  </Svg>;
}

export function duration(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}
function Duration(p: Props) {
  const total = sum(nums(p.rows)), h = p.height - 29, time = duration(total), font = Math.min(h * .42, p.width / (time.length * .71));
  let x = 0;
  const max = groupTotals(p.rows).sort((a, b) => b.value - a.value)[0];
  return <Svg {...p} summary={total ? "耗时最多 " + max.label + "   ·   " + percent(max.value / total) : "总时长为零"}>
    <text x={p.width / 2} y={h * .39} fill={ink} fontSize={font} textAnchor="middle" dominantBaseline="central" fontFamily="monospace">{time}</text>
    {p.rows.map(([s, v], i) => {
      const left = x, w = (+v / (total || 1)) * p.width; x += w;
      return <g key={i}><title>{s + " · " + duration(+v)}</title>
        <rect x={left} y={h * .69} width={w} height={14} fill={hue(i)} stroke={bg} rx={2} />
        {w > 30 && <Txt x={left + w / 2} y={h * .69 + 26} max={w - 5}>{s}</Txt>}
      </g>;
    })}
  </Svg>;
}

function Tags(p: Props) {
  const words = groupTotals(p.rows).sort((a, b) => b.value - a.value), peak = words[0].value;
  if (!peak) return empty("暂无词频");
  return <div className="visual-cloud">
    {words.map(({ label, value }, i) => <span key={label} title={label + " · " + value} style={{
      color: hue(i),
      fontSize: Math.max(10, Math.min(46, Math.sqrt(p.width * p.height / words.length) * .51) * (.38 + .62 * Math.sqrt(value / peak)))
    }}>
      {label}</span>)}
  </div>;
}

function Balance(p: Props) {
  const a = sum(nums(p.rows)), b = sum(nums(p.rows, 2)), diff = a - b, mid = p.width / 2, y = (p.height - 26) * .58;
  const x = mid + (mid - 15) * diff / (a + b || 1), color = diff < 0 ? coral : primary;
  return <Svg {...p} summary={"流出 " + fmt(b) + "  ·  流入 " + fmt(a)}>
    <Txt x={mid} y={y * .45} color={color} size={Math.min(36, y * .41)} strong>{(diff > 0 ? "+" : "") + fmt(diff)}</Txt>
    <line x1={15} x2={p.width - 15} y1={y} y2={y} stroke={track} strokeWidth={9} strokeLinecap="round" />
    <line x1={mid} x2={x} y1={y} y2={y} stroke={color} strokeWidth={9} strokeLinecap="round" />
    {seq(21).map(i => <line key={i} x1={15 + i * (p.width - 30) / 20} x2={15 + i * (p.width - 30) / 20} y1={y - 6} y2={y - (i % 5 ? 11 : 17)} stroke={muted} />)}
    <circle cx={x} cy={y} r={7} fill={color} stroke={bg} strokeWidth={2} />
    <Txt x={15} y={y + 21} align="start">净流出</Txt><Txt x={mid} y={y + 21}>平衡</Txt>
    <Txt x={p.width - 15} y={y + 21} align="end">净流入</Txt>
  </Svg>;
}

const leftCodes = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const parity = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];
export function ean12(digits: string) {
  if (!/^[0-9]{12}$/.test(digits)) return null;
  const checksum = (10 - sum(Array.from(digits, (d, i) => +d * (i % 2 ? 3 : 1))) % 10) % 10;
  const code = digits + checksum;
  const right = (d: string) => Array.from(leftCodes[+d], s => s === "1" ? "0" : "1").join("");
  const lhs = Array.from(code.slice(1, 7), (d, i) => parity[+code[0]][i] === "L" ? leftCodes[+d] : Array.from(right(d)).reverse().join("")).join("");
  return { code, bits: "101" + lhs + "01010" + Array.from(code.slice(7), right).join("") + "101" };
}
function Barcode(p: Props) {
  const data = ean12(p.rows[0][1]);
  if (!data) return empty("商品条码需要 12 位数字");
  const cell = Math.floor(p.width / 119), left = (p.width - 95 * cell) / 2, h = p.height - 62;
  return <Svg {...p} summary={p.rows[0][0] + " · 校验位 " + data.code[12]}>
    <rect x={0} y={0} height={p.height - 27} width={p.width} fill="#fff" rx={5} stroke={primary} strokeWidth={2} />
    {Array.from(data.bits, (v, i) => v === "1" && <rect key={i} x={left + i * cell} y={10} width={cell}
      height={h + (i < 3 || i >= 92 || i >= 45 && i < 50 ? 8 : 0)} fill="#000" />)}
    <Txt x={p.width / 2} y={h + 22} size={15} color="#000">{data.code}</Txt>
  </Svg>;
}

function Bits(p: Props) {
  const [s, v] = p.rows[0], n = +v;
  if (n > 65535) return empty("寄存器范围为 0 至 65535");
  const bits = seq(16).map(i => (n >> (15 - i)) & 1), dx = p.width / 8, dy = (p.height - 32) / 2;
  return <Svg {...p} summary={s + " · 0x" + n.toString(16).padStart(4, "0").toUpperCase() + " · 十进制 " + n + " · " + sum(bits) + " 位为 1"}>
    {bits.map((bit, i) => {
      const x = (i % 8) * dx, y = Math.floor(i / 8) * dy;
      return <g key={i}>
        <rect x={x + 2} y={y + 3} width={dx - 4} height={dy - 6} fill={bit ? primary : track} fillOpacity={bit ? .2 : .35}
          rx={5} stroke={bit ? primary : track} />
        <Txt x={x + dx / 2} y={y + dy * .29}>{15 - i}</Txt>
        <Txt x={x + dx / 2} y={y + dy * .64} color={bit ? primary : ink} size={Math.min(24, dy * .37)} strong>{bit}</Txt>
      </g>;
    })}
  </Svg>;
}
export const readoutViews = {
  "attendance-pictogram": Attendance, "rating-spread": Rating, "elapsed-total": Duration, "weighted-tags": Tags,
  "net-balance": Balance, "ean-label": Barcode, "bit-panel": Bits,
};
