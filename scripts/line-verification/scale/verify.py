"""从画布回读、浏览器 DOM 及未修饰 PNG 原图核对实际图元中心。"""
import json
from pathlib import Path
from PIL import Image,ImageColor
root=Path(__file__).parent
def read(stem):
    return json.loads((root/(stem+'.json')).read_text())
src=read('2d-readback')['nodes']
preview=read('2d-preview-icons')
pixels=Image.open(root/'2d-preview.png').convert('RGB')
assert len(src)==len(preview)==10000
assert pixels.size==(1920,1080)
by_id={k:(center,stroke,w) for k,center,stroke,x,y,w in preview}
assert len(by_id)==len(src)
assert len({(x,y) for k,x,y,kind,color in src})==10000
verified=0
for k,x,y,kind,color in src:
    assert kind=='process-valve'
    assert by_id[k]==(f'{x},{y}',color,12)
    actual=pixels.getpixel((x,y))
    assert actual==ImageColor.getrgb(color),(k,x,y,actual,color)
    verified+=1
meshes=read('3d-triangles')
stats=read('3d-preview')['samples']
assert len({m['sha256'] for m in meshes})==3
assert len(stats)==3 and all(s['resources']==s['instanceCount']==3 and s['triangles']>=10**6 for s in stats)
report={'独立图元中心像素与保存颜色精确相符':verified,'模型数量':len(meshes),'GLB按网格定义合计':sum(m['base'] for m in meshes),'GLB按默认场景节点引用合计':sum(m['instantiated'] for m in meshes),'渲染器多遍绘制三角面采样':[s['triangles'] for s in stats]}
assert report['GLB按网格定义合计']>=10**6
print(report)
(root/'verify.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
