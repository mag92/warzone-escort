extends Node
## QA / capture driver (autoload "Qa"). User args after `--`:
##   --autostart --god --seed=N --quality=still|high --scenario=spawn|fight|boss|win|lose --shot=name --frames=N
##   extras: --bot (autopilot), --sim (headless run to the end, prints result), --timescale=N, --max-time=S, --out=DIR
## Stills: stage deterministically, wait N rendered frames (default 30), save viewport PNG to user://shots/<name>.png (or --out), print path, quit.

var active: bool = false
var autostart: bool = false
var god: bool = false
var seed_value: int = 1
var quality: String = "high"
var scenario: String = ""
var shot: String = ""
var frames: int = 30
var bot_on: bool = false
var sim: bool = false
var timescale: float = 1.0
var max_time: float = 540.0
var out_dir: String = "user://shots"
var main_node: Node3D = null
var bot: Bot = null

var _sim_next_log: float = 0.0
var _sim_done: bool = false


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		active = true
		if a == "--autostart":
			autostart = true
		elif a == "--god":
			god = true
		elif a == "--bot":
			bot_on = true
		elif a == "--sim":
			sim = true
			bot_on = true
		elif a.begins_with("--seed="):
			seed_value = int(a.substr(7))
		elif a.begins_with("--quality="):
			quality = a.substr(10)
		elif a.begins_with("--scenario="):
			scenario = a.substr(11)
		elif a.begins_with("--shot="):
			shot = a.substr(7)
		elif a.begins_with("--frames="):
			frames = int(a.substr(9))
		elif a.begins_with("--timescale="):
			timescale = float(a.substr(12))
		elif a.begins_with("--max-time="):
			max_time = float(a.substr(11))
		elif a.begins_with("--out="):
			out_dir = a.substr(6)
	set_physics_process(false)


## called by Main at the end of its _ready()
func main_ready(main: Node3D) -> void:
	main_node = main
	if not active:
		return
	Engine.time_scale = timescale
	if god:
		Game.god = true
	if bot_on:
		bot = Bot.new()
		bot.name = "Bot"
		main.add_child(bot)
		bot.setup(main.player, seed_value)
	if autostart or scenario != "" or bot_on:
		Game.begin()
	if sim:
		set_physics_process(true)
		print("QA_SIM start seed=%d god=%s timescale=%.1f" % [seed_value, str(god), timescale])
	if scenario != "":
		_run_scenario.call_deferred()


func _physics_process(_delta: float) -> void:
	if not sim or _sim_done:
		return
	var t: float = Game.match_time
	if t >= _sim_next_log:
		_sim_next_log = t + 15.0
		print(_status_line())
	if Game.phase == "win" or Game.phase == "lose" or t > max_time:
		_sim_done = true
		var res: String = Game.phase if Game.phase != "playing" else "timeout"
		var acc: int = int(round(100.0 * float(Game.hits) / float(maxi(1, Game.shots))))
		print("QA_RESULT result=%s time=%.1f kills=%d shots=%d accuracy=%d%% player_hp=%d rookie_hp=%d waypoint=%d boss_alive=%s reason=\"%s\"" % [res, t, Game.kills, Game.shots, acc, Game.player_hp, Game.rookie_hp, Game.waypoint, str(Game.boss_alive), Game.outcome_reason])
		get_tree().quit(0 if res == "win" else 1)


func _status_line() -> String:
	var boss_state: String = "-"
	if Game.boss != null:
		boss_state = "%s hp=%d" % [Game.boss.state, Game.boss.hp]
	var alive: int = get_tree().get_nodes_in_group("raiders").size()
	var w: Weapon = Game.player.weapon
	return "QA_T t=%.0f wp=%d s=%.0f hp=%d rookie=%d raiders=%d kills=%d ammo=%d/%d boss=%s threat=%s" % [Game.match_time, Game.waypoint, Game.rookie.s, Game.player_hp, Game.rookie_hp, alive, Game.kills, w.mag, w.reserve, boss_state, str(Game.threatened)]


func _run_scenario() -> void:
	await get_tree().process_frame
	await get_tree().process_frame
	var cfg: Dictionary = Scenarios.stage(main_node, scenario, shot)
	var hud: Hud = main_node.hud
	hud.show_hud = not bool(cfg.get("hide_hud", false))
	if cfg.has("cam"):
		main_node.player.cam_locked = true
	for i in frames:
		await get_tree().process_frame
		if cfg.has("cam"):
			_apply_cam(cfg["cam"])
	await Scenarios.finale(main_node, scenario, shot)
	if shot == "impact":
		Engine.time_scale = 0.001
	for i in 3:
		await get_tree().process_frame
	_report_visibility()
	await RenderingServer.frame_post_draw
	_save(shot if shot != "" else scenario)
	Engine.time_scale = 1.0
	get_tree().quit()


func _apply_cam(c: Dictionary) -> void:
	var pos: Vector3 = c["pos"]
	var look: Vector3 = c["look"]
	var cam: Camera3D = Game.camera
	cam.top_level = true
	cam.global_transform = Transform3D(Basis.looking_at(look - pos, Vector3.UP), pos)
	cam.fov = float(c.get("fov", 62.0))


func _save(name_: String) -> void:
	var img: Image = get_viewport().get_texture().get_image()
	if img == null:
		print("QA_SHOT skipped (no image; headless?) name=%s" % name_)
		return
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(out_dir))
	var path: String = "%s/%s.png" % [out_dir, name_]
	var err: int = img.save_png(path)
	print("QA_SHOT %s size=%s err=%d" % [ProjectSettings.globalize_path(path), str(img.get_size()), err])


## Prints where the important things land on screen (framing evidence for stills where nobody can eyeball the PNG).
func _report_visibility() -> void:
	var cam: Camera3D = Game.camera
	if cam == null:
		return
	var vp: Vector2 = get_viewport().get_visible_rect().size
	var space: PhysicsDirectSpaceState3D = cam.get_world_3d().direct_space_state
	var items: Array[Dictionary] = []
	items.append({"n": "player", "p": Game.player.global_position + Vector3(0, 1.3, 0), "glb": (Game.player.visual as CharacterVisual).is_glb})
	items.append({"n": "rookie", "p": Game.rookie.global_position + Vector3(0, 1.3, 0), "glb": (Game.rookie.visual as CharacterVisual).is_glb, "extra": Game.rookie.status})
	for n in get_tree().get_nodes_in_group("raiders"):
		var r: Raider = n as Raider
		items.append({"n": "%s(%s)" % [r.name, r.kind], "p": r.global_position + Vector3(0, 1.2, 0), "glb": r.visual.is_glb, "extra": "kneel" if r._kneel else "stand"})
	if Game.boss != null and Game.boss.state != "dormant":
		items.append({"n": "boss_battery(%s)" % Game.boss.state, "p": Game.boss.battery_world})
	print("QA_VIS viewport=%s fov=%.1f phase=%s hold=%s threat=%s hp=%d/%d" % [str(vp), cam.fov, Game.phase, str(Game.hold), str(Game.threatened), Game.player_hp, Game.rookie_hp])
	for it in items:
		var p: Vector3 = it["p"]
		var behind: bool = cam.is_position_behind(p)
		var sp: Vector2 = cam.unproject_position(p)
		var inside: bool = (not behind) and sp.x >= 0.0 and sp.y >= 0.0 and sp.x <= vp.x and sp.y <= vp.y
		var q := PhysicsRayQueryParameters3D.create(cam.global_position, p, Game.L_WORLD)
		var blocked: bool = not space.intersect_ray(q).is_empty()
		print("QA_VIS %-26s screen=(%4d,%4d) in_frame=%s occluded_by_world=%s dist=%.1f glb=%s %s" % [it["n"], sp.x, sp.y, str(inside), str(blocked), cam.global_position.distance_to(p), str(it.get("glb", "-")), str(it.get("extra", ""))])
