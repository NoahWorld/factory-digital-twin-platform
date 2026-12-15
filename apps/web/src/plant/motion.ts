// Keep motion inside confirmed Plant time. Use a short playout buffer so the
// model can move at display cadence even though COM samples arrive in bursts.
export type Motion = {from:number; to:number; start:number; end:number; speed:number};
export function motionTime(m:Motion, now:number) {
  const ratio=Math.min(1,Math.max(0,(now-m.start)/(m.end-m.start)));
  return m.from+(m.to-m.from)*ratio;
}

export function nextMotion(previous:Motion|undefined, priorTime:number,
    time:number, speed:number, capturedAt:number, now:number, bufferMs?:number):Motion|undefined {
  if (time<=priorTime || (previous && previous.speed!==speed) ||
      time-priorTime>speed || now-capturedAt>800) return;
  const from=previous ? motionTime(previous,now) : priorTime;
  // Old bridges deliver a frame every ~300 ms and still need their longer buffer.
  const target=bufferMs===175 ? 175 : 445;
  const duration=Math.min(target+35,Math.max(60,capturedAt+target-now));
  return {from,to:time,speed,start:now,end:now+duration};
}
