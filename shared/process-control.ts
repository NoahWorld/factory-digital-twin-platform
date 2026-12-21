import type { IotPointValue, IotValueType } from "./iot-embed";

// Shared authoring and generated backend validation budgets.
export const PROCESS_CONTROL_LIMITS = {
  maximumLabelLength: 80,
  maximumStates: 8,
  maximumStringValueLength: 1000,
  maximumSpeed: 30,
  maximumCoordinate: 16384,
  maximumWaypoints: 32,
  minimumWidth: 2,
  maximumWidth: 40,
  maximumNodeIdLength: 120,
} as const;

export type ProcessState = {
  particle?: keyof typeof particleNames;
  particleGap?: number;
  particleSize?: number;
  flowColor?: string;
  badgeMode?: "hide" | "name" | "reading";
  temperatureOverride?: number;
  label: string;
  operator: "eq" | "gt" | "gte" | "lt" | "lte";
  value: number | string | boolean;
  color: string;
  visible: boolean;
  flowing: boolean;
  direction: "forward" | "reverse";
  speed: number;
};
export type StateBinding = {
  pointKey: string;
  valueType: IotValueType;
  staleAfterSeconds: number;
  states: ProcessState[];
};
export type PipePoint = { x: number; y: number };
export type PipeEndpoint = PipePoint & { nodeId: string | null; port: "left" | "right" | "top" | "bottom" };
export type PipeMedia = {
  rotation?: number;
  kind: "electric" | "liquid" | "gas";
  name: string;
  position: number;
  showTemperature: boolean;
  source: "manual" | "online";
  temperature: number;
  pointKey: string;
  staleAfterSeconds: number;
  normal: number;
  warm: number;
  hot: number;
  lowColor: string;
  normalColor: string;
  warmColor: string;
  hotColor: string;
  missingColor: string;
  defaultColor: string;
};
export const particleNames = {
  dash: "长方形（默认）", bolt: "横向闪电", pulse: "电脉冲", arrows: "双箭头",
  drop: "水滴", wave: "波纹", beads: "液珠", wind: "卷风", breeze: "风线", bubbles: "气泡",
} as const;

export function mediaColor(m: PipeMedia, value: number | null) {
  if (!m.showTemperature) return m.defaultColor;
  if (value === null) return m.missingColor;
  return value >= m.hot ? m.hotColor : value >= m.warm ? m.warmColor : value >= m.normal ? m.normalColor : m.lowColor;
}

export type PipeProps = {
  showLabel?: boolean;
  media?: PipeMedia;
  particle?: keyof typeof particleNames;
  particleGap?: number;
  particleSize?: number;
  label: string;
  source: PipeEndpoint;
  target: PipeEndpoint;
  waypoints: PipePoint[];
  routing: "horizontal" | "vertical" | "curve" | "arc" | "rounded";
  flowColor?: string;
  arrowOrientation?: "auto" | "up" | "down" | "left" | "right";
  cornerRadius?: number;
  color: string;
  width: number;
  flowing: boolean;
  direction: "forward" | "reverse";
  speed: number;
};
type Result<T> = { ok: true; value: T } | { ok: false; message: string };
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: Record<string, unknown>, fields: string[]) => Object.keys(v).length === fields.length && fields.every(k => Object.hasOwn(v, k));
const number = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const label = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= PROCESS_CONTROL_LIMITS.maximumLabelLength && !/[\u0000-\u001f\u007f]/u.test(v);
const color = (v: unknown): v is string => typeof v === "string" && /^#[\da-f]{6}$/i.test(v);
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });

export function parseStateBinding(input: unknown): Result<StateBinding> {
  if (!object(input) || !exact(input, ["pointKey", "valueType", "staleAfterSeconds", "states"])) return fail("状态联动配置字段不完整或含未知字段。");
  if (typeof input.pointKey !== "string" || input.pointKey.length < 1 || input.pointKey.length > 200 || input.pointKey.trim() !== input.pointKey || /[\u0000-\u001f\u007f]/.test(input.pointKey)) return fail("点位名称须为 1–200 个字符，不能包含控制字符或首尾空格。");
  if (!["number", "boolean", "string"].includes(String(input.valueType))) return fail("点位类型无效。");
  if (!number(input.staleAfterSeconds, 1, 86400) || !Number.isInteger(input.staleAfterSeconds)) return fail("过期时间须为 1–86400 秒的整数。");
  if (!Array.isArray(input.states) || input.states.length < 1 || input.states.length > PROCESS_CONTROL_LIMITS.maximumStates) return fail("请配置 1–8 条状态规则，按顺序匹配。");
  for (const [i, state] of input.states.entries()) {
    if (!object(state) || !exact(state, ["label", "operator", "value", "color", "visible", "flowing", "direction", "speed", ...["particle","particleGap","particleSize","flowColor","badgeMode","temperatureOverride"].filter(k => Object.hasOwn(state,k))])) return fail(`状态 ${i + 1} 字段不完整或含未知字段。`);
    if (state.temperatureOverride !== undefined && (state.badgeMode !== undefined || !number(state.temperatureOverride, -273.15, 100000)))
      return fail("覆盖温度须为 -273.15 至 100000 °C，且不能同时设置其他胶囊模式。");
    if ((state.particle !== undefined && (typeof state.particle !== "string" || !Object.hasOwn(particleNames, state.particle)))
      || (state.particleGap !== undefined && !number(state.particleGap, 1, 512))
      || (state.particleSize !== undefined && !number(state.particleSize, 20, 200))
      || (state.flowColor !== undefined && !color(state.flowColor))
      || (state.badgeMode !== undefined && state.badgeMode !== "hide" && state.badgeMode !== "name" && !(state.badgeMode === "reading" && input.valueType === "number")))
      return fail("状态颗粒或温度配置无效，间距为 1–512 px，大小为 20–200%。");
    if (!label(state.label)) return fail(`状态 ${i + 1} 名称须为 1–80 个可读字符。`);
    if (!["eq", "gt", "gte", "lt", "lte"].includes(String(state.operator)) || input.valueType !== "number" && state.operator !== "eq") return fail(`状态 ${i + 1} 只能对数字使用大小比较。`);
    if (typeof state.value !== input.valueType || typeof state.value === "number" && !Number.isFinite(state.value) || typeof state.value === "string" && (state.value.length > PROCESS_CONTROL_LIMITS.maximumStringValueLength || !state.value.length)) return fail(`状态 ${i + 1} 比较值与点位类型不一致。`);
    if (!color(state.color) || typeof state.visible !== "boolean" || typeof state.flowing !== "boolean" || !["forward", "reverse"].includes(String(state.direction)) || !number(state.speed, 0, PROCESS_CONTROL_LIMITS.maximumSpeed)) return fail(`状态 ${i + 1} 显示参数无效（速度为 0–30）。`);
  }
  return { ok: true, value: input as StateBinding };
}

export function evaluateStateBinding(binding: StateBinding, point: IotPointValue | undefined, now: number, connectionError: string | null): Result<ProcessState> {
  const parsed = parseStateBinding(binding);
  if (!parsed.ok) return parsed;
  if (connectionError) return fail(connectionError);
  if (!point || point.quality === "unknown") return fail("点位数据未知");
  if (point.quality !== "good") return fail("点位质量异常");
  if (!Number.isFinite(point.timestamp) || point.timestamp <= 0 || point.timestamp > now + 300000) return fail("点位源时间异常");
  if (now - point.timestamp > binding.staleAfterSeconds * 1000) return fail("数据已过期");
  const value = point.value;
  if (typeof value !== binding.valueType || typeof value === "number" && !Number.isFinite(value)) return fail("点位值类型不匹配");
  const state = binding.states.find(s => s.operator === "eq" ? value === s.value : typeof value === "number" && typeof s.value === "number" && (
    s.operator === "gt" ? value > s.value : s.operator === "gte" ? value >= s.value : s.operator === "lt" ? value < s.value : value <= s.value));
  return state ? { ok: true, value: { ...state, flowing: state.flowing && state.speed > 0 } } : fail(`点位值 ${String(value)} 未匹配状态规则`);
}

const pointValid = (p: unknown): boolean => object(p) && number(p.x, 0, PROCESS_CONTROL_LIMITS.maximumCoordinate) && number(p.y, 0, PROCESS_CONTROL_LIMITS.maximumCoordinate);
export function parsePipeProps(input: unknown): Result<PipeProps> {
  if (!object(input) || !exact(input, ["label", "source", "target", "waypoints", "routing", "color", "width", "flowing", "direction", "speed", ...["showLabel","media","particle","particleGap","particleSize","flowColor", "arrowOrientation", "cornerRadius"].filter(k => Object.hasOwn(input, k))])) return fail("管路配置字段不完整或含未知字段。");
  if (input.showLabel !== undefined && typeof input.showLabel !== "boolean") return fail("管路名称显示设置无效。");
  if (!label(input.label) || !color(input.color) || !number(input.width, PROCESS_CONTROL_LIMITS.minimumWidth, PROCESS_CONTROL_LIMITS.maximumWidth) || !number(input.speed, 0, PROCESS_CONTROL_LIMITS.maximumSpeed) || typeof input.flowing !== "boolean" || !["forward", "reverse"].includes(String(input.direction)) || !["horizontal", "vertical", "curve", "arc", "rounded"].includes(String(input.routing))) return fail("管路外观或速度参数无效。");
  if (input.particle !== undefined && (typeof input.particle !== "string" || !Object.hasOwn(particleNames, input.particle))) return fail("流动颗粒无效。");
  if (input.particleGap !== undefined && !number(input.particleGap, 1, 512)) return fail("颗粒间距范围为 1–512 像素。");
  if (input.particleSize !== undefined && !number(input.particleSize, 20, 200)) return fail("颗粒大小范围为 20–200%。");
  const m = input.media;
  if (m !== undefined) {
    if (!object(m) || !exact(m, ["kind","name","position","showTemperature","source","temperature","pointKey","staleAfterSeconds","normal","warm","hot","lowColor","normalColor","warmColor","hotColor","missingColor","defaultColor", ...(Object.hasOwn(m, "rotation") ? ["rotation"] : [])])
      || !["electric","liquid","gas"].some(k => k === m.kind) || !label(m.name) || !number(m.position, 0, 100)
      || typeof m.showTemperature !== "boolean" || (m.source !== "manual" && m.source !== "online")
      || ![m.lowColor,m.normalColor,m.warmColor,m.hotColor,m.missingColor,m.defaultColor].every(color)) return fail("请检查介质名称、位置和颜色。");
    if (m.rotation !== undefined && !number(m.rotation, -360, 360)) return fail("胶囊旋转角度范围为 -360° 至 360°。");
    if (!number(m.temperature,-273.15,100000) || !number(m.normal,-273.15,100000) || !number(m.warm,-273.15,100000) || !number(m.hot,-273.15,100000)
      || m.normal >= m.warm || m.warm >= m.hot) return fail("温度范围为 -273.15 至 100000 °C，常温、偏热、高温起点须依次升高。");
    if (typeof m.pointKey !== "string" || m.pointKey.length > 200 || m.pointKey.trim() !== m.pointKey || /[\u0000-\u001f\u007f]/.test(m.pointKey)
      || (m.showTemperature && m.source === "online" && !m.pointKey)
      || !number(m.staleAfterSeconds,1,86400) || !Number.isInteger(m.staleAfterSeconds)) return fail("请填写在线温度点位，过期时间为 1–86400 秒的整数。");
  }
  if (input.flowColor !== undefined && !color(input.flowColor)) return fail("流动颜色无效。");
  if (input.arrowOrientation !== undefined && !["auto", "up", "down", "left", "right"].some(v => v === input.arrowOrientation)) return fail("箭头朝向无效。");
  if (input.cornerRadius !== undefined && !number(input.cornerRadius, 1, 512)) return fail("圆角半径范围为 1–512 像素。");
  for (const key of ["source", "target"]) {
    const end = input[key];
    if (!object(end) || !exact(end, ["x", "y", "nodeId", "port"]) || !pointValid(end) || !(end.nodeId === null || typeof end.nodeId === "string" && end.nodeId.length > 0 && end.nodeId.length <= PROCESS_CONTROL_LIMITS.maximumNodeIdLength) || !["left", "right", "top", "bottom"].includes(String(end.port))) return fail("管路端点无效。");
  }
  if (!Array.isArray(input.waypoints) || input.waypoints.length > PROCESS_CONTROL_LIMITS.maximumWaypoints || input.waypoints.some(p => !object(p) || !pointValid(p) || !exact(p, ["x", "y"]))) return fail("管路最多支持 32 个途经点，坐标范围 0–16384。");
  if (input.routing === "arc" && input.waypoints.length > 1) return fail("三点圆弧最多保留一个途经点。");
  return { ok: true, value: input as PipeProps };
}

export type PipeAnchorNode = { id: string; type: string; x: number; y: number; width: number; height: number; props: Record<string, unknown> };
export function pipeEndpoint(end: PipeEndpoint, nodes: readonly PipeAnchorNode[]): PipePoint {
  if (!end.nodeId) return { x: end.x, y: end.y };
  const node = nodes.find(n => n.id === end.nodeId && n.type !== "process-pipe");
  if (!node) throw new Error(`管路连接的组件 ${end.nodeId} 不存在，请重新连接。`);
  return { x: node.x + (end.port === "left" ? 0 : end.port === "right" ? node.width : node.width / 2), y: node.y + (end.port === "top" ? 0 : end.port === "bottom" ? node.height : node.height / 2) };
}
export function pipeRoute(props: PipeProps, nodes: readonly PipeAnchorNode[]): PipePoint[] {
  const source = pipeEndpoint(props.source, nodes), target = pipeEndpoint(props.target, nodes);
  if (props.routing === "arc") return [source, ...props.waypoints, target];
  const stub = (p: PipePoint, end: PipeEndpoint) => ({ x: p.x + (end.port === "left" ? -24 : end.port === "right" ? 24 : 0), y: p.y + (end.port === "top" ? -24 : end.port === "bottom" ? 24 : 0) });
  const controls = [source, ...(props.source.nodeId ? [stub(source, props.source)] : []), ...props.waypoints, ...(props.target.nodeId ? [stub(target, props.target)] : []), target];
  const route: PipePoint[] = [];
  for (const p of controls) {
    const prev = route.at(-1);
    if (props.routing !== "curve" && prev && prev.x !== p.x && prev.y !== p.y) route.push(props.routing !== "vertical" ? { x: p.x, y: prev.y } : { x: prev.x, y: p.y });
    if (!prev || prev.x !== p.x || prev.y !== p.y) route.push(p);
  }
  return route;
}
// Keep each cubic inside its segment bounds and pass through every editable waypoint.
export function pipeCurvePath(route: readonly PipePoint[], format = (p: PipePoint) => p.x + "," + p.y) {
  const tangent = (i: number, axis: "x" | "y") => {
    const a = route[i - 1], b = route[i], c = route[i + 1];
    if (!a || !c) {
      const other = a ?? c;
      const horizontal = Math.abs(other.x - b.x) >= Math.abs(other.y - b.y);
      if (horizontal !== (axis === "x")) return 0;
      return (a ? b[axis] - a[axis] : c[axis] - b[axis]) / 2;
    }
    const left = b[axis] - a[axis], right = c[axis] - b[axis];
    return left * right > 0 ? Math.sign(left) * Math.min(Math.abs(left), Math.abs(right)) / 3 : 0;
  };
  const handle = (i: number, sign: number) => format({
    x: route[i].x + sign * tangent(i, "x"),
    y: route[i].y + sign * tangent(i, "y"),
  });
  return route.map((p, i) => i ? "C" + handle(i - 1, 1) + " " + handle(i, -1) + " " + format(p) : "M" + format(p)).join(" ");
}

export function pipePath(route: readonly PipePoint[], routing: PipeProps["routing"], radius = 24, sx = 1, sy = 1) {
  const xy = (p: PipePoint) => (p.x * sx) + "," + (p.y * sy);
  if (routing === "curve") return pipeCurvePath(route, xy);
  const line = () => route.map((p, i) => (i ? "L" : "M") + xy(p)).join(" ");
  if (routing === "arc" && route.length === 3) {
    const [a, b, c] = route;
    const ux = a.x - b.x, uy = a.y - b.y, vx = c.x - b.x, vy = c.y - b.y;
    const cross = ux * vy - uy * vx;
    if (!cross) return line();
    // Circumradius from triangle area. An obtuse inscribed angle selects the minor arc.
    const r = Math.hypot(ux, uy) * Math.hypot(vx, vy) * Math.hypot(c.x - a.x, c.y - a.y) / (2 * Math.abs(cross));
    const large = ux * vx + uy * vy > 0 ? 1 : 0;
    return `M${xy(a)} A${r * sx},${r * sy} 0 ${large} ${cross < 0 ? 1 : 0} ${xy(c)}`;
  }
  if (routing !== "rounded" || route.length < 3) return line();
  const commands = ["M" + xy(route[0])];
  for (let i = 1; i < route.length - 1; i++) {
    const a = route[i - 1], b = route[i], c = route[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, ex = c.x - b.x, ey = c.y - b.y;
    const cross = dx * ey - dy * ex;
    const r = Math.min(radius, Math.hypot(dx, dy) / 2, Math.hypot(ex, ey) / 2);
    if (!cross || !r) { commands.push("L" + xy(b)); continue; }
    const start = { x: b.x - Math.sign(dx) * r, y: b.y - Math.sign(dy) * r };
    const end = { x: b.x + Math.sign(ex) * r, y: b.y + Math.sign(ey) * r };
    commands.push(`L${xy(start)} A${r * sx},${r * sy} 0 0 ${cross > 0 ? 1 : 0} ${xy(end)}`);
  }
  return [...commands, "L" + xy(route[route.length - 1])].join(" ");
}

export function validatePipeReferences(nodes: readonly PipeAnchorNode[]): Result<true> {
  for (const node of nodes) if (node.type === "process-pipe") {
    const parsed = parsePipeProps(node.props);
    if (!parsed.ok) return fail(`${node.id}：${parsed.message}`);
    for (const end of [parsed.value.source, parsed.value.target]) if (end.nodeId && !nodes.some(n => n.id === end.nodeId && n.type !== "process-pipe")) return fail(`管路「${parsed.value.label}」连接的组件不存在，请先重新连接或删除管路。`);
  }
  return { ok: true, value: true };
}
export const createPipeProps = (x: number, y: number): PipeProps => ({ label: "工艺管路", source: { nodeId: null, port: "right", x, y: y + 40 }, target: { nodeId: null, port: "left", x: x + 280, y: y + 120 }, waypoints: [], routing: "horizontal", color: "#38bdf8", width: 10, flowing: false, direction: "forward", speed: 1 });
