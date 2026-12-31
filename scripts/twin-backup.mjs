import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,readFile,writeFile,unlink,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {Writable} from 'node:stream';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

const names=['postgres.dump','objects.tar'];

export async function backupKey(file=process.env.TWIN_BACKUP_KEY_FILE) {
  if (!file) throw Error('Set TWIN_BACKUP_KEY_FILE to a separate, protected 32-byte Base64 backup key.');
  const text=(await readFile(file,'utf8')).trim();
  const key=Buffer.from(text,'base64');
  if(key.length!==32 || key.toString('base64')!==text)throw Error('Invalid backup key.');
  return key;
}

// Both the stream and its producing process must succeed before a manifest can be committed.
export async function* commandOutput(command,args,cwd){
  const child=spawn(command,args,{cwd,stdio:['ignore','pipe','inherit'],windowsHide:true});
  const result=once(child,'close').catch(()=>[null]);
  try{
    yield* child.stdout;
    const [code]=await result;
    if(code!==0)throw Error('Backup source did not complete.');
  }finally{
    if(child.exitCode==null)child.kill();
    await result;
  }
}

function context(meta,name){
  return Buffer.from(JSON.stringify([meta.version,meta.id,meta.createdAt,name]));
}

export async function createBackup(directory,key,source){
  const meta={version:2,id:randomUUID(),createdAt:new Date().toISOString(),files:{}};
  await mkdir(directory,{mode:0o700});
  for(const name of names){
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(context(meta,name));
    const path=join(directory,name+'.gcm');
    await pipeline(source(name),cipher,createWriteStream(path,{flags:'wx',mode:0o600}));
    if((await stat(path)).size===0)throw Error('Empty backup component: '+name);
    meta.files[name]={iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64')};
  }
  await writeFile(join(directory,'manifest.json'),JSON.stringify(meta),{flag:'wx',mode:0o600});
}

export async function verifyBackup(directory,key,output){
  const meta=JSON.parse(await readFile(join(directory,'manifest.json'),'utf8'));
  if(meta.version!==2)throw Error('Expected a version 2 backup.');
  // A private, new directory only. No consumer may open the output until BOTH tags validate.
  if(output)await mkdir(output,{mode:0o700});
  const temporary=[];
  try {
    for(const name of names){
      const file=meta.files[name], iv=Buffer.from(file.iv,'base64'), tag=Buffer.from(file.tag,'base64');
      if(iv.length!==12 || tag.length!==16)throw Error('Invalid backup metadata.');
      const cipher=createDecipheriv('aes-256-gcm',key,iv,{authTagLength:16});
      cipher.setAAD(context(meta,name));
      cipher.setAuthTag(tag);
      const path=output && join(output,name);
      if(path)temporary.push(path);
      await pipeline(createReadStream(join(directory,name+'.gcm')),cipher,
        path?createWriteStream(path,{flags:'wx',mode:0o600}):new Writable({write(chunk,enc,done){done();}}));
    }
  }catch(err){
    for(const path of temporary)await unlink(path).catch(()=>{});
    throw err;
  }
}
