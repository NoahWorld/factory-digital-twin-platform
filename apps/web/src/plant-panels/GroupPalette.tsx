import { useState, type ReactNode } from "react";
import { chartTypes, type ChartType } from "./runtime";

export const tools={animation:"实体播放",...chartTypes};
export type Tool=ChartType|"animation";
const icons:Record<Tool,string>={
  animation:"M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5M12 12v10",
  line:"M3 3v18h18M6 15l5-6 4 3 6-8",
  bar:"M3 21h18M5 17V9h3v8H5Zm6 0V4h3v13h-3Zm6 0v-6h3v6h-3Z",
  number:"M3 5h18v14H3zM7 10l2-1v6M13 10c1-2 5-1 3 1l-3 4h4",
  states:"M10 3a9 9 0 1 0 11 11H10V3Zm4 0v7h7a9 9 0 0 0-7-7Z",
  utilization:"M4 18a10 10 0 1 1 16 0H4ZM12 15l5-6M6 12h1m5-6v1",
};
const mime="application/x-smt-group-component";

export function GroupPalette({available,add,children}:{
  available:(type:Tool)=>boolean;add:(type:Tool)=>void;children:ReactNode;
}){
  return <aside className="pp-palette" aria-label="组件库">
    <strong>组件库</strong>
    <div className="pp-types">
      {(Object.keys(tools) as Tool[]).map(type=>{
        const enabled=available(type);
        return <button key={type} type="button" aria-label={"添加"+tools[type]} disabled={!enabled}
          title={enabled?"拖入中间预览区，或点击添加":type==="animation"?"已添加实体播放":"无可用采样或图表已满"}
          draggable={enabled} onDragStart={e=>{
            e.dataTransfer.effectAllowed="copy";
            e.dataTransfer.setData(mime,type);
          }} onClick={()=>add(type)}>
          <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[type]}/></svg>
          {tools[type]}
        </button>;
      })}
    </div>
    {children}
  </aside>;
}

export function ComponentStage({children,add}:{children:ReactNode;add:(type:Tool)=>void}){
  const [over,setOver]=useState(false);
  return <div className="pp-stage" aria-label="当前组件预览" data-over={over}
    onDragOver={e=>{
      if(!e.dataTransfer.types.includes(mime))return;
      e.preventDefault();
      e.dataTransfer.dropEffect="copy";
      setOver(true);
    }}
    onDragLeave={e=>{if(!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))setOver(false);}}
    onDrop={e=>{
      e.preventDefault();
      setOver(false);
      const type=e.dataTransfer.getData(mime);
      if(Object.hasOwn(tools,type))add(type as Tool);
    }}>
    {children??<div className="pp-stage-empty"><b>将组件拖到这里</b><span>也可以点击左侧组件添加</span></div>}
  </div>;
}
