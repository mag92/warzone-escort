class_name Spawner
extends Node
## Four flank waves from the Arena doors with timed warnings, Signal Loader trigger, and Rookie threat detection.

const TELEGRAPH := 1.8
const RELEASE_EVERY := 2.4
const MAX_ACTIVE := 5
const DOOR_LABEL: Array[String] = ["DOOR A — WEST", "DOOR B — EAST", "DOOR C — WEST", "DOOR D — EAST"]
const KINDS: Array[String] = ["raider_a", "raider_b"]

var doors: PackedVector3Array = PackedVector3Array()
var cover: PackedVector3Array = PackedVector3Array()
var route: Route
var rookie: Rookie
var boss: Boss
var bolts: Bolts
var raiders_root: Node3D
var boss_trigger_s: float = 0.0
var telegraph_door: int = -1
var wave_no: int = 0
var enabled: bool = true         # QA can switch off the scripted waves

var _waves: Array[Dictionary] = []
var _next_wave: int = 0
var _queue: Array[int] = []
var _rel_t: float = 0.0
var _spawned: int = 0
var _threat_t: float = 0.0
var _warned_door: int = -1


func setup(p_route: Route, p_doors: PackedVector3Array, p_cover: PackedVector3Array, p_rookie: Rookie, p_boss: Boss, p_bolts: Bolts) -> void:
	route = p_route
	doors = p_doors
	cover = p_cover
	rookie = p_rookie
	boss = p_boss
	bolts = p_bolts
	raiders_root = Node3D.new()
	raiders_root.name = "Raiders"
	add_child(raiders_root)
	var c: PackedFloat32Array = route.cum
	_waves = [
		{"s": 8.0, "doors": [0, 0, 0, 0]},
		{"s": c[1] + 8.0, "doors": [1, 0, 1, 0, 1, 0]},
		{"s": c[2] + 8.0, "doors": [2, 1, 2, 1, 2, 1]},
		{"s": c[3] + 10.0, "doors": [3, 2, 3, 2, 3, 2, 3, 2]},
	]
	boss_trigger_s = c[c.size() - 2] - 2.0
	Game.spawner = self


func raiders_alive() -> int:
	return get_tree().get_nodes_in_group("raiders").size()


func start_wave(i: int) -> void:
	if i < 0 or i >= _waves.size():
		return
	var first: bool = _queue.is_empty()
	for d in _waves[i]["doors"]:
		_queue.append(int(d))
	wave_no = maxi(wave_no, i + 1)
	if first:
		_rel_t = TELEGRAPH + 1.2


func spawn_raider(kind: String, pos: Vector3, door: int = 0) -> Raider:
	var r := Raider.new()
	r.setup(kind, door, cover, bolts)
	raiders_root.add_child(r)
	r.global_position = pos
	return r


func _release(door: int) -> void:
	var d: Vector3 = doors[door]
	var inward: float = 1.0 if d.x < 0.0 else -1.0
	var pos := Vector3(d.x + inward * 2.2, d.y, d.z + (Game.rng.randf() - 0.5) * 2.2)
	var kind: String = KINDS[_spawned % 2]
	_spawned += 1
	var r: Raider = spawn_raider(kind, pos, door)
	r._yaw = -inward * PI / 2.0


func _physics_process(delta: float) -> void:
	if not Game.is_playing() or route == null:
		return
	var s: float = rookie.s
	if enabled:
		while _next_wave < _waves.size() and s >= float(_waves[_next_wave]["s"]):
			start_wave(_next_wave)
			_next_wave += 1
		if boss != null and boss.state == "dormant" and not boss.dead:
			if s >= boss_trigger_s or (Game.player != null and Game.player.global_position.distance_to(boss.global_position) < 16.0):
				boss.activate()
		_update_queue(delta)
	_threat_t -= delta
	if _threat_t <= 0.0:
		_threat_t = 0.12
		_compute_threat()


func _update_queue(delta: float) -> void:
	if _queue.is_empty():
		telegraph_door = -1
		_warned_door = -1
		return
	_rel_t -= delta
	var head: int = _queue[0]
	if _rel_t <= TELEGRAPH:
		telegraph_door = head
		if _warned_door != head:
			_warned_door = head
			Game.warning.emit("FLANK WARNING — " + DOOR_LABEL[head], head)
	if _rel_t <= 0.0 and raiders_alive() < MAX_ACTIVE:
		_queue.pop_front()
		_release(head)
		_rel_t = RELEASE_EVERY
		telegraph_door = -1
	elif _rel_t < 0.0:
		_rel_t = 0.0


func _compute_threat() -> void:
	var near: bool = false
	var best: float = 13.0
	var yaw: float = NAN
	var rp: Vector3 = rookie.global_position
	var space: PhysicsDirectSpaceState3D = rookie.get_world_3d().direct_space_state
	for n in get_tree().get_nodes_in_group("raiders"):
		var r: Raider = n as Raider
		if r == null or r.dead:
			continue
		var d: float = Vector2(r.global_position.x - rp.x, r.global_position.z - rp.z).length()
		if d > 12.0:
			continue
		var vis: bool = d < 6.5
		if not vis:
			var q := PhysicsRayQueryParameters3D.create(r.global_position + Vector3(0, 1.45, 0), rp + Vector3(0, 1.2, 0), Game.L_WORLD)
			vis = space.intersect_ray(q).is_empty()
		if vis:
			near = true
			if d < best:
				best = d
				yaw = atan2(-(r.global_position.x - rp.x), -(r.global_position.z - rp.z))
	if boss != null and boss.state != "dormant" and not boss.dead:
		var bd: float = Vector2(boss.global_position.x - rp.x, boss.global_position.z - rp.z).length()
		if bd < 24.0:
			near = true
			if bd < best:
				yaw = atan2(-(boss.global_position.x - rp.x), -(boss.global_position.z - rp.z))
	rookie.threat_yaw = yaw
	Game.set_threat(near)
