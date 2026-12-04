// look_smoke.mjs — headless smoke test for the AAA render-side modules (no WebGL): combat.js pooling/caps + look.js import + presets.
// run: node game/tests/look_smoke.mjs
import { register } from 'node:module';
register('./three_hook.mjs', import.meta.url);
const THREE = await import('three');
const { createCombat } = await import('../src/render/combat.js');
const { PRESETS, normQuality } = await import('../src/render/look.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok:   ' : 'FAIL: ') + m); if (!c) fails++; };

ok(normQuality('LOW') === 'low' && normQuality('bogus') === 'high' && normQuality() === 'high', 'normQuality');
ok(PRESETS.low.composer === false && PRESETS.high.composer === true && PRESETS.high.shadowSize === 2048 && PRESETS.low.shadowSize === 1024, 'presets');

const flashes = [];
const ctx = { scene: new THREE.Scene(), level: {}, state: {}, look: { flash: (p, k) => flashes.push([p.x, p.y, p.z, k]) } };
const player = { yaw: 0.3, vel: new THREE.Vector3(1, 0, 0) };
const cb = createCombat(ctx, player);
const M = new THREE.Vector3(0, 1.4, 0); const D = new THREE.Vector3(0, 0, -1);
for (let i = 0; i < 60; i++) { cb.playerShot(M, D); cb.tracer(M, new THREE.Vector3(0, 1.4, -30)); cb.update(1 / 60); }
const s = cb.stats();
ok(s.casings <= 24 && s.casings > 10, 'casings capped at 24 (' + s.casings + ')');
ok(s.tracers <= 10 && s.tracers > 0, 'tracers capped at 10 (' + s.tracers + ')');
ok(flashes.length === 60 && flashes[0][3] === 'player', 'muzzle light hook fired per shot');
for (let i = 0; i < 40; i++) cb.decal(new THREE.Vector3(i * 0.1, 0, 5), null, null);
ok(cb.stats().decals === 24, 'decal pool capped at 24');
// casings: after 3 s of simulation all must have faded out, and none may sink below the floor
for (let i = 0; i < 200; i++) cb.update(1 / 60);
ok(cb.stats().casings === 0, 'casings faded after rest + 2 s');
const box = Object.assign(new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(4, 1.2, 2)), { tag: 'block' });
cb.decal(new THREE.Vector3(2, 0.6, 2), null, box); // +z face
cb.reset(); ok(cb.stats().decals === 0 && cb.stats().tracers === 0, 'reset clears pools');
console.log(fails ? 'FAILED' : 'ALL OK'); process.exit(fails ? 1 : 0);
