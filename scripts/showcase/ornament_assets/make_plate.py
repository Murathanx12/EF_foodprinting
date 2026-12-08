from pathlib import Path
import json
import os
import shutil
import sys
import zipfile
import subprocess
from lxml import etree as ET

work=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
exe=Path(os.environ.get("BAMBU_STUDIO_EXE","C:/Program Files/Bambu Studio/bambu-studio.exe"))
profiles=exe.parent/"resources/profiles/BBL"

def read_profile(folder,name):
    data=json.loads((profiles/folder/(name+".json")).read_text(encoding="utf-8-sig"))
    result=read_profile(folder,data["inherits"]) if data.get("inherits") else {}
    for parent in data.get("include",[]):result.update(read_profile(folder,parent))
    result.update(data)
    for key in ["inherits","include"]:result.pop(key,None)
    return result

def json_out(path,obj):
    path.write_text(json.dumps(obj,indent=2,ensure_ascii=False),encoding="utf8")

def execute(work,label,args):
    with (work/f"{label}.log").open("wb") as stream:
        subprocess.run([str(exe),"--debug","2","--outputdir",str(work),*map(str,args)],cwd=work,
                       stdout=stream,stderr=subprocess.STDOUT,check=True)
    shutil.copyfile(work/"result.json",work/f"{label}-result.json")

title="Starlight initials - H2D"
names=["Initial M","Initial K","Initial L 1","Initial L 2","Initial L 3","Initial L 4","Initial V","Initial J"]
coords=[(x,y) for y in (117,204) for x in (57,125,193,261)]
red="#C72237"
for i in range(1,5):
    link=work/f"Initial L {i}.stl"
    if not link.exists(): os.link(work/"Initial L.stl",link)
proc=read_profile("process","0.16mm Standard @BBL H2D")
proc.update(print_sequence="by layer",enable_support="0",brim_type="outer_only",brim_width="3",
            brim_object_gap="0.1",wall_loops="3",sparse_infill_density="0%",enable_prime_tower="0")
json_out(work/"process.json",proc)
json_out(work/"machine.json",read_profile("machine","Bambu Lab H2D 0.4 nozzle"))
filament=read_profile("filament","Bambu PLA Basic @BBL H2D")
filament["filament_colour"]=[red]
json_out(work/"filament.json",filament)
execute(work,"import",["--load-settings",str(work/"machine.json")+";"+str(work/"process.json"),
                        "--load-filaments",work/"filament.json","--curr-bed-type","Textured PEI Plate",
                       "--arrange","1","--filament-map-mode","Manual","--filament-map","1",
                       "--export-3mf","rough.3mf",*[work/(n+".stl") for n in names]])
with zipfile.ZipFile(work/"rough.3mf") as srczip, zipfile.ZipFile(work/"placed.3mf","w") as dest:
    model=ET.fromstring(srczip.read("3D/3dmodel.model"))
    settings=ET.fromstring(srczip.read("Metadata/model_settings.config"))
    config=json.loads(srczip.read("Metadata/project_settings.config"))
    ids={}
    for obj in settings.findall("object"):
        name=Path(obj.find("metadata[@key='name']").get("value")).stem
        ids[obj.get("id")]=names.index(name)
        obj.find("metadata[@key='extruder']").set("value","1")
    assert len(ids)==8
    for item in model.xpath("//*[local-name()='build']/*[local-name()='item']"):
        idx=ids[item.get("objectid")]
        transform=item.get("transform").split()
        transform[:9]=["1","0","0","0","1","0","0","0","1"]
        transform[9:11]=map(str,coords[idx])
        item.set("transform"," ".join(transform))
    for p in settings.findall("plate")[1:]: settings.remove(p)
    plate=settings.find("plate")
    for key,value in (("plater_name","Starlight initials"),("filament_map_mode","Manual"),("filament_maps","1")):
        m=plate.find(f"metadata[@key='{key}']")
        if m is None: m=ET.SubElement(plate,"metadata",key=key)
        m.set("value",value)
    config.update(filament_map_mode="Manual",filament_map=["1"],filament_nozzle_map=["1"],
                  extruder_nozzle_count=["1","1"],extruder_nozzle_diameter=["0.4","0.4"],
                  extruder_nozzle_slot=["0","1"],extruder_nozzle_volume_type=["Standard","Standard"],
                  extruder_nozzle_stats=["Standard#1","Standard#1"],filament_volume_map=["0"])
    assert config["filament_colour"]==[red]
    changes={"3D/3dmodel.model":ET.tostring(model,encoding="UTF-8",xml_declaration=True),
             "Metadata/model_settings.config":ET.tostring(settings,encoding="UTF-8",xml_declaration=True),
             "Metadata/project_settings.config":json.dumps(config,ensure_ascii=False).encode()}
    for info in srczip.infolist():
        if info.filename.startswith("Metadata/") and info.filename.endswith(".png"): continue
        dest.writestr(info,changes.get(info.filename,srczip.read(info.filename)))
execute(work,"project",["--arrange","0","--export-3mf",title+".3mf",work/"placed.3mf"])
project=work/(title+".3mf")
execute(work,"slice",["--arrange","0","--slice","1","--export-3mf","print.gcode.3mf",project])
stats=json.loads((work/"slice-result.json").read_text())
assert stats["return_code"]==0 and len(stats["sliced_plates"])==1
plate=stats["sliced_plates"][0]
assert len(plate["objects"])==8 and len(plate["filaments"])==1
assert not plate["warning_message"] and plate["filament_change_times"]==0
with zipfile.ZipFile(work/"print.gcode.3mf") as z:
    assert z.testzip() is None
    cfg=ET.fromstring(z.read("Metadata/slice_info.config")).find("plate")
    assert cfg.find("metadata[@key='support_used']").get("value")=="false"
    assert cfg.find("metadata[@key='outside']").get("value")=="false"
    assert len(cfg.findall("object"))==8 and not cfg.findall("warning")
    assert all(o.get("skipped")=="false" for o in cfg.findall("object"))
    assert all(not f.get("used_for_support")=="true" for f in cfg.findall("filament"))
    assert "Metadata/plate_1.gcode" in z.namelist() and "Metadata/plate_2.gcode" not in z.namelist()
with zipfile.ZipFile(project) as z:
    assert z.testzip() is None
    cfg=json.loads(z.read("Metadata/project_settings.config"))
    assert cfg["printer_model"]=="Bambu Lab H2D" and cfg["filament_colour"]==[red]
    model=ET.fromstring(z.read("Metadata/model_settings.config"))
    assert len(model.findall("./plate/model_instance"))==8
    assert len(model.findall("./object"))==8
    for s in model.findall(".//mesh_stat"):
        assert all(int(s.get(key))==0 for key in ("edges_fixed","degenerate_facets","facets_removed","facets_reversed","backwards_edges"))
shutil.copyfile(project,out/project.name)
for obj in plate["objects"]: print(obj["name"],obj["bbox"])
print("seconds",plate["total_predication"],"grams",plate["filaments"][0]["total_used_g"],"warnings",plate["warning_message"])
