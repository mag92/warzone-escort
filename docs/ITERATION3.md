**Iteration 3 — 30 agent-minutes.** Prioritize what reads at 1280×720 with the composer **off**: raider identification, depth, and facade detail. Defer sky replacement; a sharper sky won’t separate a raider from a barricade.

| Priority | Owner / time | Change and acceptance test |
|---|---|---|
| 1 | artistLOL · 5m | **Separate raiders from Rookie and cover.** Give raiders a dark torso with a pale shoulder band using the existing material; avoid Rookie’s orange and HUD cyan. In two low-tier crops at 20–30 m, a reviewer must identify the raider within 2 seconds without the minimap. No scale or hitbox changes. |
| 2 | setLOL · 4m | **Layer the street in depth.** Tune scene fog toward the horizon color, starting beyond 30 m; no post pass. In the same combat view, distant window/brick contrast should drop ≥20% from baseline while the 20 m raider’s contrast changes <5%. |
| 3 | artistLOL · 5m | **Break up the brick boxes.** Bake lintels, cornice bands and varied window values into one procedural facade atlas. Spawn view must show ≥3 distinguishable frontage patterns, with no per-window meshes or added facade draws. |
| 4 | setLOL · 4m | **Anchor props to pavement.** Place batched scuffs, grit and faded paint at the tram stop, barricades and tire pile. Each cluster gets a distinct ground footprint visible on low; ≤1 added draw, no colliders, flicker or covered route markers. |
| 5 | setLOL · 2m | **Remove solid-looking lamp cones.** Keep fixtures and existing ground pools. Zero visible triangular beam edges at spawn on any tier; zero new lights. |
| 6 | gamerLOL · 2m | **Gate the player blob on actual shadow state**, not quality label. Shadows on: no polygon under boots. Shadows off: one soft contact patch. |
| 7 | gamerLOL · 3m | **Verify combat feedback before tuning.** Capture five confirmed hits on low. Each shot must show a muzzle flash and a distinct impact in frame-stepped playback; adjust only existing VFX visibility/lifetime if missing. |
| 8 | gamerLOL · 5m | **Release gate:** bot clears, zero console errors or black frames. Compare matched spawn/combat frames per tier on the same renderer: ≤2 extra draws and ≤2% extra triangles. Revert failing edits. |

**Do not touch:** escort AI, combat timing, collision, controls, HUD, sleeper markers, asset loading, HDRI/IBL, quality routing, composer or black-frame fallback. No new downloads, binaries or render passes.
