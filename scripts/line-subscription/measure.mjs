import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { observe } from './fixture.mjs';

export async function measure({browser,session,stream,origin,id,aux}) {
  const save = (name,value)=>writeFileSync(name+'.json',JSON.stringify(value));
  const errors=[];
  async function open(width=1280,height=720) {
    const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:1.25,locale:'zh-CN'});
    await session(context.request);
    const page = await context.newPage();
    page.on('pageerror',err=>errors.push(err.message));
    await page.addInitScript(observe);
    await page.goto(origin+'/#/projects/'+id+'/scene-preview');
    await page.waitForFunction(()=>window.last?.phase==='live'&&last.calls>0);
    return page;
  }

  const page=await open();
  await page.waitForFunction(()=>last.shuttle===-1680);
  await page.waitForTimeout(1500);
  await page.evaluate(()=>{window.f=[];});
  const t=stream.start();
  do {
    await page.waitForTimeout(5000);
    assert.ok(Date.now()-t<90000,'订阅采集超时');
  } while (!stream.complete());
  await page.waitForTimeout(800);
  save('frames',{tag:'series',frames:await page.evaluate(()=>f),t,errors,browser:browser.version()});
  await page.context().close();

  const timing=[];
  for(let trial=1;trial<=3;trial++){
    const pg=await open();
    const initial=await pg.evaluate(()=>f.find(r=>r.phase==='live'));
    const flag=pg.waitForResponse(r=>r.url().includes('/projects/'+aux+'/model-assets/')&&r.url().includes('/content')&&[200,302].includes(r.status()));
    await pg.evaluate(aux=>{location.hash='/projects/'+aux+'/scene-preview';},aux);
    await flag;
    await pg.waitForTimeout(2200);
    assert.ok(await pg.locator('canvas').count());
    const start=await pg.evaluate(id=>{
      window.f=[];window.last=null;
      const begin=performance.now();
      location.hash='/projects/'+id+'/scene-preview';
      return begin;
    },id);
    await pg.waitForFunction(()=>window.last?.phase==='live'&&last.calls>0);
    const next=await pg.evaluate(()=>f.find(r=>r.phase==='live'));
    assert.ok(next.ms>start && next.sample>initial.sample);
    timing.push({trial,initialMs:Math.round(initial.ms),switchMs:Math.round(next.ms-start),initial,next,start});
    await pg.context().close();
  }
  save('timing',timing);

  const pg=await open(960,580);
  const recovery=[];
  for(let i=1;i<=3;i++){
    const tag='resume'+i, to=i===2?-1680:1680, from=-to;
    stream.hold(from,tag);
    await pg.waitForFunction(z=>last.phase==='live'&&last.shuttle===z&&last.pcb===z,from);
    await pg.waitForTimeout(550);
    await pg.evaluate(()=>{window.f=[];});
    const down=stream.down();
    stream.hold(to,tag);
    await pg.waitForTimeout(5000);
    const up=await stream.up();
    await pg.waitForFunction(({to,up})=>last.phase==='live'&&last.quality==='good'&&last.sample>=up&&last.shuttle===to&&last.pcb===to,{to,up},{timeout:60000});
    const frames=await pg.evaluate(()=>f);
    const first=frames.find(r=>r.phase==='live'&&r.quality==='good'&&r.sample>=up&&r.shuttle===to&&r.pcb===to);
    const events=stream.events.filter(e=>e.trial===tag);
    const sub=events.find(e=>e.kind==='subscribe'&&e.t>=up)?.t;
    recovery.push({i,tag,down,up,sub,first,frames,events,from,to});
  }
  save('recovery',recovery);
  await pg.context().close();
  assert.deepEqual(errors,[]);
}
