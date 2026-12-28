import { useState, type KeyboardEvent } from "react";
import { PersonalTemplates } from "../project-transfer/PersonalTemplates";
import { CanvasTemplateGallery } from "../canvas/CanvasTemplateGallery";
import { canvasTemplates } from "../canvas/templates";
import { SceneTemplateGallery } from "../scene/SceneTemplateGallery";
import { sceneTemplates, type ProjectTemplate } from "../scene/scene-templates";

type TemplatesPageProps = {
  isAdmin: boolean;
  canCreateProject: boolean;
  allowedModules: Array<"2d" | "3d">;
  onCreateFromTemplate: (template: ProjectTemplate) => void;
};

export function TemplatesPage({
  isAdmin,
  canCreateProject,
  allowedModules,
  onCreateFromTemplate,
}: TemplatesPageProps) {
  const templateCategories = ["全部", ...new Set(canvasTemplates.map((template) => template.category))];
  const [activeCategory, setActiveCategory] = useState("全部");
  const tabs: ("2d" | "3d" | "custom")[] = (["2d", "3d"] as const).filter(type => allowedModules.includes(type));
  if (canCreateProject) tabs.push("custom");
  const [projectType, setProjectType] = useState(tabs[0]);
  const changeTabWithKeyboard = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = tabs.indexOf(projectType);
    const type = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs[tabs.length - 1]
      : event.key === "ArrowLeft" ? tabs[(index + tabs.length - 1) % tabs.length]
      : event.key === "ArrowRight" ? tabs[(index + 1) % tabs.length] : null;
    if (!type) return;
    event.preventDefault();
    setProjectType(type);
    document.getElementById(`template-kind-${type}`)?.focus();
  };
  const visibleTemplateIds = canvasTemplates
    .filter((template) => activeCategory === "全部" || template.category === activeCategory)
    .map((template) => template.id);

  return (
    <section aria-label="模板" className="workspace-content templates-content" id="templates">
      {!canCreateProject ? (
        <section className="state-card template-permission-note">
          <h2>当前账号不能创建项目</h2>
          <p>你仍可浏览模板；需要由平台管理员或交付经理创建新项目。</p>
        </section>
      ) : null}

      <div aria-label="模板类型" className="template-kind-tabs" role="tablist">
        {tabs.map((type) => <button
          aria-controls={`template-panel-${type}`} aria-selected={projectType === type}
          id={`template-kind-${type}`} key={type} onClick={() => setProjectType(type)}
          onKeyDown={changeTabWithKeyboard} role="tab" tabIndex={projectType === type ? 0 : -1} type="button"
        >{type === "custom" ? "我的模板" : type === "2d" ? `2D 看板模板 · ${canvasTemplates.length}` : `3D 场景模板 · ${sceneTemplates.length}`}</button>)}
      </div>

      <div aria-labelledby="template-kind-custom" hidden={projectType !== "custom"} id="template-panel-custom" role="tabpanel">
        {projectType === "custom" && canCreateProject && <PersonalTemplates
          canCreateProject={canCreateProject} allowedModules={allowedModules} isAdmin={isAdmin} />}
      </div>
      {allowedModules.includes("2d") ? <div aria-labelledby="template-kind-2d" hidden={projectType !== "2d"} id="template-panel-2d" role="tabpanel">
      <div className="template-category-toolbar">
        <div>
          <strong>场景分类</strong>
          <span>先筛选交付方向，再选择可编辑模板。</span>
        </div>
        <div aria-label="行业模板分类" className="template-category-actions" role="group">
          {templateCategories.map((category) => (
            <button
              aria-pressed={activeCategory === category}
              className={activeCategory === category ? "is-active" : undefined}
              key={category}
              onClick={() => setActiveCategory(category)}
              type="button"
            >
              {category}
              <span>
                {category === "全部"
                  ? canvasTemplates.length
                  : canvasTemplates.filter((template) => template.category === category).length}
              </span>
            </button>
          ))}
        </div>
      </div>

      <CanvasTemplateGallery
        actionLabel="用模板创建项目"
        className="template-page-gallery"
        editable={canCreateProject}
        onApply={(id) => onCreateFromTemplate({ projectType: "2d", id })}
        visibleTemplateIds={visibleTemplateIds}
      />
      </div> : null}
      {allowedModules.includes("3d") ? <div aria-labelledby="template-kind-3d" hidden={projectType !== "3d"} id="template-panel-3d" role="tabpanel">
        <SceneTemplateGallery editable={canCreateProject} onApply={(id) => onCreateFromTemplate({ projectType: "3d", id })} actionLabel="用模板创建 3D 项目" includeApiExamples />
      </div> : null}
    </section>
  );
}
