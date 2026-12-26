import { scene,group,box } from '../geometry.mjs';
import { stations } from '../../../apps/web/src/plant/line.ts';
import { addDetail } from './detail.mjs';
import { addHall } from './hall.mjs';

export function refine(chips) {
  Object.assign(scene.userData,{lineId:'SMT-01',source:'simulation',version:'1.0',units:'m'});
  for (const [i,s] of stations.entries()) {
    const station=scene.getObjectByName(s.id);
    Object.assign(station.userData,{deviceId:'SMT-01-'+String(i+1).padStart(2,'0'),label:s.label,
      pitchM:s.width,nominalCycleSeconds:s.cycle});
  }
  addDetail();
  addHall();
  const passives=group(chips,'PCB_passive',0,0,0,{label:'贴片阻容阵列'});
  for (const x of [-.188,-.14,.164,.183]) {
    for (let n=0;n<9;n++) {
      const z=-.135+n*.029;
      if(x<0 && z>.006 && z<.08) continue;
      box(passives,n%3?'dark':'brass',x,.011,z,.009,.005,.013);
      for(const side of [-1,1]) box(passives,'steel',x,.011,z+side*.007,.01,.006,.003);
    }
  }
  for(const x of [-.1,.14]) for(let n=0;n<7;n++) {
    box(passives,'brass',x+n*.009,.009,.147,.005,.0015,.023);
  }
}
