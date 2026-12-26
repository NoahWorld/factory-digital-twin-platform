import type { MachineArtProps } from "./art-types";

const metal = "var(--machine-metal)";
const dim = "var(--machine-dim)";
const signal = "var(--machine-signal, currentColor)";

function StackLight({ v, motion }: MachineArtProps) {
  return <g>
    <path d="M74 75V98H86V75M54 105V101L63 97H97L106 101V105Z" fill={dim} stroke={metal} />
    <rect x="56" y="5" width="48" height="76" rx="7" fill={dim} stroke={metal} />
    <path d="M63 77H97M61 10H99M78 85V94" strokeWidth="3" />
    {["#ff575c", "#ffbf3c", "#35ef9f"].map((color, i) => {
      const bit = 4 >> i;
      const active = (v.value & bit) !== 0;
      return <g key={bit} transform={"translate(80 " + (21 + i * 21) + ")"} stroke={color}>
        <rect x="-20" y="-8" width="40" height="16" rx="3" fill={color} fillOpacity=".14" strokeOpacity=".38" />
        {active && <g>
          <rect x="-20" y="-8" width="40" height="16" rx="3" fill={color} />
          <path d="M-33 -6L-28 -4M-36 0H-28M-33 6L-28 4M33 -6L28 -4M36 0H28M33 6L28 4" strokeWidth="2.6" />
          {motion && (v.flashing & bit) !== 0 &&
            <animate attributeName="opacity" values="1;1;.16;.16;1" dur={v.period + "s"} repeatCount="indefinite" />}
        </g>}
        <path d="M-15 -5V5M-11 -5V5M13 -5V5" stroke="white" strokeOpacity={active ? .54 : .1} />
      </g>;
    })}
  </g>;
}

function Cylinder({ v, motion, result }: MachineArtProps) {
  const t = Math.min(1, v.value / v.stroke);
  const x = 22 + 46 * t;
  return <g>
    <path d="M11 27V16H24V27M69 27V16H82V27M7 79V94H26V79M66 79V94H86V79" fill={dim} stroke={metal} />
    <rect x="7" y="27" width="79" height="52" rx="4" fill={dim} />
    <rect x="18" y="35" width={x - 18} height="36" fill="currentColor" fillOpacity=".24" stroke="none" />
    <path d="M17 28V78M76 28V78M18 35H76M18 71H76M12 39V43M12 63V67" stroke={metal} />
    <g transform={"translate(" + x + " 53)"}>
      <path d="M0 -6H74V6H0Z" fill={metal} stroke={metal} />
      <path d="M3 2H71" stroke={dim} opacity=".55" />
      <rect x="-4" y="-17" width="8" height="34" rx="2" fill={signal} stroke={signal} />
      <path d="M74 -10H86V10H74ZM78 -8V8M82 -8V8" fill={dim} />
    </g>
    <path d="M22 85H68M22 82V88M68 82V88" stroke={metal} />
    <path d={`M${x} 85l-4 7h8Z`} fill={signal} stroke={signal}>
      {motion && result.tone === "danger" && <animate attributeName="opacity" values="1;.3;1" dur="1.6s" repeatCount="indefinite" />}
    </path>
  </g>;
}

function Gripper({ v, result, motion }: MachineArtProps) {
  const half = 47 * v.value / (v.width + v.value);
  return <g>
    <path d="M64 19V6H96V19M53 11H107M17 46V21H143V46Z" stroke={metal} fill={dim} />
    <path d="M25 27H135M25 39H135" /><circle cx="80" cy="33" r="3" fill={signal} stroke="none" />
    {[-1, 1].map(side =>
      <g key={side} transform={`translate(80 0) scale(${side} 1) translate(${half} 0)`}>
        <path d="M1 46V32H21V59H15V98H0V79H6V59H1Z" fill={dim} />
        <path d="M5 37H17M5 42H17M2 82V95" stroke={metal} strokeWidth="3" />
        <circle cx="11" cy="53" r="2.6" stroke={metal} />
      </g>)}
    {result.tone === "normal" && <rect x={80-half} y="76" width={2*half} height="26" rx="2" fill={signal} fillOpacity=".22" stroke={signal} />}
    <path d="M56.5 69V62H103.5V69" strokeDasharray="3 4" stroke={signal}>
      {motion && result.tone === "warning" && <animate attributeName="opacity" values=".3;1;.3" dur="2s" repeatCount="indefinite" />}
    </path>
  </g>;
}

function ServoJoint({ v, motion, result }: MachineArtProps) {
  return <g transform="translate(80 56)">
    <path d="M-37 -15H-59V15H-37M37 -15H59V15H37M-53 -8V8M53 -8V8" fill={dim} stroke={metal} />
    <circle r="45" fill={dim} stroke={metal} />
    {Array.from({ length: 24 }, (_, i) => <path key={i} transform={"rotate(" + i*15 + ")"} d={i % 3 ? "M0 -38V-41" : "M0 -34V-41"} stroke={metal} />)}
    <g transform={"rotate(" + v.target + ")"} stroke={signal} fill={signal}>
      <path d="M0 -43L-5 -52H5Z" />
      <path d="M0 -14V-40" strokeDasharray="3 4">
        {motion && result.tone === "warning" && <animate attributeName="stroke-dashoffset" values="7;0" dur="1s" repeatCount="indefinite" />}
      </path>
    </g>
    <g transform={"rotate(" + v.value + ")"}>
      <path d="M-11 2L-6 -32A6 6 0 0 1 6 -32L11 2Z" fill="currentColor" />
      <circle cy="-30" r="3.5" fill={dim} stroke={dim} />
      <circle r="14" fill={dim} /><path d="M-5 0H5M0 -5V5" stroke={metal} />
    </g>
  </g>;
}

function VacuumCup({ v, motion, result }: MachineArtProps) {
  const gap = 14 * Math.max(0, 1 - v.value / v.minimum);
  return <g>
    <path d="M60 26V16Q60 8 69 8H105Q116 8 116 20V23" stroke={metal} strokeWidth="6" />
    <path d="M48 18H72V39H48ZM43 24H77V33H43Z" fill={dim} />
    <path d="M45 39H75L87 49H33ZM42 49H78L93 60H27ZM39 60H81L105 77H15Z" fill={dim} />
    <path d="M16 77H104" stroke={signal} strokeWidth="4" />
    <path d="M60 68V39" stroke={signal} strokeDasharray="4 5" strokeWidth="3">
      {motion && result.tone === "normal" && <animate attributeName="stroke-dashoffset" values="0;-9" dur=".9s" repeatCount="indefinite" />}
    </path>
    <path d="M9 80H111V92H9Z" stroke={metal} fill={dim} transform={"translate(0 " + gap + ")"} />
    <circle cx="116" cy="43" r="20" fill={dim} stroke={metal} />
    <g transform="translate(116 43)">
      <path d="M-14 2A14 14 0 0 1 14 2" />
      <path transform={"rotate(" + (v.minimum / 110 * 180 - 90) + ")"} d="M0 -12V-17" stroke={metal} />
      <path transform={"rotate(" + (v.value / 110 * 180 - 90) + ")"} d="M0 0V-12" stroke={signal} strokeWidth="2.6" />
      <circle r="2" fill={signal} stroke={signal} />
    </g>
  </g>;
}

function TapeReel({ v, motion }: MachineArtProps) {
  // The tape fills an annulus around a nonzero core, so count scales with area.
  const radius = Math.sqrt(14 ** 2 + (41 ** 2 - 14 ** 2) * v.value / v.capacity);
  const active = motion && v.value > 0 && v.rate > 0;
  return <g>
    <circle cx="55" cy="56" r="48" stroke={metal} fill={dim} />
    {v.value > 0 && <path d={`M55 ${56 + radius}L119 88H152`} stroke={signal} strokeWidth="7" />}
    <g transform="translate(55 56)">
      <g>
        <circle r={radius} fill={signal} stroke={signal} fillOpacity=".38" />
        {[0, 60, 120, 180, 240, 300].map(i =>
          <path key={i} d="M0 -42V-13" stroke={metal} strokeWidth="4" transform={"rotate(" + i + ")"} />)}
        <circle r="14" fill={dim} /><path d="M-5 -6H5V6H-5Z" />
        {active && <animateTransform attributeName="transform" type="rotate" values="0;-360" dur="9s" repeatCount="indefinite" />}
      </g>
    </g>
    <circle cx="126" cy="72" r="11" fill={dim} stroke={metal} />
    <circle cx="126" cy="72" r="4" />
    {v.value > 0 && <path d="M118 88H152" strokeDasharray="2 6" stroke={dim}>
      {active && <animate attributeName="stroke-dashoffset" values="8;0" dur=".75s" repeatCount="indefinite" />}
    </path>}
  </g>;
}

function Photoeye({ v, motion, result }: MachineArtProps) {
  const clear = v.value >= v.threshold;
  return <g>
    {[0, 1].map(i => <g key={i} transform={i ? "translate(160 0) scale(-1 1)" : undefined}>
      <path d="M9 19H32V88H9ZM6 94H36V101H6ZM15 88V94H27V88" fill={dim} stroke={metal} />
      <path d="M32 34H39V60H32M15 63H26M15 71H26M15 79H26" />
      <circle cx="21" cy="27" r="3" fill={i ? signal : "currentColor"} stroke="none" />
    </g>)}
    <path d={clear ? "M40 47H120" : "M40 47H69"} strokeWidth="3" strokeDasharray="5 4">
      {motion && <animate attributeName="stroke-dashoffset" values="9;0" dur=".8s" repeatCount="indefinite" />}
    </path>
    {!clear && <path d="M69 24H91V76H69ZM70 41L86 25M70 58L91 37M70 75L91 54" stroke={metal} fill={dim} />}
    <path d="M44 91H116" stroke={dim} strokeWidth="6" />
    {v.value > 0 && <path d={`M44 91H${44 + v.value * .72}`} stroke={signal} strokeWidth="5" />}
    <path d={`M${44 + v.threshold * .72} 85V97`} stroke={metal} />
    <path d={result.tone === "normal" ? "M137 51H145" : "M137 51L145 43"} stroke={signal} />
  </g>;
}

function VisionCamera({ v, result, motion }: MachineArtProps) {
  const size = Math.min(9, 6 * Math.sqrt(v.value / v.reject));
  return <g>
    <path d="M27 16V7H52V16M13 16H67V49H13ZM22 49H58V62H22ZM18 62H62V70H18Z" stroke={metal} fill={dim} />
    <path d="M21 24H42M21 31H42M21 38H42M28 54V58M36 54V58M44 54V58M52 54V58" />
    <circle cx="56" cy="27" r="3" stroke={signal} fill={signal} />
    <path d="M23 71L9 94H71L57 71" fill="currentColor" fillOpacity=".12" strokeDasharray="3 4" />
    <path d="M8 94H72V102H8Z" fill={dim} stroke={metal} />
    <path d="M80 24V12H98M133 12H151V24M80 88V100H98M133 100H151V88" stroke={signal} />
    <rect x="88" y="22" width="55" height="67" rx="3" fill={dim} />
    <path d="M96 31H109V44H96ZM120 32H136M120 41H136M96 71H107M96 80H107M126 73H136" />
    {v.value > 0 && <circle cx="118" cy="59" r={size} stroke={signal} fill={signal} fillOpacity=".5" />}
    {motion && result.tone !== "danger" && <path d="M86 24H145" stroke={metal}>
      <animateTransform attributeName="transform" type="translate" values="0 0;0 63;0 0" dur="3s" repeatCount="indefinite" />
    </path>}
  </g>;
}

export const actuationArt = {
  "act-stack-light": StackLight,
  "act-cylinder": Cylinder,
  "act-gripper": Gripper,
  "act-servo-joint": ServoJoint,
  "act-vacuum-cup": VacuumCup,
  "act-tape-reel": TapeReel,
  "act-photoeye": Photoeye,
  "act-vision-camera": VisionCamera,
};
