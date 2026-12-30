import type { PlantPlayback } from "../../../../shared/plant-playback";
import { PanelNode, PanelSessions } from "../plant-panels/Playback";
import { useCanvasIntro } from "./CanvasIntro";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import { useComponentFunctions } from "./useComponentFunctions";
import { BasicNode } from "./BasicNode";
import { ProcessPipe } from "./ProcessPipe";
import { useDatasetRuntime } from "../datasets/useDatasetRuntime";
import type { DatasetDisplay } from "../datasets/projection";
import "../datasets/binding.css";
import { IotPointUnavailable } from "./IotPointUnavailable";
import type { IotRuntimeNode } from "./iot-runtime";
import "./iot-embed.css";
import { ChartNode } from "./ChartNode";
import { DashboardNode } from "./DashboardNode";
import { DecorationNode } from "./DecorationNode";
import { EmbeddedSceneNode, type EmbeddedSceneRuntimeSelection } from "./EmbeddedSceneNode";
import { buildSnapTargets, resizeCanvasNode, snapNodePosition, type ResizeDirection, type SnapTargets, type SnappedPosition } from "./geometry";
import { Model3DNode } from "./Model3DNode";
import type { ModelSceneSnapshot } from "./model-scene";
import { DashboardEmbedNode, type DashboardScope } from "./DashboardEmbedNode";
import { PanelFrameNode } from "./PanelFrameNode";
import { RuntimeAssetDetailNode } from "./RuntimeAssetDetailNode";
import { ShapeNode } from "./ShapeNode";
import { isMachineType } from "../../../../shared/industrial/registry";
import { WidgetNode, WidgetSession } from "./widgets/WidgetNode";
import { isWidgetType } from "../../../../shared/widgets/registry";
import { MachineNode } from "./industrial/MachineNode";
import { OrnamentNode } from "./OrnamentNode";
import { isOrnamentNodeType } from "../../../../shared/canvas-ornaments";
import type { RuntimeAssetConnection } from "../runtime-state";
import type { ProjectAsset } from "./assets";
import type { TwinAction } from "../../../../shared/twin-actions";
import { canvasViewportScale, isOverlayNode, isRuntimeNodeVisible, projectRuntimeNode, runtimeControlNodeTypes, runtimeNodeCapturesPointer, runtimeNodeModelSelected, type RuntimeModelSelection } from "./runtime-projection";
import { CANVAS_DRAG_TYPE, defaultNodeSizes, isAssetDetailNodeType, isBasicNodeType, isCanvasNodeType, isDashboardNodeType, isDecorationNodeType, isModel3DNodeType, isPanelFrameNodeType, isScene3DNodeType, isShapeNodeType, type CanvasDocument, type CanvasNode, type CanvasNodeType, type ModelNodeAppearance } from "./types";

type ActiveDrag = {
  kind: "drag";
  node: CanvasNode;
  element: HTMLDivElement;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  latestClientX: number;
  latestClientY: number;
  targets: SnapTargets;
  snapped: SnappedPosition;
};

type ActiveResize = {
  kind: "resize";
  node: CanvasNode;
  element: HTMLDivElement;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  latestClientX: number;
  latestClientY: number;
  direction: ResizeDirection;
  resizedNode: CanvasNode;
};

type ActiveInteraction = ActiveDrag | ActiveResize;

type CanvasNodeViewProps = {
  dashboardScope: DashboardScope;
  dataset?: DatasetDisplay;
  stateColor?: string;
  stateLabel?: string;
  iotUnavailable?: string | null;
  previewMode: boolean;
  overlay: boolean;
  editable: boolean;
  runtimeControlsEnabled: boolean;
  embeddedSceneSelection: EmbeddedSceneRuntimeSelection | null;
  modelInteractionEnabled: boolean;
  node: CanvasNode;
  onEmbeddedSceneSelectionChange: (selection: EmbeddedSceneRuntimeSelection | null) => void;
  onEmbeddedSceneActions?: (selection: EmbeddedSceneRuntimeSelection, actions: TwinAction[]) => void;
  onNodeActions?: (node: CanvasNode) => void;
  modelFocusRequest?: { projectId: string; instanceId: string; requestId: string } | null;
  onModelSceneChange?: (canvasNodeId: string, snapshot: ModelSceneSnapshot | null) => void;
  onModelSceneNodeSelect: (canvasNodeId: string, sceneNodePath: string | null) => void;
  projectId: string;
  runtimeAsset: ProjectAsset | null;
  runtimeAssetConnection: RuntimeAssetConnection | undefined;
  runtimeAssetError: string | null;
  runtimeAssetLoading: boolean;
  runtimeAppearanceOverrides: Record<string, ModelNodeAppearance>;
  selected: boolean;
  runtimeModelSelected?: boolean;
  selectedModelSceneNodePath: string | null;
  renderZIndex: number;
  onSelectNode: (nodeId: string | null) => void;
  onNodeChange: (node: CanvasNode) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>, node: CanvasNode) => void;
  onResizePointerDown: (event: ReactPointerEvent<HTMLButtonElement>, node: CanvasNode, direction: ResizeDirection) => void;
};

const resizeHandles: Array<{ direction: ResizeDirection; label: string }> = [
  { direction: "north-west", label: "从左上角调整组件大小" },
  { direction: "north-east", label: "从右上角调整组件大小" },
  { direction: "south-east", label: "从右下角调整组件大小" },
  { direction: "south-west", label: "从左下角调整组件大小" },
];

const hasGeometryChanged = (previous: CanvasNode, next: CanvasNode) => (
  previous.x !== next.x
  || previous.y !== next.y
  || previous.width !== next.width
  || previous.height !== next.height
);

const ignoreEmbeddedSceneSelection = () => undefined;

const CanvasNodeView = memo(function CanvasNodeView({ onSelectNode, onNodeChange, dashboardScope, dataset, stateColor, stateLabel, iotUnavailable, editable, overlay, previewMode, runtimeControlsEnabled, embeddedSceneSelection, modelInteractionEnabled, node, onEmbeddedSceneSelectionChange, onEmbeddedSceneActions, onNodeActions, modelFocusRequest, onModelSceneChange, onModelSceneNodeSelect, projectId, renderZIndex, runtimeAppearanceOverrides, runtimeAsset, runtimeAssetConnection, runtimeAssetError, runtimeAssetLoading, selected, runtimeModelSelected, selectedModelSceneNodePath, onPointerDown, onResizePointerDown }: CanvasNodeViewProps) {
  const actionable = previewMode && runtimeControlsEnabled && !editable && (node.interaction?.clickActions.length ?? 0) > 0 && node.props.disabled !== true;
  const keyboardAction = actionable && !runtimeControlNodeTypes.has(node.type);
  return (
    <div
      aria-label={`${node.type} 组件`}
      className={`canvas-node${isMachineType(node.type) ? " is-machine" : ""}${isOrnamentNodeType(node.type) ? " is-ornament" : ""}${isShapeNodeType(node.type) ? " is-shape" : ""}${isDecorationNodeType(node.type) ? " is-decoration" : ""}${isPanelFrameNodeType(node.type) ? " is-panel-frame" : ""}${isDashboardNodeType(node.type) ? " is-dashboard" : ""}${isBasicNodeType(node.type) ? " is-basic" : ""}${isModel3DNodeType(node.type) ? " is-model-3d" : ""}${isScene3DNodeType(node.type) ? " is-scene-3d" : ""}${isAssetDetailNodeType(node.type) ? " is-asset-detail" : ""}${selected ? " is-selected" : ""}${runtimeModelSelected ? " is-runtime-model-selected" : ""}${editable ? " is-editable" : ""}`}
      data-node-id={node.id}
      data-runtime-interactive={runtimeNodeCapturesPointer(node) || undefined}
      onClickCapture={actionable ? (event) => {
        // Portal menus belong to their control, not to the node's click action.
        if (event.currentTarget.contains(event.target as Node) && !(event.target as Element).closest?.("[data-embed-actions]")) onNodeActions?.(node);
      } : undefined}
      onKeyDown={keyboardAction ? (event) => {
        if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onNodeActions?.(node);
      } : undefined}
      onPointerDownCapture={editable && node.type === "plant-panel" && node.props.part === "animation" ? event => {
        // Claim placement before OrbitControls sees the native canvas event.
        if (event.button !== 0 || event.altKey || !(event.target instanceof HTMLCanvasElement)) return;
        event.stopPropagation();
        onPointerDown(event, node);
      } : undefined}
      onPointerDown={editable ? (event) => onPointerDown(event, node) : undefined}
      role={keyboardAction ? "button" : "group"}
      aria-pressed={keyboardAction ? runtimeModelSelected : undefined}
      tabIndex={keyboardAction ? 0 : undefined}
      style={{ height: node.height, transform: `translate3d(${node.x}px, ${node.y}px, 0)`, width: node.width, zIndex: renderZIndex, pointerEvents: overlay ? runtimeNodeCapturesPointer(node) ? "auto" : "none" : undefined, cursor: actionable ? "pointer" : undefined }}
    >
      {dataset?.message ? <IotPointUnavailable node={node} message={dataset.message} /> : iotUnavailable ? <IotPointUnavailable node={node} message={iotUnavailable} /> : isWidgetType(node.type) ? <WidgetNode node={node} interactive={previewMode && runtimeControlsEnabled && !editable} /> : isMachineType(node.type) ? <MachineNode node={node} live={previewMode && runtimeControlsEnabled && !!node.iotBinding} still={previewMode && !runtimeControlsEnabled} /> : isOrnamentNodeType(node.type) ? <OrnamentNode node={node} /> : isShapeNodeType(node.type)
        ? <ShapeNode node={node} />
        : isDecorationNodeType(node.type)
          ? <DecorationNode node={node} />
          : node.type === "plant-panel"
            ? <PanelNode node={node} interactive={previewMode && runtimeControlsEnabled && !editable} workspace={dashboardScope==="workspace"}
                editor={!previewMode && node.props.part === "animation"
                  ? { node, enabled: editable, change: onNodeChange, select: () => onSelectNode(node.id) } : undefined}/>
          : node.type === "dashboard-embed"
            ? <DashboardEmbedNode node={node} projectId={projectId} scope={dashboardScope}
                running={previewMode && runtimeControlsEnabled && !editable}
                connection={runtimeAssetConnection} />
          : isPanelFrameNodeType(node.type)
            ? <PanelFrameNode node={node} />
          : isDashboardNodeType(node.type)
            ? <DashboardNode node={dataset?.node ?? node} />
          : isBasicNodeType(node.type)
            ? <BasicNode editable={editable || !previewMode || !runtimeControlsEnabled} node={node} projectId={projectId} runtimeModelSelected={runtimeModelSelected} />
          : isScene3DNodeType(node.type)
            ? (
                <EmbeddedSceneNode
                  editable={editable}
                  interactive={previewMode && runtimeControlsEnabled && modelInteractionEnabled}
                  node={node}
                  onSelectionChange={onEmbeddedSceneSelectionChange}
                  onActions={onEmbeddedSceneActions}
                  modelFocusRequest={modelFocusRequest}
                  selectedInstanceId={embeddedSceneSelection?.canvasNodeId === node.id ? embeddedSceneSelection.instanceId : null}
                />
              )
          : isAssetDetailNodeType(node.type)
            ? (
                <RuntimeAssetDetailNode
                  asset={runtimeAsset}
                  connection={runtimeAssetConnection}
                  editable={editable}
                  error={runtimeAssetError}
                  loading={runtimeAssetLoading}
                  node={node}
                />
              )
          : isModel3DNodeType(node.type)
            ? (
                <Model3DNode
                  editable={editable}
                  runtimeControlsEnabled={runtimeControlsEnabled}
                  interactive={modelInteractionEnabled}
                  node={node}
                  onSceneChange={onModelSceneChange}
                  onSceneNodeSelect={onModelSceneNodeSelect}
                  projectId={projectId}
                  runtimeAppearanceOverrides={runtimeAppearanceOverrides}
                  selectionStyle={editable ? "editor" : "runtime"}
                  selectedSceneNodePath={selectedModelSceneNodePath}
                />
              )
            : <ChartNode node={dataset?.node ?? node} />}
      {dataset?.note && <span className="dataset-limit-note">{dataset.note}</span>}
      {stateLabel ? <span className="process-state-badge" style={{ borderColor: stateColor }}>{stateLabel}</span> : null}
      {editable && selected ? resizeHandles.map(({ direction, label }) => (
        <button
          aria-label={label}
          className={`canvas-resize-handle is-${direction}`}
          key={direction}
          onPointerDown={(event) => onResizePointerDown(event, node, direction)}
          type="button"
        />
      )) : null}
    </div>
  );
});

type CanvasSurfaceProps = {
  dashboardScope?: DashboardScope;
  datasetMode?: "disabled" | "edit" | "preview";
  datasetGeneration?: number;
  functionSourcesEnabled?: boolean;
  introReplay?: number;
  introProjectName?: string;
  iotRuntimeNodes?: Record<string, IotRuntimeNode>;
  previewMode?: boolean;
  children?: ReactNode;
  presentation?: "canvas" | "overlay" | "viewport";
  document: CanvasDocument;
  editable: boolean;
  runtimeControlsEnabled?: boolean;
  runtimeSelection?: RuntimeModelSelection;
  embeddedSceneSelection?: EmbeddedSceneRuntimeSelection | null;
  modelInteractionEnabled?: boolean;
  selectedNodeId: string | null;
  onCreateNode: (type: CanvasNodeType, x: number, y: number) => void;
  onEmbeddedSceneSelectionChange?: (selection: EmbeddedSceneRuntimeSelection | null) => void;
  onEmbeddedSceneActions?: (selection: EmbeddedSceneRuntimeSelection, actions: TwinAction[]) => void;
  onNodeActions?: (node: CanvasNode) => void;
  modelFocusRequest?: { projectId: string; instanceId: string; requestId: string } | null;
  onModelSceneChange?: (canvasNodeId: string, snapshot: ModelSceneSnapshot | null) => void;
  onModelSceneNodeSelect: (canvasNodeId: string, sceneNodePath: string | null) => void;
  onNodeChange: (node: CanvasNode) => void;
  onSelectNode: (nodeId: string | null) => void;
  runtimeAsset?: ProjectAsset | null;
  runtimeAssetConnection?: RuntimeAssetConnection;
  runtimeAssetError?: string | null;
  runtimeAssetLoading?: boolean;
  runtimeAppearanceOverrides?: Record<string, ModelNodeAppearance>;
  runtimeNodeVisibility?: Record<string, boolean>;
  runtimeTextOverrides?: Record<string, string>;
  selectedModelSceneNodePath: string | null;
};

const isCanvasBackdropNode = (node: CanvasNode, document: CanvasDocument) => (
  node.type === "rectangle"
  && node.x <= 0
  && node.y <= 0
  && node.width >= document.width
  && node.height >= document.height
);

const defaultVisibility: Record<string, boolean> = {};

export function CanvasSurface({ dashboardScope = "static", datasetMode = "disabled", datasetGeneration, functionSourcesEnabled = false, introProjectName, introReplay = 0, iotRuntimeNodes = {}, children, document, editable, previewMode = !editable, presentation = "canvas", runtimeControlsEnabled = true, runtimeSelection = null, embeddedSceneSelection = null, modelInteractionEnabled = false, selectedNodeId, selectedModelSceneNodePath, onCreateNode, onEmbeddedSceneSelectionChange = ignoreEmbeddedSceneSelection, onEmbeddedSceneActions, onNodeActions, modelFocusRequest, onModelSceneChange, onModelSceneNodeSelect, onNodeChange, onSelectNode, runtimeAppearanceOverrides = {}, runtimeNodeVisibility = defaultVisibility, runtimeTextOverrides = {}, runtimeAsset = null, runtimeAssetConnection, runtimeAssetError = null, runtimeAssetLoading = false }: CanvasSurfaceProps) {
  const overlay = presentation === "overlay";
  const fitViewport = presentation === "viewport";
  const viewportRef = useRef<HTMLDivElement>(null);
  const pipeDiagnosticsRef = useRef<HTMLElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const playbackControls = useCanvasIntro(surfaceRef, document, previewMode && runtimeControlsEnabled && !overlay, introReplay, introProjectName);
  const trial = Boolean(playbackControls) && !previewMode;
  const verticalGuideRef = useRef<HTMLDivElement>(null);
  const horizontalGuideRef = useRef<HTMLDivElement>(null);
  const activeInteractionRef = useRef<ActiveInteraction | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const scaleRef = useRef(1);
  const [scale, setScale] = useState(1);
  const [movingNode, setMovingNode] = useState<CanvasNode | null>(null);
  const visibleNodes = useMemo(() => document.nodes.filter(node =>
    (!overlay || isOverlayNode(node)) && (!previewMode || isRuntimeNodeVisible(node, runtimeNodeVisibility))),
  [document.nodes, overlay, previewMode, runtimeNodeVisibility]);
  const datasetDisplay = useDatasetRuntime(visibleNodes, document.projectId, datasetMode, datasetGeneration);
  const functions = useComponentFunctions(visibleNodes, document.projectId, previewMode && runtimeControlsEnabled && !editable,
    functionSourcesEnabled && dashboardScope === "workspace" && datasetMode === "preview", datasetDisplay, iotRuntimeNodes);
  const pipeDocument = functions.size
    ? { ...document, nodes: document.nodes.map(n => functions.get(n.id)?.node ?? n) }
    : document;
  const pipeErrors = previewMode ? document.nodes.filter(node => node.type === "process-pipe" && (!overlay || isOverlayNode(node)) && isRuntimeNodeVisible(node, runtimeNodeVisibility) && iotRuntimeNodes[node.id]?.unavailable).map(node => ({ id: node.id, label: String(node.props.label), message: iotRuntimeNodes[node.id].unavailable })) : [];
  const hasPipeErrors = pipeErrors.length > 0;
  const surfaceStyle = {
    "--canvas-theme-accent": document.theme.accentColor,
    "--canvas-theme-background": document.theme.backgroundColor,
    "--canvas-theme-border": document.theme.borderColor,
    "--canvas-theme-glow": document.theme.glowIntensity,
    "--canvas-theme-panel-radius": `${document.theme.panelRadius}px`,
    "--canvas-theme-surface": document.theme.surfaceColor,
    "--canvas-theme-text": document.theme.textColor,
    backgroundColor: overlay ? "transparent" : document.theme.backgroundColor,
    pointerEvents: overlay ? "none" : undefined,
    height: document.height,
    transform: `scale(${scale})`,
    width: document.width,
  } as CSSProperties;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const updateScale = () => {
      const fullscreenElement = globalThis.document.fullscreenElement;
      const isFullscreen = fullscreenElement === viewport || (overlay && fullscreenElement !== null && fullscreenElement.contains(viewport));
      // A dashboard must keep its authored edges visible, including in native fullscreen.
      const scaleMode = fitViewport ? "contain" : isFullscreen ? "cover" : overlay ? "contain" : "editor";
      const diagnosticsHeight = pipeDiagnosticsRef.current ? pipeDiagnosticsRef.current.offsetHeight + 12 : 0;
      const nextScale = canvasViewportScale(viewport.clientWidth, Math.max(1, viewport.clientHeight - diagnosticsHeight - (trial ? 56 : 0)), document.width, document.height, scaleMode);
      scaleRef.current = nextScale;
      setScale(nextScale);
    };

    const observer = new ResizeObserver(updateScale);
    observer.observe(viewport);
    if (pipeDiagnosticsRef.current) observer.observe(pipeDiagnosticsRef.current);
    globalThis.document.addEventListener("fullscreenchange", updateScale);
    updateScale();
    return () => {
      observer.disconnect();
      globalThis.document.removeEventListener("fullscreenchange", updateScale);
    };
  }, [document.height, document.width, fitViewport, overlay, hasPipeErrors, trial]);

  const hideGuides = useCallback(() => {
    if (verticalGuideRef.current) verticalGuideRef.current.style.display = "none";
    if (horizontalGuideRef.current) horizontalGuideRef.current.style.display = "none";
  }, []);

  const renderActiveInteraction = useCallback((): CanvasNode | null => {
    const active = activeInteractionRef.current;
    if (!active) return null;

    const deltaX = (active.latestClientX - active.startClientX) / scaleRef.current;
    const deltaY = (active.latestClientY - active.startClientY) / scaleRef.current;

    if (active.kind === "resize") {
      const resizedNode = resizeCanvasNode(active.node, active.direction, deltaX, deltaY, document.width, document.height);
      active.resizedNode = resizedNode;
      active.element.style.width = `${resizedNode.width}px`;
      active.element.style.height = `${resizedNode.height}px`;
      active.element.style.transform = `translate3d(${resizedNode.x}px, ${resizedNode.y}px, 0)`;
      setMovingNode(resizedNode);
      return resizedNode;
    }

    const rawX = active.node.x + deltaX;
    const rawY = active.node.y + deltaY;
    const snapped = snapNodePosition(rawX, rawY, active.node, active.targets, document.width, document.height);
    active.snapped = snapped;
    active.element.style.transform = `translate3d(${snapped.x}px, ${snapped.y}px, 0)`;
    setMovingNode({ ...active.node, x: snapped.x, y: snapped.y });

    if (verticalGuideRef.current) {
      verticalGuideRef.current.style.display = snapped.verticalGuide === null ? "none" : "block";
      verticalGuideRef.current.style.transform = `translateX(${snapped.verticalGuide ?? 0}px)`;
    }
    if (horizontalGuideRef.current) {
      horizontalGuideRef.current.style.display = snapped.horizontalGuide === null ? "none" : "block";
      horizontalGuideRef.current.style.transform = `translateY(${snapped.horizontalGuide ?? 0}px)`;
    }
    return { ...active.node, x: snapped.x, y: snapped.y };
  }, [document.height, document.width]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const active = activeInteractionRef.current;
      if (!active || active.pointerId !== event.pointerId) return;
      active.latestClientX = event.clientX;
      active.latestClientY = event.clientY;
      if (animationFrameRef.current === null) {
        animationFrameRef.current = requestAnimationFrame(() => {
          animationFrameRef.current = null;
          renderActiveInteraction();
        });
      }
    };

    const finishPointer = (event: PointerEvent) => {
      const active = activeInteractionRef.current;
      if (!active || active.pointerId !== event.pointerId) return;
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      active.latestClientX = event.clientX;
      active.latestClientY = event.clientY;
      const changedNode = renderActiveInteraction() ?? (active.kind === "drag"
        ? { ...active.node, x: active.snapped.x, y: active.snapped.y }
        : active.resizedNode);
      active.element.classList.remove("is-dragging", "is-resizing");
      activeInteractionRef.current = null;
      setMovingNode(null);
      hideGuides();
      if (hasGeometryChanged(active.node, changedNode)) onNodeChange(changedNode);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", finishPointer);
    window.addEventListener("pointercancel", finishPointer);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", finishPointer);
      window.removeEventListener("pointercancel", finishPointer);
      if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [hideGuides, onNodeChange, renderActiveInteraction]);

  const startPointerDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>, node: CanvasNode) => {
    if (event.button !== 0) return;
    event.preventDefault();
    onSelectNode(node.id);
    const element = event.currentTarget;
    element.classList.add("is-dragging");
    activeInteractionRef.current = {
      kind: "drag",
      node,
      element,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      latestClientX: event.clientX,
      latestClientY: event.clientY,
      targets: buildSnapTargets(document.nodes, node.id, document.width, document.height),
      snapped: { x: node.x, y: node.y, verticalGuide: null, horizontalGuide: null },
    };
  }, [document.height, document.nodes, document.width, onSelectNode]);

  const startPointerResize = useCallback((event: ReactPointerEvent<HTMLButtonElement>, node: CanvasNode, direction: ResizeDirection) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onSelectNode(node.id);
    const element = event.currentTarget.parentElement;
    if (!(element instanceof HTMLDivElement)) return;
    element.classList.add("is-resizing");
    activeInteractionRef.current = {
      kind: "resize",
      node,
      element,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      latestClientX: event.clientX,
      latestClientY: event.clientY,
      direction,
      resizedNode: node,
    };
  }, [onSelectNode]);

  const allowDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!editable || !event.dataTransfer.types.includes(CANVAS_DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const dropComponent = (event: DragEvent<HTMLDivElement>) => {
    if (!editable) return;
    event.preventDefault();
    const rawType = event.dataTransfer.getData(CANVAS_DRAG_TYPE);
    if (!isCanvasNodeType(rawType)) return;
    const bounds = surfaceRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const size = defaultNodeSizes[rawType];
    const x = Math.min(Math.max((event.clientX - bounds.left) / scaleRef.current - size.width / 2, 0), Math.max(document.width - size.width, 0));
    const y = Math.min(Math.max((event.clientY - bounds.top) / scaleRef.current - size.height / 2, 0), Math.max(document.height - size.height, 0));
    onCreateNode(rawType, Math.round(x), Math.round(y));
  };

  return (
    <div className={`canvas-viewport${overlay ? " is-overlay" : ""}${fitViewport ? " is-full-viewport" : ""}${hasPipeErrors ? " has-pipe-errors" : ""}`} data-canvas-fullscreen-root={overlay ? undefined : true} ref={viewportRef} style={overlay ? { background: "transparent", pointerEvents: "none" } : fitViewport ? { background: document.theme.backgroundColor } : undefined}>
      {hasPipeErrors ? <section className="process-pipe-diagnostics" ref={pipeDiagnosticsRef} role="status" aria-label="管路状态异常"><ul>{pipeErrors.map(item => <li key={item.id}><strong>{item.label}</strong>：{item.message}</li>)}</ul></section> : null}
      <div className="canvas-scale-frame" style={{ height: document.height * scale, width: document.width * scale }}>
        <div
          className={`canvas-surface${editable ? " is-editable" : " is-preview"}`}
          data-font={document.theme.fontFamily}
          data-pattern={document.theme.backgroundPattern}
          data-theme={document.theme.mode}
          onClick={(event) => { if (event.target === event.currentTarget) onSelectNode(null); }}
          onDragOver={allowDrop}
          onDrop={dropComponent}
          ref={surfaceRef}
          style={surfaceStyle}
        >
          {!overlay ? <div aria-hidden="true" className="canvas-theme-pattern" /> : null}
          <PanelSessions theme={document.theme} nodes={document.nodes} active={dashboardScope==="workspace"}>
          <WidgetSession nodes={visibleNodes} sessionId={document.projectId + (previewMode && runtimeControlsEnabled && !editable ? "/run" : "/edit")}>
          {visibleNodes.map((sourceNode) => {
            const iotNode = previewMode && Object.prototype.hasOwnProperty.call(iotRuntimeNodes, sourceNode.id) ? iotRuntimeNodes[sourceNode.id] : undefined;
            const output = functions.get(sourceNode.id);
            const dataset = datasetDisplay.get(sourceNode.id);
            const current = output?.node ?? iotNode?.node ?? sourceNode;
            const node = previewMode && !iotNode ? projectRuntimeNode(current, runtimeTextOverrides) : current;
            if (!output?.error && (iotNode?.visible === false || output?.visible === false)) return null;
            if (previewMode && node.type==="plant-panel" && node.props.part==="clock" &&
                (node.props.playback as PlantPlayback|undefined)?.hideControls) return null;
            if (node.type === "process-pipe") return <ProcessPipe temperature={iotNode?.temperature} key={node.id} node={node} document={movingNode ? { ...document, nodes: document.nodes.map(n => n.id === movingNode.id ? movingNode : n) } : pipeDocument} editable={editable} selected={node.id === selectedNodeId} onSelect={() => onSelectNode(node.id)} onChange={onNodeChange} error={output?.error ?? iotNode?.unavailable} stateLabel={iotNode?.stateLabel} />;
            return (
            <CanvasNodeView
              dashboardScope={dashboardScope}
              dataset={output && dataset?.node ? { ...dataset, node } : dataset}
              stateColor={iotNode?.stateColor}
              stateLabel={iotNode?.stateLabel}
              iotUnavailable={output?.error ?? (previewMode && runtimeControlsEnabled && !iotNode && sourceNode.iotBinding && isMachineType(sourceNode.type)
                ? "等待 IoT 连接" : iotNode?.unavailable)}
              editable={editable}
              previewMode={previewMode}
              overlay={overlay}
              runtimeControlsEnabled={runtimeControlsEnabled}
              embeddedSceneSelection={embeddedSceneSelection}
              key={node.id}
              modelInteractionEnabled={modelInteractionEnabled}
              node={node}
              onEmbeddedSceneSelectionChange={onEmbeddedSceneSelectionChange}
              onEmbeddedSceneActions={onEmbeddedSceneActions}
              onNodeActions={onNodeActions}
              modelFocusRequest={modelFocusRequest}
              onModelSceneChange={onModelSceneChange}
              onModelSceneNodeSelect={onModelSceneNodeSelect}
              onNodeChange={onNodeChange}
              onSelectNode={onSelectNode}
              onPointerDown={startPointerDrag}
              onResizePointerDown={startPointerResize}
              projectId={document.projectId}
              renderZIndex={isCanvasBackdropNode(node, document) ? 0 : node.zIndex + 2}
              runtimeAppearanceOverrides={runtimeAppearanceOverrides}
              runtimeAsset={runtimeAsset}
              runtimeAssetConnection={runtimeAssetConnection}
              runtimeAssetError={runtimeAssetError}
              runtimeAssetLoading={runtimeAssetLoading}
              selected={editable && node.id === selectedNodeId}
              runtimeModelSelected={previewMode && !editable ? runtimeNodeModelSelected(node, runtimeSelection) : undefined}
              selectedModelSceneNodePath={
                node.id === selectedNodeId ? selectedModelSceneNodePath : null
              }
            />
          ); })}
          </WidgetSession>
          </PanelSessions>
          {editable && document.nodes.length === 0 ? <div className="canvas-empty-hint"><span>↘</span><strong>从左侧拖入组件</strong><p>组件落入后可继续拖动，靠近画布或其他组件边缘时会自动吸附。</p></div> : null}
          <div className="canvas-guide canvas-guide-vertical" ref={verticalGuideRef} />
          <div className="canvas-guide canvas-guide-horizontal" ref={horizontalGuideRef} />
        </div>
        {trial && <div className="intro-playback-slot">{playbackControls}</div>}
      </div>
      {children}
    </div>
  );
}
