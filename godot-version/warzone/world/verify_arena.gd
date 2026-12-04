extends SceneTree
## Headless logic check: godot --headless --path . --script res://world/verify_arena.gd
func _init() -> void:
	var a: Arena = (load("res://world/Arena.tscn") as PackedScene).instantiate()
	a.quality = "still"
	root.add_child(a)
	await physics_frame
	await physics_frame
	var fails := 0
	var route := a.get_route()
	var space := root.get_world_3d().direct_space_state
	print("route=", route.size(), " doors=", a.get_door_positions().size(), " cover=", a.get_cover_points().size())
	# 1) corridor clear: capsule-ish cylinder r=0.4 along the polyline, lateral offsets +-1.5
	var sh := CylinderShape3D.new()
	sh.radius = 0.4
	sh.height = 1.6
	var hits := 0
	var total := 0
	for i in range(1, route.size()):
		var seg := route[i] - route[i - 1]
		var dir := seg.normalized()
		var nrm := Vector3(-dir.z, 0, dir.x)
		var len := seg.length()
		var t := 0.0
		while t <= len:
			for off in [-1.5, 0.0, 1.5]:
				var p: Vector3 = route[i - 1] + dir * t + nrm * off + Vector3(0, 0.9, 0)
				var q := PhysicsShapeQueryParameters3D.new()
				q.shape = sh
				q.transform = Transform3D(Basis.IDENTITY, p)
				q.collision_mask = 1
				total += 1
				if space.intersect_shape(q, 1).size() > 0:
					hits += 1
					if hits < 6:
						print("  corridor blocked at ", p)
			t += 0.5
	print("corridor samples=", total, " blocked=", hits)
	if hits > 0: fails += 1
	# 2) doors + spawn + beacon + pickups free of colliders
	var pts: Array = []
	for d in a.get_door_positions(): pts.append(["door", d])
	pts.append(["player", a.get_spawn_position("player")])
	pts.append(["rookie", a.get_spawn_position("rookie")])
	pts.append(["beacon", a.get_beacon_position()])
	pts.append(["loader", a.get_loader_position()])
	for k in ["ammo", "kit"]:
		for p in a.get_pickup_points(k): pts.append([k, p])
	for e in pts:
		var q := PhysicsShapeQueryParameters3D.new()
		q.shape = sh
		q.transform = Transform3D(Basis.IDENTITY, e[1] + Vector3(0, 0.9, 0))
		q.collision_mask = 1
		var n := space.intersect_shape(q, 1).size()
		print("  ", e[0], " ", e[1], " blocked=", n)
		if n > 0: fails += 1
	# 3) cover points free + reachable-ish (not in collider)
	var cb := 0
	for p in a.get_cover_points():
		var q := PhysicsShapeQueryParameters3D.new()
		q.shape = sh
		q.transform = Transform3D(Basis.IDENTITY, p + Vector3(0, 0.9, 0))
		q.collision_mask = 1
		if space.intersect_shape(q, 1).size() > 0: cb += 1
	print("cover blocked=", cb, "/", a.get_cover_points().size())
	if cb > 0: fails += 1
	# 4) rays: ground, wall, block, tram, beacon trigger layer
	var rq := PhysicsRayQueryParameters3D.create(Vector3(0, 5, 0), Vector3(0, -5, 0))
	rq.collision_mask = 1
	print("ray ground: ", space.intersect_ray(rq).has("position"))
	rq = PhysicsRayQueryParameters3D.create(Vector3(0, 1, 0), Vector3(60, 1, 0))
	rq.collision_mask = 1
	var h := space.intersect_ray(rq)
	print("ray +x hits wall at ", h.get("position", null))
	rq = PhysicsRayQueryParameters3D.create(Vector3(9, 0.6, 40), Vector3(9, 0.6, 20))
	rq.collision_mask = 1
	print("ray block(9,33): ", space.intersect_ray(rq).get("position", null))
	rq = PhysicsRayQueryParameters3D.create(Vector3(22, 1.5, 55), Vector3(22, 1.5, 35))
	rq.collision_mask = 1
	print("ray tram(22,45): ", space.intersect_ray(rq).get("position", null))
	var trig := a.get_node("Beacon/Trigger") as Area3D
	print("trigger layer=", trig.collision_layer, " mask=", trig.collision_mask, " monitoring=", trig.monitoring)
	print("body layer=", a.get_world_body().collision_layer, " shapes=", a.get_world_body().get_child_count())
	print("stats ", a.stats)
	print("VERIFY ", "PASS" if fails == 0 else "FAIL(%d)" % fails)
	quit(1 if fails > 0 else 0)
