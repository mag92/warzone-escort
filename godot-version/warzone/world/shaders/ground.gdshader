shader_type spatial;
// Arena ground: asphalt base, damaged-concrete patches that cluster along the escort route, scorched ground around fires,
// damp/puddle patches (low roughness -> SSR/sky reflections), two-scale albedo sampling to hide tiling.
#include "world_common.gdshaderinc"

uniform sampler2D a_albedo : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D a_normal : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D a_orm : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D b_albedo : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D b_normal : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D b_orm : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D c_albedo : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D c_normal : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D c_orm : filter_linear_mipmap_anisotropic, repeat_enable;
uniform float tile_a = 3.0;
uniform float tile_b = 3.0;
uniform float tile_c = 4.0;
uniform vec4 route_pts[8];  // xz of polyline points (xy used)
uniform int route_n = 6;
uniform vec4 burns[16];     // x, z, radius, strength
uniform int burn_n = 0;
uniform float wet_amount = 0.55;
uniform vec3 tint : source_color = vec3(1.0);

varying vec3 wpos;

float route_distance(vec2 p) {
	float best = 1e5;
	for (int i = 1; i < route_n; i++) {
		vec2 a = route_pts[i - 1].xy;
		vec2 b = route_pts[i].xy;
		vec2 ab = b - a;
		float u = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
		best = min(best, length(p - (a + ab * u)));
	}
	return best;
}

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

vec2 rot(vec2 p, float a) {
	float c = cos(a), s = sin(a);
	return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

void fragment() {
	vec2 p = wpos.xz;
	float rd = route_distance(p);
	float n1 = wz_fbm(p * 0.075);
	float n2 = wz_fbm(p * 0.33 + 11.0);
	float n3 = wz_noise(p * 1.9 + 3.0);

	// ---- layer weights
	float near_route = 1.0 - smoothstep(2.0, 9.5, rd);
	float wb = smoothstep(0.50, 0.64, n1 + near_route * 0.34 - 0.06);
	// shatter the edge with mid-frequency noise
	wb = clamp(wb + (n2 - 0.5) * 0.35 * (wb > 0.02 && wb < 0.98 ? 1.0 : 0.0), 0.0, 1.0);
	float burn = 0.0;
	for (int i = 0; i < 16; i++) {
		if (i >= burn_n) break;
		float d = length(p - burns[i].xy);
		float k = 1.0 - smoothstep(burns[i].z * 0.35, burns[i].z, d + (n2 - 0.5) * burns[i].z * 0.5);
		burn = max(burn, k * burns[i].w);
	}

	vec2 uva = p / tile_a;
	vec2 uvb = p / tile_b + vec2(0.3, 0.7);
	vec2 uvc = p / tile_c + vec2(0.9, 0.2);
	// two-scale albedo (anti-tiling)
	vec3 alb_a = mix(texture(a_albedo, uva).rgb, texture(a_albedo, rot(p, 0.9) / (tile_a * 3.7)).rgb, 0.38);
	vec3 alb_b = mix(texture(b_albedo, uvb).rgb, texture(b_albedo, rot(p, 0.5) / (tile_b * 3.1)).rgb, 0.3);
	alb_b = mix(vec3(dot(alb_b, vec3(0.33))), alb_b, 0.35) * 1.5;
	vec3 alb_c = texture(c_albedo, uvc).rgb;
	vec3 orm_a = texture(a_orm, uva).rgb;
	vec3 orm_b = texture(b_orm, uvb).rgb;
	vec3 orm_c = texture(c_orm, uvc).rgb;
	vec3 nm_a = texture(a_normal, uva).xyz * 2.0 - 1.0;
	vec3 nm_b = texture(b_normal, uvb).xyz * 2.0 - 1.0;
	vec3 nm_c = texture(c_normal, uvc).xyz * 2.0 - 1.0;

	// height-ish transition: let brighter concrete bits poke through the edge
	float hb = clamp(wb + (dot(alb_b, vec3(0.33)) - 0.35) * 0.35 * smoothstep(0.0, 0.2, wb) * (1.0 - smoothstep(0.8, 1.0, wb)), 0.0, 1.0);
	vec3 alb = mix(alb_a, alb_b, hb);
	vec3 orm = mix(orm_a, orm_b, hb);
	vec3 nm = mix(nm_a, nm_b, hb);

	// scorched ground
	float bw = burn * smoothstep(0.15, 0.55, burn + (n3 - 0.5) * 0.5);
	alb = mix(alb, alb_c * 0.55, bw);
	orm = mix(orm, orm_c, bw);
	nm = mix(nm, nm_c, bw);

	// macro variation
	float mv = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
	alb *= mix(0.62, 1.3, mv) * tint;
	// oil / tyre darkening streaks
	alb *= 1.0 - 0.25 * smoothstep(0.62, 0.8, wz_noise(p * 0.9 + 40.0)) * (1.0 - hb);

	// damp patches: dark + glossy where macro noise is high and away from the burnt/concrete areas
	float wet = smoothstep(0.58, 0.70, n1 * 0.7 + n2 * 0.3 + (0.5 - near_route) * 0.05) * wet_amount * (1.0 - hb * 0.6) * (1.0 - bw);
	alb *= 1.0 - wet * 0.35;
	float rough = orm.g;
	rough = mix(rough, 0.16 + n3 * 0.1, wet);

	ALBEDO = alb;
	ROUGHNESS = clamp(rough, 0.05, 1.0);
	METALLIC = 0.0;
	AO = mix(1.0, orm.r, 0.9);
	AO_LIGHT_AFFECT = 0.5;
	// planar normal map blended in world space (whiteout), up-facing plane
	vec3 tn = vec3(nm.xy * mix(1.0, 0.7, wet), abs(nm.z));
	vec3 wn = normalize(vec3(tn.x, tn.z, tn.y));
	NORMAL = normalize((VIEW_MATRIX * vec4(wn, 0.0)).xyz);
}
