import { test } from "node:test";
import assert from "node:assert/strict";
import { stateSeconds, downstreamStates, dynamicText, indexChannels, valueAt } from "../src/plant-lines/dynamics.ts";
import { runSummary } from "../src/plant-lines/model.ts";

test("dynamic results also work without any material stays", () => {
  const channel = { frameId: "a", objectId: "1", kind: "display", points: [[2, 0], [4, 15]] };
  const dynamics = { step: 1, channels: [channel, { ...channel, frameId: "b" }] };
  const run = { status: "ready", seconds: 5, result: { scopes: [{ seconds: 5, outputs: [], dynamics }] } };
  const frames = ["a", "b"].map(id => ({ id, objects: [{ id: "1", name: "duplicate" }] }));
  const data = runSummary(run).dynamics;
  assert.equal(indexChannels(frames, data).length, 2);
  assert.equal(indexChannels(frames.slice(0, 1), data).length, 1);
  assert.equal(valueAt(channel, 3.999), 0);
  assert.equal(valueAt(channel, 4), 15);
  assert.equal(valueAt(channel, 1), undefined);
  assert.equal(dynamicText("display", 0), "0");
  assert.equal(dynamicText("visible", false), "隐藏");
  assert.deepEqual(runSummary({ ...run, seconds: 6 }).dynamics, []);
});

test("delta positions hold at rest and quaternion interpolation takes the short arc", () => {
  const channel = { kind: "position", points: [[0, [3, 1, 0]], [10, [7, 1, 2]]] };
  assert.deepEqual(valueAt(channel, 9), [3, 1, 0]);
  assert.deepEqual(valueAt(channel, 9.5), [5, 1, 1]);
  assert.deepEqual(valueAt(channel, 9, 2), [5, 1, 1]);
  const q = { kind: "rotation", points: [[0, [0, 0, 0, 1]], [1, [0, 0, 0, -1]]] };
  assert.deepEqual(valueAt(q, .5), [0, 0, 0, 1]);
  q.points[1][1] = [0, 0, 1, 0];
  assert.ok(Math.abs(valueAt(q, .5)[2] - Math.SQRT1_2) < 1e-8);
  assert.equal(valueAt({ kind: "state", points: [[0, "idle"], [2, "working"]] }, 1.999), "idle");
});

test("blocked diagnostics follow only known outgoing links within one frame", () => {
  const f={id:"f",objects:["a","b","c","d"].map(id=>({id})),topology:{edges:[
    {from:"a",to:"b"},{from:"b",to:"c"},{from:"c",to:"d"}]}};
  const data=indexChannels([f,{...f,id:"other"}],[{step:1,channels:[
    ...["a","b","c"].map(objectId=>({objectId,frameId:"f",kind:"state",points:[[0,"blocked"],[10,objectId==="c"?"paused":"blocked"]]})),
    {objectId:"b",frameId:"other",kind:"state",points:[[0,"failed"]]}
  ]}]);
  const trace=time=>downstreamStates(data[0],data,time).map(r=>[r.device.id,r.state,r.branch]);
  assert.deepEqual(trace(10),[["b","blocked",false],["c","paused",false]]);
  assert.deepEqual(trace(0).at(-1),["d",undefined,false]);
  f.topology.edges[2].to="a";
  assert.equal(trace(0).length,2);
  f.topology.edges.push({from:"a",to:"d"});
  assert.deepEqual(trace(10),[["b","blocked",true],["d",undefined,true]]);
  delete f.topology;
  assert.deepEqual(trace(0),[]);
});

test("device durations sum changes to the actual controller end, including a fractional tail",()=>{
  const channel={kind:"state",points:[[0,"working"],[2,"idle"],[3,"blocked"],[9,"working"],[10,"paused"]]};
  assert.deepEqual(stateSeconds(channel,10.5),{working:3,blocked:6,idle:1,occupied:0,setup:0,failed:0,paused:0.5});
  assert.equal(stateSeconds({kind:"state",points:[[0,"occupied"]]},3600).occupied,3600);
  assert.equal(stateSeconds({kind:"state",points:[[0,"working"],[5,"blocked"]]},5).blocked,0);
  for(const points of [[],[[1,"idle"]],[[0,"fault"]],[[0,"working"],[6,"idle"]],[[0,"working"],[4,"idle"],[2,"failed"]]]){
    assert.equal(stateSeconds({kind:"state",points},5),undefined);
  }
  assert.equal(stateSeconds(undefined,10),undefined);
});
