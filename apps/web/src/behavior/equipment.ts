import {canChange, controllerFor, deviceLabel, deviceTitle, parameterKey, parameterLabel, type Device, type Frame, type PlantProject} from "../plant-lines/model.ts";
import {outputPoint} from "./output-count.ts";
import type {TreeNode, TreeDoc} from "./runtime.ts";

export type Target=NonNullable<TreeNode["target"]>;
export type Line={projectId:string;version:number;frameId?:string};
export type PickMode="equipment"|"feedOne"|"waitExit";
export type EquipmentRow={
  frame:Frame;device:Device;id:string;field:string;value:string;readonly:boolean;search:string;
};
export const parameterName=(field:string)=>field==="count"?"累计出货":parameterLabel(field);
const names:Record<string,string>={Source:"供料源",Drain:"出货口",Station:"工位",ParallelStation:"并行工位",
  Buffer:"缓冲区",Store:"仓库",Conveyor:"输送线",Line:"输送线",AssemblyStation:"装配工位",DismantleStation:"拆卸工位"};
export const typeName=(type:string)=>names[type]??type;

export function lineTarget(project:PlantProject,frameId:string):Target {
  const frame=project.frames?.find(f=>f.id===frameId&&f.controller);
  if(!frame)throw Error("所选执行框架不可用，请重新选择产线。");
  return {projectId:project.id,version:project.version,frameId,objectId:"controller",
    label:(project.name+" · V"+project.version+" / "+frame.name).slice(0,256).trim()};
}

// Older trees can have bindings on actions or variables only. Reuse their
// project and version without guessing which frame owns the controller.
export function boundLine(doc:TreeDoc):Line|undefined {
  const root=doc.nodes.find(n=>n.kind==="root")?.target;
  if(root)return root;
  const refs:Line[]=doc.nodes.flatMap(n=>n.target?[{projectId:n.target.projectId,version:n.target.version}]:[]);
  for(const b of Object.values(doc.bindings??{})){
    if(/^(parameter|output):/.test(b.point))refs.push({projectId:b.projectId,version:Number(b.versionId)});
  }
  const first=refs[0];
  return refs.every(r=>r.projectId===first.projectId&&r.version===first.version)?first:undefined;
}

export function framesForLine(project:PlantProject,line?:Line){
  if(line&&(line.projectId!==project.id||line.version!==project.version))return [];
  const frames=project.frames??[];
  return frames.filter(f=>{
    const controller=controllerFor(frames,f.id);
    return controller&&(!line?.frameId||line.frameId===controller.id);
  });
}

export function equipmentRows(frames:Frame[],mode:PickMode){
  const rows:EquipmentRow[]=[];
  for(const frame of frames)for(const device of frame.objects){
    const base=[frame.name,frame.path,frame.id,device.id,deviceTitle(device),device.type,typeName(device.type)].join(" ").toLowerCase();
    function add(id:string,field:string,value:string,readonly=false){
      if(id.length>512)return;
      const search=base+" "+[field,parameterName(field),value,readonly?"只读":"可写"].join(" ").toLowerCase();
      rows.push({id,frame,device,field,value,readonly,search});
    }
    if(mode!=="equipment"){
      if(device.type===(mode==="feedOne"?"Source":"Drain"))add(JSON.stringify([frame.id,device.id]),"","");
    }else{
      if(device.type==="Drain")add(outputPoint(frame.id,device.id),"count","实时计数",true);
      for(const p of device.parameters){
        if(canChange(device,p))add("parameter:"+parameterKey(frame,device,p),p.key,[p.value,p.unit].filter(Boolean).join(" "));
      }
    }
  }
  return rows;
}

export type Filters={query:string;type:string;field:string;access:string};
export function filterRows(rows:EquipmentRow[],filters:Filters){
  const words=filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(r=>(!filters.type||r.device.type===filters.type)
    &&(!filters.field||r.field===filters.field)&&(!filters.access||(filters.access==="read")===r.readonly)
    &&words.every(word=>r.search.includes(word)));
}

// Direct binding changes this node only. Reusing a parameter across nodes
// must reference one shared variable, never two independently writable slots.
export function bindParameter(doc:TreeDoc,node:TreeNode,project:PlantProject,row:EquipmentRow):TreeDoc {
  if(row.readonly&&(node.kind==="set"||node.kind==="add"))throw Error("出口计数只读。");
  const source={projectId:project.id,versionId:String(project.version),point:row.id};
  const shared=Object.entries(doc.bindings??{}).find(([,b])=>b.projectId===source.projectId&&
    b.versionId===source.versionId&&b.point===source.point)?.[0];
  let key=shared;
  if(!key){
    if(Object.keys(doc.variables).length>=256)throw Error("变量数已达 256 个，请先清理未使用的变量。");
    const base=deviceLabel(row.device).replace(/\s+/g," ").slice(0,44).trim()+" · "+parameterName(row.field);
    key=base;
    for(let i=2;Object.hasOwn(doc.variables,key);i++)key=base+" "+i;
  }
  return {...doc,variables:shared?doc.variables:{...doc.variables,[key]:0},
    bindings:shared?doc.bindings:{...doc.bindings,[key]:source},
    nodes:doc.nodes.map(n=>n.id===node.id?{...n,key}:n)};
}
