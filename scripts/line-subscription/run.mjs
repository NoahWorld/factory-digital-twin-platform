import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pythonCommand } from '../line-demo/python.mjs';
import { host } from '../line-sources/demo.mjs';
import { checkTools, launchJava, secret, stores } from '../line-sources/stores.mjs';
import { prepareModel, loadFixture, instrument } from './fixture.mjs';
import { measure } from './measure.mjs';
import { feed } from './feed.mjs';

const web = resolve(import.meta.dirname,'../../apps/web');
const vite = pathToFileURL(createRequire(join(web,'package.json')).resolve('vite')).href;
const {build} = await import(vite);
const {chromium,request} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const port=18875, origin='http://'+host+':'+port;

async function prepare({api,env},login,config,model) {
  const client = await request.newContext({baseURL:api});
  async function call(path,data,method='POST',headers={}) {
    const response=await client.fetch('/api/v1'+path,{data,method,headers:{Origin:origin,...headers},maxRedirects:0});
    if(!response.ok()) throw Error(method+' '+path+' HTTP '+response.status());
    return response.status()===204 ? null : response.json();
  }
  try {
    await call('/auth/bootstrap',{displayName:'测试管理',email:'admin@local.test',password:secret()},'POST',
      {'X-Bootstrap-Token':env.BOOTSTRAP_TOKEN});
    await call('/users',{displayName:'订阅验证',email:'test@local.test',loginName:login.identifier,
      password:login.password,role:'guest_editor',modules:['2d','3d']});
    await call('/auth/logout',{});
    await call('/auth/login',login);
    const ids=[];
    const file=readFileSync(model);
    for (const [name,cameraView] of [['SMT-U2 折返线实时监控','isometric'],['SMT-U2 工位布置总览','top']]){
      const {project}=await call('/projects',{name,projectType:'3d'});
      const path='/projects/'+project.id;
      const {modelAsset}=await call(path+'/model-assets?filename=SMT-U2.glb',file,'POST',{'Content-Type':'model/gltf-binary'});
      const settings={showGrid:false,cameraFov:42,autoRotate:false,cameraView,modelScale:1,keyLightColor:'#fff2db',
        rotationSpeed:0.35,animationSpeed:1,playAnimations:false,backgroundColor:'#e7edf1',backgroundOpacity:1,
        keyLightIntensity:2.1,preventBottomView:true,environmentLightColor:'#e0ecf5',environmentLightIntensity:0.9};
      const instance={id:'smt-u2',label:'SMT-U2 八工位折返线',assetId:null,visible:true,animation:{speed:1,enabled:false},
        sortOrder:0,transform:{scale:[1,1,1],position:[0,0,0],rotation:[0,0,0]},appearance:{color:null,opacity:1},
        renderMode:'interactive',modelAssetId:modelAsset.id};
      const {scene}=await call(path+'/scene',undefined,'GET');
      await call(path+'/scene',{expectedRevision:scene.revision,settings,upsertInstances:[instance],deleteInstanceIds:[]},'PATCH');
      if(!ids.length) for(const b of config.bindings) b.target.modelAssetId=modelAsset.id;
      ids.push(project.id);
    }
    await call('/auth/logout',{});
    return ids;
  } finally { await client.dispose(); }
}

async function run(remove) {
  const scratch=mkdtempSync(join(tmpdir(),'smt-preview-'));
  remove.push(()=>rmSync(scratch,{recursive:true,force:true}));
  const model=prepareModel(scratch);
  const {config,curves}=loadFixture(model);
  const tools=checkTools();
  const output=mkdtempSync(join(tmpdir(),'smt-subscription-'));
  console.log('本地订阅采集目录',output);
  process.chdir(output);
  const options={root:web,logLevel:'warn',build:{outDir:join(scratch,'dist'),emptyOutDir:true},
    cacheDir:join(scratch,'cache'),define:{'import.meta.env.VITE_API_BASE_URL':'""'}};
  await build({...options,plugins:[instrument]});
  const login={identifier:'smt-test',password:secret()};
  const local=await stores(remove,tools);
  local.env.ALLOWED_ORIGINS=origin;
  const setup=await launchJava(tools,local,[],remove);
  const [id,aux]=await prepare(local,login,config,model);
  await setup.stop();
  const stream=await feed(curves,remove);
  await launchJava(tools,local,[{tenant:'local',project:id,...stream.config,...stream.auth}],remove);
  config.connection={protocol:'mqtt',...stream.config,timestampPath:'timestamp',intervalMs:250,timeoutMs:5000};
  writeFileSync('smt-config.json',JSON.stringify(config));
  // Keep Vite's own SIGTERM handler out of the process owning the temporary containers.
  const server=new Worker(new URL('preview.mjs',import.meta.url),{workerData:{vite,options,
    preview:{host,port,strictPort:true,cors:false,proxy:{'/api':{target:local.api,changeOrigin:true,ws:true}}}}});
  remove.push(()=>server.terminate());
  await once(server,'message');
  const session=async client=>{
    await client.post(origin+'/api/v1/auth/login',{data:login,headers:{Origin:origin},failOnStatusCode:true,maxRedirects:0});
  };
  const client=await request.newContext();
  try {
    await session(client);
    const path=origin+'/api/v1/projects/'+id+'/twin-drive';
    const {revision}=await (await client.get(path,{failOnStatusCode:true})).json();
    await client.put(path,{data:{expectedRevision:revision,config},headers:{Origin:origin},failOnStatusCode:true});
  } finally {await client.dispose();}
  const chrome=process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'};
  const browser=await chromium.launch({...chrome,
    headless:true,args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  remove.push(()=>browser.close());
  await measure({browser,session,stream,origin,id,aux});
  execFileSync(pythonCommand(),[join(import.meta.dirname,'stats.py'),output,join(output,'证据')],{
    windowsHide:true, stdio:'inherit', env:{...process.env, PYTHONUTF8:'1'}
  });
}

const remove=[];
try {
  const shutdown = Promise.race(['SIGINT','SIGTERM'].map(signal=>once(process,signal))).then(()=>{throw Error('订阅采集被中断');});
  await Promise.race([run(remove),shutdown]);
} finally {
  for(const close of remove.reverse()){
    try {await close();} catch(error){console.error('清理订阅测试资源失败',error.message);process.exitCode=1;}
  }
}
