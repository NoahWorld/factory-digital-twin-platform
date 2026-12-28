import { fork } from 'node:child_process';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { publishU2, verifyU2 } from './u2.mjs';
import { bindCart, localSession, host, origin, port } from './demo.mjs';
import { launchJava, stores, checkTools, broker, readOnlyView, secret } from './stores.mjs';

const root = resolve(import.meta.dirname,'../../apps/web');
const { createServer } = await import(pathToFileURL(createRequire(join(root,'package.json')).resolve('vite')));
const filename = process.env.LINE_MODEL;
const html = readFileSync(new URL('./sources.html',import.meta.url),'utf8');
const page = filename ? html : html.replace(/<!--U2-->[\s\S]*?<!--\/U2-->/,'');
const isolatedCookie = value => value.replace(/^factory_twin_session=/,'local_cart_session=');

function client(api) {
  let cookie = '';
  async function call(path, data, method = data ? 'POST' : 'GET', extra = {}, getLocation = false) {
    const binary = Buffer.isBuffer(data);
    const response = await fetch(api+'/api/v1'+path,{method,body:binary?data:JSON.stringify(data),
      headers:{Origin:origin,'Content-Type':binary?'model/gltf-binary':'application/json',cookie:cookie.split(';')[0],...extra},
      signal:AbortSignal.timeout(30000),redirect:'manual'});
    if (getLocation && response.status===302) return new URL(response.headers.get('location'));
    if (!response.ok) throw Error(method+' '+path+' 失败 '+response.status+' '+(await response.text()).slice(0,220));
    cookie = response.headers.get('set-cookie') ?? cookie;
    return response.status === 204 ? null : response.json();
  }
  return {call, cookie:() => isolatedCookie(cookie)};
}

async function prepareProjects({api,env},login) {
  const {call} = client(api);
  await call('/auth/bootstrap',{displayName:'演示管理',email:'admin@local.test',password:secret()},'POST',
    {'X-Bootstrap-Token':env.BOOTSTRAP_TOKEN});
  await call('/users',{displayName:'联调演示',email:'cart@local.test',loginName:login.identifier,
    password:login.password,role:'guest_editor',modules:['2d','3d']});
  await call('/auth/logout',{});
  await call('/auth/login',login);
  const project = async (name,projectType) => (await call('/projects',{name,projectType})).project.id;
  const ids = {canvas:await project('小车测点 · 数据源配置','2d'),
    mqtt:await project('搬运单元 · MQTT 订阅','3d'),jdbc:await project('搬运单元 · JDBC 轮询','3d')};
  if (filename) ids.u2 = await publishU2(call,filename);
  await call('/auth/logout',{});
  return ids;
}

async function populate(server, api, login, ids, sources) {
  const example = await server.ssrLoadModule('/src/twin/business-api-example.ts');
  const {call} = client(api);
  await call('/auth/login', login);
  for (const [protocol,config] of Object.entries(sources)) {
    const path = '/projects/'+ids[protocol];
    const drive = bindCart(example.businessApiExampleConfig(),protocol,config);
    await call(path+'/scene',{expectedRevision:0,settings:example.businessApiExampleSettings,
      upsertInstances:example.businessApiExampleInstances,deleteInstanceIds:[]},'PATCH');
    await call(path+'/twin-drive',{expectedRevision:0,config:drive},'PUT');
    const panel = '/projects/'+ids.canvas+'/data-sources';
    const {dataSource} = await call(panel,{name:protocol.toUpperCase()+' · 小车状态',sourceType:protocol,
      config:{...config,intervalSeconds:1,timeoutMs:5000,timestampPath:'$.timestamp'}});
    const {probe} = await call(panel+'/'+dataSource.id+'/test',{});
    const value = probe.fields.find(field => field.path.includes('position'))?.sample;
    if (typeof value !== 'number' || value<0.25 || value>3.75) throw Error(protocol+' 采样值无效');
    console.log(protocol.toUpperCase(),'联调通过，小车行程',value,'m');
  }
  if (ids.u2) await verifyU2(call,ids.u2,filename);
  await call('/auth/logout',{});
}

// Cookie names must differ on 127.0.0.1 because cookies are not scoped to a TCP port.
function isolateProxy(proxy) {
  const send = (out,req) => out.setHeader('cookie',localSession(req.headers.cookie));
  proxy.on('proxyReq',send);
  proxy.on('proxyReqWs',send);
  proxy.on('proxyRes', res => {
    if(res.headers['set-cookie']) res.headers['set-cookie'] = res.headers['set-cookie'].map(isolatedCookie);
  });
}

async function web({api},ids,login,remove) {
  const cacheDir = mkdtempSync(join(tmpdir(),'line-sources-vite-'));
  remove.push(() => rmSync(cacheDir,{recursive:true,force:true,maxRetries:3}));
  const paths = new Map([['/sources/canvas',ids.canvas+'/canvas']]);
  for (const protocol of ['mqtt','jdbc']) {
    paths.set('/sources/'+protocol,ids[protocol]+'/scene-preview');
    paths.set('/sources/'+protocol+'/edit',ids[protocol]+'/scene');
  }
  if (ids.u2) {
    paths.set('/sources/u2/edit',ids.u2+'/scene');
    paths.set('/sources/u2',ids.u2+'/publications/run');
  }
  const portal = (req,res,next) => {
    if (req.url.startsWith('/__line/')) return res.writeHead(404).end();
    if (req.headers.host !== host+':'+port) return res.writeHead(403).end();
    if (req.url === '/sources' && req.method === 'GET') return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8',
      'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"}).end(page);
    if (!paths.has(req.url)) return next();
    if (req.method !== 'POST' || req.headers.origin !== origin) return res.writeHead(403).end();
    const user = client(api);
    user.call('/auth/login',login).then(() => {
      res.writeHead(303,{'Set-Cookie':user.cookie(),'Cache-Control':'no-store',Location:'/#/projects/'+paths.get(req.url)}).end();
    }).catch(error => {console.error('演示登录失败',error.message); res.writeHead(502).end('Demo login failed');});
  };
  // Own the listener so Vite's standalone SIGTERM handler cannot skip disposal of the temporary stores.
  const listener = createHttpServer();
  const server = await createServer({root, cacheDir, logLevel:'warn',
    define:{'import.meta.env.VITE_API_BASE_URL':'""'},
    server:{host,port,middlewareMode:{server:listener},hmr:{server:listener},cors:false,proxy:{'/api':{target:api,ws:true,changeOrigin:true,configure:isolateProxy}}}});
  listener.on('request',(req,res) => portal(req,res,() => server.middlewares(req,res)));
  remove.push(async () => {
    listener.close();
    listener.closeAllConnections();
    await server.close();
  });
  return {server,listener};
}

async function run(remove) {
  const tools = checkTools();
  console.log('准备本机独立演示环境，仅读取预装镜像与已构建的后端 JAR。');
  const local = await stores(remove, tools);
  const mqtt = await broker(remove);
  const login = {identifier:'cart-demo',password:secret()};
  const setup = await launchJava(tools,local,[],remove);
  const projects = await prepareProjects(local, login);
  await setup.stop();
  const dbUser = readOnlyView(local.pg);
  const sources = {mqtt:mqtt.config,jdbc:local.jdbc};
  const profiles = Object.entries(sources).flatMap(([protocol,config]) =>
    [projects.canvas,projects[protocol]].map(project => ({tenant:'local',project,...config,...(protocol==='mqtt'?mqtt.auth:dbUser)})));
  const service = await launchJava(tools,local,profiles,remove);
  const {server,listener} = await web(local,projects,login,remove);
  await populate(server,local.api,login,projects,sources);
  listener.listen(port,host);
  await once(listener,'listening');
  if (process.argv.includes('--verify')) {
    console.log('开始验证隔离工程 '+origin+'/sources，完成后自动回收。');
    const probe = fork(new URL('./verify.cjs', import.meta.url), [], {windowsHide:true});
    remove.push(() => { if (probe.exitCode == null && !probe.signalCode) probe.kill(); });
    const [code] = await once(probe,'exit');
    if (code !== 0) throw Error('隔离工程自动验证未通过');
    return;
  }
  console.log('打开 '+origin+'/sources • Ctrl+C 停止并清理本次演示数据');
  await service.exit;
  throw Error('本机 Java API 已退出');
}

const remove = [];
const shutdown = Promise.race(['SIGINT','SIGTERM'].map(signal => once(process,signal)));
try {
  await Promise.race([run(remove),shutdown]);
} finally {
  for (const close of remove.reverse()) {
    try { await close(); } catch (error) { console.error('清理演示资源失败',error.message); process.exitCode=1; }
  }
}
