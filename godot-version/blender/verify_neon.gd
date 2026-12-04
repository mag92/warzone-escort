extends SceneTree

const CONTRACT_PARENTS := {
	"Root": "",
	"Hips": "Root",
	"Spine": "Hips",
	"Spine1": "Spine",
	"Chest": "Spine1",
	"Neck": "Chest",
	"Head": "Neck",
	"LeftShoulder": "Chest",
	"LeftArm": "LeftShoulder",
	"LeftForeArm": "LeftArm",
	"LeftHand": "LeftForeArm",
	"RightShoulder": "Chest",
	"RightArm": "RightShoulder",
	"RightForeArm": "RightArm",
	"RightHand": "RightForeArm",
	"LeftUpLeg": "Hips",
	"LeftLeg": "LeftUpLeg",
	"LeftFoot": "LeftLeg",
	"LeftToeBase": "LeftFoot",
	"RightUpLeg": "Hips",
	"RightLeg": "RightUpLeg",
	"RightFoot": "RightLeg",
	"RightToeBase": "RightFoot",
}

const CORE_ANIMS := [
	"Idle", "Walk", "Run", "Aim_Idle", "Fire",
	"Reload", "Hit", "Death", "Kneel_Idle",
]
const ROOKIE_ANIMS := [
	"Idle", "Walk", "Run", "Aim_Idle", "Fire",
	"Reload", "Hit", "Death", "Kneel_Idle",
	"Walk_Carry", "Panic",
]

var errors: Array[String] = []
var _started := false


func _find_nodes_of_type(root_node: Node, type_name: String) -> Array[Node]:
	var out: Array[Node] = []
	if root_node.is_class(type_name):
		out.append(root_node)
	for c in root_node.get_children():
		out.append_array(_find_nodes_of_type(c, type_name))
	return out


func _find_by_name(root_node: Node, target_name: String) -> Node:
	if root_node.name == target_name:
		return root_node
	for c in root_node.get_children():
		var found := _find_by_name(c, target_name)
		if found != null:
			return found
	return null


func _count_tris(root_node: Node) -> int:
	var total := 0
	if root_node is MeshInstance3D:
		var mi := root_node as MeshInstance3D
		if mi.mesh != null:
			for s in range(mi.mesh.get_surface_count()):
				var arr := mi.mesh.surface_get_arrays(s)
				var idx = arr[Mesh.ARRAY_INDEX]
				if idx != null and idx.size() > 0:
					total += idx.size() / 3
				else:
					var verts = arr[Mesh.ARRAY_VERTEX]
					if verts != null:
						total += verts.size() / 3
	for c in root_node.get_children():
		total += _count_tris(c)
	return total


func _verify_rifle() -> void:
	print("=== VERIFYING RIFLE ===")
	var ps: PackedScene = load("res://assets/weapons/rifle.glb")
	if ps == null:
		errors.append("Failed to load res://assets/weapons/rifle.glb")
		return
	var inst := ps.instantiate()
	root.add_child(inst)
	var grip := _find_by_name(inst, "Grip") as Node3D
	var muzzle := _find_by_name(inst, "Muzzle") as Node3D
	var tris := _count_tris(inst)
	print("Rifle tris: %d" % tris)
	if grip == null:
		errors.append("Rifle missing Grip empty")
	else:
		print("Rifle Grip transform: origin=%s basis=%s" % [grip.transform.origin, grip.transform.basis])
		if grip.transform.origin.length() > 0.005:
			errors.append("Rifle Grip not at origin: %s" % [grip.transform.origin])
	if muzzle == null:
		errors.append("Rifle missing Muzzle empty")
	else:
		print("Rifle Muzzle transform: origin=%s fwd(-Z)=%s" % [muzzle.transform.origin, -muzzle.transform.basis.z])
		if muzzle.transform.origin.z >= -0.3:
			errors.append("Rifle Muzzle not along -Z: %s" % [muzzle.transform.origin])
	inst.queue_free()


func _verify_character(path: String, expected_anims: Array, compute_grip: bool) -> void:
	print("=== VERIFYING %s ===" % path)
	var ps: PackedScene = load(path)
	if ps == null:
		errors.append("Failed to load %s" % path)
		return
	var inst := ps.instantiate()
	root.add_child(inst)

	var skels := _find_nodes_of_type(inst, "Skeleton3D")
	var anims := _find_nodes_of_type(inst, "AnimationPlayer")
	var tris := _count_tris(inst)
	print("  Skeletons=%d AnimationPlayers=%d Tris=%d" % [skels.size(), anims.size(), tris])
	if skels.size() != 1:
		errors.append("%s expected 1 Skeleton3D, got %d" % [path, skels.size()])
		inst.queue_free()
		return
	if anims.size() < 1:
		errors.append("%s missing AnimationPlayer" % path)
		inst.queue_free()
		return
	if tris > 25000:
		errors.append("%s tris %d > 25000" % [path, tris])

	var skel := skels[0] as Skeleton3D
	var ap := anims[0] as AnimationPlayer
	print("  Bone count: %d" % skel.get_bone_count())
	for bname in CONTRACT_PARENTS.keys():
		var idx := skel.find_bone(bname)
		if idx == -1:
			errors.append("%s missing bone: %s" % [path, bname])
			continue
		var expected_parent: String = CONTRACT_PARENTS[bname]
		var pidx := skel.get_bone_parent(idx)
		var actual_parent := "" if pidx == -1 else skel.get_bone_name(pidx)
		if actual_parent != expected_parent:
			errors.append("%s bone %s parent=%s expected=%s" % [path, bname, actual_parent, expected_parent])

	# Verify orientation (+Z forward in Godot imported space)
	var lf_idx := skel.find_bone("LeftFoot")
	var lt_idx := skel.find_bone("LeftToeBase")
	if lf_idx != -1 and lt_idx != -1:
		var lf_pos := skel.get_bone_global_rest(lf_idx).origin
		var lt_pos := skel.get_bone_global_rest(lt_idx).origin
		var foot_dir := (lt_pos - lf_pos).normalized()
		print("  Rest foot->toe dir: %s (expect +Z forward)" % [foot_dir])
		if foot_dir.z < 0.5:
			errors.append("%s not facing +Z in imported space: foot_dir=%s" % [path, foot_dir])

	# Print & verify all animations + Root zero-drift check
	var root_idx := skel.find_bone("Root")
	var anim_list := ap.get_animation_list()
	print("  Animations (%d):" % anim_list.size())
	for aname in anim_list:
		var anim := ap.get_animation(aname)
		ap.play(aname)
		ap.seek(0.0, true)
		ap.advance(0.0)
		var r0 := skel.get_bone_global_pose(root_idx).origin
		ap.seek(anim.length * 0.5, true)
		ap.advance(0.0)
		var r1 := skel.get_bone_global_pose(root_idx).origin
		ap.seek(anim.length, true)
		ap.advance(0.0)
		var r2 := skel.get_bone_global_pose(root_idx).origin
		var drift := maxf(r0.length(), maxf(r1.length(), r2.length()))
		print("    %-14s len=%.3fs root_drift=%.5fm" % [aname, anim.length, drift])
		if drift > 0.005:
			errors.append("%s anim %s has root drift %.4fm" % [path, aname, drift])
	for req in expected_anims:
		if not ap.has_animation(req):
			errors.append("%s missing animation: %s" % [path, req])

	# Compute & verify EXACT Godot RightHand -> Rifle Grip alignment in Aim_Idle!
	if compute_grip and ap.has_animation("Aim_Idle"):
		ap.play("Aim_Idle")
		ap.seek(0.0, true)
		ap.advance(0.0)
		var rh_idx := skel.find_bone("RightHand")
		var lh_idx := skel.find_bone("LeftHand")
		var rh_world: Transform3D = skel.get_bone_global_pose(rh_idx)
		var lh_world: Transform3D = skel.get_bone_global_pose(lh_idx)

		# Target rifle world transform in Godot imported human space (+Z forward, +Y up, +X = character left):
		# Blender Aim_Idle rifle pos = (-0.090, -0.285, 1.375) -> glTF/Godot = (-0.090, 1.375, +0.285)
		# Rifle local -Z points toward +Z (character forward), +Y points +Y (up), +X points -X (character right)
		var rifle_target := Transform3D(
			Basis(Vector3(-1, 0, 0), Vector3(0, 1, 0), Vector3(0, 0, -1)),
			Vector3(-0.090, 1.375, 0.285)
		)
		var hand_to_grip: Transform3D = rh_world.affine_inverse() * rifle_target
		var q := hand_to_grip.basis.get_rotation_quaternion()
		var eul := hand_to_grip.basis.get_euler()
		print("  === GODOT RightHand -> Grip ALIGNMENT (Aim_Idle t=0) ===")
		print("    RightHand pose origin : %s" % [rh_world.origin])
		print("    LeftHand  pose origin : %s" % [lh_world.origin])
		print("    hand_to_grip.origin   : Vector3(%.5f, %.5f, %.5f)" % [hand_to_grip.origin.x, hand_to_grip.origin.y, hand_to_grip.origin.z])
		print("    hand_to_grip.quat     : Quaternion(%.5f, %.5f, %.5f, %.5f)" % [q.x, q.y, q.z, q.w])
		print("    hand_to_grip.euler_deg: Vector3(%.2f, %.2f, %.2f)" % [rad_to_deg(eul.x), rad_to_deg(eul.y), rad_to_deg(eul.z)])
		print("    hand_to_grip.basis    : Basis(Vector3(%.5f, %.5f, %.5f), Vector3(%.5f, %.5f, %.5f), Vector3(%.5f, %.5f, %.5f))" % [
			hand_to_grip.basis.x.x, hand_to_grip.basis.x.y, hand_to_grip.basis.x.z,
			hand_to_grip.basis.y.x, hand_to_grip.basis.y.y, hand_to_grip.basis.y.z,
			hand_to_grip.basis.z.x, hand_to_grip.basis.z.y, hand_to_grip.basis.z.z,
		])

		for check_anim in ["Aim_Idle", "Fire", "Idle", "Walk", "Run", "Kneel_Idle"]:
			ap.play(check_anim)
			var t_sample := 0.067 if check_anim == "Fire" else 0.0
			ap.seek(t_sample, true)
			ap.advance(0.0)
			var rhw: Transform3D = skel.get_bone_global_pose(rh_idx)
			var lhw: Transform3D = skel.get_bone_global_pose(lh_idx)
			var rw: Transform3D = rhw * hand_to_grip
			var muzzle_w: Vector3 = rw * Vector3(0.0, 0.106, -0.638)
			var foregrip_w: Vector3 = rw * Vector3(0.0, 0.045, -0.285)
			var barrel_dir: Vector3 = (-rw.basis.z).normalized()
			var lh_dist: float = lhw.origin.distance_to(foregrip_w)
			print("    [%-10s t=%.3f] muzzle=(%.3f,%.3f,%.3f) dir=(%.3f,%.3f,%.3f) LHand->foregrip=%.3fm" % [
				check_anim, t_sample, muzzle_w.x, muzzle_w.y, muzzle_w.z,
				barrel_dir.x, barrel_dir.y, barrel_dir.z, lh_dist
			])

	inst.queue_free()


func _process(_delta: float) -> bool:
	if _started:
		return true
	_started = true
	_verify_rifle()
	_verify_character("res://assets/characters/guardian.glb", CORE_ANIMS, true)
	_verify_character("res://assets/characters/rookie.glb", ROOKIE_ANIMS, false)
	if errors.size() > 0:
		print("=== VALIDATION FAILED (%d errors) ===" % errors.size())
		for e in errors:
			print("  ERROR: ", e)
		quit(1)
	else:
		print("=== ALL CHARNEON ASSETS PASSED GODOT VALIDATION ===")
		quit(0)
	return true
