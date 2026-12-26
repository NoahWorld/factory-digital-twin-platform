import { useEffect, useRef, useState } from "react";
import type { WidgetViewProps as Props } from "./view-types";
import { Line, Pager, indices, useSlides } from "./control-kit";

function Tiles({rows,width}:Props) {
  const cols=width>=360?3:2;
  return <div className="wc-tiles" style={{gridTemplateColumns:"repeat("+cols+",minmax(0,1fr))"}}>
    {rows.map(([label,value,unit,span])=><div key={label} className={"wc-tile"+(+span>1?" wc-pick":"")}
      style={{gridColumn:"span "+Math.min(cols,Number(span))}}>
      <small>{label}</small><Line><strong className="wc-kpi">{value}</strong>{unit}</Line>
    </div>)}
  </div>;
}
function Carousel({rows,interactive}:Props) {
  const {page,controls}=useSlides(rows.length,interactive,n=>Number(rows[n][2]));
  const [title,content]=rows[page];
  return <>
    <article key={page} className="wc-card wc-story">
      <small>{String(page+1).padStart(2,"0")} / {rows.length}</small>
      <h3>{title}</h3><p>{content}</p>
    </article>
    {controls}
  </>;
}

// Keep overlays inside the node so the canvas can be embedded or captured without document-level portals.
function Overlay({rows,drawer}: {rows:string[][];drawer:boolean}) {
  const [selected,show]=useState<number|null>(null);
  const close=useRef<HTMLButtonElement>(null);
  const opener=useRef<HTMLButtonElement|null>(null);
  useEffect(()=>{
    if(selected!==null) close.current?.focus({preventScroll:true});
    else if(opener.current) opener.current.focus({preventScroll:true});
  },[selected]);
  return <div className="wc-overlay">
    <div className="wc-scroll" inert={selected!==null}>
      <div className={drawer?"wc-stack":"wc-grid"}>
        {rows.map(([name,summary],i)=><button key={name} type="button" className={drawer?"wc-between":"wc-card wc-launch"}
          aria-haspopup="dialog" onClick={e=>{opener.current=e.currentTarget;show(i);}}>
          <strong>{name}</strong><small>{drawer?summary+" ›":summary}</small>
        </button>)}
      </div>
    </div>
    {selected!==null&&<div className={drawer?"wc-mask wc-drawer":"wc-mask"} onClick={e=>{
      if(e.currentTarget===e.target) show(null);
    }}>
      <section role="dialog" aria-label={rows[selected][1]} className="wc-card" onKeyDown={e=>{
        if(e.key==="Escape") {e.stopPropagation();show(null);}
      }}>
        <div className="wc-between"><b>{rows[selected][1]}</b>
          <button ref={close} type="button" aria-label="关闭" onClick={()=>show(null)}>×</button>
        </div>
        <p>{rows[selected][2]}</p>
      </section>
    </div>}
  </div>;
}
function Popup({rows}:Props) {return <Overlay rows={rows} drawer={false}/>;}
function Drawer({rows}:Props) {return <Overlay rows={rows} drawer/>;}
function Directory({rows}:Props) {
  const [page,set]=useState(0);
  return <div className="wc-directory">
    <div className="wc-scroll">
      {rows.map(([section],i)=><button type="button" key={section} aria-pressed={page===i} onClick={()=>set(i)}>{section}</button>)}
    </div>
    <article className="wc-scroll wc-card" aria-live="polite">
      <h3>{rows[page][1]}</h3>
      <p>{rows[page][2]}</p>
    </article>
  </div>;
}
function Split({rows}:Props) {
  const [share,set]=useState(50);
  return <>
    <label className="wc-line"><small>{share}%</small>
      <input type="range" min={20} max={80} value={share} aria-label="左栏占比" onChange={e=>set(+e.target.value)}/>
      <small>{100-share}%</small></label>
    {rows.map(([label,left,right])=><div key={label} className="wc-stack">
      <b>{label}</b>
      <div className="wc-split" style={{gridTemplateColumns:share+"fr "+(100-share)+"fr"}}>
        <p>{left}</p><p>{right}</p>
      </div>
    </div>)}
  </>;
}
function Hotspots({rows}:Props) {
  const [point,choose]=useState(0);
  return <>
    <div className="wc-spotboard">
      <div>{rows.map(([name,x,y],i)=><button type="button" key={i} aria-label={name} title={name}
        style={{left:x+"%",top:y+"%"}} aria-pressed={i===point} onClick={()=>choose(i)}>{i+1}</button>)}</div>
    </div>
    <div className="wc-between">
      <strong>{rows[point][0]}</strong>
      <Pager page={point} count={rows.length} change={choose}/>
    </div>
    <p>{rows[point][3]}</p>
  </>;
}
function Masonry({rows}:Props) {
  return <div className="wc-masonry">
    {rows.map(([title,note])=><article className="wc-card" key={title}><b>{title}</b><p>{note}</p></article>)}
  </div>;
}
function Book({rows,width}:Props) {
  const [page,set]=useState(0);
  const spread=width>=380?2:1;
  const index=Math.floor(page/spread);
  return <>
    <div className="wc-book">
      {rows.slice(index*spread,index*spread+spread).map(([title,body],i)=>
        <article className="wc-stack" key={title}>
          <h3>{title}</h3><p>{body}</p><small>— {index*spread+i+1} —</small>
        </article>)}
    </div>
    <Pager page={index} count={Math.ceil(rows.length/spread)} change={n=>set(n*spread)}/>
  </>;
}
function Radial({rows,height}:Props) {
  const [point,choose]=useState(0);
  const page=Math.floor(point/10);
  const count=Math.min(10,rows.length-page*10);
  return <>
    <div className="wc-orbit" style={{height:Math.max(height-(rows.length>10?86:44),125)}}>
      <div className="wc-center" aria-live="polite"><b>{rows[point][0]}</b><small>{rows[point][1]}</small></div>
      {indices(count).map(j=>{
        const angle=j*2*Math.PI/count;
        const i=page*10+j;
        return <button type="button" key={i} style={{left:50+50*Math.sin(angle)+"%",top:50-50*Math.cos(angle)+"%"}}
          aria-label={rows[i][0]} title={rows[i][0]} aria-pressed={point===i} onClick={()=>choose(i)}>{i+1}</button>;
      })}
    </div>
    {rows.length>10&&<Pager page={page} count={Math.ceil(rows.length/10)} change={n=>choose(n*10)}/>}
  </>;
}

export const panelViews = {
  "tile-panel": Tiles, "story-deck": Carousel, "popup-panel": Popup, "directory-panel": Directory,
  "split-panel": Split, "hotspot-panel": Hotspots, "masonry-panel": Masonry, "page-spread": Book,
  "radial-panel": Radial, "drawer-panel": Drawer,
};
