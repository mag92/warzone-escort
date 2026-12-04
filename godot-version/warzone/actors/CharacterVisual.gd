class_name CharacterVisual
extends Node3D
## Unparented visual wrapper returned by Characters.spawn(). Faces -Z, origin between the soles.
## Uses the artist GLB when present (AnimationPlayer + rifle on RightHand); otherwise a coloured-capsule fallback.

const LOOPING: Array[String] = ["Idle", "Walk", "Run", "Aim_Idle", "Kneel_Idle", "Walk_Carry", "Panic"]
const ALL_CLIPS: Array[String] = ["Idle", "Walk", "Run", "Aim_Idle", "Fire", "Reload", "Hit", "Death", "Kneel_Idle", "Walk_Carry", "Panic"]
const CHAR_PATH := "res://assets/characters/%s.glb"
const RIFLE_PATH := "res://assets/weapons/rifle.glb"
## Hand-to-grip alignment of the rifle root inside the RightHand attachment (imported hand space).
## Supplied by charNeon (docs/GODOT_CHANGES.md), validated in Aim_Idle t=0.
const RIFLE_ALIGN: Transform3D = Transform3D(Basis(Quaternion(-0.55207, -0.43380, 0.56463, -0.43385)), Vector3(0.02284, 0.04065, 0.01272))

const FALLBACK_COLORS := {
	"guardian": Color(0.26, 0.33, 0.2),
	"rookie": Color(0.95, 0.55, 0.08),
	"raider_a": Color(0.55, 0.12, 0.1),
	"raider_b": Color(0.28, 0.2, 0.42),
}

static var _scene_cache: Dictionary = {}

var kind: String = "guardian"
var is_glb: bool = false
var dead: bool = false
var has_rifle: bool = true

var anim: AnimationPlayer = null
var skeleton: Skeleton3D = null
var aim_mod: AimModifier = null
var muzzle_node: Node3D = null
var clips: Dictionary = {}         # logical clip -> actual animation name

var _model: Node3D = null
var _fb: Node3D = null             # fallback root
var _fb_rifle: Node3D = null
var _fb_muzzle: Marker3D = null
var _current: String = ""
var _oneshot_left: float = 0.0
var _speed: float = 0.0
var _aiming: bool = false
var _kneeling: bool = false
var _panic: bool = false
var _aim_pitch: float = 0.0
var _recoil: float = 0.0
var _phase: float = 0.0
var _death_t: float = 0.0
var _flinch: float = 0.0
var _kneel_amt: float = 0.0


func setup(k: String) -> void:
	kind = k
	has_rifle = k != "rookie"
	name = "Visual_" + k
	var path: String = CHAR_PATH % k
	var scene: PackedScene = _load_scene(path)
	if scene != null and _build_glb(scene):
		is_glb = true
	else:
		_build_fallback()


static func _load_scene(path: String) -> PackedScene:
	if _scene_cache.has(path):
		return _scene_cache[path]
	var res: PackedScene = null
	if ResourceLoader.exists(path):
		var r: Resource = load(path)
		if r is PackedScene:
			res = r
	_scene_cache[path] = res
	return res


# ------------------------------------------------------------------ GLB path
func _build_glb(scene: PackedScene) -> bool:
	var inst: Node = scene.instantiate()
	if not (inst is Node3D):
		inst.queue_free()
		return false
	_model = inst as Node3D
	_model.name = "Model"
	_model.rotate_y(PI) # exported facing +Z -> wrapper faces -Z (exactly once)
	add_child(_model)
	var skels: Array[Node] = _model.find_children("*", "Skeleton3D", true, false)
	if skels.size() > 0:
		skeleton = skels[0] as Skeleton3D
	var players: Array[Node] = _model.find_children("*", "AnimationPlayer", true, false)
	if players.size() > 0:
		anim = players[0] as AnimationPlayer
	_map_clips()
	if skeleton != null:
		aim_mod = AimModifier.new()
		aim_mod.name = "AimModifier"
		aim_mod.visual = self
		skeleton.add_child(aim_mod)
		if has_rifle:
			_attach_rifle()
	if anim != null:
		anim.animation_finished.connect(_on_anim_finished)
		_play_base("Idle", 0.0)
	return true


func _map_clips() -> void:
	if anim == null:
		return
	var names: PackedStringArray = anim.get_animation_list()
	for logical in ALL_CLIPS:
		var found: String = ""
		for n in names:
			if n == logical:
				found = n
				break
		if found == "":
			var low: String = logical.to_lower()
			for n in names:
				var tail: String = n.get_slice("/", n.get_slice_count("/") - 1)
				tail = tail.get_slice("|", tail.get_slice_count("|") - 1)
				if tail.to_lower() == low:
					found = n
					break
		if found != "":
			clips[logical] = found
			var a: Animation = anim.get_animation(found)
			a.loop_mode = Animation.LOOP_LINEAR if logical in LOOPING else Animation.LOOP_NONE
	# fallbacks for missing optional clips
	if not clips.has("Walk_Carry") and clips.has("Walk"):
		clips["Walk_Carry"] = clips["Walk"]
	if not clips.has("Panic") and clips.has("Run"):
		clips["Panic"] = clips["Run"]
	if not clips.has("Kneel_Idle") and clips.has("Aim_Idle"):
		clips["Kneel_Idle"] = clips["Aim_Idle"]
	if not clips.has("Aim_Idle") and clips.has("Idle"):
		clips["Aim_Idle"] = clips["Idle"]
	if not clips.has("Run") and clips.has("Walk"):
		clips["Run"] = clips["Walk"]


func _attach_rifle() -> void:
	var rscene: PackedScene = _load_scene(RIFLE_PATH)
	if rscene == null or skeleton.find_bone("RightHand") < 0:
		return
	var att := BoneAttachment3D.new()
	att.name = "RifleSocket"
	att.bone_name = "RightHand"
	skeleton.add_child(att)
	var rifle: Node3D = rscene.instantiate() as Node3D
	if rifle == null:
		return
	rifle.name = "Rifle"
	rifle.transform = RIFLE_ALIGN
	att.add_child(rifle)
	muzzle_node = rifle.find_child("Muzzle", true, false) as Node3D


func _play_base(logical: String, blend: float = 0.15) -> void:
	if anim == null or not clips.has(logical):
		return
	var actual: String = clips[logical]
	if _current == logical and anim.is_playing():
		return
	_current = logical
	anim.play(actual, blend)


func _on_anim_finished(_n: StringName) -> void:
	pass


# ------------------------------------------------------------------ public API
## speed in m/s, aiming = rifle up, kneeling = kneel pose, panic = Rookie panic clip
func set_motion(speed: float, aiming: bool, kneeling: bool, panic: bool = false) -> void:
	_speed = speed
	_aiming = aiming
	_kneeling = kneeling
	_panic = panic


func set_aim_pitch(rad: float) -> void:
	_aim_pitch = rad


func play_fire() -> void:
	_recoil = 0.045
	if is_glb and _speed < 0.3 and not _kneeling and clips.has("Fire"):
		_oneshot("Fire", 0.02)


func play_reload() -> void:
	if is_glb and clips.has("Reload"):
		_oneshot("Reload", 0.1)


func play_hit() -> void:
	_flinch = 1.0
	if is_glb and not dead and clips.has("Hit") and _oneshot_left <= 0.0:
		_oneshot("Hit", 0.04)


func play_death() -> void:
	if dead:
		return
	dead = true
	if is_glb and clips.has("Death"):
		_oneshot("Death", 0.1)
		_oneshot_left = 9999.0 # hold final pose
		anim.speed_scale = 1.0


func reset_state() -> void:
	dead = false
	_death_t = 0.0
	_oneshot_left = 0.0
	_current = ""


## world-space muzzle position (fallback: roughly chest height in front of the character)
func muzzle_position() -> Vector3:
	if muzzle_node != null and muzzle_node.is_inside_tree():
		return muzzle_node.global_position
	if _fb_muzzle != null and _fb_muzzle.is_inside_tree():
		return _fb_muzzle.global_position
	return global_position + global_basis * Vector3(0.25, 1.4, -0.7)


func _oneshot(logical: String, blend: float) -> void:
	if anim == null or not clips.has(logical):
		return
	var actual: String = clips[logical]
	_current = logical
	anim.speed_scale = 1.0
	anim.play(actual, blend)
	_oneshot_left = anim.get_animation(actual).length


func _process(delta: float) -> void:
	_recoil = maxf(0.0, _recoil - delta * 0.6)
	_flinch = maxf(0.0, _flinch - delta * 4.0)
	if is_glb:
		_process_glb(delta)
	else:
		_process_fallback(delta)


func _process_glb(delta: float) -> void:
	if aim_mod != null:
		aim_mod.pitch = _aim_pitch
		aim_mod.recoil = _recoil
		aim_mod.weight = 1.0 if (_aiming or _recoil > 0.0) else 0.0
	if anim == null or dead:
		return
	if _oneshot_left > 0.0:
		_oneshot_left -= delta
		if _oneshot_left > 0.0:
			return
		_current = ""
	var want: String = "Idle"
	if _kneeling:
		want = "Kneel_Idle"
	elif _panic and kind == "rookie":
		want = "Panic"
	elif _speed > 3.4:
		want = "Run"
	elif _speed > 0.25:
		want = "Walk_Carry" if kind == "rookie" else "Walk"
	elif _aiming:
		want = "Aim_Idle"
	if want == "Walk" or want == "Walk_Carry":
		anim.speed_scale = clampf(_speed / 1.5, 0.6, 1.4)
	elif want == "Run":
		anim.speed_scale = clampf(_speed / 5.5, 0.7, 1.3)
	else:
		anim.speed_scale = 1.0
	_play_base(want)


# ------------------------------------------------------------------ fallback capsule
func _mat(c: Color, emissive: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = 0.8
	if emissive > 0.0:
		m.emission_enabled = true
		m.emission = c
		m.emission_energy_multiplier = emissive
	return m


func _build_fallback() -> void:
	var col: Color = FALLBACK_COLORS.get(kind, Color(0.5, 0.5, 0.5))
	_fb = Node3D.new()
	_fb.name = "Fallback"
	add_child(_fb)
	var body := MeshInstance3D.new()
	var cap := CapsuleMesh.new()
	cap.radius = 0.3
	cap.height = 1.45
	body.mesh = cap
	body.position = Vector3(0, 0.78, 0)
	body.material_override = _mat(col)
	_fb.add_child(body)
	var head := MeshInstance3D.new()
	var sph := SphereMesh.new()
	sph.radius = 0.17
	sph.height = 0.34
	head.mesh = sph
	head.position = Vector3(0, 1.64, 0)
	head.material_override = _mat(col.lightened(0.25))
	_fb.add_child(head)
	var visor := MeshInstance3D.new()
	var vb := BoxMesh.new()
	vb.size = Vector3(0.24, 0.07, 0.1)
	visor.mesh = vb
	visor.position = Vector3(0, 1.66, -0.14)
	visor.material_override = _mat(Color(0.05, 0.05, 0.06))
	_fb.add_child(visor)
	if kind == "rookie":
		var pack := MeshInstance3D.new()
		var pb := BoxMesh.new()
		pb.size = Vector3(0.4, 0.5, 0.22)
		pack.mesh = pb
		pack.position = Vector3(0, 1.15, 0.33)
		pack.material_override = _mat(Color(0.2, 0.9, 1.0), 2.0)
		_fb.add_child(pack)
	if kind.begins_with("raider"):
		var band := MeshInstance3D.new()
		var bb := BoxMesh.new()
		bb.size = Vector3(0.1, 0.14, 0.34)
		band.mesh = bb
		band.position = Vector3(-0.3, 1.15, 0)
		band.material_override = _mat(Color(0.9, 0.05, 0.05), 1.0)
		_fb.add_child(band)
	if has_rifle:
		_fb_rifle = Node3D.new()
		_fb_rifle.position = Vector3(0.24, 1.15, -0.1)
		_fb.add_child(_fb_rifle)
		var rm := MeshInstance3D.new()
		var rb := BoxMesh.new()
		rb.size = Vector3(0.07, 0.1, 0.9)
		rm.mesh = rb
		rm.position = Vector3(0, 0, -0.35)
		rm.material_override = _mat(Color(0.08, 0.08, 0.09))
		_fb_rifle.add_child(rm)
		_fb_muzzle = Marker3D.new()
		_fb_muzzle.position = Vector3(0, 0, -0.82)
		_fb_rifle.add_child(_fb_muzzle)


func _process_fallback(delta: float) -> void:
	if _fb == null:
		return
	if dead:
		_death_t = minf(1.0, _death_t + delta * 2.2)
		_fb.rotation.x = -_death_t * PI * 0.5
		_fb.position.y = 0.12 * _death_t
		return
	_kneel_amt = lerpf(_kneel_amt, 1.0 if _kneeling else 0.0, minf(1.0, delta * 9.0))
	_phase += delta * _speed * 2.4
	var stride: float = clampf(_speed / 4.0, 0.0, 1.0)
	_fb.scale = Vector3(1.0, 1.0 - 0.34 * _kneel_amt - 0.04 * _flinch, 1.0)
	_fb.position.y = absf(sin(_phase)) * 0.06 * stride
	_fb.rotation.x = 0.12 * stride + 0.18 * _kneel_amt - 0.2 * _flinch
	_fb.rotation.z = sin(_phase) * 0.05 * stride
	if _fb_rifle != null:
		_fb_rifle.rotation.x = _aim_pitch + _recoil * 1.5 - (0.0 if _aiming else 0.35)
