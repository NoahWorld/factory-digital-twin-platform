import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { animateOpening } from "../canvas/awakening";
import "../canvas/canvas-intro.css";

export function SceneAwakening({ title, background, trial = false }: { title: string; background: string; trial?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const layer = ref.current;
    if (!layer || !layer.animate || (!trial && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)) return;
    const animations: Animation[] = [];
    const close = () => {
      window.removeEventListener("keydown", key);
      layer.replaceChildren();
      animations.forEach(job => job.cancel());
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", key);
    animateOpening(layer, title, "", (el, keys, delay, duration, easing) => {
      animations.push(el.animate(keys, { duration, delay, easing, fill: "backwards" }));
    });
    animations[0].onfinish = close;
    return () => { animations[0].onfinish = null; close(); };
  }, [title, trial]);
  const rgb = [1, 3, 5].map(i => parseInt(background.slice(i, i + 2), 16));
  const light = rgb[0] * .3 + rgb[1] * .59 + rgb[2] * .11 > 155;
  return <div ref={ref} aria-hidden="true" className="canvas-awakening" style={{
    "--canvas-theme-background": background,
    "--canvas-theme-accent": light ? "#117b91" : "#62e8fc",
    "--canvas-theme-text": light ? "#16384c" : "#ebfaff",
  } as CSSProperties}/>;
}
