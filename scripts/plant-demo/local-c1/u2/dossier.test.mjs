import {tmpdir} from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {GLTFExporter,group,scene} from '../../geometry.mjs';
import {addTransfer} from './transfer.mjs';
import {lineId,length,stations,simulate,baseline,atTime,SHIFT,DWELL} from './line.mjs';

const sha=data=>createHash('sha256').update(data).digest('hex');
const cli=fileURLToPath(new URL('dossier.mjs',import.meta.url));
const run=simulate(baseline), end=atTime(run,SHIFT);
scene.userData={lineId};
for(const s of stations) {
  if(s.id==='transfer')addTransfer();
  else group(scene,s.id,s.centerX,0,s.centerZ,{station:s.id});
}
globalThis.FileReader=class {
  async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend();}
};

async function build(t,edit) {
  const dir=mkdtempSync(join(tmpdir(),'smt-u2-export-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const input=join(dir,'SMT-U2.glb'), dest=join(dir,'工程数据');
  const model=scene.clone();
  edit?.(model);
  const bytes=Buffer.from(await new GLTFExporter().parseAsync(model,{binary:true,trs:true}));
  writeFileSync(input,bytes);
  const result=spawnSync(process.execPath,[cli,input,dest],{cwd:dir,encoding:'utf8'});
  if(edit) {
    assert.notEqual(result.status,0);
    assert.equal(existsSync(dest),false);
    return result.stderr;
  }
  assert.equal(result.status,0,result.stderr);
  const read=name=>readFileSync(join(dest,name));
  const csv=name=>{
    const [header,...rows]=read(name+'.csv').toString().slice(1,-2).split('\r\n').map(line=>
      Array.from(line.matchAll(/"((?:[^"]|"")*)"(?=,|$)/g),m=>m[1].replaceAll('""','"')));
    return rows.map(row=>{
      assert.equal(row.length,header.length);
      return Object.fromEntries(header.map((key,i)=>[key,row[i]]));
    });
  };
  return {model:JSON.parse(read('model.json')),bytes,read,csv};
}

test('U2 exports both lanes, actual shuttle, takt and simulated board history from the same baseline', async t=>{
  const {model,bytes,csv,read}=await build(t);
  assert.equal(model.lineId,lineId);
  assert.equal(model.sha256,sha(bytes));
  assert.equal(model.lineSha256,sha(readFileSync(new URL('line.mjs',import.meta.url))));
  assert.equal(model.lengthM,length);
  assert.match(model.sourceNote,/模拟.*未接入现场/);
  const params=csv('工位参数表');
  assert.equal(params.length,stations.length);
  for(const [i,s] of stations.entries()){
    const row=params[i], m=model.stations[i];
    assert.equal(m.id,s.id);
    assert.equal(row.设备编号,m.deviceId);
    assert.equal(m.centerX,s.centerX);
    assert.equal(m.centerZ,s.centerZ);
    assert.equal(+row['工位中心X(m)'],s.centerX);
    assert.equal(+row['工位中心Z(m)'],s.centerZ);
    assert.equal(+row['基准节拍(s)'],run.cycles[s.id]);
    assert.equal(+row['有效节拍(s)'],run.takt[s.id]);
    assert.equal(m.effectiveCycleSeconds,run.takt[s.id]);
    assert.equal(m.dwellSeconds,s.id==='reflow'?DWELL:run.cycles[s.id]);
    assert.match(row.数据来源,/模拟/);
  }
  const shuttle=csv('模型节点清单').find(n=>n.节点名==='transfer_shuttle');
  assert.equal(shuttle.设备编号,'SMT-U2-05');
  assert.match(shuttle.中文标签,/横移托架/);
  const points=csv('模拟测点表');
  assert.deepEqual(points.map(p=>p.测点编号),model.points.map(p=>p.id));
  assert.equal(new Set(model.points.map(p=>p.id)).size,stations.length*2+6);
  assert.ok(points.every(p=>p.测点编号.startsWith('SMT-U2') && /模拟/.test(p.数据来源)));
  for(const p of model.points.filter(p=>p.stationId)) assert.equal(typeof end[p.key][p.stationId],p.type);
  const history=csv('基准班次逐板历史事件');
  assert.equal(history.length,model.baseline.eventCount);
  assert.equal(model.baseline.csvSha256,sha(read(model.baseline.file)));
  assert.ok(history.every(h=>/模拟/.test(h.数据来源)&&+h['进站(s)']<=SHIFT));
  for(const key of ['loaded','out','inLine'])assert.equal(model.baseline[key],end[key]);
  for(const s of stations){
    const visits=history.filter(h=>h.工位标识===s.id);
    assert.deepEqual(visits.map(h=>+h['进站(s)']),run.start[s.id].filter(v=>v<=SHIFT));
  }
});

test('U2 refuses a misplaced return lane or a different line before writing any files',async t=>{
  assert.match(await build(t,g=>g.getObjectByName('reflow').position.z*=-1),/坐标.*reflow/);
  assert.match(await build(t,g=>g.getObjectByName('transfer').position.x+=.2),/坐标.*transfer/);
  assert.match(await build(t,g=>g.getObjectByName('transfer').userData.nominalCycleSeconds=16),/节拍.*transfer/);
  assert.match(await build(t,g=>g.userData.lineId='SMT-01'),/产线标识/);
});
