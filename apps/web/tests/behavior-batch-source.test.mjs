import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web=createRequire(new URL("../package.json",import.meta.url));
const {build}=createRequire(web.resolve("vite"))("esbuild");
const {outputFiles}=await build({
  stdin:{contents:'export * from "./batch-source"; export {decodeRunPoint} from "./run-inputs";',
    resolveDir:fileURLToPath(new URL("../src/behavior/",import.meta.url))},
  bundle:true,write:false,format:"esm",define:{"import.meta.env.VITE_API_BASE_URL":'""'},
});
const {batchHref,parseBatchLink,bottlingFrame,batchTarget,batchScope,metersFor,batchValues,linkedBatch,decodeRunPoint}=
  await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].contents).toString("base64"));

function sample() {
  const objects=[
    {id:"s",name:"EmptyBottles",type:"Source",parameters:[{key:"Number",value:"60"}]},
    {id:"f",name:"Filler",type:"Station"},{id:"d",name:"Dispatch",type:"Drain"},
    ...[0,1,2].map(i=>({id:"c"+i,name:"Meter"+i,type:"Display"})),
  ];
  const frame={id:"line",name:"Bottling",objects};
  const project={id:"水果&线",version:2,status:"ready",frames:[{name:"Other"},frame]};
  const channels=[[[0,1],[35,"8"]],[[0,1],[59,2],[64,0]],[[0,0],[59,6],[64,8]]].map((points,i)=>({
    frameId:"line",objectId:"c"+i,kind:"display",points}));
  const scope={frameId:"line",seconds:100,dynamics:{channels}};
  const change={frameId:frame.id,objectId:"s",key:"Number",value:8};
  const run={id:"trial-1",version:2,projectId:project.id,status:"ready",frameId:"all",seconds:100,
    changes:[{...change,frameId:"other",value:99},change],result:{scopes:[scope]}};
  return {objects,frame,project,channels,scope,change,run};
}

test("matches a unique bottling frame by structure, independent of project name, IDs, file and object order",()=>{
  const {objects,frame,project,scope,channels}=sample();
  objects.reverse();channels.reverse();
  assert.equal(bottlingFrame(project),frame);
  assert.deepEqual(batchValues(metersFor(frame,scope),63.75),{投入:8,在制:2,出货:6});
  assert.deepEqual(batchValues(metersFor(frame,scope),64),{投入:8,在制:0,出货:8});
  assert.equal(bottlingFrame({...project,frames:[frame,frame]}),undefined);
  assert.equal(bottlingFrame({...project,frames:[{...frame,objects:objects.slice(0,3)}]}),undefined);
});

test("a dynamic source has no predicted batch size until its program runs",()=>{
  const {frame,run}=sample();
  const edit={key:"BehaviorProgram",slots:[{kind:"Number",frameId:"line",objectId:"s"}],
    steps:[{kind:"set",slot:0,value:2}]};
  run.changes.push(edit);
  assert.equal(batchTarget(frame,run),undefined);
  edit.steps=[{kind:"feedOne",frameId:"line",objectId:"s"}];
  assert.equal(batchTarget(frame,run),undefined);
  edit.steps=[{kind:"condition",slot:0}];
  assert.equal(batchTarget(frame,run),8);
});

test("file target and submitted Number are distinct; never assume 60 for unlimited or ambiguous feeds",()=>{
  const {project,frame,change,run}=sample();
  assert.equal(batchTarget(frame,{...run,changes:[]}),60);
  assert.equal(batchTarget(frame,run),8);
  const tree=linkedBatch(project,run,59);
  assert.equal(tree.nodes.find(n=>n.id==="output").value,8);
  assert.deepEqual(tree.variables,{投入:0,在制:0,出货:0});
  for(const [i,key] of ["投入","在制","出货"].entries()) {
    assert.deepEqual(decodeRunPoint(tree.bindings[key].point),{
      runId:run.id,frameId:frame.id,objectId:"c"+i,kind:"display",at:59,
    });
  }
  change.value=-1;
  assert.throws(()=>linkedBatch(project,run,null),/连续投料/);
  change.value=0;
  assert.equal(batchTarget(frame,run),0);
  assert.throws(()=>linkedBatch(project,run,null),/未安排投料/);
  for(const value of [1.1,NaN,undefined,null]) {
    change.value=value;
    assert.throws(()=>linkedBatch(project,run,null),/投料数量/);
  }
  assert.equal(batchTarget(frame,{...run,changes:[change,change]}),undefined);
});

test("do not substitute missing, duplicate, non-numeric, fractional, out-of-order or future readings",()=>{
  const {frame,scope,channels,project,run}=sample();
  for (const points of [[],[[59,4]],[[0,"离线"]],[[0,-1]],[[0,1.5]],[[0,1],[0,2]],[[0,1],[101,4]]]) {
    channels[0].points=points;
    assert.equal(batchValues(metersFor(frame,scope),45),undefined);
    assert.throws(()=>linkedBatch(project,run,45),/读数/);
  }
  channels[0].points=[[0,0]];
  channels.push(channels[0]);
  assert.equal(metersFor(frame,scope),undefined);
  channels.pop();channels[0].frameId="other";
  assert.equal(metersFor(frame,scope),undefined);
});

test("never combine an incomplete, different frame, stale version or unrelated run with this project",()=>{
  const {frame,scope,project,run}=sample();
  assert.equal(batchScope(frame,run),scope);
  for(const changes of [{status:"processing"},{frameId:"other"},{seconds:90},{result:{scopes:[scope,scope]}},
    {result:{scopes:[scope,{frameId:"other",seconds:40}]}}]) {
    assert.equal(batchScope(frame,{...run,...changes}),undefined);
  }
  assert.throws(()=>linkedBatch(project,{...run,projectId:"other"},null),/不匹配/);
  assert.throws(()=>linkedBatch(project,{...run,version:1},null),/不匹配/);
  assert.throws(()=>linkedBatch(project,run,101),/读数/);
});

test("deep link pins the project, version, run and instant without copying counts",()=>{
  const {run}=sample();
  for(const at of [0,59.5,null]){
    const query=batchHref(run,at).split("?")[1];
    assert.deepEqual(parseBatchLink(query),{project:run.projectId,version:2,run:run.id,at});
    for(const extra of ["&at=-1","&at=NaN","&run=other","&at="])assert.equal(parseBatchLink(query+extra),undefined);
    assert.equal(parseBatchLink(query.replace(run.id,"..")),undefined);
  }
});
