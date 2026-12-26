import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../apps/web/package.json",import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");

// This fixture writes only to an in-memory mock. Any unexpected network access fails the test.
const fixture = `
import { createRoot } from "react-dom/client";
import { Instances } from "./equipment/Instances";
import { NotificationProvider } from "./components/NotificationProvider";
import { defaultProduct } from "./equipment/schema";
const projects = [
  ["unlinked","独立车间","3d","owner"], ["scene","展示大厅","3d","owner"],
  ["inaccessible","受限场景","3d","owner"], ["viewer","只读场景","3d","editor"],
  ["direct","默认台账","2d","editor"], ["board","车间台账","2d","editor"], ["view","只读台账","2d","viewer"],
].map(([id,name,projectType,projectRole])=>({id,name,projectType,projectRole}));
const product={...defaultProduct(),id:"product"};
const base={id:"row",assetId:"ARM-1",projectId:"board",name:"机械臂",metadata:{}};
const models=[
  {assetId:"ARM-1",visible:true,renderMode:"interactive"},
  {assetId:"ARM-1",visible:true,renderMode:"interactive",clickActions:[]},
  {assetId:"ARM-1",visible:false,renderMode:"interactive"},
  {assetId:"ARM-1",visible:true,renderMode:"background"},
  {assetId:null,visible:true,renderMode:"interactive",clickActions:[{type:"select-asset",assetId:"ARM-1"}]},
];
const assets=[base];
window.links={scene:"board",inaccessible:"secret",unlinked:null,viewer:"view"};
window.calls=[];
window.unexpected=[];
window.fetch=async (path,options)=>{
  const body=options.body?JSON.parse(options.body):null;
  window.calls.push({path,body});
  const p=projects.find(p=>path==="/api/v1/projects/"+p.id+"/scene");
  if(p && !body && p.projectType==="3d") {
    return Response.json({project:p,editable:true,
      scene:{projectId:p.id,linked2dProjectId:window.links[p.id],instances:models}});
  }
  if(path==="/api/v1/projects/board/assets"&&!body)return Response.json({assets});
  if(["direct","view"].some(id=>path==="/api/v1/projects/"+id+"/assets")&&!body)
    return Response.json({assets:[]});
  if(path==="/api/v1/equipment/projects/board/instances" && options.method==="POST"){
    const rec=body.recordId?base:{id:"new-row",assetId:body.assetId,projectId:"board",name:body.name,metadata:{}};
    if(!body.recordId)assets.push(rec);
    rec.productId=body.productId;
    return Response.json({id:rec.id});
  }
  window.unexpected.push(path);
  return Response.json({error:"unexpected"},{status:400});
};
createRoot(document.getElementById("root")).render(
  <NotificationProvider><Instances projects={projects} library={{usage:[],canManage:true,products:[product]}}
    product={product} admin={false} dirty={false} reload={async()=>{}} onImport={()=>{}}/></NotificationProvider>);
`;
const {outputFiles}=await build({
  stdin:{contents:fixture,resolveDir:fileURLToPath(new URL("../apps/web/src",import.meta.url)),loader:"tsx"},
  bundle:true,write:false,outfile:"ledger.js",platform:"browser",format:"esm",jsx:"automatic",
  define:{"import.meta.env":'{"BASE_URL":"/"}',"process.env.NODE_ENV":'"production"'},logLevel:"warning",
});
const browser=await chromium.launch({headless:true,
  ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try {
  const page=await browser.newPage({viewport:{width:1220,height:850},locale:"zh-CN"});
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  page.setDefaultTimeout(3500);
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin==="http://127.0.0.1"){
      if(url.pathname==="/")return route.fulfill({contentType:"text/html",
        body:'<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><div id="root"></div><script type="module" src="/ledger.js"></script></html>'});
      if(url.pathname==="/ledger.js")return route.fulfill({contentType:"application/javascript",
        body:outputFiles.find(f=>f.path.endsWith(".js")).text});
    }
    errors.push("Unexpected request "+url.pathname);
    return route.abort();
  });
  await page.goto("http://127.0.0.1/");
  const button=name=>page.getByRole("button",{name,exact:true});
  const combo=name=>page.getByRole("combobox",{name,exact:true});
  async function select(name,option) {
    await combo(name).click();
    await page.getByRole("option",{name:option}).click();
  }
  const writes=()=>page.evaluate(()=>window.calls.filter(c=>c.body));
  try {
    await combo("项目设备").waitFor();
    assert.deepEqual(await page.evaluate(()=>window.calls.map(c=>c.path)),["/api/v1/projects/direct/assets"]);
    await combo("所属项目").click();
    assert.equal(await page.getByRole("option").count(),3);
    await page.keyboard.press("Escape");
    await select("选择 3D 场景","独立车间");
    await page.getByText(/未关联台账/).waitFor();
    assert.equal(await combo("项目设备").count(),0);
    await select("选择 3D 场景","受限场景");
    await page.getByText(/关联的 2D 项目不可访问/).waitFor();
    assert.equal(await button("创建并关联").count(),0);
    await select("选择 3D 场景","只读场景");
    await page.getByText(/当前 2D 台账只读/).waitFor();
    assert.equal(await button("创建并关联").count(),0);
    await select("选择 3D 场景","展示大厅");
    await page.getByText(/设备保存在 2D 台账「车间台账」/).waitFor();
    assert.equal(await page.getByRole("link",{name:/预览 3D/}).getAttribute("href"),"#/projects/scene/scene-preview");
    await select("项目设备",/机械臂/);
    await page.getByText(/有 2 个可见模型/).waitFor();
    await page.evaluate(()=>{window.links.scene="view"});
    await button("关联当前产品").click();
    await page.getByText(/当前 2D 台账只读/).waitFor();
    assert.deepEqual(await writes(),[]);
    await page.evaluate(()=>{window.links.scene="board"});
    await button("重新读取").click();
    await select("项目设备",/机械臂/);
    await button("关联当前产品").click();
    await button("解除关联").waitFor();
    assert.deepEqual((await writes())[0],{path:"/api/v1/equipment/projects/board/instances",body:{
      productId:"product",previousProductId:null,recordId:"row"}});
    await button("解除关联").click();
    await button("关联当前产品").waitFor();
    assert.deepEqual((await writes())[1].body,{productId:null,previousProductId:"product",recordId:"row"});
    await select("项目设备","新增设备");
    await page.getByLabel("设备编号").fill("ARM-2");
    await page.getByLabel("设备名称").fill("备用机械臂");
    await button("创建并关联").click();
    await button("解除关联").waitFor();
    assert.deepEqual((await writes())[2].body,{productId:"product",previousProductId:null,assetId:"ARM-2",name:"备用机械臂"});
    assert.deepEqual(await page.evaluate(()=>window.unexpected),[]);
    assert.deepEqual(errors,[]);
    console.log("PASS only 2D ledgers written, on-demand 3D lookup, missing/restricted/read-only/stale links, bind/unbind/create");
  } catch(e) {
    console.error((await page.locator("body").innerText()).slice(0,800));
    throw e;
  }
} finally { await browser.close() }
