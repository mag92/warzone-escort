// dressing.js (artistLOL, iteration 2) — war-torn arena set dressing.
// makeSetDressing(rng, level) -> THREE.Group (decorative only, no colliders required).
// Everything is merged per material: ~14 draw calls, <= ~25k triangles. Never throws (returns an empty group on failure).
import * as THREE from 'three';
import { makeTexture } from './textures.js';

const SPEC_WP = [[0, 63], [-17, 46], [15, 27], [-16, 5], [17, -17], [-12, -39], [0, -65]];
const SPEC_START = [2, 67.5];
const SPEC_DOORS = { A: [-30, 40], B: [30, 20], C: [-30, -4], D: [30, -31] };
const SPEC_BLOCKS = [[-10, 48], [9, 33], [-9, 9], [10, -12], [-6, -38]];
const SPEC_TRAMS = [[22, 45], [-23, 22], [23, -3], [-23, -46]];
const SPEC_PICK = [[12, 28], [14, -18], [-13, 6], [-10, -40]];
const PLAYER = [-4, 65];
const SH = 3.2; // storey height

// ---------------------------------------------------------------- primitives / baking
const PRIMS = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cone: new THREE.ConeGeometry(0.5, 1, 8),
  dodeca: new THREE.DodecahedronGeometry(0.5, 0),
  octa: new THREE.OctahedronGeometry(0.5, 0)
};
const SRC = {};
function src(t) {
  let s = SRC[t];
  if (!s) {
    const base = PRIMS[t] || PRIMS.box;
    const g = base.index ? base.toNonIndexed() : base;
    s = { pos: g.attributes.position.array, nor: g.attributes.normal.array, n: g.attributes.position.count };
    SRC[t] = s;
  }
  return s;
}
const _m4 = new THREE.Matrix4(); const _n3 = new THREE.Matrix3(); const _p = new THREE.Vector3(); const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(); const _e = new THREE.Euler(0, 0, 0, 'YXZ'); const _c = new THREE.Color(); const _v = new THREE.Vector3(); const _nv = new THREE.Vector3();

// specs: {t,x,y,z,rx,ry,rz,sx,sy,sz,c,boost}. Euler order YXZ (yaw applied last). UVs are box-projected from world position.
function bake(specs, opt = {}) {
  const aoH = opt.aoH || 1.4; const ao0 = opt.ao0 === undefined ? 0.62 : opt.ao0; const uvS = opt.uvScale || 0.22;
  let total = 0;
  for (let i = 0; i < specs.length; i++) total += src(specs[i].t || 'box').n;
  const P = new Float32Array(total * 3); const N = new Float32Array(total * 3); const Co = new Float32Array(total * 3); const U = new Float32Array(total * 2);
  let o = 0;
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i]; const sr = src(s.t || 'box');
    _p.set(s.x || 0, s.y || 0, s.z || 0); _e.set(s.rx || 0, s.ry || 0, s.rz || 0); _q.setFromEuler(_e);
    _s.set(s.sx === undefined ? 1 : s.sx, s.sy === undefined ? 1 : s.sy, s.sz === undefined ? 1 : s.sz);
    _m4.compose(_p, _q, _s); _n3.getNormalMatrix(_m4);
    _c.set(s.c === undefined ? 0x888888 : s.c);
    const boost = s.boost || 1;
    for (let v = 0; v < sr.n; v++) {
      _v.set(sr.pos[v * 3], sr.pos[v * 3 + 1], sr.pos[v * 3 + 2]).applyMatrix4(_m4);
      _nv.set(sr.nor[v * 3], sr.nor[v * 3 + 1], sr.nor[v * 3 + 2]).applyMatrix3(_n3).normalize();
      let k = boost;
      if (boost <= 1) {
        const h = Math.min(1, Math.max(0, _v.y / aoH));
        k = (ao0 + (1 - ao0) * h) * (0.9 + 0.14 * Math.max(0, _nv.y));
      }
      const j = (o + v) * 3;
      P[j] = _v.x; P[j + 1] = _v.y; P[j + 2] = _v.z; N[j] = _nv.x; N[j + 1] = _nv.y; N[j + 2] = _nv.z;
      Co[j] = _c.r * k; Co[j + 1] = _c.g * k; Co[j + 2] = _c.b * k;
      const ax = Math.abs(_nv.x); const ay = Math.abs(_nv.y); const az = Math.abs(_nv.z);
      let u; let w;
      if (ax >= ay && ax >= az) { u = _v.z; w = _v.y; } else if (ay >= az) { u = _v.x; w = _v.z; } else { u = _v.x; w = _v.y; }
      U[(o + v) * 2] = u * uvS; U[(o + v) * 2 + 1] = w * uvS;
    }
    o += sr.n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(Co, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// RGBA soft geometry (decals / beams): lists are {p:[], c:[]} flat arrays (non-indexed triangles)
function newSoft() { return { p: [], c: [] }; }
function softTri(L, a, b, c, ca, cb, cc) { L.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); L.c.push(...ca, ...cb, ...cc); }
function rgb(hex) { _c.set(hex); return [_c.r, _c.g, _c.b]; }
const SEG = 8;
// horizontal soft ellipse on the ground (centre alpha a, fading to 0)
function flat(L, x, y, z, rx, rz, rot, hex, a) {
  const [r, g, b] = rgb(hex); const cs = Math.cos(rot); const sn = Math.sin(rot);
  const pt = (k, f) => { const an = (k / SEG) * Math.PI * 2; const lx = Math.cos(an) * rx * f; const lz = Math.sin(an) * rz * f; return [x + lx * cs + lz * sn, y, z - lx * sn + lz * cs]; };
  const c0 = [r, g, b, a]; const c1 = [r, g, b, a * 0.72]; const c2 = [r, g, b, 0]; const ctr = [x, y, z];
  if (L.simple) { const c3 = [r, g, b, a * 0.55]; for (let k = 0; k < SEG; k++) softTri(L, ctr, pt(k, 1), pt(k + 1, 1), c3, c2, c2); return; }
  for (let k = 0; k < SEG; k++) {
    softTri(L, ctr, pt(k, 0.5), pt(k + 1, 0.5), c0, c1, c1);
    softTri(L, pt(k, 0.5), pt(k, 1), pt(k + 1, 0.5), c1, c2, c1);
    softTri(L, pt(k + 1, 0.5), pt(k, 1), pt(k + 1, 1), c1, c2, c2);
  }
}
// vertical soft ellipse (breach light spill)
function vert(L, x, y, z, rw, rh, rotY, hex, a) {
  const [r, g, b] = rgb(hex); const cs = Math.cos(rotY); const sn = Math.sin(rotY);
  const pt = (k, f) => { const an = (k / SEG) * Math.PI * 2; const lx = Math.cos(an) * rw * f; const ly = Math.sin(an) * rh * f; return [x + lx * cs, y + ly, z - lx * sn]; };
  const c0 = [r, g, b, a]; const c1 = [r, g, b, a * 0.72]; const c2 = [r, g, b, 0]; const ctr = [x, y, z];
  for (let k = 0; k < SEG; k++) {
    softTri(L, ctr, pt(k, 0.5), pt(k + 1, 0.5), c0, c1, c1);
    softTri(L, pt(k, 0.5), pt(k, 1), pt(k + 1, 0.5), c1, c2, c1);
    softTri(L, pt(k + 1, 0.5), pt(k, 1), pt(k + 1, 1), c1, c2, c2);
  }
}
// open light cone from p0 (radius r0, alpha a0) to p1 (radius r1, alpha a1)
function beam(L, p0, p1, r0, r1, hex, a0, a1, segs = 10) {
  const [r, g, b] = rgb(hex);
  const d = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
  const up = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(d, up).normalize(); const w = new THREE.Vector3().crossVectors(d, u).normalize();
  const ring = (k, pc, rad) => { const an = (k / segs) * Math.PI * 2; const cx = Math.cos(an) * rad; const cy = Math.sin(an) * rad; return [pc[0] + u.x * cx + w.x * cy, pc[1] + u.y * cx + w.y * cy, pc[2] + u.z * cx + w.z * cy]; };
  const ca = [r, g, b, a0]; const cb = [r, g, b, a1];
  for (let k = 0; k < segs; k++) {
    const A0 = ring(k, p0, r0); const A1 = ring(k + 1, p0, r0); const B0 = ring(k, p1, r1); const B1 = ring(k + 1, p1, r1);
    softTri(L, A0, B0, A1, ca, cb, ca); softTri(L, A1, B0, B1, ca, cb, cb);
  }
}
function softGeo(L) {
  if (!L.p.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(L.p), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(L.c), 4));
  g.computeBoundingSphere(); return g;
}

let GRAD_TEX = null;
function gradTex() {
  if (GRAD_TEX || typeof document === 'undefined') return GRAD_TEX;
  try {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const ctx = cv.getContext('2d'); const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.65)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
    GRAD_TEX = new THREE.CanvasTexture(cv); GRAD_TEX.colorSpace = THREE.SRGBColorSpace;
  } catch (e) { GRAD_TEX = null; }
  return GRAD_TEX;
}

// ---------------------------------------------------------------- main
export function makeSetDressing(rngIn, level) {
  const group = new THREE.Group(); group.name = 'set_dressing';
  group.userData.update = null; group.userData.colliders = [];
  try { return build(group, rngIn, level || {}); } catch (e) {
    try { console.warn('[dressing] failed', e); } catch (_) { /* noop */ }
    return group;
  }
}

function build(group, rngIn, level) {
  const rng = typeof rngIn === 'function' ? rngIn : Math.random;
  const rr = (a, b) => a + (b - a) * rng();
  const pick = (arr) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---------- level facts (defensive) ----------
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
  const segD = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax; const dz = bz - az; const L2 = dx * dx + dz * dz; let u = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0; u = clamp(u, 0, 1);
    return Math.hypot(px - (ax + dx * u), pz - (az + dz * u));
  };
  const routeDist = (x, z) => { let b = Infinity; for (let i = 1; i < route.length; i++) b = Math.min(b, segD(x, z, route[i - 1][0], route[i - 1][1], route[i][0], route[i][1])); return b; };
  const taken = []; // cluster footprints
  const skipped = []; const placed = [];
  function ok(x, z, r, name) {
    let good = true; let why = '';
    if (Math.abs(x) > 34 - r * 0.5 || Math.abs(z) > 70.5 - r * 0.5) { good = false; why = 'edge'; }
    else if (routeDist(x, z) < 3.2 + r) { good = false; why = 'route'; }
    else if (Math.hypot(x - PLAYER[0], z - PLAYER[1]) < 3.5 + Math.min(r, 1.2)) { good = false; why = 'start'; }
    else if (Math.hypot(x, z + 66.5) < 3.5 + r) { good = false; why = 'beacon'; }
    else if (Math.hypot(x, z + 50) < 5 + r) { good = false; why = 'loader'; }
    if (good) for (const d of doors) if (Math.hypot(x - d[0], z - d[1]) < 5 + r * 0.5) { good = false; why = 'door'; break; }
    if (good) for (const p of pickups) if (Math.hypot(x - p[0], z - p[1]) < 2.5 + r * 0.5) { good = false; why = 'pickup'; break; }
    if (good) {
      for (const b of solids) {
        const dx = Math.max(b.minx - x, 0, x - b.maxx); const dz = Math.max(b.minz - z, 0, z - b.maxz);
        if (Math.hypot(dx, dz) < (b.big ? 2.5 : 1.2) + r * 0.6) { good = false; why = 'solid'; break; }
      }
    }
    (good ? placed : skipped).push(good ? (name || '?') : (name || '?') + '@' + Math.round(x) + ',' + Math.round(z) + ':' + why);
    return good;
  }
  const free = (x, z, r) => { for (const t of taken) if (Math.hypot(x - t[0], z - t[1]) < r + t[2]) return false; return true; };

  // ---------- material lists ----------
  const conc = []; const concSide = { N: [], S: [], E: [], W: [] };
  const cloth = []; const metal = []; const glow = [];
  const scorch = newSoft(); scorch.simple = true; const pools = newSoft(); const fpools = newSoft(); const beams = newSoft();
  const fires = []; const smokes = [];

  // local->world adder: yaw rot about Y, origin (ox,oz), optional lift oy
  const T = (list, ox, oz, rot, oy = 0) => {
    const c = Math.cos(rot); const s = Math.sin(rot);
    return (o) => { const x = o.x || 0; const z = o.z || 0; list.push(Object.assign({}, o, { x: ox + x * c + z * s, z: oz - x * s + z * c, y: (o.y || 0) + oy, ry: (o.ry || 0) + rot })); };
  };
  const W = (ox, oz, rot, lx, lz) => { const c = Math.cos(rot); const s = Math.sin(rot); return [ox + lx * c + lz * s, oz - lx * s + lz * c]; };

  const SAND = [0xb7a67e, 0xa6966f, 0x9b8c68, 0xbfae84, 0x88805c, 0x7d8460];
  const CONC = [0xa29d94, 0x948f86, 0xb0aa9f, 0x8a857d, 0x9d968a];
  const CONC_WARM = [0xa89b86, 0x9a8f7c, 0x8f8576];
  const RUST = [0x8a4a2c, 0x6b3a24, 0x7b5230, 0x55422f];
  const CHAR = [0x2e2a28, 0x3a3532, 0x26221f, 0x45322a];

  // ---------- small builders ----------
  function bagRow(A, x0, z0, len, courses, bd = 0.5) {
    const bw = 0.8; const bh = 0.27; const n = Math.max(1, Math.round(len / bw));
    for (let c = 0; c < courses; c++) {
      const off = (c % 2) * bw * 0.5;
      for (let i = 0; i < n; i++) {
        const px = -len / 2 + (i + 0.5) * bw + off - (c % 2 ? bw * 0.25 : 0);
        if (Math.abs(px) > len / 2 + 0.05) continue;
        A({ t: 'box', x: x0 + px, y: bh * (c + 0.5) + 0.01, z: z0 + rr(-0.03, 0.03), ry: rr(-0.08, 0.08), rz: rr(-0.04, 0.04), sx: bw * rr(0.94, 1.04), sy: bh * rr(0.92, 1.12), sz: bd * rr(0.95, 1.08), c: pick(SAND) });
      }
    }
  }
  function crate(A, x, y, z, ry, s = 1, col) {
    const body = col || pick([0x6a5a3a, 0x59633f, 0x7a6a45]);
    A({ t: 'box', x, y: y + 0.26 * s, z, ry, sx: 0.8 * s, sy: 0.52 * s, sz: 0.58 * s, c: body });
    A({ t: 'box', x, y: y + 0.54 * s, z, ry, sx: 0.84 * s, sy: 0.05 * s, sz: 0.62 * s, c: 0x8a7a55 });
  }
  function nest(x, z, rot, name) {
    if (!ok(x, z, 2.5, name || 'nest')) return false;
    const A = T(cloth, x, z, rot);
    bagRow(A, 0, 0, 3.6, 3, 0.55);
    const wl = T(cloth, ...W(x, z, rot, -2.0, -0.85), rot + 0.55); bagRow(wl, 0, 0, 1.7, 2, 0.5);
    const wr = T(cloth, ...W(x, z, rot, 2.0, -0.85), rot - 0.55); bagRow(wr, 0, 0, 1.7, 2, 0.5);
    crate(A, 0.5, 0, -0.9, 0.3, 0.9); crate(A, -0.4, 0, -1.2, -0.4, 0.8, 0x4d5a3a);
    // spent ammo can + helmet-ish dome on the bags
    A({ t: 'dodeca', x: -1.1, y: 0.78, z: -0.1, sx: 0.4, sy: 0.26, sz: 0.4, c: 0x4b543b });
    flat(scorch, x, 0.012, z, 2.9, 2.0, rot, 0x050505, 0.5);
    return true;
  }
  function crateStack(x, z, rot, name) {
    if (!ok(x, z, 1.4, name || 'crates')) return false;
    const A = T(cloth, x, z, rot);
    crate(A, 0, 0, 0, 0, 1.15); crate(A, 0.85, 0, 0.1, 0.2, 1.0); crate(A, 0.1, 0.6, 0.02, 0.1, 1.0, 0x4d5a3a); crate(A, -0.9, 0, 0.2, -0.3, 0.9);
    flat(scorch, x, 0.012, z, 1.8, 1.3, rot, 0x050505, 0.4);
    return true;
  }
  function radioPost(x, z, rot) {
    if (!ok(x, z, 1.3, 'radio')) return false;
    const A = T(cloth, x, z, rot); const M = T(metal, x, z, rot); const G = T(glow, x, z, rot);
    crate(A, 0, 0, 0, 0, 1.2); crate(A, 0.05, 0.62, 0, 0.2, 1.0, 0x4d5a3a);
    M({ t: 'box', x: -0.1, y: 1.4, z: 0, sx: 0.55, sy: 0.3, sz: 0.34, c: 0x3b4a48 });
    M({ t: 'box', x: 0.14, y: 2.1, z: 0, rz: 0.08, sx: 0.03, sy: 1.5, sz: 0.03, c: 0x888e94 });
    G({ t: 'box', x: -0.3, y: 1.43, z: -0.18, sx: 0.12, sy: 0.07, sz: 0.02, c: 0x55ffb0, boost: 2.2 });
    G({ t: 'box', x: 0.0, y: 1.43, z: -0.18, sx: 0.1, sy: 0.07, sz: 0.02, c: 0x35e8ff, boost: 2.2 });
    flat(scorch, x, 0.012, z, 1.5, 1.2, rot, 0x050505, 0.4);
    return true;
  }
  function jersey(x, z, rot, name, broken) {
    if (!ok(x, z, 1.3, name || 'jersey')) return false;
    const A = T(conc, x, z, rot); const col = pick(CONC);
    const tilt = broken ? rr(-0.2, 0.2) : 0;
    A({ t: 'box', x: 0, y: 0.16, z: 0, rz: tilt, sx: 0.66, sy: 0.32, sz: 2.2, c: col });
    A({ t: 'box', x: 0, y: 0.56, z: 0, rz: tilt, sx: 0.46, sy: 0.5, sz: 2.2, c: col });
    A({ t: 'box', x: 0, y: 0.92, z: 0, rz: tilt, sx: 0.28, sy: 0.3, sz: 2.2, c: col });
    if (!broken && rng() < 0.5) A({ t: 'box', x: 0, y: 1.08, z: 0, sx: 0.3, sy: 0.04, sz: 2.2, c: 0xd9a21e });
    flat(scorch, x, 0.012, z, 0.9, 1.5, rot, 0x050505, 0.38);
    return true;
  }
  function jerseyRow(x, z, rot, n, name) { // chicane of n barriers, slightly staggered
    for (let i = 0; i < n; i++) { const [wx, wz] = W(x, z, rot, 0, (i - (n - 1) / 2) * 2.3); jersey(wx, wz, rot + rr(-0.12, 0.12), name, rng() < 0.2); }
  }
  function tires(x, z, n, name) {
    if (!ok(x, z, 1.1, name || 'tires')) return false;
    for (let k = 0; k < (n || 2); k++) {
      const a = k * 2.1 + rr(0, 1); const h = 1 + Math.floor(rng() * 3);
      for (let i = 0; i < h; i++) cloth.push({ t: 'cyl', x: x + Math.cos(a) * 0.55 * (k ? 1 : 0) + rr(-0.04, 0.04), y: 0.13 + i * 0.25, z: z + Math.sin(a) * 0.55 * (k ? 1 : 0) + rr(-0.04, 0.04), sx: 0.92, sy: 0.25, sz: 0.92, c: i % 2 ? 0x232325 : 0x1a1a1c });
    }
    flat(scorch, x, 0.012, z, 1.5, 1.4, 0, 0x050505, 0.45);
    return true;
  }
  function barrel(x, z, burning, name) {
    const col = burning ? pick([0x6b3a24, 0x55422f]) : pick([0x6b3a24, 0x4b543b, 0x3f5a73, 0x8a3a2a, 0x55422f]);
    const h = 0.95;
    metal.push({ t: 'cyl', x, y: h / 2, z, sx: 0.6, sy: h, sz: 0.6, c: col });
    metal.push({ t: 'cyl', x, y: h * 0.72, z, sx: 0.64, sy: 0.06, sz: 0.64, c: 0x2c2c2e });
    if (burning) {
      glow.push({ t: 'cyl', x, y: h + 0.01, z, sx: 0.5, sy: 0.04, sz: 0.5, c: 0xff7a22, boost: 2.2 });
      fires.push({ x, y: h + 0.1, z, s: 1.5, n: 5, h: 1.6 });
      smokes.push({ x, y: h + 0.9, z, s: 1.0, n: 4, h: 5.5 });
      flat(fpools, x, 0.02, z, 4.2, 4.2, 0, 0xff7a22, 0.4);
    }
  }
  function barrels(x, z, rot, burn, name) {
    if (!ok(x, z, 1.6, name || 'barrels')) return false;
    const spots = [[0, 0], [0.7, 0.35], [-0.2, 0.95], [-0.75, -0.2]];
    spots.forEach(([lx, lz], i) => { const [wx, wz] = W(x, z, rot, lx, lz); if (i < (burn ? 2 : 3 + (rng() < 0.5 ? 1 : 0))) barrel(wx, wz, burn && i === 0, name); });
    if (burn) { const [wx, wz] = W(x, z, rot, 0.7, 0.35); barrel(wx, wz, true, name); }
    flat(scorch, x, 0.012, z, 2.2, 2.0, rot, 0x050505, 0.5);
    return true;
  }
  function rubble(x, z, r, count, name) {
    if (!ok(x, z, r, name || 'rubble')) return false;
    for (let i = 0; i < count; i++) {
      const a = rng() * 6.283; const d = Math.sqrt(rng()) * r * 0.8; const s = rr(0.35, 1.0) * (1 - d / (r * 1.2));
      const sy = rr(0.4, 0.8);
      conc.push({ t: s > 0.55 ? 'dodeca' : 'octa', x: x + Math.cos(a) * d, y: s * sy * 0.35, z: z + Math.sin(a) * d, rx: rr(0, 3), ry: rr(0, 3), rz: rr(0, 3), sx: s * 1.1, sy: s * sy, sz: s, c: pick(i % 4 === 0 ? CONC_WARM : CONC) });
    }
    for (let i = 0; i < 3; i++) { // rebar spikes
      const a = rng() * 6.283; const d = rng() * r * 0.5;
      metal.push({ t: 'box', x: x + Math.cos(a) * d, y: 0.7, z: z + Math.sin(a) * d, rx: rr(-0.5, 0.5), rz: rr(-0.5, 0.5), sx: 0.04, sy: rr(0.9, 1.6), sz: 0.04, c: pick(RUST) });
    }
    for (let i = 0; i < Math.round(count / 2); i++) { // bricks
      const a = rng() * 6.283; const d = r * (0.6 + rng() * 0.6);
      conc.push({ t: 'box', x: x + Math.cos(a) * d, y: 0.06, z: z + Math.sin(a) * d, ry: rng() * 3, sx: 0.22, sy: 0.12, sz: 0.11, c: pick([0x8a4a3a, 0x7a4033, 0x9a6a50]) });
    }
    flat(scorch, x, 0.012, z, r * 1.2, r * 1.1, 0, 0x050505, 0.35);
    return true;
  }
  function lamp(x, z, rot, name, floodlit) {
    if (!ok(x, z, 0.8, name || 'lamp')) return false;
    const h = 5.4; const M = T(metal, x, z, rot); const G = T(glow, x, z, rot);
    const lean = rr(-0.05, 0.05);
    M({ t: 'box', x: 0, y: h / 2, z: 0, rz: lean, sx: 0.14, sy: h, sz: 0.14, c: 0x555b62 });
    M({ t: 'box', x: 0, y: 0.18, z: 0, sx: 0.5, sy: 0.36, sz: 0.5, c: 0x3a3e44 });
    M({ t: 'box', x: 0.6, y: h + 0.02, z: 0, sx: 1.4, sy: 0.1, sz: 0.1, c: 0x50555c });
    M({ t: 'box', x: 1.2, y: h - 0.05, z: 0, sx: 0.6, sy: 0.14, sz: 0.34, c: 0x2c2f33 });
    G({ t: 'box', x: 1.2, y: h - 0.16, z: 0, sx: 0.46, sy: 0.07, sz: 0.24, c: floodlit ? 0xe4f0ff : 0xffd79a, boost: 2.6 });
    const [bx, bz] = W(x, z, rot, 1.2, 0);
    beam(beams, [bx, h - 0.15, bz], [bx, 0.05, bz], 0.2, 2.9, floodlit ? 0xcfe2ff : 0xffcf8a, 0.2, 0.0);
    flat(pools, bx, 0.02, bz, 5.6, 5.6, 0, floodlit ? 0xbcd4ff : 0xffc27a, 0.34);
    return true;
  }
  function fence(x, z, rot, len, name, wallMode) {
    if (!wallMode && !ok(x, z, len / 2, name || 'fence')) return false;
    const M = T(metal, x, z, rot); const n = Math.max(1, Math.round(len / 2.5));
    for (let i = 0; i <= n; i++) {
      const lx = -len / 2 + (i / n) * len; M({ t: 'box', x: lx, y: 1.0, z: 0, rz: rr(-0.1, 0.1), sx: 0.08, sy: 2.0, sz: 0.08, c: 0x4d5258 });
    }
    M({ t: 'box', x: 0, y: 1.95, z: 0, sx: len, sy: 0.05, sz: 0.05, c: 0x6a6f75 });
    M({ t: 'box', x: 0, y: 0.45, z: 0, sx: len, sy: 0.05, sz: 0.05, c: 0x6a6f75 });
    for (let i = 0; i < n; i++) { // mesh as sparse diagonals; some panels sagging/missing
      if (rng() < 0.25) continue; const cx = -len / 2 + ((i + 0.5) / n) * len; const pw = len / n;
      M({ t: 'box', x: cx, y: 1.2, z: 0, rz: 0.62, sx: 0.025, sy: pw * 1.15, sz: 0.025, c: 0x7b8087 });
      M({ t: 'box', x: cx, y: 1.2, z: 0, rz: -0.62, sx: 0.025, sy: pw * 1.15, sz: 0.025, c: 0x7b8087 });
    }
    return true;
  }
  // ruined facade along local x (centre 0), facing +z. y0 = height where windows begin; baseH solid base height.
  function facade(Ac, Ag, Am, L, o) {
    const y0 = o.y0 || 0; const stor = o.storeys || 2; const th = o.thick || 0.6; const col = o.col || pick(CONC_WARM.concat(CONC));
    const cols = Math.max(2, Math.round(L / (o.pitch || 2.8))); const cw = L / cols; const pw = cw * 0.4; const ww = cw - pw; const x0 = -L / 2;
    const hs = []; let h = clamp(1 + Math.floor(rng() * stor), 1, stor);
    for (let k = 0; k < cols; k++) { h = clamp(h + pick([-1, 0, 0, 0, 1]), o.minS === undefined ? 0 : o.minS, stor); hs.push(h); }
    if (o.baseH) for (let k = 0; k < cols; k++) Ac({ t: 'box', x: x0 + (k + 0.5) * cw, y: (o.baseH - rr(0, 0.35)) / 2, z: 0, sx: cw + 0.02, sy: o.baseH - rr(0, 0.35), sz: th, c: col });
    for (let i = 0; i < stor; i++) {
      const yb = y0 + i * SH;
      let k = 0;
      while (k < cols) {
        if (hs[k] <= i) { k++; continue; }
        let b = k; while (b + 1 < cols && hs[b + 1] > i) b++;
        const left = x0 + k * cw - pw / 2; const right = x0 + (b + 1) * cw + pw / 2; const cx = (left + right) / 2; const w = right - left;
        Ac({ t: 'box', x: cx, y: yb + 0.475, z: 0, sx: w, sy: 0.95, sz: th, c: col });
        Ac({ t: 'box', x: cx, y: yb + SH - 0.375, z: 0, sx: w, sy: 0.75, sz: th, c: col });
        for (let p = k; p <= b + 1; p++) Ac({ t: 'box', x: x0 + p * cw, y: yb + 1.7, z: 0, sx: pw, sy: 1.5, sz: th, c: col });
        if (i === hs[k] - 1 || rng() < 0.4) { // charred edge / rebar on ragged ends
          Am({ t: 'box', x: left + 0.1, y: yb + SH + 0.5, z: 0, rz: rr(-0.4, 0.4), sx: 0.04, sy: rr(0.8, 1.6), sz: 0.04, c: pick(RUST) });
          Am({ t: 'box', x: right - 0.1, y: yb + SH + 0.45, z: 0, rz: rr(-0.4, 0.4), sx: 0.04, sy: rr(0.6, 1.3), sz: 0.04, c: pick(RUST) });
        }
        for (let w2 = k; w2 <= b; w2++) {
          if (rng() < (o.glowP === undefined ? 0.12 : o.glowP)) {
            const wx = x0 + (w2 + 0.5) * cw;
            Ag({ t: 'box', x: wx, y: yb + 1.7, z: -th * 0.5 + 0.02, sx: ww * 0.9, sy: 1.4, sz: 0.04, c: pick([0xff7a22, 0xff5a12, 0xffa040]), boost: 1.5 });
            Ac({ t: 'box', x: wx, y: yb + SH + 0.3, z: th * 0.5 + 0.01, sx: ww * 0.8, sy: 0.9, sz: 0.02, c: 0x1c1a18 });
          }
        }
        k = b + 1;
      }
      if (i > 0 && rng() < 0.45) { // sagging floor slab visible behind the facade
        const lx = x0 + rng() * L * 0.7 + L * 0.15; Ac({ t: 'box', x: lx, y: yb - 0.05, z: -th - 0.7, rx: rr(-0.1, 0.15), sx: Math.min(L * 0.4, 4), sy: 0.18, sz: 1.8, c: 0x6d6963 });
      }
    }
  }

  // ---------- burned wrecks ----------
  function truck(x, z, rot, name) {
    if (!ok(x, z, 3.6, name || 'truck')) return false;
    const M = T(metal, x, z, rot); const G = T(glow, x, z, rot); const Cc = T(cloth, x, z, rot);
    const dk = pick(CHAR); const rs = pick(RUST);
    M({ t: 'box', x: 0, y: 0.72, z: 0.2, sx: 2.2, sy: 0.4, sz: 6.4, c: 0x2a2623 });
    for (const wz of [-2.4, 1.7, 3.0]) for (const sx of [-1, 1]) {
      if (wz === 3.0 && sx === 1) { M({ t: 'cyl', x: 1.12, y: 0.3, z: wz, rz: Math.PI / 2, sx: 0.5, sy: 0.3, sz: 0.5, c: 0x6b4a32 }); continue; }
      Cc({ t: 'cyl', x: sx * 1.12, y: 0.52, z: wz, rz: Math.PI / 2, sx: 1.04, sy: 0.42, sz: 1.04, c: 0x1a191b });
      M({ t: 'cyl', x: sx * 1.12, y: 0.52, z: wz, rz: Math.PI / 2, sx: 0.5, sy: 0.46, sz: 0.5, c: 0x8a5a38 });
    }
    M({ t: 'box', x: 0, y: 1.75, z: -2.35, sx: 2.3, sy: 1.5, sz: 2.0, c: dk });
    M({ t: 'box', x: 0, y: 2.52, z: -2.35, sx: 2.3, sy: 0.1, sz: 2.0, c: 0x1f1c1a });
    G({ t: 'box', x: 0, y: 1.98, z: -3.37, sx: 1.9, sy: 0.75, sz: 0.1, c: 0xa03208, boost: 1.4 });
    G({ t: 'box', x: -1.17, y: 1.98, z: -2.3, sx: 0.08, sy: 0.7, sz: 1.2, c: 0xa03208, boost: 1.3 });
    M({ t: 'box', x: 0, y: 1.35, z: -3.9, rx: -0.06, sx: 2.2, sy: 0.6, sz: 1.6, c: rs });
    M({ t: 'box', x: 0.3, y: 2.1, z: -4.55, rx: 0.95, sx: 2.1, sy: 0.08, sz: 1.4, c: 0x7b4a2c });
    M({ t: 'box', x: 1.5, y: 1.55, z: -2.0, ry: 0.9, sx: 0.08, sy: 1.1, sz: 1.2, c: rs });
    M({ t: 'box', x: 0, y: 0.8, z: -4.85, sx: 2.4, sy: 0.3, sz: 0.3, c: 0x1f1d1c });
    M({ t: 'box', x: 0, y: 1.0, z: 1.9, sx: 2.3, sy: 0.12, sz: 3.9, c: 0x2f2a27 });
    M({ t: 'box', x: -1.2, y: 1.55, z: 1.9, sx: 0.1, sy: 0.9, sz: 3.9, c: 0x4a3a30 });
    M({ t: 'box', x: 1.5, y: 1.15, z: 1.9, rz: -0.9, sx: 0.1, sy: 0.9, sz: 3.9, c: rs });
    M({ t: 'box', x: 0, y: 1.55, z: -0.1, sx: 2.3, sy: 0.9, sz: 0.1, c: 0x4a3a30 });
    [0.6, 1.9, 3.2].forEach((hz, i) => {
      M({ t: 'box', x: -1.12, y: 2.2, z: hz, sx: 0.07, sy: 1.4, sz: 0.07, c: 0x1e1b1a });
      if (i !== 1) { M({ t: 'box', x: 1.12, y: 2.2, z: hz, sx: 0.07, sy: 1.4, sz: 0.07, c: 0x1e1b1a }); M({ t: 'box', x: 0, y: 2.9, z: hz, sx: 2.3, sy: 0.07, sz: 0.07, c: 0x1e1b1a }); }
    });
    M({ t: 'dodeca', x: -0.3, y: 1.3, z: 1.2, sx: 1.0, sy: 0.6, sz: 1.0, c: 0x1a1716 });
    M({ t: 'dodeca', x: 0.4, y: 1.25, z: 2.8, sx: 0.9, sy: 0.5, sz: 1.1, c: 0x231f1d });
    G({ t: 'box', x: 0.1, y: 1.5, z: 1.9, sx: 1.4, sy: 0.06, sz: 1.6, c: 0xff5a12, boost: 2.1 });
    G({ t: 'box', x: -0.5, y: 1.52, z: 2.9, sx: 0.5, sy: 0.05, sz: 0.5, c: 0xffa040, boost: 2.3 });
    const cab = W(x, z, rot, 0, -2.4); const bed = W(x, z, rot, 0.1, 1.9);
    fires.push({ x: cab[0], y: 2.3, z: cab[1], s: 2.6, n: 9, h: 2.4 }); fires.push({ x: bed[0], y: 1.6, z: bed[1], s: 2.4, n: 9, h: 2.6 });
    smokes.push({ x: bed[0], y: 3.2, z: bed[1], s: 2.2, n: 9, h: 9 }); smokes.push({ x: cab[0], y: 2.9, z: cab[1], s: 1.6, n: 6, h: 7 });
    flat(scorch, x, 0.012, z, 2.6, 4.6, rot, 0x050505, 0.62);
    flat(fpools, bed[0], 0.02, bed[1], 6.5, 6.5, 0, 0xff7a22, 0.5);
    flat(fpools, cab[0], 0.02, cab[1], 4.5, 4.5, 0, 0xff6a1a, 0.4);
    return true;
  }
  function sedan(x, z, rot, burning, name) {
    if (!ok(x, z, 2.5, name || 'sedan')) return false;
    const M = T(metal, x, z, rot); const G = T(glow, x, z, rot); const Cc = T(cloth, x, z, rot);
    const col = pick([0x4a2a26, 0x2f3a42, 0x3a3a2a, 0x5a4a30]);
    M({ t: 'box', x: 0, y: 0.68, z: 0, sx: 1.8, sy: 0.5, sz: 4.2, c: col });
    M({ t: 'box', x: 0, y: 1.2, z: 0.3, sx: 1.55, sy: 0.55, sz: 2.0, c: col });
    M({ t: 'box', x: 0, y: 1.22, z: 0.3, sx: 1.6, sy: 0.34, sz: 1.7, c: 0x0b0b0c });
    M({ t: 'box', x: 0.2, y: 1.3, z: -2.35, rx: 0.8, sx: 1.7, sy: 0.07, sz: 1.2, c: 0x6b3a24 });
    for (const wz of [-1.35, 1.35]) for (const sx of [-1, 1]) { if (wz > 0 && sx > 0) continue; Cc({ t: 'cyl', x: sx * 0.92, y: 0.34, z: wz, rz: Math.PI / 2, sx: 0.68, sy: 0.26, sz: 0.68, c: 0x1a191b }); }
    if (burning) {
      G({ t: 'box', x: 0, y: 1.0, z: -1.0, sx: 1.2, sy: 0.08, sz: 1.0, c: 0xff5a12, boost: 2.0 });
      const p = W(x, z, rot, 0, -1.2); fires.push({ x: p[0], y: 1.3, z: p[1], s: 2.0, n: 7, h: 2.0 }); smokes.push({ x: p[0], y: 2.2, z: p[1], s: 1.6, n: 6, h: 8 });
      flat(fpools, p[0], 0.02, p[1], 5, 5, 0, 0xff7a22, 0.42);
    }
    flat(scorch, x, 0.012, z, 1.6, 2.7, rot, 0x050505, 0.55);
    return true;
  }
  function stump(x, z, name) { // bell tower stump (W3 landmark)
    if (!ok(x, z, 4.2, name || 'tower')) return false;
    const sides = [[0, 2.3, 0], [0, -2.3, Math.PI], [2.3, 0, Math.PI / 2], [-2.3, 0, -Math.PI / 2]];
    sides.forEach(([lx, lz, r], i) => { const [wx, wz] = W(x, z, 0, lx, lz); const o = { storeys: 2, thick: 0.6, pitch: 2.3, glowP: i === 0 ? 0.3 : 0.05, minS: 1, col: 0x9a8f7c }; facade(T(conc, wx, wz, r), T(glow, wx, wz, r), T(metal, wx, wz, r), 5.0, o); });
    conc.push({ t: 'box', x, y: 4.6, z, sx: 4.6, sy: 0.3, sz: 4.6, c: 0x6d6963 }); // dark floor slab above (hides interior)
    metal.push({ t: 'cone', x: x + 3.4, y: 0.45, z: z + 3.0, rz: 1.4, ry: 0.6, sx: 1.2, sy: 1.0, sz: 1.2, c: 0xc2993e }); // fallen bell
    metal.push({ t: 'cyl', x: x + 3.0, y: 0.5, z: z + 2.7, rz: 1.4, ry: 0.6, sx: 0.2, sy: 0.4, sz: 0.2, c: 0x6b4a32 });
    rubble(x + 2.5, z - 3.4, 1.8, 7, 'tower-rubble'); rubble(x - 3.4, z + 2.6, 1.6, 6, 'tower-rubble');
    fires.push({ x, y: 3.9, z, s: 2.0, n: 6, h: 2.5 }); smokes.push({ x, y: 4.8, z, s: 2.2, n: 7, h: 10 });
    return true;
  }
  function freeWall(x, z, rot, L, storeys, name) {
    if (!ok(x, z, L / 2 + 0.3, name || 'wall')) return false;
    facade(T(conc, x, z, rot), T(glow, x, z, rot), T(metal, x, z, rot), L, { storeys, thick: 0.55, minS: 1 });
    flat(scorch, x, 0.012, z, L / 2 + 0.4, 1.8, rot, 0x050505, 0.3);
    return true;
  }
  function floodTower(x, z, tx, tz, name, hgt) { // tall floodlight tower aimed at (tx,tz)
    if (!ok(x, z, 1.2, name || 'tower-light')) return false;
    const h = hgt || 8.2; const M = T(metal, x, z, 0);
    M({ t: 'box', x: -0.3, y: h / 2, z: -0.3, sx: 0.14, sy: h, sz: 0.14, c: 0x5b6168 }); M({ t: 'box', x: 0.3, y: h / 2, z: -0.3, sx: 0.14, sy: h, sz: 0.14, c: 0x5b6168 });
    M({ t: 'box', x: -0.3, y: h / 2, z: 0.3, sx: 0.14, sy: h, sz: 0.14, c: 0x5b6168 }); M({ t: 'box', x: 0.3, y: h / 2, z: 0.3, sx: 0.14, sy: h, sz: 0.14, c: 0x5b6168 });
    for (let y = 1; y < h; y += 1.6) { M({ t: 'box', x: 0, y, z: 0.3, rz: 0.6, sx: 0.05, sy: 1.0, sz: 0.05, c: 0x4a4f55 }); M({ t: 'box', x: 0, y, z: -0.3, rz: -0.6, sx: 0.05, sy: 1.0, sz: 0.05, c: 0x4a4f55 }); }
    M({ t: 'box', x: 0, y: 0.25, z: 0, sx: 1.4, sy: 0.5, sz: 1.4, c: 0x3a3e44 });
    const yaw = Math.atan2(tx - x, tz - z); const lh = h + 0.7;
    const dir = [Math.sin(yaw), 0, Math.cos(yaw)];
    for (let i = -1; i <= 1; i += 2) {
      const cx = x + Math.cos(yaw) * 0.0 + (dir[2] * i * 0.55); const cz = z + (-dir[0] * i * 0.55);
      metal.push({ t: 'box', x: cx + dir[0] * 0.2, y: lh, z: cz + dir[2] * 0.2, ry: yaw, rx: 0.35, sx: 0.9, sy: 0.7, sz: 0.25, c: 0x24272b });
      glow.push({ t: 'box', x: cx + dir[0] * 0.36, y: lh - 0.04, z: cz + dir[2] * 0.36, ry: yaw, rx: 0.35, sx: 0.78, sy: 0.58, sz: 0.04, c: 0xeaf4ff, boost: 3.0 });
      beam(beams, [cx + dir[0] * 0.5, lh - 0.2, cz + dir[2] * 0.5], [tx + (i * dir[2]) * 2.2, 0.05, tz - (i * dir[0]) * 2.2], 0.3, 4.4, 0xcfe2ff, 0.2, 0.0, 12);
    }
    flat(pools, tx, 0.02, tz, 9, 8, 0, 0xbcd4ff, 0.34);
    flat(scorch, x, 0.012, z, 1.5, 1.5, 0, 0x050505, 0.4);
    return true;
  }
  function pillar(x, z, hgt, lean, name) {
    if (!ok(x, z, 1.2, name || 'pillar')) return false;
    const col = pick(CONC);
    conc.push({ t: 'box', x, y: hgt / 2, z, rz: lean, sx: 1.6, sy: hgt, sz: 1.6, c: col });
    conc.push({ t: 'box', x: x + rr(-0.3, 0.3), y: hgt + 0.3, z, rz: lean * 2, ry: rr(0, 1), sx: 1.3, sy: 0.9, sz: 1.2, c: 0x7f7a73 });
    conc.push({ t: 'box', x, y: 0.35, z, sx: 2.2, sy: 0.7, sz: 2.2, c: 0x8a857d });
    for (let i = 0; i < 4; i++) metal.push({ t: 'box', x: x + rr(-0.6, 0.6), y: hgt + 1.0, z: z + rr(-0.6, 0.6), rx: rr(-0.5, 0.5), rz: rr(-0.5, 0.5), sx: 0.05, sy: rr(1.0, 2.2), sz: 0.05, c: pick(RUST) });
    return true;
  }

  // ====================================================== CLUSTERS ======================================================
  const try8 = (f) => { for (const [dx, dz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [3, 3], [-3, -3], [3, -3], [-3, 3], [5, 0], [-5, 0], [0, 5], [0, -5]]) if (f(dx, dz)) return true; return false; };
  // --- 1. SPAWN CHECKPOINT (player -4,65; Rookie 2,67.5; route heads to (0,63) then (-17,46)) ---
  nest(-11.5, 63.5, -1.2, 'spawn-nest-L');           // left nest, opens toward the route
  nest(9.0, 62.0, 1.25, 'spawn-nest-R');             // right nest
  nest(-1, 52, 0.4, 'spawn-nest-front');
  lamp(-9.5, 59.5, Math.PI, 'spawn-lamp-L', false);
  lamp(6.5, 58.5, 0, 'spawn-lamp-R', false);
  radioPost(-8.4, 67.6, 0.6);
  crateStack(-9.5, 69.5, 0.2, 'spawn-crates');
  crateStack(10.5, 68.8, -0.3, 'spawn-crates2');
  jerseyRow(-13.5, 69.8, Math.PI / 2, 3, 'spawn-jersey-L');
  jerseyRow(14.5, 69.8, Math.PI / 2, 3, 'spawn-jersey-R');
  jersey(7.2, 55.0, 0.4, 'spawn-jersey');
  tires(12.5, 64.5, 3, 'spawn-tires'); tires(-14.5, 59, 2, 'spawn-tires2');
  barrels(-15, 66, 0.4, false, 'spawn-barrels');
  barrels(14, 58, 0.2, true, 'spawn-fire-barrel');
  freeWall(-21, 57.5, 0.2, 9, 2, 'spawn-wall');
  taken.push([-4, 63, 16]);

  // --- 2. MIDFIELD BURNING WRECK (around 8,10) ---
  const mid = [8, 10];
  if (!truck(mid[0], mid[1], 0.95, 'wreck-truck')) { /* fall back: try nearby spots */
    for (const [dx, dz] of [[2, 0], [0, 3], [3, 3], [-2, 3], [4, -2], [5, 4]]) if (truck(mid[0] + dx, mid[1] + dz, 0.95, 'wreck-truck-alt')) { mid[0] += dx; mid[1] += dz; break; }
  }
  sedan(mid[0] + 7.5, mid[1] + 6.5, 2.4, true, 'wreck-sedan');
  jerseyRow(mid[0] - 4.5, mid[1] - 7, 0.95 + 1.4, 3, 'wreck-jersey');
  barrels(mid[0] + 7.5, mid[1] - 1.5, 0.3, true, 'wreck-barrels');
  try8((dx, dz) => tires(mid[0] - 5.5 + dx, mid[1] + 5.5 + dz, 3, 'wreck-tires'));
  nest(mid[0] + 2.5, mid[1] - 8.5, Math.PI + 0.4, 'wreck-nest');
  try8((dx, dz) => rubble(mid[0] + 4 + dx, mid[1] + 8.5 + dz, 2.2, 8, 'wreck-rubble')); rubble(mid[0] - 8.5, mid[1] - 2.5, 1.8, 7, 'wreck-rubble2'); rubble(mid[0] + 10.5, mid[1] + 1, 1.6, 6, 'wreck-rubble3');
  lamp(mid[0] + 12, mid[1] + 9, -1.9, 'wreck-lamp', false);
  taken.push([mid[0], mid[1], 13]);

  // --- 3. FLOODLIT BREACH AT THE CONVOY (0,-65) ---
  {
    pillar(-13.5, -69.8, 8.6, 0.03, 'breach-pillar-L'); pillar(13.5, -69.8, 7.0, -0.04, 'breach-pillar-R');
    conc.push({ t: 'box', x: -9.8, y: 8.6, z: -69.6, rz: 0.12, sx: 6.2, sy: 0.9, sz: 1.3, c: 0x8a857d }); // broken lintel stub (left)
    conc.push({ t: 'box', x: 10.2, y: 6.9, z: -69.6, rz: -0.45, sx: 4.4, sy: 0.9, sz: 1.3, c: 0x7f7a73 }); // hanging lintel chunk (right)
    floodTower(-16.5, -64.5, -5.5, -63.5, 'breach-tower-L', 8.8);
    floodTower(16.5, -64.5, 5.5, -63.5, 'breach-tower-R', 8.8);
    jerseyRow(-20, -68.5, Math.PI / 2, 3, 'breach-jersey-L'); jerseyRow(20, -68.5, Math.PI / 2, 3, 'breach-jersey-R');
    nest(-19, -61, 0.3 + Math.PI, 'breach-nest-L'); nest(19.5, -60.5, -0.3 + Math.PI, 'breach-nest-R');
    rubble(-13.5, -66.5, 2.2, 9, 'breach-rubble-L'); rubble(13.5, -66.5, 2.2, 9, 'breach-rubble-R'); rubble(-5, -71, 1.8, 6, 'breach-rubble-C'); rubble(5.5, -71.2, 1.8, 6, 'breach-rubble-C2');
    crateStack(-14.5, -61.5, 0.6, 'breach-crates'); tires(15, -60, 3, 'breach-tires');
    barrels(-23, -64, 0.5, true, 'breach-barrels');
    // light spill behind the breach (visible above the 5 m perimeter wall) + ground bloom
    vert(beams, 0, 7.5, -73.4, 12, 9, 0, 0xbfe0ff, 0.5);
    flat(pools, 0, 0.02, -69, 14, 5, 0, 0xcfe6ff, 0.3);
    taken.push([0, -66, 24]);
  }

  // --- 4. W1 kiosk area (-17,46): west flank ---
  nest(-26.5, 51.5, -1.0, 'w1-nest'); jerseyRow(-25, 46, 0.2, 2, 'w1-jersey'); barrels(-27, 35, 0.4, true, 'w1-barrels');
  crateStack(-23.5, 48.2, 0.5, 'w1-crates'); rubble(-22, 56, 2.2, 8, 'w1-rubble'); lamp(-24.5, 43, 0, 'w1-lamp', false);
  freeWall(-28.5, 60.5, -0.3, 8, 2, 'w1-wall');
  // --- 5. W2 tram crossing (15,27) ---
  jerseyRow(25.5, 33, 0.1, 3, 'w2-jersey'); barrels(27, 28.5, 0.2, false, 'w2-barrels'); rubble(24.5, 55, 2.3, 8, 'w2-rubble'); sedan(25.5, 61.5, 0.3, false, 'w2-sedan');
  nest(10.5, 40, Math.PI - 0.3, 'w2-nest'); lamp(5, 41, 2, 'w2-lamp', false); tires(22, 30.5, 2, 'w2-tires'); crateStack(-3.5, 30, 0.5, 'w2-crates');
  // --- 6. W3 bell tower stump (-16,5) ---
  if (!stump(-25, 6, 'w3-tower')) stump(-26, 9, 'w3-tower-alt');
  jerseyRow(-20, 13, 1.2, 3, 'w3-jersey'); nest(-8, 20, Math.PI, 'w3-nest'); sedan(-5.5, -10.5, 1.5, false, 'w3-sedan');
  barrels(-27, -17, 0.5, false, 'w3-barrels'); crateStack(-1, 5.5, 0.3, 'w3-crates'); lamp(-12, 15, 1.2, 'w3-lamp', false);
  // --- 7. W4 repair bay (17,-17) ---
  lamp(24.5, -22, -1.6, 'w4-lamp-A', true); lamp(8, -17.5, 1.6, 'w4-lamp-B', true);
  nest(26, -14, -1.57 + 0.2, 'w4-nest'); jerseyRow(26, -22, Math.PI / 2, 3, 'w4-jersey'); barrels(27, -17, 0.3, false, 'w4-barrels');
  tires(22, -27, 3, 'w4-tires'); crateStack(23.5, -24.5, 0.2, 'w4-crates'); freeWall(19, -26.5, 0, 9, 2, 'w4-wall'); rubble(8, -3, 2.0, 7, 'w4-rubble');
  // --- 8. W5 signal gate (-12,-39) ---
  lamp(-18, -33.5, -0.8, 'w5-lamp', true); nest(-19, -28, Math.PI - 0.2, 'w5-nest'); jerseyRow(8.5, -41, Math.PI / 2 + 0.2, 3, 'w5-jersey');
  barrels(11.5, -33, 0.4, true, 'w5-fire'); rubble(-17.5, -55, 2.2, 8, 'w5-rubble'); sedan(14, -50, 2.0, false, 'w5-sedan'); freeWall(-29, -56, 0.2, 8, 2, 'w5-wall');
  tires(-6, -22, 2, 'w5-tires');

  // --- random fill (mini clusters) so no region is flat ---
  const kinds = ['rubble', 'barrels', 'tires', 'crates', 'jersey', 'nest', 'sedan', 'fire', 'wall'];
  for (let tries = 0, made = 0; tries < 160 && made < 10; tries++) {
    const x = rr(-32, 32); const z = rr(-68, 68); const k = pick(kinds); const rot = rr(0, 6.283);
    if (!free(x, z, 3)) continue;
    let r = false;
    if (k === 'rubble') r = rubble(x, z, rr(1.4, 2.4), 7, 'fill-rubble');
    else if (k === 'barrels') r = barrels(x, z, rot, false, 'fill-barrels');
    else if (k === 'tires') r = tires(x, z, 3, 'fill-tires');
    else if (k === 'crates') r = crateStack(x, z, rot, 'fill-crates');
    else if (k === 'jersey') { r = jersey(x, z, rot, 'fill-jersey', rng() < 0.4); if (r) jersey(x + Math.cos(rot) * 0.2 + 2.3 * Math.sin(rot), z + 2.3 * Math.cos(rot), rot + 0.1, 'fill-jersey', true); }
    else if (k === 'nest') r = nest(x, z, rot, 'fill-nest');
    else if (k === 'sedan') r = sedan(x, z, rot, rng() < 0.4, 'fill-sedan');
    else if (k === 'fire') r = barrels(x, z, rot, true, 'fill-fire');
    else if (k === 'wall') r = freeWall(x, z, rot, rr(5, 8), 2, 'fill-wall');
    if (r) { taken.push([x, z, 3]); made++; }
  }
  // small debris scatter
  for (let i = 0, n = 0; i < 160 && n < 40; i++) {
    const x = rr(-33, 33); const z = rr(-70, 70);
    if (routeDist(x, z) < 3.4 || Math.hypot(x - PLAYER[0], z - PLAYER[1]) < 3.5) continue;
    let bad = false; for (const d of doors) if (Math.hypot(x - d[0], z - d[1]) < 5) bad = true; if (bad) continue;
    n++; const s = rr(0.12, 0.4);
    if (rng() < 0.6) conc.push({ t: 'octa', x, y: s * 0.25, z, rx: rr(0, 3), ry: rr(0, 3), sx: s * 1.2, sy: s * 0.6, sz: s, c: pick(CONC) });
    else metal.push({ t: 'box', x, y: 0.03, z, ry: rng() * 3, rz: rr(-0.15, 0.15), sx: rr(0.6, 1.5), sy: 0.04, sz: rr(0.4, 1.0), c: pick(RUST) });
  }

  // --- perimeter: tall ruined buildings behind the 5 m wall (x=±37.9, z=±74.9) + fences/rubble hugging the inside ---
  {
    const base = 5.3;
    const sideDefs = [['W', -1, 0], ['E', 1, 0], ['N', 0, 1], ['S', 0, -1]];
    for (const [key, sx, sz] of sideDefs) {
      const list = concSide[key]; const A0 = T(list, 0, 0, 0);
      void A0;
      const alongMin = sx !== 0 ? -73 : -37; const alongMax = sx !== 0 ? 73 : 37;
      let a = alongMin;
      while (a < alongMax - 3) {
        const len = Math.min(rr(10, 15), alongMax - a); const mid2 = a + len / 2; a += len;
        if (key === 'S' && Math.abs(mid2) < len / 2 + 7.5) { // breach gap: skip segments overlapping |x|<7.5
          if (mid2 - len / 2 < 7.5 && mid2 + len / 2 > -7.5) continue;
        }
        let ox; let oz; let rot;
        if (key === 'W') { ox = -37.9; oz = mid2; rot = Math.PI / 2; } else if (key === 'E') { ox = 37.9; oz = mid2; rot = -Math.PI / 2; } else if (key === 'N') { ox = mid2; oz = 74.9; rot = Math.PI; } else { ox = mid2; oz = -74.9; rot = 0; }
        const storeys = key === 'S' ? 2 + Math.floor(rng() * 2) : 1 + Math.floor(rng() * 3);
        facade(T(list, ox, oz, rot), T(glow, ox, oz, rot), T(metal, ox, oz, rot), len, { y0: base, storeys, thick: 0.8, baseH: base + 0.3, pitch: 3.0, col: pick(CONC_WARM.concat(CONC)), glowP: 0.14, minS: 1 });
      }
    }
    // inner edge: fence runs, rubble and crates against the wall (kept off door zones and the spawn)
    const wallOk = (x, z) => { for (const d of doors) if (Math.abs(z - d[1]) < 7 && Math.sign(x) === Math.sign(d[0])) return false; return Math.hypot(x - PLAYER[0], z - PLAYER[1]) > 6 && routeDist(x, z) > 4; };
    for (const sgn of [-1, 1]) {
      for (let z = -66; z < 66; z += rr(11, 17)) {
        if (!wallOk(sgn * 34.2, z)) continue;
        if (rng() < 0.55) fence(sgn * 34.4, z, Math.PI / 2, rr(6, 9), 'wall-fence', true); else rubble(sgn * 33.2, z, 1.5, 6, 'wall-rubble');
      }
    }
    for (const sgn of [-1, 1]) for (let x = -26; x < 26; x += rr(10, 15)) {
      if (sgn > 0 && Math.abs(x) < 9 && false) continue; const zz = sgn * 70.4;
      if (sgn < 0 && Math.abs(x) < 12) continue; // keep the breach clear
      if (sgn > 0 && Math.hypot(x - PLAYER[0], zz - PLAYER[1]) < 9) continue;
      if (rng() < 0.6) fence(x, zz, 0, rr(6, 9), 'end-fence', true);
    }
  }

  // ====================================================== finalize meshes ======================================================
  const cTex = (() => { try { return makeTexture('concrete', 11); } catch (e) { return null; } })();
  const mTex = (() => { try { return makeTexture('metal', 12); } catch (e) { return null; } })();
  const concMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: cTex || null });
  const metalMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: mTex || null });
  const clothMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const softMat = (additive, order) => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
  let tris = 0; let draws = 0;
  const addMesh = (geo, mat, name, order) => {
    if (!geo) return null;
    const m = new THREE.Mesh(geo, mat); m.name = name; m.matrixAutoUpdate = false; m.updateMatrix(); if (order !== undefined) m.renderOrder = order;
    group.add(m); tris += geo.attributes.position.count / 3; draws++; return m;
  };
  if (conc.length) addMesh(bake(conc, { aoH: 1.2 }), concMat, 'dress_concrete');
  for (const k of Object.keys(concSide)) if (concSide[k].length) addMesh(bake(concSide[k], { aoH: 12, ao0: 0.55 }), concMat, 'dress_building_' + k);
  if (cloth.length) addMesh(bake(cloth, { aoH: 1.0 }), clothMat, 'dress_cloth');
  if (metal.length) addMesh(bake(metal, { aoH: 2.0 }), metalMat, 'dress_metal');
  if (glow.length) addMesh(bake(glow, { aoH: 1 }), glowMat, 'dress_glow');
  addMesh(softGeo(scorch), softMat(false), 'dress_scorch', 1);
  addMesh(softGeo(pools), softMat(true), 'dress_pools', 2);
  const fpMesh = addMesh(softGeo(fpools), softMat(true), 'dress_firepools', 2);
  addMesh(softGeo(beams), softMat(true), 'dress_beams', 3);

  // ---------- animated fire + smoke (Points; 2 draw calls) ----------
  const tex = gradTex();
  const patch = (mat) => {
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('uniform float size;', 'uniform float size;\nattribute float aSize;').replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;');
    };
    return mat;
  };
  function mkPoints(sources, additive, order, name) {
    let n = 0; for (const s of sources) n += s.n; if (!n) return null;
    const pos = new Float32Array(n * 3); const col = new Float32Array(n * 4); const siz = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6, 0), 400);
    const mat = patch(new THREE.PointsMaterial({ size: 1, map: tex || null, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: true }));
    const pts = new THREE.Points(g, mat); pts.name = name; pts.frustumCulled = false; pts.renderOrder = order;
    const parts = []; let idx = 0;
    for (const s of sources) for (let i = 0; i < s.n; i++) parts.push({ s, ph: rng(), ox: rr(-0.5, 0.5), oz: rr(-0.5, 0.5), sp: rr(0.8, 1.25), i: idx++ });
    group.add(pts); draws++; tris += 0;
    return { pts, parts, pos, col, siz, g };
  }
  const F = mkPoints(fires, true, 5, 'dress_fire'); const S = mkPoints(smokes, false, 6, 'dress_smoke');
  let clock = 0;
  group.userData.update = function (dt, t) {
    clock = typeof t === 'number' ? t : clock + (dt || 0);
    const T0 = clock;
    if (F) {
      for (const p of F.parts) {
        const s = p.s; const u = (T0 * 0.9 * p.sp + p.ph) % 1; const i = p.i; const fl = 0.75 + 0.25 * Math.sin(T0 * 17 + p.ph * 40);
        F.pos[i * 3] = s.x + p.ox * s.s * 0.4 * (1 - u * 0.7) + Math.sin(T0 * 3 + p.ph * 9) * 0.08; F.pos[i * 3 + 1] = s.y + u * s.h; F.pos[i * 3 + 2] = s.z + p.oz * s.s * 0.4 * (1 - u * 0.7);
        const k = (1 - u * u) * fl;
        F.col[i * 4] = 1.0 * k; F.col[i * 4 + 1] = (0.78 - u * 0.55) * k; F.col[i * 4 + 2] = (0.28 - u * 0.25) * k; F.col[i * 4 + 3] = 1;
        F.siz[i] = s.s * (0.55 + 0.7 * Math.sin(Math.PI * Math.min(1, u * 1.3)) ) * fl;
      }
      F.g.attributes.position.needsUpdate = true; F.g.attributes.color.needsUpdate = true; F.g.attributes.aSize.needsUpdate = true;
    }
    if (S) {
      for (const p of S.parts) {
        const s = p.s; const u = (T0 * 0.16 * p.sp + p.ph) % 1; const i = p.i;
        S.pos[i * 3] = s.x + p.ox + u * 3.0 + Math.sin(T0 * 0.7 + p.ph * 20) * 0.4 * u; S.pos[i * 3 + 1] = s.y + u * s.h; S.pos[i * 3 + 2] = s.z + p.oz + u * 0.8;
        const a = 0.5 * Math.min(1, u * 5) * (1 - u);
        S.col[i * 4] = 0.11; S.col[i * 4 + 1] = 0.105; S.col[i * 4 + 2] = 0.105; S.col[i * 4 + 3] = a;
        S.siz[i] = s.s * (0.7 + 2.6 * u);
      }
      S.g.attributes.position.needsUpdate = true; S.g.attributes.color.needsUpdate = true; S.g.attributes.aSize.needsUpdate = true;
    }
    if (fpMesh) fpMesh.material.opacity = 0.85 + 0.15 * Math.sin(T0 * 11) * Math.sin(T0 * 7.3 + 1.3);
  };
  group.userData.update(0, 0);
  group.userData.stats = { triangles: Math.round(tris), draws, fires: fires.length, smokes: smokes.length, placed: placed.length, skipped: skipped.slice() };
  return group;
}
