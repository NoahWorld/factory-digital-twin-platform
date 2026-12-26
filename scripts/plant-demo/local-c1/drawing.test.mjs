import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawing } from './drawing.mjs';

// An asymmetric tetrahedron rotated into the housing frame. Label and station
// origins are intentionally unrelated to the production dataset.
function fixture() {
  const data=Buffer.from(new Float32Array([-.4,0,-.3, .3,0,-.3, .2,0,.3, 0,1.3,.1]).buffer);
  const indices=Buffer.from(new Uint16Array([0,1,2,0,3,1,1,3,2,2,3,0]).buffer);
  const nodes=Array.from({length:8},(_,i)=>({
    name:'rig'+i, mesh:0, translation:[-4.2+i*1.2,0,0],
    extras:{deviceId:'SMT-01-0'+(i+1),label:'测试 & <设备>',station:'rig'+i,pitchM:1.2},
  }));
  const doc={asset:{version:'2.0'},nodes,scenes:[{nodes:nodes.map((_,i)=>i),extras:{lineId:'SMT-01',units:'m'}}],
    materials:[{name:'blue'}],buffers:[{byteLength:data.length+indices.length}],
    bufferViews:[{buffer:0,byteLength:data.length},{buffer:0,byteOffset:data.length,byteLength:indices.length}],
    accessors:[{bufferView:0,count:4,componentType:5126,type:'VEC3'},{bufferView:1,count:12,componentType:5123,type:'SCALAR'}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1,material:0}]}]};
  const json=Buffer.from(JSON.stringify(doc));
  const payload=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const header=Buffer.from(new Uint32Array([0x46546c67,2,28+payload.length+data.length+indices.length,payload.length,0x4e4f534a]).buffer);
  return Buffer.concat([header,payload,Buffer.from(new Uint32Array([data.length+indices.length,0x004e4942]).buffer),data,indices]);
}
test('A3 shows actual station centers, height, mesh paths and XML-safe names',()=>{
  const svg=drawing(fixture());
  assert.match(svg,/width="420mm" height="297mm"/);
  assert.match(svg,/测试 &amp; &lt;设备&gt;/);
  assert.match(svg,/>1300</);
  assert.match(svg,/>9600</);
  assert.ok((svg.match(/>1200</g)??[]).length>=7);
  assert.ok((svg.match(/<path [^>]*fill="#[^"]+" d="M/g)??[]).length>=16);
  assert.doesNotMatch(svg,/<image|NaN|Infinity/);
  assert.throws(()=>drawing(fixture().subarray(0,30)),/GLB/);
});
test('full SMT line produces two compact projected views', {skip:!process.env.DRAWING_GLB},()=>{
  const svg=drawing(readFileSync(process.env.DRAWING_GLB));
  for(const text of ['1570','1550','2015','1895','2795','2955','1440','15640','高速贴片','模拟']) assert.ok(svg.includes(text),text);
  assert.ok(Buffer.byteLength(svg)<1_500_000);
});
