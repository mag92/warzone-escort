// props_core.js (setLOL) — shared machinery for props.js / props_world.js:
//  * GLB template loading + normalisation (metres, grounded, centred, materials -> MeshStandardMaterial, merged per material)
//  * procedural spec baker (boxes / bevelled boxes / cylinders -> geometry per PBR material key, world-scaled UVs, AO vertex colours)
//  * static batcher (merges many placements into one geometry per material) used by the set dressing + city backdrop
//  * lazy material factory that uses surfaces.js getPBR() when available (fallback: plain vertex-colour standard materials)
// Everything is defensive: a missing model / texture never throws, callers get null / fallback materials.
import * as THREE from 'three';

export const EXT = { surf: null, vfx: null, legacy: null, loaded: false };
export const TPL = new Map(); // template name -> { parts:[{geo,mat}], size:Vector3, tris:number }
export const FACADES = { factory: null, apartments: null }; // name -> {geos:[{geo,mat,role}], ox,oy, w, h}
export const STATE = { glbOk: 0, glbFail: 0, facadeOk: false };

const warn = (...a) => { try { console.warn('[props]', ...a); } catch (e) { /* noop */ } };
export { warn };

// ------------------------------------------------------------------ small helpers
export function mulberry(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
export function composeM(x, y, z, ry = 0, s = 1, rx = 0, rz = 0, sy = null, sz = null, out = new THREE.Matrix4()) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(s, sy === null ? s : sy, sz === null ? s : sz);
  return out.compose(_p, _q, _s);
}

// ------------------------------------------------------------------ dynamic externals (never hard-fail the module graph)
export async function loadExternals() {
  if (EXT.loaded) return EXT;
  EXT.loaded = true;
  try { EXT.surf = await import('./surfaces.js'); } catch (e) { warn('surfaces.js unavailable', e && e.message); }
  try { EXT.vfx = await import('./vfx.js'); } catch (e) { warn('vfx.js unavailable', e && e.message); }
  try { EXT.legacy = await import('./dressing.js'); } catch (e) { /* optional legacy fallback */ }
  return EXT;
}
export function getPBR(name) {
  const names = Array.isArray(name) ? name : [name];
  for (const n of names) {
    try {
      if (EXT.surf && typeof EXT.surf.getPBR === 'function') { let m = EXT.surf.getPBR(n, 1, 1); if (m && !m.isMaterial && m.material) m = m.material; if (m && m.isMaterial) return m; }
    } catch (e) { /* try next */ }
  }
  return null;
}

// ------------------------------------------------------------------ material factory (lazy; created at makeProp time, after surfaces preload)
// key -> {pbr name, texture tile size (m), fallback colour, roughness, metalness, envMapIntensity}
const PROC = {
  conc:    { pbr: ['dirty_concrete', 'dirtyConcrete'],   tile: 2.0, fb: 0x8d8880, rough: 0.95, metal: 0.0 },
  concDk:  { pbr: ['damaged_concrete_floor', 'damagedConcrete'], tile: 2.0, fb: 0x5b5751, rough: 0.95, metal: 0.0 },
  crack:   { pbr: ['cracked_concrete_wall', 'crackedConcrete'], tile: 1.6, fb: 0xa59f94, rough: 0.95, metal: 0.0 },
  rubble:  { pbr: ['concrete_debris', 'debris'],          tile: 1.0, fb: 0x7a746c, rough: 1.0, metal: 0.0 },
  brick:   { pbr: ['factory_brick', 'factoryBrick'],    tile: 1.3, fb: 0x7b5a48, rough: 0.95, metal: 0.0 },
  brickB:  { pbr: ['broken_brick_wall', 'brokenBrick'],     tile: 1.5, fb: 0x86513a, rough: 0.95, metal: 0.0 },
  iron:    { pbr: ['corrugated_iron', 'corrugated'],      tile: 1.0, fb: 0x6f7774, rough: 0.85, metal: 0.55 },
  rust:    { pbr: ['rusty_metal_02', 'rustyMetal'],      tile: 1.0, fb: 0x8a6a3a, rough: 0.9, metal: 0.45 },
  asphalt: { pbr: ['asphalt_02', 'asphalt'],         tile: 2.0, fb: 0x4a4947, rough: 0.97, metal: 0.0 },
  burned:  { pbr: ['burned_ground_01', 'burned'],          tile: 1.2, fb: 0x3a3532, rough: 1.0, metal: 0.0 },
  glass:   { pbr: null, fb: 0xffffff, rough: 0.1, metal: 0.2 },
  dark:    { pbr: null, fb: 0xffffff, rough: 1.0, metal: 0.0 },
  steel:   { pbr: null, fb: 0xffffff, rough: 0.5, metal: 0.8 },   // plain: vertex colour is the whole colour
  paint:   { pbr: null, fb: 0xffffff, rough: 0.62, metal: 0.25 },
  rubber:  { pbr: null, fb: 0xffffff, rough: 0.92, metal: 0.0 },
  cloth:   { pbr: null, fb: 0xffffff, rough: 1.0, metal: 0.0 },
  wood:    { pbr: null, fb: 0xffffff, rough: 0.9, metal: 0.0 }
};
// fewer distinct materials per prop => fewer draw calls: families share one textured/plain material, the tint (vertex colour) differentiates
const KEYMAP = { concDk: 'conc', crack: 'conc', rubble: 'conc', burned: 'conc', asphalt: 'conc', rustD: 'rust', rustM: 'rust', brickB: 'brick', paint: 'rubber', cloth: 'rubber', wood: 'rubber', dark: 'rubber', glass: 'steel' };
const KEYGAIN = { crack: 1.2, rubble: 1.15 };
export function canonKey(k) { return KEYMAP[k] || k; }
// distance haze (setLOL, iteration 3): extra mix toward the scene fog colour beyond `start` metres, on top of the linear scene fog.
// Raiders / props inside ~30 m are untouched; distant brick + windows lose contrast. Uses the live fogColor uniform, so it follows look.js.
export function hazeMat(m, strength = 0.35, start = 30, end = 110) {
  if (!m || m.userData.hazed) return m;
  try {
    m.userData.hazed = true;
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      if (prev) { try { prev(sh, r); } catch (e) { /* ignore */ } }
      try {
        sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `#include <fog_fragment>
#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, ${strength.toFixed(3)} * smoothstep(${start.toFixed(1)}, ${end.toFixed(1)}, vFogDepth));
#endif`);
      } catch (e) { /* ignore */ }
    };
    const k = 'haze' + strength.toFixed(2) + '_' + start + '_' + end;
    const prevKey = m.customProgramCacheKey;
    m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + k; };
    m.needsUpdate = true;
  } catch (e) { /* ignore */ }
  return m;
}
// vertex-colour-tintable clone of a (textured) kit material: per-instance tint through the item `col`, no extra draw calls per variant
const TINTED = new Map();
export function tintable(m, haze) {
  if (!m) return m;
  let t = TINTED.get(m);
  if (t) return t;
  t = m.clone(); t.vertexColors = true; t.name = (m.name || 'kit') + '_tint'; t.userData = Object.assign({}, m.userData, { hazed: false });
  if (t.envMapIntensity === undefined) t.envMapIntensity = 1;
  if (haze) hazeMat(t, haze.strength, haze.start, haze.end);
  t.needsUpdate = true; TINTED.set(m, t);
  return t;
}
const MATS = new Map();
export function tileOf(key) { return (PROC[key] && PROC[key].tile) || 1.5; }
export function procMat(key0) {
  const key = canonKey(key0);
  let m = MATS.get(key);
  if (m) return m;
  const d = PROC[key] || PROC.conc;
  const base = d.pbr ? getPBR(d.pbr) : null;
  if (base) {
    m = base.clone();
    m.vertexColors = true;
    m.envMapIntensity = 1;
    m.name = 'proc_' + key;
    if (d.metal === 0) m.metalness = Math.min(m.metalness, 0.15);
  } else {
    m = new THREE.MeshStandardMaterial({ color: d.pbr ? d.fb : 0xffffff, vertexColors: true, roughness: d.rough, metalness: d.metal, envMapIntensity: 1 });
    m.name = 'proc_' + key + '_plain';
  }
  m.userData.procKey = key;
  hazeMat(m, 0.22, 34, 100);
  MATS.set(key, m);
  return m;
}
// emissive flat materials (shared; never mutated by callers unless they clone)
const GLOWS = new Map();
export function glowMat(name) {
  let m = GLOWS.get(name);
  if (m) return m;
  const D = {
    cyan:  { color: 0x2cc8e0, emissive: 0x14c8f0, ei: 1.25 },
    amber: { color: 0xffb238, emissive: 0xff7b00, ei: 1.4 },
    green: { color: 0x48f08e, emissive: 0x18c460, ei: 1.3 },
    warm:  { color: 0xfff0cc, emissive: 0xffcc77, ei: 2.2 },
    cool:  { color: 0xeaf4ff, emissive: 0xbcd8ff, ei: 2.4 },
    red:   { color: 0xff6a4a, emissive: 0xff2a10, ei: 1.5 },
    ember: { color: 0xff9a3a, emissive: 0xff5a12, ei: 2.0 },
    win:   { color: 0xffb060, emissive: 0xff8a30, ei: 1.0 }
  }[name] || { color: 0xffffff, emissive: 0xffffff, ei: 1 };
  m = new THREE.MeshStandardMaterial({ color: D.color, emissive: D.emissive, emissiveIntensity: D.ei, roughness: 0.3, metalness: 0.05 });
  m.name = 'glow_' + name; GLOWS.set(name, m);
  return m;
}

// ------------------------------------------------------------------ GLB -> MeshStandardMaterial conversion
const MATC = new Map();
function convertMaterial(src, cfg) {
  if (!src) return new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.9 });
  const key = src.uuid + (cfg && cfg.keySuffix ? cfg.keySuffix : '');
  if (MATC.has(key)) return MATC.get(key);
  const nm = String(src.name || '');
  let m = src;
  if (!src.isMeshStandardMaterial || src.isMeshPhysicalMaterial) {
    m = new THREE.MeshStandardMaterial();
    for (const k of ['color', 'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissive', 'emissiveMap', 'alphaMap']) { if (src[k] !== undefined) m[k] = src[k] && src[k].clone && src[k].isColor ? src[k].clone() : src[k]; }
    for (const k of ['roughness', 'metalness', 'emissiveIntensity', 'aoMapIntensity', 'alphaTest', 'opacity', 'side', 'transparent', 'normalScale']) { if (src[k] !== undefined) m[k] = src[k] && src[k].clone ? src[k].clone() : src[k]; }
    m.name = nm;
  } else {
    m = src.clone(); m.name = nm;
  }
  const isGlass = /glass/i.test(nm);
  const isBulb = /bulb/i.test(nm);
  if (isGlass) {
    if (cfg && cfg.glass === 'emissive') {
      m.map = null; m.alphaMap = null; m.transparent = false; m.opacity = 1; m.depthWrite = true;
      m.color.set(0xfff4dc); m.emissive.set(0xffe2a8); m.emissiveIntensity = 3.2; m.emissiveMap = null; m.roughness = 0.4; m.metalness = 0; m.side = THREE.FrontSide;
    } else {
      m.transparent = true; m.opacity = Math.min(m.opacity, 0.55); m.depthWrite = false;
    }
  } else if (m.transparent && src.alphaMap == null && !isBulb) {
    // BLEND wire/foliage-like materials -> alpha-test cutout (no sorting, no overdraw trouble)
    m.alphaTest = 0.42; m.transparent = false; m.depthWrite = true;
  }
  if (isBulb) { m.emissive.set(0xffc880); m.emissiveIntensity = 2.4; m.emissiveMap = null; }
  m.envMapIntensity = 1;
  if (!m.roughnessMap) m.roughness = Math.min(1, (m.roughness === undefined ? 0.8 : m.roughness) + 0.08);
  if (m.aoMap && m.aoMap.channel !== 0) m.aoMap = null;
  if (m.map) { m.map.colorSpace = THREE.SRGBColorSpace; m.map.anisotropy = 4; }
  if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  if (m.normalMap) m.normalMap.anisotropy = 4;
  m.vertexColors = false;
  if (cfg && cfg.matFix) { try { cfg.matFix(m, nm); } catch (e) { /* ignore */ } }
  m.needsUpdate = true;
  MATC.set(key, m);
  return m;
}
export function isGlassMat(m) { return /glass/i.test(String(m && m.name || '')); }

// ------------------------------------------------------------------ geometry merging with transforms
// item: { geo, m:Matrix4|null, col:[r,g,b]|null, uvw:number (metres per UV unit; 0 = keep geo uv), ao:[h0,k0]|null }
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _m4 = new THREE.Matrix4();
export function mergeItems(items, withColor) {
  let nv = 0; let ni = 0;
  for (const it of items) { const g = it.geo; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const P = new Float32Array(nv * 3); const N = new Float32Array(nv * 3); const U = new Float32Array(nv * 2);
  const Cc = withColor ? new Float32Array(nv * 3) : null;
  const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0; let io = 0;
  for (const it of items) {
    const g = it.geo; const pa = g.attributes.position; const na = g.attributes.normal; const ua = g.attributes.uv; const cnt = pa.count;
    const m = it.m || _m4.identity();
    _nm.getNormalMatrix(m);
    const col = it.col; const uvw = it.uvw || 0; const ao = it.ao; const ca = g.attributes.color;
    for (let i = 0; i < cnt; i++) {
      _v.fromBufferAttribute(pa, i).applyMatrix4(m);
      if (na) _n.fromBufferAttribute(na, i).applyMatrix3(_nm).normalize(); else _n.set(0, 1, 0);
      const j = (vo + i) * 3;
      P[j] = _v.x; P[j + 1] = _v.y; P[j + 2] = _v.z; N[j] = _n.x; N[j + 1] = _n.y; N[j + 2] = _n.z;
      if (uvw > 0) {
        const ax = Math.abs(_n.x); const ay = Math.abs(_n.y); const az = Math.abs(_n.z);
        let u; let w;
        if (ax >= ay && ax >= az) { u = _v.z; w = _v.y; } else if (ay >= az) { u = _v.x; w = _v.z; } else { u = _v.x; w = _v.y; }
        U[(vo + i) * 2] = u / uvw; U[(vo + i) * 2 + 1] = w / uvw;
      } else if (ua) { U[(vo + i) * 2] = ua.getX(i); U[(vo + i) * 2 + 1] = ua.getY(i); }
      if (Cc) {
        let r = 1; let gg = 1; let b = 1;
        if (ca) { r = ca.getX(i); gg = ca.getY(i); b = ca.getZ(i); }
        if (col) { r *= col[0]; gg *= col[1]; b *= col[2]; }
        if (ao) { const h = Math.min(1, Math.max(0, (_v.y - (it.baseY || 0)) / ao[0])); const k = (ao[1] + (1 - ao[1]) * h) * (0.92 + 0.12 * Math.max(0, _n.y)); r *= k; gg *= k; b *= k; }
        Cc[j] = r; Cc[j + 1] = gg; Cc[j + 2] = b;
      }
    }
    if (g.index) { const ia = g.index.array; for (let i = 0; i < ia.length; i++) I[io + i] = ia[i] + vo; io += ia.length; } else { for (let i = 0; i < cnt; i++) I[io + i] = vo + i; io += cnt; }
    vo += cnt;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  if (Cc) out.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
  out.setIndex(new THREE.BufferAttribute(I, 1));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}


// ------------------------------------------------------------------ vertex-clustering simplifier (grid + uv-cell), used to hit per-template triangle budgets
export function simplifyGeometry(geo, targetTris) {
  const ia = geo.index && geo.index.array; if (!ia) return geo;
  const nt = ia.length / 3; if (nt <= targetTris * 1.08) return geo;
  const pa = geo.attributes.position; const na = geo.attributes.normal; const ua = geo.attributes.uv; const nv = pa.count;
  const P = new Float32Array(nv * 3); const N = new Float32Array(nv * 3); const U = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) { P[i * 3] = pa.getX(i); P[i * 3 + 1] = pa.getY(i); P[i * 3 + 2] = pa.getZ(i); N[i * 3] = na.getX(i); N[i * 3 + 1] = na.getY(i); N[i * 3 + 2] = na.getZ(i); U[i * 2] = ua.getX(i); U[i * 2 + 1] = ua.getY(i); }
  geo.computeBoundingBox(); const bb = geo.boundingBox; const dim = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) || 1;
  const ids = new Int32Array(nv); const UVQ = 20;
  function run(cell) {
    const map = new Map(); let n = 0; const inv = 1 / cell;
    for (let i = 0; i < nv; i++) {
      const kx = Math.floor((P[i * 3] - bb.min.x) * inv); const ky = Math.floor((P[i * 3 + 1] - bb.min.y) * inv); const kz = Math.floor((P[i * 3 + 2] - bb.min.z) * inv);
      const ku = (Math.floor(U[i * 2] * UVQ) + 512) & 1023; const kv = (Math.floor(U[i * 2 + 1] * UVQ) + 512) & 1023;
      const key = (((kx * 2048 + ky) * 2048 + kz) * 1024 + ku) * 1024 + kv;
      let id = map.get(key); if (id === undefined) { id = n++; map.set(key, id); }
      ids[i] = id;
    }
    let keep = 0;
    for (let t = 0; t < nt; t++) { const a = ids[ia[t * 3]]; const b = ids[ia[t * 3 + 1]]; const c = ids[ia[t * 3 + 2]]; if (a !== b && b !== c && a !== c) keep++; }
    return { n, keep };
  }
  let lo = dim / 380; let hi = dim; let best = null;
  for (let it = 0; it < 14; it++) {
    const mid = Math.sqrt(lo * hi); const r = run(mid);
    if (r.keep > targetTris) lo = mid; else { hi = mid; best = mid; }
  }
  const cell = best || hi; const r = run(cell);
  const cp = new Float32Array(r.n * 3); const cn = new Float32Array(r.n * 3); const cu = new Float32Array(r.n * 2); const cnt = new Float32Array(r.n);
  for (let i = 0; i < nv; i++) { const id = ids[i]; cp[id * 3] += P[i * 3]; cp[id * 3 + 1] += P[i * 3 + 1]; cp[id * 3 + 2] += P[i * 3 + 2]; cn[id * 3] += N[i * 3]; cn[id * 3 + 1] += N[i * 3 + 1]; cn[id * 3 + 2] += N[i * 3 + 2]; cu[id * 2] += U[i * 2]; cu[id * 2 + 1] += U[i * 2 + 1]; cnt[id]++; }
  for (let id = 0; id < r.n; id++) {
    const k = 1 / cnt[id]; cp[id * 3] *= k; cp[id * 3 + 1] *= k; cp[id * 3 + 2] *= k; cu[id * 2] *= k; cu[id * 2 + 1] *= k;
    const l = Math.hypot(cn[id * 3], cn[id * 3 + 1], cn[id * 3 + 2]) || 1; cn[id * 3] /= l; cn[id * 3 + 1] /= l; cn[id * 3 + 2] /= l;
  }
  const out = []; for (let t = 0; t < nt; t++) { const a = ids[ia[t * 3]]; const b = ids[ia[t * 3 + 1]]; const c = ids[ia[t * 3 + 2]]; if (a !== b && b !== c && a !== c) out.push(a, b, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(cp, 3)); g.setAttribute('normal', new THREE.BufferAttribute(cn, 3)); g.setAttribute('uv', new THREE.BufferAttribute(cu, 2));
  g.setIndex(new THREE.BufferAttribute(r.n > 65535 ? new Uint32Array(out) : new Uint16Array(out), 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ GLB template preparation
function geoNormalise(g) {
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  g.morphAttributes = {};
  return g;
}
function ancestorNames(o) { const out = []; let c = o; while (c) { if (c.name) out.push(c.name); c = c.parent; } return out; }

// cfg: {scale, rx, ry, rz, pick(name)->bool, anchor(name)->bool, ground=true, centre=true, glass:'emissive'|'keep'|'drop', matFix(m,name)}
export function collectMeshes(gltf, cfg) {
  const root = gltf.scene; root.updateMatrixWorld(true);
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || o.isSkinnedMesh) return;
    if (cfg.pick) { const names = ancestorNames(o); if (!names.some((n) => cfg.pick(n))) return; }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    let top = o; while (top.parent && top.parent !== root) top = top.parent;
    if (o.geometry.groups && o.geometry.groups.length > 1 && mats.length > 1) {
      // split multi-material geometry by group
      const src = o.geometry; const idx = src.index;
      for (const gr of src.groups) {
        const g = new THREE.BufferGeometry();
        for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]);
        if (idx) { g.setIndex(new THREE.BufferAttribute(idx.array.slice(gr.start, gr.start + gr.count), 1)); }
        out.push({ mesh: o, geo: g, srcMat: mats[gr.materialIndex], names: ancestorNames(o), top: top.name });
      }
    } else out.push({ mesh: o, geo: o.geometry.clone(), srcMat: mats[0], names: ancestorNames(o), top: top.name });
  });
  return out;
}

export function prepareTemplate(name, gltf, cfg = {}) {
  const found = collectMeshes(gltf, cfg);
  if (!found.length) throw new Error('no meshes for ' + name);
  const s = cfg.scale || 1;
  const pre = new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().setFromEuler(new THREE.Euler(cfg.rx || 0, cfg.ry || 0, cfg.rz || 0, 'YXZ')), new THREE.Vector3(s, s, s));
  const items = [];
  for (const f of found) {
    const mat = convertMaterial(f.srcMat, cfg);
    if (cfg.glass === 'drop' && isGlassMat(mat)) continue;
    const g = geoNormalise(f.geo);
    g.applyMatrix4(_m4.multiplyMatrices(pre, f.mesh.matrixWorld));
    items.push({ geo: g, mat, names: f.names });
  }
  if (!items.length) throw new Error('all dropped ' + name);
  // bbox (anchor nodes define XZ centre if given)
  const box = new THREE.Box3(); const abox = new THREE.Box3();
  for (const it of items) { it.geo.computeBoundingBox(); box.union(it.geo.boundingBox); if (cfg.anchor && it.names.some((n) => cfg.anchor(n))) abox.union(it.geo.boundingBox); }
  const cbox = abox.isEmpty() ? box : abox;
  const cx = cfg.centre === false ? 0 : (cbox.min.x + cbox.max.x) / 2;
  const cz = cfg.centre === false ? 0 : (cbox.min.z + cbox.max.z) / 2;
  const cy = cfg.keepY ? 0 : (cfg.ground === false ? (cfg.centre === false ? 0 : (box.min.y + box.max.y) / 2) : box.min.y);
  const T = new THREE.Matrix4().makeTranslation(-cx, -cy, -cz);
  const byMat = new Map();
  for (const it of items) { it.geo.applyMatrix4(T); if (!byMat.has(it.mat)) byMat.set(it.mat, []); byMat.get(it.mat).push({ geo: it.geo, m: null }); }
  const parts = []; let tris = 0; let tris0 = 0;
  for (const it of items) tris0 += it.geo.index ? it.geo.index.count / 3 : it.geo.attributes.position.count / 3;
  const ratio = cfg.maxTris && tris0 > cfg.maxTris ? cfg.maxTris / tris0 : 1;
  const merged = [];
  for (const [mat, list] of byMat) {
    if (ratio < 1) {
      for (const e of list) { // simplify node by node: thin parts (poles, rods) keep their few triangles
        const nt = e.geo.index ? e.geo.index.count / 3 : 0;
        if (nt > 500) { try { e.geo = simplifyGeometry(e.geo, Math.max(120, Math.round(nt * ratio))); } catch (err) { warn('simplify failed', name, err && err.message); } }
      }
    }
    const geo = mergeItems(list, false); tris += geo.index.count / 3; parts.push({ geo, mat });
  }
  const size = new THREE.Vector3(); box.getSize(size);
  const tpl = { name, parts, size, tris, tris0, box: new THREE.Box3(new THREE.Vector3(box.min.x - cx, box.min.y - cy, box.min.z - cz), new THREE.Vector3(box.max.x - cx, box.max.y - cy, box.max.z - cz)) };
  TPL.set(name, tpl);
  return tpl;
}

// Mesh group for ONE placement (shares geometry + material with every other placement)
export function modelGroup(name, opts = {}) {
  const t = TPL.get(name);
  if (!t) return null;
  const g = new THREE.Group(); g.name = 'm_' + name;
  for (const p of t.parts) {
    const mesh = new THREE.Mesh(p.geo, opts.mat || p.mat);
    mesh.castShadow = opts.cast !== false && !(p.mat.transparent); mesh.receiveShadow = opts.receive !== false;
    g.add(mesh);
  }
  return g;
}

// ------------------------------------------------------------------ procedural geometry
const UNIT = {};
function unitGeo(t) {
  if (UNIT[t]) return UNIT[t];
  let g;
  switch (t) {
    case 'cyl': g = new THREE.CylinderGeometry(0.5, 0.5, 1, 14); break;
    case 'cyl6': g = new THREE.CylinderGeometry(0.5, 0.5, 1, 6); break;
    case 'cyl8': g = new THREE.CylinderGeometry(0.5, 0.5, 1, 8); break;
    case 'cone': g = new THREE.ConeGeometry(0.5, 1, 8); break;
    case 'dodeca': g = new THREE.DodecahedronGeometry(0.5, 0); break;
    case 'octa': g = new THREE.OctahedronGeometry(0.5, 0); break;
    case 'box': default: g = new THREE.BoxGeometry(1, 1, 1); break;
  }
  UNIT[t] = g; return g;
}
const RBOX = new Map();
// bevelled box with real dimensions (three's RoundedBoxGeometry algorithm, 1 bevel segment -> chamfer-ish, 108 tris)
export function rboxGeo(w, h, d, r = 0.04) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const key = [w, h, d, r].map((v) => v.toFixed(3)).join('_');
  let g = RBOX.get(key); if (g) return g;
  const segs = 3;
  const base = new THREE.BoxGeometry(1, 1, 1, segs, segs, segs).toNonIndexed();
  const pos = base.attributes.position.array; const nor = base.attributes.normal.array;
  const half = 0.5 / segs; const bx = w / 2 - r; const by = h / 2 - r; const bz = d / 2 - r;
  for (let i = 0; i < pos.length; i += 3) {
    let nx = pos[i]; let ny = pos[i + 1]; let nz = pos[i + 2];
    const sx = Math.sign(nx); const sy = Math.sign(ny); const sz = Math.sign(nz);
    nx -= sx * half; ny -= sy * half; nz -= sz * half;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    pos[i] = bx * sx + nx * r; pos[i + 1] = by * sy + ny * r; pos[i + 2] = bz * sz + nz * r;
    nor[i] = nx; nor[i + 1] = ny; nor[i + 2] = nz;
  }
  base.deleteAttribute('uv');
  base.computeBoundingBox(); base.computeBoundingSphere();
  RBOX.set(key, base);
  return base;
}

const _col = new THREE.Color();
// spec: {t,m,x,y,z,rx,ry,rz,sx,sy,sz,c,r}  ('rbox': sx,sy,sz = real dims, r = bevel).   m = PROC material key
// returns { key: BufferGeometry } (position/normal/uv(world, metres/tile)/color)
export function bakeSpecs(specs, opt = {}) {
  const aoH = opt.aoH === undefined ? 1.2 : opt.aoH; const ao0 = opt.ao0 === undefined ? 0.7 : opt.ao0;
  const groups = new Map();
  const mat = new THREE.Matrix4();
  for (const s of specs) {
    const key0 = s.m || opt.m || 'conc'; const key = key0.startsWith('glow:') ? key0 : canonKey(key0);
    const gain = KEYGAIN[key0] || 1;
    const t = s.t || 'box';
    let geo; let sc = [s.sx === undefined ? 1 : s.sx, s.sy === undefined ? 1 : s.sy, s.sz === undefined ? 1 : s.sz];
    if (t === 'rbox') { geo = rboxGeo(sc[0], sc[1], sc[2], s.r === undefined ? 0.04 : s.r); sc = [1, 1, 1]; } else geo = unitGeo(t);
    composeM(s.x || 0, s.y || 0, s.z || 0, s.ry || 0, sc[0], s.rx || 0, s.rz || 0, sc[1], sc[2], mat);
    const boost = (s.boost || 1) * gain;
    let col;
    if (Array.isArray(s.c)) col = [s.c[0] * boost, s.c[1] * boost, s.c[2] * boost];
    else { _col.set(s.c === undefined ? 0xffffff : s.c); col = [_col.r * boost, _col.g * boost, _col.b * boost]; }
    const item = { geo, m: mat.clone(), col, uvw: tileOf(key), ao: (s.boost || 1) > 1 ? null : [aoH, ao0] };
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const out = {};
  for (const [key, list] of groups) out[key] = mergeItems(list, true);
  return out;
}
const PCACHE = new Map();
export function cachedProc(name, builder) {
  let v = PCACHE.get(name); if (!v) { v = builder(); PCACHE.set(name, v); }
  return v;
}
// Group of meshes (one per material key) from baked proc geometries
export function procGroup(geos, opts = {}) {
  const g = new THREE.Group();
  for (const key of Object.keys(geos)) {
    let mat;
    if (key.startsWith('glow:')) mat = glowMat(key.slice(5)); else mat = procMat(key);
    const mesh = new THREE.Mesh(geos[key], mat);
    mesh.castShadow = opts.cast !== false && !key.startsWith('glow:'); mesh.receiveShadow = opts.receive !== false;
    mesh.name = 'proc_' + key;
    g.add(mesh);
  }
  return g;
}

// ------------------------------------------------------------------ static batcher
// Collects placements (GLB templates, proc specs, raw geometry) relative to origin (ox,oz) and merges per material.
export class Batch {
  constructor(ox = 0, oz = 0) { this.ox = ox; this.oz = oz; this.map = new Map(); this.tris = 0; this.n = 0; this.use = {}; }
  _push(mat, item) {
    let l = this.map.get(mat); if (!l) { l = []; this.map.set(mat, l); }
    l.push(item); this.tris += (item.geo.index ? item.geo.index.count : item.geo.attributes.position.count) / 3; this.n++;
  }
  // template placement. opts: {rx, rz, sy, sz, col}
  model(name, x, y, z, ry = 0, s = 1, opts = null) {
    const t = TPL.get(name); if (!t) return false;
    this.use[name] = (this.use[name] || 0) + 1;
    const m = composeM(x - this.ox, y, z - this.oz, ry, s, opts && opts.rx || 0, opts && opts.rz || 0, opts && opts.sy !== undefined ? opts.sy : null, opts && opts.sz !== undefined ? opts.sz : null);
    for (const p of t.parts) this._push(p.mat, { geo: p.geo, m: m.clone(), col: null, uvw: 0, ao: null });
    return true;
  }
  geo(geo, mat, matrix, extra = {}) { this._push(mat, Object.assign({ geo, m: matrix.clone() }, extra)); }
  // matrix-world prebuilt geometry (already in the batch's local frame)
  specs(specs, opt) {
    const baked = bakeSpecs(specs.map((s) => Object.assign({}, s, { x: (s.x || 0) - this.ox, z: (s.z || 0) - this.oz })), opt);
    for (const k of Object.keys(baked)) this._push(k.startsWith('glow:') ? glowMat(k.slice(5)) : procMat(k), { geo: baked[k], m: null, col: null, uvw: 0, ao: null, withColor: true });
  }
  // geometry that is already in kit/world space; matrix = full world transform (batch origin is subtracted here)
  geoWorld(geo, mat, matrix, extra = {}) {
    const m = matrix.clone(); m.elements[12] -= this.ox; m.elements[14] -= this.oz;
    this._push(mat, Object.assign({ geo, m, col: null, uvw: 0, ao: null }, extra));
  }
  parts() {
    const out = [];
    for (const [mat, list] of this.map) out.push({ geo: mergeItems(list, !!mat.vertexColors), mat });
    return out;
  }
  flush(opts = {}) {
    const g = new THREE.Group();
    for (const { geo, mat } of this.parts()) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = !!opts.cast && !mat.transparent; mesh.receiveShadow = opts.receive !== false;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      g.add(mesh);
    }
    if (!opts.noPos) g.position.set(this.ox, 0, this.oz);
    g.updateMatrixWorld(true);
    g.traverse((o) => { o.matrixAutoUpdate = false; });
    g.userData.tris = this.tris; g.userData.meshes = g.children.length;
    return g;
  }
}

const LL = (r, g, b) => [r, g, b];
// ---------------------------------------------------------------------------------------- misc procedural
export function sandbagSpecs(rows = 4, perRow = 4, seed = 5) {
  const rs = mulberry(seed); const s = [];
  const cols = [LL(0.86, 0.76, 0.52), LL(0.78, 0.7, 0.5), LL(0.7, 0.62, 0.44), LL(0.82, 0.74, 0.55), LL(0.62, 0.6, 0.42)];
  for (let row = 0; row < rows; row++) {
    const cnt = row % 2 === 0 ? perRow : perRow - 1;
    for (let i = 0; i < cnt; i++) {
      const x = (i - (cnt - 1) * 0.5) * 0.62;
      s.push({ t: 'rbox', m: 'conc', x: x + (rs() - 0.5) * 0.04, y: 0.12 + row * 0.2, z: (row % 2) * 0.03 + (rs() - 0.5) * 0.05, ry: (rs() - 0.5) * 0.18, rz: (rs() - 0.5) * 0.08, sx: 0.6, sy: 0.22, sz: 0.4, r: 0.09, c: cols[Math.floor(rs() * cols.length)] });
    }
  }
  return s;
}
export function rubbleSpecs(seed = 3, n = 6, spread = 0.7, big = 0.8) {
  const rs = mulberry(seed); const s = [];
  for (let i = 0; i < n; i++) {
    const a = rs() * 6.28; const d = Math.sqrt(rs()) * spread; const k = (0.35 + rs() * 0.65) * big * (1 - d / (spread * 1.6));
    s.push({ t: rs() > 0.45 ? 'dodeca' : 'octa', m: rs() > 0.5 ? 'rubble' : 'conc', x: Math.cos(a) * d, y: k * 0.28, z: Math.sin(a) * d, rx: rs() * 3, ry: rs() * 3, rz: rs() * 3, sx: k * 1.1, sy: k * (0.5 + rs() * 0.3), sz: k, c: LL(0.7 + rs() * 0.3, 0.68 + rs() * 0.28, 0.64 + rs() * 0.25) });
  }
  for (let i = 0; i < 3; i++) { const a = rs() * 6.28; const d = rs() * spread * 0.6; s.push({ t: 'cyl6', m: 'rustD', x: Math.cos(a) * d, y: 0.4, z: Math.sin(a) * d, rx: (rs() - 0.5) * 1.0, rz: (rs() - 0.5) * 1.0, sx: 0.035, sy: 0.5 + rs() * 0.5, sz: 0.035, c: LL(0.7, 0.55, 0.45) }); }
  for (let i = 0; i < 3; i++) { const a = rs() * 6.28; const d = spread * (0.5 + rs() * 0.5); s.push({ t: 'rbox', m: 'brickB', x: Math.cos(a) * d, y: 0.07, z: Math.sin(a) * d, ry: rs() * 3, sx: 0.23, sy: 0.12, sz: 0.11, r: 0.015, c: LL(0.9, 0.8, 0.75) }); }
  return s;
}


// ------------------------------------------------------------------ model catalogue + loader
const NODE = (re) => (n) => re.test(n);
export const MODELS = {
  barrel_red:   { file: 'Barrel_01', maxTris: 700 },
  barrel_blue:  { file: 'barrel_03', maxTris: 700 },
  barrel_stove: { file: 'barrel_stove', maxTris: 1500 },
  cement_bag:   { file: 'cement_bag', maxTris: 320 },
  barrier_a:    { file: 'concrete_road_barrier', maxTris: 1500 },
  barrier_b:    { file: 'concrete_road_barrier_02', maxTris: 1500 },
  car:          { file: 'covered_car', maxTris: 3800 },
  floodlight:   { file: 'flood_lights', pick: NODE(/^flood_lights_standing_double_c_/), glass: 'emissive', maxTris: 3200 },
  hand_truck:   { file: 'hand_truck', maxTris: 1400 },
  jerry_red:    { file: 'metal_jerrycan', maxTris: 800 },
  jerry_green:  { file: 'metal_jerrycan_green', maxTris: 800 },
  medbox:       { file: 'medical_box', maxTris: 1200 },
  trash_can:    { file: 'metal_trash_can', pick: NODE(/^metal_trash_can(_handle_left|_handle_right)?$/), maxTris: 700 },
  trash_can_r:  { file: 'metal_trash_can', pick: NODE(/^metal_trash_can_rust(_handle_left|_handle_right)?$/), maxTris: 700 },
  fence2:       { file: 'modular_chainlink_fence', pick: NODE(/^modular_chainlink_fence_double$/), keepY: true },
  fence_post:   { file: 'modular_chainlink_fence', pick: NODE(/^modular_chainlink_post$|^modular_chainlink_fence_post$/), keepY: true },
  pole:         { file: 'modular_electricity_poles', pick: NODE(/^preset_03_/), anchor: NODE(/^preset_03_pole$/), maxTris: 2800 },
  crate_old:    { file: 'old_military_crate', pick: NODE(/_a$/), maxTris: 1100 },
  crate_wood:   { file: 'wooden_military_crate', maxTris: 1000 },
  tyre:         { file: 'old_tyre', maxTris: 700 },
  tyre_flat:    { file: 'old_tyre', rx: Math.PI / 2, maxTris: 700 },
  wheel:        { file: 'old_tyre', ry: Math.PI / 2, scale: 2.0, ground: false, maxTris: 700 },
  rim_flat:     { file: 'rusted_wheel_rim_01', rx: Math.PI / 2, maxTris: 1200 },
  generator:    { file: 'portable_generator', glass: 'drop', maxTris: 2200 },
  propane:      { file: 'propane_tank', maxTris: 1400 },
  radio:        { file: 'vintage_radio_transceiver', maxTris: 2500 },
  shutter:      { file: 'rollershutter_door' },
  sec_light:    { file: 'security_light', ground: false, glass: 'drop' },
  lamp:         { file: 'street_lamp_01', scale: 1.3, glass: 'drop', maxTris: 1800 },
  trashbag:     { file: 'trashbag', maxTris: 700 },
  ammo_can:     { file: 'ammo_box', maxTris: 700 }
};
// the floodlight kit piece has no telescopic mast between the stand top (y~0.95) and the lamp bar (y~1.2): add one
function addFloodMast(tpl) {
  const g = new THREE.CylinderGeometry(0.04, 0.04, 0.45, 8); g.translate(-0.01, 1.1, 0.235);
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.8, envMapIntensity: 1 });
  g.computeBoundingBox(); g.computeBoundingSphere();
  tpl.parts.push({ geo: g, mat });
}
export const KITS = {};   // facade kits: key -> Map(nodeName -> {parts:[{geo,mat}], box})

export function prepareKit(gltf, cfg = {}) {
  const found = collectMeshes(gltf, {});
  const kit = new Map();
  for (const f of found) {
    const mat = convertMaterial(f.srcMat, Object.assign({ keySuffix: ':kit', glass: 'drop' }, cfg));
    if (isGlassMat(mat)) continue;
    const g = geoNormalise(f.geo); g.applyMatrix4(f.mesh.matrixWorld); g.computeBoundingBox();
    let e = kit.get(f.top); if (!e) { e = { parts: [], box: new THREE.Box3(), top: f.top }; kit.set(f.top, e); }
    e.parts.push({ geo: g, mat }); e.box.union(g.boundingBox);
  }
  return kit;
}

let _loading = null;
export function loadModels() {
  if (_loading) return _loading;
  _loading = (async () => {
    await loadExternals();
    let GLTFLoader;
    try { ({ GLTFLoader } = await import('../../vendor/jsm/loaders/GLTFLoader.js')); } catch (e) { warn('GLTFLoader unavailable', e && e.message); return; }
    const loader = new GLTFLoader();
    const base = new URL('../../assets/models/props/', import.meta.url);
    const cache = new Map();
    const load = (file) => {
      if (cache.has(file)) return cache.get(file);
      const p = new Promise((res) => {
        try { loader.load(new URL(file + '.glb', base).href, (g) => res(g), undefined, (e) => { warn('GLB failed', file, e && e.message); res(null); }); } catch (e) { res(null); }
      });
      cache.set(file, p); return p;
    };
    await Promise.all([
      ...Object.keys(MODELS).map(async (name) => {
        const cfg = MODELS[name];
        const g = await load(cfg.file);
        if (!g) { STATE.glbFail++; return; }
        try { const tpl = prepareTemplate(name, g, cfg); STATE.glbOk++; if (name === 'floodlight') addFloodMast(tpl); } catch (e) { STATE.glbFail++; warn('template failed', name, e && e.message); }
      }),
      ...[['factory', 'modular_factory_facade'], ['apartments', 'modular_urban_apartments_facade']].map(async ([k, file]) => {
        const g = await load(file);
        if (!g) return;
        try { KITS[k] = prepareKit(g); STATE.facadeOk = true; } catch (e) { warn('kit failed', k, e && e.message); }
      })
    ]);
  })();
  return _loading;
}
