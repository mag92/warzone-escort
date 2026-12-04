# WARZONE: ESCORT — AAA PUSH SPEC

**Art target:** one convincing dusk evacuation corridor. Warm light catches broken masonry and the escort’s shoulders; cool fill keeps faces readable; the route remains legible against a hazy skyline. Spend the frame budget on that image before adding effects.

**Shipping constraint:** static `game/`, r160 via the existing `three` import map, code-generated assets only. Do not package or request downloaded HDR/PBR/glTF files, including character or weapon binaries. Preserve the working actor, loadout and animation interfaces; bind procedural visuals to the existing rigs. Poly Haven asset names are visual briefs, not runtime dependencies. No build, CDN or new loader required.

## Delivery order — highest visual return first

**1 · MUST · Lighting and silhouette | artistLOL + gamerLOL | medium risk**  
Paths below are relative to `game/`. Artist owns `src/assets/sky.js`: `makeSky(seed)` returns `{background, environmentSource, sunDirection, fogColor}`. Generate a dusk panorama with broad cool sky, warm horizon and one bright sun sector; no city silhouettes baked into the lighting. Gamer owns `src/render/look.js`: `initLook(renderer,scene,quality)` returns `{update(playerPosition),dispose()}`. Bake procedural environment to PMREM **once**, use it on standard materials, then release intermediate targets. Use sRGB output, ACES Filmic, matched directional key and distance fog. Align side/back key with the visible sunset, not the camera. High: one texel-snapped, player-following 1024² PCFSoft shadow map covering 30 m; actors and nearby large props cast, pavement receives. Remove blobs on high; low uses contact patches instead.

**720p gate:** in shot 1, foreground, route and skyline read as three distinct depth bands; in shot 2 both boots and a barrier have attached shadows pointing away from the same key. No black face, bleached sky rectangle or visible shadow crawl during a slow pan.

**2 · MUST · Surfaces and scale | artistLOL | low risk**  
`src/assets/surfaces.js`: `makeSurfaceLibrary(seed)` returns shared standard materials keyed `asphalt`, `brick`, `spalledConcrete`, `iron`, `rubber`, `cloth`, `skin`, `gunMetal`. Generate albedo, height-derived normals and packed roughness/metalness from the **same** seeded features; color textures sRGB, data maps linear. Use metre-scaled UVs (brick course ≈0.08 m), vertex-color grime at wall bases and sparse irregular repair patches to break tiling. Bevel hero edges. Give weapon edges narrow highlights; keep stock, clothing and skin nonmetallic. **Gate:** in shot 3 a crack interrupts the grazing highlight, brick courses retain scale around corners, and no identical large stain appears twice. In shot 4 sleeve, stock and receiver read as different surfaces.

**3 · MUST · Replace box-city composition | artistLOL + gamerLOL | medium risk**  
Artist: `src/assets/city.js` exports `makeCityKit(materials,seed)` → `{makeProp(kind),makeSetDressing(bounds)}`. Prioritize chipped road barriers, ribbed drums, framed crates, sagging fence and hooded lamps. Beyond playable bounds, build two staggered facade rows with recessed window bays, exposed floor slabs and irregular parapets; instance repeated parts by material. Compose one recognizable landmark at the route turn. Gamer alone edits `compat.js` to initialize the kit inside existing async `loadAssets`; preserve `assets.makeProp(kind)` and existing fallback kinds. In `level.js`, replace visuals at current transforms; keep collider dimensions, navigation and spawn clearance unchanged. Units metres, +Y up, prop origin ground-center. **Gate:** shots 1/5 show no world edge, floating dressing or uninterrupted rectangular roofline; escort completes the original route without collision changes.

**4 · MUST · Local atmosphere and responsive action | artistLOL + gamerLOL | medium risk**  
Artist: `src/assets/fx.js`, `makeFX(scene,seed)` → `{emit(type,position,normal),update(dt)}`. Pool canvas-atlas smoke, flame, dust and sparks; depth-test, no depth writes; cap at 48 visible quads high/16 low. Place smoke behind subjects; imply shafts with at most two tapered translucent cards outside the route. Gamer: `src/game/feedback.js`, `onFeedback(event)` for `fire`, `impact`, `hurt`, `down`. Synchronize short flash, occasional tracer and surface-colored impact burst to existing events; pool 16 fading impact marks. High only: one reused, non-shadowing warm light for flash or fire. Brief additive upper-body flinch; no hitbox edits. Limit FOV kick to 2°, recover within 180 ms; disable shake/sway under reduced motion. **Gate:** shots 6/7 show origin and impact as distinct events; neither flash nor smoke obscures the escort marker.

**5 · MUST · Finish and mix | gamerLOL + audioLOL | low risk**  
Gamer: `src/ui/combatHud.css`, one accent for objective, separate damage cue, compact ammo typography, ≥16 px safe margin; no persistent center panel. Audio: `src/audio/finish.js`, `makeFinishAudio(ctx,master)` → `{event(kind,distanceM),dispose()}`; procedural near/distant tails, restrained debris ticks, duck ambience during escort callouts. Reuse context; cap eight voices. Gate: objective and ammo readable over sky and asphalt; callout intelligible through a firing burst.

**STRETCH, in order:** pooled tumbling casings; sparse roughness-only damp asphalt; subtle CSS vignette. Reject GTAO, bloom chain, screen-space reflections, chromatic aberration and grain: excessive fill cost or lost detail. No composer.

## qaLOL — release gate and eight-shot board

`?quality=high|low`, default high. QA owns `qa/aaa-shots.md`: record seed, camera transform, event tick, preset and frame stats for every capture; freeze simulation **after** the selected tick, not on a random animation frame. Capture actual gameplay at 1280×720, no offline grading.

1. Spawn wide: escort framed against warm route turn and layered skyline.
2. Side-on escort passing barrier: feet, face fill and shared shadow direction.
3. Low oblique street corner: asphalt repair, chipped curb, brick scale.
4. Shoulder close-up: weapon edge, cloth and facial material separation.
5. Reverse route view: landmark, facade depth and closed horizon.
6. Firing tick: localized flash, readable silhouette and minimal HUD.
7. Impact tick: surface debris, flinch and rising smoke at separate depths.
8. Escort arrival: objective transition readable against bright haze.

Run the same 60-second warmed route on a recorded midrange GPU at 1080p high: median frame ≤16.7 ms, p95 ≤22 ms. Log peak draws/triangles including shadows (targets ≤160/220k). SwiftShader: complete route at 720p low, median ≥20 fps; all eight high captures must render without shader errors, missing textures or context loss. Verify zero off-origin or binary-asset requests. If over budget, trim translucent coverage and distant batches before reducing hero materials or silhouette detail.
