"""Rebuild the editable H2D/Blender projects and the full workshop collection picture.

Run python scripts/showcase/rebuild_ornament_showcase.py OUTPUT_DIRECTORY.
Requires Node, Blender 4.5, Bambu Studio 02.09, Windows Microsoft JhengHei/Georgia,
and Python with numpy, scipy, shapely, scikit-image, trimesh, manifold3d, lxml, Pillow.
BLENDER_EXE and BAMBU_STUDIO_EXE can override the installed executable paths.
Input house meshes and the current cookie planner come from this repository.
The temporary slice is validated; the editable H2D project is retained for colour mapping.
"""
import argparse
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
import trimesh

from build_initial_ornaments import make


HERE=Path(__file__).resolve().parent
STUDIO=HERE.parents[1]
ASSETS=HERE/"ornament_assets"


def assemble(work,out):
    ornament_dir=out/"Print/Ornaments"
    ornament_dir.mkdir(parents=True,exist_ok=True)
    for letter in "MKLVJ":
        make(letter,work)
    def run(*args):
        subprocess.run([str(x) for x in args],cwd=work,check=True)
    blender=os.environ.get("BLENDER_EXE","C:/Program Files/Blender Foundation/Blender 4.5/blender.exe")
    def render(script,*args):
        run(blender,"--background","--python-exit-code","1","-P",ASSETS/script,"--",work,*args)
    run(sys.executable,ASSETS/"make_plate.py",work,ornament_dir)
    render("review.py",ornament_dir)
    for angle in [0,-67]:
        render("closeup.py",ornament_dir,"M",angle)
    run(sys.executable,ASSETS/"detail_card.py",work,ornament_dir)
    # glTF axes/units to Blender Z-up mm, matching the exported house geometry.
    gltf_to_mm=np.array([[1000,0,0,0],[0,0,-1000,0],[0,1000,0,0],[0,0,0,1]])
    for kind in ["display","family"]:
        mesh=trimesh.load_scene(STUDIO/f"public/downloads/showcase-houses/{kind}.glb").to_geometry()
        mesh.apply_transform(gltf_to_mm)
        mesh.export(work/f"{kind}-house.stl")
    run("node",ASSETS/"cookies.mjs",work)
    render("tabletop.py")
    run(sys.executable,ASSETS/"card.py",work,out)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path)
    args=parser.parse_args()
    with TemporaryDirectory(prefix="elevate-ornament-showcase-") as tmp:
        assemble(Path(tmp),args.output.resolve())
