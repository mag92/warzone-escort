class_name ArenaMats
extends RefCounted
## Material factory (cached). Poly Haven sets: res://assets/textures/ph/<name>_{diff,nor,arm}.jpg (arm = AO/rough/metal).

const PH := "res://assets/textures/ph/"
static var _cache: Dictionary = {}
static var _tex_cache: Dictionary = {}

static func tex(name: String, kind: String) -> Texture2D:
	var key := name + "_" + kind
	if not _tex_cache.has(key):
		_tex_cache[key] = load(PH + key + ".jpg") as Texture2D
	return _tex_cache[key]

## World-space triplanar PBR shader material (walls, concrete, facades, structures).
static func world(name: String, tile_m: float = 3.0, tint: Color = Color.WHITE, opts: Dictionary = {}) -> ShaderMaterial:
	var key := "w|%s|%.2f|%s|%s" % [name, tile_m, tint.to_html(), str(opts)]
	if _cache.has(key):
		return _cache[key]
	var m := ShaderMaterial.new()
	m.shader = load("res://world/shaders/pbr_world.gdshader")
	m.set_shader_parameter("tex_albedo", tex(name, "diff"))
	m.set_shader_parameter("tex_normal", tex(name, "nor"))
	m.set_shader_parameter("tex_orm", tex(name, "arm"))
	m.set_shader_parameter("tile_m", tile_m)
	m.set_shader_parameter("tint", Vector3(tint.r, tint.g, tint.b))
	for k in opts:
		m.set_shader_parameter(k, opts[k])
	_cache[key] = m
	return m

## StandardMaterial3D with albedo/normal + ORM texture slots (AO=R rough=G metal=B), triplanar world-scaled UVs.
static func std(name: String, tile_m: float = 2.0, tint: Color = Color.WHITE, opts: Dictionary = {}) -> StandardMaterial3D:
	var key := "s|%s|%.2f|%s|%s" % [name, tile_m, tint.to_html(), str(opts)]
	if _cache.has(key):
		return _cache[key]
	var m := StandardMaterial3D.new()
	m.albedo_texture = tex(name, "diff")
	m.albedo_color = tint
	m.normal_enabled = true
	m.normal_texture = tex(name, "nor")
	var orm := tex(name, "arm")
	m.ao_enabled = true
	m.ao_texture = orm
	m.ao_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_RED
	m.roughness_texture = orm
	m.roughness_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_GREEN
	m.metallic_texture = orm
	m.metallic_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_BLUE
	m.metallic = 1.0
	m.roughness = 1.0
	m.uv1_triplanar = true
	m.uv1_world_triplanar = true
	m.uv1_triplanar_sharpness = 4.0
	var s := 1.0 / tile_m
	m.uv1_scale = Vector3(s, s, s)
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	for k in opts:
		m.set(k, opts[k])
	_cache[key] = m
	return m

static func plain(color: Color, rough: float = 0.8, metal: float = 0.0, opts: Dictionary = {}) -> StandardMaterial3D:
	var key := "p|%s|%.2f|%.2f|%s" % [color.to_html(), rough, metal, str(opts)]
	if _cache.has(key):
		return _cache[key]
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	m.metallic = metal
	for k in opts:
		m.set(k, opts[k])
	_cache[key] = m
	return m

static func glow(color: Color, energy: float = 4.0, opts: Dictionary = {}) -> StandardMaterial3D:
	var key := "g|%s|%.2f|%s" % [color.to_html(), energy, str(opts)]
	if _cache.has(key):
		return _cache[key]
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.emission_enabled = true
	m.emission = color
	m.emission_energy_multiplier = energy
	m.roughness = 0.4
	for k in opts:
		m.set(k, opts[k])
	_cache[key] = m
	return m

static func sandbag(tint: Color) -> StandardMaterial3D:
	var key := "sb|" + tint.to_html()
	if _cache.has(key):
		return _cache[key]
	var t: Array = ArenaTex.burlap()
	var m := StandardMaterial3D.new()
	m.albedo_texture = t[0]
	m.albedo_color = tint
	m.normal_enabled = true
	m.normal_texture = t[1]
	m.normal_scale = 1.0
	m.roughness = 0.95
	m.uv1_triplanar = true
	m.uv1_world_triplanar = true
	m.uv1_scale = Vector3.ONE * 1.6
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	_cache[key] = m
	return m
