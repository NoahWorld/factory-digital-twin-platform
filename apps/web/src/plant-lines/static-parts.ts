import * as T from "three";

// Keep the GLB tree as the source of truth for picking, bounds and animation.
// Only the rendering of repeated, opaque leaf meshes is shared. Layer 31 is
// local to this viewer. The camera and its shadow pass keep the default layer.
const pickingLayer = 31;

function supportedTransform(matrix: T.Matrix4) {
  if (!(matrix.determinant() > 0)) return false;
  // Three's instanced normal transform handles nonuniform scale but not shear.
  const e = matrix.elements;
  for (const [a,b] of [[0,4],[0,8],[4,8]]) {
    const dot = e[a]*e[b] + e[a+1]*e[b+1] + e[a+2]*e[b+2];
    if (Math.abs(dot) > 1e-6 * Math.hypot(e[a],e[a+1],e[a+2]) * Math.hypot(e[b],e[b+1],e[b+2])) return false;
  }
  return true;
}

export function batchStaticParts(scene: T.Scene, model: T.Object3D, ray: T.Raycaster) {
  const groups = new Map<string, T.Mesh[]>();
  model.updateWorldMatrix(true, true);
  model.traverseVisible(node => {
    if (!(node instanceof T.Mesh) || node.type !== "Mesh" || node.children.length ||
      node.layers.mask !== 1 || node.renderOrder || !node.castShadow || !node.receiveShadow ||
      node.morphTargetInfluences || node instanceof T.SkinnedMesh || node instanceof T.InstancedMesh ||
      !(node.material instanceof T.MeshStandardMaterial) || node.material.transparent ||
      !node.material.visible || !node.material.depthWrite || !supportedTransform(node.matrixWorld)) return;
    const key = node.geometry.uuid + "/" + node.material.uuid;
    const group = groups.get(key);
    if (group) group.push(node);
    else groups.set(key, [node]);
  });
  const batches: { instances: T.InstancedMesh; sources: T.Mesh[] }[] = [];
  const rayMask = ray.layers.mask;
  for (const sources of groups.values()) {
    if (sources.length < 16) continue;
    const first = sources[0];
    const instances = new T.InstancedMesh(first.geometry, first.material, sources.length);
    instances.castShadow = instances.receiveShadow = true;
    batches.push({ instances, sources });
    scene.add(instances);
  }
  if (!batches.length) return;
  ray.layers.enable(pickingLayer);
  // captureAssembly removes moving or hidden parts from the baked shadow
  // pass. At exactly those transitions, return them to independent rendering.
  // Their current matrices can then change every frame without rebuilding.
  function sync() {
    for (const { instances, sources } of batches) {
      instances.count = 0;
      for (const part of sources) {
        if (!part.castShadow || !part.visible) {
          part.layers.set(0);
          continue;
        }
        part.layers.set(pickingLayer);
        // Only stationary parts enter the batch. Restoring an animation
        // also restores its local transform, before the next scene render.
        part.updateWorldMatrix(true, false);
        instances.setMatrixAt(instances.count++, part.matrixWorld);
      }
      instances.visible = instances.count > 0;
      instances.instanceMatrix.needsUpdate = true;
      instances.computeBoundingSphere();
    }
  }
  sync();
  return {
    sync,
    dispose() {
      ray.layers.mask = rayMask;
      for (const { instances, sources } of batches) {
        for (const part of sources) part.layers.set(0);
        scene.remove(instances);
        instances.dispose(); // geometry and material remain owned by the GLB
      }
    },
  };
}
