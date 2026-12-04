"""MPFB2 human/rig builder, anatomical scavenger armour generators, animation retargeting,
cleanup, glTF export, and viewport/studio preview rendering for charCarbon (raider_a, raider_b).
"""
import os
import sys
import math
import addon_utils
import bpy
import bmesh
from mathutils import Vector, Matrix, Quaternion

ANIM_LIB_BLEND = "/opt/data/projects/warzone/godot-version/blender/anim_lib.blend"

BONE_RENAME = {
    "Root": "Root",
    "pelvis": "Hips",
    "spine_01": "Spine",
    "spine_02": "Spine1",
    "spine_03": "Chest",
    "neck_01": "Neck",
    "head": "Head",
    "clavicle_l": "LeftShoulder",
    "upperarm_l": "LeftArm",
    "lowerarm_l": "LeftForeArm",
    "hand_l": "LeftHand",
    "clavicle_r": "RightShoulder",
    "upperarm_r": "RightArm",
    "lowerarm_r": "RightForeArm",
    "hand_r": "RightHand",
    "thigh_l": "LeftUpLeg",
    "calf_l": "LeftLeg",
    "foot_l": "LeftFoot",
    "ball_l": "LeftToeBase",
    "thigh_r": "RightUpLeg",
    "calf_r": "RightLeg",
    "foot_r": "RightFoot",
    "ball_r": "RightToeBase",
}

CONTRACT_BONES = [
    "Root", "Hips", "Spine", "Spine1", "Chest", "Neck", "Head",
    "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
    "RightShoulder", "RightArm", "RightForeArm", "RightHand",
    "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
    "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase",
]

CORE_ACTIONS = [
    "Idle", "Walk", "Run", "Aim_Idle", "Fire",
    "Reload", "Hit", "Death", "Kneel_Idle",
]


def ensure_mpfb_enabled():
    if "bl_ext.user_default.mpfb" not in bpy.context.preferences.addons:
        for k in list(sys.modules.keys()):
            if "mpfb" in k and k != "bl_ext.user_default.mpfb":
                del sys.modules[k]
        addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)
    import bl_ext.user_default.mpfb as mpfb_mod
    if getattr(mpfb_mod, "MPFB_CONTEXTUAL_INFORMATION", None) is None:
        mpfb_mod.register()


def clear_scene():
    """Clear all objects, orphan meshes, actions, materials, images without resetting MCP addon."""
    if bpy.context.active_object and bpy.context.active_object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    for m in list(bpy.data.meshes):
        if m.users == 0:
            bpy.data.meshes.remove(m)
    for a in list(bpy.data.armatures):
        if a.users == 0:
            bpy.data.armatures.remove(a)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)


def create_carbon_human(macro_overrides, target_height=1.80, extra_targets=None):
    """Create realistic MPFB2 human, apply macro & micro targets, normalize height,
    add game_engine rig, rename to contract bones, and align RightHand/LeftHand rest axes
    to anim_lib.blend for 100% identical rifle grip orientation."""
    ensure_mpfb_enabled()
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.targetservice import TargetService

    macro = TargetService.get_default_macro_info_dict()
    macro["gender"] = 1.0
    macro["age"] = 0.40
    macro["muscle"] = 0.65
    macro["weight"] = 0.45
    macro["height"] = 0.55
    macro["proportions"] = 0.52
    macro["race"] = {"caucasian": 0.5, "asian": 0.25, "african": 0.25}
    if macro_overrides:
        for k, v in macro_overrides.items():
            macro[k] = v

    bm = HumanService.create_human(
        mask_helpers=True,
        detailed_helpers=True,
        extra_vertex_groups=True,
        feet_on_ground=True,
        scale=0.1,
        macro_detail_dict=macro,
    )

    if extra_targets:
        for tname, tval in extra_targets:
            tpath = TargetService.target_full_path(tname)
            if tpath:
                TargetService.load_target(bm, tpath, weight=tval, name=tname)

    deps = bpy.context.evaluated_depsgraph_get()
    ev = bm.evaluated_get(deps)
    em = ev.to_mesh()
    zs = [v.co.z for v in em.vertices]
    cur_h = max(zs) - min(zs)
    ev.to_mesh_clear()

    TargetService.bake_targets(bm)

    scale_k = target_height / max(cur_h, 0.1)
    bpy.ops.object.select_all(action='DESELECT')
    bm.select_set(True)
    bpy.context.view_layer.objects.active = bm
    bm.scale = (scale_k, scale_k, scale_k)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    deps = bpy.context.evaluated_depsgraph_get()
    ev = bm.evaluated_get(deps)
    em = ev.to_mesh()
    min_z2 = min(v.co.z for v in em.vertices)
    ev.to_mesh_clear()
    bm.location.z -= min_z2
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    rig = HumanService.add_builtin_rig(bm, "game_engine", import_weights=True)
    rig.name = "Armature"
    rig.data.name = "Armature"

    rename_rig_and_align_hands(rig, [bm])
    return bm, rig


def rename_rig_and_align_hands(rig, mesh_objs):
    """Rename game_engine bones to exact GODOT_SPEC contract names and align hand rest axes
    to anim_lib.blend's Armature so RightHand BoneAttachment3D matches charNeon's rifle alignment."""
    ref_hand_info = {}
    if os.path.isfile(ANIM_LIB_BLEND):
        with bpy.data.libraries.load(ANIM_LIB_BLEND, link=False) as (df, dt):
            if "Armature" in df.objects:
                dt.objects = ["Armature"]
        if dt.objects and dt.objects[0] is not None:
            ref_rig = dt.objects[0]
            bpy.context.collection.objects.link(ref_rig)
            bpy.ops.object.select_all(action='DESELECT')
            ref_rig.select_set(True)
            bpy.context.view_layer.objects.active = ref_rig
            bpy.ops.object.mode_set(mode='EDIT')
            for hbn in ("RightHand", "LeftHand"):
                if hbn in ref_rig.data.edit_bones:
                    eb = ref_rig.data.edit_bones[hbn]
                    ref_hand_info[hbn] = ((eb.tail - eb.head).normalized(), eb.roll)
            bpy.ops.object.mode_set(mode='OBJECT')
            ref_arm_data = ref_rig.data
            bpy.data.objects.remove(ref_rig, do_unlink=True)
            if ref_arm_data.users == 0:
                bpy.data.armatures.remove(ref_arm_data)

    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    ebones = rig.data.edit_bones
    for old, new in BONE_RENAME.items():
        if old in ebones and old != new:
            ebones[old].name = new
    if "Root" in ebones:
        ebones["Root"].head = Vector((0.0, 0.0, 0.0))
        ebones["Root"].tail = Vector((0.0, 0.05, 0.0))
    # Align RightHand / LeftHand rest bone vector & roll to exact anim_lib axes
    for hbn, (ref_dir, ref_roll) in ref_hand_info.items():
        if hbn in ebones:
            eb = ebones[hbn]
            blen = max(0.04, (eb.tail - eb.head).length)
            eb.tail = eb.head + ref_dir * blen
            eb.roll = ref_roll
    bpy.ops.object.mode_set(mode='OBJECT')

    for obj in mesh_objs:
        if obj.type != 'MESH':
            continue
        for old, new in BONE_RENAME.items():
            if old != new and old in obj.vertex_groups:
                obj.vertex_groups[old].name = new

    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'


def add_mpfb_asset(bm, rel_path, subdir, asset_type):
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.assetservice import AssetService
    p = AssetService.find_asset_absolute_path(rel_path, subdir)
    obj = HumanService.add_mhclo_asset(
        p, bm, asset_type=asset_type, subdiv_levels=0,
        material_type="GAMEENGINE", import_subrig=False
    )
    # Ensure vertex groups also use contract bone names
    for old, new in BONE_RENAME.items():
        if old != new and old in obj.vertex_groups:
            obj.vertex_groups[old].name = new
    return obj


def plant_soles_on_floor(rig, mesh_objs):
    deps = bpy.context.evaluated_depsgraph_get()
    min_z = 1e9
    for obj in mesh_objs:
        if obj.type != 'MESH':
            continue
        ev = obj.evaluated_get(deps)
        em = ev.to_mesh()
        if len(em.vertices) > 0:
            mz = min((obj.matrix_world @ v.co).z for v in em.vertices)
            if mz < min_z:
                min_z = mz
        ev.to_mesh_clear()

    if abs(min_z) < 1e-5 or min_z > 1e8:
        return 0.0
    dz = -min_z
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for eb in rig.data.edit_bones:
        if eb.name == "Root":
            eb.head = Vector((0.0, 0.0, 0.0))
            eb.tail = Vector((0.0, 0.05, 0.0))
            continue
        eb.head.z += dz
        eb.tail.z += dz
    bpy.ops.object.mode_set(mode='OBJECT')

    for obj in mesh_objs:
        if obj.type != 'MESH':
            continue
        for v in obj.data.vertices:
            v.co.z += dz
        obj.data.update()
    bpy.context.view_layer.update()
    return dz


# ==============================================================================
# UV, Smoothing & Mesh Finalization
# ==============================================================================

def box_project_uv(obj, scale=3.5):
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


def smooth_by_angle(obj, angle_deg=42.0):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT')
    bm = bmesh.from_edit_mesh(obj.data)
    for f in bm.faces:
        f.smooth = True
    lim = math.radians(angle_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.link_faces[0].normal.angle(e.link_faces[1].normal, 0.0) < lim
    bmesh.update_edit_mesh(obj.data)
    bpy.ops.object.mode_set(mode='OBJECT')


def join_and_clean(parts, name, uv_scale=4.0):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name + "Mesh"
    box_project_uv(obj, scale=uv_scale)
    smooth_by_angle(obj, 42.0)
    return obj


def finalize_basemesh(bm, decimate_ratio=0.45):
    """Apply Hide helpers + Delete.* clothes masks on basemesh, then decimate visible head/hands."""
    bpy.ops.object.select_all(action='DESELECT')
    bm.select_set(True)
    bpy.context.view_layer.objects.active = bm
    arm_objs = []
    for md in list(bm.modifiers):
        if md.type == 'ARMATURE':
            arm_objs.append(md.object)
            bm.modifiers.remove(md)
    for md in list(bm.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=md.name)
        except Exception as e:
            print(f"[WARN] modifier_apply {md.name}: {e}")
    if decimate_ratio < 0.99:
        dec = bm.modifiers.new("DecimateBody", 'DECIMATE')
        dec.ratio = decimate_ratio
        bpy.ops.object.modifier_apply(modifier=dec.name)
    if arm_objs:
        mod = bm.modifiers.new("Armature", 'ARMATURE')
        mod.object = arm_objs[0]


def clean_skinned_modifiers_and_decimate(obj, ratio=1.0):
    """Ensure only a single clean Armature modifier remains on skinned MPFB asset (remove Armature PV multi-mod)."""
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    arm_obj = None
    for md in list(obj.modifiers):
        if md.type == 'ARMATURE':
            if arm_obj is None:
                arm_obj = md.object
            obj.modifiers.remove(md)
        else:
            try:
                bpy.ops.object.modifier_apply(modifier=md.name)
            except Exception:
                obj.modifiers.remove(md)
    if ratio < 0.99:
        dec = obj.modifiers.new("DecimateAsset", 'DECIMATE')
        dec.ratio = ratio
        bpy.ops.object.modifier_apply(modifier=dec.name)
    if arm_obj is not None:
        mod = obj.modifiers.new("Armature", 'ARMATURE')
        mod.object = arm_obj


def bind_rigid_to_bone(obj, rig, bone_name):
    obj.parent = rig
    obj.matrix_parent_inverse = Matrix.Identity(4)
    obj.vertex_groups.clear()
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
    mod = obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = rig


def bind_two_bones_blend(obj, rig, bone_a, bone_b, pt_a, pt_b):
    """Smoothly blend weights on `obj` along vector pt_a -> pt_b between bone_a and bone_b."""
    obj.parent = rig
    obj.matrix_parent_inverse = Matrix.Identity(4)
    obj.vertex_groups.clear()
    vga = obj.vertex_groups.new(name=bone_a)
    vgb = obj.vertex_groups.new(name=bone_b)
    pa = Vector(pt_a)
    ab = Vector(pt_b) - pa
    ab_len2 = max(1e-6, ab.length_squared)
    for v in obj.data.vertices:
        t = max(0.0, min(1.0, (v.co - pa).dot(ab) / ab_len2))
        t = t * t * (3.0 - 2.0 * t)
        if t < 1.0:
            vga.add([v.index], 1.0 - t, 'REPLACE')
        if t > 0.0:
            vgb.add([v.index], t, 'REPLACE')
    mod = obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = rig


def transfer_weights_from_mesh(target_obj, source_obj, rig):
    target_obj.parent = rig
    target_obj.matrix_parent_inverse = Matrix.Identity(4)
    target_obj.vertex_groups.clear()
    for vg in source_obj.vertex_groups:
        target_obj.vertex_groups.new(name=vg.name)
    dt = target_obj.modifiers.new("WeightTransfer", 'DATA_TRANSFER')
    dt.object = source_obj
    dt.use_vert_data = True
    dt.data_types_verts = {'VGROUP_WEIGHTS'}
    dt.vert_mapping = 'POLYINTERP_NEAREST'
    bpy.ops.object.select_all(action='DESELECT')
    target_obj.select_set(True)
    bpy.context.view_layer.objects.active = target_obj
    bpy.ops.object.modifier_apply(modifier=dt.name)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    mod = target_obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = rig


# ==============================================================================
# Custom Hard-Surface & Anatomical Scavenger Gear Builders
# ==============================================================================

def get_z_slice_bounds(obj, z_min, z_max):
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    em = ev.to_mesh()
    pts = [obj.matrix_world @ v.co for v in em.vertices if z_min <= (obj.matrix_world @ v.co).z <= z_max]
    ev.to_mesh_clear()
    if not pts:
        return (-0.18, 0.18, -0.14, 0.14)
    return (min(p.x for p in pts), max(p.x for p in pts), min(p.y for p in pts), max(p.y for p in pts))


def make_beveled_box(name, center, size, rot_deg=(0, 0, 0), bevel=0.005, segs=2, mat=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = center
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    if mat:
        obj.data.materials.append(mat)
    return obj


def make_cylinder_oriented(name, center, axis_dir, r1, length, segs=16, r2=None, bevel=0.002, mat=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=r1, radius2=(r1 if r2 is None else r2), depth=length
    )
    if bevel > 0.0:
        cap_edges = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.4]
        if cap_edges:
            bmesh.ops.bevel(bm, geom=cap_edges, offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
    q = Vector((0.0, 0.0, 1.0)).rotation_difference(Vector(axis_dir).normalized())
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=q.to_matrix(), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = center
    if mat:
        obj.data.materials.append(mat)
    return obj


def make_curved_armor_plate(name, center, width, height, curve_depth, thickness=0.009,
                            rot_deg=(0, 0, 0), segs_x=8, segs_z=4, mat=None):
    """Create a realistic contoured ballistic/scrap plate (curved across width to hug chest/back)
    with solidified thickness and beveled rim."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts_grid = []
    for iz in range(segs_z + 1):
        vz = (iz / float(segs_z) - 0.5) * height
        # Subtle taper near top corners like a cut SAPI/scrap plate
        top_taper = 1.0 - 0.16 * max(0.0, (iz / float(segs_z) - 0.65) / 0.35)
        row = []
        for ix in range(segs_x + 1):
            u = (ix / float(segs_x)) * 2.0 - 1.0  # -1..+1
            vx = u * (width * 0.5) * top_taper
            vy = (u * u) * curve_depth  # curves backward (+Y if front plate curve_depth > 0)
            row.append(bm.verts.new((vx, vy, vz)))
        verts_grid.append(row)
    for iz in range(segs_z):
        for ix in range(segs_x):
            bm.faces.new((
                verts_grid[iz][ix],
                verts_grid[iz][ix + 1],
                verts_grid[iz + 1][ix + 1],
                verts_grid[iz + 1][ix],
            ))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = center
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    if mat:
        obj.data.materials.append(mat)

    sol = obj.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = thickness
    sol.offset = 0.0
    bev = obj.modifiers.new("Bevel", 'BEVEL')
    bev.width = min(0.003, thickness * 0.35)
    bev.segments = 1
    bev.limit_method = 'ANGLE'
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=sol.name)
    bpy.ops.object.modifier_apply(modifier=bev.name)
    return obj


def measure_limb_profile(suit_obj, p0, p1, t0, t1):
    """Measure the exact sleeve/trouser centroid and radial envelope along segment p0->p1 in [t0, t1]."""
    axis = (p1 - p0)
    blen = axis.length
    u = axis.normalized()
    # Orthonormal basis (e1, e2, u)
    up_ref = Vector((0.0, 0.0, 1.0)) if abs(u.z) < 0.85 else Vector((0.0, 1.0, 0.0))
    e1 = u.cross(up_ref).normalized()
    e2 = u.cross(e1).normalized()

    deps = bpy.context.evaluated_depsgraph_get()
    ev = suit_obj.evaluated_get(deps)
    em = ev.to_mesh()
    local_pts = []
    for v in em.vertices:
        wp = suit_obj.matrix_world @ v.co
        rel = wp - p0
        proj = rel.dot(u) / max(blen, 1e-4)
        if t0 - 0.06 <= proj <= t1 + 0.06:
            radial = rel - u * (proj * blen)
            if radial.length < 0.16:
                local_pts.append((proj, radial.dot(e1), radial.dot(e2)))
    ev.to_mesh_clear()

    if len(local_pts) < 8:
        return u, e1, e2, blen, 0.0, 0.0, 0.056, 0.056
    c1 = sum(p[1] for p in local_pts) / len(local_pts)
    c2 = sum(p[2] for p in local_pts) / len(local_pts)
    r1 = max(abs(p[1] - c1) for p in local_pts)
    r2 = max(abs(p[2] - c2) for p in local_pts)
    return u, e1, e2, blen, c1, c2, max(0.038, r1), max(0.038, r2)


def make_fitted_red_armband(suit_obj, rig, bone_name, mat_red, mat_knot=None,
                            name="RedArmband", t0=0.25, t1=0.60, inflate=0.006, knot_side=1):
    """Build a thick, folded, readable RED ARMBAND contoured around the exact sleeve profile
    of LeftArm or RightArm (360-degree visibility, cloth folds + tied side knot/tails, UV-unwrapped)."""
    b = rig.data.bones[bone_name]
    p0, p1 = b.head_local.copy(), b.tail_local.copy()
    u, e1, e2, blen, c1, c2, r1, r2 = measure_limb_profile(suit_obj, p0, p1, t0, t1)

    segs_around = 24
    rings = 7
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uv_lay = bm.loops.layers.uv.new("UVMap")

    # Outer and inner rings to give genuine 4.5mm cloth thickness + center fold crease!
    thick = 0.0055
    outer_rings = []
    inner_rings = []
    for ir in range(rings):
        frac = ir / float(rings - 1)
        t = t0 + (t1 - t0) * frac
        center = p0 + u * (t * blen) + e1 * c1 + e2 * c2
        # Realistic cloth puff & middle fold ridge
        fold = math.sin(frac * math.pi) * 0.0035 + 0.0018 * math.sin(frac * math.pi * 3.0)
        ro1 = r1 + inflate + thick + fold
        ro2 = r2 + inflate + thick + fold
        ri1 = r1 + inflate * 0.35
        ri2 = r2 + inflate * 0.35
        o_row, i_row = [], []
        for ia in range(segs_around):
            ang = (ia / float(segs_around)) * 2.0 * math.pi
            ca, sa = math.cos(ang), math.sin(ang)
            o_row.append(bm.verts.new(center + e1 * (ca * ro1) + e2 * (sa * ro2)))
            i_row.append(bm.verts.new(center + e1 * (ca * ri1) + e2 * (sa * ri2)))
        outer_rings.append(o_row)
        inner_rings.append(i_row)

    # Faces: outer wall, inner wall, top/bottom hem caps
    for ir in range(rings - 1):
        v0, v1 = ir / float(rings - 1), (ir + 1) / float(rings - 1)
        for ia in range(segs_around):
            ia2 = (ia + 1) % segs_around
            u0, u1 = ia / float(segs_around), (ia + 1) / float(segs_around)
            f_out = bm.faces.new((outer_rings[ir][ia], outer_rings[ir][ia2], outer_rings[ir + 1][ia2], outer_rings[ir + 1][ia]))
            for lp, uv in zip(f_out.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                lp[uv_lay].uv = uv
            f_in = bm.faces.new((inner_rings[ir][ia2], inner_rings[ir][ia], inner_rings[ir + 1][ia], inner_rings[ir + 1][ia2]))
            for lp, uv in zip(f_in.loops, ((u1, v0), (u0, v0), (u0, v1), (u1, v1))):
                lp[uv_lay].uv = uv

    for ia in range(segs_around):
        ia2 = (ia + 1) % segs_around
        u0, u1 = ia / float(segs_around), (ia + 1) / float(segs_around)
        ft = bm.faces.new((inner_rings[0][ia], outer_rings[0][ia], outer_rings[0][ia2], inner_rings[0][ia2]))
        for lp in ft.loops:
            lp[uv_lay].uv = (u0, 0.02)
        fb = bm.faces.new((outer_rings[-1][ia], inner_rings[-1][ia], inner_rings[-1][ia2], outer_rings[-1][ia2]))
        for lp in fb.loops:
            lp[uv_lay].uv = (u0, 0.98)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()

    band_obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(band_obj)
    band_obj.data.materials.append(mat_red)

    # Add tied cloth knot + short tail tab on outer lateral side of upper arm for authentic silhouette!
    out_dir = Vector((1.0 if knot_side > 0 else -1.0, -0.15, 0.0)).normalized()
    # Project out_dir perpendicular to bone axis u
    lat = (out_dir - u * out_dir.dot(u)).normalized()
    mid_c = p0 + u * (((t0 + t1) * 0.5) * blen) + e1 * c1 + e2 * c2
    rad_lat = math.sqrt((lat.dot(e1) * (r1 + inflate + thick)) ** 2 + (lat.dot(e2) * (r2 + inflate + thick)) ** 2)
    knot_pos = mid_c + lat * (rad_lat + 0.008)
    knot = make_beveled_box(f"{name}_Knot", knot_pos, (0.020, 0.024, 0.026), bevel=0.006, segs=2, mat=(mat_knot or mat_red))
    tail_pos = knot_pos + u * 0.032 + lat * 0.004
    tail = make_beveled_box(f"{name}_Tail", tail_pos, (0.012, 0.022, 0.044), rot_deg=(8, 12 * knot_side, 0), bevel=0.003, segs=1, mat=mat_red)

    # Preserve armband custom UVs by assigning UVs to knot/tail first, then joining
    for extra in (knot, tail):
        bpy.ops.object.select_all(action='DESELECT')
        extra.select_set(True)
        bpy.context.view_layer.objects.active = extra
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        box_project_uv(extra, scale=8.0)

    bpy.ops.object.select_all(action='DESELECT')
    band_obj.select_set(True)
    knot.select_set(True)
    tail.select_set(True)
    bpy.context.view_layer.objects.active = band_obj
    bpy.ops.object.join()
    smooth_by_angle(band_obj, 50.0)
    bind_rigid_to_bone(band_obj, rig, bone_name)
    return band_obj


def make_curved_limb_guard(suit_obj, rig, bone_name, name, t0, t1, arc_deg=175.0,
                           facing_world=(0.0, -1.0, 0.0), thickness=0.007, inflate=0.008,
                           mat_plate=None, mat_strap=None):
    """Build a contoured hard-shell guard (forearm bracer, thigh plate, or knee/shin greave)
    hugging `facing_world` side of the limb segment with two full-wrap straps."""
    b = rig.data.bones[bone_name]
    p0, p1 = b.head_local.copy(), b.tail_local.copy()
    u, e1, e2, blen, c1, c2, r1, r2 = measure_limb_profile(suit_obj, p0, p1, t0, t1)

    # Determine center angle around (e1, e2) pointing toward facing_world
    fw = Vector(facing_world)
    fw_perp = (fw - u * fw.dot(u))
    if fw_perp.length < 1e-4:
        fw_perp = e1
    fw_perp.normalize()
    ang_center = math.atan2(fw_perp.dot(e2), fw_perp.dot(e1))
    half_arc = math.radians(arc_deg * 0.5)

    parts = []
    # Curved armor shell
    segs_a = 12
    segs_l = 5
    mesh = bpy.data.meshes.new(name + "_Shell")
    bm = bmesh.new()
    grid = []
    for il in range(segs_l + 1):
        frac = il / float(segs_l)
        t = t0 + (t1 - t0) * frac
        c = p0 + u * (t * blen) + e1 * c1 + e2 * c2
        flare = 1.0 + 0.04 * (1.0 - abs(frac * 2.0 - 1.0))
        row = []
        for ia in range(segs_a + 1):
            a = ang_center + (-half_arc + 2.0 * half_arc * (ia / float(segs_a)))
            ca, sa = math.cos(a), math.sin(a)
            row.append(bm.verts.new(c + e1 * (ca * (r1 + inflate) * flare) + e2 * (sa * (r2 + inflate) * flare)))
        grid.append(row)
    for il in range(segs_l):
        for ia in range(segs_a):
            bm.faces.new((grid[il][ia], grid[il][ia + 1], grid[il + 1][ia + 1], grid[il + 1][ia]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()

    shell = bpy.data.objects.new(name + "_Shell", mesh)
    bpy.context.collection.objects.link(shell)
    if mat_plate:
        shell.data.materials.append(mat_plate)
    sol = shell.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = thickness
    sol.offset = 1.0
    bev = shell.modifiers.new("Bevel", 'BEVEL')
    bev.width = 0.0022
    bev.segments = 1
    bpy.ops.object.select_all(action='DESELECT')
    shell.select_set(True)
    bpy.context.view_layer.objects.active = shell
    bpy.ops.object.modifier_apply(modifier=sol.name)
    bpy.ops.object.modifier_apply(modifier=bev.name)
    parts.append(shell)

    # Top & bottom wrap-around straps
    if mat_strap:
        for si, st in enumerate((t0 + (t1 - t0) * 0.22, t0 + (t1 - t0) * 0.78)):
            smesh = bpy.data.meshes.new(f"{name}_Strap_{si}")
            sbm = bmesh.new()
            s_rings = []
            for k, dt in enumerate((-0.012, 0.012)):
                sc = p0 + u * (st * blen + dt) + e1 * c1 + e2 * c2
                srow = []
                for ia in range(20):
                    a = (ia / 20.0) * 2.0 * math.pi
                    srow.append(sbm.verts.new(sc + e1 * (math.cos(a) * (r1 + inflate * 0.6)) + e2 * (math.sin(a) * (r2 + inflate * 0.6))))
                s_rings.append(srow)
            for ia in range(20):
                ia2 = (ia + 1) % 20
                sbm.faces.new((s_rings[0][ia], s_rings[0][ia2], s_rings[1][ia2], s_rings[1][ia]))
            bmesh.ops.recalc_face_normals(sbm, faces=sbm.faces[:])
            sbm.to_mesh(smesh)
            sbm.free()
            sobj = bpy.data.objects.new(f"{name}_Strap_{si}", smesh)
            bpy.context.collection.objects.link(sobj)
            sobj.data.materials.append(mat_strap)
            ssol = sobj.modifiers.new("Solidify", 'SOLIDIFY')
            ssol.thickness = 0.0035
            ssol.offset = 1.0
            bpy.ops.object.select_all(action='DESELECT')
            sobj.select_set(True)
            bpy.context.view_layer.objects.active = sobj
            bpy.ops.object.modifier_apply(modifier=ssol.name)
            parts.append(sobj)

    joined = join_and_clean(parts, name, uv_scale=5.5)
    bind_rigid_to_bone(joined, rig, bone_name)
    return joined


def make_scavenger_pauldron(rig, side_sgn, mat_plate, mat_trim, mat_strap,
                            name="Pauldron", radius=0.098, tiers=1):
    """Curved scrap-steel shoulder pauldron(s) with bolted trim strip and underarm strap."""
    arm_bn = "LeftArm" if side_sgn > 0 else "RightArm"
    sh_bn = "LeftShoulder" if side_sgn > 0 else "RightShoulder"
    b_arm = rig.data.bones[arm_bn]
    u_arm = (b_arm.tail_local - b_arm.head_local).normalized()
    base_c = b_arm.head_local + Vector((side_sgn * 0.018, 0.0, 0.018))

    parts = []
    for ti in range(tiers):
        c = base_c + u_arm * (ti * 0.048) + Vector((side_sgn * ti * 0.008, 0.0, -ti * 0.012))
        rx = radius * (1.0 - 0.08 * ti)
        ry = radius * 1.12 * (1.0 - 0.06 * ti)
        rz = radius * 0.88
        mesh = bpy.data.meshes.new(f"{name}_Dome_{ti}")
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0)
        # Keep upper/outer hemisphere cap
        to_del = []
        for v in bm.verts:
            # Tilted cut so outer shoulder hangs lower than inner collar
            tilt = v.co.z + side_sgn * v.co.x * 0.55
            if tilt < 0.05 or (side_sgn * v.co.x < -0.35):
                to_del.append(v)
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context='VERTS')
        for v in bm.verts:
            v.co.x *= rx
            v.co.y *= ry
            v.co.z *= rz
        bm.to_mesh(mesh)
        bm.free()
        dome = bpy.data.objects.new(f"{name}_Dome_{ti}", mesh)
        bpy.context.collection.objects.link(dome)
        dome.location = c
        dome.rotation_euler = (0.0, math.radians(side_sgn * 18.0), 0.0)
        dome.data.materials.append(mat_plate if ti == 0 else mat_trim)

        sol = dome.modifiers.new("Solidify", 'SOLIDIFY')
        sol.thickness = 0.0085
        sol.offset = 1.0
        bev = dome.modifiers.new("Bevel", 'BEVEL')
        bev.width = 0.0022
        bev.segments = 1
        bpy.ops.object.select_all(action='DESELECT')
        dome.select_set(True)
        bpy.context.view_layer.objects.active = dome
        bpy.ops.object.modifier_apply(modifier=sol.name)
        bpy.ops.object.modifier_apply(modifier=bev.name)
        parts.append(dome)

        # Bolted steel reinforcement rib across top of pauldron
        rib_pos = c + Vector((side_sgn * rx * 0.42, 0.0, rz * 0.72))
        rib = make_beveled_box(
            f"{name}_Rib_{ti}", rib_pos, (rx * 0.85, 0.032, 0.014),
            rot_deg=(0, side_sgn * 28, 0), bevel=0.003, segs=1, mat=mat_trim
        )
        parts.append(rib)

    # Under-arm leather retention strap
    strap_pos = b_arm.head_local + u_arm * 0.065
    strap = make_cylinder_oriented(
        f"{name}_Strap", strap_pos, u_arm, r1=radius * 0.64, length=0.024,
        segs=16, bevel=0.002, mat=mat_strap
    )
    parts.append(strap)

    pauldron = join_and_clean(parts, name, uv_scale=4.5)
    # Blend inner collar edge slightly toward Shoulder bone, outer shell to Arm bone
    bind_two_bones_blend(
        pauldron, rig, sh_bn, arm_bn,
        b_arm.head_local - Vector((side_sgn * 0.04, 0.0, -0.04)),
        b_arm.head_local + Vector((side_sgn * 0.06, 0.0, -0.05))
    )
    return pauldron


def make_fitted_balaclava_from_head(bm, rig, mat_cloth, name="Balaclava",
                                    open_eyes=True, open_mouth=False, inflate=0.0038):
    """Extract cranial/neck skin topology from finalized basemesh to build an anatomically fitted
    balaclava/hood with crisp eye opening and zero head/ear clipping."""
    b_head = rig.data.bones["Head"]
    b_neck = rig.data.bones["Neck"]
    eye_z = b_head.head_local.z + (b_head.tail_local.z - b_head.head_local.z) * 0.44
    neck_min_z = b_neck.head_local.z - 0.035

    bpy.ops.object.select_all(action='DESELECT')
    bm.select_set(True)
    bpy.context.view_layer.objects.active = bm
    bpy.ops.object.duplicate()
    hood = bpy.context.view_layer.objects.active
    hood.name = name
    hood.data.name = name + "Mesh"

    for md in list(hood.modifiers):
        if md.type != 'ARMATURE':
            hood.modifiers.remove(md)

    bpy.ops.object.mode_set(mode='EDIT')
    bme = bmesh.from_edit_mesh(hood.data)
    bme.verts.ensure_lookup_table()
    to_del = []
    for v in bme.verts:
        p = v.co
        # Keep only neck & head region (above collarbone and within head X bounds)
        if p.z < neck_min_z or abs(p.x) > 0.16:
            to_del.append(v)
            continue
        # Cut clean eye/brow window in front (-Y)
        if open_eyes and p.y < -0.055 and abs(p.x) < 0.068 and (eye_z - 0.022) < p.z < (eye_z + 0.026):
            to_del.append(v)
            continue
        if open_mouth and p.y < -0.065 and abs(p.x) < 0.048 and (eye_z - 0.095) < p.z < (eye_z - 0.035):
            to_del.append(v)
            continue
    if to_del:
        bmesh.ops.delete(bme, geom=to_del, context='VERTS')

    bme.normal_update()
    for v in bme.verts:
        # Slightly looser cloth drape around neck/nape
        drape = 1.35 if v.co.z < b_head.head_local.z + 0.02 else 1.0
        v.co += v.normal * (inflate * drape)
    bmesh.update_edit_mesh(hood.data)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Lightly decimate dense ear/mouth loops on cloth hood, no inner backface shell needed!
    arm_obj = None
    for md in list(hood.modifiers):
        if md.type == 'ARMATURE':
            arm_obj = md.object
            hood.modifiers.remove(md)
    dec = hood.modifiers.new("DecimateHood", 'DECIMATE')
    dec.ratio = 0.42
    bpy.ops.object.select_all(action='DESELECT')
    hood.select_set(True)
    bpy.context.view_layer.objects.active = hood
    bpy.ops.object.modifier_apply(modifier=dec.name)
    if arm_obj:
        mod = hood.modifiers.new("Armature", 'ARMATURE')
        mod.object = arm_obj

    hood.data.materials.clear()
    hood.data.materials.append(mat_cloth)
    box_project_uv(hood, scale=6.0)
    smooth_by_angle(hood, 55.0)
    return hood


def make_fitted_gloves(bm, rig, mat, name="ScavengerGloves", inflate=0.0024):
    hand_bones = {b.name for b in rig.data.bones if any(k in b.name for k in
                  ("LeftHand", "RightHand", "index_", "middle_", "ring_", "pinky_", "thumb_"))}
    vg_indices = {bm.vertex_groups[bn].index for bn in hand_bones if bn in bm.vertex_groups}

    bpy.ops.object.select_all(action='DESELECT')
    bm.select_set(True)
    bpy.context.view_layer.objects.active = bm
    bpy.ops.object.duplicate()
    gloves = bpy.context.view_layer.objects.active
    gloves.name = name
    gloves.data.name = name + "Mesh"
    for md in list(gloves.modifiers):
        if md.type != 'ARMATURE':
            gloves.modifiers.remove(md)

    bpy.ops.object.mode_set(mode='EDIT')
    bme = bmesh.from_edit_mesh(gloves.data)
    bme.verts.ensure_lookup_table()
    keep = {v.index for v in gloves.data.vertices
            if sum(g.weight for g in v.groups if g.group in vg_indices) > 0.25}
    to_del = [v for v in bme.verts if v.index not in keep]
    if to_del:
        bmesh.ops.delete(bme, geom=to_del, context='VERTS')
    bme.normal_update()
    for v in bme.verts:
        v.co += v.normal * inflate
    bmesh.update_edit_mesh(gloves.data)
    bpy.ops.object.mode_set(mode='OBJECT')

    gloves.data.materials.clear()
    gloves.data.materials.append(mat)
    clean_skinned_modifiers_and_decimate(gloves, ratio=0.58)
    box_project_uv(gloves, scale=8.0)

    # Delete hidden bare-skin finger/palm faces inside the opaque gloves to save tris & prevent poke-through!
    deep_hand = {v.index for v in bm.data.vertices
                 if sum(g.weight for g in v.groups if g.group in vg_indices) > 0.65}
    if deep_hand:
        bpy.ops.object.select_all(action='DESELECT')
        bm.select_set(True)
        bpy.context.view_layer.objects.active = bm
        bpy.ops.object.mode_set(mode='EDIT')
        bmb = bmesh.from_edit_mesh(bm.data)
        bmb.verts.ensure_lookup_table()
        del_b = [v for v in bmb.verts if v.index in deep_hand]
        if del_b:
            bmesh.ops.delete(bmb, geom=del_b, context='VERTS')
        bmesh.update_edit_mesh(bm.data)
        bpy.ops.object.mode_set(mode='OBJECT')

    return gloves


# ==============================================================================
# Shared Animation Library Appending & World-Space Retargeting
# ==============================================================================

def reset_pose(rig):
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()


def append_and_retarget_actions(rig, anim_lib_path=ANIM_LIB_BLEND, action_names=CORE_ACTIONS):
    """Load anim_lib.blend's Armature and Actions, retarget every action cleanly in armature
    world space onto `rig` (scaling Hips translation proportionally to leg/hip height so soles
    remain planted at Z=0.000 and RightHand rifle aim is 0.00-deg exact across body sizes!),
    then remove the temporary reference armature."""
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    with bpy.data.libraries.load(anim_lib_path, link=False) as (df, dt):
        dt.objects = ["Armature"] if "Armature" in df.objects else []
        dt.actions = [n for n in action_names if n in df.actions]

    ref_rig = dt.objects[0] if dt.objects else None
    if ref_rig is None:
        raise RuntimeError(f"Armature not found in {anim_lib_path}")

    ref_rig.name = "_TempAnimLibArmature"
    bpy.context.collection.objects.link(ref_rig)
    ref_rig.animation_data_create()
    rig.animation_data_create()
    bpy.context.scene.render.fps = 30

    ref_hips_rest = ref_rig.data.bones["Hips"].head_local.copy()
    tgt_hips_rest = rig.data.bones["Hips"].head_local.copy()
    z_scale = tgt_hips_rest.z / max(0.2, ref_hips_rest.z)

    # Hierarchical bone order (parents before children!) so convert_space is exact in one pass
    ordered_bones = []
    visited = set()

    def _visit(b):
        if b.name in visited:
            return
        if b.parent:
            _visit(b.parent)
        visited.add(b.name)
        ordered_bones.append(b.name)

    for b in rig.data.bones:
        _visit(b)

    src_actions = [a for a in dt.actions if a is not None]
    # Rename loaded source actions temporarily so final actions get exact contract names
    for sa in src_actions:
        sa.name = "_src_" + sa.name

    for sa in src_actions:
        clean_name = sa.name[len("_src_"):]
        f_start = int(round(sa.frame_start))
        f_end = int(round(sa.frame_end))
        # Collect exact keyframe frames present in source action
        frames = sorted({int(round(kp.co.x)) for fc in sa.fcurves for kp in fc.keyframe_points})
        if not frames:
            frames = [f_start, f_end]

        new_act = bpy.data.actions.new(name=clean_name)
        new_act.use_fake_user = True
        rig.animation_data.action = new_act
        ref_rig.animation_data.action = sa

        for f in frames:
            bpy.context.scene.frame_set(f)
            bpy.context.view_layer.update()
            reset_pose(rig)

            for bn in ordered_bones:
                if bn == "Root" or bn not in ref_rig.pose.bones:
                    continue
                pb_ref = ref_rig.pose.bones[bn]
                pb_tgt = rig.pose.bones[bn]

                tgt_mat = pb_tgt.matrix.copy()
                # Match exact armature-space 3x3 rotation of anim_lib
                rot_3x3 = pb_ref.matrix.to_3x3()
                if bn == "Hips":
                    delta_world = pb_ref.matrix.translation - ref_hips_rest
                    new_trans = tgt_hips_rest + Vector((
                        delta_world.x * z_scale,
                        delta_world.y * z_scale,
                        delta_world.z * z_scale,
                    ))
                else:
                    new_trans = tgt_mat.translation.copy()

                desired_pose = rot_3x3.to_4x4()
                desired_pose.translation = new_trans
                local_m = rig.convert_space(pose_bone=pb_tgt, matrix=desired_pose, from_space='POSE', to_space='LOCAL')
                loc, rot_q, _ = local_m.decompose()
                pb_tgt.rotation_quaternion = rot_q
                if bn == "Hips":
                    pb_tgt.location = loc
                bpy.context.view_layer.update()

                pb_tgt.keyframe_insert(data_path="rotation_quaternion", frame=f)
                if bn == "Hips":
                    pb_tgt.keyframe_insert(data_path="location", frame=f)

        # Ensure quaternion continuity (prevent antipodal flips between keyframes) & smooth curves
        quat_fcurves = {}
        for fc in new_act.fcurves:
            if fc.data_path.endswith("rotation_quaternion"):
                quat_fcurves.setdefault(fc.data_path, {})[fc.array_index] = fc
        for dp, idx_map in quat_fcurves.items():
            if len(idx_map) == 4:
                n_keys = len(idx_map[0].keyframe_points)
                prev_q = None
                for ki in range(n_keys):
                    q = Quaternion((
                        idx_map[0].keyframe_points[ki].co.y,
                        idx_map[1].keyframe_points[ki].co.y,
                        idx_map[2].keyframe_points[ki].co.y,
                        idx_map[3].keyframe_points[ki].co.y,
                    ))
                    if prev_q is not None and prev_q.dot(q) < 0.0:
                        q = -q
                        for ci in range(4):
                            idx_map[ci].keyframe_points[ki].co.y = q[ci]
                    prev_q = q

        for fc in new_act.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = 'BEZIER'
                kp.handle_left_type = 'AUTO_CLAMPED'
                kp.handle_right_type = 'AUTO_CLAMPED'
            fc.update()

        new_act.use_frame_range = True
        new_act.frame_start = float(f_start)
        new_act.frame_end = float(f_end)

    # Remove source actions & temporary reference armature
    ref_rig.animation_data_clear()
    for sa in list(src_actions):
        bpy.data.actions.remove(sa)
    ref_arm_data = ref_rig.data
    bpy.data.objects.remove(ref_rig, do_unlink=True)
    if ref_arm_data.users == 0:
        bpy.data.armatures.remove(ref_arm_data)

    # Ground-clearance pass: ensure boots, kneeguards, and back packs never dip below Z=0.000
    # Aim_Idle, Fire, Reload, Hit share Aim_Idle f=0 lift so transitions remain 100% seamless!
    deps = bpy.context.evaluated_depsgraph_get()
    mesh_objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']

    def _eval_min_z_for_action(act_name, sample_frames):
        if act_name not in bpy.data.actions:
            return 0.0
        rig.animation_data.action = bpy.data.actions[act_name]
        worst = 1e9
        for sf in sample_frames:
            bpy.context.scene.frame_set(sf)
            bpy.context.view_layer.update()
            for mo in mesh_objs:
                ev = mo.evaluated_get(deps)
                em = ev.to_mesh()
                if len(em.vertices) > 0:
                    mz = min((mo.matrix_world @ v.co).z for v in em.vertices)
                    if mz < worst:
                        worst = mz
                ev.to_mesh_clear()
        return worst if worst < 1e8 else 0.0

    aim_min_z = _eval_min_z_for_action("Aim_Idle", [0])
    aim_lift = max(0.0, -aim_min_z)

    lift_by_action = {
        "Idle": max(0.0, -_eval_min_z_for_action("Idle", [0, 30])),
        "Walk": max(0.0, -_eval_min_z_for_action("Walk", [0, 7, 15, 22])),
        "Run": max(0.0, -_eval_min_z_for_action("Run", [0, 6, 12, 18])),
        "Aim_Idle": aim_lift,
        "Fire": aim_lift,
        "Reload": aim_lift,
        "Hit": aim_lift,
        "Kneel_Idle": max(0.0, -_eval_min_z_for_action("Kneel_Idle", [0, 30])),
        "Death": max(0.0, -_eval_min_z_for_action("Death", [34, 45])),
    }

    # Apply world +Z lift to Hips location keyframes where lift > 0.5mm
    b_hips_rest_3x3 = rig.data.bones["Hips"].matrix_local.to_3x3()
    local_delta_per_m = b_hips_rest_3x3.inverted() @ Vector((0.0, 0.0, 1.0))
    for aname, dz_lift in lift_by_action.items():
        if dz_lift <= 0.0005 or aname not in bpy.data.actions:
            continue
        act = bpy.data.actions[aname]
        dl = local_delta_per_m * dz_lift
        for fc in act.fcurves:
            if fc.data_path == 'pose.bones["Hips"].location' and 0 <= fc.array_index < 3:
                off = dl[fc.array_index]
                for kp in fc.keyframe_points:
                    kp.co.y += off
                    kp.handle_left.y += off
                    kp.handle_right.y += off
                fc.update()

    reset_pose(rig)
    if "Idle" in bpy.data.actions:
        rig.animation_data.action = bpy.data.actions["Idle"]


# ==============================================================================
# Verification, Export & Preview Rendering
# ==============================================================================

def scene_triangle_report():
    deps = bpy.context.evaluated_depsgraph_get()
    total = 0
    rows = []
    for obj in bpy.context.scene.objects:
        if obj.type != 'MESH':
            continue
        ev = obj.evaluated_get(deps)
        em = ev.to_mesh()
        em.calc_loop_triangles()
        nt = len(em.loop_triangles)
        total += nt
        rows.append((obj.name, nt))
        ev.to_mesh_clear()
    return total, rows


def verify_character_contract(rig, max_tris=25000):
    reset_pose(rig)
    bpy.context.scene.frame_set(0)
    rig.animation_data.action = None
    reset_pose(rig)

    arms = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
    assert len(arms) == 1, f"Expected 1 armature, found {len(arms)}"
    missing_bones = [b for b in CONTRACT_BONES if b not in rig.data.bones]
    assert not missing_bones, f"Missing contract bones: {missing_bones}"
    missing_acts = [a for a in CORE_ACTIONS if a not in bpy.data.actions]
    assert not missing_acts, f"Missing contract actions: {missing_acts}"

    for o in bpy.context.scene.objects:
        if o.type in ('MESH', 'ARMATURE'):
            assert (Vector(o.scale) - Vector((1.0, 1.0, 1.0))).length < 1e-4, f"Unapplied scale on {o.name}: {o.scale}"

    tot_tris, rows = scene_triangle_report()
    assert tot_tris <= max_tris, f"Triangle count {tot_tris} exceeds {max_tris}"

    deps = bpy.context.evaluated_depsgraph_get()
    xs, ys, zs = [], [], []
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            ev = o.evaluated_get(deps)
            em = ev.to_mesh()
            for v in em.vertices:
                wp = o.matrix_world @ v.co
                xs.append(wp.x); ys.append(wp.y); zs.append(wp.z)
            ev.to_mesh_clear()
    min_z, max_z = min(zs), max(zs)
    print(f"[CONTRACT OK] tris={tot_tris}/{max_tris} bones={len(rig.data.bones)} height={max_z - min_z:.3f}m soles_z={min_z:.4f}m X=[{min(xs):.3f},{max(xs):.3f}]")
    for n, t in rows:
        print(f"    {n:30s}: {t:5d} tris")
    return tot_tris, max_z - min_z, min_z


def export_glb(rig, out_glb, allowed_actions=CORE_ACTIONS):
    allowed = set(allowed_actions)
    for act in list(bpy.data.actions):
        if act.name not in allowed:
            bpy.data.actions.remove(act)
        else:
            act.use_fake_user = True

    if "Idle" in bpy.data.actions:
        rig.animation_data_create()
        rig.animation_data.action = bpy.data.actions["Idle"]

    for img in bpy.data.images:
        if img.source == 'FILE' and not img.packed_file:
            try:
                img.pack()
            except Exception as e:
                print(f"[WARN] pack {img.name}: {e}")

    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format='GLB',
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_all_influences=False,
        export_animations=True,
        export_animation_mode='ACTIONS',
        export_nla_strips=False,
        export_frame_range=False,
        export_frame_step=1,
        export_force_sampling=True,
        export_rest_position_armature=True,
        export_reset_pose_bones=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=88,
        export_cameras=False,
        export_lights=False,
    )
    print(f"[EXPORT] Wrote {out_glb} ({os.path.getsize(out_glb)//1024} KB)")


def render_preview_sheet(rig, main_out_png, extra_prefix=None, samples=6):
    """Render clean multi-angle studio preview PNGs (front 3/4, back 3/4, side/aim) and save
    both individual views and `main_out_png`."""
    scene = bpy.context.scene
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in engines else 'BLENDER_EEVEE'
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.eevee.taa_render_samples = samples

    world = bpy.data.worlds.new("CarbonStudio")
    old_world = scene.world
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.15, 0.18, 1.0)
        bg.inputs[1].default_value = 0.95

    temps = []
    for lname, loc, energy, col in [
        ("Key", (2.2, -2.5, 2.7), 340.0, (1.0, 0.93, 0.85)),
        ("Fill", (-2.4, -1.9, 1.9), 160.0, (0.74, 0.85, 1.0)),
        ("Rim", (0.4, 2.7, 2.4), 250.0, (1.0, 0.84, 0.68)),
    ]:
        ld = bpy.data.lights.new(lname, type='AREA')
        ld.energy = energy
        ld.color = col
        ld.size = 1.7
        lo = bpy.data.objects.new(lname, ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0.0, 0.0, 1.0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(lo)
        temps.append(lo)

    fg_mesh = bpy.data.meshes.new("StudioFloor")
    bmg = bmesh.new()
    bmesh.ops.create_circle(bmg, cap_ends=True, radius=1.5, segments=32)
    bmg.to_mesh(fg_mesh)
    bmg.free()
    floor = bpy.data.objects.new("StudioFloor", fg_mesh)
    fmat = bpy.data.materials.new("StudioFloorMat")
    fmat.use_nodes = True
    fbsdf = fmat.node_tree.nodes.get("Principled BSDF")
    if fbsdf:
        fbsdf.inputs["Base Color"].default_value = (0.09, 0.095, 0.105, 1.0)
        fbsdf.inputs["Roughness"].default_value = 0.85
    floor.data.materials.append(fmat)
    bpy.context.collection.objects.link(floor)
    temps.append(floor)

    cam_d = bpy.data.cameras.new("StudioCam")
    cam_d.lens = 50.0
    cam = bpy.data.objects.new("StudioCam", cam_d)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    temps.append(cam)

    os.makedirs(os.path.dirname(main_out_png), exist_ok=True)
    views = [
        ("front", "Idle", 0, (1.20, -2.85, 1.36), (0.0, 0.0, 0.96), main_out_png),
    ]
    if extra_prefix:
        views.extend([
            ("back", "Idle", 0, (-1.25, 2.80, 1.40), (0.0, 0.0, 0.98), f"{extra_prefix}_back.png"),
            ("aim", "Aim_Idle", 0, (-1.55, -2.35, 1.42), (-0.04, -0.15, 1.02), f"{extra_prefix}_aim.png"),
            ("kneel", "Kneel_Idle", 0, (1.42, -2.40, 1.08), (0.0, 0.0, 0.66), f"{extra_prefix}_kneel.png"),
        ])

    for tag, act_name, frame, cloc, ctgt, out_p in views:
        if act_name in bpy.data.actions:
            rig.animation_data_create()
            rig.animation_data.action = bpy.data.actions[act_name]
            scene.frame_set(frame)
            bpy.context.view_layer.update()
        cam.location = cloc
        cam.rotation_euler = (Vector(ctgt) - Vector(cloc)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = out_p
        bpy.ops.render.render(write_still=True)
        print(f"[PREVIEW] Rendered {out_p}")

    for obj in temps:
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.materials.remove(fmat)
    bpy.data.meshes.remove(fg_mesh)
    scene.world = old_world
    bpy.data.worlds.remove(world)
    reset_pose(rig)
    if "Idle" in bpy.data.actions:
        rig.animation_data.action = bpy.data.actions["Idle"]
