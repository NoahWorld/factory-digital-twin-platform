import {test} from "node:test";
import assert from "node:assert/strict";
import {bindParameter,boundLine,equipmentRows,filterRows,framesForLine,lineTarget} from "../src/behavior/equipment.ts";
import {planStart} from "../src/behavior/live-start.ts";

const station={id:"n8",name:"Filler",label:"灌装",type:"Station",parameters:[
  {key:"ProcTime",value:"12",unit:"s"},{key:"SetupTime",value:"Normal"},{key:"Unsupported",value:"12"}
]};
const project={id:"P",version:3,name:"包装线",frames:[
  {id:"a",controller:true,name:"车间 A",objects:[station,{id:"n1",name:"Outlet",label:"良品",type:"Drain",parameters:[]}]},
  {id:"b",parentId:"a",name:"包装区",objects:[{...station},{id:"n2",name:"Loader",type:"Source",parameters:[]}]},
  {id:"c",controller:true,name:"车间 C",objects:[{...station}]},
  {id:"d",name:"模板",objects:[station]}
]};
const target=lineTarget(project,"a");
const frames=framesForLine(project,target);
const rows=equipmentRows(frames,"equipment");
const base={query:"",access:"",field:"",type:""};

test("the selected version includes child frames and excludes templates and independent controllers",()=>{
  assert.deepEqual(frames.map(f=>f.id),["a","b"]);
  assert.deepEqual(framesForLine(project,{...target,version:2}),[]);
  assert.throws(()=>lineTarget(project,"d"));
  assert.equal(equipmentRows(frames,"feedOne")[0].device.name,"Loader");
  assert.equal(equipmentRows(frames,"waitExit")[0].device.name,"Outlet");
  assert.deepEqual(rows.map(r=>r.field),["ProcTime","count","ProcTime"]);
});
test("filters intersect multilingual keywords, access, device types and parameter types",()=>{
  const match=filterRows(rows,{type:"Station",field:"ProcTime",access:"write",query:"包装区 FILLER 灌装 n8 加工"});
  assert.equal(match.length,1);
  assert.equal(match[0].id,'parameter:["b","n8","ProcTime"]');
  assert.deepEqual(filterRows(rows,{...base,access:"read"}).map(r=>r.id),['output:["a","n1"]']);
  assert.deepEqual(filterRows(rows,{...base,query:"良品",access:"write"}),[]);
});
test("direct binding reuses a point, disambiguates duplicate labels, and compiles a typed reference",()=>{
  const node=(id,kind,children,extras={})=>({id,name:id,x:0,y:0,kind,children,...extras});
  const check=node("check","condition",[],{op:">=",value:1}),write=node("write","set",[],{value:4});
  const doc={id:"draft",name:"demo",variables:{},nodes:[node("root","root",["seq"],{target}),
    node("seq","sequence",["check","write"]),check,write]};
  assert.throws(()=>bindParameter(doc,write,project,rows[1]),/只读/);
  const a=bindParameter(doc,check,project,rows[0]);
  const b=bindParameter(a,write,project,rows[0]);
  assert.equal(b.nodes[2].key,b.nodes[3].key);
  assert.equal(Object.keys(b.variables).length,1);
  const c=bindParameter(b,write,project,rows[2]);
  assert.notEqual(c.nodes[2].key,c.nodes[3].key);
  assert.equal(boundLine(c).projectId,project.id);
  const {flow}=planStart(c,"P",3,project.frames,{});
  assert.deepEqual(flow.slots.map(s=>s.frameId),["a","b"]);
  assert.equal(flow.steps[3].slot,1);
  assert.deepEqual(doc.variables,{});
});
