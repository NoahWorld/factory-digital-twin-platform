// Isolated regression for the Plant timeline -> built-in behavior -> debug flow.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const web = createRequire(new URL("../package.json",import.meta.url));
const {build} = createRequire(web.resolve("vite"))("esbuild");
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE_PATH || "playwright");
const fixture = `
import {createRoot} from "react-dom/client";
import {NotificationProvider} from "./components/NotificationProvider";
import BehaviorPage from "./behavior/BehaviorPage";
import PlantLinesPage from "./plant-lines/PlantLinesPage";
import "./styles.css";
createRoot(document.getElementById("root")).render(<NotificationProvider>
  {location.hash.startsWith("#/behavior") ?
    <BehaviorPage userId="test" batchQuery={location.hash.split("?")[1]} back="#/projects" canSave canDelete allowLocal/> :
    <PlantLinesPage treeUser={{id:"test",allowLocal:true}} route={{project:"sample"}} isAdmin canCreate/>}
</NotificationProvider>);
`;
const {outputFiles} = await build({
  stdin:{contents:fixture,resolveDir:fileURLToPath(new URL("../src",import.meta.url)),loader:"tsx"},
  write:false,bundle:true,outfile:"fixture.js",platform:"browser",format:"esm",jsx:"automatic",
  define:{"import.meta.env":"{}","process.env.NODE_ENV":'"production"'},
});

const frame = {id:"f",name:"Bottling",path:".Bottling",controller:true,hasModel:false,
  objects:[{name:"EmptyBottles",type:"Source",parameters:[{key:"Number",value:"60"}]},
    {name:"Filler",type:"Station"},{name:"Dispatch",type:"Drain"},
    ...[0,1,2].map(i=>({name:"Meter"+i,type:"Display"}))].map((o,i)=>({id:"n"+i,parameters:[],...o})),
  topology:{nodes:[0,1,2].map(i=>({id:"n"+i,x:i*10,y:0})),edges:[{from:"n0",to:"n1"},{from:"n1",to:"n2"}]}};
const scope = {frameId:"f",seconds:3600,outputs:[{frameId:"f",objectId:"n2",count:60}],dynamics:{step:1,channels:[
  [[0,1],[467,60]],[[0,1],[509,2],[525,0]],[[0,0],[509,58],[525,60]]
].map((points,i)=>({frameId:"f",objectId:"n"+(i+3),kind:"display",points}))}};
// Optionally replay an anonymized export of the same 60-bottle baseline (no database access here).
const sample = process.env.BATCH_FIXTURE ? JSON.parse((await readFile(process.env.BATCH_FIXTURE,"utf8")).replace(/^\uFEFF/,"")) :
  {frames:[frame],scope,frameId:"all",seconds:3600,changes:[]};
const createdAt = "2026-12-25T10:11:12Z";
const project = {id:"sample",name:"水果灌装线",version:1,status:"ready",createdAt,fileName:"Bottling-V2.spp",
  frames:sample.frames.map(f=>({...f,hasModel:false})),projectRole:"owner"};
const run = {id:"run-000001",projectId:"sample",version:1,createdAt,saved:true,name:"标准批次",status:"ready",revision:1,
  frameId:sample.frameId,seconds:sample.seconds,changes:sample.changes,result:{warnings:[],scopes:[sample.scope]}};
const base = "http://127.0.0.1/";
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined});
const context = await browser.newContext({viewport:{width:1600,height:960},locale:"zh-CN"});
const issues = [], writes = [];
let expired = false, liveRun, sendSample;
context.setDefaultTimeout(8000);
context.on("page",page=>page.on("pageerror",e=>issues.push(e.message)));
const page = await context.newPage();
const shot = async (el,name)=>{
  if(process.env.BATCH_SCREENSHOTS)await el.screenshot({path:join(process.env.BATCH_SCREENSHOTS,name+".png")});
};
const choose = async (p,name)=>{
  await p.getByRole("combobox",{name,exact:true}).click();
  await p.getByRole("listbox",{name,exact:true}).getByRole("option").last().click();
};
try {
  await context.route("**/*",route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!=="http://127.0.0.1")return route.abort();
    if(path==="/")return route.fulfill({contentType:"text/html",body:
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script></html>'});
    const file=outputFiles.find(f=>f.path.endsWith(path.slice(1)));
    if(file)return route.fulfill({contentType:path.endsWith(".js")?"application/javascript":"text/css",body:file.text});
    const reply=json=>route.fulfill({json});
    if(path.endsWith("/runs/match"))return reply({run:req.postDataJSON().changes.length?null:run});
    if(path.endsWith("/sample/runs") && req.method()==="POST" && req.postDataJSON().live) {
      liveRun={...run,...req.postDataJSON(),id:"run-live",status:"processing",result:undefined,saved:false,
        clockRevision:0,clockApplied:0,paused:false};
      return reply({run:liveRun});
    }
    if(path.endsWith("/runs/run-live"))return reply({run:liveRun});
    if(req.method()!=="GET")writes.push(path);
    if(path.endsWith("/behavior-trees"))return reply({trees:[]});
    if(path.endsWith("/plant-projects"))return reply({projects:[project]});
    if(path.endsWith("/sample"))return reply({project,versions:[project]});
    if(path.endsWith("/bindings"))return reply({revision:0,bindings:[]});
    if(path.endsWith("/runs"))return reply({runs:[{...run,result:undefined}]});
    if(path.endsWith("/runs/"+run.id)&&!expired)return reply({run});
    return route.fulfill({status:404,json:{error:"not_found"}});
  });
  await context.routeWebSocket("**/*",ws=>{
    assert.equal(new URL(ws.url()).pathname,"/api/v1/plant-live");
    sendSample=(sequence,seconds)=>ws.send(JSON.stringify({
      type:"snapshot",runId:liveRun.id,attempt:1,sequence,scope:{...sample.scope,seconds,outputs:[],
        dynamics:{step:1,channels:sample.scope.dynamics.channels.map(c=>({...c,points:c.points.filter(([t])=>t<=seconds)}))}}
    }));
    sendSample(1,510);
  });
  await page.goto(base);
  const card=page.locator(".br-card:visible");
  await card.getByText("看终点").click();
  await card.getByText("本批数量达标").waitFor();
  assert.deepEqual(await card.locator("dd").allTextContents(),["60","0","60"]);
  await shot(card,"batch-end");
  await card.getByText("跟随回放").click();
  await page.getByLabel("回放进度",{exact:true}).evaluate(el=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,"510");
    el.dispatchEvent(new Event("input",{bubbles:true}));
  });
  await card.getByText("等余瓶出线").waitFor();
  assert.deepEqual(await card.locator("dd").allTextContents(),["60","2","58"]);
  await shot(card,"batch-mid");
  await shot(page,"batch-line");
  const [editor] = await Promise.all([context.waitForEvent("page"),card.getByRole("link").click()]);
  await editor.locator(".bt-batch-status").getByText(/510 s/).waitFor();
  await choose(editor,"调试速度");
  await editor.locator(".bt-run").click();
  const status=editor.locator(".bt-batch-status");
  await status.getByText("等余瓶出线").waitFor();
  assert.deepEqual(await status.locator("b").allTextContents(),["60","2","58"]);
  await shot(editor,"batch-tree");
  await editor.getByText("树库",{exact:true}).click();
  await editor.getByText("绑定仿真记录",{exact:true}).click();
  await choose(editor,"水果灌装线项目");
  await choose(editor,"灌装线仿真记录");
  await editor.getByText("载入规则",{exact:true}).click();
  await status.getByText(/终点/).waitFor();
  await editor.locator(".bt-run").click();
  await status.getByText("本批数量达标").waitFor();
  assert.deepEqual(await status.locator("b").allTextContents(),["60","0","60"]);
  await shot(editor,"batch-tree-end");
  expired=true;
  await editor.getByText("复位",{exact:true}).click();
  await editor.locator(".bt-run").click();
  await editor.getByText(/无法读取仿真记录/).first().waitFor();
  assert.equal(await status.locator("strong").count(),0);
  await editor.getByText("树库",{exact:true}).click();
  await editor.getByText("手动试算",{exact:true}).click();
  await editor.locator(".bt-run").click();
  await status.getByText("等余瓶出线").waitFor();
  expired=false;
  await page.locator(".spp-history-button").click();
  await page.locator(".spp-history .br-result").getByText("本批数量达标").waitFor();
  await shot(page,"batch-history");
  await page.reload();
  await page.getByRole("button",{name:"实时计算",exact:true}).click();
  await card.getByText(/实时采样 510/).waitFor();
  await card.getByText("等余瓶出线").waitFor();
  assert.equal(await card.getByRole("link").count(),0);
  sendSample(2,525);
  await card.getByText("本批数量达标").waitFor();
  assert.deepEqual(await card.locator("dd").allTextContents(),["60","0","60"]);
  await page.getByRole("button",{name:"运行监控",exact:true}).click();
  await card.getByText(/实时采样 525/).waitFor();
  await shot(card,"batch-live");
  // Flex uses the same optional startup tree as any other Plant line.
  const objects=[["Boards","Source","Number","60"],["RepairQueue","Buffer","Capacity","2"],
    ["Repair","Station","ProcTime","100"],["Shipping","Drain"],["HoldPCB","Drain"],["Reject","Drain"]]
    .map(([name,type,key,value],i)=>({id:"n"+i,name,type,parameters:key?[{key,value}]:[]}));
  project.frames=[{...frame,name:"SMTFlex",path:".SMTFlex",objects}];
  await context.route("**/runs/match",r=>r.fulfill({json:{run:null}}));
  const rule={id:"startup",name:"零投料",variables:{a:0},bindings:{a:{
    projectId:"sample",versionId:"1",point:'parameter:["f","n0","Number"]'}},
    nodes:[{id:"start",kind:"root",name:"开始",x:0,y:0,children:["write"]},
      {id:"write",kind:"set",key:"a",value:0,name:"投料",x:200,y:0,children:[]}]};
  let revision=1;
  const submitted=[];
  await context.route("**/behavior-trees",r=>r.fulfill({json:{trees:[{revision,document:rule}]}}));
  await context.route("**/sample/runs",r=>r.fulfill({json:{run:{...run,...r.request().postDataJSON(),id:"flex-default"}}}),{times:1});
  await page.reload();
  const startup=page.getByRole("combobox",{name:"启动行为树"});
  await startup.waitFor();
  assert.match(await startup.innerText(),/不使用行为树/);
  assert.equal(await page.getByLabel("返修调度方案").count(),0);
  assert.equal(await page.locator(".spp-fields .br-card").count(),1);
  const [baseline]=await Promise.all([
    page.waitForRequest(r=>r.url().endsWith("/sample/runs")&&r.method()==="POST"),
    page.locator(".spp-quick").click()
  ]);
  assert.deepEqual(baseline.postDataJSON().changes,[]);
  // The same variable is bound and written. Check the actual request, not only the preview.
  project.frames=[frame];
  await context.route("**/sample/runs",r=>{
    const body=r.request().postDataJSON();
    submitted.push(body);
    return r.fulfill({json:{run:{...run,...body,id:"test-run-"+submitted.length,status:"ready",result:{
      warnings:[],scopes:[{frameId:"f",seconds:body.seconds,outputs:[{frameId:"f",objectId:"n2",count:0}]}]}}}});
  });
  await page.reload();
  await choose(page,"启动行为树");
  await page.getByText(/投料数量（初始 60）/).waitFor();
  revision++;
  await page.locator(".spp-quick").click();
  await page.getByText(/规则已更新/).first().waitFor();
  assert.equal(submitted.length,0);
  for(const button of [".spp-quick",".spp-live"]){
    await Promise.all([page.waitForResponse(r=>r.url().endsWith("/sample/runs") && r.request().method()==="POST"),
      page.locator(button).click()]);
    await page.locator(".spp-forecast .spp-output strong").filter({hasText:/^0$/}).waitFor();
  }
  assert.deepEqual(submitted[0].changes,submitted[1].changes);
  const [program]=submitted[0].changes;
  assert.equal(submitted[0].changes.length,1);
  assert.equal(program.key,"BehaviorProgram");
  assert.deepEqual(program.steps.map(s=>s.kind),["root","set"]);
  assert.equal(program.steps[1].value,0);
  assert.equal(program.slots[0].kind,"Number");
  assert.equal(program.slots[0].objectId,"n0");
  assert.equal(submitted[1].live,true);
  await page.getByRole("combobox",{name:"启动行为树"}).click();
  await page.getByRole("option",{name:"不使用行为树"}).click();
  assert.equal(await page.getByLabel("投料数量",{exact:true}).getAttribute("placeholder"),"60");
  // Bind a parameterless Drain and the Source's Number from the same picker.
  const gate={id:"gate",name:"达标停料",variables:{良品数:0,投料数:0},nodes:[
    {id:"r",kind:"root",name:"开始",x:0,y:0,children:["s"]},
    {id:"s",kind:"sequence",name:"依次执行",x:220,y:0,children:["c","a"]},
    {id:"c",kind:"condition",name:"检查良品",key:"良品数",op:">=",value:200,x:440,y:0,children:[]},
    {id:"a",kind:"set",name:"停止供料",key:"投料数",value:0,x:440,y:132,children:[]}
  ]};
  let stored=gate;
  await context.route("**/behavior-trees",r=>r.fulfill({json:{trees:[{revision,document:stored}]}}));
  await context.route("**/behavior-trees/gate",r=>{
    stored=r.request().postDataJSON().document;
    return r.fulfill({json:{tree:{revision:++revision,document:stored}}});
  });
  const picker=await context.newPage();
  await picker.goto(base+"#/behavior?tree=gate");
  await picker.getByRole("button",{name:"管理变量"}).click();
  for(const [name,option] of [["良品数",/Dispatch.*累计出货/],["投料数",/投料数量/]]){
    const variable=picker.locator(".bt-var").filter({hasText:name});
    await variable.getByRole("button",{name:"绑定数据"}).click();
    const modal=picker.locator("dialog.bt-bind");
    if(name==="良品数")await choose(picker,"产线项目");
    else assert.equal(await modal.getByRole("combobox",{name:"产线项目"}).count(),0);
    await modal.getByRole("combobox",{name:"读写权限"}).click();
    await modal.getByRole("option",{name:"只读",exact:true}).click();
    const count=modal.getByRole("radio",{name:/Dispatch.*累计出货/});
    await count.waitFor();
    assert.equal(await count.isDisabled(),name==="投料数");
    if(name==="投料数")await modal.getByRole("button",{name:"重置筛选"}).click();
    await modal.getByRole("radio",{name:option}).check();
    await modal.getByRole("button",{name:"确认绑定"}).click();
  }
  await picker.getByText("结构正常",{exact:true}).waitFor();
  await picker.getByRole("button",{name:"保存",exact:true}).click();
  await picker.getByRole("link",{name:/去产线试算/}).waitFor();
  assert.equal(stored.bindings.良品数.point,'output:["f","n2"]');
  assert.equal(stored.bindings.投料数.point,'parameter:["f","n0","Number"]');
  await page.reload();
  await choose(page,"启动行为树");
  await page.getByText(/初始投料仅 60/).waitFor();
  await page.getByRole("button",{name:/不限投料/}).click();
  await page.locator(".spp-quick").click();
  for(let i=0;i<60&&submitted.length<3;i++)await new Promise(resolve=>setTimeout(resolve,50));
  const changesForGate=submitted[2].changes;
  assert.equal(changesForGate.find(c=>c.key==="Number").value,-1);
  const gateProgram=changesForGate.find(c=>c.key==="BehaviorProgram");
  assert.deepEqual(gateProgram.steps.map(s=>s.kind),["root","sequence","condition","set"]);
  assert.deepEqual(gateProgram.slots.map(s=>s.kind),["count","Number"]);
  assert.equal(gateProgram.steps[2].until,true);
  assert.equal(gateProgram.steps[3].value,0);
  assert.deepEqual(issues,[]);
  assert.deepEqual(writes,[]);
  console.log("OK SMT Flex, live, playback, history, debug, startup revision check, zero feed in quick and live requests. Mock services only.");
} catch (error) {
  for(const p of context.pages())console.error((await p.locator("body").innerText()).slice(0,600));
  console.error(issues);
  throw error;
} finally {await browser.close();}
