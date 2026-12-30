import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Shape = "housing" | "support" | "cylinder" | "rollers" | "surface";
type Analysis = { shape: Shape; geometry: T.BufferGeometry };
type Island = { indices: number[]; bounds: T.Box3; points: T.Vector3[] };

// A JT material group can contain many disconnected solids. Join only exact
// coincident vertices (the export often splits them at face normals).
function islands(g: T.BufferGeometry) {
  const p = g.getAttribute("position"), index = g.index;
  const vertices: T.Vector3[] = [], ids = new Map<string,number>();
  const parent: number[] = [];
  function root(i:number) {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  }
  const keys = Array.from({length:p.count},(_,i)=>{
    const point = new T.Vector3().fromBufferAttribute(p,i);
    const key = point.toArray().join(",");
    let id = ids.get(key);
    if (id === undefined) {
      id = parent.length;
      parent.push(id);
      vertices.push(point);
      ids.set(key,id);
    }
    return id;
  });
  const order = Array.from({length:index?.count ?? p.count},(_,i)=>index ? index.getX(i) : i);
  for (let i=0;i<order.length;i+=3) {
    const a = root(keys[order[i]]);
    parent[root(keys[order[i+1]])] = a;
    parent[root(keys[order[i+2]])] = a;
  }
  const parts = new Map<number,Island>();
  for (const i of order) {
    const id = root(keys[i]);
    let part = parts.get(id);
    if (!part) {
      part = {indices:[], bounds:new T.Box3(), points:[]};
      parts.set(id,part);
    }
    part.indices.push(i);
  }
  vertices.forEach((v,i)=>{
    const part = parts.get(root(i));
    if (part) { part.points.push(v); part.bounds.expandByPoint(v); }
  });
  return {parts, keys, vertices};
}

// Require a complete watertight cuboid, never round by bounding box alone.
function closedBox(part:Island, keys:number[], points:T.Vector3[]) {
  if (part.points.length!==8 || part.indices.length!==36) return false;
  const {min,max}=part.bounds;
  const axes = ["x","y","z"] as const;
  if (part.points.some(v=>axes.some(k=>v[k]!==min[k] && v[k]!==max[k]))) return false;
  const faces = new Map<string,number>(), edges = new Map<string,number>();
  for(let i=0;i<36;i+=3) {
    const tri=part.indices.slice(i,i+3).map(j=>keys[j]);
    if(new Set(tri).size!==3) return false;
    const axis=axes.find(k=>tri.every(j=>points[j][k]===points[tri[0]][k]));
    if(!axis) return false;
    const face=axis+points[tri[0]][axis];
    faces.set(face,(faces.get(face)??0)+1);
    for(let j=0;j<3;j++){
      const a=tri[j], b=tri[(j+1)%3], key=Math.min(a,b)+"/"+Math.max(a,b);
      edges.set(key,(edges.get(key)??0)+1);
    }
  }
  return faces.size===6 && [...faces.values(),...edges.values()].every(n=>n===2);
}

function cylinder(part:Island, center:T.Vector3, size:T.Vector3) {
  if(part.points.length<16 || part.points.length>1026) return;
  for(const axis of [0,1,2]) {
    const a=(axis+1)%3, b=(axis+2)%3;
    const radius=(size.getComponent(a)+size.getComponent(b))/4;
    if(radius<=0 || Math.abs(size.getComponent(a)-size.getComponent(b))>radius*.07) continue;
    let low=0,high=0;
    const valid=part.points.every(v=>{
      const d=v.clone().sub(center);
      if(Math.abs(Math.abs(d.getComponent(axis))-size.getComponent(axis)*.5)>radius*.001)return false;
      const r=Math.hypot(d.getComponent(a),d.getComponent(b));
      if(r<radius*.001)return true; // cap centre
      if(Math.abs(r-radius)>radius*.035)return false;
      if(d.getComponent(axis)<0)low++;else high++;
      return true;
    });
    if(valid && low>=8 && high===low)return axis;
  }
}

export function analysePlantGeometry(g:T.BufferGeometry,budget:{remaining:number}):Analysis {
  const plain:Analysis={shape:"surface",geometry:g};
  const p=g.getAttribute("position"),n=g.getAttribute("normal");
  const count=g.index?.count ?? p?.count;
  if(!p || !n || !count || count%3 || count>48000 || p.count>48000 ||
    g.drawRange.start!==0 || g.drawRange.count<count || Object.keys(g.morphAttributes).length ||
    Object.keys(g.attributes).some(k=>!["position","normal","uv"].includes(k)) ||
    budget.remaining<Math.max(p.count,count)) return plain;
  budget.remaining-=Math.max(p.count,count);
  const {parts,keys,vertices}=islands(g);
  if(parts.size>512)return plain;
  const coords:number[]=[],normals:number[]=[];
  let changed=false,boxes=0,posts=0,rounds=0;
  const repeats=new Map<string,number>();
  const normal=new T.Vector3();
  for(const part of parts.values()){
    const size=part.bounds.getSize(new T.Vector3()),center=part.bounds.getCenter(new T.Vector3());
    const [thin,mid,long]=size.toArray().sort((a,b)=>a-b);
    let axis:number|undefined;
    if(thin>0 && closedBox(part,keys,vertices)){
      if(long>mid*4 && mid<thin*4)posts++;else boxes++;
      // Keep sheet metal, floor markings and thin faces intact.
      if(thin>long*.012 && budget.remaining>=324){
        const rounded=new RoundedBoxGeometry(size.x,size.y,size.z,1,Math.min(thin*.125,mid*.055));
        rounded.translate(center.x,center.y,center.z);
        coords.push(...rounded.attributes.position.array);
        normals.push(...rounded.attributes.normal.array);
        budget.remaining-=rounded.attributes.position.count;
        rounded.dispose();
        changed=true;
        continue;
      }
    } else if(thin>0 && (axis=cylinder(part,center,size))!==undefined){
      rounds++;
      const key=axis+"/"+size.toArray().map(v=>v.toPrecision(3)).join("/");
      repeats.set(key,(repeats.get(key)??0)+1);
      changed=true;
    }
    // Soften faceting on unclassified curves without blending across
    // panel edges, coplanar seams of opposite winding or hard corners.
    const smooth=new Map<number,T.Vector3 | null>();
    if(axis===undefined && part.indices.length>36){
      for(const i of part.indices){
        const key=keys[i],sum=smooth.get(key);
        normal.fromBufferAttribute(n,i);
        if(sum===undefined)smooth.set(key,normal.clone());
        else if(sum && sum.dot(normal)>.87*sum.length())sum.add(normal);
        else smooth.set(key,null);
      }
    }
    for(const i of part.indices){
      const v=vertices[keys[i]];
      coords.push(v.x,v.y,v.z);
      normal.fromBufferAttribute(n,i);
      const avg=smooth.get(keys[i]);
      if(avg && normal.dot(avg)<.99995*avg.length()){
        normal.lerp(avg.clone().normalize(),.72).normalize();
        changed=true;
      }
      if(axis!==undefined && Math.abs(normal.getComponent(axis))<.25){
        const radial=v.clone().sub(center).setComponent(axis,0).normalize();
        if(radial.dot(normal)>.8)normal.copy(radial);
      }
      normals.push(normal.x,normal.y,normal.z);
    }
  }
  const shape:Shape = rounds && rounds>=parts.size/2
    ? [...repeats.values()].some(n=>n>=3)?"rollers":"cylinder"
    : posts>boxes?"support":boxes?"housing":"surface";
  if(!changed)return {shape,geometry:g};
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(coords,3));
  geometry.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
  return {shape,geometry};
}
