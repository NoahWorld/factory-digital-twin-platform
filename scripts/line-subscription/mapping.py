import sys, json, struct, hashlib
from pathlib import Path

# Only bind reviewed files. Generated atlas encoding can vary across systems.
SUPPORTED_MODELS = {
    'c51ab6f6fee58297f2c9a7e2d36868c212b0a52ed816deb08de0256244600c7f',  # C2 capture
    '71bf7a651adff82ccd1c8e874a72a7444040bacd31f0872d76dde4fb42a7c6a0',  # local export
    '072d3eee64f794c63ba86b82f014fee5ade12cbcff55bbbc4dd084f5eb82da89',  # Windows, Node 26 + Pillow 13
}
g = Path(sys.argv[1]).read_bytes()
digest = hashlib.sha256(g).hexdigest()
if digest not in SUPPORTED_MODELS:
    sys.exit(f'SMT-U2.glb SHA-256 {digest} 未经核对，拒绝使用旧版节点索引。')
n = struct.unpack_from('<I', g, 12)[0]
d = json.loads(g[20:20 + n])
a = d['animations'][0]
nodes = d['nodes']
parents = {j: i for (i, node) in enumerate(nodes) for j in node.get('children', [])}

def read(i):
    k = d['accessors'][i]
    v = d['bufferViews'][k['bufferView']]
    C = {'VEC3': 3, 'VEC4': 4, 'SCALAR': 1}[k['type']]
    m = k['count'] * C
    return struct.unpack_from('<%df' % m, g, 28 + n + v.get('byteOffset', 0) + k.get('byteOffset', 0))
cfg = dict(version=1, enabled=True, source='api', colliders=[], collisionRules=[], procedures=[])
cfg['points'] = []
cfg['bindings'] = []
cfg['description'] = 'SMT-U2 折返线设备联动。本机模拟测点，单位为毫米和度。'
instance = dict(id='smt-u2', modelAssetId=None)

def point(id, label, mi, ma, unit='mm', labels=None):
    p = dict(id=id, label=label, sourcePath=id, assetId='', metricKey=id, unit=unit, min=mi, max=ma, initialValue=0, maxSpeed=0, staleAfterMs=2500)
    if labels:
        p['valueLabels'] = [dict(value=x, label=str(x) + ' mm') for x in labels]
    cfg['points'].append(p)

def bind(i, pt, label, axis, offset=0, parent=None, scale=0.001, pivot=None):
    name = nodes[i]['name']
    assert sum((o['name'] == name for o in nodes)) == 1
    target = dict(instanceId=instance['id'], modelAssetId=instance['modelAssetId'], nodeName=name)
    cfg['bindings'].append(dict(id=name, label=label, pointId=pt, target=target, kind='rotation' if pivot else 'translation', axis=axis, pivot=pivot or [0, 0, 0], parentBindingId=parent, useNodeRestPose=True, valueScale=scale, valueOffset=offset, poses=[]))
point('shuttle', '横移台 Z', -1680, 1680, labels=range(-1680, 1681, 140))
bind(245, 'shuttle', '横移托架', [0, 0, 1])
bind(487, 'shuttle', '随行电路板', [0, 0, 1])
names = ['上板升降', '上板推杆', '印刷刮刀', '印刷台', 'SPI 横梁', 'SPI 相机', '贴装头 X', '贴装横梁', '吸嘴升降', 'AOI 横梁', 'AOI 相机', '下板升降', '下板推杆']
channels = {}
for c in a['channels'][:19]:
    i = c['target']['node']
    name = nodes[i]['name']
    s = a['samplers'][c['sampler']]
    par = parents[i]
    pn = nodes[par]['name']
    pid = pn if pn in ['placer_bridge', 'placer_head', 'spi_bridge', 'aoi_bridge'] else None
    if c['target']['path'] == 'rotation':
        if i == 318:
            point('fan', '回流炉风机', 0, 100000, '°')
        parent = nodes[parents[par]]
        t = nodes[i]['translation']
        o = parent['translation']
        pivot = [o[0] - t[0], o[1] + t[1], o[2] - t[2]]
        bind(i, 'fan', '回流风扇' + str(1 + (i - 318) // 3), [0, 1, 0], scale=1, pivot=pivot)
        continue
    v = d['accessors'][s['output']]
    dim = max(range(3), key=lambda k: v['max'][k] - v['min'][k])
    axis = [0, 0, 0]
    axis[dim] = -1 if i >= 413 and dim != 1 else 1
    offset = -nodes[i].get('translation', [0, 0, 0])[dim]
    label = names.pop(0)
    point(name, label, -1000, 1000, labels=range(-475, 476, 25) if i == 210 else None)
    bind(i, name, label, axis, offset, pid)
    ts = read(s['input'])
    vs = read(s['output'])[dim::3]
    curve = []
    for j in range(120):
        t = j / 4
        k = next((k for k in range(1, len(ts)) if ts[k] >= t))
        u = (t - ts[k - 1]) / (ts[k] - ts[k - 1])
        val = 1000 * (vs[k - 1] * (1 - u) + vs[k] * u)
        curve.append(round(val / 25) * 25 if i == 210 else round(val, 2))
    channels[name] = curve
print(json.dumps(dict(config=cfg, curves=channels)))
