class_name PropLib
extends RefCounted
## GLB prop templates (extracted mesh parts) + batched placement through MMBatch.

const DIR := "res://assets/models/props/"

# file, pick (regex on node name; "" = everything), anchor (regex node used for XZ centring), scale, rx/ry (radians),
# ground (min y -> 0), small (no shadow casting), glow (regex of node names rendered as emissive lamps)
const MODELS := {
	"barrel_red": {"file": "Barrel_01", "small": false},
	"barrel_blue": {"file": "barrel_03"},
	"barrel_stove": {"file": "barrel_stove"},
	"cement_bag": {"file": "cement_bag", "small": true},
	"barrier_a": {"file": "concrete_road_barrier"},
	"barrier_b": {"file": "concrete_road_barrier_02"},
	"car": {"file": "covered_car"},
	"floodlight": {"file": "flood_lights", "pick": "^flood_lights_standing_double_c_", "glow": "_light_0", "scale": 2.0},
	"hand_truck": {"file": "hand_truck", "small": true},
	"jerry_red": {"file": "metal_jerrycan", "small": true},
	"jerry_green": {"file": "metal_jerrycan_green", "small": true},
	"medbox": {"file": "medical_box", "small": true},
	"trash_can": {"file": "metal_trash_can", "pick": "^metal_trash_can(_handle_left|_handle_right)?$", "small": true},
	"trash_can_r": {"file": "metal_trash_can", "pick": "^metal_trash_can_rust(_handle_left|_handle_right)?$", "small": true},
	"fence2": {"file": "modular_chainlink_fence", "pick": "^modular_chainlink_fence_double$"},
	"fence_post": {"file": "modular_chainlink_fence", "pick": "^modular_chainlink_post_middle$|^modular_chainlink_fence_post$"},
	"pole": {"file": "modular_electricity_poles", "pick": "^preset_03_", "anchor": "^preset_03_pole$"},
	"crate_old": {"file": "old_military_crate", "pick": "_a$"},
	"crate_wood": {"file": "wooden_military_crate"},
	"tyre": {"file": "old_tyre", "small": true},
	"tyre_flat": {"file": "old_tyre", "rx": PI / 2, "small": true},
	"wheel": {"file": "old_tyre", "ry": PI / 2, "scale": 2.0, "ground": false},
	"rim_flat": {"file": "rusted_wheel_rim_01", "rx": PI / 2, "small": true},
	"generator": {"file": "portable_generator"},
	"propane": {"file": "propane_tank", "small": true},
	"radio": {"file": "vintage_radio_transceiver", "small": true},
	"shutter": {"file": "rollershutter_door"},
	"lamp": {"file": "street_lamp_01", "scale": 1.3},
	"trashbag": {"file": "trashbag", "small": true},
	"ammo_can": {"file": "ammo_box", "small": true},
	"iron_gate": {"file": "large_iron_gate"},
}

var _tpl: Dictionary = {}
var batch := MMBatch.new()
var instances := 0

static func _node_xf(node: Node, root: Node) -> Transform3D:
	var tr := Transform3D.IDENTITY
	var p: Node = node
	while p != null and p != root:
		if p is Node3D:
			tr = (p as Node3D).transform * tr
		p = p.get_parent()
	return tr

func has(name: String) -> bool:
	return _template(name) != null

func _template(name: String) -> Variant:
	if _tpl.has(name):
		return _tpl[name]
	var cfg: Dictionary = MODELS.get(name, {})
	if cfg.is_empty():
		_tpl[name] = null
		return null
	var ps := load(DIR + cfg["file"] + ".glb") as PackedScene
	if ps == null:
		push_warning("PropLib: missing glb " + name)
		_tpl[name] = null
		return null
	var root := ps.instantiate()
	var pick_re: RegEx = null
	if cfg.get("pick", "") != "":
		pick_re = RegEx.create_from_string(cfg["pick"])
	var glow_re: RegEx = null
	if cfg.get("glow", "") != "":
		glow_re = RegEx.create_from_string(cfg["glow"])
	var parts: Array = []
	var stack: Array = [root]
	var anchor_re: RegEx = RegEx.create_from_string(cfg["anchor"]) if cfg.get("anchor", "") != "" else null
	var anchor_aabb := AABB()
	var has_anchor := false
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		for ch in n.get_children():
			stack.push_back(ch)
		if not (n is MeshInstance3D):
			continue
		var mi := n as MeshInstance3D
		if mi.mesh == null:
			continue
		if pick_re != null and pick_re.search(String(mi.name)) == null:
			continue
		var xf := _node_xf(mi, root)
		var is_glow := glow_re != null and glow_re.search(String(mi.name)) != null
		parts.append({"mesh": mi.mesh, "xf": xf, "glow": is_glow})
		if anchor_re != null and anchor_re.search(String(mi.name)) != null:
			anchor_aabb = xf * mi.mesh.get_aabb()
			has_anchor = true
	root.free()
	if parts.is_empty():
		_tpl[name] = null
		return null
	var s: float = cfg.get("scale", 1.0)
	var base := Basis.from_euler(Vector3(cfg.get("rx", 0.0), cfg.get("ry", 0.0), 0.0)) * Basis.from_scale(Vector3(s, s, s))
	var bb := AABB()
	var first := true
	for p in parts:
		var a: AABB = (Transform3D(base, Vector3.ZERO) * p["xf"]) * (p["mesh"] as Mesh).get_aabb()
		bb = a if first else bb.merge(a)
		first = false
	var centre := bb.get_center()
	if has_anchor:
		centre = (Transform3D(base, Vector3.ZERO) * anchor_aabb).get_center()
	var shift := Vector3(-centre.x, 0.0, -centre.z)
	if cfg.get("ground", true):
		shift.y = -bb.position.y
	else:
		shift.y = -centre.y
	for p in parts:
		p["xf"] = Transform3D(base, shift) * p["xf"]
	var t := {"parts": parts, "small": cfg.get("small", false), "size": bb.size, "cfg": cfg}
	_tpl[name] = t
	return t

func size_of(name: String) -> Vector3:
	var t = _template(name)
	return t["size"] if t != null else Vector3.ONE

static var _glow_mat: StandardMaterial3D = null
static func _lamp_mat() -> StandardMaterial3D:
	if _glow_mat == null:
		_glow_mat = StandardMaterial3D.new()
		_glow_mat.albedo_color = Color(0.85, 0.93, 1.0)
		_glow_mat.emission_enabled = true
		_glow_mat.emission = Color(0.8, 0.9, 1.0)
		_glow_mat.emission_energy_multiplier = 6.0
	return _glow_mat

## Place a template. yaw about Y; optional extra tilt (rx/rz); lift y; scale.
func add(name: String, x: float, z: float, yaw: float = 0.0, scale: float = 1.0, y: float = 0.0, tilt: Vector3 = Vector3.ZERO, color: Color = Color.WHITE) -> bool:
	var t = _template(name)
	if t == null:
		return false
	var b := Basis.from_euler(Vector3(tilt.x, yaw, tilt.z)) * Basis.from_scale(Vector3(scale, scale, scale))
	var inst := Transform3D(b, Vector3(x, y, z))
	for p in t["parts"]:
		batch.add(p["mesh"], inst * p["xf"], _lamp_mat() if p["glow"] else null, not t["small"])
	instances += 1
	return true

func flush(parent: Node3D) -> int:
	return batch.flush(parent, "props")
