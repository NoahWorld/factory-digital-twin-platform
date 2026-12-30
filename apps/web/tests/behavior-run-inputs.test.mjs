import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web=createRequire(new URL("../package.json",import.meta.url));
const {build}=createRequire(web.resolve("vite"))("esbuild");
const {outputFiles}=await build({
  stdin:{contents:'export * from "./run-inputs"; export {inputsFor,pointLabel} from "./editor";',
    resolveDir:fileURLToPath(new URL("../src/behavior/",import.meta.url))},
  bundle:true,write:false,format:"esm",define:{"import.meta.env.VITE_API_BASE_URL":'""'},
});
const {inputsFor,pointLabel,encodeRunPoint,decodeRunPoint,numericSample}=
  await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].contents).toString("base64"));

const point={runId:"run-001",frameId:"f",objectId:"Meter0",kind:"display",at:null};
const binding=(p=point)=>({projectId:"line",versionId:"2",point:encodeRunPoint(p)});
const meter={frameId:"f",objectId:"Meter0",kind:"display",points:[[0,"0"],[2.5,"3.00"],[5,6]]};
const record=(channels=[meter])=>({id:"run-001",version:2,projectId:"line",status:"ready",seconds:10,
  result:{scopes:[{frameId:"f",seconds:10,dynamics:{channels}}]}});
function mock(t) {
  const signal=new AbortController().signal;
  const context={calls:0,signal,run:record()};
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    context.calls++;
    assert.equal(url,"/api/v1/plant-projects/line/runs/run-001");
    assert.equal(init.signal,signal);
    assert.equal(init.cache,"no-store");
    assert.equal(init.method??"GET","GET");
    return context.run?Response.json({run:context.run}):Response.json({error:"not_found"},{status:404});
  });
  return context;
}
const documentFor=source=>({id:"main",nodes:[],variables:{投入:800},bindings:{投入:source}});

test("only finite numeric samples are accepted, including numeric Meter text and zero",()=>{
  for(const value of ["",null,true,false,"  ","0x30","1e309","1瓶","3,000",[],{},Infinity,NaN])
    assert.equal(numericSample(value),undefined);
  assert.equal(numericSample(" 0 "),0);
  assert.equal(numericSample("2.48E-2"),0.0248);
  assert.equal(numericSample(-1.5),-1.5);
});

test("record references round-trip without values and reject bad identifiers, times and operations",()=>{
  assert.deepEqual(decodeRunPoint(encodeRunPoint(point)),point);
  assert.match(pointLabel(encodeRunPoint(point)),/终点.*Meter0/);
  for(const invalid of [{kind:"rotation"},{at:-1},{at:Infinity},{at:NaN},{at:"0"},{runId:".."},
    {runId:"a/b"},{frameId:""},{objectId:"x".repeat(520)}])
    assert.throws(()=>encodeRunPoint({...point,...invalid}));
  assert.equal(decodeRunPoint("run:bogus"),undefined);
});

test("one fetch per record and run across parent and subtree, selecting the last sample at or before the given second",async t=>{
  const ctx=mock(t);
  ctx.run=record([meter,...["count","variable","chart"].map(kind=>({...meter,kind,points:[[0,7]]}))]);
  const doc=documentFor(binding());
  doc.nodes.push({kind:"subtree",treeId:"sub"});
  const child={id:"sub",nodes:[],variables:{初始:99,中间:99,累计:99,数值:99,图表:99},bindings:{
    初始:binding({...point,at:0}),中间:binding({...point,at:4.5}),
    累计:binding({...point,kind:"count"}),数值:binding({...point,kind:"variable"}),图表:binding({...point,kind:"chart"})}};
  assert.deepEqual({...await inputsFor(doc,[child],ctx.signal)},{投入:6,初始:0,中间:3,累计:7,数值:7,图表:7});
  assert.equal(ctx.calls,1);
  assert.equal(doc.variables.投入,800);
  ctx.run=record([{...meter,points:[[0,9]]}]);
  assert.equal((await inputsFor(doc,[],ctx.signal)).投入,9);
  assert.equal(ctx.calls,2);
});

test("mismatched project, version or record, pending, missing and incomplete results cannot fall back to defaults",async t=>{
  const ctx=mock(t);
  const doc=documentFor(binding());
  for(const changes of [{id:"other"},{projectId:"other"},{version:1},{status:"processing"},{seconds:20},{result:undefined}]) {
    ctx.run={...record(),...changes};
    await assert.rejects(inputsFor(doc,[],ctx.signal),/不匹配|未完整运行/);
  }
  ctx.run=null;
  await assert.rejects(inputsFor(doc,[],ctx.signal),/无法读取仿真记录/);
});

test("missing, ambiguous, nonnumeric and out-of-range samples do not substitute future values or other channels",async t=>{
  const ctx=mock(t);
  const doc=documentFor(binding());
  for(const channels of [[],[meter,meter],[{...meter,frameId:"other"}],[{...meter,kind:"count"}],
    [{...meter,points:[[0,50],[6,"—"]]}],[{...meter,points:[[0,5],[0,1]]}]]) {
    ctx.run=record(channels);
    await assert.rejects(inputsFor(doc,[],ctx.signal),/缺少唯一有效/);
  }
  ctx.run=record([{...meter,points:[[1,5]]}]);
  for(const at of [0,10.001])await assert.rejects(inputsFor(documentFor(binding({...point,at})),[],ctx.signal),/缺少唯一有效/);
  const calls=ctx.calls;
  for(const source of [{...binding(),point:"run:bad"},{...binding(),projectId:".."}])
    await assert.rejects(inputsFor(documentFor(source),[],ctx.signal),/无效/);
  assert.equal(ctx.calls,calls);
});
