"""Run with Blender 4.5 in background mode to render both finished CAD assemblies."""
import bpy
from mathutils import Vector
from pathlib import Path


OUT = Path(__file__).resolve().parents[2] / "public/downloads/showcase-houses"


def aim(obj, point):
    obj.rotation_euler = (Vector(point)-obj.location).to_track_quat("-Z","Y").to_euler()


def matte(name, color):
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(*color,1)
    mat.use_nodes=True
    bsdf=mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value=(*color,1)
    bsdf.inputs["Roughness"].default_value=.84
    return mat


def preview(name, width, height):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=str(OUT/f"{name}.glb"))
    ginger=matte("Baked ginger dough",(.24,.086,.026))
    nodes=ginger.node_tree.nodes
    links=ginger.node_tree.links
    coords=nodes.new("ShaderNodeTexCoord")
    crumb=nodes.new("ShaderNodeTexNoise")
    crumb.inputs["Scale"].default_value=170
    crumb.inputs["Detail"].default_value=2
    links.new(coords.outputs["Generated"],crumb.inputs["Vector"])
    bump=nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value=.12
    bump.inputs["Distance"].default_value=.00013
    links.new(crumb.outputs["Fac"],bump.inputs["Height"])
    links.new(bump.outputs["Normal"],nodes.get("Principled BSDF").inputs["Normal"])
    for obj in scene.objects:
        if obj.type=="MESH":
            obj.data.materials.clear()
            obj.data.materials.append(ginger)
            bevel=obj.modifiers.new("Soft baked edges","BEVEL")
            bevel.width=.00045
            bevel.segments=3
            obj.modifiers.new("Surface normals","WEIGHTED_NORMAL")
    bpy.ops.mesh.primitive_plane_add(size=4,location=(0,0,-.00008))
    bpy.context.object.data.materials.append(matte("Warm table",(.78,.72,.625)))
    center=(0,0,height*.43)
    bpy.ops.object.camera_add(location=(width*1.65,-width*2.85,width*1.55))
    camera=bpy.context.object
    camera.data.type="ORTHO"
    camera.data.ortho_scale=width*1.64
    aim(camera,center)
    scene.camera=camera
    for position,power,size in [((-.23,-.2,.32),3.5,.18),((.3,-.14,.14),1,.18),((.13,.25,.32),2,.15)]:
        bpy.ops.object.light_add(type="AREA",location=position)
        light=bpy.context.object
        light.data.energy=power
        light.data.shape="DISK"
        light.data.size=size
        aim(light,center)
    scene.world=bpy.data.worlds.new("Daylight")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value=(.83,.88,.95,1)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value=.43
    scene.render.engine="CYCLES"
    scene.cycles.samples=12
    scene.cycles.use_denoising=True
    scene.render.resolution_x=900
    scene.render.resolution_y=650
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format="WEBP"
    scene.render.image_settings.quality=90
    scene.render.filepath=str(OUT/f"{name}.webp")
    bpy.ops.render.render(write_still=True)


preview("display",.13347,.09615)
preview("family",.0513,.04308)
