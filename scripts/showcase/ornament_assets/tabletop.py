import bpy
from mathutils import Vector
import math
import sys
from pathlib import Path

w=Path(sys.argv[sys.argv.index("--")+1]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
def c(h):
    def f(v):
        t=int(v,16)/255
        return ((t+.055)/1.055)**2.4 if t>.04045 else t/12.92
    return tuple(f(h[i:i+2]) for i in (0,2,4))+(1.,)
def material(name,h,rough=.66):
    m=bpy.data.materials.new(name);m.diffuse_color=c(h);m.use_nodes=True
    sh=m.node_tree.nodes["Principled BSDF"]
    sh.inputs["Base Color"].default_value=c(h);sh.inputs["Roughness"].default_value=rough
    return m
def grain_mat(name,h1,h2,scale,distance,vect=None):
    mat=material(name,h1)
    nd=mat.node_tree.nodes;li=mat.node_tree.links
    co=nd.new("ShaderNodeTexCoord");noise=nd.new("ShaderNodeTexNoise")
    if vect:
        v=nd.new("ShaderNodeVectorMath");v.operation="MULTIPLY";v.inputs[1].default_value=vect
        li.new(co.outputs["Object"],v.inputs[0]);li.new(v.outputs["Vector"],noise.inputs["Vector"])
    else: li.new(co.outputs["Object"],noise.inputs["Vector"])
    noise.inputs["Scale"].default_value=scale
    noise.inputs["Detail"].default_value=3
    ra=nd.new("ShaderNodeValToRGB");ra.color_ramp.elements[0].position=.18;ra.color_ramp.elements[0].color=c(h1)
    ra.color_ramp.elements[1].position=.84;ra.color_ramp.elements[1].color=c(h2)
    li.new(noise.outputs["Fac"],ra.inputs[0]);li.new(ra.outputs["Color"],nd["Principled BSDF"].inputs["Base Color"])
    bump=nd.new("ShaderNodeBump");bump.inputs["Strength"].default_value=.19;bump.inputs["Distance"].default_value=distance
    li.new(noise.outputs["Fac"],bump.inputs["Height"]);li.new(bump.outputs["Normal"],nd["Principled BSDF"].inputs["Normal"])
    return mat
dough=grain_mat("Baked gingerbread","93502D","C78046",1.6,.27)
icing=material("White icing","FFFAEB",.49)
wood=grain_mat("Maple workbench","D7B58D","E9D1AD",.09,.20,(.12,1.7,1.))
paper=material("Parchment","F6EAD3")
slate=material("Sage felt","506F62",.93)
red=material("Red PLA","C72237",.38)
brass=material("Satin brass","B08D53",.39)
brass.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value=.5
carbon=material("Ruler print","342F28",.60)
def box(name,loc,dim,mat,rounding=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    o=bpy.context.object;o.name=name;o.dimensions=dim;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if rounding:
        mod=o.modifiers.new("Edge radius","BEVEL");mod.width=rounding;mod.segments=3
        o.modifiers.new("Weighted normals","WEIGHTED_NORMAL")
    o.data.materials.append(mat);return o
def mesh(name,mat):
    bpy.ops.wm.stl_import(filepath=str(w/(name+".stl")))
    o=bpy.context.object;o.data.materials.append(mat);return o
box("Table",(0,0,-12),(2600,2000,24),wood,2)
def underlay(name,x,y,W,D,z,mat,angle):
    o=box(name,(x,y,z/2),(W,D,z),mat,z*.4)
    o.rotation_euler.z=math.radians(angle)
    return o
underlay("House board",-157,52,186,166,5,paper,-5)
underlay("Ornament mat",175,89,245,138,2.5,slate,0)
def place(o,x,y,z,angle):
    o.location=(x,y,z);o.rotation_euler.z=math.radians(angle)
def rounded(o,width):
    b=o.modifiers.new("Oven softened edges","BEVEL");b.width=width;b.segments=3
    b=o.modifiers.new("Normals","WEIGHTED_NORMAL")
def copy(o):
    result=o.copy();result.data=o.data;s.collection.objects.link(result);return result
hero=mesh("display-house",dough);rounded(hero,.55);place(hero,-181,58,5,-15)
mini=mesh("family-house",dough);rounded(mini,.43)
for i,(x,y,angle) in enumerate([(-82,136,-12),(-21,136,8),(39,136,-8),(-45,53,9),(16,55,-19)]):
    o=mini if i==0 else copy(mini);place(o,x,y,0,angle)
# Four front initials are readable at a glance. The remaining four sit on a narrow riser.
underlay("Rear rail",175,118,236,55,30,slate,0)
models={}
for i,letter in enumerate("MKLVLLLJ"):
    o=copy(models[letter]) if letter in models else mesh("Initial "+letter,red)
    models[letter]=o
    for p in o.data.polygons:p.use_smooth=True
    rear=i>=4
    place(o,99+54*(i%4),116 if rear else 54,30.05 if rear else 2.55,[2,4,1,4,0,5,1,4][i])
for i,id in enumerate(["full","honey","stripes","waves"]):
    x,y,angle=[(-193,-102,-10),(-87,-99,4),(15,-95,-8),(117,-91,6)][i]
    o=mesh("cookie-"+id,dough);rounded(o,.65)
    def center(obj):
        ang=math.radians(angle);cx,cy=41.42034,50.
        place(obj,x-cx*math.cos(ang)+cy*math.sin(ang),y-cx*math.sin(ang)-cy*math.cos(ang),0,angle)
    center(o)
    if id=="full":
        o=mesh("cookie-icing",icing);rounded(o,1.05);center(o)
# A real 15 cm scale with millimetre ticks and centimetre numerals, laid beside the cookies.
ruler=bpy.data.objects.new("150 mm workshop ruler",None);s.collection.objects.link(ruler)
place(ruler,233,-74,0,-38)
o=box("Brass scale",(0,0,1.1),(162,20,2.2),brass,1);o.parent=ruler
for i in range(151):
    h=7.0 if i%10==0 else 4.6 if i%5==0 else 2.4
    mark=box("Tick",(-75+i,9.2-h/2,2.23),(.22 if i%5 else .40,h,.06),carbon)
    mark.parent=ruler
    if i%10==0:
        bpy.ops.object.text_add(location=(-75+i,-5.,2.26))
        t=bpy.context.object;t.data.body=str(i//10);t.data.size=4.4;t.data.align_x="CENTER";t.data.materials.append(carbon);t.parent=ruler
def target(o,at): o.rotation_euler=(Vector(at)-o.location).to_track_quat("-Z","Y").to_euler()
bpy.ops.object.camera_add(location=(28,-520,440));cam=bpy.context.object
target(cam,(10,16,23));cam.data.type="ORTHO";cam.data.ortho_scale=599;cam.data.clip_end=3000;s.camera=cam
def lamp(name,p,at,power,size,col):
    l=bpy.data.lights.new(name,"AREA");l.energy=power;l.shape="DISK";l.size=size;l.color=col
    o=bpy.data.objects.new(name,l);s.collection.objects.link(o);o.location=p;target(o,at)
lamp("Window",(-310,-225,470),(0,0,0),3070000,296,(1,.94,.85))
lamp("Silk fill",(300,-75,280),(0,20,20),515000,240,(.79,.88,1))
lamp("Warm rim",(-115,350,390),(0,60,20),1120000,230,(1,.87,.72))
s.world=bpy.data.worlds.new("Daylight");s.world.use_nodes=True
s.world.node_tree.nodes["Background"].inputs["Color"].default_value=(.78,.81,.88,1)
s.world.node_tree.nodes["Background"].inputs["Strength"].default_value=.25
s.render.engine="CYCLES";s.cycles.samples=24;s.cycles.use_denoising=True
s.render.resolution_x=3200;s.render.resolution_y=1400
s.render.resolution_percentage=100;s.view_settings.view_transform="AgX"
s.render.image_settings.file_format="PNG";s.render.filepath=str(w/"table.png")
bpy.ops.render.render(write_still=True)
