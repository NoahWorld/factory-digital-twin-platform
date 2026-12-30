import { createPlantAppearance } from "./appearance";
import { viewLimits, type PlantModelView } from "../../../../shared/plant-playback";
import { createContactPass } from "./contact-pass";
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
import { createPlantPanels } from "./plant-panels";
import type { PlantCoverage } from "./coverage";

export type PreviewTheme = {
  surfaceColor: string;
  textColor: string;
  accentColor: string;
  borderColor: string;
};

export type PreviewControls = {
  setModelView: (view?: PlantModelView) => void;
  transparent?: (enabled:boolean)=>void;
  setTheme?: (theme?: PreviewTheme) => void;
  playback: (pose?: ReplayPose, readings?: SceneReadings) => void;
  reset: () => void;
  enhance?: (enabled:boolean)=>void;
  ground?: (visible: boolean) => void;
  select: (item?: Device, zoom?: boolean) => void;
  dispose: () => void;
};

export type PreviewProps = {
  frame: Frame;
  panelCamera?: boolean;
  onViewChange?: (view: PlantModelView) => void;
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
    backdrop(visible:boolean) {
      grid.visible = shadow.visible = visible;
      plate.visible = visible && plateEnabled.value;
    },
    enhance(enabled:boolean) {
      scene.environmentIntensity = enabled ? .72 : .54;
      sun.intensity = enabled ? 2.45 : 2.3;
      rim.intensity = enabled ? 1.95 : 1.45;
      shadow.material.opacity = enabled ? .55 : .42;
    },
    setGridColor(theme?: PreviewTheme) { grid.material.color.set(theme?.accentColor ?? 0x6daed7); },
    dispose() {
      sun.shadow.dispose();
      env.dispose();
      scene.environment = null;
    },
  };
}

function sameView(a?: PlantModelView, b?: PlantModelView) {
  return (a?.zoom ?? 100) === (b?.zoom ?? 100)
    && (a?.offsetX ?? 0) === (b?.offsetX ?? 0) && (a?.offsetY ?? 0) === (b?.offsetY ?? 0)
    && a?.azimuth === b?.azimuth && a?.elevation === b?.elevation;
}

export function mountPreview(host: HTMLDivElement, pin: HTMLDivElement,
  { projectId, path, frame, onSelect, panelCamera, onViewChange }: PreviewProps,
  ready: (ground: ReturnType<typeof groundLayout>, coverage?: PlantCoverage) => void,
  fail: (error: unknown) => void, note: (text: string) => void): PreviewControls {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-label", onViewChange
    ? "产线模型，左键移动组件，Alt + 左键旋转，右键平移，滚轮缩放"
    : "产线模型，滚轮缩放，点击设备查看参数");
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .91;
  host.append(canvas);
  const scene = new T.Scene();
  const panels = createPlantPanels();
  const camera = new T.PerspectiveCamera(30, 1);
  const orbit = new OrbitControls(camera, canvas);
  // Dashboard panning should track the pointer and stop when it stops.
  orbit.enableDamping = false;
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
  let enhanced=false, batchable=false;
  let appearance:ReturnType<typeof createPlantAppearance> | undefined;
  let contacts:ReturnType<typeof createContactPass>;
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
  const autoHeading = new T.Vector3();
  const heading = new T.Vector3();
  let modelView: PlantModelView | undefined;
  let fitDistance = 0;
  const orbitCenter = new T.Vector3();
  const pan = new T.Vector3();
  const inverseRotation = new T.Quaternion();
  let savedView: PlantModelView | undefined;
  let viewDirty = false;
  // React may commit a previous pointer frame after the next camera update.
  // Never feed a rounded snapshot back into a still-moving orbit.
  const pendingViews = new WeakSet<PlantModelView>();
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
    try { if (contacts) contacts.render(scene,camera); else renderer.render(scene, camera); } catch (error) { fail(error); return; }
    publishView();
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

  // Shift the projection, not the GLB. Dynamic equipment, workpieces and
  // picking retain the same world coordinates and the same orbit center.
  function applyProjection() {
    const { offsetX = 0, offsetY = 0, zoom = 100 } = modelView ?? {};
    camera.zoom = zoom / 100;
    if (panelCamera) orbit.panSpeed = orbit.rotateSpeed / camera.zoom;
    if (offsetX || offsetY) {
      camera.setViewOffset(width, height, -width * offsetX / 100, -height * offsetY / 100, width, height);
    } else if (camera.view?.enabled) camera.clearViewOffset();
  }

  // Convert OrbitControls' pan and dolly into the canvas's screen percentages.
  // Retain sub-pixel motion in the renderer. Only the saved fields are rounded.
  function captureView() {
    const distance = orbit.getDistance();
    const spanY = 2 * distance * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
    pan.subVectors(orbit.target, orbitCenter).applyQuaternion(inverseRotation.copy(camera.quaternion).invert());
    const offsetX = T.MathUtils.clamp((modelView?.offsetX ?? 0) - 100 * pan.x / (spanY * camera.aspect), ...viewLimits.offsetX);
    const offsetY = T.MathUtils.clamp((modelView?.offsetY ?? 0) + 100 * pan.y / spanY, ...viewLimits.offsetY);
    const zoom = T.MathUtils.clamp(camera.zoom * 100 * fitDistance / distance, ...viewLimits.zoom);
    heading.subVectors(camera.position, orbit.target).normalize();
    orbit.target.copy(orbitCenter);
    camera.position.copy(orbitCenter).addScaledVector(heading, fitDistance);
    modelView = { ...modelView, offsetX, offsetY, zoom };
    applyProjection();
    viewDirty = true;
  }

  // Keep document updates out of the pointer-move path, flushing the last
  // snapshot on release even if the browser hasn't drawn that frame yet.
  function publishView() {
    if (!viewDirty || !onViewChange) return;
    viewDirty = false;
    const { offsetX = 0, offsetY = 0, zoom = 100 } = modelView ?? {};
    const next: PlantModelView = {};
    if (Math.round(offsetX)) next.offsetX = Math.round(offsetX);
    if (Math.round(offsetY)) next.offsetY = Math.round(offsetY);
    if (Math.round(zoom) !== 100) next.zoom = Math.round(zoom);
    const yaw = Math.round(T.MathUtils.radToDeg(orbit.getAzimuthalAngle()));
    const pitch = Math.round(90 - T.MathUtils.radToDeg(orbit.getPolarAngle()));
    if (savedView?.azimuth !== undefined || yaw !== Math.round(T.MathUtils.radToDeg(Math.atan2(autoHeading.x, autoHeading.z)))) {
      next.azimuth = yaw;
    }
    if (savedView?.elevation !== undefined || pitch !== Math.round(T.MathUtils.radToDeg(Math.asin(autoHeading.y)))) {
      next.elevation = pitch;
    }
    if (!sameView(next, savedView)) {
      savedView = next;
      pendingViews.add(next);
      onViewChange(next);
    }
  }

  function applyHeading() {
    heading.copy(autoHeading);
    if (modelView?.azimuth === undefined && modelView?.elevation === undefined) return;
    const direction = new T.Spherical().setFromVector3(autoHeading);
    if (modelView.azimuth !== undefined) direction.theta = T.MathUtils.degToRad(modelView.azimuth);
    if (modelView.elevation !== undefined) direction.phi = T.MathUtils.degToRad(90 - modelView.elevation);
    heading.setFromSpherical(direction.makeSafe());
  }

  function frameBox(box: T.Box3) {
    if (!width || !height || box.isEmpty()) return;
    framing = box;
    const center = box.getCenter(new T.Vector3());
    const extent = box.getSize(new T.Vector3());
    // Use one reference distance at all angles, as in the normal 3D viewer.
    camera.position.copy(center).add(panelCamera && box === bounds ? autoHeading : heading);
    camera.lookAt(center);
    const projection = camera.quaternion.clone().invert();
    const slope = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    let distance = span * .13;
    // Fit all eight corners in the actual canvas, including tall equipment.
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const corner = new T.Vector3(x, y, z).multiply(extent).multiplyScalar(.5).applyQuaternion(projection);
      distance = Math.max(distance, corner.z + Math.max(Math.abs(corner.y), Math.abs(corner.x) / camera.aspect) / slope);
    }
    fitDistance = distance * 1.14;
    orbitCenter.copy(center);
    orbit.target.copy(center);
    orbit.maxDistance = Math.max(span * 6, distance * 3);
    camera.far = orbit.maxDistance * 3;
    camera.position.copy(center).addScaledVector(heading, fitDistance);
    orbit.update();
    draw();
  }

  function resize() {
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    applyProjection();
    // Supersample thin geometry even on 1x displays. Bound both total
    // pixels and the longest edge of the multisampled drawing buffer.
    const ratio = Math.min(2, Math.sqrt(5_000_000 / (width * height)),
      renderer.capabilities.maxTextureSize / Math.max(width, height));
    renderer.setDrawingBufferSize(width, height, ratio);
    if (onViewChange && model) frameBox(bounds);
    else if (framing) frameBox(framing);
    else draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  const manual = () => {
    framing = undefined;
    if (panelCamera) {
      const scale = canvas.clientHeight / Math.max(1, canvas.getBoundingClientRect().height);
      orbit.rotateSpeed = scale;
      orbit.panSpeed = scale / camera.zoom;
      draw();
    }
  };
  const orbitChanged = () => {
    // Recenter inside the change event, before OrbitControls caches its last
    // position. Equal successive mouse deltas must each generate a frame.
    if (onViewChange && !framing && fitDistance && width && height) captureView();
    draw();
  };
  orbit.addEventListener("change", orbitChanged);
  orbit.addEventListener("start", manual);
  orbit.addEventListener("end", publishView);

  const ray = new T.Raycaster();
  ray.firstHitOnly = true;
  const start = new T.Vector2();
  canvas.onpointerdown = event => { start.set(event.clientX, event.clientY); };
  canvas.onpointerup = event => {
    if (onViewChange || !model || event.button !== 0 || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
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
    autoHeading.set(-.31, elevation, 1);
    if (size.z > size.x) autoHeading.set(-1, elevation, -.31);
    autoHeading.normalize();
    // The saved view can arrive before the GLB supplies its default orientation.
    applyHeading();
    orbit.minDistance = span * .008;
    const finished = new Set<T.Material>();
    model.traverse(node => {
      if (!(node instanceof T.Mesh)) return;
      if (node.geometry.boundsTree && !(node instanceof T.SkinnedMesh) && !(node instanceof T.InstancedMesh)) node.raycast = acceleratedRaycast;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      if (!panels.bind(node)) {
        node.castShadow = materials.some(m => !m.transparent);
        node.receiveShadow = true;
      }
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
    batchable=!gltf.animations.length;
    if (batchable) batches = batchStaticParts(scene, model, ray);
    lighting = studio(scene, renderer, bounds, span, layout);
    framing = bounds;
    resize();
    const report = model.userData.plantCoverage;
    ready(layout, report && { ...report, omittedLabels: panels.skipped });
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
    setModelView(view) {
      if (view && pendingViews.delete(view)) return;
      if (sameView(savedView, view)) return;
      savedView = view;
      modelView = view;
      if (!model) return;
      applyHeading();
      framing = bounds;
      if (width && height) {
        applyProjection();
        frameBox(bounds);
      }
    },
    playback(pose, next) {
      if (!model || (!pose && !carriers && !next && !graphics)) return;
      if (readings !== next) {
        readings = next;
        panels.update(readings);
        graphics ??= addDynamicGraphics(scene, camera, frame, nodes, boxes, span, panels.has);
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
    enhance(enabled) {
      if (!model || !lighting || enhanced===enabled) return;
      appearance ??= createPlantAppearance(model,deviceOf);
      batches?.dispose();
      appearance.apply(enabled);
      if(batchable)batches=batchStaticParts(scene,model,ray);
      lighting.enhance(enabled);
      renderer.toneMappingExposure=enabled ? .83 : .91;
      enhanced=enabled;
      contacts?.dispose();
      contacts=enabled?createContactPass(renderer):undefined;
      renderer.shadowMap.needsUpdate=true;
      draw();
    },
    reset: () => frameBox(bounds),
    setTheme(theme) { lighting?.setGridColor(theme); draw(); },
    transparent(enabled) { lighting?.backdrop(!enabled); draw(); },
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
      orbit.removeEventListener("change", orbitChanged);
      orbit.removeEventListener("start", manual);
      orbit.removeEventListener("end", publishView);
      orbit.dispose();
      graphics?.dispose();
      batches?.dispose();
      contacts?.dispose();
      appearance?.dispose();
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
