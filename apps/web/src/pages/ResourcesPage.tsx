import { useCanDelete } from "../auth/DeletionPermission";
import { modelCatalog } from "../canvas/model-catalog";
import { ModelFolderSelect } from "../canvas/ModelFolderSelect";
import { ModelAssetThumbnail } from "../canvas/ModelAssetThumbnail";
import { Select } from "../components/Select";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { findBuiltinModel } from "../../../../shared/builtin-models";
import { ApiRequestError, errorMessage, request } from "../api";
import { useNotifications } from "../components/NotificationProvider";
import {
  formatFileSize,
  modelAssetContentUrl,
  modelAssetPath,
  modelAssetsPath,
  type ModelAsset,
  type ModelAssetDeletionResponse,
  type ModelAssetListResponse,
  type ModelAssetUploadResponse,
} from "../canvas/model-assets";
import {
  imageAssetContentUrl,
  imageAssetPath,
  imageAssetsPath,
  type ImageAsset,
  type ImageAssetDeletionResponse,
  type ImageAssetListResponse,
  type ImageAssetUploadResponse,
} from "../canvas/image-assets";
import {
  mediaAssetContentUrl,
  mediaAssetPath,
  mediaAssetsPath,
  type MediaAsset,
  type MediaAssetDeletionResponse,
  type MediaAssetListResponse,
  type MediaAssetUploadResponse,
} from "../canvas/media-assets";
import { Model3DNode } from "../canvas/Model3DNode";
import { createCanvasNode, type CanvasNode } from "../canvas/types";
import {
  sceneBackgroundsPath,
  type SceneBackgroundGenerationRequest,
  type SceneBackgroundGenerationResponse,
} from "../canvas/scene-backgrounds";
import { SceneBackgroundWizard } from "./SceneBackgroundWizard";
import { SiteCaptureWizard } from "./SiteCaptureWizard";
import { EngineeringImportWizard } from "./EngineeringImportWizard";
import {
  SITE_CAPTURE_RELEASED,
  type SceneBackgroundMode,
  type SceneBackgroundMovement,
  type SceneBackgroundQuality,
} from "./scene-background";

export type ResourceProject = {
  id: string;
  name: string;
  projectRole: "owner" | "editor" | "viewer" | null;
};

type ResourcesPageProps = {
  isPlatformAdmin: boolean;
  loadingProjects: boolean;
  projectError: string | null;
  projects: ResourceProject[];
  openSceneFoundation?: boolean;
  onCloseSceneFoundation?: () => void;
};

type ResourceKind = "model" | "image" | "video" | "audio";
type ResourceItem =
  | { kind: "model"; asset: ModelAsset }
  | { kind: "image"; asset: ImageAsset }
  | { kind: "video" | "audio"; asset: MediaAsset };

const readResourceItems = async (projectId: string) => {
  const [models, images, media] = await Promise.all([
    request<ModelAssetListResponse>(modelAssetsPath(projectId)),
    request<ImageAssetListResponse>(imageAssetsPath(projectId)),
    request<MediaAssetListResponse>(mediaAssetsPath(projectId)),
  ]);
  return {
    models,
    otherItems: [
      ...images.imageAssets.map((asset): ResourceItem => ({ kind: "image", asset })),
      ...media.mediaAssets.map((asset): ResourceItem => ({ kind: asset.mediaType, asset })),
    ],
  };
};

const filterLabels: Array<{ id: ResourceKind; label: string }> = [
  { id: "model", label: "3D 模型" },
  { id: "image", label: "图片" },
  { id: "video", label: "视频" },
  { id: "audio", label: "音频" },
];

const kindLabels: Record<ResourceKind, string> = {
  model: "3D 模型",
  image: "图片",
  video: "视频",
  audio: "音频",
};

const formatDate = (value: string): string =>
  new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "medium",
    hour12: false,
  }).format(new Date(value));

const itemName = (item: ResourceItem): string =>
  item.kind === "model"
    ? findBuiltinModel(item.asset.id)?.name ?? item.asset.originalFilename
    : item.asset.originalFilename;

const itemDescription = (item: ResourceItem): string | null =>
  item.kind === "model"
    ? findBuiltinModel(item.asset.id)?.description
      ?? (item.asset.generation
        ? `高清纹理背景 · ${item.asset.generation.imageWidth}×${item.asset.generation.imageHeight} px · ${item.asset.generation.planeWidthMeters.toFixed(2)}×${item.asset.generation.planeHeightMeters.toFixed(2)} 米`
        : null)
    : null;

const contentUrl = (projectId: string, item: ResourceItem): string => {
  if (item.kind === "model") return modelAssetContentUrl(projectId, item.asset.id);
  if (item.kind === "image") return imageAssetContentUrl(projectId, item.asset.id);
  return mediaAssetContentUrl(projectId, item.asset.id);
};

const deletePath = (projectId: string, item: ResourceItem): string => {
  if (item.kind === "model") return modelAssetPath(projectId, item.asset.id);
  if (item.kind === "image") return imageAssetPath(projectId, item.asset.id);
  return mediaAssetPath(projectId, item.asset.id);
};

const previewModelNode = (item: Extract<ResourceItem, { kind: "model" }>): CanvasNode => {
  const node = createCanvasNode("model-3d", 0, 0, 1);
  const builtin = findBuiltinModel(item.asset.id);
  const generatedBackgroundDefaults = item.asset.source === "scene-background"
    ? { autoRotate: false, cameraView: "front" as const, modelScale: 2.2, showGrid: false }
    : {};
  return {
    ...node,
    height: 540,
    width: 960,
    props: { ...node.props, ...(builtin?.defaults ?? {}), ...generatedBackgroundDefaults },
    resourceRefs: [item.asset.id],
  };
};

function ResourceVisual({ item, projectId, onPreview }: { item: ResourceItem; projectId: string; onPreview: () => void }) {
  if (item.kind === "model") {
    return <ModelAssetThumbnail asset={item.asset} name={itemName(item)} onPreview={onPreview} projectId={projectId} variant="card" />;
  }
  if (item.kind === "image") {
    return <img alt="" loading="lazy" src={contentUrl(projectId, item)} />;
  }
  if (item.kind === "video") {
    return <video aria-label={`${itemName(item)} 视频缩略预览`} muted preload="metadata" src={contentUrl(projectId, item)} />;
  }
  return (
    <span className="resource-audio-visual" aria-hidden="true">
      <i /><i /><i /><i /><i /><i /><i /><i /><i />
    </span>
  );
}

function ResourcePreviewDialog({
  item,
  onClose,
  projectId,
}: {
  item: ResourceItem;
  onClose: () => void;
  projectId: string;
}) {
  const modelNode = useMemo(
    () => item.kind === "model" ? previewModelNode(item) : null,
    [item],
  );
  const url = contentUrl(projectId, item);
  return (
    <div aria-modal="true" className="dialog-backdrop resource-preview-backdrop" role="dialog">
      <section className="resource-preview-dialog">
        <header>
          <div>
            <p className="eyebrow">Resource preview</p>
            <h2>{itemName(item)}</h2>
          </div>
          <button aria-label="关闭资源预览" className="dialog-close" onClick={onClose} type="button">×</button>
        </header>
        <div className={`resource-preview-stage is-${item.kind}`}>
          {item.kind === "model" && modelNode ? (
            <Model3DNode
              cameraControlsEnabled
              editable={false}
              interactive
              node={modelNode}
              onSceneNodeSelect={() => undefined}
              projectId={projectId}
              selectedSceneNodePath={null}
            />
          ) : item.kind === "image" ? (
            <img alt={itemName(item)} src={url} />
          ) : item.kind === "video" ? (
            <video autoPlay controls src={url}>当前浏览器无法播放该视频。</video>
          ) : (
            <div className="resource-audio-player">
              <span className="resource-audio-disc" aria-hidden="true">♪</span>
              <strong>{itemName(item)}</strong>
              <audio autoPlay controls src={url}>当前浏览器无法播放该音频。</audio>
            </div>
          )}
        </div>
        <footer>
          <span>{kindLabels[item.kind]} · {item.asset.format.toUpperCase()} · {formatFileSize(item.asset.byteSize)}</span>
          <button className="secondary-button" onClick={onClose} type="button">关闭</button>
        </footer>
      </section>
    </div>
  );
}

function ResourceDeleteDialog({
  item,
  onClose,
  onConfirm,
  submitting,
}: {
  item: ResourceItem;
  onClose: () => void;
  onConfirm: () => void;
  submitting: boolean;
}) {
  const referenceCount = item.asset.usage.count;
  return (
    <div aria-modal="true" className="dialog-backdrop" role="dialog">
      <section className="dialog-card delete-project-dialog resource-delete-dialog">
        <button aria-label="关闭删除确认" className="dialog-close" disabled={submitting} onClick={onClose} type="button">×</button>
        <p className="eyebrow">Delete resource</p>
        <h2>删除“{itemName(item)}”？</h2>
        {referenceCount > 0 ? (
          <div className="resource-delete-warning" role="alert">
            <strong>该资源已被 {referenceCount} 个画布组件关联</strong>
            <p>删除可能导致相关项目内容无法展示，是否确认删除？画布中的资源引用会保留，方便后续定位失效组件。</p>
          </div>
        ) : (
          <p>资源文件及元数据将被永久删除，此操作不可撤销。</p>
        )}
        <div className="dialog-actions">
          <button className="secondary-button" disabled={submitting} onClick={onClose} type="button">取消</button>
          <button className="danger-button" disabled={submitting} onClick={onConfirm} type="button">
            {submitting ? "正在删除…" : referenceCount > 0 ? "仍然删除" : "永久删除"}
          </button>
        </div>
      </section>
    </div>
  );
}

export function ResourcesPage({
  isPlatformAdmin,
  loadingProjects,
  projectError,
  projects,
  openSceneFoundation = false,
  onCloseSceneFoundation,
}: ResourcesPageProps) {
  const notify = useNotifications();
  const canDelete = useCanDelete();
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [filter, setFilter] = useState<ResourceKind>("model");
  const [resources, setResources] = useState<Awaited<ReturnType<typeof readResourceItems>> | null>(null);
  const [folder, setFolder] = useState("");
  const catalog = modelCatalog(resources?.models ?? { modelAssets: [] }, folder);
  const items = [
    ...catalog.choices.map((asset): ResourceItem => ({ kind: "model", asset })),
    ...(resources?.otherItems ?? []),
  ];
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<ResourceItem | null>(null);
  const [deleteItem, setDeleteItem] = useState<ResourceItem | null>(null);
  const [backgroundWizardOpen, setBackgroundWizardOpen] = useState(false);
  const [engineeringWizardOpen, setEngineeringWizardOpen] = useState(false);
  const [captureWizardOpen, setCaptureWizardOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [generatingImageAssetId, setGeneratingImageAssetId] = useState<string | null>(null);
  const [compressingModelAssetId, setCompressingModelAssetId] = useState<string | null>(null);
  const [uploadingKind, setUploadingKind] = useState<ResourceKind | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const importedWizardImages = useRef(new WeakMap<File, ImageAsset>());
  const resourceLoadId = useRef(0);
  const foundationEntryHandled = useRef(false);
  const currentProjectId = useRef(selectedProjectId);
  currentProjectId.current = selectedProjectId;

  useEffect(() => {
    if (projects.length === 0) {
      setSelectedProjectId("");
      return;
    }
    if (!projects.some((project) => project.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  useEffect(() => {
    if (!selectedProjectId) {
      setResources(null);
      return;
    }
    let active = true;
    const loadId = ++resourceLoadId.current;
    setLoading(true);
    setLoadError(null);
    void readResourceItems(selectedProjectId).then((resources) => {
      if (!active || loadId !== resourceLoadId.current) return;
      setResources(resources);
    }).catch((reason) => {
      if (active && loadId === resourceLoadId.current) {
        setLoadError(errorMessage(reason));
      }
    }).finally(() => {
      if (active && loadId === resourceLoadId.current) setLoading(false);
    });
    return () => { active = false; };
  }, [reloadVersion, selectedProjectId]);

  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? null;
  const canEdit = Boolean(selectedProject) && (
    isPlatformAdmin
    || selectedProject?.projectRole === "owner"
    || selectedProject?.projectRole === "editor"
  );
  const filteredItems = items.filter((item) => item.kind === filter);

  useEffect(() => {
    if (!openSceneFoundation) {
      if (foundationEntryHandled.current) {
        setBackgroundWizardOpen(false);
        setEngineeringWizardOpen(false);
        setCaptureWizardOpen(false);
        foundationEntryHandled.current = false;
      }
      return;
    }
    if (foundationEntryHandled.current || loadingProjects || projectError || !canEdit || uploadingKind !== null) return;
    foundationEntryHandled.current = true;
    setPreviewItem(null);
    setDeleteItem(null);
    setBackgroundWizardOpen(true);
  }, [openSceneFoundation, loadingProjects, projectError, canEdit, uploadingKind]);

  const closeSceneFoundation = () => {
    setBackgroundWizardOpen(false);
    setEngineeringWizardOpen(false);
    setCaptureWizardOpen(false);
    onCloseSceneFoundation?.();
  };

  const refreshAfterMutation = async (message: string, tone: "success" | "warning" = "success") => {
    const loadId = currentProjectId.current === selectedProjectId ? ++resourceLoadId.current : null;
    const isCurrentLoad = () => loadId !== null && currentProjectId.current === selectedProjectId && loadId === resourceLoadId.current;
    if (isCurrentLoad()) setLoading(true);
    try {
      const resources = await readResourceItems(selectedProjectId);
      if (isCurrentLoad()) {
        setResources(resources);
        setLoadError(null);
      }
      notify[tone](message);
    } catch (reason) {
      if (isCurrentLoad()) setLoadError(errorMessage(reason));
      notify.warning(`${message}资源列表刷新失败，请刷新页面查看最新结果。`);
      notify.error(reason);
    } finally {
      if (isCurrentLoad()) setLoading(false);
    }
  };

  const generateMeshopt = async (asset: ModelAsset): Promise<void> => {
    if (!selectedProjectId || !canEdit) return;
    setCompressingModelAssetId(asset.id);
    try {
      const result = await request<ModelAssetUploadResponse>(
        `${modelAssetsPath(selectedProjectId)}/${encodeURIComponent(asset.id)}/meshopt-versions`,
        { method: "POST" },
      );
      await refreshAfterMutation(`已生成 Meshopt 压缩版本“${result.modelAsset.originalFilename}”。原模型保留，可在场景中选择新版本。`);
    } catch (reason) {
      notify.error(reason);
    } finally {
      setCompressingModelAssetId(null);
    }
  };

  const uploadImageFile = async (file: File): Promise<ImageAsset> => {
    if (!selectedProjectId) throw new Error("没有选中的项目，无法上传资源。");
    const response = await request<ImageAssetUploadResponse>(
      `${imageAssetsPath(selectedProjectId)}?filename=${encodeURIComponent(file.name)}`,
      {
        method: "POST",
        headers: { "content-type": file.type || "application/octet-stream" },
        body: file,
      },
    );
    return response.imageAsset;
  };

  const uploadAssetFile = async (kind: ResourceKind, file: File): Promise<void> => {
    if (!selectedProjectId) throw new Error("没有选中的项目，无法上传资源。");
    const path = `${kind === "model" ? modelAssetsPath(selectedProjectId)
      : kind === "image" ? imageAssetsPath(selectedProjectId)
        : mediaAssetsPath(selectedProjectId)}?filename=${encodeURIComponent(file.name)}`;
    const options: RequestInit = {
      method: "POST",
      headers: { "content-type": file.type || "application/octet-stream" },
      body: file,
    };
    if (kind === "model") await request<ModelAssetUploadResponse>(path, options);
    else if (kind === "image") await uploadImageFile(file);
    else await request<MediaAssetUploadResponse>(path, options);
  };

  const upload = async (kind: ResourceKind, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !selectedProjectId || !canEdit) return;
    setUploadingKind(kind);
    try {
      await uploadAssetFile(kind, file);
      setFilter(kind);
      await refreshAfterMutation(`${kindLabels[kind]}“${file.name}”已上传。`);
    } catch (reason) {
      notify.error(reason);
    } finally {
      setUploadingKind(null);
    }
  };

  const requestSceneBackground = async (
    sourceImageAssetId: string,
    input: Omit<SceneBackgroundGenerationRequest, "sourceImageAssetId">,
  ) => request<SceneBackgroundGenerationResponse>(sceneBackgroundsPath(selectedProjectId), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...input, sourceImageAssetId }),
  });

  const createSceneBackground = async (input: {
    files: readonly File[];
    knownScaleMeters: number | null;
    mode: SceneBackgroundMode;
    movement: SceneBackgroundMovement;
    name: string;
    quality: SceneBackgroundQuality;
    onProgress?: (progress: { completed: number; total: number; filename: string }) => void;
  }) => {
    if (!selectedProjectId || !canEdit) {
      throw new Error("当前项目不可编辑，无法创建场景底座。");
    }
    if (input.files.length === 0) throw new Error("没有可用的场景底座素材。");

    if (input.mode === "single-image") {
      const file = input.files[0];
      setUploadingKind("image");
      let sourceImage = importedWizardImages.current.get(file) ?? null;
      try {
        if (!sourceImage) {
          sourceImage = await uploadImageFile(file);
          importedWizardImages.current.set(file, sourceImage);
        }
        const response = await requestSceneBackground(sourceImage.id, {
          knownScaleMeters: input.knownScaleMeters,
          movement: input.movement === "free" ? "limited" : input.movement,
          name: input.name,
          quality: input.quality,
        });
        setFilter("model");
        await refreshAfterMutation(`原图“${file.name}”已入库，并生成背景模型“${response.modelAsset.originalFilename}”。`);
      } catch (reason) {
        if (sourceImage) {
          setReloadVersion((value) => value + 1);
          notify.warning("原图已入库，但背景模型尚未生成。可保留素材并重试生成。");
        }
        throw reason;
      } finally {
        setUploadingKind(null);
      }
      return;
    }

    throw new Error("写实漫游必须通过独立任务工作区创建。");
  };

  const generateFromExistingImage = async (asset: ImageAsset) => {
    if (!selectedProjectId || !canEdit || generatingImageAssetId) return;
    const baseName = asset.originalFilename.replace(/\.[^.]+$/u, "").trim();
    setGeneratingImageAssetId(asset.id);
    try {
      const response = await requestSceneBackground(asset.id, {
        knownScaleMeters: null,
        movement: "fixed",
        name: `${baseName || "现场"}背景模型`,
        quality: "balanced",
      });
      setFilter("model");
      await refreshAfterMutation(`已从“${asset.originalFilename}”生成“${response.modelAsset.originalFilename}”。`);
    } catch (reason) {
      notify.error(reason);
    } finally {
      setGeneratingImageAssetId(null);
    }
  };

  const confirmDelete = async () => {
    if (!canDelete || !deleteItem || !selectedProjectId) return;
    setDeleting(true);
    try {
      const confirmation = deleteItem.asset.usage.count > 0 ? "?confirmReferenced=true" : "";
      const path = `${deletePath(selectedProjectId, deleteItem)}${confirmation}`;
      let result: ModelAssetDeletionResponse | ImageAssetDeletionResponse | MediaAssetDeletionResponse;
      if (deleteItem.kind === "model") result = await request<ModelAssetDeletionResponse>(path, { method: "DELETE" });
      else if (deleteItem.kind === "image") result = await request<ImageAssetDeletionResponse>(path, { method: "DELETE" });
      else result = await request<MediaAssetDeletionResponse>(path, { method: "DELETE" });
      setDeleteItem(null);
      await refreshAfterMutation(result.warning
        ? "资源记录已删除，但存储文件未完全清理，请联系管理员处理。"
        : `资源“${itemName(deleteItem)}”已永久删除。`, result.warning ? "warning" : "success");
    } catch (reason) {
      if (reason instanceof ApiRequestError && reason.code === "resource_in_use") {
        setDeleteItem(null);
        setReloadVersion((value) => value + 1);
      }
      notify.error(reason);
    } finally {
      setDeleting(false);
    }
  };

  if (loadingProjects) {
    return <section aria-label="资源库" className="workspace-content"><section className="state-card"><p className="eyebrow">Loading</p><h2>正在加载资源范围…</h2></section></section>;
  }

  return (
    <section aria-label="资源库" className="workspace-content resource-library" id="resources">
      <section aria-labelledby="scene-foundation-banner-title" className="scene-foundation-banner">
        <div className="scene-foundation-banner-copy">
          <div className="scene-foundation-banner-label"><span aria-hidden="true">✦</span> 工程模型转换</div>
          <h2 id="scene-foundation-banner-title">AI 场景底座</h2>
          <p className="scene-foundation-banner-lead">把工程图纸，变成三维场景。</p>
          <p>导入 IFC / DXF，确认建模参数，后台生成 GLB，直接入库用于场景搭建。</p>
        </div>
        <div aria-label="BIM IFC、CAD DXF 转为 GLB 三维模型" className="scene-foundation-banner-flow">
          <div className="scene-foundation-banner-inputs"><span><b>BIM</b> IFC</span><span><b>CAD</b> DXF</span></div>
          <span aria-hidden="true" className="scene-foundation-banner-arrow">→</span>
          <div className="scene-foundation-banner-output">
            <svg aria-hidden="true" viewBox="0 0 64 64" fill="none"><path d="M32 5 57 19 32 34 7 19 32 5Z"/><path d="M7 19v27l25 14 25-14V19M32 34v26M20 12l25 14v27M44 12 20 27v26"/></svg>
            <span><b>GLB</b> 三维模型</span>
          </div>
        </div>
        <div className="scene-foundation-banner-action">
          <button
            aria-label="AI 场景底座，进入功能中心"
            className="primary-button scene-foundation-banner-button"
            disabled={!canEdit || Boolean(projectError) || uploadingKind !== null}
            onClick={() => {
              setPreviewItem(null);
              setDeleteItem(null);
              setBackgroundWizardOpen(true);
            }}
            type="button"
          >进入功能中心 <span aria-hidden="true">↗</span></button>
          <p>{projectError ? "项目加载失败，请先恢复项目访问。" : !selectedProject ? "先创建或加入项目，再开始转换。" : !canEdit ? "当前项目为只读，请选择可编辑的项目。" : uploadingKind !== null ? "正在上传文件，请稍候。" : "先了解文件要求，再开始创建。"}</p>
          {!projectError && projects.length === 0 ? <a href="#/projects">前往项目 →</a> : null}
        </div>
      </section>
      {projects.length > 0 ? (
        <div className="resource-scope-toolbar">
          <label className="resource-project-select">
            <span>资源所属项目</span>
            <Select value={selectedProjectId} onValueChange={(value) => {
              setSelectedProjectId(value);
              setFolder("");
              setResources(null);
              setPreviewItem(null);
              setDeleteItem(null);
              setBackgroundWizardOpen(false);
              setEngineeringWizardOpen(false);
              setCaptureWizardOpen(false);
            }}>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </Select>
          </label>
          {filter === "model" && catalog.folders.length > 0 ? (
            <label className="resource-project-select">
              <span>线上模型目录</span>
              <ModelFolderSelect catalog={catalog} onChange={setFolder} />
            </label>
          ) : null}
        </div>
      ) : null}

      {projectError ? <section className="state-card error-state"><h2>项目范围加载失败</h2><p>{projectError}</p></section> : null}
      {!projectError && projects.length === 0 ? (
        <section className="empty-projects"><div className="empty-icon">◇</div><h2>还没有可用项目</h2><p>资源按项目隔离，请先创建或加入一个项目。</p></section>
      ) : null}

      {selectedProject ? (
        <>
          <div className="resource-toolbar">
            <div aria-label="资源类型筛选" className="resource-filters" role="group">
              {filterLabels.map((option) => (
                <button
                  aria-pressed={filter === option.id}
                  className={filter === option.id ? "is-active" : ""}
                  key={option.id}
                  onClick={() => setFilter(option.id)}
                  type="button"
                >
                  {option.label}
                  <span>{option.id === "model" ? catalog.total : items.filter((item) => item.kind === option.id).length}</span>
                </button>
              ))}
            </div>
            <div className="resource-upload-actions">
              {([
                ["model", "上传模型", ".glb,.gltf"],
                ["image", "上传图片", ".png,.jpg,.jpeg,.webp"],
                ["video", "上传视频", ".mp4,.webm"],
                ["audio", "上传音频", ".mp3,.wav,.ogg,.m4a,.aac"],
              ] as const).filter(([kind]) => kind !== "model" || (resources && !catalog.online)).map(([kind, label, accept]) => (
                <label className={`secondary-button ${!canEdit || uploadingKind !== null ? "is-disabled" : ""}`} key={kind}>
                  <span>{uploadingKind === kind ? "上传中…" : label}</span>
                  <input
                    accept={accept}
                    disabled={!canEdit || uploadingKind !== null}
                    onChange={(event) => void upload(kind, event)}
                    type="file"
                  />
                </label>
              ))}
            </div>
          </div>

          {!canEdit ? <p className="resource-readonly-note">当前项目为只读权限，可以浏览和预览资源，但不能上传或删除。</p> : null}
          {loadError ? <section className="state-card error-state"><h2>资源加载失败</h2><p>{loadError}</p></section> : null}
          {loading ? <section className="state-card"><p className="eyebrow">Loading</p><h2>正在加载资源…</h2></section> : null}

          {resources && !loading && !loadError && filteredItems.length === 0 && (filter === "model" && catalog.online ? (
            catalog.error ? <section className="state-card error-state" role="alert"><h2>{catalog.error}</h2>
              <button className="secondary-button" type="button" onClick={() => setReloadVersion((value) => value + 1)}>重新加载</button>
            </section> : <section className="resource-empty"><h2>线上模型目录为空</h2></section>
          ) : (
            <section className="resource-empty"><span aria-hidden="true">＋</span><h2>当前分类还没有资源</h2><p>{canEdit ? "可从右上角上传本地文件。" : "当前项目尚未提供此类资源。"}</p></section>
          ))}

          {!loading && !loadError && filteredItems.length > 0 ? (
            <div aria-label="资源列表" className="resource-grid">
              {filteredItems.map((item) => {
                const systemResource = item.asset.source === "system";
                const onlineModel = item.kind === "model" && item.asset.source === "online";
                return (
                  <article className="resource-card" key={`${item.kind}:${item.asset.id}`}>
                    {item.kind === "model" ? <ResourceVisual item={item} projectId={selectedProjectId} onPreview={() => setPreviewItem(item)} /> : <button className="resource-card-preview" onClick={() => setPreviewItem(item)} type="button">
                      <ResourceVisual item={item} projectId={selectedProjectId} onPreview={() => setPreviewItem(item)} />
                      <span className="resource-preview-hint">点击预览</span>
                    </button>}
                    <div className="resource-card-body">
                      <div className="resource-card-tags">
                        <span>{kindLabels[item.kind]}</span>
                        {onlineModel
                          ? <span className="is-system">{item.asset.onlineFolder || "线上模型"}</span>
                          : systemResource
                          ? <span className="is-system">系统内置</span>
                          : item.kind === "model" && item.asset.source === "scene-background"
                            ? <span className="is-generated">场景生成</span>
                            : <span>项目上传</span>}
                        {item.asset.usage.count > 0 ? <span className="is-used">已关联 {item.asset.usage.count}</span> : null}
                        {item.kind === "model" && item.asset.compression ? <span className="is-generated">Meshopt 压缩版</span> : null}
                      </div>
                      <h2 title={itemName(item)}>{itemName(item)}</h2>
                      {itemDescription(item) ? <p>{itemDescription(item)}</p> : null}
                      <dl>
                        <div><dt>格式</dt><dd>{item.asset.format.toUpperCase()}</dd></div>
                        <div><dt>大小</dt><dd>{formatFileSize(item.asset.byteSize)}</dd></div>
                        <div><dt>添加日期</dt><dd>{formatDate(item.asset.createdAt)}</dd></div>
                        {item.kind === "model" && item.asset.compression ? <div><dt>原模型</dt><dd title={item.asset.sourceModelAssetId ?? ""}>{items.find((candidate) => candidate.kind === "model" && candidate.asset.id === item.asset.sourceModelAssetId)?.asset.originalFilename ?? item.asset.sourceModelAssetId}</dd></div> : null}
                      </dl>
                      <footer>
                        <button className="secondary-button" onClick={() => setPreviewItem(item)} type="button">预览</button>
                        {item.kind === "model" && canEdit && !systemResource && !onlineModel && !item.asset.compression ? (
                          <button className="secondary-button" disabled={compressingModelAssetId !== null}
                            onClick={() => void generateMeshopt(item.asset)} type="button">
                            {compressingModelAssetId === item.asset.id ? "压缩中…" : "生成 Meshopt 版本"}
                          </button>
                        ) : null}
                        {item.kind === "image" && canEdit ? (
                          <button
                            className="secondary-button"
                            disabled={generatingImageAssetId !== null}
                            onClick={() => void generateFromExistingImage(item.asset)}
                            type="button"
                          >
                            {generatingImageAssetId === item.asset.id ? "生成中…" : "生成背景"}
                          </button>
                        ) : null}
                        {!onlineModel ? <button
                          className="resource-delete-button"
                          disabled={systemResource || !canEdit || !canDelete}
                          onClick={() => setDeleteItem(item)}
                          title={systemResource ? "系统内置资源不可删除" : !canEdit ? "当前项目为只读权限" : !canDelete ? "当前账号不能删除已保存的资源" : "删除资源"}
                          type="button"
                        >
                          {systemResource ? "系统资源不可删除" : "删除"}
                        </button> : null}
                      </footer>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
        </>
      ) : null}

      {previewItem && selectedProjectId ? <ResourcePreviewDialog item={previewItem} onClose={() => setPreviewItem(null)} projectId={selectedProjectId} /> : null}
      {deleteItem ? <ResourceDeleteDialog item={deleteItem} onClose={() => setDeleteItem(null)} onConfirm={() => void confirmDelete()} submitting={deleting} /> : null}
      {selectedProject && canEdit ? <EngineeringImportWizard
        key={`engineering-${selectedProject.id}`}
        open={engineeringWizardOpen}
        projectId={selectedProject.id}
        projectName={selectedProject.name}
        onClose={closeSceneFoundation}
        onBack={() => { setEngineeringWizardOpen(false); setBackgroundWizardOpen(true); }}
        onCompleted={() => { setFilter("model"); setReloadVersion((value) => value + 1); }}
        onPreview={(asset) => { closeSceneFoundation(); setPreviewItem({ kind: "model", asset }); }}
      /> : null}
      {SITE_CAPTURE_RELEASED && selectedProject && canEdit ? <SiteCaptureWizard key={`capture-${selectedProject.id}`} open={captureWizardOpen} projectId={selectedProject.id} projectName={selectedProject.name} onClose={closeSceneFoundation} onBack={() => { setCaptureWizardOpen(false); setBackgroundWizardOpen(true); }} /> : null}
      {backgroundWizardOpen && selectedProject && canEdit ? (
        <SceneBackgroundWizard
          onClose={closeSceneFoundation}
          onCreate={createSceneBackground}
          onCapture={() => { setBackgroundWizardOpen(false); setCaptureWizardOpen(true); }}
          onEngineering={() => { setBackgroundWizardOpen(false); setEngineeringWizardOpen(true); }}
          projectName={selectedProject.name}
        />
      ) : null}
    </section>
  );
}
