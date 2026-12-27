"""只读核对本目录已保存的实测产物，无需联网或启动服务。"""
import csv, hashlib, json
from pathlib import Path
from datetime import datetime
from html.parser import HTMLParser

base = Path(__file__).resolve().parent
def data(name):
    return json.loads((base / name).read_text('utf-8'))

def digest(name):
    return hashlib.sha256((base / name).read_bytes()).hexdigest()

class Tables(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows, self.cell = [], None
    def handle_starttag(self, tag, attrs):
        if tag == 'tr':
            self.rows.append([])
        if tag in ('td','th'):
            self.cell = ''
    def handle_data(self, text):
        if self.cell is not None:
            self.cell += text
    def handle_endtag(self, tag):
        if tag in ('td','th'):
            self.rows[-1].append(self.cell.strip())
            self.cell = None

if not __debug__:
    raise RuntimeError('请关闭 -O 优化以执行核验。')
csv.field_size_limit(2000000)
stats = data('statistics.json')['records']
with (base/'班次统计-外部转存.csv').open(encoding='utf-8-sig', newline='') as f:
    converted=list(csv.reader(f))[1:]
assert len(stats)==len(converted)==4
for r,c in zip(stats,converted):
    assert digest(r['relpath'])==r['sha256']
    table=Tables()
    table.feed((base/r['relpath']).read_text('utf-8'))
    rows={row[0]:row[1:] for row in table.rows}
    assert [int(x.replace(',','')) for x in rows['本案累计']]==r['hourly']
    assert len(r['hourly'])==8 and r['hourly'][-1]==r['count']
    assert r['loaded']==r['count']+r['inLine']
    assert c[0]==r['name'] and list(map(int,c[1:]))==[*(r['settings'][k] for k in ('placer','aoi','capacity','stop')),r['loaded'],r['count'],r['inLine'],r['first'],*r['hourly']]
history=data('history-check.json')
simulation=data('simulation.json')['rows']
assert all(i['status']==200 for i in history['log']) and len(history['log'])==8
assert digest('plant-runs.csv')==history['archive']['sha256']
with (base/'plant-runs.csv').open(encoding='utf-8',newline='') as f:
    archive=list(csv.DictReader(f))
assert len(archive)==len(simulation)==len(history['verified'])==3
assert history['archive']['recordsRestored']==3 and history['archive']['different']==0
points=0
for r,v,s in zip(simulation,history['verified'],stats):
    a=next(x for x in archive if x['id']==r['id'])
    assert a['version_id']==history['version'] and json.loads(a['result'])==r['result']
    assert r['id']==v['id'] and v['hourly']==s['hourly'] and v['name']==r['name']==s['name']
    assert v['simulatedCreatedAt']==r['createdAt']
    channels=r['result']['scopes'][0]['dynamics']['channels']
    assert len(channels)==19
    for ch in channels:
        assert [t for t,_ in ch['points']]==list(range(0,28801,60))
        points+=len(ch['points'])
    values={c['objectId']:dict(c['points']) for c in channels if c['kind']=='variable'}
    assert [values['out'][t] for t in range(3600,28801,3600)]==s['hourly']
    for t in values['out']:
        assert values['loaded'][t]==values['out'][t]+values['inLine'][t]
    if r==simulation[0]:
        playback=data('playback-check.json')
        assert playback['matchedId']==r['id'] and playback['project']==history['project']
        checks=playback['samples']
        assert len({x['t'] for x in checks})==11
        for x in checks:
            assert all(values[k][x['t']]==x[k] for k in ('loaded','out','inLine'))
days=[datetime.fromisoformat(r['createdAt'].replace('Z','+00:00')) for r in simulation]
assert (max(days)-min(days)).days==100 and points==27417
print('通过。已核对四份 HTML 和 32 个整点数据、三条模拟记录的备份内容、27,417 个采样值及回放界面 11 个不同时刻的读数。')
orders=data('orders.json')
assert orders['project']==history['project'] and len(orders['saved'])==2
a,b=sorted(orders['saved'],key=lambda x:x['quantity'])
assert a['changes']==b['changes']==simulation[2]['changes']
assert a['seconds']==b['seconds']==28800
assert a['latest']['id']==b['latest']['id']==simulation[2]['id']
assert a['latest']['count']==b['latest']['count']==stats[2]['count']
assert [a['quantity'],b['quantity']]==[1400,1450]
print('通过。两个订单的参数、时长及匹配的仿真记录一致。')
