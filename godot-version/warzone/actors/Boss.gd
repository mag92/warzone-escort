class_name Boss
extends Node3D
## SIGNAL LOADER: a chunky four-legged walker built from primitives. Armoured shell is immune; the battery is only
## vulnerable while the shutters are open (visible amber glow + HUD timer). Cycle: charge (ground marker) -> blast -> open window.

const HP_MAX := 500
const INTRO_T := 2.2
const CHARGE_T := 2.0
const LOCK_T := 1.2
const OPEN_T := 3.5
const BLAST_R := 3.6
const BLAST_DMG_PLAYER := 20
const BLAST_DMG_ROOKIE := 12

var hp: int = HP_MAX
var state: String = "dormant"    # dormant | intro | charge | open | dead
var t: float = 0.0
var dead: bool = false
var frozen: bool = false         # QA: hold the current state forever
var cycles: int = 0
var battery_world: Vector3 = Vector3.ZERO

var _shell: HitProxy
var _battery: HitProxy
var _battery_mesh: MeshInstance3D
var _battery_mat: StandardMaterial3D
var _battery_light: OmniLight3D
var _shutter_l: MeshInstance3D
var _shutter_r: MeshInstance3D
var _legs: Array[Node3D] = []
var _body: Node3D
var _cannon_tip_mat: StandardMaterial3D
var _eye_mat: StandardMaterial3D
var _marker: Node3D
var _marker_disc_mat: StandardMaterial3D
var _marker_pos: Vector3 = Vector3.ZERO
var _marker_target: String = "player"
var _yaw: float = 0.0
var _walk: float = 0.0
var _flash: float = 0.0
var _open_amt: float = 0.0
var _die_t: float = 0.0

const BATTERY_LOCAL := Vector3(0, 3.0, -1.62)


func _ready() -> void:
	name = "SignalLoader"
	_build()
	Game.boss = self


func _mat(c: Color, metal: float = 0.6, rough: float = 0.5) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.metallic = metal
	m.roughness = rough
	return m


func _emissive(c: Color, e: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c.darkened(0.6)
	m.emission_enabled = true
	m.emission = c
	m.emission_energy_multiplier = e
	return m


func _box(parent: Node, size: Vector3, pos: Vector3, m: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.position = pos
	mi.material_override = m
	parent.add_child(mi)
	return mi


func _build() -> void:
	var steel: StandardMaterial3D = _mat(Color(0.16, 0.17, 0.19), 0.7, 0.45)
	var dark: StandardMaterial3D = _mat(Color(0.07, 0.07, 0.08), 0.5, 0.6)
	var hazard: StandardMaterial3D = _mat(Color(0.9, 0.62, 0.05), 0.2, 0.6)
	_body = Node3D.new()
	_body.name = "Body"
	add_child(_body)
	# torso + armour
	_box(_body, Vector3(3.4, 2.1, 2.8), Vector3(0, 3.5, 0), steel)
	_box(_body, Vector3(3.6, 0.35, 3.0), Vector3(0, 4.65, 0), dark)
	_box(_body, Vector3(3.0, 0.5, 0.3), Vector3(0, 2.55, -1.5), hazard)
	_box(_body, Vector3(0.5, 2.1, 0.3), Vector3(-1.45, 3.5, -1.5), hazard)
	_box(_body, Vector3(0.5, 2.1, 0.3), Vector3(1.45, 3.5, -1.5), hazard)
	_box(_body, Vector3(2.2, 0.3, 0.3), Vector3(0, 4.35, -1.5), hazard)
	# battery bay frame
	_box(_body, Vector3(1.9, 1.7, 0.35), Vector3(0, 3.35, -1.45), dark)
	_battery_mat = _emissive(Color(1.0, 0.62, 0.1), 0.2)
	_battery_mesh = MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.5
	sm.height = 1.0
	_battery_mesh.mesh = sm
	_battery_mesh.material_override = _battery_mat
	_battery_mesh.position = BATTERY_LOCAL + Vector3(0, 0.35, 0)
	_body.add_child(_battery_mesh)
	# shutters (slide sideways)
	_shutter_l = _box(_body, Vector3(0.95, 1.5, 0.18), Vector3(-0.47, 3.35, -1.85), hazard)
	_shutter_r = _box(_body, Vector3(0.95, 1.5, 0.18), Vector3(0.47, 3.35, -1.85), hazard)
	# head / eye
	_box(_body, Vector3(1.4, 0.8, 1.2), Vector3(0, 5.2, -0.4), dark)
	_eye_mat = _emissive(Color(1.0, 0.1, 0.05), 0.6)
	_box(_body, Vector3(1.1, 0.18, 0.1), Vector3(0, 5.25, -1.04), _eye_mat)
	# cannon on the right shoulder
	var cannon := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.28
	cm.bottom_radius = 0.34
	cm.height = 2.4
	cannon.mesh = cm
	cannon.rotation.x = PI / 2.0
	cannon.position = Vector3(1.55, 4.9, -1.1)
	cannon.material_override = dark
	_body.add_child(cannon)
	_cannon_tip_mat = _emissive(Color(1.0, 0.3, 0.1), 0.3)
	var tip := MeshInstance3D.new()
	var tm := SphereMesh.new()
	tm.radius = 0.3
	tm.height = 0.6
	tip.mesh = tm
	tip.position = Vector3(1.55, 4.9, -2.3)
	tip.material_override = _cannon_tip_mat
	_body.add_child(tip)
	# antennae
	_box(_body, Vector3(0.1, 1.8, 0.1), Vector3(-1.3, 5.9, 0.8), dark)
	_box(_body, Vector3(0.1, 2.4, 0.1), Vector3(1.1, 6.2, 0.9), dark)
	_box(_body, Vector3(1.9, 1.3, 1.0), Vector3(0, 3.8, 1.9), dark)   # power pack
	# legs
	var lm: StandardMaterial3D = _mat(Color(0.12, 0.12, 0.14), 0.6, 0.5)
	var xs: Array[float] = [-1.9, 1.9, -1.9, 1.9]
	var zs: Array[float] = [-1.1, -1.1, 1.1, 1.1]
	for i in 4:
		var hip := Node3D.new()
		hip.position = Vector3(xs[i], 2.5, zs[i])
		_body.add_child(hip)
		_box(hip, Vector3(0.7, 0.8, 0.7), Vector3(0, 0.0, 0), steel)
		_box(hip, Vector3(0.5, 1.4, 0.5), Vector3(0, -0.8, 0), lm)
		var knee := Node3D.new()
		knee.position = Vector3(0, -1.5, 0)
		hip.add_child(knee)
		_box(knee, Vector3(0.45, 1.2, 0.45), Vector3(0, -0.55, 0), lm)
		_box(knee, Vector3(1.0, 0.3, 1.2), Vector3(0, -1.15, -0.15), dark)
		_legs.append(hip)
	_battery_light = OmniLight3D.new()
	_battery_light.light_color = Color(1.0, 0.6, 0.15)
	_battery_light.light_energy = 0.0
	_battery_light.omni_range = 9.0
	_battery_light.shadow_enabled = false
	_battery_light.position = BATTERY_LOCAL + Vector3(0, 0.35, -0.9)
	_body.add_child(_battery_light)
	# colliders
	_shell = HitProxy.new()
	_shell.name = "Shell"
	_shell.actor = self
	_shell.part = "shell"
	_shell.collision_layer = Game.L_HOSTILE
	_shell.collision_mask = 0
	add_child(_shell)
	_shell_shape(Vector3(3.6, 2.4, 3.0), Vector3(0, 3.5, 0))
	_shell_shape(Vector3(1.6, 1.0, 1.4), Vector3(0, 5.2, -0.4))
	_shell_shape(Vector3(1.9, 1.5, 1.0), Vector3(0, 3.8, 1.9))
	for i in 4:
		_shell_shape(Vector3(0.9, 2.5, 0.9), Vector3(xs[i], 1.25, zs[i]))
	_battery = HitProxy.new()
	_battery.name = "BatteryWeakpoint"
	_battery.actor = self
	_battery.part = "battery"
	_battery.collision_layer = 0
	_battery.collision_mask = 0
	var cs := CollisionShape3D.new()
	var ss := SphereShape3D.new()
	ss.radius = 0.7
	cs.shape = ss
	cs.position = BATTERY_LOCAL + Vector3(0, 0.35, 0)
	_battery.add_child(cs)
	add_child(_battery)
	# ground blast marker
	_marker = Node3D.new()
	_marker.visible = false
	_marker.top_level = true
	add_child(_marker)
	_marker_disc_mat = StandardMaterial3D.new()
	_marker_disc_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_marker_disc_mat.albedo_color = Color(1.0, 0.15, 0.08, 0.28)
	_marker_disc_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_marker_disc_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	var disc := MeshInstance3D.new()
	var dm := CylinderMesh.new()
	dm.top_radius = BLAST_R
	dm.bottom_radius = BLAST_R
	dm.height = 0.02
	dm.radial_segments = 40
	dm.rings = 1
	disc.mesh = dm
	disc.material_override = _marker_disc_mat
	disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_marker.add_child(disc)
	var ring := MeshInstance3D.new()
	var tr := TorusMesh.new()
	tr.inner_radius = BLAST_R - 0.22
	tr.outer_radius = BLAST_R
	tr.rings = 40
	tr.ring_segments = 4
	ring.mesh = tr
	ring.scale = Vector3(1, 0.05, 1)
	var rm := StandardMaterial3D.new()
	rm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	rm.albedo_color = Color(1.0, 0.35, 0.2)
	ring.material_override = rm
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_marker.add_child(ring)


func _shell_shape(size: Vector3, pos: Vector3) -> void:
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = size
	cs.shape = bs
	cs.position = pos
	_shell.add_child(cs)


# ------------------------------------------------------------------ API
func activate() -> void:
	if state != "dormant" or dead:
		return
	state = "intro"
	t = 0.0
	Game.warning.emit("SIGNAL LOADER ONLINE", -1)


func reset() -> void:
	hp = HP_MAX
	dead = false
	state = "dormant"
	t = 0.0
	cycles = 0
	frozen = false
	_open_amt = 0.0
	_die_t = 0.0
	_body.position = Vector3.ZERO
	_body.rotation = Vector3.ZERO
	_marker.visible = false
	_shell.collision_layer = Game.L_HOSTILE
	_battery.collision_layer = 0
	Game.boss_alive = true


func is_open() -> bool:
	return state == "open"


func state_left() -> float:
	match state:
		"intro":
			return INTRO_T - t
		"charge":
			return CHARGE_T - t
		"open":
			return OPEN_T - t
	return 0.0


func proxy_hit(part: String, dmg: int, _point: Vector3) -> int:
	if dead or state == "dormant":
		return 0
	if part == "battery" and state == "open":
		var dealt: int = mini(dmg, hp)
		hp -= dmg
		_flash = 1.0
		if hp <= 0:
			hp = 0
			_die()
		return dealt
	return 0


func qa_set_state(s: String, hold: bool = true) -> void:
	state = s
	t = 0.0
	frozen = hold
	if s == "open":
		_marker.visible = false
	elif s == "charge":
		_marker_pos = Game.player.global_position if Game.player != null else global_position
		_marker.visible = true


func _die() -> void:
	dead = true
	state = "dead"
	t = 0.0
	_die_t = 0.0
	Game.boss_alive = false
	_battery.collision_layer = 0
	_shell.collision_layer = 0
	_marker.visible = false
	Game.kills += 1
	Game.warning.emit("LOADER DOWN — GATE OPEN", -1)
	var fx: Fx = Game.fx as Fx
	if fx != null:
		fx.impact(battery_world, Vector3.UP, "boom")
	if Game.player != null:
		Game.player.call("add_shake", 1.0)


func _start_charge() -> void:
	state = "charge"
	t = 0.0
	cycles += 1
	# every third blast targets Rookie, the rest the Guardian
	_marker_target = "rookie" if (cycles % 3 == 0 and Game.rookie != null and Game.rookie_hp > 0) else "player"
	var tn: Node3D = Game.rookie if _marker_target == "rookie" else Game.player
	_marker_pos = tn.global_position
	_marker.visible = true


func _discharge() -> void:
	_marker.visible = false
	var fx: Fx = Game.fx as Fx
	if fx != null:
		fx.impact(_marker_pos + Vector3(0, 0.3, 0), Vector3.UP, "boom")
	if Game.player != null:
		Game.player.call("add_shake", 0.8)
		if Vector2(Game.player.global_position.x - _marker_pos.x, Game.player.global_position.z - _marker_pos.z).length() < BLAST_R:
			Game.player.call("hurt", BLAST_DMG_PLAYER)
	if Game.rookie != null:
		if Vector2(Game.rookie.global_position.x - _marker_pos.x, Game.rookie.global_position.z - _marker_pos.z).length() < BLAST_R:
			Game.rookie.call("hurt", BLAST_DMG_ROOKIE)
	state = "open"
	t = 0.0


func _physics_process(delta: float) -> void:
	battery_world = to_global(_body.position + _battery_mesh.position)
	if not dead:
		_battery.collision_layer = Game.L_HOSTILE if state == "open" else 0
	else:
		_die_t += delta
		_body.rotation.x = minf(0.28, _die_t * 0.2)
		_body.position.y = -minf(0.5, _die_t * 0.3)
		return
	if state == "dormant" or not Game.is_playing():
		return
	var p: Node3D = Game.player
	if p != null:
		var d: Vector3 = p.global_position - global_position
		var want: float = atan2(-d.x, -d.z)
		_yaw = lerp_angle(_yaw, want, minf(1.0, delta * (0.5 if state == "charge" else 1.1)))
		rotation.y = _yaw
	if frozen:
		return
	t += delta
	match state:
		"intro":
			if t >= INTRO_T:
				_start_charge()
		"charge":
			if t < LOCK_T:
				var tn: Node3D = Game.rookie if _marker_target == "rookie" else Game.player
				_marker_pos = tn.global_position
			if t >= CHARGE_T:
				_discharge()
		"open":
			if t >= OPEN_T:
				_start_charge()


func _process(delta: float) -> void:
	_flash = maxf(0.0, _flash - delta * 5.0)
	var target_open: float = 1.0 if state == "open" else 0.0
	_open_amt = lerpf(_open_amt, target_open, minf(1.0, delta * 7.0))
	_shutter_l.position.x = -0.47 - 0.7 * _open_amt
	_shutter_r.position.x = 0.47 + 0.7 * _open_amt
	var glow: float = 0.15
	var tt: float = float(Time.get_ticks_msec()) * 0.001
	match state:
		"intro":
			glow = 0.4 + 0.3 * sin(tt * 8.0)
		"charge":
			glow = 0.9 if sin(tt * 22.0) > 0.0 else 0.2
		"open":
			glow = 2.6 + 0.6 * sin(tt * 9.0) + _flash * 2.0
		"dead":
			glow = 0.0
	_battery_mat.emission_energy_multiplier = glow
	_battery_light.light_energy = glow * 1.4 if state == "open" else glow * 0.25
	_battery_mesh.scale = Vector3.ONE * (1.0 + 0.08 * sin(tt * 9.0) * _open_amt)
	_cannon_tip_mat.emission_energy_multiplier = (0.3 + 3.0 * clampf(t / CHARGE_T, 0.0, 1.0)) if state == "charge" else 0.3
	_eye_mat.emission_energy_multiplier = 0.1 if (state == "dormant" or state == "dead") else 2.0
	if _marker.visible:
		_marker.global_position = Vector3(_marker_pos.x, _marker_pos.y + 0.06, _marker_pos.z)
		var locked: bool = t >= LOCK_T
		_marker_disc_mat.albedo_color = Color(1.0, 0.15, 0.08, 0.5 if locked and sin(tt * 30.0) > 0.0 else 0.28)
	# leg animation: stomp while awake
	if state != "dormant" and state != "dead":
		_walk += delta * (4.0 if state == "charge" else 1.8)
		for i in _legs.size():
			var ph: float = float(i % 2) * PI + (0.0 if i < 2 else PI * 0.5)
			var amp: float = 0.22 if state == "charge" else 0.1
			_legs[i].rotation.x = sin(_walk + ph) * amp
		_body.position.y = absf(sin(_walk)) * 0.06 if state == "charge" else sin(_walk * 0.5) * 0.04
