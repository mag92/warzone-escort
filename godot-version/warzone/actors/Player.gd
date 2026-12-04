class_name Player
extends CharacterBody3D
## The Guardian: CharacterBody3D, over-the-shoulder SpringArm camera, hitscan rifle.

const WALK_SPEED := 4.3
const SPRINT_SPEED := 7.0
const ACCEL := 38.0
const GRAVITY := 25.0
const MOUSE_SENS := 0.0023
const FOV_BASE := 62.0
const SHOULDER := Vector3(0.8, 0.12, 0.0)
const CAM_DIST := 3.1
const EYE_HEIGHT := 1.55
const PITCH_MIN := -1.0
const PITCH_MAX := 0.85

var yaw: float = 0.0
var pitch: float = 0.05
var dead: bool = false
var sprinting: bool = false
var firing: bool = false
var cam_locked: bool = false      # QA: someone else positions the camera

# scripted control (bot / QA): when ai_control is true real input is ignored
var ai_control: bool = false
var ai_move: Vector2 = Vector2.ZERO   # x = right, y = forward
var ai_fire: bool = false
var ai_sprint: bool = false

var weapon: Weapon
var visual: CharacterVisual
var cam: Camera3D
var arm: SpringArm3D
var rig: Node3D
var pitch_node: Node3D

var _body_yaw: float = 0.0
var _aim_hold: float = 0.0
var _kick: float = 0.0
var _shake: float = 0.0
var _fov_kick: float = 0.0
var _hurt_flash: float = 0.0
var speed_now: float = 0.0


func _ready() -> void:
	name = "Player"
	collision_layer = Game.L_GUARDIAN
	collision_mask = Game.L_WORLD | Game.L_ROOKIE | Game.L_HOSTILE
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.38
	cap.height = 1.8
	cs.shape = cap
	cs.position = Vector3(0, 0.9, 0)
	add_child(cs)
	visual = Characters.spawn("guardian") as CharacterVisual
	add_child(visual)
	weapon = Weapon.new()
	weapon.name = "Weapon"
	add_child(weapon)
	weapon.reload_started.connect(func() -> void: visual.play_reload())
	# camera rig (top level so it does not inherit body motion)
	rig = Node3D.new()
	rig.name = "CameraRig"
	rig.top_level = true
	add_child(rig)
	pitch_node = Node3D.new()
	rig.add_child(pitch_node)
	arm = SpringArm3D.new()
	arm.position = SHOULDER
	arm.spring_length = CAM_DIST
	arm.margin = 0.08
	var ss := SphereShape3D.new()
	ss.radius = 0.2
	arm.shape = ss
	arm.collision_mask = Game.L_WORLD
	pitch_node.add_child(arm)
	cam = Camera3D.new()
	cam.name = "Camera"
	cam.fov = FOV_BASE
	cam.near = 0.08
	cam.far = 400.0
	arm.add_child(cam)
	cam.current = true
	Game.camera = cam
	Game.player = self
	Game.phase_changed.connect(_on_phase)
	_update_camera(0.0, true)


func _on_phase(p: String) -> void:
	if p == "lose" and Game.player_hp <= 0 and not dead:
		dead = true
		visual.play_death()
	elif p == "start":
		dead = false
		visual.reset_state()


func teleport(pos: Vector3, new_yaw: float = NAN) -> void:
	global_position = pos
	velocity = Vector3.ZERO
	if not is_nan(new_yaw):
		yaw = new_yaw
		_body_yaw = new_yaw
	_update_camera(0.0, true)


func add_reserve(n: int) -> void:
	weapon.add_reserve(n)


func emit_ammo() -> void:
	weapon._emit()


func hurt(n: int, _src: Object = null) -> void:
	if dead or not Game.is_playing():
		return
	Game.damage_player(n)
	_shake = minf(1.0, _shake + 0.25)
	visual.play_hit()


func add_kick(up: float) -> void:
	_kick += up


func add_shake(a: float) -> void:
	_shake = minf(1.0, _shake + a)


func _unhandled_input(event: InputEvent) -> void:
	if ai_control:
		return
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		var mm: InputEventMouseMotion = event
		yaw -= mm.relative.x * MOUSE_SENS
		pitch = clampf(pitch - mm.relative.y * MOUSE_SENS, PITCH_MIN, PITCH_MAX)
	elif event is InputEventMouseButton and Game.is_playing() and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
		var mb: InputEventMouseButton = event
		if mb.pressed and mb.button_index == MOUSE_BUTTON_LEFT:
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif event.is_action_pressed("ui_cancel"):
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


func look_dir() -> Vector3:
	var cp: float = cos(pitch)
	return Vector3(-sin(yaw) * cp, sin(pitch), -cos(yaw) * cp)


func aim_ray() -> Dictionary:
	# analytic (frame-rate independent): the camera ray through the reticle, started at the shoulder plane
	var basis := Basis(Vector3.UP, yaw) * Basis(Vector3.RIGHT, pitch + _kick)
	var o: Vector3 = global_position + Vector3(0, EYE_HEIGHT, 0) + basis * SHOULDER
	return {"origin": o, "dir": -basis.z}


func fire_once() -> bool:
	if dead or not Game.is_playing() or sprinting:
		return false
	var r: Dictionary = aim_ray()
	var ok: bool = weapon.try_fire(get_world_3d().direct_space_state, r["origin"], r["dir"], visual.muzzle_position(), speed_now)
	if ok:
		_aim_hold = 1.1
		_kick += 0.012 + Game.rng.randf() * 0.008
		yaw += (Game.rng.randf() - 0.5) * 0.006
		_shake = minf(1.0, _shake + 0.05)
		_fov_kick = 1.4
		visual.play_fire()
	return ok


func _physics_process(delta: float) -> void:
	var playing: bool = Game.is_playing() and not dead
	var move_in := Vector2.ZERO
	var want_fire: bool = false
	var want_sprint: bool = false
	if playing:
		if ai_control:
			move_in = ai_move
			want_fire = ai_fire
			want_sprint = ai_sprint
		else:
			move_in = Input.get_vector("move_left", "move_right", "move_forward", "move_back")
			move_in.y = -move_in.y
			want_fire = Input.is_action_pressed("fire") and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED
			want_sprint = Input.is_action_pressed("sprint")
			if Input.is_action_just_pressed("reload"):
				weapon.start_reload()
			if Input.is_action_just_pressed("escort_toggle"):
				Game.set_hold(not Game.hold)
	var fwd := Vector3(-sin(yaw), 0, -cos(yaw))
	var right := Vector3(cos(yaw), 0, -sin(yaw))
	var wish: Vector3 = right * move_in.x + fwd * move_in.y
	if wish.length() > 1.0:
		wish = wish.normalized()
	sprinting = want_sprint and move_in.y > 0.3 and wish.length() > 0.1
	var top: float = SPRINT_SPEED if sprinting else WALK_SPEED
	var tv: Vector3 = wish * top
	var hv := Vector3(velocity.x, 0, velocity.z)
	hv = hv.move_toward(tv, ACCEL * delta)
	velocity.x = hv.x
	velocity.z = hv.z
	if is_on_floor():
		velocity.y = -1.0
	else:
		velocity.y -= GRAVITY * delta
	move_and_slide()
	speed_now = Vector2(velocity.x, velocity.z).length()
	_kick = lerpf(_kick, 0.0, minf(1.0, delta * 8.0))
	weapon.update(delta)
	firing = false
	if playing and want_fire and not sprinting:
		firing = true
		fire_once()
	_aim_hold = maxf(0.0, _aim_hold - delta)
	# body facing: aim direction while shooting, otherwise the move direction
	var face: float = _body_yaw
	if _aim_hold > 0.0 or weapon.reloading:
		face = yaw
	elif speed_now > 0.5:
		face = atan2(-velocity.x, -velocity.z)
	_body_yaw = lerp_angle(_body_yaw, face, minf(1.0, delta * 12.0))
	visual.rotation.y = _body_yaw
	visual.set_motion(speed_now, _aim_hold > 0.0, false)
	visual.set_aim_pitch(pitch)


func _process(delta: float) -> void:
	_shake = maxf(0.0, _shake - delta * 2.5)
	_fov_kick = lerpf(_fov_kick, 0.0, minf(1.0, delta * 9.0))
	_update_camera(delta, false)


func _update_camera(delta: float, snap: bool) -> void:
	if rig == null or cam_locked:
		return
	var target: Vector3 = global_position + Vector3(0, EYE_HEIGHT, 0)
	if snap:
		rig.global_position = target
	else:
		rig.global_position = rig.global_position.lerp(target, minf(1.0, delta * 22.0))
	rig.global_rotation = Vector3(0, yaw, 0)
	pitch_node.rotation = Vector3(pitch + _kick, 0, 0)
	var sprint_fov: float = 2.0 if sprinting else 0.0
	cam.fov = lerpf(cam.fov, FOV_BASE + _fov_kick + sprint_fov, minf(1.0, delta * 10.0)) if not snap else FOV_BASE
	if _shake > 0.0:
		cam.h_offset = (randf() - 0.5) * 0.06 * _shake
		cam.v_offset = (randf() - 0.5) * 0.06 * _shake
	else:
		cam.h_offset = 0.0
		cam.v_offset = 0.0
