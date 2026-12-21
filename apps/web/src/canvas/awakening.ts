import type { CanvasDocument } from "./types";

export function resolveOpening(canvas: CanvasDocument, projectName: string) {
  const custom = canvas.theme.introTitle?.trim();
  const candidates = canvas.nodes.filter(n => !n.interaction?.hiddenInPreview && !n.stateBinding && !n.iotBinding
    && typeof n.props.text === "string" && n.props.text.trim());
  const heading = candidates.find(n => n.type === "screen-title") ??
    candidates.filter(n => (n.type === "card-title" || n.type === "plain-text")
      && n.y >= 0 && n.y + n.height / 2 <= canvas.height * .18
      && n.width >= canvas.width * .16 && Number(n.props.fontSize ?? n.height / 2) >= 20)
      .sort((a, b) => Number(b.props.fontSize ?? b.height / 2) - Number(a.props.fontSize ?? a.height / 2)
        || b.width - a.width || a.y - b.y)[0];
  return {
    title: custom || String(heading?.props.text ?? "").trim() || projectName.trim() || "数字孪生",
    subtitle: !custom && typeof heading?.props.subtitle === "string" ? heading.props.subtitle : "",
    target: heading,
  };
}

type Animate = (el: Element, keys: Keyframe[], delay: number, duration: number, easing?: string) => void;

// This layer has its own clock and geometry, independent of the dashboard's component set.
export function animateOpening(layer: HTMLElement, title: string, subtitle: string, animate: Animate, target?: { x: number; y: number; width: number; height: number }) {
  const w = layer.clientWidth || 1920, h = layer.clientHeight || 1080;
  const size = Math.min(w * .62, h * .76);
  const part = (cls: string) => {
    const el = document.createElement("div");
    el.className = "awakening-" + cls;
    layer.appendChild(el);
    return el;
  };
  const halo = part("ring");
  halo.className = "canvas-intro-halo";
  halo.style.width = size + "px";
  const panel = part("panel");
  const text = document.createElement("strong");
  text.textContent = title;
  panel.append(text);
  if (subtitle) {
    const sub = document.createElement("small");
    sub.textContent = subtitle;
    panel.append(sub);
  }
  panel.style.fontSize = Math.min(w * .034, h * .061) + "px";
  const scan = part("scan");
  const endX = target ? target.x + target.width / 2 - w / 2 : 0;
  const endY = target ? target.y + target.height / 2 - h / 2 : -h * .12;
  const endScale = target ? Math.max(.18, Math.min(.86, target.width / (w * .7), target.height / (h * .12))) : .82;
  animate(layer, [{ opacity: 1 }, { opacity: 1, offset: .67 }, { opacity: 0 }], 0, 1800, "ease-in-out");
  animate(halo, [
    { opacity: 0, scale: ".62", rotate: "-30deg" },
    { opacity: 1, scale: "1", rotate: "6deg", offset: .38 },
    { opacity: .9, scale: "1.04", rotate: "17deg", offset: .58 },
    { opacity: 0, scale: "1.62", rotate: "50deg" },
  ], 0, 1750, "linear");
  animate(panel, [
    { opacity: 0, clipPath: "inset(0 50%)", transform: "scale(.82)" },
    { opacity: 1, clipPath: "inset(0 0%)", transform: "scale(1)", offset: .39 },
    { opacity: 1, clipPath: "inset(0 0%)", transform: "scale(1)", offset: .57 },
    { opacity: 0, clipPath: "inset(0 0%)", transform: `translate(${endX}px,${endY}px) scale(${endScale})` },
  ], 0, 1750, "ease-in-out");
  animate(scan, [{ left: "10%", opacity: 0 }, { opacity: 1, offset: .4 }, { left: "90%", opacity: 0 }], 250, 870, "linear");
}
