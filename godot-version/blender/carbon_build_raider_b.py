"""Build Raider B (res://assets/characters/raider_b.glb) — Heavy scavenger-faction bruiser.
Visual identity (clearly distinct body, face, and heavy tank silhouette vs Raider A):
- Tall, broad-shouldered, heavily muscular MPFB2 male (~1.85 m, middle-aged African phenotype, heavy brow/jaw)
- Heavy riveted dark-iron welder/riot helmet + bolted steel blast faceplate with glowing crimson-amber eye slit
  + dual angled cheek gas-mask filter canisters + dark armoured neck cowl
- Heavy oil-stained dark olive-charcoal jacket & wide cargo trousers + iron-shod combat boots
- Bulky improvised tank armour: high curved steel neck gorget/collar, multi-layered bolted scrap-iron chest cuirass
  & belly plate, heavy shell bandolier, front groin blast tasset, riveted backplate + scavenged industrial canister rig
- Symmetric DUAL oversized two-tier curved scrap-steel pauldrons on BOTH shoulders
- Extra-wide, 360-degree readable RED ARMBANDS wrapped prominently around BOTH upper arms (LeftArm & RightArm)
- Heavy steel forearm gauntlets (both arms), bolted outer thigh armor plates, and heavy knee-to-shin steel greaves
- Exact 53-bone contract skeleton + all 9 retargeted & ground-planted animations from anim_lib.blend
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

OUT_GLB = "/opt/data/projects/warzone/godot-version/warzone/assets/characters/raider_b.glb"
OUT_BLEND = "/opt/data/projects/warzone/godot-version/blender/carbon_raider_b.blend"
OUT_PREVIEW = "/opt/data/projects/warzone/godot-version/blender/previews/carbon_raider_b.png"
OUT_PREVIEW_EXTRA = "/opt/data/projects/warzone/godot-version/blender/previews/carbon_raider_b"


def build_raider_b(render_previews=True):
    cg.ensure_mpfb_enabled()
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.assetservice import AssetService

    cg.clear_scene()

    # 1. Heavy muscular bruiser body & distinct older rugged face (~1.85 m)
    bm, rig = cg.create_carbon_human(
        macro_overrides={
            "gender": 1.0,
            "age": 0.54,
            "muscle": 0.92,
            "weight": 0.78,
            "height": 0.68,
            "proportions": 0.46,
            "race": {"african": 0.76, "caucasian": 0.14, "asian": 0.10},
        },
        target_height=1.85,
    )

    # 2. Realistic image-based skin (deep weathered tone)
    skin_path = AssetService.find_asset_absolute_path("middleage_african_male/middleage_african_male.mhmat", "skins")
    HumanService.set_character_skin(skin_path, bm, skin_type="GAMEENGINE")
    cm.retint_grimy_mpfb_material(
        bm, tint_rgb=(0.42, 0.30, 0.24), brightness=0.95,
        grime_amount=0.25, roughness_val=0.62, new_name="RaiderB_Skin", seed=901
    )

    # 3. Eyes, heavy eyebrows, bulky heavy jacket/cargo suit & heavy combat boots
    eyes = cg.add_mpfb_asset(bm, "low-poly/low-poly.mhclo", "eyes", "Eyes")
    brows = cg.add_mpfb_asset(bm, "eyebrow009/eyebrow009.mhclo", "eyebrows", "Eyebrows")
    suit = cg.add_mpfb_asset(bm, "male_casualsuit05/male_casualsuit05.mhclo", "clothes", "Clothes")
    boots = cg.add_mpfb_asset(bm, "shoes04/shoes04.mhclo", "clothes", "Clothes")

    cm.retint_grimy_mpfb_material(
        eyes, tint_rgb=(0.88, 0.86, 0.84), brightness=1.0,
        grime_amount=0.0, roughness_val=0.18, new_name="RaiderB_Eyes", seed=902
    )
    # Dark oil-stained olive-soot heavy canvas jacket & trousers (contrasts subtly from Raider A's slate-black)
    cm.retint_grimy_mpfb_material(
        suit, tint_rgb=(0.14, 0.135, 0.115), brightness=0.90,
        grime_amount=0.45, roughness_val=0.87, new_name="RaiderB_HeavySuit", seed=903
    )
    cm.retint_grimy_mpfb_material(
        boots, tint_rgb=(0.095, 0.088, 0.082), brightness=0.88,
        grime_amount=0.45, roughness_val=0.72, new_name="RaiderB_HeavyBoots", seed=904
    )

    # Plant shoe soles at exact Z = 0.000
    dz = cg.plant_soles_on_floor(rig, [bm, eyes, brows, suit, boots])
    print(f"[RAIDER_B] Planted shoe soles dz={dz:+.4f}m")

    # Finalize basemesh & optimize clothes/boots well below 25k triangle budget
    cg.finalize_basemesh(bm, decimate_ratio=0.26)
    cg.clean_skinned_modifiers_and_decimate(eyes, ratio=1.0)
    cg.clean_skinned_modifiers_and_decimate(brows, ratio=1.0)
    cg.clean_skinned_modifiers_and_decimate(suit, ratio=0.64)
    cg.clean_skinned_modifiers_and_decimate(boots, ratio=0.62)

    # 4. Heavy Scavenger PBR Materials (100% embedded image-backed Principled BSDF)
    m_red_band = cm.mat_red_armband("RaiderB_RedArmband", base=(0.89, 0.070, 0.050), size=512, seed=910)
    m_heavy_iron = cm.mat_scrap_iron("RaiderB_HeavyIron", base=(0.115, 0.12, 0.128), rust_amt=0.32, rough=0.42, metal=0.84, size=1024, seed=911)
    m_rusted_plate = cm.mat_scrap_iron("RaiderB_RustedPlate", base=(0.185, 0.135, 0.105), rust_amt=0.62, rough=0.56, metal=0.68, size=1024, seed=912)
    m_leather = cm.mat_worn_leather("RaiderB_HeavyLeather", base=(0.105, 0.075, 0.055), rough=0.72, size=512, seed=913)
    m_cowl = cm.mat_grimy_cloth("RaiderB_CowlCloth", base=(0.08, 0.082, 0.085), rough=0.90, size=512, seed=914)
    m_canvas = cm.mat_grimy_cloth("RaiderB_CanvasPouch", base=(0.16, 0.145, 0.115), rough=0.86, size=512, seed=915)
    m_visor_slit = cm.mat_hostile_lens("RaiderB_VisorSlit", color=(0.98, 0.24, 0.06), strength=1.55, size=256, seed=916)

    b_head = rig.data.bones["Head"]
    b_spine1 = rig.data.bones["Spine1"]
    b_chest = rig.data.bones["Chest"]
    b_hips = rig.data.bones["Hips"]

    # ---- A. DARK NECK COWL + HEAVY WELDER/RIOT IRON HELMET + BLAST VISOR + DUAL FILTER CANISTERS ----
    cg.make_fitted_balaclava_from_head(
        bm, rig, m_cowl, name="RaiderB_NeckCowl", open_eyes=True, open_mouth=False, inflate=0.0042
    )

    head_len = (b_head.tail_local - b_head.head_local).length
    eye_z = b_head.head_local.z + head_len * 0.45
    hc = Vector((0.0, b_head.head_local.y + 0.005, eye_z + 0.015))

    helm_parts = []
    # Heavy welded iron dome shell (wider, squatter, industrial riot/welder silhouette)
    import bmesh
    d_mesh = bpy.data.meshes.new("WelderDome")
    dbm = bmesh.new()
    bmesh.ops.create_uvsphere(dbm, u_segments=22, v_segments=12, radius=1.0)
    to_del = [v for v in dbm.verts if v.co.z < (-0.18 if v.co.y < 0.1 else -0.36)]
    if to_del:
        bmesh.ops.delete(dbm, geom=to_del, context='VERTS')
    for v in dbm.verts:
        v.co.x *= 0.122
        v.co.y *= 0.138
        v.co.z *= 0.124
    dbm.to_mesh(d_mesh)
    dbm.free()
    dome = bpy.data.objects.new("WelderDome", d_mesh)
    bpy.context.collection.objects.link(dome)
    dome.location = hc + Vector((0.0, 0.0, 0.012))
    dome.data.materials.append(m_heavy_iron)
    dsol = dome.modifiers.new("Solidify", 'SOLIDIFY')
    dsol.thickness = 0.011
    dsol.offset = 1.0
    bpy.ops.object.select_all(action='DESELECT')
    dome.select_set(True)
    bpy.context.view_layer.objects.active = dome
    bpy.ops.object.modifier_apply(modifier=dsol.name)
    helm_parts.append(dome)

    # Welded steel mohawk/reinforcement crest along top of helmet
    helm_parts.append(cg.make_beveled_box(
        "HelmCrest", hc + Vector((0.0, 0.005, 0.132)), (0.042, 0.195, 0.022),
        bevel=0.004, segs=1, mat=m_rusted_plate
    ))

    # Heavy hinged steel welder/blast faceplate with narrow glowing crimson-amber visor slit!
    helm_parts.append(cg.make_curved_armor_plate(
        "WelderFaceplate", (0.0, hc.y - 0.118, eye_z - 0.022),
        width=0.195, height=0.148, curve_depth=0.045, thickness=0.010,
        segs_x=6, segs_z=3, mat=m_rusted_plate
    ))
    # Armoured visor brow hood & glowing hostile slit
    helm_parts.append(cg.make_beveled_box(
        "VisorFrame", (0.0, hc.y - 0.126, eye_z + 0.006), (0.148, 0.026, 0.036),
        bevel=0.004, segs=1, mat=m_heavy_iron
    ))
    helm_parts.append(cg.make_beveled_box(
        "VisorGlowSlit", (0.0, hc.y - 0.136, eye_z + 0.005), (0.124, 0.010, 0.015),
        bevel=0.002, segs=1, mat=m_visor_slit
    ))
    # Side hinge bolts & dual angled jaw respirator canisters
    for sgn in (-1, 1):
        helm_parts.append(cg.make_cylinder_oriented(
            f"VisorHinge_{sgn}", (sgn * 0.116, hc.y - 0.025, eye_z + 0.012), (1, 0, 0),
            r1=0.022, length=0.022, segs=12, bevel=0.002, mat=m_heavy_iron
        ))
        helm_parts.append(cg.make_cylinder_oriented(
            f"JawCanister_{sgn}", (sgn * 0.068, hc.y - 0.118, eye_z - 0.076),
            (sgn * 0.55, -0.72, -0.40), r1=0.030, length=0.042, segs=14, bevel=0.003, mat=m_heavy_iron
        ))
        helm_parts.append(cg.make_cylinder_oriented(
            f"CanisterCap_{sgn}", (sgn * 0.080, hc.y - 0.134, eye_z - 0.085),
            (sgn * 0.55, -0.72, -0.40), r1=0.024, length=0.012, segs=12, bevel=0.002, mat=m_rusted_plate
        ))

    helmet = cg.join_and_clean(helm_parts, "RaiderB_WelderHelmet", uv_scale=4.5)
    cg.bind_rigid_to_bone(helmet, rig, "Head")

    # ---- B. PROMINENT WIDE RED ARMBANDS ON BOTH UPPER ARMS (CLEAR BELOW 2-TIER PAULDRONS) ----
    cg.make_fitted_red_armband(
        suit, rig, "LeftArm", m_red_band, mat_knot=m_red_band,
        name="RaiderB_RedArmband_L", t0=0.46, t1=0.86, inflate=0.0095, knot_side=1
    )
    cg.make_fitted_red_armband(
        suit, rig, "RightArm", m_red_band, mat_knot=m_red_band,
        name="RaiderB_RedArmband_R", t0=0.46, t1=0.86, inflate=0.0095, knot_side=-1
    )

    # ---- C. DUAL OVERSIZED TWO-TIER SCRAP PAULDRONS ON BOTH SHOULDERS ----
    cg.make_scavenger_pauldron(
        rig, side_sgn=1, mat_plate=m_heavy_iron, mat_trim=m_rusted_plate, mat_strap=m_leather,
        name="RaiderB_Pauldron_L", radius=0.114, tiers=2
    )
    cg.make_scavenger_pauldron(
        rig, side_sgn=-1, mat_plate=m_rusted_plate, mat_trim=m_heavy_iron, mat_strap=m_leather,
        name="RaiderB_Pauldron_R", radius=0.114, tiers=2
    )

    # ---- D. BULKY MULTI-PLATE SCRAP CUIRASS + HIGH GORGET COLLAR + BANDOLIER + HEAVY BACK RIG ----
    cz0, cz1 = b_spine1.head_local.z + 0.005, b_chest.tail_local.z + 0.075
    cx0, cx1, cy0, cy1 = cg.get_z_slice_bounds(suit, cz0, cz1)
    cw = cx1 - cx0
    cd = cy1 - cy0
    ccy = (cy0 + cy1) * 0.5
    ccz = (cz0 + cz1) * 0.5

    cuirass_parts = []
    # High armored steel neck gorget / blast collar (unmistakable heavy bruiser silhouette!)
    cuirass_parts.append(cg.make_curved_armor_plate(
        "FrontGorget", (0.0, cy0 - 0.010, cz1 + 0.048),
        width=0.255, height=0.082, curve_depth=0.065, thickness=0.010,
        rot_deg=(-12, 0, 0), segs_x=8, segs_z=2, mat=m_heavy_iron
    ))
    cuirass_parts.append(cg.make_curved_armor_plate(
        "BackGorget", (0.0, cy1 + 0.015, cz1 + 0.052),
        width=0.265, height=0.088, curve_depth=-0.060, thickness=0.010,
        rot_deg=(10, 0, 0), segs_x=8, segs_z=2, mat=m_rusted_plate
    ))

    # Heavy upper scrap breastplate + overlapping bolted lower belly plate
    cuirass_parts.append(cg.make_curved_armor_plate(
        "HeavyBreastPlate", (0.0, cy0 - 0.025, ccz + 0.045),
        width=min(0.355, cw * 0.78), height=(cz1 - cz0) * 0.65,
        curve_depth=0.046, thickness=0.013, mat=m_heavy_iron
    ))
    cuirass_parts.append(cg.make_curved_armor_plate(
        "BellyBlastPlate", (0.0, cy0 - 0.020, ccz - 0.075),
        width=min(0.315, cw * 0.70), height=(cz1 - cz0) * 0.48,
        curve_depth=0.038, thickness=0.011, mat=m_rusted_plate
    ))
    # Welded cross-brace bar & heavy bolt heads across chest cuirass
    cuirass_parts.append(cg.make_beveled_box(
        "ChestWeldBar", (0.0, cy0 - 0.035, ccz + 0.055), (0.24, 0.014, 0.028),
        rot_deg=(0, -8, 0), bevel=0.003, segs=1, mat=m_rusted_plate
    ))

    # Thick shoulder yokes & rib wrap plates
    for sgn in (-1, 1):
        cuirass_parts.append(cg.make_beveled_box(
            f"HeavyYoke_{sgn}", (sgn * 0.122, ccy, cz1 + 0.038),
            (0.076, cd + 0.042, 0.034), bevel=0.008, segs=2, mat=m_leather
        ))
        cuirass_parts.append(cg.make_beveled_box(
            f"SideRibPlate_{sgn}", (sgn * (cw * 0.46 + 0.016), ccy, ccz - 0.025),
            (0.032, cd * 0.78, 0.155), bevel=0.007, segs=2, mat=m_heavy_iron
        ))

    # Diagonal heavy ammo bandolier + 4 chunky ammo canisters/pouches across chest & belly
    cuirass_parts.append(cg.make_beveled_box(
        "HeavyBandolier", (0.0, cy0 - 0.036, ccz + 0.020),
        (0.052, 0.016, 0.36), rot_deg=(3, -32, 0), bevel=0.004, segs=1, mat=m_leather
    ))
    for bi in range(4):
        u_b = (bi - 1.5) * 0.068
        cuirass_parts.append(cg.make_cylinder_oriented(
            f"BandolierShell_{bi}", (-u_b * 0.85, cy0 - 0.048, ccz + 0.020 + u_b * 1.25),
            (0.85, 0.0, 0.52), r1=0.016, length=0.062, segs=10, bevel=0.002, mat=m_rusted_plate
        ))
    for i, px in enumerate((-0.105, 0.0, 0.105)):
        cuirass_parts.append(cg.make_beveled_box(
            f"HeavyMagBox_{i}", (px, cy0 - 0.038, ccz - 0.082),
            (0.078, 0.046, 0.122), bevel=0.007, segs=2, mat=m_canvas
        ))

    # Heavy riveted backplate + scavenged industrial cylinder tank + heavy scrap pack
    cuirass_parts.append(cg.make_curved_armor_plate(
        "HeavyBackPlate", (0.0, cy1 + 0.024, ccz + 0.015),
        width=min(0.325, cw * 0.72), height=(cz1 - cz0) * 0.90,
        curve_depth=-0.040, thickness=0.012, mat=m_heavy_iron
    ))
    cuirass_parts.append(cg.make_beveled_box(
        "BruiserScrapPack", (-0.045, cy1 + 0.072, ccz + 0.005),
        (0.185, 0.095, 0.275), bevel=0.014, segs=2, mat=m_canvas
    ))
    cuirass_parts.append(cg.make_cylinder_oriented(
        "ScavengedTank", (0.095, cy1 + 0.076, ccz + 0.015), (0, 0, 1),
        r1=0.050, length=0.295, segs=14, bevel=0.006, mat=m_rusted_plate
    ))
    cuirass_parts.append(cg.make_beveled_box(
        "TankStrap", (0.025, cy1 + 0.078, ccz + 0.020),
        (0.285, 0.105, 0.032), bevel=0.004, segs=1, mat=m_leather
    ))

    cuirass = cg.join_and_clean(cuirass_parts, "RaiderB_HeavyCuirass", uv_scale=3.8)
    cg.bind_two_bones_blend(cuirass, rig, "Spine1", "Chest", (0, 0, cz0), (0, 0, cz0 + 0.13))

    # ---- E. HEAVY WAR BELT + GROIN BLAST TASSET + HIP PLATES ----
    hz = b_hips.head_local.z + 0.068
    hx0, hx1, hy0, hy1 = cg.get_z_slice_bounds(suit, hz - 0.04, hz + 0.04)
    bcy = (hy0 + hy1) * 0.5
    belt_parts = [
        cg.make_beveled_box("HeavyBelt", (0.0, bcy, hz), ((hx1 - hx0) + 0.042, (hy1 - hy0) + 0.042, 0.066), bevel=0.010, segs=2, mat=m_leather),
        cg.make_beveled_box("IronBuckle", (0.0, hy0 - 0.026, hz), (0.082, 0.020, 0.058), bevel=0.004, segs=1, mat=m_rusted_plate),
        # Armored groin blast flap / tasset
        cg.make_curved_armor_plate(
            "GroinTasset", (0.0, hy0 - 0.022, hz - 0.095),
            width=0.175, height=0.145, curve_depth=0.022, thickness=0.009,
            segs_x=5, segs_z=3, mat=m_heavy_iron
        ),
        cg.make_beveled_box("HipAmmoBox_L", (hx1 + 0.030, bcy + 0.01, hz - 0.025), (0.062, 0.115, 0.125), bevel=0.008, segs=2, mat=m_canvas),
        cg.make_beveled_box("HipAmmoBox_R", (hx0 - 0.030, bcy + 0.01, hz - 0.025), (0.062, 0.115, 0.125), bevel=0.008, segs=2, mat=m_canvas),
    ]
    belt = cg.join_and_clean(belt_parts, "RaiderB_BeltTasset", uv_scale=4.5)
    cg.bind_rigid_to_bone(belt, rig, "Hips")

    # ---- F. DUAL STEEL FOREARM GAUNTLETS, OUTER THIGH PLATES, HEAVY SHIN GREAVES & GLOVES ----
    cg.make_curved_limb_guard(
        suit, rig, "LeftForeArm", "RaiderB_Gauntlet_L",
        t0=0.18, t1=0.78, arc_deg=210.0, facing_world=(0.75, -0.65, 0.15),
        thickness=0.008, inflate=0.007, mat_plate=m_heavy_iron, mat_strap=m_leather
    )
    cg.make_curved_limb_guard(
        suit, rig, "RightForeArm", "RaiderB_Gauntlet_R",
        t0=0.18, t1=0.78, arc_deg=210.0, facing_world=(-0.75, -0.65, 0.15),
        thickness=0.008, inflate=0.007, mat_plate=m_rusted_plate, mat_strap=m_leather
    )
    # Bolted outer thigh plates
    cg.make_curved_limb_guard(
        suit, rig, "LeftUpLeg", "RaiderB_ThighPlate_L",
        t0=0.25, t1=0.72, arc_deg=145.0, facing_world=(0.85, -0.50, 0.0),
        thickness=0.009, inflate=0.009, mat_plate=m_rusted_plate, mat_strap=m_leather
    )
    cg.make_curved_limb_guard(
        suit, rig, "RightUpLeg", "RaiderB_ThighPlate_R",
        t0=0.25, t1=0.72, arc_deg=145.0, facing_world=(-0.85, -0.50, 0.0),
        thickness=0.009, inflate=0.009, mat_plate=m_heavy_iron, mat_strap=m_leather
    )
    # Heavy industrial knee-to-shin steel greaves
    cg.make_curved_limb_guard(
        suit, rig, "LeftLeg", "RaiderB_ShinGreave_L",
        t0=-0.04, t1=0.62, arc_deg=185.0, facing_world=(0.10, -1.0, 0.0),
        thickness=0.010, inflate=0.010, mat_plate=m_heavy_iron, mat_strap=m_leather
    )
    cg.make_curved_limb_guard(
        suit, rig, "RightLeg", "RaiderB_ShinGreave_R",
        t0=-0.04, t1=0.62, arc_deg=185.0, facing_world=(-0.10, -1.0, 0.0),
        thickness=0.010, inflate=0.010, mat_plate=m_rusted_plate, mat_strap=m_leather
    )
    cg.make_fitted_gloves(bm, rig, m_leather, name="RaiderB_Gloves", inflate=0.0026)

    # 5. Append & world-space retarget + ground-plant all 9 contract actions from anim_lib.blend
    cg.append_and_retarget_actions(rig, cg.ANIM_LIB_BLEND, cg.CORE_ACTIONS)

    # 6. Contract verification, save .blend, export GLB, render previews
    cg.verify_character_contract(rig, max_tris=25000)
    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    cg.export_glb(rig, OUT_GLB, cg.CORE_ACTIONS)

    if render_previews:
        cg.render_preview_sheet(rig, OUT_PREVIEW, extra_prefix=OUT_PREVIEW_EXTRA, samples=6)


if __name__ == "__main__":
    build_raider_b(render_previews=True)
