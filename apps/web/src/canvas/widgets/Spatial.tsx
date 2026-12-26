import { Select } from "../../components/Select";
import { useId, useState, type ReactNode } from "react";
import type { WidgetViewProps } from "./view-types";
import "./operations.css";

// Imported plant plans use a top-left origin. Work in canvas pixels so labels and radii remain undistorted.
type V = WidgetViewProps;
type Point = [number, number];
type MapBox = {w:number; h:number; x:(v:number)=>number; y:(v:number)=>number};
const round=(x:number)=>Number(x.toFixed(2));
const mix=["var(--w-accent)","#6bd4b5","#eab66c","#b4a2f3","#ec8f9e","#67b8d7"];
const tone=(i:number)=>mix[i%mix.length];
const clamp=(a:number,low:number,high:number)=>Math.max(low,Math.min(high,a));
function plane({width,height}:V):MapBox {
  const w=width,h=height-38;
  return {w,h,x:v=>14+(w-28)*v/100,y:v=>12+(h-24)*v/100};
}
function metric(p:V,coords:Point[]) {
  const {w,h}=plane(p);
  const xs=coords.map(([x])=>x),ys=coords.map(([,y])=>y);
  const x0=Math.min(...xs),y0=Math.min(...ys);
  const spanX=Math.max(...xs)-x0,spanY=Math.max(...ys)-y0;
  const k=Math.min((w-32)/(spanX||1),(h-30)/(spanY||1));
  return {w,h,k,x:(v:number)=>(w-spanX*k)/2+(v-x0)*k,y:(v:number)=>(h-spanY*k)/2+(v-y0)*k};
}
function Marker({at:[x,y],selected,caption,dot=4,color=tone(0),box}:{at:Point;selected:boolean;caption:string;dot?:number;color?:string;box:MapBox}){
  return <g><title>{caption}</title>
    <circle cx={x} cy={y} r={dot} fill={color} fillOpacity={selected ? .95:.56} stroke={selected?"var(--w-text)":color} strokeWidth={selected?2:1}/>
    {selected && <text x={clamp(x,56,box.w-56)} y={y<31?y+21:y-13}>{caption.length>10?caption.slice(0,9)+"…":caption}</text>}
  </g>;
}
function Frame({p,index,setIndex,info,children,slider=false}:{p:V;index:number;setIndex:(i:number)=>void;info:string;children:ReactNode;slider?:boolean}){
  const {w,h}=plane(p);
  return <div className="spatial-widget">
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={p.rows[index][0]+" · "+info}>
      {children}
    </svg>
    <div className="spatial-footer">
      {slider ? <input type="range" min={0} max={p.rows.length-1} value={index} disabled={!p.interactive} aria-label="查看轨迹位置"
        onChange={e=>setIndex(e.target.valueAsNumber)}/> :
        <Select aria-label="选择位置" disabled={!p.interactive} value={index} onValueChange={value=>setIndex(Number(value))}>
          {p.rows.map((r,i)=><option key={i} value={i}>{r[0]}</option>)}
        </Select>}
      <span title={info}>{info}</span>
    </div>
  </div>;
}
const pos=(row:string[],box:MapBox):Point=>[box.x(+row[1]),box.y(+row[2])];
const rowXY=(r:string[]):Point=>[+r[1],+r[2]];
function pointList(s:string):Point[] {
  // Only numeric pairs are accepted. Do not forward user-supplied text to the SVG attributes.
  const pairs=s.split(/\s+/).map(token=>token.split(/[,，]/));
  if(pairs.length<3 || pairs.some(parts=>parts.length!==2 || parts.some(t=>!/^\d+(?:\.\d+)?$/.test(t) || +t>100))) return [];
  return pairs.map(([x,y])=>[+x,+y]);
}
function Zones(p:V){
  const [index,setIndex]=useState(0),{x,y}=plane(p);
  const peak=Math.max(...p.rows.map(r=>+r[2]),1);
  const shapes=p.rows.map(r=>pointList(r[1]));
  const bad=shapes.findIndex(list=>!list.length);
  return <Frame {...{p,index,setIndex}} info={bad>=0?"第 "+(bad+1)+" 行需至少三对 0–100 坐标，如 0,0 50,5 20,60":"区域指标 "+p.rows[index][2]}>
    {shapes.map((points,i)=>points.length>0&&<polygon key={i} points={points.map(([a,b])=>x(a)+","+y(b)).join(" ")}
      fill="var(--w-accent)" fillOpacity={.11+.78*+p.rows[i][2]/peak} stroke={i===index?"var(--w-text)":"var(--w-accent)"}
      strokeWidth={i===index?2:1} onClick={()=>p.interactive && setIndex(i)}>
      <title>{p.rows[i][0]} · {p.rows[i][2]}</title></polygon>)}
  </Frame>;
}
function Migration(p:V){
  const [index,setIndex]=useState(0),box=plane(p),id=useId();
  const max=Math.max(...p.rows.map(r=>+r[5]),1);
  return <Frame {...{p,index,setIndex}} info={"流量 "+p.rows[index][5]}>
    <defs><marker id={id} markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto" markerUnits="userSpaceOnUse">
      <path d="M0 0L9 4.5L0 9Z" fill="var(--w-text)"/></marker></defs>
    {p.rows.map((r,i)=>{
      const [a,b]=pos(r,box),x=box.x(+r[3]),y=box.y(+r[4]);
      const d="M"+a+" "+b+"Q"+((a+x)/2+(y-b)*.16)+" "+clamp((b+y)/2-(x-a)*.25,1,box.h-1)+" "+x+" "+y;
      return <g key={i} opacity={i===index?1:.6} onClick={()=>p.interactive&&setIndex(i)}>
        <title>{r[0]} · {r[5]}</title>
        <path d={d} fill="none" stroke={tone(i)} strokeWidth={1+5*+r[5]/max} markerEnd={"url(#"+id+")"}/>
        <circle cx={a} cy={b} r="4" fill={tone(i)} stroke="var(--w-bg)"/>
      </g>;
    })}
  </Frame>;
}
function Trail(p:V){
  const [index,setIndex]=useState(p.rows.length-1),box=metric(p,p.rows.map(rowXY));
  const pts=p.rows.map(r=>pos(r,box)),metres=p.rows.slice(1,index+1).reduce((s,r,i)=>s+Math.hypot(+r[1]-+p.rows[i][1],+r[2]-+p.rows[i][2]),0);
  return <Frame {...{p,index,setIndex}} slider info={p.rows[index][0]+" · 累计 "+round(metres)+" m"}>
    <polyline points={pts.join(" ")} fill="none" stroke="var(--w-muted)" strokeDasharray="5 5"/>
    <polyline points={pts.slice(0,index+1).join(" ")} fill="none" stroke={tone(0)} strokeWidth="3"/>
    {pts.map((at,i)=><Marker key={i} box={box} at={at} selected={i===index} caption={p.rows[i][0]}/>)}
  </Frame>;
}
function Bubbles(p:V){
  const [index,setIndex]=useState(0),box=plane(p);
  const total=p.rows.reduce((s,r)=>s+ +r[3],0),peak=Math.max(...p.rows.map(r=>+r[3]),1);
  return <Frame {...{p,index,setIndex}} info={p.rows[index][3]+" · 占比 "+(total?round(100*+p.rows[index][3]/total)+"%":"—")}>
    {p.rows.map((r,i)=><g key={i} onClick={()=>p.interactive&&setIndex(i)}>
      <Marker box={box} at={pos(r,box)} caption={r[0]} selected={i===index}
        dot={Math.max(2,Math.sqrt(+r[3]/peak)*Math.min(36,box.h*.17))} color={tone(i)}/>
    </g>)}
  </Frame>;
}
function Cells({p,density}:{p:V;density:boolean}){
  const [index,setIndex]=useState(0),box=plane(p);
  const count=32,across=box.w/count,down=Math.max(6,Math.min(24,Math.round(box.h/across)));
  const pts=p.rows.map(r=>pos(r,box)),depth=box.h/down;
  const cells=Array.from({length:count*down},(_,i)=>{
    const x=i%count*across,y=Math.floor(i/count)*depth;
    let score=0,nearest=0,min=Infinity;
    pts.forEach(([u,v],j)=>{
      const d=(x+across/2-u)**2+(y+depth/2-v)**2;
      if(d<min){min=d;nearest=j}
      if(density)score+=Number(p.rows[j][3])*Math.exp(-d/(.04*box.h**2));
    });
    return {score,x,y,nearest};
  });
  const high=Math.max(...cells.map(c=>c.score),1);
  const picked=pts[index];
  return <Frame {...{p,index,setIndex}} info={density?"热点权重 "+p.rows[index][3]:"最近服务范围约 "+round(100*cells.filter(c=>c.nearest===index).length/cells.length)+"%"}>
    {cells.map(({score,x,y,nearest},i)=>
      <rect key={i} x={x} y={y} width={across} height={depth} fill={density?(score/high>.7?"#ffbc5f":tone(0)):tone(nearest)}
        opacity={density ? .05+.87*score/high:nearest===index ? .55:.16} />)}
    {pts.map((at,i)=><circle key={i} cx={at[0]} cy={at[1]} r={3.5} fill={tone(i)} onClick={()=>p.interactive&&setIndex(i)}/>)}
    <Marker at={picked} caption={p.rows[index][0]} box={box} selected/>
  </Frame>;
}
function Fences(p:V){
  const [index,setIndex]=useState(0);
  const box=metric(p,p.rows.flatMap(r=>{
    const [x,y,d]=r.slice(3).map(Number);
    return [rowXY(r),[x-d,y-d],[x+d,y+d]] as Point[];
  }));
  const checked=p.rows.map((r,i)=>{
    const [x,y,d]=r.slice(3).map(Number),distance=Math.hypot(+r[1]-x,+r[2]-y);
    return {x:box.x(x),y:box.y(y),r:box.k*d,delta:distance-d,at:pos(r,box),label:r[0],i};
  });
  const pick=checked[index];
  return <Frame {...{p,index,setIndex}} info={(pick.delta>0?"越界 ":"界内余量 ")+round(Math.abs(pick.delta))+" m · 共 "+checked.filter(v=>v.delta>0).length+" 个越界"}>
    <circle cx={pick.x} cy={pick.y} r={pick.r} fill={tone(1)} fillOpacity=".14" stroke={tone(1)} strokeDasharray="6 3"/>
    <line x1={pick.x} y1={pick.y} x2={pick.at[0]} y2={pick.at[1]} stroke="var(--w-muted)"/>
    {checked.map(({at,label,i,delta})=><Marker key={i} box={box} at={at} caption={label} selected={i===index} color={delta>0?"#ff8176":tone(1)}/>)}
  </Frame>;
}
function Topology(p:V){
  const [index,setIndex]=useState(0),box=plane(p);
  const selected=p.rows[index][0];
  const pts=new Map(p.rows.map(r=>[r[0],pos(r,box)]));
  const inputs=p.rows.filter(r=>r[3]===selected).length,outputs=p.rows.filter(r=>r[0]===selected&&pts.has(r[3])).length;
  const missing=p.rows.filter(r=>!pts.has(r[3])&&r[3]!=="终点").length;
  return <Frame {...{p,index,setIndex}} info={"上游 "+inputs+" · 下游 "+outputs+(missing?" · 缺少 "+missing+" 个目标":"")}>
    {p.rows.map(([label,,,next],i)=>{
      const [x,y]=pts.get(label)!,target=pts.get(next);
      if(!target)return null;
      const dx=target[0]-x,dy=target[1]-y;
      const color=label===selected?tone(1):next===selected?tone(2):"var(--w-line)";
      return <g key={i}><line x1={x} y1={y} x2={target[0]} y2={target[1]} stroke={color} strokeWidth="2"/>
        <path transform={`translate(${x+dx*.67} ${y+dy*.67}) rotate(${Math.atan2(dy,dx)*180/Math.PI})`} d="M-6 -5L4 0L-6 5Z" fill={color}/></g>;
    })}
    {Array.from(pts,([label,at])=><g key={label} onClick={()=>p.interactive&&setIndex(p.rows.findIndex(r=>r[0]===label))}>
      <Marker box={box} at={at} dot={8} caption={label} selected={label===selected}/>
      {label!==selected && <text x={clamp(at[0],30,box.w-30)} y={at[1]<32?at[1]+21:at[1]-14}>{label.slice(0,5)}</text>}
    </g>)}
  </Frame>;
}
function Vectors(p:V){
  const [index,setIndex]=useState(0),box=plane(p),peak=Math.max(...p.rows.map(r=>+r[4]),1);
  return <Frame {...{p,index,setIndex}} info={"角度 "+p.rows[index][3]+"° · 速度 "+p.rows[index][4]}>
    {p.rows.map((r,i)=>{
      const [x,y]=pos(r,box),d=+r[4]/peak,len=10+d*Math.min(42,box.h*.21);
      return <g key={i} transform={`translate(${x} ${y}) rotate(${+r[3]%360})`} onClick={()=>p.interactive&&setIndex(i)}>
        <title>{r[0]} · {r[4]}</title>
        <circle r="4" fill={i===index?"var(--w-text)":tone(0)}/>
        {d>0&&<path d={`M0 0H${len}m-6 -4l6 4-6 4`} fill="none" stroke={i===index?"var(--w-text)":tone(0)} strokeWidth="2.5"/>}
      </g>;
    })}
  </Frame>;
}
function Layout(p:V){
  const [index,setIndex]=useState(0);
  const items=p.rows.map(([name,x,y,w,h])=>({name,x:+x,y:+y,w:+w,h:+h}));
  const box=metric(p,[[0,0],...items.map(b=>[b.x+b.w,b.y+b.h] as Point)]);
  const cur=items[index];
  const hit=(b:typeof cur)=>b!==cur && Math.min(b.x+b.w,cur.x+cur.w)>Math.max(b.x,cur.x) && Math.min(b.y+b.h,cur.y+cur.h)>Math.max(b.y,cur.y);
  const count=items.filter(hit).length;
  return <Frame {...{p,index,setIndex}} info={round(cur.w*cur.h)+" m² · "+(count?count+" 处重叠":"无重叠")}>
    {items.map((b,i)=>{
      const x=box.x(b.x),y=box.y(b.y),w=box.k*b.w,h=box.k*b.h;
      return <g key={i} onClick={()=>p.interactive&&setIndex(i)}>
        <rect x={x} y={y} width={w} height={h} rx="2" stroke={index===i?"var(--w-text)":tone(i)} fill={hit(b)?"#ff6c63":tone(i)} fillOpacity={index===i ? .48:.28}/>
        {h>16&&w>24&&<text x={x+w/2} y={y+h/2+4}>{b.name.slice(0,Math.floor(w/13))}</text>}
      </g>;
    })}
  </Frame>;
}
export const spatialViews = {
  "plant-zones": Zones, "route-migration":Migration, "trail-replay":Trail, "site-bubbles":Bubbles,
  "field-density":(p:V)=><Cells p={p} density/>, "geo-fence":Fences, "site-topology":Topology,
  "service-zones":(p:V)=><Cells p={p} density={false}/>, "flow-vector":Vectors, "floor-plan":Layout,
};
