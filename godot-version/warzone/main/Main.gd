extends Node3D
## Owns the match: builds world + actors, wires Game, handles start/restart input.

const ARENA_PATH := "res://world/Arena.tscn"
const BOSS_POS := Vector3(0, 0, -50)

var arena: Node3D
var player: Player
var rookie: Rookie
var boss: Boss
var spawner: Spawner
var bolts: Bolts
var fx: Fx
var hud: Hud
var route: Route
var pickups: Array[Pickup] = []


func _ready() -> void:
	arena = _make_arena()
	add_child(arena)
	var pts: PackedVector3Array = arena.call("get_route")
	var doors: PackedVector3Array = arena.call("get_door_positions")
	var cover: PackedVector3Array = arena.call("get_cover_points")
	route = Route.new(pts)
	Game.arena = arena
	Game.route = pts
	Game.route_len = route.total

	fx = Fx.new()
	add_child(fx)
	Game.fx = fx
	bolts = Bolts.new()
	add_child(bolts)

	# HUD subscribes before the first state broadcast
	hud = Hud.new()
	add_child(hud)
	Game.hud = hud

	player = Player.new()
	add_child(player)
	var start: Vector3 = pts[0] + Vector3(1.2, 0, 4.0)
	player.teleport(start, 0.2)
	player.pitch = 0.05

	rookie = Rookie.new()
	add_child(rookie)
	rookie.setup(route, 2.0)

	boss = Boss.new()
	add_child(boss)
	boss.position = BOSS_POS
	if arena.has_method("get_loader_position"):
		boss.position = arena.call("get_loader_position")
	boss.rotation.y = 0.0
	rookie.gate_s = maxf(10.0, float(route.project(boss.position)["s"]) - 11.0)

	spawner = Spawner.new()
	add_child(spawner)
	spawner.setup(route, doors, cover, rookie, boss, bolts)

	_place_pickups(cover)

	Game.phase_changed.connect(_on_phase)
	Game.start_match(Qa.seed_value if Qa.active else 1)
	if Game.autobegin_next:
		Game.autobegin_next = false
		Game.begin()
	Qa.main_ready(self)


func _make_arena() -> Node3D:
	if ResourceLoader.exists(ARENA_PATH):
		var ps: PackedScene = load(ARENA_PATH)
		if ps != null:
			var inst: Node = ps.instantiate()
			if inst is Node3D and inst.has_method("get_route"):
				return inst as Node3D
			inst.queue_free()
	return FlatArena.new()


func _place_pickups(cover: PackedVector3Array) -> void:
	var specs: Array[Dictionary] = []
	for kind in ["ammo", "kit"]:
		var pts: PackedVector3Array = PackedVector3Array()
		if arena.has_method("get_pickup_points"):
			pts = arena.call("get_pickup_points", kind)
		if pts.is_empty():
			# derive from reachable cover points near the route
			var fr: Array[float] = [0.32, 0.66] if kind == "ammo" else [0.2, 0.78]
			for f in fr:
				var rp: Vector3 = route.point_at(route.total * f)
				var best: Vector3 = rp + Vector3(4, 0, 0)
				var bd: float = INF
				for c in cover:
					var d: float = Vector2(c.x - rp.x, c.z - rp.z).length()
					if d > 3.0 and d < bd:
						bd = d
						best = c
				pts.append(best)
		for p in pts:
			specs.append({"kind": kind, "pos": p})
	for sp in specs:
		var pk := Pickup.new()
		add_child(pk)
		pk.setup(sp["kind"], sp["pos"])
		pickups.append(pk)


func _on_phase(p: String) -> void:
	if Qa.active:
		return
	if p == "playing":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	else:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


func restart() -> void:
	Game.autobegin_next = true
	get_tree().reload_current_scene()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_accept"):
		if Game.phase == "start":
			Game.begin()
		elif Game.phase == "win" or Game.phase == "lose":
			restart()
	elif event is InputEventMouseButton and event.pressed and (event as InputEventMouseButton).button_index == MOUSE_BUTTON_LEFT:
		if Game.phase == "start":
			Game.begin()
		elif Game.phase == "win" or Game.phase == "lose":
			restart()
