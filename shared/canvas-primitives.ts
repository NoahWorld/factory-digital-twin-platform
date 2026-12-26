import { isOpenPath, mapDiagram } from "./diagram-paths";
import { mapDashboardAccents } from "./dashboard-accents";

// Shared by the editor, cover renderer, API and the generated Java contract.
export type ShapeProps = {
  fillColor: string;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  opacity: number;
  direction?: "up" | "right" | "down" | "left";
  ratio?: number;
  outlineOnly?: boolean;
};

const shape = (fillColor: string, borderColor: string, direction?: ShapeProps["direction"], ratio?: number): ShapeProps => ({
  fillColor, borderColor, borderWidth: 2, borderRadius: 0, opacity: 0.92, outlineOnly: false,
  ...(direction ? { direction } : {}), ...(ratio === undefined ? {} : { ratio }),
});

export const pathDefaults = {
  ...mapDiagram<ShapeProps>(spec => spec.defaults),
  triangle: shape("#c68028", "#ffcf71", "up"),
  diamond: shape("#1f7390", "#63e1ff"),
  hexagon: shape("#116d68", "#60efd0", "right", 40),
  trapezoid: shape("#465fb3", "#9dbbff", "up", 60),
  "block-arrow": shape("#168cbe", "#70defa", "right", 42),
  ellipse: shape("#6958b3", "#c2acff"),
};
export type PathShape = keyof typeof pathDefaults;

const accent = (accentColor: string, borderColor: string, fillColor: string) => ({
  text: "", subtitle: "", textColor: "#edfaff", accentColor, borderColor, fillColor,
  opacity: 1, align: "center" as const, showDate: true, showSeconds: true,
});
export const accentDefaults = {
  ...mapDashboardAccents(entry => accent(entry.accentColor, entry.borderColor, entry.fillColor)),
  "light-divider": accent("#50dbff", "#34739c", "#0d3c64"),
  "focus-corners": accent("#59e4ce", "#389ba0", "#114c55"),
  "pulse-marker": accent("#ffb34f", "#ffdb90", "#943c13"),
  "wave-bars": accent("#7eafff", "#8c77fa", "#33468c"),
};
export type AccentType = keyof typeof accentDefaults;
export const isPathShape = (v: unknown): v is PathShape => typeof v === "string" && Object.hasOwn(pathDefaults, v);
export const isAccent = (v: unknown): v is AccentType => typeof v === "string" && Object.hasOwn(accentDefaults, v);

export const primitiveMinimumSizes = {
  ...mapDiagram(() => ({width:32, height:32})),
  ...mapDashboardAccents(entry => entry.minimum),
  triangle: { width: 32, height: 32 },
  diamond: { width: 32, height: 32 },
  hexagon: { width: 32, height: 32 },
  trapezoid: { width: 32, height: 32 },
  "block-arrow": { width: 32, height: 32 },
  ellipse: { width: 32, height: 32 },
  "light-divider": { width: 100, height: 16 },
  "focus-corners": { width: 64, height: 48 },
  "pulse-marker": { width: 24, height: 24 },
  "wave-bars": { width: 84, height: 32 },
} satisfies Record<PathShape | AccentType, { width: number; height: number }>;

export type ShapeResult = { ok: true; value: ShapeProps } | { ok: false; message: string };
export function parseShapeProps(props: Record<string, unknown>, type?: string): ShapeResult {
  const { fillColor, borderColor, borderWidth, borderRadius, opacity, direction, ratio, outlineOnly } = props;
  if (typeof fillColor !== "string" || !/^#[0-9a-fA-F]{6}$/.test(fillColor) ||
      typeof borderColor !== "string" || !/^#[0-9a-fA-F]{6}$/.test(borderColor)) {
    return { ok: false, message: "填充色和边框色必须是六位十六进制颜色" };
  }
  if (typeof borderWidth !== "number" || !Number.isFinite(borderWidth) || borderWidth < 0 || borderWidth > 20) {
    return { ok: false, message: "边框宽度须在 0–20 之间" };
  }
  if (typeof borderRadius !== "number" || !Number.isFinite(borderRadius) || borderRadius < 0 || borderRadius > 200) {
    return { ok: false, message: "圆角须在 0–200 之间" };
  }
  if (typeof opacity !== "number" || !Number.isFinite(opacity) || opacity < 0.05 || opacity > 1) {
    return { ok: false, message: "透明度须在 0.05–1 之间" };
  }
  const value: ShapeProps = { fillColor, borderColor, borderWidth, borderRadius, opacity };
  const defaults = isPathShape(type) ? pathDefaults[type] : undefined;
  if (direction !== undefined) {
    if ((type && !defaults?.direction) || (direction !== "up" && direction !== "right" && direction !== "down" && direction !== "left")) {
      return { ok: false, message: "请选择该图形支持的方向" };
    }
    value.direction = direction;
  }
  if (ratio !== undefined) {
    if ((type && !defaults?.ratio) || typeof ratio !== "number" || !Number.isFinite(ratio) || ratio < 10 || ratio > 90) {
      return { ok: false, message: "图形比例须在 10–90 之间" };
    }
    value.ratio = ratio;
  }
  if (type && isOpenPath(type) && (!borderWidth || outlineOnly === false)) {
    return { ok:false, message:"开放路径必须保留轮廓和大于零的线宽" };
  }
  if (outlineOnly !== undefined) {
    if ((type && !defaults) || typeof outlineOnly !== "boolean") return { ok: false, message: "轮廓设置无效" };
    if (outlineOnly && !borderWidth) return { ok: false, message: "仅显示轮廓时，边框宽度须大于 0" };
    value.outlineOnly = outlineOnly;
  }
  return { ok: true, value };
}
