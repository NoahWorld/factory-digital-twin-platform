import { useEffect, useRef, useState, type FormEvent } from "react";
import { standaloneSceneRoutePath, type ProjectType } from "../../../../shared/standalone-3d";
import { ApiRequestError, errorMessage, request } from "../api";
import { useCanDelete } from "../auth/DeletionPermission";
import { canvasRoutePath } from "../canvas/routes";
import { useNotifications } from "../components/NotificationProvider";
import { Select } from "../components/Select";
import { checkArchive, downloadArchive, readArchive, suggestName, type Archive } from "./archive";
import "./transfer.css";

type Project = { id: string; name: string; projectType: ProjectType };
export type SavedTemplate = Project & { revision: number; updatedAt: string };
export type TransferTarget =
  | { kind: "project"; project: Project }
  | { kind: "import" | "save" }
  | { kind: "use" | "edit" | "delete"; template: SavedTemplate };

export type Access = {
  canCreateProject: boolean;
  allowedModules: ProjectType[];
  isAdmin: boolean;
};

const actions = {
  copy: "复制项目", export: "导出工程包", save: "存为模板", import: "导入工程包",
  use: "使用模板", edit: "编辑模板", delete: "删除模板",
};
const labels = { "2d": "2D 看板", "3d": "3D 场景" };
const templatePath = "/api/v1/project-templates";

export function transferError(reason: unknown) {
  if (reason instanceof ApiRequestError && (reason.context.status === 405 ||
    (reason.context.status === 404 && ["request_failed", "route_not_found"].includes(reason.code)))) {
    return "当前后端尚未提供工程包或模板接口，请更新后端后重试。";
  }
  return errorMessage(reason);
}

type Props = Access & {
  target: TransferTarget;
  onClose: () => void;
  onChange?: () => void;
};

type Source = Project & { projectRole: string | null };

export function ProjectTransferDialog({ target, canCreateProject, allowedModules, isAdmin, onClose, onChange }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const notify = useNotifications();
  const canDelete = useCanDelete();
  const project = target.kind === "project" ? target.project : null;
  const template = "template" in target ? target.template : null;
  const [mode, setMode] = useState<keyof typeof actions>(target.kind === "project" ? canCreateProject ? "copy" : "export" : target.kind);
  const [name, setName] = useState(() => project ? suggestName(project.name, " 副本")
    : template && mode === "use" ? suggestName(template.name, " 项目") : template?.name ?? "");
  const [archive, setArchive] = useState<Archive | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [sourceHint, setSourceHint] = useState("正在读取可编辑项目…");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const pickSource = target.kind === "save" || (mode === "edit" && canDelete);
  const createsProject = mode === "copy" || mode === "import" || mode === "use";
  const changesName = mode !== "export" && mode !== "delete";
  const max = createsProject ? 100 : 80;
  const min = createsProject ? 2 : 1;
  const submitLabel = mode === "edit" ? sourceId ? "替换模板内容" : "保存名称"
    : mode === "save" ? "保存模板" : mode === "use" ? "创建项目" : actions[mode];

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  useEffect(() => {
    if (!pickSource) return;
    const controller = new AbortController();
    const { signal } = controller;
    void request<{ projects: Source[] }>("/api/v1/projects", { signal }).then(({ projects }) => {
      if (signal.aborted) return;
      const available = projects.filter(p => (isAdmin || p.projectRole === "owner" || p.projectRole === "editor")
        && allowedModules.includes(p.projectType) && (!template || template.projectType === p.projectType));
      setSources(available);
      setSourceHint(available.length ? "" : "没有可用的同类型项目，请先保存一个可编辑的项目。");
    }).catch(reason => { if (!signal.aborted) setSourceHint(errorMessage(reason)); });
    return () => controller.abort();
  }, [pickSource, allowedModules, isAdmin, template]);

  async function loadFile(file?: File) {
    setError("");
    setArchive(null);
    setName("");
    if (!file) return;
    setReading(true);
    try {
      const value = await readArchive(file, allowedModules);
      setArchive(value);
      setName(suggestName(value.name, " 导入"));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setReading(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || reading) return;
    const title = name.trim();
    if (changesName && (title.length < min || title.length > max)) {
      setError("请输入 " + min + " 到 " + max + " 个字符。");
      return;
    }
    setBusy(true);
    setError("");
    const projectPath = "/api/v1/projects/" + encodeURIComponent(project?.id ?? "");
    const templateUrl = templatePath + "/" + encodeURIComponent(template?.id ?? "");
    try {
      if (createsProject) {
        const url = mode === "import" ? "/api/v1/projects/import" : mode === "copy" ? projectPath + "/copy" : templateUrl + "/create";
        const body = mode === "import" ? { name: title, archive } : mode === "copy" ? { name: title } : { name: title, revision: template!.revision };
        const result = await request<{ project: Project }>(url, { method: "POST", body: JSON.stringify(body) });
        const created = result.project;
        notify.success("已创建「" + created.name + "」。如有数据源，请核对配置后启用。");
        onClose();
        window.location.hash = created.projectType === "2d" ? canvasRoutePath(created.id, "canvas") : standaloneSceneRoutePath(created.id, "edit");
        return;
      }
      if (mode === "export") {
        const result = await request<unknown>(projectPath + "/export", { cache: "no-store" });
        downloadArchive(checkArchive(result, allowedModules));
        notify.success("已生成可编辑工程包。");
      } else if (mode === "save") {
        await request(templatePath, { method: "POST", body: JSON.stringify({ name: title, projectId: project?.id ?? sourceId }) });
        notify.success("已保存到「模板」中的「我的模板」。");
      } else if (mode === "edit") {
        await request(templateUrl, { method: "PATCH", body: JSON.stringify({
          name: title, revision: template!.revision, projectId: sourceId || undefined,
        }) });
        notify.success(sourceId ? "模板内容已更新。" : "模板名称已保存。");
      } else {
        await request(templateUrl + "?revision=" + template!.revision, { method: "DELETE" });
        notify.success("模板已删除。");
      }
      onChange?.();
      onClose();
    } catch (reason) {
      setError(transferError(reason));
    } finally {
      setBusy(false);
    }
  }

  const subject = project ?? template ?? archive;
  return <dialog ref={dialog} className="project-transfer" aria-labelledby="transfer-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={submit}>
      <header>
        <h2 id="transfer-title">{project && canCreateProject ? "项目操作" : actions[mode]}</h2>
        <button aria-label="关闭" type="button" className="dialog-close" disabled={busy} onClick={onClose}>×</button>
      </header>
      {subject && <div className="transfer-subject">
        <span className={"project-type-tag is-" + subject.projectType}>{labels[subject.projectType]}</span>
        <strong>{subject.name}</strong>
      </div>}
      {archive && <div className="transfer-summary">
        <span>{archive.projectType === "2d" ? archive.document.nodes!.length + " 个组件" : archive.document.instances!.length + " 个实例"}</span>
        <span>{archive.assets.length} 项资产</span>
        <span>{archive.sources.length} 个数据源</span>
        <span>{archive.datasets.length} 个数据集</span>
      </div>}
      {project && canCreateProject && <div className="transfer-actions" role="group" aria-label="操作类型">
        {(["copy", "export", "save"] as const).map(op =>
          <button key={op} type="button" disabled={busy} aria-pressed={mode === op} onClick={() => {
            if (mode === op) return;
            setMode(op);
            setName(op === "copy" ? suggestName(project.name, " 副本") : suggestName(project.name, "", 80));
            setError("");
          }}>{actions[op]}</button>)}
      </div>}
      {mode === "import" && <label>
        <span>可编辑工程包（.dtproject，最多 80 MiB）</span>
        <input type="file" accept=".dtproject" disabled={reading || busy} onChange={e => void loadFile(e.target.files?.[0])} />
        <small>{reading ? "正在检查文件…" : "只导入可信来源的工程包。离线播放包 .dtwin 无法用于编辑。"}</small>
      </label>}
      {pickSource && <label>
        <span>{template ? "更新模板内容" : "选择项目"}</span>
        <Select aria-label={template ? "更新模板内容" : "选择项目"} value={sourceId}
          disabled={busy || !sources.length} onValueChange={id => {
            setSourceId(id);
            if (!template && !name.trim()) setName(suggestName(sources.find(p => p.id === id)?.name ?? "", "", 80));
          }}>
          <option value="">{template ? "仅修改名称" : "请选择已保存的项目"}</option>
          {sources.map(p => <option value={p.id} key={p.id}>{p.name} · {p.projectType.toUpperCase()}</option>)}
        </Select>
        {sourceHint && <small role="status">{sourceHint}</small>}
      </label>}
      {changesName && <label>
        <span>{createsProject ? "新项目名称" : "模板名称"}</span>
        <input name="name" type="text" disabled={busy || reading} required minLength={min} maxLength={max}
          value={name} placeholder={createsProject ? "为新项目命名" : "输入模板名称"} onChange={e => setName(e.target.value)} />
      </label>}
      {createsProject && <p>将打开独立的新项目。数据源默认停用，请核对地址、查询参数和授权后启用。跨项目和产品关联需保留原访问权限。</p>}
      {mode === "export" && <p>导出已保存的项目配置及资源，附件合计最多 48 MiB。跨项目和产品关联沿用原环境的引用，请妥善保管文件。</p>}
      {mode === "save" && <p>使用项目已保存的内容创建个人模板。日后修改项目不会自动更新模板。</p>}
      {mode === "edit" && <p>{sourceId ? "将用所选项目的已保存内容替换模板。已有项目不受影响。"
        : canDelete ? "要修改模板内容，请先编辑并保存同类型项目，再在上方选择该项目。" : "当前账号可修改名称，无权替换内容。"}</p>}
      {mode === "delete" && <p>删除后无法恢复该模板。已使用它创建的项目会保留。</p>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="dialog-actions">
        <button type="button" className="secondary-button" onClick={onClose} disabled={busy}>取消</button>
        <button type="submit" className={mode === "delete" ? "secondary-button transfer-danger" : "primary-button"}
          disabled={busy || reading || (mode === "import" && !archive) || (target.kind === "save" && !sourceId)
            || (mode === "edit" && !sourceId && template?.name === name.trim())}>{busy ? "正在处理…" : submitLabel}</button>
      </div>
    </form>
  </dialog>;
}
