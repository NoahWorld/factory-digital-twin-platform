import { useEffect, useRef, useState } from "react";
import { TreeRuntime, validateTree, type TreeDoc } from "./runtime";
import { inputsFor } from "./editor";
import { ApiRequestError } from "../api";

export const statuses={success:"成功",failure:"失败",running:"执行中",error:"错误"};
export function useDebug(doc:TreeDoc,library:TreeDoc[],select:(id:string)=>void,notify:(s:string)=>void) {
  const [runtime,setRuntime]=useState<TreeRuntime>();
  const [running,setRunning]=useState(false);
  const [starting,setStarting]=useState(false);
  const [tick,refresh]=useState(0);
  const [speed,setSpeed]=useState(1);
  const pending=useRef<AbortController|null>(null);

  function reset() {
    pending.current?.abort();
    pending.current=null;
    setRuntime(undefined);setRunning(false);setStarting(false);
  }
  useEffect(()=>()=>pending.current?.abort(),[]);
  function pauseAtNext(r:TreeRuntime) {
    if(r.nextTreeId===doc.id && r.next)select(r.next.id);
    setRunning(false);
  }
  function advance(r:TreeRuntime,play:boolean) {
    const current=r.next;
    if(current&&r.nextTreeId===doc.id)select(current.id);
    r.step();
    refresh(t=>t+1);
    if(r.status!=="running")setRunning(false);
    else if(play&&r.next?.breakpoint) {
      pauseAtNext(r);notify("命中断点 · "+r.next.name);
    } else setRunning(play);
  }
  async function start(play:boolean) {
    if(pending.current)return;
    if(runtime?.status==="running")return advance(runtime,play);
    const [error]=validateTree(doc,library);
    if(error)return notify(error);
    const controller=new AbortController();
    pending.current=controller;
    setStarting(true);setRuntime(undefined);
    try {
      const inputs=await inputsFor(doc,library,controller.signal);
      if(controller.signal.aborted)return;
      const r=new TreeRuntime(doc,library,inputs);
      setRuntime(r);
      if(play&&r.next?.breakpoint){pauseAtNext(r);notify("命中断点 · "+r.next.name);}
      else advance(r,play);
    } catch(e) {
      if(!controller.signal.aborted)notify(e instanceof ApiRequestError?"监控快照读取失败，请检查项目权限":(e as Error).message);
    } finally {
      if(!controller.signal.aborted){pending.current=null;setStarting(false);}
    }
  }
  useEffect(()=>{
    if(!running||!runtime)return;
    const id=window.setTimeout(()=>advance(runtime,true),550/speed);
    return ()=>window.clearTimeout(id);
  },[running,runtime,tick,speed]);
  const paused=runtime?.status==="running"&&!running;
  return {runtime,running,starting,paused,reset,start,pause:()=>setRunning(false),speed,setSpeed,
    status:starting?"读取测点":paused?"已暂停":runtime?statuses[runtime.status]:"就绪"};
}
