import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFixture, prepareModel, sample, instrument } from './fixture.mjs';

test('U2 建模版本错误时拒绝注入绑定', () => {
  assert.throws(() => loadFixture(import.meta.filename),/SHA-256/);
});

test('250 ms 发布模拟轨迹，共 241 点，托架与板件共享 Z 值', t => {
  const dir = mkdtempSync(join(tmpdir(), 'line-subscription-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const {config,curves} = loadFixture(prepareModel(dir));
  assert.equal(config.points.length,15);
  assert.equal(config.bindings.length,21);
  assert.deepEqual(config.bindings.filter(b=>b.pointId==='shuttle').map(b=>b.id),['transfer_shuttle','PCB_0']);
  assert.equal(Object.keys(curves).length,13);
  const series = Array.from({length:241},(_,i) => sample(curves,i+1,1000+i*250,i));
  assert.equal(series[0].shuttle,-1680);
  assert.equal(series[24].shuttle,1680);
  assert.equal(series[240].shuttle,-1680);
  for (const [index,entry] of series.entries()) {
    if (index) assert.equal(Math.abs(entry.shuttle-series[index-1].shuttle),140);
    for (const {id,min,max} of config.points) assert.ok(entry[id]>=min && entry[id]<=max, id);
  }
});

test('只在完成渲染后取样，渲染入口变化时拒绝测量', () => {
  const path = fileURLToPath(new URL('../../apps/web/src/scene/scene-runtime.ts',import.meta.url));
  const before = readFileSync(path,'utf8');
  const after = instrument.transform(before,path).code;
  assert.match(after,/renderSceneFrame\(\);\s*if\(twinRuntime.*c2Read/);
  const windows = instrument.transform(before.replace(/\r?\n/g,'\r\n'),path.replaceAll('/','\\'));
  assert.match(windows.code,/renderSceneFrame\(\);\s*if\(twinRuntime.*c2Read/);
  assert.throws(() => instrument.transform('',path),/render/);
});

test('按节点名称取位移，排除没有绘制调用的帧', async ()=>{
  const {observe}=await import('./fixture.mjs');
  const scope={};
  observe(scope);
  const binding = (id,mm)=>{
    const m={clone(){return this;},invert(){return this;},multiply(){return this;},elements:{12:mm/1000,14:mm/1000}};
    return {definition:{id},object:{matrixWorld:m},record:{model:{matrixWorld:m}},rest:m};
  };
  const bindings=[binding('PCB_0',5),binding('placer_head',7),binding('transfer_shuttle',9),
    ...Array.from({length:18},(_,n)=>binding('other'+n,0))];
  const rt={bindings,attachment:{source:{getState:()=>({})}},diagnostics:{status:'starting'}};
  scope.c2Read(rt,0);
  assert.equal(scope.f.length,0);
  scope.c2Read(rt,3);
  assert.deepEqual([scope.last.shuttle,scope.last.pcb,scope.last.head],[9,5,7]);
});
