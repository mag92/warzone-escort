shader_type spatial;
// World-space triplanar PBR (albedo + normal + ARM/ORM) with macro variation, grime and a dirt gradient at the base.
// ORM: R = AO, G = roughness, B = metallic (Poly Haven *_arm).
#include "world_common.gdshaderinc"

uniform sampler2D tex_albedo : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_normal : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D tex_orm : filter_linear_mipmap_anisotropic, repeat_enable;
uniform float tile_m = 3.0;
uniform vec3 tint : source_color = vec3(1.0);
uniform float normal_strength = 1.0;
uniform float macro_amount = 0.45;      // 0 = none
uniform float macro_scale = 0.11;
uniform float base_dirt = 0.55;         // darkening near the ground (world Y)
uniform float base_dirt_h = 2.2;
uniform float rough_mul = 1.0;
uniform float metal_mul = 1.0;
uniform float ao_strength = 1.0;
uniform float blend_sharp = 4.0;
uniform vec3 emission_tint : source_color = vec3(0.0);

varying vec3 wpos;
varying vec3 wnrm;

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	wnrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	vec3 n = normalize(wnrm);
	vec3 w = pow(abs(n), vec3(blend_sharp));
	w /= (w.x + w.y + w.z);
	vec2 ux = vec2(wpos.z, -wpos.y) / tile_m;
	vec2 uy = vec2(wpos.x, wpos.z) / tile_m;
	vec2 uz = vec2(wpos.x, -wpos.y) / tile_m;
	// offset per axis so mirrored faces do not tile in lockstep
	ux += vec2(0.37, 0.11); uz += vec2(0.71, 0.53);

	vec3 alb = texture(tex_albedo, ux).rgb * w.x + texture(tex_albedo, uy).rgb * w.y + texture(tex_albedo, uz).rgb * w.z;
	vec3 orm = texture(tex_orm, ux).rgb * w.x + texture(tex_orm, uy).rgb * w.y + texture(tex_orm, uz).rgb * w.z;

	vec3 tnx = (texture(tex_normal, ux).xyz * 2.0 - 1.0);
	vec3 tny = (texture(tex_normal, uy).xyz * 2.0 - 1.0);
	vec3 tnz = (texture(tex_normal, uz).xyz * 2.0 - 1.0);
	tnx.xy *= normal_strength; tny.xy *= normal_strength; tnz.xy *= normal_strength;
	tnx = vec3(tnx.xy + n.zy, abs(tnx.z) * n.x);
	tny = vec3(tny.xy + n.xz, abs(tny.z) * n.y);
	tnz = vec3(tnz.xy + n.xy, abs(tnz.z) * n.z);
	vec3 wn = normalize(tnx.zyx * w.x + tny.xzy * w.y + tnz.xyz * w.z);

	// macro variation (hides tiling) + base grime
	float mv = wz_fbm(wpos.xz * macro_scale + wpos.y * 0.07);
	float mv2 = wz_noise(vec2(wpos.x + wpos.z, wpos.y) * 0.31);
	float macro = mix(1.0 - macro_amount * 0.55, 1.0 + macro_amount * 0.45, mv * 0.7 + mv2 * 0.3);
	float dirt = smoothstep(base_dirt_h, 0.0, wpos.y) * base_dirt;
	// vertical streaks
	float streak = wz_noise(vec2((wpos.x + wpos.z) * 1.7, wpos.y * 0.12));
	dirt += smoothstep(0.55, 0.9, streak) * 0.18 * smoothstep(0.0, 4.0, wpos.y);
	alb *= tint * macro * (1.0 - clamp(dirt, 0.0, 0.8));

	ALBEDO = alb;
	ROUGHNESS = clamp(orm.g * rough_mul + dirt * 0.1, 0.05, 1.0);
	METALLIC = clamp(orm.b * metal_mul, 0.0, 1.0);
	AO = mix(1.0, orm.r, ao_strength);
	AO_LIGHT_AFFECT = 0.6;
	NORMAL = normalize((VIEW_MATRIX * vec4(wn, 0.0)).xyz);
	EMISSION = emission_tint;
}
