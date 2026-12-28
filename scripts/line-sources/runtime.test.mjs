import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { findJava, javaEnv, localDocker } from './runtime.mjs';
import { stores } from './stores.mjs';

const pipe = 'npipe:////./pipe/dockerDesktopLinuxEngine';

test('Docker Desktop and Unix sockets stay pinned even if the active context changes', () => {
  for (const [platform,endpoint] of [['win32',pipe],['win32','npipe:////./pipe/docker_engine'],
    ['darwin','unix:///Users/name/.docker/run/docker.sock'],['linux','unix:///var/run/docker.sock']]) {
    const calls = [];
    const env = {DOCKER_CONTEXT:'desktop-linux', DOCKER_HOST:'tcp://unused:2375'};
    const docker = localDocker(env,platform, (cmd,args,opts) => {
      assert.equal(cmd,'docker');
      if (args[0]==='context') return endpoint+'\r\n';
      calls.push(args);
      assert.equal(opts.env.DOCKER_CONTEXT,undefined);
      assert.equal(opts.env.DOCKER_HOST,undefined);
      assert.equal(opts.windowsHide,true);
      return 'ok\n';
    });
    env.DOCKER_CONTEXT = 'other';
    assert.equal(docker(['version']),'ok');
    docker(['port','container','5432']);
    assert.deepEqual(calls.map(args=>args.slice(0,2)),[['--host',endpoint],['--host',endpoint]]);
  }
});

test('remote, malformed, arbitrary named pipes and non-native transports fail before Docker runs', () => {
  for (const platform of ['win32','linux']) {
    for (const endpoint of ['tcp://127.0.0.1:2375','ssh://remote','npipe:////remote/pipe/docker_engine',
      'npipe:////./pipe/other',pipe+'/extra','unix://host/run/docker.sock',
      platform==='win32'?'unix:///var/run/docker.sock':pipe]) {
      assert.throws(()=>localDocker({DOCKER_HOST:endpoint},platform,()=>assert.fail('Docker invoked')),/本机/);
    }
  }
  assert.throws(()=>localDocker({DOCKER_CONTEXT:'remote',DOCKER_HOST:pipe},'win32',()=> 'ssh://remote'),/本机/);
});

test('isolated stores bind to loopback, use existing local images, remove only their own containers', async () => {
  const calls = [], cleanup = [];
  const docker = localDocker({DOCKER_HOST:pipe},'win32',(_,args)=>{
    const [,endpoint,action,...rest] = args;
    assert.equal(endpoint,pipe);
    calls.push([action,...rest]);
    if (action==='run') {
      assert.equal(rest[rest.indexOf('--pull')+1],'never');
      assert.match(rest[rest.indexOf('-p')+1],/^127\.0\.0\.1::\d+$/);
      return 'fixture-'+calls.length;
    }
    if (action==='port') return '127.0.0.1:32'+String(calls.length).padStart(3,'0');
    assert.equal(action,'rm');
    return '';
  });
  const {env} = await stores(cleanup,{docker});
  assert.equal(env.SERVER_ADDRESS,'127.0.0.1');
  assert.match(env.DATABASE_URL,/^jdbc:postgresql:\/\/127\.0\.0\.1:32002\//);
  assert.equal(env.VALKEY_PORT,'32004');
  assert.equal(env.S3_ENDPOINT,'http://127.0.0.1:32006');
  for (const close of cleanup.reverse()) close();
  assert.deepEqual(calls.slice(-3),[5,3,1].map(i=>['rm','-f','fixture-'+i]));
});

test('Java probe skips Java 8, respects an explicit executable and keeps the sandbox environment separate', () => {
  const java = resolve('JDK 21/bin/java.exe');
  const env = {JAVA_HOME:resolve('Old Java'), PATH:'tools', SYSTEMROOT:'Windows', TEMP:'temp',
    DATABASE_URL:'live', JAVA_TOOL_OPTIONS:'-Xmx2g', SPRING_PROFILES_ACTIVE:'prod'};
  assert.equal(findJava(env,'win32',path=>path==='java'?21:8),'java');
  assert.equal(findJava({...env,LINE_JAVA:java},'win32',()=>25),java);
  assert.throws(()=>findJava({...env,LINE_JAVA:java},'win32',()=>8),/Java 21/);
  assert.throws(()=>findJava(env,'win32',()=>0),/Java 21/);
  assert.deepEqual(javaEnv(env),{PATH:'tools',SYSTEMROOT:'Windows',TEMP:'temp'});
});
