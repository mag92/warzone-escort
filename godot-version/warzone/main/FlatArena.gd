class_name FlatArena
extends Node3D
## Fallback arena used only when res://world/Arena.tscn is missing: flat ground, walls, a few cover blocks, simple sky + sun.

const ROUTE: Array[Vector3] = [Vector3(-4, 0, 65), Vector3(-9, 0, 43), Vector3(5, 0, 23), Vector3(-6, 0, 1), Vector3(8, 0, -32), Vector3(0, 0, -65)]
const DOORS: Array[Vector3] = [Vector3(-30, 0, 40), Vector3(30, 0, 20), Vector3(-30, 0, -4), Vector3(30, 0, -31)]
const BLOCKS: Array[Vector3] = [Vector3(-10, 0, 48), Vector3(9, 0, 33), Vector3(-9, 0, 9), Vector3(10, 0, -12), Vector3(-14, 0, -38), Vector3(18, 0, -4)]

var _cover := PackedVector3Array()


func _ready() -> void:
	name = "FlatArena"
	var body := StaticBody3D.new()
	body.collision_layer = 1
	body.collision_mask = 0
	add_child(body)
	_add_box(body, Vector3(80, 1, 160), Vector3(0, -0.5, 0), Color(0.36, 0.33, 0.3))
	for w in [Vector3(0, 2.5, -73), Vector3(0, 2.5, 73)]:
		_add_box(body, Vector3(74, 5, 2), w, Color(0.25, 0.25, 0.27))
	for w in [Vector3(-36, 2.5, 0), Vector3(36, 2.5, 0)]:
		_add_box(body, Vector3(2, 5, 150), w, Color(0.25, 0.25, 0.27))
	for b in BLOCKS:
		_add_box(body, Vector3(4, 1.2, 2), b + Vector3(0, 0.6, 0), Color(0.5, 0.42, 0.3))
		_cover.append(b + Vector3(0, 0, 1.9))
		_cover.append(b + Vector3(0, 0, -1.9))
	for d in DOORS:
		var m := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.4, 3.0, 4.0)
		m.mesh = bm
		m.position = d + Vector3(0, 1.5, 0)
		var mat := StandardMaterial3D.new()
		mat.albedo_color = Color(0.9, 0.2, 0.1)
		mat.emission_enabled = true
		mat.emission = Color(0.9, 0.2, 0.1)
		m.material_override = mat
		add_child(m)
	# route dashes
	var dash_mat := StandardMaterial3D.new()
	dash_mat.albedo_color = Color(0.2, 0.9, 1.0)
	dash_mat.emission_enabled = true
	dash_mat.emission = Color(0.2, 0.9, 1.0)
	var r := Route.new(PackedVector3Array(ROUTE))
	var s: float = 0.0
	while s < r.total:
		var dm := MeshInstance3D.new()
		var dbm := BoxMesh.new()
		dbm.size = Vector3(0.25, 0.02, 1.0)
		dm.mesh = dbm
		dm.material_override = dash_mat
		dm.position = r.point_at(s) + Vector3(0, 0.02, 0)
		var dir: Vector3 = r.dir_at(s)
		dm.rotation.y = atan2(-dir.x, -dir.z)
		add_child(dm)
		s += 3.0
	# environment
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-24, -40, 0)
	sun.light_color = Color(1.0, 0.7, 0.45)
	sun.shadow_enabled = true
	add_child(sun)
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	sky.sky_material = ProceduralSkyMaterial.new()
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)


func _add_box(parent: Node, size: Vector3, pos: Vector3, col: Color) -> void:
	var cs := CollisionShape3D.new()
	var bs := BoxShape3D.new()
	bs.size = size
	cs.shape = bs
	cs.position = pos
	parent.add_child(cs)
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.position = pos
	var mat := StandardMaterial3D.new()
	mat.albedo_color = col
	mi.material_override = mat
	add_child(mi)


func get_route() -> PackedVector3Array:
	return PackedVector3Array(ROUTE)


func get_door_positions() -> PackedVector3Array:
	return PackedVector3Array(DOORS)


func get_cover_points() -> PackedVector3Array:
	return _cover
