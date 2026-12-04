"""Shared MPFB2 rig standardization + analytical IK animation library generator.
Creates /opt/data/projects/warzone/godot-version/blender/anim_lib.blend with an armature
matching the exact GODOT_SPEC.md contract bones and all 11 actions (30 fps, rebased to t=0,
zero root translation/yaw drift).

Also provides helper functions imported by build_guardian.py and build_rookie.py.
"""
import os
import math
import bpy
from mathutils import Vector, Matrix, Quaternion, Euler

from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService
from bl_ext.user_default.mpfb.services.assetservice import AssetService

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
ROOKIE_EXTRA_ACTIONS = ["Walk_Carry", "Panic"]


def create_standardized_human(macro_overrides=None, target_height=1.80):
    """Create an MPFB2 male human with game_engine rig renamed to contract bones,
    normalized to target_height (metres), soles at Z=0, applied unit scale."""
    macro = TargetService.get_default_macro_info_dict()
    macro["gender"] = 1.0
    macro["age"] = 0.50
    macro["muscle"] = 0.65
    macro["weight"] = 0.50
    macro["height"] = 0.56
    macro["proportions"] = 0.55
    macro["race"] = {"caucasian": 0.7, "asian": 0.15, "african": 0.15}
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

    # Measure evaluated height (with shape keys + mask applied)
    deps = bpy.context.evaluated_depsgraph_get()
    ev = bm.evaluated_get(deps)
    em = ev.to_mesh()
    zs = [v.co.z for v in em.vertices]
    min_z, max_z = min(zs), max(zs)
    ev.to_mesh_clear()
    cur_h = max_z - min_z

    # Bake macro shape keys into base mesh cleanly BEFORE rigging so refit/weights are exact
    TargetService.bake_targets(bm)

    # Scale to exact target_height and plant soles on Z=0
    scale_k = target_height / max(cur_h, 0.1)
    bpy.ops.object.select_all(action='DESELECT')
    bm.select_set(True)
    bpy.context.view_layer.objects.active = bm
    bm.scale = (scale_k, scale_k, scale_k)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # Re-plant soles at Z=0 using visible body vertices
    deps = bpy.context.evaluated_depsgraph_get()
    ev = bm.evaluated_get(deps)
    em = ev.to_mesh()
    min_z2 = min(v.co.z for v in em.vertices)
    ev.to_mesh_clear()
    bm.location.z -= min_z2
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # Add game_engine rig
    rig = HumanService.add_builtin_rig(bm, "game_engine", import_weights=True)
    rig.name = "Armature"
    rig.data.name = "Armature"

    # Rename bones + vertex groups to exact contract names & put Root head at exact (0,0,0)
    rename_rig_to_contract(rig, [bm])
    return bm, rig


def rename_rig_to_contract(rig, mesh_objs):
    """Rename MPFB game_engine bones and mesh vertex groups to GODOT_SPEC contract names."""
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
    bpy.ops.object.mode_set(mode='OBJECT')

    for obj in mesh_objs:
        if obj.type != 'MESH':
            continue
        for old, new in BONE_RENAME.items():
            if old != new and old in obj.vertex_groups:
                obj.vertex_groups[old].name = new

    # Set all pose bones to QUATERNION rotation mode
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'


def plant_armature_with_shoes(rig, mesh_objs):
    """Shift armature bones & meshes in Z so the lowest vertex (shoe soles) sits at exact Z=0.000."""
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
    # Shift edit bones (except Root stays at Z=0!)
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

    # Shift mesh vertices in local space so rest pose stays aligned with bones
    for obj in mesh_objs:
        if obj.type != 'MESH':
            continue
        for v in obj.data.vertices:
            v.co.z += dz
        obj.data.update()

    bpy.context.view_layer.update()
    return dz


# ==============================================================================
# Analytical Pose & Two-Bone IK Solver (Armature Space: +X=Left, -Y=Forward, +Z=Up)
# ==============================================================================

def reset_pose(rig):
    for pb in rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()


def set_bone_world_matrix(rig, bone_name, target_pose_mat):
    """Set pose bone's armature-space matrix (4x4) cleanly via matrix_basis."""
    pb = rig.pose.bones[bone_name]
    local_mat = rig.convert_space(pose_bone=pb, matrix=target_pose_mat, from_space='POSE', to_space='LOCAL')
    loc, rot, scl = local_mat.decompose()
    pb.rotation_quaternion = rot
    if bone_name == "Hips":
        pb.location = loc
    bpy.context.view_layer.update()


def rotate_bone_world(rig, bone_name, axis_vec, angle_rad):
    """Rotate a pose bone around an armature-space axis passing through its head."""
    if abs(angle_rad) < 1e-6:
        return
    pb = rig.pose.bones[bone_name]
    cur = pb.matrix.copy()
    head = cur.translation.copy()
    rot_m = Matrix.Rotation(angle_rad, 4, Vector(axis_vec).normalized())
    new_m = Matrix.Translation(head) @ rot_m @ Matrix.Translation(-head) @ cur
    set_bone_world_matrix(rig, bone_name, new_m)


def rotate_bone_euler_world(rig, bone_name, pitch_deg=0.0, yaw_deg=0.0, roll_deg=0.0):
    """Apply world-space pitch (+X = tilt forward/down), yaw (+Z = turn left), roll (+Y = tilt right)."""
    if abs(yaw_deg) > 1e-4:
        rotate_bone_world(rig, bone_name, (0, 0, 1), math.radians(yaw_deg))
    if abs(pitch_deg) > 1e-4:
        rotate_bone_world(rig, bone_name, (1, 0, 0), math.radians(pitch_deg))
    if abs(roll_deg) > 1e-4:
        rotate_bone_world(rig, bone_name, (0, 1, 0), math.radians(roll_deg))


def translate_hips_world(rig, delta_world):
    """Translate Hips in armature world space (Root remains untouched at 0,0,0!)."""
    pb = rig.pose.bones["Hips"]
    cur = pb.matrix.copy()
    cur.translation += Vector(delta_world)
    local_mat = rig.convert_space(pose_bone=pb, matrix=cur, from_space='POSE', to_space='LOCAL')
    loc, rot, _ = local_mat.decompose()
    pb.location = loc
    pb.rotation_quaternion = rot
    bpy.context.view_layer.update()


def swing_bone_to_dir(rig, bone_name, desired_dir):
    """Rotate bone (shortest arc) so its head->tail direction matches desired_dir (armature space)."""
    pb = rig.pose.bones[bone_name]
    cur_dir = (pb.tail - pb.head).normalized()
    tgt_dir = Vector(desired_dir).normalized()
    q = cur_dir.rotation_difference(tgt_dir)
    head = pb.head.copy()
    new_m = Matrix.Translation(head) @ q.to_matrix().to_4x4() @ Matrix.Translation(-head) @ pb.matrix
    set_bone_world_matrix(rig, bone_name, new_m)


def solve_two_bone_ik(rig, upper_name, lower_name, end_name, target_pos, pole_pos):
    """Analytic 2-bone IK in armature space placing end_name.head at target_pos with joint toward pole_pos."""
    pbA = rig.pose.bones[upper_name]
    pbB = rig.pose.bones[lower_name]
    pbC = rig.pose.bones[end_name]

    pA = pbA.head.copy()
    pB = pbB.head.copy()
    pC = pbC.head.copy()
    l1 = (pB - pA).length
    l2 = (pC - pB).length

    T = Vector(target_pos)
    to_T = T - pA
    d = to_T.length
    d_max = l1 + l2 - 1e-4
    d_min = abs(l1 - l2) + 1e-4
    d = max(d_min, min(d_max, d))
    dir_v = to_T.normalized() if to_T.length > 1e-6 else Vector((0, 0, -1))

    a_len = (l1 * l1 - l2 * l2 + d * d) / (2.0 * d)
    h = math.sqrt(max(0.0, l1 * l1 - a_len * a_len))

    pole_v = Vector(pole_pos) - pA
    perp = pole_v - dir_v * pole_v.dot(dir_v)
    if perp.length < 1e-6:
        perp = Vector((0.0, -1.0, 0.0))
    perp.normalize()

    mid_pos = pA + dir_v * a_len + perp * h

    # Align upper bone to mid_pos
    swing_bone_to_dir(rig, upper_name, mid_pos - pA)
    # Re-read lower bone head after upper rotated, align lower bone to target
    pB2 = rig.pose.bones[lower_name].head.copy()
    swing_bone_to_dir(rig, lower_name, T - pB2)


def orient_foot_flat(rig, foot_name, toe_name, forward_dir=(0, -1, 0), pitch_deg=0.0):
    """Orient foot bone so sole lies flat horizontally (plus optional heel/toe pitch)."""
    pb_foot = rig.pose.bones[foot_name]
    pb_toe = rig.pose.bones[toe_name]
    fwd = Vector(forward_dir).normalized()
    # Apply pitch around horizontal side axis (cross(up, fwd))
    if abs(pitch_deg) > 1e-4:
        side = Vector((0, 0, 1)).cross(fwd).normalized()
        fwd = (Matrix.Rotation(math.radians(pitch_deg), 3, side) @ fwd).normalized()

    # In rest pose, foot head -> toe head slopes downward slightly; we want the sole plane flat.
    # Rest foot bone vector from foot.head to toe.head has z_drop (~-0.06m over ~0.12m forward).
    b_foot = rig.data.bones[foot_name]
    b_toe = rig.data.bones[toe_name]
    rest_v = b_toe.head_local - b_foot.head_local
    rest_horiz = Vector((rest_v.x, rest_v.y, 0.0)).length
    rest_drop = rest_v.z  # negative
    desired_v = (fwd * rest_horiz + Vector((0.0, 0.0, rest_drop))).normalized()
    swing_bone_to_dir(rig, foot_name, desired_v)
    # Keep toe bone level horizontally
    swing_bone_to_dir(rig, toe_name, fwd)


def curl_fingers(rig, side="r", curl_deg=55.0, thumb_deg=35.0):
    """Curl fingers naturally around a grip (for side='l' or 'r')."""
    for f in ("index", "middle", "ring", "pinky"):
        for seg, mult in (("01", 0.75), ("02", 1.15), ("03", 0.85)):
            bn = f"{f}_{seg}_{side}"
            if bn in rig.pose.bones:
                pb = rig.pose.bones[bn]
                # Local X axis curls fingers inward on MPFB game_engine rig
                ang = math.radians(curl_deg * mult)
                pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0), ang)
    for seg, mult in (("01", 0.6), ("02", 0.8), ("03", 0.6)):
        bn = f"thumb_{seg}_{side}"
        if bn in rig.pose.bones:
            pb = rig.pose.bones[bn]
            pb.rotation_quaternion = Quaternion((0.0, 0.0, 1.0 if side == "r" else -1.0), math.radians(thumb_deg * mult))
    bpy.context.view_layer.update()


def orient_hand_for_grip(rig, hand_name, grip_axis_world, fwd_axis_world):
    """Orient RightHand or LeftHand cleanly so palm wraps around grip_axis_world and fingers point fwd."""
    pb = rig.pose.bones[hand_name]
    # Align hand head->tail roughly toward forward/slightly downward along rifle grip
    swing_bone_to_dir(rig, hand_name, fwd_axis_world)
    # Twist around bone axis so palm faces inward/upward onto grip
    cur = pb.matrix.copy()
    bone_y = (pb.tail - pb.head).normalized()
    # On MPFB game_engine: RightHand local +X points toward thumb/up when holding grip
    cur_x = cur.to_3x3().col[0].normalized()
    tgt_up = Vector(grip_axis_world).normalized()
    proj_cur = (cur_x - bone_y * cur_x.dot(bone_y))
    proj_tgt = (tgt_up - bone_y * tgt_up.dot(bone_y))
    if proj_cur.length > 1e-4 and proj_tgt.length > 1e-4:
        proj_cur.normalize()
        proj_tgt.normalize()
        ang = proj_cur.angle(proj_tgt)
        if proj_cur.cross(proj_tgt).dot(bone_y) < 0:
            ang = -ang
        rotate_bone_world(rig, hand_name, bone_y, ang)


def get_rest_metrics(rig):
    """Measure key rest-pose joint positions in armature space."""
    b = rig.data.bones
    return {
        "hips": b["Hips"].head_local.copy(),
        "foot_l": b["LeftFoot"].head_local.copy(),
        "foot_r": b["RightFoot"].head_local.copy(),
        "toe_l": b["LeftToeBase"].head_local.copy(),
        "toe_r": b["RightToeBase"].head_local.copy(),
        "sh_l": b["LeftArm"].head_local.copy(),
        "sh_r": b["RightArm"].head_local.copy(),
        "hand_r": b["RightHand"].head_local.copy(),
        "hand_l": b["LeftHand"].head_local.copy(),
        "head": b["Head"].head_local.copy(),
        "foot_z": b["LeftFoot"].head_local.z,
        "stance_x": abs(b["LeftFoot"].head_local.x),
    }


def make_rifle_matrix(pos, fwd_dir=(0, -1, 0), up_hint=(0, 0, 1)):
    """Build 4x4 armature-space matrix for the rifle (rifle local +Y=forward, +Z=up, +X=right)."""
    y = Vector(fwd_dir).normalized()
    x = y.cross(Vector(up_hint).normalized()).normalized()
    z = x.cross(y).normalized()
    m = Matrix((
        (x.x, y.x, z.x, pos[0]),
        (x.y, y.y, z.y, pos[1]),
        (x.z, y.z, z.z, pos[2]),
        (0.0, 0.0, 0.0, 1.0),
    ))
    return m


# Global cached hand-to-grip matrix computed from Aim_Idle frame 0
HAND_TO_GRIP_LOCAL = None


def pose_armed_arms(rig, rifle_mat, use_hand_to_grip=True, left_target_override=None, left_curl=62.0):
    """Pose RightArm/RightHand and LeftArm/LeftHand to hold the rifle at rifle_mat."""
    global HAND_TO_GRIP_LOCAL
    grip_pos = rifle_mat @ Vector((0.0, 0.0, 0.0))
    foregrip_pos = rifle_mat @ Vector((0.0, 0.285, 0.045)) if left_target_override is None else Vector(left_target_override)
    rifle_fwd = (rifle_mat.to_3x3() @ Vector((0.0, 1.0, 0.0))).normalized()
    rifle_up = (rifle_mat.to_3x3() @ Vector((0.0, 0.0, 1.0))).normalized()
    rifle_right = (rifle_mat.to_3x3() @ Vector((1.0, 0.0, 0.0))).normalized()

    # Right arm IK (elbow down and slightly out to right -X)
    sh_r = rig.pose.bones["RightArm"].head.copy()
    # Slight right shoulder hunch forward toward stock
    pole_r = sh_r + Vector((-0.35, 0.10, -0.55))
    # Place RightHand wrist slightly behind/below grip center so palm centers on grip (0,0,0)
    wrist_r = grip_pos - rifle_fwd * 0.045 - rifle_up * 0.015 + rifle_right * 0.015
    solve_two_bone_ik(rig, "RightArm", "RightForeArm", "RightHand", wrist_r, pole_r)

    if use_hand_to_grip and HAND_TO_GRIP_LOCAL is not None:
        # Exact hand orientation so BoneAttachment3D + HAND_TO_GRIP_LOCAL matches rifle_mat!
        desired_hand_mat = rifle_mat @ HAND_TO_GRIP_LOCAL.inverted()
        # Keep hand at wrist head (from IK) and apply exact rotation
        cur_head = rig.pose.bones["RightHand"].head.copy()
        desired_hand_mat.translation = cur_head
        set_bone_world_matrix(rig, "RightHand", desired_hand_mat)
    else:
        orient_hand_for_grip(rig, "RightHand", rifle_up, (rifle_fwd - rifle_up * 0.25).normalized())
        # Record exact HAND_TO_GRIP_LOCAL in Aim_Idle pose!
        HAND_TO_GRIP_LOCAL = rig.pose.bones["RightHand"].matrix.inverted() @ rifle_mat

    curl_fingers(rig, "r", curl_deg=66.0, thumb_deg=42.0)

    # Left arm IK to foregrip (or reload override)
    sh_l = rig.pose.bones["LeftArm"].head.copy()
    pole_l = sh_l + Vector((0.28, 0.08, -0.60))
    wrist_l = foregrip_pos - rifle_fwd * 0.04 - rifle_up * 0.02 - rifle_right * 0.025
    solve_two_bone_ik(rig, "LeftArm", "LeftForeArm", "LeftHand", wrist_l, pole_l)
    orient_hand_for_grip(rig, "LeftHand", -rifle_right, (rifle_fwd + rifle_up * 0.35).normalized())
    curl_fingers(rig, "l", curl_deg=left_curl, thumb_deg=30.0)


def keyframe_all_pose_bones(rig, frame):
    """Insert location (Hips only) and rotation_quaternion keyframes for all pose bones (Root locked!)."""
    for pb in rig.pose.bones:
        if pb.name == "Root":
            continue
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        if pb.name == "Hips":
            pb.keyframe_insert(data_path="location", frame=frame)


def build_action(rig, name, num_frames, sample_frames, pose_fn, loop=True):
    """Create a named Blender Action at 30 fps starting at frame 0 (time 0.0)."""
    if name in bpy.data.actions:
        bpy.data.actions.remove(bpy.data.actions[name])
    act = bpy.data.actions.new(name=name)
    act.use_fake_user = True
    rig.animation_data_create()
    rig.animation_data.action = act

    for f in sample_frames:
        t = (f / float(num_frames)) if num_frames > 0 else 0.0
        reset_pose(rig)
        pose_fn(t, f)
        keyframe_all_pose_bones(rig, f)

    # Set clean Bezier interpolation (vector/smooth) and exact frame range
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.handle_left_type = 'AUTO_CLAMPED'
            kp.handle_right_type = 'AUTO_CLAMPED'
    act.use_frame_range = True
    act.frame_start = 0.0
    act.frame_end = float(num_frames)
    return act


def build_all_animations(rig):
    """Author all 11 contract animations on `rig` (must already have contract bone names)."""
    global HAND_TO_GRIP_LOCAL
    HAND_TO_GRIP_LOCAL = None
    bpy.context.scene.render.fps = 30
    M = get_rest_metrics(rig)
    fz = M["foot_z"]
    sx = min(0.15, max(0.11, M["stance_x"] * 0.85))  # natural shoulder-width stance

    # =========================================================================
    # 1. Aim_Idle (FIRST so HAND_TO_GRIP_LOCAL is calibrated from frame 0!)
    #    60 frames (2.00s) L: Tactical combat stance, rifle shouldered & aimed dead straight -Y
    # =========================================================================
    def pose_aim_idle(t, f, recoil=0.0):
        breath = math.sin(2.0 * math.pi * t)
        # Drop hips slightly for grounded combat stance
        translate_hips_world(rig, (0.0, 0.02, -0.055 + breath * 0.004))
        # Subtle combat blade: hips yaw +14 deg (right side slightly back), torso counter-twists to aim forward
        rotate_bone_euler_world(rig, "Hips", pitch_deg=4.0, yaw_deg=14.0)
        rotate_bone_euler_world(rig, "Spine", pitch_deg=5.0 - recoil * 4.5, yaw_deg=4.0)
        rotate_bone_euler_world(rig, "Spine1", pitch_deg=4.0 - recoil * 5.5, yaw_deg=4.0)
        rotate_bone_euler_world(rig, "Chest", pitch_deg=3.0 + breath * 0.8 - recoil * 6.5, yaw_deg=4.0)
        rotate_bone_euler_world(rig, "Neck", pitch_deg=-5.0 + recoil * 3.0, yaw_deg=-10.0, roll_deg=-4.0)
        rotate_bone_euler_world(rig, "Head", pitch_deg=-4.0 + recoil * 2.5, yaw_deg=-14.0, roll_deg=-5.0)

        # Plant feet firmly on floor (left foot forward, right foot staggered back)
        fl = Vector((sx + 0.02, -0.14, fz))
        fr = Vector((-sx - 0.03, 0.14, fz))
        solve_two_bone_ik(rig, "LeftUpLeg", "LeftLeg", "LeftFoot", fl, fl + Vector((0.06, -0.60, 0.35)))
        solve_two_bone_ik(rig, "RightUpLeg", "RightLeg", "RightFoot", fr, fr + Vector((-0.14, -0.55, 0.35)))
        orient_foot_flat(rig, "LeftFoot", "LeftToeBase", (0.08, -1.0, 0.0))
        orient_foot_flat(rig, "RightFoot", "RightToeBase", (-0.32, -0.95, 0.0))

        # Rifle shouldered cleanly at right cheek, barrel dead straight along -Y!
        # Recoil kicks rifle slightly back (+Y) and pitches muzzle up (+Z)
        r_pos = Vector((-0.090, -0.285 + recoil * 0.040, 1.375 + breath * 0.005 + recoil * 0.014))
        r_fwd = Vector((0.0, -1.0, recoil * 0.10)).normalized()
        r_mat = make_rifle_matrix(r_pos, r_fwd, (0.0, 0.0, 1.0))
        pose_armed_arms(rig, r_mat, use_hand_to_grip=(HAND_TO_GRIP_LOCAL is not None))

    build_action(rig, "Aim_Idle", 60, [0, 15, 30, 45, 60], lambda t, f: pose_aim_idle(t, f, 0.0), loop=True)

    # =========================================================================
    # 2. Fire: 8 frames (0.267s), one-shot
    #    Starts & ends at EXACT Aim_Idle f0 pose; upper-body recoil only!
    # =========================================================================
    recoil_curve = {0: 0.0, 1: 0.92, 2: 1.0, 4: 0.42, 6: 0.10, 8: 0.0}
    build_action(rig, "Fire", 8, [0, 1, 2, 4, 6, 8],
                 lambda t, f: pose_aim_idle(0.0, f, recoil=recoil_curve[f]), loop=False)

    # =========================================================================
    # 3. Idle: 60 frames (2.00s) L
    #    Relaxed alert low-ready stance, gentle breathing & subtle weight shift
    # =========================================================================
    def pose_idle(t, f):
        breath = math.sin(2.0 * math.pi * t)
        sway = math.sin(2.0 * math.pi * t) * 0.008
        translate_hips_world(rig, (sway, 0.01, -0.025 + breath * 0.004))
        rotate_bone_euler_world(rig, "Hips", pitch_deg=1.5, yaw_deg=8.0)
        rotate_bone_euler_world(rig, "Spine", pitch_deg=2.0 + breath * 0.6, yaw_deg=2.0)
        rotate_bone_euler_world(rig, "Spine1", pitch_deg=1.5 + breath * 0.6, yaw_deg=2.0)
        rotate_bone_euler_world(rig, "Chest", pitch_deg=1.0 + breath * 0.8, yaw_deg=2.0)
        rotate_bone_euler_world(rig, "Neck", pitch_deg=-1.5, yaw_deg=-6.0)
        rotate_bone_euler_world(rig, "Head", pitch_deg=-1.0 + breath * 1.0, yaw_deg=-8.0 + math.sin(2.0 * math.pi * t) * 3.0)

        fl = Vector((sx + 0.01, -0.06, fz))
        fr = Vector((-sx - 0.02, 0.08, fz))
        solve_two_bone_ik(rig, "LeftUpLeg", "LeftLeg", "LeftFoot", fl, fl + Vector((0.05, -0.60, 0.35)))
        solve_two_bone_ik(rig, "RightUpLeg", "RightLeg", "RightFoot", fr, fr + Vector((-0.10, -0.58, 0.35)))
        orient_foot_flat(rig, "LeftFoot", "LeftToeBase", (0.08, -1.0, 0.0))
        orient_foot_flat(rig, "RightFoot", "RightToeBase", (-0.22, -0.97, 0.0))

        # Rifle held in low-ready across chest (muzzle angled ~26 deg down & slightly left)
        r_pos = Vector((-0.11 + sway, -0.27, 1.15 + breath * 0.006))
        r_fwd = Vector((0.28, -0.84, -0.46)).normalized()
        r_mat = make_rifle_matrix(r_pos, r_fwd, (0.0, 0.0, 1.0))
        pose_armed_arms(rig, r_mat, use_hand_to_grip=True)

    build_action(rig, "Idle", 60, [0, 15, 30, 45, 60], pose_idle, loop=True)

    # =========================================================================
    # 4. Walk: 30 frames (1.00s) L
    #    In-place tactical combat walk (rifle at combat-ready, crisp foot roll & hip bob)
    # =========================================================================
    def pose_walk(t, f):
        ph = 2.0 * math.pi * t
        bob = -0.045 + 0.026 * math.cos(2.0 * ph)  # lowest at contact, highest at passing
        sway = 0.024 * math.sin(ph)
        translate_hips_world(rig, (sway, 0.0, bob))
        rotate_bone_euler_world(rig, "Hips", pitch_deg=4.5, yaw_deg=6.0 * math.cos(ph), roll_deg=-2.5 * math.sin(ph))
        rotate_bone_euler_world(rig, "Spine", pitch_deg=3.0, yaw_deg=-2.5 * math.cos(ph))
        rotate_bone_euler_world(rig, "Spine1", pitch_deg=2.0, yaw_deg=-2.5 * math.cos(ph))
        rotate_bone_euler_world(rig, "Chest", pitch_deg=2.0, yaw_deg=4.0 - 2.0 * math.cos(ph))
        rotate_bone_euler_world(rig, "Neck", pitch_deg=-3.5, yaw_deg=-2.0)
        rotate_bone_euler_world(rig, "Head", pitch_deg=-3.5, yaw_deg=-2.0)

        stride = 0.28
        lift_h = 0.095
        for side_sgn, leg_p, phase_off in ((1, "Left", 0.0), (-1, "Right", math.pi)):
            p = ph + phase_off
            y_pos = -stride * math.sin(p)  # -Y is forward!
            # Lift during swing (cos(p) > 0 means moving forward -Y)
            swing = max(0.0, math.cos(p))
            z_pos = fz + lift_h * (swing ** 1.2)
            # Foot pitch: heel strike when y_pos most negative & low; toe-off when y_pos most positive
            foot_pitch = 16.0 * math.sin(p) * (0.4 + 0.6 * swing)
            fp = Vector((side_sgn * sx, y_pos, z_pos))
            pole = fp + Vector((side_sgn * 0.04, -0.65, 0.35))
            solve_two_bone_ik(rig, f"{leg_p}UpLeg", f"{leg_p}Leg", f"{leg_p}Foot", fp, pole)
            orient_foot_flat(rig, f"{leg_p}Foot", f"{leg_p}ToeBase", (0.0, -1.0, 0.0), pitch_deg=foot_pitch)

        # Rifle held steady at combat ready with subtle walk bob
        r_pos = Vector((-0.10 + sway * 0.6, -0.30, 1.23 + bob * 0.65))
        r_fwd = Vector((0.18, -0.94, -0.26)).normalized()
        r_mat = make_rifle_matrix(r_pos, r_fwd, (0.0, 0.0, 1.0))
        pose_armed_arms(rig, r_mat, use_hand_to_grip=True)

    build_action(rig, "Walk", 30, list(range(0, 31, 3)), pose_walk, loop=True)

    # =========================================================================
    # 5. Run: 24 frames (0.80s) L
    #    Athletic combat sprint (forward torso lean, dynamic knee drive, rifle carried tight)
    # =========================================================================
    def pose_run(t, f):
        ph = 2.0 * math.pi * t
        bob = -0.095 + 0.050 * math.cos(2.0 * ph)
        sway = 0.032 * math.sin(ph)
        translate_hips_world(rig, (sway, -0.02, bob))
        rotate_bone_euler_world(rig, "Hips", pitch_deg=11.0, yaw_deg=11.0 * math.cos(ph), roll_deg=-4.0 * math.sin(ph))
        rotate_bone_euler_world(rig, "Spine", pitch_deg=6.0, yaw_deg=-4.0 * math.cos(ph))
        rotate_bone_euler_world(rig, "Spine1", pitch_deg=5.0, yaw_deg=-4.0 * math.cos(ph))
        rotate_bone_euler_world(rig, "Chest", pitch_deg=4.0, yaw_deg=-3.0 * math.cos(ph))
        rotate_bone_euler_world(rig, "Neck", pitch_deg=-10.0)
        rotate_bone_euler_world(rig, "Head", pitch_deg=-10.0)

        stride = 0.42
        lift_h = 0.19
        for side_sgn, leg_p, phase_off in ((1, "Left", 0.0), (-1, "Right", math.pi)):
            p = ph + phase_off
            y_pos = -stride * math.sin(p)
            swing = max(0.0, math.cos(p))
            z_pos = fz + lift_h * (swing ** 1.1)
            foot_pitch = 24.0 * math.sin(p)
            fp = Vector((side_sgn * sx, y_pos, z_pos))
            pole = fp + Vector((side_sgn * 0.05, -0.75, 0.40))
            solve_two_bone_ik(rig, f"{leg_p}UpLeg", f"{leg_p}Leg", f"{leg_p}Foot", fp, pole)
            orient_foot_flat(rig, f"{leg_p}Foot", f"{leg_p}ToeBase", (0.0, -1.0, 0.0), pitch_deg=foot_pitch)

        # Rifle held across chest at high-port sprint angle
        r_pos = Vector((-0.11 + sway * 0.8 + 0.02 * math.cos(ph), -0.32, 1.19 + bob * 0.75))
        r_fwd = Vector((0.36, -0.87, -0.30 + 0.05 * math.sin(2.0 * ph))).normalized()
        r_mat = make_rifle_matrix(r_pos, r_fwd, (0.0, 0.0, 1.0))
        pose_armed_arms(rig, r_mat, use_hand_to_grip=True)

    build_action(rig, "Run", 24, list(range(0, 25, 2)), pose_run, loop=True)

    # =========================================================================
    # 6. Reload: 60 frames (2.00s), one-shot
    #    Starts & ends cleanly at Aim_Idle f0; rifle cants slightly left while left hand
    #    reaches magwell -> drops/grabs mag from waist pouch -> inserts -> slaps bolt!
    # =========================================================================
    def pose_reload(t, f):
        # Smooth envelope (0 at start/end, 1 in middle)
        if f <= 8:
            env = f / 8.0
        elif f >= 52:
            env = (60 - f) / 8.0
        else:
            env = 1.0
        env = env * env * (3.0 - 2.0 * env)

        translate_hips_world(rig, (0.0, 0.02, -0.055 - 0.015 * env))
        rotate_bone_euler_world(rig, "Hips", pitch_deg=4.0, yaw_deg=14.0)
        rotate_bone_euler_world(rig, "Spine", pitch_deg=5.0 + 3.0 * env, yaw_deg=4.0)
        rotate_bone_euler_world(rig, "Spine1", pitch_deg=4.0 + 2.0 * env, yaw_deg=4.0)
        rotate_bone_euler_world(rig, "Chest", pitch_deg=3.0 + 2.0 * env, yaw_deg=4.0)
        rotate_bone_euler_world(rig, "Neck", pitch_deg=-5.0 + 12.0 * env, yaw_deg=-10.0, roll_deg=-4.0)
        rotate_bone_euler_world(rig, "Head", pitch_deg=-4.0 + 10.0 * env, yaw_deg=-14.0, roll_deg=-5.0)

        fl = Vector((sx + 0.02, -0.14, fz))
        fr = Vector((-sx - 0.03, 0.14, fz))
        solve_two_bone_ik(rig, "LeftUpLeg", "LeftLeg", "LeftFoot", fl, fl + Vector((0.06, -0.60, 0.35)))
        solve_two_bone_ik(rig, "RightUpLeg", "RightLeg", "RightFoot", fr, fr + Vector((-0.14, -0.55, 0.35)))
        orient_foot_flat(rig, "LeftFoot", "LeftToeBase", (0.08, -1.0, 0.0))
        orient_foot_flat(rig, "RightFoot", "RightToeBase", (-0.32, -0.95, 0.0))

        # Rifle tilts up & cants slightly during reload, returns to exact Aim_Idle at f=0 and f=60
        r_pos = Vector((-0.090 + 0.035 * env, -0.285 + 0.035 * env, 1.375 - 0.085 * env))
        r_fwd = Vector((0.18 * env, -1.0, 0.24 * env)).normalized()
        r_up = Vector((-0.28 * env, 0.0, 1.0)).normalized()
        r_mat = make_rifle_matrix(r_pos, r_fwd, r_up)

        # Left hand trajectory through reload phases
        foregrip = r_mat @ Vector((0.0, 0.285, 0.045))
        magwell = r_mat @ Vector((0.02, 0.13, -0.06))
        belt_pouch = Vector((0.18, -0.12, 0.96))
        bolt_catch = r_mat @ Vector((0.04, 0.08, 0.11))

        if f == 0 or f == 60:
            lh_tgt = None
        elif f <= 12:
            u = f / 12.0
            lh_tgt = foregrip.lerp(magwell, u)
        elif f <= 24:
            u = (f - 12) / 12.0
            lh_tgt = magwell.lerp(belt_pouch, u)
        elif f <= 30:
            lh_tgt = belt_pouch
        elif f <= 42:
            u = (f - 30) / 12.0
            lh_tgt = belt_pouch.lerp(magwell, u)
        elif f <= 48:
            u = (f - 42) / 6.0
            lh_tgt = magwell.lerp(bolt_catch, u)
        else:
            u = (f - 48) / 12.0
            lh_tgt = bolt_catch.lerp(foregrip, u)

        pose_armed_arms(rig, r_mat, use_hand_to_grip=True, left_target_override=lh_tgt)

    build_action(rig, "Reload", 60, [0, 6, 12, 18, 24, 30, 36, 42, 48, 54, 60], pose_reload, loop=False)

    # =========================================================================
    # 7. Hit: 12 frames (0.40s), one-shot
    #    Sharp stagger back from bullet impact, then recovery
    # =========================================================================
    hit_env = {0: 0.0, 2: 0.85, 4: 1.0, 7: 0.45, 10: 0.12, 12: 0.0}

    def pose_hit(t, f):
        e = hit_env[f]
        translate_hips_world(rig, (0.015 * e, 0.055 * e, -0.055 - 0.04 * e))
        rotate_bone_euler_world(rig, "Hips", pitch_deg=4.0 - 8.0 * e, yaw_deg=14.0 - 10.0 * e)
        rotate_bone_euler_world(rig, "Spine", pitch_deg=5.0 - 12.0 * e, yaw_deg=4.0 - 8.0 * e)
        rotate_bone_euler_world(rig, "Spine1", pitch_deg=4.0 - 12.0 * e, yaw_deg=4.0 - 6.0 * e)
        rotate_bone_euler_world(rig, "Chest", pitch_deg=3.0 - 10.0 * e, yaw_deg=4.0 - 8.0 * e, roll_deg=-8.0 * e)
        rotate_bone_euler_world(rig, "Neck", pitch_deg=-5.0 - 14.0 * e, yaw_deg=-10.0 + 8.0 * e)
        rotate_bone_euler_world(rig, "Head", pitch_deg=-4.0 - 12.0 * e, yaw_deg=-14.0 + 10.0 * e)

        fl = Vector((sx + 0.02, -0.14, fz))
        fr = Vector((-sx - 0.03, 0.14, fz))
        solve_two_bone_ik(rig, "LeftUpLeg", "LeftLeg", "LeftFoot", fl, fl + Vector((0.06, -0.60, 0.35)))
        solve_two_bone_ik(rig, "RightUpLeg", "RightLeg", "RightFoot", fr, fr + Vector((-0.14, -0.55, 0.35)))
        orient_foot_flat(rig, "LeftFoot", "LeftToeBase", (0.08, -1.0, 0.0))
        orient_foot_flat(rig, "RightFoot", "RightToeBase", (-0.32, -0.95, 0.0))

        r_pos = Vector((-0.090 - 0.04 * e, -0.285 + 0.09 * e, 1.375 + 0.04 * e))
        r_fwd = Vector((-0.15 * e, -1.0, 0.32 * e)).normalized()
        r_mat = make_rifle_matrix(r_pos, r_fwd, (0.0, 0.0, 1.0))
        pose_armed_arms(rig, r_mat, use_hand_to_grip=True)

    build_action(rig, "Hit", 12, [0, 2, 4, 7, 10, 12], pose_hit, loop=False)

    # =========================================================================
    # 8. Death: 45 frames (1.50s), one-shot, holds final pose cleanly on ground (Z >= 0.06)
    # =========================================================================
    def pose_death(t, f):
        # 0..10: stagger & knees buckle; 10..32: collapse backward onto ground; 32..45: hold final settled pose
        u = min(1.0, f / 34.0)
        s = u * u * (3.0 - 2.0 * u)
        fall = max(0.0, (f - 8.0) / 26.0)
        fall = min(1.0, fall)
        fs = fall * fall * (3.0 - 2.0 * fall)

        hips_rest_z = M["hips"].z
        # Drop hips down to lying height (~0.13m above ground so pelvis/back rest on floor without clipping!)
        target_hips_z = 0.135
        dz = (target_hips_z - hips_rest_z) * fs - 0.16 * s * (1.0 - fs)
        dy = 0.22 * fs  # settle slightly backward in +Y (local) within bounding capsule
        translate_hips_world(rig, (0.03 * fs, dy, dz))

        # Pitch whole body backward onto back (-86 deg around +X) with slight organic twist
        rotate_bone_euler_world(rig, "Hips", pitch_deg=-85.0 * fs - 10.0 * s * (1.0 - fs), yaw_deg=12.0 * fs, roll_deg=-10.0 * fs)
        rotate_bone_euler_world(rig, "Spine", pitch_deg=-3.0 * fs + 8.0 * s * (1.0 - fs))
        rotate_bone_euler_world(rig, "Spine1", pitch_deg=-2.0 * fs)
        rotate_bone_euler_world(rig, "Chest", pitch_deg=4.0 * fs, roll_deg=6.0 * fs)
        rotate_bone_euler_world(rig, "Neck", pitch_deg=12.0 * fs, yaw_deg=15.0 * fs)
        rotate_bone_euler_world(rig, "Head", pitch_deg=10.0 * fs, yaw_deg=18.0 * fs, roll_deg=14.0 * fs)

        # Legs sprawl naturally on ground (Z >= fz)
        fl = Vector((sx + 0.12 * fs, -0.62 * fs - 0.08 * (1.0 - fs), fz + 0.02 * fs))
        fr = Vector((-sx - 0.08 * fs, -0.52 * fs + 0.06 * (1.0 - fs), fz + 0.02 * fs))
        solve_two_bone_ik(rig, "LeftUpLeg", "LeftLeg", "LeftFoot", fl, fl + Vector((0.20, 0.20, 0.45)))
        solve_two_bone_ik(rig, "RightUpLeg", "RightLeg", "RightFoot", fr, fr + Vector((-0.25, 0.15, 0.45)))
        orient_foot_flat(rig, "LeftFoot", "LeftToeBase", (0.25, -0.4, 0.85))
        orient_foot_flat(rig, "RightFoot", "RightToeBase", (-0.35, -0.35, 0.85))

        # Arms drop limp beside torso on floor (Z >= 0.10)
        hl = Vector((0.46 * fs + 0.25 * (1.0 - fs), 0.18 * fs - 0.15 * (1.0 - fs), 0.11 * fs + 1.05 * (1.0 - fs)))
        hr = Vector((-0.44 * fs - 0.22 * (1.0 - fs), 0.30 * fs - 0.15 * (1.0 - fs), 0.11 * fs + 1.05 * (1.0 - fs)))
        solve_two_bone_ik(rig, "LeftArm", "LeftForeArm", "LeftHand", hl, hl + Vector((0.30, 0.25, 0.15)))
        solve_two_bone_ik(rig, "RightArm", "RightForeArm", "RightHand", hr, hr + Vector((-0.30, 0.25, 0.15)))
        curl_fingers(rig, "l", 25.0, 15.0)
        curl_fingers(rig, "r", 30.0, 20.0)

    build_action(rig, "Death", 45, [0, 6, 12, 18, 24, 30, 34, 40, 45], pose_death, loop=False)

    # =========================================================================
    # 9. Kneel_Idle: 60 frames (2.00s) L
    #    Tactical kneel on right knee, left foot planted forward, upright torso
    #    slightly pitched forward (+10 deg) so Rookie's backpack clears ground & calves!
    # =========================================================================
    def pose_kneel_idle(t, f):
        breath = math.sin(2.0 * math.pi * t)
        # Drop hips by ~0.39m (hips at ~0.58m -> backpack bottom at ~0.85m, huge ground clearance!)
        translate_hips_world(rig, (0.0, 0.04, -0.39 + breath * 0.005))
        rotate_bone_euler_world(rig, "Hips", pitch_deg=8.0, yaw_deg=12.0)
        rotate_bone_euler_world(rig, "Spine", pitch_deg=6.0 + breath * 0.6)
        rotate_bone_euler_world(rig, "Spine1", pitch_deg=5.0 + breath * 0.6)
        rotate_bone_euler_world(rig, "Chest", pitch_deg=3.0 + breath * 0.8)
        rotate_bone_euler_world(rig, "Neck", pitch_deg=-8.0, yaw_deg=-6.0)
        rotate_bone_euler_world(rig, "Head", pitch_deg=-9.0 + breath * 1.2, yaw_deg=-6.0 + math.sin(2.0 * math.pi * t) * 4.0)

        # Left foot firmly planted forward on floor, knee bent ~90 deg forward
        fl = Vector((sx + 0.05, -0.32, fz))
        solve_two_bone_ik(rig, "LeftUpLeg", "LeftLeg", "LeftFoot", fl, fl + Vector((0.06, -0.50, 0.65)))
        orient_foot_flat(rig, "LeftFoot", "LeftToeBase", (0.12, -1.0, 0.0))

        # Right knee resting just above floor (~0.07m), right foot tucked behind on toes
        fr = Vector((-sx - 0.04, 0.44, fz + 0.06))
        solve_two_bone_ik(rig, "RightUpLeg", "RightLeg", "RightFoot", fr, Vector((-sx - 0.05, -0.15, -0.25)))
        orient_foot_flat(rig, "RightFoot", "RightToeBase", (0.0, -0.5, -0.86))

        # Rifle held ready / hands braced cleanly at kneeling chest height
        r_pos = Vector((-0.095, -0.32, 0.99 + breath * 0.006))
        r_fwd = Vector((0.06, -0.99, -0.05)).normalized()
        r_mat = make_rifle_matrix(r_pos, r_fwd, (0.0, 0.0, 1.0))
        pose_armed_arms(rig, r_mat, use_hand_to_grip=True)

    build_action(rig, "Kneel_Idle", 60, [0, 15, 30, 45, 60], pose_kneel_idle, loop=True)

    # =========================================================================
    # 10. Walk_Carry (Rookie): 30 frames (1.00s) L
    #     Brisk purposeful walk leaning slightly forward against heavy ignition-cell pack,
    #     hands holding the pack shoulder straps near upper chest!
    # =========================================================================
    def pose_walk_carry(t, f):
        ph = 2.0 * math.pi * t
        bob = -0.055 + 0.028 * math.cos(2.0 * ph)
        sway = 0.026 * math.sin(ph)
        translate_hips_world(rig, (sway, -0.02, bob))
        rotate_bone_euler_world(rig, "Hips", pitch_deg=8.0, yaw_deg=7.0 * math.cos(ph), roll_deg=-3.0 * math.sin(ph))
        rotate_bone_euler_world(rig, "Spine", pitch_deg=5.0, yaw_deg=-2.5 * math.cos(ph))
        rotate_bone_euler_world(rig, "Spine1", pitch_deg=4.0, yaw_deg=-2.5 * math.cos(ph))
        rotate_bone_euler_world(rig, "Chest", pitch_deg=3.0, yaw_deg=-2.0 * math.cos(ph))
        rotate_bone_euler_world(rig, "Neck", pitch_deg=-8.0)
        rotate_bone_euler_world(rig, "Head", pitch_deg=-8.0, yaw_deg=4.0 * math.sin(ph))

        stride = 0.29
        lift_h = 0.095
        for side_sgn, leg_p, phase_off in ((1, "Left", 0.0), (-1, "Right", math.pi)):
            p = ph + phase_off
            y_pos = -stride * math.sin(p)
            swing = max(0.0, math.cos(p))
            z_pos = fz + lift_h * (swing ** 1.2)
            foot_pitch = 16.0 * math.sin(p) * (0.4 + 0.6 * swing)
            fp = Vector((side_sgn * sx, y_pos, z_pos))
            pole = fp + Vector((side_sgn * 0.04, -0.65, 0.35))
            solve_two_bone_ik(rig, f"{leg_p}UpLeg", f"{leg_p}Leg", f"{leg_p}Foot", fp, pole)
            orient_foot_flat(rig, f"{leg_p}Foot", f"{leg_p}ToeBase", (0.0, -1.0, 0.0), pitch_deg=foot_pitch)

        # Both hands gripping the backpack shoulder straps on upper chest!
        chest_pos = rig.pose.bones["Chest"].tail.copy()
        hl = chest_pos + Vector((0.15, -0.15, -0.02 + 0.01 * math.sin(ph)))
        hr = chest_pos + Vector((-0.15, -0.15, -0.02 - 0.01 * math.sin(ph)))
        solve_two_bone_ik(rig, "LeftArm", "LeftForeArm", "LeftHand", hl, hl + Vector((0.30, 0.15, -0.45)))
        solve_two_bone_ik(rig, "RightArm", "RightForeArm", "RightHand", hr, hr + Vector((-0.30, 0.15, -0.45)))
        orient_hand_for_grip(rig, "LeftHand", (0, 0, 1), (-0.4, 0.3, 0.85))
        orient_hand_for_grip(rig, "RightHand", (0, 0, 1), (0.4, 0.3, 0.85))
        curl_fingers(rig, "l", 70.0, 40.0)
        curl_fingers(rig, "r", 70.0, 40.0)

    build_action(rig, "Walk_Carry", 30, list(range(0, 31, 3)), pose_walk_carry, loop=True)

    # =========================================================================
    # 11. Panic (Rookie): 30 frames (1.00s) L
    #     Hunkered startled flinch loop: crouched low, hands raised near helmet/chest,
    #     anxiously glancing left & right under fire!
    # =========================================================================
    def pose_panic(t, f):
        ph = 2.0 * math.pi * t
        shiver = math.sin(2.0 * ph)
        glance = math.sin(ph)
        translate_hips_world(rig, (0.015 * glance, 0.02, -0.22 + 0.014 * shiver))
        rotate_bone_euler_world(rig, "Hips", pitch_deg=14.0, yaw_deg=5.0 * glance)
        rotate_bone_euler_world(rig, "Spine", pitch_deg=10.0 + 2.0 * shiver)
        rotate_bone_euler_world(rig, "Spine1", pitch_deg=8.0 + 2.0 * shiver)
        rotate_bone_euler_world(rig, "Chest", pitch_deg=6.0, yaw_deg=8.0 * glance)
        rotate_bone_euler_world(rig, "Neck", pitch_deg=-12.0, yaw_deg=14.0 * glance)
        rotate_bone_euler_world(rig, "Head", pitch_deg=-10.0 + 4.0 * shiver, yaw_deg=22.0 * glance, roll_deg=-6.0 * glance)

        fl = Vector((sx + 0.05, -0.10, fz))
        fr = Vector((-sx - 0.05, 0.08, fz))
        solve_two_bone_ik(rig, "LeftUpLeg", "LeftLeg", "LeftFoot", fl, fl + Vector((0.12, -0.60, 0.35)))
        solve_two_bone_ik(rig, "RightUpLeg", "RightLeg", "RightFoot", fr, fr + Vector((-0.12, -0.60, 0.35)))
        orient_foot_flat(rig, "LeftFoot", "LeftToeBase", (0.15, -0.99, 0.0))
        orient_foot_flat(rig, "RightFoot", "RightToeBase", (-0.15, -0.99, 0.0))

        # Hands raised defensively near face/helmet
        head_pos = rig.pose.bones["Head"].head.copy()
        hl = head_pos + Vector((0.20, -0.20, -0.02 + 0.02 * shiver))
        hr = head_pos + Vector((-0.20, -0.20, -0.02 - 0.02 * shiver))
        solve_two_bone_ik(rig, "LeftArm", "LeftForeArm", "LeftHand", hl, hl + Vector((0.25, -0.10, -0.50)))
        solve_two_bone_ik(rig, "RightArm", "RightForeArm", "RightHand", hr, hr + Vector((-0.25, -0.10, -0.50)))
        orient_hand_for_grip(rig, "LeftHand", (0, -1, 0), (0.0, -0.3, 0.95))
        orient_hand_for_grip(rig, "RightHand", (0, -1, 0), (0.0, -0.3, 0.95))
        curl_fingers(rig, "l", 20.0, 15.0)
        curl_fingers(rig, "r", 20.0, 15.0)

    build_action(rig, "Panic", 30, list(range(0, 31, 3)), pose_panic, loop=True)

    # Reset rig to neutral T/A-pose before saving
    reset_pose(rig)
    rig.animation_data.action = bpy.data.actions["Idle"]
    return HAND_TO_GRIP_LOCAL


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bm, rig = create_standardized_human(target_height=1.80)
    h2g = build_all_animations(rig)

    print("[ANIM_LIB] Bones:", len(rig.data.bones))
    missing = [b for b in CONTRACT_BONES if b not in rig.data.bones]
    print("[ANIM_LIB] Missing contract bones:", missing)
    print("[ANIM_LIB] Actions created:", [(a.name, int(a.frame_start), int(a.frame_end)) for a in bpy.data.actions])
    loc, rot, scl = h2g.decompose()
    print(f"[ANIM_LIB] Blender RightHand->Grip transform: loc=({loc.x:.4f},{loc.y:.4f},{loc.z:.4f}), quat=({rot.w:.4f},{rot.x:.4f},{rot.y:.4f},{rot.z:.4f})")

    # Verify Aim_Idle foot heights and kneel heights
    for act_name in ["Idle", "Aim_Idle", "Kneel_Idle", "Death"]:
        rig.animation_data.action = bpy.data.actions[act_name]
        f_check = int(bpy.data.actions[act_name].frame_end) if act_name == "Death" else 0
        bpy.context.scene.frame_set(f_check)
        bpy.context.view_layer.update()
        lf = rig.pose.bones["LeftFoot"].head
        rf = rig.pose.bones["RightFoot"].head
        hips = rig.pose.bones["Hips"].head
        chest = rig.pose.bones["Chest"].head
        print(f"  [{act_name} f={f_check}] Hips.z={hips.z:.3f} Chest.z={chest.z:.3f} LFoot.z={lf.z:.3f} RFoot.z={rf.z:.3f}")

    # Restore neutral pose for clean file
    rig.animation_data.action = None
    reset_pose(rig)

    os.makedirs(os.path.dirname(ANIM_LIB_BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=ANIM_LIB_BLEND)
    print(f"[ANIM_LIB] Saved {ANIM_LIB_BLEND}")


if __name__ == "__main__":
    main()
