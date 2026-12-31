import { test } from "node:test";
import assert from "node:assert/strict";
import { csv, demoData, filterRuns, frameAt, isClipValid, makeTimeline, snapshotData } from "../src/plant-lines/monitor.ts";
import { monitorStats, runStats, statsCsv } from "../src/plant-lines/monitor-stats.ts";
import { sceneReadings } from "../src/plant-lines/dynamic-scene.ts";
import { indexChannels, outletTotal, uniqueStates, equipmentAt } from "../src/plant-lines/dynamics.ts";
import { bindScene } from "../src/plant-lines/bindings.ts";

const owner = {frameId:"f", objectId:"a"};
const frame = {id:"f",objects:[{id:"a"},{id:"b"}]};
const sample = (at,points=[],source="monitor") => ({at:new Date(at).toISOString(),points,source});

test("restricted frames omit masked values from animation and numeric export",()=>{
  const data=sample(12,[{...owner,kind:"count",masked:true,value:"已脱敏"},{...owner,kind:"state",value:"working"}]);
  const snapshot=snapshotData(data);
  assert.deepEqual(snapshot[0].channels.map(c=>c.kind),["state"]);
  const stats=monitorStats([data]);
  assert.equal(stats[0].n,0);
  assert.equal(stats[0].rejected,1);
  assert.equal(stats[0].first,undefined);
  assert.equal(stats[1].first,"working");
});

test("SMT history CSV keeps the operating state but leaves masked readings out of all value columns",()=>{
  const at=Date.parse("2026-01-01T08:01:00+08:00");
  const oven={frameId:"line",objectId:"oven"};
  const points=[{...oven,kind:"state",value:"working"},
    {...oven,kind:"count",value:1280},{...oven,kind:"variable",value:"218 °C"},
    {...oven,kind:"display",value:"LOT-DEMO-26"}];
  const render=(list)=>statsCsv(monitorStats([sample(at,list)]),"demo-twin",1,"history","monitor",at,at);
  const full=render(points);
  const restricted=render(points.map(p=>p.kind==="state"?p:{...p,masked:true,value:"已脱敏"}));
  for(const value of ["1280","218 °C","LOT-DEMO-26"]){
    assert.ok(full.includes(value));
    assert.ok(!restricted.includes(value));
  }
  const [header,state,...masked]=restricted.split("\r\n");
  assert.match(header,/首值.*末值.*最小值.*最大值/);
  assert.match(state,/"working","working"/);
  assert.equal(masked.length,3);
  for(const row of masked)assert.match(row,/"0","1","0","","","",""$/);
});

test("simulation filters by local submission day, status, exact scope and task or changed parameter",()=>{
  const first={id:"run-d5",frameId:"all",seconds:3600,changes:[],createdAt:"2026-12-21T23:59:59.999",status:"ready"};
  const next={...first,id:"run-d6",frameId:"f",status:"failed",createdAt:"2026-12-22T00:00:00",changes:[{...owner,key:"ProcTime"}]};
  const runs=[first,next];
  assert.deepEqual(filterRuns(runs,"D5","ready","all","2026-12-21","2026-12-21"),[first]);
  assert.deepEqual(filterRuns(runs,"","","","2026-12-22",""),[next]);
  assert.deepEqual(filterRuns(runs,"proc","","f","",""),[next]);
  assert.deepEqual(filterRuns(runs,"基线","failed","","",""),[]);
  for (const [start,end] of [[-1,100],[100,100],[10,1],[1,3601],[NaN,10]]) assert.equal(isClipValid(first,start,end),false);
  assert.ok(isClipValid(first,0,3600));
  assert.ok(isClipValid(first,5.25,5.5));
});

test("history separates demo, includes endpoints, tolerates gaps and can seek backward",()=>{
  const data=[sample(2200),sample(600),sample(1500),sample(900,[],"demo"),sample(2500)];
  const {frames,ticks,duration}=makeTimeline(data,"monitor",600,2200);
  assert.deepEqual(ticks,[0,.9,1.6]);
  assert.equal(duration,1.6);
  assert.equal(frameAt(ticks,1.6),2);
  assert.equal(frameAt(ticks,.899),0);
  assert.equal(frameAt(ticks,.9),1);
  assert.equal(frameAt(ticks,1.1),1);
  assert.equal(frames[0].sample,data[1]);
  assert.equal(makeTimeline(data,"demo").frames.length,1);
  assert.equal(frameAt([],0),-1);
  assert.equal(frameAt([0],0),0);
  assert.equal(makeTimeline([sample(1000)],"monitor",1000,1000).duration,0);
});

test("external snapshots share the same device mapping as runs and never leak stale or bad points",()=>{
  const snapshot=sample(1300,[
    {...owner,kind:"count",value:21},
    {...owner,kind:"state",value:"working",quality:"good"},
    {...owner,kind:"visible",value:false,quality:"bad"},
    {...owner,kind:"display",value:"fault",quality:"uncertain"},
    {...owner,kind:"rotation",value:[0,0,1,0]},
    {...owner,kind:"position",value:[2,3,4]},
    {...owner,frameId:"other",kind:"state",value:"blocked"},
  ]);
  const dynamics=snapshotData(snapshot);
  assert.equal(indexChannels([frame],dynamics).length,4);
  assert.deepEqual(sceneReadings(frame,bindScene(dynamics,[]))(0).get("a"),{
    count:21,state:"working",position:[2,3,4],rotation:[0,0,1,0],initialRotation:[0,0,0,1],
  });
  assert.equal(sceneReadings(frame,snapshotData(sample(1400))),undefined);
  assert.equal(snapshot.points.length,7);
  assert.deepEqual(snapshotData(),[]);
});

test("local demo uses supplied object IDs, respects the API budget and labels every sample",()=>{
  const many={id:"devices",objects:Array.from({length:1800},(_,i)=>({id:"d"+i}))};
  const demo=demoData([frame,many],1400);
  assert.equal(demo.source,"demo");
  assert.equal(demo.points.length,3000);
  assert.equal(indexChannels([frame,many],snapshotData(demo)).length,3000);
  assert.deepEqual(demo.points[0],{...owner,kind:"state",value:"working"});
  assert.equal(new Set(demo.points.map(p=>[p.frameId,p.objectId,p.kind].join("/"))).size,3000);
});

test("demo skips model controls without filtering imported telemetry",()=>{
  const types=["EventController","Comment","DataTable","Display","Method","Button","Station","Conveyor","CustomMachine"];
  const f={id:"shop",objects:types.map(type=>({id:type,type}))};
  const sample=demoData([f],1700);
  assert.deepEqual(sample.points.filter(p=>p.kind==="state").map(p=>p.objectId),["Station","Conveyor","CustomMachine"]);
  const actual={source:"monitor",at:sample.at,points:[{frameId:"shop",objectId:"Display",kind:"count",value:7}]};
  assert.equal(snapshotData(actual)[0].channels[0].objectId,"Display");
});

test("CSV quotes all cells, protects untrusted text, preserves numeric negatives and UTF-8",()=>{
  assert.equal(csv([['a,"b"'," =3+4",-5,"设备"]]),'\ufeff"a,""b""","\' =3+4","-5","设备"');
});

test("interval statistics preserve held values, ignore rejected measurements and do not invent samples",()=>{
  const channel={...owner,kind:"count",points:[[0,0],[5,8],[9,10]]};
  const [held]=runStats([{channel,step:1}],1,4);
  assert.equal(held.n,0);
  assert.equal(held.first,0);
  assert.equal(held.last,0);
  const [partial]=runStats([{channel,step:1}],4,8);
  assert.equal(partial.n,1);
  assert.equal(partial.min,0);
  assert.equal(partial.max,8);
  assert.equal(partial.changes,1);
  const [row]=monitorStats([
    sample(0,[{...owner,kind:"count",value:-3}]),
    sample(1,[{...owner,kind:"count",value:250,quality:"bad"}]),
    sample(2,[{...owner,kind:"count",value:10}]),
  ]);
  assert.equal(row.max,10);
  assert.equal(row.changes,1);
  assert.equal(row.rejected,1);
  assert.match(statsCsv([row],"project",1,"history","demo","start","end",true),/"是","f","a","累计进入","2","1","1","-3","10","-3","10"/);
});

test("scope state metrics count unique sampled devices and not duplicated channels, material or labels",()=>{
  const identical={...frame,id:"other"};
  const ch={...owner,kind:"state",points:[[0,"working"],[10,"blocked"]]};
  const channels=[ch,ch,{...ch,frameId:"other"},{...ch,objectId:"b",points:[[3,"failed"]]},
    {...owner,kind:"count",points:[[0,7000]]}];
  const readings=indexChannels([frame,identical],[{channels,step:1}]);
  const states=uniqueStates(readings);
  assert.deepEqual(equipmentAt(states,0),{total:2,working:2,blocked:0,failed:0});
  assert.deepEqual(equipmentAt(states,10),{total:3,working:0,blocked:2,failed:1});
  assert.equal(equipmentAt(states,4).working,2);
});

test("outlet totals are exact even when aggregate counts exceed the safe integer range",()=>{
  const outputs=[{count:Number.MAX_SAFE_INTEGER},{count:2},{count:0}];
  assert.equal(outletTotal(outputs),9007199254740993n);
  assert.equal(outputs[0].count,Number.MAX_SAFE_INTEGER);
  assert.equal(outletTotal([{count:50},{count:10}]),60n);
});
