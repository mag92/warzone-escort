// compat.js (gamerLOL) — defensive asset loader. Dynamic-imports artist/audio modules and
// substitutes minimal fallbacks for anything missing or throwing, so the game never crashes
// because a sibling module is absent. Everything returned is safe to call.
import * as THREE from 'three';

const noop = () => {};
const silentSfx = { play: noop };
const silentMusic = { start: noop, stop: noop };

function lambert(c, extra) { return new THREE.MeshLambertMaterial(Object.assign({ color: c }, extra || {})); }
function basic(c, extra) { return new THREE.MeshBasicMaterial(Object.assign({ color: c }, extra || {})); }
function boxMesh(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

export function fallbackSoldier({ team = 'raider', palette } = {}) {
  const defs = { guardian: [0x3d4a35, 0x262b28, 0xe87a24], rookie: [0x4a5562, 0x2b333c, 0x2ce6ff], raider: [0x5c3428, 0x2a1f1d, 0xff941a] };
  const pal = Array.isArray(palette) && palette.length >= 3 ? palette : (defs[team] || defs.guardian);
  const a = lambert(pal[0]); const b = lambert(pal[1]); const c = basic(pal[2]);
  const root = new THREE.Group();
  const torso = new THREE.Group(); torso.position.set(0, 0.95, 0); root.add(torso);
  torso.add(boxMesh(0.44, 0.52, 0.26, a, 0, 0.18, 0));
  torso.add(boxMesh(0.3, 0.36, 0.16, team === 'rookie' ? c : b, 0, 0.2, 0.2));
  const head = new THREE.Group(); head.position.set(0, 0.5, 0); torso.add(head);
  head.add(boxMesh(0.28, 0.28, 0.28, b, 0, 0.14, 0));
  head.add(boxMesh(0.24, 0.07, 0.05, c, 0, 0.16, -0.14));
  const mkArm = (x) => { const g = new THREE.Group(); g.position.set(x, 0.38, 0); g.add(boxMesh(0.14, 0.54, 0.14, a, 0, -0.24, 0)); torso.add(g); return g; };
  const armL = mkArm(-0.29); const armR = mkArm(0.29);
  const weapon = new THREE.Group(); weapon.position.set(0, -0.44, -0.18);
  weapon.add(boxMesh(0.08, 0.14, 0.58, b, 0, 0, -0.16)); armR.add(weapon);
  const mkLeg = (x) => { const g = new THREE.Group(); g.position.set(x, 0.88, 0); g.add(boxMesh(0.17, 0.88, 0.18, b, 0, -0.44, 0)); root.add(g); return g; };
  const legL = mkLeg(-0.12); const legR = mkLeg(0.12);
  return { root, parts: { head, torso, armL, armR, legL, legR, weapon } };
}

export function fallbackProp(kind) {
  const root = new THREE.Group();
  const con = lambert(0x73706a); const met = lambert(0x484b4f); const cy = basic(0x35e8ff); const am = basic(0xff9d24);
  switch (kind) {
    case 'block': root.add(boxMesh(4, 1.2, 2, con, 0, 0.6, 0)); break;
    case 'tram': root.add(boxMesh(4, 3, 9, lambert(0x6e422e), 0, 1.5, 0)); break;
    case 'door': root.add(boxMesh(0.8, 3.4, 3.2, met, 0, 1.7, 0)); { const l = boxMesh(0.35, 0.35, 0.6, am.clone(), 0, 3.2, 0); l.name = 'lamp'; root.add(l); } break;
    case 'gate':
      root.add(boxMesh(1.2, 4.8, 1.2, met, -4.2, 2.4, 0), boxMesh(1.2, 4.8, 1.2, met, 4.2, 2.4, 0), boxMesh(9.8, 0.9, 1.4, met, 0, 4.5, 0)); break;
    case 'convoy': root.add(boxMesh(3.4, 2.4, 6.8, met, 0, 1.4, 0), boxMesh(2.2, 0.25, 0.5, cy, 0, 2.7, 2.2)); break;
    case 'beacon': root.add(boxMesh(1.4, 0.6, 1.4, met, 0, 0.3, 0), boxMesh(0.5, 4.5, 0.5, cy, 0, 2.6, 0)); break;
    case 'ammo': root.add(boxMesh(0.75, 0.5, 0.55, met, 0, 0.25, 0), boxMesh(0.78, 0.1, 0.58, am, 0, 0.35, 0)); break;
    case 'kit': root.add(boxMesh(0.7, 0.45, 0.55, con, 0, 0.225, 0), boxMesh(0.72, 0.12, 0.57, basic(0x42e685), 0, 0.32, 0)); break;
    case 'loader': {
      root.add(boxMesh(3.6, 2.8, 3.4, met, 0, 1.6, 0));
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.2, 10), basic(0xffaa22));
      b.name = 'battery'; b.position.set(0, 1.9, 1.55); root.add(b); break;
    }
    default: { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 0), con); m.position.y = 0.4; m.scale.set(1.3, 0.65, 1.1); root.add(m); }
  }
  return root;
}

const FX_DUR = { flash: 0.09, tracer: 0.14, impact: 0.35, explosion: 0.75, smoke: 1.4, sparks: 0.42 };
export function fallbackEffect(kind) {
  const root = new THREE.Group(); root.visible = false;
  const dur = FX_DUR[kind] || 0.35;
  const mat = new THREE.MeshBasicMaterial({ color: kind === 'smoke' ? 0x55524f : 0xffcf66, transparent: true, depthWrite: false, blending: kind === 'smoke' ? THREE.NormalBlending : THREE.AdditiveBlending });
  const mesh = new THREE.Mesh(kind === 'tracer' ? new THREE.BoxGeometry(0.06, 0.06, 1) : new THREE.OctahedronGeometry(0.35, 0), mat);
  root.add(mesh);
  const a = new THREE.Vector3(); const b = new THREE.Vector3();
  return {
    root,
    reset(from, to) {
      a.copy(from || a.set(0, 0, 0)); if (to) b.copy(to); else b.copy(a).add(new THREE.Vector3(0, 0, -1));
      root.visible = true; mat.opacity = 1;
      if (kind === 'tracer') { root.position.copy(a).lerp(b, 0.5); root.lookAt(b); mesh.scale.set(1, 1, Math.max(0.1, a.distanceTo(b))); }
      else { root.position.copy(a); mesh.scale.setScalar(0.4); }
    },
    update(age) {
      if (age < 0 || age >= dur) { root.visible = false; return false; }
      const u = age / dur; mat.opacity = 1 - u;
      if (kind !== 'tracer') mesh.scale.setScalar(0.2 + u * (kind === 'explosion' ? 3.2 : 0.8));
      return true;
    }
  };
}

function guard(fn, fb, label) {
  return function (...args) {
    try {
      const r = fn(...args);
      if (r) return r;
    } catch (e) { console.warn('[compat] ' + label + ' failed, using fallback', e); }
    return fb(...args);
  };
}

export function buildAssets(mods = {}) {
  const S = mods.soldier || {}; const P = mods.props || {}; const T = mods.tex || {}; const K = mods.sky || {}; const V = mods.vfx || {}; const A = mods.audio || {};
  const a = {};
  a.makeSoldier = typeof S.makeSoldier === 'function' ? guard(S.makeSoldier, fallbackSoldier, 'makeSoldier') : fallbackSoldier;
  a.animateSoldier = typeof S.animateSoldier === 'function' ? S.animateSoldier : null;
  a.makeProp = typeof P.makeProp === 'function' ? guard(P.makeProp, fallbackProp, 'makeProp') : fallbackProp;
  // optional (artistLOL iteration 2): makeSetDressing(rng, level) -> Object3D group of landmark clusters; null when the module lacks it
  a.makeSetDressing = typeof P.makeSetDressing === 'function' ? (rng, level) => { try { return P.makeSetDressing(rng, level) || null; } catch (e) { console.warn('[compat] makeSetDressing failed', e); return null; } } : null;
  a.makeTexture = typeof T.makeTexture === 'function' ? (k, s) => { try { return T.makeTexture(k, s); } catch (e) { return null; } } : () => null;
  a.makeSky = typeof K.makeSky === 'function' ? (s) => { try { return K.makeSky(s); } catch (e) { return null; } } : () => null;
  a.makeLights = typeof K.makeLights === 'function' ? () => { try { return K.makeLights(); } catch (e) { return null; } } : () => null;
  a.makeEffect = typeof V.makeEffect === 'function' ? guard(V.makeEffect, fallbackEffect, 'makeEffect') : fallbackEffect;
  const sfxRaw = A.sfx && typeof A.sfx.play === 'function' ? A.sfx : silentSfx;
  a.sfx = { play(name, opts) { try { sfxRaw.play(name, opts); } catch (e) { /* audio must never break play */ } } };
  const musRaw = A.music && typeof A.music.start === 'function' ? A.music : silentMusic;
  a.music = { start() { try { musRaw.start(); } catch (e) { /* */ } }, stop() { try { musRaw.stop && musRaw.stop(); } catch (e) { /* */ } } };
  a.setListener = typeof A.setListener === 'function' ? (p, f) => { try { A.setListener(p, f); } catch (e) { /* */ } } : noop;
  a.setIntensity = A.music && typeof A.music.setIntensity === 'function' ? (v) => { try { A.music.setIntensity(v); } catch (e) { /* */ } } : noop;
  a.unlockAudio = typeof A.unlockAudio === 'function' ? () => { try { return A.unlockAudio(); } catch (e) { /* */ } } : noop;
  return a;
}

async function tryImport(path) {
  try { return await import(path); } catch (e) { console.warn('[compat] could not import ' + path, e && e.message); return null; }
}

export async function loadAssets() {
  const [soldier, props, tex, sky, vfx, audio] = await Promise.all([
    tryImport('./assets/soldier.js'), tryImport('./assets/props.js'), tryImport('./assets/textures.js'),
    tryImport('./assets/sky.js'), tryImport('./assets/vfx.js'), tryImport('./audio.js')
  ]);
  const a = buildAssets({ soldier, props, tex, sky, vfx, audio });
  // AAA push: optional modules with `async preload()` (real PBR textures / glTF props / HDRI). Each is isolated: a failure never blocks the game.
  const surfaces = await tryImport('./assets/surfaces.js');
  a.getPBR = surfaces && typeof surfaces.getPBR === 'function' ? (n, ru, rv) => { try { return surfaces.getPBR(n, ru, rv); } catch (e) { return null; } } : () => null;
  await Promise.all([props, tex, sky, vfx, surfaces].map(async (m) => { try { if (m && typeof m.preload === 'function') await m.preload(); } catch (e) { console.warn('[compat] preload failed', e && e.message); } }));
  // realistic humans (real glTF characters, assets/humans.js); falls back to the procedural soldier when unavailable
  try {
    const H = await tryImport('./assets/humans.js');
    if (H && typeof H.preloadHumans === 'function') {
      const ok = await H.preloadHumans();
      if (ok) {
        const proc = a.makeSoldier;
        a.makeSoldier = (opts) => { try { const h = H.makeHuman(opts || {}); if (h) return h; } catch (e) { console.warn('[compat] makeHuman failed', e); } return proc(opts); };
        a.humans = true;
      }
    }
  } catch (e) { console.warn('[compat] humans unavailable', e); }
  return a;
}

// Synchronous all-fallback bundle (used by node tests / when loadAssets was skipped).
export function fallbackAssets() { return buildAssets({}); }
