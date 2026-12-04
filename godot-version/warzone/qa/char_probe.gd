extends SceneTree
## Probe of the runtime character factory with the real GLBs: facing, rifle/muzzle, clip mapping, aim modifier.
##   godot --headless --path <proj> --script res://qa/char_probe.gd

func _initialize() -> void:
	var holder := Node3D.new()
	root.add_child(holder)
	for kind in ["guardian", "rookie", "raider_a", "raider_b"]:
		var v: CharacterVisual = root.get_node("Characters").spawn(kind) as CharacterVisual
		holder.add_child(v)
		print("[%s] glb=%s clips=%s" % [kind, str(v.is_glb), str(v.clips.keys())])
		if not v.is_glb:
			continue
		var sk: Skeleton3D = v.skeleton
		# let the animation system evaluate once
		v.set_motion(0.0, true, false)
		await process_frame
		await process_frame
		var head: Vector3 = _bone_world(sk, "Head")
		var hips: Vector3 = _bone_world(sk, "Hips")
		var rh: Vector3 = _bone_world(sk, "RightHand")
		var lh: Vector3 = _bone_world(sk, "LeftHand")
		var origin: Vector3 = v.global_position
		print("  head y=%.2f hips y=%.2f (height ~ %.2f)  RightHand local=(%.2f,%.2f,%.2f)  LeftHand local=(%.2f,%.2f,%.2f)" % [head.y, hips.y, head.y - origin.y, rh.x, rh.y, rh.z, lh.x, lh.y, lh.z])
		if v.muzzle_node != null:
			var m: Vector3 = v.muzzle_position()
			print("  muzzle world=(%.2f,%.2f,%.2f)  -> forward(-Z) of body is negative z: %s" % [m.x, m.y, m.z, str(m.z < rh.z)])
		else:
			print("  (no muzzle: rifle not attached)")
		# aim modifier effect: chest pose with pitch 0 vs 0.5 rad
		var ci: int = sk.find_bone("Chest")
		v.set_aim_pitch(0.0)
		await process_frame
		await process_frame
		var fwd0: Vector3 = (sk.global_transform * sk.get_bone_global_pose(ci)).basis.y
		v.set_aim_pitch(0.5)
		await process_frame
		await process_frame
		var fwd1: Vector3 = (sk.global_transform * sk.get_bone_global_pose(ci)).basis.y
		var fwd2: Vector3 = Vector3.ZERO
		v.set_aim_pitch(0.0)
		await process_frame
		await process_frame
		fwd2 = (sk.global_transform * sk.get_bone_global_pose(ci)).basis.y
		print("  chest axis (read outside the modifier pass, so unchanged by design) pitch0=%s pitch0.5=%s back-to-0=%s (angle change %.2f rad, non-accumulating: %s)" % [str(fwd0), str(fwd1), str(fwd2), fwd0.angle_to(fwd1), str(fwd0.angle_to(fwd2) < 0.02)])
		print("  now playing: %s  modifier calls=%d applied=%d active=%s influence=%.1f pitch=%.2f weight=%.1f " % [v.anim.current_animation, v.aim_mod.calls, v.aim_mod.applied, str(v.aim_mod.active), v.aim_mod.influence, v.aim_mod.pitch, v.aim_mod.weight])
		v.set_motion(1.0, false, false)
		await create_timer(0.3).timeout
		print("  walk state anim: %s" % v.anim.current_animation)
		v.set_motion(0.0, false, true)
		await create_timer(0.3).timeout
		print("  kneel state anim: %s" % v.anim.current_animation)
		v.play_death()
		await create_timer(0.3).timeout
		print("  death anim: %s" % v.anim.current_animation)
	quit(0)


func _bone_world(sk: Skeleton3D, bone: String) -> Vector3:
	var i: int = sk.find_bone(bone)
	return sk.global_transform * sk.get_bone_global_pose(i).origin
