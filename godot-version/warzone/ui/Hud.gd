class_name Hud
extends CanvasLayer
## HUD: objective, both vitals, ammo, hold/threat, Rookie direction, hit marker, damage vignette, minimap, start/win/lose cards.
## Drawn in a 1280x720 virtual space (stretch mode canvas_items).

const W := 1280.0
const H := 720.0
const MAP := 176.0
const MAP_SPAN := 72.0   # metres covered by the minimap square
const ACCENT := Color(0.25, 0.9, 1.0)
const AMBER := Color(1.0, 0.72, 0.15)
const RED := Color(1.0, 0.28, 0.2)
const GREEN := Color(0.4, 1.0, 0.5)
const PANEL := Color(0.03, 0.05, 0.07, 0.62)

var player_hp: int = 100
var rookie_hp: int = 100
var ammo_loaded: int = 24
var ammo_reserve: int = 144
var held: bool = false
var threatened: bool = false
var waypoint: int = 0
var show_hud: bool = true
var force_hit_marker: bool = false   # QA stills

var _root: Control
var _draw_ctl: Control
var _mini: Control
var _vignette: TextureRect
var _card: Control
var _panel: Panel
var _card_title: Label
var _card_sub: Label
var _card_body: Label
var _card_prompt: Label
var _font: Font
var _hit_t: float = 0.0
var _hit_kind: String = "hit"
var _dmg: float = 0.0
var _flash: float = 0.0
var _warn_text: String = ""
var _warn_t: float = 0.0
var _toast_text: String = ""
var _toast_t: float = 0.0
var _prev_player_hp: int = 100
var _prev_rookie_hp: int = 100
var _time: float = 0.0


func _ready() -> void:
	layer = 10
	name = "Hud"
	_font = ThemeDB.fallback_font
	_root = Control.new()
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_root)
	# damage vignette
	var grad := Gradient.new()
	grad.offsets = PackedFloat32Array([0.0, 0.55, 1.0])
	grad.colors = PackedColorArray([Color(0.8, 0.0, 0.0, 0.0), Color(0.8, 0.0, 0.0, 0.0), Color(0.85, 0.0, 0.0, 0.85)])
	var gt := GradientTexture2D.new()
	gt.gradient = grad
	gt.fill = GradientTexture2D.FILL_RADIAL
	gt.fill_from = Vector2(0.5, 0.5)
	gt.fill_to = Vector2(1.0, 0.5)
	gt.width = 256
	gt.height = 256
	_vignette = TextureRect.new()
	_vignette.texture = gt
	_vignette.set_anchors_preset(Control.PRESET_FULL_RECT)
	_vignette.stretch_mode = TextureRect.STRETCH_SCALE
	_vignette.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_vignette.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_vignette.modulate.a = 0.0
	_root.add_child(_vignette)
	_draw_ctl = Control.new()
	_draw_ctl.set_anchors_preset(Control.PRESET_FULL_RECT)
	_draw_ctl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_draw_ctl.draw.connect(_on_draw)
	_root.add_child(_draw_ctl)
	_mini = Control.new()
	_mini.position = Vector2(W - MAP - 24.0, 24.0)
	_mini.size = Vector2(MAP, MAP)
	_mini.clip_contents = true
	_mini.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_mini.draw.connect(_on_draw_mini)
	_root.add_child(_mini)
	_build_card()
	Game.vitals_changed.connect(_on_vitals)
	Game.ammo_changed.connect(_on_ammo)
	Game.escort_changed.connect(_on_escort)
	Game.hit_confirmed.connect(_on_hit)
	Game.player_damaged.connect(_on_damaged)
	Game.rookie_damaged.connect(_on_damaged)
	Game.phase_changed.connect(_on_phase)
	Game.toast.connect(_on_toast)
	Game.warning.connect(_on_warning)
	_on_phase(Game.phase)


# ------------------------------------------------------------------ signals
func _on_vitals(p: int, r: int) -> void:
	player_hp = p
	rookie_hp = r
	_prev_player_hp = p
	_prev_rookie_hp = r


func _on_ammo(l: int, r: int) -> void:
	ammo_loaded = l
	ammo_reserve = r


func _on_escort(h: bool, t: bool, w: int) -> void:
	held = h
	threatened = t
	waypoint = w


func _on_hit() -> void:
	_hit_t = 0.22
	_hit_kind = Game.last_hit_kind


func _on_damaged() -> void:
	_dmg = minf(1.0, _dmg + 0.5)


func _on_toast(text: String, secs: float) -> void:
	_toast_text = text
	_toast_t = secs


func _on_warning(text: String, _door: int) -> void:
	_warn_text = text
	_warn_t = 2.6


func _layout_card(start: bool) -> void:
	if start:
		_panel.position = Vector2(W * 0.5 - 360.0, H * 0.5 - 175.0)
		_panel.size = Vector2(720.0, 350.0)
		_card_title.position = Vector2(0, 26)
		_card_title.add_theme_font_size_override("font_size", 56)
		_card_sub.position = Vector2(30, 112)
		_card_body.position = Vector2(30, 180)
		_card_prompt.position = Vector2(0, 298)
	else:
		# end cards sit high so the staged scene (convoy / fallen Guardian) stays visible
		_panel.position = Vector2(W * 0.5 - 330.0, 84.0)
		_panel.size = Vector2(660.0, 226.0)
		_card_title.position = Vector2(0, 12)
		_card_title.add_theme_font_size_override("font_size", 44)
		_card_sub.position = Vector2(24, 76)
		_card_body.position = Vector2(24, 128)
		_card_prompt.position = Vector2(0, 182)
	_card_title.size.x = _panel.size.x
	_card_prompt.size.x = _panel.size.x
	_card_sub.size.x = _panel.size.x - 48.0
	_card_body.size.x = _panel.size.x - 48.0


func _on_phase(p: String) -> void:
	_card.visible = p != "playing"
	_layout_card(p == "start")
	match p:
		"start":
			_card_title.text = "WARZONE: ESCORT"
			_card_title.add_theme_color_override("font_color", ACCENT)
			_card_sub.text = "Dusk. The Rookie carries the convoy's ignition cell.\nGet him to the beacon alive."
			_card_body.text = "WASD move     Mouse aim     LMB fire     R reload\nShift sprint     Q hold / advance Rookie\n\nRaiders come through the flank doors. Shield the Rookie, break the Signal Loader\nby shooting its battery only while the shutters are open."
			_card_prompt.text = "PRESS ENTER TO DEPLOY"
		"win":
			_card_title.text = "CONVOY REACHED"
			_card_title.add_theme_color_override("font_color", GREEN)
			_card_sub.text = Game.outcome_reason
			var acc: int = int(round(100.0 * float(Game.hits) / float(maxi(1, Game.shots))))
			_card_body.text = "Time %s     Raiders down %d     Accuracy %d%%\nGuardian %d     Rookie %d" % [_mmss(Game.match_time), Game.kills, acc, player_hp, rookie_hp]
			_card_prompt.text = "PRESS ENTER TO RUN IT AGAIN"
		"lose":
			_card_title.text = "MISSION FAILED"
			_card_title.add_theme_color_override("font_color", RED)
			_card_sub.text = Game.outcome_reason
			_card_body.text = "Time %s     Raiders down %d" % [_mmss(Game.match_time), Game.kills]
			_card_prompt.text = "PRESS ENTER TO RETRY"


func _mmss(t: float) -> String:
	return "%d:%02d" % [int(t) / 60, int(t) % 60]


func _build_card() -> void:
	_card = Control.new()
	_card.set_anchors_preset(Control.PRESET_FULL_RECT)
	_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_card)
	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0, 0, 0, 0.3)
	dim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_card.add_child(dim)
	var panel := Panel.new()
	_panel = panel
	panel.position = Vector2(W * 0.5 - 360.0, H * 0.5 - 175.0)
	panel.size = Vector2(720.0, 350.0)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.03, 0.05, 0.08, 0.84)
	sb.border_color = ACCENT
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(6)
	panel.add_theme_stylebox_override("panel", sb)
	_card.add_child(panel)
	_card_title = _label(panel, Vector2(0, 26), 56, ACCENT, 720.0)
	_card_sub = _label(panel, Vector2(30, 112), 20, Color(0.92, 0.95, 1.0), 660.0)
	_card_body = _label(panel, Vector2(30, 180), 17, Color(0.75, 0.82, 0.9), 660.0)
	_card_prompt = _label(panel, Vector2(0, 298), 22, AMBER, 720.0)


func _label(parent: Control, pos: Vector2, size: int, col: Color, width: float) -> Label:
	var l := Label.new()
	l.position = pos
	l.size = Vector2(width, size * 1.4)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", col)
	l.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.9))
	l.add_theme_constant_override("outline_size", 4)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(l)
	return l


# ------------------------------------------------------------------ per frame
func _process(delta: float) -> void:
	_time += delta
	_hit_t = maxf(0.0, _hit_t - delta)
	_dmg = maxf(0.0, _dmg - delta * 0.8)
	_warn_t = maxf(0.0, _warn_t - delta)
	_toast_t = maxf(0.0, _toast_t - delta)
	var low: float = 0.0
	if player_hp < 35:
		low = (35.0 - float(player_hp)) / 35.0 * 0.45
	_vignette.modulate.a = clampf(maxf(_dmg * 0.85, low), 0.0, 1.0)
	_root.visible = show_hud
	_card_prompt.modulate.a = 0.55 + 0.45 * sin(_time * 4.0)
	_draw_ctl.queue_redraw()
	_mini.queue_redraw()


# ------------------------------------------------------------------ drawing helpers
func _t(c: Control, pos: Vector2, text: String, size: int, col: Color, align: int = 0, width: float = 600.0) -> void:
	var p: Vector2 = pos
	var ha: HorizontalAlignment = HORIZONTAL_ALIGNMENT_LEFT
	if align == 1:
		p.x -= width * 0.5
		ha = HORIZONTAL_ALIGNMENT_CENTER
	elif align == 2:
		p.x -= width
		ha = HORIZONTAL_ALIGNMENT_RIGHT
	c.draw_string(_font, p + Vector2(1.5, 1.5), text, ha, width, size, Color(0, 0, 0, 0.85))
	c.draw_string(_font, p, text, ha, width, size, col)


func _bar(c: Control, pos: Vector2, size: Vector2, frac: float, col: Color) -> void:
	c.draw_rect(Rect2(pos, size), Color(0, 0, 0, 0.6))
	c.draw_rect(Rect2(pos + Vector2(2, 2), Vector2(maxf(0.0, (size.x - 4.0) * clampf(frac, 0.0, 1.0)), size.y - 4.0)), col)
	c.draw_rect(Rect2(pos, size), Color(1, 1, 1, 0.35), false, 1.0)


func _on_draw() -> void:
	var c: Control = _draw_ctl
	if Game.phase == "start":
		return
	_draw_objective(c)
	_draw_status(c)
	_draw_vitals(c)
	_draw_ammo(c)
	_draw_boss(c)
	_draw_crosshair(c)
	_draw_markers(c)
	if _warn_t > 0.0:
		var a: float = clampf(_warn_t / 0.6, 0.0, 1.0)
		var pulse: float = 0.75 + 0.25 * sin(_time * 12.0)
		_t(c, Vector2(W * 0.5, 158), _warn_text, 30, Color(1.0, 0.32, 0.2, a * pulse), 1, 900.0)
	if _toast_t > 0.0:
		_t(c, Vector2(W * 0.5, 620), _toast_text, 20, Color(1, 1, 1, clampf(_toast_t / 0.5, 0.0, 1.0)), 1, 900.0)


func _objective_text() -> String:
	if Game.boss != null and Game.boss_alive and Game.boss.state != "dormant":
		return "Break the Signal Loader: shoot its battery when it opens"
	if Game.boss != null and not Game.boss_alive:
		return "Loader down. Escort Rookie to the convoy beacon"
	if Game.waypoint == 0:
		return "Follow the route and clear the way for Rookie"
	return "Escort Rookie to the convoy beacon"


func _draw_objective(c: Control) -> void:
	c.draw_rect(Rect2(24, 20, 400, 78), PANEL)
	c.draw_rect(Rect2(24, 20, 4, 78), ACCENT)
	_t(c, Vector2(40, 40), "OBJECTIVE", 13, ACCENT)
	_t(c, Vector2(40, 64), _objective_text(), 17, Color(1, 1, 1), 0, 380.0)
	var left: float = 0.0
	if Game.rookie != null and Game.route_len > 0.0:
		left = maxf(0.0, Game.route_len - float(Game.rookie.s))
	_t(c, Vector2(40, 88), "Rookie: %d m to beacon" % int(round(left)), 14, Color(0.75, 0.85, 0.95))


func _draw_status(c: Control) -> void:
	var txt: String = "ROOKIE ADVANCING"
	var col: Color = GREEN
	if Game.rookie != null and bool(Game.rookie.get("dead")):
		txt = "ROOKIE DOWN"
		col = RED
	elif threatened:
		txt = "THREAT: ROOKIE KNEELING"
		col = RED
		col.a = 0.7 + 0.3 * sin(_time * 10.0)
	elif Game.rookie != null and Game.rookie.get("status") == "GATE LOCKED":
		txt = "GATE LOCKED: BREAK THE LOADER"
		col = AMBER
	elif held:
		txt = "ROOKIE HOLDING"
		col = AMBER
	c.draw_rect(Rect2(W * 0.5 - 190, 18, 380, 34), PANEL)
	_t(c, Vector2(W * 0.5, 42), txt, 20, col, 1, 380.0)
	if held:
		c.draw_rect(Rect2(W * 0.5 - 70, 58, 140, 26), Color(1.0, 0.72, 0.15, 0.9))
		_t(c, Vector2(W * 0.5, 77), "HOLD  [Q]", 17, Color(0.05, 0.05, 0.05), 1, 140.0)
	else:
		_t(c, Vector2(W * 0.5, 78), "[Q] hold Rookie", 14, Color(0.7, 0.78, 0.86, 0.8), 1, 240.0)


func _draw_vitals(c: Control) -> void:
	var x: float = 28.0
	var y: float = H - 104.0
	c.draw_rect(Rect2(x - 10, y - 12, 316, 92), PANEL)
	var pf: float = float(player_hp) / 100.0
	var pcol: Color = ACCENT if player_hp > 30 else RED
	_t(c, Vector2(x, y + 6), "GUARDIAN", 14, Color(0.85, 0.92, 1.0))
	_t(c, Vector2(x + 296, y + 6), str(player_hp), 14, Color(1, 1, 1), 2, 100.0)
	_bar(c, Vector2(x, y + 11), Vector2(296, 18), pf, pcol)
	var rf: float = float(rookie_hp) / 100.0
	var rcol: Color = AMBER if rookie_hp > 30 else RED
	_t(c, Vector2(x, y + 50), "ROOKIE", 14, Color(1.0, 0.92, 0.75))
	_t(c, Vector2(x + 296, y + 50), str(rookie_hp), 14, Color(1, 1, 1), 2, 100.0)
	_bar(c, Vector2(x, y + 55), Vector2(296, 18), rf, rcol)


func _draw_ammo(c: Control) -> void:
	var w: Weapon = null
	if Game.player != null:
		w = Game.player.get("weapon") as Weapon
	c.draw_rect(Rect2(W - 260, H - 104, 236, 80), PANEL)
	var col: Color = Color(1, 1, 1) if ammo_loaded > 6 else RED
	_t(c, Vector2(W - 150, H - 46), str(ammo_loaded), 52, col, 2, 120.0)
	_t(c, Vector2(W - 142, H - 46), "/ %d" % ammo_reserve, 24, Color(0.78, 0.85, 0.92), 0, 120.0)
	_t(c, Vector2(W - 40, H - 78), "RIFLE", 12, ACCENT, 2, 100.0)
	if w != null and w.reloading:
		var f: float = w.reload_t / Weapon.RELOAD_TIME
		_t(c, Vector2(W * 0.5, H * 0.5 + 64), "RELOADING", 16, AMBER, 1, 300.0)
		_bar(c, Vector2(W * 0.5 - 60, H * 0.5 + 72), Vector2(120, 8), f, AMBER)
	elif ammo_loaded == 0 and ammo_reserve == 0:
		_t(c, Vector2(W * 0.5, H * 0.5 + 64), "OUT OF AMMO", 18, RED, 1, 300.0)
	elif ammo_loaded <= 6:
		_t(c, Vector2(W * 0.5, H * 0.5 + 64), "LOW AMMO [R]", 16, AMBER, 1, 300.0)


func _draw_boss(c: Control) -> void:
	var b: Boss = Game.boss as Boss
	if b == null or b.state == "dormant" or b.dead:
		return
	var x: float = W * 0.5 - 220.0
	var y: float = 100.0
	var label: String = "SIGNAL LOADER"
	var scol: Color = Color(0.7, 0.72, 0.78)
	var st: String = "ARMOURED: HOLD FIRE"
	match b.state:
		"intro":
			st = "POWERING UP"
		"charge":
			st = "CHARGING: LEAVE THE CIRCLE!"
			scol = RED
		"open":
			st = "BATTERY EXPOSED: FIRE!  %.1fs" % maxf(0.0, b.state_left())
			scol = AMBER
	c.draw_rect(Rect2(x - 8, y - 20, 456, 50), PANEL)
	_t(c, Vector2(x, y - 4), label, 14, Color(1, 1, 1))
	_t(c, Vector2(x + 440, y - 4), st, 14, scol, 2, 340.0)
	_bar(c, Vector2(x, y + 2), Vector2(440, 16), float(b.hp) / float(Boss.HP_MAX), Color(1.0, 0.55, 0.1))


func _draw_crosshair(c: Control) -> void:
	var p := Vector2(W * 0.5, H * 0.5)
	var col := Color(1, 1, 1, 0.9)
	var g: float = 7.0
	var l: float = 9.0
	c.draw_line(p + Vector2(-g - l, 0), p + Vector2(-g, 0), col, 2.0)
	c.draw_line(p + Vector2(g, 0), p + Vector2(g + l, 0), col, 2.0)
	c.draw_line(p + Vector2(0, -g - l), p + Vector2(0, -g), col, 2.0)
	c.draw_line(p + Vector2(0, g), p + Vector2(0, g + l), col, 2.0)
	c.draw_circle(p, 1.6, col)
	if _hit_t > 0.0 or force_hit_marker:
		var k: String = _hit_kind
		var hc := Color(1, 1, 1, 0.95)
		if k == "kill":
			hc = Color(1.0, 0.25, 0.2, 1.0)
		elif k == "head":
			hc = Color(1.0, 0.85, 0.2, 1.0)
		elif k == "deflect":
			hc = Color(0.6, 0.65, 0.7, 0.9)
		var a: float = 14.0
		var b: float = 25.0
		for d in [Vector2(1, 1), Vector2(-1, 1), Vector2(1, -1), Vector2(-1, -1)]:
			c.draw_line(p + d * a, p + d * b, hc, 3.0)


func _draw_markers(c: Control) -> void:
	var cam: Camera3D = Game.camera
	if cam == null:
		return
	# Rookie marker / direction arrow
	if Game.rookie != null:
		var wp: Vector3 = Game.rookie.global_position + Vector3(0, 2.35, 0)
		var behind: bool = cam.is_position_behind(wp)
		var sp: Vector2 = cam.unproject_position(wp) * (Vector2(W, H) / _root.get_viewport_rect().size)
		var dist: float = Game.player.global_position.distance_to(Game.rookie.global_position) if Game.player != null else 0.0
		var on_screen: bool = (not behind) and sp.x > 40 and sp.x < W - 40 and sp.y > 40 and sp.y < H - 40
		if on_screen:
			var pts := PackedVector2Array([sp + Vector2(0, 0), sp + Vector2(-9, -14), sp + Vector2(9, -14)])
			c.draw_colored_polygon(pts, ACCENT)
			_t(c, sp + Vector2(0, -20), "ROOKIE  %d m" % int(round(dist)), 14, ACCENT, 1, 200.0)
		else:
			_edge_arrow(c, cam, Game.rookie.global_position, ACCENT, "ROOKIE %d m" % int(round(dist)))
	# flank door telegraph
	var sp_node: Spawner = Game.spawner as Spawner
	if sp_node != null and sp_node.telegraph_door >= 0 and sp_node.telegraph_door < sp_node.doors.size():
		var pulse: float = 0.6 + 0.4 * sin(_time * 12.0)
		_edge_arrow(c, cam, sp_node.doors[sp_node.telegraph_door] + Vector3(0, 1.5, 0), Color(1.0, 0.3, 0.2, pulse), "FLANK: DOOR " + "ABCD"[sp_node.telegraph_door])


func _edge_arrow(c: Control, cam: Camera3D, world: Vector3, col: Color, label: String) -> void:
	# direction in camera-yaw space -> screen-edge chevron
	var to: Vector3 = world - cam.global_position
	var f: Vector3 = -cam.global_basis.z
	var r: Vector3 = cam.global_basis.x
	var x: float = to.dot(r)
	var z: float = to.dot(f)
	var ang: float = atan2(x, z)   # 0 = ahead, + = right
	var dir := Vector2(sin(ang), -cos(ang))
	var ctr := Vector2(W * 0.5, H * 0.5)
	var k: float = minf((W * 0.5 - 70.0) / maxf(0.001, absf(dir.x)), (H * 0.5 - 90.0) / maxf(0.001, absf(dir.y)))
	var p: Vector2 = ctr + dir * k
	var perp := Vector2(-dir.y, dir.x)
	var pts := PackedVector2Array([p + dir * 16.0, p - dir * 8.0 + perp * 12.0, p - dir * 8.0 - perp * 12.0])
	c.draw_colored_polygon(pts, col)
	_t(c, p - dir * 26.0 + Vector2(0, 5), label, 13, col, 1, 200.0)


# ------------------------------------------------------------------ minimap
func _on_draw_mini() -> void:
	var m: Control = _mini
	m.draw_rect(Rect2(Vector2.ZERO, Vector2(MAP, MAP)), Color(0.02, 0.04, 0.06, 0.72))
	if Game.player == null or Game.phase == "start":
		return
	var pp: Vector3 = Game.player.global_position
	var sc: float = MAP / MAP_SPAN
	var ctr := Vector2(MAP, MAP) * 0.5
	var f := func(w: Vector3) -> Vector2:
		return ctr + Vector2(w.x - pp.x, w.z - pp.z) * sc
	# arena bounds
	m.draw_rect(Rect2(f.call(Vector3(-35, 0, -72)), Vector2(70, 144) * sc), Color(0.12, 0.16, 0.2, 0.9), false, 1.5)
	# route
	for i in range(1, Game.route.size()):
		m.draw_line(f.call(Game.route[i - 1]), f.call(Game.route[i]), Color(0.25, 0.9, 1.0, 0.75), 2.0)
	if Game.route.size() > 0:
		m.draw_circle(f.call(Game.route[Game.route.size() - 1]), 4.0, GREEN)
	var sp_node: Spawner = Game.spawner as Spawner
	if sp_node != null:
		for i in sp_node.doors.size():
			var dc: Color = Color(1, 0.3, 0.2, 0.5)
			if sp_node.telegraph_door == i:
				dc = Color(1, 0.3, 0.2, 0.5 + 0.5 * sin(_time * 12.0))
			var dp: Vector2 = f.call(sp_node.doors[i])
			m.draw_rect(Rect2(dp - Vector2(3, 3), Vector2(6, 6)), dc)
			_t(m, dp + Vector2(-3, -5) if sp_node.doors[i].x > 0.0 else dp + Vector2(6, 4), "ABCD"[i], 11, dc)
	for pk in get_tree().get_nodes_in_group("pickups"):
		if pk is Pickup and not pk.used:
			m.draw_circle(f.call(pk.global_position), 3.0, AMBER if pk.kind == "ammo" else GREEN)
	for n in get_tree().get_nodes_in_group("raiders"):
		var r: Raider = n as Raider
		if r != null and not r.dead:
			m.draw_circle(f.call(r.global_position), 3.0, RED)
	if Game.boss != null and Game.boss_alive:
		m.draw_circle(f.call(Game.boss.global_position), 6.0, Color(1.0, 0.5, 0.1))
	if Game.rookie != null:
		m.draw_circle(f.call(Game.rookie.global_position), 4.0, ACCENT)
	# player triangle
	var yaw: float = float(Game.player.get("yaw"))
	var dir := Vector2(-sin(yaw), -cos(yaw))
	var perp := Vector2(-dir.y, dir.x)
	m.draw_colored_polygon(PackedVector2Array([ctr + dir * 7.0, ctr - dir * 4.0 + perp * 4.5, ctr - dir * 4.0 - perp * 4.5]), Color(1, 1, 1))
	m.draw_rect(Rect2(Vector2.ZERO, Vector2(MAP, MAP)), Color(1, 1, 1, 0.35), false, 1.0)
