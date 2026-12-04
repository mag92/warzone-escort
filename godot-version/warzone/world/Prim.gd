class_name Prim
extends RefCounted
## Tiny primitive-mesh helpers.

static func _mi(parent: Node, mesh: Mesh, mat: Material, pos: Vector3, rot: Vector3, shadow: bool = true) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	m.mesh = mesh
	m.material_override = mat
	m.position = pos
	m.rotation = rot
	if not shadow:
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(m)
	return m

static func box(parent: Node, pos: Vector3, size: Vector3, mat: Material, rot: Vector3 = Vector3.ZERO, shadow: bool = true) -> MeshInstance3D:
	var bm := BoxMesh.new()
	bm.size = size
	return _mi(parent, bm, mat, pos, rot, shadow)

static func cyl(parent: Node, pos: Vector3, radius: float, height: float, mat: Material, rot: Vector3 = Vector3.ZERO, segs: int = 16, shadow: bool = true) -> MeshInstance3D:
	var cm := CylinderMesh.new()
	cm.top_radius = radius
	cm.bottom_radius = radius
	cm.height = height
	cm.radial_segments = segs
	cm.rings = 1
	return _mi(parent, cm, mat, pos, rot, shadow)

static func sphere(parent: Node, pos: Vector3, radius: float, mat: Material, scale: Vector3 = Vector3.ONE, shadow: bool = true) -> MeshInstance3D:
	var sm := SphereMesh.new()
	sm.radius = radius
	sm.height = radius * 2.0
	sm.radial_segments = 12
	sm.rings = 6
	var m := _mi(parent, sm, mat, pos, Vector3.ZERO, shadow)
	m.scale = scale
	return m

## superellipsoid "pillow" (sandbags, cement-bag-like lumps). exponent < 1 -> boxier.
static func pillow_mesh(sx: float, sy: float, sz: float, e: float = 0.55, seg: int = 10, rings: int = 6) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var pts: Array = []
	for j in range(rings + 1):
		var th := -PI / 2.0 + PI * float(j) / rings
		var row: Array = []
		for i in range(seg + 1):
			var ph := TAU * float(i) / seg
			var ct := cos(th)
			var st_ := sin(th)
			var cp := cos(ph)
			var sp := sin(ph)
			var x := signf(cp) * pow(absf(cp), e) * signf(ct) * pow(absf(ct), e) * sx
			var z := signf(sp) * pow(absf(sp), e) * signf(ct) * pow(absf(ct), e) * sz
			var y := signf(st_) * pow(absf(st_), e) * sy
			row.append(Vector3(x, y, z))
		pts.append(row)
	for j in range(rings):
		for i in range(seg):
			var a: Vector3 = pts[j][i]
			var b: Vector3 = pts[j][i + 1]
			var c: Vector3 = pts[j + 1][i + 1]
			var d: Vector3 = pts[j + 1][i]
			st.add_vertex(a); st.add_vertex(c); st.add_vertex(b)
			st.add_vertex(a); st.add_vertex(d); st.add_vertex(c)
	st.generate_normals()
	return st.commit()
