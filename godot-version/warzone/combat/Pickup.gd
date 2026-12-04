class_name Pickup
extends Area3D
## Ammo cell / repair kit. Layer 5 (pickups), monitors layer 2 (Guardian).

signal collected(kind: String)

var kind: String = "ammo"
var used: bool = false
var _mesh: Node3D
var _t: float = 0.0


func setup(k: String, pos: Vector3) -> void:
	kind = k
	name = "Pickup_" + k
	add_to_group("pickups")
	collision_layer = Game.L_PICKUP
	collision_mask = Game.L_GUARDIAN
	monitoring = true
	monitorable = false
	var cs := CollisionShape3D.new()
	var sh := SphereShape3D.new()
	sh.radius = 1.4
	cs.shape = sh
	cs.position = Vector3(0, 0.8, 0)
	add_child(cs)
	_mesh = Node3D.new()
	_mesh.position = Vector3(0, 0.8, 0)
	add_child(_mesh)
	var mat := StandardMaterial3D.new()
	var col: Color = Color(1.0, 0.78, 0.15) if k == "ammo" else Color(0.2, 1.0, 0.45)
	mat.albedo_color = col
	mat.emission_enabled = true
	mat.emission = col
	mat.emission_energy_multiplier = 1.6
	var body := MeshInstance3D.new()
	if k == "ammo":
		var bm := BoxMesh.new()
		bm.size = Vector3(0.5, 0.32, 0.34)
		body.mesh = bm
	else:
		var bm2 := BoxMesh.new()
		bm2.size = Vector3(0.45, 0.45, 0.45)
		body.mesh = bm2
		var cross_a := MeshInstance3D.new()
		var cb := BoxMesh.new()
		cb.size = Vector3(0.52, 0.12, 0.12)
		cross_a.mesh = cb
		cross_a.material_override = _white()
		_mesh.add_child(cross_a)
		var cross_b := MeshInstance3D.new()
		var cb2 := BoxMesh.new()
		cb2.size = Vector3(0.12, 0.52, 0.12)
		cross_b.mesh = cb2
		cross_b.material_override = _white()
		_mesh.add_child(cross_b)
	body.material_override = mat
	_mesh.add_child(body)
	var light := OmniLight3D.new()
	light.light_color = col
	light.light_energy = 0.8
	light.omni_range = 3.5
	light.shadow_enabled = false
	_mesh.add_child(light)
	position = pos
	body_entered.connect(_on_body)


func _white() -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(1, 1, 1)
	m.emission_enabled = true
	m.emission = Color(1, 1, 1)
	m.emission_energy_multiplier = 1.0
	return m


func _on_body(b: Node3D) -> void:
	if used or not Game.is_playing():
		return
	if b == Game.player:
		collect()


func collect() -> void:
	if used:
		return
	used = true
	visible = false
	set_deferred("monitoring", false)
	if kind == "ammo":
		if Game.player != null and Game.player.has_method("add_reserve"):
			Game.player.call("add_reserve", 72)
		Game.toast.emit("Ammo cell: +72 reserve", 2.5)
	else:
		Game.heal(35, 35)
		Game.toast.emit("Repair kit: +35 HP to you and Rookie", 2.5)
	collected.emit(kind)


func _process(delta: float) -> void:
	_t += delta
	if _mesh != null and not used:
		_mesh.rotation.y = _t * 1.6
		_mesh.position.y = 0.8 + sin(_t * 2.2) * 0.09
