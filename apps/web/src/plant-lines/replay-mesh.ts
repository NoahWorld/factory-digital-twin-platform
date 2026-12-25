import * as T from "three";
import { toWorld, type Frame } from "./model.ts";
import { addMovers } from "./mover-mesh.ts";
import type { SceneReadings } from "./dynamic-scene";
import type { ReplayPose } from "./replay-scene";

// A compact carrier symbol is visible through closed machine housings.
// Keep it outside the imported mesh tree, bounds, shadows and picking.
export function addWorkpieces(scene: T.Scene, frame: Frame, boxes: Map<string, T.Box3>, span: number) {
  const origins = new Map(frame.objects.map(o => [o.id, o.position]));
  const anchors = new Map<string, { center: T.Vector3; width: number }>();
  const size = new T.Vector3();
  for (const { id, position } of frame.objects) {
    const box = boxes.get(id);
    if (box && !box.isEmpty()) {
      box.getSize(size);
      const width = T.MathUtils.clamp(Math.min(size.x, size.z) * .4, span * .008, span * .03);
      anchors.set(id, { center: box.getCenter(new T.Vector3()), width });
    } else if (position) {
      anchors.set(id, { center: new T.Vector3(...toWorld(position)), width: span * .017 });
    }
  }

  // Cap the visual stack per station, keeping exact counts in the overlay.
  const stack = 5;
  const capacity = Math.max(1, anchors.size * stack);
  const geometry = new T.BoxGeometry();
  const layers = [0x063349, 0x28efbf, 0xedfffd].map((color, layer) => {
    const material = new T.MeshBasicMaterial({ color, toneMapped: false, transparent: true,
      depthTest: false, depthWrite: false });
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5 + layer;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  });
  const matrix = new T.Matrix4();
  const movers = addMovers(scene);
  const pos = new T.Vector3();
  return {
    update(pose?: ReplayPose, readings?: SceneReadings) {
      // Use current device positions for both a stationary piece and a transfer.
      for (const [id, anchor] of anchors) {
        const box = boxes.get(id);
        if (box && !box.isEmpty()) box.getCenter(anchor.center);
        else {
          const position = readings?.get(id)?.position ?? origins.get(id);
          if (position) anchor.center.set(...toWorld(position));
        }
      }
      movers.update(pose?.pieces ?? []);
      let count = 0;
      for (const { at, to, fraction, slot, mover } of pose?.pieces ?? []) {
        if (mover) continue;
        const source = anchors.get(at);
        if (!source || slot >= stack) continue;
        pos.copy(source.center);
        pos.y += slot * source.width * .26;
        let w = source.width;
        const target = to && anchors.get(to);
        if (target && fraction) {
          pos.lerp(target.center, fraction);
          w = T.MathUtils.lerp(w, target.width, fraction);
        }
        const { x, y, z } = pos;
        layers[0].setMatrixAt(count, matrix.makeScale(w, w * .24, w * .7).setPosition(x, y, z));
        layers[1].setMatrixAt(count, matrix.makeScale(w * .86, w * .16, w * .57).setPosition(x, y + w * .07, z));
        layers[2].setMatrixAt(count, matrix.makeScale(w * .12, w * .02, w * .55).setPosition(x - w * .22, y + w * .16, z));
        count++;
      }
      for (const mesh of layers) {
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const mesh of layers) {
        scene.remove(mesh);
        mesh.dispose();
        mesh.material.dispose();
      }
      geometry.dispose();
      movers.dispose();
    },
  };
}
