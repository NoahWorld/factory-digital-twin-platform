import type { MachineArtProps } from "./art-types";
import { Board, Conveyor, Base, Cycle, Fan, Pulse, clamp, dim, metal, repeat, signal } from "./DrawingParts";

function Loader({ v, motion }: MachineArtProps) {
  const height = 54 * clamp(v.value * v.takt / Math.max(1, v.lead * 120));
  return <g>
    <Base/>
    <path d="M23 83V13H98V83h-9V22H32v61ZM18 13V7h86v6M40 78h42" stroke={metal} fill={dim}/>
    <path d="M37 24v47m47-47v47" strokeWidth="3"/>
    <path d={`M43 72v-${height}h35v${height}Z`} fill={signal} stroke="none" fillOpacity=".3"/>
    {repeat(9,i=><path key={i} d={`M42 ${70-i*6}h37`} stroke={i*6<height ? signal : metal} opacity={i*6<height ? 1 : .25}/>)}
    <Conveyor x={96} y={56} w={60} active={motion && v.value>0}/>
    {v.value>0 && <g><Cycle on={motion} x={10}/><Board x={100} y={47}/></g>}
    <path d="M12 41H5v18h7zM12 50h25M108 72h23m-6-5 6 5-6 5" stroke={metal}/>
    <rect x="111" y="15" width="30" height="24" rx="3" stroke={metal} fill={dim}/>
    <path d="M116 32v-4m7 4v-8m7 8V21" stroke={signal} strokeWidth="3"/>
  </g>;
}

function Spi({ v, motion }: MachineArtProps) {
  const height=38*clamp(.5*v.value/v.nominal);
  return <g>
    <Base/>
    <path d="M18 83V16h124v67h-10V25H28v58ZM42 16V8h76v8" fill={dim} stroke={metal}/>
    <path d="M33 78h94v5H33ZM54 76h52" strokeWidth="3"/>
    <path d={`M61 74v-${height}q19-4 38 0v${height}Z`} stroke={signal} fill={signal} fillOpacity=".25"/>
    <path d="M36 55h88M43 40v30m-4-15h8m-6-10h4m-4 20h4" stroke={metal} strokeDasharray="4 4"/>
    <g>
      <Cycle on={motion} x={36} time={3}/>
      <path d="M50 26h22v9H50zM56 35h10v6H56z" fill={dim}/>
      <path d="M59 41l-5 31h14l-5-31Z" fill="currentColor" opacity=".25"/>
      <path d="M61 41v31" strokeWidth="1"/>
    </g>
  </g>;
}

function Reflow({ v, motion }: MachineArtProps) {
  const running=motion && v.value>0;
  return <g>
    <Base/>
    <path d="M9 84V36l8-10h126l8 10v48ZM24 26V10h14v16m84 0V10h14v16M17 10h28M115 10h28" stroke={metal} fill={dim}/>
    {repeat(4,i=><g key={i} transform={`translate(${15+i*33} 0)`}>
      <rect y="34" width="30" height="30" rx="3" strokeOpacity=".65"/>
      <Fan x={15} y={49} size={.42} speed={running ? 2.6 : 0}/>
    </g>)}
    <Conveyor x={4} y={72} w={152} active={running}/>
    <path d="M18 68h124" stroke={metal} opacity=".5"/>
    <path d={"M18 68h" + 124*clamp(v.value * v.minTime / (v.zone * 60))} stroke={signal} strokeWidth="3"/>
  </g>;
}

function Aoi({ v, motion }: MachineArtProps) {
  const count=Math.min(12, v.value - v.falseCalls);
  return <g>
    <Base/>
    <path d="M20 84V14h61v9H30v61ZM50 24h32v13H50ZM56 37h20v12H56Z" fill={dim} stroke={metal}/>
    <path d="M58 49L39 73h54L74 49Z" fill="currentColor" opacity=".22"><Pulse on={motion}/></path>
    <path d="M67 50v17" strokeDasharray="2 3"/>
    <Board x={46} y={65}/>
    <Conveyor x={6} y={74} w={135} active={motion}/>
    <rect x="89" y="10" width="64" height="48" rx="4" stroke={metal} fill={dim}/>
    {repeat(12,i=><g key={i} transform={`translate(${98+i%4*13} ${19+Math.floor(i/4)*11})`}>
      <rect width="8" height="7" strokeWidth="1.2" stroke={i<count?signal:metal} opacity={i<count?1:.65}/>
      {i<count && <path d="M2 2l4 3m0-3L2 5" stroke={signal}/>}
    </g>)}
    <path d="M95 52h52M121 58v7h10" stroke={metal}/>
  </g>;
}

function Laser({v, motion}:MachineArtProps) {
  const ready=v.value<=v.last-v.first;
  return <g>
    <Base/>
    <path d="M124 84V12h15v72M61 15h63v12H61ZM41 10h45v24H41ZM51 34h25l-6 10H57Z" fill={dim} stroke={metal}/>
    <path d="M47 18h11m-11 4h11m-11 4h11M66 18h14v9H66Z"/>
    <path d="M17 80l14-19h72l11 19ZM16 84h100" fill={dim} stroke={metal}/>
    {repeat(16, i=><path key={i} d={`M${38+i*3} 67v8`} strokeWidth={1+((v.value+v.first)>>i&1)} opacity={.8}/>)}
    {ready && <path d="M63 44L38 71" stroke={signal} strokeWidth="2.2">
      {motion && <animate attributeName="d" values="M63 44L38 71;M63 44L83 71;M63 44L38 71" dur="2s" repeatCount="indefinite"/>}
    </path>}
    <circle cx="131" cy="50" r="4" fill={signal} stroke="none"/>
    <path d="M98 65l6 10h-12ZM98 69v1" stroke={signal}/>
  </g>;
}

function Unloader({v,motion}:MachineArtProps) {
  const fraction = v.value ? ((v.value-1)%v.slots+1)/v.slots : 0;
  const y=74-fraction*52;
  return <g>
    <Base/>
    <path d="M62 84V10h77v74h-10V19H72v65ZM143 21v57M138 24h12m-12 50h12" fill={dim} stroke={metal}/>
    {repeat(10,i=><path key={i} d={`M75 ${74-i*5.2}h51`} strokeWidth="3" stroke={fraction>i/10 ? signal : metal} opacity={fraction>i/10?1:.2}/>)}
    <path d="M34 82V19m-8 0h16M15 82h38" stroke={metal} strokeWidth="3"/>
    <g transform={`translate(0 ${y-1})`}>
      <Conveyor x={4} y={0} w={57} active={motion && fraction<1}/>
      {fraction<1 && <Board x={13} y={-9}/>}
      <path d="M146-4l-5 4 5 4" stroke={signal} strokeWidth="3"/>
    </g>
  </g>;
}

function Selective({v, motion}: MachineArtProps) {
  const sites=Math.min(8,v.value);
  return <g>
    <path d="M14 97h132m-125 0v8h10v-8m98 0v8h10v-8M17 43V11h125v32" stroke={metal}/>
    <path d="M7 44h146v6H7Z" fill={dim}/>
    {repeat(8,i=><g key={i} transform={`translate(${24+i*16} 0)`}>
      <path d="M0 55V35h8v20" stroke={metal}/>
      <path d="M-1 35v-8H9v8Z" fill={i<sites?signal:dim} stroke={i<sites?signal:metal}/>
    </g>)}
    <g>
      <Cycle on={motion&&sites>0} x={Math.min(4,Math.max(0,sites-1))*16} time={3}/>
      <path d="M12 92V72h64v20ZM22 72v-9l5-6h4l5 6v9" fill={dim} stroke={metal}/>
      <path d="M18 82h52M28 66v-9" strokeWidth="4" stroke={signal}/>
      <path d="M48 78v8m9-8v8"/>
    </g>
  </g>;
}

function Cutter({v,motion}:MachineArtProps) {
  const ready=v.life-v.value>=v.perBoard;
  return <g>
    <Base/>
    <path d="M22 84V12h116v72h-9V22H31v62ZM9 44h142v5H9Z" fill={dim} stroke={metal}/>
    {repeat(6,i=><path key={i} d={`M${46+i*12} 67V36h6v31M${45+i*12} 36v-6h8v6Z`} stroke={metal}/>)}
    <g><Cycle on={motion&&ready} x={12} time={1.5}/>
      <path d="M10 55h51l17 9H10Z" fill={dim}/></g>
    <g><Cycle on={motion&&ready} x={-12} time={1.5}/>
      <path d="M150 67H99l-17-9h68Z" fill={dim}/></g>
    <path d="M38 76h84" strokeWidth="4" opacity=".3"/>
    <path d={"M38 76h"+84*clamp(1-v.value/v.life)} stroke={signal} strokeWidth="4"/>
  </g>;
}

function Flux({v,motion}:MachineArtProps) {
  return <g>
    <path d="M11 96h137m-137 0V37h41v59M16 37v-9h31v9M31 28V13h72v11" fill={dim} stroke={metal}/>
    <path d={`M16 89h31V${88-40*clamp(v.value/Math.max(1,v.target))}H16Z`} fill={signal} fillOpacity=".3" stroke={signal}/>
    <path d="M73 23h60v9H73ZM78 32v9h8v-9m13 0v9h8v-9m13 0v9h8v-9" fill={dim}/>
    {v.value>0 && repeat(3,i=><path key={i} transform={`translate(${82+21*i} 41)`} d="M0 2v26M-2 2l-8 26M2 2l8 26" stroke={signal} strokeDasharray="2 5">
      {motion && <animate attributeName="stroke-dashoffset" from="0" to="-7" dur=".55s" repeatCount="indefinite"/>}
    </path>)}
    <path d="M62 72h82v4H62z"/>
    <Conveyor x={55} y={78} w={101} active={motion&&v.speed>0}/>
  </g>;
}

function Preheater({v,motion}:MachineArtProps) {
  const rise=clamp(.5+(v.value-v.entry)/Math.max(1,v.seconds*v.limit*2));
  return <g>
    <Base/>
    <path d="M14 84V30l16-17h100l16 17v54ZM19 30h122M34 20h18m56 0h18" fill={dim} stroke={metal}/>
    <path d="M25 38h110v33H25Z" opacity=".5"/>
    <path d="M31 45h8l4-4 5 8 5-8 5 8 5-8 5 8 5-8 5 8 5-8 5 8 5-8 5 8 5-8 5 8 5-8 5 4h10" stroke={signal}>
      <Pulse on={motion && v.value>v.entry}/>
    </path>
    <path d={`M32 66L128 ${68-16*rise}`} stroke={signal} strokeWidth="3"/>
    <Conveyor x={5} y={73} w={150} active={motion}/>
  </g>;
}
export const electronicsArt = {
  "smt-loader": Loader, "smt-spi": Spi, "smt-reflow": Reflow, "smt-aoi": Aoi, "smt-laser": Laser, "smt-unloader": Unloader,
  "tht-selective": Selective, "tht-cutter": Cutter, "tht-flux": Flux, "tht-preheater": Preheater,
};
