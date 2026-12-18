import { Box3, Matrix3, Mesh, Raycaster, Vector3, type Object3D } from "three";

export const SURFACE_SNAP_DISTANCE = 0.2;

// Measure the moving object once per translation. Its pivot may be anywhere in the GLB.
export function beginSurfaceSnap(moving: Object3D, roots: Object3D[]) {
  const bounds = new Box3();
  const vertex = new Vector3();
  moving.updateWorldMatrix(true, true);
  moving.traverseVisible(object => {
    if (!(object instanceof Mesh)) return;
    if ("isInstancedMesh" in object) {
      bounds.union(new Box3().setFromObject(object));
      return;
    }
    const position = object.geometry.getAttribute("position");
    if (!position) return;
    for (let i = 0; i < position.count; i++) {
      bounds.expandByPoint(object.getVertexPosition(i, vertex).applyMatrix4(object.matrixWorld));
    }
  });
  if (bounds.isEmpty()) return null;
  const offset = bounds.getCenter(new Vector3()).sub(moving.getWorldPosition(new Vector3()));
  const half = bounds.getSize(new Vector3()).multiplyScalar(0.5);
  const meshes: Mesh[] = [];
  for (const root of roots) {
    if (root === moving || !root.visible) continue;
    root.updateWorldMatrix(true, true);
    root.traverseVisible(object => { if (object instanceof Mesh) meshes.push(object); });
  }
  if (!meshes.length) return null;
  const ray = new Raycaster();
  const center = new Vector3(), normal = new Vector3(), normalMatrix = new Matrix3();
  const pivot = new Vector3();
  const threshold = SURFACE_SNAP_DISTANCE;

  // Three recomputes the raw pointer position from the drag start on every move.
  // Apply a world-space correction only along axes unlocked by the gizmo.
  return (axes: string) => {
    moving.getWorldPosition(pivot);
    center.copy(pivot).add(offset);
    let snapped = "";
    for (const axis of ["y", "x", "z"] as const) {
      if (!axes.includes(axis.toUpperCase())) continue;
      let best = Infinity;
      for (const sign of [-1, 1]) {
        // Start slightly inside the face so shallow penetration can be corrected too.
        const reach = Math.min(threshold, half[axis]);
        ray.ray.direction.set(0, 0, 0)[axis] = sign;
        ray.ray.origin.copy(center).addScaledVector(ray.ray.direction, half[axis] - reach);
        ray.far = reach + threshold;
        for (const hit of ray.intersectObjects(meshes, false)) {
          if (!hit.face) continue;
          const materials = hit.object instanceof Mesh ? hit.object.material : null;
          const material = Array.isArray(materials) ? materials[hit.face.materialIndex] : materials;
          if (!material?.visible || (material.transparent && material.opacity === 0)) continue;
          normal.copy(hit.face.normal).applyNormalMatrix(normalMatrix.getNormalMatrix(hit.object.matrixWorld));
          if (Math.abs(normal[axis]) < 0.9999) continue;
          const delta = sign * (hit.distance - reach);
          if (Math.abs(delta) < Math.abs(best)) best = delta;
        }
      }
      if (Number.isFinite(best)) {
        pivot[axis] += best;
        center[axis] += best;
        snapped += axis.toUpperCase();
      }
    }
    if (snapped) {
      moving.position.copy(moving.parent ? moving.parent.worldToLocal(pivot) : pivot);
      moving.updateMatrixWorld(true);
    }
    return snapped;
  };
}
