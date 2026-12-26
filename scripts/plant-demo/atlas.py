"""Draw the line's original print artwork in sixteen equal UV tiles. No external images."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from random import Random
import sys

rng = Random(562)
atlas = Image.new('RGB', (2048, 2048))
font = next(Path(p) for p in [
    '/System/Library/Fonts/Supplemental/Arial Bold.ttf', 'C:/Windows/Fonts/arialbd.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'] if Path(p).exists())

def tile(k, color):
    global d, im, index
    index = k
    im = Image.new('RGB', (512, 512), color)
    d = ImageDraw.Draw(im)

def text(x, y, label, size, color='#f6fbff'):
    d.text((x, y), label, font=ImageFont.truetype(str(font), size), anchor='lm', fill=color)

def paste(h=512):
    atlas.paste(im.crop((0, 0, 512, h)).resize((512, 512)), (index % 4 * 512, index // 4 * 512))

folded = '--u2' in sys.argv
for i, label in enumerate(sys.argv[1:9]):
    if folded:
        tile(i, '#2c2f30')
        d.rectangle((0,0,117,127),fill='#f76a18')
        text(12,67,'%02d' % (i+1),80,'#181b1a')
        text(145,50,label,53)
        text(148,98,'M O D U L E   /   U 2',21,'#ded9cd')
        paste(128)
        continue
    tile(i, '#0c263b')
    d.rectangle((3, 0, 122, 127), fill='#007acb')
    text(14, 68, '%02d' % (i+1), 83)
    text(145, 49, label, 56)
    text(148, 98, 'S M T    /    L I N E    0 1', 20, '#8ecdf6')
    for j in range(3):
        d.polygon([(445+j*16,93), (454+j*16,93), (465+j*16,76), (456+j*16,76)], fill='#50dfcd')
    paste(128)

tile(8, '#00644f')
for _ in range(560):
    x, y = rng.randrange(20,490), rng.randrange(20,490)
    h, w = rng.randint(3,50), rng.randint(12,112)
    d.line([(x,y), (x+w,y), (x+w+h,y+h)], fill=rng.choice(['#10795d','#168569','#004839']), width=2)
    d.ellipse((x-2,y-2,x+2,y+2), fill='#d2b769')
d.rectangle((7,7,504,504), outline='#d7ecbf', width=3)
for x in (18,494):
    for y in (18,494):
        d.ellipse((x-7,y-7,x+7,y+7), fill='#e6c165')
        d.ellipse((x-3,y-3,x+3,y+3), fill='#26333b')
for x,y,s in [(200,212,122),(355,137,70),(80,320,54),(320,364,86)]:
    for j in range(-s//2,s//2,6):
        for side in (-1,1):
            a=side*(s//2+5)
            d.rectangle((x+j,y+a-8,x+j+3,y+a+8),fill='#f8c36e')
            d.rectangle((x+a-8,y+j,x+a+8,y+j+3),fill='#f8c36e')
    d.rectangle((x-s/2-17,y-s/2-17,x+s/2+17,y+s/2+17),outline='white',width=2)
for col in [44,102,285,402,457]:
    for y in range(44,460,31):
        for dx in (0,16):
            d.rectangle((col+dx,y,col+dx+9,y+10),fill='#eed591')
for x in range(86,418,12):
    d.rectangle((x,478,x+7,508),fill='#ffd478')
text(28, 28, 'REV  C   /   KD-8401    +    R27    C14     D09', 15)
paste()

tile(9, '#273033' if folded else '#08263d')
d.rectangle((5,3,506,60),fill='#bc4916' if folded else '#0c5585')
text(24,32,'SMT    /    LINE CONTROL',26)
for j in range(4):
    x=16+123*j
    d.rectangle((x,75,x+112,118),fill='#12617a')
    text(x+7,96,['INPUT','RECIPE','MOTION','SETUP'][j],19)
for x in range(24,320,28):
    d.line((x,135,x,292),fill='#2d5363')
    d.rectangle((x,280-rng.randint(20,130),x+17,292),fill='#ffa448' if folded else '#2fb9df')
for j in range(6):
    d.rectangle((349,142+j*25,478,154+j*25),fill=['#88e6cd','#d9e8f6','#379ee3'][j%3])
d.rectangle((10,310,501,353),fill='#087b78')
text(28,332,'AUTO      /      PROGRAM     01',21)
paste(364)

tile(10,'#26313b')
for y in range(6,206,16):
    for x in range(4,500,124):
        d.rounded_rectangle((x,y,x+114,y+11),5,fill='#080e12')
        d.line((x+7,y+11,x+107,y+11),fill='#788893',width=2)
paste(214)

tile(11,'#f5f1df')
d.rectangle((0,0,511,65),fill='#ffb218')
d.polygon([(48,7),(18,54),(78,54)],fill='black')
text(41,36,'!',37,'#ffbf22')
text(94,37,'CAUTION',43,'black')
text(20,100,'AUTOMATIC EQUIPMENT',34,'black')
text(22,145,'KEEP HANDS CLEAR',29,'black')
for x in range(24,490,6):
    d.line((x,184,x,226),fill='#192431',width=rng.randint(1,5))
paste(248)
tile(12,'#ffb521')
for x in range(-128,530,128):
    d.polygon([(x,66),(x+62,66),(x+128,0),(x+66,0)],fill='#15222a')
paste(66)
tile(13,'#ced6d7')
for radius,col in [(252,'#8c9ca7'),(239,'#edf0ee'),(222,'#87939b'),(216,'#182632'),(200,'#b4bfbe'),(158,'#303d44'),(99,'#f8f9f1'),(88,'#c4c9cb'),(40,'#283e4b')]:
    d.ellipse((256-radius,256-radius,256+radius,256+radius),fill=col)
for x in range(0,360,45):
    d.pieslice((48,48,464,464),x,x+14,fill='#d8ddde')
d.rectangle((141,58,371,131),fill='#fbfcf7')
text(148,80,'RF   0805   C-247',23,'#24323f')
for x in range(151,361,5):
    d.line((x,99,x,118),fill='black',width=rng.randint(1,4))
paste()
tile(14,'#25394b')
text(22,64,'SMT   /   U2' if folded else 'SMT   /   01',84)
paste(124)
tile(15,'#162b3e')
text(22,59,'A G V   0 1',76)
paste(121)
atlas.save(sys.stdout.buffer,format='PNG')
