import {pythonCommand} from './python.mjs';
import {createHash,randomBytes} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {copyFileSync,mkdirSync,readFileSync,existsSync,writeFileSync,watchFile,unwatchFile} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import {gateway,local,platformOrigin} from './gateway.mjs';
import {serve} from '../line-control/service.mjs';

const root=fileURLToPath(new URL('../../deploy/local/.local/line-demo/',import.meta.url));
const here=fileURLToPath(new URL('../plant-demo/local-c1/',import.meta.url));
const model=join(root,'SMT-U2.glb');
const isLocal=process.argv.includes('--local');
const session=join(root,'windows-session.txt');
const token=randomBytes(32).toString('hex');
const site=platformOrigin(isLocal ? local : process.env.LINE_ORIGIN);
const server=gateway(root,token,site.origin);
const entry=site.origin+'/#/plant-lines?demo=u2';

async function checkLocalPlatform() {
  for (const url of [local, 'http://127.0.0.1:18080']) {
    const result = await fetch(url+'/api/v1/auth/me',{signal:AbortSignal.timeout(4000),redirect:'error'}).catch(()=>null);
    await result?.body?.cancel();
    if (result?.status!==401) throw Error('请先启动本地 Web 和 Java 后端，检查 '+url+' 的登录接口（'+(result?.status ?? '未连接')+'）');
  }
}
let control,video,closing=false,watching=false;
async function stop(code) {
  if (closing) return;
  closing=true;
  if (watching) {
    unwatchFile(session);
    try { writeFileSync(session,'stopped'); } catch { /* The session directory may be gone. */ }
  }
  server.close();
  server.closeAllConnections();
  if (video?.stdin && video.exitCode === null) {
    video.stdin.end();
    const fallback=setTimeout(()=>video.kill(),7000);
    fallback.unref();
    video.once('exit',()=>clearTimeout(fallback));
  } else video?.kill();
  await control?.close();
  process.exitCode=code;
}
try {
  if (isLocal) await checkLocalPlatform();
  const python=pythonCommand();
  await once(server.listen(18866,'127.0.0.1'),'listening');
  if (isLocal) {
    // A Vite process started before the merge can serve index.html for this API.
    const probe = await fetch(local+'/__line/project.json',{signal:AbortSignal.timeout(4000),redirect:'error'});
    await probe.body?.cancel();
    if (probe.status!==401 || !probe.headers.get('content-type')?.startsWith('application/json')) {
      throw Error('前端尚未启用 /__line/ 代理，请重启 apps/web 的 dev 命令后再打开 Start-U2.cmd。');
    }
  }
  mkdirSync(root,{recursive:true,mode:0o700});
  if (isLocal) {
    // Only the CMD instance holding the local gateway port watches this file.
    // Never terminate an unrelated process by port, name or stale PID.
    writeFileSync(session,'running');
  }
  const neighbor=fileURLToPath(new URL('../../../SMT-U2折返线/SMT-U2.glb',import.meta.url));
  const original = process.env.LINE_MODEL || (isLocal && existsSync(neighbor) ? neighbor : null);
  if (original) {
    const manifest = JSON.parse(readFileSync(join(original,'..','工程数据/model.json'),'utf8'));
    const digest = createHash('sha256').update(readFileSync(original)).digest('hex');
    if (manifest.lineId !== 'SMT-U2' || manifest.sha256 !== digest) throw Error('SMT-U2 模型与工程清单不一致');
    copyFileSync(original,model);
  } else {
    execFileSync(process.execPath,['u2/generate.mjs',model],{cwd:here,stdio:'inherit'});
  }
  for (const args of [['u2/dossier.mjs',model,join(root,'工程数据')],['package.mjs',root]]) {
    execFileSync(process.execPath,args,{cwd:here,stdio:'inherit'});
  }
  control=await serve(token);
  video=spawn(python,['-B',fileURLToPath(new URL('../line-video/video.py',import.meta.url))],{
    windowsHide:true,stdio:['pipe','inherit','inherit'],
    env:{...process.env,PYTHONUTF8:'1',LINE_WATCH_STDIN:'1',LINE_MODEL:model,LINE_TOKEN:token}
  });
  video.on('error',error=>{console.error('视频源启动失败',error);void stop(1);});
  video.on('exit',(code,signal)=>{
    if (!closing) { console.error('视频服务已退出',code,signal); void stop(1); }
  });
  console.log('SMT-U2 运行台 '+entry+' ，视频预热中。退出请按 Ctrl+C。');
  if (isLocal) {
    const checkStop=()=>{
      try {
        if (readFileSync(session,'utf8').trim()==='stop') void stop(0);
      } catch { void stop(0); }
    };
    watchFile(session,{interval:500},checkStop);
    watching=true;
    checkStop();
  }
  if (process.connected) process.once('disconnect',()=>void stop(0));
  for (const signal of ['SIGTERM','SIGINT']) process.on(signal,()=>void stop(0));
} catch(error) {
  if (error.code === 'EADDRINUSE') console.error('端口 '+error.port+' 已占用，已有服务保持运行。请检查 '+entry);
  else console.error(error);
  await stop(1);
}
