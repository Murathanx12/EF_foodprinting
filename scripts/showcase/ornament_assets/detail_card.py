from pathlib import Path
import sys
from PIL import Image,ImageDraw,ImageFont
w=Path(sys.argv[1]).resolve()
canvas=Image.new("RGB",(1800,1060),"#F7F2E8")
for i,(angle,label) in enumerate([(0,"正面　｜　鏤空字母"),(-67,"側面　｜　星星同曲線")]):
    frame=Image.open(w/f"open-M-{angle}.jpg").convert("RGB")
    canvas.paste(frame,(900*i,0))
    d=ImageDraw.Draw(canvas)
    d.text((55+900*i,950),label,fill="#253F34",font=ImageFont.truetype("C:/Windows/Fonts/msjhbd.ttc",40),anchor="lt")
canvas.save(Path(sys.argv[2]).resolve()/"Star and initial detail.jpg",quality=93)
