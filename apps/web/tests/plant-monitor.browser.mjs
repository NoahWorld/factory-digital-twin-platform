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
  <PlantLinesPage route={location.search ? {} : {project:"sample"}} isAdmin={true} canCreate={true}/>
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
    {id:"m",name:"Meter0",type:"Display",parameters:[]},
    {id:"b",name:"Outlet",type:"Station",parameters:[{key:"ProcTime",value:"60",unit:"s"}]}],
  topology:{nodes:[{id:"a",x:0,y:0},{id:"b",x:10,y:0}],edges:[{from:"a",to:"b"}]}};
const project={id:"sample",name:"本地验证",version:2,status:"ready",frames:[frame],createdAt:at,fileName:"test.spp",projectRole:"owner"};
const runs=["empty","target","same"].map(id=>({id,projectId:"sample",version:2,frameId:"all",createdAt:at,
  status:"ready",revision:1,seconds:3600,changes:[]}));
const point={frameId:"f",objectId:"a",kind:"state"};
const snapshots=[{at,source:"monitor",points:[{...point,value:"working"},{...point,kind:"count",value:11,quality:"bad"}]},
  {at:end,source:"monitor",points:[{...point,value:"failed"}]}];
const records=[{id:"two",from:at,to:end,count:2,source:"monitor"},{id:"one",from:at,to:at,count:1,source:"demo"}];
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
const page=await browser.newPage({viewport:{width:1440,height:900},locale:"zh-CN"});
const issues=[],writes=[],submissions=[];
let liveRun,sendSample;
let samplesRequested=0;
const saves=[];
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
    if(path==="/samples/Bottling-V2.spp" || path==="/samples/SMT-Flex.spp")return route.fulfill({
      path:fileURLToPath(new URL("../public"+path,import.meta.url)),
    });
    if(path==="/api/v1/plant-projects"){
      if(req.method()==="GET")return reply({projects:[]});
      assert.equal(req.method(),"POST");
      assert.match(req.headers()["content-type"],/^multipart\/form-data/);
      return reply({project});
    }
    if(path.endsWith("/sample"))return reply({project,versions:[project]});
    if(path.endsWith("/bindings"))return reply({revision:0,bindings:[]});
    if(path.endsWith("/runs/empty/name")){
      assert.equal(req.method(),"PUT");
      assert.deepEqual(req.postDataJSON(),{name:"灌装标准工况",revision:1});
      const item=runs.find(r=>r.id==="empty");
      Object.assign(item,{name:"灌装标准工况",revision:2});
      return reply(item);
    }
    if(path.endsWith("/runs/quick") && req.method()==="DELETE"){
      assert.equal(url.searchParams.get("revision"),"1");
      runs.splice(runs.findIndex(r=>r.id==="quick"),1);
      return reply({id:"quick",deleted:true});
    }
    if(path.endsWith("/runs/match")){
      const {changes}=req.postDataJSON();
      return reply({run:changes.length ? null : {...runs[2],result:{warnings:[],scopes:[{
        frameId:"f",seconds:3600,outputs:[{frameId:"f",objectId:"b",count:10}],
        dynamics:{step:1,channels:[{...point,points:[[0,"working"]]}]},
      }]}}});
    }
    if(path.endsWith("/runs") && req.method()==="POST"){
      const body=req.postDataJSON();
      submissions.push(body);
      const run={...runs[2],...body,saved:false,id:body.live?(submissions.length===2?"live":"live-next"):"quick"};
      if(body.live){
        liveRun={...run,status:"processing",clockRevision:0,clockApplied:0,paused:false};
        return reply({run:liveRun});
      }
      return reply({run:{...run,result:{warnings:[],scopes:[{frameId:"f",seconds:body.seconds,outputs:[],
        dynamics:{step:1,channels:[{...point,objectId:"m",kind:"display",points:[[0,12],[100,52]]},{...point,points:[[0,"blocked"]]},{...point,objectId:"b",points:[[0,"failed"]]}]}}]}}});
    }
    if(path.endsWith("/save")){
      const id=path.split("/").at(-2);
      assert.equal(req.method(),"POST");
      assert.deepEqual(req.postDataJSON(),{});
      saves.push(id);
      if(id==="live")liveRun.saved=true;
      runs.push({...runs[2],id,saved:true,changes:submissions.at(-1).changes});
      return reply({id,saved:true});
    }
    if(path.endsWith("/runs")){
      const previews=url.searchParams.get("includeDrafts")==="true" && liveRun?.status==="ready" && !liveRun.saved;
      return reply({runs:previews?[{...liveRun,result:undefined},...runs]:runs});
    }
    if(path.endsWith("/clock")){
      const {revision,speed,paused}=req.postDataJSON();
      assert.equal(revision,liveRun.clockRevision);
      liveRun={...liveRun,speed,paused,clockRevision:revision+1,clockApplied:revision+1};
      return reply({run:liveRun});
    }
    if(path.endsWith("/runs/live-next/cancel")){
      assert.equal(req.method(),"POST");
      liveRun={...liveRun,status:"failed",stage:"cancelled",message:"实时计算已停止"};
      return reply({run:liveRun});
    }
    if(path.endsWith("/runs/live")||path.endsWith("/runs/live-next"))return reply({run:liveRun});
    if(path.includes("/runs/")){
      const run=runs.find(r=>path.endsWith("/"+r.id));
      const scope={frameId:"f",seconds:3600,outputs:[{frameId:"f",objectId:"a",count:50},{frameId:"f",objectId:"b",count:10}]};
      if(run.id!=="empty")scope.dynamics={step:1,channels:[{...point,kind:"count",points:[[0,0],[60,21],[120,60]]},{...point,points:[[0,run.id==="target"?"blocked":"failed"],[100,"idle"]]}]};
      return reply({run:{...run,result:{warnings:[],scopes:[scope]}}});
    }
    if(path.endsWith("/monitor/records"))return reply({records});
    if(path.endsWith("/monitor/samples")){
      samplesRequested++;
      if(req.method()==="POST"){writes.push(req.postDataJSON());return reply({});}
      if(url.searchParams.get("source")==="demo")return reply({samples:[{...snapshots[0],source:"demo"}]});
      if(url.searchParams.get("source")!=="monitor")issues.push("missing live source");
      return reply(url.searchParams.has("from")?{samples:snapshots,truncated:true}:{samples:[snapshots[0]]});
    }
    return route.fulfill({status:204});
  });
  await page.routeWebSocket("**/*",ws=>{
    assert.equal(new URL(ws.url()).pathname,"/api/v1/plant-live");
    sendSample=(sequence,seconds)=>ws.send(JSON.stringify({type:"snapshot",runId:liveRun.id,attempt:1,sequence,
      scope:{frameId:"f",seconds,outputs:[{frameId:"f",objectId:"b",count:sequence}],
        dynamics:{step:1,channels:[{...point,objectId:"m",kind:"display",points:[[0,7],[5,21]]},{...point,points:[[0,"working"],[3,"blocked"]]},
          {...point,objectId:"b",kind:"count",points:sequence===1?[[0,0],[5,1]]:[[0,0],[5,1],[10,2]]}]},
        replay:{step:1,tracks:[{id:1,points:[[0,2,"f","a"],[2,seconds,"f","b"]]}]}}}));
    sendSample(1,5);
  });
  for(const name of ["水果灌装线","SMT Flex 返修复检线"]) {
    await page.goto("http://127.0.0.1/?projects");
    await page.locator("article").filter({hasText:name}).getByRole("button",{name:/使用示例/}).click();
    assert.equal(await page.getByLabel("项目名称").inputValue(),name);
    await page.getByRole("button",{name:"创建并解析"}).click();
    await page.waitForURL(/#.*sample/);
  }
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
    if(name==="回放倍速"){
      assert.ok(await list.evaluate(el=>el.scrollHeight<=el.clientHeight+1 &&
        [...el.querySelectorAll('[role="option"] > span:first-child')].every(label=>
          label.clientHeight<=Math.ceil(parseFloat(getComputedStyle(label).lineHeight)) &&
          label.scrollWidth<=label.clientWidth+1)), "all speeds fit on single lines");
    }
    await list.getByRole("option").nth(index).click();
    await list.waitFor({state:"hidden"});
  };
  const caption=()=>page.locator(".spp-object-reading");
  const value=page.locator(".spp-field input").first();
  await page.locator(".spp-speed").waitFor();
  assert.equal(await field("模型版本").count(),0);
  assert.equal(await btn("上传新版本").count(),0);
  assert.equal(await btn("刷新项目").count(),1);
  assert.equal(await page.locator(".spp-actions input[type=file]").count(),0);
  const actions=page.getByRole("group",{name:"仿真计算"});
  assert.deepEqual(await actions.getByRole("button").allTextContents(),["快速计算","实时计算"]);
  assert.equal(await page.locator(".spp-tools").getByText(/实时仿真|实时计算/).count(),0);
  assert.equal(await page.locator(".spp-bottom").getByRole("group",{name:"仿真计算"}).count(),1);
  await choose("回放倍速",7);
  assert.match(await field("回放倍速").innerText(),/^240×/);
  assert.equal(await page.locator(".spp-speed .ui-select-value").evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  // At 240× the first ten seconds of the sample clip pass in just 42 ms.
  await choose("回放倍速",1);
  await value.fill("47");
  await btn("方案对比").click();
  await page.getByText(/未采集轨迹/).waitFor();
  await page.getByText(/本次缺少完整设备状态采样/).waitFor();
  await btn("筛选").click();
  await choose("计算状态",1);
  await choose("计算范围",1);
  await field("搜索计算记录").fill("target");
  const times=page.getByRole("region",{name:"可调设备时长"});
  await times.getByRole("img",{name:/Inlet.*阻塞 100 s/}).waitFor();
  await times.getByText("未采集",{exact:true}).waitFor();
  assert.ok(await times.getByRole("img").evaluate(el=>el.clientHeight===el.firstElementChild.clientHeight));
  await btn("阻塞时长 ↕").click();
  assert.equal(await btn("阻塞时长 ↓").getAttribute("aria-pressed"),"true");
  await choose("对照记录",2);
  await times.getByText("+100 s",{exact:true}).waitFor();
  await times.getByRole("button",{name:/Inlet/}).click();
  assert.match(await times.locator("tbody").innerText(),/3,500 s/);
  await btn("出口明细").click();
  await page.getByText("出口计数点").waitFor();
  await btn("设备时长").click();
  await btn("回放区间").click();
  await field("起始秒").fill("90");
  await field("结束秒").fill("450");
  await btn("回放此记录").click();
  await btn("暂停").click();
  assert.match(await caption().innerText(),/阻塞/);
  const deviceRow=page.locator(".spp-device-reading");
  await btn("设备 1").waitFor();
  assert.equal(await deviceRow.count(),1);
  assert.equal(await deviceRow.locator("b").count(),1);
  assert.deepEqual(await deviceRow.locator("output").allTextContents(),["阻塞","21"]);
  assert.equal(await deviceRow.locator(".spp-trend").count(),1);
  await field("筛选运行数据").fill("累计进入");
  assert.deepEqual(await deviceRow.locator("output").allTextContents(),["阻塞","21"]);
  await field("筛选运行数据").fill("");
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

  assert.equal(await btn("仿真推演").count(),0);
  await btn("修改 1 项").click();
  await page.getByText("本次修改 · 1").waitFor();
  await btn("设备参数").click();
  await btn("运行监控").click();
  await btn("返回数字孪生").waitFor();
  assert.equal(samplesRequested,0);
  await btn("现场点位").click();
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
  await field("设置仿真时长").waitFor();
  await choose("回放倍速",3);
  await btn("快速计算").click();
  await btn("暂停动画").waitFor();
  await page.getByText("未保存",{exact:true}).waitFor();
  assert.deepEqual(saves,[]);
  await btn("保存结果").click();
  await page.getByText("已保存",{exact:true}).waitFor();
  assert.deepEqual(saves,["quick"]);
  assert.equal(await btn("保存结果").count(),0);
  assert.match(await field("回放倍速").innerText(),/^4×/);
  await page.waitForFunction(()=>Number(document.querySelector('[aria-label="回放进度"]')?.value)>0);
  const meter=page.locator(".spp-line-meters output");
  const beforeMonitor=+await slider.inputValue();
  await btn("运行监控").click();
  await btn("暂停").click();
  assert.equal(await meter.innerText(),"12");
  assert.match(await page.locator(".spp-device-reading").first().innerText(),/阻塞/);
  assert.ok(+await slider.inputValue()>=beforeMonitor);
  await slider.press("End");
  await page.waitForFunction(()=>document.querySelector(".spp-line-meters output")?.textContent==="52");
  await slider.press("Home");
  await btn("进 1 秒").click();
  const paused=await slider.inputValue();
  assert.equal(+paused,1);
  assert.equal(await meter.innerText(),"12");
  await btn("数字孪生").click();
  assert.equal(await slider.inputValue(),paused);
  await btn("定位阻塞设备 1").click();
  await btn("播放动画").waitFor();
  const trace=page.getByRole("region",{name:"阻塞设备定位"});
  await trace.waitFor();
  assert.match(await trace.innerText(),/Inlet/);
  await trace.getByRole("button",{name:/Outlet.*故障/}).click();
  assert.match(await page.locator(".spp-machine h3").innerText(),/Outlet/);
  await btn("定位故障设备 1").click();
  await page.getByRole("region",{name:"故障设备定位"}).waitFor();
  await btn("收起").click();
  for(const width of [1440,1241,461,320]){
    await page.setViewportSize({width,height:860});
    if(width===320) await choose("回放倍速",3);
    const [quick,live]=await Promise.all([btn("快速计算").boundingBox(),btn("实时计算").boundingBox()]);
    assert.ok(quick.y===live.y && quick.x+quick.width<=live.x,"calculation buttons at "+width);
    assert.ok(await page.locator(".spp-controls").evaluate(el=>el.scrollWidth<=el.clientWidth+1),"footer at "+width);
    assert.ok((await field("回放进度").boundingBox()).width>=40,"timeline at "+width);
  }
  await page.setViewportSize({width:1440,height:900});
  await choose("回放倍速",1);
  await btn("播放动画").click();
  const rate=await field("回放进度").evaluate(async input=>{
    const frame=()=>new Promise(requestAnimationFrame);
    await frame();
    const start=await frame(), first=Number(input.value);
    let previous=first, changes=0, frames=0, now=start;
    while(now-start<800){
      now=await frame();
      frames++;
      const current=Number(input.value);
      if(current>previous)changes++;
      previous=current;
    }
    return {frames,changes,speed:(previous-first)*1000/(now-start)};
  });
  assert.ok(rate.changes>=rate.frames*.8 && Math.abs(rate.speed-1)<.12,JSON.stringify(rate));
  await btn("暂停动画").click();
  await btn("实时计算").click();
  const progress=field("实时进度");
  await progress.waitFor();
  assert.match(await field("回放倍速").innerText(),/^1×/);
  await page.getByText(/Plant 已算至 00:00:05/).waitFor();
  await page.waitForFunction(()=>document.querySelector('[aria-label="实时进度"]')?.value==="5");
  assert.equal(await page.locator(".spp-forecast strong").innerText(),"1");
  await page.locator(".spp-replay-info").waitFor();
  await btn("运行监控").click();
  assert.equal(await meter.innerText(),"21");
  const badges=page.locator(".spp-preview-help > :is(.spp-working-count,.spp-object-reading,.spp-replay-info)");
  const metrics=await badges.evaluateAll(nodes=>nodes.map(el=>{
    const style=getComputedStyle(el);
    return [el.offsetHeight,style.fontSize,style.paddingInline,style.borderRadius];
  }));
  assert.equal(metrics.length,3);
  assert.deepEqual(metrics,[metrics[0],metrics[0],metrics[0]]);
  await btn("暂停计算").click();
  await page.getByText(/Plant 已暂停/).waitFor();
  assert.equal(liveRun.paused,true);
  assert.equal(await btn("保存结果").count(),0);
  assert.equal(await btn("快速计算").count(),0);
  assert.equal(await btn("停止计算").isEnabled(),true);
  await choose("回放倍速",7);
  await page.getByText(/Plant 已暂停/).waitFor();
  assert.equal(liveRun.speed,240);
  assert.equal(liveRun.paused,true);
  assert.equal(await progress.inputValue(),"5");
  await btn("继续计算").click();
  await btn("暂停计算").waitFor();
  await choose("回放倍速",3);
  await page.getByText(/Plant 已算至 00:00:05 · 4×/).waitFor();
  assert.equal(liveRun.paused,false);
  await btn("数字孪生").click();
  sendSample(2,10);
  await page.waitForFunction(()=>document.querySelector(".spp-forecast strong")?.textContent==="2");
  assert.equal(await progress.inputValue(),"10");
  assert.equal(liveRun.speed,4);
  liveRun={...liveRun,status:"ready",draftUntil:new Date(Date.now()+86400000).toISOString(),result:{warnings:[],scopes:[{frameId:"f",seconds:liveRun.seconds,outputs:[],
    dynamics:{step:1,channels:[{...point,points:[[0,"working"]]}]}}]}};
  await btn("播放动画").waitFor();
  assert.equal(+await field("回放进度").inputValue(),liveRun.seconds);
  assert.match(await field("回放倍速").innerText(),/^4×/);
  await page.getByText("未保存",{exact:true}).waitFor();
  assert.deepEqual(saves,["quick"]);
  await btn("方案对比").click();
  const history=page.getByRole("complementary",{name:"计算记录列表"});
  const draft=history.getByRole("button",{name:/未保存/});
  await draft.waitFor();
  assert.equal(await draft.getAttribute("aria-pressed"),"true");
  await page.locator(".ph-header").getByText(/到期/).waitFor();
  await btn("刷新记录").click();
  await history.locator(".pl-list button").filter({hasText:"基线方案"}).first().click();
  await btn("保存结果").waitFor({state:"detached"});
  await draft.click();
  await btn("保存结果").waitFor();
  assert.equal(await draft.count(),1);
  assert.deepEqual(saves,["quick"]);
  if(process.env.PLANT_DRAFT_SHOT)await page.screenshot({path:process.env.PLANT_DRAFT_SHOT});
  await btn("保存结果").click();
  await page.getByText("已保存",{exact:true}).waitFor();
  await draft.waitFor({state:"detached"});
  assert.equal(await history.locator(".pl-list button").count(),5);
  assert.equal(await history.locator('.pl-list button[aria-pressed="true"]').count(),1);
  assert.deepEqual(saves,["quick","live"]);
  await btn("数字孪生").click();
  assert.equal(await btn("保存结果").count(),0);
  assert.equal(submissions.length,2);
  assert.equal(submissions[0].live,undefined);
  assert.equal(submissions[0].changes.length,1);
  assert.deepEqual(submissions[1],{...submissions[0],live:true,speed:1});
  await btn("实时计算").click();
  await btn("暂停计算").click();
  await btn("运行监控").click();
  await btn("停止计算").click();
  await btn("数字孪生").click();
  await page.locator(".spp-forecast").getByText("已停止").waitFor();
  assert.equal(await btn("实时计算").isEnabled(),true);
  assert.equal(await btn("快速计算").isEnabled(),true);
  assert.equal(await progress.count(),0);
  assert.equal(await btn("保存结果").count(),0);
  assert.deepEqual(saves,["quick","live"]);
  assert.equal(submissions.at(-1).changes[0].value,47);
  await btn("方案对比").click();
  const recordList=page.getByRole("complementary",{name:"计算记录列表"});
  await recordList.locator(".pl-list button").first().click();
  await page.getByText(/未采集轨迹/).waitFor();
  assert.equal(await btn("删除记录").count(),0);
  await btn("重命名记录").click();
  await field("记录名称").fill("   ");
  assert.equal(await btn("确认改名").isDisabled(),true);
  await field("记录名称").fill("  灌装标准工况  ");
  await field("记录名称").press("Enter");
  await page.getByRole("heading",{name:"灌装标准工况"}).waitFor();
  await recordList.getByText("灌装标准工况").waitFor();
  await btn("筛选").click();
  await field("搜索计算记录").fill("灌装");
  assert.equal(await recordList.locator(".pl-list button").count(),1);
  assert.equal(await btn("删除记录").count(),0);
  await btn("清除筛选").click();
  await recordList.locator(".pl-list button").nth(3).click();
  await btn("删除记录").click();
  await btn("取消").click();
  assert.ok(runs.some(r=>r.id==="quick"));
  await btn("删除记录").click();
  await btn("确认删除").click();
  await page.getByRole("heading",{name:"灌装标准工况"}).waitFor();
  assert.equal(runs.some(r=>r.id==="quick"),false);
  assert.equal(await btn("删除记录").count(),0);
  await page.locator(".ph-title h3").waitFor();
  assert.deepEqual(issues,[]);
  console.log("PASS quick and live simulation controls, 10 themed dropdowns and offline Plant UI: selected ID and clip, seeking, draft, real and demo isolation, recording opt-in, quality, truncated and single-frame histories");
} catch(err) {
  console.error((await page.locator("body").innerText()).slice(0,1200));
  throw err;
} finally {await browser.close();}
