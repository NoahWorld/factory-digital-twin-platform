import type { MachineArtProps } from "./art-types";

const metal = "var(--machine-metal)";
const dim = "var(--machine-dim)";
const signal = "var(--machine-signal, currentColor)";

function Beacon({ x, y, blink }: { x: number; y: number; blink: boolean }) {
  return <g transform={`translate(${x} ${y})`} stroke={metal}>
    <path d="M0 13v6"/>
    <rect x="-3.5" width="7" height="13" rx="2" strokeWidth="1" fill={dim}/>
    <rect x="-3" y="1" width="6" height="7" rx="1" stroke="none" fill={signal}>
      {blink && <animate attributeName="opacity" values="1;.25;1" dur="1.2s" repeatCount="indefinite"/>}
    </rect>
    <path d="M-3.5 9h7" strokeWidth="1"/>
  </g>;
}

function Printer({ v, result, motion }: MachineArtProps) {
  const ratio = Math.min(1, v.value / v.stroke);
  const printing = motion && result.tone === "normal" && ratio < 1;
  // The blade stays at the reported position even with motion enabled.
  return <g>
    <Beacon x={129} y={2} blink={motion && result.tone === "danger"} />
    <g stroke={metal} fill={dim}>
      <path d="M23 97v8h14v-8m86 0v8h14v-8M15 75h130v23H15Z"/>
      <path d="M15 75V33l8-12h114l8 12v42h-11V35H26v40Z"/>
      <path d="M15 33h130M60 76v22m40-22v22M49 82h5m12 0h5m18 0h5m12 0h5"/>
    </g>
    <path d="M27 27h20m4 0h4m4 0h4M8 69h144" strokeWidth="3"/>
    <path d="M27 41h106M27 45h106M24 65h112" opacity=".65"/>
    <path d="M30 55v6h100v-6M35 61v4m90-4v4" stroke={metal}/>
    <path d={`M36 59h${88 * ratio}`} stroke={signal} strokeWidth="3" strokeLinecap="butt"/>
    <g transform={`translate(${36 + 88 * ratio} 0)`}>
      <rect x="-8" y="37" width="16" height="12" rx="2" fill={dim}/>
      <path d="M-5 49h10v4H-5Zm2 4 3 6 4-6" fill={signal} stroke={signal}/>
      <path d="M-4 43h8" stroke={signal}>
        {printing && <animate attributeName="opacity" values=".3;1;.3" dur="1s" repeatCount="indefinite"/>}
      </path>
    </g>
    <rect x="116" y="80" width="21" height="11" rx="2"/>
    <path d="M120 86h13" opacity=".25" strokeWidth="3"/>
    <path d={`M120 86h${ratio * 13}`} stroke={signal} strokeWidth="3" strokeLinecap="butt"/>
    <path d="M23 86h15m-15 4h15" opacity=".55"/>
  </g>;
}

function Placer({ v, result, motion }: MachineArtProps) {
  // Illustrative pick cycle. The always-visible rail marker compares actual and target takt.
  const duration = Math.max(1.4, Math.min(5, 2 * v.value / v.target)) + "s";
  const x = 76 + 36 * Math.max(-1, Math.min(1, v.value / v.target - 1));
  return <g>
    <Beacon x={28} y={1} blink={motion && result.tone === "warning"}/>
    <g stroke={metal} fill={dim}>
      <path d="M16 96v9h13v-9m102 0v9h13v-9"/>
      <path d="M11 98V21h138v77h-19V34H30v64Z"/>
      <path d="M7 21h146v11H7Zm4 41h138v9H11Z"/>
      <path d="M16 78h9m-9 4h9m-9 4h9m110-8h9m-9 4h9m-9 4h9" opacity=".65"/>
    </g>
    <path d="M39 26h74" strokeOpacity=".35" strokeWidth="3"/>
    <path d="M76 23v6"/>
    {v.value > 0 && <circle cx={x} cy="26" r="3.3" stroke="none" fill={signal}/>}
    <path d="M31 38h98M31 42h98M34 58h90M58 54h37v4H58z"/>
    <g transform="translate(60 0)">
      <g>
        {motion && v.value > 0 && <animateTransform attributeName="transform" type="translate"
          values="0 0;0 3;0 0;44 0;44 3;44 0;0 0" dur={duration} repeatCount="indefinite"/>}
        <rect x="-14" y="36" width="28" height="10" rx="2" fill={dim}/>
        <path d="M-10 46v4m7-4v4m7-4v4m7-4v4" stroke={signal} strokeWidth="3"/>
        <path d="M-10 41h6M3 41h7"/>
      </g>
    </g>
    <path d="M16 66h128" strokeDasharray="4 6" strokeOpacity=".7"/>
    {Array.from({ length: 7 }, (_, i) => <g key={i} transform={`translate(${38 + i * 14} 0)`}>
      <path d="M-3 72v12h6V72M0 73v5" fill={dim} stroke={metal}/>
      <ellipse cy="92" rx="5.3" ry="10" fill={dim}/>
      <path d="M0 89v6" strokeWidth="3"/>
    </g>)}
    <rect x="123" y="44" width="24" height="15" rx="2" fill={dim}/>
    <path d="M128 55v-3m5 3v-7m5 7v-5" stroke={signal} strokeWidth="2.5"/>
  </g>;
}

function Inserter({ v, result, motion }: MachineArtProps) {
  const ratio = Math.min(1, v.value / v.expected);
  const inserting = motion && result.tone === "warning";
  return <g>
    <path d="M28 86V25h101v61h-11V34H38v52ZM12 87h136v12H12ZM20 100v6h15v-6m90 0v6h15v-6" fill={dim} stroke={metal}/>
    <path d="M130 35h6v35h-6M32 46v19M120 73h16" stroke={metal}/>
    <circle cx="32" cy="28" r="23" fill={dim}/>
    <g>
      {inserting && <animateTransform attributeName="transform" type="rotate" from="0 32 28" to="360 32 28" dur="12s" repeatCount="indefinite"/>}
      <circle cx="32" cy="28" r="17" strokeDasharray="3 4.63" strokeWidth="4"/>
      <circle cx="32" cy="28" r="5"/>
      <path d="M32 15v8m0 10v8M19 28h8m10 0h8"/>
    </g>
    <path d="M32 5h40q17 0 17 15M53 10h18q12 0 12 10" stroke={metal}/>
    <path d="M73 21h30v17H73Z" fill={dim}/>
    <path d="M79 28h5m6 0h6"/>
    <g>
      {inserting && <animateTransform attributeName="transform" type="translate" values="0 0;0 7;0 7;0 0" dur="1.8s" repeatCount="indefinite"/>}
      <path d="M79 38h18v9H79zM73 47h30v6H73zM77 53v6m22-6v6" stroke={metal} fill={dim}/>
      <path d="M81 56h14v5H81Zm2 6v7m10-7v7" stroke={signal}/>
    </g>
    <path d="M7 78h146M7 82h146M47 78v-8h16v8M51 70v-7h8v7M99 78v-8h12v8" stroke={metal}/>
    <path d="M83 77h.1M93 77h.1" strokeWidth="3" stroke={signal}/>
    <path d="M22 93h116" strokeWidth="4" opacity=".2"/>
    <path d={`M22 93h${116 * ratio}`} strokeWidth="4" strokeLinecap="butt" stroke={signal}/>
    <rect x="122" y="14" width="26" height="22" rx="3" fill={dim}/>
    <path d={result.tone === "normal" ? "M128 25l5 5 9-10" : result.tone === "warning" ? "M129 25h12" : "M129 25h12m-6-6v12"} stroke={signal} strokeWidth="3"/>
  </g>;
}

function Wave({ v, result, motion }: MachineArtProps) {
  const fraction = Math.max(-.25, Math.min(1.25, (v.value - v.low) / (v.high - v.low)));
  const level = 67 - fraction * 32;
  return <g>
    <path d="M18 97v8h12v-8m72 0v8h12v-8M15 97V35l17-14h69l16 14v62ZM45 21V9h28v12M42 6h34v5H42Z" stroke={metal} fill={dim}/>
    <rect x="24" y="35" width="84" height="42" rx="4" stroke={metal} strokeOpacity=".55"/>
    <path d="M5 62l117-19m-117 23 117-19" stroke={metal}/>
    <path d="M47 51l37-6m-31 5-1-6 11-2 1 6m8-1-1-5 8-1 1 5" strokeWidth="2.3"/>
    <path d="M36 66v14h62V66" stroke={metal} fill={dim}/>
    <path d="M38 68h8c0-12 12-12 12 0h7c2-18 21-18 23 0h8v9H38Z" fill={signal} fillOpacity=".2" stroke={signal}>
      {motion && result.tone !== "danger" && <animate attributeName="d" dur="1.6s" repeatCount="indefinite"
        values="M38 68h8c0-12 12-12 12 0h7c2-18 21-18 23 0h8v9H38Z;M38 68h8c0-7 12-7 12 0h7c2-12 21-12 23 0h8v9H38Z;M38 68h8c0-12 12-12 12 0h7c2-18 21-18 23 0h8v9H38Z"/>}
    </path>
    <path d="M41 88h5l3-3 4 6 4-6 4 6 4-6 4 6 4-6 4 6 4-6 4 6 3-3h5" stroke={signal}/>
    <path d="M131 77V23a6 6 0 0 1 12 0v54a11 11 0 1 1-12 0Z" stroke={metal} fill={dim}/>
    <path d="M148 35h6m-6 32h6m-4 0V35" strokeWidth="1.5"/>
    <circle cx="137" cy="86" r="6.5" fill={signal} stroke="none"/>
    <path d={`M137 86V${level}`} stroke={signal} strokeWidth="6"/>
    <path d={`M124 ${level - 3}l5 3-5 3Z`} fill={signal} stroke={signal}/>
  </g>;
}

export const solderArt = {
  "solder-printer": Printer,
  "solder-placer": Placer,
  "solder-inserter": Inserter,
  "solder-wave": Wave,
};
