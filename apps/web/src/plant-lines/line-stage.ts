import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createModelLoader, disposeModelResources } from "../scene/model-loader";

type Station = { nodeName: string; label: string; deviceId: string };
export type SwitchRecord = { station: string; source: string; detail: boolean; ms: number; trigger: "模型" | "按钮"; at: number };
export type Manifest = { lineId: string; version: string; sha256: string; nodeCount: number; stations: Station[]; points: unknown[] };

export async function readProject(signal: AbortSignal) {
  const [meta, file] = await Promise.all(["project.json", "SMT-U2.glb"].map(async name => {
    const response = await fetch("/__line/" + name, { signal });
    if (!response.ok) throw Error(name + " 读取失败 HTTP " + response.status);
    return response;
  }));
  const manifest: Manifest = await meta.json();
  const bytes = await file.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (manifest.lineId !== "SMT-U2" || !Array.isArray(manifest.stations) || !Array.isArray(manifest.points) ||
      manifest.sha256 !== Array.from(digest, n => n.toString(16).padStart(2, "0")).join("")) {
    throw Error("模型与工程清单不一致");
  }
  const names = new Set(manifest.stations.map(station => station.nodeName));
  if (!names.has("transfer") || names.size !== manifest.stations.length ||
      manifest.stations.some(s => !s.label || !s.deviceId || !/^[a-z][a-z0-9_]*$/.test(s.nodeName))) {
    throw Error("工位清单不完整或节点名称冲突");
  }
  const key = "smt-u2.paths." + manifest.sha256;
  function validate(paths: unknown) {
    if (!paths || typeof paths !== "object" || manifest.stations.some(({ nodeName }) =>
      !names.has((paths as Record<string, string>)[nodeName]))) throw Error("跳转路径未指向有效工位");
    return paths as Record<string, string>;
  }
  const saved = localStorage.getItem(key);
  const paths = saved === null ? Object.fromEntries([...names].map(name => [name, name])) : validate(JSON.parse(saved));
  function savePaths(routes: Record<string, string>) {
    localStorage.setItem(key, JSON.stringify(validate(routes)));
    Object.assign(paths, routes);
  }
  return { manifest, bytes, paths, savePaths };
}

function workshop(env: T.Texture, model: T.Object3D) {
  const scene = new T.Scene();
  scene.background = new T.Color(0xf7f7f4);
  scene.environment = env;
  scene.environmentIntensity = .53;
  const key = new T.DirectionalLight(0xfffaf1, 2.25);
  key.position.set(-4, 9, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: .5, far: 24 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = .004;
  key.shadow.bias = -.00017;
  const back = new T.DirectionalLight(0xe8f1ff, 1.22);
  back.position.set(5, 3, -6);
  const grid = new T.GridHelper(60, 120, 0xaca99e, 0xc1bfb6);
  grid.material.transparent = true;
  grid.material.opacity = .3;
  grid.material.depthWrite = false;
  const floor = new T.Mesh(new T.PlaneGeometry(60, 60), new T.ShadowMaterial({ color: 0x393832, opacity: .22 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(model, grid, floor, key, back, new T.HemisphereLight(0xfffefc, 0x9c9c96, 1.12));
  return { scene, grid, key };
}

export async function mountStation(host: HTMLElement, signal: AbortSignal, onSwitch: (record: SwitchRecord) => void) {
  const { manifest, bytes, paths, savePaths } = await readProject(signal);
  signal.throwIfAborted();
  const renderer = new T.WebGLRenderer({ antialias: true });
  const decoders = createModelLoader(renderer);
  const { scene: root, animations } = await decoders.loader.parseAsync(bytes, "")
    .catch(error => { renderer.dispose(); throw error; }).finally(decoders.dispose);
  // Start at the same keyframe as the simulated camera. Telemetry drives the shuttle from here.
  if (animations[0]?.name === "U2_Assembly") {
    const mixer = new T.AnimationMixer(root);
    mixer.clipAction(animations[0]).play();
    mixer.setTime(0);
  }
  const machines = manifest.stations.map(s => ({ ...s, model: root.getObjectByName(s.nodeName) }));
  const transfer = root.getObjectByName("transfer");
  const shuttle = transfer?.getObjectByName("transfer_shuttle");
  const board = shuttle && root.children.find(node => /^PCB_/.test(node.name) && node.scale.x > .5 &&
    node.position.x > 3.3 && Math.abs(node.position.z - shuttle.position.z) < .01);
  if (signal.aborted || !transfer || !shuttle || !board || machines.some(m => !m.model)) {
    disposeModelResources(root);
    renderer.dispose();
    throw signal.reason ?? Error("模型缺少工位、托架或在板节点");
  }
  root.traverse(obj => { if (obj instanceof T.Mesh) obj.castShadow = obj.receiveShadow = true; });
  shuttle.attach(board);
  // All stations share geometry and materials with the overview. Only one detail is visible.
  const details = new T.Group();
  const views = new Map(machines.map(({ nodeName, model }) => {
    const copy = model!.clone();
    copy.position.set(0, 0, 0);
    copy.visible = false;
    details.add(copy);
    const box = new T.Box3().setFromObject(copy);
    const center = box.getCenter(new T.Vector3());
    const half = box.getSize(new T.Vector3()).multiplyScalar(.53);
    return [nodeName, { copy, center, bounds: half.toArray() }];
  }));
  const detailShuttle = details.getObjectByName(shuttle.name)!;
  const room = new RoomEnvironment();
  const generator = new T.PMREMGenerator(renderer);
  const environment = generator.fromScene(room, .04);
  room.dispose();
  generator.dispose();
  const line = workshop(environment.texture, root);
  const unit = workshop(environment.texture, details);
  let station = "transfer";
  let active = line;
  const camera = new T.OrthographicCamera(-5, 5, 5, -5, .02, 80);
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-label", "左键旋转，右键平移，滚轮缩放。点选工位进入设备场景。");
  host.append(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .744;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const orbit = new OrbitControls(camera, canvas);
  orbit.minZoom = .25;
  orbit.maxZoom = 25;
  orbit.maxPolarAngle = Math.PI * .493;
  const draw = () => renderer.render(active.scene, camera);
  let aspect = 1;
  function reset() {
    const detail = active === unit;
    const view = views.get(station)!;
    const conveyor = detail && station === "transfer";
    if (detail && !conveyor) orbit.target.copy(view.center);
    else orbit.target.set(detail ? 0 : .085, detail ? 1.075 : .924, 0);
    const dir = (conveyor ? new T.Vector3(1, 1.45, .28) : new T.Vector3(.51, .815, 1)).normalize();
    const right = new T.Vector3().crossVectors(camera.up, dir).normalize();
    const up = new T.Vector3().crossVectors(dir, right);
    const bounds = !detail ? [4.235, 1.23, 2.827] : conveyor ? [.64, 1.185, 2.67] : view.bounds;
    const span = (v: T.Vector3) => bounds.reduce((n, a, i) => n + a * Math.abs(v.getComponent(i)), 0) * 2;
    camera.position.copy(orbit.target).addScaledVector(dir, 17);
    camera.zoom = 9.4 / Math.max(span(right) / aspect, span(up));
    camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
    orbit.removeEventListener("change", draw);
    orbit.update();
    orbit.addEventListener("change", draw);
    draw();
  }
  function resize() {
    if (!host.clientHeight || !host.clientWidth) return;
    aspect = host.clientWidth / host.clientHeight;
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    camera.right = 5 * aspect;
    camera.left = -camera.right;
    reset();
  }
  let pending = 0;
  function switchView(source?: string, start = performance.now(), target = "transfer") {
    if (pending) return;
    if (active === line) {
      station = source ? paths[source] : target;
      for (const [key, view] of views) view.copy.visible = key === station;
    }
    active = active === line ? unit : line;
    reset();
    // Include a paint opportunity after submitting the new scene, even on a warm cache.
    pending = requestAnimationFrame(() => {
      pending = requestAnimationFrame(() => {
        pending = 0;
        onSwitch({ station, source: source ?? (active === unit ? "line" : station), detail: active === unit,
          ms: Math.ceil(performance.now() - start), trigger: source ? "模型" : "按钮", at: Date.now() });
      });
    });
  }
  const down = new T.Vector2();
  canvas.onpointerdown = e => { down.set(e.clientX, e.clientY); };
  canvas.onclick = e => {
    const start = performance.now();
    if (active !== line || down.distanceTo(new T.Vector2(e.clientX, e.clientY)) > 4) return;
    const bounds = canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((e.clientX - bounds.left) / bounds.width * 2 - 1,
      1 - (e.clientY - bounds.top) / bounds.height * 2), camera);
    const hit = ray.intersectObject(root)[0]?.object;
    const source = hit && machines.find(m => m.model!.getObjectById(hit.id));
    if (source) switchView(source.nodeName, start);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  signal.addEventListener("abort", () => {
    observer.disconnect();
    cancelAnimationFrame(pending);
    orbit.dispose();
    for (const view of [line, unit]) view.key.shadow.dispose();
    // The station clone shares GLB resources with the full line.
    unit.scene.remove(details);
    disposeModelResources(line.scene);
    disposeModelResources(unit.scene);
    environment.dispose();
    renderer.dispose();
    canvas.remove();
  }, { once: true });
  return {
    manifest, paths, savePaths, reset, switchView,
    openStation(name: string) {
      if (active === line && views.has(name)) switchView(undefined, performance.now(), name);
    },
    lock(locked: boolean) { orbit.enabled = !locked; },
    grid(show: boolean) { line.grid.visible = unit.grid.visible = show; draw(); },
    move(position: number) {
      if (shuttle.position.z === 1.68 - position) return;
      shuttle.position.z = detailShuttle.position.z = 1.68 - position;
      renderer.shadowMap.needsUpdate = true;
      draw();
    },
  };
}
