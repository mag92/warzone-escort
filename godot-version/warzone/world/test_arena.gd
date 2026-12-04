extends Node3D
## worldLOL test harness: godot ... res://world/test_arena.tscn -- --cam=spawn --shot=name --frames=20 [--still] [--dressing=0]
var cams := {
	"spawn": [Vector3(-3.0, 2.3, 68.5), Vector3(-6.0, 1.6, 54.0), 65.0],
	"spawn_wide": [Vector3(0.0, 3.0, 69.5), Vector3(0.0, 1.5, 55.0), 80.0],
	"spawn_low": [Vector3(-2.0, 1.2, 66.0), Vector3(-6.0, 1.5, 50.0), 70.0],
	"route1": [Vector3(-6.0, 1.7, 50.0), Vector3(-9.0, 1.4, 38.0), 68.0],
	"route2": [Vector3(3.0, 1.7, 30.0), Vector3(-4.0, 1.4, 14.0), 68.0],
	"mid": [Vector3(-3.0, 2.2, 26.0), Vector3(8.0, 1.2, 8.0), 68.0],
	"mid2": [Vector3(-6.0, 2.2, -2.0), Vector3(8.0, 1.2, -16.0), 68.0],
	"breach": [Vector3(6.0, 1.9, -36.0), Vector3(0.0, 2.5, -62.0), 68.0],
	"convoy": [Vector3(4.0, 1.8, -44.0), Vector3(0.0, 3.0, -66.0), 62.0],
	"sun": [Vector3(0.0, 2.0, 0.0), Vector3(-30.0, 9.0, -31.0), 75.0],
	"firetest": [Vector3(-4.0, 1.6, 50.0), Vector3(-4.0, 3.0, 58.0), 60.0],
	"nest": [Vector3(-5.5, 1.6, 60.0), Vector3(-11.5, 0.7, 63.5), 62.0],
	"fire": [Vector3(9.0, 1.6, 62.5), Vector3(14.0, 1.0, 58.0), 62.0],
	"top": [Vector3(0, 70, 95), Vector3(0, 0, 10), 60.0],
	"top2": [Vector3(0, 50, 5), Vector3(0, 0, -45), 60.0],
	"door": [Vector3(-20.0, 1.7, 36.0), Vector3(-30.0, 1.8, 40.0), 62.0],
	"facade": [Vector3(0.0, 1.8, 20.0), Vector3(34.0, 9.0, 10.0), 62.0],
	"tram": [Vector3(15.0, 1.7, 48.0), Vector3(22.0, 1.5, 45.0), 62.0],
}
func _ready() -> void:
	var args := OS.get_cmdline_user_args()
	var cam_name := "spawn"
	var shot := "test"
	var frames := 20
	var arena: Arena = (load("res://world/Arena.tscn") as PackedScene).instantiate()
	for a in args:
		if a.begins_with("--cam="): cam_name = a.substr(6)
		elif a.begins_with("--shot="): shot = a.substr(7)
		elif a.begins_with("--frames="): frames = int(a.substr(9))
		elif a == "--still": arena.quality = "still"
		elif a == "--high": arena.quality = "high"
		elif a.begins_with("--dressing="): arena.dressing = a.substr(11) != "0"
	add_child(arena)
	if "--firetest" in args:
		ArenaFx.fire(arena, arena, Vector3(-4, 0.5, 58), 2.0, true)
	var cam := Camera3D.new()
	cam.name = "TestCam"
	cam.far = 600.0
	cam.near = 0.1
	var c: Array = cams.get(cam_name, cams["spawn"])
	var custom := ""
	for a in args:
		if a.begins_with("--from="): custom = a
	cam.fov = c[2]
	add_child(cam)
	cam.current = true
	cam.look_at_from_position(c[0], c[1], Vector3.UP)
	if arena.dressing and not arena.has_node("Visuals"):
		push_warning("no visuals")
	for i in frames:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var info := "draw=%d prims=%d objs=%d" % [RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME), RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_OBJECTS_IN_FRAME)]
	print("RENDER_INFO ", info)
	var img := get_viewport().get_texture().get_image()
	DirAccess.make_dir_recursive_absolute("user://shots")
	var path := "user://shots/%s.png" % shot
	img.save_png(path)
	print("SHOT ", ProjectSettings.globalize_path(path))
	get_tree().quit()
