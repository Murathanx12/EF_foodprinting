"""Render the Cantonese museum TV master from the team's media.

Source material: the supplied August 2025 PDF and the team's November 2026 press folder.
All artwork and type is composed directly on a 3840 x 2160 canvas.
"""
import argparse
import json
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
import subprocess
from urllib.request import urlopen

import fitz
from PIL import Image, ImageDraw, ImageFont, ImageOps
from reportlab.graphics.barcode.qr import QrCodeWidget


W,H=3840,2160
FPS=30
IMAGE_X,IMAGE_Y=1560,248
PW,PH=2112,1590
PAPER=(248,244,233)
FOREST=(24,63,54)
RUST=(155,58,34)
MILK=(255,252,242)
URL="https://ef-foodprinting.vercel.app/"


@dataclass(frozen=True)
class Scene:
    key: str
    duration: int
    topic: str
    title: tuple
    body: tuple
    caption: str
    dark: bool=False


FILM=[
    Scene("opening",8,"香港科學館",("食材打成蓉，","仲認唔認得？"),
          ("有啲長者咀嚼有困難，","需要食較軟嘅食物。","食材打成蓉，原本嘅樣都變埋。"),"傳統軟餐　／　食物打印示例",True),
    Scene("prepare",6,"準備食材",("一餐飯，","由食材開始。"),
          ("先揀食材，再調成","可以從唧嘴擠出嘅稠度。"),"食物打印設備構想圖　／　備餐示例"),
    Scene("print",6,"打印過程",("跟住路線，","逐層唧出。"),
          ("機器沿住設計好嘅路線郁，","食材就喺盤上一層層成形。"),"EF-X4 食物打印機實錄",True),
    Scene("soft",7,"食物同質感",("軟餐都有","唔同形狀。"),
          ("同一隻碟上面，","每款食物可以有自己嘅形狀，","方便食客分辨。"),"ElevateFoods 軟餐配搭示例"),
    Scene("dishes",7,"節日菜式",("一個月餅，","幾多款花紋？"),
          ("換一個設計，","唧嘴就可以畫出另一款花紋。"),"紫色月餅試作　／　節日糕點設計圖"),
    Scene("workshop",7,"學校工作坊",("喺課室，","一齊試吓！"),
          ("由觀察唧嘴點樣郁，","到認識食材同形狀，","同學可以近距離睇到打印過程。"),"ElevateFoods 食物科技教育工作坊",True),
    Scene("studio",8,"薑餅人工作室",("到你畫個","薑餅人喇！"),
          ("畫好外形，揀一款花紋。","同大人一齊掃碼試吓。"),"工作紙　／　薑餅人工作室"),
]


def font(size,bold=False,latin=False):
    names=("calibrib.ttf","calibri.ttf") if latin else ("msjhbd.ttc","msjh.ttc")
    return ImageFont.truetype(str(Path("C:/Windows/Fonts")/(names[0] if bold else names[1])),size,index=0)


def label(draw,xy,text,size,color,bold=False,latin=False):
    draw.text(xy,text,font=font(size,bold,latin),fill=color,anchor="lt")


def qr_image(size):
    widget=QrCodeWidget(URL,barLevel="M")
    widget.qr.make()
    n=widget.qr.getModuleCount()
    pixels=n+8
    unit=size//pixels
    qr=Image.new("RGB",(pixels*unit,pixels*unit),"white")
    d=ImageDraw.Draw(qr)
    for row in range(n):
        for col in range(n):
            if widget.qr.isDark(row,col):
                x,y=(4+col)*unit,(4+row)*unit
                d.rectangle((x,y,x+unit-1,y+unit-1),fill=(24,48,38))
    return qr


def artwork(scene):
    background,ink,accent=(FOREST,MILK,(255,170,111)) if scene.dark else (PAPER,FOREST,RUST)
    base=Image.new("RGB",(W,H),background)
    draw=ImageDraw.Draw(base)
    label(draw,(156,112),"ElevateFoods",76,ink,True,True)
    label(draw,(IMAGE_X,132),scene.topic,54,ink,True)
    draw.line((155,205,3672,205),fill=ink,width=3)
    # Large titles and subtitle copy stay in the TV's 4% title-safe area.
    title_size=160
    for line in scene.title:
        while draw.textlength(line,font=font(title_size,True))>1290:
            title_size-=2
    ty=560 if scene.key=="studio" else 675
    for j,line in enumerate(scene.title):
        label(draw,(150,ty+200*j),line,title_size,ink,True)
    by=ty+450
    draw.line((157,by,318,by),fill=accent,width=13)
    for j,line in enumerate(scene.body):
        size=66
        while draw.textlength(line,font=font(size))>1290:
            size-=1
        label(draw,(156,by+85+98*j),line,size,ink)
    if scene.key=="studio":
        qr=qr_image(400)
        base.paste(qr,(157,1410))
        label(draw,(580,1510),"薑餅人工作室",64,ink,True)
        label(draw,(580,1610),"ef-foodprinting.vercel.app",49,ink,False,True)
    label(draw,(IMAGE_X,1890),scene.caption,48,ink)
    draw.line((156,1998,3672,1998),fill=ink,width=2)
    label(draw,(156,2026),"香港科學館",42,ink)
    rfont=font(42)
    text="食物科技　／　3D 食物打印"
    draw.text((3672,2026),text,font=rfont,fill=ink,anchor="rt")
    return base


def extract(pdf,xref):
    return Image.open(BytesIO(pdf.extract_image(xref)["image"])).convert("RGB")


def fit(im,wh,anchor=(.5,.5)):
    return ImageOps.fit(im,wh,method=Image.Resampling.LANCZOS,centering=anchor)


def crop_relative(im,xyxy):
    w,h=im.size
    return im.crop(tuple(round(v*(w if i%2==0 else h)) for i,v in enumerate(xyxy)))


def press_photo(directory,name):
    path=directory/f"{name}.jpg"
    if not path.is_file():
        with (directory/"press-sources.json").open(encoding="utf-8") as manifest:
            source_id=json.load(manifest)[name]
        url=f"https://drive.usercontent.google.com/download?id={source_id}&export=download&confirm=t"
        with urlopen(url,timeout=45) as response, Image.open(BytesIO(response.read())) as raw:
            image=ImageOps.exif_transpose(raw).convert("RGB")
            image.save(path,quality=97,subsampling=0)
    with Image.open(path) as image:
        return image.convert("RGB")


def photos(scene,pdf,worksheet,press_dir,captures=None):
    size=(PW+64,PH)
    get=lambda x:extract(pdf,x)
    press=lambda name:press_photo(press_dir,name)
    if scene.key=="opening":
        tray=crop_relative(press("soft"),(.0,.43,1,.92))
        return diptych(get(65),tray,size,.47,(.48,.45),(.58,.50))
    if scene.key=="prepare":
        machine=crop_relative(press("machine"),(.345,.06,.685,.97))
        return diptych(machine,get(72),size,.50,(.50,.45),(.44,.54))
    if scene.key=="soft":
        pair=get(427)
        meal=crop_relative(pair,(.023,.044,.486,.967))
        fish=crop_relative(press("fish"),(.11,.15,.94,.81))
        return diptych(meal,fish,size,.45,(.48,.5),(.52,.5))
    if scene.key=="dishes":
        moon=crop_relative(press("moon"),(.14,.22,.91,.80))
        return diptych(moon,press("pastry"),size,.39,(.53,.55),(.47,.52))
    if scene.key=="workshop":
        # The crop ends at the stage apron, above the audience. Anonymize both
        # people at the demo benches before any resizing or camera movement.
        stage=press("stage")
        for x0,y0,x1,y1 in [(.206,.537,.260,.629),(.777,.463,.834,.561)]:
            bounds=tuple(round(v*(stage.width if i%2==0 else stage.height))
                         for i,v in enumerate((x0,y0,x1,y1)))
            region=stage.crop(bounds)
            region=region.resize((3,4),Image.Resampling.BOX).resize(region.size,Image.Resampling.NEAREST)
            stage.paste(region,bounds[:2])
        projection=crop_relative(stage,(.045,.185,.955,.725))
        choco=crop_relative(press("choc"),(.025,.270,.98,.798))
        panel=Image.new("RGB",size,PAPER)
        w,h=size
        cut=900
        panel.paste(fit(projection,(w,cut-8),(.5,.52)),(0,0))
        panel.paste(fit(choco,(w,h-cut-8),(.53,.53)),(0,cut+8))
        return panel
    if scene.key=="studio":
        if captures:
            # The same marked paper and its actual browser result come from the studio capture.
            panel=Image.new("RGB",size,(226,228,212))
            for filename,slot,x in [("paper-honey.png",1040,40),("honey.png",1000,1120)]:
                with Image.open(captures/filename) as shot:
                    image=ImageOps.contain(shot.convert("RGB"),(slot,1440),method=Image.Resampling.LANCZOS)
                panel.paste(image,(x+(slot-image.width)//2,(PH-image.height)//2))
            return panel
        with fitz.open(worksheet) as document:
            p=document[0].get_pixmap(matrix=fitz.Matrix(2.7,2.7),alpha=False)
            sheet=Image.frombytes("RGB",(p.width,p.height),p.samples)
        # Keep the full physical sheet visible alongside two extracted details.
        panel=Image.new("RGB",size,(226,228,212))
        whole=ImageOps.contain(sheet,(1120,1450),method=Image.Resampling.LANCZOS)
        panel.paste(whole,(70,(PH-whole.height)//2))
        patterns=crop_relative(sheet,(.08,.70,.92,.95))
        detail=fit(patterns,(906,460),(.5,.56))
        panel.paste(detail,(1190,530))
        draw=ImageDraw.Draw(panel)
        label(draw,(1189,1060),"揀你鍾意嘅花紋",54,FOREST,True)
        return panel
    raise ValueError(scene.key)


def diptych(a,b,size,split,anchora,anchorb):
    w,h=size; x=int(w*split)
    im=Image.new("RGB",size,(248,244,233))
    im.paste(fit(a,(x-8,h),anchora),(0,0))
    im.paste(fit(b,(w-x-8,h),anchorb),(x+8,0))
    return im


def encode(scene,args,pdf):
    s=args.scratch
    base=s/f"{scene.key}-base.png"
    artwork(scene).save(base)
    cmd=[str(args.ffmpeg),"-hide_banner","-loglevel","error","-y","-filter_complex_threads","3","-i",str(base)]
    if scene.key=="print":
        cmd+=["-ss","18.3","-i",str(args.printer)]
        # The source carries English advertising in its middle band. Show the actual
        # syringe outlet and tray underneath it. The Cantonese text stays on our plate.
        effect=f"[1:v]fps=30,crop=710:380:485:700,scale={PW}:{PH}:force_original_aspect_ratio=increase,crop={PW}:{PH},setsar=1[art]"
    else:
        photo=s/f"{scene.key}-photo.jpg"
        photos(scene,pdf,args.worksheet,args.scratch,args.captures).save(photo,quality=97,subsampling=0)
        cmd+=["-i",str(photo)]
        # Keep typography perfectly still and pan only the photographs.
        effect=(f"[1:v]format=yuv420p,loop=loop=-1:size=1:start=0,setpts=N/30/TB,"
                f"crop={PW}:{PH}:x='64*t/{scene.duration}':y=0[art]")
    graph=("[0:v]format=yuv420p,loop=loop=-1:size=1:start=0,setpts=N/30/TB[bg];"+
           effect+f";[bg][art]overlay={IMAGE_X}:{IMAGE_Y},setsar=1,scale=out_color_matrix=bt709:out_range=tv,"
           "format=yuv420p,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709[out]")
    cmd+=["-filter_complex",graph,"-map","[out]","-an","-r","30","-frames:v",str(scene.duration*FPS)]
    if args.encoder=="h264_nvenc":
        cmd+=["-c:v",args.encoder,"-preset","p4","-tune","hq","-rc","vbr","-cq","18","-b:v","9M","-maxrate","20M","-bufsize","32M"]
    else:
        cmd+=["-c:v","libx264","-preset","veryfast","-crf","18","-threads","6"]
    target=s/f"{scene.key}.mp4"
    cmd+=["-pix_fmt","yuv420p","-g","60","-profile:v","high","-level","5.1","-colorspace","bt709",
          "-color_primaries","bt709","-color_trc","bt709","-color_range","tv","-bsf:v",
          "h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1",
          "-movflags","+faststart",str(target)]
    subprocess.run(cmd,check=True)


def main():
    p=argparse.ArgumentParser()
    for name in ("ffmpeg","deck","printer","worksheet","scratch","output"):
        p.add_argument("--"+name,required=True,type=Path)
    p.add_argument("--scenes",nargs="+",choices=[s.key for s in FILM])
    p.add_argument("--press-manifest",type=Path,help="Private JSON mapping machine, pastry, fish, soft, choc, stage and moon to the team Drive asset IDs. Optional with cached photos.")
    p.add_argument("--captures",type=Path,help="Folder produced by capture_tutorial.py")
    p.add_argument("--encoder",choices=["h264_nvenc","libx264"],default="h264_nvenc")
    p.add_argument("--concat-only",action="store_true")
    args=p.parse_args()
    args.scratch.mkdir(parents=True,exist_ok=True)
    if args.press_manifest:
        (args.scratch/"press-sources.json").write_bytes(args.press_manifest.read_bytes())
    with fitz.open(args.deck) as pdf:
        for scene in FILM:
            if not args.concat_only and (not args.scenes or scene.key in args.scenes):
                encode(scene,args,pdf)
    if args.scenes:
        return
    listfile=args.scratch/"sequence.txt"
    listfile.write_text("".join(f"file '{s.key}.mp4'\n" for s in FILM),encoding="ascii")
    args.output.parent.mkdir(parents=True,exist_ok=True)
    subprocess.run([str(args.ffmpeg),"-loglevel","error","-y","-f","concat","-safe","0","-i",str(listfile),
                    "-c","copy","-movflags","+faststart",str(args.output)],check=True)


if __name__=="__main__":
    main()
