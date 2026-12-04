"""Shared hard-surface gear modeling, weight assignment/transfer, cleanup,
glTF export, and preview rendering utilities for charNeon characters.
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix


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


def cylindrical_uv_z(obj, z_min, z_max):
    """Cylindrical UV wrap around Z axis mapped to [0..1] V height (great for hi-vis vests & packs)."""
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    span = max(1e-4, z_max - z_min)
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            u = (math.atan2(v.y, v.x) / (2.0 * math.pi)) % 1.0
            w = max(0.0, min(1.0, (v.z - z_min) / span))
            uv_layer[li].uv = (u, w)


def smooth_by_angle(obj, angle_deg=40.0):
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


def make_beveled_box(name, center, size, rot_deg=(0, 0, 0), bevel=0.005, segs=2, mat=None):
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


def make_cylinder(name, center, r1, length, axis='Z', segs=16, r2=None, bevel=0.002, mat=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r1, radius2=(r1 if r2 is None else r2), depth=length)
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


def make_helmet_dome(name, center, rx, ry, rz, cut_z_ratio=-0.22, ear_cut=False,
                     thickness=0.010, segs=24, rings=14, mat=None):
    """Build a smooth realistic contoured helmet/hard-hat shell dome with rim thickness."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    # Delete lower vertices below cut plane; optional high-cut FAST helmet ear arches
    to_del = []
    for v in bm.verts:
        cut = cut_z_ratio
        if ear_cut:
            # Raise rim over the ears (|x| > 0.65 and y near 0), lower slightly at nape (y > 0.35)
            if abs(v.co.x) > 0.62 and -0.35 < v.co.y < 0.40:
                cut = cut_z_ratio + 0.22
            elif v.co.y > 0.38:
                cut = cut_z_ratio - 0.14
            elif v.co.y < -0.45:
                cut = cut_z_ratio + 0.06  # brow line
        if v.co.z < cut:
            to_del.append(v)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context='VERTS')
    for v in bm.verts:
        # Subtle ergonomic flare near rim
        flare = 1.0 + max(0.0, -v.co.z) * 0.06
        v.co.x *= rx * flare
        v.co.y *= ry * flare
        v.co.z *= rz
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = center
    if mat:
        obj.data.materials.append(mat)

    if thickness > 0.0:
        sol = obj.modifiers.new("Solidify", 'SOLIDIFY')
        sol.thickness = thickness
        sol.offset = 1.0
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=sol.name)

    return obj


def join_and_clean(parts, name, uv_scale=4.0, custom_uv_fn=None):
    """Apply transforms to parts, assign UVs, join into a single clean mesh object."""
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name + "Mesh"
    if custom_uv_fn is not None:
        custom_uv_fn(obj)
    else:
        box_project_uv(obj, scale=uv_scale)
    smooth_by_angle(obj, 42.0)
    return obj


def bind_rigid_to_bone(obj, rig, bone_name):
    """Skin a rigid gear mesh 100% to a single contract bone."""
    obj.parent = rig
    obj.matrix_parent_inverse = Matrix.Identity(4)
    obj.vertex_groups.clear()
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')
    mod = obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = rig


def bind_vertical_blend(obj, rig, bone_low, bone_high, z_low, z_high):
    """Skin a torso gear mesh with smooth vertical weight blend between two spine/chest bones."""
    obj.parent = rig
    obj.matrix_parent_inverse = Matrix.Identity(4)
    obj.vertex_groups.clear()
    vg_lo = obj.vertex_groups.new(name=bone_low)
    vg_hi = obj.vertex_groups.new(name=bone_high)
    span = max(1e-4, z_high - z_low)
    for v in obj.data.vertices:
        w = max(0.0, min(1.0, (v.co.z - z_low) / span))
        if w < 1.0:
            vg_lo.add([v.index], 1.0 - w, 'REPLACE')
        if w > 0.0:
            vg_hi.add([v.index], w, 'REPLACE')
    mod = obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = rig


def transfer_weights_from_mesh(target_obj, source_obj, rig):
    """Transfer bone vertex group weights from source_obj (clothes/body) onto target_obj via Data Transfer."""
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

    # Normalize & ensure Armature modifier
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    mod = target_obj.modifiers.new("Armature", 'ARMATURE')
    mod.object = rig


def make_fitted_gloves_from_body(bm, rig, mat, name="TacticalGloves", inflate=0.0022):
    """Extract hand/wrist vertices from the MPFB basemesh to create anatomically exact,
    finger-rigged gloves with zero clipping!"""
    hand_bones = {b.name for b in rig.data.bones if any(k in b.name for k in
                  ("LeftHand", "RightHand", "index_", "middle_", "ring_", "pinky_", "thumb_"))}
    vg_indices = {bm.vertex_groups[bn].index for bn in hand_bones if bn in bm.vertex_groups}

    # Duplicate basemesh
    bpy.ops.object.select_all(action='DESELECT')
    bm.select_set(True)
    bpy.context.view_layer.objects.active = bm
    bpy.ops.object.duplicate()
    gloves = bpy.context.view_layer.objects.active
    gloves.name = name
    gloves.data.name = name + "Mesh"

    # Remove non-Armature modifiers from duplicate first (mask modifiers already applied on bm!)
    for md in list(gloves.modifiers):
        if md.type != 'ARMATURE':
            gloves.modifiers.remove(md)

    # Keep only vertices strongly weighted to hand/finger bones
    bpy.ops.object.mode_set(mode='EDIT')
    bme = bmesh.from_edit_mesh(gloves.data)
    bme.verts.ensure_lookup_table()
    keep = set()
    for v in gloves.data.vertices:
        w_hand = sum(g.weight for g in v.groups if g.group in vg_indices)
        if w_hand > 0.25:
            keep.add(v.index)
    # Delete vertices not in hand region
    to_del = [v for v in bme.verts if v.index not in keep]
    if to_del:
        bmesh.ops.delete(bme, geom=to_del, context='VERTS')
    # Inflate slightly outward along vertex normals so gloves wrap cleanly over skin
    bme.normal_update()
    for v in bme.verts:
        v.co += v.normal * inflate
    bmesh.update_edit_mesh(gloves.data)
    bpy.ops.object.mode_set(mode='OBJECT')

    gloves.data.materials.clear()
    gloves.data.materials.append(mat)
    box_project_uv(gloves, scale=8.0)
    return gloves


def finalize_basemesh_and_decimate(bm, decimate_ratio=0.45):
    """Apply all MASK modifiers (removing helpers & clothes-hidden torso/leg geometry),
    then cleanly decimate remaining visible head/hands while preserving weights & UVs."""
    bpy.ops.object.select_all(action='DESELECT')
    bm.select_set(True)
    bpy.context.view_layer.objects.active = bm

    # Temporarily remove Armature modifier, apply masks & decimate, then re-add Armature
    arm_obj = None
    for md in list(bm.modifiers):
        if md.type == 'ARMATURE':
            arm_obj = md.object
            bm.modifiers.remove(md)
    for md in list(bm.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=md.name)
        except Exception as e:
            print(f"[WARN] Could not apply modifier {md.name} on {bm.name}: {e}")

    if decimate_ratio < 0.99:
        dec = bm.modifiers.new("DecimateBody", 'DECIMATE')
        dec.ratio = decimate_ratio
        dec.use_collapse_triangulate = False
        bpy.ops.object.modifier_apply(modifier=dec.name)

    if arm_obj is not None:
        mod = bm.modifiers.new("Armature", 'ARMATURE')
        mod.object = arm_obj


def decimate_skinned_mesh(obj, ratio=0.72):
    """Lightly decimate a skinned mesh (e.g. shoes/hair/worksuit) while keeping Armature modifier intact."""
    if ratio >= 0.99:
        return
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    arm_obj = None
    for md in list(obj.modifiers):
        if md.type == 'ARMATURE':
            arm_obj = md.object
            obj.modifiers.remove(md)
    dec = obj.modifiers.new("DecimateMesh", 'DECIMATE')
    dec.ratio = ratio
    bpy.ops.object.modifier_apply(modifier=dec.name)
    if arm_obj is not None:
        mod = obj.modifiers.new("Armature", 'ARMATURE')
        mod.object = arm_obj


def get_mesh_bounds_z_slice(obj, z_min, z_max, max_abs_x=0.22):
    """Measure X/Y bounding box of a torso/waist mesh within a Z slice, excluding arms/sleeves."""
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    em = ev.to_mesh()
    pts = []
    for v in em.vertices:
        p = obj.matrix_world @ v.co
        if z_min <= p.z <= z_max and abs(p.x) <= max_abs_x:
            pts.append(p)
    ev.to_mesh_clear()
    if not pts:
        return (-0.17, 0.17, -0.13, 0.13)
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    return (min(xs), max(xs), min(ys), max(ys))


def total_scene_tris():
    deps = bpy.context.evaluated_depsgraph_get()
    total = 0
    details = []
    for obj in bpy.context.scene.objects:
        if obj.type != 'MESH':
            continue
        ev = obj.evaluated_get(deps)
        em = ev.to_mesh()
        em.calc_loop_triangles()
        t = len(em.loop_triangles)
        total += t
        details.append((obj.name, t))
        ev.to_mesh_clear()
    return total, details


def append_actions_from_library(anim_lib_path, action_names):
    """Append specific named actions from anim_lib.blend into current file."""
    with bpy.data.libraries.load(anim_lib_path, link=False) as (data_from, data_to):
        data_to.actions = [n for n in action_names if n in data_from.actions]
    loaded = [bpy.data.actions[n] for n in action_names if n in bpy.data.actions]
    for a in loaded:
        a.use_fake_user = True
    return loaded


def export_character_glb(rig, out_glb, allowed_actions):
    """Clean unused actions, ensure all images packed, export character GLB (+Y up, ACTIONS, WEBP)."""
    bpy.context.scene.render.fps = 30
    bpy.context.scene.render.fps_base = 1.0
    # Remove any actions not in allowed_actions so exported GLB has EXACT contract clips!
    allowed_set = set(allowed_actions)
    for act in list(bpy.data.actions):
        if act.name not in allowed_set:
            bpy.data.actions.remove(act)
        else:
            act.use_fake_user = True

    # Put rig in clean Idle pose before export (glTF exports rest pose + all actions cleanly)
    if "Idle" in bpy.data.actions:
        rig.animation_data_create()
        rig.animation_data.action = bpy.data.actions["Idle"]

    # Pack all external image textures so GLB has zero external dependencies
    for img in bpy.data.images:
        if img.source == 'FILE' and not img.packed_file:
            try:
                img.pack()
            except Exception as e:
                print(f"[WARN] Could not pack {img.name}: {e}")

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
        export_image_quality=85,
        export_cameras=False,
        export_lights=False,
    )
    print(f"[EXPORT] Wrote {out_glb} ({os.path.getsize(out_glb)//1024} KB)")


def render_character_previews(rig, out_prefix, poses_and_angles, samples=6):
    """Render fast studio preview PNGs of character in specific poses/angles."""
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items else 'BLENDER_EEVEE'
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.eevee.taa_render_samples = samples

    world = bpy.data.worlds.new("CharStudio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.12, 0.14, 0.17, 1.0)
        bg.inputs[1].default_value = 0.85

    # Studio lights
    created_temp = []
    for lname, loc, energy, col in [
        ("Key", (2.2, -2.6, 2.8), 320.0, (1.0, 0.94, 0.86)),
        ("Fill", (-2.4, -1.8, 1.8), 140.0, (0.72, 0.84, 1.0)),
        ("Rim", (0.5, 2.8, 2.4), 220.0, (1.0, 0.88, 0.72)),
    ]:
        ld = bpy.data.lights.new(lname, type='AREA')
        ld.energy = energy
        ld.color = col
        ld.size = 1.6
        lo = bpy.data.objects.new(lname, ld)
        lo.location = loc
        direction = Vector((0.0, 0.0, 1.05)) - Vector(loc)
        lo.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(lo)
        created_temp.append(lo)

    # Ground disc for planted-sole inspection
    mesh_g = bpy.data.meshes.new("StudioFloor")
    bmg = bmesh.new()
    bmesh.ops.create_circle(bmg, cap_ends=True, radius=1.6, segments=32)
    bmg.to_mesh(mesh_g)
    bmg.free()
    floor = bpy.data.objects.new("StudioFloor", mesh_g)
    bpy.context.collection.objects.link(floor)
    created_temp.append(floor)

    cam_d = bpy.data.cameras.new("StudioCam")
    cam_d.lens = 50.0
    cam = bpy.data.objects.new("StudioCam", cam_d)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    created_temp.append(cam)

    os.makedirs(os.path.dirname(out_prefix), exist_ok=True)
    for tag, act_name, frame, cam_loc, cam_target in poses_and_angles:
        if act_name and act_name in bpy.data.actions:
            rig.animation_data_create()
            rig.animation_data.action = bpy.data.actions[act_name]
            scene.frame_set(frame)
            bpy.context.view_layer.update()
        cam.location = cam_loc
        direction = Vector(cam_target) - Vector(cam_loc)
        cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        out_path = f"{out_prefix}_{tag}.png"
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"[PREVIEW] Rendered {out_path}")

    # Clean temporary studio objects
    for obj in created_temp:
        bpy.data.objects.remove(obj, do_unlink=True)
