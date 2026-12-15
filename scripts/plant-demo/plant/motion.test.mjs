import assert from "node:assert/strict";
import test from "node:test";
import { motionTime, nextMotion } from "../../../apps/web/src/plant/motion.ts";

test("the render cursor never rewinds or passes confirmed Plant events",()=>{
  for(const speed of [1,3,10,30,120,600]) {
    let previous=0, t=0, seen=0, clock;
    for(const ms of [200,505,720,990,1198,1477,1720]) {
      const arrival=ms+ms%119;
      const before=clock ? motionTime(clock,arrival) : previous;
      t=ms*speed/1000;
      clock=nextMotion(clock,previous,t,speed,ms,arrival);
      assert(clock);
      assert.equal(motionTime(clock,arrival),before);
      for(let render=arrival;render<arrival+125;render+=16.66) {
        const shown=motionTime(clock,render);
        assert(shown>=seen && shown<=t);
        seen=shown;
      }
      previous=t;
    }
    assert.equal(motionTime(clock,9999),t);
  }
});

test("new runs, speed changes, late or missing data snap to a verified sample",()=>{
  const clock=nextMotion(undefined,19,20,3,2000,2030);
  assert(clock);
  for (const [time,speed,captured] of [[20,3,2250],[0,3,2250],[21,30,2250],[25,3,2250],[21,3,1200]]) {
    assert.equal(nextMotion(clock,20,time,speed,captured,2300),undefined);
  }
});

test("active-viewer timing reaches the same event earlier and keeps old bridges compatible",()=>{
  const m=nextMotion(undefined,100,103,30,1000,1050,175);
  const old=nextMotion(undefined,100,103,30,1000,1050);
  assert.equal(m.end,1175);
  assert.equal(motionTime(m,1175),103);
  assert.equal(old.end,1445);
  assert(motionTime(old,1175)<103);
  let clock=m;
  for (let step=1;step<=80;step++) {
    const time=103+step*3, sample=1000+100*step, arrival=sample+step%47;
    const cursor=motionTime(clock,arrival);
    clock=nextMotion(clock,time-3,time,30,sample,arrival,175);
    assert.equal(motionTime(clock,arrival),cursor);
    assert(cursor<time);
    assert.equal(motionTime(clock,sample+175),time);
  }
});
