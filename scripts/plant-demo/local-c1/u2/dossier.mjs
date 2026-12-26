import { generate } from '../dossier.mjs';
import * as line from './line.mjs';

if (process.argv.length !== 4) throw Error('用法：node dossier.mjs /path/to/SMT-U2.glb /path/to/工程数据');
generate(process.argv[2], process.argv[3], {
  ...line,
  lineSource: 'scripts/plant-demo/local-c1/u2/line.mjs',
  sourceNote: '本地模拟，未接入现场设备，仅供演示',
  materialLabels: { yellow: '安全橙', blue: '橙色', glass: '烟灰透明护板', mint: '绿色灯光' },
});
