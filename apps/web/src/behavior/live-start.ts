import { validateTree, type TreeDoc, type TreeNode } from "./runtime.ts";
import { canChange, deviceTitle, lineHref, parameterError, parameterKey, parameterLabel,
  type Change, type Draft, type FlowStep, type Frame, type PlantSlot } from "../plant-lines/model.ts";

export const stopOutput=(projectId:string)=>"停止实时计算@"+projectId;
const action=(name:string)=>/^(暂停|停止)实时计算@([\w-]+)(?:@([1-9]\d*))?$/.exec(name);
const isLinePoint=(point:string)=>typeof point==="string"&&(point.startsWith("parameter:")||point.startsWith("output:"));

// Subtrees share a blackboard but are expanded per call, so parallel activations
// never share iteration counters, deadlines or tracked pieces.
export function dependencies(doc:TreeDoc,library:TreeDoc[]=[]){
  const known=new Map(library.map(d=>[d.id,d]));
  const docs=new Map([[doc.id,doc]]);
  for(const current of docs.values())for(const n of current.nodes){
    if(n.kind!=="subtree"||!n.treeId||docs.has(n.treeId))continue;
    const ref=known.get(n.treeId);
    if(ref)docs.set(ref.id,ref);
  }
  return [...docs.values()];
}
function associations(doc:TreeDoc,library:TreeDoc[]){
  const refs:{project:string;version?:number;frame?:string}[]=[];
  for(const d of dependencies(doc,library)){
    for(const n of d.nodes)if(n.target)refs.push({project:n.target.projectId,version:n.target.version,frame:n.target.frameId});
    for(const b of Object.values(d.bindings??{}))if(isLinePoint(b.point))refs.push({project:b.projectId,version:Number(b.versionId)});
    for(const name of Object.keys(d.variables)){
      const cmd=action(name);
      if(cmd)refs.push({project:cmd[2],version:cmd[3]?Number(cmd[3]):undefined});
    }
  }
  return refs;
}
export function belongsToLine(doc:TreeDoc,project:string,version:number,library:TreeDoc[]=[]){
  const refs=associations(doc,library);
  return refs.length>0&&refs.every(r=>r.project===project&&(r.version===undefined||r.version===version));
}
export function startHref(doc:TreeDoc,library:TreeDoc[]=[]){
  const refs=associations(doc,library);
  const first=refs.find(r=>r.version)??refs[0];
  if(first&&refs.every(r=>r.project===first.project&&(!r.version||r.version===first.version)))
    return lineHref({project:first.project,version:first.version,startTree:doc.id});
}
export function usesPlantRuntime(doc:TreeDoc,library:TreeDoc[]=[]){
  return associations(doc,library).length>0 || dependencies(doc,library).some(d=>
    d.nodes.some(n=>["feedOne","waitExit","pause","stop"].includes(n.kind)));
}

function address(point:string){
  const count=point.startsWith("output:");
  if(!isLinePoint(point))throw Error("Plant 程序不能读取历史记录或现场快照，请绑定当前产线的参数或出口。");
  let parts;
  try{parts=JSON.parse(point.slice(point.indexOf(":")+1));}catch{throw Error("设备绑定无效");}
  if(!Array.isArray(parts)||parts.length!==(count?2:3)||!parts.every(s=>typeof s==="string"&&s))
    throw Error("设备绑定无效");
  const [frameId,objectId,attr]=parts as string[];
  return {frameId,objectId,kind:count?"count":attr};
}
export function compileProgram(doc:TreeDoc,library:TreeDoc[]=[]){
  const issue=validateTree(doc,library)[0];
  if(issue)throw Error(issue);
  const refs=associations(doc,library);
  if(!refs.length)throw Error("请在「开始」节点选择产线框架，或给变量、动作绑定产线设备。");
  if(!startHref(doc,library))throw Error("主树、子树及设备必须绑定同一个产线版本。");
  const docs=dependencies(doc,library);
  const trees=new Map(docs.map(d=>[d.id,{root:d.nodes.find(n=>n.kind==="root")!,byId:new Map(d.nodes.map(n=>[n.id,n]))}]));
  const variables=new Map<string,number>();
  const points=new Map<string,string>();
  for(const d of docs){
    for(const [name,value] of Object.entries(d.variables))if(!variables.has(name))variables.set(name,value);
    for(const [name,b] of Object.entries(d.bindings??{})){
      if(!Object.hasOwn(d.variables,name)||action(name))throw Error("控制指令或未声明变量不能绑定数据。");
      if(points.has(name)&&points.get(name)!==b.point)throw Error("子树变量「"+name+"」绑定冲突。");
      points.set(name,b.point);
    }
  }
  if(variables.size>256)throw Error("主树与子树合计最多 256 个变量。");
  const names=[...variables.keys()];
  const slots:PlantSlot[]=names.map((name,index)=>{
    const point=points.get(name),cmd=action(name);
    const value=variables.get(name)!;
    if(Math.abs(value)>1e12)throw Error("变量「"+name+"」超出数值范围。");
    if(cmd&&value!==0)throw Error("暂停、停止指令的初值应为 0。");
    const info=point?address(point):{kind:cmd?(cmd[1]==="暂停"?"pause":"stop"):"local"};
    return {index,value,...info};
  });
  const distinct=new Set<string>();
  for(const slot of slots)if(slot.frameId&&slot.kind!=="count"){
    const k=JSON.stringify([slot.frameId,slot.objectId,slot.kind]);
    if(distinct.has(k))throw Error("同一参数请共用一个变量，避免多处写入冲突。");
    distinct.add(k);
  }
  const steps:FlowStep[]=[];
  function visit(treeId:string,n:TreeNode,parent:number,depth:number){
    if(steps.length>=512||depth>128)throw Error("子树展开后最多 512 个节点、128 层。");
    const index=steps.length,kind=n.kind;
    const step:FlowStep={index,parent,kind};
    if(["condition","guard","device","set","add"].includes(kind)){
      step.slot=names.indexOf(n.key!);
      const slot=slots[step.slot];
      if(kind!=="device")step.value=n.value;
      if(kind==="condition"||kind==="guard"){
        step.op=n.op;
        if(slot.kind==="count")step.until=n.until??(kind==="condition");
      }else if(kind!=="device"){
        if(slot.kind==="count")throw Error("出口计数只读。");
        if(kind==="set"&&slot.frameId){
          const issue=parameterError(slot.kind,String(n.value));
          if(issue)throw Error("「"+n.name+"」"+issue);
        }
      }
    }else if(kind==="feedOne"||kind==="waitExit"){
      step.frameId=n.target!.frameId;step.objectId=n.target!.objectId;
    }else if(kind==="log")step.message=n.message||n.name;
    else if(["repeat","retry","wait","timeout"].includes(kind)){
      if(n.value! > 86400)throw Error("「"+n.name+"」超过一天。");
      if(kind==="timeout"&&n.value! < 0.000001)throw Error("「"+n.name+"」超时至少为 0.000001 秒。");
      step.value=n.value;
    }
    if(step.value!==undefined&&Math.abs(step.value)>1e12)throw Error("「"+n.name+"」数值过大。");
    steps.push(step);
    if(kind==="subtree"){
      const child=trees.get(n.treeId!)!;
      visit(n.treeId!,child.byId.get(child.root.children[0])!,index,depth+1);
    }
    else for(const id of n.children)visit(treeId,trees.get(treeId)!.byId.get(id)!,index,depth+1);
  }
  visit(doc.id,trees.get(doc.id)!.root,-1,1);
  return {steps,slots,names,frames:refs.flatMap(r=>r.frame?[r.frame]:[])};
}

export function planStart(doc:TreeDoc,project:string,version:number,frames:Frame[],manual:Record<string,Draft>,library:TreeDoc[]=[]){
  const program=compileProgram(doc,library);
  if(!belongsToLine(doc,project,version,library))throw Error("行为树绑定的产线版本不匹配。");
  const {steps,slots,names}=program;
  const frameIds=new Set(program.frames);
  const notes=new Set<string>(),sources:Draft[]=[],outputs:{name:string;frameId:string;objectId:string}[]=[];
  function lookup(frameId:string,objectId:string,type?:string){
    frameIds.add(frameId);
    const frame=frames.find(f=>f.id===frameId),device=frame?.objects.find(o=>o.id===objectId);
    if(!device||!frame||type&&device.type!==type)throw Error("当前范围内缺少绑定的设备 "+frameId+" / "+objectId);
    return {frame,device};
  }
  for(const slot of slots){
    if(!slot.frameId)continue;
    const {frame,device}=lookup(slot.frameId,slot.objectId!,slot.kind==="count"?"Drain":undefined);
    const name=names[slot.index];
    if(slot.kind==="count"){
      outputs.push({name,frameId:frame.id,objectId:device.id});
      notes.add(name+" ← "+deviceTitle(device)+" · 累计出货");
    }else{
      const parameter=device.parameters.find(p=>p.key===slot.kind);
      if(!parameter||!canChange(device,parameter))throw Error("「"+name+"」设备参数不可用。");
      const text=manual[parameterKey(frame,device,parameter)]?.text??parameter.value;
      notes.add(name+" ↔ "+deviceTitle(device)+" · "+parameterLabel(slot.kind)+"（初始 "+text+"）");
      if(slot.kind==="Number")sources.push({frame,device,parameter,text});
    }
  }
  for(const step of steps){
    if(step.frameId){
      const {device}=lookup(step.frameId,step.objectId!,step.kind==="feedOne"?"Source":"Drain");
      notes.add((step.kind==="feedOne"?"单件上料 · ":"等待出货 · ")+deviceTitle(device));
    }
    if(step.until)notes.add("等待 "+names[step.slot!]+" "+step.op+" "+step.value);
  }
  const anchor=frameIds.values().next().value??frames.find(f=>f.controller)?.id;
  if(!anchor||[...frameIds].some(id=>!frames.some(f=>f.id===id)))throw Error("请选择包含行为树设备的仿真范围。");
  const roots=new Set([...frameIds].map(id=>{
    let f=frames.find(row=>row.id===id),root=f?.id;
    for(let i=0;f&&i<frames.length;i++){
      if(f.controller)root=f.id;
      const pid=f.parentId;f=frames.find(row=>row.id===pid);
    }
    return root;
  }));
  if(roots.size>1)throw Error("同一棵树的设备需要由同一事件控制器调度。");
  if(steps.some(s=>s.kind==="pause")||slots.some(s=>s.kind==="pause"))
    notes.add("暂停时，快速计算返回当前结果，实时计算可继续。");
  for(const source of sources)if(Number(source.text)>=0&&steps.some(s=>s.until&&[">=",">","=="].includes(s.op!)&&s.value! > Number(source.text)))
    notes.add("初始投料仅 "+source.text+" 件，请核对目标和仿真时长。");
  const flow:Change={key:"BehaviorProgram",value:1,objectId:"tree",frameId:anchor,treeId:doc.id,steps,slots};
  return {flow,notes:[...notes],outputs,sources,dependencies:dependencies(doc,library).map(d=>d.id)};
}
