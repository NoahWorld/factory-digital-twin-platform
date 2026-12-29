import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { acceleratedRaycast } from "three-mesh-bvh";
import { apiUrl } from "../api";
import { createSceneModelLoader, disposeModelResources } from "../scene/model-loader";
import { batchStaticParts } from "./static-parts";
import { groundLayout } from "./ground";
import { toWorld, type Device, type Frame } from "./model";
import { addWorkpieces } from "./replay-mesh";
import type { ReplayPose } from "./replay-scene";
import type { SceneReadings } from "./dynamic-scene";
import { addDynamicGraphics } from "./dynamic-mesh";

export type PreviewTheme = {
  surfaceColor: string;
  textColor: string;
  accentColor: string;
  borderColor: string;
};

export type PreviewControls = {
  setTheme?: (theme?: PreviewTheme) => void;
  playback: (pose?: ReplayPose, readings?: SceneReadings) => void;
  reset: () => void;
  ground?: (visible: boolean) => void;
  select: (item?: Device, zoom?: boolean) => void;
  dispose: () => void;
};

export type PreviewProps = {
  frame: Frame;
  projectId: string;
  path: string;
  selected?: Device;
  onSelect: (item: Device) => void;
};

// Scale light frusta and grid spacing with the imported geometry, never with a
// particular Plant project. A single baked shadow pass suffices for static GLBs.
function studio(scene: T.Scene, renderer: T.WebGLRenderer, bounds: T.Box3, span: number,
  layout: ReturnType<typeof groundLayout>) {
  const center = bounds.getCenter(new T.Vector3());
  const room = new RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  const env = pmrem.fromScene(room, .035);
  room.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = .54;
  const rim = new T.DirectionalLight(0x8bbcff, 1.45);
  rim.position.set(4, 4, -6);
  const sun = new T.DirectionalLight(0xfff7e8, 2.3);
  sun.position.copy(center).addScaledVector(new T.Vector3(-5, 11, 6).normalize(), span * 1.5);
  sun.target.position.copy(center);
  const reach = span * .53;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach,
    near: span * .5, far: span * 2.5 });
  sun.shadow.camera.updateProjectionMatrix();
  const size = Math.min(renderer.capabilities.maxTextureSize, 2048);
  sun.shadow.mapSize.set(size, size);
  sun.shadow.bias = -.00015;
  sun.shadow.normalBias = span * .0004;
  sun.shadow.radius = 2;
  sun.castShadow = true;
  scene.add(sun, sun.target, rim, new T.HemisphereLight(0xd2eaff, 0x8092a2, .71));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const step = 2 ** Math.round(Math.log2(span / 24));
  const width = step * 240;
  const grid = new T.GridHelper(width, 240);
  grid.material.vertexColors = false;
  grid.material.color.set(0x6daed7);
  // Keep the auxiliary grid below all source geometry, including unbound floor slabs.
  const floor = bounds.min.y - span * .0004;
  grid.position.set(Math.round(center.x / step) * step, floor, Math.round(center.z / step) * step);
  Object.assign(grid.material, { transparent: true, opacity: .095, depthWrite: false, toneMapped: false });
  // This is a viewer layer, never a descendant of the imported scene. Render
  // it before the model without writing depth so it cannot cut through any
  // actual floor, foundation, basement, or other mesh below the local origin.
  const base = new T.MeshBasicMaterial({ color: layout.color, toneMapped: false, depthWrite: false });
  const plate = new T.Mesh(new T.PlaneGeometry(layout.width, layout.depth), base);
  const level = bounds.min.y <= 0 && bounds.max.y >= 0 ? 0 : bounds.min.y;
  const baseY = level - span * .00002;
  plate.rotation.x = -Math.PI / 2;
  plate.position.set(layout.x, baseY, layout.z);
  plate.renderOrder = -100;
  const footprint = new T.Vector4(layout.x, layout.z, layout.width / 2, layout.depth / 2);
  // Draw the inner grid in world units, fading out subpixel lines rather
  // than allocating one line per interval for a large workshop.
  if (layout.lines) {
    base.onBeforeCompile = shader => {
      shader.uniforms.cell = { value: layout.spacing };
      shader.vertexShader = "varying vec2 plateXZ;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nplateXZ = (modelMatrix * vec4(position, 1.0)).xz;",
      );
      shader.fragmentShader = "varying vec2 plateXZ; uniform float cell;\n" + shader.fragmentShader.replace(
        "#include <color_fragment>", `#include <color_fragment>
        vec2 unitPos = plateXZ / cell;
        vec2 px = max(fwidth(unitPos), vec2(0.0001));
        vec2 d = abs(fract(unitPos + 0.5) - 0.5) / px;
        vec2 lines = (1.0 - smoothstep(vec2(0.0), vec2(1.0), d)) * (1.0 - smoothstep(vec2(0.2), vec2(0.6), px));
        diffuseColor.rgb *= 1.0 - 0.18 * max(lines.x, lines.y);`,
      );
    };
  }
  // The blue backdrop grid belongs outside the plate, even when Plant
  // itself has grid lines turned off.
  const plateEnabled = { value: layout.enabled };
  grid.material.onBeforeCompile = shader => {
    shader.uniforms.gridReach = { value: width * .46 };
    shader.uniforms.plateEnabled = plateEnabled;
    shader.uniforms.footprint = { value: footprint };
    shader.vertexShader = "varying vec2 gridXZ;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\ngridXZ = (modelMatrix * vec4(position, 1.0)).xz;",
    );
    shader.fragmentShader = "uniform float gridReach; uniform bool plateEnabled; uniform vec4 footprint; varying vec2 gridXZ;\n" + shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      "if (plateEnabled && all(lessThanEqual(abs(gridXZ - footprint.xy), footprint.zw))) discard;\ndiffuseColor.a *= 1.0 - smoothstep(0.0, gridReach, gl_FragCoord.z / gl_FragCoord.w);\n#include <opaque_fragment>",
    );
  };
  const shadow = new T.Mesh(new T.PlaneGeometry(width, width), new T.ShadowMaterial({ opacity: .42, depthWrite: false }));
  shadow.position.set(center.x, floor, center.z);
  shadow.rotation.x = -Math.PI / 2;
  shadow.receiveShadow = true;
  scene.add(grid, shadow, plate);
  function showGround(visible: boolean) {
    plate.visible = visible;
    plateEnabled.value = visible;
    grid.position.y = visible ? baseY : floor;
    shadow.position.y = visible ? baseY : floor;
  }
  showGround(layout.enabled);
  return {
    showGround,
    setGridColor(theme?: PreviewTheme) { grid.material.color.set(theme?.accentColor ?? 0x6daed7); },
    dispose() {
      sun.shadow.dispose();
      env.dispose();
      scene.environment = null;
    },
  };
}

export function mountPreview(host: HTMLDivElement, pin: HTMLDivElement,
  { projectId, path, frame, onSelect }: PreviewProps, ready: (ground: ReturnType<typeof groundLayout>) => void,
  fail: (error: unknown) => void, note: (text: string) => void): PreviewControls {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-label", "产线模型，滚轮缩放，点击设备查看参数");
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .91;
  host.append(canvas);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1);
  const orbit = new OrbitControls(camera, canvas);
  orbit.maxPolarAngle = Math.PI * .495;
  const bounds = new T.Box3();
  const selection = new T.Box3();
  const outline = new T.Box3Helper(selection, 0x49e6ff);
  Object.assign(outline.material, { depthTest: false, transparent: true, toneMapped: false });
  outline.renderOrder = 2;
  outline.visible = false;
  scene.add(outline);
  const controller = new AbortController();
  const loader = createSceneModelLoader(projectId, renderer, () => apiUrl(path), "include");
  const byId = new Map(frame.objects.map(o => [o.id, o]));
  const boxes = new Map<string, T.Box3>();
  const nodes = new Map<string, T.Object3D[]>();
  let batches: ReturnType<typeof batchStaticParts>;
  let graphics: ReturnType<typeof addDynamicGraphics> | undefined;
  let readings: SceneReadings | undefined;
  let selected: Device | undefined;
  let model: T.Object3D | undefined;
  let carriers: ReturnType<typeof addWorkpieces> | undefined;
  let lighting: ReturnType<typeof studio> | undefined;
  let span = 1;
  let raf = 0;
  let anchor: T.Vector3 | undefined;
  let framing: T.Box3 | undefined;
  const point = new T.Vector3();
  const heading = new T.Vector3();
  let width = 0, height = 0;

  function deviceOf(mesh: T.Object3D) {
    for (let node: T.Object3D | null = mesh; node; node = node.parent) {
      if (node.userData.deviceId != null) return byId.get(String(node.userData.deviceId));
    }
  }

  function draw() {
    if (!raf) raf = requestAnimationFrame(paint);
  }

  function paint() {
    raf = 0;
    if (controller.signal.aborted || !model || !width || !height) return;
    // Plant often places lettering only millimetres above its backing.
    // Keep depth precision at the orbit target, including when zooming
    // from an entire factory into a single machine.
    camera.near = orbit.getDistance() * .01;
    camera.updateProjectionMatrix();
    graphics?.faceCamera(readings);
    try { renderer.render(scene, camera); } catch (error) { fail(error); return; }
    // Optional local benchmark. Rendering is on demand, so browser rAF alone
    // cannot tell whether a loaded scene actually submitted any draws.
    if (document.documentElement.hasAttribute("data-plant-measure")) {
      const { calls, triangles } = renderer.info.render;
      canvas.dispatchEvent(new CustomEvent("plant:draw", { bubbles:true,
        detail:{ projectId, frameId:frame.id, mode:"3d", calls, triangles } }));
    }
    pin.hidden = !anchor;
    if (anchor) {
      point.copy(anchor).project(camera);
      const x = (point.x + 1) * width / 2;
      const y = (1 - point.y) * height / 2;
      pin.hidden = Math.abs(point.z) > 1 || x < 0 || x > width || y < 0 || y > height;
      pin.style.transform = "translate(" + x + "px," + y + "px)";
      pin.dataset.below = String(y < 80);
      const margin = Math.min(116, width * .36);
      pin.dataset.edge = x < margin ? "left" : x > width - margin ? "right" : "";
    }
  }

  function frameBox(box: T.Box3) {
    if (!width || !height || box.isEmpty()) return;
    framing = box;
    const center = box.getCenter(new T.Vector3());
    const extent = box.getSize(new T.Vector3());
    camera.position.copy(center).add(heading);
    camera.lookAt(center);
    const projection = camera.quaternion.clone().invert();
    const slope = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    let distance = span * .13;
    // Fit all eight corners in the actual canvas, including tall equipment.
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const corner = new T.Vector3(x, y, z).multiply(extent).multiplyScalar(.5).applyQuaternion(projection);
      distance = Math.max(distance, corner.z + Math.max(Math.abs(corner.y), Math.abs(corner.x) / camera.aspect) / slope);
    }
    orbit.target.copy(center);
    orbit.maxDistance = Math.max(span * 6, distance * 3);
    camera.far = orbit.maxDistance * 3;
    camera.position.copy(center).addScaledVector(heading, distance * 1.14);
    orbit.update();
    draw();
  }

  function resize() {
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    // Supersample thin geometry even on 1x displays. Bound both total
    // pixels and the longest edge of the multisampled drawing buffer.
    const ratio = Math.min(2, Math.sqrt(5_000_000 / (width * height)),
      renderer.capabilities.maxTextureSize / Math.max(width, height));
    renderer.setDrawingBufferSize(width, height, ratio);
    if (framing) frameBox(framing);
    else draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  const manual = () => { framing = undefined; };
  orbit.addEventListener("change", draw);
  orbit.addEventListener("start", manual);

  const ray = new T.Raycaster();
  ray.firstHitOnly = true;
  const start = new T.Vector2();
  canvas.onpointerdown = event => { start.set(event.clientX, event.clientY); };
  canvas.onpointerup = event => {
    if (!model || event.button !== 0 || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height), camera);
    // Skip only invisible surfaces during picking. Never hide a mesh or its children.
    const hit = ray.intersectObject(model).find(({ object, face }) => {
      if (!object.visible) return false;
      if (!(object instanceof T.Mesh)) return true;
      const material = Array.isArray(object.material) ? object.material[face?.materialIndex ?? 0] : object.material;
      return material?.visible && (!material.transparent || material.opacity > 0);
    });
    if (!hit) return;
    const item = deviceOf(hit.object);
    if (item) { note(""); onSelect(item); }
    else note("此构件没有关联的 Plant 对象");
  };
  const contextLost = () => { if (!controller.signal.aborted) fail(new Error("WebGL context lost")); };
  canvas.addEventListener("webglcontextlost", contextLost);

  void loader.load(frame.id, controller.signal).then(gltf => {
    if (controller.signal.aborted) { disposeModelResources(gltf.scene); return; }
    model = gltf.scene;
    scene.add(model);
    bounds.setFromObject(model);
    if (bounds.isEmpty() || !Number.isFinite(bounds.min.length() + bounds.max.length())) throw new Error("Invalid GLB bounds");
    const size = bounds.getSize(new T.Vector3());
    span = Math.max(.01, size.length());
    const elevation = .52 + Math.min(size.x, size.z) / span * .64;
    heading.set(-.31, elevation, 1);
    if (size.z > size.x) heading.set(-1, elevation, -.31);
    heading.normalize();
    orbit.minDistance = span * .008;
    const finished = new Set<T.Material>();
    model.traverse(node => {
      if (!(node instanceof T.Mesh)) return;
      if (node.geometry.boundsTree && !(node instanceof T.SkinnedMesh) && !(node instanceof T.InstancedMesh)) node.raycast = acceleratedRaycast;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      node.castShadow = materials.some(m => !m.transparent);
      node.receiveShadow = true;
      for (const m of materials) {
        if (finished.has(m)) continue;
        finished.add(m);
        if (!(m instanceof T.MeshStandardMaterial)) continue;
        if (m.map) m.map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      }
      const device = deviceOf(node);
      if (!device) return;
      const parts = nodes.get(device.id) ?? [];
      parts.push(node);
      nodes.set(device.id, parts);
      const box = boxes.get(device.id) ?? new T.Box3();
      box.expandByObject(node);
      boxes.set(device.id, box);
    });
    const layout = groundLayout(model.userData.plantGround, bounds.min, bounds.max);
    if (!gltf.animations.length) batches = batchStaticParts(scene, model, ray);
    lighting = studio(scene, renderer, bounds, span, layout);
    framing = bounds;
    resize();
    ready(layout);
  }).catch(reason => { if (!controller.signal.aborted) fail(reason); });

  function locate() {
    anchor = undefined;
    outline.visible = false;
    if (!selected) return;
    const value = readings?.get(selected.id);
    if (value?.visible === false) return;
    const box = boxes.get(selected.id);
    const position = value?.position ?? selected.position;
    if (box && !box.isEmpty()) {
      selection.copy(box);
      outline.visible = true;
      anchor = selection.getCenter(new T.Vector3());
      anchor.y = selection.max.y;
    } else if (position) anchor = new T.Vector3(...toWorld(position));
  }

  return {
    playback(pose, next) {
      if (!model || (!pose && !carriers && !next && !graphics)) return;
      if (readings !== next) {
        readings = next;
        graphics ??= addDynamicGraphics(scene, camera, frame, nodes, boxes, span);
        if (graphics.update(readings)) {
          batches?.sync();
          renderer.shadowMap.needsUpdate = true;
        }
        locate();
      }
      if (pose || carriers) {
        carriers ??= addWorkpieces(scene, frame, boxes, span);
        carriers.update(pose, readings);
      }
      // Playback is already frame-paced. Fold pending camera work into this draw.
      if (raf) cancelAnimationFrame(raf);
      paint();
    },
    reset: () => frameBox(bounds),
    setTheme(theme) { lighting?.setGridColor(theme); draw(); },
    ground(visible) { lighting?.showGround(visible); draw(); },
    select(item, zoom = false) {
      note("");
      selected = item;
      locate();
      if (!item || !model) { draw(); return; }
      const box = boxes.get(item.id);
      if (!anchor) {
        if (readings?.get(item.id)?.visible !== false) note("对象未提供定位信息");
        draw();
        return;
      }
      if (!box) note("按 Plant 坐标定位 · 无独立网格");
      camera.updateMatrixWorld();
      point.copy(anchor).project(camera);
      if (zoom || Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) > 1) {
        frameBox(box && !box.isEmpty() ? box : new T.Box3(anchor.clone(), anchor.clone()).expandByScalar(span * .06));
      }
      draw();
    },
    dispose() {
      controller.abort();
      cancelAnimationFrame(raf);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", contextLost);
      orbit.removeEventListener("change", draw);
      orbit.removeEventListener("start", manual);
      orbit.dispose();
      graphics?.dispose();
      batches?.dispose();
      carriers?.dispose();
      lighting?.dispose();
      disposeModelResources(scene);
      loader.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
