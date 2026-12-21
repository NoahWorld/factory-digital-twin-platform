import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createSceneModelLoader, disposeModelResources } from "../scene/model-loader";
import { asset } from "./asset";
import { motionTime, type Motion } from "./motion";
import { rehearsal } from "./plantEndpoints";
import { agvTime, atTime, boards, centers, length, SHIFT, slots, stations, STOP_TIME, traceStation, type Trace, type Id, type Run, type Snapshot } from "./line";

export type Playback = {
  // When provided, only explicitly mapped station lamps light up.
  indicators?: { selected:Id; lamps:Partial<Snapshot["state"]> };
  live?: boolean;
  motion?: Motion;
  videoOnly?: boolean;
  run: Run;
  t: number;
  playing: boolean;
  rate: number;
  focus: Id | null;
  open: boolean;
  reset: number;
  spin: boolean;
  hidden: boolean;
  trace: (Trace & { priorRate: number; priorOpen: boolean }) | null;
};

function requireNode(root: T.Object3D, name: string) {
  const node = root.getObjectByName(name);
  if (!node) throw new Error("SMT 模型缺少节点 " + name);
  return node;
}

// Drive the embedded GLB keyframes with the station's process time. Samples are
// absolute so reverse seeks and paused inspection are independent of frame rate.
function bindLine(root: T.Object3D, clip: T.AnimationClip) {
  const mixer = new T.AnimationMixer(root);
  const station = stations.map(s => ({ ...s, node: requireNode(root, s.id) }));
  const actions = [...station.map(s => s.id), "utility" as const, "AGV" as const].map(id => {
    const tracks = clip.tracks.filter(track => {
      if (/^(PCB_|IC_)/.test(track.name)) return false;
      const target = requireNode(root, track.name.split(".")[0]);
      if (id==="AGV" || target.name==="AGV") return id==="AGV" && target.name==="AGV";
      return id === "utility" ? target.userData.utility : track.name.startsWith(id + "_") && !target.userData.utility;
    });
    const action = mixer.clipAction(new T.AnimationClip(id, clip.duration, tracks)).play();
    action.paused = true;
    return { id, action };
  });
  const pool = Array.from({ length: slots }, (_, index) => ({
    board: requireNode(root, "PCB_" + index), chips: requireNode(root, "IC_" + index),
  }));
  const cursor = new T.Mesh(new T.RingGeometry(.96, 1, 4, 1, Math.PI/4),
    new T.MeshBasicMaterial({ color:0x54f4ff, side:T.DoubleSide, depthTest:false, transparent:true, toneMapped:false }));
  cursor.scale.set(.36,.29,1);
  cursor.rotation.x=-Math.PI/2;
  cursor.renderOrder=5;
  root.add(cursor);
  const lamps = station.map(({ id }) => {
    const lights = requireNode(root,id + "_lights").children.map(node => {
      if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial))
        throw new Error(id + " 信号灯材质无效");
      const material = node.material.clone();
      node.material = material;
      return { material, color: material.color.clone() };
    });
    return { id, lights };
  });
  const covers: T.Object3D[] = [];
  root.traverse(node => {
    if (node.userData.cover) covers.push(node);
    if (node instanceof T.Mesh) {
      node.castShadow = !node.material.transparent && node.material.name !== "floor";
      node.receiveShadow = true;
      if (node.material.transparent) node.material.depthWrite = false;
      if (node.material.map && node.material.name === "atlas") node.material.map.anisotropy = 4;
    }
  });
  return {
    station,
    sample(run: Run, frame: Snapshot, open: boolean, trace: Trace|null, indicators?:Playback["indicators"]) {
      for (const {id, action} of actions) {
        if (id === "utility") action.time = frame.t % clip.duration;
        else if (id === "AGV") action.time = agvTime(run.start.loader,frame);
        else {
          const start = run.start[id][frame.first[id]];
          const stopped = id === "aoi" && start < STOP_TIME ? Math.max(0, Math.min(frame.t, run.stopEnd) - STOP_TIME) : 0;
          const age = frame.count[id] ? frame.t - start - stopped : 0;
          action.time = clip.duration * Math.min(1, age / run.cycles[id]);
        }
      }
      mixer.update(0);
      for (const {id, lights} of lamps) {
        const state=indicators ? indicators.lamps[id] : frame.state[id];
        const blue=indicators && state==="idle";
        const lit=state ? {active:"mint",idle:blue?"mint":null,blocked:"yellow",stopped:"red"}[state] : null;
        for (const {material,color} of lights) {
          const on=material.name===lit;
          if (blue && on) material.color.setHex(0x399fff);
          else material.color.copy(color).multiplyScalar(on ? 1 : .25);
          material.emissive.copy(blue && on ? material.color : color);
          material.emissiveIntensity=on ? 1.95 : 0;
        }
      }
      covers.forEach(cover => { cover.visible = !open; });
      pool.forEach(pair => { pair.board.visible = false; });
      cursor.visible=false;
      for (const {serial,x,y,mounted} of boards(run, frame)) {
        const {board,chips} = pool[serial % slots];
        board.visible = true;
        board.scale.setScalar(1);
        board.position.set(x,y,0);
        chips.scale.setScalar(mounted ? 1 : 0);
        if (trace?.serial===serial) {
          cursor.visible=true;
          cursor.position.set(x,y+.023,0);
        }
      }
    },
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(root); },
  };
}

function studio(scene: T.Scene, renderer: T.WebGLRenderer) {
  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, .035);
  room.dispose();
  pmrem.dispose();
  scene.environment = environment.texture;
  scene.environmentIntensity = .54;
  const fill = new T.HemisphereLight(0xd2eaff, 0x8092a2, .71);
  const rim = new T.DirectionalLight(0x8bbcff, 1.45);
  rim.position.set(4, 4, -6);
  const key = new T.DirectionalLight(0xfff7e8, 2.3);
  key.position.set(-5, 11, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7, near: .5, far: 30 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -.00015;
  key.shadow.normalBias = .008;
  key.shadow.radius = 2;
  scene.add(fill, rim, key);
  const grid = new T.GridHelper(128, 128, 0x6daed7, 0x6daed7);
  grid.material.transparent = true;
  grid.material.opacity = .074;
  grid.material.depthWrite = false;
  grid.position.y = -.405;
  scene.fog = new T.FogExp2(0x0b1828, .007);
  scene.add(grid);
  const contact = document.createElement("canvas");
  contact.width = 512; contact.height = 256;
  const ctx = contact.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.filter = "blur(14px)";
  ctx.fillRect(30, 31, 452, 194);
  const map = new T.CanvasTexture(contact);
  function shadow(w: number, d: number, x: number, y: number, z: number, opacity: number) {
    const mesh = new T.Mesh(new T.PlaneGeometry(w,d), new T.MeshBasicMaterial({ color: 0x010509,
      transparent: true, opacity, map, depthWrite: false, fog: false }));
    mesh.rotation.x = -Math.PI/2;
    mesh.position.set(x,y,z);
    scene.add(mesh);
  }
  shadow(length+4.6,8.2,0,-.397,.42,.56);
  for (const s of stations) shadow(s.width*1.35,2.15,centers[s.id],.012,0,.43);
  return () => { key.shadow.dispose(); environment.dispose(); };
}

export function mountLine(host: HTMLElement, pin: HTMLElement, player: Playback, reduced: boolean, callbacks: {
  ready: () => void;
  fail: (message: string) => void;
  progress: (time: number) => void;
  pick: (id: Id) => void;
  manual: () => void;
}) {
  const scene = new T.Scene();
  const renderer = new T.WebGLRenderer({ antialias:true, alpha:true, powerPreference:"high-performance" });
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-label", "SMT 产线三维视图，左键拖动旋转，右键拖动平移，滚轮缩放，选择下方工位查看特写");
  host.append(canvas);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .91;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = T.PCFShadowMap;
  const clearStudio = studio(scene,renderer);
  const camera = new T.PerspectiveCamera(24,1,.035,260);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !reduced;
  controls.enablePan = true;
  controls.mouseButtons.RIGHT = T.MOUSE.PAN;
  controls.screenSpacePanning = true;
  controls.minDistance = 1.45;
  controls.maxDistance = 50;
  controls.minPolarAngle = .08;
  controls.maxPolarAngle = Math.PI*.488;
  controls.autoRotateSpeed = .72;
  const target = new T.Vector3(), eye = new T.Vector3(), current = new T.Vector3();
  let moving=false, focus: Id|null = null, reset = 0;
  function frameView(immediate: boolean) {
    const station = stations.find(s => s.id === focus);
    const dir = station ? new T.Vector3(-.33,player.trace ? .79 : .425,1) : new T.Vector3(-.423,.523,1);
    dir.normalize();
    target.set(station ? centers[station.id] : 0,station ? 1.08 : .43,station ? .035 : .38);
    const right = new T.Vector3().crossVectors(camera.up, dir).normalize();
    const up = new T.Vector3().crossVectors(dir, right);
    const fov = Math.tan(T.MathUtils.degToRad(camera.fov/2));
    let distance=0;
    // Bound the plinth and machine envelopes separately. A single enclosing box
    // leaves large, empty upper corners when seen from a low angle.
    function fit(rx: number, rz: number, bottom: number, top: number, offsetZ: number) {
      for (const x of [-rx,rx]) for (const z of [-rz,rz]) for (const y of [bottom,top]) {
        const v = new T.Vector3(x,y-target.y,z+offsetZ-target.z);
        const half = Math.max(Math.abs(right.dot(v)) / camera.aspect, Math.abs(up.dot(v)));
        distance = Math.max(distance, dir.dot(v) + half / fov);
      }
    }
    if (station) fit(station.width*.51, .92, 0, 2.4, 0);
    else {
      fit((length+1.57)/2, 2.88, -.37, 0, .41);
      fit(length/2,.74,0,2.34,0);
    }
    eye.copy(target).addScaledVector(dir, distance * (station ? 1.06 : 1.035));
    controls.maxDistance = Math.max(50, distance*1.5);
    moving = !immediate && !reduced;
    if (!moving) {
      controls.target.copy(target);
      camera.position.copy(eye);
      controls.update();
    }
  }
  let width=0,height=0,dirty=true;
  function resize() {
    if (!host.clientWidth || !host.clientHeight) return;
    width=host.clientWidth; height=host.clientHeight;
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    const budget=Math.max(.75,Math.sqrt(1950000/(width*height)));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,width < 640 ? 1.35 : 1.7,budget));
    renderer.setSize(width,height,false);
    frameView(true);
    dirty=true;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  controls.addEventListener("start", () => { moving=false; callbacks.manual(); });
  controls.addEventListener("end", () => { controls.enableDamping = !reduced; });
  controls.addEventListener("change", () => { dirty=true; });
  let line: ReturnType<typeof bindLine> | undefined;
  const pointer = new T.Vector2(), down = new T.Vector2(), ray = new T.Raycaster();
  canvas.onpointerdown = event => {
    // Follow the mouse directly while panning, with no drift after release.
    if (event.button === 2) controls.enableDamping = false;
    down.set(event.clientX,event.clientY);
  };
  canvas.onpointerup = event => {
    if (!line || Math.hypot(event.clientX-down.x,event.clientY-down.y)>5 || event.button!==0) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX-rect.left)/width*2-1,1-(event.clientY-rect.top)/height*2);
    ray.setFromCamera(pointer,camera);
    const hits = ray.intersectObjects(line.station.map(s=>s.node),true);
    for (const hit of hits) {
      let node: T.Object3D | null=hit.object;
      while (node && node.visible && !node.userData.station) node=node.parent;
      if (node?.userData.station) { callbacks.pick(node.userData.station); break; }
    }
  };
  const abort = new AbortController();
  const loader = createSceneModelLoader("plant-demo", renderer, url => import.meta.env.BASE_URL+url);
  void loader.load(asset,abort.signal).then(gltf => {
    if (abort.signal.aborted) return disposeModelResources(gltf.scene);
    scene.add(gltf.scene);
    line = bindLine(gltf.scene, gltf.animations[0]);
  }).catch(error => {
    if (!abort.signal.aborted) {
      console.error("plant.demo.load", error);
      callbacks.fail("产线模型加载失败，请检查本地模型资源后重试。");
    }
  });
  let prior=0,sent=0,lastTime=-1,lastRun: Run|undefined,open=false,lastTrace: Trace|null=null;
  let lastIndicators:Playback["indicators"];
  let nextFrame=0,shadowAt=-Infinity,painted=false;
  function render(now: number) {
    if (!line || player.hidden || player.videoOnly || document.hidden || !width || !height) {
      prior=now;
      return;
    }
    // Leave GPU headroom for the video decoder on high refresh rate panels.
    if (player.live && now+.7<nextFrame) return;
    nextFrame=player.live ? (now-nextFrame>15 ? now : nextFrame)+1000/60 : 0;
    const dt = Math.min((now-prior)/1000,.25);
    prior=now;
    const run=player.run;
    if (player.playing && !player.live) {
      const end=player.trace?.end ?? SHIFT;
      player.t = Math.min(end, player.t + dt*player.rate);
      if (player.t >= end) player.playing=false;
      if (now-sent>110 || !player.playing) { sent=now; callbacks.progress(player.t); }
    }
    const time=player.live && player.motion ? motionTime(player.motion,now+performance.timeOrigin) : player.t;
    const selected=player.trace?traceStation(run,player.trace,time):player.focus;
    if (focus!==selected || reset!==player.reset) {
      focus=selected;
      reset=player.reset;
      frameView(false);
      dirty=true;
    }
    if (moving) {
      const f=1-Math.exp(-dt*7.5);
      camera.position.lerp(eye,f);
      controls.target.lerp(target,f);
      if (camera.position.distanceToSquared(eye)<.0001) moving=false;
    }
    controls.autoRotate=player.spin && !moving;
    controls.update(dt);
    if (lastIndicators!==player.indicators || lastRun!==run || open!==player.open || lastTime!==time || player.trace!==lastTrace) {
      if (!lastRun || open!==player.open || now-shadowAt>=80 || time<lastTime || !player.motion && !player.playing) {
        renderer.shadowMap.needsUpdate=true;
        shadowAt=now;
      }
      line.sample(run,atTime(run,time),player.open,player.trace,player.indicators);
      lastIndicators=player.indicators;
      lastTrace=player.trace;
      lastRun=run;
      lastTime=time;
      open=player.open;
      dirty=true;
    }
    if (!dirty) return;
    renderer.render(scene,camera);
    if (rehearsal && player.live) {
      canvas.dispatchEvent(new CustomEvent("smt-rendered", {bubbles:true,
        detail:{time,confirmed:player.t,submitted:performance.timeOrigin+performance.now()}}));
    }
    if (!painted) {
      painted=true;
      // Let the first GL shader compilation finish before opening the decoder.
      requestAnimationFrame(()=>{if (!abort.signal.aborted) callbacks.ready();});
    }
    const marker=player.indicators?.selected ?? (player.t >= STOP_TIME && player.t < run.stopEnd ? "aoi" : run.bottleneck);
    current.set(centers[marker],2.16,0).project(camera);
    const x=Math.round((current.x+1)*width/2), y=Math.round((1-current.y)*height/2);
    if (player.indicators) {
      // Leave room for the selected label when zoomed in or viewing both feeds.
      const margin=Math.min(width/2,116);
      const left=Math.min(width-margin,Math.max(margin,x));
      pin.style.transform="translate3d("+left+"px,"+Math.max(55,y)+"px,0)";
      pin.style.setProperty("--fh-offset",x-left+"px");
      pin.style.visibility=current.z>1 || current.y>1 || current.y< -1 || Math.abs(current.x)>1?"hidden":"visible";
    } else {
      pin.style.transform="translate3d("+x+"px,"+y+"px,0)";
      pin.style.visibility=current.z>1 || current.y>.8 || Math.abs(current.x)>.88 ? "hidden" : "visible";
    }
    dirty=false;
  }
  renderer.setAnimationLoop(render);
  return () => {
    renderer.setAnimationLoop(null);
    abort.abort();
    observer.disconnect();
    controls.dispose();
    line?.dispose();
    loader.dispose();
    clearStudio();
    disposeModelResources(scene);
    renderer.dispose();
    canvas.remove();
  };
}
