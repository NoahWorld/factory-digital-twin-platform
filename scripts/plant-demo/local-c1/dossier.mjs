// node dossier.mjs /path/to/SMT-01.glb /path/to/output
// Initial node origins are in the GLB world frame. Station data and simulation come from the selected line module.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as original from '../../../apps/web/src/plant/line.ts';

const { Matrix4, Vector3, Quaternion } = createRequire(new URL('../../../apps/web/package.json', import.meta.url))('three');
const version = '1.0';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const round = x => Number(x.toFixed(6));

function parseGlb(bytes) {
  if (bytes.length < 28 || bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 ||
      bytes.readUInt32LE(8) !== bytes.length || bytes.toString('ascii', 16, 20) !== 'JSON') {
    throw Error('需要完整的 glTF 2.0 二进制文件');
  }
  const end = 20 + bytes.readUInt32LE(12);
  if (end + 8 > bytes.length || bytes.toString('ascii', end + 4, end + 8) !== 'BIN\0' ||
      end + 8 + bytes.readUInt32LE(end) !== bytes.length) throw Error('缺失或截断的 GLB 二进制数据块');
  const gltf = JSON.parse(bytes.subarray(20, end));
  if (gltf.buffers?.length !== 1 || gltf.buffers[0].uri || gltf.buffers[0].byteLength > bytes.length - end - 8 ||
      gltf.images?.some(i => i.uri ? !i.uri.startsWith('data:') : !gltf.bufferViews?.[i.bufferView])) {
    throw Error('模型包含外部资源或缺失内嵌数据，请导出自包含 GLB');
  }
  return gltf;
}

function localMatrix(node) {
  if (node.matrix) return new Matrix4().fromArray(node.matrix);
  return new Matrix4().compose(
    new Vector3(...(node.translation ?? [0, 0, 0])),
    new Quaternion(...(node.rotation ?? [0, 0, 0, 1])),
    new Vector3(...(node.scale ?? [1, 1, 1])),
  );
}

const labels = {
  LineDeck: '产线地台', Workshop: '车间环境', FeederCart: '供料车', AGV: '自动导引运输车',
  lights: '状态指示灯', lift: '料框升降台', pusher: '推板机构', hmi: '操作面板',
  cover: '防护罩', squeegee: '印刷刮刀', table: '印刷工作台', bridge: '横梁', camera: '检测相机',
  head: '贴装头', nozzles: '吸嘴组', reels: '供料卷盘', elevator: '缓存升降台', fan: '回流风扇',
};
const materials = {
  ivory:'象牙白', dark:'深灰', blue:'蓝色', steel:'钢材', alloy:'合金', rubber:'橡胶', yellow:'黄色',
  red:'红色', black:'黑色', jade:'碧绿', brass:'黄铜', floor:'地面', glass:'玻璃', shade:'深色透明',
  mint:'薄荷绿灯光', ice:'浅蓝灯光', lamp:'指示灯光', laser:'扫描光', heat:'热辐射', atlas:'标识贴图',
};

function nodeLabel(node, parent, stationRoot, surfaces) {
  if (stationRoot) return stationRoot.label;
  if (node.extras?.label) return node.extras.label;
  if (node.mesh != null) {
    const key = node.name?.split('-').at(-1);
    const surface = Object.hasOwn(surfaces, key) ? surfaces[key] + '网格' : '网格';
    return parent ? parent.label + '·' + surface : surface;
  }
  if (Object.hasOwn(labels, node.name)) return labels[node.name];
  const board = /^(PCB|IC)_(\d+)$/.exec(node.name);
  if (board) return (board[1] === 'PCB' ? '板件显示槽 ' : '元件显示槽 ') + board[2];
  const part = /_([a-z]+)(\d*)$/.exec(node.name);
  if (part && Object.hasOwn(labels, part[1])) return labels[part[1]] + (part[2] ? ' ' + (+part[2] + 1) : '');
  return '装配节点';
}

function animationTargets(gltf) {
  const targets = gltf.nodes.map(() => []);
  for (const [a, clip] of (gltf.animations ?? []).entries()) {
    for (const [c, { target, sampler }] of clip.channels.entries()) {
      if (!Number.isInteger(target.node) || !targets[target.node] || !clip.samplers[sampler] || !target.path) {
        throw Error(`无效动画通道 animations[${a}].channels[${c}]`);
      }
      targets[target.node].push(`[${a}:${c}] ${clip.name ?? ''} / ${target.path}`);
    }
  }
  return targets;
}

function inventory(gltf, run, { lineId, stations, centers, DWELL, materialLabels }) {
  const surfaces = { ...materials, ...materialLabels };
  const equipment = stations.map((s, index) => ({
    ...s, deviceId: lineId + '-' + String(index + 1).padStart(2, '0'),
    centerX: round(centers[s.id]), cycle: run.cycles[s.id],
    dwellSeconds: s.id === 'reflow' ? DWELL : run.cycles[s.id],
    ...(run.takt && { effectiveCycleSeconds: run.takt[s.id] }),
    ...(run.settings.capacity != null && { capacity: s.id === 'buffer' ? run.settings.capacity : null }),
    nodeCount: 0, channelCount: 0,
  }));
  const targets = animationTargets(gltf);
  const nodes = [];
  function visit(index, parent, parentWorld, owner) {
    const node = gltf.nodes[index];
    if (!Number.isInteger(index) || !node || nodes[index]) throw Error('节点引用无效、循环或重复挂载，索引 ' + index);
    if (node.mesh != null && (!Number.isInteger(node.mesh) || !gltf.meshes[node.mesh])) {
      throw Error('节点引用的网格无效，索引 ' + index);
    }
    const world = new Matrix4().multiplyMatrices(parentWorld, localMatrix(node));
    const origin = new Vector3().setFromMatrixPosition(world).toArray().map(round);
    if (!origin.every(Number.isFinite)) throw Error('节点空间变换无效，索引 ' + index);
    const name = node.name ?? '';
    const path = (parent?.path ?? '') + '/[' + index + ']' + name.replaceAll('~','~0').replaceAll('/','~1');
    const id = node.extras?.station;
    const root = equipment.find(s => s.id === id);
    if (id != null) {
      if (!root || owner || root.nodeCount) throw Error('工位标识无效、嵌套或重复 ' + id);
      if (root.centerZ != null && (Math.abs(origin[0] - root.centerX) > 1e-5 || Math.abs(origin[2] - root.centerZ) > 1e-5)) {
        throw Error('工位中心坐标不一致 ' + id);
      }
      const { deviceId, pitchM, nominalCycleSeconds } = node.extras;
      if (deviceId != null && deviceId !== root.deviceId) throw Error('设备编号不一致 ' + id);
      if (pitchM != null && pitchM !== root.width) throw Error('工位长度不一致 ' + id);
      if (nominalCycleSeconds != null && nominalCycleSeconds !== root.cycle) throw Error('工位节拍不一致 ' + id);
      Object.assign(root, { nodeIndex: index, nodeName: name, nodePath: path });
    }
    const station = root ?? owner;
    const channels = targets[index];
    if (station) {
      station.nodeCount++;
      station.channelCount += channels.length;
    }
    const type = root ? '工位' : node.mesh != null ? '网格' : node.extras?.board != null ? '板件显示槽' : '装配组';
    const row = { index, parentIndex: parent?.index, parentPath: parent?.path, path, name, type,
      label: nodeLabel(node, parent, root, surfaces), deviceId: station?.deviceId, mesh: node.mesh, channels, origin };
    nodes[index] = row;
    for (const child of node.children ?? []) visit(child, row, world, station);
  }
  const scene = gltf.scenes[gltf.scene ?? 0];
  if (scene.extras?.lineId && scene.extras.lineId !== lineId) throw Error('产线标识不一致 ' + scene.extras.lineId);
  for (const index of scene.nodes) visit(index, null, new Matrix4(), null);
  for (const s of equipment) if (!s.nodeCount) throw Error('缺少工位 ' + s.id);
  if (nodes.filter(Boolean).length !== gltf.nodes.length) throw Error('主场景未覆盖全部模型节点');
  return { equipment, nodes };
}

function pointList(equipment, { lineId, phases }) {
  const result = [];
  function add(station, key, label, type, unit, description) {
    const deviceId = station?.deviceId ?? lineId;
    result.push({ id: deviceId + '.' + key, deviceId, stationId: station?.id ?? null, key,
      label: station ? station.label + '·' + label : label, type, unit,
      path: station ? key + '.' + station.id : key, description });
  }
  const states = Object.entries(phases).map(([key, text]) => key + '（' + text + '）').join('、');
  for (const station of equipment) {
    add(station, 'state', '作业状态', 'string', '', states);
    add(station, 'count', '在站板数', 'number', '块', '已进站且尚未放行的板件数量');
  }
  add(null, 'loaded', '累计上板', 'number', '块', '已进入首工位的板件总数');
  add(null, 'out', '累计下线', 'number', '块', '已完成下板的板件总数');
  add(null, 'inLine', '在制板数', 'number', '块', '累计上板减去累计下线');
  add(null, 'mode', '运行模式', 'string', '', 'RUN（运行）、STOP（停机）、INTERLOCK（联锁停机）');
  add(null, 'doorOpen', '防护门开启', 'boolean', '', 'true（开启）、false（关闭）');
  add(null, 'speed', '仿真倍速', 'number', '倍', '仿真时钟运行时的时间倍率');
  return result;
}

// Each row is one confirmed admission. Completion and release may differ under back pressure.
function historyRows(run, loaded, equipment, { SHIFT, sourceNote }) {
  const rows = [];
  for (let board = 0; board < loaded; board++) {
    const serial = 'PCB-' + String(board + 1).padStart(4, '0');
    for (const [index, station] of equipment.entries()) {
      const start = run.start[station.id][board];
      if (start > SHIFT) break;
      const finish = run.finish[station.id][board];
      const next = equipment[index + 1];
      const release = next ? run.start[next.id][board] : finish;
      const status = release <= SHIFT ? (next ? '已出站' : '已下线') : finish <= SHIFT ? '完工待放行' : '作业中';
      rows.push([serial, station.deviceId, station.id, station.label, start, finish <= SHIFT ? finish : null,
        release <= SHIFT ? release : null, status, sourceNote ?? '基准班次仿真']);
    }
  }
  return rows;
}

function cell(value) {
  let text = String(value ?? '');
  // Preserve signed numeric coordinates while neutralizing formula-like imported text.
  if (typeof value === 'string' && /^[\s\u0000-\u001f]*[=+@\-＝＋－＠]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
function csv(header, rows) {
  return '\uFEFF' + [header, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function generate(file, dest, line) {
  const { lineId, lineSource, sourceNote, simulate, baseline, atTime, SHIFT, length } = line;
  const data = readFileSync(file);
  const gltf = parseGlb(data);
  const run = simulate(baseline), end = atTime(run, SHIFT);
  const { equipment, nodes } = inventory(gltf, run, line);
  const points = pointList(equipment, line);
  const rows = historyRows(run, end.loaded, equipment, line);
  const history = csv(['板件编号','设备编号','工位标识','工位名称','进站(s)','完工(s)','出站(s)','班末记录状态','数据来源'], rows);
  const model = {
    version, lineId, file: basename(file), sha256: sha256(data), bytes: data.length,
    nodeCount: nodes.length, meshCount: gltf.meshes.length, animationCount: gltf.animations?.length ?? 0,
    channelCount: nodes.reduce((sum, n) => sum + n.channels.length, 0),
    lengthM: round(length), stations: equipment, points,
    source: 'simulation', sourceNote, lineSource,
    lineSha256: sha256(readFileSync(new URL('../../../' + lineSource, import.meta.url))),
    baseline: {
      settings: run.settings, shiftSeconds: SHIFT, loaded: end.loaded, out: end.out, inLine: end.inLine,
      firstOutSeconds: run.finish.unloader[0], bottleneck: run.bottleneck, eventCount: rows.length,
      file: '基准班次逐板历史事件.csv', csvSha256: sha256(history),
    },
  };
  const columns = {
    '设备编号':'deviceId', '工位标识':'id', '工位名称':'label', '英文名称':'name', '工位中心X(m)':'centerX',
    ...(equipment.some(s => s.centerZ != null) && { '工位中心Z(m)':'centerZ' }),
    '工位长度(m)':'width', '基准节拍(s)':'cycle',
    ...(run.takt && { '有效节拍(s)':'effectiveCycleSeconds' }),
    '单板净作业或在炉时间(s)':'dwellSeconds',
    ...(equipment.some(s => s.capacity != null) && { '缓存容量(块)':'capacity' }),
    '工艺说明':'detail', '节点索引':'nodeIndex', '节点路径':'nodePath', '含下级节点数':'nodeCount', '含下级通道数':'channelCount',
  };
  const files = {
    '模型节点清单.csv': csv(
      ['节点索引','父节点索引','父节点路径','节点路径','节点名','中文标签','类型','设备编号','网格索引','通道数',
        '动画通道','初始世界原点X(m)','初始世界原点Y(m)','初始世界原点Z(m)'],
      nodes.map(n => [n.index,n.parentIndex,n.parentPath,n.path,n.name,n.label,n.type,n.deviceId,n.mesh,
        n.channels.length,n.channels.join('；'),...n.origin])),
    '工位参数表.csv': csv(
      [...Object.keys(columns), '数据来源'],
      equipment.map(s => [...Object.values(columns).map(k => s[k]), sourceNote ?? '基准产线仿真'])),
    '模拟测点表.csv': csv(
      ['测点编号','设备编号','工位标识','测点名称','字段','回读路径','数据类型','单位','说明','数据来源'],
      points.map(p => [p.id,p.deviceId,p.stationId,p.label,p.key,p.path,p.type,p.unit,p.description,sourceNote ?? '仿真回读'])),
    [model.baseline.file]: history,
    'model.json': JSON.stringify(model, null, 2) + '\n',
  };
  mkdirSync(dest, { recursive: true });
  for (const [name, contents] of Object.entries(files)) writeFileSync(join(dest, name), contents);
  console.log(`${file} → ${dest}，${nodes.length} 个节点，${points.length} 个测点，${rows.length} 条工位履历`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.length !== 4) throw Error('用法：node dossier.mjs /path/to/SMT-01.glb /path/to/output');
  generate(process.argv[2], process.argv[3], { ...original, lineId: 'SMT-01', lineSource: 'apps/web/src/plant/line.ts' });
}
