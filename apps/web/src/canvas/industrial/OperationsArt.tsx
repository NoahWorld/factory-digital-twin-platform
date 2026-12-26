import type { MachineArtProps } from "./art-types";
import { Board, Conveyor, Base, Cycle, Fan, Pulse, Wheels, clamp, dim, metal, repeat, signal } from "./DrawingParts";

function Dispenser({v,motion}:MachineArtProps) {
  const usable = Math.max(0,v.value-v.dead);
  const level = 29*clamp(usable*1000/(v.shot*500));
  return <g>
    <Base/>
    <path d="M24 84V12h105v72h-10V21H34v63ZM39 78h75v6H39Z" stroke={metal} fill={dim}/>
    <g>
      <Cycle on={motion&&usable*1000>=v.shot} x={36} time={4}/>
      <path d="M50 11h19v40l-6 8v6h-7v-6l-6-8ZM45 11V6h29v5Z" fill={dim}/>
      <path d={`M53 50h13v-${level}H53Z`} stroke="none" fill={signal}/>
      <path d="M42 23h7m-4 7h4m-7 7h7m-4 7h4" stroke={metal}/>
      {usable*1000>=v.shot && <circle cx="60" cy="69" r="2" fill={signal} stroke={signal}>
        {motion&&<animate attributeName="cy" values="67;74;74" dur=".7s" repeatCount="indefinite"/>}</circle>}
    </g>
    <path d="M50 76h55" stroke={signal} strokeWidth="3" strokeDasharray="2 6"/>
    <path d="M125 29h15v21h-15z" fill={dim}/>
    <path d="M129 35h7m-7 5h4" stroke={signal}/>
  </g>;
}

function Welder({v,motion}:MachineArtProps) {
  const on = v.value*v.voltage>0;
  return <g>
    <path d="M7 99h146M12 98V87h44v11M19 87l6-21h18l6 21M76 93h73v6H76" fill={dim} stroke={metal}/>
    <path d="M22 63L42 18l17 4-16 47Zm35-53 61 18-3 15-60-16Z" fill={dim}/>
    {[[33,66,14],[53,20,14],[116,36,10]].map(([x,y,r])=><g key={x}>
      <circle cx={x} cy={y} r={r} fill={dim} stroke={metal}/><circle cx={x} cy={y} r={r/2}/></g>)}
    <path d="M113 46l-7 15 9 4 8-20M109 64l-8 14M77 86h21l4 5 4-5h40" stroke={metal} strokeWidth="4"/>
    {on && <g stroke={signal}>
      <path d="M101 79v6" strokeWidth="4"/>
      <path d="M92 77l-9-10m9 16-15-3m33-4 8-8m-6 14 18-6">
        <Pulse on={motion}/>
      </path>
    </g>}
    <path d={"M69 12h"+65*clamp(v.value/250)} strokeWidth="4" stroke={signal}/>
  </g>;
}

function Labeler({v,motion}:MachineArtProps) {
  const shift = 14*Math.max(-1,Math.min(1,(v.value-v.pitch)*v.batch / Math.max(v.limit,.01)));
  return <g>
    <Base/>
    <path d="M18 83V35L36 19h83v41M26 83V39l11-10h63" stroke={metal} fill={dim}/>
    <circle cx="40" cy="30" r="24" fill={dim}/>
    <circle cx="40" cy="30" r="16" strokeWidth="7" stroke={metal} strokeDasharray="13 4"/>
    <circle cx="40" cy="30" r="6"/>
    <path d="M40 6h62q13 0 13 13v9M39 54h41l21-22" stroke={metal}/>
    <circle cx="106" cy="29" r="12" fill={dim}/>
    <path d="M74 54l15 8h-29Z" fill={dim}/>
    <path d="M23 73h54m25 0h41" stroke={metal}/>
    <Conveyor x={10} y={74} w={140} active={motion&&v.value>0}/>
    <g transform={`translate(${shift} 0)`}>
      <path d="M67 66h24v6H67Z" fill={signal} stroke={signal}/>
    </g>
    <path d="M79 63v11M123 47h14v17h-14z" stroke={metal}/>
  </g>;
}

function Packer({v,motion}:MachineArtProps) {
  const filled = clamp(v.value/(v.perLayer*v.layers));
  return <g>
    <path d="M13 94V14h134v80h-10V22H23v72Z" stroke={metal} fill={dim}/>
    <path d="M60 9h40v21H60Z" fill={dim}/>
    <g><Cycle on={motion&&filled>0&&filled<1} y={9}/>
      <path d="M75 30v12h10V30m-21 24V42h32v12" stroke={metal} strokeWidth="3"/>
      <rect x="69" y="45" width="22" height="10" fill={dim}/>
    </g>
    <path d="M27 52l12 11v30h82V63l12-11M39 63h82" stroke={metal}/>
    <path d={`M44 90h72v-${24*filled}H44Z`} fill={signal} fillOpacity=".38" stroke={signal}/>
    <path d="M62 64v27m36-27v27M40 78h80" stroke={metal} opacity=".5"/>
    <Conveyor x={6} y={94} w={148} active={motion&&filled===1}/>
  </g>;
}

function Flasher({v,motion}:MachineArtProps) {
  const ratio=v.value/v.image;
  return <g>
    <rect x="9" y="14" width="142" height="84" rx="8" stroke={metal} fill={dim}/>
    <path d="M17 20h14m-7 6v21m-7 0h18M17 84h10V69h9m85-37h18V20m-17 33h11v25h12M89 88h35" opacity=".6"/>
    <g transform="translate(81 56)">
      {repeat(4,i=><g key={i} transform={`rotate(${90*i})`} stroke={metal}>
        {repeat(7,j=><path key={j} d={`M${j*8-24}-27v-7`} strokeWidth="3"/>)}</g>)}
      <rect x="-28" y="-28" width="56" height="56" rx="4"/>
      <path d="M-20-12h40M-20 3h40" strokeWidth="6" opacity=".25"/>
      <path d={`M-20-12h${40*ratio}M-20 3h${40*v.verified/v.image}`} strokeWidth="6" strokeLinecap="butt" stroke={signal}/>
      <path d="M-20 18h2m7 0h2m7 0h2m7 0h2m7 0h2" strokeWidth="3" stroke={signal}><Pulse on={motion&&v.value>0&&v.verified<v.image}/></path>
    </g>
    <circle cx="27" cy="59" r="5" fill={signal} stroke="none"/>
  </g>;
}

function Power({v,motion}:MachineArtProps) {
  const angle=-72+144*clamp(v.value/(v.budget*1.25));
  return <g>
    <rect x="7" y="16" width="146" height="82" rx="5" fill={dim} stroke={metal}/>
    <rect x="17" y="25" width="84" height="48" rx="4"/>
    <path d="M24 63a35 35 0 0 1 70 0" stroke={metal} strokeWidth="5" strokeDasharray="1 8" strokeLinecap="butt"/>
    <path d="M59 64V37" transform={`rotate(${angle} 59 64)`} stroke={signal} strokeWidth="3"/>
    <circle cx="59" cy="64" r="4" stroke={signal} fill={dim}/>
    {repeat(3,i=><path key={i} d={`M${20+i*27} 83h17`} stroke={metal} strokeWidth="4"/>)}
    <path d="M112 27h30v57h-30Z"/>
    <path d="M131 36l-14 21h10l-5 16 15-23h-10Z" fill={signal} stroke={signal}><Pulse on={motion&&v.value>v.budget}/></path>
  </g>;
}

function Airflow({v,motion}:MachineArtProps) {
  const speed=motion&&v.value>0?Math.max(.5,Math.min(6,4/v.value)):0;
  return <g>
    <path d="M11 16h69l48 17h19v46h-19L80 96H11ZM17 21v70M80 16v80M123 32v48" fill={dim} stroke={metal}/>
    <Fan x={47} y={56} speed={speed}/>
    <path d="M86 38l38 7h28M86 56h66M86 74l38-7h28" stroke={signal} strokeDasharray="7 6" opacity={v.value?1:.25}>
      {speed>0 && <animate attributeName="stroke-dashoffset" from="0" to="-26" dur={speed+"s"} repeatCount="indefinite"/>}
    </path>
    <path d="M145 39l8 6-8 6m0 10 8 6-8 6M23 96v8h44v-8" stroke={metal}/>
  </g>;
}

function Lifter({v,motion}:MachineArtProps) {
  // Map the specified support contact to the same height for any stroke setting.
  const travel=v.value<=v.seat && v.seat>0
    ? -10*(1-v.value/v.seat) : 24*clamp((v.value-v.seat)/(v.stroke-v.seat));
  const top=56-travel;
  return <g>
    <path d="M9 102V56h9v46M142 102V56h9v46M4 103h150" stroke={metal}/>
    <path d={`M39 75L121 ${top+5}M121 75L39 ${top+5}`} stroke={metal} strokeWidth="3"/>
    <path d="M24 75h112l6 10v11H18V85Z" fill={dim}/>
    <path d="M35 84h42m16 0h15" strokeWidth="4" stroke={signal}><Pulse on={motion&&v.value>v.seat}/></path>
    <Wheels x={42} y={94} space={76}/>
    <g transform={`translate(0 ${Math.min(56,top)})`}>
      <path d="M9 0v-8h142v8Z" stroke={metal} fill={dim}/>
      {repeat(3,i=><path key={i} d={`M${22+40*i}-8v-17h36v17m-18-17v8`} fill={dim}/>)}
    </g>
    <g transform={`translate(0 ${top})`}>
      <path d="M30 0h100v6H30Z" stroke={signal} fill={dim}/>
    </g>
  </g>;
}

function Forklift({v,motion}:MachineArtProps) {
  const shift=23*clamp(v.reach/1200);
  return <g>
    <path d="M10 87V53h30l8-29h28l6 37v26ZM16 60h21v9H16ZM48 52l6-21h15l5 21Z" stroke={metal} fill={dim}/>
    <path d="M17 77h47M45 60h12M58 13v10"/>
    <path d="M54 13h8V7h-8Z" fill={signal} stroke={signal}><Pulse on={motion && v.value>0}/></path>
    <path d="M85 93V10h8v73h60V89H93" stroke={metal} fill={dim} strokeWidth="3"/>
    <Wheels x={26} y={90} space={46}/>
    {v.value>0 && <g transform={`translate(${96+shift} 83)`}>
      <path d="M0-5v-32h33v32ZM16-37v11" fill={dim}/>
      <path d="M-3-5h39v4H-3Z" stroke={metal} fill={dim}/>
      <path d="M16-22v12m-5-5 5 5 5-5" stroke={signal}/>
    </g>}
  </g>;
}

function Dock({v,motion}:MachineArtProps) {
  return <g>
    <path d="M9 92h56V69l-9-10H14L9 69Zm6-33V35h41v24M35 35v11" fill={dim} stroke={metal}/>
    <Wheels x={22} y={91} space={30}/>
    <Conveyor x={84} y={53} w={70} active={motion && v.value===7}/>
    <path d="M94 64v32h9V64m32 0v32h9V64M86 98h66M66 53h14M74 48l6 5-6 5" stroke={metal}/>
    <path d="M27 17h106" opacity=".4"/>
    {repeat(4,i=><g key={i} transform={`translate(${29+34*i} 17)`}>
      <circle r="9" fill={dim}/>
      {v.value&(1<<i)?<path d="M-4 0l3 4 6-8" stroke={signal} strokeWidth="3"/>:null}
    </g>)}
    <path d="M67 81h14" stroke={signal} strokeWidth="3"><Pulse on={motion&&v.value>0&&v.value!==15}/></path>
  </g>;
}

function Swap({v,motion}:MachineArtProps) {
  return <g>
    <path d="M10 104V10h97v94ZM6 104h148M114 21h27v47h-27M129 69v11m-7 0h14v10h-14z" stroke={metal} fill={dim}/>
    <path d="M132 27l-12 18h8l-5 15 13-19h-8Z" fill={signal} stroke={signal}><Pulse on={motion&&!!v.queue}/></path>
    {repeat(6,i=><g key={i} transform={`translate(${19+i%2*43} ${20+28*Math.floor(i/2)})`}>
      <path d="M0 0h32v18H0ZM32 5h4v8h-4"/>
      {v.value&(1<<i)?<path d="M5 5v8m7-8v8m7-8v8m7-8v8" strokeWidth="4" stroke={signal}/>:null}
    </g>)}
  </g>;
}

function Cache({v,motion}:MachineArtProps) {
  return <g>
    <path d="M28 98V10h104v88M16 104h128V99H16Z" stroke={metal} fill={dim}/>
    {repeat(8,i=><g key={i} transform={`translate(0 ${94-i*10})`}>
      <path d="M34 0h91M18-2h6M136-2h6" stroke={metal}/>
      {v.value&(1<<i)?<path d="M46-4h68" strokeWidth="4" strokeLinecap="butt"/>:
        <path d="M46-4h68" stroke={signal} strokeDasharray="4 5"><Pulse on={motion}/></path>}
    </g>)}
    <path d={`M150 95h4v-${10*v.batch}h-4`} stroke={signal}/>
  </g>;
}

function Shuttle({v,motion}:MachineArtProps) {
  return <g>
    <path d="M44 104V9h72v95M51 104V16h58v88M37 104h86" stroke={metal} fill={dim}/>
    <path d="M64 20v78m33-78v78" strokeDasharray="3 4"/>
    <Conveyor x={4} y={89} w={41} active={false}/>
    <Conveyor x={115} y={42} w={41} active={false}/>
    <g>
      <Cycle on={motion&&v.value>0} y={-47} time={Math.max(2,Math.min(8,v.value/12))}/>
      <Board x={60} y={80}/><path d="M52 89h56v7H52Z" fill={dim} stroke={signal}/>
    </g>
    <path d="M23 72V30m-7 8 7-8 7 8m-14 26 7 8 7-8" stroke={signal}/>
  </g>;
}

function Turner({v,motion}:MachineArtProps) {
  return <g transform="translate(80 56)">
    <circle r="44" fill={dim} stroke={metal}/>
    <circle r="39" strokeDasharray="2 9"/>
    <g transform={"rotate("+v.target+")"} stroke={signal}>
      <path d="M-6-52 0-44 6-52Z" fill={signal}><Pulse on={motion}/></path>
    </g>
    <g transform={"rotate("+v.value+")"}>
      <path d="M-18-32h36v64h-36Z" fill={dim}/>
      {repeat(6,i=><rect key={i} x="-14" y={i*9-25} width="28" height="5" rx="2" stroke={metal}/>)}
      <path d="M0 12v-25m-7 7 7-7 7 7" stroke={signal} strokeWidth="4"/>
    </g>
  </g>;
}

export const operationsArt = {
  "assembly-dispenser": Dispenser, "assembly-welder": Welder, "assembly-labeler": Labeler, "assembly-packer": Packer,
  "server-flasher": Flasher, "server-power": Power, "server-airflow": Airflow,
  "agv-lifter": Lifter, "agv-forklift": Forklift, "agv-dock": Dock, "agv-swap": Swap,
  "transfer-cache": Cache, "transfer-shuttle": Shuttle, "transfer-turner": Turner,
};
