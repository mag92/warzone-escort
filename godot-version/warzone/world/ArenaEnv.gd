class_name ArenaEnv
extends RefCounted
## Sunset look: HDRI sky (PanoramaSkyMaterial), ACES, SSAO/SSIL/SSR, restrained glow, light volumetric fog, low warm sun with PSSM.

const HDRI := "res://assets/hdri/sunset_jhbcentral_2k.hdr"
## Horizontal direction TOWARD the sun (x,z) = where the HDRI's sun glow sits with sky_rotation.y = 0 (measured: u=0.62 -> az -136deg)
const HDRI_SUN_DIR := Vector2(-0.69, -0.72)
const SUN_ELEVATION_DEG := 15.0     # HDRI sun is at ~9.5 deg; the light is a little higher for readable shadows

static func build(a: Arena) -> void:
	var still := a.quality == "still"
	var env := Environment.new()
	# ---- sky
	var pano := PanoramaSkyMaterial.new()
	pano.panorama = load(HDRI)
	pano.energy_multiplier = 0.5
	var sky := Sky.new()
	sky.sky_material = pano
	sky.radiance_size = Sky.RADIANCE_SIZE_256 if still else Sky.RADIANCE_SIZE_512
	sky.process_mode = Sky.PROCESS_MODE_AUTOMATIC
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	# ---- light from the sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 1.25
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	# ---- tonemap
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 0.95
	env.tonemap_white = 6.0
	# ---- AO / GI
	env.ssao_enabled = true
	env.ssao_radius = 1.6
	env.ssao_intensity = 2.2
	env.ssao_power = 1.6
	env.ssao_detail = 0.6
	env.ssao_horizon = 0.06
	env.ssao_light_affect = 0.25
	env.ssil_enabled = not still
	env.ssil_radius = 4.0
	env.ssil_intensity = 0.7
	env.ssr_enabled = not still
	env.ssr_max_steps = 48
	env.ssr_fade_in = 0.15
	env.ssr_fade_out = 2.0
	env.ssr_depth_tolerance = 0.3
	# ---- glow (restrained)
	env.glow_enabled = true
	env.glow_normalized = false
	env.glow_intensity = 0.4
	env.glow_strength = 0.85
	env.glow_bloom = 0.0
	env.glow_hdr_threshold = 1.15
	env.glow_hdr_scale = 1.6
	env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SCREEN
	# ---- distance fog: warm dusk haze that also melts the far facade rows into the sky
	env.fog_enabled = true
	env.fog_light_color = Color(0.62, 0.46, 0.40)
	env.fog_light_energy = 0.9
	env.fog_sun_scatter = 0.45
	env.fog_density = 0.003
	env.fog_aerial_perspective = 0.35
	env.fog_sky_affect = 0.35
	env.fog_height = -2.0
	env.fog_height_density = 0.0
	# ---- volumetric fog (light)
	env.volumetric_fog_enabled = true
	env.volumetric_fog_density = 0.006 if not still else 0.005
	env.volumetric_fog_albedo = Color(1.0, 0.82, 0.68)
	env.volumetric_fog_emission = Color(0.04, 0.03, 0.03)
	env.volumetric_fog_emission_energy = 0.5
	env.volumetric_fog_anisotropy = 0.55
	env.volumetric_fog_length = 90.0
	env.volumetric_fog_detail_spread = 2.0
	env.volumetric_fog_gi_inject = 0.5
	env.volumetric_fog_ambient_inject = 0.15
	env.volumetric_fog_sky_affect = 0.4
	env.volumetric_fog_temporal_reprojection_enabled = not still
	# ---- colour grade
	env.adjustment_enabled = true
	env.adjustment_brightness = 1.0
	env.adjustment_contrast = 1.06
	env.adjustment_saturation = 1.08
	var we := WorldEnvironment.new()
	we.name = "WorldEnvironment"
	we.environment = env
	a.add_child(we)
	a.world_environment = we
	if still:
		RenderingServer.environment_set_volumetric_fog_volume_size(48, 48)
	else:
		RenderingServer.environment_set_volumetric_fog_volume_size(96, 64)

	# ---- sun
	var sun := DirectionalLight3D.new()
	sun.name = "Sun"
	var el := deg_to_rad(SUN_ELEVATION_DEG)
	var to_sun := Vector3(HDRI_SUN_DIR.x * cos(el), sin(el), HDRI_SUN_DIR.y * cos(el)).normalized()
	sun.transform = Transform3D(Basis.looking_at(-to_sun, Vector3.UP), Vector3.ZERO)
	sun.light_color = Color(1.0, 0.66, 0.40)
	sun.light_energy = 2.5
	sun.light_indirect_energy = 1.0
	sun.light_volumetric_fog_energy = 1.0
	sun.light_angular_distance = 0.9
	sun.shadow_enabled = true
	sun.shadow_bias = 0.03
	sun.shadow_normal_bias = 0.9
	sun.shadow_blur = 1.4
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun.directional_shadow_split_1 = 0.16
	sun.directional_shadow_blend_splits = true
	sun.directional_shadow_fade_start = 0.85
	sun.directional_shadow_max_distance = 90.0 if not still else 70.0
	sun.directional_shadow_pancake_size = 25.0
	a.add_child(sun)
	a.sun = sun
