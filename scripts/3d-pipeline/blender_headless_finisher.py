"""
Kaos Kami — Blender Headless Finisher & 3-Gate Audit (AGENTS.md §11)
Jalankan headless tanpa UI agar ringan di laptop spek rendah / Google Colab:
  blender --background --python scripts/3d-pipeline/blender_headless_finisher.py -- \
    --input draped.obj --mannequin mannequin.glb --output out.glb --audit-dir audit_renders
"""

import argparse
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def check_manifold_and_open_edges(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    open_edges = sum(1 for e in bm.edges if len(e.link_faces) < 2)
    deg_faces = sum(1 for f in bm.faces if f.calc_area() <= 1e-8)
    bm.free()
    return open_edges, deg_faces


def apply_bvh_clearance(garment_obj, body_obj, min_clearance_m=0.0045):
    """BVH-Accelerated Local Normal Excursion (>= +4.5 mm di atas manekin solid)."""
    deps = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(body_obj, deps)
    mw_g = garment_obj.matrix_world
    mw_g_inv = mw_g.inverted()

    moved = 0
    for v in garment_obj.data.vertices:
        world_co = mw_g @ v.co
        loc, normal, _idx, dist = bvh.find_nearest(world_co)
        if loc is None or normal is None:
            continue
        signed = (world_co - loc).dot(normal)
        if signed < min_clearance_m:
            delta = (min_clearance_m - signed)
            pushed_world = world_co + normal.normalized() * delta
            v.co = mw_g_inv @ pushed_world
            moved += 1
    garment_obj.data.update()
    return moved


def transfer_weights_kdtree(garment_obj, mannequin_obj):
    """Salin bobot vertex dari MannequinSolid ke pakaian via DataTransfer."""
    mod = garment_obj.modifiers.new(name="WeightTransfer", type="DATA_TRANSFER")
    mod.object = mannequin_obj
    mod.use_vert_data = True
    mod.data_types_verts = {"VGROUP_WEIGHTS"}
    mod.vert_mapping = "POLYINTERP_NEAREST"
    bpy.context.view_layer.objects.active = garment_obj
    bpy.ops.object.data_transfer_apply(modifier=mod.name) if hasattr(bpy.ops.object, "data_transfer_apply") else bpy.ops.object.modifier_apply(modifier=mod.name)


def setup_raking_audit_scene(audit_dir, garment_obj, body_obj=None):
    """Gate 2 Look-Dev: dark slate #1c2330, manekin #9e7356, kain #f3f5f8, 45deg raking light."""
    os.makedirs(audit_dir, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES" if scene.cycles else "BLENDER_EEVEE"
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    if scene.world is None:
        scene.world = bpy.data.worlds.new("AuditWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.014, 0.020, 0.033, 1.0)  # ~#1c2330 linear

    # Raking Key Light 45 deg + Rim Light
    key_data = bpy.data.lights.new("RakingKey", type="AREA")
    key_data.energy = 260
    key_data.size = 1.2
    key_obj = bpy.data.objects.new("RakingKey", key_data)
    key_obj.location = (1.6, 1.4, 2.2)
    scene.collection.objects.link(key_obj)

    cam_data = bpy.data.cameras.new("AuditCam")
    cam_obj = bpy.data.objects.new("AuditCam", cam_data)
    cam_obj.location = (0.0, 2.1, 1.15)
    cam_obj.rotation_euler = (math.radians(90), 0.0, math.radians(180))
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    scene.render.filepath = os.path.join(audit_dir, "gate2_front_raking.png")
    bpy.ops.render.render(write_still=True)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--mannequin", required=False)
    parser.add_argument("--output", required=True)
    parser.add_argument("--audit-dir", default="")
    args = parser.parse_args(argv)

    clear_scene()
    if args.mannequin and os.path.exists(args.mannequin):
        bpy.ops.import_scene.gltf(filepath=args.mannequin)
        for o in bpy.context.scene.objects:
            o.rotation_mode = "XYZ"

    if args.input.lower().endswith(".glb") or args.input.lower().endswith(".gltf"):
        bpy.ops.import_scene.gltf(filepath=args.input)
    else:
        bpy.ops.wm.obj_import(filepath=args.input)

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError("Tidak ada mesh ditemukan.")
    garment = meshes[-1]
    garment.rotation_mode = "XYZ"

    open_edges, deg_faces = check_manifold_and_open_edges(garment)
    print(f"[Gate1] open_edges={open_edges}, degenerate_faces={deg_faces}")
    if deg_faces > 0:
        raise RuntimeError(f"Gate 1 gagal: {deg_faces} degenerate faces ditemukan.")

    if len(meshes) >= 2:
        body = meshes[0]
        pushed = apply_bvh_clearance(garment, body, min_clearance_m=0.0045)
        print(f"[BVH] pushed_vertices={pushed} (clearance >= +4.5mm)")

    if args.audit_dir:
        setup_raking_audit_scene(args.audit_dir, garment)

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=args.output,
        export_format="GLB",
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_skins=True,
        export_morph=True,
    )
    print(f"[Export] Saved GLB -> {args.output}")


if __name__ == "__main__":
    main()
