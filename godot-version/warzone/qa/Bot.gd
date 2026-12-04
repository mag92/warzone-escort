class_name Bot
extends Node
## Deterministic autopilot for QA: drives Player through its ai_* controls (no real input). Seeded, human-ish aim (turn rate + noise).

var player: Player
var rng := RandomNumberGenerator.new()
var turn_rate: float = 4.5
var noise: float = 0.022
var log_actions: bool = false

var _noise_yaw: float = 0.0
var _noise_pitch: float = 0.0
var _noise_t: float = 0.0
var _strafe: float = 1.0
var _strafe_t: float = 0.0
var _react_t: float = 0.0
var _last_state: String = ""
var shots_fired: int = 0


func setup(p: Player, seed_value: int) -> void:
	player = p
	rng.seed = seed_value * 7919 + 13
	player.ai_control = true


func _eye() -> Vector3:
	return player.global_position + Vector3(0, 1.55, 0)


func _los(to: Vector3) -> bool:
	var q := PhysicsRayQueryParameters3D.create(_eye(), to, Game.L_WORLD)
	return player.get_world_3d().direct_space_state.intersect_ray(q).is_empty()


func _physics_process(delta: float) -> void:
	if player == null:
		return
	if not Game.is_playing() or player.dead:
		player.ai_fire = false
		player.ai_move = Vector2.ZERO
		return
	var pp: Vector3 = player.global_position
	var rk: Rookie = Game.rookie as Rookie
	var boss: Boss = Game.boss as Boss
	var weapon: Weapon = player.weapon

	# ---- target selection
	var aim_pt: Vector3 = Vector3.ZERO
	var has_target: bool = false
	var tgt_dist: float = INF
	var best: float = INF
	for n in get_tree().get_nodes_in_group("raiders"):
		var r: Raider = n as Raider
		if r == null or r.dead:
			continue
		var h: float = 0.8 if bool(r.get("_kneel")) else 1.25
		var cp: Vector3 = r.global_position + Vector3(0, h, 0)
		var d: float = pp.distance_to(r.global_position)
		if d > 48.0 or not _los(cp):
			continue
		var score: float = d
		if rk != null:
			score = d * 0.5 + r.global_position.distance_to(rk.global_position) * 1.5
		if score < best:
			best = score
			aim_pt = cp
			has_target = true
			tgt_dist = d
	var boss_open: bool = boss != null and Game.boss_alive and boss.state == "open"
	if not has_target and boss_open:
		aim_pt = boss.battery_world
		has_target = true
		tgt_dist = pp.distance_to(aim_pt)

	# ---- aim
	_noise_t -= delta
	if _noise_t <= 0.0:
		_noise_t = 0.25
		_noise_yaw = rng.randfn(0.0, noise)
		_noise_pitch = rng.randfn(0.0, noise)
	var desired_yaw: float = player.yaw
	var desired_pitch: float = 0.02
	if has_target:
		var d3: Vector3 = aim_pt - (player.aim_ray()["origin"] as Vector3)
		var hd: float = Vector2(d3.x, d3.z).length()
		desired_yaw = atan2(-d3.x, -d3.z) + _noise_yaw
		desired_pitch = atan2(d3.y, hd) + _noise_pitch
	elif rk != null:
		var ahead: Vector3 = rk.route.point_at(rk.s + 10.0) - pp
		desired_yaw = atan2(-ahead.x, -ahead.z)
	var dy: float = wrapf(desired_yaw - player.yaw, -PI, PI)
	var step: float = turn_rate * delta
	player.yaw += clampf(dy, -step, step)
	var dp: float = desired_pitch - player.pitch
	player.pitch = clampf(player.pitch + clampf(dp, -step, step), Player.PITCH_MIN, Player.PITCH_MAX)
	var aligned: bool = absf(dy) < 0.035 and absf(dp) < 0.05
	_react_t = _react_t + delta if has_target else 0.0
	player.ai_fire = has_target and aligned and _react_t > 0.4 and tgt_dist < 60.0 and not weapon.reloading

	# ---- reload
	if weapon.mag == 0 or (weapon.mag < 8 and (not has_target or tgt_dist > 30.0)):
		weapon.start_reload()

	# ---- movement goal
	var goal_dir: Vector3 = Vector3.ZERO
	var sprint: bool = false
	var rpos: Vector3 = rk.global_position if rk != null else pp
	var to_rk: Vector3 = rpos - pp
	to_rk.y = 0.0
	# boss blast avoidance
	var evading: bool = false
	if boss != null and Game.boss_alive and boss.state == "charge" and boss.t > Boss.LOCK_T * 0.8:
		var marker: Vector3 = boss.get("_marker_pos")
		var away: Vector3 = pp - marker
		away.y = 0.0
		if away.length() < Boss.BLAST_R + 1.8:
			goal_dir = away.normalized() if away.length() > 0.05 else Vector3.RIGHT
			sprint = true
			evading = true
	if not evading:
		# strafe while engaging
		_strafe_t -= delta
		if _strafe_t <= 0.0:
			_strafe_t = 0.8 + rng.randf() * 1.4
			_strafe = -1.0 if rng.randf() < 0.5 else 1.0
		var fwd := Vector3(-sin(player.yaw), 0, -cos(player.yaw))
		var right := Vector3(cos(player.yaw), 0, -sin(player.yaw))
		if boss != null and Game.boss_alive and boss.state != "dormant":
			var to_b: Vector3 = boss.global_position - pp
			to_b.y = 0.0
			var bd: float = to_b.length()
			if bd > 20.0:
				goal_dir = to_b.normalized()
			elif bd < 13.0:
				goal_dir = -to_b.normalized()
			else:
				goal_dir = right * _strafe * 0.4
		elif has_target and tgt_dist < 30.0:
			goal_dir = right * _strafe * 0.6
			if to_rk.length() > 9.0:
				goal_dir += to_rk.normalized() * 0.8
		else:
			var want_pickup: Node3D = _pickup_goal()
			if want_pickup != null:
				var pd: Vector3 = want_pickup.global_position - pp
				pd.y = 0.0
				goal_dir = pd.normalized()
			elif to_rk.length() > 5.5:
				goal_dir = to_rk.normalized()
				sprint = to_rk.length() > 14.0
			elif to_rk.length() < 3.0:
				goal_dir = -to_rk.normalized() * 0.5
	var fwd2 := Vector3(-sin(player.yaw), 0, -cos(player.yaw))
	var right2 := Vector3(cos(player.yaw), 0, -sin(player.yaw))
	player.ai_move = Vector2(goal_dir.dot(right2), goal_dir.dot(fwd2))
	player.ai_sprint = sprint and not player.ai_fire


func _pickup_goal() -> Node3D:
	var need_ammo: bool = player.weapon.reserve < 60
	var need_hp: bool = Game.player_hp < 60 or Game.rookie_hp < 60
	if not need_ammo and not need_hp:
		return null
	var best: Node3D = null
	var bd: float = 34.0
	for n in get_tree().get_nodes_in_group("pickups"):
		var p: Pickup = n as Pickup
		if p == null or p.used:
			continue
		if (p.kind == "ammo" and not need_ammo) or (p.kind == "kit" and not need_hp):
			continue
		var d: float = player.global_position.distance_to(p.global_position)
		if d < bd:
			bd = d
			best = p
	return best
