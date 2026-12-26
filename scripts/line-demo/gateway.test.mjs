import {test} from 'node:test';
import assert from 'node:assert/strict';
import {route} from './gateway.mjs';

const viewer={modules:['3d'],roles:[]},admin={...viewer,roles:['platform_admin']};
const origin='http://127.0.0.1:5173';
test('only fixed paths and local authenticated 3D users can access the simulation',()=>{
  assert.equal(route('GET','/state',null),401);
  assert.equal(route('GET','/state',{...admin,modules:[]}),403);
  assert.equal(route('GET','/state',viewer),'control');
  assert.equal(route('GET','/status',viewer),'video');
  assert.equal(route('GET','/project.json',viewer),'asset');
  for(const path of ['/state?url=evil','/..','/../.env','/commands','//host','/admin','/'])assert.equal(route('GET',path,admin),404);
});
test('cross origin and non-admin controls are refused',()=>{
  assert.equal(route('POST','/commands',viewer,origin),403);
  assert.equal(route('POST','/commands',admin,'https://elsewhere.example'),403);
  assert.equal(route('POST','/commands',admin),403);
  assert.equal(route('POST','/commands',admin,origin),'control');
});
