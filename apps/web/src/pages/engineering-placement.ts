import {
  defaultStandaloneSceneInstanceAnimation, defaultStandaloneSceneInstanceAppearance, standaloneSceneRoutePath,
  type StandaloneSceneDocument, type StandaloneSceneInstance,
} from "../../../../shared/standalone-3d";
import { UserFacingError } from "../errors";
import { createUuid } from "../uuid";
import type { EngineeringEquipment } from "./engineering-geometry";

type Transform = StandaloneSceneInstance["transform"];
type Point = Transform["position"];
export type EquipmentBounds = { min: Point; max: Point };
export type PlacementModel = { id: string; label: string; transform?: Transform };
type Placement = { jobId: string; sourceId: string; models: PlacementModel[] };

function equipmentKey(name: string) {
  return name.normalize("NFKC").toLowerCase().replace(/\.glb$/u, "").split(/[\s_.·-]+/u)
    .filter(token => !["dt", "equipment", "equip", "machine", "设备", "机台", "设备轮廓"].includes(token)).join("");
}

export function equipmentMatch(layer: string, options: {id: string; name: string}[]) {
  const key = equipmentKey(layer);
  if (!key || /^\d+$/.test(key)) return "";
  const matches = options.filter(item => equipmentKey(item.name) === key);
  return matches.length === 1 ? matches[0].id : "";
}

// GLB uses Y up. Rotate the scaled local bottom centre around the actual model pivot.
export function equipmentTransform(slot: EngineeringEquipment, { min, max }: EquipmentBounds): Transform {
  const [x, y, z] = max.map((end, i) => end - min[i]);
  if (![x, y, z].every(span => Number.isFinite(span) && span > 0)) throw new UserFacingError("设备模型没有有效的立体尺寸。");
  const ratio = Math.min(slot.length / Math.max(x, z), slot.width / Math.min(x, z), slot.height / y);
  const yaw = slot.yaw + (z > x ? Math.PI / 2 : 0);
  const dx = (min[0] + x / 2) * ratio;
  const dz = (min[2] + z / 2) * ratio;
  const position: Point = [
    slot.center[0] - Math.cos(yaw) * dx - Math.sin(yaw) * dz,
    slot.baseY - min[1] * ratio,
    slot.center[2] + Math.sin(yaw) * dx - Math.cos(yaw) * dz,
  ];
  if (!Number.isFinite(ratio) || ratio < 0.001 || ratio > 1000 || position.some(v => !Number.isFinite(v) || Math.abs(v) > 1e6)) {
    throw new UserFacingError("模型缩放或坐标超出场景范围，请检查单位和模型原点。");
  }
  return { position, rotation: [0, yaw * 180 / Math.PI, 0], scale: [ratio, ratio, ratio] };
}

export function withEngineeringPlacement(scene: StandaloneSceneDocument, plan: Placement, available: {id: string}[]): StandaloneSceneDocument {
  const ids = new Set(available.map(m => m.id));
  if (!ids.has(plan.sourceId) || plan.models.some(model => !ids.has(model.id))) throw new UserFacingError("模型已从本项目移除，请重新选择。");
  const prefix = `engineering-${plan.jobId}:`;
  if (scene.instances.some(item => item.id.startsWith(prefix) || item.modelAssetId === plan.sourceId
    || plan.models.some(model => !model.transform && model.id === item.modelAssetId))) {
    throw new UserFacingError("场景已有这份工程底座，未重复添加。");
  }
  const additions = plan.models.map(({id, label, transform}, index): StandaloneSceneInstance => ({
    id: prefix + index, label: label.trim().slice(0, 80), modelAssetId: id, assetId: null,
    sortOrder: scene.instances.length + index, visible: true, renderMode: transform ? "interactive" : "background",
    animation: defaultStandaloneSceneInstanceAnimation(), appearance: defaultStandaloneSceneInstanceAppearance(),
    transform: transform ?? { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  }));
  return { ...scene, instances: [...scene.instances, ...additions] };
}

// The editor takes an in-memory plan once. The URL contains no model or drawing data.
let pending: { route: string; projectId: string; plan: Placement } | undefined;
export function openEngineeringDraft(projectId: string, plan: Placement) {
  const route = standaloneSceneRoutePath(projectId, "edit") + "?engineering=" + createUuid();
  pending = { route, projectId, plan };
  window.location.hash = route;
}

export function takeEngineeringDraft(projectId: string) {
  const current = pending;
  if (current?.projectId !== projectId || window.location.hash !== current.route) return;
  pending = undefined;
  window.history.replaceState(null, "", standaloneSceneRoutePath(projectId, "edit"));
  return current.plan;
}
