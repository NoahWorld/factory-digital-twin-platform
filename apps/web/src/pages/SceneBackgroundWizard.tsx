import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatFileSize } from "../canvas/model-assets";
import { SceneFoundationHub } from "./SceneFoundationHub";
import {
  DEFAULT_BACKGROUND_WIDTH, SCENE_BACKGROUND_LIMITS, SITE_CAPTURE_RELEASED, modeFileAccept,
  validateKnownScale, validateSceneBackgroundFiles, validateSceneBackgroundName, type BackgroundInput,
} from "./scene-background";
import "./local-scene-background.css";

type SceneBackgroundWizardProps = {
  onClose: () => void;
  onEngineering: () => void;
  onCapture: () => void;
  onCreate: (input: BackgroundInput) => Promise<boolean>;
  projectName: string;
  progress: string | null;
};

export function SceneBackgroundWizard({ onClose, onCreate, onEngineering, onCapture, projectName, progress }: SceneBackgroundWizardProps) {
  const [hub, setHub] = useState(true);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [name, setName] = useState(`${projectName.slice(0, 76)}场景背景`);
  const [width, setWidth] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const active = useRef(false);
  const validation = validateSceneBackgroundFiles("single-image", files);
  const file = validation.errors.length ? null : files[0];
  const nameError = validateSceneBackgroundName(name);
  const scaleError = validateKnownScale(width);
  const widthMeters = width ? Number(width) : DEFAULT_BACKGROUND_WIDTH;
  const busy = progress !== null;

  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  useEffect(() => {
    setDimensions(null);
    const url = file ? URL.createObjectURL(file) : null;
    setPreviewUrl(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [file]);

  const create = async () => {
    if (busy || !file || nameError || scaleError) return;
    if (await onCreate({ file, name: name.trim(), widthMeters }) && active.current) onClose();
  };

  return <div aria-labelledby="scene-background-wizard-title" aria-modal="true" className="dialog-backdrop scene-background-backdrop" role="dialog">
    <section className={`scene-background-wizard ${hub ? "is-hub" : "is-local-image"}`}>
      <header className="scene-background-header">
        <div>
          <div className="scene-background-title-line"><p className="eyebrow">AI Scene Foundation</p></div>
          <h2 id="scene-background-wizard-title">{hub ? "AI 场景底座" : "极速背景"}</h2>
          <p>{hub ? "工程底座 · 极速背景" : "将一张照片制作成固定视角的平面背景，保留原图比例和清晰度。"}</p>
        </div>
        <button aria-label="关闭场景底座向导" className="dialog-close" onClick={onClose} type="button">×</button>
      </header>
      <div className="scene-background-body">
        {hub ? <SceneFoundationHub generating={busy} onSelect={mode => {
          if (mode === "site-capture" && SITE_CAPTURE_RELEASED) onCapture();
          else setHub(false);
        }} onEngineering={onEngineering} /> : <>
          <div className="scene-background-material-grid">
            <label className={`scene-background-dropzone${dragging ? " is-dragging" : ""}`}
              onDragEnter={event => { event.preventDefault(); if (!busy) setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDragOver={event => event.preventDefault()}
              onDrop={event => {
                event.preventDefault();
                setDragging(false);
                if (!busy) setFiles(Array.from(event.dataTransfer.files));
              }}>
              <input aria-label="选择背景图片" accept={modeFileAccept("single-image")} disabled={busy} type="file"
                onChange={event => { setFiles(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
              {previewUrl && file ? <img key={previewUrl} decoding="async" alt={file.name} src={previewUrl}
                onLoad={({ currentTarget }) => setDimensions({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })} />
                : <span className="scene-background-upload-mark" aria-hidden="true">＋</span>}
              <strong>{file ? file.name : "点击选择或拖入一张照片"}</strong>
              <small>{file ? `${formatFileSize(file.size)} · 点击更换` : `PNG / JPEG / WebP · 最大 ${formatFileSize(SCENE_BACKGROUND_LIMITS.imageBytes)}`}</small>
            </label>
            <div className="scene-background-form">
              <label>
                <span>模型名称</span>
                <input disabled={busy} maxLength={80} value={name} onChange={event => setName(event.target.value)} />
                {nameError && <small className="field-error">{nameError}</small>}
              </label>
              <label>
                <span>背景宽度（米）</span>
                <input disabled={busy} type="number" inputMode="decimal" min="0" step="any" placeholder={String(DEFAULT_BACKGROUND_WIDTH)}
                  value={width} onChange={event => setWidth(event.target.value)} />
                {scaleError ? <small className="field-error">{scaleError}</small>
                  : <small>{dimensions ? `${dimensions.width} × ${dimensions.height} px · 高度 ${(widthMeters * dimensions.height / dimensions.width).toFixed(2)} 米`
                    : `默认 ${DEFAULT_BACKGROUND_WIDTH} 米，高度随图片比例计算。`}</small>}
              </label>
              <p>本机生成 GLB 后保存到项目的 3D 模型库。模型内含原图，不会另存图片。</p>
            </div>
          </div>
          {files.length > 0 && validation.errors.length > 0 && <div className="scene-background-validation is-error" role="alert">
            {validation.errors.map(message => <p key={message}>{message}</p>)}
          </div>}
          {busy && <p className="local-background-status" role="status">{progress}。可关闭面板，请保持本页打开。</p>}
        </>}
      </div>
      <footer className="scene-background-footer">
        <div><span>当前项目</span><strong>{projectName}</strong></div>
        <div>
          {hub ? <button className="secondary-button" onClick={onClose} type="button">关闭功能中心</button> : <>
            <button className="secondary-button" onClick={() => setHub(true)} disabled={busy} type="button">返回功能中心</button>
            {busy ? <button className="primary-button" type="button" onClick={onClose}>后台继续</button>
              : <button className="primary-button" type="button" disabled={!file || !!nameError || !!scaleError} onClick={() => void create()}>生成背景模型</button>}
          </>}
        </div>
      </footer>
    </section>
  </div>;
}
