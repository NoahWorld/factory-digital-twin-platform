import { findBuiltinImage } from "../../../../shared/builtin-images";
import { findBuiltinModel } from "../../../../shared/builtin-models";
import { isCanvasIntro, isOpeningTitle } from "../../../../shared/canvas-intro";
import { parseDashboardEmbedProps } from "../../../../shared/dashboard-embed";
import { isOrnamentNodeType, parseOrnamentProps } from "../../../../shared/canvas-ornaments";
import { parseFluids } from "../../../../shared/fluids";
import { isMachineType, parseMachineProps } from "../../../../shared/industrial/registry";
import { parseIotBinding } from "../../../../shared/iot-embed";
import { parsePipeProps, parseStateBinding } from "../../../../shared/process-control";
import { parseRoomAlarms } from "../../../../shared/room-alarms";
import { parseSceneDecorations, sceneDecorationBudget } from "../../../../shared/scene-decorations";
import { STANDALONE_3D_LIMITS, type StandaloneSceneDocument } from "../../../../shared/standalone-3d";
import { parseStaticMap, staticMapBudget } from "../../../../shared/static-map";
import { parseCanvasNodeInteraction, parseTwinActions } from "../../../../shared/twin-actions";
import { isWidgetType, parseWidgetProps } from "../../../../shared/widgets/registry";
import type { ProjectAsset } from "../canvas/assets";
import { standaloneRendererNode } from "../canvas/standalone-renderer-node";
import {
  isBasicNodeType, isCanvasNodeType, isChartNodeType, isDashboardNodeType, isDecorationNodeType, isShapeNodeType,
  parseAssetDetailProps, parseBasicProps, parseChartProps, parseDashboardProps, parseDecorationProps,
  parseModel3DProps, parsePanelFrameProps, parseScene3DProps, parseShapeProps,
  type CanvasNode, type CanvasDocument,
} from "../canvas/types";
import { validEquipment } from "../equipment/schema";
import type { PublicationSnapshot, SnapshotProject } from "../publication-runtime";

export type OfflineVersion = {
  id: string;
  title: string;
  documentRevision: number;
  createdAt: string;
  snapshot: PublicationSnapshot;
};
export type Resource = PublicationSnapshot["resources"][number];
export const builtin = (id: string) => findBuiltinImage(id) ?? findBuiltinModel(id);

export class PackageError extends Error {}
export function check(condition: unknown, message = "工程包中的场景配置无效，请重新导出。"): asserts condition {
  if (!condition) throw new PackageError(message);
}

const text = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 512;
const validId = (v: unknown): v is string => text(v) && !Object.hasOwn(Object.prototype, v) && v !== "prototype";
const dimension = (n: number) => Number.isFinite(n) && n > 0 && n <= 32768;
const privateKey = /password|authorization|credential|secret|token|api[-_]?key|cookie|signedurl|objectkey|datasources|databindings|^headers$|^url$/i;

// Apply to both directions. Runtime data, connection strings and arbitrary asset metadata
// do not belong in a distributable project. Local identifiers for visual bindings may remain.
function sanitize(value: unknown, depth = 0): unknown {
  check(depth <= 50);
  if (Array.isArray(value)) return value.map(v => sanitize(v, depth + 1));
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = Object.create(null);
    for (const [key, v] of Object.entries(value)) {
      check(!["__proto__", "prototype", "constructor"].includes(key));
      if (!privateKey.test(key)) result[key] = sanitize(v, depth + 1);
    }
    return result;
  }
  if (typeof value === "string") {
    check(!/(?:https?|wss?|mqtts?|ftp|jdbc):\/\/|(?:^|\s)Bearer\s+\S+|(?:password|token|secret|api[-_]?key)\s*[=:]\s*\S+/i.test(value),
      "场景文本中包含外部地址或疑似凭据，请移除后重新发布。");
  }
  return value;
}

function validProperties({ type, props }: CanvasNode) {
  if (isWidgetType(type)) return parseWidgetProps(type, props).ok;
  if (isMachineType(type)) return parseMachineProps(type, props).ok;
  if (isOrnamentNodeType(type)) return parseOrnamentProps(type, props).ok;
  if (isChartNodeType(type)) return parseChartProps(type, props).ok;
  if (isShapeNodeType(type)) return parseShapeProps(props, type).ok;
  if (isDecorationNodeType(type)) return parseDecorationProps(type, props).ok;
  if (isDashboardNodeType(type)) return parseDashboardProps(type, props).ok;
  if (isBasicNodeType(type)) return parseBasicProps(type, props).ok;
  if (type === "model-3d") return parseModel3DProps(props).ok;
  if (type === "dashboard-embed") return parseDashboardEmbedProps(props).ok;
  if (type === "panel-frame") return parsePanelFrameProps(props).ok;
  if (type === "scene-3d") return parseScene3DProps(props).ok;
  if (type === "asset-detail") return parseAssetDetailProps(props).ok;
  return type === "process-pipe" && parsePipeProps(props).ok;
}

function portableNode(node: CanvasNode): CanvasNode {
  check(validId(node.id) && isCanvasNodeType(node.type) && [node.x, node.y, node.zIndex].every(Number.isFinite)
    && dimension(node.width) && dimension(node.height) && Array.isArray(node.resourceRefs)
    && node.resourceRefs.length <= 512 && node.resourceRefs.every(validId));
  const { id, x, y, width, height, zIndex, resourceRefs, interaction, iotBinding, stateBinding } = node;
  const props = { ...node.props };
  let type = node.type;
  if (type === "text-link") {
    type = "plain-text";
    delete props.href;
    delete props.underline;
    delete props.openInNewTab;
    Object.assign(props, { scrollMode: "none", scrollDuration: 10 });
  }
  if (type === "dashboard-embed") {
    check(parseDashboardEmbedProps(props).ok, "看板嵌入配置无效");
    props.target = "";
    props.refreshSeconds = 0;
    props.interactive = false;
    props.allowFullscreen = false;
  }
  if (type === "button") props.href = "";
  check(!props.href);
  // Preserve the disconnected state without exporting dataset IDs, fields or sampled values.
  const disconnected = Array.isArray(node.dataBindingRefs) && node.dataBindingRefs.some(ref => typeof ref === "string" && ref.startsWith("dataset:"));
  const copy = { id, type, props, x, y, width, height, zIndex, resourceRefs, interaction, iotBinding, stateBinding,
    dataBindingRefs: disconnected ? ["dataset:offline"] : [] };
  check(validProperties(copy), "部分组件属性不兼容，请在当前版本中保存并重新发布。");
  check(interaction === undefined || parseCanvasNodeInteraction(interaction).ok);
  check(iotBinding === undefined || parseIotBinding(iotBinding, type).ok);
  check(stateBinding === undefined || parseStateBinding(stateBinding).ok);
  return copy;
}

function portableAsset(asset: ProjectAsset, owner: string): ProjectAsset {
  const { id, projectId, assetId, name, assetType, modelNode, createdAt, updatedAt, productId, equipment } = asset;
  check(validId(id) && validId(assetId) && projectId === owner && text(name) && text(assetType));
  check(equipment === undefined || validEquipment(equipment), "设备产品面板配置无效。");
  const { runtimeMode, dataLabel, simulation, metricLabels } = asset.metadata ?? {};
  return { id, projectId, assetId, name, assetType, modelNode, createdAt, updatedAt, productId, equipment,
    metadata: { runtimeMode, dataLabel, simulation, metricLabels } };
}

function canvasDocument(canvas: CanvasDocument): CanvasDocument {
  const { width, height, projectId, revision, theme, nodes, updatedAt } = canvas;
  check(dimension(width) && dimension(height) && Array.isArray(nodes) && nodes.length <= 5000
    && new Set(nodes.map(n => n.id)).size === nodes.length);
  check([theme.backgroundColor, theme.surfaceColor, theme.textColor, theme.accentColor, theme.borderColor]
    .every(color => typeof color === "string" && /^#[a-f\d]{6}$/i.test(color)));
  check((theme.intro === undefined || isCanvasIntro(theme.intro))
    && (theme.introTitle === undefined || isOpeningTitle(theme.introTitle)));
  return { width, height, projectId, revision, theme, updatedAt, nodes: nodes.map(portableNode) };
}

function sceneDocument(scene: StandaloneSceneDocument): StandaloneSceneDocument {
  const { instances, projectId, revision, updatedAt, settings, staticMap, decorations, fluids, roomAlarms, linked2dProjectId } = scene;
  check(Array.isArray(instances) && instances.length <= STANDALONE_3D_LIMITS.maximumInstances
    && new Set(instances.map(i => i.id)).size === instances.length
    && new Set(instances.map(i => i.modelAssetId)).size <= STANDALONE_3D_LIMITS.maximumUniqueModelAssets);
  check(settings && (settings.awakeningTitle === undefined || isOpeningTitle(settings.awakeningTitle)));
  for (const item of instances) {
    check(validId(item.id) && validId(item.modelAssetId)
      && (item.clickActions === undefined || parseTwinActions(item.clickActions).ok)
      && (item.renderMode === "interactive" || item.renderMode === "background"));
  }
  check(parseModel3DProps(standaloneRendererNode(scene).props, STANDALONE_3D_LIMITS.maximumInstances).ok,
    "三维场景的模型或显示参数不兼容。");
  const map = parseStaticMap(staticMap ?? null);
  const extras = parseSceneDecorations(decorations ?? []);
  check(map.ok && extras.ok && parseFluids(fluids ?? []).ok && parseRoomAlarms(roomAlarms ?? []).ok);
  check(instances.length + sceneDecorationBudget(extras.value).instances + staticMapBudget(map.value).instances
    <= STANDALONE_3D_LIMITS.maximumInstances, "模型、装饰和地图的实例数量超过限制。");
  return { instances, projectId, revision, updatedAt, settings, staticMap, decorations, fluids, roomAlarms, linked2dProjectId };
}

// Traverse the same 2D -> embedded scene -> linked 2D graph as the publication service.
// A cycle is normal. Only reachable pages and actually referenced resources are portable.
export function portableVersion(source: OfflineVersion, importing = false): OfflineVersion {
  const { id, title, createdAt, documentRevision, snapshot } = source;
  check(validId(id) && text(title) && text(createdAt) && Number.isSafeInteger(documentRevision));
  const { rootProjectId, projects, resources } = snapshot;
  check(snapshot.schemaVersion === 1 && validId(rootProjectId) && Object.keys(projects).length <= 32
    && Array.isArray(resources) && resources.length <= 512, "工程包版本或项目数量不受支持。");
  const pages: Record<string, SnapshotProject> = Object.create(null);
  const files = new Map<string, Resource>();
  const available = new Map(resources.map(r => [r.id, r]));
  const onlinePages = new Map<string, Set<string>>();
  check(available.size === resources.length, "工程包存在重复资源。");
  const pending = new Set([rootProjectId]);
  const link = (key: unknown, expected: "2d" | "3d") => {
    if (key === undefined || key === null || key === "") return;
    check(validId(key) && projects[key]?.project.projectType === expected, "关联页面缺失或场景类型不符。");
    pending.add(key);
  };
  for (const key of pending) {
    check(Object.hasOwn(projects, key), "找不到入口页面。");
    const { project, document, assets } = projects[key];
    const { projectType, name } = project;
    check(project.id === key && document.projectId === key && text(name)
      && (projectType === "2d" || projectType === "3d") && Array.isArray(assets) && assets.length <= 10000);
    const useFile = (ref: string, expected?: string) => {
      const system = builtin(ref);
      const resource = available.get(ref);
      const kind = findBuiltinImage(ref) ? "image" : "model";
      const file = system ? { id: ref, kind, projectId: "system", byteSize: system.byteSize, sha256: system.sha256 } : resource;
      const online = resource?.source === "online";
      if (online) {
        check(/^online:[a-f0-9]{64}$/.test(ref) && resource.kind === "model" && expected === "model",
          "在线模型标识或引用类型不正确。");
        const owners = onlinePages.get(ref) ?? new Set<string>();
        owners.add(key);
        onlinePages.set(ref, owners);
      } else check(resource?.projectIds === undefined, "仅在线模型可跨项目共用。");
      check(file && validId(ref) && (system || online || file.projectId === key)
        && ["image", "model", "media", "audio", "video"].includes(file.kind) && (!expected || file.kind === expected),
        "引用的资源缺失或与页面不匹配，请检查发布版本。");
      check(Number.isSafeInteger(file.byteSize) && file.byteSize > 0 && file.byteSize <= 150 * 1024 * 1024
        && /^[0-9a-f]{64}$/.test(file.sha256), "资源大小或摘要无效，单个文件上限为 150 MB。");
      if (importing) check(resource && resource.sha256 === file.sha256 && resource.byteSize === file.byteSize
        && resource.kind === file.kind && resource.projectId === file.projectId, "内置资源版本不兼容。");
      files.set(ref, { id: ref, projectId: file.projectId, byteSize: file.byteSize, sha256: file.sha256, kind: file.kind });
    };
    const page = { project: { id: key, name, projectType }, assets: assets.map(a => portableAsset(a, key)) };
    for (const asset of page.assets) if (asset.equipment?.modelId) useFile(asset.equipment.modelId, "model");
    if (projectType === "2d") {
      const canvas = canvasDocument(document as CanvasDocument);
      for (const node of canvas.nodes) {
        if (node.type === "scene-3d") link(node.props.sceneProjectId, "3d");
        const kind = node.type === "model-3d" ? "model" : ["image", "carousel"].includes(node.type) ? "image" : undefined;
        for (const ref of node.resourceRefs) useFile(ref, kind);
        if (node.type === "model-3d" && Array.isArray(node.props.modelInstances))
          for (const instance of node.props.modelInstances) useFile(instance.assetId, "model");
      }
      pages[key] = { ...page, document: canvas };
    } else {
      const scene = sceneDocument(document as StandaloneSceneDocument);
      link(scene.linked2dProjectId, "2d");
      let bytes = 0;
      for (const ref of new Set(scene.instances.map(i => i.modelAssetId))) {
        useFile(ref, "model");
        bytes += files.get(ref)!.byteSize;
      }
      check(bytes <= STANDALONE_3D_LIMITS.maximumUniqueModelBytes, "三维场景的模型总大小超过 150 MB。");
      pages[key] = { ...page, document: scene };
    }
  }
  // Earlier publications only carried the first owner. Derive the complete
  // list from their authorized, reachable pages at export, never on import.
  for (const [ref, owners] of onlinePages) {
    const meta = available.get(ref)!;
    const ids = meta.projectIds;
    check(owners.has(meta.projectId) && (ids === undefined
      ? !importing || owners.size === 1
      : Array.isArray(ids) && ids.length === owners.size && new Set(ids).size === ids.length
        && ids.every(key => owners.has(key))), "在线模型与关联页面不匹配。");
    const file = files.get(ref)!;
    file.source = "online";
    if (owners.size > 1) file.projectIds = [...owners];
  }
  const manifest = [...files.values()];
  check(files.size <= 512 && (!importing || (Object.keys(projects).length === pending.size && files.size === resources.length
    && resources.every((r, index) => r.id === manifest[index].id))), "工程包存在多余或顺序不符的页面、资源。");
  return sanitize({ id, title, createdAt, documentRevision, snapshot: {
    schemaVersion: 1, rootProjectId, projects: pages, resources: manifest,
  } }) as OfflineVersion;
}
