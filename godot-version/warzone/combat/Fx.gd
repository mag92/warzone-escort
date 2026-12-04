class_name Fx
extends Node3D
## Pooled combat effects: tracers, muzzle flash, impact particles, explosions. Registered as Game.fx.

const TRACER_POOL := 12
const FLASH_POOL := 4
const IMPACT_POOL := 10

var hold_flash: bool = false   # QA: keep the newest flash alive (stills)
var _tracers: Array[Dictionary] = []
var _flashes: Array[Dictionary] = []
var _sparks: Array[GPUParticles3D] = []
var _dust: Array[GPUParticles3D] = []
var _boom: Array[GPUParticles3D] = []
var _next_tracer: int = 0
var _next_flash: int = 0
var _next_spark: int = 0
var _next_dust: int = 0
var _next_boom: int = 0
var particle_scale: float = 1.0


func _ready() -> void:
	name = "Fx"
	var tm := StandardMaterial3D.new()
	tm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	tm.albedo_color = Color(1.0, 0.85, 0.45)
	tm.emission_enabled = true
	tm.emission = Color(1.0, 0.75, 0.3)
	tm.emission_energy_multiplier = 3.0
	tm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	tm.cull_mode = BaseMaterial3D.CULL_DISABLED
	var tb := BoxMesh.new()
	tb.size = Vector3(0.03, 0.03, 1.0)
	for i in TRACER_POOL:
		var mi := MeshInstance3D.new()
		mi.mesh = tb
		mi.material_override = tm
		mi.visible = false
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi)
		_tracers.append({"node": mi, "from": Vector3.ZERO, "to": Vector3.ZERO, "t": 0.0, "dur": 0.0, "len": 1.0})
	var fm := StandardMaterial3D.new()
	fm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	fm.albedo_color = Color(1.0, 0.8, 0.35)
	fm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	fm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	fm.cull_mode = BaseMaterial3D.CULL_DISABLED
	var quad := QuadMesh.new()
	quad.size = Vector2(0.45, 0.45)
	for i in FLASH_POOL:
		var root := Node3D.new()
		var q := MeshInstance3D.new()
		q.mesh = quad
		q.material_override = fm
		q.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(q)
		var l := OmniLight3D.new()
		l.light_color = Color(1.0, 0.7, 0.35)
		l.light_energy = 3.0
		l.omni_range = 7.0
		l.shadow_enabled = false
		root.add_child(l)
		root.visible = false
		add_child(root)
		_flashes.append({"node": root, "t": 0.0})
	for i in IMPACT_POOL:
		_sparks.append(_make_burst(Color(1.0, 0.75, 0.3), 14, 0.35, 4.5, 0.05, true))
		_dust.append(_make_burst(Color(0.62, 0.55, 0.45), 10, 0.55, 2.2, 0.09, false))
	for i in 3:
		_boom.append(_make_burst(Color(1.0, 0.55, 0.15), 36, 0.9, 7.0, 0.22, true))


func _make_burst(col: Color, amount: int, life: float, vel: float, size: float, emissive: bool) -> GPUParticles3D:
	var p := GPUParticles3D.new()
	p.amount = amount
	p.lifetime = life
	p.one_shot = true
	p.explosiveness = 1.0
	p.emitting = false
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3.UP
	pm.spread = 70.0
	pm.initial_velocity_min = vel * 0.4
	pm.initial_velocity_max = vel
	pm.gravity = Vector3(0, -9.8, 0)
	pm.scale_min = 0.6
	pm.scale_max = 1.2
	p.process_material = pm
	var sm := SphereMesh.new()
	sm.radius = size
	sm.height = size * 2.0
	sm.radial_segments = 6
	sm.rings = 3
	var mat := StandardMaterial3D.new()
	mat.albedo_color = col
	if emissive:
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sm.material = mat
	p.draw_pass_1 = sm
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	p.visibility_aabb = AABB(Vector3(-6, -2, -6), Vector3(12, 8, 12))
	add_child(p)
	return p


func tracer(from: Vector3, to: Vector3, speed: float = 240.0, streak: float = 7.0) -> void:
	var d: float = from.distance_to(to)
	if d < 0.5:
		return
	var tr: Dictionary = _tracers[_next_tracer]
	_next_tracer = (_next_tracer + 1) % TRACER_POOL
	tr["from"] = from
	tr["to"] = to
	tr["t"] = 0.0
	tr["dur"] = d / speed + 0.02
	tr["len"] = minf(streak, d)
	tr["speed"] = speed
	(tr["node"] as MeshInstance3D).visible = true


func muzzle_flash(pos: Vector3) -> void:
	var f: Dictionary = _flashes[_next_flash]
	_next_flash = (_next_flash + 1) % FLASH_POOL
	var n: Node3D = f["node"]
	n.global_position = pos
	n.rotation = Vector3(0, 0, randf() * TAU)
	n.scale = Vector3.ONE * randf_range(0.8, 1.3)
	n.visible = true
	f["t"] = 0.06 if not hold_flash else 1000.0


func impact(pos: Vector3, normal: Vector3, kind: String = "spark") -> void:
	var p: GPUParticles3D
	if kind == "boom":
		p = _boom[_next_boom]
		_next_boom = (_next_boom + 1) % _boom.size()
	elif kind == "dust":
		p = _dust[_next_dust]
		_next_dust = (_next_dust + 1) % IMPACT_POOL
	else:
		p = _sparks[_next_spark]
		_next_spark = (_next_spark + 1) % IMPACT_POOL
	p.global_position = pos + normal * 0.03
	var pm: ParticleProcessMaterial = p.process_material as ParticleProcessMaterial
	pm.direction = normal if normal.length() > 0.1 else Vector3.UP
	p.restart()
	p.emitting = true


func _process(delta: float) -> void:
	for tr in _tracers:
		var mi: MeshInstance3D = tr["node"]
		if not mi.visible:
			continue
		tr["t"] = float(tr["t"]) + delta
		var t: float = tr["t"]
		if t >= float(tr["dur"]):
			mi.visible = false
			continue
		var from: Vector3 = tr["from"]
		var to: Vector3 = tr["to"]
		var dir: Vector3 = (to - from).normalized()
		var total: float = from.distance_to(to)
		var head: float = minf(total, t * float(tr["speed"]))
		var tail: float = maxf(0.0, head - float(tr["len"]))
		var l: float = maxf(0.05, head - tail)
		var mid: Vector3 = from + dir * (tail + l * 0.5)
		var up: Vector3 = Vector3.UP if absf(dir.y) < 0.95 else Vector3.RIGHT
		mi.global_transform = Transform3D(Basis.looking_at(dir, up) * Basis.from_scale(Vector3(1, 1, l)), mid)
	for f in _flashes:
		var n: Node3D = f["node"]
		if not n.visible:
			continue
		f["t"] = float(f["t"]) - delta
		if float(f["t"]) <= 0.0:
			n.visible = false
