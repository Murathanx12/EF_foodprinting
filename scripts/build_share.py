"""Make the downloadable R2 bench kit and pictures from the browser's real toolpaths."""
import json
import csv
import subprocess
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from PIL import Image,ImageDraw,ImageFont

ROOT=Path(__file__).resolve().parents[1]
WEB=ROOT/"public"
OUT=WEB/"downloads"
DESKTOP=ROOT/"desktop"
TRIALS=[("10_honey_10mm",{"cell":10}),("11_honey_14mm",{"cell":14}),("12_honey_18mm",{"cell":18})]
NODE="""const g=require('./public/paths.js');const c=JSON.parse(process.argv[1]);const j=g.plan(c);process.stdout.write(JSON.stringify({paths:j.paths,code:g.gcode(j)}));"""

def render(cfg):
    return json.loads(subprocess.check_output(["node","-e",NODE,json.dumps(cfg)],cwd=ROOT))

def font(n,bold=False):
    for name in (("segoeuib.ttf" if bold else "segoeui.ttf"),("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf")):
        try:return ImageFont.truetype(name,n)
        except OSError:pass
    return ImageFont.load_default(size=n)

def sheet(name,title,caption,options):
    width,height=1500,810
    im=Image.new("RGB",(width,height),"#f5f2e8");d=ImageDraw.Draw(im)
    d.text((57,40),"ELEVATE FOODS   /   FOOD PRINTING LAB",font=font(22,True),fill="#3d654f")
    d.text((55,82),title,font=font(57,True),fill="#203e31")
    d.text((59,172),caption,font=font(25),fill="#526657")
    span=(width-96)/len(options)
    for i,(label,detail,paths) in enumerate(options):
        left=48+i*span
        d.rounded_rectangle((left+6,249,left+span-6,716),radius=15,fill="#fffbf2",outline="#d7d8c6",width=2)
        cx=left+span/2; scale=min((span-50)/69,3.8)
        for path in paths:
            pts=[(round(cx+x*scale),round(443-y*scale)) for x,y in path["points"]]
            color="#8a452b" if path["role"]=="wall" else "#b66a41";w=round(3.3*scale)
            d.line(pts,fill=color,width=w,joint="curve")
            for x,y in (pts[0],pts[-1]):
                r=(w-1)/2;d.ellipse((x-r,y-r,x+r,y+r),fill=color)
        d.text((cx,635),label,font=font(25,True),fill="#203e31",anchor="mm")
        d.text((cx,679),detail,font=font(19),fill="#516455",anchor="mm")
    d.text((59,756),"Top views from the exported paths. Actual gap width depends on how far the paste spreads.",font=font(23),fill="#526657")
    im.save(OUT/name,optimize=True)

def main():
    cases=[]
    for name,cfg in TRIALS:
        job=render(cfg);pitch=cfg["cell"]
        (DESKTOP/"tests"/(name+".gcode")).write_text(job["code"],encoding="ascii")
        cases.append((f"{pitch} mm cell",f"{pitch-3.3:.1f} mm nominal opening",job["paths"]))
    log=DESKTOP/"Bench_Log.csv"
    with log.open(newline="",encoding="utf8") as f:rows=list(csv.reader(f))
    keep=[r for r in rows if r and r[0] not in {n for n,_ in TRIALS}]
    with log.open("w",newline="",encoding="utf8") as f:
        csv.writer(f).writerows(keep+[[n,f"Honeycomb {cfg['cell']} mm","","2.5"]+[""]*8 for n,cfg in TRIALS])
    sheet("Honeycomb_Comparison.png","Choose the honeycomb cell size","Same 82 mm figure, 3 mm nozzle and 3.3 mm nominal bead. Cell size is measured across flats.",cases)
    options=[("Outline","One perimeter","outline"),("Candy stripes","28% setting","lines"),("Honeycomb","12 mm cells","honey"),("Winter waves","28% setting","waves"),("Chevrons","28% setting","knit")]
    sheet("Gingerbread_Concepts.png","Five gingerbread patterns","One open first layer for each figure. Upload a silhouette or change the fill in Gingerbread Studio.",
          [(t,d,render({"pattern":pat})["paths"]) for t,d,pat in options])
    with ZipFile(OUT/"Gingerbread_USB_Kit.zip","w",ZIP_DEFLATED) as bundle:
        bundle.write(OUT/"Bench_Guide.txt","00_READ_FIRST.txt")
        for p in sorted((DESKTOP/"tests").glob("*.gcode")):bundle.write(p,"Gcode/"+p.name)
        for folder in ("projects","profiles","models"):
            for p in (DESKTOP/folder).iterdir():bundle.write(p,folder+"/"+p.name)
        bundle.write(DESKTOP/"Bench_Log.csv","Bench_Log.csv")
        for p in sorted(OUT.glob("*.png")):bundle.write(p,"Pictures/"+p.name)
        bundle.write(DESKTOP/"Four_Head_Layout.png","Pictures/Four_Head_Layout.png")
        for p in [WEB/"index.html",WEB/"studio.css",WEB/"studio.js",WEB/"paths.js",*(WEB/"vendor").glob("*")]:
            bundle.write(p,"Offline_Editor/"+str(p.relative_to(WEB)))
        for p in sorted(OUT.glob("*")):
            if p.suffix in (".png",".txt"):bundle.write(p,"Offline_Editor/downloads/"+p.name)
        bundle.writestr("Offline_Editor/downloads/README.txt","This extracted folder is the USB kit. Custom G-code and PNG exports work offline.")
if __name__=="__main__":main()
