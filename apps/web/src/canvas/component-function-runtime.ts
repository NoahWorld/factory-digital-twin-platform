import { compileComponentScript } from "../../../../shared/component-script";
import { COMPONENT_FUNCTION_LIMIT } from "../../../../shared/component-function";
import { parseDashboardEmbedProps } from "../../../../shared/dashboard-embed";
import { isMachineType, parseMachineProps } from "../../../../shared/industrial/registry";
import { isWidgetType, parseWidgetProps } from "../../../../shared/widgets/registry";
import { isOrnamentNodeType, parseOrnamentProps } from "../../../../shared/canvas-ornaments";
import { parsePipeProps } from "../../../../shared/process-control";
import {
  type CanvasNode, isBasicNodeType, isChartNodeType, isDashboardNodeType, isDecorationNodeType,
  isPanelFrameNodeType, isShapeNodeType, isSquareNodeType, minimumNodeSizes,
  parseBasicProps, parseChartProps, parseDashboardProps, parseDecorationProps, parsePanelFrameProps,
  parseShapeProps, parseModel3DProps, parseScene3DProps, parseAssetDetailProps,
} from "./types";

// Allow presentation and values only. URLs, credentials, event actions, scene links,
// resource identifiers and pipe endpoints never enter the interpreter.
const displayFields = new Set([
  "title", "subtitle", "text", "unit", "value", "values", "maximum", "categories", "rows", "columns",
  "label", "emptyText", "enterText", "exitText", "offText", "onText", "alt", "placeholder",
  "color", "textColor", "fillColor", "accentColor", "iconColor", "borderColor", "backgroundColor",
  "borderRadius", "borderWidth", "backgroundOpacity", "opacity", "fontSize", "fontWeight",
  "align", "italic", "underline", "letterSpacing", "padding", "scrollMode", "scrollDuration",
  "cornerSize", "glowStrength", "headerHeight", "highlightColumn", "iconSize", "rotation",
  "strokeWidth", "outlineOnly", "gap", "ratio", "maximumMetrics", "showMetadata", "showHeader",
  "showDate", "showSeconds", "showDots", "showArrows", "display", "motion", "direction",
  "flowing", "speed", "showGrid", "autoRotate", "rotationSpeed", "playAnimations", "animationSpeed",
]);

export function writableFunctionProps(node: CanvasNode): string[] {
  return Object.keys(node.props).filter(key => displayFields.has(key));
}

/** The inspector and interpreter expose exactly the same component fields. */
export function functionComponent(node: CanvasNode, visible = true) {
  const props = Object.fromEntries(writableFunctionProps(node).map(key => [key, node.props[key]]));
  const { id, type, x, y, width, height, zIndex } = node;
  return { id, type, x, y, width, height, zIndex, visible, props };
}

export function functionFieldSuffix(field: string): string {
  return /^[a-zA-Z_$][\w$]*$/.test(field) ? "." + field : "[" + JSON.stringify(field) + "]";
}

// Show concrete machine fields, and the first item as the pattern for arrays of readings.
export function functionPropPaths(node: CanvasNode): string[] {
  function paths(key: string, value: unknown, depth: number): string[] {
    if (depth >= 4 || !value || typeof value !== "object") return [key];
    if (Array.isArray(value)) return value.length ? [key, ...paths(key + "[0]", value[0], depth + 1)] : [key];
    return Object.entries(value).flatMap(([field, child]) => paths(key + functionFieldSuffix(field), child, depth + 1));
  }
  return writableFunctionProps(node).flatMap(key => paths("props." + key, node.props[key], 0));
}

function checkProperties({ type }: CanvasNode, props: CanvasNode["props"]) {
  if (isBasicNodeType(type)) return parseBasicProps(type, props);
  if (isChartNodeType(type)) return parseChartProps(type, props);
  if (isWidgetType(type)) return parseWidgetProps(type, props);
  if (isMachineType(type)) return parseMachineProps(type, props);
  if (isOrnamentNodeType(type)) return parseOrnamentProps(type, props);
  if (isShapeNodeType(type)) return parseShapeProps(props, type);
  if (isDashboardNodeType(type)) return parseDashboardProps(type, props);
  if (isDecorationNodeType(type)) return parseDecorationProps(type, props);
  if (isPanelFrameNodeType(type)) return parsePanelFrameProps(props);
  if (type === "process-pipe") return parsePipeProps(props);
  if (type === "dashboard-embed") return parseDashboardEmbedProps(props);
  if (type === "model-3d") return parseModel3DProps(props);
  if (type === "scene-3d") return parseScene3DProps(props);
  return parseAssetDetailProps(props);
}

function range(name: string, value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max)
    throw new Error(name + " 须为 " + min + " 至 " + max + " 的数值");
  return value;
}

export type FunctionView = { node: CanvasNode; visible: boolean };
export type ComponentEvent = Record<string, unknown>;

/** Reuse the same interpreter and property checks for the test pane and real frames. */
export function compileNodeFunction(node: CanvasNode, code: string) {
  if (!code.trim() || code.length > COMPONENT_FUNCTION_LIMIT) throw new Error("函数体需要 1 至 4096 个字符");
  const execute = compileComponentScript(code);
  const keys = writableFunctionProps(node);
  const min = minimumNodeSizes[node.type];

  return (data: unknown, event: ComponentEvent, base: FunctionView = { node, visible: true }): FunctionView => {
    const n = base.node;
    const result = execute(functionComponent(n, base.visible), data, event);
    const x = range("x", result.x, -7680, 7680);
    const y = range("y", result.y, -4320, 4320);
    const width = range("width", result.width, min.width, 3840);
    const height = range("height", result.height, min.height, 2160);
    const zIndex = range("zIndex", result.zIndex, 0, 100000);
    if (!Number.isInteger(zIndex)) throw new Error("zIndex 须为整数");
    if (isSquareNodeType(n.type) && width !== height) throw new Error("该组件的宽高须相同");
    if (typeof result.visible !== "boolean") throw new Error("visible 须为 true 或 false");
    const updates = result.props;
    if (!updates || typeof updates !== "object" || Array.isArray(updates)) throw new Error("请修改 props 下的具体属性");
    const props = { ...n.props };
    for (const [key, value] of Object.entries(updates)) {
      if (!keys.includes(key)) throw new Error("此组件不支持修改 props." + key);
      props[key] = value;
    }
    const checked = checkProperties(n, props);
    if (!checked.ok) throw new Error(checked.message);
    return { node: { ...n, x, y, width, height, zIndex, props: { ...checked.value } }, visible: result.visible };
  };
}
