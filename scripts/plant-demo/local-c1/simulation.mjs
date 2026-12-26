// The simulated controller owns the line clock. The review transport only samples it.
import { atTime, baseline, simulate, SHIFT, STOP_TIME } from '../../../apps/web/src/plant/line.ts';

export const titles={start:'启动整线',stop:'停止整线',open:'开启防护门',close:'关门复位'};
export const modes={RUN:'运行',STOP:'停机',INTERLOCK:'联锁停机'};
export function startState() {
  return {run:simulate(baseline), t:1208, mode:'RUN', speed:1, events:[], playing:true};
}
export function readback(s) {
  return {...atTime(s.run,s.t),mode:s.mode,doorOpen:s.mode==='INTERLOCK',speed:s.speed};
}
function record(s,action,ok=true) {
  const event={seq:s.events.length+1, t:s.t, action, ok, mode:s.mode, out:atTime(s.run,s.t).out};
  return {...s,events:[...s.events,event]};
}
export function command(s,key) {
  if (!Object.hasOwn(titles,key)) throw new Error('未定义的仿真指令 '+key);
  const locked=s.mode==='INTERLOCK';
  if (locked && key!=='close') return record(s,titles[key]+'（门已开）',false);
  if (key==='close' && !locked) return record(s,'防护门已关闭',false);
  if (key==='start' && s.t>=SHIFT) return record(s,'班次已结束',false);
  const mode={open:'INTERLOCK',close:'STOP',start:'RUN',stop:'STOP'}[key];
  return record({...s,mode,playing:mode==='RUN'},titles[key]);
}
export function study(s,settings) {
  const run=simulate(settings);
  const t=settings.stop ? STOP_TIME+Math.min(180,settings.stop*30) : s.t;
  return record({...s,run,t},'重算班次 / '+run.total+' 块');
}
export function step(s,dt) {
  if (s.mode!=='RUN'||!s.playing) return s;
  const t=Math.min(SHIFT,s.t+dt*s.speed);
  return {...s,t,playing:t<SHIFT};
}
