import { UserFacingError } from "../errors";
import type { ProjectType } from "../../../../shared/standalone-3d";

const MAX_BYTES = 80 * 1024 * 1024;

export type Archive = {
  format: "dtwin-project-v1";
  name: string;
  projectType: ProjectType;
  id: string;
  document: { nodes?: unknown[]; instances?: unknown[] };
  assets: unknown[];
  sources: unknown[];
  bindings: unknown[];
  datasets: unknown[];
  files: unknown[];
};

export function checkArchive(value: unknown, allowed: ProjectType[]): Archive {
  const a = value as Partial<Archive> | null;
  if (a?.format !== "dtwin-project-v1" || typeof a.name !== "string" || a.name.trim().length < 2 ||
      a.name.length > 100 || (a.projectType !== "2d" && a.projectType !== "3d")) {
    throw new UserFacingError("无法识别工程包，请从项目卡片重新导出 .dtproject 文件。");
  }
  if (!allowed.includes(a.projectType)) throw new UserFacingError("当前账号没有这个工程的模块权限。");
  if (typeof a.id !== "string" || !a.id || !Array.isArray(a.projectType === "2d" ? a.document?.nodes : a.document?.instances)
    || ![a.assets, a.bindings, a.sources, a.datasets, a.files].every(Array.isArray)) {
    throw new UserFacingError("缺少项目内容或资源清单，请从项目卡片重新导出。");
  }
  return a as Archive;
}

export async function readArchive(file: File, allowed: ProjectType[]): Promise<Archive> {
  if (/\.dtwin$/i.test(file.name)) throw new UserFacingError("离线包只用于播放。请在项目卡片上导出可编辑工程包。");
  if (!/\.dtproject$/i.test(file.name)) throw new UserFacingError("请选择 .dtproject 工程包。");
  if (!file.size || file.size > MAX_BYTES) throw new UserFacingError("工程包不能为空或超过 80 MiB。");
  try {
    return checkArchive(JSON.parse(await file.text()), allowed);
  } catch (reason) {
    if (reason instanceof SyntaxError) throw new UserFacingError("工程包内容不完整，请检查文件或重新导出。");
    if (reason instanceof DOMException) throw new UserFacingError("读取文件失败，请确认文件仍可访问。");
    throw reason;
  }
}

export function downloadArchive(archive: Archive) {
  const file = new Blob([JSON.stringify(archive)], { type: "application/json" });
  if (file.size > MAX_BYTES) throw new UserFacingError("工程包超过 80 MiB，请减少项目资源后重试。");
  const link = document.createElement("a");
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = archive.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_") + ".dtproject";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function suggestName(name: string, suffix: string, max = 100) {
  // A full-length source name still needs a distinguishable suffix.
  return name.slice(0, max - suffix.length).replace(/[\ud800-\udbff]$/, "").trimEnd() + suffix;
}
