class_name HitProxy
extends StaticBody3D
## Collider that forwards shots to an owning actor (boss shell / battery). Layer: hostiles/boss.

var actor: Object = null
var part: String = "shell"


func take_hit(dmg: int, point: Vector3) -> int:
	if actor != null and actor.has_method("proxy_hit"):
		return int(actor.call("proxy_hit", part, dmg, point))
	return 0
