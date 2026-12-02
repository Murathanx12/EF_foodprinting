import csv
import json
import math
import shutil
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

ROOT=Path(__file__).resolve().parents[1]/"desktop"
sys.path.insert(0,str(ROOT/"studio"))
from slicer import *
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import LineString

def font(size,bold=False):
    name="segoeuib.ttf" if bold else "segoeui.ttf"
    return ImageFont.truetype(str(Path("C:/Windows/Fonts")/name),size)

def draw_paths(d,layer,center,scale_px,width=3.3):
    for path in layer["paths"]:
        color="#964C2E" if path["role"]=="wall" else "#BE714A"
        pts=[(round(center[0]+(x-280)*scale_px),round(center[1]-(y-120)*scale_px)) for x,y in path["points"]]
        w=max(2,round(width*scale_px))
        d.line(pts,fill=color,width=w,joint="curve")
        for x,y in [pts[0],pts[-1]]:
            r=(w-1)/2
            d.ellipse((x-r,y-r,x+r,y+r),fill=color)

def share_sheet(entries):
    img=Image.new("RGB",(1570,1130),"#F6F2E9")
    d=ImageDraw.Draw(img)
    d.text((65,43),"ELEVATE FOODS   /   DECEMBER PRINT TRIALS",font=font(23,True),fill="#32614E")
    d.text((60,77),"One outline, four open fills",font=font(73,True),fill="#253A32")
    d.text((66,183),"Gingerbread toolpaths from PrusaSlicer  ·  3 mm nozzle  ·  82 mm tall on the tray",font=font(28),fill="#47574E")
    for i,entry in enumerate(entries):
        left=65+i*290
        d.rounded_rectangle((left,277,left+276,830),radius=20,fill="#FFFCF6",outline="#E2DACD",width=2)
        d.text((left+20,302),entry["id"][:2],font=font(28,True),fill="#426B59")
        draw_paths(d,entry["layers"][0],(left+138,535),3.55)
        d.text((left+15,724),entry["title"],font=font(23,True),fill="#253A32")
        sub="Perimeter only" if entry["pattern"]=="outline" else f'{entry["density"]}% infill setting'
        d.text((left+15,764),sub,font=font(21),fill="#54665D")
    d.line((65,896,1502,896),fill="#CECCBD",width=2)
    d.text((66,930),"First-layer comparison",font=font(31,True),fill="#253A32")
    d.text((66,990),"Each design starts with an open base at Z 2.5 mm. The darker path is the perimeter.",font=font(26),fill="#47574E")
    d.text((66,1036),"Printed line width and gap size will depend on the paste. These previews use a nominal 3.3 mm bead.",font=font(23),fill="#47574E")
    img.save(ROOT/"Gingerbread_Toolpaths.png",optimize=True)

def layout(entry):
    im=Image.new("RGB",(1500,810),"#F6F2E9")
    d=ImageDraw.Draw(im)
    d.text((65,40),"ELEVATE FOODS   /   FOUR-HEAD LAYOUT STUDY",font=font(22,True),fill="#32614E")
    d.text((62,87),"If the cross marks the array midpoint",font=font(51,True),fill="#253A32")
    d.text((65,166),"Hypothetical nozzle tracks on the 450 × 200 mm bed  ·  Top view",font=font(24),fill="#47574E")
    left,top,sc=187,235,2.50
    d.rounded_rectangle((left,top,left+450*sc,top+200*sc),radius=8,fill="#FFFCF6",outline="#8F9D8B",width=3)
    for x in range(25,450,25):
        d.line((left+x*sc,top+3,left+x*sc,top+200*sc-3),fill="#EEE9DB")
    for y in range(25,200,25):
        d.line((left+3,top+y*sc,left+450*sc-3,top+y*sc),fill="#EEE9DB")
    for i in range(4):
        center=(left+(160+i*80)*sc,top+80*sc)
        draw_paths(d,entry["layers"][0],center,sc)
        d.text((center[0],top+395),f"T{i}   ·   X{160+i*80}",font=font(20,True),fill="#426B59",anchor="mm")
    d.text((750,770),"X280 Y120 is the reported cross. Confirm its relationship to the heads before duplication.",font=font(22),fill="#47574E",anchor="mm")
    im.save(ROOT/"Four_Head_Layout.png")

shape=size_shape(gingerbread(),82)
entries=[]
allpaths={}
for name,pattern,density,layers,first,angle in EXAMPLES:
    with tempfile.TemporaryDirectory() as temp:
        f=Path(temp)
        raw=native_slice(f,shape,pattern,density,layers,first,angle,True)
        paths=deposition_paths(raw)
        zs=sorted(set(p["z"] for p in paths))
        assert zs==[round(first+i*2.3,3) for i in range(layers)],(name,zs)
        with ZipFile(f/"Gingerbread.3mf") as z:
            assert "Metadata/Slic3r_PE.config" in z.namelist()
        shutil.copyfile(f/"Gingerbread.3mf",ROOT/"projects"/(name+".3mf"))
        if name.startswith("03"):
            shutil.copyfile(f/"Gingerbread.stl",ROOT/"models"/"Gingerbread_82mm.stl")
        code=finished_gcode(paths,name)
        (ROOT/"tests"/(name+".gcode")).write_text(code,encoding="ascii")
        entry=dict(id=name,title=PATTERNS[pattern][1],pattern=pattern,density=density,first=first,angle=angle,layers=previews(paths),count=layers)
        entries.append(entry)
        allpaths[name]=paths
        print(name, len(paths),zs,round(sum(len(p["segments"]) for p in paths)),flush=True)
stripes=allpaths["03_candy_stripes"]
(ROOT/"tests"/"00_motion_only.gcode").write_text(finished_gcode(stripes,"Motion only | dry stripes",True),encoding="ascii")
ratio=2.5*(3.3-2.5*(1-math.pi/4))/(math.pi*1.5**2)
coupon=[dict(z=2.5,kind="Flow coupon",start=[270,116],segments=[[290,116,20*ratio,1080]]),
        dict(z=2.5,kind="Flow coupon",start=[290,124],segments=[[270,124,20*ratio,1080]])]
(ROOT/"tests"/"01_flow_coupon.gcode").write_text(finished_gcode(coupon,"Two 20 mm lines | T0 flow coupon"),encoding="ascii")
(ROOT/"studio"/"examples.js").write_text("window.TRIALS="+json.dumps(entries,separators=(",",":"))+";",encoding="utf8")
share_sheet([entries[i] for i in [0,1,2,3,6]])
layout(entries[1])

with (ROOT/"Bench_Log.csv").open("w",newline="") as f:
    w=csv.writer(f)
    w.writerow(["Job","Pattern","Nominal density (%)","Layer Z (mm)","Paste / batch","Controller / mode","Measured lift (mm)","Bead width (mm)","Smallest open gap (mm)","Dragging / ooze","Handling after removal","Decision"])
    w.writerow(["00_motion_only","Air trace","","5.0","","","","","","","",""])
    w.writerow(["01_flow_coupon","Two 20 mm lines","","2.5","","","","","","","",""])
    for item in entries:
        w.writerow([item["id"],item["title"],item["density"]," / ".join(str(l["z"]) for l in item["layers"])]+[""]*8)
