import test from 'node:test';
import assert from 'node:assert/strict';
import { T, scene, tracks } from '../geometry.mjs';
import { deck } from '../deck.mjs';
import { machines } from '../machines.mjs';
import { addHall } from './hall.mjs';

deck();
machines();
const original = [...scene.children], motion = [...tracks];
const floor = scene.getObjectByName('LineDeck-floor');
const palette = floor.material.clone();
addHall();
const hall = scene.getObjectByName('Workshop');

test('the workshop can be hidden independently of the animated production line', () => {
  assert.ok(hall?.isGroup);
  assert.deepEqual(scene.children, [...original, hall]);
  assert.deepEqual(tracks, motion);
  assert.equal(floor.material.color.getHex(), palette.color.getHex());
  assert.equal(floor.material.roughness, palette.roughness);
  const meshes = hall.children.filter(node=>node.isMesh);
  assert.ok(meshes.length <= 18);
  let triangles = 0;
  for (const mesh of meshes) {
    const positions = mesh.geometry.getAttribute('position');
    triangles += mesh.geometry.index.count / 3;
    for (let i=0; i<positions.count; i++) {
      assert.ok(positions.getY(i) < .015 || positions.getZ(i) < -2, 'Keep the line, front aisle and overhead view clear');
    }
  }
  assert.ok(triangles > 0 && triangles <= 25000, triangles + ' triangles');
});

test('floor meets the original deck on all sides without covering it or interrupting its markings', () => {
  const extension = hall.children.find(m=>m.material.name==='floor');
  assert.ok(extension && extension.material === floor.material);
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0,-1,0));
  function heights(x,z,objects) {
    ray.ray.origin.set(x,1,z);
    return ray.intersectObjects(objects,false).map(hit=>hit.point.y);
  }
  for (const x of [-14, -8.564,-8.562, 0, 8.562,8.564,14]) {
    for (const z of [-4, -2.43,-2.428,0,3.248,3.25,10]) {
      const hits = heights(x,z,[floor,extension]).filter(y=>Math.abs(y)<1e-6);
      assert.ok(hits.length, 'gap at ' + x + ', ' + z);
    }
  }
  for (const z of [-2.3,0,1.463,2.274,3.2]) assert.deepEqual(heights(0,z,[extension]),[]);
});

test('the upper corners of a 6:5 overview still look into the room', () => {
  const eye = new T.Vector3(-13.05,16.57,31.25);
  const camera = new T.PerspectiveCamera(24,1.2,.035,260);
  camera.position.copy(eye);
  camera.lookAt(0,.43,.38);
  camera.updateMatrixWorld();
  const ray = new T.Raycaster();
  for (const x of [-1,0,1]) {
    ray.setFromCamera(new T.Vector2(x,1),camera);
    const [hit] = ray.intersectObject(hall);
    assert.ok(hit && hit.point.z < -2, 'visible gap above the workshop');
  }
});
