import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web=createRequire(new URL("../package.json",import.meta.url));
const {build}=createRequire(web.resolve("vite"))("esbuild");
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const fixture=`
import {createRoot} from "react-dom/client";
import BehaviorPage from "./behavior/BehaviorPage";
import "./styles.css";
import "./theme/theme-palette.css";
document.documentElement.dataset.uiTheme="light";
import BehaviorLibrary from "./behavior/BehaviorLibrary";
const root=createRoot(document.getElementById("root"));
function route(){
  const hash=location.hash;
  const props={userId:"test",canSave:true,canDelete:true,allowLocal:!location.search};
  root.render(hash==="#/behavior"?<main className="workspace-shell"><BehaviorLibrary {...props}/></main>:
    <BehaviorPage key={hash} {...props} batchQuery={hash.split("?")[1]} back="#/behavior"/>);
}
window.addEventListener("hashchange",route);
route();
`;
const {outputFiles}=await build({
  stdin:{contents:fixture,resolveDir:fileURLToPath(new URL("../src",import.meta.url)),loader:"tsx"},
  write:false,bundle:true,outfile:"fixture.js",platform:"browser",format:"esm",jsx:"automatic",
  define:{"import.meta.env":"{}","process.env.NODE_ENV":'"production"'},
});
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
const page=await browser.newPage({viewport:{width:1440,height:900},locale:"zh-CN"});
const issues=[],writes=[];
page.setDefaultTimeout(5000);
page.on("pageerror",err=>{issues.push(err.message);console.error(err.message);});
try {
  await page.route("**/*",route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!=="http://127.0.0.1") return route.abort();
    if(path==="/") return route.fulfill({contentType:"text/html",body:
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>'});
    const file=outputFiles.find(f=>f.path.endsWith(path.slice(1)));
    if(file) return route.fulfill({contentType:path.endsWith(".js")?"application/javascript":"text/css",body:file.text});
    if(path.startsWith("/api/v1/behavior-trees")) {
      if(!online) return route.fulfill({status:404,json:{error:"route_not_found"}});
      if(req.method()==="GET")return route.fulfill({json:{trees:saved?[saved]:[]}});
      writes.push(req.method());
      if(req.method()==="DELETE"){saved=null;return route.fulfill({json:{deleted:true}});}
      const {revision,document}=req.postDataJSON();
      if(conflict||revision!==(saved?.revision??0))return route.fulfill({status:409,json:{error:"behavior_tree_conflict"}});
      saved={document,revision:revision+1,updatedAt:new Date().toISOString()};
      return route.fulfill({json:{tree:saved}});
    }
    return route.abort();
  });
  let online=false,saved=null,conflict=false;
  const $=s=>page.locator(s),click=s=>$(s).first().click();
  const textBtn=name=>page.getByRole("button",{name,exact:true}).first();
  const status=s=>$(".bt-signal").getByText(s,{exact:true}).waitFor({state:"visible"});
  const ready=async()=>{await $(".bt-node").first().waitFor();await page.waitForTimeout(130);};
  page.on("dialog",d=>d.accept());
  await page.goto("http://127.0.0.1/");
  await ready();
  assert.equal(await $(".bt-palette [data-kind]").count(),23);
  for(const [width,height] of [[1366,768],[1920,1080],[1440,900]]) {
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>{
      const graph=document.querySelector(".bt-graph");
      if(!graph?.querySelector(".bt-node"))return false;
      const b=graph.getBoundingClientRect();
      return [...graph.querySelectorAll(".bt-node")].every(n=>{
        const box=n.getBoundingClientRect();return box.left>b.left&&box.right<b.right&&box.top>b.top&&box.bottom<b.bottom;
      });
    });
  }
  await click('[title="设置断点 库存充足"]');
  await click(".bt-run");
  await status("已暂停");
  assert.equal(await $(".bt-node.active strong").innerText(),"库存充足");
  assert.equal(await $(".bt-log-list").getByText("库存充足",{exact:true}).count(),0);
  await textBtn("单步").click();
  assert.equal(await $(".bt-node.active strong").innerText(),"并行作业");
  await click(".bt-run");await status("成功");
  assert.equal(await $(".bt-summary output").innerText(),"12.00 s");
  assert.equal(await $(".bt-inspector output").innerText(),"1");
  await textBtn("复位").click();
  await click('[title="取消断点 库存充足"]');
  await page.getByText("库存充足",{exact:true}).first().click();
  await page.getByLabel("比较值",{exact:true}).fill("20");
  await click(".bt-run");await status("失败");
  assert.equal(await $(".bt-summary output").innerText(),"0.00 s");
  await click(".bt-save");await page.getByText("本机草稿",{exact:true}).waitFor();
  await page.reload();await ready();
  assert.equal(await page.getByLabel("比较值",{exact:true}).inputValue(),"20");
  await page.goto("http://127.0.0.1/?shared");await ready();
  assert.equal(await $(".bt-save").isDisabled(),true);
  assert.equal(await page.getByLabel("比较值",{exact:true}).inputValue(),"1");
  online=true;
  await page.goto("http://127.0.0.1/");await ready();
  await click(".bt-save");await page.getByText("已保存",{exact:true}).waitFor();
  assert.equal(saved.revision,1);
  assert.equal(saved.document.nodes[2].value,20);
  await page.getByLabel("比较值",{exact:true}).fill("10");
  conflict=true;await click(".bt-save");await page.getByText(/文档已变更/).waitFor();
  assert.equal(saved.document.nodes[2].value,20);
  conflict=false;
  await click(".bt-save");await page.getByText("已保存",{exact:true}).waitFor();
  assert.equal(saved.revision,2);
  await textBtn("树库").click();await textBtn("新建").click();
  await ready();
  assert.equal(await $(".bt-node").count(),1);
  const box=await $(".bt-graph").boundingBox();
  await $('[data-kind="wait"]').dragTo($(".bt-graph"),{targetPosition:{x:box.width-146,y:box.height/2}});
  assert.equal(await $(".bt-node").count(),2);
  await $(".bt-out").dragTo($(".bt-in"));
  await $(".bt-edge").waitFor();
  await page.getByLabel("等待时长（秒）").fill("4");
  await click(".bt-run");await status("成功");
  assert.equal(await $(".bt-summary output").innerText(),"4.00 s");
  await click('[title="删除节点"]');
  assert.equal(await $(".bt-node").count(),1);
  await click('[title="撤销"]');
  assert.equal(await $(".bt-edge").count(),1);
  await textBtn("树库").click();await click('[title="删除行为树"]');
  await $(".bt-entry").waitFor({state:"detached"});
  assert.deepEqual(writes,["PUT","PUT","PUT","DELETE"]);
  online=false;
  await page.goto("http://127.0.0.1/#/behavior");
  const link=name=>page.getByRole("link",{name,exact:true});
  await link("新建行为树").waitFor();
  assert.equal(await $(".bt-graph").count(),0);
  await link("新建行为树").click();await ready();
  await page.getByLabel("行为树名称").fill("上料测试");
  await click(".bt-save");await page.getByText("本机草稿",{exact:true}).waitFor();
  await link("返回行为树管理").click();
  await link("上料测试").waitFor();
  await textBtn("重命名").click();
  await page.getByRole("dialog").getByLabel("行为树名称").fill("上料逻辑");
  await textBtn("确认重命名").click();await link("上料逻辑").waitFor();
  await textBtn("复制").click();await textBtn("确认复制").click();
  await link("上料逻辑 副本").waitFor();
  if(process.env.BEHAVIOR_LIBRARY_SHOT)await page.screenshot({path:process.env.BEHAVIOR_LIBRARY_SHOT});
  await page.getByLabel("搜索行为树").fill("副本");
  assert.equal(await $(".tl-list tbody tr").count(),1);
  await link("编辑").click();await ready();await page.reload();await ready();
  assert.equal(await page.getByLabel("行为树名称").inputValue(),"上料逻辑 副本");
  await link("返回行为树管理").click();
  await $(".tl-list tr").filter({hasText:"副本"}).getByText("删除").click();
  await textBtn("确认删除").click();
  await link("上料逻辑 副本").waitFor({state:"detached"});
  await link("上料逻辑").waitFor();
  await click('.tl-templates a[href$="preset=flex"]');await ready();
  assert.deepEqual(issues,[]);
  console.log("PASS behavior library CRUD, search, reload, template navigation and editor regression");
} finally {await browser.close();}
