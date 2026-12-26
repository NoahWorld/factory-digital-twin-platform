"""Publish the U2 simulation dossier from a model manifest and local viewer captures."""
from pathlib import Path
from hashlib import sha256
import csv, json, sys
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH as Align, WD_TAB_ALIGNMENT
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.shared import Inches, Pt, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

dest, pics = map(Path, sys.argv[1:])
data = dest / '工程数据'
m = json.loads((data / 'model.json').read_text())
base = m['baseline']
for file, digest in [(dest / m['file'], m['sha256']), (data / base['file'],base['csvSha256'])]:
    if sha256(file.read_bytes()).hexdigest() != digest:
        raise ValueError(f'文件摘要不一致，请重新生成工程数据 {file}')
with (data / base['file']).open(encoding='utf-8-sig') as f:
    rows = [r for r in csv.DictReader(f) if r['板件编号']=='PCB-0043']
studies=json.loads((pics / 'studies.json').read_text())
if studies[0][4]!=base['out'] or len(rows)!=8 or m['lineId']!='SMT-U2':
    raise ValueError('工程数据与推演样例不匹配')
d=Document()
d.core_properties.title='SMT-U2 折返贴装线模型技术档案（模拟）'
d.core_properties.author='数字孪生项目组（模拟工程）'
sec=d.sections[0]
sec.page_width=Inches(8.5)
sec.page_height=Inches(11)
sec.top_margin=sec.bottom_margin=sec.left_margin=sec.right_margin=Inches(1)
sec.header_distance=sec.footer_distance=Inches(.52)
def tag(name, **attrs):
    el=OxmlElement('w:'+name)
    for k,v in attrs.items():
        el.set(qn('w:'+k),str(v))
    return el
for name,size,bold in [('Normal',12,False),('Title',18,True),('Heading 1',15,True),('Heading 2',13,True),
                       ('Caption',10,False),('Header',9,False),('Footer',9,False)]:
    s=d.styles[name]
    s.font.name='Times New Roman'
    s.font.size=Pt(size)
    s.font.bold=bold
    s.font.italic=False
    s.font.color.rgb=RGBColor.from_string('000000' if bold else '242424')
    rf=s.element.get_or_add_rPr().rFonts
    for k in list(rf.attrib):
        if 'theme' in k.lower():del rf.attrib[k]
    rf.set(qn('w:eastAsia'),'PingFang SC')
    fmt=s.paragraph_format
    fmt.space_before=Pt(9 if name=='Heading 2' else 0)
    fmt.space_after=Pt(5)
    fmt.line_spacing=Pt({'Normal':17,'Title':24,'Heading 1':21,'Heading 2':18,'Caption':14,'Header':13,'Footer':13}[name])
    for rule in s.element.xpath('.//w:pBdr'):rule.getparent().remove(rule)
d.styles['Header'].paragraph_format.tab_stops.clear_all()
h=sec.header.paragraphs[0]
h.paragraph_format.tab_stops.add_tab_stop(Inches(6.49),WD_TAB_ALIGNMENT.RIGHT)
h.add_run('SMT-U2   /   设备模型技术档案').bold=True
h.add_run('\tU2-MD-01     REV '+m['version']+'     本地模拟')
foot=sec.footer.paragraphs[0]
foot.alignment=Align.CENTER
foot.add_run('第 ')
foot._p.append(tag('fldSimple',instr='PAGE'))
foot.add_run(' 页')
def paragraph(text):
    return d.add_paragraph(text)
def head(text):
    p=d.add_heading(text,1)
    p.paragraph_format.page_break_before=True
def sub(text):d.add_heading(text,2)
def figure(name,width,caption):
    p=d.add_paragraph()
    p.alignment=Align.CENTER
    p.paragraph_format.keep_with_next=True
    p.paragraph_format.space_after=Pt(3)
    p.paragraph_format.line_spacing=1.0
    img=p.add_run().add_picture(str(pics/(name+'.png')),width=Inches(width))
    img._inline.docPr.set('descr',caption)
    c=d.add_paragraph(caption,'Caption')
    c.alignment=Align.CENTER
    c.paragraph_format.keep_with_next=False
def table(header,body,widths,right=(),padding=49,size=10.5):
    t=d.add_table(rows=0,cols=len(header))
    t.alignment=WD_TABLE_ALIGNMENT.CENTER
    t.autofit=False
    widths=[Inches(x*6.49/sum(widths)) for x in widths]
    for col,w in zip(t.columns,widths):col.width=w
    borders=tag('tblBorders')
    for side in ['left','right','top','bottom','insideH','insideV']:
        borders.append(tag(side,val='single',sz=4,color='D9D9D9'))
    t._tbl.tblPr.append(borders)
    margins=tag('tblCellMar')
    for side,v in [('top',padding),('bottom',padding),('left',90),('right',90)]:
        margins.append(tag(side,w=v,type='dxa'))
    t._tbl.tblPr.append(margins)
    for i,values in enumerate([header,*body]):
        row=t.add_row()
        props=row._tr.get_or_add_trPr()
        props.append(tag('cantSplit'))
        if not i:props.append(tag('tblHeader'))
        for j,(cell,x,w) in enumerate(zip(row.cells,values,widths)):
            cell.width=w
            cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
            cell._tc.get_or_add_tcPr().append(tag('shd',fill='353937' if not i else 'F4F5F3' if i%2==0 else 'FFFFFF'))
            p=cell.paragraphs[0]
            p.paragraph_format.space_before=p.paragraph_format.space_after=Pt(0)
            p.paragraph_format.line_spacing=Pt(14)
            p.paragraph_format.keep_with_next=i==0
            p.alignment=Align.RIGHT if j in right else Align.LEFT
            r=p.add_run(str(x))
            r.font.size=Pt(size)
            if not i:r.bold=True;r.font.color.rgb=RGBColor.from_string('FFFFFF')
def note(text):
    p=d.add_paragraph(text,'Caption')
    p.paragraph_format.space_before=Pt(6)
    p.paragraph_format.keep_with_next=False

d.add_heading('SMT-U2 折返贴装线模型技术档案',0)
paragraph('这条模拟产线把进板口和出板口设在同一端。裸板沿前排向右输送，完成印刷、锡膏检测和贴装。横移台将板件送到后排，板件反向经过回流焊和光学检测后下线。')
figure('iso',6.10,'图 1　整线轴测图。右侧横移台正将 PCB-0043 从贴装工位送往回流炉。')
sub('模型文件与复核入口')
table(['文件','可复核的内容'],[
    [m['file'],f"{m['nodeCount']} 个节点，{m['meshCount']} 个网格，{m['channelCount']} 条动画通道。"],
    ['打开产线.html','离线查看机构运动、拆解装配、调整节拍和追溯板件。'],
    ['SMT-U2.svg','按模型几何投影绘制的 A3 设备布置图，尺寸单位为毫米。'],
    ['工程数据 / model.json','记录模型摘要、设备编号、测点及基准班次结果。']
],[1.96,4.54])
note('模型文件 SHA-256　'+m['sha256'])
sub('使用范围')
paragraph('设备结构、尺寸、节拍和产量均为模拟设定。模型未接入真实设备，不能据此认定建模精细度达到四级，或已通过 GB/T 46237—2025 的 L3 级评定。')

head('01　设备布置与工位参数')
figure('layout',6.12,'图 2　设备布置图 SMT-U2-LAY-01。橙色箭头表示输送方向，原图可放大核对尺寸。')
paragraph('两排轨道中心距为 3.36 米。横移台先用 2 秒接板，再用 8 秒将板送到炉口。交板占用 2 秒，空台返回用时 4 秒，连续接板的最短间隔为 16 秒。')
table(['编号','工位','中心 X (m)','中心 Z (m)','分段长 (m)','节拍 (s)'],
      [[s['deviceId'][-2:],s['label'],f"{s['centerX']:.3f}",f"{s['centerZ']:.3f}",f"{s['width']:.2f}",s['cycle']] for s in m['stations']],
      [.56,1.33,1.23,1.23,1.22,.93],(2,3,4,5),39)
note('编号省略 SMT-U2 前缀。05 站列接板和横移时间，06 站列最短进板间隔，单板在炉内停留 90 秒。')

head('02　柔性贴装机的装配关系')
figure('disassembled',5.83,'图 3　04 站拆解视图。引线端点跟随装配节点，便于旋转后辨认部件。')
paragraph('供料车将料带送至前方取料位。龙门横梁带着贴装头沿前后方向移动，贴装头沿横梁横向定位。八个吸嘴随同一组升降机构动作，完成一次取料、落位和抬升。')
figure('tool',6.18,'图 4　贴装头落位。黑色镜筒为对位相机模型，前方成排的料带对应供料位置。')
paragraph('打开“贴片机拆解”可分层查看机罩、横梁和供料车。点“查看贴装头”并切换到 0.25 倍速，可观察吸嘴动作。相机只展示安装位置，未模拟图像识别结果。')

head('03　单板履历与工位交接')
paragraph('在“追溯”页输入板号 43，选择“定位”，即可按工位查看进站记录。基准班次中，这块板从上板到下线用时 252 秒，其中 55 秒用于等待下游放行。')
figure('transfer',6.10,'图 5　班次第 22 分 11 秒，PCB-0043 位于横移行程中点，右侧列出各站进站时间。')
def clock(t):
    t=int(t)
    return f'{t//3600:02d}:{t//60%60:02d}:{t%60:02d}'
times=[[r['工位名称'],clock(r['进站(s)']),clock(r['完工(s)']),clock(r['出站(s)']),int(r['出站(s)'])-int(r['完工(s)'])] for r in rows]
assert sum(r[-1] for r in times)==55
table(['工位','进站','完工','出站','等候 (s)'],times,[1.45,1.24,1.24,1.24,1.09],(1,2,3,4),41)
note('时间从班次开始计。完工表示本站作业完成，出站表示下一站已接板或成品已下线。可在《基准班次逐板历史事件.csv》中按 PCB-0043 筛选复核。')

head('04　班次推演与控制记录')
paragraph(f"基准班次从空线启动，首板在第 {base['firstOutSeconds']} 秒下线。8 小时内共上板 {base['loaded']} 块，完成 {base['out']} 块，班末仍有 {base['inLine']} 块在制。逐板记录共含 {base['eventCount']:,} 条进站事件。")
sub('节拍变化对下线量的影响')
table(['模拟工况','贴装 (s)','AOI (s)','停检 (min)','下线 (块)'],[r[:5] for r in studies],
      [1.6,1.1,1,1.27,1.35],(1,2,3,4),68,11)
note('四组均按 8 小时计算，横移台接板和横移共用 10 秒。检测停机工况从第 30 分钟开始暂停 AOI。')
paragraph('单独把贴装节拍从 30 秒缩短到 18 秒后，AOI 每 24 秒才能处理一块板，成为新的瓶颈。两站均调到 18 秒后，回流炉的最短进板间隔也达到限制，模拟下线量增至 1,591 块。')
sub('防护门联锁复核')
table(['操作顺序','模式回读','可观察的结果'],[
    ['开启防护门','INTERLOCK','整线时钟停止，界面显示联锁停机。'],
    ['开门时启动','INTERLOCK','控制器拒绝启动，指令回执保留拒绝记录。'],
    ['关门复位','STOP','解除联锁，整线仍停机。'],
    ['再次启动','RUN','从停止的时刻继续运行。']
],[1.48,1.32,3.7],(),58)
sub('从画面核对测点')
paragraph(f"在“控制”页导出模拟记录，可查看 {len(m['points'])} 个测点和本次指令回执。每个工位有状态和在站板数两个测点，整线还记录上板数、下线数、在制数、运行模式、防护门状态和仿真倍速。")
paragraph('例如，横移台接板后，SMT-U2-05.count 变为 1。板件移交给回流炉后，该值恢复为 0。文件中的 modelSha256 可与首页摘要核对，避免把不同版本的记录混用。')
note('本地控制只改变演示状态。若用于现场对照，还需补充设备图纸、实测尺寸、现场点表、采集记录和联调结果。')
output=dest/'SMT-U2模型技术档案（模拟）.docx'
d.save(output)
print(output)
