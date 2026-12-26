import { limits, presets, stations, phases, SHIFT, traceStation } from '../../../apps/web/src/plant/line.ts';
import { startState, readback, step, command, study, modes } from './simulation.mjs';
import { mount } from './stage.mjs';

const $=id=>document.getElementById(id);
const all=selector=>[...document.querySelectorAll(selector)];
const pad=x=>String(x).padStart(2,'0');
const clock=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t)%60].map(pad).join(':');
const pcb=i=>'PCB-'+String(i+1).padStart(4,'0');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const meta=JSON.parse($('meta').textContent);
const folded=meta.lineId==='SMT-U2';
const row=(k,v)=>'<div class="row"><span>'+k+'</span><strong>'+v+'</strong></div>';
const stat=id=>meta.stations.find(s=>s.id===id);
let state={...startState(),t:folded?1331:1208,playing:!reduced}, view={kind:'home',id:null,cut:false,rev:0}, trace=null;
let serial=42,lastPaint=-Infinity;
const set=(id,str)=>{if($(id).textContent!==str)$(id).textContent=str;};

function tab(name) {
  for(const b of all('nav button')) b.classList.toggle('active',b.dataset.tab===name);
  for(const p of all('.panel'))p.hidden=p.id!==name;
}
function focus(kind,id=null,cut=view.cut) {
  trace=null;
  view={kind,id,cut,rev:view.rev+1};
  update();
}
function inspect(id) {tab('overview');focus('station',id);}
function info(){
  const s=stat(view.id), r=state.run;
  set('number',s?s.deviceId+' / '+s.name:meta.lineId+' / LINE');
  set('name',s?s.label:'产线概览');
  set('intro',s?s.detail:(folded?'沿前排向右贴装，经横移台折返，沿后排向左过炉、检测和下板。':'从裸板上料到光学检测、成品下线。点选设备查看机构，拖动旋转，滚轮缩放。'));
  $('specs').innerHTML=s?
    row('工位长度',s.width.toFixed(2)+' m')+row(s.id==='reflow'?'最短进板间隔':s.id==='transfer'?'接板及横移':'作业节拍',r.cycles[s.id]+' s')+
    row('模型节点',s.nodeCount)+row('动画通道',s.channelCount)+row('站内板号','<span id="ids"></span>'):
    row(folded?'整线横向跨度':'工位总长',meta.lengthM+' m')+row('设备工位',stations.length+' 站')+
    row('模拟班次','8 小时')+row('预计下线',r.total+' 块')+row('稳态瓶颈',r.limiting.map(id=>stat(id).label).join('、'));
  $('parts').innerHTML=s?'<h3>装配信息</h3><p class="note">根节点　'+s.nodeName+'<br>中心 X　'+s.centerX.toFixed(3)+' m'+(folded?'<br>中心 Z　'+s.centerZ.toFixed(3)+' m':'')+'<br>工位状态　'+s.deviceId+'.state<br>在站板数　'+s.deviceId+'.count</p>':
    '<h3>模型文件</h3><p class="note">'+meta.file+'　版本 '+meta.version+'<br>'+meta.nodeCount+' 个节点，'+meta.channelCount+' 条动画通道<br>全部数据来自本地仿真。</p>';
  set('detail',view.kind==='macro'?'返回整机':'查看贴装头');
  for(const b of ['home','top','split'])$(b).classList.toggle('active',view.kind===b);
  $('cut').classList.toggle('active',view.cut);
  $('cut').setAttribute('aria-pressed',String(view.cut));
}

function panel(){
  const f=readback(state);
  $('signals').innerHTML=row('防护门',f.doorOpen?'已打开':'已关闭')+row('模式回读',f.mode)+row('控制范围','本地模拟');
  $('events').replaceChildren();
  for(const e of state.events.slice(-25).reverse()) {
    const el=document.createElement('div');
    el.className='row'+(e.ok?'':' warn');
    el.textContent=clock(e.t)+'　'+e.action+'　'+(e.ok?'确认':'拒绝');
    $('events').append(el);
  }
  if(!state.events.length)set('events','暂无操作');
  $('flag').hidden=f.mode==='RUN';
  set('flag',f.doorOpen?'防护门已打开，联锁停机':'整线停机，请在控制页启动');
  for(const id of ['play','zero','scrub','follow','speed','recalc'])$(id).disabled=f.mode!=='RUN';
  for(const b of all('#plans button, #route button, #search button'))b.disabled=f.mode!=='RUN';
}
function download(){
  const f=readback(state);
  const points=Object.fromEntries(meta.points.map(p=>[p.id,p.path.split('.').reduce((a,k)=>a[k],f)]));
  const json={source:meta.source,modelSha256:meta.sha256,settings:state.run.settings,timeSeconds:state.t,
    points,commands:state.events,shiftOutput:state.run.total};
  const url=URL.createObjectURL(new Blob([JSON.stringify(json,null,2)],{type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;a.download=meta.lineId+'-模拟记录.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function syncRanges() {
  const r=state.run;
  for(const k of Object.keys(limits)){
    $(k).value=r.settings[k];
    $(k).oninput();
  }
  all('#plans button').forEach((b,i)=>b.classList.toggle('active',Object.keys(limits).every(k=>r.settings[k]===presets[i].settings[k])));
  const diff=r.total-meta.baseline.out;
  $('result').innerHTML=row('本班模拟下线',r.total+' 块')+row('较基准班次',(diff>0?'+':'')+diff+' 块')+
    row('稳态瓶颈',r.limiting.map(id=>stat(id).label).join('、'));
}
function runStudy(settings){
  state=study(state,settings);
  serial=Math.min(serial,state.run.total-1);
  syncRanges();
  focus('home',null,false);
}
function route(){
  const r=state.run;
  $('serial').max=r.total;
  $('serial').value=serial+1;
  set('span',pcb(serial)+'　进站至下线 '+(r.finish.unloader[serial]-r.start.loader[serial])+' 秒');
  $('route').innerHTML=stations.map(s=>'<button data-route="'+s.id+'">'+s.label+'<span>'+clock(r.start[s.id][serial])+'</span></button>').join('');
  for(const b of all('#route button'))b.onclick=()=>{
    const id=b.dataset.route;
    state={...state,playing:false,t:r.start[id][serial]+2};
    focus('station',id,true);
  };
  set('follow',trace?'结束跟随':'跟随板件');
}
function update(){
  info();route();panel();paint();
}
const stationsUI=stations.map((s,i)=>{
  const b=document.createElement('button');
  b.innerHTML='<b>'+pad(i+1)+'</b><strong>'+s.label+'</strong><small><i></i><span></span></small>';
  b.onclick=()=>inspect(s.id);$('stations').append(b);
  return {b,id:s.id,dot:b.querySelector('i'),label:b.querySelector('span')};
});
function paint(){
  const f=readback(state);
  const current=trace?traceStation(state.run,trace,state.t):view.id;
  for(const {b,id,dot,label} of stationsUI) {
    b.classList.toggle('active',current===id);
    dot.className=state.mode==='RUN'?f.state[id]:state.mode;
    label.textContent=state.mode==='RUN'?phases[f.state[id]]:'停机';
  }
  if($('ids')){
    const id=view.id;
    const count=f.count[id];
    set('ids',count?pcb(f.first[id])+(count>1?' 等 '+count+' 块':''):'—');
  }
  if(!$('trace').hidden){
    for(const b of all('#route button')) {
      const k=b.dataset.route;
      b.classList.toggle('active',f.first[k]<=serial && f.first[k]+f.count[k]>serial);
    }
  }
  set('time',clock(state.t));
  $('scrub').value=state.t;
  set('play',state.playing?'Ⅱ':'▶');
  $('play').setAttribute('aria-label',state.playing?'暂停回放':'播放');
  set('mode',state.mode==='RUN'&&!state.playing?'回放暂停':modes[state.mode]);
  $('lamp').className=state.mode;
  $('legend').innerHTML=trace?'<span>跟随 <b>'+pcb(trace.serial)+'</b>　'+stat(current).label+'</span>':
    '<span>上板<b>'+f.loaded+'</b></span><span>在制<b>'+f.inLine+'</b></span><span>下线<b>'+f.out+'</b></span>';
}
function wire(){
  set('build','REV '+meta.version);
  for(const b of all('nav button')) b.onclick=()=>tab(b.dataset.tab);
  $('home').onclick=()=>focus('home',null,false);
  $('top').onclick=()=>focus('top',null,true);
  $('cut').onclick=()=>focus(view.kind==='split'||view.kind==='macro'?'station':view.kind,view.id,!view.cut);
  $('split').onclick=()=>{tab('overview');focus('split','placer',false);};
  $('detail').onclick=()=>view.kind==='macro'?inspect('placer'):focus('macro','placer',true);
  $('clean').onclick=()=>{
    const on=document.body.classList.toggle('clean');
    set('clean',on?'退出纯净视图':'纯净视图');
    $('clean').blur();
  };
  $('play').onclick=()=>{
    state={...state,playing:!state.playing,t:state.t>=SHIFT?0:state.t};paint();
  };
  $('speed').onchange=()=>{state={...state,speed:+$('speed').value};};
  $('scrub').oninput=()=>{
    state={...state,t:+$('scrub').value,playing:false};
    if(trace)focus('home');else paint();
  };
  $('zero').onclick=()=>{$('scrub').value=0;$('scrub').oninput();};
  for(const b of all('[data-cmd]'))b.onclick=()=>{
    const key=b.dataset.cmd;
    state=command(state,key);
    if(key==='open')focus('station','placer',false);else update();
  };
  $('download').onclick=download;
  for(const p of presets){
    const b=document.createElement('button');
    b.textContent=p.name;b.onclick=()=>runStudy(p.settings);$('plans').append(b);
  }
  for(const [k,[min,max]] of Object.entries(limits)){
    const [title,unit]={placer:['贴片节拍','秒'],aoi:['AOI 节拍','秒'],transfer:['载板横移','秒'],capacity:['缓存容量','块'],stop:['停检时间','分钟']}[k];
    const label=document.createElement('label');
    label.innerHTML=title+'<span></span><input type="range" id="'+k+'" min="'+min+'" max="'+max+'">';
    $('ranges').append(label);
    $(k).oninput=()=>{label.querySelector('span').textContent=$(k).value+' '+unit;};
  }
  $('recalc').onclick=()=>runStudy(Object.fromEntries(Object.keys(limits).map(k=>[k,+$(k).value])));
  $('search').onsubmit=e=>{
    e.preventDefault();
    if(state.mode!=='RUN')return;
    serial=+$('serial').value-1;
    state={...state,t:state.run.start.loader[serial]+2,playing:false};focus('station','loader',true);
  };
  $('follow').onclick=()=>{
    if(trace){focus('station',traceStation(state.run,trace,state.t),true);return;}
    trace={serial,start:state.run.start.loader[serial],end:state.run.finish.unloader[serial]};
    state={...state,t:trace.start,playing:true,speed:4};
    view={kind:'station',id:'loader',cut:true,rev:view.rev+1};$('speed').value='4';update();
  };
  document.onkeydown=e=>{
    if(e.key==='Escape'){
      if(document.body.classList.contains('clean'))$('clean').click();
      else $('home').click();
    }
    if(e.code==='Space'&&!e.target.matches('button,input,select')){e.preventDefault();$('play').click();}
  };
  tab('overview');syncRanges();update();
}
function tick(delta,now){
  state=step(state,delta);
  if(trace&&state.t>=trace.end){
    state={...state,t:trace.end,playing:false};
    focus('station','unloader',true);
  }
  if(now-lastPaint>=110){paint();lastPaint=now;}
  return {state,view,trace};
}
async function launch(){
  const bytes=Uint8Array.from(atob($('glb').textContent),c=>c.charCodeAt(0));
  $('glb').remove();
  wire();
  await mount($('viewport'),bytes.buffer,inspect,tick,reduced);
  set('status','');
}
launch().catch(e=>{console.error(e);set('status','模型加载失败，请检查浏览器的 WebGL 支持。'+e.message);});
