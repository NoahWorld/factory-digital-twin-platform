import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,baseline,stations,atTime,boards,travel,presets,SHIFT,slots} from './line.mjs';
test('the shuttle owns one board across a 3360 mm lateral move, returns empty, and waits for the oven',()=>{
  for (const {settings} of presets) {
    const r=simulate(settings);
    for (let n=0;n<85;n++) {
      const t=r.start.transfer[n], exit=r.start.reflow[n];
      assert.ok(exit-t>=r.cycles.transfer);
      assert.ok(r.start.transfer[n+1]>=exit+6);
      for(const [u,z] of [[t+2,1.68],[(t+2+r.finish.transfer[n])/2,0],[exit,-1.68],[exit+6,1.68]]){
        const f=atTime(r,u), b=boards(r,f).find(p=>p.serial===n);
        assert.ok(Math.abs(travel(r,f)-z)<1e-6);
        if(u<=exit){assert.ok(Math.abs(b.z-z)<1e-6);assert.equal(b.x,3.75);}
      }
    }
    const f=atTime(r,SHIFT);
    assert.equal(f.loaded,f.inLine+r.total);
    assert.equal(f.inLine,boards(r,f).length);
  }
});
test('handoffs are continuous in both rows and across stops',()=>{
  const r=simulate({...baseline,stop:10});
  for(const s of stations.slice(1))for(let n=0;n<96;n++){
    const t=r.start[s.id][n];
    const at=u=>boards(r,atTime(r,u)).find(p=>p.serial===n);
    const a=at(t-.0001),b=at(t);
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.001,s.id+' '+n);
  }
  assert.equal(atTime(r,1950).state.aoi,'stopped');
  assert.throws(()=>simulate({...baseline,transfer:0}));
});
test('board slots are unique and neighbouring boards clear each other through a full handoff',()=>{
  for(const {settings} of presets){
    const r=simulate(settings);
    for(let i=0;i<=600;i++){
      const f=atTime(r,1300+i/10),list=boards(r,f);
      assert.equal(new Set(list.map(b=>b.serial%slots)).size,list.length);
      for(const [k,b] of list.entries())for(const a of list.slice(k+1)){
        assert.ok(Math.abs(a.x-b.x)>=.454||Math.abs(a.z-b.z)>=.36,
          'overlap '+JSON.stringify([f.t,a,b]));
      }
    }
  }
});
