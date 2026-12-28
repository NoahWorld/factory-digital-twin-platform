import { useEffect, useState } from "react";
import { dashboardEmbedDefaults, parseDashboardEmbedProps, type DashboardEmbedProps } from "../../../../shared/dashboard-embed";
import { errorMessage, publicShareToken, request } from "../api";
import { Select } from "../components/Select";
import type { Library } from "../equipment/schema";
import type { CanvasNode } from "./types";
import "./dashboard-embed-inspector.css";

type Props = {
  node: CanvasNode;
  projectId: string;
  editable: boolean;
  onChange: (node: CanvasNode) => void;
  onValidationChange: (message: string | null) => void;
};

type Reference = { id: string; name: string };
type Projects = { projects: (Reference & { projectType: string })[] };
const sources = [["project", "内部项目"], ["external", "外部链接"], ["panel", "面板库"]] as const;
const titleFor = (name: string) => Array.from(name.trim()).slice(0, 64).join("").trimEnd() || dashboardEmbedDefaults.title;

function ReferencePicker({ source, projectId, target, editable, onPick, onReferenceTitle }: {
  source: "project" | "panel";
  projectId: string;
  target: string;
  editable: boolean;
  onPick: (id: string, nextTitle: string) => void;
  onReferenceTitle: (name: string) => void;
}) {
  const [revision, reload] = useState(0);
  const [entries, setEntries] = useState<Reference[]>();
  const [error, setError] = useState("");
  const panel = source === "panel";
  const label = panel ? "设备面板" : "2D 项目";

  useEffect(() => {
    if (publicShareToken()) return;
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    setEntries(undefined);
    const list = panel
      ? request<Library>("/api/v1/equipment", { signal }).then(data => data.panels)
      : request<Projects>("/api/v1/projects", { signal }).then(data =>
          data.projects.filter(item => item.projectType === "2d" && item.id !== projectId));
    void list.then(items => {
      if (!signal.aborted) setEntries(items.map(({ id, name }) => ({ id, name })));
    }).catch(reason => { if (!signal.aborted) setError(errorMessage(reason)); });
    return () => controller.abort();
  }, [panel, projectId, revision]);

  const selected = entries?.find(item => item.id === target);
  useEffect(() => { onReferenceTitle(titleFor(selected?.name ?? "")); }, [selected?.name, onReferenceTitle]);
  const missing = !!entries && !!target && !selected;
  const loading = !entries && !error;
  return <>
    <div className="embed-choice-label">
      <span>{label}</span>
      <button type="button" disabled={loading} onClick={() => reload(n => n + 1)}>刷新列表</button>
    </div>
    <Select aria-label={label} disabled={!editable || !entries?.length} value={target} onValueChange={id => {
      const item = entries?.find(entry => entry.id === id);
      if (item) onPick(id, titleFor(item.name));
    }}>
      <option value="" disabled>{loading ? "加载中…" : "请选择" + label}</option>
      {!!target && !selected && <option value={target} disabled>{loading ? "加载中…" : "原引用不可用"}</option>}
      {entries?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </Select>
    {error && <p className="inspector-inline-error" role="alert">{error}</p>}
    {missing ? <p className="inspector-inline-error" role="alert">引用已失效或当前账号无权访问，请重新选择。</p>
      : entries?.length === 0 && <p className="inspector-help">{panel ? "面板库暂无可用面板。" : "暂无其他可用的 2D 项目。"}</p>}
    <p className="inspector-help">{panel
      ? "跟随当前选中设备，未匹配的测点显示为 —。"
      : "读取目标项目已保存的画布。看板仅支持嵌入一层。"}</p>
  </>;
}

const toDraft = (value: DashboardEmbedProps) => ({
  ...value,
  viewportWidth: String(value.viewportWidth),
  viewportHeight: String(value.viewportHeight),
  refreshSeconds: String(value.refreshSeconds),
});
type Draft = ReturnType<typeof toDraft>;
const parseNumber = (text: string) => text.trim() ? Number(text) : NaN;
const validate = (draft: Draft) => parseDashboardEmbedProps({
  ...draft,
  viewportWidth: parseNumber(draft.viewportWidth),
  viewportHeight: parseNumber(draft.viewportHeight),
  refreshSeconds: parseNumber(draft.refreshSeconds),
});

export function DashboardEmbedInspector({ node, projectId, editable, onChange, onValidationChange }: Props) {
  const parsed = parseDashboardEmbedProps(node.props);
  const current = parsed.ok ? parsed.value : dashboardEmbedDefaults;
  const [draft, setDraft] = useState(() => toDraft(current));
  const [referenceTitle, setReferenceTitle] = useState(dashboardEmbedDefaults.title);
  const signature = JSON.stringify(node.props);
  useEffect(() => { setDraft(toDraft(current)); }, [node.id, signature]);

  const result = validate(draft);
  const external = draft.source === "external";
  const pending = external && draft.target !== current.target;
  const error = !parsed.ok ? parsed.message : result.ok ? null : result.message;
  const message = error || (pending ? "请应用链接或撤销修改。" : null);
  useEffect(() => {
    onValidationChange(message);
    return () => onValidationChange(null);
  }, [message, onValidationChange]);

  function change(patch: Partial<Draft>, apply = false) {
    if (!editable) return;
    const next = { ...draft, ...patch };
    setDraft(next);
    // Never persist a partial URL while the user is typing.
    if (!apply && next.source === "external" && next.target !== current.target) return;
    const validation = validate(next);
    if (validation.ok) onChange({ ...node, props: validation.value });
  }

  if (!parsed.ok) return <aside className="component-inspector is-empty">
    <div className="inspector-invalid"><strong>看板配置无效</strong><p>{parsed.message}</p></div>
  </aside>;

  return <aside className="component-inspector embed-inspector">
    <header className="inspector-heading">
      <span className="eyebrow">容器布局</span>
      <h2>看板嵌入</h2>
      <p>组件尺寸　{Math.round(node.width)} × {Math.round(node.height)}</p>
    </header>
    <section className="inspector-section">
      <div className="embed-sources" role="group" aria-label="看板来源">
        {sources.map(([source, label]) => <button key={source} type="button" disabled={!editable}
          aria-pressed={source === draft.source} onClick={() => {
            if (source === draft.source) return;
            const resetTitle = !external && current.title === referenceTitle;
            change({ source, target: "", title: resetTitle ? dashboardEmbedDefaults.title : current.title }, true);
          }}>{label}</button>)}
      </div>
      {draft.source === "external" ? <>
        <label><span>看板地址</span>
          <input type="url" value={draft.target} maxLength={2048} autoComplete="off" spellCheck={false}
            placeholder="https://example.com/dashboard" disabled={!editable}
            onChange={event => change({ target: event.target.value })}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.stopPropagation();
                if (pending && !error) change({}, true);
              }
            }} />
        </label>
        <div className="inspector-number-grid">
          <button className="inspector-action-button" type="button" disabled={!editable}
            onClick={() => change({ target: new URL("./examples/embedded-board.html", window.location.href).href })}>填入示例地址</button>
          <button className="inspector-action-button" type="button" disabled={!editable || !pending || !!error}
            onClick={() => change({}, true)}>应用链接</button>
        </div>
        <p className="inspector-help">本地示例随前端部署，应用链接后在预览中查看。外部看板须允许嵌入，勿填密码或令牌。离线时停用。</p>
      </> : <ReferencePicker key={draft.source} source={draft.source} projectId={projectId}
        target={draft.target} editable={editable} onReferenceTitle={setReferenceTitle} onPick={(target, name) =>
          change({ target, title: draft.title === dashboardEmbedDefaults.title || draft.title === referenceTitle ? name : draft.title })} />}
      <label><span>看板标题</span>
        <input disabled={!editable} value={draft.title} maxLength={64} onChange={event => change({ title: event.target.value })} />
      </label>
      {message && <div className="embed-feedback">
        <p role={error ? "alert" : "status"} className={error ? "inspector-inline-error" : "inspector-help"}>{message}</p>
        <button type="button" disabled={!editable} onClick={() => setDraft(toDraft(current))}>撤销修改</button>
      </div>}
    </section>
    <section className="inspector-section">
      <div className="inspector-section-title"><strong>画面与交互</strong><span>预览时生效</span></div>
      <label><span>缩放方式</span>
        <Select disabled={!editable} value={draft.fit} onValueChange={fit => change({ fit: fit as Draft["fit"] })}>
          <option value="contain">等比适应</option>
          <option value="cover">等比裁切</option>
          <option value="stretch">拉伸铺满</option>
        </Select>
      </label>
      <div className="inspector-number-grid">
        <label><span>视口宽度</span><input type="number" min={320} max={7680} step={1} disabled={!editable}
          value={draft.viewportWidth} onChange={e => change({ viewportWidth: e.target.value })} /></label>
        <label><span>视口高度</span><input type="number" min={180} max={4320} step={1} disabled={!editable}
          value={draft.viewportHeight} onChange={e => change({ viewportHeight: e.target.value })} /></label>
      </div>
      <label><span>自动刷新（秒）</span><input type="number" min={0} max={86400} step={1} disabled={!editable}
        value={draft.refreshSeconds} onChange={e => change({ refreshSeconds: e.target.value })} /></label>
      <p className="inspector-help">填 0 关闭，开启后每隔 10–86400 秒重新加载。</p>
      <div className="inspector-checkbox-grid">
        {draft.source !== "panel" && <label><input type="checkbox" disabled={!editable} checked={draft.interactive}
          onChange={e => change({ interactive: e.target.checked })} /><span>允许交互</span></label>}
        <label><input type="checkbox" disabled={!editable} checked={draft.allowFullscreen}
          onChange={e => change({ allowFullscreen: e.target.checked })} /><span>允许全屏</span></label>
      </div>
      {!external && <p className="inspector-help">内部引用仅在有权限的项目中显示。公开链接、固定版本及离线包不读取私有内容。</p>}
    </section>
  </aside>;
}
