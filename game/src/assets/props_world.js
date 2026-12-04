// props_world.js (setLOL) — arena set dressing + city backdrop.
//   makeSetDressing(rng, level) -> THREE.Group   (decorative, no colliders; userData.update(dt,t) animates fire/smoke)
// * real glTF props (barriers, barrels, cars, crates, lamps, generators ...) merged per 24 m chunk and per material (static batching),
//   every chunk is a THREE.LOD (hidden beyond ~78 m) -> low draw-call / triangle counts.
// * ring of modular factory / apartment facades OUTSIDE the arena (two staggered depth rows, collapsed gaps, scaffolds, poles).
// * fire/smoke: ONE additive Points + ONE smoke Points for the whole arena (no lights), plus ground light pools.
// Placement rules (same as the previous dressing): >=3.2 m + footprint from the route polyline, >=2.5 m from blocks/trams, >=5 m from doors,
// clear of start / pickups / loader / beacon.  Everything is wrapped in try/catch: a failing cluster never kills the rest.
import * as THREE from 'three';
import { TPL, KITS, EXT, Batch, mulberry, procMat, glowMat, sandbagSpecs, rubbleSpecs, warn, hazeMat, tintable } from './props_core.js';

const ARENA = { x: 35, z: 72 };
const SPEC_WP = [[0, 63], [-17, 46], [15, 27], [-16, 5], [17, -17], [-12, -39], [0, -65]];
const SPEC_START = [2, 67.5];
const SPEC_DOORS = { A: [-30, 40], B: [30, 20], C: [-30, -4], D: [30, -31] };
const SPEC_BLOCKS = [[-10, 48], [9, 33], [-9, 9], [10, -12], [-6, -38]];
const SPEC_TRAMS = [[22, 45], [-23, 22], [23, -3], [-23, -46]];
const SPEC_PICK = [[12, 28], [14, -18], [-13, 6], [-10, -40]];
const PLAYER = [-4, 65];
const CH = 24;            // dressing chunk size (m)
const LOD_CUT = 62;       // dressing chunks vanish beyond this distance from the camera
const BACK_FAR = 50;      // backdrop chunks switch from detailed (frames) to wall-only beyond this distance
const hasT = (n) => TPL.has(n);
// facade variants (multiplied into the kit textures through vertex colour): warm brick / soot / ochre plaster / cool concrete
const FACADE_TINTS = [[1.0, 0.9, 0.82], [0.6, 0.58, 0.58], [1.18, 1.08, 0.86], [0.8, 0.87, 1.0], [0.92, 0.78, 0.7]];
const FRAME_TINTS = [[0.45, 0.45, 0.47], [0.95, 0.9, 0.82], [1.3, 1.22, 1.05]];
const HAZE_BACK = { strength: 0.55, start: 30, end: 95 };
const LL = (r, g, b) => [r, g, b];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------------------------------ particles (fire / smoke)
const P_VERT = `
attribute float aSize; attribute float aAlpha; attribute vec3 aCol;
uniform float uHalfH; varying float vA; varying vec3 vC;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uHalfH * projectionMatrix[1][1] / max(0.2, -mv.z), 0.0, 256.0); vA = aAlpha; vC = aCol; }`;
const P_FRAG_FIRE = `varying float vA; varying vec3 vC;
void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p); if (d > 1.0) discard; float a = pow(1.0 - d, 1.7) * vA; gl_FragColor = vec4(vC, a); }`;
const P_FRAG_SMOKE = `varying float vA; varying vec3 vC;
void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float d = dot(p, p); if (d > 1.0) discard;
  float n = 0.75 + 0.25 * sin(p.x * 5.0 + p.y * 3.0 + vA * 40.0); float a = pow(1.0 - d, 1.2) * vA * n; gl_FragColor = vec4(vC, a); }`;

class Particles {
  constructor(kind, emitters, perEmitter, seed) {
    this.kind = kind; this.em = emitters; this.per = perEmitter; this.n = emitters.length * perEmitter;
    const rs = mulberry(seed);
    this.off = new Float32Array(this.n * 3); // phase offset, jitter angle, jitter radius
    for (let i = 0; i < this.n; i++) { this.off[i * 3] = rs(); this.off[i * 3 + 1] = rs() * 6.283; this.off[i * 3 + 2] = rs(); }
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.n * 3); this.size = new Float32Array(this.n); this.alpha = new Float32Array(this.n); this.col = new Float32Array(this.n * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 10, 0), 400);
    const fire = kind === 'fire';
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uHalfH: { value: 360 } }, vertexShader: P_VERT, fragmentShader: fire ? P_FRAG_FIRE : P_FRAG_SMOKE,
      transparent: true, depthWrite: false, depthTest: true, blending: fire ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.name = 'fx_' + kind;
    this.points.renderOrder = fire ? 3 : 2;
    const mat = this.mat;
    this.points.onBeforeRender = (renderer) => { try { mat.uniforms.uHalfH.value = renderer.domElement.height * 0.5; } catch (e) { /* ignore */ } };
    this.update(0, 0);
  }
  update(dt, t) {
    const fire = this.kind === 'fire'; const per = this.per;
    for (let e = 0; e < this.em.length; e++) {
      const em = this.em[e]; const s = em.s;
      for (let k = 0; k < per; k++) {
        const i = e * per + k; const o = this.off[i * 3];
        const rate = fire ? 1.25 + o * 0.5 : 0.17 + o * 0.05;
        const p = (t * rate + o + k / per) % 1;
        const j = this.off[i * 3 + 1]; const jr = this.off[i * 3 + 2];
        if (fire) {
          const spread = (1 - p) * 0.22 * s * (0.4 + jr);
          this.pos[i * 3] = em.x + Math.cos(j + t * 2) * spread; this.pos[i * 3 + 1] = em.y + p * 1.5 * s; this.pos[i * 3 + 2] = em.z + Math.sin(j + t * 2) * spread;
          this.size[i] = (0.95 * (1 - p * 0.75) + 0.12) * 0.62 * s;
          this.alpha[i] = Math.sin(Math.PI * Math.min(1, p * 1.1)) * 0.85 * (0.85 + 0.15 * Math.sin(t * 23 + i));
          this.col[i * 3] = 1.0; this.col[i * 3 + 1] = 0.62 - p * 0.42; this.col[i * 3 + 2] = Math.max(0, 0.2 - p * 0.18);
        } else {
          const h = 6.5 * s;
          this.pos[i * 3] = em.x + 0.9 * p * h * 0.35 + Math.cos(j) * 0.25 * s * p; this.pos[i * 3 + 1] = em.y + p * h; this.pos[i * 3 + 2] = em.z + 0.3 * p * h * 0.35 + Math.sin(j) * 0.25 * s * p;
          this.size[i] = (0.5 + p * 2.4) * s;
          this.alpha[i] = Math.sin(Math.PI * Math.min(1, p * 1.05)) * 0.5 * (1 - p * 0.45);
          const k2 = 0.2 + 0.08 * jr; this.col[i * 3] = k2 * 1.05; this.col[i * 3 + 1] = k2; this.col[i * 3 + 2] = k2 * 0.95;
        }
      }
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.aSize.needsUpdate = true; g.attributes.aAlpha.needsUpdate = true; g.attributes.aCol.needsUpdate = true;
  }
}

// ------------------------------------------------------------------------------------------ ground light pools / spill cards
let GRAD = null;
function gradTexture() {
  if (GRAD || typeof document === 'undefined') return GRAD;
  try {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const c = cv.getContext('2d'); const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.15)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
    GRAD = new THREE.CanvasTexture(cv); GRAD.colorSpace = THREE.SRGBColorSpace;
  } catch (e) { GRAD = null; }
  return GRAD;
}
function quadsGeometry(list, vertical) {
  // list: {x,y,z,rx,rz,c:[r,g,b],a,ry} -> merged quads (half sizes rx, rz), vertex colour = colour * alpha
  const n = list.length; const P = new Float32Array(n * 12); const U = new Float32Array(n * 8); const C = new Float32Array(n * 12); const I = new Uint16Array(n * 6);
  list.forEach((q, i) => {
    const hx = q.rx; const hz = q.rz;
    const pts = vertical ? [[-hx, -hz, 0], [hx, -hz, 0], [hx, hz, 0], [-hx, hz, 0]] : [[-hx, 0, -hz], [hx, 0, -hz], [hx, 0, hz], [-hx, 0, hz]];
    const cs = Math.cos(q.ry || 0); const sn = Math.sin(q.ry || 0);
    for (let k = 0; k < 4; k++) {
      const p = pts[k]; const x = p[0] * cs + p[2] * sn; const z = -p[0] * sn + p[2] * cs;
      P[i * 12 + k * 3] = q.x + x; P[i * 12 + k * 3 + 1] = q.y + p[1]; P[i * 12 + k * 3 + 2] = q.z + z;
      C[i * 12 + k * 3] = q.c[0] * q.a; C[i * 12 + k * 3 + 1] = q.c[1] * q.a; C[i * 12 + k * 3 + 2] = q.c[2] * q.a;
    }
    U.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
    I.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingSphere();
  return g;
}
function glowMaterial(opacity) {
  return new THREE.MeshBasicMaterial({ map: gradTexture(), vertexColors: true, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });
}
// +1 when the lenses of the floodlight template face +Z
function floodFacing() {
  let f = 1; const t = TPL.get('floodlight');
  if (t) for (const p of t.parts) if (p.mat.emissiveIntensity > 2) { p.geo.computeBoundingBox(); f = (p.geo.boundingBox.min.z + p.geo.boundingBox.max.z) / 2 >= 0 ? 1 : -1; }
  return f;
}

// ------------------------------------------------------------------------------------------ ground decals (scuffs / grit / faded paint)
// ONE merged-quad mesh (1 draw), alpha atlas generated on a canvas, depthWrite off + polygonOffset, no colliders.
let DECAL_TEX = null;
function decalAtlas() {
  if (DECAL_TEX || typeof document === 'undefined') return DECAL_TEX;
  try {
    const S = 256; const cv = document.createElement('canvas'); cv.width = cv.height = S * 2;
    const c = cv.getContext('2d'); const r = mulberry(4242);
    const cell = (i, fn) => { c.save(); c.beginPath(); c.rect((i % 2) * S, Math.floor(i / 2) * S, S, S); c.clip(); c.translate((i % 2) * S, Math.floor(i / 2) * S); fn(); c.restore(); };
    cell(0, () => { // grit: dusty speckle, dense in the middle, fading out
      for (let i = 0; i < 2600; i++) {
        const a = r() * 6.283; const d = Math.pow(r(), 0.7) * 118; const x = 128 + Math.cos(a) * d; const y = 128 + Math.sin(a) * d * 0.9;
        const pale = r() < 0.6; const v = pale ? 175 + r() * 60 : 25 + r() * 35; const sz = 0.8 + r() * (r() < 0.1 ? 3.2 : 1.6);
        c.fillStyle = `rgba(${v},${v * 0.97},${v * 0.92},${(0.45 + r() * 0.55) * (1 - d / 140)})`; c.fillRect(x, y, sz, sz * (0.6 + r() * 0.8));
      }
    });
    cell(1, () => { // scuff: dragged tyre / boot streaks
      c.lineCap = 'round';
      for (let i = 0; i < 16; i++) {
        const y = 40 + r() * 176; const x0 = 20 + r() * 80; const len = 70 + r() * 130; const bend = (r() - 0.5) * 26;
        c.strokeStyle = `rgba(${14 + r() * 20},${12 + r() * 18},${11 + r() * 16},${0.22 + r() * 0.5})`; c.lineWidth = 1.5 + r() * 7;
        c.beginPath(); c.moveTo(x0, y); c.quadraticCurveTo(x0 + len * 0.5, y + bend, x0 + len, y + bend * 0.4); c.stroke();
      }
      c.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 700; i++) { c.fillStyle = `rgba(0,0,0,${r() * 0.9})`; const q = 1 + r() * 4; c.fillRect(r() * S, r() * S, q, q * (0.5 + r())); }
      const g = c.createLinearGradient(0, 0, S, 0); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.18, 'rgba(0,0,0,0)'); g.addColorStop(0.82, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
      c.fillStyle = g; c.fillRect(0, 0, S, S);
    });
    cell(2, () => { // faded road paint: chevron / hazard stripes, eroded
      c.fillStyle = 'rgba(236,226,196,0.92)'; c.fillRect(8, 56, S - 16, 144);
      c.globalCompositeOperation = 'destination-out'; c.fillStyle = 'rgba(0,0,0,1)';
      for (let x = -S; x < S * 2; x += 46) { c.beginPath(); c.moveTo(x, 56); c.lineTo(x + 22, 56); c.lineTo(x + 22 + 70, 200); c.lineTo(x + 70, 200); c.closePath(); c.fill(); }
      for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(0,0,0,${0.3 + r() * 0.7})`; const q = 1 + r() * (r() < 0.06 ? 14 : 4); c.fillRect(r() * S, r() * S, q, q * (0.5 + r())); }
      for (let i = 0; i < 6; i++) { const gr = c.createRadialGradient(0, 0, 0, 0, 0, 1); c.save(); c.translate(r() * S, 56 + r() * 144); c.scale(10 + r() * 30, 6 + r() * 14); gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.beginPath(); c.arc(0, 0, 1, 0, 6.283); c.fill(); c.restore(); }
      const m = c.createLinearGradient(0, 0, S, 0); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.05, 'rgba(0,0,0,0)'); m.addColorStop(0.95, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,1)'); c.fillStyle = m; c.fillRect(0, 0, S, S);
    });
    cell(3, () => { // soot / oil stain: overlapping soft lobes
      for (let i = 0; i < 9; i++) {
        const x = 128 + (r() - 0.5) * 90; const y = 128 + (r() - 0.5) * 90; const rad = 34 + r() * 46; const g = c.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, `rgba(16,14,13,${0.35 + r() * 0.25})`); g.addColorStop(0.6, 'rgba(18,16,15,0.18)'); g.addColorStop(1, 'rgba(18,16,15,0)'); c.fillStyle = g; c.fillRect(0, 0, S, S);
      }
    });
    DECAL_TEX = new THREE.CanvasTexture(cv); DECAL_TEX.colorSpace = THREE.SRGBColorSpace; DECAL_TEX.anisotropy = 4;
  } catch (e) { DECAL_TEX = null; }
  return DECAL_TEX;
}
// quads: {x,z,hx,hz,ry,cell,c:[r,g,b],a,flip}; half sizes along the local u (hx) / v (hz) axis; local u axis maps to (cos ry, -sin ry) in world xz
function decalGeometry(quads) {
  const n = quads.length; const P = new Float32Array(n * 12); const N = new Float32Array(n * 12); const U = new Float32Array(n * 8); const C = new Float32Array(n * 16); const I = new Uint16Array(n * 6);
  quads.forEach((q, i) => {
    const cs = Math.cos(q.ry); const sn = Math.sin(q.ry); const pts = [[-q.hx, -q.hz], [q.hx, -q.hz], [q.hx, q.hz], [-q.hx, q.hz]];
    const u0 = (q.cell % 2) * 0.5; const v0 = (1 - Math.floor(q.cell / 2)) * 0.5; const e = 0.004; // canvas row 0 is the TOP of the texture (v = 1)
    for (let k = 0; k < 4; k++) {
      const [px, pz] = pts[k]; P[i * 12 + k * 3] = q.x + px * cs + pz * sn; P[i * 12 + k * 3 + 1] = q.y; P[i * 12 + k * 3 + 2] = q.z - px * sn + pz * cs;
      N[i * 12 + k * 3 + 1] = 1; C.set([q.c[0], q.c[1], q.c[2], q.a], i * 16 + k * 4);
    }
    const uu = q.flip ? [1, 0, 0, 1] : [0, 1, 1, 0]; const vv = [0, 0, 1, 1];
    for (let k = 0; k < 4; k++) { U[i * 8 + k * 2] = u0 + e + uu[k] * (0.5 - 2 * e); U[i * 8 + k * 2 + 1] = v0 + e + vv[k] * (0.5 - 2 * e); }
    I.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2], i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 4)); g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------------------------------ main
export function makeSetDressing(rngIn, level) {
  const group = new THREE.Group(); group.name = 'set_dressing';
  group.userData.update = null;
  try { build(group, rngIn, level || {}); } catch (e) { warn('set dressing failed', e && e.message, e && e.stack); }
  if (!group.children.length) {
    try { if (EXT.legacy && typeof EXT.legacy.makeSetDressing === 'function') { const g = EXT.legacy.makeSetDressing(rngIn, level); if (g) return g; } } catch (e) { /* fall through */ }
  }
  return group;
}

function build(group, rngIn, level) {
  const rng = typeof rngIn === 'function' ? rngIn : mulberry(1234);
  const rr = (a, b) => a + (b - a) * rng();
  const pick = (arr) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
  const stats = { clusters: 0, skipped: [], tris: 0, meshes: 0, chunks: 0, fires: 0, backdropTris: 0, buildings: 0 };

  // ---------- level facts ----------
  const wp = (Array.isArray(level.waypoints) && level.waypoints.length > 1) ? level.waypoints.map((v) => [v.x, v.z]) : SPEC_WP;
  const st = level.routeStart && typeof level.routeStart.x === 'number' ? [level.routeStart.x, level.routeStart.z] : SPEC_START;
  const route = [st, ...wp];
  const doors = (level.doors && typeof level.doors === 'object') ? Object.values(level.doors).map((v) => [v.x, v.z]) : Object.values(SPEC_DOORS);
  let solids = [];
  if (Array.isArray(level.solids)) solids = level.solids.filter((b) => b && b.min && b.max && b.tag !== 'wall').map((b) => ({ minx: b.min.x, maxx: b.max.x, minz: b.min.z, maxz: b.max.z, big: b.tag === 'block' || b.tag === 'tram' || b.tag === undefined }));
  else {
    for (const [x, z] of SPEC_BLOCKS) solids.push({ minx: x - 2, maxx: x + 2, minz: z - 1, maxz: z + 1, big: true });
    for (const [x, z] of SPEC_TRAMS) solids.push({ minx: x - 2, maxx: x + 2, minz: z - 4.5, maxz: z + 4.5, big: true });
  }
  const pickups = Array.isArray(level.pickups) && level.pickups.length ? level.pickups.map((p) => [p.pos.x, p.pos.z]) : SPEC_PICK;
  const segD = (px, pz, ax, az, bx, bz) => { const dx = bx - ax; const dz = bz - az; const L2 = dx * dx + dz * dz; let u = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0; u = clamp(u, 0, 1); return Math.hypot(px - (ax + dx * u), pz - (az + dz * u)); };
  const routeDist = (x, z) => { let b = Infinity; for (let i = 1; i < route.length; i++) b = Math.min(b, segD(x, z, route[i - 1][0], route[i - 1][1], route[i][0], route[i][1])); return b; };
  const taken = [];
  function ok(x, z, r, name) {
    let good = true; let why = '';
    if (Math.abs(x) > 34 - r * 0.5 || Math.abs(z) > 70.5 - r * 0.5) { good = false; why = 'edge'; }
    else if (routeDist(x, z) < 3.2 + r) { good = false; why = 'route'; }
    else if (Math.hypot(x - PLAYER[0], z - PLAYER[1]) < 3.5 + Math.min(r, 1.2)) { good = false; why = 'start'; }
    else if (Math.hypot(x, z + 66.5) < 3.5 + r) { good = false; why = 'beacon'; }
    else if (Math.hypot(x, z + 50) < 5 + r) { good = false; why = 'loader'; }
    if (good) for (const d of doors) if (Math.hypot(x - d[0], z - d[1]) < 5 + r * 0.5) { good = false; why = 'door'; break; }
    if (good) for (const p of pickups) if (Math.hypot(x - p[0], z - p[1]) < 2.5 + r * 0.5) { good = false; why = 'pickup'; break; }
    if (good) for (const b of solids) { const dx = Math.max(b.minx - x, 0, x - b.maxx); const dz = Math.max(b.minz - z, 0, z - b.maxz); if (Math.hypot(dx, dz) < (b.big ? 2.5 : 1.2) + r * 0.6) { good = false; why = 'solid'; break; } }
    if (!good) stats.skipped.push((name || '?') + '@' + Math.round(x) + ',' + Math.round(z) + ':' + why);
    return good;
  }
  const free = (x, z, r) => { for (const t of taken) if (Math.hypot(x - t[0], z - t[1]) < r + t[2]) return false; return true; };
  const W = (ox, oz, rot, lx, lz) => { const c = Math.cos(rot); const s = Math.sin(rot); return [ox + lx * c + lz * s, oz - lx * s + lz * c]; };

  // ---------- chunked batches ----------
  const chunks = new Map();
  function B(x, z) {
    const cx = Math.floor((x + 36) / CH); const cz = Math.floor((z + 74) / CH); const key = cx + ',' + cz;
    let c = chunks.get(key);
    if (!c) { c = { batch: new Batch(-36 + (cx + 0.5) * CH, -74 + (cz + 0.5) * CH) }; chunks.set(key, c); }
    return c.batch;
  }
  const M = (name, x, z, ry = 0, s = 1, y = 0, opts = null) => { if (hasT(name)) B(x, z).model(name, x, y, z, ry, s, opts); };
  const SP = (x, z, specs, opt) => { try { B(x, z).specs(specs, opt); } catch (e) { warn('specs failed', e && e.message); } };
  const xf = (specs, ox, oz, rot, oy = 0) => {
    const c = Math.cos(rot); const s = Math.sin(rot);
    return specs.map((sp) => Object.assign({}, sp, { x: ox + (sp.x || 0) * c + (sp.z || 0) * s, z: oz - (sp.x || 0) * s + (sp.z || 0) * c, y: (sp.y || 0) + oy, ry: (sp.ry || 0) + rot }));
  };
  const fireEm = []; const smokeEm = []; const poolsC = [];
  const fireAt = (x, y, z, s = 1, smoke = true) => { fireEm.push({ x, y, z, s }); if (smoke) smokeEm.push({ x, y: y + 0.6 * s, z, s }); poolsC.push({ x, y: 0.035, z, rx: 3.0 * s, rz: 3.0 * s, c: [1.0, 0.5, 0.18], a: 0.34 }); };
  const poolAt = (x, z, r, c, a) => poolsC.push({ x, y: 0.04, z, rx: r, rz: r, c, a });
  const FLOOD_F = floodFacing();
  const sites = []; // ground-decal sites: {k:'barrier'|'chicane'|'tyres', x, z, rot, n}

  const SMALL = new Set(); // materials of small items: no shadow casting (cost)
  for (const n of ['trashbag', 'jerry_red', 'jerry_green', 'cement_bag', 'tyre_flat', 'tyre', 'ammo_can', 'trash_can', 'trash_can_r', 'rim_flat', 'medbox']) { const t = TPL.get(n); if (t) for (const p of t.parts) SMALL.add(p.mat); }
  const cluster = (name, fn) => { try { const r = fn(); if (r !== false) stats.clusters++; } catch (e) { warn('cluster failed', name, e && e.message); } };

  // ====================================================================================== builders
  function barrierLine(x, z, rot, n, name, spacing = 1.75) {
    if (!ok(x, z, n * 0.9 + 0.8, name || 'barriers')) return false;
    for (let i = 0; i < n; i++) {
      const [wx, wz] = W(x, z, rot, 0, (i - (n - 1) / 2) * spacing);
      const kind = rng() < 0.55 ? 'barrier_a' : 'barrier_b'; const broken = rng() < 0.2;
      M(kind, wx, wz, rot + Math.PI / 2 + rr(-0.12, 0.12), rr(1.0, 1.12), broken ? 0.06 : 0, broken ? { rz: rr(-0.18, 0.18) } : null);
    }
    taken.push([x, z, n * 0.9]); sites.push({ k: 'barrier', x, z, rot, n, sp: spacing });
    return true;
  }
  function chicane(x, z, rot, name) { // two offset barrier pairs forming an S
    if (!ok(x, z, 4.2, name || 'chicane')) return false;
    for (const [lx, lz, r2] of [[-1.6, -1.8, 0.0], [1.6, 1.8, 0.0], [-1.6, 0.4, 0.2], [1.6, -0.4, -0.2]]) { const [wx, wz] = W(x, z, rot, lx, lz); M(rng() < 0.6 ? 'barrier_a' : 'barrier_b', wx, wz, rot + Math.PI / 2 + r2 + rr(-0.08, 0.08), 1.08); }
    taken.push([x, z, 3.5]); sites.push({ k: 'chicane', x, z, rot, n: 4, sp: 1.75 });
    return true;
  }
  function nest(x, z, rot, name) {
    if (!ok(x, z, 2.7, name || 'nest')) return false;
    const specs = [];
    specs.push(...xf(sandbagSpecs(3, 6, Math.floor(rr(1, 999))), x, z, rot));
    for (const sg of [-1, 1]) { const [wx, wz] = W(x, z, rot, sg * 2.0, -0.85); specs.push(...xf(sandbagSpecs(2, 3, Math.floor(rr(1, 999))), wx, wz, rot + sg * -0.55)); }
    SP(x, z, specs, { aoH: 0.8, ao0: 0.72 });
    { const [cx, cz] = W(x, z, rot, 0.5, -0.95); M('crate_wood', cx, cz, rot + 0.3, 0.8); }
    { const [cx, cz] = W(x, z, rot, 1.3, -1.1); M('cement_bag', cx, cz, rot + 0.5, 1.0); M('cement_bag', cx + 0.1, cz + 0.05, rot + 1.1, 1.0, 0.17); }
    if (rng() < 0.5) { const [cx, cz] = W(x, z, rot, -1.4, -0.7); M('jerry_green', cx, cz, rot + 1, 1.0); }
    taken.push([x, z, 2.6]);
    return true;
  }
  function crateStack(x, z, rot, name) {
    if (!ok(x, z, 1.5, name || 'crates')) return false;
    M('crate_wood', x, z, rot + 0.1, 1.15);
    { const [a, b] = W(x, z, rot, 0.95, 0.15); M('crate_old', a, b, rot + 0.3, 1.3); }
    { const [a, b] = W(x, z, rot, 0.05, 0.0); M('crate_old', a, b, rot + 0.15, 1.3, 0.55); }
    taken.push([x, z, 1.4]);
    return true;
  }
  function radioPost(x, z, rot) {
    if (!ok(x, z, 1.5, 'radio')) return false;
    M('crate_wood', x, z, rot, 1.25); M('crate_wood', x + 0.05, z, rot + 0.2, 1.0, 0.57);
    M('radio', x - 0.1, z, rot + 0.3, 1.5, 1.2);
    SP(x, z, xf([{ t: 'cyl6', m: 'steel', x: 0.35, y: 2.2, z: -0.1, sx: 0.025, sy: 1.7, sz: 0.025, c: 0x888e94 }, { t: 'box', m: 'glow:cyan', x: -0.2, y: 1.32, z: 0.32, sx: 0.14, sy: 0.05, sz: 0.02, c: 0xffffff }], x, z, rot));
    taken.push([x, z, 1.4]);
    return true;
  }
  function tyres(x, z, n, name) {
    if (!ok(x, z, 1.2, name || 'tyres')) return false;
    for (let k = 0; k < (n || 2); k++) {
      const a = k * 2.2 + rr(0, 1); const h = 1 + Math.floor(rng() * 2);
      for (let i = 0; i < h; i++) M('tyre_flat', x + Math.cos(a) * 0.7 * (k ? 1 : 0) + rr(-0.05, 0.05), z + Math.sin(a) * 0.7 * (k ? 1 : 0) + rr(-0.05, 0.05), rr(0, 6.28), 1.4, i * 0.225);
    }
    if (rng() < 0.5) M('rim_flat', x + 1.0, z - 0.6, rr(0, 6), 1.4);
    taken.push([x, z, 1.3]); sites.push({ k: 'tyres', x, z, rot: 0, n: n || 2 });
    return true;
  }
  function barrels(x, z, rot, burn, name) {
    if (!ok(x, z, 1.6, name || 'barrels')) return false;
    const spots = [[0, 0], [0.75, 0.3], [-0.25, 0.95], [-0.8, -0.2]];
    const nb = burn ? 2 : 3 + (rng() < 0.5 ? 1 : 0);
    for (let i = 0; i < nb; i++) {
      const [wx, wz] = W(x, z, rot, spots[i][0], spots[i][1]);
      if (burn && i === 0) { M('barrel_stove', wx, wz, rr(0, 6), 1.0); fireAt(wx, 0.92, wz, 1.0, true); }
      else if (rng() < 0.15) M(rng() < 0.5 ? 'barrel_red' : 'barrel_blue', wx, wz, rr(0, 6), 1.0, 0.29, { rz: Math.PI / 2 });
      else M(rng() < 0.5 ? 'barrel_red' : 'barrel_blue', wx, wz, rr(0, 6), 1.0);
    }
    taken.push([x, z, 1.7]);
    return true;
  }
  function lamp(x, z, rot, name, floodlit) {
    if (!ok(x, z, 0.8, name || 'lamp')) return false;
    M('lamp', x, z, rot - Math.PI / 2, 1.0);
    poolAt(x, z, 4.6, floodlit ? [0.72, 0.82, 1.0] : [1.0, 0.72, 0.42], floodlit ? 0.3 : 0.26);
    taken.push([x, z, 0.8]);
    return true;
  }
  function carWreck(x, z, rot, burn, name) {
    if (!ok(x, z, 2.7, name || 'car')) return false;
    M('car', x, z, rot, 1.0, 0, { rz: rr(-0.03, 0.03) });
    if (burn) { const [fx, fz] = W(x, z, rot, 0, 0.4); fireAt(fx, 1.35, fz, 1.9, true); const [f2x, f2z] = W(x, z, rot, 0, -1.1); fireAt(f2x, 1.2, f2z, 1.4, true); }
    SP(x, z, xf([{ t: 'rbox', m: 'burned', x: 0, y: 0.015, z: 0, sx: 2.6, sy: 0.03, sz: 5.2, r: 0.012, c: LL(0.35, 0.33, 0.32) }], x, z, rot));
    taken.push([x, z, 3.0]);
    return true;
  }
  function genSet(x, z, rot, name) {
    if (!ok(x, z, 1.8, name || 'gen')) return false;
    M('generator', x, z, rot, 1.5);
    { const [a, b] = W(x, z, rot, 1.2, 0.3); M('jerry_red', a, b, rot + 0.5, 1.2); M('jerry_green', a + 0.4, b + 0.1, rot + 1.2, 1.2); }
    { const [a, b] = W(x, z, rot, -1.2, -0.2); M('crate_old', a, b, rot, 1.3); }
    SP(x, z, xf([{ t: 'cyl6', m: 'rubber', x: 0.9, y: 0.06, z: 0.9, rz: Math.PI / 2, ry: 0.5, sx: 0.05, sy: 1.8, sz: 0.05, c: 0x141416 }, { t: 'cyl6', m: 'rubber', x: 2.0, y: 0.04, z: 1.3, rz: Math.PI / 2, ry: -0.3, sx: 0.05, sy: 1.4, sz: 0.05, c: 0x141416 }], x, z, rot));
    taken.push([x, z, 2.0]);
    return true;
  }
  function trashCluster(x, z, name) {
    if (!ok(x, z, 1.8, name || 'trash')) return false;
    M(rng() < 0.5 ? 'trash_can' : 'trash_can_r', x, z, rr(0, 6), 1.0);
    for (let i = 0; i < 3; i++) M('trashbag', x + rr(-1.1, 1.1), z + rr(-1.1, 1.1), rr(0, 6), rr(0.9, 1.2));
    if (rng() < 0.5) M('hand_truck', x + 1.2, z + 0.9, rr(0, 6), 1.0, 0, { rx: -1.3 + rr(-0.1, 0.1) });
    taken.push([x, z, 1.8]);
    return true;
  }
  function cementPile(x, z, name) {
    if (!ok(x, z, 1.2, name || 'cement')) return false;
    const n = 4 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) M('cement_bag', x + (i % 3) * 0.5 - 0.5 + rr(-0.06, 0.06), z + Math.floor(i / 3) * 0.7 + rr(-0.06, 0.06), rr(-0.3, 0.3) + (rng() < 0.3 ? 1.5 : 0), 1.0, 0);
    taken.push([x, z, 1.4]);
    return true;
  }
  function rubble(x, z, r, count, name) {
    if (!ok(x, z, r, name || 'rubble')) return false;
    const sp = rubbleSpecs(Math.floor(rr(1, 9999)), count, r * 0.85, 1.0);
    SP(x, z, xf(sp, x, z, rr(0, 6.28)), { aoH: 0.6, ao0: 0.72 });
    if (rng() < 0.4) M('cement_bag', x + rr(-r, r) * 0.5, z + rr(-r, r) * 0.5, rr(0, 6), 1.0);
    taken.push([x, z, r * 0.8]);
    return true;
  }
  function fence(x, z, rot, panels, name) {
    if (!ok(x, z, panels + 0.6, name || 'fence')) return false;
    for (let i = 0; i < panels; i++) {
      const [wx, wz] = W(x, z, rot, 0, (i - (panels - 1) / 2) * 2.0);
      M('fence2', wx, wz, rot + Math.PI / 2 + rr(-0.03, 0.03), 1.0, 0, rng() < 0.12 ? { rx: rr(0.15, 0.4) } : null);
      const [px, pz] = W(x, z, rot, 0, (i - (panels - 1) / 2) * 2.0 - 1.0); M('fence_post', px, pz, rot, 1.0);
    }
    { const [px, pz] = W(x, z, rot, 0, (panels - 1) / 2 * 2.0 + 1.0); M('fence_post', px, pz, rot, 1.0); }
    taken.push([x, z, panels]);
    return true;
  }
  function floodTower(x, z, tx, tz, name) {
    if (!ok(x, z, 1.4, name || 'flood')) return false;
    const yaw = Math.atan2(tx - x, tz - z);
    M('floodlight', x, z, FLOOD_F > 0 ? yaw : yaw + Math.PI, 2.3);
    SP(x, z, [{ t: 'rbox', m: 'concDk', x, y: 0.1, z, sx: 1.5, sy: 0.2, sz: 1.5, r: 0.04, c: LL(0.55, 0.53, 0.5) }]);
    poolAt(tx, tz, 8.5, [0.74, 0.84, 1.0], 0.3);
    taken.push([x, z, 1.3]);
    return true;
  }
  function pillar(x, z, hgt, lean, name) {
    if (!ok(x, z, 1.4, name || 'pillar')) return false;
    const s = [];
    s.push({ t: 'rbox', m: 'conc', x, y: hgt / 2, z, rz: lean, sx: 1.6, sy: hgt, sz: 1.6, r: 0.06, c: LL(0.9, 0.88, 0.84) });
    s.push({ t: 'rbox', m: 'crack', x: x + rr(-0.3, 0.3), y: hgt + 0.3, z, rz: lean * 2, ry: rr(0, 1), sx: 1.3, sy: 0.9, sz: 1.2, r: 0.05, c: LL(0.8, 0.78, 0.74) });
    s.push({ t: 'rbox', m: 'concDk', x, y: 0.35, z, sx: 2.2, sy: 0.7, sz: 2.2, r: 0.05, c: LL(0.7, 0.68, 0.64) });
    for (let i = 0; i < 5; i++) s.push({ t: 'cyl6', m: 'rustD', x: x + rr(-0.6, 0.6), y: hgt + 1.0, z: z + rr(-0.6, 0.6), rx: rr(-0.5, 0.5), rz: rr(-0.5, 0.5), sx: 0.05, sy: rr(1.0, 2.2), sz: 0.05, c: LL(0.7, 0.55, 0.45) });
    for (let i = 0; i < 5; i++) s.push({ t: 'dodeca', m: 'rubble', x: x + rr(-1.6, 1.6), y: 0.3, z: z + rr(-1.6, 1.6), sx: rr(0.5, 1.1), sy: 0.5, sz: rr(0.5, 1.0), rx: rr(0, 3), ry: rr(0, 3), c: LL(0.8, 0.78, 0.74) });
    SP(x, z, s, { aoH: 2.0, ao0: 0.65 });
    taken.push([x, z, 2.0]);
    return true;
  }
  const try8 = (f) => { for (const [dx, dz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3], [3, -3], [-3, 3], [5, 0], [-5, 0], [0, 5], [0, -5]]) if (f(dx, dz)) return true; return false; };

  // ====================================================================================== clusters (beats)
  cluster('spawn', () => {
    nest(-11.5, 63.5, -1.2, 'spawn-nest-L'); nest(9.0, 62.0, 1.25, 'spawn-nest-R'); nest(-1, 52, 0.4, 'spawn-nest-front');
    lamp(-9.5, 59.5, Math.PI, 'spawn-lamp-L', false); lamp(6.5, 58.5, 0, 'spawn-lamp-R', false);
    radioPost(-8.4, 67.6, 0.6);
    crateStack(-9.5, 69.0, 0.2, 'spawn-crates'); crateStack(10.5, 68.6, -0.3, 'spawn-crates2');
    barrierLine(-13.5, 69.4, Math.PI / 2, 3, 'spawn-barrier-L'); barrierLine(14.5, 69.4, Math.PI / 2, 3, 'spawn-barrier-R');
    barrierLine(7.2, 55.0, 0.4 + Math.PI / 2, 2, 'spawn-barrier');
    tyres(12.5, 64.5, 3, 'spawn-tyres'); tyres(-14.5, 59, 2, 'spawn-tyres2');
    barrels(-15, 66, 0.4, false, 'spawn-barrels'); barrels(14, 58, 0.2, true, 'spawn-fire-barrel');
    genSet(-18.5, 62, 0.8, 'spawn-gen'); trashCluster(17, 66, 'spawn-trash');
    fence(-22, 70, 0, 4, 'spawn-fence-L'); fence(21, 70, 0, 4, 'spawn-fence-R');
    taken.push([-4, 63, 16]);
  });
  cluster('mid', () => {
    const mid = [8, 10];
    if (!carWreck(mid[0], mid[1], 0.95, true, 'wreck-car')) for (const [dx, dz] of [[2, 0], [0, 3], [3, 3], [-2, 3], [4, -2], [5, 4]]) if (carWreck(mid[0] + dx, mid[1] + dz, 0.95, true, 'wreck-car-alt')) { mid[0] += dx; mid[1] += dz; break; }
    carWreck(mid[0] + 8, mid[1] + 6.5, 2.4, true, 'wreck-car2');
    chicane(mid[0] - 4.5, mid[1] - 7, 0.95 + 1.4, 'wreck-chicane');
    barrels(mid[0] + 7.5, mid[1] - 1.5, 0.3, true, 'wreck-barrels');
    try8((dx, dz) => tyres(mid[0] - 5.5 + dx, mid[1] + 5.5 + dz, 3, 'wreck-tyres'));
    nest(mid[0] + 2.5, mid[1] - 8.5, Math.PI + 0.4, 'wreck-nest');
    try8((dx, dz) => rubble(mid[0] + 4 + dx, mid[1] + 8.5 + dz, 2.2, 9, 'wreck-rubble')); rubble(mid[0] - 8.5, mid[1] - 2.5, 1.8, 7, 'wreck-rubble2'); rubble(mid[0] + 10.5, mid[1] + 1, 1.6, 6, 'wreck-rubble3');
    lamp(mid[0] + 12, mid[1] + 9, -1.9, 'wreck-lamp', false);
    taken.push([mid[0], mid[1], 13]);
  });
  cluster('breach', () => {
    pillar(-13.5, -69.5, 8.6, 0.03, 'breach-pillar-L'); pillar(13.5, -69.5, 7.0, -0.04, 'breach-pillar-R');
    floodTower(-16.5, -64.5, -5.5, -63.5, 'breach-flood-L'); floodTower(16.5, -64.5, 5.5, -63.5, 'breach-flood-R');
    floodTower(-11.5, -58.5, -4, -64.5, 'breach-flood-L2'); floodTower(11.5, -58.5, 4, -64.5, 'breach-flood-R2');
    barrierLine(-20, -68.2, Math.PI / 2, 3, 'breach-barrier-L'); barrierLine(20, -68.2, Math.PI / 2, 3, 'breach-barrier-R');
    nest(-19, -61, 0.3 + Math.PI, 'breach-nest-L'); nest(19.5, -60.5, -0.3 + Math.PI, 'breach-nest-R');
    rubble(-13.5, -66.2, 2.4, 10, 'breach-rubble-L'); rubble(13.5, -66.2, 2.4, 10, 'breach-rubble-R'); rubble(-5.2, -70.8, 1.8, 7, 'breach-rubble-C'); rubble(5.5, -70.8, 1.8, 7, 'breach-rubble-C2');
    crateStack(-14.5, -61.5, 0.6, 'breach-crates'); crateStack(15.5, -62.5, -0.4, 'breach-crates2');
    tyres(15, -60, 3, 'breach-tyres'); barrels(-23, -64, 0.5, true, 'breach-barrels'); barrels(23.5, -66, -0.5, false, 'breach-barrels2');
    poolAt(0, -68, 10, [0.7, 0.85, 1.0], 0.28);
    taken.push([0, -66, 24]);
  });
  cluster('w1', () => {
    nest(-26.5, 51.5, -1.0, 'w1-nest'); barrierLine(-25, 46, 0.2, 2, 'w1-barrier'); barrels(-27, 35, 0.4, true, 'w1-barrels');
    crateStack(-23.5, 48.2, 0.5, 'w1-crates'); rubble(-22, 56, 2.2, 8, 'w1-rubble'); lamp(-24.5, 43, 0, 'w1-lamp', false);
    trashCluster(-28, 57, 'w1-trash'); fence(-33.4, 28, Math.PI / 2, 4, 'w1-fence');
  });
  cluster('w2', () => {
    chicane(25.5, 33, 0.1, 'w2-chicane'); barrels(27, 28.5, 0.2, false, 'w2-barrels'); rubble(24.5, 55, 2.3, 8, 'w2-rubble'); carWreck(25.5, 61.5, 0.3, false, 'w2-car');
    nest(10.5, 40, Math.PI - 0.3, 'w2-nest'); lamp(5, 41, 2, 'w2-lamp', false); tyres(22, 30.5, 2, 'w2-tyres'); crateStack(-3.5, 30, 0.5, 'w2-crates');
    cementPile(29, 40, 'w2-cement'); fence(33.4, 48, Math.PI / 2, 4, 'w2-fence');
  });
  cluster('w3', () => {
    barrierLine(-20, 13, 1.2, 3, 'w3-barrier'); nest(-8, 20, Math.PI, 'w3-nest'); carWreck(-5.5, -10.5, 1.5, false, 'w3-car');
    barrels(-27, -17, 0.5, false, 'w3-barrels'); crateStack(-1, 5.5, 0.3, 'w3-crates'); lamp(-12, 15, 1.2, 'w3-lamp', false);
    genSet(-28, 14, 0.2, 'w3-gen'); rubble(-26, -10, 2.0, 7, 'w3-rubble');
  });
  cluster('w4', () => {
    lamp(24.5, -22, -1.6, 'w4-lamp-A', true); lamp(8, -17.5, 1.6, 'w4-lamp-B', true);
    nest(26, -14, -1.57 + 0.2, 'w4-nest'); barrierLine(26, -22, Math.PI, 3, 'w4-barrier'); barrels(27, -17, 0.3, false, 'w4-barrels');
    tyres(22, -27, 3, 'w4-tyres'); crateStack(23.5, -24.5, 0.2, 'w4-crates'); rubble(8, -3, 2.0, 7, 'w4-rubble'); genSet(30, -8, 1.2, 'w4-gen');
    fence(19, -33, 0, 4, 'w4-fence');
  });
  cluster('w5', () => {
    lamp(-18, -33.5, -0.8, 'w5-lamp', true); nest(-19, -28, Math.PI - 0.2, 'w5-nest'); barrierLine(8.5, -41, Math.PI + 0.2, 3, 'w5-barrier');
    barrels(11.5, -33, 0.4, true, 'w5-fire'); rubble(-17.5, -55, 2.2, 8, 'w5-rubble'); carWreck(14, -50, 2.0, false, 'w5-car');
    tyres(-6, -22, 2, 'w5-tyres'); trashCluster(-26, -40, 'w5-trash'); cementPile(-25, -55, 'w5-cement');
  });
  cluster('scatter', () => {
    let placed = 0; let guard = 0;
    const kinds = ['rubble', 'rubble', 'rubble', 'trash', 'tyres', 'cement', 'barrels', 'barrier'];
    while (placed < 22 && guard++ < 500) {
      const x = rr(-32, 32); const z = rr(-68, 68);
      if (!free(x, z, 2.2)) continue;
      const k = pick(kinds); let done = false;
      if (k === 'rubble') done = rubble(x, z, rr(1.0, 1.8), 6, 'scatter-rubble');
      else if (k === 'trash') done = trashCluster(x, z, 'scatter-trash');
      else if (k === 'tyres') done = tyres(x, z, 2, 'scatter-tyres');
      else if (k === 'cement') done = cementPile(x, z, 'scatter-cement');
      else if (k === 'barrels') done = barrels(x, z, rr(0, 6), false, 'scatter-barrels');
      else if (k === 'crates') done = crateStack(x, z, rr(0, 6), 'scatter-crates');
      else done = barrierLine(x, z, rr(0, 6), 1, 'scatter-barrier');
      if (done) { placed++; taken.push([x, z, 2.0]); }
    }
  });
  cluster('poles', () => { // utility poles + wires just outside the east/west perimeter walls
    const rsP = mulberry(77);
    for (const sx of [-1, 1]) {
      let prev = null;
      for (const z0 of [-60, -30, 0, 30, 60]) {
        const x = sx * 38.8; const z = z0 + (rsP() - 0.5) * 8;
        M('pole', x, z, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 1.0, 0, { rz: (rsP() - 0.5) * 0.08 });
        if (prev) {
          const dx = x - prev[0]; const dz = z - prev[1]; const len = Math.hypot(dx, dz);
          for (const [oy, off] of [[5.45, 0.3], [4.55, -0.3]]) SP((x + prev[0]) / 2, (z + prev[1]) / 2, [{ t: 'box', m: 'rubber', x: (x + prev[0]) / 2 + off, y: oy, z: (z + prev[1]) / 2, ry: Math.atan2(-dz, dx), sx: len, sy: 0.03, sz: 0.03, c: 0x101012 }]);
        }
        prev = [x, z];
      }
    }
  });

  // ====================================================================================== backdrop ring
  const backdropStats = { tris: 0, buildings: 0 };
  cluster('backdrop', () => buildBackdrop());
  function buildBackdrop() {
    const kitA = KITS.factory; const kitB = KITS.apartments;
    if (!kitA && !kitB) return false;
    const rsB = mulberry(Math.floor(rng() * 1e9) + 3);
    const bchunks = new Map();
    function sidePos(side, s, d) {
      switch (side) { case 'E': return [ARENA.x + d, s]; case 'W': return [-(ARENA.x + d), -s]; case 'N': return [-s, ARENA.z + d]; default: return [s, -(ARENA.z + d)]; }
    }
    const bch = (side, s) => {
      const idx = Math.floor((s + 100) / 34); const key = side + idx; let c = bchunks.get(key);
      if (!c) { const p = sidePos(side, idx * 34 - 100 + 17, 12); c = { near: new Batch(p[0], p[1]), far: new Batch(p[0], p[1]), ox: p[0], oz: p[1] }; bchunks.set(key, c); }
      return c;
    };
    const SIDE_YAW = { E: -Math.PI / 2, W: Math.PI / 2, N: Math.PI, S: 0 };
    const SIDE_TAN = { E: [0, 1], W: [0, -1], N: [-1, 0], S: [1, 0] };
    const catA = kitA ? catalog(kitA, { frames: true, maxTris: 460 }) : [];
    const catB = kitB ? catalog(kitB, { frames: false, maxTris: 260 }) : [];
    stats.catA = catA.map((m) => Math.round(m.tris)); stats.catB = catB.map((m) => Math.round(m.tris));
    const catA2 = kitA ? catalog(kitA, { frames: false, maxTris: 260 }) : [];
    const blankA = kitA ? blankModule(kitA) : null; const blankB = kitB ? blankModule(kitB) : null;
    const m4 = new THREE.Matrix4(); const mt = new THREE.Matrix4(); const mb = new THREE.Matrix4(); const full = new THREE.Matrix4(); const R = new THREE.Matrix4();

    function addBuilding(side, row, s0, widthCols, storeys, d) {
      const useApt = side === 'N' && kitB; const cat = useApt ? catB : (row === 'A' ? catA : catA2); const blank = useApt ? blankB : blankA;
      if (!cat.length && !blank) return;
      const yaw = SIDE_YAW[side] + (rsB() - 0.5) * (row === 'A' ? 0.03 : 0.1);
      const wTot = widthCols * 3; const c = bch(side, s0 + wTot / 2);
      const [bx, bz] = sidePos(side, s0, d);
      const tan = SIDE_TAN[side]; const sY = Math.sin(yaw); const cY = Math.cos(yaw);
      // --- iteration 3: per-building frontage variant (own PRNG: layout rng untouched). Same geometry + shared (tint-cloned) materials, so no extra draws.
      const rv = mulberry((Math.floor((s0 + 300) * 37) + 100003 * ('ENSW'.indexOf(side) + 1) + (row === 'A' ? 7 : 13)) >>> 0);
      const pat = Math.floor(rv() * 4); // 0 plain | 1 floor bands | 2 vertical piers | 3 single module + service storeys + heavy parapet
      const WT = FACADE_TINTS[Math.floor(rv() * FACADE_TINTS.length)]; const FT = FRAME_TINTS[Math.floor(rv() * FRAME_TINTS.length)];
      const mono = cat.length ? cat[Math.floor(rv() * cat.length)] : blank;
      const bandC = LL(0.62 * WT[0], 0.59 * WT[1], 0.55 * WT[2]);
      const hs = []; let h = storeys;
      for (let k = 0; k < widthCols; k++) { h = clamp(h + pick([-2, -1, 0, 0, 0, 0, 1]), Math.max(3, storeys - 3), storeys + 1); hs.push(h); }
      if (rsB() < 0.35) { const k0 = Math.floor(rsB() * widthCols); hs[k0] = Math.max(3, hs[k0] - 2); }
      const depth = row === 'A' ? 9 : 10;
      for (let k = 0; k < widthCols; k++) { // dark volume per column (interior + visible sides)
        const hh = hs[k] * 3; const lx = k * 3 + 1.5; const lz = -depth / 2 - 0.25;
        const spec = [{ t: 'box', m: 'rubber', x: bx + tan[0] * lx + sY * lz, y: hh / 2, z: bz + tan[1] * lx + cY * lz, ry: yaw, sx: 3.0, sy: hh, sz: depth, c: 0x161311 }];
        c.near.specs(spec, { ao0: 1 }); c.far.specs(spec, { ao0: 1 });
      }
      R.makeRotationY(yaw);
      for (let k = 0; k < widthCols; k++) {
        for (let sI = 2; sI < hs[k]; sI++) { // storeys 0-1 hide behind the 5 m perimeter wall
          let mod = (sI === 2 && rsB() < 0.15 && blank) ? blank : (cat.length ? cat[Math.min(cat.length - 1, Math.floor(rsB() * cat.length))] : blank);
          if (pat === 3 && mono) mod = (sI % 3 === 0 && blank) ? blank : mono;
          if (!mod) continue;
          const lx = k * 3; const ly = sI * 3;
          mt.makeTranslation(bx + tan[0] * lx, ly, bz + tan[1] * lx); m4.multiplyMatrices(mt, R);
          mb.makeTranslation(-mod.ox, -mod.oy, 0); full.multiplyMatrices(m4, mb);
          const cv = 0.9 + rv() * 0.2; const ct = [WT[0] * cv, WT[1] * cv, WT[2] * cv]; const cf = [FT[0] * (0.9 + rv() * 0.2), FT[1], FT[2]];
          for (const p of mod.wall) { const tm = tintable(p.mat, HAZE_BACK); c.near.geoWorld(p.geo, tm, full, { col: ct }); c.far.geoWorld(p.geo, tm, full, { col: ct }); }
          if (mod.frame) for (const p of mod.frame) c.near.geoWorld(p.geo, tintable(p.mat, HAZE_BACK), full, { col: cf });
          if (mod.frame && rsB() < 0.09) { // lit window
            c.near.specs([{ t: 'box', m: 'glow:win', x: bx + tan[0] * (lx + 1.5) - sY * 0.14, y: ly + 1.55, z: bz + tan[1] * (lx + 1.5) - cY * 0.14, ry: yaw, sx: 1.0, sy: 1.3, sz: 0.03, c: 0xffffff }], { ao0: 1 });
          }
        }
        const top = hs[k] * 3; const nb = Math.max(hs[Math.max(0, k - 1)], hs[Math.min(widthCols - 1, k + 1)]);
        if (nb > hs[k] || rsB() < 0.3) { // ragged top: rebar + slab chunks
          const lx = k * 3 + 1.5; const wx = bx + tan[0] * lx; const wz = bz + tan[1] * lx; const sp = [];
          for (let i = 0; i < 3; i++) sp.push({ t: 'cyl6', m: 'rubber', x: wx + (rsB() - 0.5) * 2, y: top + 0.6, z: wz + (rsB() - 0.5) * 2, rx: (rsB() - 0.5) * 0.7, rz: (rsB() - 0.5) * 0.7, sx: 0.05, sy: 1 + rsB(), sz: 0.05, c: LL(0.7, 0.55, 0.45) });
          sp.push({ t: 'rbox', m: 'rubber', x: wx + (rsB() - 0.5), y: top + 0.1, z: wz - 0.4, ry: yaw + (rsB() - 0.5), rz: (rsB() - 0.5) * 0.4, sx: 1.6, sy: 0.3, sz: 1.4, r: 0.03, c: LL(0.7, 0.68, 0.64) });
          c.near.specs(sp, { ao0: 1 }); c.far.specs(sp, { ao0: 1 });
        }
      }
      try { // cornice / parapet, floor bands, piers: a few merged boxes into the existing 'rubber' batch (same draw as the dark volumes)
        const fs = []; const lw = (k0, k1) => (k0 + k1 + 1) * 1.5; // local x centre of columns k0..k1
        const put = (k0, k1, y, sy, sz, zoff, col, grow = 0) => fs.push({ t: 'box', m: 'rubber', x: bx + tan[0] * lw(k0, k1) + sY * zoff, y, z: bz + tan[1] * lw(k0, k1) + cY * zoff, ry: yaw, sx: (k1 - k0 + 1) * 3 + grow, sy, sz, c: col });
        for (let k0 = 0; k0 < widthCols;) { let k1 = k0; while (k1 + 1 < widthCols && hs[k1 + 1] === hs[k0]) k1++; put(k0, k1, hs[k0] * 3 + (pat === 3 ? 0.4 : 0.14), pat === 3 ? 0.8 : 0.28, pat === 3 ? 0.95 : 0.7, 0.1, bandC, 0.04); k0 = k1 + 1; }
        if (pat === 1) {
          for (let sI = 3; sI < storeys + 2; sI += 2) {
            for (let k0 = 0; k0 < widthCols;) { if (hs[k0] <= sI) { k0++; continue; } let k1 = k0; while (k1 + 1 < widthCols && hs[k1 + 1] > sI) k1++; put(k0, k1, sI * 3 - 0.02, 0.24, 0.5, 0.06, bandC, 0.03); k0 = k1 + 1; }
          }
        } else if (pat === 2) {
          for (let k = 0; k <= widthCols; k += 2) {
            const top = Math.min(hs[Math.min(k, widthCols - 1)], hs[Math.max(0, k - 1)]) * 3; const hh = top - 6; if (hh < 2) continue;
            fs.push({ t: 'box', m: 'rubber', x: bx + tan[0] * k * 3 + sY * 0.1, y: 6 + hh / 2, z: bz + tan[1] * k * 3 + cY * 0.1, ry: yaw, sx: 0.34, sy: hh, sz: 0.62, c: bandC });
          }
        }
        if (fs.length) { c.near.specs(fs, { ao0: 1 }); stats.facadeTris = (stats.facadeTris || 0) + fs.length * 12; } // near LOD only (triangle budget)
      } catch (e) { /* ignore */ }
      if (row === 'A' && rsB() < 0.18 && widthCols >= 3) { // scaffold on upper storeys
        const k0 = Math.floor(rsB() * (widthCols - 2)); const bays = 2; const top = Math.min(hs[k0], hs[k0 + 1]) * 3 - 3; const sp = [];
        if (top > 7) {
          for (let b = 0; b <= bays; b++) { const lx = (k0 + b) * 3; sp.push({ t: 'cyl8', m: 'rubber', x: bx + tan[0] * lx + sY * 0.7, y: top / 2 + 3, z: bz + tan[1] * lx + cY * 0.7, sx: 0.08, sy: top - 3, sz: 0.08, c: 0x4a4e52 }); }
          for (let ly = 6.5; ly < top + 3; ly += 3) {
            const lm = k0 * 3 + bays * 1.5; const wx = bx + tan[0] * lm + sY * 0.7; const wz = bz + tan[1] * lm + cY * 0.7;
            sp.push({ t: 'cyl8', m: 'rubber', x: wx, y: ly, z: wz, ry: yaw - Math.PI / 2 * 0, rz: Math.PI / 2, sx: 0.07, sy: bays * 3, sz: 0.07, c: 0x4a4e52 });
            sp.push({ t: 'box', m: 'wood', x: wx + sY * 0.25, y: ly + 0.05, z: wz + cY * 0.25, ry: yaw, sx: bays * 3, sy: 0.05, sz: 0.9, c: 0x4a3b2c });
          }
          c.near.specs(sp, { ao0: 1 });
        }
      }
      stats.buildings++;
    }

    for (const side of ['E', 'W', 'N', 'S']) {
      const L2 = (side === 'E' || side === 'W') ? 88 : 50;
      for (const row of ['A', 'B']) {
        const d = row === 'A' ? 5 + rsB() * 2 : 19 + rsB() * 3;
        const bw = row === 'A' ? 17 : 15;
        let s = -L2 + (row === 'B' ? 4 + rsB() * 8 : rsB() * 3);
        while (s < L2) {
          const cols = 3 + Math.floor(rsB() * (row === 'A' ? 5 : 6)); const wTot = cols * 3;
          const inBreach = side === 'S' && s + wTot > -bw && s < bw;
          if (!inBreach && !(rsB() < 0.12)) addBuilding(side, row, s, cols, row === 'A' ? 4 + Math.floor(rsB() * 3) : 6 + Math.floor(rsB() * 4), d + (rsB() - 0.5) * 1.2);
          s += wTot + (rsB() < 0.3 ? 3 + rsB() * 9 : 0.2);
        }
      }
    }
    for (const c of bchunks.values()) {
      const near = c.near.flush({ cast: false, receive: false, noPos: true }); const far = c.far.flush({ cast: false, receive: false, noPos: true });
      backdropStats.tris += c.near.tris;
      const lod = new THREE.LOD(); lod.position.set(c.ox, 0, c.oz); lod.addLevel(near, 0); lod.addLevel(far, BACK_FAR);
      lod.updateMatrix(); lod.matrixAutoUpdate = false; lod.name = 'backdrop_chunk'; lod.updateMatrixWorld(true);
      group.add(lod);
    }
    return true;
  }
  function catalog(kit, opts) { // wall modules (3 m cells) with their matching window-frame piece
    const out = [];
    for (const [name, e] of kit) {
      if (!name.startsWith('wall_')) continue;
      if (/corner|angled|pier|end|door|garage/.test(name)) continue;
      if (e.box.max.z < -0.5 || e.box.max.z > 0.35) continue;
      const w = e.box.max.x - e.box.min.x; if (w < 2.8 || w > 3.2) continue;
      const suffix = name.slice(5); const fr = opts.frames ? kit.get(suffix) : null;
      if (opts.frames && !fr && suffix !== 'standard_standard_01') continue;
      const tw = e.parts.reduce((a, p) => a + p.geo.index.count / 3, 0); const tf = fr ? fr.parts.reduce((a, p) => a + p.geo.index.count / 3, 0) : 0;
      if (tw + tf > opts.maxTris) continue;
      out.push({ wall: e.parts, frame: fr ? fr.parts : null, ox: Math.round(e.box.min.x), oy: Math.round(e.box.min.y), tris: tw + tf });
    }
    return out;
  }
  function blankModule(kit) {
    const e = kit.get('wall_standard_standard_01'); if (!e) return null;
    return { wall: e.parts, frame: null, ox: Math.round(e.box.min.x), oy: Math.round(e.box.min.y), tris: 0 };
  }

  // ====================================================================================== finalize
  for (const c of chunks.values()) {
    const b = c.batch; if (!b.n) continue;
    const detail = new THREE.Group();
    for (const { geo, mat } of b.parts()) {
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = !mat.transparent && !SMALL.has(mat); mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix(); detail.add(mesh); stats.meshes++;
    }
    detail.matrixAutoUpdate = false;
    const lod = new THREE.LOD(); lod.position.set(b.ox, 0, b.oz); lod.addLevel(detail, 0); lod.addLevel(new THREE.Object3D(), LOD_CUT);
    lod.updateMatrix(); lod.matrixAutoUpdate = false; lod.name = 'dressing_chunk'; lod.updateMatrixWorld(true);
    group.add(lod); stats.chunks++; stats.tris += b.tris;
    for (const k of Object.keys(b.use)) { stats.use = stats.use || {}; stats.use[k] = (stats.use[k] || 0) + b.use[k]; }
  }
  cluster('decals', () => buildDecals());
  function buildDecals() {
    const tex = decalAtlas(); if (!tex) return false;
    const rd = mulberry(90210); const rn = (a, b) => a + (b - a) * rd();
    const Q = []; const Y = 0.022;
    const add = (cx, cz, hx, hz, ry, cellI, col, a) => {
      if (routeDist(cx, cz) < 1.5 + Math.min(hx, hz) * 0.6) return; // keep the cyan route dashes / sleepers clear
      if (Math.abs(cx) > 34.5 || Math.abs(cz) > 71) return;
      Q.push({ x: cx, y: Y, z: cz, hx, hz, ry, cell: cellI, c: col, a, flip: rd() < 0.5 });
    };
    const at = (ox, oz, rot, lx, lz) => [ox + lx * Math.cos(rot) + lz * Math.sin(rot), oz - lx * Math.sin(rot) + lz * Math.cos(rot)];
    const GRIT = [0.74, 0.71, 0.66]; const DARK = [0.5, 0.5, 0.5]; const SOOT = [0.62, 0.6, 0.6];
    // --- tram stops: pale yellow platform-edge paint along both long sides, rail wear streaks, grit aprons at the ends, oil stains
    let trams = Array.isArray(level.solids) ? level.solids.filter((b) => b && b.min && b.max && b.tag === 'tram').map((b) => [(b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2, b.max.x - b.min.x, b.max.z - b.min.z]) : [];
    if (!trams.length) trams = SPEC_TRAMS.map((t) => [t[0], t[1], 4, 9]);
    for (const [tx, tz, w, d] of trams) {
      const alongZ = d >= w; const L = Math.max(w, d); const Wd = Math.min(w, d); const ry0 = alongZ ? Math.PI / 2 : 0;
      for (const sg of [-1, 1]) {
        const off = Wd / 2 + 0.95; const px = alongZ ? tx + sg * off : tx; const pz = alongZ ? tz : tz + sg * off;
        add(px, pz, L * 0.46, 0.42, ry0, 2, [1.0, 0.93, 0.62], 0.78);
        const ox = alongZ ? tx + sg * (Wd / 2 + 1.9) : tx; const oz = alongZ ? tz : tz + sg * (Wd / 2 + 1.9);
        add(ox, oz, L * 0.4, 0.9, ry0 + rn(-0.03, 0.03), 1, DARK, 0.55);
      }
      for (const sg of [-1, 1]) { const ex = alongZ ? tx : tx + sg * (L / 2 + 1.2); const ez = alongZ ? tz + sg * (L / 2 + 1.2) : tz; add(ex, ez, 2.6, 2.1, rn(0, 6.28), 0, GRIT, 0.85); }
      add(tx + rn(-0.5, 0.5), tz + rn(-1, 1), 1.9, 1.9, rn(0, 6.28), 3, SOOT, 0.6);
    }
    // --- barricades (concrete blocks + jersey lines + chicanes): skid scuffs in front, grit fans at the ends, one faded orange hazard stripe
    const blocks = Array.isArray(level.solids) ? level.solids.filter((b) => b && b.min && b.max && b.tag === 'block').map((b) => [(b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2, b.max.x - b.min.x, b.max.z - b.min.z]) : [];
    if (!blocks.length) for (const [x, z] of SPEC_BLOCKS) blocks.push([x, z, 4, 2]);
    for (const [bx, bz, w, d] of blocks) {
      const alongX = w >= d; const L = Math.max(w, d); const Wd = Math.min(w, d);
      for (const sg of [-1, 1]) {
        const px = alongX ? bx : bx + sg * (Wd / 2 + 0.9); const pz = alongX ? bz + sg * (Wd / 2 + 0.9) : bz;
        add(px, pz, L * 0.62, 0.85, alongX ? 0 : Math.PI / 2, 1, DARK, 0.6);
      }
      for (const sg of [-1, 1]) { const ex = alongX ? bx + sg * (L / 2 + 0.8) : bx; const ez = alongX ? bz : bz + sg * (L / 2 + 0.8); add(ex, ez, 1.8, 1.5, rn(0, 6.28), 0, GRIT, 0.8); }
      { const sg = rd() < 0.5 ? -1 : 1; const px = alongX ? bx + rn(-0.5, 0.5) : bx + sg * (Wd / 2 + 1.3); const pz = alongX ? bz + sg * (Wd / 2 + 1.3) : bz + rn(-0.5, 0.5); add(px, pz, 1.35, 0.5, (alongX ? 0 : Math.PI / 2) + rn(-0.12, 0.12), 2, [1.0, 0.62, 0.3], 0.7); }
    }
    for (const st of sites) {
      const half = ((st.n || 1) - 1) * (st.sp || 1.75) / 2; const ux = Math.sin(st.rot); const uz = Math.cos(st.rot); // line axis in world
      if (st.k === 'barrier' || st.k === 'chicane') {
        const L = half + 1.4;
        for (const sg of [-1, 1]) { const [px, pz] = at(st.x, st.z, st.rot, sg * 1.35, rn(-0.3, 0.3)); add(px, pz, L * 0.9, 0.7, st.rot + Math.PI / 2, 1, DARK, 0.5); }
        for (const sg of [-1, 1]) add(st.x + ux * sg * (half + 1.3), st.z + uz * sg * (half + 1.3), 1.5, 1.3, rn(0, 6.28), 0, GRIT, 0.75);
        { const [px, pz] = at(st.x, st.z, st.rot, 1.5, rn(-0.6, 0.6)); add(px, pz, 1.1, 0.4, st.rot + Math.PI / 2 + rn(-0.2, 0.2), 2, [0.92, 0.9, 0.86], 0.55); }
      } else if (st.k === 'tyres') {
        add(st.x, st.z, 2.1, 2.1, rn(0, 6.28), 3, [0.52, 0.5, 0.5], 0.85);   // black rubber smudge / soot
        add(st.x + rn(-0.4, 0.4), st.z + rn(-0.4, 0.4), 2.6, 2.4, rn(0, 6.28), 0, [0.62, 0.6, 0.57], 0.7);
        add(st.x + 1.2, st.z - 1.0, 1.5, 0.8, rn(0, 6.28), 1, DARK, 0.55); add(st.x - 1.0, st.z + 1.1, 1.3, 0.7, rn(0, 6.28), 1, DARK, 0.5);
      }
    }
    if (!Q.length) return false;
    const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: 1 });
    mat.name = 'ground_decals'; hazeMat(mat, 0.22, 34, 100);
    const mesh = new THREE.Mesh(decalGeometry(Q), mat); mesh.name = 'ground_decals'; mesh.renderOrder = 0; mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData.ground = true; mesh.userData.noCast = true; mesh.userData.noPick = true;
    group.add(mesh); stats.decals = Q.length;
    return true;
  }
  const parts = [];
  if (fireEm.length) { const f = new Particles('fire', fireEm, 6, 11); const s = new Particles('smoke', smokeEm, 8, 12); group.add(s.points, f.points); parts.push(f, s); stats.fires = fireEm.length; }
  let poolMat = null;
  if (poolsC.length && gradTexture()) {
    poolMat = glowMaterial(1.0);
    const pm = new THREE.Mesh(quadsGeometry(poolsC, false), poolMat); pm.frustumCulled = false; pm.renderOrder = 1; pm.name = 'light_pools'; group.add(pm);
  }
  if (gradTexture()) { // floodlight spill glowing above the perimeter wall at the convoy breach
    const sp = new THREE.Mesh(quadsGeometry([{ x: 0, y: 9, z: -74.2, rx: 15, rz: 10, c: [0.62, 0.78, 1.0], a: 0.55, ry: 0 }], true), glowMaterial(1.0));
    sp.name = 'breach_spill'; sp.renderOrder = 1; group.add(sp);
  }
  let acc = 0;
  group.userData.update = (dt, t) => {
    acc += dt; const tt = typeof t === 'number' ? t : acc;
    for (const p of parts) p.update(dt, tt);
    if (poolMat) poolMat.opacity = 0.92 + 0.08 * Math.sin(tt * 9.0) * Math.sin(tt * 3.7);
  };
  stats.backdropTris = backdropStats.tris;
  group.userData.stats = stats;
}
