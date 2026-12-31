import assert from "node:assert/strict";
import { test } from "node:test";
import { collectChanges, restorePlan, runBody } from "../src/plant-lines/model.ts";
import { importedValues, orderStatus, outputFor, toDateInput, wholeNumber } from "../src/plant-lines/orders.ts";

test("multi-product allocations count each line once and require every outlet",()=>{
  const order={projectId:"p",version:1,frameId:"root",seconds:60,changes:["a","a","b"].map((frameId,i)=>
    ({frameId,objectId:"d",key:"SmtA"+(i+1),value:1}))};
  const outputs=[{frameId:"a",objectId:"d",count:2},{frameId:"b",objectId:"d",count:1}];
  const run={...order,status:"ready",result:{scopes:[{seconds:60,outputs}]}};
  assert.equal(outputFor(order,run),3);
  outputs.pop();
  assert.equal(outputFor(order,run),undefined);
});

test("pending, absent, failed and zero counts have distinct meanings", () => {
  assert.equal(orderStatus(null, 50).label, "待计算");
  for (const [status, label] of [["queued", "排队中"], ["processing", "计算中"], ["failed", "计算失败"]]) {
    const value = orderStatus({ status, count: 90 }, 50);
    assert.equal(value.label, label);
    assert.equal(value.delta, undefined);
  }
  for (const count of [null, undefined, -1, 1.1, NaN]) {
    assert.equal(orderStatus({status: "ready", count}, 50).label, "缺少出口数据");
  }
  assert.equal(orderStatus({status:"ready",count:0}, 50).delta, -50);
  const done = orderStatus({status:"ready",count:72}, 50);
  assert.equal(done.delta, 22);
  assert.equal(done.percent, 100);
  assert.equal(orderStatus({status:"ready",count:50},50).label,"产能达标");
});

test("comparison uses just the chosen outlet of a complete run in the same scope", () => {
  const order = {projectId:"p",version:2, frameId:"all",seconds:600, outlet:{frameId:"a",objectId:"end"}};
  const scope = {seconds:600, outputs:[{...order.outlet,count:0},{frameId:"a",objectId:"waste",count:70}]};
  const other = {seconds:600, outputs:[{frameId:"b",objectId:"end",count:12}]};
  const run = {...order, status:"ready", result:{scopes:[scope, other]}};
  assert.equal(outputFor(order, run),0);
  assert.equal(outputFor({...order,outlet:other.outputs[0]},run),12);
  for (const change of [{version:1},{seconds:300},{projectId:"other"},{frameId:"a"},{status:"failed"},
    {result:{scopes:[scope, {...other,seconds:599}]}},{result:{scopes:[scope,scope]}},{result:{scopes:[other]}}]) {
    assert.equal(outputFor(order,{...run,...change}),undefined);
  }
});

test("order plans restore only supported parameters in scope and keep targets out of the Plant request", () => {
  const frames = [{id:"a", controller:true, objects:[{id:"machine", type:"Station", parameters:[{key:"ProcTime",value:"30"}]}]}];
  const override = {frameId:"a",objectId:"machine",key:"ProcTime",value:15};
  const plan = {frameId:"all",version:1,seconds:3600,changes:[override]};
  const draft = restorePlan(frames, plan);
  assert.deepEqual(collectChanges(Object.values(draft), frames).changes,plan.changes);
  for (const change of [{frameId:"b"},{objectId:"other"},{key:"Wrong"},{value:-2}]) {
    assert.equal(restorePlan(frames,{...plan,changes:[{...override,...change}]}),undefined);
  }
  const small = restorePlan(frames, {...plan,changes:[{...override,value:1.25e-7}]});
  assert.equal(Object.values(small)[0].text, "0.000000125");
  assert.equal(restorePlan(frames,{...plan,changes:[override,override]}),undefined);
  assert.deepEqual(JSON.parse(runBody({...plan,quantity:100,number:"O",note:"note"})),plan);
});

test("source references, local delivery time and integer limits round trip", () => {
  const source = {kind:"schedule",path:".Schedule",rows:[{reference:"O1",quantity:15,line:"West"}]};
  assert.deepEqual(importedValues(source,0),{number:"O1 · West",quantity:"15",note:"排产计划 / .Schedule / O1 · West"});
  assert.equal(toDateInput(null),"");
  assert.equal(toDateInput(new Date(2027,1,1,9,12).toISOString()),"2027-02-01T09:12");
  for (const value of ["", "0", "1e3", "86401", "-1", "0.5"]) assert.equal(wholeNumber(value,86400), undefined);
  assert.equal(wholeNumber("86400",86400),86400);
});
