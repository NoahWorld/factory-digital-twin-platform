import type { Frame } from "./model.ts";

// Centre lines exported from the embedded SMT Flex layout, in Plant metres.
// Only use these local axes when the imported layout and its topology match.
const belts = [
  ["FeedBelt","Boards","PrintPCB",1.96,-5,1.18,0],
  ["PrintBelt","PrintPCB","SPI",4.86,-5,1.25,0],
  ["SpiBelt","SPI","Placer",7.49,-5,1.185,0],
  ["PlacementBelt","Placer","Oven",11.325,-5,1.2,0],
  ["CoolingBelt","Oven","AOI",16.975,-5,1.295,0],
  ["PassBelt","AOI","Unloader",19.73,-5,1.56,0],
  ["PackBelt","Unloader","Shipping",22.71,-5,1.39,0],
  ["ReworkBelt","AOI","RepairQueue",19.39,-5.55,3.115847,-70.111156],
  ["BenchBelt","RepairQueue","Repair",19.88,-9,1.43,180],
  ["ReturnBelt","Repair","AOI",17.55,-8.43,3.068876,69.793581],
  ["HoldBelt","AOI","HoldPCB",18.61,-4.45,2.880226,115.942295],
  ["RejectBelt","AOI","Reject",19.39,-4.45,2.880226,64.057705],
] as const;

export function flexBelts(frame: Frame) {
  const result=new Map<string,{x:number;z:number;length:number;angle:number}>();
  if(frame.name!=="SMTFlex" || !frame.hasModel || !frame.topology)return result;
  const objects=new Map(frame.objects.map(o=>[o.name,o]));
  const edges=new Set(frame.topology.edges.map(e=>e.from+":"+e.to));
  for(const [name,from,to,x,y,length,degrees] of belts){
    const device=objects.get(name),p=device?.position;
    if(device?.type!=="Conveyor" || !p || Math.hypot(p[0]-x,p[1]-y,p[2])>.001 ||
      !edges.has(objects.get(from)?.id+":"+device.id) || !edges.has(device.id+":"+objects.get(to)?.id))continue;
    result.set(device.id,{x,z:-y,length,angle:degrees*Math.PI/180});
  }
  return result;
}
