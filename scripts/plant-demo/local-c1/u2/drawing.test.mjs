import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawing } from './drawing.mjs';

// A shuffled, nested rig with an asymmetric mesh. The beam is longer than its pitch.
function fixture(delta=0, change=()=>{}) {
  const points=Buffer.from(new Float32Array([-.4,0,-.5,.3,0,-.5,.2+delta,0,.5,0,1.3,.1]).buffer);
  const indices=Buffer.from(new Uint16Array([0,1,2,0,3,1,1,3,2,2,3,0]).buffer);
  const nodes=['loader','printer','spi','placer','transfer','reflow','aoi','unloader'].map((station,i)=>({
    name:'rig'+i,children:[i+8],translation:[[-3.26,-1.69,-.14,1.875,3.75,.975,-1.98,-3.42][i],0,i<4?1.68:i===4?0:-1.68],
    extras:{station,deviceId:'SMT-U2-0'+(i+1),label:'试验 & <台>',pitchM:[1.42,1.72,1.38,2.65,1.1,4.45,1.46,1.42][i]},
  }));
  nodes.push(...nodes.map((_,i)=>({mesh:0,scale:[1,1,i===4?5.3:1]})));
  const doc={asset:{version:'2.0'},nodes,scenes:[{nodes:[2,1,5,4,0,6,7,3],extras:{lineId:'SMT-U2',units:'m'}}],
    materials:[{name:'graphite'}],buffers:[{byteLength:points.length+indices.length}],
    bufferViews:[{buffer:0,byteStride:12,byteLength:points.length},{buffer:0,byteOffset:points.length,byteLength:indices.length}],
    accessors:[{bufferView:0,count:4,componentType:5126,type:'VEC3'},{bufferView:1,count:12,componentType:5123,type:'SCALAR'}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1,material:0}]}]};
  change(doc,points);
  const json=Buffer.from(JSON.stringify(doc));
  const payload=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
  const header=Buffer.from(new Uint32Array([0x46546c67,2,28+payload.length+points.length+indices.length,payload.length,0x4e4f534a]).buffer);
  return Buffer.concat([header,payload,Buffer.from(new Uint32Array([points.length+indices.length,0x004e4942]).buffer),points,indices]);
}

function inspect(svg) {
  assert.match(svg,/width="420mm" height="297mm"/);
  for(const value of ['8430','3360','1420','1720','1380','2650','4450','1460','1100','模拟','mm']) assert.ok(svg.includes(value),value);
  for(let i=1;i<=8;i++) assert.ok(svg.includes('SMT-U2-0'+i));
  assert.equal((svg.match(/<g id="plan-/g)??[]).length,8);
  assert.doesNotMatch(svg,/<image|NaN|Infinity|1\s*:\s*\d+/);
}
test('A3 U-shaped plan shows true mesh profiles, two tracks, transfer envelope and escaped station labels',()=>{
  const svg=drawing(fixture());
  inspect(svg);
  assert.match(svg,/试验 &amp; &lt;台&gt;/);
  assert.match(svg,/>5300</);
  const outline=xml=>xml.match(/<g id="plan-loader"[\s\S]*?<path [^>]* d="([^"]+)"/)?.[1];
  assert.ok(outline(svg));
  assert.notEqual(outline(svg),outline(drawing(fixture(-.25))));
});
test('recover half-millimetre dimensions from float32 before rounding to whole millimetres',()=>{
  const svg=drawing(fixture(0,(doc,points)=>{
    doc.nodes[12].scale=[1,1,1];
    points.writeFloatLE(-2.6495,8);
    points.writeFloatLE(2.65,32);
  }));
  assert.ok(svg.includes('>5300<'));
});
test('reject wrong lines, duplicate devices and incomplete scenes',()=>{
  assert.throws(()=>drawing(fixture().subarray(0,20)),/GLB/);
  assert.throws(()=>drawing(fixture(0,d=>d.scenes[0].extras.lineId='SMT-01')),/SMT-U2/);
  assert.throws(()=>drawing(fixture(0,d=>d.nodes[1].extras.deviceId=d.nodes[0].extras.deviceId)),/工位/);
  assert.throws(()=>drawing(fixture(0,d=>d.scenes[0].nodes.pop())),/工位/);
});
test('project generated U2 without embedded raster files', {skip:!process.env.U2_DRAWING_GLB},()=>{
  const svg=drawing(readFileSync(process.env.U2_DRAWING_GLB));
  inspect(svg);
  assert.ok(Buffer.byteLength(svg)<1_500_000);
});
