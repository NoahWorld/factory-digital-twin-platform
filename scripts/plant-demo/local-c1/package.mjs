// Bundle one local, self-contained viewer without creating a server or publishing any files.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const web=resolve(here,'../../../apps/web');
const requireWeb=createRequire(join(web,'package.json'));
const { build }=createRequire(requireWeb.resolve('vite/package.json'))('esbuild');
const dest=resolve(process.argv[2]);
const text=file=>readFileSync(join(here,file),'utf8');
const meta=JSON.parse(readFileSync(join(dest,'工程数据/model.json'),'utf8'));
const folded=meta.lineId==='SMT-U2';
const glb=readFileSync(join(dest,folded?'SMT-U2.glb':'SMT-01.glb'));
const plugins=folded?[{name:'folded',setup(api){
  api.onResolve({filter:/^\.\/stage\.mjs$/},()=>({path:join(here,'u2/stage.mjs')}));
  api.onResolve({filter:/plant\/line\.ts$/},args=>args.resolveDir===here?{path:join(here,'u2/line.mjs')}:undefined);
}}]:[];
if (meta.sha256!==createHash('sha256').update(glb).digest('hex')) throw Error('GLB 与工程档案版本不一致，请重新生成工程数据');
const result=await build({entryPoints:[join(here,'viewer.mjs')],format:'iife',plugins,bundle:true,write:false,
  minify:true,target:['chrome110','safari16.4'],nodePaths:[join(web,'node_modules')],legalComments:'inline'});
const license=readFileSync(resolve(dirname(requireWeb.resolve('three')),'../LICENSE'),'utf8');
const layout=text('index.html');
const html=(folded?layout.replaceAll('SMT-01','SMT-U2').replaceAll('精密贴装线','折返贴装线')
  .replace('重算从空线开始。','重算保留当前时刻。').replace('value="1208"','value="1331"'):layout)
  .replace('/*STYLE*/',()=>text('viewer.css')+(folded?'\n'+text('u2/override.css'):''))
  .replace('<!--THREE-->',()=>'<!--\n'+license+'\n-->')
  .replace('/*DATA*/',()=>JSON.stringify(meta).replace(/</g,'\\u003c'))
  .replace('/*GLB*/',()=>glb.toString('base64'))
  .replace('/*JS*/',()=>result.outputFiles[0].text.replaceAll('</script','<\\/script'));
const output=join(dest,'打开产线.html');
writeFileSync(output,html);
console.log(output,Buffer.byteLength(html),'bytes');
