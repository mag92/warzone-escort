class_name Route
extends RefCounted
## Polyline helper over the Arena route (world-space points).

var pts: PackedVector3Array = PackedVector3Array()
var cum: PackedFloat32Array = PackedFloat32Array()
var total: float = 0.0


func _init(points: PackedVector3Array = PackedVector3Array()) -> void:
	pts = points
	cum = PackedFloat32Array()
	cum.append(0.0)
	for i in range(1, pts.size()):
		cum.append(cum[i - 1] + pts[i].distance_to(pts[i - 1]))
	total = cum[cum.size() - 1] if cum.size() > 0 else 0.0


func _seg(s: float) -> int:
	var i: int = 1
	while i < pts.size() - 1 and cum[i] < s:
		i += 1
	return i


func point_at(s: float) -> Vector3:
	if pts.size() < 2:
		return pts[0] if pts.size() == 1 else Vector3.ZERO
	s = clampf(s, 0.0, total)
	var i: int = _seg(s)
	var l: float = cum[i] - cum[i - 1]
	var t: float = (s - cum[i - 1]) / l if l > 0.0001 else 0.0
	return pts[i - 1].lerp(pts[i], t)


func dir_at(s: float) -> Vector3:
	if pts.size() < 2:
		return Vector3(0, 0, -1)
	var i: int = _seg(clampf(s, 0.0, total))
	var d: Vector3 = pts[i] - pts[i - 1]
	d.y = 0.0
	return d.normalized() if d.length() > 0.0001 else Vector3(0, 0, -1)


## returns {"s": distance along route, "dist": lateral distance} for the nearest point on the polyline
func project(p: Vector3) -> Dictionary:
	var best_s: float = 0.0
	var best_d: float = INF
	for i in range(1, pts.size()):
		var a: Vector3 = pts[i - 1]
		var b: Vector3 = pts[i]
		var ab: Vector3 = b - a
		ab.y = 0.0
		var ap: Vector3 = p - a
		ap.y = 0.0
		var l2: float = ab.length_squared()
		var t: float = clampf(ap.dot(ab) / l2, 0.0, 1.0) if l2 > 0.0001 else 0.0
		var q: Vector3 = a + ab * t
		var d: float = Vector2(p.x - q.x, p.z - q.z).length()
		if d < best_d:
			best_d = d
			best_s = cum[i - 1] + t * sqrt(l2)
	return {"s": best_s, "dist": best_d}
