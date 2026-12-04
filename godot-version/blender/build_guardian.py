"""Build Guardian (res://assets/characters/guardian.glb) — olive/dark helmeted tactical
operator with plate carrier, pouches, assault pack, kneepads, gloves, comms & ballistic goggles.
"""
import os
import sys
import math
import bpy
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.assetservice import AssetService

import pbr_textures as pbr
import rig_and_anim as ra
import gear_utils as gu

OUT_GLB = "/opt/data/projects/warzone/godot-version/warzone/assets/characters/guardian.glb"
OUT_BLEND = "/opt/data/projects/warzone/godot-version/blender/guardian.blend"
PREVIEW_PREFIX = "/opt/data/projects/warzone/godot-version/blender/previews/guardian"


def build_guardian():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Realistic athletic male operator (~1.81 m)
    bm, rig = ra.create_standardized_human(
        macro_overrides={
            "gender": 1.0,
            "age": 0.56,
            "muscle": 0.76,
            "weight": 0.52,
            "height": 0.58,
            "proportions": 0.56,
            "race": {"caucasian": 0.72, "asian": 0.14, "african": 0.14},
        },
        target_height=1.80,
    )

    # 2. Realistic GAMEENGINE image-based skin (unlink Alpha for opaque skin)
    skin_path = AssetService.find_asset_absolute_path("middleage_caucasian_male/middleage_caucasian_male.mhmat", "skins")
    HumanService.set_character_skin(skin_path, bm, skin_type="GAMEENGINE")
    pbr.retint_mpfb_material(bm, tint_rgb=(0.86, 0.72, 0.62), brightness=1.05, roughness_val=0.62, unlink_alpha=True, new_name="Guardian_Skin")

    # 3. Eyes, eyebrows, tactical BDU suit & combat boots
    def add_asset(rel, sub, atype):
        p = AssetService.find_asset_absolute_path(rel, sub)
        return HumanService.add_mhclo_asset(p, bm, asset_type=atype, subdiv_levels=0, material_type="GAMEENGINE")

    eyes = add_asset("low-poly/low-poly.mhclo", "eyes", "Eyes")
    brows = add_asset("eyebrow002/eyebrow002.mhclo", "eyebrows", "Eyebrows")
    suit = add_asset("male_casualsuit04/male_casualsuit04.mhclo", "clothes", "Clothes")
    boots = add_asset("shoes04/shoes04.mhclo", "clothes", "Clothes")

    # Unlink alpha on eyes (opaque sclera/iris), re-tint BDU to olive-charcoal combat uniform & boots to dark matte leather
    pbr.retint_mpfb_material(eyes, tint_rgb=(0.92, 0.92, 0.90), brightness=1.0, roughness_val=0.18, unlink_alpha=True, new_name="Guardian_Eyes")
    pbr.retint_mpfb_material(suit, tint_rgb=(0.30, 0.34, 0.27), brightness=0.95, roughness_val=0.84, unlink_alpha=True, new_name="Guardian_BDU")
    pbr.retint_mpfb_material(boots, tint_rgb=(0.14, 0.13, 0.12), brightness=0.92, roughness_val=0.72, unlink_alpha=True, new_name="Guardian_Boots")

    # Plant shoe soles cleanly on exact Z = 0.000
    all_mpfb = [bm, eyes, brows, suit, boots]
    dz = ra.plant_armature_with_shoes(rig, all_mpfb)
    print(f"[GUARDIAN] Planted shoe soles dz={dz:+.4f}m")

    # 4. Finalize basemesh (apply Hide helpers + clothes delete masks, decimate to stay comfortably <=25k tris)
    gu.finalize_basemesh_and_decimate(bm, decimate_ratio=0.40)
    gu.decimate_skinned_mesh(boots, ratio=0.72)

    # 5. PBR materials for custom tactical gear (all packed PNGs)
    m_helm = pbr.mat_helmet_shell("Guardian_HelmetShell", base=(0.42, 0.46, 0.38), rough=0.46, size=512, seed=201)
    m_carrier = pbr.mat_cordura("Guardian_PlateCarrier", base=(0.24, 0.28, 0.21), rough=0.82, size=512, seed=202)
    m_pouch = pbr.mat_cordura("Guardian_PouchDark", base=(0.16, 0.18, 0.15), rough=0.84, size=512, seed=203)
    m_khaki = pbr.mat_cordura("Guardian_KhakiRoll", base=(0.56, 0.52, 0.41), rough=0.86, size=512, seed=204)
    m_dark_poly = pbr.mat_polymer("Guardian_Polymer", base=(0.10, 0.11, 0.12), rough=0.58, stipple=True, size=512, seed=205)
    m_metal = pbr.mat_gunmetal("Guardian_Hardware", base=(0.16, 0.17, 0.19), rough=0.38, metal=0.85, size=512, seed=206)
    m_goggles = pbr.mat_emissive_patch("Guardian_AmberVisor", color=(0.95, 0.52, 0.10), strength=1.1, size=256)
    m_iff = pbr.mat_emissive_patch("Guardian_IFFPatch", color=(1.0, 0.54, 0.12), strength=1.5, size=128)
    m_strobe = pbr.mat_emissive_patch("Guardian_Strobe", color=(0.88, 0.96, 0.90), strength=1.1, size=128)

    # Measure exact character anatomy for zero-clipping gear placement
    b_head = rig.data.bones["Head"]
    b_neck = rig.data.bones["Neck"]
    b_chest = rig.data.bones["Chest"]
    b_spine1 = rig.data.bones["Spine1"]
    b_hips = rig.data.bones["Hips"]
    b_lleg = rig.data.bones["LeftLeg"]
    b_rleg = rig.data.bones["RightLeg"]

    head_c = (b_head.head_local + b_head.tail_local) * 0.5
    chest_z0, chest_z1 = b_spine1.head_local.z + 0.02, b_chest.tail_local.z + 0.08
    cx0, cx1, cy0, cy1 = gu.get_mesh_bounds_z_slice(suit, chest_z0, chest_z1)
    chest_w = (cx1 - cx0)
    chest_d = (cy1 - cy0)
    chest_cy = (cy0 + cy1) * 0.5
    chest_cz = (chest_z0 + chest_z1) * 0.5
    print(f"[GUARDIAN] Chest slice Z:[{chest_z0:.3f},{chest_z1:.3f}] W={chest_w:.3f} D={chest_d:.3f} cy={chest_cy:.3f}")

    # ---- A. TACTICAL FAST HELMET + NVG MOUNT + COMMS + BALLISTIC GOGGLES + NECK GAITER ----
    helm_parts = []
    hc = Vector((0.0, head_c.y + 0.008, head_c.z + 0.042))
    helm_parts.append(gu.make_helmet_dome("HelmDome", hc, rx=0.114, ry=0.132, rz=0.118,
                                          cut_z_ratio=-0.20, ear_cut=True, thickness=0.011, mat=m_helm))
    # Top velcro/rail ridge & rear IR strobe
    helm_parts.append(gu.make_beveled_box("HelmTopVelcro", hc + Vector((0.0, 0.008, 0.116)), (0.072, 0.135, 0.012), bevel=0.003, segs=1, mat=m_dark_poly))
    helm_parts.append(gu.make_beveled_box("HelmStrobe", hc + Vector((0.0, 0.128, 0.036)), (0.046, 0.020, 0.032), rot_deg=(-14, 0, 0), bevel=0.003, segs=1, mat=m_dark_poly))
    helm_parts.append(gu.make_beveled_box("HelmStrobeGlow", hc + Vector((0.0, 0.139, 0.038)), (0.032, 0.005, 0.014), rot_deg=(-14, 0, 0), bevel=0.001, segs=1, mat=m_strobe))
    # Front NVG Shroud + folded dual-tube NVG mount bracket
    helm_parts.append(gu.make_beveled_box("NVGShroud", hc + Vector((0.0, -0.128, 0.030)), (0.056, 0.022, 0.054), rot_deg=(18, 0, 0), bevel=0.004, segs=2, mat=m_metal))
    helm_parts.append(gu.make_beveled_box("NVGArm", hc + Vector((0.0, -0.145, 0.056)), (0.032, 0.036, 0.018), rot_deg=(-20, 0, 0), bevel=0.003, segs=1, mat=m_metal))
    for sgn in (-1, 1):
        # ARC side rails
        helm_parts.append(gu.make_beveled_box(f"ARCRail_{sgn}", hc + Vector((sgn * 0.116, -0.012, -0.008)), (0.014, 0.145, 0.024), bevel=0.003, segs=1, mat=m_dark_poly))
        # Peltor tactical comms earcups + boom mic
        helm_parts.append(gu.make_cylinder(f"CommsCup_{sgn}", hc + Vector((sgn * 0.102, 0.002, -0.042)), 0.034, 0.030, axis='X', segs=14, mat=m_dark_poly))
        helm_parts.append(gu.make_beveled_box(f"CommsMount_{sgn}", hc + Vector((sgn * 0.118, 0.002, -0.018)), (0.012, 0.018, 0.042), bevel=0.002, segs=1, mat=m_metal))
    # Ballistic goggles resting on eyes/brow (warm amber visor for dusk silhouette readability)
    helm_parts.append(gu.make_beveled_box("GoggleFrame", hc + Vector((0.0, -0.108, -0.034)), (0.168, 0.044, 0.052), bevel=0.008, segs=2, mat=m_dark_poly))
    helm_parts.append(gu.make_beveled_box("GoggleLens", hc + Vector((0.0, -0.126, -0.034)), (0.148, 0.014, 0.036), bevel=0.004, segs=2, mat=m_goggles))
    # Lower face tactical half-mask / neck gaiter (dark matte polymer/cloth protecting jaw)
    helm_parts.append(gu.make_beveled_box("JawMask", hc + Vector((0.0, -0.088, -0.095)), (0.132, 0.072, 0.068), rot_deg=(-14, 0, 0), bevel=0.018, segs=2, mat=m_pouch))
    helmet = gu.join_and_clean(helm_parts, "Guardian_Helmet", uv_scale=4.5)
    gu.bind_rigid_to_bone(helmet, rig, "Head")

    # ---- B. TACTICAL PLATE CARRIER + MAG POUCHES + SHOULDER PADS + ASSAULT PACK ----
    vest_parts = []
    # Front & back SAPI armor plates hugging chest cleanly outside BDU
    front_y = cy0 - 0.022
    back_y = cy1 + 0.022
    plate_w = min(0.32, chest_w * 0.72)
    plate_h = chest_z1 - chest_z0 + 0.04
    vest_parts.append(gu.make_beveled_box("FrontPlate", (0.0, front_y, chest_cz + 0.01), (plate_w, 0.042, plate_h), bevel=0.012, segs=2, mat=m_carrier))
    vest_parts.append(gu.make_beveled_box("BackPlate", (0.0, back_y, chest_cz + 0.01), (plate_w, 0.044, plate_h), bevel=0.012, segs=2, mat=m_carrier))
    # Side cummerbund straps wrapping ribs cleanly
    cum_h = plate_h * 0.50
    for sgn in (-1, 1):
        side_x = sgn * (chest_w * 0.44 + 0.014)
        vest_parts.append(gu.make_beveled_box(f"Cummerbund_{sgn}", (side_x, chest_cy, chest_cz - 0.045), (0.036, chest_d + 0.030, cum_h), bevel=0.008, segs=2, mat=m_pouch))
        # Padded shoulder straps over trapezius
        sh_x = sgn * 0.118
        vest_parts.append(gu.make_beveled_box(f"ShoulderStrap_{sgn}", (sh_x, chest_cy, chest_z1 + 0.042), (0.064, chest_d + 0.025, 0.032), bevel=0.008, segs=2, mat=m_helm))
    # Armored collar yoke
    vest_parts.append(gu.make_cylinder("CollarYoke", (0.0, chest_cy + 0.008, chest_z1 + 0.045), 0.115, 0.042, axis='Z', segs=16, mat=m_pouch))

    # 3x Front Rifle Magazine Pouches + Admin Chest Pouch + IFF Patch
    for i, px in enumerate((-0.095, 0.0, 0.095)):
        vest_parts.append(gu.make_beveled_box(f"MagPouch_{i}", (px, front_y - 0.032, chest_cz - 0.045), (0.072, 0.042, 0.125), bevel=0.006, segs=2, mat=m_pouch))
        vest_parts.append(gu.make_beveled_box(f"MagFlap_{i}", (px, front_y - 0.042, chest_cz + 0.005), (0.068, 0.028, 0.032), bevel=0.004, segs=1, mat=m_carrier))
    vest_parts.append(gu.make_beveled_box("AdminPouch", (0.0, front_y - 0.028, chest_cz + 0.095), (0.165, 0.028, 0.068), bevel=0.005, segs=1, mat=m_pouch))
    vest_parts.append(gu.make_beveled_box("ChestIFF", (0.055, front_y - 0.044, chest_cz + 0.102), (0.058, 0.008, 0.026), bevel=0.002, segs=1, mat=m_iff))

    # Rear Tactical Assault Pack + Khaki Top Bedroll + Whip Radio Antenna + Rear IFF Strip
    pack_y = back_y + 0.070
    vest_parts.append(gu.make_beveled_box("AssaultPack", (0.0, pack_y, chest_cz - 0.005), (0.265, 0.115, 0.285), bevel=0.016, segs=2, mat=m_carrier))
    vest_parts.append(gu.make_beveled_box("PackLowerPouch", (0.0, pack_y + 0.058, chest_cz - 0.075), (0.220, 0.055, 0.120), bevel=0.010, segs=2, mat=m_pouch))
    vest_parts.append(gu.make_cylinder("KhakiBedroll", (0.0, pack_y + 0.005, chest_cz + 0.165), 0.054, 0.295, axis='X', segs=14, mat=m_khaki))
    vest_parts.append(gu.make_beveled_box("PackIFF", (0.0, pack_y + 0.060, chest_cz + 0.068), (0.155, 0.012, 0.032), bevel=0.002, segs=1, mat=m_iff))
    vest_parts.append(gu.make_cylinder("RadioAntenna", (-0.105, pack_y + 0.035, chest_cz + 0.290), 0.005, 0.30, axis='Z', segs=8, bevel=0.0, mat=m_metal))

    carrier = gu.join_and_clean(vest_parts, "Guardian_PlateCarrier", uv_scale=4.0)
    gu.bind_vertical_blend(carrier, rig, "Spine1", "Chest", chest_z0, chest_z0 + 0.10)

    # ---- C. TACTICAL WAR BELT & SIDE POUCHES ----
    hz = b_hips.head_local.z + 0.075
    hx0, hx1, hy0, hy1 = gu.get_mesh_bounds_z_slice(suit, hz - 0.04, hz + 0.04)
    belt_parts = []
    bw = (hx1 - hx0) + 0.036
    bd = (hy1 - hy0) + 0.036
    bcy = (hy0 + hy1) * 0.5
    belt_parts.append(gu.make_beveled_box("WarBelt", (0.0, bcy, hz), (bw, bd, 0.062), bevel=0.010, segs=2, mat=m_dark_poly))
    belt_parts.append(gu.make_beveled_box("BeltBuckle", (0.0, hy0 - 0.026, hz), (0.068, 0.018, 0.052), bevel=0.003, segs=1, mat=m_metal))
    belt_parts.append(gu.make_beveled_box("LeftDumpPouch", (hx1 + 0.025, bcy + 0.02, hz - 0.02), (0.058, 0.110, 0.115), bevel=0.008, segs=2, mat=m_pouch))
    belt_parts.append(gu.make_beveled_box("RightHolster", (hx0 - 0.028, bcy - 0.01, hz - 0.03), (0.055, 0.095, 0.125), bevel=0.008, segs=2, mat=m_dark_poly))
    belt = gu.join_and_clean(belt_parts, "Guardian_WarBelt", uv_scale=5.0)
    gu.bind_rigid_to_bone(belt, rig, "Hips")

    # ---- D. HARD-SHELL TACTICAL KNEEPADS ----
    for side, leg_bone in (("L", b_lleg), ("R", b_rleg)):
        kp_c = leg_bone.head_local + Vector((0.0, -0.070, 0.005))
        kp_parts = [
            gu.make_beveled_box(f"KneePadCap_{side}", kp_c, (0.092, 0.034, 0.112), bevel=0.012, segs=2, mat=m_dark_poly),
            gu.make_beveled_box(f"KneePadStrap_{side}", leg_bone.head_local + Vector((0.0, 0.0, 0.005)), (0.126, 0.128, 0.045), bevel=0.006, segs=1, mat=m_pouch),
        ]
        kp = gu.join_and_clean(kp_parts, f"Guardian_KneePad_{side}", uv_scale=6.0)
        gu.bind_rigid_to_bone(kp, rig, leg_bone.name)

    # ---- E. FITTED ANATOMICAL TACTICAL GLOVES ----
    gloves = gu.make_fitted_gloves_from_body(bm, rig, m_dark_poly, name="Guardian_Gloves", inflate=0.0024)

    # 6. Append the 9 core animations from anim_lib.blend
    gu.append_actions_from_library(ra.ANIM_LIB_BLEND, ra.CORE_ACTIONS)

    # 7. Verify triangle count & contract
    tot_tris, details = gu.total_scene_tris()
    print(f"[GUARDIAN] Total evaluated tris = {tot_tris} (limit 25000)")
    for n, t in details:
        print(f"    {n:28s}: {t} tris")
    assert tot_tris <= 25000, f"Guardian exceeded 25k tris: {tot_tris}"

    # Verify height & soles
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
    print(f"[GUARDIAN] Final height Z:[{min_z:.4f}, {max_z:.4f}] (height={max_z - min_z:.3f}m)")

    # Save .blend & export GLB
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    gu.export_character_glb(rig, OUT_GLB, ra.CORE_ACTIONS)

    # Render fast studio previews (Front 3/4 Idle, Back 3/4, Aim_Idle)
    gu.render_character_previews(
        rig,
        PREVIEW_PREFIX,
        [
            ("front", "Idle", 0, (1.15, -2.55, 1.35), (0.0, 0.0, 0.95)),
            ("back", "Idle", 0, (-1.25, 2.45, 1.40), (0.0, 0.0, 0.98)),
            ("aim", "Aim_Idle", 0, (-1.45, -2.15, 1.42), (-0.05, -0.15, 1.05)),
        ],
        samples=6,
    )


if __name__ == "__main__":
    build_guardian()
