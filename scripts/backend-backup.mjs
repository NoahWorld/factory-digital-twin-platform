// Pause only writers for this local stack. No plaintext files, credentials or keys in the backup.
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {backupKey,createBackup,commandOutput} from './twin-backup.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const compose=['compose','--env-file','deploy/local/.env','-f','deploy/local/compose.yml','-f','deploy/local/capture.compose.yml','--profile','capture'];
const run=(args,options={})=>execFileSync('docker',[...compose,...args],{cwd:root,stdio:'inherit',...options});
const key=await backupKey();
const parent=resolve(root,'deploy/local/.local/backups');
mkdirSync(parent,{recursive:true,mode:0o700});
const destination=join(parent,new Date().toISOString().replaceAll(':','-'));
const running=run(['ps','--services','--status','running'],{encoding:'utf8',stdio:'pipe'}).trim().split(/\s+/);
const pause=['api','collector','worker','capture-worker','storage'].filter(s=>running.includes(s));
if(!running.includes('postgres')||!running.includes('storage'))throw new Error('PostgreSQL and storage must be running before backup.');
const storage=run(['ps','-q','storage'],{encoding:'utf8',stdio:'pipe'}).trim();
if(!/^[0-9a-f]{12,64}$/.test(storage))throw Error('Expected one running storage container.');
try {
  run(['stop',...pause]);
  await createBackup(destination,key,name=>commandOutput('docker',name==='postgres.dump'
    ? [...compose,'exec','-T','postgres','pg_dump','-U','twin','-d','factory_twin','--format=custom','--no-owner','--no-acl']
    : ['cp',storage+':/data/.','-'],root));
} finally {
  run(['start',...pause]);
}
console.log('Encrypted backup completed: '+destination);
