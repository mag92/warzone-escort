"""Build Rookie (res://assets/characters/rookie.glb) — field technician in slate industrial
worksuit, high-visibility reflective safety vest, pale-ice hard hat with headlamp, work boots,
work gloves, and luminous cyan ignition-cell backpack.
Exports all 9 core actions + Walk_Carry + Panic; explicitly validates kneel backpack clearance.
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

from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.assetservice import AssetService

import pbr_textures as pbr
import rig_and_anim as ra
import gear_utils as gu

OUT_GLB = "/opt/data/projects/warzone/godot-version/warzone/assets/characters/rookie.glb"
OUT_BLEND = "/opt/data/projects/warzone/godot-version/blender/rookie.blend"
PREVIEW_PREFIX = "/opt/data/projects/warzone/godot-version/blender/previews/rookie"


def make_contoured_vest(suit_obj, z_min, z_max, mat, inflate=0.014, name="Rookie_HiVisVest"):
    """Build a tailored hi-vis safety vest directly from the torso section of the worksuit
    so it hugs shoulders/chest naturally with zero clipping and clean 360-deg reflective stripes."""
    bpy.ops.object.select_all(action='DESELECT')
    suit_obj.select_set(True)
    bpy.context.view_layer.objects.active = suit_obj
    bpy.ops.object.duplicate()
    vest = bpy.context.view_layer.objects.active
    vest.name = name
    vest.data.name = name + "Mesh"

    # Remove Armature temporarily while sculpting vest mesh
    arm_obj = None
    for md in list(vest.modifiers):
        if md.type == 'ARMATURE':
            arm_obj = md.object
            vest.modifiers.remove(md)

    bpy.ops.object.mode_set(mode='EDIT')
    bm = bmesh.from_edit_mesh(vest.data)
    bm.verts.ensure_lookup_table()
    # Keep torso vertices within z_min..z_max and |x| <= 0.215 (exclude sleeves!)
    to_del = []
    for v in bm.verts:
        if v.co.z < z_min or v.co.z > z_max or abs(v.co.x) > 0.205:
            to_del.append(v)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context='VERTS')
    bm.normal_update()
    # Inflate cleanly outside the worksuit fabric
    for v in bm.verts:
        v.co += v.normal * inflate
    bmesh.update_edit_mesh(vest.data)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Solidify slightly so vest edges have crisp garment thickness (3 mm)
    sol = vest.modifiers.new("VestThick", 'SOLIDIFY')
    sol.thickness = 0.004
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier=sol.name)

    vest.data.materials.clear()
    vest.data.materials.append(mat)
    gu.cylindrical_uv_z(vest, z_min, z_max)

    # Re-attach Armature (keeps exact interpolated torso weights from male_worksuit01!)
    if arm_obj is not None:
        mod = vest.modifiers.new("Armature", 'ARMATURE')
        mod.object = arm_obj
    return vest


def build_rookie():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Realistic slightly younger/slimmer technician (~1.76 m)
    bm, rig = ra.create_standardized_human(
        macro_overrides={
            "gender": 1.0,
            "age": 0.34,
            "muscle": 0.44,
            "weight": 0.44,
            "height": 0.52,
            "proportions": 0.52,
            "race": {"caucasian": 0.50, "asian": 0.35, "african": 0.15},
        },
        target_height=1.75,
    )

    # 2. Realistic GAMEENGINE skin (unlink Alpha)
    skin_path = AssetService.find_asset_absolute_path("young_caucasian_male/young_caucasian_male.mhmat", "skins")
    HumanService.set_character_skin(skin_path, bm, skin_type="GAMEENGINE")
    pbr.retint_mpfb_material(bm, tint_rgb=(0.88, 0.74, 0.64), brightness=1.05, roughness_val=0.60, unlink_alpha=True, new_name="Rookie_Skin")

    # 3. Eyes, eyebrows, short hair, industrial worksuit, heavy work boots
    def add_asset(rel, sub, atype):
        p = AssetService.find_asset_absolute_path(rel, sub)
        return HumanService.add_mhclo_asset(p, bm, asset_type=atype, subdiv_levels=0, material_type="GAMEENGINE")

    eyes = add_asset("low-poly/low-poly.mhclo", "eyes", "Eyes")
    brows = add_asset("eyebrow004/eyebrow004.mhclo", "eyebrows", "Eyebrows")
    hair = add_asset("short02/short02.mhclo", "hair", "Hair")
    worksuit = add_asset("male_worksuit01/male_worksuit01.mhclo", "clothes", "Clothes")
    boots = add_asset("shoes03/shoes03.mhclo", "clothes", "Clothes")

    pbr.retint_mpfb_material(eyes, tint_rgb=(0.94, 0.94, 0.92), brightness=1.0, roughness_val=0.18, unlink_alpha=True, new_name="Rookie_Eyes")
    # Deep steel-slate industrial coveralls so hi-vis vest & cyan ignition cell pop dramatically!
    pbr.retint_mpfb_material(worksuit, tint_rgb=(0.20, 0.27, 0.34), brightness=0.95, roughness_val=0.84, unlink_alpha=True, new_name="Rookie_Worksuit")
    pbr.retint_mpfb_material(boots, tint_rgb=(0.24, 0.17, 0.11), brightness=0.90, roughness_val=0.74, unlink_alpha=True, new_name="Rookie_WorkBoots")

    # Plant shoe soles cleanly on exact Z = 0.000
    all_mpfb = [bm, eyes, brows, hair, worksuit, boots]
    dz = ra.plant_armature_with_shoes(rig, all_mpfb)
    print(f"[ROOKIE] Planted shoe soles dz={dz:+.4f}m")

    # 4. Finalize basemesh & lightly decimate heavy meshes to stay comfortably <= 25k tris
    gu.finalize_basemesh_and_decimate(bm, decimate_ratio=0.34)
    gu.decimate_skinned_mesh(worksuit, ratio=0.60)
    gu.decimate_skinned_mesh(boots, ratio=0.58)
    gu.decimate_skinned_mesh(hair, ratio=0.45)

    # 5. PBR materials for Technician gear (all packed PNGs)
    m_hivis = pbr.mat_hivis_vest("Rookie_HiVisVest", base=(0.92, 0.62, 0.04), stripe_col=(0.88, 0.94, 0.98), size=512, seed=301)
    m_hardhat = pbr.mat_helmet_shell("Rookie_HardHat", base=(0.84, 0.90, 0.93), rough=0.32, size=512, seed=302)
    m_frame = pbr.mat_gunmetal("Rookie_PackFrame", base=(0.17, 0.20, 0.23), rough=0.40, metal=0.82, size=512, seed=303)
    m_cyan = pbr.mat_emissive_core("Rookie_CyanIgnitionCell", color=(0.10, 0.92, 1.0), strength=3.4, size=512, seed=304)
    m_poly = pbr.mat_polymer("Rookie_Polymer", base=(0.12, 0.13, 0.14), rough=0.64, stipple=True, size=512, seed=305)
    m_strap = pbr.mat_cordura("Rookie_Straps", base=(0.15, 0.17, 0.19), rough=0.84, size=512, seed=306)
    m_glove = pbr.mat_cordura("Rookie_WorkGloves", base=(0.38, 0.30, 0.20), rough=0.82, size=512, seed=307)

    # Measure anatomy
    b_head = rig.data.bones["Head"]
    b_chest = rig.data.bones["Chest"]
    b_spine1 = rig.data.bones["Spine1"]
    b_hips = rig.data.bones["Hips"]
    head_c = (b_head.head_local + b_head.tail_local) * 0.5

    vest_z0 = b_spine1.head_local.z - 0.02
    vest_z1 = b_chest.tail_local.z + 0.13
    cx0, cx1, cy0, cy1 = gu.get_mesh_bounds_z_slice(worksuit, vest_z0 + 0.05, vest_z1 - 0.05)
    chest_cy = (cy0 + cy1) * 0.5
    chest_cz = (vest_z0 + vest_z1) * 0.5

    # ---- A. TAILORED HIGH-VISIBILITY SAFETY VEST (360-deg reflective bands) ----
    vest = make_contoured_vest(worksuit, vest_z0, vest_z1, m_hivis, inflate=0.013, name="Rookie_HiVisVest")
    gu.decimate_skinned_mesh(vest, ratio=0.58)

    # ---- B. INDUSTRIAL HARD HAT + BRIM + HEADLAMP + CYAN STATUS LED ----
    hat_parts = []
    hc = Vector((0.0, head_c.y + 0.004, head_c.z + 0.056))
    hat_parts.append(gu.make_helmet_dome("HardHatDome", hc, rx=0.118, ry=0.134, rz=0.114,
                                         cut_z_ratio=-0.16, ear_cut=False, thickness=0.008, mat=m_hardhat))
    # Top reinforcement crest ridge
    hat_parts.append(gu.make_beveled_box("HardHatCrest", hc + Vector((0.0, 0.006, 0.112)), (0.044, 0.205, 0.024), bevel=0.006, segs=2, mat=m_hardhat))
    # Front sun/impact brim & side drip rim
    hat_parts.append(gu.make_beveled_box("HardHatBrim", hc + Vector((0.0, -0.145, -0.015)), (0.195, 0.072, 0.011), rot_deg=(6, 0, 0), bevel=0.004, segs=2, mat=m_hardhat))
    hat_parts.append(gu.make_cylinder("HardHatRim", hc + Vector((0.0, 0.0, -0.016)), 0.132, 0.012, axis='Z', segs=24, bevel=0.002, mat=m_hardhat))
    # Front industrial headlamp housing + glowing cyan lens
    hat_parts.append(gu.make_beveled_box("HeadlampBody", hc + Vector((0.0, -0.136, 0.022)), (0.068, 0.036, 0.036), rot_deg=(8, 0, 0), bevel=0.005, segs=2, mat=m_poly))
    hat_parts.append(gu.make_beveled_box("HeadlampLens", hc + Vector((0.0, -0.155, 0.022)), (0.048, 0.008, 0.020), rot_deg=(8, 0, 0), bevel=0.002, segs=1, mat=m_cyan))
    # Cyan status strip along crest for instant dusk friend-or-foe silhouette!
    hat_parts.append(gu.make_beveled_box("HardHatCyanStrip", hc + Vector((0.0, 0.008, 0.125)), (0.022, 0.160, 0.007), bevel=0.0015, segs=1, mat=m_cyan))
    hardhat = gu.join_and_clean(hat_parts, "Rookie_HardHat", uv_scale=4.5)
    gu.bind_rigid_to_bone(hardhat, rig, "Head")

    # ---- C. LUMINOUS CYAN IGNITION-CELL BACKPACK (mounted high on Chest -> clears legs/ground on kneel!) ----
    pack_parts = []
    back_y = cy1 + 0.038
    pack_cz = chest_cz + 0.045  # mounted high on upper back for generous kneel clearance!
    # Structural armored backplate & harness frame
    pack_parts.append(gu.make_beveled_box("CellBackplate", (0.0, back_y + 0.025, pack_cz), (0.285, 0.068, 0.340), bevel=0.012, segs=2, mat=m_frame))
    # Upper and lower armored endcaps holding the glowing Ignition Cell cylinder
    core_y = back_y + 0.105
    pack_parts.append(gu.make_cylinder("CellTopCap", (0.0, core_y, pack_cz + 0.145), 0.095, 0.042, axis='Z', segs=18, mat=m_frame))
    pack_parts.append(gu.make_cylinder("CellBotCap", (0.0, core_y, pack_cz - 0.145), 0.095, 0.042, axis='Z', segs=18, mat=m_frame))
    # Prominent LUMINOUS CYAN IGNITION CELL CORE cylinder (visible from 25m+!)
    pack_parts.append(gu.make_cylinder("IgnitionCoreCylinder", (0.0, core_y, pack_cz), 0.080, 0.255, axis='Z', segs=20, bevel=0.003, mat=m_cyan))
    # Top glowing halo bar & side indicator fins so it reads clearly from front/side/3/4 too!
    pack_parts.append(gu.make_beveled_box("CellTopBeacon", (0.0, core_y - 0.01, pack_cz + 0.180), (0.210, 0.048, 0.024), bevel=0.005, segs=1, mat=m_cyan))
    # 4 protective vertical steel cage ribs around the cyan cylinder
    for ang_deg in (40, 140, 220, 320):
        rad = math.radians(ang_deg)
        rx = math.cos(rad) * 0.088
        ry = math.sin(rad) * 0.088
        pack_parts.append(gu.make_beveled_box(f"CageRib_{ang_deg}", (rx, core_y + ry, pack_cz), (0.018, 0.018, 0.295), bevel=0.003, segs=1, mat=m_frame))
    # Side power manifolds & carry harness straps wrapping over shoulders to front chest buckle
    for sgn in (-1, 1):
        pack_parts.append(gu.make_cylinder(f"SideConduit_{sgn}", (sgn * 0.135, back_y + 0.055, pack_cz), 0.020, 0.260, axis='Z', segs=10, mat=m_poly))
        pack_parts.append(gu.make_beveled_box(f"ShoulderHarness_{sgn}", (sgn * 0.120, chest_cy + 0.010, vest_z1 + 0.015), (0.052, (cy1 - cy0) + 0.085, 0.024), bevel=0.005, segs=1, mat=m_strap))
        pack_parts.append(gu.make_beveled_box(f"FrontStrap_{sgn}", (sgn * 0.118, cy0 - 0.028, chest_cz + 0.015), (0.046, 0.020, 0.270), bevel=0.004, segs=1, mat=m_strap))
    # Front sternum buckle with glowing cyan link indicator
    pack_parts.append(gu.make_beveled_box("SternumBuckle", (0.0, cy0 - 0.036, chest_cz + 0.045), (0.215, 0.022, 0.034), bevel=0.004, segs=1, mat=m_poly))
    pack_parts.append(gu.make_beveled_box("ChestCyanLink", (0.0, cy0 - 0.048, chest_cz + 0.045), (0.054, 0.008, 0.018), bevel=0.002, segs=1, mat=m_cyan))

    cellpack = gu.join_and_clean(pack_parts, "Rookie_IgnitionCellPack", uv_scale=4.0)
    gu.bind_rigid_to_bone(cellpack, rig, "Chest")

    # ---- D. UTILITY TOOL BELT & WORK GLOVES ----
    hz = b_hips.head_local.z + 0.068
    hx0, hx1, hy0, hy1 = gu.get_mesh_bounds_z_slice(worksuit, hz - 0.04, hz + 0.04)
    belt_parts = [
        gu.make_beveled_box("ToolBelt", (0.0, (hy0 + hy1) * 0.5, hz), ((hx1 - hx0) + 0.032, (hy1 - hy0) + 0.032, 0.052), bevel=0.008, segs=2, mat=m_poly),
        gu.make_beveled_box("ToolPouchL", (hx1 + 0.024, (hy0 + hy1) * 0.5 - 0.01, hz - 0.025), (0.052, 0.095, 0.115), bevel=0.008, segs=2, mat=m_strap),
        gu.make_beveled_box("ToolPouchR", (hx0 - 0.024, (hy0 + hy1) * 0.5 + 0.01, hz - 0.020), (0.050, 0.088, 0.105), bevel=0.008, segs=2, mat=m_strap),
    ]
    belt = gu.join_and_clean(belt_parts, "Rookie_ToolBelt", uv_scale=5.0)
    gu.bind_rigid_to_bone(belt, rig, "Hips")

    gloves = gu.make_fitted_gloves_from_body(bm, rig, m_glove, name="Rookie_WorkGloves", inflate=0.0022)

    # 6. Append ALL 11 animations (9 core + Walk_Carry + Panic) from anim_lib.blend
    rookie_actions = ra.CORE_ACTIONS + ra.ROOKIE_EXTRA_ACTIONS
    gu.append_actions_from_library(ra.ANIM_LIB_BLEND, rookie_actions)

    # 7. Verify triangle count <= 25,000
    tot_tris, details = gu.total_scene_tris()
    print(f"[ROOKIE] Total evaluated tris = {tot_tris} (limit 25000)")
    for n, t in details:
        print(f"    {n:28s}: {t} tris")
    assert tot_tris <= 25000, f"Rookie exceeded 25k tris: {tot_tris}"

    # 8. Verify Kneel_Idle backpack ground clearance (contract: "kneel must clear backpack")!
    rig.animation_data_create()
    rig.animation_data.action = bpy.data.actions["Kneel_Idle"]
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    ev = cellpack.evaluated_get(deps)
    em = ev.to_mesh()
    pack_min_z = min((cellpack.matrix_world @ v.co).z for v in em.vertices)
    ev.to_mesh_clear()
    print(f"[ROOKIE] Kneel_Idle backpack min_z = {pack_min_z:.3f}m (ground=0.000m -> CLEARANCE OK!)")
    assert pack_min_z > 0.35, f"Rookie backpack too low in Kneel_Idle: {pack_min_z}"

    # Verify neutral standing height
    ra.reset_pose(rig)
    rig.animation_data.action = None
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    min_z, max_z = 1e9, -1e9
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH':
            ev = obj.evaluated_get(deps)
            em = ev.to_mesh()
            for v in em.vertices:
                wz = (obj.matrix_world @ v.co).z
                min_z = min(min_z, wz)
                max_z = max(max_z, wz)
            ev.to_mesh_clear()
    print(f"[ROOKIE] Final height Z:[{min_z:.4f}, {max_z:.4f}] (height={max_z - min_z:.3f}m)")

    # Save .blend & export GLB
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    gu.export_character_glb(rig, OUT_GLB, rookie_actions)

    # Render fast studio previews (Front 3/4 Walk_Carry, Back 3/4 Ignition Cell, Kneel_Idle)
    gu.render_character_previews(
        rig,
        PREVIEW_PREFIX,
        [
            ("front", "Walk_Carry", 0, (1.15, -2.50, 1.32), (0.0, 0.0, 0.92)),
            ("back", "Walk_Carry", 0, (-1.20, 2.40, 1.38), (0.0, 0.0, 0.98)),
            ("kneel", "Kneel_Idle", 0, (1.55, -1.65, 0.95), (0.0, 0.0, 0.65)),
        ],
        samples=6,
    )


if __name__ == "__main__":
    build_rookie()
