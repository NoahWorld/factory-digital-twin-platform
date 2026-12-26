import type { MachineArtProps } from "./art-types";

const metal = "var(--machine-metal)";
const dim = "var(--machine-dim)";
const signal = "var(--machine-signal, currentColor)";

function Rotor({ x, y, ratio, motion }: { x: number; y: number; ratio: number; motion: boolean }) {
  return <g transform={`translate(${x} ${y}) rotate(${ratio * 45})`}>
    <g fill="currentColor" strokeWidth="1.2">
      {motion && ratio > 0 && <animateTransform attributeName="transform" type="rotate"
        from="0" to="360" dur={Math.max(.8, Math.min(6, 1.6 / ratio)) + "s"} repeatCount="indefinite"/>}
      {[0, 90, 180, 270].map(angle => <path key={angle} transform={`rotate(${angle})`}
        d="M-2-2Q-10-11-4-16Q0-19 6-16L2-2Z" fillOpacity=".35"/>)}
      <circle r="4" fill={signal} stroke={metal}/>
    </g>
  </g>;
}

function Tank({ v, motion }: MachineArtProps) {
  const y = 85 - .64 * v.value;
  const ripple = Math.min(2, (85 - y) / 2, (y - 21) / 2);
  return <g>
    <g stroke={metal} fill={dim}>
      <path d="M43 89v17h10V94m54 0v12h10V89M38 106h20m44 0h20"/>
      <path d="M32 34H12V22h20m96 49h20v12h-20M16 18v20m128 29v20"/>
      <path d="M32 21Q32 9 80 9t48 12v64q0 12-48 12T32 85ZM70 9V4h20v5M66 4h28"/>
    </g>
    <path d="M32 21h96M32 85h96" stroke={metal}/>
    <rect x="35" y={y} width="90" height={85-y} fill={signal} fillOpacity=".35" stroke="none"/>
    {v.value > 0 && <g transform={`translate(35 ${y})`}>
      <path d="M0 0h90" stroke={signal}>
        {motion && ripple > 0 && <animate attributeName="d" dur="3s" repeatCount="indefinite"
          values={`M0 0q22 ${ripple} 45 0t45 0;M0 0q22 ${-ripple} 45 0t45 0;M0 0q22 ${ripple} 45 0t45 0`}/>}
      </path>
    </g>}
    <path d="M43 25v56m5-56v56" stroke={metal} strokeOpacity=".4"/>
    {Array.from({length: 11}, (_, i) => <path key={i} stroke={metal} d={`M119 ${85-i*6.4}h${i%5 ? -6 : -13}`}/>)}
    {[v.low, v.high].map(p => <path key={p} d={`M33 ${85-p*.64}h23`} strokeDasharray="3 3"/>)}
  </g>;
}

function Pump({ v, motion }: MachineArtProps) {
  const ratio = v.value / v.limit;
  return <g>
    <g stroke={metal} fill={dim}>
      <path d="M19 96h133v9H19Zm12-1 7-20h22l9 20m27 0v-9h33v9"/>
      <path d="M67 50h23v16H67ZM85 30h52l12 10v36l-12 10H85Z"/>
      <path d="M96 30V19h24v11M85 36h54m-54 44h54M93 31v54m42-54v54"/>
      <path d="M106 44h21m-21 7h21m-21 7h21m-21 7h21m-21 7h21M141 48v20"/>
      <path d="M30 48H5v20h25M10 43v30M67 40V7H47v25M42 12h30"/>
    </g>
    <circle cx="49" cy="58" r="32" fill={dim}/>
    <circle cx="49" cy="58" r="23" stroke={metal}/>
    <Rotor x={49} y={58} ratio={Math.min(1.5,ratio)} motion={motion}/>
    <path d="M26 36a32 32 0 0 1 55 22" stroke={signal} strokeWidth="5" pathLength="100"
      strokeDasharray={`${100 * Math.min(1,ratio)} 100`} strokeLinecap="butt"/>
    <path d="M14 92h6m56 0h6M30 100h15m72 0h15"/>
  </g>;
}

function Valve({ v, result, motion }: MachineArtProps) {
  const lift = 24 * v.value / 100;
  const mark = 50 - .24 * v.target;
  return <g>
    <g stroke={metal} fill={dim}>
      <path d="M6 67h30v16H6Zm118 0h30v16h-30ZM15 62v26m130-26v26"/>
      <path d="M28 52l52 23-52 23Zm104 0L80 75l52 23Z"/>
      <path d="M52 19Q52 4 80 4t28 15ZM48 19h64v5H48Zm13 5v30h38V24M55 54h50v5H55Z"/>
      <path d="M36 57v36m88-36v36M69 61v12m22-12v12"/>
    </g>
    <path d="M7 75h146" opacity=".3" strokeWidth="4"/>
    {v.value > 0 && <path d="M8 75h144" stroke={signal} strokeDasharray="9 7" strokeWidth={1+.06*v.value}>
      {motion && <animate attributeName="stroke-dashoffset" values="16;0" dur={1.8-.014*v.value+"s"} repeatCount="indefinite"/>}
    </path>}
    <path d={`M104 ${mark}h11`} stroke={metal} strokeWidth="3"/>
    <g transform={`translate(0 ${-lift})`} fill={signal} stroke={signal}>
      <path d="M80 49v20m-9 0h18l-9 6ZM67 50h26" strokeWidth="3"/>
      <path d="M101 50l7-3v6Z">
        {motion && result.tone === "warning" && <animate attributeName="opacity" values="1;.25;1" dur="1s" repeatCount="indefinite"/>}
      </path>
    </g>
    <path d={`M80 25V${50-lift}`} strokeWidth="3"/>
    <path d="M71 81h18m-12 4h6"/>
  </g>;
}

function Filter({ v, result, motion }: MachineArtProps) {
  const fraction = Math.min(1,Math.max(0,v.value / v.alarm));
  return <g>
    <g fill={dim} stroke={metal}>
      <path d="M5 35h150v16H5ZM15 31v24m130-24v24"/>
      <path d="M29 35V17h102v18M74 94v11h12V94M69 105h22"/>
      <path d="M45 33h70v50l-13 14H58L45 83ZM40 30h80v8H40Z"/>
    </g>
    <rect x="54" y="44" width="52" height="40" fill="currentColor" fillOpacity=".1"/>
    <path d="M54 44l24 40m-12-40 24 40M78 44l24 40m-12-40 16 27M54 64l12 20M106 44L82 84m12-40L70 84m12-40L58 84m12-40L54 71m52-7L94 84" strokeWidth="1.2"/>
    <rect x="55" y={84-40*fraction} width="50" height={40*fraction} fill={signal} fillOpacity=".55" stroke="none"/>
    <rect x="48" y="7" width="64" height="18" rx="5" fill={dim} stroke={metal}/>
    <path d="M55 16h50" opacity=".28" strokeWidth="6"/>
    <path d={`M55 16h${50*fraction}`} stroke={signal} strokeWidth="6" strokeLinecap="butt"/>
    <path d={`M${55 + 50*v.warn/v.alarm} 10v12`} stroke={metal} strokeWidth="1.4"/>
    <path d={v.value < 0 ? "M37 43H20l4-4m-4 4 4 4" : v.value > 0 ? "M20 43h17l-4-4m4 4-4 4" : "M20 43h17"} stroke={signal}>
      {motion && result.tone !== "normal" && <animate attributeName="opacity" values="1;.3;1" dur="1.2s" repeatCount="indefinite"/>}
    </path>
    <path d="M122 43h13" stroke={metal}/>
  </g>;
}

function Mixer({ v, result, motion }: MachineArtProps) {
  const freq = Math.min(1, Math.PI * v.diameter * v.value / 60000 / v.limit);
  return <g>
    <g stroke={metal} fill={dim}>
      <path d="M40 87v19h11V94m58 0v12h11V87M36 106h20m48 0h20"/>
      <path d="M30 32h100v47q0 18-50 18T30 79ZM24 28h112v6H24ZM41 28V14H21v-8h29v22m80 40h19v12h-19"/>
      <path d="M66 28V7l5-4h18l5 4v21M73 9v12m7-12v12m7-12v12"/>
    </g>
    <path d={`M33 52q23 ${3*freq} 47 ${12*freq} 24 ${-9*freq} 47 ${-12*freq}v26q0 16-47 16T33 78Z`} fill="currentColor" fillOpacity=".2" strokeWidth="1.3"/>
    <path d="M80 36v45" stroke={metal} strokeWidth="4"/>
    <g transform="translate(80 74)">
      <g stroke={signal} fill={signal} fillOpacity=".65">
        {motion && v.value > 0 && result.tone !== "danger" && <animateTransform type="scale" attributeName="transform"
          values="1 1;0.12 1;-1 1;-0.12 1;1 1" dur={2-.95*freq+"s"} repeatCount="indefinite"/>}
        <path d="M0 0-30-7l-6 8 36 2 30 7 6-8Z"/>
      </g>
      <circle r="5" fill={dim}/>
    </g>
    <path d="M103 22h31" strokeWidth="4" strokeOpacity=".3"/>
    <path d={`M103 22h${31*freq}`} stroke={signal} strokeWidth="4" strokeLinecap="butt"/>
  </g>;
}

function Exchanger({ v, motion }: MachineArtProps) {
  const reversed = v.value > v.inlet;
  return <g>
    <g stroke={metal} fill={dim}>
      <path d="M7 51H24v13H7ZM136 51h17v13h-17ZM11 46v23m138-23v23M33 78v23h15V78m59 0v23h15V78M28 101h25m49 0h25"/>
      <path d="M43 30V10h14v20m48 59v14H91V89M38 14h24m24 85h24"/>
      <rect x="17" y="26" width="126" height="61" rx="16"/>
      <path d="M30 22v69m5-69v69m90-69v69m5-69v69"/>
    </g>
    <path d="M48 27v38m22-16v38m22-60v38m22-16v38" strokeWidth="5" opacity=".35"/>
    <path d="M35 40h74a8 8 0 0 1 0 16H51a8 8 0 0 0 0 16h74" strokeWidth="7" stroke={metal} strokeOpacity=".45"/>
    <path d="M35 40h74a8 8 0 0 1 0 16H51a8 8 0 0 0 0 16h74" stroke={signal} strokeWidth="3" strokeDasharray="8 6">
      {motion && v.flow > 0 && <animate attributeName="stroke-dashoffset" values="14;0" dur="1.2s" repeatCount="indefinite"/>}
    </path>
    <path d="M78 15h56" strokeWidth="5" strokeOpacity=".2"/>
    <path d={`M78 15h${.56*v.value}`} strokeWidth="5" stroke={signal} strokeLinecap="butt"/>
    <path d={`M${78+.56*v.inlet} 9v12`} stroke={metal}/>
    {v.flow > 0 && v.value !== v.inlet && <path d={reversed ? "M68 103V91m-5 5 5-5 5 5" : "M68 91v12m-5-5 5 5 5-5"} stroke={signal}/>}
  </g>;
}

function Tower({ v, result, motion }: MachineArtProps) {
  const ratio = Math.min(1,v.value / v.rated);
  return <g>
    <g fill={dim} stroke={metal}>
      <path d="M26 90V52L54 31h52l28 21v38M22 90h116v12H22Zm9 12v5m98-5v5M13 61h13v11H13Zm125 32h15v7h-15Z"/>
      <rect x="18" y="48" width="124" height="8" rx="1"/>
      <path d="M61 46H42V10H26V4h23v34m50 8h19V10h16V4h-23v34"/>
    </g>
    <circle cx="80" cy="25" r="22" fill={dim}/>
    <Rotor x={80} y={25} ratio={ratio} motion={motion && result.tone !== "danger"}/>
    {[0,1,2].map(i => <g key={i} transform={`translate(${33+i*35} 61)`}>
      <rect width="24" height="24" rx="2"/>
      <path d="M3 6h18M3 12h18M3 18h18" stroke={metal} strokeWidth="2.6"/>
    </g>)}
    <path d="M30 96h100" strokeOpacity=".22" strokeWidth="4"/>
    <path d={`M30 96h${100*ratio}`} stroke={signal} strokeWidth="4" strokeLinecap="butt"/>
  </g>;
}

function Compressor({ v, result, motion }: MachineArtProps) {
  const ratio = Math.min(1, v.value / v.unload);
  return <g>
    <g fill={dim} stroke={metal}>
      <path d="M29 95v10h16V95m70 0v10h16V95M112 51V26h34v9h-26v16"/>
      <rect x="9" y="51" width="142" height="46" rx="22"/>
      <path d="M33 51V97m94-46V97M27 48h70V42H27ZM45 41 23 18l15-11 19 22m10 12 22-23L74 7 55 29"/>
      <path d="M24 25 44 11m-16 20 21-15m-16 21 20-15m35 3L68 11m16 20L63 16m16 21L59 22"/>
      <circle cx="56" cy="36" r="11"/>
      <circle cx="56" cy="36" r="4"/>
    </g>
    <circle cx="115" cy="27" r="21" fill={dim}/>
    <path d="M101 30a14 14 0 0 1 28 0M115 13v4m-10 0 3 3m17-3-3 3"/>
    <path d="M115 28h-14" strokeWidth="3" transform={`rotate(${180*ratio} 115 28)`} stroke={signal}/>
    <circle cx="115" cy="28" r="3" fill={signal} stroke="none"/>
    <rect x="41" y="66" width="78" height="15" rx="4"/>
    <path d={`M45 73.5h${70*ratio}`} strokeWidth="7" stroke={signal} strokeLinecap="butt"/>
    <path d={`M${45 + 70*v.load/v.unload} 63v21`} stroke={metal}/>
    <circle cx="138" cy="74" r="4" fill={signal} stroke="none">
      {motion && result.tone === "warning" && <animate attributeName="opacity" values="1;.25;1" dur="1.25s" repeatCount="indefinite"/>}
    </circle>
  </g>;
}

export const fluidArt = {
  "fluid-tank": Tank,
  "fluid-pump": Pump,
  "fluid-valve": Valve,
  "fluid-filter": Filter,
  "fluid-mixer": Mixer,
  "fluid-exchanger": Exchanger,
  "fluid-tower": Tower,
  "fluid-compressor": Compressor,
};
