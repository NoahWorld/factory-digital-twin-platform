import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { build } = createRequire(web.resolve("vite"))("esbuild");
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");

// Render all control views on an isolated, offline surface. No application writes or user session.
const fixture = `
import { createRoot } from "react-dom/client";
import { controls, controlSymbols } from "../../../shared/widgets/controls";
import { WidgetNode } from "./canvas/widgets/WidgetNode";
import { createCanvasNode } from "./canvas/types";
import { controlViews } from "./canvas/widgets/Controls";
import "./styles.css";
import "./canvas/widgets/widgets.css";

const types=Object.keys(controls);
const root=createRoot(document.getElementById("root"));
window.types=types;
window.views=Object.keys(controlViews);
window.icons=Object.keys(controlSymbols);
window.display=(mode="default",subset=types,data={})=>{
  const small=mode==="minimum", interactive=mode!=="still";
  root.render(subset.map(type=>{
    const node=createCanvasNode(type,0,0,1);
    if(small){node.width=336;node.height=226;}
    if(data[type]) node.props.rows=data[type];
    return <div style={{width:node.width,height:node.height}} key={type+mode} id={type} data-mode={mode}>
      <WidgetNode node={node} interactive={interactive}/>
    </div>;
  }));
};
window.display();
`;
const { outputFiles } = await build({
  stdin: { contents:fixture, resolveDir:fileURLToPath(new URL("../apps/web/src",import.meta.url)), loader:"tsx" },
  bundle:true, write:false, outfile:"fixture.js", platform:"browser", format:"esm", jsx:"automatic",
  define:{ "import.meta.env":"{}", "process.env.NODE_ENV":'"production"' }, logLevel:"warning",
});
const browser=await chromium.launch({headless:true,
  ...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
try {
  const page=await browser.newPage({viewport:{width:1470,height:1040},locale:"zh-CN"});
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  page.on("console",msg=>{if(msg.type()==="error") errors.push(msg.text().slice(0,240));});
  await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="http://127.0.0.1") return route.abort();
    if(url.pathname==="/") return route.fulfill({contentType:"text/html",body:
      '<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><style>body{height:auto!important;overflow:auto!important;background:#0b1628} #root{display:grid;grid-template-columns:repeat(3,1fr);align-items:start;gap:12px;padding:12px;height:auto!important;overflow:auto!important}</style><div id="root"></div><script type="module" src="/fixture.js"></script></html>'});
    const file=outputFiles.find(f=>f.path.endsWith(url.pathname.slice(1)));
    return file?route.fulfill({contentType:file.path.endsWith(".js")?"application/javascript":"text/css",body:file.text}):route.fulfill({status:204});
  });
  await page.goto("http://127.0.0.1/");
  await page.waitForFunction(()=>document.querySelectorAll(".wc-control").length===44);
  const {types,views,icons}=await page.evaluate(()=>({types,views,icons}));
  assert.deepEqual(types.slice().sort(),views.sort());
  assert.deepEqual(types.slice().sort(),icons.sort());
  const checkBounds=async()=>{
    const bad=await page.evaluate(()=>[...document.querySelectorAll(".wc-control")]
      .filter(el=>el.scrollWidth>el.clientWidth+2||el.clientHeight<120||!el.textContent.trim())
      .map(el=>[el.closest("[data-mode]").id,el.clientWidth,el.scrollWidth,el.clientHeight]));
    assert.deepEqual(bad,[]);
  };
  const display=async mode=>{
    await page.evaluate(mode=>window.display(mode),mode);
    await page.waitForFunction(mode=>document.querySelectorAll('[data-mode="'+mode+'"]').length===44,mode);
    await checkBounds();
  };
  await checkBounds();
  await display("minimum");
  await display("still");
  assert.equal(await page.locator(".general-widget[inert]").count(),44);
  assert.equal(await page.locator(".wc-news[data-static=true]").count(),1);
  console.log("PASS 44 control definitions, preview dimensions, minimum dimensions and static cover mode.");
  await display("active");

  const view=type=>page.locator("#"+type);
  const button=(type,name)=>view(type).getByRole("button",{name,exact:true});
  const click=(type,name)=>button(type,name).click();
  const input=(type,name)=>view(type).getByLabel(name,{exact:true});
  const expectText=async(type,text)=>assert.ok((await view(type).textContent()).includes(text),type+" expected "+text);
  const expectSelected=async(type,name)=>assert.equal(await button(type,name).getAttribute("aria-pressed"),"true",type);
  const test=async(type,run)=>{
    try {await run(type);console.log("PASS",type);}
    catch(e){console.error("FAILED",type,(await view(type).textContent()).slice(0,200));throw e;}
  };
  await test("text-entry",async t=>{
    const el=input(t,"工单编号");
    await el.fill("界".repeat(20));
    assert.equal(await el.inputValue(),"界".repeat(18));
    await click(t,"清空");assert.equal(await el.inputValue(),"");
  });
  await test("quantity-stepper",async t=>{
    await click(t,"接线端子增加一包");await expectText(t,"144");
  });
  await test("tuning-slider",async t=>{
    await input(t,"换气强度").press("End");await expectText(t,"+58 个百分点");
  });
  await test("star-review",async t=>{
    await click(t,"清晰度5星");await click(t,"易用性2星");await expectText(t,"3.7143");
  });
  await test("bulletin-roll",async t=>{
    await click(t,"下一页");await expectText(t,"培训");await click(t,"播放");
  });
  await test("text-diff",async t=>{
    await click(t,"工作日");await expectText(t,"周一");assert.ok(await view(t).locator("ins").count());
  });
  await test("task-countdown",async t=>{
    await click(t,"工具复核");await expectText(t,"00:00:45");
    await click(t,"开始");await expectText(t,"计时中");await click(t,"暂停");
  });
  await test("unit-converter",async t=>{
    await input(t,"英寸").fill("2");assert.equal(await input(t,"毫米").inputValue(),"50.8");
  });
  await test("code-lookup",async t=>{
    await input(t,"编码").fill("P-1002");await input(t,"编码").press("Enter");await expectText(t,"背板");
  });
  await test("phrase-builder",async t=>{
    await click(t,"二号线");await click(t,"可排产");await expectText(t,"二号线，可排产");
  });
  await test("quiz-card",async t=>{
    await view(t).locator(".wc-center").click();await expectText(t,"符合性验证");
    await click(t,"已掌握");await expectText(t,"待复习 2 题");
  });
  await test("lap-watch",async t=>{
    await click(t,"开始");await click(t,"分段");await click(t,"暂停");
    assert.equal(await view(t).locator(".wc-pick b").textContent(),"装配");
  });
  await test("branch-picker",async t=>{
    await input(t,"北区").check();await expectText(t,"3 / 5");
  });
  await test("shift-clock",async t=>{
    await input(t,"查询时刻").fill("23:30");assert.equal(await view(t).locator(".wc-summary strong").textContent(),"丙班");
  });
  await test("cascade-picker",async t=>{
    await click(t,"南区");await expectText(t,"南区 / 三号楼 / 培训室");
  });
  await test("facet-picker",async t=>{
    await click(t,"工具");await click(t,"缺货");await expectText(t,"1 / 4");await expectText(t,"批头");
  });
  await test("duplicate-check",async t=>{
    await input(t,"忽略大小写").uncheck();await expectText(t,"重复组数0");
  });
  await test("period-picker",async t=>{
    await click(t,"季");await expectText(t,"771");
  });
  await test("rank-picker",async t=>{
    await input(t,"保留并列").uncheck();assert.equal(await view(t).locator(".wc-card").count(),3);
  });
  await test("nearest-match",async t=>{
    await input(t,"目标值").fill("181");await click(t,"不小于");await expectText(t,"偏差 +39");
  });
  await test("limit-picker",async t=>{
    await input(t,"额度上限").fill("30");await view(t).locator("input[type=checkbox]").first().check();await expectText(t,"可用 2");
  });
  await test("matrix-lookup",async t=>{
    await click(t,"重型");await click(t,"长途");await expectText(t,"B-3");
  });
  await test("priority-order",async t=>{
    await click(t,"清点辅料上移");await expectText(t,"8 分后完成");
  });

  await test("service-desk",async t=>{
    await click(t,"紧急");assert.equal(await view(t).locator("details").count(),1);
    await view(t).locator("summary").click();await expectText(t,"识别率下降");
  });
  await test("approval-chain",async t=>{
    await click(t,"通过");await click(t,"退回上一步");await expectText(t,"已退回");
  });
  await test("stock-replenish",async t=>{
    await input(t,"计入在途").uncheck();await expectText(t,"6 包");
  });
  await test("duty-roster",async t=>{
    await input(t,"仅查看同班冲突").check();assert.equal(await view(t).locator(".wc-card").count(),1);
  });
  await test("option-vote",async t=>{
    await view(t).locator("button[aria-pressed]").first().click();await expectText(t,"合计 40 票");
    await click(t,"撤回试投");await expectText(t,"合计 39 票");
  });
  await test("budget-ledger",async t=>{
    await click(t,"结余优先");assert.equal(await view(t).locator("b").first().textContent(),"物料");
  });
  await test("staff-index",async t=>{
    await input(t,"团队检索").fill("发货");await expectText(t,"5102");
  });
  await test("receipt-check",async t=>{
    await click(t,"短收");await expectText(t,"120 / 125");
  });
  await test("risk-log",async t=>{
    await click(t,"发生概率");assert.equal(await view(t).locator("b").first().textContent(),"换型超时");
  });
  await test("decision-grid",async t=>{
    await input(t,"效率权重").press("End");await expectText(t,"95 分");
  });
  await test("expiry-list",async t=>{
    await input(t,"核查日期").fill("2026-10-14");await expectText(t,"逾期 2 天");
  });
  await test("tile-panel",async t=>{
    assert.equal(await view(t).locator(".wc-tile").count(),4);
    assert.equal(await view(t).locator(".wc-tile").first().evaluate(el=>el.style.gridColumn),"span 2");
  });
  await test("story-deck",async t=>{
    await click(t,"下一页");await expectText(t,"布局更新");
  });
  await test("popup-panel",async t=>{
    await view(t).locator(".wc-launch").first().click();await expectText(t,"北门");
    await page.keyboard.press("Escape");assert.equal(await view(t).getByRole("dialog").count(),0);
  });
  await test("directory-panel",async t=>{
    await click(t,"西门");await expectText(t,"员工通道");
  });
  await test("split-panel",async t=>{
    await input(t,"左栏占比").press("Home");await expectText(t,"20%");
  });
  await test("hotspot-panel",async t=>{
    await click(t,"出口");await expectText(t,"接驳车站");
  });
  await test("masonry-panel",async t=>{
    assert.equal(await view(t).locator("article").count(),4);
    assert.equal(await view(t).locator(".wc-masonry").evaluate(el=>getComputedStyle(el).columnWidth),"140px");
  });
  await test("page-spread",async t=>{
    await click(t,"下一页");await expectText(t,"开放范围");
  });
  await test("radial-panel",async t=>{
    await click(t,"发货");await expectText(t,"月台");await expectSelected(t,"发货");
  });
  await test("drawer-panel",async t=>{
    await view(t).locator("[aria-haspopup]").last().click();await expectText(t,"统一交接");await click(t,"关闭");
  });
  await page.evaluate(()=>display("edge",
    ["text-diff","hotspot-panel","branch-picker","shift-clock","nearest-match","unit-converter","stock-replenish","risk-log"],{
      "text-diff":[["文案","<script>","纯文本"]],
      "hotspot-panel":[["边界","0","0","起点"],["终点","100","100","边界值"]],
      "branch-picker":[["车间"],["车间/楼层/产线/工位/设备/节点"]],
      "shift-clock":[["异常","25:30","12:00"]],
      "nearest-match":[["负值","-1"]],
      "unit-converter":[["无效倍率","0"]],
      "stock-replenish":[["库存","10","1","0","0"]],
      "risk-log":[["一项","0","0","无"]],
    }));
  await page.waitForFunction(()=>document.querySelectorAll('[data-mode="edge"]').length===8);
  await checkBounds();
  await expectText("text-diff","<script>");
  await expectText("shift-clock","不同的 HH:mm 时刻");
  await expectText("unit-converter","倍率须大于 0");
  await expectText("stock-replenish","包装数须为正");
  await input("branch-picker","车间").check();await expectText("branch-picker","2 / 2");
  await click("hotspot-panel","终点");await expectText("hotspot-panel","边界值");
  await input("nearest-match","目标值").fill("1");await click("nearest-match","不小于");
  await expectText("nearest-match","没有可匹配的规格");
  assert.doesNotMatch(await page.locator("#root").innerText(),/NaN|undefined|Infinity/);
  assert.deepEqual(errors,[]);
  console.log("PASS content, selection, team and layout control interactions.");
} finally {
  await browser.close();
}
