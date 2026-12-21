import { decode, type LivePost, type Packet } from "../live";
import { limits, stations } from "../line";
import { plantApi, plantOrigin, rehearsal } from "../plantEndpoints";

export const endpoints = { local:"http://127.0.0.1:18863", plant: new URL(plantApi).origin };
export type Source = keyof typeof endpoints;
export type Entry = {
  title:string; url:string; time:number; elapsed:number; status:number;
  body:unknown; data:unknown; error?:string;
};
const verbs:Record<string,string> = {
  start:"启动仿真", resume:"继续仿真", pause:"暂停仿真", reset:"复位", stop:"停止仿真",
  speed:"切换倍速", apply:"应用并重跑", seek:"定位班次", finish:"跑完本班"
};

function validate(p:Packet & {source?:string}, source:Source) {
  if (!p || typeof p!=="object") throw Error("INVALID_SNAPSHOT");
  const real=(p.source===undefined || p.source==="Plant Simulation") && /^[A-F0-9]{12}$/.test(p.session) &&
    /^[A-F0-9]{12}$/.test(p.runId) && typeof p.modelSha256==="string" && /^[a-f0-9]{64}$/i.test(p.modelSha256);
  if (source==="local" ? p.source!=="local-preview" : !real) throw Error("SOURCE_MISMATCH");
  const fields = Object.entries(limits);
  if (typeof p.session!=="string" || typeof p.runId!=="string" || !p.session || !p.runId ||
    !Number.isSafeInteger(p.pid) || p.pid<=0 || !Number.isSafeInteger(p.revision) || p.revision<0 ||
    !Number.isSafeInteger(p.base) || p.base<0 || !Number.isSafeInteger(p.seq) || p.seq<0 ||
    !["ready","running","paused","stopped","completed"].includes(p.state) ||
    !Number.isFinite(p.capturedAt) || p.capturedAt>Date.now()+3500 || ![1,3,10,30,120,600].includes(p.speed) ||
    !p.settings || !p.nativeWip || !p.states || !Array.isArray(p.rows) ||
    !fields.every(([k,[min,max]])=>{
      const n=p.settings[k as keyof typeof limits];
      return Number.isInteger(n) && n>=min && n<=max;
    }) || stations.some(s=>typeof p.states[s.id]!=="string")) throw Error("INVALID_SNAPSHOT");
}

export function makeBridge(source:Source, record:(entry:Entry)=>void) {
  let lastAuto=0;
  const url=endpoints[source]+"/v1/";
  async function request<T>(path:string,body:unknown,timeout=3500,title?:string):Promise<{result:T;entry:Entry}> {
    if (rehearsal || (location.origin!==plantOrigin && location.origin!=="http://localhost:5173")) throw Error("LOCAL_ONLY");
    if (!["snapshot","command","receipt"].includes(path)) throw Error("BAD_REQUEST");
    const start=performance.now();
    const command=path==="command", manual=!!title;
    const name=title ?? (command?verbs[(body as {action:string}).action]:path==="receipt"?"查询回执":"同步快照");
    const entry:Entry={title:name,url:url+path,time:Date.now(),elapsed:0,status:0,body,data:null};
    try {
      const response=await fetch(entry.url,{method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
        headers:{"Content-Type":"application/json","X-SMT-Client":"plant-demo-v1"},
        signal:AbortSignal.timeout(timeout),body:JSON.stringify(body)});
      entry.status=response.status;
      const data=await response.json();
      entry.data=data;
      if (!response.ok) throw Error(data?.error || "PLANT_ERROR");
      if (path==="snapshot") {
        validate(data,source);
        if (manual) decode(data);
      }
      return {result:data,entry};
    } catch(e) {
      const code=e instanceof TypeError || e instanceof DOMException || e instanceof SyntaxError ? "OFFLINE" :
        e instanceof Error ? e.message : "PLANT_ERROR";
      entry.error=code;
      throw Error(code,{cause:e});
    } finally {
      entry.elapsed=Math.round(performance.now()-start);
      // Do not retain every high-frequency event table in React state.
      if (path!=="snapshot" || manual || entry.error || entry.time-lastAuto>=5000) {
        record(entry);
        if (!manual && path==="snapshot") lastAuto=entry.time;
      }
    }
  }
  const post:LivePost=async <T>(path:string,body:unknown,timeout?:number)=>(await request<T>(path,body,timeout)).result;
  return {post,read:(title:string)=>request<Packet>("snapshot",{runId:"",after:0},3500,title)};
}
