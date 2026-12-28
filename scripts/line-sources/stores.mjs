import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { accessSync, constants, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { host, origin, sample, sourceConfig } from './demo.mjs';
import { findJava, javaEnv, localDocker } from './runtime.mjs';

export const secret = () => randomBytes(24).toString('hex');

export function checkTools() {
  const backend = process.env.TWIN_BACKEND_DIR || resolve(import.meta.dirname,'../../../factory-digital-twin-backend');
  const jar = resolve(backend,'target/backend-0.1.0.jar');
  try { accessSync(jar, constants.R_OK); }
  catch { throw Error('无法读取 '+jar+'，请先打包 Java 后端或设置 TWIN_BACKEND_DIR。'); }
  const schema = statSync(resolve(backend,'src/main/resources/contracts/configuration.schema.json'),{throwIfNoEntry:false});
  if (schema && schema.mtimeMs>statSync(jar).mtimeMs) {
    console.warn('后端 JAR 早于当前数据源配置文件，可能拒绝 MQTT 或 JDBC 绑定。请重新打包后端或将 TWIN_BACKEND_DIR 指向最新构建目录。');
  }
  return { jar, java:findJava(), docker:localDocker() };
}

function container(docker, remove, image, port, store, env, args=[]) {
  const flags = Object.keys(env).flatMap(k => ['--env',k]);
  const id = docker(['run','--rm','--pull','never','-d','--label','factory-twin.line-sources=local',
    '--tmpfs',store+':rw,size=256m','-p',host+'::'+port,...flags,image,...args],{env});
  remove.push(() => docker(['rm','-f',id]));
  const address = docker(['port',id,String(port)]);
  if (!/^127\.0\.0\.1:\d+$/.test(address)) throw Error('容器未绑定到本机回环地址');
  return {id,port: Number(address.split(':')[1])};
}

export async function stores(remove, {docker}) {
  const key = {DATABASE_PASSWORD:secret(),VALKEY_PASSWORD:secret(),S3_ACCESS_KEY:secret().slice(0,20),S3_SECRET_KEY:secret()};
  const pg = container(docker,remove,'postgres:17-alpine',5432,'/var/lib/postgresql/data',
    {POSTGRES_USER:'twin',POSTGRES_PASSWORD:key.DATABASE_PASSWORD,POSTGRES_DB:'factory_twin'});
  const kv = container(docker,remove,'valkey/valkey:8.1.3-alpine',6379,'/data',{VALKEY_PASSWORD:key.VALKEY_PASSWORD},
    ['sh','-c','exec valkey-server --requirepass "$VALKEY_PASSWORD" --save "" --maxmemory 128mb --maxmemory-policy noeviction']);
  const s3 = container(docker,remove,'chrislusf/seaweedfs:4.47',8333,'/data',
    {AWS_ACCESS_KEY_ID:key.S3_ACCESS_KEY,AWS_SECRET_ACCESS_KEY:key.S3_SECRET_KEY},
    ['mini','-dir=/data','-ip=127.0.0.1','-ip.bind=0.0.0.0','-bucket=factory-twin']);
  const jdbc = sourceConfig('jdbc',pg.port);
  const store = 'http://'+host+':'+s3.port;
  const socket = createServer().listen(0,host);
  await once(socket,'listening');
  const port = socket.address().port;
  socket.close();
  const env = {...key, DATABASE_USER:'twin',DATABASE_URL:jdbc.url,VALKEY_HOST:host,VALKEY_PORT:String(kv.port),
    S3_ENDPOINT:store,S3_PUBLIC_ENDPOINT:store,S3_BUCKET:'factory-twin',BOOTSTRAP_TOKEN:secret(),
    PORT:String(port),SERVER_ADDRESS:host,TWIN_MODE:'api',DEFAULT_TENANT:'local',ALLOWED_ORIGINS:origin,SECURE_COOKIE:'false'};
  return {env,jdbc,pg:{...pg,docker},api:'http://'+host+':'+port};
}

// This is executed after the first Flyway run, in the disposable database only.
export function readOnlyView(pg) {
  const password = secret();
  const sql = [
    "CREATE ROLE cart_reader LOGIN PASSWORD '" + password + "';",
    "CREATE VIEW public.current_state AS SELECT statement_timestamp() AS timestamp,",
    " (3.75-abs(floor(extract(epoch from statement_timestamp()) * 4)::bigint % 56 - 28) / 8.0)::float8 AS position, true AS active;",
    "GRANT USAGE ON SCHEMA public TO cart_reader;",
    "GRANT SELECT ON public.current_state TO cart_reader;"
  ].join('\n');
  pg.docker(['exec','-i',pg.id,'psql','-X','-v','ON_ERROR_STOP=1','-U','twin','-d','factory_twin'],{input:sql});
  return {username:'cart_reader', password};
}

export async function broker(remove) {
  const control = createRequire(new URL('../line-control/package.json', import.meta.url));
  const { Aedes } = await import(pathToFileURL(control.resolve('aedes')));
  const auth = {username:'cart_subscriber',password:secret()};
  const service = await Aedes.createBroker({
    authenticate(_client, user, pass, cb) { cb(null,user === auth.username && pass?.toString() === auth.password); },
    authorizePublish(_client,_packet,cb){cb(Error('只读订阅'))},
    authorizeSubscribe(_client,sub,cb){cb(null,sub.topic === 'smt/line1' ? sub : null)}
  });
  const socket = createServer(service.handle).listen(0,host);
  await once(socket,'listening');
  const config = sourceConfig('mqtt',socket.address().port);
  const timer = setInterval(() => {
    const payload = Buffer.from(JSON.stringify(sample(Date.now())));
    service.publish({cmd:'publish',topic:config.topic,qos:0,retain:false,payload},error => {
      if (error) console.error('MQTT 发布失败', error.message);
    });
  },250);
  remove.push(async () => {
    clearInterval(timer);
    socket.close();
    await new Promise(resolve => service.close(resolve));
  });
  return {config,auth};
}

export async function launchJava({java,jar}, {env, api}, profiles, remove) {
  const proc = spawn(java,['-Xmx416m','-jar',jar],{cwd:import.meta.dirname, windowsHide:true, env:{
    ...javaEnv(),LANG:'en_US.UTF-8',...env,TWIN_SOURCE_PROFILES:JSON.stringify(profiles)
  },stdio:['ignore','pipe','pipe']});
  let tail = '';
  const read = data => { tail = (tail + data.toString()).slice(-5000); };
  proc.stdout.on('data',read);
  proc.stderr.on('data',read);
  const exit = once(proc,'exit');
  const stop = async () => {
    if(proc.exitCode == null && !proc.signalCode) proc.kill();
    await exit;
  };
  remove.push(stop);
  for (let i=0;i<180;i++){
    if (proc.exitCode != null || proc.signalCode) throw Error('启动本机 API 失败\n'+tail);
    try {
      const res = await fetch(api+'/api/v1/auth/bootstrap-status',{signal:AbortSignal.timeout(3000)});
      if (!res.ok) throw Error('API 初始化检查 HTTP '+res.status);
      if ((await res.json()).setupRequired !== !profiles.length) throw Error('演示数据库初始化状态异常');
      return {stop,exit};
    } catch (error) {
      if (error.cause?.code !== 'ECONNREFUSED') throw error;
      await wait(250);
    }
  }
  throw Error('本机 API 启动超时\n'+tail);
}
