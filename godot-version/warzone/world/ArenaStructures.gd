class_name ArenaStructures
extends RefCounted
## Hero structures built from primitives + GLB parts: jersey blocks, tram hulks, raider doors, gate, convoy trucks, beacon pylon.

static func _conc(tint: Color = Color(0.8, 0.78, 0.74), tile: float = 2.0) -> ShaderMaterial:
	return ArenaMats.world("dirty_concrete", tile, tint)

static func _rust(tint: Color = Color.WHITE, tile: float = 1.5) -> ShaderMaterial:
	return ArenaMats.world("rusty_metal_02", tile, tint, {"base_dirt": 0.2, "macro_amount": 0.5})

static func _iron(tint: Color = Color(0.4, 0.42, 0.42)) -> ShaderMaterial:
	return ArenaMats.world("corrugated_iron", 2.0, tint, {"base_dirt": 0.15})

static func build(a: Arena, vis: Node3D) -> void:
	var root := Node3D.new()
	root.name = "Structures"
	vis.add_child(root)
	_blocks(a, root)
	for i in ArenaData.TRAMS.size():
		_tram(root, ArenaData.TRAMS[i], i)
	for i in ArenaData.DOORS.size():
		_door(a, root, i)
	_gate(a, root)
	_convoy(a, root)
	_beacon(a, root)

# ---------------------------------------------------------------- jersey block (4 x 1.2 x 2)
static func _blocks(a: Arena, root: Node3D) -> void:
	var lib := PropLib.new()
	var rubble_mesh := Prim.pillow_mesh(0.5, 0.3, 0.4, 0.8, 8, 4)
	var rub_mat := ArenaMats.world("concrete_debris", 1.0, Color(0.85, 0.82, 0.78))
	var slab := _conc(Color(0.7, 0.67, 0.63))
	var rs := RandomNumberGenerator.new()
	rs.seed = 21
	for p in a._block_positions:
		var n := Node3D.new()
		n.name = "Block"
		n.position = Vector3(p.x, 0, p.y)
		root.add_child(n)
		for q in [[-1.0, 0.58, 0.02], [1.0, 0.58, -0.02], [-1.0, -0.58, PI - 0.02], [1.0, -0.58, PI + 0.025]]:
			lib.add("barrier_a", p.x + q[0], p.y + q[1], q[2], 1.3)
		Prim.box(n, Vector3(0, 0.34, 0), Vector3(3.9, 0.68, 0.8), slab)
		for i in 8:
			var m := Prim.sphere(n, Vector3((rs.randf() - 0.5) * 3.3, 0.72 + rs.randf() * 0.1, (rs.randf() - 0.5) * 0.55), 1.0, rub_mat, Vector3(0.3 + rs.randf() * 0.3, 0.2 + rs.randf() * 0.14, 0.3 + rs.randf() * 0.2))
			m.rotation = Vector3(rs.randf() * 3, rs.randf() * 3, rs.randf() * 3)
		# rebar spikes
		for i in 4:
			var rb := Prim.cyl(n, Vector3(1.4 + rs.randf() * 0.4, 0.95, (rs.randf() - 0.5) * 0.7), 0.018, 0.5 + rs.randf() * 0.2, ArenaMats.plain(Color(0.35, 0.2, 0.12), 0.8, 0.6), Vector3((rs.randf() - 0.5) * 0.7, 0, -0.2 - rs.randf() * 0.5), 6, false)
	lib.flush(root)

# ---------------------------------------------------------------- tram hull (4 x 3 x 9, long axis Z)
static func _tram(root: Node3D, pos: Vector2, idx: int) -> void:
	var n := Node3D.new()
	n.name = "Tram%d" % idx
	n.position = Vector3(pos.x, 0, pos.y)
	root.add_child(n)
	var body := _rust(Color(0.62, 0.3, 0.22), 2.0)
	var cream := ArenaMats.world("dirty_concrete", 2.0, Color(0.85, 0.78, 0.62))
	var roof := _iron(Color(0.5, 0.52, 0.5))
	var dark := ArenaMats.plain(Color(0.07, 0.07, 0.08), 0.9)
	var steel := ArenaMats.plain(Color(0.14, 0.15, 0.16), 0.5, 0.8)
	var wheel_m := ArenaMats.plain(Color(0.12, 0.12, 0.13), 0.6, 0.7)
	# undercarriage + bogies
	Prim.box(n, Vector3(0, 0.34, 0), Vector3(3.4, 0.28, 8.5), dark)
	for z in [-2.6, 2.6]:
		Prim.box(n, Vector3(0, 0.26, z), Vector3(3.6, 0.32, 1.9), steel)
		for x in [-1.6, 1.6]:
			for dz in [-0.55, 0.55]:
				Prim.cyl(n, Vector3(x, 0.3, z + dz), 0.3, 0.16, wheel_m, Vector3(0, 0, PI / 2), 14)
	# hull to y=1.48 + cream belts
	Prim.box(n, Vector3(0, 0.96, 0), Vector3(3.94, 1.04, 8.88), body)
	Prim.box(n, Vector3(0, 1.46, 0), Vector3(3.98, 0.14, 8.92), cream)
	Prim.box(n, Vector3(0, 0.5, 0), Vector3(3.98, 0.1, 8.92), cream)
	# sliding door panels + seams
	for sx in [-1.0, 1.0]:
		for z in [-2.2, 2.2]:
			Prim.box(n, Vector3(sx * 1.99, 0.96, z), Vector3(0.05, 0.9, 1.5), _rust(Color(0.5, 0.24, 0.18), 1.2))
		for z in [-3.3, -1.1, 1.1, 3.3]:
			Prim.box(n, Vector3(sx * 1.985, 0.96, z), Vector3(0.035, 0.92, 0.04), dark, Vector3.ZERO, false)
	# interior floor + bench seats
	Prim.box(n, Vector3(0, 1.48, 0), Vector3(3.5, 0.06, 8.2), ArenaMats.plain(Color(0.16, 0.15, 0.14), 0.9))
	for x in [-1.35, 1.35]:
		Prim.box(n, Vector3(x, 1.8, 0), Vector3(0.55, 0.32, 6.8), ArenaMats.plain(Color(0.23, 0.18, 0.15), 0.9))
	# corner pillars + window mullions
	for x in [-1.84, 1.84]:
		for z in [-4.2, 4.2]:
			Prim.box(n, Vector3(x, 2.0, z), Vector3(0.26, 1.04, 0.48), cream)
	for z in [-4.34, 4.34]:
		Prim.box(n, Vector3(0, 2.0, z), Vector3(3.4, 1.04, 0.22), cream)   # end walls with windshield frame
		Prim.box(n, Vector3(0, 2.0, z * 1.0), Vector3(2.4, 0.8, 0.26), ArenaMats.plain(Color(0.03, 0.04, 0.05), 0.2, 0.0, {"metallic_specular": 0.8}))
	for z in [-2.4, -0.8, 0.8, 2.4]:
		for x in [-1.86, 1.86]:
			Prim.box(n, Vector3(x, 2.0, z), Vector3(0.2, 1.04, 0.22), _rust(Color(0.55, 0.28, 0.22), 1.2))
	# roof shell + clerestory, ribs, AC units, broken pantograph
	Prim.box(n, Vector3(0, 2.62, 0), Vector3(3.92, 0.24, 8.84), roof)
	Prim.box(n, Vector3(0, 2.8, 0), Vector3(2.65, 0.16, 7.4), _rust(Color(0.55, 0.45, 0.4), 1.5))
	var z := -3.6
	while z <= 3.6:
		Prim.box(n, Vector3(0, 2.9, z), Vector3(2.7, 0.05, 0.1), steel, Vector3.ZERO, false)
		z += 1.2
	Prim.box(n, Vector3(-0.7, 2.93, 2.4), Vector3(1.1, 0.22, 1.5), _iron(Color(0.55, 0.57, 0.55)))
	Prim.box(n, Vector3(0.55, 2.92, -2.9), Vector3(1.0, 0.2, 1.3), _iron(Color(0.5, 0.52, 0.5)), Vector3(0, 0.12, 0))
	Prim.box(n, Vector3(0.1, 2.99, -0.2), Vector3(1.5, 0.05, 0.1), ArenaMats.plain(Color(0.42, 0.29, 0.2), 0.8, 0.5), Vector3(0.22, 0, -0.14), false)
	# hanging cables
	for c in [[-0.6, 2.1, -1.5, 0.25], [0.7, 2.05, 1.9, -0.3], [0.1, 2.2, 3.4, 0.1]]:
		Prim.cyl(n, Vector3(c[0], c[1], c[2]), 0.02, 0.9, dark, Vector3(0, 0, c[3]), 5, false)
	# headlight / destination board
	for zz in [-4.46, 4.46]:
		Prim.cyl(n, Vector3(0, 1.0, zz), 0.2, 0.1, ArenaMats.plain(Color(0.6, 0.55, 0.4), 0.4, 0.3), Vector3(PI / 2, 0, 0), 12, false)

# ---------------------------------------------------------------- raider doors (frame + black doorway + lamp)
static func _door(a: Arena, root: Node3D, idx: int) -> void:
	var p: Vector2 = ArenaData.DOORS[idx]
	var n := Node3D.new()
	n.name = "Door%s" % "ABCD"[idx]
	n.position = Vector3(p.x, 0, p.y)
	# the doorway faces the arena centre (door at -x faces +x)
	n.rotation.y = 0.0 if p.x < 0 else PI
	root.add_child(n)
	var steel := _iron(Color(0.34, 0.36, 0.36))
	var conc := _conc(Color(0.55, 0.52, 0.48))
	var paint := ArenaMats.plain(Color(0.85, 0.57, 0.14), 0.6)
	var black := ArenaMats.plain(Color(0.005, 0.005, 0.006), 1.0)
	# dark doorway slab + steel posts + lintel + threshold
	Prim.box(n, Vector3(0, 1.55, 0), Vector3(0.72, 3.1, 2.5), black)
	for z in [-1.48, 1.48]:
		Prim.box(n, Vector3(0, 1.75, z), Vector3(1.08, 3.5, 0.48), steel)
		for y in [0.5, 1.1, 1.7, 2.3, 2.9]:
			Prim.box(n, Vector3(0.56, y, z - 0.18), Vector3(0.04, 0.05, 0.05), ArenaMats.plain(Color(0.42, 0.43, 0.44), 0.4, 0.8), Vector3.ZERO, false)
	Prim.box(n, Vector3(0, 3.42, 0), Vector3(1.18, 0.56, 3.56), conc)
	for sx in [-1.0, 1.0]:
		Prim.box(n, Vector3(sx * 0.6, 3.18, 0), Vector3(0.05, 0.16, 2.9), paint, Vector3.ZERO, false)
	Prim.box(n, Vector3(0, 0.05, 0), Vector3(1.5, 0.1, 3.9), _conc(Color(0.45, 0.43, 0.41)))
	# wing walls giving the doorway context (decorative, no collision: raiders spawn at the door position)
	for z in [-3.6, 3.6]:
		Prim.box(n, Vector3(-0.1, 1.25, z * 1.0), Vector3(1.0, 2.5, 3.2), ArenaMats.world("cracked_concrete_wall", 3.0, Color(0.8, 0.77, 0.72)))
	# lamp
	var lamp_mat := ArenaMats.glow(Color(1.0, 0.62, 0.12), 0.6)
	lamp_mat = lamp_mat.duplicate()
	var lamp := Prim.cyl(n, Vector3(0.5, 3.88, 0), 0.24, 0.42, lamp_mat, Vector3.ZERO, 10, false)
	# amber glow sphere + floor pool (alert visuals)
	var gm := StandardMaterial3D.new()
	gm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	gm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	gm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	gm.albedo_color = Color(1.0, 0.55, 0.1, 0.0)
	gm.cull_mode = BaseMaterial3D.CULL_DISABLED
	var glow := Prim.sphere(n, Vector3(0.6, 3.2, 0), 1.6, gm, Vector3.ONE, false)
	glow.visible = false
	var light := OmniLight3D.new()
	light.position = Vector3(1.6, 3.2, 0)
	light.light_color = Color(1.0, 0.55, 0.15)
	light.light_energy = 0.0
	light.omni_range = 9.0
	light.shadow_enabled = false
	n.add_child(light)
	a._door_nodes.append({"lamp_mat": lamp_mat, "glow": glow, "light": light})

# ---------------------------------------------------------------- gate (posts solid)
static func _gate(a: Arena, root: Node3D) -> void:
	var g := ArenaData.GATE_POS
	var n := Node3D.new()
	n.name = "Gate"
	n.position = Vector3(g.x, 0, g.y)
	root.add_child(n)
	var steel := _iron(Color(0.36, 0.38, 0.38))
	var conc := _conc(Color(0.6, 0.57, 0.53))
	var paint := ArenaMats.plain(Color(0.85, 0.57, 0.14), 0.6)
	var dk := ArenaMats.plain(Color(0.08, 0.08, 0.09), 0.7)
	for x in [-4.2, 4.2]:
		Prim.box(n, Vector3(x, 0.45, 0), Vector3(1.45, 0.9, 1.5), conc)
		Prim.box(n, Vector3(x, 2.65, 0), Vector3(1.18, 4.3, 1.18), steel)
		Prim.box(n, Vector3(x, 1.05, 0), Vector3(1.26, 0.28, 1.26), paint)
		for i in range(-2, 3):
			Prim.box(n, Vector3(x + i * 0.22, 1.05, 0.64), Vector3(0.12, 0.3, 0.04), dk, Vector3.ZERO, false)
		Prim.box(n, Vector3(x, 4.9, 0), Vector3(1.4, 0.12, 1.4), dk)
	Prim.box(n, Vector3(0, 4.65, 0), Vector3(10.2, 0.82, 1.42), _iron(Color(0.3, 0.32, 0.32)))
	Prim.box(n, Vector3(0, 5.18, 0), Vector3(9.8, 0.24, 1.1), _rust(Color(0.6, 0.4, 0.3), 1.2))
	for sx in [-1.0, 1.0]:
		Prim.box(n, Vector3(sx * 3.25, 4.05, 0), Vector3(1.35, 0.28, 0.7), _iron(Color(0.28, 0.3, 0.3)), Vector3(0, 0, sx * -0.65))
	for x in [-1.8, 1.8]:
		Prim.box(n, Vector3(x, 4.55, 0.0), Vector3(0.9, 0.42, 1.55), dk)
		Prim.box(n, Vector3(x, 4.5, 0.0), Vector3(0.68, 0.22, 1.62), ArenaMats.glow(Color(1.0, 0.6, 0.12), 2.5), Vector3.ZERO, false)
		var l := OmniLight3D.new()
		l.position = Vector3(x, 3.6, 1.2)
		l.light_color = Color(1.0, 0.58, 0.2)
		l.light_energy = 1.6
		l.omni_range = 8.0
		n.add_child(l)
		a._anim_lights.append({"light": l, "base": 1.6, "seed": randf() * 10.0, "kind": "amber"})

# ---------------------------------------------------------------- convoy outpost
static func _convoy(a: Arena, root: Node3D) -> void:
	var lib := PropLib.new()
	var specs := [[Vector2(-8, -66), 0.12], [Vector2(8.5, -66.5), -0.1]]
	for i in specs.size():
		var pos: Vector2 = specs[i][0]
		var n := Node3D.new()
		n.name = "ConvoyTruck%d" % i
		n.position = Vector3(pos.x, 0, pos.y)
		n.rotation.y = specs[i][1]
		root.add_child(n)
		var olive := _iron(Color(0.5, 0.56, 0.5))
		var olive2 := _iron(Color(0.38, 0.43, 0.4))
		var dk := ArenaMats.plain(Color(0.06, 0.07, 0.08), 0.6, 0.5)
		var steel := ArenaMats.plain(Color(0.28, 0.3, 0.32), 0.45, 0.85)
		var cyan := ArenaMats.glow(Color(0.2, 0.9, 1.0), 4.0)
		var glass := ArenaMats.plain(Color(0.03, 0.05, 0.06), 0.1, 0.0, {"metallic_specular": 0.9})
		# chassis + bumpers
		Prim.box(n, Vector3(0, 0.68, 0), Vector3(3.1, 0.46, 6.6), _rust(Color(0.5, 0.48, 0.47), 2.0))
		Prim.box(n, Vector3(0, 0.58, 3.36), Vector3(3.35, 0.36, 0.26), steel)
		Prim.box(n, Vector3(0, 0.6, -3.36), Vector3(3.2, 0.3, 0.2), steel)
		# cargo box, roof, armour ribs
		Prim.box(n, Vector3(0, 1.86, -1.0), Vector3(3.38, 1.76, 4.5), olive)
		Prim.box(n, Vector3(0, 2.76, -1.0), Vector3(3.1, 0.16, 4.2), olive2)
		for sx in [-1.0, 1.0]:
			for z in [-2.7, -1.6, -0.5, 0.6]:
				Prim.box(n, Vector3(sx * 1.7, 1.86, z), Vector3(0.07, 1.5, 0.1), _rust(Color(0.45, 0.43, 0.4), 1.0), Vector3.ZERO, false)
			Prim.box(n, Vector3(sx * 1.72, 2.12, -1.0), Vector3(0.05, 0.14, 3.2), cyan, Vector3.ZERO, false)
			Prim.box(n, Vector3(sx * 1.74, 1.75, -0.9), Vector3(0.06, 0.9, 1.2), dk, Vector3.ZERO, false)
		# rear doors, roof hatch, comms
		Prim.box(n, Vector3(0, 1.8, -3.27), Vector3(2.8, 1.4, 0.06), dk, Vector3.ZERO, false)
		Prim.box(n, Vector3(0.7, 2.9, -2.0), Vector3(0.9, 0.12, 0.9), dk)
		Prim.box(n, Vector3(-0.7, 2.9, -0.4), Vector3(1.1, 0.28, 1.4), _iron(Color(0.35, 0.4, 0.33)))
		Prim.cyl(n, Vector3(-1.2, 3.15, -0.1), 0.02, 0.5, dk, Vector3.ZERO, 5, false)
		# cab, sloped hood, windshield
		Prim.box(n, Vector3(0, 1.64, 2.05), Vector3(3.22, 1.5, 1.85), olive)
		Prim.box(n, Vector3(0, 1.2, 3.0), Vector3(3.08, 0.74, 0.95), olive2, Vector3(0.2, 0, 0))
		Prim.box(n, Vector3(0, 2.0, 2.98), Vector3(2.5, 0.5, 0.1), glass, Vector3(-0.3, 0, 0), false)
		Prim.box(n, Vector3(0, 2.34, 2.95), Vector3(2.8, 0.1, 0.3), dk, Vector3(-0.3, 0, 0), false)
		for sx in [-1.0, 1.0]:
			Prim.box(n, Vector3(sx * 1.62, 1.95, 2.2), Vector3(0.06, 0.55, 0.95), glass, Vector3.ZERO, false)
			Prim.box(n, Vector3(sx * 1.85, 1.75, 3.05), Vector3(0.12, 0.4, 0.2), dk, Vector3.ZERO, false)
			Prim.box(n, Vector3(sx * 1.2, 1.12, 3.52), Vector3(0.4, 0.12, 0.04), cyan, Vector3.ZERO, false)
		Prim.box(n, Vector3(0, 1.1, 3.52), Vector3(1.4, 0.4, 0.04), dk, Vector3.ZERO, false)
		# cyan roof lightbar
		Prim.box(n, Vector3(0, 2.55, 2.15), Vector3(2.2, 0.12, 0.46), dk, Vector3.ZERO, false)
		Prim.box(n, Vector3(0, 2.64, 2.15), Vector3(2.1, 0.12, 0.38), cyan, Vector3.ZERO, false)
		# fender arches + hubs + real tyres from the old_tyre prop
		var yaw: float = specs[i][1]
		var c := cos(yaw)
		var s := sin(yaw)
		for z in [-2.25, -0.25, 2.05]:
			for sx in [-1.0, 1.0]:
				Prim.box(n, Vector3(sx * 1.58, 1.13, z), Vector3(0.36, 0.12, 1.25), _rust(Color(0.4, 0.4, 0.4), 1.0), Vector3.ZERO, false)
				Prim.cyl(n, Vector3(sx * 1.66, 0.6, z), 0.29, 0.07, steel, Vector3(0, 0, PI / 2), 12, false)
				# wheel placement in world space (lib places in arena coords)
				var lx: float = sx * 1.5
				var wx: float = pos.x + lx * c + z * s
				var wz: float = pos.y - lx * s + z * c
				lib.add("wheel", wx, wz, yaw + (0.0 if sx > 0 else PI), 1.0, 0.6)
		# cyan lights
		for lp in [[Vector3(0, 2.9, 2.15), 3.0, 12.0], [Vector3(0, 1.0, 4.4), 1.5, 8.0]]:
			var l := OmniLight3D.new()
			l.position = lp[0]
			l.light_color = Color(0.25, 0.9, 1.0)
			l.light_energy = lp[1]
			l.omni_range = lp[2]
			n.add_child(l)
	lib.flush(root)

# ---------------------------------------------------------------- beacon pylon at (0,-65) + trigger marker
static func _beacon(a: Arena, root: Node3D) -> void:
	var beacon: Node3D = a.get_node("Beacon")
	var conc := _conc(Color(0.5, 0.48, 0.46))
	var iron := _iron(Color(0.4, 0.42, 0.42))
	var steel := ArenaMats.plain(Color(0.17, 0.18, 0.2), 0.45, 0.8)
	var amber := ArenaMats.plain(Color(0.85, 0.57, 0.13), 0.6)
	var cyan_core := ArenaMats.glow(Color(0.25, 0.92, 1.0), 6.0)
	Prim.cyl(beacon, Vector3(0, 0.25, 0), 1.75 * 0.5, 0.5, conc)
	Prim.cyl(beacon, Vector3(0, 0.68, 0), 1.1 * 0.5, 0.42, iron)
	for q in [[-0.85, 0, 0, 0.35], [0.85, 0, 0, -0.35], [0, -0.85, -0.35, 0], [0, 0.85, 0.35, 0]]:
		Prim.box(beacon, Vector3(q[0], 0.28, q[1]), Vector3(0.75 if q[0] != 0 else 0.32, 0.22, 0.75 if q[1] != 0 else 0.32), amber, Vector3(q[2], 0, q[3]))
	for y in [1.9, 3.3, 4.6]:
		Prim.cyl(beacon, Vector3(0, y, 0), (0.82 - (y - 1.9) * 0.06) * 0.5, 0.18, steel)
	Prim.cyl(beacon, Vector3(0, 2.95, 0), 0.24, 4.3, cyan_core, Vector3.ZERO, 6, false)
	var oct := Prim.sphere(beacon, Vector3(0, 5.45, 0), 0.5, cyan_core, Vector3(0.85, 1.1, 0.85), false)
	(oct.mesh as SphereMesh).radial_segments = 4
	(oct.mesh as SphereMesh).rings = 2
	# ground halo ring (pulsed by ArenaFx)
	var ring := MeshInstance3D.new()
	ring.name = "Halo"
	var tm := TorusMesh.new()
	tm.inner_radius = 1.7
	tm.outer_radius = 2.0
	tm.rings = 40
	tm.ring_segments = 3
	ring.mesh = tm
	ring.scale = Vector3(1, 0.04, 1)
	var hm := StandardMaterial3D.new()
	hm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	hm.albedo_color = Color(0.2, 0.9, 1.0, 0.8)
	hm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	hm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	ring.material_override = hm
	ring.position = Vector3(0, 0.06, 0)
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	beacon.add_child(ring)
	# faint vertical light beam to read from afar
	var beam := Prim.cyl(beacon, Vector3(0, 20, 0), 0.9, 40.0, null, Vector3.ZERO, 12, false)
	var bm := StandardMaterial3D.new()
	bm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	bm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	bm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	bm.albedo_color = Color(0.15, 0.6, 0.75, 0.10)
	bm.cull_mode = BaseMaterial3D.CULL_DISABLED
	bm.disable_fog = false
	beam.material_override = bm
	(beam.mesh as CylinderMesh).top_radius = 0.35
	var l := OmniLight3D.new()
	l.position = Vector3(0, 3.5, 0)
	l.light_color = Color(0.3, 0.9, 1.0)
	l.light_energy = 3.5
	l.omni_range = 16.0
	beacon.add_child(l)
	a._anim_lights.append({"light": l, "base": 3.5, "seed": 1.7, "kind": "beacon"})
	a.set_meta("halo", ring)
