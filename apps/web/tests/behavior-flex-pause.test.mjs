import test from "node:test";
import assert from "node:assert/strict";

import {belongsToLine,planStart,startHref} from "../src/behavior/live-start.ts";
import {readPlantRoute} from "../src/plant-lines/model.ts";
import {outletCounters,outputPoint} from "../src/behavior/output-count.ts";

const custom={controller:true,id:"cell",name:"包装",objects:[
  {id:"n7",type:"Drain",name:"Bin",label:"良品",parameters:[]},
  {id:"n8",type:"Drain",name:"Reject",label:"次品",parameters:[]},
  {id:"n9",type:"Station",name:"Shipping",parameters:[]},
]};
const binding={projectId:"sample",versionId:"3",point:outputPoint("cell","n7")};

function bound(){
  return {id:"t",name:"产出控制",variables:{良品数:0},bindings:{良品数:binding},nodes:[
    {id:"r",kind:"root",children:["s"]},{id:"s",kind:"sequence",children:["check","act"]},
    {id:"check",kind:"condition",key:"良品数",value:200,op:">=",children:[]},
    {id:"act",kind:"pause",children:[]}
  ].map(n=>({...n,name:n.id,x:0,y:0}))};
}
const live=doc=>planStart(doc,"sample",3,[custom],{}).flow;
test("read-only Drain counters and pause compile without any device name convention",()=>{
  const counters=outletCounters([custom]);
  assert.equal(counters.size,2);
  assert.match(counters.get(binding.point).label,/良品.*Bin.*累计出货.*只读/);
  const doc=bound();
  assert.equal(readPlantRoute(startHref(doc)).project,"sample");
  assert.ok(belongsToLine(doc,"sample",3));
  assert.equal(live(doc).steps[2].until,true);
  assert.equal(live(doc).steps[3].kind,"pause");
  doc.nodes[2].until=false;
  assert.equal(live(doc).steps[2].until,false);
  for(const point of [outputPoint("cell","n9"),outputPoint("cell","missing"),"output:invalid"]){
    doc.bindings.良品数={...binding,point};
    assert.throws(()=>live(doc));
  }
});
test("counters cannot be written by assignments or additions",()=>{
  for(const kind of ["add","set"]){
    const doc=bound();
    Object.assign(doc.nodes.at(-1),{kind,key:"良品数",value:1});
    assert.throws(()=>live(doc),/只读/);
  }
});
test("combining parameter actions with exit counters compiles in user order",()=>{
  const source={type:"Source",name:"Feeder",id:"n1",parameters:[{key:"Number",value:"60"}]};
  const frames=[{...custom,objects:[...custom.objects,source]}];
  const doc=bound();
  doc.variables.投料数=0;
  doc.bindings.投料数={...binding,point:'parameter:["cell","n1","Number"]'};
  Object.assign(doc.nodes[3],{kind:"set",key:"投料数",value:0});
  const build=()=>planStart(doc,"sample",3,frames,{});
  const plan=build();
  assert.match(plan.notes.join(" "),/初始投料仅 60/);
  assert.deepEqual(plan.flow.steps.map(n=>n.kind),["root","sequence","condition","set"]);
  doc.nodes[1].children.reverse();
  assert.deepEqual(build().flow.steps.map(n=>n.kind),["root","sequence","set","condition"]);
  doc.bindings.投料数.versionId="4";
  assert.throws(build);
});
