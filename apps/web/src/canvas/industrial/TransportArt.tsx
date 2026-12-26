import type { MachineArtProps } from "./art-types";
const signal = "var(--machine-signal)";
const frame = "var(--machine-metal)";
const dim = "var(--machine-dim)";

// Only the wheels and direction lights cycle. The load's position always comes from the measured distance.
function Vehicle({ v, motion }: MachineArtProps) {
  const progress = Math.min(1, v.value / v.distance);
  const x = 7 + 76 * progress;
  const rolling = motion && v.speed > 0 && v.value < v.distance;
  return <g>
    <path d="M7 82H153M8 88H152" stroke={frame} opacity=".55" />
    <path d="M10 100H150" stroke={frame} strokeDasharray="4 5" />
    <path d={`M10 100H${10 + 140 * progress}`} stroke={signal} strokeWidth="4" />
    <path d="M9 96v8m142-8v8" stroke={frame} />
    <g transform={`translate(${x} 0)`}>
      <g stroke={frame} fill={dim}>
        <path d="M12 46V17l7-5h38v34ZM12 17h45M30 17v12h10V17M18 39h13" />
        <path d="M6 46h58v5H6zM13 51v5m42-5v5" />
        <path d="M49 56v-5h12v5M7 56V34h-4v22" />
      </g>
      <path d="M4 56h58l7 6v10l-7 4H5l-4-4V60Z" fill={dim} />
      <path d="M3 62h62M30 68h10" strokeWidth="3" />
      <path d="M62 67h6" strokeWidth="4" stroke={signal}>
        {rolling && <animate attributeName="opacity" values="1;.3;1" dur="1s" repeatCount="indefinite" />}
      </path>
      {[16, 51].map(cx => <g key={cx} transform={`translate(${cx} 75)`}>
        <circle r="7" fill={dim} stroke={frame} />
        <path d="M-3 0h6M0-3v6">
          {rolling && <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="1.6s" repeatCount="indefinite" />}
        </path>
      </g>)}
    </g>
  </g>;
}

function Charger({ v, motion }: MachineArtProps) {
  const charging = motion && v.power > 0 && v.value < v.target;
  const targetY = 82 - 0.56 * v.target;
  const height = 0.56 * v.value;
  return <g>
    <path d="M10 98h140" stroke={frame} opacity=".55" />
    <path d="M14 98v-7h60v7M21 91V17l7-7h32l7 7v74Z" fill={dim} stroke={frame} />
    <rect x="28" y="20" width="32" height="27" rx="3" />
    <path d="m46 24-10 11h7l-2 8 11-12h-7Z" stroke={signal} fill={signal} />
    <path d="M30 56h28M30 62h28M30 68h28M32 82h6" stroke={frame} />
    <path d="M46 82h10" strokeWidth="4" stroke={signal} />
    <path d="M67 34h6c14 0 2 58 18 58 10 0 10-10 10-23" strokeWidth="5" stroke={frame} opacity=".6" />
    {charging && <path d="M67 34h6c14 0 2 58 18 58 10 0 10-10 10-23" strokeWidth="3" strokeDasharray="4 10" stroke={signal}>
      <animate attributeName="stroke-dashoffset" from="14" to="0" dur=".75s" repeatCount="indefinite" />
    </path>}
    <path d="M105 57H95v10h10M101 67v3M114 22v-6h15v6" stroke={frame} fill={dim} />
    <rect x="105" y="22" width="33" height="64" rx="4" fill={dim} />
    <rect x="109" y={82 - height} width="25" height={height} fill={signal} opacity=".75" stroke="none" />
    <path d="M109 40h25M109 54h25M109 68h25" stroke={dim} strokeWidth="3" />
    <path d={`M108 ${targetY}h27m13-4-7 4 7 4Z`} stroke={frame} />
  </g>;
}

function BufferTower({ v, motion, result }: MachineArtProps) {
  // Large towers use proportional bands so even a 1000-slot input has bounded rendering cost.
  const rows = Math.min(v.capacity, 12);
  const rowStep = 72 / rows;
  const occupied = Math.min(1, v.value / v.capacity) * rows;
  return <g>
    <path d="M9 101H150M22 95v6h13v-6m58 0v6h13v-6" stroke={frame} />
    <path d="M16 95V10h96v85ZM23 17h82v72H23z" stroke={frame} fill={dim} fillRule="evenodd" />
    <path d="M40 10V5h46v5M90 14h8" />
    {Array.from({ length: rows }, (_, i) => {
      const y = 89 - (i + 0.5) * rowStep;
      const width = Math.max(0, Math.min(1, occupied - i)) * 66;
      return <g key={i} transform={`translate(0 ${y})`}>
        <path d="M24 0h80" stroke={frame} opacity=".35" strokeWidth="3" />
        {width > 0 && <rect x="31" y="-1.8" width={width} height="3.6" rx="1" stroke="none" fill={signal} />}
      </g>;
    })}
    <path d="M126 17v72M122 17h8m-8 72h8" stroke={frame} />
    <path d={`M126 89V${89 - Math.min(1, v.value / v.capacity) * 72}`} stroke={signal} strokeWidth="5" />
    <path d={`M145 ${89 - v.warning * .72}v-5l-9 5 9 5Z`} fill={signal} stroke={signal}>
      {motion && (result.tone === "warning" || result.tone === "danger") &&
        <animate attributeName="opacity" values="1;.35;1" dur="1.5s" repeatCount="indefinite" />}
    </path>
  </g>;
}

function Lift({ v, result, motion }: MachineArtProps) {
  const y = (floor: number) => 85 - 51 * (floor - 1) / (v.levels - 1);
  const car = y(Math.min(v.value, v.levels));
  const destination = y(v.target);
  const ticks = Math.min(10, v.levels);
  const up = v.target > v.value;
  return <g>
    <path d="M7 101h146M32 101V9h78v92M40 101V16h62v85" stroke={frame} />
    <path d="M59 16v5h24v-5M71 21V85" stroke={frame} strokeDasharray="3 4" opacity=".6" />
    {Array.from({ length: ticks }, (_, index) => (
      <path key={index} transform={`translate(0 ${y(1 + Math.round((v.levels - 1) * index / (ticks - 1)))})`} d="M14 0h18M110 0h13" stroke={frame} />
    ))}
    <path d={`M14 ${destination - 4}l8 4-8 4zM110 ${destination}h13`} stroke={signal} fill={signal} strokeWidth="3" />
    <g transform={`translate(0 ${car})`}>
      <path d="M51 0v-14h40V0ZM66-14v5h10v-5" stroke={frame} fill={dim} />
      <rect x="37" width="68" height="9" rx="2" fill={dim} />
      {[46, 58, 70, 82, 94].map(cx => <circle key={cx} cx={cx} cy="4.5" r="2.1" stroke={signal} />)}
      <path d="M51 9l5 4h30l5-4" />
    </g>
    <g transform="translate(140 55)" stroke={signal} strokeWidth="3">
      {result.tone === "danger" ? <path d="M-6-7 6 7M-6 7 6-7" />
        : result.tone === "normal" ? <path d="M-8 0l5 5 11-12" />
        : <g transform={up ? undefined : "rotate(180)"}>
            <path d="M-7-3 0-10 7-3M-7 8 0 1 7 8">
              {motion && <animateTransform attributeName="transform" type="translate" values="0 3;0 -3;0 3" dur="1.4s" repeatCount="indefinite" />}
            </path>
          </g>}
    </g>
  </g>;
}

export const transportArt = {
  "transport-agv": Vehicle,
  "transport-charger": Charger,
  "transport-buffer": BufferTower,
  "transport-lift": Lift,
};
