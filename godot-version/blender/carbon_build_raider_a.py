"""Build Raider A (res://assets/characters/raider_a.glb) — Lean fast scavenger-faction skirmisher.
Visual identity:
- Lean, agile MPFB2 male body & distinct sharp-featured face (~1.78 m, young Asian/Mediterranean mix)
- Fitted dark charcoal balaclava/hood + crimson-amber tactical goggles + improvised gunmetal respirator half-mask
- Dark weathered field jacket & slim cargo trousers + worn combat boots
- Mismatched dark improvised armour: angled rusted scrap-iron chest plate over X-strap webbing harness,
  3 angled rifle mag pouches, asymmetric SINGLE curved scrap-steel pauldron on LEFT shoulder,
  left forearm bracer, strapped dark-steel knee guards, tactical finger-rigged gloves
- Prominent, 360-degree readable RED ARMBANDS wrapped around BOTH upper arms (LeftArm & RightArm)
- Exact 53-bone contract skeleton + all 9 retargeted animations from anim_lib.blend
"""
import os
import sys
import importlib
import math
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import carbon_materials as cm
import carbon_gear as cg
importlib.reload(cm)
importlib.reload(cg)

OUT_GLB = "/opt/data/projects/warzone/godot-version/warzone/assets/characters/raider_a.glb"
OUT_BLEND = "/opt/data/projects/warzone/godot-version/blender/carbon_raider_a.blend"
OUT_PREVIEW = "/opt/data/projects/warzone/godot-version/blender/previews/carbon_raider_a.png"
OUT_PREVIEW_EXTRA = "/opt/data/projects/warzone/godot-version/blender/previews/carbon_raider_a"


def build_raider_a(render_previews=True):
    cg.ensure_mpfb_enabled()
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.assetservice import AssetService

    cg.clear_scene()

    # 1. Lean fast skirmisher body & face (~1.78 m, wiry athletic build)
    bm, rig = cg.create_carbon_human(
        macro_overrides={
            "gender": 1.0,
            "age": 0.29,
            "muscle": 0.58,
            "weight": 0.25,
            "height": 0.48,
            "proportions": 0.55,
            "race": {"asian": 0.48, "caucasian": 0.42, "african": 0.10},
        },
        target_height=1.78,
    )

    # 2. Realistic image-based skin (weathered olive-tan tone)
    skin_path = AssetService.find_asset_absolute_path("young_asian_male/young_asian_male.mhmat", "skins")
    HumanService.set_character_skin(skin_path, bm, skin_type="GAMEENGINE")
    cm.retint_grimy_mpfb_material(
        bm, tint_rgb=(0.76, 0.61, 0.49), brightness=0.95,
        grime_amount=0.22, roughness_val=0.64, new_name="RaiderA_Skin", seed=811
    )

    # 3. Eyes, eyebrows, fitted dark jacket/trousers & agile combat boots
    eyes = cg.add_mpfb_asset(bm, "low-poly/low-poly.mhclo", "eyes", "Eyes")
    brows = cg.add_mpfb_asset(bm, "eyebrow005/eyebrow005.mhclo", "eyebrows", "Eyebrows")
    suit = cg.add_mpfb_asset(bm, "male_casualsuit02/male_casualsuit02.mhclo", "clothes", "Clothes")
    boots = cg.add_mpfb_asset(bm, "shoes01/shoes01.mhclo", "clothes", "Clothes")

    cm.retint_grimy_mpfb_material(
        eyes, tint_rgb=(0.88, 0.88, 0.86), brightness=1.0,
        grime_amount=0.0, roughness_val=0.18, new_name="RaiderA_Eyes", seed=812
    )
    # Dark charcoal-slate scavenger field jacket & trousers with soot/dust grime
    cm.retint_grimy_mpfb_material(
        suit, tint_rgb=(0.15, 0.16, 0.175), brightness=0.92,
        grime_amount=0.38, roughness_val=0.86, new_name="RaiderA_JacketSuit", seed=813
    )
    cm.retint_grimy_mpfb_material(
        boots, tint_rgb=(0.11, 0.095, 0.085), brightness=0.90,
        grime_amount=0.40, roughness_val=0.74, new_name="RaiderA_Boots", seed=814
    )

    # Plant shoe soles at exact Z = 0.000
    dz = cg.plant_soles_on_floor(rig, [bm, eyes, brows, suit, boots])
    print(f"[RAIDER_A] Planted shoe soles dz={dz:+.4f}m")

    # Strip hidden body helpers & clothes-covered body faces; clean single Armature modifier on clothes
    cg.finalize_basemesh(bm, decimate_ratio=0.35)
    cg.clean_skinned_modifiers_and_decimate(eyes, ratio=1.0)
    cg.clean_skinned_modifiers_and_decimate(brows, ratio=1.0)
    cg.clean_skinned_modifiers_and_decimate(suit, ratio=1.0)
    cg.clean_skinned_modifiers_and_decimate(boots, ratio=0.82)

    # 4. Scavenger PBR Materials (100% embedded image-backed Principled BSDF)
    m_red_band = cm.mat_red_armband("RaiderA_RedArmband", base=(0.88, 0.075, 0.055), size=512, seed=820)
    m_scrap_dark = cm.mat_scrap_iron("RaiderA_ScrapDark", base=(0.12, 0.13, 0.145), rust_amt=0.25, rough=0.44, metal=0.82, size=1024, seed=821)
    m_scrap_rust = cm.mat_scrap_iron("RaiderA_ScrapRust", base=(0.17, 0.145, 0.13), rust_amt=0.52, rough=0.54, metal=0.70, size=512, seed=822)
    m_leather = cm.mat_worn_leather("RaiderA_Leather", base=(0.11, 0.082, 0.062), rough=0.70, size=512, seed=823)
    m_hood_cloth = cm.mat_grimy_cloth("RaiderA_HoodCloth", base=(0.085, 0.09, 0.10), rough=0.88, size=512, seed=824)
    m_pouch = cm.mat_grimy_cloth("RaiderA_PouchCanvas", base=(0.14, 0.135, 0.12), rough=0.86, size=512, seed=825)
    m_lens = cm.mat_hostile_lens("RaiderA_GoggleLens", color=(0.96, 0.22, 0.07), strength=1.35, size=256, seed=826)

    # Bone landmarks
    b_head = rig.data.bones["Head"]
    b_spine1 = rig.data.bones["Spine1"]
    b_chest = rig.data.bones["Chest"]
    b_hips = rig.data.bones["Hips"]

    # ---- A. BALACLAVA HOOD + TACTICAL GOGGLES + IMPROVISED RESPIRATOR MASK ----
    balaclava = cg.make_fitted_balaclava_from_head(
        bm, rig, m_hood_cloth, name="RaiderA_Balaclava", open_eyes=True, open_mouth=False, inflate=0.0040
    )

    head_len = (b_head.tail_local - b_head.head_local).length
    eye_z = b_head.head_local.z + head_len * 0.44
    hc = Vector((0.0, b_head.head_local.y, eye_z))

    head_gear_parts = []
    # Tactical goggle frame + strap + dual crimson-amber ballistic lenses
    head_gear_parts.append(cg.make_beveled_box(
        "GoggleFrame", (0.0, hc.y - 0.104, eye_z + 0.004), (0.148, 0.036, 0.046),
        bevel=0.007, segs=2, mat=m_leather
    ))
    for sgn in (-1, 1):
        head_gear_parts.append(cg.make_beveled_box(
            f"GoggleRim_{sgn}", (sgn * 0.038, hc.y - 0.114, eye_z + 0.004), (0.056, 0.022, 0.038),
            rot_deg=(0, 0, -sgn * 6), bevel=0.005, segs=2, mat=m_scrap_dark
        ))
        head_gear_parts.append(cg.make_beveled_box(
            f"GoggleLens_{sgn}", (sgn * 0.038, hc.y - 0.125, eye_z + 0.004), (0.046, 0.008, 0.028),
            rot_deg=(0, 0, -sgn * 6), bevel=0.002, segs=1, mat=m_lens
        ))
    # Elastic goggle strap wrapping around cranium
    head_gear_parts.append(cg.make_cylinder_oriented(
        "GoggleStrap", (0.0, hc.y + 0.006, eye_z + 0.006), (0, 0, 1),
        r1=0.103, length=0.024, segs=20, bevel=0.002, mat=m_leather
    ))

    # Improvised gunmetal ballistic half-mask / respirator over nose & jaw + single angled filter puck on right cheek
    head_gear_parts.append(cg.make_beveled_box(
        "RespiratorBridge", (0.0, hc.y - 0.108, eye_z - 0.048), (0.098, 0.056, 0.068),
        rot_deg=(-14, 0, 0), bevel=0.012, segs=2, mat=m_scrap_dark
    ))
    head_gear_parts.append(cg.make_beveled_box(
        "RespiratorGrill", (0.0, hc.y - 0.134, eye_z - 0.055), (0.052, 0.016, 0.042),
        rot_deg=(-14, 0, 0), bevel=0.004, segs=1, mat=m_scrap_rust
    ))
    # Asymmetric right-cheek respirator filter canister (skirmisher look)
    head_gear_parts.append(cg.make_cylinder_oriented(
        "FilterCanister", (-0.056, hc.y - 0.118, eye_z - 0.064), (-0.55, -0.75, -0.35),
        r1=0.026, length=0.034, segs=14, bevel=0.003, mat=m_scrap_rust
    ))
    mask_goggles = cg.join_and_clean(head_gear_parts, "RaiderA_MaskGoggles", uv_scale=6.0)
    cg.bind_rigid_to_bone(mask_goggles, rig, "Head")

    # ---- B. READABLE RED ARMBANDS ON BOTH UPPER ARMS ----
    cg.make_fitted_red_armband(
        suit, rig, "LeftArm", m_red_band, mat_knot=m_red_band,
        name="RaiderA_RedArmband_L", t0=0.34, t1=0.72, inflate=0.0085, knot_side=1
    )
    cg.make_fitted_red_armband(
        suit, rig, "RightArm", m_red_band, mat_knot=m_red_band,
        name="RaiderA_RedArmband_R", t0=0.22, t1=0.62, inflate=0.0085, knot_side=-1
    )

    # ---- C. ASYMMETRIC SCAVENGER SHOULDER ARMOUR (LEFT PAULDRON ONLY + RIGHT RIFLE PAD) ----
    cg.make_scavenger_pauldron(
        rig, side_sgn=1, mat_plate=m_scrap_dark, mat_trim=m_scrap_rust, mat_strap=m_leather,
        name="RaiderA_LeftPauldron", radius=0.096, tiers=1
    )
    # Slim stitched leather rifle-butt pad on right shoulder (keeps skirmisher silhouette strongly asymmetric!)
    b_rarm = rig.data.bones["RightArm"]
    rpad = cg.make_beveled_box(
        "RaiderA_RightRiflePad", b_rarm.head_local + Vector((0.025, -0.042, 0.022)),
        (0.068, 0.072, 0.042), rot_deg=(12, -18, -10), bevel=0.008, segs=2, mat=m_leather
    )
    cg.box_project_uv(rpad, scale=6.0)
    cg.smooth_by_angle(rpad, 42.0)
    cg.bind_two_bones_blend(
        rpad, rig, "RightShoulder", "RightArm",
        b_rarm.head_local + Vector((0.05, 0, 0.03)), b_rarm.head_local + Vector((-0.04, 0, -0.04))
    )

    # ---- D. MISMATCHED DARK IMPROVISED CHEST PLATE + X-HARNESS + MAG POUCHES + SLIM PACK ----
    cz0, cz1 = b_spine1.head_local.z + 0.015, b_chest.tail_local.z + 0.065
    cx0, cx1, cy0, cy1 = cg.get_z_slice_bounds(suit, cz0, cz1)
    cw = cx1 - cx0
    cd = cy1 - cy0
    ccy = (cy0 + cy1) * 0.5
    ccz = (cz0 + cz1) * 0.5

    torso_parts = []
    # Main curved dark scrap-iron chest plate (angled slightly asymmetrically like bolted salvage!)
    torso_parts.append(cg.make_curved_armor_plate(
        "ScrapChestPlate", (0.008, cy0 - 0.020, ccz + 0.018),
        width=min(0.285, cw * 0.68), height=(cz1 - cz0) * 0.88,
        curve_depth=0.036, thickness=0.009, rot_deg=(4, -4, 0), mat=m_scrap_dark
    ))
    # Secondary mismatched rusted steel reinforce plate bolted over upper-left ribs
    torso_parts.append(cg.make_beveled_box(
        "AuxRibPlate", (0.062, cy0 - 0.028, ccz + 0.052),
        (0.115, 0.014, 0.095), rot_deg=(4, -6, 10), bevel=0.003, segs=1, mat=m_scrap_rust
    ))
    # 4 corner bolt heads on scrap plate
    for bx in (-0.09, 0.10):
        for bz in (-0.07, 0.09):
            torso_parts.append(cg.make_beveled_box(
                f"PlateBolt_{bx}_{bz}", (bx, cy0 - 0.027, ccz + bz),
                (0.012, 0.010, 0.012), bevel=0.002, segs=1, mat=m_scrap_rust
            ))

    # Cross-chest leather/webbing X-straps + shoulder straps + metal buckles
    for sgn in (-1, 1):
        torso_parts.append(cg.make_beveled_box(
            f"DiagChestStrap_{sgn}", (0.0, cy0 - 0.024, ccz + 0.022),
            (0.034, 0.012, 0.31), rot_deg=(3, sgn * 31, 0), bevel=0.003, segs=1, mat=m_leather
        ))
        torso_parts.append(cg.make_beveled_box(
            f"ShoulderWeb_{sgn}", (sgn * 0.102, ccy, cz1 + 0.034),
            (0.044, cd + 0.028, 0.022), bevel=0.005, segs=1, mat=m_leather
        ))
        torso_parts.append(cg.make_beveled_box(
            f"StrapBuckle_{sgn}", (sgn * 0.088, cy0 - 0.026, cz1 - 0.015),
            (0.048, 0.016, 0.026), bevel=0.002, segs=1, mat=m_scrap_rust
        ))
        # Rib tension straps
        torso_parts.append(cg.make_beveled_box(
            f"RibStrap_{sgn}", (sgn * (cw * 0.44 + 0.010), ccy, ccz - 0.035),
            (0.024, cd + 0.026, 0.075), bevel=0.005, segs=1, mat=m_leather
        ))

    # 3x Angled skirmisher rifle mag pouches across lower front harness
    for i, px in enumerate((-0.088, 0.0, 0.088)):
        torso_parts.append(cg.make_beveled_box(
            f"MagPouch_{i}", (px, cy0 - 0.036, ccz - 0.068),
            (0.064, 0.038, 0.115), rot_deg=(0, 8, 0), bevel=0.006, segs=2, mat=m_pouch
        ))
        torso_parts.append(cg.make_beveled_box(
            f"MagStrap_{i}", (px, cy0 - 0.054, ccz - 0.055),
            (0.022, 0.010, 0.085), rot_deg=(0, 8, 0), bevel=0.002, segs=1, mat=m_leather
        ))

    # Compact scavenger backplate + slim sling pack + diagonal scavenged machete/prybar sheath
    torso_parts.append(cg.make_curved_armor_plate(
        "ScrapBackPlate", (0.0, cy1 + 0.018, ccz + 0.015),
        width=min(0.25, cw * 0.60), height=(cz1 - cz0) * 0.80,
        curve_depth=-0.030, thickness=0.008, mat=m_scrap_dark
    ))
    torso_parts.append(cg.make_beveled_box(
        "SkirmisherSlingPack", (0.015, cy1 + 0.062, ccz + 0.005),
        (0.195, 0.078, 0.235), rot_deg=(0, 6, 0), bevel=0.014, segs=2, mat=m_pouch
    ))
    torso_parts.append(cg.make_beveled_box(
        "PackBuckleStrap", (0.015, cy1 + 0.102, ccz + 0.015),
        (0.185, 0.014, 0.028), rot_deg=(0, 6, 0), bevel=0.003, segs=1, mat=m_leather
    ))

    torso_rig = cg.join_and_clean(torso_parts, "RaiderA_TorsoArmour", uv_scale=4.2)
    cg.bind_two_bones_blend(torso_rig, rig, "Spine1", "Chest", (0, 0, cz0), (0, 0, cz0 + 0.12))

    # ---- E. WEBBING GUN BELT & HIP POUCHES ----
    hz = b_hips.head_local.z + 0.070
    hx0, hx1, hy0, hy1 = cg.get_z_slice_bounds(suit, hz - 0.035, hz + 0.035)
    bcy = (hy0 + hy1) * 0.5
    belt_parts = [
        cg.make_beveled_box("GunBelt", (0.0, bcy, hz), ((hx1 - hx0) + 0.032, (hy1 - hy0) + 0.032, 0.052), bevel=0.009, segs=2, mat=m_leather),
        cg.make_beveled_box("BeltBuckle", (0.0, hy0 - 0.022, hz), (0.060, 0.016, 0.046), bevel=0.003, segs=1, mat=m_scrap_rust),
        cg.make_beveled_box("HipUtilityPouch", (hx1 + 0.024, bcy + 0.015, hz - 0.022), (0.052, 0.095, 0.108), bevel=0.008, segs=2, mat=m_pouch),
        cg.make_beveled_box("SidearmPouch", (hx0 - 0.024, bcy - 0.015, hz - 0.028), (0.048, 0.088, 0.118), bevel=0.008, segs=2, mat=m_leather),
        cg.make_beveled_box("RearDumpPouch", (0.0, hy1 + 0.034, hz - 0.020), (0.125, 0.052, 0.105), bevel=0.008, segs=2, mat=m_pouch),
    ]
    belt = cg.join_and_clean(belt_parts, "RaiderA_BeltGear", uv_scale=5.0)
    cg.bind_rigid_to_bone(belt, rig, "Hips")

    # ---- F. LEFT FOREARM BRACER, STRAPPED KNEE GUARDS & GLOVES ----
    cg.make_curved_limb_guard(
        suit, rig, "LeftForeArm", "RaiderA_ForearmBracer_L",
        t0=0.22, t1=0.72, arc_deg=185.0, facing_world=(0.7, -0.7, 0.2),
        thickness=0.006, inflate=0.006, mat_plate=m_scrap_dark, mat_strap=m_leather
    )
    # Strapped dark-steel knee guards on both knees (asymmetric rust vs dark steel!)
    cg.make_curved_limb_guard(
        suit, rig, "LeftLeg", "RaiderA_KneeGuard_L",
        t0=-0.04, t1=0.28, arc_deg=165.0, facing_world=(0.08, -1.0, 0.0),
        thickness=0.008, inflate=0.009, mat_plate=m_scrap_rust, mat_strap=m_leather
    )
    cg.make_curved_limb_guard(
        suit, rig, "RightLeg", "RaiderA_KneeGuard_R",
        t0=-0.04, t1=0.28, arc_deg=165.0, facing_world=(-0.08, -1.0, 0.0),
        thickness=0.008, inflate=0.009, mat_plate=m_scrap_dark, mat_strap=m_leather
    )
    cg.make_fitted_gloves(bm, rig, m_leather, name="RaiderA_Gloves", inflate=0.0024)

    # 5. Append & world-space retarget all 9 contract actions from anim_lib.blend
    cg.append_and_retarget_actions(rig, cg.ANIM_LIB_BLEND, cg.CORE_ACTIONS)

    # 6. Contract verification, save .blend, export GLB, render previews
    cg.verify_character_contract(rig, max_tris=25000)
    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    cg.export_glb(rig, OUT_GLB, cg.CORE_ACTIONS)

    if render_previews:
        cg.render_preview_sheet(rig, OUT_PREVIEW, extra_prefix=OUT_PREVIEW_EXTRA, samples=6)


if __name__ == "__main__":
    build_raider_a(render_previews=True)
