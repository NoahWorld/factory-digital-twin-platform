import { resolveOpening } from "./awakening";
import { InspectorGroup } from "../components/InspectorGroup";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { introTemplates, isCanvasIntro, type CanvasIntro } from "../../../../shared/canvas-intro";
import { Select } from "../components/Select";
import { playCanvasIntro } from "./intro-motion";
import type { CanvasDocument } from "./types";
import "./canvas-intro.css";

export function IntroInspector({ canvas, editable, onChange, onPlay, projectName = "", onTitleChange }: {
  projectName?: string; onTitleChange: (title?: string) => void;
  canvas: CanvasDocument; editable: boolean; onChange: (value?: CanvasIntro) => void; onPlay: () => void;
}) {
  const preset = isCanvasIntro(canvas.theme.intro) ? canvas.theme.intro : undefined;
  return <aside className="component-inspector intro-inspector">
    <div className="inspector-heading"><h2>画布设置</h2><p>{canvas.width} × {canvas.height} · {canvas.nodes.length} 个组件</p></div>
    <InspectorGroup title="开屏动画" summary={preset ? introTemplates[preset][0] : "无动画"} defaultOpen>
      <label className="iot-binding-field"><span>动画模板</span>
        <Select disabled={!editable} value={preset ?? "none"} onValueChange={v => onChange(isCanvasIntro(v) ? v : undefined)}>
          <option value="none">无动画（默认）</option>
          {Object.entries(introTemplates).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
        </Select>
      </label>
      <p className="inspector-help">{preset ? introTemplates[preset][1] : "选择模板后，系统根据组件类型和位置自动安排入场顺序。"}</p>
      {preset === "awaken" && <OpeningTitleField title={canvas.theme.introTitle} disabled={!editable}
        automatic={resolveOpening({ ...canvas, theme: { ...canvas.theme, introTitle: undefined } }, projectName).title}
        onChange={onTitleChange} />}
      <button className="secondary-button" type="button" disabled={!preset || (!canvas.nodes.length && preset !== "awaken")} onClick={onPlay}>▶ 在画布中试播</button>
      <p className="inspector-help">试播无需保存。保存后，打开预览或发布画面时自动播放一次。按 Esc 跳过。</p>
    </InspectorGroup>
    <p className="inspector-help">选中组件可编辑其属性，点击画布空白处返回。</p>
  </aside>;
}

export function OpeningTitleField({ title, automatic, disabled, onChange }: {
  title?: string; automatic: string; disabled: boolean; onChange: (title?: string) => void;
}) {
  return <>
    <label className="iot-binding-field"><span>开屏标题</span>
      <Select disabled={disabled} value={title === undefined ? "auto" : "custom"}
        onValueChange={v => onChange(v === "auto" ? undefined : title ?? automatic.slice(0, 80))}>
        <option value="auto">自动识别</option><option value="custom">自定义</option>
      </Select>
    </label>
    {title === undefined ? <p className="inspector-help">当前标题：{automatic}</p> :
      <label className="iot-binding-field"><span>标题内容</span>
        <input disabled={disabled} maxLength={80} value={title} placeholder={automatic} onChange={e => onChange(e.target.value)} />
      </label>}
  </>;
}

export function useCanvasIntro(ref: RefObject<HTMLDivElement | null>, canvas: CanvasDocument, auto: boolean, replay: number, projectName = "") {
  const [playing, setPlaying] = useState(false);
  const player = useRef<ReturnType<typeof playCanvasIntro> | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const progress = useRef({ time: 0, duration: 1, paused: false });
  function report(time: number, duration: number, paused: boolean) {
    progress.current = { time, duration, paused };
    const controls = bar.current;
    if (!controls) return;
    const slider = controls.querySelector("input")!;
    slider.max = String(duration);
    slider.value = String(time);
    controls.querySelector("output")!.textContent = (time / 1000).toFixed(1) + " / " + (duration / 1000).toFixed(1) + " s";
    controls.querySelector("button")!.textContent = paused ? time >= duration ? "重播" : "播放" : "暂停";
  }
  useLayoutEffect(() => {
    const { time, duration, paused } = progress.current;
    if (playing && !auto) report(time, duration, paused);
  }, [playing, auto]);
  const skip = useRef<() => void>(() => {});
  const preset = canvas.theme.intro;
  const previous = useRef(0);
  useLayoutEffect(() => {
    const surface = ref.current;
    const requested = replay > 0 && replay !== previous.current;
    previous.current = replay;
    setPlaying(false);
    if (!surface || !isCanvasIntro(preset) || !surface.animate || (!auto && !requested)) return;
    if (!requested && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const stop = () => { player.current?.stop(); player.current = null; };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") finish(); };
    function finish() {
      stop();
      window.removeEventListener("keydown", key);
      surface?.removeEventListener("pointerdown", finish, true);
      setPlaying(false);
    }
    skip.current = finish;
    window.addEventListener("keydown", key);
    surface.addEventListener("pointerdown", finish, true);
    setPlaying(true);
    try {
      player.current = playCanvasIntro(surface, canvas, preset, finish, auto ? undefined : report, projectName);
    } catch (error) {
      finish();
      console.warn("开屏动画已跳过", error);
    }
    return () => {
      stop();
      window.removeEventListener("keydown", key);
      surface.removeEventListener("pointerdown", finish, true);
    };
    // Data updates and edits must not start another intro.
  }, [ref, canvas.projectId, preset, auto, replay]);
  if (!playing || auto) return null;
  return <div ref={bar} className="intro-playback" role="group" aria-label="开屏动画试播">
    <button type="button" onClick={() => player.current?.toggle()}>暂停</button>
    <button type="button" onClick={() => player.current?.seek(0, false)}>从头重播</button>
    <input type="range" min="0" step="10" aria-label="动画进度" onInput={e => player.current?.seek(e.currentTarget.valueAsNumber, true)} />
    <output />
    <button type="button" onClick={() => skip.current()}>结束试播</button>
  </div>;
}
