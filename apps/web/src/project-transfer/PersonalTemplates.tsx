import { useEffect, useState } from "react";
import { request } from "../api";
import { useCanDelete } from "../auth/DeletionPermission";
import {
  ProjectTransferDialog, transferError, type Access, type SavedTemplate, type TransferTarget,
} from "./ProjectTransferDialog";

export function PersonalTemplates(access: Access) {
  const [templates, setTemplates] = useState<SavedTemplate[]>([]);
  const [target, setTarget] = useState<TransferTarget | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const canDelete = useCanDelete();
  const refresh = () => setAttempt(n => n + 1);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError("");
    void request<{ items: SavedTemplate[] }>("/api/v1/project-templates", { signal })
      .then(({ items }) => {
        if (!signal.aborted) setTemplates(items.filter(row => access.allowedModules.includes(row.projectType)));
      })
      .catch(reason => { if (!signal.aborted) setError(transferError(reason)); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [access.allowedModules, attempt]);

  return <section aria-label="个人工程模板" className="personal-templates">
    <div className="personal-toolbar">
      <button type="button" className="primary-button compact-button" onClick={() => setTarget({ kind: "save" })}
        disabled={loading || !!error}>从项目新建模板</button>
      <button type="button" className="secondary-button compact-button" disabled={loading} onClick={refresh}>刷新</button>
    </div>
    {loading ? <p role="status">正在读取个人模板…</p>
      : error ? <p role="alert" className="form-error">{error}</p>
      : !templates.length ? <section className="state-card">
        <h2>还没有自定义模板</h2>
        <p>从已保存的 2D 看板或 3D 场景创建模板，后续可重复使用。</p>
      </section> : <div className="personal-grid">
        {templates.map(template => <article className="personal-template" key={template.id}>
          <header>
            <span className={"project-type-tag is-" + template.projectType}>{template.projectType === "2d" ? "2D 看板" : "3D 场景"}</span>
            <small>更新于 {new Date(template.updatedAt).toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" })}</small>
          </header>
          <h2>{template.name}</h2>
          <footer>
            {access.canCreateProject && <button type="button" className="primary-button compact-button"
              onClick={() => setTarget({ kind: "use", template })}>使用模板</button>}
            <button type="button" className="secondary-button compact-button"
              onClick={() => setTarget({ kind: "edit", template })}>编辑</button>
            {canDelete && <button type="button" className="secondary-button compact-button transfer-danger"
              onClick={() => setTarget({ kind: "delete", template })}>删除</button>}
          </footer>
        </article>)}
      </div>}
    {target && <ProjectTransferDialog {...access} target={target} onClose={() => setTarget(null)} onChange={refresh} />}
  </section>;
}
