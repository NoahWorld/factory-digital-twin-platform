import { useEffect, useRef, useState } from "react";
import type { ShiftResult } from "./study";
import { plantApi as endpoint, plantOrigin, rehearsal } from "./plantEndpoints";
import { atTime, baseline, describeLine, sameSettings, SHIFT, stations, type Id, type Run, type Settings, type Snapshot } from "./line";

export type Phase = "ready" | "running" | "paused" | "stopped" | "completed";
export type Action = "apply" | "reset" | "start" | "pause" | "resume" | "stop" | "speed" | "finish" | "seek" | "export";
export type Sample = ShiftResult & {
  pid:number; version:string; session:string; revision:number; seq:number; state:Phase; simTime:number;
  speed:number; capturedAt:number; motionBufferMs?:number; nativeWip:Snapshot["count"]; states:Snapshot["state"];
  results:ShiftResult[]; reference?:ShiftResult; modelSha256?:string; canSeek?:boolean;
};
export type Packet = Sample & {rows:string[];base:number};
type Ack = {requestId:string; action:Action; runId:string; seq:number; revision:number; simTime:number; state:Phase; settings:Settings; file?:{csv:string; name:string}};
type Change = {settings?:Settings;speed?:number;target?:number};
type Send = (action:Action, fields?:Change)=>Promise<Ack|undefined>;
export type Live = {
  sample:Sample|null; error:string; note:string; busy:Action|null; send:Send; disabled:boolean;
};
const fresh = (s:Sample) => Date.now() - s.capturedAt <= 3500;
const ids = new Set<string>(stations.map(s=>s.id));
function columns(source?:Run["start"], base=0) {
  return Object.fromEntries(stations.map(({id})=>[id,source?.[id].slice(0,base) ?? []])) as Run["start"];
}
export const emptyLine: Run = {...describeLine(baseline),start:columns(),finish:columns(),total:0};

export function decode(packet:Packet, last?:{sample:Sample; run:Run}) {
  const {rows, base, ...sample} = packet;
  const sameSession=sample.session===last?.sample.session;
  const sameBatch=sameSession && last?.sample.runId===sample.runId;
  if (!Number.isFinite(sample.simTime) || sample.simTime<0 || sample.simTime>SHIFT ||
      !Number.isSafeInteger(sample.seq) || !fresh(sample)) throw Error("LAG");
  if (sameSession && last) {
    const prev=last.sample;
    if (sample.pid!==prev.pid || sample.seq<prev.seq || sample.revision<prev.revision) throw Error("ORDER");
    if (sameBatch && !sameSettings(sample.settings,prev.settings)) throw Error("RECIPE");
    if (sameBatch && (sample.simTime<prev.simTime || sample.out<prev.out || sample.loaded<prev.loaded)) throw Error("REWIND");
  }
  if (base!==0 && (!sameBatch || base!==last?.sample.out)) throw Error("CURSOR");
  // Only reuse previously confirmed, completed boards. WIP is always replaced.
  const start=columns(last?.run.start,base), finish=columns(last?.run.finish,base);
  for (const row of rows) {
    const [number,station,entered,done]=row.split(",");
    const id=station as Id;
    if (!ids.has(id) || +number!==start[id].length+1 || !Number.isFinite(+entered) ||
        +entered>sample.simTime || done && (!Number.isFinite(+done) || +done>sample.simTime)) throw Error("EVENTS");
    start[id].push(+entered);
    finish[id].push(done ? +done : Infinity);
  }
  const run = {...describeLine(sample.settings), start, finish, total:sample.out};
  const frame=atTime(run,sample.simTime);
  if (frame.loaded!==sample.loaded || frame.out!==sample.out || frame.inLine!==sample.inLine ||
      stations.some(({id})=>sample.nativeWip[id]!==frame.count[id] || sample.states[id]!==frame.state[id])) throw Error("EVENTS");
  return {sample, run};
}

const errors:Record<string,string> = {
  INVALID_SNAPSHOT:"快照字段不完整或无效", SOURCE_MISMATCH:"响应来源与所选服务不符，本次快照已拒绝",
  STARTING:"Plant 实例正在启动", CLOSING:"桥接服务正在关闭", STALE:"批次或控制状态已变更，已取消本次操作",
  BAD_TARGET:"请在 0 到 8 小时内选择仿真时刻",
  NOT_ALLOWED:"当前状态无法执行此操作", BUSY:"另一条指令正在执行，请稍后重试",
  RECIPE:"Plant 参数发生变化，请重新启动桥接", BAD_RECIPE:"参数超出范围，请检查输入",
  MODEL_CHANGED:"演示模型已切换，控制已停用", BATCH_CHANGED:"Plant 批次发生变化，控制已停用",
  MODEL_HASH:"演示模型版本不匹配", REWIND:"仿真时钟异常回退", WORKER_CLOSED:"Plant 实例已关闭",
  ORDER:"收到过期数据，正在重新同步", CURSOR:"逐板记录需要重新同步", LAG:"数据更新超时",
  EVENTS:"事件与工位计数不一致", COUNTERS:"Plant 计数异常", UNCONFIRMED:"操作未得到 Plant 确认",
  OFFLINE:"未连接本机桥接，请运行 Start-Plant.cmd", TIMEOUT:"指令回执超时，请核对当前批次",
  WORKER_TIMEOUT:"Plant 响应超时，请检查演示窗口", SPEED_CHANGED:"Plant 倍速已在外部更改，请重启桥接",
  LOCAL_ONLY:"实时模式仅支持本机开发页面", PLANT_ERROR:"无法读取 Plant，请检查演示窗口或重启桥接",
};
export function reason(error:unknown) { return errors[error instanceof Error ? error.message : ""] ?? errors.PLANT_ERROR; }
async function post<T>(path:string, body:unknown, timeout=3500):Promise<T> {
  if (location.origin!==plantOrigin && (rehearsal || location.origin!=="http://localhost:5173")) throw Error("LOCAL_ONLY");
  let response:Response;
  try {
    response=await fetch(endpoint+path, {method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json","X-SMT-Client":"plant-demo-v1"},
      signal:AbortSignal.timeout(timeout),body:JSON.stringify(body)});
  } catch { throw Error("OFFLINE"); }
  // A lost body can also occur after the command was accepted.
  const result=await response.json().catch(()=>{ throw Error("OFFLINE"); });
  if (!response.ok) throw Error(result.error);
  return result;
}
export type LivePost = typeof post;
async function issue(request:LivePost,body:{requestId:string;runId:string;revision:number;action:Action} & Change):Promise<Ack> {
  try { return await request<Ack>("command",body,8500); }
  catch (err) {
    if (!(err instanceof Error) || err.message!=="OFFLINE") throw err;
    // Never resubmit a command on timeout. Resolve its original receipt instead.
    for (let n=0;n<4;n++) {
      try {
        const ack = await request<Ack|{pending:true}>("receipt",{requestId:body.requestId},1800);
        if (!("pending" in ack)) return ack;
      } catch { break; }
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    throw Error("TIMEOUT");
  }
}
function download(file:NonNullable<Ack["file"]>) {
  const url=URL.createObjectURL(new Blob([file.csv],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url;
  link.download=file.name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}

export function usePlantLive(enabled:boolean, display:(sample:Sample,run:Run,continuous:boolean,seeking:boolean)=>void, request:LivePost=post):Live {
  const [sample,setSample]=useState<Sample|null>(null);
  const [error,setError]=useState("");
  const [note,setNote]=useState("");
  const [busy,setBusy]=useState<Action|null>(null);
  const send=useRef<Send>(async()=>undefined);
  useEffect(()=>{
    setError("");setNote("");setBusy(null);setSample(null);
    if (!enabled) return;
    let disposed=false, locked=false, full=true, token=0;
    let timer:number|undefined;
    let last:{sample:Sample; run:Run}|undefined;
    let canControl=false;
    const poll=async(ack?:Ack)=>{
      const ticket=++token;
      window.clearTimeout(timer);
      try {
        const packet=await request<Packet>("snapshot",{runId:last?.sample.runId ?? "",after:full ? 0 : last?.sample.out ?? 0});
        if (disposed || ticket!==token) return;
        const changed=last && packet.runId!==last.sample.runId;
        if (last && last.sample.session===packet.session && last.sample.seq===packet.seq) {
          if (!fresh(packet) || !fresh(last.sample)) throw Error("LAG");
          if ((ack && ack.seq>packet.seq) || last.sample.runId!==packet.runId ||
              last.sample.capturedAt!==packet.capturedAt || last.sample.simTime!==packet.simTime ||
              last.sample.revision!==packet.revision || last.sample.state!==packet.state ||
              last.sample.pid!==packet.pid) throw Error("ORDER");
          // Repeated heartbeats must not append the same WIP events twice.
        } else {
          const next=decode(packet,last);
          const continuous=!full && last?.sample.state==="running" && next.sample.state==="running"
            && next.sample.speed===last.sample.speed && last.sample.session===next.sample.session;
          // An unchanged paused/ready heartbeat refreshes freshness, not the whole GPU scene.
          if (!last || full || changed || last.sample.state!==packet.state || packet.state==="running" ||
              last.sample.simTime!==packet.simTime || last.sample.session!==packet.session) {
            display(next.sample,next.run,continuous,ack?.action==="seek" && ack.runId===packet.runId);
          }
          last=next;
          setSample(next.sample);
        }
        if (ack && (packet.runId!==ack.runId || packet.seq<ack.seq || !sameSettings(ack.settings,packet.settings))) throw Error("STALE");
        if (ack?.action==="seek" && (packet.revision!==ack.revision || packet.simTime!==ack.simTime || packet.state!==ack.state))
          throw Error("STALE");
        if (changed && !ack) setNote("已同步到新的 Plant 批次");
        full=false;canControl=true;setError("");
        return true;
      } catch (e) {
        if (disposed || ticket!==token) return;
        canControl=false;full=true;setError(reason(e));
      } finally {
        const runningDelay=last?.sample.motionBufferMs===175 ? 50 : 125;
        const delay=canControl ? (last?.sample.state==="running" ? runningDelay : 940) : 1600;
        if (!disposed && ticket===token) timer=window.setTimeout(()=>void poll(),delay);
      }
    };
    send.current=async(action,fields={})=>{
      if (!last || locked || disposed || !canControl || !fresh(last.sample) || (action==="seek" && !last.sample.canSeek)) return;
      locked=true;token++;window.clearTimeout(timer);
      const requestId=crypto.randomUUID();
      const {runId,revision}=last.sample;
      setBusy(action);setNote("");
      try {
        const ack=await issue(request,{requestId,action,runId,revision,...fields});
        if (disposed) return;
        if (ack.requestId!==requestId || ack.action!==action || fields.settings && !sameSettings(fields.settings,ack.settings)) throw Error("UNCONFIRMED");
        if (action==="seek" && (ack.simTime!==fields.target || ack.state!==(fields.target===0 ? "ready" : fields.target===SHIFT ? "completed" : "paused") ||
            !sameSettings(ack.settings,last.sample.settings))) throw Error("UNCONFIRMED");
        if (await poll(ack) && !disposed) {
          if (ack.file) download(ack.file);
          setNote(action==="export" ? "已导出当前批次 CSV" : action==="apply" ? "参数已回读，新批次已启动" :
            action==="seek" && runId!==ack.runId ? "已按原参数在新批次中定位" :
            action==="reset" ? "已复位，等待启动" : "");
          return ack;
        }
      } catch (e) {
        if (disposed) return;
        setNote(reason(e));
        await poll();
      } finally {
        locked=false;
        if (!disposed) setBusy(null);
      }
    };
    void poll();
    const watchdog=window.setInterval(()=>{
      if (last && canControl && !fresh(last.sample)) {
        canControl=false;setError(errors.LAG);
      }
    },500);
    return ()=>{disposed=true;window.clearTimeout(timer);window.clearInterval(watchdog);};
  },[enabled,display,request]);
  return {sample,error,note,busy,send:send.current,disabled:!!busy || !sample || !!error};
}
