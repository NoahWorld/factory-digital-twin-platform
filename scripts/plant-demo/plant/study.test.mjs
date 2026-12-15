import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateTrial, increments } from "../../../apps/web/src/plant/study.ts";
import { automaticReport } from "../../../apps/web/src/plant/studyReport.ts";
import { baseline, describeLine, stations } from "../../../apps/web/src/plant/line.ts";

function batch(runId, settings, out, inLine) {
  const line=describeLine({...baseline,...settings});
  return {runId, settings:line.settings, out, inLine, loaded:out+inLine, name:runId,
    cycle:line.cycles[line.bottleneck], constraint:stations.filter(s=>line.limiting.includes(s.id)).map(s=>s.label).join("、"),
    hourly:Array.from({length:8},(_,i)=>Math.floor((i+1)*out/8))};
}
const base=batch("base",{},954,8);
const fast=batch("fast",{placer:15},1193,14);
const pause=batch("pause",{stop:10},939,8);

test("shift comparison quantifies throughput and WIP in both directions",()=>{
  const up=evaluateTrial(fast,base,1193);
  assert.equal(up.diff,239);
  assert.equal(up.change,"增产 239 块（25.1%）");
  assert.equal(up.goal,"刚好达标");
  assert.match(up.wip,/增加 6 块/);
  assert.match(up.constraint,/高速贴片.*AOI 检测/);
  const down=evaluateTrial(pause,base,950);
  assert.equal(down.change,"减产 15 块（1.6%）");
  assert.match(down.goal,/未达标，还差 11 块/);
  assert.match(down.setup,/计划停检/);
  assert.equal(evaluateTrial(base,fast,900).goal,"达标，超出 54 块");
  assert.equal(increments(fast).reduce((a,b)=>a+b,0),1193);
});

test("ties, same settings and multiple factors have qualified conclusions",()=>{
  const multi=evaluateTrial(batch("tied",{placer:18,aoi:18},1591,12),base);
  assert.match(multi.constraint,/高速贴片、回流焊、AOI 检测/);
  assert.equal(multi.changes.length,2);
  assert.match(multi.caution,/单项贡献/);
  assert.match(evaluateTrial(batch("repeat",{},952,8),base).caution,/同参结果不一致/);
  const flat=evaluateTrial(batch("buffer",{capacity:7},954,8),base);
  assert.equal(flat.change,"产出持平");
  assert.match(flat.caution,/未观察到/);
});

test("no baseline or a zero baseline never invents a percentage",()=>{
  const result=evaluateTrial(pause);
  assert.equal(result.diff,undefined);
  assert.equal(result.percent,undefined);
  assert.equal(result.goal,undefined);
  assert.equal(evaluateTrial(base,batch("zero",{},0,0)).change,"增产 954 块");
});

test("automatic reports use a distinct standard shift, retain identities and escape strings",()=>{
  const origin={source:"Plant 实时",session:"abc123",version:"2606",modelSha256:"model-id"};
  const html=automaticReport({...fast,runId:"<script>bad()</script>"},[fast,pause,base],origin);
  for (const label of ["Plant Simulation · 实时","abc123","model-id","base","增产 239 块","在制增加 6 块","&lt;script&gt;"]) {
    assert.ok(html.includes(label),label);
  }
  assert.ok(!html.includes("<script>"));
  assert.match(automaticReport(base,[base,fast],origin),/未选择独立对照/);
});

test("only distinct, balanced shifts and positive whole targets can be reported",()=>{
  for (const bad of [{...fast,loaded:0},{...fast,hourly:[0,fast.out]},
    {...fast,hourly:[200,100,...fast.hourly.slice(2)]},{...fast,hourly:base.hourly}]) {
    assert.throws(()=>evaluateTrial(bad,base));
    assert.throws(()=>evaluateTrial(base,bad));
  }
  assert.throws(()=>evaluateTrial(base,base));
  for (const invalid of [0,-1,4.75,NaN,Infinity]) assert.throws(()=>evaluateTrial(fast,base,invalid));
});
