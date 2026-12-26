// Shared details in the same 160×112 coordinate space as MachineDrawing.
// Keep static readouts independent of motion. A thumbnail or cover must retain the device state.
export const metal = "var(--machine-metal)";
export const dim = "var(--machine-dim)";
export const signal = "var(--machine-signal, currentColor)";
export const clamp = (n: number) => Math.max(0, Math.min(n, 1));
export const repeat = (n: number, draw: (i: number) => React.ReactNode) =>
  Array.from({ length: n }, (_, i) => draw(i));

export function Cycle({ on, x = 0, y = 0, time = 2 }: { on: boolean; x?: number; y?: number; time?: number }) {
  return on ? <animateTransform attributeName="transform" type="translate"
    values={`0 0;${x} ${y};0 0`} dur={time + "s"} repeatCount="indefinite"/> : null;
}
export function Pulse({ on }: { on: boolean }) {
  return on ? <animate attributeName="opacity" values="1;.3;1" dur="1.6s" repeatCount="indefinite"/> : null;
}
export function Spin({ on, time = 3 }: { on: boolean; time?: number }) {
  return on ? <animateTransform attributeName="transform" type="rotate" from="0" to="360"
    dur={time + "s"} repeatCount="indefinite"/> : null;
}
export function Conveyor({ x, y, w, active }: {x:number; y:number; w:number; active:boolean}) {
  return <g transform={`translate(${x} ${y})`}>
    <rect width={w} height="10" rx="5" fill={dim} stroke={metal}/>
    <path d={"M5 5h" + (w - 10)} strokeWidth="4" strokeDasharray="1 7">
      {active && <animate attributeName="stroke-dashoffset" from="0" to="-8" dur=".7s" repeatCount="indefinite"/>}
    </path>
  </g>;
}
export function Board({ x, y }: { x:number; y:number }) {
  return <g transform={`translate(${x} ${y})`}>
    <path d="M0 9V5h40v4Z" fill={dim}/>
    <path d="M4 5V2h4v3M13 5V0h11v5M29 5V3h7v2" fill={signal} stroke={signal}/>
  </g>;
}
export function Base() {
  return <g stroke={metal} fill={dim}>
    <path d="M18 84h124v14H18ZM23 98v7h12v-7m90 0v7h12v-7M52 84v14m56-14v14"/>
    <path d="M25 90h16m-16 4h16m75-4h8m4 0h6M60 90h6m28 0h6" strokeWidth="1.3"/>
  </g>;
}
export function Fan({ x, y, speed, size = 1 }: { x:number; y:number; speed:number; size?:number }) {
  return <g transform={`translate(${x} ${y}) scale(${size})`}>
    <circle r="25" stroke={metal} fill={dim}/>
    <g fill={signal} stroke={signal}>
      {repeat(5, i => <path key={i} transform={"rotate(" + i*72 + ")"} d="M-2-3C-6-13 0-22 9-18Q6-11 2-3Z" fillOpacity=".4"/>)}
      <Spin on={speed > 0} time={speed}/>
    </g>
    <circle r="4" fill={dim} stroke={metal}/>
  </g>;
}
export function Wheels({ x, y, space }: {x:number; y:number; space:number}) {
  return <g transform={`translate(${x} ${y})`} fill={dim} stroke={metal}>
    {[0,space].map(cx=><g key={cx}><circle cx={cx} r="10"/><circle cx={cx} r="4"/></g>)}
  </g>;
}
