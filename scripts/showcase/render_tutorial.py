"""Render synchronized English and Cantonese 30 fps guides from real visitor UI captures."""
import argparse
from bisect import bisect_right
from functools import lru_cache
import json
import math
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT=Path(__file__).resolve().parents[2]
SIZE=(720,1280)
FPS=30
MAT=(18,218,684,1040)
PAPER="#fcf8ef"
BAR="#582338"
SCENES=[
 ("welcome",3,"一齊整個薑餅人！","Let's make a gingerbread person!"),
 ("paper",7,"喺紙上畫個大薑餅人，將外圈連埋。","Draw one big gingerbread outline on paper."),
 ("mark",5,"填黑蜂巢個圓圈，再影低成張紙。","Colour in Honeycomb. Take a photo of the whole sheet."),
 ("add",4,"撳「加相片」。","Tap Add photo."),
 ("picker",4,"揀啱啱影嗰張相。","Choose your worksheet photo."),
 ("honey",5,"睇！入面有蜂巢喇。","There's your honeycomb cookie!"),
 ("styles",3,"再整個笑面薑餅人。撳「揀款式」。","Let's make a smiley one. Tap Pick a style."),
 ("blank",3,"揀「空白曲奇」，由頭開始。","Choose Blank cookie to start fresh."),
 ("full",4,"今次揀「實心」。","This time, choose Full."),
 ("draw",3,"撳「畫糖霜」。","Tap Draw for white icing."),
 ("eyes",6,"輕輕撳兩下，加兩隻眼仔。","Tap twice to add two icing eyes."),
 ("smile",5,"用手指畫個笑口！","Draw a big smile!"),
 ("upload",4,"整好喇！撳「上載設計」。","Tap Upload design."),
 ("name",5,"打個花名，例如 Mia，再撳送出。","Type a nickname, like Mia. Tap Send."),
 ("sent",3,"送到喇，Mia！等老師幫你打印。","All done, Mia! Your teacher can print it.")
]


def clamp(x): return max(0,min(1,x))
def ease(t):
    t=clamp(t)
    return t*t*(3-2*t)
def lerp(a,b,t):return tuple(x+(y-x)*t for x,y in zip(a,b))
def project_sheet(p):return 27+p[0]*.666,236+p[1]*.666
def stamp_time(t):return f"00:{t//60:02d}:{t%60:02d}.000"


class Travel:
    """Interpolate by physical distance, even when an outline has uneven vertices."""
    def __init__(self, points):
        self.points=points
        self.dist=[0]
        for a,b in zip(points,points[1:]):
            self.dist.append(self.dist[-1]+math.dist(a,b))
    def prefix(self,t):
        pos=clamp(t)*self.dist[-1]
        i=min(len(self.points)-2,max(0,bisect_right(self.dist,pos)-1))
        mix=(pos-self.dist[i])/max(1e-8,self.dist[i+1]-self.dist[i])
        end=lerp(self.points[i],self.points[i+1],mix)
        return self.points[:i+1]+[end]


@lru_cache(maxsize=10)
def font(size,bold=False):
    return ImageFont.truetype("C:/Windows/Fonts/"+("msjhbd.ttc" if bold else "msjh.ttc"),size)


def header(i,caption,lang):
    im=Image.new("RGB",(720,204),BAR);d=ImageDraw.Draw(im)
    d.text((31,17),"ElevateFoods  /  "+("薑餅工作室" if lang=="yue" else "Gingerbread Studio"),font=font(22,True),fill="#f4d6b1")
    d.text((686,17),f"{i+1} / {len(SCENES)}",anchor="ra",font=font(21),fill="#f4d6b1")
    parts=list(caption) if lang=="yue" else caption.split(" ")
    joiner="" if lang=="yue" else " "
    size=43 if lang=="yue" else 42
    if lang=="yue":
        while size>38 and d.textlength(caption,font=font(size,True))>652:
            size-=1
    while True:
        lines=[""]
        for word in parts:
            test=(lines[-1]+joiner+word).lstrip()
            if d.textlength(test,font=font(size,True))>652 and lines[-1]:
                lines.append(word)
            else:lines[-1]=test
        if len(lines)<=2:break
        size-=2
    y=75 if len(lines)==1 else 53
    for j,line in enumerate(lines):d.text((31,y+57*j),line,font=font(size,True),fill="#fff9ed")
    return im


def tap_cursor(frame,xy,pulse=0):
    # Anti-aliased edges and fractional-pixel placement keep the dot steady at 30 Hz.
    x,y=xy;left,top=math.floor(x)-32,math.floor(y)-32
    overlay=Image.new("RGBA",(256,256));d=ImageDraw.Draw(overlay)
    cx=(x-left)*4;cy=(y-top)*4
    def circle(r,fill=None,outline=None,width=1):
        r*=4;d.ellipse((cx-r,cy-r,cx+r,cy+r),fill=fill,outline=outline,width=4*width)
    if pulse>0:circle(13+12*pulse,outline=(133,74,39,int(170*(1-pulse))),width=2)
    circle(10,"#fff9e8","#542337",2);circle(5.8,"#edab4c")
    sm=overlay.resize((64,64),Image.Resampling.LANCZOS)
    frame.paste(sm,(left,top),sm)


def render(directory,ffmpeg,lang):
    dest=directory/lang
    info=json.loads((dest/"screens.json").read_text());points=info["points"];sequences=info["sequences"]
    outline=Travel(json.loads((directory/"outline.json").read_text()))
    spiral=Travel([(400+(14.5*i/140)*math.cos(i*.20),1117+(14.5*i/140)*math.sin(i*.20)) for i in range(141)])
    smile=Travel(points["smile"])
    sheet=Image.open(directory/"sheet.png").convert("RGB").resize((666,942),Image.Resampling.LANCZOS)
    selected=Image.open(directory/"Gingerbread.jpg").convert("RGB").resize((666,942),Image.Resampling.LANCZOS)
    full=(0,0,400,640)
    eye=points["eye1"]
    facebox=(eye[0]-36,eye[1]-27,eye[0]+49,eye[1]+109)
    @lru_cache(maxsize=4)
    def src(key):
        with Image.open(dest/(key+".jpg")) as im:return im.convert("RGB")
    def cam(im,box):
        return im.transform((MAT[2],MAT[3]),Image.Transform.EXTENT,tuple(x*4 for x in box),Image.Resampling.BICUBIC)
    @lru_cache(maxsize=10)
    def still(key):return cam(src(key),full)
    def screenpoint(p,box):
        return (MAT[0]+(p[0]-box[0])*MAT[2]/(box[2]-box[0]),MAT[1]+(p[1]-box[1])*MAT[3]/(box[3]-box[1]))
    def zoom(q):
        # Move the image centre and change scale continuously. Bounds at each
        # endpoint are exact, keeping the recorded taps registered with the eyes.
        return lerp(full,facebox,ease(q))
    out=ROOT/"public/help"
    stem="studio.yue" if lang=="yue" else "studio"
    scratch=dest/(stem+".mp4")
    cmd=[ffmpeg,"-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s","720x1280","-r","30","-i","pipe:0","-an","-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-movflags","+faststart",str(scratch)]
    proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    elapsed=0;total=sum(s[1] for s in SCENES);vtt=["WEBVTT",""];pos=(510,929);max_step=0
    for i,(stage,seconds,yue,en) in enumerate(SCENES):
        entry=pos
        cap=yue if lang=="yue" else en
        head=header(i,cap,lang)
        vtt.extend([f"{stamp_time(elapsed)} --> {stamp_time(elapsed+seconds)}",cap,""])
        for f in range(seconds*FPS):
            t=f/FPS;phase=t/seconds
            frame=Image.new("RGB",SIZE,PAPER)
            d=ImageDraw.Draw(frame);key=None;box=full;pulse=0;target=entry;at=None
            def approach(p,start=0,duration=1.1,origin=entry):return lerp(origin,p,ease((t-start)/duration))
            if stage=="welcome":
                key="welcome";target=approach(screenpoint(points["cookie"],full),.1,1.6)
            elif stage in ("paper","mark","picker"):
                frame.paste(selected if stage=="picker" else sheet,(27,236))
                if stage=="paper":
                    seq=outline.prefix(ease((t-.65)/5.75));line=[project_sheet(p) for p in seq]
                    d.line(line,fill="#352d27",width=6,joint="curve")
                    target=approach(line[-1],0,.65)
                elif stage=="mark":
                    d.line([project_sheet(p) for p in outline.points],fill="#352d27",width=6,joint="curve")
                    seq=spiral.prefix(ease((t-1.15)/2.65));line=[project_sheet(p) for p in seq]
                    if t>=1.15:d.line(line,fill="#352d27",width=3,joint="curve")
                    target=approach(line[-1],0,1.15)
                    if t>3.8:target=lerp(line[-1],project_sheet((456,1088)),ease((t-3.8)/.72))
                else:
                    # Show the exact file selected by the native file-chooser event.
                    d.rounded_rectangle((28,1190,692,1240),radius=16,fill="#eee9df")
                    d.text((53,1200),"Gingerbread.jpg",font=font(22,True),fill="#523744")
                    target=approach(project_sheet((578,692)),.12,1.25);at=2.1
                    if t>=at:d.rounded_rectangle((25,234,695,1180),radius=12,outline="#795343",width=4)
            elif stage=="add":
                key="welcome";target=approach(screenpoint(points["add"],full),.12,1.65);at=3.55
            elif stage=="honey":
                key="honey"
                p=points["cookie"];detail=(p[0]-100,p[1]-80,p[0]+100,p[1]+240)
                z=ease(t/1.05) if t<1.05 else (1-ease((t-3.75)/1.2) if t>3.75 else 1)
                box=lerp(full,detail,z)
                target=approach(screenpoint([p[0]+34,p[1]+8],box),0,1.20)
            elif stage=="styles":
                key="honey" if t<2.40 else "styles";at=2.40;target=approach(screenpoint(points["styles"],full),0,1.45)
            elif stage=="blank":
                key="styles" if t<1.85 else "reset";at=1.85;target=approach(screenpoint(points["blank"],full),0,1.25)
            elif stage in ("full","upload"):
                seq=sequences["scroll-fill" if stage=="full" else "scroll-upload"]
                offset=0 if stage=="full" else 1.10
                if stage=="upload" and t<offset:
                    key="face";box=zoom(1-t/offset)
                    target=screenpoint([eye[0]+20,eye[1]+12],box)
                else:
                    ix=int((t-offset)*30)
                    key=seq[min(ix,len(seq)-1)] if ix<len(seq) else stage
                    if ix<0:key=seq[0]
                    arrival=1.0 if stage=="full" else 1.90
                    target=approach(screenpoint(points[stage],full),arrival,1.25)
                    if stage=="upload":
                        old=screenpoint([eye[0]+20,eye[1]+12],full)
                        target=approach(screenpoint(points["upload"],full),offset+.30,1.55,origin=old)
                    at=3.45 if stage=="upload" else 2.80
            elif stage=="draw":
                key="full" if t<1.70 else "ready";at=1.70;target=approach(screenpoint(points["draw"],full),0,1.20)
            elif stage=="eyes":
                box=zoom(t/1.35)
                a=screenpoint(points["eye1"],box);b=screenpoint(points["eye2"],box)
                key="ready" if t<2.25 else ("eye1" if t<4.35 else "eye2")
                if t<2.6:target=approach(a,0,1.90);at=2.25
                else:target=lerp(a,b,ease((t-2.6)/1.45));at=4.35
                if t>4.75:target=lerp(b,(b[0]+52,b[1]+24),ease((t-4.75)/.85))
            elif stage=="smile":
                box=facebox;key="eye2" if t<3.65 else "face"
                trace=smile.prefix(ease((t-.95)/2.70))
                target=approach(screenpoint(trace[-1],box),0,.95)
                if t>=3.65:target=lerp(screenpoint(trace[-1],box),screenpoint([eye[0]+20,eye[1]+12],box),ease((t-3.65)/.90))
            elif stage=="name":
                key=("dialog" if t<1 else ("type1" if t<1.4 else ("type2" if t<1.8 else "type3")))
                n=screenpoint(points["name"],full);send=screenpoint(points["send"],full)
                target=approach(n,0,.82) if t<2.1 else lerp(n,send,ease((t-2.1)/1.2));at=4.38
            elif stage=="sent":
                key="sent";target=approach(screenpoint(points["success"],full),.08,1.2)
            if key is not None:
                bitmap=still(key) if box==full else cam(src(key),box)
                frame.paste(bitmap,(MAT[0],MAT[1]))
                if stage=="smile" and .95<=t<3.65:
                    line=[screenpoint(p,box) for p in trace]
                    width=round(3.3*math.dist(points["eye1"],points["eye2"])/(0.15*106)*MAT[2]/(box[2]-box[0]))
                    d.line(line,fill="#fff9e9",width=max(3,width),joint="curve")
            if at is not None and at<=t<at+.6:pulse=.01+.98*ease((t-at)/.6)
            max_step=max(max_step,math.dist(target,pos))
            pos=target
            tap_cursor(frame,pos,pulse)
            frame.paste(head,(0,0));d.rectangle((0,201,720,206),fill="#ead7c0")
            d.rectangle((0,201,(elapsed+t)*720/total,206),fill="#ffcf87")
            if i==0 and f==30:frame.save(dest/(stem+".jpg"),quality=92)
            proc.stdin.write(frame.tobytes())
        elapsed+=seconds
    proc.stdin.close()
    if proc.wait():raise RuntimeError("FFmpeg encode failed")
    shutil.copyfile(scratch,out/(stem+".mp4"))
    shutil.copyfile(dest/(stem+".jpg"),out/(stem+".jpg"))
    (out/(("studio.yue" if lang=="yue" else "studio.en")+".vtt")).write_text("\n".join(vtt),encoding="utf-8")
    print(lang,total,"seconds",FPS*total,"frames. Max pointer travel per frame",round(max_step,2))


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("directory",type=Path)
    parser.add_argument("--ffmpeg",required=True)
    parser.add_argument("--language",choices=["en","yue","both"],default="both")
    a=parser.parse_args()
    for language in ["yue","en"] if a.language=="both" else [a.language]:
        render(a.directory,a.ffmpeg,language)
