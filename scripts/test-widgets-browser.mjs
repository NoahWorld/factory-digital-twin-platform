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

import "./styles.css";
import "./theme/theme-palette.css";

function Workbench() {
  const [nodes, setNodes] = useState([]);
  const [id, select] = useState(null);
  const [preview, toggle] = useState(false);
  const [cover, asCover] = useState(false);
  const [error, validate] = useState(null);
  const canvas = {projectId:"fixture",width:1520,height:680,revision:0,theme:canvasThemePresets["deep-blue"],nodes};
  const change = next => setNodes(prev => prev.map(n => n.id === next.id ? next : n));
  const create = (type,x,y) => {
    const node = createCanvasNode(type,x,y,nodes.length+1);
    setNodes(prev=>[...prev,node]);
    select(node.id);
  };
  window.fixture = {nodes, error, toggle, asCover, select,
    show: (list) => {
      setNodes(list.map(([type,x,y,group],i) => {
        const n = createCanvasNode(type,x,y,i+1);
        if (group) n.props.group = group;
        return n;
      }));
      select(null);
    }};
  return <main className="canvas-workbench" style={{height:"100vh"}}>
    <ComponentPalette editable onDragStart={(e,type)=>e.dataTransfer.setData(CANVAS_DRAG_TYPE,type)} />
    <CanvasSurface document={canvas} editable={!preview} previewMode={preview} selectedNodeId={preview?null:id}
      runtimeControlsEnabled={!cover} onNodeChange={change} onCreateNode={create} onSelectNode={select} />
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
  const canvas = page.locator(".canvas-surface");
  const view = type => canvas.locator('[aria-label="'+type+' 组件"]');
  const items = page.locator(".palette-item");
  const box = await canvas.boundingBox();
  const shapes = ["ellipse","triangle","diamond","hexagon","trapezoid","block-arrow"];
  const accents = ["light-divider","focus-corners","pulse-marker","wave-bars"];
  let placed = 0;
  for (const [label, types] of [["基础图形", shapes],["界面点缀", accents]]) {
    await button(label).click();
    for (const type of types) {
      const x = shapes.includes(type) ? (placed+.5)/6 : (placed-6+.5)/4;
      const y = shapes.includes(type) ? .26 : .7;
      await page.locator(".palette-item.palette-"+type).dragTo(canvas,{targetPosition:{x:box.width*x,y:box.height*y}});
      await page.waitForFunction(n=>fixture.nodes.length===n, ++placed);
      await view(type).locator(shapes.includes(type) ? "svg.shape-node-content path" : ".decoration-accent").waitFor();
    }
  }
  const selectNode = async type => page.evaluate(t=>fixture.select(fixture.nodes.find(n=>n.type===t).id),type);
  const arrow = view("block-arrow").locator("svg.shape-node-content path");
  const right = await arrow.getAttribute("d");
  await selectNode("block-arrow");
  await button("向左").click();
  const left = await arrow.getAttribute("d");
  assert.notEqual(left,right);
  await page.getByLabel("箭杆粗细").press("End");
  await page.waitForFunction(()=>fixture.nodes.find(n=>n.type==="block-arrow").props.ratio===90);
  assert.notEqual(await arrow.getAttribute("d"),left);
  await page.getByLabel("仅显示轮廓").check();
  assert.equal(await arrow.getAttribute("fill"),"none");
  await page.getByLabel("边框宽度",{exact:true}).fill("0");
  await page.waitForFunction(()=>fixture.error?.includes("轮廓"));
  assert.equal(await arrow.getAttribute("stroke-width"),"2");
  await page.getByLabel("边框宽度",{exact:true}).fill("3");
  await selectNode("hexagon");
  await button("纵向").click();
  await page.getByLabel("两端削角占比").press("Home");
  await page.waitForFunction(()=>fixture.nodes.find(n=>n.type==="hexagon").props.ratio===10);
  await selectNode("pulse-marker");
  await page.getByLabel("整体透明度",{exact:true}).fill("0.55");
  await page.waitForFunction(()=>fixture.nodes.find(n=>n.type==="pulse-marker").props.opacity===.55);
  await page.evaluate(()=>fixture.toggle(true));
  await page.emulateMedia({reducedMotion:"no-preference"});
  for (const t of accents) {
    await page.waitForFunction(t=>document.querySelector(".decoration-"+t).getAnimations({subtree:true}).length>0,t);
  }
  if (process.env.SHAPE_SCREENSHOT) await canvas.screenshot({path:process.env.SHAPE_SCREENSHOT});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.waitForFunction(()=>[...document.querySelectorAll(".decoration-accent")].every(e=>e.getAnimations({subtree:true}).length===0));
  assert.equal(await arrow.getAttribute("fill"),"none");
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.evaluate(()=>{fixture.toggle(false);fixture.show([])});
  await page.waitForFunction(()=>fixture.nodes.length===0);
  console.log("PASS 6 shapes and 4 accents, drag, direction, ratio, outline, invalid input, preview and reduced motion.");
  await button("界面点缀").click();
  assert.equal(await items.count(),40);
  const purpose = page.getByLabel("筛选点缀用途");
  const families = [
    ["标题与分区",["crown-beam","tab-index","bracket-pair","title-wings","ribbon-tag","side-spine","chapter-rail"]],
    ["边框与标记",["calibration-frame","target-lock","callout-elbow","comet-frame","beacon-pin","orbit-base","hazard-band"]],
    ["氛围背景",["digital-rain","prism-field","bubble-lift","aurora-mist","contour-field","honeycomb-field","orbit-links"]]
  ];
  let accentCount = 0;
  for (const [family,types] of families) {
    await purpose.click();
    await page.getByRole("option",{name:family,exact:true}).click();
    for (const type of types) {
      const x = (accentCount % 7 + .5)/7, y = (Math.floor(accentCount/7) + .5)/3;
      await page.locator(".palette-item.palette-"+type).dragTo(canvas,{targetPosition:{x:box.width*x,y:box.height*y}});
      await page.waitForFunction(n=>fixture.nodes.length===n, ++accentCount);
      await view(type).locator(".decoration-accent > *").first().waitFor({state:"attached"});
    }
  }
  await search.fill("极光");
  assert.equal(await items.count(),1);
  await search.fill("");
  await button("基础图形").click();
  await button("界面点缀").click();
  assert.equal(await purpose.innerText(),"全部点缀");
  await page.evaluate(()=>fixture.toggle(true));
  await page.waitForFunction(n=>{
    const accents = document.querySelectorAll(".decoration-accent");
    return accents.length===n && [...accents].every(el=>el.getAnimations({subtree:true}).length>0);
  },accentCount);
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.waitForFunction(()=>[...document.querySelectorAll(".decoration-accent")].every(el=>!el.getAnimations({subtree:true}).length));
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.evaluate(()=>{fixture.toggle(false);fixture.show([])});
  await page.waitForFunction(()=>fixture.nodes.length===0);
  console.log("PASS 21 dashboard accents, purpose filter, search, drag, preview and reduced motion.");
  let total = 0;
  for (const [category,count] of [["分析图表",6],["业务协作",5],["交互工具",5],["联动筛选",4]]) {
    await button(category).click();
    assert.equal(await items.count(),count);
    for (let i=0; i<count; ++i) {
      await items.nth(i).dragTo(canvas,{targetPosition:{x:box.width*0.45,y:box.height*0.35}});
      await page.waitForFunction(n=>fixture.nodes.length===n, ++total);
      await page.locator(".wg-editor").waitFor();
    }
  }
  assert.equal(new Set(await page.evaluate(()=>fixture.nodes.map(n=>n.type))).size,20);
  assert.equal(await canvas.locator(".general-widget[inert]").count(),20);
  await search.fill("日期范围");
  assert.equal(await items.count(),1);
  await search.fill("");
  const show=async (list,preview=true)=>{
    await page.evaluate(args=>{fixture.show(args.list); fixture.toggle(args.preview)}, {list,preview});
    await page.waitForFunction(t=>fixture.nodes[0].type===t,list[0][0]);
    await view(list[0][0]).waitFor();
  };
  // Verify the extended library through real editor nodes. Batch by category to avoid a giant test canvas.
  await button("全部").click();
  const paletteKinds = await items.evaluateAll(buttons => buttons.map(b =>
    [...b.classList].find(c=>c.startsWith("palette-") && c!=="palette-item").slice(8)));
  assert.equal(new Set(paletteKinds).size, paletteKinds.length);
  assert.ok(paletteKinds.filter(t=>t!=="scene-3d"&&t!=="model-3d").length>=341);
  await button("界面点缀").click();
  const ornaments = await items.count();
  assert.ok(paletteKinds.filter(t=>t!=="scene-3d" && t!=="model-3d").length - ornaments >= 301);
  for (const [group,size] of [["基础图形",18],["连线与流程",12],["专业图表",24],["数据仪表",15],
      ["内容控件",12],["选择与筛查",11],["团队协作",11],["容器布局",11],["地图与空间",10],["生产管理",12],
      ["生产排程",9],["仓储物流",8],["能源成本",8],["质量工程",8],["设备维护",7]]) {
    await button(group).click();
    assert.equal(await items.count(),size,group);
    const names = await items.evaluateAll(buttons=>buttons.map(b=>[...b.classList].find(c=>c!=="palette-item").slice(8)));
    for (const type of names.filter(t=>!["process-pipe","circle","rectangle"].includes(t))) {
      await show([[type,16,16]]);
      const rendered = view(type);
      await rendered.locator(type==="dashboard-embed" ? ".board-embed" : ".general-widget, .shape-node-content").first().waitFor();
      assert.equal(await rendered.getByRole("alert").count(),0,type);
      assert.doesNotMatch(await rendered.innerText(),/Infinity|NaN|undefined/,type);
    }
  }
  await show([["regular-polygon",20,20]],false);
  await selectNode("regular-polygon");
  const polygon = view("regular-polygon").locator("path");
  await page.getByLabel("边数",{exact:true}).press("Home");
  await page.waitForFunction(()=>fixture.nodes[0].props.ratio===10);
  assert.equal((await polygon.getAttribute("d")).split(" L ").length,5);
  await show([["bezier-link",20,20]],false);
  await selectNode("bezier-link");
  assert.equal(await page.getByLabel("仅显示轮廓").count(),0);
  await page.getByLabel("曲线张力",{exact:true}).press("End");
  assert.equal(await view("bezier-link").locator("path").getAttribute("fill"),"none");
  await show([["oee-breakdown",20,20]],false);
  await selectNode("oee-breakdown");
  await view("oee-breakdown").getByText("78.47%",{exact:true}).waitFor();
  await page.getByLabel("良品",{exact:true}).fill("1440");
  await view("oee-breakdown").getByText("50%",{exact:true}).waitFor();
  await show([["lot-history",20,20]]);
  await view("lot-history").getByLabel("选择批次",{exact:true}).click();
  await page.getByRole("option",{name:"B125",exact:true}).click();
  await view("lot-history").getByText("返修").waitFor();
  await show([["line-constraint",20,20]]);
  await view("line-constraint").getByText("瓶颈 · 112.5",{exact:true}).waitFor();
  await show([["trail-replay",20,20]]);
  await view("trail-replay").getByLabel("查看轨迹位置",{exact:true}).press("Home");
  await view("trail-replay").getByText("装货 · 累计 0 m").waitFor();
  await show([["geo-fence",20,20]]);
  await view("geo-fence").getByLabel("选择位置",{exact:true}).click();
  await page.getByRole("option",{name:"小车C",exact:true}).click();
  assert.match(await view("geo-fence").innerText(),/越界 1.39 m/);
  await show([["job-dispatch",20,20]]);
  const queue=view("job-dispatch");
  await queue.getByText("39 分",{exact:true}).waitFor();
  await queue.getByRole("button",{name:"早交期"}).click();
  await queue.getByText("1 分",{exact:true}).waitFor();
  await show([["kit-coverage",20,20]]);
  const kit=view("kit-coverage");
  await kit.getByRole("spinbutton").fill("160");
  await kit.getByText("120",{exact:true}).first().waitFor();
  await show([["pallet-layer",20,20]]);
  const layer=view("pallet-layer");
  await layer.getByText("24 箱",{exact:true}).waitFor();
  await layer.getByRole("button",{name:"加长箱"}).click();
  await layer.getByText("6 箱",{exact:true}).waitFor();
  console.log("PASS extended palette, shape parameters, data views, dispatch, kits and pallet layout.");
  await show([["task-gantt",20,20],["date-filter",630,20]],false);
  await view("task-gantt").click();
  const field = name=>page.getByLabel(name,{exact:true});
  await field("组件标题").fill("活动排期");
  await field("联动分组").fill("读书会");
  await field("进度（%）").fill("101");
  await page.waitForFunction(()=>fixture.error?.includes("100"));
  assert.equal(await page.evaluate(()=>fixture.nodes[0].props.rows[0][3]),"100");
  await field("进度（%）").fill("23");
  await page.waitForFunction(()=>fixture.error===null);
  await page.locator(".wg-batch summary").click();
  const paste = field("粘贴数据");
  await button("载入现有数据").click();
  assert.match(await paste.inputValue(),/需求访谈,2026-09-03,2026-09-06,23/);
  await button("清空输入").click();
  assert.equal(await paste.inputValue(),"");
  await paste.fill("坏数据,2026-05-08,2026-05-01,20");
  await button("应用数据").click();
  await page.locator(".wg-batch [role=alert]").waitFor();
  assert.equal(await page.evaluate(()=>fixture.nodes[0].props.rows[0][3]),"23");
  await paste.fill("任务\t开始日期\t结束日期\t进度（%）\n布展\t2026-05-01\t2026-05-09\t35\n试运行\t2026-05-10\t2026-05-11\t0");
  await button("应用数据").click();
  await page.waitForFunction(()=>fixture.nodes[0].props.rows.length===2);
  await button("下移").click();
  assert.match(await field("选择数据行").innerText(),/^2 · 布展/);
  await button("删除行").click();
  await button("新增行").click();
  await field("任务").fill("撤展");
  await field("开始日期").fill("2026-05-12");
  await field("结束日期").fill("2026-05-14");
  await page.waitForFunction(()=>!fixture.error && fixture.nodes[0].props.rows[1][0]==="撤展");
  await view("date-filter").click();
  await field("联动分组").fill("读书会");
  await page.locator(".wg-help").getByText(/活动排期/).waitFor();
  await page.evaluate(()=>fixture.toggle(true));
  await field("日期范围起点").fill("2026-05-11");
  await field("日期范围终点").fill("2026-05-11");
  assert.equal(await view("task-gantt").locator(".ws-gantt-line[aria-label]").count(),1);
  assert.match(await view("task-gantt").innerText(), /试运行/);
  await field("日期范围起点").fill("2026-05-13");
  await view("date-filter").getByText("起点不能大于终点").waitFor();
  assert.equal(await view("task-gantt").locator(".ws-gantt-line[aria-label]").count(),2);

  await show([["date-filter",20,16],["agenda-calendar",20,144],["task-gantt",640,144]]);
  await field("日期范围起点").fill("2026-09-08");
  await field("日期范围终点").fill("2026-09-16");
  assert.match(await view("agenda-calendar").innerText(),/3 \/ 8 条/);
  assert.equal(await view("task-gantt").locator(".ws-gantt-line[aria-label]").count(),3);

  await show([["category-tabs",15,12],["keyword-filter",515,12],["number-filter",874,12],
    ["scatter-plot",15,140],["task-board",500,140,"独立组"]]);
  const scatter = view("scatter-plot");
  const tabs = view("category-tabs");
  await tabs.getByRole("button",{name:"室内"}).click();
  assert.match(await scatter.innerText(),/6 \/ 12 条/);
  await field("数值区间起点").fill("12");
  assert.match(await scatter.innerText(),/2 \/ 12 条/);
  await field("关键词筛选").fill("插花");
  assert.match(await scatter.innerText(),/1 \/ 12 条/);
  assert.ok(await view("task-board").locator(".ws-task").count()>1);
  await field("关键词筛选").fill("没有的项目");
  await scatter.getByText("没有符合筛选条件的数据").waitFor();
  await page.evaluate(()=>fixture.toggle(false));
  await canvas.locator(".general-widget[inert]").first().waitFor();
  await page.evaluate(()=>fixture.toggle(true));
  await page.waitForFunction(()=>!document.querySelector(".general-widget[inert]"));
  assert.equal(await field("关键词筛选").inputValue(),"");
  assert.match(await scatter.innerText(),/12 条/);
  await show([["keyword-filter",20,16],["seat-map",20,145],["checklist",545,145],["tree-table",988,145]]);
  const seats=view("seat-map");
  assert.ok(await seats.locator(".wi-seat[data-occupied=true]").first().isDisabled());
  await seats.locator(".wi-seat").first().click();
  const pending=view("checklist").locator("input[type=checkbox]").last();
  await pending.check();
  await field("关键词筛选").fill("不匹配");
  await seats.getByText("没有符合筛选条件的数据").waitFor();
  await view("keyword-filter").getByRole("button",{name:"重置"}).click();
  await seats.getByText("已选 1 座").waitFor();
  assert.ok(await pending.isChecked());
  await view("tree-table").locator("button[aria-expanded]").first().click();
  assert.equal(await view("tree-table").locator("button[aria-expanded=false]").count(),1);
  await page.evaluate(()=>fixture.asCover(true));
  await canvas.locator(".general-widget[inert]").first().waitFor();
  assert.equal(await canvas.locator(".general-widget:not([inert])").count(),0);
  assert.deepEqual(errors,[]);
  console.log("PASS 20 palette drags, inspector, paste rollback, row edits, linked filters, group isolation, preview state, cover mode.");
} finally {
  await browser.close();
}
