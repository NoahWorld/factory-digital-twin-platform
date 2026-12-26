import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");

// Use the actual drag surface, inspector and preview. Never open a user's dashboard or write test data to it.
const fixture = `
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { ComponentPalette } from "./canvas/ComponentPalette";
import { CanvasSurface } from "./canvas/CanvasSurface";
import { ComponentInspector } from "./canvas/ComponentInspector";
import { CANVAS_DRAG_TYPE, createCanvasNode } from "./canvas/types";
import { canvasThemePresets } from "./canvas/themes";
import { projectIotRuntimeNode } from "./canvas/iot-runtime";
import { defaultsToGraphic, machineTypes } from "../../../shared/industrial/registry";
import "./styles.css";
import "./theme/theme-palette.css";

function Workbench() {
  const [nodes, setNodes] = useState([]);
  const [id, select] = useState(null);
  const [preview, toggle] = useState(false);
  const [cover, asCover] = useState(false);
  const [error, validate] = useState(null);
  const [value, sample] = useState(99);
  const [online, setOnline] = useState(true);
  const [height, setHeight] = useState(680);
  const canvas = {projectId:"fixture",width:1520,height,revision:0,theme:canvasThemePresets["deep-blue"],nodes};
  const change = next => setNodes(prev => prev.map(n => n.id === next.id ? next : n));
  const runtime = Object.fromEntries(nodes.map(n => [n.id, projectIotRuntimeNode(n, {
    status: online ? "connected":"disconnected",
    values: {press: {key:"press",value,quality:"good",timestamp:100}},
  }, 100)]));
  const create = (type,x,y) => {
    const node = createCanvasNode(type,x,y,nodes.length+1);
    setNodes(prev=>[...prev,node]);
    select(node.id);
  };
  window.fixture = {nodes,error,toggle,asCover,sample,setOnline,select,
    populate:(graphics=false)=>{
      const selected = machineTypes.filter(t=>defaultsToGraphic(t)===graphics);
      setHeight(graphics ? 20+164*Math.ceil(selected.length/8) : 16+224*Math.ceil(selected.length/4));
      setNodes(selected
      .map((type,i)=>graphics
        ? {...createCanvasNode(type, 12+188*(i%8),20+164*Math.floor(i/8),i+1),width:176,height:124}
        : createCanvasNode(type, 16+376*(i%4),16+224*Math.floor(i/4),i+1)));select(null)},
    resize:(width,height)=>setNodes(prev=>prev.map(n=>({...n,width,height})))};
  return <main className="canvas-workbench" style={{height:"100vh"}}>
    <ComponentPalette editable onDragStart={(e,type)=>e.dataTransfer.setData(CANVAS_DRAG_TYPE,type)} />
    <CanvasSurface document={canvas} editable={!preview} previewMode={preview} selectedNodeId={preview?null:id}
      runtimeControlsEnabled={!cover} iotRuntimeNodes={online === null || cover ? {} : runtime} onNodeChange={change} onCreateNode={create} onSelectNode={select} />
    <ComponentInspector node={nodes.find(n=>n.id===id)} canvasDocument={canvas}
      editable={!preview} onNodeChange={change} projectId="fixture" onValidationChange={validate} />
  </main>;
}
createRoot(document.getElementById("root")).render(<Workbench/>);
`;
const { outputFiles } = await build({
  stdin: { contents: fixture, resolveDir: fileURLToPath(new URL("../apps/web/src", import.meta.url)), loader: "tsx" },
  bundle: true, write: false, outfile: "fixture.js", platform: "browser", format: "esm", jsx: "automatic",
  define: { "import.meta.env": "{}", "process.env.NODE_ENV": '"production"' }, logLevel: "warning",
});
const browser = await chromium.launch({ headless: true,
  ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}) });
try {
  const page = await browser.newPage({ viewport:{width:2160,height:1024},locale:"zh-CN" });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  page.on("console",msg=>{if(msg.type()==="error") errors.push(msg.text().slice(0,240))});
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://127.0.0.1") return route.abort();
    if (url.pathname === "/") return route.fulfill({ contentType:"text/html",body:
      '<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>' });
    const file = outputFiles.find(f=>f.path.endsWith(url.pathname.slice(1)));
    return file ? route.fulfill({contentType:file.path.endsWith(".js")?"application/javascript":"text/css",body:file.text}) : route.fulfill({status:204});
  });
  await page.goto("http://127.0.0.1/");
  const button = name=>page.getByRole("button",{name,exact:true});
  const search = page.getByLabel("搜索组件");
  await button("工业设备").click();
  const items = page.locator(".is-equipment .palette-item");
  const panels = await items.count();
  assert.ok(panels>=36);
  await search.fill("THT");assert.ok(await items.count()>=2);
  await search.fill("AGV 充电");assert.ok(await items.count()>=1);
  await search.fill("");
  await button("工业图元").click();
  const graphics = await items.count();
  assert.ok(graphics>=44);
  const count = panels + graphics;
  const group = page.getByLabel("筛选工序");
  await group.click();
  await page.getByRole("option",{name:"流体工艺",exact:true}).click();
  assert.equal(await page.locator(".palette-fluid-tank").count(),1);
  assert.equal(await page.locator(".palette-convey-belt").count(),0);
  await group.click();
  await page.getByRole("option",{name:"全部工序",exact:true}).click();
  await search.fill("皮带 反转");
  assert.equal(await items.count(),1);
  await search.fill("");
  const canvas = page.locator(".canvas-surface");
  for(let i=0;i<count;i++) {
    if (i === graphics) await button("工业设备").click();
    const item = items.nth(i < graphics ? i : i - graphics);
    await item.evaluate(element => element.scrollIntoView({block:"center", behavior:"instant"}));
    // Send a second pointer movement inside the canvas so Chrome dispatches dragover before drop.
    await item.hover();
    await page.mouse.down();
    const box = await canvas.boundingBox();
    const x = box.x+box.width*(.2+(i%4)*.2), y = box.y+box.height*(1+2*Math.floor(i%12/4))/6;
    await page.mouse.move(x-8,y,{steps:5});
    await page.mouse.move(x,y);
    await page.mouse.up();
    await page.waitForFunction(n=>window.fixture.nodes.length===n,i+1).catch(err=>{
      throw new Error("Drag #"+(i+1)+" failed", {cause:err});
    });
    assert.ok(await page.locator(".machine-input input").count()>=2);
  }
  const ids=await page.evaluate(()=>fixture.nodes.map(n=>n.type));
  assert.equal(new Set(ids).size,count);
  const select = type=>page.evaluate(t=>fixture.select(fixture.nodes.find(n=>n.type===t).id),type);
  assert.equal(await canvas.locator('[data-display="graphic"]').count(),graphics);
  assert.equal(await canvas.locator('[data-display="graphic"] .machine-heading').count(),0);
  await select("convey-belt");
  const belt=canvas.locator('[aria-label="convey-belt 组件"]');
  await button("90°").click();await page.getByLabel("拉伸填满组件").check();
  assert.equal(await belt.locator("svg.machine-drawing").getAttribute("viewBox"),"0 0 112 160");
  assert.equal(await belt.locator("svg.machine-drawing").getAttribute("preserveAspectRatio"),"none");
  const speed=page.getByLabel("带速（负数反向）",{exact:true});
  await speed.fill("-1");await belt.getByRole("img",{name:/反向输送/}).waitFor();
  await speed.fill("0");await belt.getByRole("img",{name:/已停机/}).waitFor();
  assert.equal(await belt.locator("animate,animateTransform").count(),0);
  await select("act-stack-light");
  const lights=page.getByRole("group",{name:"亮灯码组合"});
  await lights.getByRole("button",{name:"红"}).click();
  assert.equal(await page.getByLabel("亮灯码",{exact:true}).inputValue(),"6");
  await select("stock-rack");
  await page.getByLabel("货位占用码",{exact:true}).fill("0");
  const rack=page.getByRole("group",{name:"货位占用码组合"});
  await rack.getByRole("button",{name:"12"}).click();
  assert.equal(await page.getByLabel("货位占用码",{exact:true}).inputValue(),"2048");
  await rack.getByRole("button",{name:"01"}).click();
  assert.equal(await page.getByLabel("货位占用码",{exact:true}).inputValue(),"2049");
  await select("transport-buffer");
  await page.getByLabel("已占层数",{exact:true}).fill("10");
  const buffer = page.locator('[aria-label="transport-buffer 组件"]');
  await buffer.getByText("已满载",{exact:true}).waitFor();
  await page.getByLabel("总层数",{exact:true}).fill("0");
  await page.waitForFunction(()=>!!fixture.error);
  assert.equal(await page.evaluate(()=>fixture.nodes.find(n=>n.type==="transport-buffer").props.values.capacity),10);
  await button("恢复参数").click();await page.waitForFunction(()=>!fixture.error);
  await button("仅设备与状态").click();assert.equal(await buffer.locator("dl").count(),0);
  await button("设备与指标").click();
  await select("agv-dock");
  const handshake = page.getByRole("group",{name:"交接信号组合"});
  const dock = page.locator('[aria-label="agv-dock 组件"]');
  await handshake.getByRole("button",{name:"完成"}).click();
  await dock.getByText("信号乱序").waitFor();
  await handshake.getByRole("button",{name:"接收"}).click();
  await dock.getByText("已完成",{exact:true}).waitFor();
  await select("smt-reflow");
  const oven = page.locator('[aria-label="smt-reflow 组件"]');
  await page.getByLabel("输送链速",{exact:true}).fill("0");
  await oven.getByText("输送停止").waitFor();
  assert.equal(await oven.locator("animate, animateTransform").count(),0);
  await page.getByLabel("输送链速",{exact:true}).fill("1200");
  await oven.getByText("过炉过快").waitFor();
  await select("assembly-servo-press");
  await page.getByLabel("使用 IoT 实时数据").check();
  await page.getByPlaceholder("例如 inletTemperature").fill("press");
  await page.waitForFunction(()=>!fixture.error && fixture.nodes.some(n=>n.iotBinding?.pointKey==="press"));
  await page.evaluate(()=>fixture.toggle(true));
  const press=page.locator('[aria-label="assembly-servo-press 组件"]');
  await press.getByText("压装力过高",{exact:true}).waitFor();
  await page.evaluate(()=>fixture.setOnline(null));await press.getByText(/等待 IoT 连接/).waitFor();
  assert.equal(await press.locator(".machine-node").count(),0);
  await page.evaluate(()=>fixture.asCover(true));await press.getByText(/排版值/).waitFor();
  assert.equal(await press.locator("animate, animateTransform").count(),0);
  await page.evaluate(()=>{fixture.asCover(false);fixture.setOnline(true)});await press.getByText("压装力过高",{exact:true}).waitFor();
  await page.evaluate(()=>fixture.sample(5));await press.getByText("包络内",{exact:true}).waitFor();
  await page.evaluate(()=>fixture.setOnline(false));await press.getByText(/IoT 连接已断开/).waitFor();
  assert.equal(await press.locator(".machine-node").count(),0);
  await page.setViewportSize({width:2160,height:2400});
  await page.evaluate(()=>{fixture.toggle(false);fixture.populate(true)});
  await page.waitForFunction(n=>document.querySelectorAll('.machine-node[data-display="graphic"]').length===n && !fixture.nodes.some(n=>n.iotBinding),graphics);
  if(process.env.GRAPHIC_PREVIEW) await canvas.screenshot({path:process.env.GRAPHIC_PREVIEW});
  await page.evaluate(()=>fixture.populate());
  await page.waitForFunction(()=>document.querySelectorAll(".machine-node").length===fixture.nodes.length&&!fixture.nodes.some(n=>n.iotBinding));
  assert.ok(await canvas.locator("animate, animateTransform").count()>0);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.waitForFunction(()=>!document.querySelector(".machine-node animate,.machine-node animateTransform"));
  if (process.env.MACHINE_PREVIEW) await canvas.screenshot({path:process.env.MACHINE_PREVIEW});
  const overflow = () => page.locator(".machine-node dd, .machine-heading strong, .machine-footer > *").evaluateAll(els=>els.filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.textContent));
  assert.deepEqual(await overflow(),[]);
  await page.evaluate(()=>fixture.resize(180,100));
  await page.waitForFunction(()=>document.querySelector(".canvas-node").style.width==="180px");
  assert.deepEqual(await overflow(),[]);
  assert.deepEqual(errors,[]);
  console.log("PASS",count,"dragged devices, rotation, stretch, bit controls, belt direction, palette filters, invalid draft isolation, restore, display switch, live data, disconnect, reduced motion, min size.");
} finally { await browser.close(); }
