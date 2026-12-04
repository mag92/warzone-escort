class_name ArenaDressing
extends RefCounted
## Set dressing: clusters of GLB props (batched into MultiMeshes), sandbag nests, rubble, burning barrels/cars, lamp posts,
## floodlit convoy breach, fences, poles, ground decals. Placement rules follow the browser version (props_world.js).

var a: Arena
var root: Node3D
var lib := PropLib.new()
var rng := RandomNumberGenerator.new()
var taken: Array = []        # [x, z, r]
var fires: Array = []        # {pos, scale}
var burns: Array = []        # Vector4(x, z, radius, strength)
var skipped: Array = []
var decals: Array = []       # {x, z, hx, hz, yaw, kind, col, a}
var cluster_count := 0

var sandbag_mesh: ArrayMesh
var rock_a: ArrayMesh
var rock_b: ArrayMesh
var rebar_mesh: CylinderMesh
var brick_mesh: BoxMesh
var mat_rubble: ShaderMaterial
var mat_conc: ShaderMaterial
var mat_brick: ShaderMaterial
var mat_rebar: StandardMaterial3D
var mat_sand: Array = []

static func build(arena: Arena, vis: Node3D) -> Dictionary:
	var d := ArenaDressing.new()
	return d.run(arena, vis)

func run(arena: Arena, vis: Node3D) -> Dictionary:
	a = arena
	root = Node3D.new()
	root.name = "Dressing"
	vis.add_child(root)
	rng.seed = 424242
	sandbag_mesh = Prim.pillow_mesh(0.3, 0.11, 0.2, 0.55, 10, 6)
	rock_a = Prim.pillow_mesh(0.5, 0.5, 0.5, 0.9, 7, 4)
	rock_b = Prim.pillow_mesh(0.5, 0.5, 0.5, 0.55, 6, 4)
	rebar_mesh = CylinderMesh.new()
	rebar_mesh.top_radius = 0.03
	rebar_mesh.bottom_radius = 0.03
	rebar_mesh.height = 1.0
	rebar_mesh.radial_segments = 5
	rebar_mesh.rings = 1
	brick_mesh = BoxMesh.new()
	brick_mesh.size = Vector3(0.23, 0.12, 0.11)
	mat_rubble = ArenaMats.world("concrete_debris", 1.3, Color(0.95, 0.92, 0.88), {"base_dirt": 0.3})
	mat_conc = ArenaMats.world("dirty_concrete", 1.5, Color(0.85, 0.82, 0.78), {"base_dirt": 0.3})
	mat_brick = ArenaMats.world("broken_brick_wall", 0.8, Color(0.9, 0.8, 0.75))
	mat_rebar = ArenaMats.plain(Color(0.4, 0.22, 0.12), 0.8, 0.6)
	for c in [Color(0.92, 0.86, 0.72), Color(0.84, 0.8, 0.68), Color(0.76, 0.72, 0.6), Color(0.88, 0.82, 0.7), Color(0.7, 0.69, 0.58)]:
		mat_sand.append(ArenaMats.sandbag(c))

	_cluster_spawn()
	_cluster_mid()
	_cluster_breach()
	_cluster_w1()
	_cluster_w2()
	_cluster_w3()
	_cluster_w4()
	_cluster_w5()
	_cluster_scatter()
	_cluster_poles()
	_extra_route_dressing()
	_build_decals()
	lib.flush(root)
	for f in fires:
		ArenaFx.fire(a, root, f["pos"], f["scale"], f["smoke"])
	a.stats["dressing_tris"] = lib.batch.tris
	a.stats["clusters"] = cluster_count
	a.stats["skipped"] = skipped.size()
	return {"burns": burns, "skipped": skipped}

# ================================================================ placement helpers
func _ok(x: float, z: float, r: float, nm: String) -> bool:
	var good := true
	var why := ""
	var p := Vector2(x, z)
	if absf(x) > 34.0 - r * 0.5 or absf(z) > 70.5 - r * 0.5:
		good = false; why = "edge"
	elif ArenaData.route_dist(p) < 3.2 + r:
		good = false; why = "route"
	elif p.distance_to(ArenaData.SPAWN_PLAYER) < 3.5 + minf(r, 1.2):
		good = false; why = "start"
	elif p.distance_to(ArenaData.SPAWN_ROOKIE) < 3.0 + minf(r, 1.2):
		good = false; why = "start"
	elif p.distance_to(ArenaData.BEACON_POS + Vector2(0, -1.5)) < 3.5 + r:
		good = false; why = "beacon"
	elif p.distance_to(ArenaData.LOADER_POS) < 5.0 + r:
		good = false; why = "loader"
	if good:
		for d in ArenaData.DOORS:
			if p.distance_to(d) < 5.0 + r * 0.5:
				good = false; why = "door"; break
	if good:
		for q in ArenaData.AMMO_CELLS + ArenaData.KITS:
			if p.distance_to(q) < 2.5 + r * 0.5:
				good = false; why = "pickup"; break
	if good:
		for b in a._block_positions:
			var dx := maxf(maxf(b.x - 2.0 - x, 0.0), x - (b.x + 2.0))
			var dz := maxf(maxf(b.y - 1.0 - z, 0.0), z - (b.y + 1.0))
			if Vector2(dx, dz).length() < 2.5 + r * 0.6:
				good = false; why = "block"; break
	if good:
		for t in ArenaData.TRAMS:
			var dx2 := maxf(maxf(t.x - 2.0 - x, 0.0), x - (t.x + 2.0))
			var dz2 := maxf(maxf(t.y - 4.5 - z, 0.0), z - (t.y + 4.5))
			if Vector2(dx2, dz2).length() < 2.5 + r * 0.6:
				good = false; why = "tram"; break
	if good and p.distance_to(ArenaData.GATE_POS) < 7.0 + r:
		good = false; why = "gate"
	if good and absf(z + 66.0) < 6.0 + r and absf(x) < 14.0 + r and nm.find("breach") < 0:
		good = false; why = "convoy"
	if not good:
		skipped.append("%s@%d,%d:%s" % [nm, int(x), int(z), why])
	return good

func _free(x: float, z: float, r: float) -> bool:
	for t in taken:
		if Vector2(x - t[0], z - t[1]).length() < r + t[2]:
			return false
	return true

func _W(ox: float, oz: float, rot: float, lx: float, lz: float) -> Vector2:
	var c := cos(rot)
	var s := sin(rot)
	return Vector2(ox + lx * c + lz * s, oz - lx * s + lz * c)

func _rr(lo: float, hi: float) -> float:
	return rng.randf_range(lo, hi)

func _M(nm: String, x: float, z: float, ry: float = 0.0, s: float = 1.0, y: float = 0.0, tilt: Vector3 = Vector3.ZERO) -> void:
	lib.add(nm, x, z, ry, s, y, tilt)

func _take(x: float, z: float, r: float) -> void:
	taken.append([x, z, r])

func _xf(pos: Vector3, yaw: float, euler: Vector3 = Vector3.ZERO, scale: Vector3 = Vector3.ONE) -> Transform3D:
	return Transform3D(Basis.from_euler(Vector3(euler.x, yaw + euler.y, euler.z)) * Basis.from_scale(scale), pos)

func _cluster_done() -> void:
	cluster_count += 1

# ---- custom meshes through the same batcher
func _sandbags(ox: float, oz: float, rot: float, rows: int, per_row: int, seed_v: int) -> void:
	var rs := RandomNumberGenerator.new()
	rs.seed = seed_v
	for row in rows:
		var cnt := per_row if row % 2 == 0 else per_row - 1
		for i in cnt:
			var lx := (i - (cnt - 1) * 0.5) * 0.62 + (rs.randf() - 0.5) * 0.04
			var ly := 0.12 + row * 0.2
			var lz := (row % 2) * 0.03 + (rs.randf() - 0.5) * 0.05
			var w := _W(ox, oz, rot, lx, lz)
			var yaw := rot + (rs.randf() - 0.5) * 0.18
			var m: Material = mat_sand[rs.randi() % mat_sand.size()]
			lib.batch.add(sandbag_mesh, _xf(Vector3(w.x, ly, w.y), yaw, Vector3(0, 0, (rs.randf() - 0.5) * 0.08)), m, true)

func _rubble_pile(x: float, z: float, r: float, count: int) -> void:
	var rs := RandomNumberGenerator.new()
	rs.seed = rng.randi()
	var big := 1.0
	var yaw0 := rs.randf() * TAU
	for i in count:
		var ang := rs.randf() * TAU
		var d := sqrt(rs.randf()) * r * 0.85
		var k := (0.35 + rs.randf() * 0.65) * big * (1.0 - d / (r * 0.85 * 1.6))
		var pos := Vector3(x + cos(ang) * d, k * 0.28, z + sin(ang) * d)
		var mesh: Mesh = rock_a if rs.randf() > 0.45 else rock_b
		var mat: Material = mat_rubble if rs.randf() > 0.5 else mat_conc
		var sc := Vector3(k * 2.2, k * (1.0 + rs.randf() * 0.6), k * 2.0)
		lib.batch.add(mesh, _xf(pos, yaw0 + rs.randf() * 3.0, Vector3(rs.randf() * 3.0, 0, rs.randf() * 3.0), sc), mat, k > 0.3)
	for i in 3:
		var ang2 := rs.randf() * TAU
		var d2 := rs.randf() * r * 0.85 * 0.6
		var len := 0.5 + rs.randf() * 0.5
		lib.batch.add(rebar_mesh, _xf(Vector3(x + cos(ang2) * d2, 0.4, z + sin(ang2) * d2), 0.0, Vector3((rs.randf() - 0.5), 0, (rs.randf() - 0.5)), Vector3(1, len, 1)), mat_rebar, false)
	for i in 3:
		var ang3 := rs.randf() * TAU
		var d3 := r * 0.85 * (0.5 + rs.randf() * 0.5)
		lib.batch.add(brick_mesh, _xf(Vector3(x + cos(ang3) * d3, 0.06, z + sin(ang3) * d3), rs.randf() * 3.0), mat_brick, false)

# ================================================================ colliders
func _col_box(x: float, z: float, yaw: float, w: float, h: float, d: float, cover: bool, nm: String) -> void:
	a.add_box_collider(Vector3(x, h * 0.5, z), Vector3(w, h, d), yaw, cover, nm)

# ================================================================ builders (return true when placed)
func barrier_line(x: float, z: float, rot: float, n: int, nm: String, spacing: float = 1.75) -> bool:
	if not _ok(x, z, n * 0.9 + 0.8, nm):
		return false
	for i in n:
		var w := _W(x, z, rot, 0, (i - (n - 1) * 0.5) * spacing)
		var kind := "barrier_a" if rng.randf() < 0.55 else "barrier_b"
		var broken := rng.randf() < 0.2
		var yaw := rot + PI / 2.0 + _rr(-0.12, 0.12)
		var s := _rr(1.0, 1.12)
		_M(kind, w.x, w.y, yaw, s, 0.06 if broken else 0.0, Vector3(0, 0, _rr(-0.18, 0.18)) if broken else Vector3.ZERO)
		var h := 1.0 if kind == "barrier_a" else 1.15
		_col_box(w.x, w.y, yaw, 1.55 * s, h * s * 0.9, 0.5, true, "barrier")
		decals.append({"x": w.x, "z": w.y, "hx": 1.3, "hz": 0.9, "yaw": yaw, "kind": "scuff", "col": Color(0.5, 0.5, 0.5), "a": 0.6})
	_take(x, z, n * 0.9)
	return true

func chicane(x: float, z: float, rot: float, nm: String) -> bool:
	if not _ok(x, z, 4.2, nm):
		return false
	for q in [[-1.6, -1.8, 0.0], [1.6, 1.8, 0.0], [-1.6, 0.4, 0.2], [1.6, -0.4, -0.2]]:
		var w := _W(x, z, rot, q[0], q[1])
		var yaw: float = rot + PI / 2.0 + q[2] + _rr(-0.08, 0.08)
		_M("barrier_a" if rng.randf() < 0.6 else "barrier_b", w.x, w.y, yaw, 1.08)
		_col_box(w.x, w.y, yaw, 1.6, 0.9, 0.5, true, "chicane")
	_take(x, z, 3.5)
	return true

func nest(x: float, z: float, rot: float, nm: String) -> bool:
	if not _ok(x, z, 2.7, nm):
		return false
	_sandbags(x, z, rot, 3, 6, rng.randi_range(1, 999))
	for sg in [-1.0, 1.0]:
		var w := _W(x, z, rot, sg * 2.0, -0.85)
		_sandbags(w.x, w.y, rot + sg * -0.55, 2, 3, rng.randi_range(1, 999))
	var c := _W(x, z, rot, 0.5, -0.95)
	_M("crate_wood", c.x, c.y, rot + 0.3, 0.8)
	var c2 := _W(x, z, rot, 1.3, -1.1)
	_M("cement_bag", c2.x, c2.y, rot + 0.5, 1.0)
	_M("cement_bag", c2.x + 0.1, c2.y + 0.05, rot + 1.1, 1.0, 0.17)
	if rng.randf() < 0.5:
		var c3 := _W(x, z, rot, -1.4, -0.7)
		_M("jerry_green", c3.x, c3.y, rot + 1.0, 1.0)
	# wall collider (front wall 3.4 x 0.7 high 0.7) -> real cover
	_col_box(x, z, rot, 3.5, 0.7, 0.6, true, "sandbag_wall")
	for sg in [-1.0, 1.0]:
		var w2 := _W(x, z, rot, sg * 2.0, -0.85)
		_col_box(w2.x, w2.y, rot + sg * -0.55, 1.7, 0.5, 0.5, true, "sandbag_wing")
	decals.append({"x": x, "z": z, "hx": 3.0, "hz": 2.4, "yaw": rot, "kind": "grit", "col": Color(0.75, 0.7, 0.62), "a": 0.8})
	_take(x, z, 2.6)
	return true

func crate_stack(x: float, z: float, rot: float, nm: String) -> bool:
	if not _ok(x, z, 1.5, nm):
		return false
	_M("crate_wood", x, z, rot + 0.1, 1.15)
	var p := _W(x, z, rot, 0.95, 0.15)
	_M("crate_old", p.x, p.y, rot + 0.3, 1.3)
	var p2 := _W(x, z, rot, 0.05, 0.0)
	_M("crate_old", p2.x, p2.y, rot + 0.15, 1.3, 0.55)
	_col_box(x, z, rot + 0.1, 2.6, 1.0, 0.9, false, "crates")
	_take(x, z, 1.4)
	return true

func radio_post(x: float, z: float, rot: float) -> bool:
	if not _ok(x, z, 1.5, "radio"):
		return false
	_M("crate_wood", x, z, rot, 1.25)
	_M("crate_wood", x + 0.05, z, rot + 0.2, 1.0, 0.57)
	_M("radio", x - 0.1, z, rot + 0.3, 1.5, 1.2)
	# antenna
	var w := _W(x, z, rot, 0.35, -0.1)
	var ant := CylinderMesh.new()
	ant.top_radius = 0.012
	ant.bottom_radius = 0.02
	ant.height = 3.4
	ant.radial_segments = 5
	lib.batch.add(ant, Transform3D(Basis.IDENTITY, Vector3(w.x, 2.4, w.y)), ArenaMats.plain(Color(0.5, 0.53, 0.56), 0.5, 0.8), false)
	var led := BoxMesh.new()
	led.size = Vector3(0.14, 0.05, 0.02)
	var wl := _W(x, z, rot, -0.2, 0.32)
	lib.batch.add(led, _xf(Vector3(wl.x, 1.32, wl.y), rot), ArenaMats.glow(Color(0.2, 0.9, 1.0), 3.0), false)
	_col_box(x, z, rot, 1.4, 1.2, 1.0, false, "radio_post")
	_take(x, z, 1.4)
	return true

func tyres(x: float, z: float, n: int, nm: String) -> bool:
	if not _ok(x, z, 1.2, nm):
		return false
	for k in n:
		var ang := k * 2.2 + _rr(0, 1)
		var h := 1 + rng.randi_range(0, 1)
		for i in h:
			var ox := cos(ang) * 0.7 if k > 0 else 0.0
			var oz := sin(ang) * 0.7 if k > 0 else 0.0
			_M("tyre_flat", x + ox + _rr(-0.05, 0.05), z + oz + _rr(-0.05, 0.05), _rr(0, TAU), 1.4, i * 0.225)
	if rng.randf() < 0.5:
		_M("rim_flat", x + 1.0, z - 0.6, _rr(0, 6), 1.4)
	a.add_cylinder_collider(Vector3(x, 0.3, z), 0.8, 0.6, "tyres")
	decals.append({"x": x, "z": z, "hx": 2.1, "hz": 2.1, "yaw": _rr(0, TAU), "kind": "soot", "col": Color(0.5, 0.5, 0.5), "a": 0.55})
	_take(x, z, 1.3)
	return true

func barrels(x: float, z: float, rot: float, burn: bool, nm: String) -> bool:
	if not _ok(x, z, 1.6, nm):
		return false
	var spots := [[0.0, 0.0], [0.75, 0.3], [-0.25, 0.95], [-0.8, -0.2]]
	var nb := 2 if burn else 3 + (1 if rng.randf() < 0.5 else 0)
	for i in nb:
		var w := _W(x, z, rot, spots[i][0], spots[i][1])
		if burn and i == 0:
			_M("barrel_stove", w.x, w.y, _rr(0, 6), 1.0)
			fires.append({"pos": Vector3(w.x, 0.92, w.y), "scale": 1.0, "smoke": true})
			burns.append(Vector4(w.x, w.y, 2.6, 1.0))
		elif rng.randf() < 0.15:
			_M("barrel_red" if rng.randf() < 0.5 else "barrel_blue", w.x, w.y, _rr(0, 6), 1.0, 0.29, Vector3(0, 0, PI / 2))
		else:
			_M("barrel_red" if rng.randf() < 0.5 else "barrel_blue", w.x, w.y, _rr(0, 6), 1.0)
		a.add_cylinder_collider(Vector3(w.x, 0.45, w.y), 0.32, 0.9, "barrel")
	_take(x, z, 1.7)
	return true

func lamp(x: float, z: float, rot: float, nm: String, flood: bool) -> bool:
	if not _ok(x, z, 0.8, nm):
		return false
	_M("lamp", x, z, rot - PI / 2.0, 1.0)
	var head := Vector3(x, 4.55 * 1.0, z)
	var bulb := SphereMesh.new()
	bulb.radius = 0.13
	bulb.height = 0.26
	bulb.radial_segments = 8
	bulb.rings = 4
	var col := Color(0.75, 0.86, 1.0) if flood else Color(1.0, 0.72, 0.4)
	lib.batch.add(bulb, Transform3D(Basis.IDENTITY, head), ArenaMats.glow(col, 7.0), false)
	var l := OmniLight3D.new()
	l.position = head + Vector3(0, -0.3, 0)
	l.light_color = col
	l.light_energy = 2.4 if not flood else 3.0
	l.omni_range = 11.0
	l.omni_attenuation = 1.3
	l.shadow_enabled = false
	l.light_volumetric_fog_energy = 1.0
	root.add_child(l)
	a._anim_lights.append({"light": l, "base": l.light_energy, "seed": _rr(0, 10), "kind": "amber"})
	a.add_cylinder_collider(Vector3(x, 2.5, z), 0.2, 5.0, "lamp")
	_take(x, z, 0.8)
	return true

func car_wreck(x: float, z: float, rot: float, burn: bool, nm: String) -> bool:
	if not _ok(x, z, 2.7, nm):
		return false
	_M("car", x, z, rot, 1.0, 0.0, Vector3(0, 0, _rr(-0.03, 0.03)))
	_col_box(x, z, rot, 1.8, 1.4, 4.4, true, "car")
	if burn:
		var f1 := _W(x, z, rot, 0, 0.4)
		var f2 := _W(x, z, rot, 0, -1.1)
		fires.append({"pos": Vector3(f1.x, 1.35, f1.y), "scale": 1.9, "smoke": true})
		fires.append({"pos": Vector3(f2.x, 1.2, f2.y), "scale": 1.3, "smoke": false})
		burns.append(Vector4(x, z, 4.2, 1.0))
	decals.append({"x": x, "z": z, "hx": 1.9, "hz": 3.2, "yaw": rot, "kind": "soot", "col": Color(0.5, 0.5, 0.5), "a": 0.55})
	_take(x, z, 3.0)
	return true

func gen_set(x: float, z: float, rot: float, nm: String) -> bool:
	if not _ok(x, z, 1.8, nm):
		return false
	_M("generator", x, z, rot, 1.5)
	var j := _W(x, z, rot, 1.2, 0.3)
	_M("jerry_red", j.x, j.y, rot + 0.5, 1.2)
	_M("jerry_green", j.x + 0.4, j.y + 0.1, rot + 1.2, 1.2)
	var c := _W(x, z, rot, -1.2, -0.2)
	_M("crate_old", c.x, c.y, rot, 1.3)
	# cables on the ground
	var cable := CylinderMesh.new()
	cable.top_radius = 0.025
	cable.bottom_radius = 0.025
	cable.height = 1.8
	cable.radial_segments = 5
	var cw := _W(x, z, rot, 0.9, 0.9)
	lib.batch.add(cable, _xf(Vector3(cw.x, 0.04, cw.y), rot + 0.5, Vector3(0, 0, PI / 2)), ArenaMats.plain(Color(0.07, 0.07, 0.08), 0.5), false)
	_col_box(x, z, rot, 1.3, 0.9, 0.9, false, "generator")
	_take(x, z, 2.0)
	return true

func trash_cluster(x: float, z: float, nm: String) -> bool:
	if not _ok(x, z, 1.8, nm):
		return false
	_M("trash_can" if rng.randf() < 0.5 else "trash_can_r", x, z, _rr(0, 6), 1.0)
	for i in 3:
		_M("trashbag", x + _rr(-1.1, 1.1), z + _rr(-1.1, 1.1), _rr(0, 6), _rr(0.9, 1.2))
	if rng.randf() < 0.5:
		_M("hand_truck", x + 1.2, z + 0.9, _rr(0, 6), 1.0, 0.0, Vector3(-1.3 + _rr(-0.1, 0.1), 0, 0))
	_take(x, z, 1.8)
	return true

func cement_pile(x: float, z: float, nm: String) -> bool:
	if not _ok(x, z, 1.2, nm):
		return false
	var n := 4 + rng.randi_range(0, 2)
	for i in n:
		_M("cement_bag", x + (i % 3) * 0.5 - 0.5 + _rr(-0.06, 0.06), z + (i / 3) * 0.7 + _rr(-0.06, 0.06), _rr(-0.3, 0.3) + (1.5 if rng.randf() < 0.3 else 0.0), 1.0)
	_take(x, z, 1.4)
	return true

func rubble(x: float, z: float, r: float, count: int, nm: String) -> bool:
	if not _ok(x, z, r, nm):
		return false
	_rubble_pile(x, z, r, count)
	if rng.randf() < 0.4:
		_M("cement_bag", x + _rr(-r, r) * 0.5, z + _rr(-r, r) * 0.5, _rr(0, 6), 1.0)
	decals.append({"x": x, "z": z, "hx": r * 1.4, "hz": r * 1.4, "yaw": _rr(0, TAU), "kind": "grit", "col": Color(0.7, 0.67, 0.62), "a": 0.8})
	_take(x, z, r * 0.8)
	return true

func fence(x: float, z: float, rot: float, panels: int, nm: String) -> bool:
	if not _ok(x, z, panels + 0.6, nm):
		return false
	for i in panels:
		var w := _W(x, z, rot, 0, (i - (panels - 1) * 0.5) * 2.0)
		var tilt := Vector3(_rr(0.15, 0.4), 0, 0) if rng.randf() < 0.12 else Vector3.ZERO
		_M("fence2", w.x, w.y, rot + PI / 2.0 + _rr(-0.03, 0.03), 1.0, 0.0, tilt)
		var p := _W(x, z, rot, 0, (i - (panels - 1) * 0.5) * 2.0 - 1.0)
		_M("fence_post", p.x, p.y, rot, 1.0)
	var pe := _W(x, z, rot, 0, (panels - 1) * 0.5 * 2.0 + 1.0)
	_M("fence_post", pe.x, pe.y, rot, 1.0)
	_col_box(x, z, rot + PI / 2.0, 0.12, 2.3, panels * 2.0, false, "fence")
	_take(x, z, panels)
	return true

func flood_tower(x: float, z: float, tx: float, tz: float, nm: String) -> bool:
	if not _ok(x, z, 1.4, nm):
		return false
	var yaw := atan2(tx - x, tz - z)
	_M("floodlight", x, z, yaw, 1.15)
	# concrete base pad
	var pad := BoxMesh.new()
	pad.size = Vector3(1.5, 0.2, 1.5)
	lib.batch.add(pad, _xf(Vector3(x, 0.1, z), yaw), mat_conc, false)
	# spotlight aimed at the target
	var sp := SpotLight3D.new()
	sp.position = Vector3(x, 3.1, z)
	sp.light_color = Color(0.78, 0.88, 1.0)
	sp.light_energy = 7.0 if a.quality == "high" else 5.0
	sp.spot_range = 34.0
	sp.spot_angle = 30.0
	sp.spot_angle_attenuation = 0.8
	sp.spot_attenuation = 1.2
	sp.shadow_enabled = false
	sp.light_volumetric_fog_energy = 2.0
	root.add_child(sp)
	sp.look_at_from_position(Vector3(x, 3.1, z), Vector3(tx, 0.5, tz), Vector3.UP)
	a.add_cylinder_collider(Vector3(x, 1.5, z), 0.7, 3.0, "floodlight")
	_take(x, z, 1.3)
	return true

func pillar(x: float, z: float, hgt: float, lean: float, nm: String) -> bool:
	if not _ok(x, z, 1.4, nm):
		return false
	var box := BoxMesh.new()
	box.size = Vector3(1.6, hgt, 1.6)
	var conc := ArenaMats.world("cracked_concrete_wall", 2.5, Color(0.8, 0.77, 0.73))
	var root_p := Node3D.new()
	root_p.position = Vector3(x, 0, z)
	root.add_child(root_p)
	Prim.box(root_p, Vector3(0, hgt / 2, 0), Vector3(1.6, hgt, 1.6), conc, Vector3(0, 0, lean))
	Prim.box(root_p, Vector3(rng.randf_range(-0.3, 0.3), hgt + 0.3, 0), Vector3(1.3, 0.9, 1.2), conc, Vector3(0, rng.randf(), lean * 2.0))
	Prim.box(root_p, Vector3(0, 0.35, 0), Vector3(2.2, 0.7, 2.2), mat_conc)
	for i in 5:
		Prim.cyl(root_p, Vector3(rng.randf_range(-0.6, 0.6), hgt + 1.0, rng.randf_range(-0.6, 0.6)), 0.035, rng.randf_range(1.0, 2.2), mat_rebar, Vector3(rng.randf_range(-0.5, 0.5), 0, rng.randf_range(-0.5, 0.5)), 5, false)
	_col_box(x, z, 0.0, 1.8, hgt, 1.8, false, "pillar")
	_rubble_pile(x, z, 2.4, 8)
	_take(x, z, 2.0)
	return true

func try8(f: Callable) -> bool:
	for o in [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3], [3, -3], [-3, 3], [5, 0], [-5, 0], [0, 5], [0, -5]]:
		if f.call(o[0], o[1]):
			return true
	return false

# ================================================================ clusters (beats)
func _cluster_spawn() -> void:
	nest(-11.5, 63.5, -1.2, "spawn-nest-L"); nest(9.0, 62.0, 1.25, "spawn-nest-R"); nest(-1.0, 52.0, 0.4, "spawn-nest-front")
	lamp(-9.5, 59.5, PI, "spawn-lamp-L", false); lamp(6.5, 58.5, 0.0, "spawn-lamp-R", false)
	radio_post(-8.4, 67.6, 0.6)
	crate_stack(-9.5, 69.0, 0.2, "spawn-crates"); crate_stack(10.5, 68.6, -0.3, "spawn-crates2")
	barrier_line(-13.5, 69.4, PI / 2.0, 3, "spawn-barrier-L"); barrier_line(14.5, 69.4, PI / 2.0, 3, "spawn-barrier-R")
	barrier_line(7.2, 55.0, 0.4 + PI / 2.0, 2, "spawn-barrier")
	tyres(12.5, 64.5, 3, "spawn-tyres"); tyres(-14.5, 59.0, 2, "spawn-tyres2")
	barrels(-15.0, 66.0, 0.4, false, "spawn-barrels"); barrels(14.0, 58.0, 0.2, true, "spawn-fire-barrel")
	gen_set(-18.5, 62.0, 0.8, "spawn-gen"); trash_cluster(17.0, 66.0, "spawn-trash")
	fence(-22.0, 70.0, 0.0, 4, "spawn-fence-L"); fence(21.0, 70.0, 0.0, 4, "spawn-fence-R")
	_take(-4, 63, 16)
	_cluster_done()

func _cluster_mid() -> void:
	var mid := Vector2(8, 10)
	if not car_wreck(mid.x, mid.y, 0.95, true, "wreck-car"):
		for o in [[2, 0], [0, 3], [3, 3], [-2, 3], [4, -2], [5, 4]]:
			if car_wreck(mid.x + o[0], mid.y + o[1], 0.95, true, "wreck-car-alt"):
				mid += Vector2(o[0], o[1])
				break
	car_wreck(mid.x + 8, mid.y + 6.5, 2.4, true, "wreck-car2")
	chicane(mid.x - 4.5, mid.y - 7, 0.95 + 1.4, "wreck-chicane")
	barrels(mid.x + 7.5, mid.y - 1.5, 0.3, true, "wreck-barrels")
	try8(func(dx, dz): return tyres(mid.x - 5.5 + dx, mid.y + 5.5 + dz, 3, "wreck-tyres"))
	nest(mid.x + 2.5, mid.y - 8.5, PI + 0.4, "wreck-nest")
	try8(func(dx, dz): return rubble(mid.x + 4 + dx, mid.y + 8.5 + dz, 2.2, 9, "wreck-rubble"))
	rubble(mid.x - 8.5, mid.y - 2.5, 1.8, 7, "wreck-rubble2"); rubble(mid.x + 10.5, mid.y + 1, 1.6, 6, "wreck-rubble3")
	lamp(mid.x + 12, mid.y + 9, -1.9, "wreck-lamp", false)
	_take(mid.x, mid.y, 13)
	_cluster_done()

func _cluster_breach() -> void:
	pillar(-13.5, -69.5, 8.6, 0.03, "breach-pillar-L"); pillar(13.5, -69.5, 7.0, -0.04, "breach-pillar-R")
	flood_tower(-16.5, -64.5, -5.5, -63.5, "breach-flood-L"); flood_tower(16.5, -64.5, 5.5, -63.5, "breach-flood-R")
	flood_tower(-11.5, -58.5, -4.0, -64.5, "breach-flood-L2"); flood_tower(11.5, -58.5, 4.0, -64.5, "breach-flood-R2")
	barrier_line(-20.0, -68.2, PI / 2.0, 3, "breach-barrier-L"); barrier_line(20.0, -68.2, PI / 2.0, 3, "breach-barrier-R")
	nest(-19.0, -61.0, 0.3 + PI, "breach-nest-L"); nest(19.5, -60.5, -0.3 + PI, "breach-nest-R")
	rubble(-13.5, -66.2, 2.4, 10, "breach-rubble-L"); rubble(13.5, -66.2, 2.4, 10, "breach-rubble-R")
	rubble(-5.2, -70.8, 1.8, 7, "breach-rubble-C"); rubble(5.5, -70.8, 1.8, 7, "breach-rubble-C2")
	crate_stack(-14.5, -61.5, 0.6, "breach-crates"); crate_stack(15.5, -62.5, -0.4, "breach-crates2")
	tyres(15.0, -60.0, 3, "breach-tyres"); barrels(-23.0, -64.0, 0.5, true, "breach-barrels"); barrels(23.5, -66.0, -0.5, false, "breach-barrels2")
	_take(0, -66, 24)
	_cluster_done()

func _cluster_w1() -> void:
	nest(-26.5, 51.5, -1.0, "w1-nest"); barrier_line(-25.0, 46.0, 0.2, 2, "w1-barrier"); barrels(-27.0, 35.0, 0.4, true, "w1-barrels")
	crate_stack(-23.5, 48.2, 0.5, "w1-crates"); rubble(-22.0, 56.0, 2.2, 8, "w1-rubble"); lamp(-24.5, 43.0, 0.0, "w1-lamp", false)
	trash_cluster(-28.0, 57.0, "w1-trash"); fence(-33.4, 28.0, PI / 2.0, 4, "w1-fence")
	_cluster_done()

func _cluster_w2() -> void:
	chicane(25.5, 33.0, 0.1, "w2-chicane"); barrels(27.0, 28.5, 0.2, false, "w2-barrels"); rubble(24.5, 55.0, 2.3, 8, "w2-rubble"); car_wreck(25.5, 61.5, 0.3, false, "w2-car")
	nest(10.5, 40.0, PI - 0.3, "w2-nest"); lamp(5.0, 41.0, 2.0, "w2-lamp", false); tyres(22.0, 30.5, 2, "w2-tyres"); crate_stack(-3.5, 30.0, 0.5, "w2-crates")
	cement_pile(29.0, 40.0, "w2-cement"); fence(33.4, 48.0, PI / 2.0, 4, "w2-fence")
	_cluster_done()

func _cluster_w3() -> void:
	barrier_line(-20.0, 13.0, 1.2, 3, "w3-barrier"); nest(-8.0, 20.0, PI, "w3-nest"); car_wreck(-5.5, -10.5, 1.5, false, "w3-car")
	barrels(-27.0, -17.0, 0.5, false, "w3-barrels"); crate_stack(-1.0, 5.5, 0.3, "w3-crates"); lamp(-12.0, 15.0, 1.2, "w3-lamp", false)
	gen_set(-28.0, 14.0, 0.2, "w3-gen"); rubble(-26.0, -10.0, 2.0, 7, "w3-rubble")
	_cluster_done()

func _cluster_w4() -> void:
	lamp(24.5, -22.0, -1.6, "w4-lamp-A", true); lamp(8.0, -17.5, 1.6, "w4-lamp-B", true)
	nest(26.0, -14.0, -1.57 + 0.2, "w4-nest"); barrier_line(26.0, -22.0, PI, 3, "w4-barrier"); barrels(27.0, -17.0, 0.3, false, "w4-barrels")
	tyres(22.0, -27.0, 3, "w4-tyres"); crate_stack(23.5, -24.5, 0.2, "w4-crates"); rubble(8.0, -3.0, 2.0, 7, "w4-rubble"); gen_set(30.0, -8.0, 1.2, "w4-gen")
	fence(19.0, -33.0, 0.0, 4, "w4-fence")
	_cluster_done()

func _cluster_w5() -> void:
	lamp(-18.0, -33.5, -0.8, "w5-lamp", true); nest(-19.0, -28.0, PI - 0.2, "w5-nest"); barrier_line(8.5, -41.0, PI + 0.2, 3, "w5-barrier")
	barrels(11.5, -33.0, 0.4, true, "w5-fire"); rubble(-17.5, -55.0, 2.2, 8, "w5-rubble"); car_wreck(14.0, -50.0, 2.0, false, "w5-car")
	tyres(-6.0, -22.0, 2, "w5-tyres"); trash_cluster(-26.0, -40.0, "w5-trash"); cement_pile(-25.0, -55.0, "w5-cement")
	_cluster_done()

func _cluster_scatter() -> void:
	var placed := 0
	var guard := 0
	var kinds := ["rubble", "rubble", "rubble", "trash", "tyres", "cement", "barrels", "barrier"]
	while placed < 24 and guard < 500:
		guard += 1
		var x := _rr(-32, 32)
		var z := _rr(-68, 68)
		if not _free(x, z, 2.2):
			continue
		var k: String = kinds[rng.randi() % kinds.size()]
		var done := false
		match k:
			"rubble": done = rubble(x, z, _rr(1.0, 1.8), 6, "scatter-rubble")
			"trash": done = trash_cluster(x, z, "scatter-trash")
			"tyres": done = tyres(x, z, 2, "scatter-tyres")
			"cement": done = cement_pile(x, z, "scatter-cement")
			"barrels": done = barrels(x, z, _rr(0, 6), false, "scatter-barrels")
			_: done = barrier_line(x, z, _rr(0, 6), 1, "scatter-barrier")
		if done:
			placed += 1
			_take(x, z, 2.0)
	_cluster_done()

func _cluster_poles() -> void:
	# utility poles + sagging wires just outside the east/west perimeter walls
	var rs := RandomNumberGenerator.new()
	rs.seed = 77
	var wire := BoxMesh.new()
	wire.size = Vector3(1.0, 0.03, 0.03)
	var wmat := ArenaMats.plain(Color(0.05, 0.05, 0.06), 0.6)
	for sx in [-1.0, 1.0]:
		var prev := Vector2.ZERO
		var has_prev := false
		for z0 in [-60.0, -30.0, 0.0, 30.0, 60.0]:
			var x: float = sx * 38.8
			var z: float = z0 + (rs.randf() - 0.5) * 8.0
			_M("pole", x, z, PI / 2.0 if sx > 0.0 else -PI / 2.0, 1.0, 0.0, Vector3(0, 0, (rs.randf() - 0.5) * 0.08))
			if has_prev:
				for oy_off in [[5.45, 0.3], [4.55, -0.3]]:
					var ax: float = prev.x + oy_off[1]
					var bx: float = x + oy_off[1]
					var segs := 6
					var last := Vector3(ax, oy_off[0], prev.y)
					for i in range(1, segs + 1):
						var t := float(i) / segs
						var p := Vector3(lerpf(ax, bx, t), oy_off[0] - 0.7 * 4.0 * t * (1.0 - t), lerpf(prev.y, z, t))
						var dir := p - last
						var ln := dir.length()
						var bz := dir.normalized()
						var bx_ := Vector3.UP.cross(bz).normalized()
						var by := bz.cross(bx_)
						# BoxMesh long axis is X: map X -> segment direction (scaled by length)
						lib.batch.add(wire, Transform3D(Basis(bz * ln, by, bx_), (p + last) * 0.5), wmat, false)
						last = p
			prev = Vector2(x, z)
			has_prev = true
	_cluster_done()

# extra dressing the browser had in other modules: hazard stripes by blocks, oil stains by trams, floodlit repair bay (W4)
func _extra_route_dressing() -> void:
	for b in a._block_positions:
		decals.append({"x": b.x, "z": b.y + 1.9, "hx": 2.6, "hz": 1.0, "yaw": 0.0, "kind": "scuff", "col": Color(0.5, 0.5, 0.5), "a": 0.7})
		decals.append({"x": b.x, "z": b.y - 1.9, "hx": 2.6, "hz": 1.0, "yaw": 0.0, "kind": "scuff", "col": Color(0.5, 0.5, 0.5), "a": 0.7})
		decals.append({"x": b.x + 3.3, "z": b.y, "hx": 1.6, "hz": 1.6, "yaw": rng.randf() * TAU, "kind": "grit", "col": Color(0.74, 0.7, 0.64), "a": 0.8})
		decals.append({"x": b.x - 3.3, "z": b.y, "hx": 1.6, "hz": 1.6, "yaw": rng.randf() * TAU, "kind": "grit", "col": Color(0.74, 0.7, 0.64), "a": 0.8})
		decals.append({"x": b.x + _rr(-0.5, 0.5), "z": b.y + 2.7, "hx": 1.3, "hz": 0.6, "yaw": 0.0, "kind": "hazard", "col": Color(1, 1, 1), "a": 0.75})
	for t in ArenaData.TRAMS:
		decals.append({"x": t.x, "z": t.y, "hx": 2.6, "hz": 5.2, "yaw": 0.0, "kind": "soot", "col": Color(0.5, 0.5, 0.5), "a": 0.55})
		for sg in [-1.0, 1.0]:
			decals.append({"x": t.x, "z": t.y + sg * 5.4, "hx": 2.8, "hz": 2.2, "yaw": rng.randf() * TAU, "kind": "grit", "col": Color(0.72, 0.68, 0.62), "a": 0.85})
	# doors: dust + scuffs at the doorway
	for d in ArenaData.DOORS:
		var sgn := 1.0 if d.x < 0 else -1.0
		decals.append({"x": d.x + sgn * 3.0, "z": d.y, "hx": 3.0, "hz": 2.4, "yaw": 0.0, "kind": "grit", "col": Color(0.7, 0.66, 0.6), "a": 0.9})
		decals.append({"x": d.x + sgn * 5.5, "z": d.y, "hx": 2.6, "hz": 0.9, "yaw": PI / 2.0, "kind": "scuff", "col": Color(0.5, 0.5, 0.5), "a": 0.75})

# ================================================================ decals
func _build_decals() -> void:
	var dn := Node3D.new()
	dn.name = "Decals"
	root.add_child(dn)
	var count := 0
	for d in decals:
		var p := Vector2(d["x"], d["z"])
		var hx: float = d["hx"]
		var hz: float = d["hz"]
		if absf(p.x) > 34.5 or absf(p.y) > 71.0:
			continue
		if ArenaData.route_dist(p) < 1.5 + minf(hx, hz) * 0.5:
			continue
		var dec := Decal.new()
		dec.size = Vector3(hx * 2.0, 1.0, hz * 2.0)
		dec.position = Vector3(p.x, 0.3, p.y)
		dec.rotation.y = d["yaw"]
		dec.texture_albedo = ArenaTex.decal(d["kind"])
		var col: Color = d["col"]
		col.a = d["a"]
		dec.modulate = col
		dec.albedo_mix = 1.0
		dec.upper_fade = 0.5
		dec.lower_fade = 0.5
		dec.distance_fade_enabled = true
		dec.distance_fade_begin = 55.0
		dec.distance_fade_length = 20.0
		dec.cull_mask = 1
		dn.add_child(dec)
		count += 1
	a.stats["decals"] = count
