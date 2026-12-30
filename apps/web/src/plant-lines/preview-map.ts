import { deviceLabel, deviceTitle, type Device } from "./model";
import type { PlantModelView } from "../../../../shared/plant-playback";
import { lineGraph, type LineEdge, type LineNode } from "./line-graph";
import type { PreviewControls, PreviewProps, PreviewTheme } from "./preview-scene";
import type { ReplayPose } from "./replay-scene";
import { stateLight, type SceneReadings } from "./dynamic-scene";
import { dynamicText } from "./dynamics";

type Point = { x: number; y: number };
type Rect = { left: number; top: number; right: number; bottom: number };

// Occupancy in screen space keeps dense labels readable at every zoom level.
function labelSpace() {
  const cells = new Set<string>();
  return (box: Rect, force = false) => {
    const keys: string[] = [];
    for (let x = Math.floor(box.left / 6); x <= Math.floor(box.right / 6); x++) {
      for (let y = Math.floor(box.top / 5); y <= Math.floor(box.bottom / 5); y++) {
        const key = x + ":" + y;
        if (!force && cells.has(key)) return false;
        keys.push(key);
      }
    }
    keys.forEach(k => cells.add(k));
    return true;
  };
}

function arrow(ctx: CanvasRenderingContext2D, a: Point, b: Point, radius: number, paired: boolean, hot: boolean,
  transfer = 0, theme?: PreviewTheme) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  const bend = paired;
  const offset = Math.max(18, Math.min(36, distance * .32));
  const cx = (a.x + b.x) / 2 + (bend ? dy * offset / (distance || 1) : 0);
  const cy = (a.y + b.y) / 2 - (bend ? dx * offset / (distance || 1) : 0);
  const angle = distance < 1 ? Math.PI * .78 : Math.atan2(b.y - cy, b.x - cx);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const inset = radius / Math.max(Math.abs(cos), Math.abs(sin) / .82) + 1;
  const x = b.x - cos * inset, y = b.y - sin * inset;
  const loop = distance < 1;
  // When zoomed out, shrink arrowheads to the free segment between symbols.
  // A short straight conveyor should not turn into a loop in the overview.
  const head = bend || loop ? 7 : Math.max(0, Math.min(10, radius * 1.25, distance - inset * 2));
  ctx.strokeStyle = hot ? theme?.accentColor ?? "#75fbd0" : theme?.borderColor ?? "#517b8c";
  ctx.lineWidth = hot ? 2.3 : 1.65;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  if (loop) ctx.bezierCurveTo(a.x - 29, a.y - 34, b.x + 30, b.y - 34, x, y);
  else if (bend) ctx.quadraticCurveTo(cx, cy, x, y);
  else ctx.lineTo(b.x, b.y);
  ctx.stroke();
  if (transfer > 0 && !loop) {
    const t = transfer, u = 1 - t;
    const px = u * u * a.x + 2 * u * t * cx + t * t * x;
    const py = u * u * a.y + 2 * u * t * cy + t * t * y;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(u * (cy - a.y) + t * (y - cy), u * (cx - a.x) + t * (x - cx)));
    ctx.fillStyle = "#063349";
    ctx.fillRect(-7, -5, 14, 10);
    ctx.fillStyle = "#28efbf";
    ctx.fillRect(-5, -3, 10, 6);
    ctx.fillStyle = "#edfffd";
    ctx.fillRect(-3, -3, 2, 6);
    ctx.restore();
  }
  if (head < 1.2) return;
  ctx.fillStyle = hot ? theme?.accentColor ?? "#8effda" : theme?.borderColor ?? "#7cc5ce";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - cos * head - sin * head * .55, y - sin * head + cos * head * .55);
  ctx.lineTo(x - cos * head + sin * head * .55, y - sin * head - cos * head * .55);
  ctx.closePath();
  ctx.fill();
}

export function mountMap(host: HTMLDivElement, { projectId, frame, onSelect }: PreviewProps,
  note: (s: string) => void): PreviewControls | undefined {
  const { positions, nodes, edges } = lineGraph(frame);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!nodes.length || !context) return;
  const ctx = context;
  let theme: PreviewTheme | undefined;
  canvas.setAttribute("aria-label", "Plant 线路关系图，" + nodes.length + " 个节点，" + edges.length + " 条有向连接");
  host.append(canvas);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { x, y } of nodes) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const home = { x: (maxX + minX) / 2, y: (maxY + minY) / 2 };
  const center = { ...home };
  let modelView: PlantModelView | undefined;
  let manual = false;
  let width = 0, height = 0, scale = 1, zoom = 1, raf = 0;
  let active: LineNode | undefined, hover: LineNode | undefined;
  let pose: ReplayPose | undefined;
  let readings: SceneReadings | undefined;
  const points = new Map<LineNode, Point>();
  const labels = new Map<LineNode, Rect>();
  const hit = (x: number, y: number) => {
    let nearest: LineNode | undefined;
    let min = 11;
    for (const [node, p] of points) {
      const distance = Math.hypot(p.x - x, p.y - y);
      if (distance < min) { min = distance; nearest = node; }
    }
    if (nearest) return nearest;
    for (const [node, r] of labels) {
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return node;
    }
  };

  function paint() {
    raf = 0;
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    const factor = scale * zoom;
    const dx = width / 2 - center.x * factor;
    const dy = (height + 20) / 2 - center.y * factor;
    const radius = nodes.length < 45 ? 8 : Math.min(8, 3.5 * Math.sqrt(zoom));
    const halfH = radius * .8;
    points.clear();
    labels.clear();
    for (const n of nodes) {
      const slot = n.slot;
      points.set(n, { x: dx + n.x * factor + slot * 28, y: dy + n.y * factor });
    }
    const focus = hover ?? active;
    const transfers = new Map<string, number>();
    for (const piece of pose?.pieces ?? []) {
      if (piece.fraction > 0) transfers.set(piece.at + ":" + piece.to, piece.fraction);
    }
    function connection({ from, to, paired }: LineEdge, focus: boolean) {
      const transfer = transfers.get(from.item.id + ":" + to.item.id);
      arrow(ctx, points.get(from)!, points.get(to)!, radius, paired, focus || !!transfer, transfer, theme);
    }
    const incident: LineEdge[] = [];
    for (const edge of edges) {
      if (edge.from === focus || edge.to === focus) incident.push(edge);
      else connection(edge, false);
    }
    for (const edge of incident) connection(edge, true);

    const reserve = labelSpace();
    const visible: LineNode[] = [];
    function marker(n: LineNode) {
      const { x, y } = points.get(n)!;
      ctx.beginPath();
      ctx.roundRect(x - radius, y - halfH, radius * 2, halfH * 2, 2);
      const count = pose?.counts.get(n.item.id);
      const reading = readings?.get(n.item.id);
      // The schematic keeps Plant's 2D topology fixed. A hidden 3D mesh can
      // still have a live material-flow node.
      ctx.fillStyle = reading?.state ? stateLight(reading.state) : count ? "#28efbf" : n.color;
      ctx.fill();
      ctx.strokeStyle = n === active ? theme?.textColor ?? "#ffffff" : n === hover ? theme?.accentColor ?? "#83ffdb" : theme?.surfaceColor ?? "#10233a";
      ctx.lineWidth = n === active ? 3 : n === hover ? 2 : 1;
      ctx.stroke();
      if (count) {
        ctx.beginPath();
        ctx.roundRect(x - radius - 3, y - halfH - 3, radius * 2 + 6, halfH * 2 + 6, 4);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#28efbf";
        ctx.stroke();
        if (radius >= 7) {
          ctx.font = "bold 10px system-ui";
          ctx.textBaseline = "middle";
          ctx.textAlign = "center";
          ctx.fillStyle = "#072d36";
          ctx.fillText(count > 99 ? "99+" : String(count), x, y, radius * 2 - 1);
        }
      }
    }
    for (const [n, { x, y }] of points) {
      if (x < -radius || x > width + radius || y < -radius || y > height + radius) continue;
      reserve({ left: x - radius, top: y - halfH, right: x + radius, bottom: y + halfH }, true);
      if (n !== active && n !== hover) { marker(n); visible.push(n); }
    }
    if (active) { marker(active); visible.unshift(active); }
    if (hover && hover !== active) { marker(hover); visible.unshift(hover); }
    ctx.font = "500 11px 'Microsoft YaHei', system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    for (const n of visible) {
      const { x, y } = points.get(n)!;
      if (x < -10 || x > width + 10 || y < -10 || y > height + 10) continue;
      const hot = n === active || n === hover;
      if (!hot && nodes.length > 70 && zoom < 1.6 && n.item.type !== "Source" && n.item.type !== "Drain") continue;
      const reading = readings?.get(n.item.id);
      const status = reading?.display ?? (reading?.state && hot ? dynamicText("state", reading.state) : "");
      const text = deviceLabel(n.item) + (status ? " · " + status : "");
      const w = Math.min(ctx.measureText(text).width, hot ? 232 : 132);
      const tx = Math.max(w / 2 + 5, Math.min(width - 5 - w / 2, x));
      const dir = n.order % 2 ? 1 : -1;
      for (const shift of [dir, -dir, 2 * dir, -2 * dir]) {
        const ty = y + shift * (halfH + 14);
        const box = { left: tx - w / 2 - 2, top: ty - 7, right: tx + w / 2 + 2, bottom: ty + 7 };
        if (ty < 8 || ty > height - 10 || !reserve(box, hot)) continue;
        labels.set(n, box);
        ctx.strokeStyle = theme?.surfaceColor ?? "#0a1626";
        ctx.lineWidth = 3;
        ctx.strokeText(text, tx, ty, w);
        ctx.fillStyle = hot ? theme?.accentColor ?? "#86ffdc" : theme?.textColor ?? "#e3f2ff";
        ctx.fillText(text, tx, ty, w);
        break;
      }
    }
    if (document.documentElement.hasAttribute("data-plant-measure")) {
      canvas.dispatchEvent(new CustomEvent("plant:draw", { bubbles:true,
        detail:{ projectId, frameId:frame.id, mode:"2d" } }));
    }
  }
  function draw() { if (!raf) raf = requestAnimationFrame(paint); }
  function reset() {
    manual = false;
    zoom = (modelView?.zoom ?? 100) / 100;
    center.x = home.x - width * (modelView?.offsetX ?? 0) / (100 * scale * zoom);
    center.y = home.y - height * (modelView?.offsetY ?? 0) / (100 * scale * zoom);
    draw();
  }
  const observer = new ResizeObserver(resize);
  function resize() {
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return;
    const pixelRatio = Math.min(2, window.devicePixelRatio);
    canvas.width = width * pixelRatio;
    canvas.height = height * pixelRatio;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    scale = Math.min(Math.max(1, width - 118) / Math.max(1, maxX - minX),
      Math.max(1, height - 190) / Math.max(1, maxY - minY));
    if (modelView && !manual) reset();
    else draw();
  }
  observer.observe(host);
  resize();

  let drag: { x: number; y: number; cx: number; cy: number } | undefined;
  canvas.onpointerdown = e => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, cx: center.x, cy: center.y };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = e => {
    if (!drag) {
      const next = hit(e.offsetX, e.offsetY);
      if (next !== hover) {
        hover = next;
        canvas.title = hover ? deviceTitle(hover.item) + " · " + hover.item.type : "";
        canvas.style.cursor = hover ? "pointer" : "";
        draw();
      }
      return;
    }
    hover = undefined;
    canvas.style.cursor = "grabbing";
    manual = true;
    center.x = drag.cx + (drag.x - e.clientX) / (scale * zoom);
    center.y = drag.cy + (drag.y - e.clientY) / (scale * zoom);
    draw();
  };
  canvas.onpointerleave = () => { hover = undefined; canvas.style.cursor = ""; draw(); };
  canvas.onpointercancel = () => { drag = undefined; canvas.style.cursor = ""; };
  canvas.onpointerup = e => {
    const start = drag;
    drag = undefined;
    canvas.style.cursor = "";
    if (!start || Math.hypot(start.x - e.clientX, start.y - e.clientY) > 5) return;
    const node = hit(e.offsetX, e.offsetY);
    if (node) onSelect(node.item);
  };
  canvas.onwheel = e => {
    e.preventDefault();
    manual = true;
    const next = Math.max(.25, Math.min(120, zoom * Math.exp(-.0015 * e.deltaY)));
    center.x += (e.offsetX - width / 2) / scale * (1 / zoom - 1 / next);
    center.y += (e.offsetY - (height + 20) / 2) / scale * (1 / zoom - 1 / next);
    zoom = next;
    hover = undefined;
    draw();
  };
  return {
    setModelView(view) {
      if (view === modelView) return;
      modelView = view;
      reset();
    },
    setTheme(next) { theme = next; draw(); },
    playback(next, values) {
      if (next === pose && readings === values) return;
      pose = next;
      readings = values;
      // The playback clock already runs inside an animation frame.
      if (raf) cancelAnimationFrame(raf);
      paint();
    },
    reset,
    select(item?: Device, focus = false) {
      active = item && positions.get(item.id);
      note(item && !active ? "该对象未参与当前框架的二维线路" : "");
      if (active && (focus || Math.abs(active.x - center.x) * scale * zoom > width / 2 ||
        Math.abs(active.y - center.y) * scale * zoom > height / 2)) {
        manual = true;
        center.x = active.x;
        center.y = active.y;
        if (focus) zoom = Math.max(3, zoom);
      }
      draw();
    },
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      canvas.remove();
    },
  };
}
