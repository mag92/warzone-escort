"""Build modern tactical carbine rifle (res://assets/weapons/rifle.glb).
Contract (GODOT_SPEC.md):
  - Rifle root at primary grip (0, 0, 0)
  - Exported glTF (+Y up): local -Z toward barrel tip, +Y top, +X right
    -> In Blender (+Z up): +Y toward barrel tip, +Z top, +X right
  - Include `Grip` identity empty and `Muzzle` tip empty (-Z firing axis in glTF)
  - Embedded PBR textures (albedo sRGB, roughness/metallic/normal linear), no procedural nodes.
"""
import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import pbr_textures as pbr

OUT_GLB = "/opt/data/projects/warzone/godot-version/warzone/assets/weapons/rifle.glb"
OUT_BLEND = "/opt/data/projects/warzone/godot-version/blender/rifle.blend"
OUT_PREVIEW = "/opt/data/projects/warzone/godot-version/blender/previews/rifle_preview.png"


def add_beveled_box(name, center, size, rot_deg=(0, 0, 0), bevel=0.003, segs=2, mat=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs,
                        affect='EDGES', clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = center
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_cylinder(name, center, radius, length, axis='Y', verts=16, bevel=0.0015, mat=None, radius2=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    r2 = radius if radius2 is None else radius2
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts,
                          radius1=radius, radius2=r2, depth=length)
    if axis == 'Y':
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-90), 3, 'X'), verts=bm.verts)
    elif axis == 'X':
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(90), 3, 'Y'), verts=bm.verts)
    if bevel > 0.0:
        cap_edges = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.4]
        if cap_edges:
            bmesh.ops.bevel(bm, geom=cap_edges, offset=bevel, segments=1,
                            affect='EDGES', clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = center
    if mat:
        obj.data.materials.append(mat)
    return obj


def box_project_uv(obj, scale=4.0):
    """Clean tri-planar box UV projection so every face gets crisp undistorted PBR textures."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                u, w = v.x * scale, v.y * scale
            elif ay >= ax and ay >= az:
                u, w = v.x * scale, v.z * scale
            else:
                u, w = v.y * scale, v.z * scale
            uv_layer[li].uv = (u % 1.0, w % 1.0)


def build_rifle():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    # PBR Materials (all packed PNGs)
    m_steel = pbr.mat_gunmetal("Rifle_ReceiverMetal", base=(0.13, 0.145, 0.16), rough=0.36, metal=0.84, size=512, seed=101)
    m_barrel = pbr.mat_gunmetal("Rifle_BarrelSteel", base=(0.09, 0.095, 0.105), rough=0.30, metal=0.92, size=512, seed=102)
    m_poly = pbr.mat_polymer("Rifle_Polymer", base=(0.08, 0.085, 0.09), rough=0.66, stipple=True, size=512, seed=103)
    m_fde = pbr.mat_polymer("Rifle_FDEAccent", base=(0.30, 0.27, 0.21), rough=0.58, stipple=False, size=512, seed=104)
    m_lens = pbr.mat_emissive_patch("Rifle_OpticLens", color=(0.16, 0.72, 0.85), strength=0.65, size=128)
    m_reticle = pbr.mat_emissive_patch("Rifle_RedDot", color=(1.0, 0.22, 0.10), strength=2.2, size=128)

    parts = []

    # Coordinate layout (Blender: +Y = forward toward muzzle, +Z = up, +X = right)
    # Primary Pistol Grip centered right around (0, 0, 0) so RightHand grips it naturally!
    # Pistol grip angled back ~18 deg; palm center at (0, 0, 0), receiver sits above at Z = +0.08..+0.15
    parts.append(add_beveled_box("PistolGrip", (0.0, -0.008, -0.015), (0.032, 0.046, 0.112), rot_deg=(-18, 0, 0), bevel=0.006, segs=2, mat=m_poly))
    parts.append(add_beveled_box("GripBaseCap", (0.0, -0.025, -0.068), (0.034, 0.050, 0.012), rot_deg=(-18, 0, 0), bevel=0.002, segs=1, mat=m_steel))

    # Trigger guard & trigger
    parts.append(add_beveled_box("TriggerGuardBottom", (0.0, 0.048, 0.005), (0.014, 0.068, 0.007), bevel=0.002, segs=1, mat=m_steel))
    parts.append(add_beveled_box("TriggerGuardFront", (0.0, 0.080, 0.024), (0.014, 0.009, 0.042), rot_deg=(-12, 0, 0), bevel=0.002, segs=1, mat=m_steel))
    parts.append(add_beveled_box("Trigger", (0.0, 0.042, 0.026), (0.006, 0.009, 0.032), rot_deg=(18, 0, 0), bevel=0.001, segs=1, mat=m_barrel))

    # Lower receiver
    parts.append(add_beveled_box("LowerReceiver", (0.0, 0.065, 0.065), (0.038, 0.175, 0.056), bevel=0.004, segs=2, mat=m_steel))
    # Flared magwell
    parts.append(add_beveled_box("Magwell", (0.0, 0.125, 0.044), (0.042, 0.072, 0.046), bevel=0.004, segs=2, mat=m_steel))

    # Upper receiver (sleek beveled tactical profile)
    parts.append(add_beveled_box("UpperReceiver", (0.0, 0.070, 0.106), (0.040, 0.195, 0.044), bevel=0.005, segs=2, mat=m_steel))
    # Ejection port recess/cover + brass deflector on right (+X)
    parts.append(add_beveled_box("DustCover", (0.021, 0.095, 0.104), (0.005, 0.065, 0.018), bevel=0.0015, segs=1, mat=m_barrel))
    parts.append(add_beveled_box("BrassDeflector", (0.023, 0.048, 0.106), (0.010, 0.022, 0.022), rot_deg=(0, 0, 22), bevel=0.002, segs=1, mat=m_steel))
    parts.append(add_cylinder("ForwardAssist", (0.022, 0.020, 0.100), 0.007, 0.026, axis='Y', verts=10, mat=m_barrel))
    # Charging handle at rear of upper
    parts.append(add_beveled_box("ChargingHandle", (0.0, -0.032, 0.120), (0.046, 0.016, 0.010), bevel=0.002, segs=1, mat=m_barrel))

    # Curved 30-round PMAG magazine (two angled segments for authentic curve)
    parts.append(add_beveled_box("MagUpper", (0.0, 0.128, -0.022), (0.028, 0.060, 0.098), rot_deg=(7, 0, 0), bevel=0.004, segs=2, mat=m_fde))
    parts.append(add_beveled_box("MagLower", (0.0, 0.145, -0.102), (0.027, 0.058, 0.088), rot_deg=(18, 0, 0), bevel=0.004, segs=2, mat=m_fde))
    parts.append(add_beveled_box("MagFloorplate", (0.0, 0.160, -0.146), (0.032, 0.064, 0.012), rot_deg=(18, 0, 0), bevel=0.002, segs=1, mat=m_poly))
    # Mag ribbing
    for i in range(3):
        z_rib = -0.045 - i * 0.028
        parts.append(add_beveled_box(f"MagRib_{i}", (0.0, 0.132 + i * 0.007, z_rib), (0.031, 0.056, 0.006), rot_deg=(12, 0, 0), bevel=0.001, segs=1, mat=m_poly))

    # Free-float M-LOK handguard (Y = 0.165 .. 0.435)
    parts.append(add_beveled_box("Handguard", (0.0, 0.300, 0.104), (0.044, 0.270, 0.052), bevel=0.009, segs=2, mat=m_steel))
    # FDE rail panels on sides of handguard for contrast
    for sgn, side in ((-1, "L"), (1, "R")):
        parts.append(add_beveled_box(f"RailPanel_{side}", (sgn * 0.023, 0.295, 0.102), (0.005, 0.165, 0.022), bevel=0.002, segs=1, mat=m_fde))
    # Continuous top Picatinny rail + teeth
    parts.append(add_beveled_box("TopRailBase", (0.0, 0.205, 0.132), (0.022, 0.455, 0.009), bevel=0.0015, segs=1, mat=m_barrel))
    for i in range(16):
        y_tooth = -0.005 + i * 0.028
        parts.append(add_beveled_box(f"RailTooth_{i}", (0.0, y_tooth, 0.138), (0.021, 0.012, 0.004), bevel=0.0005, segs=1, mat=m_barrel))

    # Angled tactical foregrip on underside of handguard (LeftHand target ~ Y=0.29, Z=0.055)
    parts.append(add_beveled_box("ForegripBase", (0.0, 0.295, 0.072), (0.028, 0.095, 0.016), bevel=0.003, segs=1, mat=m_poly))
    parts.append(add_beveled_box("ForegripStub", (0.0, 0.285, 0.042), (0.028, 0.036, 0.056), rot_deg=(12, 0, 0), bevel=0.005, segs=2, mat=m_poly))

    # Barrel, gas block, and compensator / flash hider
    parts.append(add_cylinder("Barrel", (0.0, 0.485, 0.106), 0.011, 0.220, axis='Y', verts=16, bevel=0.001, mat=m_barrel))
    parts.append(add_beveled_box("GasBlock", (0.0, 0.445, 0.112), (0.024, 0.034, 0.034), bevel=0.003, segs=1, mat=m_barrel))
    # Flash hider / muzzle brake (tip ends at Y = 0.635, Z = 0.106)
    parts.append(add_cylinder("MuzzleBrake", (0.0, 0.605, 0.106), 0.0145, 0.060, axis='Y', verts=16, bevel=0.0015, mat=m_barrel))
    parts.append(add_cylinder("MuzzleBore", (0.0, 0.632, 0.106), 0.007, 0.012, axis='Y', verts=12, bevel=0.0, mat=m_poly))

    # Holographic tactical optic (EOTech-style hood + riser)
    parts.append(add_beveled_box("OpticMount", (0.0, 0.088, 0.146), (0.034, 0.078, 0.018), bevel=0.002, segs=1, mat=m_barrel))
    parts.append(add_beveled_box("OpticHoodL", (-0.018, 0.085, 0.172), (0.006, 0.066, 0.038), bevel=0.0015, segs=1, mat=m_steel))
    parts.append(add_beveled_box("OpticHoodR", (0.018, 0.085, 0.172), (0.006, 0.066, 0.038), bevel=0.0015, segs=1, mat=m_steel))
    parts.append(add_beveled_box("OpticHoodTop", (0.0, 0.085, 0.192), (0.042, 0.068, 0.007), bevel=0.002, segs=1, mat=m_steel))
    parts.append(add_beveled_box("OpticBattery", (0.0, 0.112, 0.156), (0.034, 0.036, 0.020), bevel=0.003, segs=1, mat=m_fde))
    parts.append(add_beveled_box("OpticLens", (0.0, 0.085, 0.172), (0.028, 0.004, 0.028), bevel=0.0, mat=m_lens))
    parts.append(add_beveled_box("OpticDot", (0.0, 0.082, 0.172), (0.003, 0.002, 0.003), bevel=0.0, mat=m_reticle))

    # Front & rear flip-up backup iron sights
    parts.append(add_beveled_box("FrontSight", (0.0, 0.415, 0.148), (0.022, 0.026, 0.022), bevel=0.002, segs=1, mat=m_barrel))
    parts.append(add_beveled_box("RearSight", (0.0, -0.005, 0.146), (0.026, 0.024, 0.018), bevel=0.002, segs=1, mat=m_barrel))

    # Buffer tube & collapsible SOPMOD buttstock (Y = -0.02 .. -0.27)
    parts.append(add_cylinder("BufferTube", (0.0, -0.125, 0.106), 0.016, 0.210, axis='Y', verts=16, bevel=0.001, mat=m_barrel))
    parts.append(add_beveled_box("StockCheek", (0.0, -0.185, 0.104), (0.044, 0.155, 0.048), bevel=0.009, segs=2, mat=m_fde))
    parts.append(add_beveled_box("StockBody", (0.0, -0.205, 0.068), (0.034, 0.125, 0.072), rot_deg=(12, 0, 0), bevel=0.006, segs=2, mat=m_fde))
    parts.append(add_beveled_box("StockButtpad", (0.0, -0.268, 0.068), (0.038, 0.018, 0.118), bevel=0.004, segs=2, mat=m_poly))
    parts.append(add_beveled_box("StockLever", (0.0, -0.178, 0.056), (0.016, 0.065, 0.014), bevel=0.002, segs=1, mat=m_poly))

    # Tactical weapon light on right side of handguard
    parts.append(add_cylinder("TacLightBody", (0.032, 0.375, 0.104), 0.011, 0.088, axis='Y', verts=12, bevel=0.001, mat=m_barrel))
    parts.append(add_cylinder("TacLightLens", (0.032, 0.421, 0.104), 0.0095, 0.006, axis='Y', verts=12, bevel=0.0, mat=m_lens))

    # Apply transforms, UV project, join into a single clean Carbine mesh
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for p in parts:
        box_project_uv(p, scale=5.0)
    bpy.ops.object.join()
    rifle_obj = bpy.context.view_layer.objects.active
    rifle_obj.name = "Carbine"
    rifle_obj.data.name = "CarbineMesh"

    # Set smooth shading with sharp edges by angle (auto-smooth equivalent in 4.2: mark sharp > 35 deg + shade smooth)
    bpy.ops.object.mode_set(mode='EDIT')
    bm = bmesh.from_edit_mesh(rifle_obj.data)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2:
            ang = e.link_faces[0].normal.angle(e.link_faces[1].normal, 0.0)
            e.smooth = ang < math.radians(38.0)
    bmesh.update_edit_mesh(rifle_obj.data)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Contract Empties:
    # Grip: identity at (0, 0, 0)
    grip = bpy.data.objects.new("Grip", None)
    grip.empty_display_type = 'ARROWS'
    grip.empty_display_size = 0.05
    grip.location = (0.0, 0.0, 0.0)
    grip.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.collection.objects.link(grip)

    # Muzzle: barrel tip at (0, 0.638, 0.106) -> in glTF (0, 0.106, -0.638), identity rotation (-Z firing axis!)
    muzzle = bpy.data.objects.new("Muzzle", None)
    muzzle.empty_display_type = 'ARROWS'
    muzzle.empty_display_size = 0.05
    muzzle.location = (0.0, 0.638, 0.106)
    muzzle.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.collection.objects.link(muzzle)

    # Stats
    deps = bpy.context.evaluated_depsgraph_get()
    ev = rifle_obj.evaluated_get(deps)
    em = ev.to_mesh()
    em.calc_loop_triangles()
    tris = len(em.loop_triangles)
    xs = [v.co.x for v in em.vertices]
    ys = [v.co.y for v in em.vertices]
    zs = [v.co.z for v in em.vertices]
    ev.to_mesh_clear()
    print(f"[RIFLE] Carbine tris={tris}, bounds X:[{min(xs):.3f},{max(xs):.3f}] Y:[{min(ys):.3f},{max(ys):.3f}] Z:[{min(zs):.3f},{max(zs):.3f}] (len={max(ys)-min(ys):.3f}m)")

    # Save .blend
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    # Export GLB (+Y up, embedded PNG textures, apply modifiers)
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=85,
        export_extras=False,
        export_cameras=False,
        export_lights=False,
    )
    print(f"[RIFLE] Exported {OUT_GLB} ({os.path.getsize(OUT_GLB)//1024} KB)")

    # Quick preview render (Eevee / Workbench with studio lights)
    render_preview(scene, rifle_obj, OUT_PREVIEW)


def render_preview(scene, target, out_path):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items else 'BLENDER_EEVEE'
    scene.render.resolution_x = 800
    scene.render.resolution_y = 480
    scene.render.filepath = out_path
    scene.eevee.taa_render_samples = 16

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.16, 0.19, 1.0)
        bg.inputs[1].default_value = 0.9

    # 3-point lighting
    for lname, loc, energy, col in [
        ("Key", (1.2, 0.5, 1.2), 180.0, (1.0, 0.95, 0.9)),
        ("Fill", (-1.0, 0.2, 0.6), 70.0, (0.75, 0.85, 1.0)),
        ("Rim", (0.2, -0.8, 0.9), 110.0, (0.95, 0.85, 0.7)),
    ]:
        ld = bpy.data.lights.new(lname, type='AREA')
        ld.energy = energy
        ld.color = col
        ld.size = 0.8
        lo = bpy.data.objects.new(lname, ld)
        lo.location = loc
        direction = Vector((0.0, 0.18, 0.06)) - Vector(loc)
        lo.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(lo)

    cam_d = bpy.data.cameras.new("PreviewCam")
    cam_d.lens = 50.0
    cam = bpy.data.objects.new("PreviewCam", cam_d)
    cam.location = (0.95, 0.22, 0.24)
    direction = Vector((0.0, 0.18, 0.04)) - cam.location
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    bpy.ops.render.render(write_still=True)
    print(f"[RIFLE] Preview rendered to {out_path}")


if __name__ == "__main__":
    build_rifle()
