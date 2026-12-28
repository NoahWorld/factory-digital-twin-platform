import { diagramPaths, isDiagramPath, isOpenPath, polygonSides } from "../../../../shared/diagram-paths";
import { isAccent, isPathShape, pathDefaults } from "../../../../shared/canvas-primitives";
import { DatasetInspector, type DatasetCatalog } from "../datasets/DatasetInspector";
import { datasetBinding } from "../datasets/projection";
import { InspectorGroup } from "../components/InspectorGroup";
import { Select } from "../components/Select";
import { ComponentFunctionEditor } from "./ComponentFunctionEditor";
import { IotBindingInspector } from "./IotBindingInspector";
import { StateBindingEditor } from "../components/StateBindingEditor";
import { PipeInspector } from "./ProcessPipe";
import { useEffect, useMemo, useState } from "react";
import { BasicNodeInspector } from "./BasicNodeInspector";
import { AssetDetailInspector } from "./AssetDetailInspector";
import { DashboardNodeInspector } from "./DashboardNodeInspector";
import { DashboardEmbedInspector } from "./DashboardEmbedInspector";
import { PanelFrameInspector } from "./PanelFrameInspector";
import { Scene3DInspector } from "./Scene3DInspector";
import { isMachineType } from "../../../../shared/industrial/registry";
import { WidgetInspector } from "./widgets/WidgetInspector";
import { isWidgetType } from "../../../../shared/widgets/registry";
import { MachineInspector } from "./industrial/MachineInspector";
import { OrnamentInspector } from "./OrnamentInspector";
import { isOrnamentNodeType } from "../../../../shared/canvas-ornaments";
import { TwinActionEditor, type TwinActionScene } from "../twin/TwinActionEditor";
import type { ProjectAsset } from "./assets";
import {
  componentLabels,
  isAnimatedDecorationNodeType,
  isAssetDetailNodeType,
  isBasicNodeType,
  isChartNodeType,
  isDashboardNodeType,
  isDecorationNodeType,
  isModel3DNodeType,
  isPanelFrameNodeType,
  isShapeNodeType,
  isScene3DNodeType,
  parseChartProps,
  parseDecorationProps,
  parseModel3DProps,
  parseShapeProps,
  type CanvasNode,
  type CanvasDocument,
  type ChartProps,
  type DecorationNodeType,
  type DecorationProps,
  type ShapeProps,
} from "./types";

type ComponentInspectorProps = {
  datasetCatalog?: DatasetCatalog;
  canvasDocument?: CanvasDocument | null;
  actionAssets?: readonly ProjectAsset[];
  actionScenes?: readonly TwinActionScene[];
  actionLoading?: boolean;
  actionError?: string | null;
  editable: boolean;
  node: CanvasNode | null;
  onModelEditorOpen?: (nodeId: string) => void;
  onNodeChange: (node: CanvasNode) => void;
  onValidationChange: (message: string | null) => void;
  projectId: string;
};

function Model3DLaunchInspector({
  editable,
  node,
  onModelEditorOpen,
  onNodeChange,
  onValidationChange,
}: Pick<ComponentInspectorProps, "editable" | "onModelEditorOpen" | "onNodeChange" | "onValidationChange"> & {
  node: CanvasNode;
}) {
  const parsed = parseModel3DProps(node.props);
  const validationMessage = parsed.ok ? null : parsed.message;

  useEffect(() => {
    onValidationChange(validationMessage);
    return () => onValidationChange(null);
  }, [onValidationChange, validationMessage]);

  if (!parsed.ok) {
    return <aside className="component-inspector is-empty"><div className="inspector-invalid"><strong>3D 组件配置无效</strong><p>{parsed.message}</p></div></aside>;
  }

  return (
    <aside className="component-inspector model-editor-launch">
      <header className="inspector-heading">
        <span className="eyebrow">3D workspace</span>
        <h2>{componentLabels[node.type]}</h2>
        <p>组件 ID：{node.id.slice(0, 8)}</p>
      </header>
      <section className="inspector-section model-editor-launch-card">
        <span className="model-editor-launch-icon" aria-hidden="true">⬡</span>
        <strong>使用独立 3D 编辑器</strong>
        <p>在更大的视口中导入模型、选择节点，并配置位置、材质、灯光、显示比例、动画和资产绑定。</p>
        <button
          className="primary-button"
          onClick={() => onModelEditorOpen?.(node.id)}
          type="button"
        >
          {editable ? "进入 3D 编辑器" : "查看 3D 场景"}
        </button>
      </section>
      <section className="inspector-section">
        <label className="model-presentation-flow"><input type="checkbox" disabled={!editable} checked={parsed.value.showControlPanel}
          onChange={(event) => onNodeChange({ ...node, props: { ...parsed.value, showControlPanel: event.target.checked } })} />展示控制面板</label>
        <p className="inspector-help">开启后，预览用户可切换外壳、动画、水流和拆解效果。</p>
      </section>
      <section className="inspector-section model-editor-summary">
        <div className="inspector-section-title"><strong>配置摘要</strong><span>保存后回传画布</span></div>
        <dl>
          <div><dt>模型资源</dt><dd>{node.resourceRefs[0] ? "已绑定" : "未绑定"}</dd></div>
          <div><dt>节点变换</dt><dd>{Object.keys(parsed.value.transformOverrides).length} 项</dd></div>
          <div><dt>节点外观</dt><dd>{Object.keys(parsed.value.appearanceOverrides).length} 项</dd></div>
          <div><dt>初始镜头</dt><dd>{parsed.value.cameraView === "isometric" ? "等距" : parsed.value.cameraView === "front" ? "正面" : "顶部"}</dd></div>
          <div><dt>模型比例</dt><dd>{Math.round(parsed.value.modelScale * 100)}%</dd></div>
          <div><dt>模型动画</dt><dd>{parsed.value.playAnimations ? `${parsed.value.animationSpeed}× 播放` : "暂停"}</dd></div>
        </dl>
      </section>
      <div className="inspector-note">
        <strong>同一份组件数据</strong>
        <p>独立编辑器保存的是当前画布里的同一个 3D 节点，不会复制模型或维护第二份配置。</p>
      </div>
    </aside>
  );
}

type ChartDraft = {
  title: string;
  unit: string;
  color: string;
  categories: string[];
  values: string[];
};

type DraftResult =
  | { ok: true; props: ChartProps }
  | { ok: false; message: string };

type ShapeDraft = Omit<ShapeProps, "borderWidth" | "borderRadius" | "opacity" | "ratio"> & {
  borderWidth: string;
  borderRadius: string;
  opacity: string;
  ratio?: string;
};

type DecorationDraft = Omit<DecorationProps, "opacity"> & {
  opacity: string;
};

type DecorationDraftResult =
  | { ok: true; props: DecorationProps }
  | { ok: false; message: string };

const MAX_POINTS = 32;

const toDraft = (props: ChartProps): ChartDraft => ({
  title: props.title,
  unit: props.unit,
  color: props.color,
  categories: [...props.categories],
  values: props.values.map(String),
});

const validateDraft = (nodeType: import("./types").ChartNodeType, draft: ChartDraft): DraftResult => {
  const title = draft.title.trim();
  if (!title) return { ok: false, message: "图表标题不能为空。" };
  if (title.length > 120) return { ok: false, message: "图表标题不能超过 120 个字符。" };
  if (draft.unit.length > 24) return { ok: false, message: "单位不能超过 24 个字符。" };
  if (!/^#[0-9a-fA-F]{6}$/.test(draft.color)) return { ok: false, message: "请选择有效的六位十六进制颜色。" };
  const minimumPoints = nodeType === "radar-chart" ? 3 : 2;
  if (draft.categories.length < minimumPoints || draft.categories.length > MAX_POINTS) {
    return { ok: false, message: `数据项必须为 ${minimumPoints}–${MAX_POINTS} 条。` };
  }

  const categories = draft.categories.map((category) => category.trim());
  if (categories.some((category) => !category)) return { ok: false, message: "分类名称不能为空。" };
  if (categories.some((category) => category.length > 80)) return { ok: false, message: "分类名称不能超过 80 个字符。" };

  const values = draft.values.map((value) => value.trim() === "" ? Number.NaN : Number(value));
  if (values.some((value) => !Number.isFinite(value))) return { ok: false, message: "每条数据都必须填写有效数值。" };
  if (values.some((value) => value < -1_000_000_000 || value > 1_000_000_000)) {
    return { ok: false, message: "数值必须在 -10 亿到 10 亿之间。" };
  }

  const parsed = parseChartProps(nodeType, {
    title,
    unit: draft.unit,
    color: draft.color,
    categories,
    values,
  });
  return parsed.ok ? { ok: true, props: parsed.value } : { ok: false, message: parsed.message };
};

function ValidChartInspector({ editable, node, props, onNodeChange, onValidationChange }: ComponentInspectorProps & { node: CanvasNode; props: ChartProps }) {
  if (!isChartNodeType(node.type)) {
    throw new Error(`ValidChartInspector received unsupported node type: ${node.type}`);
  }
  const nodeType = node.type;
  const [draft, setDraft] = useState<ChartDraft>(() => toDraft(props));
  const propsSignature = JSON.stringify([props.title, props.unit, props.color, props.categories, props.values]);

  useEffect(() => {
    setDraft(toDraft(props));
  }, [node.id, propsSignature]);

  const validation = useMemo(() => validateDraft(nodeType, draft), [draft, nodeType]);

  useEffect(() => {
    onValidationChange(validation.ok ? null : validation.message);
  }, [onValidationChange, validation]);

  const changeDraft = (nextDraft: ChartDraft) => {
    setDraft(nextDraft);
    const result = validateDraft(nodeType, nextDraft);
    if (result.ok) onNodeChange({ ...node, props: result.props });
  };

  const updatePoint = (index: number, field: "category" | "value", value: string) => {
    const nextDraft = { ...draft, categories: [...draft.categories], values: [...draft.values] };
    if (field === "category") nextDraft.categories[index] = value;
    else nextDraft.values[index] = value;
    changeDraft(nextDraft);
  };

  const addPoint = () => {
    if (draft.categories.length >= MAX_POINTS) return;
    changeDraft({
      ...draft,
      categories: [...draft.categories, `分类 ${draft.categories.length + 1}`],
      values: [...draft.values, "0"],
    });
  };

  const removePoint = (index: number) => {
    const minimumPoints = nodeType === "radar-chart" ? 3 : 2;
    if (draft.categories.length <= minimumPoints) return;
    changeDraft({
      ...draft,
      categories: draft.categories.filter((_, itemIndex) => itemIndex !== index),
      values: draft.values.filter((_, itemIndex) => itemIndex !== index),
    });
  };

  return (
    <aside className="component-inspector">
      <header className="inspector-heading">
        <span className="eyebrow">Properties</span>
        <h2>{componentLabels[node.type]}</h2>
        <p>组件 ID：{node.id.slice(0, 8)}</p>
      </header>

      <section className="inspector-section">
        <div className="inspector-section-title"><strong>基础配置</strong><span>{Math.round(node.width)} × {Math.round(node.height)}</span></div>
        <label><span>图表标题</span><input disabled={!editable} maxLength={120} onChange={(event) => changeDraft({ ...draft, title: event.target.value })} value={draft.title} /></label>
        <div className="inspector-inline-fields">
          <label><span>单位</span><input disabled={!editable} maxLength={24} onChange={(event) => changeDraft({ ...draft, unit: event.target.value })} value={draft.unit} /></label>
          <label><span>主题颜色</span><input aria-label="主题颜色" className="inspector-color-input" disabled={!editable} onChange={(event) => changeDraft({ ...draft, color: event.target.value })} type="color" value={draft.color} /></label>
        </div>
      </section>

      {!datasetBinding(node) && <section className="inspector-section inspector-data-section">
        <div className="inspector-section-title"><strong>静态数据</strong><span>{draft.categories.length}/{MAX_POINTS}</span></div>
        <div className="inspector-data-head"><span>分类</span><span>数值</span><span /></div>
        <div className="inspector-data-list">
          {draft.categories.map((category, index) => (
            <div className="inspector-data-row" key={index}>
              <input aria-label={`第 ${index + 1} 条分类`} disabled={!editable} maxLength={80} onChange={(event) => updatePoint(index, "category", event.target.value)} value={category} />
              <input aria-label={`第 ${index + 1} 条数值`} disabled={!editable} inputMode="decimal" onChange={(event) => updatePoint(index, "value", event.target.value)} type="number" value={draft.values[index]} />
              <button aria-label={`删除第 ${index + 1} 条数据`} className="inspector-remove-point" disabled={!editable || draft.categories.length <= (nodeType === "radar-chart" ? 3 : 2)} onClick={() => removePoint(index)} type="button">×</button>
            </div>
          ))}
        </div>
        <button className="secondary-button inspector-add-point" disabled={!editable || draft.categories.length >= MAX_POINTS} onClick={addPoint} type="button">＋ 添加数据</button>
        {!validation.ok ? <p className="inspector-validation-error" role="alert">{validation.message}</p> : null}
      </section>}
    </aside>
  );
}

const toShapeDraft = (type: string, props: ShapeProps): ShapeDraft => {
  const { borderWidth, borderRadius, opacity, ratio, ...rest } = isPathShape(type) ? { ...pathDefaults[type], ...props } : props;
  return {
    ...rest, borderWidth: String(borderWidth), borderRadius: String(borderRadius), opacity: String(opacity),
    ...(ratio === undefined ? {} : { ratio: String(ratio) }),
  };
};

const parseDraftNumber = (value: string) => value.trim() === "" ? Number.NaN : Number(value);

const validateShapeDraft = (draft: ShapeDraft, type: string) => parseShapeProps({
  ...draft,
  borderWidth: parseDraftNumber(draft.borderWidth),
  borderRadius: parseDraftNumber(draft.borderRadius),
  opacity: parseDraftNumber(draft.opacity),
  ...(draft.ratio === undefined ? {} : { ratio: parseDraftNumber(draft.ratio) }),
}, type);

function ValidShapeInspector({ editable, node, props, onNodeChange, onValidationChange }: ComponentInspectorProps & { node: CanvasNode; props: ShapeProps }) {
  const [draft, setDraft] = useState<ShapeDraft>(() => toShapeDraft(node.type, props));
  const propsSignature = JSON.stringify(props);

  useEffect(() => {
    setDraft(toShapeDraft(node.type, props));
  }, [node.id, propsSignature]);

  const validation = useMemo(() => validateShapeDraft(draft, node.type), [draft, node.type]);
  const ratioLabel = isDiagramPath(node.type) ? diagramPaths[node.type].control : node.type === "hexagon" ? "两端削角占比" : node.type === "trapezoid" ? "顶边占比" : "箭杆粗细";
  const directions = node.type === "hexagon"
    ? [["right", "横向"], ["up", "纵向"]]
    : [["up", "向上"], ["right", "向右"], ["down", "向下"], ["left", "向左"]];

  useEffect(() => {
    onValidationChange(validation.ok ? null : validation.message);
  }, [onValidationChange, validation]);

  const changeDraft = (nextDraft: ShapeDraft) => {
    setDraft(nextDraft);
    const result = validateShapeDraft(nextDraft, node.type);
    if (result.ok && editable) onNodeChange({ ...node, props: result.value });
  };

  return (
    <aside className="component-inspector">
      <header className="inspector-heading">
        <span className="eyebrow">Properties</span>
        <h2>{componentLabels[node.type]}</h2>
        <p>组件 ID：{node.id.slice(0, 8)}</p>
      </header>

      <section className="inspector-section">
        <div className="inspector-section-title"><strong>外观配置</strong><span>{Math.round(node.width)} × {Math.round(node.height)}</span></div>
        {draft.direction && <div className="machine-choices" role="group" aria-label="图形方向">
          {directions.map(([key, label]) => <button type="button" key={key} disabled={!editable}
            aria-pressed={draft.direction === key || (node.type === "hexagon" &&
              (key === "right" ? draft.direction === "left" : draft.direction === "down"))}
            onClick={() => changeDraft({ ...draft, direction: key as ShapeProps["direction"] })}>{label}</button>)}
        </div>}
        {draft.ratio !== undefined && <label><span>{ratioLabel} · {node.type==="regular-polygon" ? polygonSides(Number(draft.ratio)) : draft.ratio+"%"}</span>
          <input type="range" aria-label={ratioLabel} min={10} max={90} step={node.type==="regular-polygon" ? 10 : 1} disabled={!editable}
            value={draft.ratio} onChange={event => changeDraft({ ...draft, ratio: event.target.value })} />
        </label>}
        {isPathShape(node.type) && !isOpenPath(node.type) && <label className="inspector-check-row">
          <input type="checkbox" disabled={!editable} checked={draft.outlineOnly ?? false}
            onChange={event => changeDraft({ ...draft, outlineOnly: event.target.checked,
              borderWidth: event.target.checked && draft.borderWidth === "0" ? "2" : draft.borderWidth })} />
          <span>仅显示轮廓</span>
        </label>}
        <div className="inspector-shape-colors">
          {!isOpenPath(node.type) && <label><span>填充颜色</span><input aria-label="填充颜色" className="inspector-color-input" disabled={!editable || draft.outlineOnly} onChange={(event) => changeDraft({ ...draft, fillColor: event.target.value })} type="color" value={draft.fillColor} /></label>}
          <label><span>边框颜色</span><input aria-label="边框颜色" className="inspector-color-input" disabled={!editable} onChange={(event) => changeDraft({ ...draft, borderColor: event.target.value })} type="color" value={draft.borderColor} /></label>
        </div>
        <div className="inspector-number-grid">
          <label><span>边框宽度</span><input disabled={!editable} max={20} min={0} onChange={(event) => changeDraft({ ...draft, borderWidth: event.target.value })} step={1} type="number" value={draft.borderWidth} /></label>
          {node.type === "rectangle" ? <label><span>圆角</span><input disabled={!editable} max={200} min={0} onChange={(event) => changeDraft({ ...draft, borderRadius: event.target.value })} step={1} type="number" value={draft.borderRadius} /></label> : null}
          <label><span>透明度</span><input disabled={!editable} max={1} min={0.05} onChange={(event) => changeDraft({ ...draft, opacity: event.target.value })} step={0.05} type="number" value={draft.opacity} /></label>
        </div>
        {!validation.ok ? <p className="inspector-validation-error" role="alert">{validation.message}</p> : null}
      </section>

      <div className="inspector-note"><strong>{node.type === "circle" ? "等比缩放" : "图形组件"}</strong><p>{node.type === "circle" ? "圆形缩放时固定 1:1 宽高比，不会被拉伸成椭圆。" : node.type === "rectangle" ? "可独立调整宽高和圆角。" : "宽高可独立调整。开启仅显示轮廓后，内部会透出下层内容。"}</p></div>
    </aside>
  );
}

const toDecorationDraft = (props: DecorationProps): DecorationDraft => ({
  ...props,
  opacity: String(props.opacity),
});

const validateDecorationDraft = (
  type: DecorationNodeType,
  draft: DecorationDraft,
): DecorationDraftResult => {
  const opacity = parseDraftNumber(draft.opacity);
  const parsed = parseDecorationProps(type, { ...draft, opacity });
  return parsed.ok
    ? { ok: true, props: parsed.value }
    : { ok: false, message: `${parsed.message}。` };
};

function ValidDecorationInspector({
  editable,
  node,
  props,
  onNodeChange,
  onValidationChange,
}: ComponentInspectorProps & { node: CanvasNode; props: DecorationProps }) {
  if (!isDecorationNodeType(node.type)) {
    throw new Error(`ValidDecorationInspector received unsupported node type: ${node.type}`);
  }

  const [draft, setDraft] = useState<DecorationDraft>(() => toDecorationDraft(props));
  const propsSignature = JSON.stringify(props);
  const nodeType = node.type;

  useEffect(() => {
    setDraft(toDecorationDraft(props));
  }, [node.id, propsSignature]);

  const validation = useMemo(
    () => validateDecorationDraft(nodeType, draft),
    [draft, nodeType],
  );

  useEffect(() => {
    onValidationChange(validation.ok ? null : validation.message);
  }, [onValidationChange, validation]);

  const changeDraft = (nextDraft: DecorationDraft) => {
    setDraft(nextDraft);
    const result = validateDecorationDraft(nodeType, nextDraft);
    if (result.ok) onNodeChange({ ...node, props: result.props });
  };

  const showsText =
    nodeType === "screen-title" ||
    nodeType === "datetime" ||
    nodeType === "section-title" ||
    nodeType === "icon-background";
  const showsAlign =
    nodeType === "screen-title" ||
    nodeType === "datetime" ||
    nodeType === "section-title";

  return (
    <aside className="component-inspector">
      <header className="inspector-heading">
        <span className="eyebrow">Properties</span>
        <h2>{componentLabels[nodeType]}</h2>
        <p>组件 ID：{node.id.slice(0, 8)}</p>
      </header>

      <section className="inspector-section">
        <div className="inspector-section-title">
          <strong>内容与布局</strong>
          <span>{Math.round(node.width)} × {Math.round(node.height)}</span>
        </div>
        {showsText ? (
          <label>
            <span>{nodeType === "icon-background" ? "图标文字" : nodeType === "datetime" ? "提示文字" : "标题文字"}</span>
            <input
              disabled={!editable}
              maxLength={nodeType === "icon-background" ? 4 : 120}
              onChange={(event) => changeDraft({ ...draft, text: event.target.value })}
              value={draft.text}
            />
          </label>
        ) : null}
        {nodeType === "screen-title" ? (
          <label>
            <span>英文副标题</span>
            <input
              disabled={!editable}
              maxLength={160}
              onChange={(event) => changeDraft({ ...draft, subtitle: event.target.value })}
              value={draft.subtitle}
            />
          </label>
        ) : null}
        {showsAlign ? (
          <label>
            <span>内容对齐</span>
            <Select
              disabled={!editable}
              onValueChange={(value) => changeDraft({
                ...draft,
                align: value as DecorationProps["align"],
              })}
              value={draft.align}
            >
              <option value="left">左对齐</option>
              <option value="center">居中</option>
              <option value="right">右对齐</option>
            </Select>
          </label>
        ) : null}
        {nodeType === "datetime" ? (
          <div className="inspector-checkbox-grid">
            <label>
              <input
                checked={draft.showDate}
                disabled={!editable}
                onChange={(event) => changeDraft({ ...draft, showDate: event.target.checked })}
                type="checkbox"
              />
              <span>显示日期</span>
            </label>
            <label>
              <input
                checked={draft.showSeconds}
                disabled={!editable}
                onChange={(event) => changeDraft({ ...draft, showSeconds: event.target.checked })}
                type="checkbox"
              />
              <span>显示秒数</span>
            </label>
          </div>
        ) : null}
      </section>

      <section className="inspector-section">
        <div className="inspector-section-title"><strong>外观配置</strong><span>轻量样式</span></div>
        <div className="inspector-decoration-colors">
          {showsText || isAccent(nodeType) ? (
            <label><span>{isAccent(nodeType) ? "高光颜色" : "文字颜色"}</span><input aria-label={isAccent(nodeType) ? "高光颜色" : "文字颜色"} className="inspector-color-input" disabled={!editable} onChange={(event) => changeDraft({ ...draft, textColor: event.target.value })} type="color" value={draft.textColor} /></label>
          ) : null}
          <label><span>点缀颜色</span><input aria-label="点缀颜色" className="inspector-color-input" disabled={!editable} onChange={(event) => changeDraft({ ...draft, accentColor: event.target.value })} type="color" value={draft.accentColor} /></label>
          <label><span>{isAccent(nodeType) ? "衬色" : "背景颜色"}</span><input aria-label={isAccent(nodeType) ? "衬色" : "背景颜色"} className="inspector-color-input" disabled={!editable} onChange={(event) => changeDraft({ ...draft, fillColor: event.target.value })} type="color" value={draft.fillColor} /></label>
          <label><span>边框颜色</span><input aria-label="边框颜色" className="inspector-color-input" disabled={!editable} onChange={(event) => changeDraft({ ...draft, borderColor: event.target.value })} type="color" value={draft.borderColor} /></label>
        </div>
        <label>
          <span>整体透明度</span>
          <input disabled={!editable} max={1} min={0.05} onChange={(event) => changeDraft({ ...draft, opacity: event.target.value })} step={0.05} type="number" value={draft.opacity} />
        </label>
        {!validation.ok ? <p className="inspector-validation-error" role="alert">{validation.message}</p> : null}
      </section>

      <div className="inspector-note">
        <strong>{nodeType === "datetime" ? "共享时钟" : isAnimatedDecorationNodeType(nodeType) ? "轻量动画" : "自适应点缀"}</strong>
        <p>{nodeType === "datetime" ? "同一画布上的时间组件共享一个计时器，避免组件增多时重复刷新。" : isAnimatedDecorationNodeType(nodeType) ? "动效只使用浏览器合成动画；系统开启“减少动态效果”时会自动停在静态画面。" : "文字按组件容器重新排版，缩放时不会用 transform 拉伸字体。"}</p>
      </div>
    </aside>
  );
}

function ComponentConfigurationInspector({
  canvasDocument,
  editable,
  node,
  onModelEditorOpen,
  onNodeChange,
  onValidationChange,
  projectId,
}: ComponentInspectorProps) {
  useEffect(() => {
    if (!node) onValidationChange(null);
  }, [node, onValidationChange]);

  if (!node) {
    return <aside className="component-inspector is-empty"><div><span>⌖</span><strong>选择一个组件</strong><p>选中画布中的组件后，可在这里修改数据或外观。</p></div></aside>;
  }

  if (node.type === "dashboard-embed") {
    return <DashboardEmbedInspector key={node.id} projectId={projectId} editable={editable} node={node} onChange={onNodeChange} onValidationChange={onValidationChange} />;
  }
  if (isWidgetType(node.type)) {
    return <WidgetInspector key={node.id} canvasDocument={canvasDocument} editable={editable} node={node} onNodeChange={onNodeChange} onValidationChange={onValidationChange} />;
  }

  if (isMachineType(node.type)) {
    return <MachineInspector key={node.id} editable={editable} node={node} onNodeChange={onNodeChange} onValidationChange={onValidationChange} />;
  }

  if (isOrnamentNodeType(node.type)) {
    return <OrnamentInspector key={node.id} editable={editable} node={node} onNodeChange={onNodeChange} onValidationChange={onValidationChange} />;
  }

  if (isShapeNodeType(node.type)) {
    const parsed = parseShapeProps(node.props, node.type);
    if (!parsed.ok) {
      return <InvalidComponentInspector message={parsed.message} onValidationChange={onValidationChange} />;
    }
    return <ValidShapeInspector editable={editable} node={node} onNodeChange={onNodeChange} onValidationChange={onValidationChange} projectId={projectId} props={parsed.value} />;
  }

  if (isDecorationNodeType(node.type)) {
    const parsed = parseDecorationProps(node.type, node.props);
    if (!parsed.ok) {
      return <InvalidComponentInspector message={parsed.message} onValidationChange={onValidationChange} />;
    }
    return <ValidDecorationInspector editable={editable} node={node} onNodeChange={onNodeChange} onValidationChange={onValidationChange} projectId={projectId} props={parsed.value} />;
  }

  if (isPanelFrameNodeType(node.type)) {
    return (
      <PanelFrameInspector
        editable={editable}
        node={node}
        onNodeChange={onNodeChange}
        onValidationChange={onValidationChange}
      />
    );
  }

  if (isDashboardNodeType(node.type)) {
    return (
      <DashboardNodeInspector
        editable={editable}
        node={node}
        onNodeChange={onNodeChange}
        onValidationChange={onValidationChange}
      />
    );
  }

  if (isBasicNodeType(node.type)) {
    return (
      <BasicNodeInspector
        editable={editable}
        node={node}
        onNodeChange={onNodeChange}
        onValidationChange={onValidationChange}
        projectId={projectId}
      />
    );
  }

  if (isScene3DNodeType(node.type)) {
    return (
      <Scene3DInspector
        editable={editable}
        key={node.id}
        node={node}
        onNodeChange={onNodeChange}
        onValidationChange={onValidationChange}
      />
    );
  }

  if (isAssetDetailNodeType(node.type)) {
    return (
      <AssetDetailInspector
        editable={editable}
        key={node.id}
        node={node}
        onNodeChange={onNodeChange}
        onValidationChange={onValidationChange}
      />
    );
  }

  if (isModel3DNodeType(node.type)) {
    return (
      <Model3DLaunchInspector
        onNodeChange={onNodeChange}
        editable={editable}
        node={node}
        onModelEditorOpen={onModelEditorOpen}
        onValidationChange={onValidationChange}
      />
    );
  }

  if (!isChartNodeType(node.type)) {
    return <InvalidComponentInspector message={`不支持的组件类型：${node.type}`} onValidationChange={onValidationChange} />;
  }

  const parsed = parseChartProps(node.type, node.props);
  if (!parsed.ok) {
    return <InvalidComponentInspector message={parsed.message} onValidationChange={onValidationChange} />;
  }

  return <ValidChartInspector editable={editable} node={node} onNodeChange={onNodeChange} onValidationChange={onValidationChange} projectId={projectId} props={parsed.value} />;
}

export function ComponentInspector(props: ComponentInspectorProps) {
  const { node, editable, onNodeChange } = props;
  const [componentError, setComponentError] = useState<string | null>(null);
  const [iotError, setIotError] = useState<string | null>(null);
  const [stateError, setStateError] = useState<string | null>(null);
  useEffect(() => {
    props.onValidationChange(componentError ?? iotError ?? stateError);
    return () => props.onValidationChange(null);
  }, [componentError, iotError, stateError, props.onValidationChange]);
  if (!node) return <ComponentConfigurationInspector {...props} onValidationChange={setComponentError} />;
  return (
    <div className="component-inspector-stack">
      {props.datasetCatalog && (node.type === "data-table" || isChartNodeType(node.type)) &&
        <DatasetInspector catalog={props.datasetCatalog} node={node} editable={editable && !componentError && !iotError && !stateError} onChange={onNodeChange} />}
      {node.type === "process-pipe" && props.canvasDocument ? <PipeInspector key={`pipe-${node.id}`} node={node} document={props.canvasDocument} editable={editable} onChange={onNodeChange} onValidationChange={setComponentError} /> : <ComponentConfigurationInspector {...props} onValidationChange={setComponentError} />}
      <ComponentFunctionEditor key={node.id} node={node} projectId={props.projectId}
        editable={editable && !componentError && !iotError && !stateError} onNodeChange={onNodeChange} />
      {!datasetBinding(node) && <IotBindingInspector key={`iot-${node.id}`} node={node} document={props.canvasDocument} editable={editable} onNodeChange={onNodeChange} onValidationChange={setIotError} />}
      {!datasetBinding(node) && <StateBindingEditor key={`state-${node.id}`} binding={node.stateBinding} pipeControls={node.type === "process-pipe"} flowControls={node.type === "process-pipe"} disabled={!editable} onChange={stateBinding => { const next = { ...node }; if (stateBinding) next.stateBinding = stateBinding; else delete next.stateBinding; onNodeChange(next); }} onValidationChange={setStateError} />}
      <InspectorGroup title={node.type === "process-pipe" ? "分组与可见性" : "联动事件"} className="canvas-interaction-inspector"
        collapsible={node.type === "process-pipe"} summary={node.type === "process-pipe" ? node.interaction?.hiddenInPreview ? "默认隐藏" : "默认显示" : "预览态生效"}>
        {node.type !== "model-3d" && node.type !== "scene-3d" ? <>
          <label>显示分组 ID
            <input disabled={!editable} maxLength={120} placeholder="如 process-view" value={node.interaction?.visibilityGroup ?? ""} onChange={(event) => {
              const interaction = { clickActions: [], hiddenInPreview: false, ...node.interaction };
              if (event.target.value) interaction.visibilityGroup = event.target.value;
              else delete interaction.visibilityGroup;
              onNodeChange({ ...node, interaction });
            }} />
          </label>
          <label className="inspector-check-row">
            <input checked={node.interaction?.hiddenInPreview ?? false} disabled={!editable} type="checkbox" onChange={(event) => onNodeChange({ ...node, interaction: { ...node.interaction, clickActions: node.interaction?.clickActions ?? [], hiddenInPreview: event.target.checked } })} />
            <span>预览时默认隐藏（由联动事件显示）</span>
          </label>
        </> : null}
        {node.type === "process-pipe" ? <p className="inspector-help">管路外观由状态联动控制，点击事件请配置在设备组件上。</p> : node.type === "model-3d" || node.type === "scene-3d" ? (
          <p className="inspector-help">模型点击事件请在源 3D 项目中配置。3D 透明叠加层仅展示 2D 组件，不会重复加载这里的 3D 内容。</p>
        ) : <>
        <TwinActionEditor
          actions={node.interaction?.clickActions ?? []}
          assets={props.actionAssets}
          canvasDocument={props.canvasDocument}
          disabled={!editable}
          error={props.actionError}
          loading={props.actionLoading}
          onChange={(clickActions) => onNodeChange({ ...node, interaction: { ...node.interaction, clickActions, hiddenInPreview: node.interaction?.hiddenInPreview ?? false } })}
          scenes={props.actionScenes}
        />
        </>}
      </InspectorGroup>
    </div>
  );
}

function InvalidComponentInspector({ message, onValidationChange }: { message: string; onValidationChange: (message: string | null) => void }) {
  useEffect(() => {
    onValidationChange(message);
  }, [message, onValidationChange]);

  return <aside className="component-inspector is-empty"><div className="inspector-invalid"><strong>组件配置无法编辑</strong><p>{message}</p></div></aside>;
}
