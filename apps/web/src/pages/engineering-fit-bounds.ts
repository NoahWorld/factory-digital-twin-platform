import { Box3, Matrix4, Quaternion, Vector3 } from "three";
import { EngineeringGeometryError, readGlbChunks } from "./engineering-glb";

type Point = [number, number, number];
export type LocalBounds = { min: Point; max: Point };
type Node = {
  children?: number[]; mesh?: number; skin?: number; weights?: number[];
  matrix?: number[]; translation?: Point; rotation?: number[]; scale?: Point;
  extensions?: { EXT_mesh_gpu_instancing?: unknown };
};
type Primitive = {
  attributes: { POSITION: number }; mode?: number; targets?: unknown;
  extensions?: { KHR_draco_mesh_compression?: unknown };
};
type Model = {
  asset: { version: string }; buffers: { byteLength: number; uri?: string }[];
  animations?: unknown[]; skins?: unknown[];
  scene?: number; scenes: { nodes: number[] }[]; nodes: Node[];
  meshes: { primitives: Primitive[]; weights?: number[] }[];
  accessors: {
    type: string; componentType: number; count: number; bufferView: number;
    min?: Point; max?: Point; byteOffset?: number; normalized?: boolean; sparse?: unknown;
  }[];
  bufferViews: {
    buffer: number; byteLength: number; byteOffset?: number; byteStride?: number;
    extensions?: { EXT_meshopt_compression?: unknown };
  }[];
};

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new EngineeringGeometryError(message);
}
const index = (value: number) => Number.isSafeInteger(value) && value >= 0;
function vector(values: number[], length: number) {
  check(Array.isArray(values) && values.length === length && values.every(Number.isFinite), "设备模型的变换或尺寸范围无效。");
  return values;
}

function transform(node: Node): Matrix4 {
  if (node.matrix !== undefined) {
    const m = vector(node.matrix, 16);
    check(node.rotation === undefined && node.translation === undefined && node.scale === undefined &&
      m[3] === 0 && m[7] === 0 && m[11] === 0 && m[15] === 1, "设备模型的节点变换矩阵无效。");
    const matrix = new Matrix4().fromArray(m);
    check(matrix.determinant() !== 0, "模型节点包含零缩放。");
    return matrix;
  }
  const { translation = [0,0,0], rotation = [0,0,0,1], scale = [1,1,1] } = node;
  const q = new Quaternion().fromArray(vector(rotation, 4));
  check(Math.abs(q.lengthSq() - 1) < 1e-4, "模型节点的旋转四元数无效。");
  const size = new Vector3().fromArray(vector(scale, 3));
  check(size.x && size.y && size.z, "模型节点包含零缩放。");
  return new Matrix4().compose(new Vector3().fromArray(vector(translation, 3)), q.normalize(), size);
}

function positions(model: Model, primitive: Primitive) {
  check(primitive && primitive.targets === undefined && !primitive.extensions?.KHR_draco_mesh_compression
    && [4, 5, 6].includes(primitive.mode ?? 4), "请使用未压缩、无变形的静态三角网格 GLB。");
  const position = primitive.attributes?.POSITION;
  const data = model.accessors[position];
  check(index(position) && data?.type === "VEC3" && data.componentType === 5126 && index(data.count)
    && data.count >= 3 && !data.normalized && !data.sparse, "设备模型需要完整的浮点 POSITION 顶点。");
  if (data.min !== undefined || data.max !== undefined) {
    check(data.min && data.max, "设备模型缺少顶点范围。");
    const min = vector(data.min, 3), max = vector(data.max, 3);
    check(min.every((v, i) => v <= max[i]), "设备模型顶点边界无效。");
  }
  const view = model.bufferViews[data.bufferView];
  check(index(data.bufferView) && view?.buffer === 0 && !view.extensions?.EXT_meshopt_compression, "设备模型需要 GLB 内置的未压缩顶点。");
  const { byteStride: stride = 12, byteOffset: start = 0 } = view;
  const { byteOffset: offset = 0 } = data;
  check([stride, start, offset, view.byteLength].every(index) && stride >= 12 && stride <= 252 && stride % 4 === 0
    && (start + offset) % 4 === 0 && start + view.byteLength <= model.buffers[0].byteLength
    && offset + (data.count - 1) * stride + 12 <= view.byteLength, "设备模型的顶点数据范围无效。");
  return { start: start + offset, stride, count: data.count };
}

// Read actual points to avoid enlarging rotated equipment to the corners of a local box.
// Only the active scene is visited. Count reused meshes towards the total work budget.
export function readModelBounds(buffer: ArrayBuffer): LocalBounds {
  const { json, bin } = readGlbChunks(buffer);
  const model = json as Model;
  check(!model.animations?.length && !model.skins?.length, "仅支持无动画、无蒙皮的静态设备模型。");
  const scene = model.scene ?? 0;
  check(index(scene) && Array.isArray(model.scenes) && Array.isArray(model.scenes[scene]?.nodes)
    && Array.isArray(model.nodes) && Array.isArray(model.meshes) && Array.isArray(model.accessors) && Array.isArray(model.bufferViews), "GLB 缺少完整场景或网格信息。");
  check(model.nodes.length <= 20_000, "设备节点过多，请简化模型。");
  const seen = new Set<number>();
  const view = new DataView(buffer, bin);
  const bounds = new Box3(), point = new Vector3();
  let vertices = 0, primitives = 0;
  function visit(id: number, parent: Matrix4, depth: number) {
    check(depth <= 64, "设备节点层级过深，请简化模型。");
    const node = model.nodes[id];
    check(index(id) && node && typeof node === "object", "设备模型缺少引用的节点。");
    check(!seen.has(id), "设备模型包含重复或循环的节点引用。");
    seen.add(id);
    check(node.skin === undefined && node.weights === undefined, "仅支持无蒙皮和变形的静态设备模型。");
    check(!node.extensions?.EXT_mesh_gpu_instancing, "请先将 GPU 实例化设备导出为普通网格。");
    const world = new Matrix4().multiplyMatrices(parent, transform(node));
    if (node.mesh !== undefined) {
      const mesh = model.meshes[node.mesh];
      check(index(node.mesh) && mesh?.weights === undefined && Array.isArray(mesh?.primitives) && mesh.primitives.length, "设备模型缺少有效的静态网格。");
      for (const primitive of mesh.primitives) {
        const { start, stride, count } = positions(model, primitive);
        vertices += count;
        check(++primitives <= 24_000 && vertices <= 3_000_000, "设备网格过于复杂，请简化后再匹配尺寸。");
        for (let i = 0, offset = start; i < count; i++, offset += stride) {
          point.set(view.getFloat32(offset, true), view.getFloat32(offset + 4, true), view.getFloat32(offset + 8, true));
          bounds.expandByPoint(point.applyMatrix4(world));
        }
      }
    }
    check(node.children === undefined || Array.isArray(node.children), "模型子节点格式异常。");
    for (const child of node.children ?? []) visit(child, world, depth + 1);
  }
  const identity = new Matrix4();
  for (const root of model.scenes[scene].nodes) visit(root, identity, 0);
  const min = bounds.min.toArray(), max = bounds.max.toArray();
  check(min.every((v, i) => Number.isFinite(max[i] - v) && max[i] > v), "设备尺寸无效，请确认模型有完整的长、宽和高度。");
  return { min, max };
}
