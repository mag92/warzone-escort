# WARZONE: ESCORT — Project spec

## 1. Mission: Last Tram Out

A single-player, over-the-shoulder arcade shooter in a ruined tram depot. The last friendly convoy is waiting under a blue signal lamp. Rookie carries its missing ignition cell; the player is Rookie’s guardian. The central decision is **when to spend the last rounds in a magazine and when to ask Rookie to wait**.

- **Loop:** Read a flank warning → intercept enemies → reload or collect a pickup → clear Rookie to move. Rookie follows a fixed route at 1.1 m/s, not the player. A visible enemy within 12 m makes Rookie kneel and pause; after two clear seconds Rookie resumes unless manually held. HUD distinguishes **THREAT**, **YOUR HOLD**, **MOVING**, and **GATE LOCKED**.
- **Pressure:** Raiders have 50 HP and fire slow, bright bolts for 8 damage every 2 s with line of sight. They initially target Rookie; a player hit draws their attention for 4 s. Bolts stop on solid scenery. Player rifle: 25 damage, 6 shots/s, 24-round magazine, 144 reserve, 1.6 s reload. No friendly fire. Player/Rookie each have 100 HP.
- **Climax:** A chunky armored signal-loader guards the last gate. Its luminous battery opens for 3 s after each 2 s flashing charge; four cycles of accurate fire suffice (battery 300 HP, shell immune). During charge it marks a floor circle under the player, then discharges for 20 damage inside it. Rookie waits outside the gate until the loader falls.
- **End:** Rookie within 2 m of the convoy beacon wins. Either character at zero HP loses; resolve deaths before arrival on the same tick. Freeze combat, show outcome, escort distance and restart. Target first clear: 4–6 minutes.

## 2. Arena and beats

Meters, Y up, ground at `y=0`; pairs below are `(x,z)`. Solid boundary `x=±35, z=±72`. Player starts `(-4,65)`. Rookie’s waypoint polyline:

| Point | Position | Landmark / arrival event (once per run) |
|---|---|---|
| W0 | `(0,63)` | Cracked ticket hall; convoy radio and control prompt |
| W1 | `(-17,46)` | Overturned kiosk; 4 raiders from A |
| W2 | `(15,27)` | Broken tram crossing; 6 alternating B/A |
| W3 | `(-16,5)` | Bell tower stump; 8 alternating C/B |
| W4 | `(17,-17)` | Floodlit repair bay; 8 alternating D/C |
| W5 | `(-12,-39)` | Signal gate; loader at `(0,-50)`, 4 escorts from D |
| W6 | `(0,-65)` | Friendly outpost: cyan convoy, waiting unit, beacon |

Flank doors A `(-30,40)`, B `(30,20)`, C `(-30,-4)`, D `(30,-31)`. Telegraph each entry with amber light and directional chime for 1.5 s; release one raider every 2.5 s, max five active, queue excess. Route bends are marked with cyan sleepers. Waist-high blocks (4×1.2×2 m, XYZ) at `(-10,48),(9,33),(-9,9),(10,-12),(-6,-38)`; ruined tram shells (4×3×9) at `(22,45),(-23,22),(23,-3),(-23,-46)`. Use matching axis-aligned colliders, keep a 3 m route corridor clear, and clip camera against solids. One-use ammo cells (+72 reserve) at `(12,28),(14,-18)`; repair kits (+35 HP to both, capped) at `(-13,6),(-10,-40)`. Collect by player proximity ≤2 m.

## 3. Controls

WASD camera-relative movement, Shift sprint (cannot shoot), locked mouse yaw/pitch, LMB hold to fire through center reticle, R reload, Q toggle Rookie hold/advance (cannot override threat/gate). Camera behind right shoulder; reticle indicates obstruction if muzzle is blocked. Start button requests pointer lock; **Keyboard aim** starts without requesting it. On denial or Escape retain WASD, arrows for yaw/pitch, canvas click for one centered shot or hold for continuous fire. No jump required.

## 4. Build and module contracts

Serve `game/` statically. No build, remote requests, binary assets or runtime downloads. `index.html` sets importmap `{"three":"./vendor/three.module.js"}` before module entry. Three.js r160; generated geometry, canvas textures and WebAudio only.

Paths below relative to `game/`. Gameplay factories share `ctx={scene,camera,input,rng,level,state,sfx}`; `dt` is seconds. Actor handles expose `{root,hp,maxHp,update(dt)}`. World positions passed to effects/audio are `THREE.Vector3`. `state.phase` = `ready|playing|won|lost`.

| Owner / file | Contract |
|---|---|
| gamerLOL `index.html`, `src/main.js` | Canvas `#view`, HUD `#hud`; `boot()` wires renderer, resize, flags, input, fixed-step loop and debug handle. |
| gamerLOL `src/game.js` | `createGame({canvas,hud,seed})` returns debug handle below plus `update(dt),render()`. Owns update order: input/movement, wave AI, weapons/damage, ally/terminal checks, HUD. |
| gamerLOL `src/player.js` | `createPlayer(ctx)` returns actor plus `aimRay(),takeDamage(n)`; camera and collision movement. |
| gamerLOL `src/ally.js` | `createAlly(ctx)` returns actor plus `waypointIndex,status,toggleHold(),takeDamage(n)`; emits arrival via `state.lastWaypoint`. |
| gamerLOL `src/enemies.js` | `createEnemies(ctx,player,ally)` returns `{active,onWaypoint(i),update(dt),reset()}`; active actors expose `takeHit(n,part)` including loader battery. |
| gamerLOL `src/weapons.js` | `createRifle(ctx,player,enemies)` returns `{mag,reserve,fire(),reload(),update(dt)}`; nearest unobstructed ray hit, pooled effects. |
| gamerLOL `src/level.js` | `buildLevel(scene,rng)` places artist props; returns `{waypoints,doors,solids,pickups,beacon}` (Vector3 arrays, A–D Vector3 map, Box3 array, `{kind,pos,used}` array, Vector3 respectively). |
| gamerLOL `src/ui.js`; artistLOL `style.css` | `createHUD(node,{onStart,onRestart})` returns `{update(view)}`; `onStart(lock:boolean)`. View fields `phase,hp,allyHp,status,meters,mag,reserve,reloading,warning`. Style health bars, ammo, command state, start/end cards, boss warning; no layout shift. |
| artistLOL `src/assets/soldier.js` | `makeSoldier({team,palette}) → {root,parts:{head,torso,armL,armR,legL,legR,weapon}}`; Object3D feet origin, standing height 1.8, forward −Z. Shoulder/hip pivots rotate local X for gait; head yaw Y, weapon parented to right arm. Teams `guardian,rookie,raider`; palette array of hex colors. |
| artistLOL `src/assets/props.js` | `makeProp(kind) → Object3D`; kinds `block,tram,door,gate,convoy,beacon,ammo,kit,loader,rubble`. Ground-centered origin; loader child named `battery`. |
| artistLOL `src/assets/textures.js`, `sky.js` | `makeTexture(kind,seed) → THREE.Texture` (`concrete,metal,ground`); `makeSky(seed) → Object3D`. |
| artistLOL `src/assets/vfx.js` | `makeEffect(kind) → {root,reset(from,to),update(ageSeconds)}`; update returns false when expired. Kinds `flash,tracer,impact,explosion,smoke,sparks`; blood-free. |
| audioLOL `src/audio.js` | Named exports `sfx.play(name,{pos}={})`, `music.start()`, `music.stop()`, `unlockAudio()`; silent until gesture. Names `shot,bolt,reload,hit,door,hold,advance,pickup,charge,blast,win,lose`. |

**QA API:** `window.__game={state,player,ally,enemies,teleport(x,z),setGodMode(bool),start(),restart(),pause(),step(ticks),...}`. Teleport moves player only; god protects both friendlies. `?autostart=1&god=1&seed=N` bypasses menu without lock/audio; optional `&paused=1` waits at tick zero. Seed all variation; `step` while paused advances exact 1/60 s ticks and renders. Restart restores seed, actors, pickups, timers and route.

## 5. Integration order and acceptance

1. **productLOL:** freeze interfaces, coordinate table and outcome rules above; arbitrate changes before integration.
2. **artistLOL / audioLOL in parallel:** deliver named factory stubs and silent audio exports first. Import smoke test must instantiate every kind without a gesture. Then replace internals only; Rookie has a cyan pack, enemies amber silhouettes, exposed battery visibly pulses; mute must never block play.
3. **gamerLOL:** integrate stubs → walkable route/camera → waves, damage, escort and endings → HUD, flags and restart. Complete one non-god clear using fallback controls.
4. **qaLOL:** validate stub build early, repeat on final assets. File bugs with seed, tick, inputs, expected/actual and image; verify fixes on identical replay.

## 6. Ship gate

- Offline cold load, no console errors; playable in headless Chromium/software WebGL (≥30 average FPS at 960×540 in busiest wave; target ≤120 draw calls, ≤100k visible triangles).
- Verify pointer lock, denial, keyboard aim, Q precedence, reload, cover blocking, pickups, all ambushes, battery windows, convoy win, both loss paths and clean restart.
- Three timed non-god clears: median 4–6 minutes. No stuck Rookie, silent unmarked spawns or unreadable HUD.
- Deliver playable `game/` and final PNGs `screenshots/escort.png`, `loader.png`, `convoy-win.png` at 1280×720. Show Rookie under pressure, exposed boss battery, and actual victory respectively. Record seed/tick/input sequence per capture; identical replay reproduces framing and HUD.
