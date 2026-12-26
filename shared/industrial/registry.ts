import { electronics } from "./electronics";
import { operations } from "./operations";
import { utilities } from "./utilities";
import { instruments } from "./instruments";
import { conveying } from "./conveying";
import { fluid } from "./fluid";
import { actuation } from "./actuation";
import { assembly } from "./assembly";
import { solder } from "./solder";
import { transport } from "./transport";
import type { MachineProps, MachineSpec } from "./spec";

const panels = { ...solder, ...assembly, ...transport, ...electronics, ...operations };
const definitions = { ...panels, ...conveying, ...fluid, ...actuation, ...instruments, ...utilities };
export type MachineType = keyof typeof definitions;
export const machines: Readonly<Record<MachineType, MachineSpec>> = definitions;
export const machineTypes = Object.keys(machines) as MachineType[];
export const isMachineType = (value: unknown): value is MachineType =>
  typeof value === "string" && Object.hasOwn(machines, value);

export function mapMachines<T>(project: (spec: MachineSpec, type: MachineType) => T): Record<MachineType, T> {
  return Object.fromEntries(machineTypes.map(type => [type, project(machines[type], type)])) as Record<MachineType, T>;
}

// A component is counted once, regardless of which presentation an author picks.
export const defaultsToGraphic = (type: MachineType) => !Object.hasOwn(panels, type);

export const machineLabels = mapMachines(spec => spec.label);
export const machineDefaultSizes = mapMachines((_, type) => defaultsToGraphic(type)
  ? { width: 240, height: 168 } : { width: 360, height: 200 });
export const machineMinimumSizes = mapMachines((_, type) => defaultsToGraphic(type)
  ? { width: 80, height: 56 } : { width: 180, height: 100 });

export function createMachineProps(type: MachineType): MachineProps {
  const spec = machines[type];
  return {
    title: spec.label,
    display: defaultsToGraphic(type) ? "graphic" : "panel",
    accentColor: "#55d8ff",
    motion: true,
    values: Object.fromEntries(Object.entries(spec.fields).map(([key, field]) => [key, field.initial])),
  };
}

type Parsed = { ok: true; value: MachineProps } | { ok: false; message: string };
const fail = (message: string): Parsed => ({ ok: false, message });
export function parseMachineProps(type: MachineType, props: Record<string, unknown>): Parsed {
  const { title, accentColor, display, motion, values, rotation, stretch } = props;
  if (Object.keys(props).some(k => !["title", "accentColor", "display", "motion", "values", "rotation", "stretch"].includes(k)))
    return fail("存在不支持的设备属性。");
  if (typeof title !== "string" || !title.trim() || Array.from(title).length > 40 || /[\x00-\x1f\x7f]/.test(title))
    return fail("设备名称须为 1–40 个可见字符。");
  if (typeof accentColor !== "string" || !/^#[0-9a-f]{6}$/i.test(accentColor)) return fail("请选择有效的设备颜色。");
  if ((display !== "panel" && display !== "symbol" && display !== "graphic") || typeof motion !== "boolean")
    return fail("设备显示设置无效。");
  if (rotation !== undefined && rotation !== 0 && rotation !== 90 && rotation !== 180 && rotation !== 270)
    return fail("图形方向无效。");
  if (stretch !== undefined && typeof stretch !== "boolean") return fail("图形缩放设置无效。");
  const spec = machines[type];
  if (!values || typeof values !== "object" || Array.isArray(values) ||
      Object.keys(values).some(key => !Object.hasOwn(spec.fields, key))) return fail("设备参数与当前类型不匹配。");
  const checked: Record<string, number> = {};
  for (const [key, field] of Object.entries(spec.fields)) {
    const n = (values as Record<string, unknown>)[key];
    if (!Object.hasOwn(values, key) || typeof n !== "number" || !Number.isFinite(n) ||
        n < field.min || n > field.max || (field.integer && !Number.isInteger(n)))
      return fail(field.label + "须为 " + field.min + "–" + field.max + " " + field.unit + (field.integer ? "（整数）" : "") + "。");
    checked[key] = n;
  }
  for (const { left, op, right, message } of spec.rules ?? []) {
    if (op === "<" ? checked[left] >= checked[right] : checked[left] > checked[right]) return fail(message);
  }
  return { ok: true, value: {
    title, accentColor, motion, display, values: checked,
    ...(rotation === undefined ? {} : { rotation }),
    ...(stretch === undefined ? {} : { stretch }),
  } };
}
