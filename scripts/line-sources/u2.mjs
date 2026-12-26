import { readFileSync } from 'node:fs';
import { host } from './demo.mjs';

const name = 'SMT-U2 示范线 · 模拟工程';
const title = 'U2 产线 · 发布版 1.0';

// Only called while bootstrapping a newly allocated, disposable project store.
export async function publishU2(call, filename) {
  const file = readFileSync(filename);
  if (file.toString('ascii',0,4)!=='glTF' || file.readUInt32LE(8)!==file.length) {
    throw Error('LINE_MODEL 需要完整的 SMT-U2 GLB 模型文件');
  }
  const {project} = await call('/projects',{name,projectType:'3d'});
  const path = '/projects/'+project.id;
  const {modelAsset} = await call(path+'/model-assets?filename=SMT-U2.glb',file);
  if (modelAsset.state !== 'ready') throw Error('U2 资源上传后未就绪，状态 '+modelAsset.state);
  const {scene} = await call(path+'/scene');
  const instance = {id:'smt-u2',assetId:null,label:'SMT-U2 精细化模型',modelAssetId:modelAsset.id,
    renderMode:'interactive',sortOrder:0,visible:true,transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}};
  await call(path+'/scene',{expectedRevision:0,
    settings:{...scene.settings,showGrid:false,backgroundColor:'#182430',modelScale:1.2},
    upsertInstances:[instance],deleteInstanceIds:[]},'PATCH');
  const draft = await call(path+'/publications/draft');
  if (draft.resourceCount!==1 || draft.projectCount!==1) throw Error('U2 发布草稿的工程或资源数不匹配');
  const version = await call(path+'/publications',{title,expectedDraftHash:draft.draftHash});
  await call(path+'/publications/'+version.versionId+'/activate',{expectedPointerRevision:0});
  return project.id;
}

export async function verifyU2(call, project, filename) {
  const path = '/projects/'+project+'/publications';
  const {version} = await call(path+'/active');
  if (version.title!==title || version.snapshot.resources.length!==1) throw Error('当前发布版本与 U2 演示不一致');
  const content = path+'/'+version.id+'/resources/'+version.snapshot.resources[0].id+'/content';
  const link = await call(content,undefined,'GET',{},true);
  if (link.protocol!=='http:' || link.hostname!==host) throw Error('非本机资源，拒绝访问');
  const response = await fetch(link,{redirect:'error',signal:AbortSignal.timeout(15000)});
  const file = readFileSync(filename);
  if (!response.ok || !file.equals(Buffer.from(await response.arrayBuffer()))) throw Error('已发布模型与源文件不一致');
  console.log('当前运行版本',version.title,'已校验',file.length,'字节');
}
