import {readFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
// Explicit, isolated integration test. Creates an acceptance canvas, panel and saved run.
if(process.argv[2]!=="--plant-local") throw Error("Run only against the isolated plant-local stack with --plant-local");
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE_PATH||"playwright");
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1680,height:960}});
page.setDefaultTimeout(6500);
const url='http://127.0.0.1:25173', origin={Origin:url};
try{
 const {identifier,password}=JSON.parse(readFileSync(join(process.env.LOCALAPPDATA,'FactoryTwin/plant-local-v1/admin.json')));
 const login=await page.request.post(url+'/api/v1/auth/login',{headers:origin,data:{identifier,password}});
 assert.equal(login.status(),200);
 page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
 page.on('response',async r=>{if(r.status()>=400)console.log('ERR',r.status())})
 async function call(path,body){
  const r=await page.request.fetch(url+'/api/v1/'+path,{method:body?'POST':'GET',headers:origin,data:body});
  if(!r.ok())throw Error(path+' '+r.status()+' '+(await r.text()).slice(0,150));
  return r.json()
 }
 const proj=(await call('plant-projects')).projects.find(p=>p.name.startsWith('水果灌装线 · 验收 '));
 assert(proj,'Run plant-local verify before this test');
 const rp='plant-projects/'+proj.id+'/runs';
 let run=(await call(rp)).runs.find(r=>r.status==='ready' && r.seconds===600 && !r.changes.length);
 if(!run){
 run=(await call(rp,{version:1,seconds:600,frameId:'all',changes:[]})).run;
 for(let i=0;i<90&&run.status!=='ready';i++){await wait(1000);run=(await call(rp+'/'+run.id)).run}
 await call(rp+'/'+run.id+'/save',{})
 }
 const btn=(name)=>page.getByRole('button',{name,exact:true});
 async function pick(name){await page.getByRole('combobox',{name,exact:true}).click();await page.locator('[role=option]:not([aria-disabled=true])').last().click()}
 const {project}=await call('projects',{name:'Panel acceptance '+Date.now(),projectType:'2d'});
 const canvas=url+'/#/projects/'+project.id+'/canvas';
 await page.goto(canvas);
 await page.getByLabel('搜索组件').fill('面板');
 await page.locator('.palette-plant-panel').dragTo(page.locator('.canvas-surface').first(),{targetPosition:{x:100,y:70}});
 await btn('＋ 新建 SMT 面板').click();
 await page.getByPlaceholder('如 灌装线出库监控').fill('灌装产线');
 await pick('SMT 产线');
 await page.waitForResponse(r=>r.url().includes('/runs') && r.request().method()==='GET',{timeout:1500}).catch(()=>{});
 await pick('仿真记录');
 await page.locator('.pp-trend').waitFor();
 await page.waitForTimeout(900);
 await btn('保存并使用').click();
 await btn('加入折线图').click();
 await page.locator('.pp-trend').waitFor();
 await btn('加入实体播放').click();
 await page.locator('.spp-preview').waitFor();

 const save=async()=>{const done=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().includes('/canvas'));await btn('保存画布').click();assert((await done).ok());await wait(250)};
 await save();
 console.log('SAVED');
 await page.goto(canvas.replace('/canvas','/preview'));
 const slider=page.getByLabel('面板进度');
 await slider.waitFor();
 await btn('播放').click();await wait(450);await btn('暂停').click();
 assert(+await slider.inputValue()>0);
 await slider.press('End');await wait(200);
 assert.equal(await page.locator('.pp-trend output').innerText(),'60');
 await slider.press('Home');await wait(200);
 assert.equal(await page.locator('.pp-trend output').innerText(),'0');
 await slider.press('End');await wait(500);console.log('TIME OK');
 await page.goto(canvas);
 await page.locator('.spp-preview').waitFor();
 const child=page.locator('.canvas-node').filter({has:page.locator('.pp-trend')});
 const original=await child.boundingBox();
 const animation=page.locator('.canvas-node').filter({has:page.locator('.spp-preview')});
 const start=await animation.boundingBox();
 await page.mouse.move(original.x+40,original.y+35);
 await page.mouse.down();await page.mouse.move(original.x+100,original.y+135,{steps:10});await page.mouse.up();
 assert((await child.boundingBox()).y>original.y+50);
 assert.deepEqual(await animation.boundingBox(),start);
 await page.locator('.canvas-node').filter({has:page.locator('.spp-preview')}).click();
 await btn('删除组件').click();await save();
 await page.reload();await page.locator('.pp-trend').waitFor();
 assert.equal(await page.locator('.spp-preview').count(),0);await page.goto(canvas.replace('/canvas','/preview'));await slider.waitFor();await slider.press('End');await wait(220);assert.equal(await page.locator('.pp-trend output').innerText(),'60');console.log('CHART ONLY OK');await page.goto(canvas);await page.locator('.pp-clock').waitFor();
 await page.locator('.canvas-node').filter({has:page.locator('.pp-clock')}).click();
 page.once('dialog',d=>d.accept());
 await btn('删除组件').click();await save();
 await page.reload();await page.locator('.canvas-empty-hint').waitFor();
 assert((await call('plant-panels')).panels.some(p=>p.runId===run.id));
 assert.equal((await call(rp+'/'+run.id)).run.saved,true);
 console.log('DELETE OK');
} catch(e) {console.log(e.message.slice(0,480));process.exitCode=1}
finally{await browser.close()}
