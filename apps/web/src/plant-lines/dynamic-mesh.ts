import * as T from "three";
import { toWorld, type Frame } from "./model.ts";
import { stateLight, type DeviceReading, type Rotation, type SceneReadings } from "./dynamic-scene.ts";

const plantAxes = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2);
function orientation([x, y, z, w]: Rotation) {
  return new T.Quaternion(x, z, -y, w).normalize();
}

// The exporter bakes the device transform and per-part offsets into GLB
// matrices. Transform the original assembly about the Plant origin, never
// the bounding box center, and never integrate deltas from a previous seek.
export function captureAssembly(nodes: T.Object3D[], origin: T.Vector3, bounds: T.Box3) {
  const parts = nodes.map(node => {
    node.updateWorldMatrix(true, false, true);
    return {
      node, local: node.matrix.clone(), auto: node.matrixAutoUpdate, visible: node.visible,
      cast: node.castShadow, world: node.matrixWorld.clone(),
      inverse: node.parent?.matrixWorld.clone().invert() ?? new T.Matrix4(),
    };
  });
  const original = bounds.clone(), rotation = new T.Quaternion(), target = new T.Vector3();
  const transform = new T.Matrix4();
  const before = new T.Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z);
  let active = false;
  return (reading?: DeviceReading) => {
    if (reading?.position) target.set(...toWorld(reading.position));
    else target.copy(origin);
    if (reading?.rotation && reading.initialRotation) {
      rotation.copy(orientation(reading.rotation)).multiply(orientation(reading.initialRotation).invert());
    } else rotation.identity();
    const moved = !target.equals(origin) || Math.abs(rotation.w) < 1 - 1e-12;
    const changed = moved || reading?.visible === false;
    if (!changed && !active) return false;
    transform.makeRotationFromQuaternion(rotation).setPosition(target).multiply(before);
    if (moved) bounds.copy(original).applyMatrix4(transform);
    else bounds.copy(original);
    for (const { node, local, auto, world, inverse, visible, cast } of parts) {
      node.visible = visible && reading?.visible !== false;
      // The studio has one baked shadow map. Moving or hidden objects should
      // not leave a stationary shadow at their original location.
      node.castShadow = !changed && cast;
      node.matrixAutoUpdate = moved ? false : auto;
      if (moved) node.matrix.copy(inverse).multiply(transform).multiply(world);
      else node.matrix.copy(local);
      node.matrixWorldNeedsUpdate = true;
    }
    const invalidateShadow = changed !== active;
    active = changed;
    return invalidateShadow;
  };
}

function displayText(scene: T.Scene, height: number, native: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 80;
  const ctx = canvas.getContext("2d")!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new T.MeshBasicMaterial({
    map: texture, transparent: true, toneMapped: false, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  // Plant Display origins are top-left. A manual readout above an ordinary
  // device is bottom-centered and always faces the camera.
  const geometry = new T.PlaneGeometry(1, 1).translate(native ? .5 : 0, native ? -.5 : .5, 0);
  const plane = new T.Mesh(geometry, material);
  plane.renderOrder = 3;
  const normal = new T.Vector3();
  scene.add(plane);
  let last: string | undefined;
  return {
    plane, native,
    update(position: T.Vector3, reading: DeviceReading, camera: T.Camera) {
      const text = reading.display ?? "";
      if (last !== text) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.font = "600 60px 'Consolas', 'Microsoft YaHei', sans-serif";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#071b2f";
        ctx.textAlign = native ? "left" : "center";
        const x = native ? 4 : canvas.width / 2;
        ctx.strokeText(text, x, 41, 504);
        ctx.fillStyle = "#f3fdff";
        ctx.fillText(text, x, 41, 504);
        texture.needsUpdate = true;
        last = text;
      }
      plane.visible = reading.visible !== false && !!text;
      plane.scale.set(height * canvas.width / canvas.height, height, 1);
      if (native && reading.rotation) plane.quaternion.copy(orientation(reading.rotation)).multiply(plantAxes);
      else plane.quaternion.copy(camera.quaternion);
      plane.position.copy(position).addScaledVector(normal.set(0, 0, 1).applyQuaternion(plane.quaternion), height * .01);
    },
    dispose() {
      scene.remove(plane);
      plane.geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

export function addDynamicGraphics(scene: T.Scene, camera: T.Camera, frame: Frame,
  nodes: Map<string, T.Object3D[]>, boxes: Map<string, T.Box3>, span: number, hasPanel = (_id: string) => false) {
  const byId = new Map(frame.objects.map(obj => [obj.id, obj]));
  const displays = new Map<string, ReturnType<typeof displayText>>();
  const assemblies = new Map<string, ReturnType<typeof captureAssembly>>();
  const light = new T.InstancedMesh(new T.SphereGeometry(1, 10, 6),
    new T.MeshBasicMaterial({ toneMapped: false }), Math.max(1, Math.min(frame.objects.length, 3000)));
  light.frustumCulled = false;
  light.count = 0;
  light.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(light);
  const at = new T.Vector3(), lamp = new T.Matrix4(), color = new T.Color();
  return {
    update(values?: SceneReadings) {
      let invalidate = false;
      light.count = 0;
      for (const [id, display] of displays) {
        if (values?.get(id)?.display === undefined) {
          display.dispose();
          displays.delete(id);
        } else display.plane.visible = false;
      }
      for (const [id, apply] of assemblies) {
        if (!values?.has(id) && apply()) invalidate = true;
      }
      if (values) for (const [id, value] of values) {
        const box = boxes.get(id), obj = byId.get(id);
        if (!obj) continue;
        const parts = nodes.get(id);
        let apply = assemblies.get(id);
        if (!apply && parts && box && (value.visible === false || value.position || value.rotation)) {
          const pivot = obj.position ? new T.Vector3(...toWorld(obj.position)) : box.getCenter(new T.Vector3());
          apply = captureAssembly(parts, pivot, box);
          assemblies.set(id, apply);
        }
        if (apply?.(value)) invalidate = true;
        if (value.visible === false) continue;
        const location = value.position ?? obj.position;
        if (!location && !box) continue;
        if (location) at.set(...toWorld(location));
        else box!.getCenter(at);
        if (value.display !== undefined && !hasPanel(id)) {
          const native = obj.type === "Display";
          if (!native) {
            if (box) { box.getCenter(at); at.y = box.max.y; }
            at.y += Math.min(span * .014, .33);
          }
          let display = displays.get(id);
          if (!display) {
            // Nearby displays bound the readable size on a large machine panel.
            let spacing = span;
            if (native) for (const [other, sample] of values) {
              const p = sample.position ?? byId.get(other)?.position;
              if (other === id || sample.display === undefined || !p || byId.get(other)?.type !== "Display") continue;
              const d = at.distanceTo(new T.Vector3(...toWorld(p)));
              if (d > 1e-5) spacing = Math.min(spacing, d);
            }
            const height = Math.min(span * .023, spacing * .18, .48);
            display = displayText(scene, height, native);
            displays.set(id, display);
          }
          display.update(at, value, camera);
        }
        if (value.state && light.count < light.instanceMatrix.count) {
          const radius = Math.min(.095, span * .004);
          if (box) { box.getCenter(at); at.y = box.max.y; }
          at.y += radius * 1.7;
          light.setMatrixAt(light.count, lamp.makeScale(radius, radius, radius).setPosition(at));
          light.setColorAt(light.count++, color.set(stateLight(value.state)));
        }
      }
      light.instanceMatrix.needsUpdate = true;
      if (light.instanceColor) light.instanceColor.needsUpdate = true;
      return invalidate;
    },
    faceCamera(values?: SceneReadings) {
      for (const [id, { native, plane }] of displays) {
        if (plane.visible && (!native || !values?.get(id)?.rotation)) plane.quaternion.copy(camera.quaternion);
      }
    },
    dispose() {
      for (const display of displays.values()) display.dispose();
      for (const apply of assemblies.values()) apply();
      scene.remove(light);
      light.dispose();
      light.geometry.dispose();
      light.material.dispose();
    },
  };
}
