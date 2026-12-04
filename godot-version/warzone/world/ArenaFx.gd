class_name ArenaFx
extends RefCounted
## Fire / smoke (GPUParticles3D), flickering lights, door alert pulse, beacon pulse.

static var _flame_tex: ImageTexture
static var _smoke_tex: ImageTexture
static var _t := 0.0

static func _soft_tex(size: int, power: float, noise_amp: float, seed_v: int) -> ImageTexture:
	var img := Image.create(size, size, false, Image.FORMAT_RGBA8)
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_v
	var n := FastNoiseLite.new()
	n.seed = seed_v
	n.frequency = 0.06
	n.fractal_octaves = 3
	for y in size:
		for x in size:
			var dx := (x + 0.5) / size * 2.0 - 1.0
			var dy := (y + 0.5) / size * 2.0 - 1.0
			var d := sqrt(dx * dx + dy * dy)
			var nv := n.get_noise_2d(x, y) * 0.5 + 0.5
			var a := pow(clampf(1.0 - d, 0.0, 1.0), power) * lerpf(1.0, nv * 1.6, noise_amp)
			a = clampf(a, 0.0, 1.0)
			img.set_pixel(x, y, Color(1, 1, 1, a))
	return ImageTexture.create_from_image(img)

static func _tex_flame() -> ImageTexture:
	if _flame_tex == null:
		# teardrop tongue: wide at the bottom, tapering to the top, noisy edges
		var size := 64
		var img := Image.create(size, size, false, Image.FORMAT_RGBA8)
		var n := FastNoiseLite.new()
		n.seed = 5
		n.frequency = 0.09
		n.fractal_octaves = 3
		for y in size:
			var v := float(y) / (size - 1)               # 0 top .. 1 bottom
			var w := pow(v, 0.55) * 0.95 + 0.04
			for x in size:
				var u := (float(x) / (size - 1)) * 2.0 - 1.0
				var nv := n.get_noise_2d(x, y) * 0.5 + 0.5
				var inside := 1.0 - absf(u) / maxf(w, 0.001) + (nv - 0.5) * 0.5
				var a := pow(clampf(inside, 0.0, 1.0), 1.1) * clampf(1.0 - pow(1.0 - v, 3.0) * 0.0, 0.0, 1.0)
				a *= smoothstep(0.0, 0.12, v) * smoothstep(1.0, 0.8, v)
				img.set_pixel(x, y, Color(1, 1, 1, clampf(a, 0.0, 1.0)))
		_flame_tex = ImageTexture.create_from_image(img)
	return _flame_tex

static func _tex_smoke() -> ImageTexture:
	if _smoke_tex == null:
		_smoke_tex = _soft_tex(64, 0.6, 0.45, 9)
	return _smoke_tex

## Spawns fire (+ optional smoke) at pos; scale ~1 for a barrel, ~2 for a car. Returns the flicker light.
static func fire(a: Arena, parent: Node3D, pos: Vector3, scale: float = 1.0, smoke: bool = true) -> OmniLight3D:
	var still := a.quality == "still"
	var holder := Node3D.new()
	holder.name = "Fire"
	holder.position = pos
	parent.add_child(holder)
	# flames
	var fp := GPUParticles3D.new()
	fp.name = "Flames"
	fp.amount = (14 if still else 34) + int(scale * (3 if still else 8))
	fp.lifetime = 0.9
	fp.preprocess = 1.0
	fp.explosiveness = 0.0
	fp.local_coords = false
	fp.visibility_aabb = AABB(Vector3(-4, -1, -4) * scale, Vector3(8, 8, 8) * scale)
	fp.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	pm.emission_sphere_radius = 0.22 * scale
	pm.direction = Vector3(0, 1, 0)
	pm.spread = 14.0
	pm.initial_velocity_min = 0.9 * scale
	pm.initial_velocity_max = 1.9 * scale
	pm.gravity = Vector3(0.25, 1.2, 0.1)
	pm.scale_min = 0.8 * scale
	pm.scale_max = 1.35 * scale
	pm.angle_min = -8.0
	pm.angle_max = 8.0
	pm.turbulence_enabled = true
	pm.turbulence_noise_strength = 0.6
	pm.turbulence_noise_scale = 2.0
	var sc := Curve.new()
	sc.add_point(Vector2(0, 0.6))
	sc.add_point(Vector2(0.25, 1.0))
	sc.add_point(Vector2(1, 0.1))
	var sct := CurveTexture.new()
	sct.curve = sc
	pm.scale_curve = sct
	var gr := Gradient.new()
	gr.colors = PackedColorArray([Color(1.0, 0.85, 0.45, 0.0), Color(1.0, 0.6, 0.18, 0.9), Color(0.9, 0.22, 0.05, 0.55), Color(0.25, 0.05, 0.02, 0.0)])
	gr.offsets = PackedFloat32Array([0.0, 0.18, 0.62, 1.0])
	var grt := GradientTexture1D.new()
	grt.gradient = gr
	pm.color_ramp = grt
	fp.process_material = pm
	var qm := QuadMesh.new()
	qm.size = Vector2(0.9, 1.5)
	var fm := StandardMaterial3D.new()
	fm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	fm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	fm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	fm.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	fm.particles_anim_h_frames = 1
	fm.vertex_color_use_as_albedo = true
	fm.albedo_texture = _tex_flame()
	fm.albedo_color = Color(2.0, 1.5, 1.0, 1.0)
	fm.disable_fog = false
	fm.no_depth_test = false
	qm.material = fm
	fp.draw_pass_1 = qm
	holder.add_child(fp)
	if smoke:
		var sp := GPUParticles3D.new()
		sp.name = "Smoke"
		sp.amount = (16 if still else 34)
		sp.lifetime = 6.0
		sp.preprocess = 6.0
		sp.local_coords = false
		sp.position = Vector3(0, 0.6 * scale, 0)
		sp.visibility_aabb = AABB(Vector3(-10, -1, -10) * scale, Vector3(20, 20, 20) * scale)
		sp.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var sm := ParticleProcessMaterial.new()
		sm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
		sm.emission_sphere_radius = 0.25 * scale
		sm.direction = Vector3(0.25, 1, 0.1)
		sm.spread = 16.0
		sm.initial_velocity_min = 2.2 * scale
		sm.initial_velocity_max = 3.6 * scale
		sm.gravity = Vector3(0.5, 0.35, 0.2)
		sm.damping_min = 0.1
		sm.damping_max = 0.25
		sm.angle_min = -180.0
		sm.angle_max = 180.0
		sm.turbulence_enabled = true
		sm.turbulence_noise_strength = 0.8
		sm.turbulence_noise_scale = 1.2
		var s2 := Curve.new()
		s2.min_value = 0.0
		s2.max_value = 4.0
		s2.add_point(Vector2(0, 0.7))
		s2.add_point(Vector2(1, 3.2))
		var s2t := CurveTexture.new()
		s2t.curve = s2
		sm.scale_curve = s2t
		sm.scale_min = 2.0 * scale
		sm.scale_max = 3.0 * scale
		var g2 := Gradient.new()
		g2.colors = PackedColorArray([Color(0.1, 0.09, 0.09, 0.0), Color(0.09, 0.08, 0.08, 1.0), Color(0.16, 0.15, 0.15, 0.75), Color(0.24, 0.23, 0.23, 0.0)])
		g2.offsets = PackedFloat32Array([0.0, 0.12, 0.6, 1.0])
		var g2t := GradientTexture1D.new()
		g2t.gradient = g2
		sm.color_ramp = g2t
		sp.process_material = sm
		var q2 := QuadMesh.new()
		var mm := StandardMaterial3D.new()
		mm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mm.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
		mm.vertex_color_use_as_albedo = true
		mm.albedo_texture = _tex_smoke()
		mm.albedo_color = Color(0.8, 0.75, 0.75, 1.0)
		q2.material = mm
		sp.draw_pass_1 = q2
		holder.add_child(sp)
	# sparks
	var kp := GPUParticles3D.new()
	kp.name = "Sparks"
	kp.amount = 8 if still else 20
	kp.lifetime = 1.6
	kp.preprocess = 1.6
	kp.local_coords = false
	kp.visibility_aabb = AABB(Vector3(-5, -1, -5) * scale, Vector3(10, 10, 10) * scale)
	kp.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var kpm := ParticleProcessMaterial.new()
	kpm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_SPHERE
	kpm.emission_sphere_radius = 0.2 * scale
	kpm.direction = Vector3(0, 1, 0)
	kpm.spread = 35.0
	kpm.initial_velocity_min = 1.5 * scale
	kpm.initial_velocity_max = 3.5 * scale
	kpm.gravity = Vector3(0.3, -0.8, 0.1)
	kpm.scale_min = 0.5
	kpm.scale_max = 1.0
	kpm.turbulence_enabled = true
	kpm.turbulence_noise_strength = 1.0
	kpm.color = Color(1.0, 0.7, 0.3, 1.0)
	kp.process_material = kpm
	var kq := QuadMesh.new()
	kq.size = Vector2(0.045, 0.045)
	var km := StandardMaterial3D.new()
	km.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	km.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	km.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	km.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	km.albedo_color = Color(4.0, 2.2, 0.8, 1.0)
	kq.material = km
	kp.draw_pass_1 = kq
	holder.add_child(kp)
	var l := OmniLight3D.new()
	l.name = "FireLight"
	l.position = Vector3(0, 0.7 * scale, 0)
	l.light_color = Color(1.0, 0.52, 0.2)
	l.light_energy = 4.2 * scale
	l.omni_range = 9.0 + 4.0 * scale
	l.omni_attenuation = 1.1
	l.shadow_enabled = false
	l.light_volumetric_fog_energy = 1.0
	holder.add_child(l)
	a._anim_lights.append({"light": l, "base": l.light_energy, "seed": randf() * 100.0, "kind": "fire"})
	return l

static func update(a: Arena, dt: float) -> void:
	_t += dt
	for e in a._anim_lights:
		var l: Light3D = e["light"]
		var sd: float = e["seed"]
		match e["kind"]:
			"fire":
				var f := 0.78 + 0.22 * sin(_t * 17.0 + sd) * sin(_t * 7.3 + sd * 1.7) + 0.12 * sin(_t * 31.0 + sd * 3.1)
				l.light_energy = e["base"] * f
			"amber":
				l.light_energy = e["base"] * (0.9 + 0.1 * sin(_t * 3.0 + sd))
			"beacon":
				l.light_energy = e["base"] * (0.85 + 0.15 * sin(_t * 3.0))
	# beacon halo
	if a.has_meta("halo"):
		var h: MeshInstance3D = a.get_meta("halo")
		var s := 1.0 + 0.12 * sin(_t * 3.0)
		h.scale = Vector3(s, 0.04, s)
	# door alert
	for i in a._door_nodes.size():
		var d: Dictionary = a._door_nodes[i]
		var v: float = a._alerts[i]
		var on := v > 0.01
		var pulse := 0.55 + 0.45 * sin(_t * 14.0)
		var glow: MeshInstance3D = d["glow"]
		glow.visible = on
		if on:
			(glow.material_override as StandardMaterial3D).albedo_color.a = 0.35 * pulse * v
			glow.scale = Vector3.ONE * (1.0 + 0.15 * pulse)
		(d["light"] as OmniLight3D).light_energy = (3.0 * pulse * v) if on else 0.0
		(d["lamp_mat"] as StandardMaterial3D).emission_energy_multiplier = (0.6 + 1.8 * pulse) if on else 0.6
