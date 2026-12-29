import type { EngineeringJob, EngineeringLayer, EngineeringLayerDraft, EngineeringRole } from "./engineering-import";

type LayerChanges = Map<string, Partial<Omit<EngineeringLayerDraft, "name">>>;
const aliases: [EngineeringRole, string[]][] = [
  ["floor", ["FLOOR", "FLOORS", "FLOR", "SLAB", "地坪", "地面", "楼板", "底板"]],
  ["wall", ["WALL", "WALLS", "墙", "墙体", "内墙", "外墙", "隔墙", "墙线"]],
  ["column", ["COL", "COLS", "COLUMN", "COLUMNS", "柱", "柱子", "结构柱", "立柱", "圆柱", "方柱"]],
  ["equipment", ["EQUIPMENT", "EQUIP", "EQPM", "MACHINE", "MACHINES", "设备", "设备轮廓", "机台"]],
  ["ignore", ["IGNORE", "DIM", "DIMS", "DIMENSION", "TEXT", "ANNO", "ANNOTATION", "标注", "尺寸标注", "文字", "注释", "忽略"]],
];
const roleNames = new Map(aliases.flatMap(([role, terms]) => terms.map(term => [term, role] as const)));
const geometry = new Set(["LWPOLYLINE", "POLYLINE", "CIRCLE", "ELLIPSE", "SPLINE", "HATCH", "MPOLYGON", "SOLID", "TRACE", "3DFACE", "MESH"]);
const annotations = new Set(["TEXT", "MTEXT", "DIMENSION", "LEADER", "MULTILEADER", "ATTRIB", "ATTDEF"]);

// A name alone cannot establish that every entity is suitable for extrusion or safe to omit.
export function recommendLayers(layers: EngineeringLayer[]): LayerChanges {
  const changes: LayerChanges = new Map();
  for (const { name, types } of layers) {
    if (name.length > 255 || !types.length || types.length > geometry.size) continue;
    const tokens = name.toUpperCase().split(/[^A-Z\u4e00-\u9fff]+/);
    if (tokens.length > 32) continue;
    const roles = new Set(tokens.map(token => roleNames.get(token)));
    roles.delete(undefined);
    const [role] = roles;
    if (!role || roles.size !== 1) continue;
    const expected = role === "ignore" ? annotations : geometry;
    if (types.every(type => expected.has(type))) changes.set(name, { role });
  }
  return changes;
}

export function availableTemplates(jobs: EngineeringJob[], current: EngineeringJob) {
  return jobs.filter(item => item.projectId === current.projectId && item.id !== current.id
    && item.status === "completed" && item.format === "dxf" && item.options?.layers.length);
}

export function templateLayers(job: EngineeringJob): LayerChanges {
  const changes: LayerChanges = new Map();
  for (const { name, role, height, base } of job.options?.layers ?? []) {
    changes.set(name, role === "ignore" ? { role } : { role, height: String(height), base: String(base) });
  }
  return changes;
}

export function planLayerChanges(layers: EngineeringLayerDraft[], candidates: LayerChanges, edited: ReadonlySet<string>): LayerChanges {
  const changes: LayerChanges = new Map();
  for (const { name, role, height, base } of layers) {
    const patch = candidates.get(name);
    if (patch && !role && !height && base === "0" && !edited.has(name)) changes.set(name, patch);
  }
  return changes;
}

export function planDimensions(layers: EngineeringLayerDraft[], role: EngineeringRole, height: string, base: string, edited: ReadonlySet<string>): LayerChanges {
  const changes: LayerChanges = new Map();
  if (role === "ignore" || (!height && !base)) return changes;
  const patch = { ...(height && { height }), ...(base && { base }) };
  for (const item of layers) {
    if (item.role !== role || edited.has(item.name)) continue;
    if ((height && item.height !== height) || (base && item.base !== base)) changes.set(item.name, patch);
  }
  return changes;
}

export function applyLayerChanges(layers: EngineeringLayerDraft[], changes: LayerChanges) {
  return layers.map(layer => {
    const patch = changes.get(layer.name);
    return patch ? { ...layer, ...patch } : layer;
  });
}
