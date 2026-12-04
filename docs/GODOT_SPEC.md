# WARZONE: ESCORT — native build contract

**Target:** Godot 4.4.1, GDScript, Forward+; Vulkan on Linux, Vulkan/D3D12 on Windows. Project root: `/opt/data/projects/warzone/godot-version/warzone`. Deliver a playable 4–6 minute dusk escort and eight screenshots from the native runtime.

## Shared interfaces

`res://main/Main.tscn` owns the match. engineLOL owns `main/`, `actors/`, `combat/`, `ui/`, `autoload/`, `qa/`, `project.godot` and import settings. worldLOL owns `world/` and copies source assets into `assets/{textures/ph,hdri,models/props}/`. Artists own only their assigned GLBs under `assets/{characters,weapons}/`; keep `.blend` sources outside `res://`. No cross-owner scene edits.

- **Space:** metres, +Y up, gameplay forward −Z, +X right. Route/door/cover points are world-space, at sole height. Arena root identity; bounds X ±35, Z ±72.
- **Input Map:** `move_forward/back/left/right` = W/S/A/D respectively (each action prefixed `move_`); `fire` LMB, `reload` R, `sprint` Shift, `escort_toggle` Q, `ui_accept` Enter, `ui_cancel` Esc. Captured mouse motion controls look.
- **Physics layer numbers:** 1 world, 2 Guardian, 3 Rookie, 4 hostiles/boss, 5 pickups (Area), 6 triggers (Area). Actors collide with world; movement prevents actor overlap. Shot rays query world and opposing actors only; pickups monitor 2.
- **Autoloads:** `Characters`, `Game`, `Qa` from corresponding `autoload/*.gd`. `Characters.spawn(kind: String) -> Node3D` returns an unparented visual wrapper for `guardian|rookie|raider_a|raider_b`, facing −Z; fallback coloured capsule with identical origin. Gameplay owns collision, not art.
- **World API:** `world/Arena.tscn` root Node3D with `Arena.gd`; synchronous `get_route() -> PackedVector3Array`, `get_door_positions() -> PackedVector3Array`, `get_cover_points() -> PackedVector3Array` valid after `_ready()`. No world signals or gameplay dependencies. Main queries once, then spawns actors.
- **Match API:** `Game.start_match(seed_value: int) -> void`, `Game.set_hold(enabled: bool) -> void`, `Game.finish(won: bool) -> void`. Signals `phase_changed(phase: String)` (`start|playing|win|lose`), `vitals_changed(player_hp: int, rookie_hp: int)` (0–100), `ammo_changed(loaded: int, reserve: int)`, `escort_changed(held: bool, threatened: bool, waypoint: int)` (zero-based), `hit_confirmed()`, `player_damaged()`. HUD subscribes before initial state broadcast; terminal transitions occur once.

## Character handoff — blocking contract

Publish `assets/characters/{guardian,rookie,raider_a,raider_b}.glb` and `assets/weapons/rifle.glb`. glTF Y-up, metres, humans ~1.8 m, origin midway between soles on floor, neutral pose upright **facing +Z in exported coordinates**. Preserve imported transforms; factory rotates the imported human child π about Y exactly once under the −Z wrapper. One skinned armature per human, applied unit scale, ≤25k evaluated triangles per file. Bake procedural materials to embedded 1–2k PBR images (base colour sRGB, normal/roughness/metallic linear). No external Blender dependencies.

Required case-sensitive bones: `Root > Hips > Spine > Spine1 > Chest > Neck > Head`; from Chest bilateral `LeftShoulder > LeftArm > LeftForeArm > LeftHand` and Right equivalents; from Hips `LeftUpLeg > LeftLeg > LeftFoot > LeftToeBase` and Right equivalents. No namespace. Attach rifle via BoneAttachment3D on `RightHand`; rifle root at primary grip, local −Z toward barrel tip, +Y top. Include `Grip` identity and `Muzzle` tip empties (−Z firing axis). Neon supplies hand-to-grip alignment transform in imported hand space, validated in aim pose; Carbon uses same hand rest axes.

30 fps, separate named actions, inclusive source ranges below; export each trimmed/rebased to time zero, no root translation/yaw drift. **L** = loop, otherwise one-shot; engine enforces loop flags on import.

| All humans | Frames | All humans | Frames |
|---|---:|---|---:|
| Idle L | 1–60 | Walk L | 61–90 |
| Run L | 91–114 | Aim_Idle L | 115–174 |
| Fire | 175–182 | Reload | 183–242 |
| Hit | 243–254 | Death | 255–299 |
| Kneel_Idle L | 300–359 | | |

Fire starts/ends at Aim_Idle pose, upper-body recoil only (blend relative to first frame). Death holds final pose. Rookie additionally exports `Walk_Carry` 360–389 L and `Panic` 390–419 L; kneel must clear backpack. Boss is a separate engine-built walker, not a humanoid GLB.

## Delivery order and acceptance by owner

1. **engineLOL:** First deliver project/import bootstrap, factory fallbacks, playable camera/controller and temporary flat arena adapter outside `world/`. Then integrate shoulder aim, hitscan, ammo/reload, pickups, four flank waves, Rookie route following (Q hold persists through threats; kneel under threat, resume when clear), Signal Loader with visibly timed battery vulnerability. Win at beacon; either ally death loses. HUD: objective, both vitals, ammo, hold/threat, Rookie direction, hit marker, damage vignette, start/end cards. Replace adapter with Arena; no placeholder humans at signoff.
2. **worldLOL:** First publish collidable greybox/API: route XZ `(-4,65),(-9,43),(5,23),(-6,1),(8,-32),(0,-65)`; doors `(-30,40),(30,20),(-30,-4),(30,-31)` in order. Return reachable cover points; clear escort corridor and mark convoy beacon. Then dress with GLB props/facades, static layer-1 colliders, Poly Haven diffuse/normal/ARM (RGB=AO/roughness/metallic). HDRI dusk, ACES, low directional sun with soft PSSM shadows, SSAO/SSIL, SSR, restrained glow, light volumetric fog, local fire/smoke GPUParticles3D. Silhouettes and route must remain legible.
3. **charNeon** (`blender` MCP): first Guardian rig/grip test and rifle, then olive/dark helmeted operator with plate carrier; Rookie in hi-vis vest/hard hat, luminous cyan cell backpack. Inspect viewport and Godot shoulder framing.
4. **charCarbon** (`blender2` MCP): first rigged raider_a test, then two distinct scavenger silhouettes with mismatched dark armour, masks/balaclavas and readable red armbands. Both artists verify deformation, planted soles, silhouettes and embedded textures.

## QA and captures

engineLOL supplies `qa/verify_art.gd`: after headless editor import, run `godot --headless --path <proj> --script res://qa/verify_art.gd`; instantiate every GLB, print each AnimationPlayer’s animation names and skeleton bone count, fail on missing contract bones/clips/sockets or multiple human skeletons.

`autoload/Qa.gd` parses user args after `--`: `--autostart --god --seed=N --quality=still|high --scenario=spawn|fight|boss|win|lose --shot=name --frames=N`. God mode protects both allies; staged terminal scenarios explicitly set outcome. Under Xvfb use `godot --rendering-driver vulkan --path <proj> -- <args>` (not headless for captures). Stage deterministically, select framing by shot name, wait N rendered frames after staging (default 30), save viewport PNG to `user://shots/name.png`, print absolute path, quit.

| Shot name | Scenario / required evidence |
|---|---|
| `departure` | spawn: shoulder view, route and objective |
| `technician` | spawn: Rookie portrait and cell |
| `crossfire` | fight: both raider variants at flank |
| `hold` | fight: kneeling Rookie, HOLD HUD |
| `impact` | fight: firing Guardian and hit marker |
| `loader` | boss: open battery window |
| `convoy` | win: beacon, survivors, victory card |
| `loss` | lose: defeat card and depleted vital |

Gate: inspect all eight actual PNGs for framing, lighting, clipping and HUD readability. Complete one unstaged seeded run without invulnerability; test both loss conditions, hold/resume, reload, pickups and closed/open boss damage. No import/runtime errors. Lavapipe stills: 960×540, reduce particles/fog resolution, disable SSR/SSIL if needed. High: target 1080p on real GPUs; ≤2M visible triangles, two PSSM splits, instance repeated props, cache queries and avoid heavy per-frame GDScript allocations.
