import type { MachineArtProps } from "./art-types";
const metal = "var(--machine-metal)";
const dim = "var(--machine-dim)";
const signal = "var(--machine-signal, currentColor)";

function Screwdriver({ v, motion, result }: MachineArtProps) {
  const { low, high, value } = v;
  // The centre sector denotes the entire tolerance interval. Pin outliers at the arc ends.
  const angle = Math.max(-80, Math.min(80, ((value - low) / (high - low) - 0.5) * 80));
  return <g>
    <path fill={dim} stroke={metal} d="M11 88V20H23V88M84 88V20H96V88M5 88H101V101H5ZM14 102V105M92 102V105" />
    <path d="M7 13H100V30H7ZM16 19H93M16 25H93" fill={dim} />
    <path d="M53 12Q53 5 66 5H95Q114 5 114 32" stroke={metal} />
    <rect x="40" y="9" width="26" height="33" rx="3" fill={dim} />
    <path d="M45 42V51L49 57H57L61 51V42M53 57V75M45 14H61M45 20H61" stroke={metal} />
    <path d="M45 36V26H61V36Z" fill="currentColor" opacity=".55" />
    <path d="M49 29V33M57 29V33" stroke={metal}>
      {motion && result.tone === "normal" && <animateTransform attributeName="transform" type="translate" values="-2 0;2 0" dur=".28s" repeatCount="indefinite" />}
    </path>
    <path d="M52 63L59 60M52 68L59 65M52 73L59 70M31 88V81H76V88M36 81V76H71V81" />
    <path d="M48 76H58M53 76V81" stroke={signal} strokeWidth="3" />
    <path d="M11 94H34M78 94H92M17 38V72M90 38V72" stroke={metal} opacity=".6" />
    <g transform="translate(126 55)">
      <circle r="26" stroke={metal} fill={dim} />
      <path d="M-20 -4A20 20 0 0 1 20 -4" opacity=".55" stroke={metal} strokeWidth="3" />
      <path d="M-12.86 -15.32A20 20 0 0 1 12.86 -15.32" strokeWidth="3.5" />
      <path d="M0 0V-16" stroke={signal} transform={"rotate(" + angle + ")"} strokeWidth="2.5" />
      <circle r="3" stroke="none" fill={signal} />
      <path d="M-8 11H8M-4 16H4" stroke={metal} />
    </g>
  </g>;
}

function ServoPress({ v, motion, result }: MachineArtProps) {
  const { depth, stiffness, tolerance, value } = v;
  const endDepth = Math.max(1, depth * 1.25);
  const endForce = stiffness * endDepth;
  const forceScale = 46 / Math.max(endForce + tolerance, value);
  const pinX = 97 + 50 * depth / endDepth;
  const pinY = 81 - forceScale * value;
  const lowerStartX = 97 + 50 * Math.min(1, tolerance / endForce);
  const travel = 18 * depth / (depth + 10);
  return <g>
    <path d="M15 24H25V92H15ZM71 24H81V92H71Z" fill={dim} stroke={metal} />
    <path d="M30 88V48M66 88V48" strokeDasharray="2 4" opacity=".6" />
    <path fill={dim} d="M36 20V6H60V20M42 10V16M48 10V16M54 10V16M8 20H88V35H8ZM8 92H88V104H8Z" />
    <path d="M14 27H22M74 27H82M14 98H22M74 98H82" stroke={metal} strokeWidth="3" />
    <rect x="41" y="35" width="14" height={23 + travel} fill={metal} stroke="none" />
    <path fill={dim} d="M33 35H63V46H33Z" />
    <g transform={"translate(0 " + travel + ")"}>
      <path d="M29 57H67V65H29Z" fill={dim} />
      <path d="M40 65V70H56V65" stroke={signal} strokeWidth="2.5" />
    </g>
    <rect x="42" y={70 + travel} width="12" height={22 - travel} stroke="none" fill={metal} opacity=".55" />
    <path d="M36 92V76H30V92M60 92V76H66V92M42 91H54" stroke={metal} />
    <g>
      <path d="M97 27V81H154M97 27L94 32M97 27L100 32M154 81L149 78M154 81L149 84" stroke={metal} />
      <path d={`M97 ${81 - tolerance * forceScale}L147 ${81 - (endForce + tolerance) * forceScale}V${81 - Math.max(0, endForce - tolerance) * forceScale}L${lowerStartX} 81H97Z`}
        fill="currentColor" opacity=".28" stroke="none" />
      <path d={`M97 81L147 ${81 - endForce * forceScale}`} />
      <path d={`M97 ${pinY}H${pinX}V81`} strokeDasharray="2 3" stroke={signal} />
      <circle cx={pinX} cy={pinY} r="3" stroke={signal} fill={signal}>
        {motion && result.tone !== "idle" && <animate attributeName="r" values="2.4;3.6;2.4" dur="1.8s" repeatCount="indefinite" />}
      </circle>
    </g>
  </g>;
}

function BurnInRack({ v, motion }: MachineArtProps) {
  const { slots, loaded, planned, value } = v;
  const running = motion && loaded > 0 && value > 0 && value < planned;
  const progress = loaded ? Math.min(100, 100 * value / planned) : 0;
  return <g>
    <rect x="8" y="6" width="89" height="96" rx="3" stroke={metal} fill={dim} />
    <path d="M9 18H96M16 12H40M59 12H69M76 12H86M16 102V106M89 102V106" stroke={metal} />
    {Array.from({ length: slots }, (_, i) => {
      const active = i < loaded;
      return <g transform={"translate(" + (14 + i % 2 * 41) + " " + (22 + Math.floor(i / 2) * 10) + ")"} key={i}
        opacity={active ? 1 : .35} strokeWidth="1.25">
        <rect width="36" height="6.5" rx="1.4" fill={active ? "currentColor" : "none"} fillOpacity=".18" />
        {active && <>
          <path d="M4 3.25H15M20 3.25H23" stroke={metal} />
          <circle cx="30.5" cy="3.25" r="1.7" stroke="none" fill={signal} />
        </>}
      </g>;
    })}
    <g transform="translate(128 39)">
      <circle r="23" stroke={metal} strokeOpacity=".3" strokeWidth="4" />
      {progress > 0 && <circle r="23" stroke={signal} strokeWidth="4" pathLength="100" strokeDasharray={progress + " 100"} transform="rotate(-90)" />}
      <g fill="currentColor" stroke="none">
        {[0, 90, 180, 270].map(a => <path key={a} d="M-2-4Q-11-17 1-16Q12-15 3-4Z" transform={"rotate(" + a + ")"} />)}
        <circle r="3" fill={metal} />
        {running && <animateTransform attributeName="transform" type="rotate" values="0;360" dur="2.4s" repeatCount="indefinite" />}
      </g>
    </g>
    <path d="M118 66V77L111 84V93H145V84L138 77V66M116 84H140M118 89H134" stroke={metal} />
  </g>;
}

function TestCabinet({ v, motion }: MachineArtProps) {
  const { failed, total, value } = v;
  const passed = (value - failed) / total;
  return <g>
    <path d="M7 100V11H100V100ZM14 100V105M93 100V105" stroke={metal} fill={dim} />
    <rect x="14" y="18" width="79" height="35" rx="2" />
    <path d="M20 25L22 27L26 23M21 33L25 37M21 37L25 33M20 45H26" stroke={metal} />
    <g stroke="none">
      <rect x="32" y="23" width={54 * passed} height="4" rx="1" fill="currentColor" />
      <rect x="32" y="33" width={54 * failed / total} height="4" rx="1" fill={signal} />
      <rect x="32" y="43" width={54 * (total - value) / total} height="4" rx="1" fill={metal} />
    </g>
    <path d="M14 61H93M14 77H93M19 69H39M19 85H39M55 69H62M55 85H62" stroke={metal} />
    <path d="M7 94H100" />
    {[69, 85].map(y => <g key={y}>
      <circle cx="79" cy={y} r="4" />
      <path d={`M80 ${y}H115Q120 ${y} 120 ${y - 5}V${y - 10}H128`} stroke={metal} />
    </g>)}
    <path fill={dim} d="M123 59V32H152V89H128V59ZM133 40H145M133 46H145M138 57H145M138 63H145M138 75H145M138 81H145" />
    <g stroke="none">
      <rect x="110" y="12" width="44" height="9" fill={metal} opacity=".25" />
      <rect x="110" y="12" width={44 * value / total} height="9" fill="currentColor">
        {motion && value > 0 && value < total &&
          <animate attributeName="opacity" values="1;.55;1" dur="2s" repeatCount="indefinite" />}
      </rect>
    </g>
  </g>;
}

export const assemblyArt = {
  "assembly-screwdriver": Screwdriver,
  "assembly-servo-press": ServoPress,
  "assembly-burn-in": BurnInRack,
  "assembly-test-cabinet": TestCabinet,
};
