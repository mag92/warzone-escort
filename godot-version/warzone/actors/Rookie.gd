class_name Rookie
extends CharacterBody3D
## The technician with the ignition cell. Follows the Arena route; Q holds him, threats make him kneel.

const SPEED := 0.9
const THREAT_CLEAR := 1.6

var route: Route
var s: float = 0.0
var gate_s: float = INF
var dead: bool = false
var kneeling: bool = false
var status: String = "MOVING"
var threat_yaw: float = NAN
var frozen: bool = false        # QA: ignore movement logic

var visual: CharacterVisual
var _v: float = 0.0
var _threat_t: float = 99.0
var _panic_t: float = 0.0
var _shape: CapsuleShape3D
var _cs: CollisionShape3D
var _yaw: float = 0.0
var _last_wp: int = -1


func _ready() -> void:
	name = "Rookie"
	collision_layer = Game.L_ROOKIE
	collision_mask = 0
	_cs = CollisionShape3D.new()
	_shape = CapsuleShape3D.new()
	_shape.radius = 0.38
	_shape.height = 1.8
	_cs.shape = _shape
	_cs.position = Vector3(0, 0.9, 0)
	add_child(_cs)
	visual = Characters.spawn("rookie") as CharacterVisual
	add_child(visual)
	Game.rookie = self
	Game.phase_changed.connect(_on_phase)


func setup(r: Route, start_s: float = 0.0) -> void:
	route = r
	set_route_distance(start_s)


func set_route_distance(d: float) -> void:
	s = clampf(d, 0.0, route.total)
	global_position = route.point_at(s)
	var dir: Vector3 = route.dir_at(s + 0.3)
	_yaw = atan2(-dir.x, -dir.z)
	visual.rotation.y = _yaw


func _on_phase(p: String) -> void:
	if p == "start":
		dead = false
		visual.reset_state()
		_threat_t = 99.0
	elif p == "lose" and Game.rookie_hp <= 0 and not dead:
		dead = true
		visual.play_death()


func hurt(n: int, _src: Object = null) -> void:
	if dead or not Game.is_playing():
		return
	Game.damage_rookie(n)
	_panic_t = 1.4
	visual.play_hit()


func take_blast(n: int) -> void:
	hurt(n)


func _physics_process(delta: float) -> void:
	if route == null:
		return
	var playing: bool = Game.is_playing() and not dead
	if Game.threatened:
		_threat_t = 0.0
	else:
		_threat_t += delta
	var threat_active: bool = Game.threatened or _threat_t < THREAT_CLEAR
	var gated: bool = Game.boss_alive and s >= gate_s - 0.01
	if dead:
		status = "DOWN"
	elif threat_active:
		status = "THREAT"
	elif gated:
		status = "GATE LOCKED"
	elif Game.hold:
		status = "YOUR HOLD"
	else:
		status = "MOVING"
	kneeling = (status == "THREAT") and not dead
	_panic_t = maxf(0.0, _panic_t - delta)
	var want_move: bool = playing and status == "MOVING" and s < route.total and not frozen
	_v = lerpf(_v, SPEED if want_move else 0.0, minf(1.0, delta * (3.5 if want_move else 9.0)))
	if _v < 0.01 and not want_move:
		_v = 0.0
	if playing and not frozen:
		s += _v * delta
		if Game.boss_alive and s > gate_s:
			s = gate_s
		s = minf(s, route.total)
		global_position = route.point_at(s)
		var idx: int = 0
		for i in range(1, route.pts.size()):
			if s >= route.cum[i] - 0.02:
				idx = i
		if idx != _last_wp:
			_last_wp = idx
			Game.set_waypoint(idx)
		if s >= route.total - 0.6:
			Game.finish(true)
	var want_yaw: float = _yaw
	if kneeling and not is_nan(threat_yaw):
		want_yaw = threat_yaw
	else:
		var d: Vector3 = route.dir_at(s + 0.3)
		want_yaw = atan2(-d.x, -d.z)
	_yaw = lerp_angle(_yaw, want_yaw, minf(1.0, delta * 4.5))
	visual.rotation.y = _yaw
	visual.set_motion(_v, false, kneeling, _panic_t > 0.0 and not dead)
	# kneeling shrinks the hit capsule (bolts at standing height pass over)
	var h: float = 1.15 if kneeling else 1.8
	_shape.height = h
	_cs.position.y = h * 0.5
	set_meta("height", h)
