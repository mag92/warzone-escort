class_name AimModifier
extends SkeletonModifier3D
## Distributes an aim pitch (+ procedural recoil) over Spine/Spine1/Chest, rotating about the character's world right axis.
## Runs after the AnimationPlayer so it layers on top of whatever clip is playing.

const BONES: Array[String] = ["Spine", "Spine1", "Chest"]

var pitch: float = 0.0       # radians, + = look up
var recoil: float = 0.0      # radians, + = muzzle climbs
var weight: float = 1.0
var visual: Node3D = null    # wrapper that defines "character right" (its global X)

var _idx: Array[int] = []
var _resolved: bool = false
var calls: int = 0
var applied: int = 0


func _process_modification() -> void:
	calls += 1
	var sk: Skeleton3D = get_skeleton()
	if sk == null or visual == null or weight <= 0.0:
		return
	var total: float = (pitch + recoil) * weight
	if absf(total) < 0.0004:
		return
	if not _resolved:
		_resolved = true
		for b in BONES:
			var i: int = sk.find_bone(b)
			if i >= 0:
				_idx.append(i)
	if _idx.is_empty():
		return
	var axis_world: Vector3 = visual.global_basis.x.normalized()
	var axis_skel: Vector3 = (sk.global_transform.basis.inverse() * axis_world).normalized()
	applied += 1
	var q := Basis(Quaternion(axis_skel, total / float(_idx.size())))
	for i in _idx:
		var parent: int = sk.get_bone_parent(i)
		var pb: Basis = Basis.IDENTITY
		if parent >= 0:
			pb = sk.get_bone_global_pose(parent).basis
		var g: Basis = sk.get_bone_global_pose(i).basis
		var local: Basis = pb.inverse() * (q * g)
		sk.set_bone_pose_rotation(i, local.orthonormalized().get_rotation_quaternion())
