"""Render the subtitled child-facing guide from genuine local browser captures."""
import argparse
import json
import math
import subprocess
from functools import lru_cache
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


ROOT=Path(__file__).resolve().parents[2]
# Seconds, child-facing instruction, real screen or worksheet animation.
SCENES=[
 (4,"一齊整個薑餅人！","welcome"),(4,"你可以揀款式、加相，或者自己畫。","choices"),
 (7,"喺紙上畫個薑餅人，將外圈連埋。","paper-draw"),
 (4,"想整蜂巢？填黑蜂巢個圓圈。","paper-mark"),
 (4,"影晒成張紙，撳「加相片」。","choose-photo"),(4,"睇！薑餅人入面有蜂巢喇。","honey"),
 (3,"你仲可以揀波浪⋯⋯","wave"),(3,"或者直線。","lines"),
 (5,"想畫笑臉？揀實心，再畫眼仔同嘴。","paper-face"),
 (4,"加張相，笑臉就變成白色糖霜。","face"),
 (5,"都可以直接喺畫板畫個薑餅人。","digital-draw"),
 (3,"揀個印仔，","stamp-select"),(3,"輕輕一撳，加粒鈕！","stamped"),
 (3,"整好喇，撳「上載設計」。","upload"),(4,"打個花名，再撳送去打印台。","name"),
 (3,"送到喇！等老師幫你打印。","sent")]
W,H=720,1280
BAR="#582338"
GOLD="#ffcf87"
PAPER="#fcf8ef"
FONTDIR=Path("C:/Windows/Fonts")


def font(size,bold=False):
    return ImageFont.truetype(str(FONTDIR/("msjhbd.ttc" if bold else "msjh.ttc")),size)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("directory",type=Path)
    parser.add_argument("--ffmpeg",required=True)
    a=parser.parse_args()
    work=a.directory.resolve()
    meta=json.loads((work/"screens.json").read_text())
    pts=json.loads((work/"outline.json").read_text())
    draw_keys=sorted(k for k in meta if k.startswith("draw-") and k[5:].isdigit())
    out=ROOT/"public/help"
    movie=out/"studio.yue.mp4"
    proc=subprocess.Popen([a.ffmpeg,"-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s","720x1280","-r","30","-i","pipe:0","-an","-c:v","libx264","-preset","veryfast","-crf","19","-pix_fmt","yuv420p","-movflags","+faststart",str(movie)],stdin=subprocess.PIPE)
    @lru_cache(maxsize=80)
    def bg(key):
        frame=Image.new("RGB",(W,H),PAPER)
        im=Image.open(work/(key+".png")).convert("RGB")
        if key.startswith("paper-") or key=="sheet":
            im.thumbnail((684,987),Image.Resampling.LANCZOS)
            frame.paste(im,((W-im.width)//2,225+(987-im.height)//2))
        else:
            im=im.resize((684,1026),Image.Resampling.LANCZOS)
            frame.paste(im,(18,225))
        return frame
    def marker(draw,pos,r=13):
        x,y=pos
        draw.ellipse((x-r-3,y-r-3,x+r+3,y+r+3),fill="#fff9e8",outline="#542337",width=2)
        draw.ellipse((x-r+3,y-r+3,x+r-3,y+r-3),fill="#eeaf53")
    def on_sheet(p):return 18+p[0]*.684,225+(987-967)//2+p[1]*.684
    total=sum(d for d,*_ in SCENES);elapsed=0;vtt=["WEBVTT",""]
    def tc(s):return f"00:{int(s)//60:02d}:{int(s)%60:02d}.000"
    for i,(sec,caption,stage) in enumerate(SCENES):
        header=Image.new("RGB",(W,205),BAR);hd=ImageDraw.Draw(header)
        hd.text((30,19),"ElevateFoods   /   薑餅工作室",font=font(22,True),fill="#f4d6b1")
        hd.text((688,19),f"{i+1} / {len(SCENES)}",anchor="ra",font=font(21),fill="#f4d6b1")
        titlefont=font(43,True)
        lines=[""]
        for ch in caption:
            if hd.textlength(lines[-1]+ch,font=titlefont)>656:lines.append("")
            lines[-1]+=ch
        starty=78 if len(lines)==1 else 60
        for j,ln in enumerate(lines): hd.text((31,starty+55*j),ln,font=titlefont,fill="#fff9ed")
        vtt.extend([f"{tc(elapsed)} --> {tc(elapsed+sec)}",caption,""])
        for f in range(sec*30):
            ratio=f/(sec*30-1);ease=min(1,max(0,(ratio-.07)/.80))
            key=stage
            if stage in ("paper-draw","paper-mark"): key="sheet"
            if stage=="paper-face":key="paper-full"
            if stage=="digital-draw":key=draw_keys[min(len(draw_keys)-1,int(ease*len(draw_keys)))] if ratio<.88 else "draw-final"
            if stage=="upload":key="upload" if "upload" in meta else "sent"
            frame=bg(key).copy()
            frame.paste(header,(0,0));d=ImageDraw.Draw(frame)
            d.rectangle((0,201,720,206),fill="#ead7c0")
            d.rectangle((0,201,(elapsed+f/30)*W/total,206),fill=GOLD)
            if stage in ("paper-draw","paper-mark"):
                seq=pts[:max(2,round(ease*len(pts)))] if stage=="paper-draw" else pts
                line=[on_sheet(p) for p in seq]
                d.line(line,fill="#342e29",width=6,joint="curve")
                if stage=="paper-draw":marker(d,line[-1],8)
                else:
                    x,y=on_sheet((400,1117));r=10*min(1,ease*2)
                    d.ellipse((x-r,y-r,x+r,y+r),fill="#342e29")
                    if ratio<.55:marker(d,(x+25*(1-ease),y-30*(1-ease)),8)
            elif stage=="paper-face":
                if ratio<.4: p=on_sheet((200,1117))
                else:p=on_sheet((540,460))
                marker(d,p,8)
            elif meta.get(key):
                x,y=meta[key];x=18+x*1.71;y=225+y*1.71
                if y>225 and y<H-5:
                    if stage=="digital-draw":marker(d,(x,y),6)
                    elif .12<ratio<.86:
                        k=min(1,(ratio-.12)*4)
                        marker(d,(x+(1-k)*40,y+(1-k)*35),10+int(2*math.sin(ratio*14)))
            if i==0 and f==30:frame.save(out/"studio.yue.jpg",quality=92)
            proc.stdin.write(frame.tobytes())
        elapsed+=sec
    proc.stdin.close()
    if proc.wait():raise RuntimeError("FFmpeg failed")
    (out/"studio.yue.vtt").write_text("\n".join(vtt),encoding="utf-8")
    print(f"{elapsed} seconds, {elapsed*30} frames")


if __name__=="__main__":
    main()
