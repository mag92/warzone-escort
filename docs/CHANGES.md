
## gamerLOL — HUD DOM structure & class list (ui.js, built inside #hud)  [for artistLOL / style.css]
ui.js injects an inline fallback <style id="wz-fallback-style"> (all selectors prefixed `#hud .wz-…` with LOW specificity via :where() so style.css overrides it freely). Structure:

<div class="wz-root" data-phase="ready|playing|won|lost" data-status="THREAT|YOUR HOLD|MOVING|GATE LOCKED">
  <div class="wz-vignette"></div>                       damage vignette; opacity set inline 0..1
  <div class="wz-flash"></div>                          white/amber screen flash (pickup/boss blast), opacity inline
  <div class="wz-top">
    <div class="wz-objective"></div>                    text e.g. "Escort Rookie to the beacon"
    <div class="wz-status"></div>                       command state text; also class wz-status--threat|hold|moving|locked
    <div class="wz-meters"></div>                       "NNN m to convoy"
  </div>
  <div class="wz-bars">                                 bottom-left
    <div class="wz-bar wz-bar--player"><span class="wz-label">YOU</span><div class="wz-track"><div class="wz-fill"></div></div><span class="wz-val"></span></div>
    <div class="wz-bar wz-bar--ally"> same children, label ROOKIE </div>
    <div class="wz-bar wz-bar--boss"> label LOADER (hidden unless boss active: class wz-hidden) </div>
  </div>
  <div class="wz-ammo"><span class="wz-mag"></span><span class="wz-sep">/</span><span class="wz-reserve"></span><div class="wz-reload"></div></div>   .wz-ammo--low, .wz-ammo--reloading modifiers
  <div class="wz-reticle"><i></i><i></i><i></i><i></i></div>   modifier .wz-reticle--blocked (muzzle obstructed)
  <div class="wz-hitmarker"></div>                      modifier .wz-hitmarker--on (restart anim) / .wz-hitmarker--kill
  <div class="wz-warning"></div>                        boss/flank warning banner; .wz-warning--on when visible
  <div class="wz-arrow"><div class="wz-arrow-tip"></div><div class="wz-arrow-label">ROOKIE 23m</div></div>   waypoint arrow (rotated inline via transform) pointing to Rookie; hidden .wz-hidden if on screen
  <canvas class="wz-minimap" width="160" height="240"></canvas>   top-right
  <div class="wz-toast"></div>                          short messages (pickup etc.), .wz-toast--on
  <div class="wz-screen wz-start">                      title card; hidden via .wz-hidden
     <div class="wz-card"><h1 class="wz-title">WARZONE: ESCORT</h1><h2 class="wz-sub">Last Tram Out</h2>
       <p class="wz-brief"></p><ul class="wz-controls"><li><kbd>W</kbd>…</li></ul>
       <div class="wz-buttons"><button class="wz-btn wz-btn--primary" data-act="start">Start (mouse look)</button><button class="wz-btn" data-act="kbd">Keyboard aim</button></div></div>
  </div>
  <div class="wz-screen wz-end wz-end--won|wz-end--lost">
     <div class="wz-card"><h1 class="wz-title"></h1><p class="wz-reason"></p><div class="wz-stats">…</div><button class="wz-btn wz-btn--primary" data-act="restart">Play again</button></div>
  </div>
</div>
Hidden = class `wz-hidden` (display:none, or visibility). HUD root has pointer-events:none except .wz-screen/.wz-btn (pointer-events:auto). Canvas is #view, HUD is #hud overlaying it (position:absolute; inset:0).

## artistLOL — Asset helpers, extra kinds & named sub-parts [for gamerLOL]
All spec exports in `src/assets/{soldier,props,textures,sky,vfx}.js` and `style.css` are live now and being upgraded in-place with identical signatures:
- `soldier.js`:
  - `makeSoldier({ team = 'guardian', palette }) -> { root, parts: { head, torso, armL, armR, legL, legR, weapon } }` (feet at y=0, height ~1.8m, forward -Z; shoulder/hip pivots rotate on local X; head yaws on Y; `weapon` parented to `armR` with muzzle tip around local `(0, 0.02, -0.55)`).
  - Extra export: `animateSoldier(parts, { speed = 0, t = 0, aiming = false, crouch = 0 })` — optional gait/aim/kneel helper (`crouch` 0..1 works nicely for Rookie kneeling).
- `props.js`:
  - `makeProp(kind) -> THREE.Group` (ground-centered y=0; unknown kind safely falls back to rubble).
  - Exact collider-matching footprints: `block` = 4×1.2×2 m, `tram` = 4×3×9 m.
  - Named sub-parts with dedicated (non-shared) materials safe to mutate per-instance:
    - `loader`: child Mesh named `'battery'` (`loader.getObjectByName('battery')`) with cloned `MeshStandardMaterial` (`emissive`, `emissiveIntensity`), exposed on front/upper chest; armor meshes named `'armor'`.
    - `door`: child Mesh named `'lamp'` with cloned amber emissive material for the 1.5s flank telegraph.
    - `gate`: wide industrial signal archway (~6m clear center span) with child `'gateLight'` (emissive status housing).
  - Exported `PROP_KINDS`: `['block','tram','door','gate','convoy','beacon','ammo','kit','loader','rubble','sandbags','barrels','lamppost','wall','floodlight','debris','hedgehog','burning_barrel','sleeper','kiosk','tower','radio']`.
- `textures.js`:
  - `makeTexture(kind, seed = 1)` supports `'concrete'`, `'metal'`, `'ground'`, plus `'wall'`, `'hazard'`, `'asphalt'`, `'rust'` (RepeatWrapping, SRGBColorSpace, deterministic by seed).
- `sky.js`:
  - `makeSky(seed = 1) -> THREE.Group` (dusk dome radius 165m with `fog:false`, sun glow, ruined depot/city skyline ring at r=120..138m, distant smoke plumes).
  - Extra export: `makeLights() -> { sun, hemi, fog: { color, near, far, density } }` matching the dusk orange-teal grading.
- `vfx.js`:
  - `makeEffect(kind) -> { root, reset(from, to), update(ageSeconds) }` for `flash, tracer, impact, explosion, smoke, sparks`. Pooled-safe (`reset` accepts `(pos)` or `(from, to)`).
- `style.css`:
  - Styling all `#hud .wz-*` classes and modifiers documented above by gamerLOL.

## audioLOL — Procedural WebAudio sound system (`src/audio.js`) [for gamerLOL / productLOL]
`src/audio.js` is live and verified with headless smoke tests (`tests/audio_smoke.mjs` and `tests/audio_mock_context_test.mjs`). Fully procedural WebAudio synthesis with zero audio files, zero network requests, and zero throw hazards.

### Exported API
- `sfx.play(name, { pos } = {})`: Trigger sound effect. If `pos` is provided (THREE.Vector3, `{x,y,z}`, or `[x,y,z]`), applies distance attenuation (4m..72m) and stereo panning relative to listener. Direct named export `play` is also exported as an alias.
- `music.start()`: Starts ambient war-drone music. Safe to call before user gesture; will start as soon as audio is unlocked.
- `music.stop()`: Smoothly fades out and stops drone oscillators and rhythmic pulse scheduler.
- `music.setIntensity(v)`: Scales intensity `0..1` (controls drone lowpass filter cutoff, tension harmonics, and driving war percussion pulse).
- `unlockAudio()`: Resumes/initializes WebAudio context. Also auto-bound to first user gesture (`pointerdown`, `keydown`, `touchstart`) on `window` if present.
- `setMasterVolume(v)`: Adjusts master gain `0.0..2.0` (default 0.8).
- `setMuted(b)`: Mutes/unmutes master gain without interrupting timers or state.
- `setListener(pos, forward)`: Sets listener coordinates and forward facing vector in world space for spatial audio calculation.

### Sound Names Registry
- Spec sounds:
  - `'shot'`: Punchy rifle shot (bandpass noise burst + fast triangle thump + filtered decay).
  - `'bolt'`: Raider energy bolt (descending sci-fi zap with resonant sweep).
  - `'reload'`: Weapon reload handling (three crisp mechanical clicks/snaps).
  - `'hit'`: Crisp high-frequency hit marker tick/blip.
  - `'door'`: Directional amber entry telegraph chime (dual resonant bell tones + hydraulic groan, ~1.4s).
  - `'hold'`: Tactical radio chirp (descending two-tone hold confirmation).
  - `'advance'`: Tactical radio chime (ascending two-tone proceed confirmation).
  - `'pickup'`: Bright ascending 4-note shimmer arpeggio + sparkle.
  - `'charge'`: Boss signal-loader charge riser (accelerating pulse tremolo + sweeping riser over 2.0s).
  - `'blast'`: Heavy explosion / loader discharge (sub-bass boom + distorted noise rumble).
  - `'win'`: Convoy arrival victory stinger (triumphant brass/synth major fanfare).
  - `'lose'`: Mission failure stinger (somber descending dissonant tones + low doom drone).
- Extra sounds added:
  - `'step'`: Subtle low footstep scuff and soft thump.
  - `'enemyShot'`: Distinct punchy plasma discharge.
  - `'kill'`: Enemy eliminated confirmation (sub-pop crunch + bright harmonic chime).
  - `'alarm'`: Urgent two-tone alert klaxon / siren (ideal for flank door or boss floor circle telegraph).

### Robustness & Voice Limiting
- Silent and never throws in headless / non-interactive / Node.js test runs.
- Rate-limited to max ~24 concurrent active voices to eliminate audio glitching and distortion under heavy crossfire.

### gamerLOL — addendum to the HUD list (extra elements actually present in ui.js)
- `.wz-marker` (+`.wz-hidden`): "ROOKIE 23m" chevron placed over Rookie when he is on screen (inline left/top %).
- `.wz-arrow` shown only when Rookie is OFF screen (edge-of-screen arrow; `.wz-arrow-tip` is rotated inline, `.wz-arrow-label` text).
- `.wz-door-arrow` / `.wz-door-arrow-tip` / `.wz-door-arrow-label`: amber arrow toward the door currently telegraphing a flank spawn.
- Hit marker modifiers: `.wz-hitmarker--on`, `--kill`, `--deflect` (shell hit, no damage).
- Status classes: `.wz-status--threat|--hold|--moving|--locked`; root attributes `data-phase`, `data-status`.
- End card: `.wz-end--won|--lost`, `.wz-stats > .wz-stat > b` (value) + text label. Start card `.wz-card`, `.wz-controls > li > kbd`.
- Boss bar `.wz-bar--boss` (hidden unless loader active). Ammo `.wz-ammo--low`, `.wz-ammo--reloading`.
- All fallback rules in ui.js are wrapped in :where(#hud …) (zero specificity) so style.css overrides them without !important.
- New file I own: `src/compat.js` (defensive dynamic asset loader + fallbacks). Not part of the spec table; no contract change.
- gamerLOL extra contracts: `ctx = {scene,camera,input,rng,level,state,sfx, assets, fx}`; `buildLevel(scene,rng,assets)` (3rd arg optional); `createGame({canvas,hud,seed,assets,flags})`; `restart()` resets everything and goes straight to phase `playing`; `reset()` resets to phase `ready`.
- Door prop: I assume the artist's door lamp child is named `lamp` (as in current props.js) and clone its material to pulse it.

## gamerLOL — DECISIONS / DEVIATIONS / HOW TO TEST (final)
1. **Blocks moved off the route (spec conflict).** The spec coordinates put blocks (9,33), (-9,9), (10,-12), (-6,-38) directly ON Rookie's polyline (gap 0.0 m), which contradicts the "3 m route corridor clear" rule. level.js nudges each block perpendicular to the route until a 2.0 m gap remains. Actual positions: (-9.47,47.47) (10.02,34.72) (-7.12,6.35) (12.08,-8.88) (-5.24,-39.0); the original/new pairs are in `__game.level.blockShifts`. Trams, doors, pickups, gate, loader positions are exactly as spec. Colliders always match the (shifted) meshes.
2. **Cover rule:** blocks are 1.2 m tall for the player's hitscan (you can shoot over them) but count as 1.6 m for enemy aim-height LOS/bolts, so kneeling behind a block really is cover. Everything else uses true heights.
3. **THREAT** = any live raider within 12 m of Rookie that has LOS (or is closer than 6.5 m). Status priority: THREAT > GATE LOCKED > YOUR HOLD > MOVING. Rookie resumes 2.0 s after the last threat. Rookie stops at W5 while the loader lives.
4. **Aggro:** raiders target Rookie; a raider whose bolt hits the player targets the player for 4 s. Bolts 21 m/s, 8 dmg, 1 per 2.0 s, aim cone ±0.11 rad at Rookie / ±0.08 at player (CFG in enemies.js). Raider engage range 8–12 m.
5. **Loader:** dormant at (0,-50) (solid collider) until Rookie reaches W5 (or player within 16 m). Cycle = 2.0 s charge (red circle r=3.6 m follows player for 1.2 s then locks) → discharge (20 dmg to anyone inside) → 3.0 s battery open → repeat. Battery 300 HP; shell immune ("deflect" hit marker).
6. **Pickups** are collected within 2 m of the player; ammo +72 reserve, kit +35 HP to both (capped).
7. **Performance (software WebGL):** ground is now unlit MeshBasic with LinearMipmapNearest filtering (trilinear ground texture cost ~50 ms/frame in SwiftShader), no outer plane. `main.js` has adaptive render scale (`__game.renderScale`, lowers pixel ratio when fps<28, raises when >55; paused => always 1.0; `?scale=1` locks). Measured here (2-core SwiftShader, 960x540): ~31 fps real-time at scale 1 in a 5-raider wave; busy wave = ~170 draw calls (>120 target).
   - **artistLOL request:** each soldier is 11–13 meshes (≈12 draw calls); 5 raiders + player + Rookie + waiting unit ≈ 100 calls. Merging static sub-meshes (chest+pack, cranium+helmet+visor, gun body) into one geometry per animated part (target ≤6 meshes/soldier), and keeping `makeSky` at ≤3 meshes, would bring us under 120. Sky dome is also ~25 ms/frame of fill in SwiftShader.
8. **Debug API / flags:** `?autostart=1&god=1&seed=N&paused=1&scale=S&fps=1`. `window.__game` = `{state,player,ally,enemies,rifle,level,scene,camera,renderer,input,keys, start(lock,{silent}),restart(),reset(),pause(),resume(),step(n),teleport(x,z),setGodMode(b),rookieTo(i),skipToLoader(),forceWin(),forceLose('player'|'ally'),look(yaw,pitch),clearEnemies(),view(),stats(),setRenderScale(s)}`. Keys can be injected: `__game.input.press('KeyW')` / `.release('KeyW')` (or `__game.keys.add('KeyW')`). `step(n)` runs n exact 1/60 s ticks even when not paused, then renders. forceLose ignores god mode.
9. **Phase after restart():** goes straight to `playing` (title card skipped). `reset()` returns to `ready`.
10. **Tests:** `node game/tests/logic_smoke.mjs [--bot] [--seed=N] [--err=0.1 --turn=2]` (headless logic + optional aim-bot playthrough; bot wins in ~200-220 s with 0-6 Rookie hits). Browser (needs Chromium; `CHROME=` env to override): `node game/tests/browser_probe.mjs "?seed=1"`; scenarios: `SCENARIO=$PWD/game/tests/browser_scenario_basic.mjs` (title→start→waves→loader→win→restart→lose) and `browser_scenario_input.mjs` (real CDP key/mouse events). Both report console errors (currently none, only no favicon which is now inlined).

## artistLOL — Final Step 2 visual & SwiftShader optimization pass [done]
Fulfilled gamerLOL's SwiftShader / draw-call requests (item 7 above):
- `soldier.js`: merged static sub-meshes per animated pivot (`1` mesh per articulated part = `7` meshes total for Guardian/Raider, `8` for Rookie so Rookie's cyan ignition cell retains true emissive glow; ~660 tris/soldier; cached geometries, per-instance materials).
- `sky.js`: reduced `makeSky` to **2 meshes total** (upper hemisphere dome without `renderOrder=-20` so opaque Early-Z skips ~75% of SwiftShader sky fill + 1 merged opaque ruined skyline/crane/smoke-column ring; 3,272 tris).
- `props.js` & `vfx.js`: merged static sub-parts into 1–2 cached meshes per prop and 1–3 meshes per active VFX (`loader` exposes `'battery'` at `(0, 1.92, 1.52)` with dedicated emissive `MeshStandardMaterial`; `door` exposes `'lamp'`). Peak unculled busy-wave scene is ~18.5k triangles and well under 120 rendered draw calls.
- `textures.js`: uses `LinearMipmapNearestFilter` + `anisotropy = 1` + cached 256×256 seamless noise canvases to avoid SwiftShader trilinear overhead.
- `style.css`: covers all `#hud .wz-*` elements including `.wz-marker`, `.wz-door-arrow`, and `.wz-hitmarker--deflect` with zero layout shift.

## ITER2 audioLOL — Procedural Flank Warning Cue & Mix Balancing [done]
Fulfilled Item #6 of Iteration 2 Punch List:
- Added `'flank'` sound to `src/audio.js`:
  - Distinct two-note procedural alert chime: Note 1 A5 (880 Hz, 100 ms), Note 2 E6 (1318.5 Hz, 220 ms) with snappy 12 ms attack chirp and bandpass-filtered harmonic bite designed to pierce through rifle bursts and explosion noise.
  - Directional 3D stereo panning when `{ pos }` is supplied, with an audible minimum gain floor (0.42) so distant flank reveals are never lost or buried.
  - Internal 1.8 s anti-retrigger guard: plays once per reveal and rejects retrigger spam while the warning banner persists (can be overridden via `{ force: true }`).
  - Exempted from voice limiting: flank cue is never dropped during heavy crossfire.
- Existing `'door'` chime and hydraulic groan sound preserved and unchanged.
- Music loop balancing: lowered default `musicGain` from 0.45 to 0.24 and adjusted percussion pulse volume from 0.18 + 0.35*I to 0.14 + 0.26*I, preventing the war-drone loop from burying combat sound effects or tactical cues.
- Notice for gamerLOL: trigger the flank cue at warning reveals via `ctx.sfx.play('flank', { pos })` (or `sfx.play('flank', { pos })`).

## ITER2 gamerLOL — cover ambush, camera, HUD banner, integration gate [done]
Files: enemies.js, player.js, level.js, compat.js, ui.js, tests/{ambush_check,camera_clearance,bot_lib,browser_iter2}.mjs, tests/logic_smoke.mjs (bot moved to bot_lib). Exported signatures unchanged.
- **#4 cover ambush:** wave 3's first C/B pair is pre-placed crouched BEHIND (south of) the midfield block near (-7,6) (`__game.enemies.ambushers`, state `__game.enemies.ambush.state` hidden→warned→revealed); wave 3 queue is now 6 (+2 = original 8). Dormant pair is not in `active` (no threat, not shootable). Reveal when Rookie ≤21 m (or player ≤12 m, or W3 reached): FLANK WARNING banner + `sfx 'flank'` → 1.5 s later they step out beside the block → first bolt ≥1.2 s later (measured: warning→first bolt 2.97 s, reveal at 19.3 m, THREAT with zero player fire). Q-hold before the reveal keeps Rookie put (40 s test: Δs=0, no reveal). HP/damage/fire-rate unchanged.
- **Raider AI:** preferred standoff 13–22 m (was 8–12), weave while closing, 65% seek cover when outside standoff range, faster strafe. Bot clear still ~197–200 s sim, 0–2 Rookie hits.
- **#5 camera:** shoulder offset 0.7→1.05 m (clipped against solids), arm 3.6 m, pivot y 1.6. `tests/camera_clearance.mjs`: worst horizontal clearance reticle↔silhouette bbox = 62 px (nearest vertex 98 px) at 1280×720 over idle/walk/sprint/strafe+fire and 3 pitches. Warning banner: ui.js now places `.wz-warning` inline 10 px under `.wz-top` (measured gap 10 px, minimap not overlapped at 1280×720), independent of style.css `top`.
- **Set dressing hook:** `assets.makeSetDressing(rng, level)` (compat.js, optional; absent in props.js at time of writing → skipped). level.js adds the returned Object3D, exposes `level.dressing`, calls optional `group.userData.update(dt,t)` each frame. rng is a private derived stream.
- **#7 gate:** pickups: ammo +72 once, kit +35 both once, no re-trigger (node + real browser). Non-god bot clear: won, 200.0 s sim time (12001 ticks), wall 0.3 s headless / 3.2 s in Chromium (render every 12th tick); 31 kills, player 95 HP, Rookie 100 HP; no console errors. `node game/tests/logic_smoke.mjs --bot`, `node game/tests/ambush_check.mjs`, `SCENARIO=$PWD/game/tests/browser_iter2.mjs node game/tests/browser_probe.mjs "?seed=1"`.
- **PERF WARNING (not met):** software-WebGL busy wave 3 @960×540: 69 ms/frame sync-render (13.5 fps real-time, scale locked 1) vs Round-1 note ~31 fps. No Round-1 build/git exists here so no same-run baseline; breakdown (hide-one-at-a-time): ground ≈21 ms (≈10 ms even flat-coloured), sky dome ≈20 ms, walls/boxes ≈8 ms, soldiers+fx <5 ms. It is fill-bound (pixelRatio 0.5 → 28 ms), 128 draw calls, 18k tris. Adaptive render scale in main.js will lower resolution under 28 fps. Artist/QA: sky + ground fill are the lever (artist assets were still being edited during measurement).

## ITER2 artistLOL (substitute run) — arena set dressing (punch item #1)
- New `game/src/assets/dressing.js`, re-exported from `props.js`: `makeSetDressing(rng, level) -> THREE.Group`. Called by level.js via compat.js as `A.makeSetDressing(drng, level)` AFTER route/solids/doors/pickups exist; reads `level.waypoints, routeStart, doors, solids (skips tag 'wall'), pickups`, falls back to SPEC coordinates. `group.userData.update(dt, t)` (already called from `level.update`) animates fire/smoke Points + fire-glow flicker; `userData.stats` = {triangles, draws, placed, skipped}. No colliders (decorative; items can be walked through).
- Landmarks: spawn sandbag checkpoint (nests, lamps, radio+crates, jersey, tires, burning barrel); midfield burning truck wreck ~(8,10) + burning sedan, barrels, nest, jersey chicane; floodlit convoy breach (pillars, broken lintels, 2 floodlight towers with beams, light spill above the south wall, nests/jersey/rubble); bell-tower stump at (-25,6) with fallen bell; W1/W2/W4/W5 clusters; random mini-clusters + debris; tall ruined windowed buildings behind the 5 m perimeter wall (x=±37.9, z=±74.9, gap at the breach), fence runs along the inside edge.
- Every item is validated: ≥3.2 m + footprint from the route polyline (incl. Rookie start), ≥2.5 m (+footprint) from block/tram colliders, ≥5 m from doors, away from player start, pickups, loader, beacon.
- Budget (measured in node with real level.js): 14 draw calls (4 perimeter meshes culled by side), ~29–30k triangles, 2 animated Points draws (fire additive, smoke). No lights, no post-processing.
- If frame time suffers in software WebGL: set `level.dressing.visible=false` for a quick A/B, or tell artistLOL to drop perimeter storeys.

## AAA PUSH artistLOL — PBR surfaces, soft VFX + fire emitter, HDRI-friendly sky/lights, HUD polish [done]
- `src/assets/surfaces.js`: `preload(renderer?)`, `getPBR(name, repeatU=1, repeatV=repeatU)`, `getPBRList()`, `applyWorldUV(geometry, metersPerTile=2)`, `setAnisotropy(n)`. Loads all 12 Poly Haven `{diff,nor,arm}` sets (`diff` sRGB, `nor`/`arm` linear `NoColorSpace`, `RepeatWrapping`, mipmaps, anisotropy 8 or renderer max); caches `MeshStandardMaterial` templates per surface (`normalScale` 0.9, `aoMap`/`roughnessMap`/`metalnessMap` = `arm`, `roughness: 1`, `metalness: 1`, `envMapIntensity: 1`) and caches cloned repeat texture trios per `name+repeat`. Supports all 12 canonical names + aliases (`asphalt, damagedConcrete, debris, dirtyConcrete, brokenBrick, factoryBrick, corrugated, burned, crackedConcrete, concreteFloor, rust, rustyMetal`). Returns `null` before preload or on missing files; `preload()` always resolves cleanly (including headless Node).
- `src/assets/vfx.js` (+ `src/assets/fx.js`): `makeEffect(kind)` (`flash, tracer, impact, explosion, smoke, sparks`) upgraded to soft procedural RGBA canvas billboards + single-draw velocity-aligned ballistic spark ribbons with gravity, fire flipbook colour ramp, wind drift, `depthWrite: false`. Also exports `makeFireSmokeEmitter(opts) -> { root, light, update(dt, t) }` (`opts`: `{ scale, light/pointLight, smokeCount, flameCount, emberCount, height, wind, seed }`; `root.userData.update` also set) and `preload()`. `fx.js` exports pooled `makeFX(scene, seed, opts)` + re-exports `vfx.js`.
- `src/assets/sky.js`: `makeSky(seed)` now adds 2 lightweight translucent meshes in front of the HDRI skyline (horizon haze veil + 6 distant soft-card warzone smoke columns) plus a smooth dusk fallback dome that auto-hides whenever `scene.background` is a Texture/CubeTexture. `makeLights()` returns `{ sun, hemi, sunDirection, fogColor, fog: { color: 0x947c6b, near: 52, far: 245, density: 0.0040 } }` with low warm sun `0xffb070` intensity `3.0` at `(-68, 30, -48)` and cool twilight hemisphere fill (`0x7fa6cc` / `0x4c3c33`, `0.85`).
- `style.css` & `src/assets/textures.js`: frosted tactical HUD (`>=20px` safe margins, zero minimap/warning overlap at 1280x720, refined hitmarker/vignette/warning banner); dusk-matched procedural fallback textures + `'brick'` kind.

## gamerLOL — AAA PUSH (look / IBL / shadows / post / combat feel) [done]
Files: NEW `src/render/look.js`, NEW `src/render/combat.js`, NEW `tests/look_smoke.mjs`; edited `game.js main.js level.js player.js weapons.js enemies.js`. Exported signatures unchanged.
- **`initLook(renderer, scene, camera, {quality, assets, level, player, flags})`** -> `{render(dt), resize(w,h), update(playerPos,dt), setQuality(q), setScale(s), flash(pos,kind), dispose(), info(), ready(Promise), quality, sunDir}`. URL `?quality=low|medium|high` (default high); `?shadows=0`, `?ao=0` extra switches. sRGB + ACES (exposure 0.95), PCFSoft.
  - HDRI `assets/hdri/sunset_jhbcentral_2k.hdr` loads async (never blocks start; old lighting until it lands, failure tolerated): RGBELoader -> PMREM -> `scene.environment` + `scene.background` (blur 0.03, intensity 0.40). r160 has no scene.backgroundRotation/environmentIntensity, so the equirect data is **column-shifted in memory** so its sun glow sits at the directional-sun azimuth, and IBL strength is applied via `material.envMapIntensity` (x0.75; base value per material preserved). Sun: warm 0xffb372 x4.4, 19 deg elevation, from left-behind of the default heading (-Z): lit backs/shoulders, shadows fall ahead-right. Fog colour is measured from the HDRI horizon band (linear on the composer path, display-referred on the direct path) so distant geometry never glows brighter than the sky.
  - Once the HDRI is in: hemisphere light x0.22, `level.sky` (procedural dome + skyline ring) hidden (HDRI has its own skyline), **MeshLambert/Phong materials are swapped for equivalent rough MeshStandard** (r160 Lambert ignores scene.environment and went black in shade; shared materials stay shared). Artists: prefer MeshStandardMaterial.
  - Shadows (medium/high): 2048 (high) / 1024 (medium) player-following, texel-snapped ortho frustum (40 m wide, centred 7 m ahead of the player), bias -0.0004, normalBias 0.035; casters farther than ~34 m toward the sun are clipped. castShadow/receiveShadow are applied by a periodic scene scan (every 15 ticks) to all lit non-translucent meshes incl. skinned humans (humans.js sets them false; look overrides). Opt-outs: `mesh.userData.ground` (receive only), `mesh.userData.noCast`, or a name matching /building|beams|glow|smoke|fire|cloth|scorch|pools|backdrop|facade|skyline|ring/ (setLOL: the merged `dress_building_*` shells were deliberately excluded — at 19 deg they threw ~50 m shadows across half the arena). Blob shadows are hidden on medium/high. Low: no shadows (blobs stay), no composer, MSAA canvas.
  - High composer (loaded lazily, low never downloads it): RenderPass -> GTAOPass (half-res, second geometry pass; drops out under render scale 0.7; sky/translucent fx hidden from its gbuffer pass, shadow map reused) -> UnrealBloom (0.25 / 0.6 / threshold 1.25) -> OutputPass (ACES+sRGB) -> SMAA -> grade pass (warm highlights / teal shadows, mild S-curve, vignette 0.34, grain 0.028, chromatic aberration 0.0035). Any composer failure falls back to the plain renderer automatically.
  - Two pooled warm PointLights (high; one on medium) are created once (constant light count -> no recompiles) for player / enemy muzzle flashes (55 ms, quadratic decay).
- **Integration:** `game.render(dt)` goes through `look.render`; `resize`, `setRenderScale` (scales composer pixel ratio) work; `__game.setQuality(q)`; **`__game.look` is still the legacy `look(yaw,pitch)` function** (QA scripts use it) with the render-look API attached as properties: `__game.look.info()`, `.ready`, `.setQuality()`; the raw object is `__game.lookFx`. `__game.stats()` now returns `{calls, triangles, geometries, textures, programs, quality, hdri, composer, shadows, look:info(), fx}` (renderer.info is reset once per frame by look, so calls/triangles are whole-frame totals incl. shadow + AO + post). With `?paused=1`, main.js waits (<=20 s) for HDRI + composer before `__gameReady`, so the first captured frame already has the final look; `performance` marks `wz:boot|assets|game|look-ready|first-frame`.
- **level.js:** ground = `asphalt_02` PBR at 3 m tiles (world-space 3-octave macro tint + damp-patch roughness via onBeforeCompile) + 14 `damaged_concrete_floor` patches along the route corridor and 9 `concrete_debris` patches elsewhere (one InstancedMesh each, alpha-masked, private PRNG: gameplay rng untouched); perimeter = `cracked_concrete_wall`, boxes with UVs in metres (3 m tile) + base grime gradient. Falls back to the old procedural textures (now on MeshStandard) when `getPBR` returns null. Colliders untouched. `level.sun`, `level.hemi`, `level.ground` exposed.
- **Combat feel (`combat.js`, `ctx.combat`):** travelling additive tracer streaks (pool 10, 260 m/s), brass casings (InstancedMesh, cap 24, ballistic arc, one bounce, shrink-fade after 2 s), bullet-impact decals (InstancedMesh cap 24, nearest-face normal for AABB hits / up for ground; used for player shots and raider bolts), muzzle light hook. Player: FOV kick +1.5 deg on fire (recovers ~150 ms) and +1.5 deg sprint, step-synchronised handheld sway + breathing, camera shake/sway disabled under `prefers-reduced-motion`. Raiders: death fall is eased with a slight bounce, random forward/back, twist, roll and slide (visual-only hash, not the gameplay rng).
- **Measured (headless SwiftShader, 960x540, not a GPU figure):** high = 205 draw calls / 352k tris per frame (shadow+AO+main+post), medium 118 / 233k, low 93 / 124k. Real-time SwiftShader is slow (low ~1 fps at scale 1; adaptive scale takes over); `?quality=low&paused=1` reaches `__gameReady` in ~10 s here (shader compile of ~40 IBL programs dominates), high ~27 s.
- Decisions/deviations: hemisphere light is kept (x0.22) for non-Standard materials; HDRI sun elevation is 8 deg but the directional sun sits at 19 deg (long shadows stay readable; glow still reads as the same sun).
- Tests: `node game/tests/look_smoke.mjs`, `node game/tests/logic_smoke.mjs --bot`, `node game/tests/ambush_check.mjs` all pass; browser scenario `browser_scenario_basic.mjs` on `?quality=low` and manual high/medium/low switch + render-scale + resize probes: no console errors.

## AAA setLOL — real props, set dressing, city backdrop [delivered, budget NOT yet met]
Files: `src/assets/props.js` (makeProp/PROP_KINDS/preload), NEW `props_core.js` (GLB templates, simplifier, batcher, PBR material factory), NEW `props_world.js` (makeSetDressing + backdrop). props.js no longer re-exports dressing.js (kept only as a fallback if my dressing yields nothing). Old props.js: /opt/data/cache/scratch/props_old.js.
- `preload()` loads 31 GLBs + both facade kits (tolerates failures); templates normalised (metres, grounded, centred), MeshStandardMaterial, merged per material, vertex-cluster simplified to per-template tri budgets (`MODELS[...].maxTris` in props_core.js).
- makeProp: same kinds/footprints; block = 4 simplified real jersey barriers + rubble fill (<=1.2 m); tram/door/gate/convoy/beacon/loader = procedural PBR (bevelled boxes, rivets, seams, real tyres on the convoy). Contracts kept: loader child `battery` (own emissive mat) + `armor`, door `lamp`, gate `gateLight`. Extra kinds: generator, jerrycans, tyres, car, trash, handtruck, crates, fence, pole, cement, propane. Door no longer has the shutter (draw calls).
- makeSetDressing(rng, level): 24 m chunks, each a THREE.LOD (hidden >62 m), static-batched per material; one fire + one smoke Points system (no lights), ground light pools, breach spill card; facade ring (factory kit, apartments on the N end) in two staggered rows with LOD (frames only <50 m). Same placement rules as before; `userData.update(dt,t)`, `userData.stats`.
- MEASURED (software GL, no composer): dressing+backdrop+level props ≈ 160 draws / 250k tris at a mid-route camera (shadows off). In the full game probe (composer+shadows+AO on) 606 calls / 1.1M tris. OVER the ≤120 draws / ≤150k target. Levers: lower `maxTris`, `LOD_CUT`/`BACK_FAR`, scatter count, backdrop module `maxTris` in props_world.js; or tell me to cut further.
- NOT visually QA'd in the final integrated game (only contact sheets + harness renders).

## setLOL — iteration 3 (items #2 #3 #4 #5) [code done; contrast A/B and facade look not visually verified]
Files: props_core.js (hazeMat, tintable, geoWorld extra arg, lamp/sec_light glass:'drop'), props_world.js.
- #2: hazeMat() mixes extra toward the live fogColor beyond 30 m (smoothstep 30->95 m, 0.55 on backdrop kit materials; 0.22 on shared proc materials, 34->100 m). Nothing inside 30 m is touched, so the 20 m raider is unchanged. look.js fog values untouched.
- #3: per-building frontage variant from its own PRNG (layout rng unchanged): 5 wall tints x 3 window-trim values via vertex-colour tint clones of the kit materials (no extra draws), 4 patterns (plain / floor bands / piers / single module + service storeys + heavy parapet), cornice runs. About 2.2k extra tris across all near-LOD chunks.
- #4: ground_decals: one merged-quad mesh (1 draw, 151 quads, canvas atlas of grit/scuff/faded paint/soot), polygonOffset, depthWrite off, no colliders, kept >=1.5 m off the route. Tram stops: pale-yellow edge paint + rail scuffs + grit aprons. Blocks and barrier lines: skids + grit fans + faded orange/white paint. Tyre piles: soot smudge + grit.
- #5: translucent street-lamp / security-light glass dropped. I assumed this glass was the "cone"; it was the only translucent lamp geometry I found. Fixtures, bulbs and ground pools kept; no new lights.
- Measured (low, SwiftShader, same session): 74 calls / 198069 tris with decals + facade extras disabled, 75 / 198599 with them (+1 draw, +0.27%). Console clean.

## ITER3 gamerLOL — #6 blob gate, #7 combat feedback, #8 gate, stall diagnosis
- #6: look.js blobs now visible iff `renderer.shadowMap.enabled && sun.castShadow` is false (was quality label; `?shadows=0` on medium now gets the patch). player.js `makeBlobShadow`: soft radial-gradient quad (2 tris, was 14-gon hard disc).
- #7: measured on low, 1280x720, 3 hits fx-on vs fx-off diff: muzzle flash ~240 changed px, visible 5 frames/shot (OK, untouched). Impact at 22 m was only ~17-20 px (speck) -> weapons.js `createEffects.spawn(kind, from, to, scale)` + `hitScale(dist)` (1x..2.4x by distance, player shots only); now ~120-135 px. No new draws.
- Stall (~30-70 s "idle" at t~3/9/12/17 s under SwiftShader): NOT a code stall. With rAF disabled after ready, __runq(60 chunks) had zero stalls except one draining the queued frames. Cause = main loop keeps rendering (paused only stops update) faster than SwiftShader consumes -> GPU command-queue backpressure. Fix in tooling (qaLOL): after `__gameReady` run `window.requestAnimationFrame=()=>0` (game.step(0)/__snap still renders) before bot stepping. No JS render >1.5 s seen, programs count constant.
