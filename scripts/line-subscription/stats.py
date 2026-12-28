import json, csv, math, statistics, collections, datetime, sys
from pathlib import Path
if not __debug__:
    sys.exit('不能在 Python -O 下禁用数据验证')
source = Path(sys.argv[1])

def rd(name):
    return json.loads((source / (name + '.json')).read_text(encoding='utf-8'))

def tm(t):
    return datetime.datetime.fromtimestamp(t / 1000, tz=datetime.timezone(datetime.timedelta(hours=8))).strftime('%H:%M:%S.%f')[:-3]
root = Path(sys.argv[2])
root.mkdir()

def emit(name, headers, data):
    with (root / (name + '.csv')).open('w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f)
        w.writerow(headers.split('|'))
        w.writerows(data)
d = rd('frames')
evts = [r for r in map(json.loads, (source / 'smt.jsonl').open(encoding='utf-8')) if r['kind'] == 'publish' and r['trial'] == d['tag'] and (r['n'] >= 0)]
assert len(evts) == 241 and [r['n'] for r in evts] == list(range(241))
g = collections.defaultdict(list)
for r in d['frames']:
    g[r['sample']].append(r)
assert not d['errors']
allframes = []
intervals = []
matches = []
lags = []
previous = None
movestart = []
for e in evts:
    group = g[e['at']]
    fr = group[0]
    assert all((r['quality'] == 'good' and r['phase'] == 'live' and r['calls'] and (r['target'] == e['mm']) and (r['shuttle'] == r['pcb']) for r in group))
    allframes.extend(group)
    if previous is not None:
        gap = round(fr['ms'] - previous['ms'], 1)
        intervals.append(gap)
        motion = next((r for r in group if (r['shuttle'] - fr['shuttle']) * (e['mm'] - previous['target']) > 0))
        lags.append(motion['wall'] - e['at'])
        movestart.append(motion['ms'])
    matches.append([e['n'], e['seq'], tm(e['at']), e['mm'], tm(fr['wall']), round(fr['ms'], 1), gap if previous else '', len(group), fr['shuttle'], fr['pcb'], tm(motion['wall']) if previous else '', lags[-1] if previous else ''])
    previous = fr

def stats(ar):
    return dict(n=len(ar), mean=round(statistics.mean(ar), 2), med=round(statistics.median(ar), 2), p95=round(sorted(ar)[math.ceil(len(ar) * 0.95) - 1], 1), max=round(max(ar), 1))
s = dict(refresh=stats(intervals), motion=stats(lags), moment=stats([b - a for (a, b) in zip(movestart, movestart[1:])]), duration=evts[-1]['at'] - evts[0]['at'], frames=len(allframes), browser=d['browser'])
print(s)
emit('01-刷新明细', '样本序号（0为基准）|发布序号|发布时刻|Z目标值（mm）|首次渲染时刻|页面单调时钟（ms）|相邻样本首帧间隔（ms）|对应帧数|首帧托架相对Z位移（mm）|首帧电路板相对Z位移（mm）|首次同向移动时刻|发布至首次同向移动（ms）', matches)
emit('02-浏览器逐帧记录', '发布时刻|渲染时刻|页面单调时钟（ms）|数据序号|状态|质量|Z目标值（mm）|托架相对Z位移（mm）|电路板相对Z位移（mm）|贴装头目标X（mm）|绘制调用数', ([tm(r['sample']), tm(r['wall']), round(r['ms'], 1), r['sequence'], r['phase'], r['quality'], r['target'], r['shuttle'], r['pcb'], r['headTarget'], r['calls']] for r in allframes))
timing = rd('timing')
assert len(timing) == 3
for r in timing:
    for k in ('initial', 'next'):
        assert r[k]['phase'] == 'live' and r[k]['calls'] and (r[k]['quality'] == 'good')
    assert round(r['initial']['ms']) == r['initialMs'] and round(r['next']['ms'] - r['start']) == r['switchMs']
emit('03-首屏与切换', '轮次|首屏完成时刻|首屏计时（ms）|切换起点（页面时钟ms）|目标场景完成（页面时钟ms）|切换耗时（ms）|首屏耗时取整（ms）|切换耗时取整（ms）', ([r['trial'], tm(r['initial']['wall']), round(r['initial']['ms'], 1), round(r['start'], 1), round(r['next']['ms'], 1), round(r['next']['ms'] - r['start'], 1), r['initialMs'], r['switchMs']] for r in timing))
s['timings'] = [[r['initialMs'] for r in timing], [r['switchMs'] for r in timing]]
rec = rd('recovery')
assert len(rec) == 3
output = []
rseries = []
for x in rec:
    (t0, t1, t2, t3) = (x['down'], x['up'], x['sub'], x['first']['wall'])
    assert [e['t'] for e in x['events'] if e['kind'] == 'subscribe' and e['t'] >= t1] == [t2]
    assert t0 < t1 <= t2 <= x['first']['sample'] <= t3
    freeze = [r for r in x['frames'] if t0 <= r['wall'] < t1]
    assert all((r['shuttle'] == r['pcb'] == x['from'] for r in freeze)) and any((r['phase'] == 'error' for r in freeze))
    assert x['first']['shuttle'] == x['first']['pcb'] == x['to']
    assert any((e['kind'] == 'publish' and e['at'] == x['first']['sample'] and (e['mm'] == x['to']) for e in x['events']))
    output.append([x['i'], x['from'], x['to'], tm(t0), tm(t1), tm(t2), tm(t3), t1 - t0, t2 - t1, t3 - t1, len(freeze), max((r['retry'] for r in freeze))])
    rseries.extend([[x['i'], tm(r['wall']), tm(r['sample']), r['phase'], r['quality'], r['target'], r['shuttle'], r['pcb'], r['retry']] for r in x['frames']])
print(output)
emit('04-中断恢复', '轮次|中断前Z（mm）|恢复目标Z（mm）|中断时刻|端口恢复时刻|重新订阅时刻|模型到位时刻|中断长度（ms）|端口恢复至重订阅（ms）|端口恢复至到位（ms）|中断期间观察帧数|最大重试次数', output)
emit('05-中断期间逐帧记录', '轮次|渲染时刻|源采样时刻|状态|质量|Z目标值（mm）|托架相对Z位移（mm）|电路板相对Z位移（mm）|重试次数', rseries)
s['rec'] = output
(root / 'summary.json').write_text(json.dumps(s), encoding='utf-8')
c = rd('smt-config')
assert len(c['points']) == 15 and len(c['bindings']) == 21
emit('06-测点与节点', 'MQTT主题|测点|名称|单位|模型节点|部件|动作类型', ([c['connection']['topic'], p['id'], p['label'], p['unit'], b['target']['nodeName'], b['label'], b['kind']] for p in c['points'] for b in c['bindings'] if b['pointId'] == p['id']))
