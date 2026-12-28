// All responses are local fixtures. No real backend, session, or network traffic required.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const fixture = `
import { createRoot } from "react-dom/client";
import { NotificationProvider } from "./components/NotificationProvider";
import { DeletionPermission } from "./auth/DeletionPermission";
import { PersonalTemplates } from "./project-transfer/PersonalTemplates";
import { ProjectTransferDialog } from "./project-transfer/ProjectTransferDialog";
import "./styles.css";
import "./theme/theme-palette.css";
const mode = location.search.slice(1);
const access = { canCreateProject: mode !== "export", isAdmin: false, allowedModules: ["2d"] };
const target = mode === "import" ? { kind: "import" } : { kind: "project", project: {id: "p1", name: "产线看板", projectType: "2d"} };
const element = ["templates", "guest"].includes(mode)
  ? <PersonalTemplates {...access} />
  : <ProjectTransferDialog {...access} target={target} onClose={() => {}} />;
createRoot(document.getElementById("root")).render(<NotificationProvider>
  <DeletionPermission.Provider value={mode !== "guest"}>{element}</DeletionPermission.Provider>
</NotificationProvider>);
`;
const { outputFiles } = await build({
  stdin: { contents: fixture, resolveDir: fileURLToPath(new URL("../src", import.meta.url)), loader: "tsx" },
  write: false, bundle: true, outfile: "fixture.js", platform: "browser", format: "esm", jsx: "automatic",
  define: { "import.meta.env": "{}", "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({
  headless: true, ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}),
});
const page = await browser.newPage({ viewport: { width: 360, height: 640 }, locale: "zh-CN" });
page.setDefaultTimeout(5000);
const errors = [], writes = [];
const origin = "http://127.0.0.1";
const open = mode => page.goto(origin + "/?" + mode);
const button = name => page.getByRole("button", { name, exact: true });
const submit = page.locator("dialog button[type=submit]");
const inBounds = async () => assert.ok(await page.evaluate(() =>
  [document.documentElement, ...document.querySelectorAll("dialog")].every(e => e.scrollWidth <= e.clientWidth)));
page.on("pageerror", issue => errors.push(issue.message));
try {
  await page.route("**/*", route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body:
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>' });
    const file = outputFiles.find(f => f.path.endsWith(url.pathname.slice(1)));
    if (file) return route.fulfill({ contentType: url.pathname.endsWith(".js") ? "application/javascript" : "text/css", body: file.text });
    if (req.method() !== "GET") {
      writes.push({ path: url.pathname, body: req.postDataJSON() });
      return route.fulfill({ status: 409, json: { error: "project_template_conflict", message: "private-server-log" } });
    }
    if (url.pathname === "/api/v1/project-templates") return route.fulfill({ json: { items: [
      { id: "t1", name: "试验".repeat(40), projectType: "2d", revision: 6, updatedAt: new Date().toISOString() },
    ] } });
    if (url.pathname === "/api/v1/projects") return route.fulfill({ json: { projects: [
      { id: "p1", name: "产线看板", projectType: "2d", projectRole: "owner" },
      { id: "p2", name: "只读项目", projectType: "2d", projectRole: "viewer" },
      { id: "p3", name: "三维项目", projectType: "3d", projectRole: "editor" },
    ] } });
    return route.abort();
  });

  await open("guest");
  await button("编辑").click();
  assert.equal(await button("删除").count(), 0);
  assert.equal(await page.getByRole("combobox").count(), 0);
  await inBounds();
  await open("export");
  await button("导出工程包").waitFor();
  assert.equal(await button("存为模板").count(), 0);
  assert.equal(await button("复制项目").count(), 0);

  await open("import");
  const input = page.locator("input[type=file]");
  await input.setInputFiles({ name: "播放.dtwin", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await page.getByText(/离线包只用于播放/).waitFor();
  assert.ok(await submit.isDisabled());
  const data = { name: "项目".repeat(50), format: "dtwin-project-v1", id: "p1", projectType: "2d",
    document: { nodes: [{ id: "text" }] }, datasets: [], sources: [], assets: [], bindings: [], files: [] };
  await input.setInputFiles({ name: "工程.dtproject", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) });
  await page.getByText("1 个组件").waitFor();
  await inBounds();
  assert.ok(await submit.isEnabled());
  assert.equal(writes.length, 0);

  await open("templates");
  await button("编辑").click();
  await page.getByRole("combobox", { name: "更新模板内容" }).click();
  assert.equal(await page.getByRole("option").count(), 2);
  await page.getByRole("option", { name: /产线看板/ }).click();
  await page.locator("input[name=name]").fill("新模板");
  await submit.click();
  await page.getByText(/模板已更新、已删除或不可访问/).waitFor();
  assert.deepEqual(writes, [{ path: "/api/v1/project-templates/t1", body: { name: "新模板", projectId: "p1", revision: 6 } }]);
  assert.equal(await page.locator("input[name=name]").inputValue(), "新模板");
  assert.equal(await page.getByText("private-server-log").count(), 0);
  await inBounds();
  assert.deepEqual(errors, []);
  console.log("PASS permissions, offline package rejection, valid file preview, template update conflict, 360px layout");
} finally {
  await browser.close();
}
