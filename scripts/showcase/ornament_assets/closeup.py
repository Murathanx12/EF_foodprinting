import bpy,sys,math
from pathlib import Path
from mathutils import Vector
w=Path(sys.argv[sys.argv.index("--")+1]).resolve()
out=Path(sys.argv[sys.argv.index("--")+2]).resolve()
bpy.ops.wm.open_mainfile(filepath=str(out/"Starlight initials.blend"))
scene=bpy.context.scene
tail=sys.argv[sys.argv.index("--")+3:]
letter=tail[0] if tail else "M"
angle=float(tail[1]) if len(tail)>1 else 0.
for o in list(bpy.data.objects):
    if o.name.startswith("Initial") or o.name=="Studio step": bpy.data.objects.remove(o,do_unlink=True)
bpy.ops.wm.stl_import(filepath=str(w/f"Initial {letter}.stl"))
ob=bpy.context.object
ob.rotation_euler.z=math.radians(angle)
ob.data.materials.append(bpy.data.materials.get("Lacquer red · PLA"))
for p in ob.data.polygons:p.use_smooth=True
cam=scene.camera;cam.location=(12,-205,38);cam.rotation_euler=(Vector((0,0,28))-cam.location).to_track_quat("-Z","Y").to_euler();cam.data.ortho_scale=68
scene.render.resolution_x=900;scene.render.resolution_y=900;scene.cycles.samples=16;scene.render.filepath=str(w/f"open-{letter}-{int(angle)}.jpg")
bpy.ops.render.render(write_still=True)
