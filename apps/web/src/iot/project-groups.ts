export type GroupableProject = {
  id: string;
  name: string;
  projectType: "2d" | "3d";
  relatedProjectIds: string[];
  has3dContent: boolean;
};

export function groupProjects<T extends GroupableProject>(projects: T[]) {
  const byId = new Map(projects.map((project) => [project.id, project]));
  const incoming = new Map(projects.map((project) => [project.id, new Set<string>()]));
  const combined: T[] = [];
  const scenes: T[] = [];
  const boards: T[] = [];
  for (const project of projects) {
    if (typeof project.has3dContent !== "boolean" || !Array.isArray(project.relatedProjectIds) || project.relatedProjectIds.some((id) => typeof id !== "string" || !id)) {
      throw new Error("项目分类信息不完整，请检查后端版本并重新加载项目列表。");
    }
    for (const id of project.relatedProjectIds) {
      if (byId.has(id)) incoming.get(id)!.add(project.id);
    }
    if (project.projectType === "3d") scenes.push(project);
    else if (project.has3dContent) combined.push(project);
    else boards.push(project);
  }
  return { combined, scenes, boards, incoming, byId };
}

export type ProjectSort = "updated-desc" | "updated-asc" | "name-asc" | "name-desc";
const projectNameCollator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });

export function sortProjects<T extends { id: string; name: string; updatedAt: string }>(projects: T[], order: ProjectSort): T[] {
  return [...projects].sort((a, b) => {
    const byName = projectNameCollator.compare(a.name, b.name);
    const difference = order === "name-asc" ? byName
      : order === "name-desc" ? -byName
      : order === "updated-asc" ? Date.parse(a.updatedAt) - Date.parse(b.updatedAt)
      : Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    return difference || byName || a.id.localeCompare(b.id);
  });
}
