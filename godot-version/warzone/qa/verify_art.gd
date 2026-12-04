extends SceneTree
## Art contract check. Run after the headless editor import:
##   godot --headless --path <proj> --script res://qa/verify_art.gd
## Instantiates every contract GLB, prints AnimationPlayer clips + skeleton bone count, fails on missing bones/clips/sockets,
## multiple human skeletons, or > 25k triangles.

const HUMANS: Array[String] = ["guardian", "rookie", "raider_a", "raider_b"]
const BONES: Array[String] = [
	"Root", "Hips", "Spine", "Spine1", "Chest", "Neck", "Head",
	"LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand", "RightShoulder", "RightArm", "RightForeArm", "RightHand",
	"LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase",
]
const CLIPS: Array[String] = ["Idle", "Walk", "Run", "Aim_Idle", "Fire", "Reload", "Hit", "Death", "Kneel_Idle"]
const ROOKIE_CLIPS: Array[String] = ["Walk_Carry", "Panic"]
const LOOPS: Array[String] = ["Idle", "Walk", "Run", "Aim_Idle", "Kneel_Idle", "Walk_Carry", "Panic"]
const FRAMES := {"Idle": 60, "Walk": 30, "Run": 24, "Aim_Idle": 60, "Fire": 8, "Reload": 60, "Hit": 12, "Death": 45, "Kneel_Idle": 60, "Walk_Carry": 30, "Panic": 30}
const MAX_TRIS := 25000

var _fails: int = 0
var _warns: int = 0


func _initialize() -> void:
	for h in HUMANS:
		_check_human(h)
	_check_rifle()
	print("VERIFY_ART done: %d failure(s), %d warning(s)" % [_fails, _warns])
	quit(1 if _fails > 0 else 0)


func _fail(msg: String) -> void:
	_fails += 1
	print("  FAIL: ", msg)


func _warn(msg: String) -> void:
	_warns += 1
	print("  warn: ", msg)


func _load(path: String) -> Node3D:
	if not ResourceLoader.exists(path):
		_fail("%s missing (or not imported: run --headless --import first)" % path)
		return null
	var ps: PackedScene = load(path) as PackedScene
	if ps == null:
		_fail("%s failed to load as PackedScene" % path)
		return null
	return ps.instantiate() as Node3D


func _tris(n: Node) -> int:
	var total: int = 0
	for m in n.find_children("*", "MeshInstance3D", true, false):
		var mesh: Mesh = (m as MeshInstance3D).mesh
		if mesh == null:
			continue
		for s in mesh.get_surface_count():
			var arr: Array = mesh.surface_get_arrays(s)
			if arr.size() > Mesh.ARRAY_INDEX and arr[Mesh.ARRAY_INDEX] != null:
				total += (arr[Mesh.ARRAY_INDEX] as PackedInt32Array).size() / 3
			elif arr.size() > Mesh.ARRAY_VERTEX and arr[Mesh.ARRAY_VERTEX] != null:
				total += (arr[Mesh.ARRAY_VERTEX] as PackedVector3Array).size() / 3
	return total


func _check_human(kind: String) -> void:
	var path: String = "res://assets/characters/%s.glb" % kind
	print("[%s] %s" % [kind, path])
	var root: Node3D = _load(path)
	if root == null:
		return
	var skels: Array[Node] = root.find_children("*", "Skeleton3D", true, false)
	if skels.size() != 1:
		_fail("%s: expected exactly 1 Skeleton3D, found %d" % [kind, skels.size()])
	if skels.size() > 0:
		var sk: Skeleton3D = skels[0] as Skeleton3D
		print("  skeleton '%s': %d bones" % [sk.name, sk.get_bone_count()])
		for b in BONES:
			if sk.find_bone(b) < 0:
				_fail("%s: missing bone %s" % [kind, b])
	var tris: int = _tris(root)
	print("  triangles: %d" % tris)
	if tris > MAX_TRIS:
		_fail("%s: %d triangles > %d" % [kind, tris, MAX_TRIS])
	var aps: Array[Node] = root.find_children("*", "AnimationPlayer", true, false)
	if aps.is_empty():
		_fail("%s: no AnimationPlayer" % kind)
	else:
		var ap: AnimationPlayer = aps[0] as AnimationPlayer
		var names: PackedStringArray = ap.get_animation_list()
		print("  animations: %s" % ", ".join(names))
		var want: Array[String] = CLIPS.duplicate()
		if kind == "rookie":
			want.append_array(ROOKIE_CLIPS)
		for c in want:
			var actual: String = _find_clip(names, c)
			if actual == "":
				_fail("%s: missing clip %s" % [kind, c])
				continue
			var a: Animation = ap.get_animation(actual)
			var exp_len: float = float(FRAMES[c]) / 30.0
			if absf(a.length - exp_len) > 0.12:
				_warn("%s: clip %s length %.3fs, expected about %.3fs (%d frames @30)" % [kind, c, a.length, exp_len, FRAMES[c]])
			var is_loop: bool = a.loop_mode != Animation.LOOP_NONE
			if (c in LOOPS) != is_loop:
				_warn("%s: clip %s loop_mode=%d (runtime factory enforces it)" % [kind, c, a.loop_mode])
	root.free()


func _find_clip(names: PackedStringArray, logical: String) -> String:
	for n in names:
		if n == logical:
			return n
	for n in names:
		var tail: String = n.get_slice("/", n.get_slice_count("/") - 1)
		tail = tail.get_slice("|", tail.get_slice_count("|") - 1)
		if tail.to_lower() == logical.to_lower():
			return n
	return ""


func _check_rifle() -> void:
	var path: String = "res://assets/weapons/rifle.glb"
	print("[rifle] %s" % path)
	var root: Node3D = _load(path)
	if root == null:
		return
	for n in ["Grip", "Muzzle"]:
		var node: Node = root.find_child(n, true, false)
		if node == null:
			_fail("rifle: missing socket empty '%s'" % n)
		else:
			print("  %s at %s (local to root)" % [n, str((node as Node3D).position)])
	print("  triangles: %d" % _tris(root))
	root.free()
