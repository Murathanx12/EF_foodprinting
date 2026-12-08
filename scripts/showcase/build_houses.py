"""Build the six-panel cream-assembled display and five-kit family trays.

Python dependencies: numpy, shapely (2.x), trimesh, manifold3d (3.x).
The PrusaSlicer 2.9.4 CLI and the operator's compact 3MF supply the machine dialect.
"""

import argparse
from collections import defaultdict
from dataclasses import dataclass
import json
import math
import re
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree as ET

import manifold3d as mf
import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box
import trimesh


ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "public/downloads/showcase-houses"
BASE = 4.8
TOP = 7.1
NAMES = ["正面", "背面", "左牆", "右牆", "左邊屋頂", "右邊屋頂"]
IDS = ["Front", "Back", "Left wall", "Right wall", "Left roof", "Right roof"]


@dataclass(frozen=True)
class House:
    width: float
    depth: float
    wall: float
    rise: float
    lip: float
    count: int


SIZES = {"display": House(120, 108, 57, 35, 5, 1), "family": House(42, 40, 26, 13, 2.5, 5)}


def rounded_rect(x1, y1, x2, y2, radius=1.5):
    return box(x1 + radius, y1 + radius, x2 - radius, y2 - radius).buffer(radius, quad_segs=4)


def arch(cx, radius, spring):
    return shapely.union_all([box(cx-radius, -8, cx+radius, spring),
                              Point(cx, spring).buffer(radius, quad_segs=10)])


def stroke(coords, width):
    return LineString(coords).buffer(width/2, cap_style="round", join_style="round", quad_segs=4)


def panels(house):
    w, d, wall, rise, lip = house.width, house.depth, house.wall, house.rise, house.lip
    large = house.count == 1
    slope = math.hypot(w/2, rise)
    result = []
    for i in range(6):
        rect_w, rect_h = (w, wall + rise) if i < 2 else (d - 2*BASE, wall) if i < 4 else (d + 2*lip, slope+lip)
        left, right = 0, rect_w
        outline = (Polygon([(left, 0), (right, 0), (right, wall), (w/2, wall+rise), (left, wall)])
                   if i < 2 else box(0, 0, rect_w, rect_h))
        # A clean ridge apex seats the roofs. Round the free-standing rectangular corners.
        if i >= 2:
            outline = rounded_rect(0, 0, rect_w, rect_h, 1.5 if large else 1)
        face = outline
        trim_width = 4.9 if large else 4.1
        decorations = []
        protected = []
        if i < 4:
            cx = rect_w/2
            openings = []
            if i == 0:
                openings.append(arch(cx, 15 if large else 5.8, 24 if large else 10.2))
                if large:
                    openings.append(Point(cx, 63).buffer(7, quad_segs=10))
            elif i == 1:
                openings.append(Point(cx, wall*.76).buffer(13 if large else 5.4, quad_segs=10))
            else:
                ry = 11 if large else 4.8
                rx = 13.5 if large else 5.3
                for center in ([rect_w*.28, rect_w*.72] if large else [cx]):
                    openings.append(rounded_rect(center-rx, wall*.52-ry, center+rx, wall*.52+ry, 2))
            for opening in openings:
                face = face.difference(opening)
                rim = opening.buffer(trim_width, quad_segs=4).difference(opening)
                decorations.append(rim.intersection(outline.buffer(-2)))
                protected.append(opening.buffer(trim_width+4, quad_segs=4))

            # Offset courses wrap around the architectural openings. Keep only long enough strokes.
            brick_zone = outline.buffer(-5 if large else -3)
            if protected:
                brick_zone = brick_zone.difference(shapely.union_all(protected))
            rows = [11, 27, 43] if large else [7]
            brick_lines = []
            for row, y in enumerate(rows):
                brick_lines.append(LineString([(2, y), (rect_w-2, y)]))
                if large:
                    for x in np.arange(16 if row % 2 == 0 else 29, rect_w-8, 27):
                        brick_lines.append(LineString([(x, y), (x, y+10)]))
            for line in brick_lines:
                clipped = brick_zone.intersection(line)
                for segment in shapely.get_parts(clipped):
                    if segment.geom_type == "LineString" and segment.length >= (7 if large else 5):
                        decorations.append(stroke(segment.coords, trim_width))
            if large and i < 2:
                decorations.append(stroke([(12, wall+1), (cx, wall+rise-7), (rect_w-12, wall+1)], trim_width))
        else:
            # Continuous scalloped tile courses reduce tiny restart marks in dough.
            rows = [0.19, .42, .65, .87] if large else [.28, .70]
            count = 6 if large else 3
            inset = 6 if large else 4
            for frac in rows:
                xs = np.linspace(inset, rect_w-inset, count*10+1)
                coords = [(float(x), frac*rect_h - (4.8 if large else 2.7)*
                           math.sin(math.pi*count*(x-inset)/(rect_w-2*inset))**2) for x in xs]
                decorations.append(stroke(coords, trim_width))
        relief = shapely.union_all(decorations).intersection(face)
        assert face.is_valid and relief.is_valid and relief.area > 25
        result.append((face, relief, rect_w, rect_h))
    return result


def contours(region):
    result = []
    for polygon in shapely.get_parts(region):
        if polygon.geom_type != "Polygon":
            continue
        for ring in [polygon.exterior, *polygon.interiors]:
            result.append([[round(x, 5), round(y, 5)] for x, y in list(ring.coords)[:-1]])
    return result


def panel_mesh(face, relief):
    structure = mf.CrossSection(contours(face), mf.FillRule.EvenOdd).extrude(BASE)
    texture = mf.CrossSection(contours(relief), mf.FillRule.EvenOdd).extrude(TOP-BASE).translate((0,0,BASE))
    solid = structure + texture
    mesh = solid.to_mesh64()
    result = trimesh.Trimesh(mesh.vert_properties[:, :3], mesh.tri_verts, process=False)
    assert result.is_watertight and result.is_winding_consistent and result.volume > 0
    assert result.body_count == 1, "All relief has to join the base"
    return result


def assemble(house, meshes):
    w, d, wall, rise, lip = house.width, house.depth, house.wall, house.rise, house.lip
    hyp = math.hypot(w/2, rise)
    co, si = w/(2*hyp), rise/hyp
    frames = [
        ((1,0,0),(0,0,1),(0,-1,0),(-w/2,BASE,0)),
        ((-1,0,0),(0,0,1),(0,1,0),(w/2,d-BASE,0)),
        ((0,-1,0),(0,0,1),(-1,0,0),(-w/2+BASE,d-BASE,0)),
        ((0,1,0),(0,0,1),(1,0,0),(w/2-BASE,BASE,0)),
        ((0,-1,0),(co,0,si),(-si,0,co),(-w/2-lip*co,d+lip,wall-lip*si)),
        ((0,1,0),(-co,0,si),(si,0,co),(w/2+lip*co,-lip,wall-lip*si)),
    ]
    scene = trimesh.Scene()
    # GLB uses Y up and metres. Center the assembled house on the table.
    gltf = np.array([[.001,0,0,0],[0,0,.001,0],[0,-.001,0,.0005*d],[0,0,0,1]])
    for i, (m, axes) in enumerate(zip(meshes, frames)):
        frame = np.eye(4)
        frame[:3,:] = np.array(axes).T
        part = m.copy()
        part.apply_transform(gltf @ frame)
        part.visual.face_colors = [187,119,68,255]
        scene.add_geometry(part, node_name=IDS[i],geom_name=IDS[i])
    return scene


def layout(house, parts):
    gap = 7
    if house.count == 1:
        widths = [parts[i][2] for i in [0,2,4]]
        start = (80+450-sum(widths)-2*gap)/2
        rows = []
        for i in [0,2,4]:
            w, h = parts[i][2:]
            y = (200-2*h-gap)/2
            rows.extend([(i,0,start,y), (i+1,0,start,y+h+gap)])
            start += w+gap
    else:
        pairs = sorted([(i,kit) for kit in range(house.count) for i in range(6)],
                       key=lambda pair: -parts[pair[0]][3])
        rows = []
        x, y, shelf = 0, 0, 0
        for i, kit in pairs:
            w, h = parts[i][2:]
            if x+w > 353:
                x, y, shelf = 0, y + shelf + gap, 0
            rows.append((i,kit,x,y))
            x += w+gap
            shelf = max(h, shelf)
        min_x = min(r[2] for r in rows)
        max_x = max(r[2]+parts[r[0]][2] for r in rows)
        max_y = max(r[3]+parts[r[0]][3] for r in rows)
        rows = [(i,k,x+(530-min_x-max_x)/2,y+(200-max_y)/2) for i,k,x,y in rows]
    assert len(rows) == 6*house.count
    polygons = [shapely.affinity.translate(parts[i][0],xoff=x,yoff=y) for i,k,x,y in rows]
    for j, poly in enumerate(polygons):
        assert box(83,3,447,197).covers(poly), poly.bounds
        assert all(poly.distance(other)>=gap-.01 for other in polygons[:j])
    return rows


def plate_json(parts,meshes,rows):
    designs = []
    for i, ((face,relief,w,h),mesh) in enumerate(zip(parts,meshes)):
        layers = [{"z_from":a,"z_to":b,"sample_z":(a+b)/2,"loops":contours(section)}
                  for a,b,section in [(0,2.5,face),(2.5,BASE,face),(BASE,TOP,relief)]]
        designs.append(dict(format="elevate-flat-cad-part-v1", name=NAMES[i],source="ElevateFoods 奶油拼砌薑餅屋",
                            thickness=TOP,loops=contours(face),constant_section=False,print_layers=layers,
                            mesh=dict(vertices=mesh.vertices.round(5).tolist(),faces=mesh.faces.tolist())))
    records = []
    for i,k,x,y in rows:
        records.append(dict(design=i,settings=dict(id="cad",height=None,base=3,icing=0,
                            tools=dict(dough=1,white=1,red=1,green=1)),name=f"{k+1} · {NAMES[i]}",
                            center=[x+parts[i][2]/2,y+parts[i][3]/2],angle=0))
    return dict(format="elevate-food-plate-v2",designs=designs,objects=records)


def slicer_project(target, template, meshes, rows):
    with ZipFile(template) as ref, ZipFile(target,"w",ZIP_DEFLATED,compresslevel=7) as z:
        for name in ["[Content_Types].xml","_rels/.rels"]:
            z.writestr(name, ref.read(name))
        profile = ref.read("Metadata/Slic3r_PE.config").decode("utf8")
        assert "G1 Z6 F180 ; clear the finished panels" in profile
        profile = profile.replace("G1 Z6 F180 ; clear the finished panels","G1 Z9 F180 ; clear the finished panels")
        z.writestr("Metadata/Slic3r_PE.config",profile)
        root = ET.Element("model",unit="millimeter",xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02",
                          attrib={"xmlns:slic3rpe":"http://schemas.slic3r.org/3mf/2017/06"})
        ET.SubElement(root,"metadata",name="slic3rpe:Version3mf").text="1"
        resources = ET.SubElement(root,"resources")
        build = ET.SubElement(root,"build")
        config = ET.Element("config")
        for n,(i,kit,x,y) in enumerate(rows,1):
            mesh = meshes[i]
            label = f"Kit {kit+1} - {IDS[i]}"
            model = ET.SubElement(ET.SubElement(resources,"object",id=str(n),type="model",name=label),"mesh")
            verts = ET.SubElement(model,"vertices")
            tris = ET.SubElement(model,"triangles")
            for a,b,c in mesh.vertices:
                ET.SubElement(verts,"vertex",x=f"{a+x:.5f}",y=f"{b+y:.5f}",z=f"{c:.5f}")
            for a,b,c in mesh.faces:
                ET.SubElement(tris,"triangle",v1=str(a),v2=str(b),v3=str(c))
            ET.SubElement(build,"item",objectid=str(n),printable="1")
            obj=ET.SubElement(config,"object",id=str(n),instances_count="1")
            for key,value in [("name",label),("extruder","2"),("layer_height","2.3")]:
                ET.SubElement(obj,"metadata",type="object",key=key,value=value)
            vol=ET.SubElement(obj,"volume",firstid="0",lastid=str(len(mesh.faces)-1))
            for key,value in [("name",label),("volume_type","ModelPart"),("extruder","2")]:
                ET.SubElement(vol,"metadata",type="volume",key=key,value=value)
        for path,element in [("3D/3dmodel.model",root),("Metadata/Slic3r_PE_model.config",config)]:
            z.writestr(path,ET.tostring(element,encoding="utf-8",xml_declaration=True))


def check_paths(gcode, parts, rows):
    from shapely.affinity import translate
    groups=defaultdict(list)
    printed_by={f"Kit {kit+1} - {IDS[i]}": (i,x,y) for i,kit,x,y in rows}
    x=y=None
    z=e=0
    active=None
    executable=[]
    width=3.38
    for original in gcode.read_text(encoding="utf8").splitlines():
        if original.startswith("; printing object "):
            active=original.split("object ",1)[1].split(" id:",1)[0]
        if original.startswith("; stop printing object"):
            active=None
        if original.startswith(";WIDTH:"):
            width=float(original.split(":")[1])
        code=original.split(";")[0].strip()
        if not code:
            continue
        executable.append(code)
        cmd=code.split()[0]
        assert cmd not in {"M109","M190","M104","M140","G4","M0","M1","M25","M600","M601"},code
        if cmd=="G92":
            e=float(code.split("E")[1])
        if cmd not in {"G1","G0"}:
            continue
        args={word[0]:float(word[1:]) for word in code.split()[1:]}
        nx,ny,nz,ne=[args.get(k,old) for k,old in zip("XYZE",(x,y,z,e))]
        if "X" in args or "Y" in args:
            assert nx is not None and ny is not None and 0 <= nx <= 450 and 0 <= ny <= 200,code
            if ne > e and (x,y)!=(nx,ny):
                assert active in printed_by and nz in {2.5,4.8,7.1}
                groups[(active,nz)].append(([(x+80,y),(nx+80,ny)],width))
        x,y,z,e=nx,ny,nz,ne
    assert executable[:8]==["G28","G1 Z5 F5000","G21","G90","M82","G92 E0","T1","G92 E0"]
    assert [s for s in executable if re.fullmatch(r"T\d+",s)]==["T1"]
    assert executable[-3:]==["G1 Z9 F180","G28 X0","M84"]
    assert len(groups)==3*len(rows)
    coverage=[]
    regions=[]
    for (name,z),segments in groups.items():
        i,px,py=printed_by[name]
        target=translate(parts[i][1 if z==TOP else 0],px,py)
        # Inspect actual G-code after applying the native T1 carriage offset.
        region=shapely.union_all([LineString(points).buffer(w/2,quad_segs=3) for points,w in segments])
        assert box(0,0,450,200).covers(region), (name,region.bounds)
        ratio=region.intersection(target).area/target.area
        assert ratio>(.83 if z==TOP else .90),(name,z,ratio)
        if z!=TOP:
            assert len(list(shapely.get_parts(region)))==1,(name,z,"base is disconnected")
        coverage.append(ratio)
        regions.append(region)
    print(f"{gcode.name}: {len(groups)} panel-layers, min area coverage {min(coverage):.1%}, physical XY bounds {shapely.total_bounds(regions)}")


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--slicer", required=True)
    parser.add_argument("--template", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=WEB)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    with TemporaryDirectory(prefix="elevate-showcase-house-") as scratch:
        for name,house in SIZES.items():
            parts=panels(house)
            meshes=[panel_mesh(f,r) for f,r,w,h in parts]
            rows=layout(house,parts)
            plate=plate_json(parts,meshes,rows)
            (args.output/f"{name}.plate.json").write_text(json.dumps(plate,ensure_ascii=False,separators=(",",":")),encoding="utf8")
            scene=assemble(house,meshes)
            scene.export(args.output/f"{name}.glb")
            prj=args.output/f"{name}.3mf"
            slicer_project(prj,args.template,meshes,rows)
            gcode=args.output/f"{name}-T1.gcode"
            subprocess.run([args.slicer,"--datadir",scratch,"--dont-arrange","--export-gcode",
                            "--output",str(gcode),str(prj)],check=True)
            check_paths(gcode,parts,rows)
            print(name,"assembled extent (mm)",np.round(scene.extents*1000,2),"objects",len(rows))


if __name__ == "__main__":
    main()
