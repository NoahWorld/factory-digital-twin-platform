import type { MachineArtProps } from "./art-types";

const metal = "var(--machine-metal)";
const dark = "var(--machine-dim)";
const signal = "var(--machine-signal)";
const face = "#0a1d2c";
const amber = "#ffbf62";
const ticks = (count: number) => Array.from({ length: count }, (_, index) => index);
const clamp = (n: number) => Math.max(-1, Math.min(1, n));

// The rack LED and the carton use the same bit as the inspector and PLC input.
function Rack({ v, motion }: MachineArtProps) {
  const next = ticks(12).find(i => !(v.value & (1 << i)));
  return <>
    <rect x="8" y="7" width="144" height="94" rx="3" fill={face} stroke={metal} />
    {ticks(12).map(i => {
      const full = !!(v.value & (1 << i));
      return <g key={i} transform={`translate(${11+35*(i%4)} ${10+31*Math.floor(i/4)})`}>
        <rect width="32" height="27" rx="1.5" strokeWidth="1" stroke={i === next ? signal : "#345670"} fill={dark} />
        {full ? <>
          <path d="M4 6 L8 2 H28 V21 L25 24 H4Z" fill="#41637e" stroke={metal} strokeWidth="1" />
          <path d="M4 6 H24 V24 H4Z" fill="#da9353" stroke={amber} strokeWidth="1" />
          <path d="M14 7 V13 M14 6 L18 3" stroke="#f6d9a4" strokeWidth="3" />
          <path d="M8 19 H13" stroke="#754321" strokeWidth="2" />
        </> : <text x="16" y="17" textAnchor="middle" fontSize="10" fill={i === next ? signal : metal} stroke="none">
          {String(i+1).padStart(2, "0")}
        </text>}
        <circle cx="26" cy="24" r="1.6" fill={full ? amber : signal} stroke="none">
          {i === next && motion && <animate attributeName="opacity" values="1;.25;1" dur="2s" repeatCount="indefinite" />}
        </circle>
      </g>;
    })}
    <path d="M7 39 H153 M7 70 H153 M7 101 H153 M44 7 V101 M79 7 V101 M114 7 V101" stroke={metal} />
    <path d="M12 103 V106 M148 103 V106" strokeWidth="6" />
  </>;
}

function Pallet({ v }: MachineArtProps) {
  const w = 112 / v.row;
  const h = 78 / v.layers;
  return <>
    <path d="M18 92 H141 V99 H18Z" fill="#b97941" stroke={amber} />
    <path d="M27 101 V104 M79 101 V104 M132 101 V104" strokeWidth="12" strokeLinecap="butt" stroke={amber} />
    <path d="M13 108 H147 M12 12 V90 M148 12 V90 M8 12 H152" stroke={metal} strokeDasharray="3 4" strokeWidth="1" />
    {ticks(Math.min(v.value, v.row*v.layers)).map(i=>
      <g key={i} transform={`translate(${23+(i%v.row)*w} ${91-(1+Math.floor(i/v.row))*h})`}>
        <rect x=".7" y="1" width={w-1.6} height={h-1.8} rx="1" fill={dark} strokeWidth="1" />
        <path d={`M${w*.5} 2 v${h*.28}`} stroke={metal} strokeWidth={Math.min(w/6,6)} strokeLinecap="butt" />
        <path d={`M4 ${h*.72} h${w*.26}`} stroke={signal} strokeWidth="2"/>
      </g>)}
    <path d="M9 8 H151" stroke={signal} strokeWidth="3" />
    {v.value > v.row*v.layers && <path d="M73 18 L80 10 L87 18 M73 25 L80 17 L87 25" stroke={signal} strokeWidth="3" />}
  </>;
}

function Hopper({ v }: MachineArtProps) {
  const ratio=v.value/100;
  const y=91-72*ratio;
  return <>
    <path d="M31 17 V103 M129 17 V103 M23 105 H40 M121 105 H137" stroke={metal} strokeWidth="4" />
    <path d="M30 18 H130 L80 91Z" fill={dark} />
    <path d={`M80 91 L${80-ratio*49} ${y} H${80+ratio*49}Z`} fill={signal} fillOpacity=".53" stroke="none" />
    {ticks(9).map(i => {
      const w=5*(i+1);
      return ratio >= (i+1)/10 && <path key={i} d={`M${82-w} ${91-7.2*(i+1)} h${2*w-4}`} stroke={signal} strokeWidth="2" strokeDasharray="1 5"/>;
    })}
    <rect x="23" y="10" width="114" height="9" rx="3" fill="#45617e" stroke={metal}/>
    <path d="M52 25 L80 82 M108 25 L80 82" stroke="white" strokeOpacity=".18" strokeWidth="3"/>
    <path d="M72 84 H88 V102 H72Z M67 89 H93 V95 H67Z" fill={dark} stroke={metal}/>
    <path d="M143 19 V91 M139 19 H147 M139 55 H147 M139 91 H147" stroke={metal} />
    <path d={`M135 ${y} l-6 -4 v8 Z`} fill={signal} stroke={signal} />
  </>;
}

function Scale({ v, result }: MachineArtProps) {
  return <>
    <path d="M117 73 V23" stroke={metal} strokeWidth="6" />
    <rect x="68" y="6" width="84" height="30" rx="5" fill={dark} stroke={metal}/>
    <rect x="73" y="10" width="74" height="21" rx="2" fill={face} strokeWidth=".8" />
    <text x="110" y="24" textAnchor="middle" fontSize="10" fontFamily="monospace" fontWeight="700"
      fill={signal} stroke="none">{result.metrics[0].value}</text>
    <path d="M9 82 L27 65 H130 L146 82 V96 H9Z" fill="#314e6b" stroke={metal} />
    <path d="M10 82 H145 M19 101 H36 M118 101 H135" stroke={metal} strokeWidth="3"/>
    <rect x="28" y="87" width="88" height="4" rx="2" fill={face} stroke="none"/>
    <rect x="28" y="87" width={88*Math.max(0, Math.min(1,(v.value-v.tare)/(1.25*v.target)))} height="4" rx="2" fill={signal} stroke="none"/>
    <path d="M98.4 85 V93" stroke={metal} strokeWidth="1" />
    {v.value > 0 && <g strokeLinejoin="round">
      <path d="M27 45 H86 L97 36 H38Z" fill="#cf9761" stroke={amber} />
      <path d="M86 45 L97 36 V67 L86 77Z" fill="#996341" stroke={amber}/>
      <rect x="27" y="45" width="59" height="32" fill="#bd794b" stroke={amber}/>
      <path d="M56 56 V45 L66 37" stroke="#ffe0af" strokeWidth="6" strokeLinecap="butt"/>
      <path d="M33 69 H50 M33 65 H41" stroke="#663517" strokeWidth="2"/>
    </g>}
  </>;
}

function Pressure({ v }: MachineArtProps) {
  const offset=clamp(v.value/v.span)*32;
  const limit=32*v.limit/v.span;
  return <>
    <path d="M44 16 V80 Q44 98 62 98 H98 Q116 98 116 80 V16" stroke={metal} strokeWidth="18" fill="none" />
    <path d="M44 16 V80 Q44 98 62 98 H98 Q116 98 116 80 V16" stroke={face} strokeWidth="14" fill="none" />
    <path d={`M44 ${48+offset} V80 Q44 98 62 98 H98 Q116 98 116 80 V${48-offset}`} stroke={signal} strokeWidth="12" strokeLinecap="butt" />
    <path d="M30 9 H58 M102 9 H130" stroke={metal} strokeWidth="5" />
    <path d="M62 48 H98" strokeWidth="1" strokeDasharray="2 3" />
    {ticks(17).map(i=><path key={i} d={`M${i%4?77:72} ${16+4*i} H${i%4?83:88}`} stroke={metal} strokeWidth="1"/>)}
    {[48+limit,48-limit].map((y,i)=><path key={i} d={`M59 ${y} H67 M93 ${y} H101`} stroke={amber}/>)}
    <path d={`M22 ${48+offset} h7 l-5 -4 v8 Z M138 ${48-offset} h-7 l5 -4 v8 Z`} fill={signal} stroke={signal}/>
  </>;
}

function Phases({ v }: MachineArtProps) {
  const max = Math.max(v.rating * 1.2, v.value, v.b, v.c);
  const y = (n: number) => 87-72*n/max;
  return <>
    <rect x="15" y="5" width="130" height="102" rx="7" fill={dark} stroke={metal}/>
    {[v.value,v.b,v.c].map((amp,i) =>
      <g key={i} transform={`translate(${28+40*i} 0)`}>
        <rect y="14" width="24" height="73" rx="2" fill={face} stroke="none"/>
        <rect x="3" width="18" y={y(amp)} height={87-y(amp)} fill={amp > v.rating ? "#ff737b" : [amber, "#40d7bb", "currentColor"][i]} stroke="none" />
        {ticks(11).map(t=><path key={t} d={`M3 ${81-6*t} H21`} stroke={face} strokeWidth="1"/>)}
        <text x="12" y="100" textAnchor="middle" fill={metal} stroke="none" fontSize="10">L{i+1}</text>
      </g>)}
    <path d={`M20 ${y(v.rating)} H140`} stroke="white" strokeDasharray="4 3" strokeWidth="1.5" />
    <circle cx="137" cy="12" r="2.8" fill={signal} stroke="none"/>
  </>;
}

function Loop({ v, result }: MachineArtProps) {
  const pos=14+132*v.value/30;
  return <>
    <rect x="6" y="17" width="148" height="78" rx="5" fill={dark} stroke={metal}/>
    <path d="M29 17 V10 H42 V17 M119 17 V10 H132 V17 M29 95 V102 H42 V95 M119 95 V102 H132 V95" fill={metal} stroke={metal} />
    <rect x="15" y="26" width="130" height="26" rx="3" stroke="none" fill={face}/>
    <text x="80" y="44" textAnchor="middle" fontFamily="monospace" fontSize="16" stroke="none" fill={signal}>{result.metrics[0].value}</text>
    <path d="M14 66 H146" stroke="#ff8686" strokeWidth="4"/>
    <path d="M31.6 66 H102" strokeWidth="4"/>
    {ticks(16).map(i=><path key={i} d={`M${14+8.8*i} 70 v${i===2||i===10?6:3}`} strokeWidth="1" stroke={metal} />)}
    <path d={`M${pos} 66 l-5 -9 h10 Z`} fill={signal} stroke={signal} strokeWidth="1" />
    <g fill={metal} fontSize="10" stroke="none"><text x="29" y="87">4</text><text x="97" y="87">20</text><text x="127" y="87">mA</text></g>
  </>;
}

function Encoder({ v }: MachineArtProps) {
  const angle = (v.value % v.ppr) / v.ppr * 360;
  return <>
    <path d="M76 28 H138 L152 41 V71 L138 84 H76Z" fill={dark} stroke={metal}/>
    <path d="M129 29 V83 M137 40 H148 M137 47 H151 M137 54 H151 M137 61 H151 M137 68 H151" stroke={metal} />
    <circle cx="62" cy="56" r="49" fill={dark} stroke={metal} strokeWidth="3" />
    <circle cx="62" cy="56" r="42" fill={face} strokeWidth="1"/>
    <g transform={`rotate(${angle} 62 56)`}>
      {ticks(32).map(i=><path d={i%4===0?"M62 18 V27":"M62 18 V22"} key={i} transform={`rotate(${i*11.25} 62 56)`} stroke={i===0?signal:metal} />)}
      <path d="M62 22 L68 52 H56Z" fill={signal} stroke={signal}/>
      <circle cx="62" cy="56" r="13" fill="#38587a" stroke={metal}/>
      <path d="M57 56 V48 H67 V64 H57Z" fill={dark}/>
    </g>
    <path d="M58 4 H66 L62 11Z" fill={amber} stroke={amber} />
  </>;
}

export const instrumentsArt = {
  "stock-rack": Rack, "stock-pallet": Pallet, "stock-hopper": Hopper, "stock-scale": Scale,
  "meter-pressure": Pressure, "meter-phases": Phases, "meter-loop": Loop, "meter-encoder": Encoder,
};
