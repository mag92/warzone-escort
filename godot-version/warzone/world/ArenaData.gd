class_name ArenaData
extends RefCounted
## Static layout data + 2D route helpers for the WARZONE arena (metres, +Y up, forward = -Z).
## Coordinates come from the binding spec (docs/GODOT_SPEC.md) and the browser level.js.

const HALF_X := 35.0
const HALF_Z := 72.0
const WALL_H := 5.0
const WALL_T := 2.0

## Layers (bit values): 1 world, 6 triggers
const LAYER_WORLD := 1
const LAYER_TRIGGER := 32
const MASK_ALLIES := 2 | 4

const ROUTE: Array[Vector2] = [Vector2(-4, 65), Vector2(-9, 43), Vector2(5, 23), Vector2(-6, 1), Vector2(8, -32), Vector2(0, -65)]
const DOORS: Array[Vector2] = [Vector2(-30, 40), Vector2(30, 20), Vector2(-30, -4), Vector2(30, -31)]
const BLOCKS: Array[Vector2] = [Vector2(-10, 48), Vector2(9, 33), Vector2(-9, 9), Vector2(10, -12), Vector2(-6, -38)]
const TRAMS: Array[Vector2] = [Vector2(22, 45), Vector2(-23, 22), Vector2(23, -3), Vector2(-23, -46)]
const AMMO_CELLS: Array[Vector2] = [Vector2(12, 28), Vector2(14, -18)]
const KITS: Array[Vector2] = [Vector2(-13, 6), Vector2(-10, -40)]
const LOADER_POS := Vector2(0, -50)
const BEACON_POS := Vector2(0, -65)
const SPAWN_PLAYER := Vector2(-4, 65)
const SPAWN_ROOKIE := Vector2(2, 67.5)
const GATE_POS := Vector2(-4.6, -56)
const BLOCK_HALF := Vector2(2.0, 1.0)   # footprint 4 x 2 (height 1.2)
const BLOCK_H := 1.2
const TRAM_HALF := Vector2(2.0, 4.5)    # footprint 4 x 9 (height 3)
const TRAM_H := 3.0
const CORRIDOR_HALF := 1.5              # 3 m escort corridor

# ---------------------------------------------------------------- 2D helpers
static func seg_dist(p: Vector2, a: Vector2, b: Vector2) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	var u := 0.0 if l2 <= 0.0 else clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * u)

static func route_dist(p: Vector2) -> float:
	var best := INF
	for i in range(1, ROUTE.size()):
		best = minf(best, seg_dist(p, ROUTE[i - 1], ROUTE[i]))
	return best

## distance from route polyline to an axis-aligned rect (centre c, half extents h)
static func rect_route_gap(c: Vector2, h: Vector2) -> float:
	var best := INF
	var s := 0.0
	var total := route_length()
	while s <= total:
		var p := route_point(s)
		var q := Vector2(clampf(p.x, c.x - h.x, c.x + h.x), clampf(p.y, c.y - h.y, c.y + h.y))
		best = minf(best, p.distance_to(q))
		s += 0.25
	return best

static func route_length() -> float:
	var t := 0.0
	for i in range(1, ROUTE.size()):
		t += ROUTE[i].distance_to(ROUTE[i - 1])
	return t

static func route_point(s: float) -> Vector2:
	s = clampf(s, 0.0, route_length())
	for i in range(1, ROUTE.size()):
		var l := ROUTE[i].distance_to(ROUTE[i - 1])
		if s <= l or i == ROUTE.size() - 1:
			return ROUTE[i - 1].lerp(ROUTE[i], clampf(s / l, 0.0, 1.0))
		s -= l
	return ROUTE[ROUTE.size() - 1]

static func route_dir(s: float) -> Vector2:
	s = clampf(s, 0.0, route_length())
	for i in range(1, ROUTE.size()):
		var l := ROUTE[i].distance_to(ROUTE[i - 1])
		if s <= l or i == ROUTE.size() - 1:
			return (ROUTE[i] - ROUTE[i - 1]).normalized()
		s -= l
	return Vector2(0, -1)

## Blocks whose spec position lies on the route are nudged sideways (perpendicular to the route) until a clear gap of min_gap remains.
static func shifted_block(b: Vector2, min_gap: float = 2.0) -> Vector2:
	var c := b
	var gap := rect_route_gap(c, BLOCK_HALF)
	if gap >= min_gap:
		return c
	# find closest route point
	var best_s := 0.0
	var bd := INF
	var s := 0.0
	var total := route_length()
	while s <= total:
		var d := route_point(s).distance_to(c)
		if d < bd:
			bd = d
			best_s = s
		s += 0.25
	var t := route_dir(best_s)
	var nrm := Vector2(-t.y, t.x)
	var side := (c - route_point(best_s)).dot(nrm)
	if side < 0.0 or (side == 0.0 and nrm.x < 0.0):
		nrm = -nrm
	for i in 80:
		if gap >= min_gap:
			break
		c += nrm * 0.25
		gap = rect_route_gap(c, BLOCK_HALF)
	return Vector2(snappedf(c.x, 0.01), snappedf(c.y, 0.01))

static func v3(p: Vector2, y: float = 0.0) -> Vector3:
	return Vector3(p.x, y, p.y)
