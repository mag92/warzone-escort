// level.js (gamerLOL) — arena construction, colliders, ray/collision helpers, route.
import * as THREE from 'three';
import { fallbackAssets } from './compat.js';

export const ARENA = { x: 35, z: 72 };
export const COVER_TOP = 1.6; // low blocks stop enemy aim-height rays/bolts up to this height

// ---------- math helpers (shared with weapons/enemies) ----------
export function rayAABB(ox, oy, oz, dx, dy, dz, minx, miny, minz, maxx, maxy, maxz, maxT) {
  let t0 = 0; let t1 = maxT;
  if (Math.abs(dx) < 1e-9) { if (ox < minx || ox > maxx) return Infinity; } else {
    let a = (minx - ox) / dx; let b = (maxx - ox) / dx; if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return Infinity;
  }
  if (Math.abs(dy) < 1e-9) { if (oy < miny || oy > maxy) return Infinity; } else {
    let a = (miny - oy) / dy; let b = (maxy - oy) / dy; if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return Infinity;
  }
  if (Math.abs(dz) < 1e-9) { if (oz < minz || oz > maxz) return Infinity; } else {
    let a = (minz - oz) / dz; let b = (maxz - oz) / dz; if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return Infinity;
  }
  return t0;
}

// Ray vs vertical cylinder (axis Y) from y0..y1, unit direction. Returns t or Infinity.
export function rayCylinderY(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1, maxT) {
  const fx = ox - cx; const fz = oz - cz;
  const a = dx * dx + dz * dz;
  let tEnter; let tExit;
  if (a < 1e-9) {
    if (fx * fx + fz * fz > r * r) return Infinity;
    tEnter = 0; tExit = maxT;
  } else {
    const b = 2 * (fx * dx + fz * dz);
    const c = fx * fx + fz * fz - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return Infinity;
    const s = Math.sqrt(disc);
    tEnter = (-b - s) / (2 * a); tExit = (-b + s) / (2 * a);
  }
  if (Math.abs(dy) < 1e-9) { if (oy < y0 || oy > y1) return Infinity; } else {
    let ya = (y0 - oy) / dy; let yb = (y1 - oy) / dy; if (ya > yb) { const t = ya; ya = yb; yb = t; }
    if (ya > tEnter) tEnter = ya; if (yb < tExit) tExit = yb;
  }
  if (tEnter > tExit || tExit < 0) return Infinity;
  const t = Math.max(0, tEnter);
  return t <= maxT ? t : Infinity;
}

export function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, maxT) {
  const lx = cx - ox; const ly = cy - oy; const lz = cz - oz;
  const tca = lx * dx + ly * dy + lz * dz;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  const r2 = r * r; if (d2 > r2) return Infinity;
  const thc = Math.sqrt(r2 - d2);
  let t = tca - thc; if (t < 0) t = tca + thc; if (t < 0) return Infinity;
  return t <= maxT ? t : Infinity;
}

// ---------- route ----------
export function buildRoute(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + points[i].distanceTo(points[i - 1]));
  const total = cum[cum.length - 1];
  const tmpDir = new THREE.Vector3();
  function seg(s) {
    s = Math.max(0, Math.min(total, s));
    let i = 1; while (i < points.length - 1 && cum[i] < s) i++;
    return i;
  }
  return {
    pts: points, cum, total,
    pointAt(s, out = new THREE.Vector3()) {
      const i = seg(s); const a = points[i - 1]; const b = points[i];
      const L = cum[i] - cum[i - 1]; const u = L > 1e-6 ? (Math.max(0, Math.min(total, s)) - cum[i - 1]) / L : 0;
      return out.copy(a).lerp(b, Math.max(0, Math.min(1, u)));
    },
    dirAt(s, out = new THREE.Vector3()) {
      const i = seg(s); return out.copy(points[i]).sub(points[i - 1]).setY(0).normalize();
    },
    project(p) {
      let best = 0; let bd = Infinity;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]; const b = points[i]; tmpDir.copy(b).sub(a); const L2 = tmpDir.lengthSq();
        let u = L2 > 0 ? ((p.x - a.x) * tmpDir.x + (p.z - a.z) * tmpDir.z) / L2 : 0; u = Math.max(0, Math.min(1, u));
        const qx = a.x + tmpDir.x * u; const qz = a.z + tmpDir.z * u; const d = (p.x - qx) ** 2 + (p.z - qz) ** 2;
        if (d < bd) { bd = d; best = cum[i - 1] + Math.sqrt(L2) * u; }
      }
      return { s: best, dist: Math.sqrt(bd) };
    }
  };
}

export const WAYPOINTS = [[0, 63], [-17, 46], [15, 27], [-16, 5], [17, -17], [-12, -39], [0, -65]];
export const DOORS = { A: [-30, 40], B: [30, 20], C: [-30, -4], D: [30, -31] };
export const BLOCKS = [[-10, 48], [9, 33], [-9, 9], [10, -12], [-6, -38]];
export const TRAMS = [[22, 45], [-23, 22], [23, -3], [-23, -46]];
export const AMMO_CELLS = [[12, 28], [14, -18]];
export const KITS = [[-13, 6], [-10, -40]];
export const LOADER_POS = [0, -50];
export const BEACON_POS = [0, -66.5];
export const ROOKIE_START = [2, 67.5];


// nudge an axis-aligned box (half extents hx,hz) centred at (x,z) perpendicular to the route until it clears it by minGap
function shiftOffRoute(route, x, z, hx, hz, minGap) {
  const near = (cx, cz) => {
    let best = Infinity; let bs = 0;
    for (let s = 0; s <= route.total; s += 0.25) {
      const p = route.pointAt(s); const qx = Math.max(cx - hx, Math.min(p.x, cx + hx)); const qz = Math.max(cz - hz, Math.min(p.z, cz + hz));
      const d = Math.hypot(p.x - qx, p.z - qz); if (d < best) { best = d; bs = s; }
    }
    return { gap: best, s: bs };
  };
  let r = near(x, z); if (r.gap >= minGap) return [x, z];
  const tan = route.dirAt(r.s); let nx = -tan.z; let nz = tan.x;
  const pt = route.pointAt(r.s); const side = (x - pt.x) * nx + (z - pt.z) * nz;
  if (side < 0 || (side === 0 && nx < 0)) { nx = -nx; nz = -nz; } // keep the side the block already leans to (ties: +x)
  for (let i = 0; i < 80 && r.gap < minGap; i++) { x += nx * 0.25; z += nz * 0.25; r = near(x, z); }
  return [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
}

function freeze(obj) {
  obj.updateMatrixWorld(true);
  obj.traverse((o) => { o.matrixAutoUpdate = false; });
}

// ---------- AAA push: PBR surface helpers (assets.getPBR may be absent / return null -> callers keep a procedural fallback) ----------
const NOISE_GLSL = `
float wzHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wzNoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wzHash(i), wzHash(i + vec2(1.0, 0.0)), f.x), mix(wzHash(i + vec2(0.0, 1.0)), wzHash(i + vec2(1.0, 1.0)), f.x), f.y); }
`;
const MACRO_GROUND = `
  float wzN1 = wzNoise(vWzPos.xz * 0.11); float wzN2 = wzNoise(vWzPos.xz * 0.37 + 17.0); float wzN3 = wzNoise(vWzPos.xz * 1.9 + 3.0);
  float wzMv = wzN1 * 0.55 + wzN2 * 0.30 + wzN3 * 0.15;
  diffuseColor.rgb *= mix(0.60, 1.30, wzMv);
`;
const ROUGH_GROUND = `
  roughnessFactor = clamp(roughnessFactor - smoothstep(0.64, 0.86, wzN1) * 0.30, 0.18, 1.0);
`;
const MACRO_WALL = `
  float wzG = smoothstep(2.0, 0.0, vWzPos.y);
  float wzMw = wzNoise(vWzPos.xz * 0.23 + vWzPos.y * 0.31) * 0.6 + wzNoise(vWzPos.xz * 1.3 + vWzPos.y * 1.1) * 0.4;
  diffuseColor.rgb *= mix(0.72, 1.22, wzMw) * mix(1.0, 0.45, wzG);
`;
function addMacro(mat, key, colorCode, roughCode) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWzPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWzPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWzPos;\n' + NOISE_GLSL)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + colorCode)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (roughCode || ''));
  };
  mat.customProgramCacheKey = () => 'wz-macro-' + key;
  mat.needsUpdate = true;
  return mat;
}
// getPBR(name, repU, repV) -> material (or {material}); returns an independent clone whose texture repeats are exactly (ru, rv), or null
function pbrMaterial(A, name, ru, rv, extra) {
  try {
    if (!A || typeof A.getPBR !== 'function') return null;
    let m = A.getPBR(name, ru, rv); if (m && !m.isMaterial && m.material) m = m.material;
    if (!m || !m.isMaterial) return null;
    m = m.clone();
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'bumpMap', 'displacementMap']) {
      const t = m[k]; if (!t || !t.isTexture) continue;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      if (Math.abs(t.repeat.x - ru) > 1e-4 || Math.abs(t.repeat.y - rv) > 1e-4) { const c = t.clone(); c.repeat.set(ru, rv); c.needsUpdate = true; m[k] = c; }
    }
    if (extra) Object.assign(m, extra);
    return m;
  } catch (e) { console.warn('[level] getPBR failed for ' + name, e); return null; }
}
// BoxGeometry with UVs in metres (u,v = metres along the face) so one material repeat (1/tile) gives a correct physical scale on every face
function metricBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x -x +y -y +z -z
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]); }
  uv.needsUpdate = true; return g;
}
function patchMask() {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.globalCompositeOperation = 'lighter';
    let s = 99; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 16; i++) {
      const x = 64 + (r() - 0.5) * 44; const y = 64 + (r() - 0.5) * 44; const rad = 16 + r() * 26;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  } catch (e) { return null; }
}

export function buildLevel(scene, rng, assets) {
  const A = assets || fallbackAssets();
  rng = rng || Math.random;
  const level = {};
  const root = new THREE.Group(); root.name = 'level'; scene.add(root);
  level.root = root;

  // ---- lighting / sky / fog ----
  const L = A.makeLights ? A.makeLights() : null;
  const hemi = (L && L.hemi) || new THREE.HemisphereLight(0x6d8fa8, 0x3b2c26, 0.95);
  const sun = (L && L.sun) || new THREE.DirectionalLight(0xffb478, 1.5);
  if (!L || !L.sun) sun.position.set(-42, 62, -55);
  root.add(hemi, sun); level.sun = sun; level.hemi = hemi;
  const fogc = (L && L.fog && L.fog.color) || 0x2d272c;
  scene.fog = new THREE.Fog(fogc, (L && L.fog && L.fog.near) || 45, (L && L.fog && L.fog.far) || 185);
  scene.background = new THREE.Color(fogc);
  const sky = A.makeSky(7); if (sky) { root.add(sky); level.sky = sky; }

  // ---- ground ----
  // AAA push: real PBR asphalt (3 m tiles) + world-space macro variation (hides tiling, damp patches), then overlay patches of damaged concrete / debris.
  const GW = ARENA.x * 2; const GD = ARENA.z * 2;
  let gmat = pbrMaterial(A, 'asphalt_02', GW / 3, GD / 3);
  if (!gmat) {
    const gtex = A.makeTexture('ground', 3);
    if (gtex) { gtex.wrapS = gtex.wrapT = THREE.RepeatWrapping; gtex.repeat.set(18, 36); gtex.minFilter = THREE.LinearMipmapNearestFilter; gtex.anisotropy = 1; gtex.needsUpdate = true; }
    gmat = new THREE.MeshStandardMaterial(gtex ? { map: gtex, color: 0xcdbfb2, roughness: 0.95, metalness: 0 } : { color: 0x4a4543, roughness: 0.95, metalness: 0 });
  }
  addMacro(gmat, 'ground', MACRO_GROUND, ROUGH_GROUND);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GW, GD), gmat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.userData.ground = true; root.add(ground); freeze(ground); level.ground = ground;

  // ---- boundary walls (visual + solid) ----
  const solids = [];
  let wallMat = pbrMaterial(A, 'cracked_concrete_wall', 1 / 3, 1 / 3);
  if (!wallMat) {
    const wtex = A.makeTexture('concrete', 5);
    if (wtex) { wtex.wrapS = wtex.wrapT = THREE.RepeatWrapping; wtex.repeat.set(1 / 6, 1 / 3); wtex.minFilter = THREE.LinearMipmapNearestFilter; wtex.anisotropy = 1; wtex.needsUpdate = true; }
    wallMat = new THREE.MeshStandardMaterial(wtex ? { map: wtex, color: 0xb0aaa4, roughness: 0.92 } : { color: 0x55524e, roughness: 0.92 });
  }
  addMacro(wallMat, 'wall', MACRO_WALL, '');
  const T = 2; const H = 5;
  const walls = [
    [0, -ARENA.z - T / 2, ARENA.x * 2 + T * 2, T], [0, ARENA.z + T / 2, ARENA.x * 2 + T * 2, T],
    [-ARENA.x - T / 2, 0, T, ARENA.z * 2], [ARENA.x + T / 2, 0, T, ARENA.z * 2]
  ];
  for (const [x, z, w, d] of walls) {
    const m = new THREE.Mesh(metricBox(w, H, d), wallMat);
    m.position.set(x, H / 2, z); m.receiveShadow = true; root.add(m); freeze(m);
    const b = new THREE.Box3(new THREE.Vector3(x - w / 2, 0, z - d / 2), new THREE.Vector3(x + w / 2, H, z + d / 2));
    b.tag = 'wall'; solids.push(b);
  }

  // ---- waypoints / route ----
  const waypoints = WAYPOINTS.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const routeStart = new THREE.Vector3(ROOKIE_START[0], 0, ROOKIE_START[1]);
  const route = buildRoute([routeStart, ...waypoints]);
  level.route = route; level.routeStart = routeStart;

  // route dashes + cyan sleepers at bends (instanced: 2 draw calls)
  {
    const dashes = []; const step = 3.2;
    for (let s = step; s < route.total; s += step) dashes.push(s);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0x1aa6ba, transparent: true, opacity: 0.5, depthWrite: false });
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.03, 1.2), dashMat, dashes.length);
    const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const p = new THREE.Vector3(); const sc = new THREE.Vector3(1, 1, 1); const up = new THREE.Vector3(0, 1, 0);
    dashes.forEach((s, i) => {
      route.pointAt(s, p); const d = route.dirAt(s);
      q.setFromAxisAngle(up, Math.atan2(d.x, d.z)); p.y = 0.03; m4.compose(p, q, sc); im.setMatrixAt(i, m4);
    });
    im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; root.add(im);
    const sleeperMat = new THREE.MeshBasicMaterial({ color: 0x1fb4cc, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
    const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.02, 0.14), sleeperMat, waypoints.length * 4);
    let k = 0;
    waypoints.forEach((w, i) => {
      const din = route.dirAt(route.cum[i + 1] - 0.5, new THREE.Vector3()); // direction of travel into this waypoint
      for (let j = -1.5; j <= 1.5; j += 1) {
        p.copy(w).addScaledVector(din, j * 0.8); p.y = 0.06;
        q.setFromAxisAngle(up, Math.atan2(din.x, din.z)); m4.compose(p, q, sc); sl.setMatrixAt(k++, m4);
      }
    });
    sl.instanceMatrix.needsUpdate = true; sl.frustumCulled = false; root.add(sl);
  }

  // ---- ground overlay patches (damaged concrete along the route corridor, debris elsewhere). Private PRNG: never touches gameplay rng. ----
  try {
    const mask = patchMask(); let ps = 0x9e3779b9; const pr = () => { ps = (Math.imul(ps, 1664525) + 1013904223) >>> 0; return ps / 4294967296; };
    const mkPatches = (name, count, along, pick) => {
      const pm = pbrMaterial(A, name, 2, 2, { transparent: true, alphaMap: mask || null, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      if (!pm) return;
      pm.opacity = 0.95; addMacro(pm, 'patch', 'diffuseColor.rgb *= mix(0.75, 1.1, wzNoise(vWzPos.xz * 0.2));', '');
      const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), pm, count); im.frustumCulled = false; im.receiveShadow = true; im.renderOrder = 1; im.userData.noCast = true;
      const mm = new THREE.Matrix4(); const qq = new THREE.Quaternion(); const e = new THREE.Euler(); const sc = new THREE.Vector3(); const pp = new THREE.Vector3(); const col = new THREE.Color();
      for (let i = 0; i < count; i++) {
        if (along) { const s0 = pr() * route.total; route.pointAt(s0, pp); const d = route.dirAt(s0); pp.x += -d.z * (pr() - 0.5) * 4.5; pp.z += d.x * (pr() - 0.5) * 4.5; }
        else { pp.set((pr() * 2 - 1) * (ARENA.x - 4), 0, (pr() * 2 - 1) * (ARENA.z - 6)); }
        pp.y = 0.012 + i * 0.0004;
        const size = 4.5 + pr() * 4.5; e.set(-Math.PI / 2, 0, pr() * Math.PI * 2, 'XYZ'); qq.setFromEuler(e); sc.set(size, size, 1);
        mm.compose(pp, qq, sc); im.setMatrixAt(i, mm); const k = pick ? 0.7 + pr() * 0.4 : 0.8 + pr() * 0.3; col.setRGB(k, k, k); im.setColorAt(i, col);
      }
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; root.add(im); freeze(im);
    };
    mkPatches('damaged_concrete_floor', 14, true, false);
    mkPatches('concrete_debris', 9, false, true);
  } catch (e) { console.warn('[level] ground patches skipped', e); }

  // ---- blocks and trams (+ matching colliders) ----
  // Spec coordinates put several blocks ON the route polyline (conflicts with the 3 m corridor rule), so each block is
  // nudged sideways, perpendicular to the route, just far enough to leave a 2.0 m clear gap. See docs/CHANGES.md.
  level.blockShifts = [];
  for (const [x0, z0] of BLOCKS) {
    const [x, z] = shiftOffRoute(route, x0, z0, 2, 1, 2.0);
    level.blockShifts.push({ from: [x0, z0], to: [x, z] });
    const o = A.makeProp('block'); o.position.set(x, 0, z); root.add(o); freeze(o);
    const b = new THREE.Box3(new THREE.Vector3(x - 2, 0, z - 1), new THREE.Vector3(x + 2, 1.2, z + 1)); b.tag = 'block'; b.cover = true; solids.push(b);
  }
  for (const [x, z] of TRAMS) {
    const o = A.makeProp('tram'); o.position.set(x, 0, z); root.add(o); freeze(o);
    const b = new THREE.Box3(new THREE.Vector3(x - 2, 0, z - 4.5), new THREE.Vector3(x + 2, 3, z + 4.5)); b.tag = 'tram'; solids.push(b);
  }

  // ---- doors ----
  const doors = {}; const doorFx = {};
  const amberMat = () => new THREE.MeshBasicMaterial({ color: 0xffa21a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  for (const k of Object.keys(DOORS)) {
    const [x, z] = DOORS[k]; doors[k] = new THREE.Vector3(x, 0, z);
    const o = A.makeProp('door'); o.position.set(x, 0, z); root.add(o); freeze(o);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8), amberMat()); glow.position.set(x, 3.2, z); glow.visible = false; root.add(glow);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 5), amberMat()); floor.rotation.x = -Math.PI / 2; floor.position.set(x - Math.sign(x) * 2.2, 0.05, z); floor.visible = false; root.add(floor);
    let lamp = null; o.traverse((c) => { if (c.name === 'lamp') lamp = c; });
    if (lamp) { o.updateMatrixWorld(true); lamp.matrixAutoUpdate = false; if (lamp.material && lamp.material.clone) lamp.material = lamp.material.clone(); }
    doorFx[k] = { glow, floor, lamp, v: 0, lampBase: lamp && lamp.material && lamp.material.emissiveIntensity };
  }
  level.setAlert = (name, v) => { if (doorFx[name]) doorFx[name].v = v; };
  level.alertOf = (name) => (doorFx[name] ? doorFx[name].v : 0);

  // ---- gate (posts solid) ----
  {
    const gx = -4.6; const gz = -56;
    const o = A.makeProp('gate'); o.position.set(gx, 0, gz); root.add(o); freeze(o);
    for (const px of [-4.2, 4.2]) {
      const b = new THREE.Box3(new THREE.Vector3(gx + px - 0.6, 0, gz - 0.6), new THREE.Vector3(gx + px + 0.6, 4.8, gz + 0.6)); b.tag = 'gate'; solids.push(b);
    }
    level.gatePos = new THREE.Vector3(gx, 0, gz);
  }

  // ---- loader (placed here, driven by enemies.js) ----
  {
    const [x, z] = LOADER_POS; const o = A.makeProp('loader'); o.position.set(x, 0, z); root.add(o);
    o.updateMatrixWorld(true);
    let battery = null; o.traverse((c) => { if (c.name === 'battery') battery = c; });
    const col = new THREE.Box3(new THREE.Vector3(x - 1.9, 0, z - 1.9), new THREE.Vector3(x + 1.9, 3.2, z + 1.9));
    col.tag = 'loader'; solids.push(col);
    level.loader = { root: o, battery, pos: new THREE.Vector3(x, 0, z), collider: col, colliderSrc: col.clone() };
  }

  // ---- convoy outpost ----
  const beacon = new THREE.Vector3(BEACON_POS[0], 0, BEACON_POS[1]);
  {
    const bo = A.makeProp('beacon'); bo.position.copy(beacon); root.add(bo); freeze(bo);
    const c1 = A.makeProp('convoy'); c1.position.set(-8, 0, -66); c1.rotation.y = 0.12; root.add(c1); freeze(c1);
    const c2 = A.makeProp('convoy'); c2.position.set(8.5, 0, -66.5); c2.rotation.y = -0.1; root.add(c2); freeze(c2);
    solids.push(Object.assign(new THREE.Box3(new THREE.Vector3(-9.8, 0, -69.5), new THREE.Vector3(-6.2, 3, -62.6)), { tag: 'convoy' }));
    solids.push(Object.assign(new THREE.Box3(new THREE.Vector3(6.7, 0, -70), new THREE.Vector3(10.3, 3, -63.1)), { tag: 'convoy' }));
    const halo = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.0, 32), new THREE.MeshBasicMaterial({ color: 0x35e8ff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.rotation.x = -Math.PI / 2; halo.position.set(beacon.x, 0.06, beacon.z); root.add(halo);
    level.halo = halo;
    const w = A.makeSoldier({ team: 'guardian', palette: [0x35505a, 0x1e2b30, 0x35e8ff, 0xd8b898] });
    w.root.position.set(-3, 0, -68); w.root.rotation.y = 0.4; root.add(w.root); level.waitingUnit = w;
  }

  // ---- pickups ----
  const pickups = [];
  const mkPickup = (kind, [x, z]) => {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const o = A.makeProp(kind); g.add(o);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.9, 20), new THREE.MeshBasicMaterial({ color: kind === 'ammo' ? 0xffb02e : 0x42e685, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
    root.add(g);
    pickups.push({ kind, pos: new THREE.Vector3(x, 0, z), used: false, mesh: g, item: o });
  };
  AMMO_CELLS.forEach((p) => mkPickup('ammo', p));
  KITS.forEach((p) => mkPickup('kit', p));

  // ---- decoration (no colliders; kept clear of route, solids, doors) ----
  const clearOfRoute = (x, z, m) => route.project({ x, z }).dist > m;
  const clearOfSolids = (x, z, m) => !solids.some((b) => x > b.min.x - m && x < b.max.x + m && z > b.min.z - m && z < b.max.z + m);
  let placed = 0; let guardCount = 0;
  while (placed < 8 && guardCount++ < 300) {
    const x = (rng() * 2 - 1) * (ARENA.x - 3); const z = (rng() * 2 - 1) * (ARENA.z - 5);
    if (!clearOfRoute(x, z, 6) || !clearOfSolids(x, z, 2.5)) continue;
    if (Math.hypot(x + 4, z - 65) < 6) continue;
    if (Object.values(DOORS).some(([dx, dz]) => Math.hypot(x - dx, z - dz) < 8)) continue;
    const o = A.makeProp('rubble'); o.position.set(x, 0, z); o.rotation.y = rng() * 6.28; const s = 0.8 + rng() * 1.4; o.scale.set(s, s * (0.7 + rng() * 0.6), s);
    root.add(o); freeze(o); placed++;
  }
  for (const [x, z] of [[8, -22], [26, -12]]) { // floodlights around the repair bay (W4)
    if (clearOfSolids(x, z, 1.5)) { const o = A.makeProp('floodlight'); o.position.set(x, 0, z); o.lookAt(17, 0, -17); root.add(o); freeze(o); }
  }

  level.waypoints = waypoints; level.doors = doors; level.solids = solids; level.pickups = pickups; level.beacon = beacon;
  level.bounds = ARENA;

  // ---- queries ----
  // nearest solid hit distance along a unit-direction ray (Infinity if none).
  // cover=true -> low blocks count as COVER_TOP high (enemy aim-height rays and bolts).
  level.raycast = function (ox, oy, oz, dx, dy, dz, maxT, cover, ignore) {
    let best = Infinity; let hit = null;
    for (let i = 0; i < solids.length; i++) {
      const b = solids[i]; if (b === ignore || b.max.x < b.min.x) continue;
      const my = cover && b.cover ? Math.max(b.max.y, COVER_TOP) : b.max.y;
      const t = rayAABB(ox, oy, oz, dx, dy, dz, b.min.x, b.min.y, b.min.z, b.max.x, my, b.max.z, Math.min(maxT, best));
      if (t < best) { best = t; hit = b; }
    }
    level.lastHit = hit; return best;
  };
  const _d = new THREE.Vector3();
  // true if a solid lies between a and b (Vector3-like)
  level.blocked = function (a, b, cover) {
    _d.set(b.x - a.x, b.y - a.y, b.z - a.z); const len = _d.length(); if (len < 1e-4) return false; _d.multiplyScalar(1 / len);
    return level.raycast(a.x, a.y, a.z, _d.x, _d.y, _d.z, len - 0.02, cover) < len - 0.02;
  };
  // push a circle (pos.x,pos.z; radius r) out of solids and inside the boundary. Mutates pos.
  level.moveCircle = function (pos, r) {
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < solids.length; i++) {
        const b = solids[i]; if (b.max.x < b.min.x) continue;
        const cx = Math.max(b.min.x, Math.min(pos.x, b.max.x)); const cz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
        const dx = pos.x - cx; const dz = pos.z - cz; const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); const push = r - d; pos.x += dx / d * push; pos.z += dz / d * push; } else {
          const l = pos.x - b.min.x; const rr = b.max.x - pos.x; const u = pos.z - b.min.z; const dn = b.max.z - pos.z; const m = Math.min(l, rr, u, dn);
          if (m === l) pos.x = b.min.x - r; else if (m === rr) pos.x = b.max.x + r; else if (m === u) pos.z = b.min.z - r; else pos.z = b.max.z + r;
        }
      }
    }
    pos.x = Math.max(-ARENA.x + r, Math.min(ARENA.x - r, pos.x)); pos.z = Math.max(-ARENA.z + r, Math.min(ARENA.z - r, pos.z));
    return pos;
  };
  level.inSolid = function (x, z, r = 0.3) {
    for (const b of solids) { if (b.max.x < b.min.x) continue; if (x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r) return true; }
    return false;
  };
  level.coverBoxes = solids.filter((b) => b.tag === 'block' || b.tag === 'tram');

  // ---- artist set dressing (iteration 2): sandbag checkpoint / burning wreck / floodlit breach clusters. Optional. ----
  // Uses its own seeded rng (one draw from the level rng) so dressing never shifts gameplay randomness.
  level.dressing = null;
  if (typeof A.makeSetDressing === 'function') {
    try {
      let a = Math.floor(rng() * 4294967296) >>> 0;
      const drng = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const grp = A.makeSetDressing(drng, level);
      if (grp && grp.isObject3D) { root.add(grp); grp.updateMatrixWorld(true); level.dressing = grp; }
    } catch (e) { console.warn('[level] set dressing failed', e); }
  }

  level.resetPickups = function () {
    for (const p of pickups) { p.used = false; p.mesh.visible = true; }
    for (const k of Object.keys(doorFx)) doorFx[k].v = 0;
    if (level.loader) level.loader.collider.copy(level.loader.colliderSrc);
  };
  level.collectPickup = function (p) { p.used = true; p.mesh.visible = false; };

  level.update = function (dt, t) {
    const dz = level.dressing && level.dressing.userData && level.dressing.userData.update; // optional animation hook (burning wreck flicker etc.)
    if (typeof dz === 'function') { try { dz(dt, t); } catch (e) { level.dressing.userData.update = null; } }
    for (const p of pickups) {
      if (p.used) continue;
      p.item.position.y = 0.55 + Math.sin(t * 2.4 + p.pos.x) * 0.1; p.item.rotation.y = t * 1.3;
    }
    for (const k of Object.keys(doorFx)) {
      const f = doorFx[k]; const on = f.v > 0.01;
      f.glow.visible = on; f.floor.visible = on;
      if (on) {
        const pulse = 0.55 + 0.45 * Math.sin(t * 14);
        f.glow.material.opacity = 0.55 * pulse * f.v; f.floor.material.opacity = 0.5 * pulse * f.v;
        f.glow.scale.setScalar(1 + 0.15 * pulse);
      }
      if (f.lamp && f.lamp.material && f.lamp.material.emissiveIntensity !== undefined) f.lamp.material.emissiveIntensity = (f.lampBase || 1) * (on ? 0.6 + 1.6 * (0.5 + 0.5 * Math.sin(t * 14)) : 0.5);
    }
    if (level.halo) { level.halo.scale.setScalar(1 + 0.12 * Math.sin(t * 3)); level.halo.material.opacity = 0.55 + 0.25 * Math.sin(t * 3); }
  };
  return level;
}
