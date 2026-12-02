"""Local PrusaSlicer workflow for Elevate Foods' open gingerbread trials."""
import base64
import io
import math
import os
import re
import shutil
import struct
import subprocess
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

from PIL import Image, ImageOps
from shapely import constrained_delaunay_triangles
from shapely.affinity import scale, translate
from shapely.geometry import Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
PROFILE = ROOT / "profiles" / "Elevate_Food_3mm.ini"
CENTER = (280, 120)
HOP = 1.0
PATTERNS = {
    "outline": ("alignedrectilinear", "Outline"),
    "ribbon": ("alignedrectilinear", "Candy stripes"),
    "honey": ("honeycomb", "Honeycomb"),
    "waves": ("gyroid", "Winter waves"),
    "knit": ("stars", "Sweater stars"),
}
EXAMPLES = [
    ("02_outline", "outline", 0, 1, 2.5, 45),
    ("03_candy_stripes", "ribbon", 26, 1, 2.5, 45),
    ("04_honeycomb", "honey", 26, 1, 2.5, 45),
    ("05_winter_waves", "waves", 26, 1, 2.5, 45),
    ("06_stripes_two_layers", "ribbon", 26, 2, 2.5, 45),
    ("07_stripes_lower_height", "ribbon", 26, 1, 1.8, 45),
    ("08_sweater_stars", "knit", 48, 1, 2.5, 45),
    ("09_seed_1212", "waves", 23, 1, 2.5, 120),
]


def gingerbread():
    # Draw the right half from the crown to the inside of the legs, then reflect.
    curves = [
        ((8,42),(14,36),(14,28)), ((14,22),(11,18),(7.4,16)),
        ((8.8,14.5),(13.4,15.5),(17.5,17.5)), ((21.7,19.4),(25,22),(28.7,21.2)),
        ((34,20.5),(36.2,14.9),(32.7,10.9)), ((30,7.7),(22.6,2.2),(16.6,-0.4)),
        ((13,-2),(12.8,-4.1),(13.4,-7.4)), ((14.5,-13),(18.8,-22.5),(21.3,-29.7)),
        ((23.4,-35.5),(20.1,-40),(15.8,-40.7)), ((11.2,-42),(8.4,-39.2),(6.3,-34.5)),
        ((4.3,-30.4),(2.6,-25.5),(0,-25.5)),
    ]
    pts = [(0,42)]
    for a,b,c in curves:
        p = pts[-1]
        for i in range(1,11):
            t = i/10
            u = 1-t
            pts.append(tuple(u**3*p[j]+3*u*u*t*a[j]+3*u*t*t*b[j]+t**3*c[j] for j in (0,1)))
    return orient(Polygon(pts + [(-x,y) for x,y in pts[-2:0:-1]]),sign=1)


def trace_image(encoded, threshold):
    raw = base64.b64decode(encoded, validate=True)
    if len(raw) > 5_000_000:
        raise ValueError("Choose an image smaller than 5 MB.")
    photo = Image.open(io.BytesIO(raw))
    if photo.width*photo.height > 16_000_000:
        raise ValueError("Resize the image to under 16 megapixels.")
    photo = ImageOps.exif_transpose(photo).convert("RGBA")
    white = Image.new("RGBA", photo.size, "white")
    white.alpha_composite(photo)
    white.thumbnail((200,200),Image.Resampling.LANCZOS)
    mask = white.convert("L")
    strokes = []
    for y in range(mask.height):
        start = None
        for x in range(mask.width+1):
            dark = x < mask.width and mask.getpixel((x,y)) < threshold
            if dark and start is None:
                start = x
            if not dark and start is not None:
                strokes.append(box(start,-y-1,x,-y))
                start = None
    if not strokes:
        raise ValueError("No silhouette found. Use a dark shape on a light background.")
    ink = unary_union(strokes)
    parts = sorted(getattr(ink,"geoms",[ink]),key=lambda p:p.area,reverse=True)
    biggest = Polygon(parts[0].exterior)
    if len(parts)>1 and any(p.area > biggest.area*.03 and not biggest.covers(p.representative_point()) for p in parts[1:]):
        raise ValueError("The picture contains separate shapes. Crop it to one gingerbread figure.")
    if biggest.area < 40 or biggest.area > mask.width*mask.height*.97:
        raise ValueError("Use one distinct dark silhouette with a light margin.")
    # Smooth pixel stair-steps before meshing. The upload represents the outer silhouette.
    shape = biggest.buffer(1.0).buffer(-1.0).simplify(.7,preserve_topology=True)
    return orient(Polygon(shape.exterior),sign=1)


def size_shape(poly, height):
    x0,y0,x1,y1=poly.bounds
    ratio = height/(y1-y0)
    shape = scale(translate(poly,-(x0+x1)/2,-(y0+y1)/2),ratio,ratio,origin=(0,0))
    if shape.bounds[2]-shape.bounds[0] > 74:
        raise ValueError("At this height the figure is wider than 74 mm. Reduce height to fit the 80 mm nozzle pitch.")
    if shape.buffer(-1.65).is_empty:
        raise ValueError("The image is too narrow for the trial bead width.")
    return orient(shape,sign=1)


def write_stl(path, poly, height):
    faces=[]
    for triangle in constrained_delaunay_triangles(poly).geoms:
        coords=list(orient(triangle,sign=1).exterior.coords)[:3]
        faces.append([(x,y,height) for x,y in coords])
        faces.append([(x,y,0) for x,y in reversed(coords)])
    edge=list(poly.exterior.coords)
    for (x,y),(u,v) in zip(edge,edge[1:]):
        a,b,c,d=(x,y,0),(u,v,0),(u,v,height),(x,y,height)
        faces.extend([(a,b,c),(a,c,d)])
    with path.open('wb') as out:
        out.write(b'Elevate Foods | gingerbread'.ljust(80,b'\0')+struct.pack('<I',len(faces)))
        for face in faces:
            out.write(struct.pack('<12fH',0,0,0,*[n for p in face for n in p],0))


def prusa_exe():
    filename="prusa-slicer-console.exe" if os.name=="nt" else "prusa-slicer"
    candidates=[os.environ.get("PRUSA_SLICER"),shutil.which(filename)]
    for folder in [ROOT/"tools",ROOT.parent/"tools",ROOT.parent.parent/"tools",Path(os.getenv("ProgramFiles","/opt"))/"Prusa3D"]:
        if folder.is_dir():
            candidates.extend(folder.rglob(filename))
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return str(Path(candidate).resolve())
    raise RuntimeError("Install PrusaSlicer 2.9.4 with Setup_Prusa.ps1 or set PRUSA_SLICER to its CLI executable.")


def native_slice(folder, shape, pattern, density, layers, first_height, angle, project=False):
    total=first_height+(layers-1)*2.3
    mesh=folder/"Gingerbread.stl"
    write_stl(mesh,shape,total)
    options=dict(line.split(" = ",1) for line in PROFILE.read_text(encoding="utf8").splitlines() if " = " in line and not line.startswith("#"))
    options.update(fill_pattern=PATTERNS[pattern][0], fill_density=f"{0 if pattern=='outline' else density}%",
                   fill_angle=str(angle),first_layer_height=str(first_height))
    ini=folder/"settings.ini"
    ini.write_text("".join(f"{k} = {v}\n" for k,v in options.items()),encoding="utf8")
    args=[prusa_exe(),"--datadir",str(folder/"prusa_data"),"--load",str(ini),"--center",f"{CENTER[0]},{CENTER[1]}"]
    for flag,output in ([("--export-3mf","Gingerbread.3mf")] if project else [])+[("--export-gcode","raw.gcode")]:
        result=subprocess.run(args+[flag,"--output",str(folder/output),str(mesh)],cwd=folder,
                              capture_output=True,text=True,errors="replace",timeout=60)
        if result.returncode or not (folder/output).is_file():
            raise RuntimeError("PrusaSlicer could not slice this design. "+(result.stderr or result.stdout)[-1200:])
    if project:
        # The CLI's geometry export omits the print config. Add the same entry
        # used in the supplied Prusa project so GUI users get the trial profile.
        with ZipFile(folder/"Gingerbread.3mf","a",ZIP_DEFLATED) as bundle:
            if "Metadata/Slic3r_PE.config" not in bundle.namelist():
                config="; generated by PrusaSlicer 2.9.4\n\n"+"".join("; "+line+"\n" for line in ini.read_text(encoding="utf8").splitlines())
                bundle.writestr("Metadata/Slic3r_PE.config",config)
    return (folder/"raw.gcode").read_text(encoding="utf-8-sig")


def deposition_paths(raw):
    """Read this profile's absolute XYZE dialect, retaining Prusa's feed and flow."""
    x=y=z=None
    e=0.0
    feed=None
    kind="perimeter"
    active=None
    paths=[]
    modes=set()
    for line in raw.splitlines():
        if line.startswith(";TYPE:"):
            kind=line[6:].strip()
        code=line.partition(";")[0].strip()
        if not code:
            continue
        cmd,*words=code.split()
        if cmd in {"G21","G90","M82"}:
            modes.add(cmd)
            continue
        if cmd=="M107" or (cmd=="T0" and not paths):
            continue
        try:
            vals={w[0]:float(w[1:]) for w in words}
        except ValueError:
            raise ValueError("Unexpected G-code argument: "+code)
        if cmd=="G92" and set(vals)=={"E"}:
            e=vals["E"]
            continue
        if cmd not in ("G0","G1") or set(vals)-set("XYZEF") or not all(map(math.isfinite,vals.values())):
            raise ValueError("Unsupported command in the source toolpath: "+code)
        next_x,next_y,next_z=vals.get("X",x),vals.get("Y",y),vals.get("Z",z)
        next_e=vals.get("E",e)
        flow=next_e-e
        feed=vals.get("F",feed)
        moving=(next_x,next_y)!=(x,y)
        if abs(flow)>1e-8:
            if flow<0 or not moving or next_z!=z or None in (x,y,z,feed) or modes!={"G21","G90","M82"}:
                raise ValueError("This tool requires absolute, unretracted single-head paths from the supplied profile.")
            if active is None or active["kind"]!=kind:
                active={"z":z,"kind":kind,"start":[x,y],"segments":[]}
                paths.append(active)
            active["segments"].append([next_x,next_y,flow,feed])
        elif moving or next_z!=z:
            active=None
        x,y,z,e=next_x,next_y,next_z,next_e
    if not paths:
        raise ValueError("PrusaSlicer found no printable paths.")
    return paths


def finished_gcode(paths, title, dry=False):
    lines=["; Elevate Foods | "+title,
           "; Experimental. Operator homes, establishes tray Z0, selects T0 and confirms clear travel before start.",
           "; Dry runs require dispensing disabled. Food runs assume the controller interprets E as in the reference.",
           "; Profile-derived file; verify whether the machine requires a vendor conversion.",
           "; 1.0 mm lift between paths; no automatic homing, heating, parking, retraction or duplication.",
           "G21","G90"]
    if not dry:
        lines.extend(["M82","G92 E0"])
    cumulative=0.0
    highest=0.0
    for k,p in enumerate(paths,1):
        z=p["z"]+(2.5 if dry else 0)
        if z < highest-.001 or not 0<z<25:
            raise ValueError("Unexpected layer order or height.")
        highest=max(highest,z)
        x,y=p["start"]
        def check_xy(x,y):
            if not (240<=x<=320 and 60<=y<=180):
                raise ValueError("Toolpath leaves the trial window around X280 Y120.")
        check_xy(x,y)
        lines.extend([f"; PATH {k} | {p['kind']} | Z {z:.3f}",f"G1 Z{highest+HOP:.3f} F180",
                      f"G1 X{x:.3f} Y{y:.3f} F2100", f"G1 Z{z:.3f} F180"])
        last_feed=None
        for x,y,flow,feed in p["segments"]:
            check_xy(x,y)
            if not(0<feed<=1080.001 and flow>0):
                raise ValueError("Unexpected feed or extrusion.")
            cumulative+=flow
            cmd=f"G1 X{x:.3f} Y{y:.3f}"
            if not dry:
                cmd+=f" E{cumulative:.5f}"
            if feed!=last_feed:
                cmd+=f" F{feed:.0f}"
                last_feed=feed
            lines.append(cmd)
    lines.extend([f"G1 Z{highest+HOP:.3f} F180","; End at clearance. Operator stops dispensing and parks.", ""])
    return "\n".join(lines)


def previews(paths):
    levels=sorted({p["z"] for p in paths})
    return [{"z":z,"paths":[{"role":"wall" if "perimeter" in p["kind"].lower() else "fill",
             "points":[p["start"]]+[v[:2] for v in p["segments"]]} for p in paths if p["z"]==z]} for z in levels]
