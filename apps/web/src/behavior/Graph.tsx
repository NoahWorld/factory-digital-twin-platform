import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointer } from "react";
import { childLimit, nodeLabels, type NodeKind, type TreeDoc, type TreeNode, type TreeRuntime } from "./runtime";
import { describe } from "./editor";
import { usesPlantRuntime } from "./live-start";

const paths={
  stop:"M5 5h14v14H5z",
  feedOne:"M3 17h18v4H3zM8 3h8v7H8zM12 10v5m-3-3 3 3 3-3",
  waitExit:"M13 4h7v16h-7M3 12h13m-4-4 4 4-4 4",
  root:"M7 4v16l13-8Z",sequence:"M3 8h17l-4-4M21 16H4l4 4",selector:"M3 12h5q4 0 4-4t4-4h5m-13 8q4 0 4 4t4 4h5M18 1l3 3-3 3m0 10 3 3-3 3",
  parallel:"M4 6h16l-4-4m-12 10h16l-4-4M4 18h16l-4-4",race:"M4 21V3l7 2 8-2v10l-8 2-7-2",
  condition:"M12 2 22 12 12 22 2 12ZM12 8v5m0 3v.1",guard:"M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8 12l3 3 5-6",
  repeat:"M3 11V9a4 4 0 0 1 4-4h13l-3-3m3 3-3 3M21 13v2a4 4 0 0 1-4 4H4l3 3m-3-3 3-3",retry:"M3 11a9 9 0 1 1 3 8M3 4v7h7",
  invert:"M4 18 18 4m-5 0h5v5M4 13v5h5",alwaysSuccess:"m2 12 5 5 10-10M11 16l2 2L23 8",
  timeout:"M5 3h14M5 21h14M7 3v4l10 10v4M17 3v4L7 17v4",wait:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2",
  device:"M5 5h14v14H5ZM9 9h6v6H9ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3",
  set:"M5 9h14M5 15h14",add:"M12 5v14M5 12h14",log:"M5 3h14v18H5ZM9 8h6m-6 4h6m-6 4h3",
  subtree:"M9 3h6v6H9ZM3 16h6v5H3ZM15 16h6v5h-6ZM12 9v4m-6 3v-3h12v3",
  success:"M4 13l5 5L20 6",failure:"M6 6l12 12M6 18 18 6",back:"M20 12H4l7 7m-7-7 7-7",
  save:"M4 3h13l4 4v14H4ZM9 3v6h7V3M9 21v-7h7v7",pause:"M8 5v14M16 5v14",
  step:"M4 5v14l11-7ZM19 5v14",fit:"M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5",
  minus:"M5 12h14",folder:"M3 5h7l2 2h9v13H3ZM3 10h18",search:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
  undo:"M10 5 3 12l7 7M3 12h12q6 0 6 7",redo:"M14 5l7 7-7 7m7-7H9q-6 0-6 7",remove:"M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-2 5v5M10 11v5",
};
export function Icon({name}:{name:keyof typeof paths}) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}
export function tone(k:NodeKind) {
  if(k==="root"||k==="success") return "mint";
  if(k==="failure") return "red";
  if(k==="condition"||k==="guard") return "gold";
  if(childLimit(k)===Infinity) return "blue";
  if(childLimit(k)||k==="subtree") return "purple";
  return "teal";
}

const w=176,h=70;
type View={x:number;y:number;zoom:number};
type Drag={id?:string;startX:number;startY:number;x:number;y:number};
type Props={
  doc:TreeDoc; library:TreeDoc[]; selected?:string; runtime?:TreeRuntime; paused:boolean;
  select:(id:string)=>void; update:(node:TreeNode)=>void; add:(kind:NodeKind,x:number,y:number)=>void;
  wire:(from:string,to:string)=>void; removeWire:(from:string,to:string)=>void;
  undo:()=>void;redo:()=>void;canUndo:boolean;canRedo:boolean;onCancel:()=>void;
};

export function Graph(p:Props) {
  const flow=usesPlantRuntime(p.doc,p.library);
  const host=useRef<HTMLDivElement>(null);
  const [view,setView]=useState<View>({x:0,y:0,zoom:1});
  const [drag,setDrag]=useState<Drag>();
  const [moved,setMoved]=useState<{id:string;x:number;y:number}>();
  const [link,setLink]=useState<{id:string;x:number;y:number}>();
  const nodes=p.doc.nodes.map(n=>n.id===moved?.id?{...n,...moved}:n);
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const latest=useRef(nodes);
  latest.current=nodes;
  function fit() {
    const rect=host.current!.getBoundingClientRect(), list=latest.current;
    const xs=list.map(n=>n.x),ys=list.map(n=>n.y);
    if (!list.length) return;
    const left=Math.min(...xs),top=Math.min(...ys);
    const width=Math.max(...xs)-left+w,height=Math.max(...ys)-top+h;
    const zoom=Math.max(.06,Math.min(1.28,(rect.width-60)/width,(rect.height-92)/height));
    setView({zoom,x:(rect.width-width*zoom)/2-left*zoom,y:(rect.height-height*zoom)/2-top*zoom-6});
  }
  useLayoutEffect(()=>{
    const obs=new ResizeObserver(fit);
    obs.observe(host.current!);fit();
    return ()=>obs.disconnect();
  },[p.doc.id]);
  function scale(factor:number,x=host.current!.clientWidth/2,y=host.current!.clientHeight/2) {
    const zoom=Math.min(2,Math.max(.06,view.zoom*factor));
    setView({zoom,x:x-(x-view.x)*zoom/view.zoom,y:y-(y-view.y)*zoom/view.zoom});
  }
  function point(clientX:number,clientY:number) {
    const r=host.current!.getBoundingClientRect();
    return {x:(clientX-r.left-view.x)/view.zoom,y:(clientY-r.top-view.y)/view.zoom};
  }
  function start(e:ReactPointer,n?:TreeNode) {
    if(e.button!==0 || (e.target as Element).closest("button,.bt-tools,.bt-edge")) return;
    e.stopPropagation();
    setLink(undefined);
    if(n)p.select(n.id);
    host.current!.setPointerCapture(e.pointerId);
    setDrag({id:n?.id,x:n?.x??view.x,y:n?.y??view.y,startX:e.clientX,startY:e.clientY});
  }
  function move(e:ReactPointer) {
    if(link)setLink({...link,...point(e.clientX,e.clientY)});
    if(!drag)return;
    const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY;
    if(!drag.id)setView({...view,x:drag.x+dx,y:drag.y+dy});
    else if(Math.abs(dx)+Math.abs(dy)>3)setMoved({id:drag.id,x:Math.round(drag.x+dx/view.zoom),y:Math.round(drag.y+dy/view.zoom)});
  }
  function finish() {
    if (moved) p.update(byId.get(moved.id)!);
    setMoved(undefined);setDrag(undefined);
  }
  function path(n:TreeNode,x:number,y:number) {
    const a=n.x+w,b=n.y+h/2,d=Math.max(Math.min(Math.abs(x-a)*.54,170),34);
    return "M"+a+","+b+" C"+(a+d)+","+b+" "+(x-d)+","+y+" "+x+","+y;
  }
  function bind(id:string) {
    if(link){p.wire(link.id,id);setLink(undefined);}
  }
  return <div className={"bt-graph"+(link?" wiring":"")} ref={host} tabIndex={0}
    aria-label="行为树画布" onPointerDown={e=>start(e)} onPointerMove={move} onPointerUp={finish}
    onPointerCancel={()=>{setDrag(undefined);setMoved(undefined);setLink(undefined);}}
    onKeyDown={e=>{if(e.key==="Escape"){setLink(undefined);p.onCancel();}}}
    onWheel={e=>{const r=e.currentTarget.getBoundingClientRect();scale(e.deltaY<0?1.1:1/1.1,e.clientX-r.left,e.clientY-r.top);}}
    onDragOver={e=>{if(e.dataTransfer.types.includes("application/x-bt-node")) e.preventDefault();}}
    onDrop={e=>{
      e.preventDefault();
      const k=e.dataTransfer.getData("application/x-bt-node") as NodeKind;
      if(!Object.hasOwn(nodeLabels,k)||k==="root")return;
      const loc=point(e.clientX,e.clientY);
      p.add(k,Math.round(loc.x-w/2),Math.round(loc.y-h/2));
    }}
    style={{backgroundSize:20*view.zoom+"px "+20*view.zoom+"px",backgroundPosition:view.x+"px "+view.y+"px"}}>
    <div className="bt-world" style={{transform:"translate("+view.x+"px,"+view.y+"px) scale("+view.zoom+")"}}>
      <svg className="bt-wires" width="1" height="1">
        {nodes.map(n=>n.children.map((id,i)=>{
          const child=byId.get(id);
          if(!child)return null;
          const d=path(n,child.x,child.y+h/2);
          return <g key={id} className={"bt-edge "+(p.runtime?.states[id]??(p.selected===n.id||p.selected===id?"focus":""))}>
            <path d={d}/><path className="bt-hit" d={d} onDoubleClick={()=>p.removeWire(n.id,id)}><title>双击断开连线</title></path>
            {n.children.length>1&&<g transform={"translate("+(child.x-21)+","+(child.y+h/2)+")"}><circle r="9"/><text y="3">{i+1}</text></g>}
          </g>;
        }))}
        {link&&byId.has(link.id)&&<path className="bt-draft" d={path(byId.get(link.id)!,link.x,link.y)}/>}
      </svg>
      {nodes.map(n=>{
        const active=p.runtime?.next?.id===n.id && p.runtime.nextTreeId===p.doc.id;
        const status=p.runtime?.states[n.id];
        return <div key={n.id} style={{left:n.x,top:n.y,width:w,height:h}} data-node={n.id}
          className={["bt-node",tone(n.kind),p.selected===n.id?"selected":"",status,active?"active":""].join(" ")}
          onPointerDown={e=>start(e,n)} tabIndex={0} onKeyDown={e=>{if(e.key==="Enter")p.select(n.id);}}>
          {n.kind!=="root"&&<button className="bt-in" title={"接入 "+n.name} onPointerUp={()=>bind(n.id)} onClick={()=>bind(n.id)}/>}
          <i><Icon name={n.kind}/></i>
          <div><strong title={n.name}>{n.name||"未命名"}</strong><small>{describe(n,p.library)}</small></div>
          {!flow&&<button className={"bt-break"+(n.breakpoint?" on":"")} aria-pressed={Boolean(n.breakpoint)}
            title={(n.breakpoint?"取消断点 ":"设置断点 ")+n.name} onClick={()=>p.update({...n,breakpoint:!n.breakpoint})}/>}
          {!!childLimit(n.kind)&&<button className="bt-out" title={"从 "+n.name+" 连线"} onPointerDown={e=>{
            e.currentTarget.focus();if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
            setLink({id:n.id,...point(e.clientX,e.clientY)});
          }} onClick={e=>{if(e.detail===0)setLink({id:n.id,x:n.x+w+35,y:n.y+h/2});}}/>}
          {active&&p.paused&&<span className="bt-stop">暂停</span>}
        </div>;
      })}
    </div>
    <div className="bt-tools">
      <button title="撤销" disabled={!p.canUndo} onClick={p.undo}><Icon name="undo"/></button>
      <button title="重做" disabled={!p.canRedo} onClick={p.redo}><Icon name="redo"/></button>
      <span/><button title="缩小" onClick={()=>scale(.85)}><Icon name="minus"/></button>
      <button title="原始大小" onClick={()=>scale(1/view.zoom)}>{Math.round(view.zoom*100)}%</button>
      <button title="放大" onClick={()=>scale(1.15)}><Icon name="add"/></button>
      <button title="适应画布" onClick={fit}><Icon name="fit"/></button>
    </div>
    <small className="bt-hint">{link?"选择左侧接入点 · Esc 取消":"拖动空白处平移 · 滚轮缩放 · 双击线断开"}</small>
  </div>;
}
