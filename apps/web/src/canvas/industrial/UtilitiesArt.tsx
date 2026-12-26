import type { MachineArtProps } from "./art-types";
import { Conveyor, Cycle, Fan, Pulse, Spin, clamp, dim, metal, repeat, signal } from "./DrawingParts";

function Weigher({v,motion}:MachineArtProps) {
  const h=21*clamp(v.value/30);
  return <g>
    <path d="M17 54v39h126V54M38 54v14l13 10h58l13-10V54M10 99h140" stroke={metal}/>
    <Conveyor x={5} y={42} w={150} active={motion&&v.speed>0}/>
    {v.value>0&&repeat(5,i=><path key={i} transform={`translate(${11+i*28} 40)`} d={`M0 0l9-${h}h8l9 ${h}Z`} fill={dim}/>)}
    <rect x="59" y="58" width="42" height="31" rx="4" fill={dim} stroke={metal}/>
    <path d="M65 78a15 15 0 0 1 30 0" strokeDasharray="2 4"/>
    <path d="M80 79V66" transform={`rotate(${150*h/21-75} 80 79)`} stroke={signal} strokeWidth="3"/>
  </g>;
}

function Merger({v,motion}:MachineArtProps) {
  const request=v.value&3;
  const route=v.value&4?0:request===3?v.priority:request;
  return <g>
    <path d="M6 16h55l38 30h55v20H99L61 96H6V76h47l24-20-24-20H6Z" stroke={metal} fill={dim}/>
    {[1,2].map(lane=><g key={lane} transform={lane===1?"":"translate(0 112) scale(1 -1)"}>
      <path d="M11 26h44l36 30" strokeDasharray="3 6" stroke={route===lane?signal:metal}>
        {motion&&route===lane&&<animate attributeName="stroke-dashoffset" from="0" to="-9" dur=".7s" repeatCount="indefinite"/>}
      </path>
      {request&lane?<rect x="24" y="20" width="19" height="12" rx="2" fill={dim}/>:null}
    </g>)}
    <path d="M96 56h52m-7-6 7 6-7 6" stroke={signal}/>
    {v.value&4?<rect x="112" y="49" width="24" height="14" fill={dim} stroke={signal}/>:null}
  </g>;
}

function Boiler({v,motion}:MachineArtProps) {
  const heat=clamp(v.value/v.rated);
  return <g>
    <path d="M23 90V33q0-14 14-14h70q14 0 14 14v57ZM27 90v11h18V90m54 0v11h18V90M14 102h123M31 19V8h21v11M84 19V9h58v10h-9V9" stroke={metal} fill={dim}/>
    <path d="M31 44h69V31h-7v42H81V31H69v42H57V31H45v42H33V31" opacity=".6"/>
    <path d="M110 35v43" stroke={metal} strokeWidth="6"/>
    <path d={"M110 78v-"+43*heat} stroke={signal} strokeWidth="5"/>
    <path d="M10 79h10V65H10ZM122 42h30v12h-30" stroke={metal}/>
    {v.value>0&&<path d="M45 78q-9-10 3-24l6 8q10-8 6-23 20 9 18 26l8-6q6 13-4 19Z" fill={dim} stroke={signal}>
      <Pulse on={motion}/>
    </path>}
  </g>;
}

function Blower({v,motion}:MachineArtProps) {
  return <g>
    <path d="M63 12h81v35h-39a43 43 0 1 1-42-35ZM139 7v45M29 101h85M48 97v4m42-13v13" fill={dim} stroke={metal}/>
    <Fan x={63} y={56} size={1.42} speed={v.value&&motion ? Math.max(.5,Math.min(8,1.8*v.reference/v.value)) : 0}/>
    <path d="M104 29h27m-7-6 7 6-7 6" stroke={signal}/>
    <path d={"M114 77h"+36*clamp(v.value/(1.5*v.reference))} strokeWidth="4" stroke={signal}/>
    <path d="M138 70v14" stroke={metal}/>
  </g>;
}

function Motor({v,motion}:MachineArtProps) {
  const speed = v.value && motion ? Math.max(.6,Math.min(8,1800/v.value)) : 0;
  return <g>
    <path d="M38 90v9h19v-9m35 0v9h19v-9M22 100h103M11 37l10-9h97l13 9v38l-13 11H21L11 75ZM42 27V11h43v16" fill={dim} stroke={metal}/>
    <path d="M22 29v55m14-55v55m74-55v55m20-35h23v14h-23M49 18h6m7 0h6m7 0h6"/>
    {repeat(7,i=><path key={i} d={`M43 ${35+i*7}h57`} stroke={metal} strokeWidth="3"/>)}
    <path d="M14 43h5m-5 8h5m-5 8h5m-5 8h5m57-16h19" strokeWidth="2.5"/>
    <g transform="translate(119 56)"><g>
      <Spin on={speed>0} time={speed}/>
      <path d="M-9 0h18M0-9V9" stroke={signal} strokeWidth="3"/>
    </g></g>
    <path d={"M44 86h"+58*clamp(v.value*v.pairs/(v.frequency*60))} stroke={signal} strokeWidth="4"/>
  </g>;
}

function Inverter({v,motion}:MachineArtProps) {
  const full=Math.max(1,v.value,v.setpoint);
  return <g>
    <path d="M38 12h84v88H38ZM43 12V6h74v6M43 100v6h74v-6" stroke={metal} fill={dim}/>
    {repeat(4,i=><path key={i} d={`M${47+i*19} 19h9m-9 73h9`} stroke={metal}/>)}
    <path d="M46 27h68v32H46Z" stroke={metal}/>
    <path d={`M52 54v-${21*v.value/full}H77L95 ${54-21*v.setpoint/full}h13`} stroke={signal} strokeWidth="3">
      <Pulse on={motion&&v.value!==v.setpoint}/>
    </path>
    <path d="M51 78l5-7 5 7M71 71l5 7 5-7"/>
    <circle cx="102" cy="74" r="9" stroke={metal}/>
    <path d="M102 74v-6" transform={`rotate(${v.value/full*180-90} 102 74)`}/>
  </g>;
}

function Gate({v,motion}:MachineArtProps) {
  const h=[34,67,4,34][v.value&3];
  return <g>
    <path d="M20 100V11h120v89h-10V25H30v75ZM13 100h134M25 19h110" stroke={metal} fill={dim}/>
    <rect x="31" y="26" width="98" height={h} fill={dim}/>
    {repeat(Math.floor(h/7),i=><path key={i} d={`M33 ${30+i*7}h94`} stroke={metal} opacity=".75"/>)}
    <path d={`M31 ${26+h}h98`} strokeWidth="4" stroke={signal}/>
    <path d="M91 16h18" stroke={signal} strokeWidth="3"><Pulse on={motion&&!!(v.value&4)}/></path>
    {[1,2].map((bit,i)=><circle key={bit} cx="145" cy={87-54*i} r="4" stroke={metal} fill={v.value&bit?signal:dim}/>)}
  </g>;
}

function Silo({v,motion}:MachineArtProps) {
  const h=64*clamp(1-v.value/v.height);
  return <g>
    <path d="M36 84V17L73 7h14l37 10v67l-37 7H73ZM39 88v17h7V89m68 0v16h7V85M18 105h124M73 91v9h14v-9" fill={dim} stroke={metal}/>
    <rect x="41" y={82-h} width="78" height={h} fill={signal} fillOpacity=".27" stroke="none"/>
    <path d={`M41 ${82-h}h78M79 17v${64-h}`} stroke={signal} strokeDasharray="4 3"><Pulse on={motion&&h>0}/></path>
    <path d="M36 17h88M36 84h88M74 12h12M24 23v74m106-74v74" stroke={metal}/>
    {repeat(8,i=><path key={i} d={`M24 ${28+i*9}h11m94 0h${i%2?6:11}`} stroke={metal}/>)}
  </g>;
}

function Crane({v,motion}:MachineArtProps) {
  const x=18+99/(1+v.value/10), y=8+65*clamp(1-1/(1+v.rise/4));
  return <g>
    <path d="M6 102h148M6 10h148M11 11v89m23-89v89m23-89v89m23-89v89m23-89v89m23-89v89m23-89v89M11 32h138M11 55h138M11 78h138" stroke={metal} opacity=".5"/>
    <g transform={`translate(${x} 0)`}>
      <path d="M0 11h9v90H0ZM-4 11h17m-17 88h17" fill={dim}/>
      <g transform={`translate(0 ${y})`}>
        <path d="M11 4h19v17H11ZM8 22h26v4H8Z" fill={dim} stroke={signal}/>
        <path d="M20 4v8M2 15h5" stroke={signal}><Pulse on={motion&&v.value+v.rise>0}/></path>
      </g>
    </g>
  </g>;
}

function Watt({v,motion}:MachineArtProps) {
  const digits = String(Math.floor(v.value)).padStart(7,"0");
  return <g>
    <rect x="11" y="15" width="138" height="82" rx="5" stroke={metal} fill={dim}/>
    {repeat(7,i=><g key={i} transform={`translate(${20+i*17} 30)`}>
      <rect width="15" height="20" rx="1" stroke={metal} strokeWidth="1"/>
      <text x="7.5" y="15" fontSize="14" fontFamily="monospace" textAnchor="middle" stroke="none" fill={signal}>{digits[i]}</text>
    </g>)}
    <path d="M23 68h58m-58 8h58m-58 8h24M115 65l-7 8h8l-5 9"/>
    <circle cx="112" cy="73" r="14" stroke={metal}/>
    <circle cx="135" cy="83" r="4" stroke={signal} fill={signal}><Pulse on={motion&&v.value>v.previous}/></circle>
  </g>;
}

function Thermocouple({v,motion}:MachineArtProps) {
  const fraction=clamp((v.value+v.offset-v.low)/(v.high-v.low));
  return <g>
    <path d="M44 7h38v76H44ZM50 83v12h26V83M58 95v10h10V95M79 33h16v33H79" stroke={metal} fill={dim}/>
    <path d="M58 73V16" stroke={metal} strokeWidth="8"/>
    <path d={"M58 73v-"+57*fraction} stroke={signal} strokeWidth="6" strokeLinecap="butt"/>
    {repeat(9,i=><path key={i} d={`M67 ${16+i*7}h${i%2?4:8}`} strokeWidth="1.4"/>)}
    <path d="M95 43h23q15 0 15 12v27q0 13-13 13h-16m-9-40h17q9 0 9 8v13q0 7-8 7h-9" stroke={metal}/>
    <path d="M105 83h-9v12h9" stroke={signal} strokeWidth="3"><Pulse on={motion&&(fraction===0||fraction===1)}/></path>
  </g>;
}

function Flow({v,motion}:MachineArtProps) {
  const time=Math.max(.6,Math.min(10,100*v.seconds/Math.max(v.value,.01)));
  return <g>
    <path d="M6 57h148v34H6ZM19 49v50m120-50v50M29 49v50m100-50v50M74 49V35h12v14" stroke={metal} fill={dim}/>
    <circle cx="80" cy="74" r="27" stroke={metal} fill={dim}/>
    <g transform="translate(80 74)"><g>
      <Spin on={motion&&v.value>0} time={time}/>
      {repeat(6,i=><path key={i} transform={`rotate(${i*60})`} d="M0-3l-5-17h10Z" fill={signal} fillOpacity=".4" stroke={signal}/>)}
    </g></g>
    <rect x="50" y="10" width="60" height="26" rx="3" stroke={metal} fill={dim}/>
    <path d="M56 29h6V18h8v11h9V18h8v11h9V18h7" stroke={signal}><Pulse on={motion&&v.value>0}/></path>
    <g><Cycle on={motion&&v.value>0} x={5}/>
      <path d="M34 67l8 7-8 7m74-14 8 7-8 7"/>
    </g>
  </g>;
}

export const utilitiesArt = {
  "convey-weigher": Weigher, "convey-merger": Merger, "fluid-boiler": Boiler, "fluid-blower": Blower,
  "act-motor": Motor, "act-inverter": Inverter, "act-gate": Gate, "stock-silo": Silo, "stock-crane": Crane,
  "meter-watt": Watt, "meter-thermocouple": Thermocouple, "meter-flow": Flow,
};
