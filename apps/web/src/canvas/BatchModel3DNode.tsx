import { errorMessage, reportError } from "../api";
import { errorPresentation } from "../errors";
import { memo, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Model3DNodeProps } from "./Model3DNode";
import { ModelPresentationPanel } from "./ModelPresentationPanel";
import type { ModelSceneSnapshot } from "./model-scene";
import { componentLabels, parseModel3DProps, resolveModelInstances, type Model3DProps } from "./types";
import type { NavigationStatus, SceneInput, SceneRuntime, SceneStatus } from "../scene/scene-runtime";

import type { FluidPoint } from "../../../../shared/fluids";
import "../scene/walk-navigation.css";

const errorText = errorMessage;

export const BatchModel3DNode = memo(function BatchModel3DNode({
  decorations, roomAlarms, roomAlarmObservations, onRoomAlarmStatuses,
  staticMap, extrasSelection, onExtrasSelect,
  fluids, fluidEditor, selectedFluidId, onFluidPoint, onFluidSelect,
  twinDrive, twinTargetSelection = null, onTwinTargetPick,
  walkScene,
  cameraControlsEnabled, cameraFraming,
  runtimeControlsEnabled = true,
  editable,
  interactive = false,
  instanceTransformMode = null,
  surfaceSnap = true,
  modelFocusRequest = null,
  maximumModelInstances,
  node,
  onModelInstanceSelect,
  onModelInstanceTransform,
  onDecorationTransform,
  onSceneChange,
  onSceneNodeSelect,
  projectId,
  runtimeAppearanceOverrides = {},
  selectionStyle = editable ? "editor" : "runtime",
  selectedModelInstanceId = null,
  selectedSceneNodePath,
}: Model3DNodeProps) {
  const [interactionError, setInteractionError] = useState<string | null>(null);
  const [fluidCursor, setFluidCursor] = useState<{ point?: FluidPoint; error?: string } | null>(null);
  const fluidCursorErrorRef = useRef<string | null>(null);
  const [navigation, setNavigation] = useState<NavigationStatus>({ mode: "orbit" });
  const walkSignature = JSON.stringify(walkScene);
  const containerRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<SceneRuntime | null>(null);
  const roomDataRef = useRef(roomAlarmObservations);
  roomDataRef.current = roomAlarmObservations;
  const roomStatusRef = useRef(onRoomAlarmStatuses);
  roomStatusRef.current = onRoomAlarmStatuses;
  const twinRef = useRef(twinDrive);
  twinRef.current = twinDrive;
  const twinSignature = JSON.stringify(twinDrive?.config);
  const attachTwin = (runtime: SceneRuntime) => {
    const current = twinRef.current;
    runtime.setTwinDrive(current ? {
      config: current.config, source: current.source,
      onCatalog: (nodes) => twinRef.current?.onCatalog?.(nodes),
      onDiagnostics: (diagnostics) => {
        if (containerRef.current) containerRef.current.dataset.twinDriveDiagnostics = JSON.stringify({ ...diagnostics, events: diagnostics.events.slice(-5) });
        twinRef.current?.onDiagnostics?.(diagnostics);
      },
    } : undefined);
  };
  const sceneCallbackRef = useRef(onSceneChange);
  sceneCallbackRef.current = onSceneChange;
  const instanceTransformCallbackRef = useRef(onModelInstanceTransform);
  instanceTransformCallbackRef.current = onModelInstanceTransform;
  const decorationTransformCallbackRef = useRef(onDecorationTransform);
  decorationTransformCallbackRef.current = onDecorationTransform;
  const suppressNextPickRef = useRef(false);
  const pointerStartRef = useRef<{
    clientX: number;
    clientY: number;
    pointerId: number;
    dragged: boolean;
  } | null>(null);

  const saved = parseModel3DProps(node.props, maximumModelInstances);
  const runtimePanelEnabled = !editable && runtimeControlsEnabled && saved.ok && saved.value.showControlPanel;
  const viewKey = JSON.stringify([projectId, node.id, node.resourceRefs, saved.ok ? saved.value : null, runtimePanelEnabled]);
  const [viewOverride, setViewOverride] = useState<{ key: string; patch: Partial<Model3DProps> } | null>(null);
  const [loadedScene, setLoadedScene] = useState<{ scene: ModelSceneSnapshot; animationCount: number } | null>(null);
  const parsed = saved.ok && runtimePanelEnabled && viewOverride?.key === viewKey
    ? { ok: true as const, value: { ...saved.value, ...viewOverride.patch } }
    : saved;
  const instances = parsed.ok
    ? resolveModelInstances(node.resourceRefs, parsed.value.modelInstances)
    : [];
  const input: SceneInput | null = parsed.ok ? {
    decorations, roomAlarms, staticMap, extrasSelection,
    fluids, fluidEditor, selectedFluidId,
    instances, settings: parsed.value, appearanceOverrides: runtimeAppearanceOverrides,
    selectedPath: selectedSceneNodePath, selectedInstanceId: selectedModelInstanceId,
    selectionStyle,
    controlsEnabled: cameraControlsEnabled ?? !editable,
    cameraFraming,
    instanceTransformMode,
    surfaceSnap,
    modelFocusRequest,
    twinTargetSelection, onTwinTargetPick,
  } : null;
  const inputRef = useRef(input);
  inputRef.current = input;
  const inputSignature = JSON.stringify([input, !!onTwinTargetPick]);
  const [loadState, setLoadState] = useState<SceneStatus>(
    instances.length > 0 ? { status: "loading" } : { status: "empty" },
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !inputRef.current) return;
    let cancelled = false;
    let runtime: SceneRuntime | null = null;
    setLoadedScene(null);
    setNavigation({ mode: "orbit" });
    setLoadState({ status: "loading" });
    void import("../scene/scene-runtime").then(({ createSceneRuntime }) => {
      if (cancelled || !inputRef.current) return;
      runtime = createSceneRuntime({
        container, projectId, canvasNodeId: node.id, initial: inputRef.current,
        getRoomAlarmObservations: () => roomDataRef.current ?? {},
        onRoomAlarmStatuses: (statuses) => {
          if (cancelled) return;
          container.dataset.roomAlarmStatuses = JSON.stringify(statuses);
          roomStatusRef.current?.(statuses);
        },
        onNavigation: (status) => { if (!cancelled) setNavigation(status); },
        onStatus: (status) => { if (!cancelled) setLoadState(status); },
        onSnapshot: (snapshot) => {
          if (cancelled) return;
          setLoadedScene(snapshot);
          sceneCallbackRef.current?.(node.id, snapshot?.scene ?? null);
        },
        onDiagnostics: (diagnostics) => {
          // Diagnostic counts only; no renderer, business data or live state enters React.
          container.dataset.sceneDiagnostics = JSON.stringify(diagnostics);
        },
        onInstanceTransform: (instanceId, transform) => {
          if (!cancelled) instanceTransformCallbackRef.current?.(node.id, instanceId, transform);
        },
        onDecorationTransform: (decorationId, transform) => {
          if (!cancelled) decorationTransformCallbackRef.current?.(node.id, decorationId, transform);
        },
        onTransformDragging: (dragging) => {
          if (dragging) suppressNextPickRef.current = true;
        },
      });
      runtimeRef.current = runtime;
      attachTwin(runtime);
      return runtime.update(inputRef.current);
    }).catch((reason) => {
      if (cancelled) return;
      reportError(reason, { operation: "scene.initialize", projectId, canvasNodeId: node.id });
      setLoadState({ status: "error", message: `3D 场景初始化失败：${errorText(reason)}` });
      runtime?.dispose();
      runtimeRef.current = null;
    });
    return () => {
      cancelled = true;
      runtime?.dispose();
      runtimeRef.current = null;
      sceneCallbackRef.current?.(node.id, null);
    };
  }, [projectId, node.id, parsed.ok]);

  useEffect(() => {
    if (inputRef.current && runtimeRef.current) void runtimeRef.current.update(inputRef.current);
  }, [inputSignature]);

  useEffect(() => { if (runtimeRef.current) attachTwin(runtimeRef.current); }, [twinSignature, twinDrive?.source]);

  useEffect(() => { runtimeRef.current?.exitWalk("碰撞配置已变化，请核对后重新进入行走"); }, [walkSignature]);

  const clearFluidCursor = () => {
    runtimeRef.current?.setFluidCursor(null);
    setFluidCursor(null);
    fluidCursorErrorRef.current = null;
  };
  useEffect(clearFluidCursor, [inputSignature]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    clearFluidCursor();
    if (onTwinTargetPick) event.stopPropagation();
    if ((!editable && !interactive && !onTwinTargetPick) || event.button !== 0) return;
    pointerStartRef.current = { clientX: event.clientX, clientY: event.clientY, pointerId: event.pointerId, dragged: false };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (start && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 4) start.dragged = true;
    if (onTwinTargetPick || !fluidEditor?.active || !runtimeRef.current || event.buttons) return;
    try {
      const point = runtimeRef.current.pickFluidPoint(event.clientX, event.clientY);
      runtimeRef.current.setFluidCursor(point);
      setFluidCursor({ point });
      fluidCursorErrorRef.current = null;
    } catch (reason) {
      const message = errorPresentation(reason).message;
      // Invalid viewing angles are visible; report once until the pointer is valid again.
      if (fluidCursorErrorRef.current !== message) reportError(reason, { operation: "scene.fluid-point-preview", projectId, canvasNodeId: node.id });
      fluidCursorErrorRef.current = message;
      runtimeRef.current.setFluidCursor(null);
      setFluidCursor({ error: message });
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    // OrbitControls completes its gesture on ownerDocument. Let pointerup reach it;
    // the picker branch below already isolates ordinary scene selection.
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (suppressNextPickRef.current) {
      suppressNextPickRef.current = false;
      return;
    }
    if ((!editable && !interactive && !onTwinTargetPick) || !start || start.pointerId !== event.pointerId) return;
    if (start.dragged || Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 4) return;
    try {
      const runtime = runtimeRef.current;
      if (!runtime) return;
      if (onTwinTargetPick) {
        onTwinTargetPick(runtime.pickTwinTargets(event.clientX, event.clientY));
        setInteractionError(null);
        return;
      }
      if (fluidEditor?.active) {
        const point = runtime.pickFluidPoint(event.clientX, event.clientY);
        onFluidPoint?.(point);
        setInteractionError(null);
        return;
      }
      const picked = runtime.pickSceneObject(event.clientX, event.clientY);
      if (picked && "fluidId" in picked && onFluidSelect) {
        onFluidSelect(picked.fluidId);
        onSceneNodeSelect(node.id, null);
        setInteractionError(null);
        return;
      }
      const target = picked && "instanceId" in picked ? picked : null;
      onFluidSelect?.(null);
      setInteractionError(null);
      onModelInstanceSelect?.(node.id, target?.instanceId ?? null);
      onSceneNodeSelect(node.id, target?.path ?? null);
      onExtrasSelect?.(picked && "decorationId" in picked ? { kind: "decoration", id: picked.decorationId }
        : picked && "staticMapId" in picked ? { kind: "map", id: picked.staticMapId } : null);
    } catch (reason) {
      reportError(reason, { operation: "scene.pick", projectId, canvasNodeId: node.id });
      setInteractionError(`节点选择失败：${errorText(reason)}`);
    }
  };

  if (!parsed.ok) {
    return <div className="model-3d-message is-error" data-cover-state="error" data-cover-error={parsed.message} role="alert"><strong>{componentLabels[node.type]}配置错误</strong><span>{parsed.message}</span></div>;
  }

  return (
    <div className="model-3d-node" data-cover-state={loadState.status} data-cover-error={loadState.status === "error" ? loadState.message : undefined}>
      <div
        className="model-3d-renderer"
        onPointerCancel={() => {
          pointerStartRef.current = null;
          suppressNextPickRef.current = false;
          clearFluidCursor();
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerLeave={clearFluidCursor}
        onWheel={clearFluidCursor}
        onPointerUp={handlePointerUp}
        ref={containerRef}
      />
      {fluidEditor?.active && !onTwinTargetPick ? <div className={`fluid-placement-status${fluidCursor?.error ? " is-error" : ""}`}>
        <strong>{fluidEditor.plane === "xz" ? "水平面" : fluidEditor.plane === "xy" ? "正面" : "侧面"} · {fluidEditor.plane === "xz" ? "Y" : fluidEditor.plane === "xy" ? "Z" : "X"} = {fluidEditor.offset}{fluidEditor.snapStep ? ` · 吸附 ${fluidEditor.snapStep}` : " · 自由选点"}</strong>
        <span>{fluidCursor?.error ?? (fluidCursor?.point ? `落点：${fluidCursor.point.map((value, axis) => `${["X", "Y", "Z"][axis]} ${value.toFixed(3)}`).join(" · ")}，单击确认` : "移动鼠标查看黄色落点，再单击确认；落点位于绘制平面上")}</span>
      </div> : null}
      {interactionError ? <div className="scene-walk-navigation" role="alert" onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()}><span>{interactionError}</span><button type="button" onClick={() => setInteractionError(null)}>关闭</button></div> : null}
      {walkScene && !editable && input?.controlsEnabled && loadState.status === "ready" ? (
        <div className="scene-walk-navigation" onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
          <button type="button" onClick={() => {
            const runtime = runtimeRef.current;
            if (!runtime) return;
            if (navigation.mode === "walk" || navigation.mode === "loading") runtime.exitWalk();
            else void runtime.enterWalk(walkScene);
          }}>{navigation.mode === "walk" ? "退出行走" : navigation.mode === "loading" ? "取消初始化" : "进入行走"}</button>
          <span role={navigation.mode === "error" ? "alert" : "status"}>
            {navigation.mode === "loading" ? "正在初始化碰撞场景…" : navigation.mode === "walk" ? "WASD / 方向键移动 · 鼠标拖动看向 · Esc 退出" : navigation.message ?? "已提供碰撞配置；进入时将校验地面与出生点"}
          </span>
        </div>
      ) : null}
      {navigation.mode !== "walk" && navigation.mode !== "loading" && runtimePanelEnabled && loadState.status === "ready" && loadedScene ? (
        <details className="model-runtime-controls" open key={viewKey}
          onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
          <summary>模型控制面板</summary>
          <ModelPresentationPanel settings={parsed.value} scene={loadedScene.scene}
            animationCount={loadedScene.animationCount} editable runtime onChange={(patch) =>
              setViewOverride((previous) => ({ key: viewKey, patch: { ...(previous?.key === viewKey ? previous.patch : {}), ...patch } }))} />
          <button className="secondary-button model-runtime-reset" type="button" onClick={() => setViewOverride(null)}>恢复预设</button>
        </details>
      ) : null}
      {loadState.status === "loading" ? <div className="model-3d-message"><span className="model-loading-spinner" /><strong>正在加载 {instances.length} 个 3D 模型实例</strong></div> : null}
      {loadState.status === "error" ? <div className="model-3d-message is-error" role="alert"><strong>批量 3D 场景不可用</strong><span>{loadState.message}</span></div> : null}
    </div>
  );
});
