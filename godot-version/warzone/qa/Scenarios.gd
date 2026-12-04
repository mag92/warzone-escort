class_name Scenarios
extends RefCounted
## Deterministic staging for QA stills. Everything is explicit (no RNG-dependent layout); AI is frozen so poses are exact.
## Shot names: departure | technician | crossfire | hold | impact | loader | convoy | loss

static func _fwd(yaw: float) -> Vector3:
	return Vector3(-sin(yaw), 0, -cos(yaw))


static func _right(yaw: float) -> Vector3:
	return Vector3(cos(yaw), 0, -sin(yaw))


## place a raider relative to a viewpoint: f metres forward, r metres right of (origin, yaw)
static func _raider(main: Node, kind: String, origin: Vector3, yaw: float, f: float, r: float, face: Vector3, kneel: bool = false, door: int = 0) -> Raider:
	var pos: Vector3 = origin + _fwd(yaw) * f + _right(yaw) * r
	var rd: Raider = main.spawner.spawn_raider(kind, pos, door)
	rd.frozen = true
	rd._kneel = kneel
	rd._los = true
	rd._los_t = 99.0
	var d: Vector3 = face - pos
	rd._yaw = atan2(-d.x, -d.z)
	rd.visual.rotation.y = rd._yaw
	return rd


static func _setup_player(main: Node, pos: Vector3, yaw: float, pitch: float = 0.05) -> void:
	main.player.teleport(pos, yaw)
	main.player.pitch = pitch
	main.player._update_camera(0.0, true)


static func stage(main: Node, scenario: String, shot: String) -> Dictionary:
	var cfg: Dictionary = {"hide_hud": false}
	main.spawner.enabled = false
	main.rookie.frozen = true
	var route: Route = main.route
	match scenario:
		"spawn":
			if shot == "technician":
				cfg["hide_hud"] = true
				cfg["cam"] = _technician_cam(main)
		"fight":
			_stage_fight(main, shot)
		"boss":
			_stage_boss(main)
		"win":
			_stage_win(main)
		"lose":
			_stage_lose(main, shot)
		_:
			pass
	return cfg


static func _technician_cam(main: Node) -> Dictionary:
	var rk: Rookie = main.rookie
	rk.set_route_distance(2.0)
	var y: float = rk._yaw
	var f: Vector3 = _fwd(y)
	var r: Vector3 = _right(y)
	var target: Vector3 = rk.global_position + Vector3(0, 1.25, 0)
	var pos: Vector3 = rk.global_position - f * 2.7 + r * 1.5 + Vector3(0, 1.75, 0)
	return {"pos": pos, "look": target, "fov": 42.0}


static func _stage_fight(main: Node, shot: String) -> void:
	var route: Route = main.route
	var rk: Rookie = main.rookie
	rk.set_route_distance(44.0)
	var ppos: Vector3 = route.point_at(38.0)
	var yaw: float = -0.95
	var rp: Vector3 = rk.global_position
	match shot:
		"crossfire":
			_setup_player(main, ppos, yaw)
			_raider(main, "raider_a", ppos, yaw, 15.0, -3.5, rp)
			_raider(main, "raider_b", ppos, yaw, 17.0, 2.5, rp, true)
			_raider(main, "raider_b", ppos, yaw, 12.0, 6.5, rp)
			_raider(main, "raider_a", ppos, yaw, 19.0, -8.0, rp)
		"hold":
			Game.set_hold(true)
			_setup_player(main, ppos, yaw + 0.5)
			_raider(main, "raider_a", rp, yaw, 10.0, -2.0, rp)
			_raider(main, "raider_b", rp, yaw, 11.0, 3.0, rp, true)
		"impact":
			_setup_player(main, ppos, yaw)
			var rd: Raider = _raider(main, "raider_a", ppos, yaw, 13.0, 0.0, rp)
			_raider(main, "raider_b", ppos, yaw, 15.0, 4.5, rp, true)
			# aim exactly at the first raider's chest
			var d: Vector3 = (rd.global_position + Vector3(0, 1.25, 0)) - (main.player.aim_ray()["origin"] as Vector3)
			main.player.yaw = atan2(-d.x, -d.z)
			main.player.pitch = atan2(d.y, Vector2(d.x, d.z).length())
			main.player._update_camera(0.0, true)
		_:
			_setup_player(main, ppos, yaw)


static func _stage_boss(main: Node) -> void:
	var boss: Boss = main.boss
	var rk: Rookie = main.rookie
	rk.set_route_distance(rk.gate_s)
	boss.activate()
	var ppos: Vector3 = boss.global_position + Vector3(2.5, 0, 17.0)
	var d: Vector3 = boss.battery_world - ppos
	_setup_player(main, ppos, atan2(-d.x, -d.z), 0.12)
	boss.qa_set_state("open", true)
	boss._yaw = atan2(-(ppos.x - boss.global_position.x), -(ppos.z - boss.global_position.z))
	boss.rotation.y = boss._yaw


static func _stage_win(main: Node) -> void:
	var route: Route = main.route
	main.rookie.set_route_distance(route.total - 3.0)
	main.boss.hp = 1
	main.boss.state = "open"
	main.boss.proxy_hit("battery", 5, Vector3.ZERO)   # loader already destroyed on the way
	var rp: Vector3 = main.rookie.global_position
	_setup_player(main, rp + Vector3(2.8, 0, 3.6), 0.35, 0.02)
	Game.finish(true)


static func _stage_lose(main: Node, shot: String = "") -> void:
	var route: Route = main.route
	main.rookie.set_route_distance(90.0)
	var ppos: Vector3 = route.point_at(84.0)
	_setup_player(main, ppos, 0.1)
	Game.god = false
	if shot.contains("rookie"):
		Game.damage_rookie(60)
		Game.damage_rookie(100)
	else:
		Game.damage_player(70)
		Game.damage_player(100)
	Game.damage_player(5)   # must be ignored: terminal transition happens once


## runs just before the screenshot (coroutine-friendly)
static func finale(main: Node, scenario: String, shot: String) -> void:
	if shot == "impact":
		var hud: Hud = main.hud
		hud.force_hit_marker = true
		(main.fx as Fx).hold_flash = true
		main.player.weapon.cooldown = 0.0
		Game.last_hit_kind = "hit"
		main.player.fire_once()
		Game.last_hit_kind = "hit"
	elif shot == "loader":
		pass
