import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { analysePlantGeometry } from "../src/plant-lines/visual-geometry.ts";
import { createPlantAppearance } from "../src/plant-lines/appearance.ts";
import { batchStaticParts } from "../src/plant-lines/static-parts.ts";
import { captureAssembly } from "../src/plant-lines/dynamic-mesh.ts";

const analyse=g=>analysePlantGeometry(g,{remaining:850000});

test("closed solids get rounded in place, including merged and repeated non-indexed parts",()=>{
  const a=new T.BoxGeometry(2,3,4).translate(-3,1,2);
  const b=a.clone().translate(5,1,0);
  const blocks=mergeGeometries([a,b]).toNonIndexed();
  const {geometry,shape}=analyse(blocks);
  assert.equal(shape,"housing");
  blocks.computeBoundingBox();
  geometry.computeBoundingBox();
  assert.ok(blocks.boundingBox.equals(geometry.boundingBox));
  assert.ok(geometry.attributes.position.count>blocks.attributes.position.count);
  assert.equal(analyse(new T.BoxGeometry(1,10,1)).shape,"support");
  const panel=new T.BoxGeometry(12,12,.02);
  assert.equal(analyse(panel).geometry,panel);
  const open=a.clone();
  open.setDrawRange(0,30);
  assert.equal(analyse(open).geometry,open);
  assert.equal(analysePlantGeometry(a,{remaining:1}).geometry,a);
});

test("rollers retain their cap normals, curved sides and coordinates",()=>{
  const roller=new T.CylinderGeometry(.3,.3,2,16);
  assert.equal(analyse(roller).shape,"cylinder");
  const rollers=mergeGeometries([0,1,2,3].map(x=>roller.clone().translate(x,0,0)));
  const result=analyse(rollers);
  assert.equal(result.shape,"rollers");
  const normals=result.geometry.attributes.normal;
  assert.ok(normals.getY(normals.count-1)<-.99);
  assert.equal(result.geometry.attributes.position.count,rollers.index.count);
  const curved=new T.CylinderGeometry(1,1,2,24).toNonIndexed();
  curved.computeVertexNormals();
  const smoothed=analyse(curved).geometry;
  assert.ok(Math.abs(smoothed.attributes.normal.getX(0))<.001);
});

test("component rules isolate shared resources, protect textures and restore on disposal",()=>{
  const model=new T.Group(),g=new T.BoxGeometry(),m=new T.MeshStandardMaterial();
  const [a,b,c,d]=[1,2,3,4].map(()=>new T.Mesh(g,m));
  d.material=new T.MeshStandardMaterial({map:new T.Texture()});
  model.add(a,b,c,d);
  const custom=createPlantAppearance(model,o=>({id:o.uuid}),(device,mesh)=>
    device.id===a.uuid?{color:0x112233,roughness:.6}:mesh===b?false:undefined);
  custom.apply(true);
  assert.equal(a.material.color.getHex(),0x112233);
  assert.equal(b.material,m);
  assert.equal(c.material.color.getHex(),0xffffff);
  assert.notEqual(a.material,c.material);
  assert.equal(a.geometry,c.geometry);
  assert.equal(d.geometry,g);
  let released=0;
  for(const resource of [a.geometry,a.material,c.material])resource.addEventListener("dispose",()=>released++);
  custom.apply(false);
  assert.equal(a.geometry,g);
  assert.equal(a.material,m);
  custom.apply(true);
  custom.dispose();
  assert.equal(released,3);
  assert.equal(c.geometry,g);
  assert.equal(c.material,m);
});

test("switching during playback keeps device transforms, picking and instancing intact",()=>{
  const scene=new T.Scene(),model=new T.Group(),ray=new T.Raycaster();
  const g=new T.BoxGeometry(),m=new T.MeshStandardMaterial();
  scene.add(model);
  for(let i=0;i<22;i++){
    const part=new T.Mesh(g,m);
    part.castShadow=part.receiveShadow=true;
    part.position.x=i*3;
    model.add(part);
  }
  const first=model.children[0],box=new T.Box3().setFromObject(first);
  const move=captureAssembly([first],new T.Vector3(),box);
  const style=createPlantAppearance(model,()=>undefined);
  move({position:[1,0,0]});
  for(const enabled of [true,false,true]){
    style.apply(enabled);
    const batch=batchStaticParts(scene,model,ray);
    assert.ok(batch);
    ray.set(new T.Vector3(1,0,3),new T.Vector3(0,0,-1));
    assert.equal(ray.intersectObject(model)[0].object,first);
    assert.equal(first.matrixWorld.elements[12],1);
    batch.dispose();
  }
  style.dispose();
  move();
  assert.equal(first.matrix.elements[12],0);
});
