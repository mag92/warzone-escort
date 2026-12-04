class_name Arena
extends Node3D
## WARZONE: ESCORT arena (worldLOL). Root of res://world/Arena.tscn.
## Space: metres, +Y up, forward = -Z, bounds X +-35, Z +-72. Root transform must stay identity.
##
## Public API (valid after _ready()):
##   get_route() -> PackedVector3Array          6 escort waypoints at sole height (y=0)
##   get_door_positions() -> PackedVector3Array 4 raider doors in order A,B,C,D
##   get_cover_points() -> PackedVector3Array   reachable standing spots right behind low cover (y=0)
## Extras:
##   get_beacon_position() / beacon_trigger (Area3D, layer 6 = bit 32, mask allies) at node path "Beacon/Trigger"
##   get_spawn_position(who) "player"|"rookie", get_loader_position(), get_pickup_points(kind) "ammo"|"kit"
##   set_door_alert(index, 0..1) pulses a door lamp/glow (optional, purely visual)
##   get_world_body() StaticBody3D (layer 1) holding every static collider

@export var dressing: bool = true            ## false = collidable greybox only
@export var environment_enabled: bool = true ## WorldEnvironment + sun
@export_enum("still", "high") var quality: String = "high"

var beacon_trigger: Area3D
var world_body: StaticBody3D
var sun: DirectionalLight3D
var world_environment: WorldEnvironment

var _route := PackedVector3Array()
var _doors := PackedVector3Array()
var _cover := PackedVector3Array()
var _rects: Array = []            # {c: Vector2, h: Vector2, yaw: float, cover: bool, len_axis: int}
var _block_positions: Array[Vector2] = []
var _door_nodes: Array = []       # {lamp: MeshInstance3D, glow: MeshInstance3D, light: OmniLight3D}
var _alerts: Array[float] = [0.0, 0.0, 0.0, 0.0]
var _anim_lights: Array = []      # {light, base, seed, kind}
var stats := {}

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--quality="):
			quality = a.substr(10)
	_route = PackedVector3Array()
	for p in ArenaData.ROUTE:
		_route.append(ArenaData.v3(p))
	_doors = PackedVector3Array()
	for p in ArenaData.DOORS:
		_doors.append(ArenaData.v3(p))
	world_body = StaticBody3D.new()
	world_body.name = "WorldCollision"
	world_body.collision_layer = ArenaData.LAYER_WORLD
	world_body.collision_mask = 0
	add_child(world_body)
	if "anisotropic_filtering_level" in get_viewport():
		get_viewport().set("anisotropic_filtering_level", Viewport.ANISOTROPY_16X)
	_build_collision()
	_compute_cover()
	_build_beacon_trigger()
	if dressing:
		_build_visuals()
	set_process(dressing)

# ---------------------------------------------------------------- API
func get_route() -> PackedVector3Array:
	return _route

func get_door_positions() -> PackedVector3Array:
	return _doors

func get_cover_points() -> PackedVector3Array:
	return _cover

func get_beacon_position() -> Vector3:
	return ArenaData.v3(ArenaData.BEACON_POS)

func get_loader_position() -> Vector3:
	return ArenaData.v3(ArenaData.LOADER_POS)

func get_spawn_position(who: String = "player") -> Vector3:
	return ArenaData.v3(ArenaData.SPAWN_ROOKIE if who == "rookie" else ArenaData.SPAWN_PLAYER)

func get_pickup_points(kind: String = "ammo") -> PackedVector3Array:
	var out := PackedVector3Array()
	for p in (ArenaData.AMMO_CELLS if kind == "ammo" else ArenaData.KITS):
		out.append(ArenaData.v3(p))
	return out

func get_world_body() -> StaticBody3D:
	return world_body

func set_door_alert(index: int, value: float) -> void:
	if index >= 0 and index < _alerts.size():
		_alerts[index] = clampf(value, 0.0, 1.0)

# ---------------------------------------------------------------- collision (layer 1)
func add_box_collider(center: Vector3, size: Vector3, yaw: float = 0.0, cover: bool = false, name_hint: String = "col") -> void:
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = size
	cs.shape = bs
	cs.name = name_hint
	cs.transform = Transform3D(Basis(Vector3.UP, yaw), center)
	world_body.add_child(cs)
	_rects.append({"c": Vector2(center.x, center.z), "h": Vector2(size.x, size.z) * 0.5, "yaw": yaw, "cover": cover, "hy": size.y})

func add_cylinder_collider(center: Vector3, radius: float, height: float, name_hint: String = "cyl") -> void:
	var cs := CollisionShape3D.new()
	var sh := CylinderShape3D.new()
	sh.radius = radius
	sh.height = height
	cs.shape = sh
	cs.name = name_hint
	cs.position = center
	world_body.add_child(cs)
	_rects.append({"c": Vector2(center.x, center.z), "h": Vector2(radius, radius), "yaw": 0.0, "cover": false, "hy": height})

func _build_collision() -> void:
	var hx := ArenaData.HALF_X
	var hz := ArenaData.HALF_Z
	# ground slab (top at y=0)
	add_box_collider(Vector3(0, -1.0, 0), Vector3(hx * 2 + 8, 2.0, hz * 2 + 8), 0.0, false, "ground")
	_rects.pop_back()
	# perimeter walls (collider taller than the visible 5 m so nothing hops over)
	var t := ArenaData.WALL_T
	var wh := 12.0
	for w in [[Vector3(0, wh / 2, -hz - t / 2), Vector3(hx * 2 + t * 2, wh, t)], [Vector3(0, wh / 2, hz + t / 2), Vector3(hx * 2 + t * 2, wh, t)],
			[Vector3(-hx - t / 2, wh / 2, 0), Vector3(t, wh, hz * 2)], [Vector3(hx + t / 2, wh / 2, 0), Vector3(t, wh, hz * 2)]]:
		add_box_collider(w[0], w[1], 0.0, false, "wall")
		_rects.pop_back()
	# jersey blocks (cover), nudged off the escort corridor
	_block_positions.clear()
	for b in ArenaData.BLOCKS:
		var p := ArenaData.shifted_block(b)
		_block_positions.append(p)
		add_box_collider(Vector3(p.x, ArenaData.BLOCK_H / 2, p.y), Vector3(4.0, ArenaData.BLOCK_H, 2.0), 0.0, true, "block")
	for tr in ArenaData.TRAMS:
		add_box_collider(Vector3(tr.x, ArenaData.TRAM_H / 2, tr.y), Vector3(4.0, ArenaData.TRAM_H, 9.0), 0.0, true, "tram")
	# gate posts
	for px in [-4.2, 4.2]:
		add_box_collider(Vector3(ArenaData.GATE_POS.x + px, 2.4, ArenaData.GATE_POS.y), Vector3(0.9, 4.8, 0.9), 0.0, false, "gate_post")
	# convoy trucks
	for c in [[Vector2(-8, -66), 0.12], [Vector2(8.5, -66.5), -0.1]]:
		add_box_collider(Vector3(c[0].x, 1.5, c[0].y), Vector3(3.6, 3.0, 6.9), c[1], false, "convoy_truck")

func _build_beacon_trigger() -> void:
	var beacon := Node3D.new()
	beacon.name = "Beacon"
	beacon.position = ArenaData.v3(ArenaData.BEACON_POS)
	add_child(beacon)
	beacon_trigger = Area3D.new()
	beacon_trigger.name = "Trigger"
	beacon_trigger.collision_layer = ArenaData.LAYER_TRIGGER
	beacon_trigger.collision_mask = ArenaData.MASK_ALLIES
	beacon_trigger.monitoring = true
	beacon_trigger.monitorable = true
	var cs := CollisionShape3D.new()
	var sh := CylinderShape3D.new()
	sh.radius = 3.0
	sh.height = 3.0
	cs.shape = sh
	cs.position = Vector3(0, 1.5, 0)
	beacon_trigger.add_child(cs)
	beacon.add_child(beacon_trigger)
	beacon_trigger.add_to_group("beacon_trigger")

# ---------------------------------------------------------------- cover points
func _inside_any(p: Vector2, margin: float, skip: int = -1) -> bool:
	for i in _rects.size():
		if i == skip:
			continue
		var r: Dictionary = _rects[i]
		var d: Vector2 = p - r["c"]
		var y: float = r["yaw"]
		# local frame (rotation about Y by yaw maps local +x to (cos, -sin) in xz)
		var lx := d.x * cos(y) - d.y * sin(y)
		var lz := d.x * sin(y) + d.y * cos(y)
		var h: Vector2 = r["h"]
		if absf(lx) < h.x + margin and absf(lz) < h.y + margin:
			return true
	return false

func _compute_cover() -> void:
	var out := PackedVector3Array()
	var pts: Array[Vector2] = []
	var off := 1.15
	for i in _rects.size():
		var r: Dictionary = _rects[i]
		if not r["cover"]:
			continue
		var h: Vector2 = r["h"]
		var y: float = r["yaw"]
		var c: Vector2 = r["c"]
		var ax := Vector2(cos(y), -sin(y))
		var az := Vector2(sin(y), cos(y))
		var cand: Array[Vector2] = []
		var big: bool = h.x > 1.3 or h.y > 1.3
		for sgn in [-1.0, 1.0]:
			# faces perpendicular to local z (long sides of blocks/trams): spots along the face
			if big:
				for u in [-0.62, 0.0, 0.62]:
					cand.append(c + az * sgn * (h.y + off) + ax * u * h.x)
				cand.append(c + ax * sgn * (h.x + off))
			else:
				cand.append(c + az * sgn * (h.y + off))
		for p in cand:
			if absf(p.x) > ArenaData.HALF_X - 1.2 or absf(p.y) > ArenaData.HALF_Z - 1.2:
				continue
			if _inside_any(p, 0.6, i):
				continue
			if ArenaData.route_dist(p) < ArenaData.CORRIDOR_HALF + 0.2:
				continue
			var dup := false
			for q in pts:
				if q.distance_to(p) < 1.8:
					dup = true
					break
			if dup:
				continue
			pts.append(p)
			out.append(ArenaData.v3(p))
	_cover = out

# ---------------------------------------------------------------- visuals (phase 2)
func _build_visuals() -> void:
	ArenaBuilder.build(self)

func _process(delta: float) -> void:
	ArenaBuilder.update(self, delta)
