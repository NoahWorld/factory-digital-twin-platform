import {resolve} from 'node:path';
import {backupKey,verifyBackup} from './twin-backup.mjs';
if(process.argv.length!==4)throw Error('Expected backup directory and a NEW output directory on protected storage.');
await verifyBackup(resolve(process.argv[2]),await backupKey(),resolve(process.argv[3]));
console.log('Authenticated postgres.dump and objects.tar extracted. Restore only into an isolated environment.');
