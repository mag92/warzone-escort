extends Node
## Match state + signal hub (autoload "Game"). Actors push damage / pickups in, the HUD listens.

signal phase_changed(phase: String)
signal vitals_changed(player_hp: int, rookie_hp: int)
signal ammo_changed(loaded: int, reserve: int)
signal escort_changed(held: bool, threatened: bool, waypoint: int)
signal hit_confirmed()
signal player_damaged()
# engineLOL extras (not part of the shared contract)
signal toast(text: String, secs: float)
signal warning(text: String, door_index: int)
signal rookie_damaged()

# physics layer bit values
const L_WORLD := 1
const L_GUARDIAN := 2
const L_ROOKIE := 4
const L_HOSTILE := 8
const L_PICKUP := 16
const L_TRIGGER := 32

const MAX_HP := 100

var phase: String = "start"
var god: bool = false
var player_hp: int = MAX_HP
var rookie_hp: int = MAX_HP
var hold: bool = false
var threatened: bool = false
var waypoint: int = 0
var seed_value: int = 1
var match_time: float = 0.0
var kills: int = 0
var shots: int = 0
var hits: int = 0
var outcome_reason: String = ""
var rng: RandomNumberGenerator = RandomNumberGenerator.new()
var terminal_done: bool = false
var autobegin_next: bool = false
var last_hit_kind: String = "hit"   # hit|head|kill|deflect (HUD hit marker flavour)
var boss_alive: bool = true

# live references registered by Main
var player: Node3D = null
var rookie: Node3D = null
var spawner: Node = null
var boss: Node3D = null
var camera: Camera3D = null
var arena: Node3D = null
var hud: Node = null
var fx: Node = null
var route: PackedVector3Array = PackedVector3Array()
var route_len: float = 0.0


func start_match(seed_value_in: int) -> void:
	seed_value = seed_value_in
	rng.seed = seed_value_in
	player_hp = MAX_HP
	rookie_hp = MAX_HP
	hold = false
	threatened = false
	waypoint = 0
	match_time = 0.0
	kills = 0
	shots = 0
	hits = 0
	outcome_reason = ""
	terminal_done = false
	boss_alive = true
	phase = "start"
	broadcast()
	phase_changed.emit(phase)


## Leaves the start card and begins the run.
func begin() -> void:
	if phase != "start":
		return
	phase = "playing"
	phase_changed.emit(phase)
	toast.emit("Rookie walks on his own. Q = hold / advance, R = reload", 4.0)


func broadcast() -> void:
	vitals_changed.emit(player_hp, rookie_hp)
	escort_changed.emit(hold, threatened, waypoint)
	if player != null and player.has_method("emit_ammo"):
		player.emit_ammo()


func is_playing() -> bool:
	return phase == "playing"


func set_hold(enabled: bool) -> void:
	if hold == enabled:
		return
	hold = enabled
	escort_changed.emit(hold, threatened, waypoint)
	toast.emit("Rookie: HOLD" if hold else "Rookie: ADVANCE", 1.8)


func set_threat(t: bool) -> void:
	if threatened == t:
		return
	threatened = t
	escort_changed.emit(hold, threatened, waypoint)


func set_waypoint(i: int) -> void:
	if waypoint == i:
		return
	waypoint = i
	escort_changed.emit(hold, threatened, waypoint)


func damage_player(n: int) -> void:
	if phase != "playing" or god or n <= 0:
		return
	player_hp = maxi(0, player_hp - n)
	vitals_changed.emit(player_hp, rookie_hp)
	player_damaged.emit()
	if player_hp <= 0:
		finish(false, "You were killed. Rookie never made it to the convoy.")


func damage_rookie(n: int) -> void:
	if phase != "playing" or god or n <= 0:
		return
	rookie_hp = maxi(0, rookie_hp - n)
	vitals_changed.emit(player_hp, rookie_hp)
	rookie_damaged.emit()
	if rookie_hp <= 0:
		finish(false, "Rookie went down. The convoy left without the ignition cell.")


func heal(n_player: int, n_rookie: int) -> void:
	player_hp = mini(MAX_HP, player_hp + n_player)
	rookie_hp = mini(MAX_HP, rookie_hp + n_rookie)
	vitals_changed.emit(player_hp, rookie_hp)


func confirm_hit() -> void:
	hits += 1
	hit_confirmed.emit()


func finish(won: bool, reason: String = "") -> void:
	if terminal_done:
		return
	terminal_done = true
	outcome_reason = reason
	if reason == "" and won:
		outcome_reason = "Rookie reached the convoy beacon with the ignition cell."
	phase = "win" if won else "lose"
	phase_changed.emit(phase)


func _physics_process(delta: float) -> void:
	if phase == "playing":
		match_time += delta
