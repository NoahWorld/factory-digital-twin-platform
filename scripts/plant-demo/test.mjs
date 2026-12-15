import test from 'node:test';
import assert from 'node:assert/strict';
import { agvTime, baseline, simulate, atTime, stations, SHIFT, STOP_TIME, phases, presets } from '../../apps/web/src/plant/line.ts';

test('AGV follows confirmed loader demand, merges requests and waits at the dock across a production gap', () => {
  const run = simulate({...baseline,stop:10});
  const phase = t => agvTime(run.start.loader,atTime(run,t));
  assert.equal(agvTime([],{loaded:0,t:0}),0);
  // The second loading request at 8 s should not interrupt the current trip.
  for (const t of [0,3,7.95,8,15,22,29.9,30,45,31,8]) assert.equal(phase(t),t%30);
  const resumed=run.start.loader.find(t=>t>2000);
  assert.equal(phase(1916),0);
  assert.equal(phase(2019),0);
  assert.equal(phase(resumed),0);
  assert.equal(phase(resumed+8),8);
  assert.equal(phase(1916),0);
});

test('first board traverses every process, including oven dwell; shift totals include warm-up', () => {
  const run = simulate(baseline);
  const first = stations.reduce((t, s) => t + (s.id === 'reflow' ? 90 : run.cycles[s.id]), 0);
  assert.equal(atTime(run, first - 0.01).out, 0);
  assert.equal(atTime(run, first).out, 1);
  assert.equal(run.total, 1 + Math.floor((SHIFT - first) / 30));
  assert.equal(run.bottleneck, 'placer');
  const faster = simulate(presets[1].settings);
  assert.equal(faster.bottleneck, 'aoi');
  assert.ok(faster.total > run.total);
  assert.ok(simulate(presets[2].settings).total > faster.total);
});

test('backpressure, FIFO, conservation and repeatable seeking throughout a planned AOI stop', () => {
  const config = { ...presets[1].settings, stop: 10, capacity: 3 };
  const run = simulate(config);
  assert.ok(run.total < simulate({ ...config, stop: 0 }).total);
  assert.equal(atTime(run, STOP_TIME + 300).state.aoi, 'stopped');
  assert.equal(atTime(run, STOP_TIME + 300).state.placer, 'blocked');
  for (let t = 0; t <= SHIFT; t += 13) {
    const snap = atTime(run, t);
    assert.equal(snap.inLine + snap.out, snap.loaded);
    for (const { id } of stations) {
      assert.ok(snap.count[id] <= (id === 'buffer' ? config.capacity : id === 'reflow' ? 5 : 1), id);
      assert.ok(snap.count[id] >= 0);
      assert.ok(phases[snap.state[id]]);
    }
  }
  assert.deepEqual(atTime(run, STOP_TIME + 4), atTime(simulate(config), STOP_TIME + 4));
  assert.equal(atTime(run, SHIFT).out, run.total);
  assert.throws(() => simulate({ ...config, placer: NaN }));
  assert.throws(() => simulate({ ...config, capacity: 0 }));
});

test('guided replay follows one board across all eight stations, including downstream queues and the end of shift', async () => {
  const { traceBoard, traceStation, boards } = await import('../../apps/web/src/plant/line.ts');
  const run = simulate({ ...presets[1].settings, stop: 10 });
  for (const t of [0,1199,STOP_TIME+10,SHIFT]) {
    const trace = traceBoard(run,t);
    assert.ok(trace.end <= SHIFT && trace.end > trace.start);
    for(const {id} of stations) {
      const at = run.start[id][trace.serial];
      assert.equal(traceStation(run, trace, at),id);
      const poses = boards(run,atTime(run,at));
      assert.equal(poses.filter(b=>b.serial===trace.serial).length,1);
    }
    assert.equal(atTime(run,trace.end).out,trace.serial+1);
    assert.equal(traceStation(run,trace,trace.end),'unloader');
  }
});

test('board position, chip state, and count remain consistent at every station hand-off', async () => {
  const { boards, slots } = await import('../../apps/web/src/plant/line.ts');
  const run = simulate({ ...baseline, placer: 12, aoi: 38, stop: 10, capacity: 8 });
  for (let i = 0; i < 80; ++i) {
    for (const {id} of stations.slice(1)) {
      const time = run.start[id][i];
      const a = atTime(run, time-.001);
      const b = atTime(run, time);
      const old = boards(run,a);
      const next = boards(run,b);
      assert.equal(next.length,b.inLine);
      assert.equal(new Set(next.map(p=>p.serial%slots)).size,b.inLine);
      for (const pose of old) {
        const current=next.find(p=>p.serial===pose.serial);
        if (!current) continue;
        assert.ok(Math.hypot(current.x-pose.x,current.y-pose.y)<.01, id+' at '+time+' jumped '+pose.serial);
      }
    }
  }
});

test('equal limiting cycles are reported together',()=>{
  const run=simulate({...baseline, placer:18, aoi:18});
  assert.deepEqual(run.limiting, ['placer','reflow','aoi']);
});
