class_name Bolts
extends Node3D
## Raider projectiles: pooled glowing bolts, swept by ray query each physics tick (world + guardian + rookie).

const POOL := 28
const SPEED := 26.0
const LIFE := 3.2
const DAMAGE := 8

var _items: Array[Dictionary] = []
var _next: int = 0
var damage_scale: float = 1.0


func _ready() -> void:
	name = "Bolts"
	var core := StandardMaterial3D.new()
	core.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	core.albedo_color = Color(1.0, 0.94, 0.7)
	var halo := StandardMaterial3D.new()
	halo.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	halo.albedo_color = Color(1.0, 0.45, 0.08, 0.5)
	halo.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	halo.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	halo.cull_mode = BaseMaterial3D.CULL_DISABLED
	var cs := SphereMesh.new()
	cs.radius = 0.07
	cs.height = 0.14
	cs.radial_segments = 8
	cs.rings = 4
	var hs := SphereMesh.new()
	hs.radius = 0.2
	hs.height = 0.4
	hs.radial_segments = 8
	hs.rings = 4
	for i in POOL:
		var root := Node3D.new()
		var c := MeshInstance3D.new()
		c.mesh = cs
		c.material_override = core
		c.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var h := MeshInstance3D.new()
		h.mesh = hs
		h.material_override = halo
		h.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(c)
		root.add_child(h)
		root.scale = Vector3(1, 1, 2.6)
		root.visible = false
		add_child(root)
		_items.append({"node": root, "on": false, "pos": Vector3.ZERO, "vel": Vector3.ZERO, "age": 0.0, "src": null})


func fire(from: Vector3, dir: Vector3, source: Object = null) -> void:
	var b: Dictionary = _items[_next]
	_next = (_next + 1) % POOL
	b["on"] = true
	b["pos"] = from
	b["vel"] = dir.normalized() * SPEED
	b["age"] = 0.0
	b["src"] = source
	var n: Node3D = b["node"]
	n.visible = true
	n.global_position = from
	n.look_at(from + dir, Vector3.UP if absf(dir.y) < 0.95 else Vector3.RIGHT)


func clear() -> void:
	for b in _items:
		b["on"] = false
		(b["node"] as Node3D).visible = false


func active_count() -> int:
	var c: int = 0
	for b in _items:
		if b["on"]:
			c += 1
	return c


func _physics_process(delta: float) -> void:
	var space: PhysicsDirectSpaceState3D = get_world_3d().direct_space_state
	for b in _items:
		if not b["on"]:
			continue
		b["age"] = float(b["age"]) + delta
		var pos: Vector3 = b["pos"]
		var vel: Vector3 = b["vel"]
		var end: Vector3 = pos + vel * delta
		var q := PhysicsRayQueryParameters3D.create(pos, end, Game.L_WORLD | Game.L_GUARDIAN | Game.L_ROOKIE)
		var hit: Dictionary = space.intersect_ray(q)
		var node: Node3D = b["node"]
		if not hit.is_empty():
			var col: Object = hit["collider"]
			var p: Vector3 = hit["position"]
			if col != null and col.has_method("hurt"):
				col.call("hurt", int(round(DAMAGE * damage_scale)), b["src"])
			if Game.fx != null:
				Game.fx.impact(p, hit["normal"], "dust" if col is StaticBody3D else "spark")
			b["on"] = false
			node.visible = false
			continue
		b["pos"] = end
		node.global_position = end
		if float(b["age"]) > LIFE or absf(end.x) > 50.0 or absf(end.z) > 90.0 or end.y < -5.0:
			b["on"] = false
			node.visible = false
