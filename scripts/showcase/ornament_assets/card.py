from pathlib import Path
import sys
from PIL import Image,ImageDraw,ImageFont

work=Path(sys.argv[1]).resolve()
render=Image.open(work/"table.png").convert("RGB")
scale=render.width/2400
W,H=2400,round(render.height/scale)
HEADER=176
FOOTER=190
def px(pos):return round(pos*scale)
canvas=Image.new("RGB",(px(W),px(HEADER+H+FOOTER)),"#F9F6EF")
canvas.paste(render,(0,px(HEADER)))
draw=ImageDraw.Draw(canvas)
def font(name,size):
    return ImageFont.truetype("C:/Windows/Fonts/"+name,px(size))
def text(x,y,value,face,size,color):
    draw.text((px(x),px(y)),value,fill=color,font=font(face,size),anchor="lt")
dark="#213F34";green="#315746";muted="#526158"
brands=Path(__file__).resolve().parents[3]/"public"/"workshop"/"brand"
def put_logo(filename,x,y,max_width,max_height,align_right=False):
    with Image.open(brands/filename) as original:
        art=original.convert("RGBA")
    art.thumbnail((px(max_width),px(max_height)),Image.Resampling.LANCZOS)
    left=px(x)-art.width if align_right else px(x)
    canvas.paste(art,(left,px(y)),art)

put_logo("elevatefoods.png",72,16,270,50)
put_logo("swallowing-day.png",W-420,16,220,139,align_right=True)
put_logo("foodx-academy.png",W-72,35,290,55,align_right=True)
text(68,77,"薑餅打印工作坊", "msjhbd.ttc",70,dark)
right=draw.textlength("實物比例模擬圖",font=font("msjh.ttc",33))/scale
text(W-72-right,102,"實物比例模擬圖","msjh.ttc",33,muted)
top=HEADER+H
draw.line([(0,px(top)),(px(W),px(top))],fill="#CEC5AF",width=px(2))
cards=[
    ("展示薑餅屋","1 間　・　13.3 × 11.8 × 9.6 cm"),
    ("親子小屋","5 間　・　每間 5.1 × 4.5 × 4.3 cm"),
    ("薑餅人","高 10 cm　・　白糖霜及 3 款鏤空花紋"),
    ("字母掛飾","8 個　・　球身直徑 5 cm"),
]
for i,(title,detail) in enumerate(cards):
    xx=72+i*(W-144)/4
    if i:
        draw.line([(px(xx-22),px(top+47)),(px(xx-22),px(top+132))],fill="#D6CEBA",width=px(2))
    text(xx,top+41,title,"msjhbd.ttc",39,green)
    text(xx,top+100,detail,"msjh.ttc",27,muted)
dest=Path(sys.argv[2]).resolve()/"Workshop collection.png"
canvas.save(dest,optimize=True)
