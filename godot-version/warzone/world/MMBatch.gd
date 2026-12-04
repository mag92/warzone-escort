class_name MMBatch
extends RefCounted
## Collects instances (mesh, material override, transform, colour) and emits MultiMeshInstance3D nodes grouped by
## (mesh, material, chunk, shadow flag) so frustum culling works per chunk.

var _groups: Dictionary = {}
var chunk_size := 36.0
var tris := 0

func add(mesh: Mesh, xf: Transform3D, mat: Material = null, cast_shadow: bool = true, color: Color = Color(1, 1, 1, 1), use_color: bool = false, chunk_key: String = "") -> void:
	if chunk_key == "":
		var c := Vector2i(floori((xf.origin.x + 40.0) / chunk_size), floori((xf.origin.z + 80.0) / chunk_size))
		chunk_key = "%d,%d" % [c.x, c.y]
	var key := "%d|%d|%s|%d|%d" % [mesh.get_instance_id(), mat.get_instance_id() if mat else 0, chunk_key, int(cast_shadow), int(use_color)]
	var g: Dictionary = _groups.get(key, {})
	if g.is_empty():
		g = {"mesh": mesh, "mat": mat, "shadow": cast_shadow, "use_color": use_color, "xf": [], "col": []}
		_groups[key] = g
	g["xf"].append(xf)
	g["col"].append(color)
	tris += _mesh_tris(mesh)

static var _tri_cache: Dictionary = {}
static func _mesh_tris(mesh: Mesh) -> int:
	var id := mesh.get_instance_id()
	if _tri_cache.has(id):
		return _tri_cache[id]
	var t := 0
	for s in mesh.get_surface_count():
		var arr := mesh.surface_get_arrays(s)
		var idx = arr[Mesh.ARRAY_INDEX]
		t += (idx.size() / 3) if idx != null else (arr[Mesh.ARRAY_VERTEX].size() / 3)
	_tri_cache[id] = t
	return t

func flush(parent: Node3D, name_prefix: String = "mm", visibility_end: float = 0.0) -> int:
	var n := 0
	for key in _groups:
		var g: Dictionary = _groups[key]
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_colors = g["use_color"]
		mm.mesh = g["mesh"]
		var xfs: Array = g["xf"]
		mm.instance_count = xfs.size()
		for i in xfs.size():
			mm.set_instance_transform(i, xfs[i])
			if g["use_color"]:
				mm.set_instance_color(i, g["col"][i])
		var inst := MultiMeshInstance3D.new()
		inst.name = "%s_%d" % [name_prefix, n]
		inst.multimesh = mm
		if g["mat"] != null:
			inst.material_override = g["mat"]
		inst.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if g["shadow"] else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if visibility_end > 0.0:
			inst.visibility_range_end = visibility_end
		parent.add_child(inst)
		n += 1
	_groups.clear()
	return n
