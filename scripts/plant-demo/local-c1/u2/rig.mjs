import * as T from 'three';
import {stations,slots,boards,travel,STOP_TIME} from './line.mjs';

export function bindLine(root,clip){
  function node(name){
    const part=root.getObjectByName(name);
    if(!part)throw Error('SMT-U2 缺少装配节点 '+name);
    return part;
  }
  const station=stations.map(s=>({...s,node:node(s.id),cover:node(s.id+'_cover'),
    lamps:node(s.id+'_lights').children.map(n=>{
      n.material=n.material.clone();
      return {material:n.material,color:n.material.color.clone()};
    })
  }));
  const pool=Array.from({length:slots},(_,i)=>({pcb:node('PCB_'+i),ic:node('IC_'+i)}));
  const shuttle=node('transfer_shuttle');
  const fans=node('reflow_fanbank');
  const tracks=clip.tracks.filter(t=>!/^(PCB_|IC_|transfer_shuttle\.)/.test(t.name)).map(t=>{
    const [id,property]=t.name.split('.');
    const part=node(id);
    return {target:part[property],sample:t.createInterpolant(),id:id.split('_')[0],continuous:part.userData.utility};
  });
  const edges=new T.LineBasicMaterial({color:0x1d2020,transparent:true,opacity:.39,depthWrite:false,toneMapped:false});
  root.traverse(n=>{
    if(!n.isMesh)return;
    if(['ivory','steel','glass','alloy','yellow','dark','black'].includes(n.material.name)&&!n.name.startsWith('IC_')){
      const lines=new T.LineSegments(new T.EdgesGeometry(n.geometry,26),edges);lines.castShadow=false;
      n.add(lines);
    }
    n.castShadow=!n.material.transparent;
    n.receiveShadow=true;
    if(n.material.transparent)n.material.depthWrite=false;
    if(n.material.map)n.material.map.anisotropy=8;
  });
  const cursor=new T.Mesh(new T.RingGeometry(.94,1,4,1,Math.PI/4),
    new T.MeshBasicMaterial({color:0xf56612,transparent:true,side:T.DoubleSide,depthTest:false,toneMapped:false}));
  cursor.scale.set(.37,.299,1);cursor.rotation.x=-Math.PI/2;cursor.renderOrder=8;root.add(cursor);
  const parts=['placer_cover','placer_bridge','placer_feeders','placer_hmi'].map(id=>{
    const n=node(id),frame=new T.Group();n.parent.add(frame);frame.add(n);return frame;
  });
  const offsets=[[0,2.09,-.26],[0,.659,.07],[0,0,.69],[.39,.05,.52]];
  function sample(run,f,view,trace){
    const split=view.kind==='split';
    const phases={};
    for(const {id,lamps,cover,node} of station){
      const start=run.start[id][f.first[id]];
      const halted=id==='aoi'&&start<STOP_TIME?Math.max(0,Math.min(f.t,run.stopEnd)-STOP_TIME):0;
      phases[id]=f.count[id]?clip.duration*Math.min(1,(f.t-start-halted)/run.cycles[id]):0;
      const lit={active:'mint',blocked:'yellow',stopped:'red'}[f.state[id]];
      for(const {material,color} of lamps){
        const on=material.name===lit;
        material.color.copy(color).multiplyScalar(on?1:.34);
        material.emissive.copy(color);material.emissiveIntensity=on?1.7:0;
      }
      node.visible=(!split&&view.kind!=='macro')||id==='placer';
      cover.visible=!view.cut&&(!f.doorOpen||id!=='placer'||split);
    }
    for(const {target,sample,id,continuous} of tracks)target.fromArray(sample.evaluate(continuous?f.t%clip.duration:phases[id]));
    parts.forEach((p,i)=>p.position.fromArray(split?offsets[i]:[0,0,0]));
    shuttle.position.z=travel(run,f);
    fans.visible=!(view.cut&&(view.kind==='top'||trace));
    for(const {pcb} of pool)pcb.visible=false;
    cursor.visible=false;
    if(split)return;
    for(const {serial,x,y,z,mounted} of boards(run,f)){
      if(view.kind==='macro'&&(f.first.placer!==serial||!f.count.placer))continue;
      const {pcb,ic}=pool[serial%slots];
      pcb.visible=true;pcb.position.set(x,y,z);pcb.scale.setScalar(1);
      ic.scale.setScalar(mounted?1:0);
      if(trace?.serial===serial){cursor.visible=true;cursor.position.set(x,y+.058,z);}
    }
  }
  return {station,sample};
}
