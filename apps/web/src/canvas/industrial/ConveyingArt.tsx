import type { MachineArtProps } from "./art-types";

const signal = "var(--machine-signal)";
const frame = "var(--machine-metal)";
const dim = "var(--machine-dim)";
const repeat = "indefinite";

// A reusable tote, drawn with the origin at the centre of the load's base.
function Tote() {
  return <g fill={dim} stroke={frame}>
    <path d="M-20-25h40L17 0h-34ZM-22-29h44v4h-44z" />
    <path d="M-13-19v12m26-12v12M-7-18H7v9H-7Z" />
    <path d="M-3-14h6" stroke="currentColor" />
  </g>;
}

function Stand() {
  return <g stroke={frame}>
    <path d="M15 70v31h9V70m112 0v31h9V70M10 102h19m102 0h19M24 94h112M24 74l32 20m80-20-32 20" />
    <path d="M61 94h38" strokeWidth="5" />
  </g>;
}

function Belt({ v, motion }: MachineArtProps) {
  const running = motion && v.value !== 0;
  const reverse = v.value < 0;
  // Display cycle is bounded for legibility. The calculation keeps the unscaled time.
  const seconds = v.value ? Math.min(120, Math.max(.5, v.length / Math.abs(v.value))) : 0;
  return <g>
    <Stand />
    <rect x="2" y="45" width="156" height="28" rx="14" fill={dim} strokeWidth="3" />
    <path d="M16 50h128a9 9 0 0 1 0 18H16a9 9 0 0 1 0-18Z" stroke={frame} strokeDasharray="4 6">
      {running && <animate attributeName="stroke-dashoffset" from="0" to={reverse ? 130 : -130} dur={seconds + "s"} repeatCount={repeat} />}
    </path>
    {[16, 144].map(x => <g key={x} transform={`translate(${x} 59)`}>
      <circle r="6" stroke={frame} />
      <path d="M-3 0h6M0-3v6" stroke={signal}>
        {running && <animateTransform attributeName="transform" type="rotate" from="0" to={reverse ? -360 : 360} dur={seconds / 3 + "s"} repeatCount={repeat} />}
      </path>
    </g>)}
    <path d="M58 84h44" stroke={frame} opacity=".4" />
    <path d={`M80 84h${22 * Math.tanh(v.value)}`} stroke={signal} strokeWidth="4" />
    <path d={v.value === 0 ? "M75 56v6m10-6v6" : "M64 55l6 4-6 4m13-8 6 4-6 4m13-8 6 4-6 4"}
      transform={reverse ? "rotate(180 80 59)" : undefined} stroke={signal} strokeWidth="2.8" />
    <g transform="translate(80 44)">
      {running && <animateTransform attributeName="transform" type="translate" from={reverse ? "135 44" : "25 44"} to={reverse ? "25 44" : "135 44"} dur={seconds + "s"} repeatCount={repeat} />}
      <Tote />
    </g>
  </g>;
}

function Rollers({ v, motion, result }: MachineArtProps) {
  const running = motion && result.tone === "normal";
  const pitch = (v.size + v.gap) * 146 / v.length;
  const width = v.size * 146 / v.length;
  // Keep a bounded set of representative totes even on very long accumulation zones.
  const step = Math.max(1, Math.ceil(Math.min(v.value, 146 / pitch) / 10));
  const count = Math.min(10, Math.ceil(v.value / step), Math.ceil(146 / (step * pitch)));
  return <g>
    <Stand />
    <path d="M3 60h154v13H3z" fill={dim} />
    {Array.from({ length: 10 }, (_, i) => <g key={i} transform={`translate(${12.5 + i * 15} 54)`}>
      <circle r="7" fill={dim} stroke={frame} />
      <path d="M-3 0h6M0-3v6">
        {running && <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="1.6s" repeatCount={repeat} />}
      </path>
    </g>)}
    {Array.from({ length: count }, (_, i) => {
      const end = 153 - i * step * pitch;
      const size = Math.min(width, end - 7, 44);
      return <g key={i} transform={`translate(${end - size / 2} 46) scale(${size / 44} ${Math.min(1, (width + 15) / 40)})`}><Tote /></g>;
    })}
    <path d="M8 66.5H152" stroke={frame} opacity=".35" strokeWidth="4" />
    <path d={`M152 66.5h${-Math.min(144, Math.max(0, (v.value * pitch - (pitch - width)) * 144 / 146))}`} stroke={signal} strokeWidth="4" />
    <path d="M156 52V19h-6" stroke={signal} strokeWidth="3" />
  </g>;
}

function Diverter({ v, motion, result }: MachineArtProps) {
  const near = Math.abs(v.value) > v.branch / 2 ? Math.sign(v.value) * v.branch : 0;
  return <g>
    <path d="M66 4v18m28-18v18M75 10l5 5 5-5" stroke={frame} />
    <g transform="translate(80 25)">
      {[-v.branch, 0, v.branch].map(angle => <g key={angle} transform={`rotate(${angle})`}>
        <path d="M-8 15V80H8V15" fill={dim} stroke={frame} />
        <path d="M0 18v57" strokeDasharray="4 6" stroke={near === angle && result.tone === "normal" ? signal : frame} strokeWidth="3">
          {motion && near === angle && result.tone === "normal" &&
            <animate attributeName="stroke-dashoffset" from="10" to="0" dur=".6s" repeatCount={repeat} />}
        </path>
      </g>)}
      <g transform={`rotate(${v.value})`}>
        <path d="M-7 0h14L4 53h-8Z" fill={dim} strokeWidth="3" />
        <path d="M0 13v32" stroke={signal} strokeWidth="3" />
        <circle cy="54" r="4" fill={signal} stroke={dim} />
      </g>
      <circle r="10" fill={dim} /><circle r="4" fill={signal} stroke="none" />
    </g>
  </g>;
}

function Stop({ v, motion, result }: MachineArtProps) {
  const h = 35 * Math.max(0, Math.min(1, (v.value - v.clear) / (v.travel - v.clear)));
  const free = v.value <= v.clear;
  return <g>
    <path d="M3 52h85v11H3zM108 52h49v11h-49ZM12 63v37h10V63m116 0v37h10V63" fill={dim} stroke={frame} />
    <path d="M8 57h73m33 0h38" strokeDasharray="5 7" />
    <path d={`M95 80V${52 - h}h6V80`} fill={dim} stroke={frame} />
    <rect x="91" y={52 - h} width="14" height="7" fill={signal} stroke={signal} rx="1" />
    <path d="M84 72h28v31H84zM80 72h36m-36 31h36" fill={dim} />
    <path d="M84 81H73v10H53" />
    <path d="M92 80h12m-12 7h12m-12 7h12" stroke={signal} />
    <g transform={`translate(${free ? 124 : 66} 51)`}>
      {motion && free && <animateTransform attributeName="transform" type="translate" from="25 51" to="135 51" dur="3s" repeatCount={repeat} />}
      <Tote />
    </g>
    <circle cx="38" cy="91" r="7" fill={signal} stroke={frame}>
      {motion && result.tone === "warning" && <animate attributeName="opacity" values="1;.4;1" dur="1.6s" repeatCount={repeat} />}
    </circle>
  </g>;
}

function IndexTable({ v, motion, result }: MachineArtProps) {
  return <g transform="translate(80 56)">
    <path d="M-72-10H72V10H-72z" fill={dim} stroke={frame} />
    <circle r="50" fill={dim} strokeWidth="3" />
    <circle r="30" stroke={frame} strokeDasharray="4 5" />
    {Array.from({ length: v.stations }, (_, i) => <g key={i} transform={`rotate(${i * 360 / v.stations})`}>
      <rect x="-5" y="-46" width="10" height="12" rx="2" fill={dim} stroke={frame} />
      <path d="M0-34v4" />
    </g>)}
    <g transform={`rotate(${v.value})`}>
      <path d="M-8 1-3-29h6L8 1Z" fill={dim} />
      <path d="M0-12v-27" stroke={signal} strokeWidth="3" />
      <circle cy="-40" r="4" fill={signal} stroke="none">
        {motion && result.tone === "warning" && <animate attributeName="opacity" values="1;.2;1" dur="1s" repeatCount={repeat} />}
      </circle>
    </g>
    <circle r="10" fill={dim} /><circle r="4" fill={signal} stroke="none" />
    <path d="M-69-5l5 5-5 5m132-10 5 5-5 5" />
  </g>;
}

function Chute({ v, motion, result }: MachineArtProps) {
  const slope = Math.tan(Math.PI * v.value / 180);
  const half = Math.min(70, 40 / Math.max(.01, Math.sin(Math.PI * v.value / 180)));
  const foot = .8 * half * Math.cos(Math.PI * v.value / 180);
  const acceleration = 9.81 * (Math.sin(Math.PI * v.value / 180) - v.friction * Math.cos(Math.PI * v.value / 180));
  const duration = Math.min(120, Math.max(.6, Math.sqrt(2 * v.length / Math.max(.001, acceleration))));
  return <g>
    <path d={`M12 104H148M${80 - foot} 104V${60 - foot * slope}L${80 + foot} 104V${60 + foot * slope}`} stroke={frame} strokeWidth="3" />
    <g transform={`translate(80 60) rotate(${v.value})`}>
      <rect x={-half} y="0" width={half * 2} height="8" rx="2" fill={dim} />
      <path d={`M${-half + 6} 4H${half - 6}`} stroke={frame} strokeDasharray="2 7" />
      <g transform={`translate(${result.tone === "normal" ? 0 : -half + 15} -1)`}>
        {motion && result.tone === "normal" && <animateTransform attributeName="transform" type="translate" values={`${-half + 15} -1;0 -1;${half - 15} -1`} keyTimes="0;.707;1" dur={duration + "s"} repeatCount={repeat} />}
        <g transform="scale(.66)"><Tote /></g>
      </g>
    </g>
    <path d={result.tone === "normal" ? "M17 92h23l-5-5m5 5-5 5" : "M26 86v12m7-12v12"} strokeWidth="3" stroke={signal} />
  </g>;
}

function Chain({ v, motion, result }: MachineArtProps) {
  const offset = Math.min(27, Math.max(-27, 49 * (v.value - v.right) / v.span));
  return <g>
    <path d="M14 9h132v94H14zM26 40h108v32H26z" fill={dim} fillRule="evenodd" stroke={frame} />
    {[21, 91].map(y => <g key={y} transform={`translate(0 ${y})`}>
      <rect x="5" y="-13" width="150" height="26" rx="13" fill={dim} />
      <path d="M19-8H141a8 8 0 0 1 0 16H19a8 8 0 0 1 0-16Z" stroke={frame} strokeDasharray="3 4" strokeDashoffset={-((y === 21 ? v.value : v.right) / 10 % 7)} strokeWidth="3" />
      {[19, 141].map(cx => <circle key={cx} cx={cx} r="4" stroke={signal} />)}
    </g>)}
    <path d="M80 8v96" strokeDasharray="2 5" stroke={frame} />
    <g transform={`translate(80 56) skewX(${-Math.atan(offset / 49) * 180 / Math.PI})`}>
      <path d="M-21-40h42v80h-42zM-14-30h28v60h-28z" fill={dim} stroke={signal} />
      <path d="M-14-15h28m-28 15h28m-28 15h28" stroke={frame} />
      <path d="M-8-36H8M-8 36H8" strokeWidth="3" stroke={signal}>
        {motion && result.tone === "danger" && <animate attributeName="opacity" values="1;.3;1" dur="1.2s" repeatCount={repeat} />}
      </path>
    </g>
  </g>;
}

function Scan({ v, motion, result }: MachineArtProps) {
  const active = v.total > 0 && result.tone !== "danger";
  return <g>
    <path d="M3 86h154v14H3ZM17 86V13h126v73h-10V23H27v63Z" fill={dim} stroke={frame} />
    <path d="M7 93h146" strokeDasharray="4 8" strokeWidth="4" />
    <path d="M60 18H100v17H60Z" fill={dim} />
    <path d="M70 30h20" stroke={signal} strokeWidth="3" />
    <path d="M52 85V52h56v33M47 50h66v6H47z" fill={dim} />
    <path d="M64 62v17m4-17v17m8-17v17m4-17v17m10-17v17m6-17v17" stroke={frame} />
    <path d="M72 62v17m13-17v17" stroke={frame} strokeWidth="3" />
    {active && <g stroke={signal}>
      <path d="M70 36 50 67H110L90 36Z" fill={signal} stroke="none" opacity=".18" />
      <path d="M48 68H112" strokeWidth="3">
        {motion && <animateTransform attributeName="transform" type="translate" values="0 -11;0 12;0 -11" dur="2s" repeatCount={repeat} />}
      </path>
    </g>}
    <path d="M36 7H124" stroke={frame} strokeWidth="4" opacity=".45" />
    {active && <path d={`M36 7h${88 * v.value / v.total}`} strokeWidth="4" stroke={signal} />}
    <circle cx="138" cy="33" r="3" fill={signal} stroke="none" />
  </g>;
}

export const conveyingArt = {
  "convey-belt": Belt,
  "convey-rollers": Rollers,
  "convey-diverter": Diverter,
  "convey-stop": Stop,
  "convey-index": IndexTable,
  "convey-chute": Chute,
  "convey-chain": Chain,
  "convey-scan": Scan,
};
