import bpy
import math
import sys
from pathlib import Path
from mathutils import Vector

work=Path(sys.argv[sys.argv.index("--")+1]).resolve()
out=Path(sys.argv[sys.argv.index("--")+2]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system="METRIC"
scene.unit_settings.scale_length=.001
scene.unit_settings.length_unit="MILLIMETERS"
def color(h):
    def one(p):
        c=int(p,16)/255
        return ((c+.055)/1.055)**2.4 if c>.04045 else c/12.92
    return tuple(one(h[i:i+2]) for i in (0,2,4))+(1.,)
def mat(name,h,roughness):
    m=bpy.data.materials.new(name); m.diffuse_color=color(h);m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value=m.diffuse_color
    p.inputs["Roughness"].default_value=roughness
    return m
red=mat("Lacquer red · PLA","C72237",.38)
ivory=mat("Linen backdrop","F2EEE3",.78)
pale=mat("Studio step","D5C3A4",.76)

masters={}
for letter in "MKLVJ":
    bpy.ops.wm.stl_import(filepath=str(work/f"Initial {letter}.stl"))
    obj=bpy.context.object; obj.name="Initial "+letter;obj.data.name="Starlight · "+letter+" · 50 mm"
    obj.data.materials.append(red)
    for p in obj.data.polygons: p.use_smooth=True
    masters[letter]=obj
objects=list(masters[k] for k in "MKLV")
for k in range(2,5):
    obj=masters["L"].copy(); obj.name=f"Initial L · {k}";scene.collection.objects.link(obj)
    objects.append(obj)
objects.append(masters["J"])
for i,obj in enumerate(objects):
    rear=i>=4
    obj.location=(-94.5+63*(i%4),66 if rear else -8,49.75 if rear else .0)
    obj.rotation_euler.z=math.radians([-2,2,-1,4,-3,2,-2,2][i])
    obj["Body diameter (nominal mm)"]=50
    obj["Design source"]="Original Openwork Collection spiral, scaled 125 percent"
    obj["Printer"]="Bambu Lab H2D · PLA · 0.4 mm nozzle"
rig=bpy.data.collections.new("Studio display");scene.collection.children.link(rig)
def move(obj):
    for c in list(obj.users_collection): c.objects.unlink(obj)
    rig.objects.link(obj)
def target(obj,pt):
    obj.rotation_euler=(Vector(pt)-obj.location).to_track_quat("-Z","Y").to_euler()
bpy.ops.mesh.primitive_plane_add(size=3500,location=(0,0,-.055))
floor=bpy.context.object;floor.name="Linen ground";floor.data.materials.append(ivory);move(floor)
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,99,24.86))
step=bpy.context.object;step.name="Studio step";step.dimensions=(325,132,49.72)
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
bev=step.modifiers.new("Soft edges","BEVEL");bev.width=3;bev.segments=4
step.data.materials.append(pale);move(step)
bpy.ops.object.camera_add(location=(4,-395,173))
cam=bpy.context.object;cam.name="Collection portrait";target(cam,(0,25,56));cam.data.type="ORTHO"
cam.data.ortho_scale=282;cam.data.clip_end=3000;scene.camera=cam;move(cam)
def light(name,p,energy,size,tint):
    d=bpy.data.lights.new(name,"AREA");d.energy=energy;d.shape="DISK";d.size=size;d.color=tint
    ob=bpy.data.objects.new(name,d);rig.objects.link(ob);ob.location=p;target(ob,(0,27,38))
light("Large silk",(-140,-165,244),480000,145,(1,.94,.88))
light("Cool return",(135,-65,120),155000,105,(.84,.92,1))
light("Rim",(-45,145,233),350000,100,(1,.92,.81))
scene.world=bpy.data.worlds.new("Studio ambient");scene.world.use_nodes=True
bg=scene.world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value=(.73,.77,.83,1);bg.inputs["Strength"].default_value=.31
scene.render.engine="CYCLES";scene.cycles.samples=16;scene.cycles.use_denoising=True
scene.render.resolution_x=1600;scene.render.resolution_y=1000;scene.render.resolution_percentage=100
scene.view_settings.view_transform="AgX"
for obj in rig.objects:obj.hide_set(True)
bpy.ops.object.select_all(action="DESELECT")
for area in bpy.context.screen.areas:
    if area.type=="VIEW_3D":
        sp=area.spaces.active;sp.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
        sp.region_3d.view_distance=234;sp.region_3d.view_location=(0,25,56);sp.region_3d.view_perspective="ORTHO"
        sp.shading.type="SOLID";sp.shading.color_type="MATERIAL"
        sp.shading.show_cavity=True;sp.shading.cavity_type="WORLD";sp.shading.cavity_ridge_factor=.3
        sp.overlay.show_floor=False;sp.overlay.show_axis_x=False;sp.overlay.show_axis_y=False
bpy.context.preferences.filepaths.save_version=0
scene.render.image_settings.file_format="JPEG";scene.render.image_settings.quality=93
scene.render.filepath="//Starlight initials.jpg"
bpy.ops.wm.save_as_mainfile(filepath=str(out/"Starlight initials.blend"),compress=True)
bpy.ops.render.render(write_still=True)
