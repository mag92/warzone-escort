extends Node
## Character factory (autoload "Characters").

const KINDS: Array[String] = ["guardian", "rookie", "raider_a", "raider_b"]


## Returns an unparented wrapper facing -Z, origin at the soles. Uses assets/characters/<kind>.glb when it exists.
func spawn(kind: String) -> Node3D:
	var k: String = kind if kind in KINDS else "raider_a"
	var v := CharacterVisual.new()
	v.setup(k)
	return v


func glb_available(kind: String) -> bool:
	return ResourceLoader.exists("res://assets/characters/%s.glb" % kind)
