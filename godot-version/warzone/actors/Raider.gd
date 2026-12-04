class_name Raider
extends CharacterBody3D
## Scavenger raider. Advances from a flank door, takes Arena cover points, strafes and fires bolts with inaccuracy.

const HP_MAX := 60
const RUN_SPEED := 3.4
const STRAFE_SPEED := 2.1
const FIRE_INTERVAL := 2.0
const SHOOT_RANGE := 26.0
const ERR_ROOKIE := 0.11
const ERR_PLAYER := 0.08
const GRAVITY := 25.0

var kind: String = "raider_a"
var hp: int = HP_MAX
var dead: bool = false
var frozen: bool = false         # QA: pose only, no movement / shooting
var door_index: int = 0
var mode: String = "advance"     # advance | engage | cover
var cover_prone: bool = true
var cover_points: PackedVector3Array = PackedVector3Array()
var bolts: Bolts = null
var visual: CharacterVisual

var _range: float = 16.0
var _fire_cd: float = 1.5
var _strafe_dir: float = 1.0
var _strafe_t: float = 2.0
var _eng_t: float = 4.0
var _cover_t: float = 0.0
var _spot: Vector3 = Vector3.ZERO
var _has_spot: bool = false
var _arrived: bool = false
var _no_los_t: float = 0.0
var _stuck_t: float = 0.0
var _detour_t: float = 0.0
var _los: bool = false
var _los_t: float = 0.0
var _aggro_until: float = 0.0
var _kneel: bool = false
var _yaw: float = 0.0
var _cover_tried: bool = false
var _hit_cd: float = 0.0
var _dead_t: float = 0.0
var _target: Node3D = null
var _shape: CapsuleShape3D
var _cs: CollisionShape3D
var _speed: float = 0.0
var _id: int = 0
static var _next_id: int = 0


func setup(k: String, door: int, pts: PackedVector3Array, b: Bolts) -> void:
	kind = k
	door_index = door
	cover_points = pts
	bolts = b
	_id = _next_id
	_next_id += 1
	hp = HP_MAX
	cover_prone = Game.rng.randf() < 0.65
	_range = 13.0 + Game.rng.randf() * 9.0
	_fire_cd = 1.2 + Game.rng.randf()
	_strafe_dir = -1.0 if Game.rng.randf() < 0.5 else 1.0
	_strafe_t = 1.0 + Game.rng.randf() * 2.0


func _ready() -> void:
	name = "Raider_%d" % _id
	collision_layer = Game.L_HOSTILE
	collision_mask = Game.L_WORLD | Game.L_GUARDIAN | Game.L_ROOKIE | Game.L_HOSTILE
	_cs = CollisionShape3D.new()
	_shape = CapsuleShape3D.new()
	_shape.radius = 0.38
	_shape.height = 1.8
	_cs.shape = _shape
	_cs.position = Vector3(0, 0.9, 0)
	add_child(_cs)
	visual = Characters.spawn(kind) as CharacterVisual
	add_child(visual)
	add_to_group("raiders")
	set_meta("height", 1.8)


func take_hit(dmg: int, _point: Vector3) -> int:
	if dead:
		return 0
	var dealt: int = mini(dmg, hp)
	hp -= dmg
	_aggro_until = Game.match_time + 4.0
	if hp <= 0:
		_die()
	elif _hit_cd <= 0.0:
		visual.play_hit()
		_hit_cd = 0.6
	return dealt


func _die() -> void:
	dead = true
	hp = 0
	Game.kills += 1
	collision_layer = 0
	collision_mask = 0
	_cs.disabled = true
	remove_from_group("raiders")
	visual.play_death()
	visual.set_motion(0.0, false, false)
	if Game.fx != null:
		(Game.fx as Fx).impact(global_position + Vector3(0, 1.0, 0), Vector3.UP, "spark")


func hurt(_n: int, _src: Object = null) -> void:
	pass


func _target_node() -> Node3D:
	var p: Node3D = Game.player
	var r: Node3D = Game.rookie
	if p != null and not bool(p.get("dead")):
		if Game.match_time < _aggro_until:
			return p
		if global_position.distance_to(p.global_position) < 10.0:
			return p
	if r != null and Game.rookie_hp > 0:
		return r
	return p


func _chest(t: Node3D) -> Vector3:
	var h: float = 1.2
	if t == Game.rookie and bool(t.get("kneeling")):
		h = 0.75
	return t.global_position + Vector3(0, h, 0)


func _has_los(from: Vector3, to: Vector3) -> bool:
	var q := PhysicsRayQueryParameters3D.create(from, to, Game.L_WORLD)
	return get_world_3d().direct_space_state.intersect_ray(q).is_empty()


func _pick_cover(t: Node3D) -> bool:
	var best: Vector3 = Vector3.ZERO
	var bd: float = INF
	var found: bool = false
	var tc: Vector3 = _chest(t)
	for c in cover_points:
		var dr: float = Vector2(c.x - global_position.x, c.z - global_position.z).length()
		if dr > 18.0:
			continue
		var dt: float = Vector2(c.x - t.global_position.x, c.z - t.global_position.z).length()
		if dt < 7.0 or dt > _range + 5.0:
			continue
		if not _has_los(c + Vector3(0, 1.0, 0), tc):
			continue
		if dr < bd:
			bd = dr
			best = c
			found = true
	if found:
		_spot = best
		_has_spot = true
		_arrived = false
		_cover_t = 0.0
		mode = "cover"
	return found


func _move(dir: Vector3, speed: float) -> void:
	var d := Vector3(dir.x, 0, dir.z)
	if d.length() < 0.001:
		return
	d = d.normalized()
	velocity.x = d.x * speed
	velocity.z = d.z * speed
	_speed = speed


func _physics_process(delta: float) -> void:
	_hit_cd = maxf(0.0, _hit_cd - delta)
	if dead:
		_dead_t += delta
		velocity = Vector3.ZERO
		if _dead_t > 8.0:
			position.y -= delta * 0.8
		if _dead_t > 10.5:
			queue_free()
		return
	if not Game.is_playing():
		visual.set_motion(0.0, false, false)
		return
	var t: Node3D = _target_node()
	_target = t
	var to_t: Vector3 = t.global_position - global_position
	to_t.y = 0.0
	var dist: float = maxf(0.001, to_t.length())
	var u: Vector3 = to_t / dist
	_los_t -= delta
	if _los_t <= 0.0:
		var eye: Vector3 = global_position + Vector3(0, 1.0 if _kneel else 1.45, 0)
		_los = _has_los(eye, _chest(t))
		_los_t = 0.12 + float(_id % 3) * 0.02
	_speed = 0.0
	velocity.x = 0.0
	velocity.z = 0.0
	_strafe_t -= delta
	_fire_cd -= delta
	var face_dir: Vector3 = u
	var want_kneel: bool = false
	var aiming: bool = false
	var p0: Vector3 = global_position
	if frozen:
		face_dir = u
		aiming = true
		want_kneel = _kneel
	elif mode == "advance":
		if _los and dist <= _range:
			mode = "engage"
			_eng_t = 3.0 + Game.rng.randf() * 3.0
			_fire_cd = maxf(_fire_cd, 0.7 + Game.rng.randf() * 0.7)
		else:
			if cover_prone and not _cover_tried and dist < 36.0 and dist > _range + 2.0:
				_cover_tried = true
				_pick_cover(t)
			var wv: float = sin(Game.match_time * 1.9 + float(_id) * 2.3) * 0.5
			var d := Vector3(u.x - u.z * wv, 0, u.z + u.x * wv)
			if _detour_t > 0.0:
				_detour_t -= delta
				d = Vector3(u.x * 0.25 - u.z * _strafe_dir, 0, u.z * 0.25 + u.x * _strafe_dir)
			_move(d, RUN_SPEED)
			face_dir = d.normalized()
			aiming = _los and dist < SHOOT_RANGE and _fire_cd <= 0.3
	elif mode == "engage":
		aiming = true
		if not _los or dist > _range + 4.0:
			_no_los_t += delta
			if _no_los_t > 0.6:
				mode = "advance"
				_no_los_t = 0.0
		else:
			_no_los_t = 0.0
		if _strafe_t <= 0.0:
			_strafe_dir = -1.0 if Game.rng.randf() < 0.5 else 1.0
			_strafe_t = 1.2 + Game.rng.randf() * 2.0
		var mv := Vector3(-u.z * _strafe_dir, 0, u.x * _strafe_dir)
		var sp: float = STRAFE_SPEED
		if dist < 6.5:
			mv = -u
			sp = STRAFE_SPEED * 1.3
		elif dist > _range:
			mv = u
			sp = RUN_SPEED * 0.8
		_move(mv, sp)
		_eng_t -= delta
		if _eng_t <= 0.0:
			if cover_prone and _pick_cover(t):
				pass
			else:
				_eng_t = 2.0 + Game.rng.randf() * 3.0
	elif mode == "cover":
		aiming = _los
		if not _has_spot:
			mode = "engage"
		else:
			var to_s: Vector3 = _spot - global_position
			to_s.y = 0.0
			if not _arrived:
				if to_s.length() < 0.4:
					_arrived = true
					_cover_t = 3.0 + Game.rng.randf() * 2.5
				else:
					_move(to_s, RUN_SPEED)
					face_dir = to_s.normalized()
					aiming = false
			if _arrived:
				want_kneel = true
				_cover_t -= delta
				if _cover_t <= 0.0 or (not _los and _cover_t < 2.0):
					mode = "engage"
					_eng_t = 3.0 + Game.rng.randf() * 3.0
					_has_spot = false
	# shooting
	if not frozen and _los and dist < SHOOT_RANGE and _fire_cd <= 0.0 and (mode != "cover" or _arrived):
		_shoot(t)
		_fire_cd = FIRE_INTERVAL
	# gravity + movement
	if is_on_floor():
		velocity.y = -1.0
	else:
		velocity.y -= GRAVITY * delta
	move_and_slide()
	# stuck detection while moving
	if _speed > 0.0 and not frozen:
		var moved: float = Vector2(global_position.x - p0.x, global_position.z - p0.z).length()
		if moved < _speed * delta * 0.3:
			_stuck_t += delta
			if _stuck_t > 0.4:
				_stuck_t = 0.0
				if mode == "advance" and _detour_t <= 0.0:
					_detour_t = 1.4
					if Game.rng.randf() < 0.5:
						_strafe_dir = -_strafe_dir
				elif mode == "engage":
					_strafe_dir = -_strafe_dir
				elif mode == "cover" and not _arrived:
					_arrived = true
					_cover_t = 2.0
		else:
			_stuck_t = 0.0
	# pose
	var fy: float = atan2(-face_dir.x, -face_dir.z)
	_yaw = lerp_angle(_yaw, fy, minf(1.0, delta * 9.0))
	visual.rotation.y = _yaw
	_kneel = want_kneel
	var h: float = 1.15 if _kneel else 1.8
	_shape.height = h
	_cs.position.y = h * 0.5
	set_meta("height", h)
	var pitch: float = 0.0
	if aiming:
		var tc: Vector3 = _chest(t)
		var from_y: float = global_position.y + (1.0 if _kneel else 1.4)
		pitch = atan2(tc.y - from_y, dist)
	visual.set_aim_pitch(pitch)
	visual.set_motion(_speed, aiming, _kneel)


func _shoot(t: Node3D) -> void:
	var from: Vector3 = visual.muzzle_position()
	var aim: Vector3 = _chest(t)
	var dir: Vector3 = (aim - from)
	var err: float = ERR_PLAYER if t == Game.player else ERR_ROOKIE
	dir = dir.normalized()
	var side: Vector3 = dir.cross(Vector3.UP)
	if side.length_squared() < 1e-6:
		side = Vector3.RIGHT
	side = side.normalized()
	var upv: Vector3 = side.cross(dir).normalized()
	var a: float = Game.rng.randf() * TAU
	var e: float = sqrt(Game.rng.randf()) * err
	dir = (dir + side * (cos(a) * e) + upv * (sin(a) * e)).normalized()
	if bolts != null:
		bolts.fire(from, dir, self)
	var fx: Fx = Game.fx as Fx
	if fx != null:
		fx.muzzle_flash(from)
	visual.play_fire()
