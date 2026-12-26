import assert from 'node:assert/strict';
import test from 'node:test';
import { sample, sourceConfig, bindCart, localSession } from './demo.mjs';

test('a full round trip moves 3.5 m, turns and stays inside the 4 m rail', () => {
  const trip = Array.from({length: 57}, (_, i) => sample(i * 250));
  assert.deepEqual([trip[0].position,trip[28].position,trip[56].position],[0.25,3.75,0.25]);
  assert.ok(trip.every((v,i) => v.active && Date.parse(v.timestamp) === i * 250));
  assert.equal(new Set(trip.map(v => v.position)).size,29);
});

test('only the loopback endpoints, no credentials, reach the browser', () => {
  assert.deepEqual(sourceConfig('mqtt', 32101), {url:'mqtt://127.0.0.1:32101', credentialRef:'cart-mqtt',topic:'smt/line1'});
  assert.deepEqual(sourceConfig('jdbc', 32102), {url:'jdbc:postgresql://127.0.0.1:32102/factory_twin',credentialRef:'cart-jdbc',view:'public.current_state'});
  assert.throws(() => sourceConfig('other', 32102));
  assert.throws(() => sourceConfig('mqtt', '1234@x'));
});

test('cart and cargo share the same position with no missing parent binding', () => {
  const config = {points:[{id:'agv-position'}],bindings:['agv-travel','cargo-z','robot-base'].map(id => ({id, parentBindingId:'discarded'}))};
  const bound = bindCart(config, 'mqtt', sourceConfig('mqtt', 32101));
  assert.equal(bound.bindings.length,2);
  for(const b of bound.bindings){
    assert.equal(b.pointId, bound.points[0].id);
    assert.equal(b.parentBindingId, null);
    assert.equal(3.75*b.valueScale+b.valueOffset,-.25);
  }
});

test('the 5173 login is never forwarded to the separate Java API', () => {
  assert.equal(localSession('factory_twin_session=real; local_cart_session=demo'),'factory_twin_session=demo');
  assert.equal(localSession('factory_twin_session=real; xlocal_cart_session=other'),'');
  assert.equal(localSession(undefined),'');
});
