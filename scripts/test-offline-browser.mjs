import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");

// Isolated browser fixture. Mock backend responses and serve the local catalog and decoder files.
const fixture = `
import { createRoot } from "react-dom/client";
import { PublicationPanel, OfflineRunPage } from "./publications";
import { NotificationProvider } from "./components/NotificationProvider";
import { canvasThemePresets } from "./canvas/themes";
import { componentLabels, createCanvasNode } from "./canvas/types";
import { definition, defaultPanel, defaultProduct } from "./equipment/schema";
import { portableVersion } from "./offline/snapshot";
import { openOfflinePackage, createOfflinePackage } from "./offline/package";
import { isOfflineRuntime } from "./offline/resources";
import "./theme/theme-palette.css";
import "./styles.css";
const node = (type,props,x=15,y=20,resourceRefs=[]) => {
  const n=createCanvasNode(type,x,y,1);
  return {...n, resourceRefs,props:{...n.props,...props}};
};
const image = "builtin:industry-energy-flow-v1", model = "builtin:workshop-robot-arm-v2";
const frame = node("scene-3d",{sceneProjectId:"scene", interactionEnabled:true},380,34);
const asset = {id:"record-1",assetId:"asset-1",name:"测试设备",projectId:"board",assetType:"机床",modelNode:null,
  productId:"product-1",equipment:definition({...defaultProduct(),modelId:model,name:"装配设备",panelId:"A"},[{...defaultPanel(),id:"A"}]),
  metadata:{password:"DONT_STORE",url:"https://example.invalid",arbitrary:"DONT_STORE"}};
const time="2026-12-26T00:00:00.000Z";
const board = {project:{id:"board",name:"车间看板",projectType:"2d"},assets:[asset],dataSources:[{password:"DONT_STORE"}],
  document:{projectId:"board",revision:1,width:1200,height:700,updatedAt:time,theme:canvasThemePresets["deep-blue"],
    nodes:[node("text-link",{href:"https://example.invalid/?token=DONT_STORE",text:"测试看板"}),
      node("image",{},30,120,[image]),node("image",{},30,365,["upload"]),frame]}};
const scene = {project:{id:"scene",name:"三维产线",projectType:"3d"},assets:[],
  document:{projectId:"scene",revision:1,updatedAt:time,linked2dProjectId:"board",settings:node("model-3d",{}).props,
    instances:[{id:"i1",label:"机械臂",modelAssetId:model,assetId:"asset-1",renderMode:"interactive",sortOrder:0,visible:true,
    transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}}]}};
const pixel = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII="),c=>c.charCodeAt(0));
const hash = async bytes => [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(n=>n.toString(16).padStart(2,"0")).join("");
const upload = {id:"upload",kind:"image",projectId:"board",byteSize:pixel.length,sha256:await hash(pixel),objectKey:"DONT_STORE"};
const version = {id:"version-1",title:"首版",documentRevision:1,createdAt:time,
  snapshot:{schemaVersion:1,rootProjectId:"board",projects:{board,scene},resources:[upload]}};
const button=node("button",{text:"查看设备",href:"https://example.invalid/?token=DONT_STORE"},45,595);
button.interaction={hiddenInPreview:false,clickActions:[{type:"select-asset",assetId:"asset-1"}]};
const detail=node("asset-detail",{},140,150);
detail.interaction={hiddenInPreview:true,clickActions:[]};
board.document.nodes.push(button,detail);
const api = "/api/v1/projects/board/publications";
const responses = {
  [api]:{versions:[version],activeVersionId:null,pointerRevision:0},
  [api+"/draft"]:{documentRevision:1,projectCount:2,resourceCount:1,draftHash:"DRAFT"},
  [api+"/version-1"]:{version}
};
const nativeFetch=window.fetch;
window.calls=[];
window.fetch=async (url,options)=>{
  if(!String(url).startsWith("blob:")) window.calls.push(url);
  if (url===api+"/version-1/resources/upload/content") return new Response(pixel);
  if (responses[url]) return Response.json(responses[url]);
  return nativeFetch(url,options);
};
const click=HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click=function() {
  if(!this.download.endsWith(".dtwin")) return click.call(this);
  window.generated=fetch(this.href).then(r=>r.blob());
};
const root=createRoot(document.getElementById("root"));
root.render(<NotificationProvider><PublicationPanel projectId="board" canEdit disabled={false}/></NotificationProvider>);
window.inspect=async()=>{
  const file=await window.generated;
  const {version:v}=await openOfflinePackage(file,()=>{});
  const bad=[];
  const all=Object.keys(componentLabels);
  for(const type of all) {
    const temp=structuredClone(version);
    temp.snapshot.projects.board.document.nodes=[node(type,{})];
    try {portableVersion(temp)}catch(e){bad.push(type)}
  }
  // Removing every scene reference must still package a model bound to a product.
  const boardOnly=structuredClone(version);
  delete boardOnly.snapshot.projects.scene;
  boardOnly.snapshot.projects.board.document.nodes=[];
  boardOnly.snapshot.resources=[];
  const embedded=structuredClone(boardOnly);
  embedded.snapshot.projects.board.document.nodes=["external","panel","project"].map(source=>
    node("dashboard-embed",{source,target:source==="external" ? "https://example.invalid/private" : "private-record",
      refreshSeconds:60,interactive:true,allowFullscreen:true}));
  const cleaned=portableVersion(embedded).snapshot.projects.board.document.nodes;
  if(cleaned.length!==3 || cleaned.some(n=>n.props.target!=="" || n.props.refreshSeconds || n.props.interactive || n.props.allowFullscreen))
    throw Error("Offline boards must strip private references and disable online controls");
  const productFile=await createOfflinePackage(boardOnly,()=>{});
  const productOnly=await openOfflinePackage(productFile,()=>{});
  const productModel=productOnly.resources.get(model);
  if(productOnly.resources.size!==1 || !productModel || productModel.type!=="model/gltf-binary" || productModel.size!==436416)
    throw new Error("Model linked only through device product was not packed");
  const original=new Uint8Array(await file.arrayBuffer());
  const invalid=[];
  const reject=async (name,fn)=>{try{await fn();invalid.push(name)}catch{}};
  for(const position of [0,8,20,66,-1]){
    const changed=original.slice();
    changed[position<0?changed.length-1:position]^=1;
    await reject("tamper "+position,()=>openOfflinePackage(new Blob([changed]),()=>{}));
  }
  await reject("truncated",()=>openOfflinePackage(file.slice(0,-1),()=>{}));
  await reject("trailing",()=>openOfflinePackage(new Blob([file,"x"]),()=>{}));
  const missing=structuredClone(version);
  delete missing.snapshot.projects.scene;
  await reject("missing page",()=>portableVersion(missing));
  const missingFile=structuredClone(version);
  missingFile.snapshot.resources=[];
  await reject("missing resource",()=>portableVersion(missingFile));
  const invalidProduct=structuredClone(version);
  invalidProduct.snapshot.projects.board.assets[0].equipment.attributes=[];
  await reject("bad panel",()=>portableVersion(invalidProduct));
  const cycle=structuredClone(version);
  cycle.snapshot.rootProjectId="scene";
  cycle.snapshot.projects.scene.document.linked2dProjectId=null;
  portableVersion(cycle);
  const shared=structuredClone(version);
  const id="online:"+"a".repeat(64);
  const ref={id,kind:"model",source:"online",projectId:"scene",projectIds:["scene","second"],
    sha256:await hash(await productModel.arrayBuffer()),byteSize:productModel.size};
  shared.snapshot.projects.scene.document.instances[0].modelAssetId=id;
  shared.snapshot.resources.push(ref);
  const second=shared.snapshot.projects.second=structuredClone(shared.snapshot.projects.scene);
  second.project.id=second.document.projectId="second";
  shared.snapshot.projects.board.document.nodes.push(node("scene-3d",{sceneProjectId:"second"}));
  const url=api+"/version-1/resources/"+encodeURIComponent(id)+"/content";
  const was=window.fetch;
  let downloads=0;
  window.fetch=async (input,init)=>input===url?(downloads++,new Response(productModel)):was(input,init);
  try {
    const packed=await createOfflinePackage(shared,()=>{});
    const roundtrip=await openOfflinePackage(packed,()=>{});
    const manifest=roundtrip.version.snapshot.resources.find(f=>f.id===id);
    if(downloads!==1 || !roundtrip.resources.has(id) || manifest.projectIds.length!==2)
      throw Error("shared model not preserved");
    manifest.projectIds=["scene","other"];
    await reject("undeclared owner",()=>portableVersion(roundtrip.version,true));
    delete ref.projectIds;
    if(portableVersion(shared).snapshot.resources.find(f=>f.id===id).projectIds.length!==2)
      throw Error("legacy multi-page publication");
    ref.projectId="outside";
    await reject("unreachable owner",()=>portableVersion(shared));
    ref.projectId="scene";
    delete ref.source;
    await reject("unmarked model",()=>portableVersion(shared));
    ref.source="online"; ref.id="upload-forged";
    for(const key of ["scene","second"]) shared.snapshot.projects[key].document.instances[0].modelAssetId=ref.id;
    await reject("forged online model",()=>portableVersion(shared));
    delete ref.source;
    await reject("cross-project upload",()=>portableVersion(shared));
  } finally { window.fetch=was; }
  const external=structuredClone(version);
  const modelData=new TextEncoder().encode(JSON.stringify({asset:{version:"2.0"},images:[{uri:"https://example.invalid/hidden.png"}]}));
  external.snapshot.projects.scene.document.instances[0].modelAssetId="untrusted";
  external.snapshot.resources.push({id:"untrusted",kind:"model",sha256:await hash(modelData),byteSize:modelData.length,projectId:"scene"});
  responses[api+"/version-1/resources/untrusted/content"]=JSON.parse(new TextDecoder().decode(modelData));
  await reject("external model",()=>createOfflinePackage(external,()=>{}));
  return {invalid,productOnlyModelBytes:productModel.size,all:all.length,bad,files:v.snapshot.resources.length,
    sensitive:JSON.stringify(v).includes("DONT_STORE")||new TextDecoder().decode(original).includes("DONT_STORE"),
    panel:v.snapshot.projects.board.assets[0].equipment.panel.items.length};
};
window.play=()=>{window.calls=[];root.render(<NotificationProvider><OfflineRunPage/></NotificationProvider>)};
window.pick=async()=>{
  const data=new DataTransfer();
  data.items.add(new File([await window.generated],"test.dtwin"));
  const input=document.querySelector("input[type=file]");
  input.files=data.files;
  input.dispatchEvent(new Event("change",{bubbles:true}));
};
window.active=isOfflineRuntime;
`;
const { outputFiles } = await build({
  stdin:{contents:fixture,resolveDir:fileURLToPath(new URL("../apps/web/src",import.meta.url)),loader:"tsx"},
  bundle:true,write:false,outdir:"offline-test-in-memory",entryNames:"fixture",splitting:true,platform:"browser",format:"esm",jsx:"automatic",
  define:{"import.meta.env":'{"BASE_URL":"/"}',"process.env.NODE_ENV":'"production"'},logLevel:"warning",
});
const browser=await chromium.launch({headless:true,args:["--enable-unsafe-swiftshader"],
  ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try {
  const page=await browser.newPage({viewport:{width:1400,height:850},locale:"zh-CN"});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message); console.error(e.message)});
  page.on("console",msg=>{if(msg.type()==="error"){errors.push(msg.text());console.error(msg.text().slice(0,320))}});
  page.on("websocket",socket=>errors.push("Unexpected socket "+socket.url()));
  let networkDisabled=false;
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(networkDisabled){errors.push("Request after disconnect: "+url.pathname);return route.abort()}
    if(url.origin!=="http://127.0.0.1"){errors.push("Unexpected network");return route.abort()}
    if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:
      '<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>'});
    if(["/images/industry/energy-flow-v1.svg","/models/workshop/robot-arm.d9ff1d7f75f4.glb"].includes(url.pathname))
      return route.fulfill({path:fileURLToPath(new URL("../apps/web/public"+url.pathname,import.meta.url))});
    if (/^\/decoders\/(?:basis\/basis_transcoder\.(?:js|wasm)|draco\/(?:draco_wasm_wrapper\.js|draco_decoder\.(?:wasm|js)))$/.test(url.pathname)) {
      const library=url.pathname.replace("/decoders/","").replace("draco/","draco/gltf/");
      return route.fulfill({path:web.resolve("three/examples/jsm/libs/"+library)});
    }
    const file=outputFiles.find(f=>f.path.endsWith(url.pathname.slice(1)));
    if(!file){errors.push(url.pathname);return route.abort()}
    return route.fulfill({contentType:file.path.endsWith(".js")?"application/javascript":"text/css",body:file.text});
  });
  await page.goto("http://127.0.0.1/#/offline");
  try {
    await page.getByText("发布版本",{exact:true}).click();
    await page.getByText("下载离线包",{exact:true}).click();
    await page.waitForFunction(()=>window.generated!==undefined);
    const stats=await page.evaluate(()=>window.inspect());
    console.log(stats);
    assert.deepEqual(stats.invalid,[]);
    assert.deepEqual(stats.bad,[]);
    assert.equal(stats.sensitive,false);
    assert.equal(stats.files,3);
    assert.equal(stats.panel,4);
    await page.evaluate(()=>window.play());
    await page.getByText(/引擎已就绪/).waitFor();
    assert.equal(await page.evaluate(()=>window.calls.filter(url=>url.startsWith("/decoders/")).length),5);
    await page.evaluate(()=>{window.calls=[]});
    networkDisabled=true;
    await page.context().setOffline(true);
    const picker=page.locator('input[type="file"]');
    await picker.setInputFiles({name:"bad.dtwin",mimeType:"application/octet-stream",buffer:Buffer.from("not a package")});
    await page.locator('.offline-card [role="alert"]').waitFor();
    await page.evaluate(()=>window.pick());
    await page.getByText("测试看板",{exact:true}).first().waitFor();
    await page.waitForFunction(()=>document.querySelectorAll(".offline-view img").length===2 &&
      [...document.querySelectorAll(".offline-view img")].every(img=>img.src.startsWith("blob:") && img.naturalWidth));
    await page.locator('.embedded-scene-node .model-3d-node[data-cover-state="ready"]').waitFor();
    await page.getByText("查看设备",{exact:true}).click();
    await page.getByText("装配设备 · 设备运行概览",{exact:true}).waitFor();
    await page.getByRole("button",{name:"关闭设备详情"}).click();
    await page.getByRole("combobox",{name:"切换页面"}).click();
    await page.getByRole("option",{name:/三维产线/}).click();
    await page.locator('.standalone-3d-preview-stage .model-3d-node[data-cover-state="ready"]').waitFor();
    const stage=page.locator(".standalone-3d-preview-stage .model-3d-node canvas").first();
    const box=await stage.boundingBox();
    assert.ok(box);
    const detail=page.getByText("装配设备 · 设备运行概览",{exact:true});
    for (const [x,y] of [[.5,.5],[.5,.65],[.5,.55],[.45,.5],[.53,.45],[.5,.72]]) {
      await page.mouse.click(box.x+box.width*x,box.y+box.height*y);
      if(await detail.waitFor({timeout:320}).then(()=>true,()=>false))break;
    }
    await detail.waitFor({timeout:1500});
    await page.getByRole("button",{name:"关闭设备详情"}).click();
    await page.getByText("关闭工程包",{exact:true}).click();
    await page.getByText("选择工程包",{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.active()),false);
    assert.deepEqual(await page.evaluate(()=>window.calls),[]);
    assert.deepEqual(errors,[]);
    console.log("PASS offline package export, checksums, equipment, 2D + embedded and standalone 3D, no runtime requests");
  } catch(e) {
    console.error((await page.locator("body").innerText()).slice(0,800));
    throw e;
  }
} finally { await browser.close() }
