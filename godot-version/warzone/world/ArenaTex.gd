class_name ArenaTex
extends RefCounted
## Procedurally generated small textures: decal atlases (grit / scuffs / hazard paint / soot) and burlap for sandbags.

static var _cache: Dictionary = {}

static func _rng(seed_v: int) -> RandomNumberGenerator:
	var r := RandomNumberGenerator.new()
	r.seed = seed_v
	return r

static func _blob(img: Image, cx: float, cy: float, rad: float, col: Color, amt: float) -> void:
	var x0 := maxi(0, int(cx - rad))
	var x1 := mini(img.get_width() - 1, int(cx + rad))
	var y0 := maxi(0, int(cy - rad))
	var y1 := mini(img.get_height() - 1, int(cy + rad))
	for y in range(y0, y1 + 1):
		for x in range(x0, x1 + 1):
			var d := Vector2(x - cx, y - cy).length() / rad
			if d < 1.0:
				var a := pow(1.0 - d, 1.5) * amt
				var o := img.get_pixel(x, y)
				var na := clampf(o.a + a * (1.0 - o.a), 0.0, 1.0)
				img.set_pixel(x, y, Color(col.r, col.g, col.b, na))

static func _edge_fade(img: Image, margin: float) -> void:
	var w := img.get_width()
	var h := img.get_height()
	for y in h:
		for x in w:
			var dx := minf(x, w - 1 - x) / (w * margin)
			var dy := minf(y, h - 1 - y) / (h * margin)
			var f := clampf(minf(dx, dy), 0.0, 1.0)
			f = f * f * (3.0 - 2.0 * f)
			var c := img.get_pixel(x, y)
			c.a *= f
			img.set_pixel(x, y, c)

static func decal(kind: String) -> ImageTexture:
	if _cache.has(kind):
		return _cache[kind]
	var S := 128
	var img := Image.create(S, S, false, Image.FORMAT_RGBA8)
	img.fill(Color(0, 0, 0, 0))
	var r := _rng(hash(kind))
	match kind:
		"grit":
			for i in 900:
				var a := r.randf() * TAU
				var d := pow(r.randf(), 0.7) * S * 0.46
				var x := S * 0.5 + cos(a) * d
				var y := S * 0.5 + sin(a) * d * 0.9
				var pale := r.randf() < 0.6
				var v := (0.68 + r.randf() * 0.25) if pale else (0.1 + r.randf() * 0.12)
				var sz := 1 + int(r.randf() * (3.0 if r.randf() < 0.1 else 1.6))
				var al := (0.45 + r.randf() * 0.55) * (1.0 - d / (S * 0.5))
				for yy in sz:
					for xx in sz:
						var px := int(x) + xx
						var py := int(y) + yy
						if px >= 0 and py >= 0 and px < S and py < S:
							img.set_pixel(px, py, Color(v, v * 0.97, v * 0.92, maxf(al, img.get_pixel(px, py).a)))
		"scuff":
			for i in 12:
				var y0 := 24.0 + r.randf() * 80.0
				var x0 := 10.0 + r.randf() * 30.0
				var ln := 40.0 + r.randf() * 60.0
				var bend := (r.randf() - 0.5) * 14.0
				var wd := 1.0 + r.randf() * 3.5
				var al := 0.25 + r.randf() * 0.5
				var k := 0.05 + r.randf() * 0.08
				var steps := int(ln)
				for s in steps:
					var t := float(s) / steps
					_blob(img, x0 + t * ln, y0 + bend * t * t, wd, Color(k, k, k), al * 0.5)
			var n := FastNoiseLite.new()
			n.frequency = 0.12
			for y in S:
				for x in S:
					var c := img.get_pixel(x, y)
					c.a *= clampf(n.get_noise_2d(x, y) * 1.4 + 0.75, 0.0, 1.0)
					img.set_pixel(x, y, c)
		"hazard":
			for y in range(28, 100):
				for x in range(4, S - 4):
					var stripe := int(floor((x + y * 1.0) / 14.0)) % 2 == 0
					if stripe:
						img.set_pixel(x, y, Color(0.92, 0.62, 0.15, 0.9))
			var n2 := FastNoiseLite.new()
			n2.frequency = 0.09
			n2.seed = 5
			for y in S:
				for x in S:
					var c := img.get_pixel(x, y)
					c.a *= clampf(n2.get_noise_2d(x, y) * 2.2 + 0.7, 0.0, 1.0)
					img.set_pixel(x, y, c)
		"soot":
			for i in 8:
				_blob(img, S * 0.5 + (r.randf() - 0.5) * 50.0, S * 0.5 + (r.randf() - 0.5) * 50.0, 22.0 + r.randf() * 26.0, Color(0.03, 0.025, 0.02), 0.5)
			var n3 := FastNoiseLite.new()
			n3.frequency = 0.07
			n3.seed = 11
			for y in S:
				for x in S:
					var c := img.get_pixel(x, y)
					c.a *= clampf(n3.get_noise_2d(x, y) * 1.3 + 0.8, 0.0, 1.0)
					img.set_pixel(x, y, c)
	_edge_fade(img, 0.2)
	img.generate_mipmaps()
	var t := ImageTexture.create_from_image(img)
	_cache[kind] = t
	return t

## burlap/sand sack textures (albedo + normal) for sandbags
static func burlap() -> Array:
	if _cache.has("burlap"):
		return _cache["burlap"]
	var S := 128
	var n := FastNoiseLite.new()
	n.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	n.frequency = 0.05
	n.fractal_octaves = 3
	var alb := Image.create(S, S, false, Image.FORMAT_RGB8)
	var bump := Image.create(S, S, false, Image.FORMAT_L8)
	for y in S:
		for x in S:
			var weave := 0.5 + 0.5 * sin(x * 1.6) * sin(y * 1.6)
			var weave2 := 0.5 + 0.5 * sin(x * 0.8 + y * 0.8)
			var low := n.get_noise_2d(x, y) * 0.5 + 0.5
			var v := 0.62 + low * 0.3 - weave * 0.12
			alb.set_pixel(x, y, Color(v * 0.96, v * 0.9, v * 0.74))
			bump.set_pixel(x, y, Color(weave * 0.7 + weave2 * 0.3, 0, 0))
	bump.bump_map_to_normal_map(5.0)
	alb.generate_mipmaps()
	bump.generate_mipmaps()
	var res := [ImageTexture.create_from_image(alb), ImageTexture.create_from_image(bump)]
	_cache["burlap"] = res
	return res
