import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,readFile,readdir,writeFile,rm} from 'node:fs/promises';
import {backupKey,createBackup,verifyBackup,commandOutput} from './twin-backup.mjs';

async function fixture(t){
  const base=await mkdtemp(join(tmpdir(),'twin-backup-test-'));
  t.after(()=>rm(base,{recursive:true,force:true}));
  const file=join(base,'external-key');
  await writeFile(file,randomBytes(32).toString('base64'),{mode:0o600});
  return {base,dir:join(base,'backup'),key:await backupKey(file)};
}

test('both streams must authenticate, with no secrets or plaintext in the backup',async t=>{
  const {base,dir,key}=await fixture(t);
  const values={'postgres.dump':randomBytes(200000),'objects.tar':randomBytes(131073)};
  await createBackup(dir,key,name=>Readable.from([values[name]]));
  assert.deepEqual((await readdir(dir)).sort(),['manifest.json','objects.tar.gcm','postgres.dump.gcm']);
  await verifyBackup(dir,key);
  await verifyBackup(dir,key,join(base,'ok'));
  for(const name of Object.keys(values))
    assert.deepEqual(await readFile(join(base,'ok',name)),values[name]);
  await assert.rejects(verifyBackup(dir,randomBytes(32)));
  const path=join(dir,'objects.tar.gcm');
  const buf=await readFile(path);
  buf[2]^=1;
  await writeFile(path,buf);
  await assert.rejects(verifyBackup(dir,key,join(base,'bad')));
  assert.deepEqual(await readdir(join(base,'bad')),[]);
});
test('a failed dump does not receive a success manifest',async t=>{
  const {dir,key}=await fixture(t);
  await assert.rejects(createBackup(dir,key,()=>commandOutput(process.execPath,
    ['-e','process.stdout.write("partial");process.exitCode=3'])));
  assert(!(await readdir(dir)).includes('manifest.json'));
});
