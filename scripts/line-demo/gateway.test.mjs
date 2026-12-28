import {test} from 'node:test';
import assert from 'node:assert/strict';
import {route, platformOrigin, gateway} from './gateway.mjs';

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

test('published simulation must opt into a single trusted site', async t => {
  const site = 'https://demo.example.test:8443';
  assert.equal(platformOrigin().origin,origin);
  assert.equal(platformOrigin(site).origin,site);
  assert.equal(platformOrigin('http://127.0.0.1:4173').port,'4173');
  for (const bad of ['*','http://demo.example.test','https://x.test/path','https://user:password@x.test',
      'file:///test', 'https://x.test?port=123','https://x.test#ignored','http://127.0.0.1.example.test']) {
    assert.throws(()=>platformOrigin(bad));
  }
  assert.equal(route('POST','/commands',admin,origin,site),403);
  assert.equal(route('POST','/commands',viewer,site,site),403);
  assert.equal(route('POST','/commands',admin,site,site),'control');
  assert.equal(route('GET','/sources',viewer,origin),'sources');
  assert.equal(route('GET','/sources',admin,site,site),404);
  const server = gateway('.', 'test', site);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const http = await import('node:http');
  const probe = headers=>new Promise((resolve,reject)=>{
    http.get({host:'127.0.0.1',port:server.address().port,path:'/__line/state',headers},res=>{
      res.resume();
      resolve(res.statusCode);
    }).on('error',reject);
  });
  const host = new URL(site).host;
  assert.equal(await probe({host,origin:site}),401);
  assert.equal(await probe({host,origin}),403);
  assert.equal(await probe({host,origin:site,'sec-fetch-site':'cross-site'}),403);
  assert.equal(await probe({host:'127.0.0.1:5173','x-forwarded-host':host,origin:site}),403);
});
