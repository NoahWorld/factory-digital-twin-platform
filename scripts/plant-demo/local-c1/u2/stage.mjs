import {labels} from "./annotation.mjs";
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {bindLine} from './rig.mjs';
import {stations,traceStation} from './line.mjs';
import {readback} from '../simulation.mjs';

function workshop(scene,renderer,rig){
  const generator=new T.PMREMGenerator(renderer), room=new RoomEnvironment();
  scene.environment=generator.fromScene(room,.04).texture;
  room.dispose();generator.dispose();
  scene.environmentIntensity=.53;
  scene.background=new T.Color(0xf7f7f4);
  const key=new T.DirectionalLight(0xfffaf1,2.25);
  key.position.set(-4,9,4);
  key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:.5,far:24});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias=.004;key.shadow.bias=-.00017;key.shadow.radius=2;
  const back=new T.DirectionalLight(0xe8f1ff,1.22);
  back.position.set(5,3,-6);
  scene.add(key,back,new T.HemisphereLight(0xfffefc,0x9c9c96,1.12));
  const grid=new T.GridHelper(60,120,0xaca99e,0xc1bfb6);
  grid.material.transparent=true;grid.material.opacity=.27;grid.material.depthWrite=false;scene.add(grid);
  const floor=new T.Mesh(new T.PlaneGeometry(60,60),new T.ShadowMaterial({color:0x393832,opacity:.177}));
  floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
  const stamp=document.createElement('canvas');
  stamp.width=320;stamp.height=192;
  const ctx=stamp.getContext('2d');
  ctx.filter='blur(11px)';ctx.fillStyle='#fff';ctx.fillRect(25,26,270,140);
  const mat=new T.MeshBasicMaterial({color:0x302f2b,map:new T.CanvasTexture(stamp),transparent:true,opacity:.52,depthWrite:false,toneMapped:false});
  for(const s of rig.station){
    const shade=new T.Mesh(new T.PlaneGeometry(s.width*1.16,s.id==='transfer'?6.86:s.id==='placer'?2.06:1.71),mat);
    shade.rotation.x=-Math.PI/2;shade.position.y=.005;s.node.add(shade);
  }
}

function shot(view,aspect){
  const s=stations.find(s=>s.id===view.id);
  const close=view.kind==='macro',split=view.kind==='split',plan=view.kind==='top',slide=s?.id==='transfer';
  const face=s?.centerZ<0?-1:1;
  const aim=new T.Vector3(s?.centerX??.085,close?1.332:split?2.075:s?1.075:.924,(s?.centerZ??0)+(close?.155:split?.29:0));
  const dir=new T.Vector3(...(plan?[0,1,.001]:close?[-.37,.295,1]:split?[.56,.405,1]:slide?[1,1.45,.28]:
    s?[.36*face,.57,face]:[.51,.815,1])).normalize();
  const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),dir).normalize();
  const up=new T.Vector3().crossVectors(dir,right);
  const extents=close?[.69,.418,.37]:split?[1.602,2.11,1.384]:slide?[.64,1.185,2.67]:s?[s.width*.54,1.191,.918]:[4.235,1.23,2.827];
  const span=v=>extents.reduce((n,a,i)=>n+a*Math.abs(v.getComponent(i)),0)*2;
  const height=Math.max(span(right)/aspect,span(up))*(close?1:split?1.12:s?1.18:1.092);
  return {aim,pos:aim.clone().addScaledVector(dir,17),zoom:10/height};
}
export async function mount(host,data,select,tick,reduced) {
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.744;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label','可旋转的 SMT 产线，点选工位，下方按钮可等效操作');
  host.append(canvas);
  const gltf=await new GLTFLoader().parseAsync(data,'');
  const root=gltf.scene;
  const scene=new T.Scene();
  scene.add(root);
  const rig=bindLine(root,gltf.animations[0]);
  workshop(scene,renderer,rig);
  const camera=new T.OrthographicCamera(-5,5,5,-5,.02,80);
  const orbit=new OrbitControls(camera,canvas);
  const annotate=labels(host,root,camera);
  orbit.minZoom=.25;orbit.maxZoom=30;orbit.maxPolarAngle=Math.PI*.493;
  let viewKey='',animating=false,dirty=true,lastSample,prior=0,shadow=-Infinity,goal;
  const resize=()=>{
    const w=host.clientWidth,h=host.clientHeight;
    if(!w||!h)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(3000000/(w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.left=-5*w/h;camera.right=5*w/h;camera.updateProjectionMatrix();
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
      animating=!!viewKey&&!reduced;
      if(!animating){camera.zoom=goal.zoom;camera.updateProjectionMatrix();camera.position.copy(goal.pos);orbit.target.copy(goal.aim);}
      viewKey=key;dirty=true;
    }
    if(animating){
      const factor=1-Math.exp(-delta*10);
      camera.zoom+=(goal.zoom-camera.zoom)*factor;camera.updateProjectionMatrix();
      camera.position.lerp(goal.pos,factor);
      orbit.target.lerp(goal.aim,factor);
      if(camera.position.distanceToSquared(goal.pos)<.00001)animating=false;
    }
    orbit.update();
    const updated=!lastSample||lastSample.state!==state||lastSample.view!==view||lastSample.trace!==trace;
    if(!dirty&&!updated)return;
    const f=readback(state);
    if (state.mode!=='RUN') for (const s of stations) f.state[s.id]='stopped';
    rig.sample(state.run,f,view,trace);
    if(now-shadow>90||dirty||!state.playing){
      renderer.shadowMap.needsUpdate=true;shadow=now;
    }
    renderer.render(scene,camera);
    annotate(view);
    lastSample={state,view,trace};dirty=false;
  });
}
