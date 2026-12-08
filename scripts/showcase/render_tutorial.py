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
 ("picker",4,"喺相簿揀呢張畫紙相。","In your photos, choose this worksheet."),
 ("honey",5,"睇！入面有蜂巢喇。","There's your honeycomb cookie!"),
 ("styles",3,"再整個笑面薑餅人。撳「揀款式」。","Let's make a smiley one. Tap Pick a style."),
 ("blank",3,"揀「空白曲奇」，由頭開始。","Choose Blank cookie to start fresh."),
 ("full",4,"空白曲奇已經揀咗「實心」。","Your blank cookie starts with Full selected."),
 ("draw",3,"白色糖霜畫筆準備好喇。","The white icing pen is ready."),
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
    logo=brand_logo()
    d.rounded_rectangle((30,14,42+logo.width,26+logo.height),radius=6,fill=PAPER)
    im.paste(logo,(36,20),logo)
    d.text((60+logo.width,16),("薑餅工作室" if lang=="yue" else "Gingerbread Studio"),font=font(22,True),fill="#f4d6b1")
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


@lru_cache(maxsize=1)
def brand_logo():
    logo=Image.open(ROOT/"public/workshop/brand/elevatefoods.png").convert("RGBA")
    logo=logo.crop(logo.getchannel("A").getbbox())
    logo.thumbnail((136,25),Image.Resampling.LANCZOS)
    return logo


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


def render(directory,ffmpeg,lang,out):
    dest=directory/lang
    info=json.loads((dest/"screens.json").read_text());points=info["points"];sequences=info["sequences"]
    outline=Travel(json.loads((directory/"outline.json").read_text()))
    spiral=Travel([(400+(14.5*i/140)*math.cos(i*.20),1117+(14.5*i/140)*math.sin(i*.20)) for i in range(141)])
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
    out.mkdir(parents=True,exist_ok=True)
    stem="studio.yue" if lang=="yue" else "studio"
    scratch=dest/(stem+".mp4")
    cmd=[ffmpeg,"-hide_banner","-loglevel","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s","720x1280","-r","30","-i","pipe:0","-an","-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-movflags","+faststart",str(scratch)]
    proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    elapsed=0
    total=sum(s[1] for s in SCENES)
    vtt=["WEBVTT",""]
    last_seen=None
    max_step=0
    audit=[]
    actions=info["actions"]

    for i,(stage,seconds,yue,en) in enumerate(SCENES):
        cap=yue if lang=="yue" else en
        head=header(i,cap,lang)
        vtt.extend([f"{stamp_time(elapsed)} --> {stamp_time(elapsed+seconds)}",cap,""])
        for f in range(seconds*FPS):
            t=f/FPS
            frame=Image.new("RGB",SIZE,PAPER)
            d=ImageDraw.Draw(frame)
            key=None
            box=full
            cursor=None
            pulse=0
            highlight=None

            def press(name, press_at, release_at, after, *, point_only=False):
                """Use the three recorded UI states in their actual event order."""
                nonlocal key,cursor,pulse,highlight
                action=actions[name]
                target=screenpoint(action["point"],box)
                down=round(press_at*FPS)
                up=round(release_at*FPS)
                if f>=up:
                    key=after
                    return
                key=name+("-before" if f<down else "-down")
                if f<down-26:
                    return
                progress=ease((f-(down-26))/16)
                # Only approach this control once the camera and page have settled.
                cursor=lerp((target[0]+15,target[1]+20),target,progress)
                if not point_only:
                    rect=action["rect"]
                    highlight=(*screenpoint(rect[:2],box),*screenpoint(rect[2:],box))
                if f>=down:
                    pulse=.05+.92*(f-down)/max(1,up-down-1)
                if f==down:
                    audit.append({"action":name,"frame":elapsed*FPS+f,"releaseFrame":elapsed*FPS+up,
                                  "cursor":list(cursor),"captureRect":action["rect"],"selector":action["selector"]})

            if stage=="welcome":
                key="welcome"
            elif stage in ("paper","mark"):
                frame.paste(sheet,(27,236))
                if stage=="paper":
                    if t>=.60:
                        seq=outline.prefix(ease((t-.60)/5.80))
                        line=[project_sheet(p) for p in seq]
                        d.line(line,fill="#352d27",width=6,joint="curve")
                        if t<6.40:cursor=line[-1]
                else:
                    d.line([project_sheet(p) for p in outline.points],fill="#352d27",width=6,joint="curve")
                    if t>=.55:
                        seq=spiral.prefix(ease((t-.55)/2.70))
                        line=[project_sheet(p) for p in seq]
                        d.line(line,fill="#352d27",width=3,joint="curve")
                        if t<3.25:cursor=line[-1]
                    if t>=3.25:
                        q=project_sheet((400,1117))
                        d.ellipse((q[0]-10,q[1]-10,q[0]+10,q[1]+10),fill="#352d27")
            elif stage=="add":
                press("add",3.68,4.00,None)
            elif stage=="picker":
                # The system chooser differs between devices. Show the exact
                # selected photograph without simulating a tap on its contents.
                frame.paste(selected,(27,236))
                d.rounded_rectangle((28,1190,692,1240),radius=16,fill="#eee9df")
                d.text((53,1200),"Gingerbread.jpg",font=font(22,True),fill="#523744")
            elif stage=="honey":
                key="honey"
                p=points["cookie"]
                detail=(p[0]-100,p[1]-80,p[0]+100,p[1]+240)
                z=ease(t/1.05) if t<1.05 else (1-ease((t-3.75)/1.2) if t>3.75 else 1)
                box=lerp(full,detail,z)
            elif stage=="styles":
                press("styles",1.70,2.00,"styles")
            elif stage=="blank":
                press("blank",1.45,1.75,"reset")
            elif stage=="full":
                seq=sequences["scroll-fill"]
                key=seq[f] if f<len(seq) else "full"
                if f>=len(seq)+5:
                    rect=actions["full"]["rect"]
                    highlight=(*screenpoint(rect[:2],box),*screenpoint(rect[2:],box))
            elif stage=="draw":
                key="ready"
                rect=actions["draw"]["rect"]
                highlight=(*screenpoint(rect[:2],box),*screenpoint(rect[2:],box))
            elif stage=="eyes":
                box=zoom(t/1.1)
                if f<round(3.1*FPS):
                    press("eye1",2.12,2.40,"eye1",point_only=True)
                else:
                    press("eye2",4.44,4.72,"eye2",point_only=True)
            elif stage=="smile":
                box=facebox
                key="eye2"
                # Draw the actual SVG gesture recorded once per pointer event.
                # Real browser path caps stay round throughout the moving stroke.
                if 18<=f<35:
                    target=screenpoint(points["smile"][0],box)
                    cursor=lerp((target[0]-14,target[1]+18),target,ease((f-18)/15))
                elif 35<=f<75:
                    sample=f-34
                    key=f"smile-{sample:02d}"
                    cursor=screenpoint(points["smile"][sample],box)
                elif f>=75:
                    key="face"
            elif stage=="upload":
                seq=sequences["scroll-upload"]
                if f<30:
                    key="face"
                    box=zoom(1-t)
                elif f<30+len(seq):
                    key=seq[f-30]
                else:
                    press("upload",3.68,4.00,None)
            elif stage=="name":
                if t<.85:key="dialog"
                elif t<1.20:key="type1"
                elif t<1.55:key="type2"
                elif t<2.20:key="type3"
                else:press("send",4.68,5.00,None)
            elif stage=="sent":
                key="sent"

            if key is not None:
                bitmap=still(key) if box==full else cam(src(key),box)
                frame.paste(bitmap,(MAT[0],MAT[1]))
            if highlight:
                x0,y0,x1,y1=highlight
                d.rounded_rectangle((x0+2,y0+2,x1-2,y1-2),radius=11,outline="#a66424",width=4)
            if cursor:
                if last_seen:
                    max_step=max(max_step,math.dist(cursor,last_seen))
                tap_cursor(frame,cursor,pulse)
            last_seen=cursor
            frame.paste(head,(0,0))
            d.rectangle((0,201,720,206),fill="#ead7c0")
            d.rectangle((0,201,(elapsed+t)*720/total,206),fill="#ffcf87")
            if i==0 and f==30:frame.save(dest/(stem+".jpg"),quality=92)
            proc.stdin.write(frame.tobytes())
        elapsed+=seconds
    (dest/"video-actions.json").write_text(json.dumps(audit,indent=2),encoding="utf8")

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
    parser.add_argument("--out",type=Path,default=ROOT/"public/help")
    parser.add_argument("--language",choices=["en","yue","both"],default="both")
    a=parser.parse_args()
    for language in ["yue","en"] if a.language=="both" else [a.language]:
        render(a.directory,a.ffmpeg,language,a.out)
