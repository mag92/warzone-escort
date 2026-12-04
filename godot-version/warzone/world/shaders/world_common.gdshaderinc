// shared helpers (worldLOL)
float wz_hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}
float wz_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(wz_hash(i), wz_hash(i + vec2(1.0, 0.0)), f.x), mix(wz_hash(i + vec2(0.0, 1.0)), wz_hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float wz_fbm(vec2 p) {
	return wz_noise(p) * 0.55 + wz_noise(p * 2.31 + 17.0) * 0.30 + wz_noise(p * 5.7 + 3.0) * 0.15;
}
