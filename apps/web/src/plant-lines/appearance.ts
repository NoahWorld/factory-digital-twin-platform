import * as T from "three";
import { analysePlantGeometry, type Shape } from "./visual-geometry.ts";
import type { Device } from "./model.ts";

type Finish = "glass" | "alloy" | "steel" | "enamel" | "polymer";
type Style = { finish?:Finish; geometry?:boolean; color?:number; roughness?:number; metalness?:number };
export type ComponentStyle = (device:Device|undefined,mesh:T.Mesh,shape:Shape)=>Style | false | undefined;

// Future component renderers can override a finish or opt out at mesh level.
// No model name, object path, or version is needed by the default rules.
export const componentStyles:ComponentStyle[]=[];
function resolveStyle(device:Device|undefined,mesh:T.Mesh,shape:Shape) {
  for(const rule of componentStyles){
    const style=rule(device,mesh,shape);
    if(style!==undefined)return style;
  }
}

const finishes:Record<Finish,[number,number]>={
  glass:[.15,.19], alloy:[.43,.36], steel:[.62,.265], enamel:[.14,.32], polymer:[.025,.47],
};
function finishFor(m:T.MeshStandardMaterial,shape:Shape):Finish {
  if(m.transparent && m.opacity<1)return "glass";
  const {r,g,b}=m.color, value=Math.max(r,g,b);
  if(value<.065)return "polymer";
  if(shape==="rollers" || shape==="cylinder")return "steel";
  if(shape==="support")return "alloy";
  if(shape==="housing" || Math.min(r,g,b)<value*.66)return "enamel";
  return value<.53?"alloy":"enamel";
}

export function createPlantAppearance(root:T.Object3D, deviceOf:(m:T.Mesh)=>Device|undefined, rule=resolveStyle) {
  const geometryCache=new Map<T.BufferGeometry,ReturnType<typeof analysePlantGeometry>>();
  const materialCache=new Map<T.MeshStandardMaterial,Map<string,T.MeshStandardMaterial>>();
  const changes: {mesh:T.Mesh; original:T.MeshStandardMaterial; styled:T.MeshStandardMaterial;
    source:T.BufferGeometry; derived:T.BufferGeometry}[]=[];
  const budget={remaining:850000};
  let extraVertices=1200000;
  root.traverse(node=>{
    if(!(node instanceof T.Mesh) || node instanceof T.SkinnedMesh || node instanceof T.InstancedMesh || node.morphTargetInfluences ||
        !(node.material instanceof T.MeshStandardMaterial) || node.material instanceof T.MeshPhysicalMaterial)return;
    const original=node.material, source=node.geometry;
    if(!source.attributes.position || !source.attributes.normal)return;
    // Leave textured parts, decals, status lights and vertex colours alone.
    if(original.vertexColors || original.alphaTest || original.wireframe || original.emissive.getHex() ||
        Object.values(original).some(v=>v instanceof T.Texture))return;
    let analysis=geometryCache.get(source);
    if(!analysis){
      analysis=analysePlantGeometry(source,budget);
      geometryCache.set(source,analysis);
    }
    const style=rule(deviceOf(node),node,analysis.shape);
    if(style===false)return;
    const finish=style?.finish??finishFor(original,analysis.shape);
    const key=JSON.stringify([finish,style?.color,style?.roughness,style?.metalness]);
    let variants=materialCache.get(original);
    if(!variants)materialCache.set(original,variants=new Map());
    let styled=variants.get(key);
    if(!styled){
      styled=original.clone();
      const [metalness,roughness]=finishes[finish];
      styled.metalness=style?.metalness??metalness;
      styled.roughness=style?.roughness??roughness;
      if(style?.color!==undefined)styled.color.setHex(style.color);
      if(finish==="glass"){
        styled.color.lerp(new T.Color(0x77cae4),.24);
        styled.envMapIntensity=1.08;
      }
      variants.set(key,styled);
    }
    const extra=analysis.geometry.attributes.position.count-(source.index?.count??source.attributes.position.count);
    const derived=style?.geometry===false || extra>extraVertices?source:analysis.geometry;
    if(derived!==source)extraVertices-=Math.max(0,extra);
    changes.push({mesh:node,original,styled,source,derived});
  });
  function apply(enabled:boolean){
    for(const {mesh,original,styled,source,derived} of changes){
      mesh.material=enabled?styled:original;
      mesh.geometry=enabled?derived:source;
    }
  }
  return {apply,dispose(){
    apply(false);
    for(const variants of materialCache.values())for(const mat of variants.values())mat.dispose();
    for(const [source,{geometry}] of geometryCache)if(source!==geometry)geometry.dispose();
    changes.length=0;
    geometryCache.clear();
    materialCache.clear();
  }};
}
