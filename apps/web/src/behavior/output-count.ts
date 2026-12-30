import { controllerFor, deviceTitle , type Frame } from "../plant-lines/model.ts";
import { type TreeDoc } from "./runtime.ts";

const prefix="output:";
export const isOutputPoint=(point:string)=>point.startsWith(prefix);
export const outputPoint=(frameId:string,objectId:string)=>prefix+JSON.stringify([frameId,objectId]);
export const pauseKey=(project:string,version:string|number)=>"暂停实时计算@"+project+"@"+version;
export const outputBinding=(doc:TreeDoc)=>Object.values(doc.bindings??{}).find(b=>isOutputPoint(b.point));
// The worker reads Drain.StatNumIn into scope.outputs. This is a reference to a
// live counter, never a parameter, a fixed snapshot, or a value to write back.
export function outletCounters(frames:Frame[]){
  const counters=new Map<string,{frame:Frame;objectId:string;name:string;label:string;controller:string}>();
  for(const frame of frames){
    const controller=controllerFor(frames,frame.id);
    if(!controller)continue;
    for(const device of frame.objects){
      if(device.type!=="Drain")continue;
      const name=deviceTitle(device);
      counters.set(outputPoint(frame.id,device.id),{
        frame,objectId:device.id,name,controller:controller.id,
        label:frame.name+" / "+name+" / 累计出货 · 实时只读",
      });
    }
  }
  return counters;
}
