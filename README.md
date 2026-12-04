# WARZONE: ESCORT

A third-person squad-escort shooter. You are the **Guardian**; protect the **Rookie** technician as he carries an ignition cell 140 m through a ruined city at dusk, hold off four raider waves, then break the **Signal Loader** by shooting its battery while its shutters are open.

![crossfire](docs/screenshots/crossfire.png)
![boss](docs/screenshots/loader.png)

Two versions live in this repo:

| | Path | Stack |
|---|---|---|
| **Godot 4.4 version** (current) | `godot-version/warzone` | Godot 4.4.1, Forward+, GDScript; characters/rifle authored in Blender 4.2 (scripts in `godot-version/blender`) |
| Browser version | `game/` | Three.js, plain HTML/JS |

## Play

- **Windows build:** see the [latest Release](../../releases/latest) (`WarzoneEscort-Godot-Windows.zip`). Needs a Vulkan or D3D12 GPU.
- **Browser version:** https://warzoneescort11242.z1.web.core.windows.net/

### Controls (Godot)
WASD move · mouse aim · LMB fire · R reload · Q hold the Rookie · Enter start / restart

## Run from source
1. Install [Godot 4.4.1](https://godotengine.org/download/archive/4.4.1-stable/).
2. Open `godot-version/warzone/project.godot` (or `godot --path godot-version/warzone`).

Headless bot playthrough (no GPU needed):
```
godot --headless --path godot-version/warzone -- --sim --timescale=8 --seed=1
```
It prints `QA_RESULT result=win ...` on success. Render the 8 QA stills with `godot-version/warzone/qa/render_all.sh`.

Export (Windows): install the 4.4.1 export templates, then
`godot --headless --path godot-version/warzone --export-release "Windows Desktop" ../dist/WarzoneEscort.exe`

## Layout
- `godot-version/warzone/actors|combat|world|ui|autoload|qa` – gameplay, arena, HUD, QA bot/scenarios
- `godot-version/warzone/assets` – GLB characters, weapons, props, textures
- `godot-version/blender` – Blender Python used to build/rig/animate the characters
- `docs/` – specs and change logs (`GODOT_SPEC.md`, `GODOT_CHANGES.md`)
- `tools/` – helper scripts (Blender/Godot wrappers, asset fetch/optimise)

## Known issues
- HUD objective text clips at the top-left; boss is still primitive geometry.
- Windows build is untested on real hardware; `quality=high` (SSR/SSIL) is not verified.
- Textures/HDRIs from Poly Haven (CC0).
