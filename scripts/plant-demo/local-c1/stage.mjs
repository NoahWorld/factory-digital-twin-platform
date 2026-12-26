import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { bindLine } from '../../../apps/web/src/plant/line-rig.ts';
import { centers, stations, length, traceStation } from '../../../apps/web/src/plant/line.ts';
import { readback } from './simulation.mjs';

function lighting(scene,renderer) {
  const pmrem=new T.PMREMGenerator(renderer), room=new RoomEnvironment();
  scene.environment=pmrem.fromScene(room,.026).texture;
  room.dispose();pmrem.dispose();
  scene.environmentIntensity=.69;
  scene.background=new T.Color(0xdde7ec);
  scene.fog=new T.FogExp2(0xd0dfea,.009);
  const key=new T.DirectionalLight(0xfff8ee,2.65);
  key.position.set(-4,10,5);
  key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera,{left:-10,right:10,top:8,bottom:-8,near:.5,far:32});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias=.004;
  key.shadow.bias=-.00015;
  key.shadow.radius=2;
  const back=new T.DirectionalLight(0xcde9ff,1.6);
  back.position.set(5,4,-6);
  scene.add(key,back,new T.HemisphereLight(0xe6f4ff,0x9cabb7,.85));
  const stamp=document.createElement('canvas');
  stamp.width=256;stamp.height=192;
  const ctx=stamp.getContext('2d');
  ctx.filter='blur(10px)';ctx.fillStyle='#fff';ctx.fillRect(22,22,212,148);
  const material=new T.MeshBasicMaterial({color:0x020b13,map:new T.CanvasTexture(stamp),transparent:true,opacity:.61,depthWrite:false});
  for(const s of stations) {
    const shade=new T.Mesh(new T.PlaneGeometry(s.width*1.24,s.id==='placer'?2.05:1.75),material);
    shade.rotation.x=-Math.PI/2;
    shade.position.set(centers[s.id],.007,0);
    scene.add(shade);
  }
}

function section(root,rig) {
  const node=id=>root.getObjectByName(id);
  // Offset the parent frames so the original animated channels remain intact.
  const lifts=[];
  for(const [id,dy,dz] of [['placer_cover',1.32,-.25],['placer_bridge0',.57,0],['placer_bridge1',.57,0],
    ['placer_reels0',0,.48],['placer_reels1',0,.48],['placer_hmi',.12,.53]]) {
    const part=node(id), parent=new T.Group();
    part.parent.add(parent);parent.add(part);
    lifts.push({parent,dy,dz});
  }
  const workshop=node('Workshop');
  workshop.traverse(n=>{if(n.isMesh)n.castShadow=false;});
  const cover=node('placer_cover');
  return (view,frame,reverse)=>{
    const separated=view.kind==='split';
    for (const {parent,dy,dz} of lifts) parent.position.set(0,separated?dy:0,separated?dz:0);
    for(const {id,node} of rig.station) node.visible=!separated || id==='placer';
    if(separated) cover.visible=true;
    else if(frame.doorOpen) cover.visible=false;
    workshop.visible=!separated && !reverse;
    for(const name of ['LineDeck','AGV','FeederCart']) node(name).visible=!separated;
    if(separated) for(const n of root.children) if(n.userData.board!=null) n.visible=false;
  };
}

function shot(view,aspect) {
  const s=stations.find(s=>s.id===view.id);
  const fov=27, v=Math.tan(T.MathUtils.degToRad(fov/2));
  const close=view.kind==='macro', split=view.kind==='split', top=view.kind==='top';
  const aim=new T.Vector3(s?centers[s.id]:0,close?1.32:split?1.66:s?1.12:.79,close?.16:s?0:.23);
  const dir=new T.Vector3(...(top?[0,1,.001]:close?[-.28,.44,1]:split?[-.49,.34,1]:s?[-.37,.49,1]:[-.65,.56,1])).normalize();
  const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),dir).normalize();
  const up=new T.Vector3().crossVectors(dir,right);
  let distance=0;
  const fit=(x,y,z)=>{
    const p=new T.Vector3(x,y,z).sub(aim);
    distance=Math.max(distance,dir.dot(p)+Math.max(Math.abs(right.dot(p))/aspect, Math.abs(up.dot(p)))/v);
  };
  const half=close?.69:s?s.width*.53:length*.506;
  for(const x of [aim.x-half,aim.x+half]) for (const z of close?[-.2,.52]:[-.75,1]) {
    for(const y of close?[1,1.76]:[0,split?3.4:2.34]) fit(x,y,z);
  }
  if(!s)for(const x of [-7.3,7.3])fit(x,.08,2.85);
  return {aim,pos:aim.clone().addScaledVector(dir,distance*(s?1.095:1.06)),fov};
}

export async function mount(host,data,select,tick,reduced) {
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.91;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label','可旋转的 SMT 产线，点选工位，下方按钮可等效操作');
  host.append(canvas);
  const gltf=await new GLTFLoader().parseAsync(data,'');
  const root=gltf.scene;
  const scene=new T.Scene();
  scene.add(root);
  lighting(scene,renderer);
  const rig=bindLine(root,gltf.animations[0]);
  const display=section(root,rig);
  const camera=new T.PerspectiveCamera(27,1,.02,185);
  const orbit=new OrbitControls(camera,canvas);
  orbit.minDistance=.26;orbit.maxPolarAngle=Math.PI*.493;
  let viewKey='',animating=false,dirty=true,lastSample,prior=0,shadow=-Infinity,goal;
  const resize=()=>{
    const w=host.clientWidth,h=host.clientHeight;
    if(!w||!h)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(3000000/(w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.updateProjectionMatrix();
    viewKey='';dirty=true;
  };
  new ResizeObserver(resize).observe(host); resize();
  orbit.addEventListener('start',()=>{animating=false;});
  orbit.addEventListener('change',()=>{dirty=true;});
  const ray=new T.Raycaster(), pointer=new T.Vector2();
  canvas.addEventListener('pointerdown',e=>pointer.set(e.clientX,e.clientY));
  canvas.addEventListener('pointerup',e=>{
    if(e.button!==0 || Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>5)return;
    const r=canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
    for(const hit of ray.intersectObjects(rig.station.map(s=>s.node),true)) {
      let n=hit.object;
      while(n&&n.visible&&!n.userData.station)n=n.parent;
      if(n?.visible && n.userData.station){select(n.userData.station);break;}
    }
  });
  document.addEventListener('visibilitychange',()=>{prior=0;});
  renderer.setAnimationLoop(now=>{
    if(document.hidden)return;
    const delta=prior?Math.min(.25,(now-prior)/1000):0; prior=now;
    const {state,view,trace}=tick(delta,now);
    const id=trace?traceStation(state.run,trace,state.t):view.id;
    const key=[view.kind,id,view.rev].join('/');
    if(viewKey!==key) {
      goal=shot({...view,id},camera.aspect);
      orbit.maxDistance=Math.max(45,goal.pos.distanceTo(goal.aim)*1.4);
      animating=!!viewKey&&!reduced;
      if(!animating){camera.position.copy(goal.pos);orbit.target.copy(goal.aim);}
      viewKey=key;dirty=true;
    }
    if(animating){
      const factor=1-Math.exp(-delta*10);
      camera.position.lerp(goal.pos,factor);
      orbit.target.lerp(goal.aim,factor);
      if(camera.position.distanceToSquared(goal.pos)<.00001)animating=false;
    }
    orbit.update();
    const updated=!lastSample||lastSample.state!==state||lastSample.view!==view||lastSample.trace!==trace;
    if(!dirty&&!updated)return;
    const f=readback(state);
    if (state.mode!=='RUN') for (const s of stations) f.state[s.id]='stopped';
    rig.sample(state.run,f,view.cut,trace);
    display(view,f,camera.position.z<orbit.target.z);
    if(now-shadow>90||dirty||!state.playing){
      renderer.shadowMap.needsUpdate=true;shadow=now;
    }
    renderer.render(scene,camera);
    lastSample={state,view,trace};dirty=false;
  });
}
