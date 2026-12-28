import {pythonCommand} from '../../../line-demo/python.mjs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';
import {scene,T,GLTFExporter,group,box,graphic,flush,top,tracks} from '../../geometry.mjs';
import {embedSurfaceTextures} from '../../../workshop-surface-textures.mjs';
import {addMachine} from './enclosure.mjs';
import {addTransfer} from './transfer.mjs';
import {addPlacer} from './placer.mjs';
import {atTime,simulate,baseline,boards,slots,stations,travel,lineId} from './line.mjs';
if(!process.argv[2])throw Error('需要本地 GLB 输出路径');
globalThis.FileReader=class {
  readAsArrayBuffer(blob){blob.arrayBuffer().then(result=>{this.result=result;this.onloadend();},err=>this.onerror(err));}
};
const run=simulate(baseline);
Object.assign(scene.userData,{lineId,source:'simulation',units:'m'});
for(const [i,s] of stations.entries()){
  const p=i===4?addTransfer():group(scene,s.id,s.centerX,0,s.centerZ);
  if(i>4)p.rotation.y=Math.PI;
  if(i===3)addPlacer(p);
  else if(i!==4)addMachine(p,s.id,s.width,i);
  Object.assign(p.userData,{station:s.id,deviceId:lineId+'-0'+(i+1),label:s.label,pitchM:s.width,nominalCycleSeconds:s.cycle});
}
const prototype=group(scene,'PCB_0',0,0,0,{board:0});
box(prototype,'jade',0,0,0,.454,.016,.36);
graphic(prototype,8,0,.0082,0,.451,.358,top);
const chips=group(prototype,'IC_0',0,0,0,{chips:true});
for(const [x,z,r] of [[-.05,-.031,.095],[.086,-.096,.055],[-.154,.045,.038],[.056,.076,.064]]){
  box(chips,'black',x,.023,z,r,.026,r*.82);
  box(chips,'alloy',x,.0362,z,r*.63,.001,r*.063);
  for(const s of [-1,1]) for(let i=-4;i<=4;i++)box(chips,'brass',x+r*.099*i,.017,z+s*r*.463,.003,.012,.018);
}
for(const x of [-.18,-.126,.14,.184])for(let j=0;j<12;j++){
  const z=j*.021-.138;
  box(chips,'alloy',x,.013,z,.021,.01,.009);
  box(chips,j%3?'black':'brass',x,.014,z,.012,.011,.009);
}
flush();
const palette={dark:0x414342,ivory:0xe6e3da,steel:0xbfc1bd,alloy:0x999d9d,yellow:0xfa671b,rubber:0x202121,
  blue:0xe56113,glass:0x334343,shade:0x373f3e,black:0x101312,ice:0xd8f6ff,mint:0x32cf8a};
scene.traverse(n=>{
  const m=n.material;
  if(!m||!palette[m.name])return;
  m.color.setHex(palette[m.name]);
  if(m.emissiveIntensity>0)m.emissive.copy(m.color);
  if(m.name==='glass')m.opacity=.38;
});
const times=Array.from({length:301},(_,i)=>i/10);
const frames=times.map(t=>atTime(run,1331+t));
const shuttle=scene.getObjectByName('transfer_shuttle');
shuttle.position.z=travel(run,frames[0]);
tracks.push(new T.VectorKeyframeTrack(shuttle.name+'.position',times,frames.flatMap(f=>[0,0,travel(run,f)])));
const parts=frames.map(f=>boards(run,f));
for(let i=0;i<slots;i++){
  const p=i===0?prototype:prototype.clone();
  if(i)scene.add(p);
  p.userData.board=i;p.name='PCB_'+i;
  const ic=p.children.find(c=>c.userData.chips);ic.name='IC_'+i;
  const keys=parts.map(row=>row.find(b=>b.serial%slots===i));
  let a=keys.find(Boolean);
  p.scale.setScalar(keys[0]?1:0);ic.scale.setScalar(keys[0]?.mounted?1:0);
  if(!a)continue;
  const vec=keys.flatMap(k=>{if(k)a=k;return [a.x,a.y,a.z];});
  p.position.fromArray(vec);
  tracks.push(new T.VectorKeyframeTrack(p.name+'.position',times,vec));
  for(const target of [p,ic]){
    const scales=keys.flatMap(k=>Array(3).fill(k&&(target===p||k.mounted)?1:0));
    tracks.push(new T.VectorKeyframeTrack(target.name+'.scale',times,scales,T.InterpolateDiscrete));
  }
}
const clip=new T.AnimationClip('U2_Assembly',30,tracks);
const gltf=await new GLTFExporter().parseAsync(scene,{binary:true,animations:[clip],trs:true});
const atlas=execFileSync(pythonCommand(),[fileURLToPath(new URL('../../atlas.py',import.meta.url)),...stations.map(s=>s.name),'--u2'],{maxBuffer:4*1024*1024});
const glb=embedSurfaceTextures(Buffer.from(gltf),atlas);
writeFileSync(process.argv[2],glb);
console.log(process.argv[2],{bytes:glb.length,tracks:tracks.length});
