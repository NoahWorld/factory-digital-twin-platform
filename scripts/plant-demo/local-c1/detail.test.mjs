import test from 'node:test';
import assert from 'node:assert/strict';
import { T, scene, tracks } from '../geometry.mjs';
import { machines } from '../machines.mjs';
import { deck } from '../deck.mjs';
import { stations } from '../../../apps/web/src/plant/line.ts';

deck();
machines();
const existing = new Set();
scene.traverse(n => existing.add(n));
const { addDetail } = await import('./detail.mjs');
addDetail();
const get = name => {
  const node = scene.getObjectByName(name);
  assert.ok(node, name);
  return node;
};

test('every station gains selectable, uniquely named and labelled assemblies with finite geometry', () => {
  const ids = new Set();
  let meshes = 0, triangles = 0;
  for (const { id } of stations) {
    let assemblies = 0;
    get(id).traverse(n => {
      if (existing.has(n)) return;
      assert.ok(n.name && !ids.has(n.name) && get(n.name) === n, n.name);
      ids.add(n.name);
      if (n.isGroup) {
        assert.match(n.userData.label, /[一-龥]/);
        assert.ok(!new T.Box3().setFromObject(n).isEmpty(), n.name);
        assemblies++;
      } else if (n.isMesh) {
        meshes++;
        assert.ok(n.geometry.attributes.position.array.every(Number.isFinite), n.name);
        triangles += n.geometry.index.count / 3;
      }
    });
    assert.ok(assemblies > 0, id);
  }
  assert.ok(meshes <= 180 && triangles <= 80000, JSON.stringify({ meshes, triangles }));
  console.log({ assemblies:ids.size-meshes, meshes, triangles });
});

test('inspection cameras, drive assemblies, feeders and actuators follow their original motion nodes', () => {
  for (const [name, parent] of [
    ['loader_guides','loader_lift'], ['unloader_guides','unloader_lift'],
    ['printer_pressure','printer_squeegee'], ['buffer_trays','buffer_elevator'],
    ['spi_optics','spi_camera'], ['aoi_optics','aoi_camera'],
    ...[0,1].flatMap(i => [
      ['placer_drive'+i,'placer_bridge'+i], ['placer_pneumatics'+i,'placer_head'+i],
      ['placer_vision'+i,'placer_head'+i], ['placer_collets'+i,'placer_nozzles'+i],
      ['placer_hubs'+i,'placer_reels'+i], ['placer_feeders'+i,'placer'],
    ]),
  ]) assert.equal(get(name).parent.name, parent, name);
});

test('covers take their new hardware with them, without hiding internal mechanisms', () => {
  for (const id of ['printer','spi','placer','aoi','reflow']) {
    const cover = get(id+'_cover');
    cover.visible = false;
    const visible = new Set();
    get(id).traverseVisible(n => visible.add(n));
    assert.ok(!visible.has(get(id+'_guards')), id);
    assert.ok([...visible].some(n => n.isMesh && !existing.has(n)), id);
    cover.visible = true;
  }
});

test('added head assemblies clear the hood, opposite gantry and feeder through the placement stroke', () => {
  const mixer = new T.AnimationMixer(scene);
  mixer.clipAction(new T.AnimationClip('stroke',30,tracks)).play();
  const placementX = get('placer').position.x;
  for (let frame=0;frame<=90;frame++) {
    mixer.setTime(3.75*frame/90);
    scene.updateMatrixWorld();
    for (const i of [0,1]) {
      for (const part of ['drive','pneumatics','vision','collets']) {
        const name='placer_'+part+i;
        const {min,max} = new T.Box3().setFromObject(get(name));
        assert.ok((i ? min.x>placementX : max.x<placementX) && max.y<1.839 &&
          min.y>1.045 && min.z>-.626 && max.z<.674, name+' at '+frame);
      }
    }
  }
  mixer.stopAllAction();
});
