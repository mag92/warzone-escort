extends SceneTree
## Loads every .gd / .tscn under res:// (except hidden dirs) so parse errors surface.  godot --headless --path <proj> --script res://qa/check_all.gd

var _fails: int = 0


func _initialize() -> void:
	for dir in ["autoload", "actors", "combat", "ui", "main", "qa"]:
		_scan("res://" + dir)
	print("CHECK_ALL done, failures=%d" % _fails)
	quit(1 if _fails > 0 else 0)


func _scan(path: String) -> void:
	for f in DirAccess.get_files_at(path):
		if (f.ends_with(".gd") or f.ends_with(".tscn")) and f != "check_all.gd" and f != "verify_art.gd":
			var p: String = path + "/" + f
			var r: Resource = ResourceLoader.load(p, "", ResourceLoader.CACHE_MODE_IGNORE)
			if r == null:
				_fails += 1
				print("FAIL ", p)
			else:
				print("ok   ", p)
	for d in DirAccess.get_directories_at(path):
		_scan(path + "/" + d)
