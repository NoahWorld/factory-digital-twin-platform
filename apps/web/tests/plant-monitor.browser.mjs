import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web=createRequire(new URL("../package.json",import.meta.url));
const {build}=createRequire(web.resolve("vite"))("esbuild");
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const fixture=`
import {createRoot} from "react-dom/client";
import {NotificationProvider} from "./components/NotificationProvider";
import PlantLinesPage from "./plant-lines/PlantLinesPage";
import "./styles.css";
createRoot(document.getElementById("root")).render(<NotificationProvider>
  <PlantLinesPage route={{project:"sample"}} isAdmin={true} canCreate={true}/>
</NotificationProvider>);
`;
const {outputFiles}=await build({
  stdin:{contents:fixture,resolveDir:fileURLToPath(new URL("../src",import.meta.url)),loader:"tsx"},
  write:false,bundle:true,outfile:"fixture.js",platform:"browser",format:"esm",jsx:"automatic",
  define:{"import.meta.env":"{}","process.env.NODE_ENV":'"production"'},
});
const at="2026-12-25T10:11:12.123Z", end="2026-12-25T10:11:22.145Z";
const frame={id:"f",name:"车间",path:".Workshop",hasModel:false,controller:true,
  objects:[{id:"a",name:"Inlet",type:"Station",position:[1,2,3],parameters:[{key:"ProcTime",value:"15",unit:"s"}]},
    {id:"b",name:"Outlet",type:"Station",parameters:[{key:"ProcTime",value:"60",unit:"s"}]}],
  topology:{nodes:[{id:"a",x:0,y:0}],edges:[]}};
const project={id:"sample",name:"本地验证",version:2,status:"ready",frames:[frame],createdAt:at,fileName:"test.spp",projectRole:"owner"};
const runs=["empty","target","same"].map(id=>({id,projectId:"sample",version:2,frameId:"all",createdAt:at,
  status:"ready",seconds:3600,changes:[]}));
const point={frameId:"f",objectId:"a",kind:"state"};
const snapshots=[{at,source:"monitor",points:[{...point,value:"working"},{...point,kind:"count",value:11,quality:"bad"}]},
  {at:end,source:"monitor",points:[{...point,value:"failed"}]}];
const records=[{id:"two",from:at,to:end,count:2,source:"monitor"},{id:"one",from:at,to:at,count:1,source:"demo"}];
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
    const reply=json=>route.fulfill({json});
    if(path.endsWith("/sample"))return reply({project,versions:[project]});
    if(path.endsWith("/bindings"))return reply({revision:0,bindings:[]});
    if(path.endsWith("/runs/match")){
      const {changes}=req.postDataJSON();
      return reply({run:changes.length ? null : {...runs[2],result:{warnings:[],scopes:[{
        frameId:"f",seconds:3600,outputs:[{frameId:"f",objectId:"b",count:10}],
        dynamics:{step:1,channels:[{...point,points:[[0,"working"]]}]},
      }]}}});
    }
    if(path.endsWith("/runs"))return reply({runs});
    if(path.includes("/runs/")){
      const run=runs.find(r=>path.endsWith("/"+r.id));
      const scope={frameId:"f",seconds:3600,outputs:[{frameId:"f",objectId:"a",count:50},{frameId:"f",objectId:"b",count:10}]};
      if(run.id!=="empty")scope.dynamics={step:1,channels:[{...point,points:[[0,run.id==="target"?"blocked":"failed"],[100,"idle"]]}]};
      return reply({run:{...run,result:{warnings:[],scopes:[scope]}}});
    }
    if(path.endsWith("/monitor/records"))return reply({records});
    if(path.endsWith("/monitor/samples")){
      if(req.method()==="POST"){writes.push(req.postDataJSON());return reply({});}
      if(url.searchParams.get("source")==="demo")return reply({samples:[{...snapshots[0],source:"demo"}]});
      if(url.searchParams.get("source")!=="monitor")issues.push("missing live source");
      return reply(url.searchParams.has("from")?{samples:snapshots,truncated:true}:{samples:[snapshots[0]]});
    }
    return route.fulfill({status:204});
  });
  await page.goto("http://127.0.0.1/");
  const btn=name=>page.getByRole("button",{name,exact:true});
  const field=name=>page.getByLabel(name,{exact:true});
  const choose=async (name,index)=>{
    const control=page.getByRole("combobox",{name,exact:true});
    await control.click();
    const list=page.getByRole("listbox",{name,exact:true});
    await list.waitFor();
    const bounds=await list.evaluate(el=>{
      const r=el.getBoundingClientRect(), style=getComputedStyle(el);
      return {fits:r.left>=0 && r.right<=innerWidth+1 && r.top>=0 && r.bottom<=innerHeight+1 && el.scrollWidth<=el.clientWidth+1,
        bg:style.backgroundColor,fg:style.color};
    });
    assert.deepEqual(bounds,{fits:true,bg:"rgb(16, 35, 57)",fg:"rgb(237, 246, 255)"},name);
    await list.getByRole("option").nth(index).click();
    await list.waitFor({state:"hidden"});
  };
  const caption=()=>page.locator(".spp-object-reading");
  const value=page.locator(".spp-field input").first();
  await page.locator(".spp-speed").waitFor();
  await choose("回放倍速",4);
  assert.match(await field("回放倍速").innerText(),/^240×/);
  assert.equal(await page.locator(".spp-speed .ui-select-value").evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await value.fill("47");
  await btn("方案对比").click();
  await page.getByText(/未采集轨迹/).waitFor();
  await choose("计算状态",1);
  await choose("计算范围",1);
  await field("搜索计算记录").fill("target");
  await field("起始秒").fill("90");
  await field("结束秒").fill("450");
  await btn("回放此记录").click();
  await btn("暂停").click();
  assert.match(await caption().innerText(),/阻塞/);
  const slider=field("回放进度");
  assert.equal(await slider.getAttribute("min"),"90");
  assert.equal(await slider.getAttribute("max"),"450");
  const outlet=field("产出统计出口");
  assert.match(await outlet.innerText(),/出口合计/);
  assert.equal(await page.locator(".spp-output strong").innerText(),"60");
  await choose("产出统计出口",1);
  assert.equal(await page.locator(".spp-output strong").innerText(),"50");
  await choose("产出统计出口",0);
  assert.equal(await page.locator(".spp-working-count strong").innerText(),"0");
  await choose("回放倍速",4);
  assert.match(await field("回放倍速").innerText(),/^8×/);
  await slider.press("End");
  await page.waitForFunction(()=>document.querySelector(".spp-object-reading")?.textContent.includes("空闲"));
  await btn("退 1 秒").click();
  assert.equal(await slider.inputValue(),"449");
  await btn("数据绑定").click();
  await btn("新增绑定").click();
  await choose("数据源",0);
  await choose("目标对象",1);
  await choose("显示方式",0);
  await btn("取消").click();
  const download = page.waitForEvent("download");
  await btn("区间统计 CSV").click();
  assert.equal((await download).suggestedFilename(),"statistics-v2.csv");
  await page.locator(".spp-nodes button").filter({hasText:"Outlet"}).click();
  await btn("返回配置草稿").click();
  assert.equal(await value.inputValue(),"47");

  await btn("运行监控").click();
  await page.getByText(/已排除 1 个质量异常点位/).waitFor();
  assert.match(await caption().innerText(),/作业中/);
  assert.equal(await page.locator(".spp-working-count strong").innerText(),"1");
  assert.doesNotMatch(await caption().innerText(),/累计进入/);
  await btn("暂停画面").click();
  await btn("恢复监控").click();
  await choose("监控数据源",1);
  await page.getByText("模拟数据 · 非现场").waitFor();
  assert.equal(writes.length,0);
  const capture = page.waitForResponse(res=>res.url().endsWith("/monitor/samples"));
  await btn("录制演示到当前版本").click();
  await capture;
  await btn("停止录制").click();
  assert.ok(writes.length>0 && writes.every(s=>s.source==="demo" && s.version===2 && s.points.length===4));
  await choose("监控数据源",2);
  await choose("历史监控记录",1);
  await page.getByText(/记录已截断/).waitFor();
  await btn("下一帧").click();
  assert.match(await caption().innerText(),/故障/);
  await btn("上一帧").click();
  assert.match(await caption().innerText(),/作业中/);
  for (const [width,height] of [[1440,900],[1280,720],[1000,680]]) {
    await page.setViewportSize({width,height});
    const overflow = await page.evaluate(()=>[...document.querySelectorAll(".spp-screen,.spp-header,.spp-summary,.pm-line,.spp-bottom")]
      .filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>[el.className,el.clientWidth,el.scrollWidth]));
    assert.deepEqual(overflow,[]);
  }
  await choose("历史监控记录",2);
  await page.getByText(/1\/1 帧/).waitFor();
  assert.equal(await slider.count(),0);
  await btn("数字孪生").click();
  assert.equal(await value.inputValue(),"47");
  assert.equal(await page.locator("select").count(),0);
  assert.deepEqual(issues,[]);
  console.log("PASS 10 themed dropdowns and offline Plant UI: selected ID and clip, seeking, draft, real and demo isolation, recording opt-in, quality, truncated and single-frame histories");
} catch(err) {
  console.error((await page.locator("body").innerText()).slice(0,1200));
  throw err;
} finally {await browser.close();}
