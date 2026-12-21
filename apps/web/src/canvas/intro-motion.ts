import { animateOpening, resolveOpening } from "./awakening";
import type { CanvasIntro } from "../../../../shared/canvas-intro";
import type { CanvasDocument, CanvasNode } from "./types";

export function entrance(node: CanvasNode, canvas: CanvasDocument, preset: CanvasIntro) {
  const x = (node.x + node.width / 2) / canvas.width;
  const y = (node.y + node.height / 2) / canvas.height;
  const dx = x - 0.5, dy = y - 0.5;
  const distance = Math.min(1, Math.hypot(dx, dy) * Math.SQRT2);
  const pipe = node.type === "process-pipe";
  const model = node.type === "scene-3d" || node.type === "model-3d";
  const title = node.type === "screen-title";
  const stagger = Math.max(0, Math.min(1, x * 0.55 + y * 0.45));
  switch (preset) {
    case "fade": return { delay: 0, duration: 820, x: 0, y: 0 };
    case "scan": return { delay: Math.max(0, node.x / canvas.width) * 2100, duration: Math.max(380, 2100 * node.width / canvas.width), x: 0, y: 0 };
    case "ripple": return { delay: distance * 1400, duration: 720, x: -dx * 90, y: -dy * 90 };
    case "gather": {
      const side = Math.abs(dx) > Math.abs(dy);
      return { delay: (1 - distance) * 720, duration: 900, x: side ? Math.sign(dx) * 110 : 0, y: side ? 0 : Math.sign(dy) * 94 };
    }
    case "startup": {
      const equipment = model || ["image", "vector-icon", "rectangle", "circle", "panel-frame"].includes(node.type);
      return { delay: (equipment || title ? 0 : pipe ? 560 : 1430) + stagger * 500, duration: 680, x: 0, y: 24 };
    }
    case "awaken": {
      const lead = 1400;
      const metric = node.type === "metric-card";
      const bottom = y > .68;
      const offset = metric ? Math.abs(dx) * 1040 + (dx > 0 ? 88 : 0)
        : node.type === "datetime" ? 170 : bottom ? 1200 + x * 480 : 540 + Math.abs(dx) * 900;
      return { delay: title ? 1290 : lead + offset, duration: 620,
        x: metric || bottom ? 0 : Math.abs(dx) > .28 ? Math.sign(dx) * 56 : 0,
        y: metric ? -36 : bottom ? 60 : 26 };
    }
  }
}

let sequence = 0;

// Effects belong to one playback, never to the saved model or its data bindings.
export function playCanvasIntro(root: HTMLElement, canvas: CanvasDocument, preset: CanvasIntro, finish: () => void, report?: (time: number, total: number, paused: boolean) => void, projectName = "") {
  const jobs: Animation[] = [];
  const cleanup: Array<() => void> = [];
  const frames: Array<(time: number) => void> = [];
  const id = ++sequence;
  let duration = preset === "awaken" ? (canvas.nodes.length ? 4700 : 1800) : 0;
  let frame = 0, stopped = false, paused = false, elapsed = 0, start = performance.now();
  function animate(el: Element, keys: Keyframe[], delay: number, ms: number, easing = "cubic-bezier(.2,.75,.23,1)") {
    const job = el.animate(keys, { delay, duration: ms, fill: "backwards", easing });
    if (report) { job.pause(); job.currentTime = elapsed; }
    jobs.push(job);
    duration = Math.max(duration, delay + ms);
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    jobs.forEach(job => job.cancel());
    cleanup.forEach(fn => fn());
  }
  function transient(el: Element) {
    root.appendChild(el);
    cleanup.push(() => el.remove());
  }
  function details(el: Element, delay: number) {
    const each = (selector: string, fn: (element: HTMLElement, i: number) => void) =>
      el.querySelectorAll<HTMLElement>(selector).forEach(fn);
    each(".dashboard-progress-track i", (bar, i) => {
      animate(bar, [{ transformOrigin: "left", scale: "0 1" }, { transformOrigin: "left", scale: "1" }], delay + Math.min(i, 8) * 65, 900);
    });
    each(".dashboard-status-item,.dashboard-event-timeline li,.dashboard-progress-row", (row, i) => {
      animate(row, [{ opacity: 0, translate: "0 16px" }, { opacity: 1, translate: "0 0" }], delay + Math.min(i, 10) * 70, 430);
    });
    // Leave React's text and live point updates alone; the temporary number is decorative.
    const travel = el.querySelector(".dashboard-gauge-ring") ? 1500 : 1150;
    each(".dashboard-metric-value strong,.dashboard-gauge-ring strong", value => {
      const raw = value.textContent ?? "";
      if (!/^-?\d{1,12}(\.\d{1,4})?$/.test(raw)) return;
      const digits = raw.split(".")[1]?.length ?? 0;
      const counter = value.cloneNode(false) as HTMLElement;
      counter.setAttribute("aria-hidden", "true");
      value.after(counter);
      const previous = value.style.display;
      value.style.display = "none";
      const restore = () => { counter.remove(); value.style.display = previous; };
      cleanup.push(restore);
      frames.push(time => {
        if (!counter.isConnected) return;
        const p = Math.min(1, Math.max(0, (time - delay) / travel));
        if (value.textContent !== raw) return restore();
        counter.textContent = p === 1 ? raw : (Number(raw) * (1 - (1 - p) ** 3)).toFixed(digits);
      });
    });
    each(".dashboard-gauge-ring", ring => {
      const original = ring.style.getPropertyValue("--dashboard-progress");
      const target = parseFloat(original);
      if (!Number.isFinite(target)) return;
      let own = original;
      const restore = () => {
        if (ring.style.getPropertyValue("--dashboard-progress") === own) ring.style.setProperty("--dashboard-progress", original);
      };
      cleanup.push(restore);
      frames.push(time => {
        if (ring.style.getPropertyValue("--dashboard-progress") !== own) return;
        const p = Math.min(1, Math.max(0, (time - delay) / travel));
        own = target * (1 - (1 - p) ** 3) + "%";
        ring.style.setProperty("--dashboard-progress", own);
      });
    });
    duration = Math.max(duration, delay + travel);
  }
  try {
    const nodes = new Map(canvas.nodes.map(node => [node.id, node]));
    const entries = root.querySelectorAll<HTMLElement>(":scope > [data-node-id], :scope > [data-pipe-id]");
    if (preset === "awaken") {
      const { title, subtitle, target } = resolveOpening(canvas, projectName);
      const layer = document.createElement("div");
      layer.className = "canvas-awakening";
      layer.setAttribute("aria-hidden", "true");
      transient(layer);
      animateOpening(layer, title, subtitle, animate, target);
    }
    if (preset === "scan") {
      const beam = document.createElement("div");
      beam.className = "canvas-intro-beam";
      transient(beam);
      animate(beam, [{ left: "0%" }, { left: "100%" }], 0, 2100, "linear");
    }
    entries.forEach((el, i) => {
      const node = nodes.get(el.dataset.nodeId ?? el.dataset.pipeId ?? "");
      if (!node || (node.type === "rectangle" && el.style.zIndex === "0")) return;
      const { delay, duration: ms, x, y } = entrance(node, canvas, preset);
      const model = node.type === "model-3d" || node.type === "scene-3d";
      const pipe = node.type === "process-pipe";
      if (preset === "scan") {
        animate(el, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }], pipe ? 0 : delay, pipe ? 2100 : ms, "linear");
      } else if (preset === "fade" || pipe) {
        animate(el, [{ opacity: 0 }, { opacity: 1 }], delay, ms);
      } else {
        // Individual transforms compose with the canvas's existing translate3d.
        animate(el, [{ opacity: 0, translate: x + "px " + y + "px", transform: el.style.transform + (model ? " scale(.88)" : " scale(.96)") },
          { opacity: 1, translate: "0 0", transform: el.style.transform }], delay, model ? 1100 : ms);
      }
      if (preset === "fade" || preset === "scan") return;
      if (pipe) {
        const line = el.querySelector<SVGPathElement>(":scope > path[stroke-linecap=round]");
        if (line) {
          const ns = "http://www.w3.org/2000/svg";
          const mask = document.createElementNS(ns, "mask");
          mask.id = "intro-" + id + "-" + i;
          const trace = document.createElementNS(ns, "path");
          trace.setAttribute("d", line.getAttribute("d") ?? "");
          trace.setAttribute("fill", "none");
          trace.setAttribute("stroke", "white");
          trace.setAttribute("stroke-width", String(Number(node.props.width) + 10));
          trace.setAttribute("pathLength", "1");
          trace.setAttribute("stroke-dasharray", "1 1");
          mask.append(trace);
          el.querySelector("defs")?.append(mask);
          mask.setAttribute("maskUnits", "userSpaceOnUse");
          mask.setAttribute("x", "0");
          mask.setAttribute("y", "0");
          mask.setAttribute("width", String(canvas.width));
          mask.setAttribute("height", String(canvas.height));
          line.setAttribute("mask", "url(#" + mask.id + ")");
          cleanup.push(() => { line.removeAttribute("mask"); mask.remove(); });
          animate(trace, [{ strokeDashoffset: "1" }, { strokeDashoffset: "0" }], delay, 1000);
          el.querySelectorAll(":scope > path:not([stroke-linecap]),:scope > g,:scope > foreignObject").forEach(part =>
            animate(part, [{ opacity: 0 }, { opacity: 1 }], delay + 850, 300));
        }
      }
      if (["metric-card","progress-list","radial-gauge","event-timeline","status-grid"].includes(node.type)) details(el, delay + (node.type === "radial-gauge" ? 220 : 100));
      // Chart geometry is measured on mount. Animate the plot as soon as it exists.
      if (node.type === "line-chart" || node.type === "bar-chart") {
        const reveal = () => {
          const series = el.querySelectorAll(node.type === "line-chart" ? ".chart-line,.chart-point" : "svg rect,.chart-data-label");
          if (!series.length) return false;
          series.forEach((part, j) => {
            if (part instanceof SVGPolylineElement) {
              const len = part.getTotalLength();
              animate(part, [{ strokeDasharray: String(len), strokeDashoffset: String(len) },
                { strokeDasharray: String(len), strokeDashoffset: "0" }], delay + 250, 1450);
            }
            else if (part.matches("rect")) animate(part, [
              { transformBox: "fill-box", transformOrigin: "bottom", scale: "1 0" },
              { transformBox: "fill-box", transformOrigin: "bottom", scale: "1 1" },
            ], delay + 150 + Math.min(j, 16) * 35, 680);
            else animate(part, [{ opacity: 0 }, { opacity: 1 }], delay + (node.type === "bar-chart" ? 690 + Math.min(j, 16) * 35 : 250 + 1450 * (1 - Math.cbrt(1 - (j - 1) / Math.max(1, series.length - 2)))), 180);
          });
          return true;
        };
        if (!reveal()) {
          const observer = new MutationObserver(() => { if (reveal()) observer.disconnect(); });
          observer.observe(el, { subtree: true, childList: true });
          cleanup.push(() => observer.disconnect());
        }
      }
    });
    start = performance.now();
    function tick(now: number) {
      if (stopped) return;
      elapsed = Math.min(duration, Math.max(0, now - start));
      if (report) jobs.forEach(job => { job.currentTime = elapsed; });
      frames.forEach(fn => fn(elapsed));
      if (!duration || elapsed >= duration) {
        if (!report) { finish(); return; }
        paused = true;
      }
      report?.(elapsed, duration, paused);
      if (!paused) frame = requestAnimationFrame(tick);
    }
    function seek(time: number, hold: boolean) {
      if (stopped) return;
      cancelAnimationFrame(frame);
      paused = hold;
      const now = performance.now();
      start = now - time;
      tick(now);
    }
    tick(start);
    return { stop, seek, toggle: () => seek(elapsed >= duration ? 0 : elapsed, !paused) };
  } catch (error) {
    stop();
    throw error;
  }
}
