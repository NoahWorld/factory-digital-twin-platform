import { useEffect, useRef, useState } from "react";
import { plantOrigin, rehearsal, videoIdentity as identity, videoWhep as whep } from "./plantEndpoints";

export type CameraView = "model" | "window" | "split";
type Phase = "idle" | "waiting" | "starting" | "connecting" | "live" | "offline" | "failed" | "minimized" | "mismatch" | "unsupported";
type Rect = [number,number,number,number];
type Feed = {phase:Phase; frames?:number; dropped?:number; buffer?:number; fps?:number; viewport?:Rect};
type Publisher = {session:string;pid:number;id:string;state:string;minimized:boolean;capturedAt:number;viewport?:Rect};
const request:RequestInit={credentials:"omit",cache:"no-store",redirect:"error"};

function release(url:string) {
  if (url.startsWith(whep+"/")) {
    void fetch(url,{...request,method:"DELETE",keepalive:true}).catch(()=>{});
  }
}

// Receive only a video track. No microphone, webcam, external ICE servers or control commands.
function connect(el:HTMLVideoElement, onLost:()=>void, onFirstFrame:()=>void) {
  const pc=new RTCPeerConnection({iceServers:[]});
  const abort=new AbortController();
  let closed=false, resource="";
  let firstFrame:number|undefined;
  let changed=performance.now(), priorFrames=0, priorTime=changed;
  let priorDelay=0, priorEmitted=0;
  const stop=()=>{
    if (closed) return;
    closed=true;
    if (firstFrame!==undefined) el.cancelVideoFrameCallback(firstFrame);
    abort.abort();
    pc.close();
    el.pause();
    el.srcObject=null;
    release(resource);
  };
  const lost=()=>{ if (!closed) {stop();onLost();} };
  pc.onconnectionstatechange=()=>{ if (pc.connectionState==="failed") lost(); };
  pc.ontrack=event=>{
    if (closed || event.track.kind!=="video") return;
    event.track.onended=lost;
    el.srcObject=new MediaStream([event.track]);
    firstFrame=el.requestVideoFrameCallback?.(()=>{
      if (!closed) onFirstFrame();
    });
    void el.play().catch(lost);
  };
  async function open() {
    pc.addTransceiver("video",{direction:"recvonly"});
    await pc.setLocalDescription(await pc.createOffer());
    if (pc.iceGatheringState!=="complete") await new Promise<void>(resolve=>{
      const finish=()=>{clearTimeout(timer);pc.onicegatheringstatechange=null;resolve();};
      const timer=setTimeout(finish,1450);
      pc.onicegatheringstatechange=()=>{if (pc.iceGatheringState==="complete") finish();};
      abort.signal.addEventListener("abort",finish,{once:true});
    });
    if (closed) return;
    const response=await fetch(whep,{...request,method:"POST",headers:{"Content-Type":"application/sdp"},
      body:pc.localDescription!.sdp,signal:AbortSignal.any([abort.signal,AbortSignal.timeout(4000)])});
    if (response.status!==201) throw Error("WHEP");
    const loc=response.headers.get("Location");
    if (loc) resource=new URL(loc,whep).href;
    if (closed) return release(resource);
    await pc.setRemoteDescription({type:"answer",sdp:await response.text()});
  }
  void open().catch(lost);
  async function read():Promise<Feed|undefined> {
    if (closed) return;
    const now=performance.now();
    const quality=el.getVideoPlaybackQuality();
    const frames=quality.totalVideoFrames-quality.droppedVideoFrames;
    if (el.videoWidth>0 && el.readyState>=2 && frames>priorFrames) {
      const fps=Math.round((frames-priorFrames)*1000/Math.max(1,now-priorTime));
      const first=!priorFrames;
      priorFrames=frames;priorTime=changed=now;
      let buffer:number|undefined;
      const stats=await pc.getStats();
      stats.forEach(row=>{
        if (row.type!=="inbound-rtp" || row.kind!=="video" || !row.jitterBufferEmittedCount) return;
        const count=row.jitterBufferEmittedCount-priorEmitted;
        if (count>0) buffer=Math.round(1000*(row.jitterBufferDelay-priorDelay)/count);
        priorDelay=row.jitterBufferDelay;
        priorEmitted=row.jitterBufferEmittedCount;
      });
      return {phase:"live",fps:first?undefined:fps,frames,dropped:quality.droppedVideoFrames,buffer};
    }
    if (now-changed>(priorFrames?2800:7800)) lost();
  }
  return {stop,read};
}

// Only the local development server knows how to start a publisher. Use the
// verified bridge identity, never a process, command or path from the URL.
const automatic=import.meta.env.DEV && !rehearsal && window.top===window;
async function startPublisher(session:string,pid:number):Promise<Phase> {
  if (!automatic) return "unsupported";
  try {
    const response=await fetch("/__smt/video/start",{
      ...request,method:"POST",mode:"same-origin",signal:AbortSignal.timeout(58000),
      headers:{"X-SMT-Client":"plant-demo-v1","X-SMT-Session":session,"X-SMT-Plant-Pid":String(pid)},
    });
    if (response.status===204) return "connecting";
    if (response.status===409) return "mismatch";
    if (response.status===423) return "minimized";
  } catch { /* The player can still discover a manually started publisher. */ }
  return "failed";
}

export function useWindowVideo(enabled:boolean,healthy:boolean,session?:string,pid?:number) {
  const ref=useRef<HTMLVideoElement>(null);
  const [feed,setFeed]=useState<Feed>({phase:"idle"});
  const [attempt,setAttempt]=useState(0);
  const [visible,setVisible]=useState(!document.hidden);
  const canStart=useRef(healthy);
  canStart.current=healthy;
  const retry=()=>setAttempt(n=>n+1);
  useEffect(()=>{
    if (!enabled) return;
    const update=()=>setVisible(!document.hidden);
    update();
    document.addEventListener("visibilitychange",update);
    return ()=>document.removeEventListener("visibilitychange",update);
  },[enabled]);
  useEffect(()=>{
    const el=ref.current;
    if (!enabled || !el || !visible) {setFeed({phase:"idle"});return;}
    if (location.origin!==plantOrigin || !window.RTCPeerConnection) {
      setFeed({phase:"unsupported"});return;
    }
    if (!session || !pid) {setFeed({phase:"waiting"});return;}
    let peer:ReturnType<typeof connect>|undefined;
    let timer:number|undefined, disposed=false, source="";
    let pendingStart=automatic, discovered=false;
    let unavailable:Phase="offline";
    const stop=()=>{peer?.stop();peer=undefined;};
    const report=(phase:Phase)=>{if(!disposed) setFeed(prev=>prev.phase===phase?prev:{phase});};
    const lost=()=>{stop();report("offline");};
    const poll=async()=>{
      let delay=1850;
      try {
        const response=await fetch(identity,{...request,signal:AbortSignal.timeout(pendingStart || unavailable==="starting"?450:1800)});
        if (!response.ok) throw Error("VIDEO");
        const status:Publisher=await response.json();
        if (disposed) return;
        pendingStart=false;
        discovered=true;
        unavailable="offline";
        if (status.state!=="streaming" || Math.abs(Date.now()-status.capturedAt)>3000) throw Error("VIDEO");
        if (status.session!==session || status.pid!==pid) {stop();report("mismatch");return;}
        if (status.minimized) {stop();report("minimized");return;}
        if (!peer || source!==status.id) {
          stop();
          source=status.id;
          report("connecting");
          peer=connect(el,lost,()=>{
            if (!disposed) setFeed({phase:"live",viewport:status.viewport});
          });
        }
        const active=peer;
        const next=await active.read();
        if (!disposed && active===peer && next) setFeed({...next,viewport:status.viewport});
      } catch {
        if (disposed) return;
        stop();
        if (pendingStart && canStart.current && !document.hidden) {
          // One start per entry. A deliberate stop must not trigger a restart loop.
          pendingStart=false;
          unavailable="starting";
          report("starting");
          // The first valid identity can arrive before the launcher returns.
          // Continue probing, and never let a late response hide a live frame.
          void startPublisher(session,pid).then(result=>{
            if (disposed || discovered) return;
            unavailable=result==="connecting"?"offline":result;
            report(result);
          });
        } else report(pendingStart?"waiting":unavailable);
        if (unavailable==="starting") delay=250;
      } finally { if (!disposed) timer=window.setTimeout(()=>void poll(),peer?900:delay); }
    };
    report("connecting");
    void poll();
    return ()=>{disposed=true;window.clearTimeout(timer);stop();};
  },[enabled,visible,session,pid,attempt]);
  return {ref,feed,retry,automatic};
}
