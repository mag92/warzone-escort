class_name ArenaBackdrop
extends RefCounted
## Ring of modular facades (factory + apartment kits) outside the perimeter wall: two staggered depth rows on every side,
## ragged rooflines, dark volumes behind the modules, a few lit windows. Batched into MultiMeshes per 34 m chunk.

const KIT_A := "res://assets/models/props/modular_factory_facade.glb"
const KIT_B := "res://assets/models/props/modular_urban_apartments_facade.glb"
const SIDE_YAW := {"E": -PI / 2.0, "W": PI / 2.0, "N": PI, "S": 0.0}
const SIDE_TAN := {"E": Vector2(0, 1), "W": Vector2(0, -1), "N": Vector2(-1, 0), "S": Vector2(1, 0)}
const FACADE_TINTS := [Color(1.0, 0.9, 0.82), Color(0.6, 0.58, 0.58), Color(1.0, 0.95, 0.8), Color(0.8, 0.87, 1.0), Color(0.92, 0.78, 0.7)]
const FRAME_TINTS := [Color(0.45, 0.45, 0.47), Color(0.95, 0.9, 0.82), Color(1.0, 1.0, 0.95)]

var a: Arena
var batch := MMBatch.new()
var rs := RandomNumberGenerator.new()
var _filtered: Dictionary = {}     # mesh id -> ArrayMesh with tintable materials, glass swapped
var _tint_mats: Dictionary = {}    # src material id -> duplicate with vertex colour albedo
var glass_mat: StandardMaterial3D
var dark_mat: StandardMaterial3D
var band_mat: StandardMaterial3D
var lit_mat: StandardMaterial3D
var box_unit := BoxMesh.new()
var buildings := 0

static func build(arena: Arena, vis: Node3D) -> void:
	var b := ArenaBackdrop.new()
	b.run(arena, vis)

func _tint_mat(src: Material) -> Material:
	var id := src.get_instance_id()
	if _tint_mats.has(id):
		return _tint_mats[id]
	var m := src.duplicate() as BaseMaterial3D
	m.vertex_color_use_as_albedo = true
	m.roughness = clampf(m.roughness, 0.55, 1.0) if m.roughness > 0 else 0.8
	_tint_mats[id] = m
	return m

func _filter(mesh: Mesh) -> ArrayMesh:
	var id := mesh.get_instance_id()
	if _filtered.has(id):
		return _filtered[id]
	var am := ArrayMesh.new()
	for s in mesh.get_surface_count():
		var mat := mesh.surface_get_material(s)
		var out_mat: Material
		if mat is BaseMaterial3D and (mat as BaseMaterial3D).transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
			out_mat = glass_mat
		elif mat != null:
			out_mat = _tint_mat(mat)
		var arrays := mesh.surface_get_arrays(s)
		am.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		am.surface_set_material(am.get_surface_count() - 1, out_mat)
	_filtered[id] = am
	return am

func _tris(mesh: Mesh) -> int:
	var t := 0
	for s in mesh.get_surface_count():
		var arr := mesh.surface_get_arrays(s)
		t += (arr[Mesh.ARRAY_INDEX] as PackedInt32Array).size() / 3
	return t

## wall modules (3 m cells) with their matching frame piece
func _catalog(root: Node, want_frames: bool, max_tris: int) -> Array:
	var nodes := {}
	for ch in root.get_children():
		if ch is MeshInstance3D:
			nodes[String(ch.name)] = ch
	var re := RegEx.create_from_string("corner|angled|pier|end|door|garage")
	var out: Array = []
	for nm in nodes:
		if not nm.begins_with("wall_"):
			continue
		if re.search(nm) != null:
			continue
		var wn: MeshInstance3D = nodes[nm]
		var ab: AABB = wn.transform * wn.mesh.get_aabb()
		if ab.end.z < -0.5 or ab.end.z > 0.35:
			continue
		if ab.size.x < 2.8 or ab.size.x > 3.2:
			continue
		var suffix: String = nm.substr(5)
		var fr: MeshInstance3D = nodes.get(suffix, null)
		if want_frames and fr == null and suffix != "standard_standard_01":
			continue
		var t := _tris(wn.mesh) + (_tris(fr.mesh) if (want_frames and fr != null) else 0)
		if t > max_tris:
			continue
		out.append({"wall": wn, "frame": fr if want_frames else null, "ox": roundf(ab.position.x), "oy": roundf(ab.position.y), "tris": t})
	return out

func _blank(root: Node) -> Dictionary:
	for ch in root.get_children():
		if ch is MeshInstance3D and String(ch.name) == "wall_standard_standard_01":
			var ab: AABB = ch.transform * ch.mesh.get_aabb()
			return {"wall": ch, "frame": null, "ox": roundf(ab.position.x), "oy": roundf(ab.position.y), "tris": 0}
	return {}

func _sidepos(side: String, s: float, d: float) -> Vector2:
	match side:
		"E": return Vector2(ArenaData.HALF_X + d, s)
		"W": return Vector2(-(ArenaData.HALF_X + d), -s)
		"N": return Vector2(-s, ArenaData.HALF_Z + d)
	return Vector2(s, -(ArenaData.HALF_Z + d))

func run(arena: Arena, vis: Node3D) -> void:
	a = arena
	var root := Node3D.new()
	root.name = "Backdrop"
	vis.add_child(root)
	rs.seed = 90125
	glass_mat = StandardMaterial3D.new()
	glass_mat.albedo_color = Color(0.03, 0.04, 0.05)
	glass_mat.roughness = 0.06
	glass_mat.metallic = 0.0
	glass_mat.metallic_specular = 1.0
	dark_mat = ArenaMats.plain(Color(0.07, 0.06, 0.055), 1.0)
	band_mat = ArenaMats.plain(Color(1, 1, 1), 0.9, 0.0, {"vertex_color_use_as_albedo": true})
	lit_mat = ArenaMats.glow(Color(1.0, 0.72, 0.4), 2.2)
	var ps_a := load(KIT_A) as PackedScene
	var ps_b := load(KIT_B) as PackedScene
	if ps_a == null or ps_b == null:
		push_warning("ArenaBackdrop: facade kits missing")
		return
	var kit_a := ps_a.instantiate()
	var kit_b := ps_b.instantiate()
	var cat_a := _catalog(kit_a, true, 1500)
	var cat_b := _catalog(kit_b, false, 380)
	var cat_a2 := _catalog(kit_a, false, 380)
	var blank_a := _blank(kit_a)
	var blank_b := _blank(kit_b)
	a.stats["facade_catalog"] = [cat_a.size(), cat_b.size(), cat_a2.size()]

	for side in ["E", "W", "N", "S"]:
		var half := 88.0 if (side == "E" or side == "W") else 50.0
		for row in ["A", "B"]:
			var d := (5.0 + rs.randf() * 2.0) if row == "A" else (19.0 + rs.randf() * 3.0)
			var s := -half + ((4.0 + rs.randf() * 8.0) if row == "B" else rs.randf() * 3.0)
			while s < half:
				var cols := 3 + int(rs.randf() * (5 if row == "A" else 6))
				var wtot := cols * 3.0
				var in_breach: bool = side == "S" and row == "A" and s + wtot > -17.0 and s < 17.0
				if not in_breach and not (rs.randf() < 0.12):
					_add_building(side, row, s, cols, (4 + int(rs.randf() * 3)) if row == "A" else (6 + int(rs.randf() * 4)),
						d + (rs.randf() - 0.5) * 1.2, cat_a, cat_b, cat_a2, blank_a, blank_b)
				s += wtot + ((3.0 + rs.randf() * 9.0) if rs.randf() < 0.3 else 0.2)
	kit_a.free()
	kit_b.free()
	var n := batch.flush(root, "facade")
	a.stats["backdrop_tris"] = batch.tris
	a.stats["buildings"] = buildings
	a.stats["backdrop_mm"] = n

func _pick(arr: Array, k: float) -> Variant:
	return arr[mini(arr.size() - 1, int(k * arr.size()))]

func _add_building(side: String, row: String, s0: float, cols: int, storeys: int, d: float, cat_a: Array, cat_b: Array, cat_a2: Array, blank_a: Dictionary, blank_b: Dictionary) -> void:
	var use_apt := side == "N" and not cat_b.is_empty()
	var cat: Array = cat_b if use_apt else (cat_a if row == "A" else cat_a2)
	var blank: Dictionary = blank_b if use_apt else blank_a
	if cat.is_empty() and blank.is_empty():
		return
	var yaw: float = SIDE_YAW[side] + (rs.randf() - 0.5) * (0.03 if row == "A" else 0.1)
	var tn: Vector2 = SIDE_TAN[side]
	var base := _sidepos(side, s0, d)
	var sy := sin(yaw)
	var cy := cos(yaw)
	var chunk := "%s%s%d" % [side, row, int(floor((s0 + 100.0) / 34.0))]
	var seed_i := int((s0 + 300.0) * 37.0) + 100003 * ("ENSW".find(side) + 1) + (7 if row == "A" else 13)
	var rv := RandomNumberGenerator.new()
	rv.seed = seed_i
	var pat := rv.randi() % 4
	var wt: Color = FACADE_TINTS[rv.randi() % FACADE_TINTS.size()]
	var ft: Color = FRAME_TINTS[rv.randi() % FRAME_TINTS.size()]
	var mono: Dictionary = (cat[rv.randi() % cat.size()]) if not cat.is_empty() else blank
	var hs: Array[int] = []
	var h := storeys
	for k in cols:
		var choices := [-2, -1, 0, 0, 0, 0, 1]
		h = clampi(h + choices[rs.randi() % choices.size()], maxi(3, storeys - 3), storeys + 1)
		hs.append(h)
	if rs.randf() < 0.35:
		var k0 := rs.randi() % cols
		hs[k0] = maxi(3, hs[k0] - 2)
	var depth := 9.0 if row == "A" else 10.0
	var rot_b := Basis(Vector3.UP, yaw)
	# dark volume per column
	for k in cols:
		var hh := hs[k] * 3.0
		var lx := k * 3.0 + 1.5
		var lz := -depth / 2.0 - 0.25
		var pos := Vector3(base.x + tn.x * lx + sy * lz, hh / 2.0, base.y + tn.y * lx + cy * lz)
		batch.add(box_unit, Transform3D(rot_b * Basis.from_scale(Vector3(3.0, hh, depth)), pos), dark_mat, false, Color.WHITE, false, chunk)
	for k in cols:
		for si in range(2, hs[k]):
			var mod: Dictionary = {}
			if si == 2 and rs.randf() < 0.15 and not blank.is_empty():
				mod = blank
			elif not cat.is_empty():
				mod = cat[mini(cat.size() - 1, int(rs.randf() * cat.size()))]
			else:
				mod = blank
			if pat == 3 and not mono.is_empty():
				mod = blank if (si % 3 == 0 and not blank.is_empty()) else mono
			if mod.is_empty():
				continue
			var lxm := k * 3.0
			var lym := si * 3.0
			var origin := Vector3(base.x + tn.x * lxm, lym, base.y + tn.y * lxm)
			var cv := 0.9 + rv.randf() * 0.2
			var ct := Color(wt.r * cv, wt.g * cv, wt.b * cv, 1.0)
			var cf := Color(ft.r * (0.9 + rv.randf() * 0.2), ft.g, ft.b, 1.0)
			var wn: MeshInstance3D = mod["wall"]
			var xf := Transform3D(rot_b, origin) * Transform3D(Basis.IDENTITY, Vector3(-mod["ox"], -mod["oy"], 0.0)) * wn.transform
			batch.add(_filter(wn.mesh), xf, null, false, ct, true, chunk)
			var fn = mod["frame"]
			if fn != null:
				var xf2 := Transform3D(rot_b, origin) * Transform3D(Basis.IDENTITY, Vector3(-mod["ox"], -mod["oy"], 0.0)) * (fn as MeshInstance3D).transform
				batch.add(_filter((fn as MeshInstance3D).mesh), xf2, null, false, cf, true, chunk)
				if rs.randf() < 0.09:  # lit window
					var wp := Vector3(base.x + tn.x * (lxm + 1.5) - sy * 0.14, lym + 1.55, base.y + tn.y * (lxm + 1.5) - cy * 0.14)
					batch.add(box_unit, Transform3D(rot_b * Basis.from_scale(Vector3(1.0, 1.3, 0.03)), wp), lit_mat, false, Color.WHITE, false, chunk)
		# ragged top: rebar + slab fragments
		var top := hs[k] * 3.0
		var nb: int = maxi(hs[maxi(0, k - 1)], hs[mini(cols - 1, k + 1)])
		if nb > hs[k] or rs.randf() < 0.3:
			var lx2 := k * 3.0 + 1.5
			var wx := base.x + tn.x * lx2
			var wz := base.y + tn.y * lx2
			for i in 3:
				var rb := Transform3D(Basis.from_euler(Vector3((rs.randf() - 0.5) * 0.7, 0, (rs.randf() - 0.5) * 0.7)) * Basis.from_scale(Vector3(0.1, 1.0 + rs.randf(), 0.1)), Vector3(wx + (rs.randf() - 0.5) * 2.0, top + 0.6, wz + (rs.randf() - 0.5) * 2.0))
				batch.add(box_unit, rb, ArenaMats.plain(Color(0.25, 0.14, 0.09), 0.8), false, Color.WHITE, false, chunk)
			var sl := Transform3D(Basis.from_euler(Vector3(0, yaw + (rs.randf() - 0.5), (rs.randf() - 0.5) * 0.4)) * Basis.from_scale(Vector3(1.6, 0.3, 1.4)), Vector3(wx + (rs.randf() - 0.5), top + 0.1, wz - 0.4))
			batch.add(box_unit, sl, band_mat, false, Color(0.7, 0.68, 0.64), true, chunk)
	# cornice / parapet bands on the roofline of equal-height runs
	var k0 := 0
	var band_c := Color(0.62 * wt.r, 0.59 * wt.g, 0.55 * wt.b)
	while k0 < cols:
		var k1 := k0
		while k1 + 1 < cols and hs[k1 + 1] == hs[k0]:
			k1 += 1
		var run_w := (k1 - k0 + 1) * 3.0
		var lc := (k0 + k1 + 1) * 1.5
		var cp := Vector3(base.x + tn.x * lc + sy * 0.1, hs[k0] * 3.0 + (0.4 if pat == 3 else 0.14), base.y + tn.y * lc + cy * 0.1)
		batch.add(box_unit, Transform3D(rot_b * Basis.from_scale(Vector3(run_w + 0.04, 0.8 if pat == 3 else 0.28, 0.95 if pat == 3 else 0.7)), cp), band_mat, false, band_c, true, chunk)
		k0 = k1 + 1
	# floor bands / piers (near rows only)
	if pat == 1:
		var si := 3
		while si < storeys + 2:
			var kk := 0
			while kk < cols:
				if hs[kk] <= si:
					kk += 1
					continue
				var k2 := kk
				while k2 + 1 < cols and hs[k2 + 1] > si:
					k2 += 1
				var lc2 := (kk + k2 + 1) * 1.5
				var p2 := Vector3(base.x + tn.x * lc2 + sy * 0.06, si * 3.0 - 0.02, base.y + tn.y * lc2 + cy * 0.06)
				batch.add(box_unit, Transform3D(rot_b * Basis.from_scale(Vector3((k2 - kk + 1) * 3.0 + 0.03, 0.24, 0.5)), p2), band_mat, false, band_c, true, chunk)
				kk = k2 + 1
			si += 2
	elif pat == 2:
		var kp := 0
		while kp <= cols:
			var topp: float = minf(hs[mini(kp, cols - 1)], hs[maxi(0, kp - 1)]) * 3.0
			var hh2 := topp - 6.0
			if hh2 >= 2.0:
				var p3 := Vector3(base.x + tn.x * kp * 3.0 + sy * 0.1, 6.0 + hh2 / 2.0, base.y + tn.y * kp * 3.0 + cy * 0.1)
				batch.add(box_unit, Transform3D(rot_b * Basis.from_scale(Vector3(0.34, hh2, 0.62)), p3), band_mat, false, band_c, true, chunk)
			kp += 2
	buildings += 1
