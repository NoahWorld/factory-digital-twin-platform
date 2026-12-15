// Batch static primitives in local coordinates. Moving assemblies keep meaningful glTF nodes.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const base = dirname(dirname(require.resolve('three')));
const moduleAt = path => import(pathToFileURL(join(base, path)));
export const T = await moduleAt('build/three.module.js');
const { RoundedBoxGeometry } = await moduleAt('examples/jsm/geometries/RoundedBoxGeometry.js');
const { mergeGeometries, mergeVertices } = await moduleAt('examples/jsm/utils/BufferGeometryUtils.js');
export const { GLTFExporter } = await moduleAt('examples/jsm/exporters/GLTFExporter.js');
export const scene = new T.Scene(), tracks = [], PI = Math.PI;
export const front = [PI/2,0,0], side = [0,0,PI/2], top = [-PI/2,0,0];
const swatches = {
  ivory: [0xf6fafc,.29,.13], dark: [0x263744,.42,.38], blue: [0x0066b8,.29,.25],
  steel: [0xcddbe1,.34,.83], alloy: [0x9aafbe,.36,.56], rubber: [0x101a25,.62,.12],
  yellow: [0xffb300,.39,.2], red: [0xe73529,.32,.15], black: [0x090e14,.38,.25],
  jade: [0x007e64,.55,.17], brass: [0xffce72,.33,.68], floor: [0x526779,.48,.32],
  glass: [0x4fadc3,.14,.29,0,.21], shade: [0x0c1828,.72,0,0,.52],
  mint: [0x4cf5cf,.29,.14,1.25], ice: [0x57d8ff,.28,.11,1.05], lamp: [0xffc644,.24,.08,.85],
  laser: [0xff2e25,.18,.24,1.6], heat: [0xf27623,.39,.2,.62], atlas: [0xffffff,.51,.11],
};
const mats = Object.fromEntries(Object.entries(swatches).map(([name,[color,roughness,metalness,glow,opacity]]) =>
  [name,new T.MeshStandardMaterial({ name, color, roughness, metalness,
    ...(glow ? {emissive:color,emissiveIntensity:glow} : {}),
    ...(opacity ? {transparent:true,opacity,depthWrite:false,side:T.DoubleSide} : {}),
  })]));
const batches = new Map();
export function group(parent,name,x=0,y=0,z=0,data={}) {
  const node = new T.Group();
  node.name = name; node.position.set(x,y,z); node.userData = data;
  parent.add(node);
  return node;
}
function piece(parent,mat,geo,x,y,z,rot,scale) {
  if (!mats[mat]) throw Error('Undefined surface ' + mat);
  const matrix = new T.Matrix4().makeRotationFromEuler(new T.Euler(...rot));
  if (scale) matrix.scale(new T.Vector3(...scale));
  geo.applyMatrix4(matrix.setPosition(x,y,z));
  if (!batches.has(parent)) batches.set(parent,new Map());
  const byMaterial = batches.get(parent);
  if (!byMaterial.has(mat)) byMaterial.set(mat,[]);
  byMaterial.get(mat).push(geo.index ? geo.toNonIndexed() : geo);
}
const cube = new T.BoxGeometry();
export function box(parent,mat,x,y,z,w,h,d,r=0,rot=[0,0,0]) {
  if (r > 0) piece(parent,mat,new RoundedBoxGeometry(w,h,d,1,r),x,y,z,rot);
  else piece(parent,mat,cube.clone(),x,y,z,rot,[w,h,d]);
}
export function cyl(parent,mat,x,y,z,r,h,rot=[0,0,0],n=16) {
  piece(parent,mat,new T.CylinderGeometry(r,r,h,n),x,y,z,rot);
}
export function graphic(parent,tile,x,y,z,w,h,rot=[0,0,0],circle=false) {
  const geo = circle ? new T.CircleGeometry(.5,24) : new T.PlaneGeometry(1,1);
  const uv = geo.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setXY(i,(tile%4+.01+uv.getX(i)*.98)/4,
    (Math.floor(tile/4)+.99-uv.getY(i)*.98)/4);
  piece(parent,'atlas',geo,x,y,z,rot,[w,h,1]);
}
export function flush() {
  for (const [parent,bucket] of batches) {
    for (const [key,geos] of bucket) {
      const geo = mergeVertices(mergeGeometries(geos),.00001);
      const mesh = new T.Mesh(geo,mats[key]);
      mesh.name = parent.name + '-' + key;
      parent.add(mesh);
    }
  }
  batches.clear();
}
// Each assembly has a normalized 30 s cycle; runtime maps that cycle to its current board.
export function move(node,axis,keys,repeats=1) {
  const times=[], values=[];
  const base = node.position.clone();
  for(let i=0; i<repeats; ++i) {
    for (const [t,v] of keys) {
      if(i && !t) continue;
      times.push(30*(i+t)/repeats);
      const p = base.clone();
      if(typeof v === 'number') p[axis] += v;
      else p.add(new T.Vector3(...v));
      values.push(...p.toArray());
    }
  }
  tracks.push(new T.VectorKeyframeTrack(node.name+'.position',times,values));
}
export function spin(node,axis,turns) {
  const times=[],values=[];
  const n=Math.abs(turns)*4;
  for(let i=0;i<=n;i++) {
    const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(...axis),2*PI*turns*i/n);
    times.push(30*i/n);values.push(...q.toArray());
  }
  tracks.push(new T.QuaternionKeyframeTrack(node.name+'.quaternion',times,values));
}
