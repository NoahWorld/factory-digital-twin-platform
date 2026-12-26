import { isDiagramPath } from "./diagram-paths";
import { drawDiagram } from "./draw-diagram";

type Direction = "up" | "right" | "down" | "left";
type Point = readonly [number, number];

const coordinate = (n: number) => Number(n.toFixed(6));

/** Geometry is in node pixels. Use round SVG joins so acute corners stay inside the inset. */
export function shapePath(
  type: string,
  width: number,
  height: number,
  borderWidth: number,
  direction?: Direction,
  ratio?: number,
): string {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return "";

  const stroke = Number.isFinite(borderWidth) ? Math.max(0, borderWidth) : 0;
  const inset = Math.min(stroke, width, height) / 2;
  const w = width - 2 * inset;
  const h = height - 2 * inset;
  const point = (x: number, y: number) => `${coordinate(inset + x * w)} ${coordinate(inset + y * h)}`;

  if (type === "ellipse") {
    const arc = `A ${coordinate(w / 2)} ${coordinate(h / 2)} 0 0 1`;
    return `M ${point(0, 0.5)} ${arc} ${point(1, 0.5)} ${arc} ${point(0, 0.5)} Z`;
  }

  // Rotate the unit polygon before scaling to avoid distorting a non-square node.
  const facing = direction ?? (type === "triangle" || type === "trapezoid" ? "up" : "right");
  const project = ([x, y]: Point) => {
    switch (facing) {
      case "up": return point(y, 1 - x);
      case "left": return point(1 - x, 1 - y);
      case "down": return point(1 - y, x);
      default: return point(x, y);
    }
  };
  const fraction = (fallback: number) =>
    typeof ratio === "number" && Number.isFinite(ratio) ? Math.min(90, Math.max(10, ratio)) / 100 : fallback;

  if (isDiagramPath(type)) {
    const vertical = facing === "up" || facing === "down";
    return drawDiagram(type, project, fraction(.5), vertical ? h : w, vertical ? w : h);
  }
  let polygon: Point[];
  switch (type) {
    case "triangle":
      polygon = [[0, 0], [1, 0.5], [0, 1]];
      break;
    case "diamond":
      polygon = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
      break;
    case "hexagon": {
      const cut = fraction(0.4) / 2;
      polygon = [[cut, 0], [1 - cut, 0], [1, 0.5], [1 - cut, 1], [cut, 1], [0, 0.5]];
      break;
    }
    case "trapezoid": {
      const gap = (1 - fraction(0.6)) / 2;
      polygon = [[0, 0], [1, gap], [1, 1 - gap], [0, 1]];
      break;
    }
    case "block-arrow": {
      const gap = (1 - fraction(0.42)) / 2;
      // Keep the arrowhead compact when the shaft is stretched across the canvas.
      const vertical = facing === "up" || facing === "down";
      const length = vertical ? h : w;
      const breadth = vertical ? w : h;
      const neck = length > 0 ? 1 - Math.min(0.45, 0.6 * breadth / length) : 0.55;
      polygon = [[0, gap], [neck, gap], [neck, 0], [1, 0.5], [neck, 1], [neck, 1 - gap], [0, 1 - gap]];
      break;
    }
    default:
      return "";
  }

  return `M ${polygon.map(project).join(" L ")} Z`;
}
