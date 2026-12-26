const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict'),fs=require('node:fs');
const [, , DEST, W] = process.argv;
if (!DEST || !W) throw new Error('请指定本地模型目录与截图目录');
fs.mkdirSync(W, { recursive: true });
const url=pathToFileURL(DEST+'/打开产线.html').href;
(async()=>{
const {presets,simulate,stations}=await import('./line.mjs');
const studies=presets.map(({name,settings})=>{
  const r=simulate(settings);
  const bottlenecks=r.limiting.map(id=>stations.find(s=>s.id===id).label).join('、');
  return [name,settings.placer,settings.aoi,settings.stop,r.total,bottlenecks];
});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--enable-unsafe-swiftshader']});
try{
const p=await browser.newPage({viewport:{width:1780,height:1100},reducedMotion:'reduce'});
p.setDefaultTimeout(7500);
const errors=[];
p.on('pageerror',e=>errors.push(String(e)));p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
p.on('request',r=>{if(r.url().startsWith('http'))errors.push('network '+r.url())});
const wait=async()=>p.waitForTimeout(390);
const click=async sel=>p.locator(sel).click(),get=sel=>p.locator(sel).innerText();
const snap=async name=>{await wait();await p.screenshot({path:W+'/'+name+'.png'});};
const seek=async t=>p.locator('#scrub').evaluate((e,t)=>{e.value=t;e.dispatchEvent(new Event('input'))},t);
await p.goto(url);
await p.waitForFunction(()=>document.querySelector('#status').textContent==='');
await snap('desktop');
await click('#clean');await snap('iso');
await p.keyboard.press('Escape');
await click('#split');await click('#clean');await snap('disassembled');
await p.keyboard.press('Escape');
await seek(1337.9);await click('#detail');await click('#clean');
await p.setViewportSize({width:1920,height:800});await snap('tool');
await p.keyboard.press('Escape');await p.setViewportSize({width:1460,height:925});
await click('#top');await snap('track');
await click('button[data-tab="trace"]');await click('#search button');assert.match(await get('#span'),/PCB-0043.*252 秒/);
await click('[data-route="transfer"]');assert.equal(await get('#time'),'00:22:07');
await seek(1331);await snap('transfer');
await click('#follow');await wait();assert.match(await get('#legend'),/PCB-0043/);await click('#follow');
await click('[data-tab="control"]');await click('[data-cmd="open"]');await click('[data-cmd="start"]');
assert.match(await get('#events'),/拒绝/);assert(await p.locator('#scrub').isDisabled());
await click('[data-cmd="close"]');assert.match(await get('#signals'),/STOP/);
await click('[data-cmd="start"]');assert.match(await get('#signals'),/RUN/);
await click('#play');const file=p.waitForEvent('download');await click('#download');const downloaded=await file;
const obj=JSON.parse(fs.readFileSync(await downloaded.path()));assert.equal(obj.modelSha256,JSON.parse(fs.readFileSync(DEST+'/工程数据/model.json')).sha256);
assert.equal(Object.keys(obj.points).length,22);assert.equal(obj.commands.length,4);
await click('[data-tab="study"]');
for(const [i,out] of [954,1193,1591,935].entries()){
 await p.locator('#plans button').nth(i).click();assert.match(await get('#result'),new RegExp(out+' 块'));
}
assert.match(await get('#stations'),/停检/);
await p.setViewportSize({width:390,height:844});await click('#home');await snap('phone');
assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
await p.setViewportSize({width:1610,height:1140});await p.goto(pathToFileURL(DEST+'/SMT-U2.svg').href);
await p.locator('svg').screenshot({path:W+'/layout.png'});
console.log({errors,qa:'browser checked',time:obj.timeSeconds});
assert.deepEqual(errors,[]);
fs.writeFileSync(W+'/studies.json',JSON.stringify(studies));
for(const [key,name] of [['iso','整线预览'],['disassembled','贴片机拆解']]){
  fs.copyFileSync(W+'/'+key+'.png', DEST+'/'+name+'.png');
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
