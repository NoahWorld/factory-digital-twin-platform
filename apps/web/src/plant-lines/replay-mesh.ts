import { flexBelts } from "./flex-belts.ts";
import * as T from "three";
import { toWorld, type Frame } from "./model.ts";
import { addMovers } from "./mover-mesh.ts";
import type { SceneReadings } from "./dynamic-scene";
import type { ReplayPose } from "./replay-scene";

// A compact carrier symbol follows the device footprint, even on a large campus.
// Keep it outside the imported mesh tree, bounds, shadows and picking.
export function addWorkpieces(scene: T.Scene, frame: Frame, boxes: Map<string, T.Box3>, span: number) {
  const belts = flexBelts(frame);
  const origins = new Map(frame.objects.map(o => [o.id, o.position]));
  const anchors = new Map<string, { center: T.Vector3; width: number }>();
  const size = new T.Vector3();
  for (const { id, position } of frame.objects) {
    if (belts.size && position) {
      const center = new T.Vector3(...toWorld(position));
      center.y += 1.01;
      anchors.set(id,{center,width:.448});
      continue;
    }
    const box = boxes.get(id);
    if (box && !box.isEmpty()) {
      box.getSize(size);
      const width = T.MathUtils.clamp(Math.min(size.x, size.z) * .4, Math.min(.06, span * .008), Math.min(.45, span * .03));
      anchors.set(id, { center: box.getCenter(new T.Vector3()), width });
    } else if (position) {
      anchors.set(id, { center: new T.Vector3(...toWorld(position)), width: Math.min(.3, span * .017) });
    }
  }

  // Cap the visual stack per station, keeping exact counts in the overlay.
  const stack = 5;
  const capacity = Math.max(1, anchors.size * stack);
  const geometry = new T.BoxGeometry();
  const layers = [0x063349, 0x28efbf, 0xedfffd].map((color, layer) => {
    const material = new T.MeshBasicMaterial({ color, toneMapped: false, transparent: true,
      depthTest: !belts.size, depthWrite: false });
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
        if (belts.size && origins.has(id)) continue;
        const box = boxes.get(id);
        if (box && !box.isEmpty()) box.getCenter(anchor.center);
        else {
          const position = readings?.get(id)?.position ?? origins.get(id);
          if (position) anchor.center.set(...toWorld(position));
        }
      }
      movers.update(pose?.pieces ?? []);
      let count = 0;
      const fronts = new Map<string,number>();
      // Oldest first. A following board cannot pass the one waiting ahead.
      const pieces = pose?.pieces ?? [];
      for (let i=0;i<pieces.length;i++) {
        const {at,to,fraction,slot,mover,beltFraction}=pieces[belts.size ? pieces.length-1-i : i];
        if (mover) continue;
        const source = anchors.get(at);
        if (!source || slot >= stack) continue;
        pos.copy(source.center);
        pos.y += slot * source.width * .26;
        let w = source.width;
        const belt=belts.get(at);
        if (belt && beltFraction!==undefined) {
          const distance=Math.min(beltFraction*belt.length,fronts.get(at)??belt.length);
          fronts.set(at,distance-.448);
          pos.set(belt.x+Math.cos(belt.angle)*distance,1.01,belt.z-Math.sin(belt.angle)*distance);
        }
        const target = to && anchors.get(to);
        if (target && fraction) {
          pos.lerp(target.center, fraction);
          w = T.MathUtils.lerp(w, target.width, fraction);
        }
        if (belts.size) {
          const angle=belt?.angle ?? (to ? belts.get(to)?.angle : undefined) ?? 0;
          const place=(layer:number,dx:number,dy:number,sx:number,sy:number,sz:number)=>{
            matrix.makeRotationY(angle).scale(size.set(sx,sy,sz))
              .setPosition(pos.x+dx*Math.cos(angle),pos.y+dy,pos.z-dx*Math.sin(angle));
            layers[layer].setMatrixAt(count,matrix);
          };
          place(0,0,0,.448,.018,.348);
          place(1,0,.012,.43,.01,.332);
          place(2,-.11,.025,.085,.022,.104);
          count++;
          continue;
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
