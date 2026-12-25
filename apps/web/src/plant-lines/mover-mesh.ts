import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Mover } from "./model";
import { toWorld } from "./model.ts";
import type { ReplayPose } from "./replay-scene";

// Symbols are independent of the source model. A single instanced draw per
// kind shows the measured poses even when no runtime MU mesh was exported.
function symbol(kind: Mover["kind"]) {
  const shapes: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, color: number, x: number, y: number, z: number) {
    g.translate(x, y, z);
    const rgb = new T.Color(color);
    const colors = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b);
    shapes.push(g.setAttribute("color", colors));
  }
  const navy = 0x19314d, gold = 0xffb31d, cyan = 0x57ebff;
  if (kind === "worker") {
    for (const side of [-1, 1]) {
      add(new T.CapsuleGeometry(.088, .65, 4, 8), navy, 0, .48, side * .108);
      add(new T.BoxGeometry(.26, .13, .172), 0x102034, .04, .066, side * .108);
      add(new T.CapsuleGeometry(.068, .47, 4, 8), 0x39668c, 0, 1.13, side * .247);
    }
    add(new T.CylinderGeometry(.215, .176, .58, 12), gold, 0, 1.125, 0);
    add(new T.CylinderGeometry(.194, .189, .07, 12), 0xf8ffff, 0, 1.00, 0);
    add(new T.SphereGeometry(.151, 12, 8), 0xc68c65, 0, 1.56, 0);
    add(new T.SphereGeometry(.17, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), gold, 0, 1.625, 0);
    add(new T.CylinderGeometry(.188, .19, .032, 12), gold, .043, 1.625, 0);
  } else {
    add(new T.BoxGeometry(1.12, .24, .73), gold, 0, .25, 0);
    add(new T.BoxGeometry(.97, .067, .63), navy, 0, .40, 0);
    add(new T.BoxGeometry(.055, .1, .51), cyan, .56, .27, 0);
    for (const x of [-.34, .34]) for (const z of [-.347, .347]) {
      add(new T.CylinderGeometry(.135, .135, .087, 12).rotateX(Math.PI / 2), navy, x, .135, z);
    }
  }
  const result = mergeGeometries(shapes);
  shapes.forEach(shape => shape.dispose());
  return result;
}

export function addMovers(scene: T.Scene) {
  const meshes = new Map<Mover["kind"], T.InstancedMesh>();
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .66 });
  const transform = new T.Matrix4(), position = new T.Vector3(), rotation = new T.Quaternion();
  const scale = new T.Vector3(1, 1, 1);
  return {
    update(pieces: ReplayPose["pieces"]) {
      for (const mesh of meshes.values()) mesh.count = 0;
      for (const { mover } of pieces) {
        if (!mover) continue;
        let mesh = meshes.get(mover.kind);
        if (!mesh || mesh.count === mesh.instanceMatrix.count) {
          const next = new T.InstancedMesh(mesh?.geometry ?? symbol(mover.kind), material, Math.max(8, pieces.length));
          next.count = mesh?.count ?? 0;
          next.frustumCulled = false;
          next.instanceMatrix.setUsage(T.DynamicDrawUsage);
          if (mesh) {
            next.instanceMatrix.array.set(mesh.instanceMatrix.array);
            scene.remove(mesh);
            mesh.dispose();
          }
          meshes.set(mover.kind, next);
          scene.add(next);
          mesh = next;
        }
        const [x, y, z, w] = mover.rotation;
        rotation.set(x, z, -y, w).normalize();
        position.set(...toWorld(mover.position));
        mesh.setMatrixAt(mesh.count++, transform.compose(position, rotation, scale));
      }
      for (const mesh of meshes.values()) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const mesh of meshes.values()) {
        scene.remove(mesh);
        mesh.dispose();
        mesh.geometry.dispose();
      }
      material.dispose();
    },
  };
}
