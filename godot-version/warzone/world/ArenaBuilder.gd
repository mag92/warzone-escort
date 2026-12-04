class_name ArenaBuilder
extends RefCounted
## Orchestrates all visual construction (ground, walls, route markers, structures, props, backdrop, fx, environment).

static func build(a: Arena) -> void:
	var vis := Node3D.new()
	vis.name = "Visuals"
	a.add_child(vis)
	if a.environment_enabled:
		ArenaEnv.build(a)
	var ground := _ground(a, vis)
	_outer_ground(vis)
	_walls(a, vis)
	_route_markers(a, vis)
	ArenaStructures.build(a, vis)
	var fx: Dictionary = ArenaDressing.build(a, vis)
	# scorch marks under fires (shader uniform)
	var burns: Array = fx.get("burns", [])
	var arr := PackedVector4Array()
	for i in 16:
		arr.append(Vector4(burns[i].x, burns[i].y, burns[i].z, burns[i].w) if i < burns.size() else Vector4())
	var gm: ShaderMaterial = ground.material_override
	gm.set_shader_parameter("burns", arr)
	gm.set_shader_parameter("burn_n", mini(burns.size(), 16))
	ArenaBackdrop.build(a, vis)
	a._compute_cover()

static func update(a: Arena, dt: float) -> void:
	ArenaFx.update(a, dt)

# ---------------------------------------------------------------- ground
static func _ground(a: Arena, vis: Node3D) -> MeshInstance3D:
	var pm := PlaneMesh.new()
	pm.size = Vector2(ArenaData.HALF_X * 2.0 + 6.0, ArenaData.HALF_Z * 2.0 + 6.0)
	pm.subdivide_width = 1
	pm.subdivide_depth = 1
	var m := ShaderMaterial.new()
	m.shader = load("res://world/shaders/ground.gdshader")
	m.set_shader_parameter("a_albedo", ArenaMats.tex("asphalt_02", "diff"))
	m.set_shader_parameter("a_normal", ArenaMats.tex("asphalt_02", "nor"))
	m.set_shader_parameter("a_orm", ArenaMats.tex("asphalt_02", "arm"))
	m.set_shader_parameter("b_albedo", ArenaMats.tex("damaged_concrete_floor", "diff"))
	m.set_shader_parameter("b_normal", ArenaMats.tex("damaged_concrete_floor", "nor"))
	m.set_shader_parameter("b_orm", ArenaMats.tex("damaged_concrete_floor", "arm"))
	m.set_shader_parameter("c_albedo", ArenaMats.tex("burned_ground_01", "diff"))
	m.set_shader_parameter("c_normal", ArenaMats.tex("burned_ground_01", "nor"))
	m.set_shader_parameter("c_orm", ArenaMats.tex("burned_ground_01", "arm"))
	var rp := PackedVector4Array()
	for i in 8:
		var p: Vector2 = ArenaData.ROUTE[mini(i, ArenaData.ROUTE.size() - 1)]
		rp.append(Vector4(p.x, p.y, 0, 0))
	m.set_shader_parameter("route_pts", rp)
	m.set_shader_parameter("route_n", ArenaData.ROUTE.size())
	var mi := MeshInstance3D.new()
	mi.name = "Ground"
	mi.mesh = pm
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	vis.add_child(mi)
	return mi

static func _outer_ground(vis: Node3D) -> void:
	var pm := PlaneMesh.new()
	pm.size = Vector2(900, 900)
	var mi := MeshInstance3D.new()
	mi.name = "OuterGround"
	mi.mesh = pm
	mi.material_override = ArenaMats.world("dirty_concrete", 4.0, Color(0.55, 0.52, 0.5), {"macro_amount": 0.6})
	mi.position = Vector3(0, -0.06, 0)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	vis.add_child(mi)

# ---------------------------------------------------------------- perimeter wall
static func _walls(a: Arena, vis: Node3D) -> void:
	var hx := ArenaData.HALF_X
	var hz := ArenaData.HALF_Z
	var t := ArenaData.WALL_T
	var h := ArenaData.WALL_H
	var wmat := ArenaMats.world("cracked_concrete_wall", 3.0, Color(0.85, 0.82, 0.78), {"base_dirt": 0.6})
	var cap := ArenaMats.world("dirty_concrete", 2.0, Color(0.62, 0.6, 0.58))
	var n := Node3D.new()
	n.name = "PerimeterWall"
	vis.add_child(n)
	var segs := [
		[Vector3(0, h / 2, -hz - t / 2), Vector3(hx * 2 + t * 2, h, t), true],
		[Vector3(0, h / 2, hz + t / 2), Vector3(hx * 2 + t * 2, h, t), true],
		[Vector3(-hx - t / 2, h / 2, 0), Vector3(t, h, hz * 2), false],
		[Vector3(hx + t / 2, h / 2, 0), Vector3(t, h, hz * 2), false],
	]
	for s in segs:
		Prim.box(n, s[0], s[1], wmat, Vector3.ZERO, false)
		var cp: Vector3 = s[0]
		var sz: Vector3 = s[1]
		Prim.box(n, Vector3(cp.x, h + 0.15, cp.z), Vector3(sz.x + 0.3, 0.3, sz.z + 0.3), cap, Vector3.ZERO, false)
	# pilasters on the inner face every 8 m (silhouette + rhythm)
	var pil := ArenaMats.world("dirty_concrete", 2.0, Color(0.7, 0.68, 0.65))
	var z := -hz + 4.0
	while z < hz:
		for sx in [-1.0, 1.0]:
			Prim.box(n, Vector3(sx * (hx - 0.3), h / 2 - 0.1, z), Vector3(0.6, h - 0.2, 1.3), pil, Vector3.ZERO, false)
		z += 8.0
	var x := -hx + 4.0
	while x < hx:
		for sz in [-1.0, 1.0]:
			Prim.box(n, Vector3(x, h / 2 - 0.1, sz * (hz - 0.3)), Vector3(1.3, h - 0.2, 0.6), pil, Vector3.ZERO, false)
		x += 8.0

# ---------------------------------------------------------------- route markers: cyan dashes + sleepers at bends
static func _route_markers(a: Arena, vis: Node3D) -> void:
	var total := ArenaData.route_length()
	var dash := BoxMesh.new()
	dash.size = Vector3(0.28, 0.02, 1.1)
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = Color(0.16, 0.75, 0.9, 0.42)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.no_depth_test = false
	mat.disable_receive_shadows = true
	var items: Array = []
	var s := 3.0
	while s < total:
		var p := ArenaData.route_point(s)
		var d := ArenaData.route_dir(s)
		items.append(Transform3D(Basis(Vector3.UP, atan2(d.x, d.y)), Vector3(p.x, 0.035, p.y)))
		s += 3.2
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = dash
	mm.instance_count = items.size()
	for i in items.size():
		mm.set_instance_transform(i, items[i])
	var mmi := MultiMeshInstance3D.new()
	mmi.name = "RouteDashes"
	mmi.multimesh = mm
	mmi.material_override = mat
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	vis.add_child(mmi)
	# sleepers at each waypoint (direction of travel into the waypoint)
	var sl := BoxMesh.new()
	sl.size = Vector3(1.8, 0.02, 0.14)
	var smat := StandardMaterial3D.new()
	smat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	smat.albedo_color = Color(0.2, 0.9, 1.0, 0.6)
	smat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	var sitems: Array = []
	var cum := 0.0
	for i in range(1, ArenaData.ROUTE.size()):
		cum += ArenaData.ROUTE[i].distance_to(ArenaData.ROUTE[i - 1])
		var din := ArenaData.route_dir(cum - 0.5)
		var w: Vector2 = ArenaData.ROUTE[i]
		for j in [-1.5, -0.5, 0.5, 1.5]:
			var p2: Vector2 = w + din * j * 0.8
			sitems.append(Transform3D(Basis(Vector3.UP, atan2(din.x, din.y)), Vector3(p2.x, 0.045, p2.y)))
	var mm2 := MultiMesh.new()
	mm2.transform_format = MultiMesh.TRANSFORM_3D
	mm2.mesh = sl
	mm2.instance_count = sitems.size()
	for i in sitems.size():
		mm2.set_instance_transform(i, sitems[i])
	var m2 := MultiMeshInstance3D.new()
	m2.name = "RouteSleepers"
	m2.multimesh = mm2
	m2.material_override = smat
	m2.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	vis.add_child(m2)
