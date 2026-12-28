import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");

// Only route fixtures are served. Neither an editor session nor an external site is needed.
const fixture = `
import { createRoot } from "react-dom/client";
import { DashboardEmbedNode } from "./DashboardEmbedNode";
import { defaultPanel } from "../equipment/schema";
import { createCanvasNode } from "./types";
import { applyCanvasThemeToNode, canvasThemePresets } from "./themes";
import { parseDashboardEmbedProps } from "../../../../shared/dashboard-embed";
import { validateCanvasPatch } from "../../../api/src/canvas";

const node = createCanvasNode("dashboard-embed",0,0,1);
const root = createRoot(document.querySelector("#root"));
const panel = defaultPanel();
window.panel = { ...panel, id:"press" };
window.show = (props, scope="workspace", running=true, value) => {
  const connection = value == null ? undefined : { status:"live",snapshot:{metrics:[],values:{output:value}} };
  root.render(<DashboardEmbedNode node={{...node,props:{...node.props,...props}}}
    scope={scope} running={running} projectId="home" connection={connection} />);
};
window.validate = props => {
  const item = applyCanvasThemeToNode({...node,props:{...node.props,...props}},canvasThemePresets["steel-orange"]);
  let api=true;
  try {validateCanvasPatch({expectedRevision:0,upsertNodes:[item],deleteNodeIds:[]})} catch {api=false;}
  return [parseDashboardEmbedProps(item.props).ok,api];
};
`;
const {outputFiles} = await build({stdin:{loader:"tsx",contents:fixture,
  resolveDir:fileURLToPath(new URL("../apps/web/src/canvas",import.meta.url))},
  write:false, bundle:true, platform:"browser", jsx:"automatic", outdir:"out",
  define:{"import.meta.env":"{}","process.env.NODE_ENV":'"production"'}});
const browser = await chromium.launch({headless:true,
  ...(process.env.CHROMIUM_EXECUTABLE ? {executablePath:process.env.CHROMIUM_EXECUTABLE} : {})});
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  const unexpected=[];
  let frames=0, panels=0;
  page.on("pageerror",error=>unexpected.push(error.message));
  const external="https://metrics.example.invalid/board";
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if (url.href===external) {
      frames++;
      return route.fulfill({contentType:"text/html",body:'<button onclick="this.textContent=42">41</button>'});
    }
    if (url.origin==="https://host.example.invalid") {
      if (url.pathname==="/api/v1/equipment") {
        panels++;
        return route.fulfill({json:{panels:[panel]}});
      }
      if (url.pathname==="/") {
        if (route.request().frame()!==page.mainFrame()) return route.fulfill({contentType:"text/html",body:"linked"});
        return route.fulfill({contentType:"text/html",body:
          '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/stdin.css"><div style="width:720px;height:440px" id="root"></div><script src="/stdin.js"></script>'});
      }
      const file=outputFiles.find(f=>f.path.endsWith(url.pathname.slice(1)));
      if (file) return route.fulfill({contentType:url.pathname.endsWith(".css")?"text/css":"text/javascript",body:file.text});
    }
    unexpected.push(url.href);
    return route.abort();
  });
  await page.goto("https://host.example.invalid/");
  await page.waitForFunction(()=>!!window.show);
  const panel=await page.evaluate(()=>window.panel);
  const opt={source:"external",target:external};
  for (const props of [opt,{source:"project",target:"p-1"},{source:"panel",target:"press"},{refreshSeconds:10}])
    assert.deepEqual(await page.evaluate(p=>window.validate(p),props),[true,true]);
  for (const props of [{target:"../other"},{fit:"raw"},{interactive:1},{refreshSeconds:9},{refreshSeconds:86401},
      {viewportHeight:179},{unknown:1}, ...["javascript:alert(1)","data:text/html,42","//example.org","https://user:secret@host","https://host:0","https://host/back slash"].map(target=>({...opt,target}))])
    assert.deepEqual(await page.evaluate(p=>window.validate(p),props),[false,false],JSON.stringify(props));
  const show=(...args)=>page.evaluate(a=>window.show(...a),args);
  const iframe=page.locator("iframe");
  for (const [scope,props,running] of [["workspace",opt,false],["static",opt,true],["offline",opt,true],
    ["public",{source:"panel",target:"press"},true],["published",{target:"p-1"},true],["workspace",{target:"home"},true]]) {
    await show(props,scope,running);
    await page.locator(".board-embed-notice").waitFor();
    assert.equal(await iframe.count(),0);
  }
  assert.equal(frames+panels,0);
  await show(opt,"published");
  const button=page.frameLocator("iframe").getByRole("button");
  await button.waitFor();
  assert.equal(await iframe.getAttribute("sandbox"),"allow-scripts");
  assert.equal(await iframe.getAttribute("referrerpolicy"),"no-referrer");
  await button.focus();
  await page.keyboard.press("Enter");
  assert.equal(await button.innerText(),"42");
  await page.getByRole("button",{name:"刷新看板"}).focus();
  await Promise.all([page.waitForEvent("frameattached"),page.keyboard.press("Enter")]);
  await page.frameLocator("iframe").getByText("41").waitFor();
  assert.equal(frames,2);
  await show({...opt,interactive:false,allowFullscreen:false,fit:"stretch"});
  await page.locator(".board-embed-body[inert]").waitFor();
  assert.equal(await page.getByRole("button",{name:"看板全屏"}).count(),0);
  await Promise.all([page.waitForEvent("frameattached"),show({target:"other"})]);
  await page.frameLocator("iframe").getByText("linked").waitFor();
  assert.match(await iframe.getAttribute("src"),/#\/projects\/other\/preview/);
  await show({source:"panel",target:"press"},"workspace",true,183);
  await page.locator(".ep-metric").getByText("183").waitFor();
  await show({source:"panel",target:"press"},"workspace",true,217);
  await page.locator(".ep-metric").getByText("217").waitFor();
  await show({source:"panel",target:"press"});
  await page.getByLabel("累计产量").getByText("—").waitFor();
  assert.equal(panels,1);
  assert.deepEqual(unexpected,[]);
  console.log("PASS dashboard embed validation, permissions, iframe, refresh, interaction and device readings");
} finally { await browser.close(); }
