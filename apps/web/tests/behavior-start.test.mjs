import test from "node:test";
import assert from "node:assert/strict";
import {belongsToLine,compileProgram,planStart,startHref,stopOutput} from "../src/behavior/live-start.ts";
import {parameterKey,readPlantRoute,runBody,programEnd,runSummary} from "../src/plant-lines/model.ts";

const key=stopOutput("A");
function tree(value){
  return {id:"t",name:"test",variables:{[key]:0},nodes:[
    {id:"root",kind:"root",name:"start",x:0,y:0,children:["action"]},
    {id:"action",kind:"set",name:"action",key,value,x:250,y:0,children:[]},
  ]};
}
const parameter={key:"Number",value:"60"};
const device={id:"s",type:"Source",name:"In",parameters:[parameter]};
const frame={id:"f",controller:true,objects:[device]};
const id=parameterKey(frame,device,parameter);
const binding={projectId:"A",versionId:"2",point:"parameter:"+id};
function quantity(value){
  const doc=tree(value);
  doc.variables={a:0};
  doc.bindings={a:binding};
  doc.nodes[1].key="a";
  return doc;
}

test("legacy stop is emitted to Plant and is scoped even when the name changes",()=>{
  const flow=planStart(tree(1),"A",1,[frame],{}).flow;
  assert.equal(flow.slots[0].kind,"stop");
  assert.equal(flow.steps[1].value,1);
  assert.throws(()=>planStart(tree(1),"B",1,[frame],{}));
  assert.throws(()=>planStart({...tree(1),variables:{[key]:1}},"A",1,[frame],{}));
});
test("zero is a native assignment, never a browser-side parameter override",()=>{
  const doc=quantity(0);
  assert.ok(belongsToLine(doc,"A",2));
  assert.ok(!belongsToLine(doc,"A",3));
  const {flow}=planStart(doc,"A",2,[frame],{});
  assert.equal(flow.key,"BehaviorProgram");
  assert.deepEqual(flow.slots,[{kind:"Number",frameId:"f",objectId:"s",index:0,value:0}]);
  assert.equal(flow.steps[1].value,0);
  assert.equal(parameter.value,"60");
});
test("guarded additions preserve initial parameters until Plant reaches the instruction",()=>{
  const doc=quantity(2);
  doc.nodes[1].kind="add";
  doc.nodes[0].children=["gate"];
  doc.nodes.push({id:"gate",kind:"guard",key:"a",name:"gate",value:40,op:">",children:["action"],x:100,y:0});
  const manual={[id]:{frame,device,parameter,text:"10"}};
  const {flow}=planStart(doc,"A",2,[frame],manual);
  assert.deepEqual(flow.steps.map(s=>s.kind),["root","guard","add"]);
  assert.equal(manual[id].text,"10");
});
test("wrong version, invalid numeric targets and conflicting controls are rejected",()=>{
  const doc=quantity(0);
  assert.throws(()=>planStart(doc,"A",1,[frame],{}));
  assert.throws(()=>planStart(doc,"B",2,[frame],{}));
  assert.throws(()=>planStart(doc,"A",2,[],{}));
  assert.throws(()=>planStart(quantity(1.2),"A",2,[frame],{}));
  assert.throws(()=>planStart({...doc,variables:{a:0,[key]:0},bindings:{[key]:binding}},"A",2,[frame],{}));
});
function singlePiece(){
  const ref={projectId:"A",version:2,frameId:"f",objectId:"s",label:"source"};
  return {id:"flow",name:"demo",variables:{},nodes:[
    {id:"r",kind:"root",children:["loop"]},
    {id:"loop",kind:"repeat",value:3,children:["seq"]},
    {id:"seq",kind:"sequence",children:["send","exit","gap"]},
    {id:"send",kind:"feedOne",target:ref,children:[]},
    {id:"exit",kind:"waitExit",target:{...ref,objectId:"out",label:"drain"},children:[]},
    {id:"gap",kind:"wait",value:2,children:[]},
  ].map(n=>({...n,x:0,y:0,name:n.kind}))};
}

test("activation order survives JSONB field reordering and changes force a new run",()=>{
  const doc=singlePiece();
  const flowFrame={...frame,objects:[device,{id:"out",name:"Out",type:"Drain",parameters:[]}]};
  const {flow}=planStart(doc,"A",2,[flowFrame],{});
  assert.equal(readPlantRoute(startHref(doc)).project,"A");
  assert.deepEqual(flow.steps.map(s=>s.kind),["root","repeat","sequence","feedOne","waitExit","wait"]);
  const body=c=>runBody({frameId:"all",seconds:600,version:2,changes:[c]});
  assert.equal(body(flow),body({...flow,steps:flow.steps.map(s=>Object.fromEntries(Object.entries(s).reverse()))}));
  const next=structuredClone(flow);
  next.steps[1].value=5;
  assert.notEqual(body(flow),body(next));
  assert.throws(()=>planStart(doc,"A",2,[frame],{}));
  assert.throws(()=>planStart(doc,"A",1,[flowFrame],{}));
});
test("subtrees expand independently in races and share their caller's variables",()=>{
  const child=singlePiece(), parent=quantity(1);
  parent.nodes[1]={...parent.nodes[1],kind:"race",children:["a","b"]};
  for(const id of ["a","b"])parent.nodes.push({id,x:0,y:0,name:id,kind:"subtree",treeId:child.id,children:[]});
  const compiled=compileProgram(parent,[child]);
  assert.equal(compiled.steps.filter(n=>n.kind==="feedOne").length,2);
  assert.equal(compiled.steps.filter(n=>n.kind==="root").length,1);
  assert.equal(compiled.steps[2].parent,1);
  child.nodes[4].target.version=3;
  assert.throws(()=>compileProgram(parent,[child]));
});

test("a controller alone anchors an immediate stop, without a device or a reserved variable name",()=>{
  const doc=tree(0);
  doc.variables={};
  doc.nodes[1]={id:"action",x:0,y:0,kind:"stop",name:"finish",children:[]};
  assert.throws(()=>compileProgram(doc),/开始/);
  doc.nodes[0].target={projectId:"A",version:2,frameId:"f",objectId:"controller",label:"Frame"};
  const {flow}=planStart(doc,"A",2,[frame],{});
  assert.deepEqual(flow.slots,[]);
  assert.deepEqual(flow.steps.map(s=>s.kind),["root","stop"]);
  const early={frameId:"f",seconds:0,outputs:[{frameId:"f",objectId:"out",count:0}]};
  const run={status:"ready",seconds:60,changes:[flow],result:{scopes:[early]}};
  assert.equal(programEnd(run),early);
  assert.deepEqual(runSummary(run).outputs,[]);
  assert.equal(programEnd({...run,changes:[]}),undefined);
});

test("addresses can cross child frames but cannot cross independent controllers",()=>{
  const doc=quantity(1);
  doc.nodes[0].target={projectId:"A",version:2,frameId:"main",objectId:"controller",label:"Main"};
  const main={id:"main",controller:true,objects:[]};
  const child={...frame,controller:false,parentId:main.id};
  assert.equal(planStart(doc,"A",2,[main,child],{}).flow.slots[0].frameId,"f");
  assert.throws(()=>planStart(doc,"A",2,[main,frame],{}),/事件控制器/);
});
