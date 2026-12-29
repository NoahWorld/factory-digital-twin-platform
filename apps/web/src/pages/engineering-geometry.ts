import { EngineeringGeometryError, maxBytes, readGlbChunks, valid, withinBudget } from "./engineering-glb";
import type { EngineeringFormat } from "./engineering-import";

type Point = [number, number, number];
type Bounds = { min: Point; max: Point };
type Identity = { nodeName: string; nodeIndex: number };
export type EngineeringEquipment = Identity & {
  sourceLayer: string;
  center: Point;
  baseY: number;
  length: number;
  width: number;
  height: number;
  /** Rotation about +Y, in radians, long edge along +X. A footprint cannot determine the front. */
  yaw: number;
};
export type EngineeringPart = Identity & { group: string; label: string; bounds: Bounds; plan: string; iso: string };
export type EngineeringGeometryResult = {
  format: EngineeringFormat;
  bounds: Bounds;
  parts: EngineeringPart[];
  equipment: EngineeringEquipment[];
};

// Narrow reader for engineering/convert.py's baked, indexed, metre/Y-up meshes.
// Never follow a URI or infer a missing transform, unit or equipment role.
type Accessor = {
  bufferView: number; componentType: number; type: string; count: number;
  byteOffset?: number; sparse?: unknown; normalized?: boolean;
};
type EngineeringNode = {
  name: string; mesh?: number; children?: number[];
  extras?: { sourceFormat: string; sourceLayer?: string; role?: string; ifcType?: string; ifcName?: string };
};
type ExportedScene = {
  scene: number;
  scenes: { nodes: number[]; extras: { schemaVersion: number; sourceFormat: EngineeringFormat; outputAxes: string; units: string } }[];
  nodes: EngineeringNode[];
  meshes: { primitives: { attributes: { POSITION: number }; mode: number; indices: number }[] }[];
  accessors: Accessor[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number }[];
  buffers: { byteLength: number }[];
};
const offsetValid = (value: number) => Number.isSafeInteger(value) && value >= 0;

function readModel(buffer: ArrayBuffer) {
  const { json, bin } = readGlbChunks(buffer);
  const document = json as ExportedScene;
  const data = document.buffers[0];
  valid(document.scene === 0 && document.scenes?.length === 1 && !("animations" in document || "skins" in document));
  const scene = document.scenes[0];
  const meta = scene?.extras;
  valid(meta?.schemaVersion === 1 && meta.outputAxes === "Y-up" && meta.units === "m" &&
    (meta.sourceFormat === "dxf" || meta.sourceFormat === "ifc") && scene.nodes?.length === 1 && offsetValid(scene.nodes[0]));
  const { nodes } = document;
  valid(Array.isArray(nodes) && nodes.length > 1);
  withinBudget(nodes.length <= 2501);
  const root = nodes[scene.nodes[0]];
  const children = root?.children;
  valid(root?.mesh === undefined && Array.isArray(children) && children.length === nodes.length - 1 &&
    new Set([scene.nodes[0], ...children]).size === nodes.length);
  for (const node of nodes) {
    valid(node && typeof node === "object" && !("matrix" in node || "rotation" in node || "translation" in node ||
      "scale" in node || "skin" in node || "weights" in node || "extensions" in node));
  }

  // Both accessor kinds are tightly packed and four-byte aligned in our exporter.
  function accessor(index: number, position: boolean) {
    const a = document.accessors?.[index];
    valid(offsetValid(index) && a && offsetValid(a.bufferView) && offsetValid(a.count) && a.count > 0 && !a.normalized && !a.sparse);
    valid(position ? a.componentType === 5126 && a.type === "VEC3" : a.componentType === 5125 && a.type === "SCALAR" && a.count % 3 === 0);
    const span = document.bufferViews?.[a.bufferView];
    valid(span?.buffer === 0 && !span.byteStride && offsetValid(span.byteLength));
    const start = span.byteOffset ?? 0, local = a.byteOffset ?? 0;
    const length = a.count * (position ? 3 : 1);
    valid(offsetValid(start) && offsetValid(local) && (start + local) % 4 === 0 &&
      start + span.byteLength <= data.byteLength && local + length * 4 <= span.byteLength);
    const Reader = position ? Float32Array : Uint32Array;
    return new Reader(buffer, bin + start + local, length);
  }

  let remaining = 450_000;
  const parts = children.map(nodeIndex => {
    const node = nodes[nodeIndex];
    valid(offsetValid(nodeIndex) && node && !node.children?.length && typeof node.name === "string" && node.name.length &&
      node.mesh !== undefined && offsetValid(node.mesh) && node.extras?.sourceFormat === meta.sourceFormat);
    const primitives = document.meshes?.[node.mesh]?.primitives;
    valid(primitives?.length === 1 && primitives[0]?.mode === 4 && !("targets" in primitives[0] || "extensions" in primitives[0]));
    const primitive = primitives[0];
    const positions = accessor(primitive.attributes?.POSITION, true);
    const indices = accessor(primitive.indices, false);
    remaining -= indices.length;
    withinBudget(remaining >= 0);
    const group = meta.sourceFormat === "dxf" ? node.extras.sourceLayer : node.extras.ifcType;
    const label = node.extras.ifcName || node.name;
    valid(typeof group === "string" && group.length && typeof label === "string");
    return { nodeIndex, nodeName: node.name, label, group, role: node.extras.role, positions, indices };
  });
  return { document, bin, format: meta.sourceFormat, parts };
}

type Mesh = ReturnType<typeof readModel>["parts"][number];
type Segment = [Point, Point];
const minus = (a: Point, b: Point): Point => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
const dot = (a: Point, b: Point) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a: Point, b: Point): Point => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];

// IFC can split vertices by material. Weld by exact position to avoid showing triangle seams.
function outline({ positions, indices }: Mesh) {
  const bounds: Bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const unique = new Map<string, number>();
  const points: Point[] = [];
  function vertex(index: number) {
    const v = index * 3;
    const p: Point = [positions[v], positions[v+1], positions[v+2]];
    valid(p.every(Number.isFinite));
    const key = p.join(",");
    const known = unique.get(key);
    if (known !== undefined) return known;
    for (let i = 0; i < 3; i++) {
      bounds.min[i] = Math.min(bounds.min[i], p[i]);
      bounds.max[i] = Math.max(bounds.max[i], p[i]);
    }
    unique.set(key, points.length);
    return points.push(p) - 1;
  }
  type Edge = { a: number; b: number; normal: Point; visible: boolean; faces: number };
  const edges = new Map<number, Edge>();
  function edge(a: number, b: number, normal: Point) {
    const id = Math.min(a,b) * indices.length + Math.max(a,b);
    const other = edges.get(id);
    if (other) {
      other.faces++;
      other.visible = other.faces > 2 || Math.abs(dot(other.normal, normal)) < 0.99999;
    } else edges.set(id, { a, b, normal, visible: true, faces: 1 });
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertex(indices[i]), b = vertex(indices[i+1]), c = vertex(indices[i+2]);
    const [x,y,z] = cross(minus(points[b], points[a]), minus(points[c], points[a]));
    const size = Math.hypot(x,y,z);
    valid(size > 0);
    const normal: Point = [x/size, y/size, z/size];
    edge(a,b,normal);
    edge(b,c,normal);
    edge(c,a,normal);
  }
  const lines: Segment[] = [];
  let closed = true;
  for (const { a, b, visible, faces } of edges.values()) {
    if (faces !== 2) closed = false;
    if (visible) lines.push([points[a], points[b]]);
  }
  return { points, lines, closed, bounds };
}

// Only closed vertical boxes qualify. A bounding rectangle around arbitrary equipment
// would silently remove geometry from the base when a replacement is selected.
function equipmentBox(mesh: Mesh, points: Point[], lines: Segment[]): EngineeringEquipment | undefined {
  if (mesh.role !== "equipment" || mesh.indices.length !== 36 || points.length !== 8 || lines.length !== 12) return;
  const baseY = Math.min(...points.map(p => p[1]));
  const top = Math.max(...points.map(p => p[1]));
  const floor = points.filter(p => p[1] === baseY);
  if (top <= baseY || floor.length !== 4 || !floor.every(([x,,z]) => points.some(p => p[1] === top && p[0] === x && p[2] === z))) return;
  const origin = floor[0];
  const [short, long, diagonal] = floor.slice(1).map(p => minus(p, origin)).sort((a,b) => dot(a,a) - dot(b,b));
  const width = Math.hypot(...short), length = Math.hypot(...long);
  const tolerance = Math.min(0.001, width * 0.0001);
  if (Math.abs(dot(long, short)) > tolerance * length || Math.hypot(...minus(minus(diagonal,long),short)) > tolerance) return;
  if (lines.some(([a,b]) => a[1] !== b[1] ? a[0] !== b[0] || a[2] !== b[2] : Math.hypot(...minus(a,b)) > length + tolerance)) return;
  const yaw = Math.atan2(-long[2], long[0]);
  return {
    nodeIndex: mesh.nodeIndex, nodeName: mesh.nodeName, sourceLayer: mesh.group, baseY,
    center: [origin[0] + diagonal[0]/2, (top + baseY)/2, origin[2] + diagonal[2]/2],
    width, length, height: top - baseY, yaw: yaw > Math.PI/2 ? yaw - Math.PI : yaw < -Math.PI/2 ? yaw + Math.PI : yaw,
  };
}

function projection({ min, max }: Bounds, iso: boolean) {
  const [dx,dy,dz] = minus(max,min);
  const width = iso ? (dx + dz) / Math.SQRT2 : dx;
  const height = iso ? (dx + dz + 2*dy) / Math.sqrt(6) : dz;
  const scale = Math.min(480/width, 260/height);
  valid(Number.isFinite(scale));
  const project = (point: Point) => {
    const [x,y,z] = minus(point,min);
    const u = iso ? (x-z+dz) / Math.SQRT2 : x;
    const v = iso ? (x+z+2*(dy-y)) / Math.sqrt(6) : z;
    return [260 + (u-width/2)*scale, 150 + (v-height/2)*scale].map(n => Math.round(n*100)/100).join(" ");
  };
  return (segments: Segment[]) => {
    const paths = new Set<string>();
    for (const [start,end] of segments) {
      const a = project(start), b = project(end);
      if (a !== b) paths.add(a < b ? `M${a}L${b}` : `M${b}L${a}`);
    }
    return [...paths].join("");
  };
}

export function engineeringBounds(parts: { bounds: Bounds }[]): Bounds {
  valid(parts.length);
  const { min, max } = parts[0].bounds;
  const bounds: Bounds = { min: [...min], max: [...max] };
  for (const part of parts) {
    for (let i = 0; i < 3; i++) {
      bounds.min[i] = Math.min(bounds.min[i], part.bounds.min[i]);
      bounds.max[i] = Math.max(bounds.max[i], part.bounds.max[i]);
    }
  }
  return bounds;
}

function inspect(model: ReturnType<typeof readModel>): EngineeringGeometryResult {
  const equipment: EngineeringEquipment[] = [];
  let remaining = 45_000;
  const drawings = model.parts.map(mesh => {
    const { lines, points, closed, bounds } = outline(mesh);
    remaining -= lines.length;
    withinBudget(remaining >= 0);
    if (model.format === "dxf" && closed) {
      const box = equipmentBox(mesh, points, lines);
      if (box) equipment.push(box);
    }
    const { group, label, nodeIndex, nodeName } = mesh;
    return { group, label, nodeIndex, nodeName, lines, bounds };
  });
  const bounds = engineeringBounds(drawings);
  const plan = projection(bounds, false), iso = projection(bounds, true);
  const parts = drawings.map(({lines, ...item}) => ({ ...item, plan: plan(lines), iso: iso(lines) }));
  return { format: model.format, bounds, parts, equipment };
}

export function analyzeEngineeringGeometry(buffer: ArrayBuffer): EngineeringGeometryResult {
  return inspect(readModel(buffer));
}

export function stripEngineeringEquipment(buffer: ArrayBuffer, indices: number[]): ArrayBuffer | null {
  const model = readModel(buffer);
  const approved = new Set(inspect(model).equipment.map(item => item.nodeIndex));
  const selected = new Set(indices);
  if (selected.size !== indices.length || ![...selected].every(i => approved.has(i))) {
    throw new EngineeringGeometryError("待替换的构件与当前模型不匹配，请重新检查设备。");
  }
  if (selected.size === model.parts.length) return null;
  for (const index of selected) delete model.document.nodes[index].mesh;
  // Leave all other node indices, shared meshes, accessors and embedded bytes intact.
  const json = new TextEncoder().encode(JSON.stringify(model.document));
  const padded = (json.byteLength + 3) & ~3;
  const binary = new Uint8Array(buffer, model.bin - 8);
  const output = new ArrayBuffer(20 + padded + binary.byteLength);
  withinBudget(output.byteLength <= maxBytes);
  new Uint32Array(output, 0, 5).set([0x46546c67, 2, output.byteLength, padded, 0x4e4f534a]);
  new Uint8Array(output,20,padded).fill(32).set(json);
  new Uint8Array(output,20+padded).set(binary);
  return output;
}
