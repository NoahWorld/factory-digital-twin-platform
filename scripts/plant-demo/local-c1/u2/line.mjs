import { stations as base, SHIFT, STOP_TIME, DWELL, phases } from '../../../../apps/web/src/plant/line.ts';
export { SHIFT, STOP_TIME, DWELL, phases };
export const lineId='SMT-U2';
export const rail=1.68, junction=3.20, slots=14, length=8.43;
export const limits={placer:[14,48],aoi:[14,40],transfer:[8,26],stop:[0,30]};
export const baseline={placer:30,aoi:24,transfer:10,stop:0};
export const presets=[
  {name:'基准节拍',settings:baseline},
  {name:'贴装提速',settings:{...baseline,placer:18}},
  {name:'协同提速',settings:{...baseline,placer:18,aoi:18}},
  {name:'检测停机',settings:{...baseline,stop:10}},
];
const shuttle={id:'transfer',label:'横移接驳',width:1.10,cycle:10,name:'SHUTTLE',detail:'托架接板后横移 3.36 米，等待炉口放行。板件离开，再空载返回。'};
export const stations=base.map((original,i)=>{
  const s=i===4?shuttle:original;
  const centerX=i<4?junction-base.slice(i,4).reduce((m,q)=>m+q.width,0)+s.width/2:
    i===4?junction+s.width/2:junction-base.slice(5,i).reduce((m,q)=>m+q.width,0)-s.width/2;
  return {...s,centerX:+centerX.toFixed(3),centerZ:i<4?rail:i===4?0:-rail,
    ...i===3?{label:'柔性贴装',detail:'直线模组带动八吸嘴贴装头，从带式供料器取件。视觉相机辅助对位，贴装头沿板面分区作业。'}:{}};
});
const byId=fn=>Object.fromEntries(stations.map(s=>[s.id,fn(s)]));
export const centers=byId(s=>s.centerX);
const backTime=4, releaseTime=2;
function passed(list,t) {
  let lo=0,hi=list.length;
  while(lo<hi) {const mid=(lo+hi)>>1;if(list[mid]<=t)lo=mid+1;else hi=mid;}
  return lo;
}
export function simulate(input) {
  for(const [k,[lo,hi]] of Object.entries(limits)){
    if(!Number.isInteger(input[k])||input[k]<lo||input[k]>hi)throw new RangeError('无效工艺参数 '+k);
  }
  const settings={...input};
  const cycles=byId(s=>settings[s.id]??s.cycle);
  const takt=byId(s=>cycles[s.id]+(s.id==='transfer'?releaseTime+backTime:0));
  const limiting=stations.filter(s=>takt[s.id]===Math.max(...Object.values(takt))).map(s=>s.id);
  const start=byId(()=>[]),finish=byId(()=>[]);
  const stopEnd=STOP_TIME+60*settings.stop;
  for(let n=0;(start.loader[n-1]??0)<SHIFT;n++){
    // A machine holds its part until the next station accepts it.
    for(let i=0;i<5;i++){
      const id=stations[i].id;
      const ready=i===0?0:finish[stations[i-1].id][n];
      const free=n===0?0:start[stations[i+1].id][n-1]+(i===4?releaseTime+backTime:0);
      start[id].push(Math.max(ready,free));
      finish[id].push(start[id][n]+cycles[id]);
    }
    // Reserve an inspection slot before entering the furnace so a board never idles inside.
    const earliest=Math.max(finish.transfer[n],(start.reflow[n-1]??0)+cycles.reflow);
    let inspect=Math.max(earliest+DWELL,finish.aoi[n-1]??0);
    if(inspect>=STOP_TIME&&inspect<stopEnd)inspect=stopEnd;
    start.reflow.push(inspect-DWELL);finish.reflow.push(inspect);
    start.aoi.push(inspect);
    const pause=inspect<STOP_TIME&&inspect+cycles.aoi>STOP_TIME?stopEnd-STOP_TIME:0;
    finish.aoi.push(inspect+cycles.aoi+pause);
    start.unloader.push(finish.aoi[n]);finish.unloader.push(finish.aoi[n]+cycles.unloader);
  }
  return {settings,cycles,takt,limiting,bottleneck:limiting[0],start,finish,stopEnd,total:passed(finish.unloader,SHIFT)};
}
export function atTime(r,t){
  const entered=byId(s=>passed(r.start[s.id],t)),out=passed(r.finish.unloader,t);
  const first=byId(s=>entered[stations[stations.indexOf(s)+1]?.id]??out);
  const count=byId(s=>entered[s.id]-first[s.id]);
  const state=byId(({id})=>{
    if(id==='aoi' && t>=STOP_TIME && t<r.stopEnd)return 'stopped';
    if(!count[id])return 'idle';
    return r.finish[id][first[id]]<=t?'blocked':'active';
  });
  return {t,out,first,count,state,loaded:entered.loader,inLine:entered.loader-out};
}
const clamp=x=>Math.max(0,Math.min(1,x));
const ramp=x=>{const a=clamp(x);return a*a*(3-2*a);};
export function travel(r,f){
  const i=f.first.transfer;
  if(f.count.transfer)return rail-2*rail*ramp((f.t-r.start.transfer[i]-2)/(r.cycles.transfer-2));
  if(!i)return rail;
  return -rail+2*rail*ramp((f.t-r.start.reflow[i-1]-releaseTime)/backTime);
}
export function boards(r,f){
  const result=[];
  const furnaceExit=junction-stations[5].width+.26;
  for (const [i,{id,centerX,centerZ}] of stations.entries()) {
    for(let k=0;k<f.count[id];k++){
      const serial=f.first[id]+k;
      const age=f.t-r.start[id][serial];
      const from=i===0?centers.loader-.472:i===6?furnaceExit:stations[i-1].centerX;
      let x=from+(centerX-from)*ramp(age/2);
      if(id==='reflow'){
        const entry=junction-.26;
        x=age<2?from+(entry-from)*ramp(age/2):entry+(furnaceExit-entry)*(age-2)/(DWELL-2);
      }
      result.push({serial,x,y:.999,z:id==='transfer'?travel(r,f):centerZ,
        mounted:i>3||(i===3&&age>=r.cycles.placer*.8)});
    }
  }
  return result;
}
export function traceStation(run,trace,t){
  return stations.filter(s=>run.start[s.id][trace.serial]<=t).at(-1)?.id??'loader';
}
