class_name Weapon
extends Node
## Hitscan rifle: spread (base + movement + bloom), recoil, magazine/reserve, reload.

signal fired
signal reload_started

const DAMAGE := 25
const RATE := 6.0
const MAG := 24
const START_RESERVE := 144
const RELOAD_TIME := 1.6
const RANGE := 160.0
const HEAD_MULT := 1.5

var mag: int = MAG
var reserve: int = START_RESERVE
var cooldown: float = 0.0
var bloom: float = 0.0
var reloading: bool = false
var reload_t: float = 0.0
var last_muzzle_blocked: bool = false
var aim_target: Object = null   # collider under the reticle (HUD colouring / bot)


func reset() -> void:
	mag = MAG
	reserve = START_RESERVE
	cooldown = 0.0
	bloom = 0.0
	reloading = false
	reload_t = 0.0
	_emit()


func add_reserve(n: int) -> void:
	reserve += n
	_emit()


func _emit() -> void:
	Game.ammo_changed.emit(mag, reserve)


func start_reload() -> bool:
	if reloading or mag >= MAG or reserve <= 0:
		return false
	reloading = true
	reload_t = 0.0
	reload_started.emit()
	return true


func update(delta: float) -> void:
	cooldown = maxf(0.0, cooldown - delta)
	bloom = maxf(0.0, bloom - delta * 0.05)
	if reloading:
		reload_t += delta
		if reload_t >= RELOAD_TIME:
			var take: int = mini(MAG - mag, reserve)
			mag += take
			reserve -= take
			reloading = false
			reload_t = 0.0
			_emit()


func can_fire() -> bool:
	return Game.is_playing() and not reloading and cooldown <= 0.0


## cam_origin/cam_dir: the camera ray through the reticle; muzzle: world muzzle position.
func try_fire(space: PhysicsDirectSpaceState3D, cam_origin: Vector3, cam_dir: Vector3, muzzle: Vector3, speed: float) -> bool:
	if not can_fire():
		return false
	if mag <= 0:
		start_reload()
		return false
	var spread: float = 0.0035 + minf(0.012, speed * 0.0016) + bloom
	var a: float = Game.rng.randf() * TAU
	var r: float = sqrt(Game.rng.randf()) * spread
	var dir: Vector3 = cam_dir.normalized()
	var side: Vector3 = dir.cross(Vector3.UP)
	if side.length_squared() < 1e-6:
		side = Vector3.RIGHT
	side = side.normalized()
	var upv: Vector3 = side.cross(dir).normalized()
	dir = (dir + side * (cos(a) * r) + upv * (sin(a) * r)).normalized()
	var mask: int = Game.L_WORLD | Game.L_HOSTILE
	var q := PhysicsRayQueryParameters3D.create(cam_origin, cam_origin + dir * RANGE, mask)
	var hit: Dictionary = space.intersect_ray(q)
	var target: Vector3 = cam_origin + dir * RANGE
	if not hit.is_empty():
		target = hit["position"]
	# the muzzle can be behind a corner: re-trace from the muzzle to the aim point
	var mdist: float = muzzle.distance_to(target)
	last_muzzle_blocked = false
	if mdist > 1.0:
		var q2 := PhysicsRayQueryParameters3D.create(muzzle, muzzle + (target - muzzle) / mdist * (mdist + 0.3), mask)
		var h2: Dictionary = space.intersect_ray(q2)
		if not h2.is_empty() and (hit.is_empty() or h2["collider"] != hit["collider"]):
			var p2: Vector3 = h2["position"]
			if muzzle.distance_to(p2) < mdist - 0.35:
				hit = h2
				target = p2
				last_muzzle_blocked = true
	mag -= 1
	cooldown = 1.0 / RATE
	bloom = minf(0.02, bloom + 0.0035)
	Game.shots += 1
	var fx: Fx = Game.fx as Fx
	if fx != null:
		fx.muzzle_flash(muzzle)
		fx.tracer(muzzle, target)
	if not hit.is_empty():
		var col: Object = hit["collider"]
		var normal: Vector3 = hit["normal"]
		if col != null and col.has_method("take_hit"):
			var dmg: int = DAMAGE
			var is_head: bool = false
			if col is Node3D and (col as Node3D).has_meta("height"):
				var rel: float = target.y - (col as Node3D).global_position.y
				if rel > float((col as Node3D).get_meta("height")) - 0.32:
					is_head = true
					dmg = int(round(DAMAGE * HEAD_MULT))
			var dealt: int = int(col.call("take_hit", dmg, target))
			if dealt > 0:
				Game.last_hit_kind = "head" if is_head else "hit"
				var dead_flag: Variant = col.get("dead")
				if dead_flag != null and dead_flag == true:
					Game.last_hit_kind = "kill"
			else:
				Game.last_hit_kind = "deflect"
			Game.confirm_hit()
			if fx != null:
				fx.impact(target, normal, "spark")
		elif fx != null:
			fx.impact(target, normal, "dust")
	if mag <= 0 and reserve > 0:
		start_reload()
	_emit()
	fired.emit()
	return true
