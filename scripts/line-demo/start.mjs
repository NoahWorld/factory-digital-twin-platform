import {createHash,randomBytes} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {copyFileSync,mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
import {gateway} from './gateway.mjs';
import {serve} from '../line-control/service.mjs';

const root=fileURLToPath(new URL('../../deploy/local/.local/line-demo/',import.meta.url));
const here=fileURLToPath(new URL('../plant-demo/local-c1/',import.meta.url));
const model=join(root,'SMT-U2.glb');
const token=randomBytes(32).toString('hex');
const server=gateway(root,token);
let control,video,closing=false;
async function stop(code) {
  if (closing) return;
  closing=true;
  server.close();
  server.closeAllConnections();
  video?.kill();
  await control?.close();
  process.exitCode=code;
}
try {
  await once(server.listen(18866,'127.0.0.1'),'listening');
  mkdirSync(root,{recursive:true,mode:0o700});
  if (process.env.LINE_MODEL) {
    const original = process.env.LINE_MODEL;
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
  video=spawn('python3',['-B',fileURLToPath(new URL('../line-video/video.py',import.meta.url))],{
    stdio:'inherit',env:{...process.env,LINE_MODEL:model,LINE_TOKEN:token}
  });
  video.on('error',error=>{console.error('视频源启动失败',error);void stop(1);});
  video.on('exit',(code,signal)=>{
    if (!closing) { console.error('视频服务已退出',code,signal); void stop(1); }
  });
  console.log('SMT-U2 运行台 http://127.0.0.1:5173/#/plant-lines?demo=u2 ，视频预热中。退出请按 Ctrl+C。');
  for (const signal of ['SIGTERM','SIGINT']) process.on(signal,()=>void stop(0));
} catch(error) {
  console.error(error);
  await stop(1);
}
